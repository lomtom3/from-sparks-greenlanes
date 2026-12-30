import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tilesForBbox, lonLatToTile, offlineTileUrls } from '../src/js/lib/offline.js';

test('lon/lat to tile at zoom 10', () => {
  assert.deepEqual(lonLatToTile(-1.5, 52, 10), { x: 507, y: 338 }); // checked by hand: y = 1024·(1 − ln(tan φ + sec φ)/π)/2 = 338.2
});

test('tiles for a small bbox across zooms, capped', () => {
  const t = tilesForBbox({ s: 52.0, w: -1.5, n: 52.05, e: -1.4 }, 10, 14);
  assert.ok(t.length > 5 && t.length < 200, `got ${t.length}`);
  assert.ok(t.every((x) => x.z >= 10 && x.z <= 14));
  const big = tilesForBbox({ s: 50, w: -5, n: 55, e: 1 }, 10, 15, 1500);
  assert.equal(big.length, 1500);
});

test('tile URLs from a template', () => {
  const urls = offlineTileUrls('https://t.example/{z}/{x}/{y}.pbf', [{ z: 10, x: 507, y: 339 }]);
  assert.deepEqual(urls, ['https://t.example/10/507/339.pbf']);
});
