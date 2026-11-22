// Pulled into the generated service worker (vite.config.js importScripts).
// The push itself is empty; the words come from the cache src/push.js keeps up to date.
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let words = { title: 'Stok Dapur', body: 'Something expires tomorrow. Open Stok Dapur to see what.', days: {} };
      try {
        const saved = await (await caches.open('stok-push')).match('/push-text');
        if (saved) words = await saved.json();
      } catch {
        /* show the plain words */
      }
      // iPhone requires every push to show something, so there is always a notification.
      await self.registration.showNotification(words.title || 'Stok Dapur', {
        body: words.days[local(new Date())] || words.body,
        icon: '/icon-192.png',
        tag: 'expiry',
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => (all[0] ? all[0].focus() : self.clients.openWindow('/'))),
  );
});
