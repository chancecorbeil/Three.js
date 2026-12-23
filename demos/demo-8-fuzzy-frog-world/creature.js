// What the frog and the cat are both made of: skin that bends with the bones, hair that grows out of it, and eyes.

import {
  BufferAttribute, BufferGeometry, Float32BufferAttribute, GLSL3, Mesh, RawShaderMaterial, SphereGeometry, Vector3, Vector4,
} from 'three';
import { randomizer } from '../../shared/random.js';
import { strands } from './fur.js';
import { common, lock, world } from './world-glsl.js';

/** Reads a skin written by sculpt/build.js. */
export async function loadSkin(url) {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`Could not load ${url}`);
  const file = await reply.arrayBuffer();
  let at = 0;
  const take = (Type, count) => {
    const part = new Type(file, at, count);
    at += Math.ceil(part.byteLength / 4) * 4;
    return part;
  };
  const [count, corners] = take(Uint32Array, 2);
  const box = take(Float32Array, 6);
  const [packed, normal, bone, weight, index] = [take(Uint16Array, count * 4), take(Int8Array, count * 4), take(Uint8Array, count * 4), take(Uint8Array, count * 4), take(Uint16Array, corners)];
  const position = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) position[i] = i % 4 === 3 ? packed[i] / 65535 : box[i % 4] + (packed[i] / 65535) * (box[(i % 4) + 3] - box[i % 4]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 4)); // and paint
  geometry.setAttribute('normal', new BufferAttribute(normal, 4, true)); // and shade
  geometry.setAttribute('bone', new BufferAttribute(bone, 4));
  geometry.setAttribute('weight', new BufferAttribute(weight, 4, true));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

export const bonesGlsl = (count) => /* glsl */ `
uniform mat4 uBones[${count}];
uniform vec4 uFloor; // the ground under the animal, as a plane
uniform float uSunny; // 0 in the shade
in vec4 bone, weight;
mat4 skin() {
  return uBones[int(bone.x + 0.5)] * weight.x + uBones[int(bone.y + 0.5)] * weight.y + uBones[int(bone.z + 0.5)] * weight.z + uBones[int(bone.w + 0.5)] * weight.w;
}`;

export const surface = (uniforms, vertexShader, fragmentShader, options) =>
  new RawShaderMaterial({ glslVersion: GLSL3, uniforms, vertexShader: world + vertexShader, fragmentShader: world + fragmentShader, ...options });

export const drawn = (geometry, material) => {
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
};

/** What an animal's shaders need to know. */
export const creatureUniforms = (rig) => ({
  ...common,
  uBones: { value: rig.matrices },
  uFloor: { value: new Vector4(0, 1, 0, 0) },
  uSunny: { value: 1 },
  uSwing: { value: new Vector3() }, // which way loose hair is thrown
  uGrown: { value: 1 }, // length of the hair, from none to full
  uFluffed: { value: 0 }, // 1 when it stands on end
  uWide: { value: 1 }, // width of each hair
});

/**
 * Grows hair on a skin. groom(place, out) returns how the hair is there, or null for none:
 * { long, comb, dense, wide, stiff, tint, curl, count }.
 */
