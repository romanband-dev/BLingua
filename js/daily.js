import { stopMic, listenEnglish, finishMic, useCloud } from "./mic.js";
import { playNeural, stopLine, playSystem } from "./audio.js";
import { day, create, T, D, G, normalize } from "./model.js";
import { cfg, state, find, saveBatch, materials, api, busy } from "./store.js";
import { $, page, btn, esc, toast, modal, dialog, icon } from "./ui.js";
import { setup, resumeCards, scheduled } from "./training.js";

const names = [
  "Грамматика",
  "Выражения",
  "Примеры",
  "Спринт",
  "Повтори на слух",
  "Перевод",
  "Reading",
  "Writing",
  "Speaking",
];
const sessionId = () => "daily-" + day();
const session = () => JSON.parse(find(sessionId())?.session || "null");
const primary = (action, label) => btn(action, label, "primary");
function streak() {
  let count = 0,
    offset = session()?.step === 9 ? 0 : -1;
  while (
    JSON.parse(find("daily-" + day(offset--))?.session || "null")?.step === 9
  )
    count++;
  return count;
}
export function dashboard() {
  const today = session(),
    step = today?.step || 0;
  return `<div class="panel dayplan"><div class="row"><h2>Тренировка дня</h2><b>Серия · ${streak()} дн.</b></div>
 <progress value="${step}" max="9"></progress>
 <small>${step === 9 ? "Все 9 этапов завершены" : `Этап ${step + 1} из 9 · ${names[step]}`}</small>
 <div class="wrap">${step < 9 ? primary("daily", today ? "Продолжить" : "Начать") : ""}</div></div>`;
}
let run,
  revision,
  solo = false,
  draftTimer,
  working = false;
