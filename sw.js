// Service Worker: legt alle Dateien der App ab, damit sie offline läuft.
// Jede Veröffentlichung bekommt einen eigenen Speicher (der Pages-Workflow ersetzt „dev“ durch den
// Commit). Ein neuer Service Worker lädt alle Dateien auf einmal; danach liefert er nur diesen
// vollständigen Satz aus, sodass nie alte und neue Dateien gemischt werden.

const CACHE = 'mss-rechner-dev';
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
  './src/app/backup.js',
  './src/app/catalog.js',
  './src/app/chart.js',
  './src/app/config.js',
  './src/app/dates.js',
  './src/app/schools.js',
  './src/app/dom.js',
  './src/app/evaluate.js',
  './src/app/leverage.js',
  './src/app/main.js',
  './src/app/notan.js',
  './src/app/oral.js',
  './src/app/pdf.js',
  './src/app/state.js',
  './src/app/store.js',
  './src/app/sync/code.js',
  './src/app/sync/engine.js',
  './src/app/sync/index.js',
  './src/app/sync/merge.js',
  './src/app/target.js',
  './src/app/topics.js',
  './src/app/toast.js',
  './src/app/undo.js',
  './src/app/version.js',
  './src/app/views/datesCard.js',
  './src/app/views/grades.js',
  './src/app/views/leverageCard.js',
  './src/app/views/more.js',
  './src/app/views/notanCard.js',
  './src/app/views/oralCard.js',
  './src/app/views/results.js',
  './src/app/views/subjects.js',
  './src/app/views/syncCard.js',
  './src/app/views/topicsCard.js',
  './src/app/views/trendChart.js',
  './src/core/blockOne.js',
  './src/core/blockTwo.js',
  './src/core/grade.js',
  './src/core/index.js',
  './src/core/needed.js',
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
    const cached = req.mode === 'navigate'
      ? await cache.match('./index.html')
      : await cache.match(req, { ignoreSearch: true });
    return cached ?? fetch(req);
  })());
});
