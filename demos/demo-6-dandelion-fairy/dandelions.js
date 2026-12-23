// Draws the dandelions: hollow stalks, the button the seeds sit on, and seeds
// with every hair of their parachutes. A seed that is alight carries a cut gem.

import {
  CustomBlending, GLSL3, Group,
  InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial,
} from 'three';
import { ADDED, bend, common, night } from './night-glsl.js';
import { copies, plant } from './meadow.js';

const surface = (vertexShader, fragmentShader, options) =>
  new RawShaderMaterial({ glslVersion: GLSL3, uniforms: common, vertexShader: night + vertexShader, fragmentShader: night + fragmentShader, ...options });
const drawn = (geometry, material) => {
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
};
/** Many copies of a shape, placed by a buffer that changes every frame. */
export function live(shape, buffer, names) {
  const geometry = copies(shape, {}, buffer.count);
  names.forEach((name, i) => geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, i * 4)));
  return geometry;
}
const LAYERED = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: 2 };

function tube(along, around) {
  const position = [];
  const index = [];
  for (let j = 0; j <= along; j++) for (let i = 0; i <= around; i++) position.push((i / around) * 6.28318, j / along);
  for (let j = 0; j < along; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    index.push(a, a + around + 1, a + 1, a + 1, a + around + 1, a + around + 2);
  }
  return { attributes: { position: [2, position] }, index };
}

const stalkMaterial = (rooted) => surface(/* glsl */ `${bend}${plant}
  in vec2 position;
  ${rooted ? 'in vec4 root;' : 'in vec4 one, two, three, four;'}
  out vec3 vPlace, vNormal;
  out vec3 vAt;
  void main() {
    vec3 a, b, c;
    float thick, seed;
    ${rooted ? 'plantAt(root, a, b, c); thick = 0.0062; seed = root.w;' : 'a = one.xyz; b = two.xyz; c = three.xyz; thick = one.w; seed = three.w;'}
    vec3 along;
    vec3 p = bezier(a, b, c, position.y, along);
    vec3 u = normalize(cross(along, vec3(0.31, 0.1, 0.94)));
    vec3 w = cross(along, u);
    vec3 n = u * cos(position.x) + w * sin(position.x);
    thick *= 1.18 - 0.36 * position.y + 0.25 * smoothstep(0.96, 1.0, position.y);
    float seen = max(thick, uPixel * distance(cameraPosition, p) * 0.6 * step(1e-5, thick));
    p += n * seen;
    vNormal = n;
    vPlace = p;
    vAt = vec3(position, seed);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`, /* glsl */ `
  in vec3 vPlace, vNormal, vAt;
  out vec4 outColor;
  void main() {
    vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
    vec3 c = mix(vec3(0.30, 0.13, 0.10), vec3(0.24, 0.30, 0.14), smoothstep(0.0, 0.55, vAt.y + (vAt.z - 0.5) * 0.3));
    c = mix(c, vec3(0.36, 0.40, 0.24), smoothstep(0.6, 1.0, vAt.y));
    c *= 0.9 + 0.12 * sin(vAt.x * 11.0 + sin(vAt.y * 20.0));
    // Thin walls let light through at the edges.
    vec3 light = lit(vPlace, n, v, c, 0.65, 34.0, 0.45, mix(0.3, 1.0, smoothstep(0.0, 0.7, vPlace.y)));
    light += c * MOONSHINE * pow(1.0 - abs(dot(n, v)), 2.0) * 0.9;
    outColor = vec4(misty(light, vPlace), 1.0);
  }`);

/** The button at the top of a stalk, dimpled where seeds sit, and the green collar folded back under it. */
function button() {
  const place = [];
  const kind = [];
  const index = [];
  const rows = 14, around = 24;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
    const e = (j / rows) * Math.PI;
    const a = (i / around) * Math.PI * 2;
    place.push(Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a));
    kind.push(0);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i;
    index.push(a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1);
  }
  for (let k = 0; k < 15; k++) {
    const a = (k / 15) * Math.PI * 2;
    const from = place.length / 3;
    for (let j = 0; j <= 4; j++) for (const s of [-1, 1]) {
      const t = j / 4;
      const w = 0.17 * (1 - t ** 2) + 0.01;
      const out = 0.75 + Math.sin(t * 2.5) * 0.65;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      place.push(c * out - d * w * s, -0.55 - t * 1.9 + Math.sin(t * 3.1) * 0.25, d * out + c * w * s);
      kind.push(1 + t);
    }
    for (let j = 0; j < 4; j++) index.push(from + j * 2, from + j * 2 + 1, from + j * 2 + 3, from + j * 2, from + j * 2 + 3, from + j * 2 + 2);
  }
  return { attributes: { position: [3, place], kind: [1, kind] }, index };
}

