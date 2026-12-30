// Drive planner: similar lanes nearby, ordering, road legs (OSRM), time budget, nav links, GPX.
import { approxDistM, distToLaneM } from './geo.js';

export const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
const ROAD_KMH = 40;      // rough country-road average for estimates
const ROAD_DETOUR = 1.35; // roads aren't straight

export function laneMinutes(lane, mph = 8) {
  if (Number.isFinite(lane.learnedMinutes) && lane.learnedMinutes > 0) return lane.learnedMinutes;
  return ((lane.lengthKm || 0) * 0.621371 / mph) * 60;
}

const SURFACE_GROUP = {
  asphalt: 'sealed', paved: 'sealed', concrete: 'sealed',
  gravel: 'stony', fine_gravel: 'stony', compacted: 'stony', pebblestone: 'stony', rock: 'rocky', stone: 'rocky',
  dirt: 'soft', earth: 'soft', ground: 'soft', mud: 'soft', grass: 'soft', unpaved: 'soft', sand: 'soft',
};
const grade = (t) => { const m = String(t || '').match(/grade(\d)/); return m ? +m[1] : null; };

/** 0–1, higher = more alike in character (surface, roughness, length, your tags). */
export function similarity(a, b, metaA = null, metaB = null) {
  let score = 0, weight = 0;
  const sa = SURFACE_GROUP[a.tags?.surface], sb = SURFACE_GROUP[b.tags?.surface];
  if (sa && sb) { score += sa === sb ? 3 : 0; weight += 3; }
  const ga = grade(a.tags?.tracktype), gb = grade(b.tags?.tracktype);
  if (ga && gb) { score += 3 * (1 - Math.abs(ga - gb) / 4); weight += 3; }
  if (a.lengthKm && b.lengthKm) { score += 1 - Math.min(1, Math.abs(Math.log(a.lengthKm / b.lengthKm)) / 2); weight += 1; }
  const ta = new Set(metaA?.tags || []), tb = metaB?.tags || [];
  if (ta.size && tb.length) { score += 2 * (tb.filter((t) => ta.has(t)).length / Math.max(ta.size, tb.length)); weight += 2; }
  return weight ? score / weight : 0.5;
}

const firstPt = (l) => ({ lon: l.coords[0][0], lat: l.coords[0][1] });
const lastPt = (l) => ({ lon: l.coords.at(-1)[0], lat: l.coords.at(-1)[1] });

/**
 * Lanes like the anchor, within maxKm. Never red; boring and "likely scratchy" left out unless asked.
 * @returns {{lane, score, km}[]} best first
 */
export function suggestLanes(anchor, candidates, { maxKm = 25, greenOnly = false, includeBoring = false, avoidPaint = false, metaOf = () => null, limit = 12 } = {}) {
  const a = firstPt(anchor);
  return candidates
    .filter((l) => l.id !== anchor.id && l.legal?.status !== 'red' && (!greenOnly || l.legal?.status === 'green'))
    .filter((l) => includeBoring || !l.boring?.boring)
    .filter((l) => !avoidPaint || l.paintRisk !== 'likely')
    .map((l) => ({ lane: l, km: distToLaneM(a.lat, a.lon, l.coords) / 1000 }))
    .filter((x) => x.km <= maxKm)
    .map((x) => ({ ...x, score: similarity(anchor, x.lane, metaOf(anchor.id), metaOf(x.lane.id)) * 0.7 + (1 - x.km / maxKm) * 0.3 + (x.lane.legal.status === 'green' ? 0.05 : 0) }))
    .sort((p, q) => q.score - p.score)
    .slice(0, limit);
}

/** Nearest-next ordering from start; each lane entered at its nearer end. */
export function orderLanes(start, lanes) {
  const left = [...lanes];
  const out = [];
  let here = start;
  while (left.length) {
    let best = null;
    for (const lane of left) {
      const f = firstPt(lane), l = lastPt(lane);
      const df = approxDistM(here.lat, here.lon, f.lat, f.lon);
      const dl = approxDistM(here.lat, here.lon, l.lat, l.lon);
      const d = Math.min(df, dl);
      if (!best || d < best.d) best = { lane, d, reversed: dl < df };
    }
    left.splice(left.indexOf(best.lane), 1);
    const coords = best.reversed ? [...best.lane.coords].reverse() : best.lane.coords;
    const entry = { lon: coords[0][0], lat: coords[0][1] };
    const exit = { lon: coords.at(-1)[0], lat: coords.at(-1)[1] };
    out.push({ lane: best.lane, reversed: best.reversed, entry, exit, coords });
    here = exit;
  }
  return out;
}

export function estimateRoadMinutes(a, b) {
  const km = (approxDistM(a.lat, a.lon, b.lat, b.lon) / 1000) * ROAD_DETOUR;
  return (km / ROAD_KMH) * 60;
}

/** Greedy: anchor first, then best suggestions while the estimated total fits the budget. */
export function autoFill(start, anchor, candidates, { budgetMin = 120, mph = 8, existing = [], ...opts } = {}) {
  const chosen = [anchor, ...existing.filter((l) => l.id !== anchor.id)];
  const estimate = (lanes) => {
    const ord = orderLanes(start, lanes);
    let t = 0, here = start;
    for (const s of ord) { t += estimateRoadMinutes(here, s.entry) + laneMinutes(s.lane, mph); here = s.exit; }
    return t + estimateRoadMinutes(here, start);
  };
  const taken = new Set(chosen.map((l) => l.id));
  for (const { lane } of suggestLanes(anchor, candidates, opts)) {
    if (taken.has(lane.id)) continue;
    if (estimate([...chosen, lane]) <= budgetMin) { chosen.push(lane); taken.add(lane.id); }
  }
  return chosen;
}

