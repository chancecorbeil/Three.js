import { Data3DTexture, HalfFloatType, DataUtils, LinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { softboxGLSL } from '../../shared/glsl.js';
import { randomizer } from '../../shared/random.js';
import { RADIUS } from './path.js';

/** Four soft random fields that repeat, for dents, frost and cloudiness. */
export function noiseTexture() {
  const N = 32;
  const random = randomizer(11);
  const data = new Uint16Array(N ** 3 * 4);
  for (let k = 0; k < 4; k++) {
    // Broad and fine lumps, each a smooth blend between random corners.
    const layers = [[4, 0.62], [8, 0.38]].map(([cells, much]) => ({ cells, much, corners: Float32Array.from({ length: cells ** 3 }, random) }));
    const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let i = 0; i < N ** 3; i++) {
      const at = [i % N, Math.floor(i / N) % N, Math.floor(i / N / N)];
      let sum = 0;
      for (const { cells, much, corners } of layers) {
        const p = at.map((x) => (x / N) * cells);
        const [x, y, z] = p.map(Math.floor);
        const [u, v, w] = p.map((a) => ease(a % 1));
        for (let c = 0; c < 8; c++) {
          const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
          const share = (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
          sum += much * share * corners[((x + a) % cells) + cells * (((y + b) % cells) + cells * ((z + d) % cells))];
        }
      }
      data[i * 4 + k] = DataUtils.toHalfFloat(sum);
    }
  }
  const texture = new Data3DTexture(data, N, N, N);
  Object.assign(texture, { format: RGBAFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping, needsUpdate: true });
  return texture;
}

/** What light does around the ice and the water: the walls, and two white lamps to glint in. */
export const surroundingsGLSL = /* glsl */ `
uniform samplerCube uAround;
uniform vec3 uMiddle, uDepths; // where the surroundings were seen from
uniform mat3 uLamps; // turns directions so that the lamps stay put for the viewer
${softboxGLSL}
/** The colour seen from p towards d. The hole nearby is taken for a straight pipe along "axis". */
vec3 towards(vec3 p, vec3 d, vec3 pipe, vec3 axis) {
  vec3 o = p - pipe;
  o -= axis * dot(o, axis);
  vec3 e = d - axis * dot(d, axis);
  float a = max(dot(e, e), 1e-4), b = dot(o, e), c = dot(o, o) - ${(RADIUS * RADIUS).toFixed(1)};
  float t = clamp((-b + sqrt(max(b * b - a * c, 0.0))) / a, 0.5, 16.0);
  return normalize(p + d * t - uMiddle);
}
/** How blurred to look so that no detail is finer than a pixel. */
float fineness(vec3 d) { return clamp(log2(max(length(dFdx(d)), length(dFdy(d))) * 128.0 + 1e-4) + 0.4, 0.0, 5.0); }
vec3 around(vec3 p, vec3 d, vec3 pipe, vec3 axis, float lod) {
  return min(textureLod(uAround, towards(p, d, pipe, axis), lod).rgb, vec3(6.0));
}
vec3 lamps(vec3 d, float soft) {
  d = d * uLamps;
  return vec3(1.0, 0.98, 0.95) * 3.4 * softbox(d, normalize(vec3(-0.55, 0.72, 0.50)), vec2(0.30, 0.20), soft)
       + vec3(0.90, 0.97, 1.0) * 2.2 * softbox(d, normalize(vec3(0.92, 0.10, 0.25)), vec2(0.07, 0.62), soft);
}
`;

export const iceVertex = /* glsl */ `
precision highp float;
in vec3 position;
in vec4 iPlace; // middle, and how far the shape reaches
in vec4 iTurn;
in vec4 iShape; // half its width, height and depth, and how round it is
in vec4 iState; // melted, frosted, its own random number, haze
in vec4 iDrip0, iDrip1, iDrip2;
in vec3 iPipe, iAxis;
uniform mat4 projectionMatrix, viewMatrix;
uniform vec3 uEye;
out vec3 vSpot;
flat out vec4 vPlace, vTurn, vShape, vState, vDrip0, vDrip1, vDrip2;
flat out vec3 vPipe, vAxis;
void main() {
  vPlace = iPlace; vTurn = iTurn; vShape = iShape; vState = iState;
  vDrip0 = iDrip0; vDrip1 = iDrip1; vDrip2 = iDrip2; vPipe = iPipe; vAxis = iAxis;
  // A square that faces the eye and just covers the ball the ice fits in.
  vec3 toEye = uEye - iPlace.xyz;
  float d = length(toEye), r = iPlace.w;
  toEye /= d;
  vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), toEye)), y = cross(toEye, x);
  float grow = d * r / sqrt(max(d * d - r * r, 1e-3)) * 1.02;
  vSpot = iPlace.xyz + (x * position.x + y * position.y) * grow;
  gl_Position = projectionMatrix * viewMatrix * vec4(vSpot, 1.0);
}`;

export const iceFragment = /* glsl */ `
precision highp float;
precision highp samplerCube;
precision highp sampler3D;
in vec3 vSpot;
flat in vec4 vPlace, vTurn, vShape, vState, vDrip0, vDrip1, vDrip2;
flat in vec3 vPipe, vAxis;
layout(location = 0) out vec4 outColor;
uniform sampler3D uNoise;
uniform vec3 uEye;
uniform float uPixel; // width of a pixel at distance 1
${surroundingsGLSL}
const float ICE = 1.31;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 back(vec3 v) { return turn(vec4(-vTurn.xyz, vTurn.w), v); }
vec4 noise(vec3 p) { return textureLod(uNoise, p + vState.z * vec3(3.1, 7.7, 5.3), 0.0); }
float melded(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

/** Distance to the ice from p. Below zero is inside. */
float ice(vec3 p) {
  vec3 q = abs(p) - (vShape.xyz - vShape.w);
  float d = length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - vShape.w;
  float size = max(vShape.x, max(vShape.y, vShape.z)), melt = vState.x;
  if (d < 0.35) {
    // The middle of one face melts into a hollow.
    float hollow = size * 0.62 * smoothstep(0.08, 0.45, melt) * smoothstep(1.0, 0.65, melt), R = size * 1.05;
    float dish = R - length(p - vec3(0.0, 0.0, vShape.z + R - hollow - 0.02));
    d = -melded(-d, -dish, 0.10);
    vec4 n = noise(p * 0.42);
    d += ((n.r - 0.5) * 0.20 + (n.g - 0.5) * 0.05) * smoothstep(0.0, 0.35, melt) * min(size * 2.0, 1.0) + (n.b - 0.5) * 0.03;
  }
  // Drips swell out of it and stretch away.
  if (vDrip0.w > 0.0) d = melded(d, length(p - vDrip0.xyz) - vDrip0.w, 0.16);
  if (vDrip1.w > 0.0) d = melded(d, length(p - vDrip1.xyz) - vDrip1.w, 0.16);
  if (vDrip2.w > 0.0) d = melded(d, length(p - vDrip2.xyz) - vDrip2.w, 0.16);
  return d;
}
vec3 slopeAt(vec3 p) {
  const vec2 e = vec2(1.0, -1.0) * 0.006;
  return normalize(e.xyy * ice(p + e.xyy) + e.yyx * ice(p + e.yyx) + e.yxy * ice(p + e.yxy) + e.xxx * ice(p + e.xxx));
}
/** From p, inside, to the far side. */
float through(vec3 p, vec3 d, int most) {
  float t = 0.03;
  for (int i = 0; i < most; i++) {
    float h = -ice(p + d * t);
    if (h < 0.002) break;
    t += max(h, 0.006);
  }
  return t;
}

void main() {
  vec3 eye = back(uEye - vPlace.xyz), ray = back(normalize(vSpot - uEye));
  float b = dot(eye, ray), c = dot(eye, eye) - vPlace.w * vPlace.w, disc = b * b - c;
  if (disc < 0.0) discard;
  disc = sqrt(disc);
  float t = max(-b - disc, 0.02), end = -b + disc, nearest = 1e3, tNear = t, h = 0.0;
  bool hit = false;
  for (int i = 0; i < 56 && t < end; i++) {
    h = ice(eye + ray * t);
    if (h < nearest) { nearest = h; tNear = t; }
    if (h < 0.0012) { hit = true; break; }
    t += h * 0.86;
  }
  float pixel = uPixel * tNear;
  float cover = hit ? 1.0 : clamp(1.0 - nearest / (pixel * 1.4), 0.0, 1.0);
  if (cover < 0.01) discard;
  vec3 p = eye + ray * (hit ? t : tNear), n = slopeAt(p);
  if (!hit) p -= n * nearest;

  float melt = vState.x, frost = vState.y;
  vec3 pipe = vPipe, axis = vAxis;
  // Frost is a rough white skin, thicker in some places than others.
  vec4 rough = noise(p * 2.6), rougher = noise(p * 6.1 + 0.4);
  float skin = frost * smoothstep(0.30, 0.62, rough.g * 0.65 + rougher.a * 0.35);
  vec3 grain = (vec3(rougher.r, rougher.g, rougher.b) - 0.5) * (0.05 * frost + 0.50 * skin);
  vec3 smooth_ = n;
  n = normalize(n + grain);
  float facing = max(dot(n, -ray), 0.0), fresnel = 0.025 + 0.975 * pow(1.0 - facing, 5.0);
#define SEEN(q, d, l) around(turn(vTurn, q) + vPlace.xyz, turn(vTurn, d), pipe, axis, l)
#define GLINT(d, s) lamps(turn(vTurn, d), s)

  vec3 ambient = SEEN(p, n, 6.0);
  float grey = dot(ambient, vec3(0.3, 0.5, 0.2));
  vec3 white = mix(ambient, vec3(grey), 0.45) * 0.70 + vec3(0.26, 0.40, 0.52);

  // Into the ice and out of the far side.
  vec3 inward = refract(ray, normalize(smooth_ + grain * 0.12), 1.0 / ICE), start = p - smooth_ * 0.012;
  float len = through(start, inward, 34);
  vec3 q = start + inward * len, m = slopeAt(q);

  // What is caught inside: a milky heart, fine bubbles and cracks.
  float size = max(vShape.x, max(vShape.y, vShape.z)), milk = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 s = start + inward * len * (float(i) + 0.5) / 6.0;
    float heart = smoothstep(0.62, 0.0, length(s / vShape.xyz) + (noise(s * 0.9).a - 0.5) * 1.3);
    milk += heart * smoothstep(0.35, 0.75, noise(s * vec3(3.2, 3.2, 1.1)).b);
  }
  milk = 1.0 - exp(-milk / 6.0 * len * 2.6 * (1.0 - 0.8 * melt));
  float crack = 0.0;
  vec3 flash = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 k = fract(vec3(0.731, 0.417, 0.913) * (vState.z * 17.0 + float(i) * 3.7 + 1.0) * vec3(5.3, 7.1, 3.9)) * 2.0 - 1.0;
    vec3 across = normalize(k + 0.01);
    float at = ((k.y * 0.45) * size + (noise(start * 0.7).r - 0.5) * 0.25 - dot(start, across)) / dot(inward, across);
    if (at < 0.0 || at > len) continue;
    vec3 s = start + inward * at;
    vec4 f = noise(s * 1.5 + float(i) * 0.37);
    float there = smoothstep(0.50, 0.56, f.r) * smoothstep(1.0, 0.7, length(s / vShape.xyz) * 0.8);
    float feather = 0.35 + 0.65 * smoothstep(0.45, 0.7, noise(s * 5.0).g);
    float edge = smoothstep(0.045, 0.0, abs(f.r - 0.53));
    float glance = pow(1.0 - abs(dot(inward, across)), 3.0);
    crack += there * feather * (0.10 + 0.8 * glance) + edge * 0.30;
    flash += there * GLINT(reflect(inward, across), 0.25) * 0.35;
  }
  crack = min(crack, 1.0) * (1.0 - 0.45 * melt);
  float bubble = 0.0;
  for (int i = 0; i < 9; i++) {
    vec3 k = fract(vec3(0.7548, 0.5698, 0.3247) * (float(i) + 1.0 + vState.z * 31.0) * vec3(1.0, 1.7, 2.3)) * 2.0 - 1.0;
    vec3 o = start - k * vShape.xyz * 0.62;
    float along = -dot(o, inward), r = size * (0.028 + 0.04 * fract(float(i) * 0.618));
    if (along < 0.0 || along > len) continue;
    float l = length(o + inward * along) / r;
    bubble += smoothstep(1.06, 0.94, l) * (0.10 + 0.75 * pow(min(l, 1.0), 5.0)) + 0.8 * smoothstep(0.30, 0.18, length((o + inward * along) / r - vec3(0.3, 0.4, 0.2)));
  }
  bubble = min(bubble, 1.0);

  vec3 seen = vec3(0.0);
  vec3 out0 = refract(inward, -m, ICE);
  if (dot(out0, out0) < 0.01) {
    // The far side is too steep to leave by, so it acts as a mirror.
    vec3 again = reflect(inward, m);
    start = q - m * 0.012;
    float more = through(start, again, 22);
    len += more;
    q = start + again * more;
    m = slopeAt(q);
    inward = again;
    out0 = refract(inward, -m, ICE);
    if (dot(out0, out0) < 0.01) out0 = normalize(reflect(inward, m) + m * 1.2);
  }
  // Each colour bends by its own amount.
  vec3 red = refract(inward, -m, ICE - 0.022), blue = refract(inward, -m, ICE + 0.026);
  if (dot(red, red) < 0.01) red = out0;
  if (dot(blue, blue) < 0.01) blue = out0;
  float blur = max(fineness(towards(turn(vTurn, q) + vPlace.xyz, turn(vTurn, out0), pipe, axis)), 4.0 * skin);
  seen = vec3(SEEN(q, red, blur).r, SEEN(q, out0, blur).g, SEEN(q, blue, blur).b);
  seen += GLINT(out0, 0.12) * 0.55;
  seen *= exp(-len * vec3(0.42, 0.13, 0.05)) * vec3(1.0, 1.08, 1.14);
  seen = seen * 0.96 + 0.02;

  seen += flash * (1.0 - milk);
  seen = mix(seen, white, 0.80 * milk);
  seen = mix(seen, white * 1.15, 0.75 * crack);
  seen = mix(seen, white * 1.3, 0.8 * bubble);

  // The outside: frost, then the gloss of water over ice.
  float lit = 0.55 + 0.45 * dot(turn(vTurn, n) * uLamps, normalize(vec3(-0.4, 0.8, 0.45)));
  seen = mix(seen, white * (0.45 + 0.85 * lit), 0.62 * skin + 0.06 * frost);
  vec3 bounce = reflect(ray, n);
  float wet = 1.0 - 0.75 * skin;
  seen = mix(seen, SEEN(p, bounce, 0.5 + 4.0 * skin) * 1.15 + 0.10, fresnel * wet);
  seen += GLINT(bounce, 0.03 + 0.4 * skin) * (0.16 + 0.84 * fresnel) * wet;
  // A pale rim, so that clear ice still stands out from a busy wall.
  seen += white * 0.45 * pow(1.0 - max(dot(smooth_, -ray), 0.0), 3.0);

  seen = mix(seen, uDepths, vState.w);
  outColor = vec4(seen, 1.0) * cover;
}`;

export const dropVertex = /* glsl */ `
precision highp float;
in vec3 position;
in vec4 iPlace;
in vec4 iAxis; // the way the hole runs there, and a random number
in vec3 iPipe;
uniform mat4 projectionMatrix, viewMatrix;
uniform vec3 uEye;
out vec2 vUv;
flat out vec4 vPlace, vAxis;
flat out vec3 vPipe, vRight, vUp, vToEye;
void main() {
  vUv = position.xy * 1.15;
  vPlace = iPlace; vAxis = iAxis; vPipe = iPipe;
  vToEye = normalize(uEye - iPlace.xyz);
  vRight = normalize(cross(vec3(0.0, 1.0, 0.0), vToEye));
  vUp = cross(vToEye, vRight);
  vec3 at = iPlace.xyz + (vRight * vUv.x + vUp * vUv.y) * iPlace.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

export const dropFragment = /* glsl */ `
precision highp float;
precision highp samplerCube;
in vec2 vUv;
flat in vec4 vPlace, vAxis;
flat in vec3 vPipe, vRight, vUp, vToEye;
layout(location = 0) out vec4 outColor;
uniform float uTime;
${surroundingsGLSL}
void main() {
  // A ball of water that wobbles.
  float beat = uTime * 9.0 + vAxis.w * 40.0;
  vec2 p = vUv * (1.0 + 0.10 * sin(beat) * vec2(1.0, -1.0) + 0.05 * sin(beat * 1.7));
  float r = length(p), w = fwidth(r), cover = smoothstep(1.0, 1.0 - 1.5 * w, r);
  if (cover < 0.02) discard;
  vec3 n = normalize(vRight * p.x + vUp * p.y + vToEye * sqrt(max(1.0 - r * r, 0.0)));
  vec3 at = vPlace.xyz + n * vPlace.w, d = refract(-vToEye, n, 1.0 / 1.33);
  vec3 q = reflect(-n, d), m = normalize(n - 2.0 * dot(n, d) * d);
  d = refract(d, -m, 1.33);
  if (dot(d, d) < 0.01) d = -vToEye;
  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, vToEye), 0.0), 5.0);
  vec3 bounce = reflect(-vToEye, n);
  vec3 col = around(at, d, vPipe, vAxis.xyz, fineness(towards(at, d, vPipe, vAxis.xyz))) * 1.1 + lamps(d, 0.2) * 0.4;
  col = mix(col, around(at, bounce, vPipe, vAxis.xyz, 2.0) + 0.15, fresnel);
  col += lamps(bounce, 0.05) * 0.9 + 0.12 * pow(r, 6.0);
  outColor = vec4(col, cover);
}`;
