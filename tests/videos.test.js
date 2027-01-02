import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanVideo, mergeVideos, videosForLane, cleanTop10 } from '../src/js/lib/videos.js';

const v = (o = {}) => ({ url: 'https://www.youtube.com/watch?v=abcdefghijk', youtubeId: 'abcdefghijk', title: 'Strata Florida', channel: 'Someone', lat: 52.27, lon: -3.75, lane: 'Strata Florida', area: 'Ceredigion', summary: 'Wet run', found: '2026-12-31', ...o });

test('cleans a good item, rejects bad urls and places outside Britain', () => {
  assert.equal(cleanVideo(v()).key, 'yt:abcdefghijk');
  assert.equal(cleanVideo(v({ url: 'javascript:alert(1)' })), null);
  assert.equal(cleanVideo(v({ lat: 48.8, lon: 2.3 })), null);
  assert.equal(cleanVideo(v({ youtubeId: 'bad' })).youtubeId, '');
});

test('merging removes duplicates, newest find wins', () => {
  const m = mergeVideos([{ items: [v({ summary: 'old', found: '2026-12-30' })] }, { items: [v({ summary: 'new', found: '2026-12-31' })] }, { items: 'junk' }]);
  assert.equal(m.length, 1);
  assert.equal(m[0].summary, 'new');
});

test('videos match lanes by location', () => {
  const lane = { coords: [[-3.76, 52.27], [-3.74, 52.27]] };
  const all = mergeVideos([{ items: [v(), v({ youtubeId: 'zzzzzzzzzzz', url: 'https://youtu.be/zzzzzzzzzzz', lat: 52.4, lon: -3.75 })] }]);
  assert.equal(videosForLane(lane, all).length, 1);
});

test('top 10 is cleaned and capped', () => {
  const t = cleanTop10({ updated: '2026-12-31', lanes: Array.from({ length: 12 }, (_, i) => ({ name: `Lane ${i}`, lat: 52, lon: -2, sources: ['https://a.example/x', 'ftp://bad'] })) });
  assert.equal(t.lanes.length, 10);
  assert.equal(t.lanes[0].rank, 1);
  assert.deepEqual(t.lanes[0].sources, ['https://a.example/x']);
  assert.equal(cleanTop10({ lanes: [] }), null);
});

import { inEnglandOrWales } from '../src/js/lib/videos.js';
test('Top 10 only accepts England and Wales locations', () => {
  assert.equal(inEnglandOrWales(52.28, -3.75), true); // Strata Florida
  assert.equal(inEnglandOrWales(54.48, -2.81), true); // Gatescarth
  assert.equal(inEnglandOrWales(56.8, -5.0), false); // Highlands
  assert.equal(inEnglandOrWales(55.5, -3.0), false); // Borders
});
