// Turns whatever you paste (coords, OS grid ref, Google Maps link, GPX, KML, text)
// into points on the map, or a place-name search.
import proj4 from 'proj4';

proj4.defs(
  'EPSG:27700',
  '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy ' +
    '+towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs'
);

const LETTERS = 'ABCDEFGHJKLMNOPQRSTUVWXYZ'; // no I

function validLatLon(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

// Rough box around Great Britain – anything outside isn't a lane we can help with.
export function inGB(lat, lon) {
  return lat >= 49.8 && lat <= 61 && lon >= -8.8 && lon <= 2.1;
}

/** OS grid reference (e.g. "SK 12345 67890", "sk123678") → {lat, lon} (WGS84) or null. */
export function osGridToLatLon(ref) {
  const clean = String(ref).toUpperCase().replace(/\s+/g, '');
  const m = clean.match(/^([A-HJ-Z]{2})(\d{2,10})$/);
  if (!m || m[2].length % 2 !== 0) return null;
  const l1 = LETTERS.indexOf(m[1][0]);
  const l2 = LETTERS.indexOf(m[1][1]);
  const digits = m[2].length / 2;
  const scale = 10 ** (5 - digits);
  const half = digits < 5 ? scale / 2 : 0; // centre of the square for short refs
  const e100k = (((l1 - 2) % 5 + 5) % 5) * 5 + (l2 % 5);
  const n100k = 19 - Math.floor(l1 / 5) * 5 - Math.floor(l2 / 5);
  const e = e100k * 100000 + parseInt(m[2].slice(0, digits), 10) * scale + half;
  const n = n100k * 100000 + parseInt(m[2].slice(digits), 10) * scale + half;
  if (e < 0 || n < 0 || e > 700000 || n > 1300000) return null;
  const [lon, lat] = proj4('EPSG:27700', 'WGS84', [e, n]);
  return { lat: round(lat), lon: round(lon) };
}

function round(x) {
  return Math.round(x * 1e6) / 1e6;
}

function pointsFromAttributes(text, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  const pts = [];
  for (const el of text.match(re) || []) {
    const lat = parseFloat((el.match(/lat\s*=\s*["']([-\d.]+)["']/i) || [])[1]);
    const lon = parseFloat((el.match(/lon\s*=\s*["']([-\d.]+)["']/i) || [])[1]);
    if (validLatLon(lat, lon)) pts.push({ lat, lon });
  }
  return pts;
}

function parseGpx(text) {
  let pts = pointsFromAttributes(text, 'trkpt');
  if (!pts.length) pts = pointsFromAttributes(text, 'rtept');
  if (!pts.length) pts = pointsFromAttributes(text, 'wpt');
  return pts;
}

function parseKml(text) {
  const pts = [];
  for (const block of text.match(/<coordinates>([\s\S]*?)<\/coordinates>/gi) || []) {
    const body = block.replace(/<\/?coordinates>/gi, '');
    for (const triple of body.trim().split(/\s+/)) {
      const [lon, lat] = triple.split(',').map(parseFloat);
      if (validLatLon(lat, lon)) pts.push({ lat, lon });
    }
  }
  return pts;
}

function parseGoogleLink(text) {
  const patterns = [/@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|query|ll|destination|daddr)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i, /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lon = parseFloat(m[2]);
      if (validLatLon(lat, lon)) return [{ lat, lon }];
    }
  }
  return [];
}

/**
 * @returns {{kind:'coords'|'gridref'|'gmaps'|'gpx'|'kml'|'text', points:{lat:number,lon:number}[], query?:string}}
 */
export function parseInput(input) {
  const text = String(input || '').trim();
  if (!text) return { kind: 'text', points: [], query: '' };

  if (/<gpx[\s>]/i.test(text)) {
    const points = parseGpx(text);
    if (points.length) return { kind: 'gpx', points };
  }
  if (/<kml[\s>]|<coordinates>/i.test(text)) {
    const points = parseKml(text);
    if (points.length) return { kind: 'kml', points };
  }
  if (/google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl/i.test(text)) {
    const points = parseGoogleLink(text);
    if (points.length) return { kind: 'gmaps', points };
  }

  const coord = text.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (coord) {
    const a = parseFloat(coord[1]);
    const b = parseFloat(coord[2]);
    if (inGB(a, b)) return { kind: 'coords', points: [{ lat: a, lon: b }] };
    if (inGB(b, a)) return { kind: 'coords', points: [{ lat: b, lon: a }] }; // pasted as lon, lat
  }

  // Grid squares covering England and Wales start with S, T, N or H.
  const grid = text.match(/\b([STNHstnh][A-HJ-Za-hj-z])\s*(\d{2,5})\s*(\d{2,5})\b/);
  const plausible = grid && grid[2].length === grid[3].length && (grid[1] === grid[1].toUpperCase() || grid[2].length >= 3);
  if (plausible) {
    const p = osGridToLatLon(grid[1] + grid[2] + grid[3]);
    if (p) return { kind: 'gridref', points: [p] };
  }
  const gridCompact = text.match(/\b([STNHstnh][A-HJ-Za-hj-z]\d{4,10})\b/);
  if (gridCompact) {
    const p = osGridToLatLon(gridCompact[1]);
    if (p) return { kind: 'gridref', points: [p] };
  }

  return { kind: 'text', points: [], query: text.slice(0, 200) };
}
