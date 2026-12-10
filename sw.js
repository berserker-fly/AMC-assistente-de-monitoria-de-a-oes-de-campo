/* Service worker do A.M.C: guarda o aplicativo no aparelho para abrir sem internet.
   Estratégia: rede primeiro (sempre a versão mais nova quando há sinal), cache como reserva.
   A API (/api/) nunca é guardada em cache — os dados offline ficam no armazenamento do app. */
const VERSAO = 'amc-v1.0.0';
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css',  'data/seed.js',  'icons/apple-touch-icon.png',  'icons/icon-192.png',  'icons/icon-512.png',  'icons/icon-maskable-512.png',  'js/app.js',  'js/core/charts.js',  'js/core/importer.js',  'js/core/metrics.js',  'js/core/store.js',  'js/core/sync.js',  'js/core/utils.js',  'js/views/auditoria.js',  'js/views/campo.js',  'js/views/desempenho.js',  'js/views/ocorrencias.js',  'js/views/os.js',  'js/views/painel.js',  'js/views/sistema.js',  'vendor/echarts-5.5.1.min.js',  'vendor/xlsx-0.18.5.full.min.js',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
