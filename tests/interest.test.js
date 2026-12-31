import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capability, interestScore } from '../src/js/lib/attributes.js';

test('capability is estimated from difficulty', () => {
  assert.equal(capability({ tracktype: 'grade1' }).code, 'standard');
  assert.equal(capability({ tracktype: 'grade3' }).code, 'at');
  assert.equal(capability({ surface: 'mud' }).code, 'lift');
  assert.equal(capability({ smoothness: 'impassable' }).code, 'winch');
  assert.equal(capability({}).code, 'unknown');
  assert.equal(capability({ tracktype: 'grade3' }).estimated, true);
});

test('your own report of the vehicle needed wins over the estimate', () => {
  const c = capability({ tracktype: 'grade1' }, { capability: 'winch' });
  assert.equal(c.code, 'winch'); assert.equal(c.estimated, false);
  assert.equal(capability({ tracktype: 'grade1' }, { capability: 'nonsense' }).code, 'standard');
});

const coords = (km) => [[-1.5, 52], [-1.5 + km / 68.6, 52]];
test('long unsurfaced lane with a ford beats a short tarmac one', () => {
  const good = interestScore({ coords: coords(4), tags: { tracktype: 'grade4', ford: 'yes' } });
  const dull = interestScore({ coords: coords(4), tags: { surface: 'asphalt' } });
  assert.ok(good.score >= 70, String(good.score));
  assert.ok(dull.score < 15, String(dull.score));
  assert.ok(good.why.includes('ford'));
  assert.ok(dull.why.includes('mostly a road'));
});

test('score stays within 0–100 and your rating adds to it', () => {
  const a = interestScore({ coords: coords(10), tags: { tracktype: 'grade4', ford: 'yes', surface: 'mud' } }, 5);
  assert.equal(a.score, 100);
  const b = interestScore({ coords: coords(1), tags: {} });
  const c = interestScore({ coords: coords(1), tags: {} }, 3);
  assert.ok(c.score > b.score);
});

import { laneTitle } from '../src/js/lib/util.js';
test('council route codes become readable names', () => {
  assert.equal(laneTitle({ name: '', ref: 'N2|PD|007' }), 'Byway PD 007');
  assert.equal(laneTitle({ name: 'Mill Lane', ref: 'X|Y' }), 'Mill Lane');
  assert.equal(laneTitle({}), 'Unnamed lane');
  assert.equal(laneTitle({ name: 'N2|PD|007' }), 'Byway PD 007');
});
