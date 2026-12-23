// The ground, the grass and everything else in the meadow that stays rooted.

import {
  BufferAttribute, CircleGeometry, Float32BufferAttribute, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, RawShaderMaterial, Sphere, Vector3,
} from 'three';
import { randomizer } from '../../shared/random.js';
import { FIELD, bend, common, night } from './night-glsl.js';

/** Where a rooted dandelion holds its head, for shaders. root: x, z, height, seed. */
export const plant = /* glsl */ `
void plantAt(vec4 root, out vec3 a, out vec3 b, out vec3 c) {
  a = vec3(root.x, 0.0, root.y);
  vec2 lean = (vec2(hash(root.xy), hash(root.yx + 3.0)) - 0.5) * 0.34 * root.z;
  vec2 sway = wind(root.xy) * root.z * 0.17;
  b = a + vec3(lean.x * -0.15, root.z * 0.62, lean.y * -0.15);
  c = a + vec3(lean.x + sway.x, root.z - dot(sway, sway) * 0.5, lean.y + sway.y);
}`;

const surface = (vertexShader, fragmentShader, options) =>
  new RawShaderMaterial({ glslVersion: GLSL3, uniforms: common, vertexShader: night + vertexShader, fragmentShader: night + fragmentShader, ...options });

/** One shape drawn many times. data: lists of numbers for each copy, by name. */
export function copies(shape, data, count) {
  const geometry = new InstancedBufferGeometry();
  for (const [name, [size, values]] of Object.entries(shape.attributes)) geometry.setAttribute(name, new Float32BufferAttribute(values, size));
  if (shape.index) geometry.setIndex(shape.index);
  for (const [name, [size, values]] of Object.entries(data)) geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), size));
  geometry.instanceCount = count;
  return geometry;
}

/** A strip `across` quads wide and `along` quads long. position: across -1 to 1, along 0 to 1. */
export function strip(along, across = 1, pointed = false) {
  const position = [];
  const index = [];
  for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) position.push((i / across) * 2 - 1, j / along);
  const w = across + 1;
  for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
    const a = j * w + i;
    index.push(a, a + 1, a + w + 1);
    if (!(pointed && j === along - 1 && across === 1)) index.push(a, a + w + 1, a + w);
  }
  return { attributes: { position: [2, position] }, index };
}

