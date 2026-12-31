/* Shows the alerts that the server sends while the app is closed. It keeps no pages: without connection the site works as before. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let a = {};
  try {
    a = e.data.json();
  } catch {
    /* an empty message */
  }
  const base = self.registration.scope.replace(/\/$/, "");
  e.waitUntil(self.registration.showNotification(a.title || "Airport", { body: a.body, tag: a.tag, renotify: !!a.tag, icon: `${base}/icon-192.png`, data: { url: a.url || "/", stay: !!a.stay } }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(
    (async () => {
      const base = self.registration.scope.replace(/\/$/, "");
      const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const page = pages.find((c) => c.url.startsWith(base));
      if (!page) return self.clients.openWindow(base + url);
      page.postMessage(e.notification.data && e.notification.data.stay ? { look: true } : { open: url });
      return page.focus();
    })(),
  );
});
