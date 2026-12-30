// Rebuilds web/posts/index.json from the post files in web/posts/ (run before pushing a new post).
// Usage: node data-pipeline/build-journal.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePost, indexEntry, sortIndex } from '../src/js/lib/journal.js';

const dir = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'posts');
const entries = [];
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json') && x !== 'index.json')) {
  let post = null;
  try { post = validatePost(JSON.parse(readFileSync(join(dir, f), 'utf8'))); } catch { /* not JSON */ }
  if (!post) { console.warn(`Skipped ${f}: not a valid GreenLanes post`); continue; }
  if (`${post.slug}.json` !== f) { console.warn(`Skipped ${f}: file name should be ${post.slug}.json`); continue; }
  entries.push(indexEntry(post));
}
writeFileSync(join(dir, 'index.json'), JSON.stringify(sortIndex(entries), null, 1));
console.log(`Journal index: ${entries.length} post(s)`);
