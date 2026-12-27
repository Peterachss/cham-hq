/* Chạm HQ caches audited public assets only. */
const CACHE = "cham-hq-v105";
const SHELL = [
  "./", "./index.html", "./styles.css?v=105", "./merch.js?v=92", "./merch3d.js?v=105", "./merch3d.webp?v=92", "./app.js?v=105",
  "./firebase-config.js?v=105", "./live.js?v=105", "./operations-dashboard.mjs?v=2", "./reminder-plan.mjs?v=1", "./event-model.mjs", "./event-relations.mjs?v=2", "./preorder-details.mjs?v=2", "./notify-popup.js?v=92", "./manifest.webmanifest",
  "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-512-maskable.png"
];

const CACHEABLE = new Set([
  ...SHELL, "./judy-bust.webp?v=92", "./judy.webp",
  "./merch3d.webp?v=89", "./models/hoodie.glb?v=89", "./models/tee.glb?v=89",
  "./privacy.html", "./data-deletion.html",
].map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => /^cham-hq-v\d+$/.test(k) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* ------------------------------------------------------------------ *
 * notifications
 *
 * Every push must show something - iPhones cut a site off from push if it
 * receives one and stays silent - so a message that fails to parse still
 * turns into a plain notification rather than nothing.
 * ------------------------------------------------------------------ */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; }
  catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  const title = d.title || "Ch\u1ea1m HQ";
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || "",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    data: { url: d.url || "./" }
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope) && "focus" in w) {
        if ("navigate" in w) w.navigate(target);
        return w.focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});

/* Browsers occasionally swap a subscription out from under us. Tell the
   page so it can save the new one next time it opens. */
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((wins) =>
    wins.forEach((w) => w.postMessage({ type: "push-resubscribe" }))));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Only audited public shell assets enter Cache Storage. Auth, Firebase,
  // arbitrary same-origin paths and links with arbitrary query strings stay network-only.
  if (request.method !== "GET" || !CACHEABLE.has(request.url)) return;
  const fromCache = () => caches.open(CACHE).then(cache => cache.match(request));
  const fetchAsset = async () => {
    const response = await fetch(new Request(request, {cache: "no-cache"}));
    if (response.ok && !response.redirected) {
      try {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      } catch { /* Cache failures must not prevent the network response. */ }
    }
    return response;
  };
  if (new URL(request.url).pathname.includes("/icons/")) {
    event.respondWith(fromCache().then(response => response || fetchAsset()));
    return;
  }
  event.respondWith(fetchAsset().catch(async () =>
    await fromCache() || (request.mode === "navigate"
      ? await caches.open(CACHE).then(cache => cache.match("./index.html"))
      : undefined) || Response.error()
  ));
});
