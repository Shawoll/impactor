// Everything seen from space: the map of orbits, the arrival and the fly-by, and the globe in the years after.
import * as T from '../vendor/three.min.js';
import * as G from './shaders.js';
import * as S from './space-shaders.js';
import { loadImage } from './assets.js';
import { where, curve, PLANETS, collision } from './orbits.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t), step = (a, b, x) => ease(clamp((x - a) / (b - a)));
const V = (x, y, z) => new T.Vector3(x, y, z), RAD = Math.PI / 180, RE = 6.371, MOON = 384.4;   // lengths near Earth in thousands of km
const up = ([x, y, z]) => V(x, z, -y);                                                             // the plane of the planets lies flat
const TINT = { Mercury: [0.55, 0.5, 0.46], Venus: [0.95, 0.82, 0.58], Earth: [0.25, 0.5, 1], Mars: [0.95, 0.42, 0.22], Jupiter: [0.85, 0.7, 0.55], Saturn: [0.9, 0.78, 0.55], Uranus: [0.55, 0.85, 0.9], Neptune: [0.35, 0.5, 0.95] };
const SIZE = { Mercury: 3, Venus: 4.5, Earth: 6, Mars: 4, Jupiter: 9, Saturn: 8, Uranus: 6, Neptune: 6 }, OLIVE = [0.95, 0.84, 0.3];

