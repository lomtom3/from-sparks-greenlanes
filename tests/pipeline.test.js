import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { listAuthorities, findFiles, buildOfficial } from '../data-pipeline/build-official.mjs';

const indexHtml = '<a href="HP/">Hampshire</a> <a href="DY/">Derbyshire</a> <a href="../csvs/">x</a>';
const folder = (n) => `<a href="https://www.rowmaps.com/jsons/X/mutated1.json">GeoJSON file for footpaths in ${n}</a>;
<a href="https://www.rowmaps.com/jsons/X/mutated3.json">GeoJSON file for restricted byways in ${n}</a>;
<a href="https://www.rowmaps.com/jsons/X/mutated4.json">GeoJSON file for byways open to all traffic in ${n}</a>.`;
const geo = (code, type) => ({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { Name: `${code}|001|1/1`, Description: `${type}|${code}:1|0.5|Parish@1|…`, Attribution: 'The date of this data is 22nd August 2025.' },
    geometry: { type: 'LineString', coordinates: [[-1.52492, 51.19345], [-1.51884, 51.1993]] } },
] });

test('lists authorities and finds the right files', () => {
  assert.deepEqual(listAuthorities(indexHtml), ['HP', 'DY']);
  const f = findFiles(folder('Hampshire'));
  assert.equal(f.name, 'Hampshire');
  assert.deepEqual(f.files, { Re: 'mutated3.json', BO: 'mutated4.json' });
});

test('builds tiles and an index from rowmaps data', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'gl-'));
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    const ok = (body) => ({ ok: true, status: 200, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
    if (url.endsWith('/jsons/')) return ok(indexHtml);
    const m = url.match(/jsons\/([A-Z0-9]{2})\/(mutated(\d)\.json)?$/);
    if (m && !m[2]) return ok(folder(m[1] === 'HP' ? 'Hampshire' : 'Derbyshire'));
    if (m && m[3] === '4') return ok(geo(m[1], 'BO'));
    if (m && m[3] === '3') return ok(geo(m[1], 'Re'));
    return { ok: false, status: 404, text: async () => '' };
  };
  const index = await buildOfficial({ fetchFn, outDir: path.join(dir, 'out'), cacheDir: path.join(dir, 'cache'), delayMs: 0, log: () => {} });
  assert.equal(index.authorities.HP.boats, 1);
  assert.equal(index.authorities.HP.restricted, 1);
  assert.equal(index.authorities.HP.dataDate, '2025-08-22');
  assert.ok(!calls.some((u) => u.includes('mutated1')), 'footpaths are not downloaded');
  const tiles = await readdir(path.join(dir, 'out', 'tiles'));
  assert.deepEqual(tiles, ['-2_51.js']);
  const js = await readFile(path.join(dir, 'out', 'tiles', '-2_51.js'), 'utf8');
  assert.match(js, /^window\.__glOfficialTile\("-2_51",\[/);
  assert.match(await readFile(path.join(dir, 'out', 'index.js'), 'utf8'), /^window\.__glOfficialIndex=/);
});
