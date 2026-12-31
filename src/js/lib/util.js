export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const el = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function toast(message, ms = 3000) {
  const n = el(`<div class="toast" role="status">${esc(message)}</div>`);
  document.body.appendChild(n);
  setTimeout(() => n.remove(), ms);
}

export const km2mi = (km) => km * 0.621371;

export function needsRecheck(checkedOn, now = new Date()) {
  if (!checkedOn) return true;
  const d = new Date(checkedOn);
  return Number.isNaN(d.getTime()) || now - d > 182 * 24 * 3600 * 1000;
}

export function createBus() {
  const handlers = {};
  return {
    on(ev, fn) { (handlers[ev] ||= []).push(fn); },
    emit(ev, data) { (handlers[ev] || []).forEach((fn) => fn(data)); },
  };
}

export function links(lat, lon, wayId) {
  const ll = `${lat},${lon}`;
  return {
    satellite: `https://www.google.com/maps/@?api=1&map_action=map&center=${ll}&zoom=17&basemap=satellite`,
    streetView: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll}`,
    googleNav: `https://www.google.com/maps/dir/?api=1&destination=${ll}`,
    wazeNav: `https://waze.com/ul?ll=${ll}&navigate=yes`,
    osm: wayId ? `https://www.openstreetmap.org/${wayId}` : `https://www.openstreetmap.org/#map=16/${lat}/${lon}`,
    councilData: 'https://www.rowmaps.com/',
    findCouncil: 'https://www.gov.uk/find-local-council',
  };
}

/** A readable lane name: its own name, else a tidied council route code ("N2|PD|007" → "Byway PD 007"). */
export function laneTitle(lane) {
  if (lane?.name && !String(lane.name).includes('|')) return String(lane.name);
  const raw = String(lane?.name || lane?.ref || '').trim();
  if (!raw) return 'Unnamed lane';
  if (!raw.includes('|')) return raw;
  const parts = raw.split('|').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && /^[A-Z]{1,2}\d?$/.test(parts[0])) parts.shift();
  return `Byway ${parts.join(' ')}`;
}
