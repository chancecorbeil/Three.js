// The fairy's bones as they stand at rest: arms out and down, facing +z, feet at
// y = 0 and the top of the head near y = 1. The sculpture is built around these.

const mirrored = (name, parent, [x, y, z]) => [
  [`${name}L`, parent.replace('*', 'L'), [x, y, z]],
  [`${name}R`, parent.replace('*', 'R'), [-x, y, z]],
];

/** Name, parent, and where the joint is. Parents come first. */
export const BONES = [
  ['hips', null, [0, 0.545, 0]],
  ['spine', 'hips', [0, 0.605, -0.002]],
  ['chest', 'spine', [0, 0.675, -0.006]],
  ['neck', 'chest', [0, 0.782, -0.012]],
  ['head', 'neck', [0, 0.832, -0.006]],
  ...mirrored('clavicle', 'chest', [0.016, 0.762, -0.006]),
  ...mirrored('arm', 'clavicle*', [0.07, 0.76, -0.01]),
  ...mirrored('forearm', 'arm*', [0.1584, 0.6716, -0.012]),
  ...mirrored('hand', 'forearm*', [0.2397, 0.5903, -0.006]),
  ...mirrored('fingers', 'hand*', [0.2708, 0.5592, -0.006]),
  ...mirrored('tips', 'fingers*', [0.2843, 0.5457, -0.006]),
  ...mirrored('thumb', 'hand*', [0.2503, 0.5797, 0.01]),
  ...mirrored('thigh', 'hips', [0.036, 0.52, 0]),
  ...mirrored('shin', 'thigh*', [0.04, 0.29, 0.004]),
  ...mirrored('foot', 'shin*', [0.04, 0.055, -0.006]),
];

export const JOINT = Object.fromEntries(BONES.map(([name, , at]) => [name, at]));

/** The head is sculpted in its own units: chin at y = 0, crown at y = 1. */
export const HEAD = { at: [0, 0.815, 0.004], size: 0.19 };
export const headToWorld = ([x, y, z]) => [HEAD.at[0] + x * HEAD.size, HEAD.at[1] + y * HEAD.size, HEAD.at[2] + z * HEAD.size];
export const EYE = { at: [0.172, 0.435, 0.205], radius: 0.15 }; // the left one, in head units
