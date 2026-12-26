// Boss Order without internet: this service worker keeps one thing, the game's page (everything is inside it). build.mjs copies it to sw.js next to each page.
// The internet always comes first, so players get the newest version; the kept page is used only when there is no answer, or a very slow one.
// Live and beta (beta/ under it) each have their own, with their own store. Beta is inside live's path, so anything that is not exactly HOME is left alone.
const ON = true;      // build.mjs writes false here to switch it off (src/luring.js)
const HOME = new URL('./', self.location).href, STORE = 'boss-order ' + HOME, SLOW = 4000, SLOWER = 12000;      // ms to wait for the first answer, and for the whole page

const get = () => fetch(HOME, { cache: 'no-cache', credentials: 'same-origin' }), wait = ms => new Promise(f => setTimeout(f, ms)), old = () => caches.match(HOME, { cacheName: STORE }).catch(() => undefined);
const good = r => r.ok && !r.redirected && /text\/html/.test(r.headers.get('content-type') ?? ''), html = b => new Response(b, { headers: { 'content-type': 'text/html; charset=utf-8' } });
// If the new page cannot be kept, the old one goes too: an old version must never open a save that a newer one has written
const put = async b => { try { await (await caches.open(STORE)).put(HOME, html(b)); } catch { await caches.delete(STORE).catch(() => {}); } };
// the whole page from the internet, and keeping it
const load = async got => { const r = await got; if (!good(r)) return { r, kept: null }; const b = await r.clone().arrayBuffer(); return { r: html(b), good: true, kept: put(b) }; };
const fresh = async () => { const x = await load(get()); if (!x.good) throw Error('no page'); await x.kept; return x.r; };

self.addEventListener('install', e => { self.skipWaiting(); if (ON) e.waitUntil(fresh()); });
self.addEventListener('activate', e => e.waitUntil(ON ? self.clients.claim() : caches.delete(STORE).then(() => self.registration.unregister())));
self.addEventListener('message', e => { if (ON && e.data === 'keep') e.waitUntil(fresh().catch(() => {})); });      // the page was opened past this worker, so what is kept may be older

if (ON) self.addEventListener('fetch', e => { const q = e.request; if (q.method !== 'GET' || q.url.split(/[?#]/)[0].replace(/index\.html$/, '') !== HOME) return;
  if (q.mode !== 'navigate') return e.respondWith(fresh());      // "Update now" asks for the new page this way
  const got = get(), all = load(got); e.waitUntil(all.then(x => x.kept).catch(() => {}));      // also when the kept page was used: the new one is there next time
  e.respondWith((async () => { const kept = await old(); if (!kept) return got; got.catch(() => {});
    const x = await Promise.race([all, Promise.race([got, wait(SLOW)]).then(r => r && wait(SLOWER))]).catch(() => null); return x?.good ? x.r : kept; })()); });
