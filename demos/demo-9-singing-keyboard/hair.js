// Long straight hair with a middle parting. Every strand's resting line is
// worked out once and kept in a texture; the swing is added as it is drawn.
// Hair lags behind the head, so each point follows where the head was a
// moment ago, and the tips are the furthest behind.

import { BufferAttribute, Color, DataTexture, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, RGBAFormat, ShaderMaterial, Vector3 } from 'three';
import { randomizer } from '../../shared/random.js';
import { HEAD } from './synth.js';

const POINTS = 26;
const PAST = 32; // remembered head positions
const SPAN = 0.9; // seconds they cover

/** Walks from the parting, over the shoulder of the cabinet, and straight down. */
function strandLine(random, side) {
  const front = random() ** 0.8;
  const lift = 0.1 + random() ** 1.3 * 1.0;
  const w = HEAD.width / 2 + lift;
  const h = HEAD.height + lift;
  const r = HEAD.round + lift;
  const z = 0.35 - (1 - front) * (HEAD.depth + 0.5) + lift * 0.5;
  const flat = w - r;
  const arc = (Math.PI / 2) * r;
  const reach = random();
  const end = -2.3 + random() ** 1.5 * 2.6 + (reach < 0.12 ? 2.5 * random() : 0);
  const drop = h - r - end;
  const total = flat + arc + drop;
  const lock = Math.floor(random() * 46); // hair hangs in locks
  const lockAt = randomizer(lock * 31 + (side > 0 ? 7 : 1900));
  const [lockX, lockZ, lockTurn] = [lockAt() - 0.5, lockAt() - 0.5, lockAt() * 6.28];
  const [waveAt, wave] = [random() * 6.28, 0.03 + random() * 0.05];
  const inward = front ** 3 * (0.4 + 1.15 * lockAt()); // the front pieces fall across the face
  const out = [];
  for (let i = 0; i < POINTS; i++) {
    const s = i / (POINTS - 1);
    let d = s * total;
    let x, y;
    if (d < flat) [x, y] = [d, h - 0.1 * (1 - d / flat) ** 2];
    else if (d < flat + arc) {
      const a = (d - flat) / r;
      [x, y] = [flat + Math.sin(a) * r, h - r + Math.cos(a) * r];
    } else [x, y] = [w, h - r - (d - flat - arc)];
    const fall = Math.max(0, (d - flat - arc * 0.45) / (total - flat - arc * 0.45));
    const swell = Math.sin(Math.min(1, fall * 1.1) * Math.PI) * 0.6;
    x += swell - inward * Math.min(1, fall * 2.2) * (1 - 0.35 * fall) + lockX * 0.75 * fall + Math.cos(lockTurn + fall * 3) * 0.12 * fall;
    let depth = z + (front > 0.55 ? 0.35 * Math.min(1, fall * 3) : 0) + lockZ * 0.7 * fall + Math.sin(waveAt + s * 9) * wave;
    // Locks come together towards the tips.
    const pinch = 0.45 * fall ** 2;
    x += (w + lockX * 1.5 - inward * 0.65 - x) * pinch * 0.5;
    // Rest on the case instead of passing through it.
    if (y < 0.42) {
      const under = 0.42 - y;
      depth += under * 0.9;
      y = 0.42 - under * 0.4;
      x += under * 0.12;
    }
    out.push(side * (x + 0.02), y, depth, s);
  }
  return out;
}

