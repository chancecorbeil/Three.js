// Makes her head from the MakeHuman mesh: mixes the shapes in human.js, gives it elf
// ears and a slim neck, smooths it, and saves it with its moves as ../face.bin.
// Run with: node demos/demo-6-dandelion-fairy/sculpt/face.js <folder of a makehuman checkout>

import { writeFileSync } from 'node:fs';
import { EYE, SKULL } from '../skeleton.js';
import { Human, LOOK, MOVES, smoother } from './human.js';

const { hypot, max, min, sqrt, exp, sin, cos, PI, round, ceil } = Math;
const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const CHIN = 5.65, TALL = 2.115, AXIS = 0.38; // of the source, to bring it to head units: chin at y = 0, crown at y = 1

const human = new Human(process.argv[2] ?? '/tmp/makehuman');
const body = human.groups.body;
const look = human.sum(LOOK);
const moves = Object.values(MOVES).map((recipe) => human.sum(recipe));
const points = human.base.map((p, i) => p.map((v, c) => v + look[i][c])).map(([x, y, z]) => [x / TALL, (y - CHIN) / TALL, (z - AXIS) / TALL]);
moves.forEach((move) => move.forEach((m) => m.forEach((v, c) => (m[c] = v / TALL))));

/** How strongly some targets move each point, from 0 to 1. */
const touched = (names, full) => {
  const out = human.base.map(() => 0);
  for (const name of names) {
    const rows = human.target(name);
    const most = max(...rows.map(([, ...m]) => hypot(...m)));
    for (const [i, ...m] of rows) out[i] = max(out[i], min(1, hypot(...m) / most / full));
  }
  return out;
};
const lips = touched(['mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr'], 0.5);
const ear = touched(['ears/l-ear-wing-incr', 'ears/r-ear-wing-incr'], 0.35);

// Where the eyes are
const lid = [...new Set(human.groups['helper-l-eye'].flat())].map((i) => points[i]);
const eye = [0, 1, 2].map((c) => lid.reduce((s, p) => s + p[c], 0) / lid.length);
const radius = lid.reduce((s, p) => s + hypot(...p.map((v, c) => v - eye[c])), 0) / lid.length;
console.log('EYE', eye.map((v) => +v.toFixed(4)), +radius.toFixed(4), 'in skeleton.js:', EYE.at, EYE.radius);

// Long pointed ears: the top of each is drawn up, out and back.
points.forEach((p, i) => {
  if (!ear[i]) return;
  const t = ear[i] * smooth(0.37, 0.515, p[1]) ** 1.3;
  // Narrow it to a point as it climbs.
  p[2] += (-0.015 - p[2]) * t * 0.6;
  p[0] += Math.sign(p[0]) * 0.075 * t;
  p[1] += 0.125 * t;
  p[2] -= 0.085 * t;
});
// Cheeks that fill with air
moves.push(points.map(([x, y, z]) => {
  const q = [Math.abs(x) - 0.185, y - 0.235, z - 0.25];
  const w = exp(-(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) * 60) * smooth(0.02, 0.1, z);
  return [Math.sign(x) * 0.046 * w, 0.004 * w, 0.030 * w];
}));

// A slim round neck, which thins downwards to slip inside the body's under the choker
const NECK = (y) => 0.113 + 0.017 * smooth(-0.25, 0.1, y);
points.forEach((p, i) => {
  if (ear[i]) return;
  const jaw = 0.03 + 0.30 * smooth(0.44, -0.36, p[2]);
  const w = smooth(0.02, -0.13, p[1] - jaw);
  if (!w) return;
  const axis = 0.0;
  const r = hypot(p[0], p[2] - axis) || 1;
  const k = 1 + (NECK(p[1]) / r - 1) * w;
  p[0] *= k;
  p[2] = axis + (p[2] - axis) * k;
});

