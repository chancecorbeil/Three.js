// What the fairy does: fly to a blowball, pick it, hold it up, breathe in, blow,
// and watch the seeds go. Each part sets where hands, head and body want to be,
// and everything eases towards that.

import { Quaternion, Vector3 } from 'three';
import { smooth, windAt } from './flight.js';
import { common } from './night-glsl.js';
import { JOINT } from './skeleton.js';

const { sin, cos, min, max, exp, PI, abs, hypot } = Math;
const UP = new Vector3(0, 1, 0);
const FACING = 1.32; // which way the fairy turns to blow: across the view and a little towards it
/** Parts of the story and how long each lasts, in seconds. */
const PARTS = { fly: 60, reach: 1.1, tug: 1.25, lift: 1.7, admire: 1.9, inhale: 1.35, blow: 3.0, watch: 7.5 };
const ORDER = Object.keys(PARTS);
const HIPS = new Vector3(...JOINT.hips);
/** Where a held blowball sits, and which way its stalk leans, as seen by the fairy. */
const HOLD = new Vector3(0.0, 0.885, 0.432).sub(HIPS);
const LEAN = new Vector3(-0.05, 0.66, 0.75).normalize();
const GRIP = [0.385, 0.31]; // how far below the head each hand holds, left then right
const v = new Vector3();
const w = new Vector3();
const q = new Quaternion();
const q2 = new Quaternion();
const ease = (from, to, rate, step) => from + (to - from) * (1 - exp(-rate * step));

export class Story {
  constructor(fairy, flight) {
    Object.assign(this, { fairy, flight, part: 'fly', t: 0, time: 0, next: null, visits: 0, breath: 0, holding: 0 });
    this.place = new Vector3(-2.6, 1.75, 1.0);
    this.velocity = new Vector3();
    this.yaw = 0.9;
    this.turnRate = 0;
    this.lean = 0;
    this.roll = 0;
    this.clock = flight.clocks[0];
    this.pose = { bow: 0, tilt: 0, nod: 0, look: 0, puff: 0, purse: 0, smile: 0.5, breathe: 0, brow: 0, gazeX: 0, gazeY: 0, flap: 1, legs: 0, lids: 0, curl: 0.35 };
    this.hands = [0, 1].map((i) => ({ at: new Vector3(i ? -0.25 : 0.25, 0.62, 0.04), along: new Vector3(i ? -0.7 : 0.7, -0.6, 0.3), thumb: new Vector3(0, 0.3, 1), elbow: new Vector3(i ? -0.4 : 0.4, -0.3, -1), hold: 0, curl: 0.3 }));
    this.hair = { at: new Vector3(), speed: new Vector3() };
    this.skirt = { at: new Vector3(), speed: new Vector3() };
    this.flapAt = 0;
    this.blinkAt = 1.5;
    this.lastChest = new Vector3();
    this.lastHips = new Vector3();
    this.mouth = new Vector3();
    this.toward = new Vector3(sin(FACING), 0.12, cos(FACING)).normalize();
    this.view = new Vector3();
  }

  /** Go to this blowball next. */
  visit(clock) {
    if (clock.picked || clock.bare || clock.grown < 0.98) return false;
    if (this.part === 'fly') this.clock = clock;
    else {
      this.next = clock;
      if (this.part === 'watch') this.t = max(this.t, PARTS.watch * 0.5);
    }
    return true;
  }

  /** Go to any blowball that is ready. */
  another() {
    const clock = this.#choose();
    return clock !== null && this.visit(clock);
  }

