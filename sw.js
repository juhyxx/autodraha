// Keeps the game in the browser. Files with a hash in their address (?v=...) never change, so they come straight from the cache.
// The page itself is always checked on the network, so a new version shows up at once; if the network is down or slow, the stored page is used.
const BOX = 'autodraha-1', page = new URL('./', location).href;
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate' && (u.origin + u.pathname).replace(/index\.html$/, '') === page) e.respondWith(fresh(e));
  else if (u.searchParams.has('v')) e.respondWith(stored(e.request));
});
async function stored(q) {
  const box = await caches.open(BOX), old = await box.match(q.url); if (old) return old;
  const r = await fetch(q); if (r.status === 200) box.put(q.url, r.clone()).catch(() => {}); return r;
}
async function fresh(e) {
  const box = await caches.open(BOX), old = await box.match(page), net = fetch(page, {cache: 'no-cache'}).then(r => { if (r.status === 200) box.put(page, r.clone()).catch(() => {}); return r; });
  e.waitUntil(net.catch(() => {})); if (!old) return net;
  return Promise.race([net.then(r => r.ok ? r : old, () => old), new Promise(r => setTimeout(r, 3000, old))]);
}
// Once loaded, the page sends the list of valid files: missing ones are added, old versions deleted.
addEventListener('message', e => { if (Array.isArray(e.data?.keep)) e.waitUntil(tidy(e.data.keep)); });
async function tidy(list) {
  const box = await caches.open(BOX), want = new Set(list.map(p => new URL(p, page).href)), have = new Set();
  for (const q of await box.keys()) if (q.url === page || want.has(q.url)) have.add(q.url); else await box.delete(q);
  for (const u of [page, ...want]) if (!have.has(u)) try { const r = await fetch(u); if (r.status === 200) await box.put(u, r); } catch {}
}
