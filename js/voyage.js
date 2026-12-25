// The trips into space: the arrival, an asteroid's real path, the attempt to stop it, and Earth in the years after.
import { t, nf, sig, dist, span, time, count, monthYear } from './i18n.js';
import { PATHS, WINDOW, lap, where, PLANETS, AU, DAYS, collision, dateOf, today } from './orbits.js';
import { METHODS, warnOf, warnTo, deflect, enough, evacuated } from './deflect.js';
import { aftermath, lasting } from './aftermath.js';
import { chronicle, marks, landed, newSeed } from './land.js';
import { simulate, MATERIALS } from './physics.js';
import { toLatLon, distance } from './geo.js';
import { loadCities, loadPeople, bigTowns } from './people.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), step = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const YEAR = 365.25 * 86400, DAY = 86400;

export class Voyage {
  constructor(app) {
    this.app = app; this.seen = new Set(); this.plan = { method: 'probe', count: 1, warning: 10 }; this.run = null; this.waves = new WeakMap();
    const { $ } = app; $('skip').onclick = () => { if (this.run) this.run.skip = true; }; $('rockPath').onclick = () => this.path(); $('rockStop').onclick = () => this.mission(); $('later').onclick = () => (this.after ? this.leave() : this.later());
    addEventListener('keydown', e => { if (e.key !== 'Escape' || document.querySelector('dialog[open]') || document.body.classList.contains('recording')) return; if (this.run?.skippable) this.run.skip = true; else if (this.after) this.leave(); else if (this.view) this.back(); });
  }
  get space() { return this.app.world.space; }
  get name() { return this.app.state.object ? this.app.state.object.name : t('The asteroid'); }
  /** The same in the middle of a sentence. */
  get named() { const o = this.app.state.object; return !o ? t('the asteroid') : o.id === 'dinosaur-killer' ? t('the dinosaur killer') : o.name; }
  get rock() { const s = this.app.state; return { ...s, density: s.density || MATERIALS[s.material].density }; }

  // ---- Every frame ----
  frame(dt) {
    this.view?.frame?.(dt);
  }
  tags() {
    const box = this.app.$('spaceTags'), want = this.marks?.() ?? [], used = [], p = this.app.$('voyage').getBoundingClientRect(), under = q => p.width && q[0] + 60 > p.left && q[0] < p.right && q[1] > p.top - 8 && q[1] < p.bottom + 8; while (box.children.length < want.length) box.append(document.createElement('span'));
    [...box.children].forEach((el, i) => { const w = want[i]; let on = w?.at; if (on && (under(on) || used.some(u => Math.abs(u[0] - on[0]) < 78 && Math.abs(u[1] - on[1]) < 20))) on = null; el.style.visibility = on ? 'visible' : 'hidden'; if (!on) return; used.push(on); if (el.textContent !== w.text) el.textContent = w.text; if (el.className !== (w.kind ?? '')) el.className = w.kind ?? ''; el.style.transform = `translate(${on[0].toFixed(1)}px, ${on[1].toFixed(1)}px)`; });
  }
  panel(html) { const p = this.app.$('voyage'); p.innerHTML = html; p.removeAttribute('data-rim'); p.hidden = false; p.scrollTop = 0; this.app.insets(); return p; }
  close() { this.space.closeMap(); this.space.on = null; if (this.app.world.obs?.rim) this.app.world.leaveStreet(); if (this.app.world.aged) this.app.world.young(); this.view = null; this.marks = null; this.run = null; this.after = null; this.app.$('voyage').hidden = true; this.app.$('caption').hidden = true; this.app.$('spaceTags').innerHTML = ''; this.app.$('skip').hidden = true; }
  /** Back to the rock above its target. */
  async back() { if (this.moving) return; this.moving = true; await this.app.dip(() => { this.close(); this.app.toAim(); }); this.moving = false; }
  /** Play something over a number of seconds; false if the visitor skips it. */
  play(seconds, onFrame, skippable = true) {
    return new Promise(done => {
      const run = this.run = { t: 0, skip: false, skippable }; this.app.$('skip').hidden = !skippable;
      let then = performance.now();   // real time, so that a slow device doesn't stretch it
      this.view = { frame: dt => { const now = performance.now(); run.t += Math.min(0.3, (now - then) / 1000); then = now; const k = clamp(run.t / seconds); onFrame(k, dt); if (run.skip || k >= 1) { this.view = null; this.run = null; this.app.$('skip').hidden = true; done(!run.skip); } } };
    });
  }

