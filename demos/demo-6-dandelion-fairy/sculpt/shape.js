// The fairy as distance functions: how far any point is from the skin, negative
// inside. build.js turns each piece into triangles.

import { EYE, HEAD, JOINT } from '../skeleton.js';

const { abs, hypot, max, min, sqrt } = Math;
const clamp = (x, a, b) => max(a, min(b, x));

/** Joins two shapes with a rounded seam k wide. */
const join = (a, b, k) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};
const carve = (a, b, k) => -join(-a, b, k);
const ball = (x, y, z, [a, b, c], r) => hypot(x - a, y - b, z - c) - r;
const egg = (x, y, z, [a, b, c], [p, q, r]) => {
  const [u, v, w] = [x - a, y - b, z - c];
  const k = hypot(u / p, v / q, w / r);
  const l = hypot(u / (p * p), v / (q * q), w / (r * r));
  return l < 1e-9 ? -min(p, q, r) : (k * (k - 1)) / l;
};
/** A limb: thick r at a, thin s at b. */
const limb = (x, y, z, a, b, r, s) => {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
  const t = clamp((px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz), 0, 1);
  return hypot(px - ux * t, py - uy * t, pz - uz * t) - (r + (s - r) * t);
};

export function body(x, y, z) {
  x = abs(x);
  let d = egg(x, y, z, [0, 0.697, -0.006], [0.06, 0.078, 0.042]);
  d = join(d, limb(x, y, z, [0, 0.752, -0.012], [0.064, 0.757, -0.012], 0.024, 0.0185), 0.03);
  d = join(d, limb(x, y, z, [0.008, 0.79, -0.014], [0.05, 0.764, -0.014], 0.014, 0.013), 0.02);
  d = join(d, egg(x, y, z, [0.027, 0.718, 0.02], [0.026, 0.024, 0.0165]), 0.022);
  d = join(d, egg(x, y, z, [0, 0.612, -0.001], [0.0395, 0.075, 0.0305]), 0.03);
  d = join(d, egg(x, y, z, [0, 0.54, -0.003], [0.0565, 0.043, 0.041]), 0.035);
  d = join(d, ball(x, y, z, [0.026, 0.516, -0.02], 0.031), 0.022);
  // Neck, which the head carries on from.
  d = join(d, limb(x, y, z, [0, 0.77, -0.014], [0, 0.812, -0.008], 0.0225, 0.0195), 0.018);
  // Legs
  let leg = limb(x, y, z, [0.035, 0.53, -0.002], [0.04, 0.29, 0.003], 0.036, 0.0192);
  leg = join(leg, egg(x, y, z, [0.038, 0.42, 0.008], [0.027, 0.1, 0.026]), 0.03);
  leg = join(leg, limb(x, y, z, [0.04, 0.29, 0.002], [0.04, 0.065, -0.006], 0.0188, 0.0102), 0.012);
  leg = join(leg, egg(x, y, z, [0.041, 0.21, -0.0095], [0.0172, 0.065, 0.0172]), 0.022);
  // A slipper with a curled toe
  let foot = limb(x, y, z, [0.04, 0.05, -0.008], [0.04, 0.02, -0.02], 0.0118, 0.0135);
  foot = join(foot, limb(x, y, z, [0.04, 0.04, -0.002], [0.042, 0.0135, 0.052], 0.0125, 0.0105), 0.012);
  foot = join(foot, limb(x, y, z, [0.042, 0.0135, 0.05], [0.042, 0.018, 0.082], 0.0105, 0.0045), 0.01);
  foot = join(foot, limb(x, y, z, [0.042, 0.018, 0.082], [0.042, 0.034, 0.094], 0.0045, 0.0016), 0.006);
  foot = max(foot, 0.003 - y); // sole
  leg = join(leg, foot, 0.008);
  d = join(d, leg, 0.032);
  // Arms
  const { armL, forearmL, handL } = JOINT;
  let arm = limb(x, y, z, armL, forearmL, 0.0165, 0.0122);
  arm = join(arm, egg(x, y, z, [0.078, 0.754, -0.01], [0.0185, 0.023, 0.0185]), 0.022);
  arm = join(arm, egg(x, y, z, [0.112, 0.717, -0.008], [0.0162, 0.0162, 0.0145]), 0.03);
  arm = join(arm, limb(x, y, z, forearmL, handL, 0.0122, 0.0084), 0.01);
  return join(d, arm, 0.018);
}

const FINGERS = [[0.0122, 0.0325, 0.0046], [0.0041, 0.037, 0.0048], [-0.004, 0.0345, 0.0046], [-0.0117, 0.027, 0.004]];
/** The left hand and the end of its forearm. */
export function hand(x, y, z) {
  // Along the arm, out of the back of the hand, and towards the thumb.
  const [w0, w1, w2] = JOINT.handL;
  const s = Math.SQRT1_2;
  const a = (x - w0) * s - (y - w1) * s;
  const b = (x - w0) * s + (y - w1) * s;
  const c = z - w2;
  let d = limb(a, b, c, [-0.05, 0, 0], [0.002, 0, 0], 0.0106, 0.0082);
  // Palm: a flat egg that widens towards the knuckles
  d = join(d, egg(a, b, c, [0.02, 0.0002, 0.0005], [0.026, 0.0082, 0.0162]), 0.008);
  d = join(d, limb(a, b, c, [0.037, 0.0012, 0.0108], [0.036, 0.0008, -0.0105], 0.0056, 0.005), 0.01);
  d = join(d, egg(a, b, c, [0.015, -0.0045, 0.0095], [0.014, 0.006, 0.0075]), 0.006);
  let fingers = 1;
  for (const [side, long, r] of FINGERS) {
    const root = [0.037, 0.0008, side];
    const middle = [0.037 + long * 0.52, -0.0004, side * 1.2];
    const end = [0.037 + long * 0.98, -0.0045, side * 1.27];
    let f = join(limb(a, b, c, root, middle, r, r * 0.92), limb(a, b, c, middle, end, r * 0.94, r * 0.72), 0.002);
    fingers = min(fingers, f);
  }
  d = join(d, fingers, 0.0035);
  let thumb = limb(a, b, c, [0.008, -0.0022, 0.009], [0.0255, -0.0045, 0.0225], 0.0066, 0.0054);
  thumb = join(thumb, limb(a, b, c, [0.0255, -0.0045, 0.0225], [0.0425, -0.0065, 0.0268], 0.0053, 0.004), 0.003);
  return join(d, thumb, 0.006);
}

