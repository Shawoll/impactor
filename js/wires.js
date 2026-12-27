// The overhead wires of the trams, and the poles that carry them. Where the tracks run is real, poles and brackets are invented. No three.js here.
import { ROW } from './structures.js';
import { beside, laneOf } from './traffic.js';

const WIRE = 0.00537, CARRY = 0.0063, POLE = 0.0072, SPAN = 0.03;   // km above the rails: the wire a tram touches, the one that carries it, the top of a pole. SPAN: from pole to pole
const GROUND = -99;   // instead of a height: whatever stands here stands on the ground, and the shader knows how high that is

/** The point s km along a track: place, direction, the ground there, and how high the deck of a bridge is above it. */
function at({ rows: q }, s) {
  let a = 0, b = q.length / ROW - 1; while (b - a > 1) { const m = (a + b) >> 1; q[m * ROW + 2] > s ? b = m : a = m; } const i = a * ROW, j = b * ROW, l = q[j + 2] - q[i + 2] || 1e-6, f = Math.max(0, Math.min(1, (s - q[i + 2]) / l)), of = k => q[i + k] + (q[j + k] - q[i + k]) * f, on = q[i + 7] > 0 || q[j + 7] > 0;
  return { x: of(0), z: of(1), u: (q[j] - q[i]) / l, v: (q[j + 1] - q[i + 1]) / l, g: on ? of(3) : GROUND, h: on ? of(4) : 0, s, ramp: on && !(q[i + 7] > 0 && q[j + 7] > 0) };      // ramp: between the street and the deck
}
/** The point of a track closest to (x, z), or null if it is farther than `reach`. */
function closest(t, x, z, reach) {
  let best = reach, s = null; const q = t.rows;
  for (let i = ROW; i < q.length; i += ROW) { const a = q[i - ROW], b = q[i - ROW + 1]; if (Math.abs(a - x) > reach + 0.013 || Math.abs(b - z) > reach + 0.013) continue; const u = q[i] - a, v = q[i + 1] - b, m = u * u + v * v; if (!m) continue; const f = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / m)), d = Math.hypot(a + u * f - x, b + v * f - z); if (d < best) { best = d; s = q[i - ROW + 2] + f * Math.sqrt(m); } }
  return s === null ? null : { ...at(t, s), d: best };
}
/** Is there room for a pole, or do cars drive or park here? */
function roomFor(roads, tracks) {
  const C = 0.004, cells = new Map(), id = (i, j) => i * 100003 + j, near = beside(tracks), put = (x, z) => { const k = id(Math.floor(x / C), Math.floor(z / C)); cells.has(k) ? cells.get(k).push(x, z) : cells.set(k, [x, z]); };
  for (const r of roads) for (let i = 3, p = r.pts; i < r.n * 3; i += 3) {
    const l = p[i + 2] - p[i - 1]; if (!l) continue; const u = (p[i] - p[i - 3]) / l, v = (p[i + 1] - p[i - 2]) / l;
    for (let k = 0, n = Math.ceil(l / 0.0015); k <= n; k++) {
      const s = l * k / n, x = p[i - 3] + u * s, z = p[i - 2] + v * s; if (!near(x, z)) { k += 5; continue; }
      for (const side of [-1, 1]) { const lane = r.lanes && r.lanes[side > 0 ? 1 : 0], o = r.lanes ? lane && lane[Math.round((p[i - 1] + s) / r.len * (lane.length - 1))] : laneOf(r); if (o) put(x - v * o * side, z + u * o * side); if (r.kind > 1 && !r.lanes) { const e = r.kind < 5 ? 0.0066 : 0.0044; put(x - v * e * side, z + u * e * side); } }
    }
  }
  return (x, z) => { const I = Math.floor(x / C), J = Math.floor(z / C); for (let i = I - 1; i < I + 2; i++) for (let j = J - 1; j < J + 2; j++) { const q = cells.get(id(i, j)); if (q) for (let k = 0; k < q.length; k += 2) if ((q[k] - x) ** 2 + (q[k + 1] - z) ** 2 < 0.0016 ** 2) return false; } return true; };
}

/**
 * Everything overhead as lines for `wireVert`, four corners to a line. decks: as in structures.js, roads: as in traffic.js, with their lanes.
 * aA, aB: both ends as x, z, height above the ground or the water (km), height of that ground or GROUND. aQ: which end, which edge, how thick (km), kind: 0 wire, 1 steel, 2 the shadow of a pole. aF: the foot of whatever this hangs on, and the luck of the bridge under it, or -1.
 */
