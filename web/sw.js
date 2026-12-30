// From Sparks · GreenLanes service worker – only active when the app is hosted (https), not from a file.
//
// Legal data must never go stale while you have signal:
//  - app files, council data (index + tiles) and map styles: network first, cached copy only when offline
//  - live lane data, routing and place search: never cached here
//  - map image/vector tiles and fonts: cache first (they don't carry legal status), trimmed to a maximum size
const APP = 'gl-app-v2';
const TILES = 'gl-tiles-v2';
const MAX_TILES = 6000;
const SHELL = ['./', './index.html', './dist/js/main.js', './dist/css/styles.css', './manifest.webmanifest', './icons/icon-192.png', './data/official/index.js'];
const TILE_HOSTS = ['tile.opentopomap.org', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => ![APP, TILES].includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function isMapTile(url) {
  if (TILE_HOSTS.some((h) => url.host.endsWith(h))) return true;
  // OpenFreeMap: tiles and fonts/sprites are cache-first; styles and tilejson are network-first (they point to the current build)
  return url.host === 'tiles.openfreemap.org' && !url.pathname.startsWith('/styles/') && !/^\/(planet|[a-z]+)$/.test(url.pathname);
}

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES + 500).map((k) => cache.delete(k)));
}

async function networkFirst(request, cacheName, timeoutMs = 6000) {
  const cache = await caches.open(cacheName);
  try {
    const res = await Promise.race([fetch(request), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs))]);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw new Error('offline and not cached');
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') {
    await cache.put(request, res.clone());
    if (Math.random() < 0.02) trim(cache);
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (/overpass-api|project-osrm|nominatim/.test(url.host)) return;
  if (isMapTile(url)) return e.respondWith(cacheFirst(e.request));
  if (url.origin === self.location.origin || url.host === 'tiles.openfreemap.org' || url.host === 'fonts.googleapis.com') {
    e.respondWith(networkFirst(e.request, url.origin === self.location.origin ? APP : TILES));
  }
});
