// Small geometry helpers for "lanes near this spot / along this track".

const toRad = (d) => (d * Math.PI) / 180;

/** Fast approximate distance in metres (fine for < 50 km). */
export function approxDistM(lat1, lon1, lat2, lon2) {
  const x = toRad(lon2 - lon1) * Math.cos(toRad((lat1 + lat2) / 2));
  const y = toRad(lat2 - lat1);
  return Math.sqrt(x * x + y * y) * 6371008.8;
}

/** Distance from a point to the nearest vertex of a lane ([lon,lat] coords), metres. */
export function distToLaneM(lat, lon, coords) {
  let best = Infinity;
  for (const [lo, la] of coords) best = Math.min(best, approxDistM(lat, lon, la, lo));
  return best;
}

/** Lanes within radiusM of a point, nearest first: [{lane, distM}]. */
export function lanesNearPoint(lanes, point, radiusM = 1000) {
  return lanes
    .map((lane) => ({ lane, distM: distToLaneM(point.lat, point.lon, lane.coords) }))
    .filter((x) => x.distM <= radiusM)
    .sort((a, b) => a.distM - b.distM);
}

/** Lanes that a track ({lat,lon}[]) follows: at least 2 lane vertices within toleranceM of the track. */
export function lanesAlongTrack(lanes, track, toleranceM = 50) {
  const step = Math.max(1, Math.floor(track.length / 2000));
  const pts = track.filter((_, i) => i % step === 0);
  const out = [];
  for (const lane of lanes) {
    let hits = 0;
    for (const [lo, la] of lane.coords) {
      if (pts.some((p) => approxDistM(p.lat, p.lon, la, lo) <= toleranceM)) hits++;
      if (hits >= 2) break;
    }
    if (hits >= 2 || (lane.coords.length < 3 && hits >= 1)) out.push(lane);
  }
  return out;
}

export function boundsOf(points) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const p of points) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
  return { s, w, n, e };
}

export function midpoint(coords) {
  const [lon, lat] = coords[Math.floor(coords.length / 2)];
  return { lat, lon };
}