// Smooth everything at once: place, paint, and all the moves.
const near = body.filter((face) => face.every((i) => points[i][1] > -0.24));
const wide = 3 + 2 + moves.length * 3;
const all = human.base.map((_, i) => [...points[i], lips[i], ear[i], ...moves.flatMap((m) => m[i])]);
let mesh = smoother(near, all);
// Only the points in use, and no more than 16 bits can count
const used = new Map();
mesh.faces.flat().forEach((i) => used.has(i) || used.set(i, used.size));
const values = [...used.keys()].map((i) => mesh.values[i]);
const triangles = mesh.faces.flatMap((f) => {
  const [a, b, c, d] = f.map((i) => used.get(i));
  return [a, b, c, a, c, d];
});
const count = values.length;
if (values[0].length !== wide || count > 65535) throw new Error('Something is off');

const normals = (at) => {
  const n = values.map(() => [0, 0, 0]);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at[triangles[t + k]]);
    const [u, v] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])];
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let k = 0; k < 3; k++) m.forEach((x, e) => (n[triangles[t + k]][e] += x));
  }
  return n.map((m) => {
    const l = hypot(...m) || 1;
    return m.map((x) => x / l);
  });
};
const rest = values.map((v) => v.slice(0, 3));
const normal = normals(rest);
const move = moves.map((_, k) => values.map((v) => v.slice(5 + k * 3, 8 + k * 3)));
const bent = move.map((m) => normals(rest.map((p, i) => p.map((v, c) => v + m[i][c]))).map((n, i) => n.map((v, c) => v - normal[i][c])));

/** How open each point is to the light, from many shadow pictures. */
function shade() {
  const [S, VIEWS, REACH] = [360, 90, 0.8];
  const light = new Float64Array(count), weight = new Float64Array(count);
  for (let i = 0; i < VIEWS; i++) {
    const y = 1 - (2 * i + 1) / VIEWS;
    const [a, r] = [i * 2.399963, sqrt(1 - y * y)];
    const d = [cos(a) * r, y, sin(a) * r];
    const u = Math.abs(y) < 0.9 ? [d[2] / r, 0, -d[0] / r] : [1, 0, 0];
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const seen = rest.map((p) => {
      const q = [p[0], p[1] - 0.45, p[2] - 0.05];
      const on = (e) => q[0] * e[0] + q[1] * e[1] + q[2] * e[2];
      return [(on(u) / REACH * 0.5 + 0.5) * S, (on(w) / REACH * 0.5 + 0.5) * S, on(d)];
    });
    const depth = new Float32Array(S * S).fill(-9);
    for (let t = 0; t < triangles.length; t += 3) {
      const [A, B, C] = [seen[triangles[t]], seen[triangles[t + 1]], seen[triangles[t + 2]]];
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-9) continue;
      for (let y_ = max(0, ceil(min(A[1], B[1], C[1]))); y_ <= min(S - 1, max(A[1], B[1], C[1])); y_++) for (let x = max(0, ceil(min(A[0], B[0], C[0]))); x <= min(S - 1, max(A[0], B[0], C[0])); x++) {
        const b = ((x - A[0]) * (C[1] - A[1]) - (y_ - A[1]) * (C[0] - A[0])) / area;
        const c = ((B[0] - A[0]) * (y_ - A[1]) - (B[1] - A[1]) * (x - A[0])) / area;
        if (b < 0 || c < 0 || b + c > 1) continue;
        const z = A[2] + (B[2] - A[2]) * b + (C[2] - A[2]) * c;
        if (z > depth[y_ * S + x]) depth[y_ * S + x] = z;
      }
    }
    seen.forEach(([x, y_, z], k) => {
      const facing = normal[k][0] * d[0] + normal[k][1] * d[1] + normal[k][2] * d[2];
      if (facing <= 0.02) return;
      weight[k] += facing;
      if (depth[min(S - 1, max(0, round(y_))) * S + min(S - 1, max(0, round(x)))] < z + 0.012) light[k] += facing;
    });
  }
  return Array.from(light, (l, k) => l / (weight[k] || 1));
}
const open = shade();

