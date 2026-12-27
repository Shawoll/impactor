// Landmarks with a shape of their own. Plans, angles and heights are from OpenStreetMap; windows, colours and small parts are simplified by hand.
// To add one: an entry in SITES (x and z: metres east and south of the site's lat/lon) with `clear`, the plain buildings it replaces, and `build`.
import { FACE, rect } from './structures.js';
import { toLocal } from './geo.js';

const WHITE = [0.6, 0.575, 0.52], TILE = [0.33, 0.12, 0.062], COPPER = [0.2, 0.33, 0.27], GOLD = [0.62, 0.42, 0.1], STONE = [0.42, 0.385, 0.32], STEEL = [0.34, 0.355, 0.365], GREY = [0.36, 0.35, 0.335], LIME = [0.47, 0.43, 0.36], M = 1e-3;
/** The same tools as Builder, but in metres from the middle of the site. */
function tools(m, X, Z, env) {
  const x_ = x => X + x * M, z_ = z => Z + z * M, p3 = p => [x_(p[0]), p[1] * M, z_(p[2])];
  const o = {
    /** Following parts stand on the ground at (x, z); high: the height of the whole. */
    at(x, z, high, gx = x, gz = z) { m.at(x_(x), z_(z), env.ground(x_(gx), z_(gz)), high * M); return o; }, paint(c, kind = FACE.plain) { m.paint(...c, kind); return o; },
    box(x, z, a, w, d, y0, y1, lid) { m.box(x_(x), z_(z), a, w * M, d * M, y0 * M, y1 * M, lid); return o; }, round(x, z, r0, y0, r1, y1, n, turn, lid) { m.round(x_(x), z_(z), r0 * M, y0 * M, r1 * M, y1 * M, n, turn, lid); return o; },
    roof(x, z, a, w, d, y, h, hip = 0) { m.roof(x_(x), z_(z), a, w * M, d * M, y * M, h * M, hip * M); return o; }, beam(p, q, t, high = t) { m.beam(p3(p), p3(q), t * M, high * M); return o; },
    loft(low, y0, top, y1, lid) { const k = r => r.map(p => [x_(p[0]), z_(p[1])]); m.loft(k(low), y0 * M, k(top), y1 * M, lid); return o; },
    quad(a, b, c, d, out) { m.quad(p3(a), p3(b), p3(c), p3(d), out); return o; },
    /** A block with a round roof: w wide along a, d deep, walls up to y1, the crown of the vault at y2. */
    arch(x, z, a, w, d, y0, y1, y2) {
      const c = Math.cos(a), s = Math.sin(a), N = 8, P = (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c], at = i => [-w / 2 * Math.cos(i / N * Math.PI), y1 + (y2 - y1) * Math.sin(i / N * Math.PI)]; o.box(x, z, a, w, d, y0, y1, false);
      for (let i = 0; i < N; i++) { const [p, q] = [at(i), at(i + 1)], m = (p[0] + q[0]) / w; o.quad(P(p[0], -d / 2, p[1]), P(q[0], -d / 2, q[1]), P(q[0], d / 2, q[1]), P(p[0], d / 2, p[1]), [c * m, 0.6, s * m]); }
      for (const k of [-1, 1]) for (let i = 0; i < N; i += 2) { const f = j => P(at(j)[0], k * d / 2, at(j)[1]); o.quad(P(0, k * d / 2, y1), f(i), f(i + 1), f(i + 2), [-s * k, 0, c * k]); } return o;
    },
    /** Height of the land at (x, z) above the sea. */
    land(x, z) { return env.ground(x_(x), z_(z)) / M; },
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
/** Empire State Building: limestone tiers, a mast and an aerial. */
function empire(t) {
  const x = -141, z = 720.4, a = 0.51; t.at(x, z, 443).paint(LIME, FACE.wall);
  for (const [w, d, y0, y1] of [[128, 57, -5, 21], [94, 50.5, 21, 75], [71, 50.5, 75, 90], [67.9, 41.3, 90, 115], [55.7, 41.3, 115, 255], [51.7, 37.3, 255, 290], [45.2, 28.8, 290, 310], [43, 26.8, 310, 320], [37, 20.8, 320, 331]]) t.box(x, z, a, w, d, y0, y1);
  t.paint(STEEL).box(x, z, a, 14, 14, 331, 336).round(x, z, 5.6, 336, 5, 368, 12, 0, false).round(x, z, 5.8, 368, 5.2, 373, 16).round(x, z, 4.4, 373, 1.6, 381, 12, 0, false).round(x, z, 1.5, 381, 0.9, 410, 8, 0, false).round(x, z, 0.8, 410, 0.15, 443, 6);
}
/** Chrysler Building: a slim shaft with wings and a crown of steel arches, each set back above the last. */
function chrysler(t) {
  const x = 730.9, z = 366.7, a = 0.505, C = [0.44, 0.43, 0.41], S = [0.5, 0.515, 0.53]; t.at(x, z, 319).paint(C, FACE.wall);
  for (const [w, d, y0, y1] of [[63.9, 63.1, -5, 50], [53, 52, 50, 70], [47, 46.5, 70, 80], [46, 29, 80, 91], [29, 46, 80, 91], [40, 8, 80, 185], [8, 40, 80, 185], [35, 28.6, 80, 200], [28.6, 35, 80, 199.9]]) t.box(x, z, a, w, d, y0, y1);
  t.paint(S); for (const p of rect(x, z, a, 35, 35)) t.beam([x + (p[0] - x) * 0.82, 198, z + (p[1] - z) * 0.82], [x + (p[0] - x) * 1.08, 199, z + (p[1] - z) * 1.08], 1.6);      // the eagles
  for (const [w, d, y, top] of [[12.8, 29.7, 215, 227], [14, 27.1, 217, 228.5], [15.7, 24.5, 220, 230], [21, 22.3, 228, 236], [19.3, 20.5, 234, 242.5], [16.3, 17.3, 241, 249.5], [13.1, 13.9, 248, 256], [9.4, 9.9, 254, 262], [7.6, 8.1, 260, 267], [5.5, 5.9, 265, 272]]) for (const q of [a, a + Math.PI / 2]) t.arch(x, z, q, w, d, Math.max(199.9, y - 16), y, top);
  t.paint([0.1, 0.1, 0.1], FACE.glass); for (const [w, d, y, top] of [[15.7, 24.5, 220, 230], [21, 22.3, 228, 236], [19.3, 20.5, 234, 242.5], [16.3, 17.3, 241, 249.5], [13.1, 13.9, 248, 256], [9.4, 9.9, 254, 262]]) for (let q = 0; q < 4; q++) for (let i = 1; i < 6; i++) {      // triangular windows along every arch, lit at night
    const g = a + q * Math.PI / 2, c = Math.cos(g), s = Math.sin(g), b = i / 6 * Math.PI, P = (e, k) => { const u = -Math.cos(b + e) * w / 2 * k, v = d / 2 + 0.12; return [x + u * c - v * s, y + Math.sin(b + e) * (top - y) * k, z + u * s + v * c]; }, tip = P(0, 0.93); t.quad(P(-0.13, 0.66), P(0.13, 0.66), tip, tip, [-s, 0, c]);
  }
  t.paint(S);
  t.loft(rect(x, z, a, 22, 22), 226, rect(x, z, a, 3, 3), 274, false).round(x, z, 1.5, 270, 0.1, 319, 6, 0, false);
}
/** One World Trade Center: a square that turns by 45 degrees on its way up, so the sides are eight tall triangles. */
function trade(t) {
  const x = -2461.3, z = 4658.8, a = 0.48, G = [0.1, 0.13, 0.155], low = rect(x, z, a, 62, 62), top = rect(x, z, a + Math.PI / 4, 44.2, 44.2), y0 = 33.5, y1 = 417, up = (p, y) => [p[0], y, p[1]];
  t.at(x, z, 541).paint([0.3, 0.33, 0.35], FACE.front).box(x, z, a, 62, 62, -5, y0).paint(G, FACE.front);
  for (let i = 0; i < 4; i++) { const b = low[i], c = low[(i + 1) % 4], p = top[i], q = top[(i + 1) % 4]; t.quad(up(b, y0), up(c, y0), up(p, y1), up(p, y1), [(b[0] + c[0]) / 2 - x, 0, (b[1] + c[1]) / 2 - z]).quad(up(c, y0), up(c, y0), up(q, y1), up(p, y1), [c[0] - x, 0, c[1] - z]); }
  t.paint(STEEL).box(x, z, a + Math.PI / 4, 44.2, 44.2, 416, 417.2).round(x, z, 20, 420, 20, 425, 24).round(x, z, 2.6, 417, 1.6, 470, 8, 0, false).round(x, z, 1.6, 470, 0.2, 541, 8);
}
/** Statue of Liberty on her pedestal and star-shaped fort, looking south-east. */
function liberty(t) {
  const x = -5104.4, z = 7299.6, a = 0.99, f = [0.64, 0.768], r = [-f[1], f[0]], P = (s, o, y) => [x + r[0] * s + f[0] * o, y, z + r[1] * s + f[1] * o], S = [0.4, 0.37, 0.32]; t.at(x, z, 93).paint(S);
  const on = (R, i) => [x + R * Math.cos(i * Math.PI / 11 + a), z + R * Math.sin(i * Math.PI / 11 + a)]; for (let i = 0; i < 22; i += 2) { const k = [[x, z], on(35, i - 1), on(49, i), on(35, i + 1)]; t.loft(k, -4, k, 10); }
  t.box(x, z, a, 40, 40, 10, 14).box(x, z, a, 25.4, 25.4, 14, 18).loft(rect(x, z, a, 18.9, 18.9), 18, rect(x, z, a, 15.8, 15.8), 44.5).box(x, z, a, 17.4, 17.4, 44.5, 46.9).paint([0.24, 0.42, 0.34]);
  spire(t, x, z, [[5.3, 46.9], [5, 50], [4.5, 59], [3.9, 65], [4.1, 70], [3.1, 73.6], [1.3, 75], [1.3, 76]], 12); spire(t, ...[P(0, 0.4, 0)].flatMap(p => [p[0], p[2]]), [[1.4, 75.6], [2.1, 77], [2.2, 79], [1.7, 80.8], [0.2, 81.6]], 10);
  for (let i = -3; i < 4; i++) { const q = i * 0.42; t.beam(P(Math.sin(q) * 1.8, 0.5, 79.8 + Math.cos(q) * 1.2), P(Math.sin(q) * 4.6, 1.2, 80 + Math.cos(q) * 4), 0.4); }
  t.beam(P(2.9, 0, 71.5), P(4.6, 0.6, 79), 2.2).beam(P(4.6, 0.6, 78.4), P(4.9, 0.9, 86.8), 1.7).beam(P(-3.1, 0.4, 71.5), P(-4.5, 2.6, 65.6), 2).beam(P(-4.6, 2.2, 65.8), P(-2, 4.6, 66), 1.6); { const q = P(-3.6, 4.2, 0); t.box(q[0], q[2], Math.atan2(r[1], r[0]) + 0.35, 4.1, 0.8, 63.6, 70.8); }
  { const q = P(4.9, 0.9, 0); t.round(q[0], q[2], 0.6, 86, 1.7, 88.2, 10).paint([0.75, 0.48, 0.1]); spire(t, q[0], q[2], [[0.9, 88.2], [1.35, 89.6], [0.8, 91.4], [0.05, 93]], 8); }
}
/** Flatiron Building: a wedge with a heavy cornice. */
function flatiron(t) {
  const p = [[-467.3, 1512.3], [-463.9, 1516], [-469.9, 1571], [-473.5, 1572.2], [-494.2, 1560.4], [-494.8, 1556.4], [-470.5, 1513]], c = [-476, 1548], out = k => p.map(q => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
  t.at(...c, 86).paint([0.5, 0.45, 0.37], FACE.wall).loft(p, -4, p, 83).paint([0.46, 0.42, 0.35]).loft(out(1.0), 82, out(1.07), 84.5).loft(out(1.07), 84.5, out(1.07), 86.5).loft(out(1.02), 17, out(1.02), 18);
}
/** The slim towers south of Central Park and One Vanderbilt, which the plain data draws as wide as their plots. */
function slim(t) {
  t.at(1025, -746.7, 425.5).paint([0.56, 0.555, 0.54], FACE.wall).box(1025, -746.7, 0.5, 28.6, 28.6, -5, 425.5);
  t.at(546, -1108, 435).paint([0.4, 0.37, 0.32], FACE.wall).box(540, -1094.3, 0.5, 18, 17.8, -5, 30); for (const [k, h] of [[0, 200], [1, 248], [2, 283], [3, 308], [4, 328], [5, 343], [6, 358], [7, 373], [8, 383], [9, 393], [10, 405], [11, 417]]) t.box(542.9 + k * 0.827, -1103.7 - k * 1.51, 0.5, 18.1, 1.72, -5, h); t.box(553.4, -1122.9, 0.5, 18.1, 4.3, -5, 435);
  t.at(265, -1277, 471).paint([0.17, 0.2, 0.225], FACE.front).box(249.6, -1278.1, 0.5, 59.7, 56, -5, 44).box(257, -1296, 0.5, 19, 12, 44, 163).box(267, -1277, 0.5, 25, 28, 44, 433).box(283.4, -1268.9, 0.5, 8.5, 24, 89, 433).box(269, -1277, 0.5, 17, 20, 433, 471);
  t.at(461, 214, 427).paint([0.2, 0.23, 0.25], FACE.front); for (const [w, d, y0, w1, d1, y1] of [[58, 62, -5, 56, 60, 75], [54, 56, 75, 41, 43, 315], [41, 34, 315, 38, 31, 332], [28, 32, 315, 25, 29, 352], [16, 17, 350, 14.5, 14.5, 397]]) t.loft(rect(461, 214, 0.5, w, d), y0, rect(461, 214, 0.5, w1, d1), y1); t.paint(STEEL).round(461, 214, 1.2, 397, 0.15, 427, 6);
}
/** Brooklyn Bridge: two granite towers with pointed arches, four cables, and stays fanning out from the towers. */
function brooklyn(t) {
  const c = [-1041.3, 5472.3], u = [0.6906, 0.7233], v = [-u[1], u[0]], A = Math.atan2(u[1], u[0]), H = 243.3, E = 519, on = (s, o) => [c[0] + u[0] * s + v[0] * o, c[1] + u[1] * s + v[1] * o], put = (s, o, y) => { const p = on(s, o); return [p[0], y, p[1]]; }, deck = s => t.deck(...on(s, 0), ...c), low = deck(0) + 3, S = [0.37, 0.315, 0.25], half = 5.1, R = 15.97;
  const cable = s => { const q = Math.abs(s); if (q < H) return low + (81 - low) * (q / H) ** 2; const y = deck(s) + 1; return y + (81 - y) * (1 - (q - H) / (E - H)) ** 1.6; };
  for (const s of [-H, H]) {
    const y = deck(s), slab = (o, w, d, y0, y1, lid) => t.box(...on(s, o), A, d, w, y0, y1, lid); t.at(...on(s, 0), 83, ...c).paint(S); slab(0, 44, 19, -8, 7); slab(0, 42, 17, 7, y - 1.2); slab(0, 7.6, 15.5, y - 1.2, 71); for (const k of [-1, 1]) slab(k * 17.25, 6.5, 15.5, y - 1.2, 71);
    for (const o of [-8.9, 8.9]) for (const k of [-1, 1]) for (let i = 0; i < 5; i++) { const at = j => { const h = 11.7 * j / 5; return [R - Math.sqrt(R * R - h * h), 71 - 11.7 + h]; }, [a, y0] = at(i), [b, y1] = at(i + 1), strip = w => rect(...on(s, o + k * (half - w / 2)), A, 15, w); t.loft(strip(a), y0, strip(b), y1, false); }
    slab(0, 41, 15.5, 71, 78.5); slab(0, 43.5, 17.5, 78.5, 80); slab(0, 41, 15.5, 80, 82.9);
    t.paint([0.27, 0.25, 0.23]); for (const o of [-13.2, 13.2]) for (const k of [-1, 1]) for (let i = 1; i < 10; i++) { const e = s + k * (6 + i * 13); t.beam(put(s + k * 7, o, 80), put(e, o, deck(e) + 0.5), 0.14); }
  }
  const n = 76, W = [0.25, 0.2, 0.15]; let was = null;
  for (let i = 0; i <= n; i++) { const s = -E + 2 * E * i / n, y = cable(s), d = deck(s); t.at(...on(s, 0), 40, ...c); if (was) { t.paint([0.27, 0.25, 0.23]); for (const o of [-13.2, -3.4, 3.4, 13.2]) t.beam(put(was.s, o, was.y), put(s, o, y), 0.5); t.paint(W).beam(put(was.s, 0, was.d + 4.6), put(s, 0, d + 4.6), 4.4, 0.4); } if (y - d > 2) { t.paint([0.27, 0.25, 0.23]); for (const o of [-13.2, 13.2]) t.beam(put(s, o, d), put(s, o, y), 0.16); } was = { s, y, d }; }
}
/** Points of an ellipse, w along the angle a. */
const oval = (x, z, a, w, d, n) => Array.from({ length: n }, (_, i) => { const q = i / n * 2 * Math.PI, u = Math.cos(q) * w / 2, v = Math.sin(q) * d / 2; return [x + u * Math.cos(a) - v * Math.sin(a), z + u * Math.sin(a) + v * Math.cos(a)]; });
/** A dome of radius r, standing at y and h high. */
const dome = (t, x, z, r, y, h, n = 16) => spire(t, x, z, [0, 0.3, 0.55, 0.78, 0.93, 1].map(k => [Math.max(0.05, r * Math.sqrt(1 - k * k)), y + h * k]), n);
/** Value at y in a list of [y, value]. */
const curve = (list, y) => { const i = Math.max(1, list.findIndex(p => p[0] >= y)), [a, b] = [list[i - 1], list[i]]; return mix(a[1], b[1], (y - a[0]) / (b[0] - a[0])); };
/** Open steelwork: ring(y) gives the corners at a height, levels the heights of the joints. cross: both diagonals in every field. */
function lattice(t, ring, levels, thick, tint, cross) {
  for (let i = 1; i < levels.length; i++) {
    const [y0, y1] = [levels[i - 1], levels[i]], p = ring(y0), q = ring(y1), n = p.length, w = thick(y0); tint?.(y0);
    for (let j = 0; j < n; j++) { const k = (j + 1) % n, a = [p[j][0], y0, p[j][1]], b = [p[k][0], y0, p[k][1]], c = [q[j][0], y1, q[j][1]], d = [q[k][0], y1, q[k][1]]; t.beam(a, c, w).beam(c, d, w * 0.6); if (cross || (i + j) % 2) t.beam(a, d, w * 0.5); if (cross || !((i + j) % 2)) t.beam(b, c, w * 0.5); }
  }
}
/** Tokyo Tower: four curved lattice legs in orange and white, two decks and an aerial. */
function tokyo(t) {
  const x = -1958, z = 2514.1, a = -2.55, O = [0.68, 0.13, 0.035], W = [0.66, 0.64, 0.6], G = [0.05, 0.07, 0.08], wide = [[0, 88], [20, 72], [40, 58], [60, 46.5], [80, 37.5], [100, 30], [120, 24.5], [150, 18], [175, 14], [200, 11], [224, 9], [250, 6.5]]; t.at(x, z, 333);
  lattice(t, y => rect(x, z, a, curve(wide, y), curve(wide, y)), [0, 20, 40, 60, 80, 100, 120, 135, 150, 162, 175, 187, 200, 212, 224, 250], y => Math.max(0.9, 3.6 - y * 0.018), y => t.paint(...[y < 149 || y > 174 && y < 199 ? O : W]), true);
  t.paint(W, FACE.wall).box(x, z, a, 48, 48, -6, 17).paint(W).box(x, z, a, 7, 7, 17, 224).box(x, z, a, 28.5, 28.5, 119, 123).paint(G, FACE.glass).box(x, z, a, 29.3, 29.3, 123, 129, false).paint(W).box(x, z, a, 28.5, 28.5, 129, 132).paint(G, FACE.glass).box(x, z, a, 20, 20, 132, 137, false).paint(W).box(x, z, a, 20.5, 20.5, 137, 140);
  t.round(x, z, 4.6, 220, 6.4, 224, 16).paint(G, FACE.glass).round(x, z, 6.4, 224, 6.4, 229, 16, 0, false).paint(W).round(x, z, 6.6, 229, 4, 233, 16);
  for (const [r, y0, y1, c] of [[1.7, 250, 274, O], [1.5, 274, 301, W], [1.3, 301, 312, O], [0.4, 312, 333, O]]) t.paint(c).round(x, z, r, y0, r * 0.9, y1, 8);
}
/** Tokyo Skytree: a lattice that starts as a triangle and turns round on its way up. */
function skytree(t) {
  const x = 3943.6, z = -3207.4, n = 12, W = [0.5, 0.55, 0.58], G = [0.05, 0.075, 0.09]; t.at(x, z, 634);
  const ring = (y, k = 1) => Array.from({ length: n }, (_, i) => { const q = i / n * 2 * Math.PI, f = q % (2 * Math.PI / 3) - Math.PI / 3, r = mix(19 / Math.cos(f), 13.5, Math.min(1, y / 300) ** 0.7) * k; return [x + r * Math.cos(q + 0.47), z + r * Math.sin(q + 0.47)]; });
  t.paint([0.3, 0.32, 0.34]).round(x, z, 9, -4, 8, 335, 12); t.paint(W); lattice(t, ring, [0, 24, 48, 74, 102, 132, 164, 198, 234, 270, 304, 336], y => 2.4 - y * 0.003);
  t.round(x, z, 13.5, 330, 18, 344, 24).paint(G, FACE.glass).round(x, z, 18, 344, 19.6, 356, 24, 0, false).paint(W).round(x, z, 19.8, 356, 17, 360, 24).round(x, z, 8.5, 360, 7, 442, 12).round(x, z, 7, 438, 13, 446, 20).paint(G, FACE.glass).round(x, z, 13, 446, 13.6, 454, 20, 0, false).paint(W).round(x, z, 13.8, 454, 7, 460, 20).round(x, z, 5, 460, 5, 497, 10);
  for (let i = 0; i < 6; i++) t.round(x, z, 3.2 - i * 0.35, 497 + i * 22.8, 3.1 - i * 0.35, 519.8 + i * 22.8, 8);
}
/** Christ the Redeemer, facing east. The height map rounds Corcovado off, so the statue stands on the top as the app draws it, some 170 m west of where it really is. */
function christ(t) {
  const x = -2880, z = 300, S = [0.55, 0.54, 0.49], N = Math.PI / 2, rings = [[8, 6.6, 6.2], [13, 5.6, 5.4], [20, 5.2, 4.7], [27, 6, 4.3], [31, 7, 3.9], [33.4, 4.6, 3], [34.2, 2, 2]]; t.at(x, z, 38);
  t.paint([0.3, 0.29, 0.27]).round(x, z, 17, -22, 13, 0, 14).paint([0.2, 0.19, 0.18]).box(x, z, N, 8.5, 8.5, -1, 8).paint(S); for (let i = 1; i < rings.length; i++) t.loft(oval(x, z, N, rings[i - 1][1], rings[i - 1][2], 12), rings[i - 1][0], oval(x, z, N, rings[i][1], rings[i][2], 12), rings[i][0], i === rings.length - 1);
  spire(t, x + 0.4, z, [[0.9, 34], [1.6, 35], [1.75, 36.4], [1.2, 37.6], [0.1, 38]], 10); for (const k of [-1, 1]) for (const [p, q, y, w, h] of [[2.5, 7, 31.2, 2.7, 4], [7, 11, 31.6, 2.3, 3], [11, 12.6, 31.9, 1.8, 2.1], [12.6, 14.2, 32, 0.7, 1.2]]) t.beam([x, y, z + k * p], [x, y, z + k * q], w, h);
}
/** Sugarloaf cable car: two hanging spans, by way of Morro da Urca, with two cabins on each. Cables are drawn thicker than they are. */
function sugarloaf(t) {
  for (const [A, B, h0, h1, sag] of [[[1749, 745], [1939, 301], 12, 9, 14], [[2100, 234], [2809, 59], 9, 8, 32]]) {
    const n = 16, l = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], a = Math.atan2(u[1], u[0]), y0 = t.land(...A) + h0, y1 = t.land(...B) + h1, on = (k, o) => [mix(A[0], B[0], k) - u[1] * o, mix(A[1], B[1], k) + u[0] * o], high = k => mix(y0, y1, k) - sag * 4 * k * (1 - k);
    for (let i = 0; i < n; i++) { const m = on((i + 0.5) / n, 0), g = t.land(...m); t.at(...m, 30).paint([0.12, 0.12, 0.12]); for (const o of [-5, 5]) { const P = k => { const p = on(k, o); return [p[0], high(k) - g, p[1]]; }; t.beam(P(i / n), P((i + 1) / n), 0.35); } }
    for (const [k, o] of [[0.36, -5], [0.64, 5]]) { const p = on(k, o), y = high(k) - t.land(...p); t.at(...p, 30).paint([0.2, 0.2, 0.2]).beam([p[0], y, p[1]], [p[0], y - 3.5, p[1]], 0.4).paint([0.55, 0.5, 0.38]).box(...p, a, 6.4, 3.4, y - 7, y - 6).paint([0.05, 0.07, 0.08], FACE.glass).box(...p, a, 6.4, 3.4, y - 6, y - 4.2, false).paint([0.55, 0.5, 0.38]).box(...p, a, 6, 3, y - 4.2, y - 3.5); }
    for (const [p, h] of [[A, h0], [B, h1]]) t.at(...p, h + 2).paint([0.45, 0.44, 0.42], FACE.wall).box(...p, a, 16, 17, -14, h - 2).paint([0.45, 0.44, 0.42]).box(...p, a, 18, 18, h + 1.5, h + 2.5).box(...p, a, 14, 1, h - 2, h + 1.5);
  }
}
/** Rio's cathedral: a hollow concrete cone with four strips of coloured glass from the floor to the roof. */
function metropolitan(t) {
  const x = 339, z = -4247.8, C = [0.31, 0.295, 0.27], r = y => 52 - 36 * (y / 75) ** 0.92; t.at(x, z, 75).paint(C).round(x, z, 53, -8, 52, 0, 32);
  for (let i = 0; i < 15; i++) t.round(x, z, r(i * 5), i * 5, r(i * 5 + 5) + 0.7, i * 5 + 5, 32, 2.81); t.paint([0.22, 0.08, 0.05], FACE.glass);
  for (let q = 0; q < 4; q++) { const a = 2.81 + q * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), P = (o, y) => [x + c * (r(y) + 1) - s * o, y, z + s * (r(y) + 1) + c * o]; for (let y = 6; y < 70; y += 16) t.quad(P(-5, y), P(5, y), P(5, y + 16), P(-5, y + 16), [c, 0, s]); }
  for (const a of [2.81, 2.81 + Math.PI / 2]) t.box(x, z, a, 31, 7, 75, 76, false).quad(...rect(x, z, a, 31, 7).map(p => [p[0], 76, p[1]]), [0, 1, 0]);
}
/** The Maracanã stadium: a white roof ring over the stands. */
function maracana(t) {
  const x = -4734.6, z = -4097.8, a = -1.03, W = [0.62, 0.61, 0.58], o = (w, d) => oval(x, z, a, w, d, 40); t.at(x, z, 32).paint([0.42, 0.41, 0.39], FACE.wall).loft(o(280, 242), -8, o(286, 248), 20, false).paint(W).loft(o(286, 248), 20, o(306, 268), 25, false).loft(o(306, 268), 25, o(168, 128), 31, false);
  t.paint([0.1, 0.2, 0.36]).loft(o(150, 112), 4, o(210, 172), 10, false).paint([0.5, 0.38, 0.08]).loft(o(210, 172), 12, o(282, 244), 23, false).paint([0.055, 0.115, 0.03]).loft(o(152, 114), -1, o(152, 114), 4);
}
/** Cairo Tower: a tube of open concrete lozenges that spreads at the top like a lotus. */
function cairoTower(t) {
  const x = -1097.3, z = -181.3, C = [0.45, 0.36, 0.28], wide = [[0, 7.6], [40, 6.6], [100, 5.9], [130, 6.3], [145, 7.6], [156, 10.4]], ys = [18, 28, 38, 48, 58, 68, 78, 88, 98, 108, 118, 128, 137, 146, 156]; t.at(x, z, 187).paint([0.42, 0.38, 0.33], FACE.wall).round(x, z, 12.5, -4, 12.5, 7, 16).paint([0.36, 0.31, 0.26]).round(x, z, 9, 7, 9, 18, 16).paint([0.25, 0.19, 0.145]);
  for (let i = 1; i < ys.length; i++) t.round(x, z, curve(wide, ys[i - 1]) * 0.84, ys[i - 1], curve(wide, ys[i]) * 0.84, ys[i], 12, 0, false); t.paint(C);
  const n = 10, P = (i, j) => { const a = (j + i / 2) / n * 2 * Math.PI, r = curve(wide, ys[i]); return [x + r * Math.cos(a), ys[i], z + r * Math.sin(a)]; }; for (let i = 1; i < ys.length; i++) for (let j = 0; j < n; j++) t.beam(P(i - 1, j), P(i, j), 0.8).beam(P(i - 1, j + 1), P(i, j), 0.8);
  t.round(x, z, 8.6, 155, 8.6, 157, 20).paint([0.05, 0.07, 0.08], FACE.glass).round(x, z, 7, 157, 7, 161, 20, 0, false).paint(C).round(x, z, 7.6, 161, 7.6, 163, 20).round(x, z, 4, 163, 4, 168, 12).round(x, z, 1.1, 168, 0.3, 187, 8);
}
/** Mosque of Muhammad Ali on the Citadel: a big dome among half domes, two pencil minarets and a walled court. */
function mosque(t) {
  const x = 2325.5, z = 1723.8, a = 2.3, L = [0.47, 0.42, 0.34], D = [0.33, 0.345, 0.35], u = [Math.cos(a), Math.sin(a)], on = (p, q) => [x + u[0] * p - u[1] * q, z + u[1] * p + u[0] * q]; t.at(x, z, 60).paint(L, FACE.gothic).box(x, z, a, 48, 48, 0, 18).paint(L).box(x, z, a, 48.5, 48.5, -30, 0).box(x, z, a, 49.5, 49.5, 18, 19);
  for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const c = on(p * 15.8, q * 15.8); t.paint(L).round(...c, 4.6, 19, 4.6, 21.5, 12).paint(D); dome(t, ...c, 4.5, 21.5, 4.5, 12); }
  for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = on(p * 11, q * 11); t.paint(L).round(...c, 10.6, 19, 10.6, 23, 20).paint(D); dome(t, ...c, 10.4, 23, 10, 20); }
  t.paint(L).box(x, z, a, 24, 24, 19, 33).round(x, z, 11.4, 33, 11.4, 38, 24).paint(D); dome(t, x, z, 11.2, 38, 12.5, 24); t.paint(GOLD).round(x, z, 0.4, 50, 0.1, 55, 6);
  const c = [2288.5, 1688.1]; for (let q = 0; q < 4; q++) { const g = a + q * Math.PI / 2, m = [c[0] + Math.cos(g) * 24, c[1] + Math.sin(g) * 24]; t.paint(L).box(...m, g, 5.5, 53, -34, 9.5); } t.paint([0.36, 0.33, 0.28]).box(...c, a, 44, 44, -34, -0.5).paint(L).round(...c, 5.5, -1, 5.5, 6, 8).paint(D); dome(t, ...c, 6.2, 6, 5, 12);
  for (const p of [[2323.7, 1692.4], [2294.1, 1725.6]]) { t.at(...p, 84).paint(L).box(...p, a, 6, 6, -32, 20).round(...p, 2.5, 20, 2.3, 70, 10).round(...p, 3.6, 42, 3.6, 43.5, 10).round(...p, 3.4, 58, 3.4, 59.5, 10).paint(D).round(...p, 2.6, 70, 0.2, 82, 10, 0, false).round(...p, 0.2, 80, 0.1, 85, 6); }
}
/** A pyramid in steps, side by side with its full height; foot: how far its base lies below the height map, which has a hump there. cut: height left today, cap: where smooth casing begins. */
function pyramid(t, x, z, side, high, foot, { cut = high, cap = cut, step = 3 } = {}) {
  const S = [0.45, 0.365, 0.245], w = y => side * (1 - y / high); t.at(x, z, cut).paint(S, FACE.stone); for (let y = -24; y < cap; y += step) t.box(x, z, 0, w(y), w(y), y - foot, Math.min(cut, y + step) - foot);
  if (cap < cut) t.paint([0.55, 0.47, 0.34], FACE.stone).loft(rect(x, z, 0, w(cap) + 5, w(cap) + 5), cap - 2 - foot, rect(x, z, 0, 0.6, 0.6), cut - foot);
}
/** The pyramids of Giza and the Sphinx, with rows of flat tombs beside the Great Pyramid. The rows are invented, there are many more. */
function giza(t) {
  pyramid(t, 281.1, -297.0, 230.3, 146.6, 25, { cut: 138.5 }); pyramid(t, -54.3, 56.8, 215.3, 136.4, 23, { cap: 104 }); pyramid(t, -293.1, 443.7, 104, 65, 4);
  for (const [x, z, w, h] of [[-381.9, 543.0, 31, 21], [-289.0, 542.4, 31, 21], [-336.6, 541.5, 31, 21], [472.9, -153.2, 46, 30], [473.9, -204.8, 46, 30], [473.7, -263.3, 46, 30]]) pyramid(t, x, z, w, h * 1.12, 0, { cut: h });
  for (const [x0, z0, n, m] of [[-215, -385, 8, 5], [535, -330, 4, 4]]) for (let i = 0; i < n * m; i++) { const x = x0 + i % n * 46, z = z0 + Math.floor(i / n) * 36; t.at(x, z, 5).paint([0.42, 0.34, 0.23], FACE.stone).loft(rect(x, z, 0, 32, 17), -9, rect(x, z, 0, 29, 14), 3 + (i * 7 % 5) * 0.5); }
  const x = 607.0, z = 135.6; t.at(x, z, 20).paint([0.44, 0.35, 0.23], FACE.stone).loft(rect(x - 12, z, 0, 50, 15), -8, rect(x - 13, z, 0, 46, 9), 11).loft(rect(x - 28, z, 0, 18, 19), -8, rect(x - 28, z, 0, 14, 12), 10).loft(rect(x + 9, z, 0, 10, 14), -8, rect(x + 7, z, 0, 7, 9), 12); for (const k of [-6, 6]) t.box(x + 24, z + k, 0, 27, 3.6, -8, 4);
  t.loft(rect(x + 7, z, 0, 6, 8), 11, rect(x + 7, z, 0, 7, 10.5), 14).loft(rect(x + 7, z, 0, 7, 10.5), 14, rect(x + 7, z, 0, 6, 6.5), 19.5).loft(rect(x + 10.2, z, 0, 2, 4.6), 12, rect(x + 10.4, z, 0, 2, 5), 18.5);
}
const HONEY = [0.43, 0.345, 0.225], SLATE = [0.12, 0.13, 0.135], GILT = [0.55, 0.4, 0.13], PORTLAND = [0.37, 0.35, 0.305], LEAD = [0.27, 0.3, 0.32], PANE = [0.03, 0.036, 0.042];
/** A slim corner turret with a pointed cap. */
const turret = (t, x, z, r, y0, y1, tip, stone, cap = stone) => t.paint(stone).round(x, z, r, y0, r, y1, 8, 0.39, false).round(x, z, r * 1.25, y1, r * 1.25, y1 + r * 0.5, 8, 0.39).paint(cap).round(x, z, r * 1.05, y1 + r * 0.5, 0.1, tip, 8, 0.39, false);
/** The Palace of Westminster: ranges round its courts, the Victoria Tower, the spire in the middle, and Big Ben (the Elizabeth Tower) with its four clocks. */
function parliament(t) {
  const mid = [212.9, 891.1], wing = (x, z, a, w, d, h, r, kind = FACE.wall, base = -9) => { t.at(x, z, h + r, ...mid).paint(HONEY, kind).box(x, z, a, w, d, base, h); if (r) t.paint(SLATE).roof(x, z, a, w, d, h, r); };
  wing(220.7, 902.9, -1.445, 195, 50, 9, 0, FACE.plain); wing(167.5, 838.6, -1.394, 74.4, 22.8, 14, 14, FACE.gothic);      // the courts filled in low, Westminster Hall
  for (const w of [[265.7, 825.3, -1.452, 64.3, 6.4, 20, 4], [254.6, 896.3, -1.445, 62.5, 10, 24, 4], [248, 968, -1.444, 64.7, 6.4, 20, 4], [248, 765.9, 0.113, 53.6, 8.8, 20, 4], [221, 780.5, -1.451, 46, 11, 20, 4], [252.7, 824.8, -1.452, 60, 9, 22, 0], [236.2, 965.3, -1.444, 62, 9, 22, 0], [221.2, 825.6, -1.446, 47.3, 14, 24, 4], [215.9, 854.3, 0.122, 28.7, 14, 28, 0],
    [203.2, 969.5, -1.446, 75.8, 15.8, 20, 5], [175.4, 917.1, -1.449, 49, 9, 20, 4], [168.5, 973.8, -1.451, 49.5, 9.1, 20, 4], [157.6, 881.5, 0.193, 28.8, 11.1, 20, 8], [185.6, 886.7, 0.176, 28.3, 11.1, 20, 8], [222.1, 1021.5, 0.124, 41.9, 8, 20, 4], [190.4, 1011.8, 0.125, 23.7, 11.3, 24, 0], [240.2, 1011.2, 0.12, 22, 13, 23, 0], [245.5, 895.2, 0.113, 22.3, 11.4, 24, 4], [209.9, 915, -1.452, 34.1, 6, 24, 3], [199.5, 805.2, 0.169, 22.7, 5.9, 20, 4], [151.1, 803.2, 0.18, 20.2, 10.9, 10, 5], [260.6, 860.6, -1.445, 11, 8, 22, 0], [251.8, 931.6, -1.445, 11, 8, 22, 0], [145, 832.4, -1.392, 46.4, 11, 16, 4],
    [280.2, 769.5, 0.11, 11.6, 10, 28, 7], [278.1, 789.7, 0.11, 11.6, 10, 28, 7], [279.3, 779.8, -1.445, 12, 9, 22, 4], [248.7, 1025.1, 0.12, 11.6, 10, 28, 7], [251.3, 1004.6, 0.12, 11.6, 10, 28, 7], [250, 1014.9, -1.445, 12, 9, 22, 4]]) wing(...w);
  for (const [x, z, h] of [[273.6, 793.4], [265.5, 857.5], [261.2, 865], [253.4, 927.4], [255.6, 936], [247.6, 1000.4]].flatMap(([x, z]) => [[x, z, 31]])) { t.at(x, z, h, ...mid); turret(t, x, z, 1.7, -9, 27, 34, HONEY, SLATE); }
  for (const [x, z, a, w, d, h] of [[254.6, 896.3, -1.445, 62.5, 10, 24], [203.2, 969.5, -1.446, 75.8, 15.8, 20], [248, 765.9, 0.113, 53.6, 8.8, 20], [167.5, 838.6, -1.394, 74.4, 22.8, 14]]) for (const p of rect(x, z, a, w, d)) { t.at(...p, h + 8, ...mid); turret(t, ...p, 1.1, -6, h + 2, h + 8, HONEY); }
  // The spire in the middle
  t.at(...mid, 91).paint(HONEY, FACE.gothic).round(...mid, 10.6, 9, 10.6, 33, 8, 0.12).paint(HONEY).round(...mid, 9.2, 33, 8.2, 47, 8, 0.12); for (let i = 0; i < 8; i++) { const q = 0.12 + i * Math.PI / 4, p = [mid[0] + Math.cos(q) * 10.4, mid[1] + Math.sin(q) * 10.4]; turret(t, ...p, 1, 20, 36, 44, HONEY); }
  t.paint(HONEY); spire(t, ...mid, [[8.2, 47], [5, 52], [5, 60], [5.6, 60.6], [4.2, 62], [2.6, 72], [0.15, 91]], 8, 0.12);
  // Victoria Tower
  const v = [168.8, 1008.9], a = 0.124; t.at(...v, 98).paint(HONEY, FACE.wall).box(...v, a, 20.3, 19.9, -8, 84).paint(HONEY); for (const y of [16.5, 28, 40, 51, 63, 82]) t.box(...v, a, 21.1, 20.7, y, y + 1);
  for (const p of rect(...v, a, 20.3, 19.9)) turret(t, ...p, 2.5, -8, 88, 98.5, HONEY, SLATE); t.paint(SLATE).box(...v, a, 17, 17, 84, 85.5).loft(rect(...v, a, 12, 12), 85.5, rect(...v, a, 4, 4), 90).paint(STEEL).round(...v, 0.35, 90, 0.15, 120, 6);
  t.paint(PANE, FACE.glass); for (let q = 0; q < 4; q++) for (const [y0, y1] of [[42, 49.5], [53, 61.5], [65.5, 80]]) for (const o of [-5, 0, 5]) face(t, ...v, a + q * Math.PI / 2, 10.25, o, y0, 2.7, y1 - y0);
  // Big Ben
  const b = [223.4, 744.9], A = 0.112; t.at(...b, 96).paint(HONEY).box(...b, A, 12.2, 12.2, -8, 48.5); t.paint(PANE, FACE.glass); for (let q = 0; q < 4; q++) for (const o of [-3.3, -1.1, 1.1, 3.3]) for (let y = 7; y < 46; y += 7.8) face(t, ...b, A + q * Math.PI / 2, 6.15, o, y, 0.75, 6);
  t.paint(HONEY).box(...b, A, 13, 13, 7, 7.8).loft(rect(...b, A, 12.4, 12.4), 46.5, rect(...b, A, 13.8, 13.8), 48.7).box(...b, A, 13.3, 13.3, 48.5, 61).box(...b, A, 14.4, 14.4, 60.4, 61.6);
  for (const p of rect(...b, A, 12.4, 12.4)) t.box(...p, A, 1.8, 1.8, -8, 60); for (const p of rect(...b, A, 13.6, 13.6)) turret(t, ...p, 0.6, 58, 62.5, 66.5, HONEY, GILT);
  for (let q = 0; q < 4; q++) { const g = A + q * Math.PI / 2, disc = (r, o, c, kind) => { t.paint(c, kind); const P = i => { const e = i / 24 * 2 * Math.PI; return onFace(...b, g, 6.65 + o, r * Math.sin(e), 54.8 + r * Math.cos(e)); }, n = [-Math.sin(g), 0, Math.cos(g)]; for (let i = 0; i < 24; i += 2) t.quad(onFace(...b, g, 6.65 + o, 0, 54.8), P(i), P(i + 1), P(i + 2), n); };
    disc(4.3, 0.06, GILT); disc(3.9, 0.1, [0.02, 0.03, 0.06]); disc(3.4, 0.15, [0.72, 0.7, 0.6], FACE.glass); t.paint([0.015, 0.02, 0.045]); for (let i = 0; i < 12; i++) { const e = i / 6 * Math.PI, at = r => onFace(...b, g, 6.9, r * Math.sin(e), 54.8 + r * Math.cos(e)); t.beam(at(2.6), at(3.3), 0.22); }
    t.beam(onFace(...b, g, 6.95, 0, 54.8), onFace(...b, g, 6.95, -1.75, 56), 0.36).beam(onFace(...b, g, 6.95, 0.3, 54), onFace(...b, g, 6.95, -1.2, 57.7), 0.24); }      // ten to two or so, whatever the hour
  t.paint([0.1, 0.095, 0.08]).box(...b, A, 11, 11, 61.6, 65.5).paint(HONEY); for (let q = 0; q < 4; q++) for (let i = -3; i < 4; i++) { const p = onFace(...b, A + q * Math.PI / 2, 5.7, i * 1.85, 0); t.box(p[0], p[2], A, 0.6, 0.6, 61.6, 65.5); }
  t.paint(SLATE).loft(rect(...b, A, 13.2, 13.2), 65.5, rect(...b, A, 6, 6), 75.5).paint(GILT).box(...b, A, 6.6, 6.6, 75.4, 76.2).paint(SLATE).box(...b, A, 4.2, 4.2, 76, 80).paint(GILT).box(...b, A, 6, 6, 80, 80.7); for (const p of rect(...b, A, 5.2, 5.2)) t.box(...p, A, 0.5, 0.5, 76, 80);
  t.paint(SLATE).loft(rect(...b, A, 5.8, 5.8), 80.7, rect(...b, A, 0.4, 0.4), 92).paint(GILT).round(...b, 0.55, 91.6, 0.55, 92.6, 8).round(...b, 0.12, 92, 0.08, 96, 5);
}
/** A point on a wall whose outside looks towards the angle g + 90 degrees: `far` from the middle, `o` along it, at height y. */
const onFace = (x, z, g, far, o, y) => [x + Math.cos(g) * o - Math.sin(g) * far, y, z + Math.sin(g) * o + Math.cos(g) * far];
/** An upright rectangle w by h just in front of that wall, for a window or a door. */
const face = (t, x, z, g, far, o, y, w, h) => t.quad(onFace(x, z, g, far + 0.08, o - w / 2, y), onFace(x, z, g, far + 0.08, o + w / 2, y), onFace(x, z, g, far + 0.08, o + w / 2, y + h), onFace(x, z, g, far + 0.08, o - w / 2, y + h), [-Math.sin(g), 0, Math.cos(g)]);
/** Tower Bridge: two stone towers joined by footbridges high above the road, and hanging spans to a small gate tower on either bank. */
function towerBridge(t) {
  const c = [3629.1, 208.3], u = [-0.3872, 0.922], v = [-u[1], u[0]], A = Math.atan2(u[1], u[0]), H = 41.3, E = 138.4, S = [0.34, 0.305, 0.24], B = [0.16, 0.33, 0.45], W = [0.6, 0.62, 0.62], on = (s, o) => [c[0] + u[0] * s + v[0] * o, c[1] + u[1] * s + v[1] * o], put = (s, o, y) => { const p = on(s, o); return [p[0], y, p[1]]; }, deck = s => t.deck(...on(s, 0), ...c), slab = (s, o, l, w, y0, y1, lid) => t.box(...on(s, o), A, l, w, y0, y1, lid);
  for (const s of [-H, H]) {
    const y = deck(s), T = [...on(s, 0), 65, ...c], g = A - Math.PI / 2; t.at(...T).paint([0.36, 0.34, 0.3]); slab(s, 0, 21, 40, -9, y - 1.8); for (const k of [-1, 1]) t.loft([on(s - 10.5, k * 20), on(s + 10.5, k * 20), on(s, k * 28)], -9, [on(s - 10.5, k * 20), on(s + 10.5, k * 20), on(s, k * 28)], y - 1.8);
    t.paint(S); for (const k of [-1, 1]) slab(s, k * 7.9, 10.5, 4.2, y - 2, y + 9); slab(s, 0, 10.5, 20, y + 9, 47, false); for (const h of [y + 9, 27, 38.5, 46.4]) slab(s, 0, 11.1, 20.6, h, h + 0.7);
    t.paint(PANE, FACE.glass); for (const q of [0, Math.PI]) { for (const h of [21, 29.5, 40]) for (const o of [-5.2, -1.8, 1.8, 5.2]) face(t, ...on(s, 0), g + q, 5.25, o, h, 1.5, 4.8); for (const h of [y + 1.5, 21, 29.5, 40]) for (const o of [-2.2, 0, 2.2]) face(t, ...on(s, 0), A + q, 10, o, h, 1.2, 4.6); }
    for (const p of [[-5.2, -10], [5.2, -10], [5.2, 10], [-5.2, 10]]) turret(t, ...on(s + p[0], p[1]), 1.7, y - 4, 50, 61, S, SLATE);
    t.paint(SLATE).loft([on(s - 4.6, -9.4), on(s + 4.6, -9.4), on(s + 4.6, 9.4), on(s - 4.6, 9.4)], 47, [on(s - 0.7, -4), on(s + 0.7, -4), on(s + 0.7, 4), on(s - 0.7, 4)], 62).paint(GILT); for (const o of [-3.6, 3.6]) t.round(...on(s, o), 0.3, 61.5, 0.08, 66, 6);
    t.paint(S); for (const q of [0, Math.PI]) { const P = (o, h, far = 5.4) => onFace(...on(s, 0), g + q, far, o, h); t.quad(P(-3.2, 47), P(3.2, 47), P(0, 55), P(0, 55), [-Math.sin(g + q), 0, Math.cos(g + q)]).paint(SLATE).quad(P(-3.2, 47), P(0, 55), P(0, 55, 1.2), P(-3.2, 47, 1.2), [-Math.cos(g + q), 1, -Math.sin(g + q)]).quad(P(3.2, 47), P(0, 55), P(0, 55, 1.2), P(3.2, 47, 1.2), [Math.cos(g + q), 1, Math.sin(g + q)]).paint(S); }
  }
  // Footbridges, 42 m above the river
  for (const o of [-7.3, 7.3]) { t.at(...on(0, o), 46, ...c).paint(W); slab(0, o, 72, 4.2, 39.6, 40.6); slab(0, o, 72, 4.2, 44.2, 45); t.paint([0.1, 0.15, 0.18], FACE.glass); slab(0, o, 72, 3.4, 40.6, 44.2, false); t.paint(B); for (let i = -9; i < 9; i++) for (const k of [-1.95, 1.95]) t.beam(put(i * 4, o + k, i % 2 ? 40.4 : 44.4), put(i * 4 + 4, o + k, i % 2 ? 44.4 : 40.4), 0.3).beam(put(i * 4, o + k, 40.4), put(i * 4, o + k, 44.4), 0.25); }
  // Pavements and blue girders along the road, deeper where the two halves of the middle span hinge
  const n = 46; for (let i = 0; i < n; i++) { const s0 = -E + 2 * E * i / n, s1 = -E + 2 * E * (i + 1) / n, y0 = deck(s0), y1 = deck(s1), low = s => 1.4 + (Math.abs(s) < 31 ? 4.2 * (Math.abs(s) / 31) ** 2 : 0); t.at(...on((s0 + s1) / 2, 0), 20, ...c);
    for (const k of [-1, 1]) { t.paint([0.3, 0.29, 0.27]).beam(put(s0, k * 7, y0 - 0.1), put(s1, k * 7, y1 - 0.1), 3.2, 0.5).paint(B).quad(put(s0, k * 8.7, y0 + 1.2), put(s1, k * 8.7, y1 + 1.2), put(s1, k * 8.7, y1 - low(s1)), put(s0, k * 8.7, y0 - low(s0)), [v[0] * k, 0, v[1] * k]).quad(put(s0, k * 8.5, y0 + 1.2), put(s1, k * 8.5, y1 + 1.2), put(s1, k * 8.5, y1 - low(s1)), put(s0, k * 8.5, y0 - low(s0)), [-v[0] * k, 0, -v[1] * k]).paint(W).beam(put(s0, k * 8.6, y0 + 1.25), put(s1, k * 8.6, y1 + 1.25), 0.4); } }
  // The chains: stiff trusses, low two thirds of the way out
  for (const e of [-1, 1]) for (const k of [-8.2, 8.2]) {
    const s0 = H + 5.2, s1 = E - 3, dip = s0 + (s1 - s0) * 0.66, chain = s => s < dip ? mix(deck(e * dip) + 2.4, 39.5, ((dip - s) / (dip - s0)) ** 1.7) : mix(deck(e * dip) + 2.4, deck(e * s1) + 13, ((s - dip) / (s1 - dip)) ** 1.5), thick = s => 0.5 + 3.6 * Math.sin(Math.PI * Math.min(1, s < dip ? (s - s0) / (dip - s0) : (s - dip) / (s1 - dip))), m = 18;
    for (let i = 0; i < m; i++) { const a = s0 + (s1 - s0) * i / m, b = s0 + (s1 - s0) * (i + 1) / m; t.at(...on(e * a, k), 40, ...c).paint(B).beam(put(e * a, k, chain(a)), put(e * b, k, chain(b)), 0.7).beam(put(e * a, k, chain(a) + thick(a)), put(e * b, k, chain(b) + thick(b)), 0.7).paint(W).beam(put(e * a, k, chain(a) + (i % 2 ? 0 : thick(a))), put(e * b, k, chain(b) + (i % 2 ? thick(b) : 0)), 0.35); if (i) t.beam(put(e * a, k, deck(e * a)), put(e * a, k, chain(a)), 0.22); }
  }
  for (const s of [-E, E]) { const y = deck(s), p = on(s, 0); t.at(...p, 32, ...c).paint(S); for (const k of [-1, 1]) slab(s, k * 8.6, 7.1, 5.6, y - 12, y + 7.5); slab(s, 0, 7.1, 22.4, y + 7.5, y + 14); slab(s, 0, 7.8, 23, y + 13.5, y + 14.2); t.paint(SLATE).roof(...p, A + Math.PI / 2, 20.9, 6.8, y + 14, 6.5, 3); for (const q of [[-3, -10.6], [3, -10.6], [3, 10.6], [-3, 10.6]]) turret(t, ...on(s + q[0], q[1]), 1.5, y - 8, y + 15.5, y + 21, S, SLATE); }
}
/** The London Eye: a wheel 120 m across on two legs that lean out over the river, with 32 cabins. */
function londonEye(t) {
  const c = [562.3, 451.2], y = 69, a = -1.444, R = 60, d = [Math.cos(a), Math.sin(a)], land = [-d[1], d[0]], W = [0.56, 0.58, 0.59], n = 64, P = (q, r, o) => [c[0] + d[0] * r * Math.cos(q) + land[0] * o, y + r * Math.sin(q), c[1] + d[1] * r * Math.cos(q) + land[1] * o]; t.at(...c, 135);
  for (let i = 0; i < n; i++) { const q = i / n * 2 * Math.PI, w = (i + 1) / n * 2 * Math.PI; t.paint(W); for (const o of [-3, 3]) t.beam(P(q, R, o), P(w, R, o), 0.75).beam(P(i % 2 ? q : w, R, o), P(i % 2 ? w : q, R - 4.6, 0), 0.3); t.beam(P(q, R - 4.6, 0), P(w, R - 4.6, 0), 0.8).beam(P(q, R, -3), P(q, R, 3), 0.35); t.paint([0.42, 0.43, 0.44]).beam(P(q, R - 4.6, 0), P(q + (i % 2 ? 0.5 : -0.5), 2, i % 4 < 2 ? 5 : -5), 0.13); }
  for (let i = 0; i < 32; i++) { const p = P((i + 0.5) / 32 * 2 * Math.PI, R + 3.2, 0), g = Math.atan2(land[1], land[0]), k = [[0.4, 1.8], [1.6, 3.4], [2.1, 4.1], [1.6, 3.4], [0.4, 1.8]], h = [-2, -1.3, 0, 1.3, 2]; for (let j = 1; j < 5; j++) t.paint(j < 2 ? W : [0.1, 0.15, 0.18], j < 2 ? FACE.plain : FACE.glass).loft(oval(p[0], p[2], g, 2 * k[j - 1][1], 2 * k[j - 1][0], 10), p[1] + h[j - 1], oval(p[0], p[2], g, 2 * k[j][1], 2 * k[j][0], 10), p[1] + h[j], j > 3); }
  const hub = o => P(0, 0, o), foot = (s, o, h = 0) => [c[0] + d[0] * s + land[0] * o, h, c[1] + d[1] * s + land[1] * o]; t.paint(W).beam(hub(-7), hub(12), 4, 4).beam(hub(-5.6), hub(-4.4), 7, 7).beam(hub(4.4), hub(5.6), 7, 7); for (const s of [-31, 31]) t.beam(foot(s, 38, -4), hub(11), 3, 3); t.paint([0.42, 0.43, 0.44]); for (const s of [-6, -2, 2, 6]) t.beam(foot(s, 62, -2), hub(12), 0.35); t.paint([0.36, 0.35, 0.33]).box(...[0, 2].map(i => foot(0, 6)[i]), a, 74, 9, -6, 5);
}
/** St Paul's Cathedral: a long nave, a dome on a ring of columns, and two towers at the west front. */
function stPauls(t) {
  const x = 2040.6, z = -710.5, a = -0.106, S = PORTLAND, u = [Math.cos(a), Math.sin(a)], on = (p, q) => [x + u[0] * p - u[1] * q, z + u[1] * p + u[0] * q], mid = [x, z], bar = (p, q, w, d, y0, y1, lid) => t.box(...on(p, q), a, w, d, y0, y1, lid);
  t.at(...mid, 40).paint(S); bar(5.5, 0, 121, 36, -8, 30); bar(5.5, 0, 121.8, 36.8, 15, 16); bar(5.5, 0, 122.4, 37.4, 29, 30.4); bar(0, 0, 37, 72, -8, 30); bar(0, 0, 37.8, 72.8, 15, 16); bar(0, 0, 38.4, 73.4, 29, 30.4); t.round(...on(66, 0), 8, -8, 8, 24, 20).paint(LEAD).round(...on(66, 0), 8, 24, 1, 28, 20, 0, false);
  t.roof(...on(5.5, 0), a, 119, 15.7, 30.4, 5).roof(...mid, a + Math.PI / 2, 70, 15.9, 30.4, 5); for (const k of [-1, 1]) t.paint(S).round(...on(0, k * 36), 7.4, -8, 7.4, 15, 20).paint(LEAD).round(...on(0, k * 36), 7.4, 15, 1, 19, 20, 0, false);
  t.paint(PANE, FACE.glass); for (const k of [0, Math.PI]) { for (let p = -47; p < 64; p += 7.4) if (Math.abs(p) > 21) { const o = k ? -p : p; face(t, ...mid, a + k, 18, o, 4, 2.6, 7); face(t, ...mid, a + k, 18, o, 19.5, 2, 5.5); } for (const p of [-13, 13]) { face(t, ...mid, a + k, 36, p, 4, 2.6, 7); face(t, ...mid, a + k, 36, p, 19.5, 2, 5.5); } for (const p of [-31, -24, 24, 31]) face(t, ...mid, a + k + Math.PI / 2, 18.5, p, 4, 2.6, 7); }
  // The dome
  t.at(...mid, 111).paint(S).round(...mid, 21, 30, 20.6, 41, 32).round(...mid, 16.8, 41, 16.8, 53, 32).paint(PANE, FACE.glass); for (let i = 0; i < 32; i++) { const q = (i + 0.5) / 32 * 2 * Math.PI; if (i % 4) face(t, ...mid, q, 16.8, 0, 43, 1.7, 7); }
  t.paint(S); for (let i = 0; i < 32; i++) { const q = i / 32 * 2 * Math.PI; t.round(x + 19.8 * Math.cos(q), z + 19.8 * Math.sin(q), 0.85, 41, 0.75, 52, 6, 0, false); } t.round(...mid, 21, 52, 21, 54, 32).round(...mid, 20.6, 54, 20.6, 55.6, 32).round(...mid, 16.6, 55.6, 16.4, 65, 32).round(...mid, 17.4, 64.4, 17.4, 65.6, 32);
  t.paint(LEAD); dome(t, ...mid, 16.6, 65.6, 20.4, 32); for (let i = 0; i < 32; i++) { const q = i / 32 * 2 * Math.PI, at = k => [x + Math.cos(q) * 16.75 * Math.sqrt(1 - k * k), 65.6 + 20.5 * k, z + Math.sin(q) * 16.75 * Math.sqrt(1 - k * k)]; for (const [k, l] of [[0, 0.35], [0.35, 0.65], [0.65, 0.9]]) t.beam(at(k), at(l), 0.45); }
  t.paint(S).round(...mid, 4.6, 84, 4.6, 86, 16).round(...mid, 2.7, 86, 2.6, 96, 8).round(...mid, 3.4, 95, 3.2, 96.4, 12); for (let i = 0; i < 4; i++) { const q = a + i * Math.PI / 2; t.box(x + 3 * Math.cos(q), z + 3 * Math.sin(q), q, 1.8, 1.6, 86, 95); } t.paint(LEAD); dome(t, ...mid, 2.6, 96.4, 4.6, 12); t.paint(GOLD).round(...mid, 1, 101, 1, 103, 8).box(...mid, a, 0.4, 0.4, 103, 111).box(...mid, a + Math.PI / 2, 3.2, 0.4, 107.4, 108);
  // West front
  const front = [1971.4, -703.2]; t.at(...front, 40, ...mid).paint(S).box(...front, a, 26, 19.2, -8, 30.4).paint(LEAD).roof(...front, a, 26, 19.2, 30.4, 5); const at = (p, q) => [front[0] + u[0] * p - u[1] * q, front[1] + u[1] * p + u[0] * q];
  t.paint([0.4, 0.385, 0.35]).box(...at(-17, 0), a, 12, 36, -8, 1.2).box(...at(-15.4, 0), a, 9, 33, 1.2, 2.5).paint(S); for (const [y0, y1, l, n] of [[2.5, 15, 28, 6], [18.5, 28.5, 19, 4]]) for (let i = 0; i < n; i++) for (const e of [-0.85, 0.85]) t.round(...at(-15.6, (i / (n - 1) - 0.5) * l + e), 0.62, y0, 0.54, y1, 8, 0, false);
  t.box(...at(-13.5, 0), a, 6, 31, 15, 18.5).box(...at(-13.5, 0), a, 6, 22, 28.5, 30.6).box(...at(-13.5, 0), a, 7.2, 23.4, 30.5, 31.2).roof(...at(-13.5, 0), a, 6.6, 22.8, 31.2, 6.8).paint(PANE, FACE.glass); for (const [y, h] of [[3, 9], [19, 7]]) for (const o of [-6, 0, 6]) face(t, ...front, a + Math.PI / 2, 13, o, y, 2.6, h);
  for (const p of [[1961.4, -722.5], [1966, -681.9]]) { t.at(...p, 67, ...mid).paint(S).box(...p, a, 13.8, 13.8, -8, 40).box(...p, a, 14.6, 14.6, 15, 16).box(...p, a, 14.8, 14.8, 29.4, 30.6).box(...p, a, 14.6, 14.6, 39.4, 40.6).round(...p, 4.1, 40.6, 4.1, 52, 12); for (let i = 0; i < 8; i++) { const q = a + (i + 0.5) * Math.PI / 4; t.round(p[0] + 5.6 * Math.cos(q), p[1] + 5.6 * Math.sin(q), 0.6, 40.6, 0.6, 50.5, 6, 0, false); }
    t.round(...p, 6.4, 50.5, 6.4, 52, 16).round(...p, 3.6, 52, 3.4, 57, 8).round(...p, 4.2, 56.6, 4.2, 57.4, 12).paint(LEAD); spire(t, ...p, [[3.8, 57.4], [3.2, 60], [1.6, 62], [1.2, 64]], 12); t.paint(GOLD); spire(t, ...p, [[0.5, 64], [0.9, 65.2], [0.1, 67.4]], 8); }
}
/** The Shard: eight leaning panes of glass that never quite meet at the top. */
function shard(t) {
  const c = [2858, 325], p = [[2888, 330], [2890.6, 316.5], [2874.4, 302], [2855.9, 288.7], [2832.3, 309.5], [2823.3, 335.9], [2841.6, 348.1], [2861.8, 361.6], [2880.2, 349.3]], G = [0.13, 0.165, 0.19], K = 8, n = p.length, at = (q, y, wide = 1) => { const k = 1 - y / 352; return [c[0] + (q[0] - c[0]) * k * wide, y, c[1] + (q[1] - c[1]) * k * wide]; };
  t.at(...c, 310).paint(G, FACE.front).loft(p, -6, p.map(q => { const v = at(q, K); return [v[0], v[2]]; }), K, false); const ring = (y, w) => p.map(q => { const v = at(q, y, w); return [v[0], v[2]]; });
  for (let y = K, i = 0; i < 6; i++) { const top = [60, 115, 170, 215, 245, 262][i]; t.loft(ring(y, 0.965), y, ring(top, 0.965), top, i === 5); y = top; }
  const highs = [300, 276, 309.6, 288, 304, 270, 309.6, 282, 296]; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], y1 = highs[i], out = [(a[0] + b[0]) / 2 - c[0], 0.1, (a[1] + b[1]) / 2 - c[1]]; let was = [at(a, K), at(b, K)]; for (const y of [60, 115, 170, 215, 255, y1]) { const now = [at(a, y), at(b, y)]; t.quad(was[0], was[1], now[1], now[0], out); was = now; } }
  t.paint(STEEL); for (const y of [262, 270, 278, 286]) { const r = ring(y, 0.8); for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; t.beam([a[0], y, a[1]], [b[0], y, b[1]], 0.5); } } for (const q of p) { const a = at(q, 260, 0.8), b = at(q, 298, 0.8); t.beam(a, b, 0.45); }
}
const mix = (a, b, t) => a + (b - a) * t;

