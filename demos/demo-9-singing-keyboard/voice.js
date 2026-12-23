// A singer made of numbers. No recordings: a buzz like the one vocal folds
// make goes through a chain of resonances shaped like a throat and mouth.
// It runs in an audio worklet (singer.worklet.js), a few voices at a time.

import { PHONEMES, parseSyllable } from './phonemes.js';

const BLOCK = 32; // samples between changes of shape
const FIXED = [3650, 4350, 5400]; // the resonances above the three that make vowels
const WIDTHS = [75, 95, 130, 190, 240, 420]; // how sharp each resonance is, in Hz
const SHAPE = ['f1', 'f2', 'f3', 'voice', 'breath', 'hiss', 'at', 'width', 'nose', 'jaw', 'wide', 'tongue', 'bite', 'open'];

const ease = (x) => x * x * (3 - 2 * x);
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

/** A two-pole resonance that leaves the lowest frequencies alone. */
class Resonance {
  constructor() {
    this.y1 = this.y2 = 0;
    this.set(500, 100, 96000);
  }
  set(frequency, width, rate) {
    const r = Math.exp((-Math.PI * width) / rate);
    this.c = -r * r;
    this.b = 2 * r * Math.cos((2 * Math.PI * frequency) / rate);
    this.a = 1 - this.b - this.c;
  }
  run(x) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** The opposite: a two-zero dip. */
class Dip extends Resonance {
  run(x) {
    const y = (x - this.b * this.y1 - this.c * this.y2) / this.a;
    this.y2 = this.y1;
    this.y1 = x;
    return y;
  }
}

/** How much a resonance lifts one frequency, squared. */
const lift = (f, center, width) => {
  const c2 = center * center;
  const d = c2 - f * f;
  return (c2 * c2) / (d * d + width * width * f * f);
};

const flat = (sound, like) => ({
  f1: (sound.f ?? like.f)[0], f2: (sound.f ?? like.f)[1], f3: (sound.f ?? like.f)[2],
  voice: sound.voice, breath: sound.breath ?? 0, hiss: sound.hiss ?? 0, at: sound.at ?? 4000, width: sound.width ?? 2000,
  nose: sound.nose ?? 0, jaw: sound.jaw, wide: sound.wide, tongue: sound.tongue ?? 0, bite: sound.bite ?? 0, open: sound.vowel ? 1 : 0,
});

export class Voice {
  constructor(rate) {
    this.rate = rate * 2; // twice the output rate keeps the buzz clean
    this.output = rate;
    this.tract = WIDTHS.map(() => new Resonance());
    this.nosePole = new Resonance();
    this.noseZero = new Dip();
    this.noseZero.y1 = this.noseZero.y2 = 0;
    this.edge = [new Resonance(), new Resonance()];
    this.teeth = [new Resonance(), new Resonance()];
    this.random = 1;
    this.id = null;
    this.level = 0;
    this.now = Object.fromEntries(SHAPE.map((name) => [name, 0]));
    this.active = false;
  }

  noise() {
    this.random = (Math.imul(this.random, 1664525) + 1013904223) | 0;
    return this.random / 2147483648;
  }

  /** Starts a syllable. `from` is the pitch to slide up from, if the last note has only just ended. */
  start({ id, pitch, syllable, strength = 0.8, from = null, scoop = 1.6 }) {
    const { start, vowel, end } = parseSyllable(syllable);
    Object.assign(this, { id, active: true, held: true, vowel: PHONEMES[vowel], end, strength, age: 0, sung: 0 });
    this.random = (id * 7919 + 17) | 1;
    this.target = pitch;
    this.slideFrom = from ?? pitch - scoop;
    this.slideTime = from === null ? 0.085 : 0.075;
    this.phase = 0;
    this.period = 0;
    this.kick = this.wobble = this.drift = 0;
    this.gain = 1;
    this.level = 0;
    this.tilt = this.dc = this.dcIn = 0;
    for (const filter of [...this.tract, this.nosePole, this.noseZero, ...this.edge, ...this.teeth]) filter.y1 = filter.y2 = 0;

    this.queue = start.flatMap((name) => this.#steps(name, this.vowel, false));
    this.queue.push({ to: flat(this.vowel), glide: PHONEMES[start.at(-1)]?.glide ?? 0.03, time: Infinity, vowel: true });
    // Begin already in the first position, silent.
    Object.assign(this.now, this.queue[0].to, { voice: 0, breath: 0, hiss: 0 });
    this.#next();
  }

  #steps(name, vowel, ending) {
    const sound = PHONEMES[name];
    const to = flat(sound, vowel);
    if (!sound.pop) return [{ to, glide: ending ? sound.glide : 0.022, time: sound.time * (ending ? 1.25 : 1) }];
    const quiet = { ...to, voice: 0, hiss: 0 };
    const pop = { ...quiet, hiss: sound.pop.hiss, at: sound.pop.at, width: sound.pop.width };
    const steps = [{ to, glide: ending ? sound.glide : 0.012, time: sound.time }, { to: pop, glide: 0.002, time: 0.012 }];
    if (sound.pop.breath) steps.push({ to: { ...flat(vowel), voice: 0, breath: 1 }, glide: 0.02, time: sound.pop.breath });
    return steps;
  }

