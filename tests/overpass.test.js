import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQuery, toLanes, fetchLanes, shouldLoad, MIN_ZOOM } from '../src/js/lib/overpass.js';

const bbox = { s: 52.0, w: -1.5, n: 52.1, e: -1.4 };
const settings = { vehicleWidth: 2.0 };

test('query includes the bbox and the lane designations', () => {
  const q = buildQuery(bbox);
  assert.match(q, /52,-1\.5,52\.1,-1\.4/);
  assert.match(q, /byway_open_to_all_traffic/);
  assert.match(q, /unclassified_county_road/);
  assert.match(q, /restricted_byway/);
  assert.match(q, /out (tags )?geom/);
});

const fixture = {
  elements: [
    { type: 'way', id: 1, tags: { highway: 'track', designation: 'byway_open_to_all_traffic', name: 'Ridge Lane', prow_ref: 'BOAT 12', surface: 'gravel' },
      geometry: [{ lat: 52.01, lon: -1.45 }, { lat: 52.02, lon: -1.44 }] },
    { type: 'way', id: 2, tags: { highway: 'track', designation: 'restricted_byway' },
      geometry: [{ lat: 52.03, lon: -1.45 }, { lat: 52.04, lon: -1.44 }] },
    { type: 'node', id: 9, lat: 52, lon: -1 },
  ],
};

test('toLanes builds lanes with legal status and attributes', () => {
  const lanes = toLanes(fixture, settings);
  assert.equal(lanes.length, 2);
  const boat = lanes.find((l) => l.id === 'way/1');
  assert.equal(boat.name, 'Ridge Lane');
  assert.equal(boat.ref, 'BOAT 12');
  assert.equal(boat.legal.status, 'amber');
  assert.deepEqual(boat.coords[0], [-1.45, 52.01]);
  assert.ok(boat.lengthKm > 1 && boat.lengthKm < 2);
  assert.equal(lanes.find((l) => l.id === 'way/2').legal.status, 'red');
});

test('TRO with coordinates within 300 m closes the lane (red)', () => {
  const tros = [{ name: 'Order', ref: null, lat: 52.0101, lon: -1.4501, type: 'permanent', applies_to: 'all motor vehicles' }];
  assert.equal(toLanes(fixture, settings, { tros }).find((l) => l.id === 'way/1').legal.status, 'red');
});

test('TRO matching by name only is flagged as a possible TRO, never ignored', () => {
  const tros = [{ name: 'Ridge Lane', ref: null, authority: 'Somewhere CC', type: 'permanent', applies_to: 'all motor vehicles' }];
  const lane = toLanes(fixture, settings, { tros }).find((l) => l.id === 'way/1');
  assert.equal(lane.legal.status, 'amber');
  assert.ok(lane.legal.reasons.some((r) => /possible TRO/i.test(r)));
});

test('fetchLanes reports busy on 429 and 504', async () => {
  for (const status of [429, 504]) {
    const r = await fetchLanes(bbox, settings, async () => ({ ok: false, status }));
    assert.equal(r.error, 'busy');
    assert.match(r.message, /busy/i);
  }
});

test('fetchLanes reports network errors without throwing', async () => {
  const r = await fetchLanes(bbox, settings, async () => { throw new Error('offline'); });
  assert.equal(r.error, 'network');
});

test('fetchLanes returns lanes on success', async () => {
  const r = await fetchLanes(bbox, settings, async () => ({ ok: true, status: 200, json: async () => fixture }));
  assert.equal(r.lanes.length, 2);
});

test('shouldLoad only from MIN_ZOOM 11', () => {
  assert.equal(MIN_ZOOM, 11);
  assert.equal(shouldLoad(10.9), false);
  assert.equal(shouldLoad(11), true);
});

// --- review fixes ---
const lane = (tags) => ({ elements: [{ type: 'way', id: 7, tags: { highway: 'track', designation: 'byway_open_to_all_traffic', ...tags }, geometry: [{ lat: 52.01, lon: -1.45 }, { lat: 52.02, lon: -1.44 }] }] });

