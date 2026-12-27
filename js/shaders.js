// All GLSL lives here. World units are kilometres; the target sits at the origin with +Y up,
// +X east and +Z south, and the centre of the planet is at (0, -R, 0).

const CONST = /* glsl */`
#define PI 3.14159265359
#define R 6371.0
`;

/** Height field shared by the ground, the buildings and the shadow pass. */
export const SURFACE = CONST + /* glsl */`
uniform mat3 uGeo;
uniform sampler2D uHG, uH0, uH1, uH2, uN, uWater; uniform float uTide;
uniform vec3 uPatch;        // opacity of the 16, 160 and 1600 km patches
uniform float uExag, uBase;
uniform vec4 uCr;           // crater radius, depth, rim height, growth
uniform float uComplex;
uniform vec4 uWave;         // amplitude, front radius, wavelength, reference radius
uniform vec2 uCav;          // water cavity radius, depth
uniform vec2 uP0;           // centre of the 16 km patch, which can follow an observer
uniform vec2 uShift;        // where the target is, seen from the point the map data was loaded for
uniform vec4 uSeed;         // this impact's place in the noise, turn and depth of the crater's corners
uniform vec4 uForm;         // number of corners, oval, lopsidedness, secondary craters
uniform vec4 uBreach;       // the low point of the rim: direction, strength, 1 if the sea comes in
uniform vec4 uLand;         // the ages: erosion, green, scorch, ruins gone
uniform vec4 uLake;         // surface height, how far out it reaches in crater radii, wetness of the climate, snow
const vec2 DOWN = vec2(0.70275, -0.71144);   // where the rock was heading
float gFlood;               // set by surfaceHeight: 0..1 where the sea has come ashore
float gLake;                // and how deep the crater lake is here, km

vec2 equi(vec3 g){ return vec2(atan(g.y, g.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(g.z, -1.0, 1.0)) / PI); }
vec3 geoDir(vec2 p){
  float r = length(p), t = r / R;
  vec2 d = r > 1e-6 ? p / r : vec2(1.0, 0.0);
  return uGeo * vec3(sin(t) * d.x, cos(t), sin(t) * d.y);
}
float patchW(vec2 p, float h){ vec2 a = abs(p) / h; return 1.0 - smoothstep(0.78, 0.97, max(a.x, a.y)); }

/** Elevation and distance to the sea, km. */
vec2 baseSample(vec2 p){
  float w0 = patchW(p - uP0, 16.0) * uPatch.x, w1 = patchW(p + uShift, 160.0) * uPatch.y, w2 = patchW(p + uShift, 1600.0) * uPatch.z; vec2 h = vec2(0.0);
  if (w2 < 1.0) h = textureLod(uHG, equi(geoDir(p)), 0.0).rg;
  if (w2 > 0.0 && w1 < 1.0) h = mix(h, textureLod(uH2, 0.5 + (p + uShift) / 3200.0, 0.0).rg, w2);
  if (w1 > 0.0 && w0 < 1.0) h = mix(h, textureLod(uH1, 0.5 + (p + uShift) / 320.0, 0.0).rg, w1);
  if (w0 > 0.0) { vec2 q = textureLod(uH0, 0.5 + (p - uP0) / 32.0, 0.0).rg; h = vec2(mix(h.r, q.r, w0), min(h.g, q.g)); }
  return h;
}
float baseHeight(vec2 p){ return baseSample(p).r; }

/** Distance from ground zero in crater radii, with a ragged edge. */
float craterX(vec2 p){
  float rc = uCr.x * uCr.w;
  if (rc < 1e-5) return 1e6;
  float r = length(p); if (r > rc * 16.0) return r / rc;
  vec2 d = p / max(r, 1e-6); float along = dot(d, DOWN);
  float w = textureLod(uN, d * 0.21 + 0.37 + uSeed.xy, 0.0).r - 0.5 + 0.35 * (textureLod(uN, d * 0.83 + uSeed.yx, 0.0).g - 0.5);
  return r / (rc * (1.0 + 0.2 * w + uSeed.w * cos(uForm.x * (atan(d.y, d.x + 1e-9) - uSeed.z))) * (1.0 + uForm.y * (along * along - 0.4)));
}
/** The same for things that only care about being in or near the crater; most of a city is far away. */
float craterNear(vec2 p){ float rc = uCr.x * uCr.w; return rc < 1e-5 ? 1e6 : dot(p, p) > rc * rc * 16.0 ? 4.0 : craterX(p); }
vec4 hash4(vec2 p){ vec4 q = fract(p.xyxy * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }

float craterHeight(vec2 p, float h, float x){
  if (x > 9.0) return h;      // the blanket is centimetres thick out here
  float old = uLand.x, d = uCr.y * uCr.w * (1.0 + 0.5 * (1.0 - uCr.w)) * (1.0 - 0.45 * old), rim = uCr.z * uCr.w * (1.0 - 0.7 * old);
  vec2 dir = p / max(length(p), 1e-6), sd = uSeed.xy;
  float notch = x < 2.0 ? uBreach.z * smoothstep(0.88, 0.99, dot(dir, uBreach.xy)) : 0.0;
  rim *= mix(1.0, (0.62 + 0.76 * textureLod(uN, dir * 0.47 + sd, 0.0).g) * (1.0 - 0.85 * notch), smoothstep(0.55, 1.0, x));
  // Rain cuts gullies through the rim and into the walls
  float gully = old > 0.0 && x > 0.3 && x < 1.5 ? old * uCr.y * 0.17 * (textureLod(uN, dir * 0.95 + sd.yx + 0.05 * textureLod(uN, p / uCr.x * 0.8, 0.0).rb, 0.0).g * 0.75 + textureLod(uN, p / uCr.x * 1.3 + sd, 0.0).g * 0.25 - 0.6) * smoothstep(0.35, 0.8, x) * smoothstep(1.35, 0.95, x) : 0.0;
  if (x < 1.0) {
    float simple = -d * (1.0 - x * x);
    float wall = smoothstep(0.58, 1.0, x);
    float st = wall * 4.0 + 1.3 * (textureLod(uN, p / uCr.x * 0.23 + sd, 0.0).g - 0.5), fr = fract(st);   // slump terraces
    wall += (0.55 - 0.4 * old) * (smoothstep(0.25, 0.75, fr) - fr) / 4.0 * smoothstep(0.02, 0.2, wall) * smoothstep(0.99, 0.85, wall);
    vec2 pc = p / uCr.x - (sd - 0.5) * 0.16; float peak = (0.42 - 0.12 * old) * exp(-dot(pc, pc) / 0.018) + 0.22 * exp(-pow((x - 0.42) / 0.07, 2.0)) * smoothstep(20.0, 60.0, uCr.x);
    float cplx = -d * (1.0 - wall) + d * peak * (0.6 + 0.9 * textureLod(uN, p / uCr.x * 0.9 + sd, 0.0).g);
    float ground = mix(uBase, h, smoothstep(0.5, 1.0, x));
    float z = ground + rim + gully + mix(simple, cplx, uComplex);
    return uBreach.w > 0.0 ? mix(z, min(z, uLake.x - 0.004), smoothstep(0.1, 0.4, notch) * smoothstep(0.6, 0.85, x)) : z;
  }
  float lump = 0.6 + 0.8 * textureLod(uN, p / uCr.x * 0.35 + sd, 0.0).g;
  float z = h + rim * pow(x, -3.0) * mix(1.0, lump, smoothstep(1.0, 1.4, x)) + gully;
  if (uBreach.w > 0.0 && x < 2.0) z = mix(z, min(z, uLake.x - 0.004), smoothstep(0.1, 0.4, notch) * smoothstep(2.0, 1.5, x));
  if (x > 1.6 && x < 8.0) {      // boulders thrown out dig their own small craters, in clusters
    float s = uCr.x * 0.17; vec2 q = p / s + sd * 37.0; vec4 k = hash4(floor(q)); float a = 0.09 + 0.23 * k.z * k.z;
    if (k.w < uForm.w * smoothstep(0.35, 0.7, textureLod(uN, dir * 0.9 + sd.yx, 0.0).b) * smoothstep(8.0, 3.0, x) * smoothstep(1.6, 2.0, x)) {
      float y = length(fract(q) - 0.5 - (k.xy - 0.5) * (1.0 - 2.8 * a)) / a, e = max(0.0, 1.0 - (y - 1.0) / 0.4);
      z += s * a * 0.34 * uCr.w * (1.0 - 0.85 * old) * (y < 1.0 ? y * y * 1.25 - 1.0 : 0.25 * e * e);
    }
  }
  return z;
}

float seaSurface(float r){
  float z = 0.0;
  if (uCav.x > 0.0) {
    float x = r / uCav.x;
    z += x < 1.0 ? -uCav.y * (1.0 - x * x) : uCav.y * 0.22 * exp(-(x - 1.0) * 5.0);
  }
  if (uWave.x > 0.0) {
    float q = (r - uWave.y) / uWave.z, e = q + 1.6;
    z += uWave.x * min(1.0, uWave.w / max(r, 0.01)) * cos(q * 2.0 * PI) * exp(-e * e * 0.35) * step(q, 0.75);
  }
  return z;
}

/** Final elevation (km). water: 0..1 */
float surfaceHeight(vec2 p, out float water, out float x){
  vec2 hs = baseSample(p); float h = hs.r;
  x = craterX(p);
  float dug = craterHeight(p, h, x);
  float wet = smoothstep(0.0005, -0.003, h), near = patchW(p - uP0, 16.0) * uPatch.x;
  if (near > 0.0) wet = mix(wet, step(0.5, textureLod(uWater, 0.5 + (p - uP0) / 32.0, 0.0).r) * step(h, uTide), near);
  water = wet * (uCav.x > 0.0 || uWave.x > 0.0 ? 1.0 : smoothstep(1.0, 1.25, x));
  float rr = length(p), sea = seaSurface(rr);
  gFlood = 0.0;
  if (uWave.x > 0.0 && h > 0.0 && rr < uWave.y) {
    // Run-up: a wave of A metres reaches about (A / 10 m)^1.33 km inland, losing height on the way
    float a = uWave.x * min(1.0, uWave.w / max(rr, 0.01)), level = a * (1.0 - hs.g / pow(a * 100.0, 1.33)) * smoothstep(0.0, uWave.z * 0.6, uWave.y - rr);
    if (level > h && level > 0.0005) { gFlood = 1.0; water = 1.0; sea = level; }
  }
  gLake = 0.0;
  if (x < uLake.y && uCr.w > 0.0 && uLake.x > dug) { gLake = uLake.x - dug; water = 1.0; sea = uLake.x * uExag; }
  return mix(max(dug, x < 1.6 ? -1e3 : 0.0) * uExag, sea, water);
}
float surfaceHeight(vec2 p){ float a, b; return surfaceHeight(p, a, b); }

/** sin for the angles of a city: the built-in one is only good to about 1e-7, which is half a metre on the ground. */
float fineSin(float t){ return t < 0.1 ? t * (1.0 - t * t / 6.0 * (1.0 - t * t / 20.0)) : sin(t); }
vec3 onSphere(vec2 p, float h){
  float r = length(p), t = r / R, s = fineSin(t * 0.5), k = fineSin(t);
  vec2 d = r > 1e-6 ? p / r : vec2(1.0, 0.0);
  return vec3((R + h) * k * d.x, h * cos(t) - 2.0 * R * s * s, (R + h) * k * d.y);
}
`;

/** Damage state and light shared by the ground and the buildings. */
/** The shadow map is bent: fine near its middle, where someone stands, and coarse far out. uShadowK: how strongly, km per texel before bending, one texel. */
const BEND = /* glsl */`
uniform vec3 uShadowK; float bendK(vec2 q){ return uShadowK.x * length(q) + 1.0 - uShadowK.x; }
vec4 bent(vec4 q){ return vec4(q.xy / bendK(q.xy), q.zw); }
`;
const LIGHTING = BEND + /* glsl */`
uniform vec3 uSun;
uniform vec4 uAst;          // hovering asteroid: position, radius
uniform vec4 uFlashPos;     // fireball centre, radius
uniform vec3 uFlashCol;
uniform mat4 uShadowM;
uniform highp sampler2DShadow uShadow;
uniform float uShadowOn;
uniform float uShockR;      // where the shock front is now
uniform float uZone[5];
uniform float uIgnite, uFire, uTime, uDust, uNight;
const vec3 MOON = vec3(0.42, 0.78, -0.46);
vec3 moonLight(vec3 n){ return vec3(0.045, 0.062, 0.1) * uNight * (0.35 + max(dot(n, MOON), 0.0)); }

/** k: how many texels to step off the surface (along n) and towards the sun, so things don't shade themselves. */
float sunShadow(vec3 wp, vec3 n, float k){
  float s = 1.0;
  if (uAst.w > 0.0) {
    vec3 d = uAst.xyz - wp; float along = dot(d, uSun);
    if (along > 0.0) { float m = length(d - uSun * along); s *= mix(0.0, 1.0, smoothstep(uAst.w * 0.88 - along * 0.004, uAst.w * 1.02 + along * 0.006, m)); }
  }
  if (uShadowOn > 0.0) {
    vec4 c = uShadowM * vec4(wp, 1.0); float m = bendK(c.xy), size = uShadowK.y * m * m / (1.0 - uShadowK.x) * k; c = bent(uShadowM * vec4(wp + n * size, 1.0)); vec3 q = c.xyz * 0.5 + 0.5;
    if (all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(1.0)))) {
      float a = 0.0; q.z -= size * 0.7 / 40.0;
      for (int i = 0; i < 4; i++) a += texture(uShadow, q + vec3(float(i & 1) - 0.5, float(i >> 1) - 0.5, 0.0) * 1.2 * vec3(uShadowK.zz, 0.0));
      s *= a * 0.25;
    }
  }
  return s;
}
vec3 flashLight(vec3 wp, vec3 n){
  vec3 d = uFlashPos.xyz - wp; float l2 = dot(d, d), rr = uFlashPos.w * uFlashPos.w;
  return uFlashCol * (0.25 + 0.75 * max(dot(n, d / sqrt(l2 + 1e-9)), 0.0)) * rr / (l2 + rr * 0.6);
}
vec3 sunTint(float mu){ return mix(vec3(1.0, 0.42, 0.16), vec3(1.0, 0.95, 0.87), smoothstep(-0.02, 0.38, mu)) * smoothstep(-0.09, 0.09, mu); }
`;

export const earthVert = SURFACE + /* glsl */`
uniform float uFocus, uObsOn; uniform mat3 uObsM; uniform vec2 uObsP;
in vec2 aGrid;               // ring 0..1, bearing 0..1
out vec2 vP; out vec3 vW; out vec2 vCell;
uniform vec2 uCells;
void main(){
  float k = asinh(PI * R / uFocus);
  float r = min(uFocus * sinh(aGrid.x * k), PI * R * 0.99999), a = aGrid.y * 2.0 * PI;
  vP = r * vec2(cos(a), sin(a));
  if (uObsOn > 0.0) {       // gather the triangles around someone standing on the ground instead of around the target
    float t = r / R; vec3 g = uObsM * vec3(sin(t) * cos(a), cos(t), sin(t) * sin(a)); float l = length(g.xz);
    vP = mix(uObsP + vP, atan(l, g.y) * R * (l > 1e-9 ? g.xz / l : vec2(1.0, 0.0)), smoothstep(5.0, 40.0, r));
  }
  vW = onSphere(vP, surfaceHeight(vP));
  vCell = aGrid * uCells;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

export const earthFrag = /* glsl */`
precision highp float; precision highp sampler3D;
` + SURFACE + LIGHTING + /* glsl */`
uniform sampler2D uDayG, uNightT, uClouds, uC0, uC1, uC2;
uniform vec3 uPin; uniform float uTrees, uCloud, uCamDist, uMelt, uHover, uRings, uMesh, uEjecta, uPix, uObsOn; uniform vec2 uObsP;
uniform vec3 uZoneCol[5];
uniform vec2 uReentry;      // front radius, strength
uniform sampler2D uSd; uniform vec4 uSdC;   // the streets around someone on the ground, in detail: roadway, paving, paint; centre, half width, strength
uniform sampler2D uSt; uniform vec4 uStC;   // street map: roads, greenery, main roads; centre, half width, strength
in vec2 vP; in vec3 vW; in vec2 vCell;
out vec4 outColor;
/** Loose stones about s km apart: slope in xy, how much is stone in z, shade beside it in w. */
vec4 stones(vec2 p, float s, float many, float pix){
  float seen = smoothstep(0.22, 0.05, pix / s); if (seen <= 0.0) return vec4(0.0);
  vec2 q = p / s; vec4 k = hash4(floor(q)); if (k.w > many) return vec4(0.0);
  vec2 c = fract(q) - 0.5 - (k.xy - 0.5) * 0.44; float r = (0.07 + 0.2 * k.z * k.z) * (0.84 + 0.16 * cos(3.0 * atan(c.y, c.x + 1e-6) + k.x * 6.28)), y = length(c) / r;
  return y < 1.0 ? vec4(-c / r * 1.15, 0.6 + 0.4 * k.x, 0.0) * seen : vec4(0.0, 0.0, 0.0, seen * smoothstep(1.25, 0.7, length(c + normalize(uSun.xz) * r * 0.75) / r));
}

/** Texture gradients that survive the seam at 180 degrees. */
void equiGrad(vec2 a, out vec2 dx, out vec2 dy){
  vec2 b = vec2(fract(a.x + 0.5) - 0.5, a.y), ex = dFdx(b), ey = dFdy(b);
  dx = dFdx(a); dy = dFdy(a);
  if (abs(ex.x) + abs(ey.x) < abs(dx.x) + abs(dy.x)) { dx = ex; dy = ey; }
}

