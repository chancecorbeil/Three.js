// Puts the fairy together: skin, eyes, hair, clothes and wings, all moved by one skeleton.

import {
  BufferAttribute, BufferGeometry, CustomBlending, Float32BufferAttribute, GLSL3, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  RawShaderMaterial, Vector2, Vector3,
} from 'three';
import url from './fairy.bin?url';
import { combHair } from './hair.js';
import { common, night } from './night-glsl.js';
import { INDEX, Rig } from './rig.js';
import { BONES, EYE, HEAD } from './skeleton.js';
import { sew } from './wardrobe.js';
import { drawWings, wingShape } from './wings.js';

const f = (x) => x.toFixed(5);
const vec = (v) => `vec3(${v.map(f).join(', ')})`;

/** Reads fairy.bin, which sculpt/build.js writes. */
async function loadBody() {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The fairy could not be loaded (${response.status})`);
  const file = await response.arrayBuffer();
  let at = 0;
  const take = (Type, count) => {
    const array = new Type(file, at, count);
    at += Math.ceil(array.byteLength / 4) * 4;
    return array;
  };
  const piece = (mirror) => {
    const [count, corners] = take(Uint32Array, 2);
    const box = take(Float32Array, 6);
    const [packed, normal, bone, weight, index] = [take(Uint16Array, count * 3), take(Int8Array, count * 4), take(Uint8Array, count * 4), take(Uint8Array, count * 4), take(Uint16Array, corners)];
    const build = (flip) => {
      const position = new Float32Array(count * 3);
      for (let i = 0; i < count * 3; i++) position[i] = (box[i % 3] + (packed[i] / 65535) * (box[(i % 3) + 3] - box[i % 3])) * (flip && i % 3 === 0 ? -1 : 1);
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(position, 3));
      geometry.setAttribute('normal', new BufferAttribute(flip ? normal.map((n, i) => (i % 4 ? n : -n)) : normal, 4, true));
      geometry.setAttribute('bone', new BufferAttribute(flip ? bone.map((b) => INDEX[BONES[b][0].replace(/L$/, 'R')]) : bone, 4));
      geometry.setAttribute('weight', new BufferAttribute(weight, 4, true));
      geometry.setIndex(new BufferAttribute(index, 1));
      return geometry;
    };
    return mirror ? [build(false), build(true)] : [build(false)];
  };
  return [...piece(false), ...piece(false), ...piece(true)];
}

const skeleton = /* glsl */ `
uniform mat4 uBones[${BONES.length}];
in vec4 bone, weight;
mat4 skin() {
  return uBones[int(bone.x + 0.5)] * weight.x + uBones[int(bone.y + 0.5)] * weight.y + uBones[int(bone.z + 0.5)] * weight.z + uBones[int(bone.w + 0.5)] * weight.w;
}`;

const face = /* glsl */ `
uniform float uPuff, uPurse, uSmile, uBreathe, uBlink, uBrow;
const vec3 HEAD = ${vec(HEAD.at)};
const float HEAD_SIZE = ${f(HEAD.size)};
/** The face moves by pushing small areas of it about. Position in head units, chin at y = 0. */
vec3 express(vec3 h) {
  vec3 m = vec3(abs(h.x), h.yz);
  float side = h.x < 0.0 ? -1.0 : 1.0;
  vec3 q = m - vec3(0.20, 0.235, 0.24);
  float cheek = exp(-dot(q, q) * 48.0);
  vec3 d = vec3(0.75, 0.0, 0.62) * cheek * 0.062 * uPuff;
  q = (m - vec3(0.0, 0.192, 0.38)) * vec3(0.75, 1.35, 1.0);
  float mouth = exp(-dot(q, q) * 95.0);
  d.x -= m.x * 0.62 * uPurse * mouth;
  d.z += 0.045 * uPurse * mouth;
  d.y -= (m.y - 0.192) * -0.30 * uPurse * mouth;
  q = m - vec3(0.105, 0.198, 0.36);
  float corner = exp(-dot(q, q) * 210.0);
  d += vec3(0.022, 0.030, -0.012) * corner * uSmile;
  d += vec3(0.008, 0.018, 0.016) * cheek * uSmile;
  d.x *= side;
  return h + d;
}`;

const skinPaint = /* glsl */ `
const vec3 SKIN = vec3(0.56, 0.285, 0.165);
const vec3 HAIR = vec3(0.20, 0.052, 0.014);
float almond(vec2 p) {
  p -= vec2(${f(EYE.at[0])}, ${f(EYE.at[1])});
  float v = p.y - p.x * 0.16;
  return max(length(vec2(p.x, v + 0.056)) - 0.147, length(vec2(p.x, v - 0.098)) - 0.167);
}`;

const SKINNED = { side: 2 };
const LAYERED = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: 2 };

export async function createFairy(renderer) {
  const pieces = await loadBody();
  const rig = new Rig();
  const uniforms = {
    ...common,
    uBones: { value: rig.matrices },
    uPuff: { value: 0 }, uPurse: { value: 0 }, uSmile: { value: 0 }, uBreathe: { value: 0 }, uBlink: { value: 0 }, uBrow: { value: 0 },
    uGaze: { value: new Vector2() },
    uHairSway: { value: new Vector3() }, uSkirtSway: { value: new Vector3() },
    uFlap: { value: new Vector2() }, uSpread: { value: 1 },
    uVeins: { value: drawWings(renderer.capabilities.getMaxAnisotropy()) },
  };
  const surface = (vertexShader, fragmentShader, options = SKINNED) => new RawShaderMaterial({
    glslVersion: GLSL3, uniforms, vertexShader: night + skeleton + face + vertexShader, fragmentShader: night + fragmentShader, ...options,
  });
  const shape = ({ attributes, index }) => {
    const geometry = new BufferGeometry();
    for (const [name, [size, values]] of Object.entries(attributes)) geometry.setAttribute(name, new Float32BufferAttribute(values, size));
    geometry.setIndex(index);
    return geometry;
  };
  const drawn = (geometry, material) => {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  };

  const skinVertex = (part) => /* glsl */ `
    in vec3 position;
    in vec4 normal;
    out vec3 vPlace, vNormal, vRest;
    out float vShade;
    void main() {
      vec3 p = position, n = normal.xyz;
      ${part === 'head' ? `
      vec3 h = (p - HEAD) / HEAD_SIZE;
      // Bend the normals with the face: feel out how two neighbours move.
      vec3 a = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
      vec3 b = cross(n, a);
      vec3 q = express(h), r = express(h + a * 0.01), s = express(h + b * 0.01);
      vec3 bent = cross(r - q, s - q);
      n = normalize(bent * sign(dot(bent, n)));
      p = q * HEAD_SIZE + HEAD;` : ''}
      ${part === 'body' ? `
      // Ribs swell with a breath.
      float ribs = exp(-pow((p.y - 0.70) / 0.05, 2.0)) * smoothstep(0.075, 0.055, abs(p.x));
      p += n * ribs * 0.010 * uBreathe;` : ''}
      mat4 m = skin();
      vPlace = (m * vec4(p, 1.0)).xyz;
      vNormal = mat3(m) * n;
      vRest = ${part === 'head' ? '(position - HEAD) / HEAD_SIZE' : 'position'};
      vShade = normal.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
    }`;
  const skinLight = /* glsl */ `
    /** Skin lets a little light in, which comes back out red. */
    vec3 flesh(vec3 p, vec3 n, vec3 v, vec3 color, float shade, float sheen) {
      vec3 c = lit(p, n, v, color, 0.32, 22.0, 0.22 * sheen, shade);
      c += lit(p, normalize(n + v * 0.4), v, color * vec3(0.55, 0.16, 0.08), 0.9, 10.0, 0.0, shade) * 0.35;
      float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      return c + (MOONSHINE * 0.30 * max(0.0, dot(n, uMoonDir) + 0.35) + glowAt(p) * 0.12) * rim * shade;
    }`;

  const headMaterial = surface(skinVertex('head'), /* glsl */ `${skinPaint}${skinLight}
    in vec3 vPlace, vNormal, vRest;
    in float vShade;
    uniform float uPurse, uBlink, uBrow;
    out vec4 outColor;
    void main() {
      vec3 h = vec3(abs(vRest.x), vRest.yz);
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
      vec3 c = SKIN;
      float front = smoothstep(0.05, 0.2, h.z);
      // Blush on cheeks, nose and ear tips
      float blush = exp(-dot((h - vec3(0.205, 0.285, 0.28)) * vec3(1.0, 1.3, 1.0), (h - vec3(0.205, 0.285, 0.28)) * vec3(1.0, 1.3, 1.0)) * 70.0) * 0.85;
      blush += exp(-dot(h - vec3(0.0, 0.33, 0.44), h - vec3(0.0, 0.33, 0.44)) * 420.0) * 0.5;
      blush += smoothstep(0.44, 0.62, h.x) * 0.8;
      c = mix(c, vec3(0.64, 0.17, 0.12), blush * 0.55);
      // Freckles that catch the light like gold dust
      vec2 grid = h.xy * 46.0;
      vec2 cell = floor(grid);
      float fleck = smoothstep(0.30, 0.12, length(fract(grid) - 0.3 - 0.4 * vec2(hash(cell), hash(cell + 7.0)))) * step(0.52, hash(cell + 3.0));
      fleck *= smoothstep(0.17, 0.05, length((h.xy - vec2(0.14, 0.325)) * vec2(0.8, 1.7))) * front;
      // Lips
      float line = 0.191 + 0.5 * h.x * h.x;
      float lip = length(vec2(h.x / 0.115, (h.y - line) / (h.y > line ? 0.036 : 0.044) * (1.0 + h.x * 3.0)));
      float lips = smoothstep(1.1, 0.75, lip) * front;
      c = mix(c, vec3(0.50, 0.105, 0.085), lips * 0.8);
      float gap = smoothstep(0.0075, 0.001, abs(h.y - line)) * smoothstep(0.115, 0.08, h.x) * front;
      float hole = smoothstep(1.0, 0.55, length(vec2(h.x / 0.032, (h.y - line) / 0.014))) * uPurse * front;
      c *= 1.0 - max(gap * 0.72, hole * 0.95);
      // Eyelids: a wash of colour, then a dark line at the edge
      float rim = almond(h.xy);
      float above = smoothstep(-0.03, 0.03, h.y - ${f(EYE.at[1])} - (h.x - ${f(EYE.at[0])}) * 0.16);
      c = mix(c, vec3(0.36, 0.16, 0.30), smoothstep(0.085, 0.01, rim) * above * front * 0.55);
      c = mix(c, vec3(0.018, 0.010, 0.012), smoothstep(0.019, 0.008, rim) * mix(0.35, 0.96, above) * front);
      // Brows, drawn hair by hair
      float x = (h.x - 0.055) / 0.25;
      float arch = 0.632 + 0.055 * sin(clamp(x, 0.0, 1.0) * 2.1) - 0.02 * x + uBrow * 0.035 * (1.0 - x * 0.5);
      float wide = 0.017 * smoothstep(-0.08, 0.12, x) * (1.0 - 0.75 * smoothstep(0.45, 1.02, x));
      float hairs = 0.72 + 0.28 * sin((h.x * 1.2 - h.y) * 420.0 + sin(h.x * 90.0));
      float brow = smoothstep(wide + 0.006, wide - 0.004, abs(h.y - arch)) * step(-0.08, x) * step(x, 1.05) * front;
      c = mix(c, HAIR * 0.55, brow * hairs * 0.92);
      // Scalp under the hair
      float start = 0.24 + 0.55 * smoothstep(-0.16, 0.24, h.z);
      float scalp = smoothstep(-0.03, 0.02, h.y - start + 0.012 * sin(vRest.x * 130.0)) * step(h.x, 0.42);
      c = mix(c, HAIR * 0.45, scalp);
      vec3 light = flesh(vPlace, n, v, c, vShade, 1.0 + lips * 2.2);
      light += vec3(1.0, 0.66, 0.25) * fleck * (0.05 + 0.5 * pow(max(dot(n, normalize(v + vec3(0.2, 0.5, 0.1))), 0.0), 8.0)) * 0.55;
      // Light through the thin ears
      light += vec3(0.55, 0.10, 0.05) * MOONSHINE * smoothstep(0.38, 0.5, h.x) * max(0.0, dot(-v, uMoonDir)) * 0.7;
      outColor = vec4(misty(light, vPlace), 1.0);
    }`);

  const bodyMaterial = surface(skinVertex('body'), /* glsl */ `${skinPaint}${skinLight}
    in vec3 vPlace, vNormal, vRest;
    in float vShade;
    out vec4 outColor;
    /** Leaves laid like roof tiles. x: rib and edge shading, y: tint, z: height. */
    vec3 leaves(vec2 q, vec2 size) {
      vec3 best = vec3(0.0);
      for (int k = 0; k < 2; k++) {
        float row = floor(q.y / size.y) + float(k);
        vec2 at = vec2(q.x / size.x + mod(row, 2.0) * 0.5, (q.y / size.y - row));
        float id = floor(at.x);
        vec2 u = vec2(at.x - id - 0.5, at.y + 1.0);
        // Each leaf hangs from its row and ends in a point.
        float len = u.y / 1.9;
        float w = 0.62 * sqrt(clamp(len * 1.25, 0.0, 1.0));
        float in_ = w - abs(u.x);
        if (in_ > 0.0 && len > 0.0 && len < 1.0) {
          float rib = smoothstep(0.045, 0.01, abs(u.x)) * 0.5 + smoothstep(0.7, 1.0, sin((len * 7.0 - abs(u.x) * 4.0) * 6.283)) * 0.2;
          best = vec3(rib - smoothstep(0.10, 0.0, in_) * 0.75, hash(vec2(id, row)), (1.0 - len) * smoothstep(0.0, 0.15, in_));
        }
      }
      return best;
    }
    void main() {
      vec3 r = vRest;
      float x = abs(r.x);
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
      vec3 c = SKIN;
      float sheen = 1.0;
      float arm = step(0.0655, x) * step(0.585, r.y);
      float leg = smoothstep(0.545, 0.535, r.y);
      vec2 middle = vec2(leg * 0.038, 0.0);
      float turn = atan(r.z - middle.y, (leg > 0.5 ? x : r.x) - middle.x);
      float zig = abs(fract(turn * 8.0 / 6.2831853) - 0.5);
      float suit = smoothstep(0.001, -0.001, r.y - (0.752 + x * 0.35)) * smoothstep(-0.001, 0.001, r.y - 0.165 - zig * 0.035) * (1.0 - arm);
      float shoe = smoothstep(0.001, -0.001, r.y - 0.066 - zig * 0.016) * (1.0 - arm);
      if (suit > 0.0) {
        float round_ = leg > 0.5 ? 0.030 : 0.048;
        vec3 l = leaves(vec2(turn * round_, r.y), leg > 0.5 ? vec2(0.0157, 0.020) : vec2(0.0168, 0.020));
        vec3 green = mix(vec3(0.030, 0.105, 0.045), vec3(0.085, 0.175, 0.045), l.y);
        green = mix(green, vec3(0.20, 0.25, 0.09), smoothstep(0.5, 0.0, abs(r.y - 0.70) * 9.0) * 0.18);
        green *= 1.0 + l.x * 0.9;
        c = mix(c, green, suit);
        sheen = 1.6;
      }
      if (shoe > 0.0) {
        float seam = smoothstep(0.0018, 0.0006, abs(x - 0.041)) * step(0.0, r.z);
        vec3 bark = mix(vec3(0.19, 0.095, 0.04), vec3(0.30, 0.17, 0.07), noise(r * 240.0)) * (1.0 - 0.5 * seam);
        c = mix(c, bark, shoe);
      }
      float nude = 1.0 - max(suit, shoe);
      vec3 light = nude > 0.5 ? flesh(vPlace, n, v, c, vShade, sheen) : lit(vPlace, n, v, c, 0.35, 26.0, 0.32, vShade);
      outColor = vec4(misty(light, vPlace), 1.0);
    }`);
  const handMaterial = surface(skinVertex('hand'), /* glsl */ `${skinPaint}${skinLight}
    in vec3 vPlace, vNormal, vRest;
    in float vShade;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
      float along = (abs(vRest.x) - 0.2397) * 0.7071 - (vRest.y - 0.5903) * 0.7071;
      vec3 c = mix(SKIN, vec3(0.62, 0.20, 0.13), smoothstep(0.045, 0.078, along) * 0.45);
      outColor = vec4(misty(flesh(vPlace, n, v, c, vShade, 1.0), vPlace), 1.0);
    }`);

  // Eyes, lids and lashes: kind 0, 1, 2. Drawn round the middle of each eye.
  const eyes = (() => {
    const position = [], look = [], index = [];
    for (const side of [1, -1]) {
      for (const kind of [0, 1]) {
        const from = look.length / 4;
        const [rows, around] = [kind ? 14 : 24, 32];
        for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
          // The eye's rings run round its gaze; the lid is the upper half of a shell.
          const e = kind ? (j / rows) * Math.PI * 0.5 : (j / rows) * Math.PI * 0.62;
          const a = (i / around) * Math.PI * 2;
          const p = kind ? [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)] : [Math.sin(e) * Math.cos(a), Math.sin(e) * Math.sin(a), Math.cos(e)];
          position.push(...p);
          look.push(side, kind, j / rows, i / around);
        }
        for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
          const a = from + j * (around + 1) + i;
          index.push(a, a + 1, a + around + 2, a, a + around + 2, a + around + 1);
        }
      }
      const LASHES = 26;
      for (let i = 0; i < LASHES; i++) {
        const u = (i + 0.5) / LASHES;
        const a = Math.PI * (0.13 + 0.74 * u);
        const from = look.length / 4;
        const out = side > 0 ? 1 - u : u; // 1 at the outer corner
        const long = 0.16 + 0.26 * out ** 1.3 + 0.05 * Math.sin(i * 2.1);
        const fan = (Math.cos(a) * 0.45 + side * 0.18 * out);
        for (const [s, t] of [[-1, 0], [1, 0], [-0.7, 0.5], [0.7, 0.5], [0, 1]]) {
          const r = 1.0 + long * t * 0.8;
          position.push(Math.cos(a) * r + fan * long * t + s * 0.017, long * (0.05 * t + 0.5 * t * t), Math.sin(a) * r * (1 + long * 0.35 * t));
          look.push(side, 2, t, out);
        }
        index.push(from, from + 1, from + 3, from, from + 3, from + 2, from + 2, from + 3, from + 4);
      }
    }
    return shape({ attributes: { position: [3, position], look: [4, look] }, index });
  })();
  const eyeMaterial = surface(/* glsl */ `
    in vec3 position;
    in vec4 look;
    uniform vec2 uGaze;
    out vec3 vPlace, vNormal, vLocal;
    out vec4 vLook;
    void main() {
      vec3 p = position, n = position;
      vec3 middle = HEAD + vec3(${f(EYE.at[0])} * look.x, ${f(EYE.at[1])}, ${f(EYE.at[2])}) * HEAD_SIZE;
      vec2 turn;
      if (look.y < 0.5) turn = vec2(-uGaze.y, uGaze.x + look.x * 0.05);
      else turn = vec2(mix(-0.80 + uGaze.y * -0.35, 0.40, uBlink), 0.0);
      float a = turn.x, b = turn.y;
      mat3 pitch = mat3(1, 0, 0, 0, cos(a), sin(a), 0, -sin(a), cos(a));
      mat3 yaw = mat3(cos(b), 0, -sin(b), 0, 1, 0, sin(b), 0, cos(b));
      float size = look.y < 0.5 ? 1.0 - 0.0 : 1.028;
      // The clear bulge in front of the iris
      if (look.y < 0.5) size += 0.035 * smoothstep(0.86, 1.0, position.z);
      mat3 m = mat3(uBones[${INDEX.head}]);
      vec3 q = yaw * pitch * p;
      vPlace = (uBones[${INDEX.head}] * vec4(middle + q * ${f(EYE.radius * HEAD.size)} * size, 1.0)).xyz;
      vNormal = m * (yaw * pitch * n);
      vLocal = position;
      vLook = look;
      gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
    }`, /* glsl */ `${skinPaint}${skinLight}
    in vec3 vPlace, vNormal, vLocal;
    in vec4 vLook;
    uniform float uBlink;
    uniform vec2 uGaze;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
      if (vLook.y > 1.5) { outColor = vec4(misty(vec3(0.010, 0.006, 0.010) + MOONSHINE * 0.02, vPlace), 1.0); return; }
      if (vLook.y > 0.5) {
        float edge = smoothstep(0.13, 0.02, vLook.z);
        vec3 c = mix(mix(SKIN, vec3(0.38, 0.17, 0.32), 0.6), vec3(0.015, 0.008, 0.012), edge);
        outColor = vec4(misty(flesh(vPlace, n, v, c, 0.85, 1.6), vPlace), 1.0);
        return;
      }
      float r = length(vLocal.xy);
      float turn = atan(vLocal.y, vLocal.x);
      const float IRIS = 0.60;
      vec3 white = vec3(0.70, 0.68, 0.68) * (0.75 + 0.25 * smoothstep(0.9, 0.5, r));
      float s = r / IRIS;
      float fibre = noise(vec2(turn * 13.0, s * 2.5)) * 0.6 + noise(vec2(turn * 31.0, s * 5.0)) * 0.4;
      vec3 iris = mix(vec3(0.95, 0.52, 0.08), vec3(0.06, 0.46, 0.33), smoothstep(0.38, 0.72, s + (fibre - 0.5) * 0.35));
      iris *= 0.45 + fibre * 1.1;
      iris *= 1.0 - 0.88 * smoothstep(0.80, 1.0, s);
      iris *= 0.6 + 0.9 * smoothstep(0.5, -0.6, vLocal.y / IRIS); // brightest low down, as light crosses it
      iris = mix(iris, vec3(0.002), smoothstep(0.42, 0.37, s));
      vec3 c = mix(iris, white, smoothstep(0.96, 1.04, s));
      // The upper lid shades the eye.
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      float shade = smoothstep(0.62, 0.05, dot(n, vec3(0, 1, 0))) * 0.75 + 0.25;
      vec3 light = lit(vPlace, n, v, c, 0.45, 60.0, 0.0, shade);
      light += c * vec3(0.10, 0.12, 0.15) * (1.0 - smoothstep(0.96, 1.04, s));
      // Two catchlights, and whatever is glowing nearby
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 toward = normalize(cross(right, up));
      vec3 bounce = reflect(-v, n);
      light += vec3(0.95, 1.0, 1.1) * smoothstep(0.955, 0.975, dot(bounce, normalize(toward + up * 0.75 - right * 0.5))) * 1.5;
      light += vec3(0.4, 0.5, 0.7) * smoothstep(0.93, 0.97, dot(bounce, normalize(toward - up * 0.55 + right * 0.55))) * 0.22;
      for (int i = 0; i < ${common.uLamps.value.length}; i++) {
        vec3 to = uLamps[i].xyz - vPlace;
        light += uLampColors[i] * smoothstep(0.90, 0.985, dot(bounce, normalize(to))) * 0.10 / (0.08 + dot(to, to));
      }
      outColor = vec4(misty(light, vPlace), 1.0);
    }`);

  const hairMaterial = surface(/* glsl */ `
    in vec3 position, normal, along;
    in vec4 look;
    uniform vec3 uHairSway;
    centroid out vec3 vPlace, vNormal, vAlong;
    centroid out vec4 vLook;
    void main() {
      mat4 m = skin();
      vec3 p = (m * vec4(position, 1.0)).xyz;
      float loose = look.x * look.x * (0.5 + look.w * 0.8);
      p += uHairSway * loose * (0.8 + 0.4 * look.z);
      p += vec3(sin(uTime * 2.3 + look.z * 40.0), 0.6 * sin(uTime * 2.9 + look.z * 60.0), cos(uTime * 2.0 + look.z * 50.0)) * 0.0035 * loose * (0.5 + uGust);
      vPlace = p;
      vNormal = mat3(m) * normal;
      vAlong = mat3(m) * along + uHairSway * 2.0 * look.x;
      vLook = look;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    centroid in vec3 vPlace, vNormal, vAlong;
    centroid in vec4 vLook;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal), t = normalize(vAlong);
      if (dot(n, v) < 0.0) n = -n;
      float strand = noise(vec2(vLook.y * 9.0 + vLook.z * 90.0, vLook.x * 2.5)) * 0.6 + noise(vec2(vLook.y * 26.0 + vLook.z * 200.0, vLook.x * 4.0)) * 0.4;
      float s = vLook.x;
      vec3 c = mix(vec3(0.105, 0.022, 0.008), vec3(0.42, 0.115, 0.022), smoothstep(0.0, 0.9, s) * 0.75 + (vLook.z - 0.5) * 0.35);
      c = mix(c, vec3(0.80, 0.33, 0.07), smoothstep(0.72, 1.0, s) * 0.6);
      c *= 0.45 + strand * 1.1;
      float open = mix(0.28, 1.0, smoothstep(0.0, 0.6, vLook.w * 0.7 + s * 0.6)) * (0.62 + 0.38 * (1.0 - vLook.y * vLook.y));
      vec3 light = lit(vPlace, n, v, c, 0.45, 8.0, 0.0, open);
      // Hair shines in bands across the strands.
      vec3 bent = normalize(t + n * (strand - 0.5) * 0.35);
      for (int i = -1; i < ${common.uLamps.value.length}; i++) {
        vec3 l = uMoonDir, power = MOONSHINE;
        if (i >= 0) {
          vec3 to = uLamps[i].xyz - vPlace;
          float d2 = dot(to, to);
          l = to / sqrt(d2 + 1e-5);
          power = uLampColors[i] / (0.05 + d2 / (uLamps[i].w * uLamps[i].w)) * 0.05;
        }
        float h = dot(bent, normalize(l + v));
        float band = sqrt(max(0.0, 1.0 - h * h));
        light += power * (pow(band, 70.0) * 0.22 + pow(band, 18.0) * c * 0.9) * smoothstep(-0.3, 0.4, dot(n, l)) * open;
        // Light from behind sets the edges on fire.
        light += power * c * pow(max(dot(-v, l), 0.0), 5.0) * 1.3 * open;
      }
      float h = dot(bent, normalize(v + vec3(-0.3, 0.8, 0.0)));
      light += vec3(0.20, 0.17, 0.17) * pow(sqrt(max(0.0, 1.0 - h * h)), 60.0) * 0.35 * open;
      outColor = vec4(misty(light, vPlace), 1.0);
    }`);

  const clothMaterial = surface(/* glsl */ `
    in vec3 position, normal;
    in vec4 look, tint;
    uniform vec3 uSkirtSway;
    out vec3 vPlace, vNormal;
    centroid out vec4 vLook;
    out vec3 vTint;
    void main() {
      mat4 m = skin();
      vec3 p = (m * vec4(position, 1.0)).xyz;
      p += (uSkirtSway + vec3(sin(uTime * 3.1 + look.w * 30.0), sin(uTime * 2.7 + look.w * 50.0) * 0.6, cos(uTime * 2.6 + look.w * 40.0)) * 0.006) * tint.w;
      vPlace = p;
      vNormal = mat3(m) * normal;
      vLook = look;
      vTint = tint.rgb;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    in vec3 vPlace, vNormal;
    centroid in vec4 vLook;
    in vec3 vTint;
    out vec4 outColor;
    void main() {
      float u = vLook.x, t = vLook.y, kind = vLook.z;
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
      if (dot(n, v) < 0.0) n = -n;
      vec3 c = vTint * (0.82 + 0.36 * vLook.w);
      float open = 1.0, shine = 24.0, sheen = 0.25;
      if (kind < 0.5) {
        // Dandelion petals end in five small teeth.
        if (t > 0.945 + 0.055 * abs(sin(u * 7.8))) discard;
        c *= (0.62 + 0.5 * t) * (0.88 + 0.12 * cos(u * 16.0));
        c = mix(c * vec3(0.9, 0.62, 0.4), c, smoothstep(0.0, 0.4, t));
        open = 0.35 + 0.65 * smoothstep(0.0, 0.55, t);
      } else if (kind < 1.5) {
        float rib = smoothstep(0.13, 0.03, abs(u)) + smoothstep(0.65, 1.0, sin((t * 6.0 - abs(u) * 1.1) * 6.283)) * 0.4;
        c = mix(c, c * 1.7 + vec3(0.03, 0.04, 0.01), rib * 0.7);
        c *= 1.0 - 0.35 * smoothstep(0.75, 1.0, abs(u));
        open = 0.5 + 0.5 * smoothstep(0.0, 0.4, t);
        sheen = 0.18;
      } else if (kind < 2.5) {
        c *= 0.75 + 0.5 * noise(vec2(vLook.x * 3.0, t * 6.0));
      } else if (kind < 3.5) {
        c *= 0.75 + 0.25 * smoothstep(0.0, 0.5, t) - 0.10 * smoothstep(0.6, 1.0, cos(u * 12.0));
      } else c *= 0.65 + 0.7 * hash(floor(vLook.xy + 0.5));
      vec3 light = lit(vPlace, n, v, c, 0.55, shine, sheen, open);
      // Petals are thin enough to shine through.
      if (kind < 1.5 || kind > 2.5) light += lit(vPlace, -n, v, c * c * 1.2, 0.3, 10.0, 0.0, open) * 0.5;
      outColor = vec4(misty(light, vPlace), 1.0);
    }`);

  const wingMaterial = surface(/* glsl */ `
    in vec4 look;
    uniform vec2 uFlap; // where in the beat, and how wide
    uniform float uSpread;
    out vec3 vPlace, vNormal;
    out vec2 vUv, vAt;
    void main() {
      float side = look.z, lower = look.w;
      vec2 size = mix(vec2(0.60, 0.40), vec2(0.45, 0.34), lower);
      vec2 q = look.xy * size - vec2(0.0, mix(0.3, 0.8, lower) * size.y);
      float lift = mix(0.26, -0.20, lower) * mix(0.2, 1.0, uSpread);
      q = mat2(cos(lift), sin(lift), -sin(lift), cos(lift)) * q;
      float far = q.x / 0.6;
      // The tips follow a little behind the roots.
      float beat = sin(uFlap.x - far * 0.85 - lower * 0.5);
      float back = 0.42 + mix(1.05, 0.0, uSpread) + (beat * uFlap.y) + lower * 0.10;
      vec3 p = vec3(cos(back) * q.x, q.y + 0.03 * far * far * cos(uFlap.x - far) * uFlap.y, -sin(back) * q.x);
      p.z -= 0.05 * far * far * cos(uFlap.x - 0.6) * uFlap.y - 0.018 * sin(look.y * 6.0) * far;
      vec3 n = normalize(vec3(sin(back), 0.12 * sin(look.x * 9.0), cos(back)));
      vec3 root = vec3(0.010 * side, mix(0.738, 0.716, lower), -0.044);
      p.x *= side; n.x *= side;
      mat4 m = uBones[${INDEX.chest}];
      vPlace = (m * vec4(root + p, 1.0)).xyz;
      vNormal = mat3(m) * n;
      vUv = vec2(look.x * (1000.0 / 1024.0) + 12.0 / 1024.0, (look.y * 488.0 + 12.0) / 1024.0 + 0.5 * (1.0 - lower));
      vAt = look.xy;
      gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
    }`, /* glsl */ `
    uniform sampler2D uVeins;
    in vec3 vPlace, vNormal;
    in vec2 vUv, vAt;
    out vec4 outColor;
    void main() {
      vec3 tex = texture(uVeins, vUv).rgb;
      if (tex.g < 0.02) discard;
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
      if (dot(n, v) < 0.0) n = -n;
      float c = dot(n, v);
      // Thin film: the colour depends on thickness and on the angle you see it from.
      float thick = 0.55 + noise(vAt * vec2(5.0, 7.0)) * 0.55 + vAt.x * 0.55 + tex.b * 0.35;
      vec3 film = 0.5 + 0.5 * cos(6.2831853 * (thick * (0.55 + 0.75 * c) * vec3(1.0, 1.22, 1.48) + vec3(0.05, 0.12, 0.02)));
      film = mix(film, vec3(0.45, 0.80, 0.95), 0.30);
      vec3 light = ABOVE * 1.6 + vec3(0.10) + glowAt(vPlace) * 0.10;
      light += MOONSHINE * (0.25 + 1.5 * pow(max(dot(-v, uMoonDir), 0.0), 3.0));
      vec3 glint = MOONSHINE * gloss(n, v, uMoonDir, 40.0) * 0.5;
      for (int i = 0; i < ${common.uLamps.value.length}; i++) {
        vec3 to = uLamps[i].xyz - vPlace;
        float d2 = dot(to, to);
        vec3 power = uLampColors[i] * 0.05 / (0.05 + d2 / (uLamps[i].w * uLamps[i].w));
        light += power * 0.8;
        glint += power * gloss(n, v, to / sqrt(d2 + 1e-5), 24.0) * 0.5;
      }
      float vein = tex.r;
      float rim = pow(tex.b, 1.5);
      float edge = fresnel(c);
      float a = (0.10 + 0.22 * rim + 0.35 * edge);
      vec3 color = film * light * (0.30 + 0.75 * rim + 0.9 * edge) + glint * (0.4 + film);
      vec3 cord = mix(vec3(0.75, 0.62, 0.36), film, 0.45) * light * 0.95;
      color = mix(color, cord, vein * 0.8);
      a = mix(a, 0.80, vein * 0.8);
      // Dust along the rims that glitters
      float speck = step(0.985, hash(floor(vUv * 420.0)));
      color += film * speck * rim * pow(0.5 + 0.5 * sin(uTime * 5.0 + hash(floor(vUv * 420.0) + 5.0) * 40.0 + c * 30.0), 8.0) * 2.4;
      outColor = vec4(misty(color, vPlace), a) * smoothstep(0.02, 0.5, tex.g);
    }`, LAYERED);

  const solid = new Group();
  solid.add(
    drawn(pieces[0], bodyMaterial), drawn(pieces[1], headMaterial), drawn(pieces[2], handMaterial), drawn(pieces[3], handMaterial),
    drawn(eyes, eyeMaterial), drawn(shape(combHair()), hairMaterial), drawn(shape(sew()), clothMaterial),
  );
  return { rig, uniforms, solid, wings: drawn(shape(wingShape()), wingMaterial) };
}
