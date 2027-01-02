import { esc } from '../lib/util.js';
// Quick filter chips over the map. "Legal only" = confirmed lanes only.
export const DEFAULT_FILTERS = { green: true, amber: true, red: true, hideBoring: false, hidePaint: false, savedOnly: false, ford: 'any', weather: 'any', weatherDay: 0 };
import { weatherMatches } from '../lib/weather.js';

export function applyFilters(lanes, f, savedIds) {
  return lanes.filter((l) =>
    f[l.legal.status] &&
    !(f.hideBoring && l.boring?.boring) &&
    !(f.hidePaint && l.paintRisk === 'likely') &&
    !(f.savedOnly && !savedIds.has(l.id)) &&
    !(f.ford === 'only' && !l.ford) &&
    !(f.ford === 'avoid' && l.ford) &&
    weatherMatches(l.weather, f.weather));
}

// Main filters always show; the rest sit behind "More filters" to keep the map uncluttered.
const CHIPS = [
  { key: 'legalOnly', label: 'Legal only', title: 'Show only lanes confirmed open to a 4x4', main: true },
  { key: 'weather', label: 'weather', main: true },
  { key: 'more', label: 'more', main: true },
  { key: 'green', label: '<span class="dot green"></span> Confirmed' },
  { key: 'amber', label: '<span class="dot amber"></span> Check first' },
  { key: 'red', label: '<span class="dot red"></span> Closed' },
  { key: 'ford', label: 'ford' },
  { key: 'hidePaint', label: 'Avoid scratchy', toggle: true },
  { key: 'hideBoring', label: 'Hide boring', toggle: true },
  { key: 'savedOnly', label: '★ Saved', toggle: true },
];

export function createChips(root, app) {
  const f = app.state.filters;
  let showMore = false;
  function render() {
    const legalOnly = f.green && !f.amber && !f.red;
    const extraOn = (f.ford && f.ford !== 'any' ? 1 : 0) + (f.hidePaint ? 1 : 0) + (f.hideBoring ? 1 : 0) + (f.savedOnly ? 1 : 0) + (!legalOnly && (!f.green || !f.amber || !f.red) ? 1 : 0);
    root.innerHTML = CHIPS.filter((c) => c.main || showMore).map((c) => {
      let cls = '';
      if (c.key === 'more') return `<button type="button" data-chip="more" class="more-chip${extraOn ? ' on' : ''}" aria-expanded="${showMore}">${showMore ? 'Fewer filters ▴' : `More filters ▾${extraOn ? ` (${extraOn})` : ''}`}</button>`;
      if (c.key === 'ford') {
        const lab = { any: '💧 Fords: any', only: '💧 Fords only', avoid: '💧 Avoid fords' }[f.ford || 'any'];
        return `<button type="button" data-chip="ford" class="${f.ford && f.ford !== 'any' ? 'on' : ''}" title="Tap to switch: any / fords only / avoid fords">${lab}</button>`;
      }
      if (c.key === 'weather') {
        const lab = { any: '☁ Weather: any', snow: '❄ Snow likely', wet: '💧 Wet & muddy', dry: '☀ Dry' }[f.weather || 'any'];
        const days = Array.from({ length: 7 }, (_, i) => {
          const d = new Date(Date.now() + i * 864e5);
          return `<option value="${i}" ${i === (f.weatherDay || 0) ? 'selected' : ''}>${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}</option>`;
        }).join('');
        return `<button type="button" data-chip="weather" class="${f.weather && f.weather !== 'any' ? 'on' : ''}" title="Tap to switch: any / snow / wet & muddy / dry">${lab}</button><select class="chip-select" data-day aria-label="Drive day: legal status and weather" title="Drive day – lane status and weather are shown for this day">${days}</select>`;
      }
      if (c.key === 'legalOnly') { cls = legalOnly ? 'on' : ''; return `<button type="button" data-chip="legalOnly" class="${cls}" title="${esc(c.title)}" aria-pressed="${legalOnly}">${legalOnly ? '✓ ' : ''}Legal only</button>`; }
      else if (c.toggle) cls = f[c.key] ? 'on' : '';
      else cls = f[c.key] ? '' : 'off';
      return `<button type="button" data-chip="${c.key}" class="${cls}" title="${c.title || ''}">${c.label}</button>`;
    }).join('');
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]');
    if (!b) return;
    const k = b.dataset.chip;
    if (k === 'more') { showMore = !showMore; render(); return; }
    if (k === 'legalOnly') {
      const on = !(f.green && !f.amber && !f.red);
      Object.assign(f, on ? { green: true, amber: false, red: false } : { green: true, amber: true, red: true });
    } else if (k === 'weather') {
      f.weather = { any: 'snow', snow: 'wet', wet: 'dry', dry: 'any' }[f.weather || 'any'];
    } else if (k === 'ford') {
      f.ford = { any: 'only', only: 'avoid', avoid: 'any' }[f.ford || 'any'];
    } else f[k] = !f[k];
    app.saveSettings();
    render();
    app.redraw();
    app.emit('filters-changed');
  });
  root.addEventListener('change', (e) => {
    if (!e.target.matches('[data-day]')) return;
    f.weatherDay = Math.max(0, Math.min(6, Number(e.target.value) || 0));
    app.saveSettings();
    app.recompute(); // legal status for that day (seasonal closures) as well as the weather
    app.emit('filters-changed');
    if (['lane', 'list', 'plan'].includes(app.panel.view?.id)) app.refreshView();
  });
  render();
  return { render };
}
