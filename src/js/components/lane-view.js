// Lane detail: legal status first, then actions (Plan, Save, Navigate), character, links, TROs and your notes.
import { esc, km2mi, links, needsRecheck, toast, laneTitle } from '../lib/util.js';
import { midpoint } from '../lib/geo.js';
import { STATUS_TEXT } from '../lib/legal.js';
import { difficulty, capability, interestScore, CAPABILITY_CHOICES } from '../lib/attributes.js';
import { toGpx, wazeUrl, googleLegUrl } from '../lib/planner.js';
import { savePhoto, getPhotoUrl, deletePhoto } from '../lib/photos.js';
import { videosForLane } from '../lib/videos.js';
import { wadingCheck, laneNeeds } from '../lib/parts.js';
import { partsView } from './parts-view.js';

const CHECKS = {
  green: 'Confirmed in council data. TRO data here is incomplete – still look for closure signs on site.',
  amber: 'Before you drive this: check the council Definitive Map / List of Streets, check for TROs and seasonal closures, and look for signs on site.',
  red: 'Don\'t drive this lane in your 4x4. Treat it as closed unless the council confirms otherwise.',
};

function stars(n) {
  return [1, 2, 3, 4, 5].map((i) => `<button type="button" data-rate="${i}" class="${i <= n ? 'on' : ''}" aria-label="${i} stars">★</button>`).join('');
}

