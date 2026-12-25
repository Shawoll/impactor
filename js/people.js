// Who lives where, for any point on Earth: a 0.05 degree population grid and a list of cities.
import { loadText } from './assets.js';
import { work } from './work.js';
import { R, RAD, distance, toLocal, compass } from './geo.js';
import { LANG, TOWNS, t } from './i18n.js';

const W = 7200, H = 3600, STEP = 0.05, COUNT = Float32Array.from({ length: 256 }, (_, v) => Math.expm1(v / 16));
let grid = null, loading = null;
export const loadPeople = () => loading ??= work('bytes', 'people.bin').then(b => { grid = b; }).catch(e => { loading = null; throw e; });
export const density = (lat, lon) => grid ? COUNT[grid[Math.min(H - 1, Math.max(0, Math.floor((90 - lat) / STEP))) * W + ((Math.floor((lon + 180) / STEP) % W) + W) % W]] : 0;

/** People living within each of the given distances (km) of a point. */
export function peopleTable(lat, lon, km) { const run = counting(lat, lon, km); for (;;) { const r = run.next(); if (r.done) return r.value; } }
/** The same in small helpings, so the picture keeps moving meanwhile. */
export async function peopleSoon(lat, lon, km) {
  const run = counting(lat, lon, km);
  for (;;) { const t0 = performance.now(); while (performance.now() - t0 < 5) { const r = run.next(); if (r.done) return r.value; } await new Promise(ok => setTimeout(ok, 4)); }
}
function* counting(lat, lon, km) {
  const n = km.length, bins = new Float64Array(n + 1), edge = km.map(k => Math.cos(Math.min(Math.PI, k / R))), s0 = Math.sin(lat * RAD), c0 = Math.cos(lat * RAD);
  // Bin index from the cosine of the angle, through a table fine enough near the target
  const find = c => { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; edge[m] >= c ? (a = m + 1) : (b = m); } return a; };   // first radius that holds it
  const cosLon = new Float64Array(W); for (let x = 0; x < W; x++) cosLon[x] = Math.cos((-180 + (x + 0.5) * STEP - lon) * RAD);
  const sub = 8;
  for (let y = 0; y < H; y++) {
    const la = 90 - (y + 0.5) * STEP, s = Math.sin(la * RAD), c = Math.cos(la * RAD), near = Math.abs(la - lat) < 0.4;
    for (let x = 0, i = y * W; x < W; x++, i++) {
      const v = grid[i]; if (!v) continue;
      const q = s0 * s + c0 * c * cosLon[x];
      if (near && q > 0.99998) {                                         // about 40 km: spread the cell's people out
        const lo = -180 + x * STEP, p = COUNT[v] / (sub * sub);
        for (let j = 0; j < sub; j++) for (let k = 0; k < sub; k++) { const d = distance(lat, lon, 90 - (y + (j + 0.5) / sub) * STEP, lo + (k + 0.5) / sub * STEP); let b = 0; while (b < n && km[b] < d) b++; bins[b] += p; }
      } else bins[find(q)] += COUNT[v];
    }
    yield;
  }
  let sum = 0; return km.map((_, i) => sum += bins[i]);
}

// ---- Cities ----
let cities = null, reading = null;
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/[đĐ]/g, 'd').toLowerCase();
const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([LANG], { type: 'region' }) : null;
export const country = code => { try { return names?.of(code) ?? code; } catch { return code; } };
export const loadCities = () => reading ??= loadText('cities.txt').then(t => { cities = t.split('\n').map(l => { const [name, cc, lat, lon, k, ascii] = l.split('\t'); const own = TOWNS[`${name},${cc}`]; return { name: own || name, en: name, cc, lat: +lat, lon: +lon, k: +k, key: plain(ascii || name), alt: own ? plain(own) : ascii ? plain(name) : '' }; }); }).catch(e => { reading = null; throw e; });

/** Best matches first: names that start with the query, biggest cities first. Also understands "48.15, 17.1". */
export function search(text, max = 7) {
  const at = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (at && Math.abs(at[1]) <= 90 && Math.abs(at[2]) <= 180) return [{ lat: +at[1], lon: +at[2], point: true }];
  const [q, land] = plain(text).split(',').map(s => s.trim()); if (!q || !cities) return [];
  const a = [], b = [];
  for (const c of cities) {
    if (land && !plain(country(c.cc)).startsWith(land) && c.cc.toLowerCase() !== land) continue;
    if (c.key.startsWith(q) || c.alt.startsWith(q)) { a.push(c); if (a.length >= max) break; } else if (b.length < max && (c.key.includes(' ' + q) || c.key.includes('-' + q))) b.push(c);
  }
  return a.concat(b).slice(0, max);
}
// Countries and territories that drive on the left
const LEFT = new Set(('GB IE IM JE GG MT CY JP HK MO TH MY SG BN ID TL IN PK BD LK NP BT MV ZA NA BW ZW ZM MW MZ TZ KE UG LS SZ MU SC SH AU NZ FJ PG SB TO WS TV KI NR CK NU NF TK PN CX CC '
  + 'JM TT BB BS GY SR AG DM GD KN LC VC AI BM KY FK MS TC VG VI GS').split(' '));
/** Big towns, for the tsunami's list of coasts. */
export const bigTowns = min => (cities ?? []).filter(c => c.k >= min);
/** The town that best explains where a point is, with distance and direction. */
export function nearest(lat, lon) {
  if (!cities) return null; let best = null, score = 1e9;
  for (const c of cities) { if (Math.abs(c.lat - lat) > 12) continue; const d = distance(c.lat, c.lon, lat, lon), s = (d + 3) / (1 + Math.log10(1 + c.k)) ; if (s < score) { score = s; best = { ...c, km: d }; } }
  if (best) best.way = t(compass(...toLocal(best.lat, best.lon, lat, lon)));
  return best;
}
/** Do they drive on the left here? The town that explains the place decides, so it can be wrong right at a border. Undefined while the towns are not loaded. */
export const leftAt = (lat, lon) => cities ? LEFT.has(nearest(lat, lon)?.cc) : undefined;
