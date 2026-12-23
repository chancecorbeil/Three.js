import { DataTexture, FloatType, LinearFilter, RepeatWrapping, RGBAFormat, Vector3 } from 'three';

/** Colour sets: name, six colours that follow each other in a loop, the darkest and the
 * lightest, and how sharply one gives way to the next (0 is evenly, 0.5 at once). */
export const PALETTES = [
  ['Candy', ['#ff1f5a', '#ff8a1f', '#ffdf3d', '#14cf9b', '#129bff', '#a83cff'], '#1a0533', '#fff3de'],
  ['Lagoon', ['#0353a4', '#00b4c8', '#62f5cf', '#fff0b3', '#ff7f5e', '#0a7f8f'], '#02172b', '#effffa'],
  ['Ember', ['#74091f', '#e0252f', '#ff6a14', '#ffc13d', '#fff1a6', '#b8155c'], '#1a0308', '#fff4d6'],
  ['Peacock', ['#067a5b', '#16c98a', '#d0ec5a', '#e39a18', '#1c4fe0', '#4a1a9e'], '#05152b', '#f4ffd9'],
  ['Midnight', ['#1c1378', '#3b45ea', '#1fc9f7', '#f2f6ff', '#ff3f9d', '#7a1cc0'], '#06041f', '#f7f4ff'],
  ['Zebra', ['#0b0b0d', '#f6f2e9', '#17171b', '#f6f2e9', '#f0162f', '#f6f2e9'], '#060607', '#fffaf0', 0.36],
];

const toLinear = (hex) => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
// Colours are mixed in OKLab, so what lies between two of them stays clean.
const toLab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const fromLab = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.max(0, x));
};

const WIDTH = 256;

/** One row per colour set, each a seamless loop. */
export function paletteTexture() {
  const data = new Float32Array(WIDTH * PALETTES.length * 4);
  PALETTES.forEach(([, colors, , , sharp = 0], row) => {
    const labs = colors.map((c) => toLab(toLinear(c)));
    for (let i = 0; i < WIDTH; i++) {
      const at = (i / WIDTH) * labs.length;
      const [a, b] = [labs[Math.floor(at)], labs[(Math.floor(at) + 1) % labs.length]];
      const f = Math.min(1, Math.max(0, ((at % 1) - sharp) / (1 - 2 * sharp)));
      data.set([...fromLab(a.map((x, k) => x + (b[k] - x) * f)), 1], (row * WIDTH + i) * 4);
    }
  });
  const texture = new DataTexture(data, WIDTH, PALETTES.length, RGBAFormat, FloatType);
  texture.wrapS = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const darkest = PALETTES.map(([, , dark]) => new Vector3(...toLinear(dark)));
/** What the farthest walls blend into: deep, but never black. */
export const deepest = PALETTES.map(([, colors, dark]) => {
  const all = colors.map(toLinear);
  return new Vector3(...toLinear(dark).map((x, k) => x * 0.6 + (all.reduce((sum, c) => sum + c[k], 0) / all.length) * 0.4));
});
export const lightest = PALETTES.map(([, , , light]) => new Vector3(...toLinear(light)));
