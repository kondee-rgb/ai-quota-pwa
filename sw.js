const CACHE_NAME = 'ai-quota-pwa-v2';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './assets/app-icon.png',
  './assets/antigravity-logo.png',
  './assets/gemini-logo.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  if (e.request.url.includes('api.github.com')) return;
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
