// Everything that moves: breathing, rocking, the coiled tail, the turning head,
// and two eyes that each look where they like.

import { DataTexture, FloatType, Matrix4, NearestFilter, Quaternion, RGBAFormat, Vector2, Vector3, Vector4 } from 'three';
import { EYE, NECK, TAIL, headToWorld } from './anatomy.js';
import { TAIL_JOINTS } from './skin-glsl.js';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Slow, never quite repeating, between -1 and 1. */
const wander = (t, seed) => (Math.sin(t + seed) + Math.sin(t * 0.61 + seed * 2.3) + Math.sin(t * 0.37 + seed * 4.1)) / 3;

const neck = new Vector3(...NECK);
const WIDEST = 0.62; // how far an eye can turn, in radians
const forward = [1, -1].map((side) => new Vector3(EYE.axis[0], EYE.axis[1], EYE.axis[2] * side).normalize());

export class Motion {
  constructor() {
    this.time = 40 * Math.random();
    this.tail = new DataTexture(new Float32Array(TAIL_JOINTS * 3 * 4), TAIL_JOINTS, 3, RGBAFormat, FloatType);
    this.tail.minFilter = this.tail.magFilter = NearestFilter;
    this.uniforms = {
      uTail: { value: this.tail },
      uHeadTurn: { value: new Vector4(0, 1, 0, 0) },
      uEyeTurn: { value: [new Vector4(0, 1, 0, 0), new Vector4(0, 1, 0, 0)] },
      uBlink: { value: new Vector2() },
      uSway: { value: new Vector4() },
      uBreath: { value: 0 },
      uThroat: { value: 0 },
    };
    this.head = new Quaternion();
    this.eyes = [1, -1].map((side, i) => ({
      side,
      center: new Vector3(...headToWorld([EYE.center[0], EYE.center[1], EYE.center[2] * side])),
      forward: forward[i],
      now: forward[i].clone(),
      wanted: forward[i].clone(),
      turn: new Quaternion(),
      next: 0.6 + i,
      blink: 3 + 4 * Math.random(),
      ball: new Matrix4(),
    }));
    this.watching = null; // a place to look at
    this.update(0, null);
  }

