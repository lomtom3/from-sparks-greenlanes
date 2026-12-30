// Your own on-the-ground reports for a lane: measured narrowest width, height/weight limits (e.g. narrow
// or weak bridge), scratchy/overgrown, ford and depth, with photo ids (photos live in IndexedDB).
export const REPORTS_KEY = 'greenlanes:reports:v1';

const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };

export function createReportStore(storage) {
  const read = () => { try { const v = JSON.parse(storage.getItem(REPORTS_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
  const write = (v) => { try { storage.setItem(REPORTS_KEY, JSON.stringify(v)); return true; } catch { return false; } };
  return {
    all: read,
    get: (id) => read()[id] || null,
    save(id, patch) {
      const allR = read();
      const prev = allR[id] || {};
      const r = { ...prev, ...patch };
      const clean = {
        minWidth: num(r.minWidth, 0.5, 10), maxHeight: num(r.maxHeight, 0.5, 10), maxWeight: num(r.maxWeight, 0.1, 50),
        scratchy: Boolean(r.scratchy), ford: Boolean(r.ford), fordDepthCm: num(r.fordDepthCm, 1, 300),
        capability: ['standard', 'at', 'lift', 'winch'].includes(r.capability) ? r.capability : '',
        notes: String(r.notes || '').slice(0, 2000),
        photoIds: Array.isArray(r.photoIds) ? r.photoIds.map(String).slice(0, 20) : [],
        date: /^\d{4}-\d{2}-\d{2}$/.test(patch.date || '') ? patch.date : new Date().toISOString().slice(0, 10),
      };
      allR[id] = clean;
      return write(allR) ? clean : null;
    },
    remove(id) { const a = read(); delete a[id]; write(a); },
  };
}

/** A report as map-style tags, so it goes through the same legal and paint-risk checks. */
export function tagsFromReport(r) {
  if (!r) return {};
  const t = {};
  if (r.minWidth) t.width = String(r.minWidth);
  if (r.maxHeight) t.maxheight = String(r.maxHeight);
  if (r.maxWeight) t.maxweight = String(r.maxWeight);
  if (r.scratchy) t.overgrown = 'yes';
  if (r.ford) t.ford = 'yes';
  return t;
}
