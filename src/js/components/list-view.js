// Lanes in this area (or near a pasted spot / along a pasted track), nearest first.
import { esc, km2mi, laneTitle } from '../lib/util.js';
import { lanesNearPoint, lanesAlongTrack, distToLaneM } from '../lib/geo.js';
import { difficulty, interestScore } from '../lib/attributes.js';
import { applyFilters } from './chips.js';

export function laneCard(lane, { meta = null, extra = '' } = {}) {
  const d = difficulty(lane.tags || {});
  return `<button type="button" class="lane-card" data-lane="${esc(lane.id)}">
    <span class="dot ${({ green: 'green', amber: 'amber', red: 'red' })[lane.legal.status] || 'amber'}"></span>
    <span class="card-main">
      <span class="card-title">${esc(laneTitle(lane))}</span>
      <span class="card-meta">${lane.lengthKm.toFixed(1)} km · ${km2mi(lane.lengthKm).toFixed(1)} mi${d.level !== 'Unknown' ? ' · ' + esc(d.level) : ''} · interest ${interestScore(lane, meta?.rating).score}${lane.ford ? ' · ford' : ''}${lane.boring?.boring ? ' · boring' : ''}${extra}</span>
      ${meta?.rating ? `<span class="stars">${'★'.repeat(Math.max(0, Math.min(5, Math.floor(Number(meta.rating) || 0))))}</span>` : ''}
      ${meta?.notes ? `<span class="card-notes">${esc(meta.notes.slice(0, 90))}</span>` : ''}
    </span>
  </button>`;
}

/** mode: {kind:'area'} | {kind:'near', point, label} | {kind:'track', points, label} */
export function listView(app, mode = { kind: 'area' }) {
  let sort = 'near';
  return {
    id: 'list',
    title: mode.kind === 'area' ? 'Lanes in this area' : mode.label || 'Lanes',
    render(el) {
      const savedIds = new Set(app.store.list().map((x) => x.lane.id));
      let lanes = applyFilters(app.allLanes(), app.state.filters, savedIds);
      let items;
      if (mode.kind === 'near') items = lanesNearPoint(lanes, mode.point, 2000);
      else if (mode.kind === 'track') items = lanesAlongTrack(lanes, mode.points, 50).map((lane) => ({ lane, distM: 0 }));
      else {
        const b = app.map.bbox();
        const c = app.map.center();
        lanes = lanes.filter((l) => l.coords.some(([lon, lat]) => lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e));
        items = lanes.map((lane) => ({ lane, distM: distToLaneM(c.lat, c.lon, lane.coords) }));
      }
      const rank = { green: 0, amber: 1, red: 2 };
      if (sort === 'near') items.sort((a, b) => a.distM - b.distM);
      if (sort === 'legal') items.sort((a, b) => rank[a.lane.legal.status] - rank[b.lane.legal.status] || a.distM - b.distM);
      if (sort === 'long') items.sort((a, b) => b.lane.lengthKm - a.lane.lengthKm);
      if (sort === 'interest') {
        const sc = new Map(items.map((x) => [x.lane.id, interestScore(x.lane, app.store.get(x.lane.id)?.meta?.rating).score]));
        // Interesting AND usable: closed lanes drop to the bottom whatever their score.
        items.sort((a, b) => (a.lane.legal.status === 'red') - (b.lane.legal.status === 'red') || sc.get(b.lane.id) - sc.get(a.lane.id));
      }
      const counts = items.reduce((a, x) => ((a[x.lane.legal.status] += 1), a), { green: 0, amber: 0, red: 0 });

      el.innerHTML = `
        ${mode.kind === 'area' ? '<button type="button" class="btn-secondary top10-btn" data-top10>★ Top 10 lanes in England &amp; Wales</button>' : ''}
        <div class="list-tools">
          <span class="grow small"><span class="dot green"></span> ${counts.green} &nbsp;<span class="dot amber"></span> ${counts.amber} &nbsp;<span class="dot red"></span> ${counts.red}</span>
          <select data-sort aria-label="Sort">
            <option value="near" ${sort === 'near' ? 'selected' : ''}>Nearest</option>
            <option value="legal" ${sort === 'legal' ? 'selected' : ''}>Legal first</option>
            <option value="long" ${sort === 'long' ? 'selected' : ''}>Longest</option>
            <option value="interest" ${sort === 'interest' ? 'selected' : ''}>Most interesting</option>
          </select>
        </div>
        ${app.map.zoom() < 11 && mode.kind === 'area' ? '<p class="empty">Zoom in to load lanes for this area.</p>' : ''}
        ${items.length ? '' : app.state.loadingLanes ? '<p class="empty">Loading lanes…</p>' : app.map.zoom() < 11 ? '<p class="empty">Zoom in closer to load lanes.</p>' : '<p class="empty">No lanes here with the current filters. Try <strong>More filters</strong> above the map, or move the map.</p>'}
        ${items.slice(0, 80).map((x) => laneCard(x.lane, { meta: app.store.get(x.lane.id)?.meta, extra: mode.kind === 'near' ? ` · ${Math.round(x.distM)} m away` : '' })).join('')}
        ${mode.kind !== 'area' ? '<p class="muted small">Pick the right one, check it on satellite/Street View, then save it.</p>' : ''}`;
      el.querySelector('[data-sort]').addEventListener('change', (e) => { sort = e.target.value; app.panel.refresh(); });
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-top10]')) return app.panel.open(top10View(app), { push: true });
        const b = e.target.closest('[data-lane]');
        if (b) app.openLane(b.dataset.lane, { fit: true, push: true, fromPaste: mode.kind !== 'area' });
      });
    },
  };
}

/** The Top 10 most popular lanes, from public videos and articles; tap to fly there. */
export function top10View(app) {
  return {
    id: 'top10',
    title: 'Top 10 lanes in England & Wales',
    render(el) {
      const t = app.top10;
      if (!t) { el.innerHTML = '<p class="empty">The Top 10 is being researched – check back soon.</p>'; return; }
      el.innerHTML = `
        <p class="small">Ranked by how popular they are in public videos and articles${t.updated ? ` (updated ${esc(t.updated)})` : ''}. Popular doesn't mean open: tap one to see its status on the map today.</p>
        ${t.lanes.map((l) => `
          <div class="top10-item">
            <button type="button" class="top10-go" data-go="${l.rank - 1}"><span class="rank">${l.rank}</span><span><strong>${esc(l.name)}</strong><span class="small muted">${esc(l.area)}</span></span></button>
            ${l.why ? `<p class="small">${esc(l.why)}</p>` : ''}
            ${l.status ? `<p class="small check-first">${esc(l.status)}</p>` : ''}
            ${l.sources.length ? `<p class="small">${l.sources.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow">source ${i + 1}</a>`).join(' · ')}</p>` : ''}
          </div>`).join('')}`;
      el.addEventListener('click', (e) => {
        const g = e.target.closest('[data-go]');
        if (!g) return;
        const l = t.lanes[+g.dataset.go];
        app.map.map.flyTo({ center: [l.lon, l.lat], zoom: 14 });
        if (window.matchMedia('(max-width: 720px)').matches) app.panel.peek();
      });
    },
  };
}
