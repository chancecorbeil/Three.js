// The glass cube, as a formula. Physics (here) and rendering (the GLSL below)
// use the same signed distance, so the blobs touch exactly the wall you see.

export const HALF = 1; // half the width of the space inside
export const ROUND = 0.3; // corner radius of the inner wall
export const WALL = 0.075; // glass thickness

/**
 * Signed distance from a point in the cube's own frame to the inner wall,
 * negative inside. Writes the outward direction to `n`.
 */
export function innerWall(x, y, z, n) {
  const core = HALF - ROUND;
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
    return Math.max(qx, qy, qz) - ROUND;
  }

  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  const len = Math.hypot(ox, oy, oz);
  n[0] = (ox / len) * sx;
  n[1] = (oy / len) * sy;
  n[2] = (oz / len) * sz;
  return len - ROUND;
}

export const containerGLSL = /* glsl */ `
const float WALL = ${WALL.toFixed(4)};
const float BOUND = ${((HALF - ROUND) * Math.sqrt(3) + ROUND + WALL + 0.02).toFixed(4)};

float innerWall(vec3 p) {
  vec3 q = abs(p) - ${(HALF - ROUND).toFixed(4)};
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - ${ROUND.toFixed(4)};
}

vec3 wallNormal(vec3 p) {
  vec2 e = vec2(0.002, -0.002);
  return normalize(
    e.xyy * innerWall(p + e.xyy) + e.yyx * innerWall(p + e.yyx) +
    e.yxy * innerWall(p + e.yxy) + e.xxx * innerWall(p + e.xxx));
}
`;
