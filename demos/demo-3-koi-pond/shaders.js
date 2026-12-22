// Everything the pond draws. Distances are in units, z is up and the water
// surface is at zero. Sunlight comes in at a slant, so shadows and caustics
// are stored by where the light entered the water; `entry()` finds that spot.

import { finishGLSL } from '../../shared/glsl.js';
import { DEPTH, JOINTS, REACH } from './school.js';

const common = /* glsl */ `
#define PI 3.14159265
const float DEPTH = ${DEPTH.toFixed(3)};
const vec2 SLANT = vec2(0.34, -0.42); // how far light drifts for each unit down
const vec3 TO_SUN = normalize(vec3(-SLANT, 1.0));

float hash1(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, size = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += size * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    size *= 0.5;
  }
  return sum / 0.9375;
}
`;

const view = /* glsl */ `
uniform vec2 uHalf;    // half the area every map covers
uniform vec2 uCenter;  // of the view
uniform vec2 uExtent;  // half the view
vec4 project(vec3 p) { return vec4((p.xy - uCenter) / uExtent, -p.z * 0.25 - 0.3, 1.0); }
vec2 entry(vec3 p) { return p.xy + SLANT * p.z; }
vec2 mapUv(vec2 p) { return p / uHalf * 0.5 + 0.5; }
`;

/** Light under water: sun through the ripples, shadows, and the colour of depth. */
const lit = /* glsl */ `
uniform sampler2D uShadow;
uniform sampler2D uCaustics;

float sunlight(vec3 p) {
  vec2 at = entry(p);
  float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float blocked = 0.0;
  for (int i = 0; i < 14; i++) {
    float far = sqrt((float(i) + 0.5) / 14.0), angle = float(i) * 2.39996 + turn;
    vec2 aim = vec2(cos(angle), sin(angle)) * far;
    // Shadows soften with the distance from whatever casts them.
    float above = textureLod(uShadow, mapUv(at + aim * 0.13), 0.0).r - p.z;
    float reach = clamp(above * 0.075, 0.012, 0.13);
    float caster = textureLod(uShadow, mapUv(at + aim * reach), 0.0).r - p.z;
    blocked += smoothstep(0.04, 0.09, caster);
  }
  return 1.0 - blocked / 14.0;
}

float caustics(vec3 p) {
  float down = clamp(-p.z / DEPTH, 0.0, 1.0);
  vec2 at = mapUv(entry(p));
  // Near the surface the light has not come to a focus yet.
  float blur = 0.4 + 2.2 * (1.0 - down);
  vec2 texel = exp2(blur) * 0.75 / vec2(textureSize(uCaustics, 0));
  float net = 0.0;
  for (int i = 0; i < 4; i++) net += 0.25 * textureLod(uCaustics, at + texel * vec2((i & 1) * 2 - 1, (i & 2) - 1), blur).r;
  return mix(1.0, net, 0.35 + 0.65 * down);
}

vec3 underwater(vec3 color, vec3 n, vec3 p, float gloss, float shine) {
  float sun = sunlight(p);
  float net = caustics(p);
  float facing = max(dot(n, TO_SUN), 0.0);
  vec3 light = vec3(0.23, 0.29, 0.31) * (0.55 + 0.45 * n.z) + vec3(1.36, 1.26, 1.05) * facing * sun * net;
  vec3 halfway = normalize(TO_SUN + vec3(0, 0, 1));
  float glint = pow(max(dot(n, halfway), 0.0), shine) * gloss;
  color = color * light + glint * (0.12 + sun * net) * mix(vec3(1.0), color * 1.6, 0.35);
  // Water takes out red first, and adds a haze of its own.
  float path = -p.z * 1.35;
  vec3 through = exp(-path * vec3(0.34, 0.105, 0.15));
  return color * through + vec3(0.006, 0.040, 0.040) * (1.0 - exp(-path * 0.62)) * (0.75 + 0.25 * net);
}
`;

// ---------------------------------------------------------------- water

/** One step of the ripples. Red is height now, green is height just before. */
export const rippleShader = /* glsl */ `
uniform sampler2D uRipples, uFloating;
uniform vec2 uTexel;
void main() {
  vec2 here = texture(uRipples, vUv).rg;
  float side = texture(uRipples, vUv + vec2(uTexel.x, 0)).r + texture(uRipples, vUv - vec2(uTexel.x, 0)).r
             + texture(uRipples, vUv + vec2(0, uTexel.y)).r + texture(uRipples, vUv - vec2(0, uTexel.y)).r;
  float corner = texture(uRipples, vUv + uTexel).r + texture(uRipples, vUv - uTexel).r
               + texture(uRipples, vUv + vec2(uTexel.x, -uTexel.y)).r + texture(uRipples, vUv + vec2(-uTexel.x, uTexel.y)).r;
  // Counting the corners keeps rings round.
  float pull = (side * 4.0 + corner - 20.0 * here.r) / 6.0;
  float next = here.r + (here.r - here.g) * 0.9965 + pull * 0.24;
  // Fade out at the rim, so nothing bounces back from beyond the view.
  vec2 rim = smoothstep(vec2(0.0), vec2(0.05), min(vUv, 1.0 - vUv));
  next *= mix(0.95, 0.9993, rim.x * rim.y);
  // Ripples stop at lily pads and bounce off them.
  next *= 1.0 - 0.5 * texture(uFloating, vUv).r;
  outColor = vec4(next, here.r, 0, 1);
}`;

export const splashVertexShader = /* glsl */ `
precision highp float;
in vec2 position;
in vec4 splash; // x, y, radius, strength
uniform vec2 uHalf;
out vec2 vAt;
out float vStrength;
void main() {
  vAt = position;
  vStrength = splash.w;
  gl_Position = vec4((splash.xy + position * splash.z * 2.5) / uHalf, 0, 1);
}`;

