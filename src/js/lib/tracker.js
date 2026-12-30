// Live track recording: GPS fixes → a clean track, stats, GPX, and how long each lane actually took.
import { approxDistM } from './geo.js';
import { distToSegmentM } from './official.js';

const MAX_ACCURACY_M = 50;  // ignore poor fixes
const MIN_MOVE_M = 3;       // ignore jitter while stopped

export function createTrack(name = 'Drive') {
  return { name, started: null, points: [] };
}

/** Returns a new track with the fix added if it's good enough. fix: {lat, lon, accuracy, time(ms)} */
export function addFix(track, fix) {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) return track;
  if (Number.isFinite(fix.accuracy) && fix.accuracy > MAX_ACCURACY_M) return track;
  const last = track.points.at(-1);
  if (last && approxDistM(last.lat, last.lon, fix.lat, fix.lon) < MIN_MOVE_M) return track;
  const p = { lat: +fix.lat.toFixed(6), lon: +fix.lon.toFixed(6), time: fix.time };
  return { ...track, started: track.started ?? fix.time, points: [...track.points, p] };
}

export function trackStats(track) {
  let m = 0;
  const pts = track.points;
  for (let i = 1; i < pts.length; i++) m += approxDistM(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
  const minutes = pts.length > 1 ? (pts.at(-1).time - pts[0].time) / 60000 : 0;
  return { km: m / 1000, minutes, points: pts.length };
}

const x = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

export function trackToGpx(track) {
  const pts = track.points.map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"><time>${new Date(p.time).toISOString()}</time></trkpt>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="From Sparks GreenLanes" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${x(track.name)}</name></metadata><trk><name>${x(track.name)}</name><trkseg>${pts}</trkseg></trk></gpx>\n`;
}

function nearLane(p, coords, tol) {
  for (let i = 1; i < coords.length; i++) {
    const [x1, y1] = coords[i - 1];
    const [x2, y2] = coords[i];
    if (distToSegmentM(p.lat, p.lon, y1, x1, y2, x2) <= tol) return true;
  }
  return false;
}

/** Douglas–Peucker thinning: drops points within `tolM` of the line between kept points. */
export function simplifyTrack(points, tolM = 5) {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let best = -1, bestD = 0;
    for (let k = i + 1; k < j; k++) {
      const d = distToSegmentM(points[k].lat, points[k].lon, points[i].lat, points[i].lon, points[j].lat, points[j].lon);
      if (d > bestD) { bestD = d; best = k; }
    }
    if (best > 0 && bestD > tolM) { keep[best] = 1; stack.push([i, best], [best, j]); }
  }
  return points.filter((_, k) => keep[k]);
}

/**
 * Minutes spent on each lane the track drove most of: the longest continuous run of track points within
 * 30 m of the lane (so passing it twice on a loop doesn't count the whole loop), covering ≥60% of the lane,
 * at a believable lane speed (1–40 km/h).
 * @returns {Record<string, number>}
 */
export function laneTimesFromTrack(track, lanes, tol = 30) {
  const out = {};
  const pts = track.points;
  if (pts.length < 2) return out;
  let s = 90, w = 180, n = -90, e = -180;
  for (const p of pts) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
  const pad = 0.001;
  for (const lane of lanes) {
    if (!lane.coords.some(([lon, lat]) => lat >= s - pad && lat <= n + pad && lon >= w - pad && lon <= e + pad)) continue;
    // longest run of consecutive on-lane points (allowing 2 missed points for GPS wobble)
    let bestRun = null, runStart = -1, lastOn = -10;
    for (let i = 0; i < pts.length; i++) {
      if (!nearLane(pts[i], lane.coords, tol)) continue;
      if (i - lastOn > 3) runStart = i;
      lastOn = i;
      if (!bestRun || i - runStart > bestRun[1] - bestRun[0]) bestRun = [runStart, i];
    }
    if (!bestRun || bestRun[1] === bestRun[0]) continue;
    const run = pts.slice(bestRun[0], bestRun[1] + 1);
    const covered = lane.coords.filter(([lon, lat]) => run.some((p) => approxDistM(p.lat, p.lon, lat, lon) <= tol)).length;
    if (covered / lane.coords.length < 0.6) continue;
    const minutes = (pts[bestRun[1]].time - pts[bestRun[0]].time) / 60000;
    let km = 0;
    for (let i = 1; i < run.length; i++) km += approxDistM(run[i - 1].lat, run[i - 1].lon, run[i].lat, run[i].lon) / 1000;
    const kmh = minutes > 0 ? km / (minutes / 60) : Infinity;
    if (minutes > 0 && kmh >= 1 && kmh <= 40) out[lane.id] = minutes;
  }
  return out;
}
