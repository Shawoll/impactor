// Cars that follow the real streets. Positions are walked on the CPU, which is cheap for a few thousand of them.
import { UNIT } from './mvt.js';
import { mulberry } from './decode.js';
import { ROW } from './structures.js';

const SPEED = [0, 0.026, 0.022, 0.015, 0.013, 0.012, 0.008], SHARE = [0, 5, 4, 3, 2.4, 1.6, 0.35];   // km/s and relative busyness, by street kind
const GAP = [0, 0.042, 0.042, 0.04, 0.05, 0.07, 0.25], LANE = 0.0034, AWAY = 1e4;   // km between cars in one lane of a bridge; width of a lane there; where cars without a road wait, out of sight

/** Split street lines into drivable paths, in km. (cx, cz) is where the lines are measured from. `short`: pieces too short to drive on, but good for joining. */
export function roadsFrom(streets, cx, cz) {
  const out = []; out.short = []; let sum = 0;
  for (let i = 0; i < streets.length;) {
    const kind = streets[i++], n = streets[i++], at = i; i += n * 2; if (kind > 6) continue;
    const pts = new Float32Array(n * 3); let len = 0;
    for (let j = 0; j < n; j++) {
      const x = cx + streets[at + j * 2] * UNIT, z = cz + streets[at + j * 2 + 1] * UNIT;
      if (j) len += Math.hypot(x - pts[j * 3 - 3], z - pts[j * 3 - 2]); pts.set([x, z, len], j * 3);
    }
    if (len > 0.06) { sum += len * SHARE[kind]; out.push({ pts, n, len, kind, sum }); } else if (len > 0) out.short.push({ pts, n, len, kind });
  }
  twins(out, cx, cz); return out;
}
/**
 * Big streets are on the map as two lines, one for each way, drawn in the direction people drive. Two such lines side by side give both away:
 * `twin` is the side a street has its partner on, 1 right, -1 left, 0 none. `hand` is the side people here keep to, 1 right, -1 left, 0 if there is too little to tell. Next to a border the streets near the middle (cx, cz) count most.
 */
function twins(roads, cx, cz) {
  const C = 0.04, cells = new Map(), id = (i, j) => i * 100003 + j, big = roads.filter(r => r.kind < 5); let km = 0, sum = 0, all = 0;
  const walk = (r, gap, f) => { const p = r.pts; for (let i = 3, s = gap / 2; i < r.n * 3; i += 3) { const l = p[i + 2] - p[i - 1]; if (!l) continue; const u = (p[i] - p[i - 3]) / l, v = (p[i + 1] - p[i - 2]) / l; for (; s < p[i + 2]; s += gap) f(p[i - 3] + u * (s - p[i - 1]), p[i - 2] + v * (s - p[i - 1]), u, v); } };
  for (const r of big) walk(r, 0.02, (x, z, u, v) => { const k = id(Math.floor(x / C), Math.floor(z / C)), q = [x, z, u, v, r]; cells.has(k) ? cells.get(k).push(q) : cells.set(k, [q]); });
  for (const r of roads) r.twin = 0;
  for (const r of big) {
    let n = 0, side = 0;
    walk(r, Math.max(0.02, r.len / 6), (x, z, u, v) => {
      n++; let near = 0.035, k = 0; const I = Math.floor(x / C), J = Math.floor(z / C);
      for (let i = I - 1; i < I + 2; i++) for (let j = J - 1; j < J + 2; j++) for (const q of cells.get(id(i, j)) ?? []) { if (q[4] === r || q[4].kind !== r.kind || q[2] * u + q[3] * v > -0.95) continue; const a = q[0] - x, b = q[1] - z, off = b * u - a * v; if (Math.abs(a * u + b * v) < 0.011 && Math.abs(off) > 0.005 && Math.abs(off) < near) { near = Math.abs(off); k = Math.sign(off); } }
      side += k;
    });
    if (Math.abs(side) > n * 0.45) { const w = r.len / (0.3 + (r.pts[0] - cx) ** 2 + (r.pts[1] - cz) ** 2); r.twin = Math.sign(side); km += r.len; all += w; sum -= r.twin * w; }
  }
  roads.hand = km > 1 && Math.abs(sum) > all * 0.6 ? Math.sign(sum) : 0;
}