export const splashShader = /* glsl */ `
precision highp float;
in vec2 vAt;
in float vStrength;
out vec4 outColor;
void main() {
  float r = dot(vAt, vAt) * 6.25;
  // A dent with a raised rim, so the water level stays the same.
  outColor = vec4(vStrength * (1.0 - r * 0.5) * exp(-r * 0.5) * smoothstep(6.25, 4.5, r), 0, 0, 0);
}`;

/** The whole surface: many small waves plus the ripples. Height, slope x, slope y. */
export const surfaceShader = (waves) => /* glsl */ `
${common}
uniform sampler2D uRipples, uFloating;
uniform vec2 uHalf, uTexel;
uniform vec4 uWaves[${waves}]; // direction and wavenumber, height, phase
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf;
  // Bend the waves a little so their crests are never ruler straight.
  vec2 q = p + 0.16 * vec2(sin(p.y * 0.9 + 1.0), sin(p.x * 1.1));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${waves}; i++) {
    vec4 w = uWaves[i];
    float phase = dot(w.xy, q) + w.w;
    sum += w.z * vec3(cos(phase), -w.xy * sin(phase));
  }
  sum *= 1.0 - 0.75 * texture(uFloating, vUv).r;
  vec2 px = uTexel, unit = uTexel * uHalf * 2.0;
  sum.x += texture(uRipples, vUv).r;
  sum.y += (texture(uRipples, vUv + vec2(px.x, 0)).r - texture(uRipples, vUv - vec2(px.x, 0)).r) / (2.0 * unit.x);
  sum.z += (texture(uRipples, vUv + vec2(0, px.y)).r - texture(uRipples, vUv - vec2(0, px.y)).r) / (2.0 * unit.y);
  outColor = vec4(sum, 1);
}`;

/** Follows a sheet of light down to the floor. Where it bunches up, it is brighter. */
export const causticsVertexShader = /* glsl */ `
precision highp float;
in vec2 position;
uniform sampler2D uSurface;
uniform vec2 uHalf;
uniform float uFocus;
out vec2 vFrom;
void main() {
  vec2 slope = textureLod(uSurface, position * 0.5 + 0.5, 0.0).yz;
  vFrom = position * uHalf;
  gl_Position = vec4(position - slope * uFocus / uHalf, 0, 1);
}`;

export const causticsShader = /* glsl */ `
precision highp float;
in vec2 vFrom;
uniform vec2 uCell; // size of one pixel, in units
out vec4 outColor;
void main() {
  vec2 dx = dFdx(vFrom), dy = dFdy(vFrom);
  float area = abs(dx.x * dy.y - dx.y * dy.x);
  outColor = vec4(min(area / (uCell.x * uCell.y), 14.0), 0, 0, 1);
}`;

// ---------------------------------------------------------------- floor

/** Drawn once: pebbles over silt. Colour, with height in alpha. */
export const floorBakeShader = /* glsl */ `
${common}
uniform vec2 uHalf;

vec4 pebbles(vec2 p, float cell, float fill, float seed, vec4 under) {
  vec2 q = p / cell;
  vec2 home = floor(q);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = home + vec2(i, j);
    vec2 r = hash2(id + seed), r2 = hash2(id * 1.7 + seed + 31.0);
    if (r2.x > fill) continue;
    vec2 d = q - id - 0.2 - 0.6 * r;
    float turn = r2.y * 6.283;
    d = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * d;
    float radius = 0.3 + 0.2 * r.x;
    d /= radius * vec2(1.0, 0.68 + 0.27 * r.y);
    d += 0.16 * (vec2(noise(d * 1.6 + id * 9.0), noise(d * 1.6 - id * 7.0)) - 0.5);
    float edge = pow(pow(abs(d.x), 2.4) + pow(abs(d.y), 2.4), 1.0 / 2.4);
    if (edge >= 1.0) continue;
    float height = under.a * 0.35 + cell * radius * 0.75 * sqrt(1.0 - edge * edge) * (0.75 + 0.4 * r2.y);
    if (height <= under.a) continue;
    float tone = hash1(id * 3.1 + seed);
    vec3 color = mix(vec3(0.10, 0.115, 0.11), vec3(0.32, 0.31, 0.27), tone * tone);
    color = mix(color, vec3(0.30, 0.20, 0.11), step(0.8, hash1(id * 5.3 + seed)) * 0.7);
    color = mix(color, vec3(0.62, 0.60, 0.54), step(0.95, hash1(id * 7.9 + seed)) * 0.75);
    float grain = fbm(p * 24.0 + id * 3.0);
    color *= 0.6 + 0.8 * grain;
    color *= 1.0 + 0.5 * smoothstep(0.035, 0.0, abs(d.y * 0.7 + d.x * 0.3 + 0.25 * noise(d * 2.0 + id) - 0.2)) * step(0.72, r.y);
    under = vec4(color * smoothstep(1.0, 0.72, edge * 0.98), height);
  }
  return under;
}

vec4 ground(vec2 p) {
  float silt = fbm(p * 1.3);
  vec4 g = vec4(mix(vec3(0.05, 0.055, 0.04), vec3(0.15, 0.135, 0.09), fbm(p * 9.0)), 0.02 * silt);
  g = pebbles(p, 0.13, 1.0, 3.0, g);
  g = pebbles(p + 5.0, 0.21, 0.9, 11.0, g);
  g = pebbles(p + 9.0, 0.42, 0.55, 23.0, g);
  g = pebbles(p + 2.0, 1.25, 0.3, 47.0, g);
  return g;
}

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf;
  float e = 0.006;
  vec4 g = ground(p);
  vec2 slope = vec2(ground(p + vec2(e, 0)).a, ground(p + vec2(0, e)).a) - g.a;
  vec3 n = normalize(vec3(-slope / e, 1.3));
  // Moss settles on top of the stones, in patches.
  float moss = smoothstep(0.42, 0.68, fbm(p * 0.8 + 40.0)) * smoothstep(0.4, 0.95, n.z);
  g.rgb = mix(g.rgb, vec3(0.075, 0.125, 0.045) * (0.5 + fbm(p * 30.0)), moss * 0.72);
  g.rgb *= 0.35 + 1.05 * max(dot(n, TO_SUN), 0.0);
  outColor = vec4(g.rgb, g.a);
}`;

