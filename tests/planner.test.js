import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  laneMinutes, similarity, suggestLanes, orderLanes, estimateRoadMinutes, autoFill,
  osrmUrl, fetchRoadLeg, buildDrive, googleLegUrl, wazeUrl, toGpx, driveWarnings,
} from '../src/js/lib/planner.js';

const mk = (id, lon, lat, { status = 'green', surface = 'gravel', tracktype = 'grade3', km = 2, boring = false, paint = 'unknown', name = id } = {}) => ({
  id, name, coords: [[lon, lat], [lon + 0.02, lat + 0.005]], tags: { surface, tracktype },
  legal: { status, label: status, reasons: [] }, boring: { boring, reasons: [] }, paintRisk: paint, lengthKm: km,
});

test('lane minutes at 8 mph: 2 km ≈ 9.3 min', () => {
  assert.ok(Math.abs(laneMinutes({ lengthKm: 2 }, 8) - 9.32) < 0.1);
});

test('similar surface and grade score higher than different ones', () => {
  const a = mk('a', -1, 52);
  assert.ok(similarity(a, mk('b', -1, 52, { surface: 'gravel', tracktype: 'grade3' })) > similarity(a, mk('c', -1, 52, { surface: 'asphalt', tracktype: 'grade1' })));
});

test('suggestions skip red, boring, the anchor itself and far lanes; never suggest red', () => {
  const anchor = mk('a', -1.0, 52.0);
  const cands = [anchor, mk('red', -1.01, 52.0, { status: 'red' }), mk('boring', -1.02, 52.0, { boring: true }),
    mk('near', -1.03, 52.0), mk('far', 0.5, 52.0), mk('amber', -1.04, 52.0, { status: 'amber' })];
  const s = suggestLanes(anchor, cands, { maxKm: 25 });
  const ids = s.map((x) => x.lane.id);
  assert.ok(ids.includes('near'));
  assert.ok(ids.includes('amber'));
  for (const bad of ['red', 'boring', 'a', 'far']) assert.ok(!ids.includes(bad), bad);
});

test('greenOnly suggestions exclude amber', () => {
  const anchor = mk('a', -1.0, 52.0);
  const s = suggestLanes(anchor, [mk('amber', -1.04, 52.0, { status: 'amber' })], { greenOnly: true });
  assert.equal(s.length, 0);
});

test('orderLanes visits nearest first and enters each lane at its nearer end', () => {
  const start = { lat: 52.0, lon: -1.2 };
  const l1 = mk('l1', -1.1, 52.0);
  const l2 = mk('l2', -1.0, 52.0);
  const far = { ...mk('rev', -0.9, 52.0), coords: [[-0.85, 52.0], [-0.88, 52.0]] }; // drawn east→west
  const ordered = orderLanes(start, [l2, far, l1]);
  assert.deepEqual(ordered.map((x) => x.lane.id), ['l1', 'l2', 'rev']);
  assert.equal(ordered[2].reversed, true);
  assert.deepEqual(ordered[2].entry, { lat: 52.0, lon: -0.88 });
});

test('road estimate is distance-based and positive', () => {
  const m = estimateRoadMinutes({ lat: 52, lon: -1 }, { lat: 52, lon: -0.9 });
  assert.ok(m > 8 && m < 20, `got ${m}`);
});

test('autoFill adds suggestions until the time budget is used, never exceeding it', () => {
  const start = { lat: 52.0, lon: -1.05 };
  const anchor = mk('a', -1.0, 52.0, { km: 3 });
  const cands = [anchor, ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => mk(`n${i}`, -1.0 + i * 0.03, 52.0, { km: 3 }))];
  const chosen = autoFill(start, anchor, cands, { budgetMin: 120, mph: 8 });
  assert.equal(chosen[0].id, 'a');
  assert.ok(chosen.length >= 3 && chosen.length < 9, `got ${chosen.length}`);
});

test('OSRM url uses lon,lat order and asks for geojson', () => {
  const u = osrmUrl([{ lat: 52, lon: -1 }, { lat: 52.1, lon: -1.1 }]);
  assert.match(u, /route\/v1\/driving\/-1,52;-1\.1,52\.1\?/);
  assert.match(u, /geometries=geojson/);
});

test('fetchRoadLeg parses OSRM and reports errors without throwing', async () => {
  const ok = await fetchRoadLeg({ lat: 52, lon: -1 }, { lat: 52.1, lon: -1.1 }, async () => ({
    ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 600, distance: 9000, geometry: { coordinates: [[-1, 52], [-1.1, 52.1]] } }] }),
  }));
  assert.equal(ok.minutes, 10);
  assert.equal(ok.km, 9);
  assert.equal(ok.coords.length, 2);
  const bad = await fetchRoadLeg({ lat: 52, lon: -1 }, { lat: 52.1, lon: -1.1 }, async () => { throw new Error('x'); });
  assert.ok(bad.error);
  assert.ok(bad.minutes > 0, 'falls back to an estimate');
});

