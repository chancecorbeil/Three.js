// The shapes parts are made from. Each geometry has a "wear" value beside its
// positions and normals: 1 on edges, where paint and polish go first.
// Round parts turn about z, and long parts lie along x.

import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

class Soup {
  positions = [];
  normals = [];
  wears = [];

  corner(p, n, wear) {
    this.positions.push(...p);
    this.normals.push(...n);
    this.wears.push(wear);
  }

  /** Four corners in counter-clockwise order, each with its own normal. */
  quad(points, normals, wear = 0) {
    for (const i of [0, 1, 2, 0, 2, 3]) this.corner(points[i], normals[i], wear);
  }

  add(geometry, move = (p) => p) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    const { position, normal, wear } = source.attributes;
    for (let i = 0; i < position.count; i++) {
      this.corner(move([position.getX(i), position.getY(i), position.getZ(i)]), [normal.getX(i), normal.getY(i), normal.getZ(i)], wear ? wear.getX(i) : 0);
    }
    return this;
  }

  build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('wear', new Float32BufferAttribute(this.wears, 1));
    return mergeVertices(geometry, 1e-5);
  }
}

export const merge = (...geometries) => geometries.reduce((soup, geometry) => soup.add(geometry), new Soup()).build();
export const lifted = (geometry, x, y, z) => new Soup().add(geometry, (p) => [p[0] + x, p[1] + y, p[2] + z]).build();