export const floorVertexShader = /* glsl */ `
precision highp float;
in vec2 position;
${common}
${view}
out vec3 vPlace;
void main() {
  vPlace = vec3(uCenter + position * uExtent, -DEPTH);
  gl_Position = vec4(position, 0.98, 1);
}`;

export const floorShader = /* glsl */ `
precision highp float;
in vec3 vPlace;
out vec4 outColor;
uniform sampler2D uFloor;
${common}
${view}
${lit}
void main() {
  vec4 ground = texture(uFloor, mapUv(vPlace.xy));
  outColor = vec4(underwater(ground.rgb * vec3(0.62, 0.58, 0.53), vec3(0, 0, 1), vPlace, 0.0, 1.0), vPlace.z);
}`;

// ---------------------------------------------------------------- koi

const spine = /* glsl */ `
uniform highp sampler2D uKoi;
in vec4 a;
in vec4 b;
flat out int vSkin;
out vec3 vPlace;

/** x, y, heading and height at \`s\` body lengths from the nose. */
vec4 spineAt(float s) {
  float f = clamp(s / ${REACH.toFixed(3)}, 0.0, 0.9999) * ${(JOINTS - 1).toFixed(1)};
  int i = int(f);
  return mix(texelFetch(uKoi, ivec2(i, gl_InstanceID), 0), texelFetch(uKoi, ivec2(i + 1, gl_InstanceID), 0), f - float(i));
}
void frame(float heading, out vec3 ahead, out vec3 side) {
  ahead = vec3(cos(heading), sin(heading), 0);
  side = vec3(-ahead.y, ahead.x, 0);
}
/** Shadows are drawn from the sun's side, so they use the entry point. */
void finishVertex() {
#ifdef FROM_SUN
  gl_Position = vec4(entry(vPlace) / uHalf, -vPlace.z * 0.25 - 0.3, 1);
#else
  gl_Position = project(vPlace);
#endif
}
`;

export const bodyVertexShader = /* glsl */ `
precision highp float;
precision highp int;
${common}
${view}
${spine}
uniform sampler2D uSkins;
out vec3 vNormal;
out vec4 vSkinAt; // distance from the nose, angle round the body, scale row, part
void main() {
  vec4 own = texelFetch(uKoi, ivec2(${JOINTS}, gl_InstanceID), 0);
  vec4 more = texelFetch(uKoi, ivec2(${JOINTS + 1}, gl_InstanceID), 0);
  vSkin = int(own.x + 0.5);
  float size = own.y, girth = texelFetch(uSkins, ivec2(7, vSkin), 0).y;
  vec3 ahead, side;
  if (b.w < 0.5) {
    vec4 at = spineAt(a.x);
    frame(at.z, ahead, side);
    float w = a.z * girth, h = a.w * girth;
    // Fuller shoulders than an oval, like a real koi.
    float s1 = sin(a.y), c1 = cos(a.y);
    vec2 ring = vec2(sign(s1) * pow(abs(s1), 0.88), sign(c1) * pow(abs(c1), 0.94));
    vPlace = vec3(at.xy, at.w) + (side * ring.x * w + vec3(0, 0, 1) * ring.y * h) * size;
    vec3 n = side * s1 * h + vec3(0, 0, 1) * c1 * w;
    float lean = b.x * girth * s1 * s1 * h + b.y * girth * c1 * c1 * w;
    vNormal = a.x < 0.0005 ? ahead : normalize(n + ahead * lean);
    vSkinAt = vec4(a.xy, b.z, 0);
  } else if (b.w < 1.5) {
    vec4 at = spineAt(0.082);
    frame(at.z, ahead, side);
    vNormal = normalize(ahead * a.x + side * a.y + vec3(0, 0, a.z));
    vPlace = vec3(at.xy, at.w) + (side * a.w * 0.0545 * girth + vec3(0, 0, 0.021)) * size + vNormal * 0.0125 * size;
    vSkinAt = vec4(dot(vNormal, side) * a.w, vNormal.z, dot(vNormal, ahead), 1);
  } else {
    vec4 at = spineAt(0.016 + 0.016 * a.z);
    frame(at.z, ahead, side);
    float reach = (0.036 + 0.018 * a.z) * a.x;
    float sway = 0.12 * sin(own.w * 0.8 + a.w * 2.0 + a.z) * a.x;
    vec3 way = normalize(side * a.w * (1.0 - 0.45 * a.x) + ahead * (0.35 - 0.95 * a.x + sway));
    vec3 across = vec3(-way.y, way.x, 0);
    vPlace = vec3(at.xy, at.w - 0.012 * size) + (side * a.w * (0.022 + 0.008 * a.z) + way * reach + across * a.y * 0.0032 * (1.0 - 0.75 * a.x)) * size;
    vNormal = vec3(0, 0, 1);
    vSkinAt = vec4(0, 0, 0, 2);
  }
  finishVertex();
}`;

