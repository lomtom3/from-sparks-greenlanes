import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, validatePost, renderBody, summary, indexEntry, sortIndex } from '../src/js/lib/journal.js';

const good = { v: 1, slug: '2026-12-30-sunday-loop', title: 'Sunday loop', date: '2026-12-30', body: 'First para.\n\nSecond', photos: [{ src: 'data:image/jpeg;base64,AAAA', caption: 'Ford' }], route: 'abc_-1' };

test('slug from title and date', () => {
  assert.equal(slugify('Sunday Loop – Salisbury Plain!', '2026-12-30'), '2026-12-30-sunday-loop-salisbury-plain');
  assert.equal(slugify('', '2026-01-01'), '2026-01-01-drive');
});

test('valid post is kept, bad ones rejected', () => {
  assert.equal(validatePost(good).title, 'Sunday loop');
  assert.equal(validatePost({ ...good, date: 'yesterday' }), null);
  assert.equal(validatePost({ ...good, slug: '../etc' }), null);
  assert.equal(validatePost({ ...good, v: 2 }), null);
});

test('only small inline JPEG photos are allowed', () => {
  const p = validatePost({ ...good, photos: [{ src: 'https://evil.example/x.jpg' }, { src: 'data:image/svg+xml;base64,AA' }, good.photos[0]] });
  assert.equal(p.photos.length, 1);
});

test('route must be a packed share code', () => {
  assert.equal(validatePost({ ...good, route: 'javascript:alert(1)' }).route, '');
});

test('body formatting is escaped and safe', () => {
  const h = renderBody('## Day one\n\nHello **world** <script>x</script>\nline 2\n\nSee https://glass-uk.org/about.');
  assert.match(h, /<h2>Day one<\/h2>/);
  assert.match(h, /<strong>world<\/strong>/);
  assert.match(h, /&lt;script&gt;/);
  assert.doesNotMatch(h, /<script>/);
  assert.match(h, /<a href="https:\/\/glass-uk\.org\/about" target="_blank" rel="noopener nofollow">/);
  assert.match(h, /line 2/);
});

test('summary and index', () => {
  assert.equal(summary('## Heading\n\nText'), 'Heading');
  assert.ok(summary('x'.repeat(300)).length <= 180);
  const e = indexEntry(validatePost(good));
  assert.equal(e.summary, 'First para.');
  assert.deepEqual(sortIndex([{ date: '2026-01-01', title: 'a' }, { date: '2026-12-01', title: 'b' }]).map((x) => x.title), ['b', 'a']);
});
