// Shader code for the skin: how it moves, what is drawn on it, and how a scale looks.

import { EYE, NECK, TAIL, headToWorld } from './anatomy.js';

const vec = (v) => `vec3(${v.map((x) => x.toFixed(5)).join(', ')})`;
const eyeAt = (side) => vec(headToWorld([EYE.center[0], EYE.center[1], EYE.center[2] * side]));
export const TAIL_JOINTS = 96;

/** Moves a point from the resting sculpture to where it is now. `leg` is 1 on the legs. */
export const poseGLSL = /* glsl */ `
uniform highp sampler2D uTail; // places, then directions along and up
uniform vec4 uHeadTurn; // axis and angle
uniform vec4 uEyeTurn[2];
uniform vec2 uBlink;
uniform vec4 uSway; // a shift, then a roll
uniform float uBreath;
uniform float uThroat;

vec3 turn(vec3 p, vec3 axis, float angle) {
  float c = cos(angle), s = sin(angle);
  return p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c);
}

vec3 pose(vec3 p, float leg) {
  vec3 rest = p;
  float body = (1.0 - leg) * smoothstep(-0.95, -0.35, p.x) * smoothstep(0.78, 0.4, p.x);
  p.z *= 1.0 + 0.055 * uBreath * body;
  p.y -= 0.012 * uBreath * body * smoothstep(0.55, 0.2, p.y);

  if (p.x > 0.55 && leg < 0.99) {
    // The throat swells a little.
    float throat = smoothstep(0.62, 0.8, p.x) * smoothstep(1.32, 1.0, p.x) * smoothstep(0.52, 0.4, p.y) * (1.0 - leg);
    p.y -= uThroat * 0.022 * throat;

    int side = p.z > 0.0 ? 0 : 1;
    vec3 center = side == 0 ? ${eyeAt(1)} : ${eyeAt(-1)};
    vec3 axis = normalize(vec3(${EYE.axis[0]}, ${EYE.axis[1]}, side == 0 ? ${EYE.axis[2]} : -${EYE.axis[2]}));
    vec3 q = p - center;
    float reach = length(q);
    if (reach < 0.2) {
      float held = smoothstep(0.19, 0.13, reach) * smoothstep(-0.05, 0.7, dot(q, axis) / reach);
      // Eyelids close by drawing the ring of skin round the pupil together.
      float along = dot(q, axis);
      vec3 across = q - axis * along;
      float lid = smoothstep(0.062, 0.03, length(across)) * smoothstep(0.05, 0.08, along);
      q = axis * (along + 0.016 * lid * uBlink[side]) + across * (1.0 - 0.96 * lid * uBlink[side]);
      p = center + turn(q, uEyeTurn[side].xyz, uEyeTurn[side].w * held);
    }
    float nod = smoothstep(0.6, 1.0, rest.x) * (1.0 - leg);
    p = ${vec(NECK)} + turn(p - ${vec(NECK)}, uHeadTurn.xyz, uHeadTurn.w * nod);
  }

  float down = (${TAIL.start.toFixed(3)} - p.x) / ${(TAIL.start - TAIL.end).toFixed(3)};
  if (down > 0.0 && leg < 0.5) {
    float at = min(down, 1.0) * ${(TAIL_JOINTS - 1).toFixed(1)};
    int i = min(int(at), ${TAIL_JOINTS - 2});
    float t = at - float(i);
    vec3 place = mix(texelFetch(uTail, ivec2(i, 0), 0).xyz, texelFetch(uTail, ivec2(i + 1, 0), 0).xyz, t);
    vec3 along = normalize(mix(texelFetch(uTail, ivec2(i, 1), 0).xyz, texelFetch(uTail, ivec2(i + 1, 1), 0).xyz, t));
    vec3 up = mix(texelFetch(uTail, ivec2(i, 2), 0).xyz, texelFetch(uTail, ivec2(i + 1, 2), 0).xyz, t);
    up = normalize(up - along * dot(up, along));
    p = place + up * (p.y - ${TAIL.y.toFixed(3)}) + cross(up, along) * p.z;
  }

  // The feet hold still; everything above them rocks.
  float loose = smoothstep(0.0, 1.0, (rest.y - 0.15 - 0.05 * rest.x) / 0.36);
  p += uSway.xyz * loose;
  p.yz += vec2(p.z, 0.15 - p.y) * vec2(-1.0, 1.0) * uSway.w * loose;
  return p;
}
`;

