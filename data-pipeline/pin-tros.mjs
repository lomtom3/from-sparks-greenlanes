// Pins TROs that have no grid reference to the exact council route they name
// (e.g. Northamptonshire "MC17" → council route N2|MC|017, Derbyshire "Hartington Town Quarter BOAT 34"
// → parish Hartington Town Quarter, path 34). Uses the council data you already downloaded – no guessing by name.
//
// Run from the project folder:  node data-pipeline/pin-tros.mjs
// Reads data-pipeline/tro-seed.json + data-pipeline/cache, writes src/js/data/tros.json (then rebuild the app).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromRowmaps } from '../src/js/lib/official.js';
import { approxDistM } from '../src/js/lib/geo.js';

const hasGrid = (t) => ['grid_ref', 'grid_ref_start', 'grid_ref_end'].some((k) => t[k]);

/** Which council routes a TRO's reference points to. */
export function routeKeysForTro(t) {
  const a = String(t.authority || '');
  const refs = String(t.ref || '').split(/[,;/]|\band\b/).map((s) => s.trim()).filter(Boolean);
  const keys = [];
  if (/Northamptonshire/i.test(a)) {
    for (const r of refs) {
      const m = r.match(/^([A-Z]{2})\s?(\d{1,3})$/);
      if (m) keys.push({ auth: ['N2', 'N3'], parishCode: m[1], path: m[2].padStart(3, '0') });
    }
  } else if (/Derbyshire/i.test(a)) {
    for (const r of refs) {
      const m = r.match(/^(.+?)\s+(?:BOAT|Byway|Restricted Byway|RUPP|Public Bridleway|Bridleway|Footpath)\s+(\d+)$/i);
      if (m) keys.push({ auth: ['DY'], parish: m[1].toLowerCase(), pathNo: m[2] });
    }
  } else if (/Nottinghamshire/i.test(a)) {
    for (const r of refs) {
      const m = r.match(/^(.+?)\s+By\s?(\d+[A-Z]?)$/i);
      if (m) keys.push({ auth: ['NT'], parish: m[1].toLowerCase(), routeName: `BOAT${m[2].toUpperCase()}` });
    }
  }
  return keys;
}

function featureMatches(f, k) {
  if (!k.auth.includes(f.authority)) return false;
  const [, part2 = '', part3 = ''] = String(f.name).split('|');
  if (k.parishCode) return part2 === k.parishCode && part3 === k.path;
  if (k.pathNo) return part2.split('-')[0].trim().toLowerCase() === k.parish && part3.split('/')[0] === k.pathNo;
  if (k.routeName) return part2.toLowerCase() === k.parish && part3.toUpperCase() === k.routeName;
  return false;
}

/** Points along a line, about every 200 m, so any lane on it is within the 300 m pin radius. */
function samplePoints(coords, stepM = 200) {
  const out = [{ lat: coords[0][1], lon: coords[0][0] }];
  let since = 0;
  for (let i = 1; i < coords.length; i++) {
    const [x1, y1] = coords[i - 1];
    const [x2, y2] = coords[i];
    const seg = approxDistM(y1, x1, y2, x2);
    let t = stepM - since;
    while (t < seg) { out.push({ lat: y1 + ((y2 - y1) * t) / seg, lon: x1 + ((x2 - x1) * t) / seg }); t += stepM; }
    since = (since + seg) % stepM;
  }
  out.push({ lat: coords.at(-1)[1], lon: coords.at(-1)[0] });
  return out.map((p) => ({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6) }));
}

export function pinTros(tros, features) {
  return tros.map((t) => {
    if (hasGrid(t) || t.status === 'remove') return t;
    const keys = routeKeysForTro(t);
    if (!keys.length) return t;
    const hits = features.filter((f) => keys.some((k) => featureMatches(f, k)));
    if (!hits.length) return t;
    return { ...t, route_points: hits.flatMap((f) => samplePoints(f.coords)), pinned_from: [...new Set(hits.map((f) => f.name))] };
  });
}

/** Reads the TRO seed and cached council data under `root`, writes src/js/data/tros.json. */
export function runPin(root, log = console.log) {
  const seed = JSON.parse(readFileSync(path.join(root, 'data-pipeline', 'tro-seed.json'), 'utf8'));
  const features = [];
  for (const code of ['N2', 'N3', 'DY', 'NT']) {
    for (const kind of ['BO', 'Re']) {
      const f = path.join(root, 'data-pipeline', 'cache', `${code}-${kind}.json`);
      if (existsSync(f)) features.push(...fromRowmaps(JSON.parse(readFileSync(f, 'utf8')), code).features);
    }
  }
  const pinned = pinTros(seed.entries, features);
  const n = pinned.filter((t) => t.route_points).length;
  writeFileSync(path.join(root, 'src', 'js', 'data', 'tros.json'), JSON.stringify({ ...seed, entries: pinned, pinned: new Date().toISOString().slice(0, 10) }, null, 1));
  log(`Pinned ${n} TROs to council routes. Still without a location: ${pinned.filter((t) => !t.route_points && !hasGrid(t)).length}`);
  return n;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) runPin(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
