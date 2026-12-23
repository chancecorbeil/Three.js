// What every surface in the meadow shares: moonlight, the lamps that seeds and
// fireflies make, wind and mist.

import { CustomBlending, OneFactor, Vector3, Vector4 } from 'three';

export const LAMPS = 6;
export const FIELD = 14; // half the width of the meadow that has its own grass
export const MOON = new Vector3(0.15, 0.185, -1).normalize(); // where it hangs
export const MOONLIGHT = new Vector3(0.42, 0.62, -0.8).normalize(); // where its light comes from: higher, so it reaches the ground

/** For things made of light: adds to what is behind. */
export const ADDED = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor };

export const common = {
  uTints: { value: Array.from({ length: 5 }, () => new Vector3(0.2, 0.6, 1)) }, // colours of the moment, which blend round in a ring
  uSurge: { value: 0 }, // how lately seeds were blown: 1, fading to 0
  uTime: { value: 0 },
  uGust: { value: 0.5 }, // strength of the wind
  uMoonDir: { value: MOONLIGHT },
  uLamps: { value: Array.from({ length: LAMPS }, () => new Vector4(0, -9, 0, 1)) }, // place, reach
  uLampColors: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
  uGlow: { value: null }, // light from every seed and firefly, seen from above
  uSky: { value: null },
  uPixel: { value: 0.001 }, // size of a pixel one unit away
  uFocus: { value: 3 }, // distance that is sharp
  uBlur: { value: 0.006 }, // how quickly things blur away from it
  uFairy: { value: new Vector4(0, 9, 0, 0) }, // place, and how hard the air is pushed down
  uBreath: { value: new Vector4(0, 9, 0, 0) },
  uBreathDir: { value: new Vector3(1, 0, 0) },
};

export const noise = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

export const tints = /* glsl */ `
uniform vec3 uTints[5];
uniform float uSurge;
/** A colour part of the way round the ring of tints. */
vec3 tintAt(float q) {
  q = fract(q) * 5.0;
  int i = int(q) % 5;
  return mix(uTints[i], uTints[(i + 1) % 5], smoothstep(0.0, 1.0, fract(q)));
}
`;

export const night = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
uniform float uTime, uGust, uPixel, uFocus, uBlur;
uniform vec3 uMoonDir, uBreathDir;
uniform vec4 uLamps[${LAMPS}], uFairy, uBreath;
uniform vec3 uLampColors[${LAMPS}];
uniform sampler2D uGlow, uSky;
${noise}
const vec3 MOONSHINE = vec3(0.50, 0.68, 1.05);
const vec3 ABOVE = vec3(0.060, 0.095, 0.185);
const vec3 BELOW = vec3(0.018, 0.034, 0.040);

/** How far the wind carries something at p, sideways. */
vec2 wind(vec2 p) {
  float t = uTime * (0.5 + uGust * 0.9);
  float gust = noise(p * 0.35 - vec2(t * 0.9, t * 0.25));
  float ripple = sin(p.x * 1.7 - t * 2.6 + noise(p) * 4.0) * 0.5 + 0.5;
  return vec2(1.0, 0.28) * uGust * (0.18 + gust * gust * 0.95 + ripple * 0.18)
    + vec2(sin(t * 1.9 + p.y * 3.1), cos(t * 1.6 + p.x * 2.7)) * 0.05 * (0.3 + uGust);
}
vec3 glowAt(vec3 p) {
  return textureLod(uGlow, p.xz / ${(FIELD * 2).toFixed(1)} + 0.5, 0.0).rgb;
}
float fresnel(float c) { c = 1.0 - clamp(c, 0.0, 1.0); return c * c * c * c * c; }
float gloss(vec3 n, vec3 v, vec3 l, float shine) {
  return pow(max(dot(n, normalize(v + l)), 0.0), shine) * (shine + 8.0) * 0.04;
}
/** Light on a surface. wrap lets it creep round the edges, as it does in skin and petals. */
vec3 lit(vec3 p, vec3 n, vec3 v, vec3 color, float wrap, float shine, float sheen, float open) {
  vec3 light = mix(BELOW, ABOVE, n.y * 0.5 + 0.5) * open;
  float facing = dot(n, uMoonDir);
  light += MOONSHINE * max(0.0, (facing + wrap) / (1.0 + wrap)) * mix(open, 1.0, 0.5) * 0.9;
  vec3 glint = MOONSHINE * gloss(n, v, uMoonDir, shine) * step(0.0, facing);
  // A soft light from beside the viewer, so faces never go black.
  vec3 fill = normalize(v + vec3(-0.5, 0.45, 0.0));
  light += vec3(0.27, 0.25, 0.27) * max(0.0, dot(n, fill) * 0.6 + 0.4) * open;
  light += glowAt(p) * (0.55 + 0.45 * abs(n.y)) * open * smoothstep(3.5, 0.0, p.y) * 0.6;
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = uLamps[i].xyz - p;
    float d2 = dot(to, to);
    vec3 l = to / sqrt(d2 + 1e-5);
    float r = uLamps[i].w;
    vec3 power = uLampColors[i] / (0.05 + d2 / (r * r)) * 0.05;
    light += power * max(0.0, (dot(n, l) + wrap) / (1.0 + wrap)) * mix(open, 1.0, 0.4);
    glint += power * gloss(n, v, l, shine) * step(0.0, dot(n, l));
  }
  return color * light + glint * sheen * open;
}
/** Mist that thickens with distance and near the ground. */
vec3 misty(vec3 color, vec3 p) {
  vec3 ray = p - cameraPosition;
  float d = length(ray);
  vec3 dir = ray / d;
  float low = exp(-max(p.y, 0.0) * 0.55);
  float f = 1.0 - exp(-max(0.0, d - 2.5) * (0.018 + 0.050 * low));
  vec2 a = vec2(atan(dir.x, -dir.z) / 6.2831853 + 0.5, 0.512);
  vec3 haze = textureLod(uSky, a, 5.0).rgb * 0.75 + glowAt(p) * 0.05 * low;
  // Never below black: one such pixel would become a dark hole in the bloom.
  return mix(max(color, vec3(0.0)), haze, f * 0.94);
}
/** Widens a line so it never gets thinner than a pixel, or sharper than its distance allows. x: width, y: opacity. */
vec2 fineLine(float width, float depth) {
  float seen = max(width, uPixel * depth * 1.15 + abs(depth - uFocus) * uBlur * 0.55);
  return vec2(seen, width / seen);
}
float blurAt(float depth) { return abs(depth - uFocus) * uBlur; }
`;

/** A point on the bent line a, b, c, and which way the line runs there. */
export const bend = /* glsl */ `
vec3 bezier(vec3 a, vec3 b, vec3 c, float t, out vec3 along) {
  along = normalize(mix(b - a, c - b, t) + vec3(0.0, 1e-5, 0.0));
  return mix(mix(a, b, t), mix(b, c, t), t);
}`;
