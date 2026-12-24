// Just enough of the Mapbox Vector Tile format to read building outlines and bridges.
import { toLocal, RAD } from './geo.js';

const text = new TextDecoder();
class Reader {
  constructor(b, i = 0, end = b.length) { this.b = b; this.i = i; this.end = end; }
  more() { return this.i < this.end; }
  varint() { const b = this.b; let c = b[this.i++]; if (c < 128) return c; let r = c & 127, m = 128; do { c = b[this.i++]; r += (c & 127) * m; m *= 128; } while (c & 128); return r; }
  sub() { const n = this.varint(), r = new Reader(this.b, this.i, this.i + n); this.i += n; return r; }
  str() { const n = this.varint(), s = text.decode(this.b.subarray(this.i, this.i + n)); this.i += n; return s; }
  float() { const v = new DataView(this.b.buffer, this.b.byteOffset + this.i, 4).getFloat32(0, true); this.i += 4; return v; }
  double() { const v = new DataView(this.b.buffer, this.b.byteOffset + this.i, 8).getFloat64(0, true); this.i += 8; return v; }
  skip(w) { if (w === 0) this.varint(); else if (w === 1) this.i += 8; else if (w === 5) this.i += 4; else if (w === 2) { const n = this.varint(); this.i += n; } }
}
const zig = n => n % 2 ? -(n + 1) / 2 : n / 2;

/** {layerName: {extent, features: [{type, props, rings}]}} for the layers asked for. */
export function decode(buf, want) {
  const r = new Reader(buf), out = {};
  while (r.more()) {
    const tag = r.varint(); if (tag >> 3 !== 3) { r.skip(tag & 7); continue; }
    // Look at the name before spending time on the contents
    const l = r.sub(), peek = new Reader(l.b, l.i, l.end); let layer = '';
    while (peek.more()) { const t = peek.varint(); if (t >> 3 === 1) { layer = peek.str(); break; } peek.skip(t & 7); }
    if (!want.includes(layer)) continue;
    const keys = [], values = [], raw = []; let name = '', extent = 4096;
    while (l.more()) {
      const tg = l.varint(), g = tg >> 3, x = tg & 7;
      if (g === 1) name = l.str(); else if (g === 2) raw.push(l.sub()); else if (g === 3) keys.push(l.str()); else if (g === 5) extent = l.varint();
      else if (g === 4) {
        const v = l.sub(); let q = null;
        while (v.more()) { const tv = v.varint(), t = tv >> 3, y = tv & 7; q = t === 1 ? v.str() : t === 2 ? v.float() : t === 3 ? v.double() : t === 6 ? zig(v.varint()) : t === 7 ? !!v.varint() : t < 6 ? v.varint() : (v.skip(y), q); }
        values.push(q);
      } else l.skip(x);
    }
    out[name] = { extent, features: raw.map(q => {
      const props = {}, rings = []; let type = 0;
      while (q.more()) {
        const tq = q.varint(), t = tq >> 3, y = tq & 7;
        if (t === 2) { const s = q.sub(); while (s.more()) { const k = keys[s.varint()]; props[k] = values[s.varint()]; } }
        else if (t === 3) type = q.varint();
        else if (t === 4) {
          const s = q.sub(); let px = 0, py = 0, ring = null;
          while (s.more()) {
            const c = s.varint(), op = c & 7; let n = c >> 3;
            if (op === 7) { if (ring) ring.push(ring[0]); continue; }
            while (n--) { px += zig(s.varint()); py += zig(s.varint()); if (op === 1) rings.push(ring = []); ring.push([px, py]); }
          }
        } else q.skip(y);
      }
      return { type, props, rings };
    }) };
  }
  return out;
}

const area = p => { let s = 0; for (let i = 1; i < p.length; i++) s += p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1]; return s / 2; };

/** Oriented box around a footprint, trying the directions of its longest walls. */
export function minRect(p) {
  const edges = []; for (let i = 1; i < p.length; i++) { const x = p[i][0] - p[i - 1][0], y = p[i][1] - p[i - 1][1]; edges.push([Math.hypot(x, y), Math.atan2(y, x)]); }
  edges.sort((a, b) => b[0] - a[0]); let best = null;
  for (const [, a] of edges.slice(0, 4)) {
    const c = Math.cos(a), s = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, y] of p) { const u = x * c + y * s, v = y * c - x * s; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const w = u1 - u0, d = v1 - v0;
    if (!best || w * d < best.w * best.d) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = { x: u * c - v * s, z: u * s + v * c, w, d, a }; }
  }
  return best;
}

