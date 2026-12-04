// True Hearth web preview: keeps every file after the first successful load, so later visits work on a flaky connection.
// Pages, scripts and styles: network first (fresh build), cache as fallback. Pictures, music, fonts: cache first.
// Video: served from the cache with byte ranges once a full copy has been fetched in the background.
const C = 'th-' + new URL(self.location).searchParams.get('v');
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const put = (req, res) => { if (res && res.ok && res.status === 200) { const cp = res.clone(); caches.open(C).then(c => c.put(req, cp)); } return res; };
const strip = (u) => { const x = new URL(u); x.search = ''; return x.href; };
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  const path = u.pathname;
  if (/\.mp4$/.test(path)) { e.respondWith(video(r)); return; }
  if (/\.(webp|jpg|png|m4a|woff2)$/.test(path)) { e.respondWith(caches.match(strip(r.url)).then(hit => hit || fetch(r).then(res => put(strip(r.url), res)))); return; }
  e.respondWith(fetch(r).then(res => put(r, res)).catch(() => caches.match(r).then(hit => hit || caches.match(strip(r.url)))));
});
const busy = {};
async function video(r) {
  const key = strip(r.url), hit = await caches.match(key);
  if (!hit) { if (!busy[key]) busy[key] = fetch(key).then(res => put(key, res)).catch(() => {}).finally(() => { delete busy[key]; }); return fetch(r); }
  const range = r.headers.get('range'); if (!range) return hit;
  const buf = await hit.arrayBuffer(), m = /bytes=(\d+)-(\d*)/.exec(range), a = +m[1], b = m[2] ? Math.min(+m[2], buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(a, b + 1), { status: 206, headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${a}-${b}/${buf.byteLength}`, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes' } });
}
