import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cat = JSON.parse(readFileSync(new URL('../src/js/data/parts.json', import.meta.url)));
const { vehicleById, suppliersFor, productsFor, wadingDepthMm, wadingCheck, laneNeeds, workshopsQuery, parseWorkshops } = await import('../src/js/lib/parts.js');

test('catalogue links are all https and every product points at a known vehicle', () => {
  for (const s of cat.suppliers) assert.match(s.url, /^https:\/\//);
  for (const p of cat.products) { assert.match(p.url, /^https:\/\//); assert.ok(vehicleById(p.vehicle, cat), p.vehicle); }
});

test('suppliers and products for a Touareg 7P include Darkside', () => {
  assert.ok(suppliersFor('Volkswagen', null, cat).some((s) => s.name === 'Darkside Developments'));
  assert.ok(productsFor('vw-touareg-7p', 'snorkel', cat).length >= 1);
  assert.ok(suppliersFor('Land Rover', 'snorkel', cat).some((s) => s.name === 'Britpart'));
});

test('your own wading depth wins over the catalogue figure', () => {
  assert.equal(wadingDepthMm({ vehicleId: 'lr-discovery-5' }, cat), 900);
  assert.equal(wadingDepthMm({ vehicleId: 'lr-discovery-5', vehicleWadingMm: 600 }, cat), 600);
  assert.equal(wadingDepthMm({ vehicleId: 'vw-touareg-7p' }, cat), null);
});

const today = new Date().toISOString().slice(0, 10);
const fordLane = (cm, tags = {}, date = today) => ({ ford: true, tags, report: cm ? { fordDepthCm: cm, date } : null });
test('ford checks: ok, tight, too deep, unknown', () => {
  const s = { vehicleId: 'lr-defender-classic' }; // 500 mm
  assert.equal(wadingCheck(fordLane(30), s, cat).status, 'ok');
  assert.equal(wadingCheck(fordLane(45), s, cat).status, 'tight');
  assert.equal(wadingCheck(fordLane(60), s, cat).status, 'too-deep');
  assert.equal(wadingCheck(fordLane(null), s, cat).status, 'unknown');
  assert.equal(wadingCheck(fordLane(30), { vehicleId: 'vw-touareg-7p' }, cat).status, 'unknown');
  assert.equal(wadingCheck({ ford: false }, s, cat), null);
});

test('a too-deep ford suggests a snorkel with a safety caveat; severe lanes suggest a winch', () => {
  const n = laneNeeds(fordLane(60), { vehicleId: 'lr-defender-classic' }, cat);
  assert.equal(n[0].kind, 'snorkel');
  assert.match(n[0].why, /does not make deep water safe/);
  assert.ok(laneNeeds({ tags: { smoothness: 'impassable' } }, {}, cat).some((x) => x.kind === 'winch'));
});

test('workshop query and parsing', () => {
  const q = workshopsQuery(52.5, -0.4, 40);
  assert.match(q, /around:40000,52\.5000,-0\.4000/);
  assert.match(q, /metal_construction/);
  const r = parseWorkshops({ elements: [
    { type: 'node', id: 1, lat: 52.6, lon: -0.4, tags: { name: 'Fen 4x4', shop: 'car_repair', website: 'https://fen4x4.example' } },
    { type: 'way', id: 2, center: { lat: 52.51, lon: -0.41 }, tags: { name: 'Steel Fab', craft: 'metal_construction', website: 'javascript:x' } },
    { type: 'node', id: 3, lat: 52, lon: 0, tags: { shop: 'car_parts' } },
  ] }, { lat: 52.5, lon: -0.4 });
  assert.equal(r.length, 2);
  assert.equal(r[0].name, 'Steel Fab');
  assert.equal(r[0].website, '');
  assert.equal(r[1].kind, '4x4 garage');
});

test('an old report or recent rain means the depth is unknown, never "ok"', () => {
  const s = { vehicleId: 'lr-defender-classic' };
  assert.equal(wadingCheck(fordLane(30, {}, '2024-01-01'), s, cat).status, 'unknown');
  assert.equal(wadingCheck({ ...fordLane(30), weather: { ford: 'caution' } }, s, cat).status, 'unknown');
});
