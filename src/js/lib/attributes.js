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

const CAPABILITY = [
  { code: 'standard', label: 'Suits a standard 4x4' },
  { code: 'standard', label: 'Suits a standard 4x4' },
  { code: 'at', label: 'Standard 4x4 on all-terrain tyres' },
  { code: 'lift', label: 'Needs a lift and mud tyres' },
  { code: 'winch', label: 'Needs a winch and recovery kit' },
];
export const CAPABILITY_CHOICES = [
  ['standard', 'Suits a standard 4x4'], ['at', 'Standard 4x4 on all-terrain tyres'],
  ['lift', 'Needs a lift and mud tyres'], ['winch', 'Needs a winch and recovery kit'],
];

/**
 * What vehicle a lane suits. Your own report wins; otherwise it's estimated from the map difficulty.
 * @returns {{code:string, label:string, estimated:boolean}}
 */
export function capability(tags = {}, report = null) {
  const own = CAPABILITY_CHOICES.find(([c]) => c === report?.capability);
  if (own) return { code: own[0], label: own[1], estimated: false };
  const d = difficulty(tags);
  if (d.score === null) return { code: 'unknown', label: 'Vehicle needed: unknown', estimated: true };
  return { ...CAPABILITY[d.score], estimated: true };
}

const SOFT = ['grass', 'dirt', 'earth', 'ground', 'mud', 'unpaved', 'sand', 'grass_paver'];

/**
 * How interesting a lane looks, 0–100, with the reasons. Long, unsurfaced, a ford, a bit of challenge
 * and your own star rating push it up; "boring" (basically a road) pulls it right down.
 * Views/climb aren't in the map data yet, so they don't count.
 */
export function interestScore(lane, rating = 0) {
  const t = lane.tags || {};
  const why = [];
  let s = 0;
  const km = lane.lengthKm ?? laneLengthKm(lane.coords || []);
  const lenPts = Math.min(30, Math.round(km * 7.5)); // 4 km+ = full marks
  s += lenPts;
  if (km >= 2) why.push(`${km.toFixed(1)} km long`);
  if (lane.ford ?? hasFord(t)) { s += 20; why.push('ford'); }
  const d = difficulty(t);
  if (d.score === 2 || d.score === 3) { s += 15; why.push(`${d.level.toLowerCase()} going`); }
  else if (d.score === 4) { s += 10; why.push('severe'); }
  if (SOFT.includes(t.surface) || ['grade3', 'grade4', 'grade5'].includes(t.tracktype)) { s += 15; why.push('unsurfaced'); }
  if (Number(rating) > 0) { s += Math.round(Number(rating) * 4); why.push(`your ${rating}★`); }
  const boring = lane.boring?.boring ?? boringScore(t).boring;
  if (boring) { s = Math.round(s * 0.3); why.push('mostly a road'); }
  return { score: Math.max(0, Math.min(100, s)), why };
}
