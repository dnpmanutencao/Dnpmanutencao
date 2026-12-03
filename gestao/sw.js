/* DNP Gestão — guarda o app no celular para abrir sem internet. */
var CACHE = 'dnp-gestao-v34';
var ARQUIVOS = ['./', 'index.html', 'gapp.js', '../gestao.js', '../inspecao.js', 'modulos.js', 'auto.js', 'med.js', 'telas.js', 'crono.js', 'fluxo.js', 'relrdo.js', 'logo-dnp.jpg', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('dnp-gestao') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // API do Google: sempre pela rede
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
    var copia = r.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }); }));
});
