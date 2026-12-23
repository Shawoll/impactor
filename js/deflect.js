// Could it be stopped? Momentum, orbits and Earth's gravity, kept simple enough to follow.
// A push along the orbit makes the asteroid drift by three times push x time (Ahrens & Harris 1992).
const YEAR = 3.156e7, G = 6.674e-11, GM = 398600, R = 6371;
export const METHODS = {
  probe: { prep: 3, push: { stone: 1e8, rubble: 1e8, iron: 6e7, comet: 1e8 } },   // 8 t at 10 km/s. DART gave Dimorphos 7e6 kg m/s with 0.6 t at 6 km/s
  nuke: { prep: 2, push: { stone: 2e10, rubble: 2e10, iron: 2e10, comet: 2e10 } },   // one megaton going off beside it, order of magnitude only
  tug: { prep: 4 },                                                                 // a 20 t spacecraft hovering next to it, pulling by gravity alone
  move: { prep: 0 },
};
export const WARN = [7 / 365.25, 50], warnOf = v => WARN[0] * (WARN[1] / WARN[0]) ** (v / 1000), warnTo = y => Math.round(Math.log(y / WARN[0]) / Math.log(WARN[1] / WARN[0]) * 1000);

export function deflect({ diameter, density, speed, angle, material }, { method, count, warning }) {
  const r = diameter / 2, mass = 4 / 3 * Math.PI * r ** 3 * density, vinf = Math.sqrt(Math.max(speed * speed - 125.2, 4));
  const reach = R * Math.sqrt(1 + 125.2 / (vinf * vinf)), sin = Math.sin(angle * Math.PI / 180), aim = reach * Math.cos(angle * Math.PI / 180);   // how far off centre it was heading
  const edge = Math.sqrt((R + 100) ** 2 + 2 * (R + 100) * GM / (vinf * vinf)), need = edge - aim;
  const lead = Math.max(0, warning - METHODS[method].prep), t = lead * YEAR, grow = 1 + 2 * Math.min(1, lead / 1.5);
  let dv = 0, shift = 0;
  if (method === 'tug') { const a = G * 2e4 * count / (1.5 * r + 20) ** 2; dv = a * t; shift = 0.5 * grow * a * t * t / 1000; }
  else if (method !== 'move') { dv = METHODS[method].push[material] * count / mass; shift = dv * t * grow / 1000; }
  const escape = r * Math.sqrt(8 * Math.PI * G * density / 3), broken = lead > 0 && method !== 'tug' && dv > 0.5 * escape;
  const b = aim + shift, g = GM / (vinf * vinf), closest = Math.sqrt(g * g + b * b) - g;
  const late = lead <= 0 && method !== 'move', miss = !late && method !== 'move' && (broken ? lead > 0.25 : shift >= need);
  const newAngle = Math.acos(Math.min(1, b / reach)) * 180 / Math.PI;
  return { mass, need, lead, dv, shift, broken, miss, late, closest, height: closest - R, angle: newAngle, moved: miss || broken ? 0 : (angle - newAngle) * Math.PI / 180 * R * 1.2, sin };
}
/** The least that would have worked with the same method: fewer than 21 craft, or a longer warning. Null if nothing would. */
export function enough(rock, plan) {
  if (plan.method === 'move') return null;
  for (let count = 1; count <= 20; count++) if (deflect(rock, { ...plan, count }).miss) return { count };
  for (let warning = Math.ceil(plan.warning); warning <= WARN[1]; warning++) if (deflect(rock, { ...plan, count: 20, warning }).miss) return { count: 20, warning };
  return null;
}
/** Share of the people in danger who get out in time, at about a million a day. */
export const evacuated = (warningYears, inDanger) => inDanger < 1 ? 0 : Math.min(0.95, warningYears * 365.25 * 1e6 / inDanger);
