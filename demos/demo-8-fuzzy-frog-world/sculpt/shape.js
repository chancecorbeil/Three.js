// The frog and the cat as distance functions: negative inside, positive outside.

import { CAT, CAT_EYE, CAT_HEAD, FROG, FROG_EYE, GAPE, TAIL, TAIL_TIP } from '../skeleton.js';

const { hypot, max, min, abs, sin, cos } = Math;
const clamp = (x, a, b) => min(b, max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const join = (a, b, k) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};
const carve = (a, b, k) => -join(-a, b, k); // takes b out of a
const ball = (x, y, z, [a, b, c], r) => hypot(x - a, y - b, z - c) - r;
const egg = (x, y, z, [a, b, c], [p, q, r]) => {
  const [u, v, w] = [(x - a) / p, (y - b) / q, (z - c) / r];
  const k = hypot(u, v, w);
  return k < 1e-5 ? -min(p, q, r) : (k * (k - 1)) / hypot(u / p, v / q, w / r);
};
/** A capsule that tapers from radius r to radius s. */
const limb = (x, y, z, a, b, r, s) => {
  const [p, q, w] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [u, v, t] = [x - a[0], y - a[1], z - a[2]];
  const h = clamp((u * p + v * q + t * w) / (p * p + q * q + w * w), 0, 1);
  return hypot(u - p * h, v - q * h, t - w * h) - mix(r, s, h);
};
const bonesOf = (list) => Object.fromEntries(list.map(([name, , at]) => [name, at]));

// ---- Frog ----

const F = bonesOf(FROG);
const HINGE = F.jaw;

function frogHead(x, y, z) {
  let d = egg(x, y, z, [0, 0.32, 0.16], [0.285, 0.15, 0.345]);
  d = join(d, egg(x, y, z, [0, 0.29, 0.18], [0.3, 0.075, 0.32]), 0.09); // wide lips
  return d;
}

const fan = (from, turns, length, y, r, pad) => turns.map(([turn, long]) => {
  const to = [from[0] + sin(turn) * length * long, y, from[2] + cos(turn) * length * long];
  return [from, to, r, pad];
});
const HAND = fan(F.handL, [[-0.55, 0.85], [0.1, 1.05], [0.65, 1.05], [1.25, 0.85]], 0.13, 0.018, 0.015, 0.027);
const FOOT = fan(F.toesL, [[0.15, 0.6], [0.5, 0.82], [0.85, 1.05], [1.2, 1.1], [1.6, 0.8]], 0.25, 0.235, 0.016, 0.028);
const digits = (x, y, z, all) => {
  let d = 9;
  for (const [a, b, r, pad] of all) d = min(d, join(limb(x, y, z, a, b, r, r * 0.8), egg(x, y, z, b, [pad, pad * 0.72, pad]), 0.018));
  return d;
};

