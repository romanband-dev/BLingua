import { cfg, state, configure, api, sync, resolve, error } from "./store.js";
import { $, btn, page, select, input, esc, toast } from "./ui.js";
function report(message) {
  const note = $("#connection");
  if (note) note.textContent = message;
}
function unsaved() {
  const f = $("#settings").elements;
  return (
    f.url.value.trim() !== cfg.url || f.token.value.trim() !== (cfg.token || "")
  );
}
export function statusInfo() {
  if (!$("#conflicts")) return;
  $("#last").textContent =
    "Последняя синхронизация · " +
    (state.last ? new Date(state.last).toLocaleString("ru") : "—") +
    " · В очереди " +
    Object.keys(state.pending).length;
  $("#conflicts").innerHTML =
    (error
      ? '<p class="danger">Сохранённое подключение · ' + esc(error) + "</p>"
      : "") +
    Object.entries(state.conflicts)
      .map(
        ([id, c]) =>
          `<div class="panel"><h3>Конфликт версий</h3>${[
            ["Устройство", state.pending[id].row],
            ["Таблица", c.remote],
          ]
            .map(
              ([k, r]) =>
                "<details><summary>" +
                k +
                "</summary><pre>" +
                esc(JSON.stringify(r, null, 2) || "Удалено") +
                "</pre></details>",
            )
            .join(
              "",
            )}<p>Выберите версию для обеих копий</p>${btn("local", "Устройство", "", id)} ${btn("remote", "Таблица", "", id)}</div>`,
      )
      .join("");
}
const voices = () =>
  Object.fromEntries([
    ["", "Системный"],
    ...(window.speechSynthesis?.getVoices() || [])
      .filter((v) => v.lang.startsWith("en"))
      .map((v) => [v.name, v.name]),
  ]);