/** The colour of a scale from its crystals and pigments: x crystal, y white, z dark, w red. */
export const inkGLSL = /* glsl */ `
vec3 crystalColor(float s) {
  s = clamp(s, 0.0, 1.0);
  vec3 c = vec3(0.13, 0.05, 0.5);
  c = mix(c, vec3(0.012, 0.11, 0.66), smoothstep(0.0, 0.14, s));
  c = mix(c, vec3(0.0, 0.34, 0.42), smoothstep(0.14, 0.3, s));
  c = mix(c, vec3(0.012, 0.31, 0.055), smoothstep(0.3, 0.45, s));
  c = mix(c, vec3(0.24, 0.45, 0.012), smoothstep(0.45, 0.6, s));
  c = mix(c, vec3(0.92, 0.6, 0.012), smoothstep(0.6, 0.72, s));
  c = mix(c, vec3(0.92, 0.22, 0.008), smoothstep(0.72, 0.85, s));
  return mix(c, vec3(0.66, 0.03, 0.012), smoothstep(0.85, 1.0, s));
}
vec3 inkColor(vec4 ink) {
  vec3 c = mix(crystalColor(ink.x), vec3(0.56, 0.02, 0.012), clamp(ink.w, 0.0, 1.0));
  c = mix(c, vec3(0.8, 0.8, 0.7) * mix(vec3(1.0), crystalColor(ink.x) + 0.35, 0.45), clamp(ink.y, 0.0, 1.0));
  return c * (1.0 - 0.93 * clamp(ink.z, 0.0, 1.0)) + vec3(0.002, 0.003, 0.004);
}
`;

/** mouthLine from anatomy.js, given t, how far along the mouth. */
export const mouthGLSL = '-0.098 + 0.052 * t * t - 0.028 * sin(3.14159 * clamp(t, 0.0, 1.0)) + 0.03 * max(0.0, 0.18 - t)';

const noiseGLSL = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** Smooth noise around 0, roughly -1 to 1. */
float wander(vec3 p) { return (noise(p) + 0.5 * noise(p * 2.03 + 7.1) + 0.25 * noise(p * 4.1 + 3.7)) * 1.143 - 1.0; }
`;
export { noiseGLSL };

/** One step for every scale at once: work out what it should become, and move it a little that way. */
export const changeGLSL = /* glsl */ `
uniform highp sampler2D uInk;
uniform highp sampler2D uRest;
uniform sampler2D uDetail;
uniform sampler2D uLeg;
uniform vec4 uNow[11];
uniform vec4 uNext[11];
uniform vec4 uFront; // where the change started, and how far it has spread
uniform float uTime;
uniform float uStep; // seconds, or below 0 to jump straight there

${noiseGLSL}

