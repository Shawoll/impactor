import { World } from './scene.js';
import { LOCATIONS } from './locations.js';
import { loadJSON } from './assets.js';
import { prefetch } from './decode.js';
import { simulate, casualties, windSpeed, MATERIALS } from './physics.js';
import { distance, toLocal, toLatLon } from './geo.js';
import { loadPeople, loadCities, peopleSoon, peopleTable, density, search, nearest, country } from './people.js';
import { Sound } from './sound.js';
import { Capture, hand } from './media.js';
import { STORIES } from './stories.js';
import { OBJECTS, objectOf } from './objects.js';
import { SHAPES } from './shapes.js';
import { t, nf, sig, dist, time, count, sk, setLang, translatePage, missing } from './i18n.js';
import { PATHS } from './orbits.js';
import { Voyage } from './voyage.js';
import { Loader } from './loader.js';
import { newSeed } from './land.js';

// Put the data into the visitor's language before anything uses it
for (const o of OBJECTS) { for (const k of ['name', 'kind', 'text']) o[k] = t(o[k]); o.facts = o.facts.map(f => f.map(x => t(x))); }
for (const l of LOCATIONS) { l.en = l.name; l.name = t(l.name); l.place = t(l.place); }
for (const q of STORIES) { q.name = t(q.name); q.when = t(q.when); for (const p of q.steps) p.text = t(p.text); }
translatePage();

const $ = id => document.getElementById(id), body = document.body, params = new URLSearchParams(location.search);
// Follow the system's reduced-motion setting until the visitor says otherwise
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let reduced = store.get('motion') ? store.get('motion') === 'less' : matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const ZONES = {
  crater: [t('Crater'), '#fff3dc'], flattened: [t('Everything flattened'), '#ff4b33'], collapse: [t('Most houses collapse'), '#ff8f3a'],
  burns: [t('Third-degree burns'), '#f2cb52'], windows: [t('Windows shatter'), '#8ccbe6'],
};
const FAMOUS = [['chelyabinsk', '2013', 1], ['tunguska', '1908'], ['dimorphos', t('hit by DART'), 1], ['apophis', t('flies by in 2029')], ['1950-da', t('due in 2880?'), 1], ['dinosaur-killer', t('66M years ago')]];
const THINGS = [[12, 'as long as a city bus'], [20, 'as tall as a six-storey building'], [46, 'as tall as the Statue of Liberty'], [96, 'as tall as Big Ben'], [139, 'as tall as the Great Pyramid'], [330, 'as tall as the Eiffel Tower'], [443, 'as tall as the Empire State Building'], [828, 'as tall as the Burj Khalifa'], [1600, 'twice the height of the Burj Khalifa'], [3776, 'as tall as Mount Fuji'], [4806, 'as tall as Mont Blanc'], [8849, 'as tall as Everest'], [11000, 'as high as airliners fly'], [21600, 'as long as Manhattan']].map(([d, w]) => [d, t(`About ${w}`)]);

// ---- Words and numbers ----
const sizeOf = v => { const d = 10 * 2000 ** (v / 1000); const p = 10 ** Math.max(0, Math.floor(Math.log10(d)) - 1); return Math.round(d / p) * p; };
const sizeTo = d => Math.round(Math.log(d / 10) / Math.log(2000) * 1000);

// ---- State ----
const state = { loc: null, diameter: 340, speed: 20, angle: 45, material: 'stone', shape: 'rough', density: null, object: null, night: false, moved: 0 };
const like = o => ({ diameter: o.diameter, speed: o.speed, angle: o.angle, material: o.material, density: o.density, shape: o.like, object: o });
Object.assign(state, like(objectOf('apophis')));   // someone to meet straight away
const sound = new Sound(store.get('sound') !== 'off'), wait = ms => new Promise(ok => setTimeout(ok, ms));
// What the trips into space may use
const voyage = new Voyage({
  $, state, sound, dip: f => dip(f), remember: () => remember(), get world() { return world; }, mode: m => { mode(m); labels(); }, insets: () => insets(), say: x => say(x), reduced: () => reduced, quick: params.has('quick'), busy: () => busy, sim: () => sim, stop: () => stop(),
  depth: () => seaDepth(), peopleWithin: (l, m) => peopleWithin(l, m), toll: (s, l) => toll(s, l), drop: () => drop(), change: p => change(p), choose: l => choose(l), anywhere: (a, b) => anywhere(a, b), describe: l => describe(l), toAim: () => { again(); syncControls(); },
  toImpact: () => { mode('impact'); $('report').hidden = false; u = 1; timeline(world.fx); labels(); world.setTime(at(1), 1); showTime(); $('play').textContent = t('Replay'); },
});
let capture, pinned = null, street = null, story = null, token = 0;
let world, pop, sim = null, u = 0, playing = false, showZones = true, busy = false;
const mode = m => { body.dataset.mode = m; insets(); };
const say = t => { $('status').textContent = t; };

/** Keeps the names on the rulers inside the screen; the tick stays where it belongs. */
function fitMarks() {
  for (const b of document.querySelectorAll('.marks > *')) {
    const w = b.offsetWidth, x = b.parentNode.getBoundingClientRect().left + b.offsetLeft; if (!w) continue;
    const edge = innerWidth > 720 ? 28 : 16; b.style.setProperty('--nudge', `${Math.round(Math.max(edge - (x - w / 2), 0) + Math.min(innerWidth - edge - (x + w / 2), 0))}px`);
  }
}

function insets() {
  if (!world) return; fitMarks();
  const wide = innerWidth > 1080, m = body.dataset.mode, dock = document.querySelector('.dock').offsetHeight;
  document.documentElement.style.setProperty('--dock', `${story ? $('story').offsetHeight + 20 : dock}px`);   // panels on phones stand on top of the buttons, however many rows those take
  world.inset = { left: m === 'globe' ? (wide ? 330 : 0) : 0, right: ['impact', 'aim', 'path', 'mission', 'after'].includes(m) && innerWidth > 720 ? 330 : 0, bottom: m === 'globe' ? (wide ? 0 : -innerHeight * (innerWidth > 720 ? 0.34 : 0.5)) : m === 'aim' || m === 'impact' || m === 'after' ? (wide ? 110 : 200) : 0 };
  if (innerWidth <= 720 && ['path', 'mission', 'after'].includes(m)) world.inset.bottom = $('voyage').offsetHeight + (m === 'after' ? dock - 20 : 0);
  if (m === 'aim' && innerWidth <= 720) world.inset.bottom = dock + $('rock').offsetHeight - 160;
  if (story) world.inset = { left: 0, right: 0, bottom: m !== 'street' ? 150 : innerWidth > 720 ? 0 : $('story').offsetHeight };
  if (m === 'impact' && innerWidth <= 720) world.inset.bottom = innerHeight * 0.5;
}
/** People within m metres of a place: bundled tables for the named places, worked out on the spot elsewhere. */
function peopleWithin(loc, m) {
  const a = pop.km, b = pop[loc.id] ?? loc.table; if (!b) return 0; const km = m / 1000; let i = 1;
  if (km >= a[a.length - 1]) return b[b.length - 1];
  while (a[i] < km) i++;
  // people per area is the better guess inside a bin
  const k = (km * km - a[i - 1] ** 2) / (a[i] ** 2 - a[i - 1] ** 2);
  return b[i - 1] + (b[i] - b[i - 1]) * k;
}