const buttonMaterial = (rooted) => surface(/* glsl */ `${bend}${plant}
  in vec3 position;
  in float kind;
  ${rooted ? 'in vec4 root;' : 'in vec4 one, two, three, four;'}
  out vec3 vPlace, vNormal, vAt;
  out float vKind;
  void main() {
    vec3 c, up;
    float size;
    ${rooted ? 'vec3 a, b; plantAt(root, a, b, c); bezier(a, b, c, 1.0, up); size = 0.022;' : 'c = three.xyz; up = four.xyz; size = 0.030 * four.w * min(1.0, one.w / 0.0078);'}
    vec3 u = normalize(cross(up, vec3(0.13, 0.05, 0.99)));
    mat3 turn = mat3(u, up, cross(u, up));
    vec3 p = c + turn * position * size;
    vNormal = turn * (kind > 0.5 ? normalize(vec3(position.x, 0.5, position.z)) : position);
    vPlace = p;
    vAt = position;
    vKind = kind;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`, /* glsl */ `
  in vec3 vPlace, vNormal, vAt;
  in float vKind;
  out vec4 outColor;
  void main() {
    vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
    vec3 c;
    if (vKind > 0.5) {
      if (dot(n, v) < 0.0) n = -n;
      c = mix(vec3(0.16, 0.25, 0.09), vec3(0.30, 0.27, 0.15), vKind - 1.0);
    } else {
      // Seeds sit in a spiral.
      float i = (1.0 - vAt.y) * 95.0;
      float turn = atan(vAt.z, vAt.x);
      vec2 q = vec2(fract((turn * 13.0 / 6.2831853) + sqrt(max(i, 0.0)) * 1.3) - 0.5, fract((turn * -8.0 / 6.2831853) + sqrt(max(i, 0.0)) * 1.3) - 0.5);
      float dimple = smoothstep(0.34, 0.12, length(q));
      c = mix(vec3(0.62, 0.62, 0.48), vec3(0.22, 0.17, 0.10), dimple);
    }
    outColor = vec4(misty(lit(vPlace, n, v, c, 0.5, 20.0, 0.2, 0.75), vPlace), 1.0);
  }`, { side: 2 });