export function makeHair(count) {
  const random = randomizer(2112);
  const lines = new Float32Array(count * POINTS * 4);
  const traits = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    lines.set(strandLine(random, i % 2 ? 1 : -1), i * POINTS * 4);
    traits.set([i, random(), random(), random()], i * 4);
  }
  const perRow = 128;
  const rows = Math.ceil(count / perRow);
  const data = new Float32Array(perRow * POINTS * rows * 4);
  data.set(lines);
  const map = new DataTexture(data, perRow * POINTS, rows, RGBAFormat, FloatType);
  map.minFilter = map.magFilter = NearestFilter;
  map.needsUpdate = true;

  const geometry = new InstancedBufferGeometry();
  const corners = [];
  const index = [];
  for (let i = 0; i < POINTS; i++) corners.push(i, -1, 0, i, 1, 0);
  for (let i = 0; i < POINTS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  geometry.setAttribute('trait', new InstancedBufferAttribute(traits, 4));
  geometry.setIndex(index);
  geometry.instanceCount = count;

  const uniforms = {
    lines: { value: map }, past: { value: Array.from({ length: PAST }, () => new Vector3()) }, time: { value: 0 }, wind: { value: 0 }, width: { value: 0.026 },
    hue: { value: new Color('#ffb35c') }, loud: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    side: 2,
    vertexShader: /* glsl */ `
      uniform sampler2D lines; uniform vec3 past[${PAST}]; uniform float time, wind, width;
      attribute vec4 trait;
      varying vec3 along, seen, spot; varying float s, tone, across;
      vec4 rest(float i) {
        int n = int(trait.x + 0.5);
        return texelFetch(lines, ivec2((n % ${perRow}) * ${POINTS} + int(i), n / ${perRow}), 0);
      }
      vec3 swung(float i) {
        vec4 p = rest(i);
        float free = smoothstep(0.3, 1.0, p.w);
        float when = free * (0.75 + 0.25 * trait.y) * ${(PAST - 2).toFixed(1)};
        int k = int(when);
        vec3 head = mix(past[k], past[k + 1], fract(when));
        vec3 lag = head - past[0];
        vec3 q = p.xyz + lag * free * vec3(1.0, 0.25, 1.0) * (0.8 + 0.4 * trait.z);
        float blow = sin(time * 1.3 + trait.y * 2.0 + p.x * 0.3) + 0.5 * sin(time * 2.9 + trait.z * 5.0 + p.w * 4.0);
        q.x += free * free * (0.09 * blow + wind * 0.4 * blow + sign(p.x) * wind * 0.8);
        q.z += free * free * 0.1 * sin(time * 1.7 + trait.w * 6.0);
        // The face stops hair swinging inwards behind it.
        q.z = max(q.z, p.z - 0.15);
        return q;
      }
      void main() {
        float i = position.x;
        vec3 p = swung(i);
        along = normalize(mat3(modelMatrix) * (swung(min(i + 1.0, ${(POINTS - 1).toFixed(1)})) - swung(max(i - 1.0, 0.0))));
        vec4 world = modelMatrix * vec4(p, 1.0);
        seen = normalize(world.xyz - cameraPosition);
        s = i / ${(POINTS - 1).toFixed(1)};
        tone = trait.y;
        across = position.y;
        spot = world.xyz;
        world.xyz += normalize(cross(along, seen)) * position.y * width * (1.0 - 0.75 * s * s) * (0.7 + 0.6 * trait.w);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 hue; uniform float loud;
      varying vec3 along, seen, spot; varying float s, tone, across;
      // Light on a thread: a bright band, and a second one tinted by the hair.
      vec3 lit(vec3 from, vec3 light, vec3 base) {
        vec3 T = normalize(along);
        float tl = dot(T, from), tv = dot(T, -seen);
        float sl = sqrt(max(0.0, 1.0 - tl * tl)), sv = sqrt(max(0.0, 1.0 - tv * tv));
        float shift = (tone - 0.5) * 0.14;
        float near = max(0.0, sl * sv - (tl + shift) * (tv + shift));
        return light * (base * sl * 0.55 + 0.16 * pow(near, 90.0) * 0.6 + base * 1.8 * pow(max(0.0, sl * sv - (tl - 0.12 + shift) * (tv - 0.12)), 22.0));
      }
      void main() {
        vec3 base = mix(vec3(0.014, 0.007, 0.005), vec3(0.06, 0.028, 0.016), tone * tone);
        vec3 color = base * 0.25;
        color += lit(normalize(vec3(-0.35, 0.8, 0.75)), vec3(1.7, 1.45, 1.2), base);
        color += lit(normalize(vec3(0.9, 0.3, 0.3)), vec3(1.1, 0.45, 0.18), base);
        color += lit(normalize(vec3(0.0, 0.5, -1.0)), hue * (1.2 + 3.0 * loud), base) ;
        color *= 0.55 + 0.45 * sqrt(max(0.0, 1.0 - across * across));
        color *= mix(1.0, 0.35, smoothstep(0.7, 1.0, s));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  let since = 0;
  const { value: past } = uniforms.past;
  /** `head` is how far the head is from its resting place. */
  mesh.userData.update = (step, time, head, { wind, hue, loud }) => {
    since += step;
    const every = SPAN / PAST;
    while (since > every) {
      since -= every;
      past.unshift(past.pop());
      past[0].copy(head);
    }
    past[0].copy(head);
    uniforms.time.value = time;
    uniforms.wind.value += (wind - uniforms.wind.value) * Math.min(1, step * 4);
    uniforms.hue.value.lerp(hue, Math.min(1, step * 8));
    uniforms.loud.value += (loud - uniforms.loud.value) * Math.min(1, step * 10);
  };
  return mesh;
}
