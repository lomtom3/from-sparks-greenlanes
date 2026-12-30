import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReportStore, tagsFromReport } from '../src/js/lib/reports.js';
import { enrichLane, toLanes } from '../src/js/lib/overpass.js';
import { hasFord } from '../src/js/lib/attributes.js';

function memory() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; }
const settings = { vehicleWidth: 2.0, vehicleHeight: 1.9, vehicleLength: 4.9, vehicleWeight: 2.5 };
const lane = () => ({ id: 'way/1', name: 'L', ref: '', coords: [[-1, 52], [-0.99, 52]], tags: { designation: 'byway_open_to_all_traffic' }, officialFeature: { kind: 'BOAT', id: 'X:1', name: 'X|1|1', dataDate: '2026-08-01' } });

test('report store saves, updates and keeps photo ids', () => {
  const st = createReportStore(memory());
  st.save('way/1', { minWidth: 2.3, scratchy: true, photoIds: ['p1'] });
  st.save('way/1', { ford: true, fordDepthCm: 30 });
  const r = st.get('way/1');
  assert.equal(r.minWidth, 2.3);
  assert.equal(r.ford, true);
  assert.deepEqual(r.photoIds, ['p1']);
  assert.ok(r.date);
});

test('report becomes map-style tags', () => {
  assert.deepEqual(tagsFromReport({ minWidth: 1.9, maxHeight: 2.1, maxWeight: 3, scratchy: true, ford: true }),
    { width: '1.9', maxheight: '2.1', maxweight: '3', overgrown: 'yes', ford: 'yes' });
  assert.deepEqual(tagsFromReport(null), {});
});

test('your measured narrow gap closes the lane for your vehicle', () => {
  const l = enrichLane(lane(), settings, { reports: { 'way/1': { minWidth: 1.9, date: '2026-12-30' } } });
  assert.equal(l.legal.status, 'red');
  assert.ok(l.legal.reasons.some((r) => /your report/i.test(r)));
});

test('your weak-bridge report closes it; a scratchy report makes paint risk likely', () => {
  assert.equal(enrichLane(lane(), settings, { reports: { 'way/1': { maxWeight: 2, date: '2026-12-30' } } }).legal.status, 'red');
  const s = enrichLane(lane(), settings, { reports: { 'way/1': { scratchy: true, date: '2026-12-30' } } });
  assert.equal(s.paintRisk, 'likely');
  assert.equal(s.legal.status, 'green');
});

test('fords: way tag, your report, or a ford node on the lane', () => {
  assert.equal(hasFord({ ford: 'yes' }), true);
  assert.equal(hasFord({ ford: 'stepping_stones' }), true);
  assert.equal(hasFord({}), false);
  assert.equal(enrichLane(lane(), settings, { reports: { 'way/1': { ford: true } } }).ford, true);
  const json = { elements: [
    { type: 'way', id: 5, tags: { designation: 'byway_open_to_all_traffic' }, geometry: [{ lat: 52, lon: -1 }, { lat: 52, lon: -0.99 }] },
    { type: 'node', id: 9, lat: 52.00005, lon: -0.995, tags: { ford: 'yes' } },
  ] };
  assert.equal(toLanes(json, settings)[0].ford, true);
});