/** How far a point on the face is from the edge of the open eye: negative inside the opening. */
export const almond = (x, y) => {
  const [u, v] = [x - EYE.at[0], y - EYE.at[1]];
  const tilt = v - u * 0.16; // outer corners sit a little higher
  // Where two circles overlap, the upper one more curved.
  return max(hypot(u, tilt + 0.056) - 0.147, hypot(u, tilt - 0.098) - 0.167);
};

export function head(wx, wy, wz, ears = true) {
  const { at, size } = HEAD;
  const x = abs(wx - at[0]) / size, y = (wy - at[1]) / size, z = (wz - at[2]) / size;
  const [ex, ey, ez] = EYE.at;
  let d = egg(x, y, z, [0, 0.62, -0.075], [0.39, 0.385, 0.445]);
  d = join(d, egg(x, y, z, [0, 0.39, 0.07], [0.335, 0.335, 0.315]), 0.16);
  d = join(d, ball(x, y, z, [0, 0.085, 0.215], 0.075), 0.2);
  d = join(d, ball(x, y, z, [0.17, 0.27, 0.2], 0.12), 0.22); // cheek
  d = join(d, limb(x, y, z, [0.05, 0.6, 0.315], [0.24, 0.62, 0.22], 0.03, 0.03), 0.12); // brow
  d = carve(d, egg(x, y, z, [ex, ey + 0.01, 0.47], [0.13, 0.09, 0.07]), 0.12); // socket
  // A small turned-up nose
  d = join(d, limb(x, y, z, [0, 0.47, 0.335], [0, 0.35, 0.405], 0.018, 0.027), 0.09);
  d = join(d, ball(x, y, z, [0, 0.336, 0.421], 0.031), 0.035);
  d = join(d, ball(x, y, z, [0.029, 0.324, 0.393], 0.02), 0.024);
  d = carve(d, ball(x, y, z, [0.016, 0.3, 0.409], 0.006), 0.012);
  // Mouth: a soft mound and two full lips that meet
  d = join(d, egg(x, y, z, [0, 0.2, 0.31], [0.13, 0.08, 0.06]), 0.09);
  const curve = y - 0.5 * x * x; // the corners turn up
  const upper = limb(x, curve, z, [0.018, 0.215, 0.391], [0.1, 0.197, 0.37], 0.019, 0.008);
  const lower = limb(x, curve, z, [0, 0.168, 0.383], [0.084, 0.188, 0.368], 0.0255, 0.009);
  d = join(d, join(upper, lower, 0.005), 0.018);
  d = carve(d, egg(x, y, z, [0, 0.262, 0.394], [0.01, 0.02, 0.01]), 0.03);
  // Eyelids: a mound over each eye with an almond cut out of it
  const eye = hypot(x - ex, y - ey, z - ez);
  d = join(d, eye - EYE.radius * 1.13, 0.06);
  if (z > ez) d = carve(d, max(almond(x, y), ez - z), 0.022);
  d = max(d, EYE.radius * 1.012 - eye);
  // Ears, long and pointed, hollow in front
  if (ears) {
    let ear = limb(x, y, z, [0.35, 0.36, -0.05], [0.44, 0.52, -0.1], 0.055, 0.075);
    ear = join(ear, limb(x, y, z, [0.44, 0.52, -0.1], [0.63, 0.78, -0.22], 0.07, 0.004), 0.05);
    // Flatten it: keep only a thin sheet facing forwards and out.
    const n = [0.42, 0.12, 0.9];
    const l = hypot(...n);
    const sheet = ((x - 0.42) * n[0] + (y - 0.5) * n[1] + (z + 0.09) * n[2]) / l;
    ear = -join(-ear, -(abs(sheet + 0.6 * (x - 0.42) ** 2) - 0.026), 0.02);
    const bowl = min(limb(x, y, z, [0.4, 0.42, -0.02], [0.45, 0.53, -0.055], 0.028, 0.038), limb(x, y, z, [0.45, 0.53, -0.055], [0.56, 0.69, -0.13], 0.036, 0.008));
    ear = carve(ear, bowl, 0.02);
    d = join(d, ear, 0.03);
  }
  d *= size;
  // Neck
  return join(d, limb(abs(wx), wy, wz, [0, 0.77, -0.014], [0, 0.85, -0.004], 0.0235, 0.021), 0.02);
}

export const slope = (f, x, y, z, e) => {
  const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
  const l = hypot(...g) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
};