/**
 * clear: [x, z, radius] whose plain buildings give way. bridge: a point on the bridge it belongs to, free: where that bridge has no piers, arch: its rise in km and how flat its top is, if the usual guess is wrong, level: that bridge lies flat on the road and has no walls. towers: where a suspension bridge has them. lines: bridges the map data lacks, `wide` in metres. trams: tracks over the bridge, one entry for each way, in the direction of travel, and their stops in metres from the start. plain: ordinary buildings to put instead, [x, z, w, d, angle, height].
 * far, for a whole site: the distance in km from which it is built, if it can be seen from farther than usual.
 */
const SITES = [{ lat: 51.5074, lon: -0.1278, marks: [
  { build: parliament, clear: [[205, 890, 70], [200, 960, 76], [215, 800, 56], [250, 830, 34], [246, 960, 40], [279.5, 780, 13], [250, 1015, 13], [151, 836, 11], [151, 803.4, 5]] }, { build: londonEye, clear: [[565, 451, 34]] }, { build: stPauls, clear: [[2040.6, -710.5, 52], [1967, -702, 26]] }, { build: shard, clear: [[2861, 324, 29]] },
  // The map has the bridge in three pieces, with gaps at the towers
  { build: towerBridge, clear: [[3629, 208, 46], [3666.2, 118.6, 8], [3592.3, 297.4, 8], [3577.2, 337.6, 8], [3682.8, 80.9, 8]], bridge: [3629, 208.3], free: [3629, 208.3, 170], arch: [0.0035, 6], lines: [{ kind: 'trunk', line: [[3692.9, 58], [3682.7, 80.7], [3576.4, 336.4], [3568.7, 353.3]] }] }] },
{ lat: 35.6812, lon: 139.7671, marks: [
  { build: tokyo, clear: [[-1958, 2514, 26]] }, { build: skytree, clear: [[3943.6, -3207.4, 14]] },
  { clear: [[-621, 4858.7, 24], [-91, 5066, 24]], bridge: [-356, 4962], towers: [[-621, 4858.7], [-91, 5066]], arch: [0.045, 5] }] },
{ lat: -22.949, lon: -43.184, marks: [{ build: christ, clear: [] }, { build: sugarloaf, clear: [[1741.6, 759, 12], [1940, 306, 12], [2101, 232, 12], [2813, 57, 12]] }, { build: metropolitan, clear: [[339, -4248, 30]] }, { build: maracana, clear: [[-4735, -4098, 60]] }] },
{ lat: 30.0444, lon: 31.2357, marks: [{ build: cairoTower, clear: [[-1097, -181, 10]] }, { build: mosque, clear: [[2325, 1724, 30], [2288, 1688, 10], [2324, 1692, 6], [2294, 1726, 6]] }] },
{ lat: 29.9765, lon: 31.1313, far: 14, marks: [{ build: giza, clear: [[281, -297, 330], [-54, 57, 330], [-293, 444, 330], [520, -200, 230], [-381, 543, 10], [-289, 542, 10], [-336, 541, 10], [472, -153, 10], [473, -204, 10], [473, -263, 10], [607, 136, 110]] }] },
{ lat: 40.7549, lon: -73.984, marks: [
  { build: empire, clear: [[-140, 718, 15]] }, { build: chrysler, clear: [[730, 367, 42]] }, { build: trade, clear: [[-2461, 4659, 40]] }, { build: liberty, clear: [[-5104, 7300, 40]] }, { build: flatiron, clear: [[-470, 1542, 16]] },
  { build: slim, clear: [[1023, -756, 12], [544, -1106, 8], [250, -1280, 14], [460, 215, 15]] },
  { build: brooklyn, clear: [[-1209.5, 5296.4, 20], [-873.5, 5648.3, 20]], bridge: [-1041, 5472], free: [-1041, 5472, 500], arch: [0.03, 2.6] },
  // Manhattan and Williamsburg Bridge: ordinary suspension bridges, but with their towers where they really stand
  { clear: [[-631.5, 5125, 12], [-458.4, 5536, 12]], bridge: [-545, 5330], towers: [[-631.5, 5125], [-458.4, 5536]] }, { clear: [[774, 4504, 12], [1226, 4686, 12]], bridge: [1000, 4595], towers: [[774, 4504], [1226, 4686]] }] },
{ lat: 48.1435, lon: 17.108, marks: [
  { build: castle, clear: [[-618, 130, 24], [-551, 141, 21], [-575, 162, 18], [-605, 162, 18], [-560, 105, 18], [-590, 110, 18], [-588, 134, 26], [-622, 70, 22]] },
  { build: ufo, clear: [[-253, 738, 30]], bridge: [-258, 580], free: [-258, 600, 172] },
  { build: apollo, clear: [], bridge: [1495, 615], free: [1495, 615, 112] },
  { build: truss, clear: [], bridge: [683, 615], free: [0, 0, 0], lines: [{ kind: 'rail', wide: 7.5, line: [[696.6, 380.6], [670, 843.2], [667.9, 911], [666.2, 1006], [668.1, 1058.4], [668.3, 1141.5], [666.7, 1180.4], [661.4, 1248], [648.5, 1510]] }],      // on over the motorway
    beams: [[695, 419], [671, 811], 17],      // the cross beams of the truss carry the wires
    // line 3 as it runs from Blumentál to Zrkadlový háj, and back
    trams: [{ stops: [141, 425, 739, 1191, 1706, 2401, 3302, 3783, 4183, 4653], line: [[832.4, -1254.1], [821, -1197.4], [794.3, -1075.1], [780.6, -1026.7], [763.2, -988.1], [757.8, -970.5], [747.3, -893.9], [734.2, -813.4], [730.6, -804.2], [719, -785.6], [709.8, -761.2], [672.4, -635.1], [665.2, -615.7], [623.5, -522.6], [614, -508.9], [464.5, -309.9], [420.7, -248.8], [362.4, -138.6], [356.4, -122.6], [353.5, -102.8], [374.3, -4.3], [377.7, 5], [381.8, 12.4], [559.2, 187.9], [661.8, 287.8], [673.9, 305.8], [685.1, 328.8], [689.1, 339], [693.6, 358.1], [694.8, 380.6], [668.2, 843.1], [664.2, 1006.1], [666.1, 1058.6], [665.9, 1143.4], [664.6, 1180.2], [659.8, 1248.1], [645.8, 1530.9], [645.8, 1574.9], [656.1, 1673.5], [656.9, 1705.2], [650.2, 1846.2], [647.7, 1865.7], [642.4, 1891.9], [634, 1915.7], [618.3, 1947.2], [466.6, 2176.1], [416.2, 2254.5], [366.2, 2329.6], [315.3, 2412.7], [258.1, 2501.9], [97.8, 2745.8], [81.8, 2768.9], [63.3, 2803], [53.5, 2829.5], [46, 2856.6], [29.1, 2981.3]] },
      { stops: [72, 537, 945, 1407, 2303, 3004, 3523, 3775, 4283, 4545], line: [[33.4, 2981.6], [42.6, 2906.6], [49.8, 2856.9], [56.5, 2831], [66.6, 2804.8], [75.1, 2788.7], [86.5, 2770], [260.3, 2506.1], [319, 2414.3], [369.5, 2331.5], [621, 1948.6], [637, 1916.8], [645.4, 1892.8], [651, 1866.1], [653.4, 1846.2], [660, 1705.2], [659.3, 1673.4], [649, 1574.8], [649.2, 1531], [662.9, 1248.2], [668.8, 1180.5], [670.7, 1139.7], [670.2, 1058.1], [668.1, 1006.1], [668.4, 956.6], [671.6, 843.2], [698.3, 380.6], [696.6, 357.6], [694.2, 345.4], [688.3, 327.4], [676.9, 304.1], [664.6, 285.6], [544.3, 169.4], [385.6, 11.5], [380.3, 1.7], [377.7, -5.8], [369.4, -43], [368.1, -59.8], [361.7, -96.6], [361.5, -110], [364.9, -131.5], [372.8, -151.5], [425.1, -248.2], [431.4, -258.3], [457, -294.3], [527.6, -389.9], [582.7, -461.9], [625.3, -520.3], [668.1, -614.9], [682.3, -656.6], [719.7, -779], [723.2, -787.2], [735.7, -807.2], [738, -814.1], [742.9, -840.5], [761.2, -970.1], [765.1, -983.7], [784.7, -1027.6], [796.6, -1070.4], [836, -1250.7]] }] },
  { clear: [], bridge: [418, 2255], level: true },      // a road over a stream, crossed by the trams
  { build: cathedral, clear: [[-248.5, 176, 9], [-222, 168, 17], [-197, 160, 13]] }, { build: gate, clear: [[-92, -181, 6]] }, { build: blue, clear: [[648, 17, 13], [636, 17, 8]] },
  { build: radio, clear: [[441, -1169, 72], [433, -1177, 30], [462, -1202, 45], [391, -1167, 35]] }, { build: kamzik, clear: [[-985, -4345, 14]] },
  // National Bank and CBC: the plain data stretches the whole plot to the height of the tower
  { clear: [[533, -1109, 20], [516, -1075, 8], [501, -1072, 6]], plain: [[515.9, -1075.4, 33.8, 33.8, 2.16, 111.6], [520.9, -1097.1, 119, 56, 1.99, 14], [537.6, -1117.4, 21.6, 64.4, 0.56, 28], [501.1, -1071.8, 42.3, 15.3, 1.34, 35]] },
  { clear: [[1283, -492, 12], [1271, -464, 6]], plain: [[1270.6, -463.8, 21.4, 21.4, 0.21, 91], [1283.4, -492.3, 90, 43, 1.78, 25]] }] }];

