// Shapes for the falling rock. Each is a distance from the centre in every direction, so any of them can be
// sculpted onto the same even grid. Real ones follow the published dimensions; the fine detail is invented.
import { mulberry } from './assets.js';

/** ell: half-axes. top: spinning-top profile, lower is sharper. lobes: [centre, half-axes], all containing the origin. */
export const SHAPES = {
  // To choose from when building your own
  rough: { label: 'Rough', ell: [1.06, 0.88, 0.94], seed: 23 },
  round: { label: 'Round', ell: [1, 0.97, 1], waves: 0.35, craters: 60, deep: 0.8, seed: 4 },
  long: { label: 'Long', ell: [1.75, 0.72, 0.8], seed: 9 },
  twin: { label: 'Two lobes', lobes: [[[-0.45, 0, 0], [1, 0.74, 0.8]], [[0.6, 0.02, 0], [0.78, 0.6, 0.66]]], seed: 12 },
  // Real objects
  tunguska: { ell: [1.14, 0.84, 0.98], seed: 51 },
  killer: { ell: [1.04, 0.9, 0.98], craters: 90, wide: 0.65, seed: 62 },
  flat: { ell: [1.15, 0.6, 1.08], waves: 0.9, boulders: 60, seed: 31 },
  metal: { ell: [1.18, 0.82, 0.95], waves: 1.3, craters: 110, wide: 0.55, deep: 1.5, seed: 8 },
  disc: { ell: [1.5, 0.27, 1.44], waves: 0.5, craters: 14, deep: 0.35, seed: 40 },
  dimorphos: { ell: [1.07, 0.76, 1.04], waves: 0.5, craters: 8, deep: 0.5, boulders: 260, seed: 3 },
  itokawa: { lobes: [[[-0.75, 0, 0], [1.25, 0.62, 0.86]], [[0.5, 0.06, 0], [0.74, 0.52, 0.58]]], waves: 0.5, craters: 8, deep: 0.4, boulders: 220, seed: 6 },
  apophis: { lobes: [[[-0.35, 0, 0], [1, 0.74, 0.8]], [[0.55, 0, 0], [0.8, 0.62, 0.68]]], waves: 0.8, craters: 24, boulders: 90, seed: 15 },
  bennu: { top: 1.7, ell: [1, 0.93, 0.98], waves: 0.3, craters: 12, deep: 0.45, boulders: 260, seed: 2 },
  ryugu: { top: 1.45, ell: [1, 0.9, 1], waves: 0.25, craters: 14, deep: 0.6, boulders: 200, seed: 19 },
  da1950: { top: 1.95, ell: [1, 0.86, 0.98], waves: 0.6, craters: 20, boulders: 60, seed: 26 },
  toutatis: { lobes: [[[-0.62, 0, 0], [1.3, 0.72, 0.86]], [[0.86, 0.05, 0], [0.98, 0.5, 0.56]]], craters: 40, seed: 7 },
  duck: { lobes: [[[-0.28, -0.4, 0], [1.22, 0.66, 0.98]], [[0.36, 0.5, 0], [0.76, 0.74, 0.72]]], soft: 0.03, waves: 0.9, craters: 26, wide: 0.7, seed: 14 },
  halley: { lobes: [[[-0.5, 0, 0], [1.2, 0.7, 0.75]], [[0.62, 0.04, 0], [0.95, 0.58, 0.62]]], waves: 1.1, craters: 24, seed: 21 },
  eros: { lobes: [[[-0.62, 0.17, 0], [1.05, 0.56, 0.56]], [[0.62, 0.17, 0], [1.02, 0.52, 0.52]]], waves: 0.6, craters: 60, wide: 0.5, seed: 33 },
};

