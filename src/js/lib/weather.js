// Weather and flood conditions for lanes: snow, wet/muddy, dry, and flood warnings near fords.
// Weather: Open-Meteo (free, no key). Flood warnings: Environment Agency (England only).
// Conditions are information only – they never change a lane's legal status.
import { midpoint } from './geo.js';

const SOFT = ['grass', 'dirt', 'earth', 'ground', 'mud', 'unpaved', 'sand', 'grass_paver'];
const PAST = 3; // days of history fetched before today
export const MAX_DAY = 6;

/** 0.1° squares (about 11 × 7 km) – one weather lookup per square. */
export function cellKey(lat, lon) {
  return `${(Math.round(lat * 10) / 10).toFixed(1)},${(Math.round(lon * 10) / 10).toFixed(1)}`;
}
export function laneCell(lane) {
  const m = midpoint(lane.coords);
  return cellKey(m.lat, m.lon);
}

export function forecastUrl(keys) {
  const lats = keys.map((k) => k.split(',')[0]).join(',');
  const lons = keys.map((k) => k.split(',')[1]).join(',');
  return `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&daily=precipitation_sum,snowfall_sum,temperature_2m_max&past_days=${PAST}&forecast_days=${MAX_DAY + 1}&timezone=Europe%2FLondon`;
}

/** Open-Meteo returns one object for one place, an array for several. → Map key → {dates, rain, snow, tmax} */
export function parseForecast(keys, json) {
  const list = Array.isArray(json) ? json : [json];
  const out = new Map();
  list.forEach((loc, i) => {
    const d = loc?.daily;
    if (!d || !Array.isArray(d.time) || !keys[i]) return;
    out.set(keys[i], { dates: d.time, rain: d.precipitation_sum || [], snow: d.snowfall_sum || [], tmax: d.temperature_2m_max || [] });
  });
  return out;
}

const n = (v) => (Number.isFinite(+v) && v !== null ? +v : 0);
const sum = (arr, from, to) => { let s = 0; for (let i = Math.max(0, from); i <= to; i++) s += n(arr[i]); return s; };

/**
 * Conditions for one lane on one day (0 = today … 6).
 * @returns {null|{date, snow, snowCm, wetMm, kind:'snow'|'wet'|'dry'|'mixed', soft, damageRisk, ford:null|'danger'|'caution', notes:string[]}}
 */
export function laneConditions(lane, wx, day = 0, floods = []) {
  if (!wx) return null;
  const i = PAST + Math.max(0, Math.min(MAX_DAY, day));
  if (i >= wx.dates.length) return null;
  const t = lane.tags || {};
  const snowCm = Math.round(sum(wx.snow, i - 2, i) * 10) / 10;
  const wetMm = Math.round(sum(wx.rain, i - PAST, i));
  const tmax = wx.tmax[i];
  const snow = snowCm >= 1 && Number.isFinite(+tmax) && +tmax <= 4;
  const soft = SOFT.includes(t.surface) || ['grade4', 'grade5'].includes(t.tracktype);
  const kind = snow ? 'snow' : wetMm >= 15 ? 'wet' : wetMm < 5 ? 'dry' : 'mixed';
  const notes = [];
  if (snow) notes.push(`About ${snowCm} cm of snow forecast or lying`);
  if (wetMm >= 15) notes.push(`${wetMm} mm of rain over the 3 days before and on the day`);
  if (kind === 'dry') notes.push('Dry spell – firmer going');
  const damageRisk = kind === 'wet' && soft;
  if (damageRisk) notes.push('Soft surface after heavy rain – high risk of damaging the lane. Consider another lane.');
  let ford = null;
  if (lane.ford) {
    const worst = Math.min(...floods.map((f) => f.severityLevel || 9), 9);
    if (worst <= 2) { ford = 'danger'; notes.push('Flood warning in force nearby – DO NOT attempt the ford'); }
    else if (worst === 3) { ford = 'caution'; notes.push('Flood alert nearby – the ford may be high'); }
    else if (wetMm >= 25) { ford = 'caution'; notes.push('Lots of recent rain – the ford may be high'); }
  }
  return { date: wx.dates[i], snow, snowCm, wetMm, kind, soft, damageRisk, ford, notes };
}

/** Does a lane pass the weather filter? Lanes with no weather data yet only show under "any". */
export function weatherMatches(cond, mode) {
  if (!mode || mode === 'any') return true;
  if (!cond) return false;
  if (mode === 'snow') return cond.snow;
  if (mode === 'wet') return cond.kind === 'wet';
  if (mode === 'dry') return cond.kind === 'dry';
  return true;
}

export const floodUrl = (key) => {
  const [lat, lon] = key.split(',');
  return `https://environment.data.gov.uk/flood-monitoring/id/floods?lat=${lat}&long=${lon}&dist=6`;
};
export function parseFloods(json) {
  return (json?.items || []).map((f) => ({ severityLevel: Number(f.severityLevel) || 9, severity: String(f.severity || ''), area: String(f.eaAreaName || f.description || '') }));
}

/** Caches weather by square for an hour and flood warnings for 20 minutes. */
export function createWeatherStore(fetchFn = (...a) => fetch(...a), now = () => Date.now()) {
  const wx = new Map(); // key → {data, at}
  const fl = new Map();
  let failed = false;
  return {
    get: (key) => wx.get(key)?.data || null,
    floods: (key) => fl.get(key)?.data || [],
    get failed() { return failed; },
    async load(keys, fordKeys = []) {
      const fresh = (m, k, ms) => m.has(k) && now() - m.get(k).at < ms;
      const need = [...new Set(keys)].filter((k) => !fresh(wx, k, 3600e3)).slice(0, 40);
      let changed = false;
      if (need.length) {
        try {
          const r = await fetchFn(forecastUrl(need));
          if (!r.ok) throw new Error(String(r.status));
          for (const [k, v] of parseForecast(need, await r.json())) { wx.set(k, { data: v, at: now() }); changed = true; }
          failed = false;
        } catch { failed = true; }
      }
      for (const k of [...new Set(fordKeys)].filter((k) => !fresh(fl, k, 1200e3)).slice(0, 15)) {
        try {
          const r = await fetchFn(floodUrl(k));
          if (!r.ok) throw new Error(String(r.status));
          fl.set(k, { data: parseFloods(await r.json()), at: now() }); changed = true;
        } catch { /* flood service unreachable: fords fall back to the rainfall check */ }
      }
      return changed;
    },
  };
}
