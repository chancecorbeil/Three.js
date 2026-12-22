// Where the snakes are. They travel along the rows and columns of a bent grid
// (see slithers.js), passing over or under each other at every crossing.
//
// A row or column is a "strand". Each snake owns a list of strands and goes
// round them forever, changing from one to the next out of sight. Its body is
// nearly as long as the whole round, so every strand stays full of snake.

import { DataTexture, FloatType, RGBAFormat } from 'three';
import { Contact, FLATNESS, GIRTH } from './contact.js';
import { randomizer } from '../../shared/random.js';
import { SLITHERS } from './slithers.js';

export const MAX_SNAKES = 50;
export const RINGS = 176; // points along each strand
const TILT = 0.42; // radians the whole grid is turned by
const LIFT = 0.3; // height a snake passing over aims for, and depth of one passing under
const BALLS = 4; // per unit of strand, for contact.js
const GAP = 1.35; // between a tail and the next head, longer than LOOK_AHEAD so the tail is clear
const MARGIN = 0.8; // how far past the view strands must reach
const HEAD_MARGIN = 2.3; // and at the end they leave by, so the head is out too
const LOOK_AHEAD = 1.25; // how early a head picks over or under
const MORPH = 1.6; // seconds from one slither to another

const cosT = Math.cos(TILT);
const sinT = Math.sin(TILT);
const mod = (a, b) => ((a % b) + b) % b;

const texture = (width, height) => new DataTexture(new Float32Array(width * height * 4), width, height, RGBAFormat, FloatType);

export class Weave {
  constructor(seed) {
    this.seed = seed;
    this.time = 0;
    this.weights = SLITHERS.map((_, i) => (i === 0 ? 1 : 0));
    this.slither = 0;
    this.quantity = 1;
    this.loops = [];
    this.heads = texture(MAX_SNAKES, 1); // strand, distance along it, body length, tongue
    this.point = [0, 0];
  }

  /** Lays out strands to cover a view reaching `halfWidth` and `halfHeight` from the middle. */
  cover(halfWidth, halfHeight) {
    const random = randomizer(this.seed);
    const reach = Math.ceil(Math.hypot(halfWidth, halfHeight) + 4);
    const strands = [];
    for (const row of [true, false]) {
      for (let line = -reach; line <= reach; line++) {
        const [low, high] = this.#visibleRange(row, line, reach, halfWidth + MARGIN, halfHeight + MARGIN);
        if (low > high) continue;
        const direction = random() < 0.5 ? 1 : -1;
        const from = direction > 0 ? low : high;
        const to = direction > 0 ? high + HEAD_MARGIN : low - HEAD_MARGIN;
        const count = Math.ceil(Math.abs(to - from) * BALLS) + 1;
        const step = (to - from) / (count - 1);
        const strand = { row, line, from, to, step, count };
        strand.length = this.#longest(strand);
        strand.reach = new Float32Array(count); // distance to each ball
        strand.along = new Float32Array(RINGS);
        strands.push(strand);
      }
    }
    // Middle strands first, since that is where the first heads should be.
    this.strands = strands.sort((a, b) => Math.abs(a.line) - Math.abs(b.line));
    strands.forEach((strand, i) => (strand.first = i === 0 ? 0 : strands[i - 1].first + strands[i - 1].count));
    this.contact = new Contact(strands, halfWidth, halfHeight);
    this.reach = reach + 4;
    this.side = this.reach * 2 + 1;
    this.#weaveCrossings(random);

    this.paths?.dispose();
    this.table?.dispose();
    this.paths = texture(RINGS, strands.length); // x, y, z
    this.table = texture(2, strands.length); // which part of which snake is where, see #writePaths
    this.setQuantity(this.quantity);
  }