  #next() {
    this.step = this.queue.shift();
    this.before = { ...this.now };
    this.stepAge = 0;
    if (!this.step) this.active = false;
  }

  /** Lets the note go: the end of the vowel, any last consonants, then silence. */
  release(quick = false) {
    if (!this.active || (!this.held && !quick)) return;
    this.held = false;
    const silence = (to) => ({ to: { ...to, voice: 0, breath: 0, hiss: 0 }, glide: quick ? 0.035 : 0.09, time: quick ? 0.04 : 0.1 });
    if (quick) {
      this.queue = [silence(this.now)];
      return this.#next();
    }
    const steps = [];
    if (this.vowel.to) steps.push({ to: flat(PHONEMES[this.vowel.to]), glide: 0.1, time: this.end.length ? 0.08 : 0.1 });
    for (const name of this.end) steps.push(...this.#steps(name, this.vowel, true));
    steps.push(silence(steps.at(-1)?.to ?? flat(this.vowel)));
    if (this.step.vowel) {
      // Even a quick tap gets enough vowel to hear.
      this.queue = steps;
      this.step.time = Math.max(this.stepAge, this.step.glide + 0.05);
    } else {
      this.queue.at(-1).time = this.queue.at(-1).glide + 0.05;
      this.queue.push(...steps);
    }
  }

  #shape({ shriek, vibrato, bend }) {
    const dt = BLOCK / this.output;
    this.age += dt;
    this.stepAge += dt;
    while (this.active && this.stepAge >= this.step.time) this.#next();
    if (!this.active) return;
    const { to, glide } = this.step;
    const x = ease(clamp(this.stepAge / glide, 0, 1));
    for (const name of SHAPE) this.now[name] = this.before[name] + (to[name] - this.before[name]) * x;
    if (this.step.vowel) this.sung += dt;
    const { now } = this;

    // Pitch: slide up into the note, then let the vibrato grow.
    const slide = ease(clamp(this.age / this.slideTime, 0, 1));
    this.drift += (this.noise() * 0.5 - this.drift) * 0.004;
    const depth = vibrato * 0.42 * ease(clamp((this.sung - 0.22) / 0.55, 0, 1));
    this.wobble += dt * (5.7 + this.drift * 2) * Math.PI * 2;
    const pitch = this.slideFrom + (this.target - this.slideFrom) * slide + depth * Math.sin(this.wobble) + this.drift * 0.5 + bend;
    this.pitch = pitch;
    this.hz = 440 * 2 ** ((pitch - 69) / 12);

    // A small, bright mouth. High notes open the jaw, so the first resonance never drops below the note.
    const vowel = ease(clamp((now.voice - 0.55) / 0.45, 0, 1));
    const size = 1.02 + 0.13 * shriek;
    const swell = 1 + 0.05 * Math.sin(this.wobble) * depth;
    const f1 = Math.max(now.f1 * size, this.hz * 1.04 * now.open);
    const f2 = Math.max(now.f2 * size, f1 + 240);
    const f3 = Math.max(now.f3 * size, f2 + 320);
    const centers = [f1, f2, f3, ...FIXED.map((f) => f * (0.97 + 0.06 * shriek))];
    const widths = WIDTHS.map((w, i) => w * (i > 1 ? 1.25 - 0.5 * shriek : 1) + (i === 0 ? this.hz * 0.07 : 0) + now.nose * 60);
    centers.forEach((f, i) => this.tract[i].set(f, widths[i], this.rate));
    const zero = 270 + now.nose * 230 + 70 * shriek;
    this.nosePole.set(270, 100, this.rate);
    this.noseZero.set(zero, 100, this.rate);
    // The nasal, cutting edge around 3000 Hz that carries over a loud band. It is there whatever the vowel.
    this.edge[0].set(3050, 520, this.rate);
    this.edge[1].set(4300, 1100, this.rate);
    this.edgy = (0.04 + 0.32 * shriek) * vowel;
    this.teeth[0].set(now.at, now.width, this.rate);
    this.teeth[1].set(now.at * 1.25, now.width * 1.4, this.rate);
    this.quotient = 0.66 - 0.2 * shriek;
    this.tiltBy = 1 - Math.exp((-2 * Math.PI * (2200 + 5200 * shriek)) / this.rate);

    // Work out how loud this shape will come out, and even it up, so that no vowel jumps out.
    let power = 0;
    for (let k = 1; k <= 14; k++) {
      const f = k * this.hz;
      if (f > 9000) break;
      let p = 1 / (k * k * (1 + (f / (2200 + 5200 * shriek)) ** 2));
      for (let i = 0; i < 6; i++) p *= lift(f, centers[i], widths[i]);
      p += (this.edgy ** 2 / (k * k)) * lift(f, 3050, 520) * (f / 3050) ** 2;
      // Ears are keenest around 3000 Hz.
      power += p * (1 + 2.2 * Math.exp(-(((f - 3100) / 1500) ** 2)));
    }
    const want = 0.5 / Math.sqrt(power + 1e-6);
    this.goal = clamp(want, 0.02, 6) * (0.4 + 0.6 * vowel) * (swell + depth * 0.12 * Math.sin(this.wobble));
    if (this.age <= dt * 1.5) this.gain = this.goal;
  }