export function exitDaily() {
  stopMic();
  stopLine();
  if (run) window.speechSynthesis?.cancel();
  clearTimeout(draftTimer);
  if (run?.dirty && !solo) persist().catch((e) => toast(e.message));
  run = null;
}
function guard() {
  if (!run || run.date !== day())
    throw Error("Наступил новый день. Вернитесь на главную.");
  if (
    !solo &&
    (revision !== find(sessionId())?.updated_at || state.conflicts[sessionId()])
  )
    throw Error(
      "Тренировка изменилась. Проверьте синхронизацию и откройте её заново.",
    );
}
async function persist(extra = [], send = true) {
  guard();
  clearTimeout(draftTimer);
  delete run.dirty;
  if (!solo) {
    const row = find(sessionId()) || create(D, { id: sessionId() });
    extra.push({ ...row, session: JSON.stringify(run) });
  }
  if (!extra.length) return;
  const saving = saveBatch(extra, send);
  revision = find(sessionId())?.updated_at;
  await saving;
}
function frame(html) {
  page.innerHTML = `<section id="journey" class="narrow stack"><div class="row"><b>${solo ? "Практика" : run.step + 1 + " / 9"} · ${names[run.step] || "Готово"}</b>${btn("go", solo ? "Выйти" : "На главную", "link", "home")}</div><div class="panel stack exercise">${html}</div></section>`;
  scrollTo(0, 0);
}
function topics() {
  return state.rows
    .filter((r) => r.type === T)
    .sort((a, b) => a.last_used.localeCompare(b.last_used));
}
function done() {
  frame(
    `<h2>${solo ? "Практика завершена" : "Тренировка завершена"}</h2>${solo ? "" : "Серия · " + streak() + " дн."}${primary("backHome", "На главную")}`,
  );
}
async function start(step) {
  dialog.close();
  solo = step !== undefined;
  const index = Number(step || 0);
  if (solo && index < 4) {
    document.querySelector(".title h1").textContent = names[index];
    setup(["Grammar", "Expressions", "examples", "sprint"][index]);
    page.firstElementChild.id = "journey";
    return;
  }
  if (busy) {
    page.innerHTML = '<div class="panel">Синхронизация…</div>';
    await new Promise((resolve) => {
      function wait() {
        if (!busy) {
          window.removeEventListener("statuschange", wait);
          resolve();
        }
      }
      window.addEventListener("statuschange", wait);
    });
    if (document.body.dataset.section !== "journey") return;
  }
  revision = find(sessionId())?.updated_at;
  run = (!solo && session()) || { date: day(), step: index, i: 0, plays: 0 };
  if (!run.pack && index !== 8 && run.step !== 9) {
    frame(
      "<h2>Готовим задания…</h2><small>Аудирование, перевод, чтение и письмо</small>",
    );
    const current = run;
    try {
      const rows = materials();
      const pack =
        session()?.pack ||
        (await api("daily", {
          grammar: rows.filter((r) => r.type === G).map((r) => r.title),
          expressions: rows
            .filter((r) => r.type !== G)
            .map((r) => r.expression_en),
          date: day(),
          focus: JSON.parse(find("daily-" + day(-1))?.session || "null")?.second
            ?.focus,
        }));
      if (run !== current) return;
      run.pack = pack;
      await persist();
    } catch (e) {
      if (run === current)
        frame(
          "<p>" +
            esc(
              cfg.url
                ? e.message
                : "Для заданий дня подключите AI. Повторения и спринт доступны отдельно.",
            ) +
            "</p>" +
            primary("retryDay", "Повторить") +
            btn("modes", "Отдельные режимы"),
        );
      return;
    }
  }
  await draw();
}
async function advance() {
  if (solo) return done();
  run.step++;
  run.i = 0;
  run.plays = 0;
  delete run.queue;
  delete run.draft;
  delete run.mistake;
  await persist();
  await draw();
}
async function draw() {
  if (!run) return;
  guard();
  if (run.step === 9) return done();
  if (run.step < 4) {
    if (!run.queue) {
      run.queue = scheduled(run.step);
      if (run.queue.length) await persist();
    }
    if (!run.queue.length) return advance();
    document.querySelector(".title h1").textContent = "Тренировка дня";
    resumeCards(run.step, run.queue, {
      label: run.step + 1 + "/9 · " + names[run.step],
      save: (row, queue) => {
        run.queue = queue;
        return persist(row ? [row] : []);
      },
      done: () => advance().catch((e) => toast(e.message)),
    });
    return;
  }
  document.querySelector(".title h1").textContent = solo
    ? "Практика"
    : "Тренировка дня";
  if (run.step <= 5) sentence();
  if (run.step === 6) reading();
  if (run.step === 7) writing();
  if (run.step === 8) await beginSpeaking();
}
function draft(label) {
  return `<label>${label}<textarea id="draft" lang="en" autocorrect="off" spellcheck="false">${esc(run.draft)}</textarea></label>`;
}
function bindDraft() {
  $("#draft").oninput = (e) => {
    run.draft = e.target.value;
    run.dirty = true;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(
      () => persist().catch((e) => toast(e.message)),
      700,
    );
  };
}
function dictate() {
  stopLine();
  const current = run,
    button = $("[data-a=dictate]"),
    note = $("#micState");
  const active = () => run === current && button.isConnected;
  if (button.dataset.recording) {
    button.disabled = true;
    button.textContent = "Обработка…";
    finishMic();
    return;
  }
  button.disabled = true;
  note.textContent = "";
  button.textContent = "Подключение…";
  let finalText = "";
  listenEnglish({
    long: true,
    ready: () => {
      button.disabled = false;
      button.dataset.recording = "yes";
      button.textContent = "Завершить запись";
    },
    progress: (text) => {
      button.textContent = text;
    },
    result: (text) => {
      finalText = text;
    },
    end: () => {
      if (!active()) return;
      run.draft = finalText;
      persist().catch((e) => toast(e.message));
      speaking();
    },
    error: (message) => {
      if (!active()) return;
      delete button.dataset.recording;
      button.disabled = false;
      button.textContent = "Начать запись";
      note.innerHTML =
        esc(message) +
        (cfg.url
          ? btn("cloudSpeak", "Распознать аудио через OpenAI", "link")
          : "") +
        btn("typeSpeech", "Ввести вручную", "link");
    },
  });
}

