const CACHE_NAME = 'arial-remote-v4';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(['/manifest.webmanifest', '/icon-192.png', '/icon-512.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.pathname.startsWith('/v1/') || u.pathname.startsWith('/hologram/') || u.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok && u.origin === self.location.origin) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(e.request))
  );
});

self.addEventListener('push', (e) => {
  let payload = {};
  try {
    payload = e.data ? e.data.json() : {};
  } catch {
    const raw = e.data ? e.data.text() : '';
    payload = { title: 'ARIAL', body: raw || 'New notification from ARIAL.' };
  }

  const eventId = String(payload.eventId || '');
  const eventType = String(payload.eventType || payload.type || 'pc_alert');
  const title = String(payload.title || 'ARIAL');
  const body = String(payload.body || 'New notification');
  const route = String(payload.route || '/?page=notifications');
  const tag = String(payload.tag || eventId || 'arial-notif');
  const urgent = Boolean(payload.urgent || eventType === 'approval_needed' || eventType === 'task_failed');

  e.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag,
        renotify: urgent,
        requireInteraction: urgent,
        data: {
          route,
          eventId,
          eventType,
          urgent,
        },
      });
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        try {
          client.postMessage({ type: 'arial-notification-push', payload });
        } catch {}
      }
    })()
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const rawRoute = typeof data.route === 'string' && data.route.startsWith('/') ? data.route : '/?page=notifications';
  const targetUrl = new URL(rawRoute, self.location.origin);
  if (targetUrl.origin !== self.location.origin) {
    targetUrl.pathname = '/';
    targetUrl.search = '?page=notifications';
  }
  const routePath = targetUrl.pathname + targetUrl.search + targetUrl.hash;

  e.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const sameOrigin = clients.find((c) => {
        try {
          return new URL(c.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });
      if (sameOrigin) {
        try {
          await sameOrigin.focus();
        } catch {}
        try {
          sameOrigin.postMessage({
            type: 'arial-notification-open',
            route: routePath,
            eventId: String(data.eventId || ''),
            eventType: String(data.eventType || ''),
          });
          return;
        } catch {}
      }
      await self.clients.openWindow(targetUrl.href);
    })()
  );
});
