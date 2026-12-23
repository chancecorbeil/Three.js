// Turns the distance function in shape.js into skin, and saves it as ../chameleon.bin.
// Run with: node demos/demo-4-panther-chameleon/sculpt/build.js
//
// 1. Mesh the shape finely.
// 2. Scatter one point per scale over it and let the points settle until each
//    sits in the middle of its own patch, with rows of plates along lips and ridges.
// 3. Join neighbouring scales with triangles. Those triangles are the final mesh,
//    so every corner is the middle of a scale and the page can draw each one exactly.

import { writeFileSync } from 'node:fs';
import { randomizer } from '../../../shared/random.js';
import { MOUTH, headToWorld, mouthLine } from '../anatomy.js';
import { BRANCH, branchRadius, branchY, branchZ } from '../branch-shape.js';
import { LEGS, RIDGE, branch, chameleon, flank, legReach, parts, smoothstep, spacing, spineHeight, throatHeight } from './shape.js';

const FINE = Number(process.env.FINE ?? 0.0036);
const SETTLE = Number(process.env.SETTLE ?? 22);
const LOW = [-3.4, -0.2, -0.5];
const HIGH = [1.56, 1.02, 0.5];
const random = randomizer(4);
const clock = Date.now();
const log = (...words) => console.log(((Date.now() - clock) / 1000).toFixed(1) + 's', ...words);

const slope = (f, x, y, z, e = 0.0015) => {
  const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
  const l = Math.hypot(...g) || 1;
  return [g[0] / l, g[1] / l, g[2] / l, l / (2 * e)];
};
const project = (p, times = 4) => {
  for (let i = 0; i < times; i++) {
    const [x, y, z, steep] = slope(chameleon, ...p);
    const d = Math.max(-0.02, Math.min(0.02, chameleon(...p) / Math.max(steep, 0.3)));
    p = [p[0] - x * d, p[1] - y * d, p[2] - z * d];
  }
  return p;
};

// 1. Surface nets, skipping blocks far from the surface.
function mesh() {
  const B = 8;
  const n = LOW.map((l, i) => Math.ceil((HIGH[i] - l) / FINE / B) * B + 1);
  const key = (i, j, k) => (i * n[1] + j) * n[2] + k;
  const values = new Map();
  const value = (i, j, k) => {
    const id = key(i, j, k);
    let v = values.get(id);
    if (v === undefined) values.set(id, (v = chameleon(LOW[0] + i * FINE, LOW[1] + j * FINE, LOW[2] + k * FINE)));
    return v;
  };
  const points = [];
  const vertex = new Map();
  const cells = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let a = 0; a < n[0] - 1; a += B) for (let b = 0; b < n[1] - 1; b += B) for (let c = 0; c < n[2] - 1; c += B) {
    const middle = chameleon(LOW[0] + (a + B / 2) * FINE, LOW[1] + (b + B / 2) * FINE, LOW[2] + (c + B / 2) * FINE);
    if (Math.abs(middle) > FINE * B * 1.7) continue;
    for (let i = a; i < a + B; i++) for (let j = b; j < b + B; j++) for (let k = c; k < c + B; k++) {
      const v = [];
      let inside = 0;
      for (let q = 0; q < 8; q++) {
        v.push(value(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)));
        if (v[q] < 0) inside++;
      }
      if (!inside || inside === 8) continue;
      let x = 0, y = 0, z = 0, count = 0;
      for (const [p, q] of EDGES) {
        if (v[p] < 0 === v[q] < 0) continue;
        const t = v[p] / (v[p] - v[q]);
        x += (p & 1) + ((q & 1) - (p & 1)) * t;
        y += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t;
        z += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
        count++;
      }
      vertex.set(key(i, j, k), points.length / 3);
      points.push(LOW[0] + (i + x / count) * FINE, LOW[1] + (j + y / count) * FINE, LOW[2] + (k + z / count) * FINE);
      cells.push(i, j, k);
    }
  }
  const triangles = [];
  for (let c = 0; c < cells.length; c += 3) {
    const [i, j, k] = [cells[c], cells[c + 1], cells[c + 2]];
    const from = value(i, j, k) < 0;
    for (const [ends, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
      if (value(i + ends[0], j + ends[1], k + ends[2]) < 0 === from) continue;
      const quad = [
        vertex.get(key(i, j, k)), vertex.get(key(i - u[0], j - u[1], k - u[2])),
        vertex.get(key(i - u[0] - v[0], j - u[1] - v[1], k - u[2] - v[2])), vertex.get(key(i - v[0], j - v[1], k - v[2])),
      ];
      if (quad.includes(undefined)) continue;
      if (!from) quad.reverse();
      triangles.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
    }
  }
  return { points: new Float64Array(points), triangles };
}