function showSize() {
  const d = state.diameter, k = Math.log(d / 10) / Math.log(2000), f = $('figure');
  f.innerHTML = d < 1000 ? `${nf(d)}<small>m</small>` : `${nf(d / 1000, 1)}<small>km</small>`;
  f.style.setProperty('--wdth', 52 + 98 * k); f.style.setProperty('--wght', 380 + 420 * k);
  let best = THINGS[0]; for (const t of THINGS) if (Math.abs(Math.log(t[0] / d)) < Math.abs(Math.log(best[0] / d))) best = t;
  $('figureNote').textContent = best[1];
  if (sizeOf(+$('size').value) !== d) $('size').value = sizeTo(d); $('size').setAttribute('aria-valuetext', dist(d));
  $('speedOut').textContent = `${state.speed} km/s`; $('angleOut').textContent = `${state.angle}°`;
  if (world) { world.diameter = d / 1000; world.setMaterial(state.material, state.object?.tint); world.setShape(state.object?.shape ?? state.shape); }
  for (const b of $('sizeMarks').children) b.toggleAttribute('data-on', b.dataset.id === state.object?.id); card();
}
const remember = () => state.loc && history.replaceState(null, '', `${location.search}#${[state.loc.id, state.diameter, state.speed, state.angle, state.material, ...(state.object ? [state.object.id] : state.shape !== 'rough' ? [state.shape] : []), ...(state.night ? ['night'] : []), ...(sim || state.seed ? [`s${sim?.seed ?? state.seed}`] : [])].join('/')}`);
function change(patch) {
  // Speed and angle may vary, but once the size, stuff or shape changes it is no longer that object
  if (state.object && !patch.object && ['diameter', 'material', 'shape'].some(k => k in patch && patch[k] !== state[k])) patch = { object: null, density: null, ...patch };
  state.moved = 0; Object.assign(state, patch); showSize(); remember();
  if (body.dataset.mode === 'aim' && !busy) world.goal = { view: { ...world.aimView(state.diameter / 1000), az: world.cam.az }, rate: 5 };
}