// Compare normalized words with every accepted translation and align the closest one.
function compareTranslation(answer, variants) {
  const words = normalize(answer).split(" ").filter(Boolean);
  const matches = variants.map((variant) => {
    const target = normalize(variant).split(" ");
    const cost = Array.from({ length: words.length + 1 }, (_, i) =>
      Array.from({ length: target.length + 1 }, (_, j) => i + j),
    );
    for (let i = 1; i <= words.length; i++)
      for (let j = 1; j <= target.length; j++) {
        cost[i][j] = Math.min(
          cost[i - 1][j] + 1,
          cost[i][j - 1] + 1,
          cost[i - 1][j - 1] + Number(words[i - 1] !== target[j - 1]),
        );
      }
    return { target, cost, variant, distance: cost.at(-1).at(-1) };
  });
  const { target, cost, variant } = matches.sort(
    (a, b) => a.distance - b.distance,
  )[0];
  let i = words.length,
    j = target.length;
  const notes = [];
  while (i || j) {
    if (i && j && words[i - 1] === target[j - 1]) {
      i--;
      j--;
      continue;
    }
    if (i && j && cost[i][j] === cost[i - 1][j - 1] + 1) {
      notes.push("Замените «" + words[--i] + "» на «" + target[--j] + "»");
    } else if (i && cost[i][j] === cost[i - 1][j] + 1) {
      notes.push("Уберите «" + words[--i] + "»");
    } else {
      j--;
      notes.push(
        "Добавьте «" +
          target[j] +
          "»" +
          (j ? " после «" + target[j - 1] + "»" : " в начале"),
      );
    }
  }
  return { answer, variant, notes: notes.reverse() };
}
function correction(mistake) {
  if (!mistake) return "";
  if (typeof mistake === "string")
    return '<div class="correction">' + esc(mistake) + "</div>";
  return `<div class="correction"><small>Ваш ответ</small>${esc(mistake.answer)}<ul>${mistake.notes.map((n) => "<li>" + esc(n) + "</li>").join("")}</ul><small>Ближайший вариант</small><b>${esc(mistake.variant)}</b></div>`;
}
const triangle =
  '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z"/></svg>';
