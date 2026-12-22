// Turns the physics particles into one smooth mesh: a step of Loop
// subdivision, pushed out by the particles' own radius so blobs meet the
// glass and each other where the physics says they touch.
// The physics thread works out the vertices; the page only draws them.

import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three';
import { skinFor } from './physics.js';

const subdivisions = new WeakMap();

function subdivide(skin) {
  if (!subdivisions.has(skin)) subdivisions.set(skin, buildSubdivision(skin));
  return subdivisions.get(skin);
}

/**
 * How each fine vertex is mixed from the skin's particles. First the
 * particles' own vertices, as rows of 5 or 6 neighbours, then one new vertex
 * per edge, from its two ends and the two particles opposite.
 */
function buildSubdivision({ count, edges, triangles }) {
  const lists = Array.from({ length: count }, () => []);
  const middle = new Map();
  const ends = [];
  edges.forEach(({ a, b, opposite }, i) => {
    lists[a].push(b);
    lists[b].push(a);
    ends.push(a, b, ...opposite);
    middle.set(Math.min(a, b) * count + Math.max(a, b), count + i);
  });
  const around = [];
  const share = [];
  for (const list of lists) {
    share.push(3 / (8 * list.length));
    for (let k = 0; k < 6; k++) around.push(list[k] ?? -1);
  }

  const mid = (a, b) => middle.get(Math.min(a, b) * count + Math.max(a, b));
  const faces = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = triangles.slice(t, t + 3);
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    faces.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  return {
    around: Int32Array.from(around),
    share: Float64Array.from(share),
    ends: Int32Array.from(ends),
    faces: Int32Array.from(faces),
    count: count + edges.length,
  };
}

export const vertexCount = (blobs) => blobs * subdivide(skinFor(blobs)).count;

/** Writes the vertices for the current particle positions into `p` and `n`. */
export function writeSurface({ x, bodies, skin }, p, n) {
  const { around, share, ends, faces, count } = subdivide(skin);
  n.fill(0);

  bodies.forEach((body, b) => {
    const from = body.start * 3;
    const to = b * count * 3;

    for (let i = 0; i < skin.count; i++) {
      let sx = 0, sy = 0, sz = 0;
      for (let k = i * 6; k < i * 6 + 6; k++) {
        if (around[k] < 0) break;
        const j = from + around[k] * 3;
        sx += x[j]; sy += x[j + 1]; sz += x[j + 2];
      }
      const w = share[i];
      const own = from + i * 3;
      const v = to + i * 3;
      p[v] = 0.625 * x[own] + w * sx;
      p[v + 1] = 0.625 * x[own + 1] + w * sy;
      p[v + 2] = 0.625 * x[own + 2] + w * sz;
    }
    for (let e = 0, v = to + skin.count * 3; e < ends.length; e += 4, v += 3) {
      const a = from + ends[e] * 3, c = from + ends[e + 1] * 3;
      const o = from + ends[e + 2] * 3, q = from + ends[e + 3] * 3;
      p[v] = 0.375 * (x[a] + x[c]) + 0.125 * (x[o] + x[q]);
      p[v + 1] = 0.375 * (x[a + 1] + x[c + 1]) + 0.125 * (x[o + 1] + x[q + 1]);
      p[v + 2] = 0.375 * (x[a + 2] + x[c + 2]) + 0.125 * (x[o + 2] + x[q + 2]);
    }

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
      const l = 1 / (Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1);
      p[i] += (n[i] *= l) * grow;
      p[i + 1] += (n[i + 1] *= l) * grow;
      p[i + 2] += (n[i + 2] *= l) * grow;
    }
  });
}

/** The mesh the page draws, for a given number of blobs. */
export class BlobMesh {
  constructor(blobs) {
    this.blobs = blobs;
    const { faces, count } = subdivide(skinFor(blobs));
    this.perBlob = count;
    const attribute = () => new BufferAttribute(new Float32Array(blobs * count * 3), 3).setUsage(DynamicDrawUsage);
    this.position = attribute();
    this.normal = attribute();
    this.absorption = attribute();

    const index = new Uint32Array(blobs * faces.length);
    for (let b = 0; b < blobs; b++) for (let f = 0; f < faces.length; f++) index[b * faces.length + f] = faces[f] + b * count;

    this.geometry = new BufferGeometry();
    this.geometry.setIndex(new BufferAttribute(index, 1));
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('normal', this.normal);
    this.geometry.setAttribute('absorption', this.absorption);
  }

  /** How strongly blob `b` soaks up red, green and blue per unit of depth. */
  setAbsorption(b, rgb) {
    const { array } = this.absorption;
    const start = b * this.perBlob * 3;
    for (let i = 0; i < this.perBlob * 3; i++) array[start + i] = rgb[i % 3];
    this.absorption.needsUpdate = true;
  }

  /** Swaps in new vertices and returns the old arrays, to be filled again. */
  swap(position, normal) {
    const old = [this.position.array, this.normal.array];
    this.position.array = position;
    this.normal.array = normal;
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
    return old;
  }
}
