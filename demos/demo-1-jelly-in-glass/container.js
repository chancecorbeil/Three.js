// The glass shapes, each as a formula. Physics (the JavaScript) and rendering
// (the GLSL) use the same signed distance, so the blobs touch exactly the
// wall you see. Keep the two versions of each shape in step.

export const WALL = 0.075; // glass thickness

const CUBE = { half: 1, round: 0.3 };
const SPHERE = { radius: 1.22 };
const PILL = { half: 0.62, radius: 0.92 };
const CYLINDER = { radius: 1.08, half: 1.02, round: 0.24 };
const DONUT = { ring: 0.96, tube: 0.56 };

/**
 * Each function returns the signed distance to the inner wall, negative
 * inside, and writes the outward direction to `n`.
 */
export const SHAPES = {
  Cube(x, y, z, n) {
    const core = CUBE.half - CUBE.round;
    const qx = Math.abs(x) - core;
    const qy = Math.abs(y) - core;
    const qz = Math.abs(z) - core;
    const sx = x < 0 ? -1 : 1;
    const sy = y < 0 ? -1 : 1;
    const sz = z < 0 ? -1 : 1;
    if (qx <= 0 && qy <= 0 && qz <= 0) {
      n[0] = n[1] = n[2] = 0;
      if (qx >= qy && qx >= qz) n[0] = sx;
      else if (qy >= qz) n[1] = sy;
      else n[2] = sz;
      return Math.max(qx, qy, qz) - CUBE.round;
    }
    return awayFrom(Math.max(qx, 0) * sx, Math.max(qy, 0) * sy, Math.max(qz, 0) * sz, n) - CUBE.round;
  },

  Sphere(x, y, z, n) {
    return awayFrom(x, y, z, n) - SPHERE.radius;
  },

  Pill(x, y, z, n) {
    return awayFrom(x, y - Math.min(PILL.half, Math.max(-PILL.half, y)), z, n) - PILL.radius;
  },

  Cylinder(x, y, z, n) {
    const around = Math.sqrt(x * x + z * z) + 1e-9;
    const side = around - (CYLINDER.radius - CYLINDER.round);
    const end = Math.abs(y) - (CYLINDER.half - CYLINDER.round);
    let a = Math.max(side, 0);
    let b = Math.max(end, 0);
    let distance = Math.sqrt(a * a + b * b);
    if (distance > 0) {
      a /= distance;
      b /= distance;
    } else {
      distance = Math.max(side, end);
      a = side >= end ? 1 : 0;
      b = 1 - a;
    }
    n[0] = (a * x) / around;
    n[1] = y < 0 ? -b : b;
    n[2] = (a * z) / around;
    return distance - CYLINDER.round;
  },

  Donut(x, y, z, n) {
    const around = Math.sqrt(x * x + y * y) + 1e-9;
    const toRing = 1 - DONUT.ring / around;
    return awayFrom(x * toRing, y * toRing, z, n) - DONUT.tube;
  },
};

export const SHAPE_NAMES = Object.keys(SHAPES);

function awayFrom(x, y, z, n) {
  const length = Math.sqrt(x * x + y * y + z * z) + 1e-9;
  n[0] = x / length;
  n[1] = y / length;
  n[2] = z / length;
  return length;
}

/** The glass right now: one shape, or part way from one to the next. */
export class Container {
  #other = [0, 0, 0];

  constructor(shape) {
    this.from = shape;
    this.to = shape;
    this.blend = 1; // 0 is all `from`, 1 is all `to`
  }

  wall(x, y, z, n) {
    const to = SHAPES[this.to](x, y, z, n);
    if (this.blend >= 1) return to;
    const m = this.#other;
    const from = SHAPES[this.from](x, y, z, m);
    const k = this.blend;
    awayFrom(m[0] + (n[0] - m[0]) * k, m[1] + (n[1] - m[1]) * k, m[2] + (n[2] - m[2]) * k, n);
    return from + (to - from) * k;
  }
}

const f = (value) => value.toFixed(4);

export const containerGLSL = /* glsl */ `
const float WALL = ${f(WALL)};
const float BOUND = 1.72; // a ball that holds every shape, glass included

uniform int uFrom;
uniform int uTo;
uniform float uBlend;

float shapeWall(int shape, vec3 p) {
  if (shape == 0) {
    vec3 q = abs(p) - ${f(CUBE.half - CUBE.round)};
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - ${f(CUBE.round)};
  }
  if (shape == 1) return length(p) - ${f(SPHERE.radius)};
  if (shape == 2) {
    p.y -= clamp(p.y, -${f(PILL.half)}, ${f(PILL.half)});
    return length(p) - ${f(PILL.radius)};
  }
  if (shape == 3) {
    vec2 q = vec2(length(p.xz), abs(p.y)) - vec2(${f(CYLINDER.radius - CYLINDER.round)}, ${f(CYLINDER.half - CYLINDER.round)});
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${f(CYLINDER.round)};
  }
  return length(vec2(length(p.xy) - ${f(DONUT.ring)}, p.z)) - ${f(DONUT.tube)};
}

float innerWall(vec3 p) {
  float to = shapeWall(uTo, p);
  return uBlend < 1.0 ? mix(shapeWall(uFrom, p), to, uBlend) : to;
}

vec3 wallNormal(vec3 p) {
  vec2 e = vec2(0.002, -0.002);
  return normalize(
    e.xyy * innerWall(p + e.xyy) + e.yyx * innerWall(p + e.yyx) +
    e.yxy * innerWall(p + e.yxy) + e.xxx * innerWall(p + e.xxx));
}
`;
