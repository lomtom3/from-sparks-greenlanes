// Saved lanes, kept in browser storage, with export/import backup files.

export const KEY = 'greenlanes:saved:v1';

function safeStorage(storage) {
  return {
    get(k) { try { return storage.getItem(k); } catch { return null; } },
    set(k, v) { try { storage.setItem(k, v); return true; } catch { return false; } },
  };
}

/**
 * @param {Storage} storage  window.localStorage or a compatible object
 */
const META_DEFAULTS = { notes: '', source: '', videoUrl: '', rating: 0, tags: [], checkedOn: '' };

/** Validates one saved item; rebuilds meta and drops any stored legal status (always recomputed). */
function cleanItem(id, item) {
  const lane = item && item.lane;
  if (!lane || !Array.isArray(lane.coords) || lane.coords.length < 2) return null;
  if (lane.id && lane.id !== id) return null;
  if (!/^((way|rel|node)\/\d+|row\/[A-Za-z0-9:#._-]+)$/.test(id)) return null;
  const ok = lane.coords.every((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]));
  if (!ok) return null;
  const m = item.meta && typeof item.meta === 'object' ? item.meta : {};
  return {
    lane: { id, name: String(lane.name || ''), ref: String(lane.ref || ''), coords: lane.coords, tags: lane.tags && typeof lane.tags === 'object' ? lane.tags : {} },
    meta: {
      notes: String(m.notes || ''), source: String(m.source || ''), videoUrl: String(m.videoUrl || ''),
      rating: Math.max(0, Math.min(5, Number(m.rating) || 0)),
      tags: Array.isArray(m.tags) ? m.tags.map(String) : [],
      checkedOn: /^\d{4}-\d{2}-\d{2}$/.test(m.checkedOn || '') ? m.checkedOn : '',
    },
    savedAt: String(item.savedAt || new Date().toISOString()),
    updatedAt: String(item.updatedAt || new Date().toISOString()),
  };
}

export function createStore(storage) {
  const st = safeStorage(storage);
  let items = {};

  const raw = st.get(KEY);
  if (raw) {
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
    const valid = parsed && parsed.version === 1 && parsed.items && typeof parsed.items === 'object' && !Array.isArray(parsed.items);
    if (valid) {
      for (const [id, item] of Object.entries(parsed.items)) {
        const clean = cleanItem(id, item);
        if (clean) items[id] = clean;
      }
    } else {
      st.set(`greenlanes:corrupt:${Date.now()}`, raw); // keep a copy, never silently lose data
    }
  }

  const persist = () => st.set(KEY, JSON.stringify({ version: 1, items }));
  const slim = (lane) => ({ id: lane.id, name: lane.name || '', ref: lane.ref || '', coords: lane.coords, tags: lane.tags || {} });

  return {
    list() {
      return Object.values(items).sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
    },
    get(id) {
      return items[id] || null;
    },
    has(id) {
      return Boolean(items[id]);
    },
    save(lane, meta = {}) {
      const existing = items[lane.id];
      items[lane.id] = {
        lane: slim(lane),
        meta: { ...META_DEFAULTS, ...(existing?.meta || {}), ...meta },
        savedAt: existing?.savedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      return { ok: persist(), item: items[lane.id] };
    },
    update(id, patch) {
      if (!items[id]) return null;
      items[id] = { ...items[id], meta: { ...items[id].meta, ...patch }, updatedAt: new Date().toISOString() };
      return { ok: persist(), item: items[id] };
    },
    remove(id) {
      delete items[id];
      persist();
    },
    exportJson() {
      return JSON.stringify({ app: 'fromsparks-greenlanes', version: 1, exportedAt: new Date().toISOString(), items }, null, 2);
    },
    importJson(text) {
      let data;
      try { data = JSON.parse(text); } catch { return { imported: 0, error: 'That file is not a GreenLanes backup.' }; }
      if (!data || typeof data.items !== 'object') return { imported: 0, error: 'That file is not a GreenLanes backup.' };
      let imported = 0;
      for (const [id, item] of Object.entries(data.items)) {
        const clean = cleanItem(id, item);
        if (clean) { items[id] = clean; imported++; }
      }
      persist();
      return { imported };
    },
  };
}
