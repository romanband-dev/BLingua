import { listenEnglish, stopMic, useCloud } from "./mic.js";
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
import { materials, state, cfg, find, save, sync } from "./store.js";
import { $, page, btn, input, select, icon, esc, toast, num, levelBadge } from "./ui.js";
import { filters, selected, matches, content, sound } from "./library.js";
let hooks,
  examples = false,
  lastTime,
  savedVersion,
  fast,
  queue,
  record,
  item,
  stats,
  total,
  start,
  extra,
  timer,
  locked = false,
  firstKey;
export let running = false;
function stop() {
  stopMic();
  clearTimeout(timer);
}
function shuffle(rows) {
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return rows;
}
export function leave() {
  stop();
  hooks = null;
  if (running) sync();
  running = false;
}
export function setup(mode) {
  examples = mode === "examples";
  fast = mode === "sprint";
  page.innerHTML = `<div class="panel stack narrow"><h2>Параметры тренировки</h2><label>Материал${select("source", fast || examples ? { Expressions: names.Expressions } : { all: "Всё вместе", ...names }, mode)}</label>${filters(materials().filter((r) => !(fast || examples) || r.type === "Expressions"))}<label>Порядок${select("order", { due: "На сегодня", all: "Все", random: "Случайные" })}</label>${input("count", "Количество карточек", cfg.count, "number", 'min="1" max="10000"')}${fast ? "<small>При старте запросим доступ к микрофону. Можно отвечать и с клавиатуры.</small>" : ""}${btn("begin", "Начать", "primary")}</div>`;
  page.querySelector(".narrow").oninput = () => selected(page);
}
function begin() {
  const source = $("[name=source]").value,
    order = $("[name=order]")?.value || "due",
    chosen = selected(page);
  let all = materials().filter(
    (r) => (source === "all" || source === r.type) && matches(r, chosen),
  );
  all =
    fast || examples
      ? all.flatMap((r) => (fast ? cards(r).slice(0, 1) : cards(r).slice(1)))
      : all;
  extra = false;
  if (order === "due") {
    const planned = all.filter((c) =>
      fast || examples ? !c.next || c.next <= day() : due(c),
    );
    all = planned.length ? planned : shuffle(all);
  } else if (order === "random") shuffle(all);
  const count = $("[name=count]").valueAsNumber;
  if (!$("[name=count]").reportValidity() || !count) return;
  queue = all.slice(0, count);
  total = queue.length;
  if (!total) return toast("Нет карточек для этой тренировки");
  launch();
}
export function scheduled(step) {
  const pool =
    step < 2
      ? materials().filter((r) => r.type === ["Grammar", "Expressions"][step])
      : materials().flatMap((r) =>
          step === 2 ? cards(r).slice(1) : cards(r).slice(0, 1),
        );
  const planned = pool.filter((c) =>
    step < 2 ? due(c) : !c.next || c.next <= day(),
  );
  const fallback = !planned.length;
  return (fallback ? shuffle(pool).slice(0, cfg.count) : planned).map(
    ({ id, parent }) => ({ id, parent, extra: fallback }),
  );
}
export function resumeCards(step, items, callbacks) {
  extra = !!items[0]?.extra;
  fast = step === 3;
  examples = step === 2;
  hooks = callbacks;
  queue = items.slice();
  total = queue.length;
  launch();
}
export function trainOne(id, isSprint) {
  const row = find(id);
  fast = isSprint;
  examples = false;
  extra = false;
  queue = [fast ? cards(row)[0] : row];
  total = 1;
  document.querySelector(".title h1").textContent = fast
    ? "Спринт"
    : "Повторение";
  launch();
}
function launch() {
  running = true;

  stats = { correct: 0, errors: 0, hard: 0, times: [], levels: new Map() };
  next();
}
function next() {
  stop();
  locked = false;
  if (!queue.length) return finish();
  item = queue.shift();
  record = find(fast || examples ? item.parent : item.id);
  if (!record) return next();
  if (state.conflicts[record.id]) {
    leave();
    return toast("Сначала разрешите конфликт в настройках");
  }
  if (fast || examples) item = cards(record).find((c) => c.id === item.id);
  page.innerHTML = `<div class="narrow"><div class="row wrap">${hooks?.label || ""}<div>${num(queue.length + 1)} ${levelBadge(fast || examples ? item.level : record.review_level)}</div>${hooks ? btn("go", "Пауза", "link", "home") : btn("finish", "Завершить", "link")}</div><progress max="${total}" value="${total - queue.length - 1}"></progress>
 <div class="panel practice">
 <h1>${esc(fast || examples ? item.ru : record.translation_ru || title(record))}</h1><div id="answer">${fast ? `<div class="micbox">${btn("listen", icon("mic"), "round")}<small id="voice" role="status"></small><div id="rescue"></div></div>` : btn("reveal", "Показать", "primary")}</div></div>
 ${fast ? `<details id="manual"><summary>Другой способ ответа</summary><div class="row"><input id="typed" lang="en" autocomplete="off" placeholder="Ваш ответ">${btn("submit", "Проверить", "primary")}</div><div class="wrap">${btn("skip", "Не знаю")}${hooks ? "" : btn("accept", "Засчитать ответ")}</div></details>` : ""}</div>`;
  start = performance.now();
  firstKey = null;
  if (fast) {
    $("#manual").ontoggle = () => {
      if ($("#manual")?.open && !locked) {
        stop();
        $("[data-a=listen]").classList.remove("live");
        $("#voice").textContent = "";
      }
    };
    $("#typed").oninput = () => {
      firstKey ??= performance.now();
      stop();

      $("#voice").textContent = "Ручной ввод";
    };
    $("#typed").onkeydown = (e) => {
      if (e.key === "Enter") $("#manual [data-a=submit]").click();
    };
    listen();
  }
}
function listen() {
  if (locked || !running) return;
  stop();
  $("#manual").open = false;
  const note = $("#voice"),
    button = $("[data-a=listen]");
  button.setAttribute("aria-label", "Микрофон");
  const progress = (text) => (note.textContent = text);
  progress("Подключение…");
  $("#rescue").innerHTML = "";
  listenEnglish({
    progress,
    ready: () => {
      button.classList.add("live");
      progress("");
      start = performance.now();
    },
    partial: progress,
    error: (message) => {
      button.classList.remove("live");
      progress(message);
      if (cfg.url)
        $("#rescue").innerHTML = btn(
          "cloudSprint",
          "Распознать аудио через OpenAI",
          "link",
        );
    },
    result: (text, time) => answer(text, time).catch((e) => toast(e.message)),
  });
}
function exampleGrade(grade) {
  const progress = JSON.parse(record.sprint_progress_json);
  const result = review(
    {
      review_level: item.level,
      review_last: item.history.at(-1)?.date,
      review_next: item.next,
    },
    grade,
    cfg,
  );
  progress[item.id] = {
    id: item.id,
    level: result.review_level,
    next: result.review_next,
    history: [...item.history, { date: day(), grade }],
  };
  return { ...record, sprint_progress_json: JSON.stringify(progress) };
}
function checkpoint(row, future) {
  if (extra)
    return hooks
      ? hooks.save(
          null,
          future.map(({ id, parent }) => ({ id, parent, extra: true })),
        )
      : Promise.resolve();
  return hooks
    ? hooks.save(
        row,
        future.map(({ id, parent }) => ({ id, parent })),
      )
    : save(row, false, false);
}
async function grade(v) {
  if (locked) return;
  locked = true;
  const n = Number(v),
    r = examples ? exampleGrade(n) : review(record, n, cfg);
  try {
    await checkpoint(r, n < 0 ? [...queue, item] : queue);
  } catch (e) {
    locked = false;
    throw e;
  }
  if (!running) return;
  stats.levels.set(
    item.id,
    extra
      ? examples
        ? item.level
        : record.review_level
      : examples
        ? cards(r).find((c) => c.id === item.id).level
        : r.review_level,
  );
  if (n < 0) {
    stats.errors++;
    queue.push(item);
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
    const future = queue.slice();
    if (gap) future.splice(gap, 0, item);
    await checkpoint(row, future);
  } catch (e) {
    locked = false;
    throw e;
  }
  savedVersion = find(record.id).updated_at;
  lastTime = time;
  if (!running || item.id !== id) return;
  if (gap) queue.splice(gap, 0, item);
  stats.levels.set(
    id,
    extra ? item.level : JSON.parse(row.sprint_progress_json)[id].level,
  );
  if (correct) stats.correct++;
  else stats.errors++;
  if (time != null && result !== "skip") stats.times.push(time);
  $("#manual")?.remove();
  if (correct) {
    $(".practice").classList.add("success");
    timer = setTimeout(next, 250);
    return;
  }
  $(".practice").classList.remove("failure");
  $(".practice").classList.add(correct ? "success" : "failure");
  $("#answer").innerHTML =
    `<h3>${correct ? "Верно!" : result === "skip" ? "Запомните ответ" : "Попробуем ещё раз"}</h3>${result === "bad" ? "<p>Ваш ответ · " + diff(text, item.en) + "</p>" : ""}<div class="example">${sound(item.en)}<b>${esc(item.en)}</b>${result === "bad" ? "<small>" + diff(item.en, text) + "</small>" : ""}</div><p>${gap ? "Вернётся в очередь" : "На сегодня готово"}</p>${correct ? "" : '<div class="wrap">' + btn("next", "Дальше", "primary") + (result === "bad" && !hooks ? btn("override", "Засчитать ответ") : "") + "</div>"}`;
}
function finish() {
  if (!running) return;
  const done = hooks?.done;
  leave();
  if (done) return done();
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
  cloudSprint: () => {
    useCloud();
    listen();
  },
  override,
  begin,
  listen,
  finish,
  next,
  grade,
  reveal: () =>
    ($("#answer").innerHTML =
      (examples
        ? sound(item.en) + "<p>" + esc(item.en) + "</p>"
        : (record.expression_en
            ? sound(record.expression_en) +
              "<h2>" +
              esc(record.expression_en) +
              "</h2>"
            : "") + content(record)) +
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