/** The hairs of one parachute, and the thread it hangs from. */
function parachute(hairs, joints, barbs) {
  const position = []; // turn, along, side, which hair
  const index = [];
  const line = (turn, which, steps) => {
    const from = position.length / 4;
    for (let j = 0; j <= steps; j++) position.push(turn, j / steps, -1, which, turn, j / steps, 1, which);
    for (let j = 0; j < steps; j++) {
      const a = from + j * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  };
  line(0, -1, 2);
  for (let i = 0; i < hairs; i++) line((i / hairs) * Math.PI * 2, i, joints);
  // Tiny side hairs, seen only up close
  for (let i = 0; i < barbs; i++) line((((i * 7) % hairs) / hairs) * Math.PI * 2, 100 + i, 1);
  return { attributes: { position: [4, position] }, index };
}

const hairMaterial = (rooted) => surface(/* glsl */ `${bend}${plant}
  in vec4 position;
  ${rooted ? 'in vec4 root; in vec3 seat;' : 'in vec4 one, two, three;'}
  out vec4 vColor;
  out vec3 vPlace;
  out vec2 vSide;
  void main() {
    vec3 foot, up, gem = vec3(0.0);
    float glow = 0.0, open = 1.0, size = 1.0, seed;
    ${rooted ? `
    vec3 a, b, c, axis;
    plantAt(root, a, b, c);
    bezier(a, b, c, 1.0, axis);
    vec3 e = normalize(cross(axis, vec3(0.13, 0.05, 0.99)));
    up = mat3(e, axis, cross(e, axis)) * seat;
    size = 0.62 + 0.3 * root.w;
    foot = c + up * 0.022;
    seed = float(gl_InstanceID);` : `
    foot = one.xyz; up = normalize(two.xyz); glow = one.w; open = two.w; gem = three.rgb; size = three.w;
    seed = float(gl_InstanceID);`}
    float r = hash(vec2(seed, position.w));
    vec3 u = normalize(cross(up, abs(up.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
    vec3 w = cross(up, u);
    float t = position.y;
    vec3 hub = foot + up * 0.165 * size;
    vec3 p, along;
    float width, strength;
    if (position.w < 0.0) {
      p = foot + up * mix(0.02, 0.165, t) * size;
      along = up;
      width = 0.0016;
      strength = 0.7;
    } else {
      float turn = position.x + seed * 1.7 + (r - 0.5) * 0.055;
      vec3 out_ = u * cos(turn) + w * sin(turn);
      float spread = mix(0.05, 1.10 + (r - 0.5) * 0.35, open);
      float s = position.w >= 100.0 ? 0.25 + 0.7 * r : t;
      float angle = spread - s * 0.24 * open;
      along = up * cos(angle) + out_ * sin(angle);
      p = hub + along * s * (0.088 + 0.014 * r) * size;
      width = 0.0011 * (1.0 - 0.45 * t);
      strength = 0.52 * (1.0 - 0.62 * t * t);
      if (position.w >= 100.0) {
        vec3 barb = normalize(along * 0.75 + cross(along, up) * (r > 0.5 ? 0.6 : -0.6) + up * 0.2);
        p += barb * t * 0.013 * size;
        along = barb;
        width = 0.0006;
        strength = 0.35;
      }
    }
    vec3 ray = p - cameraPosition;
    float depth = length(ray);
    vec3 toEye = -ray / depth;
    vec2 line = fineLine(width * size, depth);
    p += normalize(cross(along, toEye)) * position.z * line.x;
    // Fluff glows when light comes from behind it.
    vec3 light = ABOVE * 1.3 + vec3(0.05, 0.05, 0.065);
    light += MOONSHINE * (0.05 + 0.55 * pow(max(dot(-toEye, uMoonDir), 0.0), 2.0) * (0.35 + 0.65 * t) + 0.40 * pow(max(dot(up, uMoonDir) * 0.6 + 0.4, 0.0), 2.0));
    light += glowAt(hub) * 0.8 * smoothstep(3.0, 0.0, hub.y);
    for (int i = 0; i < 6; i++) {
      vec3 to = uLamps[i].xyz - hub;
      light += uLampColors[i] * 0.05 / (0.05 + dot(to, to) / (uLamps[i].w * uLamps[i].w));
    }
    vec3 fluff = vec3(0.80, 0.80, 0.78) * light;
    float lit_ = min(glow, 1.0);
    fluff = mix(fluff, fluff * (gem * 0.9 + 0.06) + gem * 0.30 + 0.01, lit_);
    float shimmer = 0.6 + 0.4 * sin(uTime * 6.0 + seed * 2.3 + t * 5.0);
    if (position.w >= 0.0) fluff += (gem + 0.05) * glow * (0.80 * exp(-t * 4.5) + 0.27 * t * t * shimmer);
    else fluff += (gem + 0.05) * glow * 0.7 * (1.0 - t * 0.5);
    strength *= smoothstep(0.2, 0.65, depth / uFocus); // clear what is right in front of the lens
    float alpha = strength * line.y * (${rooted ? '0.9' : 'min(size * 2.0, 1.0)'});
    vPlace = p;
    vSide = vec2(position.z, 1.0);
    vColor = vec4(fluff, alpha);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`, /* glsl */ `
  in vec4 vColor;
  in vec3 vPlace;
  in vec2 vSide;
  out vec4 outColor;
  void main() {
    float a = vColor.a * (1.0 - 0.75 * vSide.x * vSide.x);
    outColor = vec4(misty(vColor.rgb, vPlace) * a, a);
  }`, LAYERED);

/** A long brilliant with flat faces, which is also the plain brown seed when it is not alight. */
function gem() {
  const rings = [[0, -1], [0.62, -0.28], [1, 0.12], [0.72, 0.42], [0, 0.62]];
  const n = 7;
  const at = ([r, y], i, twist) => {
    const a = ((i + twist) / n) * Math.PI * 2;
    return [r * Math.cos(a), y, r * Math.sin(a)];
  };
  const place = [];
  const normal = [];
  const face = (a, b, c) => {
    const u = b.map((v, i) => v - a[i]);
    const w = c.map((v, i) => v - a[i]);
    let m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...m);
    if (l < 1e-6) return;
    m = m.map((v) => v / l);
    if (m[0] * (a[0] + b[0] + c[0]) + m[1] * (a[1] + b[1] + c[1]) + m[2] * (a[2] + b[2] + c[2]) < 0) m = m.map((v) => -v);
    place.push(...a, ...b, ...c);
    normal.push(...m, ...m, ...m);
  };
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
    const [s, t] = [j * 0.5, (j + 1) * 0.5];
    face(at(rings[j], i, s), at(rings[j], i + 1, s), at(rings[j + 1], i, t));
    face(at(rings[j], i + 1, s), at(rings[j + 1], i, t), at(rings[j + 1], i + 1, t));
  }
  return { attributes: { position: [3, place], normal: [3, normal] } };
}

