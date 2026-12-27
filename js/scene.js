import * as T from '../vendor/three.min.js';
import * as G from './shaders.js';
import { Space } from './space.js';
import { Traffic, roadsFrom } from './traffic.js';
import { loadImage, heightTexture, loadStreets, noiseTexture2D, noiseTexture3D } from './assets.js';
import { mulberry, readPatch, groundAt, footprints, HALF } from './decode.js';
import { work } from './work.js';
import { LOCATIONS } from './locations.js';
import { Live } from './live.js';
import { spared, tracks } from './landmarks.js';
import { SHARES, dress, joined, moved, roofOf, styleOf } from './city.js';
import { ROW, shifted, unknown } from './structures.js';
import { ruinShape } from './ruins.js';
import { toLatLon, toLocal } from './geo.js';
import { windSpeed } from './physics.js';
import { scar } from './land.js';
import { broadTree, firTree } from './trees.js';
import { carShape, tramShape, vanShape } from './cars.js';
import { wiresFrom } from './wires.js';
import { leftAt } from './people.js';

const R = 6371, RAD = Math.PI / 180, CITY = 4.7;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const step = (a, b, x) => ease(clamp((x - a) / (b - a)));
const V = (x, y, z) => new T.Vector3(x, y, z);

const ecef = (lat, lon) => V(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD));
/** Rotation taking local (east, up, south) to earth-fixed axes. */
function frame(lat, lon) {
  const la = lat * RAD, lo = lon * RAD;
  const m = new T.Matrix4().makeBasis(V(-Math.sin(lo), Math.cos(lo), 0), ecef(lat, lon), V(Math.sin(la) * Math.cos(lo), Math.sin(la) * Math.sin(lo), -Math.cos(la)));
  return new T.Quaternion().setFromRotationMatrix(m);
}

const DAY = V(-0.66, 0.5, 0.56).normalize(), NIGHT = V(-0.52, -0.42, 0.62).normalize();
/** Same mapping as the shader: local plane plus height to world space. */
function onSphere(x, z, h) {
  const r = Math.hypot(x, z), t = r / R, k = r > 1e-9 ? (R + h) * Math.sin(t) / r : 0;
  return V(x * k, h * Math.cos(t) - 2 * R * Math.sin(t / 2) ** 2, z * k);
}

const ROCKS = {
  stone: { a: [0.13, 0.11, 0.095], b: [0.235, 0.2, 0.165], metal: 0, ice: 0 },
  iron: { a: [0.062, 0.057, 0.053], b: [0.155, 0.143, 0.13], metal: 1, ice: 0 },
  rubble: { a: [0.075, 0.073, 0.074], b: [0.15, 0.142, 0.135], metal: 0, ice: 0 },
  comet: { a: [0.045, 0.045, 0.05], b: [0.12, 0.125, 0.14], metal: 0, ice: 1 },
};

// Quality tiers: integrated graphics, ordinary, fast. Each cap is chosen so the frame stays affordable.
const TIERS = [
  { dpr: 1, samples: 0, vol: 3, steps: 28, mesh: 0, city: 0.35, trees: 0.25, rocks: 0.35, shadow: 2048 },
  { dpr: 1.5, samples: 2, vol: 2, steps: 40, mesh: 1, city: 0.7, trees: 0.6, rocks: 0.7, shadow: 4096 },
  { dpr: 2, samples: 4, vol: 2, steps: 52, mesh: 2, city: 1, trees: 1, rocks: 1, shadow: 4096 },
];
const MESH = [[420, 380], [640, 540], [860, 760]];
const NEARBY = 9, CLOSE = 45;      // km around a place within which another target can use its maps; km within which the camera waits low instead of climbing
const WRECKS = [260, 1000, 2400];      // detailed ruins, by tier
// How many trees there are, and which share of them, the nearest, is drawn in detail: out to about 130, 190 and 230 m
const TREES = 44000, NEAR = [0.016, 0.029, 0.04];

export class World {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.reduced = reducedMotion;
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.toneMapping = T.NoToneMapping; r.outputColorSpace = T.LinearSRGBColorSpace;
    r.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug');
    this.small = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;
    this.fine = this.small ? 72 : 128; this.scale = 1; this.frames = []; this.time = 0;
    const info = r.getContext().getExtension('WEBGL_debug_renderer_info'), gpu = this.gpu = info ? String(r.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    this.tier = this.small || /Intel|SwiftShader|llvmpipe|Mali|Adreno|PowerVR|Basic Render/i.test(gpu) ? 0 : /Apple M\d|RTX|RX \d{4}/i.test(gpu) ? 2 : 1;

    this.camera = new T.PerspectiveCamera(38, 1, 0.1, 1e5);
    this.cam = { az: 0.1, el: 1.2, dist: 21000, y: 0 };
    this.goal = null; this.inset = { left: 0, right: 0, bottom: 0 }; this.insetNow = { left: 0, right: 0, bottom: 0 };
    this.geo = frame(28, 2); this.patch = [0, 0, 0]; this.patchGoal = [0, 0, 0];
    this.places = new Map(); this.place = null; this.sim = null; this.simTime = -1;
    this.sun = DAY.clone(); this.night = false; this.nightK = 0; this.obs = null; this.split = null; this.keep = null; this.veil = 0;
    this.diameter = 0.34; this.showRock = 0;

    const blank = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
    const flat = new T.DataTexture(new Float32Array([0, 9999]), 1, 1, T.RGFormat, T.FloatType); flat.needsUpdate = true;
    this.blank = blank; this.flat = flat;
    const u = v => ({ value: v });
    this.U = {
      uGeo: u(new T.Matrix3()), uHG: u(flat), uH0: u(flat), uH1: u(flat), uH2: u(flat), uN: u(blank), uVol: u(null),
      uDayG: u(blank), uNightT: u(blank), uNight: u(0), uP0: u(new T.Vector2()), uTide: u(0.012), uSt: u(blank), uStC: u(new T.Vector4(0, 0, 1, 0)), uSd: u(blank), uSdC: u(new T.Vector4(0, 0, 1, 0)), uCarNear: u(0), uRuins: u(new T.Vector2()), uShift: u(new T.Vector2()), uCarMove: u(0), uShadowK: u(V(0, 0.0023, 1 / 4096)), uObsOn: u(0), uObsM: u(new T.Matrix3()), uObsP: u(new T.Vector2()), uPin: u(V(0, 0, 0)), uTreeC: u(V(0, 0, 2.6)), uGust: u(0), uSear: u(0), uAspect: u(1),
      uClouds: u(blank), uC0: u(blank), uC1: u(blank), uC2: u(blank), uWater: u(blank),
      uPatch: u(V(0, 0, 0)), uExag: u(1), uBase: u(0), uCr: u(new T.Vector4()), uComplex: u(0), uSeed: u(new T.Vector4()), uTown: u(new T.Vector2(0.3, 0)), uForm: u(new T.Vector4(4, 0, 0, 0)), uBreach: u(new T.Vector4(1, 0, 0, 0)), uLand: u(new T.Vector4()), uLake: u(new T.Vector4(-1e3, 0, 0.6, 0)), uWave: u(new T.Vector4(0, 0, 1, 1)), uCav: u(new T.Vector2()),
      uSun: u(this.sun), uAst: u(new T.Vector4()), uFlashPos: u(new T.Vector4(0, 1, 0, 1)), uFlashCol: u(V(0, 0, 0)),
      uShadowM: u(new T.Matrix4()), uShadow: u(null), uShadowOn: u(0), uShockR: u(0), uZone: u([0, 0, 0, 0, 0]), uIgnite: u(0), uFire: u(0), uTime: u(0), uDust: u(0),
      uCloud: u(1), uCamDist: u(1e4), uMelt: u(0), uHover: u(-1), uRings: u(0), uMesh: u(0), uEjecta: u(0), uPix: u(0.01), uReentry: u(new T.Vector2()),
      uZoneCol: u(['#fff3dc', '#ff4b33', '#ff8f3a', '#f2cb52', '#8ccbe6'].map(h => {
        const c = [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2); return V(...c);
      })),
      uFocus: u(1), uCityOn: u(0), uTrees: u(0),
    };
    this.scene = new T.Scene(); this.scene.matrixWorldAutoUpdate = false;
    this.buildEarth(); this.buildStars(); this.buildEffects(); this.buildPost();
    this.space = new Space(this);
    this.live = new Live(r, () => this.U.uDayG.value);
    this.pointer();
    this.resize(); addEventListener('resize', () => this.resize());
  }

  mat(vert, frag, extra = {}, own = {}, Cls = T.ShaderMaterial) {
    return new Cls({ glslVersion: T.GLSL3, vertexShader: vert, fragmentShader: frag, uniforms: { ...this.U, ...own }, ...extra });
  }
  add(geo, mat, order = 0) {
    const m = new T.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m;
  }

  buildEarth() {
    this.grids = [];
    this.cells = new T.Vector2();
    this.earth = this.add(new T.BufferGeometry(), this.mat(G.earthVert, G.earthFrag, { side: T.FrontSide }, { uCells: { value: this.cells } }));
    this.clouds = this.add(new T.SphereGeometry(1, 256, 160), this.mat(G.cloudVert, G.cloudFrag, { transparent: true, depthWrite: false }), 2);
  }

