// What an impact does to the land, and what the land does about it afterwards. Every impact has a seed, so no two leave
// the same scar, and the same seed always gives the same one. The shapes follow real craters: most are a little
// polygonal, only very shallow impacts are oval, and the lower the approach the more lopsided the rubble around them.
import { t, nf, dist } from './i18n.js';
import { mulberry } from './decode.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const DAY = 86400, YEAR = 365.25 * DAY, log = Math.log10;
export const newSeed = () => 1 + Math.floor(Math.random() * 9999);
export const DOWNRANGE = [-Math.cos(2.35), -Math.sin(2.35)];   // where the rock was heading, seen from above

/** The one-off shape of a scar. `angle` is the approach in degrees above the horizon. */
export function scar(seed, angle) {
  const r = mulberry(seed * 7919 + 13), low = clamp((45 - angle) / 30), a = r() * 6.283;
  return {
    seed: [r(), r(), r() * 6.283, 0.012 + 0.045 * r() ** 1.5],                       // place in the noise, turn and depth of the corners
    form: [3 + Math.floor(r() * 4), 0.45 * ease(24, 9, angle), low, 0.25 + 0.7 * r()],   // corners, oval, lopsidedness, how many secondary craters
    breach: [Math.cos(a), Math.sin(a), 0.25 + 0.7 * r()],                             // the low point of the rim
  };
}

/**
 * The land through the ages. place: { wet 0..1, frozen, sea: the crater is open to the sea }.
 * state(s) gives what the shaders need at s seconds: erosion, green, scorch, ruins gone, and how full the lake is.
 */
