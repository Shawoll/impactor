// The trees close to someone standing on the ground: a trunk, branches and clusters of leaves, all in a unit of one tree height.
// Farther away a simple crown is enough (treeGeometry in scene.js). Shapes are invented.
import { mulberry } from './decode.js';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function maker() {
  const position = [], normal = [], leaf = [], index = [];   // leaf: place on the card -1..1 twice, a random number, kind: 0 bark, 1 leaves, 2 needles; the fraction says how deep in the crown it is
  const put = (p, n, l) => { position.push(...p); normal.push(...n); leaf.push(...l); return position.length / 3 - 1; };
  /** A tapering, bending limb through the given [point, radius] pairs. */
  const limb = (line, sides) => {
    let last = null; line.forEach(([p, r], i) => {
      const way = unit(add(line[Math.min(i + 1, line.length - 1)][0], line[Math.max(i - 1, 0)][0], -1)), u = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(way, u), k = position.length / 3;
      for (let s = 0; s < sides; s++) { const a = s / sides * 2 * Math.PI, n = add(u.map(x => x * Math.cos(a)), v, Math.sin(a)); put(add(p, n, r), n, [s / sides, p[1], 0, 0]); }
      if (last !== null) for (let s = 0; s < sides; s++) { const t = (s + 1) % sides; index.push(last + s, k + s, last + t, last + t, k + s, k + t); } last = k;
    });
  };
  /** A flat card with leaves cut out of it. */
  const card = (c, u, v, n, seed, kind) => { const k = put(add(add(c, u, -1), v, -1), n, [-1, -1, seed, kind]); put(add(add(c, u), v, -1), n, [1, -1, seed, kind]); put(add(add(c, u), v), n, [1, 1, seed, kind]); put(add(add(c, u, -1), v), n, [-1, 1, seed, kind]); index.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  return { limb, card, done: () => ({ position: new Float32Array(position), normal: new Float32Array(normal), leaf: new Float32Array(leaf), index }) };
}

/** A broad crown: branches reach into lumps of leaves. */
export function broadTree(cards = 104) {
  const r = mulberry(5), m = maker(), lumps = [], N = 11, mid = [0, 0.6, 0];
  for (let i = 0; i < N; i++) { const y = 1 - (i + 0.5) / N * 1.75, a = i * 2.4 + r() * 0.5, q = Math.sqrt(Math.max(0, 1 - y * y)); lumps.push({ c: [Math.cos(a) * q * 0.24, 0.6 + y * 0.24, Math.sin(a) * q * 0.24], r: 0.15 + 0.06 * r() }); }
  m.limb([[[0, -0.03, 0], 0.036], [[0.006, 0.05, 0.003], 0.025], [[-0.004, 0.26, 0.008], 0.019], [[0.01, 0.48, -0.006], 0.012], [[0.004, 0.76, 0.01], 0.003]], 6);
  for (let i = 1; i < N; i++) { const { c } = lumps[i], y = 0.24 + 0.26 * r(), from = [0, y, 0]; m.limb([[from, 0.0105], [add(add(from, add(c, from, -1), 0.5), [0, 0.035, 0]), 0.0065], [c, 0.002]], 3); }
  for (let i = 0; i < cards; i++) {
    const { c, r: R } = lumps[i % N], z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z), out = [Math.cos(a) * q, z * 0.8 + 0.12, Math.sin(a) * q], p = add(c, out, R * (0.45 + 0.55 * r())), n = unit(add(unit(add(p, mid, -1)), unit(out), 0.7));
    // Cards lie roughly on the surface of the lump, tipped at random
    const face = unit(add(n, [r() - 0.5, r() - 0.5, r() - 0.5], 1.5)), u = unit(cross(face, [0.1, 1, 0.05])), v = cross(face, u), s = 0.085 + 0.045 * r(), deep = Math.min(0.9, Math.max(0, 1 - Math.hypot((p[0] - mid[0]) / 0.45, (p[1] - mid[1]) / 0.42, (p[2] - mid[2]) / 0.45)));
    m.card(p, u.map(x => x * s), v.map(x => x * s), n, r(), 1 + deep);
  }
  return m.done();
}

/** A conifer: drooping boughs in rings, shorter towards the top. */
export function firTree(rings = 13) {
  const r = mulberry(9), m = maker();
  m.limb([[[0, -0.03, 0], 0.03], [[0, 0.05, 0], 0.021], [[0.003, 0.5, 0], 0.012], [[0, 0.99, 0], 0.002]], 5);
  for (let i = 0; i < rings; i++) {
    const t = i / rings, y = 0.13 + 0.83 * t ** 0.93, reach = 0.25 * (1 - t) ** 0.85 + 0.025, n = i > rings * 0.7 ? 5 : 8;
    for (let j = 0; j < n; j++) {
      const a = j / n * 6.283 + i * 1.7 + r() * 0.4, len = reach * (0.8 + 0.4 * r()), droop = 0.42 - 0.5 * t + 0.2 * (r() - 0.5), way = unit([Math.cos(a), -droop, Math.sin(a)]), side = unit(cross(way, [0, 1, 0])), roll = (r() - 0.5) * 0.9, u = unit(add(side, [0, 1, 0], roll)), top = unit(cross(u, way)), up = top[1] < 0 ? top.map(x => -x) : top;
      m.card(add([0, y, 0], way, len * 0.5), u.map(x => x * len * 0.42), way.map(x => x * len * 0.5), unit(add(up, [Math.cos(a), 0.1, Math.sin(a)], 0.9)), r(), 2 + 0.35 * r());
    }
  }
  for (let j = 0; j < 3; j++) { const a = j * 1.05; m.card([0, 0.96, 0], [Math.cos(a) * 0.022, 0, Math.sin(a) * 0.022], [0, 0.05, 0], unit([-Math.sin(a), 0.4, Math.cos(a)]), r(), 2); }
  return m.done();
}