export const finVertexShader = /* glsl */ `
precision highp float;
precision highp int;
${common}
${view}
${spine}
out vec4 vFin; // out from the body, across, kind, crease
void main() {
  vec4 own = texelFetch(uKoi, ivec2(${JOINTS}, gl_InstanceID), 0);
  vec4 more = texelFetch(uKoi, ivec2(${JOINTS + 1}, gl_InstanceID), 0);
  vSkin = int(own.x + 0.5);
  float size = own.y, spread = own.z, phase = own.w, longer = more.x;
  float out1 = a.x, over = a.y, crease = 0.0;
  vec3 ahead, side;
  if (a.z < 1.5) {
    bool front = a.z < 0.5;
    vec4 at = spineAt(front ? 0.235 : 0.53);
    frame(at.z, ahead, side);
    vec3 away = side * a.w;
    float flap = sin(phase * 0.62 + a.w * 0.5 + (front ? 0.0 : 1.6));
    float open = front ? mix(0.62, 1.28, spread) + 0.17 * flap : mix(0.42, 0.72, spread) + 0.08 * flap;
    float fan = (front ? 1.02 : 0.72) * mix(0.72, 1.0, spread);
    // The tips trail behind the root.
    float angle = open - over * fan - 0.2 * out1 * out1 * (front ? cos(phase * 0.62 + a.w * 0.5) * 0.7 + 0.6 : 0.8);
    float rim = pow(sin(PI * mix(0.24, 0.94, over)), 0.55) * (1.0 + 0.018 * sin(over * 44.0));
    float reach = (front ? 0.155 : 0.088) * mix(1.0, longer, 0.8) * rim;
    crease = 0.05 * sin(over * 17.0 + phase * 0.5) * out1;
    vec3 way = away * sin(angle) - ahead * cos(angle);
    vPlace = vec3(at.xy, at.w)
      + (away * b.x * 0.8 - ahead * over * (front ? 0.034 : 0.026) + way * reach * out1
      + vec3(0, 0, -b.y * 0.42 + (0.10 * flap - 0.06) * reach * 3.0 * out1 + crease * 0.1)) * size;
  } else if (a.z < 2.5) {
    // The back fin stands up and leans over as the koi turns.
    float s = 0.36 + 0.36 * over + out1 * 0.075;
    vec4 at = spineAt(s);
    frame(at.z, ahead, side);
    float tall = 0.082 * mix(1.0, longer, 0.45) * smoothstep(-0.02, 0.1, over) * mix(1.0, 0.42, smoothstep(0.05, 1.0, over)) * (1.0 + 0.03 * sin(over * 60.0));
    float lean = clamp(more.y * 0.7 + 0.32 * sin(phase * 0.5 - over * 3.0) + 0.22, -0.95, 0.95);
    vPlace = vec3(at.xy, at.w) + (side * out1 * tall * lean + vec3(0, 0, b.y * 0.97 + out1 * tall * 0.6)) * size;
    crease = lean * 0.4;
  } else {
    float wide = abs(over);
    float reach = 0.225 * longer * mix(0.56, 1.0, pow(wide, 1.25)) * (1.0 - 0.16 * smoothstep(0.86, 1.0, wide));
    float s = 0.965 + reach * out1 * (1.0 - 0.07 * wide * wide);
    vec4 at = spineAt(s);
    frame(at.z, ahead, side);
    float open = 0.4 + 0.13 * sin(phase * 0.5) + 0.12 * spread;
    float lateral = over * mix(0.009, 0.225 * mix(1.0, longer, 0.55) * open, pow(out1, 1.12));
    crease = 0.10 * sin(over * 9.0 - phase * 0.9 + out1 * 3.0) * out1;
    vPlace = vec3(at.xy, at.w) + (side * (lateral + crease * 0.06) + vec3(0, 0, over * 0.055 * out1 + crease * 0.12)) * size;
  }
  vFin = vec4(out1, over, a.z, crease);
  finishVertex();
}`;

export const shadowShader = /* glsl */ `
precision highp float;
in vec3 vPlace;
out vec4 outColor;
void main() { outColor = vec4(vPlace.z, 0, 0, 1); }`;

const skins = /* glsl */ `
uniform sampler2D uSkins;
flat in int vSkin;
vec4 trait(int i) { return texelFetch(uSkins, ivec2(i, vSkin), 0); }
/** The noise value that leaves this share of the skin covered. */
float level(float cover) { return mix(0.76, 0.27, cover); }
`;

