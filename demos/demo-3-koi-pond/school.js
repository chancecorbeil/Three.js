// Where the koi are and how they swim. Each one steers itself: it wanders,
// keeps clear of the others, turns back at the edges and goes after food.
// Its body is a line of points a fixed distance apart, so it bends but never
// stretches.

import { DataTexture, FloatType, RGBAFormat } from 'three';
import { randomizer } from '../../shared/random.js';
import { MAX_KOI } from './varieties.js';

export const DEPTH = 2.2; // of the pond, in units
export const JOINTS = 48; // points along a body and its tail fin
export const REACH = 1.7; // how far those points go, in body lengths
const ROW = JOINTS + 2;
const PIVOT = 0.3; // the part of the body that swims straightest
const FEELERS = [0.06, 0.3, 0.55, 0.85]; // circles along the body, for touch
const FEELER_SIZE = [0.09, 0.125, 0.115, 0.06];
const MAX_FOOD = 40;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class School {
  constructor(seed, skins) {
    this.random = randomizer(seed);
    this.skins = skins;
    this.quantity = 1;
    this.half = { x: 6, y: 4 };
    this.food = [];
    this.time = 0;
    this.data = new Float32Array(ROW * MAX_KOI * 4);
    this.texture = new DataTexture(this.data, ROW, MAX_KOI, RGBAFormat, FloatType);
    this.koi = Array.from({ length: MAX_KOI }, (_, id) => ({
      id,
      seed: this.random() * 100,
      heading: this.random() * Math.PI * 2,
      wander: 0,
      turn: 0, bend: 0, tailBend: 0,
      speed: 0.4, effort: 0.5, phase: this.random() * 6,
      z: -0.5 - this.random() * 1.2, rise: 0,
      spread: 0.5, gulp: 0,
      push: { x: 0, y: 0, z: 0 },
      shove: { x: 0, y: 0 },
      feelers: FEELERS.map(() => ({ x: 0, y: 0 })),
      mouth: { x: 0, y: 0 },
    }));
  }

  /** Sets how much water the view shows, from the middle. */
  cover(x, y) {
    const first = !this.placed;
    const before = this.half;
    this.half = { x, y };
    if (!first) {
      for (const fish of this.koi) {
        fish.x *= x / before.x;
        fish.y *= y / before.y;
      }
      return;
    }
    this.placed = true;
    // Spread them out: of a few random spots, take the one furthest from the rest.
    this.koi.forEach((fish, i) => {
      let best = -1;
      for (let attempt = 0; attempt < 12; attempt++) {
        const px = (this.random() * 2 - 1) * x * 0.85;
        const py = (this.random() * 2 - 1) * y * 0.8;
        let nearest = Infinity;
        for (let j = 0; j < i; j++) nearest = Math.min(nearest, Math.hypot(px - this.koi[j].x, py - this.koi[j].y));
        if (nearest > best) [best, fish.x, fish.y] = [nearest, px, py];
      }
    });
  }

  length(fish) {
    return 1.45 + 0.85 * this.skins.shapes[fish.id].size;
  }

  feed(x, y) {
    for (let i = 0; i < 6; i++) {
      const angle = this.random() * Math.PI * 2;
      const far = 0.08 + 0.3 * this.random();
      this.food.push({ x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far, age: -0.05 * i, seed: this.random() });
    }
    this.food.splice(0, Math.max(0, this.food.length - MAX_FOOD));
  }

  /** Moves everything on by `dt` seconds. `splash(x, y, radius, strength)` disturbs the water. */
  update(dt, splash) {
    this.time += dt;
    const active = this.koi.slice(0, this.quantity);
    for (const pellet of this.food) {
      const before = pellet.age;
      pellet.age += dt;
      if (before < 0 && pellet.age >= 0) splash(pellet.x, pellet.y, 0.05, -0.05);
    }
    this.food = this.food.filter((pellet) => pellet.age < 40 && !pellet.eaten);
    this.touch(active);
    this.shareFood(active);
    for (const fish of active) this.swim(fish, dt, splash);
    this.write(active);
  }

  /** Each piece of food draws the koi nearest to it, so they don't all pile onto one. */
  shareFood(active) {
    for (const fish of active) fish.meal = null;
    for (const pellet of this.food) {
      if (pellet.age < 0.4) continue;
      let closest = 6;
      let guest = null;
      for (const fish of active) {
        if (fish.meal) continue;
        // Whoever is already after it has a head start, so nobody dithers.
        const far = Math.hypot(pellet.x - fish.mouth.x, pellet.y - fish.mouth.y) - (pellet.guest === fish ? 0.5 : 0);
        if (far < closest) [closest, guest] = [far, fish];
      }
      pellet.guest = guest;
      if (guest) guest.meal = pellet;
    }
  }

  /** Works out how koi that are close push each other, sideways and up or down. */
  touch(active) {
    for (const fish of active) fish.push.x = fish.push.y = fish.push.z = fish.shove.x = fish.shove.y = 0;
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const la = this.length(a);
        const lb = this.length(b);
        if (Math.hypot(a.x - b.x, a.y - b.y) > la + lb) continue;
        const room = 0.13 * (la + lb); // needed between their middles to pass over
        const gap = a.z - b.z;
        for (let p = 0; p < FEELERS.length; p++) {
          for (let q = 0; q < FEELERS.length; q++) {
            const dx = a.feelers[p].x - b.feelers[q].x;
            const dy = a.feelers[p].y - b.feelers[q].y;
            const apart = Math.hypot(dx, dy) || 1e-3;
            const reach = FEELER_SIZE[p] * la + FEELER_SIZE[q] * lb + 0.32;
            if (apart > reach) continue;
            // Bodies that really touch at the same depth can't share the space.
            const inside = reach - 0.32 - apart;
            if (inside > 0) {
              const hold = inside * clamp(2.5 - (2.5 * Math.abs(gap)) / room, 0, 1);
              a.shove.x += (dx / apart) * hold;
              a.shove.y += (dy / apart) * hold;
              b.shove.x -= (dx / apart) * hold;
              b.shove.y -= (dy / apart) * hold;
            }
            const near = 1 - apart / reach;
            const level = clamp(1.4 - Math.abs(gap) / room, 0.12, 1);
            a.push.x += (dx / apart) * near * level;
            a.push.y += (dy / apart) * near * level;
            b.push.x -= (dx / apart) * near * level;
            b.push.y -= (dy / apart) * near * level;
            const lift = Math.max(0, 1.25 - Math.abs(gap) / room) * near * (gap > 0 || (gap === 0 && a.id > b.id) ? 1 : -1);
            a.push.z += lift;
            b.push.z -= lift;
          }
        }
      }
    }
  }

  swim(fish, dt, splash) {
    const { half, time } = this;
    const length = this.length(fish);
    const s = fish.seed;
    const wave = (rate, shift) => Math.sin(time * rate + s * shift) * Math.sin(time * rate * 0.618 + s * shift * 1.7);

    // Where it would like to go.
    let wantX = Math.cos(fish.heading + wave(0.31, 1) * 1.3);
    let wantY = Math.sin(fish.heading + wave(0.31, 1) * 1.3);
    let wantSpeed = 0.34 + 0.2 * wave(0.23, 2.3);
    let wantZ = -0.95 + 0.62 * Math.sin(time * 0.11 + s * 3.1);
    const edge = 0.5;
    const over = (at, limit) => clamp((Math.abs(at) - (limit - edge)) / 0.9, 0, 1.6) * -Math.sign(at);
    wantX += over(fish.x, half.x) * 1.6;
    wantY += over(fish.y, half.y) * 1.6;

    const { meal } = fish;
    if (meal && !meal.eaten) {
      const dx = meal.x - fish.mouth.x;
      const dy = meal.y - fish.mouth.y;
      const far = Math.hypot(dx, dy) || 1e-3;
      wantX = wantX * 0.2 + (dx / far) * 2.4;
      wantY = wantY * 0.2 + (dy / far) * 2.4;
      // Slow down when the food is beside it, so it can turn in.
      const facing = Math.cos(turnTo(fish.heading, Math.atan2(dy, dx)));
      wantSpeed = 0.3 + clamp(far, 0.1, 1) * (0.55 + 0.5 * facing);
      if (far < 1.7) wantZ = -0.16 * length;
      if (far < 0.13 && fish.z > -0.24 * length - 0.05) {
        meal.eaten = true;
        fish.gulp = 1;
        splash(meal.x, meal.y, 0.08, 0.09);
      }
    }

    const crowd = Math.hypot(fish.push.x, fish.push.y);
    const calmPush = crowd > 1 ? 1 / crowd : 1;
    wantX += fish.push.x * calmPush * 1.7;
    wantY += fish.push.y * calmPush * 1.7;

    // Turn and speed up gradually.
    const off = turnTo(fish.heading, Math.atan2(wantY, wantX));
    const sharpest = 0.75 + 0.9 * fish.speed;
    fish.turn += (clamp(off * 1.5, -sharpest, sharpest) - fish.turn) * ease(3.2, dt);
    fish.heading += fish.turn * dt;
    const beat = 0.5 + 0.5 * Math.sin(time * 0.9 + s * 5); // swims in bursts, then glides
    fish.speed += (wantSpeed * (0.75 + 0.5 * beat) - fish.speed) * ease(1.3, dt);
    const effort = clamp(0.25 + 0.55 * beat * (fish.speed / 0.4) + 0.35 * Math.abs(fish.turn), 0.2, 1.35);
    fish.effort += (effort - fish.effort) * ease(2, dt);
    fish.phase += dt * (2.2 + 3.4 * fish.effort + 2.2 * fish.speed);

    fish.x += (Math.cos(fish.heading) * fish.speed + fish.push.x * calmPush * 0.16) * dt;
    fish.y += (Math.sin(fish.heading) * fish.speed + fish.push.y * calmPush * 0.16) * dt;

    const shove = Math.hypot(fish.shove.x, fish.shove.y);
    const firm = Math.min(5, 0.9 / (shove || 1)) * dt;
    fish.x += fish.shove.x * firm;
    fish.y += fish.shove.y * firm;

    const rise = clamp((wantZ - fish.z) * 0.6 + clamp(fish.push.z, -1.5, 1.5) * 1.1, -0.55, 0.55);
    fish.rise += (rise - fish.rise) * ease(3, dt);
    fish.z += fish.rise * dt;
    const top = -0.135 * length - 0.02;
    const bottom = -DEPTH + 0.17 * length;
    if (fish.z > top || fish.z < bottom) fish.rise = 0;
    fish.z = clamp(fish.z, bottom, top);

    // The body follows the turn, the tail a little later.
    const bend = clamp((fish.turn / Math.max(fish.speed, 0.3)) * length, -1.15, 1.15);
    fish.bend += (bend - fish.bend) * ease(3.5, dt);
    fish.tailBend += (fish.bend - fish.tailBend) * ease(2.2, dt);
    const spread = clamp(1.15 - fish.speed * 0.9 + Math.abs(fish.turn) * 0.3, 0.25, 1);
    fish.spread += (spread - fish.spread) * ease(2, dt);
    fish.gulp *= Math.exp(-4 * dt);
  }

  /** Lays out every body, deepest first so see-through fins stack correctly. */
  write(active) {
    const sorted = [...active].sort((a, b) => a.z - b.z);
    sorted.forEach((fish, row) => {
      const length = this.length(fish);
      const at = row * ROW * 4;
      const step = REACH / (JOINTS - 1);
      const slope = (s) => {
        // The sideways wave that runs down the body, as an angle.
        const size = 0.012 + 0.075 * s * s;
        const grow = 0.15 * s;
        const turn = fish.phase - s * 5.6;
        return -fish.effort * (grow * Math.sin(turn) - size * 5.6 * Math.cos(turn));
      };
      const angle = (s) => {
        const tail = Math.max(0, s - PIVOT);
        return fish.heading - fish.bend * (Math.min(s, 0.6) - PIVOT) - fish.tailBend * Math.max(0, Math.min(s, 1.25) - 0.6) + slope(s) * (0.75 + 0.25 * tail);
      };
      const place = (joint, x, y) => {
        const s = joint * step;
        // Nose up when rising.
        const z = fish.z + clamp(fish.rise, -0.3, 0.3) * (PIVOT - Math.min(s, 1)) * length * 0.7;
        this.data.set([x, y, angle(s), z], at + joint * 4);
      };
      const pivot = Math.round(PIVOT / step);
      for (const way of [-1, 1]) {
        let { x, y } = fish;
        for (let joint = pivot; joint >= 0 && joint < JOINTS; joint += way) {
          place(joint, x, y);
          const middle = angle((joint + way / 2) * step);
          x -= Math.cos(middle) * step * length * way;
          y -= Math.sin(middle) * step * length * way;
        }
      }
      const { finLength } = this.skins.shapes[fish.id];
      this.data.set([fish.id, length, fish.spread, fish.phase], at + JOINTS * 4);
      this.data.set([finLength, fish.tailBend, fish.gulp, fish.effort], at + JOINTS * 4 + 4);

      fish.mouth.x = this.data[at];
      fish.mouth.y = this.data[at + 1];
      FEELERS.forEach((s, i) => {
        const joint = at + Math.round(s / step) * 4;
        fish.feelers[i].x = this.data[joint];
        fish.feelers[i].y = this.data[joint + 1];
      });
      fish.tail = { x: this.data[at + Math.round(1.05 / step) * 4], y: this.data[at + Math.round(1.05 / step) * 4 + 1] };
    });
    this.texture.needsUpdate = true;
  }

  /** Koi near the top stir the surface with their backs and tails. */
  stir(dt, splash) {
    for (const fish of this.koi.slice(0, this.quantity)) {
      const near = clamp((fish.z + 0.65) / 0.4, 0, 1);
      if (!near || !fish.tail) continue;
      splash(fish.tail.x, fish.tail.y, 0.1, Math.sin(fish.phase - 5.6) * fish.effort * near * dt * 0.5);
      splash(fish.mouth.x, fish.mouth.y, 0.11, fish.speed * near * dt * 0.4);
    }
  }
}
