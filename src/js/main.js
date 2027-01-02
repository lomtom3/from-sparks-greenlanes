// From Sparks · GreenLanes – find legal green lanes and plan drives around them.
import { createMap } from './components/map.js';
import { createPanel } from './components/panel.js';
import { createChips, applyFilters, DEFAULT_FILTERS } from './components/chips.js';
import { laneView } from './components/lane-view.js';
import { listView } from './components/list-view.js';
import { savedView } from './components/saved-view.js';
import { planView } from './components/plan-view.js';
import { settingsView } from './components/settings-view.js';
import { driveView, createRecorder } from './components/drive-view.js';
import { createTrackStore } from './lib/tracks.js';
import { createReportStore } from './lib/reports.js';
import { createTopbar } from './chrome/topbar.js';
import { readHash } from './lib/share.js';
import { cleanTop10 } from './lib/videos.js';
import { createWeatherStore, laneCell, laneConditions, MAX_DAY } from './lib/weather.js';
import { requireTerms } from './components/terms.js';
import { incomingDriveView, incomingTransferView } from './components/share-view.js';
import { createStore } from './lib/storage.js';
import { createDriveStore } from './lib/drives.js';
import { fetchLanes, shouldLoad, enrichLane, prepareTros } from './lib/overpass.js';
import { createOfficialIndex, officialOnlyLanes, tileKeysForBbox } from './lib/official.js';
import { createBus, debounce, esc, toast } from './lib/util.js';
import troData from './data/tros.json';
import partsData from './data/parts.json';
import { setCatalogue } from './lib/parts.js';
setCatalogue(partsData);

const SETTINGS_KEY = 'greenlanes:settings:v1';
const PLAN_KEY = 'greenlanes:plan:v1';
const MAX_LANES = 6000;

function readJson(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
function writeJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ } }

function loadSettings() {
  const s = readJson(SETTINGS_KEY) || {};
  const w = Number(s.settings?.vehicleWidth);
  const sp = Number(s.settings?.laneSpeedMph);
  const num = (v, lo, hi, d) => { const n = Number(v); return n >= lo && n <= hi ? n : d; };
  const filters = { ...DEFAULT_FILTERS };
  for (const k of Object.keys(DEFAULT_FILTERS)) if (typeof s.filters?.[k] === typeof DEFAULT_FILTERS[k]) filters[k] = s.filters[k];
  if (!['any', 'only', 'avoid'].includes(filters.ford)) filters.ford = 'any';
  if (!['any', 'snow', 'wet', 'dry'].includes(filters.weather)) filters.weather = 'any';
  if (!(Number.isInteger(filters.weatherDay) && filters.weatherDay >= 0 && filters.weatherDay <= 6)) filters.weatherDay = 0;
  return {
    settings: {
      vehicleWidth: w >= 1.2 && w <= 3 ? w : 2.0,
      vehicleHeight: num(s.settings?.vehicleHeight, 1.2, 4, 1.9),
      vehicleLength: num(s.settings?.vehicleLength, 2.5, 8, 4.9),
      vehicleWeight: num(s.settings?.vehicleWeight, 0.5, 7.5, 2.5),
      vehicleSet: Boolean(s.settings?.vehicleSet),
      vehicleId: typeof s.settings?.vehicleId === 'string' ? s.settings.vehicleId.slice(0, 40) : '',
      vehicleWadingMm: Number(s.settings?.vehicleWadingMm) >= 100 && Number(s.settings?.vehicleWadingMm) <= 1500 ? Number(s.settings.vehicleWadingMm) : null,
      laneSpeedMph: sp >= 2 && sp <= 25 ? sp : 8, // internal default; learned times replace it
    },
    filters,
    base: typeof s.base === 'string' ? s.base : 'road',
  };
}