vec4 pattern(vec4 L[11], vec3 p, vec3 n, float leg, float plate, float flank, float reach, float chance) {
  float seed = L[10].z;
  float drift = uTime * 0.012;
  vec3 q = vec3(p.x, p.y, p.z * 1.4);
  float headness = smoothstep(0.7, 0.86, p.x) * (1.0 - leg);
  float tail = smoothstep(-0.8, -1.05, p.x) * (1.0 - leg);
  float back = max(0.0, -0.95 - p.x);
  // Rings on the tail go all the way round it.
  float high = mix(flank, 0.65, tail);
  // A scale picks a side by chance near a border, which gives real skin its speckled edges.
  float speck = chance - 0.5;

  float cloud = wander(q * 3.2 + vec3(seed, drift, 2.0));
  float fine = wander(q * 13.0 + vec3(3.0, seed, drift * 2.0));
  vec4 ink = mix(L[1], L[0], smoothstep(0.12, 0.62, high + 0.22 * cloud + 0.16 * speck));
  ink.x += 0.055 * cloud + 0.02 * fine;
  ink.z += 0.1 * smoothstep(-0.2, 0.7, wander(q * 5.0 + 31.0 + seed)) + 0.14 * max(0.0, fine) + 0.1 * smoothstep(0.8, 1.0, high) * (1.0 - tail);

  // Bars, closer together down the tail.
  float phase = 3.15 * p.x + 0.07 * sin(p.x * 5.0 + seed * 3.0) * (1.0 - tail) - 1.15 * back * back + 0.11 * seed;
  phase += L[9].x * (high - 0.5) + 0.17 * wander(vec3(p.x * 2.4 + seed, p.y * 2.4, drift * 1.5 + sign(p.z) * 4.0)) * (1.0 - 0.6 * tail);
  float bar = cos(6.2832 * phase);
  float split = cos(12.5664 * phase + 3.1416) * 0.55;
  bar = mix(bar, bar + split - 0.35, L[8].w * smoothstep(0.62, 0.2, high));
  bar += L[8].z * (0.5 * wander(q * 7.0 + vec3(seed * 2.0, 1.0, drift)) + 0.3 * fine) + 0.3 * speck;
  bar += L[8].y * 2.0 - 0.1 - 0.5 * smoothstep(0.3, 0.02, high) * (1.0 - tail);
  // The legs have bands of their own.
  float band = cos(reach * 17.0 + seed + 0.8 * wander(q * 8.0)) + 0.45 * speck + 0.4 * fine;
  bar = mix(bar, band, step(0.5, leg)) - 3.0 * headness - 1.6 * (1.0 - L[8].x) * step(0.12, 1.0 - L[8].x);
  ink = mix(ink, L[3], 0.85 * smoothstep(-0.22, -0.08, bar) * smoothstep(0.35, 0.05, L[9].w * 0.1));
  vec4 dark = L[2];
  dark.x += 0.03 * cloud;
  dark.z += 0.2 * fine + 0.12 * cloud + 0.12 * smoothstep(0.5, 1.2, bar);
  ink = mix(ink, dark, smoothstep(0.06, 0.16, bar) * min(1.0, L[8].x * 1.2));

  // A net of fine lines.
  float web = abs(wander(q * 5.5 + vec3(seed, drift * 2.0, 5.0)));
  float web2 = abs(wander(q * 8.0 + vec3(9.0, seed, drift * 2.0)));
  ink = mix(ink, L[3], L[9].w * (1.0 - leg) * smoothstep(0.1, 0.05, min(web, web2) + 0.05 * speck));

  // Spots, in loose groups, and single scales that stand out.
  float size = mix(26.0, 10.0, L[9].z);
  vec3 cell = q * size + vec3(seed * 3.0, 0.0, drift);
  vec3 base = floor(cell);
  float spot = 9.0;
  for (int i = 0; i < 8; i++) {
    vec3 c = base + vec3(i & 1, (i >> 1) & 1, i >> 2) - step(fract(cell), vec3(0.5)) * vec3(1.0);
    float h = hash(c + 17.0);
    if (h < L[9].y * 0.8) spot = min(spot, length(cell - c - 0.25 - 0.5 * vec3(hash(c), hash(c + 5.0), hash(c + 9.0))) / (0.2 + 0.28 * h / max(L[9].y, 0.1)));
  }
  float speckled = step(0.93 - 0.06 * L[9].y, fract(chance * 7.31)) * smoothstep(-0.2, 0.35, cloud);
  ink = mix(ink, L[5], max(smoothstep(1.05, 0.85, spot + 0.3 * speck), speckled * 0.9) * smoothstep(0.97, 0.9, flank * (1.0 - headness)) * smoothstep(0.02, 0.12, L[9].y));

  // The pale line along the side, broken into dashes.
  float height = 0.6 + 0.03 * wander(vec3(p.x * 3.0, seed, 1.0));
  float dash = 0.5 + 0.6 * wander(vec3(p.x * 9.0 + seed, 3.0, drift + sign(p.z)));
  float line = abs(high - height) - (-0.03 + 0.15 * dash) * L[10].x;
  line += 0.04 * speck + 3.0 * leg + 0.2 * smoothstep(-0.75, -0.95, p.x) + 0.2 * smoothstep(0.62, 0.78, p.x);
  vec4 shade = ink;
  shade.z = min(0.95, shade.z + 0.35);
  ink = mix(ink, shade, smoothstep(0.045, 0.015, line));
  ink = mix(ink, L[4], smoothstep(0.012, -0.004, line));

  // The face: lines spreading from the eye, pale lips, and bright plates on the casque.
  if (headness > 0.0) {
    vec3 eye = p.z > 0.0 ? ${eyeAt(1)} : ${eyeAt(-1)};
    vec3 to = p - eye;
    float away = length(to);
    float angle = atan(to.y, to.x);
    vec4 face = mix(L[0], L[6], smoothstep(0.35, 0.6, 0.5 + 0.35 * cloud + 0.4 * speck + 0.25 * smoothstep(0.3, 0.05, away)));
    float ray = cos(angle * 9.0 + 0.8 * wander(q * 6.0 + seed)) + 0.5 * speck;
    float rays = smoothstep(0.25, 0.55, ray) * smoothstep(0.3, 0.2, away + 0.05 * fine) * L[10].y;
    face = mix(face, L[2], rays);
    face.z += 0.12 * max(0.0, fine);
    // The turret has rings as well as rays.
    float turret = smoothstep(0.118, 0.1, away);
    vec4 lidInk = mix(L[6], L[2], L[10].y * smoothstep(-0.1, 0.25, cos(angle * 9.0) + 0.4 * speck));
    lidInk = mix(lidInk, L[4], smoothstep(0.03, 0.02, abs(length(to.xy) - 0.052) + 0.012 * speck) * 0.7);
    face = mix(face, lidInk, turret);
    // Head space again, for the lips.
    float along = (p.x - 1.0) * 0.9982 + (p.y - 0.61) * 0.06;
    float up = (p.y - 0.61) * 0.9982 - (p.x - 1.0) * 0.06;
    float t = (along + 0.07) / 0.5;
    float mouth = ${mouthGLSL};
    float lips = smoothstep(0.036, 0.022, abs(up - mouth + 0.004) + 0.012 * speck) * smoothstep(-0.02, 0.05, t);
    face = mix(face, L[7], lips);
    // Throat.
    face = mix(face, L[1], smoothstep(-0.13, -0.17, up + 0.02 * speck) * (1.0 - lips));
    vec4 plateInk = mix(L[4], L[6], 0.45);
    face = mix(face, plateInk, plate > 0.6 ? 0.85 : 0.0);
    ink = mix(ink, face, smoothstep(0.35, 0.65, headness + 0.4 * speck));
  }

  // No two scales quite agree.
  ink.x += (fract(chance * 13.7) - 0.5) * 0.075;
  ink.z += (fract(chance * 31.1) - 0.5) * 0.22;
  ink.y += (fract(chance * 57.3) - 0.5) * 0.06;
  return clamp(ink, vec4(0.0), vec4(1.0, 1.0, 0.95, 1.0));
}

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 p = texelFetch(uRest, at, 0).xyz;
  vec4 detail = texelFetch(uDetail, at * ivec2(2, 1), 0);
  vec4 more = texelFetch(uDetail, at * ivec2(2, 1) + ivec2(1, 0), 0);
  vec2 leg = texelFetch(uLeg, at, 0).rg;
  float chance = hash(vec3(at, 3.0) + 0.5);

  float spread = distance(p, uFront.xyz) + 0.2 * wander(p * 4.0 + 11.0) + 0.12 * chance;
  bool reached = spread < uFront.w;
  vec4 wanted = reached ? pattern(uNext, p, detail.xyz * 2.0 - 1.0, more.z, more.w, leg.x, leg.y, chance)
                        : pattern(uNow, p, detail.xyz * 2.0 - 1.0, more.z, more.w, leg.x, leg.y, chance);
  if (uStep < 0.0) {
    outColor = wanted;
    return;
  }
  vec4 ink = texelFetch(uInk, at, 0);
  // Some scales are quick and some are slow. Pigment moves faster than crystals.
  vec4 speed = vec4(0.32, 0.5, 0.6, 0.42) * (0.35 + 1.5 * fract(chance * 91.7));
  outColor = mix(ink, wanted, 1.0 - exp(-uStep * speed));
}
`;

/** Where every scale is now, and which way it faces. */
export const placeGLSL = /* glsl */ `
layout(location = 1) out vec4 outFacing;
uniform highp sampler2D uRest;
uniform sampler2D uDetail;
${poseGLSL}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec3 p = texelFetch(uRest, at, 0).xyz;
  vec3 n = normalize(texelFetch(uDetail, at * ivec2(2, 1), 0).xyz * 2.0 - 1.0);
  float leg = texelFetch(uDetail, at * ivec2(2, 1) + ivec2(1, 0), 0).z;
  vec3 u = normalize(cross(n, abs(n.y) < 0.8 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 v = cross(n, u);
  const float e = 0.003;
  vec3 a = pose(p + u * e, leg) - pose(p - u * e, leg);
  vec3 b = pose(p + v * e, leg) - pose(p - v * e, leg);
  outColor = vec4(pose(p, leg), 1.0);
  outFacing = vec4(normalize(cross(a, b)), 1.0);
}
`;
