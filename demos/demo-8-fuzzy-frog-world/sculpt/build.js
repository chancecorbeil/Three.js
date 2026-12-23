// Turns the shapes in shape.js into skins that can bend, and saves them as ../frog.bin and ../cat.bin.
// Run with: node demos/demo-8-fuzzy-frog-world/sculpt/build.js

import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { CAT, CAT_HEAD, FROG, TAIL, TAIL_TIP } from '../skeleton.js';
import { mesh, shade } from './mesher.js';
import { cat, frog, jawShare, mouthShare, slope, smooth } from './shape.js';

const COARSE = Number(process.env.COARSE ?? 1); // above 1 is quicker and rougher, for trying things out
const { abs, hypot, max, min } = Math;

/** Shares a point between the nearest bones. ends: where a bone with no child stops. */
function sharer(list, ends, thick) {
  const bones = list.map(([name, , from]) => ({
    name, from, to: ends[name] ?? list.find(([, parent]) => parent === name)?.[2] ?? from, thick: thick[name.replace(/[LR]$|\d$/, '')] ?? 0.02,
  }));
  return ([x, y, z], allowed, sharp) => {
    const weights = {};
    bones.forEach(({ name, from, to, thick: r }) => {
      if (!allowed(name) || (abs(x) > 0.01 && name.endsWith(x > 0 ? 'R' : 'L'))) return;
      const u = to.map((v, c) => v - from[c]);
      const q = [x - from[0], y - from[1], z - from[2]];
      const t = max(0, min(1, (q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2 || 1)));
      weights[name] = 1 / (max(0, hypot(q[0] - u[0] * t, q[1] - u[1] * t, q[2] - u[2] * t) - r) + sharp) ** 4;
    });
    return weights;
  };
}
/** Makes shares add up to `total`. */
const scaled = (weights, total) => {
  const sum = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(Object.entries(weights).map(([name, w]) => [name, (w / sum) * total]));
};

const mirror = (ends) => Object.fromEntries(Object.entries(ends).flatMap(([name, [x, y, z]]) => (name.endsWith('L') ? [[name, [x, y, z]], [name.replace(/L$/, 'R'), [-x, y, z]]] : [[name, [x, y, z]]])));
const frogShare = sharer(FROG, mirror({ body: [0, 0.29, -0.36], head: [0, 0.32, 0.3], handL: [0.47, 0.018, 0.29], toesL: [1.06, 0.235, -0.4] }), {
  body: 0.17, head: 0.15, arm: 0.05, forearm: 0.04, hand: 0.03, thigh: 0.085, shin: 0.05, foot: 0.032, toes: 0.03,
});
const catShare = sharer(CAT, mirror({ hips: [0, 0.22, -0.4], spine: [0, 0.25, 0.1], chest: [0, 0.26, 0.32], neck: [0, 0.47, 0.38], armL: [0.13, 0.07, 0.36], pawL: [0.1, 0.05, 0.74], [`tail${TAIL - 1}`]: TAIL_TIP }), {
  hips: 0.18, spine: 0.17, chest: 0.16, neck: 0.11, arm: 0.07, forearm: 0.05, paw: 0.05, tail: 0.04,
});