export function chronicle(sim, place, dead) {
  const c = sim.crater, E = sim.megatons, huge = E > 1e7 && !sim.airburst, { wet, frozen, sea } = place, deep = c?.depth ?? 0;
  const fillTime = clamp(deep / (10 * Math.max(wet, 0.1)), 3, 900), lakeMax = sea || frozen ? 0 : ease(0.3, 0.65, wet) * 0.88;
  const wear = (7000 + 26000 * (1 - wet)) * Math.max(1, Math.sqrt((c?.diameter ?? 1000) / 1500)), most = frozen ? 0 : 0.35 + 0.65 * ease(0.1, 0.6, wet);
  const green = y => most * (huge ? ease(log(60), log(6000), log(y + 1e-6)) : ease(log(0.7), log(wet > 0.4 ? 90 : 300), log(y + 1e-6)));
  const state = s => { const y = s / YEAR; return { erode: 1 - Math.exp(-y / wear), green: green(y), scorch: Math.exp(-y / 3), gone: ease(log(15), log(700), log(y + 1e-6)), lake: sea ? 1 : lakeMax * (1 - Math.exp(-y / fillTime)) }; };
  /** Width and depth of the lake in metres. */
  const lake = s => { const q = state(s), d = deep * (1 - 0.45 * q.erode), w = q.lake * (d - (c?.rim ?? 0)); return w <= 1 ? null : { deep: w, wide: c.diameter * (c.complex ? 0.6 + 0.34 * w / d : Math.sqrt(w / d)) }; };

  const ev = [], add = (y, title, text) => ev.push({ s: y * YEAR, title, text });
  if (c) {
    const size = { wide: dist(c.diameter), deep: dist(deep) };
    ev.push({ s: DAY, title: t('The first day'), text: sea ? t('The sea has broken through the rim and filled the hole. Where there was land, there is a round bay {wide} across.', size) : t('Where there was land, there is a hole {wide} across and {deep} deep. Broken rock covers everything around it.', size) });
    add(21 / 365, t('The smoke clears'), dead >= 100 ? t('The fires have burnt out. From the edge you can see for the first time how much is missing.') : t('The dust has settled. For the first time you can see the whole crater from the rim.'));
    add(1, t('Bare ground'), dead >= 100 ? t('Nothing grows on the rubble yet. Beyond it stand the ruins, and the first weeds between them.') : t('Nothing grows on the rubble yet. Rain washes the dust into the hollows.'));
    if (!frozen) add(huge ? 300 : wet > 0.4 ? 9 : 40, t('First green'), wet > 0.4 ? t('Grass and young trees creep in from the edges. Seeds arrive with the wind and with birds.') : t('A few tough bushes take root where the rubble holds some moisture.'));
    if (lakeMax > 0.05) { const at = Math.max(16, fillTime), l = lake(at * YEAR); add(at, t('A new lake'), t('Rain and groundwater have filled the crater. The lake is {wide} wide and up to {deep} deep.', { wide: dist(l.wide), deep: dist(l.deep) })); }
    else if (frozen) add(20, t('Snow moves in'), t('Snow and ice creep over the rim and begin to fill the hole.'));
    else if (!sea) add(20, t('A dry hollow'), t('It hardly ever rains here, so no lake forms. Dust and salt gather on the floor.'));
    if (!frozen) add(huge ? 3000 : wet > 0.4 ? 90 : 300, t('Green again'), huge ? t('It took thousands of years, but forest stands on the rubble again.') : wet > 0.4 ? t('Forest has covered the rubble and swallowed the ruins. Only the steep walls are still bare.') : t('Dry grass and bushes have settled on the rubble. In a desert, scars heal slowly.'));
    add(huge ? 14000 : 3000, t('Water at work'), wet > 0.4 ? t('Streams have cut gullies into the walls and carry the rim down into the crater, grain by grain.') : t('The rare cloudbursts have cut gullies into the walls. The rim is still sharp.'));
    add(50000, t('An old scar'), c.diameter < 4000 ? t('The rim is lower and the floor is higher. Meteor Crater in Arizona is this old, and still easy to recognise.') : t('The rim is worn down, yet the ring is still there. The largest craters stay visible for hundreds of millions of years.'));
  } else {
    const wide = dist(2 * Math.max(sim.treesDown, sim.zones.find(q => q.id === 'collapse')?.r ?? 0));
    ev.push({ s: DAY, title: t('The first day'), text: t('There is no crater, because it exploded in the air. Trees and houses lie flat in an area {wide} across.', { wide }) });
    add(2, t('Bare ground'), t('The burnt land turns green at the edges first. Fallen trunks still point away from the blast.'));
    add(40, t('Young forest'), t('New trees grow between the rotting trunks. After Tunguska they grew faster than before.'));
    add(110, t('Green again'), t('More than a century later, almost nothing shows what happened here. At Tunguska, only experts can still tell.'));
  }
  ev.sort((a, b) => a.s - b.s); const begin = DAY, end = (c ? 5e4 : 200) * YEAR, L = Math.log(end / begin);
  return { events: ev, begin, end, state, lake, at: x => begin * Math.exp(L * x), when: s => Math.log(Math.max(s, begin) / begin) / L };
}

/** Lasting marks in numbers: [label, value]. */
export function marks(sim) {
  const c = sim.crater, z = Object.fromEntries(sim.zones.map(q => [q.id, q.r])), area = r => { const a = Math.PI * r * r / 1e6; return `${nf(Number(a.toPrecision(2)), a < 10 ? 1 : 0)}\u00a0km²`; }, out = [];
  if (c) { const buried = Math.max(c.diameter * 0.6, (c.transient ** 4 / 11.2) ** (1 / 3)), v = Math.PI / 8 * c.diameter ** 2 * c.depth / 1e9; out.push([t('Rock dug out'), `${nf(Number(v.toPrecision(2)), v < 1 ? 3 : v < 10 ? 1 : 0)}\u00a0km³`]); if (buried < 1.5e6) out.push([t('Under rubble'), area(buried)]); }
  const flat = Math.max(z.collapse ?? 0, sim.treesDown); if (flat && flat < 1.5e6) out.push([t('Laid flat'), area(flat)]);
  return out;
}
/** Is there land here to look back on? */
export const landed = sim => !sim.ocean && (sim.crater ? sim.crater.diameter > 60 : Math.max(sim.treesDown, sim.zones.find(q => q.id === 'collapse')?.r ?? 0) > 400);
