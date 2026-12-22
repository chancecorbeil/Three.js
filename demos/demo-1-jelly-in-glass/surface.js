// Turns the physics particles into one smooth mesh: a step of Loop
// subdivision, pushed out by the particles' own radius so blobs meet the
// glass and each other where the physics says they touch.

import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three';

const subdivisions = new WeakMap();

function subdivide(skin) {
  if (!subdivisions.has(skin)) subdivisions.set(skin, buildSubdivision(skin));
  return subdivisions.get(skin);
}

function buildSubdivision(skin) {
  const { count, edges, triangles } = skin;
  const neighbours = Array.from({ length: count }, () => []);
  const middle = new Map();
  edges.forEach(({ a, b }, i) => {
    neighbours[a].push(b);
    neighbours[b].push(a);
    middle.set(Math.min(a, b) * count + Math.max(a, b), count + i);
  });
  const mid = (a, b) => middle.get(Math.min(a, b) * count + Math.max(a, b));
  const faces = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = triangles.slice(t, t + 3);
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    faces.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  return { neighbours, faces, count: count + edges.length };
}

export class BlobSurface {
  constructor({ bodies, skin }) {
    this.bodies = bodies;
    this.skin = skin;
    this.fine = subdivide(skin);
    const { fine } = this;
    const total = bodies.length * fine.count;
    this.position = new BufferAttribute(new Float32Array(total * 3), 3).setUsage(DynamicDrawUsage);
    this.normal = new BufferAttribute(new Float32Array(total * 3), 3).setUsage(DynamicDrawUsage);
    this.absorption = new BufferAttribute(new Float32Array(total * 3), 3).setUsage(DynamicDrawUsage);

    const index = [];
    for (let b = 0; b < bodies.length; b++) for (const v of fine.faces) index.push(v + b * fine.count);

    this.geometry = new BufferGeometry();
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('normal', this.normal);
    this.geometry.setAttribute('absorption', this.absorption);
  }

  /** How strongly blob `b` soaks up red, green and blue per unit of depth. */
  setAbsorption(b, rgb) {
    const { array } = this.absorption;
    const { fine } = this;
    const start = b * fine.count * 3;
    for (let i = 0; i < fine.count * 3; i++) array[start + i] = rgb[i % 3];
    this.absorption.needsUpdate = true;
  }

  update(x) {
    const p = this.position.array;
    const n = this.normal.array;
    const { skin } = this;
    const { neighbours, faces, count } = this.fine;
    n.fill(0);

    this.bodies.forEach((body, b) => {
      const from = body.start * 3;
      const to = b * count * 3;

      for (let i = 0; i < skin.count; i++) {
        const around = neighbours[i];
        const w = 3 / (8 * around.length);
        for (let k = 0; k < 3; k++) {
          let sum = 0;
          for (const j of around) sum += x[from + j * 3 + k];
          p[to + i * 3 + k] = 0.625 * x[from + i * 3 + k] + w * sum;
        }
      }
      skin.edges.forEach(({ a, b: c, opposite }, e) => {
        const i = to + (skin.count + e) * 3;
        for (let k = 0; k < 3; k++) {
          p[i + k] =
            0.375 * (x[from + a * 3 + k] + x[from + c * 3 + k]) +
            0.125 * (x[from + opposite[0] * 3 + k] + x[from + opposite[1] * 3 + k]);
        }
      });

      for (let f = 0; f < faces.length; f += 3) {
        const i = to + faces[f] * 3, j = to + faces[f + 1] * 3, k = to + faces[f + 2] * 3;
        const ax = p[j] - p[i], ay = p[j + 1] - p[i + 1], az = p[j + 2] - p[i + 2];
        const bx = p[k] - p[i], by = p[k + 1] - p[i + 1], bz = p[k + 2] - p[i + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        n[i] += nx; n[i + 1] += ny; n[i + 2] += nz;
        n[j] += nx; n[j + 1] += ny; n[j + 2] += nz;
        n[k] += nx; n[k + 1] += ny; n[k + 2] += nz;
      }

      const grow = body.particleRadius * body.scale;
      for (let i = to; i < to + count * 3; i += 3) {
        const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
        for (let k = 0; k < 3; k++) p[i + k] += (n[i + k] /= l) * grow;
      }
    });

    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }
}