export function growCoat(geometry, count, groom, extra = [], steps = 6) {
  const random = randomizer(31);
  const { position, normal, bone, weight } = geometry.attributes;
  const index = geometry.index.array;
  const [a, b, c, u, v] = Array.from({ length: 5 }, () => new Vector3());
  const spot = (i, out) => out.set(position.array[i * 4], position.array[i * 4 + 1], position.array[i * 4 + 2]);
  const sums = [];
  let sum = 0;
  for (let t = 0; t < index.length; t += 3) {
    spot(index[t], a);
    spot(index[t + 1], b);
    spot(index[t + 2], c);
    const area = u.subVectors(b, a).cross(v.subVectors(c, a)).length();
    const n = [0, 1, 2].map((k) => normal.array[index[t] * 4 + k] / 127);
    const hair = position.array[index[t] * 4 + 3] > 0.3 ? null : groom([(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3], n);
    sum += hair ? area * (hair.dense ?? 1) : 0;
    sums.push(sum);
  }
  const data = { root: [], up: [], comb: [], look: [], bone: [], weight: [] };
  const add = (p, n, hair, bones, weights, shade) => {
    // Flat against the skin
    const dot = hair.comb[0] * n[0] + hair.comb[1] * n[1] + hair.comb[2] * n[2];
    const comb = new Vector3(hair.comb[0] - n[0] * dot, hair.comb[1] - n[1] * dot, hair.comb[2] - n[2] * dot).normalize();
    data.root.push(...p, hair.long);
    data.up.push(...n, random());
    data.comb.push(comb.x, comb.y, comb.z, hair.stiff ?? 0);
    data.look.push(hair.wide ?? 0.006, hair.tint ?? 0, shade, hair.curl ?? 0);
    data.bone.push(...bones);
    data.weight.push(...weights);
  };
  for (let i = 0; i < count; i++) {
    const wanted = ((i + random()) / count) * sum;
    let [low, high] = [0, sums.length - 1];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sums[middle] < wanted) low = middle + 1;
      else high = middle;
    }
    const corners = [index[low * 3], index[low * 3 + 1], index[low * 3 + 2]];
    let [r, s] = [random(), random()];
    if (r + s > 1) [r, s] = [1 - r, 1 - s];
    const share = [1 - r - s, r, s];
    const blend = (array, size, k) => share.reduce((total, w, q) => total + w * array[corners[q] * size + k], 0);
    const p = [0, 1, 2].map((k) => blend(position.array, 4, k));
    const n = [0, 1, 2].map((k) => blend(normal.array, 4, k) / 127);
    const l = Math.hypot(...n);
    const hair = groom(p, n.map((q) => q / l));
    if (!hair) continue;
    const near = corners[share.indexOf(Math.max(...share))];
    hair.long *= 0.72 + 0.5 * random();
    add(p, n.map((q) => q / l), hair, [0, 1, 2, 3].map((k) => bone.array[near * 4 + k]), [0, 1, 2, 3].map((k) => weight.array[near * 4 + k] / 255), blend(normal.array, 4, 3) / 127);
  }
  for (const { at, out, bone: k, ...hair } of extra) add(at, out, hair, [k, 0, 0, 0], [1, 0, 0, 0], 1);
  // Shuffled, so that drawing only the first part of them thins the coat evenly
  const total = data.root.length / 4;
  const order = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return strands(steps, Object.fromEntries(Object.entries(data).map(([name, list]) => [name, [4, order.flatMap((i) => list.slice(i * 4, i * 4 + 4))]])), total);
}

/** colors: GLSL that sets `deep` and `pale` from tint, seed and the resting place q. */
export const coatMaterial = (uniforms, bones, colors) => surface(uniforms, `${bonesGlsl(bones)}
  uniform vec3 uSwing;
  uniform float uGrown, uFluffed, uWide;
  in vec2 position;
  in vec4 root, up, comb, look; // place, length; way out, seed; way it lies, stiffness; width, tint, shade, curl
  out vec3 vColor, vPlace;
  out vec2 vAt;
  flat out float vSeed, vStiff;
  void main() {
    float t = position.y, seed = up.w;
    mat4 m = skin();
    float size = length(m[0].xyz) * 0.5 + length(m[1].xyz) * 0.5;
    vec3 a = (m * vec4(root.xyz, 1.0)).xyz;
    vec3 n = normalize(mat3(m) * up.xyz);
    float soft = 1.0 - comb.w;
    // Neighbours lie together in locks, and every lock goes its own way a little.
    vec3 q = root.xyz * 13.0;
    vec3 stray = vec3(noise(q), noise(q + 17.3), noise(q + 41.9)) - 0.5;
    vec3 fine = vec3(hash(seed * 311.0), hash(seed * 173.0), hash(seed * 97.0)) - 0.5;
    vec3 lie = normalize(mat3(m) * comb.xyz + (stray * 1.5 + fine * 0.55) * soft);
    float long_ = root.w * size * uGrown * (1.0 + uFluffed * 0.25) * mix(1.0, 0.75 + noise(q * 0.8 + 5.0) * 0.5, soft);
    float rise = mix(0.42 + 0.3 * hash(seed * 57.0), 1.0, uFluffed * 0.8 * soft) + comb.w * 0.5;
    vec3 start = normalize(n * rise + lie * 0.85);
    vec3 loose = uSwing + vec3(breeze(a.xz + a.y * 0.4), 0.0).xzy * 0.55;
    float weight = clamp(root.w * 3.4, 0.0, 1.0) * soft;
    vec3 end = normalize(lie * 0.9 + n * (0.10 + uFluffed * 0.9 * soft) + vec3(0.0, -1.15, 0.0) * weight * (1.0 - uFluffed * 0.8) + loose * (0.25 + weight));
    // Hair lies on the skin, not in it.
    end = normalize(end - n * min(dot(end, n) - 0.06, 0.0));
    vec3 dir = normalize(mix(start, end, t));
    vec3 p = a + (start * (t - t * t * 0.5) + end * t * t * 0.5) * long_;
    vec3 aside = normalize(cross(dir, n) + 1e-4);
    p += (aside * sin(t * (5.0 + seed * 3.0) + stray.x * 9.0) + n * cos(t * 6.0 + stray.y * 9.0) * 0.4) * look.w * long_ * t;
    // It spreads over the ground instead of going through it.
    float sunk = dot(p, uFloor.xyz) - uFloor.w - 0.015 - seed * 0.05 * size;
    if (sunk < 0.0) {
      p -= uFloor.xyz * sunk;
      p += normalize(vec3(n.x, 0.0, n.z) + 1e-4) * -sunk * 0.45 * smoothstep(0.0, 0.3, -sunk);
      dir = normalize(dir - uFloor.xyz * dot(dir, uFloor.xyz) * 0.9 + 1e-4);
    }
    vec3 v = cameraPosition - p;
    float d = length(v);
    v /= d;
    vec3 side = cross(dir, v);
    side /= max(length(side), 0.2);
    float wide = max(look.x * uWide * size * (1.0 - 0.94 * pow(t, 1.5)) * smoothstep(0.0, 0.15, uGrown), uPixel * d * mix(0.8, 0.55, comb.w));
    p += side * position.x * wide;
    vec3 deep, pale;
    float tint = look.y, lift = 0.0; // lift: how much light gets in to the roots
    vec3 at = root.xyz;
    ${colors}
    vec3 color = mix(deep, pale, smoothstep(0.0, 0.8, t));
    // Short hair is lit all the way down.
    float short_ = smoothstep(0.10, 0.03, root.w);
    color = mix(color, pale, short_ * 0.75);
    float shade = mix(look.z, 1.0, max(lift, 0.45 + 0.4 * t));
    vec3 facing = normalize(n + side * position.x * 0.3 + (stray + fine * 0.5) * 0.55 * soft);
    vColor = furLight(dir, facing, v, color, mix(t, 1.0, max(max(comb.w, short_ * 0.72), lift)), shade, uSunny);
    vPlace = p;
    vAt = vec2(position.x, t);
    vSeed = seed;
    vStiff = comb.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    if (uGrown < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`, `${lock}
  in vec3 vColor, vPlace;
  in vec2 vAt;
  flat in float vSeed, vStiff;
  out vec4 outColor;
  void main() {
    vec2 h = vStiff > 0.6 ? vec2(1.0 - vAt.y * 0.6, 1.0) : hairs(vAt.x, vAt.y, vSeed, 5.0, 1.0);
    if (h.x < 0.08) discard;
    outColor = vec4(milky(vColor * h.y, vPlace), h.x);
  }`, { side: 2, alphaToCoverage: true });

