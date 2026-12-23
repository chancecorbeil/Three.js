// The stones that seeds turn into. Colours are light, not paint, so they can go above 1.

const STONES = {
  ruby: [1.0, 0.03, 0.10],
  garnet: [1.0, 0.10, 0.04],
  coral: [1.0, 0.22, 0.20],
  rose: [1.0, 0.16, 0.50],
  topaz: [1.0, 0.40, 0.03],
  citrine: [1.0, 0.68, 0.08],
  peridot: [0.42, 0.95, 0.08],
  emerald: [0.03, 0.92, 0.30],
  aquamarine: [0.06, 0.85, 0.85],
  turquoise: [0.03, 0.62, 1.0],
  sapphire: [0.05, 0.20, 1.0],
  tanzanite: [0.24, 0.16, 1.0],
  amethyst: [0.58, 0.10, 1.0],
  tourmaline: [1.0, 0.08, 0.85],
  moonstone: [0.62, 0.78, 1.0],
  pearl: [1.0, 0.80, 0.74],
};

/** Name, stones in the order they blend, and the colours of its button. The first is a different one each time. */
export const CHESTS = [
  ['Surprise', null, null],
  ['Rainbow', ['ruby', 'topaz', 'citrine', 'peridot', 'emerald', 'aquamarine', 'sapphire', 'amethyst', 'tourmaline'], ['#ff3355', '#ffd23c', '#2fe58a', '#4d7dff', '#b566ff']],
  ['Sunset', ['ruby', 'garnet', 'topaz', 'citrine', 'coral', 'rose', 'amethyst'], ['#ff3355', '#ffa126', '#ff6fa8', '#9b5cff']],
  ['Ocean', ['sapphire', 'turquoise', 'aquamarine', 'moonstone', 'emerald', 'turquoise'], ['#2f55ff', '#1fc7ff', '#36e6d0']],
  ['Spring', ['emerald', 'peridot', 'citrine', 'pearl', 'rose', 'aquamarine'], ['#2fe58a', '#c9f04a', '#ff8fc0']],
  ['Candy', ['rose', 'tourmaline', 'amethyst', 'turquoise', 'moonstone', 'pearl'], ['#ff5fa8', '#e05cff', '#4fd0ff']],
  ['Ember', ['garnet', 'ruby', 'topaz', 'citrine', 'topaz'], ['#ff2f1f', '#ffb02e']],
  ['Frost', ['moonstone', 'aquamarine', 'sapphire', 'tanzanite', 'moonstone', 'pearl'], ['#eef4ff', '#7fdcff', '#5a62ff']],
];
export const THEMES = CHESTS.length - 1;

const stones = (chest) => CHESTS[chest][1].map((name) => STONES[name]);
export const pick = (chest) => {
  const all = stones(chest);
  return all[Math.floor(Math.random() * all.length)];
};
const PALETTES = CHESTS.map(([, names], i) => names && stones(i));
/** A colour part of the way round a chest's stones, blending from each to the next. */
export function blend(chest, q, out = []) {
  const all = PALETTES[chest];
  const at = (((q % 1) + 1) % 1) * all.length;
  const i = Math.floor(at) % all.length;
  const t = at % 1;
  const next = all[(i + 1) % all.length];
  for (let c = 0; c < 3; c++) out[c] = all[i][c] + (next[c] - all[i][c]) * t;
  return out;
}
