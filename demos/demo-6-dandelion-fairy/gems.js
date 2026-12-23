// The stones that seeds turn into. Colours are light, not paint, so they can go above 1.

const STONES = {
  ruby: [1.0, 0.03, 0.10],
  garnet: [1.0, 0.10, 0.04],
  rose: [1.0, 0.16, 0.50],
  topaz: [1.0, 0.40, 0.03],
  citrine: [1.0, 0.68, 0.08],
  peridot: [0.42, 0.95, 0.08],
  emerald: [0.03, 0.92, 0.30],
  aquamarine: [0.06, 0.85, 0.85],
  sapphire: [0.05, 0.20, 1.0],
  tanzanite: [0.24, 0.16, 1.0],
  amethyst: [0.58, 0.10, 1.0],
  moonstone: [0.62, 0.78, 1.0],
};

/** Name, stones, and the colour of its button. */
export const CHESTS = [
  ['All gems', ['ruby', 'rose', 'topaz', 'citrine', 'emerald', 'aquamarine', 'sapphire', 'amethyst', 'ruby', 'emerald', 'sapphire', 'amethyst'], null],
  ['Ruby', ['ruby', 'ruby', 'garnet', 'rose'], '#ff3355'],
  ['Topaz', ['topaz', 'topaz', 'citrine', 'garnet'], '#ffa126'],
  ['Emerald', ['emerald', 'emerald', 'peridot', 'aquamarine'], '#2fe58a'],
  ['Sapphire', ['sapphire', 'sapphire', 'aquamarine', 'tanzanite'], '#4d7dff'],
  ['Amethyst', ['amethyst', 'amethyst', 'tanzanite', 'rose'], '#b566ff'],
  ['Moonstone', ['moonstone', 'moonstone', 'aquamarine', 'rose'], '#cfe0ff'],
];

export const pick = (chest) => {
  const stones = CHESTS[chest][1];
  return STONES[stones[Math.floor(Math.random() * stones.length)]];
};