export const bodyShader = /* glsl */ `
precision highp float;
precision highp int;
in vec3 vPlace;
in vec3 vNormal;
in vec4 vSkinAt;
out vec4 outColor;
${common}
${view}
${lit}
${skins}

const float ROWS = 8.5; // scales per radian round the body

/** The scale under \`p\`: its id, and where in it. Those nearer the head lie on top. */
vec4 scaleAt(vec2 p) {
  for (int k = 0; k < 4; k++) {
    float row = floor(p.x) - 1.0 + float(k) * 1.0;
    float shift = 0.5 * mod(row, 2.0);
    float column = floor(p.y - shift + 0.5) + shift;
    vec2 d = vec2((p.x - row) / 2.0, (p.y - column) / 0.62);
    // Each scale is a rounded shape reaching two rows back.
    if (d.x >= 0.0 && d.x * d.x + d.y * d.y < 1.0) return vec4(row, column, d);
  }
  return vec4(floor(p.x), floor(p.y), 0.5, 0.0);
}

void main() {
  vec4 base = trait(0), hi = trait(1), sumi = trait(2), net = trait(3), t4 = trait(4), t5 = trait(5), t7 = trait(7);
  float metallic = base.a, seed = t5.w;
  vec3 n = normalize(vNormal);

  if (vSkinAt.w > 1.5) {
    outColor = vec4(underwater(mix(base.rgb, vec3(0.4, 0.26, 0.16), 0.6) * 0.8, n, vPlace, 0.0, 1.0), vPlace.z);
    return;
  }
  if (vSkinAt.w > 0.5) {
    // An eye: dark pupil, thin gold ring.
    float out1 = length(vec2(vSkinAt.x - 0.62, vSkinAt.z)) ;
    float up = vSkinAt.y;
    float d = length(vec2(vSkinAt.z, up - 0.55));
    vec3 color = mix(vec3(0.008), vec3(0.62, 0.42, 0.14), smoothstep(0.52, 0.6, d));
    color = mix(color, base.rgb * 0.5, smoothstep(0.78, 0.95, d));
    outColor = vec4(underwater(color, n, vPlace, 1.6, 90.0), vPlace.z);
    return;
  }

  float s = vSkinAt.x, around = vSkinAt.y;
  float head = 1.0 - smoothstep(0.185, 0.215, s - 0.022 * cos(around * 1.5));
  float scaly = (1.0 - head) * (1.0 - t5.y);

  // Scales sit on a grid that narrows with the body.
  vec2 grid = vec2(vSkinAt.z * 7.4, around * ROWS);
  float px = max(length(dFdx(grid)), length(dFdy(grid)));
  float fine = 1.0 - smoothstep(0.3, 0.95, px);
  vec4 cell = scaleAt(grid);
  float rim = length(cell.zw);
  float tone = hash1(cell.xy + seed);

  // Markings are laid out by true distance, and their edges follow the scales.
  vec2 skin = vec2(s, around * 0.085);
  vec2 nudge = scaly * fine * vec2(cell.z - 0.5, cell.w) * vec2(0.014, 0.006);
  vec2 m = skin - nudge * 0.8;
  float top = abs(around);
  vec2 warp = vec2(fbm(m * 9.0 + seed), fbm(m * 9.0 - seed)) - 0.5;
  float soft = 0.006 + 0.012 * px;

  float hiField = fbm((m + warp * 0.07) * vec2(5.2, 6.6) * t4.x + seed * 1.7);
  // Clean nose, tail root and belly, as breeders like them.
  hiField -= 0.34 * smoothstep(0.075, 0.03, s) + 0.36 * smoothstep(0.88, 0.96, s) + 0.24 * smoothstep(1.0, 1.65, top);
  float hiAmount = hi.a > 0.0 ? smoothstep(-soft, soft, hiField - level(hi.a)) : 0.0;
  float flank = t4.w * smoothstep(-0.06, 0.06, top - 1.12 + 0.55 * (fbm(m * 14.0 + seed) - 0.5) + 0.25 * smoothstep(0.2, 0.1, s));
  hiAmount = max(hiAmount, flank);
  // One round red spot, centred on the head.
  vec2 spot = (skin - vec2(0.115, 0.0)) / vec2(0.043, 0.037) + warp * 0.35;
  hiAmount = max(hiAmount, t5.x * smoothstep(1.06, 0.98, length(spot)));

  float sumiField = fbm((m + warp * 0.05) * vec2(6.4, 5.4) * t4.y + seed * 3.1 + 50.0);
  sumiField -= (1.0 - t4.z) * (0.5 * smoothstep(0.24, 0.2, s) + 0.2 * smoothstep(0.8, 1.4, top));
  float sumiAmount = sumi.a > 0.0 ? smoothstep(-soft, soft, sumiField - level(sumi.a)) : 0.0;

  vec3 color = base.rgb;
  // Net patterned koi have a pale, smooth head.
  color = mix(color, vec3(0.80, 0.82, 0.82), head * t7.x);
  vec3 red = hi.rgb * (0.86 + 0.28 * fbm(m * 7.0 + 20.0));
  color = mix(color, red, hiAmount);
  color = mix(color, sumi.rgb, sumiAmount);

  // Dark or pale edges on each scale.
  float edge = smoothstep(0.55, 0.98, rim);
  float back = smoothstep(1.75, 0.95, top);
  float netAmount = net.a * scaly * mix(back, 1.0, 0.25) * (1.0 - 0.45 * hiAmount) * (1.0 - sumiAmount);
  color = mix(color, net.rgb, netAmount * mix(0.42, edge * 0.92, fine));
  color *= 1.0 + scaly * fine * (0.16 * (tone - 0.5) - 0.24 * smoothstep(0.86, 1.0, rim) + 0.10 * smoothstep(0.75, 0.3, rim));

  // Scaleless koi carry one line of large scales down each side of the back fin.
  if (t5.z > 0.0) {
    vec2 g = vec2(vSkinAt.z * 3.3, (top - 0.13) * 5.5);
    vec2 c = vec2(fract(g.x) - 0.5, g.y);
    float plate = smoothstep(0.58, 0.46, length(c * vec2(1.0, 0.95))) * smoothstep(0.2, 0.25, s) * smoothstep(0.97, 0.9, s);
    color = mix(color, net.rgb * (0.7 + 1.1 * smoothstep(0.2, 0.5, length(c))), plate * 0.92);
  }

  // The head: gill covers, nostrils and mouth.
  float gill = s - 0.182 + 0.05 * (top - 0.75) * (top - 0.75);
  color *= 1.0 - 0.42 * smoothstep(0.006, 0.0, abs(gill)) * smoothstep(0.45, 0.8, top);
  color *= 1.0 - 0.10 * head * smoothstep(0.012, 0.0, abs(abs(around * 0.085) - 0.026)) * smoothstep(0.05, 0.1, s);
  vec2 nostril = vec2(s - 0.043, (top - 0.62) * 0.045);
  color *= 1.0 - 0.75 * smoothstep(0.0052, 0.0028, length(nostril));
  color = mix(color, color * vec3(0.92, 0.72, 0.66), smoothstep(0.022, 0.006, s) * 0.7);

  // The body fades into the tail fin.
  color = mix(color, trait(6).rgb, smoothstep(0.955, 1.0, s + 0.02 * tone) * 0.85);

  // Tilt each scale so it catches the light by itself.
  float bump = scaly * fine;
  vec2 away = vec2(dFdx(rim), dFdy(rim));
  vec3 dpx = dFdx(vPlace), dpy = dFdy(vPlace);
  vec2 slope = away / max(vec2(length(dpx.xy), length(dpy.xy)), 1e-5);
  n = normalize(n + bump * 0.0085 * vec3(slope.x, slope.y, 0.0) * smoothstep(0.35, 0.95, rim) * step(length(slope), 220.0)
    + bump * 0.10 * vec3(tone - 0.5, fract(tone * 7.0) - 0.5, 0.0));

  float gloss = mix(0.30, 1.05, metallic) * (0.75 + 0.5 * tone * scaly);
  color *= 1.0 - 0.12 * metallic;
  vec3 result = underwater(color, n, vPlace, gloss, mix(46.0, 16.0, metallic));
  outColor = vec4(result, vPlace.z);
}`;

