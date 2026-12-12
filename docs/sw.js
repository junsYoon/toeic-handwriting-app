// 오프라인에서도 열리도록 앱 파일을 저장해 둔다. 온라인이면 항상 새 파일을 먼저 받는다.
const CACHE = 'toeic-pen-v27';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'backup.js', 'sample.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (!e.request.url.startsWith(self.location.origin)) return;   // 다른 사이트(발음 녹음 등)는 그대로 통과
  e.respondWith(
    // 브라우저의 HTTP 캐시를 거치지 않고 항상 서버에 새 파일을 묻는다(올린 수정이 바로 보이게).
    fetch(e.request.url.startsWith(self.location.origin) ? new Request(e.request.url, {cache: 'no-cache'}) : e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request, {ignoreSearch: true}))
  );
});