const meet = o => { change(like(o)); syncControls(); };
/** What the impact does, in a few words. */
const headline = s => s.airburst ? t('Explodes {km} above the ground', { km: dist(s.burstHeight) }) : s.ocean ? t('Punches a hole {km} wide in the sea', { km: dist(s.cavity) }) : t('Digs a crater {km} wide', { km: dist(s.crater.diameter) });
const often = y => y > 4e9 ? t('Less than once in Earth’s lifetime') : y < 1.5 ? t('About every year') : t('About every {years}', { years: count(y, 'year') });
/** The card next to the rock: who it is, and what it would do here. */
let cardDue = 0;
function card() { cancelAnimationFrame(cardDue); cardDue = requestAnimationFrame(drawCard); }
function drawCard() {
  const o = state.object, box = $('rock'); if (!state.loc) return;
  const s = simulate({ ...state, waterDepth: seaDepth() }), Mt = s.entryMegatons, y = s.intervalYears;
  const facts = o ? o.facts : [], fate = [[t('Energy'), Mt < 1 ? count(Mt * 1000, 'kiloton') : count(Mt, 'megaton')], [t('If it fell here'), headline(s)], [t('Impacts like this'), often(y)]];
  const row = ([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
  $('rockWho').innerHTML = o ? `<h2>${o.name}</h2><p class="kind">${o.kind}, ${dist(o.diameter)}</p><p>${o.text}</p>` : `<h2>${t('Your own asteroid')}</h2><p>${t('Set its size, speed, make-up and shape below, or meet one that really exists.')}</p>`;
  $('rockPath').hidden = !(o && PATHS[o.id]);
  $('rockFacts').innerHTML = facts.map(row).join('') + fate.map(row).join(''); box.classList.toggle('own', !o); if (innerWidth <= 720) insets();
}
function step(by) { const i = OBJECTS.indexOf(state.object); meet(i < 0 ? OBJECTS.find(o => o.id === 'apophis') : OBJECTS[(i + by + OBJECTS.length) % OBJECTS.length]); }
let gallery = false;
async function openGallery() {
  const box = $('gallery'); $('galleryBox').showModal(); for (const b of box.children) b.toggleAttribute('data-on', b.dataset.id === state.object?.id); if (gallery) return; gallery = true;
  box.append(...OBJECTS.map(o => { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = o.id; b.toggleAttribute('data-on', o === state.object); b.innerHTML = `<span class="pic"></span><b>${o.name}</b>${dist(o.diameter)}`; b.onclick = () => { $('galleryBox').close(); meet(o); }; return b; }));
  let i = 0; try { for await (const c of world.portraits(OBJECTS)) box.children[i++].firstChild.append(c); } catch (e) { console.error('Portraits:', e); }
}

async function choose(loc) {
  if (body.dataset.mode === 'loading') return;   // reachable by keyboard behind the loading screen
  voyage.close(); state.moved = 0; stop(); leaveStreet(); if (pinned?.on || story) leaveCompare(true); if (!story) document.body.classList.remove('story'); state.loc = loc; busy = true; sim = null; const mine = ++token; $('report').hidden = true; $('probe').hidden = true;
  for (const b of $('places').children) b.dataset.id === loc.id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current');
  mode('aim'); remember(); labels(); note(); showSize();
  world.diameter = state.diameter / 1000; const flight = world.flyTo(loc, () => world.aimView(state.diameter / 1000)); flight.catch(() => {});
  if (loc.live && !loc.table) Promise.all([loadPeople(), loadCities().catch(() => {}), Promise.race([flight.catch(() => {}), wait(1700)])]).then(async () => {
    const table = await peopleSoon(loc.lat, loc.lon, pop.km); loc.table ??= table; describe(loc); if (state.loc !== loc) return; if (token === mine) { note(); labels(); } if (sim && body.dataset.mode === 'impact' && !story) report(); }).catch(() => { loc.unknown = true; note(); });
  const slow = setTimeout(() => say(t('Loading {place}', { place: loc.name })), 1600);
  try { if (!await flight) return; const d = world.place; say(d?.problem && !d.levels.includes(0) ? t('No close-up map could be loaded here, so the ground looks blurry. The impact still works.') : ''); if (d?.problem) setTimeout(() => { if (state.loc === loc) say(''); }, 6000); }
  catch (e) { console.error(e); say(t('Couldn’t load {place}. Check your connection, then pick it again.', { place: loc.name })); }
  finally { clearTimeout(slow); if (state.loc === loc) busy = false; }
}
function note() {
  const loc = state.loc; if (!loc) return; const near = peopleWithin(loc, 5000), wide = peopleWithin(loc, 50000), known = pop[loc.id] || loc.table;
  const who = !known ? (loc.unknown ? t('Couldn’t load who lives here, so deaths will be missing.') : t('Counting people nearby.')) : near > 1000 ? t('{people} live within {km}.', { people: count(near, 'person'), km: '5 km' }) : wide >= 1e5 ? t('{people} live within {km}.', { people: count(wide, 'person'), km: '50 km' }) : wide >= 100 ? t('Only about {people} live within 50 km.', { people: count(wide, 'person') }) : wide >= 1 ? t('Hardly anyone lives within 50 km.') : t('Nobody lives within 50 km.');
  $('placeNote').textContent = `${loc.live ? `${loc.name}. ` : ''}${loc.place ? `${loc.place}. ` : ''}${who}`;
  if (pinned) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t('Stop comparing'); b.onclick = () => { leaveCompare(true); note(); }; $('placeNote').prepend(`${t('To compare with this one, choose the next one and drop it: {name}.', { name: pinned.head })} `, b, document.createElement('br'), document.createElement('br')); }
}
/** A place that isn't in the list: any point the visitor clicked or searched for. */
const degrees = (lat, lon) => `${nf(Math.abs(lat), 1)}° ${t(lat < 0 ? 'S' : 'N')}, ${nf(Math.abs(lon), 1)}° ${t(lon < 0 ? 'W' : 'E')}`;
function anywhere(lat, lon, city) {
  const loc = { id: `at:${lat.toFixed(3)},${lon.toFixed(3)}`, live: true, lat, lon, name: city?.name ?? degrees(lat, lon), place: city ? country(city.cc) : '', people: city ? city.k * 1000 : 0, chosen: !!city, home: LOCATIONS.find(l => l.city && distance(l.lat, l.lon, lat, lon) < 9) };
  return loc;
}
function describe(loc) {
  loc.table ??= peopleTable(loc.lat, loc.lon, pop.km); loc.people = peopleWithin(loc, 5000);
  if (loc.chosen) return; const c = nearest(loc.lat, loc.lon), sea = world.worldHeight(loc.lat, loc.lon) < -0.05;
  if (!c || c.km > 900) { loc.place = sea ? t('Open ocean') : ''; return; }
  if (c.km < 2 + Math.sqrt(c.k) * 0.12) { loc.name = c.name; loc.place = country(c.cc); } else { loc.name = t('{km} {way} of {city}', { km: dist(c.km * 1000), way: c.way, city: c.name }); loc.place = sea ? t('At sea') : country(c.cc); }
}

function goHome() {
  if (voyage.moving || body.dataset.mode === 'arrive') return; voyage.close(); stop(); endStory(); leaveStreet(); leaveCompare(true); token++; state.loc = null; sim = null; busy = false; $('report').hidden = true; $('probe').hidden = true; $('placeNote').textContent = ''; say('');
  for (const b of $('places').children) b.removeAttribute('aria-current');
  world.flight = null; world.clearImpact(); world.patchGoal = [0, 0, 0]; world.hideRock = true; world.touched = false; world.heading = null; world.place = null; world.hasCity = false;
  world.goal = { view: { ...world.cam, dist: globeDist(), el: 1.2, y: 0 }, rate: 2.2 };
  history.replaceState(null, '', location.pathname + location.search); mode('globe'); labels();
}
const globeDist = () => innerWidth / innerHeight < 0.9 ? 30000 : 14500;

// ---- The drop ----
const seaDepth = () => Math.max(0, -(world.place?.base ?? 0) * 1000), toll = (s, loc) => casualties(s, m => peopleWithin(loc, m)) * (1 - state.moved);
async function drop() {
  if (!state.loc || busy || !world.place || world.place.loc !== state.loc) return;
  busy = true; sound.wake(); $('later').textContent = t('Days and years after');
  await voyage.arrive();
  const depth = seaDepth();
  sim = simulate({ ...state, waterDepth: depth }); sim.seed = state.seed ?? newSeed(); state.seed = null; remember();   // a shared link brings its own scar, then every drop makes a new one
  const { lat, lon } = state.loc; if (lat < -65 || lat > 80 || (lat > 63 && lon > -50 && lon < -27)) sim.ignition = sim.treesDown = 0;   // ice sheets don't burn
  world.clearImpact(); const fx = world.prepare(sim); world.touched = false; $('probe').hidden = true;
  mode('fall');
  const hit = await world.fall(sim, state.angle); busy = false;
  if (!hit) return; sound.boom(clamp(0.35 + Math.log10(sim.megatons + 1) * 0.12, 0.2, 1), clamp((Math.log10(sim.megatons) + 1) / 7));
  if (pinned) { compare(); return true; }
  report(); timeline(fx); mode('impact'); world.U.uRings.value = showZones ? 1 : 0; labels();
  $('look').hidden = !sim.crater || sim.ocean; $('later').hidden = !Voyage.lasting(sim); lookLabel();
  u = 0; playing = true; $('play').textContent = t('Pause'); return true;
}
const K = Math.log(601), at = x => world.fx.endT / 600 * (Math.exp(K * x) - 1), when = t => Math.log(t * 600 / world.fx.endT + 1) / K;
const DURATION = 19;
function look(to) {
  if (to === 'crater') seek(1);
  lookLabel(to); world.touched = to === 'crater';
  world.goal = { view: to === 'crater' ? world.craterView() : world.playView(u), rate: 2.4 };
}
function lookLabel(at = '') { $('look').dataset.at = at; $('look').textContent = at === 'crater' ? t('See all damage') : t('Look into the crater'); }
function seek(x) { if (street) street.p = x * street.length; else u = x; playing = false; $('play').textContent = x >= 1 ? t('Replay') : t('Play'); }
function stop() { playing = false; }

function timeline(fx) {
  const z = fx.z, ev = [];
  const add = (t, a, b) => { const x = when(t); if (x > 0.07 && x < 0.96 && ev.every(e => Math.abs(e[0] - x) > (innerWidth > 720 ? 0.13 : 0.36)) && (innerWidth > 720 || (x > 0.2 && x < 0.84))) ev.push([x, a, b]); };
  if (sim.airburst) add(sim.shockArrival(1), time(sim.shockArrival(1)), t('Blast reaches the ground'));
  for (const k of ['collapse', 'flattened', 'windows']) if (z[k]) add(sim.shockArrival(z[k] * 1000), time(sim.shockArrival(z[k] * 1000)), t('Blast at {km}', { km: dist(z[k] * 1000) }));
  if (sim.crater) add(fx.Tc * 1.6, time(fx.Tc * 1.6), t('Crater has formed'));
  $('timeMarks').innerHTML = ev.map(e => `<button type="button" style="left:${e[0] * 100}%" data-u="${e[0]}"><b>${e[1]}</b>${e[2]}</button>`).join(''); fitMarks();
}
const one = x => { const q = x.toFixed(1); return sk ? q.replace('.', ',') : q; };
function showTime(T = at(u), k = u) {
  const f = $('figure'); f.innerHTML = T < 0 ? `${one(-T)}<small>s</small>` : T < 90 ? `${T < 10 ? one(T) : nf(T)}<small>s</small>` : T < 5400 ? `${Math.floor(T / 60)}<small>min</small>${T < 600 ? ` ${String(Math.floor(T % 60)).padStart(2, '0')}<small>s</small>` : ''}` : `${nf(T / 3600, 1)}<small>h</small>`;
  f.style.setProperty('--wdth', 88); f.style.setProperty('--wght', 520); $('figureNote').textContent = T < 0 ? t('until impact') : sim.airburst ? t('since the explosion') : t('since impact');
  $('time').value = k * 1000; $('time').setAttribute('aria-valuetext', t('{time} after impact', { time: time(T) }));
}

function report() {
  const within = m => peopleWithin(state.loc, m), counted = pop[state.loc.id] || state.loc.table, dead = toll(sim, state.loc), Mt = sim.entryMegatons;
  const peak = sim.at.pressure(1);
  const head = headline(sim);
  const tnt = t('{n} of TNT', { n: Mt < 0.5 ? count(Mt * 1000, 'kiloton') : count(Mt, 'megaton') }), energy = Mt < 60 ? t('{tnt}, {n} times the Hiroshima bomb', { tnt, n: sig(Mt * 1000 / 15) }) : t('{tnt}, {n} times the largest nuclear bomb ever tested', { tnt, n: sig(Mt / 50) });
  const rows = sim.zones.filter(z => z.r > 0).map(z => `<tr data-i="${sim.zones.indexOf(z)}"><td><i style="--c:${ZONES[z.id][1]}"></i>${sim.ocean && z.id === 'crater' ? t('Seabed crater') : ZONES[z.id][0]}</td><td>${dist(z.r)}</td><td>${within(z.r) < 1 ? '0' : within(z.r) < 100 ? '<100' : sig(within(z.r)).replace(/ (million|milión\S*)/, sk ? ' mil.' : ' M').replace(/ (billion|miliard\S*|miliárd)/, sk ? ' mld.' : ' B')}</td></tr>`).join('');
  const facts = [];
  if (!rows) facts.push([t('On the ground'), peak > 500 ? t('The shock wave cracks some windows and sets off car alarms.') : t('A bright flash and a rumble. Nothing breaks.')]);
  if (sim.airburst && rows) facts.push([t('No crater'), t('The rock breaks up in the air. The blast does the damage.')]);
  if (sim.waveSource) facts.push([t('Tsunami'), t('Waves about {a} high 100 km away and {b} high after 1,000 km, reached in {time}. Very uncertain.', { a: dist(sim.at.wave(1e5)), b: dist(sim.at.wave(1e6)), time: time(sim.at.waveArrival(1e6)) })]);
  if (sim.crater && !sim.ocean) facts.push([t('Crater depth'), dist(sim.crater.depth)]);
  if (sim.treesDown > 0 && !sim.ocean) facts.push([t('Forests'), t('Trees are blown down up to {km} away', { km: dist(sim.treesDown) })]);
  if (sim.magnitude > 4) facts.push([t('Earthquake'), t(sim.magnitude > 9.5 ? 'Magnitude {m}, stronger than any ever recorded' : 'Magnitude {m}', { m: one(sim.magnitude) })]);
  const E = sim.megatons;
  if (E > 2e7) facts.push([t('The rest of the world'), t('Debris falling back heats the sky. Fires, darkness and years of winter cause a mass extinction.')]);
  else if (E > 1e6) facts.push([t('The rest of the world'), t('Dust and soot dim the sun for years. Harvests fail everywhere and billions are at risk.')]);
  else if (E > 5e4) facts.push([t('The rest of the world'), t('Enough dust to cool the climate and cut harvests far from the impact.')]);
  const y = sim.intervalYears; facts.push([t('How often'), often(y)]);
  const toll1 = !counted ? [t('Toll unknown'), t('The map of where people live didn’t load')] : sim.waveSource > 1 && dead < 1e5 ? [t('Toll unknown'), t('The tsunami would decide it, and this model doesn’t count tsunami deaths')]
    : [dead < 1 ? t('No deaths') : dead < 100 ? t('A few deaths') : count(dead, 'death'), dead < 1 ? t('expected on the first day') : state.moved ? t('on the first day, after {p} % of the people in danger got away', { p: nf(state.moved * 100, state.moved < 0.01 ? 1 : 0) }) : sim.waveSource > 1 ? t('on the first day, not counting the tsunami') : t('on the first day, without any warning')];
  const touch = matchMedia('(hover: none)').matches;
  $('report').innerHTML = `<h2>${head}</h2><p>${state.object ? t('{name}, {km} across, arrives with the energy of {energy}.', { name: cap(nameOf()), km: dist(state.diameter), energy }) : t(/^(8|11\s|18\s)/.test(dist(state.diameter)) ? 'An {name} arrives with the energy of {energy}.' : 'A {name} arrives with the energy of {energy}.', { name: nameOf(), energy })}</p>
    <p class="toll"><strong>${toll1[0]}</strong>${toll1[1]}</p>
    ${rows ? `<table><thead><tr><th scope="col">${t('Within this distance')}</th><th scope="col">${t('Radius')}</th><th scope="col">${t('People')}</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
    <dl>${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl><p class="hint">${touch ? t('Tap the ground to see what happens there.') : t('Point at the ground to see what happens there. Click to stand there.')}</p>`;
  $('report').hidden = false; $('report').scrollTop = 0;
  for (const tr of $('report').querySelectorAll('tr[data-i]')) { tr.onmouseenter = () => { world.U.uHover.value = +tr.dataset.i; }; tr.onmouseleave = () => { world.U.uHover.value = -1; }; }
}

function probe(e, hold = false) {
  const box = $('probe');
  if (!sim || body.dataset.mode !== 'impact' || world.falling) { box.hidden = true; return; }
  const spot = world.pick(e.clientX, e.clientY); if (!spot) { box.hidden = true; return; }
  const r = spot.km * 1000, out = effects(r); box.classList.toggle('held', !!hold);
  box.innerHTML = `<b>${t(sim.airburst ? '{km} from below the explosion' : '{km} from the impact', { km: dist(r) })}</b>${out.map(s => `<span>${s}</span>`).join('')}`; box.hidden = false;
  if (hold && r / 1000 > nearestStand() && r < 8e5) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t('Watch from here'); b.onclick = () => stand(spot.x, spot.z); box.append(b); }
  const w = box.offsetWidth, h = box.offsetHeight; box.style.transform = `translate(${clamp(e.clientX + 18, 8, innerWidth - w - 8)}px, ${clamp(e.clientY + 18 + h > innerHeight - 8 ? e.clientY - h - 14 : e.clientY + 18, 8, innerHeight - h - 8)}px)`;
}
/** Everything that happens at r metres, in sentences. */
function effects(r) {
  const A = sim.at, out = [];
  if (sim.crater && r < sim.crater.diameter / 2) out.push(t('Inside the crater. Everything here is vaporised, melted or thrown out.'));
  else {
    const b = A.burn(r); if (b > 0.13) out.push(b > 1 ? t('Clothes and trees catch fire at once.') : b > 0.42 ? t('Third-degree burns on bare skin.') : b > 0.25 ? t('Second-degree burns on bare skin.') : t('Skin reddens like a bad sunburn.'));
    const m = A.magnitude(r); if (m > 4) out.push(t('Ground shakes like a magnitude {m} quake after {time}.', { m: one(m), time: time(A.quakeArrival(r)) }));
    const p = A.pressure(r), T = time(A.shockArrival(r));
    if (p > 300) out.push(t(p > 6900 ? 'Blast arrives after {time}: {what}, wind {wind} km/h.' : 'Blast arrives after {time}: {what}.', { time: T, wind: sig(windSpeed(p) * 3.6), what: p > 83000 ? t('almost no building stands') : p > 34500 ? t('most houses collapse') : p > 13800 ? t('roofs and walls are badly damaged') : p > 6900 ? t('windows shatter') : p > 500 ? t('some windows crack') : t('a loud boom') }));
    const d = A.ejecta(r); if (d > 0.002) out.push(t('{depth} of debris falls from the sky.', { depth: d >= 1 ? `${nf(d, d < 10 ? 1 : 0)} m` : `${nf(d * 100, d < 0.01 ? 1 : 0)} cm` }));
    const w = A.wave(r); if (w > 0.5 && sim.ocean) out.push(t('On open water, a wave about {m} high after {time}.', { m: dist(w), time: time(A.waveArrival(r)) }));
    if (!out.length) out.push(t('No direct damage.'));
  }
  return out;
}

// ---- Standing on the ground ----
const nearestStand = () => Math.max(0.3, (sim.crater?.diameter ?? 0) / 2000 * 1.5, sim.airburst ? 0 : world.fx.rf * 1.4), FAR = 800;
const farOf = v => { const a = nearestStand(); return a * (FAR / a) ** (v / 1000); }, farTo = km => Math.round(Math.log(km / nearestStand()) / Math.log(FAR / nearestStand()) * 1000);
async function dip(change) {
  const f = world.final.uniforms.uFade, go = (a, b, ms) => new Promise(ok => { const t0 = performance.now(), tick = () => { const k = clamp((performance.now() - t0) / ms); f.value = a + (b - a) * k; k < 1 ? requestAnimationFrame(tick) : ok(); }; tick(); });
  await go(1, 0, 220); try { await change(); } finally { await wait(60); go(0, 1, 420); }
}
/** A good spot at a given distance: on land, and where people live if possible. */
function spotAt(km) {
  const { lat, lon } = state.loc; let best = null, top = -1;
  for (let i = 0; i < 24; i++) { const a = Math.PI / 2 - world.cam.az + i / 24 * 2 * Math.PI, x = km * Math.cos(a), z = km * Math.sin(a), h = world.heightAt(world.place, x, z), [la, lo] = toLatLon(lat, lon, x, z), v = (h > 0.0005 ? 1 : 0) + Math.log10(1 + density(la, lo)) * (h > 0.0005 ? 1 : 0) + (i ? 0 : 0.3); if (v > top) { top = v; best = [x, z]; } }
  return best;
}
async function stand(x, z) {
  if (!sim || busy) return false;
  busy = true; const mine = ++token; stop(); $('probe').hidden = true; $('report').hidden = true; say(t('Finding you a place to stand'));
  if (!world.fx) world.prepare(sim);
  let o; try { [o] = await Promise.all([world.scout(x, z), loadCities().catch(() => {}), loadPeople().catch(() => {})]); } catch (e) { console.error(e); say(t('Couldn’t get there. Check your connection and try again.')); busy = false; return false; }
  if (mine !== token) { busy = false; return false; }
  await dip(() => { world.enterStreet(o, sim); schedule(o.km); mode('street'); labels(); street.p = 0; frameStreet(); });
  const [la, lo] = toLatLon(state.loc.lat, state.loc.lon, o.x, o.z), c = nearest(la, lo); street.where = c && c.km < 60 ? (c.km < 2 + Math.sqrt(c.k) * 0.12 ? c.name : t('{km} {way} of {city}', { km: dist(c.km * 1000), way: c.way, city: c.name })) : degrees(la, lo);
  $('far').value = farTo(o.km); $('farOut').textContent = `${dist(o.km * 1000)}`; $('stand').textContent = t('Back to the map');
  say(o.problem ? t('No close-up map could be loaded here, so the ground looks blurry.') : ''); if (o.problem) setTimeout(() => say(''), 5000);
  busy = false; playing = true; $('play').textContent = t('Pause'); return true;
}
/** Lay out the wait: real time around each event, quick in between. */
function schedule(km) {
  const A = sim.at, m = km * 1000, M = A.magnitude(m), p = A.pressure(m), tq = A.quakeArrival(m), ta = A.shockArrival(m), ev = [[0, t('Flash')]];
  if (M > 3.5) ev.push([tq, t('Ground shakes')]); if (p > 250) ev.push([ta, t('Blast arrives')]); ev.sort((a, b) => a[0] - b[0]);
  const knots = [[0, -2.4], [2.4, 0]]; let play = 2.4, T = 0; const go = (dp, dt) => { play += dp; T += dt; knots.push([play, T]); };
  for (const [e] of ev.slice(1)) { const gap = e - T; if (gap <= 0) continue; if (gap < 9) go(gap, gap); else { go(4.5, 4.5); go(3, gap - 6); go(1.5, 1.5); } }
  go(13, 13); street = { knots, ev, length: play, p: 0, km, m, M, p0: p, tq, ta, burn: A.burn(m), last: -1 };
  const wide = innerWidth > 720, marks = []; for (const [e, w] of ev) { const x = playAt(e) / play; if (marks.every(q => Math.abs(q[0] - x) > (wide ? 0.1 : 0.3))) marks.push([x, e, w]); }
  $('timeMarks').innerHTML = marks.map(q => `<button type="button" style="left:${q[0] * 100}%" data-u="${Math.max(0, q[0] - 0.012)}"><b>${q[1] ? time(q[1]) : '0 s'}</b>${q[2]}</button>`).join(''); fitMarks();
}
const bend = (k, x, a, b) => { let i = 1; while (i < k.length - 1 && k[i][a] < x) i++; const p = k[i - 1], q = k[i]; return p[b] + (q[b] - p[b]) * clamp((x - p[a]) / (q[a] - p[a] || 1)); };
const playAt = t => bend(street.knots, t, 1, 0), timeAt = p => bend(street.knots, p, 0, 1);
function frameStreet() {
  const s = street, T = timeAt(s.p), f = world.feel(T); world.left = T < 0 ? -T : null; world.setTime(T, 0.2); showTime(T, s.p / s.length);
  if (playing) {
    if (s.last < s.ta && T >= s.ta && s.p0 > 250) { sound.boom(clamp(0.12 + (s.p0 / 40000) ** 0.4, 0.1, 1), clamp((Math.log10(sim.megatons) + 1) / 6)); if (s.p0 > 3000 && s.p0 < 60000) sound.glass(clamp(s.p0 / 12000, 0.3, 1)); }
    sound.set({ rumble: f.quake, wind: f.wind, roar: Math.max(f.heat * 0.7, f.wind * 0.8) });
  } else sound.set({});
  s.last = T; const text = tell(s, T); if ($('caption').textContent !== text) $('caption').textContent = text; $('caption').hidden = false;
}
function tell(s, T) {
  const dead = s.p0 > 83000, left = s.ta - T, wind = nf(Number((windSpeed(s.p0) * 3.6).toPrecision(2)));
  if (T < 0) return t('Look up.');
  if (s.p0 > 250 && T >= s.ta) return dead ? t('The blast hits with {wind} km/h winds. Almost nobody survives here.', { wind }) : s.p0 > 34500 ? t('The blast hits with {wind} km/h winds. Most houses collapse around you.', { wind }) : s.p0 > 13800 ? t('The blast hits. Walls crack, roofs fly off, and the wind reaches {wind} km/h.', { wind }) : s.p0 > 6900 ? t('The blast hits. Every window around you shatters.') : s.p0 > 1000 ? t('The blast hits. Some windows break and car alarms go off.') : t('A deep boom rolls over you. Nothing breaks.');
  if (s.M > 3.5 && T >= s.tq && T < s.tq + 7) return t('The ground shakes like a magnitude {m} earthquake.', { m: one(s.M) });
  if (T < 4.5) return s.burn > 1 ? t('The heat sets clothes and trees on fire.') : s.burn > 0.42 ? t('The flash burns bare skin badly.') : s.burn > 0.13 ? t('The flash is hot enough to redden your skin.') : t('A silent flash lights up the sky.');
  if (s.p0 > 250) return t('The blast is still on its way. It gets here in {time}.', { time: time(Math.max(1, left)) });
  return s.M > 3.5 && T < s.tq ? t('Silence. The shaking hasn’t reached you yet.') : t('Nothing else reaches you here.');
}
function leaveStreet() { if (!street) return; street = null; world.leaveStreet(); world.left = null; world.veil = 0; $('caption').hidden = true; $('stand').textContent = t('Watch from the ground'); sound.set({}); }
async function backToMap() {
  if (!street || busy) return; const { x, z } = world.obs; stop();
  await dip(() => { leaveStreet(); world.clearImpact(); const fx = world.prepare(sim); timeline(fx); mode('impact'); $('report').hidden = false; u = 1; world.U.uRings.value = showZones ? 1 : 0; world.setTime(at(1), 1); world.touched = false; Object.assign(world.cam, world.playView(1)); world.U.uPin.value.set(1, x, z); labels(); });
  $('play').textContent = t('Replay');
}

// ---- Two impacts side by side ----
const cap = s => s[0].toUpperCase() + s.slice(1);
const OWN = { stone: '{km} stone asteroid', rubble: '{km} rubble-pile asteroid', iron: '{km} iron asteroid', comet: '{km} comet' };
const nameOf = () => state.object ? (state.object.id === 'dinosaur-killer' ? t('the dinosaur killer') : state.object.name) : t(OWN[state.material], { km: dist(state.diameter) });
function summary() { return { head: `${nameOf()}, ${state.loc.name}`, sim, dead: toll(sim, state.loc), snap: world.snapshot() }; }
function pin() { pinned = summary(); world.keep = pinned.snap; again(); note(); }
function compare() {
  const other = summary(), row = ({ sim: s, dead, head }) => {
    const z = Object.fromEntries(s.zones.map(q => [q.id, q.r])), cell = (k, l, v) => `<dt>${k ? `<i style="--c:${ZONES[k][1]}"></i>` : ''}${l}</dt><dd>${v}</dd>`, Mt = s.entryMegatons;
    return `<article><h2>${head[0].toUpperCase() + head.slice(1)}</h2><dl>${cell('', t('Energy'), Mt < 1 ? count(Mt * 1000, 'kiloton') : count(Mt, 'megaton'))}${cell('crater', s.ocean ? t('Hole in the sea') : t('Crater'), s.airburst ? t('none, explodes in the air') : t('{km} wide', { km: dist(s.ocean ? s.cavity : s.crater.diameter) }))}${cell('collapse', t('Houses collapse to'), z.collapse ? dist(z.collapse) : t('nowhere'))}${cell('windows', t('Windows break to'), z.windows ? dist(z.windows) : t('nowhere'))}${cell('', t('Deaths'), s.waveSource > 1 && dead < 1e5 ? t('unknown, tsunami') : dead < 1 ? t('none') : sig(dead))}</dl></article>`;
  };
  $('versus').innerHTML = row(pinned) + row(other); $('versus').hidden = false; $('report').hidden = true;
  world.enterSplit(pinned.snap, other.snap); pinned.on = true; world.fx = other.snap.fx; timeline(world.fx); mode('compare'); labels(); world.U.uRings.value = showZones ? 1 : 0; $('timeMarks').innerHTML = '';
  $('again').textContent = t('Stop comparing'); world.touched = false; u = 0; playing = true; $('play').textContent = t('Pause'); world.goal = null; Object.assign(world.cam, world.splitView(0));
}
function leaveCompare(silent) {
  if (!pinned) return; const old = pinned.snap.fx, was = pinned.on; if (was) world.leaveSplit(); pinned = null; world.keep = null; if (world.fx !== old) for (const k of ['rubble', 'puffs', 'smoke']) old[k].dispose();
  $('versus').hidden = true; $('again').textContent = t('Try another asteroid');
  if (!was || silent) return;
  world.clearImpact(); timeline(world.prepare(sim)); mode('impact'); report(); labels(); u = 1; world.U.uRings.value = showZones ? 1 : 0; world.touched = false; Object.assign(world.cam, world.playView(1)); $('look').hidden = !sim.crater || sim.ocean; $('play').textContent = t('Replay');
}
function again() {
  if (pinned?.on) { leaveCompare(); return; }
  voyage.close(); state.moved = 0; stop(); leaveStreet(); sim = null; $('report').hidden = true; $('probe').hidden = true; world.clearImpact(); world.shake = 0; mode('aim'); labels(); showSize(); note(); world.hideRock = false; world.goal = { view: world.aimView(state.diameter / 1000), rate: 3 };
}

// ---- Impacts that really happened ----
async function tellStory(s, i = 0) {
  if (busy) return; story = { s, i }; body.classList.add('story'); const step = s.steps[i], loc = LOCATIONS.find(l => l.id === s.loc), mine = story;
  const box = $('story'), b = (text, main, fn) => { const q = document.createElement('button'); q.type = 'button'; q.textContent = text; if (main) q.className = 'main'; q.onclick = fn; return q; };
  box.innerHTML = `<h2>${s.name}<span>${s.when}</span></h2><p>${step.text}</p>`; const row = document.createElement('div'), end = i === s.steps.length - 1; box.append(row); box.hidden = false; insets();
  if (!end) row.append(b(s.steps[i + 1].show === 'drop' ? t('Watch it fall') : t('Next'), 1, () => tellStory(s, i + 1))); else row.append(b(t('Explore the damage'), 1, () => { endStory(); mode('impact'); report(); labels(); }));
  if (i) row.append(b(t('Start over'), 0, () => tellStory(s, 0))); row.append(b(t('Leave story'), 0, goHome));
  if (step.show === 'aim') { Object.assign(state, like(objectOf(s.rock.object)), s.rock, { object: objectOf(s.rock.object) }); syncControls(); if (state.loc === loc && world.place) again(); else await choose(loc); }
  if (step.show === 'drop') { box.classList.add('quiet'); await drop(); box.classList.remove('quiet'); }
  if (step.show === 'street') { const [x, z] = toLocal(loc.lat, loc.lon, ...step.at); await stand(x, z); }
  if (step.show === 'end' || step.show === 'crater') { if (street) await backToMap(); $('report').hidden = true; if (step.show === 'end') { u = 1; stop(); world.touched = false; } else look('crater'); }
  if (story === mine) insets();
}
function endStory() { story = null; body.classList.remove('story'); $('story').hidden = true; insets(); }
function syncControls() { $('speed').value = state.speed; $('angle').value = state.angle; $(`m-${state.material}`).checked = true; $(`s-${state.shape}`).checked = true; showSize(); }

// ---- Sharing ----
function captionText() {
  if (voyage.after) return { title: `${cap(nameOf())}, ${state.loc.name}`, sub: $('eraName').textContent, clock: $('figure').textContent };
  return { title: street ? t('{name}, {km} away', { name: cap(nameOf()), km: dist(street.km * 1000) }) : pinned?.on ? t('{a} and {b}', { a: cap(nameOf()), b: pinned.head }) : `${cap(nameOf())}, ${state.loc.name}`, sub: street ? t('Seen from here: {place}', { place: street.where ?? t('the ground') }) : headline(sim), clock: time(Math.max(0, street ? timeAt(street.p) : at(u))) };
}
const fileName = ext => `impactor-${state.loc.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${state.diameter}m.${ext}`;
const brief = t => { say(t); setTimeout(() => { if ($('status').textContent === t) say(''); }, 3500); };
async function record() {
  $('shareBox').close(); if (!Capture.canRecord) { brief(t('This browser can’t record video. Save a picture instead.')); return; }
  body.classList.add('recording'); const touch = matchMedia('(hover: none)').matches; say(touch ? t('Recording. Tap the picture to stop.') : t('Recording. Press Esc to stop.')); let quit = false; const esc = e => { if (e.key === 'Escape') quit = true; }, tapped = () => { quit = true; }; addEventListener('keydown', esc); if (touch) $('view').addEventListener('click', tapped);
  try {
    sound.wake(); if (sound.on) await Promise.race([sound.ctx?.resume(), wait(300)]); if (voyage.after) { voyage.after.x = 0; voyage.after.on = true; } else { if (street) street.p = 0; else { u = 0; world.touched = false; } playing = true; } await capture.start(captionText, sound.track());
    while ((voyage.after ? voyage.after.on : playing) && !quit) await wait(120); if (!quit) await wait(900);
    const blob = await capture.stop(); await hand(blob, fileName(blob.type.includes('mp4') ? 'mp4' : 'webm')); brief(t('Video saved.'));
  } catch (e) { console.error(e); capture.rec = null; brief(t('The recording failed. Try saving a picture instead.')); }
  finally { removeEventListener('keydown', esc); $('view').removeEventListener('click', tapped); body.classList.remove('recording'); $('play').textContent = t('Replay'); }
}

// ---- Labels that follow the 3D view ----
let tags = [];
function labels() {
  const m = body.dataset.mode; $('labels').innerHTML = ''; tags = [];
  if (m === 'globe') tags = LOCATIONS.map(l => { const b = document.createElement('button'); b.className = 'pin'; b.type = 'button'; b.tabIndex = -1; b.textContent = l.name; b.onclick = () => choose(l); return b; });
  else if (sim && ['impact', 'fall'].includes(m) && !story) tags = sim.zones.map(z => { const s = document.createElement('span'); s.className = 'ring'; s.style.setProperty('--c', ZONES[z.id][1]); s.textContent = !z.r ? '' : z.id === 'crater' ? t('{what}, {km} wide', { what: t(sim.ocean ? 'Seabed crater' : 'Crater'), km: dist(z.r * 2) }) : `${ZONES[z.id][0]}, ${dist(z.r)}`; return s; });
  $('labels').append(...tags);
}
function moveLabels() {
  if (!tags.length) return;
  const place = (el, p) => { el.style.visibility = p ? 'visible' : 'hidden'; if (p) el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; };
  if (body.dataset.mode === 'globe') { const top = innerWidth > 720 ? 0 : document.querySelector('header').getBoundingClientRect().bottom + 12; world.markers().forEach((p, i) => place(tags[i], p && p[1] > top ? p : null)); }
  else if (sim && tags.length) {
    const front = world.U.uShockR.value, face = Math.PI / 2 - world.cam.az, used = [], wide = innerWidth > 720;
    const right = wide ? innerWidth - 366 : innerWidth - 8, low = wide ? innerHeight - 170 : $('report').getBoundingClientRect().top - 12;
    sim.zones.forEach((z, i) => {
      const km = z.r / 1000, on = km && showZones && body.dataset.mode === 'impact' && (front >= km || i === 0) && km > world.cam.dist * 0.018, w = tags[i].offsetWidth;
      let at = null;
      // Try the right-hand side of the ring first, then the left; skip a label rather than overlap one
      for (const side of [-1, 1]) for (const turn of [0.5 + i * 0.42, 1.2, 0.2]) {
        if (!on || at) break;
        const p = world.project(km, face + side * turn); if (!p) continue;
        const x = side < 0 ? p[0] : p[0] - w - 16;
        if (x > 4 && x + w + 8 < right && p[1] > 60 && p[1] < low && !used.some(q => Math.abs(q[1] - p[1]) < 18 && x < q[0] + q[2] + 8 && q[0] < x + w + 8)) at = [x, p[1], w];
      }
      if (at) used.push(at); place(tags[i], at);
    });
  }
}

// ---- Wiring ----
function wire() {
  finder(); $('stories').append(...STORIES.map(q => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${q.name}<span>${q.when}</span>`; b.onclick = () => tellStory(q); return b; }));
  $('places').append(...LOCATIONS.filter(l => !l.story).map(l => { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = l.id; b.textContent = l.name; b.onclick = () => choose(l); let t; b.onpointerenter = () => { t = setTimeout(() => world.loadPlace(l).catch(() => {}), 180); }; b.onpointerleave = () => clearTimeout(t); return b; }));
  $('sizeMarks').innerHTML = FAMOUS.map(([id, w, minor]) => { const o = objectOf(id); return `<button type="button" class="${minor ? 'minor' : ''}" data-id="${id}" style="left:${sizeTo(o.diameter) / 10}%"><b>${o.name}</b>${w}</button>`; }).join('');
  $('sizeMarks').onclick = e => { const b = e.target.closest('button'); if (b) meet(objectOf(b.dataset.id)); };
  $('rockPrev').onclick = () => step(-1); $('rockNext').onclick = () => step(1); $('rockAll').onclick = openGallery; $('rockTune').onclick = () => { const on = body.classList.toggle('tune'); $('rockTune').setAttribute('aria-pressed', on); $('rockTune').textContent = on ? t('Done') : t('Adjust'); insets(); }; world.onShape = () => { if (body.dataset.mode === 'aim' && !busy) world.goal = { view: { ...world.aimView(state.diameter / 1000), az: world.cam.az }, rate: 4 }; };
  $('size').oninput = e => change({ diameter: sizeOf(+e.target.value) });
  $('speed').oninput = e => change({ speed: +e.target.value }); $('angle').oninput = e => change({ angle: +e.target.value });
  $('settings').onchange = e => { if (e.target.name === 'material') change({ material: e.target.value }); if (e.target.name === 'shape') change({ shape: e.target.value }); };
  $('settings').onsubmit = e => { e.preventDefault(); drop(); };
  $('time').oninput = e => (voyage.after ? voyage.after.seek : seek)(Math.min(1, +e.target.value / 1000));
  $('timeMarks').onclick = e => { const b = e.target.closest('button'); if (b) (voyage.after ? voyage.after.seek : seek)(+b.dataset.u); };
  $('play').onclick = () => { sound.wake(); if (voyage.after) { voyage.after.toggle(); return; } if (street ? street.p >= street.length : u >= 1) { if (street) street.p = 0; else { u = 0; world.touched = false; lookLabel(); } } playing = !playing; $('play').textContent = playing ? t('Pause') : t('Play'); };
  $('again').onclick = again;
  $('stand').onclick = () => { if (street) { backToMap(); return; } if (!sim) return; const w = world.fx.z.windows * 0.75, km = clamp(w || (sim.airburst ? sim.burstHeight / 1000 : 5), nearestStand() * 1.05, 400); stand(...spotAt(km)); };
  $('far').oninput = e => { $('farOut').textContent = dist(farOf(+e.target.value) * 1000); };
  $('far').onchange = e => { const o = world.obs; if (!o) return; const km = farOf(+e.target.value), k = km / (o.km || 1); let [x, z] = [o.x * k, o.z * k]; if (world.heightAt(world.place, x, z) < 0.0005) [x, z] = spotAt(km); stand(x, z); };
  $('versusStart').onclick = pin;
  $('share').onclick = () => { $('shareVideo').hidden = !Capture.canRecord; $('shareBox').showModal(); };
  $('shareLink').onclick = async () => { $('shareBox').close(); try { await navigator.clipboard.writeText(location.href); brief(t('Link copied.')); } catch { brief(t('Couldn’t copy. The link is in the address bar.')); } };
  $('sharePicture').onclick = async () => { $('shareBox').close(); try { await hand(await capture.picture(captionText), fileName('png')); brief(t('Picture saved.')); } catch (e) { console.error(e); brief(t('Couldn’t save the picture.')); } };
  $('shareVideo').onclick = record;
  $('night').onclick = () => { state.night = !state.night; world.night = state.night; $('night').setAttribute('aria-pressed', state.night); remember(); };
  for (const e of ['pointerup', 'keydown']) addEventListener(e, () => sound.wake(), { once: true, capture: true });   // start sound early, not in the middle of a drop
  $('sound').setAttribute('aria-pressed', sound.on); $('sound').onclick = () => { sound.toggle(!sound.on); store.set('sound', sound.on ? 'on' : 'off'); $('sound').setAttribute('aria-pressed', sound.on); };
  $('home').onclick = goHome; $('lang').onclick = () => setLang(sk ? 'en' : 'sk'); $('lang').innerHTML = sk ? '<span>English</span><abbr>EN</abbr>' : '<span>Slovensky</span><abbr>SK</abbr>'; $('lang').ariaLabel = sk ? 'English' : 'Slovensky'; $('lang').lang = sk ? 'en' : 'sk';
  $('mesh').onclick = e => { const on = world.U.uMesh.value ? 0 : 1; world.U.uMesh.value = on; e.target.setAttribute('aria-pressed', !!on); };
  $('zones').onclick = e => { showZones = !showZones; world.U.uRings.value = showZones ? 1 : 0; e.target.setAttribute('aria-pressed', showZones); };
  const motion = () => { $('motion').setAttribute('aria-pressed', !reduced); world.reduced = reduced; };
  $('motion').onclick = () => { reduced = !reduced; store.set('motion', reduced ? 'less' : 'full'); motion(); }; motion();
  $('look').onclick = () => look($('look').dataset.at === 'crater' ? 'zones' : 'crater');
  $('about').onclick = () => $('aboutBox').showModal();
  for (const d of ['aboutBox', 'shareBox', 'galleryBox']) $(d).onclick = e => { if (e.target === $(d)) $(d).close(); };
  const v = $('view'); v.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons && !$('probe').classList.contains('held')) probe(e); }); v.addEventListener('pointerleave', () => { if (!$('probe').classList.contains('held')) $('probe').hidden = true; });
  let down = null; v.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; $('probe').hidden = true; $('probe').classList.remove('held'); });
  v.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) tap(e); });
  addEventListener('wheel', () => { $('probe').classList.remove('held'); $('probe').hidden = true; }, { passive: true });
  addEventListener('resize', insets); new ResizeObserver(insets).observe(document.querySelector('.dock'));
  addEventListener('keydown', e => { if (e.code === 'Space' && ['impact', 'street', 'compare', 'after'].includes(body.dataset.mode) && !/BUTTON|INPUT/.test(document.activeElement.tagName)) { e.preventDefault(); $('play').click(); }
    const go = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, 30], ArrowDown: [0, -30], '+': 0.85, '=': 0.85, '-': 1.18 }[e.key];
    if (go && world.space.on && world.space.on !== 'near' && document.activeElement.tagName !== 'INPUT') { Array.isArray(go) ? world.space.orbit(...go) : world.space.zoom(go); return; }
    if (go && !world.space.on && !world.falling && !world.obs && !document.querySelector('dialog[open]') && document.activeElement.tagName !== 'INPUT') { world.touched = true; world.goal = null; Array.isArray(go) ? world.orbit(...go) : world.zoom(go); }
  });
}

