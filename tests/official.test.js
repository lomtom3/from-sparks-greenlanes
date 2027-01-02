import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDescription, parseDataDate, tileKeysForCoords, createOfficialIndex, matchOfficial, distToSegmentM, isStale } from '../src/js/lib/official.js';

test('parse rowmaps description', () => {
  const d = parseDescription('BO|HP:11667271|0.502|Abbotts Ann@806|-1.52492|51.19345|-1.51884|51.19930|433294,143910|433714,144563');
  assert.equal(d.type, 'BOAT');
  assert.equal(d.id, 'HP:11667271');
  assert.equal(d.parish, 'Abbotts Ann');
  assert.equal(parseDescription('Re|HP:1|0.3|Alton@348|...').type, 'RB');
  assert.equal(parseDescription('Br|x|1|y').type, 'BR');
  assert.equal(parseDescription('garbage').type, null);
});

test('parse data date from attribution', () => {
  assert.equal(parseDataDate('… The date of this data is 22nd August 2025.'), '2025-08-22');
  assert.equal(parseDataDate('no date here'), null);
});

test('stale when data date is more than 12 months old or unknown', () => {
  const now = new Date('2026-12-20');
  assert.equal(isStale('2026-01-05', now), false);
  assert.equal(isStale('2025-08-22', now), true);
  assert.equal(isStale(null, now), true);
});

test('tile keys are 0.5 degree squares covering the line', () => {
  assert.deepEqual(tileKeysForCoords([[-1.52, 51.19], [-1.51, 51.2]]), ['-2_51']);
  assert.deepEqual(tileKeysForCoords([[-0.6, 51.4], [-0.4, 51.6]]).sort(), ['-0.5_51.5', '-1_51', '-1_51.5', '-0.5_51'].sort());
});

test('point to segment distance', () => {
  // point 0.001 deg north of a west-east segment at lat 52 ≈ 111 m
  const d = distToSegmentM(52.001, -1.0, 52, -1.01, 52, -0.99);
  assert.ok(Math.abs(d - 111) < 3, `got ${d}`);
});

const boat = { kind: 'BOAT', id: 'HP:1', authority: 'HP', name: 'HP|001|13/1', parish: 'Abbotts Ann', dataDate: '2026-08-22', coords: [[-1.5, 51.2], [-1.49, 51.2], [-1.48, 51.2]] };
const rb = { kind: 'RB', id: 'HP:2', authority: 'HP', name: 'HP|001|502/1', parish: 'Abbotts Ann', dataDate: '2025-08-22', coords: [[-1.5, 51.3], [-1.48, 51.3]] };

test('OSM lane lying on an official BOAT matches BOAT', () => {
  const idx = createOfficialIndex([boat, rb]);
  const lane = { coords: [[-1.4995, 51.20005], [-1.495, 51.20008], [-1.4855, 51.19995]] };
  const m = matchOfficial(lane, idx);
  assert.equal(m.kind, 'BOAT');
  assert.equal(m.feature.id, 'HP:1');
});

test('OSM lane on an official restricted byway matches RB', () => {
  const idx = createOfficialIndex([boat, rb]);
  assert.equal(matchOfficial({ coords: [[-1.499, 51.3], [-1.485, 51.3001]] }, idx).kind, 'RB');
});

test('lane 200 m away matches nothing', () => {
  const idx = createOfficialIndex([boat]);
  assert.equal(matchOfficial({ coords: [[-1.499, 51.2018], [-1.485, 51.2018]] }, idx).kind, null);
});

test('lane only touching a BOAT at one end does not match', () => {
  const idx = createOfficialIndex([boat]);
  const lane = { coords: [[-1.48, 51.2], [-1.47, 51.21], [-1.46, 51.22], [-1.45, 51.23]] };
  assert.equal(matchOfficial(lane, idx).kind, null);
});

import { officialOnlyLanes } from '../src/js/lib/official.js';
import { toLanes } from '../src/js/lib/overpass.js';

test('council BOATs missing from OpenStreetMap become their own green lanes; matched ones are not duplicated', () => {
  const idx = createOfficialIndex([boat, { ...boat, id: 'HP:9', coords: [[-1.3, 51.1], [-1.29, 51.1]] }]);
  const osm = { elements: [{ type: 'way', id: 1, tags: { highway: 'track' }, geometry: [{ lat: 51.20005, lon: -1.4995 }, { lat: 51.20008, lon: -1.495 }, { lat: 51.19995, lon: -1.4855 }] }] };
  const lanes = toLanes(osm, { vehicleWidth: 2 }, { officialIndex: idx, date: new Date('2026-12-20') });
  assert.equal(lanes[0].legal.status, 'green');
  assert.equal(lanes[0].official.id, 'HP:1');
  const extra = officialOnlyLanes(idx, lanes, { s: 51, w: -1.6, n: 51.3, e: -1.2 });
  assert.deepEqual(extra.map((l) => l.id), ['row/HP:9']);
  assert.equal(extra[0].tags.designation, 'byway_open_to_all_traffic');
});

test('data date also read from "the date of this copy is …" (Wiltshire wording)', () => {
  assert.equal(parseDataDate('Although the Council regularly updates their copy of this data, the date of this copy is 13th July 2026.'), '2026-07-13');
});

test('council-only lanes get a readable name from the route code', () => {
  const idx = createOfficialIndex([{ ...boat, id: 'WT:5', name: 'WT|PRES|12', parish: '1095', coords: [[-1.3, 51.1], [-1.29, 51.1]] }]);
  const [l] = officialOnlyLanes(idx, [], { s: 51, w: -1.6, n: 51.3, e: -1.2 });
  assert.equal(l.name, 'BOAT PRES 12');
  const idx2 = createOfficialIndex([{ ...boat, id: 'HP:5', name: 'HP|001|13/1', parish: 'Abbotts Ann', coords: [[-1.3, 51.1], [-1.29, 51.1]] }]);
  assert.equal(officialOnlyLanes(idx2, [], { s: 51, w: -1.6, n: 51.3, e: -1.2 })[0].name, 'Abbotts Ann BOAT 13/1');
});

test('a lane only partly on a council BOAT is amber; a fifth on a restricted byway makes it red', () => {
  const idx = createOfficialIndex([boat, { ...rb, coords: [[-1.47, 51.2], [-1.45, 51.2]] }]);
  const mostly = { coords: [[-1.4995, 51.2], [-1.495, 51.2], [-1.49, 51.2], [-1.485, 51.2], [-1.4805, 51.2], [-1.468, 51.2], [-1.46, 51.2], [-1.455, 51.2]] };
  const m = matchOfficial(mostly, idx);
  assert.equal(m.kind, 'RB');
  const idx2 = createOfficialIndex([boat]);
  const part = { coords: [[-1.4995, 51.2], [-1.495, 51.2], [-1.49, 51.2], [-1.485, 51.2], [-1.4805, 51.2], [-1.46, 51.21], [-1.45, 51.22]] };
  const m2 = matchOfficial(part, idx2);
  assert.equal(m2.kind, 'BOAT');
  assert.equal(m2.partial, true);
});
