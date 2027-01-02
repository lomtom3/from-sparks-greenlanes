// Lanes Journal: list of trip write-ups, and a single post with photos, a route map and "Open in GreenLanes".
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { esc } from './lib/util.js';
import { validatePost, renderBody, sortIndex } from './lib/journal.js';
import { decode, unpackDrive } from './lib/share.js';
import { laneLengthKm } from './lib/attributes.js';
import { cleanTop10 } from './lib/videos.js';

const root = document.getElementById('journal');
const fmtDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

async function getJson(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

async function showList() {
  document.title = 'Lanes Journal · From Sparks GreenLanes';
  let top = null;
  try { top = cleanTop10(await getJson('videos/top10.json')); } catch { /* not researched yet */ }
  let list = [];
  try { list = sortIndex((await getJson('posts/index.json')).filter((e) => e && e.slug && e.title && e.date)); } catch { /* no posts yet */ }
  root.innerHTML = `
    <section class="j-hero">
      <h1>Lanes Journal</h1>
      <p>Green laning and 4x4 trips around England and Wales – what we drove, how it went, and the route so you can plan your own.</p>
    </section>
    ${top ? `<section class="j-top10"><h2>Top 10 lanes in England &amp; Wales</h2><p class="j-meta">Most popular in public videos and articles${top.updated ? ` · updated ${esc(fmtDate(top.updated))}` : ''} – popular doesn't mean open, check before you go</p>
      <ol>${top.lanes.map((l) => `<li><strong>${esc(l.name)}</strong> <span class="j-meta">${esc(l.area)}</span>${l.why ? `<br><span>${esc(l.why)}</span>` : ''}${l.status ? `<br><em>${esc(l.status)}</em>` : ''}<br><a href="index.html#at=${l.lat.toFixed(5)},${l.lon.toFixed(5)}">See it on the map</a></li>`).join('')}</ol></section>` : ''}
    <h2 class="j-section">Trip write-ups</h2>
    ${list.length ? `<div class="j-grid">${list.map((e) => `
      <a class="j-card" href="journal.html?p=${encodeURIComponent(e.slug)}">
        ${e.thumb && /^data:image\/jpeg;base64,/.test(e.thumb) ? `<img src="${e.thumb}" alt="">` : '<div class="j-noimg">✦</div>'}
        <div class="j-card-body">
          <div class="j-meta">${esc(fmtDate(e.date))}${e.area ? ` · ${esc(e.area)}` : ''}</div>
          <h2>${esc(e.title)}</h2>
          <p>${esc(e.summary || '')}</p>
          ${e.stats?.lanes ? `<div class="j-meta">${+e.stats.lanes} lanes · ${(+e.stats.laneKm).toFixed(1)} km off-road</div>` : ''}
        </div>
      </a>`).join('')}</div>` : '<p class="empty">No trips written up yet – check back soon.</p>'}`;
}

function drawRoute(el, drive) {
  const map = new maplibregl.Map({ container: el, style: 'https://tiles.openfreemap.org/styles/liberty', attributionControl: { compact: true }, cooperativeGestures: true });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  const coords = drive.lanes.flatMap((l) => l.coords);
  const b = coords.reduce((bb, [x, y]) => [[Math.min(bb[0][0], x), Math.min(bb[0][1], y)], [Math.max(bb[1][0], x), Math.max(bb[1][1], y)]], [[180, 90], [-180, -90]]);
  map.fitBounds(b, { padding: 40, duration: 0, maxZoom: 14 });
  setTimeout(() => map.resize(), 100);
  map.on('load', () => {
    map.resize();
    map.addSource('lanes', { type: 'geojson', data: { type: 'FeatureCollection', features: drive.lanes.map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.coords } })) } });
    map.addLayer({ id: 'lanes-casing', type: 'line', source: 'lanes', paint: { 'line-color': '#fff', 'line-width': 7 }, layout: { 'line-cap': 'round' } });
    map.addLayer({ id: 'lanes', type: 'line', source: 'lanes', paint: { 'line-color': '#2F5A3C', 'line-width': 4 }, layout: { 'line-cap': 'round' } });
    new maplibregl.Marker({ color: '#FFB000' }).setLngLat([drive.start.lon, drive.start.lat]).addTo(map);
  });
}

async function showPost(slug) {
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(slug)) return showMissing();
  let post;
  try { post = validatePost(await getJson(`posts/${slug}.json`)); } catch { post = null; }
  if (!post) return showMissing();
  let drive = null;
  if (post.route) { try { drive = unpackDrive(await decode(post.route)); } catch { drive = null; } }
  document.title = `${post.title} · Lanes Journal`;
  const km = drive ? drive.lanes.reduce((a, l) => a + laneLengthKm(l.coords), 0) : 0;
  root.innerHTML = `
    <article class="j-post">
      <a class="j-back" href="journal.html">← All trips</a>
      <div class="j-meta">${esc(fmtDate(post.date))}${post.area ? ` · ${esc(post.area)}` : ''}${post.vehicle ? ` · ${esc(post.vehicle)}` : ''}</div>
      <h1>${esc(post.title)}</h1>
      ${post.photos[0] ? `<figure class="j-cover"><img src="${post.photos[0].src}" alt="${esc(post.photos[0].caption)}">${post.photos[0].caption ? `<figcaption>${esc(post.photos[0].caption)}</figcaption>` : ''}</figure>` : ''}
      <div class="j-body">${renderBody(post.body)}</div>
      ${post.photos.length > 1 ? `<div class="j-gallery">${post.photos.slice(1).map((p) => `<figure><a href="${p.src}" target="_blank" rel="noopener"><img src="${p.src}" alt="${esc(p.caption)}" loading="lazy"></a>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}</div>` : ''}
      ${drive ? `
        <section class="j-route">
          <h2>The route</h2>
          <p class="j-meta">${drive.lanes.length} lanes · ${km.toFixed(1)} km off-road${post.stats?.hours ? ` · about ${post.stats.hours} h` : ''}</p>
          <div class="j-map" id="j-map"></div>
          <div class="check-first">This is how the route was on ${esc(fmtDate(post.date))}. Lanes can close or change – opening it in GreenLanes re-checks every lane against today's data and your vehicle. Always check signs on the day.</div>
          <a class="btn" href="index.html#drive=${post.route}">Open this route in GreenLanes</a>
        </section>` : ''}
    </article>`;
  if (drive) drawRoute(document.getElementById('j-map'), drive);
}

function showMissing() {
  root.innerHTML = '<p class="empty">That trip couldn\'t be found. <a href="journal.html">See all trips</a>.</p>';
}

const slug = new URLSearchParams(location.search).get('p');
if (slug) showPost(slug); else showList();
