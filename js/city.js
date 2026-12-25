// Turns plain footprints into something that reads as a city: setbacks, roof plant, spires, gabled houses. Bridges and landmarks: structures.js.
import { structures, both, shifted } from './structures.js';
import { spared } from './landmarks.js';
const hash = (x, z, k = 0) => { const s = Math.sin(x * 9170.1 + z * 31171.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
export const KIND = { block: 0, house: 1, bridge: 2, roof: 3, trim: 4 };
/** Into how many shares a city is divided, so distant views and slow graphics can draw only its bigger buildings. */
export const SHARES = 40;
const NONE = 1e6;      // the number of whatever leaves no ruin of its own
/** How a region builds: share of pitched roofs, and how much of its plaster is painted or sand-coloured. */
export const styleOf = (lat, lon) => ({ ...region(lat, lon), lat, lon });      // lat, lon: where the city is measured from
function region(lat, lon) {
  if (lat > 35 && lat < 71 && lon > -11 && lon < 45) return { pitch: 0.8, paint: 0.85, sand: 0 };
  if (lat > 10 && lat < 38 && lon > -18 && lon < 62) return { pitch: 0, paint: 0.1, sand: 0.9 };
  if (lat > 30 && lat < 46 && lon > 128 && lon < 146) return { pitch: 0.45, paint: 0.2, sand: 0.05 };
  if (lat < 24 && lon < -34) return { pitch: 0.3, paint: 0.75, sand: 0.15 };
  return { pitch: 0.3, paint: 0.25, sand: 0.05 };
}

/** How much of its footprint a building offers to stand on at full height: 0 under a pitched roof, less than 1 on a stepped tower. Repeats the choices in `dress`. */
export function roofOf({ x, z, w, d, h }, style) {
  const r = hash(x, z), q = hash(x, z, 1), thin = Math.min(w, d), L = Math.max(w, d);
  if (h < 0.0125 && w * d < 0.00042 && !(style.pitch === 0 && r < 0.9)) return 0;
  if (q < style.pitch && (h < 0.027 && thin < 0.021 && thin > 0.004 && L < 0.09 || h > 0.009 && h < 0.032 && thin > 0.042 && L < 0.16 && r < 0.6)) return 0;
  return h > 0.045 && thin > 0.014 && r < 0.62 ? (0.78 + 0.12 * q) * (0.68 + 0.16 * r) : 1;
}
/**
 * buildings: [{x, z, w, d, a, h}] in km, biggest first. Returns instance arrays for boxes and houses, and `works`, one mesh of bridges and landmarks.
 * near: { x, z, reach } of someone on the ground; buildings around them get solid balconies and cornices.
 */
export function dress(buildings, bridges = [], ground = () => 0, style = { pitch: 0.3, lat: 0, lon: 0 }, near = null) {
  buildings = spared(buildings, style);
  const boxes = [], houses = [], trims = [], ruins = []; let own = 0, mine = NONE;      // own: the fraction of `kind` tells the shader how wide the windows are spaced (below 0.2) and whether there are balconies (0.2 more)
  const put = (list, b, w, h, d, lift, total, kind, base) => list.push([b.x, b.z, w, h, d, b.a, base, lift, total, kind < 2 ? kind + own : kind, mine]);
  /** The box or house put last is what a ruin is made from. Its number goes to all its parts, so they vanish together. */
  const wreck = list => { if (mine < NONE) ruins.push(list[list.length - 1]); }, next = () => { mine = ruins.length; };
  /** The storeys and bays here repeat what buildingFrag draws; change both together. */
  const adorn = (b, w, h, d, base) => {
    put(trims, b, w + 0.0006, 0.0004, d + 0.0006, h - 0.0007, h, KIND.trim, base); if (own < 0.2) return;
    const low = h > 0.009 ? 0.0042 : 0, n = Math.max(1, Math.floor((h - low) / 0.0032 + 0.4)), storey = (h - low) / n, W = Math.max(w, d), D = Math.min(w, d), wide = w >= d, m = Math.max(1, Math.floor(W / (0.0026 + 0.0015 * (own - 0.2) / 0.19) + 0.5)), bay = W / m, c = Math.cos(b.a), s = Math.sin(b.a);
    for (const side of [-1, 1]) for (let i = 1; i < m; i += 2) for (let j = low ? 0 : 1; j < n; j++) {
      const along = (i + 0.5) * bay - W / 2, out = side * (D / 2 + 0.0006), u = wide ? along : out, v = wide ? out : along;
      put(trims, { x: b.x + u * c - v * s, z: b.z + u * s + v * c, a: b.a }, wide ? bay * 0.84 : 0.0012, 0.00105, wide ? 0.0012 : bay * 0.84, low + j * storey, h, KIND.trim, base);
    }
  };
  const cuts = new Uint32Array(SHARES * 2 + 2); let done = 0, step = 0;      // how many boxes and houses the first so many shares of the buildings take: walls and their roof are in different lists and must be cut together
  const mark = () => { while (step <= SHARES && done >= step / SHARES * buildings.length) { cuts[step * 2] = boxes.length; cuts[step * 2 + 1] = houses.length; step++; } };
  for (const b of buildings) {
    mark(); done++; next(); const { w, d, h } = b, base = ground(b.x, b.z), r = hash(b.x, b.z), q = hash(b.x, b.z, 1), thin = Math.min(w, d);
    own = 0.19 * hash(b.x, b.z, 2) + (h > 0.012 && h < 0.07 && hash(b.x, b.z, 3) < 0.3 ? 0.2 : 0); const fine = near && Math.hypot(b.x - near.x, b.z - near.z) < near.reach && trims.length < 9000;
    const long = w >= d ? b : { x: b.x, z: b.z, a: b.a + Math.PI / 2 }, L = Math.max(w, d), central = b.x * b.x + b.z * b.z < 2.6;   // ridges run along the longer side
    const chimney = top => { if ((central || fine) && q > 0.35) { const u = (r - 0.5) * L * 0.7, v = thin * 0.14; put(boxes, { x: b.x + u * Math.cos(long.a) - v * Math.sin(long.a), z: b.z + u * Math.sin(long.a) + v * Math.cos(long.a), a: long.a }, 0.0011, 0.0024, 0.0008, top, top, KIND.bridge, base); } };
    if (h < 0.0125 && w * d < 0.00042 && !(style.pitch === 0 && r < 0.9)) { const H = h * 1.12 + 0.0012; put(houses, long, L, H, thin, 0, h, KIND.house, base); wreck(houses); chimney(H * 0.78); continue; }
    if (h < 0.027 && thin < 0.021 && thin > 0.004 && L < 0.09 && q < style.pitch) {       // plastered town house under a tiled roof
      const up = Math.min(thin * 0.42, 0.0062); put(boxes, b, w, h, d, 0, h, 0, base); wreck(boxes); put(houses, long, L * 1.012, up, thin * 1.04, h, h, KIND.roof, base); chimney(h + up * 0.45); if (fine) adorn(b, w, h, d, base); continue;
    }
    if (h > 0.009 && h < 0.032 && thin > 0.042 && L < 0.16 && r < 0.6) {                      // a block round a courtyard
      const m = 0.0135, c = Math.cos(b.a), s = Math.sin(b.a), wing = (u, v, W, D) => { const p = { x: b.x + u * c - v * s, z: b.z + u * s + v * c, a: b.a }; next(); put(boxes, p, W, h, D, 0, h, 0, base); wreck(boxes); if (q < style.pitch) put(houses, W >= D ? p : { ...p, a: p.a + Math.PI / 2 }, Math.max(W, D), 0.005, Math.min(W, D) * 1.04, h, h, KIND.roof, base); };
      wing(0, (d - m) / 2, w, m); wing(0, (m - d) / 2, w, m); wing((w - m) / 2, 0, m, d - 2 * m); wing((m - w) / 2, 0, m, d - 2 * m); continue;
    }
    if (h > 0.045 && thin > 0.014) {
      if (r < 0.62) {                                                    // stepped tower
        const a = 0.16 + 0.2 * q, c = a + (1 - a) * (0.55 + 0.25 * r), n1 = 0.78 + 0.12 * q, n2 = n1 * (0.68 + 0.16 * r);
        put(boxes, b, w, h * a, d, 0, h, 0, base); wreck(boxes); put(boxes, b, w * n1, h * (c - a), d * n1, h * a, h, 0, base); put(boxes, b, w * n2, h * (1 - c), d * n2, h * c, h, 0, base);
      } else { put(boxes, b, w, h, d, 0, h, 0, base); wreck(boxes); put(boxes, b, w * 0.5, 0.005, d * 0.5, h, h, 0, base); }
      if (h > 0.17 && q > 0.45) put(boxes, b, thin * 0.07, h * 0.16, thin * 0.07, h, h, KIND.bridge, base);
    } else {
      put(boxes, b, w, h, d, 0, h, 0, base); wreck(boxes);
      if (fine && h > 0.006) adorn(b, w, h, d, base);
      if (h > 0.018 && q > 0.4) put(boxes, b, w * (0.25 + 0.2 * r), 0.0035, d * (0.3 + 0.2 * q), h, h, 0, base);
    }
  }
  mark(); if (trims.length) for (let i = 0; i <= SHARES; i++) cuts[i * 2] += trims.length;
  // Seen from the air the ruins count from ground zero outwards, so those the crater swallows can be skipped; for someone on the ground they keep the order of the list
  if (!near) { const to = []; ruins.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]).forEach((r, i) => { to[r[10]] = i; }); for (const list of [boxes, houses]) for (const r of list) if (r[10] < NONE) r[10] = to[r[10]]; }
  return { boxes: pack(trims.length ? trims.concat(boxes) : boxes), houses: pack(houses), ruins: pack(ruins), works: structures(bridges, ground, style), cuts };      // the nearest first: slow graphics draw only the start of the list
}

