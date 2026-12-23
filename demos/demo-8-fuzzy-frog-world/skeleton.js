// The bones of the frog and the cat: name, the bone it hangs from, and where it starts at rest.
// Both face along z. L is the side where x is above zero.

/** Adds a mirrored R bone for every L bone. */
const both = (bones) => bones.flatMap(([name, parent, at]) =>
  name.endsWith('L') ? [[name, parent, at], [name.replace(/L$/, 'R'), parent.replace(/L$/, 'R'), [-at[0], at[1], at[2]]]] : [[name, parent, at]]);

/** At rest the frog is spread out with its mouth open, which keeps its parts from growing together. */
export const FROG = both([
  ['body', '', [0, 0.3, -0.1]],
  ['head', 'body', [0, 0.31, 0.06]],
  ['jaw', 'head', [0, 0.285, 0.03]],
  ['armL', 'body', [0.19, 0.24, 0.1]],
  ['forearmL', 'armL', [0.37, 0.17, 0.03]],
  ['handL', 'forearmL', [0.42, 0.03, 0.17]],
  ['thighL', 'body', [0.15, 0.26, -0.38]],
  ['shinL', 'thighL', [0.54, 0.27, -0.3]],
  ['footL', 'shinL', [0.7, 0.25, -0.69]],
  ['toesL', 'footL', [0.88, 0.24, -0.56]],
]);
/** How far the mouth is open at rest, in radians. */
export const GAPE = 0.5;
export const FROG_EYE = { at: [0.165, 0.468, 0.235], radius: 0.098 };
export const FROG_MOUTH = [0, 0.285, 0.03];

export const TAIL = 9;
const tail = (i) => [0, 0.15 - 0.085 * Math.min(1, i / 2.5), -0.5 - i * 0.092];
/** At rest the cat lies with its front paws out and its tail straight behind. */
export const CAT = both([
  ['hips', '', [0, 0.2, -0.28]],
  ['spine', 'hips', [0, 0.24, -0.02]],
  ['chest', 'spine', [0, 0.26, 0.2]],
  ['neck', 'chest', [0, 0.36, 0.33]],
  ['head', 'neck', [0, 0.5, 0.39]],
  ['earL', 'head', [0.085, 0.655, 0.41]],
  ['armL', 'chest', [0.115, 0.18, 0.3]],
  ['forearmL', 'armL', [0.13, 0.07, 0.36]],
  ['pawL', 'forearmL', [0.1, 0.055, 0.64]],
  ...Array.from({ length: TAIL }, (_, i) => [`tail${i}`, i ? `tail${i - 1}` : 'hips', tail(i)]),
]);
export const TAIL_TIP = tail(TAIL);
/** The cat's face is sculpted around the middle of its head, at its own size. */
export const CAT_HEAD = { at: [0, 0.565, 0.45], size: 0.158 };
export const CAT_EYE = { at: [0.4, 0.04, 0.655], radius: 0.31 };
