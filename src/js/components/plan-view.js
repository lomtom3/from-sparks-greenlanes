// Plan a drive: start point, time budget, lanes (yours + suggested similar ones), road legs, nav links, GPX.
import { shareDrive } from './share-view.js';
import { postView } from './post-view.js';
import { wadingCheck, laneNeeds } from '../lib/parts.js';
import { partsView } from './parts-view.js';
import { esc, toast, laneTitle } from '../lib/util.js';
import { suggestLanes, autoFill, buildDrive, laneMinutes, googleLegUrl, wazeUrl, toGpx, driveWarnings } from '../lib/planner.js';
import { laneCard } from './list-view.js';
import { download } from './lane-view.js';
import { tilesForBbox, offlineTileUrls } from '../lib/offline.js';

const fmt = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };

export function planView(app) {
  const plan = app.state.plan;
  return {
    id: 'plan',
    title: 'Plan a drive',
    onClose() { app.state.pickingStart = false; },
    render(el) {
      const all = new Map(app.allLanes().map((l) => [l.id, l]));
      const lanes = plan.laneIds.map((id) => all.get(id) || plan.laneCache[id]).filter(Boolean);
      const anchor = lanes.find((l) => l.id === plan.anchorId) || lanes[0];
      const metaOf = (id) => app.store.get(id)?.meta || null;
      const sugg = anchor ? suggestLanes(anchor, [...all.values()].filter((l) => !plan.laneIds.includes(l.id)), {
        greenOnly: plan.greenOnly, avoidPaint: plan.avoidPaint, includeBoring: plan.includeBoring, metaOf, limit: 6, maxKm: 20,
      }) : [];
      const r = plan.result;
      const warn = driveWarnings(lanes);
      const acked = new Set(plan.ackIds || []);
      const allAcked = warn.check.every((l) => acked.has(l.id));
      const estLaneMin = lanes.reduce((t, l) => t + laneMinutes(l, app.state.settings.laneSpeedMph), 0);

      el.innerHTML = `
        ${!lanes.length ? `<div class="check-first">Start by picking a lane: tap one on the map (or search) and press <strong>Plan</strong>. Then add similar lanes nearby and build the route.</div>` : ''}

        <h3>Start from</h3>
        <div class="row">
          <span class="grow small">${plan.start ? `📍 ${esc(plan.start.label || `${plan.start.lat.toFixed(4)}, ${plan.start.lon.toFixed(4)}`)}` : '<span class="muted">Not set</span>'}</span>
          <button type="button" class="btn-secondary" data-act="here">My location</button>
          <button type="button" class="btn-secondary" data-act="pick">${app.state.pickingStart ? 'Tap the map…' : 'Pick on map'}</button>
        </div>

        <h3>Time: ${fmt(plan.budget)}</h3>
        <input class="range" type="range" min="60" max="360" step="15" value="${plan.budget}" data-budget aria-label="Time budget">
        <label class="check"><input type="checkbox" data-opt="greenOnly" ${plan.greenOnly ? 'checked' : ''}> Only suggest confirmed (green) lanes</label>
        <label class="check"><input type="checkbox" data-opt="avoidPaint" ${plan.avoidPaint ? 'checked' : ''}> Avoid likely paint-scratchers</label>
        <label class="check"><input type="checkbox" data-opt="includeBoring" ${plan.includeBoring ? 'checked' : ''}> Include boring lanes</label>
        <label class="check"><input type="checkbox" data-opt="loop" ${plan.loop ? 'checked' : ''}> Finish back at the start</label>

        <h3>Lanes in this drive (${lanes.length}) · about ${fmt(estLaneMin)} on lanes</h3>
        ${lanes.map((l, i) => `
          <div class="stop">
            <span class="num">${i + 1}</span>
            <span class="stop-main"><span class="stop-title"><span class="dot ${l.legal.status}"></span> ${esc(laneTitle(l))}</span>
              <span class="stop-meta">${l.lengthKm.toFixed(1)} km · ~${Math.round(laneMinutes(l, app.state.settings.laneSpeedMph))} min · ${esc(l.legal.status === 'green' ? 'confirmed' : l.legal.status === 'amber' ? 'check first' : 'CLOSED')}</span></span>
            <button type="button" data-up="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>▲</button>
            <button type="button" data-down="${i}" aria-label="Move down" ${i === lanes.length - 1 ? 'disabled' : ''}>▼</button>
            <button type="button" data-rm="${esc(l.id)}" aria-label="Remove">✕</button>
          </div>`).join('')}

        ${anchor ? `
          <div class="row mt">
            <button type="button" class="btn-secondary" data-act="autofill" ${plan.start ? '' : 'disabled title="Set a start point first"'}>Auto-fill to ${fmt(plan.budget)}</button>
            <button type="button" class="btn" data-act="build" ${plan.start ? '' : 'disabled title="Set a start point first"'}>Build route</button>
          </div>
          <h3>Similar lanes nearby</h3>
          ${sugg.length ? sugg.map((x) => `<div class="row">${laneCard(x.lane, { meta: metaOf(x.lane.id), extra: ` · ${x.km.toFixed(1)} km away` }).replace('class="lane-card"', 'class="lane-card grow"')}<button type="button" class="btn-secondary" data-add="${esc(x.lane.id)}">＋</button></div>`).join('')
            : '<p class="empty">No similar lanes loaded nearby. Pan the map around this area (zoomed in) to load more, or untick the filters.</p>'}` : ''}

        ${lanes.some((l) => l.weather?.ford === 'danger') ? `<div class="warn-box danger"><strong>Flood warning near a ford on this drive:</strong> ${lanes.filter((l) => l.weather?.ford === 'danger').map((l) => esc(laneTitle(l))).join(', ')}. Do not attempt the ford – pick another lane or another day.</div>` : ''}
        ${lanes.some((l) => wadingCheck(l, app.state.settings)?.status === 'too-deep') ? `<div class="warn-box danger"><strong>Ford too deep for your vehicle:</strong> ${lanes.filter((l) => wadingCheck(l, app.state.settings)?.status === 'too-deep').map((l) => esc(laneTitle(l))).join(', ')}. Don't attempt it – swap the lane or pick another route. A snorkel alone doesn't make a deeper ford safe.</div>` : ''}
        ${lanes.some((l) => l.weather?.damageRisk) ? `<div class="warn-box"><strong>Soft lanes after heavy rain:</strong> ${lanes.filter((l) => l.weather?.damageRisk).map((l) => esc(laneTitle(l))).join(', ')} – high risk of damaging them. Consider swapping them out.</div>` : ''}
        ${warn.blocked.length ? `<div class="warn-box danger"><strong>Closed lanes in this drive:</strong><ul>${warn.blocked.map((l) => `<li>${esc(laneTitle(l))}</li>`).join('')}</ul>Remove them before driving.</div>` : ''}

        ${r ? `
          <h3>Your drive</h3>
          <div class="plan-summary">
            <div class="${r.totalMinutes > plan.budget ? 'over' : ''}"><strong>${fmt(r.totalMinutes)}</strong><span>total${r.estimated ? ' (est.)' : ''}</span></div>
            <div><strong>${r.laneKm.toFixed(1)} km</strong><span>on lanes</span></div>
            <div><strong>${r.roadKm.toFixed(0)} km</strong><span>on roads</span></div>
          </div>
          ${r.totalMinutes < plan.budget * 0.6 ? `<p class="small">That's ${fmt(plan.budget - r.totalMinutes)} under your time. Press <strong>Auto-fill</strong> to add more lanes${plan.greenOnly ? ', or untick "Only suggest confirmed lanes" if there aren\'t enough green ones nearby' : ''}.</p>` : ''}
          ${r.totalMinutes > plan.budget ? `<p class="small">That's ${fmt(r.totalMinutes - plan.budget)} over your time.${lanes.length > 1 ? ' <button type="button" class="btn-secondary" data-act="trim">Trim to fit</button>' : ' Allow more time or pick a closer start.'}</p>` : ''}
          ${r.estimated ? '<p class="small muted">Road routing was unavailable for some legs, so those times are straight-line estimates.</p>' : ''}
          ${warn.check.length ? `<div class="warn-box"><strong>Check these before you go:</strong><ul>${warn.check.map((l) => `<li>${esc(laneTitle(l))} – ${esc(l.legal.label)}</li>`).join('')}</ul>
              <label><input type="checkbox" data-ack ${allAcked ? 'checked' : ''}> I'll confirm these are legal and open before driving them</label></div>` : ''}
          ${allAcked && !warn.blocked.length ? `
            <h3>On the day</h3>
            ${r.legs.map((leg, i) => `
              <div class="leg">Leg ${i + 1}: ${leg.km.toFixed(1)} km road, ~${Math.round(leg.minutes)} min ${i < r.stops.length ? `→ start of ${esc(laneTitle(r.stops[i].lane))}` : '→ back to start'}
                <a href="${esc(googleLegUrl(leg.from, leg.to))}" target="_blank" rel="noopener">Google</a>
                <a href="${esc(wazeUrl(leg.to))}" target="_blank" rel="noopener">Waze</a></div>`).join('')}
            <div class="row mt">
              <button type="button" class="btn-secondary" data-act="gpx">Download GPX</button>
              <input class="grow" style="min-width:120px;font:inherit;padding:.45rem;border:2px solid #D9CBA4;border-radius:8px" data-name value="${esc(plan.name || '')}" placeholder="Name this drive">
              <button type="button" class="btn" data-act="savedrive">Save drive</button>
              <button type="button" class="btn-secondary" data-act="share">Share drive</button>
              <button type="button" class="btn-secondary" data-act="post">Write journal post</button>
            </div>
            <div class="row mt"><button type="button" class="btn-secondary" data-act="offline" ${app.hosted ? '' : 'disabled title="Works once the app is hosted online"'}>Download maps for this drive</button>
              <span class="small muted">${app.hosted ? 'Road map and council data for this area, for places with no signal. Your planned lanes are already saved.' : 'Available when the app is hosted online.'}</span></div>` : ''}
        ` : ''}
        ${lanes.length ? '<p class="mt"><button type="button" class="btn-danger" data-act="clear">Clear plan</button></p>' : ''}`;

      const set = (patch) => { Object.assign(plan, patch); app.savePlan(); app.panel.refresh(); };
      el.querySelector('[data-budget]').addEventListener('input', (e) => {
        plan.budget = +e.target.value;
        el.querySelector('h3:nth-of-type(2)').textContent = `Time: ${fmt(plan.budget)}`;
      });
      el.querySelector('[data-budget]').addEventListener('change', () => set({ result: null }));
      el.querySelectorAll('[data-opt]').forEach((c) => c.addEventListener('change', () => { set({ [c.dataset.opt]: c.checked, result: null }); app.map.setDrive(null); }));
      el.querySelector('[data-ack]')?.addEventListener('change', (e) => set({ ackIds: e.target.checked ? warn.check.map((l) => l.id) : [] }));
      el.querySelector('[data-name]')?.addEventListener('input', (e) => { plan.name = e.target.value; });

      el.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const lane = e.target.closest('[data-lane]');
        if (lane) return app.openLane(lane.dataset.lane, { fit: true, push: true });
        if (b.dataset.add) return app.addToPlan(b.dataset.add, { stay: true });
        if (b.dataset.rm) return app.removeFromPlan(b.dataset.rm);
        if (b.dataset.up || b.dataset.down) {
          const i = +(b.dataset.up ?? b.dataset.down);
          const j = b.dataset.up ? i - 1 : i + 1;
          const ids = [...plan.laneIds];
          [ids[i], ids[j]] = [ids[j], ids[i]];
          return set({ laneIds: ids, manualOrder: true, result: null });
        }
        switch (b.dataset.act) {
          case 'here':
            if (!navigator.geolocation) return toast('Location isn\'t available in this browser');
            navigator.geolocation.getCurrentPosition(
              (p) => { app.setStart({ lat: p.coords.latitude, lon: p.coords.longitude, label: 'My location' }); },
              () => toast('Couldn\'t get your location – pick on the map instead'), { enableHighAccuracy: true, timeout: 10000 });
            break;
          case 'pick':
            app.state.pickingStart = true; toast('Tap the map where you\'ll start'); app.panel.refresh(); app.panel.peek();
            break;
          case 'autofill': {
            const chosen = autoFill(plan.start, anchor, [...all.values()].filter((l) => !plan.laneIds.includes(l.id) || l.id === anchor.id), {
              existing: lanes.filter((l) => l.id !== anchor.id),
              budgetMin: plan.budget, mph: app.state.settings.laneSpeedMph, greenOnly: plan.greenOnly, avoidPaint: plan.avoidPaint, includeBoring: plan.includeBoring, metaOf, maxKm: 20,
            });
            const extra = lanes.filter((l) => l.id !== anchor.id).map((l) => l.id);
            const ids = [...new Set([anchor.id, ...extra, ...chosen.map((l) => l.id)])];
            chosen.forEach((l) => { plan.laneCache[l.id] = { id: l.id, name: l.name, ref: l.ref, coords: l.coords, tags: l.tags }; });
            const added = ids.filter((x) => !plan.laneIds.includes(x)).length;
            const greenNearby = [...all.values()].some((l) => l.legal.status === 'green');
            if (!added && plan.greenOnly && !greenNearby) {
              toast('No confirmed (green) lanes nearby – untick "Only suggest confirmed lanes" to include check-first lanes', 6000);
            } else toast(added ? `Added ${added} lane${added > 1 ? 's' : ''}` : 'No more lanes fit – try more time or untick a filter');
            set({ laneIds: ids, result: null, manualOrder: false });
            break;
          }
          case 'build': {
            b.disabled = true; b.textContent = 'Routing…';
            const res = await buildDrive({ start: plan.start, lanes, mph: app.state.settings.laneSpeedMph, loop: plan.loop, keepOrder: plan.manualOrder });
            plan.result = res;
            if (!plan.manualOrder) plan.laneIds = res.stops.map((s) => s.lane.id);
            app.map.setDrive(res);
            app.map.fitCoords([...res.legs.flatMap((l) => l.coords), ...res.stops.flatMap((s) => s.coords)]);
            app.savePlan();
            app.panel.refresh();
            break;
          }
          case 'gpx':
            download(`${(plan.name || 'greenlanes-drive').replace(/[^A-Za-z0-9 _.-]/g, '').trim().replace(/\s+/g, '-') || 'drive'}.gpx`, toGpx({ ...r, name: plan.name || 'GreenLanes drive' }));
            break;
          case 'savedrive': {
            const s = app.drives.save({ name: plan.name || `Drive ${new Date().toLocaleDateString('en-GB')}`, start: plan.start, laneIds: plan.laneIds, lanes, budget: plan.budget });
            toast(s.ok ? 'Drive saved' : s.error || 'Couldn\'t save the drive');
            app.emit('saved-changed');
            break;
          }
          case 'parts': {
            const seen = new Set();
            const needs = lanes.flatMap((l) => laneNeeds(l, app.state.settings)).filter((n) => !seen.has(n.kind) && seen.add(n.kind));
            app.panel.open(partsView(app, needs), { push: true });
            break;
          }
          case 'post':
            app.panel.open(postView(app, { name: plan.name || '', start: plan.start, laneIds: plan.laneIds, lanes, budget: plan.budget }, r), { push: true });
            break;
          case 'share':
            shareDrive(app, { name: plan.name || 'GreenLanes drive', start: plan.start, laneIds: plan.laneIds, lanes, budget: plan.budget });
            break;
          case 'trim': {
            // Drop lanes from the end of the drive (never the first one you chose) until it fits, then rebuild.
            b.disabled = true; b.textContent = 'Trimming…';
            let ids = [...plan.laneIds];
            let res = r;
            while (ids.length > 1 && res.totalMinutes > plan.budget) {
              const order = res.stops.map((s) => s.lane.id);
              const drop = [...order].reverse().find((id) => id !== anchor.id);
              ids = ids.filter((id) => id !== drop);
              const keep = ids.map((id) => all.get(id) || plan.laneCache[id]).filter(Boolean);
              res = await buildDrive({ start: plan.start, lanes: keep, mph: app.state.settings.laneSpeedMph, loop: plan.loop, keepOrder: plan.manualOrder });
            }
            ids.forEach((id) => { if (!plan.laneIds.includes(id)) delete plan.laneCache[id]; });
            plan.laneIds = plan.manualOrder ? ids : res.stops.map((s) => s.lane.id);
            plan.result = res;
            app.map.setDrive(res);
            app.savePlan();
            toast(res.totalMinutes > plan.budget ? 'Still over – try a closer start or more time' : 'Trimmed to fit your time');
            app.panel.refresh();
            break;
          }
          case 'offline': {
            const pts = [...r.legs.flatMap((l) => l.coords), ...r.stops.flatMap((s) => s.coords)];
            const lats = pts.map((p) => p[1]), lons = pts.map((p) => p[0]);
            const pad = 0.02;
            const bbox = { s: Math.min(...lats) - pad, n: Math.max(...lats) + pad, w: Math.min(...lons) - pad, e: Math.max(...lons) + pad };
            b.disabled = true;
            try {
              const style = await (await fetch('https://tiles.openfreemap.org/styles/liberty')).json();
              const src = Object.values(style.sources).find((x) => x.type === 'vector');
              const tj = src.url ? await (await fetch(src.url)).json() : src;
              // Lowest zooms first; zoom 15 only if the area is small enough to stay under the limit.
              let tiles = tilesForBbox(bbox, 9, 15, 100000);
              const maxZ = tiles.length > 2500 ? 14 : 15;
              tiles = tiles.filter((t) => t.z <= maxZ).slice(0, 2500);
              const urls = offlineTileUrls(tj.tiles[0], tiles);
              const council = (app.officialMeta?.tiles || []).filter((k) => {
                const [lon, lat] = k.split('_').map(Number);
                return lon <= bbox.e && lon + 0.5 >= bbox.w && lat <= bbox.n && lat + 0.5 >= bbox.s;
              }).map((k) => `data/official/tiles/${k}.js`);
              const all = [...council, ...urls];
              let ok = 0, failed = 0;
              for (let i = 0; i < all.length; i += 6) {
                await Promise.all(all.slice(i, i + 6).map((u) => fetch(u).then((res) => { if (res.ok) ok++; else failed++; }).catch(() => { failed++; })));
                b.textContent = `Downloading… ${Math.round(((ok + failed) / all.length) * 100)}%`;
              }
              const zoomNote = maxZ < 15 ? ' (large area, so the closest zoom level was skipped)' : '';
              toast(failed ? `Saved ${ok} of ${all.length} – ${failed} failed. Try again with signal.` : `Saved maps and council data for this drive${zoomNote}`, 6000);
              b.textContent = failed ? 'Partly downloaded – retry' : 'Maps downloaded ✓';
              b.disabled = !failed;
            } catch {
              toast('Couldn\'t download the maps – check your connection'); b.disabled = false;
            }
            break;
          }
          case 'clear':
            if (window.confirm('Clear this plan?')) app.clearPlan();
            break;
          default:
        }
      });
    },
  };
}