/** Draws only a share of a coat's hairs, wider to make up for it. The coat's geometry must be its own. */
export function thinCoat(coat, share) {
  coat.userData.full ??= coat.geometry.instanceCount;
  coat.geometry.instanceCount = Math.ceil(coat.userData.full * share);
  coat.material.uniforms.uWide.value = share ** -0.6;
}

/** Two eyeballs. aim: which way the left one looks when it looks straight ahead. */
export function eyeballs({ at, radius }, aim) {
  const ball = new SphereGeometry(1, 40, 28);
  const [position, side, index] = [[], [], []];
  for (const s of [1, -1]) {
    const from = position.length / 3;
    position.push(...ball.attributes.position.array);
    for (let i = 0; i < ball.attributes.position.count; i++) side.push(s);
    index.push(...Array.from(ball.index.array, (i) => i + from));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('side', new Float32BufferAttribute(side, 1));
  geometry.setIndex(index);
  const list = (v) => v.map((c) => c.toFixed(5)).join(', ');
  const vertex = (bones, head) => /* glsl */ `
    uniform mat4 uBones[${bones}];
    uniform float uSink; // eyes pulled down into the head
    in vec3 position;
    in float side;
    out vec3 vPlace, vNormal;
    out vec3 vBall; // to the side, up and forward, as the eye sees it
    out float vSide;
    void main() {
      vec3 at = vec3(${list(at)});
      vec3 z = normalize(vec3(${list(aim)}));
      vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), z));
      vec3 y = cross(z, x);
      vBall = vec3(dot(position, x), dot(position, y), dot(position, z));
      vec3 p = at + position * ${radius.toFixed(5)};
      p.y -= uSink * ${(radius * 1.1).toFixed(5)};
      p.x *= side;
      mat4 m = uBones[${head}];
      vPlace = (m * vec4(p, 1.0)).xyz;
      vNormal = mat3(m) * vec3(position.x * side, position.yz);
      vBall.x *= side; // so that both eyes look the same way
      vSide = side;
      gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
    }`;
  return { geometry, vertex };
}