/** A click on the ground: pick a target on the globe, move it when aiming, ask about it afterwards. */
function tap(e) {
  const m = body.dataset.mode; if (m === 'impact' && !story) { probe(e, true); return; }
  const p = m === 'globe' || (m === 'aim' && !busy && !story) ? world.pick(e.clientX, e.clientY) : null; if (!p) return;
  if (m === 'globe') { choose(anywhere(p.lat, p.lon)); return; }
  if (p.km < Math.max(0.15, world.cam.dist * 0.04)) return;
  const box = $('probe'), b = document.createElement('button'); b.type = 'button'; b.textContent = t('Aim here instead'); b.onclick = () => { box.hidden = true; choose(anywhere(p.lat, p.lon)); };
  box.innerHTML = `<b>${t('{km} from the target', { km: dist(p.km * 1000) })}</b>`; box.append(b); box.classList.add('held'); box.hidden = false; box.style.transform = `translate(${clamp(e.clientX + 14, 8, innerWidth - 240)}px, ${clamp(e.clientY + 14, 8, innerHeight - 100)}px)`;
}
/** Type-ahead search over 32,000 towns. */
function finder() {
  const box = $('find'), list = $('found'); let hits = [], on = 0;
  const close = () => { list.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); };
  const pick = h => { if (!h) return; close(); box.value = ''; box.blur(); choose(h.point ? anywhere(h.lat, h.lon) : LOCATIONS.find(l => !l.story && l.city && toLocal(l.lat, l.lon, h.lat, h.lon).every(v => Math.abs(v) < 6) && (h.en ?? h.name).startsWith(l.en)) ?? anywhere(h.lat, h.lon, h)); };
  const show = () => {
    const q = box.value.trim(); if (q.length < 2) { close(); return; } hits = search(q); on = 0; list.innerHTML = '';
    list.append(...(hits.length ? hits.map((h, i) => { const li = document.createElement('li'); li.id = `hit${i}`; li.role = 'option'; li.ariaSelected = i === 0; li.textContent = h.point ? degrees(h.lat, h.lon) : h.name; if (!h.point) { const s = document.createElement('span'); s.textContent = country(h.cc); li.append(s); } li.onpointerdown = e => { e.preventDefault(); pick(h); }; return li; }) : [Object.assign(document.createElement('li'), { className: 'none', textContent: t('No town by that name. Click the globe, or type coordinates like 48.1, 17.1') })]));
    list.hidden = false; box.setAttribute('aria-expanded', 'true'); if (hits.length) box.setAttribute('aria-activedescendant', 'hit0');
  };
  box.onfocus = () => { loadCities().then(show, () => { list.innerHTML = `<li class="none">${t('Couldn’t load the list of towns. Check your connection.')}</li>`; list.hidden = false; }); }; box.oninput = show; box.onblur = close;
  box.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); pick(hits[on]); } else if (e.key === 'Escape') { close(); box.blur(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) { e.preventDefault(); list.children[on].ariaSelected = false; on = (on + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; list.children[on].ariaSelected = true; box.setAttribute('aria-activedescendant', `hit${on}`); }
  };
}

