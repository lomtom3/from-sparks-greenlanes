import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrack, addFix, trackStats, trackToGpx, laneTimesFromTrack } from '../src/js/lib/tracker.js';
import { laneMinutes } from '../src/js/lib/planner.js';

const t0 = Date.parse('2026-12-21T10:00:00Z');
// walk east along lat 52 at ~0.0001° (~6.9 m) every 2 s
const fixes = Array.from({ length: 60 }, (_, i) => ({ lat: 52, lon: -1 + i * 0.0001, accuracy: 8, time: t0 + i * 2000 }));

test('fixes are recorded; poor-accuracy and jitter points are dropped', () => {
  let tr = createTrack('Test');
  tr = addFix(tr, fixes[0]);
  tr = addFix(tr, { ...fixes[1], accuracy: 120 }); // too inaccurate
  tr = addFix(tr, { lat: 52.000005, lon: -1.0000001, accuracy: 5, time: t0 + 1000 }); // < 3 m move
  tr = addFix(tr, fixes[2]);
  assert.equal(tr.points.length, 2);
});

test('stats: distance and duration', () => {
  let tr = createTrack('Test');
  for (const f of fixes) tr = addFix(tr, f);
  const s = trackStats(tr);
  assert.ok(Math.abs(s.km - 0.405) < 0.02, `km ${s.km}`);
  assert.equal(Math.round(s.minutes * 60), 118);
});

test('GPX of a recorded track has times and escapes the name', () => {
  let tr = createTrack('Sunday <loop>');
  for (const f of fixes.slice(0, 3)) tr = addFix(tr, f);
  const gpx = trackToGpx(tr);
  assert.match(gpx, /<time>2026-12-21T10:00:00.000Z<\/time>/);
  assert.match(gpx, /Sunday &lt;loop&gt;/);
  assert.equal((gpx.match(/<trkpt/g) || []).length, 3);
});

test('lane time is measured when the track covers most of the lane', () => {
  let tr = createTrack('x');
  for (const f of fixes) tr = addFix(tr, f);
  const lane = { id: 'way/1', coords: [[-0.999, 52], [-0.996, 52], [-0.995, 52.00002]] };
  const other = { id: 'way/2', coords: [[-0.5, 53], [-0.49, 53]] };
  const times = laneTimesFromTrack(tr, [lane, other]);
  assert.ok(times['way/1'] > 0.5 && times['way/1'] < 1.8, `got ${times['way/1']}`);
  assert.equal(times['way/2'], undefined);
});

test('planner uses a learned lane time when there is one', () => {
  assert.equal(laneMinutes({ lengthKm: 2, learnedMinutes: 25 }, 8), 25);
});

import { laneAt } from '../src/js/components/drive-view.js';
test('laneAt finds the lane you are on (within 30 m) and nothing when off-lane', () => {
  const a = { id: 'a', coords: [[-1, 52], [-0.99, 52]], legal: { status: 'red' } };
  const b = { id: 'b', coords: [[-1, 52.01], [-0.99, 52.01]], legal: { status: 'green' } };
  assert.equal(laneAt([a, b], { lat: 52.0001, lon: -0.995 }).id, 'a');
  assert.equal(laneAt([a, b], { lat: 52.005, lon: -0.995 }), null);
});

// --- review fixes ---
import { simplifyTrack } from '../src/js/lib/tracker.js';
test('a lane passed at the start and again at the end only counts the longest continuous run', () => {
  let tr = createTrack('loop');
  const lanePts = Array.from({ length: 20 }, (_, i) => ({ lat: 52, lon: -1 + i * 0.0002, accuracy: 5 }));
  const away = Array.from({ length: 40 }, (_, i) => ({ lat: 52.01 + i * 0.001, lon: -0.99, accuracy: 5 }));
  const pts = [...lanePts, ...away, ...lanePts.slice(0, 3).reverse()];
  pts.forEach((p, i) => { tr = addFix(tr, { ...p, time: t0 + i * 10000 }); });
  const lane = { id: 'L', coords: [[-1, 52], [-0.9962, 52]] };
  const m = laneTimesFromTrack(tr, [lane]).L;
  assert.ok(m > 2 && m < 4, `got ${m}`); // ~19 points × 10 s ≈ 3.2 min, not the whole loop
});
test('implausible lane speeds are ignored', () => {
  let tr = createTrack('x');
  [{ lat: 52, lon: -1 }, { lat: 52, lon: -0.98 }].forEach((p, i) => { tr = addFix(tr, { ...p, accuracy: 5, time: t0 + i * 1000 }); });
  assert.equal(laneTimesFromTrack(tr, [{ id: 'L', coords: [[-1, 52], [-0.98, 52]] }]).L, undefined); // 1.4 km in 1 s
});
test('simplifyTrack thins straight runs but keeps the ends and bends', () => {
  const pts = Array.from({ length: 100 }, (_, i) => ({ lat: 52, lon: -1 + i * 0.0001, time: t0 + i }));
  pts.push({ lat: 52.01, lon: -0.99, time: t0 + 200 });
  const s = simplifyTrack(pts, 5);
  assert.ok(s.length <= 4, `got ${s.length}`);
  assert.deepEqual(s[0], pts[0]);
  assert.deepEqual(s.at(-1), pts.at(-1));
});
