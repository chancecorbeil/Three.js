// The fairy's skeleton: takes a pose and works out where every bone is.

import { Matrix4, Quaternion, Vector3 } from 'three';
import { BONES, JOINT } from './skeleton.js';

export const INDEX = Object.fromEntries(BONES.map(([name], i) => [name, i]));
const rest = Object.fromEntries(Object.entries(JOINT).map(([name, at]) => [name, new Vector3(...at)]));
const between = (a, b) => rest[b].clone().sub(rest[a]).normalize();
const FORE = new Vector3(0, 0, 1);
const [m, m2, x, y, z] = [new Matrix4(), new Matrix4(), new Vector3(), new Vector3(), new Vector3()];
/** The turn that takes direction a and its companion n to b and q. */
const swing = (a, n, b, q, out) => {
  m.makeBasis(x.copy(a), y.copy(n), z.crossVectors(a, n)).transpose();
  m2.makeBasis(x.copy(b), y.copy(q), z.crossVectors(b, q));
  return out.setFromRotationMatrix(m2.multiply(m));
};
const square = (v, to) => v.addScaledVector(to, -v.dot(to)).normalize();

const SIDES = ['L', 'R'].map((side) => {
  const upper = between(`arm${side}`, `forearm${side}`);
  const lower = between(`forearm${side}`, `hand${side}`);
  const s = side === 'L' ? 1 : -1;
  return {
    side, s, upper, lower,
    upperHinge: square(new Vector3().crossVectors(upper, FORE), upper),
    lowerHinge: square(new Vector3().crossVectors(lower, FORE), lower),
    upperLong: rest[`arm${side}`].distanceTo(rest[`forearm${side}`]),
    lowerLong: rest[`forearm${side}`].distanceTo(rest[`hand${side}`]),
    along: new Vector3(s * Math.SQRT1_2, -Math.SQRT1_2, 0), // the way fingers point
    curl: new Vector3(0, 0, -s),
  };
});

export class Rig {
  constructor() {
    this.turn = BONES.map(() => new Quaternion()); // each bone's own bend
    this.world = BONES.map(() => ({ q: new Quaternion(), p: new Vector3() }));
    this.matrices = BONES.map(() => new Matrix4());
    this.place = new Vector3();
    this.facing = new Quaternion();
    this.hands = SIDES.map(() => ({ at: new Vector3(), along: new Vector3(1, 0, 0), thumb: new Vector3(0, 0, 1), elbow: new Vector3(0, -1, 0), curl: 0.3 }));
  }

  bend(name, pitch, yaw = 0, roll = 0) {
    const [a, b, c] = [Math.sin(pitch / 2), Math.sin(yaw / 2), Math.sin(roll / 2)];
    const [d, e, f] = [Math.cos(pitch / 2), Math.cos(yaw / 2), Math.cos(roll / 2)];
    this.turn[INDEX[name]].set(a * e * f + d * b * c, d * b * f - a * e * c, d * e * c + a * b * f, d * e * f - a * b * c);
  }

  /** A point given as it is at rest, moved with one bone. */
  point(name, [a, b, c], out = new Vector3()) {
    const { q, p } = this.world[INDEX[name]];
    return out.set(a, b, c).sub(rest[name]).applyQuaternion(q).add(p);
  }

  solve() {
    const { world, turn } = this;
    BONES.forEach(([name, parent], i) => {
      if (parent) {
        const from = world[INDEX[parent]];
        world[i].q.copy(from.q).multiply(turn[i]);
        world[i].p.copy(rest[name]).sub(rest[parent]).applyQuaternion(from.q).add(from.p);
      } else {
        world[i].q.copy(this.facing).multiply(turn[i]);
        world[i].p.copy(this.place);
      }
      const arm = /^(arm|forearm|hand|fingers|tips|thumb)[LR]$/.exec(name);
      if (arm) this.#arm(arm[1], SIDES[name.endsWith('L') ? 0 : 1], world[i], this.hands[name.endsWith('L') ? 0 : 1]);
      const { q, p } = world[i];
      this.matrices[i].makeRotationFromQuaternion(q);
      m.makeTranslation(-rest[name].x, -rest[name].y, -rest[name].z);
      this.matrices[i].setPosition(p).multiply(m);
    });
  }

  #arm(part, arm, bone, hand) {
    const { q, p } = bone;
    if (part === 'arm') {
      // Two lengths and a target make a triangle; the elbow says which way it lies.
      const reach = new Vector3().copy(hand.at).sub(p);
      const d = Math.min(Math.max(reach.length(), 0.03), (arm.upperLong + arm.lowerLong) * 0.995);
      reach.normalize();
      const pole = square(hand.elbow.clone().normalize(), reach);
      const cos = (arm.upperLong ** 2 + d * d - arm.lowerLong ** 2) / (2 * arm.upperLong * d);
      const upper = reach.clone().multiplyScalar(cos).addScaledVector(pole, Math.sqrt(Math.max(0, 1 - cos * cos)));
      arm.normal = new Vector3().crossVectors(reach, pole).negate();
      arm.target = p.clone().addScaledVector(reach, d);
      swing(arm.upper, arm.upperHinge, upper, arm.normal, q);
    } else if (part === 'forearm') {
      const lower = arm.target.clone().sub(p).normalize();
      swing(arm.lower, arm.lowerHinge, lower, arm.normal, q);
      const along = hand.along.clone().normalize();
      const thumb = square(hand.thumb.clone(), along);
      arm.hand = swing(arm.along, FORE, along, thumb, new Quaternion());
      // The forearm shares the wrist's twist.
      const twist = q.clone().invert().multiply(arm.hand);
      let angle = 2 * Math.atan2(twist.x * arm.lower.x + twist.y * arm.lower.y + twist.z * arm.lower.z, twist.w);
      angle = Math.atan2(Math.sin(angle), Math.cos(angle));
      q.multiply(new Quaternion().setFromAxisAngle(arm.lower, angle * 0.5));
    } else if (part === 'hand') q.copy(arm.hand);
    else if (part === 'thumb') q.multiply(new Quaternion().setFromAxisAngle(arm.along, hand.curl * 0.55)).multiply(new Quaternion().setFromAxisAngle(arm.curl, hand.curl * 0.25));
    else q.multiply(new Quaternion().setFromAxisAngle(arm.curl, hand.curl * (part === 'fingers' ? 1.05 : 1.2)));
  }
}