export const finShader = /* glsl */ `
precision highp float;
precision highp int;
in vec3 vPlace;
in vec4 vFin;
out vec4 outColor;
${common}
${view}
${lit}
${skins}
void main() {
  vec4 base = trait(0), hi = trait(1), sumi = trait(2), t4 = trait(4), t5 = trait(5), fin = trait(6);
  float out1 = vFin.x, over = vFin.y;
  bool tail = vFin.z > 2.5, dorsal = !tail && vFin.z > 1.5;
  // Rays split in two on their way out.
  float count = tail ? 15.0 : dorsal ? 20.0 : 15.0;
  float at = over * count + 0.12 * sin(out1 * 9.0 + over * 20.0);
  float px = fwidth(at);
  float ray = smoothstep(0.24 + px, 0.05, abs(fract(at) - 0.5));
  float split = smoothstep(0.24 + px * 2.0, 0.05, abs(fract(at * 2.0) - 0.5)) * smoothstep(0.35, 0.75, out1);
  ray = max(ray * (1.0 - 0.5 * out1), split * 0.8) * (1.0 - smoothstep(0.5, 1.2, px));

  vec3 color = fin.rgb;
  float mottle = fbm(vec2(over * 3.0 + vFin.z * 5.0, out1 * 2.0) + t5.w);
  // Showa and Utsuri have black at the root of each fin.
  float black = fin.a * smoothstep(0.52, 0.36, out1 + 0.45 * (mottle - 0.5));
  if (dorsal) {
    color = mix(color, hi.rgb, hi.a > 0.0 ? smoothstep(0.5, 0.56, mottle) * 0.8 : 0.0);
    black = max(black, sumi.a > 0.0 ? smoothstep(0.56, 0.6, noise(vec2(over * 4.0, out1) + t5.w * 2.0)) : 0.0);
  }
  if (sumi.a > 0.0 && fin.a < 0.5 && !dorsal) black = max(black, 0.8 * ray * smoothstep(0.52, 0.6, noise(vec2(over * 5.0, 3.0) + t5.w)));
  color = mix(color, sumi.rgb, black);
  color *= 0.80 + 0.32 * ray;

  float alpha = mix(0.82, 0.30, smoothstep(0.0, 0.95, out1)) + 0.26 * ray + 0.25 * black;
  alpha *= smoothstep(1.0, 0.93, out1) * 0.35 + 0.65;
  if (dorsal) alpha = max(alpha, 0.62);
  vec3 n = normalize(vec3(vFin.w * 1.6 + 0.12 * (ray - 0.5), 0.1, 1.0));
  outColor = vec4(underwater(color, n, vPlace, 0.16 + 0.35 * base.a, 24.0), clamp(alpha, 0.0, 0.96));
}`;

// ---------------------------------------------------------------- things that float

export const floatVertexShader = /* glsl */ `
precision highp float;
in vec2 position;
in vec4 place; // x, y, turn, radius
in vec4 kind;  // seed, kind, height
${common}
${view}
uniform sampler2D uSurface;
out vec2 vAt;
out vec2 vTilt;
flat out vec4 vKind;
flat out float vTurn;
out vec3 vPlace;
void main() {
  vAt = position * 1.1;
  vKind = vec4(kind.xyz, place.w);
  vTurn = place.z;
  float c = cos(place.z), s = sin(place.z);
  vec2 middle = place.xy;
  vec3 water = vec3(0.0);
#ifndef FROM_SUN
  // Bob and lean with the water.
  water = textureLod(uSurface, mapUv(middle), 3.0).xyz;
#endif
  vTilt = water.yz;
  vPlace = vec3(middle + mat2(c, s, -s, c) * vAt * place.w - water.yz * 0.05, kind.z);
#ifdef FROM_SUN
  gl_Position = vec4(entry(vPlace) / uHalf, -vPlace.z * 0.25 - 0.3, 1);
#else
  gl_Position = project(vPlace);
#endif
}`;

const floating = /* glsl */ `
in vec2 vAt;
flat in vec4 vKind;
flat in float vTurn;
in vec3 vPlace;

/** How far outside a lily pad this is, where its radius is 1. */
float padEdge(vec2 p) {
  float angle = atan(p.y, p.x), r = length(p);
  float wavy = 0.965 + 0.014 * sin(angle * 5.0 + vKind.x * 40.0) + 0.009 * sin(angle * 11.0 + vKind.x * 90.0);
  float d = r - wavy;
  // The notch, with rounded shoulders.
  float open = 0.10 + 0.13 * fract(vKind.x * 7.3);
  float cut = (open - abs(angle)) * r;
  float round1 = 0.09;
  vec2 q = max(vec2(d, cut) + round1, 0.0);
  return min(max(d, cut) + round1, 0.0) + length(q) - round1;
}

/** One petal of a lotus, pointing along x. Negative inside. */
float petal(vec2 p, float reach, float width) {
  float t = clamp(p.x / reach, 0.0, 1.0);
  float half1 = width * pow(sin(PI * pow(t, 0.72)), 0.75) * (1.0 - 0.18 * t);
  return max(abs(p.y) - half1, max(p.x - reach, -p.x));
}
`;

/** Shadow of whatever floats, and with MASK, where the water is covered. */
export const floatShadowShader = /* glsl */ `
precision highp float;
out vec4 outColor;
${common}
${floating}
void main() {
  float d = vKind.y < 0.5 ? padEdge(vAt) : length(vAt) - (vKind.y < 1.5 ? 0.8 + 0.1 * cos(atan(vAt.y, vAt.x) * 9.0) : 0.8);
  if (d > 0.0) discard;
#ifdef MASK
  if (vKind.y > 1.5) discard;
  outColor = vec4(1);
#else
  outColor = vec4(vPlace.z, 0, 0, 1);
#endif
}`;

