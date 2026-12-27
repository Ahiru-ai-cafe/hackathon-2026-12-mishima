// 電波が弱くてもアプリを開けるようにする。版の番号とファイルの一覧は build.js が埋める
const APP = 'sanpo-5afd0888a563', PARTS = 'sanpo-parts';
const FILES = ["./","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","style.css","manifest.webmanifest","icon.svg","js/app.js","js/art.js","js/cast.js","js/core.js","js/game.js","js/maps.js","js/scenes.js","js/story.js","js/weather.js"];
// 地図の画像・経路・天気は保存しない。文字と地図の部品だけ保存する
const PART_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sanpo-') && k !== APP && k !== PARTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.origin === location.origin) {
    const key = request.mode === 'navigate' ? './' : request;
    e.respondWith(caches.open(APP).then((c) => c.match(key)).then((hit) => hit ?? fetch(request)));
  } else if (PART_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(PARTS).then(async (c) => {
      const hit = await c.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok || res.type === 'opaque') c.put(request, res.clone());
      return res;
    }));
  }
});