export function osrmUrl(points) {
  return `${OSRM}${points.map((p) => `${+p.lon.toFixed(6)},${+p.lat.toFixed(6)}`).join(';')}?overview=full&geometries=geojson`;
}

/** One road leg via the free OSRM server; falls back to a straight-line estimate if it fails. */
export async function fetchRoadLeg(a, b, fetchFn = fetch, { timeoutMs = 10000 } = {}) {
  const fallback = (msg) => ({ error: msg, estimated: true, minutes: estimateRoadMinutes(a, b), km: (approxDistM(a.lat, a.lon, b.lat, b.lon) / 1000) * ROAD_DETOUR, coords: [[a.lon, a.lat], [b.lon, b.lat]] });
  try {
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); });
    const res = await Promise.race([fetchFn(osrmUrl([a, b])), timeout]).finally(() => clearTimeout(timer));
    if (!res.ok) return fallback(`Routing service error ${res.status ?? ''}`.trim());
    const j = await res.json();
    const r = j.routes && j.routes[0];
    if (j.code !== 'Ok' || !r) return fallback('No road route found');
    return { minutes: r.duration / 60, km: r.distance / 1000, coords: r.geometry.coordinates };
  } catch {
    return fallback('Routing service unreachable – times are estimates');
  }
}

/**
 * @param {{start:{lat,lon}, lanes:object[], mph?:number, loop?:boolean, fetchFn?:Function, keepOrder?:boolean}} p
 */
export async function buildDrive({ start, lanes, mph = 8, loop = true, fetchFn = fetch, keepOrder = false }) {
  let stops;
  if (keepOrder) {
    stops = [];
    let at = start;
    for (const lane of lanes) {
      const f = firstPt(lane), l = lastPt(lane);
      const reversed = approxDistM(at.lat, at.lon, l.lat, l.lon) < approxDistM(at.lat, at.lon, f.lat, f.lon);
      const coords = reversed ? [...lane.coords].reverse() : lane.coords;
      const stop = { lane, reversed, coords, entry: { lon: coords[0][0], lat: coords[0][1] }, exit: { lon: coords.at(-1)[0], lat: coords.at(-1)[1] } };
      stops.push(stop);
      at = stop.exit;
    }
  } else stops = orderLanes(start, lanes);
  const legs = [];
  let here = start;
  for (const s of stops) {
    legs.push({ from: here, to: s.entry, ...(await fetchRoadLeg(here, s.entry, fetchFn)) });
    here = s.exit;
  }
  if (loop && stops.length) legs.push({ from: here, to: start, ...(await fetchRoadLeg(here, start, fetchFn)) });
  const roadMinutes = legs.reduce((t, l) => t + l.minutes, 0);
  const laneMins = stops.reduce((t, s) => t + laneMinutes(s.lane, mph), 0);
  return {
    start, stops, legs, mph, loop,
    roadMinutes, laneMinutes: laneMins, totalMinutes: roadMinutes + laneMins,
    roadKm: legs.reduce((t, l) => t + l.km, 0), laneKm: stops.reduce((t, s) => t + (s.lane.lengthKm || 0), 0),
    estimated: legs.some((l) => l.estimated),
    warnings: driveWarnings(stops.map((s) => s.lane)),
  };
}

/** Lanes to check before the drive (amber) and lanes that must not be in it (red). */
export function driveWarnings(lanes) {
  return {
    check: lanes.filter((l) => l.legal?.status === 'amber'),
    blocked: lanes.filter((l) => l.legal?.status === 'red'),
  };
}

export const wazeUrl = (p) => `https://waze.com/ul?ll=${p.lat},${p.lon}&navigate=yes`;
export const googleLegUrl = (a, b) =>
  `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lon}&destination=${b.lat},${b.lon}&travelmode=driving`;

const x = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const n7 = (v) => Number(v).toFixed(7).replace(/\.?0+$/, '');
const trk = (name, coords) => `<trk><name>${x(name)}</name><trkseg>${coords.map(([lon, lat]) => `<trkpt lat="${n7(lat)}" lon="${n7(lon)}"/>`).join('')}</trkseg></trk>`;

export function toGpx(drive) {
  const wpts = drive.stops.map((s) => `<wpt lat="${n7(s.entry.lat)}" lon="${n7(s.entry.lon)}"><name>${x(s.lane.name || s.lane.ref || 'Lane')}</name><desc>${x(s.lane.legal?.label || '')}</desc></wpt>`);
  const tracks = [
    ...drive.stops.map((s) => trk(`Lane: ${s.lane.name || s.lane.ref || 'unnamed'}`, s.coords)),
    // Straight-line estimates are not routes – leave them out so a sat-nav never follows one.
    ...drive.legs.map((l, i) => (l.estimated ? '' : trk(`Road ${i + 1}`, l.coords))),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="From Sparks GreenLanes" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${x(drive.name || 'GreenLanes drive')}</name></metadata>${wpts.join('')}${tracks.join('')}</gpx>\n`;
}
