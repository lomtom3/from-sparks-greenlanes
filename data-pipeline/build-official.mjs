// Downloads council byway data (BOATs and restricted byways) for every authority rowmaps.com
// publishes under the Open Government Licence, and writes map tiles the app can load.
//
// Run from the project folder:   npm run data
// Add --refresh to ignore downloads cached in the last 30 days.
//
// Writes:  web/data/official/index.js, web/data/official/tiles/*.js, web/data/official/ATTRIBUTION.txt

import { mkdir, readFile, writeFile, stat, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromRowmaps, tileKeysForCoords } from '../src/js/lib/official.js';

const BASE = 'https://www.rowmaps.com/jsons/';
const HEADERS = { 'User-Agent': 'FromSparks-GreenLanes personal route planner' };
const WANTED = { 'byways open to all traffic': 'BO', 'restricted byways': 'Re' };

export function listAuthorities(indexHtml) {
  return [...new Set([...indexHtml.matchAll(/href="(?:\/jsons\/)?([A-Z0-9]{2})\/"/g)].map((m) => m[1]))];
}

/** Finds the BOAT and restricted byway files on an authority's page. */
export function findFiles(folderHtml) {
  const files = {};
  let name = '';
  for (const m of folderHtml.matchAll(/<a[^>]*href="([^"]*mutated\d+\.json)"[^>]*>\s*GeoJSON file for ([^<]*?) in ([^<]*?)\s*<\/a>/gi)) {
    const code = WANTED[m[2].trim().toLowerCase()];
    if (code) files[code] = m[1].split('/').pop();
    name = m[3].trim();
  }
  return { name, files };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {{fetchFn?:Function, outDir:string, cacheDir:string, refresh?:boolean, delayMs?:number, log?:Function, only?:string[]}} opts
 */
export async function buildOfficial({ fetchFn = fetch, outDir, cacheDir, refresh = false, delayMs = 250, log = console.log, only = null }) {
  const get = async (url, cacheName, asJson) => {
    const cached = cacheName && path.join(cacheDir, cacheName);
    if (cached && !refresh) {
      try {
        const st = await stat(cached);
        if (Date.now() - st.mtimeMs < 30 * 24 * 3600 * 1000) {
          const text = await readFile(cached, 'utf8');
          return asJson ? JSON.parse(text) : text;
        }
      } catch { /* not cached */ }
    }
    await sleep(delayMs);
    let res;
    try { res = await fetchFn(url, { headers: HEADERS }); } catch (e) {
      await sleep(Math.max(delayMs, 1) * 8); // one retry after a pause
      res = await fetchFn(url, { headers: HEADERS });
    }
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    const text = await res.text();
    if (cached) await writeFile(cached, text);
    return asJson ? JSON.parse(text) : text;
  };

  await mkdir(cacheDir, { recursive: true });
  const codes = only || listAuthorities(await get(BASE, null, false));
  log(`Found ${codes.length} authorities with open data.`);

  const tiles = new Map();
  const authorities = {};
  const problems = [];
  for (const code of codes) {
    try {
      const { name, files } = findFiles(await get(`${BASE}${code}/`, null, false));
      const entry = { name: name || code, dataDate: null, boats: 0, restricted: 0 };
      for (const [kind, file] of Object.entries(files)) {
        const geo = await get(`${BASE}${code}/${file}`, `${code}-${kind}.json`, true);
        const { dataDate, features } = fromRowmaps(geo, code);
        entry.dataDate = entry.dataDate || dataDate;
        for (const f of features) {
          if (f.kind === 'BOAT') entry.boats++;
          if (f.kind === 'RB') entry.restricted++;
          for (const key of tileKeysForCoords(f.coords)) {
            if (!tiles.has(key)) tiles.set(key, []);
            tiles.get(key).push(f);
          }
        }
      }
      authorities[code] = entry;
      log(`${code} ${entry.name}: ${entry.boats} BOATs, ${entry.restricted} restricted byways (data ${entry.dataDate || 'date unknown'})`);
    } catch (err) {
      problems.push(`${code}: ${err.message}`);
      log(`!! ${code}: ${err.message}`);
    }
  }

  const tileDir = path.join(outDir, 'tiles');
  await rm(tileDir, { recursive: true, force: true });
  await mkdir(tileDir, { recursive: true });
  for (const [key, feats] of tiles) {
    await writeFile(path.join(tileDir, `${key}.js`), `window.__glOfficialTile(${JSON.stringify(key)},${JSON.stringify(feats)});\n`);
  }
  const index = { generated: new Date().toISOString().slice(0, 10), tiles: [...tiles.keys()].sort(), authorities, problems };
  await writeFile(path.join(outDir, 'index.js'), `window.__glOfficialIndex=${JSON.stringify(index)};\n`);
  await writeFile(path.join(outDir, 'ATTRIBUTION.txt'),
    'Rights of way data provided by the following councils under the Open Government Licence v3.0, via www.rowmaps.com.\n' +
    'It is an interpretation of each Definitive Map, not the Definitive Map itself. Contains Ordnance Survey data © Crown copyright and database right.\n\n' +
    Object.entries(authorities).map(([c, a]) => `${c}  ${a.name}  (data dated ${a.dataDate || 'unknown'})`).join('\n') + '\n');
  log(`Done: ${tiles.size} tiles, ${Object.keys(authorities).length} authorities, ${problems.length} problems.`);
  return index;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  buildOfficial({
    outDir: path.join(root, 'web', 'data', 'official'),
    cacheDir: path.join(root, 'data-pipeline', 'cache'),
    refresh: process.argv.includes('--refresh'),
  })
    .then(async () => {
      // Pin TROs to their council routes using the fresh data, then the app needs rebuilding to include them.
      const { runPin } = await import('./pin-tros.mjs');
      runPin(root);
      console.log('Now rebuild the app so it includes the TROs: npx.cmd mix --production');
    })
    .catch((e) => { console.error(e); process.exit(1); });
}
