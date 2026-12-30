import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeKeysForTro, pinTros } from '../data-pipeline/pin-tros.mjs';

test('Northamptonshire codes become council route names', () => {
  const keys = routeKeysForTro({ authority: 'North Northamptonshire Council', ref: 'NM32, NM40' });
  assert.deepEqual(keys, [{ auth: ['N2', 'N3'], parishCode: 'NM', path: '032' }, { auth: ['N2', 'N3'], parishCode: 'NM', path: '040' }]);
});

test('Derbyshire "Parish BOAT 34" becomes parish + path number', () => {
  const keys = routeKeysForTro({ authority: 'Derbyshire County Council', ref: 'Hartington Town Quarter BOAT 34' });
  assert.deepEqual(keys, [{ auth: ['DY'], parish: 'hartington town quarter', pathNo: '34' }]);
  assert.equal(routeKeysForTro({ authority: 'Derbyshire County Council', ref: 'Hayfield Public Bridleway 72 / Edale Public Bridleway 19' }).length, 2);
});

test('TROs with grid refs, unknown authorities or nothing usable get no keys', () => {
  assert.deepEqual(routeKeysForTro({ authority: 'Surrey County Council', ref: 'BOAT 12' }), []);
  assert.deepEqual(routeKeysForTro({ authority: 'West Northamptonshire Council', ref: 'Banbury Lane' }), []);
});

const feats = [
  { kind: 'BOAT', id: 'N2:1', authority: 'N2', name: 'N2|NM|032', coords: [[-0.43, 52.56], [-0.42, 52.565], [-0.40, 52.57]] },
  { kind: 'BOAT', id: 'N2:2', authority: 'N2', name: 'N2|NM|040', coords: [[-0.45, 52.55], [-0.44, 52.55]] },
  { kind: 'BOAT', id: 'DY:1', authority: 'DY', name: 'DY|Hartington Town Quarter-WD48|34/3', coords: [[-1.8, 53.1], [-1.79, 53.1]] },
  { kind: 'BOAT', id: 'DY:2', authority: 'DY', name: 'DY|Hartington Town Quarter-WD48|34/4', coords: [[-1.79, 53.1], [-1.78, 53.1]] },
];

test('pinTros adds route points from every matching council segment and says where they came from', () => {
  const [a, b, c] = pinTros([
    { name: 'Nassington byway NM32, NM40', authority: 'North Northamptonshire Council', ref: 'NM32, NM40' },
    { name: 'Beresford Dale', authority: 'Derbyshire County Council', ref: 'Hartington Town Quarter BOAT 34' },
    { name: 'Has grid ref', authority: 'North Northamptonshire Council', ref: 'NM32', grid_ref: 'TL 1 2' },
  ], feats);
  assert.ok(a.route_points.length >= 4);
  assert.deepEqual(a.pinned_from.sort(), ['N2|NM|032', 'N2|NM|040']);
  assert.equal(b.pinned_from.length, 2);
  assert.equal(c.route_points, undefined); // grid refs already locate it
});

test('route points are spaced so a long route is covered within 300 m', () => {
  const long = [{ kind: 'BOAT', id: 'N2:9', authority: 'N2', name: 'N2|AA|001', coords: [[-1, 52], [-0.95, 52]] }]; // ~3.4 km
  const [t] = pinTros([{ authority: 'North Northamptonshire Council', ref: 'AA1' }], long);
  assert.ok(t.route_points.length >= 12, `got ${t.route_points.length}`);
});

test('Nottinghamshire "Hayton By15" matches NT|Hayton|BOAT15', () => {
  const [t] = pinTros([{ authority: 'Nottinghamshire County Council', ref: 'Hayton By15; Laneham By18' }],
    [{ kind: 'BOAT', id: 'NT:1', authority: 'NT', name: 'NT|Hayton|BOAT15', coords: [[-0.9, 53.3], [-0.89, 53.3]] }]);
  assert.deepEqual(t.pinned_from, ['NT|Hayton|BOAT15']);
});
