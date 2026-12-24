// Cars that follow the real streets. Positions are walked on the CPU, which is cheap for a few thousand of them.
import { UNIT } from './mvt.js';
import { mulberry } from './decode.js';

const SPEED = [0, 0.026, 0.022, 0.015, 0.013, 0.012, 0.008], SHARE = [0, 5, 4, 3, 2.4, 1.6, 0.35];   // km/s and relative busyness, by street kind

/** Split street lines into drivable paths, in km. (cx, cz) is where the lines are measured from. */
export function roadsFrom(streets, cx, cz) {
  const out = []; let sum = 0;
  for (let i = 0; i < streets.length;) {
    const kind = streets[i++], n = streets[i++], at = i; i += n * 2; if (kind > 6) continue;
    const pts = new Float32Array(n * 3); let len = 0;
    for (let j = 0; j < n; j++) {
      const x = cx + streets[at + j * 2] * UNIT, z = cz + streets[at + j * 2 + 1] * UNIT;
      if (j) len += Math.hypot(x - pts[j * 3 - 3], z - pts[j * 3 - 2]); pts.set([x, z, len], j * 3);
    }
    if (len > 0.06) { sum += len * SHARE[kind]; out.push({ pts, n, len, kind, sum }); }
  }
  return out;
}

export class Traffic {
  constructor(count) { this.max = count; this.pos = new Float32Array(count * 4); this.n = this.all = 0; this.t = 0; this.pace = 1; }
  use(roads) {
    if (this.roads === roads) return; this.roads = roads; this.cars = []; this.n = this.all = 0; if (!roads?.length) return;
    const rnd = mulberry(23), total = roads[roads.length - 1].sum, km = roads.reduce((s, r) => s + r.len, 0); this.n = Math.min(this.max >> 1, Math.round(km * 14));
    for (let i = 0; i < this.n; i++) {
      const w = rnd() * total; let a = 0, b = roads.length - 1; while (a < b) { const m = (a + b) >> 1; roads[m].sum < w ? a = m + 1 : b = m; }
      const r = roads[a]; this.cars.push({ r, s: rnd() * r.len, v: SPEED[r.kind] * (0.7 + 0.6 * rnd()), back: rnd() < 0.5, i: 1 });
    }
    // Parked along the quieter streets, nearest to the middle of town first
    const P = this.pos; let k = this.n;
    for (const r of roads.filter(r => r.kind > 1 && Math.hypot(r.pts[0], r.pts[1]) < 2.2).sort((a, b) => Math.hypot(a.pts[0], a.pts[1]) - Math.hypot(b.pts[0], b.pts[1]))) {
      for (let i = 1; i < r.n && k < this.max; i++) {
        const a = i * 3 - 3, p = r.pts, l = p[a + 5] - p[a + 2], dx = (p[a + 3] - p[a]) / l, dz = (p[a + 4] - p[a + 1]) / l, off = r.kind < 5 ? 0.0066 : 0.0044;
        for (let s = 0.012; s < l - 0.012 && k < this.max; s += 0.0062) { if (rnd() > 0.42) continue; const d = rnd() < 0.5 ? -1 : 1; P.set([p[a] + dx * s - dz * d * off, p[a + 1] + dz * s + dx * d * off, dx * d, dz * d], k++ * 4); }
      }
    }
    this.all = k; this.fresh = true; this.step(0);
  }
  /** Move on by dt seconds. `go` is false once something has fallen from the sky. */
  step(dt, go = true) {
    this.pace = Math.max(0, Math.min(1, this.pace + (go ? dt : -dt * 1.5))); const P = this.pos;
    for (let k = 0; k < this.n; k++) {
      const c = this.cars[k], { pts, n, len } = c.r; c.s += c.v * dt * this.pace; if (c.s >= len) { c.s -= len; c.i = 1; }
      const s = c.back ? len - c.s : c.s; let i = c.i; while (i < n - 1 && pts[i * 3 + 2] < s) i++; while (i > 1 && pts[i * 3 - 1] > s) i--; c.i = i;
      const a = i * 3 - 3, l = pts[a + 5] - pts[a + 2] || 1e-6, f = (s - pts[a + 2]) / l, dx = (pts[a + 3] - pts[a]) / l, dz = (pts[a + 4] - pts[a + 1]) / l, d = c.back ? -1 : 1, lane = c.r.kind < 5 ? 0.0032 : 0.0018;
      P[k * 4] = pts[a] + dx * l * f - dz * d * lane; P[k * 4 + 1] = pts[a + 1] + dz * l * f + dx * d * lane; P[k * 4 + 2] = dx * d; P[k * 4 + 3] = dz * d;
    }
  }
}
