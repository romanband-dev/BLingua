import { G, E, T, names, day, due, cards, title } from "./model.js";
import { dashboard, dailyActions, exitDaily } from "./daily.js";
import { materials, cfg, state, sync, busy, error } from "./store.js";
import {
  $,
  btn,
  icon,
  esc,
  modal,
  dialog,
  page,
  speak,
  toast,
  num,
} from "./ui.js";
import { library, list, actions } from "./library.js";
import { setup, trainOne, leave, training, running } from "./training.js";
import { settings, statusInfo, preferences } from "./settings.js";
const sections = {
  home: "Главная",
  ...names,
  review: "Повторение",
  sprint: "Спринт",
  data: "Данные",
  settings: "Настройки",
};
let current = "home";
const brand =
  '<div class="brand"><img src="icons/192.png" alt="">BLingua</div>';
const nav = (k) =>
  btn(
    "go",
    icon(k) + "<span>" + sections[k] + "</span>",
    current === k ? "active" : "",
    k,
  );
function practiceCount(rows, sprint) {
  const available = sprint ? rows.flatMap(r => cards(r).slice(0, 1)) : rows;
  const planned = available.filter(c => sprint ? !c.next || c.next <= day() : due(c));
  return !planned.length && available.length ? "Свободная практика" : num(planned.length);
}
function home() {
  const rows = materials(),
    n = rows.length,
    done = rows.filter((r) => r.review_level === 10).length,
    pct = n ? Math.round((done / n) * 100) : 0;
  page.innerHTML =
    dashboard() +
    `<div class="grid heroes">${["review", "sprint"].map((k, i) => `<article class="${k}"><img src="icons/${i ? "rocket" : "fox"}.svg" alt=""><div><div class="badge">${icon(k)}${i ? "Устный перевод" : "На сегодня"}</div><h2>${sections[k]}</h2><p>${practiceCount(rows,i)}</p>${btn("go", "Начать " + icon("next"), i ? "green" : "primary", k)}</div></article>`).join("")}</div>
 <h2 class="heading">Мой прогресс</h2><div class="panel overview"><div class="row"><div class="ring" style="--pct:${pct}%"><b>${pct}%</b></div><div><h3>${done} из ${n}</h3><small>Материалов изучено</small></div></div>
 <div class="stack">${[G, E]
   .map((t) => {
     const group = rows.filter((r) => r.type === t),
       d = group.filter((r) => r.review_level === 10).length;
     return `<div class="${t}"><div class="row"><b>${names[t]}</b><small>${d} / ${group.length}</small></div><progress max="${group.length || 1}" value="${d}"></progress></div>`;
   })
   .join("")}</div></div>
 <h2 class="heading">Мои материалы</h2><div class="shelves">${[G, E, T].map(shelf).join("")}</div>`;
}
function shelf(type) {
  const rows = state.rows
    .filter((r) => r.type === type)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const heading = btn(
    type === T ? "topics" : "go",
    `<b>${names[type] || "Топики"}</b><small>${rows.length}</small>${icon("next")}`,
    "shelfTitle",
    type,
  );
  const items = rows
    .map((r) =>
      btn(
        "view",
        `<i class="shelfIcon" aria-hidden="true">${icon(type === T ? "mic" : type)}</i><span>${esc(title(r))}<small>${esc(r.translation_ru || r.category.split(";").join(" · "))}</small></span>${type === T ? "" : "<small>Ур. " + r.review_level + "</small>"}`,
        "shelfItem",
        r.id,
      ),
    )
    .join("");
  return `<section class="panel shelf" data-kind="${type}">${heading}<div class="shelfScroll">${items || btn(type === T ? "manual" : "new", "+ Добавить", "link", type)}</div></section>`;
}
function status() {
  const label = error
    ? "Ошибка"
    : !navigator.onLine
      ? "Нет сети"
      : !cfg.url
        ? "Демо-режим"
        : busy
          ? "Синхронизация…"
          : error
            ? "Ошибка связи"
            : Object.keys(state.conflicts).length
              ? "Конфликт"
              : Object.keys(state.pending).length
                ? "В очереди"
                : "Синхронизировано";
  const statusButton = $(".status");
  statusButton.title = label;
  statusButton.setAttribute("aria-label", label);
  statusButton.innerHTML = "<i></i><span>" + label + "</span>";
  statusButton.classList.toggle(
    "pending",
    busy || !!Object.keys(state.pending).length,
  );
  $(".status").classList.toggle(
    "warn",
    !!error || !navigator.onLine || !!Object.keys(state.conflicts).length,
  );
  statusInfo();
  if (!busy && !running && !document.querySelector("#journey")) {
    if (current === "home") home();
    else list();
  }
}
function go(k) {
  exitDaily();
  leave();
  dialog.close();
  current = k;
  document.body.dataset.section = k;
  $("aside").innerHTML =
    brand +
    "<nav>" +
    Object.keys(sections).map(nav).join("") +
    btn("modes", icon("mic") + "Другие режимы", "desktopModes") +
    btn("more", icon("more") + "<span>Ещё</span>", "more") +
    "</nav>";
  $("header").innerHTML =
    `<div class="top">${brand}${btn("go", "", "status", "settings")}${btn("add", icon("add") + "<span>Добавить</span>", "primary add")}</div><div class="row title"><h1>${sections[k] || "Тренировка дня"}</h1>${k === "home" ? "<small>" + icon("date") + new Date().toLocaleDateString("ru", { weekday: "long", day: "numeric", month: "long" }) + "</small>" : ""}</div>`;
  page.innerHTML = "";
  if (k === G || k === E || k === "data")
    library(k === "data" ? G : k, k === "data");
  if (["review", "sprint"].includes(k)) setup(k);
  if (k === "settings") settings();
  status();
  scrollTo(0, 0);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    sync();
    if (
      !running &&
      !document.querySelector("#journey") &&
      !dialog.open &&
      current === "home"
    )
      home();
  }
});
const handlers = {
  ...dailyActions,
  daily: () => {
    go("journey");
    return dailyActions.daily();
  },
  practice: (v) => {
    go("journey");
    return dailyActions.practice(v);
  },
  trainOne: (id) => {
    go("journey");
    trainOne(id, false);
  },
  sprintOne: (id) => {
    go("journey");
    trainOne(id, true);
  },
  ...actions,
  ...training,
  ...preferences,
  go,
  sound: speak,
  close: () => dialog.close(),

  more: () =>
    modal(
      "Разделы",
      '<div class="stack">' +
        ["sprint", "data", "settings"].map(nav).join("") +
        btn("modes", "Другие режимы") +
        "</div>",
    ),
};
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a]");
  if (!b) return;
  try {
    await handlers[b.dataset.a](b.dataset.v, b);
  } catch (err) {
    toast(err.message);
  }
});
window.addEventListener("refresh", status);
window.addEventListener("statuschange", status);
document.body.dataset.theme = cfg.theme;
go("home");
sync();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
