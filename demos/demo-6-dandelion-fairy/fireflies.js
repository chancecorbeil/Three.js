// Fireflies: each wanders round its own patch, and blinks to its own beat.

import { DynamicDrawUsage, GLSL3, Group, InstancedInterleavedBuffer, Mesh, RawShaderMaterial } from 'three';
import { randomizer } from '../../shared/random.js';
import { haloMaterial, live, poolMaterial, square } from './dandelions.js';
import { common, night } from './night-glsl.js';
import { pulseAt } from './patterns.js';

export const MOST = 260;
const { sin, cos, max, min } = Math;
const smoothly = (t) => {
  t = min(1, max(0, t));
  return t * t * (3 - 2 * t);
};

/** Body, and wing cases held open. The wings beat too fast to see. The last number says which part. */
function insect() {
  const place = [];
  const normal = [];
  const part = [];
  const index = [];
  const egg = (at, size, kind) => {
    const from = part.length;
    const [rows, around] = [7, 9];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
      const e = (j / rows) * Math.PI;
      const a = (i / around) * Math.PI * 2;
      const n = [sin(e) * cos(a), sin(e) * sin(a), cos(e)];
      place.push(...n.map((v, c) => at[c] + v * size[c]));
      const m = n.map((v, c) => v / size[c]);
      const l = Math.hypot(...m);
      normal.push(...m.map((v) => v / l));
      part.push(kind);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
      const a = from + j * (around + 1) + i;
      index.push(a, a + 1, a + around + 1, a + 1, a + around + 2, a + around + 1);
    }
  };
  egg([0, 0, 0.62], [0.17, 0.13, 0.2], 1); // head shield
  egg([0, 0, 0.26], [0.2, 0.17, 0.26], 0); // chest
  egg([0, -0.03, -0.32], [0.2, 0.17, 0.5], 2); // the lantern
  for (const s of [-1, 1]) {
    egg([s * 0.33, 0.24, 0.02], [0.24, 0.05, 0.42], 3);
  }
  return { attributes: { position: [3, place], normal: [3, normal], part: [1, part] }, index };
}