function freshPlan() {
  return { start: null, laneIds: [], laneCache: {}, budget: 120, greenOnly: true, avoidPaint: false, includeBoring: false, loop: true, manualOrder: false, result: null, ackIds: [], name: '', anchorId: null };
}
function loadPlan() {
  const p = readJson(PLAN_KEY);
  if (!p || !Array.isArray(p.laneIds)) return freshPlan();
  const start = p.start && Number.isFinite(p.start.lat) && Number.isFinite(p.start.lon) ? p.start : null;
  const cache = {};
  for (const [id, l] of Object.entries(p.laneCache && typeof p.laneCache === 'object' ? p.laneCache : {})) {
    if (l && Array.isArray(l.coords)) cache[id] = { id, name: String(l.name || ''), ref: String(l.ref || ''), coords: l.coords, tags: l.tags && typeof l.tags === 'object' ? l.tags : {} };
  }
  return { ...freshPlan(), ...p, start, laneCache: cache, result: null, ackIds: [] };
}

const bus = createBus();
const tros = prepareTros(troData.entries || []);
const initial = loadSettings();
const lanes = new Map();
let loadedBox = null;
let loading = false;
let pendingReload = false;

// Council data (built on this computer), loaded in 0.5° tiles as the map moves.
const officialMeta = window.__glOfficialIndex || null;
const officialTiles = new Map();
const requestedTiles = new Set();
let officialIndex = null;
let officialOnlyCache = null; // council-only lanes, rebuilt only when lanes or council data change
const ALL = { s: -90, w: -180, n: 90, e: 180 };
// Legal status is worked out for the chosen drive day (today unless you picked another day), so seasonal closures count.
const driveDate = () => { const d = new Date(); d.setDate(d.getDate() + (app.state.filters.weatherDay || 0)); return d; };
const ctx = () => ({ tros, officialIndex, reports: app.reports.all(), date: driveDate() });

const status = document.getElementById('map-status');

// Show problems on screen instead of failing silently.
let mapErrorShown = false;
function showProblem(msg) {
  const box = document.getElementById('problem');
  if (!box) return;
  box.querySelector('[data-msg]').textContent = msg;
  box.classList.remove('hidden');
}
window.addEventListener('error', (e) => showProblem(`Something went wrong: ${e.message || 'script error'}`));
window.addEventListener('unhandledrejection', (e) => showProblem(`Something went wrong: ${e.reason?.message || e.reason || 'unknown error'}`));
if (window.top !== window.self) {
  setTimeout(() => showProblem('This looks like a preview window, which can block maps and search. Open the app directly in Chrome or Edge instead.'), 2500);
}
function setStatus(text, warn = false) {
  status.textContent = text;
  status.classList.toggle('warn', warn);
  status.classList.toggle('hidden', !text);
}

