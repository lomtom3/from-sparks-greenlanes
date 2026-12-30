// Quick filter chips over the map. "Legal only" = confirmed lanes only.
export const DEFAULT_FILTERS = { green: true, amber: true, red: true, hideBoring: false, hidePaint: false, savedOnly: false, ford: 'any' };

export function applyFilters(lanes, f, savedIds) {
  return lanes.filter((l) =>
    f[l.legal.status] &&
    !(f.hideBoring && l.boring?.boring) &&
    !(f.hidePaint && l.paintRisk === 'likely') &&
    !(f.savedOnly && !savedIds.has(l.id)) &&
    !(f.ford === 'only' && !l.ford) &&
    !(f.ford === 'avoid' && l.ford));
}

const CHIPS = [
  { key: 'legalOnly', label: '✓ Legal only', title: 'Show only lanes confirmed open to a 4x4' },
  { key: 'green', label: '<span class="dot green"></span> Confirmed' },
  { key: 'amber', label: '<span class="dot amber"></span> Check first' },
  { key: 'red', label: '<span class="dot red"></span> Closed' },
  { key: 'hideBoring', label: 'Hide boring', toggle: true },
  { key: 'hidePaint', label: 'Avoid scratchy', toggle: true },
  { key: 'ford', label: 'ford' },
  { key: 'savedOnly', label: '★ Saved', toggle: true },
];

export function createChips(root, app) {
  const f = app.state.filters;
  function render() {
    const legalOnly = f.green && !f.amber && !f.red;
    root.innerHTML = CHIPS.map((c) => {
      let cls = '';
      if (c.key === 'ford') {
        const lab = { any: '💧 Fords: any', only: '💧 Fords only', avoid: '💧 Avoid fords' }[f.ford || 'any'];
        return `<button type="button" data-chip="ford" class="${f.ford && f.ford !== 'any' ? 'on' : ''}" title="Tap to switch: any / fords only / avoid fords">${lab}</button>`;
      }
      if (c.key === 'legalOnly') cls = legalOnly ? 'on' : '';
      else if (c.toggle) cls = f[c.key] ? 'on' : '';
      else cls = f[c.key] ? '' : 'off';
      return `<button type="button" data-chip="${c.key}" class="${cls}" title="${c.title || ''}">${c.label}</button>`;
    }).join('');
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]');
    if (!b) return;
    const k = b.dataset.chip;
    if (k === 'legalOnly') {
      const on = !(f.green && !f.amber && !f.red);
      Object.assign(f, on ? { green: true, amber: false, red: false } : { green: true, amber: true, red: true });
    } else if (k === 'ford') {
      f.ford = { any: 'only', only: 'avoid', avoid: 'any' }[f.ford || 'any'];
    } else f[k] = !f[k];
    app.saveSettings();
    render();
    app.redraw();
    app.emit('filters-changed');
  });
  render();
  return { render };
}
