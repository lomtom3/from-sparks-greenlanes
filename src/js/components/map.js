// The map: base layers, lane lines coloured by legal status, pasted tracks and markers.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const STATUS_COLOURS = { green: '#14A44D', amber: '#F28C00', red: '#D7263D' };

const BASES = {
  road: { label: 'Road', style: 'https://tiles.openfreemap.org/styles/liberty' },
  dark: { label: 'Dark', style: 'https://tiles.openfreemap.org/styles/dark' },
  topo: {
    label: 'Topo',
    style: {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {
        topo: {
          type: 'raster',
          tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 17,
          attribution: 'Map: © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA), data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        },
      },
      layers: [{ id: 'topo', type: 'raster', source: 'topo' }],
    },
  },
};

const EMPTY = { type: 'FeatureCollection', features: [] };

export function createMap(container, { onMoveEnd, onLaneClick, onMapClick, onError }) {
  const map = new maplibregl.Map({
    container,
    style: BASES.road.style,
    center: [-1.8, 52.6],
    zoom: 6,
    attributionControl: { compact: true, customAttribution: 'Lanes © OpenStreetMap contributors · From Sparks GreenLanes' },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'bottom-right');
  const geolocate = new maplibregl.GeolocateControl({ trackUserLocation: true, showUserLocation: true, positionOptions: { enableHighAccuracy: true } });
  map.addControl(geolocate, 'bottom-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }), 'bottom-right');

  let lanesData = EMPTY;
  let trackData = EMPTY;
  let driveData = EMPTY;
  let marker = null;
  let startMarker = null;
  let stopMarkers = [];
  let base = 'road';

  function addLayers() {
    if (!map.getSource('lanes')) map.addSource('lanes', { type: 'geojson', data: lanesData });
    if (!map.getSource('track')) map.addSource('track', { type: 'geojson', data: trackData });
    if (!map.getSource('drive')) map.addSource('drive', { type: 'geojson', data: driveData });
    const opacity = ['case', ['get', 'boring'], 0.45, 1];
    const layers = [
      { id: 'track', type: 'line', source: 'track', paint: { 'line-color': '#2B7BD6', 'line-width': 4, 'line-opacity': 0.8, 'line-dasharray': [1, 1] } },
      { id: 'drive-road', type: 'line', source: 'drive', filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': '#6B5BD6', 'line-width': 5, 'line-opacity': 0.75 }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'drive-lane', type: 'line', source: 'drive', filter: ['==', ['get', 'kind'], 'lane'], paint: { 'line-color': '#6B5BD6', 'line-width': 13, 'line-opacity': 0.35 }, layout: { 'line-cap': 'round' } },
      { id: 'lanes-saved', type: 'line', source: 'lanes', filter: ['get', 'saved'], paint: { 'line-color': '#FFB000', 'line-width': 12, 'line-opacity': 0.55 }, layout: { 'line-cap': 'round' } },
      { id: 'lanes-selected', type: 'line', source: 'lanes', filter: ['get', 'selected'], paint: { 'line-color': '#1E1C19', 'line-width': 10 }, layout: { 'line-cap': 'round' } },
      { id: 'lanes-casing', type: 'line', source: 'lanes', filter: ['!=', ['get', 'status'], 'red'], paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 15, 9], 'line-opacity': opacity }, layout: { 'line-cap': 'round' } },
      { id: 'lanes-green', type: 'line', source: 'lanes', filter: ['==', ['get', 'status'], 'green'], paint: { 'line-color': STATUS_COLOURS.green, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 6], 'line-opacity': opacity }, layout: { 'line-cap': 'round' } },
      { id: 'lanes-amber', type: 'line', source: 'lanes', filter: ['==', ['get', 'status'], 'amber'], paint: { 'line-color': STATUS_COLOURS.amber, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 15, 5], 'line-dasharray': [2, 1.2], 'line-opacity': opacity } },
      { id: 'lanes-red', type: 'line', source: 'lanes', filter: ['==', ['get', 'status'], 'red'], paint: { 'line-color': STATUS_COLOURS.red, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 3], 'line-dasharray': [0.4, 1.6], 'line-opacity': ['case', ['get', 'boring'], 0.35, 0.75] }, layout: { 'line-cap': 'round' } },
      { id: 'lanes-hit', type: 'line', source: 'lanes', paint: { 'line-color': '#000', 'line-width': 18, 'line-opacity': 0 } },
    ];
    for (const l of layers) if (!map.getLayer(l.id)) map.addLayer(l);
  }

  map.on('load', addLayers);
  map.on('error', (e) => onError && onError(e?.error?.message || 'Map error', e?.error?.status));
  map.on('style.load', addLayers);
  map.on('moveend', () => onMoveEnd && onMoveEnd());
  map.on('click', (e) => {
    const f = map.getLayer('lanes-hit') && map.queryRenderedFeatures(e.point, { layers: ['lanes-hit'] })[0];
    if (f && onLaneClick) return onLaneClick(f.properties.id);
    if (onMapClick) onMapClick({ lat: e.lngLat.lat, lon: e.lngLat.lng });
  });
  map.on('mouseenter', 'lanes-hit', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'lanes-hit', () => { map.getCanvas().style.cursor = ''; });

  return {
    map,
    bases: Object.fromEntries(Object.entries(BASES).map(([k, v]) => [k, v.label])),
    setBase(key) {
      if (key === base || !BASES[key]) return;
      base = key;
      map.setStyle(BASES[key].style);
    },
    get base() { return base; },
    bbox() {
      const b = map.getBounds();
      return { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() };
    },
    zoom: () => map.getZoom(),
    setLanes(lanes, { savedIds = new Set(), selectedId = null } = {}) {
      lanesData = {
        type: 'FeatureCollection',
        features: lanes.map((l) => ({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: l.coords },
          properties: { id: l.id, status: l.legal.status, boring: l.boring?.boring || false, saved: savedIds.has(l.id), selected: l.id === selectedId },
        })),
      };
      map.getSource('lanes')?.setData(lanesData);
    },
    setTrack(points) {
      trackData = points && points.length > 1
        ? { type: 'Feature', geometry: { type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) }, properties: {} }
        : EMPTY;
      map.getSource('track')?.setData(trackData);
    },
    setDrive(drive) {
      stopMarkers.forEach((m) => m.remove());
      stopMarkers = [];
      if (!drive) { driveData = EMPTY; map.getSource('drive')?.setData(driveData); return; }
      driveData = {
        type: 'FeatureCollection',
        features: [
          ...(drive.legs || []).map((l) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: l.coords }, properties: { kind: 'road' } })),
          ...(drive.stops || []).map((s) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: s.coords || s.lane.coords }, properties: { kind: 'lane' } })),
        ],
      };
      map.getSource('drive')?.setData(driveData);
      (drive.stops || []).forEach((s, i) => {
        const el = document.createElement('div');
        el.className = 'stop-pin';
        el.textContent = String(i + 1);
        el.style.cssText = 'width:24px;height:24px;border-radius:50%;background:#6B5BD6;color:#fff;font:700 12px Inter,sans-serif;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)';
        stopMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([s.entry.lon, s.entry.lat]).addTo(map));
      });
    },
    setStart(point) {
      if (startMarker) { startMarker.remove(); startMarker = null; }
      if (point) startMarker = new maplibregl.Marker({ color: '#2F5A3C' }).setLngLat([point.lon, point.lat]).addTo(map);
    },
    locate() { geolocate.trigger(); },
    center() { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; },
    setMarker(point) {
      if (marker) { marker.remove(); marker = null; }
      if (point) marker = new maplibregl.Marker({ color: '#FFB000' }).setLngLat([point.lon, point.lat]).addTo(map);
    },
    flyTo(point, zoom = 14) {
      map.flyTo({ center: [point.lon, point.lat], zoom: Math.max(zoom, map.getZoom()) });
    },
    fitPoints(points) {
      const lons = points.map((p) => p.lon);
      const lats = points.map((p) => p.lat);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 60, maxZoom: 15 });
    },
    fitCoords(coords, padding = 80) {
      if (!coords.length) return;
      const lons = coords.map((c) => c[0]);
      const lats = coords.map((c) => c[1]);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding, maxZoom: 15 });
    },
    fitLane(coords) {
      const lons = coords.map((c) => c[0]);
      const lats = coords.map((c) => c[1]);
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 80, maxZoom: 15 });
    },
  };
}
