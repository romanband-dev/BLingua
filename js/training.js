import {
  names,
  day,
  due,
  title,
  cards,
  review,
  sprint,
  normalize,
} from "./model.js";
import { state, cfg, find, save, sync } from "./store.js";
import { $, page, btn, input, select, icon, esc, toast, num } from "./ui.js";
import { filters, selected, matches, content, sound } from "./library.js";
let lastTime,
  savedVersion,
  fast,
  queue,
  record,
  item,
  stats,
  total,
  start,
  recognizer,
  timer,
  manual = false,
  locked = false,
  firstKey;
export let running = false;
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
function stop() {
  if (recognizer) {
    const prev = recognizer;
    recognizer = null;
    prev.abort();
  }
  clearTimeout(timer);
}
export function leave() {
  stop();
  if (running) sync();
  running = false;
}
export function setup(mode) {
  fast = mode === "sprint";
  page.innerHTML = `<div class="panel stack narrow"><h2>Параметры тренировки</h2><label>Материал${select("source", { all: "Всё вместе", ...names })}</label>${filters(state.rows)}${fast ? "<label>Порядок" + select("order", { due: "На сегодня", all: "Все", random: "Случайные" }) + "</label>" : ""}${input("count", "Количество карточек", cfg.count, "number", 'min="1" max="10000"')}${fast ? "<small>При старте запросим доступ к микрофону. Можно отвечать и с клавиатуры.</small>" : ""}${btn("begin", "Начать", "primary")}</div>`;
  page.querySelector(".narrow").oninput = () => selected(page);
}
function begin() {
  const source = $("[name=source]").value,
    order = $("[name=order]")?.value || "due",
    chosen = selected(page);
  let all = state.rows.filter(
    (r) => (source === "all" || source === r.type) && matches(r, chosen),
  );
  all = fast ? all.flatMap(cards) : all;
  if (order === "due")
    all = all.filter((c) => (fast ? !c.next || c.next <= day() : due(c)));
  if (order === "random")
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
  const count = $("[name=count]").valueAsNumber;
  if (!$("[name=count]").reportValidity() || !count) return;
  queue = all.slice(0, count);
  total = queue.length;
  if (!total) return toast("Нет карточек для этой тренировки");
  running = true;
  manual = false;
  stats = { correct: 0, errors: 0, hard: 0, times: [], levels: new Map() };
  next();
}
function next() {
  stop();
  locked = false;
  if (!queue.length) return finish();
  item = queue.shift();
  record = find(fast ? item.parent : item.id);
  if (!record) return next();
  if (state.conflicts[record.id]) {
    finish();
    return toast("Сначала разрешите конфликт в настройках");
  }
  if (fast) item = cards(record).find((c) => c.id === item.id);
  page.innerHTML = `<div class="narrow"><div class="row">Осталось ${num(queue.length + 1)}${btn("finish", "Завершить", "link")}</div><progress max="${total}" value="${total - queue.length - 1}"></progress>
 <div class="panel practice"><small>${fast ? "Переведите на английский" : "Вспомните правило или значение"} · Уровень ${fast ? item.level : record.review_level}</small>
 <h1>${esc(fast ? item.ru : title(record))}</h1><div id="answer">${fast ? `<div class="stack"><div class="row"><input id="typed" lang="en" autocomplete="off" placeholder="Ваш ответ">${btn("listen", icon("mic"), "round")}</div><small id="voice"></small>${btn("submit", "Проверить", "primary")}<div class="row">${btn("skip", "Не знаю")}${btn("accept", "Засчитать ответ")}</div></div>` : btn("reveal", "Показать ответ", "primary")}</div></div></div>`;
  start = performance.now();
  firstKey = null;
  if (fast) {
    $("#typed").oninput = () => {
      firstKey ??= performance.now();
      stop();
      manual = true;
      $("#voice").textContent = "Ручной ввод";
    };
    $("#typed").onkeydown = (e) => {
      if (e.key === "Enter") $("#answer [data-a=submit]").click();
    };
    if (!manual) listen();
    else $("#voice").textContent = "Нажмите микрофон для голосового ответа";
  }
}
function listen() {
  stop();
  manual = false;
  const note = $("#voice");
  if (!Recognition) {
    note.textContent = "Браузер не поддерживает распознавание. Введите ответ.";
    return;
  }
  let onset;
  try {
    const rec = (recognizer = new Recognition());
    rec.lang = "en-US";
    rec.interimResults = false;
    note.textContent = "Подключаем микрофон…";
    rec.onstart = () => {
      if (recognizer === rec) {
        start = performance.now();
        note.textContent = "● Слушаю…";
      }
    };
    rec.onspeechstart = () => {
      onset ??= performance.now();
    };
    rec.onresult = (e) => {
      if (recognizer !== rec) return;
      const text = e.results[0][0].transcript;
      $("#typed").value = text;
      answer(text, onset == null ? null : (onset - start) / 1000).catch((e) =>
        toast(e.message),
      );
    };
    rec.onerror = rec.onend = () => {
      if (recognizer === rec) {
        recognizer = null;
        note.textContent = "Нажмите микрофон или введите ответ";
        manual = true;
      }
    };
    rec.start();
  } catch {
    note.textContent = "Микрофон недоступен. Введите ответ.";
    manual = true;
  }
}
async function grade(v) {
  if (locked) return;
  locked = true;
  const n = Number(v),
    r = review(record, n, cfg);
  try {
    await save(r, false, false);
  } catch (e) {
    locked = false;
    throw e;
  }
  if (!running) return;
  stats.levels.set(r.id, r.review_level);
  if (n < 0) {
    stats.errors++;
    queue.push(r);
  } else if (n === 0) stats.hard++;
  else stats.correct++;
  next();
}
function diff(a, b) {
  const other = normalize(b).split(" ");
  return normalize(a)
    .split(" ")
    .map((w, i) => (w === other[i] ? esc(w) : "<mark>" + esc(w) + "</mark>"))
    .join(" ");
}
async function answer(text, time, result) {
  if (locked) return;
  if (!result && !text.trim()) return toast("Сначала введите ответ");
  stop();
  locked = true;
  result = result || (normalize(text) === normalize(item.en) ? "ok" : "bad");
  const { gap, row } = sprint(record, item, result, time, cfg);
  const id = item.id,
    correct = result === "ok";
  try {
    await save(row, false, false);
  } catch (e) {
    locked = false;
    throw e;
  }
  savedVersion = find(record.id).updated_at;
  lastTime = time;
  if (!running || item.id !== id) return;
  if (gap) queue.splice(gap, 0, item);
  stats.levels.set(id, JSON.parse(row.sprint_progress_json)[id].level);
  if (correct) stats.correct++;
  else stats.errors++;
  if (time != null && result !== "skip") stats.times.push(time);
  $(".practice").classList.remove("failure");
  $(".practice").classList.add(correct ? "success" : "failure");
  $("#answer").innerHTML =
    `<h3>${correct ? "Верно!" : result === "skip" ? "Запомните ответ" : "Попробуем ещё раз"}</h3>${result === "bad" ? "<p>Ваш ответ · " + diff(text, item.en) + "</p>" : ""}<div class="example">${sound(item.en)}<b>${esc(item.en)}</b>${result === "bad" ? "<small>" + diff(item.en, text) + "</small>" : ""}</div><p>${gap ? "Вернётся в очередь" : "На сегодня готово"}</p>${correct ? "" : '<div class="wrap">' + btn("next", "Дальше", "primary") + (result === "bad" ? btn("override", "Засчитать ответ") : "") + "</div>"}`;
  if (correct) timer = setTimeout(next, 950);
}
function finish() {
  if (!running) return;
  leave();
  const { times, levels } = stats;
  page.innerHTML = `<div class="panel narrow stack"><h2>Тренировка завершена</h2>Верно · ${stats.correct}<br>Ошибок и пропусков · ${stats.errors}<br>${fast ? "Средняя реакция · " + (times.length ? (times.reduce((a, b) => a + b) / times.length).toFixed(1) + " с" : "—") : "С трудом · " + stats.hard}<br>На уровне 10 · ${[...levels.values()].filter((n) => n === 10).length} из ${levels.size}${btn("go", "На главную", "primary", "home")}</div>`;
}
function override() {
  if (!locked || savedVersion !== find(record.id)?.updated_at)
    throw Error("Карточка изменилась");
  record = { ...record, updated_at: savedVersion };
  queue = queue.filter((c) => c.id !== item.id);
  stats.errors--;
  if (lastTime != null) stats.times.pop();
  locked = false;
  return answer("", lastTime, "ok");
}
export const training = {
  override,
  begin,
  listen,
  finish,
  next,
  grade,
  reveal: () =>
    ($("#answer").innerHTML =
      content(record) +
      '<div class="grades">' +
      btn("grade", "Не помню", "danger", "-1") +
      btn("grade", "С трудом", "", "0") +
      btn("grade", "Знаю", "green", "1") +
      "</div>"),
  submit: () =>
    answer($("#typed").value, ((firstKey ?? performance.now()) - start) / 1000),
  skip: () => answer("", null, "skip"),
  accept: () => answer("", (performance.now() - start) / 1000, "ok"),
};
