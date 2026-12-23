// Turns key presses into sung notes: which syllable comes next, which notes
// belong to one chord, the pedal, the bass, and the demo song.

import { SONG, SOUNDS } from './songs.js';

const CHORD = 0.06; // seconds within which notes share a syllable
const LEAD = 0.16; // how far ahead the song is handed to the sound

export class Player {
  /** `on` has press(pitch), lift(pitch) and words(line, lit), called when they should be seen. */
  constructor(sound, on) {
    this.sound = sound;
    this.on = on;
    this.held = new Map(); // what is holding a note, such as 'KeyA', to the note
    this.kept = new Set(); // notes let go while the pedal is down
    this.pedal = false;
    this.bass = false;
    this.last = -9;
    this.queue = [];
    this.setWords('verse');
  }

  setWords(name) {
    this.name = name;
    this.lines = SOUNDS[name][0] instanceof Array ? SOUNDS[name] : [SOUNDS[name]];
    this.restart();
  }

  restart() {
    this.place = [0, -1];
    this.on.words(this.lines[0], -1);
  }

  #advance() {
    let [line, word] = this.place;
    if (++word >= this.lines[line].length) {
      word = 0;
      line = (line + 1) % this.lines.length;
    }
    this.place = [line, word];
    this.on.words(this.lines[line], word);
    return this.lines[line][word];
  }

  down(source, pitch) {
    if (this.held.has(source)) return;
    if (this.song) this.stopSong();
    this.sound.wake();
    const now = performance.now() / 1000;
    const together = now - this.last < CHORD;
    const entry = together ? this.lines[this.place[0]][this.place[1]] : this.#advance();
    if (!together) this.last = now;
    // Playing a note the pedal is still holding starts it again.
    for (const note of this.kept) if (note.pitch === pitch) this.#end(note);
    this.held.set(source, { pitch, id: this.sound.start({ pitch, syllable: entry.sounds, together }) });
    this.on.press(pitch);
    this.#follow();
  }

  up(source) {
    const note = this.held.get(source);
    if (!note) return;
    this.held.delete(source);
    if (this.pedal) this.kept.add(note);
    else this.#end(note);
  }

  #end(note) {
    this.kept.delete(note);
    this.sound.stop(note.id);
    this.on.lift(note.pitch);
    this.#follow();
  }

  setPedal(down) {
    this.pedal = down;
    if (!down) for (const note of [...this.kept]) this.#end(note);
  }

  setBass(on) {
    this.bass = on;
    this.#follow();
  }

  /** Keeps the bass on the lowest note being held. */
  #follow() {
    const pitches = [...this.held.values(), ...this.kept].map((note) => note.pitch);
    const root = this.bass && pitches.length ? 28 + ((Math.min(...pitches) - 28) % 12) : null;
    if (root === this.root) return;
    this.sound.pedalUp('bass');
    if (root !== null) this.sound.pedalDown('bass', root);
    this.root = root;
  }

  allUp() {
    for (const source of [...this.held.keys()]) this.up(source);
    this.setPedal(false);
  }

  playSong() {
    this.allUp();
    this.sound.wake();
    if (this.name !== 'verse') this.setWords('verse');
    this.restart();
    this.song = { events: arrange(this.lines), start: null, next: 0 };
    this.on.song?.(true);
  }

  stopSong() {
    if (!this.song) return;
    this.song = null;
    this.sound.silence();
    for (const { act, pitch } of this.queue) if (act === 'lift') this.on.lift(pitch);
    for (const pitch of this.sounding ?? []) this.on.lift(pitch);
    this.sounding = [];
    this.queue = [];
    this.on.song?.(false);
  }

  update() {
    const { song, sound } = this;
    if (!song) return;
    const now = sound.time;
    if (song.start === null) {
      if (sound.context?.state !== 'running') return;
      song.start = now + 0.25;
      this.sounding = [];
    }
    while (song.next < song.events.length && song.start + song.events[song.next].time < now + LEAD) {
      const event = song.events[song.next++];
      const at = song.start + event.time;
      if (event.act === 'press') event.note.id = sound.start({ pitch: event.pitch, syllable: event.syllable, together: event.together, at });
      if (event.act === 'lift') sound.stop(event.note.id, at);
      if (event.act === 'bass') {
        sound.pedalDown(at, event.pitch, at);
        sound.pedalUp(at, at + event.long);
      }
      this.queue.push({ ...event, at });
    }
    while (this.queue.length && this.queue[0].at <= now) {
      const event = this.queue.shift();
      if (event.act === 'words') {
        this.place = [event.line, event.word];
        this.on.words(this.lines[event.line], event.word);
      }
      if (event.act === 'press') this.sounding.push(event.pitch);
      if (event.act === 'lift') this.sounding.splice(this.sounding.indexOf(event.pitch), 1);
      if (event.act === 'press' || event.act === 'lift') this.on[event.act](event.pitch);
    }
    if (song.next === song.events.length && !this.queue.length && now > song.start + song.events.at(-1).time + 0.6) {
      this.song = null;
      this.restart();
      this.on.song?.(false);
    }
  }
}

/** The song as a list of things to do, in seconds. */
export function arrange(lines) {
  const beat = 60 / SONG.tempo;
  const words = lines.flatMap((line, l) => line.map((entry, w) => ({ entry, l, w })));
  const events = [];
  let time = 0;
  SONG.notes.forEach(([wait, long, pitches], i) => {
    time += wait * beat;
    const { entry, l, w } = words[i];
    // Leave room for the consonants before the next word.
    const gap = (SONG.notes[i + 1]?.[0] ?? 99) * beat;
    const parts = entry.sounds.split(' ').length;
    const hold = Math.min(long * beat, Math.max(0.12, gap - (parts > 2 ? 0.16 : 0.09)));
    events.push({ act: 'words', time, line: l, word: w });
    [pitches].flat().forEach((pitch, k) => {
      const note = {};
      events.push({ act: 'press', time, pitch, syllable: entry.sounds, together: k > 0, note });
      events.push({ act: 'lift', time: time + hold, pitch, note });
    });
  });
  for (const [at, long, pitch] of SONG.bass) events.push({ act: 'bass', time: at * beat, long: long * beat * 0.94, pitch });
  return events.sort((a, b) => a.time - b.time);
}