  // ---- The arrival ----
  /** Resolves when the asteroid is about to enter the atmosphere. */
  async arrive() {
    const { app } = this, { state } = app, key = state.object?.id ?? 'own'; if (app.reduced() || app.quick || this.seen.has(key)) return;
    this.seen.add(key); const s = this.space, c = app.$('caption'), at = { lat: state.loc.lat, lon: state.loc.lon, speed: state.speed }; app.sound.wake();
    await app.dip(() => { app.mode('arrive'); s.approach(at); c.textContent = ''; c.hidden = false; });
    await this.play(7.4, k => {
      s.k = k; const km = Math.max(0, s.leg(k).d * 1000 - 6371), left = span(km / state.speed); app.sound.set({ rumble: 0.25 + k * 0.3, roar: k ** 4 * 0.5 });
      const text = k < 0.3 ? t('{name} passes the Moon. {time} to go.', { name: this.name, time: left }) : t('{km} to go. It covers {v} km every second.', { km: dist(km * 1000), v: state.speed }); if (c.textContent !== text) c.textContent = text;
    });
    app.sound.set({}); await app.dip(() => { this.close(); app.mode('fall'); });
  }

  // ---- Its real path ----
  async path() {
    const { app } = this, { state } = app, o = state.object, orbit = o && PATHS[o.id]; if (!orbit || app.busy() || this.moving) return; this.moving = true;
    const [q, e] = orbit, far = e < 1 ? q * (1 + e) / (1 - e) : 6, T = lap(orbit), now = today(), w = WINDOW[o.id] ?? [], from = w[0] ?? now, to = w[1] ?? from + (w[2] ?? Math.max(2, Math.min(6, 2 * T / DAYS))) * DAYS, au = x => t('{n} million km', { n: nf(x * AU / 1e6) });
    await app.dip(() => { app.mode('path'); this.space.openMap(orbit, { day: from, far: Math.max(far, 1.7) }); });
    const p = this.panel(`<h2>${o.name}</h2><p class="kind">${t('Its path round the Sun')}</p>
      <dl><div><dt>${t('One lap')}</dt><dd>${e < 1 ? (T < 2 * DAYS ? count(T, 'day') : `${nf(T / DAYS, 1)} ${t('years')}`) : t('It never comes back')}</dd></div><div><dt>${t('Nearest the Sun')}</dt><dd>${au(q)}</dd></div>${e < 1 ? `<div><dt>${t('Farthest')}</dt><dd>${au(far)}</dd></div>` : ''}<div><dt>${t('From Earth')}</dt><dd id="gap"></dd></div></dl>
      <label class="slide"><b id="when"></b><input id="whenAt" type="range" min="0" max="1000" value="0" aria-label="${t('Date')}"></label>
      <div class="turn"><button type="button" id="pathPlay">${t('Pause')}</button><button type="button" id="pathBack">${t('Back to {place}', { place: state.loc.name })}</button></div>`);
    const $ = app.$, slide = $('whenAt'); let x = 0, going = true; const label = () => { $('pathPlay').textContent = going ? t('Pause') : x >= 1 ? t('Replay') : t('Play'); };
    slide.oninput = () => { x = slide.value / 1000; going = false; label(); }; $('pathPlay').onclick = () => { if (x >= 1) x = 0; going = !going; label(); }; $('pathBack').onclick = () => this.back();
    this.marks = () => this.space.markers?.map(([n, at]) => ({ at, text: n === 'me' ? o.name : t(n), kind: n === 'me' ? 'me' : '' })) ?? [];
    this.view = { frame: dt => {
      if (going) { x = Math.min(1, x + dt / 22); if (x >= 1) { going = false; label(); } slide.value = x * 1000; }
      const day = from + (to - from) * x, a = where(orbit, day), b = where(PLANETS.Earth, day), gap = Math.hypot(...a.map((v, i) => v - b[i])) * AU; this.space.day = day;
      const W = monthYear(dateOf(day)); if ($('when').textContent !== W) { $('when').textContent = W; slide.setAttribute('aria-valuetext', W); } const g = gap < 1.5e6 ? t('less than 2 million km') : t('{n} million km', { n: sig(gap / 1e6) }); if ($('gap').textContent !== g) $('gap').textContent = g;
    } }; this.moving = false; p.querySelector('button')?.focus({ preventScroll: true });
  }

