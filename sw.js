// Semester OS service worker (from X): offline start for the app shell and versioned cache.
// Firestore keeps its own offline copy of your data in IndexedDB; the Firebase SDK files are
// cached here on first load so the app also opens offline.
// When releasing, bump VERSION here and APP_VERSION in js/app.js together.
const VERSION = '1.7.0';
const CACHE = `semester-os-${VERSION}`;
const ASSETS = [
  './',
  './fonts/nunito-latin-ext.woff2',
  './fonts/nunito-latin.woff2',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './index.html',
  './js/anim.js',
  './js/app.js',
  './js/date.js',
  './js/firebase-config.js',
  './js/firebase.js',
  './js/icons.js',
  './js/import/backups.js',
  './js/import/csv.js',
  './js/export-csv.js', './js/insights.js',
  './js/model/courses.js',
  './js/model/day.js',
  './js/model/deadlines.js',
  './js/model/habits.js',
  './js/model/plan-actions.js',
  './js/model/plan.js',
  './js/model/schedule.js',
  './js/model/sessions.js',
  './js/rain-sound.js',
  './js/scene-rain.js',
  './js/sfx.js',
  './js/store.js',
  './js/streak.js',
  './js/terms.js',
  './js/time.js',
  './js/ui.js',
  './js/views/common.js',
  './js/views/deadlines.js',
  './js/views/focus.js',
  './js/views/habits.js',
  './js/views/plan-board.js',
  './js/views/planner.js',
  './js/views/settings.js',
  './js/views/study.js',
  './js/views/today.js',
  './sounds/meow.mp3',
  './sounds/purr.mp3',
  './manifest.webmanifest',
  './styles.css',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => k.startsWith('semester-os-') && k !== CACHE)
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    // Versioned SDK files never change: cache-first so the app opens offline.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/tests/')) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match('./index.html')) || fetch(req);
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    return fetch(req);
  })());
});
