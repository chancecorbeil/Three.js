// Landmarks of the chameleon at rest, with its tail held straight out behind.
// Used to sculpt it, to move it and to paint it. Units: the body is about 1.7 long.
// x runs from tail to snout, y is up, z is out through its left side.

export const HEAD = { origin: [1.0, 0.61, 0], pitch: 0.06 };
export const NECK = [0.7, 0.58, 0];

/** The eyes, relative to the head. `axis` is where a resting eye points; z flips for the right eye. */
export const EYE = { center: [0.095, 0.035, 0.098], axis: [0.26, 0.08, 0.962], ball: 0.04, reach: 0.079 };

export const TAIL = { start: -0.95, end: -3.32, y: 0.46 };

const cos = Math.cos(HEAD.pitch);
const sin = Math.sin(HEAD.pitch);
export const headToWorld = ([x, y, z]) => [HEAD.origin[0] + x * cos - y * sin, HEAD.origin[1] + x * sin + y * cos, z];
export const worldToHead = ([x, y, z]) => {
  const dx = x - HEAD.origin[0];
  const dy = y - HEAD.origin[1];
  return [dx * cos + dy * sin, dy * cos - dx * sin, z];
};

/** The line between the lips, in head space: height at each distance along the head. */
export const mouthLine = (x) => {
  const t = (x + 0.07) / 0.5;
  return -0.098 + 0.052 * t * t - 0.028 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) + 0.03 * Math.max(0, 0.18 - t);
};
export const MOUTH = { from: -0.07, to: 0.44 };
