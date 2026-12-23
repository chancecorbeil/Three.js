// Her head: a mesh that sculpt/face.js made, the moves it can make, its lashes, and
// the shape of the skull for hair to lie on.

import { BufferAttribute, BufferGeometry } from 'three';
import url from './face.bin?url';
import { EYE, SKULL } from './skeleton.js';

const { hypot, atan2, acos, floor, min, max, PI } = Math;
/** In the order they are saved. */
export const MOVES = ['blink', 'smile', 'purse', 'brow', 'puff'];

/** Reads a file as one array after another. */
export async function open(from) {
  const response = await fetch(from);
  if (!response.ok) throw new Error(`The fairy could not be loaded (${response.status})`);
  const file = await response.arrayBuffer();
  let at = 0;
  return (Type, count) => {
    const array = new Type(file, at, count);
    at += Math.ceil(array.byteLength / 4) * 4;
    return array;
  };
}

export async function loadFace() {
  const take = await open(url);
  const [count, corners, moves, along, rows, cols] = take(Uint32Array, 6);
  const box = take(Float32Array, 6);
  const scales = [...take(Float32Array, moves)];
  const geometry = new BufferGeometry();
  const packed = take(Uint16Array, count * 3);
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(packed, (v, i) => box[i % 3] + (v / 65535) * (box[(i % 3) + 3] - box[i % 3])), 3));
  geometry.setAttribute('normal', new BufferAttribute(take(Int8Array, count * 4), 4, true));
  geometry.setAttribute('paint', new BufferAttribute(take(Uint8Array, count * 4), 4, true));
  for (const name of MOVES) {
    geometry.setAttribute(name, new BufferAttribute(take(Int8Array, count * 4), 4, true));
    geometry.setAttribute(`${name}Normal`, new BufferAttribute(take(Int8Array, count * 4), 4, true));
  }
  geometry.setIndex(new BufferAttribute(take(Uint16Array, corners), 1));
  const wide = 3 + moves * 3;
  const line = take(Float32Array, 2 * along * wide);
  // Along each lid, outer corner to inner: where it is, and how it moves in a blink
  const lids = [0, 1].map((lid) => Array.from({ length: along }, (_, i) => [...line.subarray((lid * along + i) * wide, (lid * along + i) * wide + 6)]));
  const far = take(Float32Array, rows * cols);
  /** About how far a point is from the skin, below zero inside. */
  const skull = (p) => {
    const q = SKULL.map((m, c) => p[c] - m);
    const l = hypot(...q) || 1e-6;
    const y = min(rows - 1.001, max(0, (acos(q[1] / l) / PI) * rows - 0.5));
    const x = ((atan2(q[2], q[0]) / (PI * 2) + 1) % 1) * cols;
    const [j, i] = [floor(y), floor(x) % cols];
    const [t, s] = [y - j, x - floor(x)];
    const at = (b, a) => far[b * cols + (a % cols)];
    return l - ((at(j, i) * (1 - s) + at(j, i + 1) * s) * (1 - t) + (at(j + 1, i) * (1 - s) + at(j + 1, i + 1) * s) * t);
  };
  return { geometry, scales, lids, skull };
}

/** Fine curved hairs along each lid. */
export function lashes(lids) {
  const out = { position: [3, []], blink: [3, []], way: [3, []], wayShut: [3, []] };
  const index = [];
  const unit = (v) => {
    const l = hypot(...v) || 1;
    return v.map((c) => c / l);
  };
  lids.forEach((line, lower) => {
    const many = lower ? 26 : 46;
    for (const side of [1, -1]) for (let i = 0; i < many; i++) {
      const s = (i + 0.5) / many; // 0 at the outer corner
      const x = s * (line.length - 1) * 0.94;
      const k = floor(x);
      const root = line[k].map((v, c) => v + (line[k + 1][c] - v) * (x - k));
      const jitter = ((i * 0.618) % 1) - 0.5;
      const from = unit(root.slice(0, 3).map((v, c) => v - EYE.at[c]));
      const long = (lower ? 0.013 : 0.026 + 0.026 * (1 - s) ** 1.4) * (1 + jitter * 0.3);
      const up = lower ? -1 : 1;
      const start = out.position[1].length / 3;
      const ROWS = 5;
      for (let j = 0; j <= ROWS; j++) {
        const t = j / ROWS;
        const w = 0.0016 * (1 - t) * (lower ? 0.7 : 1);
        const fan = (0.5 - s) * 0.9 + jitter * 0.25;
        // Out of the lid first, then curling up; the other way when it is shut.
        const lash = (rise) => [from[0] * 0.5 * t + fan * t, rise * (0.25 * t + 0.75 * t * t), 0.85 * t - 0.25 * t * t].map((v) => v * long);
        const [a, b] = [lash(up), lash(lower ? -1 : -0.35)];
        for (const e of [-1, 1]) {
          out.position[1].push(side * root[0], root[1], root[2]);
          out.blink[1].push(side * root[3], root[4], root[5]);
          out.way[1].push(side * (a[0] + e * w), a[1], a[2]);
          out.wayShut[1].push(side * (b[0] + e * w), b[1], b[2]);
        }
      }
      for (let j = 0; j < ROWS; j++) {
        const b = start + j * 2;
        index.push(b, b + 1, b + 3, b, b + 3, b + 2);
      }
    }
  });
  return { attributes: out, index };
}
