// Drive mode: record the drive, keep the screen awake, show which lane you're on and whether it's legal,
// and the next leg of your plan. Learns how long each lane really takes.
import { createTrack, addFix, trackStats, trackToGpx, laneTimesFromTrack } from '../lib/tracker.js';
import { distToSegmentM } from '../lib/official.js';
import { wazeUrl, googleLegUrl } from '../lib/planner.js';
import { esc, toast } from '../lib/util.js';
import { download } from './lane-view.js';
import { STATUS_TEXT } from '../lib/legal.js';

const fmt = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };

/** The lane you're on: nearest lane within 30 m of your position. */
export function laneAt(lanes, pos, tol = 30) {
  let best = null;
  const pad = 0.001;
  for (const lane of lanes) {
    if (!lane.coords.some(([lon, lat]) => Math.abs(lat - pos.lat) < 0.02 && Math.abs(lon - pos.lon) < 0.03)) continue;
    for (let i = 1; i < lane.coords.length; i++) {
      const [x1, y1] = lane.coords[i - 1];
      const [x2, y2] = lane.coords[i];
      if (pos.lon < Math.min(x1, x2) - pad || pos.lon > Math.max(x1, x2) + pad || pos.lat < Math.min(y1, y2) - pad || pos.lat > Math.max(y1, y2) + pad) continue;
      const d = distToSegmentM(pos.lat, pos.lon, y1, x1, y2, x2);
      if (d <= tol && (!best || d < best.d)) best = { lane, d };
    }
  }
  return best?.lane || null;
}

