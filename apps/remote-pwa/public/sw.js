const CACHE_NAME = 'arial-remote-v5';

self.addEventListener('message', (e) => {
  if (e?.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((c) => c.addAll(['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/logo.png']))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.pathname.startsWith('/v1/') || u.pathname.startsWith('/hologram/') || u.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && u.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});

self.addEventListener('push', (e) => {
  let payload = {};
  try {
    payload = e.data ? e.data.json() : {};
  } catch {
    const raw = e.data ? e.data.text() : '';
    payload = { title: 'ARIAL', body: raw || 'Tap to talk.' };
  }

  const eventId = String(payload.eventId || '');
  const eventType = String(payload.eventType || payload.type || 'pc_alert');
  const title = String(payload.title || 'ARIAL').slice(0, 48);
  const body = String(payload.body || 'Tap to talk.').slice(0, 220);
  const tag = String(payload.tag || eventId || 'arial-reach');
  const at = Number(payload.at || payload.ts) || Date.now();
  const urgent = Boolean(payload.urgent || eventType === 'approval_needed' || eventType === 'task_failed');
  const defaultRoute =
    payload.route && String(payload.route).startsWith('/')
      ? String(payload.route)
      : `/?reach=1&n=${encodeURIComponent(title)}&m=${encodeURIComponent(body)}&t=${at}`;

  e.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag,
        renotify: true,
        vibrate: [90, 50, 90],
        timestamp: at,
        requireInteraction: urgent,
        data: {
          route: defaultRoute,
          eventId,
          eventType,
          title,
          body,
          at,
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
  const rawRoute =
    typeof data.route === 'string' && data.route.startsWith('/')
      ? data.route
      : `/?reach=1&n=${encodeURIComponent(data.title || 'ARIAL')}&m=${encodeURIComponent(data.body || '')}&t=${Number(data.at) || Date.now()}`;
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
            title: String(data.title || ''),
            body: String(data.body || ''),
            at: Number(data.at) || Date.now(),
          });
          return;
        } catch {}
      }
      await self.clients.openWindow(targetUrl.href);
    })()
  );
});
