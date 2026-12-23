// Impact effects after Collins, Melosh & Marcus (2005), "Earth Impact Effects Program",
// Meteoritics & Planetary Science 40, 817-840. SI units throughout unless a name says otherwise.

const G = 9.81, R_EARTH = 6.371e6, H = 8000, RHO0 = 1.225, CD = 2, PANCAKE = 7;
export const MT = 4.184e15;

export const MATERIALS = {
  comet: { label: 'Comet ice', density: 1000 },
  stone: { label: 'Stone', density: 3000 },
  rubble: { label: 'Rubble pile', density: 1300 },
  iron: { label: 'Iron', density: 7800 },
};

const airDensity = z => RHO0 * Math.exp(-z / H);

function atmosphericEntry(L, rho, v, sin) {
  const strength = 10 ** (2.107 + 0.0624 * Math.sqrt(rho));
  const If = 4.07 * CD * H * strength / (rho * L * v * v * sin);
  const intactSpeed = z => v * Math.exp(-3 * airDensity(z) * CD * H / (4 * rho * L * sin));
  if (If >= 1) return { kind: 'intact', speed: intactSpeed(0), breakup: 0, burst: 0 };

  const zb = Math.max(0, -H * (Math.log(strength / (RHO0 * v * v)) + 1.308 - 0.314 * If - 1.303 * Math.sqrt(1 - If)));
  if (zb <= 0) return { kind: 'intact', speed: intactSpeed(0), breakup: 0, burst: 0 };
  const l = L * sin * Math.sqrt(rho / (CD * airDensity(zb)));
  const burst = Math.max(0, zb - 2 * H * Math.log(1 + l / (2 * H) * Math.sqrt(PANCAKE ** 2 - 1)));

  // Integrate the drag on the spreading cloud of fragments from breakup down to the burst (or ground).
  const n = 400, dz = (zb - burst) / n;
  let drag = 0;
  for (let i = 0; i < n; i++) {
    const z = burst + (i + 0.5) * dz;
    const spread = 1 + (2 * H / l) ** 2 * (Math.exp((zb - z) / (2 * H)) - 1) ** 2;
    drag += Math.exp((zb - z) / H) * spread * dz;
  }
  const speed = intactSpeed(zb) * Math.exp(-0.75 * CD * airDensity(zb) / (rho * L * sin) * drag);
  return { kind: burst > 0 ? 'airburst' : 'fragments', speed, breakup: zb, burst };
}

/** Peak overpressure (Pa) at ground distance r (m) for a blast of `kt` kilotons at height z (m). */
export function overpressure(r, kt, z) {
  const s = Math.cbrt(kt), r1 = Math.max(r, 1) / s, z1 = z / s;
  const mach = (x, rx) => 75000 * rx / (4 * x) * (1 + 3 * (rx / x) ** 1.3);
  if (z1 <= 0) return mach(r1, 290);
  const regular = 3.14e11 * z1 ** -2.6 * Math.exp(-34.87 * z1 ** -1.73 * r1);
  // The published fit fades to nothing for very high bursts, yet Chelyabinsk (30 km up) broke
  // thousands of windows. Up there, use the surface-burst curve along the slant path; the two agree at 550 m.
  if (z1 >= 550) return Math.max(regular, mach(Math.hypot(r1, z1), 290));
  const rm = 550 * z1 / (1.2 * (550 - z1));
  return r1 > rm ? mach(r1, 289 + 0.65 * z1) : regular;
}

export const windSpeed = p => 5 * p / 7e5 * 330 / Math.sqrt(1 + 6 * p / 7e5);

/** Largest r (m) where decreasing f(r) still reaches `level`; 0 if it never does. */
function radiusWhere(f, level, max = Math.PI * R_EARTH) {
  if (f(1) < level) {
    // regular reflection can dip then recover; look for any distance that qualifies
    let hit = 0;
    for (let i = 0; i < 240; i++) { const r = 10 * (max / 10) ** (i / 239); if (f(r) >= level) hit = r; }
    if (!hit) return 0;
  }
  let lo = 0, hi = Math.log(max);
  if (f(max) >= level) return max;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; f(Math.exp(m)) >= level ? lo = m : hi = m; }
  return Math.exp(lo);
}