test('buildDrive totals road and lane time, loops back to start', async () => {
  const start = { lat: 52.0, lon: -1.2 };
  const lanes = [mk('l1', -1.1, 52.0, { km: 2 }), mk('l2', -1.0, 52.0, { km: 3 })];
  const fetchFn = async () => ({ ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 300, distance: 5000, geometry: { coordinates: [[0, 0], [1, 1]] } }] }) });
  const d = await buildDrive({ start, lanes, mph: 8, loop: true, fetchFn });
  assert.equal(d.legs.length, 3); // start→l1, l1→l2, l2→start
  assert.equal(d.stops.length, 2);
  assert.ok(Math.abs(d.roadMinutes - 15) < 0.01);
  assert.ok(Math.abs(d.laneMinutes - laneMinutes({ lengthKm: 5 }, 8)) < 0.01);
  assert.ok(Math.abs(d.totalMinutes - (d.roadMinutes + d.laneMinutes)) < 0.01);
});

test('driveWarnings lists every amber lane and refuses red', () => {
  const w = driveWarnings([mk('g', 0, 0), mk('a', 0, 0, { status: 'amber', name: 'Muddy Lane' }), mk('r', 0, 0, { status: 'red' })]);
  assert.equal(w.check.length, 1);
  assert.equal(w.check[0].name, 'Muddy Lane');
  assert.equal(w.blocked.length, 1);
});

test('nav links per leg', () => {
  assert.equal(wazeUrl({ lat: 52.1, lon: -1.2 }), 'https://waze.com/ul?ll=52.1,-1.2&navigate=yes');
  const g = googleLegUrl({ lat: 52, lon: -1 }, { lat: 52.1, lon: -1.2 });
  assert.match(g, /origin=52,-1/);
  assert.match(g, /destination=52\.1,-1\.2/);
  assert.match(g, /travelmode=driving/);
});

test('GPX has a track per lane and road leg, waypoints at lane starts, and escapes names', () => {
  const drive = {
    name: 'Sunday <drive>',
    stops: [{ lane: mk('l1', -1.1, 52.0, { name: 'A & B Lane' }), entry: { lat: 52, lon: -1.1 }, coords: [[-1.1, 52], [-1.08, 52.005]] }],
    legs: [{ coords: [[-1.2, 52], [-1.1, 52]] }],
  };
  const gpx = toGpx(drive);
  assert.match(gpx, /^<\?xml/);
  assert.match(gpx, /<wpt lat="52" lon="-1.1"><name>A &amp; B Lane<\/name>/);
  assert.equal((gpx.match(/<trk>/g) || []).length, 2);
  assert.match(gpx, /Sunday &lt;drive&gt;/);
});

// --- review fixes ---
test('autoFill counts lanes already in the plan against the budget', () => {
  const start = { lat: 52.0, lon: -1.05 };
  const anchor = mk('a', -1.0, 52.0, { km: 3 });
  const already = [1, 2, 3].map((i) => mk(`x${i}`, -1.0 + i * 0.02, 52.01, { km: 6 }));
  const cands = [anchor, ...[1, 2, 3, 4, 5, 6].map((i) => mk(`n${i}`, -1.0 + i * 0.03, 52.0, { km: 3 }))];
  const withExisting = autoFill(start, anchor, cands, { budgetMin: 120, mph: 8, existing: already });
  const without = autoFill(start, anchor, cands, { budgetMin: 120, mph: 8 });
  assert.ok(withExisting.length < without.length + already.length);
  for (const l of already) assert.ok(withExisting.includes(l));
});

test('fetchRoadLeg gives up after the timeout and falls back to an estimate', async () => {
  const never = () => new Promise(() => {});
  const r = await fetchRoadLeg({ lat: 52, lon: -1 }, { lat: 52.1, lon: -1.1 }, never, { timeoutMs: 50 });
  assert.equal(r.estimated, true);
});

test('GPX leaves out straight-line estimated legs and uses fixed decimals', () => {
  const drive = {
    stops: [{ lane: mk('l1', -0.0000005, 52.0), entry: { lat: 52, lon: -0.0000005 }, coords: [[-0.0000005, 52], [0.01, 52.005]] }],
    legs: [{ coords: [[-1.2, 52], [-1.1, 52]], estimated: true }, { coords: [[-1.2, 52], [-1.15, 52.01]] }],
  };
  const gpx = toGpx(drive);
  assert.equal((gpx.match(/<trk>/g) || []).length, 2); // lane + one real road leg
  assert.ok(!/e-7/.test(gpx));
});

test('manual order keeps your order but enters each lane at its nearer end', async () => {
  const start = { lat: 52.0, lon: -1.2 };
  const l1 = { ...mk('l1', -1.1, 52.0), coords: [[-1.05, 52.0], [-1.1, 52.0]] }; // drawn away from start
  const fetchFn = async () => ({ ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 60, distance: 1000, geometry: { coordinates: [[0, 0], [1, 1]] } }] }) });
  const d = await buildDrive({ start, lanes: [l1], keepOrder: true, fetchFn });
  assert.equal(d.stops[0].reversed, true);
  assert.deepEqual(d.stops[0].entry, { lat: 52.0, lon: -1.1 });
});
