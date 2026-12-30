import { defaults, validate, create, T } from "./model.js";
import { demo } from "./demo.js";
function demoTopics() {
  return [
    [
      "What do you do on weekends?",
      "I go cycling because it helps me relax. I usually ride by the lake.",
    ],
    [
      "Do you like cooking?",
      "Yes, I enjoy trying new recipes. Last week I made soup.",
    ],
    [
      "How do you get to work?",
      "I take the bus because it is cheap. The stop is near my house.",
    ],
  ].map(([question, answer]) => create(T, { question, answer }));
}
const open = indexedDB.open("lingo", 1);
open.onupgradeneeded = () => open.result.createObjectStore("kv");
const db = await new Promise((ok, no) => {
  open.onsuccess = () => ok(open.result);
  open.onerror = () => no(open.error);
});
function io(k, v) {
  return new Promise((ok, no) => {
    const tx = db.transaction("kv", v === undefined ? "readonly" : "readwrite"),
      s = tx.objectStore("kv");
    const req = v === undefined ? s.get(k) : s.put(v, k);
    tx.oncomplete = () => ok(req.result);
    tx.onabort = () => no(tx.error);
  });
}
export function audioCache(key, value) {
  return io("speech:" + key, value);
}
export let cfg = { ...defaults, ...(await io("config")) },
  state,
  busy = false,
  error = "";
export const changed = () => window.dispatchEvent(new Event("statuschange"));
const key = () => cfg.url || "demo";
export async function load() {
  state = (await io(key())) || {
    rows: cfg.url ? [] : demo(),
    pending: {},
    conflicts: {},
    last: "",
  };
  for (const row of state.rows)
    if (row.type === "Expressions") row.transcription ??= "";
  if (!cfg.url && !state.seedTopics) {
    state.rows.push(...demoTopics());
    state.seedTopics = true;
    await persist();
  }
  if (!state.revision) await persist();
}
// A stale tab must never overwrite another tab's offline queue.
let blocked = false;
function persist() {
  const k = key(),
    before = state.revision;
  state.revision = crypto.randomUUID();
  const snapshot = structuredClone(state);
  return new Promise((ok, no) => {
    const tx = db.transaction("kv", "readwrite"),
      s = tx.objectStore("kv"),
      req = s.get(k);
    tx.onabort = () => {
      blocked = true;
      error =
        "Не удалось записать кеш. Проверьте свободное место и перезагрузите страницу. Если открыто несколько вкладок, оставьте одну.";
      changed();
      no(Error(error));
    };
    tx.oncomplete = () => ok();
    req.onsuccess = () => {
      if (req.result?.revision !== before) {
        tx.abort();
        return;
      }
      s.put(snapshot, k);
    };
  });
}
await load();
export async function configure(next) {
  if (busy) throw Error("Дождитесь синхронизации");
  if (next.url !== cfg.url && Object.keys(state.pending).length)
    throw Error(
      "В очереди есть изменения для прежнего адреса. Сначала синхронизируйте их через прежний /exec. Новый адрес не сохранён.",
    );
  await io("config", next);
  cfg = next;
  error = "";
  await load();
}
export async function api(
  action,
  payload = {},
  config = cfg,
  token = config.token,
) {
  if (token && token.length < 32)
    throw Error("Токен владельца должен содержать минимум 32 символа");
  if (
    !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(
      config.url,
    ) ||
    !token
  )
    throw Error("Укажите адрес /exec и токен");
  let res;
  try {
    res = await fetch(config.url, {
      method: "POST",
      credentials: "omit",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, token, ...payload }),
      signal: AbortSignal.timeout(
        ["daily", "writing", "speaking"].includes(action) ? 180000 : 45000,
      ),
    });
  } catch (e) {
    if (e.name === "TimeoutError")
      throw Error("Сервер не ответил вовремя. Повторите запрос.");
    if (!navigator.onLine)
      throw Error("Нет сети. Изменения остаются на устройстве.");
    throw Error(
      "Не удалось связаться с Apps Script. Откройте /exec в приватном окне и проверьте доступ без входа в Google. " +
        e.message,
    );
  }
  if (!res.ok) throw Error("Apps Script · HTTP " + res.status);
  let json;
  try {
    json = await res.json();
  } catch {
    throw Error(
      "Вместо ответа API получена страница или некорректный JSON. Проверьте адрес /exec и доступ «Все» в развёртывании.",
    );
  }
  if (!json.ok)
    throw Object.assign(Error(json.error || "Ошибка API"), { code: json.code });
  if (action === "check" && Number.isInteger(json.data?.count))
    return json.data;
  if (action === "check" || action === "sync") {
    if (!Array.isArray(json.data?.rows) || !Array.isArray(json.data?.conflicts))
      throw Error(
        "Проверьте версию Apps Script. Формат ответа не поддерживается.",
      );
    for (const row of json.data.rows) {
      try {
        validate(row);
      } catch (e) {
        throw Error("Лист " + row.type + " · ID " + row.id + " · " + e.message);
      }
    }
  }
  return json.data;
}
export const find = (id) => state.rows.find((r) => r.id === id);
function replace(id, row) {
  state.rows = state.rows.filter((r) => r.id !== id);
  if (row) state.rows.push(row);
}
function stage(row, remove) {
  if (blocked) throw Error(error);
  const { id, type } = row,
    old = find(id);
  if ((!old && remove) || (old && old.updated_at !== row.updated_at))
    throw Error("Запись изменилась. Откройте её заново.");
  if (state.conflicts[id]) throw Error("Разрешите конфликт в настройках");
  const next = remove
    ? null
    : validate({
        ...row,
        updated_at: new Date(
          Math.max(Date.now(), Date.parse(row.updated_at) + 1),
        ).toISOString(),
      });
  if (cfg.url)
    state.pending[id] = {
      id,
      type,
      base: state.pending[id]?.base ?? old?.updated_at ?? "",
      row: next,
      op: crypto.randomUUID(),
    };
  replace(id, next);
}
export async function save(row, remove = false, send = true) {
  return saveBatch([row], send, remove);
}
export async function saveBatch(rows, send = true, remove = false) {
  const before = { rows: state.rows, pending: { ...state.pending } };
  try {
    for (const r of rows) stage(r, remove);
  } catch (e) {
    Object.assign(state, before);
    throw e;
  }
  await persist();
  changed();
  if (send) sync();
}
export async function resolve(id, useLocal) {
  if (busy) throw Error("Дождитесь синхронизации");
  const remote = state.conflicts[id].remote;
  if (useLocal) {
    const p = state.pending[id];
    p.base = remote?.updated_at || "";
    p.op = crypto.randomUUID();
    if (p.row) {
      p.row.updated_at = new Date(
        Math.max(Date.now(), Date.parse(remote?.updated_at || 0) + 1),
      ).toISOString();
      replace(id, p.row);
    }
  } else {
    replace(id, remote);
    delete state.pending[id];
  }
  delete state.conflicts[id];
  await persist();
  sync();
}
export const materials = () =>
  state.rows.filter((r) => ["Grammar", "Expressions"].includes(r.type));
