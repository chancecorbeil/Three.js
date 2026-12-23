// Which patterns and colours are on the walls. A change starts far ahead, the
// viewer falls into it, and it stays in place behind until it is out of sight.

import { PALETTES } from './palettes.js';
import { PATTERNS } from './patterns.js';
import { CHANGES } from './wormhole.js';

const GONE = -86;
const AHEAD = 62; // where a change starts by itself
const SOON = 26; // where it starts when asked for
const APART = 88; // between changes

export class Journey {
  constructor() {
    this.pattern = this.colors = -1; // chosen by hand, or -1 to keep changing
    this.first = { pattern: 0, colors: 0 }; // what is behind the oldest change
    this.changes = []; // the nearest to being left behind comes first: { front, pattern, colors, rush }
    this.fallen = 0;
    this.next = 24;
  }

  /** What is on the walls beside the viewer. */
  get here() {
    return this.changes.findLast(({ front }) => front < 4) ?? this.first;
  }

  get #last() {
    return this.changes.at(-1) ?? this.first;
  }

  #add(front, pattern, colors, rush) {
    if (this.changes.length === CHANGES) this.first = this.changes.shift();
    this.changes.push({ front, pattern, colors, rush });
    this.next = this.fallen + APART;
  }

  /** Called when a choice is made: bring it in soon. */
  choose() {
    const from = this.here;
    this.changes = this.changes.filter(({ front }) => front < SOON - 2);
    const pattern = this.pattern < 0 ? this.#last.pattern : this.pattern;
    const colors = this.colors < 0 ? this.#last.colors : this.colors;
    const last = this.#last;
    if (last.pattern === pattern && last.colors === colors) return;
    // A change that is on its way but still well ahead can take on the new choice.
    if (last !== from && last.rush && last.front > 12) Object.assign(last, { pattern, colors });
    else this.#add(SOON, pattern, colors, true);
  }

  update(step, fallen) {
    this.fallen += fallen;
    this.changes.forEach((change, i) => {
      const before = i ? this.changes[i - 1].front + 3 : -99;
      change.front -= fallen;
      if (change.rush && change.front > -5) change.front = Math.max(change.front - 14 * step, before);
    });
    while (this.changes.length && this.changes[0].front < GONE) this.first = this.changes.shift();
    if (this.fallen < this.next || (this.pattern >= 0 && this.colors >= 0)) return;
    const { pattern, colors } = this.#last;
    this.#add(AHEAD, this.pattern < 0 ? (pattern + 1) % PATTERNS.length : this.pattern, this.colors < 0 ? (colors + 1) % PALETTES.length : this.colors, false);
  }

  /** Fills in the numbers the walls are painted from. */
  write(fronts, show) {
    [this.first, ...this.changes].forEach(({ pattern, colors }, i) => show.set([pattern, colors], i * 2));
    for (let i = 0; i < CHANGES; i++) fronts[i] = this.changes[i]?.front ?? 999;
  }
}
