// Works out where every bone is. Bones can be bent one by one, and legs can be told where to put their feet.

import { Matrix4, Quaternion, Vector3 } from 'three';

const [m, m2, x, y, z] = [new Matrix4(), new Matrix4(), new Vector3(), new Vector3(), new Vector3()];
/** The turn that takes direction a and its companion n to b and q. */
export const swing = (a, n, b, q, out = new Quaternion()) => {
  m.makeBasis(x.copy(a), y.copy(n), z.crossVectors(a, n)).transpose();
  m2.makeBasis(x.copy(b), y.copy(q), z.crossVectors(b, q));
  return out.setFromRotationMatrix(m2.multiply(m));
};
const square = (v, to) => v.addScaledVector(to, -v.dot(to)).normalize();
const UP = new Vector3(0, 1, 0);
const [reach, pole, first, second, normal, elbow] = Array.from({ length: 6 }, () => new Vector3());

export class Rig {
  /** limbs: [upper bone, lower bone, foot bone, the bone after it or null]. */
  constructor(bones, limbs = []) {
    this.bones = bones;
    this.index = Object.fromEntries(bones.map(([name], i) => [name, i]));
    this.parent = bones.map(([, parent]) => (parent ? this.index[parent] : -1));
    this.rest = bones.map(([, , at]) => new Vector3(...at));
    this.turn = bones.map(() => new Quaternion());
    this.world = bones.map(() => ({ q: new Quaternion(), p: new Vector3() }));
    this.matrices = bones.map(() => new Matrix4());
    this.place = this.rest[0].clone(); // of the first bone
    this.root = new Matrix4(); // from the animal to the world
    this.limbs = limbs.map(([a, b, c, tip]) => {
      const [i, j, k] = [a, b, c].map((name) => this.index[name]);
      const upper = this.rest[j].clone().sub(this.rest[i]);
      const lower = this.rest[k].clone().sub(this.rest[j]);
      const limb = { i, j, k, long: upper.length(), short: lower.length(), upper: upper.normalize(), lower: lower.normalize() };
      limb.bend = new Vector3().crossVectors(limb.upper, limb.lower).normalize();
      limb.along = this.rest[this.index[tip]].clone().sub(this.rest[k]).setY(0).normalize();
      return Object.assign(limb, { goal: new Vector3(), pole: new Vector3(0, 1, 0), foot: new Quaternion() });
    });
    this.byBone = new Map(this.limbs.flatMap((limb) => [[limb.i, [limb, 0]], [limb.j, [limb, 1]], [limb.k, [limb, 2]]]));
  }

  bend(name, pitch, yaw = 0, roll = 0) {
    const [a, b, c] = [Math.sin(pitch / 2), Math.sin(yaw / 2), Math.sin(roll / 2)];
    const [d, e, f] = [Math.cos(pitch / 2), Math.cos(yaw / 2), Math.cos(roll / 2)];
    this.turn[this.index[name]].set(a * e * f + d * b * c, d * b * f - a * e * c, d * e * c + a * b * f, d * e * f - a * b * c);
  }

  /** The turn for a limb's foot to point along `along` with its sole facing away from `up`. */
  footing(limb, along, up = UP, out = new Quaternion()) {
    first.copy(along).normalize();
    return swing(limb.along, UP, first, square(second.copy(up), first), out);
  }

  /** Where a point given at rest is now, in the world. */
  point(name, [a, b, c], out = new Vector3()) {
    return out.set(a, b, c).applyMatrix4(this.matrices[this.index[name]]);
  }

  solve() {
    this.bones.forEach((_, i) => {
      const { q, p } = this.world[i];
      const from = this.parent[i];
      if (from < 0) {
        q.copy(this.turn[i]);
        p.copy(this.place);
      } else {
        q.copy(this.world[from].q).multiply(this.turn[i]);
        p.copy(this.rest[i]).sub(this.rest[from]).applyQuaternion(this.world[from].q).add(this.world[from].p);
      }
      const part = this.byBone.get(i);
      if (part) this.#limb(...part, q, p);
      this.matrices[i].makeRotationFromQuaternion(q).setPosition(p);
      m.makeTranslation(-this.rest[i].x, -this.rest[i].y, -this.rest[i].z);
      this.matrices[i].multiply(m).premultiply(this.root);
    });
  }

  #limb(limb, part, q, p) {
    const { long, short } = limb;
    if (part === 0) {
      // Two lengths and a goal make a triangle; the pole says which way the knee points.
      reach.copy(limb.goal).sub(p);
      const d = Math.min(Math.max(reach.length(), Math.abs(long - short) + 0.06), (long + short) * 0.995);
      reach.normalize();
      square(pole.copy(limb.pole).normalize(), reach);
      const c = (long ** 2 + d * d - short ** 2) / (2 * long * d);
      first.copy(reach).multiplyScalar(c).addScaledVector(pole, Math.sqrt(Math.max(0, 1 - c * c)));
      normal.crossVectors(pole, reach);
      elbow.copy(p).addScaledVector(first, long);
      second.copy(p).addScaledVector(reach, d).sub(elbow).normalize();
      swing(limb.upper, limb.bend, first, normal, q);
      limb.next = swing(limb.lower, limb.bend, second, normal, limb.next ?? new Quaternion());
    } else q.copy(part === 1 ? limb.next : limb.foot);
  }
}
