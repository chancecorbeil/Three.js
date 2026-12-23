// The sounds of speech, as settings for the voice in voice.js.
//
// f: the first three resonances of the throat and mouth, in Hz
// voice, breath: how much the vocal folds buzz and how much air rushes past them
// hiss, at, width: noise made at the teeth or lips, and where it sits in Hz
// nose: how much sound goes through the nose
// jaw, wide, tongue, bite: the shape of the mouth to draw, 0 to 1 (wide: -1 rounded to 1 stretched)

const vowel = (f1, f2, f3, jaw, wide, to) => ({ f: [f1, f2, f3], voice: 1, jaw, wide, to, vowel: true });
const sound = (time, glide, settings) => ({ voice: 0, breath: 0, hiss: 0, at: 4000, width: 2000, nose: 0, wide: 0, jaw: 0.15, tongue: 0, bite: 0, time, glide, ...settings });

export const PHONEMES = {
  IY: vowel(320, 2350, 3050, 0.34, 1),
  IH: vowel(450, 2020, 2700, 0.42, 0.7),
  EH: vowel(620, 1880, 2650, 0.62, 0.6),
  AE: vowel(760, 1760, 2600, 0.8, 0.75),
  AA: vowel(830, 1300, 2650, 1, 0.1),
  AH: vowel(680, 1330, 2600, 0.72, 0.1),
  AO: vowel(630, 980, 2600, 0.85, -0.55),
  UH: vowel(480, 1150, 2450, 0.45, -0.5),
  UW: vowel(350, 950, 2400, 0.3, -1),
  ER: vowel(510, 1380, 1750, 0.42, -0.35),
  // These end somewhere other than where they start. The start is held, and the end comes when the key is let go.
  EY: vowel(520, 2020, 2700, 0.55, 0.8, 'IY'),
  AY: vowel(810, 1350, 2650, 0.95, 0.25, 'IY'),
  OW: vowel(540, 960, 2550, 0.7, -0.7, 'UW'),
  AW: vowel(800, 1350, 2600, 0.95, 0.1, 'UW'),

  W: sound(0.055, 0.075, { f: [310, 640, 2300], voice: 0.6, jaw: 0.14, wide: -1 }),
  Y: sound(0.045, 0.08, { f: [280, 2400, 3100], voice: 0.6, jaw: 0.2, wide: 0.9, tongue: 0.4 }),
  R: sound(0.06, 0.075, { f: [340, 1120, 1480], voice: 0.65, jaw: 0.26, wide: -0.6, tongue: 0.5 }),
  L: sound(0.06, 0.04, { f: [350, 1080, 2900], voice: 0.6, jaw: 0.34, tongue: 1 }),
  M: sound(0.065, 0.028, { f: [280, 1050, 2300], voice: 0.55, nose: 1, jaw: 0 }),
  N: sound(0.06, 0.035, { f: [280, 1650, 2650], voice: 0.55, nose: 1, jaw: 0.22, wide: 0.3, tongue: 1 }),
  NG: sound(0.07, 0.045, { f: [280, 2150, 2750], voice: 0.5, nose: 1, jaw: 0.3, wide: 0.3 }),
  V: sound(0.06, 0.035, { f: [260, 1150, 2400], voice: 0.45, hiss: 0.14, at: 6200, width: 5000, jaw: 0.1, bite: 1 }),
  DH: sound(0.05, 0.035, { f: [280, 1450, 2600], voice: 0.5, hiss: 0.1, at: 5500, width: 5000, jaw: 0.2, tongue: 0.9 }),
  Z: sound(0.075, 0.035, { f: [270, 1650, 2650], voice: 0.4, hiss: 0.55, at: 6500, width: 1800, jaw: 0.1, wide: 0.6 }),
  F: sound(0.09, 0.035, { f: [340, 1150, 2400], hiss: 0.3, at: 6500, width: 6000, jaw: 0.1, bite: 1 }),
  S: sound(0.1, 0.035, { f: [320, 1650, 2650], hiss: 0.9, at: 6800, width: 1700, jaw: 0.08, wide: 0.6 }),
  SH: sound(0.1, 0.04, { f: [320, 1850, 2600], hiss: 0.9, at: 3100, width: 1100, jaw: 0.14, wide: -0.6 }),
  TH: sound(0.08, 0.035, { f: [320, 1450, 2600], hiss: 0.25, at: 6000, width: 6000, jaw: 0.2, tongue: 0.9 }),
  HH: sound(0.06, 0.05, { breath: 1, jaw: 0.5 }), // takes the shape of whatever follows

  // Stops are a silence and then a pop.
  B: sound(0.045, 0.025, { f: [220, 950, 2300], voice: 0.22, jaw: 0, pop: { hiss: 0.5, at: 1000, width: 900 } }),
  D: sound(0.045, 0.03, { f: [220, 1750, 2750], voice: 0.22, jaw: 0.15, tongue: 1, pop: { hiss: 0.8, at: 4600, width: 1800 } }),
  G: sound(0.045, 0.04, { f: [220, 2050, 2450], voice: 0.22, jaw: 0.25, pop: { hiss: 0.8, at: 2200, width: 700 } }),
  P: sound(0.05, 0.03, { f: [260, 950, 2300], jaw: 0, pop: { hiss: 0.6, at: 1000, width: 900, breath: 0.035 } }),
  T: sound(0.05, 0.03, { f: [260, 1750, 2750], jaw: 0.15, tongue: 1, pop: { hiss: 1, at: 5000, width: 2200, breath: 0.04 } }),
  K: sound(0.05, 0.04, { f: [260, 2050, 2450], jaw: 0.25, pop: { hiss: 1, at: 2300, width: 800, breath: 0.045 } }),
};

/** Splits "R AY" into the sounds before the vowel, the vowel, and the sounds after it. */
export function parseSyllable(text) {
  const names = text.trim().split(/\s+/);
  const middle = names.findIndex((name) => PHONEMES[name].vowel);
  return { start: names.slice(0, middle), vowel: names[middle], end: names.slice(middle + 1) };
}
