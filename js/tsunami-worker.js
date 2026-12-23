// How long a tsunami takes to every point of the sea: waves run at the square root of (gravity x depth),
// so this finds the quickest way through the real ocean depths. Shortest paths on a half-degree grid.
const W = 720, H = 360, RAD = Math.PI / 180, CELL = 6371 * RAD * 180 / H;
onmessage = ({ data: { km, w, h, lat, lon, start } }) => {
  const speed = new Float32Array(W * H);                      // km/s, 0 on land
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let sea = 0, deep = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const v = km[Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i)]; if (v < -0.01) { sea++; deep -= v; } }
    if (sea > 1) speed[y * W + x] = Math.sqrt(9.81 * Math.max(0.02, deep / sea) / 1000);
  }
  const T = new Float32Array(W * H).fill(1e9), heap = [], key = [];
  const push = (i, t) => { let k = heap.length; heap.push(i); key.push(t); while (k) { const p = (k - 1) >> 1; if (key[p] <= t) break; heap[k] = heap[p]; key[k] = key[p]; k = p; } heap[k] = i; key[k] = t; };
  const pop = () => { const top = heap[0], i = heap.pop(), t = key.pop(), n = heap.length; if (n) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && key[c + 1] < key[c]) c++; if (key[c] >= t) break; heap[k] = heap[c]; key[k] = key[c]; k = c; } heap[k] = i; key[k] = t; } return top; };
  const sx = ((lon + 180) / 360 * W + W) % W | 0, sy = Math.min(H - 1, (90 - lat) / 180 * H | 0);
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const y = sy + j, x = (sx + i + W) % W, k = y * W + x; if (y < 0 || y >= H || !speed[k]) continue; const d = Math.hypot(j, i * Math.cos((90 - (y + 0.5) / 2) * RAD)) * CELL, t = Math.max(0, d / speed[k] - start); if (t < T[k]) { T[k] = t; push(k, t); } }
  const near = []; for (const [a, b] of [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]]) for (const [p, q] of [[a, b], [-a, b], [a, -b], [-a, -b]]) near.push([p, q]);
  const done = new Uint8Array(W * H);
  while (heap.length) {
    const k = pop(); if (done[k]) continue; done[k] = 1; const y = k / W | 0, x = k % W, c = Math.cos((90 - (y + 0.5) / 2) * RAD);
    for (const [i, j] of near) {
      const v = y + j; if (v < 0 || v >= H) continue; const m = v * W + (x + i + W) % W; if (done[m] || !speed[m]) continue;
      if (Math.abs(i) + Math.abs(j) > 1) { const a = Math.round(y + j / 2), b = (Math.round(x + i / 2) + W) % W; if (!speed[a * W + b]) continue; }   // no short cuts across land
      const t = T[k] + Math.hypot(i * c, j) * CELL * 2 / (speed[k] + speed[m]); if (t < T[m]) { T[m] = t; push(m, t); }
    }
  }
  // Carry the times a little way onto land, so that the picture has clean edges at the coast
  const out = T.slice(); for (let pass = 0; pass < 3; pass++) { const from = out.slice(); for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) { const k = y * W + x; if (from[k] < 1e8) continue; let s = 1e9; for (const [i, j] of near.slice(0, 12)) { const v = y + Math.sign(j); s = Math.min(s, from[v * W + (x + Math.sign(i) + W) % W]); } if (s < 1e8) out[k] = s; } }
  postMessage({ sea: T, all: out, W, H }, [T.buffer, out.buffer]);
};