/** A box with rounded-looking edges. */
export function box(w, h, d, bevel = 0.012) {
  const soup = new Soup();
  const half = [w / 2, h / 2, d / 2];
  const b = Math.min(bevel, ...half.map((x) => x * 0.8));
  const corner = (signs, axis) => signs.map((s, i) => s * (half[i] - (i === axis ? 0 : b)));
  const normal = (axis, s) => [0, 1, 2].map((i) => (i === axis ? s : 0));
  const signs = (axis, s, u, v) => {
    const out = [0, 0, 0];
    out[axis] = s;
    out[(axis + 1) % 3] = u;
    out[(axis + 2) % 3] = v;
    return out;
  };
  for (let axis = 0; axis < 3; axis++) {
    const next = (axis + 1) % 3;
    for (const s of [-1, 1]) {
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      if (s < 0) ring.reverse();
      soup.quad(ring.map(([u, v]) => corner(signs(axis, s, u, v), axis)), Array(4).fill(normal(axis, s)));
      // The edge shared with the next axis.
      for (const u of [-1, 1]) {
        const strip = [[-1, axis], [1, axis], [1, next], [-1, next]];
        if (s * u > 0) strip.reverse();
        soup.quad(
          strip.map(([v, owner]) => corner(signs(axis, s, u, v), owner)),
          strip.map(([, owner]) => normal(owner, owner === axis ? s : u)),
          1,
        );
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const order = x * y * z > 0 ? [0, 1, 2] : [2, 1, 0];
    for (const axis of order) soup.corner(corner([x, y, z], axis), normal(axis, [x, y, z][axis]), 1);
  }
  return soup.build();
}

/** Moves every corner of a closed outline inwards (its solid side is on the left). */
function inset(outline, by) {
  return outline.map((p, i) => {
    const a = outline[(i + outline.length - 1) % outline.length];
    const b = outline[(i + 1) % outline.length];
    const n1 = leftOf(a, p);
    const n2 = leftOf(p, b);
    const k = by / Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}
function leftOf(a, b) {
  const x = b[0] - a[0];
  const y = b[1] - a[1];
  const l = Math.hypot(x, y) || 1;
  return [-y / l, x / l];
}

/** A flat shape given thickness. The outline runs counter-clockwise; holes may run either way. */
export function prism(outline, holes, depth, bevel = 0.01) {
  const soup = new Soup();
  const h = depth / 2;
  const clockwise = (loop) => (ShapeUtils.area(loop.map(([x, y]) => new Vector2(x, y))) > 0 ? [...loop].reverse() : loop);
  const loops = [outline, ...holes.map(clockwise)];
  const inner = loops.map((loop) => inset(loop, bevel));
  loops.forEach((loop, l) => {
    const count = loop.length;
    const out = loop.map((p, i) => leftOf(p, loop[(i + 1) % count]).map((x) => -x));
    const smooth = (i, j) => {
      const [a, b] = [out[i], out[j]];
      if (a[0] * b[0] + a[1] * b[1] < 0.8) return [...a, 0];
      const length = Math.hypot(a[0] + b[0], a[1] + b[1]);
      return [(a[0] + b[0]) / length, (a[1] + b[1]) / length, 0];
    };
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const n1 = smooth(i, (i + count - 1) % count);
      const n2 = smooth(i, j);
      const [p, q, pi, qi] = [loop[i], loop[j], inner[l][i], inner[l][j]];
      const z = h - bevel;
      soup.quad([[...p, -z], [...q, -z], [...q, z], [...p, z]], [n1, n2, n2, n1]);
      soup.quad([[...p, z], [...q, z], [...qi, h], [...pi, h]], [n1, n2, [0, 0, 1], [0, 0, 1]], 1);
      soup.quad([[...pi, -h], [...qi, -h], [...q, -z], [...p, -z]], [[0, 0, -1], [0, 0, -1], n2, n1], 1);
    }
  });
  const flat = inner.flat();
  const [face, ...gaps] = inner.map((loop) => loop.map(([x, y]) => new Vector2(x, y)));
  for (const triangle of ShapeUtils.triangulateShape(face, gaps)) {
    const [a, b, c] = triangle.map((i) => flat[i]);
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    for (const p of up ? [a, b, c] : [a, c, b]) soup.corner([...p, h], [0, 0, 1], 0);
    for (const p of up ? [a, c, b] : [a, b, c]) soup.corner([...p, -h], [0, 0, -1], 0);
  }
  return soup.build();
}

export const circle = (r, count = 32, x = 0, y = 0) =>
  Array.from({ length: count }, (_, i) => [x + r * Math.cos((i / count) * Math.PI * 2), y + r * Math.sin((i / count) * Math.PI * 2)]);

export function roundedRectangle(w, h, r, steps = 4) {
  const points = [];
  for (let c = 0; c < 4; c++) {
    const x = (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r);
    const y = (c < 2 ? 1 : -1) * (h / 2 - r);
    for (let i = 0; i <= steps; i++) {
      const a = ((c + i / steps) * Math.PI) / 2;
      points.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  }
  return points;
}

/** Spins a profile of [radius, z, wear] points about z. It runs from bottom to top on the outside. */
export function lathe(profile, sides = 24) {
  const soup = new Soup();
  const normals = profile.slice(1).map(([r, z], i) => {
    const [dr, dz] = [r - profile[i][0], z - profile[i][1]];
    const l = Math.hypot(dr, dz) || 1;
    return [dz / l, -dr / l];
  });
  const soft = (i, j) => {
    const [a, b] = [normals[i], normals[j] ?? normals[i]];
    if (a[0] * b[0] + a[1] * b[1] < 0.6) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  for (let i = 0; i < normals.length; i++) {
    const [[r1, z1], [r2, z2, wear = 0]] = [profile[i], profile[i + 1]];
    const [n1, n2] = [soft(i, i - 1), soft(i, i + 1)];
    for (let s = 0; s < sides; s++) {
      const [a, b] = [s, s + 1].map((k) => ((k % sides) / sides) * Math.PI * 2);
      const at = (r, z, angle) => [r * Math.cos(angle), r * Math.sin(angle), z];
      const to = (n, angle) => [n[0] * Math.cos(angle), n[0] * Math.sin(angle), n[1]];
      const points = [at(r1, z1, a), at(r1, z1, b), at(r2, z2, b), at(r2, z2, a)];
      const facing = [to(n1, a), to(n1, b), to(n2, b), to(n2, a)];
      const triangles = r1 < 1e-6 ? [[0, 2, 3]] : r2 < 1e-6 ? [[0, 1, 2]] : [[0, 1, 2], [0, 2, 3]];
      for (const triangle of triangles) for (const k of triangle) soup.corner(points[k], facing[k], wear);
    }
  }
  return soup.build();
}

/** A round bar along x. */
export const rod = (length, r, sides = 14) => {
  const c = Math.min(r * 0.15, 0.012);
  const upright = lathe([[0, -length / 2], [r - c, -length / 2], [r, -length / 2 + c, 1], [r, length / 2 - c], [r - c, length / 2, 1], [0, length / 2]], sides);
  return turnedToX(upright);
};
function turnedToX(geometry) {
  for (const name of ['position', 'normal']) {
    const a = geometry.attributes[name];
    for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getZ(i), a.getX(i), a.getY(i));
  }
  return geometry;
}
export const alongX = turnedToX;

/** An open pipe wall along x, for glass. */
export const sleeve = (length, r, sides = 24) => turnedToX(lathe([[r, -length / 2], [r, length / 2]], sides));

/** A round tube following a function from 0..1 to a point. */
export function hose(path, r, steps, sides = 10) {
  const soup = new Soup();
  const point = (t) => new Vector3(...path(t));
  const rings = [];
  let side = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = point(t);
    const along = point(Math.min(1, t + 1e-3)).sub(point(Math.max(0, t - 1e-3))).normalize();
    side ??= new Vector3(0, 0, 1).addScaledVector(along, -along.z).lengthSq() > 0.01 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    side = side.clone().addScaledVector(along, -side.dot(along)).normalize();
    const up = along.clone().cross(side);
    rings.push(Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      return { n: n.toArray(), p: p.clone().addScaledVector(n, r).toArray() };
    }));
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < sides; k++) {
    const four = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]].reverse();
    soup.quad(four.map((v) => v.p), four.map((v) => v.n));
  }
  const built = soup.build();
  return outward(built, rings, path);
}
/** Turns the faces the right way out if the tube came out inside-in. */
function outward(geometry) {
  const { position, normal } = geometry.attributes;
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new Vector3());
  const { index } = geometry;
  a.fromBufferAttribute(position, index.getX(0));
  b.fromBufferAttribute(position, index.getX(1)).sub(a);
  c.fromBufferAttribute(position, index.getX(2)).sub(a);
  n.fromBufferAttribute(normal, index.getX(0));
  if (b.cross(c).dot(n) < 0) {
    for (let i = 0; i < index.count; i += 3) {
      const keep = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, keep);
    }
  }
  return geometry;
}