const PIECES = [
  {
    file: 'frog', bones: FROG, field: frog, low: [-1.18, -0.03, -0.78], high: [1.18, 0.62, 0.56], cell: 0.0135, reach: 0.25,
    paint: mouthShare,
    share: (p) => {
      const s = abs(p[0]);
      const elbow = hypot(s - 0.36, p[1] - 0.17, p[2] - 0.03);
      const jaw = jawShare(...p) * smooth(0.32, 0.3, s) * smooth(0.10, 0.14, elbow);
      const side = p[0] > 0 ? 'L' : 'R';
      // Fingers and toes stay with their own hand or foot.
      const hand = s > 0.3 && p[2] > 0 ? smooth(0.075, 0.035, p[1]) : 0;
      const toes = smooth(0.85, 0.91, s + max(0, p[2] + 0.56) * 0.3);
      const rest = { ...scaled(frogShare(p, (name) => name !== 'jaw', 0.014), (1 - jaw) * (1 - max(hand, toes))), jaw };
      const own = hand > toes ? `hand${side}` : `toes${side}`;
      rest[own] = (rest[own] ?? 0) + max(hand, toes) * (1 - jaw);
      return rest;
    },
  },
  {
    file: 'cat', bones: CAT, field: cat, low: [-0.32, -0.02, -1.39], high: [0.32, 0.84, 0.8], cell: 0.0088, reach: 0.2,
    paint: () => 0,
    share: (p) => {
      const h = p.map((v, i) => (v - CAT_HEAD.at[i]) / CAT_HEAD.size);
      const head = smooth(-0.95, -0.55, h[1] + max(0, h[2]) * 0.55) * smooth(-1.4, -1.1, h[2]);
      const ear = smooth(0.75, 1.0, h[1]) * smooth(0.35, 0.5, abs(h[0]));
      const rest = scaled(catShare(p, (name) => !/head|ear/.test(name) && (!name.startsWith('tail') || p[2] < -0.42), 0.014), 1 - head);
      return { ...rest, head: head * (1 - ear), [p[0] > 0 ? 'earL' : 'earR']: head * ear };
    },
  },
];

function build({ bones, field, low, high, cell, reach, paint, share }) {
  const buffers = [];
  const save = (array) => {
    buffers.push(new Uint8Array(array.buffer));
    if (array.byteLength % 4) buffers.push(new Uint8Array(4 - (array.byteLength % 4)));
  };
  const { points, triangles } = mesh(field, low, high, cell * COARSE);
  const count = points.length;
  if (count > 65536) throw new Error('Too many points for 16-bit numbers');
  const box = [0, 1, 2].map((c) => min(...points.map((p) => p[c]))).concat([0, 1, 2].map((c) => max(...points.map((p) => p[c]))));
  const position = new Uint16Array(count * 4); // and paint
  const normal = new Int8Array(count * 4); // and shade
  const bone = new Uint8Array(count * 4);
  const weight = new Uint8Array(count * 4);
  const index = Object.fromEntries(bones.map(([name], i) => [name, i]));
  points.forEach((p, i) => {
    const n = slope(field, ...p, cell * 0.35);
    for (let c = 0; c < 3; c++) {
      position[i * 4 + c] = Math.round(((p[c] - box[c]) / (box[c + 3] - box[c])) * 65535);
      normal[i * 4 + c] = Math.round(n[c] * 127);
    }
    position[i * 4 + 3] = Math.round(paint(...p) * 65535);
    normal[i * 4 + 3] = Math.round(max(0, min(1, shade(field, p, n, reach))) * 127);
    const best = Object.entries(share(p)).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = best.reduce((s, [, w]) => s + w, 0);
    let left = 255;
    best.forEach(([name, w], c) => {
      bone[i * 4 + c] = index[name];
      weight[i * 4 + c] = Math.round((w / total) * 255);
      left -= weight[i * 4 + c];
    });
    weight[i * 4] += left;
  });
  save(new Uint32Array([count, triangles.length]));
  save(new Float32Array(box));
  for (const array of [position, normal, bone, weight, new Uint16Array(triangles)]) save(array);
  console.log(count, 'points,', triangles.length / 3, 'triangles');
  return buffers;
}

// One thread for each animal.
if (isMainThread) {
  await Promise.all(PIECES.map(({ file }, i) => new Promise((done, fail) => {
    new Worker(new URL(import.meta.url), { workerData: i }).on('error', fail).on('message', (built) => {
      writeFileSync(new URL(`../${file}.bin`, import.meta.url), Buffer.concat(built));
      done();
    });
  })));
} else parentPort.postMessage(build(PIECES[workerData]));
