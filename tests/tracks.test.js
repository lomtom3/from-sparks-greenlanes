import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrackStore } from '../src/js/lib/tracks.js';

function memory() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; }

test('saves tracks and averages learned lane times', () => {
  const st = createTrackStore(memory());
  st.saveTrack({ name: 'a', started: 1, points: [{ lat: 52, lon: -1, time: 1 }, { lat: 52.1, lon: -1, time: 2 }] });
  assert.equal(st.listTracks().length, 1);
  st.learn({ 'way/1': 10 });
  st.learn({ 'way/1': 20, 'way/2': 5 });
  assert.equal(st.learned()['way/1'], 15); // median of 10 and 20
  assert.equal(st.learned()['way/2'], 5);
});

test('in-progress track survives a reload and can be cleared', () => {
  const mem = memory();
  createTrackStore(mem).saveCurrent({ name: 'live', started: 1, points: [{ lat: 52, lon: -1, time: 1 }] });
  const st = createTrackStore(mem);
  assert.equal(st.current().points.length, 1);
  st.saveCurrent(null);
  assert.equal(createTrackStore(mem).current(), null);
});

test('learned time is the median of recent drives', () => {
  const st = createTrackStore(memory());
  for (const m of [10, 11, 60, 12]) st.learn({ 'way/1': m });
  assert.equal(st.learned()['way/1'], 11.5);
});
test('saveTrack reports failure when storage is full', () => {
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  assert.equal(createTrackStore(full).saveTrack({ name: 'x', started: 1, points: [{ lat: 1, lon: 1, time: 1 }, { lat: 1.1, lon: 1, time: 2 }] }), null);
});
