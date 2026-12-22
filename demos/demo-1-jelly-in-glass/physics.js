// Soft bodies: each blob is a closed skin of particles. Edges resist
// stretching, the enclosed volume stays nearly constant, and a gentle pull
// toward the rest shape keeps the skin from tangling. Positions are corrected
// directly in short substeps (XPBD), so it stays stable when squashed hard.

import { IcosahedronGeometry } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const GRAVITY = 5.5;
const WALL_FRICTION = 0.55;
const SKIN_FRICTION = 0.15;
const MAX_SPEED = 10;
const START_SCALE = 0.08;
const SWELL_TIME = 1.1;
export const SHRINK_TIME = 0.4;
const FULLEST = 0.92; // round blobs squeezed beyond this only jitter
const FILL_SPEED = 5; // how quickly blobs follow the fill setting, per second

const GRID_HALF = 2;
const MIN_CELL = 0.1;
const MAX_GRID = Math.ceil((2 * GRID_HALF) / MIN_CELL);
const PAIR_MARGIN = 0.02; // how much closer two particles may come within a frame
const smooth = (t) => t * t * (3 - 2 * t);

const skins = new Map();

/** More blobs means smaller ones, which need fewer particles each. */
export function skinFor(count) {
  const detail = count <= 9 ? 5 : count <= 13 ? 4 : count <= 24 ? 3 : count <= 60 ? 2 : 1;
  if (!skins.has(detail)) skins.set(detail, buildSkin(detail));
  return skins.get(detail);
}

function buildSkin(detail) {
  const source = new IcosahedronGeometry(1, detail);
  source.deleteAttribute('normal');
  source.deleteAttribute('uv');
  const merged = mergeVertices(source, 1e-4);
  const points = Float64Array.from(merged.attributes.position.array);
  const triangles = Array.from(merged.index.array);

  // Every edge, with the two vertices opposite it.
  const edges = new Map();
  const count = points.length / 3;
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[t + k];
      const b = triangles[t + ((k + 1) % 3)];
      const opposite = triangles[t + ((k + 2) % 3)];
      const key = Math.min(a, b) * count + Math.max(a, b);
      if (!edges.has(key)) edges.set(key, { a, b, opposite: [] });
      edges.get(key).opposite.push(opposite);
    }
  }
  return { points, triangles, edges: [...edges.values()], count };
}

/** Rest shapes: a ball, a cushion, a pill and a gumdrop. */
const SHAPES = {
  ball: (p) => p,
  cushion: ([x, y, z]) => [x * 1.15, y * 0.76, z * 1.15],
  pill: ([x, y, z]) => [x * 0.86, y * 0.86 + Math.sign(y) * 0.42 * Math.min(1, Math.abs(y) * 2.5), z * 0.86],
  gumdrop: ([x, y, z]) => {
    const w = 1.12 - 0.26 * y;
    return [x * w, y > 0 ? y * 1.08 : y * 0.72, z * w];
  },
};

function volumeOf(x, offset, triangles) {
  let v = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = offset + triangles[t] * 3;
    const b = offset + triangles[t + 1] * 3;
    const c = offset + triangles[t + 2] * 3;
    v +=
      x[a] * (x[b + 1] * x[c + 2] - x[b + 2] * x[c + 1]) +
      x[a + 1] * (x[b + 2] * x[c] - x[b] * x[c + 2]) +
      x[a + 2] * (x[b] * x[c + 1] - x[b + 1] * x[c]);
  }
  return v / 6;
}