const app = {
  ...bus,
  state: { settings: initial.settings, filters: initial.filters, selectedId: null, pendingSource: '', plan: loadPlan(), pickingStart: false },
  store: createStore(window.localStorage),
  drives: createDriveStore(window.localStorage),
  tracks: createTrackStore(window.localStorage),
  reports: createReportStore(window.localStorage),
  weather: createWeatherStore(),
  videos: [],
  top10: null,
  troCount: tros.length,
  officialMeta,
  saveSettings() { writeJson(SETTINGS_KEY, { settings: app.state.settings, filters: app.state.filters, base: app.map?.base }); },
  savePlan() {
    const { result, ...rest } = app.state.plan;
    writeJson(PLAN_KEY, rest);
  },
  allLanes() {
    const learned = app.tracks.learned();
    const out = new Map(lanes);
    if (officialIndex) {
      if (!officialOnlyCache) officialOnlyCache = officialOnlyLanes(officialIndex, [...lanes.values()], ALL).map((l) => enrichLane(l, app.state.settings, ctx()));
      for (const l of officialOnlyCache) out.set(l.id, l);
    }
    for (const { lane } of app.store.list()) {
      if (!out.has(lane.id)) out.set(lane.id, enrichLane({ ...lane }, app.state.settings, ctx()));
    }
    for (const [id, lane] of Object.entries(app.state.plan.laneCache || {})) {
      if (!out.has(id) && lane?.coords) out.set(id, enrichLane({ ...lane }, app.state.settings, ctx()));
    }
    const day = app.state.filters.weatherDay || 0;
    for (const l of out.values()) {
      l.learnedMinutes = learned[l.id];
      const k = laneCell(l);
      l.weather = laneConditions(l, app.weather.get(k), day, app.weather.floods(k));
    }
    return [...out.values()];
  },
  redraw() {
    const savedIds = new Set(app.store.list().map((x) => x.lane.id));
    const shown = applyFilters(app.allLanes(), app.state.filters, savedIds);
    app.map.setLanes(shown, { savedIds, selectedId: app.state.selectedId });
  },
  recompute() {
    officialOnlyCache = null;
    for (const lane of lanes.values()) enrichLane(lane, app.state.settings, ctx());
    // Statuses may have changed: any built drive must be rebuilt and re-acknowledged.
    if (app.state.plan.result) { app.state.plan.result = null; app.state.plan.ackIds = []; app.map.setDrive(null); }
    app.redraw();
    updateStatus();
    if (['lane', 'list', 'plan', 'saved'].includes(app.panel.view?.id)) app.refreshView();
    bus.emit('lanes-updated');
  },
  refreshView() {
    const v = app.panel.view;
    if (v?.id === 'lane') {
      const l = app.allLanes().find((x) => x.id === app.state.selectedId);
      if (l) return app.panel.open(laneView(app, l));
    }
    app.panel.refresh();
  },
  openLane(id, { fit = false, push = false, fromPaste = false } = {}) {
    const lane = app.allLanes().find((l) => l.id === id);
    if (!lane) return toast('That lane isn\'t loaded – move the map to its area');
    app.state.selectedId = id;
    app.panel.open(laneView(app, lane, { fromPaste }), { push });
    if (fit) app.map.fitLane(lane.coords);
    app.redraw();
  },
  openList(mode) { app.panel.open(listView(app, mode)); },
  openView(name) {
    if (name === 'list') return app.openList({ kind: 'area' });
    if (name === 'plan') return app.panel.open(planView(app));
    if (name === 'saved') return app.panel.open(savedView(app));
    if (name === 'settings') return app.panel.open(settingsView(app));
    if (name === 'drive') return app.panel.open(driveView(app));
  },
  addToPlan(id, { stay = false } = {}) {
    const lane = app.allLanes().find((l) => l.id === id);
    if (!lane) return;
    if (lane.legal.status === 'red') return toast('Closed lanes can\'t be added to a drive');
    const plan = app.state.plan;
    if (!plan.laneIds.includes(id)) {
      plan.laneIds.push(id);
      if (!plan.anchorId || !plan.laneIds.includes(plan.anchorId)) plan.anchorId = id; // the lane the drive is built around
      // Only the lane's shape and tags are kept: its legal status is always worked out fresh from the current data.
      plan.laneCache[id] = { id: lane.id, name: lane.name, ref: lane.ref, coords: lane.coords, tags: lane.tags };
      plan.result = null;
      app.map.setDrive(null);
      app.savePlan();
      toast(`Added to plan (${plan.laneIds.length} lane${plan.laneIds.length > 1 ? 's' : ''})`);
    }
    if (!plan.start && app.state.lastPosition) app.setStart({ ...app.state.lastPosition, label: 'My location' });
    if (stay) app.panel.refresh(); else app.openView('plan');
  },
  removeFromPlan(id) {
    const plan = app.state.plan;
    plan.laneIds = plan.laneIds.filter((x) => x !== id);
    if (plan.anchorId === id) plan.anchorId = plan.laneIds[0] || null;
    delete plan.laneCache[id];
    plan.result = null;
    app.map.setDrive(null);
    app.savePlan();
    app.panel.refresh();
  },
  setStart(point) {
    app.state.plan.start = point;
    app.state.plan.result = null;
    app.state.pickingStart = false;
    app.map.setStart(point);
    app.map.setDrive(null);
    app.savePlan();
    if (app.panel.view?.id === 'plan') app.panel.refresh();
  },
  clearPlan() {
    app.state.plan = freshPlan();
    app.map.setDrive(null);
    app.map.setStart(null);
    app.savePlan();
    app.panel.refresh();
  },
  loadDrive(id) {
    const d = app.drives.get(id);
    if (d) app.loadSharedDrive(d);
  },
  loadSharedDrive(d) {
    const cache = {};
    for (const l of d.lanes || []) cache[l.id] = l;
    app.state.plan = { ...freshPlan(), start: d.start, laneIds: d.laneIds, laneCache: cache, budget: d.budget, name: d.name };
    app.map.setStart(d.start);
    app.savePlan();
    app.openView('plan');
    const coords = (d.lanes || []).flatMap((l) => l.coords);
    if (coords.length) app.map.fitCoords(coords);
  },
};

