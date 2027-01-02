// Official council rights-of-way data (via rowmaps.com, Open Government Licence) and matching
// OpenStreetMap lanes against it. Shared by the browser app and the data pipeline script.

const TYPE_CODES = { BO: 'BOAT', Re: 'RB', Br: 'BR', Fo: 'FP' };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

export const TILE_SIZE = 0.5;
export const MATCH_TOLERANCE_M = 25;
export const STALE_MONTHS = 12;

/** "BO|HP:11667271|0.502|Abbotts Ann@806|…" → {type, id, miles, parish} */
export function parseDescription(desc) {
  const parts = String(desc || '').split('|');
  const type = TYPE_CODES[parts[0]] || null;
  return { type, id: type ? parts[1] || null : null, miles: type ? parseFloat(parts[2]) || null : null, parish: type ? String(parts[3] || '').split('@')[0] : '' };
}

/** "… The date of this data is 22nd August 2025." → "2025-08-22" */
export function parseDataDate(text) {
  const m = String(text || '').match(/date of this (?:data|copy) is (\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/i);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2].toLowerCase());
  if (month < 0) return null;
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${String(parseInt(m[1], 10)).padStart(2, '0')}`;
}

export function isStale(dataDate, now = new Date()) {
  if (!dataDate) return true;
  const d = new Date(dataDate);
  if (Number.isNaN(d.getTime())) return true;
  const months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  return months > STALE_MONTHS;
}

const tileOf = (v) => Math.floor(v / TILE_SIZE) * TILE_SIZE;
export const tileKey = (lon, lat) => `${tileOf(lon)}_${tileOf(lat)}`;

/** All 0.5° tiles a line's bounding box touches. */
export function tileKeysForCoords(coords) {
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (const [lon, lat] of coords) { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); }
  const keys = [];
  for (let x = tileOf(w); x <= tileOf(e) + 1e-9; x += TILE_SIZE) {
    for (let y = tileOf(s); y <= tileOf(n) + 1e-9; y += TILE_SIZE) keys.push(`${+x.toFixed(1)}_${+y.toFixed(1)}`);
  }
  return keys;
}

export function tileKeysForBbox({ s, w, n, e }) {
  return tileKeysForCoords([[w, s], [e, n]]);
}

const toRad = (d) => (d * Math.PI) / 180;

/** Distance in metres from point (lat,lon) to segment (lat1,lon1)-(lat2,lon2), local flat approximation. */
export function distToSegmentM(lat, lon, lat1, lon1, lat2, lon2) {
  const kx = Math.cos(toRad(lat)) * 111320;
  const ky = 110540;
  const px = (lon - lon1) * kx, py = (lat - lat1) * ky;
  const dx = (lon2 - lon1) * kx, dy = (lat2 - lat1) * ky;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
  const ex = px - t * dx, ey = py - t * dy;
  return Math.sqrt(ex * ex + ey * ey);
}

const CELL = 0.01; // ~1 km grid for the segment index
const cellKey = (lon, lat) => `${Math.floor(lon / CELL)}:${Math.floor(lat / CELL)}`;

/** Index official features ({kind,id,coords,…}) by small grid cells for fast nearby lookups. */
export function createOfficialIndex(features = []) {
  const cells = new Map();
  const add = (k, f) => { if (!cells.has(k)) cells.set(k, new Set()); cells.get(k).add(f); };
  for (const f of features) {
    for (let i = 1; i < f.coords.length; i++) {
      const [x1, y1] = f.coords[i - 1];
      const [x2, y2] = f.coords[i];
      for (let x = Math.floor(Math.min(x1, x2) / CELL) - 1; x <= Math.floor(Math.max(x1, x2) / CELL) + 1; x++) {
        for (let y = Math.floor(Math.min(y1, y2) / CELL) - 1; y <= Math.floor(Math.max(y1, y2) / CELL) + 1; y++) add(`${x}:${y}`, f);
      }
    }
  }
  return { cells, features };
}

function nearestDistToFeature(lat, lon, f) {
  let best = Infinity;
  for (let i = 1; i < f.coords.length; i++) {
    const [x1, y1] = f.coords[i - 1];
    const [x2, y2] = f.coords[i];
    best = Math.min(best, distToSegmentM(lat, lon, y1, x1, y2, x2));
  }
  return best;
}

/**
 * Does an OSM lane lie along an official route? A feature matches when at least 60% of the
 * lane's points are within 25 m of it. Restricted byway beats BOAT if both match (safe side).
 * @returns {{kind:'BOAT'|'RB'|'BR'|'FP'|null, feature:object|null}}
 */
export function matchOfficial(lane, index) {
  const pts = lane.coords;
  if (!pts || pts.length < 2 || !index) return { kind: null, feature: null };
  const counts = new Map();
  for (const [lon, lat] of pts) {
    const near = index.cells.get(cellKey(lon, lat));
    if (!near) continue;
    for (const f of near) if (nearestDistToFeature(lat, lon, f) <= MATCH_TOLERANCE_M) counts.set(f, (counts.get(f) || 0) + 1);
  }
  // Any footpath / bridleway / restricted byway covering a fifth of the lane wins: part of it is closed to vehicles.
  const order = ['FP', 'BR', 'RB']; // most restrictive first
  const restrictive = [...counts.entries()].filter(([f, c]) => order.includes(f.kind) && c >= Math.max(2, Math.ceil(pts.length * 0.2)))
    .sort(([a], [b]) => order.indexOf(a.kind) - order.indexOf(b.kind));
  if (restrictive.length) return { kind: restrictive[0][0].kind, feature: restrictive[0][0] };
  const boats = [...counts.entries()].filter(([f, c]) => f.kind === 'BOAT' && c >= Math.max(2, Math.ceil(pts.length * 0.6))).sort(([, a], [, b]) => b - a);
  if (!boats.length) return { kind: null, feature: null };
  const [f, c] = boats[0];
  // Only part of the lane lines up with the council BOAT: don't confirm the rest.
  return { kind: 'BOAT', feature: f, partial: c < Math.ceil(pts.length * 0.9) };
}

/** Converts one rowmaps GeoJSON FeatureCollection into compact features. */
export function fromRowmaps(geojson, authority) {
  const feats = geojson.features || [];
  const dataDate = parseDataDate(feats.map((f) => f.properties?.Attribution).find(Boolean));
  const out = [];
  for (const f of feats) {
    const d = parseDescription(f.properties?.Description);
    if (!d.type || !f.geometry) continue;
    const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : f.geometry.type === 'LineString' ? [f.geometry.coordinates] : [];
    lines.forEach((coords, i) => {
      if (!Array.isArray(coords) || coords.length < 2) return;
      out.push({
        kind: d.type,
        id: lines.length > 1 ? `${d.id}#${i}` : d.id,
        authority,
        name: String(f.properties?.Name || ''),
        parish: d.parish,
        dataDate,
        coords: coords.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5]),
      });
    });
  }
  return { dataDate, features: out };
}