function growGrass(random) {
  const group = new Group();
  const SIDE = 5;
  const size = (FIELD * 2) / SIDE;
  const beds = Array.from({ length: SIDE * SIDE }, () => ({ root: [], look: [] }));
  const sow = (x, z, tall, wide) => {
    const i = Math.min(SIDE - 1, Math.floor((x + FIELD) / size));
    const j = Math.min(SIDE - 1, Math.floor((z + FIELD) / size));
    const bed = beds[j * SIDE + i];
    bed.root.push(x, z, tall, wide);
    bed.look.push(random() * 6.283, random(), random(), random());
  };
  const patch = (x, z) => 0.72 + 0.28 * Math.sin(x * 1.3 + Math.sin(z * 0.9) * 2) * Math.cos(z * 1.1 + 1);
  for (let i = 0; i < 21000; i++) {
    const r = 5 * Math.sqrt(random());
    const a = random() * 6.283;
    const [x, z] = [r * Math.cos(a), r * Math.sin(a)];
    sow(x, z, (0.22 + 0.5 * random() ** 1.4) * patch(x, z) * 1.25, 0.011 + random() * 0.013);
  }
  for (let i = 0; i < 36000; i++) {
    const [x, z] = [(random() * 2 - 1) * FIELD, (random() * 2 - 1) * FIELD];
    const r = Math.hypot(x, z);
    if (r < 4.6 || r > FIELD || random() > 1.25 - r / 20) continue;
    sow(x, z, (0.34 + 0.62 * random()) * patch(x, z) * (1.1 + r * 0.022), 0.016 + r * 0.0021);
  }
  const material = surface(/* glsl */ `
    in vec2 position;
    in vec4 root, look; // x, z, height, width; turn, bend, tint, spare
    out vec3 vColor, vPlace;
    out float vAcross;
    void main() {
      float t = position.y;
      vec3 at = vec3(root.x, 0.0, root.y);
      float near = distance(cameraPosition.xz, at.xz);
      float tall = root.z * smoothstep(0.35, 1.5, near + max(0.0, cameraPosition.y - 1.6));
      vec2 facing = vec2(cos(look.x), sin(look.x));
      vec2 push = facing * (0.10 + look.y * 0.55) + wind(at.xz) * (0.75 + look.w * 0.5);
      vec2 away = at.xz - uFairy.xz;
      push += away * uFairy.w * exp(-dot(away, away) * 1.6) * (0.8 + 0.4 * sin(uTime * 21.0 + look.x));
      vec3 blown = at - uBreath.xyz;
      float ahead = dot(blown, uBreathDir);
      push += uBreathDir.xz * uBreath.w * smoothstep(-0.2, 0.6, ahead) * exp(-ahead * 0.7) * exp(-dot(blown.xz - uBreathDir.xz * ahead, blown.xz - uBreathDir.xz * ahead) * 2.0) * (0.8 + 0.3 * sin(uTime * 17.0 + look.x));
      push *= min(1.0, 1.15 / (length(push) + 0.25));
      // A blade that bends keeps its length.
      float drop = dot(push, push) * 0.42;
      vec3 p = at + vec3(push.x * t * t, t - drop * t * t, push.y * t * t) * tall;
      vec3 along = normalize(vec3(push.x * 2.0 * t, 1.0 - 2.0 * drop * t, push.y * 2.0 * t));
      vec3 toEye = normalize(cameraPosition - p);
      vec3 flat_ = vec3(-facing.y, 0.0, facing.x);
      // Turn blades that are edge on a little, so they never vanish.
      vec3 side = normalize(mix(flat_, normalize(cross(along, toEye)) * sign(dot(cross(along, toEye), flat_) + 1e-4), 0.45));
      float wide = root.w * (1.0 - pow(t, 1.8)) * (0.75 + 0.6 * t);
      float seen = max(wide, uPixel * near * 0.7 * (1.0 - t));
      p += side * position.x * seen;
      vec3 n = normalize(cross(side, along) + side * position.x * 0.5);
      if (dot(n, toEye) < 0.0) n = -n;
      vec3 deep = mix(vec3(0.012, 0.040, 0.022), vec3(0.020, 0.045, 0.030), look.z);
      vec3 tip = mix(vec3(0.070, 0.175, 0.060), vec3(0.120, 0.185, 0.070), look.z * look.z);
      tip = mix(tip, vec3(0.24, 0.20, 0.10), step(0.955, look.w));
      vec3 color = mix(deep, tip, t);
      float open = mix(0.10, 1.0, smoothstep(0.05, 0.85, t * tall / 0.5));
      vec3 c = lit(p, n, toEye, color, 0.5, 26.0, 0.30, open);
      // Moonlight shining through from behind
      c += tip * vec3(0.55, 0.85, 0.75) * pow(max(dot(-toEye, uMoonDir), 0.0), 3.0) * t * open * 1.3;
      // Dewy tips throw coloured light back as it is, not greened.
      c += glowAt(p) * (0.02 + 0.11 * t * t) * open * (0.5 + look.w);
      // A drop of dew at some tips
      c += vec3(0.8, 0.95, 1.2) * smoothstep(0.9, 1.0, t) * step(0.95, look.y) * pow(0.5 + 0.5 * sin(look.x * 40.0 + dot(toEye, vec3(60.0, 40.0, 50.0))), 6.0) * 0.35;
      vColor = c;
      vPlace = p;
      vAcross = position.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    in vec3 vColor, vPlace;
    in float vAcross;
    out vec4 outColor;
    void main() {
      vec3 c = vColor * (0.82 + 0.35 * abs(vAcross) - 0.25 * smoothstep(0.25, 0.0, abs(vAcross)));
      outColor = vec4(misty(c, vPlace), 1.0);
    }`, { side: 2 });
  const shape = strip(4, 1, true);
  beds.forEach(({ root, look }, k) => {
    if (!root.length) return;
    const geometry = copies(shape, { root: [4, root], look: [4, look] }, root.length / 4);
    const middle = new Vector3(((k % SIDE) + 0.5) * size - FIELD, 0.4, (Math.floor(k / SIDE) + 0.5) * size - FIELD);
    geometry.boundingSphere = new Sphere(middle, size * 0.75 + 0.6);
    group.add(new Mesh(geometry, material));
  });
  return group;
}

