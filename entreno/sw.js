/* Service worker: la app funciona sin conexión. Con conexión, usa siempre la versión más nueva. */
var P = 'entreno-', V = P + 'v2';
var FILES = ['./', 'index.html', 'styles.css?v=2', 'base.js?v=2', 'sync.js?v=2', 'app.js?v=2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].concat(['marimba', 'campana', 'cuenco', 'kalimba', 'madera', 'arpa', 'silbato'].map(function (k) { return 's/' + k + '.wav'; }));

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V && k.indexOf(P) === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var host = new URL(e.request.url).hostname;
  if (host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com') { // la letra se guarda para que también salga sin conexión
    e.respondWith(caches.open(V).then(function (c) { return c.match(e.request).then(function (m) { return m || fetch(e.request).then(function (r) { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }); }); }));
    return;
  }
  if (host !== self.location.hostname) return; // lo de Supabase nunca pasa por la caché
  // Red primero (para ver siempre la última versión), pero si tarda más de 4 s se usa la copia guardada: así la app abre rápido con mala cobertura.
  var net = fetch(e.request, { cache: 'no-cache' }).then(function (r) {
    if (r.ok) { var copy = r.clone(); caches.open(V).then(function (c) { c.put(e.request, copy); }); } // nunca se guardan respuestas de error
    return r;
  });
  var cached = function () {
    return caches.match(e.request).then(function (m) { return m || (e.request.mode === 'navigate' ? caches.match('index.html') : null); });
  };
  var slow = new Promise(function (res) { setTimeout(res, 4000); }).then(cached).then(function (m) { return m || net; });
  e.respondWith(Promise.race([net.catch(cached), slow]).then(function (r) { return r || Response.error(); }, function () { return Response.error(); }));
});
