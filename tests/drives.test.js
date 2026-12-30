import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDriveStore, DRIVES_KEY } from '../src/js/lib/drives.js';

function memory(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), keys: () => [...m.keys()] };
}

test('save, list, get and remove drives', () => {
  const st = createDriveStore(memory());
  const d = st.save({ name: 'Sunday loop', start: { lat: 52, lon: -1 }, laneIds: ['way/1', 'row/HP:2'], budget: 120, lanes: [{ id: 'way/1', coords: [[-1, 52], [-1.1, 52.1]] }] });
  assert.ok(d.ok);
  assert.equal(st.list().length, 1);
  const id = st.list()[0].id;
  assert.equal(st.get(id).name, 'Sunday loop');
  st.remove(id);
  assert.equal(st.list().length, 0);
});

test('corrupt drive data is backed up and starts empty', () => {
  const mem = memory({ [DRIVES_KEY]: '{oops' });
  assert.equal(createDriveStore(mem).list().length, 0);
  assert.ok(mem.keys().some((k) => k.startsWith('greenlanes:corrupt-drives:')));
});

test('drives without a start or lanes are rejected', () => {
  const st = createDriveStore(memory());
  assert.equal(st.save({ name: 'x', laneIds: [] }).ok, false);
});

test('imported drives are normalised (missing savedAt, bad start rejected)', () => {
  const st = createDriveStore(memory());
  const n = st.importAll([{ id: 'd1', name: 'ok', start: { lat: 52, lon: -1 }, laneIds: ['way/1'] }, { id: 'd2', start: { lat: 'x' }, laneIds: ['way/1'] }]);
  assert.equal(n, 1);
  assert.ok(st.get('d1').savedAt);
});
