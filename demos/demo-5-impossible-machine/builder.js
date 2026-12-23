// Collects the parts of a machine. Parts of the same shape are drawn together.

import { DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Vector3 } from 'three';
import { KINDS } from './metal.js';

export const STRIDE = 28; // numbers per part
const LAYOUT = ['aX', 'aY', 'aZ', 'aMove', 'aLook', 'aShift', 'aBurst'];
const cache = new Map(); // geometry by name, shared by every machine

/** A position with its own directions. Parts are placed in one of these. */
export class Frame {
  constructor(o, x, y, z) {
    Object.assign(this, { o, x, y, z: z ?? x.clone().cross(y) });
  }

  static facing(o, z, x) {
    return new Frame(o.clone(), x.clone(), z.clone().cross(x), z.clone());
  }

  at(x, y = 0, z = 0) {
    return new Frame(this.point(x, y, z), this.x, this.y, this.z);
  }

  point(x, y, z) {
    return this.o.clone().addScaledVector(this.x, x).addScaledVector(this.y, y).addScaledVector(this.z, z);
  }

  /** Turned about its own z. */
  turn(a) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return new Frame(this.o, this.x.clone().multiplyScalar(c).addScaledVector(this.y, s), this.y.clone().multiplyScalar(c).addScaledVector(this.x, -s), this.z);
  }

  /** The same place, with z pointing along what was x (then y, then z). */
  roll() {
    return new Frame(this.o, this.y, this.z, this.x);
  }
}

export class Builder {
  constructor(view, random) {
    this.view = view;
    this.random = random;
    this.groups = new Map();
    this.gems = []; // where the bright stones are, for lighting
    this.shift = [0, 0, 0, 0];
    this.t = 0;
    this.out = new Vector3();
  }

  depth(p) {
    return p.dot(this.view) / this.view.lengthSq();
  }

  /** Slides everything added next so that the line from a to b sits at depths `from` to `to`. */
  slide(a, b, from, to) {
    const along = b.clone().sub(a);
    const length = along.length();
    along.divideScalar(length);
    const slope = (to - from - (this.depth(b) - this.depth(a))) / length;
    const g = along.multiplyScalar(slope);
    this.shift = [g.x, g.y, g.z, from - this.depth(a) - g.dot(a)];
    return this;
  }

  still() {
    this.shift = [0, 0, 0, 0];
    return this;
  }

  shown(p) {
    const [x, y, z, w] = this.shift;
    return p.clone().addScaledVector(this.view, x * p.x + y * p.y + z * p.z + w);
  }

  /** Adds one part. `make` builds the shape the first time its name is used. */
  add(set, name, make, frame, { look = [0, 0, 0, 0], move = [0, 0, 0, 0], scale = 1, out = this.out } = {}) {
    const key = `${set}|${name}`;
    if (!cache.has(name)) cache.set(name, make());
    if (!this.groups.has(key)) this.groups.set(key, { set, geometry: cache.get(name), data: [] });
    const { o, x, y, z } = frame;
    this.groups.get(key).data.push(
      x.x * scale, y.x * scale, z.x * scale, o.x,
      x.y * scale, y.y * scale, z.y * scale, o.y,
      x.z * scale, y.z * scale, z.z * scale, o.z,
      ...move, ...look, ...this.shift, out.x, out.y, out.z, this.t,
    );
  }

  metal(kind, name, make, frame, { tint = 0, cover = 0, ...rest } = {}) {
    this.add('metal', name, make, frame, { look: [KINDS[kind], this.random(), tint, cover], ...rest });
  }

  /** `bend` is how curved the reflections look, `cover` marks glass that replaces iron in glass mode. */
  pane(name, make, frame, { bend = 1, cover = 0, ...rest } = {}) {
    this.add('pane', name, make, frame, { look: [0, this.random(), bend, cover], ...rest });
  }

  build() {
    return [...this.groups.values()].map(({ set, geometry, data }) => ({ set, geometry: instanced(geometry, new Float32Array(data)) }));
  }
}

export function instanced(shape, data, changing = false) {
  const geometry = new InstancedBufferGeometry();
  geometry.index = shape.index;
  for (const name of ['position', 'normal', 'wear']) geometry.setAttribute(name, shape.attributes[name]);
  const buffer = new InstancedInterleavedBuffer(data, STRIDE);
  if (changing) buffer.setUsage(DynamicDrawUsage);
  LAYOUT.forEach((name, i) => geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, i * 4)));
  geometry.instanceCount = data.length / STRIDE;
  geometry.userData.buffer = buffer;
  return geometry;
}
