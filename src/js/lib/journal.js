// The public "Lanes journal": blog-style write-ups of drives, published as files in web/posts/.
// A post holds its text, photos (small JPEGs) and the route itself (the same packed form as a share link).
import { esc } from './util.js';

export const POST_VERSION = 1;

export function slugify(title, date) {
  const base = String(title || 'drive').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'drive';
  return `${date}-${base}`;
}

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

/** Cleans a post read from a file. Returns null if it isn't a usable post. */
export function validatePost(p) {
  if (!p || p.v !== POST_VERSION || typeof p.title !== 'string' || !p.title.trim() || !isDate(p.date)) return null;
  if (typeof p.slug !== 'string' || !/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(p.slug)) return null;
  return {
    v: POST_VERSION,
    slug: p.slug,
    title: p.title.slice(0, 120),
    date: p.date,
    area: String(p.area || '').slice(0, 80),
    vehicle: String(p.vehicle || '').slice(0, 80),
    body: String(p.body || '').slice(0, 20000),
    photos: (Array.isArray(p.photos) ? p.photos : []).filter((x) => typeof x?.src === 'string' && PHOTO.test(x.src)).slice(0, 12)
      .map((x) => ({ src: x.src, caption: String(x.caption || '').slice(0, 200) })),
    thumb: typeof p.thumb === 'string' && PHOTO.test(p.thumb) ? p.thumb : '',
    route: typeof p.route === 'string' && /^[A-Za-z0-9_-]+$/.test(p.route) ? p.route : '',
    stats: p.stats && typeof p.stats === 'object' ? { lanes: +p.stats.lanes || 0, laneKm: +p.stats.laneKm || 0, hours: +p.stats.hours || 0 } : null,
  };
}

/** Index entry for the journal list page. */
export function indexEntry(post) {
  return { slug: post.slug, title: post.title, date: post.date, area: post.area, summary: summary(post.body), thumb: post.thumb, stats: post.stats };
}

export function summary(body, max = 180) {
  const first = String(body || '').split(/\n\s*\n/).map((x) => x.replace(/^#+\s*/, '').trim()).find(Boolean) || '';
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
}

/**
 * Very small, safe text formatting: blank line = new paragraph, "## " = heading, **bold**, and
 * https links. Everything is escaped first, so nothing in a post can run code.
 */
export function renderBody(body) {
  return String(body || '').split(/\n\s*\n/).map((block) => {
    const b = block.trim();
    if (!b) return '';
    const inline = (s) => esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(https:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener nofollow">$1</a>');
    if (b.startsWith('## ')) return `<h2>${inline(b.slice(3))}</h2>`;
    return `<p>${inline(b).replace(/\n/g, '<br>')}</p>`;
  }).join('\n');
}

export function sortIndex(entries) {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}
