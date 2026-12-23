// The words the keyboard sings, one syllable for each key press. An original
// verse, written for this demo. Each entry is what to show, then its sounds
// from phonemes.js. A word's later syllables start with a dash.

const read = (text) => text.trim().split('\n').map((line) => line.trim().split(/\s*,\s*/).map((entry) => {
  const [word, sounds] = entry.split(/\s*:\s*/);
  return { word: word.replace(/^-/, ''), joined: word.startsWith('-'), sounds };
}));

export const VERSE = read(`
  We: W IY, are: AA R, the: DH AH, ri: R AY, -ders: D ER Z, of: AH V, the: DH AH, mor: M AO R, -ning: N IH NG
  Liv: L IH V, -ing: IH NG, in: IH N, a: AH, world: W ER L D, of: AH V, wi: W AY, -re: ER
  No: N OW, one: W AH N, gave: G EY V, the: DH AH, wheels: W IY L Z, a: AH, war: W AO R, -ning: N IH NG
  Roll: R OW L, me: M IY, o: OW, -ver: V ER, high: HH AY, -er: ER, high: HH AY, -er: ER
`);

export const SOUNDS = {
  verse: VERSE,
  yeah: read(`Yeah: Y AE, na: N AA, way: W EY, oh: OW, ay: AY, ee: IY, wah: W AA, la: L AA, no: N OW, whoa: W OW, hey: HH EY, yow: Y AW`),
  ah: read(`Aah: AA`),
  ee: read(`Eee: IY`),
  oh: read(`Ohh: OW`),
  ay: read(`Ayy: EY`),
  ooh: read(`Ooh: UW`),
};

// The demo song. Each note is [beats to wait since the last, how long to hold, pitch]. A pitch list is a chord.
const A3 = 57, C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, A4 = 69, B4 = 71, C5 = 72, D5 = 74, E5 = 76, F5 = 77, G5 = 79;
export const SONG = {
  tempo: 118,
  length: 34,
  notes: [
    // We are the riders of the morning
    [0, 0.9, A4], [1, 0.45, C5], [0.5, 0.45, B4], [0.5, 0.9, E5], [1, 0.9, D5], [1, 0.45, C5], [0.5, 0.45, D5], [0.5, 1.4, [E5, C5]], [1.5, 1.3, [E5, C5]],
    // Living in a world of wire
    [2, 0.45, D5], [0.5, 0.45, D5], [0.5, 0.45, C5], [0.5, 0.45, B4], [0.5, 1.4, [D5, B4]], [1.5, 0.45, B4], [0.5, 1.4, [D5, G4]], [1.5, 1.8, [B4, G4]],
    // No one gave the wheels a warning
    [2.5, 0.9, C5], [1, 0.9, C5], [1, 0.9, D5], [1, 0.45, E5], [0.5, 1.4, [F5, A4]], [1.5, 0.45, E5], [0.5, 1.4, [D5, A4]], [1.5, 1.2, [C5, F4]],
    // Roll me over higher, higher
    [1.5, 0.9, E5], [1, 0.45, E5], [0.5, 0.9, D5], [1, 0.45, E5], [0.5, 0.95, [G5, D5]], [1, 0.95, [E5, B4]], [1, 0.95, [G5, D5]], [1, 4, [A4 + 12, E5, C5]],
  ],
  // Bass pedals: [beat, beats held, pitch]
  bass: [[0, 4, 33], [4, 4, 29], [8, 4, 31], [12, 4, 28], [16, 4, 29], [20, 4, 26], [24, 4, 31], [28, 5.5, 33]],
};
