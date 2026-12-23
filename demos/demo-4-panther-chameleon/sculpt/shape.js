// The chameleon as a distance function: negative inside, positive outside.
// Soft unions of a swept body, a head, and legs whose toes wrap the branch.

import { EYE, HEAD, TAIL, headToWorld, worldToHead } from '../anatomy.js';
import { branchRadius, branchY, branchZ } from '../branch-shape.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const join = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const carve = (a, b, k) => -join(-a, b, k);

/** Smooth curves through a table of rows [x, a, b, c...], sampled finely once. */
function table(rows, steps = 1200) {
  rows = [...rows].sort((a, b) => a[0] - b[0]);
  const from = rows[0][0];
  const to = rows.at(-1)[0];
  const columns = rows[0].length - 1;
  const data = Array.from({ length: columns }, () => new Float64Array(steps + 1));
  const slope = (i, c) => {
    if (i === 0 || i === rows.length - 1) {
      const [a, b] = i === 0 ? [rows[0], rows[1]] : [rows.at(-2), rows.at(-1)];
      return (b[c] - a[c]) / (b[0] - a[0]);
    }
    const l = (rows[i][c] - rows[i - 1][c]) / (rows[i][0] - rows[i - 1][0]);
    const r = (rows[i + 1][c] - rows[i][c]) / (rows[i + 1][0] - rows[i][0]);
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
  };
  for (let s = 0; s <= steps; s++) {
    const x = mix(from, to, s / steps);
    let i = 0;
    while (i < rows.length - 2 && rows[i + 1][0] < x) i++;
    const w = rows[i + 1][0] - rows[i][0];
    const t = (x - rows[i][0]) / w;
    for (let c = 1; c <= columns; c++) {
      const a = rows[i][c], b = rows[i + 1][c], m = slope(i, c) * w, n = slope(i + 1, c) * w;
      data[c - 1][s] = a * (1 + 2 * t) * (1 - t) ** 2 + m * t * (1 - t) ** 2 + b * t * t * (3 - 2 * t) + n * t * t * (t - 1);
    }
  }
  const at = (c, x) => {
    const p = clamp((x - from) / (to - from), 0, 1) * steps;
    const i = Math.min(steps - 1, Math.floor(p));
    return mix(data[c][i], data[c][i + 1], p - i);
  };
  return { from, to, at };
}

/** Distance to a shape swept along x. Rows give the top, bottom and half width; `keel` narrows the top, `chin` the bottom. */
function sweep(profile, x, y, z, keel, chin) {
  const beyond = Math.max(profile.from - x, x - profile.to, 0);
  const top = profile.at(0, x);
  const bottom = profile.at(1, x);
  const tall = (top - bottom) / 2;
  const v = (y - (top + bottom) / 2) / tall;
  const wide = profile.at(2, x) * (1 - keel * smoothstep(-0.1, 1.15, v) - chin * smoothstep(0.1, -1.15, v));
  const a = v;
  const b = z / wide;
  const q = Math.sqrt(a * a + b * b) + 1e-6;
  const steep = Math.sqrt((a / tall) ** 2 + (b / wide) ** 2) / q + 1e-6;
  const d = Math.max((q - 1) / steep, -Math.min(tall, wide));
  return beyond > 0 ? Math.sqrt(Math.max(d, 0) ** 2 + beyond * beyond) : d;
}

/** Distance to a tapering capsule. */
function limb(px, py, pz, a, b, ra, rb) {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
  const u = px - a[0], v = py - a[1], w = pz - a[2];
  const t = clamp((u * x + v * y + w * z) / (x * x + y * y + z * z), 0, 1);
  return Math.hypot(u - x * t, v - y * t, w - z * t) - mix(ra, rb, t);
}

// Tail to neck: x, top, bottom, half width.
const BODY = table([
  [-3.32, 0.469, 0.451, 0.009], [-3.2, 0.477, 0.443, 0.016], [-2.8, 0.493, 0.427, 0.031], [-2.2, 0.515, 0.405, 0.05], [-1.6, 0.54, 0.38, 0.069],
  [-1.2, 0.56, 0.36, 0.083], [-1.03, 0.575, 0.34, 0.093], [-0.9, 0.605, 0.325, 0.1], [-0.72, 0.68, 0.295, 0.125], [-0.48, 0.79, 0.25, 0.146],
  [-0.2, 0.9, 0.205, 0.168], [0.1, 0.962, 0.192, 0.178], [0.36, 0.945, 0.215, 0.172], [0.56, 0.885, 0.28, 0.155], [0.72, 0.83, 0.345, 0.142], [0.9, 0.79, 0.4, 0.12],
]);
export const spineHeight = (x) => BODY.at(0, x);
export const throatHeight = (x) => BODY.at(1, x);