  #curl(time) {
    const length = TAIL.start - TAIL.end;
    const step = length / (TAIL_JOINTS - 1);
    const { data } = this.tail.image;
    const tight = 1 + 0.07 * wander(time * 0.23, 1);
    const tip = 1 + 0.3 * wander(time * 0.4, 5);
    const lift = 0.1 * wander(time * 0.19, 8);
    let [x, y, z] = [TAIL.start, TAIL.y, 0];
    let bend = 0;
    for (let i = 0; i < TAIL_JOINTS; i++) {
      const s = i * step;
      const radius = 0.41 - 0.355 * Math.max(0, (s - 0.55) / (length - 0.55));
      const curve = (-0.35 + 2 * lift) * smooth(0, 0.2, s) * (1 - smooth(0.3, 0.6, s)) + (smooth(0.4, 0.75, s) / radius) * tight * (1 + (tip - 1) * smooth(1.5, 2.3, s));
      const aside = 0.44 * smooth(0, 0.25, s) * (1 - smooth(0.55, 1, s)) + 0.05 * wander(time * 0.3, 3) * smooth(0.5, 1.5, s);
      const along = [-Math.cos(bend) * Math.cos(aside), -Math.sin(bend) * Math.cos(aside), Math.sin(aside)];
      data.set([x, y, z, 0], i * 4);
      data.set([...along, 0], (TAIL_JOINTS + i) * 4);
      data.set([-Math.sin(bend), Math.cos(bend), 0, 0], (2 * TAIL_JOINTS + i) * 4);
      x += along[0] * step;
      y += along[1] * step;
      z += along[2] * step;
      bend += curve * step;
    }
    this.tail.needsUpdate = true;
  }

  /** Points down the middle of the animal now, each with where it is on the resting sculpture. For finding clicks. */
  spine() {
    const points = [];
    const { data } = this.tail.image;
    const { x, y, z } = this.uniforms.uSway.value;
    for (let i = 0; i < TAIL_JOINTS; i += 2) {
      const down = i / (TAIL_JOINTS - 1);
      points.push({ now: new Vector3(data[i * 4] + x, data[i * 4 + 1] + y, data[i * 4 + 2] + z), rest: [TAIL.start + (TAIL.end - TAIL.start) * down, TAIL.y, 0], radius: 0.11 - 0.09 * down });
    }
    for (let px = -0.95; px < 0.7; px += 0.06) {
      const bulk = Math.sin(((px + 1.3) / 2.6) * Math.PI);
      for (const up of [-0.35, 0, 0.35]) {
        const rest = [px, 0.56 + up * bulk * 0.75, 0.12 * bulk];
        points.push({ now: new Vector3(...rest), rest, radius: 0.16 });
      }
    }
    for (const [hx, hy, r] of [[-0.3, 0.2, 0.11], [-0.1, 0.05, 0.18], [0.1, -0.02, 0.17], [0.3, -0.02, 0.11]]) {
      const rest = headToWorld([hx, hy, 0.05]);
      points.push({ now: new Vector3(...rest).sub(neck).applyQuaternion(this.head).add(neck), rest, radius: r });
    }
    return points;
  }

  update(step, watching) {
    this.time += step;
    const { time, uniforms } = this;
    uniforms.uBreath.value = 0.5 + 0.5 * Math.sin(time * 1.25 + 0.5 * Math.sin(time * 0.31));
    uniforms.uThroat.value = Math.max(0, Math.sin(time * 1.25 - 0.8)) * (0.6 + 0.4 * wander(time * 0.2, 2));

    // Chameleons rock back and forth like a leaf in the wind, in bouts.
    const bout = smooth(0, 0.6, wander(time * 0.21, 6));
    const rock = Math.sin(time * 2.6) * bout;
    uniforms.uSway.value.set(0.02 * wander(time * 0.5, 4) + 0.016 * rock, 0.007 * wander(time * 0.4, 9) - 0.003 * Math.abs(rock), 0.008 * wander(time * 0.45, 7), 0.035 * wander(time * 0.5, 2) + 0.012 * rock);

    this.#curl(time);

    // The head follows what it watches, a little and slowly.
    let yaw = 0.2 * wander(time * 0.23, 3);
    let pitch = 0.07 * wander(time * 0.31, 5) + 0.02;
    if (watching) {
      yaw = Math.min(0.35, Math.max(-0.3, 0.32 * Math.atan2(watching.z, watching.x - neck.x)));
      pitch = Math.min(0.16, Math.max(-0.16, 0.25 * (watching.y - 0.6)));
    }
    const ease = 1 - Math.exp(-1.4 * step);
    this.yaw = (this.yaw ?? yaw) + (yaw - (this.yaw ?? yaw)) * ease;
    this.pitch = (this.pitch ?? pitch) + (pitch - (this.pitch ?? pitch)) * ease;
    this.head.setFromAxisAngle(new Vector3(0, 1, 0), -this.yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), this.pitch));
    writeTurn(this.head, uniforms.uHeadTurn.value);

    const undo = this.head.clone().invert();
    const sway = uniforms.uSway.value;
    this.eyes.forEach((eye, i) => {
      eye.next -= step;
      const seen = watching?.clone().sub(neck).applyQuaternion(undo).add(neck).sub(eye.center).normalize();
      if (seen && seen.angleTo(eye.forward) < 1.35) {
        eye.wanted.copy(seen);
        eye.next = 0.5;
      } else if (eye.next < 0) {
        // A new thing to look at, somewhere else entirely.
        const a = Math.random() * Math.PI * 2;
        const far = Math.sqrt(Math.random()) * 1.1;
        eye.wanted.copy(eye.forward).add(new Vector3(Math.cos(a) * far, Math.sin(a) * far * 0.8, 0)).normalize();
        eye.next = 0.7 + 3.2 * Math.random() ** 2;
      }
      const angle = eye.forward.angleTo(eye.wanted);
      if (angle > WIDEST) eye.wanted.lerpVectors(eye.forward, eye.wanted, WIDEST / angle).normalize();
      eye.now.lerp(eye.wanted, 1 - Math.exp(-9 * step)).normalize();
      eye.turn.setFromUnitVectors(eye.forward, eye.now);
      writeTurn(eye.turn, uniforms.uEyeTurn.value[i]);

      eye.blink -= step;
      if (eye.blink < -0.42) eye.blink = 4 + 7 * Math.random();
      uniforms.uBlink.value.setComponent(i, eye.blink < 0 ? Math.sin((Math.PI * -eye.blink) / 0.42) ** 0.6 : 0);

      const place = eye.center.clone().addScaledVector(eye.now, EYE.reach).sub(neck).applyQuaternion(this.head).add(neck);
      const y = place.y;
      place.add(new Vector3(sway.x, sway.y - place.z * sway.w, sway.z + (0.15 - y) * sway.w));
      const facing = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), eye.now).premultiply(this.head);
      eye.ball.compose(place, facing, new Vector3(1, 1, 1));
    });
  }
}

function writeTurn(quaternion, target) {
  const q = quaternion.w < 0 ? new Quaternion(-quaternion.x, -quaternion.y, -quaternion.z, -quaternion.w) : quaternion;
  const s = Math.hypot(q.x, q.y, q.z);
  if (s < 1e-5) target.set(0, 1, 0, 0);
  else target.set(q.x / s, q.y / s, q.z / s, 2 * Math.atan2(s, q.w));
}