const FIELDS = { iPos: 2, iSize: 3, iMisc: 4, iAng: 1, iRuin: 1 };
/** The same city measured from another point (x, z): nothing is rebuilt, only moved, and the ruins are numbered outwards from there. */
export function moved({ boxes, houses, ruins, works, cuts }, x, z) {
  const shift = p => { const iPos = p.iPos.slice(); for (let i = 0; i < p.n; i++) { iPos[i * 2] -= x; iPos[i * 2 + 1] -= z; } return { ...p, iPos }; };
  const r = shift(ruins), far = new Float32Array(r.n), order = new Uint32Array(r.n), to = new Float32Array(r.n), out = { n: r.n };
  for (let i = 0; i < r.n; i++) { far[i] = Math.hypot(r.iPos[i * 2], r.iPos[i * 2 + 1]); order[i] = i; } order.sort((a, b) => far[a] - far[b]);
  for (const k in FIELDS) { const s = FIELDS[k], a = out[k] = new Float32Array(r.n * s); order.forEach((from, i) => { for (let j = 0; j < s; j++) a[i * s + j] = r[k][from * s + j]; }); }
  order.forEach((from, i) => { to[r.iRuin[from]] = i; out.iRuin[i] = i; }); const number = p => ({ ...p, iRuin: p.iRuin.map(v => v < NONE ? to[v] : v) });
  return { boxes: number(shift(boxes)), houses: number(shift(houses)), ruins: out, works: works && { ...shift(works), decks: shifted(works.decks, x, z) }, cuts };
}
/** Two cities in one. Both keep their order, big buildings first, because distant views stop early. */
export function joined(a, b) {
  const cuts = a.cuts.map((v, i) => v + b.cuts[i]);
  /** Share by share, so a cut through the whole is a cut through both. The ruins have no shares and are mixed evenly. */
  const zip = (p, q, add, list) => {
    const n = p.n + q.n, out = { n }; let k = 0; for (const k in FIELDS) out[k] = new Float32Array(n * FIELDS[k]);
    for (let i = 0, j = 0, at = 0; at < n; at++) { if (list !== undefined) while (k < SHARES && at >= cuts[k * 2 + list]) k++; const first = j >= q.n || (i < p.n && (list === undefined ? i * q.n <= j * p.n : i < a.cuts[k * 2 + list] || j >= b.cuts[k * 2 + list])), [src, m] = first ? [p, i++] : [q, j++]; for (const k in FIELDS) { const s = FIELDS[k]; for (let c = 0; c < s; c++) out[k][at * s + c] = src[k][m * s + c]; if (k === 'iRuin' && !first && out[k][at] < NONE) out[k][at] += add; } }
    return out;
  };
  return { boxes: zip(a.boxes, b.boxes, a.ruins.n, 0), houses: zip(a.houses, b.houses, a.ruins.n, 1), cuts, ruins: zip(a.ruins, b.ruins, a.ruins.n), works: a.works && b.works ? both(a.works, b.works) : a.works ?? b.works };
}

function pack(rows) {
  const n = rows.length, o = { n, iPos: new Float32Array(n * 2), iSize: new Float32Array(n * 3), iMisc: new Float32Array(n * 4), iAng: new Float32Array(n), iRuin: new Float32Array(n) };
  rows.forEach((r, i) => { o.iPos.set([r[0], r[1]], i * 2); o.iSize.set([r[2], r[3], r[4]], i * 3); o.iAng[i] = r[5]; o.iMisc.set([r[6], r[7], r[8], r[9]], i * 4); o.iRuin[i] = r[10]; });
  return o;
}
