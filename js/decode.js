// Everything that turns files into numbers. No graphics here, so it runs in a background thread as well as on the page.
import { dress, styleOf } from './city.js';
import { mend, calm, flat, settle, coastal } from './relief.js';

const BASE = new URL('../assets/', import.meta.url);

export async function get(path) {
  const r = await fetch(new URL(path, BASE));
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r;
}

export async function gunzip(path) {
  const buf = new Uint8Array(await (await get(path)).arrayBuffer());
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) return buf; // the server already unpacked it
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Quietly fetch the listed places into the browser's cache, one file at a time, so that flying there never waits for the network. */
export async function prefetch(places, calm) {
  if (navigator.connection?.saveData || /2g|3g/.test(navigator.connection?.effectiveType ?? '')) return;
  const files = p => [...p.levels.flatMap(l => [`${p.id}-${l}.webp`, `${p.id}-${l}.hgt`]), ...(p.levels.includes(0) ? [`${p.id}-water.webp`] : []), ...(p.city ? [`${p.id}.bld`, `${p.id}-bridges.json`, `${p.id}-streets.bin`] : [])];
  for (const f of places.flatMap(files)) {
    while (!calm()) await new Promise(ok => setTimeout(ok, 1000));
    try { await (await fetch(new URL(`loc/${f}`, BASE), { priority: 'low' })).arrayBuffer(); } catch { return; }
  }
}

/** 16-bit floats, for devices that can't smooth 32-bit ones. */
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v; const x = u32[0], s = x >> 16 & 0x8000, e = (x >> 23 & 255) - 112, m = x >> 13 & 0x3ff;
  return e >= 31 ? s | 0x7bff : e > 0 ? s | e << 10 | m : e < -10 ? s : s | (m | 0x400) >> 1 - e;
}
/** Elevation (km) and distance to the sea (km), interleaved for the graphics card. `cell` is the grid spacing in km. tide: up to which height (km) mapped water belongs to the sea; none where no part of the map lies at sea level. wet: which cells are water, if known. */
export function heightData(km, w, h, cell, wrap, float, wet) {
  if (!wrap && cell < 0.1) { mend(km, w); if (wet) calm(km, w, wet); }
  const n = w * h, sea = coastDistance(km, w, h, cell, wrap), tex = float ? new Float32Array(n * 2) : new Uint16Array(n * 2);
  if (float) for (let i = 0; i < n; i++) { tex[i * 2] = km[i]; tex[i * 2 + 1] = sea[i]; } else for (let i = 0; i < n; i++) { tex[i * 2] = half(km[i]); tex[i * 2 + 1] = half(sea[i]); }
  return { km, w, h, tex, tide: coastal(km) ? 0.012 : -1 };
}
/** Delta-coded int16 metres. */
export async function heights({ path, w, h, cell, wrap = false, float, water }) {
  const [b, wet] = await Promise.all([gunzip(path), water ? wetCells(water, w).catch(() => null) : null]), n = w * h, km = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) {
    let v = y ? Math.round(km[i - w] * 1000) : 0;
    for (let x = 0; x < w; x++, i++) { v = (v + ((b[i] | b[n + i] << 8) << 16 >> 16)) << 16 >> 16; km[i] = v / 1000; }
  }
  return heightData(km, w, h, cell, wrap, float, wet);
}

/** A water map as one value per height: 1 for water. Null in browsers that cannot unpack pictures here. */
async function wetCells(path, n) {
  const p = await picture({ path }); if (!p) return null;
  const k = p.w / n, out = new Uint8Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[y * n + x] = p.data[(Math.floor((y + 0.5) * k) * p.w + Math.floor((x + 0.5) * k)) * 4] > 127 ? 1 : 0;
  return out;
}

