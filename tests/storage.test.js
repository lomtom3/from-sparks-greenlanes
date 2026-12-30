import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, KEY } from '../src/js/lib/storage.js';

function memory(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
}

const lane = { id: 'way/1', name: 'Ridge Lane', ref: 'BOAT 12', coords: [[-1, 52], [-1.1, 52.1]], legal: { status: 'amber', label: 'x' } };

test('save, get, list, update, remove', () => {
  const st = createStore(memory());
  st.save(lane, { notes: 'muddy', source: 'YouTube', videoUrl: 'https://youtu.be/x', rating: 4, tags: ['muddy'], checkedOn: '2026-12-20' });
  assert.equal(st.list().length, 1);
  assert.equal(st.get('way/1').meta.rating, 4);
  assert.equal(st.get('way/1').lane.name, 'Ridge Lane');
  assert.ok(st.get('way/1').savedAt);
  st.update('way/1', { notes: 'very muddy' });
  assert.equal(st.get('way/1').meta.notes, 'very muddy');
  assert.equal(st.get('way/1').meta.rating, 4);
  st.remove('way/1');
  assert.equal(st.list().length, 0);
});

test('saved data survives a new store on the same storage', () => {
  const mem = memory();
  createStore(mem).save(lane, { notes: 'a' });
  assert.equal(createStore(mem).list().length, 1);
});

test('export then import round-trips', () => {
  const a = createStore(memory());
  a.save(lane, { notes: 'a' });
  const json = a.exportJson();
  const b = createStore(memory());
  const r = b.importJson(json);
  assert.equal(r.imported, 1);
  assert.equal(b.get('way/1').meta.notes, 'a');
});

test('import of rubbish is rejected without losing existing lanes', () => {
  const st = createStore(memory());
  st.save(lane, {});
  const r = st.importJson('not json');
  assert.equal(r.imported, 0);
  assert.ok(r.error);
  assert.equal(st.list().length, 1);
});

test('corrupt stored data starts empty and keeps a copy', () => {
  const mem = memory({ [KEY]: '{broken' });
  const st = createStore(mem);
  assert.equal(st.list().length, 0);
  assert.ok(mem.keys().some((k) => k.startsWith('greenlanes:corrupt:')));
});

// --- review fixes ---
test('unexpected stored shapes are backed up, not silently overwritten', () => {
  for (const raw of ['{"version":0,"lanes":[1]}', '[]', '{"items":null}']) {
    const mem = memory({ [KEY]: raw });
    const st = createStore(mem);
    assert.equal(st.list().length, 0);
    assert.ok(mem.keys().some((k) => k.startsWith('greenlanes:corrupt:')), raw);
  }
});

test('import rebuilds missing meta and drops stored legal status', () => {
  const st = createStore(memory());
  const file = JSON.stringify({ items: { 'way/1': { lane: { id: 'way/1', coords: [[-1, 52], [-1, 52.1]], legal: { status: '"><img src=x onerror=alert(1)>' } } } } });
  assert.equal(st.importJson(file).imported, 1);
  const item = st.get('way/1');
  assert.equal(item.meta.rating, 0);
  assert.deepEqual(item.meta.tags, []);
  assert.equal(item.lane.legal, undefined);
});

test('import skips items whose id does not match the lane', () => {
  const st = createStore(memory());
  const file = JSON.stringify({ items: { a: { lane: { coords: [[-1, 52], [-1, 52.1]] } } } });
  assert.equal(st.importJson(file).imported, 0);
});

test('save reports failure when storage is full', () => {
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem() {} };
  const st = createStore(full);
  const r = st.save(lane, {});
  assert.equal(r.ok, false);
});

test('council-only lanes (row/…) can be saved and survive a reload', () => {
  const mem = memory();
  createStore(mem).save({ id: 'row/HP:9', name: 'x', coords: [[-1.3, 51.1], [-1.29, 51.1]] }, {});
  assert.equal(createStore(mem).list().length, 1);
});
