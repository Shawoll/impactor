// Fetches and unpacks OpenStreetMap building tiles off the main thread.
import { cityFromTile, WIDTH, UNIT } from './mvt.js';
import { tileXY, toLatLon } from './geo.js';

let source = null;
async function template() {
  source ??= fetch('https://tiles.openfreemap.org/planet', { signal: AbortSignal.timeout?.(8000) }).then(r => { if (!r.ok) throw new Error(`OpenFreeMap: HTTP ${r.status}`); return r.json(); }).then(j => j.tiles[0]);
  try { return await source; } catch (e) { source = null; throw e; }
}
/** Everything within `reach` km of local point (cx, cz), in km around lat0, lon0. */
export async function cityAround({ lat0, lon0, cx = 0, cz = 0, reach = 3, cap = 45000 }) {
  const url = await template(), z = 14, n = 2 ** z, want = new Map(), step = 0.6;
  for (let x = -reach; x <= reach + 1e-6; x += step) for (let y = -reach; y <= reach + 1e-6; y += step) {
    if (Math.hypot(x, y) > reach + 0.4) continue;
    const [la, lo] = toLatLon(lat0, lon0, cx + x, cz + y); if (Math.abs(la) > 84) continue;
    const [tx, ty] = tileXY(la, lo, z).map(Math.floor); want.set(`${tx}/${ty}`, [((tx % n) + n) % n, ty, Math.hypot(x, y)]);
  }
  const jobs = [...want.values()].sort((a, b) => a[2] - b[2]), buildings = [], bridges = [], streets = []; let ok = 0;
  const run = async () => {
    for (let j; (j = jobs.shift());) {
      try {
        const r = await fetch(url.replace('{z}', z).replace('{x}', j[0]).replace('{y}', j[1]), { signal: AbortSignal.timeout?.(8000) }); if (r.status === 204 || r.status === 404) { ok++; continue; } if (!r.ok) continue;
        const c = cityFromTile(new Uint8Array(await r.arrayBuffer()), z, j[0], j[1], lat0, lon0, cx, cz); ok++; for (const v of c.streets) streets.push(v);
        for (const b of c.buildings) if (Math.hypot(b.x - cx, b.z - cz) < reach) buildings.push(b);
        bridges.push(...c.bridges.filter(b => Math.hypot(b.line[0][0] - cx, b.line[0][1] - cz) < reach));
      } catch { /* a missing tile leaves a gap, not a failure */ }
    }
  };
  await Promise.all([1, 2, 3, 4, 5, 6].map(run));
  if (!ok) throw new Error('No building tiles could be loaded');
  buildings.sort((a, b) => b.w * b.d * b.h - a.w * a.d * a.h);
  return { buildings: buildings.slice(0, cap), bridges, streets: Int16Array.from(streets) };
}
/** Draw streets and tram tracks (red), greenery (green) and main roads (blue) into one picture, `half` km to each side. */
export function paint({ streets, tracks = [], half, size }) {
  const c = new OffscreenCanvas(size, size), g = c.getContext('2d'), k = size / (2 * half), layers = new Map();
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.globalCompositeOperation = 'lighter'; g.lineJoin = g.lineCap = 'round';
  for (let i = 0; i < streets.length;) {
    const kind = streets[i++], n = streets[i++]; let path = layers.get(kind); if (!path) layers.set(kind, path = new Path2D());
    for (let j = 0; j < n; j++, i += 2) { const x = (streets[i] * UNIT + half) * k, y = (streets[i + 1] * UNIT + half) * k; j ? path.lineTo(x, y) : path.moveTo(x, y); }
  }
  for (const [kind, path] of layers) if (kind >= 20) { g.fillStyle = kind === 21 ? '#0f0' : '#090'; g.fill(path); }
  for (const [kind, path] of layers) if (kind < 20) { g.globalCompositeOperation = 'lighten'; g.lineWidth = Math.max(1.6, WIDTH[kind] / 1000 * k); g.strokeStyle = kind === 8 ? '#500000' : kind < 5 ? '#ff00ff' : kind === 5 ? '#ff0080' : '#ff0000'; g.stroke(path); }
  g.strokeStyle = '#900000'; g.lineWidth = 0.0036 * k; for (const t of tracks) { g.beginPath(); for (const [x, z] of t) g.lineTo((x + half) * k, (z + half) * k); g.stroke(); }
  return c.transferToImageBitmap();
}
/**
 * The streets around one spot in detail, `half` km to each side of (cx, cz): roadway (red), paving (green), paint on the road (blue).
 * tracks: tram lines as [x, z] in km from (cx, cz). The map gives the course and rank of a street. Widths, markings and crossings are invented from the rank.
 */
