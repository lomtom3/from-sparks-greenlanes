// Videos and write-ups other people have published about lanes (YouTube, blogs), found from public
// sources and matched to lanes by location. Only links, titles and a one-line summary in our own words.
import { distToSegmentM } from './official.js';

function distToLine(lat, lon, coords) {
  let best = Infinity;
  for (let i = 1; i < coords.length; i++) best = Math.min(best, distToSegmentM(lat, lon, coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]));
  return coords.length === 1 ? Infinity : best;
}

const YT = /^[A-Za-z0-9_-]{11}$/;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const okUrl = (u) => typeof u === 'string' && /^https:\/\/[^\s"<>]+$/.test(u) && u.length < 500;

/** Cleans one found item. Returns null if it's unusable. */
export function cleanVideo(v) {
  if (!v || !okUrl(v.url)) return null;
  const lat = +v.lat, lon = +v.lon;
  if (!(lat > 49.8 && lat < 61 && lon > -8.7 && lon < 2))  return null; // Great Britain only
  const yt = String(v.youtubeId || '');
  return {
    key: YT.test(yt) ? `yt:${yt}` : `url:${v.url}`,
    youtubeId: YT.test(yt) ? yt : '',
    url: v.url,
    title: String(v.title || '').slice(0, 160),
    channel: String(v.channel || '').slice(0, 80),
    published: isDate(v.published) ? v.published : '',
    lane: String(v.lane || '').slice(0, 120),
    area: String(v.area || '').slice(0, 80),
    lat, lon,
    summary: String(v.summary || '').slice(0, 240),
    found: isDate(v.found) ? v.found : '',
  };
}

/** Merges batches, newest find wins for the same video, sorted by area then lane. */
export function mergeVideos(batches) {
  const byKey = new Map();
  for (const b of batches) for (const raw of (Array.isArray(b?.items) ? b.items : [])) {
    const v = cleanVideo(raw);
    if (!v) continue;
    const prev = byKey.get(v.key);
    if (!prev || (v.found || '') >= (prev.found || '')) byKey.set(v.key, v);
  }
  return [...byKey.values()].sort((a, b) => a.area.localeCompare(b.area) || a.lane.localeCompare(b.lane));
}

/** Videos filmed on (or within ~300 m of) this lane. */
export function videosForLane(lane, videos, tolM = 300) {
  return videos.filter((v) => distToLine(v.lat, v.lon, lane.coords) <= tolM);
}

// Rough England & Wales box (excludes Scotland, which has no BOATs). Good enough to catch wrong coordinates.
export function inEnglandOrWales(lat, lon) {
  if (!(lat > 49.8 && lat < 55.82 && lon > -6.5 && lon < 1.8)) return false;
  if (lat > 55.0 && lon < -2.0) return false; // Scottish Borders / Dumfries side
  return true;
}

export function cleanTop10(t) {
  if (!t || !Array.isArray(t.lanes)) return null;
  const lanes = t.lanes.map((l, i) => ({
    rank: i + 1,
    name: String(l.name || '').slice(0, 120),
    area: String(l.area || '').slice(0, 80),
    lat: +l.lat, lon: +l.lon,
    why: String(l.why || '').slice(0, 300),
    status: String(l.status || '').slice(0, 200),
    sources: (Array.isArray(l.sources) ? l.sources : []).filter(okUrl).slice(0, 5),
  })).filter((l) => l.name && inEnglandOrWales(l.lat, l.lon)).slice(0, 10);
  return lanes.length ? { updated: isDate(t.updated) ? t.updated : '', lanes } : null;
}
