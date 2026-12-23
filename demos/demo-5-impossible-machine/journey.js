// The glass marbles, which travel round and round a loop that has no end.

import { Matrix4, Quaternion, Vector3 } from 'three';
import { STRIDE, instanced } from './builder.js';
import { ball } from './kit.js';

export const COLORS = {
  ruby: [0.95, 0.05, 0.08], topaz: [1.0, 0.50, 0.04], sapphire: [0.06, 0.16, 0.95], emerald: [0.03, 0.72, 0.24],
  amethyst: [0.55, 0.12, 0.90], aquamarine: [0.10, 0.80, 0.85], diamond: [0.85, 0.92, 1.0],
};
const shape = ball(1, 28, 14);
const UP = new Vector3(0, 1, 0);

export class Journey {
  constructor({ path, marbles, colors, view }) {
    this.path = path;
    this.options = marbles;
    this.view = view;
    this.lengths = path.map(({ from, to }) => from.distanceTo(to));
    this.total = this.lengths.reduce((a, b) => a + b, 0);
    this.count = marbles.count;
    this.colors = Array.from({ length: this.count }, (_, i) => COLORS[colors[i % colors.length]]);
    this.data = new Float32Array(this.count * STRIDE);
    this.geometry = instanced(shape, this.data, true);
    this.real = Array.from({ length: this.count }, () => new Vector3());
    this.shown = Array.from({ length: this.count }, () => new Vector3());
    this.update(0, 0);
  }

  update(turn, time) {
    const { path, lengths, total, options, view } = this;
    const { size, speed, hop = 0, lift = 0, rise = 0, drift = 0 } = options;
    const [along, lean, axis, spin, matrix] = [new Vector3(), new Vector3(), new Vector3(), new Quaternion(), new Matrix4()];
    for (let i = 0; i < this.count; i++) {
      let distance = (turn * speed * 0.5 + (i * total) / this.count) % total;
      if (distance < 0) distance += total;
      const travelled = distance;
      let leg = 0;
      while (leg < path.length - 1 && distance > lengths[leg]) distance -= lengths[leg++];
      const { from, to, near, fall } = path[leg];
      const t = Math.min(1, distance / lengths[leg]);
      const p = this.real[i].copy(from).lerp(to, t);
      const natural = p.dot(view) / view.lengthSq();
      const depth = typeof near === 'function' ? near : (at) => near[0] + (near[1] - near[0]) * at;
      along.copy(to).sub(from).normalize();
      const slide = depth(t) - natural;
      // It leans in depth just as the beam around it does.
      const d = 0.2 / lengths[leg];
      const slope = (depth(Math.min(1, t + d)) - depth(Math.max(0, t - d))) / ((Math.min(1, t + d) - Math.max(0, t - d)) * lengths[leg]) - along.dot(view) / view.lengthSq();
      lean.copy(along).multiplyScalar(slope);
      if (hop) {
        // One bounce from each step to the next, landing in its middle.
        const steps = distance / Math.hypot(1, rise);
        const f = steps - Math.floor(steps);
        p.y += lift + hop * 4 * f * (1 - f);
      } else p.y += fall ? lift : lift + drift * 0.3 * Math.sin(time * 1.7 + i * 2.1);
      if (drift && !fall) p.addScaledVector(axis.crossVectors(along, UP), drift * Math.sin(time * 0.6 + i * 1.7) * Math.min(1, 6 * t * (1 - t)));
      this.shown[i].copy(p).addScaledVector(view, slide);

      axis.crossVectors(UP, along);
      if (axis.lengthSq() < 0.01) axis.set(0, 0, 1);
      spin.setFromAxisAngle(axis.normalize(), (travelled / size) * (hop || drift ? 0.25 : 1));
      const e = matrix.makeRotationFromQuaternion(spin).elements;
      const at = i * STRIDE;
      this.data.set([
        e[0] * size, e[4] * size, e[8] * size, p.x, e[1] * size, e[5] * size, e[9] * size, p.y, e[2] * size, e[6] * size, e[10] * size, p.z,
        0, 0, 0, 0, ...this.colors[i], 0, lean.x, lean.y, lean.z, slide - lean.dot(p), 0, 0, 0, (i + 0.5) / this.count,
      ], at);
    }
    this.geometry.userData.buffer.needsUpdate = true;
  }
}
