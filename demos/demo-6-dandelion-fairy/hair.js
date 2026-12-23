// Combs many fine locks over the head. Each one starts at the scalp, follows the
// skull down, slips behind the ear and falls in soft waves.

import { randomizer } from '../../shared/random.js';
import { INDEX } from './rig.js';
import { headToWorld, HEAD, SKULL } from './skeleton.js';
import { body, slope } from './sculpt/shape.js';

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
const outward = (skull, p, e = 0.012) => unit([0, 1, 2].map((c) => {
  const [a, b] = [[...p], [...p]];
  a[c] += e;
  b[c] -= e;
  return skull(a) - skull(b);
}));
/** The lowest the hair starts, front to back. */
export const hairline = (z) => 0.24 + 0.60 * smooth(-0.16, 0.30, z);
/** Front to back, from a little in front of the ears. */
const deep = (p) => p[2] - 0.13;
const PART = 0.03;
const STEPS = 20;

/** skull(p) says how far a point is from her head. */
export function combHair(skull) {
  const random = randomizer(9);
  const position = [], normal = [], along = [], look = [], bone = [], weight = [], index = [];
  const LOCKS = 1300;
  for (let i = 0; i < LOCKS * 2.2; i++) {
    const h = 1 - (i + 0.5) / (LOCKS * 1.42);
    if (h < -0.75) break;
    const a = i * 2.399963;
    const s = Math.sqrt(1 - h * h);
    let p = [cos(a) * s * 0.4, SKULL[1] + h * 0.42, SKULL[2] + sin(a) * s * 0.45];
    for (let k = 0; k < 4; k++) {
      const n = outward(skull, p);
      const d = skull(p);
      p = p.map((c, e) => c - n[e] * d);
    }
    if (p[1] < hairline(deep(p)) + (random() - 0.5) * 0.03 || (abs(p[0]) > 0.27 && p[2] > -0.08 && p[1] < 0.56)) continue;
    const front = smooth(0.0, 0.25, deep(p)) * smooth(0.6, 0.8, p[1]);
    const layer = random();
    const seed = random();
    const long = (1.25 + 0.42 * random()) * (1 - front * 0.30) * (0.92 + 0.35 * smooth(0.1, -0.3, deep(p)));
    const lilt = Math.atan2(p[0], deep(p)) * 3 + random() * 0.9; // neighbours wave together
    const way = p[0] > PART ? 1 : -1;
    let dir = unit([(p[0] - PART) * 1.6 + way * front * 1.5, -0.25 + front * 0.25, (deep(p) + 0.12) * 1.1 - front * 0.55]);
    const step = long / STEPS;
    const curl = (random() - 0.5) * 2;
    const line = [];
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS;
      let n = outward(skull, p);
      let lift = 0.012 + (0.02 + 0.065 * layer) * smooth(0, 0.35, t) + 0.05 * smooth(0.62, 1, t) * layer;
      const d = skull(p);
      // Flat behind the ears, so that they show
      const byEar = smooth(0.24, 0.30, abs(p[0])) * smooth(0.20, 0.28, p[1]) * smooth(0.70, 0.60, p[1]) * smooth(0.16, 0.08, abs(p[2]));
      lift *= 1 - 0.75 * byEar;
      if (d < lift || t < 0.55) {
        const push = lift - d;
        p = p.map((c, e) => c + n[e] * push * (d < lift ? 1 : 0.35));
      }
      line.push({ p: [...p], n, d: [...dir] });
      // Down, away from the face and behind the ears
      const pull = [0, -0.55, 0];
      if (deep(p) > 0.0 && p[1] < 0.90) {
        const clear = 0.36 - abs(p[0]);
        pull[0] += sign(p[0] || way) * max(0, clear) * 9;
        pull[2] -= 1.0;
      }
      if (abs(p[0]) > 0.24 && deep(p) > -0.24 && p[1] < 0.72) {
        pull[2] -= 1.5;
        pull[0] -= sign(p[0]) * 0.5;
      }
      if (t > 0.6) {
        // Loose ends, falling behind the shoulders
        pull[0] += curl * 0.14;
        pull[2] -= 0.30;
      }
      const wave = sin(t * 12 + lilt) * 2.6 * smooth(0.2, 0.55, t) * (1 - 0.8 * front);
      const side = cross(n, dir);
      dir = unit(dir.map((c, e) => c * 1.5 + pull[e] * 0.62 + side[e] * wave * 0.5));
      if (d < lift + 0.05) {
        const into = min(0, dot(dir, n) + 0.05);
        dir = unit(dir.map((c, e) => c - n[e] * into));
      }
      p = p.map((c, e) => c + dir[e] * step);
      // Lie over the shoulders, not through them.
      const at = headToWorld(p);
      const sunk = at[1] < 0.80 ? 0.010 + 0.006 * layer - body(...at) : 0;
      if (sunk > 0) {
        const out = slope(body, ...at, 0.002);
        if (p[2] > -0.05) out[2] = abs(out[2]) + 0.25;
        p = p.map((c, e) => c + (out[e] * sunk) / HEAD.size);
      }
    }
    const wide = 0.016 + 0.015 * random();
    // Iron out the kinks where it was pushed off the skin.
    for (let pass = 0; pass < 4; pass++) for (let k = 1; k < STEPS; k++) {
      line[k].p = line[k].p.map((v, c) => v * 0.5 + (line[k - 1].p[c] + line[k + 1].p[c]) * 0.25);
      line[k].n = unit(line[k].n.map((v, c) => v * 2 + line[k - 1].n[c] + line[k + 1].n[c]));
    }
    line.forEach((q, k) => (q.d = unit(line[min(STEPS, k + 1)].p.map((v, c) => v - line[max(0, k - 1)].p[c]))));
    const from = position.length / 3;
    line.forEach(({ p: at, n, d }, k) => {
      const t = k / STEPS;
      const w = wide * (0.55 + 0.6 * smooth(0, 0.3, t)) * (1 - t ** 3.2) + 0.001;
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
