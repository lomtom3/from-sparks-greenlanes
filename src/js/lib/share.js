// Share a drive as a link, and move saved lanes/drives between devices – no accounts, no server.
// Everything is packed into the part of the web address after "#", which browsers never send to any server.

const KEEP_TAGS = ['highway', 'designation', 'access', 'motor_vehicle', 'motorcar', 'vehicle', 'surface', 'tracktype',
  'width', 'maxwidth', 'est_width', 'maxheight', 'maxlength', 'maxweight', 'ford', 'name', 'ref', 'prow_ref', 'smoothness'];
const MAX_POINTS = 400;

function slimTags(tags = {}) {
  const out = {};
  for (const k of Object.keys(tags)) {
    if (KEEP_TAGS.includes(k) || k.endsWith(':conditional')) out[k] = String(tags[k]).slice(0, 120);
  }
  return out;
}

// Keep every nth point so a very long lane can't blow up the link; ends always kept.
function thin(coords, max = MAX_POINTS) {
  if (coords.length <= max) return coords;
  const step = (coords.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => coords[Math.round(i * step)]);
}

// [[lon,lat],…] → flat integer deltas at 1e5 (~1 m)
function packCoords(coords) {
  const out = [];
  let px = 0, py = 0;
  for (const [lon, lat] of thin(coords)) {
    const x = Math.round(lon * 1e5), y = Math.round(lat * 1e5);
    out.push(x - px, y - py);
    px = x; py = y;
  }
  return out;
}
function unpackCoords(flat) {
  if (!Array.isArray(flat) || flat.length % 2) throw new Error('bad coords');
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i]; y += flat[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('bad coords');
    out.push([x / 1e5, y / 1e5]);
  }
  return out;
}

const packLane = (l) => [String(l.id), String(l.name || ''), String(l.ref || ''), packCoords(l.coords || []), slimTags(l.tags)];
function unpackLane(a) {
  if (!Array.isArray(a) || typeof a[0] !== 'string' || !/^((way|rel|node)\/\d+|row\/[A-Za-z0-9:#._-]+)$/.test(a[0])) throw new Error('bad lane');
  const coords = unpackCoords(a[3]);
  if (coords.length < 2) throw new Error('bad lane');
  const tags = {};
  for (const [k, v] of Object.entries(a[4] && typeof a[4] === 'object' ? a[4] : {})) if (KEEP_TAGS.includes(k) || k.endsWith(':conditional')) tags[k] = String(v);
  return { id: a[0], name: String(a[1] || '').slice(0, 120), ref: String(a[2] || '').slice(0, 60), coords, tags };
}
function validStart(s) {
  return Array.isArray(s) && Number.isFinite(+s[0]) && Number.isFinite(+s[1]) && Math.abs(s[0]) <= 90 && Math.abs(s[1]) <= 180;
}

/** Plain object for one drive (no compression). */
export function packDrive(d) {
  return { n: String(d.name || 'Drive').slice(0, 80), s: [+d.start.lat, +d.start.lon, String(d.start.label || '').slice(0, 60)], b: +d.budget || 120, o: d.laneIds.map(String), l: (d.lanes || []).map(packLane) };
}
export function unpackDrive(p) {
  if (!p || !validStart(p.s) || !Array.isArray(p.l) || !p.l.length) throw new Error('bad drive');
  const lanes = p.l.map(unpackLane);
  const ids = new Set(lanes.map((l) => l.id));
  const order = (Array.isArray(p.o) ? p.o.map(String) : []).filter((id) => ids.has(id));
  return {
    name: String(p.n || 'Shared drive').slice(0, 80),
    start: { lat: +p.s[0], lon: +p.s[1], label: String(p.s[2] || 'Start').slice(0, 60) },
    budget: Math.min(600, Math.max(30, +p.b || 120)),
    laneIds: order.length ? order : lanes.map((l) => l.id),
    lanes,
  };
}

/** Everything saved on this device: saved lanes (with your notes) and drives. */
export function packAll(savedItems, drives) {
  return {
    s: savedItems.map(({ lane, meta }) => [packLane(lane), { notes: String(meta?.notes || '').slice(0, 2000), tags: Array.isArray(meta?.tags) ? meta.tags.slice(0, 20).map(String) : [] }]),
    d: drives.map(packDrive),
  };
}
export function unpackAll(p) {
  if (!p || !Array.isArray(p.s) || !Array.isArray(p.d)) throw new Error('bad transfer');
  const saved = [], drives = [];
  for (const [lane, meta] of p.s) { try { saved.push({ lane: unpackLane(lane), meta: { notes: String(meta?.notes || ''), tags: Array.isArray(meta?.tags) ? meta.tags.map(String) : [] } }); } catch { /* skip bad lane */ } }
  for (const d of p.d) { try { drives.push(unpackDrive(d)); } catch { /* skip bad drive */ } }
  return { saved, drives };
}

// --- compression + base64url ---
function toB64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(str) {
  const b = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
const MAX_DECODED = 2_000_000;

export async function encode(obj) {
  const json = new TextEncoder().encode(JSON.stringify(obj));
  return toB64url(await pipe(json, new CompressionStream('deflate-raw')));
}
export async function decode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str) || str.length > 400_000) throw new Error('bad link');
  const bytes = await pipe(fromB64url(str), new DecompressionStream('deflate-raw'));
  if (bytes.length > MAX_DECODED) throw new Error('too big');
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Link to open a drive on any device: <app address>#drive=… */
export async function driveLink(baseUrl, drive) {
  return `${baseUrl.split('#')[0]}#drive=${await encode(packDrive(drive))}`;
}
export async function transferLink(baseUrl, savedItems, drives) {
  return `${baseUrl.split('#')[0]}#transfer=${await encode(packAll(savedItems, drives))}`;
}

/** Reads a location.hash. Returns {kind:'drive', drive} | {kind:'transfer', saved, drives} | null. Throws on a broken link. */
export async function readHash(hash) {
  const m = /^#(drive|transfer)=([A-Za-z0-9_-]+)$/.exec(hash || '');
  if (!m) return null;
  const data = await decode(m[2]);
  return m[1] === 'drive' ? { kind: 'drive', drive: unpackDrive(data) } : { kind: 'transfer', ...unpackAll(data) };
}

/** A QR code reliably scans from a screen up to about this many characters. */
export const QR_MAX = 2000;