export function paintNear({ streets, tracks = [], cx, cz, half, size }) {
  const c = new OffscreenCanvas(size, size), g = c.getContext('2d'), k = size / (2 * half), m = k / 1000, lines = [], nodes = new Map();
  for (let i = 0; i < streets.length;) {
    const kind = streets[i++], n = streets[i++], at = i; i += n * 2; if (kind > 8) continue; const pts = []; let near = false;
    for (let j = 0; j < n; j++) { const x = (streets[at + j * 2] * UNIT - cx + half) * k, y = (streets[at + j * 2 + 1] * UNIT - cz + half) * k; pts.push([x, y]); }
    for (let j = 1; j < n && !near; j++) { const [a, b] = [pts[j - 1], pts[j]]; near = Math.max(a[0], b[0]) > -40 && Math.min(a[0], b[0]) < size + 40 && Math.max(a[1], b[1]) > -40 && Math.min(a[1], b[1]) < size + 40; }
    if (!near) continue; const path = new Path2D(); pts.forEach(([x, y], j) => j ? path.lineTo(x, y) : path.moveTo(x, y)); lines.push({ kind, path });
    if (kind < 7) for (let j = 0; j < n; j++) { const id = streets[at + j * 2] + ',' + streets[at + j * 2 + 1], q = nodes.get(id) ?? { p: pts[j], arms: [] }; if (j) q.arms.push([pts[j - 1], kind]); if (j < n - 1) q.arms.push([pts[j + 1], kind]); nodes.set(id, q); }
  }
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.lineJoin = 'round';
  const draw = (mode, style, pick, width, cap = 'round') => { g.globalCompositeOperation = mode; g.strokeStyle = style; g.lineCap = cap; for (const l of lines) if (pick(l.kind)) { g.lineWidth = Math.max(1, width(l.kind) * m); g.stroke(l.path); } };
  draw('lighten', '#0f0', q => q < 7, q => WIDTH[q] + (q === 1 ? 1 : 4.4)); draw('lighten', '#0f0', q => q === 8, q => WIDTH[q] * 0.7); draw('lighten', '#f00', q => q < 8, q => WIDTH[q] - (q === 7 ? 1 : 0));
  // Lines along the edges: paint a wide stripe, then wipe its middle, so they stop by themselves where streets meet
  draw('lighten', '#00f', q => q < 5, q => WIDTH[q] - 0.9, 'butt'); draw('multiply', '#ff0', q => q < 8, q => WIDTH[q] - (q < 5 ? 1.3 : 0), 'butt');
  g.setLineDash([3 * m, 5 * m]); draw('lighten', '#00f', q => q > 1 && q < 6, () => 0.22, 'butt'); g.setLineDash([]);
  for (const { p, arms } of nodes.values()) {
    if (arms.length < 3) continue; const reach = Math.max(...arms.map(a => WIDTH[a[1]])) / 2 + 0.6; g.globalCompositeOperation = 'multiply'; g.fillStyle = '#ff0'; g.beginPath(); g.arc(p[0], p[1], reach * m, 0, 7); g.fill();
    for (const [q, kind] of arms) {      // a crossing on some of the arms
      const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), w = WIDTH[kind]; if (l < (reach + 8) * m || kind < 2 || kind > 5 || Math.abs(Math.sin(p[0] * 12.9 + dx * 78.2) * 43758.5) % 1 > 0.6) continue;
      g.save(); g.transform(dx / l, dy / l, -dy / l, dx / l, p[0], p[1]); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#ff0'; g.fillRect(reach * m, -w / 2 * m, 4.6 * m, w * m); g.globalCompositeOperation = 'lighten'; g.fillStyle = '#00f'; for (let s = -w / 2 + 0.5; s < w / 2 - 0.6; s += 1.1) g.fillRect((reach + 0.8) * m, s * m, 3 * m, 0.55 * m); g.restore();
    }
  }
  // Tram tracks: a paved bed, and no other paint across it. The rails are too thin for this picture, see `railVert`
  g.lineCap = 'butt'; for (const [mode, style, wide] of [['lighten', '#0f0', 3.6], ['multiply', '#ff0', 2.6]]) { g.globalCompositeOperation = mode; g.strokeStyle = style; g.lineWidth = wide * m; for (const t of tracks) { g.beginPath(); for (const [x, z] of t) g.lineTo((x + half) * k, (z + half) * k); g.stroke(); } }
  return c.transferToImageBitmap();
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = async e => {
  try { const j = e.data.job, ok = j.paint ? (j.cx === undefined ? paint : paintNear)(j) : await cityAround(j); postMessage({ id: e.data.id, ok }, j.paint ? [ok] : [ok.streets.buffer]); } catch (err) { postMessage({ id: e.data.id, error: err.message }); }
};
