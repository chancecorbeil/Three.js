// Lily pads, lotus flowers and food: everything that floats. Pads gather in
// loose groups near the edges and leave the middle of the pond open.

import { randomizer } from '../../shared/random.js';

export const MAX_PADS = 30;
const GROUPS = [[-0.86, -0.72], [0.9, 0.78], [-0.98, 0.62], [0.42, 1], [0.99, -0.12]];
const PAD = 0;
const FLOWER = 1;
const PELLET = 2;

export class Lilies {
  constructor(seed) {
    this.seed = seed;
    this.quantity = 0;
    this.items = [];
    this.count = 0;
    /** x, y, turn, radius, then seed, kind, height, size when it opens */
    this.data = new Float32Array((MAX_PADS + 12 + 40) * 8);
  }

  cover(x, y) {
    const random = randomizer(this.seed);
    this.items = [];
    const free = (px, py, radius) => this.items.every((other) => Math.hypot(px - other.x, py - other.y) > radius + other.radius * 0.99);
    for (let i = 0; i < MAX_PADS; i++) {
      const [gx, gy] = GROUPS[i % GROUPS.length];
      const flower = i % 6 === 1;
      const radius = flower ? 0.36 + 0.08 * random() : 0.3 + 0.42 * random() ** 1.4;
      for (let reach = 0.1; reach < 5; reach += 0.04) {
        const angle = random() * Math.PI * 2;
        const px = gx * x + Math.cos(angle) * reach;
        const py = gy * y + Math.sin(angle) * reach;
        if (!free(px, py, radius)) continue;
        this.items.push({ x: px, y: py, radius, turn: random() * 6.283, seed: random(), kind: flower ? FLOWER : PAD, shown: 0 });
        break;
      }
    }
  }

  update(dt, time, food) {
    let at = 0;
    const add = (...values) => {
      this.data.set(values, at * 8);
      at++;
    };
    this.items.forEach((item, i) => {
      item.shown += ((i < this.quantity ? 1 : 0) - item.shown) * (1 - Math.exp(-5 * dt));
      if (item.shown < 0.01) return;
      const sway = (rate, shift) => Math.sin(time * rate + item.seed * shift);
      add(
        item.x + 0.03 * sway(0.31, 40), item.y + 0.03 * sway(0.27, 70), item.turn + 0.06 * sway(0.19, 90),
        item.radius * item.shown, item.seed, item.kind, item.kind === FLOWER ? 0.14 : 0.03, 1,
      );
    });
    for (const pellet of food) {
      if (pellet.age < 0) continue;
      add(pellet.x, pellet.y, pellet.seed * 6, 0.036, pellet.seed, PELLET, 0.02, 1);
    }
    this.count = at;
  }
}