/** Coarse squares of `size` km around some points: a quick way to rule out what is nowhere near them. */
function around(points, size) {
  const id = (x, z) => Math.round(x / size) * 100003 + Math.round(z / size), set = new Set(); for (const [x, z] of points) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) set.add(id(x + a * size, z + b * size));
  return (x, z) => set.has(id(x, z));
}
/** Is a point within 30 m or so of a tram track? */
export const beside = tracks => around(tracks.flatMap(({ rows: q }) => Array.from({ length: q.length / ROW }, (_, i) => [q[i * ROW], q[i * ROW + 1]])), 0.03);
/** Finds streets by where they begin or end, but only within reach of a deck. */
function endsOf(roads, decks) {
  const C = 0.02, cells = new Map(), id = (x, z) => Math.round(x / C) * 100003 + Math.round(z / C), close = around(decks.flatMap(({ rows: q }) => [0, q.length - ROW].map(i => [q[i], q[i + 1]])), 0.2);
  for (const list of [roads, roads.short]) for (const r of list) for (let e = 0; e < 2; e++) { const back = e > 0, i = back ? r.n * 3 - 3 : 0; if (!close(r.pts[i], r.pts[i + 1])) continue; const k = id(r.pts[i], r.pts[i + 1]), q = { r, back, x: r.pts[i], z: r.pts[i + 1] }; cells.has(k) ? cells.get(k).push(q) : cells.set(k, [q]); }
  return (x, z) => { const out = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) out.push(...cells.get(id(x + i * C, z + j * C)) ?? []); return out; };
}
/** The way over a bridge, with some 150 m of street at either end so that cars drive on and off. Rows as in `decks`, the last number: 1 on the deck, 2 over water, 0 on the street. */
function wayOver(d, near) {
  const n = d.rows.length / ROW, at = i => d.rows.subarray(i * ROW, i * ROW + ROW), rows = Array.from({ length: n }, (_, i) => { const r = [...at(i)]; r[7] += 1; return r; });
  const beyond = (e, f) => {      // on from row e, away from row f
    const out = []; let x = e[0], z = e[1], u = x - f[0], v = z - f[1], len = 0; const used = new Set(), l = Math.hypot(u, v) || 1; u /= l; v /= l;
    while (len < 0.15) {
      let best = null, score = 0.6;
      for (const q of near(x, z)) { if (used.has(q.r)) continue; const { pts, n } = q.r, i = q.back ? n * 3 - 6 : 3, a = pts[i] - q.x, b = pts[i + 1] - q.z, g = Math.hypot(a, b), off = Math.hypot(q.x - x, q.z - z), s = g > 0 ? (a * u + b * v) / g - off * 40 - Math.abs(q.r.kind - d.kind) * 0.03 : 0; if (off < 0.012 && s > score) { score = s; best = q; } }
      if (!best) break; used.add(best.r); const { pts, n } = best.r;
      for (let k = 1; k < n && len < 0.15; k++) {
        const i = (best.back ? n - 1 - k : k) * 3, X = pts[i], Z = pts[i + 1], g = Math.hypot(X - x, Z - z); if (g < 1e-4) continue; u = (X - x) / g; v = (Z - z) / g;
        if (!out.length && g > 0.016) out.push([x + u * 0.012, z + v * 0.012]); out.push([X, Z]); x = X; z = Z; len += g;
      }
    }
    return out.map(p => [p[0], p[1], 0, e[3], e[4], 0, 0, 0]);
  };
  const head = beyond(rows[0], rows[1]).reverse(), all = [...head, ...rows, ...beyond(rows[n - 1], rows[n - 2])]; let s = 0;
  all.forEach((r, i) => {
    if (i) s += Math.hypot(r[0] - all[i - 1][0], r[1] - all[i - 1][1]); r[2] = s; if (r[7]) return;
    const a = all[Math.max(0, i - 1)], b = all[Math.min(all.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; r[5] = -(b[1] - a[1]) / l; r[6] = (b[0] - a[0]) / l;
  });
  return { d, n: all.length, len: s, rows: Float32Array.from(all.flat()) };
}
function boxOf(q) { const b = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < q.length; i += ROW) { b[0] = Math.min(b[0], q[i] - 0.005); b[1] = Math.max(b[1], q[i] + 0.005); b[2] = Math.min(b[2], q[i + 1] - 0.005); b[3] = Math.max(b[3], q[i + 1] + 0.005); } return b; }
/**
 * Where streets cross tram tracks. A gate is a stretch of a path (a street or the way over a bridge) from a to b km that cars keep clear while a tram is near; marks: which track, and how far along it.
 * paths: { path, pts, w, len }, w numbers to a point, of which the first three are x, z and km. The fifth, if there is one, is the height above ground: a street under a bridge crosses nothing.
 */
function gatesOf(paths, tracks) {
  const C = 0.05, cells = new Map(), id = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C), out = [];
  for (const t of tracks) for (let q = t.rows, j = ROW; j < q.length; j += ROW) { const k = id(q[j], q[j + 1]), v = [t, j]; cells.has(k) ? cells.get(k).push(v) : cells.set(k, [v]); }
  for (const { path, pts, w, len, along: beside } of paths) {
    const found = [];
    for (let i = w; i < pts.length; i += w) {
      const x = pts[i - w], z = pts[i - w + 1], u = pts[i] - x, v = pts[i + 1] - z, l = Math.hypot(u, v); if (!l) continue; const seen = new Set();
      for (let s = 0, n = Math.ceil(l / 0.04); s <= n; s++) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const hit of cells.get(id(x + u * s / n + a * C, z + v * s / n + b * C)) ?? []) {
        if (seen.has(hit)) continue; seen.add(hit); const [t, j] = hit, q = t.rows, X = q[j - ROW], Z = q[j - ROW + 1], U = q[j] - X, V = q[j + 1] - Z, m = Math.hypot(U, V), D = u * V - v * U, sin = Math.abs(D) / (l * m || 1); if (sin < (beside ? 0.35 : 0.15)) continue;
        const f = ((X - x) * V - (Z - z) * U) / D, g = ((X - x) * v - (Z - z) * u) / D, more = 0.006 / l; if (f < (i === w ? -more : 0) || f >= (i + w >= pts.length ? 1 + more : 1) || g < 0 || g >= 1) continue;      // a street may end just before the track
        const high = q[j - ROW + 4] + (q[j + 4] - q[j - ROW + 4]) * g - (w > 4 ? pts[i - w + 4] + (pts[i + 4] - pts[i - w + 4]) * f : 0); if (Math.abs(high) > 0.003) continue;
        const at = pts[i - w + 2] + l * f, half = Math.min(0.018, (0.0026 + 0.002 * Math.sqrt(1 - Math.min(1, sin * sin))) / sin + 0.0028); found.push({ a: at - half, b: at + half, track: t, s: q[j - ROW + 2] + m * g });
      }
    }
    // Two tracks side by side are one crossing: nobody waits between them
    found.sort((p, q) => p.a - q.a); let last = null; for (const h of found) { if (last && h.a < last.b + 0.007) last.b = Math.max(last.b, h.b); else out.push(last = { path, len, a: h.a, b: h.b, marks: [], cars: null }); last.marks.push({ track: h.track, s: h.s }); }
  }
  return out;
}
/** How far from its middle a street's lanes lie, km. */
export const laneOf = r => r.kind < 5 ? 0.0032 : 0.0018;
const FINE = 0.004;
/**
 * Lanes of a street with tram tracks along it: [left, right], each its distance from the middle of the street every FINE km or so, or null where a track leaves no room for one. Undefined if no track is near.
 * The map draws such a street anywhere: between the tracks, on one of them, or beside both. Gates look after tracks that cross.
 */