export class Space {
  constructor(world) {
    this.world = world; this.on = null; this.cam = { az: 0.6, el: 0.7, dist: 4 }; this.goal = null; this.labels = [];
    const u = v => ({ value: v }), M = (v, f, extra, own) => world.mat(v, f, extra, own), add = { transparent: true, blending: T.AdditiveBlending, depthWrite: false };
    this.camera = new T.PerspectiveCamera(38, 1, 0.01, 3000);
    this.Q = { uS: u(V(0, 0, 1)), uTurn: u(new T.Matrix3()), uHit: u(V(1, 0, 0)), uArrive: u(world.blank), uMoon: u(world.blank), uDim: u(0), uCold: u(0), uSpread: u(0), uGlow: u(0), uGlowR: u(0), uScar: u(0), uBurn: u(0), uFires: u(0), uWaveNow: u(0), uWaveOn: u(0), uGreen: u(0), uDark: u(0), uRad: u(RE) };
    const Q = this.Q, stars = scene => { const s = new T.Points(world.stars.geometry, M(G.starVert, G.starFrag, add, { uDpr: world.stars.material.uniforms.uDpr, uDay: u(2.6) })); s.frustumCulled = false; s.renderOrder = -2; scene.add(s); };
    const put = (scene, geo, mat, order) => { const m = new T.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
    const quad = new T.BufferGeometry(); quad.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.spot = (scene, frag, tint, size, min, order, extra = add) => put(scene, quad, M(S.spotVert, frag, extra, { uAt: u(V(0, 0, 0)), uTint: u(V(...tint)), uK: u(1), uSize: u(size), uMin: u(min), uPixel: u(0.001) }), order);

    // Near Earth
    this.near = new T.Scene(); stars(this.near); const ball = new T.SphereGeometry(1, 160, 100);
    this.sunNear = this.spot(this.near, S.sunFrag, [1, 1, 1], 150, 0, -1);
    this.globe = put(this.near, ball, M(S.ballVert, S.globeFrag, {}, Q), 1); this.globe.scale.setScalar(RE);
    this.halo = put(this.near, ball, M(S.ballVert, S.haloFrag, { ...add, side: T.BackSide }, Q), 2); this.halo.scale.setScalar(RE * 1.12);
    this.moon = put(this.near, ball, M(S.ballVert, S.moonFrag, {}, { ...Q, uTurn: u(new T.Matrix3()) }), 3); this.moon.scale.setScalar(1.737);
    const own = world.rock.material.uniforms; this.rockU = { uTintA: own.uTintA, uTintB: own.uTintB, uMetal: own.uMetal, uIce: own.uIce, uHeadng: u(V(0, -1, 0)), uHeat: u(0), uRot: u(new T.Matrix3()), uSpace: u(1), uSun: u(V(0, 1, 0)) };
    this.rock = put(this.near, world.rock.geometry, M(G.asteroidVert, G.asteroidFrag, {}, this.rockU), 4);

    // Map of the inner solar system, in astronomical units
    this.map = new T.Scene(); stars(this.map); this.sun = this.spot(this.map, S.sunFrag, [1, 1, 1], 0.62, 46, 1);
    this.balls = Object.fromEntries(Object.keys(PLANETS).map(n => [n, this.spot(this.map, S.planetFrag, TINT[n], 0, SIZE[n], 3, { transparent: true, depthWrite: false })]));
    this.dot = this.spot(this.map, S.sparkFrag, OLIVE, 0, 15, 5); this.ship = this.spot(this.map, S.sparkFrag, [0.6, 0.9, 1], 0, 15, 5); this.flash = this.spot(this.map, S.sparkFrag, [1, 0.9, 0.75], 0, 60, 6);
    this.bits = Array.from({ length: 14 }, (_, i) => { const m = new T.Mesh(world.rock.geometry, this.rock.material); m.frustumCulled = false; m.renderOrder = 4; m.visible = false; const a = i * 2.4, q = 0.7 + (i * 0.618 % 1) * 2.6; m.userData.at = V(Math.cos(a) * q * 1.5, Math.sin(a) * q * 0.8, (i * 0.37 % 1) * 9 - 2); m.userData.size = 0.1 + 0.26 * (i * 0.73 % 1) ** 2; this.near.add(m); return m; });
    this.rings = {}; this.scenes = [this.near, this.map];
    for (const s of this.scenes) s.matrixWorldAutoUpdate = true;
  }
  /** Compile and draw once, out of sight, so that the first use doesn't stutter. */
  async warm() {
    loadImage(this.world.renderer, 'moon.webp', { repeatX: true }).then(t => { this.Q.uMoon.value = t; }).catch(() => {});
    const r = this.world.renderer; this.ring('Earth'); const c = this.camera; c.position.set(0, 3, 30); c.lookAt(0, 0, 0); c.updateMatrixWorld();
    for (const s of this.scenes) { r.setRenderTarget(this.world.rtScene); await Promise.race([r.compileAsync(s, c), new Promise(d => setTimeout(d, 4000))]); r.setRenderTarget(this.world.rtScene); r.render(s, c); } r.setRenderTarget(null);
  }

  // ---- Lines ----
  line(pts, tint, { wide = 1.6, k = 1, tail = 0, dash = 0, scene = this.map, order = 2 } = {}) {
    const n = pts.length, pos = new Float32Array(n * 6), nxt = new Float32Array(n * 6), side = new Float32Array(n * 2), kk = new Float32Array(n * 2), ix = [];
    pts.forEach((p, i) => { const q = i < n - 1 ? pts[i + 1] : p.clone().multiplyScalar(2).sub(pts[i - 1]); for (const j of [0, 1]) { pos.set([p.x, p.y, p.z], (i * 2 + j) * 3); nxt.set([q.x, q.y, q.z], (i * 2 + j) * 3); side[i * 2 + j] = j ? 1 : -1; kk[i * 2 + j] = i / (n - 1); } if (i < n - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aNext', new T.BufferAttribute(nxt, 3)); g.setAttribute('aSide', new T.BufferAttribute(side, 1)); g.setAttribute('aK', new T.BufferAttribute(kk, 1)); g.setIndex(ix);
    const v = x => ({ value: x }), m = new T.Mesh(g, this.world.mat(S.lineVert, S.lineFrag, { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }, { uTint: v(V(...tint)), uK: v(k), uWide: v(wide), uHigh: v(900), uNow: v(0), uTail: v(tail), uDash: v(dash) }));
    m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m;
  }
  ring(name) { return this.rings[name] ??= this.line(curve(PLANETS[name], 256).map(up), TINT[name], { k: 0.85, wide: 2 }); }
  drop(m) { if (m) { m.parent?.remove(m); m.geometry.dispose(); m.material.dispose(); } }

  // ---- The map: a real path, or a rescue ----
  /** body: orbit. earth: replaces the real Earth in a what-if. */
  openMap(body, { earth = null, day = 0, far = 1.9 } = {}) {
    this.closeMap(); this.on = 'map'; this.body = body; this.day = day; this.what = earth; this.farthest = far;
    this.track = this.line(curve(body, 720, Math.max(40, far * 1.5)).map(up), OLIVE, { wide: 3, k: 1.1, tail: body[1] < 1 ? 7 : 0, order: 3 });
    const shown = far > 9 ? Object.keys(PLANETS) : far > 3.2 ? ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter'] : ['Mercury', 'Venus', 'Earth', 'Mars']; this.shown = shown;
    for (const n in PLANETS) { this.balls[n].visible = shown.includes(n) && !(earth && n !== 'Earth'); if (shown.includes(n)) this.ring(n); if (this.rings[n]) this.rings[n].visible = shown.includes(n); }
    this.ship.visible = this.flash.visible = false; this.cam = { az: 0.6, el: 0.62, dist: far * (this.world.camera.aspect < 0.9 ? 4.6 : 2.7) }; this.goal = null; this.touched = false; this.mid = V(0, 0, 0);
    // Long orbits are best seen from the side, with the far end on the left
    if (body[1] > 0.6 && body[1] < 1) { const p = up(curve(body, 2)[0]); this.cam.az = Math.atan2(p.z, -p.x) - 0.3; if (far > 9) { this.mid.copy(p).multiplyScalar(0.42); this.cam.dist = far * (this.world.camera.aspect < 0.9 ? 3.4 : 1.9); } }
  }
  closeMap() { this.drop(this.track); this.drop(this.newTrack); this.track = this.newTrack = null; if (this.on === 'map') this.on = null; }
  /** Draw the path after a push. The shift is far too small to see, so it is stretched. */
  bend(k) { this.drop(this.newTrack); const o = [...this.body]; o[0] *= 1 + 0.055 * k; o[4] += 3 * k; this.pushed = o; this.newTrack = this.line(curve(o, 720).map(up), [0.55, 0.9, 1], { wide: 3, k: 1.1, tail: o[1] < 1 ? 7 : 0, order: 4 }); }
  static whatIf(orbit) { return collision(orbit); }

  // ---- Near Earth: the arrival and the fly-by ----
  /** Turn the globe so that the target sits at a given direction. */
  face(lat, lon, dir, north = V(0, 1, 0)) {
    const g = V(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)), n0 = V(0, 0, 1).addScaledVector(g, -g.z).normalize(), e0 = V().crossVectors(n0, g);
    const d = dir.clone().normalize(), n1 = north.clone().addScaledVector(d, -north.dot(d)).normalize(), e1 = V().crossVectors(n1, d), A = new T.Matrix4().makeBasis(g, n0, e0), B = new T.Matrix4().makeBasis(d, n1, e1);
    this.Q.uTurn.value.setFromMatrix4(B.multiply(A.transpose())); this.Q.uHit.value.copy(g); this.turn = this.Q.uTurn.value;
  }
  clean() { for (const k of ['uDim', 'uCold', 'uSpread', 'uGlow', 'uScar', 'uBurn', 'uFires', 'uWaveOn', 'uGreen', 'uDark']) this.Q[k].value = 0; }
  /** closest: nearest distance to Earth's centre in thousands of km, or null when it hits. */
  approach({ lat, lon, speed, closest = null, pieces = false }) {
    this.pieces = pieces; for (const b of this.bits) { b.visible = pieces; b.geometry = this.world.rock.geometry; }
    this.on = 'near'; this.clean(); this.k = 0; this.speed = speed; this.closest = closest === null ? null : clamp(closest, 7.2, 70); this.moon.visible = this.rock.visible = this.sunNear.visible = true; this.spin = 0;
    const A = this.from = V(0.32, 0.2, 1).normalize(), side = this.side = V().crossVectors(V(0, 1, 0), A).normalize(), top = V().crossVectors(A, side);
    this.Q.uS.value.copy(A).multiplyScalar(0.55).addScaledVector(side, -0.75).addScaledVector(top, 0.35).normalize(); this.sunNear.material.uniforms.uAt.value.copy(this.Q.uS.value).multiplyScalar(1400); this.sunNear.material.uniforms.uSize.value = 150;
    this.face(lat, lon, A.clone().addScaledVector(side, 0.32).addScaledVector(top, 0.1)); this.moon.position.copy(A).multiplyScalar(MOON - 14).addScaledVector(side, 9.5).addScaledVector(top, 2.5);
    this.rock.geometry = this.world.rock.geometry;
  }
  /** Distance to Earth's centre (thousands of km) and whether it is still coming, at 0..1 of the way. */
  leg(k) {
    if (this.closest === null) { const d = 404 * Math.exp(-Math.log(404 / 8.3) * k ** 1.7); return { d, s: d, left: d }; }
    const S0 = Math.asinh(404 / this.closest), x = mix(-S0, S0 * 0.72, k ** 1.25), s = -this.closest * Math.sinh(x); return { s, d: Math.hypot(s, this.closest), left: s };
  }
  placeNear(dt) {
    const c = this.camera, { s } = this.leg(this.k), A = this.from, wideness = c.aspect < 0.9 ? 0.62 : 1; this.spin += dt * 0.25;
    const p = A.clone().multiplyScalar(s); if (this.closest !== null) p.addScaledVector(this.side, -this.closest * 0.94).add(V(0, this.closest * 0.34, 0));
    const look = p.clone().negate().normalize(), right = V().crossVectors(look, V(0, 1, 0)).normalize(), top = V().crossVectors(right, look);
    // The rock sits close to the camera on the left, Earth further away on the right
    const near = 0.0016, reach = this.world.reach, back = 6.2 * Math.max(1, reach / 1.3), shift = 0.17 * wideness;
    c.position.copy(p); c.up.copy(top); c.lookAt(p.clone().addScaledVector(look, 10).addScaledVector(right, -shift * 10).addScaledVector(top, (c.aspect < 0.9 ? -0.4 : -0.35))); c.updateMatrixWorld();
    const f = V(0, 0, -1).applyQuaternion(c.quaternion), r = V(1, 0, 0).applyQuaternion(c.quaternion), t = V(0, 1, 0).applyQuaternion(c.quaternion);
    this.rock.position.copy(p).addScaledVector(f, back * near).addScaledVector(r, -back * near * 0.24 * wideness).addScaledVector(t, -back * near * (c.aspect < 0.9 ? 0.16 : 0.07)); this.rock.scale.setScalar(near * (this.pieces ? 0.45 : 1)); this.rock.rotation.set(0.2 + this.spin * 0.6, 0.45 + this.spin, 0.1);
    this.rock.updateMatrixWorld(); this.rockU.uRot.value.setFromMatrix4(new T.Matrix4().extractRotation(this.rock.matrixWorld)); this.rockU.uSun.value.copy(this.Q.uS.value);
    if (this.pieces) for (const b of this.bits) { const a = b.userData.at, g = 1 + this.k * 0.8; b.position.copy(this.rock.position).addScaledVector(r, a.x * near * g).addScaledVector(t, a.y * near * g).addScaledVector(f, a.z * near); b.scale.setScalar(near * b.userData.size); b.rotation.copy(this.rock.rotation); }
    c.near = near * 0.8; c.far = 2600;
  }

  // ---- The globe in the years after ----
  openAfter(lat, lon) {
    this.clean(); this.on = 'after'; this.world.flash = this.world.shake = 0; this.moon.visible = this.rock.visible = false; this.sunNear.visible = true; for (const b of this.bits) b.visible = false; this.Q.uS.value.set(-0.62, 0.34, 0.7).normalize(); this.sunNear.material.uniforms.uAt.value.copy(this.Q.uS.value).multiplyScalar(1400);
    this.face(lat, lon, V(0, 0.3, 1)); this.cam = { az: 0, el: clamp(0.3 + lat * 0.002, 0.05, 0.6), dist: this.world.camera.aspect < 0.9 ? 38 : 27 }; this.goal = null; this.touched = false;
  }
  /** Where a place shows up on screen, or null when it is round the back. */
  spotOn(lat, lon) {
    const p = V(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)).applyMatrix3(this.Q.uTurn.value).multiplyScalar(RE), d = this.camera.position.clone().sub(p); if (d.dot(p) < RE * RE * 0.12) return null; return this.toScreen(p);
  }
  toScreen(p) { const q = p.clone().project(this.camera); return q.z > 1 || q.z < -1 ? null : [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; }

  // ---- Every frame ----
  orbit(dx, dy) { this.touched = true; this.goal = null; this.cam.az -= dx * 0.005; this.cam.el = clamp(this.cam.el + dy * 0.005, this.on === 'after' ? -1.4 : 0.08, 1.5); }
  zoom(k) { this.touched = true; const f = this.on === 'after' ? [10, 60] : [0.6, Math.max(6, this.farthest * 6)]; this.cam.dist = clamp(this.cam.dist * k, ...f); }
  render(dt) {
    const w = this.world, c = this.camera, r = w.renderer, I = w.insetNow; c.aspect = w.camera.aspect; const map = this.on === 'map';
    if (this.on === 'near') this.placeNear(dt);
    else {
      if (!this.touched && !w.reduced) this.cam.az += dt * (map ? 0.03 : 0.012);
      const e = this.cam, q = Math.cos(e.el); c.position.set(Math.sin(e.az) * q, Math.sin(e.el), Math.cos(e.az) * q).multiplyScalar(e.dist); c.up.set(0, 1, 0); if (map) { c.position.add(this.mid); c.lookAt(this.mid); } else c.lookAt(0, 0, 0); c.near = map ? 0.01 : 1; c.far = map ? 400 : 2600;
    }
    c.setViewOffset(w.vw, w.vh, this.on === 'near' ? 0 : (I.right - I.left) / 2, this.on === 'near' ? 0 : I.bottom / 2, w.vw, w.vh); c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const pixel = 2 * Math.tan(c.fov * RAD / 2) / innerHeight, scene = map ? this.map : this.near;
    if (map) {
      const day = this.day, E = this.what ?? PLANETS.Earth, here = up(where(this.pushed && this.newTrack ? this.pushed : this.body, day)); this.here = here; this.home = up(where(E, day));
      for (const n of this.shown) { const p = n === 'Earth' ? this.home : up(where(PLANETS[n], day)); this.balls[n].material.uniforms.uAt.value.copy(p); }
      this.dot.material.uniforms.uAt.value.copy(here);
      for (const [t, o] of [[this.track, this.body], [this.newTrack, this.pushed]]) if (t && o[1] < 1) { const n = 0.01720209895 / Math.abs(o[0] / (1 - o[1])) ** 1.5, M = n * (day - o[5]); let E0 = M; const m = ((M % 6.2831853) + 9.42477796) % 6.2831853 - 3.14159265; E0 = m; for (let k = 0; k < 30; k++) E0 -= clamp((E0 - o[1] * Math.sin(E0) - m) / (1 - o[1] * Math.cos(E0)), -0.6, 0.6); t.material.uniforms.uNow.value = E0 / 6.2831853 + 0.5; }
      if (this.track) this.track.material.uniforms.uK.value = this.newTrack ? 0.3 : 1.1;
      this.markers = [['me', here], ...['Earth', ...this.shown.filter(n => n !== 'Earth').reverse()].filter(n => this.balls[n].visible).map(n => [n, this.balls[n].material.uniforms.uAt.value])].map(([n, p]) => [n, this.toScreen(p)]);
    }
    scene.traverse(m => { const q = m.material?.uniforms; if (!q) return; if (q.uPixel) q.uPixel.value = pixel; if (q.uHigh) q.uHigh.value = innerHeight; });
    r.setRenderTarget(w.rtScene); r.setClearColor(0x000000, 1); r.clear(); r.render(scene, c); w.post(w.rtScene, 0);
  }
}