export function createRecorder(app) {
  let watchId = null;
  let wakeLock = null;
  let track = app.tracks.current();
  let last = null;
  let lastErr = 0;
  let lastSaved = 0;
  const listeners = new Set();
  const emit = () => [...listeners].forEach((fn) => fn()); // copy: listeners re-subscribe while running

  async function keepAwake() {
    try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); } catch { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => { if (watchId !== null && document.visibilityState === 'visible') keepAwake(); });

  function onFix(p) {
    last = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, time: p.timestamp || Date.now() };
    app.state.lastPosition = { lat: last.lat, lon: last.lon };
    track = addFix(track, last);
    // Save the unfinished drive every 30 s (not every fix) in case the page is closed.
    if (last.time - lastSaved > 30000) { lastSaved = last.time; app.tracks.saveCurrent(track); }
    app.map.setTrack(track.points);
    emit();
  }

  const rec = {
    get recording() { return watchId !== null; },
    get track() { return track; },
    get position() { return last; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    start(name) {
      if (watchId !== null) return;
      if (!navigator.geolocation) return toast('GPS isn\'t available in this browser');
      if (!track) track = createTrack(name || `Drive ${new Date().toLocaleDateString('en-GB')}`);
      watchId = navigator.geolocation.watchPosition(onFix, (e) => { if (Date.now() - lastErr > 60000) { lastErr = Date.now(); toast(e.code === 1 ? 'Location permission is off – allow it to record' : 'GPS signal weak – still trying'); } }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
      keepAwake();
      app.map.locate();
      emit();
    },
    stop() {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
      try { wakeLock?.release(); } catch { /* ignore */ }
      wakeLock = null;
      const finished = track;
      if (!finished || finished.points.length < 2) { track = null; app.tracks.saveCurrent(null); emit(); toast('Nothing recorded'); return null; }
      const saved = app.tracks.saveTrack(finished);
      if (!saved) {
        // Storage full: keep the recording and hand it over as a file rather than lose it.
        app.tracks.saveCurrent(finished);
        download(`drive-${new Date(finished.started).toISOString().slice(0, 10)}.gpx`, trackToGpx(finished));
        toast('Phone storage is full – your drive was downloaded as a GPX file instead. Delete old drives in Drive.', 8000);
        emit();
        return null;
      }
      track = null;
      app.tracks.saveCurrent(null);
      emit();
      const times = laneTimesFromTrack(finished, app.allLanes());
      app.tracks.learn(times);
      const n = Object.keys(times).length;
      toast(`Drive saved${n ? ` – learned times for ${n} lane${n > 1 ? 's' : ''}` : ''}`);
      return saved;
    },
    discard() {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
      try { wakeLock?.release(); } catch { /* ignore */ }
      wakeLock = null;
      track = null; app.tracks.saveCurrent(null); app.map.setTrack(null); emit();
    },
  };
  return rec;
}

export function driveView(app) {
  const rec = app.recorder;
  let off = null;
  return {
    id: 'drive',
    title: 'Drive',
    onClose() { off?.(); },
    render(el) {
      off?.();
      const plan = app.state.plan;
      const r = plan.result;
      const tracks = app.tracks.listTracks().slice().reverse();
      const resumable = !rec.recording && rec.track && rec.track.points.length;

      el.innerHTML = rec.recording || resumable ? `
        <div data-live></div>
        <div class="row mt">
          ${rec.recording ? '<button type="button" class="btn-danger btn-block big" data-act="stop">■ Stop &amp; save</button>'
            : '<button type="button" class="btn btn-block big" data-act="start">● Carry on recording</button><button type="button" class="btn-secondary" data-act="discard">Discard</button>'}
        </div>
        ${r ? `<h3>Your plan</h3>${r.legs.map((leg, i) => `
          <div class="leg">Leg ${i + 1} ${i < r.stops.length ? `→ ${esc(r.stops[i].lane.name || 'lane ' + (i + 1))}` : '→ back to start'}
            <a href="${esc(googleLegUrl(rec.position || leg.from, leg.to))}" target="_blank" rel="noopener">Google</a>
            <a href="${esc(wazeUrl(leg.to))}" target="_blank" rel="noopener">Waze</a></div>`).join('')}` : ''}
        <p class="muted small mt">Keep this page open – recording stops if the phone locks or you switch apps for long. The screen is kept awake while recording.</p>`
        : `
        <div class="check-first">Records your drive, shows which lane you're on and whether it's legal, and learns how long each lane really takes – so future plans get more accurate.</div>
        <div class="field mt"><label>Name</label><input data-name value="${esc(plan.name || '')}" placeholder="e.g. Sunday Ridgeway loop"></div>
        <button type="button" class="btn btn-block big" data-act="start">● Start recording</button>
        <h3>Recorded drives (${tracks.length})</h3>
        ${tracks.length ? tracks.map((t) => {
          const s = trackStats(t);
          return `<div class="lane-card" style="cursor:default"><span class="card-main"><span class="card-title">${esc(t.name)}</span>
            <span class="card-meta">${new Date(t.started).toLocaleDateString('en-GB')} · ${s.km.toFixed(1)} km · ${fmt(s.minutes)}</span></span>
            <button type="button" class="btn-secondary" data-show="${esc(t.id)}">Show</button>
            <button type="button" class="btn-secondary" data-gpx="${esc(t.id)}">GPX</button>
            <button type="button" class="icon-btn" data-del="${esc(t.id)}" aria-label="Delete">×</button></div>`;
        }).join('') : '<p class="empty">None yet.</p>'}`;

      const live = el.querySelector('[data-live]');
      let laneList = null, laneListAt = 0;
      const update = () => {
        if (!live) return;
        const t = rec.track;
        const s = t ? trackStats(t) : { km: 0, minutes: 0 };
        const pos = rec.position;
        if (!laneList || Date.now() - laneListAt > 15000) { laneList = app.allLanes(); laneListAt = Date.now(); }
        const unreliable = pos && (pos.accuracy > 30 || Date.now() - pos.time > 30000);
        const lane = pos && !unreliable ? laneAt(laneList, pos) : null;
        const st = lane?.legal.status;
        live.innerHTML = `
          <div class="status-block ${unreliable ? 'amber' : st || 'none'} live-status">
            ${!pos ? '<div class="status-title">Waiting for GPS…</div>'
              : unreliable ? '<div class="status-title">GPS unreliable</div><div class="status-label">Can\'t tell which lane you\'re on – check signs.</div>'
              : lane ? `<div class="status-title">${esc(STATUS_TEXT[st])}</div><div class="status-label">${esc(lane.name || lane.ref || 'Unnamed lane')}</div>
                ${st === 'red' ? '<div><strong>You appear to be on a lane closed to vehicles.</strong></div>' : ''}
                ${st === 'amber' ? '<div>Not confirmed – only drive it if you\'ve checked it.</div>' : ''}`
              : '<div class="status-title">Not on a mapped lane</div><div class="status-label">Paths and bridleways aren\'t all shown – check signs.</div>'}
          </div>
          <div class="plan-summary">
            <div><strong>${fmt(s.minutes)}</strong><span>time</span></div>
            <div><strong>${s.km.toFixed(1)} km</strong><span>distance</span></div>
            <div><strong>${pos ? Math.round(pos.accuracy) + ' m' : '–'}</strong><span>GPS accuracy</span></div>
          </div>`;
      };
      update();
      off = rec.on(() => { if (rec.recording !== Boolean(live) || !live) app.panel.refresh(); else update(); });

      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.act === 'start') { rec.start(el.querySelector('[data-name]')?.value.trim()); return app.panel.refresh(); }
        if (b.dataset.act === 'stop' && window.confirm('Stop recording and save this drive?')) { rec.stop(); app.recompute(); return app.panel.refresh(); }
        if (b.dataset.act === 'discard' && window.confirm('Discard the unfinished recording?')) { rec.discard(); return app.panel.refresh(); }
        const find = (id) => app.tracks.listTracks().find((t) => t.id === id);
        if (b.dataset.gpx) { const t = find(b.dataset.gpx); if (t) download(`${t.name.replace(/[^A-Za-z0-9 _.-]/g, '').trim().replace(/\s+/g, '-') || 'drive'}.gpx`, trackToGpx(t)); }
        if (b.dataset.show) { const t = find(b.dataset.show); if (t) { app.map.setTrack(t.points); app.map.fitPoints(t.points); app.panel.peek(); } }
        if (b.dataset.del && window.confirm('Delete this recorded drive?')) { app.tracks.removeTrack(b.dataset.del); app.panel.refresh(); }
      });
    },
  };
}
