// What the world goes through in the days, years and ages after an impact. Rough by nature: a line drawn through three
// studies. Bennu-sized: up to 4 °C colder for 3 to 4 years (Dai & Timmermann 2025, the worst of their cases). Chicxulub:
// almost two years without photosynthesis, fine dust aloft for up to 15 (Senel and others 2023), cooling of the order of 15 °C.
import { t, nf, dist, span, count } from './i18n.js';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const HOUR = 3600, DAY = 86400, YEAR = 365.25 * DAY, WEEK = 7 * DAY;

export function climate(sim) {
  const E = sim.megatons, lg = Math.log10(E), lofted = sim.airburst ? 0 : ease(2.2, 3.3, lg) * (sim.ocean ? 0.5 : 1);
  const cool = Math.min(18, 2 * (E / 1500) ** 0.19) * lofted, lost = clamp(0.2 * (E / 1500) ** 0.142, 0, 0.99) * lofted, tau = 1.3 + 4 * ease(4, 8, lg);
  const cover = s => ease(0, 25 * DAY, s), fall = s => Math.exp(-Math.max(0, s / YEAR - 0.8 - 0.8 * ease(6, 8, lg)) / tau);
  const lagged = s => (1 - Math.exp(-s / (0.35 * YEAR))) * Math.exp(-Math.max(0, s / YEAR - 1.2 - ease(6, 8, lg)) / (tau * 1.3));
  return { cool, lost, dust: s => lost * cover(s) * fall(s), cold: s => cool * lagged(s), sky: sim.airburst ? 0 : ease(6, 7.6, lg) };
}

/** coast: [{ name, time }] in order of arrival. */
export function aftermath(sim, { dead, coast }) {
  const E = sim.megatons, C = climate(sim), huge = E > 1e7 && !sim.airburst, z = Object.fromEntries(sim.zones.map(q => [q.id, q.r])), wide = dist(2 * (z.collapse || z.windows || 1000)), ev = [], add = (s, title, text) => ev.push({ s, title, text });
  if (C.sky > 0.2) add(0.7 * HOUR, t('The sky heats up'), t('Rock thrown into space falls back all over the world. The sky glows red and dry forests catch fire, even on the far side.'));
  if (coast.length) {
    const a = coast[0], far = coast.slice(1, 4);
    add(Math.max(a.time, 0.4 * HOUR), t('The first coast'), t('The tsunami reaches {city} {time} after the impact.', { city: a.name, time: span(a.time) }));
    if (far.length) add(far[far.length - 1].time, t('Across the ocean'), t('It keeps going at the speed of a jet plane: {list}.', { list: far.map(c => `${c.name} ${span(c.time)}`).join(', ') }));
  }
  if (!huge) add(DAY, t('The first day'), coast.length ? t('The water drains away and leaves mud and wreckage along low coasts. Harbours are blocked, so help arrives by air.') : dead >= 100 ? t('Fires still burn and roads are blocked. Inside a circle {d} across there is little left to help with, so rescue has to come from outside.', { d: wide }) : t('Smoke hangs over an empty landscape. Scientists are already on their way.'));
  if (C.cool > 0.2) add(2.5 * WEEK, t('Dust goes round the world'), t('High winds have carried the finest dust right round the planet. Sunsets turn deep red everywhere.'));
  if (C.lost > 0.1) add(0.3 * YEAR, huge ? t('Darkness') : t('The light fades'), huge ? t('Dust and soot shut out the Sun. Plants stop growing on land and in the sea, and everything that eats them starves.') : t('About {p} % of the sunlight no longer reaches the ground. Plants grow slowly, even far away.', { p: nf(C.lost * 100) }));
  if (C.cool > 0.2) {
    const k = nf(C.cool, C.cool < 3 ? 1 : 0);
    add(1.15 * YEAR, C.cool > 1.6 ? t('The coldest year') : t('A year without a summer'), huge ? t('The world is about {k} °C colder. It freezes even near the equator, and three quarters of all species will not make it.', { k }) : C.cool > 1.6 ? t('The world is about {k} °C colder on average. Harvests fail in many countries at once, and food runs short.', { k }) : t('The world is about {k} °C colder, much like after the largest volcanic eruptions. Some harvests fail.', { k }));
    if (!huge) add(4.5 * YEAR, t('The sky clears'), t('Most of the dust has settled. Temperatures and harvests return to normal.')); else add(16 * YEAR, t('The sky clears'), t('The last of the fine dust settles. Ferns are the first to cover the burnt land.'));
  }
  if (sim.crater && !sim.ocean && !huge) add(14 * YEAR, t('A new lake'), t('Where it rains enough, the crater has filled with water: a round lake {d} across.', { d: dist(sim.crater.diameter) }));
  if (sim.ocean && !huge) add(10 * YEAR, t('Coasts rebuild'), t('Harbours and beaches are back. On the sea floor, new life has settled where the wave tore everything away.'));
  if (!huge) add(70 * YEAR, t('Green again'), sim.crater && !sim.ocean ? t('Young forest or grass covers the land around. The crater itself stays for thousands of years, like Meteor Crater in Arizona.') : t('Hardly anything on the ground tells what happened here.'));
  else { add(3e4 * YEAR, t('Life in the crater'), t('Even the crater is full of life again. After the dinosaurs’ asteroid it took no more than about 30,000 years.')); add(8e6 * YEAR, t('A different world'), t('It takes some ten million years until there are as many kinds of life as before. They are not the same ones: last time, mammals took over from the dinosaurs.')); }
  ev.sort((a, b) => a.s - b.s);
  const begin = 600, end = huge ? 1e7 * YEAR : 100 * YEAR, L = Math.log(end / begin);
  return { ...C, huge, events: ev, begin, end, at: x => begin * Math.exp(L * x), when: s => Math.log(Math.max(s, begin) / begin) / L };
}
/** Is there anything to tell after the first hours? */
export const lasting = sim => !sim.airburst && sim.megatons > 5;
