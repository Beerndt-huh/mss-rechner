// Service Worker: legt alle Dateien der App ab, damit sie offline läuft.
// Antwortet sofort aus dem Speicher und holt im Hintergrund die neue Fassung
// (beim nächsten Öffnen ist dann das Update da).

const CACHE = 'mss-rechner-v1';
const FILES = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './src/app/catalog.js',
  './src/app/dom.js',
  './src/app/evaluate.js',
  './src/app/main.js',
  './src/app/state.js',
  './src/app/store.js',
  './src/app/views/grades.js',
  './src/app/views/results.js',
  './src/app/views/subjects.js',
  './src/core/blockOne.js',
  './src/core/blockTwo.js',
  './src/core/grade.js',
  './src/core/index.js',
  './src/core/rules.js',
  './src/core/semester.js',
  './src/core/singleGrades.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Seitenaufrufe (auch mit ?demo) bekommen immer die eine index.html.
    const key = req.mode === 'navigate' ? './index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    const fresh = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    });
    if (cached) {
      event.waitUntil(fresh.catch(() => {}));
      return cached;
    }
    return fresh;
  })());
});