export const floatShader = /* glsl */ `
precision highp float;
out vec4 outColor;
in vec2 vTilt;
${common}
${view}
${floating}
${finishGLSL}
uniform sampler2D uShadow;

float shade(vec3 p) {
  float sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float far = sqrt((float(i) + 0.5) / 12.0) * 0.035, angle = float(i) * 2.39996;
    sum += smoothstep(0.03, 0.07, textureLod(uShadow, mapUv(entry(p) + far * vec2(cos(angle), sin(angle))), 0.0).r - p.z);
  }
  return 1.0 - sum / 12.0;
}
vec2 toOwn(vec2 v) { return mat2(cos(vTurn), -sin(vTurn), sin(vTurn), cos(vTurn)) * v; }
vec2 toWorld(vec2 v) { return mat2(cos(vTurn), sin(vTurn), -sin(vTurn), cos(vTurn)) * v; }

vec4 lilyPad() {
  float d = padEdge(vAt), aa = fwidth(d);
  float cover = smoothstep(aa * 0.5, -aa * 0.5, d);
  float angle = atan(vAt.y, vAt.x), r = length(vAt), seed = vKind.x;
  // Veins fork on their way to the rim.
  float count = 17.0;
  float spoke = (angle / (2.0 * PI)) * count + 0.10 * sin(r * 7.0 + seed * 30.0 + angle * 3.0);
  float f = abs(fract(spoke) - 0.5) * 2.0 * PI * r / count;
  float fork = smoothstep(0.42, 1.0, r);
  float g = abs(abs(fract(spoke) - 0.5) - 0.25 * fork) * 2.0 * PI * r / count;
  float vein = smoothstep(0.022, 0.0, mix(f, g, step(0.42, r)) - 0.004) * smoothstep(1.0, 0.7, r);
  float small = smoothstep(0.35, 0.65, noise(vec2(spoke * 9.0, r * 34.0)));

  vec3 young = vec3(0.17, 0.33, 0.045), old = vec3(0.045, 0.165, 0.045);
  vec3 color = mix(young, old, fract(seed * 13.7) * 0.85);
  color *= 0.78 + 0.5 * fbm(vAt * 3.5 + seed * 60.0) + 0.10 * (small - 0.5);
  color = mix(color, color * 1.55 + vec3(0.02, 0.03, 0.0), vein * 0.75);
  color = mix(color, vec3(0.30, 0.35, 0.10), smoothstep(0.16, 0.0, r) * 0.6);
  float rust = smoothstep(0.62, 0.78, fbm(vAt * 2.6 + seed * 25.0)) * smoothstep(0.3, 0.95, r) * step(0.45, fract(seed * 5.1));
  color = mix(color, vec3(0.27, 0.13, 0.035), rust * 0.7);
  color = mix(color, vec3(0.30, 0.10, 0.05), smoothstep(-0.05, -0.008, d) * 0.55);

  // Gently cupped, with a raised rim.
  vec2 outward = vAt / max(r, 1e-3);
  float cup = -0.10 * smoothstep(0.0, 0.5, r) - 0.5 * smoothstep(-0.09, 0.0, d) + 0.10 * sin(angle * 5.0 + seed * 20.0) * r;
  vec3 n = vec3(toWorld(outward) * cup - vTilt * 0.8, 1.0);
  n.xy += 0.10 * toWorld(vec2(-outward.y, outward.x)) * (fract(spoke) - 0.5) * smoothstep(0.1, 0.5, r);

  // A few beads of water.
  float bead = 0.0, spark = 0.0;
  for (int i = 0; i < 5; i++) {
    vec2 h = hash2(vec2(seed * 91.0, float(i) + 3.0));
    float size = 0.018 + 0.036 * hash1(vec2(seed * 17.0, float(i)));
    vec2 q = (vAt - 0.72 * sqrt(h.x) * vec2(cos(h.y * 5.0 + 0.6), sin(h.y * 5.0 + 0.6))) / size;
    float l = length(q);
    if (l < 1.0) {
      bead = smoothstep(1.0, 0.8, l);
      vec2 w = toWorld(q);
      n = normalize(vec3(w * 0.9, 1.0));
      color *= 1.0 + 0.45 * dot(w, SLANT);
      spark = smoothstep(0.32, 0.12, length(w - TO_SUN.xy * 0.95));
    }
  }
  n = normalize(n);
  float sun = shade(vPlace);
  vec3 light = vec3(0.42, 0.52, 0.55) * (0.6 + 0.4 * n.z) + vec3(1.75, 1.62, 1.35) * max(dot(n, TO_SUN), 0.0) * sun;
  vec3 halfway = normalize(TO_SUN + vec3(0, 0, 1));
  color = color * light + 0.13 * pow(max(dot(n, halfway), 0.0), 28.0) * sun + spark * 1.3 * sun;
  return vec4(color, cover);
}

vec4 lotus() {
  vec4 result = vec4(0.0);
  float seed = vKind.x;
  vec3 tint = mix(vec3(0.93, 0.36, 0.52), vec3(0.96, 0.90, 0.88), step(0.5, fract(seed * 9.7)));
  vec2 sun = -SLANT / length(SLANT);
  for (int ring = 0; ring < 4; ring++) {
    float k = float(ring);
    float count = ring == 0 ? 9.0 : ring == 1 ? 8.0 : ring == 2 ? 7.0 : 5.0;
    float reach = 0.98 - 0.205 * k;
    for (int side = 0; side < 2; side++) for (int i = 0; i < 9; i++) {
      // Every other petal first, so neighbours overlap.
      if (float(i) >= count || (i & 1) != side) continue;
      float jitter = hash1(vec2(float(i) + seed * 40.0, k));
      float angle = (float(i) + 0.5 * k + 0.24 * (jitter - 0.5)) / count * 2.0 * PI + seed * 6.0;
      float c = cos(angle), s = sin(angle);
      vec2 q = mat2(c, -s, s, c) * vAt;
      float own = reach * (0.92 + 0.12 * jitter), wide = own * (0.27 + 0.02 * k);
      float d = petal(q, own, wide);
      float aa = max(fwidth(length(vAt)), 1e-4);
      // Each petal darkens what lies just behind it.
      result.rgb *= 1.0 - 0.38 * smoothstep(0.075, 0.0, petal(q + mat2(c, -s, s, c) * toOwn(sun) * 0.03, own, wide)) * smoothstep(0.0, 0.2, q.x);
      float cover = smoothstep(aa, -aa * 0.2, d);
      if (cover <= 0.0) continue;
      float t = q.x / own, v = q.y / wide;
      vec3 color = mix(vec3(0.97, 0.90, 0.80), tint, smoothstep(0.1, 0.95, t + 0.12 * abs(v)));
      color *= 1.0 - 0.10 * smoothstep(0.35, 0.0, abs(fract(v * 5.0 + 0.5) - 0.5)) * smoothstep(1.0, 0.5, t);
      vec2 lean = toWorld(vec2(c, s)) * (0.55 - 0.75 * t) * -0.9 + toWorld(vec2(-s, c)) * v * -0.75;
      vec3 n = normalize(vec3(lean, 1.0));
      vec3 light = vec3(0.42, 0.46, 0.52) + vec3(1.05, 0.98, 0.86) * max(dot(n, TO_SUN), 0.0);
      light *= 0.62 + 0.38 * smoothstep(0.0, 0.5, t);
      result = mix(result, vec4(color * light, 1.0), cover);
    }
  }
  // Golden stamens around a green seed pod.
  float r = length(vAt), angle = atan(vAt.y, vAt.x);
  float stamen = smoothstep(0.30, 0.26, r + 0.035 * sin(angle * 31.0 + seed * 9.0)) * step(0.01, result.a);
  result.rgb = mix(result.rgb, vec3(0.95, 0.60, 0.09) * (0.55 + 0.55 * abs(sin(angle * 15.5 + seed))) * (0.6 + 1.6 * r), stamen);
  float pod = smoothstep(0.135, 0.12, r);
  vec2 dots = vAt * 19.0;
  vec3 green = mix(vec3(0.45, 0.55, 0.13), vec3(0.16, 0.22, 0.05), smoothstep(0.3, 0.18, length(fract(dots) - 0.5)));
  result.rgb = mix(result.rgb, green * (1.0 + 2.5 * dot(toWorld(vAt), sun)), pod);
  return result;
}

vec4 pellet() {
  float r = length(vAt), aa = fwidth(r);
  vec3 n = normalize(vec3(toWorld(vAt) * 0.9, 0.6));
  return vec4(vec3(0.40, 0.19, 0.07) * (0.35 + 1.2 * max(dot(n, TO_SUN), 0.0)), smoothstep(0.85, 0.85 - 2.0 * aa, r));
}

void main() {
  vec4 color = vKind.y < 0.5 ? lilyPad() : vKind.y < 1.5 ? lotus() : pellet();
  if (color.a < 0.003) discard;
  outColor = vec4(finish(color.rgb, gl_FragCoord.xy), color.a);
}`;

