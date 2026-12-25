// The shapes of trams, and of cars near someone standing on the ground, in metres: x forward, y up from the road. Cars farther away are two boxes (scene.js). Shapes are invented.

function maker() {
  const pos = [], nor = [], part = [];
  const tri = (a, b, c, mid, k) => {
    const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n); if (l < 1e-9) return;
    const out = n.reduce((s, w, i) => s + w * ((a[i] + b[i] + c[i]) / 3 - mid[i]), 0) < 0; n = n.map(w => (out ? -w : w) / l); for (const p of out ? [a, c, b] : [a, b, c]) { pos.push(...p); nor.push(...n); part.push(k); }
  };
  const quad = (a, b, c, d, mid, k) => { tri(a, b, c, mid, k); tri(a, c, d, mid, k); };
  /** Skin over cross-sections [x, bottom, top, half width at the bottom, half width at the top]. */
  const hull = (rows, kinds) => {
    const at = ([x, lo, hi, w, t]) => [[x, lo, -w], [x, lo, w], [x, hi, t], [x, hi, -t]], ys = rows.flatMap(r => [r[1], r[2]]), mid = [(rows[0][0] + rows[rows.length - 1][0]) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 0];
    rows.forEach((r, i) => { if (!i) return; const a = at(rows[i - 1]), b = at(r), m = [(r[0] + rows[i - 1][0]) / 2, (r[1] + r[2] + rows[i - 1][1] + rows[i - 1][2]) / 4, 0]; for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; quad(a[j], a[k], b[k], b[j], m, kinds(i, j)); } });
    quad(...at(rows[0]), mid, kinds(0, 0)); quad(...at(rows[rows.length - 1]), mid, kinds(rows.length, 0));
  };
  const wheel = (x, z, r, wide) => { const N = 10, s = Math.sign(z), ring = w => Array.from({ length: N }, (_, i) => [x + r * Math.cos(i / N * 2 * Math.PI), r + r * Math.sin(i / N * 2 * Math.PI), z + s * w]), a = ring(-wide / 2), b = ring(wide / 2); for (let i = 0; i < N; i++) { const j = (i + 1) % N; quad(a[i], a[j], b[j], b[i], [x, r, z], 2); tri([x, r, z + s * wide / 2], b[i], b[j], [x, r, z], 3); } };
  return { hull, wheel, done: () => ({ position: new Float32Array(pos), normal: new Float32Array(nor), part: new Float32Array(part) }) };
}

/** part: 0 paint, 1 glass, 2 tyre, 3 the face of a wheel. */
export function carShape() {
  const m = maker();
  m.hull([[2.2, 0.36, 0.6, 0.7, 0.66], [2.06, 0.24, 0.72, 0.84, 0.78], [1.0, 0.2, 0.92, 0.9, 0.84], [-1.5, 0.2, 0.98, 0.9, 0.84], [-2.08, 0.27, 0.95, 0.85, 0.78], [-2.2, 0.42, 0.84, 0.76, 0.72]], () => 0);
  m.hull([[1.02, 0.9, 0.925, 0.8, 0.79], [0.3, 0.92, 1.42, 0.83, 0.63], [-0.9, 0.95, 1.45, 0.83, 0.63], [-1.75, 0.95, 0.985, 0.8, 0.76]], (i, j) => i === 2 && j === 2 ? 0 : 1);
  for (const x of [1.36, -1.32]) for (const z of [0.8, -0.8]) m.wheel(x, z, 0.32, 0.22); return m.done();
}
export function vanShape() {
  const m = maker();
  m.hull([[2.9, 0.4, 0.95, 0.86, 0.82], [2.72, 0.28, 1.15, 0.96, 0.92], [2.05, 0.26, 1.35, 1.0, 0.95], [1.35, 0.26, 2.3, 1.0, 0.88], [-2.85, 0.26, 2.42, 1.0, 0.9], [-2.95, 0.4, 2.3, 0.97, 0.88]], (i, j) => i === 3 && j === 2 ? 1 : 0);
  for (const x of [1.9, -1.8]) for (const z of [0.9, -0.9]) m.wheel(x, z, 0.36, 0.24); return m.done();
}
/** One piece of a tram, 6.5 m long. first: with a cab in front. part: 0 paint, 1 windscreen, 2 the bellows between two pieces, 3 what stands on the roof, 4 the pantograph (one piece per tram has it). */
export function tramShape(first) {
  const m = maker();
  if (first) m.hull([[3.2, 0.32, 1.15, 0.82, 0.95], [2.85, 0.2, 2.1, 1.08, 1.08], [2.2, 0.2, 3.35, 1.25, 1.05], [-3.05, 0.2, 3.4, 1.25, 1.16]], (i, j) => i < 3 && j === 2 ? 1 : 0); else m.hull([[3.05, 0.2, 3.4, 1.25, 1.16], [-3.05, 0.2, 3.4, 1.25, 1.16]], () => 0);
  for (const s of first ? [-1] : [-1, 1]) m.hull([[s * 3.05, 0.4, 3.2, 1.08, 1.02], [s * 3.26, 0.4, 3.2, 1.08, 1.02]], () => 2);
  m.hull([[first ? 1.2 : 2.3, 3.38, 3.68, 0.85, 0.75], [-2.3, 3.38, 3.68, 0.85, 0.75]], () => 3);
  if (!first) { for (const [x, y, X, Y] of [[1.3, 3.7, -0.2, 4.3], [-0.2, 4.3, 0.9, 5.2]]) m.hull([[x, y, y + 0.07, 0.04, 0.04], [X, Y, Y + 0.07, 0.04, 0.04]], () => 4); m.hull([[1.05, 5.22, 5.3, 0.85, 0.7], [0.75, 5.22, 5.3, 0.85, 0.7]], () => 4); }
  return m.done();
}
