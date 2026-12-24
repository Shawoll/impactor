// Landmarks with a shape of their own. Plans, angles and heights are from OpenStreetMap; windows, colours and small parts are simplified by hand.
// To add one: an entry in SITES (metres east and south of the site's lat/lon) with `clear`, the plain buildings it replaces, and `build`.
import { FACE, rect } from './structures.js';
import { toLocal } from './geo.js';

const WHITE = [0.6, 0.575, 0.52], TILE = [0.33, 0.12, 0.062], COPPER = [0.2, 0.33, 0.27], GOLD = [0.62, 0.42, 0.1], STONE = [0.42, 0.385, 0.32], STEEL = [0.34, 0.355, 0.365], GREY = [0.36, 0.35, 0.335], M = 1e-3;
/** The same tools as Builder, but in metres from the middle of the site. */
function tools(m, X, Z, env) {
  const x_ = x => X + x * M, z_ = z => Z + z * M, p3 = p => [x_(p[0]), p[1] * M, z_(p[2])];
  const o = {
    /** Following parts stand on the ground at (x, z); high: the height of the whole. */
    at(x, z, high, gx = x, gz = z) { m.at(x_(x), z_(z), env.ground(x_(gx), z_(gz)), high * M); return o; }, paint(c, kind = FACE.plain) { m.paint(...c, kind); return o; },
    box(x, z, a, w, d, y0, y1, lid) { m.box(x_(x), z_(z), a, w * M, d * M, y0 * M, y1 * M, lid); return o; }, round(x, z, r0, y0, r1, y1, n, turn, lid) { m.round(x_(x), z_(z), r0 * M, y0 * M, r1 * M, y1 * M, n, turn, lid); return o; },
    roof(x, z, a, w, d, y, h, hip = 0) { m.roof(x_(x), z_(z), a, w * M, d * M, y * M, h * M, hip * M); return o; }, beam(p, q, t, high = t) { m.beam(p3(p), p3(q), t * M, high * M); return o; },
    loft(low, y0, top, y1, lid) { const k = r => r.map(p => [x_(p[0]), z_(p[1])]); m.loft(k(low), y0 * M, k(top), y1 * M, lid); return o; },
    /** Height of the bridge deck at (x, z) above the ground at (gx, gz). */
    deck(x, z, gx, gz) { const g = env.ground(x_(gx), z_(gz)); return ((env.deck(x_(x), z_(z)) ?? g + 0.01) - g) / M; }
  };
  return o;
}
/** A roof of several rings, for domes and onion spires: pairs of radius and height. */
const spire = (t, x, z, rings, n = 12, turn = 0) => { for (let i = 1; i < rings.length; i++) t.round(x, z, rings[i - 1][0], rings[i - 1][1], rings[i][0], rings[i][1], n, turn, false); };

