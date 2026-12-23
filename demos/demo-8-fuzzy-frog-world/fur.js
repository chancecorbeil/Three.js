// The pink fur that covers the ground and the pompom trees, the skin under it, and the marks animals leave in it.

import {
  BufferGeometry, Float32BufferAttribute, GLSL3, Group, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter,
  Mesh, RawShaderMaterial, Sphere, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { randomizer } from '../../shared/random.js';
import { combAt, heightAt, normalAt, patchAt, TREES } from './land.js';
import { common, lock, REACH, SUN, world } from './world-glsl.js';

const { sin, cos, min, max, sqrt, hypot, PI } = Math;
export const FUR = 0.2; // how long the fur is near the animals

/** A strip two triangles wide for every step from root to tip. */
export function ribbon(steps) {
  const position = [];
  const index = [];
  for (let j = 0; j <= steps; j++) position.push(-1, j / steps, 1, j / steps);
  for (let j = 0; j < steps; j++) index.push(j * 2, j * 2 + 1, j * 2 + 3, j * 2, j * 2 + 3, j * 2 + 2);
  return { position, index };
}
/** One ribbon drawn many times. data: name to [numbers for each, list]. */
export function strands(steps, data, count) {
  const { position, index } = ribbon(steps);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 2));
  geometry.setIndex(index);
  for (const [name, [size, values]] of Object.entries(data)) geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), size));
  geometry.instanceCount = count;
  return geometry;
}

const uniforms = { ...common, uLong: { value: 1 } };