  buildStars() {
    const n = 5200, rnd = mulberry(3), p = new Float32Array(n * 3), c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const z = rnd() * 2 - 1, a = rnd() * 6.283, s = Math.sqrt(1 - z * z), band = i % 3 ? z : z * 0.18, m = 0.06 + 0.9 * rnd() ** 9 * 2, k = rnd();
      const v = V(s * Math.cos(a), band, s * Math.sin(a)).normalize().applyAxisAngle(V(1, 0, 0), 1.05);
      p.set([v.x, v.y, v.z], i * 3); c.set([m * mix(1, 0.75, k), m * 0.9, m * mix(0.75, 1.1, k)], i * 3);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('aCol', new T.BufferAttribute(c, 3));
    this.stars = new T.Points(g, this.mat(G.starVert, G.starFrag, { transparent: true, blending: T.AdditiveBlending, depthWrite: false }, { uDpr: { value: 1 }, uDay: { value: 1 } }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -1; this.scene.add(this.stars);
  }

  buildEffects() {
    // Asteroid: a cube-sphere, so its polygons are even everywhere, then sculpted
    this.shapes = new Map(); this.rock = this.add(new T.BufferGeometry(), this.mat(G.asteroidVert, G.asteroidFrag, {}, {
      uHeadng: { value: V(0, -1, 0) }, uHeat: { value: 0 }, uTintA: { value: V(0, 0, 0) }, uTintB: { value: V(0, 0, 0) }, uMetal: { value: 0 }, uIce: { value: 0 }, uRot: { value: new T.Matrix3() }, uSpace: { value: 0 } }), 1);
    this.rock.visible = false; this.setMaterial('stone');

    const q = new T.BufferGeometry(), seg = 24, pts = [];
    for (let i = 0; i < seg; i++) { const a = i / seg, b = (i + 1) / seg; pts.push(a, -1, b, -1, a, 1, a, 1, b, -1, b, 1); }
    q.setAttribute('aQ', new T.BufferAttribute(new Float32Array(pts), 2));
    this.trail = this.add(q, this.mat(G.trailVert, G.trailFrag, { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }, {
      uA: { value: V(0, 0, 0) }, uB: { value: V(0, 1, 0) }, uW: { value: 1 }, uMinPx: { value: 2.5 }, uPixK: { value: 0.001 }, uGlow: { value: 1 }, uLen: { value: 30 } }), 4);
    this.trail.visible = false;

    const n = 46000, seed = new Float32Array(n * 4).map(mulberry(5));
    const e = new T.BufferGeometry(); e.setAttribute('aSeed', new T.BufferAttribute(seed, 4)); e.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    this.ejecta = new T.Points(e, this.mat(G.ejectaVert, G.ejectaFrag, { transparent: true, depthWrite: true }, {
      uT: { value: 0 }, uRc: { value: 1 }, uTc: { value: 1 }, uPx: { value: 1 }, uFloor: { value: 0 }, uSpread: { value: 1 }, uTint: { value: new T.Vector4(0.13, 0.105, 0.085, 1) } }));
    this.ejecta.frustumCulled = false; this.ejecta.renderOrder = 3; this.ejecta.visible = false; this.scene.add(this.ejecta);

    this.dome = this.add(new T.SphereGeometry(1, 96, 48), this.mat(G.domeVert, G.domeFrag, { transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }, {
      uRad: { value: 1 }, uY: { value: 0 }, uA: { value: 0 } }), 5);
    this.dome.visible = false;

    // Everything solid in a city is drawn twice: once for the sun's shadow map, once for the eye
    const s = new T.OrthographicCamera(-CITY, CITY, CITY, -CITY, 0, 40);
    s.position.copy(DAY).multiplyScalar(20); s.lookAt(0, 0, 0); s.updateMatrixWorld(); s.updateProjectionMatrix();
    this.shadowBase = new T.Matrix4().multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse);
    this.U.uShadowM.value.copy(this.shadowBase);
    this.makeShadow(); this.shadowScene = new T.Scene();
    const pre = 'precision highp float; precision highp sampler2D;\n', withShadow = f => f.replace('precision highp float;', pre + 'precision highp sampler2DShadow;');
    const solid = (vert, frag, shadowVert) => {
      const m = new T.Mesh(new T.InstancedBufferGeometry(), this.mat(pre + vert, withShadow(frag), {}, {}, T.RawShaderMaterial));
      const sm = this.mat(pre + shadowVert, G.emptyFrag, { side: T.DoubleSide, colorWrite: false }, {}, T.RawShaderMaterial); delete sm.uniforms.uShadow;
      m.shade = new T.Mesh(m.geometry, sm);
      for (const [o, to] of [[m, this.scene], [m.shade, this.shadowScene]]) { o.frustumCulled = false; o.renderOrder = -2; to.add(o); }   // before the ground, whose pixels cost more and are then skipped wherever a building hides them
      m.visible = false; return m;
    };
    this.boxes = solid(G.buildingVert, G.buildingFrag, G.buildingShadowVert); this.houses = solid(G.buildingVert, G.buildingFrag, G.buildingShadowVert); this.ruins = solid(G.ruinVert, G.ruinFrag, G.ruinShadowVert); this.works = solid(G.structVert, G.structFrag, G.structShadowVert); this.works.material.side = T.DoubleSide; this.solids = [this.boxes, this.houses, this.ruins, this.works];
    this.trees = solid(G.treeVert, G.treeFrag, G.treeShadowVert); this.trees.geometry = this.trees.shade.geometry = treeGeometry(TREES);
    for (const m of [this.trees, this.trees.shade]) Object.assign(m.material.uniforms, { uNear: { value: 0 }, uSway: { value: 0 } });
    // The same trees in detail, for whoever stands among them. The field is centred on them, so the first random number tells how near a tree is
    this.nearTrees = [firTree(), broadTree()].map((shape, i) => {
      const g = new T.InstancedBufferGeometry(), all = this.trees.geometry.getAttribute('iT').array, mine = []; for (let k = 0; k < TREES; k++) if (all[k * 4] < NEAR[2] && ((all[k * 4 + 3] * 7) % 1 <= 0.33 ? 0 : 1) === i) mine.push(k);
      g.setAttribute('position', new T.BufferAttribute(shape.position, 3)); g.setAttribute('normal', new T.BufferAttribute(shape.normal, 3)); g.setAttribute('aLeaf', new T.BufferAttribute(shape.leaf, 4)); g.setIndex(shape.index);
      g.setAttribute('iT', new T.InstancedBufferAttribute(new Float32Array(mine.flatMap(k => [...all.subarray(k * 4, k * 4 + 4)])), 4)); g.userData.order = mine; g.instanceCount = mine.length;
      const m = this.add(g, this.mat(pre + G.nearTreeVert, withShadow(G.nearTreeFrag), { side: T.DoubleSide }, { uNear: { value: 0 }, uSway: { value: this.reduced ? 0 : 1 } }, T.RawShaderMaterial), -2); m.visible = false; return m;
    });

    this.traffic = new Traffic(this.tier ? 10000 : 3200, this.tier ? 1600 : 500); const cg = new T.InstancedBufferGeometry(), n0 = BOX.pos.length, body = new Float32Array(n0 * 2), bn = new Float32Array(n0 * 2), at = n0 / 3;
    BOX.pos.forEach((v, i) => { const y = i % 3 === 1; body[i] = y ? v * 0.6 : v; body[n0 + i] = y ? 0.61 + v * 0.39 : v; }); bn.set(BOX.nor); bn.set(BOX.nor, n0);
    cg.setIndex([...BOX.ix, ...BOX.ix.map(i => i + at)]); cg.setAttribute('position', new T.BufferAttribute(body, 3)); cg.setAttribute('normal', new T.BufferAttribute(bn, 3));
    cg.setAttribute('iCar', this.carPos = new T.InstancedBufferAttribute(this.traffic.pos, 4).setUsage(35048 /* gl.DYNAMIC_DRAW */)); cg.setAttribute('iDeck', this.carDeck = new T.InstancedBufferAttribute(this.traffic.deck, 4).setUsage(35048)); cg.setAttribute('iSeed', new T.InstancedBufferAttribute(new Float32Array(this.traffic.max).map(mulberry(31)), 1));
    this.cars = this.add(cg, this.mat(G.carVert, G.carFrag, {}, { uPx: { value: 1 }, uCarOn: { value: new T.Vector2(1, 1) } })); this.cars.visible = false;
    // The nearest cars once more, in detail, and what each does to the road under it
    const some = (shape, max) => { const g = new T.InstancedBufferGeometry(); for (const [n, a, w] of shape) g.setAttribute(n, new T.BufferAttribute(a, w)); for (const n of ['iCar', 'iDeck']) g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(35048)); g.setAttribute('iSeed', new T.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(35048)); g.instanceCount = 0; return g; };
    this.nearCars = [carShape(), vanShape()].map((s, i) => this.add(some([['position', s.position, 3], ['normal', s.normal, 3], ['aPart', s.part, 1]], 400), this.mat(G.nearCarVert, G.nearCarFrag, {}, { uVan: { value: i }, uCarOn: this.cars.material.uniforms.uCarOn })));
    const strip = [], X = [-6, -2, 2, 6, 11, 18]; for (let i = 1; i < X.length; i++) for (const [x, z] of [[X[i - 1], -5], [X[i - 1], 5], [X[i], 5], [X[i - 1], -5], [X[i], 5], [X[i], -5]]) strip.push(x, 0, z);
    this.nearCars.push(this.add(some([['position', new Float32Array(strip), 3]], 800), this.mat(G.carGroundVert, G.carGroundFrag, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, blending: 5, blendSrc: 201, blendDst: 205 }, { uCarOn: this.cars.material.uniforms.uCarOn, uTram: { value: 0 } }), 1));      // 5, 201, 205: custom blending, light added and ground darkened by alpha
    for (const m of this.nearCars) m.visible = false;
    this.rails = this.add(new T.BufferGeometry(), this.mat(G.railVert, G.railFrag, { transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 }, { uPx: this.cars.material.uniforms.uPx }), 1); this.rails.visible = false;
    // Trams: first and last pieces, the ones between, and the shadow under each
    const { ends, mids } = this.traffic.trams, own = this.cars.material.uniforms, flat = []; for (let i = 0; i < 9; i++) for (const [x, z] of [[-2, -9], [-2, 9], [2, 9], [-2, -9], [2, 9], [2, -9]]) flat.push(-10 + i * 4 + x, 0, z);
    this.trams = [ends, mids].flatMap((l, i) => {
      const s = tramShape(!i), pos = new T.InstancedBufferAttribute(l.pos, 4).setUsage(35048), deck = new T.InstancedBufferAttribute(l.deck, 4).setUsage(35048), seed = new T.InstancedBufferAttribute(l.seed, 1).setUsage(35048);
      return [[[['position', s.position, 3], ['normal', s.normal, 3], ['aPart', s.part, 1]], this.mat(G.tramVert, G.tramFrag, {}, { uCab: { value: 1 - i }, uPx: own.uPx, uCarOn: own.uCarOn }), 0], [[['position', new Float32Array(flat), 3]], this.mat(G.carGroundVert, G.carGroundFrag, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, blending: 5, blendSrc: 201, blendDst: 205 }, { uCarOn: own.uCarOn, uTram: { value: 1 } }), 1]].map(([shape, mat, order]) => {
        const g = new T.InstancedBufferGeometry(); for (const [k, a, w] of shape) g.setAttribute(k, new T.BufferAttribute(a, w)); g.setAttribute('iCar', pos); g.setAttribute('iDeck', deck); g.setAttribute('iSeed', seed); g.instanceCount = 0; const m = this.add(g, mat, order); m.visible = false; m.userData.list = l; return m;
      });
    });

    // The wires over them, in a scene of their own: see `wireVert`
    this.wireScene = new T.Scene(); this.wires = new T.Mesh(new T.BufferGeometry(), this.mat(G.wireVert, G.wireFrag, { transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide }, { uPx: own.uPx, uDepth: { value: null }, uVolume: { value: null }, uHasVol: { value: 0 }, uAir: { value: 0 } }));
    this.wires.frustumCulled = false; this.wires.visible = false; this.wireScene.add(this.wires);

    const points = (vert, own, blending, order, depthWrite = false) => {
      const m = new T.Points(new T.BufferGeometry(), this.mat(vert, G.puffFrag, { transparent: true, depthWrite, blending }, { uT: { value: 0 }, uPx: { value: 1 }, uHard: { value: 0 }, ...own }));
      m.frustumCulled = false; m.renderOrder = order; m.visible = false; this.scene.add(m); return m;
    };
    this.rubble = points(G.rubbleVert, { uMode: { value: 0 }, uHard: { value: 1 } }, T.NormalBlending, 2, true);
    this.puffs = points(G.rubbleVert, { uMode: { value: 1 } }, T.NormalBlending, 3);
    this.smoke = points(G.smokeVert, { uScale: { value: 1 }, uAge: { value: 0 } }, T.NormalBlending, 3);
  }

  makeShadow() {
    const n = TIERS[this.tier].shadow; if (this.split) return; if (this.shadowRT?.width === n) return;
    this.shadowRT?.depthTexture.dispose(); this.shadowRT?.dispose(); this.shadowRT = this.newShadow(n); this.U.uShadow.value = this.shadowRT.depthTexture; this.shadowDirty = true;
  }
  newShadow(n) {
    const rt = new T.WebGLRenderTarget(n, n, { depthBuffer: true });
    rt.depthTexture = new T.DepthTexture(n, n, T.UnsignedIntType);
    rt.depthTexture.compareFunction = T.LessEqualCompare; rt.depthTexture.minFilter = rt.depthTexture.magFilter = T.LinearFilter;
    this.renderer.setRenderTarget(rt); this.renderer.clear(); this.renderer.setRenderTarget(null); return rt;
  }

  /** Compile every shader now, so nothing stalls when the city or the explosion first appears. */
  async warm(done = () => {}) {
    const breathe = () => new Promise(ok => setTimeout(ok));   // lets the loading screen move between two heavy steps
    const r = this.renderer, hidden = this.scene.children.filter(o => !o.visible); hidden.forEach(o => { o.visible = true; });
    const jobs = []; const go = (target, scene, cam) => { r.setRenderTarget(target); jobs.push(r.compileAsync(scene, cam)); };
    go(this.rtScene, this.scene, this.camera); go(this.shadowRT, this.shadowScene, this.camera); this.wires.visible = true; go(this.rtLit, this.wireScene, this.camera); this.wires.visible = false;
    for (const [m, t] of [[this.volume, this.rtVol], [this.atmo, this.rtLit], [this.down, this.rtLit], [this.upm, this.rtLit], [this.final, null]]) { this.quad.material = m; go(t, this.quadScene, this.quadCam); }
    r.setRenderTarget(null); hidden.forEach(o => { o.visible = false; });
    await Promise.race([Promise.all(jobs), new Promise(d => setTimeout(d, 8000))]); done('shaders'); await breathe();
    // Graphics drivers finish the job only at the first real draw, so draw everything once behind the loading screen
    try {
      const one = (n, o) => { const g = new T.BufferGeometry(); for (const [k, w] of o) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n * w), w)); return g; }, dust = one(3, [['aPos', 4], ['aSeed', 4], ['aAt', 1], ['position', 3]]);
      const p = this.cityGeometry([{ x: 0, z: 0, w: 0.02, d: 0.02, h: 0.01, a: 0 }, { x: 0.1, z: 0, w: 0.04, d: 0.04, h: 0.03, a: 0 }], [{ kind: 'primary', line: [[0, 0.1], [0.2, 0.1]] }], { loc: { lat: 28, lon: 2 }, levels: [], h: [] }), was = hidden.map(o => o.geometry);
      hidden.forEach(o => { o.visible = true; if (o === this.rubble || o === this.puffs || o === this.smoke) o.geometry = dust; });
      this.solids.forEach((m, i) => { m.geometry = m.shade.geometry = p[i]; }); this.cars.geometry.instanceCount = 1;
      const shades = [...this.solids, this.trees].map(m => m.shade); shades.forEach(m => { m.visible = true; });
      r.setRenderTarget(this.shadowRT); r.clear(); r.render(this.shadowScene, this.camera); await breathe();
      const all = this.scene.children, seen = all.map(o => o.visible); r.setRenderTarget(this.rtScene); r.clear();
      for (const o of all) { all.forEach(q => { q.visible = q === o; }); r.setRenderTarget(this.rtScene); r.render(this.scene, this.camera); await breathe(); }
      all.forEach((o, i) => { o.visible = seen[i]; }); done('first'); await breathe();
      this.ray.uDepth.value = this.rtScene.depthTexture; this.pass(this.volume, this.rtVol);
      r.setRenderTarget(null); hidden.forEach((o, i) => { o.visible = false; o.geometry = was[i]; }); this.solids.forEach(m => { m.shade.geometry = m.geometry; }); p.forEach(g => g.dispose()); dust.dispose(); this.shadowDirty = true; await this.space.warm(); done('space');
    } catch (e) { console.warn('Warm-up:', e.message); }
  }

  buildPost() {
    const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new T.Mesh(tri); this.quad.frustumCulled = false; this.quadScene = new T.Scene(); this.quadScene.add(this.quad);
    this.quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const P = f => this.mat(G.quadVert, f[0], { depthTest: false, depthWrite: false, blending: f[2] ?? T.NoBlending }, f[1]);
    const v = x => ({ value: x }), ray = { uDepth: v(null), uInvProj: v(new T.Matrix4()), uCamW: v(new T.Matrix4()), uCam: v(V(0, 0, 0)) };
    this.volume = P([G.volumeFrag, { ...ray, uSteps: v(28), uBound: v(new T.Vector4()), uBall: v(new T.Vector4()), uCap: v(new T.Vector4()), uStem: v(new T.Vector4()), uSurge: v(new T.Vector4()), uSmoke: v(V(0.5, 0.45, 0.4)), uCapHeat: v(0) }]);
    this.atmo = P([G.atmoFrag, { ...ray, uScene: v(null), uVolume: v(null), uHasVol: v(0), uHaze: v(1) }]);
    this.down = P([G.downFrag, { uT: v(null), uPx: v(new T.Vector2()), uFirst: v(0) }]);
    this.upm = P([G.upFrag, { uT: v(null), uPx: v(new T.Vector2()), uK: v(1) }, T.AdditiveBlending]);
    this.final = P([G.finalFrag, { uT: v(null), uBloom: v(null), uExposure: v(1.12), uFlash: v(0), uFade: v(0) }]);
    this.ray = ray;
  }

  /** The polar mesh of the ground, made when a quality tier first needs it. */
  grid(tier) {
    if (this.grids[tier]) return this.grids[tier]; const [nr, na] = MESH[tier];
    const grid = new Float32Array((nr + 1) * (na + 1) * 2), idx = new Uint32Array(nr * na * 6);
    for (let i = 0, k = 0; i <= nr; i++) for (let j = 0; j <= na; j++) { grid[k++] = i / nr; grid[k++] = j / na; }
    for (let i = 0, k = 0; i < nr; i++) for (let j = 0; j < na; j++) {
      const a = i * (na + 1) + j, b = a + na + 1;
      idx[k++] = a; idx[k++] = a + 1; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b + 1; idx[k++] = b;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('aGrid', new T.BufferAttribute(grid, 2)); g.setIndex(new T.BufferAttribute(idx, 1)); g.userData = [nr, na];
    return this.grids[tier] = g;
  }
  resize() {
    const w = innerWidth, h = innerHeight, q = TIERS[this.tier], pr = Math.min(devicePixelRatio || 1, q.dpr) * this.scale;
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.rects = !this.split ? [[0, 0, w, h]] : w > h ? [[0, 0, w / 2 - 1, h], [w / 2 + 1, 0, w / 2 - 1, h]] : [[0, 232 + (h - 232) / 2 + 1, w, (h - 232) / 2 - 1], [0, 232, w, (h - 232) / 2 - 1]];
    const [vw, vh] = [this.vw, this.vh] = this.rects[0].slice(2), W = Math.max(2, Math.floor(vw * pr)), H = Math.max(2, Math.floor(vh * pr));
    this.camera.aspect = vw / vh; this.U.uAspect.value = vw / vh;
    const g = this.grid(q.mesh); if (this.earth.geometry !== g || !this.cells.x) { this.earth.geometry = g; this.cells.set(...g.userData); this.triangles = g.index.count / 3; }
    this.volume.uniforms.uSteps.value = q.steps; this.ejecta.geometry.setDrawRange(0, Math.round(46000 * q.rocks)); this.makeShadow();
    if (this.W === W && this.H === H && this.builtTier === this.tier) return;
    this.W = W; this.H = H; this.builtTier = this.tier;
    for (const t of [this.rtScene, this.rtVol, this.rtLit, ...(this.mips || [])]) { t?.depthTexture?.dispose(); t?.dispose(); }
    const mk = (a, b, o = {}) => new T.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: T.HalfFloatType, depthBuffer: false, ...o });
    this.rtScene = mk(W, H, { depthBuffer: true, samples: q.samples });
    this.rtScene.depthTexture = new T.DepthTexture(W, H, T.UnsignedIntType);
    this.rtVol = mk(W / q.vol, H / q.vol); this.rtLit = mk(W, H);
    this.mips = []; for (let i = 1; i < 7; i++) this.mips.push(mk(W >> i, H >> i));
    this.stars.material.uniforms.uDpr.value = pr;
  }

  /** Everything the globe and any later impact need, in one go. `done(name)` is called as each part arrives. */
  async loadGlobe(done = () => {}) {
    const U = this.U, r = this.renderer, float = this.float = r.extensions.has('OES_texture_float_linear'), Q = this.space.Q;
    const get = (name, p, use) => p.then(v => { use(v); done(name); }), nice = (...a) => get(...a).catch(e => { console.warn(a[0], e.message); done(a[0]); });
    const big = this.tier === 2 && !this.small && r.capabilities.maxTextureSize >= 8192;   // four times the memory, so only where there is plenty
    await Promise.all([
      get('noise', work('noise2'), v => { U.uN.value = noiseTexture2D(v); }),
      get('smoke', work('noise3'), v => { U.uVol.value = noiseTexture3D(v); }),
      get('rock', work('sculpt', { name: 'rough', n: this.fine }), g => { const o = this.shapeOf('rough', g); if (!this.shapeName || this.shapeName === 'rough' || !this.rock.geometry.index) this.rock.geometry = o; }),
      get('earth', loadImage(r, big ? 'earth-8k.webp' : 'earth-4k.webp', { repeatX: true, small: true }), v => { U.uDayG.value = v; }),
      get('heights', work('heights', { path: 'earth.hgt', w: 1440, h: 720, cell: 27.8, wrap: true, float }), v => { U.uHG.value = heightTexture(v, true); }),
      nice('night', loadImage(r, 'night.webp', { repeatX: true }), v => { U.uNightT.value = v; }),
      nice('clouds', loadImage(r, 'clouds.webp', { srgb: false, repeatX: true }), v => { U.uClouds.value = v; }),
      nice('moon', loadImage(r, 'moon.webp', { repeatX: true }), v => { Q.uMoon.value = v; }),
    ]);
  }

  /** A single-channel world map from plain numbers. */
  gridTexture(v, w, h) { const o = new T.DataTexture(new Uint16Array(Array.from(v, x => T.DataUtils.toHalfFloat(x))), w, h, T.RedFormat, T.HalfFloatType); o.minFilter = o.magFilter = T.LinearFilter; o.wrapS = T.RepeatWrapping; o.needsUpdate = true; return o; }
  /** Height in km from the coarse world map. */
  worldHeight(lat, lon) {
    const { km, w, h } = this.U.uHG.value.userData ?? {}; if (!km) return 0;
    // Blend between cells exactly as the shader does, or someone on the ground could end up under it
    const u = (lon / 360 + 0.5) * w - 0.5, v = clamp((0.5 - lat / 180) * h - 0.5, 0, h - 1), X = Math.floor(u), Y = Math.min(h - 2, v | 0), a = u - X, b = v - Y, at = (x, y) => km[y * w + ((x % w) + w) % w];
    return mix(mix(at(X, Y), at(X + 1, Y), a), mix(at(X, Y + 1), at(X + 1, Y + 1), a), b);
  }

  loadPlace(loc) {
    const known = this.places.get(loc.id);
    if (known) { this.places.delete(loc.id); this.places.set(loc.id, known); return known; } // most recent last
    const home = loc.live ? this.homeOf(loc) : null, p = home ? this.loadPlace(home).then(d => d.levels.includes(0) ? this.movePlace(d, loc) : this.fetchPlace(loc)) : loc.live ? this.fetchPlace(loc) : this.openPlace(loc);
    p.catch(() => this.places.delete(loc.id)); p.home = home?.id ?? loc.id;
    this.places.set(loc.id, p);
    // Keep the GPU tidy: forget the least recent places, but never one on screen, being compared or being flown to, nor the one its maps come from
    const kept = [loc.id, this.place?.loc.id, this.heading, this.keep?.place.loc.id], homes = new Set(kept.map(k => this.places.get(k)?.home)), all = [...this.places], spare = all.filter(([k, q]) => k !== q.home && !kept.includes(k));
    const old = new Set(all.map(([, q]) => q.home)).size > 4 && all.find(([, q]) => !homes.has(q.home))?.[1].home;
    for (const [k, q] of all) if (old && q.home === old || k !== q.home && spare.length > 2 && k === spare[0][0]) { this.places.delete(k); q.then(d => this.forget(d)).catch(() => {}); }
    return p;
  }
  forget(d) {
    d.gone = true; d.gpu?.forEach(g => g.dispose()); if (d.st && d.st.t !== d.home?.st?.t) d.st.t.dispose(); if (d.home) return;
    for (const t of [...d.c, ...d.h, d.water]) if (t !== this.blank && t !== this.flat) t.dispose();
  }
  /** A place already loaded, or one from the list, whose maps also cover this point. */
  homeOf(loc) {
    const near = l => l && Math.hypot(...toLocal(l.lat, l.lon, loc.lat, loc.lon)) < NEARBY ? l : null, d = this.place;
    return (d?.levels.includes(0) && near((d.home ?? d).loc)) || near(loc.home);
  }
  /** Another target within the maps of a place that is already here. Everything is shared or moved, so it takes no time; what the city lacks on the far side comes later. */
  movePlace(home, loc) {
    const [x, z] = toLocal(home.loc.lat, home.loc.lon, loc.lat, loc.lon), move = b => ({ ...b, x: b.x - x, z: b.z - z }); let list = null;
    const d = { loc, home, shift: [x, z], c: home.c, h: home.h, water: home.water, levels: home.levels, bridges: [], get list() { return list ??= home.list ? [...home.list, ...(home.more ?? [])].sort((a, b) => b.w * b.d * b.h - a.w * a.d * a.h).map(move) : null; }, set list(v) { list = v; } };
    d.base = this.heightAt(d, 0, 0);
    const settle = () => { d.list = null; if (home.st && !d.st) { d.st = { ...home.st, x: home.st.x - x, z: home.st.z - z, roads: null }; if (this.place === d) this.bindStreets(); } d.bridges = [...home.bridges, ...(home.moreBridges ?? [])].map(b => ({ ...b, line: b.line.map(p => [p[0] - x, p[1] - z]) })); const was = d.gpu; d.gpu = home.pack ? this.cityFrom(moved(home.pack, x, z)) : null; if (this.place === d && !this.obs && !this.split) this.showCity(d.gpu); was?.forEach(g => g.dispose()); };
    settle(); if (d.base > -0.02 && !(d.st && Math.hypot(x, z) < 0.3)) this.widen(home, d, settle).catch(e => console.warn('City:', e.message));
    return d;
  }
  /** Fetch what is missing of the city around a moved target. */
  async widen(home, d, settle) {
    await home.later; if (d.gone) return; if (home.pack && !d.gpu) settle();
    const [x, z] = d.shift, { lat, lon } = home.loc, c = await this.live.city({ lat0: lat, lon0: lon, cx: x, cz: z, reach: 4.4, cap: 42000 }); if (d.gone || home.gone) return;
    const news = c.buildings.filter(b => !this.knows(home, b.x, b.z)), bridges = unknown(c.bridges.filter(b => !this.knows(home, ...b.line[0])), [...home.bridges, ...(home.moreBridges ?? [])]);
    if (news.length) {
      if (home.loc.live) await this.lower(home, [...(home.list ?? []), ...(home.more ?? []), ...news]);
      const extra = dress(news, bridges, (x, z) => this.heightAt(home, x, z), { ...styleOf(lat, lon), bare: true }); home.pack = home.pack ? joined(home.pack, extra) : extra; (home.more ??= []).push(...news); (home.moreBridges ??= []).push(...bridges);
    }
    (home.discs ??= [[0, 0, home.city]]).push([x, z, 4.4]); if (news.length) settle(); if (!d.st || Math.hypot(x, z) > 2.5) await this.pave(d, c.streets, 0, 0, 5);      // painting them anew stops the picture for a moment, so not while the old ones reach far enough
  }
  /** Is this point, measured from where the maps are centred, in a part of the city that is loaded? margin: how far inside. */
  knows(home, x, z, margin = 0) { return !!home.pack && (home.discs ?? [[0, 0, home.city]]).some(([a, b, r]) => Math.hypot(x - a, z - b) < r - margin); }

  async openPlace(loc) {
    const r = this.renderer, at = l => loc.levels.includes(l);
    const [q, water, ...c] = await Promise.all([work('place', { id: loc.id, levels: loc.levels, city: !!loc.city, float: this.float, lat: loc.lat, lon: loc.lon }), at(0) ? loadImage(r, `loc/${loc.id}-water.webp`, { srgb: false }) : this.blank,
      ...[0, 1, 2].map(l => at(l) ? loadImage(r, `loc/${loc.id}-${l}.webp`) : this.blank)]);
    let list = null; const d = { loc, city: 4.5, c, h: q.h.map(v => v ? heightTexture(v) : this.flat), levels: loc.levels, water, bridges: q.bridges, get list() { return list ??= q.raw ? footprints(q.raw) : null; }, set list(v) { list = v; } };
    if (q.city) d.gpu = this.cityFrom(d.pack = q.city);
    d.base = this.heightAt(d, 0, 0);
    if (loc.city) loadStreets(`loc/${loc.id}-streets.bin`).then(s => this.pave(d, s, 0, 0, 5)).catch(() => {});   // nice to have, so never waited for
    return d;
  }

  /** Detailed terrain tiles give the sea as exactly 0 m; borrow its depth from the world map. */
  deepen({ km, n }, lat, lon, cx, cz, half) {
    const L = 17, deep = new Float32Array(L * L), to = v => v / (n - 1) * (L - 1);
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) deep[j * L + i] = this.worldHeight(...toLatLon(lat, lon, cx + half * (2 * i / (L - 1) - 1), cz + half * (2 * j / (L - 1) - 1)));
    for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
      if (Math.abs(km[k]) > 1e-6) continue; const u = to(x), v = to(y), i = Math.min(L - 2, u | 0), j = Math.min(L - 2, v | 0), a = u - i, b = v - j, q = j * L + i;
      km[k] = Math.min(-0.006, mix(mix(deep[q], deep[q + 1], a), mix(deep[q + L], deep[q + L + 1], a), b));
    }
    return km;
  }

  /** Any other point on Earth: patches come from public map servers, coarse to fine so colours can be matched. */
  async fetchPlace(loc) {
    const { lat, lon } = loc, geo = new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(frame(lat, lon))), r = this.renderer;
    const d = { loc, city: 4.4, c: [this.blank, this.blank, this.blank], h: [this.flat, this.flat, this.flat], levels: [], water: this.blank, list: null, bridges: [] };
    let coarse = null;
    for (const [l, size, metres] of [[2, 1024, 3100], [1, 1024, 300], [0, this.tier ? 2048 : 1024, this.tier ? 15 : 30]]) {
      try {
        const q = await this.live.patch({ lat, lon, geo, half: HALF[l], size, metres, coarse, water: l === 0 });
        d.c[l] = q.color; d.h[l] = heightTexture(await work('sea', { km: this.deepen(q, lat, lon, 0, 0, HALF[l]), n: q.n, cell: HALF[l] * 2 / q.n, float: this.float, wet: q.wet })); if (q.water) d.water = q.water;
        d.levels.unshift(l); coarse = { texture: q.color, cx: 0, cz: 0, half: HALF[l] };
      } catch (e) { d.problem = e.message; if (l < 2) break; }
    }
    d.base = d.levels.length ? this.heightAt(d, 0, 0) : this.worldHeight(lat, lon);
    if (d.levels.includes(0) && d.base > -0.02) d.later = this.live.city({ lat0: lat, lon0: lon, reach: 4.4, cap: 42000 }).then(async c => {
      await this.lower(d, c.buildings);
      d.list = c.buildings; d.bridges = c.bridges; if (d.gone) return; this.pave(d, c.streets, 0, 0, 5);
      if (this.place === d && !this.obs && !this.split) { this.setCity(d); this.grown = 0; }
    }).catch(e => { d.problem = e.message; });
    return d;
  }

  /** The heights of a live place came before its buildings: take out the hills its towers left, unless someone is already watching an impact there. list: buildings measured from the middle of the maps. */
  async lower(d, list) {
    const t = d.h[0], q = t.userData, tall = list.filter(b => b.h > 0.03).map(({ x, z, w, d, h }) => ({ x, z, w, d, h })), busy = () => d.gone || this.fx || this.obs || this.split; if (!q?.km || !tall.length || busy()) return;
    const r = await work('lower', { km: q.km, w: q.w, tex: t.image.data, cell: 32 / q.w, list: tall, float: this.float }).catch(() => null); if (!r || busy()) return;
    q.km = r.km; t.image.data = r.tex; t.needsUpdate = true; const p = this.place;
    d.base = this.heightAt(d, 0, 0); if (p === d || p?.home === d) { p.base = this.heightAt(p, 0, 0); this.U.uBase.value = Math.max(0, p.base); this.shadowDirty = true; }
  }

  /** Draw the street map for a place or an observer, `half` km to each side of (x, z). */
  async pave(o, streets, x, z, half) {
    if (!streets?.length) return; const loc = o.loc ?? this.place.loc;
    try {
      const bmp = await this.live.city({ paint: true, streets, tracks: tracks(loc.lat, loc.lon, x, z), half, size: this.tier ? 4096 : 2048 }); if (o.gone) { bmp.close(); return; }
      const t = new T.Texture(bmp); t.flipY = false; t.colorSpace = T.NoColorSpace; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
      t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); this.renderer.initTexture(t); bmp.close();
      o.st = { t, x, z, half, k: 0, streets }; if (this.place === o || this.obs === o) this.bindStreets(); this.shadowDirty = true;
    } catch (e) { console.warn('Street map:', e.message); }
  }
  /** The streets within a few hundred metres of someone about to stand at (o.x, o.z). */
  async paveNear(o) {
    const s = o.st ?? this.place?.st; if (!s?.streets?.length || Math.max(Math.abs(o.x - s.x), Math.abs(o.z - s.z)) > s.half) return;
    try {
      const half = [0.17, 0.35, 0.4][this.tier], bmp = await this.live.city({ paint: true, streets: s.streets, cx: o.x - s.x, cz: o.z - s.z, tracks: tracks(this.place.loc.lat, this.place.loc.lon, o.x, o.z), half, size: this.tier ? 2048 : 1024 }), t = new T.Texture(bmp);
      t.flipY = false; t.colorSpace = T.NoColorSpace; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); this.renderer.initTexture(t); bmp.close(); o.sd = { t, x: o.x, z: o.z, half };
    } catch (e) { console.warn('Street detail:', e.message); }
  }
  bindStreets() {
    const s = this.obs?.st ?? this.place?.st, U = this.U; this.paving = s; U.uSt.value = s?.t ?? this.blank; U.uStC.value.set(s?.x ?? 0, s?.z ?? 0, s?.half ?? 1, s?.k ?? 0);
    const q = this.obs?.sd; U.uSd.value = q?.t ?? this.blank; U.uSdC.value.set(q?.x ?? 0, q?.z ?? 0, q?.half ?? 1, q ? 1 : 0);
  }

  /** Ground height in km at a local point, from the finest patch that covers it. */
  heightAt(d, x, z) {
    const n = d === this.place && this.obs?.near, [a, b] = d.shift ?? [0, 0]; if (n && Math.max(Math.abs(x - n.x), Math.abs(z - n.z)) < 12) return readPatch(n.h.userData, n.x, n.z, 16, x, z);
    return groundAt(d.h.map(t => t.userData), d.levels, x + a, z + b) ?? this.worldHeight(...toLatLon(d.loc.lat, d.loc.lon, x, z));
  }

  cityGeometry(list, bridges, d, near) {
    // Looks follow the position, so a moved city is put together where it was first loaded and then moved
    const [a, b] = d.shift ?? [0, 0], { lat, lon } = (d.home ?? d).loc, move = a || b;
    const p = dress(move ? list.map(q => ({ ...q, x: q.x + a, z: q.z + b })) : list, move ? bridges.map(q => ({ ...q, line: q.line.map(p => [p[0] + a, p[1] + b]) })) : bridges, (x, z) => this.heightAt(d, x - a, z - b), styleOf(lat, lon), near && { ...near, x: near.x + a, z: near.z + b });
    if (move) for (const q of [p.boxes, p.houses, p.ruins, p.works]) if (q) for (let i = 0; i < q.n; i++) { q.iPos[i * 2] -= a; q.iPos[i * 2 + 1] -= b; }
    if (move && p.works) p.works.decks = shifted(p.works.decks, a, b);
    if (!near) d.pack = p; return this.cityFrom(p);
  }
  /** Geometries for `this.solids`, in that order. */
  cityFrom({ boxes, houses, ruins, works, cuts }) {
    const mesh = new T.BufferGeometry(); mesh.userData.n = works?.n ?? 0; mesh.userData.decks = works?.decks ?? null; for (const [k, n] of [['position', 3], ['normal', 3], ['iPos', 2], ['iMisc', 4], ['aUv', 3], ['aTint', 1]]) mesh.setAttribute(k, new T.BufferAttribute(works?.[k] ?? new Float32Array(n), n)); if (works) mesh.setIndex(new T.BufferAttribute(works.index, 1));
    return [...[[boxes, BOX], [houses, HOUSE], [ruins, WRECK]].map(([p, shape], list) => {
      const g = new T.InstancedBufferGeometry(); g.userData.cuts = list < 2 ? cuts.filter((_, i) => i % 2 === list) : null; const wreck = shape === WRECK, most = Math.min(p.n, wreck ? WRECKS[this.tier] : 1e9); if (wreck) g.userData.all = p;
      g.setAttribute('position', new T.BufferAttribute(shape.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(shape.nor, 3)); g.setIndex(shape.ix); if (shape.part) g.setAttribute('aPart', new T.BufferAttribute(shape.part, 3));
      for (const [k, n] of [['iPos', 2], ['iSize', 3], ['iMisc', 4], ['iAng', 1], ['iRuin', 1]]) g.setAttribute(k, new T.InstancedBufferAttribute(wreck ? p[k].slice(0, most * n) : p[k], n));
      g.userData.from = 0; g.userData.most = most; g.instanceCount = g.userData.n = p.n; return g;
    }), mesh];
  }
  setCity(d) {
    if (!d.gpu && d.list?.length) d.gpu = this.cityGeometry(d.list, d.bridges, d);
    this.showCity(d.gpu);
  }
  showCity(gpu) {
    this.hasCity = !!gpu; this.shadowDirty = true; if (!gpu) return;
    this.solids.forEach((m, i) => { m.geometry = m.shade.geometry = gpu[i]; });
  }

  bindPlace(d) {
    const U = this.U, n = this.obs?.near; this.place = d;
    [U.uC0.value, U.uC1.value, U.uC2.value] = d.c; [U.uH0.value, U.uH1.value, U.uH2.value] = d.h; U.uWater.value = d.water; const [a, b] = d.shift ?? [0, 0], far = Math.hypot(a, b) > 1.2; U.uShift.value.set(a, b); U.uP0.value.set(-a, -b);
    if (!this.obs) U.uTreeC.value.set(far ? 0 : -a, far ? 0 : -b, 2.6);      // for a small move the trees stay where they were
    if (n) { U.uC0.value = n.c; U.uH0.value = n.h; U.uWater.value = n.water; U.uP0.value.set(n.x, n.z); }
    U.uTide.value = U.uH0.value.userData?.tide ?? 0.012;
    const { lat, lon } = (d.home ?? d).loc, st = styleOf(lat, lon); U.uTown.value.set(st.paint, st.sand); U.uBase.value = Math.max(0, d.base); this.bindStreets();
    this.levels = [0, 1, 2].map(l => d.levels.includes(l) || (l === 0 && n) ? 1 : 0);
  }
  usePlace(d) { this.bindPlace(d); this.patch = [0, 0, 0]; this.patchGoal = [...this.levels]; this.setCity(d); }

  /** Turn the planet to a place while the camera swings up and back down. */
  async flyTo(loc, viewOf) {
    const token = this.flight = {}; this.pan = null; this.leaveStreet(); this.hasCityAt = !!loc.city || !!loc.live; this.heading = loc.id; this.facing = loc.facing; let view = viewOf();
    const from = this.geo.clone(), to = frame(loc.lat, loc.lon), sep = from.angleTo(to);
    const start = { ...this.cam }, t0 = performance.now(), ms = this.reduced ? 10 : 1700 + sep * 650;
    const was = this.place, loading = this.loadPlace(loc); loading.catch(() => {});
    // Close by, keep the view until the new ground is here, then slide across. Farther away, or if it cannot be loaded, climb
    if (was && sep * R < CLOSE && sep > 0 && was.levels.includes(0) && this.cam.dist < 60 && (this.patch[0] === 1 || this.reduced)) { const d = await loading.catch(() => null); if (this.flight !== token) return false; if (d?.levels.includes(0)) return this.glideTo(d, was, to, viewOf, token); }
    if (loc.live) this.hasCityAt = loc.people > 3000;
    this.goal = null; this.patchGoal = [0, 0, 0]; this.clearImpact(); this.hideRock = true;
    const hop = Math.log(mix(Math.max(start.dist, 400), 12000, clamp(sep * 0.9))), same = sep < 1e-3;
    let az0 = start.az; while (az0 - view.az > Math.PI) az0 -= 2 * Math.PI; while (view.az - az0 > Math.PI) az0 += 2 * Math.PI;
    let data = null; loading.then(d => { data = d; }, () => {});
    await new Promise((done, fail) => {
      let hold = 0, last = t0;
      const tick = now => {
        if (this.flight !== token) return done();
        // Wait high above the ground until the imagery has arrived
        let k = clamp((now - t0 - hold) / ms);
        if (!data && k > 0.62) { hold += now - last; k = 0.62; }
        last = now; view = viewOf();
        this.geo.slerpQuaternions(from, to, same ? 1 : ease(clamp(k / 0.62)));
        const a = Math.log(start.dist), b = Math.log(view.dist), s = ease(k);
        const arc = same ? 0 : Math.max(0, hop - (a + b) / 2) * Math.sin(Math.PI * Math.min(1, k < 0.45 ? k / 0.9 : 0.5 + (k - 0.45) / 1.1));
        this.cam.dist = Math.exp(mix(a, b, s) + arc * (1 - s * 0.35));
        this.cam.az = mix(az0, view.az, s); this.cam.el = mix(start.el, view.el, s); this.cam.y = mix(start.y, view.y, s);
        if (data && this.place !== data && k > 0.6) this.usePlace(data);
        k < 1 ? requestAnimationFrame(tick) : done();
      };
      requestAnimationFrame(tick);
      loading.catch(fail);
    });
    if (this.flight !== token) return false;
    this.hideRock = false; return true;
  }

  /** A new target within the maps on screen: change over at once and slide the camera across. */
  async glideTo(d, was, to, viewOf, token) {
    if (this.flight !== token) return false;
    const [a, b] = d.shift ?? [0, 0], [p, q] = was.shift ?? [0, 0], [x, z] = (d.home ?? d) === (was.home ?? was) ? [p - a, q - b] : toLocal(d.loc.lat, d.loc.lon, was.loc.lat, was.loc.lon), far = Math.hypot(x, z), start = { ...this.cam }, ms = this.reduced ? 10 : Math.min(2200, 650 + far * 180), t0 = performance.now();
    this.goal = null; this.clearImpact(); this.hideRock = true; this.hasCityAt = !!(d.pack ?? d.home?.pack); this.geo.copy(to); this.bindPlace(d); this.patchGoal = [...this.levels]; this.setCity(d); this.pan = { x, z };
    let az0 = start.az; const az1 = viewOf().az; while (az0 - az1 > Math.PI) az0 -= 2 * Math.PI; while (az1 - az0 > Math.PI) az0 += 2 * Math.PI;
    await new Promise(done => {
      const tick = now => {
        if (this.flight !== token) return done();
        const k = clamp((now - t0) / ms), s = ease(k), v = viewOf(); this.pan = { x: x * (1 - s), z: z * (1 - s) }; this.cam.dist = Math.exp(mix(Math.log(start.dist), Math.log(v.dist), s)); this.cam.az = mix(az0, v.az, s); this.cam.el = mix(start.el, v.el, s); this.cam.y = mix(start.y, v.y, s);
        const over = 4 * s * (1 - s); this.cam.dist += far * 0.25 * over; this.cam.y += far * 0.05 * over;      // up a little on the way, to clear hills
        k < 1 ? requestAnimationFrame(tick) : done();
      };
      requestAnimationFrame(tick);
    });
    if (this.flight !== token) return false; this.pan = null; this.hideRock = false; return true;
  }

  setMaterial(name, tint) { this.paint(ROCKS[name], tint); }
  paint(m, tint = [m.a, m.b]) {
    const u = this.rock.material.uniforms; u.uTintA.value.set(...tint[0]); u.uTintB.value.set(...tint[1]); u.uMetal.value = m.metal; u.uIce.value = tint[0] === m.a ? m.ice : m.ice * 0.1;
  }
  shapeOf(name, g) {
    const o = new T.BufferGeometry(); o.setAttribute('position', new T.BufferAttribute(g.pos, 3)); o.setAttribute('normal', new T.BufferAttribute(g.nor, 3)); o.setIndex(new T.BufferAttribute(g.idx, 1)); o.userData.reach = g.reach; this.shapes.set(name, o); return o;
  }
  /** Give the rock another shape. It is sculpted in the background and swapped in, growing, when ready. */
  setShape(name) {
    if (this.shapeName === name) return; this.shapeName = name;
    const use = g => { if (this.shapeName !== name || this.rock.geometry === g) return; this.rock.geometry = g; this.rock.rotation.y = 0.45; if (!this.falling && !this.fx) this.showRock = Math.min(this.showRock, 0.3); this.onShape?.(); };
    const known = this.shapes.get(name); if (known) { use(known); return; }
    work('sculpt', { name, n: this.fine }).then(g => use(this.shapes.get(name) ?? this.shapeOf(name, g))).catch(e => console.warn('Shape:', e.message));
  }
  get reach() { return this.rock.geometry.userData.reach ?? 1.1; }
  /** Small studio pictures of rocks: [{ shape, material, tint }] in, one canvas each out.
   *  Drawn at twice the size and averaged down, because phones can't multisample float targets. */
  async *portraits(list, size = 200) {
    const r = this.renderer, u = this.rock.material.uniforms, U = this.U, n = size * 2, rt = new T.WebGLRenderTarget(n, n, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), cam = new T.PerspectiveCamera(20, 1, 0.1, 50), px = new Float32Array(n * n * 4), sun = V(-0.55, 0.62, 0.56).normalize();
    for (const q of list) {
      const own = this.shapes.get(q.shape), g = own ?? this.shapeOf(q.shape, await work('sculpt', { name: q.shape, n: 44 })); if (!own) this.shapes.delete(q.shape);
      const mesh = new T.Mesh(g, this.rock.material), scene = new T.Scene(); mesh.rotation.set(0.12, 0.45, 0.06); mesh.frustumCulled = false; scene.add(mesh); mesh.updateMatrixWorld(true);
      cam.position.set(0, 1.1, g.userData.reach * 6.4); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
      const keep = [u.uTintA.value.clone(), u.uTintB.value.clone(), u.uMetal.value, u.uIce.value, u.uHeat.value, U.uSun.value, u.uRot.value.clone(), r.getClearAlpha()];
      this.paint(ROCKS[q.material], q.tint); u.uHeat.value = 0; U.uSun.value = sun; u.uRot.value.setFromMatrix4(mesh.matrixWorld);
      r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, n, n, px); r.setRenderTarget(null);
      u.uTintA.value.copy(keep[0]); u.uTintB.value.copy(keep[1]); u.uMetal.value = keep[2]; u.uIce.value = keep[3]; u.uHeat.value = keep[4]; U.uSun.value = keep[5]; u.uRot.value.copy(keep[6]); r.setClearColor(0, keep[7]); if (!own) g.dispose();
      const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size);
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const a = ((n - 2 - 2 * j) * n + 2 * i) * 4, b = (j * size + i) * 4, mean = k => (px[a + k] + px[a + 4 + k] + px[a + n * 4 + k] + px[a + n * 4 + 4 + k]) / 4, w = mean(3); for (let k = 0; k < 3; k++) im.data[b + k] = 255 * (1 - Math.exp(-Math.max(0, mean(k) / (w || 1)) * 0.95)) ** (1 / 2.2); im.data[b + 3] = 255 * w; }
      x.putImageData(im, 0, 0); yield c; await new Promise(d => setTimeout(d));
    }
    rt.dispose();
  }

  /** Camera for sizing up the rock as it hangs, at true scale, over the target. */
  aimView(km) {
    const base = Math.max(0, this.place?.base ?? 0), portrait = this.camera.aspect < 0.9 ? 1.6 : 1;
    const y = this.hoverHeight(km);
    return { dist: (0.42 + km * 4.6 * Math.max(1, this.reach / 1.25)) * portrait, el: 0.2 + 0.1 * step(0.5, 10, km), az: this.facing ?? 0.62, y: base + y - km * 0.16 - 0.04 };
  }
  hoverHeight(km) { return (this.hasCityAt ? 0.5 : 0.24) + km * Math.max(0.72, this.reach * 0.5 + 0.12); }

  // ---- Impact ---------------------------------------------------------------------------

  /** Precompute everything that only depends on the impact itself. */
  prepare(sim) {
    const e = Math.cbrt(sim.energy) * 2e-6, cr = sim.crater ? sim.crater.diameter / 2000 : 0, cav = sim.cavity / 2000;
    const rf = sim.airburst ? e * 3 : Math.max(e, cr * 0.95, cav * 0.8), Mt = sim.megatons;
    const Tr = 60 * Mt ** 0.06, top = sim.airburst ? sim.burstHeight / 1000 + rf * 1.5 : Math.min(20 * Mt ** 0.2, rf * 30, 900) + rf;
    const z = Object.fromEntries(sim.zones.map(q => [q.id, q.r / 1000]));
    const reach = Math.max(z.windows, z.collapse, cr * 3, 1), endT = clamp(Math.max(sim.shockArrival(Math.min(reach, 4500) * 1000) * 1.05, Tr * 2.6), 60, 14000);
    const frameR = Math.max(z.collapse * 1.25, z.flattened * 1.6, cr * 3.2, cav * 4, z.windows * 0.55, sim.burstHeight / 1000 * 0.6, 1.2);
    this.farK = 0; this.fx = this.applyFx({ sim, scar: scar(sim.seed ?? 1, sim.input.angle), rf, cr, cav, Tr, top, z, endT, frameR, Mt, Tc: sim.crater?.formation ?? 1, burst: sim.burstHeight / 1000, tb: 0.22 * rf ** 0.75 + 0.05, ...this.wreckage(sim, z, cr) });
    return this.fx;
  }
  /** Point the shaders at one particular impact. */
  applyFx(f) {
    const { sim, cr, cav } = f, U = this.U;
    U.uZone.value = sim.zones.map(q => q.r / 1000); U.uIgnite.value = sim.ignition / 1000; U.uTrees.value = sim.treesDown / 1000; U.uComplex.value = sim.crater?.complex ? 1 : 0;
    U.uSeed.value.set(...f.scar.seed); U.uForm.value.set(...f.scar.form); U.uBreach.value.set(...f.scar.breach, 0);
    const E = this.ejecta.material.uniforms, wet = sim.ocean;
    E.uRc.value = wet ? cav * 0.9 : cr; E.uTc.value = wet ? 0.8 * Math.sqrt(sim.cavity / 9.81) : f.Tc; E.uTint.value.set(...(wet ? [0.62, 0.7, 0.74, 0.12] : [0.13, 0.105, 0.085, 1]));
    this.volume.uniforms.uSmoke.value.set(...(wet ? [0.8, 0.82, 0.85] : [0.47, 0.41, 0.355]));
    this.rubble.geometry = f.rubble; this.puffs.geometry = f.puffs; this.smoke.geometry = f.smoke; this.smoke.material.uniforms.uScale.value = f.smokeScale;
    return f;
  }

  /** Where bits of buildings will fly from, and where smoke will rise. */
  wreckage(sim, z, cr) {
    const rnd = mulberry(17), o = this.obs, list = (o?.list ?? this.place?.list ?? []).filter(b => { const r = Math.hypot(b.x, b.z); return r < z.collapse && r > cr * 1.15; });
    const cloud = (n, at) => {
      const p = new Float32Array(n * 4), s = new Float32Array(n * 4).map(rnd), t = new Float32Array(n), g = new T.BufferGeometry(); let far = 0;
      for (let i = 0; i < n; i++) { const [x, y, a, b, c = 0] = at(i); p.set([x, y, a, b], i * 4); t[i] = c; far = Math.max(far, c); }
      g.setAttribute('aPos', new T.BufferAttribute(p, 4)); g.setAttribute('aSeed', new T.BufferAttribute(s, 4)); g.setAttribute('aAt', new T.BufferAttribute(t, 1)); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
      g.userData.last = far; return g;
    };
    const from = () => {
      const b = list[Math.floor(list.length * rnd() ** 1.6)], u = (rnd() - 0.5) * b.w, v = (rnd() - 0.5) * b.d, c = Math.cos(b.a), s = Math.sin(b.a), x = b.x + u * c - v * s, y = b.z + u * s + v * c;
      return [x, y, b.h, Math.max(0, this.heightAt(this.place, b.x, b.z)), sim.shockArrival(Math.hypot(b.x, b.z) * 1000) + rnd() * 0.15];
    };
    const k = list.length ? TIERS[this.tier].rocks : 0;
    const reach = Math.max(sim.ignition / 1000, z.collapse), columns = sim.ocean || reach < 0.3 ? 0 : 54, scale = clamp(reach * 0.022, 0.03, 4), spots = [];
    for (let i = 0; i < columns; i++) {
      const a = rnd() * 6.283, q = Math.min(Math.max(cr * 1.4, reach * 0.12) + (reach * 0.95) * rnd() ** 0.8, reach), x = q * Math.cos(a), y = q * Math.sin(a), h = this.heightAt(this.place, x, y);
      spots.push([x, y, Math.max(0, h), h > 0.0005 && q > cr * 1.2 ? 1 : 0]);
    }
    return { rubble: cloud(Math.round(16000 * k), from), puffs: cloud(Math.round(5000 * k), from), smoke: cloud(columns * 46, i => spots[i % columns]), smokeScale: scale };
  }

  /** What kind of land this is: how wet, whether it is frozen, and where the sea would come into the crater. */
  ground(cr) {
    const { lat, lon } = this.place.loc, tiny = this.U.uDayG.value.userData?.tiny; let wet = Math.abs(lat) > 14 && Math.abs(lat) < 33 ? 0.35 : 0.8, frozen = Math.abs(lat) > 72, n = 0, R0 = 0, G0 = 0, B0 = 0;
    if (tiny) {      // read it from the colour of the land on the world map
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const x = ((Math.floor((lon + 180) / 360 * tiny.w) + i) % tiny.w + tiny.w) % tiny.w, y = clamp(Math.floor((90 - lat) / 180 * tiny.h) + j, 0, tiny.h - 1), k = (y * tiny.w + x) * 4, [a, b, c] = tiny.data.subarray(k, k + 3); if (c > a * 1.25 && c > b) continue; n++; R0 += a; G0 += b; B0 += c; }
      if (n) { const l = (R0 * 0.3 + G0 * 0.6 + B0 * 0.1) / n; wet = 1 - step(0, 0.17, (R0 - G0) / n / (l + 1)); frozen = l > 185 && Math.abs(R0 - B0) / n < 26; }
    }
    let low = 1e3, sea = null; const d = this.place;
    for (let i = 0; i < 48; i++) { const a = i / 48 * 6.283, ux = Math.cos(a), uz = Math.sin(a); low = Math.min(low, this.heightAt(d, ux * cr, uz * cr)); for (const q of [1, 1.15, 1.3]) { const h = this.heightAt(d, ux * cr * q, uz * cr * q); if (h < Math.min(-0.0005, sea?.h ?? 0)) sea = { h, x: ux, z: uz }; } }
    return { wet: frozen ? 0.5 : wet, frozen, low, sea };
  }
  /** The land some time after the impact. `s` comes from chronicle(); null shows it as it was before. */
  setAge(land, s) {
    const o = this.obs; if (o?.rim) { o.ground = s ? mix(o.young, o.old, s.erode) : o.before; o.eye = s ? o.height : Math.max(0.05, o.height); this.plant(o); }   // before the impact, a little above the roofs
    const f = this.fx, U = this.U, { cr, sim } = f, key = s ? `${s.erode.toFixed(3)} ${s.green.toFixed(2)} ${s.gone.toFixed(2)} ${sim.seed}` : 'before', dirty = this.shadowDirty || this.aged !== key; this.aged = key; this.setTime(f.endT, 1); this.farK = 0;
    U.uFire.value = U.uMelt.value = U.uDust.value = U.uRings.value = 0; U.uReentry.value.set(0, 0); U.uFlashCol.value.set(0, 0, 0); this.volume.uniforms.uBound.value.w = 0; this.shadowDirty = dirty;
    for (const m of [this.rubble, this.puffs, this.smoke, this.ejecta, this.dome]) m.visible = false;
    if (!s) { U.uCr.value.w = 0; U.uShockR.value = 0; U.uLand.value.set(0, 0, 0, 0); U.uLake.value.set(-1e3, 0, land.wet, 0); return; }
    U.uLand.value.set(s.erode, s.green, s.scorch, s.gone);
    if (!cr) { U.uLake.value.set(-1e3, 0, land.wet, 0); return; }
    if (land.sea) { U.uBreach.value.set(land.sea.x, land.sea.z, 1, 1); U.uLake.value.set(0, 1.95, land.wet, 0); return; }
    const c = U.uCr.value, deep = c.y * (1 - 0.45 * s.erode), rim = c.z * (1 - 0.7 * s.erode), floor = U.uBase.value + rim - deep, brim = Math.min(U.uBase.value, land.low + rim * 0.4);
    U.uLake.value.set(s.lake > 0.004 ? floor + s.lake * Math.max(0, brim - floor) : -1e3, 1.03, land.wet, land.frozen ? 1 - s.scorch : 0);
  }
  /** The same impact with another seed. */
  reshape(seed) { const f = this.fx; f.scar = scar(seed, f.sim.input.angle); this.applyFx(f); this.shadowDirty = true; }
  ageView() { const f = this.fx, port = this.camera.aspect < 0.9 ? 1.5 : 1; return { dist: f.cr ? f.cr * 6.4 * port : clamp(Math.max(f.z.collapse * 2.2, f.sim.treesDown / 1000 * 1.1), 1.5, 60) * port, el: 0.52, az: this.cam.az, y: this.U.uBase.value }; }

  clearImpact() {
    const U = this.U; if (this.fx && this.fx !== this.keep?.fx) for (const k of ['rubble', 'puffs', 'smoke']) this.fx[k].dispose();
    this.fx = null; this.rubble.visible = this.puffs.visible = this.smoke.visible = false; U.uPin.value.x = 0; U.uGust.value = U.uSear.value = 0; this.simTime = -1; this.sim = null;
    U.uCr.value.set(0, 0, 0, 0); U.uShockR.value = 0; U.uFire.value = 0; U.uIgnite.value = 0; U.uMelt.value = 0; U.uEjecta.value = 0; U.uDust.value = 0; this.young();
    U.uWave.value.set(0, 0, 1, 1); U.uCav.value.set(0, 0); U.uReentry.value.set(0, 0); U.uFlashCol.value.set(0, 0, 0); U.uRings.value = 0;
    this.volume.uniforms.uBound.value.w = 0; this.ejecta.visible = this.dome.visible = this.trail.visible = false; this.flash = 0; this.shadowDirty = true;
  }

  /** Back to the first hours. */
  young() { const U = this.U; if (this.aged) this.shadowDirty = true; this.aged = false; U.uLand.value.set(0, 0, 0, 0); U.uLake.value.set(-1e3, 0, 0.6, 0); if (this.fx) U.uBreach.value.set(...this.fx.scar.breach, 0); }

  /** Put the whole world in its state `t` seconds after impact. Pure function of t, so it can be scrubbed. */
  setTime(t, u) {
    const f = this.fx; if (!f) return;
    const { sim, rf, cr, cav, Tr, Tc, tb, burst, Mt } = f, U = this.U, base = U.uBase.value;
    const before = t < 0; if (before) t = 0;
    this.simTime = before ? -1 : t; this.farK = ease(clamp((u - 0.6) / 0.36));   // follow the cloud first, the globe later
    const cool = Math.sqrt(rf) + 0.6;

    const was = f.front ?? 0, front = f.front = U.uShockR.value = sim.shockRadius(t) / 1000, edge = this.obs ? this.obs.km + 7 : 7;
    if (Math.min(was, front) < edge && (was !== front || t < Tc * 3)) this.shadowDirty = true;   // only while the city is changing
    if (sim.crater && cr) {
      const g = clamp(1 - Math.exp(-3.2 * t / Tc)) ** 0.7;
      const relief = 1 + 1.4 * step(6, 60, cr);
      U.uCr.value.set(cr, sim.crater.depth / 1000 * relief, sim.crater.rim / 1000 * relief, sim.ocean ? 0 : g);
      U.uEjecta.value = step(Tc * 0.3, Tc * 2.2, t); U.uMelt.value = sim.entry.speed > 12000 ? Math.exp(-t / (f.endT * 0.8)) * step(0, Tc * 0.5, t) * 0.9 : 0;
    }
    if (sim.ocean && cav) {
      const To = 0.9 * Math.sqrt(sim.cavity / 9.81), open = Math.min(1, (t / To) ** 0.5), shut = step(To, To * 3.2, t), depth = Math.min(sim.input.waterDepth / 1000, cav * 0.7);
      U.uCav.value.set(cav * open * (1 - shut * 0.6) * (shut >= 1 ? 0 : 1), depth * open * (1 - shut) - depth * 0.5 * Math.sin(Math.PI * step(To * 2, To * 3.2, t)));
      const c = Math.sqrt(9.81 * sim.input.waterDepth) / 1000, wl = Math.max(cav * 0.7, 1);
      U.uWave.value.set(sim.waveSource / 1000 * step(To * 0.7, To * 2, t), cav + c * Math.max(0, t - To * 0.6), wl, cav * 0.75);
    }
    U.uFire.value = f.sim.ocean ? 0 : step(tb, tb * 6 + 2, t);
    const mega = step(5.5, 7.3, Math.log10(Mt));
    U.uDust.value = mega * step(Tr, Tr * 5, t) * 0.6;
    U.uReentry.value.set(Math.max(cr, 1) + 6.5 * t, mega * step(60, 400, t) * Math.exp(-t / 5000) * 0.6);

    // Fireball, then cap, stem and surge
    const v = this.volume.uniforms, grow = 1 - Math.exp(-t / tb), out = 1 - 0.995 * step(0.72, 0.99, u);
    if (sim.airburst) {
      const cap = step(tb * 5, Tr * 0.5, t), rise = rf * 1.6 * (1 - Math.exp(-t / Tr)), y = burst + rise, ring = rf * (0.3 + 1.5 * (1 - Math.exp(-t / Tr)));
      v.uBall.value.set(y, rf * grow * 0.75, 1.7 * Math.exp(-t / (cool * 1.6)), 1 - cap);
      v.uCap.value.set(y, ring, rf * (0.35 + 0.4 * cap), cap * 0.8); v.uStem.value.set(1, 1, 0, 0); v.uSurge.value.set(1, 1, 1, 0);
      v.uCapHeat.value = 0.5 * Math.exp(-t / (cool * 5)); v.uBound.value.set(y, rf * 3.2, rf * 0.95, out * 0.85);
    } else {
      const H = (f.top - rf) * (1 - Math.exp(-t / Tr)), cap = step(tb * 3, Tr * 0.22, t), y = rf * 0.5 + H, ring = rf * 0.35 + H * 0.3, tube = rf * 0.62 + H * 0.2;
      const hot = sim.fireball ? 1.75 : 0.95, wetDim = sim.ocean ? 0.8 : 1;
      v.uBall.value.set(rf * 0.32 + H * 0.8, rf * grow * (1 + 0.25 * cap), hot * Math.exp(-t / (cool * 2.2)) * wetDim, 1 - cap);
      v.uCap.value.set(y, ring, tube, cap); v.uCapHeat.value = hot * 0.62 * Math.exp(-t / (cool * 9)) * wetDim;
      v.uStem.value.set(rf * 0.5 + H * 0.085, y, step(tb * 2, Tr * 0.18, t), 0.75 * hot * Math.exp(-t / (cool * 11)));
      const sr = Math.min(U.uShockR.value * 0.8, rf * (1.1 + 3.4 * (1 - Math.exp(-t / (Tr * 0.55))))), sg = step(tb, tb * 6, t);
      v.uSurge.value.set(sr, rf * 0.2 + sr * 0.085, rf * 0.28 + sr * 0.17, sg * 0.75 * (1 - step(0.3, 0.8, u)));
      const reach = Math.max(y + tube, sr * 1.25, rf * 1.3);
      v.uBound.value.set(base + reach * 0.42, reach * 1.05, rf * 0.75 + H * 0.24, out);
    }
    const glow = Math.exp(-t / (cool * 2.4)), warm = mix(1, 0.3, step(0, cool * 4, t));
    U.uFlashPos.value.set(0, base + (sim.airburst ? burst : v.uBall.value.x + rf * 0.4), 0, rf * (sim.airburst ? 1.6 : 1) * (0.5 + 0.5 * grow));
    U.uFlashCol.value.set(13, 7.4 * warm + 1.4, 4.2 * warm).multiplyScalar(glow * (sim.fireball ? 1 : 0.35));

    if (before) { U.uFlashCol.value.set(0, 0, 0); v.uBound.value.w = 0; }
    const last = f.rubble.userData.last;
    for (const m of [this.rubble, this.puffs, this.smoke]) m.material.uniforms.uT.value = t;
    this.rubble.visible = !before && f.rubble.attributes.aPos.count > 0 && t < last + 14; this.puffs.visible = !before && f.puffs.attributes.aPos.count > 0 && t < last + 90;
    this.smoke.visible = f.smoke.attributes.aPos.count > 0 && t > 2 && U.uFire.value > 0; this.smoke.material.uniforms.uAge.value = this.time * (this.reduced ? 0.004 : 0.012);

    const E = this.ejecta.material.uniforms;
    E.uT.value = t; E.uFloor.value = base; this.ejecta.visible = !sim.airburst && E.uRc.value > 0 && t < E.uTc.value * 14;
    E.uSpread.value = sim.ocean ? 0.4 : 1;

    const D = this.dome.material.uniforms, sr = U.uShockR.value, slant = Math.max(sr, sim.airburst ? Math.min(t * 0.34, burst) : 0);
    D.uRad.value = Math.max(slant, 1e-3); D.uY.value = base + (sim.airburst ? burst * (1 - step(0, burst * 6, sr)) : 0);
    D.uA.value = 0.55 * (1 - step(30, 90, slant)) * (1 - step(f.z.windows * 0.5, f.z.windows * 1.3 + 5, slant)); this.dome.visible = D.uA.value > 0.002;
  }

  /** Where the camera would like to be during playback, 0..1. */
  playView(u) {
    const f = this.fx, port = this.camera.aspect < 0.9 ? 1.5 : 1;
    if (f.sim.airburst) {
      const d1 = Math.max(f.burst * 3.1, f.frameR * 2.7) * port, k = ease(clamp((u - 0.3) / 0.7));
      return { dist: mix(f.burst * 2.3 + f.rf * 6, d1, k), el: mix(0.07, 0.6, k), az: 0.62 + 0.35 * u, y: mix(f.burst * 0.52, 0, k) };
    }
    // Hold the whole cloud in frame while it climbs, then rise to look down on the damage
    const t = f.endT / 600 * (Math.exp(Math.log(601) * u) - 1), H = (f.top - f.rf) * (1 - Math.exp(-t / f.Tr)), ext = f.rf * 1.1 + H * 1.2;
    const near = Math.max(f.rf * 6.5, ext * 2.5) * port, last = clamp(f.frameR * 2.75 * port, f.cr * 6, 14500), k = ease(clamp((u - 0.6) / 0.36)), base = this.U.uBase.value;
    return { dist: Math.exp(mix(Math.log(near), Math.log(last), k)), el: mix(0.16 + 0.16 * u, mix(0.76, 1.5, step(2500, 9000, last)), k), az: 0.62 + 0.5 * u, y: mix(ext * 0.42 + base, base, k) };
  }
  /** Down at the rim, looking in. */
  craterView() { const c = this.fx.cr; return { dist: c * (this.camera.aspect < 0.9 ? 6 : 4), el: 0.42, az: this.cam.az, y: this.U.uBase.value }; }

  /** The fall: ride beside the rock, then cut to a distant observer. Resolves at the moment of impact. */
  async fall(sim, angle) {
    const f = this.fx, a = angle * RAD, az = 2.35, U = this.U, km = sim.input.diameter / 1000;
    const dir = V(Math.cos(a) * Math.cos(az), Math.sin(a), Math.cos(a) * Math.sin(az)); // from ground up along the path
    const target = V(0, U.uBase.value + (sim.airburst ? f.burst : 0), 0), top = 95 / Math.max(Math.sin(a), 0.25);
    const token = this.flight = {}, chase = this.reduced ? 0 : 3300, hit = 900, u = this.rock.material.uniforms, tr = this.trail.material.uniforms;
    this.falling = true; this.goal = null; u.uHeadng.value.copy(dir).negate();
    const side = V(-dir.z, 0, dir.x).normalize(), upv = V().crossVectors(side, dir).normalize(); if (upv.y < 0) upv.negate();
    const cut = Math.max(14, km * 9), obs = this.playView(0);
    const t0 = performance.now();
    const alive = await new Promise(done => {
      const tick = now => {
        if (this.flight !== token) return done(false);
        const t = now - t0, watching = t >= chase; let s;
        if (!watching) s = mix(top, cut, (t / chase) ** 1.15); else s = mix(obs.dist * 1.15 + km, 0, clamp((t - chase) / hit));
        const pos = target.clone().addScaledVector(dir, s), heat = step(85, 45, pos.y);
        this.rock.position.copy(pos); this.rock.rotation.set(t * 0.0004, t * 0.0006, t * 0.0002);
        u.uHeat.value = heat; this.rock.visible = true; this.trail.visible = heat > 0;
        tr.uA.value.copy(pos); tr.uB.value.copy(pos).addScaledVector(dir, watching ? Math.max(obs.dist * 0.5, km * 16) : km * 26); tr.uW.value = km * 0.62; tr.uGlow.value = heat * (watching ? 1.6 : 0.55); tr.uMinPx.value = watching ? 3 : 0;
        if (!watching) {
          const k = t / chase, shake = heat * km * 0.012;
          this.override = {
            pos: pos.clone().addScaledVector(dir, km * mix(1.9, 2.7, k)).addScaledVector(side, km * mix(2.5, 1.5, k)).addScaledVector(upv, km * mix(0.7, 1.35, k)).add(V(Math.sin(t * 0.09), Math.sin(t * 0.113), Math.sin(t * 0.071)).multiplyScalar(shake)),
            look: pos.clone().addScaledVector(dir, -km * 1.4), near: km * 0.3,
          };
        } else { this.override = null; Object.assign(this.cam, obs); }
        t < chase + hit ? requestAnimationFrame(tick) : done(true);
      };
      requestAnimationFrame(tick);
    });
    this.falling = false; this.override = null; this.trail.visible = false; this.rock.visible = false; u.uHeat.value = 0;
    if (alive) { this.flash = this.reduced ? 0.25 : 0.95; this.shake = 1; }
    return alive;
  }

  /** Rock and trail on their last seconds of approach, `left` seconds before impact. */
  approach(left) {
    const f = this.fx, km = f.sim.input.diameter / 1000, a = f.sim.input.angle * RAD, az = 2.35, dir = V(Math.cos(a) * Math.cos(az), Math.sin(a), Math.cos(a) * Math.sin(az)), tr = this.trail.material.uniforms, u = this.rock.material.uniforms;
    const pos = V(0, this.U.uBase.value + (f.sim.airburst ? f.burst : 0), 0).addScaledVector(dir, left * f.sim.input.speed), heat = step(85, 45, pos.y);
    this.rock.position.copy(pos); this.rock.scale.setScalar(km / 2); this.rock.visible = true; this.trail.visible = heat > 0; u.uHeat.value = heat; u.uHeadng.value.copy(dir).negate();
    tr.uA.value.copy(pos); tr.uB.value.copy(pos).addScaledVector(dir, Math.max(12, km * 26)); tr.uW.value = km * 0.62; tr.uGlow.value = heat * 1.6; tr.uMinPx.value = 3;
  }

  // ---- Standing on the ground -------------------------------------------------------------

  /** Fetch what someone at local (x, z) km would see around them. */
  async scout(x, z) {
    const d = this.place, km = Math.hypot(x, z), o = { x, z, km, near: null, list: d.list ?? [], bridges: d.bridges ?? [] };
    const [sx, sz] = d.shift ?? [0, 0], home = d.home ?? d, { lat, lon } = home.loc, X = x + sx, Z = z + sz, known = (x, z, margin) => this.knows(home, x + sx, z + sz, margin), covered = d.levels.includes(0) && Math.hypot(x + sx, z + sz) < 10, geo = new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(frame(lat, lon)));      // loaded as seen from where the maps are centred, like everything else there
    const lv = km < 110 && d.levels.includes(1) ? 1 : d.levels.includes(2) ? 2 : -1;
    const [patch, city] = await Promise.all([
      covered ? null : this.live.patch({ lat, lon, geo, cx: X, cz: Z, half: 16, size: this.tier ? 2048 : 1024, metres: this.tier ? 15 : 30, water: true, coarse: lv < 0 ? null : { texture: d.c[lv], cx: 0, cz: 0, half: HALF[lv] } }).catch(e => { o.problem = e.message; return null; }),
      known(x, z, 2.4) ? null : this.live.city({ lat0: lat, lon0: lon, cx: X, cz: Z, reach: 2.6, cap: 26000 }).then(c => sx || sz ? { ...c, buildings: c.buildings.map(b => ({ ...b, x: b.x - sx, z: b.z - sz })), bridges: c.bridges.map(b => ({ ...b, line: b.line.map(p => [p[0] - sx, p[1] - sz]) })) } : c).catch(() => null)]);
    if (patch) o.near = { x, z, c: patch.color, h: heightTexture(await work('sea', { km: this.deepen(patch, lat, lon, X, Z, 16), n: patch.n, cell: 32 / patch.n, float: this.float, wet: patch.wet, list: city?.buildings.filter(b => b.h > 0.03).map(b => ({ x: b.x - x, z: b.z - z, w: b.w, d: b.d, h: b.h })) })), water: patch.water ?? this.blank };
    if (city) await this.pave(o, city.streets, x, z, 3.2);
    if (city) { o.list = o.list.concat(city.buildings.filter(b => !known(b.x, b.z))); o.bridges = o.bridges.concat(unknown(city.bridges.filter(b => !known(...b.line[0])), o.bridges)); }
    o.list = spared(o.list.map(b => sx || sz ? { ...b, x: b.x + sx, z: b.z + sz } : b), home.loc).map(b => sx || sz ? { ...b, x: b.x - sx, z: b.z - sz } : b);
    // Stand on a roof with a view if there is one, otherwise on open ground
    let best = null, top = 0; const style = styleOf(lat, lon), ux = -x / (km || 1), uz = -z / (km || 1), roofs = [], close = o.list.filter(b => Math.hypot(b.x - x, b.z - z) < 1.6);
    const hidden = b => { let up = 0; for (const c of close) { const ax = c.x - b.x, az = c.z - b.z, f = ax * ux + az * uz; if (f > 0.004 && f < 0.5 && Math.abs(ax * uz - az * ux) < Math.max(c.w, c.d) * 0.6 + f * 0.25) up = Math.max(up, (c.h - b.h) / f); } return up; };
    for (const b of o.list) { const q = Math.hypot(b.x - x, b.z - z); if (q > 1.1 || b.h < 0.012 || b.h > 0.12 || Math.min(b.w, b.d) < 0.01 || !roofOf(b, style)) continue; roofs.push([b.h * (1 - q * 0.6), b]); }
    roofs.sort((a, b) => b[0] - a[0]); for (const [sc, b] of roofs.slice(0, 60)) { const v = sc / (1 + 9 * hidden(b)); if (v > top) { top = v; best = b; } }
    if (best && km > 0.05) { const e = Math.min(best.w, best.d) * 0.46 * roofOf(best, style); o.x = best.x + ux * e; o.z = best.z + uz * e; o.roof = best.h; o.km = Math.hypot(o.x, o.z); }
    o.list.forEach(b => { b.see = b.w * b.d * b.h / (0.01 + (b.x - o.x) ** 2 + (b.z - o.z) ** 2); }); o.list = [...o.list].sort((a, b) => b.see - a.see).slice(0, 60000); await this.paveNear(o);
    return o;
  }
  enterStreet(o, sim) {
    this.leaveStreet(); const d = this.place; this.obs = o; this.bindPlace(d);
    // up1: where to look once the flash is over. Keeps the cloud in view, unless it is almost overhead
    o.ground = Math.max(0, this.heightAt(d, o.x, o.z)); o.eye = o.roof ? o.roof + 0.0021 : 0.0022; o.yaw = 0; o.pitch = o.up0 = sim.airburst ? clamp(Math.atan2(sim.burstHeight / 1000, o.km) - 0.2, 0.1, 1.15) : 0.1; const rise = sim.airburst ? Math.atan2(sim.burstHeight / 1000, o.km) : 0; o.up1 = rise < 0.95 ? clamp(rise - 0.42, 0.1, 0.28) : 0.1; o.fov = 58;
    this.plant(o);
    if (o.list.length) { o.gpu = this.cityGeometry(o.list, o.bridges, d, { x: o.x, z: o.z, reach: [0.12, 0.2, 0.3][this.tier] }); this.showCity(o.gpu); } else this.hasCity = false;
    this.gather(o); this.patchGoal = [...this.levels]; this.patch = [...this.levels];
    this.clearImpact(); this.prepare(sim); this.goal = null; this.shadowDirty = true;
  }
  /** Put someone's feet on the ground, facing the target. */
  plant(o) {
    const t = o.km / R; o.up = V(Math.sin(t) * o.x / (o.km || 1), Math.cos(t), Math.sin(t) * o.z / (o.km || 1)); o.at = onSphere(o.x, o.z, o.ground);
    o.fwd = V(0, 0, 0).sub(o.at); if (o.km < 0.01) o.fwd.set(0, 0, -1); o.fwd.addScaledVector(o.up, -o.fwd.dot(o.up)).normalize(); o.side = V().crossVectors(o.fwd, o.up);
  }
  /** Fine ground and trees around someone instead of around the target. */
  gather(o) {
    const U = this.U; U.uObsOn.value = 1; U.uObsP.value.set(o.x, o.z); U.uObsM.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), o.up))); U.uTreeC.value.set(o.x, o.z, 1.7);
  }
  /** The land exactly as the shaders shape it, `n` bearings by `m` distances. x is in crater radii, 0 under water. */
  survey(n, m, ...grid) {
    this.surveyor ??= this.mat(G.quadVert, G.surveyFrag, { depthTest: false, depthWrite: false, blending: T.NoBlending }, { uGrid: { value: new T.Vector4() } }); this.surveyor.uniforms.uGrid.value.set(...grid);
    const rt = new T.WebGLRenderTarget(n, m, { depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), px = new Uint8Array(n * m * 4);
    this.pass(this.surveyor, rt); this.renderer.readRenderTargetPixels(rt, 0, 0, n, m, px); this.renderer.setRenderTarget(null); rt.dispose();
    return (i, j) => { const k = (j * n + i) * 4; return { h: (px[k] * 65536 + px[k + 1] * 256 + px[k + 2]) / 16777215 * 16 - 1, x: px[k + 3] ? 0.8 + px[k + 3] / 255 * 0.4 : 0 }; };
  }
  /** Stand where the most of the crater can be seen. The rim wears down in a straight line with uLand.x, so two heights are enough for all ages. */
  enterRim() {
    this.leaveStreet(); const f = this.fx, U = this.U, cr = f.cr, N = 48, M = 128, r0 = cr * 0.55, dr = cr * 0.95 / (M - 1), eye = 0.0075 + 0.005 * Math.max(0, cr - 5), was = [U.uCr.value.w, U.uLand.value.x, U.uExag.value, U.uLake.value.x];
    U.uCr.value.w = U.uExag.value = 1; if (!U.uBreach.value.w) U.uLake.value.x = -1e3; U.uPatch.value.set(...this.levels);
    const ages = [0, 1].map(old => { U.uLand.value.x = old; return this.survey(N, M, 0, 2 * Math.PI / N, r0, dr); }); let a = 0, r = cr, best = -1e9;
    for (let i = 0; i < N; i++) for (let j = 40; j < M; j++) {
      const p = ages[0](i, j); if (!(p.x > 0.972 && p.x < 1.006)) continue;
      // How steeply one can look down before the ground gets in the way, at the worst of times, and how high it is
      let down = 9; for (const g of ages) { const top = g(i, j).h + eye; let up = -9; for (let k = Math.max(0, j - 40); k < j; k++) up = Math.max(up, (g(i, k).h - top) / ((j - k) * dr)); down = Math.min(down, -up); }
      const score = Math.min(down, 0.5) + 0.35 * (p.h - this.U.uBase.value) / (U.uCr.value.z + 0.01); if (score > best) { best = score; a = i / N * 2 * Math.PI; r = r0 + dr * j; }
    }
    const at = old => { U.uLand.value.x = old; return this.survey(1, 1, a, 0, r, 0)(0, 0).h; }, o = this.obs = { rim: true, x: r * Math.cos(a), z: r * Math.sin(a), km: r, young: at(0), old: at(1), yaw: 0, fov: 58, height: eye };   // the largest craters only show from higher up
    [U.uCr.value.w, U.uLand.value.x, U.uExag.value, U.uLake.value.x] = was;
    o.before = Math.max(0, this.heightAt(this.place, o.x, o.z)); o.ground = o.young; o.pitch = o.down = -clamp(Math.atan2(U.uCr.value.y, cr) * 0.75, 0.06, 0.32); this.plant(o); this.gather(o); this.aged = 'moved'; this.goal = null;
  }
  leaveStreet() {
    const o = this.obs; if (!o) return; const U = this.U; this.obs = null; U.uObsOn.value = 0; U.uGust.value = U.uSear.value = 0; this.rock.visible = this.trail.visible = false; this.rock.material.uniforms.uHeat.value = 0;
    if (this.place) { this.bindPlace(this.place); this.patchGoal = [...this.levels]; this.patch = [...this.levels]; this.setCity(this.place); }
    o.gpu?.forEach(g => g.dispose()); o.st?.t.dispose(); o.sd?.t.dispose(); if (o.near) for (const t of [o.near.c, o.near.h, o.near.water]) if (t !== this.blank) t.dispose();
  }
  /** What the person feels at `t` seconds: heat, shaking and wind. Pure function of time. */
  feel(t) {
    const o = this.obs, f = this.fx, A = f.sim.at, m = Math.max(o.km * 1000, 1), U = this.U, burn = A.burn(m), cool = Math.sqrt(f.rf) + 0.6;
    const p = A.pressure(m), ta = A.shockArrival(m), wind = windSpeed(p), M = A.magnitude(m), tq = A.quakeArrival(m), hold = 1.2 + Math.cbrt(f.Mt * 1000) * 0.05;
    const hit = t > ta ? Math.exp(-(t - ta) / hold) : 0, quake = t > tq && M > 3 ? clamp(10 ** ((M - 7) * 0.55), 0, 2.2) * Math.exp(-(t - tq) / (5 + M * 1.5)) * step(0, 0.8, t - tq) : 0;
    if (!o.turned) o.pitch = mix(o.up0, o.up1, step(3.5, 8, t));   // first the sky, then the horizon
    const quiet = this.reduced ? 0.25 : 1;
    this.veil = t >= 0 ? clamp(0.12 + burn * 0.9, 0, 0.97) * Math.exp(-t / (0.35 + cool * 0.35)) * quiet : 0;
    U.uSear.value = t >= 0 ? clamp(burn * 0.7, 0, 1.2) * Math.exp(-t / (cool * 2)) : 0;
    U.uGust.value = clamp(wind / 55, 0, 1.3) * hit * step(0, 0.25, t - ta) + (t > ta ? clamp(wind / 120, 0, 0.5) * Math.exp(-(t - ta) / 26) * step(0, 3, t - ta) : 0);
    this.jolt = this.reduced ? 0 : quake + clamp(p / 16000, 0, 2.4) * (t > ta ? Math.exp(-(t - ta) / 1.3) : 0);
    o.fell = o.roof && p > 34500 ? step(ta + 0.3, ta + 3, t) : 0;
    return { quake: clamp(quake), wind: clamp(wind / 60, 0, 1.4) * hit, heat: t >= 0 ? clamp(burn) * Math.exp(-t / (cool * 2)) : 0 };
  }

  // ---- Two impacts at once -----------------------------------------------------------------

  /** Everything needed to show this impact again later. */
  snapshot() { return { place: this.place, geo: this.geo.clone(), fx: this.fx }; }
  enterSplit(a, b) {
    this.leaveStreet(); const end = Math.max(a.fx.endT, b.fx.endT); this.split = [a, b];
    for (const s of this.split) { s.fx.ownEnd ??= s.fx.endT; s.fx.endT = end; s.shadow = this.newShadow(2048); s.dirty = true; if (!s.place.gpu && s.place.list?.length) this.setCity(s.place); }
    this.resize(); this.cam.az = 0.62; this.U.uPin.value.x = 0;
  }
  leaveSplit() {
    if (!this.split) return; const [a, b] = this.split; this.split = null;
    for (const s of [a, b]) { s.fx.endT = s.fx.ownEnd; s.shadow.depthTexture.dispose(); s.shadow.dispose(); delete s.shadow; }
    this.U.uShadow.value = this.shadowRT.depthTexture; this.stage(b); this.patchGoal = [...this.levels]; this.shadowDirty = true; this.resize();
  }
  stage(s) {
    const U = this.U; U.uCr.value.set(0, 0, 0, 0); U.uWave.value.set(0, 0, 1, 1); U.uCav.value.set(0, 0); U.uMelt.value = U.uEjecta.value = 0;   // nothing may leak across from the other side
    this.geo.copy(s.geo); this.bindPlace(s.place); this.patch = [...this.levels]; this.showCity(s.place.gpu); this.fx = s.fx; this.applyFx(s.fx); if (s.shadow) U.uShadow.value = s.shadow.depthTexture;
  }
  splitView(u) {
    const v = this.split.map(s => { this.fx = s.fx; this.U.uBase.value = Math.max(0, s.place.base); const q = this.playView(u); q.y -= this.U.uBase.value; return q; }), k = v[0].dist > v[1].dist ? 0 : 1;
    return { ...v[k], y: Math.max(v[0].y, v[1].y) };
  }

  // ---- Input ----------------------------------------------------------------------------

  pointer() {
    const el = this.renderer.domElement, ps = new Map(); let pinch = 0;
    el.addEventListener('pointerdown', e => { ps.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); pinch = 0; });
    el.addEventListener('pointermove', e => {
      const p = ps.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; ps.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.falling) return;
      if (this.space.on) { if (this.space.on === 'near') return; if (ps.size === 1) this.space.orbit(dx, dy); else { const [a, b] = [...ps.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.space.zoom(pinch / d); pinch = d; } return; }
      if (this.obs) { const o = this.obs, k = o.fov / innerHeight * RAD; o.turned = true; o.yaw -= dx * k; o.pitch = clamp(o.pitch + dy * k, -1.2, 1.4); return; }
      this.touched = true; this.goal = null;
      if (ps.size === 1) this.orbit(dx, dy);
      else { const [a, b] = [...ps.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom(pinch / d); pinch = d; }
    });
    const up = e => { ps.delete(e.pointerId); pinch = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); if (this.space.on) { if (this.space.on !== 'near') this.space.zoom(Math.exp(clamp(e.deltaY, -80, 80) * 0.0022)); return; } if (this.obs) { this.obs.fov = clamp(this.obs.fov * Math.exp(clamp(e.deltaY, -80, 80) * 0.0016), 14, 78); return; } if (!this.falling) { this.touched = true; this.goal = null; this.zoom(Math.exp(clamp(e.deltaY, -80, 80) * 0.0022)); } }, { passive: false });
  }
  get far() { return step(Math.log(1800), Math.log(13000), Math.log(this.cam.dist)) * (this.fx ? this.farK : 1); }
  orbit(dx, dy) {
    const k = mix(0.0052, 0.0034 * clamp(this.cam.dist / 14000, 0.12, 1), this.far);
    this.cam.az -= dx * k; this.cam.el = clamp(this.cam.el + dy * k, mix(0.03, -1.5, this.far), 1.52);
  }
  zoom(k) { this.cam.dist = clamp(this.cam.dist * k, this.showRock && !this.fx ? this.diameter * 1.4 : 0.25, 36000); this.cam.el = clamp(this.cam.el, mix(0.03, -1.5, this.far), 1.52); }

  /** Ground point under a screen point: distance, local x and z in km, latitude and longitude. Null for sky. */
  pick(x, y) {
    const c = this.camera, n = V(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(c).sub(c.position).normalize();
    const o = c.position, hb = this.U.uBase.value, b = o.dot(n) + R * n.y, cc = o.dot(o) + 2 * R * o.y - hb * (2 * R + hb), q = b * b - cc;
    if (q < 0) return null;
    const t = -b - Math.sqrt(q); if (t < 0) return null;
    const p = o.clone().addScaledVector(n, t), l = Math.hypot(p.x, p.z), km = R * Math.atan2(l, p.y + R), g = p.clone().add(V(0, R, 0)).normalize().applyQuaternion(this.geo);
    return { km, x: km * p.x / (l || 1), z: km * p.z / (l || 1), lat: Math.asin(clamp(g.z, -1, 1)) / RAD, lon: Math.atan2(g.y, g.x) / RAD };
  }
  /** Screen position of a ground point given by distance and bearing; null when hidden. */
  project(km, bearing, alt = this.U.uBase.value) {
    const t = km / R, p = V((R + alt) * Math.sin(t) * Math.cos(bearing), (R + alt) * Math.cos(t) - R, (R + alt) * Math.sin(t) * Math.sin(bearing));
    return this.toScreen(p);
  }
  toScreen(p) {
    const c = this.camera.position, d = p.clone().sub(c), up = p.clone().add(V(0, R, 0));
    if (up.dot(d) > 0) return null;
    const s = p.clone().project(this.camera); if (s.z > 1 || s.z < -1) return null;
    return [(s.x + 1) / 2 * innerWidth, (1 - s.y) / 2 * innerHeight];
  }
  markers() {
    const inv = this.geo.clone().invert();
    return LOCATIONS.map(l => this.toScreen(ecef(l.lat, l.lon).applyQuaternion(inv).multiplyScalar(R).sub(V(0, R, 0))));
  }

  // ---- Frame ----------------------------------------------------------------------------

  render(now, t = null, uu = 0) {
    const dt = Math.min(0.05, (now - (this.last ?? now)) / 1000); this.last = now; this.time += dt;
    this.adapt(now);
    const U = this.U, cam = this.cam;
    if (this.goal) {
      const k = 1 - Math.exp(-dt * (this.goal.rate ?? 3.2)), g = this.goal.view;
      cam.dist = Math.exp(mix(Math.log(cam.dist), Math.log(g.dist), k)); cam.az = mix(cam.az, g.az, k); cam.el = mix(cam.el, g.el, k); cam.y = mix(cam.y, g.y, k);
    } else if (!this.touched && !this.place && !this.flight && !this.reduced) cam.az += dt * 0.025;

    for (let i = 0; i < 3; i++) this.patch[i] += clamp(this.patchGoal[i] - this.patch[i], -dt * 3, dt * 2.2);
    if (this.patch[0] < 1 && this.patch[0] > 0) this.shadowDirty = true;
    this.grown = Math.min(1, (this.grown ?? 1) + dt * 1.2); if (this.grown < 1) this.shadowDirty = true;
    // Dusk falls when a place is chosen at night; the globe itself is always shown in daylight
    const dark = this.night && (this.place && this.heading) ? 1 : 0; this.nightK += clamp(dark - this.nightK, -dt * 1.4, dt * 1.4);
    const nk = ease(this.nightK); this.sun.lerpVectors(DAY, NIGHT, nk).normalize(); U.uNight.value = step(0.45, 1, nk);
    const I = this.insetNow, ik = 1 - Math.exp(-dt * 5); for (const k in I) I[k] = mix(I[k], this.override || this.split || this.space.on === 'near' ? 0 : this.inset[k], ik);
    if (this.shake > 0.01) this.shake *= Math.exp(-dt * 1.6);
    if (this.flash > 0.002) this.flash *= Math.exp(-dt * 2.6); else this.flash = 0;
    if (this.space.on) { this.space.render(dt); return; }
    if (!this.split) { this.compose(now, dt); this.draw(0); return; }
    this.split.forEach((s, i) => { this.stage(s); this.shadowDirty = s.dirty; this.setTime(t, uu); this.compose(now, dt); this.draw(i); s.dirty = this.shadowDirty; });
  }

  /** Aim the camera and set everything that depends on it. */
  compose(now, dt) {
    const U = this.U, c = this.camera, cam = this.cam, o = this.obs, q = TIERS[this.tier];
    U.uPatch.value.set(...this.patch); if (this.paving) { this.paving.k = Math.min(1, this.paving.k + (o || this.split ? 1 : dt * 1.2)); U.uStC.value.w = this.paving.k * ease(clamp(this.patch[0])); }
    U.uCityOn.value = ease(clamp(this.patch[0])) * ease(this.grown);
    const close = this.patch[0] > 0.02 && (o || cam.dist < 90);
    // Biggest buildings come first, so distant views can simply stop early
    const share = q.city * (o ? 1 : mix(1, 0.2, step(6, 40, cam.dist))) * (this.split ? 0.7 : 1);
    for (const m of [this.boxes, this.houses]) { m.visible = m.shade.visible = this.hasCity && close && m.geometry.userData.n > 0; if (m.visible) m.geometry.instanceCount = m.geometry.userData.cuts[Math.min(SHARES, Math.ceil(share * SHARES - 1e-6))]; }
    this.works.visible = this.works.shade.visible = this.hasCity && close && this.works.geometry.userData.n > 0;
    // Once the shock is on its way, the buildings that look largest from here leave detailed ruins
    const wrecks = this.boxes.visible && U.uShockR.value > 0 && U.uZone.value[2] > 0 && (o || cam.dist < 6) ? this.pickRuins(o && !o.rim ? 0 : this.fx?.cr ?? 0, WRECKS[this.tier] * (this.split ? 0.5 : 1)) : [0, 0], was = U.uRuins.value;
    if (was.x !== wrecks[0] || was.y !== wrecks[1]) { was.set(...wrecks); this.shadowDirty = true; } this.ruins.visible = this.ruins.shade.visible = wrecks[1] > wrecks[0];
    this.trees.visible = this.trees.shade.visible = this.patch[0] > 0.02 && (o || cam.dist < 26); if (this.trees.visible) this.trees.geometry.instanceCount = Math.round(TREES * q.trees * (o ? 1 : mix(1, 0.4, step(5, 26, cam.dist))));
    const detail = this.trees.visible && o ? NEAR[this.tier] : 0; this.trees.material.uniforms.uNear.value = detail;
    for (const m of this.nearTrees) { m.visible = detail > 0; if (detail) { m.material.uniforms.uNear.value = detail; const w = m.geometry.userData.order, last = w.findIndex(k => k >= this.trees.geometry.instanceCount); m.geometry.instanceCount = last < 0 ? w.length : last; } }

    if (close && !this.aged && !this.split) { const s = this.paving; if (s) s.left ??= leftAt(...toLatLon(this.place.loc.lat, this.place.loc.lon, s.x, s.z)); this.traffic.use(s ? s.roads ??= roadsFrom(s.streets, s.x, s.z) : null, this.hasCity ? this.works.geometry.userData.decks : null, s?.left); }
    this.cars.visible = !!this.traffic.n && !this.aged && close && !this.split && U.uStC.value.w > 0.5;
    if (this.cars.visible) { this.traffic.step(this.reduced ? 0 : dt, !(this.fx && this.simTime >= 0)); this.carPos.clearUpdateRanges(); this.carDeck.clearUpdateRanges(); this.carDeck.addUpdateRange(0, this.traffic.over * 4); if (this.traffic.fresh) this.traffic.fresh = false; else this.carPos.addUpdateRange(0, this.traffic.n * 4); this.carPos.needsUpdate = this.carDeck.needsUpdate = true; this.cars.geometry.instanceCount = this.traffic.all; this.cars.material.uniforms.uCarOn.value.y = this.fx && this.simTime >= 0 ? 0.7 : 1; }
    this.layRails(this.cars.visible ? this.works.geometry.userData.decks : null); this.hangWires(this.cars.visible && (o || cam.dist < 5) ? this.works.geometry.userData.decks : null); for (const m of this.trams) { const n = m.userData.list.n; m.visible = this.cars.visible && n > 0; m.geometry.instanceCount = n; if (m.visible) for (const k of ['iCar', 'iDeck', 'iSeed']) m.geometry.getAttribute(k).needsUpdate = true; }
    this.pickCars(this.cars.visible && o && !o.rim ? [0.12, 0.2, 0.25][this.tier] : 0);

    // Camera
    const far = this.far, pan = this.pan, pivot = V(pan?.x ?? 0, mix(cam.y + (this.split ? U.uBase.value : 0), -R, far) - (pan ? (pan.x ** 2 + pan.z ** 2) / (2 * R) : 0), pan?.z ?? 0), cosE = Math.cos(cam.el);
    let near; c.fov = o ? o.fov : 38; c.updateProjectionMatrix();
    if (o) {
      if (o.rim && !o.turned) o.pitch = Math.max(o.down, (0.115 - (1 - this.insetNow.bottom / this.vh) / 2) * o.fov * RAD);      // the far rim stays in sight above a panel, and below the heading
      const j = this.jolt || 0, w = (a, b) => Math.sin(now * a) * 0.6 + Math.sin(now * b + 1) * 0.4, yaw = o.yaw + w(0.041, 0.067) * j * 0.012, pitch = o.pitch + w(0.053, 0.079) * j * 0.014;
      c.position.copy(o.at).addScaledVector(o.up, mix(o.eye, o.roof ? o.roof * 0.27 + 0.004 : 0.0022, o.fell || 0)); c.up.copy(o.up).addScaledVector(o.side, w(0.033, 0.059) * j * 0.02 + (o.fell || 0) * 0.16).normalize();
      const dir = o.fwd.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(o.side, -Math.sin(yaw)).multiplyScalar(Math.cos(pitch)).addScaledVector(o.up, Math.sin(pitch));
      c.lookAt(c.position.clone().add(dir)); near = 0.0008;
    } else if (this.override) { c.position.copy(this.override.pos); c.up.set(0, 1, 0); c.lookAt(this.override.look); near = this.override.near; }
    else {
      c.position.set(Math.sin(cam.az) * cosE, Math.sin(cam.el), Math.cos(cam.az) * cosE).multiplyScalar(cam.dist + far * R).add(pivot);
      const alt = c.position.clone().add(V(0, R, 0)).length() - R, floor = U.uBase.value + 0.05;
      if (alt < floor) c.position.y += floor - alt;
      if (this.shake > 0.01 && !this.reduced) { const s = this.shake * cam.dist * 0.006; c.position.x += Math.sin(now * 0.061) * s; c.position.y += Math.abs(Math.sin(now * 0.083)) * s; }
      c.up.set(0, 1, 0); c.lookAt(pivot);
      near = Math.max(0.0008, Math.min(cam.dist, Math.max(alt, 0.05)) * 0.04);
    }
    const alt = c.position.clone().add(V(0, R, 0)).length() - R;
    c.near = near; c.far = alt > 4000 ? alt + 2.2 * R : Math.sqrt(Math.max(0, (R + alt) ** 2 - R * R)) * 1.25 + 900 + (o?.km ?? 0);
    if (alt > 4000) c.near = Math.max(near, alt * 0.05);
    const I = this.insetNow, S = this.split; c.setViewOffset(this.vw, this.vh, S ? 0 : (I.right - I.left) / 2, S ? (this.vw < 500 ? 46 : 70) : I.bottom / 2, this.vw, this.vh);
    c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const pixK = 2 * Math.tan(c.fov * RAD / 2) / this.H;

    // Rock hanging over the target
    const want = this.place && !this.fx && !this.hideRock && !this.falling ? 1 : 0;
    this.showRock = this.falling ? 0 : mix(this.showRock, want, 1 - Math.exp(-dt * 6)); if (this.fx) this.showRock = 0;
    if (o && this.fx) { if (this.simTime >= 0 || this.left == null) this.rock.visible = this.trail.visible = false; else this.approach(this.left); }
    else if (!this.falling) {
      this.rock.visible = this.showRock > 0.01 && this.place;
      this.rock.position.set(0, U.uBase.value + this.hoverHeight(this.diameter), 0);
      if (!this.reduced) { this.rock.rotation.y += dt * 0.12; }
      this.rock.rotation.x = 0.1 + 0.1 * Math.sin(this.rock.rotation.y * 0.7); this.rock.rotation.z = 0.08;
    }
    if (!o) this.rock.scale.setScalar(Math.max(1e-6, this.diameter / 2 * (this.falling ? 1 : ease(clamp(this.showRock)))));
    this.rock.updateMatrixWorld(); this.rock.material.uniforms.uRot.value.setFromMatrix4(new T.Matrix4().extractRotation(this.rock.matrixWorld));
    U.uAst.value.set(...this.rock.position.toArray(), this.rock.visible ? this.rock.scale.x : 0);

    const m = new T.Matrix4().makeRotationFromQuaternion(this.geo); U.uGeo.value.setFromMatrix4(m);
    const eff = o ? 1 : this.override ? alt : cam.dist; this.stars.material.uniforms.uDay.value = Math.max(step(35, 140, alt), U.uNight.value * 0.8);
    U.uTime.value = this.time % 3600; U.uCamDist.value = eff; U.uPix.value = eff * pixK;
    U.uExag.value = 1 + 5 * step(700, 6000, eff) + 0.6 * step(20, 200, eff);
    U.uCloud.value = step(700, 3500, alt); this.clouds.visible = U.uCloud.value > 0.01;
    U.uFocus.value = o ? 0.03 : this.fx?.cr ? clamp(this.fx.cr * 0.5, 0.05, 40) : clamp(eff * 0.05, 0.08, 60);
    for (const m of [this.cars, this.ejecta, this.rubble, this.puffs, this.smoke]) m.material.uniforms.uPx.value = 1 / pixK; this.trail.material.uniforms.uPixK.value = pixK;
    U.uShadowOn.value = this.nightK < 0.5 && (this.boxes.visible || this.trees.visible) ? 1 : 0;
  }

  pass(mat, target, clear = false) {
    this.quad.material = mat; this.renderer.setRenderTarget(target); if (clear) this.renderer.clear(); this.renderer.render(this.quadScene, this.quadCam);
  }

  draw(side) {
    const r = this.renderer, c = this.camera, U = this.U, o = this.obs, C = o ? o.at : V(0, U.uBase.value, 0);
    U.uShadowM.value.multiplyMatrices(this.shadowBase, new T.Matrix4().makeTranslation(-C.x, -C.y, -C.z));
    const map = this.split?.[side].shadow ?? this.shadowRT; U.uShadowK.value.set(o ? 0.7 : 0, 2 * CITY / map.width, 1 / map.width);
    // While the city falls its shadows change all the time. From far away a few updates a second look the same.
    const now = performance.now(), wait = o?.rim ? 150 : o || this.split || !this.fx ? 0 : clamp((this.cam.dist - 4) * 12, 0, 200);
    if (U.uShadowOn.value && this.shadowDirty && now - (this.shaded ?? 0) >= wait) {
      this.shaded = now;
      r.setRenderTarget(this.split?.[side].shadow ?? this.shadowRT); r.clear(); r.render(this.shadowScene, c); this.shadowDirty = false;
    }
    r.setRenderTarget(this.rtScene); r.setClearColor(0x000000, 1); r.clear(); r.render(this.scene, c);
    this.ray.uDepth.value = this.rtScene.depthTexture; this.ray.uInvProj.value.copy(c.projectionMatrixInverse); this.ray.uCamW.value.copy(c.matrixWorld); this.ray.uCam.value.copy(c.position);
    const vol = this.volume.uniforms.uBound.value.w > 0.004 && U.uVol.value;
    if (vol) this.pass(this.volume, this.rtVol);
    const A = this.atmo.uniforms; A.uScene.value = this.rtScene.texture; A.uVolume.value = this.rtVol.texture; A.uHasVol.value = vol ? 1 : 0;
    this.pass(this.atmo, this.rtLit);
    if (this.wires.visible) { const W = this.wires.material.uniforms; W.uDepth.value = this.rtScene.depthTexture; W.uVolume.value = this.rtVol.texture; W.uHasVol.value = vol ? 1 : 0; W.uAir.value = o ? 0 : 1; r.setRenderTarget(this.rtLit); r.render(this.wireScene, c); }
    this.post(this.rtLit, side);
  }
  /** Glow, exposure and grain, then on to the screen. */
  post(from, side) {
    const r = this.renderer, U = this.U, o = this.obs, D = this.down.uniforms, P = this.upm.uniforms; let src = from;
    this.mips.forEach((m, i) => { D.uT.value = src.texture; D.uPx.value.set(1 / src.width, 1 / src.height); D.uFirst.value = i ? 0 : 1; this.pass(this.down, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { const s = this.mips[i]; P.uT.value = s.texture; P.uPx.value.set(1 / s.width, 1 / s.height); P.uK.value = 0.9; this.pass(this.upm, this.mips[i - 1]); }
    const F = this.final.uniforms; F.uT.value = from.texture; F.uBloom.value = this.mips[0].texture; F.uFlash.value = Math.max(this.flash || 0, o ? this.veil : 0);
    r.setViewport(...this.rects[side]); this.pass(this.final, null); r.setViewport(0, 0, innerWidth, innerHeight);
  }

  /** Detailed ruins from the edge of the crater outwards, at most `n`. Returns the numbers of the first and of the one after the last. */
  pickRuins(cr, n) {
    const g = this.ruins.geometry, d = g.userData, P = d.all.iPos; let from = 0;
    if (cr) { let to = d.n; while (from < to) { const m = (from + to) >> 1; if (Math.hypot(P[m * 2], P[m * 2 + 1]) < cr * 1.1) from = m + 1; else to = m; } }
    if (from !== d.from) { d.from = from; for (const k of ['iPos', 'iSize', 'iMisc', 'iAng', 'iRuin']) { const a = g.getAttribute(k), s = a.itemSize; a.array.set(d.all[k].subarray(from * s, (from + Math.min(d.most, d.n - from)) * s)); a.needsUpdate = true; } }
    g.instanceCount = Math.min(d.n - from, d.most, Math.round(n)); return [from, from + g.instanceCount];
  }
  /** The rails of the trams, two to a track, but not on a bridge: its deck has its own. */
  layRails(decks) {
    const m = this.rails; m.visible = !!decks && m.userData.n > 0; if (!decks || m.userData.decks === decks) return; const pos = [], rail = [], ix = [];
    for (const { tram, rows: q } of decks) if (tram) for (const side of [-1, 1]) {
      let on = false; const put = (x, z, u, v) => { const n = pos.length / 3; for (const e of [-1, 1]) { pos.push(x, 0, z); rail.push(-v, u, side * 0.00075, e); } if (on) ix.push(n - 2, n - 1, n + 1, n - 2, n + 1, n); on = true; };
      for (let i = ROW; i < q.length; i += ROW) {
        if (q[i + 7] || q[i - ROW + 7]) { on = false; continue; } const x = q[i - ROW], z = q[i - ROW + 1], dx = q[i] - x, dz = q[i + 1] - z, l = Math.hypot(dx, dz) || 1, a = Math.max(0, i - 2 * ROW), b = Math.min(q.length - ROW, i + ROW), way = (s, e) => { const u = q[e] - q[s], v = q[e + 1] - q[s + 1], w = Math.hypot(u, v) || 1; return [u / w, v / w]; }, p = way(a, i), r = way(i - ROW, b);
        for (let k = on ? 1 : 0; k <= 4; k++) { const [u, v] = k === 0 ? p : k === 4 ? r : [dx / l, dz / l]; put(x + dx * k / 4, z + dz * k / 4, u, v); }
      }
    }
    m.geometry.dispose(); const g = m.geometry = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aRail', new T.BufferAttribute(new Float32Array(rail), 4)); g.setIndex(ix); m.userData.decks = decks; m.userData.n = ix.length; m.visible = ix.length > 0;
  }
  /** The wires over the tracks and their poles, which keep clear of the lanes. */
  hangWires(decks) {
    const m = this.wires, roads = this.traffic.roads; m.visible = !!decks && m.userData.n > 0; if (!decks || m.userData.decks === decks && m.userData.roads === roads) return;
    const w = wiresFrom(decks, roads ?? []), g = new T.BufferGeometry(); m.geometry.dispose(); m.geometry = g; Object.assign(m.userData, { decks, roads, n: w?.n ?? 0, poles: w?.poles }); m.visible = !!w; if (!w) return;
    for (const [k, n] of [['aA', 4], ['aB', 4], ['aQ', 4], ['aF', 3]]) g.setAttribute(k, new T.BufferAttribute(w[k], n)); g.setIndex(new T.BufferAttribute(w.index, 1));
  }
  /** Hand the cars within `reach` km of whoever stands here to the detailed meshes. */
  pickCars(reach) {
    this.U.uCarNear.value = reach; this.U.uCarMove.value = this.traffic.n; const [car, van, ground] = this.nearCars; for (const m of this.nearCars) { m.visible = reach > 0; m.geometry.instanceCount = 0; } if (!reach) return;
    const P = this.traffic.pos, D = this.traffic.deck, seeds = this.cars.geometry.getAttribute('iSeed').array, { x, z } = this.obs, put = (m, k) => { const g = m.geometry, n = g.instanceCount, a = g.getAttribute('iCar').array, d = g.getAttribute('iDeck').array; if (n * 4 >= a.length) return; for (let j = 0; j < 4; j++) { a[n * 4 + j] = P[k * 4 + j]; d[n * 4 + j] = D[k * 4 + j]; } g.getAttribute('iSeed').array[n] = seeds[k] + (k < this.traffic.n ? 0 : 2); g.instanceCount++; };
    for (let k = 0; k < this.traffic.all; k++) { const a = P[k * 4] - x, b = P[k * 4 + 1] - z; if (a * a + b * b < reach * reach) { put(seeds[k] < 0.86 ? car : van, k); put(ground, k); } }
    for (const m of this.nearCars) for (const n of ['iCar', 'iDeck', 'iSeed']) { const q = m.geometry.getAttribute(n); q.clearUpdateRanges(); q.addUpdateRange(0, m.geometry.instanceCount * q.itemSize); q.needsUpdate = true; }
  }

  /** Trade detail for frame rate: resolution first, then a whole tier. Judged on medians, so one hiccup changes nothing. */
  adapt(now) {
    const f = this.frames; if (this.resting) { f.length = 0; return; } f.push(now); if (f.length < 50) return;
    const gaps = f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b), ms = this.frameMs = gaps[gaps.length >> 1]; f.length = 0;
    if (this.lockScale || document.hidden) return;
    if (ms > 26) {
      if (this.scale > 0.72) this.scale = Math.max(0.7, this.scale * 0.85);
      else if (this.tier > 0) { this.tier--; this.scale = 1; }
      else if (this.scale > 0.5) this.scale = Math.max(0.5, this.scale * 0.85);
      else return;
      this.slowed = now; this.resize();
    } else if (ms < 17.6 && this.scale < 1 && now - (this.slowed ?? -1e9) > 12000) { this.scale = Math.min(1, this.scale * 1.12); this.slowed = now; this.resize(); }
  }
}

function shape(build) {
  const pos = [], nor = [], ix = [];
  build((pts, n) => { const b = pos.length / 3; for (const p of pts) { pos.push(...p); nor.push(...n); } for (let i = 2; i < pts.length; i++) ix.push(b, b + i - 1, b + i); });
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), ix };
}
const walls = (face, h) => {
  face([[-.5, 0, .5], [.5, 0, .5], [.5, h, .5], [-.5, h, .5]], [0, 0, 1]); face([[.5, 0, -.5], [-.5, 0, -.5], [-.5, h, -.5], [.5, h, -.5]], [0, 0, -1]);
  face([[.5, 0, .5], [.5, 0, -.5], [.5, h, -.5], [.5, h, .5]], [1, 0, 0]); face([[-.5, 0, -.5], [-.5, 0, .5], [-.5, h, .5], [-.5, h, -.5]], [-1, 0, 0]);
};
const BOX = shape(f => { walls(f, 1); f([[-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5]], [0, 1, 0]); });
const HOUSE = shape(f => {   // gabled roof along the x axis
  const h = 0.6; walls(f, h);
  f([[-.5, h, .5], [.5, h, .5], [.5, 1, 0], [-.5, 1, 0]], [0, 0.78, 0.62]); f([[.5, h, -.5], [-.5, h, -.5], [-.5, 1, 0], [.5, 1, 0]], [0, 0.78, -0.62]);
  f([[.5, h, .5], [.5, h, -.5], [.5, 1, 0]], [1, 0, 0]); f([[-.5, h, -.5], [-.5, h, .5], [-.5, 1, 0]], [-1, 0, 0]);
});
const WRECK = (({ position, normal, part, index }) => ({ pos: position, nor: normal, part, ix: index }))(ruinShape());
/** One tree, repeated: a trunk and a lumpy crown of two stacked cones. */
function treeGeometry(n) {
  const pos = [], part = [], ix = [], ring = (y, sides, p) => { const k = pos.length / 3; for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2 + y * 2; pos.push(Math.cos(a), y, Math.sin(a)); part.push(p); } return k; };
  const tube = (ys, sides, p) => { let last = null; for (const y of ys) { const k = ring(y, sides, p); if (last !== null) for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; ix.push(last + i, k + i, last + j, last + j, k + i, k + j); } last = k; } };
  tube([0, 0.3], 3, 1); tube([0.19, 0.36, 0.6, 0.84, 1], 6, 0);
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aPart', new T.BufferAttribute(new Float32Array(part), 1)); g.setIndex(ix);
  g.setAttribute('iT', new T.InstancedBufferAttribute(new Float32Array(n * 4).map(mulberry(17)), 4)); g.instanceCount = n; return g;
}