const { points, triangles } = mesh();
const count = points.length / 3;
log('fine mesh', count, 'points', triangles.length / 3, 'triangles');

const normals = new Float32Array(count * 3);
const wanted = new Float32Array(count);
for (let i = 0; i < count; i++) {
  const p = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
  normals.set(slope(chameleon, ...p).slice(0, 3), i * 3);
  wanted[i] = spacing(...p);
}

// 2. One site per scale.
const sites = []; // x, y, z, nx, ny, nz
const fixed = [];
const big = [];
const add = (p, isFixed, weight = 0) => {
  p = project(p);
  sites.push(...p, ...slope(chameleon, ...p).slice(0, 3));
  fixed.push(isFixed);
  big.push(weight);
};
/** Even steps along a line in head space, mirrored to both sides. */
const row = (line, step, weight) => {
  for (const side of [1, -1]) {
    let last = null;
    for (let i = 0; i <= 2000; i++) {
      const p = line(i / 2000);
      const at = project(headToWorld([p[0], p[1], p[2] * side]));
      if (last && Math.hypot(at[0] - last[0], at[1] - last[1], at[2] - last[2]) < step(i / 2000)) continue;
      if (Math.abs(at[2]) < step(0) * 0.45) continue;
      last = at;
      add(at, true, weight);
    }
  }
};
// Lips: two rows of plates whose shared edge is the mouth.
for (const lip of [1, -1]) {
  row((t) => {
    const x = MOUTH.to + (MOUTH.from - MOUTH.to) * t;
    return [x + (t < 0.02 ? 0.02 : 0), mouthLine(x) + lip * 0.0072, 0.2 * smoothstep(0, 0.35, t) + 0.01];
  }, () => 0.0165, 0.3);
}
// Tubercles along the ridges.
row((t) => {
  const p = t * (RIDGE.length - 1);
  const i = Math.min(RIDGE.length - 2, Math.floor(p));
  return RIDGE[i].map((a, c) => a + (RIDGE[i + 1][c] - a) * (p - i));
}, () => 0.0225, 1);
const plates = fixed.length;

const CELL = 0.02;
const cellOf = (x, y, z) => (Math.floor((x - LOW[0]) / CELL) * 4096 + Math.floor((y - LOW[1]) / CELL)) * 4096 + Math.floor((z - LOW[2]) / CELL);
const buildGrid = () => {
  const grid = new Map();
  for (let i = 0; i < fixed.length; i++) {
    const id = cellOf(sites[i * 6], sites[i * 6 + 1], sites[i * 6 + 2]);
    const list = grid.get(id);
    if (list) list.push(i);
    else grid.set(id, [i]);
  }
  return grid;
};
{
  // Darts, thrown in random order, kept only where there is room.
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const grid = buildGrid();
  for (const i of order) {
    const [x, y, z] = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
    const room = (wanted[i] * 0.8) ** 2;
    let free = true;
    search: for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const s of grid.get(cellOf(x + a * CELL, y + b * CELL, z + c * CELL)) ?? []) {
        const d = (x - sites[s * 6]) ** 2 + (y - sites[s * 6 + 1]) ** 2 + (z - sites[s * 6 + 2]) ** 2;
        const facing = normals[i * 3] * sites[s * 6 + 3] + normals[i * 3 + 1] * sites[s * 6 + 4] + normals[i * 3 + 2] * sites[s * 6 + 5];
        if (d < room && facing > 0) {
          free = false;
          break search;
        }
      }
    }
    if (!free) continue;
    const id = cellOf(x, y, z);
    if (!grid.has(id)) grid.set(id, []);
    grid.get(id).push(fixed.length);
    sites.push(x, y, z, normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
    fixed.push(false);
    big.push(0);
  }
}
const total = fixed.length;
log(total, 'scales,', plates, 'of them plates');
if (total > 65536) throw new Error('Too many scales for 16-bit numbers');

const owner = new Int32Array(count);
const assign = () => {
  const grid = buildGrid();
  for (let i = 0; i < count; i++) {
    const x = points[i * 3], y = points[i * 3 + 1], z = points[i * 3 + 2];
    let best = Infinity;
    owner[i] = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const list = grid.get(cellOf(x + a * CELL, y + b * CELL, z + c * CELL));
      if (!list) continue;
      for (const s of list) {
        const o = s * 6;
        const facing = normals[i * 3] * sites[o + 3] + normals[i * 3 + 1] * sites[o + 4] + normals[i * 3 + 2] * sites[o + 5];
        const d = ((x - sites[o]) ** 2 + (y - sites[o + 1]) ** 2 + (z - sites[o + 2]) ** 2) * (facing < 0.1 ? 6 : 1);
        if (d < best) {
          best = d;
          owner[i] = s;
        }
      }
    }
  }
};
for (let round = 0; round < SETTLE; round++) {
  assign();
  const sum = new Float64Array(total * 4);
  for (let i = 0; i < count; i++) {
    const s = owner[i];
    if (s < 0) continue;
    const w = 1 / wanted[i] ** 4;
    for (let c = 0; c < 3; c++) sum[s * 4 + c] += points[i * 3 + c] * w;
    sum[s * 4 + 3] += w;
  }
  for (let s = 0; s < total; s++) {
    if (fixed[s] || !sum[s * 4 + 3]) continue;
    const p = project([0, 1, 2].map((c) => sum[s * 4 + c] / sum[s * 4 + 3]), 1);
    const normal = slope(chameleon, ...p);
    for (let c = 0; c < 3; c++) {
      sites[s * 6 + c] = p[c];
      sites[s * 6 + 3 + c] = normal[c];
    }
  }
}
assign();
log('settled');

