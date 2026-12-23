// The big blowballs and every seed on them: growing, being picked, blown off,
// and drifting away on the wind.

import { InstancedInterleavedBuffer, DynamicDrawUsage, Quaternion, Vector3 } from 'three';
import { common } from './night-glsl.js';
import { blend, pick, THEMES } from './gems.js';
import { SHAPES, startGround } from './patterns.js';

export const RADIUS = 0.255; // of a big blowball
const SEEDS = 190; // on each one
const SEAT = 0.03; // from the middle of the head to the foot of a seed
const LANDING = 0.12; // share of seeds that come down in the grass
const DUST = 5000;
const UP = new Vector3(0, 1, 0);
const { max, min, sin, cos, exp, hypot, random } = Math;
export const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Much the same wind as the grass feels, for things that move on the processor. */
export function windAt(x, z, out) {
  const g = common.uGust.value;
  const t = common.uTime.value * (0.5 + g * 0.9);
  const gust = 0.5 + 0.5 * sin(x * 0.7 - t * 0.9 + sin(z * 0.8 + t * 0.3) * 1.4);
  const strong = g * (0.2 + gust * gust * 0.75);
  return out.set(strong + sin(t * 1.9 + z * 3.1) * 0.05, 0, strong * 0.28 + cos(t * 1.6 + x * 2.7) * 0.05);
}

const [NONE, SITTING, WAITING, FLYING, LANDED] = [0, 1, 2, 3, 4];
const HELD = 8.5; // seconds that a shape holds together
const SPREAD = 0.74;
const tint = [0, 0, 0];
const turn = new Quaternion();
const wind = new Vector3();
const out = new Vector3();
const v = new Vector3();

/** One big blowball. */
class Clock {
  constructor([x, z, height], first) {
    Object.assign(this, { first, height, grown: 1, open: 1, picked: false, bare: false, wait: 0 });
    this.foot = new Vector3(x, 0, z);
    this.lean = new Vector3(sin(first) * 0.12, 0, cos(first * 1.7) * 0.12).multiplyScalar(height);
    this.end = this.foot.clone(); // the lower end of the stalk, which moves once it is picked
    this.middle = new Vector3();
    this.head = new Vector3();
    this.axis = new Vector3(0, 1, 0);
    this.shake = new Vector3();
    this.stump = 0;
  }

  /** Where the head is while the stalk stands in the ground. */
  stand(head, axis) {
    windAt(this.foot.x, this.foot.z, wind);
    const tall = this.height * smooth(0, 0.62, this.grown);
    head.set(this.foot.x + this.lean.x * this.grown + wind.x * tall * 0.13 + this.shake.x, tall - 0.02, this.foot.z + this.lean.z * this.grown + wind.z * tall * 0.13 + this.shake.z);
    axis.set(this.lean.x * 0.5 + wind.x * 0.25, 1, this.lean.z * 0.5 + wind.z * 0.25).normalize();
  }
}

export class Flight {
  constructor(places) {
    this.clocks = places.map((place, i) => new Clock(place, i * SEEDS));
    this.count = places.length * SEEDS;
    const n = this.count;
    this.state = new Uint8Array(n).fill(SITTING);
    this.velocity = new Float32Array(n * 3);
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
    this.wander = Float32Array.from({ length: n * 3 }, () => random() * 6.283);
    this.direction = new Float32Array(SEEDS * 3);
    for (let i = 0; i < SEEDS; i++) {
      const y = 1 - (i + 0.5) * (1.93 / SEEDS); // leaves room for the stalk
      const a = i * 2.399963;
      this.direction.set([cos(a) * Math.sqrt(1 - y * y), y, sin(a) * Math.sqrt(1 - y * y)], i * 3);
    }
    // For each seed: place, glow; which way it points, how open it is; colour, size.
    this.data = new Float32Array(n * 12);
    this.buffer = new InstancedInterleavedBuffer(this.data, 12).setUsage(DynamicDrawUsage);
    // For each stalk, and each stump: three points along it, and the way its head faces.
    this.stalkData = new Float32Array(places.length * 2 * 16);
    this.stalks = new InstancedInterleavedBuffer(this.stalkData, 16).setUsage(DynamicDrawUsage);
    this.dustData = new Float32Array(DUST * 12).fill(-99);
    this.dust = new InstancedInterleavedBuffer(this.dustData, 12).setUsage(DynamicDrawUsage);
    this.nextDust = 0;
    this.dustCount = DUST;
    this.cloud = { place: new Vector3(0, -9, 0), color: new Vector3(), size: 1 }; // the brightest crowd of seeds
    this.near = { place: new Vector3(0, -9, 0), color: new Vector3() }; // light still on a head
    this.chest = 0; // what was asked for, 0 being a surprise
    this.theme = 1; // the chest in use
    this.shape = -1; // what was asked for, -1 being a surprise
    this.show = null; // seeds flying in formation
    this.shows = 0;
  }

