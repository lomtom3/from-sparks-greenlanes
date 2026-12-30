// Lane character: "boring" (basically a road) and paint risk (scratchy / narrow).
// Both are estimates from OpenStreetMap tags; your own tags override them in the UI.

const SEALED = ['asphalt', 'paved', 'concrete', 'concrete:plates', 'paving_stones', 'sett', 'chipseal'];

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

/** @returns {{boring:boolean, reasons:string[]}} */
export function boringScore(tags = {}) {
  const reasons = [];
  if (SEALED.includes(tags.surface)) reasons.push(`Sealed surface (${tags.surface})`);
  if (tags.tracktype === 'grade1') reasons.push('Solid, smooth track (grade 1)');
  if (['excellent', 'good'].includes(tags.smoothness)) reasons.push(`Smooth (${tags.smoothness})`);
  if (tags.highway && ['residential', 'service', 'tertiary', 'secondary'].includes(tags.highway)) reasons.push('Mapped as an ordinary road');
  return { boring: reasons.length > 0, reasons };
}

/** @returns {'likely'|'possible'|'low'|'unknown'} */
export function paintRisk(tags = {}, settings = { vehicleWidth: 2.0 }) {
  if (tags.overgrown === 'yes' || /overgrown|brambles/i.test(tags.description || '')) return 'likely';
  const width = num(tags.width) ?? num(tags.est_width);
  const vw = settings.vehicleWidth || 2.0;
  if (width !== null) {
    if (width <= vw + 0.5) return 'likely';
    if (width <= vw + 1.0) return 'possible';
    return 'low';
  }
  const text = `${tags.note || ''} ${tags.description || ''}`;
  if (/hedge|scratch|narrow|branches|thorn/i.test(text)) return 'possible';
  return 'unknown';
}

/** Length along a line of [lon, lat] points, in km. */
export function laneLengthKm(coords = []) {
  const R = 6371.0088;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lon1, lat1] = coords[i - 1];
    const [lon2, lat2] = coords[i];
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    total += 2 * R * Math.asin(Math.sqrt(a));
  }
  return total;
}

const SMOOTH = { excellent: 0, good: 0, intermediate: 1, bad: 2, very_bad: 3, horrible: 4, very_horrible: 4, impassable: 4 };
const LEVELS = ['Easy', 'Easy', 'Moderate', 'Hard', 'Severe'];

/** Rough difficulty estimate from map tags (Easy → Severe); "Unknown" when nothing is recorded. */
export function difficulty(tags = {}) {
  const scores = [];
  const g = String(tags.tracktype || '').match(/grade([1-5])/);
  if (g) scores.push(+g[1] - 1);
  if (tags.smoothness in SMOOTH) scores.push(SMOOTH[tags.smoothness]);
  if (['mud', 'sand'].includes(tags.surface)) scores.push(3);
  if (['rock', 'stone'].includes(tags.surface)) scores.push(3);
  if (tags['4wd_only'] === 'yes') scores.push(3);
  if (!scores.length) return { level: 'Unknown', score: null };
  const score = Math.max(...scores);
  return { level: LEVELS[score], score };
}

/** Ford or water splash on the lane (from map tags or your report). */
export function hasFord(tags = {}) {
  return ['yes', 'stepping_stones', 'boat'].includes(tags.ford) || tags.ford === 'seasonal';
}