  /** The part of a strand that any slither could bring into view. */
  #visibleRange(row, line, reach, halfWidth, halfHeight) {
    let low = Infinity;
    let high = -Infinity;
    for (let mode = 0; mode < SLITHERS.length; mode++) {
      const weights = SLITHERS.map((_, i) => (i === mode ? 1 : 0));
      for (let along = -reach; along <= reach; along += 0.5) {
        for (let t = 0; t < 6.28; t += 1.57) {
          const [x, y] = this.#bend(row ? along : line, row ? line : along, t, weights);
          if (Math.abs(x) > halfWidth || Math.abs(y) > halfHeight) continue;
          low = Math.min(low, along);
          high = Math.max(high, along);
        }
      }
    }
    return [low, high];
  }

  /** The most room any slither needs for a strand. */
  #longest({ row, line, from, step, count }) {
    let longest = 0;
    for (let mode = 0; mode < SLITHERS.length; mode++) {
      const weights = SLITHERS.map((_, i) => (i === mode ? 1 : 0));
      for (let t = 0; t < 6.28; t += 1.57) {
        let length = 0;
        let [px, py] = [0, 0];
        for (let i = 0; i < count; i++) {
          const a = from + step * i;
          const [x, y] = this.#bend(row ? a : line, row ? line : a, t, weights);
          if (i > 0) length += Math.hypot(x - px, y - py);
          px = x;
          py = y;
        }
        longest = Math.max(longest, length);
      }
    }
    return longest * 1.03;
  }

  #bend(u, v, t, weights) {
    const out = this.point;
    out[0] = out[1] = 0;
    let x = u;
    let y = v;
    for (let i = 0; i < weights.length; i++) {
      if (weights[i] === 0) continue;
      out[0] = out[1] = 0;
      SLITHERS[i].shift(u, v, t, out);
      x += out[0] * weights[i];
      y += out[1] * weights[i];
    }
    out[0] = cosT * x - sinT * y;
    out[1] = sinT * x + cosT * y;
    return out;
  }

  /** Picks which snake is on top at each crossing: 1 for the row, -1 for the column, at most three in a line. */
  #weaveCrossings(random) {
    const { side } = this;
    this.over = new Float32Array(side * side);
    for (let i = 0; i < side; i++) {
      for (let j = 0; j < side; j++) {
        const run = (step, value) => [1, 2, 3].every((n) => this.over[i * side + j - n * step] === value);
        let value = random() < 0.5 ? 1 : -1;
        if (i > 2 && run(side, 1)) value = -1;
        if (j > 2 && run(1, -1)) value = 1;
        this.over[i * side + j] = value;
      }
    }
    this.target = this.over.slice();
    this.speed = new Float32Array(side * side);
  }

  #crossing(strand, along) {
    const a = Math.min(this.reach, Math.max(-this.reach, along)) + this.reach;
    const b = strand.line + this.reach;
    return strand.row ? a * this.side + b : b * this.side + a;
  }

  /** Shares the strands out between this many snakes. */
  setQuantity(quantity) {
    this.quantity = quantity;
    const random = randomizer(this.seed + 7);
    const { strands } = this;
    const count = Math.min(quantity, strands.length);
    this.loops = Array.from({ length: count }, () => ({ strands: [], length: 0, snakes: 1 }));
    strands.forEach((strand, i) => {
      const loop = this.loops[i % count];
      strand.loop = loop;
      strand.offset = loop.length;
      loop.length += strand.length;
      loop.strands.push(i);
    });
    // More snakes than strands: they follow each other, longest strands first.
    const roomiest = [...this.loops];
    for (let extra = quantity - count; extra > 0; extra--) {
      roomiest.sort((a, b) => b.length / (b.snakes + 1) - a.length / (a.snakes + 1));
      roomiest[0].snakes++;
    }

    let first = 0;
    this.snakes = [];
    for (const loop of this.loops) {
      loop.first = first;
      loop.period = loop.length / loop.snakes;
      loop.body = loop.period - GAP;
      loop.speed = 0.5 + 0.3 * random();
      loop.head = strands[loop.strands[0]].length * (0.3 + 0.35 * random());
      for (let i = 0; i < loop.snakes; i++) this.snakes.push({ loop, order: i, streak: 0, decided: null });
      first += loop.snakes;
    }
    this.#bendStrands();
    this.#measure();
    this.#moveHeads(true);
    this.over.set(this.target);
    this.speed.fill(0);
    this.#settle(50);
    this.#measure();
    this.#writePaths();
    this.#moveHeads(false);
  }

  update(elapsed) {
    this.time += elapsed;
    this.weights = this.weights.map((weight, i) => {
      const goal = i === this.slither ? 1 : 0;
      return weight + Math.sign(goal - weight) * Math.min(Math.abs(goal - weight), elapsed / MORPH);
    });
    for (const loop of this.loops) loop.head = mod(loop.head + loop.speed * elapsed, loop.length);
    // Crossings swap over like a soft spring, starting and stopping gently.
    for (let i = 0; i < this.over.length; i++) {
      this.speed[i] += ((this.target[i] - this.over[i]) * 20 - this.speed[i] * 9) * elapsed;
      this.over[i] += this.speed[i] * elapsed;
    }
    this.#bendStrands();
    this.#measure();
    this.contact.relax(this.#above, Math.exp(-1.8 * elapsed));
    this.contact.ease(1 - Math.exp(-12 * elapsed));
    this.#measure();
    this.#writePaths();
    this.#moveHeads(false);
  }

  /** Where each strand would run if nothing were in its way. */
  #bendStrands() {
    const total = this.weights.reduce((sum, weight) => sum + smooth(weight), 0);
    const weights = this.weights.map((weight) => smooth(weight) / total);
    const t = this.time * 0.07;
    const { wanted } = this.contact;
    for (const strand of this.strands) {
      const { row, line, from, step, first, count } = strand;
      const sign = row ? LIFT : -LIFT;
      for (let i = 0; i < count; i++) {
        const a = from + step * i;
        const [x, y] = this.#bend(row ? a : line, row ? line : a, t, weights);
        const cell = Math.floor(a);
        const before = this.over[this.#crossing(strand, cell)];
        const after = this.over[this.#crossing(strand, cell + 1)];
        const o = (first + i) * 3;
        wanted[o] = x;
        wanted[o + 1] = y;
        wanted[o + 2] = sign * (before + (after - before) * smooth(a - cell));
      }
    }
  }

  /** Which of two crossing strands belongs on top where these two balls are. */
  #above = (a, b, i, j) => {
    if (a.row === b.row) return 0;
    const alongA = a.from + a.step * (i - a.first);
    const alongB = b.from + b.step * (j - b.first);
    if (Math.abs(alongA - b.line) > 0.8 || Math.abs(alongB - a.line) > 0.8) return 0;
    const side = this.over[this.#crossing(a, b.line)];
    return a.row ? side : -side;
  };

  #settle(rounds) {
    this.#bendStrands();
    this.#measure();
    for (let i = 0; i < rounds; i++) this.contact.relax(this.#above, 0.97);
    this.contact.ease(1);
  }

  /** Real distances along each strand, so that nothing is ever stretched. */
  #measure() {
    const { wanted, shown } = this.contact;
    for (const strand of this.strands) {
      const { first, count, reach, length } = strand;
      const place = (i, k) => wanted[(first + i) * 3 + k] + shown[(first + i) * 3 + k];
      for (let i = 1; i < count; i++) {
        reach[i] = reach[i - 1] + Math.hypot(place(i, 0) - place(i - 1, 0), place(i, 1) - place(i - 1, 1));
      }
      // Held at the middle: any difference in length is taken up out of sight.
      strand.now = reach[count - 1];
      strand.start = strand.offset + (length - strand.now) / 2;
    }
    this.contact.measure();
  }

  /** Turns the balls into evenly spaced points on a smooth curve. */
  #writePaths() {
    const data = this.paths.image.data;
    const table = this.table.image.data;
    const { wanted, shown } = this.contact;
    this.strands.forEach((strand, index) => {
      const { first, count, reach, from, step, along, now, start, loop } = strand;
      let segment = 0;
      for (let i = 0; i < RINGS; i++) {
        const goal = (now * i) / (RINGS - 1);
        while (segment < count - 2 && reach[segment + 1] < goal) segment++;
        const f = Math.min(1, (goal - reach[segment]) / (reach[segment + 1] - reach[segment]));
        along[i] = from + (segment + f) * step;
        // A cubic B-spline through the neighbourhood.
        const g = 1 - f;
        const w0 = (g * g * g) / 6;
        const w3 = (f * f * f) / 6;
        const w1 = (3 * f * f * f - 6 * f * f + 4) / 6;
        const w2 = 1 - w0 - w1 - w3;
        const p1 = (first + segment) * 3;
        const p0 = segment > 0 ? p1 - 3 : p1;
        const p2 = p1 + 3;
        const p3 = segment < count - 2 ? p2 + 3 : p2;
        const o = (index * RINGS + i) * 4;
        for (let k = 0; k < 3; k++) {
          data[o + k] =
            w0 * (wanted[p0 + k] + shown[p0 + k]) + w1 * (wanted[p1 + k] + shown[p1 + k]) +
            w2 * (wanted[p2 + k] + shown[p2 + k]) + w3 * (wanted[p3 + k] + shown[p3 + k]);
        }
        data[o + 3] = 1;
      }
      table.set([start, now, loop.head, loop.period, loop.first, loop.body, loop.length, 0], index * 8);
    });
    this.paths.needsUpdate = true;
    this.table.needsUpdate = true;
  }

  /** Finds each head, and lets it pick over or under at the next crossing while nothing is in its way. */
  #moveHeads(starting) {
    const data = this.heads.image.data;
    this.snakes.forEach((snake, i) => {
      const { loop, order } = snake;
      const position = mod(loop.head - order * loop.period, loop.length);
      const index = loop.strands.findLast((s) => this.strands[s].offset <= position);
      const strand = this.strands[index];
      const distance = position - strand.start;

      // Now and then the tongue flicks out twice.
      const beat = mod(this.time * 0.7 + i * 1.618, 3.4);
      const tongue = beat < 0.9 ? Math.abs(Math.sin((beat / 0.9) * Math.PI * 2)) : 0;
      data.set([index, distance, loop.body, tongue], i * 4);

      const direction = Math.sign(strand.to - strand.from);
      const ring = Math.round(Math.min(1, Math.max(0, distance / strand.now)) * (RINGS - 1));
      const now = strand.along[ring] || strand.from;
      const ahead = now + LOOK_AHEAD * direction;
      const pick = (crossing) => {
        const key = this.#crossing(strand, crossing);
        if (snake.decided === key) return;
        snake.decided = key;
        const top = strand.row ? 1 : -1;
        // Mostly over, so heads are easy to see, but never for long.
        const over = snake.streak < 2 || (snake.streak < 3 && mod(key * 0.618, 1) < 0.5);
        if (starting || !this.#headNear(key, strand.row)) this.target[key] = over ? top : -top;
        snake.streak = this.target[key] === top ? snake.streak + 1 : 0;
      };
      if (starting) {
        const nearest = Math.round(now);
        pick(nearest - direction);
        pick(nearest);
        pick(nearest + direction);
      }
      pick(direction > 0 ? Math.floor(ahead) : Math.ceil(ahead));
      snake.crossing = Math.round(now);
      snake.strand = strand;
    });
    this.heads.needsUpdate = true;
  }

  /** Whether a head on a crossing strand is already at this spot. */
  #headNear(key, row) {
    return this.snakes.some(
      ({ strand, crossing }) =>
        strand && strand.row !== row && [-1, 0, 1].some((n) => this.#crossing(strand, crossing + n) === key),
    );
  }

  /** The snake on top at a point, or -1. */
  snakeAt(x, y) {
    const data = this.paths.image.data;
    let best = -1;
    let top = -Infinity;
    this.strands.forEach(({ start, now, loop }, index) => {
      for (let i = 0; i < RINGS; i++) {
        const o = (index * RINGS + i) * 4;
        const away = Math.hypot(data[o] - x, data[o + 1] - y) / GIRTH;
        const height = data[o + 2] + GIRTH * FLATNESS * Math.sqrt(Math.max(0, 1 - away * away));
        if (away > 1 || height < top) continue;
        const behind = mod(loop.head - start - (now * i) / (RINGS - 1), loop.length);
        top = height;
        best = loop.first + Math.floor(behind / loop.period);
      }
    });
    return best;
  }
}

const smooth = (x) => x * x * (3 - 2 * x);
