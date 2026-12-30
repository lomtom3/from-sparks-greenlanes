// Map tiles to keep for a planned drive, so the map still works with no signal (when hosted).
export function lonLatToTile(lon, lat, z) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x, y };
}

/** Tiles covering a bbox from minZ to maxZ, lowest zoom first, at most `cap`. */
export function tilesForBbox({ s, w, n, e }, minZ = 10, maxZ = 15, cap = 1500) {
  const out = [];
  for (let z = minZ; z <= maxZ; z++) {
    const a = lonLatToTile(w, n, z);
    const b = lonLatToTile(e, s, z);
    for (let x = a.x; x <= b.x; x++) {
      for (let y = a.y; y <= b.y; y++) {
        if (out.length >= cap) return out;
        out.push({ z, x, y });
      }
    }
  }
  return out;
}

export function offlineTileUrls(template, tiles) {
  return tiles.map(({ z, x, y }) => template.replace('{z}', z).replace('{x}', x).replace('{y}', y));
}
