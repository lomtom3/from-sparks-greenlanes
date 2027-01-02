import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyWay } from '../src/js/lib/legal.js';

const s = { vehicleWidth: 2.0 };

test('OSM BOAT is amber, never green without council data', () => {
  const r = classifyWay({ highway: 'track', designation: 'byway_open_to_all_traffic' }, s);
  assert.equal(r.status, 'amber');
  assert.match(r.label, /BOAT/);
});

test('council-confirmed BOAT is green', () => {
  const r = classifyWay({ highway: 'track', designation: 'byway_open_to_all_traffic' }, s, { official: 'BOAT' });
  assert.equal(r.status, 'green');
});

test('restricted byway is red', () => {
  assert.equal(classifyWay({ highway: 'track', designation: 'restricted_byway' }, s).status, 'red');
});

test('bridleway and footpath are red', () => {
  assert.equal(classifyWay({ highway: 'bridleway' }, s).status, 'red');
  assert.equal(classifyWay({ highway: 'footway', designation: 'public_footpath' }, s).status, 'red');
});

test('UCR is amber with UCR label', () => {
  const r = classifyWay({ highway: 'unclassified', designation: 'unclassified_county_road', surface: 'gravel' }, s);
  assert.equal(r.status, 'amber');
  assert.match(r.label, /UCR/);
});

test('motor_vehicle=no makes it red even on a BOAT', () => {
  assert.equal(classifyWay({ designation: 'byway_open_to_all_traffic', motor_vehicle: 'no' }, s).status, 'red');
});

test('width under vehicle width is red with a width reason', () => {
  const r = classifyWay({ designation: 'byway_open_to_all_traffic', width: '1.5' }, s);
  assert.equal(r.status, 'red');
  assert.ok(r.reasons.some((x) => /width/i.test(x)));
});

test('plain unrecorded track is red (NERC 2006)', () => {
  const r = classifyWay({ highway: 'track' }, s);
  assert.equal(r.status, 'red');
  assert.ok(r.reasons.some((x) => /NERC/.test(x)));
});

test('unrecorded track tagged motor_vehicle=yes is amber, not green', () => {
  assert.equal(classifyWay({ highway: 'track', motor_vehicle: 'yes' }, s).status, 'amber');
});

test('active TRO for 4x4 on the date makes it red', () => {
  const tro = { applies_to: 'all motor vehicles', type: 'permanent', name: 'X' };
  const r = classifyWay({ designation: 'byway_open_to_all_traffic' }, s, { official: 'BOAT', tros: [tro] });
  assert.equal(r.status, 'red');
});

import { troActive } from '../src/js/lib/legal.js';

test('seasonal TRO 1 Oct–30 Apr is active in January and inactive in July', () => {
  const tro = { type: 'seasonal', season: '1 Oct–30 Apr', applies_to: 'all motor vehicles' };
  assert.equal(troActive(tro, new Date('2027-01-15')), true);
  assert.equal(troActive(tro, new Date('2027-07-15')), false);
});

test('seasonal TRO with unreadable season is treated as active (safe side)', () => {
  assert.equal(troActive({ type: 'seasonal', season: 'winter months' }, new Date('2027-07-15')), true);
});

test('TRO that only applies to motorcycles does not close it to a 4x4', () => {
  const tro = { type: 'permanent', applies_to: 'motorcycles' };
  const r = classifyWay({ designation: 'byway_open_to_all_traffic' }, { vehicleWidth: 2 }, { official: 'BOAT', tros: [tro] });
  assert.equal(r.status, 'green');
});

test('unsurfaced highway=unclassified with no designation is amber (likely UCR), not red', () => {
  const r = classifyWay({ highway: 'unclassified', surface: 'gravel' }, { vehicleWidth: 2 });
  assert.equal(r.status, 'amber');
  assert.match(r.label, /road/i);
});

