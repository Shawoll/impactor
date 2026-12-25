// Close-up imagery, terrain and buildings for any point on Earth, fetched from public tile servers
// and resampled on the spot into the same patches the bundled places use.
import * as T from '../vendor/three.min.js';
import { R, toLatLon, tileXY } from './geo.js';

const EOX = (layer, z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/${layer}/default/g/${z}/${y}/${x}.jpg`;
const TERRAIN = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const C = 2 * Math.PI * R;

/** Zoom level whose pixels are about `metres` across at this latitude. */
const zoomFor = (lat, metres, max) => Math.max(1, Math.min(max, Math.round(Math.log2(C * 1000 * Math.cos(lat * Math.PI / 180) / 256 / metres))));

/** Tile rectangle covering a local square, plus the stitched picture. */
async function mosaic(url, z, lat0, lon0, cx, cz, half) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const n = 2 ** z, ref = tileXY(...toLatLon(lat0, lon0, cx, cz), z)[0];
  for (let i = 0; i <= 16; i++) for (let j = 0; j <= 16; j++) {
    if (i % 16 && j % 16) continue;
    let [x, y] = tileXY(...toLatLon(lat0, lon0, cx + half * (i / 8 - 1), cz + half * (j / 8 - 1)), z);
    if (x - ref > n / 2) x -= n; if (ref - x > n / 2) x += n;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  x0 = Math.floor(x0); y0 = Math.max(0, Math.floor(y0)); x1 = Math.floor(x1); y1 = Math.min(n - 1, Math.floor(y1));
  const cols = x1 - x0 + 1, rows = y1 - y0 + 1, canvas = document.createElement('canvas'); canvas.width = cols * 256; canvas.height = rows * 256;
  const g = canvas.getContext('2d', { willReadFrequently: url === TERRAIN }); const jobs = []; let good = 0, lost = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
  const total = jobs.length;
  const run = async () => {
    for (let j; lost <= total * 0.3 && (good || lost < 4) && (j = jobs.shift());) for (let attempt = 0; attempt < 2; attempt++) {      // too many gaps, or nothing at all so far: no use waiting for the rest
      try {
        const r = await fetch(url(z, ((j[0] % n) + n) % n, j[1]), { signal: AbortSignal.timeout?.(attempt ? 5000 : 8000) }); if (!r.ok) throw new Error(r.status);
        const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        g.drawImage(b, (j[0] - x0) * 256, (j[1] - y0) * 256); b.close(); good++; break;
      } catch { lost += attempt; /* try once more, then leave a gap */ }
    }
  };
  await Promise.all(Array.from({ length: 8 }, run));
  if (good < total * 0.7) throw new Error('Map tiles could not be loaded');
  return { canvas, g, x0, y0, cols, rows, n, z };
}

const VERT = 'out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = /* glsl */`
precision highp float; in vec2 vUv; out vec4 o; const float PI = 3.14159265359;
uniform mat3 uGeo; uniform vec3 uArea;       // centre x, z and half size in km
vec3 geo(vec2 uv){ vec2 p = uArea.xy + (uv * 2.0 - 1.0) * uArea.z; float r = length(p), t = r / 6371.0; vec2 d = r > 1e-6 ? p / r : vec2(1.0, 0.0); return uGeo * vec3(sin(t) * d.x, cos(t), sin(t) * d.y); }`;
const PROJECT = COMMON + /* glsl */`
uniform sampler2D uTiles; uniform vec4 uRect; uniform float uN, uKey, uLon;   // x0, y0, cols, rows
void main(){
  vec3 g = geo(vUv); float lon = atan(g.y, g.x), lat = asin(clamp(g.z, -1.0, 1.0));
  lon = uLon + mod(lon - uLon + 3.0 * PI, 2.0 * PI) - PI;
  vec2 t = vec2((lon / (2.0 * PI) + 0.5) * uN, (1.0 - log(tan(lat) + 1.0 / cos(lat)) / PI) * 0.5 * uN);
  vec4 c = texture(uTiles, (t - uRect.xy) / uRect.zw);
  if (uKey > 0.0) { vec3 d = abs(c.rgb * 255.0 - vec3(148.0, 166.0, 180.0)); c = vec4(vec3(1.0 - smoothstep(12.0, 20.0, max(d.r, max(d.g, d.b)))), 1.0); }
  o = vec4(c.rgb, 1.0);
}`;
const COPY = 'precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uMap; void main(){ o = texture(uMap, vUv); }';
// Low-frequency colour of the coarser picture, high-frequency detail of the finer one
const MATCH = COMMON + /* glsl */`
uniform sampler2D uFine, uCoarse; uniform vec4 uCoarseArea; uniform float uLod, uGlobal, uRefLod;
vec3 soft(sampler2D s, vec2 uv, float lod, float r){ vec3 a = vec3(0.0); for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) a += textureLod(s, uv + vec2(i, j) * r, lod).rgb; return a / 9.0; }
void main(){
  vec3 f = texture(uFine, vUv).rgb, a = sqrt(soft(uFine, clamp(vUv, 0.06, 0.94), uLod, 0.05)), b;
  if (uGlobal > 0.0) { vec3 g = geo(vUv); b = sqrt(soft(uCoarse, vec2(atan(g.y, g.x) / (2.0 * PI) + 0.5, 0.5 - asin(g.z) / PI), uRefLod, 0.0008)); }
  else { vec2 p = uArea.xy + (vUv * 2.0 - 1.0) * uArea.z; b = sqrt(soft(uCoarse, (p - uCoarseArea.xy) / uCoarseArea.z * 0.5 + 0.5, uRefLod, 0.01)); }
  vec3 k = (b + 0.03) / (a + 0.03); float l = dot(k, vec3(1.0 / 3.0));
  vec3 m = clamp(l * pow(k / l, vec3(0.35)), 0.6, 1.7);
  o = vec4(clamp(f * m * m, 0.0, 1.0), 1.0);
}`;

export class Live {
  constructor(renderer, day) { this.r = renderer; this.day = day; this.jobs = new Map(); this.next = 1; }

  bake(frag, uniforms, size, srgb) {
    const rt = new T.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, colorSpace: srgb ? T.SRGBColorSpace : T.NoColorSpace });
    rt.texture.anisotropy = Math.min(4, this.r.capabilities.getMaxAnisotropy());
    const tri = this.tri ??= new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, blending: T.NoBlending });
    const mesh = new T.Mesh(tri, m); mesh.frustumCulled = false; const s = new T.Scene(); s.add(mesh);
    this.r.setRenderTarget(rt); this.r.render(s, new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)); this.r.setRenderTarget(null); m.dispose();
    const free = rt.texture.dispose.bind(rt.texture); rt.texture.dispose = () => { free(); rt.dispose(); };
    rt.texture.userData.rt = rt; return rt.texture;
  }

  /** The water map as one value per height, 1 for water, or null: nice to have, so hardly waited for. */
  async wetCells(map, n) {
    const t = this.bake(COPY, { uMap: { value: map } }, n, false), px = new Uint8Array(n * n * 4), out = new Uint8Array(n * n);
    try { await Promise.race([this.r.readRenderTargetPixelsAsync(t.userData.rt, 0, 0, n, n, px), new Promise((_, no) => setTimeout(no, 3000, new Error('Too slow')))]); } catch { return null; } finally { t.dispose(); }
    for (let i = 0; i < out.length; i++) out[i] = px[i * 4] > 127 ? 1 : 0;
    return out;
  }

  /** One square patch. `geo` is the target's frame; (cx, cz) its centre in local km. `coarse` is the patch to match, or null for the globe. */
  async patch({ lat, lon, geo, cx = 0, cz = 0, half, metres, size, coarse = null, water = false }) {
    const [la] = toLatLon(lat, lon, cx, cz); if (Math.abs(la) > 80) throw new Error('No close-up imagery this near the pole');
    const u = v => ({ value: v }), area = { uGeo: u(geo), uArea: u(new T.Vector3(cx, cz, half)) };
    const project = async (layer, z, key) => {
      const m = await mosaic((q, x, y) => EOX(layer, q, x, y), z, lat, lon, cx, cz, half), t = new T.Texture(m.canvas);
      t.flipY = false; t.generateMipmaps = false; t.minFilter = T.LinearFilter; t.colorSpace = key ? T.NoColorSpace : T.SRGBColorSpace; t.needsUpdate = true;
      const [, lo] = toLatLon(lat, lon, cx, cz), lonRef = (m.x0 + m.cols / 2) / m.n * 2 * Math.PI - Math.PI;
      const out = this.bake(PROJECT, { ...area, uTiles: u(t), uRect: u(new T.Vector4(m.x0, m.y0, m.cols, m.rows)), uN: u(m.n), uKey: u(key ? 1 : 0), uLon: u(lonRef) }, key ? 1024 : size, !key);
      t.dispose(); return out;
    };
    const [raw, wet, h] = await Promise.all([project('s2cloudless_3857', zoomFor(la, metres, 13), false), water ? project('terrain-light_3857', zoomFor(la, 24, 13), true).catch(() => null) : null, this.heights({ lat, lon, cx, cz, half })]);
    const color = this.bake(MATCH, { ...area, uFine: u(raw), uCoarse: u(coarse?.texture ?? this.day()), uCoarseArea: u(new T.Vector4(coarse?.cx ?? 0, coarse?.cz ?? 0, coarse?.half ?? 1, 0)), uLod: u(Math.log2(size / 14)), uGlobal: u(coarse ? 0 : 1), uRefLod: u(coarse ? 5 : 2.5) }, size, true);
    raw.dispose(); return { color, water: wet, wet: wet ? await this.wetCells(wet, h.n) : null, ...h };
  }

  async heights({ lat, lon, cx, cz, half }, n = 512) {
    const [la] = toLatLon(lat, lon, cx, cz), z = zoomFor(la, half * 2000 / n, 12), m = await mosaic(TERRAIN, z, lat, lon, cx, cz, half);
    const W = m.canvas.width, H = m.canvas.height, px = m.g.getImageData(0, 0, W, H).data, src = new Float32Array(W * H), km = new Float32Array(n * n);
    for (let i = 0; i < src.length; i++) src[i] = px[i * 4 + 3] ? px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768 : 0;
    // Exact projection on a coarse lattice, linear in between: a quarter of a million trig calls saved
    const L = 33, lx = new Float64Array(L * L), ly = new Float64Array(L * L), ref = m.x0 + m.cols / 2;
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) {
      let [x, y] = tileXY(...toLatLon(lat, lon, cx + half * (2 * i / (L - 1) - 1), cz + half * (2 * j / (L - 1) - 1)), z);
      if (x - ref > m.n / 2) x -= m.n; if (ref - x > m.n / 2) x += m.n;
      lx[j * L + i] = (x - m.x0) * 256 - 0.5; ly[j * L + i] = (y - m.y0) * 256 - 0.5;
    }
    const lerp = (a, i, j, u, v) => { const k = j * L + i; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + L] * (1 - u) + a[k + L + 1] * u) * v; };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const gx = (x + 0.5) / n * (L - 1), gy = (y + 0.5) / n * (L - 1), i = Math.min(L - 2, gx | 0), j = Math.min(L - 2, gy | 0);
      const fx = Math.max(0, Math.min(W - 1.001, lerp(lx, i, j, gx - i, gy - j))), fy = Math.max(0, Math.min(H - 1.001, lerp(ly, i, j, gx - i, gy - j))), X = fx | 0, Y = fy | 0, u = fx - X, v = fy - Y, k = Y * W + X;
      km[y * n + x] = ((src[k] * (1 - u) + src[k + 1] * u) * (1 - v) + (src[k + W] * (1 - u) + src[k + W + 1] * u) * v) / 1000;
    }
    if (half < 40) despike(km, n);
    return { km, n };
  }

  /** Real buildings and bridges near a local point, or null if the service has none to give. */
  city(job) {
    if (!this.worker) {
      this.worker = new Worker(new URL('./city-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = e => { const j = this.jobs.get(e.data.id); this.jobs.delete(e.data.id); if (j) e.data.error ? j[1](new Error(e.data.error)) : j[0](e.data.ok); };
      this.worker.onerror = () => { for (const j of this.jobs.values()) j[1](new Error('Building loader failed')); this.jobs.clear(); };
    }
    return new Promise((ok, no) => { const id = this.next++; this.jobs.set(id, [ok, no]); this.worker.postMessage({ id, job }); setTimeout(() => { if (this.jobs.delete(id)) no(new Error('Buildings took too long to load')); }, 25000); });
  }
}

/** Knock out false needles in the source elevation: compare each sample with the median of its neighbourhood blocks. */
function despike(h, n, b = 16) {
  const m = n / b, med = new Float32Array(m * m), v = [];
  for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { v.length = 0; for (let j = 0; j < b; j += 2) for (let i = 0; i < b; i += 2) v.push(h[(y * b + j) * n + x * b + i]); v.sort((a, c) => a - c); med[y * m + x] = v[v.length >> 1]; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = Math.min(m - 1, x / b | 0), Y = Math.min(m - 1, y / b | 0); let lo = 1e9, hi = -1e9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = med[Math.max(0, Math.min(m - 1, Y + j)) * m + Math.max(0, Math.min(m - 1, X + i))]; if (q < lo) lo = q; if (q > hi) hi = q; }
    const k = y * n + x; if (h[k] > hi + 0.7 || h[k] < lo - 0.7) h[k] = med[Y * m + X];
  }
}