// ---------------------------------------------------------------- the picture

/** Looks down through the surface: bends what is below and adds what it reflects. */
export const pondShader = /* glsl */ `
${common}
uniform vec2 uHalf, uCenter, uExtent;
uniform vec2 uSpill; // how much more than the view was drawn, so its edges can bend inwards
uniform sampler2D uSurface, uBelow, uFloating;
${finishGLSL}

/** The sky above, with trees leaning in from two sides. */
vec3 sky(vec2 p) {
  float cloud = smoothstep(0.35, 0.75, fbm(p * 0.55 + 3.0));
  vec3 color = mix(vec3(0.36, 0.56, 0.80), vec3(1.0, 0.99, 0.96), cloud);
  float leaves = fbm(p * 2.6 + 11.0) * 0.6 + 0.4 * fbm(p * 7.0);
  float canopy = smoothstep(-0.10, 0.14, leaves - 0.68 + 0.17 * dot(p, vec2(0.36, 0.30)) );
  return mix(color, vec3(0.03, 0.06, 0.035), canopy);
}

void main() {
  vec2 p = uCenter + (vUv * 2.0 - 1.0) * uExtent;
  vec2 uv = p / uHalf * 0.5 + 0.5;
  vec3 water = texture(uSurface, uv).xyz;
  vec2 slope = water.yz;

  // Bend the line of sight, more for deeper things.
  vec2 look = (vUv - 0.5) * uSpill + 0.5;
  float deep = -texture(uBelow, look).a;
  vec2 bend = -slope * 0.25 / (uExtent * 2.0) * uSpill;
  deep = min(deep, -texture(uBelow, look + bend * deep).a);
  bend *= max(mix(deep, 0.9, 0.35), 0.15);
  vec3 color = vec3(texture(uBelow, look + bend * 0.965).r, texture(uBelow, look + bend).g, texture(uBelow, look + bend * 1.035).b);
  color = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.14), 0.0);

  vec3 n = normalize(vec3(-slope, 1.0));
  float fresnel = 0.02 + 0.98 * pow(1.0 - n.z, 5.0);
  // A slope throws the reflection far across the sky.
  vec3 above = sky(p * 0.55 - slope * 7.0);
  color += above * fresnel * 1.5;
  // Crests facing the light are a touch brighter, which draws every ripple.
  float relief = dot(slope, SLANT);
  color *= 1.0 + clamp(relief * 1.1, -0.22, 0.4);
  color += vec3(0.55, 0.68, 0.72) * 0.10 * max(relief, 0.0);
  vec3 halfway = normalize(normalize(vec3(-0.30, 0.37, 1.0)) + vec3(0, 0, 1));
  // Fine texture on the water breaks the sun's reflection into sparks.
  float spark = smoothstep(0.6, 0.85, noise(p * 26.0 + slope * 24.0));
  color += vec3(1.0, 0.97, 0.90) * 0.5 * spark * pow(smoothstep(0.996, 1.0, dot(n, halfway)), 2.0);
  // It is dimmer right beside and beneath a lily pad.
  color *= 1.0 - 0.45 * textureLod(uFloating, uv + SLANT * vec2(-0.12) / uHalf, 3.0).r;
  outColor = vec4(finish(color * 1.12, gl_FragCoord.xy), 1);
}`;