const furMaterial = () => new RawShaderMaterial({
  glslVersion: GLSL3, uniforms, side: 2, alphaToCoverage: true,
  vertexShader: `${world}
    uniform float uLong;
    in vec2 position;
    in vec4 root, up, comb; // place and length; way out and width; way it lies and seed
    in vec2 tint; // colour, and how many hairs
    out vec3 vColor, vPlace;
    out vec2 vAt;
    flat out vec2 vLock;
    void main() {
      float t = position.y;
      vec4 trod = troddenAt(root.xz) * smoothstep(1.6, 0.4, root.y);
      float tall = root.w * uLong;
      float stray = hash(comb.w * 77.0);
      vec2 push = trod.xy + breeze(root.xz) * (0.6 + stray * 0.6);
      vec3 lie = comb.xyz + vec3(push.x, 0.0, push.y) * 1.5;
      lie -= up.xyz * dot(lie, up.xyz);
      float press = clamp(trod.z, 0.0, 1.0);
      vec3 start = normalize(up.xyz * (1.0 + 0.5 * stray) * (1.0 - press * 0.85) + lie * 0.45);
      vec3 end = normalize(up.xyz * (0.42 - 0.4 * press) + lie * (0.9 + press) + vec3(0.0, -0.18, 0.0));
      vec3 dir = normalize(mix(start, end, t));
      vec3 p = root.xyz + (start * (t - t * t * 0.5) + end * t * t * 0.5) * tall;
      vec3 v = cameraPosition - p;
      float d = length(v);
      v /= d;
      vec3 side = cross(dir, v);
      side /= max(length(side), 0.15);
      float wide = max(up.w * (1.0 - 0.55 * t * t), uPixel * d * 0.8);
      p += side * position.x * wide;
      vec3 deep = mix(vec3(0.47, 0.085, 0.19), vec3(0.56, 0.11, 0.26), tint.x);
      vec3 pale = mix(vec3(0.93, 0.36, 0.49), vec3(0.98, 0.60, 0.68), tint.x);
      pale = mix(pale, vec3(1.0, 0.82, 0.84), smoothstep(0.82, 1.0, stray) * 0.8);
      vec3 color = mix(deep, pale, smoothstep(0.0, 0.85, t));
      vec3 n = normalize(up.xyz + side * position.x * 0.35 + lie * 0.25);
      vColor = furLight(dir, n, v, color, t, 1.0 - 0.45 * press * (1.0 - t), 1.0 - 0.9 * trod.w) * (1.0 - 0.42 * trod.w);
      vPlace = p;
      vAt = vec2(position.x, t);
      vLock = vec2(comb.w, tint.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `${world}${lock}
    in vec3 vColor, vPlace;
    in vec2 vAt;
    flat in vec2 vLock;
    out vec4 outColor;
    void main() {
      vec2 h = hairs(vAt.x, vAt.y, vLock.x, vLock.y, 1.0);
      if (h.x < 0.08) discard;
      outColor = vec4(milky(vColor * h.y, vPlace), h.x);
    }`,
});

/** The skin under the fur, so that partings look deep rather than empty. */
const skinMaterial = () => new RawShaderMaterial({
  glslVersion: GLSL3, uniforms, side: 2,
  vertexShader: `${world}
    in vec3 position, normal;
    out vec3 vPlace, vNormal;
    void main() { vPlace = position; vNormal = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `${world}
    in vec3 vPlace, vNormal;
    out vec4 outColor;
    void main() {
      vec4 trod = troddenAt(vPlace.xz) * smoothstep(1.6, 0.4, vPlace.y);
      float d = distance(vPlace, cameraPosition);
      // Far off, where there are fewer hairs, the ground takes on their colour.
      vec3 c = mix(vec3(0.66, 0.18, 0.31), vec3(0.93, 0.44, 0.56), smoothstep(6.0, 18.0, d));
      c *= 0.8 + 0.4 * noise(vPlace.xz * vec2(23.0, 31.0));
      outColor = vec4(milky(furLight(vec3(0, 1, 0), normalize(vNormal), normalize(cameraPosition - vPlace), c, mix(0.25, 0.8, smoothstep(6.0, 18.0, d)), 1.0, 1.0 - trod.w), vPlace), 1.0);
    }`,
});

const unit = (v) => {
  const l = hypot(...v) || 1;
  return v.map((c) => c / l);
};

function growGround(random, material) {
  // Beds shaped like slices of a target, so that what is out of view is skipped.
  const beds = new Map();
  const sow = (r, a, long, wide, hairs) => {
    const [x, z] = [r * cos(a), r * sin(a)];
    const ring = r < 1.6 ? 0 : r < 4.5 ? 1 : r < 12 ? 2 : 3;
    const slices = [1, 10, 14, 14][ring];
    const slice = Math.floor(((a / (2 * PI)) % 1) * slices);
    const key = ring * 20 + slice;
    if (!beds.has(key)) beds.set(key, { ring, root: [], up: [], comb: [], tint: [] });
    const bed = beds.get(key);
    const up = normalAt(x, z);
    const tuft = patchAt(x * 7 + 31, z * 7);
    const turn = combAt(x, z) + (tuft - 0.5) * 2.0 + (random() - 0.5) * 0.7;
    bed.root.push(x, heightAt(x, z) - 0.01, z, long * (0.72 + 0.35 * tuft + 0.3 * random()) * (0.8 + 0.45 * patchAt(x * 0.8, z * 0.8 + 9)));
    bed.up.push(...up, wide);
    bed.comb.push(cos(turn), 0, sin(turn), random());
    bed.tint.push(min(1, max(0, patchAt(x * 0.9 + 5, z * 0.9) * 0.8 + 0.3 * random() - 0.05)), hairs);
  };
  for (let i = 0; i < 100000; i++) sow(6.2 * random() ** 0.66, random() * 2 * PI, FUR, 0.0105 + 0.006 * random(), 5);
  for (let i = 0; i < 42000; i++) {
    const r = 5.6 + 11 * random() ** 1.15;
    sow(r, random() * 2 * PI, FUR * (1 + r * 0.045), 0.008 + r * 0.0034, 6);
  }
  for (let i = 0; i < 20000; i++) {
    const r = 15 + 30 * random();
    sow(r, random() * 2 * PI, 0.5 + r * 0.012, 0.035 + r * 0.004, 7);
  }
  return [...beds.values()].map(({ ring, root, up, comb, tint }) => {
    const geometry = strands(ring < 2 ? 5 : 3, { root: [4, root], up: [4, up], comb: [4, comb], tint: [2, tint] }, tint.length / 2);
    geometry.boundingSphere = bounds(root);
    return new Mesh(geometry, material);
  });
}

function bounds(root) {
  const [low, high] = [new Vector3(1e9, 1e9, 1e9), new Vector3(-1e9, -1e9, -1e9)];
  const p = new Vector3();
  for (let i = 0; i < root.length; i += 4) {
    p.fromArray(root, i);
    low.min(p);
    high.max(p);
  }
  return new Sphere(low.clone().add(high).multiplyScalar(0.5), low.distanceTo(high) / 2 + 0.6);
}

function growTrees(random, material, skin) {
  const group = [];
  for (const [x, z, tall, size] of TREES) {
    const base = heightAt(x, z);
    const lean = (random() - 0.5) * 0.35;
    const middle = [x + lean * tall, base + tall + size * 0.7, z];
    const data = { root: [], up: [], comb: [], tint: [] };
    const tone = random();
    const hair = (at, up, comb, long, wide) => {
      data.root.push(...at, long * (0.75 + 0.5 * random()));
      data.up.push(...up, wide);
      data.comb.push(...comb, random());
      data.tint.push(min(1, max(0, tone * 0.7 + 0.4 * random())), 6);
    };
    const near = hypot(x, z) < 12;
    for (let i = 0; i < (near ? 3400 : 2000); i++) {
      const h = 1 - 2 * random();
      const a = random() * 2 * PI;
      const s = sqrt(1 - h * h);
      const n = [cos(a) * s, h, sin(a) * s];
      const whorl = [-n[2] + 0.4 * sin(h * 6), -0.55, n[0]];
      hair(n.map((v, c) => middle[c] + v * size * 0.72), n, unit(whorl), size * 0.42, size * 0.03);
    }
    for (let i = 0; i < 700; i++) {
      const [t, a] = [random(), random() * 2 * PI];
      const w = size * (0.11 + 0.09 * (1 - t) ** 3);
      hair([x + lean * tall * t * t + cos(a) * w, base + tall * 1.1 * t, z + sin(a) * w], [cos(a), 0.1, sin(a)], [0, -1, 0], size * 0.22, size * 0.025);
    }
    const geometry = strands(3, { root: [4, data.root], up: [4, data.up], comb: [4, data.comb], tint: [2, data.tint] }, data.tint.length / 2);
    geometry.boundingSphere = bounds(data.root);
    // What the hairs grow from
    const [position, normal, index] = [[], [], []];
    const lathe = (rows, at) => {
      const from = position.length / 3;
      rows.forEach(([r, y, up], j) => {
        for (let k = 0; k <= 14; k++) {
          const a = (k / 14) * 2 * PI;
          const [cx, cz] = at(y);
          position.push(cx + cos(a) * r, y, cz + sin(a) * r);
          normal.push(...unit([cos(a), up, sin(a)]));
          if (j && k) {
            const q = from + j * 15 + k;
            index.push(q, q - 1, q - 16, q, q - 16, q - 15);
          }
        }
      });
    };
    lathe(Array.from({ length: 11 }, (_, j) => {
      const a = (j / 10 - 0.5) * PI;
      return [cos(a) * size * 0.74, middle[1] + sin(a) * size * 0.74, Math.tan(a * 0.98)];
    }), () => [middle[0], z]);
    lathe(Array.from({ length: 9 }, (_, j) => {
      const t = j / 8;
      return [size * (0.11 + 0.09 * (1 - t) ** 3), base - 0.1 + tall * 1.12 * t, 0];
    }), (y) => [x + lean * tall * ((y - base) / tall / 1.1) ** 2, z]);
    const core = new BufferGeometry();
    core.setAttribute('position', new Float32BufferAttribute(position, 3));
    core.setAttribute('normal', new Float32BufferAttribute(normal, 3));
    core.setIndex(index);
    group.push(new Mesh(geometry, material), new Mesh(core, skin));
  }
  return group;
}

function layGround(skin) {
  const [position, normal, index] = [[], [], []];
  const [RINGS, SPOKES] = [90, 120];
  for (let j = 0; j <= RINGS; j++) for (let k = 0; k <= SPOKES; k++) {
    const r = 62 * (j / RINGS) ** 1.9;
    const a = (k / SPOKES) * 2 * PI;
    const [x, z] = [r * cos(a), r * sin(a)];
    position.push(x, heightAt(x, z), z);
    normal.push(...normalAt(x, z));
    if (j && k) {
      const q = j * (SPOKES + 1) + k;
      index.push(q, q - 1, q - SPOKES - 2, q, q - SPOKES - 2, q - SPOKES - 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, skin);
  mesh.frustumCulled = false;
  return mesh;
}

export function growWorld() {
  const random = randomizer(8);
  const material = furMaterial();
  const skin = skinMaterial();
  const group = new Group();
  const ground = growGround(random, material);
  group.add(layGround(skin), ...ground, ...growTrees(random, material, skin));
  const furry = group.children.filter(({ geometry }) => geometry.isInstancedBufferGeometry);
  const full = furry.map(({ geometry }) => geometry.instanceCount);
  return {
    group,
    set long(value) { uniforms.uLong.value = value; },
    /** Draws only a share of the hairs, for slower computers. */
    thin(share) { furry.forEach(({ geometry }, i) => (geometry.instanceCount = Math.ceil(full[i] * share))); },
  };
}

export const MARKS = 26;
/** A picture of the ground from above: which way the fur is pushed (red, green), how flat it is (blue) and how much shade it is in (alpha). */
export class Trodden {
  constructor() {
    const make = () => new WebGLRenderTarget(320, 320, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    this.now = make();
    this.next = make();
    this.marks = Array.from({ length: MARKS }, () => new Vector4(0, 0, 0, 0)); // x, z, size, weight
    this.shades = Array.from({ length: MARKS }, () => new Vector4(0, 0, 0, 0)); // x, z, size, strength
    this.uniforms = { uWas: { value: null }, uKeep: { value: 0 }, uMarks: { value: this.marks }, uShades: { value: this.shades } };
    this.pass = new FullscreenPass(/* glsl */ `
      precision highp sampler2D;
      uniform sampler2D uWas;
      uniform float uKeep;
      uniform vec4 uMarks[${MARKS}], uShades[${MARKS}];
      void main() {
        vec3 was = texture(uWas, vUv).xyz * uKeep;
        vec2 p = (vUv - 0.5) * ${(REACH * 2).toFixed(1)};
        float light = 1.0;
        for (int i = 0; i < ${MARKS}; i++) {
          vec4 m = uMarks[i];
          if (m.w > 0.001) {
            vec2 d = p - m.xy;
            float r = length(d) / m.z;
            float flat_ = m.w * smoothstep(1.05, 0.55, r);
            vec2 push = d / max(length(d), 1e-3) * m.w * smoothstep(1.7, 0.85, r) * smoothstep(0.0, 0.5, r) * 0.8;
            if (dot(push, push) > dot(was.xy, was.xy)) was.xy = push;
            was.z = max(was.z, flat_);
          }
          vec4 s = uShades[i];
          if (s.w > 0.001) light *= 1.0 - s.w * smoothstep(1.55, 0.15, length(p - s.xy) / s.z);
        }
        outColor = vec4(was, 1.0 - light);
      }`, this.uniforms);
    this.count = 0;
  }

  begin() {
    this.count = 0;
    for (const v of [...this.marks, ...this.shades]) v.w = 0;
  }

  /** Something of this size, this far above the ground, pressing down with this weight. */
  add(x, z, size, above, weight = 1) {
    if (this.count === MARKS) return;
    this.marks[this.count].set(x, z, size, weight);
    const high = above + size * 0.55;
    const soft = size * 1.05 + above * 0.35;
    this.shades[this.count].set(x - (SUN.x / SUN.y) * high * 0.55, z - (SUN.z / SUN.y) * high * 0.55, soft, (0.72 * size) / (size + above * 0.8) * min(1, weight * 4 + 0.4));
    this.count++;
  }

  render(renderer, step) {
    this.uniforms.uWas.value = this.now.texture;
    this.uniforms.uKeep.value = Math.exp(-step * 0.75);
    this.pass.render(renderer, this.next);
    [this.now, this.next] = [this.next, this.now];
    common.uTrodden.value = this.now.texture;
  }
}
