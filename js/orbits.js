// Two-body orbits around the Sun. Distances in astronomical units, dates as Julian days.
// Asteroids and comets: NASA JPL Small-Body Database [perihelion distance, eccentricity, inclination, node, argument of perihelion, date of perihelion].
const RAD = Math.PI / 180, K = 0.01720209895;   // Gauss: radians a day at 1 au
export const AU = 149597870.7, DAYS = 365.25;
export const jd = (y, m, d = 1) => Date.UTC(y, m - 1, d) / 864e5 + 2440587.5, dateOf = j => new Date((j - 2440587.5) * 864e5), today = () => Date.now() / 864e5 + 2440587.5;
export const PATHS = {
  // Popova and others (2013), worked back from the videos of the fall
  chelyabinsk: [0.738, 0.581, 4.93, 326.44, 108.3, 2456293.4],
  '2024-yr4': [0.852082, 0.6613330, 3.4081, 271.3670, 134.3665, 2460636.817],
  oumuamua: [0.255912, 1.2011338, 122.7417, 24.5969, 241.8105, 2458006.007],
  dimorphos: [1.013349, 0.3831233, 3.4139, 72.9858, 319.5807, 2461412.278],
  itokawa: [0.953082, 0.2801776, 1.6209, 69.0745, 162.8409, 2460936.703],
  apophis: [0.746051, 0.1911492, 3.3410, 203.8937, 126.6796, 2461042.919],
  bennu: [0.896894, 0.2037451, 6.0349, 2.0609, 66.2231, 2455439.142],
  ryugu: [0.963366, 0.1910730, 5.8664, 251.2897, 211.6090, 2461118.296],
  '1950-da': [0.836372, 0.5075684, 12.1558, 356.5443, 224.8229, 2460907.690],
  toutatis: [0.954583, 0.6246302, 0.4481, 125.3655, 277.8615, 2460684.051],
  '67p': [1.243266, 0.6409081, 7.0403, 50.1356, 12.7982, 2457247.589],
  halley: [0.574864, 0.9679360, 162.1905, 59.0989, 112.2414, 2446469.974],
  eros: [1.133233, 0.2228780, 10.8285, 304.2680, 178.9181, 2461088.813],
};
const N = null;
/** What to show: from, to. */
export const WINDOW = { chelyabinsk: [jd(2011, 6), jd(2013, 2, 15) + 0.14], '2024-yr4': [N, jd(2032, 12, 22)], oumuamua: [jd(2017, 3), jd(2018, 9)], apophis: [N, jd(2029, 4, 13) + 0.9], halley: [N, jd(2061, 12)], '67p': [N, N, 7], toutatis: [N, N, 5] };
// Planets at J2000: a, e, i, node, longitude of perihelion, mean longitude (Standish)
const P = { Mercury: [0.38710, 0.20563, 7.005, 48.331, 77.456, 252.251], Venus: [0.72333, 0.00677, 3.395, 76.680, 131.533, 181.980], Earth: [1.00000, 0.01671, 0, 0, 102.937, 100.464], Mars: [1.52371, 0.09339, 1.850, 49.558, -23.944, -4.553], Jupiter: [5.20289, 0.04839, 1.304, 100.474, 14.728, 34.396], Saturn: [9.53668, 0.05386, 2.486, 113.662, 92.599, 49.954], Uranus: [19.18916, 0.04726, 0.773, 74.017, 170.954, 313.238], Neptune: [30.06992, 0.00859, 1.770, 131.784, 44.965, -55.120] };
export const PLANETS = Object.fromEntries(Object.entries(P).map(([n, [a, e, i, om, lp, L]]) => [n, [a * (1 - e), e, i, om, lp - om, 2451545 - ((((L - lp) % 360) + 360) % 360) * RAD / (K / a ** 1.5)]]));

export const lap = ([q, e]) => e < 1 ? (q / (1 - e)) ** 1.5 * DAYS : Infinity;   // days
/** Place on an orbit from the true anomaly. x and y lie in the plane of the planets. */
function at([q, e, i, om, w], v) {
  const r = q * (1 + e) / (1 + e * Math.cos(v)), u = v + w * RAD, O = om * RAD, I = i * RAD;
  return [r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(I)), r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(I)), r * Math.sin(u) * Math.sin(I)];
}
export function where(o, day) {
  const [q, e, , , , tp] = o, a = Math.abs(q / (1 - e)), M = K / a ** 1.5 * (day - tp);
  if (e < 1) {
    let m = M % (2 * Math.PI); if (m > Math.PI) m -= 2 * Math.PI; if (m < -Math.PI) m += 2 * Math.PI;
    let E = e > 0.8 ? Math.sign(m || 1) * Math.PI * Math.min(1, Math.cbrt(Math.abs(m)) * 0.9) : m; for (let k = 0; k < 60; k++) { const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E)); E -= Math.max(-0.6, Math.min(0.6, d)); if (Math.abs(d) < 1e-10) break; }
    return at(o, 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)));
  }
  let H = Math.asinh(M / e); for (let k = 0; k < 60; k++) { const d = (e * Math.sinh(H) - H - M) / (e * Math.cosh(H) - 1); H -= d; if (Math.abs(d) < 1e-10) break; }
  return at(o, 2 * Math.atan(Math.sqrt((e + 1) / (e - 1)) * Math.tanh(H / 2)));
}
/** The whole curve, as points; open orbits are cut off at `far`. */
export function curve(o, n = 360, far = 40) {
  const [q, e] = o, out = []; let lim = Math.PI; if (e >= 1) lim = Math.acos(Math.max(-1, Math.min(1, (q * (1 + e) / far - 1) / e)));
  for (let k = 0; k <= n; k++) {
    if (e < 1) { const E = (k / n * 2 - 1) * Math.PI; out.push(at(o, 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)))); }
    else out.push(at(o, (k / n * 2 - 1) * lim));
  }
  return out;
}
/** The same orbit, turned and if need be reshaped so that it meets Earth on day 0: the "what if" of a rescue. */
export function collision(o) {
  let [q, e, i] = o ?? [0.8, 0.5, 6]; const day = 0;
  if (e < 1) { const far = q * (1 + e) / (1 - e); if (q > 0.97) { q = 0.93; } if (far < 1.03) { e = (1.06 - q) / (1.06 + q); } }
  const v = -Math.acos(Math.max(-1, Math.min(1, (q * (1 + e) - 1) / e))), a = Math.abs(q / (1 - e)), n = K / a ** 1.5;   // inbound, one au from the Sun
  const M = e < 1 ? (E => E - e * Math.sin(E))(2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(v / 2))) : (H => e * Math.sinh(H) - H)(2 * Math.atanh(Math.sqrt((e - 1) / (e + 1)) * Math.tan(v / 2)));
  const at0 = 0.6, body = [q, e, Math.min(i, 60) * (i > 90 ? 1 : 1), at0 / RAD, -v / RAD, day - M / n];
  return { body, earth: [1, 1e-6, 0, 0, at0 / RAD, 0] };   // Earth on a circle, at the crossing on day 0
}