/** Radius in every direction, scaled so that the volume is that of a unit sphere. Returns { at, reach }. */
export function profile(name) {
  const s = SHAPES[name] ?? SHAPES.rough, rnd = mulberry(s.seed), count = s.craters ?? 46, wide = s.wide ?? 1, deep = s.deep ?? 1, dents = [], waves = [];
  const way = () => { const z = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(a), q * Math.sin(a), z]; };
  for (let i = 0; i < count; i++) { const d = way(), w = (0.07 + 0.42 * rnd() ** 3.2) * wide; dents.push([...d, w, (0.7 + 0.5 * rnd()) * deep * 0.24 * w, Math.cos(Math.min(3.1, w * 1.7)), 0]); }
  for (let i = 0; i < (s.boulders ?? 0); i++) { const d = way(), w = 0.022 + 0.085 * rnd() ** 4; dents.push([...d, w, w * (0.35 + 0.3 * rnd()), Math.cos(w), 1]); }
  for (let i = 0; i < 22; i++) { const f = 1.1 + i * 0.42, d = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], l = Math.hypot(...d) || 1; waves.push([...d.map(v => v / l * f), rnd() * 6.283, 0.075 / f ** 1.15 * (s.waves ?? 1)]); }
  const [ex, ey, ez] = s.ell ?? [1, 1, 1];
  const body = (x, y, z) => {
    if (s.lobes) {
      let r = 0;
      for (const [c, a] of s.lobes) {
        const A = (x / a[0]) ** 2 + (y / a[1]) ** 2 + (z / a[2]) ** 2, B = x * c[0] / a[0] ** 2 + y * c[1] / a[1] ** 2 + z * c[2] / a[2] ** 2, C = (c[0] / a[0]) ** 2 + (c[1] / a[1]) ** 2 + (c[2] / a[2]) ** 2 - 1;
        const q = B * B - A * C, t = q > 0 ? Math.max(0, (B + Math.sqrt(q)) / A) : 0; r = (r + t + Math.sqrt((r - t) ** 2 + (s.soft ?? 0.006))) / 2;
      }
      return r;
    }
    const e = 1 / Math.sqrt((x / ex) ** 2 + (y / ey) ** 2 + (z / ez) ** 2); if (!s.top) return e;
    const flat = Math.hypot(x, z); return e * (flat ** s.top + (Math.abs(y) + 0.015) ** s.top) ** (-1 / s.top);
  };
  const raw = (x, y, z) => {
    let h = 1;
    for (const w of waves) h += w[4] * Math.sin(w[0] * x + w[1] * y + w[2] * z + w[3]);
    for (const k of dents) {
      const c = x * k[0] + y * k[1] + z * k[2]; if (c < k[5]) continue;
      const d = Math.acos(Math.min(1, c)) / k[3]; h += k[6] ? k[4] * Math.sqrt(1 - d * d) : k[4] * (d < 1 ? d * d - 0.8 : 0.2 * Math.exp(-(d - 1) * 5));
    }
    return h * body(x, y, z);
  };
  let vol = 0, reach = 0; const N = 900;
  for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, q = Math.sqrt(1 - y * y), a = i * 2.39996, r = raw(q * Math.cos(a), y, q * Math.sin(a)); vol += r ** 3; reach = Math.max(reach, r); }
  const k = Math.cbrt(N / vol); return { at: (x, y, z) => raw(x, y, z) * k, reach: reach * k };
}

/** Sculpt a profile onto a cube-sphere, whose polygons are even everywhere. n is the grid size of one side. */
export function sculpt(name, n) {
  const { at, reach } = profile(name), verts = 6 * (n + 1) ** 2, pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), idx = new Uint32Array(n * n * 36), m = n + 3, g = new Float32Array(m * m * 3), v = [0, 0, 0];
  let o = 0, t = 0;
  for (const [A, B, C] of [[0, 1, 2], [2, 1, 0], [0, 2, 1]]) for (const s of [1, -1]) {
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {      // one extra row all round, for the slopes at the seams
      v[A] = Math.tan(((i - 1) / n - 0.5) * Math.PI / 2); v[B] = Math.tan(((j - 1) / n - 0.5) * Math.PI / 2); v[C] = s; const l = Math.hypot(...v), r = at(v[0] / l, v[1] / l, v[2] / l) / l; g.set([v[0] * r, v[1] * r, v[2] * r], (i * m + j) * 3);
    }
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const c = ((i + 1) * m + j + 1) * 3, a = c + m * 3, b = c - m * 3, d = c + 3, e = c - 3, ux = g[a] - g[b], uy = g[a + 1] - g[b + 1], uz = g[a + 2] - g[b + 2], wx = g[d] - g[e], wy = g[d + 1] - g[e + 1], wz = g[d + 2] - g[e + 2];
      let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const out = x * g[c] + y * g[c + 1] + z * g[c + 2] < 0 ? -1 : 1, l = Math.hypot(x, y, z) * out, k = (o + i * (n + 1) + j) * 3;
      pos[k] = g[c]; pos[k + 1] = g[c + 1]; pos[k + 2] = g[c + 2]; nor[k] = x / l; nor[k + 1] = y / l; nor[k + 2] = z / l;
      if (i < n && j < n) { const p = k / 3; idx.set(out > 0 ? [p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2] : [p, p + 1, p + n + 1, p + 1, p + n + 2, p + n + 1], t); t += 6; }
    }
    o += (n + 1) ** 2;
  }
  return { pos, nor, idx, reach };
}
