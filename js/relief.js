// Repairs to the fine height maps, which cover 32 km with a height every 62 m. Runs in a background thread: no three.js, no DOM.
// The source has four faults: ripples of up to 300 m along river banks and quays, deep pits in rivers, sloping water, and tall buildings measured as hills.

/** Calls f for every cell within r of cell i, the outermost row left out. */
const near = (n, i, r, f) => { const x = i % n, y = i / n | 0; for (let b = Math.max(1, y - r); b <= Math.min(n - 2, y + r); b++) for (let a = Math.max(1, x - r); a <= Math.min(n - 2, x + r); a++) f(b * n + a); };

/** The areas below sea level, as lists of cells. One with more cells than SEA is taken for the sea itself. */
function holes(km, n) {
  const seen = new Uint8Array(km.length), out = [];
  for (let s = 0; s < km.length; s++) if (km[s] < -0.0005 && !seen[s]) { const a = [s]; seen[s] = 1; for (let q = 0; q < a.length; q++) near(n, a[q], 1, j => { if (km[j] < -0.0005 && !seen[j]) { seen[j] = 1; a.push(j); } }); out.push(a); }
  return out;
}
const SEA = 600;
/** Whether a good part of the map lies at sea level. */
export const coastal = km => { let low = 0; for (const v of km) if (v < 0.001) low++; return low > km.length * 0.01; };

/** Replaces the marked cells by a surface stretched between the sound ones around them. The sea stays as it is. */
function patchOver(km, n, bad, sea) {
  const list = []; for (const i of sea) bad[i] = 0; for (let i = 0; i < bad.length; i++) if (bad[i]) list.push(i);
  for (const i of list) { let s = 0, c = 0; for (let r = 2; !c && r < 12; r += 2) near(n, i, r, j => { if (!bad[j]) { s += km[j]; c++; } }); if (c) km[i] = s / c; }
  for (let k = 0; k < 60; k++) for (const i of list) km[i] = (km[i - 1] + km[i + 1] + km[i - n] + km[i + n]) / 4;
}

/** Takes ripples and pits out of a map of n by n heights in km, in place. Real cliffs bend sharply too, but they do not swing up and down from cell to cell. */
export function mend(km, n) {
  const N = km.length, sea = holes(km, n).filter(a => a.length > SEA).flat(), depth = sea.map(i => km[i]), bend = (i, d) => km[i - d] - 2 * km[i] + km[i + d]; for (const i of sea) km[i] = -0.001;      // calm water for now: a steep shore is no ripple
  for (let pass = 0; pass < 5; pass++) {
    const swing = new Float32Array(N), bad = new Uint8Array(N); let found = false;
    for (let y = 2; y < n - 2; y++) for (let x = 2; x < n - 2; x++) {
      const i = y * n + x; for (const d of [1, n]) { const q = bend(i, d); if (Math.abs(q) < 0.004) continue; const p = bend(i - d, d), r = bend(i + d, d); if (p * q < 0 && q * r < 0) swing[i] = Math.max(swing[i], Math.min(Math.abs(p), Math.abs(q), Math.abs(r))); }
    }
    for (let i = 0; i < N; i++) if (swing[i] > 0.012) { found = true; near(n, i, 4, j => { if (swing[j] > 0.004) near(n, j, 2, k => { bad[k] = 1; }); }); }
    if (!found) break; patchOver(km, n, bad, sea);
  }
  // Pits: small holes below sea level in land that lies well above it. By the sea they may be real lagoons
  const bad = new Uint8Array(N); let any = false;
  if (!coastal(km)) for (const hole of holes(km, n)) {
    if (hole.length > SEA || !hole.some(i => km[i] < -0.005)) continue;
    const edge = new Set(); for (const i of hole) near(n, i, 4, j => { if (km[j] >= -0.0005) edge.add(j); }); let sum = 0; for (const j of edge) sum += km[j];
    if (edge.size && sum / edge.size > 0.006) { any = true; for (const i of hole) near(n, i, 3, j => { bad[j] = 1; }); }
  }
  if (any) patchOver(km, n, bad, sea);
  sea.forEach((i, k) => { km[i] = depth[k]; });
}