const gemMaterial = () => surface(/* glsl */ `
  in vec3 position, normal;
  in vec4 one, two, three;
  out vec3 vPlace, vNormal, vGem, vAt;
  out float vGlow;
  void main() {
    vec3 up = normalize(two.xyz);
    float glow = min(one.w, 1.0);
    vec3 u = normalize(cross(up, abs(up.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
    float turn = float(gl_InstanceID) * 2.4 + uTime * 0.6 * glow;
    vec3 a = u * cos(turn) + cross(up, u) * sin(turn);
    mat3 basis = mat3(a, up, cross(a, up));
    vec3 size = mix(vec3(0.0032, 0.0165, 0.0032), vec3(0.0125, 0.0230, 0.0125), glow) * three.w;
    vec3 p = one.xyz + up * 0.006 + basis * (position * size);
    vNormal = normalize(basis * (normal / size));
    vPlace = p;
    vAt = position;
    vGem = three.rgb;
    vGlow = one.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`, /* glsl */ `
  in vec3 vPlace, vNormal, vGem, vAt;
  in float vGlow;
  out vec4 outColor;
  void main() {
    vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
    if (dot(n, v) < 0.0) n = -n;
    vec3 husk = lit(vPlace, n, v, mix(vec3(0.20, 0.12, 0.06), vec3(0.34, 0.24, 0.13), vAt.y * 0.5 + 0.5), 0.3, 20.0, 0.2, 0.8);
    // Light bounces about inside: look a little way along the bent ray and pick up the far faces.
    vec3 inside = refract(-v, n, 0.58);
    float far = 0.5 + 0.5 * sin(dot(inside, vec3(17.0, 11.0, 23.0)) + vAt.y * 9.0);
    float fire = pow(far, 3.0);
    float edge = fresnel(dot(n, v));
    vec3 stone = vGem * (0.45 + 1.9 * fire) + (vGem * 0.6 + 0.4) * (edge * 0.9 + pow(far, 18.0) * 2.2);
    stone += vec3(1.0) * gloss(n, v, uMoonDir, 90.0) * 0.4;
    vec3 c = mix(husk, stone * (0.55 + 0.75 * vGlow), min(vGlow, 1.0));
    outColor = vec4(misty(c, vPlace), 1.0);
  }`, { side: 2 });

/** Soft light round anything that glows, spread into a disc when it is out of focus. */
export const haloMaterial = (reach, core) => surface(/* glsl */ `
  in vec2 position;
  in vec4 one, two, three;
  out vec2 vAt;
  out vec3 vColor;
  flat out vec2 vShare;
  void main() {
    float glow = one.w;
    vec3 p = one.xyz;
    vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float depth = dot(cameraPosition - p, back);
    float disc = sqrt(${core} * ${core} + pow(blurAt(depth) * 2.4, 2.0));
    float size = max(disc * 1.2, ${reach} * (0.6 + 0.4 * min(glow, 2.0)));
    vShare = vec2(disc / size, ${core} * ${core} / (disc * disc));
    vAt = position;
    vec3 ray = p - cameraPosition;
    float d = length(ray);
    vColor = three.rgb * glow * exp(-max(0.0, d - 3.0) * 0.03) * smoothstep(0.15, 0.7, depth);
    p += (right * position.x + up * position.y) * size * step(0.004, glow) + back * 0.02;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`, /* glsl */ `
  in vec2 vAt;
  in vec3 vColor;
  flat in vec2 vShare;
  out vec4 outColor;
  void main() {
    float r = length(vAt);
    float q = r / vShare.x;
    float disc = smoothstep(1.12, 0.92, q) * (0.75 + 0.45 * smoothstep(0.4, 1.0, q));
    float soft = exp(-r * r * 7.0) - 0.0009;
    vec3 c = (vColor * 0.85 + dot(vColor, vec3(0.3)) * 0.22) * disc * (0.22 + 2.4 * vShare.y) + vColor * max(soft, 0.0) * 0.15;
    outColor = vec4(c * smoothstep(1.0, 0.85, r), 0.0);
  }`, { transparent: true, depthWrite: false, ...ADDED });

export const square = { attributes: { position: [2, [-1, -1, 1, -1, 1, 1, -1, 1]] }, index: [0, 1, 2, 0, 2, 3] };

