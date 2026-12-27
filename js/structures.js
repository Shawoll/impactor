// Bridges and landmarks as one mesh per city: whatever a stretched box cannot show. No three.js here, so it can run in a worker.
// Where a bridge runs and how a landmark is laid out comes from the map; deck heights, piers and towers of bridges are invented.
import { landmarks } from './landmarks.js';
import { STREET } from './mvt.js';

/** What a surface is, for `structureFrag`. */
export const FACE = { plain: 0, wall: 1, tiles: 2, road: 3, rail: 4, glass: 5, gothic: 6, side: 7, pier: 8, front: 9, stone: 10 };
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), hash = (x, z) => { const s = Math.sin(x * 9170.1 + z * 31171.7) * 43758.5453; return s - Math.floor(s); };
const FIELDS = { position: 3, normal: 3, iPos: 2, iMisc: 4, aUv: 3, aTint: 1 };

/**
 * Collects faces. All points are [x, y, z] in km, y above the ground at the anchor. Everything that shares an anchor stands and falls together.
 */
export class Builder {
  constructor() { this.n = 0; this.ix = []; for (const k in FIELDS) this[k] = []; this.at(0, 0, 0); this.paint(0.4, 0.4, 0.4); }
  /** x, z: where the next faces belong; ground: height there; high: of the whole thing; rnd: its luck when the shock comes. */
  at(x, z, ground, high = 0.02, rnd = hash(x, z)) { this.x = x; this.z = z; this.ground = ground; this.high = high; this.rnd = rnd; return this; }
  /** Colour (0..1, linear) and kind of the next faces. */
  paint(r, g, b, kind = FACE.plain) { this.tint = Math.round(clamp(r) * 255) * 65536 + Math.round(clamp(g) * 255) * 256 + Math.round(clamp(b) * 255); this.kind = kind; return this; }
  vert(p, n, u, v, w) {
    this.position.push(p[0] - this.x, p[1], p[2] - this.z); this.normal.push(...n); this.iPos.push(this.x, this.z); this.iMisc.push(this.ground, this.rnd, this.high, this.kind); this.aUv.push(u, v, w); this.aTint.push(this.tint); return this.n++;
  }
  /** Four corners in order; `out` is any direction pointing away from the inside. Coordinates on the face: along a to b, and height. */
  quad(a, b, c, d, out) {
    let e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; if (Math.hypot(...f) < 1e-7) f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; if (Math.hypot(...e) < 1e-7) e = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1, s = (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1) / l; n = n.map(v => v * s);
    const w = Math.hypot(b[0] - a[0], b[2] - a[2]), t = Math.hypot(c[0] - d[0], c[2] - d[2]), i = this.vert(a, n, -w / 2, a[1], w); this.vert(b, n, w / 2, b[1], w); this.vert(c, n, t / 2, c[1], w); this.vert(d, n, -t / 2, d[1], w); this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** A ring of points at height y0 joined to one at y1, with a lid. */
  loft(low, y0, top, y1, lid = true) {
    const n = low.length, cx = low.reduce((s, p) => s + p[0], 0) / n, cz = low.reduce((s, p) => s + p[1], 0) / n;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = low[i], b = low[j], c = top[j], d = top[i]; this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], [(a[0] + b[0]) / 2 - cx + (c[0] + d[0] - a[0] - b[0]) * 1e-3, 1e-6, (a[1] + b[1]) / 2 - cz]); }
    if (lid) { const kind = this.kind; if (kind === FACE.wall || kind >= FACE.glass && kind !== FACE.stone) this.kind = FACE.plain; for (let i = 1; i + 1 < n; i += 2) { const k = Math.min(n - 1, i + 2) % n, p = [top[0], top[i], top[i + 1], top[k]].map(q => [q[0], y1, q[1]]); this.quad(...p, [0, 1, 0]); } this.kind = kind; }
    return this;
  }
  /** Upright box, w along the angle a. */
  box(x, z, a, w, d, y0, y1, lid = true) { const r = rect(x, z, a, w, d); return this.loft(r, y0, r, y1, lid); }
  /** Round, or with n sides: radius r0 at y0, r1 at y1. */
  round(x, z, r0, y0, r1, y1, n = 16, turn = 0, lid = true) { const c = r => Array.from({ length: n }, (_, i) => { const a = turn + i / n * 2 * Math.PI; return [x + r * Math.cos(a), z + r * Math.sin(a)]; }); return this.loft(c(r0), y0, c(r1), y1, lid && r1 > 1e-5); }
  /** Pitched roof on a w by d plan, ridge along w. hip: how far the ridge ends are drawn in, 0 for upright gables. */
  roof(x, z, a, w, d, y, h, hip = 0) {
    const p = rect(x, z, a, w, d), c = Math.cos(a), s = Math.sin(a), l = w / 2 - hip, e = [x - c * l, y + h, z - s * l], f = [x + c * l, y + h, z + s * l], q = p.map(v => [v[0], y, v[1]]);
    this.quad(q[0], q[1], f, e, [s, 1, -c]); this.quad(q[2], q[3], e, f, [-s, 1, c]); this.quad(q[1], q[2], f, f, [c, hip ? 1 : 0, s]); this.quad(q[3], q[0], e, e, [-c, hip ? 1 : 0, -s]); return this;
  }
  /** A straight beam or cable between two points. */
  beam(p, q, t, high = t) {
    const x = q[0] - p[0], z = q[2] - p[2], l = Math.hypot(x, z), u = l > 1e-7 ? [-z / l * t / 2, x / l * t / 2] : [t / 2, 0], side = k => [[p[0] + u[0] * k, p[1], p[2] + u[1] * k], [q[0] + u[0] * k, q[1], q[2] + u[1] * k]], up = (v, k) => l > 1e-7 ? [v[0], v[1] + k * high / 2, v[2]] : [v[0], v[1], v[2] + k * t / 2];
    const [a, b] = side(-1), [c, d] = side(1), n = [u[0], 0, u[1]]; this.quad(up(a, -1), up(b, -1), up(b, 1), up(a, 1), n.map(v => -v)); this.quad(up(c, -1), up(d, -1), up(d, 1), up(c, 1), n); const o = l > 1e-7 ? [0, 1, 0] : [0, 0, 1]; this.quad(up(a, 1), up(b, 1), up(d, 1), up(c, 1), o); this.quad(up(a, -1), up(b, -1), up(d, -1), up(c, -1), o.map(v => -v)); return this;
  }
  pack() { const o = { n: this.n, index: Uint32Array.from(this.ix) }; for (const k in FIELDS) o[k] = Float32Array.from(this[k]); return o; }
}
/** Corners of a w by d rectangle, w along the angle a. */
export const rect = (x, z, a, w, d) => { const c = Math.cos(a) / 2, s = Math.sin(a) / 2; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + u * w * c - v * d * s, z + u * w * s + v * d * c]); };
/** Two meshes in one. */
export function both(a, b) {
  const o = { n: a.n + b.n, index: new Uint32Array(a.index.length + b.index.length) }; o.index.set(a.index); b.index.forEach((v, i) => { o.index[a.index.length + i] = v + a.n; });
  for (const k in FIELDS) { o[k] = new Float32Array(a[k].length + b[k].length); o[k].set(a[k]); o[k].set(b[k], a[k].length); } o.decks = [...a.decks, ...b.decks]; return o;
}
/** The same decks measured from another point (x, z). */
export const shifted = (decks, x, z) => decks.map(d => { const rows = d.rows.slice(); for (let i = 0; i < rows.length; i += ROW) { rows[i] -= x; rows[i + 1] -= z; } return { ...d, rows }; });

