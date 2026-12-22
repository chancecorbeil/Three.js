// The kinds of koi, and each fish's own markings. Every fish gets one row of
// numbers in a texture, which `skin()` in shaders.js turns into a pattern.

import { Color, DataTexture, FloatType, RGBAFormat } from 'three';
import { randomizer } from '../../shared/random.js';

export const MAX_KOI = 40;
const TEXELS = 8;

const WHITE = ['#f6f1e8', '#f3eee6', '#faf5ec'];
const RED = ['#dc2f0c', '#cf2008', '#e6470f', '#c81a0a'];
const BLACK = ['#0c0d12', '#11131a'];

// base: skin. hi: the red markings. sumi: the black ones. Each cover is the
// share of the back they take. net: dark edges on every scale.
export const VARIETIES = [
  { name: 'Kohaku', hiCover: [0.45, 0.62] },
  { name: 'Sanke', hiCover: [0.42, 0.58], sumiCover: [0.2, 0.28], sumiScale: 2.1 },
  { name: 'Showa', hiCover: [0.45, 0.58], sumiCover: [0.42, 0.54], sumiScale: 1, sumiOnHead: 1, finBlack: 1 },
  { name: 'Tancho', tancho: 1 },
  {
    name: 'Asagi', base: ['#7d9fba', '#6d8fae', '#8dabc0'], hi: ['#d8501c', '#c8431a'], flank: 1,
    net: '#1c3350', netAmount: 0.95, headPale: 0.8, fin: '#e08a58',
  },
  {
    name: 'Shusui', base: ['#a9c4d4', '#97b7cc'], hi: ['#dd4a17', '#e25a1e'], flank: 0.9, doitsu: 1, dorsalLine: 1,
    net: '#1b2c49', headPale: 0.7, fin: '#e79a6c',
  },
  { name: 'Yamabuki', base: ['#f3b01c', '#eda40f', '#f7c03a'], metallic: 1, net: '#a85e05', netAmount: 0.38, fin: '#ffd267' },
  { name: 'Platinum', base: ['#e4e6e6', '#dcdfe2'], metallic: 1, net: '#8c98a3', netAmount: 0.3, fin: '#f2f4f5' },
  { name: 'Utsuri', base: ['#f4ede0', '#f2a516', '#e2501a'], sumiCover: [0.5, 0.6], sumiScale: 0.9, sumiOnHead: 1, finBlack: 1 },
  { name: 'Chagoi', base: ['#a8703a', '#96683c', '#8a7446'], net: '#472a12', netAmount: 0.62, fin: '#b98450' },
  { name: 'Goshiki', base: ['#c3c9cf', '#b3bac4'], hiCover: [0.45, 0.58], net: '#141a2c', netAmount: 0.92, headPale: 0.8 },
  {
    name: 'Kujaku', base: ['#e3e3dd', '#dadbd6'], hi: ['#ee7a10', '#e4620d'], hiCover: [0.5, 0.64], metallic: 0.8,
    net: '#2b2d33', netAmount: 0.75, headPale: 0.5,
  },
];
export const VARIETY_CHOICES = ['Mixed', ...VARIETIES.map(({ name }) => name)];

export class Skins {
  constructor(seed) {
    this.choice = 0;
    this.seed = seed;
    this.shapes = [];
    this.data = new Float32Array(MAX_KOI * TEXELS * 4);
    this.texture = new DataTexture(this.data, TEXELS, MAX_KOI, RGBAFormat, FloatType);
    this.write();
  }

  reroll(seed) {
    this.seed = seed;
    this.write();
  }

  write() {
    const random = randomizer(this.seed);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const within = (range) => (range ? range[0] + (range[1] - range[0]) * random() : 0);
    const rgb = (hex) => new Color(hex).toArray();
    let deck = [];
    for (let i = 0; i < MAX_KOI; i++) {
      // Deal every variety once before any comes round again.
      if (!deck.length) {
        deck = VARIETIES.map((_, index) => index);
        for (let j = deck.length - 1; j > 0; j--) {
          const k = Math.floor(random() * (j + 1));
          [deck[j], deck[k]] = [deck[k], deck[j]];
        }
      }
      const dealt = deck.pop();
      const kind = VARIETIES[this.choice ? this.choice - 1 : dealt];
      const base = pick(kind.base ?? WHITE);
      const longFins = random() < 0.28; // butterfly koi
      this.shapes[i] = { size: random(), finLength: longFins ? 1.6 + 0.3 * random() : 0.92 + 0.2 * random() };
      this.data.set(
        [
          ...rgb(base), kind.metallic ?? 0,
          ...rgb(pick(kind.hi ?? RED)), within(kind.hiCover),
          ...rgb(pick(BLACK)), within(kind.sumiCover),
          ...rgb(kind.net ?? '#8d7f74'), kind.netAmount ?? 0.16,
          0.85 + 0.4 * random(), kind.sumiScale ?? 1, kind.sumiOnHead ?? 0, kind.flank ?? 0,
          kind.tancho ?? 0, kind.doitsu ?? 0, kind.dorsalLine ?? 0, random() * 90,
          ...rgb(kind.fin ?? (kind.base ? base : '#f7f3ec')), kind.finBlack ?? 0,
          kind.headPale ?? 0, 0.94 + 0.14 * random(), 0, 0,
        ],
        i * TEXELS * 4,
      );
    }
    this.texture.needsUpdate = true;
  }
}
