// The lie of the land: how high the ground is anywhere, and which way its fur is combed.

const { sin, cos, hypot, exp } = Math;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Round tufty hummocks: x, z, width, height. */
const MOUNDS = [[-3.4, -4.6, 1.5, 0.95], [4.9, -5.2, 1.9, 1.35], [7.6, -1.5, 1.7, 0.9], [-7.2, -1.2, 1.9, 1.2], [-1.0, -9.5, 2.6, 1.7], [2.2, 6.9, 1.7, 0.6], [-5.6, 5.6, 1.8, 0.8], [10.5, -9.5, 3.0, 2.5], [-10.5, -9.0, 3.2, 2.8]];
/** Pompom trees: x, z, height of the stalk, size of the ball. */
export const TREES = [[-3.0, -8.4, 1.45, 0.83], [-6.4, -6.6, 1.1, 0.63], [2.7, -9.6, 1.65, 0.95], [4.8, -8.8, 0.92, 0.57], [8.3, -6.2, 1.6, 0.92], [-9.2, -7.8, 1.9, 1.05], [-0.6, -14, 1.9, 1.3], [12.5, -13, 4.2, 1.9], [-14, -14, 4.6, 2.0], [-9.5, 7.8, 2.2, 0.9], [9.2, 8.2, 2.6, 1.0], [10.6, 3.2, 2.4, 1.0], [-11.5, 1.8, 2.8, 1.1], [1.0, 11.5, 3.0, 1.2]];

/** Nearly flat in the middle, where the animals are, and rolling further out. */
export function heightAt(x, z) {
  const r = hypot(x, z);
  let y = 0.05 * sin(x * 1.1 + z * 0.4 + 1) + 0.04 * sin(z * 1.3 - x * 0.5);
  y += smooth(2.8, 9, r) * (0.42 * sin(x * 0.42 + 0.8) * cos(z * 0.37 - 0.5) + 0.22 * sin(x * 0.7 + z * 0.55 + 2));
  y += smooth(11, 38, r) * (2.6 + 2.3 * sin(x * 0.17 + 1.3) * cos(z * 0.13) + 1.3 * sin(x * 0.09 - z * 0.21));
  for (const [a, b, w, h] of MOUNDS) y += h * exp(-((x - a) ** 2 + (z - b) ** 2) / (w * w * 0.55));
  return y;
}

export function normalAt(x, z, e = 0.05) {
  const a = heightAt(x - e, z) - heightAt(x + e, z);
  const b = heightAt(x, z - e) - heightAt(x, z + e);
  const l = hypot(a, b, 2 * e);
  return [a / l, (2 * e) / l, b / l];
}

/** Swirls and partings, as an angle. */
export const combAt = (x, z) =>
  1.1 + 1.15 * sin(x * 0.55 + sin(z * 0.62) * 1.4) + 0.95 * cos(z * 0.71 - x * 0.28 + 0.6) + 0.45 * sin(x * 1.7 + z * 1.2) + 0.3 * sin(z * 3.1 - x * 2.3);

/** Smooth random patches from 0 to 1, about one unit across. */
export function patchAt(x, z) {
  const spot = (i, k) => {
    let h = (Math.imul(i, 374761393) + Math.imul(k, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const [i, k] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, z - k)];
  return (spot(i, k) * (1 - u) + spot(i + 1, k) * u) * (1 - v) + (spot(i, k + 1) * (1 - u) + spot(i + 1, k + 1) * u) * v;
}