test('ref-only TRO match is a possible TRO (amber), not a nationwide red', () => {
  const tros = [{ name: 'Something', ref: 'BOAT 45', authority: 'Shropshire', type: 'permanent', applies_to: 'all motor vehicles' }];
  const l = toLanes(lane({ prow_ref: 'BOAT 45' }), settings, { tros })[0];
  assert.equal(l.legal.status, 'amber');
  assert.ok(l.legal.reasons.some((r) => /possible TRO/i.test(r)));
});

test('multi-ref TROs are split and matched', () => {
  const tros = [{ name: 'X', ref: 'U8035/9/30, U8035/9/70', type: 'permanent', applies_to: 'all motor vehicles' }];
  const l = toLanes(lane({ prow_ref: 'U8035/9/70' }), settings, { tros })[0];
  assert.equal(l.tros.length, 1);
});

test('loose name match: "Gatescarth Pass" lane is a probable closure from a TRO named "Gatescarth Pass (Mardale to Sadgill)" with no location', () => {
  const tros = [{ name: 'Gatescarth Pass (Mardale to Sadgill)', type: 'permit', applies_to: '4x4s', authority: 'Lake District NPA' }];
  const l = toLanes(lane({ name: 'Gatescarth Pass' }), settings, { tros })[0];
  assert.equal(l.legal.status, 'red');
  assert.match(l.legal.label, /Probable TRO/);
  assert.equal(l.tros.length, 1);
});

test('possible TRO replaces a confirmed label and drops "No TRO found"', () => {
  const tros = [{ name: 'Ridge Lane', type: 'permanent', applies_to: 'all motor vehicles' }];
  const l = toLanes(lane({ name: 'Ridge Lane' }), settings, { tros, official: { 'way/7': 'BOAT' } })[0];
  assert.equal(l.legal.status, 'amber');
  assert.match(l.legal.label, /possible TRO/i);
  assert.ok(!l.legal.reasons.some((r) => /No TRO found/.test(r)));
});

test('name matching is by whole words: "Ridge Lane" does not match "The Ridgeway"', () => {
  const tros = [{ name: 'The Ridgeway', type: 'seasonal', season: '1 Oct–30 Apr', applies_to: 'all motor vehicles' }];
  const l = toLanes(lane({ name: 'Ridge Lane' }), settings, { tros })[0];
  assert.equal(l.tros.length, 0);
});

// --- TRO grid refs ---
import { prepareTros, enrichLane } from '../src/js/lib/overpass.js';
test('TROs with grid refs get points; suspect refs and removed entries are not used for sure matches', () => {
  const p = prepareTros([
    { name: 'A', grid_ref: 'SK 12345 67890', type: 'permanent' },
    { name: 'B', grid_ref_start: 'SK 123 678', grid_ref_end: 'SK 125 680', type: 'seasonal' },
    { name: 'C', grid_ref: 'SO 1 2', grid_ref_suspect: true, type: 'permanent' },
    { name: 'D', grid_ref: 'SK 12345 67890', status: 'remove', type: 'temporary' },
    { name: 'E', grid_ref: '12345 67890', type: 'permanent' },
  ]);
  assert.equal(p[0].points.length, 1);
  assert.equal(p[1].points.length, 2);
  assert.equal(p[2].points.length, 0);
  assert.equal(p[3].points.length, 0);
  assert.equal(p[4].points.length, 0);
});
test('a TRO pinned within 300 m of the lane closes it (red)', () => {
  const [t] = prepareTros([{ name: 'Pinned', grid_ref: 'SP 1 2', type: 'permanent', applies_to: 'all motor vehicles' }]);
  t.points = [{ lat: 52.0101, lon: -1.4501 }];
  assert.equal(toLanes(lane({}), settings, { tros: [t] })[0].legal.status, 'red');
});