function sentence() {
  const audio = run.step === 4;
  const mistake = correction(run.mistake);
  if (audio) {
    frame(
      `<small>${run.i + 1} / 5</small><button type="button" aria-label="Прослушать" class="playCircle" data-a="playLine" ${run.plays >= 3 ? "disabled" : ""}>${triangle}</button><small id="plays">${run.plays} / 3</small>`,
    );
    const card = $("#journey .exercise");
    card.classList.add("ear");
    card.insertAdjacentHTML(
      "afterend",
      `${mistake}<div class="row listenInput"><textarea rows="1" id="draft" aria-label="Ответ" placeholder="Напишите, что услышали" lang="en" autocorrect="off" spellcheck="false">${esc(run.draft)}</textarea>${primary("checkLine", icon("check"))}</div>`,
    );
    $("[data-a=checkLine]").setAttribute("aria-label", "Проверить");
    $("#draft").onkeydown = (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        $("[data-a=checkLine]").click();
      }
    };
  } else
    frame(
      `<small>Предложение ${run.i + 1} / 5</small><h2>${esc(run.pack.translate[run.i].ru)}</h2>${mistake}${draft("Напишите по-английски")}${primary("checkLine", "Проверить")}`,
    );
  bindDraft();
}
window.addEventListener("audio-upload-error", () =>
  toast("Не удалось сохранить запись на Google Drive"),
);
async function playLine() {
  if (run.plays >= 3) return;
  stopMic();
  stopLine();
  window.speechSynthesis?.cancel();
  const button = $("[data-a=playLine]"),
    label = $("#plays"),
    current = run;
  const active = () => run === current && button.isConnected;
  const text = run.pack.listen[run.i];
  button.textContent = "…";
  try {
    try {
      if (!(await playNeural(text, run.i, active))) return;
    } catch (e) {
      if (!active()) return;
      toast("Системный голос · " + e.message);
      await playSystem(text);
    }
    if (!active()) return;
    run.plays++;
    await persist();
  } finally {
    if (active()) {
      button.innerHTML = triangle;
      label.textContent = run.plays + " / 3";
      button.disabled = run.plays >= 3;
    }
  }
}
function textAnswer() {
  stopLine();
  stopMic();
  const text = $("#draft").value.trim();
  if (!text) throw Error("Сначала ответьте");
  return text;
}
async function checkLine() {
  const audio = run.step === 4;
  if (audio && !run.plays) throw Error("Сначала прослушайте фразу");
  const original = textAnswer();
  const answer = normalize(original);
  const variants = audio
    ? [run.pack.listen[run.i]]
    : run.pack.translate[run.i].answers;
  if (!variants.some((s) => normalize(s) === answer)) {
    run.mistake =
      audio && run.plays < 3
        ? "Есть отличия. Попробуйте ещё раз."
        : variants[0];
    if (!audio) run.mistake = compareTranslation(original, variants);
    await persist();
    sentence();
    if (audio) $("#draft").select();
    else $("#draft").focus();
    return;
  }
  window.speechSynthesis?.cancel();
  delete run.mistake;
  run.draft = "";
  run.plays = 0;
  run.i++;
  if (run.i === 5) return advance();
  await persist();
  sentence();
  toast("Верно!");
}
function reading() {
  const { questions, text } = run.pack;
  run.choices ??= {};
  frame(
    `<div class="passage">${esc(text)}</div>` +
      questions
        .map((q, i) => {
          const wrong = run.checked && run.choices[i] !== q.correct;
          return (
            (i % 5 === 0
              ? "<h3>" +
                (i ? "True / False / Not Given" : "Вопросы по тексту") +
                "</h3>"
              : "") +
            `<fieldset class="${run.checked ? (wrong ? "failure" : "success") : ""}"><legend>${i + 1}. ${esc(q.q)}</legend>${q.options.map((x, n) => `<label><input type="radio" name="${i}" value="${n}" ${run.choices[i] === n ? "checked" : ""} ${run.checked ? "disabled" : ""}>${esc(x)}</label>`).join("")}
 ${wrong ? `<p><b>${esc(q.options[q.correct])}</b> · ${esc(q.why)}</p>${q.quote ? "<blockquote>" + esc(q.quote) + "</blockquote>" : ""}` : run.checked ? "Верно" : ""}</fieldset>`
          );
        })
        .join("") +
      primary(
        run.checked ? "advance" : "markReading",
        run.checked ? "Дальше" : "Проверить",
      ),
  );
  for (const radio of page.querySelectorAll("input"))
    radio.onchange = () => {
      run.choices[radio.name] = +radio.value;
      persist().catch((e) => toast(e.message));
    };
}
function feedback(result) {
  return ["feedback", "corrected", "natural", "focus"]
    .map(
      (k, i) =>
        "<div><b>" +
        [
          "Разбор",
          "Исправленная версия",
          "Естественный вариант",
          "На следующую тренировку",
        ][i] +
        "</b><p>" +
        esc(result[k]) +
        "</p></div>",
    )
    .join("");
}
function writing() {
  frame(
    "<h3>" +
      esc(run.pack.writing) +
      "</h3><small>Около 10 предложений на английском</small>" +
      (run.first
        ? "<details open><summary>Первая версия</summary><p>" +
          esc(run.original) +
          "</p>" +
          feedback(run.first) +
          "</details>"
        : "") +
      (run.second
        ? feedback(run.second) + primary("advance", "Дальше")
        : draft(run.first ? "Перепишите текст с исправлениями" : "Ваш текст") +
          primary(
            "writeCheck",
            run.first ? "Сравнить версии" : "Отправить на проверку",
          )),
  );
  if (!run.second) bindDraft();
}
async function writeCheck() {
  const text = textAnswer();
  if (text === run.original)
    throw Error("Внесите исправления во вторую версию");
  const active = run;
  const result = await api("writing", {
    task: run.pack.writing,
    text,
    original: run.original,
    previous: run.first,
  });
  if (run !== active) return;
  if (run.first) run.second = result;
  else {
    run.original = text;
    run.first = result;
    run.draft = "";
  }
  await persist();
  writing();
}
function speaking() {
  if (!run.topics) {
    frame(
      `<p>Добавьте ещё ${3 - topics().length} топика через «+».</p>${btn("refreshTopics", "Обновить")}`,
    );
    return;
  }
  const q = run.topics[run.i],
    result = run.verdict;
  const question = `<h2>${esc(q.question)}</h2>`;
  if (result) {
    frame(
      question +
        `<p>${esc(run.draft)}</p><h3>${result.pass ? "Ответ принят" : "Попробуйте ещё раз"}</h3><p>${esc(result.feedback)}</p><b>Конструкции</b><p>${esc(result.patterns)}</p><details><summary>Эталон</summary>${esc(q.answer)}</details>${primary("speechNext", result.pass ? "Дальше" : "Перезаписать")}`,
    );
  } else if (run.draft || run.typing) {
    frame(
      question +
        draft("Ваш ответ") +
        primary("speechCheck", "Проверить") +
        btn("rerecord", "Перезаписать"),
    );
    bindDraft();
  } else {
    frame(
      question +
        primary("dictate", icon("mic") + " Начать запись") +
        '<small id="micState" role="status"></small>',
    );
    $(".exercise").classList.add("questionOnly");
  }
}
async function speechCheck() {
  const text = textAnswer(),
    active = run;
  const { question, answer } = run.topics[run.i];
  const result = await api("speaking", { question, answer, text });
  if (run !== active) return;
  run.verdict = result;
  await persist();
  speaking();
}
async function speechNext() {
  const passed = run.verdict.pass;
  delete run.verdict;
  run.draft = "";
  delete run.typing;
  if (passed) run.i++;
  if (run.i === 3) return advance();
  await persist();
  speaking();
}
async function beginSpeaking() {
  if (run.topics) return speaking();
  run.topics = topics().slice(0, 3);
  if (run.topics.length < 3) {
    delete run.topics;
    return speaking();
  }
  await persist(
    run.topics.map((r) => ({ ...r, last_used: new Date().toISOString() })),
  );
  speaking();
}
const operations = {
  playLine,
  checkLine,
  writeCheck,
  speechCheck,
  speechNext,
  beginSpeaking,
  advance,
  markReading: async () => {
    if (Object.keys(run.choices).length !== 10)
      throw Error("Ответьте на все вопросы");
    run.checked = true;
    await persist();
    reading();
  },
};
export const dailyActions = {
  modes: () =>
    modal(
      "Отдельная практика",
      '<div class="stack">' +
        names.map((n, i) => btn("practice", n, "", i)).join("") +
        "</div>",
    ),
  topics: () => {
    dialog.close();
    document.querySelector("nav [data-v=data]").click();
    document.querySelector("[data-a=tab][data-v=Topics]").click();
  },
  daily: () => start(),
  practice: (v) => start(v),
  retryDay: () => start(solo ? run.step : undefined),
  backHome: () => document.querySelector("nav [data-v=home]").click(),
  refreshTopics: beginSpeaking,
  typeSpeech: () => {
    run.typing = true;
    speaking();
  },
  rerecord: async () => {
    delete run.typing;
    delete run.draft;
    await persist();
    speaking();
  },
  dictate,

  cloudSpeak: () => {
    useCloud();
    dictate();
  },
  ...Object.fromEntries(
    Object.entries(operations).map(([key, fn]) => [
      key,
      async (_, button) => {
        if (working) return;
        guard();
        working = true;
        button.disabled = true;
        const old = button.innerHTML;
        button.textContent = "Обработка…";
        try {
          await fn();
        } finally {
          working = false;
          if (button.isConnected && key !== "playLine") {
            button.disabled = false;
            button.innerHTML = old;
          }
        }
      },
    ]),
  ),
};