export function wiresFrom(decks, roads) {
  const tracks = decks.filter(d => d.tram), aA = [], aB = [], aQ = [], aF = [], index = [], poles = []; if (!tracks.length) return null; const free = roomFor(roads, tracks); let n = 0;
  const line = (p, y, q, Y, thick, kind, foot = null, luck = -1) => { for (const [end, edge] of [[0, -1], [0, 1], [1, 1], [1, -1]]) { const f = foot ?? (end ? q : p); aA.push(p.x, p.z, p.h + y, p.g); aB.push(q.x, q.z, q.h + Y, q.g); aQ.push(end, edge, thick, kind); aF.push(f.x, f.z, luck); } index.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; };
  const held = tracks.map(() => []), clearOf = (x, z) => free(x, z) && tracks.every(t => {      // in a bend the middle of a car swings out, so measure from its straight sides
    const c = closest(t, x, z, 0.005); return !c || [-0.003, 0, 0.003].every(e => { const p = at(t, c.s + e - 0.00325), q = at(t, c.s + e + 0.00325), u = q.x - p.x, v = q.z - p.z; return Math.abs((x - p.x) * v - (z - p.z) * u) > 0.0016 * Math.hypot(u, v); });
  });
  const stand = (x, z, p, arms) => { const pole = { x, z, g: p.g, h: p.h }; poles.push(pole); for (const [i, a] of arms) held[i].push({ s: a.s, pole, luck: a.g === GROUND ? -1 : tracks[i].luck }); };
  tracks.forEach((t, i) => {
    for (const s of t.hung ?? []) held[i].push({ s, pole: null, luck: t.luck });
    const taken = held[i].map(q => q.s), from = t.hung?.length ? t.hung[0] - 0.012 : Infinity, to = t.hung?.length ? t.hung[t.hung.length - 1] + 0.012 : -Infinity;
    const q = t.rows, bends = []; for (let k = 2 * ROW; k < q.length; k += ROW) { const a = q[k - ROW] - q[k - 2 * ROW], b = q[k - ROW + 1] - q[k - 2 * ROW + 1], c = q[k] - q[k - ROW], d = q[k + 1] - q[k - ROW + 1]; if (Math.abs(a * d - b * c) > 0.12 * Math.hypot(a, b) * Math.hypot(c, d)) bends.push(q[k - ROW + 2]); }
    for (let s = 0.004, last = null; s < t.len;) {
      if (s > from && s < to) { s = to; last = null; continue; } const other = taken.find(q => Math.abs(q - s) < SPAN * 0.6); if (other !== undefined) { last = at(t, other); s = Math.max(s, other) + SPAN * 0.7; continue; }
      let done = null;
      for (const e of [0, 0.002, -0.002, 0.004, -0.004, 0.006, 0.008, 0.01]) {
        const p = at(t, s + e); if (p.ramp) continue; const pair = tracks.map((o, j) => j > i ? [j, closest(o, p.x, p.z, 0.006)] : [j, null]).find(q => q[1]), mid = pair && [(p.x + pair[1].x) / 2, (p.z + pair[1].z) / 2];
        if (mid && (p.g === GROUND) === (pair[1].g === GROUND) && clearOf(...mid)) { stand(...mid, p, [[i, p], pair]); done = p; break; }
        const side = [1, -1].map(k => [p.x - p.v * 0.0019 * k, p.z + p.u * 0.0019 * k]).find(q => clearOf(...q)); if (side) { stand(...side, p, [[i, p]]); done = p; break; }
      }
      if (!done) { s += 0.008; continue; } last = done;
      // On to the next pole: nearer together where the track bends, and one at every sharp bend
      let next = done.s + 0.01; while (next < done.s + SPAN) { const q = at(t, next); if (q.u * last.u + q.v * last.v < 0.95) break; next += 0.002; } s = bends.find(b => b > done.s + 0.007 && b < next + 0.006) ?? next;
    }
    held[i].sort((a, b) => a.s - b.s);
    const luckAt = p => p.g === GROUND ? -1 : t.luck, cuts = []; for (let k = ROW; k < t.rows.length; k += ROW) { const a = t.rows[k - ROW + 2], b = t.rows[k + 2], m = Math.max(1, Math.ceil((b - a) / 0.006)); for (let j = 0; j < m; j++) cuts.push(a + (b - a) * j / m); } cuts.push(t.len);
    const pt = s => at(t, s); for (let k = 1; k < cuts.length; k++) { const p = pt(cuts[k - 1] + 1e-7), q = pt(cuts[k] - 1e-7); if (cuts[k] - cuts[k - 1] > 1e-6) line(p, WIRE, q, WIRE, 0.000014, 0, null, luckAt(p)); }
    for (let k = 1; k < held[i].length; k++) {
      const a = held[i][k - 1].s, b = held[i][k].s, l = b - a; if (l < 0.002 || l > SPAN * 2) continue; const sag = f => WIRE + 0.00016 + (CARRY - WIRE - 0.00016) * (2 * f - 1) ** 2, m = Math.max(4, Math.ceil(l / 0.004));
      for (let j = 0; j < m; j++) { const p = pt(a + l * j / m), q = pt(a + l * (j + 1) / m); line(p, sag(j / m), q, sag((j + 1) / m), 0.000012, 0, null, luckAt(p)); }
      if (l > 0.014) for (const f of [0.2, 0.4, 0.6, 0.8]) { const p = pt(a + l * f); line(p, WIRE, p, sag(f), 0.000006, 0, null, luckAt(p)); }
    }
    for (const { s, pole, luck } of held[i]) {
      const p = pt(s); if (!pole) { line(p, WIRE, p, 0.0083, 0.00004, 1, p, luck); continue; }
      line(pole, CARRY + 0.0001, p, CARRY, 0.00007, 1, pole, luck); line(p, WIRE, p, CARRY, 0.00004, 1, pole, luck); const f = 0.7, m = { x: pole.x + (p.x - pole.x) * f, z: pole.z + (p.z - pole.z) * f, g: pole.g, h: pole.h }; line(pole, POLE - 0.0001, m, CARRY + 0.00003, 0.00003, 1, pole, luck);
    }
  });
  for (const p of poles) { const luck = p.g === GROUND ? -1 : tracks[0].luck; line(p, 0, p, 0.0011, 0.00026, 1, p, luck); line(p, 0.0011, p, POLE, 0.00018, 1, p, luck); if (luck < 0) line(p, 0, p, POLE, 0.0002, 2, p, luck); }
  return { n, poles, index: Uint32Array.from(index), aA: Float32Array.from(aA), aB: Float32Array.from(aB), aQ: Float32Array.from(aQ), aF: Float32Array.from(aF) };
}