  /** A speck of light that hangs in the air for a moment. */
  sparkle(x, y, z, vx, vy, vz, color, size, life) {
    const at = this.nextDust * 12;
    this.dustData.set([x, y, z, common.uTime.value, vx, vy, vz, life, color[0], color[1], color[2], size], at);
    this.dust.addUpdateRange(at, 12);
    this.dust.needsUpdate = true;
    this.nextDust = (this.nextDust + 1) % DUST;
  }

  /** Sets every seed on a head loose, nearest the lips first. */
  blow(clock, toward, seconds) {
    turn.setFromUnitVectors(UP, clock.axis);
    clock.picked = clock.bare = true;
    // Surprises go through every shape and every chest before any comes again.
    const shape = this.shape < 0 ? (this.shows * 4) % (SHAPES.length - 1) : this.shape;
    this.theme = this.chest || 1 + ((this.shows * 2) % THEMES);
    this.shows++;
    startGround(clock.head.x, clock.head.z, common.uTime.value, shape);
    const order = [];
    for (let k = 0; k < SEEDS; k++) {
      const i = clock.first + k;
      if (this.state[i] !== SITTING) continue;
      v.fromArray(this.direction, k * 3).applyQuaternion(turn);
      this.state[i] = WAITING;
      this.age[i] = -(0.08 + (0.5 + 0.5 * v.dot(toward)) * 0.62 + random() * 0.3) * seconds;
      this.life[i] = 15 + random() * 11;
      this.data.set(pick(this.theme), i * 12 + 8);
      order.push(i);
    }
    this.toward = toward.clone();
    // The first to leave take the first places.
    order.sort((a, b) => this.age[b] - this.age[a]);
    this.show = { place: SHAPES[shape][1], rank: new Map(order.map((i, k) => [i, k])), count: order.length, start: clock.head.clone(), t: 0, theme: this.theme };
  }

  /** A few seeds jump off early, when the stalk is tugged. */
  loosen(clock, amount) {
    for (let k = 0; k < SEEDS; k++) {
      const i = clock.first + k;
      if (this.state[i] !== SITTING || random() > amount) continue;
      this.state[i] = WAITING;
      this.age[i] = -random() * 0.5;
      this.life[i] = 12 + random() * 8;
      this.data.set(pick(this.chest || this.theme), i * 12 + 8);
    }
    this.toward ??= new Vector3(1, 0, 0);
  }

