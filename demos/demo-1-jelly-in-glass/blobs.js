// Picks a set of blobs that together fill a glass shape.

import { SHAPES } from './container.js';

const FILL = 0.74; // share of the space inside that the jelly takes up
const VARIETY = 0.45; // how much sizes differ
const KINDS = ['ball', 'gumdrop', 'cushion', 'ball', 'pill'];

const REACH = 1.6;
const GRID = 32;

/** Volume inside the shape, and the radius of the largest ball that fits. */
function measure(wall) {
  const cell = (2 * REACH) / GRID;
  const n = [0, 0, 0];
  let inside = 0;
  let deepest = 0;
  for (let i = 0; i < GRID ** 3; i++) {
    const at = (k) => -REACH + (k + 0.5) * cell;
    const d = wall(at(i % GRID), at(Math.floor(i / GRID) % GRID), at(Math.floor(i / GRID ** 2)), n);
    if (d < 0) inside++;
    deepest = Math.min(deepest, d);
  }
  return { volume: inside * cell ** 3, inradius: -deepest };
}

export function createBlobs(shape, count) {
  const wall = SHAPES[shape];
  const { volume, inradius } = measure(wall);

  const sizes = Array.from({ length: count }, () => 1 + (Math.random() - 0.5) * VARIETY);
  const total = sizes.reduce((sum, s) => sum + (4 / 3) * Math.PI * s ** 3, 0);
  const scale = Math.cbrt((FILL * volume) / total);

  // Squeezed a little by a narrow shape, but not too much.
  const radii = sizes.map((size) => Math.min(size * scale, inradius * 1.12));

  // Start points spread through the space: each is the best of many tries.
  const margin = Math.min(inradius * 0.3, scale * 0.8);
  const tries = Math.min(300, Math.ceil(9000 / count));
  const positions = [];
  const n = [0, 0, 0];
  const random = () => (Math.random() * 2 - 1) * REACH;
  while (positions.length < count) {
    let best = null;
    let bestRoom = 0;
    for (let t = 0; t < tries; t++) {
      const x = random(), y = random(), z = random();
      const toWall = -wall(x, y, z, n);
      if (toWall < margin) continue;
      let room = 4 * toWall * toWall;
      for (const q of positions) {
        room = Math.min(room, (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2);
        if (room <= bestRoom) break;
      }
      if (room > bestRoom) {
        bestRoom = room;
        best = [x, y, z];
      }
    }
    if (best) positions.push(best);
  }

  return positions.map((position, i) => ({
    shape: count === 1 ? 'ball' : KINDS[i % KINDS.length],
    radius: radii[i],
    position,
  }));
}