const dustMaterial = () => surface(/* glsl */ `
  in vec2 position;
  in vec4 one, two, three;
  out vec2 vAt;
  out vec3 vColor;
  void main() {
    float age = uTime - one.w;
    float t = age / max(two.w, 0.01);
    float alive = step(0.0, t) * step(t, 1.0);
    vec3 p = one.xyz + two.xyz * (1.0 - exp(-age * 1.4)) / 1.4 + vec3(sin(age * 2.0 + one.x * 40.0), 0.0, cos(age * 1.7 + one.z * 40.0)) * 0.012 * age;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float depth = distance(cameraPosition, p);
    float size = 0.0036 * three.w;
    float seen = sqrt(size * size + pow(blurAt(depth) * 1.6 + uPixel * depth * 0.7, 2.0));
    float twinkle = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(uTime * 13.0 + one.x * 91.0 + one.z * 57.0), 2.0);
    vColor = (three.rgb + 0.08) * alive * (1.0 - t) * smoothstep(0.0, 0.08, t) * twinkle * 5.0 * size * size / (seen * seen);
    vAt = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(p + (right * position.x + up * position.y) * seen * 2.0 * alive, 1.0);
  }`, /* glsl */ `
  in vec2 vAt;
  in vec3 vColor;
  out vec4 outColor;
  void main() { float r = dot(vAt, vAt); outColor = vec4(vColor * (exp(-r * 5.0) - 0.0067) * step(r, 1.0), 0.0); }`,
  { transparent: true, depthWrite: false, ...ADDED });

/** What light everything throws on the meadow, seen from straight above. */
export const poolMaterial = () => surface(/* glsl */ `
  in vec2 position;
  in vec4 one, two, three;
  out vec2 vAt;
  out vec3 vColor;
  flat out float vHigh;
  void main() {
    vAt = position * 2.6;
    vHigh = max(one.y - 0.25, 0.0);
    vColor = three.rgb * one.w;
    vec2 at = (one.xz + vAt * step(0.004, one.w)) / 14.0;
    gl_Position = vec4(at, 0.0, 1.0);
  }`, /* glsl */ `
  in vec2 vAt;
  in vec3 vColor;
  flat in float vHigh;
  out vec4 outColor;
  void main() {
    float d2 = dot(vAt, vAt);
    float h = vHigh + 0.16;
    float light = h * inversesqrt(pow(d2 + h * h, 3.0)) * 0.055;
    outColor = vec4(vColor * light * smoothstep(6.7, 2.0, d2), 0.0);
  }`, { transparent: true, depthTest: false, depthWrite: false, ...ADDED });

const SEED = ['one', 'two', 'three'];

/** solid: drawn first. soft: drawn after everything solid. rooted: the smaller ones across the meadow. */
export function growDandelions(flight, clocks, flowers) {
  const solid = new Group();
  const soft = new Group();
  const rooted = new Group();
  const roots = [...clocks, ...flowers].flat();
  const rootData = { root: [4, roots] };
  rooted.add(
    drawn(copies(tube(9, 6), rootData, roots.length / 4), stalkMaterial(true)),
    drawn(copies(button(), rootData, roots.length / 4), buttonMaterial(true)),
  );
  const [each, seat] = [[], []];
  const SEEDS = 84;
  for (const clock of clocks) for (let i = 0; i < SEEDS; i++) {
    const y = 1 - (i + 0.5) * (1.9 / SEEDS);
    const a = i * 2.399963 + clock[3] * 6;
    each.push(...clock);
    seat.push(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
  }
  const fluff = drawn(copies(parachute(13, 1, 0), { root: [4, each], seat: [3, seat] }, seat.length / 3), hairMaterial(true));

  const STALK = ['one', 'two', 'three', 'four'];
  solid.add(
    drawn(live(tube(22, 9), flight.stalks, STALK), stalkMaterial(false)),
    drawn(live(button(), flight.stalks, STALK), buttonMaterial(false)),
    drawn(live(gem(), flight.buffer, SEED), gemMaterial()),
  );
  soft.add(
    drawn(live(parachute(34, 2, 40), flight.buffer, SEED), hairMaterial(false)),
    drawn(live(square, flight.buffer, SEED), haloMaterial('0.115', '0.0085')),
    drawn(live(square, flight.dust, SEED), dustMaterial()),
  );
  return { solid, soft, rooted, fluff, pools: drawn(live(square, flight.buffer, SEED), poolMaterial()) };
}