/** Tall grasses that have gone to seed. */
function growPlumes(random) {
  const position = [];
  const index = [];
  const quad = (kind, along, turn, grain) => {
    const at = position.length / 4;
    // corner x, corner y, where along the stem, and which kind of piece
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) position.push(x, kind ? y : along + y * grain, kind ? along : -1, turn);
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  for (let i = 0; i < 8; i++) quad(0, i / 8, 0, 1 / 8);
  for (let i = 0; i < 34; i++) quad(1, 0.7 + 0.3 * (i / 34), i * 2.4, 0);
  const root = [];
  for (let i = 0; i < 380; i++) {
    const a = random() * 6.283;
    const r = 2.2 + 11 * Math.sqrt(random());
    if (r * Math.sin(a) > 0.4) continue; // they would stand in front of the fairy
    root.push(r * Math.cos(a), r * Math.sin(a), 0.85 + random() * 0.6, random());
  }
  const material = surface(/* glsl */ `${bend}
    in vec4 position, root;
    out vec3 vColor, vPlace;
    out vec2 vAt;
    void main() {
      vec2 lean = (vec2(hash(root.xy), hash(root.yx + 5.0)) - 0.5) * 0.4 + wind(root.xy) * 0.42;
      vec3 a = vec3(root.x, 0.0, root.y);
      float tall = root.z * smoothstep(0.7, 1.9, distance(cameraPosition.xz, a.xz));
      vec3 c = a + vec3(lean.x, 1.0 - dot(lean, lean) * 0.4, lean.y) * tall;
      vec3 b = a + vec3(lean.x * 0.1, 0.62, lean.y * 0.1) * tall;
      vec3 along;
      bool grain = position.z >= 0.0;
      vec3 p = bezier(a, b, c, grain ? position.z : position.y, along);
      vec3 toEye = normalize(cameraPosition - p);
      vec3 side = normalize(cross(along, toEye));
      vec3 n = normalize(cross(side, along));
      if (grain) {
        float s = (position.z - 0.7) / 0.3;
        vec3 out_ = normalize(side * cos(position.w) + n * sin(position.w) + along * 1.5);
        vec3 wide = normalize(cross(out_, toEye));
        float long_ = 0.05 * (1.15 - s) * (0.6 + 0.7 * smoothstep(0.0, 0.2, s));
        p += out_ * position.y * long_ + wide * position.x * long_ * 0.17 * sin(3.14159 * (position.y * 0.86 + 0.12));
        n = normalize(cross(wide, out_));
      } else p += side * position.x * max(0.0042, uPixel * distance(cameraPosition, p) * 0.6);
      vec3 color = grain ? mix(vec3(0.24, 0.17, 0.15), vec3(0.36, 0.30, 0.22), root.w) : vec3(0.10, 0.15, 0.07);
      vColor = lit(p, n, toEye, color, 0.6, 18.0, 0.3, mix(0.15, 1.0, smoothstep(0.1, 0.6, p.y)));
      vColor += color * MOONSHINE * pow(max(dot(-toEye, uMoonDir), 0.0), 4.0) * 1.1;
      vPlace = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    in vec3 vColor, vPlace;
    out vec4 outColor;
    void main() { outColor = vec4(misty(vColor, vPlace), 1.0); }`, { side: 2 });
  const mesh = new Mesh(copies({ attributes: { position: [4, position] }, index }, { root: [4, root] }, root.length / 4), material);
  mesh.frustumCulled = false;
  return mesh;
}

