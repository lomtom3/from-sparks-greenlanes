import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driveLink, transferLink, readHash, packDrive, unpackDrive, encode } from '../src/js/lib/share.js';

const lane = (id, n = 30) => ({
  id, name: 'Long Lane', ref: 'BOAT 12',
  coords: Array.from({ length: n }, (_, i) => [-1.5 + i * 0.0003, 52.1 + i * 0.0002]),
  tags: { highway: 'track', designation: 'byway_open_to_all_traffic', surface: 'gravel', fixme: 'drop me', 'motor_vehicle:conditional': 'no @ (Oct-Apr)' },
});
const drive = { name: 'Sunday loop', start: { lat: 52.1, lon: -1.5, label: 'Home' }, budget: 120, laneIds: ['way/2', 'way/1'], lanes: [lane('way/1'), lane('way/2')] };

test('a drive survives a share link round trip', async () => {
  const link = await driveLink('https://x.github.io/app/#old', drive);
  assert.match(link, /^https:\/\/x\.github\.io\/app\/#drive=[A-Za-z0-9_-]+$/);
  const r = await readHash(link.slice(link.indexOf('#')));
  assert.equal(r.kind, 'drive');
  assert.equal(r.drive.name, 'Sunday loop');
  assert.deepEqual(r.drive.laneIds, ['way/2', 'way/1']);
  assert.equal(r.drive.start.label, 'Home');
  const c = r.drive.lanes[0].coords[5];
  assert.ok(Math.abs(c[0] - (-1.5 + 5 * 0.0003)) < 1e-5 && Math.abs(c[1] - (52.1 + 5 * 0.0002)) < 1e-5);
});

test('legal tags travel with the lane, junk tags do not', () => {
  const d = unpackDrive(packDrive(drive));
  assert.equal(d.lanes[0].tags.designation, 'byway_open_to_all_traffic');
  assert.equal(d.lanes[0].tags['motor_vehicle:conditional'], 'no @ (Oct-Apr)');
  assert.equal(d.lanes[0].tags.fixme, undefined);
});

test('a 6-lane drive makes a link short enough to text', async () => {
  const big = { ...drive, laneIds: [], lanes: Array.from({ length: 6 }, (_, i) => lane(`way/${i}`, 120)) };
  big.laneIds = big.lanes.map((l) => l.id);
  const link = await driveLink('https://lomtom3.github.io/from-sparks-greenlanes/', big);
  assert.ok(link.length < 8000, `link is ${link.length} chars`);
});

test('very long lanes are thinned but keep both ends', () => {
  const d = unpackDrive(packDrive({ ...drive, lanes: [lane('way/1', 2000)], laneIds: ['way/1'] }));
  assert.equal(d.lanes[0].coords.length, 400);
  assert.ok(Math.abs(d.lanes[0].coords[399][0] - (-1.5 + 1999 * 0.0003)) < 1e-5);
});

test('transfer carries saved lanes with notes, and drives', async () => {
  const link = await transferLink('https://a/b/', [{ lane: lane('way/9'), meta: { notes: 'Deep rut at the gate', tags: ['muddy'] } }], [drive]);
  const r = await readHash(link.slice(link.indexOf('#')));
  assert.equal(r.kind, 'transfer');
  assert.equal(r.saved[0].lane.id, 'way/9');
  assert.equal(r.saved[0].meta.notes, 'Deep rut at the gate');
  assert.equal(r.drives.length, 1);
});

test('broken, tampered or unrelated links are rejected safely', async () => {
  assert.equal(await readHash(''), null);
  assert.equal(await readHash('#section-2'), null);
  await assert.rejects(readHash('#drive=AAAA'));
  await assert.rejects(readHash(`#drive=${await encode({ s: [999, 0], l: [] })}`));
  await assert.rejects(readHash(`#drive=${await encode({ s: [52, -1], l: [['javascript:alert(1)', '', '', [0, 0, 1, 1], {}]] })}`));
});

test('lanes with bad ids are skipped in a transfer, good ones kept', async () => {
  const p = { s: [[['bad id', '', '', [0, 0, 1, 1], {}], {}], [['way/5', 'ok', '', [100000, 5200000, 10, 10], {}], {}]], d: [] };
  const r = await readHash(`#transfer=${await encode(p)}`);
  assert.equal(r.saved.length, 1);
  assert.equal(r.saved[0].lane.id, 'way/5');
});

test('council-only lane ids (row/…) survive a share', async () => {
  const d = { ...drive, laneIds: ['row/HP:12#3'], lanes: [lane('row/HP:12#3')] };
  const link = await driveLink('https://a/', d);
  const r = await readHash(link.slice(link.indexOf('#')));
  assert.equal(r.drive.lanes[0].id, 'row/HP:12#3');
});