/** Bratislava Castle: four wings round a courtyard and a tower on each corner, the Crown Tower (south-west) the tallest. */
function castle(t) {
  t.at(-587.4, 74.5, 11, -600, 80).paint(WHITE, FACE.wall).box(-587.4, 74.5, 1.67, 53, 21, -10, 8).paint(TILE, FACE.tiles).roof(-587.4, 74.5, 1.67, 54, 22, 8, 5, 8).paint(STONE).box(-633, 76, 0.12, 66, 34, -10, 3.5);      // riding hall and terrace
  const c = [-588, 134]; for (const [x, z, w, d, a] of [[-618.1, 130.1, 59, 18, 1.74], [-550.6, 141.1, 47, 15, 1.82], [-590.2, 162, 66, 15, 0.07], [-580.4, 109.8, 71.8, 15.6, 0.25]]) {
    t.at(x, z, 24, ...c).paint(WHITE, FACE.wall).box(x, z, a, w, d, -14, 22.5).paint(STONE).box(x, z, a, w + 0.7, d + 0.7, 21.9, 22.7).paint(TILE, FACE.tiles).roof(x, z, a, w + 1.2, d + 1.2, 22.7, 7.5, d * 0.35);
  }
  for (const [x, z, w, a, h] of [[-628.1, 163.3, 11.6, 1.67, 40], [-553.9, 167.6, 8.6, 1.71, 32], [-540.8, 115.5, 8.8, 0.24, 32], [-617.7, 96.4, 8.8, 1.78, 32]]) {
    t.at(x, z, h, ...c).paint(WHITE, FACE.wall).box(x, z, a, w, w, -14, h).paint(STONE).box(x, z, a, w + 1, w + 1, h - 0.9, h).paint(TILE, FACE.tiles).loft(rect(x, z, a, w + 1.2, w + 1.2), h, rect(x, z, a, 0.3, 0.3), h + w * 0.72, false).paint(GOLD).box(x, z, a, 0.35, 0.35, h + w * 0.7, h + w * 0.72 + 2.4);
  }
}
/** Bridge of the National Uprising: one leaning pylon on the south bank with a restaurant on top, cables on the middle line. */
function ufo(t) {
  const x = -253, foot = 716, head = 738; t.at(x, foot, 95).paint(GREY);
  for (const k of [-1, 1]) { const a = [x + k * 14, foot], b = [x + k * 7, head]; t.loft(rect(a[0], a[1], 0, 4.4, 7), -8, rect(b[0], b[1], 0, 3.4, 4.5), 84); }
  t.box(x, foot + 22 * 0.62, 0, 19, 4, 50, 53.5).box(x, head, 0, 16, 5, 80, 84);
  t.paint([0.3, 0.31, 0.32]).round(x, head, 5, 83, 13.2, 87.2, 28, 0, false).paint([0.04, 0.055, 0.065], FACE.glass).round(x, head, 13.2, 87.2, 13.6, 90.2, 28, 0, false).paint([0.42, 0.43, 0.43]).round(x, head, 14.4, 90.2, 13.4, 91.4, 28).round(x, head, 7, 91.4, 6.6, 93.6, 24).paint(STEEL).round(x, head, 0.35, 93.4, 0.15, 103, 6);
  t.paint([0.24, 0.25, 0.26]); const on = z => { const cx = x - (foot - z) * 0.018; return [cx, t.deck(cx, z, x, foot) + 0.4, z]; };
  for (const [z, y] of [[foot - 78, 58], [foot - 150, 70], [foot - 222, 80], [foot + 92, 81]]) for (const k of z > foot ? [-1.6, -0.5, 0.5, 1.6] : [-0.6, 0.6]) { const q = on(z); t.beam([x + k, y, foot + 22 * y / 84], [q[0] + k, q[1], q[2]], 0.55); }
}
/** Apollo Bridge: two arches leaning towards each other over the river. */
function apollo(t) {
  const a = [1510.5, 500], b = [1479, 730], n = 18, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], v = [-u[1], u[0]], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (const k of [-1, 1]) { let was = null; for (let i = 0; i <= n; i++) {
    const f = i / n, h = 36 * 4 * f * (1 - f), o = k * (15.5 - 6.5 * h / 36), x = mix(a[0], b[0], f), z = mix(a[1], b[1], f), g = [x + v[0] * o, z + v[1] * o], y = t.deck(x, z, ...mid);
    t.at(x, z, 40, ...mid).paint([0.5, 0.52, 0.53]); const p = [g[0], y + h - 1, g[1]]; if (was) t.beam(was, p, 1.9, 2.4); if (h > 3) t.paint([0.3, 0.31, 0.32]).beam([x + v[0] * k * 15, y, z + v[1] * k * 15], p, 0.28); if (k > 0 && i > 4 && i < n - 4 && i % 2) t.paint([0.5, 0.52, 0.53]).beam([x - v[0] * Math.abs(o), y + h - 1, z - v[1] * Math.abs(o)], p, 0.9); was = p;
  } }
}
/** Old Bridge: a steel truss on stone piers, with trams. */
function truss(t) {
  const a = [695, 419], b = [671, 811], n = 34, L = Math.hypot(b[0] - a[0], b[1] - a[1]), v = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], mid = [683, 615];
  for (const k of [-1, 1]) { let was = null; for (let i = 0; i <= n; i++) {
    const f = i / n, x = mix(a[0], b[0], f), z = mix(a[1], b[1], f), y = t.deck(x, z, ...mid), top = y + 8.5, p = [x + v[0] * k * 5.6, z + v[1] * k * 5.6]; t.at(x, z, 12, ...mid).paint([0.16, 0.25, 0.22]);
    t.beam([p[0], y, p[1]], [p[0], top, p[1]], 0.45); if (was) { t.beam([was[0], was[2], was[1]], [p[0], top, p[1]], 0.6, 0.8); t.beam(i % 2 ? [was[0], was[2] - 8.5, was[1]] : [was[0], was[2], was[1]], i % 2 ? [p[0], top, p[1]] : [p[0], y, p[1]], 0.45); } if (k > 0 && !(i % 2)) t.beam([p[0] - v[0] * 11.2, top, p[1] - v[1] * 11.2], [p[0], top, p[1]], 0.4); was = [p[0], p[1], top];
  } }
}
/** St Martin's Cathedral: tall Gothic roof, and a tower with the royal crown on its tip. */
function cathedral(t) {
  const a = -0.31, c = [-222, 168], u = Math.cos(a), s = Math.sin(a), on = d => [-248.5 + u * d, 176.1 + s * d], nave = on(28), choir = on(60);
  t.at(...nave, 34, ...c).paint(STONE, FACE.gothic).box(...nave, a, 46, 23, -6, 16.5).paint([0.27, 0.13, 0.085], FACE.tiles).roof(...nave, a, 47, 24.4, 16.5, 17, 3);
  t.at(...choir, 28, ...c).paint(STONE, FACE.gothic).box(...choir, a, 20, 11.5, -6, 16).paint([0.27, 0.13, 0.085], FACE.tiles).roof(...choir, a, 21, 12.6, 16, 11, 5);
  t.at(-248.5, 176.1, 85, ...c).paint(STONE, FACE.wall).box(-248.5, 176.1, a, 10.5, 11, -6, 52).paint([0.5, 0.47, 0.41]).box(-248.5, 176.1, a, 11.6, 12, 51, 52.4).paint(COPPER); spire(t, -248.5, 176.1, [[5.8, 52.4], [5, 56], [3, 60], [2.6, 64], [3, 66], [1.5, 71], [0.35, 82]], 8, 0.4 + a); t.paint(GOLD).round(-248.5, 176.1, 0.6, 82, 1.1, 83.2, 8).round(-248.5, 176.1, 1.1, 83.2, 0.1, 85, 8);
}
/** Michael's Gate. */
function gate(t) {
  const x = -92.3, z = -181, a = -0.33; t.at(x, z, 51).paint(WHITE, FACE.wall).box(x, z, a, 8.8, 8.8, -4, 24).round(x, z, 4.4, 24, 4.2, 33, 8, a + 0.39).paint(STONE).box(x, z, a, 9.6, 9.6, 23.4, 24.2).round(x, z, 5, 32.6, 5, 33.3, 8, a + 0.39).paint(COPPER); spire(t, x, z, [[4.8, 33.3], [4.5, 35.5], [2.6, 38], [1.7, 39.5], [1.7, 42], [2.1, 43], [1, 45.5], [0.25, 49.5]], 8, a + 0.39); t.paint(GOLD).round(x, z, 0.4, 49.5, 0.1, 51, 6);
}
/** The Blue Church. */
function blue(t) {
  const B = [0.4, 0.5, 0.57], R = [0.13, 0.21, 0.33], a = -0.37, c = [648, 17]; t.at(649, 17.7, 14, ...c).paint(B, FACE.wall).box(649.1, 17.7, a, 21, 10.5, -3, 8.5).paint(R, FACE.tiles).roof(649.1, 17.7, a, 21.6, 11.4, 8.5, 5.5);
  t.paint(B, FACE.wall).box(661.1, 13.4, a, 6, 9, -3, 6).box(636.6, 22.4, a, 7, 9.2, -3, 6).paint(R, FACE.tiles).roof(661.1, 13.4, a, 6.6, 9.8, 6, 3, 2).roof(636.6, 22.4, a, 7.6, 10, 6, 3, 2);
  t.at(658.1, 7.5, 37, ...c).paint(B, FACE.wall).round(658.1, 7.5, 3, -3, 2.9, 25, 16).paint(WHITE).round(658.1, 7.5, 3.4, 24.6, 3.4, 25.4, 16).paint(B).round(658.1, 7.5, 2.4, 25.4, 2.4, 29, 12).paint(R); spire(t, 658.1, 7.5, [[2.9, 29], [2.7, 31], [1.7, 33], [0.3, 34.5], [0.1, 36.8]]);
}
/** Slovak Radio: a pyramid standing on its tip. */
function radio(t) {
  const x = 441.4, z = -1168.8, a = 0.585, C = [0.23, 0.12, 0.085]; t.at(x, z, 67).paint(GREY, FACE.wall).box(x, z, a, 13.3, 13.3, -4, 17);
  t.paint(C, FACE.wall); for (const [w, y0, y1] of [[34.6, 16.8, 20.4], [42.6, 20.4, 24], [50.6, 24, 27.6], [58.6, 27.6, 31.2], [66.6, 31.2, 34.8], [74.7, 34.8, 38.4], [60.5, 38.4, 42.6], [44.5, 42.6, 51.6]]) { t.box(x, z, a, w, w, y0, y1); if (y1 < 38.5) t.paint([0.12, 0.08, 0.065]).box(x, z, a, w + 0.6, w + 0.6, y0 - 0.25, y0 + 0.15).paint(C, FACE.wall); }
  t.paint(GREY).box(x, z, a, 13.3, 13.3, 51.6, 67.5); t.paint(STEEL); for (const p of rect(x, z, a, 46, 46)) t.beam([x + (p[0] - x) * 0.27, 0, z + (p[1] - z) * 0.27], [p[0], 24, p[1]], 1.1);
  for (const [px, pz, w, d, y] of [[391.1, -1166.9, 33.7, 82.7, 12.6], [467.1, -1206.3, 40.4, 45.4, 16.8], [494.4, -1184.1, 23.4, 52.7, 4.2]]) { const q = w === 33.7 ? 2.17 : a; t.at(px, pz, y, x, z).paint([0.33, 0.25, 0.19], FACE.wall).box(px, pz, q, w, d, -4, y); }
}
/** Television tower on Kamzík hill. */
function kamzik(t) {
  const x = -984.6, z = -4344.8; t.at(x, z, 194).paint([0.44, 0.43, 0.41]).round(x, z, 8, -6, 4.2, 30, 20).round(x, z, 4.2, 30, 3.8, 62, 20); t.paint(GREY).round(x, z, 4, 58, 11, 68, 24, 0, false).paint([0.05, 0.07, 0.08], FACE.glass).round(x, z, 11, 68, 11.6, 72, 24, 0, false).paint([0.46, 0.45, 0.43]).round(x, z, 12, 72, 12, 73, 24).paint([0.05, 0.07, 0.08], FACE.glass).round(x, z, 9, 73, 9, 77, 24, 0, false).paint([0.46, 0.45, 0.43]).round(x, z, 9.6, 77, 5, 80, 24).round(x, z, 3.6, 80, 3, 112, 16);
  for (let i = 0; i < 8; i++) t.paint(i % 2 ? [0.6, 0.6, 0.58] : [0.45, 0.06, 0.04]).round(x, z, 1.7 - i * 0.17, 112 + i * 10.25, 1.53 - i * 0.17, 122.25 + i * 10.25, 8);
}
const mix = (a, b, t) => a + (b - a) * t;