export class Fireflies {
  constructor() {
    const random = randomizer(77);
    this.shown = 120;
    this.flies = Array.from({ length: MOST }, (_, i) => {
      const r = 0.9 + 9.5 * random() ** 0.8;
      const a = i * 2.399963 + random();
      return {
        home: [r * cos(a), 0.45 + 1.75 * random() ** 1.6, r * sin(a)],
        pace: 0.25 + random() * 0.35, phase: Array.from({ length: 6 }, () => random() * 6.283), roam: 0.35 + random() * 0.65,
        beat: 2.6 + random() * 3.2, start: random() * 9, twice: random() < 0.35, green: random(), startled: 0,
      };
    });
    this.data = new Float32Array(MOST * 12);
    this.buffer = new InstancedInterleavedBuffer(this.data, 12).setUsage(DynamicDrawUsage);
    this.t = 0;
    const names = ['one', 'two', 'three'];
    const shader = (vertex, fragment) => new RawShaderMaterial({ glslVersion: GLSL3, side: 2, uniforms: common, vertexShader: night + vertex, fragmentShader: night + fragment });
    const body = shader(/* glsl */ `
      in vec3 position, normal;
      in float part;
      in vec4 one, two, three;
      out vec3 vPlace, vNormal, vLocal;
      out vec2 vPart;
      out vec3 vColor;
      void main() {
        vColor = three.rgb;
        vec3 fore = normalize(two.xyz);
        vec3 side = normalize(cross(vec3(0, 1, 0), fore));
        mat3 turn = mat3(side, cross(fore, side), fore);
        vec3 q = position;
        // It hangs tail down as it flies.
        q.yz = mat2(0.86, -0.5, 0.5, 0.86) * q.yz;
        vec3 p = one.xyz + turn * q * 0.030 * three.w + vec3(0.0, 0.004, 0.0);
        vNormal = turn * normal;
        vPlace = p;
        vLocal = position;
        vPart = vec2(part, one.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`, /* glsl */ `
      in vec3 vPlace, vNormal, vLocal;
      in vec2 vPart;
      in vec3 vColor;
      out vec4 outColor;
      void main() {
        vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
        if (dot(n, v) < 0.0) n = -n;
        float part = vPart.x;
        vec3 c = part > 2.5 ? vec3(0.09, 0.055, 0.03) : part > 1.5 ? vec3(0.30, 0.32, 0.12) : part > 0.5 ? vec3(0.42, 0.13, 0.04) : vec3(0.05, 0.035, 0.03);
        c = lit(vPlace, n, v, c, 0.4, 40.0, 0.6, 0.9);
        if (part > 1.5 && part < 2.5) {
          float bands = 0.65 + 0.35 * smoothstep(0.1, 0.35, abs(fract(vLocal.z * 5.5) - 0.5));
          c += (vColor + 0.08) * vPart.y * 2.6 * bands * smoothstep(0.12, -0.25, vLocal.z);
        }
        outColor = vec4(misty(c, vPlace), 1.0);
      }`);
    const drawn = (geometry, material) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      return mesh;
    };
    this.solid = drawn(live(insect(), this.buffer, names), body);
    this.halos = drawn(live(square, this.buffer, names), haloMaterial('0.17', '0.013'));
    this.pools = drawn(live(square, this.buffer, names), poolMaterial());
    this.group = new Group();
    this.nearest = [];
  }

  update(step, around, breath) {
    this.t += step;
    const { data } = this;
    const close = [];
    const tints = common.uTints.value;
    const together = Math.max(common.uSurge.value, smoothly(sin(this.t * 0.21) * 2)) * 0.85;
    this.flies.forEach((fly, i) => {
      const o = i * 12;
      const { home, phase, roam, pace } = fly;
      const at = (t) => [
        home[0] + roam * (sin(t * pace + phase[0]) + 0.5 * sin(t * pace * 2.3 + phase[1])),
        max(0.25, home[1] + roam * 0.45 * (sin(t * pace * 1.3 + phase[2]) + 0.35 * sin(t * 1.9 + phase[3]))),
        home[2] + roam * (cos(t * pace * 0.9 + phase[4]) + 0.5 * sin(t * pace * 1.9 + phase[5])),
      ];
      const p = at(this.t);
      const q = at(this.t + 0.12);
      // Give the fairy room.
      const [dx, dy, dz] = [p[0] - around.x, p[1] - around.y, p[2] - around.z];
      const d = Math.hypot(dx, dy, dz) + 1e-4;
      const shy = max(0, 0.62 - d) / d;
      p[0] += dx * shy;
      p[1] += dy * shy * 0.5;
      p[2] += dz * shy;
      const beat = ((this.t + fly.start) % fly.beat) / 1.25;
      const blink = (s) => (s < 0 || s > 1 ? 0 : min(1, s * 6) * (1 - s) ** 1.3 * 1.35);
      const alone = blink(beat) + (fly.twice ? blink(beat - 0.75) * 0.8 : 0);
      // Most of the time each keeps its own beat; then waves of light run through them all.
      const glow = i < this.shown ? 0.09 + alone * (1 - together) + pulseAt(p[0], p[2], this.t) * 1.25 * together : 0;
      // Some stay the gold and green they are; the rest take on the colours of the moment.
      const own = fly.green;
      const dye = smoothly((own - 0.22) * 5);
      const [one, two] = [tints[i % 5], tints[(i + 1) % 5]];
      const slow = 0.5 + 0.5 * sin(this.t * 0.4 + phase[0]);
      const color = ['x', 'y', 'z'].map((c, k) => [0.62 + 0.38 * own, 0.92 - 0.2 * own, 0.10][k] * (1 - dye) + (one[c] * (1 - slow) + two[c] * slow + 0.05) * 1.1 * dye);
      data.set([p[0], p[1], p[2], glow, q[0] - p[0] + 1e-4, (q[1] - p[1]) * 0.5, q[2] - p[2], 1, ...color, i < this.shown ? 0.8 + 0.4 * own : 0], o);
      if (d < 2.6 && i < this.shown) close.push([d / (glow + 0.1), o]);
    });
    this.buffer.needsUpdate = true;
    this.nearest = close.sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, o]) => o);
  }
}
