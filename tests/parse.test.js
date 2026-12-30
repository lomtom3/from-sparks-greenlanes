import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInput, osGridToLatLon } from '../src/js/lib/parse.js';

const near = (a, b, tol = 0.01) => Math.abs(a - b) < tol;

test('decimal coordinates', () => {
  const r = parseInput('52.123, -1.456');
  assert.equal(r.kind, 'coords');
  assert.deepEqual(r.points[0], { lat: 52.123, lon: -1.456 });
});

test('OS grid ref with spaces, and lowercase without', () => {
  const a = parseInput('SK 12345 67890');
  assert.equal(a.kind, 'gridref');
  assert.ok(near(a.points[0].lat, 53.21, 0.05), `lat ${a.points[0].lat}`);
  const b = parseInput('sk123678');
  assert.equal(b.kind, 'gridref');
  assert.ok(near(b.points[0].lat, a.points[0].lat, 0.01));
});

test('known grid ref converts accurately (Big Ben TQ 30247 79610 ≈ 51.5007, -0.1246)', () => {
  const p = osGridToLatLon('TQ 30247 79610');
  assert.ok(near(p.lat, 51.5007, 0.001), `lat ${p.lat}`);
  assert.ok(near(p.lon, -0.1246, 0.001), `lon ${p.lon}`);
});

test('Google Maps @ link and ?q= link', () => {
  const a = parseInput('https://www.google.com/maps/@52.1001,-1.4002,15z');
  assert.equal(a.kind, 'gmaps');
  assert.deepEqual(a.points[0], { lat: 52.1001, lon: -1.4002 });
  const b = parseInput('https://maps.google.com/?q=52.2,-1.3');
  assert.equal(b.kind, 'gmaps');
  assert.deepEqual(b.points[0], { lat: 52.2, lon: -1.3 });
});

test('GPX track points', () => {
  const gpx = `<?xml version="1.0"?><gpx><trk><trkseg>
    <trkpt lat="52.1" lon="-1.1"></trkpt><trkpt lat="52.2" lon="-1.2"/><trkpt lat='52.3' lon='-1.3'></trkpt>
  </trkseg></trk></gpx>`;
  const r = parseInput(gpx);
  assert.equal(r.kind, 'gpx');
  assert.equal(r.points.length, 3);
  assert.deepEqual(r.points[2], { lat: 52.3, lon: -1.3 });
});

test('KML coordinates are lon,lat order', () => {
  const kml = '<kml><Placemark><LineString><coordinates>-1.1,52.1,0 -1.2,52.2,0</coordinates></LineString></Placemark></kml>';
  const r = parseInput(kml);
  assert.equal(r.kind, 'kml');
  assert.deepEqual(r.points[1], { lat: 52.2, lon: -1.2 });
});

test('free text becomes a place search and never throws', () => {
  const r = parseInput('the byway past Ditchling up to the Beacon');
  assert.equal(r.kind, 'text');
  assert.equal(r.points.length, 0);
  assert.ok(r.query.includes('Ditchling'));
  assert.doesNotThrow(() => parseInput(''));
  assert.doesNotThrow(() => parseInput('<gpx>broken'));
});

test('out-of-range numbers are not treated as coordinates', () => {
  assert.equal(parseInput('152.1, 200.5').kind, 'text');
});

// --- review fixes ---
test('lon,lat order inside GB is swapped', () => {
  const r = parseInput('-1.45, 52.12');
  assert.equal(r.kind, 'coords');
  assert.deepEqual(r.points[0], { lat: 52.12, lon: -1.45 });
});
test('points far outside GB are not treated as coordinates', () => {
  assert.equal(parseInput('10.5, 20.5').kind, 'text');
});
test('words that look like grid letters are not grid refs ("a lane of 12 34")', () => {
  assert.equal(parseInput('a lane of 12 34').kind, 'text');
});