/** Street kinds and their widths in metres; 20 and up are areas. */
export const STREET = { motorway: 1, trunk: 2, primary: 3, secondary: 4, tertiary: 5, minor: 6, service: 7, rail: 8 };
export const WIDTH = [0, 22, 17, 15, 12.5, 10, 7.5, 4.5, 4];
export const UNIT = 0.0005;   // half a metre

/** The parts of a line inside its tile. Tiles overlap a little, and a bridge drawn by both would lie on itself. */
function within(line, e) {
  const out = []; let part = null;
  for (let i = 1; i < line.length; i++) {
    const [x, y] = line[i - 1], [X, Y] = line[i], dx = X - x, dy = Y - y; let a = 0, b = 1;
    for (const [p, q] of [[-dx, x], [dx, e - x], [-dy, y], [dy, e - y]]) if (p === 0) { if (q < 0) b = -1; } else if (p < 0) a = Math.max(a, q / p); else b = Math.min(b, q / p);
    if (a >= b) { part = null; continue; } if (!part || a > 0) out.push(part = [[x + dx * a, y + dy * a]]); part.push([x + dx * b, y + dy * b]); if (b < 1) part = null;
  }
  return out;
}
/** Buildings, bridges and streets in one tile, in local km around lat0, lon0. Streets are measured from (cx, cz). */
export function cityFromTile(buf, z, tx, ty, lat0, lon0, cx0 = 0, cz0 = 0) {
  const t = decode(buf, ['building', 'transportation', 'landcover']), n = 2 ** z, buildings = [], bridges = [], streets = [];
  const trace = (kind, e, line) => {
    const q = line.map(p => { const [x, z] = place(e, p); return [Math.round((x - cx0) / UNIT), Math.round((z - cz0) / UNIT)]; });
    if (q.length > 1 && q.length < 32000 && q.every(p => Math.abs(p[0]) < 32000 && Math.abs(p[1]) < 32000)) { streets.push(kind, q.length); for (const p of q) streets.push(p[0], p[1]); }
  };
  const place = (e, [x, y]) => { const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + y / e) / n))) / RAD; return toLocal(lat0, lon0, lat, (tx + x / e) / n * 360 - 180); };
  const { extent: E = 4096, features = [] } = t.building ?? {};
  for (const f of features) for (const ring of f.rings) {
    if (ring.length < 4 || area(ring) <= 0) continue;                      // holes wind the other way
    let cx = 0, cy = 0; for (const [x, y] of ring) { cx += x; cy += y; } cx /= ring.length; cy /= ring.length;
    if (cx < 0 || cy < 0 || cx >= E || cy >= E) continue;                 // belongs to the neighbour
    const p = ring.map(q => place(E, q)), b = minRect(p), a = Math.abs(area(p)); if (a < 4e-5) continue;
    const k = Math.sqrt(Math.max(0.35, Math.min(1, a / (b.w * b.d)))), h = +f.props.render_height || 0;
    const guess = (7 + 9 * Math.abs(Math.sin(cx * 12.9 + cy * 78.2))) * (1 + Math.min(1.2, a * 1e6 / 2500));
    buildings.push({ x: b.x, z: b.z, w: Math.max(0.003, Math.min(0.4, b.w * k)), d: Math.max(0.003, Math.min(0.4, b.d * k)), a: b.a, h: Math.min(830, h > 5.5 ? h : guess) / 1000 });
  }
  const lc = t.landcover; if (lc) for (const f of lc.features) if (f.props.class === 'wood' || f.props.class === 'grass') for (const ring of f.rings) if (ring.length > 3 && area(ring) > 0) trace(f.props.class === 'wood' ? 21 : 20, lc.extent, ring);
  const tr = t.transportation; if (tr) for (const f of tr.features) {
    const kind = STREET[f.props.class]; if (kind && f.props.brunnel !== 'tunnel' && !(f.props.brunnel === 'bridge' && kind < 6)) for (const line of f.rings) trace(kind, tr.extent, line);
    if (f.props.brunnel !== 'bridge' || !['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'rail', 'minor'].includes(f.props.class) || f.props.ramp) continue;
    for (const ring of f.rings) for (const line of within(ring, tr.extent)) bridges.push({ kind: f.props.class, line: line.map(q => place(tr.extent, q)) });
  }
  return { buildings, bridges, streets };
}