/** A picture as plain bytes. Unpacking it in the background spares the page a long stall when it goes to the graphics card. */
export async function picture({ path, small }) {
  if (typeof OffscreenCanvas !== 'function') return null;
  const bmp = await createImageBitmap(await (await get(path)).blob(), { colorSpaceConversion: 'none' }), { width: w, height: h } = bmp, g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!g) return null; g.drawImage(bmp, 0, 0);
  const s = small ? new OffscreenCanvas(360, 180).getContext('2d', { willReadFrequently: true }) : null; s?.drawImage(bmp, 0, 0, 360, 180); bmp.close();
  return { w, h, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer), tiny: s ? { w: 360, h: 180, data: new Uint8Array(s.getImageData(0, 0, 360, 180).data.buffer) } : null };
}

export const HALF = [16, 160, 1600];
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Read a square height patch `half` km to each side of (cx, cz). */
export function readPatch({ km, w }, cx, cz, half, x, z) {
  const u = (0.5 + (x - cx) / (2 * half)) * w - 0.5, v = (0.5 + (z - cz) / (2 * half)) * w - 0.5, X = clamp(u | 0, 0, w - 2), Y = clamp(v | 0, 0, w - 2), a = clamp(u - X), b = clamp(v - Y), k = Y * w + X;
  return mix(mix(km[k], km[k + 1], a), mix(km[k + w], km[k + w + 1], a), b);
}
/** Height at a local point from the finest patch that covers it, or null. */
export function groundAt(h, levels, x, z) {
  for (const l of levels) if (Math.max(Math.abs(x), Math.abs(z)) < HALF[l] * 0.78) return readPatch(h[l], 0, 0, HALF[l], x, z);
  return null;
}

/** Footprints as {x, z, w, d, h, a}, in km and radians, biggest first. */
export function footprints(b) {
  const v = new DataView(b.buffer, b.byteOffset), n = v.getUint32(0, true), out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = {
    x: v.getInt16(4 + i * 2, true) / 5000, z: -v.getInt16(4 + n * 2 + i * 2, true) / 5000, h: v.getUint16(4 + n * 4 + i * 2, true) / 10000,
    w: b[4 + n * 6 + i] / 1000, d: b[4 + n * 7 + i] / 1000, a: -b[4 + n * 8 + i] / 255 * Math.PI / 2 };
  return out;
}
/** Takes the hills that tall buildings left out of a height patch (km and tex), in place. careful: only in a flat city, for places nobody has looked at. Returns the patch, or null if nothing changed. */
export function lower({ km, w, tex }, cell, list, float, careful = false) {
  if (careful && !flat(km, w, cell, list) || !settle(km, w, cell, list)) return null;
  for (let i = 0; i < km.length; i++) tex[i * 2] = float ? km[i] : half(km[i]);
  return { km, tex };
}

/** Terrain and buildings of a bundled place, ready for the graphics card. */
export async function place({ id, levels, city, float, lat, lon }) {
  const [raw, bridges, ...h] = await Promise.all([city ? gunzip(`loc/${id}.bld`) : null, city ? get(`loc/${id}-bridges.json`).then(r => r.json()).catch(() => []) : [],
    ...[0, 1, 2].map(l => levels.includes(l) ? heights({ path: `loc/${id}-${l}.hgt`, w: 512, h: 512, cell: HALF[l] / 256, float, water: l === 0 ? `loc/${id}-water.webp` : null }) : null)]);
  const list = raw ? footprints(raw) : null; if (list && h[0]) lower(h[0], HALF[0] / 256, list, float);
  return { h, raw, bridges, city: raw ? dress(list, bridges, (x, z) => groundAt(h, levels, x, z) ?? 0, styleOf(lat, lon)) : null };
}

