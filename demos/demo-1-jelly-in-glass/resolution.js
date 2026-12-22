// Lowers the drawing resolution when frames are slow. It tries each level in
// turn and keeps the sharpest one that is about as fast as the best, so it
// goes back to full if the pixels were not the problem, such as in a browser
// that limits itself to 30 frames a second.

const LEVELS = [1, 0.7, 0.5];
const LOWEST = 0.7; // pixels per CSS pixel
const SLOW = 1 / 48; // seconds a frame may take
const SAMPLE = 40; // frames
const SKIP = 15; // frames to ignore after a change

export class AdaptiveResolution {
  constructor() {
    this.reset();
  }

  /** The share of the screen's full resolution to draw at. */
  get scale() {
    return this.levels[this.level];
  }

  reset() {
    this.levels = LEVELS.filter((level) => level === 1 || level * Math.min(devicePixelRatio, 2) >= LOWEST);
    this.level = 0;
    this.typical = []; // frame time measured at each level
    this.settled = false;
    this.#restart();
  }

  #restart() {
    this.times = [];
    this.skip = SKIP;
  }

  /** Call once per frame with its length in seconds. Returns true when `scale` has changed. */
  frame(elapsed) {
    if (this.settled || elapsed > 0.4 || this.skip-- > 0) return false;
    this.times.push(elapsed);
    if (this.times.length < SAMPLE) return false;

    const typical = this.times.sort((a, b) => a - b)[SAMPLE / 2];
    this.typical[this.level] = typical;
    this.#restart();
    if (typical < SLOW) return false;
    if (this.level < this.levels.length - 1) {
      this.level++;
      return true;
    }
    this.settled = true;
    const best = Math.min(...this.typical);
    const chosen = this.typical.findIndex((time) => time < best * 1.12);
    const changed = chosen !== this.level;
    this.level = chosen;
    return changed;
  }
}
