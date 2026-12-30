// Saved drive plans, kept in browser storage.
export const DRIVES_KEY = 'greenlanes:drives:v1';

export function createDriveStore(storage) {
  let drives = [];
  const raw = (() => { try { return storage.getItem(DRIVES_KEY); } catch { return null; } })();
  if (raw) {
    try {
      const p = JSON.parse(raw);
      if (!Array.isArray(p)) throw new Error('bad');
      drives = p.filter((d) => d && d.id && d.start && Array.isArray(d.laneIds));
    } catch {
      try { storage.setItem(`greenlanes:corrupt-drives:${Date.now()}`, raw); } catch { /* ignore */ }
      drives = [];
    }
  }
  const persist = () => { try { storage.setItem(DRIVES_KEY, JSON.stringify(drives)); return true; } catch { return false; } };
  return {
    list: () => [...drives].sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || '')),
    get: (id) => drives.find((d) => d.id === id) || null,
    save(d) {
      if (!d.start || !Number.isFinite(d.start.lat) || !Array.isArray(d.laneIds) || !d.laneIds.length) return { ok: false, error: 'A drive needs a start point and at least one lane.' };
      const item = {
        id: d.id || `drive-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: String(d.name || 'Drive').slice(0, 80),
        start: { lat: +d.start.lat, lon: +d.start.lon, label: String(d.start.label || '') },
        laneIds: d.laneIds.map(String),
        lanes: (d.lanes || []).map((l) => ({ id: l.id, name: l.name || '', ref: l.ref || '', coords: l.coords, tags: l.tags || {} })),
        budget: +d.budget || 120,
        savedAt: new Date().toISOString(),
      };
      drives = drives.filter((x) => x.id !== item.id).concat(item);
      return { ok: persist(), item };
    },
    remove(id) { drives = drives.filter((d) => d.id !== id); persist(); },
    exportAll: () => drives,
    importAll(list) {
      if (!Array.isArray(list)) return 0;
      let n = 0;
      for (const d of list) {
        if (!d || !d.id || !d.start || !Number.isFinite(+d.start.lat) || !Number.isFinite(+d.start.lon) || d.start.lat === '' ) continue;
        if (Number.isNaN(Number(d.start.lat)) || typeof d.start.lat === 'string' && !/^-?\d/.test(d.start.lat)) continue;
        if (this.save({ ...d, start: { ...d.start, lat: +d.start.lat, lon: +d.start.lon } }).item) n++;
      }
      return n;
    },
  };
}