/** Kilometres from each cell to the nearest sea cell (h < 0), by a two-pass sweep. */
export function coastDistance(km, w, h, cell, wrap = false) {
  const d = new Float32Array(w * h), D = cell * Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = km[i] < -0.0005 ? 0 : 9999;
  const at = (x, y) => { if (y < 0 || y >= h) return 9999; if (x < 0 || x >= w) { if (!wrap) return 9999; x = (x + w) % w; } return d[y * w + x]; };
  for (let pass = 0; pass < (wrap ? 2 : 1); pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + cell, at(x, y - 1) + cell, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D); }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + cell, at(x, y + 1) + cell, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D); }
  }
  return d;
}

/** Tiling 2D noise, four octave-shifted channels. */
export function noise2D(size = 512) {
  const out = new Uint8Array(size * size * 4);
  const rnd = mulberry(7);
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(size * size);
    let amp = 1;
    for (let cells = 4 << c; cells <= size / 2; cells *= 2, amp *= 0.55) {
      const g = new Float32Array(cells * cells).map(rnd), k = cells / size;
      for (let y = 0; y < size; y++) {
        const fy = y * k, y0 = fy | 0, ty = smooth(fy - y0), y1 = (y0 + 1) % cells;
        for (let x = 0; x < size; x++) {
          const fx = x * k, x0 = fx | 0, tx = smooth(fx - x0), x1 = (x0 + 1) % cells;
          const a = g[y0 * cells + x0], b = g[y0 * cells + x1], d = g[y1 * cells + x0], e = g[y1 * cells + x1];
          acc[y * size + x] += amp * (a + (b - a) * tx + (d - a) * ty + (a - b - d + e) * tx * ty);
        }
      }
    }
    normalise(acc, (i, v) => { out[i * 4 + c] = v; });
  }
  return out;
}

/** Tiling 3D noise: r = soft value noise, g = billowing cells. */
export function noise3D(size = 64) {
  const n = size ** 3, out = new Uint8Array(n * 2), rnd = mulberry(11);
  const soft = new Float32Array(n), cell = new Float32Array(n);
  let amp = 1;
  for (let cells = 4; cells <= 32; cells *= 2, amp *= 0.5) {
    const g = new Float32Array(cells ** 3).map(rnd), k = cells / size, at = (x, y, z) => g[((z % cells) * cells + (y % cells)) * cells + (x % cells)];
    for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      const X = x * k | 0, Y = y * k | 0, Z = z * k | 0, u = smooth(x * k - X), v = smooth(y * k - Y), w = smooth(z * k - Z);
      const l = (a, b, q) => a + (b - a) * q;
      soft[i] += amp * l(l(l(at(X, Y, Z), at(X + 1, Y, Z), u), l(at(X, Y + 1, Z), at(X + 1, Y + 1, Z), u), v),
        l(l(at(X, Y, Z + 1), at(X + 1, Y, Z + 1), u), l(at(X, Y + 1, Z + 1), at(X + 1, Y + 1, Z + 1), u), v), w);
    }
  }
  amp = 1;
  for (let cells = 4; cells <= 16; cells *= 2, amp *= 0.5) {
    const pts = new Float32Array(cells ** 3 * 3).map(rnd), k = cells / size;
    for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      const fx = x * k, fy = y * k, fz = z * k, X = fx | 0, Y = fy | 0, Z = fz | 0;
      let best = 9;
      for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
        const j = (((Z + c + cells) % cells * cells + (Y + b + cells) % cells) * cells + (X + a + cells) % cells) * 3;
        const dx = X + a + pts[j] - fx, dy = Y + b + pts[j + 1] - fy, dz = Z + c + pts[j + 2] - fz, d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
      }
      cell[i] += amp * (1 - Math.sqrt(best));
    }
  }
  normalise(soft, (i, v) => { out[i * 2] = v; });
  normalise(cell, (i, v) => { out[i * 2 + 1] = v; });
  return out;
}

const smooth = t => t * t * (3 - 2 * t);
export function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function normalise(a, put) {
  let lo = 1e9, hi = -1e9;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < a.length; i++) put(i, (a[i] - lo) / (hi - lo) * 255);
}
