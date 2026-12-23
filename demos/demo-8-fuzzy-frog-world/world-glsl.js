// What everything in the world shares: the low sun, the milky air, the breeze, and how light falls on fur.

import { Vector3 } from 'three';

export const SUN = new Vector3(-0.42, 0.44, -0.79).normalize();
export const REACH = 8; // half the width of the part of the ground that remembers being trodden on

export const common = {
  uTime: { value: 0 },
  uSun: { value: SUN },
  uBreeze: { value: 0.5 },
  uPixel: { value: 0.001 }, // size of a pixel one unit away
  uMilk: { value: 1 }, // thickness of the fog
  uClear: { value: 5 }, // how far off it starts
  uTrodden: { value: null },
};

export const world = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 cameraPosition, uSun;
uniform float uTime, uBreeze, uPixel, uMilk, uClear;
uniform sampler2D uTrodden;
float hash(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
const vec3 SUNLIGHT = vec3(1.30, 1.10, 0.92);

/** The colour of the air, looking along dir. */
vec3 air(vec3 dir) {
  float up = smoothstep(-0.12, 0.55, dir.y);
  vec3 c = mix(vec3(0.86, 0.765, 0.80), vec3(0.83, 0.835, 0.87), up);
  float s = max(dot(dir, normalize(uSun - vec3(0.0, 0.12, 0.0))), 0.0);
  return c + vec3(0.30, 0.235, 0.17) * pow(s, 5.0) + vec3(0.35, 0.30, 0.24) * pow(s, 40.0);
}
/** Lays the fog over a colour. It is thickest low down and drifts in slow banks. */
vec3 milky(vec3 color, vec3 p) {
  vec3 ray = p - cameraPosition;
  float d = length(ray);
  float bank = noise(vec2(p.x * 0.16 - uTime * 0.05, p.z * 0.16 + uTime * 0.02));
  float low = exp(-max(p.y - 0.2, 0.0) * 0.45);
  float f = 1.0 - exp(-pow(max(0.0, d - uClear) * (0.058 + 0.058 * low * (0.4 + 1.2 * bank)) * uMilk, 1.25));
  return mix(max(color, vec3(0.0)), air(ray / d), min(f, 1.0));
}
/** Light from all over: white from the fog above, pink from the fur below. */
vec3 around(vec3 n) { return mix(vec3(0.66, 0.43, 0.49), vec3(0.80, 0.80, 0.86), n.y * 0.5 + 0.5); }
/** Light on a hair. along: which way it lies. n: which way the animal's skin faces. t: 0 at the root, 1 at the tip. */
vec3 furLight(vec3 along, vec3 n, vec3 v, vec3 color, float t, float shade, float sun) {
  float open = mix(0.30, 1.0, smoothstep(0.0, 0.75, t)) * shade;
  float across = sqrt(max(0.0, 1.0 - pow(dot(along, uSun), 2.0)));
  float wrap = max(0.0, (dot(n, uSun) + 0.55) / 1.55);
  vec3 light = around(n) * open + SUNLIGHT * wrap * mix(1.0, across, 0.6) * open * sun;
  vec3 c = color * light;
  // The sun behind a hair lights it up from inside.
  c += sqrt(color) * color * SUNLIGHT * pow(max(dot(-v, uSun), 0.0), 3.0) * t * t * 0.75 * sun * shade;
  vec3 h = normalize(uSun + v);
  float shine = sqrt(max(0.0, 1.0 - pow(dot(along, h), 2.0)));
  return c + mix(color, vec3(1.0), 0.4) * SUNLIGHT * pow(shine, 60.0) * 0.10 * wrap * open * sun;
}
vec4 troddenAt(vec2 p) {
  vec2 q = p / ${(REACH * 2).toFixed(1)} + 0.5;
  vec2 e = min(q, 1.0 - q);
  return textureLod(uTrodden, q, 0.0) * smoothstep(0.0, 0.04, min(e.x, e.y));
}
/** Which way the breeze pushes at p, in slow waves. */
vec2 breeze(vec2 p) {
  float t = uTime * (0.35 + uBreeze * 0.5);
  float gust = noise(p * 0.45 - vec2(t, t * 0.35));
  float ripple = sin(p.x * 1.5 - p.y * 0.6 - t * 3.0 + noise(p * 0.8) * 4.0) * 0.5 + 0.5;
  return vec2(0.92, 0.38) * uBreeze * (gust * gust * 0.75 + ripple * 0.16) + vec2(sin(t * 2.1 + p.y * 3.0), cos(t * 1.8 + p.x * 2.6)) * 0.035 * uBreeze;
}
`;

/** Draws a ribbon as a lock of separate hairs that split towards the tip. */
export const lock = /* glsl */ `
/** x: opacity, y: brightness. u runs -1 to 1 across the lock, t from root to tip. */
vec2 hairs(float u, float t, float seed, float count, float split) {
  float q = (u * 0.5 + 0.5) * count;
  float fine = fwidth(q);
  float i = floor(q);
  float r = hash(i + seed * 91.7);
  float reach = 1.0 - 0.42 * r * split;
  float wide = 0.62 * (1.0 - pow(clamp(t / reach, 0.0, 1.0), 2.2)) + 0.02;
  wide = mix(0.5, wide, split);
  float a = smoothstep(wide + fine * 0.6, wide - fine * 0.6, abs(fract(q) - 0.5));
  a = mix(a, min(1.0, wide * 1.7), smoothstep(0.35, 0.9, fine));
  a = mix(1.0, a, smoothstep(0.05, 0.4, t));
  float bright = 0.80 + 0.36 * hash(i * 3.1 + seed * 37.0);
  return vec2(a * step(t, reach), mix(bright, 0.98, smoothstep(0.5, 1.2, fine)));
}
`;