// Back of the skull to the snout, in head space.
const SKULL = table([
  [-0.25, 0.08, -0.15, 0.085], [-0.14, 0.14, -0.205, 0.125], [0, 0.155, -0.212, 0.142], [0.1, 0.143, -0.195, 0.134], [0.2, 0.108, -0.168, 0.112],
  [0.3, 0.062, -0.136, 0.086], [0.38, 0.026, -0.108, 0.062], [0.43, 0.002, -0.084, 0.038], [0.455, -0.022, -0.06, 0.012],
]);
const CASQUE = table([
  [0.16, 0.14, -0.05, 0.05], [0.02, 0.214, -0.05, 0.085], [-0.12, 0.298, -0.04, 0.092], [-0.24, 0.372, 0, 0.076], [-0.33, 0.396, 0.08, 0.052], [-0.39, 0.36, 0.2, 0.022],
]);
// The ridge from the shovel at the tip of the snout, over the eye, to the peak of the casque.
export const RIDGE = [
  [0.488, 0.034, 0.03], [0.43, 0.038, 0.046], [0.34, 0.071, 0.07], [0.24, 0.118, 0.096], [0.13, 0.152, 0.118], [0.02, 0.17, 0.122], [-0.1, 0.196, 0.106], [-0.21, 0.26, 0.076], [-0.32, 0.345, 0.034], [-0.375, 0.378, 0.008],
];
const ROOF = table(RIDGE);

function head(x, y, z) {
  const side = Math.abs(z);
  let d = sweep(SKULL, x, y, z, 0, 0.3);
  d = join(d, sweep(CASQUE, x, y, z, 0.72, 0), 0.05);
  // The hollow behind the eye that makes the casque stand out.
  d = carve(d, Math.hypot((x + 0.1) / 1.5, y - 0.085, side - 0.215) - 0.1, 0.06);
  // The jaw muscle.
  d = join(d, Math.hypot((x + 0.1) / 1.4, (y + 0.09) / 1.15, side - 0.075) - 0.066, 0.05);
  let ridge = 9;
  for (let i = 0; i < RIDGE.length - 1; i++) ridge = Math.min(ridge, limb(x, y, side, RIDGE[i], RIDGE[i + 1], i ? 0.017 : 0.019, 0.017));
  d = join(d, ridge, 0.028);
  // The slightly sunken roof between the two ridges.
  const high = ROOF.at(0, x);
  const flat = Math.max((side - ROOF.at(1, x) + 0.9 * Math.max(0, high - 0.008 - y)) * 0.75, y - high + 0.006, high - 0.12 - y, ROOF.from - x, x - 0.45);
  d = join(d, flat, 0.03);
  // Between the two halves of the shovel.
  d = join(d, limb(x, y, z, [0.41, 0.012, 0], [0.45, 0.018, 0], 0.03, 0.02), 0.03);

  const [cx, cy, cz] = EYE.center;
  const [ax, ay, az] = EYE.axis;
  const ex = x - cx, ey = y - cy, ez = side - cz;
  const reach = Math.hypot(ex, ey, ez);
  if (reach < 0.3) {
    let turret = reach - 0.094;
    turret = join(turret, Math.hypot(ex - ax * 0.06, ey - ay * 0.06, ez - az * 0.06) - 0.056, 0.05);
    turret = carve(turret, Math.hypot(ex - ax * 0.126, ey - ay * 0.126, ez - az * 0.126) - 0.026, 0.01);
    d = join(d, turret, 0.03);
  }
  return d;
}

/** A point on the branch's cross-section at x: `angle` 0 is its left side, a quarter turn is its top. */
const around = (x, angle, out) => [x, branchY(x) + Math.sin(angle) * (branchRadius(x) + out), branchZ(x) + Math.cos(angle) * (branchRadius(x) + out)];

function leg({ side, root, joint, foot, radii, outer, inner }) {
  const turn = (degrees) => (side > 0 ? degrees : 180 - degrees) * (Math.PI / 180);
  const wrist = around(foot, turn(66), 0.074);
  const palm = around(foot, turn(74), 0.043);
  const toes = [];
  const claws = [];
  for (const [count, end] of [[outer, -42], [inner, 196]]) {
    for (let i = 0; i < count; i++) {
      const offset = i - (count - 1) / 2;
      const tip = end * (1 - 0.06 * Math.abs(offset)) + (end > 0 ? 8 : 0) * offset;
      const points = [];
      for (let s = 0; s <= 7; s++) {
        const t = s / 7;
        const spread = offset * mix(0.022, 0.047, smoothstep(0.2, 1, t));
        points.push(around(foot + spread, turn(mix(70, tip, t)), 0.031 + 0.008 * Math.sin(Math.PI * t) * (1 - t)));
      }
      toes.push(points);
      const past = end > 0 ? 1 : -1;
      const spread = offset * 0.05;
      claws.push([
        around(foot + spread, turn(tip - past * 3), 0.032), around(foot + spread, turn(tip + past * 11), 0.032), around(foot + spread * 1.03, turn(tip + past * 23), 0.004),
      ]);
    }
  }
  return { side, root, joint, wrist, palm, toes, claws, radii, foot };
}

