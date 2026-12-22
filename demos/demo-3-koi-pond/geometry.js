// The koi's shape, measured in body lengths. Bodies, eyes and whiskers are
// one mesh, the fins another. The vertex shaders wrap both around a spine.

import { Float32BufferAttribute, InstancedBufferGeometry } from 'three';

// [distance from the nose, half width, half height]
const PROFILE = [
  [0, 0, 0], [0.008, 0.021, 0.014], [0.025, 0.036, 0.025], [0.06, 0.057, 0.043], [0.11, 0.077, 0.062], [0.17, 0.094, 0.08],
  [0.25, 0.107, 0.096], [0.36, 0.114, 0.106], [0.48, 0.109, 0.103], [0.6, 0.093, 0.089], [0.72, 0.07, 0.07],
  [0.83, 0.047, 0.052], [0.92, 0.028, 0.041], [1, 0.021, 0.04], [1.04, 0.006, 0.03],
];
const LENGTH = 1.04;
const AROUND = 2; // how far down the sides the mesh goes, in radians from the top
export const FIN = { pectoral: 0, pelvic: 1, dorsal: 2, tail: 3 };

/** Half width and height at `s`, smooth through every point of the profile. */
function outline(s) {
  let i = 1;
  while (i < PROFILE.length - 2 && PROFILE[i][0] < s) i++;
  const [p0, p1, p2, p3] = [PROFILE[Math.max(i - 2, 0)], PROFILE[i - 1], PROFILE[i], PROFILE[Math.min(i + 1, PROFILE.length - 1)]];
  const gap = p2[0] - p1[0];
  const t = Math.min(1, Math.max(0, (s - p1[0]) / gap));
  return [1, 2].map((k) => {
    const m1 = i === 1 ? (p2[k] - p1[k]) * 2 : ((p2[k] - p0[k]) / (p2[0] - p0[0])) * gap;
    const m2 = ((p3[k] - p1[k]) / (p3[0] - p1[0])) * gap;
    const t2 = t * t;
    const t3 = t2 * t;
    return Math.max(0, (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[k] + (t3 - t2) * m2);
  });
}

function builder() {
  const a = [];
  const b = [];
  const index = [];
  return {
    /** Adds a sheet. `vertex(u, v)` gives two lists of four numbers. */
    sheet(columns, rows, vertex) {
      const start = a.length / 4;
      for (let i = 0; i <= columns; i++) {
        for (let j = 0; j <= rows; j++) {
          const [first, second] = vertex(i / columns, j / rows);
          a.push(...first);
          b.push(...second);
          if (i === columns || j === rows) continue;
          const at = start + i * (rows + 1) + j;
          index.push(at, at + 1, at + rows + 1, at + 1, at + rows + 2, at + rows + 1);
        }
      }
    },
    finish() {
      const geometry = new InstancedBufferGeometry();
      geometry.setAttribute('a', new Float32BufferAttribute(a, 4));
      geometry.setAttribute('b', new Float32BufferAttribute(b, 4));
      geometry.setIndex(index);
      return geometry;
    },
  };
}

export function bodyGeometry() {
  // Scales shrink a little where the body narrows. `rows` counts them from the nose.
  const steps = 400;
  const rows = [0];
  for (let i = 1; i <= steps; i++) rows.push(rows[i - 1] + LENGTH / steps / Math.max(outline((i / steps) * LENGTH)[0], 0.05));

  const mesh = builder();
  mesh.sheet(72, 28, (u, v) => {
    const s = LENGTH * u ** 1.5; // finer at the nose
    const [w, h] = outline(s);
    const e = 0.003;
    const [w1, h1] = outline(Math.max(0, s - e));
    const [w2, h2] = outline(Math.min(LENGTH, s + e));
    const span = Math.min(LENGTH, s + e) - Math.max(0, s - e);
    return [[s, (v * 2 - 1) * AROUND, w, h], [(w2 - w1) / span, (h2 - h1) / span, rows[Math.round((s / LENGTH) * steps)], 0]];
  });
  for (const side of [-1, 1]) {
    mesh.sheet(14, 10, (u, v) => {
      const around = u * Math.PI * 2;
      const down = v * Math.PI;
      return [[Math.sin(down) * Math.cos(around), Math.sin(down) * Math.sin(around), Math.cos(down), side], [0, 0, 0, 1]];
    });
    for (const which of [0, 1]) mesh.sheet(8, 1, (u, v) => [[u, v * 2 - 1, which, side], [0, 0, 0, 2]]);
  }
  return mesh.finish();
}

export function finGeometry() {
  const mesh = builder();
  for (const side of [-1, 1]) {
    mesh.sheet(12, 24, (u, v) => [[u, v, FIN.pelvic, side], outline(0.53).concat(0, 0)]);
    mesh.sheet(14, 30, (u, v) => [[u, v, FIN.pectoral, side], outline(0.235).concat(0, 0)]);
  }
  mesh.sheet(20, 30, (u, v) => [[u, v * 2 - 1, FIN.tail, 0], outline(0.98).concat(0, 0)]);
  mesh.sheet(8, 40, (u, v) => [[u, v, FIN.dorsal, 0], outline(0.35 + 0.38 * v).concat(0, 0)]);
  return mesh.finish();
}
