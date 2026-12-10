// Service worker: after the first visit the whole app is served from the phone, so it works with no signal.
// The two constants below are written by tools/build-sw.mjs — run it after adding or changing files.
const VERSION = '1cdbd893c6f3';
const FILES = [
  './',
  './icons/icon-180.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './index.html',
  './manifest.webmanifest',
  './src/app.js',
  './src/calc/crcl.js',
  './src/calc/ivprep.js',
  './src/calc/vanc.js',
  './src/count/engine.js',
  './src/count/mask.js',
  './src/count/morph.js',
  './src/count/quality.js',
  './src/count/split.js',
  './src/count/worker.js',
  './src/data/catalog.js',
  './src/data/lookup.js',
  './src/data/pack.js',
  './src/data/store.js',
  './src/export/csv.js',
  './src/export/print.js',
  './src/scan/barcode.js',
  './src/ui/camera.js',
  './src/ui/contacts.js',
  './src/ui/counter.js',
  './src/ui/crcl.js',
  './src/ui/doc.js',
  './src/ui/dom.js',
  './src/ui/home.js',
  './src/ui/icons.js',
  './src/ui/iv.js',
  './src/ui/ivprep.js',
  './src/ui/log.js',
  './src/ui/photo.js',
  './src/ui/product.js',
  './src/ui/recon.js',
  './src/ui/ref.js',
  './src/ui/refs.js',
  './src/ui/renal.js',
  './src/ui/result.js',
  './src/ui/settings.js',
  './src/ui/soon.js',
  './src/ui/vanc.js',
  './src/ui/xreact.js',
  './styles.css',
];

const CACHE = 'night-rx-' + VERSION;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('night-rx-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;   // lookups to other sites go straight to the network
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? await cache.match('./index.html') : null);
    return hit || fetch(e.request);
  }));
});
