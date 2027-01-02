// Loads lanes for the visible map area from the free OpenStreetMap Overpass API.
import { classifyWay, troActive as troIsActive, troAppliesTo4x4 } from './legal.js';
import { boringScore, paintRisk, laneLengthKm, hasFord } from './attributes.js';
import { tagsFromReport } from './reports.js';
import { matchOfficial, isStale, distToSegmentM } from './official.js';
import { osGridToLatLon } from './parse.js';

export const MIN_ZOOM = 11;
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
// Public Overpass servers, tried in turn when one is busy or down (the main one is often overloaded).
export const OVERPASS_URLS = [
  OVERPASS_URL,
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
let preferred = 0;

export function shouldLoad(zoom) {
  return zoom >= MIN_ZOOM;
}

export function buildQuery({ s, w, n, e }) {
  const b = `${s},${w},${n},${e}`;
  return `[out:json][timeout:25];
(
  way["designation"~"^(byway_open_to_all_traffic|unclassified_county_road|unclassified_highway|restricted_byway)$"](${b});
  way["highway"="track"]["motor_vehicle"~"^(yes|designated|permissive)$"](${b});
  way["highway"="unclassified"]["surface"~"^(unpaved|gravel|dirt|ground|grass|mud|compacted|fine_gravel|earth|rock|pebblestone)$"](${b});
);
out tags geom;
node["ford"](${b});
out;`;
}

function distanceM(lat1, lon1, lat2, lon2) {
  return laneLengthKm([[lon1, lat1], [lon2, lat2]]) * 1000;
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const FILLER = /\b(the|lane|byway|boat|road|track|green|ucr|uur|ruppp?|open|to|all|traffic|route|bridleway|restricted|public|no|of|and)\b/g;
// Spellings that refer to the same lane.
const ALIASES = { gatesgarth: 'gatescarth' };
function nameKey(s) {
  return String(s || '').toLowerCase().replace(/['’`]/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(FILLER, ' ')
    .split(/\s+/).filter(Boolean)
    .map((w) => (w.length >= 5 && w.endsWith('s') ? w.slice(0, -1) : w))
    .map((w) => ALIASES[w] || w)
    .join(' ');
}
function splitRefs(ref) {
  return String(ref || '').split(/[,/+;&]|\band\b/i).map(norm).filter((r) => r.length >= 3);
}
function refsMatch(troRef, laneRef) {
  if (!troRef || !laneRef) return false;
  const lane = norm(laneRef);
  const whole = norm(troRef);
  if (whole === lane) return true;
  return splitRefs(troRef).includes(lane) || whole.includes(lane) && lane.length >= 5;
}
function namesMatch(troName, laneName) {
  const a = nameKey(troName).split(' ').filter(Boolean);
  const b = nameKey(laneName).split(' ').filter(Boolean);
  if (!a.length || !b.length) return false;
  const [short, long] = a.length <= b.length ? [a, new Set(b)] : [b, new Set(a)];
  return short.some((w) => w.length >= 4) && short.every((w) => long.has(w));
}

/**
 * Coordinates within 300 m = this lane (sure). Ref or name match = possible (amber, never ignored);
 * a ref alone isn't unique nationally, so it never closes a lane on its own.
 */
/** Within 300 m: any TRO point to any part of the lane, or any lane point to the line joining the TRO's points (start → end). */
function troNearLane(pts, coords) {
  const segs = [];
  for (let i = 1; i < coords.length; i++) segs.push([coords[i - 1], coords[i]]);
  const pointHit = pts.some((p) => (segs.length ? segs.some(([a, b]) => distToSegmentM(p.lat, p.lon, a[1], a[0], b[1], b[0]) <= 300) : distanceM(coords[0][1], coords[0][0], p.lat, p.lon) <= 300));
  if (pointHit || pts.length < 2) return pointHit;
  return coords.some(([lon, lat]) => pts.slice(1).some((p, i) => distToSegmentM(lat, lon, pts[i].lat, pts[i].lon, p.lat, p.lon) <= 300));
}

function matchTros(lane, tros, officialName = null) {
  const sure = [];
  const possible = [];
  const probable = [];
  for (const t of tros) {
    // A TRO pinned to named council routes: if we know this lane's council route, match it exactly.
    if (officialName && Array.isArray(t.pinned_from) && t.pinned_from.length) {
      if (t.pinned_from.includes(officialName)) sure.push(t);
      else if (refsMatch(t.ref, lane.ref) || namesMatch(t.name, lane.name)) possible.push(t);
      continue;
    }
    const pts = t.points || (Number.isFinite(t.lat) && Number.isFinite(t.lon) ? [{ lat: t.lat, lon: t.lon }] : []);
    if (pts.length && troNearLane(pts, lane.coords)) { sure.push(t); continue; }
    // An order with no map location and a distinctive name (2+ words) matching this lane: treat as a probable closure.
    if (!pts.length && namesMatch(t.name, lane.name) && nameKey(t.name).split(' ').filter((w) => w.length >= 3).length >= 2) { probable.push(t); continue; }
    if (refsMatch(t.ref, lane.ref) || namesMatch(t.name, lane.name)) possible.push(t);
  }
  return { sure, possible, probable };
}

/**
 * Adds a `points` list to each TRO from its grid refs (or stated coordinates), so it can be pinned to a lane.
 * Grid refs marked suspect, refs without square letters, and entries marked for removal get no points:
 * they can still flag a lane by name/ref as a "possible TRO", but never close it.
 */
export function prepareTros(tros = []) {
  return tros.map((t) => {
    const points = [];
    if (!t.grid_ref_suspect && t.status !== 'remove') {
      if (Number.isFinite(t.lat) && Number.isFinite(t.lon)) points.push({ lat: t.lat, lon: t.lon });
      if (Array.isArray(t.route_points)) for (const p of t.route_points) if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) points.push(p);
      for (const key of ['grid_ref', 'grid_ref_start', 'grid_ref_end']) {
        if (!t[key]) continue;
        const p = osGridToLatLon(t[key]);
        if (p) points.push(p);
      }
    }
    return { ...t, points };
  });
}

/** Adds legal status, TROs, boring, paint risk and length to a lane {id,name,ref,coords,tags}. Mutates and returns it. */
export function enrichLane(lane, settings, context = {}) {
  let official = context.official || lane.officialFeature?.kind || null;
  let officialFeature = lane.officialFeature || null;
  if (!official && context.officialIndex) {
    const m = matchOfficial(lane, context.officialIndex);
    official = m.kind;
    officialFeature = m.feature;
    lane.officialPartial = Boolean(m.partial);
  }
  const { sure, possible, probable } = matchTros(lane, context.tros || [], officialFeature?.name || null);
  lane.official = officialFeature;
  if (officialFeature && !lane.ref) lane.ref = officialFeature.name;
  // Your own report counts as evidence: its measurements go through the same checks as map data.
  const report = context.reports?.[lane.id] || null;
  lane.report = report;
  const tags = { ...(lane.tags || {}), ...tagsFromReport(report), ...(lane.fordNode ? { ford: lane.tags?.ford || 'yes' } : {}) };
  lane.legal = classifyWay(tags, settings, {
    official,
    officialDate: officialFeature?.dataDate || null,
    officialStale: officialFeature ? isStale(officialFeature.dataDate, context.date || new Date()) : false,
    officialPartial: Boolean(lane.officialPartial),
    tros: sure,
    date: context.date,
  });
  const probableActive = probable.filter((t) => troAppliesTo4x4(t) && troIsActive(t, context.date || new Date()));
  if (probableActive.length && lane.legal.status !== 'red') {
    lane.legal = {
      status: 'red',
      label: 'Probable TRO closure – check before driving',
      reasons: [...probableActive.map((t) => `An order named "${t.name}"${t.authority ? ' (' + t.authority + ')' : ''} has the same name as this lane but no map location`), 'Treated as closed until you confirm with the council'],
    };
  } else if (possible.length && lane.legal.status !== 'red') {
    lane.legal = {
      status: 'amber',
      label: 'Possible TRO – check before driving',
      reasons: [...lane.legal.reasons.filter((r) => !/No TRO found/.test(r)), ...possible.map((t) => `Possible TRO: "${t.name}"${t.authority ? ' (' + t.authority + ')' : ''} – check it isn't this lane`)],
    };
  }
  if (report && lane.legal.status === 'red' && Object.keys(tagsFromReport(report)).some((k) => ['width', 'maxheight', 'maxweight'].includes(k))) {
    lane.legal = { ...lane.legal, reasons: [...lane.legal.reasons, `Includes your report from ${report.date}`] };
  }
  lane.tros = [...sure, ...probable, ...possible];
  lane.boring = boringScore(tags);
  lane.paintRisk = paintRisk(tags, settings);
  lane.ford = hasFord(tags);
  lane.lengthKm = laneLengthKm(lane.coords);
  return lane;
}

/**
 * @returns {Array<{id:string,name:string,ref:string,coords:number[][],tags:object,legal:object,boring:object,paintRisk:string,lengthKm:number,tros:object[]}>}
 */
export function toLanes(json, settings, context = {}) {
  const tros = context.tros || [];
  const official = context.official || {};
  const lanes = [];
  const fordNodes = (json.elements || []).filter((e) => e.type === 'node' && e.tags?.ford && Number.isFinite(e.lat));
  for (const el of json.elements || []) {
    if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 2) continue;
    const tags = el.tags || {};
    const lane = {
      id: `way/${el.id}`,
      name: tags.name || '',
      ref: tags.prow_ref || tags.ref || '',
      coords: el.geometry.map((p) => [p.lon, p.lat]),
      tags,
    };
    lane.fordNode = fordNodes.some((n) => lane.coords.some(([lon, lat]) => distanceM(lat, lon, n.lat, n.lon) <= 20) ||
      lane.coords.some((c, i) => i > 0 && distToSegmentM(n.lat, n.lon, lane.coords[i - 1][1], lane.coords[i - 1][0], c[1], c[0]) <= 20));
    enrichLane(lane, settings, { tros, official: official[lane.id] || null, officialIndex: context.officialIndex, reports: context.reports, date: context.date });
    lanes.push(lane);
  }
  return lanes;
}

/** @returns {Promise<{lanes:object[]}|{error:'busy'|'network'|'bad', message:string}>} */
/** True when Overpass answered "OK" but actually gave up (it reports this in a remark with no data). */
export function isOverpassFailure(json) {
  return typeof json?.remark === 'string' && /runtime error|timed out|too busy|out of memory/i.test(json.remark);
}

/** POSTs a query to the Overpass servers in turn. Returns {json} or {error, message}. */
export async function overpassJson(query, fetchFn = fetch, urls = OVERPASS_URLS) {
  const body = 'data=' + encodeURIComponent(query);
  let last = { error: 'network', message: 'Could not reach the map data service – check your connection.' };
  for (let k = 0; k < urls.length; k++) {
    const i = (preferred + k) % urls.length;
    let res;
    try {
      res = await fetchFn(urls[i], { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    } catch {
      continue; // try the next server
    }
    if ([429, 502, 503, 504].includes(res.status)) {
      last = { error: 'busy', message: 'Map data servers are busy – wait a few seconds and try again.' };
      continue;
    }
    if (!res.ok) { last = { error: 'bad', message: `Map data service error (${res.status}).` }; continue; }
    let json;
    try { json = await res.json(); } catch { last = { error: 'bad', message: 'Map data came back in an unexpected format.' }; continue; }
    if (isOverpassFailure(json)) {
      // Never show "nothing here" when the server simply gave up.
      last = { error: 'busy', message: 'Map data servers are busy – wait a few seconds and try again.' };
      continue;
    }
    preferred = i;
    return { json };
  }
  return last;
}

export async function fetchLanes(bbox, settings, fetchFn = fetch, context = {}, urls = OVERPASS_URLS) {
  const r = await overpassJson(buildQuery(bbox), fetchFn, urls);
  if (!r.json) return { error: r.error, message: r.message.replace('Map data', 'Lane data') };
  return { lanes: toLanes(r.json, settings, context) };
}
