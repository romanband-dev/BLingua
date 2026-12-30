import {
  G,
  T,
  E,
  names,
  fields,
  nums,
  cols,
  create,
  title,
  tags,
  validate,
} from "./model.js";
import { cfg, state, find, save, api } from "./store.js";
import {
  $,
  esc,
  btn,
  input,
  select,
  icon,
  levelBadge,
  modal,
  toast,
  dialog,
  page,
  clean,
} from "./ui.js";
export const categories = (rows) => [...new Set(rows.flatMap(tags))].sort();
export const matches = (r, selected) =>
  !selected.length || tags(r).some((t) => selected.includes(t));
export function filters(rows) {
  return `<details class="categories"><summary>Категории <span></span></summary><input placeholder="Найти категорию" oninput="for(const l of this.parentNode.querySelectorAll('label'))l.hidden=!l.textContent.toLowerCase().includes(this.value.toLowerCase())"><div class="wrap">${categories(
    rows,
  )
    .map(
      (t) =>
        `<label><input type="checkbox" name="tag" value="${esc(t)}">${esc(t)}</label>`,
    )
    .join("")}</div></details>`;
}
export const selected = (root) => {
  const list = Array.from(
    root.querySelectorAll("[name=tag]:checked"),
    (x) => x.value,
  );
  root.querySelector("summary span").textContent = list.length
    ? "· " + list.length
    : "";
  return list;
};
export const sound = (text) => btn("sound", icon("sound"), "round", text);
function renderLesson(html) {
  const lesson = document.createElement("template");
  lesson.innerHTML = clean(html);
  const rule =
    lesson.content.querySelector(".rule") ||
    lesson.content.querySelector(".formula");
  rule?.classList.add("main-rule");
  return lesson.innerHTML;
}
export const content = (r) =>
  r.question
    ? `<div class="example">${sound(r.answer)}${esc(r.answer)}</div>`
    : `<div class="lesson">${r.expression_en ? "<h3>" + esc(r.translation_ru) + "</h3>" + "<p>" + esc(r.transcription) + "</p>" + esc(r.meaning_en) : ""}${renderLesson(r.description_html)}</div>${nums.map((i) => `<div class="example">${sound(r["example_" + i + "_en"])}<b>${esc(r["example_" + i + "_en"])}</b><small>${esc(r["example_" + i + "_ru"])}</small></div>`).join("")}`;
const labels = {
  question: "Тема или вопрос",
  answer: "Прямой ответ + причина + деталь или пример",
  transcription: "Произношение латиницей · baNAAna",
  title: "Название",
  expression_en: "Выражение",
  meaning_en: "Значение на английском",
  translation_ru: "Перевод",
  category: "Категории через ;",
  description_html: "Описание HTML",
};
let type = G,
  table = false,
  sort = "created_at",
  dir = -1,
  editing,
  cell;
