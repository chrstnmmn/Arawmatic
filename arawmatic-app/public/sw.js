// Arawmatic Service Worker — offline app shell caching + Web Push alerts & deep links.
const CACHE_NAME = "arawmatic-shell-v5";
const SHELL_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon-180.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never cache live API telemetry or commands
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-store" })
        .then((resp) => {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/", copy)).catch(() => {});
          return resp;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp.ok && (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/"))) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return resp;
      });
    })
  );
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = {
        title: "Arawmatic #01",
        body: "New dryer update.",
        tag: "",
        url: "/#live",
        badgeCount: 1,
      };
      if (event.data) {
        try {
          const parsed = event.data.json();
          if (parsed && typeof parsed === "object") {
            payload = { ...payload, ...parsed };
          }
        } catch {
          try {
            const text = event.data.text();
            if (text) payload.body = text;
          } catch {
            // ignore unreadable push payload
          }
        }
      }

      const title =
        typeof payload.title === "string" && payload.title.trim()
          ? payload.title.trim()
          : "Arawmatic #01";
      const body =
        typeof payload.body === "string" && payload.body.trim()
          ? payload.body.trim()
          : "New dryer update.";
      const options = {
        body,
        icon: new URL("/icons/icon-192.png", self.location.origin).href,
        data: { url: payload.url || "/#live" },
      };
      if (typeof payload.tag === "string" && payload.tag.trim()) {
        options.tag = payload.tag.trim();
      }

      try {
        await self.registration.showNotification(title, options);
      } catch {
        // Fallback minimal notification so WebKit never penalizes as a silent push
        await self.registration.showNotification(title, { body });
      }

      if (self.navigator && typeof self.navigator.setAppBadge === "function") {
        const count =
          typeof payload.badgeCount === "number" && payload.badgeCount > 0
            ? payload.badgeCount
            : 1;
        await self.navigator.setAppBadge(count).catch(() => {});
      }
    })()
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const appKey =
          event.oldSubscription &&
          event.oldSubscription.options &&
          event.oldSubscription.options.applicationServerKey;
        if (!appKey) return;
        await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appKey,
        });
      } catch {
        // Client will re-sync on next open
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/#live";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          try {
            client.postMessage({ type: "navigate", url: targetUrl });
          } catch {
            // ignore postMessage failure
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
