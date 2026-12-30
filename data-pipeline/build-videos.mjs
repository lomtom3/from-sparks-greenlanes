// Merges the research batches in web/videos/found/*.json into web/videos/index.json (deduplicated).
// Run by the publishing workflow on every push. Usage: node data-pipeline/build-videos.mjs [videosDir]
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeVideos } from '../src/js/lib/videos.js';

const dir = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'videos');
const found = join(dir, 'found');
if (!existsSync(found)) mkdirSync(found, { recursive: true });
const batches = [];
for (const f of readdirSync(found).filter((x) => x.endsWith('.json'))) {
  try { batches.push(JSON.parse(readFileSync(join(found, f), 'utf8'))); } catch { console.warn(`Skipped ${f}: not valid JSON`); }
}
const videos = mergeVideos(batches);
writeFileSync(join(dir, 'index.json'), JSON.stringify({ generated: new Date().toISOString().slice(0, 10), videos }));
console.log(`Videos index: ${videos.length} item(s) from ${batches.length} batch(es)`);
