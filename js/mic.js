import { api } from "./store.js";
let cancel,
  cloud = false;
export function stopMic() {
  const previous = cancel;
  cancel = null;
  previous?.();
}
export function finishMic() {
  cancel?.finish?.();
}
export function useCloud() {
  cloud = true;
}
const errors = {
  "not-allowed":
    "Браузер запретил распознавание речи. Проверьте доступ для этого сайта.",
  "service-not-allowed": "Служба распознавания отключена в браузере.",
  "audio-capture": "Микрофон занят или недоступен.",
  network: "Нет связи со службой распознавания браузера.",
  "no-speech": "Не удалось услышать ответ. Нажмите микрофон.",
  "language-not-supported": "Распознавание английского недоступно.",
  NotAllowedError: "Нет разрешения на микрофон для этого сайта.",
  NotFoundError: "Микрофон не найден.",
};
export function listenEnglish(options) {
  stopMic();
  window.speechSynthesis?.cancel();
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (cloud) return record(options);
  if (!Speech) return options.error("В этом браузере нет распознавания речи.");
  let mic,
    started,
    onset,
    heard = false,
    timer;
  const cleanup = () => {
    clearTimeout(timer);
    if (cancel === cleanup) cancel = null;
    try {
      mic?.abort();
    } catch {}
  };
  cancel = cleanup;
  const fail = (code) => {
    if (cancel !== cleanup) return;
    stopMic();
    options.error(errors[code] || "Распознавание прервано · " + code);
  };
  try {
    mic = new Speech();
    mic.lang = "en-US";
    mic.continuous = !!options.long;
    mic.interimResults = true;
    mic.maxAlternatives = 1;
    cleanup.finish = () => mic.stop();
    timer = setTimeout(() => fail("network"), 7000);
    mic.onstart = () => {
      if (cancel !== cleanup) return;
      clearTimeout(timer);
      started = performance.now();
      options.ready();
    };
    mic.onspeechstart = () => {
      onset ??= performance.now();
    };
    mic.onresult = (e) => {
      if (cancel !== cleanup) return;
      const parts = Array.from(e.results);
      const text = parts
        .map((x) => x[0].transcript)
        .join(" ")
        .trim();
      if (!text) return;
      if (parts.at(-1).isFinal === false) {
        options.partial?.(text);
        return;
      }
      heard = true;
      if (!options.long) stopMic();
      options.result(
        text,
        started && onset ? Math.max(0, (onset - started) / 1000) : null,
      );
    };
    mic.onerror = (e) => fail(e.error);
    mic.onend = () => {
      if (cancel !== cleanup) return;
      if (!heard) return fail("no-speech");
      clearTimeout(timer);
      cancel = null;
      options.end?.();
    };
    mic.start();
  } catch (e) {
    fail(e.name);
  }
}
async function record(options) {
  let stream, rec, context, timer, started, onset, last;
  const chunks = [];
  function release() {
    clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    context?.close().catch(() => {});
  }
  function abort() {
    if (rec?.state === "recording") rec.stop();
    release();
  }
  cancel = abort;
  function fail(e) {
    if (cancel !== abort) return;
    stopMic();
    options.error(errors[e.name] || e.message || "Ошибка записи");
  }
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw Error("Браузер не поддерживает запись");
    context = new AudioContext();
    await context.resume();
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (cancel !== abort) {
      release();
      return;
    }
    const mimeType = [
      "audio/webm;codecs=opus",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ].find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType) throw Error("Нет совместимого формата записи");
    rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48000 });
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    abort.finish = () => {
      if (rec.state === "recording") rec.stop();
    };
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onerror = (e) => fail(e.error);
    rec.onstop = async () => {
      release();
      if (cancel !== abort) return;
      try {
        options.progress("Распознаю…");
        const blob = new Blob(chunks, { type: mimeType });
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        if (cancel !== abort) return;
        const { text } = await api("transcribe", {
          data,
          format: mimeType.split("/")[1].split(";")[0],
        });
        if (cancel !== abort) return;
        if (!text?.trim()) throw Error("Ответ не распознан");
        cancel = null;
        options.result(text.trim(), onset ? (onset - started) / 1000 : null);
        options.end?.();
      } catch (e) {
        fail(e);
      }
    };
    rec.start();
    started = performance.now();
    options.ready();
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const now = performance.now();
      if (
        Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length) >
        0.015
      ) {
        onset ??= now;
        last = now;
      }
      if (!options.long && !onset && now - started > 10000)
        return fail(Error(errors["no-speech"]));
      if (
        (!options.long && last && now - last > 950) ||
        now - started > (options.long ? 90000 : 18000)
      )
        abort.finish();
    }, 80);
  } catch (e) {
    fail(e);
  }
}