  #choose() {
    const ready = this.flight.clocks.filter((c) => c !== this.clock && !c.picked && !c.bare && c.grown > 0.98);
    if (this.next && ready.includes(this.next)) return this.next;
    // A near one, but not always the nearest
    return ready.sort((a, b) => a.foot.distanceTo(this.place) * (0.6 + (a.foot.z > 1 ? 0.8 : 0)) - b.foot.distanceTo(this.place) * (0.6 + (b.foot.z > 1 ? 0.8 : 0)))[Math.random() < 0.65 ? 0 : min(1, ready.length - 1)] ?? null;
  }

  #enter(part) {
    this.part = part;
    this.t = 0;
    const { clock, flight } = this;
    if (part === 'tug') this.tugged = 0;
    if (part === 'lift') {
      // The stalk snaps: from here on it goes where the hands go.
      clock.picked = true;
      clock.stump = 0.42;
      this.from = { head: clock.head.clone(), axis: clock.axis.clone(), end: clock.end.clone() };
      this.long = clock.head.y - 0.42;
      flight.loosen(clock, 0.035);
      for (let i = 0; i < 26; i++) flight.sparkle(clock.foot.x, 0.44, clock.foot.z, (Math.random() - 0.5) * 0.7, Math.random() * 0.6, (Math.random() - 0.5) * 0.7, [0.7, 0.9, 0.5], 0.8, 0.9);
    }
    if (part === 'blow') {
      this.toward.set(sin(this.yaw), 0.10, cos(this.yaw)).normalize();
      flight.blow(clock, this.toward, PARTS.blow * 0.86);
    }
    if (part === 'fly') {
      if (clock.picked) flight.drop(clock);
      this.clock = this.#choose() ?? this.clock;
      this.next = null;
    }
  }

  update(step) {
    this.time += step;
    this.t += step;
    const { part, t, pose } = this;
    const { clock, flight } = this;
    const s = min(1, t / PARTS[part]);
    const time = this.time;

    // Where the body wants to be: so that the blowball is where the hands can hold it
    const goalYaw = FACING;
    q.setFromAxisAngle(UP, goalYaw);
    const goal = new Vector3();
    const standing = part === 'fly' || part === 'reach' || part === 'tug';
    if (standing) {
      goal.copy(clock.head).addScaledVector(clock.axis, -0.35);
      goal.sub(v.set(0, 0.665, 0.185).sub(HIPS).applyQuaternion(q));
      if (part === 'fly') this.spot = goal.clone();
    } else {
      if (part === 'lift' && !this.rise) this.rise = this.place.clone().add(v.set(-0.12, 0.16, 0.05));
      goal.copy(this.rise);
    }
    if (part === 'fly') this.rise = null;
    const off = goal.distanceTo(this.place);
    if (part === 'fly') {
      // Swoop: aim high and to one side at first, then settle in.
      const far = smooth(0.25, 2.2, off);
      goal.y += far * (0.42 + 0.2 * sin(time * 1.3));
      goal.z += far * 0.45 * sin(time * 0.9 + this.visits);
      goal.x -= far * 0.2;
    }
    goal.y += sin(time * 1.9) * 0.012 + sin(time * 3.1) * 0.004;
    goal.x += cos(time * 1.3) * 0.008;
    if (part === 'tug') {
      const pull = this.#pull(s);
      goal.y += pull * 0.055;
      goal.addScaledVector(v.set(sin(this.yaw), 0, cos(this.yaw)), -pull * 0.05);
      clock.shake.set(-sin(this.yaw) * pull * 0.05, pull * 0.03, -cos(this.yaw) * pull * 0.05);
    }
    if (part === 'blow') goal.addScaledVector(this.toward, -0.10 * smooth(0.05, 0.6, s));
    if (part === 'watch') goal.y += 0.10 * smooth(0, 0.4, s);
    // A gentle spring with a speed limit
    const stiff = part === 'fly' ? 3.4 : 13;
    const damp = part === 'fly' ? 3.1 : 6.6;
    v.copy(goal).sub(this.place);
    if (part === 'fly') v.clampLength(0, 1.25);
    this.velocity.addScaledVector(v, stiff * step).multiplyScalar(exp(-damp * step));
    this.place.addScaledVector(this.velocity, step);

    // Face the way of flight, then the blowball
    const speed = hypot(this.velocity.x, this.velocity.z);
    let want = goalYaw;
    if (part === 'fly' && off > 0.7) {
      want = Math.atan2(this.velocity.x, this.velocity.z);
      if (speed < 0.12) want = this.yaw;
    }
    if (part === 'watch') want = goalYaw + 0.35 * sin(s * PI);
    let turn = Math.atan2(sin(want - this.yaw), cos(want - this.yaw));
    turn = max(-2, min(2, turn));
    this.turnRate = ease(this.turnRate, turn * 3.2, 5, step);
    this.yaw += this.turnRate * step;
    // One twirl for joy
    const twirl = part === 'watch' && this.visits % 2 === 0 ? smooth(0.42, 0.62, s) * PI * 2 : 0;
    const ahead = this.velocity.x * sin(this.yaw) + this.velocity.z * cos(this.yaw);
    this.lean = ease(this.lean, min(0.85, max(-0.25, ahead * 0.75)), 5, step);
    this.roll = ease(this.roll, max(-0.4, min(0.4, -this.turnRate * 0.16)), 5, step);

    this.#act(part, s, t, step);

    const { rig, uniforms } = this.fairy;
    rig.place.copy(this.place);
    rig.facing.setFromAxisAngle(UP, this.yaw + twirl).multiply(q2.setFromAxisAngle(v.set(1, 0, 0), this.lean + 0.08)).multiply(q2.setFromAxisAngle(v.set(0, 0, 1), this.roll));
    const sway = (a, b = 0) => sin(time * a + b);
    rig.bend('hips', 0.02 * sway(1.9), 0, 0.025 * sway(1.1));
    rig.bend('spine', pose.bow * 0.35 + 0.02 * sway(1.9, 1), 0.03 * sway(0.8), -0.02 * sway(1.1));
    rig.bend('chest', pose.bow * 0.4 - pose.breathe * 0.09, 0.02 * sway(0.8, 1), 0);
    rig.bend('neck', pose.nod * 0.4 - this.lean * 0.5, pose.look * 0.4, pose.tilt * 0.4);
    rig.bend('head', pose.nod * 0.6 - this.lean * 0.62, pose.look * 0.6, pose.tilt * 0.6);
    const shrug = pose.breathe * 0.12;
    rig.bend('clavicleL', 0, -0.25 * this.hands[0].hold, shrug);
    rig.bend('clavicleR', 0, 0.25 * this.hands[1].hold, -shrug);
    // Legs trail: one knee bent, both swinging a little late
    const trail = min(1, speed * 0.8);
    const kick = 0.05 * sway(1.9, 2.2);
    rig.bend('thighL', -0.38 * (1 - trail) + 0.22 * trail + kick + this.lean * 0.15, 0, 0.05);
    rig.bend('shinL', 0.92 * (1 - trail) + 0.28 * trail + kick, 0, 0);
    rig.bend('footL', 0.75, 0, 0);
    rig.bend('thighR', 0.06 + 0.22 * trail - kick * 1.4, 0, -0.045);
    rig.bend('shinR', 0.20 + 0.22 * trail + kick, 0, 0);
    rig.bend('footR', 0.95, 0, 0);

    this.#carry(part, s);
    this.#reach(step, rig);
    rig.solve();

    // Hair and skirt lag behind
    rig.point('head', [0, 0.9, -0.05], v);
    this.#lag(this.hair, w.copy(v).sub(this.lastChest).divideScalar(max(step, 1e-3)), step, 0.055, 0.1);
    this.lastChest.copy(v);
    rig.point('hips', [0, 0.5, 0], v);
    this.#lag(this.skirt, w.copy(v).sub(this.lastHips).divideScalar(max(step, 1e-3)), step, 0.065, 0.10);
    this.lastHips.copy(v);
    uniforms.uHairSway.value.copy(this.hair.at);
    uniforms.uSkirtSway.value.copy(this.skirt.at);

    // Wings beat harder when there is more to lift
    const effort = part === 'tug' ? 1.35 : 0.8 + min(0.7, speed * 0.4 + max(0, this.velocity.y));
    pose.flap = ease(pose.flap, effort, 4, step);
    this.flapAt += step * (9.5 + pose.flap * 6.5);
    uniforms.uFlap.value.set(this.flapAt, 0.34 + 0.16 * pose.flap);
    uniforms.uPuff.value = pose.puff;
    uniforms.uPurse.value = pose.purse;
    uniforms.uSmile.value = pose.smile;
    uniforms.uBreathe.value = pose.breathe + 0.12 * sway(1.9);
    uniforms.uBrow.value = pose.brow;
    this.blinkAt -= step;
    if (this.blinkAt < -0.18) this.blinkAt = 1.6 + Math.random() * 3.6;
    const blink = this.blinkAt < 0 ? sin((-this.blinkAt / 0.18) * PI) : 0;
    uniforms.uBlink.value = max(blink, pose.lids);
    uniforms.uGaze.value.set(pose.gazeX, pose.gazeY);

    rig.point('head', [0, 0.852, 0.085], this.mouth);
    common.uFairy.value.set(this.place.x, this.place.y, this.place.z, 0.16);
    common.uBreath.value.set(this.mouth.x, this.mouth.y, this.mouth.z, this.breath * 0.8);
    common.uBreathDir.value.copy(this.toward);
    this.#breatheOut(step);

    const done = part === 'watch' && this.next && !clock.picked ? true : part === 'fly' ? off < 0.13 && abs(turn) < 0.25 && this.velocity.length() < 0.35 : t >= PARTS[part];
    if (done && part === 'watch') {
      this.visits++;
      if (this.#choose()) this.#enter('fly');
    } else if (done && !(part === 'fly' && (clock.picked || clock.bare))) this.#enter(ORDER[ORDER.indexOf(part) + 1]);
  }

  /** Two tugs, the second one stronger. */
  #pull(s) {
    return max(0, sin(min(s / 0.42, 1) * PI)) * 0.55 + smooth(0.45, 0.95, s);
  }

  #act(part, s, t, step) {
    const p = this.pose;
    const goal = { bow: 0, tilt: 0, nod: 0, look: 0, puff: 0, purse: 0, smile: 0.55, breathe: 0, brow: 0.1, gazeX: 0, gazeY: 0, lids: 0, curl: 0.35 };
    let rate = 5;
    this.breath = ease(this.breath, 0, 6, step);
    if (part === 'reach') Object.assign(goal, { nod: 0.12, brow: 0.8, smile: 0.8, gazeY: 0.05 });
    else if (part === 'tug') Object.assign(goal, { bow: 0.12 - this.#pull(s) * 0.35, nod: 0.18, brow: -0.7, smile: 0, purse: 0.25 * this.#pull(s), puff: 0.3 * this.#pull(s), lids: 0.35 * this.#pull(s) });
    else if (part === 'lift') Object.assign(goal, { nod: -0.05, brow: 1, smile: 0.9 });
    else if (part === 'admire') Object.assign(goal, { tilt: 0.2 * sin(s * PI * 1.1), nod: 0.0, brow: 0.9, smile: 1.15, gazeY: 0.04 });
    else if (part === 'inhale') Object.assign(goal, { bow: -0.30 * smooth(0, 0.8, s), nod: -0.24 * smooth(0, 0.8, s), breathe: 1.25 * smooth(0, 0.85, s), purse: 0.45, puff: 0.35 * smooth(0.5, 1, s), smile: 0, lids: 1.0 * smooth(0.25, 0.7, s), brow: 1 });
    else if (part === 'blow') {
      const on = smooth(0, 0.06, s) * smooth(1, 0.82, s);
      this.breath = max(this.breath, on);
      Object.assign(goal, { bow: 0.14 * on, nod: -0.10 * on, breathe: 1.2 * (1 - smooth(0.02, 0.8, s)) - 0.2, purse: on, puff: on * (1.15 - 0.5 * s), smile: 0, lids: 0.55 * on, brow: 0.25 });
      rate = 9;
    } else if (part === 'watch') {
      Object.assign(goal, { nod: -0.30 * smooth(0, 0.2, s) * smooth(1, 0.8, s), bow: -0.1, smile: 1.2, brow: 1.2 * smooth(0.6, 0.1, s) + 0.2, look: -0.12 * sin(s * 5), gazeY: 0.16 * smooth(0, 0.15, s), gazeX: 0.10 * sin(t * 0.9), purse: 0.25 * smooth(0.18, 0.02, s) });
      rate = 3.2;
    } else {
      Object.assign(goal, { gazeX: 0.16 * sin(this.time * 0.7), look: 0.14 * sin(this.time * 0.55), smile: 0.75 });
    }
    for (const key of Object.keys(goal)) p[key] = ease(p[key], goal[key], rate, step);
  }

  /** Keeps a picked stalk in the hands. */
  #carry(part, s) {
    const { clock, place } = this;
    if (!['lift', 'admire', 'inhale', 'blow', 'watch'].includes(part)) return;
    const { rig } = this.fairy;
    q.copy(rig.facing);
    // Hold it steady even as the body leans.
    q2.setFromAxisAngle(UP, this.yaw);
    q.slerp(q2, 0.7);
    const drop = part === 'watch' ? smooth(0.10, 0.34, s) : 0;
    const near = part === 'blow' ? 0.02 : part === 'inhale' ? -0.015 * smooth(0, 1, s) : 0;
    const head = v.copy(HOLD).add(w.set(0, -0.34 * drop, near - 0.13 * drop)).applyQuaternion(q).add(place).clone();
    const axis = w.copy(LEAN).setX(LEAN.x - 0.5 * drop).normalize().applyQuaternion(q).clone();
    if (part === 'blow') {
      // The breath pushes the light head away.
      head.addScaledVector(this.toward, 0.035 * this.breath + 0.006 * this.breath * sin(this.time * 31));
      axis.addScaledVector(this.toward, 0.16 * this.breath).normalize();
    }
    const grown = part === 'lift' ? smooth(0, 0.85, s) : 1;
    const long = min(this.long, 0.80);
    const end = head.clone().addScaledVector(axis, -long);
    if (grown < 1) {
      head.lerpVectors(this.from.head, head, grown);
      axis.lerpVectors(this.from.axis, axis, grown).normalize();
      end.copy(head).addScaledVector(axis, -this.long + (this.long - long) * grown);
    }
    if (part === 'watch' && s > 0.55) {
      // Let go, and the bare stalk tumbles into the grass.
      const fall = s * PARTS.watch - 0.55 * PARTS.watch;
      this.loose ??= { head: head.clone(), end: end.clone() };
      const spin = fall * 2.4;
      const middle = this.loose.head.clone().add(this.loose.end).multiplyScalar(0.5);
      middle.y -= 0.7 * fall * fall;
      middle.x += fall * 0.12;
      const half = this.loose.head.clone().sub(this.loose.end).multiplyScalar(0.5).applyAxisAngle(w.set(0.3, 0.2, 1).normalize(), -spin);
      clock.head.copy(middle).add(half);
      clock.end.copy(middle).sub(half);
      clock.axis.copy(half).normalize();
      clock.middle.copy(middle);
      if (middle.y < 0) {
        this.flight.drop(clock);
      }
      return;
    }
    this.loose = undefined;
    clock.head.copy(head);
    clock.axis.copy(axis);
    clock.end.copy(end);
    clock.middle.copy(end).lerp(head, 0.55).addScaledVector(windAt(place.x, place.z, w), -0.03);
  }

  #reach(step, rig) {
    const { part, clock } = this;
    const s = min(1, this.t / PARTS[part]);
    const holdBoth = part === 'reach' ? smooth(0.15, 0.85, s) : ['tug', 'lift', 'admire', 'inhale', 'blow'].includes(part) ? 1 : 0;
    const time = this.time;
    q.copy(rig.facing);
    this.hands.forEach((hand, i) => {
      const side = i ? -1 : 1;
      // One hand keeps the bare stalk a moment longer.
      const holds = part === 'watch' ? (i ? smooth(0.55, 0.5, s) : smooth(0.12, 0.02, s)) : holdBoth;
      hand.hold = part === 'reach' ? holds : ease(hand.hold, holds, 10, step);
      const free = { at: [0.235 * side, 0.60, 0.03], along: [0.55 * side, -0.55, 0.45], thumb: [-0.2 * side, 0.4, 1], elbow: [0.6 * side, -0.4, -1], curl: 0.35 };
      if (part === 'fly') {
        const wave = sin(time * 1.7 + i * 1.8);
        free.at = [(0.245 + 0.01 * wave) * side, 0.655 + 0.03 * wave, -0.02 + 0.03 * wave];
        free.along = [0.8 * side, -0.15 + 0.2 * wave, 0.05];
      } else if (part === 'watch') {
        if (i === 0) {
          // Reaching after them
          const up = smooth(0.05, 0.35, s) * smooth(1, 0.8, s);
          free.at = [0.12, 0.62 + 0.20 * up + 0.012 * sin(time * 1.6), 0.10 + 0.10 * up];
          free.along = [0.1, -0.1 + 0.75 * up, 0.8];
          free.thumb = [-0.8, 0.5, 0.1];
          free.elbow = [0.5, -1, -0.3];
          free.curl = 0.22 + 0.1 * sin(time * 1.6);
        } else if (s > 0.5) {
          // And a hand to the heart
          free.at = [-0.075, 0.665, 0.085];
          free.along = [0.85, 0.45, -0.12];
          free.thumb = [-0.4, 0.85, 0.25];
          free.elbow = [-0.8, -0.8, 0];
          free.curl = 0.25;
        }
      }
      const rate = part === 'fly' ? 4 : 5.5;
      const toward = (now, goal) => goal.forEach((g, c) => now.setComponent(c, ease(now.getComponent(c), g, rate, step)));
      toward(hand.at, free.at);
      toward(hand.along, free.along);
      toward(hand.thumb, free.thumb);
      toward(hand.elbow, free.elbow);
      hand.curl = ease(hand.curl, free.curl, rate, step);

      const out = rig.hands[i];
      out.at.copy(hand.at).sub(HIPS).applyQuaternion(q).add(this.place);
      out.along.copy(hand.along).applyQuaternion(q).normalize();
      out.thumb.copy(hand.thumb).applyQuaternion(q);
      out.elbow.copy(hand.elbow).applyQuaternion(q);
      out.curl = hand.curl;
      if (hand.hold > 0.001) {
        // Close round the stalk, thumb side up it
        const axis = clock.axis;
        const grip = new Vector3().copy(clock.head).addScaledVector(axis, -GRIP[i]);
        const along = new Vector3(-0.50 * side, 0.1, 0.86).applyQuaternion(q);
        along.addScaledVector(axis, -along.dot(axis)).normalize();
        const palm = i ? new Vector3().crossVectors(axis, along) : new Vector3().crossVectors(along, axis);
        const wrist = grip.addScaledVector(along, -0.040).addScaledVector(palm, -0.0135);
        const h = hand.hold;
        // Swing in from the side rather than straight through the stalk.
        const arc = part === 'reach' ? sin(h * PI) * 0.05 : 0;
        out.at.lerp(wrist, h).addScaledVector(palm, -arc);
        out.along.lerp(along, h).normalize();
        out.thumb.lerp(axis, h);
        out.elbow.lerp(v.set(0.75 * side, -0.85, -0.35).applyQuaternion(q), h);
        out.curl += (1.12 * smooth(0.75, 1, h) + 0.15 * (1 - smooth(0.75, 1, h)) - out.curl) * h;
      }
    });
  }

  #lag(spring, moving, step, gain, most) {
    windAt(this.place.x, this.place.z, v);
    const goal = moving.clampLength(0, 3).multiplyScalar(-gain).addScaledVector(v, 0.05).clampLength(0, most);
    const n = Math.ceil(step / 0.017) || 1;
    for (let i = 0; i < n; i++) {
      const h = step / n;
      spring.speed.addScaledVector(w.copy(goal).sub(spring.at), 70 * h).multiplyScalar(exp(-7 * h));
      spring.at.addScaledVector(spring.speed, h);
    }
    spring.at.clampLength(0, most * 1.3);
  }

  /** Breath you can see, and glitter off the wings. */
  #breatheOut(step) {
    const { flight, mouth, toward } = this;
    const many = (rate) => Math.floor(rate * step + Math.random());
    for (let i = many(this.breath > 0.3 ? 150 * this.breath : 0); i > 0; i--) {
      const r = () => (Math.random() - 0.5) * 0.55;
      const fast = 1.2 + Math.random() * 1.4;
      flight.sparkle(mouth.x, mouth.y, mouth.z, toward.x * fast + r(), toward.y * fast + r(), toward.z * fast + r(), [0.55, 0.75, 1.0], 0.35 + Math.random() * 0.5, 0.4 + Math.random() * 0.7);
    }
    for (let i = many(16 + this.velocity.length() * 55); i > 0; i--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const far = 0.15 + Math.random() * 0.4;
      this.fairy.rig.point('chest', [side * far, 0.74 + (Math.random() - 0.35) * 0.35, -0.08 - far * 0.45], v);
      const tone = Math.random();
      flight.sparkle(v.x, v.y, v.z, (Math.random() - 0.5) * 0.08, -0.06 - Math.random() * 0.06, (Math.random() - 0.5) * 0.08, tone < 0.4 ? [1, 0.75, 0.3] : tone < 0.7 ? [0.4, 0.85, 1] : [0.9, 0.5, 1], 0.4 + Math.random() * 0.6, 0.9 + Math.random() * 1.2);
    }
  }
}