window.__glOfficialTile = (key, feats) => {
  officialTiles.set(key, feats);
  const byId = new Map();
  for (const fs of officialTiles.values()) for (const f of fs) byId.set(f.id, f);
  officialIndex = createOfficialIndex([...byId.values()]);
  app.recompute();
};
function loadOfficialTiles(bbox) {
  if (!officialMeta) return;
  const available = new Set(officialMeta.tiles);
  for (const key of tileKeysForBbox(bbox)) {
    if (!available.has(key) || requestedTiles.has(key)) continue;
    requestedTiles.add(key);
    const s = document.createElement('script');
    s.src = `data/official/tiles/${key}.js`;
    s.onerror = () => requestedTiles.delete(key);
    document.head.appendChild(s);
  }
}

function contains(outer, inner) {
  return outer && inner.s >= outer.s && inner.n <= outer.n && inner.w >= outer.w && inner.e <= outer.e;
}

function updateStatus() {
  if (!shouldLoad(app.map.zoom())) return setStatus(lanes.size ? 'Zoom in to load more lanes' : 'Zoom in to see lanes');
  const b = app.map.bbox();
  const inView = app.allLanes().filter((l) => l.coords.some(([lon, lat]) => lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e));
  const c = inView.reduce((a, l) => ((a[l.legal.status] += 1), a), { green: 0, amber: 0, red: 0 });
  setStatus(inView.length ? `${c.green} legal · ${c.amber} check first · ${c.red} closed` : 'No recorded lanes here');
}

async function loadLanes() {
  if (!shouldLoad(app.map.zoom())) { updateStatus(); bus.emit('lanes-updated'); return; }
  if (loading) { pendingReload = true; return; }
  const box = app.map.bbox();
  if (contains(loadedBox, box)) { updateStatus(); bus.emit('lanes-updated'); return; }
  const padLat = (box.n - box.s) * 0.25;
  const padLon = (box.e - box.w) * 0.25;
  const big = { s: box.s - padLat, n: box.n + padLat, w: box.w - padLon, e: box.e + padLon };
  loading = true;
  app.state.loadingLanes = true;
  if (app.panel.view?.id === 'list') app.refreshView();
  setStatus('Loading lanes…');
  loadOfficialTiles(big);
  const r = await fetchLanes(big, app.state.settings, window.fetch.bind(window), ctx());
  loading = false;
  app.state.loadingLanes = false;
  if (r.error && app.panel.view?.id === 'list') app.refreshView();
  if (pendingReload) { pendingReload = false; setTimeout(loadLanes, 0); }
  if (r.error) { setStatus(r.message, true); return; }
  if (lanes.size + r.lanes.length > MAX_LANES) lanes.clear();
  for (const l of r.lanes) lanes.set(l.id, enrichLane(l, app.state.settings, ctx()));
  officialOnlyCache = null;
  loadedBox = big;
  app.redraw();
  updateStatus();
  bus.emit('lanes-updated');
  if (app.panel.view?.id === 'list' || app.panel.view?.id === 'plan') app.panel.refresh();
}

