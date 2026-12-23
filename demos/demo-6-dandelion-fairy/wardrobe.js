// What the fairy wears, all of it cut from the meadow: a skirt of dandelion
// petals, leaves at the collar and shoulders, vines, and a crown of daisies.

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

export const [PETAL, LEAF, VINE, DAISY, HEART] = [0, 1, 2, 3, 4];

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
    const rows = 7;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const a = curl * t;
      const reach = curl ? [sin(a) / curl, (1 - cos(a)) / curl] : [t, 0];
      const w = wide * (kind === LEAF ? 1.12 * sin(PI * (0.07 + t * 0.93) ** 0.72) + 0.015 : kind === DAISY ? 0.55 + 0.55 * sin(t * PI * 0.8) : 0.5 + 0.62 * t ** 0.6);
      for (const u of [-1, 0, 1]) {
        const cup = Math.abs(u) * w * 0.42;
        const p = at.map((v, c) => v + d[c] * reach[0] * long + f[c] * (reach[1] * long + cup) + s[c] * u * w);
        const n = unit(f.map((v, c) => v * cos(a) - d[c] * sin(a) - s[c] * u * 0.4));
        put(p, n, [u, t, kind, seed], [...color, sway * t ** 1.6], bone);
      }
    }
    for (let j = 0; j < rows; j++) for (const c of [0, 1]) {
      const b = from + j * 3 + c;
      index.push(b, b + 1, b + 4, b, b + 4, b + 3);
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
          put(q.map((v, c) => v + normal[c] * thick * 0.7), normal, [cos(b), (i / n) * 30, VINE, 0.5], [...color, 0], bone);
        }
      });
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const [a, b, c, d] = [i * m + j, i * m + ((j + 1) % m), ((i + 1) % n) * m + j, ((i + 1) % n) * m + ((j + 1) % m)].map((v) => v + from);
        index.push(a, c, b, b, c, d);
      }
    }
  };
  const ring = (n, act) => Array.from({ length: n }, (_, i) => act((i / n) * PI * 2, i));

  // Skirt: rows of petals, longest underneath, with a few leaves over the top.
  const GOLD = [1.0, 0.60, 0.05], AMBER = [0.95, 0.40, 0.02], LIME = [0.10, 0.26, 0.05], MOSS = [0.055, 0.17, 0.05];
  for (const [n, y, tilt, long, wide, color, curl, kind] of [
    [30, 0.572, 1.17, 0.195, 0.0125, AMBER, -0.35, PETAL], [30, 0.576, 1.0, 0.185, 0.0125, mix(AMBER, GOLD, 0.6), -0.45, PETAL],
    [28, 0.580, 0.80, 0.165, 0.0125, GOLD, -0.6, PETAL], [22, 0.584, 0.58, 0.125, 0.0115, mix(GOLD, [1, 0.85, 0.3], 0.5), -0.75, PETAL],
    [13, 0.588, 0.72, 0.082, 0.0145, LIME, -0.9, LEAF],
  ]) {
    ring(n, (a, i) => {
      const jitter = (random() - 0.5) * 0.16;
      const b = a + jitter + y * 40 + (i % 2) * 0.03;
      const out_ = [cos(b), 0, sin(b)];
      const t = tilt + (random() - 0.5) * 0.14;
      const way = [out_[0] * cos(t), -sin(t), out_[2] * cos(t)];
      blade({ bone: 'hips', at: [cos(b) * 0.0425, y, sin(b) * 0.0335 - 0.002], way, face: [out_[0] * sin(t), cos(t), out_[2] * sin(t)], long: long * (0.88 + random() * 0.24), wide, curl: curl * -0.5 - 0.2 * random(), kind, color, sway: 1 });
    });
  }
  cord('hips', ring(56, (a) => [cos(a) * 0.0435, 0.591 + sin(a * 2) * 0.002, sin(a) * 0.0345 - 0.002]), 0.0034, [0.16, 0.12, 0.05], 9);

  // Collar
  for (const [n, tilt, long, wide, color, kind] of [[15, 0.12, 0.050, 0.0105, MOSS, LEAF], [20, 0.42, 0.040, 0.0062, GOLD, PETAL], [16, 0.75, 0.030, 0.0055, mix(GOLD, [1, 0.85, 0.3], 0.5), PETAL]]) {
    ring(n, (a) => {
      const b = a + (random() - 0.5) * 0.12 + tilt;
      blade({ bone: 'chest', at: [cos(b) * 0.0265, 0.784 + tilt * 0.004, sin(b) * 0.0255 - 0.012], way: [cos(b) * cos(tilt), sin(tilt) - 0.15, sin(b) * cos(tilt)], face: [-cos(b) * 0.3, 1, -sin(b) * 0.3], long, wide, curl: kind === LEAF ? -0.9 : -0.3, kind, color, sway: 0.12 });
    });
  }
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    // Shoulders
    for (let i = 0; i < 6; i++) {
      const a = (i / 5 - 0.5) * 2.5;
      const top = [s * 0.707, 0.707, 0];
      const round = [top[0] * cos(a), top[1] * cos(a), sin(a)];
      blade({ bone: `arm${side}`, at: [s * 0.068 + round[0] * 0.016, 0.764 + round[1] * 0.017, -0.01 + round[2] * 0.017], way: [s * 0.75 + round[0] * 0.35, -0.55 + round[1] * 0.35, round[2] * 0.45], face: round, long: 0.062 - Math.abs(a) * 0.012, wide: 0.0155, curl: -0.7, kind: LEAF, color: i % 2 ? LIME : MOSS, sway: 0.1 });
    }
    // Vines at the wrists
    const [f, h] = [JOINT[`forearm${side}`], JOINT[`hand${side}`]];
    const d = unit(h.map((v, c) => v - f[c]));
    const [u, w] = [unit(cross(d, [0, 0, 1])), [0, 0, 1]];
    for (const back of [0.045, 0.036]) {
      const c = h.map((v, e) => v - d[e] * back);
      cord(`forearm${side}`, ring(26, (a) => c.map((v, e) => v + (u[e] * cos(a) + w[e] * sin(a)) * 0.0118 + d[e] * sin(a) * 0.003)), 0.0016, [0.10, 0.15, 0.05], 5);
    }
    ring(6, (a) => {
      const o = u.map((v, e) => v * cos(a) + w[e] * sin(a));
      blade({ bone: `forearm${side}`, at: h.map((v, e) => v - d[e] * 0.041 + o[e] * 0.0115), way: d.map((v, e) => -v * 0.9 + o[e] * 0.55), face: o, long: 0.024, wide: 0.0058, curl: -0.6, kind: LEAF, color: LIME });
    });
    // Leaves folded over the tops of the slippers
    ring(9, (a) => {
      const o = [cos(a), 0, sin(a)];
      blade({ bone: `shin${side}`, at: [s * 0.04 + o[0] * 0.0105, 0.078, -0.006 + o[2] * 0.0105], way: [o[0] * 0.75, 0.65, o[2] * 0.75], face: [-o[0], 0.6, -o[2]], long: 0.034, wide: 0.0078, curl: -1.3, kind: LEAF, color: MOSS });
    });
    cord(`shin${side}`, ring(24, (a) => [s * 0.04 + cos(a) * 0.0118, 0.078, -0.006 + sin(a) * 0.0118]), 0.0016, [0.16, 0.12, 0.05], 5);
  }

  // Crown: march out from the middle of the head to find where hair will be.
  const rest = (a, up) => {
    const d = unit([cos(a), up, sin(a)]);
    let t = 0.2;
    while (t < 0.8 && head(...headToWorld([d[0] * t, 0.66 + d[1] * t, -0.05 + d[2] * t]), false) < 0) t += 0.005;
    t += 0.075;
    return { at: headToWorld([d[0] * t, 0.66 + d[1] * t, -0.05 + d[2] * t]), d };
  };
  const height = (a) => 0.36 + 0.12 * sin(a);
  cord('head', ring(70, (a) => rest(a, height(a)).at), 0.0026, [0.09, 0.13, 0.05], 11);
  ring(26, (a, i) => {
    const { at, d } = rest(a, height(a));
    const run = [-sin(a), 0, cos(a)];
    blade({ bone: 'head', at, way: run.map((v, c) => v * 0.8 + d[c] * 0.5 + (c === 1 ? (i % 2 ? 0.7 : -0.35) : 0)), face: d, long: 0.030 + random() * 0.012, wide: 0.0072, curl: -0.5, kind: LEAF, color: i % 3 ? MOSS : LIME, sway: 0.05 });
  });
  for (const [a, size] of [[0.35, 0.8], [0.85, 1.1], [1.32, 0.85], [1.85, 1.25], [2.4, 0.9], [2.95, 1.1], [3.7, 0.8], [4.5, 1], [5.4, 0.9]]) {
    const { at, d } = rest(a, height(a) + 0.02);
    const u = unit(cross(d, [0, 1, 0]));
    const w = cross(u, d);
    const middle = at.map((v, c) => v + d[c] * 0.004);
    ring(11, (b) => {
      const o = u.map((v, c) => v * cos(b) + w[c] * sin(b));
      blade({ bone: 'head', at: middle.map((v, c) => v + o[c] * 0.002 * size), way: o.map((v, c) => v + d[c] * 0.28), face: d, long: 0.0165 * size, wide: 0.0036 * size, curl: -0.5, kind: DAISY, color: [0.92, 0.90, 0.95] });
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
