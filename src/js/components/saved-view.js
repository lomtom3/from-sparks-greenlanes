// Saved lanes and saved drives.
import { esc } from '../lib/util.js';
import { laneCard } from './list-view.js';
import { shareDrive } from './share-view.js';

export function savedView(app, tab = 'lanes') {
  return {
    id: 'saved',
    title: 'Saved',
    render(el) {
      const live = new Map(app.allLanes().map((l) => [l.id, l]));
      const items = app.store.list();
      const drives = app.drives.list();
      el.innerHTML = `
        <div class="section-tabs">
          <button type="button" data-tab="lanes" class="${tab === 'lanes' ? 'active' : ''}">Lanes (${items.length})</button>
          <button type="button" data-tab="drives" class="${tab === 'drives' ? 'active' : ''}">Drives (${drives.length})</button>
        </div>
        ${tab === 'lanes'
          ? (items.length ? items.map(({ lane, meta }) => laneCard(live.get(lane.id) || lane, { meta })).join('') : '<p class="empty">No saved lanes yet. Tap a lane on the map and press ★ Save.</p>')
          : (drives.length ? drives.map((d) => `
              <div class="lane-card" style="cursor:default">
                <span class="card-main"><span class="card-title">${esc(d.name)}</span>
                <span class="card-meta">${d.laneIds.length} lanes · ${Math.round(d.budget / 60 * 10) / 10} h plan · ${esc(d.savedAt.slice(0, 10))}</span></span>
                <button type="button" class="btn-secondary" data-open="${esc(d.id)}">Open</button>
                <button type="button" class="btn-secondary" data-share="${esc(d.id)}">Share</button>
                <button type="button" class="icon-btn" data-del="${esc(d.id)}" aria-label="Delete drive">×</button>
              </div>`).join('') : '<p class="empty">No saved drives yet. Build one in Plan.</p>')}
        <p class="muted small mt">Saved lanes and drives live in this browser. Export a backup in Settings now and then.</p>`;
      el.addEventListener('click', (e) => {
        const t = e.target.closest('[data-tab]');
        if (t) return app.panel.open(savedView(app, t.dataset.tab));
        const l = e.target.closest('[data-lane]');
        if (l) return app.openLane(l.dataset.lane, { fit: true, push: true });
        const o = e.target.closest('[data-open]');
        if (o) return app.loadDrive(o.dataset.open);
        const sh = e.target.closest('[data-share]');
        if (sh) { const dr = app.drives.get(sh.dataset.share); if (dr) shareDrive(app, dr); return; }
        const d = e.target.closest('[data-del]');
        if (d && window.confirm('Delete this saved drive?')) { app.drives.remove(d.dataset.del); app.panel.refresh(); }
      });
    },
  };
}
