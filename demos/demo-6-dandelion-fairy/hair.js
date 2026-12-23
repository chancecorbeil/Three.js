// Combs a few hundred locks over the head. Each one starts at the scalp, follows
// the skull down, slips behind the ear and flicks out at the end.

import { randomizer } from '../../shared/random.js';
import { INDEX } from './rig.js';
import { headToWorld, HEAD } from './skeleton.js';
import { head } from './sculpt/shape.js';

const { hypot, max, min, sign, abs, sin, cos } = Math;
const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const unit = (v) => {
  const l = hypot(...v) || 1;
  return v.map((c) => c / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const skull = (p) => head(...headToWorld(p), false) / HEAD.size;
const outward = (p, e = 0.012) => unit([0, 1, 2].map((c) => {
  const [a, b] = [[...p], [...p]];
  a[c] += e;
  b[c] -= e;
  return skull(a) - skull(b);
}));
/** The lowest the hair starts, front to back. */
export const hairline = (z) => 0.24 + 0.55 * smooth(-0.16, 0.24, z);
const PART = 0.09;
const STEPS = 11;

export function combHair() {
  const random = randomizer(9);
  const position = [], normal = [], along = [], look = [], bone = [], weight = [], index = [];
  const LOCKS = 620;
  for (let i = 0; i < LOCKS * 2.2; i++) {
    const h = 1 - (i + 0.5) / (LOCKS * 1.42);
    if (h < -0.75) break;
    const a = i * 2.399963;
    const s = Math.sqrt(1 - h * h);
    let p = [cos(a) * s * 0.4, 0.62 + h * 0.4, -0.07 + sin(a) * s * 0.45];
    for (let k = 0; k < 4; k++) {
      const n = outward(p);
      const d = skull(p);
      p = p.map((c, e) => c - n[e] * d);
    }
    if (p[1] < hairline(p[2]) + (random() - 0.5) * 0.03 || (abs(p[0]) > 0.36 && p[2] > -0.14 && p[1] < 0.6)) continue;
    const front = smooth(0.0, 0.25, p[2]) * smooth(0.6, 0.8, p[1]);
    const layer = random();
    const seed = random();
    const long = (0.62 + 0.42 * random()) * (1 - front * 0.68) * (0.9 + 0.35 * smooth(0.1, -0.3, p[2]));
    const way = p[0] > PART ? 1 : -1;
    let dir = unit([(p[0] - PART) * 1.6 + way * front * 0.9, -0.25 + front * 0.2, (p[2] + 0.12) * 1.1 - front * 0.35]);
    const step = long / STEPS;
    const curl = (random() - 0.5) * 2;
    const line = [];
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS;
      let n = outward(p);
      const lift = 0.012 + (0.02 + 0.075 * layer) * smooth(0, 0.35, t) + 0.10 * smooth(0.62, 1, t) * layer;
      const d = skull(p);
      if (d < lift || t < 0.55) {
        const push = lift - d;
        p = p.map((c, e) => c + n[e] * push * (d < lift ? 1 : 0.35));
      }
      line.push({ p: [...p], n, d: [...dir] });
      // Down, away from the face and behind the ears
      const pull = [0, -0.55, 0];
      if (p[2] > 0.0 && p[1] < 0.86) {
        const clear = 0.30 - abs(p[0]);
        pull[0] += sign(p[0] || way) * max(0, clear) * 5;
        pull[2] -= 0.55;
      }
      if (abs(p[0]) > 0.24 && p[2] > -0.24 && p[1] < 0.72) {
        pull[2] -= 1.5;
        pull[0] -= sign(p[0]) * 0.5;
      }
      if (t > 0.6) {
        // Flick
        pull[0] += sign(p[0]) * 0.3 + curl * 0.35;
        pull[1] += 0.42 + 0.35 * layer;
        pull[2] -= 0.35;
      }
      const wave = sin(t * 7 + seed * 6.28) * 0.35 * smooth(0.2, 0.6, t);
      const side = cross(n, dir);
      dir = unit(dir.map((c, e) => c * 1.5 + pull[e] * 0.62 + side[e] * wave * 0.5));
      if (d < lift + 0.05) {
        const into = min(0, dot(dir, n) + 0.05);
        dir = unit(dir.map((c, e) => c - n[e] * into));
      }
      p = p.map((c, e) => c + dir[e] * step);
    }
    const wide = 0.030 + 0.024 * random();
    const from = position.length / 3;
    line.forEach(({ p: at, n, d }, k) => {
      const t = k / STEPS;
      const w = wide * (0.55 + 0.6 * smooth(0, 0.3, t)) * (1 - t ** 2.4) + 0.0015;
      const side = unit(cross(n, d));
      const up = unit(cross(d, side));
      for (let c = -2; c <= 2; c++) {
        const u = c / 2;
        const q = at.map((v, e) => v + side[e] * u * w - up[e] * u * u * w * 0.45);
        position.push(...headToWorld(q));
        normal.push(...unit(up.map((v, e) => v + side[e] * u * 0.75)));
        along.push(...d);
        look.push(t, u, seed, layer);
        bone.push(INDEX.head, INDEX.neck, 0, 0);
        weight.push(1, 0, 0, 0);
      }
    });
    for (let k = 0; k < STEPS; k++) for (let c = 0; c < 4; c++) {
      const b = from + k * 5 + c;
      index.push(b, b + 1, b + 6, b, b + 6, b + 5);
    }
  }
  return { attributes: { position: [3, position], normal: [3, normal], along: [3, along], look: [4, look], bone: [4, bone], weight: [4, weight] }, index };
}
