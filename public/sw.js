const BUILD_ID = new URL(self.location.href).searchParams.get('build') || 'v1';
const CACHE_VERSION = `eshragh-pwa-${BUILD_ID}`;
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;

const PRECACHE_URLS = [
  '/',
  '/favicon.ico',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/favicon-16.png',
  '/icons/favicon-32.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

const OFFLINE_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>اشراق — حالت آفلاین</title>
  <style>
    body { margin: 0; font-family: Tahoma, sans-serif; background: #F4F5F9; color: #080A4F; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; text-align: center; }
    .card { max-width: 360px; background: #fff; border-radius: 18px; padding: 28px 22px; box-shadow: 0 12px 32px rgba(8,10,79,0.08); }
    h1 { font-size: 18px; margin: 0 0 10px; }
    p { font-size: 13px; color: #5A5F72; line-height: 1.8; margin: 0 0 18px; }
    button { background: #080A4F; color: #fff; border: 0; border-radius: 10px; padding: 10px 20px; font-size: 13px; font-weight: bold; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>اتصال اینترنت برقرار نیست</h1>
    <p>سامانه اشراق روی دستگاه شما نصب شده است، اما برای دریافت اطلاعات زنده از دیتابیس نیاز به اتصال اینترنت دارد.</p>
    <button onclick="window.location.reload()">تلاش مجدد</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache live API endpoints or Vite dev HMR endpoints
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/src/')
  ) {
    return;
  }

  // HTML navigations: Network-First, fall back to cached shell or offline page
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = (await caches.match(request)) || (await caches.match('/'));
          if (cachedShell) return cachedShell;
          return new Response(OFFLINE_HTML, {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        })
    );
    return;
  }

  // Static build assets (/assets/*, /icons/*, fonts): Cache-First with background refresh
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            const contentType = response?.headers?.get('content-type') || '';
            if (
              response &&
              response.ok &&
              response.type === 'basic' &&
              !contentType.includes('text/html')
            ) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});