/**
 * clear: [x, z, radius] whose plain buildings give way. bridge: a point on the bridge it belongs to, free: where that bridge has no piers. lines: bridges the map data lacks. plain: ordinary buildings to put instead, [x, z, w, d, angle, height].
 */
const SITES = [{ lat: 48.1435, lon: 17.108, marks: [
  { build: castle, clear: [[-618, 130, 24], [-551, 141, 21], [-575, 162, 18], [-605, 162, 18], [-560, 105, 18], [-590, 110, 18], [-588, 134, 26], [-622, 70, 22]] },
  { build: ufo, clear: [[-253, 738, 30]], bridge: [-258, 580], free: [-258, 600, 172] },
  { build: apollo, clear: [], bridge: [1495, 615], free: [1495, 615, 112] },
  { build: truss, clear: [], bridge: [683, 615], free: [0, 0, 0], lines: [{ kind: 'rail', line: [[698, 383], [695, 419], [671, 811], [669, 916], [667, 1012], [667, 1065], [668, 1119]] }] },
  { build: cathedral, clear: [[-248.5, 176, 9], [-222, 168, 17], [-197, 160, 13]] }, { build: gate, clear: [[-92, -181, 6]] }, { build: blue, clear: [[648, 17, 13], [636, 17, 8]] },
  { build: radio, clear: [[441, -1169, 72], [433, -1177, 30], [462, -1202, 45], [391, -1167, 35]] }, { build: kamzik, clear: [[-985, -4345, 14]] },
  // National Bank and CBC: the plain data stretches the whole plot to the height of the tower
  { clear: [[533, -1109, 20], [516, -1075, 8], [501, -1072, 6]], plain: [[515.9, -1075.4, 33.8, 33.8, 2.16, 111.6], [520.9, -1097.1, 119, 56, 1.99, 14], [537.6, -1117.4, 21.6, 64.4, 0.56, 28], [501.1, -1071.8, 42.3, 15.3, 1.34, 35]] },
  { clear: [[1283, -492, 12], [1271, -464, 6]], plain: [[1270.6, -463.8, 21.4, 21.4, 0.21, 91], [1283.4, -492.3, 90, 43, 1.78, 25]] }] }];

