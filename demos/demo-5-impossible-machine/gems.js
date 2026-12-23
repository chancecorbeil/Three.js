// Gem cuts. A cut is a list of flat facets [x, y, z, distance]: the gem is
// everything behind all of them. The same list makes the mesh and lets the
// shader follow light as it bounces around inside.

import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

/** Facets around z, tilted `tilt` degrees up from the side. */
const around = (count, tilt, distance, turn = 0) =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i + turn) / count) * Math.PI * 2;
    const t = (tilt * Math.PI) / 180;
    return [Math.cos(a) * Math.cos(t), Math.sin(a) * Math.cos(t), Math.sin(t), distance];
  });

/** Facets of a long gem with cut corners. */
const steps = (tilt, wide, narrow, corner) => {
  const t = (tilt * Math.PI) / 180;
  const side = (x, y, d) => [x * Math.cos(t), y * Math.cos(t), Math.sin(t), d * Math.cos(t)];
  const h = Math.SQRT1_2;
  return [side(1, 0, wide), side(-1, 0, wide), side(0, 1, narrow), side(0, -1, narrow), side(h, h, corner), side(-h, h, corner), side(h, -h, corner), side(-h, -h, corner)];
};

export const CUTS = {
  brilliant: [
    [0, 0, 1, 0.36],
    ...around(16, 0, 0.985),
    ...around(8, 38, 0.83, 0),
    ...around(8, 58, 0.605, 0.5),
    ...around(8, -43, 0.735, 0),
    ...around(8, -50, 0.68, 0.5),
  ],
  emerald: [
    [0, 0, 1, 0.34],
    ...steps(0, 1, 0.72, 1.02),
    ...steps(35, 1.12, 0.84, 1.14),
    ...steps(55, 1.24, 0.96, 1.26),
    ...steps(-42, 1.02, 0.74, 1.04),
    ...steps(-60, 1.22, 0.94, 1.24),
    [0, 0, -1, 0.72],
  ],
  crystal: [...around(6, 0, 0.5), ...around(6, 42, 0.92, 0), ...around(6, -42, 0.92, 0), ...around(6, 62, 1.0, 0.5), ...around(6, -62, 1.0, 0.5)],
  cushion: [[0, 0, 1, 0.45], ...around(8, 0, 0.95), ...around(8, 30, 0.93, 0.5), ...around(8, 50, 0.76, 0), ...around(8, -35, 0.86, 0.5), ...around(8, -52, 0.76, 0), [0, 0, -1, 0.75]],
  star: (() => {
    // A rhombic triacontahedron, the many-sided solid Escher loved to draw.
    const g = (1 + Math.sqrt(5)) / 2;
    const out = [];
    for (let axis = 0; axis < 3; axis++) {
      for (const s of [-1, 1]) {
        const n = [0, 0, 0];
        n[axis] = s;
        out.push([...n, 0.9]);
        for (const u of [-1, 1]) for (const v of [-1, 1]) {
          const m = [0, 0, 0];
          m[axis] = (s * g) / 2;
          m[(axis + 1) % 3] = u / 2;
          m[(axis + 2) % 3] = (v * (g - 1)) / 2;
          out.push([...m, 0.9]);
        }
      }
    }
    return out;
  })(),
};

/** Builds each facet by cutting a big square down with all the others. */
export function gemGeometry(facets) {
  const positions = [];
  const normals = [];
  facets.forEach(([x, y, z, d], i) => {
    const n = new Vector3(x, y, z);
    const u = new Vector3(Math.abs(x) > 0.8 ? 0 : 1, Math.abs(x) > 0.8 ? 1 : 0, 0).cross(n).normalize();
    const v = n.clone().cross(u);
    let polygon = [[-9, -9], [9, -9], [9, 9], [-9, 9]].map(([a, b]) => n.clone().multiplyScalar(d).addScaledVector(u, a).addScaledVector(v, b));
    facets.forEach(([a, b, c, e], j) => {
      if (i === j) return;
      const side = (p) => p.x * a + p.y * b + p.z * c - e;
      polygon = polygon.flatMap((p, k) => {
        const q = polygon[(k + 1) % polygon.length];
        const [sp, sq] = [side(p), side(q)];
        const kept = sp <= 1e-7 ? [p] : [];
        if ((sp < -1e-7 && sq > 1e-7) || (sp > 1e-7 && sq < -1e-7)) kept.push(p.clone().lerp(q, sp / (sp - sq)));
        return kept;
      });
    });
    for (let k = 1; k < polygon.length - 1; k++) for (const p of [polygon[0], polygon[k], polygon[k + 1]]) {
      positions.push(p.x, p.y, p.z);
      normals.push(x, y, z);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('wear', new Float32BufferAttribute(new Float32Array(positions.length / 3), 1));
  return geometry;
}

/** How strongly each stone soaks up red, green and blue. */
export const STONES = {
  ruby: [0.12, 3.6, 2.4],
  sapphire: [3.0, 1.25, 0.1],
  emerald: [2.9, 0.16, 1.5],
  amethyst: [0.75, 2.7, 0.22],
  topaz: [0.06, 0.62, 3.1],
  aquamarine: [1.35, 0.2, 0.16],
  diamond: [0.03, 0.02, 0.012],
};