/** Radiant exposure (J/m²) at r, allowing for the part of the fireball hidden below the horizon. */
function heatAt(r, E, fireball, z) {
  const slant2 = r * r + z * z;
  let f = 1;
  const delta = r / R_EARTH, h = (1 - Math.cos(Math.min(delta, Math.PI))) * R_EARTH - z;
  if (h > 0) {
    if (h >= fireball) return 0;
    const a = Math.acos(h / fireball);
    f = 2 / Math.PI * (a - h / fireball * Math.sin(a));
  }
  return 3e-3 * E / (2 * Math.PI * Math.max(slant2, fireball * fireball * 0.25)) * f;
}

function effectiveMagnitude(M, r) {
  const km = r / 1000;
  if (km < 60) return M - 0.0238 * km;
  if (km < 700) return M - 0.0048 * km - 1.1644;
  return M - 1.66 * Math.log10(km / 6371 * 180 / Math.PI) - 6.399;
}

export function simulate({ diameter: L, speed, angle, material, density, waterDepth = 0 }) {
  const rho = density || MATERIALS[material].density;
  const v0 = speed * 1000, sin = Math.sin(angle * Math.PI / 180);
  const mass = Math.PI / 6 * rho * L ** 3;
  const entryEnergy = 0.5 * mass * v0 * v0;
  const entry = atmosphericEntry(L, rho, v0, sin);
  const airburst = entry.kind === 'airburst';
  const groundEnergy = 0.5 * mass * entry.speed ** 2;
  // An airburst gives its energy to the air; a ground strike keeps what survives the descent.
  const E = airburst ? entryEnergy - groundEnergy : Math.max(groundEnergy, 1);
  const kt = E / MT * 1000;
  const z = airburst ? entry.burst : 0;
  const ocean = waterDepth > 50;

  // Crater
  let crater = null, cavity = 0;
  const transient = (k, target, vel) => k * Math.cbrt(rho / target) * L ** 0.78 * vel ** 0.44 * G ** -0.22 * Math.cbrt(sin);
  if (!airburst) {
    let vel = entry.speed;
    if (ocean) {
      cavity = transient(1.365, 1000, vel);
      vel *= Math.exp(-3 * 1000 * 0.877 * waterDepth / (2 * rho * L * sin));
    }
    const Dt = transient(1.161, 2600, vel);
    // Under water, a body slowed to a crawl leaves no crater worth the name.
    if (!ocean || vel > 1500) {
      const complex = Dt >= 2560;
      const D = complex ? 1.17 * Dt ** 1.13 / 3200 ** 0.13 : 1.25 * Dt;
      const rim = 0.07 * Dt ** 4 / D ** 3;
      let depth;
      if (complex) depth = 400 * (D / 1000) ** 0.3;
      else {
        const dt = Dt / (2 * Math.SQRT2), breccia = 2.8 * 0.032 * D ** 3 * (dt + rim) / (dt * D * D);
        depth = dt + rim - breccia;
      }
      crater = { transient: Dt, diameter: D, depth, rim, complex, formation: 0.8 * Math.sqrt(Dt / G) + 1 };
    }
  }

  // Heat. Slow impacts (< 15 km/s) hardly vaporise anything, so they make no real fireball.
  const mt = E / MT, heatScale = mt ** (1 / 6);
  const fireball = 0.002 * Math.cbrt(E);
  const hot = airburst || entry.speed > 15000;
  const heat = r => hot ? heatAt(r, E, fireball, z) : 0;
  const pressure = r => overpressure(r, kt, z);

  // Shock front arrival, integrated outward from the source
  const arrival = [[0, z / 340]];
  let t = z / 340, prev = 0;
  for (let i = 0; i < 260; i++) {
    const r = 20 * (Math.PI * R_EARTH / 20) ** (i / 259), mid = (r + prev) / 2;
    const u = Math.min(330 * Math.sqrt(1 + 6 * pressure(mid) / 7e5), 12000);
    t += (Math.hypot(r, z) - Math.hypot(prev, z)) / u;
    arrival.push([r, t]); prev = r;
  }
  const interp = (x, a, b) => {
    let lo = 0, hi = arrival.length - 1;
    if (x <= arrival[0][a]) return arrival[0][b];
    if (x >= arrival[hi][a]) return arrival[hi][b];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; arrival[m][a] <= x ? lo = m : hi = m; }
    const k = (x - arrival[lo][a]) / (arrival[hi][a] - arrival[lo][a] || 1);
    return arrival[lo][b] + k * (arrival[hi][b] - arrival[lo][b]);
  };
  const shockArrival = r => interp(r, 0, 1);
  const shockRadius = time => time < arrival[0][1] ? 0 : interp(time, 1, 0);

  const magnitude = airburst ? null : 0.67 * Math.log10(E) - 5.87;
  const Dt = crater ? crater.transient : 0;
  const ejecta = r => crater && r > crater.diameter / 2 ? Dt ** 4 / (112 * r ** 3) : 0;
  const waveSource = ocean && !airburst ? Math.min(0.07 * cavity, waterDepth) : 0;
  const wave = r => waveSource ? Math.min(waveSource, waveSource * 0.75 * cavity / Math.max(r, 1)) : 0;

  const zones = [
    { id: 'crater', r: crater ? crater.diameter / 2 : 0 },
    { id: 'flattened', r: radiusWhere(pressure, 83000) },
    { id: 'collapse', r: radiusWhere(pressure, 34500) },
    { id: 'burns', r: hot ? radiusWhere(heat, 0.42e6 * heatScale) : 0 },
    { id: 'windows', r: radiusWhere(pressure, 6900) },
  ];

  return {
    input: { diameter: L, speed, angle, material, waterDepth },
    entry, airburst, ocean, burstHeight: z, energy: E, entryEnergy, megatons: E / MT, entryMegatons: entryEnergy / MT,
    crater, cavity, fireball: hot ? fireball : 0, magnitude, waveSource, zones,
    ignition: hot ? radiusWhere(heat, 0.38e6 * heatScale) : 0,
    treesDown: radiusWhere(r => windSpeed(pressure(r)), 30),
    intervalYears: 109 * (entryEnergy / MT) ** 0.78,
    at: { pressure, heat, ejecta, wave, shockArrival, wind: r => windSpeed(pressure(r)), burn: r => heat(r) / (1e6 * heatScale),
      magnitude: r => magnitude === null ? 0 : Math.max(0, effectiveMagnitude(magnitude, r)),
      quakeArrival: r => r / 5000, waveArrival: r => r / Math.sqrt(G * Math.max(waterDepth, 200)) },
    shockRadius, shockArrival,
  };
}

