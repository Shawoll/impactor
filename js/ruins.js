// What is left of a building close by: four broken walls with a thickness, a heap of rubble in and around them, and blocks lying on it.
// Everything is in units of the building; ruinVert gives it size, height and damage. Farther away a mound is enough (buildingVert). Shapes are invented.

export const RUIN = { wall: 0, heap: 1, block: 2 };
/** Columns along one wall, and points around the whole building. ruinVert repeats the second. */
const M = 10, AROUND = M * 4;

/** aPart: what it is, which point around the building or which block, 1 on the inner side of a wall. */
export function ruinShape(grid = 9, blocks = 14) {
  const position = [], normal = [], part = [], index = [];
  const put = (p, n, q) => { position.push(...p); normal.push(...n); part.push(...q); return position.length / 3 - 1; };
  const quad = (a, b, c, d) => index.push(a, b, c, a, c, d);
  // Around the building, anticlockwise from above
  const sides = [[[-.5, .5], [1, 0], [0, 1]], [[.5, .5], [0, -1], [1, 0]], [[.5, -.5], [-1, 0], [0, -1]], [[-.5, -.5], [0, 1], [-1, 0]]];
  sides.forEach(([[x0, z0], [dx, dz], [nx, nz]], s) => {
    for (let j = 0; j < M; j++) {
      const at = (i, y, inner, n) => put([x0 + dx * i / M, y, z0 + dz * i / M], n, [RUIN.wall, (s * M + i) % AROUND, inner]), out = [nx, 0, nz], back = [-nx, 0, -nz], up = [nx * 0.01, 1, nz * 0.01];
      quad(at(j, 0, 0, out), at(j + 1, 0, 0, out), at(j + 1, 1, 0, out), at(j, 1, 0, out));
      quad(at(j + 1, 0, 1, back), at(j, 0, 1, back), at(j, 1, 1, back), at(j + 1, 1, 1, back));
      quad(at(j, 1, 0, up), at(j + 1, 1, 0, up), at(j + 1, 1, 1, up), at(j, 1, 1, up));
    }
  });
  const first = position.length / 3;
  for (let i = 0; i <= grid; i++) for (let j = 0; j <= grid; j++) put([i / grid * 2 - 1, 0, j / grid * 2 - 1], [0, 1, 0], [RUIN.heap, 0, 0]);
  for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) { const a = first + i * (grid + 1) + j; quad(a, a + 1, a + grid + 2, a + grid + 1); }
  for (let b = 0; b < blocks; b++) for (const k of [0, 1, 2]) for (const s of [-1, 1]) {
    const n = [0, 0, 0], u = (k + 1) % 3, v = (k + 2) % 3; n[k] = s;
    const at = (p, q) => { const w = [0, 0, 0]; w[k] = s * 0.5; w[u] = p * 0.5 * s; w[v] = q * 0.5; return put(w, n, [RUIN.block, b, 0]); };
    quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1));
  }
  return { position: new Float32Array(position), normal: new Float32Array(normal), part: new Float32Array(part), index };
}