// 3. Triangles between neighbours.
const seen = new Set();
const faces = [];
for (let t = 0; t < triangles.length; t += 3) {
  const [a, b, c] = [owner[triangles[t]], owner[triangles[t + 1]], owner[triangles[t + 2]]];
  if (a === b || b === c || a === c || a < 0 || b < 0 || c < 0) continue;
  const id = [a, b, c].sort((p, q) => p - q).join();
  if (seen.has(id)) continue;
  seen.add(id);
  faces.push(a, b, c);
}
const edges = new Map();
const countEdges = () => {
  edges.clear();
  for (let f = 0; f < faces.length; f += 3) for (let e = 0; e < 3; e++) edges.set(faces[f + e] * 65536 + faces[f + ((e + 1) % 3)], 1);
};
countEdges();
// Patch the few pinholes left where four or more scales meet awkwardly.
const next = new Map();
for (const id of edges.keys()) {
  const [a, b] = [Math.floor(id / 65536), id % 65536];
  if (!edges.has(b * 65536 + a)) next.set(b, [...(next.get(b) ?? []), a]);
}
let patched = 0;
for (const start of [...next.keys()]) {
  while (next.get(start)?.length) {
    const loop = [start];
    let at = next.get(start).pop();
    while (at !== start && at !== undefined && loop.length < 40) {
      loop.push(at);
      at = next.get(at)?.pop();
    }
    if (at !== start) continue;
    for (let i = 1; i < loop.length - 1; i++) faces.push(loop[0], loop[i], loop[i + 1]);
    patched++;
  }
}
log('patched', patched, 'pinholes');
countEdges();
let open = 0;
for (const id of edges.keys()) if (!edges.has((id % 65536) * 65536 + Math.floor(id / 65536))) open++;
log(faces.length / 3, 'triangles,', open, 'open edges');

// Shade and thickness, felt out along rays through the distance function.
const everything = (x, y, z) => Math.min(chameleon(x, y, z), branch(x, y, z));
const rays = Array.from({ length: 14 }, (_, i) => {
  const y = 1 - (i + 0.5) / 14;
  const a = i * 2.399963;
  return [Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)];
});
const shade = (p, n, field) => {
  const u = Math.abs(n[0]) < 0.8 ? [0, -n[2], n[1]] : [n[2], 0, -n[0]];
  const l = Math.hypot(...u);
  u.forEach((v, i) => (u[i] = v / l));
  const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  let light = 0, weight = 0;
  for (const [a, b, c] of rays) {
    const d = [0, 1, 2].map((i) => u[i] * a + n[i] * b + w[i] * c);
    let clear = 1;
    for (let t = 0.012; t < 0.5; t *= 1.55) clear = Math.min(clear, Math.max(0, field(p[0] + n[0] * 0.003 + d[0] * t, p[1] + n[1] * 0.003 + d[1] * t, p[2] + n[2] * 0.003 + d[2] * t)) / (t * 0.45));
    light += clear * b;
    weight += b;
  }
  return light / weight;
};
const thickness = (p, n) => {
  for (let t = 0.006; t < 0.12; t += 0.006) if (chameleon(p[0] - n[0] * t, p[1] - n[1] * t, p[2] - n[2] * t) > -0.001) return t / 0.12;
  return 1;
};

// Save scales in an order that keeps neighbours close together.
const order = Array.from({ length: total }, (_, i) => i).sort((a, b) => {
  const slab = Math.floor(sites[a * 6] / 0.06) - Math.floor(sites[b * 6] / 0.06);
  return slab || Math.atan2(sites[a * 6 + 1] - 0.5, sites[a * 6 + 2]) - Math.atan2(sites[b * 6 + 1] - 0.5, sites[b * 6 + 2]);
});
const place = new Uint16Array(total);
order.forEach((from, to) => (place[from] = to));

