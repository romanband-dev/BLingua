import { cfg } from "./store.js";
const paths = {
  home: "M3 10L12 3l9 7v10H15v-7H9v7H3Z",
  Grammar: "M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21",
  Expressions:
    "M8 18L3 21V7Q3 4 6 4H18Q21 4 21 7V15Q21 18 18 18ZM8 10h8M8 14h5",
  review: "M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v6l4 2",
  sprint: "M14 2L4 14H11L10 22L20 10H13Z",
  data: "M3 5H21V20H3ZM3 10H21M3 15H21M10 5V20",
  settings:
    "M12 9a3 3 0 1 0 .01 0M9 4L10 2h4l1 2 2 1 3 0 2 4-2 2v2l2 2-2 4h-3l-2 1-1 2h-4l-1-2-2-1H4l-2-4 2-2v-2L2 9l2-4h3Z",
  add: "M5 12h14M12 5v14",
  next: "M4 12h16M14 6l6 6-6 6",
  close: "M6 6l12 12M18 6L6 18",
  sound: "M3 9h4l5-5v16l-5-5H3ZM16 9q3 3 0 6M19 6q6 6 0 12",
  mic: "M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4",
  more: "M4 12h.1M12 12h.1M20 12h.1",
  date: "M3 6H21V21H3ZM3 11H21M8 3V8M16 3V8",
  cloud: "M6 18a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1 0 8Z",
  check: "M4 12l5 5 11-11",
};
export const icon = (k) =>
  `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k === "more" ? 4 : 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
export const $ = (s) => document.querySelector(s),
  page = $("#page"),
  dialog = $("dialog");
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export const clean = (s) =>
  DOMPurify.sanitize(s, {
    ALLOWED_TAGS: [
      "p",
      "b",
      "strong",
      "em",
      "i",
      "mark",
      "ul",
      "ol",
      "li",
      "h3",
      "h4",
      "br",
      "code",
      "div",
      "span",
      "table",
      "tbody",
      "tr",
      "td",
      "th",
    ],
    ALLOWED_ATTR: ["class"],
  }).replace(/class="(?!rule"|formula"|marker")[^"]*"/g, "");
export const btn = (action, label, cls = "", value = "") =>
  `<button type="button" class="${cls}" data-a="${action}" data-v="${esc(value)}">${label}</button>`;
export const input = (key, label, value = "", type = "text", attrs = "") =>
  `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
export const select = (k, list, v) =>
  `<select name="${k}">${Object.entries(list)
    .map(
      ([key, label]) =>
        `<option value="${esc(key)}" ${v == key ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("")}</select>`;
export const num = (n, one = "карточка", few = "карточки", many = "карточек") =>
  n +
  " " +
  (n % 100 >= 11 && n % 100 <= 14
    ? many
    : n % 10 === 1
      ? one
      : n % 10 >= 2 && n % 10 <= 4
        ? few
        : many);
export function modal(title, html) {
  document.body.append(
    $("#toast") ||
      Object.assign(document.createElement("div"), { id: "toast" }),
  );
  dialog.innerHTML =
    '<div class="row"><h2>' +
    esc(title) +
    "</h2>" +
    btn("close", icon("close"), "round") +
    "</div>" +
    html;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
let timer;
export function toast(message) {
  const t =
    $("#toast") ||
    Object.assign(document.createElement("div"), { id: "toast" });
  (dialog.open ? dialog : document.body).append(t);
  t.textContent = message;
  t.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (t.hidden = true), 3600);
}
export function speak(text) {
  if (!window.speechSynthesis) return toast("Озвучивание недоступно");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = cfg.rate;
  u.voice =
    speechSynthesis.getVoices().find((v) => v.name === cfg.voice) || null;
  u.onerror = (e) => {
    if (!["canceled", "interrupted"].includes(e.error))
      toast("Не удалось озвучить. Проверьте английский голос устройства");
  };
  speechSynthesis.speak(u);
}

// One color per pair of levels, with a separate shade for mastery.
const levelColors = [
  "#cb2938", "#ff9e39", "#ffdf54", "#a4df57", "#138044", "#03452e",
];
export function levelBadge(level) {
  return `<strong class="levelBadge" style="--level-bg:${levelColors[Math.floor(level / 2)]};--level-fg:${level < 2 || level >= 8 ? "#fff" : "#102817"}" aria-label="Уровень ${level} из 10">${level}/10</strong>`;
}