  // ---- Trying to stop it ----
  async mission() {
    const { app } = this, { state, $ } = app; if (app.busy() || this.moving) return; this.moving = true; this.ready = Promise.allSettled([loadPeople(), loadCities()]); const o = state.object, orbit = o && PATHS[o.id], meet = this.meet = collision(orbit), far = meet.body[1] < 1 ? meet.body[0] * (1 + meet.body[1]) / (1 - meet.body[1]) : 4;
    await app.dip(() => { this.close(); app.mode('mission'); this.space.openMap(meet.body, { earth: meet.earth, day: -200, far: clamp(far, 1.6, 3.4) }); this.space.pushed = null; });
    const W = this.plan, ask = Object.entries({ probe: t('Heavy probe'), nuke: t('Nuclear blast'), tug: t('Gravity tractor'), move: t('Move people away') });
    const about = { probe: t('Rams it at 10 km/s. NASA’s DART did this in 2022; this one is 13 times heavier.'), nuke: t('A one-megaton bomb goes off beside it. That pushes the asteroid, or blows it apart.'), tug: t('A 20-tonne spacecraft hovers next to it for years and pulls it aside with its own gravity.'), move: t('Leave the asteroid alone and empty the danger zone. About a million people a day can get out.') };
    this.panel(`<h2>${t('Try to stop it')}</h2><p>${t('What if {name} were on course for {place}? It would have to pass at least {km} further out to miss Earth.', { name: this.named, place: state.loc.name, km: dist(deflect(this.rock, W).need * 1000) })}</p>
      <label class="slide">${t('Warning')} <b id="warnOut"></b><input id="warn" type="range" min="0" max="1000" value="${warnTo(W.warning)}"></label>
      <fieldset class="pick"><legend>${t('What do you do?')}</legend>${ask.map(([id, n]) => `<input type="radio" name="method" id="do-${id}" value="${id}" ${W.method === id ? 'checked' : ''}><label for="do-${id}">${n}</label>`).join('')}</fieldset>
      <p id="aboutIt" class="small"></p><label class="slide" id="manyBox">${t('How many')} <b id="manyOut"></b><input id="many" type="range" min="1" max="20" value="${W.count}"></label><p id="lead" class="small"></p>
      <div class="turn"><button type="button" class="main" id="launch"></button><button type="button" id="missionBack">${t('Back to {place}', { place: state.loc.name })}</button></div>`);
    const show = () => {
      $('warnOut').textContent = span(W.warning * YEAR); $('manyOut').textContent = W.count; $('aboutIt').textContent = about[W.method]; $('manyBox').hidden = W.method === 'move'; const prep = METHODS[W.method].prep, left = W.warning - prep;
      $('lead').textContent = W.method === 'move' ? t('{n} people live where windows would break or worse.', { n: sig(this.danger().people) }) : left > 0 ? t('Building it and flying there takes {a}. That leaves {b} for the push to add up.', { a: count(prep, 'year'), b: span(left * YEAR) }) : t('Building it and flying there takes {a}. There isn’t enough time.', { a: count(prep, 'year') });
      $('launch').textContent = W.method === 'move' ? t('Move them') : t('Launch'); $('launch').disabled = W.method !== 'move' && left <= 0; app.insets();
    };
    $('warn').oninput = e => { const y = warnOf(+e.target.value); W.warning = y > 1.5 ? Math.round(y) : y; show(); }; $('many').oninput = e => { W.count = +e.target.value; show(); };
    for (const r of $('voyage').querySelectorAll('input[name=method]')) r.onchange = () => { W.method = r.value; show(); };
    $('launch').onclick = () => (W.method === 'move' ? this.evacuate() : this.launch()); $('missionBack').onclick = () => this.back(); show();
    this.marks = () => this.space.markers?.map(([n, at]) => ({ at, text: n === 'me' ? this.name : t(n), kind: n === 'me' ? 'me' : '' })) ?? [];
    let d = -200; this.view = { frame: dt => { d += dt * 14; if (d > -8) d = -8 - lap(meet.body[1] < 1 ? meet.body : [1, 0]) * 0.55; this.space.day = d; } }; this.moving = false;
  }
  danger() { const { state } = this.app, s = simulate({ ...state, waterDepth: this.app.depth() }), r = s.zones.find(z => z.id === 'windows').r || s.zones.find(z => z.id === 'collapse').r; return { r, people: this.app.peopleWithin(state.loc, r), sim: s }; }
  async evacuate() { const { app } = this, share = evacuated(this.plan.warning, this.danger().people); this.moving = true; await app.dip(() => { this.close(); app.toAim(); }); this.moving = false; app.state.moved = share; app.drop(); }