function lanesBy(r, tracks, gates, by) {
  let close = false; for (let k = 3, p = r.pts; k < r.n * 3 && !close; k += 3) for (let j = 0, m = Math.ceil((p[k + 2] - p[k - 1]) / 0.03); j <= m && !close; j++) close = by(p[k - 3] + (p[k] - p[k - 3]) * j / (m || 1), p[k - 2] + (p[k + 1] - p[k - 2]) * j / (m || 1)); if (!close) return;
  const p = r.pts, n = Math.max(2, Math.ceil(r.len / FINE) + 1), shut = gates.filter(g => g.path === r), ROOM = 0.00235, MOST = 0.0046; let any = false, i = 1;
  const taken = Array.from({ length: n }, (_, k) => {
    const s = k / (n - 1) * r.len, near = []; while (i < r.n - 1 && p[i * 3 + 2] < s) i++; const a = i * 3 - 3, l = p[a + 5] - p[a + 2] || 1e-6, u = (p[a + 3] - p[a]) / l, v = (p[a + 4] - p[a + 1]) / l, x = p[a] + u * (s - p[a + 2]), z = p[a + 1] + v * (s - p[a + 2]);
    if (!by(x, z) || shut.some(g => s > g.a - 0.002 && s < g.b + 0.002)) return near;
    for (const { rows: q } of tracks) for (let j = ROW; j < q.length; j += ROW) {
      const X = q[j - ROW] - x, Z = q[j - ROW + 1] - z; if (X * X + Z * Z > 0.0009) continue; const U = q[j] - q[j - ROW], V = q[j + 1] - q[j - ROW + 1], m = Math.hypot(U, V); if (!m || Math.abs(U * v - V * u) > m * 0.5 || Math.abs(q[j + 4]) > 0.003) continue;
      for (let f = 0, w = Math.ceil(m / 0.002); f <= w; f++) { const A = X + U * f / w, B = Z + V * f / w, off = B * u - A * v; if (Math.abs(A * u + B * v) < 0.0055 && Math.abs(off) < 0.012) near.push(off); }
    }
    any ||= near.length > 0; return near;
  });
  if (!any) return; const usual = laneOf(r);
  return [-1, 1].map(side => {
    const lane = new Float32Array(n); let was = null;
    for (let k = 0; k < n; k++) {
      const free = o => o > 0.001 && o < MOST && taken[k].every(t => Math.abs(o * side - t) > ROOM - 1e-6); let o = usual; if (!free(o)) { o = Infinity; for (const t of taken[k]) for (const e of [t * side - ROOM, t * side + ROOM]) if (free(e) && Math.abs(e - usual) < Math.abs(o - usual)) o = e; }
      if (o === Infinity || was !== null && Math.abs(o - was) > 0.0015) return null; lane[k] = was = o;
    }
    return lane;
  });
}
/** Does this street run along one of the decks? Small streets are on the map twice, as street and as bridge. */
function along(r, decks) {
  const p = r.pts, may = decks.filter(({ box }) => p[0] > box[0] - r.len && p[0] < box[1] + r.len && p[1] > box[2] - r.len && p[1] < box[3] + r.len); if (!may.length) return false;
  const probe = [0.3, 0.5, 0.7].map(t => { let i = 1; while (i < r.n - 1 && p[i * 3 + 2] < t * r.len) i++; const a = i * 3 - 3, f = (t * r.len - p[a + 2]) / (p[a + 5] - p[a + 2] || 1); return [p[a] + (p[a + 3] - p[a]) * f, p[a + 1] + (p[a + 4] - p[a + 1]) * f]; });
  return may.some(d => probe.every(([x, z]) => {
    if (x < d.box[0] || x > d.box[1] || z < d.box[2] || z > d.box[3]) return false; const q = d.rows;
    for (let i = ROW; i < q.length; i += ROW) { const a = q[i - ROW], b = q[i - ROW + 1], u = q[i] - a, v = q[i + 1] - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1))); if (Math.hypot(x - a - u * t, z - b - v * t) < 0.005) return true; } return false;
  }));
}

