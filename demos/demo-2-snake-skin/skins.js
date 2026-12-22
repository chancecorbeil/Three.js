// What each snake wears: a pattern, a set of colours and some small changes
// of its own. The patterns are drawn in shaders.js, in this order.

import { Color, DataTexture, FloatType, RGBAFormat } from 'three';
import { randomizer } from '../../shared/random.js';
import { MAX_SNAKES } from './weave.js';

// Colours: main, marking, outline, pale.
export const PATTERNS = [
  {
    name: 'Diamonds',
    length: 1.7,
    colors: [
      ['#a8895a', '#3a2517', '#160e09', '#f0dfb4'],
      ['#c0603a', '#54170f', '#1d0705', '#ffd9a0'],
      ['#7f8f8c', '#28363c', '#0b1114', '#e4efe6'],
      ['#c99a2e', '#1f3a34', '#081412', '#fff0b0'],
    ],
  },
  {
    name: 'Bands',
    length: 2.3,
    colors: [
      ['#c4170c', '#0d0b0c', '#0d0b0c', '#ffc414'],
      ['#e8e2d0', '#12151c', '#12151c', '#e8e2d0'],
      ['#ff6a13', '#160d10', '#160d10', '#fff1d6'],
      ['#1d6fd1', '#080d1c', '#080d1c', '#bfe9ff'],
    ],
  },
  {
    name: 'Stripes',
    length: 0.8,
    colors: [
      ['#1c2a24', '#0a100e', '#d8401f', '#f3dc4c'],
      ['#123c4c', '#071519', '#f0672e', '#63dcd3'],
      ['#4d2b1b', '#1a0d08', '#c98a3a', '#f7e2ae'],
      ['#1b1c22', '#08080b', '#b81f3a', '#f1ece0'],
    ],
  },
  {
    name: 'Saddles',
    length: 1.6,
    colors: [
      ['#d98a4a', '#a52a12', '#2a0906', '#f7d9a4'],
      ['#c9ab82', '#5a2c1a', '#1c0d08', '#f4e6c8'],
      ['#e7b7a0', '#c4483a', '#6d1a1c', '#fff0e2'],
      ['#8f9a70', '#38421f', '#12170a', '#e6e8b8'],
    ],
  },
  {
    name: 'Net',
    length: 1.5,
    colors: [
      ['#8a6a38', '#5b3f22', '#120c08', '#f0c24a'],
      ['#b98f3c', '#7a5220', '#170d06', '#fff0b8'],
      ['#5d6f86', '#33415a', '#080b14', '#cfe0ea'],
      ['#a35f7a', '#5a2a48', '#14060f', '#ffcfae'],
    ],
  },
  {
    name: 'Zigzag',
    length: 1.15,
    colors: [
      ['#aeb4ae', '#15161a', '#4c5353', '#eef0e6'],
      ['#b5713a', '#3b150a', '#6b3318', '#f3cf96'],
      ['#6e9a52', '#12240f', '#33552a', '#e8f2a0'],
      ['#d8b04a', '#2a1a10', '#8a6322', '#fff2c0'],
    ],
  },
  {
    name: 'Freckles',
    length: 1.2,
    colors: [
      ['#3f9a3a', '#123d2a', '#1e6a4a', '#d9f26a'],
      ['#158f9a', '#0a3350', '#125a78', '#a6ffe0'],
      ['#e2a01c', '#7a3208', '#b8600e', '#fff3a8'],
      ['#6b3fa0', '#23104a', '#432478', '#f0b0ff'],
    ],
  },
  {
    name: 'Lightning',
    length: 0.95,
    colors: [
      ['#1f9a4a', '#0c5a34', '#0a4a38', '#f4fbe4'],
      ['#e0521a', '#8a1c0c', '#6d1208', '#ffeec8'],
      ['#23242c', '#0c0c12', '#08080c', '#e9c84a'],
      ['#2456b8', '#102a70', '#0a1c50', '#e2f4ff'],
    ],
  },
];

/** Settings for the Pattern slider: a different one on each snake, or one for all. */
export const PATTERN_CHOICES = ['Mixed', ...PATTERNS.map(({ name }) => name)];

const COLUMNS = 6;

export class Skins {
  constructor(seed) {
    this.texture = new DataTexture(new Float32Array(MAX_SNAKES * COLUMNS * 4), COLUMNS, MAX_SNAKES, RGBAFormat, FloatType);
    this.choice = 0;
    this.reroll(seed);
  }

  /** New skins for every snake. */
  reroll(seed) {
    this.seeds = Array.from({ length: MAX_SNAKES }, (_, i) => ({ seed: seed + i * 101, turn: i + (seed % 97) }));
    this.write();
  }

  /** The next skin for one snake. */
  change(snake) {
    const entry = this.seeds[snake];
    entry.seed += 7919;
    entry.turn++;
    this.write();
  }

  write() {
    const data = this.texture.image.data;
    const color = new Color();
    this.seeds.forEach(({ seed, turn }, snake) => {
      const random = randomizer(seed);
      // Take turns, so a few snakes never share one pattern by chance.
      const type = this.choice === 0 ? (turn * 3) % PATTERNS.length : this.choice - 1;
      const { length, colors } = PATTERNS[type];
      const set = colors[(turn + Math.floor(turn / PATTERNS.length)) % colors.length];
      const hue = (random() - 0.5) * 0.035;
      const light = (random() - 0.5) * 0.05;
      const o = snake * COLUMNS * 4;
      data.set([type, length * (0.8 + 0.45 * random()), random() * 100, 0.1 + 0.65 * random() ** 2], o);
      set.forEach((hex, i) => {
        color.set(hex).offsetHSL(hue, 0, light * (i === 1 ? 0.3 : 1));
        data.set([color.r, color.g, color.b, 1], o + 4 + i * 4);
      });
      data.set([0.3 + 0.7 * random(), 0.8 + 0.4 * random(), random(), random()], o + 20); // ridge, marking size, eye, spare
    });
    this.texture.needsUpdate = true;
  }
}