  async launch() {
    const { app } = this, { $, state } = app, W = { ...this.plan }, out = deflect(this.rock, W), s = this.space, V0 = s.camera.position.clone(), hitDay = -out.lead * DAYS, go = Math.max(-W.warning * DAYS, hitDay - Math.min(500, METHODS[W.method].prep * DAYS * 0.45)); let done = false;
    app.mode('launch'); app.sound.wake(); const c = $('caption'); c.hidden = false; $('voyage').hidden = true; app.insets(); const at = d => { const [x, y, z] = where(this.meet.body, d); return V0.clone().set(x, z, -y); };
    const b = at(hitDay), A = where(this.meet.earth, go), Z = where(this.meet.body, hitDay), turn = Math.atan2(A[1], A[0]), arc = ((Math.atan2(Z[1], Z[0]) - turn - 0.8) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) + 0.8, ra = Math.hypot(A[0], A[1]), rz = Math.hypot(Z[0], Z[1]);
    const flight = f => { const w = turn + arc * f, r = ra + (rz - ra) * f; return V0.clone().set(Math.cos(w) * r, Z[2] * f, -Math.sin(w) * r); };   // round the Sun, as real probes go
    const push = clamp(Math.sqrt(out.shift / out.need), 0.12, 1.15), many = W.count > 1;
    // A few laps are plenty to watch, however long the warning is
    const start = -Math.min(W.warning * DAYS, 0.4 * DAYS - go), seconds = 11, dayAt = k => k < 0.45 ? start + (hitDay - start) * (k / 0.45) : hitDay * (1 - ((k - 0.45) / 0.55) ** 0.8);
    const finished = await this.play(seconds, k => {
      const d = dayAt(k); s.day = d; const f = clamp((d - go) / Math.max(1, hitDay - go)); s.ship.visible = f > 0 && (W.method === 'tug' || !done); s.ship.material.uniforms.uAt.value.copy(done && W.method === 'tug' ? (s.here ?? b) : flight(f));
      if (!done && d >= hitDay) { done = true; if (W.method !== 'tug') { s.flash.material.uniforms.uAt.value.copy(b); s.flash.visible = true; this.boomAt = k; app.sound.boom(W.method === 'nuke' ? 0.7 : 0.35, 0.3); } if (!out.broken) s.bend(push); }
      if (done && s.flash.visible) { const q = Math.exp(-(k - this.boomAt) * 26); s.flash.material.uniforms.uK.value = q * (W.method === 'nuke' ? 16 : 6); if (q < 0.01) s.flash.visible = false; }
      const left = span(Math.max(DAY, -d * DAY)), text = d < go ? t('Getting ready. {time} until it reaches Earth.', { time: left }) : !done ? (many ? t('They are on their way. {time} to go.', { time: left }) : t('It is on its way. {time} to go.', { time: left })) : out.broken ? t('It breaks apart! {time} to go.', { time: left }) : W.method === 'tug' ? t('The tractor is pulling. {time} to go.', { time: left }) : t('A push of {v} per second. {time} to go.', { v: this.small(out.dv), time: left }); if (c.textContent !== text) c.textContent = text;
    });
    void finished; s.ship.visible = s.flash.visible = false;
    if (out.miss) {
      await app.dip(() => { this.space.closeMap(); this.marks = null; $('spaceTags').innerHTML = ''; app.mode('flyby'); s.approach({ lat: state.loc.lat, lon: state.loc.lon, speed: state.speed, closest: (out.broken ? 14000 : out.closest) / 1000, pieces: out.broken }); });
      await this.play(9, k => { s.k = k * 0.93; const g = s.leg(s.k), text = g.s > 0 ? t('{km} from Earth', { km: dist(Math.max(0, g.d * 1000 - 6371) * 1000) }) : out.broken ? t('The pieces fly past.') : t('It flies past!'); if (c.textContent !== text) c.textContent = text; app.sound.set({ rumble: 0.5 * Math.exp(-(((s.k - 0.6) / 0.16) ** 2)) }); });
      app.sound.set({});
    }
    await this.ready; c.hidden = true; this.result(W, out);
  }
  small(v) { return v >= 1 ? `${nf(v, 1)} m` : v >= 0.01 ? `${nf(v * 100, v < 0.1 ? 1 : 0)} cm` : v >= 1e-4 ? `${nf(v * 1000, v < 0.01 ? 1 : 0)} mm` : t('less than 0.1 mm'); }
  result(W, out) {
    const { app } = this, { $, state } = app, { sim } = this.danger(), saved = app.toll(sim, state.loc), hint = out.miss ? null : enough(this.rock, W); let head, text, go = '', act = null;
    if (out.miss) {
      head = out.broken ? t('Blown apart') : t('It misses Earth!');
      text = out.broken ? t('The pieces had {time} to spread out. Nearly all of them fly past, and the small ones that don’t burn up as shooting stars.', { time: span(out.lead * YEAR) }) : t('It passes {km} above the ground{note}.', { km: dist(out.height * 1000), note: out.height < 35786 ? t(', closer than TV satellites') : out.height > 384400 ? t(', farther than the Moon') : '' });
    } else {
      const [x, z] = [0.703 * out.moved, -0.711 * out.moved], [lat, lon] = toLatLon(state.loc.lat, state.loc.lon, x, z), far = out.moved > 30, spot = far ? app.anywhere(lat, lon) : state.loc; if (far) try { app.describe(spot); } catch { /* no map of towns: the coordinates will do */ }
      head = t('It still hits'); const tip = !hint ? t('Nothing we could launch today would stop an asteroid this big.') : hint.warning ? t('Even 20 of them would need {y} of warning.', { y: count(hint.warning, 'year') }) : t('{n} of them would have been enough.', { n: hint.count });
      text = out.broken ? t('It broke up too late. The largest piece is still on its way to {place}.', { place: state.loc.name }) : far ? t('It moved by {km} and now comes down here: {place}. It needed {need}.', { km: dist(out.shift * 1000), place: spot.name, need: dist(out.need * 1000) }) : t('It moved by {km}. It needed {need}.', { km: dist(Math.max(1, out.shift * 1000)), need: dist(out.need * 1000) }); text += ` ${tip}`;
      go = `<button type="button" class="main" id="fallNow">${far ? t('Watch it fall there') : t('Watch it fall')}</button>`; act = async () => { this.moving = true; await app.dip(() => this.close()); this.moving = false; app.toAim(); if (out.broken) app.change({ diameter: Math.max(10, Math.round(state.diameter * 0.35)) }); else if (far) app.change({ angle: clamp(Math.round(out.angle / 5) * 5, 10, 90) }); if (far) await app.choose(spot); app.drop(); };
    }
    app.mode(out.miss ? 'flyby' : 'mission'); this.panel(`<h2>${head}</h2>${out.miss && saved >= 100 ? `<p class="toll"><strong>${t('{n} saved', { n: count(saved, 'person') })}</strong>${t('who live around {place}', { place: state.loc.name })}</p>` : ''}<p>${text}</p><div class="turn">${go}<button type="button" class="${out.miss ? 'main' : ''}" id="retry">${out.miss ? t('Try another way') : t('Try again')}</button><button type="button" id="resultBack">${t('Back to {place}', { place: state.loc.name })}</button></div>`);
    $('retry').onclick = () => this.mission(); $('resultBack').onclick = () => this.back(); if (act) $('fallNow').onclick = act; $('voyage').querySelector('button').focus({ preventScroll: true });
    if (!out.miss) this.view = { frame: () => { this.space.day = 0; } };
  }

