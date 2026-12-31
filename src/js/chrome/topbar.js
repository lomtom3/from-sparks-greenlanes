// Top bar: one smart search box (places, lane names, grid refs, links, pasted routes) and the view buttons.
import { parseInput } from '../lib/parse.js';
import { esc, debounce, toast, laneTitle } from '../lib/util.js';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=gb&limit=5&q=';

export function createTopbar(app) {
  const form = document.getElementById('search');
  const input = document.getElementById('search-input');
  const box = document.getElementById('search-results');
  const hide = () => box.classList.add('hidden');

  function laneMatches(q) {
    const needle = q.toLowerCase();
    if (needle.length < 3) return [];
    return app.allLanes().filter((l) => `${l.name} ${l.ref}`.toLowerCase().includes(needle)).slice(0, 6);
  }

  async function suggest(q) {
    const lanes = laneMatches(q);
    let places = [];
    if (q.length >= 3) {
      try {
        const res = await fetch(NOMINATIM + encodeURIComponent(q), { headers: { Accept: 'application/json' } });
        if (res.ok) places = await res.json();
      } catch { /* offline – lanes only */ }
    }
    if (input.value.trim() !== q) return; // typed on since
    if (!lanes.length && !places.length) {
      box.innerHTML = '<div class="empty" style="padding:.5rem">No matches. Try a village name, grid ref or Google Maps link.</div>';
      box.classList.remove('hidden');
      return;
    }
    box.innerHTML =
      lanes.map((l) => `<button type="button" class="result" data-lane="${esc(l.id)}"><span class="dot ${({ green: 'green', amber: 'amber', red: 'red' })[l.legal.status]}"></span><span class="grow">${esc(laneTitle(l))}</span><span class="kind">Lane</span></button>`).join('') +
      places.map((p) => `<button type="button" class="result" data-place="${Number(p.lat)},${Number(p.lon)}" data-label="${esc(p.name || p.display_name)}"><span class="grow">${esc(p.display_name)}</span><span class="kind">Place</span></button>`).join('');
    box.classList.remove('hidden');
  }
  const suggestSoon = debounce(suggest, 450);

  function goPoint(point, label) {
    app.map.setTrack(null);
    app.map.setMarker(point);
    app.map.flyTo(point, 14);
    app.openList({ kind: 'near', point, label: label || 'Lanes near this spot' });
  }

  function handle(text, sourceLabel) {
    const parsed = parseInput(text);
    app.state.pendingSource = sourceLabel || (['text', 'gmaps'].includes(parsed.kind) ? text.trim().slice(0, 200) : '');
    if (parsed.kind === 'text') return suggest(parsed.query);
    hide();
    if (parsed.points.length === 1) return goPoint(parsed.points[0], parsed.kind === 'gridref' ? `Lanes near ${text.trim().toUpperCase()}` : 'Lanes near this spot');
    app.map.setMarker(null);
    app.map.setTrack(parsed.points);
    app.map.fitPoints(parsed.points);
    app.openList({ kind: 'track', points: parsed.points, label: 'Lanes this route follows' });
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); handle(input.value); });
  input.addEventListener('input', () => {
    const v = input.value.trim();
    if (!v) return hide();
    if (parseInput(v).kind === 'text') suggestSoon(v); else hide();
  });
  input.addEventListener('paste', () => setTimeout(() => { if (parseInput(input.value).kind !== 'text') handle(input.value); }, 0));
  document.getElementById('search-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    if (!parseInput(text).points.length) toast('No route found in that file');
    else handle(text, `File: ${file.name}`);
    e.target.value = '';
  });
  box.addEventListener('click', (e) => {
    const l = e.target.closest('[data-lane]');
    if (l) { hide(); return app.openLane(l.dataset.lane, { fit: true, fromPaste: true }); }
    const p = e.target.closest('[data-place]');
    if (p) { hide(); const [lat, lon] = p.dataset.place.split(',').map(Number); goPoint({ lat, lon }, `Lanes near ${p.dataset.label}`); }
  });
  document.addEventListener('click', (e) => { if (!form.contains(e.target)) hide(); });

  document.getElementById('top-actions').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    if (b.classList.contains('active')) return app.panel.close();
    app.openView(b.dataset.view);
  });
}
