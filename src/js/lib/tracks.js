import { simplifyTrack } from './tracker.js';

// Recorded drives and the lane times learned from them, kept in browser storage.
const TRACKS = 'greenlanes:tracks:v1';
const CURRENT = 'greenlanes:track-current:v1';
const LEARNED = 'greenlanes:learned:v1';

export function createTrackStore(storage) {
  const read = (k, fallback) => { try { const v = JSON.parse(storage.getItem(k) || 'null'); return v ?? fallback; } catch { return fallback; } };
  const write = (k, v) => { try { storage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  return {
    listTracks: () => (Array.isArray(read(TRACKS, [])) ? read(TRACKS, []) : []),
    /** Saves a thinned copy (5 m) of the track; returns null if storage is full. */
    saveTrack(track) {
      const list = this.listTracks();
      const item = { id: `track-${track.started || Date.now()}`, name: String(track.name || 'Drive'), started: track.started, points: simplifyTrack(track.points, 5) };
      return write(TRACKS, [...list.filter((t) => t.id !== item.id), item].slice(-30)) ? item : null;
    },
    removeTrack(id) { write(TRACKS, this.listTracks().filter((t) => t.id !== id)); },
    current: () => { const c = read(CURRENT, null); return c && Array.isArray(c.points) ? c : null; },
    saveCurrent: (track) => write(CURRENT, track),
    /** Median of the last 5 recorded times per lane, in minutes. */
    learned() {
      const raw = read(LEARNED, {});
      const out = {};
      for (const [id, v] of Object.entries(raw)) {
        const xs = Array.isArray(v) ? v.filter((m) => m > 0).sort((a, b) => a - b) : [];
        if (!xs.length) continue;
        const mid = xs.length >> 1;
        out[id] = xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
      }
      return out;
    },
    learn(times) {
      const raw = read(LEARNED, {});
      for (const [id, m] of Object.entries(times)) {
        if (!(m > 0)) continue;
        raw[id] = [...(Array.isArray(raw[id]) ? raw[id] : []), m].slice(-5);
      }
      write(LEARNED, raw);
    },
  };
}
