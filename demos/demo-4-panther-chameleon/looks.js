// What the chameleon can wear. Each look is a set of inks and a set of shapes.
//
// An ink is what a scale does to light, much as in a real panther chameleon:
//   [crystal, white, dark, red]
// `crystal` is the spacing of the tiny crystals in the skin, which decides the
// colour it reflects: 0 indigo, .15 blue, .3 turquoise, .45 green, .6 lime,
// .72 yellow, .84 orange, 1 red. The other three are pigments on top, 0 to 1.
// Scales move between inks by sliding these numbers, so a blue scale on its way
// to orange really does pass through green and yellow.

const BASE = {
  back: [0.46, 0, 0.3, 0], belly: [0.44, 0.15, 0.1, 0], bar: [0.38, 0, 0.5, 0], edge: [0.6, 0, 0.1, 0],
  stripe: [0.4, 0.8, 0, 0], spot: [0.95, 0, 0.1, 0.6], face: [0.6, 0, 0.1, 0], lips: [0.7, 0.45, 0, 0],
  bars: 1, // how strong the bars are
  width: 0, // thinner below 0, wider above
  ragged: 0.5, // how broken their edges are
  fork: 0.3, // how much they split towards the belly
  lean: 0.1, // how far they slant
  spots: 0.3, // how many
  spotSize: 0.5,
  net: 0, // a mesh of fine lines
  line: 0.7, // the pale stripe along the side
  rays: 0.6, // the lines that spread from the eye
};
const look = (name, changes) => ({ ...BASE, ...changes, name });

export const LOOKS = [
  look('Ambilobe', {
    back: [0.62, 0, 0.12, 0], belly: [0.7, 0.12, 0, 0], bar: [0.14, 0.02, 0.18, 0], edge: [0.96, 0, 0.1, 0.75], stripe: [0.24, 0.78, 0, 0],
    spot: [0.98, 0, 0.05, 0.85], face: [0.8, 0, 0, 0.15], lips: [0.72, 0.4, 0, 0], bars: 1, width: 0.1, ragged: 0.6, fork: 0.45, spots: 0.4, line: 0.8, rays: 0.9,
  }),
  look('Nosy Be', {
    back: [0.33, 0, 0.12, 0], belly: [0.37, 0.22, 0, 0], bar: [0.2, 0, 0.32, 0], edge: [0.3, 0.2, 0, 0], stripe: [0.3, 0.92, 0, 0],
    spot: [0.98, 0, 0, 0.75], face: [0.36, 0, 0.05, 0], lips: [0.72, 0.25, 0, 0], bars: 0.75, ragged: 0.3, fork: 0.1, spots: 0.16, spotSize: 0.3, line: 0.85, rays: 0.75,
  }),
  look('Ambanja', {
    back: [0.42, 0, 0.12, 0], belly: [0.47, 0.12, 0, 0], bar: [0.03, 0, 0.12, 0.3], edge: [0.16, 0, 0.1, 0], stripe: [0.33, 0.72, 0, 0],
    spot: [0.72, 0, 0, 0], face: [0.6, 0, 0, 0], lips: [0.66, 0.3, 0, 0], bars: 1, width: 0.2, ragged: 0.4, fork: 0.8, spots: 0.3, spotSize: 0.35, line: 0.6, rays: 1,
  }),
  look('Sambava', {
    back: [0.8, 0, 0.05, 0.05], belly: [0.72, 0.12, 0, 0], bar: [0.5, 0, 0.35, 0], edge: [0.66, 0, 0, 0], stripe: [0.7, 0.8, 0, 0],
    spot: [0.92, 0, 0, 0.6], face: [0.93, 0, 0.05, 0.5], lips: [0.72, 0.5, 0, 0], bars: 0.9, width: -0.1, ragged: 0.8, fork: 0.2, lean: 0.25, spots: 0.45, net: 0.15, line: 0.55, rays: 0.8,
  }),
  look('Tamatave', {
    back: [0.97, 0, 0.12, 0.72], belly: [0.88, 0.1, 0.02, 0.4], bar: [0.46, 0, 0.62, 0], edge: [0.5, 0, 0.3, 0], stripe: [0.6, 0.95, 0, 0],
    spot: [0.6, 0.85, 0, 0], face: [0.98, 0, 0.2, 0.8], lips: [0.68, 0.75, 0, 0], bars: 0.8, width: -0.15, ragged: 0.9, fork: 0.3, spots: 0.42, spotSize: 0.25, line: 0.9, rays: 0.6,
  }),
  look('Ankaramy', {
    back: [0.99, 0.5, 0, 0.42], belly: [0.96, 0.62, 0, 0.3], bar: [0.99, 0.18, 0.12, 0.7], edge: [0.98, 0.6, 0, 0.2], stripe: [0.7, 0.72, 0, 0],
    spot: [0.18, 0.35, 0, 0], face: [0.22, 0.3, 0, 0], lips: [0.72, 0.6, 0, 0], bars: 0.85, ragged: 0.45, fork: 0.5, spots: 0.22, line: 0.75, rays: 0.5,
  }),
  look('Rival', {
    back: [0.72, 0, 0, 0], belly: [0.76, 0, 0, 0.05], bar: [0.9, 0, 0.9, 0.3], edge: [0.93, 0, 0.1, 0.55], stripe: [0.7, 0.9, 0, 0],
    spot: [0.94, 0, 0, 0.75], face: [0.95, 0, 0.1, 0.65], lips: [0.72, 0.6, 0, 0], bars: 1, width: 0.05, ragged: 0.55, fork: 0.7, lean: -0.1, spots: 0.5, line: 0.8, rays: 1,
  }),
  look('Mosaic', {
    back: [0.27, 0, 0.1, 0], belly: [0.34, 0.25, 0, 0], bar: [0.1, 0, 0.35, 0], edge: [0.68, 0, 0, 0], stripe: [0.7, 0.4, 0, 0],
    spot: [0.84, 0, 0, 0.2], face: [0.52, 0, 0, 0], lips: [0.8, 0.2, 0, 0], bars: 0.45, ragged: 0.9, spots: 0.75, spotSize: 0.8, net: 1, line: 0.35, rays: 1,
  }),
  look('Resting', {
    back: [0.47, 0, 0.42, 0], belly: [0.45, 0.12, 0.25, 0], bar: [0.42, 0, 0.68, 0], edge: [0.5, 0, 0.35, 0], stripe: [0.42, 0.62, 0.12, 0],
    spot: [0.62, 0, 0.2, 0.1], face: [0.5, 0, 0.3, 0], lips: [0.55, 0.4, 0.1, 0], bars: 0.7, ragged: 0.4, spots: 0.2, line: 0.6, rays: 0.4,
  }),
];

