// Which pattern and colours are on the walls. A change starts far ahead, and
// the viewer falls into it.

import { PALETTES } from './palettes.js';
import { PATTERNS } from './patterns.js';

const GONE = -9; // far enough behind the viewer to be out of sight
const STAY = 26; // how far to fall between changes

export class Journey {
  constructor() {
    this.pattern = this.colors = -1; // chosen by hand, or -1 to keep changing
    this.now = { pattern: 0, colors: 0 };
    this.next = { ...this.now };
    this.front = GONE - 1;
    this.stayed = 6;
    this.rush = false;
  }

  /** Called when a choice is made: bring it in soon. */
  hurry() {
    this.rush = true;
  }

  #begin(from, pattern, colors) {
    this.next = { pattern, colors };
    this.front = from;
    this.stayed = 0;
  }

  update(step, fallen) {
    if (this.front > GONE) {
      // While a change is still well ahead, a new choice can join it.
      if (this.rush && this.front > 12) {
        this.next = { pattern: this.pattern < 0 ? this.next.pattern : this.pattern, colors: this.colors < 0 ? this.next.colors : this.colors };
      }
      this.front -= fallen + (this.rush ? 16 * step : 0);
      if (this.front <= GONE) this.now = this.next;
      return;
    }
    this.stayed += fallen;
    const wanted = { pattern: this.pattern < 0 ? this.now.pattern : this.pattern, colors: this.colors < 0 ? this.now.colors : this.colors };
    if (wanted.pattern !== this.now.pattern || wanted.colors !== this.now.colors) {
      this.rush = true;
      this.#begin(26, wanted.pattern, wanted.colors);
      return;
    }
    this.rush = false;
    if (this.stayed < STAY || (this.pattern >= 0 && this.colors >= 0)) return;
    this.#begin(60, this.pattern < 0 ? (this.now.pattern + 1) % PATTERNS.length : this.pattern, this.colors < 0 ? (this.now.colors + 1) % PALETTES.length : this.colors);
  }
}
