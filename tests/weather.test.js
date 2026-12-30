import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellKey, forecastUrl, parseForecast, laneConditions, weatherMatches, createWeatherStore, parseFloods } from '../src/js/lib/weather.js';

const lane = (tags = {}, extra = {}) => ({ coords: [[-1.5, 52.1], [-1.49, 52.11]], tags, ...extra });
// 3 past days + 7 forecast days
const wx = (rain, snow, tmax) => ({ dates: Array.from({ length: 10 }, (_, i) => `2026-12-${String(28 + i).padStart(2, '0')}`), rain, snow, tmax });
const zeros = () => Array(10).fill(0);

test('cells are 0.1° squares', () => {
  assert.equal(cellKey(52.149, -1.46), '52.1,-1.5');
  assert.equal(cellKey(51.96, -0.04), '52.0,0.0');
});

test('forecast url asks for several places at once with 3 past days', () => {
  const u = forecastUrl(['52.1,-1.5', '52.2,-1.4']);
  assert.match(u, /latitude=52\.1,52\.2&longitude=-1\.5,-1\.4/);
  assert.match(u, /past_days=3/);
  assert.match(u, /snowfall_sum/);
});

test('parses single and multi-place responses', () => {
  const one = { daily: { time: ['a'], precipitation_sum: [1], snowfall_sum: [0], temperature_2m_max: [5] } };
  assert.equal(parseForecast(['k'], one).get('k').rain[0], 1);
  assert.equal(parseForecast(['a', 'b'], [one, one]).size, 2);
  assert.equal(parseForecast(['a'], { error: true }).size, 0);
});

test('snow day: snowfall and cold', () => {
  const s = zeros(); s[4] = 3; const t = Array(10).fill(1);
  const c = laneConditions(lane(), wx(zeros(), s, t), 1);
  assert.equal(c.snow, true); assert.equal(c.kind, 'snow');
});

test('snowfall on a warm day does not count as snow', () => {
  const s = zeros(); s[3] = 2;
  const c = laneConditions(lane(), wx(zeros(), s, Array(10).fill(9)), 0);
  assert.equal(c.snow, false);
});

test('wet soft lane carries a damage warning, wet stone lane does not', () => {
  const r = zeros(); r[1] = 10; r[2] = 8; r[3] = 4;
  const soft = laneConditions(lane({ surface: 'grass' }), wx(r, zeros(), Array(10).fill(8)), 0);
  const hard = laneConditions(lane({ surface: 'gravel' }), wx(r, zeros(), Array(10).fill(8)), 0);
  assert.equal(soft.kind, 'wet'); assert.equal(soft.damageRisk, true);
  assert.ok(soft.notes.some((x) => /damaging the lane/.test(x)));
  assert.equal(hard.damageRisk, false);
});

test('dry spell', () => {
  assert.equal(laneConditions(lane(), wx(zeros(), zeros(), Array(10).fill(8)), 2).kind, 'dry');
});

test('ford: flood warning nearby means do not attempt', () => {
  const c = laneConditions(lane({}, { ford: true }), wx(zeros(), zeros(), Array(10).fill(8)), 0, [{ severityLevel: 2 }]);
  assert.equal(c.ford, 'danger');
  assert.ok(c.notes.some((x) => /DO NOT attempt/.test(x)));
  const alert = laneConditions(lane({}, { ford: true }), wx(zeros(), zeros(), Array(10).fill(8)), 0, [{ severityLevel: 3 }]);
  assert.equal(alert.ford, 'caution');
});

test('ford with heavy rain but no flood data is flagged as possibly high', () => {
  const r = zeros(); r[3] = 30;
  assert.equal(laneConditions(lane({}, { ford: true }), wx(r, zeros(), Array(10).fill(8)), 0).ford, 'caution');
});

test('filter hides lanes without data unless "any"', () => {
  assert.equal(weatherMatches(null, 'any'), true);
  assert.equal(weatherMatches(null, 'snow'), false);
  assert.equal(weatherMatches({ snow: true, kind: 'snow' }, 'snow'), true);
  assert.equal(weatherMatches({ snow: false, kind: 'dry' }, 'wet'), false);
});

test('store caches for an hour and reports failure without throwing', async () => {
  let calls = 0, t = 0;
  const day = { daily: { time: Array(10).fill('d'), precipitation_sum: zeros(), snowfall_sum: zeros(), temperature_2m_max: zeros() } };
  const store = createWeatherStore(async () => { calls++; return { ok: true, json: async () => day }; }, () => t);
  await store.load(['52.1,-1.5']); await store.load(['52.1,-1.5']);
  assert.equal(calls, 1);
  t = 3601e3; await store.load(['52.1,-1.5']);
  assert.equal(calls, 2);
  const bad = createWeatherStore(async () => { throw new Error('offline'); });
  await bad.load(['1,1']);
  assert.equal(bad.failed, true);
});

test('flood parsing keeps severity', () => {
  assert.deepEqual(parseFloods({ items: [{ severityLevel: 2, severity: 'Flood warning', eaAreaName: 'Thames' }] })[0].severityLevel, 2);
  assert.deepEqual(parseFloods({}), []);
});
