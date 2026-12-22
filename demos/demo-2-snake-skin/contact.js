// Makes the snakes push each other aside, so bodies rest against one another
// instead of running through each other.
//
// Each strand is a string of balls. The weave says where every ball would like
// to be. Balls that overlap push apart, the push is spread along the strand so
// the body bends smoothly, and it fades away once nothing is in the way.

export const GIRTH = 0.49; // half the width of a body
export const FLATNESS = 0.62; // its height as a share of its width
const SOFT = 0.9; // bodies may press into each other a little
const CELL = 1; // size of the squares used to find neighbours
const MAX_SIDE = 0.42; // furthest a push may move a body
const MAX_LIFT = 0.6;
const LEVEL = 0.25; // how strongly a body flattens out its own height

/** Rough share of full thickness at distance d behind the nose. The exact shape is in shaders.js. */
function thickness(d, body) {
  if (d < 0 || d > body) return 0;
  const front = d < 0.2 ? 0.6 : d < 1.5 ? 0.95 : 0.8 + 0.2 * Math.min(1, Math.max(0, (d - 2) / 2));
  return front * Math.min(1, ((body - d) / Math.min(3.6, body * 0.32)) ** 0.7);
}

export class Contact {
  /** `strands` each have `count` balls, starting at index `first`. */
  constructor(strands, halfWidth, halfHeight) {
    this.strands = strands;
    const last = strands[strands.length - 1];
    const total = last.first + last.count;
    this.total = total;
    this.position = new Float32Array(total * 3);
    this.wanted = new Float32Array(total * 3);
    this.push = new Float32Array(total * 3);
    this.shown = new Float32Array(total * 3); // the push, eased so bodies never jerk
    this.change = new Float32Array(total * 3);
    this.touches = new Uint8Array(total);
    this.radius = new Float32Array(total);
    this.owner = new Uint16Array(total);
    strands.forEach(({ first, count }, i) => this.owner.fill(i, first, first + count));

    this.halfWidth = halfWidth + 2;
    this.halfHeight = halfHeight + 2;
    this.columns = Math.ceil((this.halfWidth * 2) / CELL);
    this.rows = Math.ceil((this.halfHeight * 2) / CELL);
    this.heads = new Int32Array(this.columns * this.rows);
    this.next = new Int32Array(total);
  }

  /** How thick each ball is now, given what part of which snake is there. */
  measure() {
    for (const { first, count, start, reach, loop } of this.strands) {
      for (let i = 0; i < count; i++) {
        let behind = (loop.head - start - reach[i]) % loop.length;
        if (behind < 0) behind += loop.length;
        this.radius[first + i] = GIRTH * SOFT * thickness(behind % loop.period, loop.body);
      }
    }
  }

  /** Moves the shown push towards the worked-out one. */
  ease(amount) {
    for (let i = 0; i < this.shown.length; i++) this.shown[i] += (this.push[i] - this.shown[i]) * amount;
  }

  /** One round of pushing. `above(a, b, i, j)` is 1 if strand a belongs above b there, -1 if below, and between while they swap. */
  relax(above, fade) {
    const { position, wanted, push, change, touches, radius, owner, heads, next, columns, rows, total, strands } = this;
    heads.fill(-1);
    change.fill(0);
    touches.fill(0);
    for (let i = 0; i < total; i++) {
      const o = i * 3;
      for (let k = 0; k < 3; k++) position[o + k] = wanted[o + k] + push[o + k];
    }
    for (let i = 0; i < total; i++) {
      const r = radius[i];
      if (r === 0) continue;
      const o = i * 3;
      const x = position[o];
      const y = position[o + 1];
      const z = position[o + 2];
      const cx = Math.floor((x + this.halfWidth) / CELL);
      const cy = Math.floor((y + this.halfHeight) / CELL);
      if (cx < 0 || cy < 0 || cx >= columns || cy >= rows) continue;
      for (let gy = Math.max(cy - 1, 0); gy <= Math.min(cy + 1, rows - 1); gy++) {
        for (let gx = Math.max(cx - 1, 0); gx <= Math.min(cx + 1, columns - 1); gx++) {
          for (let j = heads[gy * columns + gx]; j >= 0; j = next[j]) {
            if (owner[j] === owner[i]) continue;
            const q = j * 3;
            const dx = x - position[q];
            const dy = y - position[q + 1];
            const room = r + radius[j];
            const flat = dx * dx + dy * dy;
            if (flat >= room * room) continue;
            // Bodies are flatter than they are wide, so stretch the height to compare.
            let dz = (z - position[q + 2]) / FLATNESS;
            const order = above(strands[owner[i]], strands[owner[j]], i, j);
            if (Math.abs(order) > 0.3) {
              const side = Math.sign(order);
              dz = side * Math.max(side * dz, 0.25 * Math.abs(order));
            }
            const distance = Math.sqrt(flat + dz * dz) + 1e-6;
            if (distance >= room) continue;
            const amount = (0.5 * (room - distance)) / distance;
            change[o] += dx * amount;
            change[o + 1] += dy * amount;
            change[o + 2] += dz * amount * FLATNESS;
            change[q] -= dx * amount;
            change[q + 1] -= dy * amount;
            change[q + 2] -= dz * amount * FLATNESS;
            touches[i]++;
            touches[j]++;
          }
        }
      }
      const cell = cy * columns + cx;
      next[i] = heads[cell];
      heads[cell] = i;
    }

    for (let i = 0; i < total; i++) {
      const share = touches[i] ? 1.4 / (touches[i] + 1) : 0;
      const o = i * 3;
      for (let k = 0; k < 3; k++) push[o + k] = push[o + k] * fade + change[o + k] * share;
      const side = Math.hypot(push[o], push[o + 1]);
      if (side > MAX_SIDE) {
        push[o] *= MAX_SIDE / side;
        push[o + 1] *= MAX_SIDE / side;
      }
      push[o + 2] = Math.min(MAX_LIFT, Math.max(-MAX_LIFT, push[o + 2]));
    }
    for (const { first, count } of strands) {
      // Pull each body's height level, so it only dips or climbs where another
      // snake makes it, and in a gentle curve.
      let last = wanted[first * 3 + 2] + push[first * 3 + 2];
      for (let i = 1; i < count - 1; i++) {
        const o = (first + i) * 3 + 2;
        const here = wanted[o] + push[o];
        push[o] += LEVEL * (0.5 * (last + wanted[o + 3] + push[o + 3]) - here);
        last = here;
      }
      // Spread sideways pushes along the strand: bodies are stiff.
      for (let k = 0; k < 2; k++) {
        let before = push[first * 3 + k];
        for (let i = 1; i < count - 1; i++) {
          const o = (first + i) * 3 + k;
          const here = push[o];
          push[o] = 0.5 * here + 0.25 * (before + push[o + 3]);
          before = here;
        }
      }
    }
  }
}