/**
 * All cars in one list: `over` places for those on bridges, then up to `n` the others that move, then up to `all` the parked ones.
 * pos: x, z, heading. deck: height of the ground, height above it, slope, and whether there is a deck: 0 no, up to 1 while driving onto it, 1 + its luck on it, negative over water.
 */
export class Traffic {
  constructor(count, over) { this.over = over; this.max = count += over; this.pos = new Float32Array(count * 4); this.deck = new Float32Array(count * 4); this.crossing = []; this.gates = []; this.n = this.all = 0; this.t = 0; this.pace = 1; this.hand = 1; this.trams = new Trams(); }
  /** left: do they drive on the left in this country? Counts only where the streets don't tell. */
  use(roads, decks = null, left = false) {
    const hand = roads?.hand || (left ? -1 : 1); if (this.roads === roads && this.decks === decks && this.hand === hand) return; this.hand = hand; const same = this.roads === roads; this.roads = roads; this.decks = decks; if (same && roads?.length) { this.cross(); this.park(); this.fresh = true; this.step(0); return; } this.cars = []; this.n = this.all = 0; if (!roads?.length) { this.trams.use(null); return; }
    const rnd = mulberry(23), total = roads[roads.length - 1].sum, km = roads.reduce((s, r) => s + r.len, 0); const n = Math.min((this.max - this.over) >> 1, Math.round(km * 14)); this.n = this.over + n; this.cross();
    for (let i = 0; i < n; i++) {
      const w = rnd() * total; let a = 0, b = roads.length - 1; while (a < b) { const m = (a + b) >> 1; roads[m].sum < w ? a = m + 1 : b = m; }
      const r = roads[a]; this.cars.push({ r, s: rnd() * r.len, v: SPEED[r.kind] * (0.7 + 0.6 * rnd()), back: rnd() < 0.5, i: 1 }); const c = this.cars[i]; c.turn = c.back; if (r.twin) c.row = c.back ? -1 : 1; this.settle(c);      // one way: everyone goes forwards, in two rows
    }
    this.park(); this.fresh = true; this.step(0);
  }
  /** Which way a car drives, and in which lane. Where a tram track takes one lane of a street, everyone uses the other: the street is one-way. */
  settle(c) {
    const l = c.r.lanes; c.side = c.row ?? (c.turn ? -this.hand : this.hand); if (l && !l[c.side > 0 ? 1 : 0]) c.side = -c.side; c.lane = l?.[c.side > 0 ? 1 : 0]; c.out = !!l && !c.lane; c.back = !c.row && c.side !== this.hand;
  }
  /** Cars on bridges keep to their lane and their distance, and those on streets clear of the trams. */
  cross() {
    this.meet(); const tracks = this.decks?.filter(d => d.tram), by = tracks?.length && beside(tracks); for (const r of this.roads ?? []) r.lanes = by ? lanesBy(r, tracks, this.gates, by) : undefined; for (const c of this.cars) this.settle(c);
  }
  meet() {
    this.crossing = []; const { roads, hand } = this, decks = this.decks?.filter(d => !d.tram), tracks = this.decks?.filter(d => d.tram); this.trams.use(tracks); for (const r of roads ?? []) r.under = r.rails = false; if (!roads?.length) return;
    if (tracks?.length) { const by = beside(tracks); for (const t of tracks) t.box = boxOf(t.rows); for (const r of roads) { let n = 0; for (let i = 0; i < r.n; i++) if (by(r.pts[i * 3], r.pts[i * 3 + 1])) n++; r.rails = n > 0 && along(r, tracks); } }
    this.gates = []; const cars = roads.map(r => ({ path: r, pts: r.pts, w: 3, len: r.len, along: r.rails }));
    if (!decks?.length) { if (tracks?.length) this.gates = gatesOf(cars, tracks); return; }
    const rnd = mulberry(47), near = endsOf(roads, decks), lanes = []; let want = 0;
    for (const d of decks) {
      const q = d.rows; d.box = boxOf(q);
      const mid = (q.length / ROW >> 1) * ROW, wide = d.left + d.right, many = wide < 0.0045 ? 1 : Math.max(2, Math.floor(wide / LANE)); if (Math.hypot(q[mid], q[mid + 1]) > 5) continue; const w = wayOver(d, near);
      for (let i = 0; i < many; i++) { const back = d.way ? d.way * hand < 0 : many > 1 && (hand > 0 ? i : many - 1 - i) < many >> 1, side = (d.right - d.left) / 2 + ((i + 0.5) / many - 0.5) * wide, n = w.len / GAP[d.kind]; want += n; lanes.push({ w, back, side, n, v: SPEED[d.kind] * (0.85 + 0.25 * rnd()) }); }
    }
    const few = Math.min(1, this.over / Math.max(1, want));
    for (const l of lanes) { const n = Math.floor(l.n * few + rnd()), from = rnd(); for (let i = 0; i < n && this.crossing.length < this.over; i++) this.crossing.push({ ...l, s: (i + from + (n > 1 ? 0.6 * rnd() : 0)) / n * l.w.len % l.w.len, i: 1 }); }
    const by = around(decks.flatMap(({ rows: q }) => Array.from({ length: q.length / ROW }, (_, i) => [q[i * ROW], q[i * ROW + 1]])), 0.05);
    for (const r of roads) if (r.kind === 6) { const m = (r.n >> 1) * 3; r.under = by(r.pts[m], r.pts[m + 1]) && along(r, decks); }
    if (tracks?.length) this.gates = gatesOf([...cars.filter(c => !c.path.under), ...[...new Set(lanes.map(l => l.w))].map(w => ({ path: w, pts: w.rows, w: ROW, len: w.len }))], tracks);
  }
  /** Parked along the quieter streets, nearest to the middle of town first. */
  park() {
    const { roads, pos: P } = this, rnd = mulberry(29), rails = []; let k = this.n;
    for (const { tram, rows: q } of this.decks ?? []) if (tram) for (let i = ROW; i < q.length; i += ROW) for (let j = 0; j < 4; j++) rails.push([q[i] + (q[i - ROW] - q[i]) * j / 4, q[i + 1] + (q[i - ROW + 1] - q[i + 1]) * j / 4]); const track = around(rails, 0.003);
    for (const r of roads.filter(r => r.kind > 1 && Math.hypot(r.pts[0], r.pts[1]) < 2.2).sort((a, b) => Math.hypot(a.pts[0], a.pts[1]) - Math.hypot(b.pts[0], b.pts[1]))) {
      for (let i = 1; i < r.n && k < this.max; i++) {
        const a = i * 3 - 3, p = r.pts, usual = laneOf(r), l = p[a + 5] - p[a + 2], dx = (p[a + 3] - p[a]) / l, dz = (p[a + 4] - p[a + 1]) / l, off = (r.kind < 5 ? 0.0066 : 0.0044) * (-r.twin || this.hand);
        for (let s = 0.012; s < l - 0.012 && k < this.max; s += 0.0062) { if (rnd() > 0.42) continue; const d = rnd() < 0.5 && !r.twin ? -1 : 1, x = p[a] + dx * s - dz * d * off, z = p[a + 1] + dz * s + dx * d * off; const lane = r.lanes?.[(d * off > 0) ? 1 : 0], tight = lane && lane[Math.round((p[a + 2] + s) / r.len * (lane.length - 1))] > usual + 0.0004; P.set([r.under || tight || track(x, z) ? AWAY : x, z, dx * d, dz * d], k++ * 4); }
      }
    }
    this.all = k;
  }
  /** Cars wait for trams: `room` is how far a car may still go in this step. Those waiting in one lane line up behind each other. */
  wait() {
    for (const g of this.gates) {
      if (!g.cars) { g.cars = [...this.cars, ...this.crossing].filter(c => (c.w ?? c.r) === g.path); g.lanes = new Map(); for (const c of g.cars) { const k = c.side; g.lanes.has(k) ? g.lanes.get(k).push(c) : g.lanes.set(k, [c]); } }
      for (const c of g.cars) c.room = Infinity;
    }
    for (const g of this.gates) if (g.marks.some(m => this.trams.near(m.track, m.s))) for (const lane of g.lanes.values()) {
      const line = lane.map(c => { const to = (c.back ? g.len - g.b : g.a) - c.s; return [((to % g.len) + g.len) % g.len, c]; }).filter(q => q[0] < Math.min(0.07, g.len - g.b + g.a)).sort((p, q) => p[0] - q[0]); line.forEach(([to, c], i) => { c.room = Math.min(c.room, Math.max(0, to - i * 0.0072)); });
    }
  }
  /** Move on by dt seconds. `go` is false once something has fallen from the sky. */
  step(dt, go = true) {
    this.pace = Math.max(0, Math.min(1, this.pace + (go ? dt : -dt * 1.5))); const P = this.pos, D = this.deck; this.trams.step(dt * this.pace); this.wait();
    for (let k = 0; k < this.over; k++) {
      const c = this.crossing[k]; if (!c) { P[k * 4] = AWAY; continue; }
      const { rows: q, n, len, d } = c.w; c.s = (c.s + Math.min(c.v * dt * this.pace, c.room ?? Infinity)) % len; const s = c.back ? len - c.s : c.s; let i = c.i; while (i < n - 1 && q[i * ROW + 2] < s) i++; while (i > 1 && q[(i - 1) * ROW + 2] > s) i--; c.i = i;
      const a = (i - 1) * ROW, b = a + ROW, l = q[b + 2] - q[a + 2] || 1e-6, f = Math.max(0, Math.min(1, (s - q[a + 2]) / l)), at = j => q[a + j] + (q[b + j] - q[a + j]) * f, nx = at(5), nz = at(6), h = Math.hypot(nx, nz) || 1, way = c.back ? -1 : 1, on = Math.min(1, q[a + 7]) * (1 - f) + Math.min(1, q[b + 7]) * f;
      P[k * 4] = at(0) + nx * c.side; P[k * 4 + 1] = at(1) + nz * c.side; P[k * 4 + 2] = nz / h * way; P[k * 4 + 3] = -nx / h * way;
      D[k * 4] = at(3); D[k * 4 + 1] = at(4); D[k * 4 + 2] = (q[b + 3] + q[b + 4] - q[a + 3] - q[a + 4]) / l * way; D[k * 4 + 3] = on < 0.999 ? on : (1 + d.luck) * (q[(f < 0.5 ? a : b) + 7] > 1.5 ? -1 : 1);
    }
    for (let k = this.over; k < this.n; k++) {
      const c = this.cars[k - this.over], { pts, n, len } = c.r; c.s += Math.min(c.v * dt * this.pace, c.room ?? Infinity); if (c.s >= len) { c.s -= len; c.i = 1; }
      const s = c.back ? len - c.s : c.s; let i = c.i; while (i < n - 1 && pts[i * 3 + 2] < s) i++; while (i > 1 && pts[i * 3 - 1] > s) i--; c.i = i;
      const a = i * 3 - 3, l = pts[a + 5] - pts[a + 2] || 1e-6, f = (s - pts[a + 2]) / l, dx = (pts[a + 3] - pts[a]) / l, dz = (pts[a + 4] - pts[a + 1]) / l, d = c.back ? -1 : 1; let lane = laneOf(c.r); if (c.lane) { const q = Math.min(1, s / len) * (c.lane.length - 1), j = Math.min(c.lane.length - 2, Math.floor(q)); lane = c.lane[j] + (c.lane[j + 1] - c.lane[j]) * (q - j); } lane *= c.side;
      P[k * 4] = c.r.under || c.out ? AWAY : pts[a] + dx * l * f - dz * lane; P[k * 4 + 1] = pts[a + 1] + dz * l * f + dx * lane; P[k * 4 + 2] = dx * d; P[k * 4 + 3] = dz * d;
    }
  }
}

