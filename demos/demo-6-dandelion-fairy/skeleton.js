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
  ...mirrored('arm', 'clavicle*', [0.062, 0.76, -0.01]),
  ...mirrored('forearm', 'arm*', [0.1504, 0.6716, -0.012]),
  ...mirrored('hand', 'forearm*', [0.2317, 0.5903, -0.006]),
  ...mirrored('fingers', 'hand*', [0.2584, 0.5636, -0.006]),
  ...mirrored('tips', 'fingers*', [0.27, 0.552, -0.006]),
  ...mirrored('thumb', 'hand*', [0.2408, 0.5812, 0.0078]),
  ...mirrored('thigh', 'hips', [0.031, 0.52, 0]),
  ...mirrored('shin', 'thigh*', [0.034, 0.29, 0.004]),
  ...mirrored('foot', 'shin*', [0.035, 0.055, -0.006]),
];

export const JOINT = Object.fromEntries(BONES.map(([name, , at]) => [name, at]));

/** The head has its own units: chin at y = 0, crown at y = 1, middle of the neck at z = 0. */
export const HEAD = { at: [0, 0.822, -0.0065], size: 0.138 };
export const SKULL = [0, 0.58, 0.07]; // the middle of it
export const headToWorld = ([x, y, z]) => [HEAD.at[0] + x * HEAD.size, HEAD.at[1] + y * HEAD.size, HEAD.at[2] + z * HEAD.size];
export const EYE = { at: [0.1351, 0.4846, 0.3463], radius: 0.073 }; // the left one, in head units; sculpt/face.js prints them
