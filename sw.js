const prefix = "lingua-" + self.registration.scope + "-",
  version = prefix + "6.4";
const assets = [
  "./",
  "index.html",
  "manifest.json",
  "css/base.css",
  "css/layout.css",
  "vendor/purify.min.js",
  ...[
    "mic",
    "audio",
    "daily",
    "app",
    "library",
    "settings",
    "model",
    "demo",
    "store",
    "training",
    "ui",
  ].map((n) => "js/" + n + ".js"),
  "icons/192.png",
  "icons/512.png",
  "icons/fox.svg",
  "icons/rocket.svg",
];
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(version).then((c) => c.addAll(assets))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(prefix) && k !== version)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  if (
    e.request.method === "GET" &&
    e.request.url.startsWith(self.registration.scope)
  )
    e.respondWith(
      caches
        .open(version)
        .then(async (c) => (await c.match(e.request)) || fetch(e.request)),
    );
});