// Weather for the lanes in view (one lookup per ~10 km square, cached for an hour).
async function loadWeather() {
  if (!shouldLoad(app.map.zoom())) return;
  const b = app.map.bbox();
  const inView = app.allLanes().filter((l) => l.coords.some(([lon, lat]) => lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e));
  if (!inView.length) return;
  const keys = inView.map(laneCell);
  const fordKeys = inView.filter((l) => l.ford).map(laneCell);
  const changed = await app.weather.load(keys, fordKeys);
  if (app.state.filters.weather !== 'any' && app.weather.failed) toast('Weather forecast unavailable right now – weather filter paused');
  if (changed) {
    app.redraw();
    if (['lane', 'list', 'plan'].includes(app.panel.view?.id)) app.refreshView();
  }
}
const loadWeatherSoon = debounce(loadWeather, 1200);
bus.on('lanes-updated', loadWeatherSoon);
bus.on('filters-changed', loadWeatherSoon);

app.panel = createPanel(app);
app.map = createMap('map', {
  onMoveEnd: debounce(loadLanes, 600),
  onLaneClick: (id) => app.openLane(id),
  onError: (msg) => {
    if (mapErrorShown) return;
    if (/Failed to fetch|NetworkError|Load failed|AJAXError|status 0/i.test(msg)) {
      mapErrorShown = true;
      showProblem('The map couldn\'t reach the internet. Check you\'re online, and open the app directly in Chrome or Edge (not in a preview).');
    }
  },
  onMapClick: (p) => {
    if (app.state.pickingStart) { app.setStart({ ...p, label: 'Picked on map' }); toast('Start point set'); app.openView('plan'); }
  },
});
app.map.map.on('style.load', () => {
  app.redraw();
  const plan = app.state.plan;
  if (plan.result) app.map.setDrive(plan.result);
});
app.map.map.on('load', () => {
  if (initial.base !== 'road') { app.map.setBase(initial.base); renderLayers(); }
  if (app.state.plan.start) app.map.setStart(app.state.plan.start);
});
app.map.map.on('geolocate', (e) => { app.state.lastPosition = { lat: e.coords.latitude, lon: e.coords.longitude }; });