void main(){
  vec2 p = vP; float r = length(p), th = r / R;
  vec2 d = r > 1e-6 ? p / r : vec2(1.0, 0.0);
  vec3 up = vec3(sin(th) * d.x, cos(th), sin(th) * d.y);
  vec3 er = vec3(cos(th) * d.x, -sin(th), cos(th) * d.y), et = vec3(-d.y, 0.0, d.x);
  vec3 g = uGeo * up;
  vec2 uv = equi(g);

  float water, x; float h = surfaceHeight(p, water, x), flood = gFlood, lake = gLake;
  float eps = max(0.05, r * 0.028);
  if (x < 4.0) eps = min(eps, max(uCr.x * uCr.w * 0.012, uPix * 0.7));
  if (uWave.x > 0.0) eps = min(eps, uWave.z * 0.08);
  float ta = eps / max(R * sin(th), eps);
  vec2 pr = d * (r + eps), pt = vec2(d.x * cos(ta) - d.y * sin(ta), d.x * sin(ta) + d.y * cos(ta)) * r;
  float hr = (surfaceHeight(pr) - h) / eps, ht = (surfaceHeight(pt) - h) / eps;
  if (lake > 0.0) hr = ht = 0.0; else if (water > 0.5) { hr *= 2.5; ht *= 2.5; }

  // Imagery, coarsest first
  vec2 pn = p - uP0; float w0 = patchW(pn, 16.0) * uPatch.x, w1 = patchW(p + uShift, 160.0) * uPatch.y, w2 = patchW(p + uShift, 1600.0) * uPatch.z;
  vec2 gx = dFdx(p), gy = dFdy(p), ga, gb; equiGrad(uv, ga, gb);
  vec3 alb = vec3(0.0); float inlandWater = 0.0;
  if (w2 < 1.0) alb = textureGrad(uDayG, uv, ga, gb).rgb;
  if (w2 > 0.0 && w1 < 1.0) alb = mix(alb, textureGrad(uC2, 0.5 + (p + uShift) / 3200.0, gx / 3200.0, gy / 3200.0).rgb, w2);
  if (w1 > 0.0 && w0 < 1.0) alb = mix(alb, textureGrad(uC1, 0.5 + (p + uShift) / 320.0, gx / 320.0, gy / 320.0).rgb, w1);
  if (w0 > 0.0) {
    alb = mix(alb, textureGrad(uC0, 0.5 + pn / 32.0, gx / 32.0, gy / 32.0).rgb, w0);
    inlandWater = textureLod(uWater, 0.5 + pn / 32.0, 0.0).r * w0 * smoothstep(1.0, 1.3, x);
  }
  float lum = dot(alb, vec3(0.3, 0.6, 0.1));
  alb = mix(vec3(lum), alb, 0.92) * 1.9 / (1.0 + 1.5 * lum) + 0.006;      // lift dark forest, hold back desert and ice
  // Break up magnified pixels close to the ground
  float grain = 0.5;
  if (uCamDist < 40.0) grain = texture(uN, p * 3.1).g * 0.6 + texture(uN, p * 17.0).b * 0.4;
  alb *= mix(1.0, 0.7 + 0.6 * grain, smoothstep(40.0, 4.0, uCamDist) * (1.0 - max(water, inlandWater)));
  float urban = smoothstep(0.03, 0.16, lum) * (1.0 - smoothstep(0.02, 0.12, abs(alb.g - alb.r) / (lum + 0.02) - 0.1));

  float depth = lake > 0.0 ? lake : water > 0.0 ? max(0.0, -baseHeight(p)) : 0.0;
  vec3 sea = mix(vec3(0.014, 0.048, 0.068), vec3(0.0035, 0.014, 0.034), 1.0 - exp(-depth * 3.0));
  sea = mix(vec3(0.026, 0.07, 0.076), sea, 1.0 - exp(-depth * 60.0));
  if (lake > 0.0 && uBreach.w < 0.5) sea = mix(sea, mix(vec3(0.05, 0.125, 0.11), vec3(0.012, 0.055, 0.066), 1.0 - exp(-depth * 25.0)), 0.75);   // rock flour turns young lakes turquoise
  alb = mix(alb, mix(sea, alb, lake > 0.0 ? 0.0 : 0.12), water * (1.0 - flood));
  if (flood > 0.0) alb = mix(vec3(0.13, 0.105, 0.075), alb, 0.18) * (0.8 + 0.4 * grain);
  float wet = max(water, inlandWater), land = 1.0 - wet;

  // Streets and parks from the map
  vec3 st = vec3(0.0); float stK = 0.0, stN = 0.0, road = 0.0;
  if (uStC.w > 0.0 && uCamDist < 90.0) {
    vec2 q = (p - uStC.xy) / (2.0 * uStC.z); float e = max(abs(q.x), abs(q.y));
    if (e < 0.5) { st = textureGrad(uSt, 0.5 + q, gx / (2.0 * uStC.z), gy / (2.0 * uStC.z)).rgb; stN = uStC.w * smoothstep(0.5, 0.42, e) * smoothstep(90.0, 45.0, uCamDist); stK = stN * land; }
    float near = stK * smoothstep(5.0, 1.2, uCamDist);
    if (near > 0.0) {       // up close the satellite picture is only a blur of roof colours: keep its light, lay yards, gravel and lawns instead
      float l = dot(alb, vec3(0.3, 0.6, 0.1)), lush = smoothstep(-0.01, 0.12, (alb.g - max(alb.r, alb.b)) / (l + 0.02)), yard = texture(uN, p * 8.7 + 0.31).g * 0.6 + texture(uN, p * 27.0).b * 0.4, fleck = 0.75 + 0.5 * texture(uN, p * 190.0).b;
      vec3 stone = mix(vec3(0.17, 0.158, 0.14), vec3(0.235, 0.215, 0.185), smoothstep(0.35, 0.65, yard)), lawn = mix(vec3(0.052, 0.078, 0.026), vec3(0.09, 0.1, 0.045), yard);
      alb = mix(alb, mix(stone, lawn, max(lush, smoothstep(0.5, 0.72, yard) * 0.75)) * fleck * mix(0.8, 1.25, smoothstep(0.05, 0.35, l)), near * 0.86);
    }
    road = smoothstep(0.42, 0.78, st.r) * stK; float pave = smoothstep(0.06, 0.34, st.r) * stK;
    vec3 sd = vec3(0.0); float dk = 0.0, crisp = 0.0;
    if (uSdC.w > 0.0) { vec2 u = (p - uSdC.xy) / (2.0 * uSdC.z); float e2 = max(abs(u.x), abs(u.y)); if (e2 < 0.5) { sd = textureGrad(uSd, 0.5 + u, gx / (2.0 * uSdC.z), gy / (2.0 * uSdC.z)).rgb; dk = smoothstep(0.5, 0.42, e2) * land; crisp = dk * smoothstep(0.0012, 0.0003, max(length(gx), length(gy))); } }
    road = mix(road, smoothstep(0.25, 0.75, sd.r), dk); pave = mix(pave, smoothstep(0.25, 0.75, max(sd.g, sd.r)), dk);
    alb = mix(alb, vec3(0.042, 0.068, 0.022) * (0.55 + 0.9 * grain), smoothstep(0.1, 0.9, st.g) * stK * 0.55);
    alb = mix(alb, vec3(0.2, 0.19, 0.175) * (0.8 + 0.4 * grain), pave * 0.6);
    alb = mix(alb, mix(vec3(0.062, 0.063, 0.067), vec3(0.085, 0.085, 0.088), st.b) * (0.75 + 0.5 * grain), road * mix(0.88, 0.97, dk));
    if (dk > 0.0) {      // paving slabs, kerbs, patched asphalt and worn paint
      float fine_ = texture(uN, p * 210.0).b, worn = texture(uN, p * 37.0).g; vec2 slab = abs(fract(p * 1000.0 / 0.6) - 0.5), sw = (vec2(length(gx), length(gy))) * 1000.0 / 0.6; float joint = smoothstep(0.46, 0.49, max(slab.x, slab.y)) * smoothstep(0.35, 0.1, max(sw.x, sw.y));
      float walk = smoothstep(0.25, 0.75, sd.g) * (1.0 - road); alb = mix(alb, mix(vec3(0.19, 0.182, 0.17), vec3(0.25, 0.24, 0.22), worn) * (0.8 + 0.4 * fine_) * (1.0 - 0.35 * joint), walk * dk * 0.9);
      alb *= 1.0 + road * crisp * (0.5 * (fine_ - 0.5) - 0.16 * smoothstep(0.58, 0.66, texture(uN, p * 11.0 + 0.7).g));
      float kerb = max(0.0, 1.0 - abs(sd.r - 0.5) * 4.0) * smoothstep(0.4, 0.8, sd.g); alb = mix(alb, vec3(0.3, 0.29, 0.27), kerb * crisp * 0.8);
      alb = mix(alb, vec3(0.5, 0.49, 0.46), smoothstep(0.25, 0.6, sd.b) * dk * (0.55 + 0.4 * smoothstep(0.3, 0.55, worn)));
    }
  }

  vec3 alb0 = alb; float grow = 0.0, hurt = 0.0;
  // What the impact has done here so far
  float zs = 1.0 / max(max(uZone[2], uTrees), 0.5);
  float nz = 0.5, tex = 0.5, flat_ = 0.0, ruin = 0.0, burn = 0.0, passed = 0.0;
  if (uShockR > 0.0 || uFire > 0.0) {
  float fire = max(uFire, uLand.z);
  nz = texture(uN, p * zs * 0.8).r * 0.7 + texture(uN, p * zs * 3.7).g * 0.3;
  float rag = 0.72 + 0.56 * nz;
  passed = smoothstep(uShockR * 1.005, uShockR * 0.95, r) * step(0.001, uShockR);
  flat_ = passed * (1.0 - smoothstep(0.7, 1.15, r * rag / max(uZone[1], 1e-4)));
  ruin = passed * (1.0 - smoothstep(0.5, 1.15, r * rag / max(uZone[2], 1e-4)));
  burn = uIgnite > 0.0 ? fire * (1.0 - smoothstep(0.55, 1.1, r * rag / uIgnite)) : 0.0;
  tex = texture(uN, p * zs * 14.0).b;
  lum = dot(alb, vec3(0.3, 0.6, 0.1));
  float green = smoothstep(0.0, 0.25, (alb.g - alb.r) / (lum + 0.01));
  alb = mix(alb, vec3(0.115, 0.1, 0.088) * (0.5 + tex) + lum * 0.18, land * clamp(flat_ * 0.82 + ruin * 0.32, 0.0, 0.9));
  float charred = land * burn * smoothstep(0.25, 0.7, tex * 0.6 + nz * 0.5 + 0.12);
  alb = mix(alb, vec3(0.022, 0.02, 0.019), max(charred * 0.6, land * burn * 0.45));
  // Forest blown flat, trunks pointing away from the blast
  float fallen = passed * land * (1.0 - smoothstep(0.75, 1.1, r * rag / max(uTrees, 1e-4)));
  float ang = atan(d.y, d.x), comb = texture(uN, vec2(ang * 2.546, r / max(uTrees, 0.1) * 0.5)).b * 0.6 + texture(uN, vec2(ang * 7.639, r / max(uTrees, 0.1) * 1.3)).b * 0.4;
  alb = mix(alb, vec3(0.17, 0.14, 0.095) * (0.3 + 1.3 * comb), fallen * (0.15 + 0.6 * green) * smoothstep(900.0, 200.0, uTrees) * (1.0 - max(flat_, burn)));
  }

  // Green comes back in patches, from the outside in
  if (uLand.y > 0.0) {
    float patchy = texture(uN, p * zs * 2.3 + uSeed.xy).g * 0.65 + texture(uN, p * zs * 17.0).b * 0.35;
    grow = smoothstep(0.0, 0.3, uLand.y * 1.55 - patchy * 0.9 - 0.3 * (1.0 - smoothstep(0.3, 5.0, x)));
  }
  // Crater and ejecta blanket
  float cw = 0.0, buried = 0.0;
  if (uCr.w > 0.0 && x < 14.0 && uCr.x > 0.0) {
    vec2 q = p / uCr.x;
    float a = atan(d.y, d.x);
    float along = dot(d, DOWN), ray = texture(uN, vec2(a * 1.27324, uSeed.x + 0.02 * x)).g * 0.6 + texture(uN, vec2(a * 3.5014, uSeed.y + 0.03 * x)).b * 0.55;
    ray *= mix(1.0, 0.75 + 0.55 * along, uForm.z);
    float blanket = uEjecta * smoothstep(0.92, 1.05, x) * (1.0 - smoothstep(1.7, 2.6 + 9.0 * pow(max(ray, 0.0), 3.0) * 2.4, x));
    blanket *= 1.0 - smoothstep(1.02, 1.5, x) * uForm.z * max(smoothstep(-0.55, -0.92, along), 1.6 * max(0.0, uForm.z - 0.7) * smoothstep(0.8, 0.96, along));   // shallow impacts leave a gap behind them, very shallow ones a butterfly
    float rock = texture(uN, q * 1.7).g * 0.5 + texture(uN, q * 6.3).b * 0.5;
    vec3 rockC = mix(vec3(0.1, 0.08, 0.066), vec3(0.3, 0.25, 0.2), rock);
    buried = blanket;
    alb = mix(alb, rockC * 0.95, blanket * 0.92 * (1.0 - water));
    cw = (1.0 - smoothstep(0.96, 1.03, x)) * (1.0 - water);
    vec3 strata = mix(rockC, rockC * vec3(1.25, 0.98, 0.78), 0.5 + 0.5 * sin(h / max(uCr.y, 1e-4) * 38.0 + rock * 5.0));
    alb = mix(alb, mix(rockC * 0.62, strata * 0.85, smoothstep(0.5, 0.85, x)), cw);
    if (uLand.x > 0.0 && uLake.z < 0.35) alb = mix(alb, vec3(0.33, 0.285, 0.22) * (0.75 + 0.5 * rock), 0.8 * cw * smoothstep(0.02, 0.2, uLand.x + uLand.w * 0.2) * smoothstep(0.62, 0.35, x + 0.25 * rock) * (1.0 - uLake.z * 2.8));   // dust and salt on a dry floor
    // Ground torn open in rings and spokes around the rim, until it fills in
    if (x > 1.0 && x < 2.4 && uLand.x < 0.5 && uPix < uCr.x * 0.02) {
      float wob = texture(uN, q * 0.6 + uSeed.xy).g, ring = abs(fract(x * 5.0 + wob * 2.4) - 0.5), spoke = abs(fract(a * 3.8197 + wob * 1.6) - 0.5), w = 0.012 + fwidth(x) * 2.5;
      float crack = max(smoothstep(w + 0.02, w * 0.4, ring) * smoothstep(0.42, 0.56, texture(uN, q * 0.9 + uSeed.yx).g), smoothstep(w + 0.03, w * 0.5, spoke) * smoothstep(0.5, 0.62, texture(uN, q * 1.3).b));
      alb *= 1.0 - 0.62 * crack * uEjecta * smoothstep(1.0, 1.06, x) * smoothstep(2.4, 1.3, x) * (1.0 - 2.0 * uLand.x) * (1.0 - water) * (1.0 - grow);
    }
    grow *= 1.0 - 0.75 * cw * smoothstep(0.55, 0.85, x) * (1.0 - 0.6 * uLand.x); hurt = max(blanket, cw);
    float rough = (cw + blanket) * 0.5 * (1.0 - 0.7 * grow);
    float b = uCr.x * 0.02;
    hr += rough * (texture(uN, q * 2.9 + d * 0.012).g - texture(uN, q * 2.9).g) * 7.0;
    ht += rough * (texture(uN, q * 2.9 + vec2(-d.y, d.x) * 0.012).g - texture(uN, q * 2.9).g) * 7.0;
  }

  if (grow > 0.0) {
    float ls = 1.0 / max(uCr.x, 1.0), wood = smoothstep(0.42, 0.6, texture(uN, p * ls * 0.55 + uSeed.yx).g * 0.6 + texture(uN, p * ls * 3.1).g * 0.4), leaf = texture(uN, p * ls * 13.0).b * 0.5 + texture(uN, p * ls * 41.0).b * 0.5;
    vec3 moist = mix(mix(vec3(0.125, 0.135, 0.05), vec3(0.09, 0.115, 0.04), leaf), vec3(0.022, 0.044, 0.016) * (0.55 + 0.9 * leaf), wood);   // meadows between the woods
    vec3 arid = mix(vec3(0.3, 0.235, 0.15), vec3(0.15, 0.145, 0.08), wood * smoothstep(0.45, 0.65, leaf)), wild = mix(arid, moist, uLake.z) * (0.6 + 0.8 * grain);
    alb = mix(alb, mix(alb0, wild, clamp(flat_ + ruin + hurt, 0.0, 1.0)), grow * (1.0 - water));
  }
  if (uLake.w > 0.0) alb = mix(alb, vec3(0.78, 0.82, 0.87), uLake.w * hurt * smoothstep(0.75, 0.35, x * 0.35 + 0.3 * grain));

  // Seen from the rim: grit, stones and tufts of grass around your feet. In a fallen city: what lies strewn over the streets
  vec2 knob = vec2(0.0); float strewn = max(hurt, uSdC.w * clamp(flat_ + 0.45 * ruin, 0.0, 1.0));
  if (uObsOn > 0.0 && strewn > 0.02 && water < 0.5) {
    float pix = max(length(gx), length(gy)), close = smoothstep(hurt > 0.02 ? 1.4 : 0.35, hurt > 0.02 ? 0.1 : 0.03, length(cameraPosition - vW)) * strewn, bare = 1.0 - 0.75 * grow;
    float grit = texture(uN, p * 23.0).g * 0.45 + texture(uN, p * 131.0).b * 0.35 + texture(uN, p * 690.0).g * 0.2;
    bool town = hurt <= 0.02; vec4 st = town ? stones(p, 0.0004, 0.8, pix) + stones(p + 7.3, 0.0009, 0.6, pix) + stones(p + 3.1, 0.0019, 0.3, pix) : stones(p, 0.0016, 0.75 * bare, pix) + stones(p + 7.3, 0.0061, 0.6 * bare, pix) + stones(p + 3.1, 0.014, 0.3 * bare, pix);
    vec3 tuft = mix(vec3(0.13, 0.13, 0.055), vec3(0.05, 0.085, 0.025), smoothstep(0.4, 0.6, grit)) * mix(vec3(1.5, 1.15, 0.8), vec3(1.0), uLake.z);
    alb = mix(alb, mix(alb, tuft, 0.7 * grow) * (0.35 + 1.3 * grit), close);
    alb = mix(alb, (town ? mix(vec3(0.15, 0.085, 0.06), vec3(0.12, 0.112, 0.1), step(0.8, st.z)) : vec3(0.2, 0.18, 0.16)) * (0.5 + 0.9 * grit) * (0.7 + 0.5 * st.z), clamp(st.z, 0.0, 1.0) * close * 0.85) * (1.0 - 0.6 * min(st.w, 1.0) * close); knob = st.xy * close;
  }

  // Ripples
  if (uCamDist < 9000.0) {
    float s = clamp(uCamDist * 0.05, 0.12, 60.0), f = smoothstep(9000.0, 1500.0, uCamDist);
    vec2 rip = texture(uN, p / s + uTime * 0.008).rg + texture(uN, p / s * 2.3 - uTime * 0.011).gb - 1.0;
    hr = mix(hr, hr * water + rip.x * 0.09 * f, wet); ht = mix(ht, ht * water + rip.y * 0.09 * f, wet);
  }

  vec3 n = normalize(up - er * hr - et * ht - vec3(knob.x, 0.0, knob.y));
  vec3 v = normalize(cameraPosition - vW);
  float mu = dot(up, uSun), ndl = max(dot(n, uSun), 0.0);
  float sh = uCamDist < 400.0 ? sunShadow(vW, up, 0.1) : (uAst.w > 0.0 ? sunShadow(vW, up, 0.1) : 1.0);
  if (uCloud > 0.0) {
    float cs = texture(uClouds, equi(uGeo * normalize(up + uSun * 0.0035)), 1.0).r;
    sh *= 1.0 - uCloud * 0.6 * smoothstep(0.15, 0.8, cs) * (1.0 - passed);
  }
  vec3 sun = sunTint(mu) * 3.1 * sh * (1.0 - 0.75 * uDust);
  vec3 sky = vec3(0.24, 0.36, 0.56) * smoothstep(-0.14, 0.35, mu) * (0.75 + 0.25 * dot(n, up)) * (1.0 - 0.6 * uDust);
  vec3 col = alb * (sun * ndl + sky + moonLight(n) + flashLight(vW, n));

  wet *= 1.0 - 0.8 * flood;
  if (wet > 0.01) {
    vec3 hv = normalize(v + uSun);
    float rough = mix(0.16, 0.3, smoothstep(300.0, 8000.0, uCamDist)), a2 = rough * rough * rough * rough;
    float nh = max(dot(n, hv), 0.0), dd = nh * nh * (a2 - 1.0) + 1.0;
    float fr = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    float spec = min(a2 / (PI * dd * dd), 40.0) * (0.02 + 0.98 * pow(1.0 - max(dot(hv, v), 0.0), 5.0)) * ndl;
    col += wet * (sun * spec * 0.55 + fr * mix(0.28, 0.6, water) * sky * vec3(0.8, 0.95, 1.15) * smoothstep(20000.0, 2000.0, uCamDist));
    float crest = uWave.x > 0.0 ? smoothstep(0.25, 1.0, (h / uWave.x) * max(1.0, r / uWave.w)) : 0.0;
    col = mix(col, vec3(0.75, 0.82, 0.85) * (sun * ndl + sky), water * (1.0 - flood) * crest * 0.55 * (0.4 + grain));
    if (uCav.x > 0.0) col = mix(col, vec3(0.6, 0.7, 0.74) * (sun * ndl + sky), water * (1.0 - smoothstep(0.9, 1.7, r / uCav.x)) * (0.3 + 0.5 * tex));
  }

  // Things that glow
  float night = smoothstep(0.04, -0.14, mu);
  if (night > 0.0) {
    vec3 glow = pow(textureGrad(uNightT, uv, ga, gb).rgb, vec3(1.5)) * vec3(1.7, 1.25, 0.75);
    // Close up, break the blurred glow into streets
    float zoom = smoothstep(900.0, 60.0, uCamDist) * max(w0, w1);
    float street = pow(texture(uN, p * 5.3).b * texture(uN, p * 1.9 + 0.3).g * 3.0, 3.0) * urban;
    vec3 near = (glow * 0.35 + vec3(0.1, 0.066, 0.03)) * street * 1.7;
    if (stN > 0.0) {       // the real street grid, a pool of light under each lamp
      vec2 lc = fract(p / 0.034) - 0.5; float pool = exp(-dot(lc, lc) * 14.0), fine = smoothstep(0.5, 0.15, length(gx) / 0.034);
      vec3 lamp = mix(vec3(1.0, 0.6, 0.26), vec3(1.0, 0.86, 0.66), st.b);
      near = mix(near, min(glow, vec3(0.6)) * 0.02 + lamp * smoothstep(0.05, 0.6, st.r) * (0.16 + 0.2 * st.b) * mix(0.62, 0.25 + 1.3 * pool, fine), stN);
    }
    glow = mix(glow, near, zoom);
    col += glow * night * (1.0 - max(ruin, passed * smoothstep(uZone[4] * 1.1, uZone[4] * 0.6, r))) * land;
  }
  if (uFire > 0.0) {
  float fs = 1.0 / max(uIgnite, 0.5), field = texture(uN, p * fs * 2.6 + 0.2).g;
  float spot = texture(uN, p * fs * 47.0 + 0.4).b * texture(uN, p * fs * 23.0 + uTime * 0.0015).g;
  float pulse = 0.75 + 0.5 * texture(uN, p * fs * 9.0 + vec2(uTime * 0.02, uTime * 0.013)).b;
  float core = smoothstep(0.3, 0.62, spot + (field - 0.5) * 0.3); core *= core;
  col += mix(vec3(1.5, 0.16, 0.015), vec3(6.0, 2.1, 0.4), core) * core * 1.5 * land * (1.0 - inlandWater) * burn * (1.0 - cw) * (1.0 - buried) * pulse
    * mix(1.0, smoothstep(0.42, 0.66, texture(uN, p * 0.9 + uTime * 0.003).b * 0.5 + texture(uN, p * 3.7 - uTime * 0.005).g * 0.5) * 1.2, smoothstep(120.0, 25.0, uCamDist));
  }
  if (cw > 0.0) {
    float m = texture(uN, p / uCr.x * 2.2).g * 0.6 + texture(uN, p / uCr.x * 7.0 + uTime * 0.002).b * 0.4;
    float pool = smoothstep(0.85, 0.1, x);
    col += cw * uMelt * (vec3(4.5, 1.1, 0.16) * smoothstep(0.42, 0.72, m * 0.7 + pool * 0.4) + vec3(0.8, 0.1, 0.01) * pool);
  }
  if (uReentry.y > 0.0) {
    float f = smoothstep(uReentry.x, uReentry.x * 0.7, r);
    float m = texture(uN, uv * vec2(11.0, 5.5) + uTime * 0.002).g;
    col += vec3(1.5, 0.32, 0.06) * uReentry.y * f * smoothstep(0.42, 0.85, m * 0.65 + 0.45 * texture(uN, uv * vec2(43.0, 21.5) - uTime * 0.003).b);
  }

  // Shock front: compressed, dusty air racing over the ground
  if (uShockR > 0.0) {
    float q = (r - uShockR) / (uShockR * 0.012 + uPix * 1.5);
    float front = exp(-q * q) + 0.35 * exp(-max(-q, 0.0) * 0.22) * step(q, 0.0);
    float fade = 1.0 - smoothstep(uZone[4] * 0.9, uZone[4] * 1.6 + 0.01, r);
    if (uObsOn > 0.0) fade *= smoothstep(0.2, 6.0, distance(p, uObsP));      // a band to be seen from afar, not to stand in
    col += (sun * 0.12 + sky * 0.35 + 0.03 * uNight) * front * fade;
  }

  // Zone outlines
  for (int i = 0; i < 5; i++) {
    float zr = uZone[i];
    if (zr <= 0.0 || uRings <= 0.0) continue;
    float px = fwidth(r), hot = 1.0 - step(0.5, abs(uHover - float(i)));
    float line = 1.0 - smoothstep(0.8 + hot, 1.8 + hot, abs(r - zr) / px);
    float reveal = uRings * step(zr, max(uShockR, 0.0) + (i == 0 ? 1e6 : 0.0));
    col = mix(col, uZoneCol[i] * 1.5, line * reveal * 0.95);
    col = mix(col, uZoneCol[i] * 0.8, hot * reveal * step(r, zr) * 0.28);
  }
  if (uPin.x > 0.0) {       // someone standing here
    float dp = length(p - uPin.yz), w = uPix * 1.2; col = mix(col, vec3(0.75, 0.62, 0.16) * 1.6, 1.0 - smoothstep(w, w * 2.0, abs(dp - uPix * 9.0)));
  }

  if (uMesh > 0.0) {
    vec2 c = vCell, w = fwidth(c);
    vec2 l = 1.0 - smoothstep(vec2(0.0), w * 1.1, abs(fract(c + 0.5) - 0.5));
    float dg = 1.0 - smoothstep(0.0, (w.x + w.y) * 1.1, abs(fract(c.x + c.y + 0.5) - 0.5));
    float k = max(max(l.x, l.y), dg) * (1.0 - smoothstep(0.35, 0.8, max(w.x, w.y)));
    col = mix(col * 0.55, vec3(0.75, 0.85, 0.9), k * 0.5 * uMesh);
  }
  outColor = vec4(col, 1.0);
}`;

export const cloudVert = CONST + /* glsl */`
out vec3 vD; out vec3 vW;
void main(){ vD = position; vW = position * (R + 9.0) - vec3(0.0, R, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
export const cloudFrag = CONST + /* glsl */`
precision highp float;
uniform mat3 uGeo; uniform sampler2D uClouds; uniform vec3 uSun; uniform float uCloud, uShockR, uDust; uniform vec3 uFlashCol; uniform vec4 uFlashPos;
in vec3 vD; in vec3 vW; out vec4 outColor;
vec2 equi(vec3 g){ return vec2(atan(g.y, g.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(g.z, -1.0, 1.0)) / PI); }
void main(){
  vec3 up = normalize(vD); vec2 uv = equi(uGeo * up);
  vec2 b = vec2(fract(uv.x + 0.5) - 0.5, uv.y), dx = dFdx(uv), dy = dFdy(uv), ex = dFdx(b), ey = dFdy(b);
  if (abs(ex.x) + abs(ey.x) < abs(dx.x) + abs(dy.x)) { dx = ex; dy = ey; }
  float c = textureGrad(uClouds, uv, dx, dy).r;
  float toSun = textureGrad(uClouds, equi(uGeo * normalize(up + uSun * 0.004)), dx, dy).r;
  float r = acos(clamp(up.y, -1.0, 1.0)) * R;
  float a = smoothstep(0.08, 0.85, c) * uCloud * smoothstep(uShockR * 0.9, uShockR * 1.02, r);
  float mu = dot(up, uSun);
  vec3 sun = mix(vec3(1.0, 0.45, 0.2), vec3(1.0, 0.97, 0.93), smoothstep(-0.02, 0.35, mu)) * smoothstep(-0.12, 0.2, mu);
  vec3 dd = uFlashPos.xyz - vW; float rr = uFlashPos.w * uFlashPos.w;
  vec3 col = sun * 2.1 * (1.0 - 0.45 * max(0.0, toSun - c * 0.4)) * (1.0 - 0.7 * uDust) + vec3(0.05, 0.08, 0.13) * smoothstep(-0.2, 0.3, mu) + uFlashCol * 0.3 * rr / (dot(dd, dd) + rr);
  outColor = vec4(col, a * 0.93);
}`;

/** Real buildings: one stretched box per footprint, knocked over as the shock passes. */
/** Has the shock broken what stands r km from ground zero? rnd: its luck, k: has the shock been here. Shared by all that is built and by the cars on bridges. */
const SHOCKED = /* glsl */`
uniform float uShockR; uniform float uZone[5];
void shocked(float r, float rnd, out float k, out float severe, out float broken){
  k = uShockR > 0.0 ? smoothstep(0.0, 0.05 + uShockR * 0.02, uShockR - r - rnd * 0.03) : 0.0;
  severe = 1.0 - smoothstep(0.92, 1.12, r / max(uZone[1], 1e-4));
  float some = (1.0 - smoothstep(0.3, 1.0, (r - uZone[1]) / max(uZone[2] - uZone[1], 1e-4))) * step(rnd, 0.75);
  broken = k * max(severe, some * 0.8);
}`;
/** What the shock does to a building. Shared by the building and by the ruin that takes its place. */
const damageBy = luck => SHOCKED + /* glsl */`
in vec3 position; in vec3 normal;
in vec2 iPos; in vec3 iSize; in float iAng; in vec4 iMisc; in float iRuin;   // iMisc: ground, lift, height of the whole building, kind. iRuin: number of its ruin
uniform float uCityOn; uniform vec2 uRuins;   // uRuins: the numbers of the first ruin drawn in detail and of the one after the last
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void damage(out float r, out float rnd, out float k, out float severe, out float broken, out float keep){
  r = length(iPos); rnd = ${luck}; shocked(r, rnd, k, severe, broken);
  keep = step(1.12, craterNear(iPos)) * uCityOn * (1.0 - step(rnd * 0.9 + 0.05, broken * uLand.w));   // in time the ruins go, one by one
}`;
const DAMAGE = damageBy('hash(floor((iPos + uShift) * 9170.0) * 0.01)');
const BUILDING_BODY = DAMAGE + /* glsl */`
vec3 building(out float broken, out float rnd, out vec3 nrm, out vec2 wall){
  float r, k, severe, keep; damage(r, rnd, k, severe, broken, keep); vec2 d = iPos / max(r, 1e-5);
  float tall = smoothstep(0.03, 0.15, iMisc.z);
  if (iRuin >= uRuins.x && iRuin < uRuins.y && broken > 0.0) keep = 0.0;      // its ruin is drawn instead
  if (iMisc.w > 3.5) keep *= 1.0 - step(0.3, k) * step(r, uZone[2]);      // balconies and cornices go before the walls do
  float fall = mix(1.0, mix(0.05, 0.16, rnd) + 0.1 * tall, broken);
  float py = iMisc.w > 2.5 && iMisc.w < 3.5 ? max(0.0, position.y - 0.6) * 2.5 : position.y;       // a roof on its own is a house without walls
  vec3 q = vec3(position.x * iSize.x, (iMisc.y + py * iSize.y) * fall, position.z * iSize.z) * vec3(1.0 + broken * 0.35, 1.0, 1.0 + broken * 0.35);
  if (broken > 0.0 && position.y > 0.5 && (iMisc.w < 1.5 || iMisc.w > 2.5)) { float lump = hash(floor((iPos + uShift) * 9170.0) * 0.01 + position.xz * 3.7); q.y *= 1.0 + broken * (lump * 1.5 - 0.7); q.xz *= 1.0 - broken * (0.15 + 0.4 * fract(lump * 7.7)); }      // a mound of uneven height, not a lid
  float c = cos(iAng), s = sin(iAng), foot = iMisc.y > 0.0 || position.y > 0.001 ? 0.0 : 0.004;
  wall = vec2(abs(normal.x) > 0.5 ? position.z * iSize.z : position.x * iSize.x, iMisc.y + position.y * iSize.y - foot);
  vec2 xz = vec2(q.x * c - q.z * s, q.x * s + q.z * c);
  vec3 m = normalize(normal / max(iSize, vec3(1e-5)));
  nrm = vec3(m.x * c - m.z * s, m.y, m.x * s + m.z * c);
  xz += d * broken * (rnd * 0.006 + q.y * (0.4 + rnd));
  float base = max(iMisc.x, 0.0) * uExag - foot;      // only the foot of a wall goes into the ground, or roofs would float
  return onSphere(iPos + xz * keep, base + q.y * keep) + (keep < 0.5 ? vec3(0.0, -1.0, 0.0) : vec3(0.0));
}`;
export const buildingVert = SURFACE + BUILDING_BODY + /* glsl */`
uniform mat4 projectionMatrix, viewMatrix;
out vec3 vW, vN; out vec2 vWall, vRoof; out float vBroken, vRnd; flat out vec2 vC, vHalf; flat out float vH, vKind; flat out vec3 vFace;
void main(){
  bool side = abs(normal.x) > 0.5; vFace = vec3(side ? vec2(-sin(iAng), cos(iAng)) : vec2(cos(iAng), sin(iAng)), side ? iSize.z : iSize.x);      // which way along the wall, and how wide it is
  vec3 n; vW = building(vBroken, vRnd, n, vWall); vN = n; vC = iPos; vH = iMisc.z; vKind = iMisc.w; vRoof = position.xz * iSize.xz; vHalf = iSize.xz * 0.5;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const buildingShadowVert = SURFACE + BUILDING_BODY + BEND + /* glsl */`
uniform mat4 uShadowM;
void main(){ float a, b; vec3 n; vec2 w; gl_Position = bent(uShadowM * vec4(building(a, b, n, w), 1.0)); }`;
export const emptyFrag = `precision highp float; out vec4 c; void main(){ c = vec4(1.0); }`;
/** The colour of a wall and its grid of storeys and bays, shared by buildings and ruins. `adorn` in city.js repeats the grid. */
const FACADE = /* glsl */`
uniform vec2 uTown;
vec3 wallPaint(float rnd, float h, out float glass, out float pk, out float hue){
  glass = step(0.62, rnd) * smoothstep(0.05, 0.12, h);
  vec3 c = mix(mix(vec3(0.32, 0.27, 0.22), vec3(0.42, 0.39, 0.35), fract(rnd * 7.3)), vec3(0.24, 0.13, 0.09), step(0.8, fract(rnd * 13.7)) * (1.0 - glass));
  hue = fract(rnd * 17.7); pk = step(fract(rnd * 29.3), uTown.x) * smoothstep(0.05, 0.03, h);
  c = mix(c, (hue < 0.24 ? vec3(0.56, 0.47, 0.32) : hue < 0.42 ? vec3(0.5, 0.36, 0.2) : hue < 0.56 ? vec3(0.52, 0.36, 0.29) : hue < 0.7 ? vec3(0.4, 0.43, 0.37) : hue < 0.9 ? vec3(0.56, 0.53, 0.47) : vec3(0.36, 0.41, 0.46)) * 0.95, pk);      // painted plaster
  c = mix(c, mix(vec3(0.43, 0.33, 0.215), vec3(0.34, 0.225, 0.15), hue), uTown.y * (1.0 - glass));
  return mix(c, vec3(0.09, 0.12, 0.15), glass);
}
/** Width and height of one bay, in km. low: height of a ground floor with shops; upper: of all storeys above it. Whole storeys and whole bays, so no window is cut in half. */
vec2 bays(float rnd, float own, float glass, float pk, float low, float upper, float width, vec2 wall, out bool shop, out vec2 cell, out vec2 open){
  float high = upper / max(1.0, floor(upper / 0.0032 + 0.4)); shop = low > 0.0 && wall.y < low;
  float bay = shop ? 0.0055 : glass > 0.5 ? 0.0016 : mix(0.0026, 0.0041, mod(own, 0.2) / 0.19); bay = width / max(1.0, floor(width / bay + 0.5)); if (shop) high = low;
  cell = vec2((wall.x + width * 0.5) / bay, shop ? wall.y / high : (wall.y - low) / high + 1.0);
  open = shop ? vec2(0.43, 0.36) : glass > 0.5 ? vec2(0.46, 0.42) : fract(rnd * 41.3) < 0.22 && pk < 0.5 ? vec2(0.5, 0.25) : vec2(mix(0.2, 0.32, fract(rnd * 9.1)), 0.29);
  return vec2(bay, high);
}`;
export const buildingFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + FACADE + /* glsl */`
uniform sampler2D uC0, uN; uniform vec2 uP0; uniform vec3 cameraPosition; uniform float uMesh;
uniform vec4 uLand;
in vec3 vW, vN; in vec2 vWall, vRoof; in float vBroken, vRnd; flat in vec2 vC, vHalf; flat in float vH, vKind; flat in vec3 vFace;
out vec4 outColor;
float h1(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  vec3 img = textureLod(uC0, 0.5 + (vC - uP0) / 32.0, 1.0).rgb * 1.9;
  float l = dot(img, vec3(0.3, 0.6, 0.1));
  vec3 roof = mix(vec3(l), img, 0.7) * (0.8 + 0.5 * vRnd) + 0.015;
  bool trim = vKind > 3.5, tiled = vKind > 2.5 && !trim, house = tiled || (vKind > 0.5 && vKind < 1.5), bridge = vKind > 1.5 && !tiled && !trim;
  if (house) roof = mix(mix(vec3(0.27, 0.12, 0.075), vec3(0.16, 0.13, 0.12), step(0.45, fract(vRnd * 5.1))), roof, 0.35);
  if (tiled) roof = mix(mix(vec3(0.3, 0.115, 0.06), vec3(0.23, 0.12, 0.08), fract(vRnd * 3.3)), vec3(0.11, 0.1, 0.1), step(0.82, fract(vRnd * 5.1)) ) * (0.8 + 0.4 * vRnd);
  float glass, pk, hue; vec3 wallC = wallPaint(vRnd, vH, glass, pk, hue);
  float r = length(vC), blown = smoothstep(r - 0.02, r + 0.06, uShockR) * step(0.001, uShockR) * (1.0 - smoothstep(uZone[4] * 0.45, uZone[4] * 0.95, r));
  float ground = !house && !bridge && !trim && vH > 0.009 ? 0.0042 : 0.0, upper = (house ? 0.6 * (vH * 1.12 + 0.0012) : vH) - ground, own = fract(vKind), style = fract(vRnd * 41.3); bool shop; vec2 cell, open, unit = bays(vRnd, own, glass, pk, ground, upper, vFace.z, vWall, shop, cell, open), fw = fwidth(vWall) / unit, f = abs(fract(cell) - 0.5); float bay = unit.x, high = unit.y;
  float win = (1.0 - smoothstep(open.x, open.x + fw.x, f.x)) * (1.0 - smoothstep(open.y, open.y + fw.y, f.y));
  float far = smoothstep(0.25, 0.7, max(fw.x, fw.y)), share = 4.0 * open.x * open.y, pane = fract(sin(dot(floor(cell), vec2(12.99, 78.23)) + vRnd * 311.0) * 43758.5);
  float frame = (1.0 - smoothstep(open.x + 0.05, open.x + 0.05 + fw.x, f.x)) * (1.0 - smoothstep(open.y + 0.05, open.y + 0.05 + fw.y, f.y)) - win;
  win = mix(win, share, far); frame *= 1.0 - far;
  float fine = 1.0 - far, facade = (1.0 - glass) * fine;
  // Balconies on some, a stone base, a band under the roof, and a shadow where the glass sits back in the wall
  float balcony = !house && !bridge && !shop && own > 0.2 && fract(floor(cell.x) * 0.5) > 0.25 ? step(f.x, 0.44) : 0.0, sill = fract(cell.y);
  float reveal = win * smoothstep(0.5 + open.y - 0.09, 0.5 + open.y - 0.02, sill) * facade;
  float band = !house && !bridge ? smoothstep(vH - 0.0011, vH - 0.0009, vWall.y) * step(vWall.y, vH + 0.0001) : 0.0, under = !house && !bridge ? smoothstep(vH - 0.0022, vH - 0.0011, vWall.y) * (1.0 - band) : 0.0, base = !house && !bridge ? step(vWall.y, 0.0009) : 0.0;
  float top = step(house ? 0.3 : 0.5, n.y);
  if (house) wallC = mix(vec3(0.5, 0.45, 0.38), vec3(0.4, 0.33, 0.26), fract(vRnd * 7.3));
  if (vWall.y < 0.0 || (house && vWall.y > upper)) win = frame = 0.0; if (tiled || trim) { win = frame = 0.0; } if (trim) { band = under = base = balcony = reveal = glass = top = 0.0; wallC = mix(wallC, vec3(0.46, 0.44, 0.41), 0.65); if (n.y > 0.5) wallC *= mix(0.35, 1.0, step(min(vHalf.x - abs(vRoof.x), vHalf.y - abs(vRoof.y)), 0.0001)); }      // balconies look hollow from above if (bridge) { band = under = base = balcony = reveal = 0.0; win = 0.0; frame = 0.0; top = 0.0; glass = 0.0; wallC = mix(vec3(0.3, 0.3, 0.3), vec3(0.26, 0.2, 0.15), step(0.6, vRnd)); }
  // Weathering, a darker line at every floor, blinds behind some panes, gravel on flat roofs
  float dirt = texture(uN, vWall * vec2(9.0, 2.2) + vRnd).g * 0.6 + texture(uN, vWall * 31.0).b * 0.4;
  wallC *= (0.72 + 0.56 * dirt) * (1.0 - 0.22 * smoothstep(0.42, 0.5, f.y) * (1.0 - far) * step(glass, 0.5)); wallC = mix(wallC, wallC * 1.45 + 0.02, frame * 0.6);
  wallC *= 1.0 + (0.22 * band - 0.3 * under - 0.35 * base) * facade; win *= 1.0 - max(band, base) * fine;
  if (balcony > 0.0 && max(fw.x, fw.y) > 0.05) { float slab = smoothstep(0.02, 0.05, sill) * smoothstep(0.36, 0.33, sill), rail = 0.55 + 0.45 * step(0.35, fract(cell.x * 12.0)); win *= 1.0 - slab * rail * fine; wallC = mix(wallC, wallC * 1.18 + 0.015, slab * fine); wallC *= 1.0 - 0.45 * smoothstep(0.93, 1.0, sill) * fine; }
  float brick = step(0.8, fract(vRnd * 13.7)) * (1.0 - glass) * (1.0 - pk) * (house || bridge || trim || tiled ? 0.0 : 1.0), panels = !house && !bridge && !trim && vH > 0.018 && glass < 0.5 && brick < 0.5 && style > 0.3 && style < 0.6 ? 1.0 : 0.0;
  if (panels > 0.5) wallC *= mix(vec3(1.0), hue < 0.3 ? vec3(1.12, 0.86, 0.62) : hue < 0.6 ? vec3(0.8, 0.95, 1.05) : vec3(1.1, 1.02, 0.75), step(0.5, fract(floor(cell.x) * 0.25 + vRnd)) * (1.0 - 0.6 * far));      // blocks of prefabricated panels, painted in stripes
  if (!house && !bridge && !trim && top > 0.5) {      // a parapet, its shadow, and the machinery every flat roof collects
    float e = min(vHalf.x - abs(vRoof.x), vHalf.y - abs(vRoof.y)), px = fwidth(vRoof.x) + fwidth(vRoof.y), near = smoothstep(0.0016, 0.0005, px), kind = fract(vRnd * 23.1);
    roof = mix(roof, (kind < 0.35 ? vec3(0.15, 0.148, 0.145) : kind < 0.75 ? vec3(0.27, 0.262, 0.245) : vec3(0.42, 0.42, 0.41)), 0.55);
    roof *= 1.0 + near * (0.35 * smoothstep(0.0006, 0.00045, e) - 0.38 * smoothstep(0.0005, 0.0006, e) * smoothstep(0.0022, 0.0006, e));
    vec2 q = vRoof / 0.0065 + vRnd * 7.0, id = floor(q), o = fract(q) - 0.5; float k = fract(sin(dot(id, vec2(12.99, 78.23)) + vRnd * 57.0) * 43758.5);
    if (k < 0.26 && e > 0.0042) {
      vec2 hs = vec2(0.12 + 0.2 * fract(k * 37.0), 0.1 + 0.16 * fract(k * 71.0)), a = abs(o) - hs, b = abs(o - vec2(0.09, 0.06)) - hs; float w = px / 0.0065;
      roof *= 1.0 - 0.5 * near * smoothstep(w, -w, max(b.x, b.y)); roof = mix(roof, vec3(0.25, 0.255, 0.26) * (0.6 + 0.7 * fract(k * 91.0)) * (0.8 + 0.4 * step(0.5, fract(o.x * 14.0))), near * smoothstep(w, -w, max(a.x, a.y)));
    }
  }
  roof *= house ? (0.8 + 0.4 * texture(uN, vRoof * 90.0 + vRnd).g) * (0.86 + 0.28 * mix(0.5, smoothstep(0.2, 0.6, abs(fract(vRoof.x * 2600.0) - 0.5) * 2.0), 1.0 - smoothstep(0.25, 0.8, fwidth(vRoof.x * 2600.0)))) : 0.5 + 0.5 * texture(uN, vW.xz * 19.0).g + 0.5 * texture(uN, vW.xz * 150.0).b; roof = min(roof, vec3(0.36, 0.35, 0.34));
  vec3 paneC = mix(vec3(0.022, 0.03, 0.038), vec3(0.3, 0.28, 0.24), step(0.78, pane) * 0.55 * (1.0 - far) * step(glass, 0.5)); paneC = mix(paneC, vec3(0.008), blown) * (1.0 - 0.7 * reveal);
  vec3 room = vec3(1.0); float near = top < 0.5 && !bridge && !tiled && !trim ? 1.0 - smoothstep(0.035, 0.09, max(fw.x, fw.y)) : 0.0;
  if (near > 0.0) {      // Up close, in metres from the middle of this bay: windows set back into the wall, frames, sills, curtains and a room behind
    vec2 S = vec2(bay, high) * 1000.0, id = floor(cell), c = (fract(cell) - 0.5) * S, hi = min(open * S, S * 0.5 - 0.03), lo = -hi, px = max(fw * S, vec2(1e-4)); float bays = floor(vFace.z / bay + 0.5);
    bool door = (shop ? mod(id.x, 3.0) == 1.0 : ground == 0.0 && id.y == 1.0 && id.x == floor(bays * 0.5)), opens = !(house && vWall.y > upper) && vWall.y > 0.0; if (door) lo.y = -S.y * 0.5 + 0.06;
    vec3 rd = vec3(dot(-v.xz, vFace.xy), -v.y, max(dot(v, n), 0.06)), sn = vec3(dot(uSun.xz, vFace.xy), uSun.y, max(dot(uSun, n), 0.08)); rd.xy += (1.0 - step(1e-3, abs(rd.xy))) * 2e-3;
    float k1 = h1(id + vRnd * 311.0), k2 = fract(k1 * 57.3), k3 = fract(k1 * 913.7), depth = glass > 0.5 ? 0.05 : shop ? 0.32 : 0.2, wide = hi.x * 2.0, tone = fract(vRnd * 61.7); vec2 lean = clamp(sn.xy / sn.z, -4.0, 4.0);
    // Bricks, joints between panels, sills, lintels and shutters
    vec2 br = vWall * 1000.0 / vec2(0.26, 0.085); br.x += 0.5 * mod(floor(br.y), 2.0); vec2 fb = fwidth(vWall) * 1000.0 / vec2(0.26, 0.085); float seen = (1.0 - smoothstep(0.35, 0.9, max(fb.x, fb.y))) * brick; vec2 mb = abs(fract(br) - 0.5);
    wallC *= mix(1.0, (0.78 + 0.44 * h1(floor(br))) * (1.0 + 0.45 * max(smoothstep(0.44, 0.48, mb.x), smoothstep(0.36, 0.44, mb.y))), seen * near);
    vec2 jo = S * 0.5 - abs(c); wallC *= 1.0 - 0.5 * near * panels * (1.0 - min(smoothstep(0.015, 0.03 + px.x, jo.x), smoothstep(0.015, 0.03 + px.y, jo.y)));
    if (opens && !shop && glass < 0.5) {
      float ledge = step(abs(c.x), hi.x + 0.1), below = lo.y - c.y, drop_ = clamp(0.11 * lean.y, 0.0, 0.5);
      if (!door) { wallC *= mix(1.0, 1.3, near * ledge * step(0.0, below) * step(below, 0.09)); wallC *= 1.0 - 0.38 * near * ledge * step(0.09, below) * step(below, 0.09 + drop_) * step(0.09, dot(n, uSun)); }
      if (pk > 0.5 || house) {
        wallC *= mix(1.0, 1.22, near * step(abs(c.x), hi.x + 0.14) * step(hi.y, c.y) * step(c.y, hi.y + 0.17));
        float leafW = min(hi.x * 0.95, S.x * 0.5 - hi.x - 0.04), sx = abs(c.x) - hi.x - 0.03; if (tone < 0.35 && !door && leafW > 0.25 && sx > 0.0 && sx < leafW && c.y > lo.y && c.y < hi.y) wallC = mix(wallC, (tone < 0.12 ? vec3(0.05, 0.1, 0.065) : tone < 0.24 ? vec3(0.13, 0.065, 0.035) : vec3(0.1, 0.13, 0.16)) * (0.7 + 0.5 * smoothstep(0.2, 0.7, fract(c.y * 14.0))), near);
      }
    }
    if (shop) { float sign_ = step(hi.y + 0.1, c.y) * step(c.y, hi.y + 0.52), who = h1(vec2(floor(id.x / 3.0), vRnd * 91.0)); vec3 paint = who < 0.2 ? vec3(0.28, 0.035, 0.03) : who < 0.4 ? vec3(0.03, 0.12, 0.09) : who < 0.6 ? vec3(0.03, 0.06, 0.16) : who < 0.8 ? vec3(0.42, 0.38, 0.3) : vec3(0.035, 0.035, 0.04); wallC = mix(wallC, paint, 0.85 * near * sign_ * step(0.0, vWall.y)); }
    vec2 e = min(c - lo, hi - c), g = c + rd.xy / rd.z * depth, eg = min(g - lo, hi - g); float m = opens ? clamp(min(e.x / px.x, e.y / px.y) + 0.5, 0.0, 1.0) : 0.0, gm = clamp(min(eg.x / px.x, eg.y / px.y) + 0.5, 0.0, 1.0);
    // The frame sits on the glass; the wall throws its shadow over both
    float fw_ = glass > 0.5 ? 0.04 : 0.065, bar = min(eg.x, eg.y) - fw_; if (wide > 0.95 && glass < 0.5) bar = min(bar, abs(shop ? g.x - hi.x * 0.33 : g.x) - 0.035); if (!shop && glass < 0.5 && tone > 0.5 && !door) bar = min(bar, abs(g.y - mix(lo.y, hi.y, 0.68)) - 0.03);
    float fm = clamp(0.5 - bar / max(px.x, px.y), 0.0, 1.0); if (door && !shop) fm = max(fm, step(g.y, hi.y - 0.5));
    vec2 sg = g + lean * depth, es = min(sg - lo, hi - sg); float lit = smoothstep(-0.02, 0.02, min(es.x, es.y));
    vec3 frameC = (door && !shop ? (k2 < 0.4 ? vec3(0.13, 0.06, 0.03) : k2 < 0.7 ? vec3(0.04, 0.09, 0.07) : vec3(0.09, 0.1, 0.12)) : shop || glass > 0.5 ? vec3(0.06, 0.063, 0.068) : tone < 0.7 ? vec3(0.5, 0.49, 0.47) : vec3(0.17, 0.09, 0.05)) * mix(0.35, 1.0, lit);
    vec3 jamb = wallC * (eg.y < eg.x ? (g.y > 0.0 ? 0.42 : 1.12) : rd.x * lean.x < 0.0 ? 0.95 : 0.55);
    // The room: a box behind the glass, found by where the line of sight leaves it
    float group = shop || glass > 0.5 ? 3.0 : 1.0, deep = shop ? 7.0 : 3.8, gx = g.x + (mod(id.x, group) - 0.5 * (group - 1.0)) * S.x; vec2 hall = vec2(S.x * group, S.y) * 0.5, tt = (sign(rd.xy) * hall - vec2(gx, g.y)) / rd.xy; float t = min(min(tt.x, tt.y), deep / rd.z); vec3 p = vec3(gx, g.y, 0.0) + rd * t;
    vec3 paper = k2 < 0.3 ? vec3(0.62, 0.55, 0.42) : k2 < 0.55 ? vec3(0.6, 0.6, 0.57) : k2 < 0.8 ? vec3(0.45, 0.52, 0.5) : vec3(0.58, 0.42, 0.34), inside = tt.y <= min(tt.x, deep / rd.z) ? (rd.y > 0.0 ? vec3(0.72) : vec3(0.26, 0.17, 0.1)) : tt.x < deep / rd.z ? paper * 0.8 : paper;
    if (p.z > deep - 0.01) { inside *= 1.0 - 0.6 * step(abs(p.x - (k3 - 0.5) * hall.x), 0.55) * step(p.y, -hall.y + 1.0 + 1.1 * k1); if (shop) inside *= 0.45 + 0.9 * h1(floor(vec2(p.x * 2.2, p.y * 1.8)) + k1); }      // a cupboard, or shelves
    vec3 away = p - vec3(0.0, hall.y - 0.4, deep * 0.45); room = inside * 2.6 / (0.7 + 0.45 * dot(away, away)); vec3 see = inside * 0.3 / (1.0 + 0.3 * p.z * p.z);
    if (!shop && glass < 0.5 && !door) { float cloth = max(step(1.0 - 0.5 * k3, abs(g.x) / hi.x) * step(0.3, k1), step(hi.y - (hi.y - lo.y) * (k2 - 0.55) * 2.0, g.y) * step(0.55, k2)); vec3 linen = mix(vec3(0.5, 0.47, 0.42), vec3(0.42, 0.3, 0.24), step(0.75, k3)) * (0.8 + 0.2 * sin(g.x * 45.0)); see = mix(see, linen * mix(0.2, 0.6, lit), cloth); room = mix(room, linen * 1.5, cloth); }
    wallC = mix(wallC, mix(jamb, frameC, gm), m * near); paneC = mix(paneC, see, near); win = mix(win, m * gm * (1.0 - fm), near); room = mix(vec3(1.0), room, near); reveal *= 1.0 - near;
  }
  vec3 alb = mix(mix(wallC, paneC, win * mix(0.9, 1.0, near)), roof, top);
  if (vBroken > 0.0) {      // a mound of rubble
    vec2 q = vW.xz + vW.y * vec2(0.7, 0.4); vec3 a = texture(uN, q * 60.0 + vRnd).rgb, b = texture(uN, q * 170.0).rgb; float dark = smoothstep(0.56, 0.4, a.g * 0.6 + b.r * 0.4);
    vec3 dead = mix(vec3(0.16, 0.135, 0.115), vec3(0.17, 0.095, 0.065), 0.6 * smoothstep(0.45, 0.6, b.b)) * (0.45 + 1.1 * a.b) * (1.0 - 0.65 * dark); float m = clamp(vBroken * 1.2, 0.0, 0.95);
    alb = mix(alb, dead * (1.0 - 0.5 * win * (1.0 - top) * (1.0 - far)), m); n = normalize(n + vec3(a.r - 0.5, 0.0, b.g - 0.5) * 2.2 * m);
  }
  float ndl = max(dot(n, uSun), 0.0), sh = ndl > 0.0 ? mix(1.0, sunShadow(vW, n, trim ? 0.5 : 1.4 + 1.6 * (1.0 - ndl)), smoothstep(0.0, 0.06, ndl)) : 1.0;
  float ao = mix(0.45 + 0.55 * smoothstep(0.0, 0.06, vWall.y), 1.0, top);
  if (uLand.y > 0.0) alb = mix(alb, vec3(0.045, 0.068, 0.024) * (0.6 + 0.8 * dirt), vBroken * smoothstep(0.1, 0.7, uLand.y) * (0.45 + 0.5 * top));   // moss and creepers
  vec3 sun = sunTint(uSun.y) * 3.1 * sh * (1.0 - 0.75 * uDust);
  float day = smoothstep(-0.14, 0.35, uSun.y);
  vec3 sky = vec3(0.24, 0.36, 0.56) * (0.65 + 0.35 * n.y) * ao * (1.0 - 0.6 * uDust) * day;
  vec3 col = alb * (sun * ndl + sky + moonLight(n) + flashLight(vW, n));
  float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0) * (1.0 - top) * (1.0 - vBroken);
  vec3 rf = reflect(-v, n); float wob = (pane - 0.5) * 0.05 * (1.0 - far); rf = normalize(rf + vec3(wob, -wob, wob));
  vec3 mirror = mix(vec3(0.5, 0.55, 0.58), vec3(0.13, 0.24, 0.46), smoothstep(0.0, 0.6, rf.y)) * mix(0.35, 1.0, smoothstep(-0.12, 0.06, rf.y)) * day * (1.0 - 0.6 * uDust) + sunTint(uSun.y) * 9.0 * pow(max(dot(rf, uSun), 0.0), 240.0) * sh;
  mirror += uFlashCol * 0.5 * pow(max(dot(rf, normalize(uFlashPos.xyz - vW)), 0.0), 24.0);
  col += mirror * win * (1.0 - top) * (0.1 + 0.9 * fr) * mix(0.75, 1.6, glass) * ao * (1.0 - blown) * (1.0 - vBroken);
  // Lit windows, until the shock cuts the power
  float dusk = smoothstep(0.12, -0.02, uSun.y);
  if (dusk > 0.0) {
    float id = fract(sin(dot(floor(cell) + floor(vC * 9000.0), vec2(12.99, 78.23))) * 43758.5), lit = mix(0.12, 0.42, fract(vRnd * 5.7)), storey = fract(sin(floor(cell.y) * 78.23 + vRnd * 57.0) * 43758.5), on = mix(mix(step(1.0 - lit, id), step(1.0 - lit, storey) * step(0.15, id), glass * 0.75), lit * mix(1.0, 0.6, glass), far) * (1.0 - smoothstep(uZone[4] * 0.7, uZone[4] * 0.6, length(vC)) * step(length(vC), uShockR));
    vec3 lamp = mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.85, 1.0), step(0.75, fract(vRnd * 3.3 + id * 0.4)));
    col += lamp * room * win * (1.0 - top) * on * dusk * (1.0 - vBroken) * (0.35 + 0.8 * fract(id * 17.0));
    if (bridge) col += vec3(1.0, 0.7, 0.35) * dusk * 0.12;
  }
  float burn = uIgnite > 0.0 ? uFire * (1.0 - smoothstep(0.6, 1.0, r / uIgnite)) : 0.0;
  if (burn > 0.0) {       // fire seen through the empty windows, soot above them
    float lick = texture(uN, vWall * vec2(60.0, 34.0) + vec2(pane, -uTime * 0.5)).g, lit = step(0.45, fract(vRnd * 17.0)) * mix(step(0.5, fract(pane * 7.0)), 0.3, far);
    col += vec3(3.4, 0.95, 0.14) * burn * win * lit * (1.0 - top) * smoothstep(0.3, 0.75, lick) * (1.0 - 0.6 * vBroken); col *= 1.0 - 0.45 * burn * lit * frame;
  }
  col += vec3(3.0, 0.75, 0.1) * burn * (1.0 - 0.75 * far) * step(0.72, fract(vRnd * 31.0)) * smoothstep(0.45, 0.75, texture(uN, (top > 0.5 ? vRoof * 0.6 + vRnd : vWall) * 40.0 + vec2(0.0, -uTime * 0.3)).g);
  col = mix(col, vec3(0.75, 0.85, 0.9) * 0.5, uMesh * 0.25);
  outColor = vec4(col, 1.0);
}`;

/**
 * Bridges and landmarks (structures.js). Not instances but one mesh: `position` is measured from the anchor `iPos`, so a wing of a castle or a stretch of deck falls as one.
 * iMisc: ground, luck, height of the whole, kind of surface (FACE). aUv: along the face, height (or km along a deck), width of the face.
 */
const STRUCT_BODY = damageBy('iMisc.y') + /* glsl */`
in vec3 aUv; in float aTint;
vec3 structure(out float broken, out float rnd, out float cut){
  float r, k, severe, keep; damage(r, rnd, k, severe, broken, keep); cut = keep / max(uCityOn, 1e-4); vec2 d = iPos / max(r, 1e-5);
  float lump = hash(floor((iPos + uShift + position.xz) * 9170.0) * 0.01 + floor(position.y * 4000.0) * 0.37);
  bool wall = iMisc.w > 0.5 && iMisc.w < 1.5 || iMisc.w > 5.5 && iMisc.w < 6.5 || iMisc.w > 8.5 && iMisc.w < 9.5, stone = iMisc.w > 9.5, pier = iMisc.w > 7.5 && iMisc.w < 8.5, deck = iMisc.w > 6.5 && iMisc.w < 7.5 || iMisc.w > 2.5 && iMisc.w < 4.5;
  float left = 0.04 + 0.2 * lump; if (wall) left = 0.05 + 0.5 * lump * lump; if (pier) left = 0.45 + 0.55 * fract(lump * 7.0); if (deck) { float h = hash(vec2(floor(aUv.y * 28.0), floor(rnd * 997.0))); left = h < 0.55 ? 0.08 + 0.2 * h : h; }      // walls break unevenly; of a bridge the piers stay, with spans hanging between them
  if (!deck && !pier) left *= mix(1.0, 0.25, smoothstep(0.06, 0.25, iMisc.z));      // a skyscraper does not leave a mountain
  float fall = mix(1.0, left * (0.6 + 0.4 * smoothstep(0.1, 0.02, position.y)), broken); if (deck || pier) lump = 0.3;
  if (stone) { fall = 1.0 - 0.05 * broken * lump * step(0.0, position.y); lump = 0.3; d *= 0.0; broken *= 0.6; }      // solid rock: the blast only takes its edges off
  vec3 q = vec3(position.x, position.y * fall, position.z); q.xz *= 1.0 + broken * (lump - 0.3) * 0.5; q.xz += d * broken * (rnd * 0.006 + position.y * 0.25 * (0.4 + lump));
  return onSphere(iPos + q.xz * uCityOn, max(iMisc.x, 0.0) * uExag + q.y * uCityOn);
}`;
export const structVert = SURFACE + STRUCT_BODY + /* glsl */`
uniform mat4 projectionMatrix, viewMatrix;
out vec3 vW, vN, vUv; out float vBroken, vCut; flat out float vRnd, vKind, vH; flat out vec3 vTint; out vec2 vC;
void main(){
  vW = structure(vBroken, vRnd, vCut); vN = normal; vUv = aUv; vC = iPos; vKind = iMisc.w; vH = iMisc.z;
  vTint = vec3(floor(aTint / 65536.0), floor(mod(aTint, 65536.0) / 256.0), mod(aTint, 256.0)) / 255.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const structShadowVert = SURFACE + STRUCT_BODY + BEND + /* glsl */`
uniform mat4 uShadowM;
void main(){ float a, b, c; gl_Position = bent(uShadowM * vec4(structure(a, b, c), 1.0)); if (c < 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }`;
export const structFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + /* glsl */`
uniform sampler2D uN; uniform vec3 cameraPosition; uniform float uMesh; uniform vec4 uLand;
in vec3 vW, vN, vUv; in float vBroken, vCut; flat in float vRnd, vKind, vH; flat in vec3 vTint; in vec2 vC;
out vec4 outColor;
float h1(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float line(float d, float w, float px){ return smoothstep(w + px, w - px, abs(d)); }
void main(){
  if (vCut < 0.99) discard;
  if (vBroken > 0.3 && (vKind > 6.5 && vKind < 7.5 || vKind > 2.5 && vKind < 4.5)) {      // spans that broke off and sank
    float s = vUv.y * 30.0 + 0.35 * texture(uN, vW.xz * 45.0).g, id = floor(s); if (h1(vec2(id, floor(vRnd * 997.0))) < 0.42 * smoothstep(0.3, 0.8, vBroken)) discard;
  }
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n;
  vec3 m = vUv * 1000.0; vec2 px = max(fwidth(m.xy), vec2(1e-4)); float r = length(vC), up = step(0.5, n.y);
  float dirt = texture(uN, vUv.xy * vec2(9.0, 4.0) + vRnd).g * 0.6 + texture(uN, vUv.xy * 43.0).b * 0.4; vec3 alb = vTint * (0.78 + 0.44 * dirt);
  float blown = smoothstep(r - 0.02, r + 0.06, uShockR) * step(0.001, uShockR) * (1.0 - smoothstep(uZone[4] * 0.45, uZone[4] * 0.95, r)), dusk = smoothstep(0.12, -0.02, uSun.y), win = 0.0, on = 0.0, id = 0.0;
  if (vKind > 0.5 && vKind < 1.5) {      // plaster or stone with rows of windows
    float cols = max(1.0, floor(m.z / 3.9 + 0.3)); vec2 cell = vec2((m.x / m.z + 0.5) * cols, m.y / 4.3), f = abs(fract(cell) - 0.5), w = fwidth(cell); vec2 open = vec2(0.17, 0.25); float far = smoothstep(0.25, 0.7, max(w.x, w.y));
    win = (1.0 - smoothstep(open.x, open.x + w.x, f.x)) * (1.0 - smoothstep(open.y, open.y + w.y, f.y)); float frame = (1.0 - smoothstep(open.x + 0.05, open.x + 0.05 + w.x, f.x)) * (1.0 - smoothstep(open.y + 0.04, open.y + 0.04 + w.y, f.y)) - win;
    win = mix(win, 0.17, far) * step(0.0, m.y) * step(2.2, m.z); id = fract(sin(dot(floor(cell) + floor(vC * 9000.0), vec2(12.99, 78.23))) * 43758.5); on = step(0.72, id); alb *= 1.0 + 0.25 * frame * (1.0 - far); alb = mix(alb, vec3(0.02, 0.026, 0.032), win * (0.85 + 0.15 * blown));
  } else if (vKind > 1.5 && vKind < 2.5) alb *= 0.86 + 0.28 * mix(0.5, smoothstep(0.2, 0.6, abs(fract(m.y * 2.6) - 0.5) * 2.0), 1.0 - smoothstep(0.25, 0.8, px.y * 2.6));      // rows of tiles
  else if (vKind > 2.5 && vKind < 3.5) {      // roadway: lanes, dashes and edge lines
    alb = vec3(0.105, 0.107, 0.11) * (0.75 + 0.5 * dirt); float lanes = max(2.0, floor(m.z / 3.4)), q = (m.x / m.z + 0.5) * lanes, k = floor(q + 0.5), d = (q - k) * m.z / lanes, fade = smoothstep(1.2, 0.3, px.x);
    float edge = line(abs(m.x) - m.z * 0.5 + 0.45, 0.08, px.x), dash = line(d, 0.07, px.x) * step(0.5, k) * step(k, lanes - 0.5) * step(fract(m.y / 9.0), 0.4); alb = mix(alb, vec3(0.6, 0.59, 0.55), max(edge, dash) * fade * 0.8);
  } else if (vKind > 3.5 && vKind < 4.5) {      // tracks in ballast
    float two = m.z > 7.0 ? 1.0 : 0.0, x = abs(mix(m.x, abs(m.x) - m.z * 0.25, two)), fade = smoothstep(0.9, 0.2, max(px.x, px.y)); alb = vec3(0.2, 0.185, 0.17) * (0.7 + 0.6 * dirt); alb = mix(alb, vec3(0.3, 0.29, 0.27), fade * step(x, 1.25) * step(fract(m.y / 0.65), 0.4)); alb = mix(alb, vec3(0.34, 0.3, 0.27), fade * line(x - 0.72, 0.05, px.x));
  } else if (vKind > 5.5 && vKind < 6.5) {      // tall pointed windows between buttresses
    float cols = max(1.0, floor(m.z / 6.2 + 0.4)), w = m.z / cols, x = (fract((m.x / m.z + 0.5) * cols) - 0.5) * w, arch = m.y - 11.0, half_ = arch > 0.0 ? 1.15 * sqrt(max(0.0, 1.0 - arch / 2.4)) : 1.15, far = smoothstep(1.0, 3.0, px.x);
    win = smoothstep(half_ + px.x, half_ - px.x, abs(x)) * step(4.0, m.y) * step(m.y, 13.4) * step(3.0, w); alb *= 1.0 + (0.3 * smoothstep(w * 0.5 - 0.75, w * 0.5 - 0.7, abs(x)) + 0.25 * smoothstep(half_ + 0.35 + px.x, half_ + 0.35, abs(x)) * step(3.7, m.y) * step(m.y, 13.9)) * (1.0 - far); win *= 1.0 - 0.6 * line(x, 0.06, px.x) - 0.3 * line(fract(m.y / 1.6) - 0.5, 0.03, px.y); alb = mix(alb, vec3(0.03, 0.035, 0.045), win * 0.9); on = 0.8; id = 0.5;
  } else if (vKind > 4.5 && vKind < 5.5) { win = 1.0 - 0.8 * line(fract(m.x / 1.4) - 0.5, 0.04, fwidth(m.x / 1.4)); on = 0.7; id = 0.6; alb = mix(alb, vec3(0.01), blown); }
  else if (vKind > 9.5) alb *= 0.8 + 0.4 * texture(uN, vec2(m.x * 0.06, floor(m.y / 1.1) * 0.37)).r;      // courses of great blocks
  else if (vKind > 8.5) {      // a glass front: panes between thin bars, a darker band at every floor
    vec2 cell = vec2(m.x / 1.5, m.y / 4.2), w = fwidth(cell), f = abs(fract(cell) - 0.5); float far = smoothstep(0.3, 0.9, max(w.x, w.y)), bar = max(smoothstep(0.46 - w.x, 0.46, f.x), smoothstep(0.38 - w.y, 0.38, f.y));
    win = mix(1.0 - 0.75 * bar, 0.72, far); vec2 room = floor(vec2(cell.x / 4.0, cell.y)); id = mix(h1(room + floor(vC * 9000.0)), 0.5, far); on = mix(step(0.6, id), 0.28, far); alb = mix(alb, vec3(0.012, 0.018, 0.024), win * (0.72 + 0.25 * blown));
  }
  if (vBroken > 0.0) {
    vec2 q = vW.xz + vW.y * vec2(0.7, 0.4); vec3 a = texture(uN, q * 60.0 + vRnd).rgb, b = texture(uN, q * 170.0).rgb; float w = clamp(vBroken * 1.2, 0.0, 0.9);
    alb = mix(alb, mix(vec3(0.17, 0.155, 0.14), vTint * 0.6, 0.3) * (0.45 + 1.1 * a.b) * (1.0 - 0.6 * smoothstep(0.56, 0.4, a.g * 0.6 + b.r * 0.4)), w); n = normalize(n + vec3(a.r - 0.5, 0.0, b.g - 0.5) * 2.0 * w); win *= 1.0 - w;
  }
  if (uLand.y > 0.0) alb = mix(alb, vec3(0.045, 0.068, 0.024) * (0.6 + 0.8 * dirt), vBroken * smoothstep(0.1, 0.7, uLand.y) * (0.45 + 0.5 * up));
  float ndl = max(dot(n, uSun), 0.0), sh = ndl > 0.0 ? mix(1.0, sunShadow(vW, n, 1.4 + 1.6 * (1.0 - ndl)), smoothstep(0.0, 0.06, ndl)) : 1.0, day = smoothstep(-0.14, 0.35, uSun.y);
  vec3 col = alb * (sunTint(uSun.y) * 3.1 * sh * (1.0 - 0.75 * uDust) * ndl + vec3(0.24, 0.36, 0.56) * (0.65 + 0.35 * n.y) * (1.0 - 0.6 * uDust) * day + moonLight(n) + flashLight(vW, n));
  vec3 rf = reflect(-v, n); float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  col += win * (0.1 + 0.9 * fr) * (1.0 - blown) * (mix(vec3(0.5, 0.55, 0.58), vec3(0.13, 0.24, 0.46), smoothstep(0.0, 0.6, rf.y)) * day * (1.0 - 0.6 * uDust) + sunTint(uSun.y) * 9.0 * pow(max(dot(rf, uSun), 0.0), 240.0) * sh);
  if (dusk > 0.0) {      // floodlit walls, lit windows and street lamps, until the shock cuts the power
    float power = (1.0 - smoothstep(uZone[4] * 0.7, uZone[4] * 0.6, r) * step(r, uShockR)) * (1.0 - vBroken) * dusk; col += vec3(1.0, 0.62, 0.28) * win * on * power * (0.35 + 0.5 * id);
    if (vKind < 2.5 || vKind > 5.5 && vKind < 6.5) col += alb * vec3(1.0, 0.72, 0.4) * power * (1.0 - win) * (vKind > 0.5 ? 0.45 : 0.22) * (0.4 + 0.6 * exp(-m.y / 25.0)); else if (vKind < 4.5) col += alb * vec3(1.0, 0.7, 0.35) * power * (0.5 + 2.2 * smoothstep(0.42, 0.0, abs(fract(m.y / 32.0) - 0.5)));
  }
  float burn = uIgnite > 0.0 ? uFire * (1.0 - smoothstep(0.6, 1.0, r / uIgnite)) : 0.0;
  if (burn > 0.0 && vKind < 2.5) col += vec3(2.4, 0.6, 0.08) * burn * vBroken * step(0.4, fract(vRnd * 31.0)) * smoothstep(0.66, 0.9, texture(uN, vW.xz * 40.0 + vec2(0.0, -uTime * 0.3)).g);
  outColor = vec4(mix(col, vec3(0.75, 0.85, 0.9) * 0.5, uMesh * 0.25), 1.0);
}`;

/**
 * A ruin close by (ruins.js): walls broken along a ragged line, most where they faced the blast, windows you can see through, and a heap of rubble with slabs, beams and stones on it.
 * While the shock passes it sinks from the whole building into this.
 */
const RUIN_BODY = DAMAGE + /* glsl */`
in vec3 aPart; uniform vec2 uObsP; uniform float uObsOn;
float h1(float a){ return fract(sin(a * 91.345) * 47453.5453); }
float lump(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
/** Height of the heap at p, km from the middle of the building. */
float heapAt(vec2 p, vec2 half_, float spread, float high, float rnd){
  vec2 a = abs(p) - half_; float e = max(a.x, a.y) + spread * 1.1 * (lump(p / 0.0047 + rnd * 37.0) - 0.35), inner = min(half_.x, half_.y) * 0.7;
  return high * (1.0 - smoothstep(-inner, spread, e)) * (0.35 + 1.3 * lump(p / 0.0031 + rnd * 91.0)) - 0.0005 * smoothstep(spread * 0.6, spread, e);
}
vec3 ruin(out vec3 nrm, out vec2 wall, out float rnd, out float shown, out float high_){
  float r, k, severe, broken, keep; damage(r, rnd, k, severe, broken, keep); shown = step(0.5, keep) * step(1e-4, broken);
  nrm = vec3(0.0, 1.0, 0.0); wall = vec2(0.0); high_ = 0.0; if (shown < 0.5) return vec3(0.0, -1.0, 0.0);
  bool house = iMisc.w >= 1.0; vec2 half_ = iSize.xz * 0.5, d = iPos / max(r, 1e-5); float c = cos(iAng), s = sin(iAng), H = iSize.y * (house ? 0.6 : 1.0), q = h1(rnd * 7.1 + 0.3);
  vec2 dl = vec2(d.x * c + d.y * s, d.y * c - d.x * s);      // away from the blast, seen from the building
  float spread = clamp(0.32 * H, 0.0022, 0.0075), high = min(0.0007 + iSize.y * (0.07 + 0.1 * q), 0.0055) * mix(0.75, 1.0, severe) * (1.0 - 0.45 * uLand.w);
  vec2 p; float y;
  if (aPart.x < 0.5) {
    float i = aPart.y, a = i / 5.0, low = mix(h1(rnd * 53.0 + floor(a)), h1(rnd * 53.0 + mod(floor(a) + 1.0, 8.0)), smoothstep(0.0, 1.0, fract(a))), corner = mod(i, 10.0) == 0.0 ? 1.0 : 0.0;
    float stand = mix(0.8, 0.48, severe) * mix(1.0, 0.6, smoothstep(0.8, 0.15, r / max(uZone[1], 1e-4))) * (0.6 + 0.8 * q) * mix(1.0, 0.6, smoothstep(0.03, 0.12, H));
    float top = H * stand * (0.25 + 1.15 * low + 0.24 * (h1(rnd * 17.0 + i) - 0.5) + 0.1 * corner) * mix(0.6, 1.3, smoothstep(-0.7, 0.7, dot(position.xz * 1.4, dl)));
    top = min(top, min(H, 0.024)) * (1.0 - 0.7 * uLand.w); if (uObsOn > 0.0) top = min(top, mix(0.2 * iMisc.z + 0.002, H, smoothstep(0.006, 0.014, distance(iPos + vec2(position.x * iSize.x * c - position.z * iSize.z * s, position.x * iSize.x * s + position.z * iSize.z * c), uObsP))));      // whoever fell with the building still looks out over it
    high_ = mix(H, max(top, 0.0003), k); y = position.y > 0.5 ? high_ : -0.004; p = position.xz * iSize.xz; wall = vec2(abs(normal.x) > 0.5 ? p.y : p.x, y); if (aPart.z > 0.5) p = sign(p) * min(abs(p), half_ - 0.00042); nrm = normal;
  } else if (aPart.x < 1.5) {
    p = position.xz * (half_ + spread); y = heapAt(p, half_, spread, high, rnd); vec2 a = abs(p) - half_; y = mix(max(a.x, a.y) < 0.0 ? H : y, y, k); wall = p;
  } else {
    float id = aPart.y, a = h1(rnd * 31.0 + id * 1.7), b = h1(rnd * 67.0 + id * 2.3), e = h1(rnd * 11.0 + id * 3.1), f = h1(rnd * 23.0 + id * 4.7), tilt = (e - 0.5) * 0.9; bool solid_ = iMisc.z > 0.012; vec3 size;
    p = (vec2(a, b) * 2.0 - 1.0) * (half_ + spread * 0.55); float lift = 0.2;
    if (id < 4.5) size = solid_ ? vec3(0.0028 + 0.0036 * e, 0.00024, 0.002 + 0.0022 * f) : vec3(0.0018 + 0.0022 * e, 0.00011, 0.0008 + 0.0016 * f);      // pieces of floor or roof
    else if (id < 8.5) { size = vec3(0.0024 + 0.0034 * e, 0.0002, 0.0002); tilt *= 0.9; }      // beams
    else { size = vec3(0.0005 + 0.0011 * e * e) * vec3(1.0, 0.7, 0.8 + 0.5 * f); tilt = e * 3.0; lift = 0.3; }      // blocks
    size.xz = min(size.xz, half_ * 1.3); float turn = f * 6.283; vec3 o = position * size;
    if (id > 12.5 && house && f < 0.45) { p = (vec2(a, b) - 0.5) * half_; size = vec3(0.0009, iSize.y * (0.45 + 0.4 * e) * (1.0 - 0.8 * uLand.w), 0.0007); o = position * size; tilt = (e - 0.5) * 0.08; lift = 0.0; o.y += size.y * 0.5; }      // now and then a chimney is all that stands
    float ct = cos(tilt), st = sin(tilt), cy = cos(turn), sy = sin(turn); mat3 m = mat3(cy, 0.0, sy, 0.0, 1.0, 0.0, -sy, 0.0, cy) * mat3(ct, st, 0.0, -st, ct, 0.0, 0.0, 0.0, 1.0);
    wall = position.xz * size.xz + position.y * size.y; o = m * o; nrm = m * normal; y = heapAt(p, half_, spread, high, rnd) + (lift > 0.0 ? lift * size.x * abs(st) + size.y * 0.3 : -0.0008) + o.y + (1.0 - k) * H * 0.4; p += o.xz;
  }
  vec2 g = vec2(p.x * c - p.y * s, p.x * s + p.y * c), at = abs(p) - half_; nrm = vec3(nrm.x * c - nrm.z * s, nrm.y, nrm.x * s + nrm.z * c);
  float base = max(iMisc.x, 0.0) * uExag, out_ = smoothstep(0.0, spread * 0.8, max(at.x, at.y)); if (aPart.x > 0.5 && out_ > 0.0) base = mix(base, max(baseHeight(iPos + g), 0.0) * uExag, out_);      // rubble that rolled out lies on the street
  return onSphere(iPos + g, base + y);
}`;
export const ruinVert = SURFACE + RUIN_BODY + /* glsl */`
uniform mat4 projectionMatrix, viewMatrix; uniform vec3 cameraPosition;
out vec3 vW, vN, vRel; out vec2 vWall; out float vTop; flat out float vRnd, vH, vKind, vId; flat out vec2 vC, vPart; flat out vec3 vFace;
void main(){
  float shown; vW = ruin(vN, vWall, vRnd, shown, vTop); vRel = vW - cameraPosition; bool side = abs(normal.x) > 0.5; vFace = vec3(side ? vec2(-sin(iAng), cos(iAng)) : vec2(cos(iAng), sin(iAng)), side ? iSize.z : iSize.x);
  vC = iPos; vH = iMisc.z; vKind = iMisc.w; vPart = aPart.xz; vId = aPart.y; gl_Position = shown > 0.5 ? projectionMatrix * viewMatrix * vec4(vW, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const ruinShadowVert = SURFACE + RUIN_BODY + BEND + /* glsl */`
uniform mat4 uShadowM;
void main(){ float a, b, shown; vec3 n; vec2 w; vec3 q = ruin(n, w, a, shown, b); gl_Position = shown > 0.5 ? bent(uShadowM * vec4(q, 1.0)) : vec4(2.0, 2.0, 2.0, 1.0); }`;
export const ruinFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + FACADE + /* glsl */`
uniform sampler2D uN; uniform vec3 cameraPosition; uniform float uMesh; uniform vec4 uLand;
in vec3 vW, vN, vRel; in vec2 vWall; in float vTop; flat in float vRnd, vH, vKind, vId; flat in vec2 vC, vPart; flat in vec3 vFace;
out vec4 outColor;
float h1(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
vec2 h2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
/** Stones: x a number for each, y how deep the gap beside it is, zw which way it leans. */
vec4 stones(vec2 p){
  vec2 i = floor(p), f = p - i; float d1 = 9.0, d2 = 9.0; vec2 id = i;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = g + h2(i + g) * 0.9 - f; float d = max(abs(o.x) * 0.9 + abs(o.y) * 0.35, abs(o.y)); if (d < d1) { d2 = d1; d1 = d; id = i + g; } else d2 = min(d2, d); }
  return vec4(h1(id), smoothstep(0.16, 0.02, d2 - d1), h2(id + 7.3) - 0.5);
}
void main(){
  vec3 v = normalize(-vRel), n = vPart.x > 0.5 && vPart.x < 1.5 ? normalize(cross(dFdx(vRel), dFdy(vRel))) : normalize(vN); if (vPart.x > 0.5 && vPart.x < 1.5 && n.y < 0.0) n = -n;
  float glass, pk, hue; vec3 wallC = wallPaint(vRnd, vH, glass, pk, hue); bool house = vKind >= 1.0; if (house) wallC = mix(vec3(0.5, 0.45, 0.38), vec3(0.4, 0.33, 0.26), fract(vRnd * 7.3));
  float r = length(vC), burn = uIgnite > 0.0 ? 1.0 - smoothstep(0.6, 1.0, r / uIgnite) : 0.0, fire = burn * uFire, soot = burn * max(uFire, uLand.z), ao = 1.0, dusty = 0.42, glow = 0.0, old = step(vH, 0.024) * step(glass, 0.5);
  vec3 brickC = mix(vec3(0.27, 0.125, 0.08), vec3(0.34, 0.2, 0.13), fract(vRnd * 3.7)), concrete = vec3(0.27, 0.26, 0.24), core = mix(concrete, brickC, old), alb; vec2 m = vWall * 1000.0;
  if (vPart.x < 0.5) {
    float low = !house && vH > 0.009 ? 0.0042 : 0.0, upper = (house ? 0.6 * (vH * 1.12 + 0.0012) : vH) - low; bool shop; vec2 cell, open, unit = bays(vRnd, fract(vKind), glass, pk, low, upper, vFace.z, vWall, shop, cell, open), fw = fwidth(vWall) / unit;
    float far = smoothstep(0.12, 0.4, max(fw.x, fw.y)), flake = texture(uN, vWall * 45.0 + vRnd).g * 0.65 + texture(uN, vWall * 190.0).b * 0.35, id = h1(floor(cell) + vRnd * 311.0);
    vec2 S = unit * 1000.0, c = fract(cell) - 0.5, p = c * S, hi = min(open * S, S * 0.5 - 0.03), lo = -hi; if (shop && mod(floor(cell.x), 3.0) == 1.0) lo.y = -S.y * 0.5;
    // Nothing hangs over an opening unless enough wall is left above it, so piers stand up like teeth
    bool windows = vWall.y > 0.0 && (!house || vWall.y < upper); if (windows && abs(p.x) < hi.x && p.y > lo.y && (vTop - vWall.y) * 1000.0 + p.y - hi.y < min(0.6, S.y * 0.5 - hi.y) * 0.98 && max(fw.x, fw.y) < 0.6) discard;
    // Bricks where the plaster has come off
    vec2 br = m / vec2(0.26, 0.085); br.x += 0.5 * mod(floor(br.y), 2.0); vec2 fb = fwidth(m) / vec2(0.26, 0.085), mb = abs(fract(br) - 0.5); float seen = 1.0 - smoothstep(0.35, 0.9, max(fb.x, fb.y));
    core *= mix(1.0, (0.7 + 0.6 * h1(floor(br))) * (1.0 + 0.5 * max(smoothstep(0.44, 0.48, mb.x), smoothstep(0.36, 0.44, mb.y))), seen * old);
    vec3 paper = id < 0.25 ? vec3(0.5, 0.43, 0.3) : id < 0.45 ? vec3(0.5, 0.49, 0.45) : id < 0.65 ? vec3(0.33, 0.41, 0.4) : id < 0.82 ? vec3(0.47, 0.31, 0.25) : vec3(0.42, 0.45, 0.34); if (shop) paper = vec3(0.45);
    alb = mix(vPart.y > 0.5 ? paper : wallC, core, smoothstep(0.47, 0.56, flake)); alb *= 0.75 + 0.5 * flake;
    if (vPart.y > 0.5) { float edge = abs(abs(c.y) - 0.5) * unit.y * 1000.0; alb = mix(alb, vec3(0.07, 0.058, 0.05), (1.0 - smoothstep(0.1, 0.16, edge)) * mix(0.8, 0.25, step(0.4, fract(m.x / 0.6)))); }      // where the floors were let into the wall
    if (n.y > 0.5) { alb = core * (0.7 + 0.6 * flake); dusty = 0.55; }
    else if (windows) {
      // Openings go right through: at a slant one sees the thickness of the wall first
      vec3 rd = vec3(dot(-v.xz, vFace.xy), -v.y, max(dot(v, n), 0.05)); vec2 e = min(p - lo, hi - p), g = p + rd.xy / rd.z * 0.42, eg = min(g - lo, hi - g); float ragged = 0.12 * (flake - 0.5), hole = step(ragged, min(e.x, e.y)), through = hole * step(0.0, min(eg.x, eg.y));
      if (far < 0.5 && through > 0.5) discard; alb = mix(alb, core * (eg.y < eg.x ? (g.y > 0.0 ? 0.4 : 1.1) : 0.65), hole * (1.0 - far)); alb = mix(alb, vec3(0.03), 4.0 * open.x * open.y * 0.6 * far);
      alb *= 1.0 - 0.75 * soot * step(abs(p.x), hi.x * 1.15) * step(hi.y, p.y) * step(0.35, id);      // soot above the openings
    }
    alb *= 1.0 - 0.45 * soot * smoothstep(0.35, 0.65, texture(uN, vWall * 17.0).g); ao = vPart.y > 0.5 ? 0.6 : 0.5 + 0.5 * smoothstep(0.0, 0.003, vWall.y);
  } else if (vPart.x < 1.5) {
    float px = max(fwidth(m.x), fwidth(m.y)), a = 1.0 - smoothstep(0.25, 0.7, px / 0.55), b = 1.0 - smoothstep(0.25, 0.7, px / 0.17); vec2 bend = (texture(uN, vW.xz * 210.0).rg - 0.5) * 0.7; vec4 big = stones(m / 0.62 + bend + vRnd * 40.0), small = stones(m / 0.14 + bend * 2.0 + vRnd * 90.0); float large = step(0.8, big.x) * a, pick = mix(small.x, big.x * 3.0 - 2.4, large);
    vec3 mixed = pick < 0.42 ? brickC * (0.75 + 1.1 * pick) : pick < 0.72 ? concrete * (0.55 + 0.9 * pick) : pick < 0.9 ? mix(wallC, concrete, 0.35) : vec3(0.1, 0.07, 0.045); mixed = mix(mixed, mix(concrete, brickC * 1.1, 0.5 * old + 0.15), 0.35); float mean = texture(uN, vW.xz * 87.0).b * 0.6 + texture(uN, vW.zx * 31.0).g * 0.4;
    alb = mix(mix(core, concrete, 0.5) * (0.4 + 0.9 * mean), mixed * (0.7 + 0.6 * mean), max(b, large)); vec2 lean = mix(small.zw * b, big.zw, large) + bend * 0.8; float gap = mix(small.y * b, big.y * a, large);
    n = normalize(n + vec3(lean.x, 0.0, lean.y) * 1.5); alb *= 1.0 - 0.85 * gap; ao = (0.45 + 0.4 * n.y) * (1.0 - 0.5 * gap); glow = gap; alb *= 1.0 - 0.6 * soot * smoothstep(0.3, 0.6, texture(uN, vW.xz * 90.0).g);
  } else {
    float k = h1(vec2(vId, vRnd * 57.0)), grain = texture(uN, vWall * 160.0 + k).g; bool beam = vId > 4.5 && vId < 8.5;
    alb = (beam ? (old > 0.5 ? vec3(0.13, 0.085, 0.055) : vec3(0.15, 0.1, 0.08)) : vId < 4.5 ? (old > 0.5 ? vec3(0.24, 0.12, 0.08) : concrete * 1.05) : k < 0.5 ? core : mix(wallC, concrete, 0.4)) * (0.65 + 0.7 * grain); if (vId < 4.5 && old > 0.5) alb *= 0.7 + 0.5 * smoothstep(0.2, 0.5, abs(fract(m.x / 0.3) - 0.5)); alb *= 1.0 - 0.5 * soot;
  }
  float dirt = texture(uN, vW.xz * 23.0).g; alb = mix(alb, vec3(0.2, 0.18, 0.155) * (0.6 + 0.8 * dirt), dusty * (0.45 + 0.55 * max(n.y, 0.0)) * (1.0 - 0.5 * soot));      // dust over everything
  if (uLand.y > 0.0) alb = mix(alb, vec3(0.045, 0.068, 0.024) * (0.6 + 0.8 * dirt), smoothstep(0.1, 0.7, uLand.y) * (0.45 + 0.5 * max(n.y, 0.0)));
  float ndl = max(dot(n, uSun), 0.0), sh = ndl > 0.0 ? sunShadow(vW, normalize(vN), 1.0) : 1.0, day = smoothstep(-0.14, 0.35, uSun.y);
  vec3 sun = sunTint(uSun.y) * 3.1 * sh * (1.0 - 0.75 * uDust), sky = vec3(0.24, 0.36, 0.56) * (0.65 + 0.35 * n.y) * ao * (1.0 - 0.6 * uDust) * day, col = alb * (sun * ndl + sky + moonLight(n) + flashLight(vW, n));
  if (fire > 0.0) {      // embers between the stones and flames licking over the heap
    float where_ = step(0.45, fract(vRnd * 17.0)) * smoothstep(0.5, 0.72, texture(uN, vC * 40.0 + vW.xz * 60.0).g), lick = texture(uN, vW.xz * 45.0 + vec2(0.0, vW.y * 30.0 - uTime * 0.35)).g;
    col += vec3(3.2, 0.8, 0.1) * fire * where_ * (glow * glow * 0.5 * smoothstep(0.45, 0.7, lick) + smoothstep(0.62, 0.85, lick) * (vPart.x < 0.5 ? 0.12 : 0.35));
  }
  outColor = vec4(mix(col, vec3(0.75, 0.85, 0.9) * 0.5, uMesh * 0.25), 1.0);
}`;

export const asteroidVert = /* glsl */`
out vec3 vN, vO, vW;
void main(){ vO = position; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const asteroidFrag = /* glsl */`
precision highp float; precision highp sampler3D;
uniform sampler3D uVol; uniform vec3 uSun, uHeadng; uniform float uHeat, uTime, uMesh; uniform vec3 uTintA, uTintB; uniform float uMetal, uIce, uSpace; uniform mat3 uRot;
in vec3 vN, vO, vW; out vec4 outColor;
float bump(vec3 p){ return texture(uVol, p * 0.55).r * 0.6 + texture(uVol, p * 1.7).g * 0.3 + texture(uVol, p * 5.0).r * 0.14; }
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  float b = bump(vO), e = 0.02;
  vec3 gr = vec3(bump(vO + vec3(e, 0.0, 0.0)), bump(vO + vec3(0.0, e, 0.0)), bump(vO + vec3(0.0, 0.0, e))) - b;
  gr = uRot * gr / e; gr -= n * dot(gr, n);
  n = normalize(n - gr * 0.16);
  float t = smoothstep(0.35, 0.65, texture(uVol, vO * 0.31 + 0.2).r);
  vec3 alb = mix(uTintA, uTintB, t) * (0.55 + 0.9 * b);
  alb = mix(alb, vec3(0.62, 0.7, 0.76), uIce * smoothstep(0.58, 0.68, texture(uVol, vO * 0.8 + 0.6).g));
  float ndl = max(dot(n, uSun), 0.0);
  vec3 hv = normalize(v + uSun);
  float spec = pow(max(dot(n, hv), 0.0), mix(14.0, 46.0, uMetal)) * mix(0.05, 1.3, uMetal);
  float day = max(uSpace, smoothstep(-0.1, 0.2, uSun.y));
  vec3 col = alb * ((vec3(1.0, 0.93, 0.84) * 3.3 * ndl + (vec3(0.09, 0.13, 0.2) * (0.7 + 0.5 * n.y) + vec3(0.10, 0.085, 0.07) * max(0.0, -n.y)) * (1.0 - 0.8 * uSpace)) * day
    + (1.0 - day) * (vec3(0.16, 0.2, 0.3) * max(dot(n, vec3(0.42, 0.78, -0.46)), 0.0) + vec3(0.16, 0.09, 0.045) * max(0.0, -n.y)));
  ndl *= day;
  col += spec * ndl * mix(vec3(1.0), alb * 11.0, uMetal);
  col += day * uMetal * alb * vec3(0.5, 0.65, 0.85) * (0.3 + 0.7 * pow(1.0 - max(dot(n, v), 0.0), 3.0));
  float lead = smoothstep(-0.35, 0.95, dot(normalize(vN), uHeadng));
  float cracks = smoothstep(0.35, 0.75, b + lead * 0.35);
  col = mix(col, alb * 0.2, uHeat * 0.6);
  col += uHeat * (vec3(9.0, 2.6, 0.5) * pow(lead, 2.2) * (0.45 + cracks) + vec3(16.0, 11.0, 6.0) * pow(lead, 7.0));
  col += uHeat * vec3(3.0, 0.9, 0.25) * pow(1.0 - max(dot(n, v), 0.0), 2.5) * (0.25 + lead);
  outColor = vec4(col, 1.0);
}`;

/** Glowing wake, a camera-facing ribbon from the rock back up its path. */
export const trailVert = /* glsl */`
uniform vec3 uA, uB; uniform float uW, uMinPx, uPixK; in vec2 aQ; out vec2 vQ;
void main(){
  vec3 a = (viewMatrix * vec4(uA, 1.0)).xyz, b = (viewMatrix * vec4(uB, 1.0)).xyz;
  vec3 ax = normalize(b - a), p = mix(a, b, aQ.x) - ax * uW * 1.6 * (1.0 - aQ.x);
  vec3 side = normalize(cross(ax, normalize(-p)));
  float w = max(uW * mix(1.5, 0.8, aQ.x), length(p) * uPixK * uMinPx);
  vQ = aQ; gl_Position = projectionMatrix * vec4(p + side * w * aQ.y, 1.0);
}`;
export const trailFrag = /* glsl */`
precision highp float; uniform sampler2D uN; uniform float uGlow, uTime, uLen; in vec2 vQ; out vec4 outColor;
void main(){
  float n = texture(uN, vec2(vQ.x * uLen * 0.06 - uTime * 0.9, vQ.y * 0.11)).g, m = texture(uN, vec2(vQ.x * uLen * 0.2 - uTime * 1.7, vQ.y * 0.3 + 0.4)).b;
  float y = abs(vQ.y) * (1.0 + 0.5 * (n - 0.5));
  float nose = smoothstep(0.0, 0.012, vQ.x);
  float core = exp(-y * y * 26.0) * exp(-vQ.x * 5.0), body = exp(-y * y * 5.0) * exp(-vQ.x * 3.2) * (0.35 + 0.9 * n * m * 2.0);
  float a = smoothstep(1.0, 0.6, abs(vQ.y));
  outColor = vec4((vec3(14.0, 11.0, 8.0) * core + vec3(4.2, 1.5, 0.45) * body) * uGlow * a * nose, 1.0);
}`;

/** Ejecta: closed-form ballistic arcs, so the timeline can be scrubbed freely. */
export const ejectaVert = /* glsl */`
#define R 6371.0
uniform float uT, uRc, uTc, uPx, uFloor, uSpread; uniform vec3 uSun; uniform vec4 uTint; in vec4 aSeed; out vec4 vC; out float vK;
void main(){
  float t0 = uTc * 0.75 * aSeed.y * aSeed.y, t = uT - t0;
  float a = aSeed.x * 6.2831853, land = uRc * (1.15 + uSpread * pow(aSeed.z, 5.0) * 9.0 + 2.2 * aSeed.z);
  a += 0.12 * sin(a * 9.0) + 0.05 * sin(a * 23.0);
  float r0 = uRc * mix(0.35, 0.95, aSeed.y), span = max(land - r0, uRc * 0.1), g = 0.00981;
  float tilt = 0.9 + 0.35 * aSeed.w, v = sqrt(g * span / sin(2.0 * tilt));
  float tf = 2.0 * v * sin(tilt) / g, tt = clamp(t, 0.0, tf);
  float r = r0 + v * cos(tilt) * tt, y = v * sin(tilt) * tt - 0.5 * g * tt * tt - r * r / (2.0 * R) + uFloor;
  vec4 mv = viewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0);
  gl_Position = projectionMatrix * mv;
  float alive = step(0.0, t) * step(t, tf);
  float big = pow(fract(aSeed.w * 17.3), 9.0);
  float size = uRc * (0.005 + 0.03 * big) * uPx / max(-mv.z, 1e-3);
  float hot = exp(-t / (uTc * 0.7 + 2.0)) * (1.0 - aSeed.z * 0.5);
  vC = vec4(mix(uTint.rgb * (0.5 + aSeed.w) * mix(0.12, 1.0, smoothstep(-0.1, 0.25, uSun.y)), vec3(5.0, 1.5, 0.3), hot * uTint.a), alive * min(1.0, size));
  vK = big;
  gl_PointSize = clamp(size, 1.0, 40.0) * alive;
  if (alive < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const ejectaFrag = /* glsl */`
precision highp float; in vec4 vC; in float vK; out vec4 outColor;
void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard;
  outColor = vec4(vC.rgb * (1.0 - 0.45 * (q.y + 0.4 * q.x)), vC.a * (1.0 - smoothstep(0.55, 1.0, d))); }`;

export const domeVert = /* glsl */`
uniform float uRad, uY; out vec3 vN, vW;
void main(){ vN = position; vW = position * uRad + vec3(0.0, uY, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
export const domeFrag = /* glsl */`
precision highp float; uniform float uA; in vec3 vN, vW; out vec4 outColor;
void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW)));
  outColor = vec4(vec3(0.85, 0.93, 1.0), uA * (pow(f, 7.0) * 0.8 + pow(f, 2.0) * 0.05) * smoothstep(-0.02, 0.05, vN.y)); }`;

/** A few thousand trees where the satellite sees green; the blast lays them down pointing outwards. */
/** Where each tree stands, how big it is and what has happened to it. `near`: the detailed ones around someone on the ground, shapes from trees.js. */
const treeBody = near => /* glsl */`
uniform float uNear, uGust, uTime, uSway; uniform sampler2D uC0, uSt; uniform vec4 uStC; uniform vec3 uTreeC; uniform float uShockR, uTrees, uIgnite, uFire, uCityOn, uZone[5], uObsOn; uniform vec2 uObsP;
in vec3 position; in vec3 normal; ${near ? 'in vec4 aLeaf;' : 'in float aPart;'} in vec4 iT;
vec3 tree(out vec3 nrm, out vec3 tint, out float burnt){
  float a = iT.y * 6.2831853; vec2 p = uTreeC.xy + uTreeC.z * pow(iT.x, 0.62) * vec2(cos(a), sin(a)), q = p - uP0;
  vec3 c = textureLod(uC0, 0.5 + q / 32.0, 0.0).rgb; float l = dot(c, vec3(0.3, 0.6, 0.1));
  float green = smoothstep(0.02, 0.14, (c.g - max(c.r, c.b * 0.9)) / (l + 0.004)) * smoothstep(0.16, 0.08, l);
  vec2 sq = (p - uStC.xy) / (2.0 * uStC.z);
  if (uStC.w > 0.5 && max(abs(sq.x), abs(sq.y)) < 0.48) { vec3 s = textureLod(uSt, 0.5 + sq, 0.0).rgb; green = max(max(green, s.g * 0.9) * step(s.r, 0.12), step(0.1, s.r) * step(s.r, 0.34) * step(iT.w, 0.45)); if (s.r < 0.05 && iT.w < 0.5) green = max(green, smoothstep(0.52, 0.6, textureLod(uN, p * 8.7 + 0.31, 0.0).g * 0.6 + textureLod(uN, p * 27.0, 0.0).b * 0.4)); }      // and along the pavements
  float r = length(p), x = uLand.y > 0.0 ? craterX(p) : craterNear(p), young = 0.0;
  if (uLand.y > 0.0) {      // seedlings come up where trees fell, and over rubble and ruins if it rains enough
    young = smoothstep(iT.z * 0.55, iT.z * 0.55 + 0.4, uLand.y * (0.55 + 0.45 * smoothstep(0.4, 3.0, x)));
    if (r < uZone[1] || x < 2.6) green = max(green * step(uZone[1], r), step(0.35 + 0.65 * iT.w, uLake.z * uLand.y) * (x > 0.72 && x < 0.98 ? 0.0 : 1.0));
  }
  float keep = step(0.35 + 0.3 * iT.w, green) * step(textureLod(uWater, 0.5 + q / 32.0, 0.0).r, 0.3) * uCityOn * uPatch.x * (young > 0.0 ? 1.0 : step(1.3, x));
  float size = mix(0.006, 0.017, iT.z) * keep; vec2 d = p / max(r, 1e-5);
  float down = r < uTrees && uShockR > 0.0 ? smoothstep(0.0, 0.12, uShockR - r - iT.w * 0.05) * step(iT.w, 1.15 - 0.6 * r / uTrees) : 0.0; if (down > 0.0 && young > 0.0) { size *= young; down = 0.0; } float ang = down * 1.45;
  float fir = step(fract(iT.w * 7.0), 0.33), t = position.y;
${near ? `
  float yaw = iT.w * 97.0, cy = cos(yaw), sy = sin(yaw), wide = mix(0.88 + 0.3 * fract(iT.w * 13.0), 0.85 + 0.25 * fract(iT.w * 13.0), fir); mat2 turn = mat2(cy, sy, -sy, cy);
  vec3 v = vec3(turn * (position.xz * wide), t).xzy; nrm = normalize(vec3(turn * normal.xz, normal.y).xzy); keep *= step(iT.x, uNear);` : `
  // The mesh is a unit tube: a third become conifers, the rest broad crowns, each a little lopsided
  float k = (t - 0.6) / 0.42, bump = 0.8 + 0.4 * fract(sin(dot(position.xz, vec2(31.7, 17.3)) + iT.w * 91.0 + t * 7.0) * 437.5);
  float rad = aPart > 0.5 ? 0.035 : mix(0.46 * sqrt(max(0.0, 1.0 - k * k)), 0.24 * (1.0 - t) * 1.15, fir) * bump, slope = aPart > 0.5 ? 0.0 : mix(k * 1.1, 0.35, fir);
  vec3 v = vec3(position.x * rad, t, position.z * rad); nrm = normalize(vec3(position.x, slope + 0.001, position.z));
  keep *= step(uNear, iT.x);      // these are drawn in detail instead`}
  v *= size * mix(0.85, 1.15, fir);
  // A breath of wind, and the blast when it comes
  float gust = uGust * (0.8 + 0.4 * sin(uTime * 9.0 + iT.w * 40.0)), up = max(t, 0.0);
  v.xz += size * up * up * (vec2(sin(uTime * 1.1 + iT.w * 60.0 + p.x * 9.0), cos(uTime * 0.9 + iT.w * 37.0)) * 0.012 * uSway + d * 0.34 * min(gust, 1.4) * (1.0 - down));
  float h = v.y; vec2 xz = v.xz + d * h * sin(ang); v.y = h * cos(ang) + 0.0004;
  burnt = uIgnite > 0.0 && young == 0.0 ? max(uFire, uLand.z) * smoothstep(1.0, 0.75, r / uIgnite) : 0.0; float floor_ = max(baseHeight(p), 0.0) * uExag;
  if (uObsOn > 0.0) keep *= step(uLand.y > 0.0 ? 0.035 : 0.02, distance(p, uObsP));   // nobody stands with their face in a tree, and the rim keeps its view
  if (uLand.y > 0.0 && x < 9.0) { float w, y; floor_ = surfaceHeight(p, w, y); keep *= step(w, 0.5); }
  tint = mix(mix(mix(vec3(0.045, 0.075, 0.022), vec3(0.02, 0.043, 0.02), fir) * (0.75 + 0.6 * fract(iT.w * 23.0)) + min(c, vec3(0.05)) * 0.5, vec3(0.09, 0.06, 0.04), ${near ? 'step(aLeaf.w, 0.5)' : 'aPart'}), vec3(0.012), burnt) * (0.75 + 0.5 * iT.w) * mix(0.6, 1.15, up);
  return onSphere(p + xz, floor_ + v.y) - (keep < 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(0.0));
}`;
/** Reads the land back for JavaScript: height to a millimetre in rgb, distance in crater radii (0.8 to 1.2) in alpha, 0 where there is water. */
export const surveyFrag = `precision highp float;` + SURFACE + /* glsl */`
uniform vec4 uGrid; out vec4 outColor;   // first bearing, step, first distance, step
void main(){
  vec2 i = floor(gl_FragCoord.xy); float a = uGrid.x + i.x * uGrid.y, wet, x, z = surfaceHeight((uGrid.z + i.y * uGrid.w) * vec2(cos(a), sin(a)), wet, x);
  float q = floor(clamp((z + 1.0) / 16.0, 0.0, 1.0) * 16777215.0 + 0.5);
  outColor = vec4(floor(q / 65536.0), mod(floor(q / 256.0), 256.0), mod(q, 256.0), wet > 0.5 ? 0.0 : clamp((x - 0.8) / 0.4, 0.0, 1.0) * 255.0) / 255.0;
}`;
export const treeVert = SURFACE + treeBody(false) + /* glsl */`
uniform mat4 projectionMatrix, viewMatrix; out vec3 vW, vN, vT;
void main(){ float b; vW = tree(vN, vT, b); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
export const treeShadowVert = SURFACE + treeBody(false) + BEND + /* glsl */`
uniform mat4 uShadowM; void main(){ vec3 n, t; float b; gl_Position = bent(uShadowM * vec4(tree(n, t, b), 1.0)); }`;
export const nearTreeVert = SURFACE + treeBody(true) + /* glsl */`
uniform mat4 projectionMatrix, viewMatrix; out vec3 vW, vN, vT; out vec4 vL; out float vBurnt;
void main(){ vW = tree(vN, vT, vBurnt); vL = aLeaf; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
export const nearTreeFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + /* glsl */`
uniform vec3 cameraPosition; uniform sampler2D uN; in vec3 vW, vN, vT; in vec4 vL; in float vBurnt; out vec4 outColor;
vec4 rnd(vec2 p){ vec4 q = fract(p.xyxy * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
/** One loose layer of leaves on a card: x is how far inside a leaf, y its own shade. */
vec2 leaves(vec2 u, float seed, float fine){
  vec2 q = u * fine + seed * 57.0; vec4 k = rnd(floor(q) + 11.0); vec2 c = fract(q) - 0.5 - (k.xy - 0.5) * 0.24; float a = k.z * 6.283; c = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
  return vec2(1.0 - length(c / vec2(0.58, 0.31 * (1.0 - 0.5 * c.x))) - step(k.w, smoothstep(0.55, 1.05, length(u)) * 0.95), k.w);
}
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW), base = vT; float day = smoothstep(-0.14, 0.35, uSun.y), deep = 0.0, through = 0.0;
  if (vL.w > 0.5) {
    vec2 u = vL.xy; float px = length(fwidth(u)), far = smoothstep(0.1, 0.4, px), shade; if (vBurnt > 0.25 && fract(vL.z * 71.0) < vBurnt * 1.4) discard;   // fire leaves bare branches
    if (vL.w < 1.95) {
      float fine = px < 0.02 ? 8.2 : 4.1; vec2 a = leaves(u, vL.z, fine), b = leaves(u.yx * 1.07 + 0.37, vL.z + 0.31, fine);   // smaller leaves within some 20 m if (b.x > a.x) a = b;
      float blur = 0.95 - length(u) - 0.5 * texture(uN, u * 0.21 + vL.z).g; if (mix(a.x, blur, far) < 0.0) discard;
      shade = mix(0.72 + 0.56 * a.y, 1.0, far); deep = fract(vL.w); n = normalize(n + (vec3(a.y, fract(a.y * 7.0), fract(a.y * 13.0)) - 0.5) * 0.9 * (1.0 - far)); through = 1.0;
    } else {
      float s = u.y * 0.5 + 0.5, side = abs(u.x), wide = 0.92 * pow(1.0 - s, 0.7) * smoothstep(-0.03, 0.12, s) + 0.05, twig = abs(fract(s * 9.0 - side * 4.5 + vL.z * 9.0 + 0.5 * texture(uN, u * 0.3 + vL.z).g) - 0.5) * 2.0;
      if (side > wide * mix(0.35 + 0.65 * smoothstep(0.85, 0.35, twig), 0.75, far)) discard;
      shade = mix(0.62 + 0.75 * smoothstep(0.9, 0.2, twig), 0.95, far) * mix(0.55, 1.2, s); deep = 0.35 * (1.0 - s); through = 0.4;
    }
    base *= shade * mix(1.08, 0.4, deep) * mix(vec3(1.0), vec3(1.12, 0.98, 0.75), fract(vL.z * 17.0) * 0.5);
  } else base *= 0.6 + 0.9 * texture(uN, vec2(vL.x * 1.0, vL.y * 0.7) + vW.xz * 0.5).g;
  float lit = sunShadow(vW, n, 1.5), back = pow(max(dot(-v, uSun), 0.0), 3.0) * through * (1.0 - deep) * (1.0 - vBurnt);   // leaves glow against the light
  outColor = vec4(base * (sunTint(uSun.y) * 3.1 * lit * (0.22 + 0.78 * max(dot(n, uSun), 0.0) + back * vec3(0.75, 0.8, 0.3)) + vec3(0.3, 0.42, 0.5) * (0.95 + 0.5 * n.y) * day * mix(1.0, 0.6, deep) + moonLight(n) + flashLight(vW, n)), 1.0); }`;
export const treeFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + /* glsl */`
uniform vec3 cameraPosition; uniform sampler2D uN; in vec3 vW, vN, vT; out vec4 outColor;
void main(){
  // Clumps of leaves up close: ragged rims, lit tufts and dark gaps. Far away it averages out by itself.
  vec3 n = normalize(vN); float d = length(cameraPosition - vW), close = smoothstep(1.2, 0.25, d);
  vec2 q = vec2(vW.x + vW.z * 0.7, vW.y * 1.1 + vW.z * 0.4); float leaf = mix(0.5, texture(uN, q * 34.0).b * 0.55 + texture(uN, q * 105.0).b * 0.45, close);
  if (close > 0.0 && dot(n, normalize(cameraPosition - vW)) < (leaf - 0.32) * 1.1 * close) discard;
  n = normalize(n + vec3(leaf - 0.5, 0.6 * (leaf - 0.5), 0.5 - leaf) * 2.2 * close); float day = smoothstep(-0.14, 0.35, uSun.y);
  outColor = vec4(vT * mix(1.0, 0.35 + 1.3 * leaf, close) * (sunTint(uSun.y) * 3.1 * sunShadow(vW, n, 2.0) * (0.25 + 0.75 * max(dot(n, uSun), 0.0)) + vec3(0.3, 0.42, 0.5) * (0.95 + 0.5 * n.y) * day + moonLight(n) + flashLight(vW, n)), 1.0); }`;

/** Rubble thrown from buildings (uMode 0) and the dust they leave (uMode 1). */
export const rubbleVert = SURFACE + /* glsl */`
uniform float uT, uPx, uMode; uniform vec3 uSun; in vec4 aPos; in vec4 aSeed; in float aAt; out vec4 vC; out float vS;
void main(){
  float t = uT - aAt, r = length(aPos.xy); vec2 d = aPos.xy / max(r, 1e-5), sd = vec2(-d.y, d.x) * (aSeed.x - 0.5);
  vec2 p; float y, size, alpha, day = mix(0.07, 1.0, smoothstep(-0.12, 0.25, uSun.y));
  if (uMode < 0.5) {
    float g = 0.00981, vo = 0.018 + 0.075 * aSeed.y * aSeed.y, vy = 0.008 + 0.034 * aSeed.z, h0 = aPos.z * aSeed.w, tf = (vy + sqrt(vy * vy + 2.0 * g * h0)) / g, tt = clamp(t, 0.0, tf);
    p = aPos.xy + (d + sd) * vo * tt; y = h0 + vy * tt - 0.5 * g * tt * tt; size = 0.0007 + 0.0035 * pow(aSeed.x, 6.0); alpha = step(0.0, t) * step(t, tf);
    vC = vec4(mix(vec3(0.16, 0.13, 0.11), vec3(0.3, 0.27, 0.24), aSeed.w) * 1.3 * day, alpha);
  } else {
    float k = 1.0 - exp(-max(t, 0.0) / 5.0); p = aPos.xy + (d * 0.16 + sd * 0.12) * k; y = aPos.z * 0.35 + 0.05 * k * aSeed.w; size = mix(0.02, 0.05 + 0.1 * aSeed.y, k);
    alpha = step(0.0, t) * smoothstep(0.0, 0.5, t) * exp(-t / (14.0 + 26.0 * aSeed.z)) * 0.5; vC = vec4(vec3(0.42, 0.36, 0.29) * 1.25 * day, alpha);
  }
  vec4 mv = viewMatrix * vec4(onSphere(p, aPos.w * uExag + y), 1.0); gl_Position = projectionMatrix * mv; float px = size * uPx / max(-mv.z, 1e-4);
  vS = aSeed.y; vC.a *= uMode < 0.5 ? min(1.0, px * 1.4) : smoothstep(0.5, 3.0, px) * smoothstep(0.02, 0.12, -mv.z); gl_PointSize = clamp(px, 1.0, 420.0);
  if (vC.a < 0.004 || aPos.w < -1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
/** Smoke columns that lean with the wind. Each point is one puff on an endless climb. */
export const smokeVert = SURFACE + /* glsl */`
uniform float uT, uPx, uFire, uScale, uAge; uniform vec3 uSun; in vec4 aPos; in vec4 aSeed; out vec4 vC; out float vS;
void main(){
  float age = fract(aSeed.x + uAge * (0.7 + 0.6 * aSeed.w)), h = uScale * (3.0 + 6.0 * aSeed.w) * pow(age, 0.8), born = smoothstep(2.0, 40.0, uT);
  vec2 p = aPos.xy + vec2(0.86, -0.5) * h * h / (uScale * 14.0) + (vec2(aSeed.y, aSeed.z) - 0.5) * uScale * (0.15 + age * 1.3);
  float size = uScale * (0.28 + 2.1 * age), day = mix(0.08, 1.0, smoothstep(-0.12, 0.25, uSun.y));
  vec4 mv = viewMatrix * vec4(onSphere(p, aPos.z * uExag + h * born), 1.0); gl_Position = projectionMatrix * mv; float px = size * uPx / max(-mv.z, 1e-4);
  float glow = exp(-age * 60.0) * 0.5;
  vC = vec4(mix(vec3(0.05, 0.045, 0.042), vec3(0.2, 0.19, 0.185), age) * (0.8 + 0.5 * aSeed.y) * day + vec3(2.6, 0.7, 0.12) * glow, uFire * born * smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.3) * 0.55 * smoothstep(0.6, 3.0, px));
  vS = aSeed.z; gl_PointSize = clamp(px, 1.0, 420.0); if (vC.a < 0.004 || aPos.w < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const puffFrag = /* glsl */`
precision highp float; uniform sampler2D uN; uniform float uHard; in vec4 vC; in float vS; out vec4 outColor;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard;
  if (uHard > 0.0) { outColor = vec4(vC.rgb * (1.0 - 0.4 * q.y), vC.a); return; }
  float n = texture(uN, q * 0.16 + vS * 7.0).g * 0.65 + texture(uN, q * 0.42 + vS * 3.0).b * 0.35, a = smoothstep(1.0, 0.15, d + (0.5 - n) * 1.3);
  outColor = vec4(vC.rgb * (0.72 + 0.5 * n - 0.3 * q.y), vC.a * a);
}`;

export const starVert = /* glsl */`
in vec3 aCol; out vec3 vC; uniform float uDpr;
uniform float uDay;
void main(){ vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; vC = aCol * uDay; gl_PointSize = (1.0 + min(2.2, length(aCol) * 1.1)) * uDpr; }`;
export const starFrag = `precision highp float; in vec3 vC; out vec4 o; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; o = vec4(vC * exp(-dot(q, q) * 2.5), 1.0); }`;

export const quadVert = `out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const RAY = CONST + /* glsl */`
uniform sampler2D uDepth; uniform mat4 uInvProj; uniform mat4 uCamW; uniform vec3 uCam;
/** distance along the view ray to whatever was drawn, 1e9 for empty sky */
vec3 viewRay(vec2 uv, out float dist){
  float z = texture(uDepth, uv).r;
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); v.xyz /= v.w;
  vec4 f = uInvProj * vec4(uv * 2.0 - 1.0, 0.0, 1.0); f.xyz /= f.w;
  dist = z >= 1.0 ? 1e9 : length(v.xyz);
  return normalize(mat3(uCamW) * f.xyz);
}
vec2 shell(vec3 o, vec3 d, float hgt){      // sphere of radius R + hgt; written to keep precision near the ground
  float alt = o.y, c = dot(o, o) + 2.0 * R * alt - hgt * (2.0 * R + hgt), b = dot(o, d) + R * d.y, q = b * b - c;
  if (q < 0.0) return vec2(1e9, -1e9);
  q = sqrt(q); return vec2(-b - q, -b + q);
}
float altitude(vec3 p){ return (dot(p, p) + 2.0 * R * p.y) / (length(p + vec3(0.0, R, 0.0)) + R); }
`;

/** Volumetric fireball, rising cap, stem and dust surge. Rendered at reduced resolution. */
export const volumeFrag = /* glsl */`
precision highp float; precision highp sampler3D;` + RAY + /* glsl */`
uniform sampler3D uVol; uniform vec3 uSun; uniform float uTime, uBase, uDust; uniform int uSteps;
uniform vec4 uBound;         // centre height, radius, noise scale, overall density
uniform vec4 uBall;          // height, radius, heat, density
uniform vec4 uCap;           // height, ring radius, tube radius, density
uniform vec4 uStem;          // radius, top, density, heat
uniform vec4 uSurge;         // ring radius, height, width, density
uniform vec3 uSmoke; uniform float uCapHeat;
in vec2 vUv; out vec4 outColor;

float density(vec3 p, out float heat, bool fine){
  float h = altitude(p) - uBase, r = length(p.xz);
  heat = 0.0;
  if (h < -0.02 * uBound.y) return 0.0;
  // Outside every shape, even at its noisiest? Then skip the texture reads.
  bool near = uBall.w > 0.0 && length(vec3(p.x, h - uBall.x, p.z)) < uBall.y * 1.65;
  near = near || (uCap.w > 0.0 && (length(vec2(r - uCap.y, (h - uCap.x) * 1.25)) < uCap.z * 1.9 || length(vec2(r, (h - uCap.x) * 1.9)) < (uCap.y + uCap.z * 0.5) * 1.9));
  near = near || (uStem.z > 0.0 && h < uStem.y && r < uStem.x * 3.9);
  near = near || (uSurge.w > 0.0 && h < uSurge.y * 2.3 && r < uSurge.x + uSurge.z * 2.3);
  if (!near) return 0.0;
  vec3 s = p / uBound.z; float roll = uTime * 0.012;
  vec3 q = vec3(s.x, s.y - roll * 2.0, s.z);
  vec2 n1 = texture(uVol, q * 0.42).rg;
  float n = n1.r * 0.65 + texture(uVol, q * 1.13 + 0.3).r * 0.35;
  float er = n1.g * 0.45;
  if (fine) er += texture(uVol, q * 1.9).g * 0.38 + texture(uVol, q * 5.3).g * 0.26; else er += 0.31;
  float puff = (n - 0.5) * 1.5 + (er - 0.5) * 0.9;
  float d = 0.0;
  if (uBall.w > 0.0) {
    float l = length(vec3(p.x, h - uBall.x, p.z)) / uBall.y;
    float k = smoothstep(0.0, 0.2, 1.0 + puff * 0.62 - l) * uBall.w;
    d = max(d, k); heat = max(heat, k * uBall.z * (1.25 - 0.6 * l + puff * 0.9));
  }
  if (uCap.w > 0.0) {
    vec2 a = vec2(r - uCap.y, (h - uCap.x) * 1.25);
    float l = length(a) / uCap.z;
    float inner = length(vec2(r, (h - uCap.x) * 1.9)) / (uCap.y + uCap.z * 0.5);
    l = min(l, inner);
    float k = smoothstep(0.0, 0.2, 1.0 + puff * 0.8 - l) * uCap.w;
    d = max(d, k); heat = max(heat, k * uCapHeat * (1.0 - l * 0.8 + puff * 1.3));
  }
  if (uStem.z > 0.0 && h < uStem.y) {
    float y = clamp(h / uStem.y, 0.0, 1.0), w = uStem.x * (0.75 + 1.3 * exp(-y * 9.0) + 0.7 * y * y * y);
    float l = r / w;
    float k = smoothstep(0.0, 0.28, 1.0 + puff * 0.85 - l) * uStem.z;
    d = max(d, k); heat = max(heat, k * uStem.w * (1.0 - l + puff) * (1.0 - y * 0.6));
  }
  if (uSurge.w > 0.0) {
    float a = (r - uSurge.x) / uSurge.z, b = h / uSurge.y;
    float l = length(vec2(a, max(b, 0.0)));
    float fill = step(r, uSurge.x) * exp(-b * b * 7.0) * 0.55;
    float k = max(smoothstep(0.0, 0.32, 1.0 + puff * 1.15 - l), fill * smoothstep(0.3, 0.7, n + 0.12)) * uSurge.w;
    d = max(d, k);
  }
  return d;
}
vec3 blackbody(float t){ return vec3(1.0, 0.36, 0.09) * smoothstep(0.02, 0.45, t) * 2.2 + vec3(1.0, 0.68, 0.27) * smoothstep(0.35, 0.95, t) * 3.6 + vec3(1.0, 0.93, 0.82) * smoothstep(0.95, 1.7, t) * 8.0; }
/** Nine start offsets in a repeating 3 x 3 square; the atmosphere pass averages exactly one square, so no pattern is left. */
float dither(vec2 p){ ivec2 i = ivec2(p) % 3; return (float(int[9](2, 7, 6, 9, 5, 1, 4, 3, 8)[i.x + 3 * i.y]) - 0.5) / 9.0; }

void main(){
  float dist; vec3 rd = viewRay(vUv, dist);
  vec3 o = uCam - vec3(0.0, uBound.x, 0.0);
  float b = dot(o, rd), q = b * b - dot(o, o) + uBound.y * uBound.y;
  if (q < 0.0 || uBound.w <= 0.0) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  q = sqrt(q);
  float t0 = max(-b - q, 0.0), t1 = min(-b + q, dist);
  if (t1 <= t0) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float len = t1 - t0, dt = len / float(uSteps), t = t0 + dt * dither(gl_FragCoord.xy);
  float sig = uBound.w * 11.0 / uBound.z, ls = uBound.z * 0.16;
  float mu = dot(rd, uSun), ph = 0.55 + 0.45 * mu * mu + 0.9 * pow(max(mu, 0.0), 8.0);
  float day = smoothstep(-0.12, 0.28, uSun.y + max(uCam.y, 0.0) / 9000.0);
  vec3 sunC = mix(vec3(1.0, 0.5, 0.24), vec3(1.0, 0.88, 0.74), day) * 3.0 * smoothstep(-0.12, 0.1, uSun.y + max(uCam.y, 0.0) / 9000.0) * (1.0 - 0.6 * uDust), acc = vec3(0.0); float T = 1.0, reach = 0.0;
  for (int i = 0; i < uSteps; i++) {
    vec3 p = uCam + rd * t; float ht, hh, d = density(p, ht, true);
    if (d > 0.004) {
      float od = density(p + uSun * ls, hh, false) * 0.8 + density(p + uSun * ls * 2.6, hh, false) * 1.6 + density(p + uSun * ls * 6.0, hh, false) * 2.6;
      float shade = 1.12 * exp(-od * sig * ls * 0.62) + 0.17 * exp(-od * sig * ls * 0.1);
      float a = 1.0 - exp(-d * sig * dt);
      float low = 0.55 + 0.45 * smoothstep(0.0, uBound.z * 0.8, altitude(p) - uBase);
      vec3 c = uSmoke * (sunC * shade * ph + vec3(0.2, 0.27, 0.38) * mix(0.05, 0.8, day) * low) + blackbody(ht) * (0.4 + 0.6 * d);
      acc += c * a * T; reach += t * a * T; T *= 1.0 - a;
      if (T < 0.03) { T = 0.0; break; }
    }
    t += dt;
  }
  // Aerial perspective from the camera to the visible face of the cloud
  float cover = 1.0 - T;
  if (cover > 0.001) {
    float l = reach / cover, h0 = max(altitude(uCam), 0.0), h1 = max(altitude(uCam + rd * l), 0.0), dh = h1 - h0;
    float air = l * (abs(dh) < 0.05 ? exp(-h0 / 8.0) : 8.0 * (exp(-h0 / 8.0) - exp(-h1 / 8.0)) / dh);
    vec3 tr = exp(-vec3(0.0085, 0.0165, 0.034) * air * 0.8);
    acc = acc * tr + cover * vec3(0.5, 0.6, 0.74) * 0.62 * mix(0.015, 1.0, day) * (1.0 - tr) * (1.0 - 0.6 * uDust);
  }
  outColor = vec4(acc, T);
}`;

/** Single-scattering atmosphere over the finished scene, from street level to deep space. */
export const atmoFrag = /* glsl */`
precision highp float;` + RAY + /* glsl */`
uniform sampler2D uScene, uVolume; uniform vec3 uSun; uniform float uDust, uHasVol, uHaze, uNight; uniform vec3 uFlashCol; uniform vec4 uFlashPos;
in vec2 vUv; out vec4 outColor;
const vec3 BR = vec3(0.0058, 0.0135, 0.0331), OZ = vec3(0.002, 0.0045, 0.0002); const float TOP = 90.0;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 sunDepth(float h, float mu){                         
  float c = max(mu, 0.0), k = 1.0 / (c + 0.025 * exp(-11.0 * c));   // Rozenberg air mass
  float sh = mu < 0.0 ? exp(-mu * 34.0) : 1.0;
  return vec2(8.0 * exp(-h / 8.0), 1.2 * exp(-h / 1.2)) * k * sh;
}
void main(){
  vec3 col = texture(uScene, vUv).rgb;
  float dist; vec3 rd = viewRay(vUv, dist);
  vec2 a = shell(uCam, rd, TOP);
  float t0 = max(a.x, 0.0), t1 = min(a.y, dist);
  if (t1 > t0) {
    float near = step(uCam.y, 60.0);
    vec2 g = shell(uCam, rd, 0.0);
    if (dist > 1e8 && g.x > 0.0) t1 = min(t1, g.x);
    const int N = 13; float j = 0.5;
    vec3 od = vec3(0.0), sR = vec3(0.0), sM = vec3(0.0); float bm = 0.0035 * uHaze + 0.012 * uDust;
    float len = t1 - t0, prev = 0.0; vec3 Tr = vec3(1.0);
    // Bunch samples near the camera when it is inside the air
    float pw = uCam.y < 60.0 ? 2.2 : 1.0;
    for (int i = 0; i < N; i++) {
      float e = pow(float(i + 1) / float(N), pw) * len, dt = e - prev, t = t0 + prev + dt * j; prev = e;
      vec3 p = uCam + rd * t; float h = max(altitude(p), 0.0);
      float mu = dot(normalize(p + vec3(0.0, R, 0.0)), uSun);
      float dR = exp(-h / 8.0) * dt, dM = exp(-h / mix(1.2, 14.0, uDust)) * dt;
      vec2 s = sunDepth(h, mu);
      vec3 ext = BR * s.x + OZ * s.x * 1.1 + bm * 1.1 * s.y;
      vec3 tau = BR * dR + bm * 1.1 * dM * mix(vec3(1.0), vec3(0.7, 1.0, 1.5), uDust);
      vec3 at = exp(-(od + tau * 0.5) - ext); od += tau;
      sR += at * dR; sM += at * dM;
    }
    float mu = dot(rd, uSun), pr = 0.0597 * (1.0 + mu * mu), gg = 0.76;
    float pm = 0.1194 * (1.0 - gg * gg) * (1.0 + mu * mu) / ((2.0 + gg * gg) * pow(1.0 + gg * gg - 2.0 * gg * mu, 1.5));
    vec3 ins = mix(9.0, 10.5, near) * (sR * BR * pr + sM * bm * min(pm, 1.2) * mix(vec3(1.0), vec3(0.85, 0.5, 0.28), uDust));
    ins += uNight * near * (1.0 - exp(-od.b * 0.6)) * vec3(0.0045, 0.0066, 0.0115);   // airglow and city light
    vec3 fd = uFlashPos.xyz - uCam;
    ins += uFlashCol * (1.0 - exp(-od.b * 0.5)) * 0.05 * exp(-(1.0 - max(dot(normalize(fd), rd), 0.0)) * 6.0);
    col = col * exp(-od) + ins;
  }
  if (uHasVol > 0.0) {       // average out the ray-march dither
    vec2 e = 1.0 / vec2(textureSize(uVolume, 0)); vec4 v = vec4(0.0);
    for (int i = 0; i < 9; i++) v += texture(uVolume, vUv + e * vec2(i % 3 - 1, i / 3 - 1));
    v /= 9.0; col = col * v.a + v.rgb; }   // brings its own haze
  outColor = vec4(max(col, 0.0), 1.0);
}`;

export const downFrag = /* glsl */`
precision highp float; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst; in vec2 vUv; out vec4 o;
vec3 s(float x, float y){ return min(texture(uT, vUv + vec2(x, y) * uPx).rgb, vec3(40.0)); }
void main(){
  vec3 c = s(0.,0.) * .125 + (s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.)) * .125 + (s(-2.,0.) + s(2.,0.) + s(0.,-2.) + s(0.,2.)) * .0625 + (s(-2.,-2.) + s(2.,-2.) + s(-2.,2.) + s(2.,2.)) * .03125;
  if (uFirst > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.1, 3.0, l); }
  o = vec4(c, 1.0);
}`;
export const upFrag = /* glsl */`
precision highp float; uniform sampler2D uT; uniform vec2 uPx; uniform float uK; in vec2 vUv; out vec4 o;
vec3 s(float x, float y){ return texture(uT, vUv + vec2(x, y) * uPx).rgb; }
void main(){ o = vec4((s(0.,0.) * 4. + (s(-1.,0.) + s(1.,0.) + s(0.,-1.) + s(0.,1.)) * 2. + s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.)) / 16. * uK, 1.0); }`;

export const finalFrag = /* glsl */`
precision highp float; uniform sampler2D uT, uBloom; uniform sampler2D uN; uniform float uExposure, uFlash, uTime, uFade, uGust, uSear, uNight, uAspect; in vec2 vUv; out vec4 o;
vec3 aces(vec3 v){
  v = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0);
}
void main(){
  vec2 c = vUv - 0.5;
  vec3 col = texture(uT, vUv).rgb + texture(uBloom, vUv).rgb * 0.15;
  col *= uExposure * (1.0 + 0.7 * uNight) * (1.0 - 0.35 * dot(c, c));
  if (uGust > 0.0) {        // blast wind: streaming dust and grit
    vec2 q = vec2(c.x * uAspect, c.y); q.y += 0.12; float a = atan(q.y, q.x), l = length(q), open = smoothstep(0.12, 0.75, l);
    float n = mix(0.5, texture(uN, vec2(a * 0.32, l * 0.35 - uTime * 1.7)).g, open) * 0.6 + texture(uN, q * 0.9 + vec2(uTime * 0.9, -uTime * 1.3)).r * 0.6;
    float grit = smoothstep(0.76, 0.86, texture(uN, vec2(a * 1.27, l * 0.8 - uTime * 3.1)).b) * open;
    vec3 dirt = vec3(0.34, 0.27, 0.19) * mix(1.0, 0.16, uNight);
    col = mix(col, dirt * (0.55 + 0.75 * n), clamp(uGust * (0.35 + 0.9 * n), 0.0, 0.97)); col *= 1.0 - 0.5 * grit * min(uGust * 1.5, 1.0);
  }
  if (uSear > 0.0) col += vec3(1.5, 0.55, 0.13) * uSear * (0.25 + 1.6 * dot(c, c));
  col = aces(col);
  col = mix(col, vec3(1.0, 0.985, 0.955), uFlash);
  col = pow(col, vec3(1.0 / 2.2));
  col += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 110.0;
  o = vec4(col * uFade, 1.0);
}`;

/** Cars: one box each. The blast rolls them away from the impact. */
const CAR_PAINT = /* glsl */`
vec3 carPaint(float k){ return k < 0.3 ? vec3(0.55) : k < 0.5 ? vec3(0.03) : k < 0.68 ? vec3(0.2, 0.21, 0.22) : k < 0.8 ? vec3(0.3, 0.03, 0.025) : k < 0.9 ? vec3(0.03, 0.08, 0.24) : vec3(0.5, 0.36, 0.06); }
`;
/** Has the shock knocked over what is light and stands r km from ground zero? */
const HURT = /* glsl */`
float hurt(float r){ return uShockR > 0.0 ? smoothstep(0.0, 0.06 + uShockR * 0.02, uShockR - r) * (1.0 - smoothstep(0.75, 1.1, r / max(uZone[2], 1e-4))) : 0.0; }`;
/** The road under a car: the ground, or the deck of a bridge as `structure` draws it. iDeck comes from traffic.js. */
const CAR_ROAD = SHOCKED + /* glsl */`
in vec4 iCar; in float iSeed; in vec4 iDeck; uniform float uCityOn;` + HURT + /* glsl */`
/** Where the blast leaves a car. On a bridge it only slides along the deck. */
vec2 thrown(float r, float hit){ vec2 d = iCar.xy / max(r, 1e-5) * hit * (0.004 + 0.03 * fract(iSeed * 5.0)); return iCar.xy + (abs(iDeck.w) < 1.0 ? d : iCar.zw * dot(d, iCar.zw)); }
/** Height of the road at p, which is that many km ahead of the car. A car goes down with its bridge, onto the ground or under the water. */
float roadAt(vec2 p, float ahead){
  float low = max(baseHeight(p), 0.0) * uExag; if (iDeck.w == 0.0) return low;
  float on = min(abs(iDeck.w), 1.0), k, severe, broken; shocked(length(iCar.xy), max(abs(iDeck.w) - 1.0, 0.0), k, severe, broken);
  float fall = on < 1.0 ? 0.0 : smoothstep(0.05, 0.7, broken); return mix(low, iDeck.x * uExag + (iDeck.y + iDeck.z * ahead) * uCityOn, on * (1.0 - fall)) - (iDeck.w < 0.0 ? 0.004 * fall : 0.0);
}
`;
export const carVert = SURFACE + CAR_ROAD + /* glsl */`
uniform float uPx, uNight; uniform vec2 uCarOn, uObsP; uniform float uObsOn, uCarNear, uCarMove; out vec3 vN, vW, vO; flat out float vS, vHurt, vLamps;
void main(){
  float r = length(iCar.xy), hit = hurt(r), van = step(0.86, iSeed);
  float keep = uCarOn.x * step(1.1, craterNear(iCar.xy)), base = roadAt(iCar.xy, 0.0), far = length((viewMatrix * vec4(onSphere(iCar.xy, base), 1.0)).xyz), px = far / uPx;
  float grow = max(1.0, mix(0.8, 1.5, uNight) * px / 0.0045); keep *= 1.0 - smoothstep(4.0, mix(5.0, 9.0, uNight), grow); if (uObsOn > 0.0) keep *= step(uCarNear, distance(iCar.xy, uObsP));      // the nearest are drawn by nearCarVert
  vec3 q = position * vec3(0.0044, 0.00145, 0.0018) * mix(vec3(1.0), vec3(1.5, 1.8, 1.15), van); vO = position;
  if (position.y > 0.6 && van < 0.5) q.x = q.x * 0.58 - 0.0003;                     // cabin
  float yaw = hit * (fract(iSeed * 9.0) - 0.5) * 5.0, roll = hit * floor(fract(iSeed * 21.0) * 4.0) * 1.5708, cy = cos(yaw), sy = sin(yaw), cr = cos(roll), sr = sin(roll);
  q.y -= 0.0007; q = vec3(q.x, q.y * cr - q.z * sr, q.y * sr + q.z * cr); q.y += 0.0009; vec2 f = vec2(iCar.z * cy - iCar.w * sy, iCar.z * sy + iCar.w * cy);
  vec3 m = vec3(normal.x, normal.y * cr - normal.z * sr, normal.y * sr + normal.z * cr); vN = vec3(m.x * f.x - m.z * f.y, m.y, m.x * f.y + m.z * f.x);
  vec2 p = thrown(r, hit); q *= grow;
  vW = onSphere(p + vec2(q.x * f.x - q.z * f.y, q.x * f.y + q.z * f.x), base + 0.0004 + q.y); vS = iSeed; vHurt = hit; vLamps = float(gl_InstanceID) < uCarMove ? 1.0 : 0.0;
  gl_Position = keep > 0.02 ? projectionMatrix * viewMatrix * vec4(vW, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const carFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + CAR_PAINT + /* glsl */`
uniform vec2 uCarOn; in vec3 vN, vW, vO; flat in float vS, vHurt, vLamps; out vec4 outColor;
void main(){
  vec3 n = normalize(vN); float k = fract(vS * 13.0), day = smoothstep(-0.14, 0.35, uSun.y), dusk = smoothstep(0.12, -0.02, uSun.y);
  vec3 c = carPaint(k);
  c = mix(c, vec3(0.02, 0.025, 0.03), step(0.55, vO.y) * step(vO.y, 0.93) * step(vS, 0.86)); c = mix(c, vec3(0.05, 0.04, 0.035), vHurt * 0.8);
  vec3 col = c * (sunTint(uSun.y) * 3.1 * sunShadow(vW, n, 0.1) * (1.0 - 0.75 * uDust) * max(dot(n, uSun), 0.0) + vec3(0.24, 0.36, 0.56) * (0.6 + 0.4 * n.y) * day + moonLight(n) + flashLight(vW, n));
  float lamps = dusk * (1.0 - vHurt) * uCarOn.y * vLamps; col += lamps * (vec3(2.6, 2.3, 1.8) * smoothstep(0.2, 0.5, vO.x) + vec3(1.6, 0.05, 0.02) * smoothstep(-0.2, -0.5, vO.x));
  outColor = vec4(col, 1.0);
}`;

/** Cars near someone on the ground: shapes from cars.js, in metres. */
export const nearCarVert = SURFACE + CAR_ROAD + /* glsl */`
in float aPart; uniform vec2 uCarOn; out vec3 vN, vW, vO; flat out float vS, vHurt, vPart, vLamps;
void main(){
  float r = length(iCar.xy), hit = hurt(r);
  float keep = uCarOn.x * step(1.1, craterNear(iCar.xy)), yaw = hit * (fract(iSeed * 9.0) - 0.5) * 5.0, roll = hit * floor(fract(iSeed * 21.0) * 4.0) * 1.5708, cy = cos(yaw), sy = sin(yaw), cr = cos(roll), sr = sin(roll);
  vec3 q = position * 0.001; q.y -= 0.0007; q = vec3(q.x, q.y * cr - q.z * sr, q.y * sr + q.z * cr); q.y += 0.0007 + 0.0002 * hit; vec2 f = vec2(iCar.z * cy - iCar.w * sy, iCar.z * sy + iCar.w * cy);
  vec3 m = vec3(normal.x, normal.y * cr - normal.z * sr, normal.y * sr + normal.z * cr); vN = vec3(m.x * f.x - m.z * f.y, m.y, m.x * f.y + m.z * f.x); vO = position; vPart = aPart; vLamps = 1.0 - step(1.5, iSeed);      // 2 is added to the number of a parked car
  vec2 p = thrown(r, hit); float slope = (roadAt(p + f * 0.0015, 0.0015) - roadAt(p - f * 0.0015, -0.0015)) / 0.003 * (1.0 - hit);
  vW = onSphere(p + vec2(q.x * f.x - q.z * f.y, q.x * f.y + q.z * f.x), roadAt(p, 0.0) + 0.00004 + q.y + q.x * slope); vS = iSeed; vHurt = hit;
  gl_Position = keep > 0.02 ? projectionMatrix * viewMatrix * vec4(vW, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const nearCarFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + CAR_PAINT + /* glsl */`
uniform vec2 uCarOn; uniform float uVan; in vec3 vN, vW, vO; flat in float vS, vHurt, vPart, vLamps; out vec4 outColor;
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float day = smoothstep(-0.14, 0.35, uSun.y), dusk = smoothstep(0.12, -0.02, uSun.y); vec3 c = carPaint(fract(vS * 13.0)); float gloss = 0.5, z = abs(vO.z), nose = mix(2.0, 2.6, uVan);
  bool glass = vPart > 0.5 && vPart < 1.5; vec2 hub = vec2(abs(vO.x - mix(0.02, 0.05, uVan)) - mix(1.34, 1.85, uVan), vO.y - mix(0.32, 0.36, uVan));
  if (glass && uVan < 0.5) glass = !(z > 0.6 && (abs(vO.x + 0.32) < 0.045 || abs(vO.x - 0.42) < 0.03 || vO.y > 1.38));      // pillars and the edge of the roof
  if (uVan > 0.5 && vPart < 0.5 && z > 0.87 && vO.x > 0.55 && vO.x < 1.5 && vO.y > 1.4 && vO.y < 2.0) glass = true;
  if (glass) { c = vec3(0.012, 0.015, 0.018); gloss = 1.0; }
  else if (vPart > 1.5) { float d = length(hub); c = vPart > 2.5 && d < 0.21 ? vec3(0.3) * (0.6 + 0.4 * step(0.35, fract(atan(hub.y, hub.x) * 0.7958))) : vec3(0.014); gloss = 0.05; }
  else {
    if (z > 0.7 && length(hub) < mix(0.4, 0.45, uVan) || vO.y < 0.3) { c = vec3(0.012); gloss = 0.05; }
    c *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.012, min(abs(vO.x + 0.36), abs(vO.x - 0.72)))) * step(0.7, z) * step(0.35, vO.y);      // gaps round the doors
    if (abs(vO.x) > nose && z < 0.42 && vO.y < 0.58) c *= 0.12;
  }
  c = mix(c, vec3(0.05, 0.04, 0.035), vHurt * 0.8); float sh = sunShadow(vW, n, 0.3);
  vec3 sun = sunTint(uSun.y) * 3.1 * sh * (1.0 - 0.75 * uDust), col = c * (sun * max(dot(n, uSun), 0.0) + vec3(0.24, 0.36, 0.56) * (0.6 + 0.4 * n.y) * day + moonLight(n) + flashLight(vW, n));
  vec3 rf = reflect(-v, n), env = mix(vec3(0.12, 0.12, 0.11), mix(vec3(0.5, 0.55, 0.58), vec3(0.13, 0.24, 0.46), smoothstep(0.0, 0.6, rf.y)), smoothstep(-0.1, 0.08, rf.y)) * day * (1.0 - 0.6 * uDust); float fr = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  col += (env * fr + sun * 1.6 * pow(max(dot(rf, uSun), 0.0), 90.0)) * gloss * (1.0 - vHurt);
  if (vPart < 0.5 && abs(vO.x) > nose - 0.05 && z > 0.44 && vO.y > mix(0.52, 0.62, uVan) && vO.y < mix(0.84, 0.95, uVan)) { float on = dusk * (1.0 - vHurt) * uCarOn.y * vLamps; col = vO.x > 0.0 ? col * 0.4 + vec3(0.3) * day + on * vec3(5.0, 4.5, 3.6) : vec3(0.2, 0.012, 0.01) * (0.2 + day) + on * vec3(2.2, 0.06, 0.03); }
  outColor = vec4(col, 1.0);
}`;
/** A piece of a tram (`tramShape` in cars.js), at any distance; far away it grows wider so that it can still be seen. iSeed: 2 and more without headlamps, 4 and more with the pantograph. */
export const tramVert = SURFACE + CAR_ROAD + /* glsl */`
in float aPart; uniform vec2 uCarOn; uniform float uPx, uNight; out vec3 vN, vW, vO; flat out float vHurt, vPart, vRear;
void main(){
  float r = length(iCar.xy), hit = hurt(r), luck = fract(sin(dot(iCar.xy, vec2(127.1, 311.7)) * 9.0) * 437.5), part = floor(aPart + 0.5);
  float keep = uCarOn.x * step(1.1, craterNear(iCar.xy)) * (part > 3.5 ? step(3.5, iSeed) : 1.0), low = roadAt(iCar.xy, 0.0), px = length((viewMatrix * vec4(onSphere(iCar.xy, low), 1.0)).xyz) / uPx;
  float grow = max(1.0, mix(0.9, 1.4, uNight) * px / 0.0025); keep *= 1.0 - smoothstep(6.0, mix(8.0, 11.0, uNight), grow);
  float yaw = hit * (luck - 0.5) * 0.9, roll = hit * (luck > 0.6 ? 1.45 : luck < 0.3 ? -1.45 : 0.06), cy = cos(yaw), sy = sin(yaw), cr = cos(roll), sr = sin(roll);
  vec3 q = position * 0.001 * vec3(1.0, min(grow, 3.0), grow); q.y -= 0.0012; q = vec3(q.x, q.y * cr - q.z * sr, q.y * sr + q.z * cr); q.y += 0.0012; vec2 f = vec2(iCar.z * cy - iCar.w * sy, iCar.z * sy + iCar.w * cy);
  vec3 m = vec3(normal.x, normal.y * cr - normal.z * sr, normal.y * sr + normal.z * cr); vN = vec3(m.x * f.x - m.z * f.y, m.y, m.x * f.y + m.z * f.x); vO = position; vPart = part; vRear = step(1.5, iSeed);
  vec2 p = iCar.xy + (thrown(r, hit) - iCar.xy) * 0.25; float slope = (roadAt(p + f * 0.003, 0.003) - roadAt(p - f * 0.003, -0.003)) / 0.006 * (1.0 - hit);
  vW = onSphere(p + vec2(q.x * f.x - q.z * f.y, q.x * f.y + q.z * f.x), roadAt(p, 0.0) + 0.00006 + q.y + q.x * slope); vHurt = hit;
  gl_Position = keep > 0.02 ? projectionMatrix * viewMatrix * vec4(vW, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const tramFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + /* glsl */`
uniform vec2 uCarOn; uniform float uCab; in vec3 vN, vW, vO; flat in float vHurt, vPart, vRear; out vec4 outColor;
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float day = smoothstep(-0.14, 0.35, uSun.y), dusk = smoothstep(0.12, -0.02, uSun.y), side = step(0.7, abs(vO.z)) * step(vPart, 0.5), gloss = 0.35, lit = 0.0, w = fwidth(vO.x) + fwidth(vO.y);
  vec3 red = vec3(0.6, 0.03, 0.024), c = red; if (vO.y < 0.62) c = vec3(0.4, 0.39, 0.37); if (vO.y < 0.34) c = vec3(0.03); if (vPart < 0.5 && n.y > 0.8) c = vec3(0.3);
  if (vPart > 2.5) { c = vec3(0.16, 0.165, 0.17); gloss = 0.1; } else if (vPart > 1.5) { c = vec3(0.025) * (0.6 + 0.8 * step(0.5, fract(vO.y * 7.0 + vO.x * 9.0))); gloss = 0.0; }
  bool pane = vPart > 0.5 && vPart < 1.5 && vO.y > 1.25 && vO.y < 3.1;
  if (side > 0.5) {      // a dark band of windows, and a pair of doors that reach down to the floor
    float door = abs(vO.x + 0.6 * uCab) - 0.72, band = step(1.35, vO.y) * step(vO.y, 2.65), post = min(abs(fract((vO.x + 0.6 * uCab) / 1.44) - 0.5) * 1.44, abs(vO.x + 0.6 * uCab));
    if (band > 0.5 || door < 0.0 && vO.y > 0.42 && vO.y < 2.65) { pane = post > 0.05; c = vec3(0.02); }
  }
  if (pane) { c = vec3(0.012, 0.015, 0.018); gloss = 1.0; lit = vPart > 0.5 ? 0.12 : 1.0; }
  if (side > 0.5) { float far = smoothstep(0.35, 1.2, w); c = mix(c, red * 0.7, far); lit = mix(lit, 0.45, far); gloss = mix(gloss, 0.45, far); }      // from afar only the mean of it
  c = mix(c, vec3(0.05, 0.04, 0.035), vHurt * 0.6); vec3 sun = sunTint(uSun.y) * 3.1 * sunShadow(vW, n, 0.3) * (1.0 - 0.75 * uDust), col = c * (sun * max(dot(n, uSun), 0.0) + vec3(0.24, 0.36, 0.56) * (0.6 + 0.4 * n.y) * day + moonLight(n) + flashLight(vW, n));
  vec3 rf = reflect(-v, n), env = mix(vec3(0.12, 0.12, 0.11), mix(vec3(0.5, 0.55, 0.58), vec3(0.13, 0.24, 0.46), smoothstep(0.0, 0.6, rf.y)), smoothstep(-0.1, 0.08, rf.y)) * day * (1.0 - 0.6 * uDust); float fr = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 5.0), live = dusk * (1.0 - vHurt) * uCarOn.y;
  col += (env * fr + sun * 1.4 * pow(max(dot(rf, uSun), 0.0), 90.0)) * gloss * (1.0 - vHurt) + lit * live * vec3(0.72, 0.5, 0.26) * (0.75 + 0.25 * smoothstep(1.2, 2.6, vO.y));
  if (uCab > 0.5 && vO.x > 2.8 && vO.y > 0.72 && vO.y < 0.98 && abs(vO.z) > 0.5) col = vRear > 0.5 ? vec3(0.2, 0.012, 0.01) * (0.2 + day) + live * vec3(2.2, 0.06, 0.03) : col * 0.4 + vec3(0.3) * day + live * vec3(5.0, 4.5, 3.6);
  outColor = vec4(col, 1.0);
}`;
/** Tram rails on the ground, seen from close by. aRail: direction to the right, how far the rail lies that way (km), and which edge of it this is. Never thinner than a pixel, but fainter instead. */
export const railVert = SURFACE + /* glsl */`
in vec4 aRail; uniform float uPx; out vec3 vW; flat out float vR; out float vA;
void main(){
  vec2 p = position.xz + aRail.xy * aRail.z; float h = max(baseHeight(p), 0.0) * uExag, px = length((viewMatrix * vec4(onSphere(p, h), 1.0)).xyz) / uPx, wide = max(0.00007, px * 1.2);
  vR = length(p); vA = 0.00007 / wide * step(1.1, craterNear(p)); p += aRail.xy * aRail.w * wide * 0.5; vW = onSphere(p, h + 0.00005);
  // Away from the middle of the map the mesh of the ground is coarse and can lie a little above the true ground, so the rails count as nearer than they are
  vec3 eye = cameraPosition - vW; float far = length(eye); vec4 c = projectionMatrix * viewMatrix * vec4(vW, 1.0), d = projectionMatrix * viewMatrix * vec4(vW + eye / far * min(far * 0.01, 0.002), 1.0); c.z = d.z / d.w * c.w;
  gl_Position = vA > 0.05 ? c : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const railFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + /* glsl */`
in vec3 vW; flat in float vR; in float vA; out vec4 outColor;
void main(){
  vec3 n = normalize(vW + vec3(0.0, R, 0.0)), v = normalize(cameraPosition - vW), rf = reflect(-v, n); float day = smoothstep(-0.14, 0.35, uSun.y), sh = sunShadow(vW, n, 0.1), past = uShockR > 0.0 ? smoothstep(vR, vR + 0.1, uShockR) : 0.0;
  vec3 sun = sunTint(uSun.y) * 3.1 * sh * (1.0 - 0.75 * uDust); outColor = vec4(vec3(0.27, 0.265, 0.255) * (sun * max(dot(n, uSun), 0.0) + vec3(0.24, 0.36, 0.56) * day + moonLight(n)) + (vec3(0.2, 0.24, 0.28) * day + sun * pow(max(dot(rf, uSun), 0.0), 30.0)) * 0.3, vA * (1.0 - 0.85 * past));
}`;
/**
 * Everything over the tram tracks (`wiresFrom` in wires.js), as ribbons that face the camera. Drawn after the sky, because the sky is laid over the scene by distance and would swallow lines this thin.
 * Never thinner than a pixel, but fainter instead. The shock knocks the poles over, and the wires are gone with them.
 */
export const wireVert = SURFACE + SHOCKED + HURT + /* glsl */`
in vec4 aA, aB, aQ; in vec3 aF; uniform float uPx, uCityOn; uniform vec3 uSun; out vec3 vW, vS, vE; out float vEdge, vA; flat out float vHalf, vKind;
vec3 spot(vec4 a, float fall){
  vec2 p = a.xy + normalize(aF.xy + 1e-6) * a.z * fall * (0.5 + 0.4 * fract(sin(dot(aF.xy, vec2(127.1, 311.7))) * 437.5)); if (aQ.w > 1.5) p -= uSun.xz / max(uSun.y, 0.12) * a.z;
  float low = a.w < -50.0 ? max(baseHeight(p), 0.0) * uExag : a.w * uExag; return onSphere(p, low + (aQ.w > 1.5 ? 0.00004 : a.z * uCityOn * (1.0 - 0.95 * fall)));
}
void main(){
  float r = length(aF.xy), k, severe, broken; shocked(r, max(aF.z, 0.0), k, severe, broken); float fall = aF.z < 0.0 ? hurt(r) : smoothstep(0.05, 0.7, broken);
  vec3 a = spot(aA, fall), b = spot(aB, fall), p = aQ.x > 0.5 ? b : a, eye = cameraPosition - p; float px = length(eye) / uPx, wide = max(aQ.z, px), all = wide * 0.5 + px; eye = normalize(eye);
  vec3 side = cross(b - a, eye); float l = length(side); side = l > 1e-9 ? side / l : vec3(0.0); vW = p + side * aQ.y * all; vS = side; vE = eye; vEdge = aQ.y * all / px; vHalf = wide * 0.5 / px; vKind = aQ.w;
  vA = aQ.z / wide * (aQ.w < 0.5 ? 1.0 - fall : aQ.w > 1.5 ? 1.0 - step(0.01, fall) : 1.0) * step(1.1, craterNear(aF.xy)) * step(0.99, uCityOn); gl_Position = vA > 0.03 ? projectionMatrix * viewMatrix * vec4(vW, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const wireFrag = /* glsl */`
precision highp float; precision highp sampler2D;` + CONST + LIGHTING + /* glsl */`
uniform sampler2D uDepth, uVolume; uniform mat4 projectionMatrix; uniform float uHasVol, uAir; in vec3 vW, vS, vE; in float vEdge, vA; flat in float vHalf, vKind; out vec4 outColor;
void main(){
  // Behind something? Both distances from the depths, with some leeway for what lies on the ground
  float a = projectionMatrix[2][2], b = projectionMatrix[3][2], there = b / (texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r * 2.0 - 1.0 + a), here = b / (gl_FragCoord.z * 2.0 - 1.0 + a); if (here > there * 1.002 + (vKind > 1.5 ? 0.0006 : 0.00005)) discard;
  float cover = vA * clamp(vHalf + 0.5 - abs(vEdge), 0.0, 1.0), day = smoothstep(-0.14, 0.35, uSun.y); if (uHasVol > 0.0 && uAir > 0.0) cover *= texture(uVolume, gl_FragCoord.xy / vec2(textureSize(uDepth, 0))).a;      // from the air the cloud lies in between
  if (vKind > 1.5) { outColor = vec4(0.0, 0.0, 0.0, cover * 0.6 * smoothstep(0.03, 0.15, uSun.y) * (1.0 - uDust) * sunShadow(vW, vec3(0.0, 1.0, 0.0), 0.3)); return; }
  float s = clamp(vEdge / vHalf, -1.0, 1.0); vec3 n = normalize(vS * s + vE * sqrt(1.0 - s * s * 0.99)), c = vKind > 0.5 ? vec3(0.13, 0.145, 0.14) : vec3(0.035, 0.03, 0.026);
  vec3 sun = sunTint(uSun.y) * 3.1 * sunShadow(vW, n, 0.3) * (1.0 - 0.75 * uDust); outColor = vec4(c * (sun * max(dot(n, uSun), 0.0) + vec3(0.24, 0.36, 0.56) * (0.65 + 0.35 * n.y) * day + moonLight(n) + flashLight(vW, n)), cover);
}`;
/** What a near car does to the road: its shadow, and at night the light of its lamps. A strip that follows the slope, blended over the ground. */
export const carGroundVert = SURFACE + CAR_ROAD + /* glsl */`
uniform vec2 uCarOn; out vec2 vQ, vF; out vec3 vW; flat out float vVan, vLamps;
void main(){
  vLamps = 1.0 - step(1.5, iSeed); vec2 f = iCar.zw, q = vec2(position.x, position.z), p = iCar.xy + (q.x * f + q.y * vec2(-f.y, f.x)) * 0.001; vQ = q; vF = f; vVan = step(0.86, fract(iSeed));
  vW = onSphere(p, roadAt(p, q.x * 0.001) + 0.00008); gl_Position = uCarOn.x > 0.02 && !(uShockR > length(iCar.xy)) ? projectionMatrix * viewMatrix * vec4(vW, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const carGroundFrag = /* glsl */`
precision highp float;` + CONST + LIGHTING + /* glsl */`
uniform vec2 uCarOn; uniform float uTram; in vec2 vQ, vF; in vec3 vW; flat in float vVan, vLamps; out vec4 outColor;
float under(vec2 q, vec2 h, float soft){ vec2 e = smoothstep(h + soft, h - soft, abs(q)); return e.x * e.y; }
void main(){
  vec2 h = mix(vec2(2.1, 0.85), vec2(2.85, 0.98), vVan), toSun = vec2(dot(uSun.xz, vF), dot(uSun.xz, vec2(-vF.y, vF.x))) / max(uSun.y, 0.25); float tall = mix(0.55, 1.25, vVan), day = smoothstep(-0.02, 0.12, uSun.y);
  float thrown = max(under(vQ + toSun * tall * 0.5, h, 0.2), max(under(vQ + toSun * tall, h * 0.97, 0.25), under(vQ + toSun * tall * 1.9, h * vec2(mix(0.5, 0.96, vVan), 0.8), 0.3))) * day * sunShadow(vW, vec3(0.0, 1.0, 0.0), 0.1);
  if (uTram > 0.5) { h = vec2(3.25, 1.25); thrown = 0.0; for (int i = 1; i < 7; i++) thrown = max(thrown, under(vQ + toSun * 3.4 * float(i) / 6.0, h, 0.12)); thrown *= day * sunShadow(vW, vec3(0.0, 1.0, 0.0), 0.1); }
  float a = max(thrown * 0.72, under(vQ, h - 0.1, 0.35) * 0.8), dusk = smoothstep(0.12, -0.02, uSun.y) * uCarOn.y * vLamps, ahead = vQ.x - h.x; vec3 beam = vec3(0.0);
  if (dusk > 0.0 && ahead > 0.0) beam = vec3(0.2, 0.175, 0.13) * dusk * smoothstep(0.0, 2.0, ahead) * smoothstep(15.0, 4.0, ahead) * smoothstep(0.9 + ahead * 0.16, 0.2, abs(abs(vQ.y) - 0.55));
  if (a < 0.004 && beam.r < 0.001) discard; outColor = vec4(beam, a);
}`;
