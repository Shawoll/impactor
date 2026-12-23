// GLSL for everything seen from space: Earth with its long-term damage, the Moon, the Sun, orbits.
const EQUI = /* glsl */`
#define PI 3.14159265
vec2 equi(vec3 g){ return vec2(atan(g.y, g.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(g.z, -1.0, 1.0)) / PI); }
vec4 onGlobe(sampler2D s, vec2 uv){       // no seam where the map wraps round
  vec2 b = vec2(fract(uv.x + 0.5) - 0.5, uv.y), dx = dFdx(uv), dy = dFdy(uv), ex = dFdx(b), ey = dFdy(b);
  if (abs(ex.x) + abs(ey.x) < abs(dx.x) + abs(dy.x)) { dx = ex; dy = ey; }
  return textureGrad(s, uv, dx, dy);
}`;
export const ballVert = /* glsl */`
out vec3 vG, vN, vW; uniform mat3 uTurn;
void main(){ vG = position; vec4 w = modelMatrix * vec4(uTurn * position, 1.0); vN = uTurn * position; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const globeFrag = /* glsl */`
precision highp float; precision highp sampler3D;
uniform sampler2D uDayG, uNightT, uClouds, uHG, uArrive, uN; uniform sampler3D uVol; uniform vec3 uS, uHit; uniform float uTime;
uniform float uDim, uCold, uSpread, uGlow, uGlowR, uScar, uBurn, uFires, uWaveNow, uWaveOn, uGreen, uDark;
in vec3 vG, vN, vW; out vec4 o;${EQUI}
void main(){
  vec3 g = normalize(vG), n = normalize(vN), v = normalize(cameraPosition - vW); vec2 uv = equi(g);
  vec3 alb = onGlobe(uDayG, uv).rgb; float h = texture(uHG, uv).r, sea = 1.0 - smoothstep(-0.03, 0.01, h), lat = abs(asin(clamp(g.z, -1.0, 1.0))) * 57.2958;
  float mu = dot(n, uS), day = smoothstep(-0.12, 0.3, mu), away = acos(clamp(dot(g, uHit), -1.0, 1.0)) * 6371.0;
  float rough = texture(uVol, g * 2.2).r, fine = texture(uVol, g * 9.0).g, land = 1.0 - sea;
  float dry = dot(alb, vec3(0.3, 0.6, 0.1)); alb = mix(vec3(dry), alb, 1.15) * 1.25;
  // Burnt and flattened ground, then regrowth
  float hurt = uScar > 0.0 ? 1.0 - smoothstep(0.55, 1.05, away / uScar + (rough - 0.5) * 0.35) : 0.0, burnt = max(hurt, uBurn * smoothstep(0.35, 0.75, fine * 0.5 + rough * 0.6)) * land;
  alb = mix(alb, vec3(0.05, 0.04, 0.034) * (0.6 + fine), burnt * 0.86 * (1.0 - uGreen)); alb = mix(alb, vec3(0.05, 0.1, 0.03), burnt * 0.7 * uGreen);
  // Snow creeps towards the equator as the world cools
  float line = 66.0 - 2.6 * uCold, snow = smoothstep(line, line + 9.0, lat + (rough - 0.5) * 16.0 + max(h, 0.0) * 5.0) * smoothstep(0.4, 2.5, uCold) * land;
  float ice = smoothstep(74.0 - 1.4 * uCold, 80.0 - 1.4 * uCold, lat + (rough - 0.5) * 10.0) * smoothstep(1.0, 4.0, uCold) * sea; alb = mix(alb, vec3(0.62, 0.68, 0.74), max(snow * 0.85, ice * 0.75));
  vec3 sun = mix(vec3(1.0, 0.42, 0.18), vec3(1.0, 0.97, 0.92), smoothstep(0.0, 0.4, mu)) * day * max(mu, 0.02) * 2.7;
  float c = smoothstep(0.1, 0.85, onGlobe(uClouds, uv).r) * 0.93 * (1.0 - hurt * 0.4);
  vec3 col = alb * sun + pow(max(dot(n, normalize(v + uS)), 0.0), 260.0) * sea * (1.0 - ice) * (1.0 - c) * day * vec3(1.0, 0.86, 0.62) * 0.9;
  // Tsunami: bright crest, ripples behind it, and a faint line for every hour it has travelled
  if (uWaveOn > 0.0) {
    float a = texture(uArrive, uv).r, late = uWaveNow - a, lit = 0.35 + 0.65 * day, aa = fwidth(a) + 1e-4; if (a < 5000.0) {
      float crest = exp(-late * late / (2.0 * (90.0 + aa * aa * 2.0))), wake = step(0.0, late) * exp(-late / 260.0) * (0.5 + 0.5 * cos(late * 0.075));
      float hours = late > 0.0 ? 1.0 - smoothstep(0.7, 1.7, abs(fract(a / 60.0 + 0.5) - 0.5) * 60.0 / aa) : 0.0;
      col += sea * uWaveOn * lit * (vec3(0.55, 0.95, 1.1) * (crest * 1.5 + wake * 0.32) + vec3(0.4, 0.75, 0.85) * hours * 0.2);
    }
  }
  col = mix(col, vec3(0.95, 0.97, 1.0) * sun * 0.62 + vec3(0.01, 0.014, 0.022) * day, c * (1.0 - 0.5 * uDim));
  // City lights go out where nothing is left, and everywhere if the sky burnt
  col += onGlobe(uNightT, uv).rgb * vec3(1.0, 0.72, 0.4) * 1.5 * (1.0 - smoothstep(-0.18, 0.02, mu)) * (1.0 - c * 0.7) * (1.0 - hurt) * (1.0 - uDark);
  // Fires, and the glow of debris falling back
  float flick = texture(uVol, g * 14.0 + vec3(0.0, 0.0, uTime * 0.01)).g; col += vec3(3.2, 0.75, 0.12) * uFires * max(hurt, uBurn * 0.8) * land * smoothstep(0.62, 0.86, flick * 0.7 + rough * 0.4) * (1.2 - 0.8 * day);
  if (uGlow > 0.0) { float reach = 1.0 - smoothstep(uGlowR * 0.86, uGlowR, away + (rough - 0.5) * 1500.0), spots = texture(uVol, g * 6.0 + uTime * 0.012).r; col += vec3(2.4, 0.5, 0.1) * uGlow * reach * (0.05 + 0.5 * smoothstep(0.35, 0.8, spots)); }
  // Dust: first a plume carried along by the wind, then a veil over the whole planet
  if (uDim > 0.0) {
    float band = abs(asin(clamp(g.z, -1.0, 1.0)) - asin(clamp(uHit.z, -1.0, 1.0))) * 57.2958, front = mix(6.0, 200.0, uSpread), across = away / 111.0;
    float swirl = texture(uVol, vec3(g.xy * mat2(cos(uTime * 0.01), -sin(uTime * 0.01), sin(uTime * 0.01), cos(uTime * 0.01)) * 1.6, g.z * 4.5)).r, thick = (1.0 - smoothstep(front * 0.5, front, across + (swirl - 0.5) * 50.0)) * (1.0 - smoothstep(8.0 + uSpread * 130.0, 22.0 + uSpread * 220.0, band + (swirl - 0.5) * 26.0));
    float k = clamp(thick * (0.55 + 0.9 * swirl) * mix(1.25, 0.95, uSpread) + 0.4 * uSpread * thick, 0.0, 1.0) * smoothstep(0.0, 0.25, uDim) * mix(0.62, 0.97, smoothstep(0.2, 0.9, uDim));
    vec3 dust = mix(vec3(0.46, 0.33, 0.21), vec3(0.075, 0.062, 0.055), smoothstep(0.15, 0.85, uDim)); col = mix(col, dust * (sun * 0.75 + 0.012 * day) * (0.65 + 0.7 * swirl), k);
  }
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.2); col += mix(vec3(0.18, 0.42, 1.0), vec3(0.75, 0.36, 0.14), uDim * uSpread) * rim * day * 0.85;
  o = vec4(col, 1.0);
}`;
/** Thin glowing air around the edge of the planet. */
export const haloFrag = /* glsl */`
precision highp float; uniform vec3 uS; uniform float uDim, uSpread, uRad; in vec3 vG, vN, vW; out vec4 o;
void main(){
  vec3 e = cameraPosition / uRad, d = normalize(vW / uRad - e); float t = -dot(e, d); vec3 p = e + d * max(t, 0.0); float l = length(p); if (l < 1.0) discard;
  float mu = dot(p / l, uS), a = exp(-(l - 1.0) * 105.0) * smoothstep(-0.28, 0.35, mu); vec3 blue = mix(vec3(1.0, 0.4, 0.15), vec3(0.2, 0.48, 1.0), smoothstep(-0.1, 0.3, mu));
  o = vec4(mix(blue, vec3(0.9, 0.42, 0.18), uDim * uSpread) * a * 1.15 * (1.0 - 0.5 * uDim), 1.0);
}`;
export const moonFrag = /* glsl */`
precision highp float; uniform sampler2D uMoon; uniform vec3 uS; in vec3 vG, vN, vW; out vec4 o;${EQUI}
void main(){ vec3 n = normalize(vN); vec2 uv = equi(normalize(vG)); vec3 a = onGlobe(uMoon, uv).rgb; float e = 1.0 / 1024.0; vec2 q = vec2(texture(uMoon, uv + vec2(e, 0.0)).r - texture(uMoon, uv - vec2(e, 0.0)).r, texture(uMoon, uv + vec2(0.0, e * 2.0)).r - texture(uMoon, uv - vec2(0.0, e * 2.0)).r);
  float mu = dot(n, uS) - (q.x + q.y) * 0.9; o = vec4(a * 1.9 * smoothstep(-0.03, 0.25, dot(n, uS)) * max(mu, 0.0) + a * 0.012, 1.0); }`;

/** Flat pictures that always face the camera: the Sun, planets on the map, sparks. Size in units, but never under uMin pixels. */
export const spotVert = /* glsl */`
uniform vec3 uAt; uniform float uSize, uMin, uPixel; out vec2 vP;
void main(){ vP = position.xy; vec4 c = viewMatrix * vec4(uAt, 1.0); float s = max(uSize, uMin * uPixel * -c.z); gl_Position = projectionMatrix * (c + vec4(position.xy * s, 0.0, 0.0)); }`;
export const sunFrag = /* glsl */`
precision highp float; uniform float uK; in vec2 vP; out vec4 o;
void main(){ float l = length(vP); if (l > 1.0) discard; float core = 1.0 - smoothstep(0.085, 0.1, l), g = 0.012 / (l * l + 0.004) + 0.05 / (l + 0.05); o = vec4((vec3(14.0, 11.0, 7.5) * core + vec3(1.0, 0.7, 0.36) * g * pow(1.0 - l, 1.6)) * uK, 1.0); }`;
export const planetFrag = /* glsl */`
precision highp float; uniform vec3 uAt, uTint; uniform float uK; in vec2 vP; out vec4 o;
void main(){ float l2 = dot(vP, vP); if (l2 > 1.0) discard; vec3 n = vec3(vP, sqrt(1.0 - l2)), s = normalize(mat3(viewMatrix) * -uAt); float a = 1.0 - smoothstep(0.82, 1.0, l2); o = vec4(uTint * (max(dot(n, s), 0.0) * 1.7 + 0.32) * uK, a); }`;
export const sparkFrag = /* glsl */`
precision highp float; uniform vec3 uTint; uniform float uK; in vec2 vP; out vec4 o; void main(){ float l = length(vP); if (l > 1.0) discard; o = vec4(uTint * uK * (0.03 / (l * l + 0.02) * (1.0 - l)), 1.0); }`;

/** A curve in space, a fixed number of pixels wide. aK runs from 0 to 1 along it. */
export const lineVert = /* glsl */`
in vec3 aNext; in float aSide, aK; uniform float uWide, uHigh, uAspect; out float vK, vSide;
void main(){ vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0), b = projectionMatrix * modelViewMatrix * vec4(aNext, 1.0); vec2 d = (b.xy / max(b.w, 1e-5) - a.xy / max(a.w, 1e-5)) * vec2(uAspect, 1.0); d /= max(length(d), 1e-6);
  a.xy += vec2(-d.y / uAspect, d.x) * aSide * uWide / uHigh * a.w; vK = aK; vSide = aSide; gl_Position = a; }`;
export const lineFrag = /* glsl */`
precision highp float; uniform vec3 uTint; uniform float uK, uNow, uTail, uDash; in float vK, vSide; out vec4 o;
void main(){ float behind = fract(uNow - vK), t = uTail > 0.0 ? 0.3 + 1.7 * exp(-behind * uTail) : 1.0; if (uDash > 0.0 && fract(vK * uDash) > 0.5) discard; o = vec4(uTint * uK * t * (1.0 - vSide * vSide), 1.0); }`;