const at0 = () => world.fx ? at(u) : 0;
let last = 0;
let awake = 0, odd = false;
for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'input', 'click', 'resize']) addEventListener(e, () => { awake = performance.now(); }, { passive: true, capture: true });
function loop(now) {
  // Nothing moving but the clouds and the odd ripple: draw every other frame and spare the battery
  if (playing || busy || voyage.run || voyage.after?.on || world.falling || capture.rec || capture.want) awake = now;
  world.resting = now - awake > 2500; odd = !odd; if (world.resting && odd) { requestAnimationFrame(loop); return; }
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const m = body.dataset.mode, two = m === 'compare' && world.split;
  voyage.frame(dt);
  if (world.space.on) { /* the trips into space keep their own time */ }
  else if (street && m === 'street') {
    if (playing) { street.p = Math.min(street.length, street.p + dt); if (street.p >= street.length) { playing = false; $('play').textContent = t('Replay'); } }
    frameStreet();
  } else if (world.fx && (m === 'impact' || two)) {
    if (playing) { u = Math.min(1, u + dt / DURATION); if (u >= 1) { playing = false; $('play').textContent = t('Replay'); } }
    if (!two) world.setTime(at(u), u); showTime(); sound.set(playing ? { rumble: Math.exp(-u * 3.2) * 0.8, roar: Math.exp(-u * 6) * 0.6, wind: 0.12 * (1 - u) } : {});
    if (!world.touched) world.goal = { view: two ? world.splitView(u) : world.playView(u), rate: 4 };
  } else if (m !== 'after') sound.set(m === 'fall' ? { roar: 0.75, wind: 0.5 } : {});
  world.render(now, at0(), u); if (world.space.on) voyage.tags(); capture.frame(); moveLabels(); requestAnimationFrame(loop);
}