// The edges of the lids, outer corner to inner, where lashes grow. Numbers are points of the source.
const LIDS = [
  [14749, 14747, 14746, 14745, 14744, 14742, 14743, 14760, 14761, 14762, 14766],
  [14751, 14752, 14753, 14754, 14755, 14756, 14757, 14758, 14759, 14765, 14770],
];
const edge = LIDS.map((ids) => ids.map((i) => [...points[i], ...moves.flatMap((m) => m[i])]));
const gap = (p, line) => {
  let best = 9;
  for (let k = 0; k + 1 < line.length; k++) {
    const [a, b] = [line[k], line[k + 1]];
    const u = [0, 1, 2].map((c) => b[c] - a[c]);
    const t = min(1, max(0, [0, 1, 2].reduce((s, c) => s + (p[c] - a[c]) * u[c], 0) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2)));
    best = min(best, hypot(...[0, 1, 2].map((c) => p[c] - a[c] - u[c] * t)));
  }
  return best;
};

// The skull as seen from its middle, for combing hair over: how far out the skin is each way.
const [ROWS, COLS, MIDDLE] = [48, 96, SKULL];
const skull = new Float32Array(ROWS * COLS);
{
  const ways = values.map((v, i) => ({ v, i })).filter(({ v, i }) => v[4] < 0.05 && open[i] > 0.25 && v[1] > -0.2).map(({ v }) => {
    const q = MIDDLE.map((m, c) => v[c] - m);
    const l = hypot(...q);
    return [q[0] / l, q[1] / l, q[2] / l, l];
  });
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const [e, a] = [((j + 0.5) / ROWS) * PI, (i / COLS) * PI * 2];
    const d = [sin(e) * cos(a), cos(e), sin(e) * sin(a)];
    let [sum, w] = [0, 1e-30];
    for (const [x, y, z, l] of ways) {
      const k = exp((x * d[0] + y * d[1] + z * d[2] - 1) * 260);
      sum += k * l;
      w += k;
    }
    skull[j * COLS + i] = sum / w;
  }
}

const buffers = [];
const save = (array) => buffers.push(new Uint8Array(array.buffer), new Uint8Array((4 - (array.byteLength % 4)) % 4));
const box = [0, 1, 2].map((c) => min(...rest.map((p) => p[c]))).concat([0, 1, 2].map((c) => max(...rest.map((p) => p[c]))));
const most = move.map((m) => max(...m.flat().map(Math.abs)));
save(new Uint32Array([count, triangles.length, move.length, edge[0].length, ROWS, COLS]));
save(new Float32Array([...box, ...most]));
save(Uint16Array.from(rest.flatMap((p) => p.map((v, c) => round(((v - box[c]) / (box[c + 3] - box[c])) * 65535)))));
save(Int8Array.from(normal.flatMap((n, i) => [...n, open[i]].map((v) => round(v * 127)))));
// Paint: lips, ears, and how near the upper and lower lids' edges are
save(Uint8Array.from(values.flatMap((v) => {
  const p = [Math.abs(v[0]), v[1], v[2]];
  return [v[3], v[4], 1 - min(1, gap(p, edge[0]) / 0.12), 1 - min(1, gap(p, edge[1]) / 0.12)].map((x) => round(min(1, max(0, x)) * 255));
})));
move.forEach((m, k) => {
  save(Int8Array.from(m.flatMap((p) => [...p.map((v) => round((v / most[k]) * 127)), 0])));
  save(Int8Array.from(bent[k].flatMap((n) => [...n.map((v) => round(max(-1, min(1, v / 2)) * 127)), 0])));
});
save(new Uint16Array(triangles));
save(Float32Array.from(edge.flat(2)));
save(skull);
const file = Buffer.concat(buffers);
writeFileSync(new URL('../face.bin', import.meta.url), file);
console.log(count, 'points,', triangles.length / 3, 'triangles,', (file.length / 1e6).toFixed(2), 'MB');