async function exchange(batch) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api("sync", { batch });
    } catch (e) {
      if (
        attempt >= 2 ||
        !(
          e.code === "BUSY" ||
          /таймаут блокировки|lock timeout/i.test(e.message)
        )
      )
        throw e;
      await new Promise((resolve) =>
        setTimeout(resolve, 1000 * 2 ** attempt + Math.random() * 700),
      );
    }
  }
}
let again = false;
export async function sync() {
  if (blocked || !cfg.url) return;
  if (busy) {
    if (Object.keys(state.pending).length) again = true;
    return;
  }
  busy = true;
  error = "";
  changed();
  const batch = Object.values(state.pending).filter(
    (p) => !state.conflicts[p.id],
  );
  try {
    const { rows, conflicts } = await exchange(batch);
    const remote = new Map(rows.map((r) => [r.id, r]));
    if (remote.size !== rows.length) throw Error("Повторяющиеся ID в таблице");
    for (const p of batch) {
      const live = state.pending[p.id];
      if (conflicts.includes(p.id))
        state.conflicts[p.id] = { remote: remote.get(p.id) || null };
      else if (live.op === p.op) delete state.pending[p.id];
      else live.base = p.row?.updated_at || "";
    }
    for (const p of Object.values(state.pending)) {
      if (state.conflicts[p.id])
        state.conflicts[p.id].remote = remote.get(p.id) || null;
      if (p.row) remote.set(p.id, p.row);
      else remote.delete(p.id);
    }
    state.rows = [...remote.values()];
    state.last = new Date().toISOString();
    await persist();
  } catch (e) {
    error = e.message;
  } finally {
    busy = false;
    changed();
    if (again) {
      again = false;
      sync();
    }
  }
}
window.addEventListener("online", sync);
window.addEventListener("offline", changed);