/** The toothed leaves that lie in a ring round the foot of every dandelion. */
function growLeaves(random, plants) {
  const root = [];
  const look = [];
  for (const [x, z, tall] of plants) {
    const leaves = 7 + Math.floor(random() * 4);
    const from = random() * 6.283;
    for (let i = 0; i < leaves; i++) {
      root.push(x, z, from + (i / leaves) * 6.283 + random() * 0.4, 0.32 + tall * 0.17 * (0.6 + random() * 0.7));
      look.push(0.4 + random() * 0.9, random());
    }
  }
  const material = surface(/* glsl */ `
    in vec2 position, look;
    in vec4 root;
    out vec3 vPlace, vNormal;
    out vec2 vAt;
    out float vTint;
    void main() {
      float t = position.y;
      vec3 out_ = vec3(cos(root.z), 0.0, sin(root.z));
      vec3 side = vec3(-out_.z, 0.0, out_.x);
      float rise = look.x;
      vec2 arc = vec2(sin(t * 1.5) * 0.85, t * rise - t * t * rise * 0.72) * root.w;
      vec3 p = vec3(root.x, 0.02, root.y) + out_ * arc.x + vec3(0, arc.y, 0);
      p.xz += wind(p.xz) * t * t * 0.05;
      vec3 along = normalize(out_ * cos(t * 1.5) * 1.275 + vec3(0, rise - 1.44 * t * rise, 0));
      // Teeth point back towards the root, and the end is one big lobe.
      float tooth = fract(t * 5.5 + 0.15);
      float lobes = mix(0.30 + 0.70 * (1.0 - tooth), 1.0, smoothstep(0.78, 0.84, t));
      float wide = root.w * 0.17 * lobes * smoothstep(0.0, 0.5, t + 0.16) * sqrt(max(0.0, 1.0 - pow(t, 5.0)));
      vec3 n = normalize(cross(side, along));
      if (n.y < 0.0) n = -n;
      p += side * position.x * wide + n * abs(position.x) * wide * 0.32;
      vNormal = normalize(n - side * position.x * 0.45);
      vPlace = p;
      vAt = vec2(position.x * wide / root.w, t);
      vTint = look.y;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    in vec3 vPlace, vNormal;
    in vec2 vAt;
    in float vTint;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace);
      vec3 n = normalize(vNormal);
      if (dot(n, v) < 0.0) n = -n;
      float rib = smoothstep(0.012, 0.004, abs(vAt.x));
      float veins = smoothstep(0.75, 1.0, sin((vAt.y * 13.0 + abs(vAt.x) * 22.0) * 6.283) * 0.5 + 0.5) * smoothstep(0.004, 0.03, abs(vAt.x));
      vec3 c = mix(vec3(0.030, 0.095, 0.035), vec3(0.060, 0.130, 0.040), vTint);
      c = mix(c, vec3(0.16, 0.20, 0.11), rib * 0.8 + veins * 0.25);
      outColor = vec4(misty(lit(vPlace, n, v, c, 0.4, 30.0, 0.35, 0.55), vPlace), 1.0);
    }`, { side: 2 });
  const mesh = new Mesh(copies(strip(33, 2), { root: [4, root], look: [2, look] }, look.length / 2), material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Dandelions still in flower, and buds. */
function growFlowers(random, plants) {
  const root = [];
  const look = [];
  for (const [x, z, tall, seed] of plants) {
    for (const [petals, lift, long] of [[26, 0.12, 1], [24, 0.42, 0.88], [18, 0.75, 0.7], [12, 1.12, 0.5], [7, 1.4, 0.34]]) {
      for (let i = 0; i < petals; i++) {
        root.push(x, z, tall, seed);
        look.push(((i + random() * 0.6) / petals) * 6.283, lift + random() * 0.14, long * (0.9 + random() * 0.2), random());
      }
    }
  }
  const material = surface(/* glsl */ `${bend}${plant}
    in vec2 position;
    in vec4 root, look;
    out vec3 vPlace, vNormal;
    out vec3 vAt;
    flat out float vKind;
    void main() {
      vec3 a, b, c, up;
      plantAt(root, a, b, c);
      vec3 p = bezier(a, b, c, 1.0, up);
      vec3 u = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
      vec3 out_ = u * cos(look.x) + cross(up, u) * sin(look.x);
      float t = position.y;
      float lift = look.y + t * 0.22;
      vec3 along = out_ * cos(lift) + up * sin(lift);
      vec3 side = normalize(cross(up, out_));
      float long_ = 0.092 * look.z;
      vec3 n = normalize(cross(along, side));
      p += up * 0.012 + out_ * 0.008 + along * t * long_ + side * position.x * 0.0085 * (0.55 + 0.6 * t);
      p -= n * position.x * position.x * 0.003;
      vNormal = n;
      vPlace = p;
      vAt = vec3(position, look.w);
      vKind = root.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, /* glsl */ `
    in vec3 vPlace, vNormal, vAt;
    flat in float vKind;
    out vec4 outColor;
    void main() {
      if (vAt.y > 0.955 + 0.045 * abs(sin(vAt.x * 7.0))) discard;
      vec3 v = normalize(cameraPosition - vPlace);
      vec3 n = normalize(vNormal);
      if (dot(n, v) < 0.0) n = -n;
      // Gold, rose, blue, violet and white ones, some with a faint light of their own
      float k = vKind * 5.0;
      vec3 deep = k < 1.6 ? vec3(0.62, 0.24, 0.01) : k < 2.5 ? vec3(0.55, 0.04, 0.16) : k < 3.4 ? vec3(0.05, 0.12, 0.60) : k < 4.3 ? vec3(0.26, 0.05, 0.55) : vec3(0.55, 0.35, 0.40);
      vec3 pale = k < 1.6 ? vec3(0.95, 0.62, 0.05) : k < 2.5 ? vec3(0.98, 0.32, 0.50) : k < 3.4 ? vec3(0.25, 0.60, 1.00) : k < 4.3 ? vec3(0.68, 0.36, 1.00) : vec3(0.95, 0.90, 0.95);
      vec3 c = mix(deep, pale, vAt.y) * (0.8 + 0.3 * vAt.z) * (0.86 + 0.14 * cos(vAt.x * 12.0));
      outColor = vec4(misty(lit(vPlace, n, v, c, 0.7, 20.0, 0.15, 0.3 + 0.7 * vAt.y) + c * (0.10 + 0.22 * (1.0 - vAt.y)) * step(1.6, k), vPlace), 1.0);
    }`, { side: 2 });
  const mesh = new Mesh(copies(strip(4, 2), { root: [4, root], look: [4, look] }, root.length / 4), material);
  mesh.frustumCulled = false;
  return mesh;
}

function layGround() {
  const geometry = new CircleGeometry(70, 64);
  const uv = geometry.attributes.position.array;
  const position = new Float32Array(uv.length);
  for (let i = 0; i < uv.length; i += 3) position.set([uv[i], 0, uv[i + 1]], i);
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  const mesh = new Mesh(geometry, surface(/* glsl */ `
    in vec3 position;
    out vec3 vPlace;
    void main() {
      vPlace = position;
      gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
    }`, /* glsl */ `
    in vec3 vPlace;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace);
      float tufts = fbm(vPlace.xz * 3.0);
      float far = smoothstep(9.0, 16.0, length(vPlace.xz));
      vec3 c = mix(vec3(0.010, 0.016, 0.012), vec3(0.030, 0.062, 0.036), tufts) * (1.0 + far);
      outColor = vec4(misty(lit(vPlace, vec3(0, 1, 0), v, c, 0.3, 10.0, 0.0, 0.55), vPlace), 1.0);
    }`, { side: 2 }));
  mesh.frustumCulled = false;
  return mesh;
}

/** clocks, flowers: lists of [x, z, height, seed]. */
export function growMeadow(clocks, flowers) {
  const random = randomizer(12);
  const group = new Group();
  group.add(growGrass(random), growPlumes(random), growLeaves(random, [...clocks, ...flowers]), growFlowers(random, flowers), layGround());
  return group;
}