/** Lays water that is joined to the sea flat at height 0, in place. wet: 1 for every cell the map shows as water. Beyond REACH cells from water at sea level a river keeps its own height. */
export function calm(km, n, wet) {
  if (!coastal(km)) return;
  const REACH = 20, far = new Uint8Array(km.length).fill(255), list = [];
  for (let i = 0; i < km.length; i++) if (wet[i] && km[i] < 0.001) { let c = 0; near(n, i, 1, j => { if (wet[j] && km[j] < 0.001) c++; }); if (c > 3) { far[i] = 0; list.push(i); } }      // a single low cell may be an error
  for (let q = 0; q < list.length; q++) { const i = list[q]; if (far[i] < REACH) near(n, i, 1, j => { if (wet[j] && far[j] === 255) { far[j] = far[i] + 1; list.push(j); } }); if (km[i] > 0) km[i] = 0; }
}

/** The highest (sign 1) or lowest (-1) height within r cells, for a piece of map w by h. */
function spread(src, w, h, r, sign) { let a = src; for (const [d, len] of [[1, w], [w, h]]) { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = d === 1 ? x : y, i = y * w + x; let v = -1e9; for (let k = Math.max(0, p - r); k <= Math.min(len - 1, p + r); k++) v = Math.max(v, a[i + (k - p) * d] * sign); o[i] = v * sign; } a = o; } return a; }

/** Is this a flat city? Looks only at the land without tall buildings within 6 km of the middle. In a hilly one a hill under towers may be real: share of land on small hills is 0-3 % in Chicago, London, Dubai and Shanghai, 10-43 % in Seattle, San Francisco, Sydney and Hong Kong. */
export function flat(km, n, cell, list) {
  const R = Math.min(n >> 1, Math.round(6 / cell)), w = 2 * R, o = (n >> 1) - R, land = new Float32Array(w * w), built = new Uint8Array(w * w); let all = 0, hills = 0;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) land[y * w + x] = km[(y + o) * n + x + o];
  for (const b of list) if (b.h > 0.03) { const x = Math.round(b.x / cell + R - 0.5), y = Math.round(b.z / cell + R - 0.5); if (x > 2 && y > 2 && x < w - 3 && y < w - 3) near(w, y * w + x, 3, j => { built[j] = 1; }); }
  const bare = spread(spread(land, w, w, 4, -1), w, w, 4, 1);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (built[i] || land[i] < 0.0008 || Math.hypot(x - R + 0.5, y - R + 0.5) > R) continue; all++; if (land[i] - bare[i] > 0.012) hills++; }
  return all > 200 && hills / all < 0.05;
}

/** Lowers the hills that tall buildings left in a flat city, in place. cell: km between heights, list: buildings measured from the middle. Returns whether anything changed. */
export function settle(km, n, cell, list) {
  const tall = new Float32Array(km.length); let x0 = n, x1 = -1, y0 = n, y1 = -1;
  for (const b of list) if (b.h > 0.05 && Math.min(b.w, b.d) > 0.02) {
    const x = Math.round(b.x / cell + n / 2 - 0.5), y = Math.round(b.z / cell + n / 2 - 0.5); if (x < 3 || y < 3 || x > n - 4 || y > n - 4) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); near(n, y * n + x, 3, j => { tall[j] = Math.max(tall[j], b.h); });
  }
  if (x1 < 0) return false;
  x0 = Math.max(0, x0 - 18); y0 = Math.max(0, y0 - 18); const w = Math.min(n, x1 + 19) - x0, h = Math.min(n, y1 + 19) - y0, land = new Float32Array(w * h), at = (x, y) => (y + y0) * n + x + x0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) land[y * w + x] = km[at(x, y)];
  const reach = (src, r, sign) => spread(src, w, h, r, sign);
  const bare = reach(reach(land, 4, -1), 4, 1), hi = reach(bare, 6, 1), lo = reach(bare, 6, -1), part = new Float32Array(w * h); let changed = false;      // bare: the land without anything narrower than half a kilometre
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, b = tall[at(x, y)]; if (b && land[i] - bare[i] < b * 0.5) part[i] = Math.min(1, Math.max(0, (0.05 - hi[i] + lo[i]) / 0.02)); }      // higher than half the building: a real hill
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, over = land[i] - bare[i] - 0.003; if (over <= 0) continue; let s = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) s += part[i + b * w + a]; if (s) { km[at(x, y)] -= over * s / 9; changed = true; } }
  return changed;
}
