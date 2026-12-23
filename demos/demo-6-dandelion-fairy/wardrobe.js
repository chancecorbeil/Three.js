// What the fairy wears, all in white: a skirt of soft petals, petals at the
// neckline and shoulders, fine cords, and a crown of small daisies.

import { randomizer } from '../../shared/random.js';
import { INDEX } from './rig.js';
import { headToWorld, JOINT } from './skeleton.js';
import { head } from './sculpt/shape.js';

const { cos, sin, PI, hypot } = Math;
const unit = (v) => {
  const l = hypot(...v) || 1;
  return v.map((c) => c / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const [PETAL, LEAF, CORD, DAISY, HEART] = [0, 1, 2, 3, 4];

export function sew() {
  const random = randomizer(31);
  const out = { position: [3, []], normal: [3, []], look: [4, []], tint: [4, []], bone: [4, []], weight: [4, []] };
  const index = [];
  const put = (p, n, look, tint, bone) => {
    [p, n, look, tint, [INDEX[bone], 0, 0, 0], [1, 0, 0, 0]].forEach((values, i) => Object.values(out)[i][1].push(...values));
  };
  const count = () => out.position[1].length / 3;

  /** A petal or leaf from `at`, growing along `way` with its face towards `face`. curl bends it towards its face. */
  const blade = ({ bone, at, way, face, long, wide, curl = 0, kind, color, sway = 0 }) => {
    const from = count();
    const d = unit(way);
    const s = unit(cross(d, face));
    const f = unit(cross(s, d));
    const seed = random();
    const [rows, half] = kind === PETAL ? [12, 3] : [7, 1];
    const across = half * 2 + 1;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const a = curl * t;
      const reach = curl ? [sin(a) / curl, (1 - cos(a)) / curl] : [t, 0];
      const w = wide * (kind === LEAF ? 1.12 * sin(PI * (0.07 + t * 0.93) ** 0.72) + 0.015 : kind === DAISY ? 0.55 + 0.55 * sin(t * PI * 0.8) : (0.34 + 0.72 * t ** 0.75) * Math.sqrt(1 - Math.max(0, (t - 0.72) / 0.29) ** 2.4));
      for (let i = -half; i <= half; i++) {
        const u = i / half;
        // Petals cup a little, and ruffle towards the hem.
        const cup = Math.abs(u) ** 1.5 * w * 0.36 + (kind === PETAL ? sin(u * 7 + seed * 6 + t * 2) * t * t * w * 0.13 : 0);
        const p = at.map((v, c) => v + d[c] * reach[0] * long + f[c] * (reach[1] * long + cup) + s[c] * u * w);
        const n = unit(f.map((v, c) => v * cos(a) - d[c] * sin(a) - s[c] * u * 0.4));
        put(p, n, [u, t, kind, seed], [...color, sway * t ** 1.6], bone);
      }
    }
    for (let j = 0; j < rows; j++) for (let c = 0; c < half * 2; c++) {
      const b = from + j * across + c;
      index.push(b, b + 1, b + across + 1, b, b + across + 1, b + across);
    }
  };
  /** A twisted cord round a loop of points. */
  const cord = (bone, loop, thick, color, twist) => {
    for (const strand of [0, PI]) {
      const from = count();
      const [n, m] = [loop.length, 6];
      loop.forEach((p, i) => {
        const ahead = unit(loop[(i + 1) % n].map((v, c) => v - loop[(i + n - 1) % n][c]));
        const u = unit(cross(ahead, Math.abs(ahead[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]));
        const w = cross(ahead, u);
        const a = strand + (i / n) * PI * 2 * twist;
        const q = p.map((v, c) => v + (u[c] * cos(a) + w[c] * sin(a)) * thick * 0.75);
        for (let j = 0; j < m; j++) {
          const b = (j / m) * PI * 2;
          const normal = u.map((v, c) => v * cos(b) + w[c] * sin(b));
          put(q.map((v, c) => v + normal[c] * thick * 0.7), normal, [cos(b), (i / n) * 30, CORD, 0.5], [...color, 0], bone);
        }
      });
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const [a, b, c, d] = [i * m + j, i * m + ((j + 1) % m), ((i + 1) % n) * m + j, ((i + 1) % n) * m + ((j + 1) % m)].map((v) => v + from);
        index.push(a, c, b, b, c, d);
      }
    }
  };
  const ring = (n, act) => Array.from({ length: n }, (_, i) => act((i / n) * PI * 2, i));

  // Skirt: rows of petals, longest underneath, falling in a soft bell
  const WHITE = [0.84, 0.84, 0.88], PEARL = [0.66, 0.69, 0.82], BLUSH = [0.80, 0.72, 0.78], SILVER = [0.62, 0.60, 0.58], SAGE = [0.24, 0.34, 0.22], MINT = [0.38, 0.48, 0.34];
  for (const [n, y, tilt, long, wide, color, curl] of [
    [13, 0.574, 1.20, 0.225, 0.0300, PEARL, 0.10], [13, 0.577, 1.04, 0.205, 0.0285, BLUSH, 0.16],
    [12, 0.581, 0.86, 0.165, 0.0260, WHITE, 0.30], [11, 0.585, 0.66, 0.115, 0.0205, WHITE, 0.55],
  ]) {
    ring(n, (a) => {
      const b = a + (random() - 0.5) * 0.14 + y * 40;
      const out_ = [cos(b), 0, sin(b)];
      const t = tilt + (random() - 0.5) * 0.08;
      const way = [out_[0] * cos(t), -sin(t), out_[2] * cos(t)];
      // Bend downwards first, then lift at the hem.
      blade({ bone: 'hips', at: [cos(b) * 0.0345, y, sin(b) * 0.0275 - 0.002], way, face: [out_[0] * sin(t), cos(t), out_[2] * sin(t)], long: long * (0.93 + random() * 0.14), wide, curl: -curl - 0.12 * random(), kind: PETAL, color, sway: 1 });
    });
  }
  cord('hips', ring(56, (a) => [cos(a) * 0.0358, 0.592 + sin(a * 2) * 0.0015, sin(a) * 0.0287 - 0.002]), 0.0020, SILVER, 11);

  // A choker, and petals round the neckline
  cord('neck', ring(40, (a) => [cos(a) * 0.0176, 0.796 + sin(a) * -0.0015, sin(a) * 0.0176 - 0.0105]), 0.0011, SILVER, 9);
  for (const [n, y, rx, rz, long, wide, color] of [[17, 0.7485, 0.052, 0.036, 0.034, 0.0098, PEARL], [15, 0.751, 0.050, 0.035, 0.026, 0.0082, WHITE]]) {
    ring(n, (a) => {
      const b = a + (random() - 0.5) * 0.12 + long * 50;
      const [c, d] = [cos(b), sin(b)];
      blade({ bone: 'chest', at: [c * rx, y - 0.007 * Math.max(0, d) + 0.004 * Math.abs(c), d * rz - 0.007], way: [c * 0.62, -0.78, d * 0.62], face: [c, 0.55, d], long, wide, curl: 0.35, kind: PETAL, color, sway: 0.06 });
    });
  }
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    // Small sleeves, off the shoulder
    for (const [n, long, wide, color] of [[6, 0.040, 0.0110, PEARL], [5, 0.030, 0.0098, WHITE]]) for (let i = 0; i < n; i++) {
      const a = ((i / (n - 1)) - 0.5) * 3.4;
      const d = [s * 0.70, -0.714, 0];
      const round = [s * 0.714 * cos(a), 0.70 * cos(a), sin(a)];
      const from = [s * 0.076, 0.745, -0.01];
      blade({ bone: `arm${side}`, at: from.map((v, c) => v + round[c] * 0.0122), way: d.map((v, c) => v + round[c] * 0.42), face: round, long, wide, curl: -0.25, kind: PETAL, color, sway: 0.08 });
    }
    // A fine cord and three petals at each wrist
    const [f, h] = [JOINT[`forearm${side}`], JOINT[`hand${side}`]];
    const d = unit(h.map((v, c) => v - f[c]));
    const [u, w] = [unit(cross(d, [0, 0, 1])), [0, 0, 1]];
    for (const back of [0.041, 0.036]) {
      const c = h.map((v, e) => v - d[e] * back);
      cord(`forearm${side}`, ring(26, (a) => c.map((v, e) => v + (u[e] * cos(a) + w[e] * sin(a)) * 0.0091 + d[e] * sin(a) * 0.002)), 0.0009, SILVER, 6);
    }
    for (const a of [2.4, 3.1, 3.8]) {
      const o = u.map((v, e) => v * cos(a) + w[e] * sin(a));
      blade({ bone: `forearm${side}`, at: h.map((v, e) => v - d[e] * 0.038 + o[e] * 0.0088), way: d.map((v, e) => -v * 0.9 + o[e] * 0.5), face: o, long: 0.017, wide: 0.0048, curl: -0.4, kind: PETAL, color: WHITE });
    }
    // A bow of petals at each ankle
    cord(`shin${side}`, ring(24, (a) => [s * 0.035 + cos(a) * 0.0090, 0.072, -0.006 + sin(a) * 0.0090]), 0.0009, SILVER, 6);
    for (const a of [-0.5, 0.5, 2.6, 3.7]) {
      const o = [cos(a) * s, 0, sin(a)];
      blade({ bone: `shin${side}`, at: [s * 0.035 + o[0] * 0.0088, 0.072, -0.006 + o[2] * 0.0088], way: [o[0], 0.45, o[2]], face: [-o[0] * 0.5, 1, -o[2] * 0.5], long: 0.018, wide: 0.0052, curl: -0.6, kind: PETAL, color: WHITE });
    }
  }

  // Crown: march out from the middle of the head to find where hair will be.
  const rest = (a, up) => {
    const d = unit([cos(a), up, sin(a)]);
    let t = 0.2;
    while (t < 0.8 && head(...headToWorld([d[0] * t, 0.66 + d[1] * t, -0.05 + d[2] * t]), false) < 0) t += 0.005;
    t += 0.07;
    return { at: headToWorld([d[0] * t, 0.66 + d[1] * t, -0.05 + d[2] * t]), d };
  };
  const height = (a) => 0.36 + 0.12 * sin(a);
  cord('head', ring(70, (a) => rest(a, height(a)).at), 0.0015, [0.20, 0.24, 0.14], 11);
  ring(30, (a, i) => {
    const { at, d } = rest(a, height(a));
    const run = [-sin(a), 0, cos(a)];
    blade({ bone: 'head', at, way: run.map((v, c) => v * 0.8 + d[c] * 0.5 + (c === 1 ? (i % 2 ? 0.7 : -0.35) : 0)), face: d, long: 0.018 + random() * 0.008, wide: 0.0040, curl: -0.5, kind: LEAF, color: i % 3 ? SAGE : MINT, sway: 0.05 });
  });
  for (const [a, size] of [[0.2, 0.7], [0.62, 0.9], [0.98, 0.65], [1.3, 1.0], [1.66, 0.7], [2.0, 0.95], [2.36, 0.65], [2.75, 0.9], [3.3, 0.7], [3.9, 0.85], [4.5, 0.7], [5.1, 0.9], [5.7, 0.7]]) {
    const { at, d } = rest(a, height(a) + 0.02);
    const u = unit(cross(d, [0, 1, 0]));
    const w = cross(u, d);
    const middle = at.map((v, c) => v + d[c] * 0.004);
    ring(13, (b) => {
      const o = u.map((v, c) => v * cos(b) + w[c] * sin(b));
      blade({ bone: 'head', at: middle.map((v, c) => v + o[c] * 0.002 * size), way: o.map((v, c) => v + d[c] * 0.28), face: d, long: 0.0165 * size, wide: 0.0032 * size, curl: -0.5, kind: DAISY, color: [0.92, 0.90, 0.95] });
    });
    const from = count();
    for (let j = 0; j <= 4; j++) for (let i = 0; i < 8; i++) {
      const [e, b] = [(j / 4) * PI * 0.5, (i / 8) * PI * 2];
      const n = d.map((v, c) => v * cos(e) + (u[c] * cos(b) + w[c] * sin(b)) * sin(e));
      put(middle.map((v, c) => v + n[c] * 0.0048 * size), n, [i, j, HEART, 0], [1.0, 0.55, 0.04, 0], 'head');
    }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
      const [p, q, r, s] = [j * 8 + i, j * 8 + ((i + 1) % 8), (j + 1) * 8 + i, (j + 1) * 8 + ((i + 1) % 8)].map((v) => v + from);
      index.push(p, r, q, q, r, s);
    }
  }
  return { attributes: out, index };
}