export const LEGS = [
  leg({ side: 1, root: [0.52, 0.45, 0.13], joint: [0.33, 0.31, 0.3], foot: 0.56, radii: [0.066, 0.041, 0.035], outer: 2, inner: 3 }),
  leg({ side: -1, root: [0.56, 0.45, -0.12], joint: [0.62, 0.29, -0.31], foot: 0.93, radii: [0.066, 0.041, 0.035], outer: 2, inner: 3 }),
  leg({ side: 1, root: [-0.68, 0.44, 0.07], joint: [-0.37, 0.36, 0.28], foot: -0.6, radii: [0.078, 0.043, 0.036], outer: 3, inner: 2 }),
  leg({ side: -1, root: [-0.7, 0.44, -0.07], joint: [-0.6, 0.33, -0.31], foot: -0.94, radii: [0.078, 0.043, 0.036], outer: 3, inner: 2 }),
];

function legDistance(l, x, y, z) {
  let d = limb(x, y, z, l.root, l.joint, l.radii[0], l.radii[1]);
  d = join(d, limb(x, y, z, l.joint, l.wrist, l.radii[1] * 1.04, l.radii[2]), 0.02);
  if (Math.hypot(x - l.palm[0], y - l.palm[1], z - l.palm[2]) < 0.42) {
    d = join(d, limb(x, y, z, l.wrist, l.palm, l.radii[2], 0.036), 0.03);
    let foot = 9;
    for (const points of l.toes) {
      let toe = 9;
      for (let i = 0; i < 7; i++) toe = Math.min(toe, limb(x, y, z, points[i], points[i + 1], mix(0.031, 0.023, i / 7), mix(0.031, 0.023, (i + 1) / 7)));
      foot = join(foot, toe, 0.01);
    }
    d = join(d, foot, 0.022);
  }
  return d;
}

export const parts = (x, y, z) => {
  const body = sweep(BODY, x, y, z, 0.42, 0.12);
  let skull = 9;
  if (x > 0.45) {
    const [hx, hy, hz] = worldToHead([x, y, z]);
    skull = head(hx, hy, hz);
  }
  let legs = 9;
  if (x > -1.5 && x < 1.5) for (const l of LEGS) if (l.side * z > -0.32) legs = Math.min(legs, legDistance(l, x, y, z));
  return { body, skull, legs };
};

/** The whole animal. */
export function chameleon(x, y, z) {
  const { body, skull, legs } = parts(x, y, z);
  return join(join(body, skull, 0.075), legs, 0.05);
}

/** Height up the side of the body, 0 to 1, and distance down a leg, 0 at the hip to 1 at the toes. */
export const flank = (x, y) => clamp((y - throatHeight(x)) / (spineHeight(x) - throatHeight(x)), 0, 1);
export function legReach(x, y, z) {
  let best = 9, reach = 0;
  for (const l of LEGS) {
    const d = legDistance(l, x, y, z);
    if (d > best) continue;
    best = d;
    const far = (p) => Math.hypot(x - p[0], y - p[1], z - p[2]);
    const upper = far(l.root) / (far(l.root) + far(l.joint));
    const lower = far(l.joint) / (far(l.joint) + far(l.wrist));
    const hand = clamp(far(l.wrist) / 0.3, 0, 1);
    reach = far(l.root) < far(l.wrist) && far(l.joint) > 0.05 && upper < 0.85 ? upper * 0.4 : 0.4 + lower * 0.35 + (lower > 0.8 ? hand * 0.25 : 0);
  }
  return reach;
}

export const branch = (x, y, z) => Math.hypot(y - branchY(x), z - branchZ(x)) - branchRadius(x);

const EYES = [1, -1].map((side) => headToWorld([EYE.center[0], EYE.center[1], EYE.center[2] * side]));

/** How far apart scales sit at a point on the skin. */
export function spacing(x, y, z) {
  let s = 0.0152;
  // Finer towards the tip of the tail.
  if (x < TAIL.start + 0.1) s = mix(0.0068, 0.0142, smoothstep(TAIL.end, TAIL.start, x) ** 0.7);
  const height = (y - throatHeight(x)) / (spineHeight(x) - throatHeight(x));
  if (x > -1 && x < 0.8) s *= mix(0.8, 1, smoothstep(0, 0.3, height));
  const headness = smoothstep(0.7, 0.85, x) * smoothstep(0.3, 0.42, y);
  s = mix(s, 0.0122, headness);
  // Plates on the casque and snout, grains round the eyes.
  const [hx, hy] = worldToHead([x, y, z]);
  if (headness > 0) s = mix(s, 0.0182, headness * smoothstep(0.11, 0.17, hy + Math.max(0, hx) * 0.35));
  for (const eye of EYES) s = mix(0.0076, s, smoothstep(0.085, 0.16, Math.hypot(x - eye[0], y - eye[1], z - eye[2])));
  let nearest = 9;
  for (const l of LEGS) {
    nearest = Math.min(nearest, legDistance(l, x, y, z));
    s = mix(0.0088, s, smoothstep(0.1, 0.26, Math.hypot(x - l.palm[0], y - l.palm[1], z - l.palm[2])));
  }
  return 0.82 * mix(Math.min(s, 0.0118), s, smoothstep(0, 0.05, nearest));
}