const near = new Float32Array(total);
const links = new Uint16Array(total);
const siteDistance = (a, b) => Math.hypot(sites[a * 6] - sites[b * 6], sites[a * 6 + 1] - sites[b * 6 + 1], sites[a * 6 + 2] - sites[b * 6 + 2]);
for (let f = 0; f < faces.length; f += 3) for (let e = 0; e < 3; e++) {
  const a = faces[f + e], b = faces[f + ((e + 1) % 3)];
  near[a] += siteDistance(a, b);
  links[a]++;
}
const position = new Uint16Array(total * 3);
const detail = new Uint8Array(total * 8); // normal xyz, size, shade, thickness, leg, plate
const map = new Uint8Array(total * 2); // height up the flank, distance down the leg
const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
for (let s = 0; s < total; s++) {
  const to = place[s];
  const p = sites.slice(s * 6, s * 6 + 3);
  const n = sites.slice(s * 6 + 3, s * 6 + 6);
  for (let c = 0; c < 3; c++) position[to * 3 + c] = Math.round(((p[c] - LOW[c]) / (HIGH[c] - LOW[c])) * 65535);
  const { body, skull, legs } = parts(...p);
  detail.set([
    byte(n[0] / 2 + 0.5), byte(n[1] / 2 + 0.5), byte(n[2] / 2 + 0.5), byte(near[s] / Math.max(1, links[s]) / 0.03),
    byte(shade(p, n, everything)), byte(thickness(p, n)), byte(smoothstep(-0.01, 0.03, Math.min(body, skull) - legs)), byte(big[s]),
  ], to * 8);
  map.set([byte(flank(p[0], p[1])), byte(legReach(...p))], to * 2);
}
const index = Uint16Array.from(faces, (s) => place[s]);
log('scales shaded');

// How much sky each part of the branch sees past the chameleon.
const AROUND = 64, ALONG = 512;
const bark = new Uint8Array(AROUND * ALONG);
for (let i = 0; i < ALONG; i++) for (let j = 0; j < AROUND; j++) {
  const x = BRANCH.from + ((BRANCH.to - BRANCH.from) * (i + 0.5)) / ALONG;
  const a = ((j + 0.5) / AROUND) * Math.PI * 2;
  const n = [0, Math.sin(a), Math.cos(a)];
  const r = branchRadius(x);
  bark[j * ALONG + i] = Math.abs(x) > 1.6 ? 255 : byte(shade([x, branchY(x) + n[1] * r, branchZ(x) + n[2] * r], n, everything));
}

// Spines, claws: a base, a middle, a tip and a width.
const spikes = [];
const spike = (base, middle, tip, width, kind) => spikes.push(...base, ...middle, ...tip, width, kind);
const crown = (x) => {
  let y = 1.1;
  while (chameleon(x, y, 0) > 0) y -= 0.001;
  return y;
};
for (let x = 0.6; x > -1.9;) {
  const size = 0.052 * smoothstep(0.68, 0.4, x) * (1 - 0.86 * smoothstep(0.1, -1.8, x)) + 0.012;
  const tall = size * (0.85 + 0.3 * random());
  const lean = 0.32 + 0.12 * random();
  const y = crown(x);
  spike([x, y - 0.009, 0], [x - tall * lean * 0.35, y + tall * 0.55, 0.002], [x - tall * lean * 1.15, y + tall, (random() - 0.5) * 0.01], size * 0.3 + 0.003, 0);
  x -= size * 0.5 + 0.0085;
}
for (let x = 0.38; x > -0.62;) {
  // The short crest under the chin and throat.
  const size = (0.034 * smoothstep(-0.62, -0.3, x) * smoothstep(0.4, 0.2, x) + 0.007) * (0.8 + 0.4 * random());
  let at = headToWorld([x, -0.4, 0]);
  while (at[1] < 0.9 && chameleon(...at) > 0) at = [at[0], at[1] + 0.001, 0];
  spike([at[0], at[1] + 0.007, 0], [at[0] - size * 0.12, at[1] - size * 0.5, 0], [at[0] - size * 0.45, at[1] - size, 0], size * 0.28 + 0.003, 1);
  x -= size * 0.5 + 0.012;
}
for (const l of LEGS) for (const [base, middle, tip] of l.claws) spike(base, middle, tip, 0.0135, 2);

const header = Uint32Array.from([total, index.length / 3, spikes.length / 11, ALONG, AROUND, 0]);
const box = Float32Array.from([...LOW, ...HIGH]);
const pieces = [header, box, Float32Array.from(spikes), position, index, detail, map, bark];
const file = Buffer.concat(pieces.map((a) => {
  const bytes = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  return Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
}));
writeFileSync(new URL('../chameleon.bin', import.meta.url), file);
log('saved', (file.length / 1e6).toFixed(2), 'MB,', spikes.length / 11, 'spikes');