export function frog(x, y, z) {
  const s = abs(x);
  // The mouth: everything under the hinge is the same head turned down, so it shuts without a gap.
  const [v, w] = [y - HINGE[1], z - HINGE[2]];
  const [c, k] = [cos(GAPE), sin(GAPE)];
  const [v2, w2] = [v * c + w * k, w * c - v * k];
  const above = join(frogHead(x, y, z), ball(s, y, z, FROG_EYE.at, FROG_EYE.radius * 0.9), 0.07);
  const below = frogHead(x, v2 + HINGE[1], w2 + HINGE[2]) + 0.01; // a little smaller, so that the lips overlap
  let trunk = egg(x, y, z, [0, 0.29, -0.14], [0.275, 0.185, 0.39]);
  trunk = join(trunk, egg(x, y, z, [0, 0.26, -0.08], [0.26, 0.17, 0.27]), 0.08);
  // Rounded lips
  let d = join(min(carve(above, v, 0.05), carve(below, -v2, 0.05)), trunk, 0.05);
  // Cut the mouth open, then hollow the roof and the floor.
  d = max(d, -max(v, -v2, -w));
  d = carve(d, egg(x, y, z, [0, HINGE[1] - 0.01, 0.2], [0.21, 0.07, 0.22]), 0.02);
  d = carve(d, egg(x, v2 + HINGE[1], w2 + HINGE[2], [0, HINGE[1] + 0.015, 0.2], [0.21, 0.05, 0.22]), 0.02);
  // Folds from the eyes down the back
  d = join(d, limb(s, y, z, [0.2, 0.4, 0.12], [0.16, 0.41, -0.32], 0.028, 0.016), 0.05);
  let leg = join(limb(s, y, z, F.armL, F.forearmL, 0.062, 0.045), limb(s, y, z, F.forearmL, F.handL, 0.05, 0.032), 0.03);
  leg = join(leg, digits(s, y, z, HAND), 0.03);
  d = join(d, leg, 0.05);
  const mid = [0.34, 0.268, -0.345];
  leg = min(limb(s, y, z, F.thighL, mid, 0.085, 0.092), limb(s, y, z, mid, F.shinL, 0.092, 0.05));
  const calf = [0.6, 0.262, -0.45];
  leg = join(leg, join(limb(s, y, z, F.shinL, calf, 0.047, 0.062), limb(s, y, z, calf, F.footL, 0.062, 0.034), 0.03), 0.025);
  leg = join(leg, limb(s, y, z, F.footL, F.toesL, 0.034, 0.032), 0.02);
  leg = join(leg, digits(s, y, z, FOOT), 0.03);
  return join(d, leg, 0.06);
}

/** How much a point belongs to the lower jaw, 0 to 1. */
export function jawShare(x, y, z) {
  const [v, w] = [y - HINGE[1], z - HINGE[2]];
  const v2 = v * cos(GAPE) + w * sin(GAPE);
  const under = smooth(0.02, -0.02, w > 0 ? v2 - 0.004 : v + 0.03 - w * 0.6);
  return under * smooth(-0.13, 0.06, w);
}
/** 1 inside the mouth. */
export function mouthShare(x, y, z) {
  const [v, w] = [y - HINGE[1], z - HINGE[2]];
  const v2 = v * cos(GAPE) + w * sin(GAPE);
  const w2 = w * cos(GAPE) - v * sin(GAPE);
  if (w < -0.06) return 0;
  const lip = 0.012;
  const above = v < 0.07 && v >= -0.02 ? smooth(-lip * 0.4, -lip * 1.6, frogHead(x, y, z)) : 0;
  const below = v2 > -0.06 && v2 < 0.02 ? smooth(-lip * 0.4, -lip * 1.6, frogHead(x, v2 + HINGE[1], w2 + HINGE[2])) : 0;
  return max(above, below);
}

// ---- Cat ----

const C = bonesOf(CAT);
const TAILS = [...Array.from({ length: TAIL }, (_, i) => C[`tail${i}`]), TAIL_TIP];