// ---- Bridges ----
/** Numbers per cross-section of a deck: x, z, km along it, height of the ground, height above that, direction to the right (longer where the line bends), 1 over water. */
export const ROW = 8;
const WIDE = { motorway: 0.0115, trunk: 0.011, primary: 0.0105, rail: 0.0056 }, DECK = 0.0016;
/** The map cuts a bridge into pieces wherever a tag changes. Put them back together. */
function chains(bridges) {
  const left = bridges.filter(b => b.line.length > 1).map(b => ({ rail: b.kind === 'rail', kind: STREET[b.kind] ?? 5, wide: b.wide ?? WIDE[b.kind] ?? 0.0085, p: b.line.map(q => [q[0], q[1]]) })), out = [], aim = (a, b) => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  while (left.length) {
    const c = left.pop();
    for (let more = true; more;) {
      more = false; const e = c.p[c.p.length - 1], s = c.p[0], de = aim(c.p[c.p.length - 2], e), ds = aim(c.p[1], s);
      for (let i = 0; i < left.length; i++) {
        const o = left[i]; if (o.rail !== c.rail) continue; const n = o.p.length, a = o.p[0], b = o.p[n - 1], near = (p, q) => Math.abs(p[0] - q[0]) < 0.004 && Math.abs(p[1] - q[1]) < 0.004, on = (d, p, q) => { const v = aim(p, q); return d[0] * v[0] + d[1] * v[1] > 0.7; };
        if (near(e, a) && on(de, a, o.p[1])) c.p.push(...o.p.slice(1)); else if (near(e, b) && on(de, b, o.p[n - 2])) c.p.push(...o.p.reverse().slice(1));
        else if (near(s, b) && on(ds, b, o.p[n - 2])) c.p.unshift(...o.p.slice(0, -1)); else if (near(s, a) && on(ds, a, o.p[1])) c.p.unshift(...o.p.reverse().slice(0, -1)); else continue;
        c.wide = Math.max(c.wide, o.wide); c.kind = Math.min(c.kind, o.kind); left.splice(i, 1); more = true; break;
      }
    }
    const p = c.p.filter((q, i) => !i || Math.hypot(q[0] - c.p[i - 1][0], q[1] - c.p[i - 1][1]) > 5e-4); if (p.length < 2) continue;
    c.s = [0]; for (let i = 1; i < p.length; i++) c.s.push(c.s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); c.p = p; c.len = c.s[p.length - 1]; if (c.len > 0.03) out.push(c);
  }
  return out.sort((a, b) => b.len - a.len);
}
/** Point and heading at distance s along a chain. */
function walk(c, s) { let i = 1; while (i < c.p.length - 1 && c.s[i] < s) i++; const a = c.p[i - 1], b = c.p[i], l = c.s[i] - c.s[i - 1], t = (s - c.s[i - 1]) / l; return [mix(a[0], b[0], t), mix(a[1], b[1], t), (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
/** Nearest place on a chain: how far along, and how far to its side (signed). `past`: how far beyond its ends. */
function beside(c, x, z) {
  let best = null, d0 = 1e9;
  for (let i = 1; i < c.p.length; i++) { const a = c.p[i - 1], b = c.p[i], l = c.s[i] - c.s[i - 1], u = (b[0] - a[0]) / l, v = (b[1] - a[1]) / l, k = (x - a[0]) * u + (z - a[1]) * v, t = clamp(k, 0, l), d = Math.hypot(x - a[0] - u * t, z - a[1] - v * t); if (d < d0) { d0 = d; best = { s: c.s[i - 1] + t, off: (z - a[1]) * u - (x - a[0]) * v, d, u, v, past: Math.abs(k - t) }; } }
  return best;
}
/** Carriageways, tracks and paths side by side are one bridge: the longest leads, the others follow its heights. */
function groups(list) {
  const lead = [];
  for (const c of list) {
    const at = [0.2, 0.5, 0.8].map(t => walk(c, t * c.len)), L = lead.find(l => { if (Math.abs(l.p[0][0] - c.p[0][0]) > l.len + 0.1 || Math.abs(l.p[0][1] - c.p[0][1]) > l.len + 0.1) return false; return at.every(q => { const b = beside(l, q[0], q[1]); return b.d < 0.034 && b.past < 0.01 && Math.abs(b.u * q[2] + b.v * q[3]) > 0.95; }); });
    if (L) { c.lead = L; L.all.push(c); } else { c.all = [c]; lead.push(c); }
  }
  return lead;
}
/** Those bridges that are not among `old` yet. Bundled cities know their bridges farther out than their buildings, so the map can bring one twice. */
export function unknown(bridges, old) {
  const has = ([x, z]) => old.some(({ line: l }) => { for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], u = l[i][0] - a, v = l[i][1] - b, t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v || 1)); if (Math.hypot(x - a - u * t, z - b - v * t) < 0.0025) return true; } return false; });
  return bridges.filter(({ line: l }) => { const i = (l.length >> 1) || 1; return l.length < 2 || !has([(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2]); });
}
function bridgesInto(m, list, ground, marks, decks) {
  const land = (x, z) => Math.max(0, ground(x, z)), lead = groups(chains(list));
  for (const L of lead) {
    const [a, b] = [L.p[0], L.p[L.p.length - 1]], ya = land(...a), yb = land(...b), bank = Math.min(ya, yb), N = Math.max(4, Math.round(L.len / 0.02)); let from = -1, run = [0, 0], raw = 1e9;
    L.mark = marks.find(q => q.bridge && beside(L, q.x, q.z).d < 0.05); const [up, bow] = L.mark?.arch ?? [];
    for (let i = 0; i <= N; i++) { const s = i / N * L.len, [x, z] = walk(L, s), g = ground(x, z), wet = g < 0.0005 || g < bank - 0.003; raw = Math.min(raw, g); if (wet && from < 0) from = s; if ((!wet || i === N) && from >= 0) { if (s - from > run[1] - run[0]) run = [from, s]; from = -1; } }
    const wide = run[1] - run[0]; L.river = wide > 0.06; L.run = run; L.hung = L.mark?.towers ? L.mark.towers.map(p => beside(L, ...p).s).sort((p, q) => p - q) : wide > 0.42 && !L.mark && L.all.some(c => !c.rail) ? [run[0] + wide * 0.08, run[1] - wide * 0.08] : null;
    const flat = L.mark?.level, rise = flat ? 0 : up ?? Math.min(L.len * (L.len < 0.15 ? 0.025 : 0.035), L.hung ? 0.036 : L.river ? 0.013 : 0.0075), pow = bow ?? clamp(L.len * 5, 2, 4);
    L.y = s => { const t = clamp(s / L.len); return mix(ya, yb, t) + (flat ? 0.0003 : 0.0007) + rise * (1 - Math.abs(2 * t - 1) ** pow); };
  }
  const deck = (x, z, reach = 0.05) => { let y = null, d = reach; for (const L of lead) { const b = beside(L, x, z); if (b.d < d) { d = b.d; y = L.y(b.s); } } return y; };
  for (const L of lead) {
    const luck = L.luck = hash(...L.p[0]); let left = 0, right = 0;
    for (const c of L.all) {
      const mid = walk(c, c.len / 2); let gl = 1, gr = 1; for (const o of L.all) if (o !== c) { const b = beside(o, mid[0], mid[1]); if (b.past > 0.01) continue; const k = b.off * (b.u * mid[2] + b.v * mid[3] > 0 ? -1 : 1); if (k > 0.0015) gr = Math.min(gr, k); else if (k < -0.0015) gl = Math.min(gl, -k); else if (o.len > c.len || (o.len === c.len && L.all.indexOf(o) < L.all.indexOf(c))) gl = gr = 0; }
      if (!gl) continue;      // two tracks drawn on top of each other
      const half = c.wide / 2, hl = Math.min(half, gl / 2), hr = Math.min(half, gr / 2), level = L.mark?.level, rails = [!level && gl > c.wide * 1.02, !level && gr > c.wide * 1.02], high = s => { const [x, z] = walk(c, s), y = c === L ? L.y(s) : L.y(beside(L, x, z).s); return Math.max(y, land(x, z) + (level ? 0.0003 : 0.0007)); };
      if (c === L) { left = Math.max(left, hl); right = Math.max(right, hr); } else { const b = beside(L, mid[0], mid[1]); left = Math.max(left, half - b.off); right = Math.max(right, half + b.off); }
      // The deck: one strip of road with a kerb wall on each open side, cut across wherever the line bends or the arch needs it
      const cuts = new Set(c.s), n = Math.max(2, Math.ceil(c.len / (c.len < 0.12 ? 0.03 : 0.04))); for (let i = 0; i <= n; i++) if (!c.s.some(q => Math.abs(q - i / n * c.len) < 0.006)) cuts.add(i / n * c.len);
      const rows = [...cuts].sort((p, q) => p - q).map(s => { const p = walk(c, Math.max(0, s - 0.002)), q = walk(c, Math.min(c.len, s + 0.002)), o = walk(c, s); let u = p[2] + q[2], v = p[3] + q[3]; const l = Math.hypot(u, v) || 1; u /= l; v /= l; return { s, x: o[0], z: o[1], u, v, y: high(s), g: land(o[0], o[1]), k: 1 / Math.max(0.7, u * p[2] + v * p[3]) }; });
      const wall = 0.0009, strips = [[[-hl, 0], [hr, 0], [0, 1], c.rail ? FACE.rail : FACE.road], [[-hl, -DECK], [hr, -DECK], [0, -1], FACE.side]];
      for (const [k, h] of [[-1, hl], [1, hr]]) { const open = rails[k < 0 ? 0 : 1]; if (!open) continue; const t = 0.00035; strips.push([[k * h, -DECK], [k * h, wall], [k, 0], FACE.side], [[k * h, wall], [k * (h - t), wall], [0, 1], FACE.side], [[k * (h - t), wall], [k * (h - t), 0], [-k, 0], FACE.side]); }
      for (const [p, q, o, kind] of strips) {
        m.paint(0.37, 0.36, 0.34, kind); let was = -1; const w = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (const r of rows) { m.at(r.x, r.z, r.g, 0.02, luck); const nx = -r.v, nz = r.u, put = e => m.vert([r.x + nx * e[0] * r.k, r.y - r.g + e[1], r.z + nz * e[0] * r.k], [nx * o[0], o[1], nz * o[0]], e[0] - (hr - hl) / 2, r.s, w), i = put(p); put(q); if (was >= 0) m.ix.push(was, was + 1, i + 1, was, i + 1, i); was = i; }
      }
      if (!c.rail) {      // for the traffic. Of two carriageways side by side the right one leads forwards, the left one back; traffic.js turns that round where they drive on the left
        let way = 0; for (const o of L.all) if (o !== c && !o.rail && o.len > c.len * 0.5 && o.wide > c.wide * 0.7) { const b = beside(o, mid[0], mid[1]), k = b.off * (b.u * mid[2] + b.v * mid[3] > 0 ? -1 : 1); if (b.past < 0.01 && Math.abs(k) > 0.0015) way -= Math.sign(k); }
        decks.push({ kind: c.kind, way: Math.sign(way), left: hl, right: hr, luck, rows: Float32Array.from(rows.flatMap(r => { const s = c === L ? r.s : beside(L, r.x, r.z).s; return [r.x, r.z, r.s, r.g, r.y - r.g, -r.v * r.k, r.u * r.k, L.river && s > L.run[0] && s < L.run[1] ? 1 : 0]; })) });
      }
      const gap = L.river ? 0.055 : 0.034, piers = Math.round(c.len / gap); m.paint(0.33, 0.325, 0.31, FACE.pier);
      for (let i = 1; i < piers; i++) {
        const s = i / piers * c.len, [x, z, u, v] = walk(c, s), g = land(x, z), y = high(s) - g; if (y < 0.0032) continue; const ls = c === L ? s : beside(L, x, z).s; if (L.hung && ls > L.hung[0] - 0.02 && ls < L.hung[1] + 0.02) continue; if (L.mark?.free && Math.hypot(x - L.mark.free[0], z - L.mark.free[1]) < L.mark.free[2]) continue;
        const o = (hr - hl) / 2; m.at(x - v * o, z + u * o, g, 0.02, luck).box(x - v * o, z + u * o, Math.atan2(v, u), 0.0016, (hl + hr) * 0.72, -0.004, y - DECK, false);
      }
    }
    if (L.hung) hang(m, L, left + 0.0012, right + 0.0012, land, luck);
  }
  /** The deck of a landmark's own bridge under (x, z): its height, luck and whether there is water below. Null beside it and beyond its ends. */
  deck.of = (mark, x, z) => { const L = lead.find(l => l.mark === mark), b = L && beside(L, x, z); return b && b.d < 0.006 && b.past < 1e-4 ? { y: L.y(b.s), luck: L.luck, wet: L.river && b.s > L.run[0] && b.s < L.run[1] } : null; };
  return deck;
}
/** Tram tracks in the form `Trams` in traffic.js drives on: rows as in `wayOver`, close enough together to follow the arch of the bridge. */
function rails(mark, { line, stops }, land, deck) {
  const rows = []; let s = 0, luck = 0;
  line.forEach(([x, z], i) => {
    const [a, b] = i ? line[i - 1] : [x, z], l = Math.hypot(x - a, z - b), n = Math.max(1, Math.ceil(l / 0.012));
    for (let k = i ? 1 : n; k <= n; k++) { const t = k / n, px = mix(a, x, t), pz = mix(b, z, t), g = land(px, pz), d = deck.of(mark, px, pz); if (d) luck = d.luck; rows.push(px, pz, s + l * t, g, d ? Math.max(d.y, g + 0.0007) - g : 0, 0, 0, d ? 1 + d.wet : 0); }
    s += l;
  });
  // Where the wires hang from the bridge itself: beside each of its cross beams, km along the track
  const [a, b, n] = mark.beams ?? [], hung = Array.from({ length: n ? n + 1 : 0 }, (_, i) => { const x = mix(a[0], b[0], i / n), z = mix(a[1], b[1], i / n); let best = 0.01, at = null; for (let k = 0; k < rows.length; k += ROW) { const d = k ? [rows[k] - rows[k - ROW], rows[k + 1] - rows[k - ROW + 1]] : [0, 0], m = d[0] ** 2 + d[1] ** 2, f = m ? clamp(((x - rows[k - ROW]) * d[0] + (z - rows[k - ROW + 1]) * d[1]) / m) : 0, o = k ? k - ROW : 0, e = Math.hypot(rows[o] + d[0] * f - x, rows[o + 1] + d[1] * f - z); if (e < best) { best = e; at = rows[o + 2] + Math.sqrt(m) * f; } } return at; }).filter(s => s !== null).sort((p, q) => p - q);
  return { tram: true, stops, hung, luck, len: s, rows: Float32Array.from(rows) };
}
/** Two gate towers with main cables and hangers, where the water is too wide for piers. */
function hang(m, L, left, right, land, luck) {
  const [s0, s1] = L.hung, main = s1 - s0, up = clamp(main / 9, 0.03, 0.09), side = main * 0.42, tint = luck < 0.5 ? [0.3, 0.33, 0.35] : [0.36, 0.32, 0.27], edge = (s, k) => { const [x, z, u, v] = walk(L, clamp(s, 0, L.len)), o = k < 0 ? -left : right; return [x - v * o, z + u * o]; };
  for (const s of [s0, s1]) {
    const [x, z, u, v] = walk(L, s), g = land(x, z), y = L.y(s) - g, a = Math.atan2(v, u), o = (right - left) / 2; m.at(x, z, g, y + up, luck).paint(...tint);
    for (const k of [-1, 1]) { const p = edge(s, k); m.loft(rect(p[0], p[1], a, 0.0075, 0.0045), -0.004, rect(p[0], p[1], a, 0.0055, 0.0035), y + up); }
    for (const h of [y - 0.004, y + up * 0.55, y + up * 0.96]) m.box(x - v * o, z + u * o, a, 0.004, left + right, h, h + 0.0035);
  }
  const sag = s => { if (s < s0) return Math.max(0, 1 - (s0 - s) / side) ** 1.6 * up + 0.0008; if (s > s1) return Math.max(0, 1 - (s - s1) / side) ** 1.6 * up + 0.0008; const t = (s - s0) / main * 2 - 1; return 0.003 + (up - 0.003) * t * t; };
  m.paint(0.2, 0.21, 0.22);
  for (const k of [-1, 1]) { let was = null; const n = Math.round((main + 2 * side) / 0.016); for (let i = 0; i <= n; i++) { const s = s0 - side + (main + 2 * side) * i / n; if (s < 0 || s > L.len) { was = null; continue; } const [x, z] = edge(s, k), g = land(...walk(L, s)), y = L.y(s) - g, p = [x, y + sag(s), z]; m.at(x, z, g, 0.03, luck); if (was) { const dy = was.g - g; m.beam([was.p[0], was.p[1] + dy, was.p[2]], p, 0.0007); } if (sag(s) > 0.004) m.beam([x, y, z], p, 0.0003); was = { p, g }; } }
}

/**
 * Everything of a city that needs a shape of its own, as a mesh, or null if there is nothing.
 * `decks` are the roads across the bridges, for the traffic, and the tracks of trams (`tram`). lat, lon: where the coordinates are measured from. bare: bridges only, because the landmarks are there already.
 */
export function structures(bridges, ground, { lat, lon, bare = false }) {
  const m = new Builder(), decks = [], marks = bare ? [] : landmarks(lat, lon), lines = [...bridges, ...marks.flatMap(q => q.lines ?? [])], deck = lines.length ? bridgesInto(m, lines, ground, marks, decks) : () => null;
  for (const q of marks) if (!q.bridge || deck(q.x, q.z) !== null) { const land = (x, z) => Math.max(0, ground(x, z)); q.build(m, { ground: land, deck }); for (const t of q.trams ?? []) decks.push(rails(q, t, land, deck)); }
  return m.n ? { ...m.pack(), decks } : null;
}