export const ball = (r, sides = 20, rows = 10) =>
  lathe(Array.from({ length: rows + 1 }, (_, i) => {
    const a = -Math.PI / 2 + (i / rows) * Math.PI;
    return [i === 0 || i === rows ? 0 : r * Math.cos(a), r * Math.sin(a)];
  }), sides);

/** A shallow glass dome over a dial. */
export const dome = (r, height, sides = 28, rows = 6) =>
  lathe(Array.from({ length: rows + 1 }, (_, i) => {
    const a = (i / rows) * (Math.PI / 2);
    return [i === rows ? 0 : r * Math.cos(a), height * Math.sin(a)];
  }), sides);

export const MODULE = 0.042; // tooth size: gears of any count mesh with each other
export const pitch = (teeth, module = MODULE) => (teeth * module) / 2;

/** A gear with a tooth pointing along x. */
export function gear(teeth, thickness = 0.1, style = 'spokes', module = MODULE) {
  const r = pitch(teeth, module);
  const root = r - module * 1.15;
  const tip = r + module * 0.88;
  const step = (Math.PI * 2) / teeth;
  const outline = [];
  for (let i = 0; i < teeth; i++) {
    for (const [radius, a] of [[root, -0.31], [r, -0.235], [tip, -0.12], [tip, 0.12], [r, 0.235], [root, 0.31]]) {
      outline.push([radius * Math.cos((i + a) * step), radius * Math.sin((i + a) * step)]);
    }
  }
  const hub = Math.min(r * 0.32, 0.13);
  const raised = lathe([[0, -thickness * 0.8], [hub * 0.85, -thickness * 0.8], [hub, -thickness * 0.7, 1], [hub, thickness * 0.7], [hub * 0.85, thickness * 0.8, 1], [hub * 0.45, thickness * 0.8], [hub * 0.45, thickness * 1.05], [hub * 0.35, thickness * 1.15, 1], [0, thickness * 1.15]], 18);
  const bevel = Math.min(0.009, module * 0.2);
  if (style === 'solid' || root < 0.17) return merge(prism(outline, [], thickness, bevel), raised);

  const rim = root - Math.max(0.05, r * 0.12);
  const toothed = prism(outline, [circle(rim, Math.max(24, teeth))], thickness, bevel);
  const web = circle(rim + 0.004, Math.max(24, teeth));
  const holes = [];
  if (style === 'holes') {
    const middle = (rim + hub) / 2;
    const count = Math.max(4, Math.round((middle * 6.28) / (rim - hub) / 1.15));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      holes.push(circle((rim - hub) * 0.34, 16, middle * Math.cos(a), middle * Math.sin(a)));
    }
  } else {
    const count = r > 0.6 ? 6 : r > 0.35 ? 5 : 4;
    const spoke = Math.max(0.045, r * 0.1);
    const [low, high] = [hub * 1.3, rim - 0.02];
    for (let i = 0; i < count; i++) {
      const [from, to] = [(i / count) * Math.PI * 2, ((i + 1) / count) * Math.PI * 2];
      const arc = (radius, back) => Array.from({ length: 7 }, (_, k) => {
        const pad = spoke / 2 / radius;
        const f = back ? 1 - k / 6 : k / 6;
        const a = from + pad + (to - from - pad * 2) * f;
        return [radius * Math.cos(a), radius * Math.sin(a)];
      });
      holes.push([...arc(low, false).reverse(), ...arc(high, false)].reverse());
    }
  }
  return merge(toothed, prism(web, holes, thickness * 0.5, 0.008), raised);
}

/** A ring lying flat, with a square section. */
export const ring = (outer, inner, depth, sides = 48) => prism(circle(outer, sides), [circle(inner, sides)], depth, Math.min(0.012, (outer - inner) * 0.25));