export class SoftBodies {
  /**
   * @param blobs [{ shape, radius, maxRadius, position: [x, y, z] }], positions in the container's own frame
   * @param container the glass they are in
   * @param rotation the container's orientation, a local-to-world matrix row by row; turned in place
   */
  constructor(blobs, container, rotation, fill) {
    this.skin = skinFor(blobs.length);
    // Small blobs settle quickly, so a crowd can take bigger steps.
    this.substeps = blobs.length <= 24 ? 8 : blobs.length <= 60 ? 6 : 5;
    this.container = container;
    this.rotation = rotation;
    const n = this.skin.count;
    this.total = blobs.length * n;
    this.x = new Float64Array(this.total * 3);
    this.prev = new Float64Array(this.total * 3);
    this.v = new Float64Array(this.total * 3);
    this.gradient = new Float64Array(n * 3);
    this.radius = new Float64Array(this.total);

    this.spin = [0, 0, 0];
    this.softness = 0.5;
    /** Share of the space inside that the jelly takes up. */
    this.fill = fill;
    this.time = 0;
    this.shrinkingSince = null;

    this.bodies = blobs.map((blob, i) => this.#createBody(blob, i));

    /** How far each particle can still move before it could reach the glass. */
    this.clearance = new Float64Array(this.total);
    this.cellStart = new Int32Array(MAX_GRID ** 3 + 1);
    this.cellItems = new Int32Array(this.total);
    this.cellOf = new Int32Array(this.total);
    this.sorted = new Float64Array(this.total * 4);
    this.pairs = new Int32Array(1 << 17);
    this.pairCount = 0;
  }

  #fillScale({ radius, maxRadius }) {
    return Math.min(maxRadius / radius, Math.cbrt(Math.min(this.fill, FULLEST)));
  }