/** The landmarks within reach of a city measured from lat, lon, placed on its map. */
export function landmarks(lat, lon) {
  return SITES.flatMap(s => {
    const [X, Z] = toLocal(lat, lon, s.lat, s.lon); if (Math.hypot(X, Z) > 9) return [];
    return s.marks.map(q => ({ x: X + (q.bridge?.[0] ?? 0) * M, z: Z + (q.bridge?.[1] ?? 0) * M, bridge: !!q.bridge, free: q.free && [X + q.free[0] * M, Z + q.free[1] * M, q.free[2] * M], clear: q.clear.map(c => [X + c[0] * M, Z + c[1] * M, c[2] * M]), lines: q.lines?.map(l => ({ ...l, line: l.line.map(p => [X + p[0] * M, Z + p[1] * M]) })), plain: (q.plain ?? []).map(([x, z, w, d, a, h]) => ({ x: X + x * M, z: Z + z * M, w: w * M, d: d * M, a, h: h * M })), build: (m, env) => q.build?.(tools(m, X, Z, env)) }));
  });
}
/** Plain buildings, without those a landmark stands in for. bare: the landmarks are there already. */
export function spared(buildings, { lat, lon, bare }) {
  const marks = landmarks(lat, lon), zones = marks.flatMap(q => q.clear); return zones.length ? (bare ? [] : marks.flatMap(q => q.plain)).concat(buildings.filter(b => !zones.some(c => (b.x - c[0]) ** 2 + (b.z - c[1]) ** 2 < c[2] ** 2))) : buildings;
}
