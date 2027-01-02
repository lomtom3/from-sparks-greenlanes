// Your vehicle, the parts that suit the lanes you plan, and specialist suppliers / workshops.
import { capability } from './attributes.js';

// The catalogue (src/js/data/parts.json) is loaded by main.js and handed over with setCatalogue().
let catalogue = { vehicles: [], suppliers: [], products: [] };
export function setCatalogue(c) { if (c && Array.isArray(c.vehicles)) catalogue = c; }
export function getCatalogue() { return catalogue; }

export function vehicleById(id, cat = getCatalogue()) {
  return cat.vehicles.find((v) => v.id === id) || null;
}

export function suppliersFor(make, kind = null, cat = getCatalogue()) {
  if (!make || make === 'Other') return cat.suppliers.filter((s) => s.makes.length > 5 && (!kind || s.kinds.includes(kind)));
  return cat.suppliers.filter((s) => s.makes.includes(make) && (!kind || s.kinds.includes(kind)));
}

export function productsFor(vehicleId, kind = null, cat = getCatalogue()) {
  return cat.products.filter((p) => p.vehicle === vehicleId && (!kind || p.kind === kind));
}

/** Your vehicle's wading depth: your own figure wins, then the manufacturer figure in the catalogue. */
export function wadingDepthMm(settings, cat = getCatalogue()) {
  const own = Number(settings?.vehicleWadingMm);
  if (own >= 100 && own <= 1500) return own;
  return vehicleById(settings?.vehicleId, cat)?.wadingMm ?? null;
}

/**
 * Can your vehicle wade this lane's ford? Uses the depth from your own report.
 * A 20% margin is kept because water flows, beds are uneven and depths change after rain.
 * @returns {null|{status:'ok'|'tight'|'too-deep'|'unknown', depthMm:number|null, wadingMm:number|null, message:string}}
 */
export function wadingCheck(lane, settings, cat = getCatalogue(), now = new Date()) {
  if (!lane?.ford) return null;
  const depthCm = Number(lane.report?.fordDepthCm);
  const depthMm = depthCm > 0 ? depthCm * 10 : null;
  const wading = wadingDepthMm(settings, cat);
  const reportDate = lane.report?.date ? new Date(lane.report.date) : null;
  const ageDays = reportDate && !Number.isNaN(+reportDate) ? (now - reportDate) / 864e5 : Infinity;
  const weatherFlag = lane.weather?.ford || null;
  if (!depthMm) return { status: 'unknown', depthMm: null, wadingMm: wading, message: 'Ford depth unknown – walk it or check it before driving in.' };
  if (!wading) return { status: 'unknown', depthMm, wadingMm: null, message: `Ford reported about ${depthCm} cm. Add your vehicle's wading depth in Settings to check it.` };
  if (depthMm > wading) return { status: 'too-deep', depthMm, wadingMm: wading, message: `Reported ${depthCm} cm – deeper than your vehicle's ${wading} mm wading depth. Do not attempt.` };
  if (depthMm > wading * 0.8) return { status: 'tight', depthMm, wadingMm: wading, message: `Reported ${depthCm} cm – close to your ${wading} mm wading depth. Only with care, after checking the depth and flow on the day.` };
  // Only trust "within your limit" for a recent report with no flood/rain flag: depths change fast.
  if (ageDays > 7 || weatherFlag) {
    return { status: 'unknown', depthMm, wadingMm: wading, message: `Reported ${depthCm} cm ${Number.isFinite(ageDays) ? `${Math.round(ageDays)} days ago` : 'some time ago'}${weatherFlag ? ' and there has been rain or a flood alert since' : ''} – too old to rely on. Check the depth and flow on the day.` };
  }
  return { status: 'ok', depthMm, wadingMm: wading, message: `Reported ${depthCm} cm in the last week – within your ${wading} mm wading depth then. Still check the depth and how fast it's flowing before going in.` };
}

/** What kinds of part would help on this lane, given your vehicle. */
export function laneNeeds(lane, settings, cat = getCatalogue()) {
  const needs = [];
  const w = wadingCheck(lane, settings, cat);
  if (w && (w.status === 'too-deep' || w.status === 'tight')) needs.push({ kind: 'snorkel', why: 'Deep ford – a raised air intake (snorkel) protects the engine, but it does not make deep water safe on its own: electrics, seals and axle breathers have limits too.' });
  const cap = capability(lane.tags, lane.report);
  if (cap.code === 'lift') needs.push({ kind: 'lift', why: 'Rutted or soft going – more ground clearance and mud-terrain tyres help.' });
  if (cap.code === 'winch') needs.push({ kind: 'winch', why: 'Severe lane – a winch and proper recovery kit, and never go alone.' });
  return needs;
}

/** Overpass query for 4x4 parts shops, garages and fabrication / welding businesses near a point. */
export function workshopsQuery(lat, lon, radiusKm = 40) {
  const r = Math.round(Math.min(80, Math.max(5, radiusKm)) * 1000);
  const a = `(around:${r},${lat.toFixed(4)},${lon.toFixed(4)})`;
  return `[out:json][timeout:25];
(
  nwr["shop"="car_parts"]${a};
  nwr["craft"~"^(metal_construction|welder|blacksmith)$"]${a};
  nwr["shop"="car_repair"]["name"~"4x4|4 x 4|off.?road|land rover|landrover|defender|toyota|overland|fabricat|welding",i]${a};
  nwr["shop"="tyres"]["name"~"4x4|off.?road",i]${a};
);
out center tags;`;
}

const KIND = { car_parts: 'Parts shop', car_repair: '4x4 garage', tyres: '4x4 tyres', metal_construction: 'Fabrication', welder: 'Welding', blacksmith: 'Metalwork' };

export function parseWorkshops(json, from) {
  const out = [];
  for (const e of json?.elements || []) {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (!t.name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const site = String(t.website || t['contact:website'] || '');
    out.push({
      id: `${e.type}/${e.id}`,
      name: String(t.name).slice(0, 100),
      kind: KIND[t.craft] || KIND[t.shop] || 'Business',
      lat, lon,
      town: String(t['addr:city'] || t['addr:town'] || t['addr:village'] || '').slice(0, 60),
      phone: String(t.phone || t['contact:phone'] || '').slice(0, 30),
      website: /^https?:\/\//.test(site) ? site.slice(0, 200) : '',
      km: from ? Math.round(Math.hypot((lat - from.lat) * 111, (lon - from.lon) * 111 * Math.cos(from.lat * Math.PI / 180)) * 10) / 10 : null,
    });
  }
  return out.sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
}
