// Turns a distance function into triangles, and feels out how shaded each point is.

import { slope } from './shape.js';

const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const { hypot, max, min } = Math;

/** Surface nets, skipping blocks far from the surface. */
export function mesh(field, low, high, cell) {
  const B = 8;
  const n = low.map((l, i) => Math.ceil((high[i] - l) / cell / B) * B + 1);
  const key = (i, j, k) => (i * n[1] + j) * n[2] + k;
  const at = (i, j, k) => [low[0] + i * cell, low[1] + j * cell, low[2] + k * cell];
  const values = new Map();
  const value = (i, j, k) => {
    const id = key(i, j, k);
    let v = values.get(id);
    if (v === undefined) values.set(id, (v = field(...at(i, j, k))));
    return v;
  };
  const points = [];
  const vertex = new Map();
  const cells = [];
  for (let a = 0; a < n[0] - 1; a += B) for (let b = 0; b < n[1] - 1; b += B) for (let c = 0; c < n[2] - 1; c += B) {
    if (Math.abs(field(...at(a + B / 2, b + B / 2, c + B / 2))) > cell * B * 1.8) continue;
    for (let i = a; i < a + B; i++) for (let j = b; j < b + B; j++) for (let k = c; k < c + B; k++) {
      const v = [];
      let inside = 0;
      for (let q = 0; q < 8; q++) {
        v.push(value(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)));
        if (v[q] < 0) inside++;
      }
      if (!inside || inside === 8) continue;
      let x = 0, y = 0, z = 0, count = 0;
      for (const [p, q] of EDGES) {
        if (v[p] < 0 === v[q] < 0) continue;
        const t = v[p] / (v[p] - v[q]);
        x += (p & 1) + ((q & 1) - (p & 1)) * t;
        y += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t;
        z += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
        count++;
      }
      vertex.set(key(i, j, k), points.length);
      let p = at(i + x / count, j + y / count, k + z / count);
      // Settle exactly onto the surface.
      for (let r = 0; r < 2; r++) {
        const s = slope(field, ...p, cell * 0.3);
        const d = max(-cell / 2, min(cell / 2, field(...p)));
        p = p.map((c, e) => c - s[e] * d);
      }
      points.push(p);
      cells.push([i, j, k]);
    }
  }
  const triangles = [];
  for (const [i, j, k] of cells) {
    const from = value(i, j, k) < 0;
    for (const [ends, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
      if (value(i + ends[0], j + ends[1], k + ends[2]) < 0 === from) continue;
      const quad = [
        vertex.get(key(i, j, k)), vertex.get(key(i - u[0], j - u[1], k - u[2])),
        vertex.get(key(i - u[0] - v[0], j - u[1] - v[1], k - u[2] - v[2])), vertex.get(key(i - v[0], j - v[1], k - v[2])),
      ];
      if (quad.includes(undefined)) continue;
      if (!from) quad.reverse();
      triangles.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
    }
  }
  return { points, triangles };
}

// Shade in the creases, felt out along rays.
const RAYS = Array.from({ length: 14 }, (_, i) => {
  const y = 1 - (i + 0.5) / 14;
  const a = i * 2.399963;
  return [Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)];
});
export function shade(field, p, n, reach) {
  const u = Math.abs(n[0]) < 0.8 ? [0, -n[2], n[1]] : [n[2], 0, -n[0]];
  const l = hypot(...u);
  u.forEach((v, i) => (u[i] = v / l));
  const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  let light = 0, weight = 0;
  for (const [a, b, c] of RAYS) {
    const d = [0, 1, 2].map((i) => u[i] * a + n[i] * b + w[i] * c);
    let clear = 1;
    for (let t = reach * 0.03; t < reach && clear > 0; t *= 1.6) {
      const o = reach * 0.008;
      clear = min(clear, max(0, field(p[0] + n[0] * o + d[0] * t, p[1] + n[1] * o + d[1] * t, p[2] + n[2] * o + d[2] * t)) / (t * 0.4));
    }
    light += clear * b;
    weight += b;
  }
  return light / weight;
}
