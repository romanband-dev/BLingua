export const G = "Grammar",
  E = "Expressions",
  T = "Topics",
  D = "Daily",
  types = [G, E, T, D],
  names = { Grammar: "Грамматика", Expressions: "Выражения" };
export const nums = [1, 2, 3],
  fields = (t) =>
    t === T
      ? ["question", "answer", "category"]
      : [
          ...(t === G
            ? ["title"]
            : ["expression_en", "meaning_en", "translation_ru"]),
          "description_html",
          ...nums.flatMap((i) => [
            "example_" + i + "_en",
            "example_" + i + "_ru",
          ]),
          ...(t === E ? ["transcription"] : []),
          "category",
        ];
export const cols = (t) =>
  t === T
    ? [
        "id",
        "question",
        "answer",
        "last_used",
        "created_at",
        "updated_at",
        "category",
      ]
    : t === D
      ? ["id", "session", "created_at", "updated_at"]
      : [
          "id",
          ...fields(t).slice(0, t === E ? -2 : -1),
          "review_level",
          "review_last",
          "review_next",
          "sprint_progress_json",
          "created_at",
          "updated_at",
          ...(t === E ? ["transcription"] : []),
          "category",
        ];
export const title = (r) => r.title || r.expression_en || r.question,
  tags = (r) =>
    r.category
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
export const defaults = {
  days: [1, 2, 3, 5, 7, 10, 14, 21, 30, 60],
  fast: 3,
  slow: 7,
  count: 10,
  rate: 1,
  voice: "",
  theme: "light",
  url: "",
  sheet: "",
};
export function day(offset = 0, date = new Date()) {
  const d = new Date(date);
  d.setDate(d.getDate() + offset);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const due = (r) => !r.review_next || r.review_next <= day();
export function create(type, data) {
  const now = new Date().toISOString();
  if ([T, D].includes(type))
    return {
      type,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
      ...(type === T ? { last_used: "", category: "Speaking" } : {}),
      ...data,
    };
  return {
    type,
    id: crypto.randomUUID(),
    review_level: 0,
    review_last: "",
    review_next: "",
    sprint_progress_json: "{}",
    created_at: now,
    updated_at: now,
    ...data,
  };
}
export function validate(r) {
  if (
    !/^[-\w]+$/.test(r.id) ||
    r.id in Object.prototype ||
    !Number.isFinite(Date.parse(r.updated_at))
  )
    throw Error("Проверьте id и updated_at");
  if (r.type === D) {
    if (!JSON.parse(r.session)?.date) throw Error("Повреждена тренировка");
    return r;
  }
  if (r.type === E) r.transcription ??= "";
  if (
    !types.includes(r.type) ||
    !r.id ||
    fields(r.type)
      .filter((k) => k !== "transcription")
      .some((k) => typeof r[k] !== "string" || !r[k].trim()) ||
    !tags(r).length
  )
    throw Error("Заполните все поля материала");
  if (r.type === T) return r;
  if (
    !Number.isInteger(r.review_level) ||
    r.review_level < 0 ||
    r.review_level > 10
  )
    throw Error("Уровень от 0 до 10");
  for (const k of ["review_next", "review_last"])
    if (r[k] && !/^\d{4}-\d\d-\d\d$/.test(r[k]))
      throw Error("Введите дату ГГГГ-ММ-ДД");
  const p = JSON.parse(r.sprint_progress_json);
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.values(p).some(
      (s) =>
        !s ||
        !Array.isArray(s.history) ||
        s.history.some((x) => !x || typeof x.date !== "string") ||
        !Number.isInteger(s.level) ||
        s.level < 0 ||
        s.level > 10,
    )
  )
    throw Error("Некорректный прогресс спринта");
  return r;
}
export function review(r, grade, cfg) {
  const up = grade === 1 && r.review_last !== day();
  const level = Math.max(
    0,
    Math.min(10, r.review_level + (grade === -1 ? -1 : +up)),
  );
  return {
    ...r,
    review_level: level,
    review_last: day(),
    review_next: day(
      grade < 0 || (r.review_last === day() && r.review_next === day(1))
        ? 1
        : cfg.days[Math.max(0, level - 1)],
    ),
  };
}
export function cards(r) {
  if (r.type !== E) return [];
  const p = JSON.parse(r.sprint_progress_json);
  return [0, ...nums].map((i) => {
    const id = r.id + "-" + i;
    return {
      id,
      parent: r.id,
      ru: i ? r["example_" + i + "_ru"] : r.translation_ru,
      en: i ? r["example_" + i + "_en"] : r.expression_en,
      level: p[id]?.level || 0,
      history: p[id]?.history || [],
      next: p[id]?.next || "",
    };
  });
}
export function sprint(r, c, result, time, cfg) {
  const p = JSON.parse(r.sprint_progress_json),
    h = c.history;
  const gap =
    result === "skip"
      ? 2
      : result === "bad"
        ? 3
        : time > cfg.slow
          ? 5
          : time > cfg.fast
            ? 10
            : 0;
  const promoted =
    !gap && c.level < 10 && !h.some((a) => a.date === day() && a.promoted);
  const level = Math.max(0, c.level + (result !== "ok" ? -1 : +promoted));
  p[c.id] = {
    id: c.id,
    level,
    next: gap ? day() : day(cfg.days[Math.max(0, level - 1)]),
    history: [...h, { date: day(), result, time, promoted }],
  };
  return { gap, row: { ...r, sprint_progress_json: JSON.stringify(p) } };
}
export function normalize(s) {
  return s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9']/g, " ")
    .replace(/\bwon't\b/g, "will not")
    .replace(/\b(can't|cannot)\b/g, "can not")
    .replace(/n't\b/g, " not")
    .replace(/'m\b/g, " am")
    .replace(/'re\b/g, " are")
    .replace(/'ll\b/g, " will")
    .replace(/'ve\b/g, " have")
    .replace(/\b(it|that|there|he|she|what|who)'s\b/g, "$1 is")
    .replace(/\s+/g, " ")
    .trim();
}