/** Trams: PARTS pieces of LONG km each, TOP and PULL their speed (km/s) and how hard they pull away and brake (km/s²), seconds at a stop, seconds between two trams. */
const PARTS = 5, LONG = 0.0065, TOP = 0.0105, PULL = 0.0011, STOP = 20, EVERY = 140, MOST = 40;
/** Trams on their tracks (`decks` with `tram`). Every piece takes its place from both of its ends, so a tram bends in a curve. `ends` holds first and last pieces, `mids` the ones between, each with pos and deck as in Traffic, and seed for `tramVert`. */
export class Trams {
  constructor() { this.ends = this.list(2); this.mids = this.list(PARTS - 2); this.runs = []; this.t = 0; }
  list(k) { const n = MOST * k; return { n: 0, pos: new Float32Array(n * 4), deck: new Float32Array(n * 4), seed: new Float32Array(n) }; }
  use(tracks) {
    if (tracks?.length === this.runs.length && this.runs.every((r, i) => r.d === tracks[i])) return; this.runs = []; let room = MOST; this.t = 0;
    for (const d of tracks ?? []) {
      let from = 0, time = 0; const legs = [...d.stops.map(s => s + LONG * PARTS / 2), d.len + LONG * PARTS].map(to => { const far = Math.max(1e-6, to - from), full = far > TOP * TOP / PULL, up = full ? TOP / PULL : Math.sqrt(far / PULL), l = { from, far, time, up, long: full ? far / TOP + up : 2 * up }; from = to; time += l.long + STOP; return l; });
      const n = Math.min(room, Math.max(1, Math.round(time / EVERY))), r = { d, legs, time, n, start: 0, heads: [] }; room -= n;
      // One is on the bridge when you arrive
      const q = d.rows, on = []; for (let i = 0; i < q.length; i += ROW) if (q[i + 7]) on.push(q[i + 2]); if (on.length) { const s = on[0] + (on[on.length - 1] - on[0]) * 0.3; while (r.start < time && this.reach(r, r.start) < s) r.start++; } this.runs.push(r);
    }
    this.step(0);
  }
  /** Is a tram about to pass a point s km along this track, or passing it? */
  near(track, s) { const r = this.runs.find(r => r.d === track); return !!r && r.heads.some(h => h > s - 0.05 && h < s + LONG * PARTS + 0.003); }
  /** How far along the track the front of a tram is, t seconds after it set out. */
  reach({ legs }, t) {
    let i = legs.length - 1; while (i && legs[i].time > t) i--; const { from, far, time, up, long } = legs[i], a = t - time; if (a >= long) return from + far; if (a < up) return from + PULL * a * a / 2; return a > long - up ? from + far - PULL * (long - a) ** 2 / 2 : from + PULL * up * (a - up / 2);
  }
  step(dt) {
    this.t += dt; const { ends: E, mids: M } = this; E.n = M.n = 0; const p = [0, 0, 0, 0, 0], e = [0, 0, 0, 0, 0];
    for (const r of this.runs) for (let k = 0; k < r.n; k++) {
      const { rows: q, len, luck } = r.d, head = this.reach(r, (this.t + r.start + k * r.time / r.n) % r.time); r.heads[k] = head; let i = q.length - ROW;
      const at = (s, o) => { while (i > ROW && q[i - ROW + 2] > s) i -= ROW; const a = i - ROW, f = Math.max(0, Math.min(1, (s - q[a + 2]) / (q[i + 2] - q[a + 2] || 1e-6))); [0, 1, 3, 4, 7].forEach((j, n) => { o[n] = q[a + j] + (q[i + j] - q[a + j]) * f; }); };
      for (let c = 0; c < PARTS; c++) {
        const s = head - c * LONG, L = c && c < PARTS - 1 ? M : E, n = L.n * 4; if (s > len || s < LONG) continue; at(s, p); at(s - LONG, e); L.seed[L.n++] = 0.5 + (c ? c === PARTS >> 1 ? 4 : 2 : 0);
        const l = Math.hypot(p[0] - e[0], p[1] - e[1]) || 1e-6, way = c === PARTS - 1 ? -1 : 1, on = (Math.min(1, p[4]) + Math.min(1, e[4])) / 2;      // the last piece is the first one turned round
        L.pos.set([(p[0] + e[0]) / 2, (p[1] + e[1]) / 2, (p[0] - e[0]) / l * way, (p[1] - e[1]) / l * way], n);
        L.deck.set([(p[2] + e[2]) / 2, (p[3] + e[3]) / 2, (p[2] + p[3] - e[2] - e[3]) / l * way, on < 0.999 ? on : (1 + luck) * (p[4] + e[4] > 3 ? -1 : 1)], n);
      }
    }
  }
}