export function download(name, text, type = 'application/gpx+xml') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const safeName = (s) => String(s || 'lane').replace(/[^A-Za-z0-9 _.-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'lane';

export function laneView(app, lane, { fromPaste = false } = {}) {
  return {
    id: 'lane',
    title: laneTitle(lane),
    render(el) {
      const saved = app.store.get(lane.id);
      const meta = saved?.meta || { notes: '', source: fromPaste ? app.state.pendingSource || '' : '', videoUrl: '', rating: 0, tags: [], checkedOn: '' };
      const mid = midpoint(lane.coords);
      const start = { lat: lane.coords[0][1], lon: lane.coords[0][0] };
      const end = { lat: lane.coords.at(-1)[1], lon: lane.coords.at(-1)[0] };
      const L = links(mid.lat, mid.lon, lane.id.startsWith('way/') ? lane.id : null);
      const t = lane.tags || {};
      const s = lane.legal.status;
      const diff = difficulty(t);
      const cap = capability(t, lane.report);
      const interest = interestScore(lane, meta.rating);
      const inPlan = app.state.plan.laneIds.includes(lane.id);
      const here = app.state.plan.start || app.state.lastPosition;
      const vids = videosForLane(lane, app.videos || []);
      const wade = wadingCheck(lane, app.state.settings);
      const needs = laneNeeds(lane, app.state.settings);

      el.innerHTML = `
        <div class="lane-head">
          <div class="lane-sub">${esc(String(lane.ref || 'No route ref recorded').replace(/\|/g, ' '))}${lane.official && /[A-Za-z]{3,}/.test(lane.official.parish || '') ? ` · ${esc(lane.official.parish)}` : ''}${lane.official ? ` · ${esc((app.officialMeta?.authorities?.[lane.official.authority]?.name) || lane.official.authority)}` : ''} · ${lane.lengthKm.toFixed(1)} km / ${km2mi(lane.lengthKm).toFixed(1)} mi</div>
          <div class="badges">
            <span class="chip diff-${diff.level}" title="Estimated from map data">${diff.level === 'Unknown' ? 'Difficulty unknown' : esc(diff.level)}</span>
            <span class="chip cap-${cap.code}" title="${cap.estimated ? 'Estimated from map data – add your own in the report below' : 'From your report'}">${esc(cap.label)}${cap.estimated && cap.code !== 'unknown' ? ' (est.)' : ''}</span>
            <span class="chip" title="${esc(interest.why.join(', ') || 'Nothing stands out in the map data')}">Interest ${interest.score}/100</span>
            ${lane.boring?.boring ? '<span class="chip boring">Boring – basically a road</span>' : ''}
            ${lane.ford ? `<span class="chip ford">Ford${lane.report?.fordDepthCm ? ` ~${lane.report.fordDepthCm} cm` : ''}</span>` : ''}
            ${lane.report ? `<span class="chip">Your report ${esc(lane.report.date)}</span>` : ''}
            ${lane.paintRisk === 'likely' ? '<span class="chip paint-likely">Paint risk: likely</span>' : ''}
            ${lane.paintRisk === 'possible' ? '<span class="chip paint-possible">Paint risk: possible</span>' : ''}
            ${saved ? '<span class="chip">★ Saved</span>' : ''}
            ${saved && needsRecheck(meta.checkedOn) ? '<span class="chip recheck">Recheck status</span>' : ''}
          </div>
        </div>

        <div class="status-block ${s}">
          <div class="status-title">${esc(STATUS_TEXT[s])}</div>
          <div class="status-label">${esc(lane.legal.label)}</div>
          <ul>${lane.legal.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
        </div>
        <div class="check-first">${esc(CHECKS[s])}</div>
        ${lane.weather ? `
          <h3>Conditions ${esc(new Date(lane.weather.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }))}</h3>
          <div class="badges">
            ${lane.weather.ford === 'danger' ? '<span class="chip wx-danger">⚠ Ford: do not attempt</span>' : ''}
            ${lane.weather.snow ? `<span class="chip wx-snow">❄ Snow ~${esc(lane.weather.snowCm)} cm</span>` : ''}
            ${lane.weather.kind === 'wet' ? `<span class="chip wx-wet">💧 Wet – ${esc(lane.weather.wetMm)} mm rain</span>` : ''}
            ${lane.weather.kind === 'dry' ? '<span class="chip">☀ Dry spell</span>' : ''}
            ${lane.weather.damageRisk ? '<span class="chip wx-danger">Lane damage risk</span>' : ''}
          </div>
          ${lane.weather.notes.length ? `<ul class="small">${lane.weather.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <p class="muted small">Forecast from Open-Meteo${lane.ford ? '; flood warnings from the Environment Agency (England only)' : ''}. Weather never changes whether a lane is legal. Change the day with the date box above the map.</p>` : ''}

        <div class="action-row">
          <button type="button" class="primary" data-act="plan" ${s === 'red' ? 'disabled title="Closed lanes can\'t be added to a drive"' : ''}><span class="ico">⟲</span>${inPlan ? 'In plan' : 'Plan'}</button>
          <button type="button" class="${saved ? 'saved' : ''}" data-act="save"><span class="ico">★</span>${saved ? 'Saved' : 'Save'}</button>
          ${s === 'red' ? '<button type="button" disabled title="Closed lane"><span class="ico">⛔</span>Closed</button><button type="button" disabled><span class="ico">⛔</span>No nav</button>' : `
          <a href="${esc(here ? googleLegUrl(here, start) : links(start.lat, start.lon).googleNav)}" target="_blank" rel="noopener"><span class="ico">➤</span>Google</a>
          <a href="${esc(wazeUrl(start))}" target="_blank" rel="noopener"><span class="ico">➤</span>Waze</a>`}
        </div>

        <h3>Look &amp; check</h3>
        <div class="links">
          <a href="${L.satellite}" target="_blank" rel="noopener">Satellite</a>
          <a href="${L.streetView}" target="_blank" rel="noopener">Street View</a>
          <a href="${L.councilData}" target="_blank" rel="noopener">Council RoW map</a>
          <a href="${L.findCouncil}" target="_blank" rel="noopener">Find council</a>
          <a href="${L.osm}" target="_blank" rel="noopener">Map record</a>
          <button type="button" data-act="gpx">GPX</button>
          <a href="${esc(links(end.lat, end.lon).wazeNav)}" target="_blank" rel="noopener">Waze → other end</a>
        </div>

        ${lane.ford ? '<p class="small muted">Flood warnings shown here cover England only (Environment Agency). In Wales check Natural Resources Wales flood warnings before any ford.</p>' : ''}
        ${wade ? `<div class="${wade.status === 'too-deep' ? 'warn-box danger' : wade.status === 'tight' ? 'warn-box' : 'muted small'}"><strong>Ford:</strong> ${esc(wade.message)}</div>` : ''}
        ${needs.length ? `<button type="button" class="btn-secondary mt" data-act="parts">Parts that help on this lane</button>` : ''}

        ${(() => { const d = vids.map((v) => v.published).filter(Boolean).sort().pop(); return d ? `<p class="small"><strong>Last filmed being driven:</strong> ${esc(new Date(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))} – evidence it was passable then, not proof it's open or legal now.</p>` : ''; })()}
        ${vids.length ? `<h3>Videos &amp; write-ups</h3>${vids.slice(0, 8).map((v) => `
          <a class="video-item" href="${esc(v.url)}" target="_blank" rel="noopener nofollow">
            ${v.youtubeId ? `<img src="https://i.ytimg.com/vi/${esc(v.youtubeId)}/mqdefault.jpg" alt="" loading="lazy">` : '<span class="video-noimg">✎</span>'}
            <span><strong>${esc(v.title)}</strong><span class="small muted">${esc(v.channel)}${v.published ? ' · ' + esc(v.published) : ''}</span>${v.summary ? `<span class="small">${esc(v.summary)}</span>` : ''}</span>
          </a>`).join('')}<p class="muted small">Filmed by others on the day – conditions and legal status may have changed since.</p>` : ''}

        ${lane.tros?.length ? `<h3>TROs found</h3>${lane.tros.map((tr) => `
          <div class="tro-item">${esc(tr.name)} – ${esc(tr.type)}${tr.season ? ' (' + esc(tr.season) + ')' : ''}${tr.applies_to ? ', ' + esc(tr.applies_to) : ''}
          ${tr.source_url ? ` <a href="${esc(tr.source_url)}" target="_blank" rel="noopener">source</a>` : ''}
          ${tr.verified ? '' : ' <span class="chip">unverified</span>'}</div>`).join('')}` : ''}

        <h3>The lane</h3>
        <dl class="facts">
          <dt>Surface</dt><dd>${esc(t.surface || 'not recorded')}</dd>
          <dt>Track grade</dt><dd>${esc(t.tracktype ? t.tracktype.replace('grade', 'grade ') + ' (1 smooth – 5 soft)' : 'not recorded')}</dd>
          <dt>Width</dt><dd>${esc(t.width ? t.width + ' m' : 'not recorded')}</dd>
          ${t.maxheight ? `<dt>Height limit</dt><dd>${esc(t.maxheight)}</dd>` : ''}
          ${t.maxweight ? `<dt>Weight limit</dt><dd>${esc(t.maxweight)}</dd>` : ''}
          ${t.maxlength ? `<dt>Length limit</dt><dd>${esc(t.maxlength)}</dd>` : ''}
          <dt>Your time</dt><dd>${lane.learnedMinutes ? `${Math.round(lane.learnedMinutes)} min (from your recorded drives)` : 'not driven yet'}</dd>
          <dt>Council record</dt><dd>${lane.official ? `${esc(String(lane.official.name).replace(/\|/g, ' '))} (data ${esc(lane.official.dataDate || 'undated')})` : 'none matched'}</dd>
        </dl>
        <p class="muted small">Difficulty, "boring" and paint risk are estimates from map data – check satellite and Street View.</p>

        <h3>Report what you found</h3>
        <form data-report>
          <p class="muted small">Your measurements count as evidence: if a gap, bridge or limit is too small for your vehicle, the lane turns red for you. Add photos to back them up.</p>
          <div class="report-grid">
            <div class="field"><label>Narrowest width (m)</label><input type="number" step="0.01" min="0.5" max="10" name="minWidth" value="${esc(lane.report?.minWidth ?? '')}" placeholder="e.g. 2.10"></div>
            <div class="field"><label>Height limit (m)</label><input type="number" step="0.01" min="0.5" max="10" name="maxHeight" value="${esc(lane.report?.maxHeight ?? '')}" placeholder="low branches, bridge"></div>
            <div class="field"><label>Weight limit (t)</label><input type="number" step="0.1" min="0.1" max="50" name="maxWeight" value="${esc(lane.report?.maxWeight ?? '')}" placeholder="weak bridge"></div>
            <div class="field"><label>Ford depth (cm)</label><input type="number" step="1" min="1" max="300" name="fordDepthCm" value="${esc(lane.report?.fordDepthCm ?? '')}" placeholder="if there's a ford"></div>
          </div>
          <div class="field"><label>Vehicle it needs</label><select name="capability"><option value="">Not sure</option>${CAPABILITY_CHOICES.map(([c, l]) => `<option value="${c}" ${lane.report?.capability === c ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
          <label class="check"><input type="checkbox" name="scratchy" ${lane.report?.scratchy ? 'checked' : ''}> Scratchy / overgrown – paint damage likely</label>
          <label class="check"><input type="checkbox" name="ford" ${lane.report?.ford ? 'checked' : ''}> Has a ford / water splash</label>
          <div class="field"><label>What you saw</label><textarea name="rnotes" placeholder="Narrow gap between gateposts at the north end…">${esc(lane.report?.notes || '')}</textarea></div>
          <div class="photos" data-photos></div>
          <div class="row">
            <label class="btn-secondary">📷 Add photos<input type="file" accept="image/*" capture="environment" multiple hidden data-photo-input></label>
            <button class="btn" type="submit">Save report</button>
            ${lane.report ? '<button class="btn-danger" type="button" data-act="delreport">Delete report</button>' : ''}
          </div>
        </form>

        <h3>${saved ? 'Your notes' : 'Save with notes'}</h3>
        <form data-save>
          <div class="field"><label>Notes</label><textarea name="notes" placeholder="Deep ruts after rain, great view at the top…">${esc(meta.notes)}</textarea></div>
          <div class="field"><label>Where you heard about it</label><input name="source" value="${esc(meta.source)}" placeholder="YouTube channel, blog, Facebook group, friend…"></div>
          <div class="field"><label>Video / link</label><input name="videoUrl" value="${esc(meta.videoUrl)}" placeholder="https://youtu.be/…"></div>
          <div class="field"><label>Your rating</label><div class="rating" data-rating="${meta.rating || 0}">${stars(meta.rating || 0)}</div></div>
          <div class="field"><label>Tags (comma separated)</label><input name="tags" value="${esc((meta.tags || []).join(', '))}" placeholder="muddy, rocky, scenic, scratchy"></div>
          <div class="field"><label>Legal status checked on</label><input type="date" name="checkedOn" value="${esc(meta.checkedOn)}"></div>
          <div class="row">
            <button class="btn" type="submit">${saved ? 'Update notes' : 'Save lane'}</button>
            ${saved ? '<button class="btn-danger" type="button" data-act="remove">Remove</button>' : ''}
          </div>
        </form>`;

      const save = (extra = {}) => {
        const form = el.querySelector('form[data-save]');
        const f = new FormData(form);
        const m = {
          notes: f.get('notes').trim(), source: f.get('source').trim(), videoUrl: f.get('videoUrl').trim(),
          rating: Number(el.querySelector('.rating').dataset.rating) || 0,
          tags: f.get('tags').split(',').map((x) => x.trim()).filter(Boolean), checkedOn: f.get('checkedOn'), ...extra,
        };
        const was = app.store.has(lane.id);
        const r = app.store.save(lane, m);
        if (!r.ok) return toast('Couldn\'t save – browser storage is full or blocked. Export a backup.', 5000);
        toast(was ? 'Notes updated' : 'Lane saved');
        app.emit('saved-changed');
        app.panel.refresh();
      };

      el.addEventListener('click', (e) => {
        const rate = e.target.closest('[data-rate]');
        if (rate) {
          const box = rate.parentElement;
          const n = Number(rate.dataset.rate);
          box.dataset.rating = String(Number(box.dataset.rating) === n ? 0 : n);
          box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.rate) <= Number(box.dataset.rating)));
          return;
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'plan') app.addToPlan(lane.id);
        if (act === 'parts') app.panel.open(partsView(app, needs, laneTitle(lane)), { push: true });
        if (act === 'save') { if (app.store.has(lane.id)) el.querySelector('textarea')?.focus(); else save(); }
        if (act === 'remove' && window.confirm('Remove this lane and your notes?')) {
          app.store.remove(lane.id); toast('Lane removed'); app.emit('saved-changed'); app.panel.refresh();
        }
        if (act === 'gpx') {
          download(`${safeName(lane.name || lane.ref)}.gpx`, toGpx({ name: lane.name || lane.ref, stops: [{ lane, entry: start, coords: lane.coords }], legs: [] }));
        }
      });
      el.querySelector('form[data-save]').addEventListener('submit', (e) => { e.preventDefault(); save(); });

      // Report + photos
      let photoIds = [...(lane.report?.photoIds || [])];
      const photosEl = el.querySelector('[data-photos]');
      const drawPhotos = async () => {
        const urls = await Promise.all(photoIds.map(async (id) => [id, await getPhotoUrl(id)]));
        photosEl.innerHTML = urls.filter(([, u]) => u).map(([id, u]) => `<figure><a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Report photo"></a><button type="button" data-delphoto="${esc(id)}" aria-label="Remove photo">×</button></figure>`).join('');
      };
      drawPhotos();
      el.querySelector('[data-photo-input]').addEventListener('change', async (e) => {
        for (const f of e.target.files) {
          try { photoIds.push(await savePhoto(f)); } catch { toast('Couldn\'t save that photo'); }
        }
        e.target.value = '';
        drawPhotos();
        toast('Photo added – press Save report to keep it');
      });
      photosEl.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-delphoto]');
        if (!b) return;
        e.preventDefault();
        await deletePhoto(b.dataset.delphoto);
        photoIds = photoIds.filter((x) => x !== b.dataset.delphoto);
        drawPhotos();
      });
      el.querySelector('form[data-report]').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const r = app.reports.save(lane.id, {
          minWidth: f.get('minWidth') || null, maxHeight: f.get('maxHeight') || null, maxWeight: f.get('maxWeight') || null,
          fordDepthCm: f.get('fordDepthCm') || null, scratchy: f.get('scratchy') === 'on', ford: f.get('ford') === 'on' || Boolean(f.get('fordDepthCm')),
          capability: f.get('capability') || '', notes: f.get('rnotes'), photoIds,
        });
        if (!r) return toast('Couldn\'t save – storage is full');
        if (!app.store.has(lane.id)) app.store.save(lane, {}); // keep the lane so the report has a home
        toast('Report saved');
        app.emit('saved-changed');
        app.recompute();
        app.openLane(lane.id);
      });
      el.querySelector('[data-act=delreport]')?.addEventListener('click', async () => {
        for (const id of photoIds) await deletePhoto(id);
        app.reports.remove(lane.id);
        toast('Report deleted');
        app.recompute();
        app.openLane(lane.id);
      });
    },
  };
}
