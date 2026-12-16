const prefix = 'zdravi-archiv:' + self.registration.scope + ':'
const cache = prefix + '071-1'
const files = [
  './',
  'index.html',
  'manifest.webmanifest',
  'style.css',
  'app.js',
  'engine.js',
  'health.js',
  'icons.js',
  'read.js',
  'store.js',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'reader/ces.traineddata.gz',
  'reader/pdf.mjs',
  'reader/pdf.worker.mjs',
  'reader/tesseract-core-lstm.wasm.js',
  'reader/tesseract.min.js',
  'reader/worker.min.js',
]
const assets = files.map((f) => new URL(f, self.registration.scope).href)
self.addEventListener('install', (event) => event.waitUntil(caches.open(cache).then((c) => c.addAll(assets))))
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cache) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !assets.includes(event.request.url)) return
  event.respondWith(
    caches
      .open(cache)
      .then((c) => c.match(event.request))
      .then((r) => r || fetch(event.request)),
  )
})