async function start() {
  const loader = new Loader(reduced); await loader.paint();
  try { world = new World($('view'), { reducedMotion: reduced }); }
  catch (e) { console.error(e); loader.fail(t('This needs WebGL 2. Turn on hardware acceleration or try another browser.')); return; }
  capture = new Capture($('view')); wire(); showSize(); world.cam.dist = globeDist(); world.cam.el = 1.2;
  const done = n => loader.done(n), nice = (n, p) => p.catch(e => console.warn(n, e.message)).then(() => done(n));   // these can be fetched again when needed
  try {
    [pop] = await Promise.all([loadJSON('population.json').then(p => (done('table'), p)), world.loadGlobe(done), nice('people', loadPeople()), nice('towns', loadCities())]);
    sound.prepare(); await world.warm(done);
  }
  catch (e) { console.error(e); loader.fail(t('Couldn’t load the map data. Check your connection and reload. Opening the file directly doesn’t work: it needs a web server.')); return; }
  // The listed places are 20 MB, so phones fetch only the one that is picked
  loader.finish(); if (!world.small) setTimeout(() => prefetch(LOCATIONS, () => !busy && !document.hidden), 4000); mode('globe'); labels(); Object.assign(world.insetNow, world.inset); last = performance.now(); requestAnimationFrame(loop);
  const t0 = performance.now(), fade = () => { const k = clamp((performance.now() - t0) / 900); world.final.uniforms.uFade.value = k; if (k < 1) requestAnimationFrame(fade); }; fade();
  const [id, d, s, a, m, ...more] = decodeURIComponent(location.hash.slice(1)).split('/'), xy = id.match(/^at:(-?[\d.]+),(-?[\d.]+)$/), loc = LOCATIONS.find(l => l.id === id) ?? (xy && Math.abs(xy[1]) <= 90 && Math.abs(xy[2]) <= 180 ? anywhere(+xy[1], +xy[2]) : null);
  state.seed = +more.find(x => /^s\d{1,4}$/.test(x))?.slice(1) || null;
  if (more.includes('night')) { state.night = world.night = true; $('night').setAttribute('aria-pressed', true); }
  if (loc) {
    if (d) Object.assign(state, { diameter: clamp(+d || 340, 10, 20000), speed: clamp(+s || 20, 11, 72), angle: clamp(+a || 45, 10, 90), material: m in MATERIALS ? m : 'stone', shape: more.find(x => SHAPES[x]?.label) ?? 'rough', object: null, density: null });
    const o = more.map(objectOf).find(Boolean); if (o) Object.assign(state, like(o), { speed: state.speed, angle: state.angle });
    syncControls(); choose(loc);
  }
}
if (params.has('debug')) window.app = { voyage, missing, stand, meet, OBJECTS, objectOf, openGallery, pin, tellStory, STORIES, anywhere, sound, get street() { return street; }, get world() { return world; }, state, choose, drop, change, seek, get u() { return u; }, get sim() { return sim; }, get busy() { return busy; } };
start();
