// Turns the distance functions in shape.js into skin that can bend, and saves it as ../fairy.bin.
// Run with: node demos/demo-6-dandelion-fairy/sculpt/build.js

import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { BONES } from '../skeleton.js';
import { body, hand, head, slope } from './shape.js';

const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const COARSE = Number(process.env.COARSE ?? 1); // above 1 is quicker and rougher, for trying things out
const { hypot, max, min } = Math;

/** Surface nets, skipping blocks far from the surface. */
function mesh(field, low, high, cell) {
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
function shade(field, p, n, reach) {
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

// How far each bone reaches, for sharing the skin between them.
const END = { hips: [0, 0.5, 0], head: [0, 0.98, 0], tipsL: [0.283, 0.539, -0.006], tipsR: [-0.283, 0.539, -0.006], thumbL: [0.258, 0.564, 0.0172], thumbR: [-0.258, 0.564, 0.0172], footL: [0.036, 0.015, 0.075], footR: [-0.036, 0.015, 0.075] };
const THICK = { hips: 0.04, spine: 0.029, chest: 0.044, neck: 0.016, head: 0.07, clavicle: 0.02, arm: 0.011, forearm: 0.0085, hand: 0.0095, fingers: 0.005, tips: 0.005, thumb: 0.005, thigh: 0.024, shin: 0.013, foot: 0.009 };
const bones = BONES.map(([name, , from]) => {
  const child = BONES.find(([, parent]) => parent === name);
  return { name, from, to: END[name] ?? child?.[2] ?? from, thick: THICK[name.replace(/[LR]$/, '')] };
});
bones.find(({ name }) => name === 'chest').to = [0, 0.76, -0.008];
function share([x, y, z], allowed, sharp) {
  const weights = [];
  bones.forEach(({ name, from, to, thick }, i) => {
    if (!allowed(name)) return;
    const u = to.map((v, c) => v - from[c]);
    const q = [x - from[0], y - from[1], z - from[2]];
    const t = max(0, min(1, (q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2 || 1)));
    const d = max(0, hypot(q[0] - u[0] * t, q[1] - u[1] * t, q[2] - u[2] * t) - thick);
    weights.push([i, 1 / (d + sharp) ** 4]);
  });
  const best = weights.sort((a, b) => b[1] - a[1]).slice(0, 4);
  while (best.length < 4) best.push([0, 0]);
  const total = best.reduce((s, [, w]) => s + w, 0);
  return best.map(([i, w]) => [i, w / total]);
}

const side = (x) => (x >= 0 ? 'R' : 'L'); // the side a point is not on
const PIECES = [
  {
    field: body, low: [-0.27, -0.01, -0.09], high: [0.27, 0.83, 0.12], cell: 0.0042, reach: 0.12, sharp: 0.008,
    allowed: ([x]) => (name) => !/hand|finger|tips|thumb|head/.test(name) && !(Math.abs(x) > 0.012 && name.endsWith(side(x))),
  },
  { field: head, low: [-0.14, 0.77, -0.11], high: [0.14, 1.03, 0.11], cell: 0.0023, reach: 0.05, sharp: 0.012, allowed: () => (name) => /neck|head/.test(name) },
  { field: hand, low: [0.19, 0.51, -0.032], high: [0.32, 0.64, 0.032], cell: 0.0013, reach: 0.03, sharp: 0.0025, allowed: () => (name) => /(forearm|hand|fingers|tips|thumb)L/.test(name) },
];

function build({ field, low, high, cell, reach, sharp, allowed }) {
  const buffers = [];
  const save = (array) => {
    buffers.push(new Uint8Array(array.buffer));
    if (array.byteLength % 4) buffers.push(new Uint8Array(4 - (array.byteLength % 4)));
  };
  const { points, triangles } = mesh(field, low, high, cell * COARSE);
  const count = points.length;
  if (count > 65536) throw new Error('Too many points for 16-bit numbers');
  const box = [0, 1, 2].flatMap((c) => [min(...points.map((p) => p[c]))]).concat([0, 1, 2].map((c) => max(...points.map((p) => p[c]))));
  const position = new Uint16Array(count * 3);
  const normal = new Int8Array(count * 4); // and shade
  const bone = new Uint8Array(count * 4);
  const weight = new Uint8Array(count * 4);
  points.forEach((p, i) => {
    const n = slope(field, ...p, cell * 0.35);
    for (let c = 0; c < 3; c++) {
      position[i * 3 + c] = Math.round(((p[c] - box[c]) / (box[c + 3] - box[c])) * 65535);
      normal[i * 4 + c] = Math.round(n[c] * 127);
    }
    normal[i * 4 + 3] = Math.round(shade(field, p, n, reach) * 127);
    let left = 255;
    share(p, allowed(p), sharp).forEach(([b, w], c) => {
      bone[i * 4 + c] = b;
      weight[i * 4 + c] = Math.round(w * 255);
      left -= weight[i * 4 + c];
    });
    weight[i * 4] += left;
  });
  save(new Uint32Array([count, triangles.length]));
  save(new Float32Array(box));
  save(position);
  save(normal);
  save(bone);
  save(weight);
  save(new Uint16Array(triangles));
  console.log(count, 'points,', triangles.length / 3, 'triangles');
  return buffers;
}

// One thread for each piece.
if (isMainThread) {
  const built = await Promise.all(PIECES.map((_, i) => new Promise((done, fail) => {
    new Worker(new URL(import.meta.url), { workerData: i }).on('message', done).on('error', fail);
  })));
  const file = Buffer.concat(built.flat());
  writeFileSync(new URL('../fairy.bin', import.meta.url), file);
  console.log((file.length / 1e6).toFixed(2), 'MB');
} else parentPort.postMessage(build(PIECES[workerData]));