  #createBody(blob, index) {
    const { shape, radius, position: [px, py, pz] } = blob;
    const { skin, rotation: r } = this;
    const n = skin.count;
    const position = [0, 3, 6].map((k) => r[k] * px + r[k + 1] * py + r[k + 2] * pz);
    const rest = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = SHAPES[shape](Array.from(skin.points.subarray(i * 3, i * 3 + 3)));
      rest.set(p, i * 3);
    }

    // Same volume as a ball of `radius`, whatever the shape, less the
    // thickness the particles add around the skin.
    const meanEdge = 1.06 * Math.sqrt((4 * Math.PI) / n) * radius;
    const particleRadius = meanEdge * 0.56;
    const scale = Math.cbrt((4 / 3) * Math.PI / volumeOf(rest, 0, skin.triangles)) * (radius - particleRadius);
    const mean = [0, 0, 0];
    for (let i = 0; i < n * 3; i++) mean[i % 3] += rest[i] / n;
    for (let i = 0; i < n * 3; i++) rest[i] = (rest[i] - mean[i % 3]) * scale;

    // Two sets of distance constraints: the edges, and across each edge
    // between the opposite vertices, which resists creasing.
    const link = (a, b) => ({
      a,
      b,
      length: Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]),
    });
    const stretch = skin.edges.map((e) => link(e.a, e.b));
    const bend = skin.edges.map((e) => link(e.opposite[0], e.opposite[1]));
    const links = [...stretch, ...bend];

    const start = index * n;
    for (let i = 0; i < n * 3; i++) this.x[start * 3 + i] = rest[i] * START_SCALE + position[i % 3];

    return {
      blob,
      start,
      rest,
      particleRadius,
      restVolume: volumeOf(rest, 0, skin.triangles),
      linkA: Int32Array.from(links, (l) => (start + l.a) * 3),
      linkB: Int32Array.from(links, (l) => (start + l.b) * 3),
      linkLength: Float64Array.from(links, (l) => l.length),
      stretchCount: stretch.length,
      delay: (index / this.total) * n * 0.4,
      scale: START_SCALE,
      filled: this.#fillScale(blob),
      orientation: [0, 0, 0, 1],
      matrix: new Float64Array(9),
    };
  }

  /** Shrink every blob away, over SHRINK_TIME. */
  shrink() {
    if (this.shrinkingSince !== null) return;
    this.shrinkingSince = this.time;
    for (const body of this.bodies) body.fullScale = body.scale;
  }

  /** Advance by one frame of `dt` seconds. */
  step(dt) {
    const h = dt / this.substeps;
    this.time += dt;
    let largest = 0;
    const follow = 1 - Math.exp(-FILL_SPEED * dt);
    for (const body of this.bodies) {
      body.filled += (this.#fillScale(body.blob) - body.filled) * follow;
      if (this.shrinkingSince === null) {
        const t = Math.min(1, Math.max(0, (this.time - body.delay) / SWELL_TIME));
        body.scale = START_SCALE + (body.filled - START_SCALE) * smooth(t);
      } else {
        const t = Math.min(1, (this.time - this.shrinkingSince) / SHRINK_TIME);
        body.scale = body.fullScale + (START_SCALE - body.fullScale) * smooth(t);
      }
      const radius = body.particleRadius * body.scale;
      largest = Math.max(largest, radius);
      this.radius.fill(radius, body.start, body.start + this.skin.count);
    }

    this.#findPairs(Math.max(MIN_CELL, 2 * largest + PAIR_MARGIN));
    this.clearance.fill(0);
    for (let s = 0; s < this.substeps; s++) {
      this.#turnContainer(h);
      this.#predict(h);
      for (const body of this.bodies) {
        this.#solveLinks(body, h);
        this.#solveVolume(body);
        this.#matchShape(body);
      }
      this.#solvePairs();
      this.#solveWalls(h);
      this.#updateVelocities(h);
    }
    for (const body of this.bodies) this.#dampWobble(body, dt);
  }

  #turnContainer(h) {
    const r = this.rotation;
    const [wx, wy, wz] = this.spin;
    const speed = Math.hypot(wx, wy, wz);
    if (speed < 1e-9) return;
    const angle = speed * h;
    const x = wx / speed;
    const y = wy / speed;
    const z = wz / speed;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let k = 0; k < 3; k++) {
      // Rodrigues' formula on each column.
      const a = r[k];
      const b = r[3 + k];
      const d = r[6 + k];
      const dot = (x * a + y * b + z * d) * (1 - c);
      r[k] = a * c + (y * d - z * b) * s + x * dot;
      r[3 + k] = b * c + (z * a - x * d) * s + y * dot;
      r[6 + k] = d * c + (x * b - y * a) * s + z * dot;
    }
    // Keep the columns at right angles and unit length as rounding builds up.
    let l = Math.hypot(r[0], r[3], r[6]);
    r[0] /= l; r[3] /= l; r[6] /= l;
    const d = r[0] * r[1] + r[3] * r[4] + r[6] * r[7];
    r[1] -= d * r[0]; r[4] -= d * r[3]; r[7] -= d * r[6];
    l = Math.hypot(r[1], r[4], r[7]);
    r[1] /= l; r[4] /= l; r[7] /= l;
    r[2] = r[3] * r[7] - r[6] * r[4];
    r[5] = r[6] * r[1] - r[0] * r[7];
    r[8] = r[0] * r[4] - r[3] * r[1];
  }

  #predict(h) {
    const { x, prev, v } = this;
    prev.set(x);
    for (let i = 0; i < x.length; i += 3) {
      v[i + 1] -= GRAVITY * h;
      x[i] += v[i] * h;
      x[i + 1] += v[i + 1] * h;
      x[i + 2] += v[i + 2] * h;
    }
  }

  #solveLinks(body, h) {
    const { x } = this;
    const { linkA, linkB, linkLength, stretchCount, scale } = body;
    const soft = 0.15 + this.softness * 1.7;
    const stretchGive = (3e-5 * soft * soft) / (h * h);
    const bendGive = (1.6e-4 * soft * soft) / (h * h);
    for (let i = 0; i < linkA.length; i++) {
      const a = linkA[i];
      const b = linkB[i];
      const dx = x[a] - x[b];
      const dy = x[a + 1] - x[b + 1];
      const dz = x[a + 2] - x[b + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9;
      const give = i < stretchCount ? stretchGive : bendGive;
      const push = -(d - linkLength[i] * scale) / (2 + give) / d;
      x[a] += dx * push;
      x[a + 1] += dy * push;
      x[a + 2] += dz * push;
      x[b] -= dx * push;
      x[b + 1] -= dy * push;
      x[b + 2] -= dz * push;
    }
  }

  #solveVolume(body) {
    const { x, gradient: g } = this;
    const { triangles } = this.skin;
    const o = body.start * 3;
    g.fill(0);
    let volume = 0;
    for (let t = 0; t < triangles.length; t += 3) {
      const ia = triangles[t] * 3;
      const ib = triangles[t + 1] * 3;
      const ic = triangles[t + 2] * 3;
      // Relative to one particle, so the sum stays accurate.
      const ax = x[o + ia] - x[o], ay = x[o + ia + 1] - x[o + 1], az = x[o + ia + 2] - x[o + 2];
      const bx = x[o + ib] - x[o], by = x[o + ib + 1] - x[o + 1], bz = x[o + ib + 2] - x[o + 2];
      const cx = x[o + ic] - x[o], cy = x[o + ic + 1] - x[o + 1], cz = x[o + ic + 2] - x[o + 2];
      const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
      volume += ax * nx + ay * ny + az * nz;
      g[ia] += nx; g[ia + 1] += ny; g[ia + 2] += nz;
      g[ib] += cy * az - cz * ay; g[ib + 1] += cz * ax - cx * az; g[ib + 2] += cx * ay - cy * ax;
      g[ic] += ay * bz - az * by; g[ic + 1] += az * bx - ax * bz; g[ic + 2] += ax * by - ay * bx;
    }
    let sum = 1e-9;
    for (let i = 0; i < g.length; i++) sum += (g[i] /= 6) * g[i];
    const push = -(volume / 6 - body.restVolume * body.scale ** 3) / sum;
    for (let i = 0; i < g.length; i++) x[o + i] += g[i] * push;
  }

  /** Pull each particle a little toward the best-fitting turned rest shape. */
  #matchShape(body) {
    const { x } = this;
    const { rest, matrix: m, orientation: q, scale } = body;
    const o = body.start * 3;
    const n = this.skin.count;
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < n * 3; i += 3) {
      cx += x[o + i]; cy += x[o + i + 1]; cz += x[o + i + 2];
    }
    cx /= n; cy /= n; cz /= n;

    const a = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n * 3; i += 3) {
      const px = x[o + i] - cx, py = x[o + i + 1] - cy, pz = x[o + i + 2] - cz;
      const rx = rest[i], ry = rest[i + 1], rz = rest[i + 2];
      a[0] += px * rx; a[1] += px * ry; a[2] += px * rz;
      a[3] += py * rx; a[4] += py * ry; a[5] += py * rz;
      a[6] += pz * rx; a[7] += pz * ry; a[8] += pz * rz;
    }

    // Refine last substep's rotation until its axes line up with `a`.
    for (let k = 0; k < 3; k++) {
      quaternionToMatrix(q, m);
      let wx = 0, wy = 0, wz = 0, dot = 1e-9;
      for (let c = 0; c < 3; c++) {
        const rx = m[c], ry = m[3 + c], rz = m[6 + c];
        const ax = a[c], ay = a[3 + c], az = a[6 + c];
        wx += ry * az - rz * ay; wy += rz * ax - rx * az; wz += rx * ay - ry * ax;
        dot += rx * ax + ry * ay + rz * az;
      }
      const f = 1 / Math.abs(dot);
      const angle = Math.hypot(wx, wy, wz) * f;
      if (angle < 1e-7) break;
      const s = (Math.sin(angle / 2) / angle) * f;
      turnQuaternion(q, wx * s, wy * s, wz * s, Math.cos(angle / 2));
    }
    quaternionToMatrix(q, m);

    // First how far the body is from its rest shape: crushed bodies firm up.
    let strain = 0;
    for (let i = 0; i < n * 3; i += 3) {
      const rx = rest[i] * scale, ry = rest[i + 1] * scale, rz = rest[i + 2] * scale;
      const dx = cx + m[0] * rx + m[1] * ry + m[2] * rz - x[o + i];
      const dy = cy + m[3] * rx + m[4] * ry + m[5] * rz - x[o + i + 1];
      const dz = cz + m[6] * rx + m[7] * ry + m[8] * rz - x[o + i + 2];
      strain += dx * dx + dy * dy + dz * dz;
    }
    strain = Math.sqrt(strain / n) / (Math.cbrt(body.restVolume) * scale);
    const base = 0.0016 + 0.012 * (1 - this.softness) ** 2;
    const pull = Math.min(0.1, base + 0.5 * Math.max(0, strain - 0.16));

    for (let i = 0; i < n * 3; i += 3) {
      const rx = rest[i] * scale, ry = rest[i + 1] * scale, rz = rest[i + 2] * scale;
      x[o + i] += pull * (cx + m[0] * rx + m[1] * ry + m[2] * rz - x[o + i]);
      x[o + i + 1] += pull * (cy + m[3] * rx + m[4] * ry + m[5] * rz - x[o + i + 1]);
      x[o + i + 2] += pull * (cz + m[6] * rx + m[7] * ry + m[8] * rz - x[o + i + 2]);
    }
  }

  /** Once a frame, list particles of different blobs that are close enough to meet. */
  #findPairs(cell) {
    const { x, cellStart, cellItems, cellOf, radius, total } = this;
    const g = Math.ceil((2 * GRID_HALF) / cell);
    const cells = g ** 3 + 1;
    const n = this.skin.count;
    const perCell = 1 / cell;
    const index = (value) => Math.min(g - 1, Math.max(0, ((value + GRID_HALF) * perCell) | 0));
    cellStart.fill(0, 0, cells);
    for (let i = 0; i < total; i++) {
      const c = (index(x[i * 3 + 2]) * g + index(x[i * 3 + 1])) * g + index(x[i * 3]);
      cellOf[i] = c;
      cellStart[c]++;
    }
    for (let c = 1; c < cells; c++) cellStart[c] += cellStart[c - 1];
    for (let i = 0; i < total; i++) cellItems[--cellStart[cellOf[i]]] = i;

    // Lay the particles out cell by cell, so neighbours sit together in memory.
    const { sorted } = this;
    for (let k = 0; k < total; k++) {
      const i = cellItems[k];
      sorted[k * 4] = x[i * 3];
      sorted[k * 4 + 1] = x[i * 3 + 1];
      sorted[k * 4 + 2] = x[i * 3 + 2];
      sorted[k * 4 + 3] = (i / n) | 0;
    }

    let count = 0;
    for (let k = 0; k < total; k++) {
      const px = sorted[k * 4], py = sorted[k * 4 + 1], pz = sorted[k * 4 + 2], body = sorted[k * 4 + 3];
      const x0 = index(px), y0 = index(py), z0 = index(pz);
      const near = radius[cellItems[k]] + PAIR_MARGIN;
      const fromX = Math.max(0, x0 - 1);
      const toX = Math.min(g - 1, x0 + 1);
      // Only look ahead, in the rest of this row and the rows after it, so
      // each pair turns up once.
      for (let cz = z0; cz <= Math.min(g - 1, z0 + 1); cz++) {
        for (let cy = cz === z0 ? y0 : Math.max(0, y0 - 1); cy <= Math.min(g - 1, y0 + 1); cy++) {
          const row = (cz * g + cy) * g;
          const end = cellStart[row + toX + 1];
          for (let m = cz === z0 && cy === y0 ? k + 1 : cellStart[row + fromX]; m < end; m++) {
            if (sorted[m * 4 + 3] === body) continue;
            const dx = sorted[m * 4] - px, dy = sorted[m * 4 + 1] - py, dz = sorted[m * 4 + 2] - pz;
            const reach = near + radius[cellItems[m]];
            if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
            if (count + 2 > this.pairs.length) {
              const larger = new Int32Array(this.pairs.length * 2);
              larger.set(this.pairs);
              this.pairs = larger;
            }
            this.pairs[count++] = cellItems[k];
            this.pairs[count++] = cellItems[m];
          }
        }
      }
    }
    this.pairCount = count;
  }

  #solvePairs() {
    const { x, prev, pairs, radius } = this;
    for (let k = 0; k < this.pairCount; k += 2) {
      const reach = radius[pairs[k]] + radius[pairs[k + 1]];
      const a = pairs[k] * 3;
      const b = pairs[k + 1] * 3;
      let dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= reach * reach || d2 < 1e-12) continue;
      const d = Math.sqrt(d2);
      const push = (0.5 * (reach - d)) / d;
      dx *= push; dy *= push; dz *= push;
      // Skins drag on each other a little as they slide.
      const fx = (x[a] - prev[a] - x[b] + prev[b]) * 0.5 * SKIN_FRICTION;
      const fy = (x[a + 1] - prev[a + 1] - x[b + 1] + prev[b + 1]) * 0.5 * SKIN_FRICTION;
      const fz = (x[a + 2] - prev[a + 2] - x[b + 2] + prev[b + 2]) * 0.5 * SKIN_FRICTION;
      x[a] += dx - fx; x[a + 1] += dy - fy; x[a + 2] += dz - fz;
      x[b] -= dx - fx; x[b + 1] -= dy - fy; x[b + 2] -= dz - fz;
    }
  }

  #solveWalls(h) {
    const { x, prev, rotation: r, radius, total, container, clearance } = this;
    const [wx, wy, wz] = this.spin;
    const n = [0, 0, 0];
    // The farthest any point of the glass moves in this substep.
    const wallTravel = Math.hypot(wx, wy, wz) * h * GRID_HALF;
    for (let p = 0; p < total; p++) {
      const i = p * 3;
      const px = x[i], py = x[i + 1], pz = x[i + 2];
      if (clearance[p] > 0) {
        // Well inside: skip the wall until it could have been reached.
        const dx = px - prev[i], dy = py - prev[i + 1], dz = pz - prev[i + 2];
        clearance[p] -= Math.sqrt(dx * dx + dy * dy + dz * dz) + wallTravel;
        if (clearance[p] > 0) continue;
      }
      const depth =
        container.wall(
          r[0] * px + r[3] * py + r[6] * pz,
          r[1] * px + r[4] * py + r[7] * pz,
          r[2] * px + r[5] * py + r[8] * pz,
          n,
        ) + radius[p];
      if (depth <= 0) {
        clearance[p] = -depth;
        continue;
      }
      const nx = r[0] * n[0] + r[1] * n[1] + r[2] * n[2];
      const ny = r[3] * n[0] + r[4] * n[1] + r[5] * n[2];
      const nz = r[6] * n[0] + r[7] * n[1] + r[8] * n[2];
      const x1 = px - nx * depth, y1 = py - ny * depth, z1 = pz - nz * depth;

      // Slide along the wall, measured against the wall's own movement.
      let sx = x1 - prev[i] - (wy * z1 - wz * y1) * h;
      let sy = y1 - prev[i + 1] - (wz * x1 - wx * z1) * h;
      let sz = z1 - prev[i + 2] - (wx * y1 - wy * x1) * h;
      const along = sx * nx + sy * ny + sz * nz;
      sx -= along * nx; sy -= along * ny; sz -= along * nz;
      const slide = Math.sqrt(sx * sx + sy * sy + sz * sz);
      const grip = slide > 1e-12 ? Math.min(1, (WALL_FRICTION * depth) / slide) : 0;
      x[i] = x1 - sx * grip;
      x[i + 1] = y1 - sy * grip;
      x[i + 2] = z1 - sz * grip;
    }
  }

  #updateVelocities(h) {
    const { x, prev, v } = this;
    for (let i = 0; i < x.length; i += 3) {
      let vx = (x[i] - prev[i]) / h;
      let vy = (x[i + 1] - prev[i + 1]) / h;
      let vz = (x[i + 2] - prev[i + 2]) / h;
      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (speed > MAX_SPEED) {
        const f = MAX_SPEED / speed;
        vx *= f; vy *= f; vz *= f;
      }
      v[i] = vx; v[i + 1] = vy; v[i + 2] = vz;
    }
  }

  /** Calm the jiggle without slowing the blob's own travel. */
  #dampWobble(body, dt) {
    const { v, skin } = this;
    const from = body.start * 3;
    const to = from + skin.count * 3;
    let mx = 0, my = 0, mz = 0;
    for (let i = from; i < to; i += 3) {
      mx += v[i]; my += v[i + 1]; mz += v[i + 2];
    }
    mx /= skin.count; my /= skin.count; mz /= skin.count;
    const k = 1 - Math.exp(-2.5 * dt);
    for (let i = from; i < to; i += 3) {
      v[i] += (mx - v[i]) * k;
      v[i + 1] += (my - v[i + 1]) * k;
      v[i + 2] += (mz - v[i + 2]) * k;
    }
  }
}

function quaternionToMatrix([x, y, z, w], m) {
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - w * z); m[2] = 2 * (x * z + w * y);
  m[3] = 2 * (x * y + w * z); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - w * x);
  m[6] = 2 * (x * z - w * y); m[7] = 2 * (y * z + w * x); m[8] = 1 - 2 * (x * x + y * y);
}

/** q = turn * q, normalised. */
function turnQuaternion(q, x, y, z, w) {
  const [a, b, c, d] = q;
  const nx = w * a + x * d + y * c - z * b;
  const ny = w * b - x * c + y * d + z * a;
  const nz = w * c + x * b - y * a + z * d;
  const nw = w * d - x * a - y * b - z * c;
  const l = Math.hypot(nx, ny, nz, nw);
  q[0] = nx / l; q[1] = ny / l; q[2] = nz / l; q[3] = nw / l;
}
