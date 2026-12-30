const CACHE_NAME = "washora-admin-v2";
const APP_SHELL = ["/", "/index.html", "/manifest.json", "/washora-logo.jpeg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});

self.addEventListener("push", (event) => {
  let reference;
  try { reference = event.data?.json().reference; } catch { /* The notification still opens Orders. */ }
  event.waitUntil(Promise.all([
    self.registration.showNotification("New Washora order", {
      body: "A customer requested a pickup. Tap to open Orders.",
      icon: "/washora-logo.jpeg",
      tag: /^WS-[A-F0-9]{24}$/.test(reference ?? "") ? reference : undefined,
    }),
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => client.postMessage("washora-new-order"));
    }),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    const client = clients.find((entry) => new URL(entry.url).origin === self.location.origin);
    if (!client) return self.clients.openWindow("/?orders=1");
    client.postMessage("washora-open-orders");
    return client.focus();
  }));
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const requestUrl = new URL(event.request.url);
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", clone));
          return response;
        })
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        return cached;
      }

      return fetch(event.request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return response;
        })
        .catch(() => caches.match("/index.html"));
    }),
  );
});