app.recorder = createRecorder(app);
// A red "REC" pill whenever a drive is being recorded, so it's obvious even with the panel closed.
{
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'rec-pill hidden';
  pill.setAttribute('aria-label', 'Recording – open Drive');
  pill.addEventListener('click', () => app.openView('drive'));
  document.body.appendChild(pill);
  const started = { t: 0 };
  const tick = () => {
    const on = app.recorder.recording;
    pill.classList.toggle('hidden', !on);
    if (on) {
      if (!started.t) started.t = Date.now();
      const m = Math.floor((Date.now() - started.t) / 60000);
      pill.textContent = `REC ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    } else started.t = 0;
  };
  app.recorder.on(tick);
  setInterval(tick, 15000);
  tick();
}
createTopbar(app);
if (app.tracks.current()?.points?.length) setTimeout(() => toast('You have an unfinished recording – open Drive to carry on or save it', 6000), 1200);
createChips(document.getElementById('chips'), app);

// Base map buttons
const layers = document.getElementById('layers');
function renderLayers() {
  layers.innerHTML = Object.entries(app.map.bases)
    .map(([k, label]) => `<button type="button" data-base="${k}" class="${k === app.map.base ? 'active' : ''}">${esc(label)}</button>`).join('');
}
renderLayers();
layers.addEventListener('click', (e) => {
  const b = e.target.closest('[data-base]');
  if (!b) return;
  app.map.setBase(b.dataset.base);
  renderLayers();
  app.saveSettings();
});
const legend = document.getElementById('legend');
document.getElementById('legend-toggle').addEventListener('click', (e) => {
  legend.classList.toggle('hidden');
  e.currentTarget.setAttribute('aria-expanded', String(!legend.classList.contains('hidden')));
});

function updateSavedCount() {
  const n = app.store.list().length;
  document.getElementById('saved-count').textContent = n ? String(n) : '';
}
bus.on('saved-changed', () => { updateSavedCount(); app.redraw(); if (app.panel.view?.id === 'saved') app.panel.refresh(); });
bus.on('filters-changed', () => { updateStatus(); if (app.panel.view?.id === 'list') app.panel.refresh(); });
bus.on('panel-closed', () => { app.state.selectedId = null; app.redraw(); });
updateSavedCount();

// Seasonal TROs depend on the date: re-check when the day changes.
let lastDay = new Date().toDateString();
setInterval(() => {
  const d = new Date().toDateString();
  if (d !== lastDay) { lastDay = d; app.recompute(); }
}, 10 * 60 * 1000);

if (!officialMeta) setTimeout(() => toast('Council data not installed yet – see Settings to make lanes show green', 6000), 1500);
else if ((Date.now() - Date.parse(officialMeta.rebuilt || officialMeta.generated)) / 864e5 > 45) {
  setTimeout(() => toast(`Council data is from ${officialMeta.generated} – refresh it (see Settings)`, 6000), 1500);
}

// Installable + offline when hosted over https (service workers can't run from a file on disk).
app.hosted = location.protocol === 'https:' || location.hostname === 'localhost';
if (app.hosted && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// Published videos/write-ups matched to lanes, and the Top 10 (built by the research runs).
if (location.protocol !== 'file:') {
  fetch('videos/index.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (Array.isArray(d?.videos)) { app.videos = d.videos; if (app.panel.view?.id === 'lane') app.refreshView(); }
  }).catch(() => {});
  fetch('videos/top10.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((d) => { app.top10 = cleanTop10(d); }).catch(() => {});
}

// Links from someone else (#drive=…) or from your other device (#transfer=…).
async function handleHash() {
  const at = /^#at=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(location.hash);
  if (at) {
    const lat = +at[1], lon = +at[2];
    if (lat > 49.8 && lat < 61 && lon > -8.7 && lon < 2) app.map.map.jumpTo({ center: [lon, lat], zoom: 14 });
    history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  if (!/^#(drive|transfer)=/.test(location.hash)) return;
  try {
    const r = await readHash(location.hash);
    if (r?.kind === 'drive') {
      app.panel.open(incomingDriveView(app, r.drive));
      const coords = r.drive.lanes.flatMap((l) => l.coords);
      if (coords.length) app.map.fitCoords(coords);
    } else if (r?.kind === 'transfer') app.panel.open(incomingTransferView(app, r));
  } catch {
    toast('That link looks broken or incomplete – ask for it to be sent again', 6000);
  }
  // Tidy the address so a refresh doesn't ask again.
  history.replaceState(null, '', location.pathname + location.search);
}
window.addEventListener('hashchange', handleHash);
// First visit: a simple start card instead of an empty, zoomed-out map.
function welcomeView() {
  return {
    id: 'welcome',
    title: 'Find green lanes',
    render(el) {
      el.innerHTML = `
        <p>See which lanes near you are open to a 4x4, plan a drive, and record it.</p>
        <div class="row mt"><button type="button" class="btn btn-block big" data-w="here">📍 Use my location</button></div>
        <div class="row mt"><button type="button" class="btn-secondary btn-block big" data-w="search">🔍 Search a town or lane</button></div>
        <p class="small muted mt"><strong>Green</strong> = recorded BOAT, no closure found · <strong>Amber</strong> = check first · <strong>Red</strong> = not for vehicles or closed to you. Set your vehicle in Settings so narrow or low lanes show red.</p>`;
      el.addEventListener('click', (e) => {
        const w = e.target.closest('[data-w]')?.dataset.w;
        if (w === 'search') { app.panel.close(); document.querySelector('#search input')?.focus(); }
        if (w === 'here') {
          if (!navigator.geolocation) return toast('Location isn\'t available – search a town instead');
          navigator.geolocation.getCurrentPosition((p) => { app.map.map.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 13 }); app.openView('list'); },
            () => toast('Couldn\'t get your location – search a town instead'), { enableHighAccuracy: true, timeout: 10000 });
        }
      });
    },
  };
}
requireTerms().then(() => {
  handleHash();
  let seen = false;
  try { seen = localStorage.getItem('greenlanes:welcomed') === '1'; localStorage.setItem('greenlanes:welcomed', '1'); } catch { /* ignore */ }
  if (!seen && !location.hash && app.map.zoom() < 11 && !app.panel.view) app.panel.open(welcomeView());
});

window.greenlanes = app; // handy for checking things in the browser console
