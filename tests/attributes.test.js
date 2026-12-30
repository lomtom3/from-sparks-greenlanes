import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boringScore, paintRisk, laneLengthKm } from '../src/js/lib/attributes.js';

const s = { vehicleWidth: 2.0 };

test('asphalt or grade1 lanes are boring', () => {
  assert.equal(boringScore({ surface: 'asphalt' }).boring, true);
  assert.equal(boringScore({ tracktype: 'grade1' }).boring, true);
  assert.ok(boringScore({ surface: 'asphalt' }).reasons.length > 0);
});

test('mud and rough grades are not boring', () => {
  assert.equal(boringScore({ surface: 'mud' }).boring, false);
  assert.equal(boringScore({ tracktype: 'grade4', surface: 'ground' }).boring, false);
});

test('paint risk from width', () => {
  assert.equal(paintRisk({ width: '2.3' }, s), 'likely');
  assert.equal(paintRisk({ width: '2.8' }, s), 'possible');
  assert.equal(paintRisk({ width: '4' }, s), 'low');
  assert.equal(paintRisk({}, s), 'unknown');
});

test('overgrown hints raise paint risk', () => {
  assert.equal(paintRisk({ overgrown: 'yes' }, s), 'likely');
  assert.equal(paintRisk({ note: 'Hedges either side, very scratchy' }, s), 'possible');
});

test('lane length of a 1 degree latitude step is about 111 km', () => {
  const km = laneLengthKm([[-1, 52], [-1, 53]]);
  assert.ok(Math.abs(km - 111.2) < 0.5, `got ${km}`);
});

import { difficulty } from '../src/js/lib/attributes.js';
test('difficulty estimate from map tags', () => {
  assert.equal(difficulty({ tracktype: 'grade1' }).level, 'Easy');
  assert.equal(difficulty({ surface: 'gravel', tracktype: 'grade2' }).level, 'Easy');
  assert.equal(difficulty({ tracktype: 'grade3' }).level, 'Moderate');
  assert.equal(difficulty({ tracktype: 'grade4', surface: 'mud' }).level, 'Hard');
  assert.equal(difficulty({ tracktype: 'grade5', smoothness: 'very_horrible' }).level, 'Severe');
  assert.equal(difficulty({}).level, 'Unknown');
  assert.equal(difficulty({ '4wd_only': 'yes' }).level, 'Hard');
});