/** The cat's head, one unit from middle to crown. */
export function catHead(x, y, z) {
  const s = abs(x);
  let d = egg(s, y, z, [0, 0.08, 0], [0.94, 0.86, 0.92]);
  d = join(d, egg(s, y, z, [0.46, -0.27, 0.3], [0.44, 0.40, 0.46]), 0.25); // cheeks
  d = join(d, egg(s, y, z, [0, 0.3, 0.5], [0.42, 0.34, 0.36]), 0.25); // brow
  d = join(d, limb(s, y, z, [0, 0.16, 0.74], [0, -0.14, 0.93], 0.16, 0.12), 0.16); // bridge of the nose
  d = join(d, egg(s, y, z, [0.155, -0.33, 0.84], [0.225, 0.175, 0.25]), 0.06); // whisker pads
  d = join(d, egg(s, y, z, [0, -0.52, 0.70], [0.21, 0.13, 0.2]), 0.07); // chin
  // The line down from the nose and along the lips
  d = carve(d, limb(s, y, z, [0, -0.24, 1.08], [0, -0.36, 1.06], 0.012, 0.014), 0.05);
  d = carve(d, limb(s, y, z, [0, -0.39, 1.06], [0.24, -0.475, 0.92], 0.014, 0.012), 0.05);
  d = join(d, egg(s, y, z, [0, -0.165, 0.99], [0.108, 0.062, 0.07]), 0.03); // nose
  d = carve(d, ball(s, y, z, [0.055, -0.205, 1.075], 0.017), 0.02);
  d = carve(d, ball(s, y, z, CAT_EYE.at, CAT_EYE.radius * 0.97), 0.06);
  d = join(d, catEar(s, y, z), 0.09);
  return d;
}
/** A leaf-shaped cup that stands on the side of the head, open to the front. */
function catEar(s, y, z) {
  const [a, b] = [[0.5, 0.62, -0.02], [0.8, 1.42, 0.0]];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = hypot(...u);
  const e = u.map((v) => v / long);
  const q = [s - a[0], y - a[1], z - a[2]];
  const t = (q[0] * e[0] + q[1] * e[1] + q[2] * e[2]) / long;
  // Across the ear, turned a little outwards
  const f = [-0.32, 0.12, -0.94]; // points to the back
  const across = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
  const m = q[0] * across[0] + q[1] * across[1] + q[2] * across[2];
  const n = q[0] * f[0] + q[1] * f[1] + q[2] * f[2];
  const h = clamp(t, 0, 1);
  const wide = 0.43 * Math.sqrt(max(0, 1 - h)) * (1 - 0.18 * h) + 0.03;
  const cup = n - 0.16 * (1 - h * 0.75) + (m * m) / (wide + 0.12) * 0.75;
  const edge = max(abs(m) - wide, (t - 1) * long, (-0.15 - t) * long);
  const thick = 0.034 + 0.03 * (1 - h);
  return max(abs(cup) - thick, edge) * 0.72 - 0.012;
}

export function cat(x, y, z) {
  const s = abs(x);
  let d = egg(s, y, z, [0, 0.225, -0.27], [0.19, 0.195, 0.27]);
  d = join(d, egg(s, y, z, [0, 0.235, 0.02], [0.175, 0.185, 0.3]), 0.12);
  d = join(d, egg(s, y, z, [0, 0.245, 0.27], [0.165, 0.19, 0.19]), 0.1);
  d = join(d, limb(s, y, z, [0, 0.32, 0.3], [0, 0.5, 0.4], 0.135, 0.105), 0.08);
  // Folded back legs
  d = join(d, egg(s, y, z, [0.175, 0.155, -0.25], [0.095, 0.15, 0.19]), 0.05);
  d = join(d, limb(s, y, z, [0.215, 0.05, -0.3], [0.225, 0.048, 0.0], 0.045, 0.05), 0.04);
  let arm = join(limb(s, y, z, C.armL, C.forearmL, 0.085, 0.062), limb(s, y, z, C.forearmL, C.pawL, 0.06, 0.044), 0.04);
  arm = join(arm, egg(s, y, z, [0.1, 0.05, 0.69], [0.058, 0.044, 0.068]), 0.03);
  for (const [a, b] of [[0.062, 0.735], [0.088, 0.75], [0.113, 0.75], [0.138, 0.735]]) arm = join(arm, egg(s, y, z, [a, 0.04, b], [0.0165, 0.026, 0.026]), 0.01);
  d = join(d, arm, 0.05);
  for (let i = 0; i < TAIL; i++) d = join(d, limb(s, y, z, TAILS[i], TAILS[i + 1], mix(0.05, 0.026, i / TAIL), mix(0.05, 0.026, (i + 1) / TAIL)), 0.012);
  const { at, size } = CAT_HEAD;
  if (y > 0.25 && z > 0.1) d = join(d, catHead(x / size, (y - at[1]) / size, (z - at[2]) / size) * size, 0.045);
  return d;
}

/** Which way is out. */
export function slope(field, x, y, z, e) {
  const g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)];
  const l = hypot(...g) || 1;
  return g.map((v) => v / l);
}