export function library(t, isTable) {
  type = t;
  table = isTable;
  sort = "created_at";
  dir = -1;
  const rows = state.rows.filter((r) => r.type === type);
  page.innerHTML =
    (table
      ? '<div class="wrap">' +
        [G, E, T]
          .map((x) => btn("tab", x, x === t ? "primary" : "", x))
          .join("") +
        btn("manual", "+ Строка", "", type) +
        "</div>"
      : "") +
    `<div class="tools"><input id="query" placeholder="Поиск…">${select("level", Object.fromEntries([["all", "Все уровни"], ...Array.from({ length: 11 }, (_, i) => ["l" + i, "Уровень " + i])]), "all")}${filters(rows)}</div><div id="results"></div>`;
  $("[name=level]").hidden = t === T;
  $(".tools").oninput = list;
  list();
}
export function list() {
  if (!$("#results")) return;
  const q = $("#query").value.toLowerCase(),
    level = $("[name=level]").value,
    chosen = selected(page);
  const rows = state.rows.filter(
    (r) =>
      r.type === type &&
      matches(r, chosen) &&
      (level === "all" || "l" + r.review_level === level) &&
      Object.values(r).join(" ").toLowerCase().includes(q),
  );
  rows.sort(
    (a, b) =>
      dir *
      String(a[sort]).localeCompare(String(b[sort]), "ru", { numeric: true }),
  );
  // Keep high-use columns visible without changing the Google Sheets schema.
  const first =
    type === T
      ? ["answer", "last_used", "category"]
      : [
          "review_level",
          "review_next",
          ...(type === E ? ["translation_ru"] : []),
          "category",
        ];
  const visible = [
    ...first,
    ...cols(type).filter((k) => !first.includes(k) && k !== "id"),
    "id",
  ];
  const headers = {
    ...labels,
    last_used: "Последний показ",
    review_level: "Ур.",
    review_next: "Повтор",
    category: "Категории",
    translation_ru: "Перевод",
    review_last: "Последний",
    title: "Название",
    expression_en: "Выражение",
    description_html: "Описание",
    meaning_en: "Значение",
    created_at: "Создано",
    updated_at: "Обновлено",
    sprint_progress_json: "Спринт",
  };
  $("#results").innerHTML = !rows.length
    ? '<div class="panel">Нет подходящих материалов</div>'
    : table
      ? `<div class="gridtable"><table><thead><tr><th>Запись</th>${visible
          .map(
            (k) =>
              "<th>" +
              btn(
                "sort",
                (headers[k] ||
                  k
                    .replace("example_", "Пример ")
                    .replace("_en", " EN")
                    .replace("_ru", " RU")) +
                  (sort === k ? (dir === 1 ? " ↑" : " ↓") : ""),
                "",
                k,
              ) +
              "</th>",
          )
          .join("")}</tr></thead><tbody>${rows
          .map(
            (r) =>
              "<tr><td>" +
              btn("view", esc(title(r)), "link", r.id) +
              "</td>" +
              visible
                .map(
                  (k) =>
                    '<td title="' +
                    esc(String(r[k]).slice(0, 240)) +
                    '">' +
                    btn(
                      "cell",
                      k === "review_level" ? levelBadge(r[k]) : esc(r[k]) || "—",
                      "",
                      r.id + ":" + k,
                    ) +
                    "</td>",
                )
                .join("") +
              "</tr>",
          )
          .join("")}</tbody></table></div>`
      : '<div class="grid">' +
        rows
          .map((r) =>
            btn(
              "view",
              `${r.type === T ? "" : levelBadge(r.review_level)}<h2>${esc(title(r))}</h2><span>${esc(r.translation_ru || r.category)}</span>`,
              "panel card",
              r.id,
            ),
          )
          .join("") +
        "</div>";
}
function editor(t, r = {}) {
  editing = r;
  modal(
    r.id ? "Редактирование" : names[t] || "Топик",
    `<form id="edit" class="stack">${fields(t)
      .map((k) =>
        k === "answer"
          ? `<label>${labels.answer}<textarea name="answer" required>${esc(r.answer)}</textarea></label>`
          : k === "description_html"
            ? `<label>Описание HTML<textarea name="description_html" required>${esc(r[k])}</textarea></label><div id="preview" class="lesson">${renderLesson(r[k] || "")}</div>`
            : input(
                k,
                labels[k] ||
                  "Пример " + k[8] + " · " + k.slice(-2).toUpperCase(),
                k === "category" && t === T ? r[k] || "Speaking" : r[k],
                "text",
                "required",
              ),
      )
      .join(
        "",
      )}<details id="fullpreview"><summary>Предпросмотр карточки</summary><div></div></details><button class="primary">Сохранить</button></form>`,
  );
  if (t !== T)
    $("[name=description_html]").oninput = (e) =>
      ($("#preview").innerHTML = renderLesson(e.target.value));
  function preview() {
    if (!$("#edit")) return;
    const data = Object.fromEntries(new FormData($("#edit")));
    $("#fullpreview div").innerHTML =
      "<h2>" + esc(title(data)) + "</h2>" + content(data);
  }
  $("#fullpreview").ontoggle = preview;
  $("#edit").oninput = () => {
    if ($("#fullpreview").open) preview();
  };
  $("#edit").onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (t !== T) data.description_html = clean(data.description_html);
    commit(r.id ? { ...r, ...data } : create(t, data)).catch((e) =>
      toast(e.message),
    );
  };
}
async function commit(row, remove = false) {
  if (
    !remove &&
    row.type === E &&
    (!row.id ||
      !find(row.id) ||
      find(row.id).transcription !== row.transcription) &&
    (!/^[a-zA-Z '\-]+$/.test(row.transcription) ||
      !/[A-Z]/.test(row.transcription))
  )
    throw Error(
      "Запишите произношение латиницей и выделите ударение заглавными буквами",
    );
  if (editing?.id === row.id && !find(row.id))
    throw Error("Запись уже удалена");
  await save(row, remove);
  dialog.close();
  window.dispatchEvent(new Event("refresh"));
  toast(remove ? "Удалено" : "Сохранено на устройстве");
}
export const actions = {
  tab: (t) => library(t, true),
  sort: (k) => {
    dir = sort === k ? -dir : 1;
    sort = k;
    list();
  },
  view: (id) => {
    const r = find(id);
    modal(
      title(r),
      `<div class="row wrap"><small>${r.type === T ? "Топик" : levelBadge(r.review_level)} · ${esc(r.category)}</small>${sound(title(r))}</div>${content(r)}${r.type === T ? "" : '<div class="wrap trainOne">' + btn("trainOne", "Повторить", "", id) + (r.type === E ? btn("sprintOne", "Спринт", "", id) : "") + "</div>"}<div class="row">${btn("edit", "Редактировать", "primary", id)}${btn("delete", "Удалить", "danger", id)}</div>`,
    );
  },
  edit: (id) => editor(find(id).type, find(id)),
  manual: (t) => editor(t),
  delete: (id) => {
    editing = find(id);
    modal(
      "Удалить материал?",
      `<p>${esc(title(editing))} и весь прогресс по этой карточке будут удалены.</p>${btn("confirm", "Удалить", "danger", id)}`,
    );
  },
  confirm: () => commit(editing, true),
  cell: (v) => {
    const [id, k] = v.split(":");
    editing = find(id);
    cell = k;
    const locked = ["id", "created_at", "updated_at"].includes(k);
    modal(
      k,
      `<textarea id="value" ${locked ? "readonly" : ""}>${esc(editing[k])}</textarea><div class="lesson" id="preview"></div>${locked ? "Системное поле" : btn("apply", "Сохранить", "primary")}`,
    );
    if (k === "description_html") {
      const x = $("#value");
      x.oninput = () => ($("#preview").innerHTML = renderLesson(x.value));
      x.oninput();
    }
  },
  apply: () =>
    commit({
      ...editing,
      [cell]:
        cell === "review_level" ? Number($("#value").value) : $("#value").value,
    }),
  add: () =>
    modal(
      "Добавить материал",
      '<div class="stack">' +
        [G, E]
          .map((t) => btn("new", icon(t) + names[t] || "Топик", "", t))
          .join("") +
        btn("manual", icon("mic") + "Топик", "", "Topics") +
        "</div>",
    ),
  new: (t) =>
    modal(
      names[t] || "Топик",
      `<div class="stack">${input("topic", t === G ? "Тема" : "Выражение")}<label>Что хотите изучить?<textarea name="note"></textarea></label>${cfg.url ? btn("ai", "Создать с AI", "primary", t) : "<small>Для генерации подключите AI в настройках.</small>"}${btn("blank", "Заполнить вручную", "", t)}</div>`,
    ),
  blank: (t) => editor(t, { [fields(t)[0]]: $("[name=topic]").value }),
  ai: async (t) => {
    const name = $("[name=topic]").value.trim(),
      note = $("[name=note]").value;
    if (!name) throw Error("Введите тему");
    const button = $("[data-a=ai]");
    button.disabled = true;
    button.textContent = "Создаём…";
    try {
      const data = await api("generate", { type: t, name, note });
      const values = Object.fromEntries(fields(t).map((k) => [k, data[k]]));
      validate(create(t, values));
      if (dialog.open && button.isConnected) {
        editor(t, values);
        $("#fullpreview").open = true;
      }
    } finally {
      button.disabled = false;
      button.textContent = "Создать с AI";
    }
  },
};