  update(step, time, breath) {
    this.clocks.forEach((clock, i) => this.#grow(clock, i, step));
    const { state, data, velocity, age, life, wander } = this;
    const gust = common.uGust.value;
    let [sx, sy, sz, sr, sg, sb, sw] = [0, 0, 0, 0, 0, 0, 0];
    let [hr, hg, hb, hw] = [0, 0, 0, 0];
    this.near.place.set(0, -9, 0);
    const { show } = this;
    let hold = 0;
    if (show) show.t += step;
    if (show?.place) {
      hold = smooth(0.7, 2.4, show.t) * smooth(HELD + 3, HELD, show.t);
      // The whole shape rides away from the lips and up.
      const gone = 1 - exp(-show.t * 0.55);
      show.x = show.start.x + this.toward.x * (0.35 + 0.75 * gone) + max(0, show.t - 5) * 0.05;
      show.y = show.start.y + 0.06 + 0.22 * gone + max(0, show.t - 5) * 0.03;
      show.z = show.start.z + this.toward.z * 0.8 * gone;
    }
    for (const clock of this.clocks) {
      turn.setFromUnitVectors(UP, clock.axis);
      const open = smooth(0.62, 1, clock.grown);
      for (let k = 0; k < SEEDS; k++) {
        const i = clock.first + k;
        const o = i * 12;
        const s = state[i];
        if (s === NONE) continue;
        age[i] += step;
        if (s <= WAITING) {
          v.fromArray(this.direction, k * 3);
          // Before a head opens its seeds stand together like a paintbrush.
          v.x *= 0.12 + 0.88 * open;
          v.z *= 0.12 + 0.88 * open;
          v.y = v.y * open + (1 - open);
          v.normalize().applyQuaternion(turn);
          const seat = SEAT * (0.5 + 0.5 * open);
          data[o] = clock.head.x + v.x * seat;
          data[o + 1] = clock.head.y + v.y * seat;
          data[o + 2] = clock.head.z + v.z * seat;
          let glow = 0;
          if (s === WAITING) {
            const flutter = breath * 0.22 * (0.6 + 0.4 * sin(time * 38 + wander[i * 3]));
            v.addScaledVector(this.toward, flutter).normalize();
            glow = smooth(-0.5, 0, age[i]) * 0.45;
            if (age[i] >= 0) this.#release(i, o, breath);
          }
          data[o + 3] = glow;
          data[o + 4] = v.x;
          data[o + 5] = v.y;
          data[o + 6] = v.z;
          data[o + 7] = open;
          data[o + 11] = smooth(0.5, 0.75, clock.grown);
          if (glow > 0.02) {
            hr += data[o + 8] * glow;
            hg += data[o + 9] * glow;
            hb += data[o + 10] * glow;
            hw += glow;
            this.near.place.copy(clock.head);
          }
          continue;
        }
        const left = life[i] - age[i];
        if (left <= 0) {
          state[i] = NONE;
          data[o + 3] = data[o + 11] = 0;
          continue;
        }
        const a = i * 3;
        const [x, y, z] = [data[o], data[o + 1], data[o + 2]];
        let held = 0;
        const falls = wander[a] < LANDING * 6.283;
        if (s === FLYING) {
          // The wind, eddies that differ from place to place, and a slow rise.
          const eddy = 0.10 + 0.17 * gust;
          const t = time * 0.35;
          const late = smooth(0.5, 5, age[i]);
          const own = wander[a + 1] * 0.0255 - 0.08;
          const wx = 0.03 + own + gust * 0.20 + eddy * (sin(y * 1.7 + t * 2.1) + cos(z * 1.9 - t * 1.6)) + 0.05 * sin(time * 1.1 + wander[a]);
          const wy = (falls ? 0.11 - 0.34 * late : 0.03 + (0.02 + 0.022 * wander[a + 2]) * late) + eddy * 0.75 * sin(x * 1.6 - t * 1.9 + z * 1.2) + 0.04 * sin(time * 1.4 + wander[a + 1]);
          const wz = 0.02 + wander[a + 2] * 0.03 - 0.094 + eddy * (sin(x * 1.8 + t * 1.7) - cos(y * 1.5 + t)) + 0.05 * cos(time * 0.9 + wander[a + 2]);
          const grip = 1 - exp(-step * 1.5);
          velocity[a] += (wx - velocity[a]) * grip;
          velocity[a + 1] += (wy - velocity[a + 1]) * grip;
          velocity[a + 2] += (wz - velocity[a + 2]) * grip;
          data[o] += velocity[a] * step;
          data[o + 1] += velocity[a + 1] * step;
          data[o + 2] += velocity[a + 2] * step;
          const rank = hold > 0 ? show.rank.get(i) : undefined;
          let pull = 0;
          if (rank !== undefined) {
            // Fly to its place in the shape, and take the colour that belongs there.
            const [px, py, pz, tone, ox = px, oy = py, oz = pz] = show.place(rank, show.count, show.t);
            pull = hold * smooth(0.1, 1.5, age[i]);
            const follow = pull * (1 - exp(-step * 7));
            velocity[a] += ((show.x + px * SPREAD - data[o]) * 3.2 - velocity[a]) * follow;
            velocity[a + 1] += ((show.y + py * SPREAD - data[o + 1]) * 3.2 - velocity[a + 1]) * follow;
            velocity[a + 2] += ((show.z + pz * SPREAD - data[o + 2]) * 3.2 - velocity[a + 2]) * follow;
            // Fluff outwards, stones in.
            const far = hypot(ox, oy, oz) || 1;
            out.set(ox / far, oy / far + 0.35, oz / far);
            blend(show.theme, tone + show.t * 0.07, tint);
            const dye = pull * (1 - exp(-step * 3));
            for (let c = 0; c < 3; c++) data[o + 8 + c] += (tint[c] - data[o + 8 + c]) * dye;
          }
          const speed = hypot(velocity[a], velocity[a + 1], velocity[a + 2]);
          if (random() < step * (0.5 + speed * 5) * min(1, left / 4)) {
            const c = [data[o + 8], data[o + 9], data[o + 10]];
            this.sparkle(x, y, z, velocity[a] * 0.15 + (random() - 0.5) * 0.05, -0.03, velocity[a + 2] * 0.15 + (random() - 0.5) * 0.05, c, 0.5 + random() * 0.7, 0.8 + random() * 1.6);
          }
          if (data[o + 1] < 0.12 && falls) state[i] = LANDED;
          // The fluff leans back from the way it is going.
          const lean = 1 - exp(-step * 3);
          v.set(-velocity[a] * 0.55 + 0.22 * sin(time * 1.3 + wander[a]), 1, -velocity[a + 2] * 0.55 + 0.22 * cos(time * 1.1 + wander[a + 1])).normalize();
          if (pull) v.lerp(out, pull * 0.85).normalize();
          held = pull;
          for (let c = 0; c < 3; c++) data[o + 4 + c] += (v.getComponent(c) - data[o + 4 + c]) * lean;
        }
        const glow = (1 + 1.3 * exp(-max(0, age[i]) * 2.2)) * smooth(0, 4, left);
        data[o + 3] = glow;
        data[o + 11] += (1 + 0.5 * smooth(0, 3, age[i]) - 0.62 * held - data[o + 11]) * (1 - exp(-step * 4));
        if (left < 1.5) data[o + 11] *= smooth(0, 1.5, left);
        const weight = glow * exp(-age[i] * 0.35);
        sx += x * weight;
        sy += y * weight;
        sz += z * weight;
        sr += data[o + 8] * weight;
        sg += data[o + 9] * weight;
        sb += data[o + 10] * weight;
        sw += weight;
      }
    }
    this.buffer.needsUpdate = true;
    this.stalks.needsUpdate = true;
    if (sw > 0.5) {
      this.cloud.place.set(sx / sw, sy / sw, sz / sw);
      this.cloud.color.set(sr, sg, sb).multiplyScalar(min(1, 60 / sw) * 0.017);
    } else this.cloud.color.set(0, 0, 0);
    this.near.color.set(hr, hg, hb).multiplyScalar(0.02 * min(1, 45 / max(hw, 1)));
  }

  #release(i, o, breath) {
    const { state, data, velocity } = this;
    state[i] = FLYING;
    this.age[i] = 0;
    const push = 0.2 + breath * (0.45 + random() * 1.0);
    const a = i * 3;
    for (let c = 0; c < 3; c++) {
      velocity[a + c] = this.toward.getComponent(c) * push + data[o + 4 + c] * 0.42 + (random() - 0.5) * 0.4 + (c === 1 ? 0.10 : 0);
      data[o + c] += data[o + 4 + c] * 0.01;
    }
  }