/**
 * Council BOATs in the area that no OpenStreetMap lane covers, as lanes of their own,
 * so a legal lane never goes missing just because it isn't on OpenStreetMap.
 */
function officialLaneName(f) {
  const parts = String(f.name || '').split('|');
  const route = parts.length >= 3 ? parts[2] : '';
  const parish = /[A-Za-z]{3,}/.test(f.parish || '') ? f.parish : '';
  if (parish) return `${parish} BOAT${route ? ' ' + route : ''}`;
  return `BOAT ${parts.slice(1).join(' ')}`.trim();
}

export function officialOnlyLanes(index, osmLanes, bbox) {
  const covered = new Set(osmLanes.map((l) => l.official?.id).filter(Boolean));
  const out = [];
  for (const f of index.features) {
    if (f.kind !== 'BOAT' || covered.has(f.id)) continue;
    const inView = f.coords.some(([lon, lat]) => lat >= bbox.s && lat <= bbox.n && lon >= bbox.w && lon <= bbox.e);
    if (!inView) continue;
    out.push({
      id: `row/${f.id}`,
      name: officialLaneName(f),
      ref: f.name,
      coords: f.coords,
      tags: { designation: 'byway_open_to_all_traffic', source: 'council data (not on OpenStreetMap)' },
      officialFeature: f,
    });
  }
  return out;
}
