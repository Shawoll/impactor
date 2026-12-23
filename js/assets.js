import * as T from '../vendor/three.min.js';
import { coastDistance } from './live.js';

const BASE = new URL('../assets/', import.meta.url);

async function get(path) {
  const r = await fetch(new URL(path, BASE));
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r;
}

async function gunzip(path) {
  const buf = new Uint8Array(await (await get(path)).arrayBuffer());
  if (buf[0] !== 0x1f || buf[1] !== 0x8b) return buf; // the server already unpacked it
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function loadImage(renderer, path, { srgb = true, repeatX = false } = {}) {
  const blob = await (await get(path)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = new T.Texture(bmp);
  t.flipY = false;
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  t.wrapS = repeatX ? T.RepeatWrapping : T.ClampToEdgeWrapping;
  t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true; t.needsUpdate = true;
  renderer.initTexture(t);
  bmp.close();
  return t;
}

/** Elevation (km) plus distance to the sea (km) in one filterable texture. `cell` is the grid spacing in km. */
export function heightTexture(renderer, km, w, h, cell, wrap = false) {
  const useFloat = renderer.extensions.has('OES_texture_float_linear'), n = w * h, sea = coastDistance(km, w, h, cell, wrap);
  const out = useFloat ? new Float32Array(n * 2) : new Uint16Array(n * 2), f = useFloat ? v => v : T.DataUtils.toHalfFloat;
  for (let i = 0; i < n; i++) { out[i * 2] = f(km[i]); out[i * 2 + 1] = f(sea[i]); }
  const t = new T.DataTexture(out, w, h, T.RGFormat, useFloat ? T.FloatType : T.HalfFloatType);
  t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = wrap ? T.RepeatWrapping : T.ClampToEdgeWrapping;
  t.needsUpdate = true; t.userData = { km, w, h };
  return t;
}

/** Delta-coded int16 metres. */
export async function loadHeights(renderer, path, w, h, cell, wrap = false) {
  const b = await gunzip(path), n = w * h, km = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) {
    let v = y ? Math.round(km[i - w] * 1000) : 0;
    for (let x = 0; x < w; x++, i++) { v = (v + ((b[i] | b[n + i] << 8) << 16 >> 16)) << 16 >> 16; km[i] = v / 1000; }
  }
  return heightTexture(renderer, km, w, h, cell, wrap);
}

/** Footprints as {x, z, w, d, h, a}, in km and radians, biggest first. */
export async function loadBuildings(path) {
  const b = await gunzip(path), v = new DataView(b.buffer, b.byteOffset), n = v.getUint32(0, true), out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = {
    x: v.getInt16(4 + i * 2, true) / 5000, z: -v.getInt16(4 + n * 2 + i * 2, true) / 5000, h: v.getUint16(4 + n * 4 + i * 2, true) / 10000,
    w: b[4 + n * 6 + i] / 1000, d: b[4 + n * 7 + i] / 1000, a: -b[4 + n * 8 + i] / 255 * Math.PI / 2 };
  return out;
}

/** Street lines as [kind, count, x, z, ...], in half metres. */
export const loadStreets = async path => { const b = await gunzip(path); return new Int16Array(b.slice().buffer); };
export const loadText = async path => (await get(path)).text();
export const loadBytes = gunzip;
export const loadJSON = async path => (await get(path)).json();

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
  const t = new T.DataTexture(out, size, size, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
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
  const t = new T.Data3DTexture(out, size, size, size);
  t.format = T.RGFormat; t.type = T.UnsignedByteType; t.unpackAlignment = 1;
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true;
  return t;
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