/** First-day deaths from blast, heat and burial. `peopleWithin(m)` is cumulative population. */
export function casualties(sim, peopleWithin) {
  const lethality = r => {
    if (sim.crater && r < sim.crater.diameter / 2) return 1;
    const p = sim.at.pressure(r), burn = sim.at.burn(r), e = sim.at.ejecta(r);
    const blast = p <= 6900 ? 0 : p < 13800 ? 0.01 * (p - 6900) / 6900 : p < 34500 ? 0.01 + 0.14 * (p - 13800) / 20700 : p < 83000 ? 0.15 + 0.6 * (p - 34500) / 48500 : 0.98;
    // Most people are indoors or shaded from the flash.
    const heat = burn < 0.25 ? 0 : burn < 0.42 ? 0.02 : burn < 1 ? 0.15 : burn < 4 ? 0.3 : 0.6;
    const buried = e > 1 ? 0.9 : e > 0.3 ? 0.35 : 0;
    return 1 - (1 - blast) * (1 - heat) * (1 - buried);
  };
  let dead = 0, below = 0, r0 = 0;
  for (let i = 0; i <= 300; i++) {
    const r = 50 * (Math.PI * R_EARTH / 50) ** (i / 300), n = peopleWithin(r);
    dead += (n - below) * lethality((r + r0) / 2);
    below = n; r0 = r;
  }
  return dead;
}
