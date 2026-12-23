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
  let d = egg(x, y, z, [0, 0.697, -0.007], [0.0515, 0.078, 0.036]);
  d = join(d, limb(x, y, z, [0, 0.754, -0.012], [0.056, 0.757, -0.012], 0.019, 0.0138), 0.03);
  d = join(d, limb(x, y, z, [0.006, 0.79, -0.014], [0.044, 0.763, -0.014], 0.0105, 0.0095), 0.02);
  d = join(d, egg(x, y, z, [0.0235, 0.717, 0.016], [0.022, 0.022, 0.0145]), 0.022);
  d = join(d, egg(x, y, z, [0, 0.612, -0.002], [0.0325, 0.078, 0.0255]), 0.03);
  d = join(d, egg(x, y, z, [0, 0.54, -0.003], [0.048, 0.043, 0.035]), 0.035);
  d = join(d, ball(x, y, z, [0.022, 0.516, -0.016], 0.0265), 0.022);
  // Neck, which the head carries on from.
  d = join(d, limb(x, y, z, [0, 0.77, -0.014], [0, 0.812, -0.008], 0.0172, 0.0150), 0.018);
  // Legs
  let leg = limb(x, y, z, [0.030, 0.53, -0.002], [0.034, 0.29, 0.003], 0.0295, 0.0142);
  leg = join(leg, egg(x, y, z, [0.032, 0.42, 0.006], [0.0215, 0.1, 0.021]), 0.03);
  leg = join(leg, limb(x, y, z, [0.034, 0.29, 0.002], [0.035, 0.065, -0.006], 0.0138, 0.0076), 0.012);
  leg = join(leg, egg(x, y, z, [0.0345, 0.212, -0.0075], [0.0132, 0.065, 0.0132]), 0.022);
  // A dancer's slipper, narrowing to the toes
  let foot = limb(x, y, z, [0.035, 0.05, -0.008], [0.035, 0.0175, -0.018], 0.0088, 0.0098);
  foot = join(foot, limb(x, y, z, [0.035, 0.038, -0.002], [0.036, 0.012, 0.046], 0.0092, 0.0076), 0.012);
  foot = join(foot, limb(x, y, z, [0.036, 0.012, 0.044], [0.036, 0.0095, 0.071], 0.0078, 0.0046), 0.01);
  foot = max(foot, 0.003 - y); // sole
  leg = join(leg, foot, 0.008);
  d = join(d, leg, 0.03);
  // Arms
  const { armL, forearmL, handL } = JOINT;
  let arm = limb(x, y, z, armL, forearmL, 0.0118, 0.0089);
  arm = join(arm, egg(x, y, z, [0.067, 0.755, -0.01], [0.0132, 0.0185, 0.0135]), 0.022);
  arm = join(arm, egg(x, y, z, [0.1, 0.721, -0.009], [0.0118, 0.0118, 0.0108]), 0.03);
  arm = join(arm, limb(x, y, z, forearmL, handL, 0.0090, 0.0063), 0.01);
  return join(d, arm, 0.018);
}

const FINGERS = [[0.0116, 0.035, 0.0038], [0.0039, 0.040, 0.0040], [-0.0038, 0.0375, 0.0038], [-0.0111, 0.029, 0.0034]];
const HAND = 0.85; // small hands
/** The left hand and the end of its forearm. */
export function hand(x, y, z) {
  // Along the arm, out of the back of the hand, and towards the thumb.
  const [w0, w1, w2] = JOINT.handL;
  const s = Math.SQRT1_2;
  const a = ((x - w0) * s - (y - w1) * s) / HAND;
  const b = ((x - w0) * s + (y - w1) * s) / HAND;
  const c = (z - w2) / HAND;
  let d = limb(a, b, c, [-0.056, 0, 0], [0.002, 0, 0], 0.0094, 0.0076);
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
  let thumb = limb(a, b, c, [0.008, -0.0022, 0.009], [0.0255, -0.0045, 0.0225], 0.0056, 0.0045);
  thumb = join(thumb, limb(a, b, c, [0.0255, -0.0045, 0.0225], [0.0425, -0.0065, 0.0268], 0.0044, 0.0033), 0.003);
  return join(d, thumb, 0.006) * HAND;
}

/** How far a point on the face is from the edge of the open eye: negative inside the opening. */
export const almond = (x, y) => {
  const [u, v] = [x - EYE.at[0], y - EYE.at[1]];
  const tilt = v - u * 0.20; // outer corners sit a little higher
  // Where two circles overlap, the upper one more curved.
  return max(hypot(u, tilt + 0.086) - 0.158, hypot(u, tilt - 0.142) - 0.196);
};

export function head(wx, wy, wz, ears = true) {
  const { at, size } = HEAD;
  const x = abs(wx - at[0]) / size, y = (wy - at[1]) / size, z = (wz - at[2]) / size;
  const [ex, ey, ez] = EYE.at;
  let d = egg(x, y, z, [0, 0.62, -0.075], [0.365, 0.38, 0.435]);
  d = join(d, egg(x, y, z, [0, 0.41, 0.07], [0.298, 0.325, 0.305]), 0.16);
  d = join(d, ball(x, y, z, [0, 0.085, 0.222], 0.052), 0.2);
  d = join(d, ball(x, y, z, [0.158, 0.3, 0.205], 0.098), 0.2); // cheek
  d = join(d, limb(x, y, z, [0.05, 0.6, 0.31], [0.22, 0.61, 0.215], 0.022, 0.022), 0.12); // brow
  d = carve(d, egg(x, y, z, [ex, ey + 0.01, 0.46], [0.12, 0.08, 0.06]), 0.12); // socket
  // A small turned-up nose
  d = join(d, limb(x, y, z, [0, 0.46, 0.335], [0, 0.35, 0.398], 0.011, 0.019), 0.08);
  d = join(d, ball(x, y, z, [0, 0.334, 0.412], 0.0225), 0.035);
  d = join(d, ball(x, y, z, [0.021, 0.322, 0.39], 0.0135), 0.022);
  d = carve(d, ball(x, y, z, [0.012, 0.302, 0.4], 0.004), 0.01);
  // Mouth: a soft mound and two full lips that meet
  d = join(d, egg(x, y, z, [0, 0.2, 0.31], [0.11, 0.07, 0.055]), 0.09);
  const curve = y - 1.1 * x * x; // the corners turn up
  const upper = limb(x, curve, z, [0.016, 0.210, 0.381], [0.084, 0.195, 0.360], 0.0145, 0.006);
  const lower = limb(x, curve, z, [0, 0.169, 0.377], [0.064, 0.186, 0.362], 0.0195, 0.007);
  d = join(d, join(upper, lower, 0.005), 0.018);
  // Eyelids: a mound over each eye with an almond cut out of it
  const eye = hypot(x - ex, y - ey, z - ez);
  d = join(d, eye - EYE.radius * 1.12, 0.07);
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
  // Neck. It thins downwards, so that it slips inside the body's under the choker.
  return join(d, limb(abs(wx), wy, wz, [0, 0.77, -0.014], [0, 0.85, -0.004], 0.0144, 0.0168), 0.024);
}

export const slope = (f, x, y, z, e) => {
  const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
  const l = hypot(...g) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
};