  #grow(clock, index, step) {
    const { state, data } = this;
    if (clock.bare && !clock.picked) {
      // The next one comes up from the same root.
      clock.wait -= step;
      if (clock.wait < 0) {
        const free = [];
        for (let k = 0; k < SEEDS; k++) if (state[clock.first + k] > WAITING) free.push(k);
        // Wait for this head's old seeds to be gone, since the new ones take their place.
        if (!free.length) {
          clock.bare = false;
          clock.grown = 0;
          for (let k = 0; k < SEEDS; k++) {
            state[clock.first + k] = SITTING;
            data[(clock.first + k) * 12 + 3] = 0;
          }
        }
      }
    }
    if (!clock.picked && !clock.bare) {
      clock.grown = min(1, clock.grown + step / 9);
      clock.shake.multiplyScalar(exp(-step * 3));
      clock.stand(clock.head, clock.axis);
      clock.end.copy(clock.foot);
      clock.middle.copy(clock.foot).lerp(clock.head, 0.55);
      clock.middle.x -= clock.lean.x * 0.4;
      clock.middle.z -= clock.lean.z * 0.4;
    }
    const gone = clock.bare && !clock.picked;
    const thick = 0.0078;
    const { end, middle, head, axis, foot } = clock;
    const o = index * 32;
    this.stalkData.set([
      end.x, end.y, end.z, gone ? 0 : thick * smooth(0, 0.3, clock.grown), middle.x, middle.y, middle.z, clock.picked ? 1 : 0, head.x, head.y, head.z, index * 0.37 % 1,
      axis.x, axis.y, axis.z, gone ? 0 : 1,
      foot.x, 0, foot.z, clock.stump > 0 ? thick : 0, foot.x, clock.stump * 0.6, foot.z, 0,
      foot.x + clock.lean.x * 0.4, max(0.01, clock.stump), foot.z + clock.lean.z * 0.4, index * 0.37 % 1, 0, 1, 0, 0,
    ], o);
    if (!clock.picked) clock.stump = max(0, clock.stump - step * 0.02 - (clock.bare ? 0 : step * 0.2));
  }

  /** The stalk has been let go. */
  drop(clock) {
    clock.picked = false;
    clock.wait = 2;
  }
}