test('TROs pinned to a council route use its points (so a seasonal closure closes that lane in season)', () => {
  const [t] = prepareTros([{ name: 'Nassington byway NM32', type: 'seasonal', season: '1 Oct - 30 Apr (each year)', applies_to: 'all motor vehicles', route_points: [{ lat: 52.0101, lon: -1.4501 }] }]);
  assert.equal(t.points.length, 1);
  const winter = toLanes(lane({}), settings, { tros: [t], date: new Date('2027-01-10') })[0];
  const summer = toLanes(lane({}), settings, { tros: [t], date: new Date('2027-07-10') })[0];
  assert.equal(winter.legal.status, 'red');
  assert.notEqual(summer.legal.status, 'red');
});

test('a route-pinned TRO closes only the named council route, not its neighbours', () => {
  const tro = prepareTros([{ name: 'X', type: 'permanent', applies_to: 'all motor vehicles', route_points: [{ lat: 52.0101, lon: -1.4501 }], pinned_from: ['N2|NM|032'] }])[0];
  const mkLane = (name) => ({ id: name, name: '', ref: '', coords: [[-1.45, 52.01], [-1.44, 52.02]], tags: {}, officialFeature: { kind: 'BOAT', id: name, name, dataDate: '2026-08-01' } });
  const named = enrichLane(mkLane('N2|NM|032'), settings, { tros: [tro] });
  const neighbour = enrichLane(mkLane('N2|NM|033'), settings, { tros: [tro] });
  assert.equal(named.legal.status, 'red');
  assert.equal(neighbour.legal.status, 'green');
});

test('fetchLanes falls back to the next server when one is busy or down', async () => {
  const seen = [];
  const r = await fetchLanes(bbox, settings, async (url) => {
    seen.push(url);
    if (seen.length === 1) return { ok: false, status: 504 };
    if (seen.length === 2) throw new Error('down');
    return { ok: true, status: 200, json: async () => fixture };
  }, {}, ['a', 'b', 'c']);
  assert.ok(r.lanes.length > 0);
  assert.deepEqual(seen, ['a', 'b', 'c']);
});

test('an Overpass "runtime error" with no data is busy, not "no lanes here"', async () => {
  const busy = { elements: [], remark: 'runtime error: The server is probably too busy to handle your request.' };
  const r = await fetchLanes(bbox, settings, async () => ({ ok: true, status: 200, json: async () => busy }), {}, ['x', 'y']);
  assert.equal(r.error, 'busy');
  assert.equal(r.lanes, undefined);
});

test('spelling variants still match a TRO: Monks Trod / Monk\'s Trod, Gatesgarth / Gatescarth', () => {
  const tros = [{ name: "Monk's Trod", type: 'permanent', applies_to: 'vehicles with 4 or more wheels' }, { name: 'Gatescarth Pass', type: 'permit', applies_to: '4x4s' }];
  for (const n of ['Monks Trod', "Monks' Trod", 'Gatesgarth Pass']) {
    const l = toLanes(lane({ name: n }), settings, { tros, official: { 'way/7': 'BOAT' } })[0];
    assert.equal(l.legal.status, 'red', n);
  }
});

test('a TRO point part-way along a long straight lane is matched (distance to the line, not just its corners)', () => {
  const long = { elements: [{ type: 'way', id: 9, tags: { highway: 'track', designation: 'byway_open_to_all_traffic' }, geometry: [{ lat: 52.0, lon: -1.5 }, { lat: 52.0, lon: -1.47 }] }] };
  const tros = [{ name: 'Somewhere', type: 'permanent', applies_to: 'all motor vehicles', points: [{ lat: 52.0005, lon: -1.485 }] }];
  const l = toLanes(long, settings, { tros })[0];
  assert.equal(l.legal.status, 'red');
});

test('a motorcycle-only TRO with no location does not close a lane for a 4x4', () => {
  const tros = [{ name: 'Gatescarth Pass', type: 'permanent', applies_to: 'motorcycles only' }];
  const l = toLanes(lane({ name: 'Gatescarth Pass' }), settings, { tros })[0];
  assert.notEqual(l.legal.status, 'red');
});