const INKS = ['back', 'belly', 'bar', 'edge', 'stripe', 'spot', 'face', 'lips'];
const SHAPES = ['bars', 'width', 'ragged', 'fork', 'lean', 'spots', 'spotSize', 'net', 'line', 'rays'];

/** The colours of one look on the shapes of another, so wandering never runs out of patterns. */
export const cross = (colours, shapes) => ({ ...colours, ...Object.fromEntries(SHAPES.map((key) => [key, (colours[key] + 2 * shapes[key]) / 3])) });

/** Lays a look out as the eleven vec4s that patternGLSL reads. `mood` runs from 0, calm, to 1, fired up. */
export function writeLook(target, { mood, seed, ...from }) {
  // Excitement spreads the crystals apart (towards yellow and red) and clears the dark pigment.
  const heat = mood - 0.5;
  INKS.forEach((key, i) => {
    const [crystal, white, dark, red] = from[key];
    const dullness = key === 'bar' ? 0.16 : 0.5;
    target[i].set(
      Math.min(1, Math.max(0, crystal + heat * (crystal > 0.36 ? 0.24 : 0.1))), white * (1 + heat * 0.3),
      Math.min(0.95, Math.max(0, dark - heat * dullness)), Math.max(0, red * (1 + heat * 0.7)),
    );
  });
  const s = SHAPES.map((key) => from[key]);
  target[8].set(s[0] * (0.85 + 0.3 * mood), s[1], s[2], s[3]);
  target[9].set(s[4], s[5], s[6], s[7]);
  target[10].set(s[8], s[9], seed, 0);
}