/** The landmarks within reach of a city measured from lat, lon, placed on its map. */
export function landmarks(lat, lon) {
  return SITES.flatMap(s => {
    const [X, Z] = toLocal(lat, lon, s.lat, s.lon); if (Math.hypot(X, Z) > (s.far ?? 9)) return [];
    return s.marks.map(q => ({ x: X + (q.bridge?.[0] ?? 0) * M, z: Z + (q.bridge?.[1] ?? 0) * M, bridge: !!q.bridge, level: q.level, arch: q.arch, towers: q.towers?.map(p => [X + p[0] * M, Z + p[1] * M]), free: q.free && [X + q.free[0] * M, Z + q.free[1] * M, q.free[2] * M], clear: q.clear.map(c => [X + c[0] * M, Z + c[1] * M, c[2] * M]), lines: q.lines?.map(l => ({ ...l, wide: l.wide && l.wide * M, line: l.line.map(p => [X + p[0] * M, Z + p[1] * M]) })), beams: q.beams && [[X + q.beams[0][0] * M, Z + q.beams[0][1] * M], [X + q.beams[1][0] * M, Z + q.beams[1][1] * M], q.beams[2]], trams: q.trams?.map(l => ({ stops: l.stops.map(s => s * M), line: l.line.map(p => [X + p[0] * M, Z + p[1] * M]) })), plain: (q.plain ?? []).map(([x, z, w, d, a, h]) => ({ x: X + x * M, z: Z + z * M, w: w * M, d: d * M, a, h: h * M })), build: (m, env) => q.build?.(tools(m, X, Z, env)) }));
  });
}
/** Tram tracks on the ground as lines of [x, z] in km from (x0, z0), without the part on a bridge. */
export function tracks(lat, lon, x0 = 0, z0 = 0) {
  const out = [], over = (l, x, z) => l.some(([X, Z], i) => { if (!i) return false; const [a, b] = l[i - 1], u = X - a, v = Z - b, n = Math.hypot(u, v), t = ((x - a) * u + (z - b) * v) / (n * n); return t > 0 && t < 1 && Math.abs((x - a) * v - (z - b) * u) / n < 0.005; });
  for (const q of landmarks(lat, lon)) for (const { line } of q.trams ?? []) {
    let part = null;
    line.forEach(([X, Z], i) => { const [a, b] = line[Math.max(0, i - 1)], n = Math.max(1, Math.ceil(Math.hypot(X - a, Z - b) / 0.01)); for (let k = i ? 1 : n; k <= n; k++) { const x = a + (X - a) * k / n, z = b + (Z - b) * k / n; if (q.lines?.some(l => over(l.line, x, z))) part = null; else { if (!part) out.push(part = []); part.push([x - x0, z - z0]); } } });
  }
  return out;
}
/** Plain buildings, without those a landmark stands in for. bare: the landmarks are there already. */
export function spared(buildings, { lat, lon, bare }) {
  const marks = landmarks(lat, lon), zones = marks.flatMap(q => q.clear); return zones.length ? (bare ? [] : marks.flatMap(q => q.plain)).concat(buildings.filter(b => !zones.some(c => (b.x - c[0]) ** 2 + (b.z - c[1]) ** 2 < c[2] ** 2))) : buildings;
}