  /** Adds this voice to `out`. */
  render(out, from, to, settings) {
    const { grit } = settings;
    for (let i = from; i < to; i++) {
      if (i % BLOCK === 0 || !this.goal) this.#shape(settings);
      if (!this.active) return;
      const { now } = this;
      this.gain += (this.goal - this.gain) * 0.004;
      let sum = 0;
      for (let half = 0; half < 2; half++) {
        const step = (this.hz * (1 + this.kick)) / this.rate;
        this.phase += step;
        if (this.phase >= 1) {
          // Each buzz differs a little. Grit makes every other one weaker, which is what a rasp is.
          this.phase -= 1;
          this.period ^= 1;
          this.kick = this.noise() * (0.004 + 0.02 * grit);
          this.size = 1 + this.noise() * (0.03 + 0.22 * grit) - (this.period ? 0.42 * grit : 0);
        }
        // Air through the folds: it swells, then they snap shut. The snap is what makes it bright.
        const open = this.quotient;
        const x = this.phase / open;
        let buzz = x < 1 ? 2 * x - 3 * x * x : 0;
        const d = (this.phase - open) / step;
        if (d > -1 && d < 0) buzz += (d + 1) ** 2 / 2;
        else if (d >= 0 && d < 1) buzz -= (1 - d) ** 2 / 2;
        const noise = this.noise();
        this.tilt += (buzz * (this.size ?? 1) * now.voice - this.tilt) * this.tiltBy;
        let y = this.tilt + noise * (now.breath * 0.16 + now.voice * (x < 1 ? 0.03 : 0.008) * (1 + 2 * grit));
        y = this.noseZero.run(this.nosePole.run(y));
        const last = this.edge[0].y1;
        const edge = this.edge[0].run(this.tilt) - last; // less of the low notes
        const cut = edge * (this.rate / (2 * Math.PI * 3050)) + this.edge[1].run(edge) * 6;
        for (const resonance of this.tract) y = resonance.run(y);
        y += cut * this.edgy;
        y *= this.gain;
        const drive = 1 + 2.5 * grit;
        y = Math.tanh(y * drive) / Math.sqrt(drive);
        if (now.hiss > 0.001) {
          const hiss = this.teeth[0].run(noise) - this.teeth[0].y2;
          y += this.teeth[1].run(hiss) * now.hiss * 0.16;
        }
        sum += y;
      }
      const sample = sum * 0.5 * this.strength;
      this.dc = sample - this.dcIn + 0.995 * this.dc;
      this.dcIn = sample;
      this.level += (Math.abs(sample) - this.level) * 0.002;
      out[i] += this.dc;
    }
  }
}
/** A choir of these: gives each new note a voice and remembers the last pitch. */
export class Singer {
  constructor(rate, count = 10) {
    this.rate = rate;
    this.voices = Array.from({ length: count }, () => new Voice(rate));
    this.settings = { shriek: 0.7, grit: 0.25, vibrato: 0.6, bend: 0 };
    this.clock = 0;
    this.lastPitch = null;
    this.lastEnd = -9;
  }

  start(note) {
    const singing = this.voices.filter((voice) => voice.active && voice.held);
    const recent = this.voices.filter((voice) => voice.active && !voice.held);
    const slide = !singing.length && this.clock - this.lastEnd < 0.16 ? this.lastPitch : null;
    // One mouth: a new syllable cuts off the end of the last one.
    if (!note.together) for (const voice of recent) voice.release(true);
    const voice = this.voices.find((v) => !v.active) ?? this.voices.reduce((a, b) => (a.held === b.held ? (a.age > b.age ? a : b) : a.held ? b : a));
    voice.start({ ...note, from: slide });
    this.lastPitch = note.pitch;
  }

  stop(id) {
    for (const voice of this.voices) if (voice.active && voice.held && voice.id === id) {
      voice.release();
      this.lastEnd = this.clock;
    }
  }

  render(out) {
    for (const voice of this.voices) if (voice.active) voice.render(out, 0, out.length, this.settings);
    this.clock += out.length / this.rate;
  }

  /** The voice the drawn mouth should follow: the newest one still sounding. */
  get lead() {
    return this.voices.reduce((best, v) => (v.active && (!best || (v.held && !best.held) || (v.held === best.held && v.age < best.age)) ? v : best), null);
  }
}