  // ---- The years after ----
  static lasting = sim => landed(sim) || lasting(sim);
  /** Start with the land where it fell, or with the whole planet if it fell into the sea. */
  later() { const sim = this.app.sim(); if (sim) return landed(sim) ? this.land() : this.years(); }
  /** The scar itself, seen from close by, from the first day to fifty thousand years on. */
  async land(x = 0) {
    const { app } = this, { $, state, world } = app, sim = app.sim(); if (!sim || app.busy() || this.moving) return; this.moving = true; app.stop(); $('report').hidden = true; $('later').textContent = t('Back to the map');
    let G, C, before = false;
    await app.dip(() => {
      if (this.after) this.close(); app.mode('after'); G = world.ground(world.fx.cr || 1); C = chronicle(sim, G, app.toll(sim, state.loc)); world.setAge(G, C.state(C.at(x)));
      world.touched = false; world.goal = null; Object.assign(world.cam, world.ageView());
    });
    const apart = (innerWidth > 720 ? 158 : 118) / Math.max(200, $('timeMarks').offsetWidth), shown = []; for (const e of C.events) { const at = C.when(e.s); if (shown.every(q => Math.abs(q[0] - at) > apart) && at > 0.04 && at < 0.97) shown.push([at, e]); }
    $('timeMarks').innerHTML = shown.map(([at, e]) => `<button type="button" style="left:${at * 100}%" data-u="${at + 0.004}"><b>${span(e.s)}</b>${e.title}</button>`).join('');
    this.panel(`<h2 id="eraName"></h2><p id="eraText"></p><dl>${marks(sim).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}<div id="lakeRow"><dt>${t('Lake')}</dt><dd id="lakeNow"></dd></div></dl>
      <div class="acts"><button type="button" id="landBefore" aria-pressed="false">${t('Show it before')}</button>${sim.crater ? `<button type="button" id="landAgain">${t('Another scar')}</button><button type="button" id="landRim">${t('From the rim')}</button>` : ''}${lasting(sim) ? `<button type="button" id="landWorld">${t('The whole Earth')}</button>` : ''}</div>
      <p class="small">${sim.crater ? t('Every drop leaves a different scar. It follows what real craters look like, but the details are invented, and nobody rebuilds anything.') : t('Drawn as if nobody rebuilds anything.')}</p>`);
    $('landBefore').onclick = () => { before = !before; $('landBefore').setAttribute('aria-pressed', before); $('landBefore').textContent = before ? t('Show it after') : t('Show it before'); };
    if ($('landAgain')) $('landAgain').onclick = async () => { if (this.moving) return; this.moving = true; await app.dip(() => { sim.seed = newSeed(); world.reshape(sim.seed); if (world.obs) world.enterRim(); app.remember(); }); this.moving = false; };
    if ($('landRim')) $('landRim').onclick = async () => {
      if (this.moving) return; this.moving = true;
      await app.dip(() => { if (world.obs) { world.leaveStreet(); world.touched = false; Object.assign(world.cam, world.ageView()); } else world.enterRim(); $('landRim').textContent = world.obs ? t('From above') : t('From the rim'); $('voyage').toggleAttribute('data-rim', !!world.obs); app.insets(); }); this.moving = false;
    };
    if ($('landWorld')) $('landWorld').onclick = () => this.years();
    const V = this.after = { x, on: true, seek: q => { V.x = q; V.on = false; V.label(); }, label: () => { $('play').textContent = V.on ? t('Pause') : V.x >= 1 ? t('Replay') : t('Play'); }, toggle: () => { if (V.x >= 1) V.x = 0; V.on = !V.on; V.label(); } }; V.label();
    const put = (id, v) => { if ($(id).textContent !== v) $(id).textContent = v; };
    this.view = { frame: dt => {
      if (V.on) { V.x = Math.min(1, V.x + dt / 36); if (V.x >= 1) { V.on = false; V.label(); } } const s = V.s = C.at(V.x), q = C.state(s);
      world.setAge(G, before ? null : q); if (!world.obs && !world.touched && !app.reduced() && V.on) world.cam.az += dt * 0.035;
      let e = C.events[0]; for (const w of C.events) if (w.s <= s * 1.02) e = w; put('eraName', before ? t('Before the impact') : e.title); put('eraText', before ? t('This is how the land looked the day before.') : e.text);
      const l = G.sea || !sim.crater ? null : C.lake(s); $('lakeRow').hidden = !l || before; if (l) put('lakeNow', t('{wide} wide, {deep} deep', { wide: dist(l.wide), deep: dist(l.deep) }));
      put('figureNote', before ? t('until impact') : sim.airburst ? t('since the explosion') : t('since impact')); const f = span(before ? DAY : s); if (V.f !== f) { V.f = f; $('figure').textContent = f; } $('time').value = V.x * 1000; $('time').setAttribute('aria-valuetext', f);
      app.sound.set(V.on ? { wind: world.obs ? 0.3 : 0.14 } : {});
    } }; this.moving = false;
  }
  async years() {
    const { app } = this, { $, state } = app, sim = app.sim(); if (!sim || app.busy() || this.moving) return; this.moving = true; app.stop(); $('report').hidden = true; $('later').textContent = t('Back to the map');
    const wave = sim.waveSource > 2 ? await this.wave(sim).catch(e => { console.warn('Tsunami:', e.message); return null; }) : null, coast = wave?.coast ?? [], dead = app.toll(sim, state.loc), A = aftermath(sim, { dead, coast }), Q = this.space.Q, z = Object.fromEntries(sim.zones.map(q => [q.id, q.r / 1000]));
    await app.dip(() => { if (this.after) this.close(); app.mode('after'); this.space.openAfter(state.loc.lat, state.loc.lon); if (wave) Q.uArrive.value = wave.map; Q.uScar.value = z.collapse || z.windows * 0.5; });
    const apart = (innerWidth > 720 ? 158 : 118) / Math.max(200, $('timeMarks').offsetWidth), shown = []; for (const e of A.events) { const x = A.when(e.s); if (shown.every(q => Math.abs(q[0] - x) > apart) && x > 0.04 && x < 0.97) shown.push([x, e]); }
    $('timeMarks').innerHTML = shown.map(([x, e]) => `<button type="button" style="left:${x * 100}%" data-u="${x + 0.004}"><b>${span(e.s)}</b>${e.title}</button>`).join('');
    this.panel(`<h2 id="eraName"></h2><p id="eraText"></p><dl><div><dt id="eraA"></dt><dd id="cold"></dd></div><div><dt id="eraB"></dt><dd id="light"></dd></div></dl>${landed(sim) ? `<div class="acts"><button type="button" id="landHere">${t('The land here')}</button></div>` : ''}<p class="small" id="eraNote"></p>`); if ($('landHere')) $('landHere').onclick = () => this.land(); $('eraA').textContent = t('Temperature'); $('eraB').textContent = t('Sunlight'); $('eraNote').textContent = t('Very uncertain. Based on two climate studies of asteroid impacts.');
    const V = this.after = { x: 0, on: true, seek: x => { V.x = x; V.on = false; V.label(); }, label: () => { $('play').textContent = V.on ? t('Pause') : V.x >= 1 ? t('Replay') : t('Play'); }, toggle: () => { if (V.x >= 1) V.x = 0; V.on = !V.on; V.label(); } }; V.label();
    this.marks = () => [{ at: this.space.spotOn(state.loc.lat, state.loc.lon), text: state.loc.name, kind: 'me' }, ...(V.s < 60 * 3600 ? coast : []).map(c => ({ at: this.space.spotOn(c.lat, c.lon), text: `${c.name}, ${span(c.time)}`, kind: V.s >= c.time ? 'hit' : '' }))];
    let era = null; const put = (id, v) => { if ($(id).textContent !== v) $(id).textContent = v; };
    this.view = { frame: dt => {
      if (V.on) { V.x = Math.min(1, V.x + dt / 30); if (V.x >= 1) { V.on = false; V.label(); } } const s = V.s = A.at(V.x), h = s / 3600, y = s / YEAR;
      Q.uGlow.value = A.sky * step(0.2, 0.7, h) * (1 - step(3, 9, h)); Q.uGlowR.value = 2000 + h * 9000; Q.uBurn.value = A.sky * step(0.4, 3, h) * 0.85; Q.uFires.value = 1 - step(4 * DAY, 60 * DAY, s); Q.uGreen.value = A.huge ? step(5, 3000, y) : step(1.5, 50, y); Q.uDark.value = A.huge ? step(1, 40, h) : 0;
      Q.uDim.value = A.dust(s); Q.uSpread.value = step(0.5 * DAY, 35 * DAY, s) ** 0.8; Q.uCold.value = A.cold(s); Q.uWaveNow.value = s / 60; Q.uWaveOn.value = wave ? 1 - step(40, 64, h) : 0;
      let e = null; for (const q of A.events) if (q.s <= s * 1.02) e = q; const start = { title: t('The first minutes are over'), text: coast.length ? t('A wave spreads out across the sea.') : t('The blast has passed. What follows takes much longer.') }; e ??= start; if (era !== e.title) { era = e.title; $('eraName').textContent = e.title; $('eraText').textContent = e.text; }
      const c = A.cold(s), l = 1 - A.dust(s); put('cold', c < 0.05 ? t('normal') : t('{n} °C colder', { n: nf(c, c < 3 ? 1 : 0) })); put('light', l > 0.985 ? t('normal') : l < 0.02 ? t('almost none') : `${nf(l * 100)} %`);
      put('figureNote', t('since impact')); const f = span(s); if (V.f !== f) { V.f = f; $('figure').textContent = f; } $('time').value = V.x * 1000; $('time').setAttribute('aria-valuetext', f);
      app.sound.set(V.on ? { wind: 0.16 + 0.35 * Q.uDim.value, rumble: Q.uGlow.value * 0.4 } : {});
    } }; this.moving = false;
  }
  async leave() { if (this.moving) return; this.moving = true; this.app.sound.set({}); this.app.$('later').textContent = t('Days and years after'); await this.app.dip(() => { this.close(); this.app.toImpact(); }); this.moving = false; }
  /** Tsunami arrival times, worked out in the background, and the big towns it reaches. */
  async wave(sim) {
    const known = this.waves.get(sim); if (known) return known; const { world, state, say } = this.app, d = world.U.uHG.value.userData, { lat, lon } = state.loc; say(t('Working out where the wave goes'));
    try {
      const w = new Worker(new URL('./tsunami-worker.js', import.meta.url)), [r] = await Promise.all([new Promise((ok, no) => { w.onmessage = e => ok(e.data); w.onerror = e => no(new Error(e.message)); setTimeout(() => no(new Error('too slow')), 15000); w.postMessage({ km: d.km, w: d.w, h: d.h, lat, lon, start: 0 }); }), loadCities().catch(() => {})]); w.terminate();
      const at = c => { let m = 1e9; const y0 = (90 - c.lat) * 2 | 0, x0 = (c.lon + 180) * 2 | 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const y = y0 + j; if (y < 0 || y >= r.H) continue; m = Math.min(m, r.sea[y * r.W + (x0 + i + r.W) % r.W]); } return m; };
      // Only low towns with open water next to them, not ones that merely share a grid cell with the sea
      const coastal = c => world.worldHeight(c.lat, c.lon) < 0.15 && Array.from({ length: 12 }, (_, i) => i / 6 * Math.PI).some(w => world.worldHeight(c.lat + 0.25 * Math.sin(w), c.lon + 0.25 * Math.cos(w) / Math.cos(c.lat * Math.PI / 180)) < 0);
      const all = bigTowns(400).filter(coastal).map(c => ({ ...c, time: at(c) })).filter(c => c.time < 1e8 && c.time > 300).sort((a, b) => a.time - b.time), coast = []; for (const c of all) if (coast.length < 9 && coast.every(q => distance(q.lat, q.lon, c.lat, c.lon) > 1700) ) { const rival = all.find(q => q.k > c.k * 2 && q.time < c.time * 1.25 && distance(q.lat, q.lon, c.lat, c.lon) < 900 && coast.every(z => distance(z.lat, z.lon, q.lat, q.lon) > 1700)); coast.push(rival ?? c); }
      coast.sort((a, b) => a.time - b.time); const res = { map: world.gridTexture(r.all.map(v => Math.min(6000, v / 60)), r.W, r.H), coast }; this.waves.set(sim, res); return res;
    } finally { say(''); }
  }
}