export function settings() {
  page.innerHTML = `<form id="settings" class="stack narrow">
 <div class="panel stack"><h2>Обучение</h2>
 <label>Тема${select("theme", { light: "Светлая", dark: "Тёмная" }, cfg.theme)}</label>
 ${input("count", "Карточек за тренировку", cfg.count, "number", "min=1 max=10000 required")}
 ${input("days", "Интервалы в днях для 10 уровней", cfg.days.join(", "))}
 <div class="grid">${["fast", "slow"].map((k, i) => input(k, i ? "Медленнее, с" : "Быстрее, с", cfg[k], "number", "min=0.1 step=0.1 required")).join("")}</div>
 <small>В «Повтори на слух» используется голос, созданный ИИ. При ошибке браузер может предложить запись ответа для платного распознавания OpenAI в спринте и Speaking.</small><label>Английский голос${select("voice", voices(), cfg.voice)}</label>
 ${input("rate", "Скорость озвучивания", cfg.rate, "number", "step=0.1 min=0.5 max=2 required")}<button class="primary">Сохранить</button></div>
 <div class="panel stack"><h2>Google Sheets</h2>
 ${input("sheet", "Ссылка на таблицу", cfg.sheet, "url")}${/^https:\/\/docs\.google\.com\/spreadsheets\//.test(cfg.sheet) ? '<a target="_blank" rel="noopener" href="' + esc(cfg.sheet) + '">Открыть таблицу</a>' : ""}
 ${input("url", "URL Apps Script · оставьте пустым для демо", cfg.url, "url")}
 ${input("token", "Токен владельца · минимум 32 символа", cfg.token, "password", "autocomplete=off")}
 <small id="last"></small><div id="connection" role="status"></div><div id="conflicts"></div><div class="wrap"><button class="primary">Сохранить</button>${btn("check", "Проверить Sheets")}${btn("sync", "Синхронизировать")}</div></div>
 <div class="panel stack"><h2>Генерация с AI</h2><label>Провайдер${select("provider", { OpenAI: "OpenAI", OpenRouter: "OpenRouter" }, cfg.provider)}</label>
 ${input("model", "Модель", cfg.model || "gpt-5.4-mini")}
 ${input("key", "Новый ключ · пустое поле сохранит текущий", "", "password", "autocomplete=new-password")}
 <small>Ключ отправляется только в сохранённый Apps Script и хранится в Script Properties. При смене провайдера задайте новый ключ.</small>
 ${btn("aiSettings", "Обновить AI на сервере", "primary")}${btn("testAI", "Проверить AI")}</div><div class="panel stack"><h2>Промпты</h2><small>Формат JSON и обязательные поля задаёт сервер.</small>${btn("prompts", "Загрузить с сервера")}<div id="prompts" class="stack"></div></div></form>`;
  statusInfo();
  const form = $("#settings");
  for (const field of [form.elements.url, form.elements.token])
    field.oninput = () =>
      report(
        unsaved()
          ? "Подключение изменено. Нажмите «Проверить Sheets», затем «Сохранить»."
          : "",
      );

  if (window.speechSynthesis)
    speechSynthesis.onvoiceschanged = () => {
      const v = $("[name=voice]");
      if (v) v.outerHTML = select("voice", voices(), v.value || cfg.voice);
    };
  $("#settings").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const f = e.target.elements,
        next = { ...cfg };
      for (const k of ["theme", "voice", "url", "token", "sheet"])
        next[k] = f[k].value.trim();
      for (const k of ["rate", "fast", "slow", "count"]) next[k] = +f[k].value;
      next.days = f.days.value.split(",").map(Number);
      if (
        next.days.length !== 10 ||
        next.days.some((n) => !Number.isInteger(n) || n < 1 || n > 3650) ||
        next.fast >= next.slow
      )
        throw Error("Проверьте 10 интервалов и порядок порогов");
      if (unsaved() && next.url) await api("check", {}, next);
      await configure(next);
      document.body.dataset.theme = cfg.theme;
      settings();
      sync();
      toast("Настройки сохранены");
    } catch (e) {
      report("Настройки не сохранены. " + e.message);
      toast(e.message);
    }
  };
}
let standards;
export const preferences = {
  prompts: async () => {
    const data = await api("prompts");
    standards = data.defaults;
    const labels = {
      Grammar: "Грамматика",
      Expressions: "Выражения",
      daily: "Задания дня",
      writing: "Письмо",
      speaking: "Речь",
    };
    $("#prompts").innerHTML =
      Object.keys(labels)
        .map(
          (k) =>
            `<details><summary>${labels[k]}</summary><textarea maxlength="2000" id="prompt-${k}">${esc(data.values[k])}</textarea>${btn("resetPrompt", "Вернуть стандартный", "", k)}</details>`,
        )
        .join("") + btn("savePrompts", "Сохранить промпты", "primary");
  },
  resetPrompt: (k) => ($("#prompt-" + k).value = standards[k]),
  savePrompts: async () => {
    await api("prompts", {
      values: Object.fromEntries(
        Object.keys(standards).map((k) => [k, $("#prompt-" + k).value]),
      ),
    });
    toast("Промпты сохранены");
  },
  local: (id) => resolve(id, true),
  remote: (id) => resolve(id, false),
  check: async () => {
    const f = $("#settings").elements;
    report("Проверяем введённый адрес…");
    try {
      const result = await api(
        "check",
        {},
        { url: f.url.value.trim(), token: f.token.value.trim() },
      );
      report(
        "Таблица доступна · записей " +
          (result.count ?? result.rows.length) +
          (unsaved()
            ? ". Нажмите «Сохранить», чтобы использовать это подключение."
            : ". Адрес совпадает с сохранённым."),
      );
    } catch (e) {
      report("Проверка введённого адреса · " + e.message);
    }
  },
  sync: async () => {
    if (unsaved())
      return report(
        "Сначала сохраните введённый адрес и токен. Синхронизация остановлена.",
      );
    if (!cfg.url) return report("Укажите адрес Apps Script и токен.");
    report("");
    await sync();
  },
  testAI: async () =>
    toast((await api("testAI")) ? "AI отвечает" : "Проверьте модель"),
  aiSettings: async () => {
    const f = $("#settings").elements,
      provider = f.provider.value,
      model = f.model.value.trim(),
      key = f.key.value.trim();
    f.key.value = "";
    await api("settings", { provider, model, key });
    await configure({ ...cfg, provider, model });
    toast("AI настроен");
  },
};