// --- review fixes ---
const ctxGreen = { official: 'BOAT' };
test('most specific access tag wins: motorcar=no beats motor_vehicle=yes', () => {
  assert.equal(classifyWay({ motor_vehicle: 'yes', motorcar: 'no' }, s, ctxGreen).status, 'red');
});
test('semicolon access values take the most restrictive', () => {
  assert.equal(classifyWay({ motor_vehicle: 'no;destination' }, s, ctxGreen).status, 'red');
});
test('any :conditional access restriction means amber at best', () => {
  const r = classifyWay({ 'motor_vehicle:conditional': 'no @ (Oct-Apr)' }, s, ctxGreen);
  assert.equal(r.status, 'amber');
});
test('smaller of width and maxwidth is used', () => {
  assert.equal(classifyWay({ width: '4', maxwidth: '1.8' }, s, ctxGreen).status, 'red');
});
test('comma decimal width parses', () => {
  assert.equal(classifyWay({ width: '1,9' }, s, ctxGreen).status, 'red');
});
test('unreadable width is amber, never green', () => {
  assert.equal(classifyWay({ width: 'narrow' }, s, ctxGreen).status, 'amber');
});
test('TRO ending today still applies today (inclusive)', () => {
  const today = new Date();
  const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  assert.equal(troActive({ type: 'temporary', to_date: ymd }, today), true);
});

// --- council data ---
test('council restricted byway is red even if OpenStreetMap says BOAT', () => {
  const r = classifyWay({ designation: 'byway_open_to_all_traffic' }, s, { official: 'RB' });
  assert.equal(r.status, 'red');
  assert.match(r.reasons.join(' '), /council/i);
});
test('council BOAT with old data is amber', () => {
  const r = classifyWay({}, s, { official: 'BOAT', officialStale: true, officialDate: '2022-01-01' });
  assert.equal(r.status, 'amber');
  assert.match(r.reasons.join(' '), /2022-01-01/);
});

// --- vehicle size ---
const big = { vehicleWidth: 2.0, vehicleHeight: 1.9, vehicleLength: 4.9, vehicleWeight: 2.4 };
test('height limit under your vehicle height is red', () => {
  const r = classifyWay({ designation: 'byway_open_to_all_traffic', maxheight: '1.8' }, big, { official: 'BOAT' });
  assert.equal(r.status, 'red');
  assert.match(r.reasons.join(' '), /height/i);
});
test('weight limit under your vehicle weight is red (e.g. weak bridge)', () => {
  assert.equal(classifyWay({ designation: 'byway_open_to_all_traffic', maxweight: '2' }, big, { official: 'BOAT' }).status, 'red');
});
test('length limit under your vehicle length is red', () => {
  assert.equal(classifyWay({ designation: 'byway_open_to_all_traffic', maxlength: '4.5' }, big, { official: 'BOAT' }).status, 'red');
});
test('limits above your vehicle size keep it green; unreadable ones make it amber', () => {
  assert.equal(classifyWay({ maxheight: '3', maxweight: '7.5' }, big, { official: 'BOAT' }).status, 'green');
  assert.equal(classifyWay({ maxheight: 'default' }, big, { official: 'BOAT' }).status, 'amber');
});

test('unusual access values, disagreeing tags and seasonal tags never give green', () => {
  const ctx = { official: 'BOAT', officialDate: '2026-10-01' };
  assert.equal(classifyWay({ motor_vehicle: 'customers' }, { vehicleWidth: 2 }, ctx).status, 'amber');
  assert.equal(classifyWay({ motorcar: 'yes', motor_vehicle: 'no' }, { vehicleWidth: 2 }, ctx).status, 'amber');
  assert.equal(classifyWay({ seasonal: 'winter' }, { vehicleWidth: 2 }, ctx).status, 'amber');
  assert.equal(classifyWay({}, { vehicleWidth: 2 }, { official: 'UCR' }).status, 'amber');
  assert.equal(classifyWay({}, { vehicleWidth: 2 }, { ...ctx, officialPartial: true }).status, 'amber');
});
