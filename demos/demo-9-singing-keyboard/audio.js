// Everything between the singer and the speakers: a second and third take
// slightly out of time, an echo, the sound of the hall, and the bass pedals.

import workletUrl from './singer.worklet.js?worker&url';

/** The echo of a big hall, made from fading noise. */
function hall(context, seconds) {
  const { sampleRate } = context;
  const buffer = context.createBuffer(2, sampleRate * seconds, sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let soft = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      const early = Math.min(1, i / (sampleRate * 0.03));
      soft += (Math.random() * 2 - 1 - soft) * (0.75 - 0.6 * t); // high notes die away first
      data[i] = soft * early * Math.exp(-6 * t);
    }
  }
  return buffer;
}

export class Sound {
  constructor() {
    this.level = 0;
    this.mouth = null;
    this.settings = {};
    this.wave = new Float32Array(1024);
    this.nextId = 1;
    this.pedals = new Map();
  }

  async load(context = new AudioContext({ latencyHint: 'interactive' })) {
    this.context = context;
    await context.audioWorklet.addModule(workletUrl);
    const node = (type, settings = {}) => {
      const made = context[`create${type}`]();
      for (const [key, value] of Object.entries(settings)) made[key] instanceof AudioParam ? (made[key].value = value) : (made[key] = value);
      return made;
    };

    this.singer = new AudioWorkletNode(context, 'singer', { numberOfInputs: 0, outputChannelCount: [1] });
    this.singer.port.onmessage = ({ data }) => {
      this.level = data.level;
      if (data.mouth) this.mouth = data.mouth;
      this.singing = Boolean(data.mouth);
    };
    this.singer.port.postMessage({ type: 'settings', settings: this.settings });
    this.analyser = node('Analyser', { fftSize: 1024 });
    this.master = node('Gain', { gain: this.volume ?? 0.8 });
    const press = node('DynamicsCompressor', { threshold: -20, ratio: 5, attack: 0.004, release: 0.14, knee: 8 });
    const limit = node('DynamicsCompressor', { threshold: -4, ratio: 20, attack: 0.001, release: 0.08, knee: 0 });
    const voice = node('Gain', { gain: 2.2 });
    this.singer.connect(voice).connect(this.analyser);
    voice.connect(press);

    for (const [delay, speed, pan] of [[0.017, 0.31, -0.7], [0.026, 0.23, 0.7]]) {
      const take = node('Delay', { delayTime: delay });
      const drift = node('Oscillator', { frequency: speed });
      const by = node('Gain', { gain: 0.0022 });
      drift.connect(by).connect(take.delayTime);
      drift.start();
      voice.connect(take).connect(node('Gain', { gain: 0.42 })).connect(node('StereoPanner', { pan })).connect(press);
    }

    const send = node('Gain', { gain: 1 });
    const echo = node('Delay', { delayTime: 0.31 });
    const again = node('Gain', { gain: 0.32 });
    const dull = node('BiquadFilter', { type: 'lowpass', frequency: 2600 });
    const room = node('Convolver', { buffer: hall(context, 2.6) });
    this.echo = node('Gain', { gain: this.wet ?? 0.4 });
    press.connect(send);
    send.connect(echo).connect(dull).connect(again).connect(echo);
    dull.connect(node('Gain', { gain: 0.5 })).connect(this.echo);
    send.connect(node('BiquadFilter', { type: 'highpass', frequency: 260 })).connect(room).connect(node('Gain', { gain: 0.9 })).connect(this.echo);
    press.connect(limit);
    this.echo.connect(limit);
    limit.connect(this.master).connect(context.destination);
    this.low = node('Gain', { gain: 0.5 });
    this.low.connect(limit);
    this.node = node;
    return this;
  }

  get time() {
    return this.context?.currentTime ?? 0;
  }

  /** Browsers only allow sound after a click or a key press. */
  wake() {
    if (this.context && this.context.state !== 'running') this.context.resume();
  }

  set(settings) {
    Object.assign(this.settings, settings);
    this.singer?.port.postMessage({ type: 'settings', settings: this.settings });
  }

  setVolume(value) {
    this.volume = value;
    this.master?.gain.setTargetAtTime(value, this.time, 0.02);
  }

  setEcho(value) {
    this.wet = value;
    this.echo?.gain.setTargetAtTime(value, this.time, 0.05);
  }

  start({ pitch, syllable, together = false, at }) {
    const id = this.nextId++;
    this.singer?.port.postMessage({ type: 'start', id, pitch, syllable, together, at });
    return id;
  }

  stop(id, at) {
    this.singer?.port.postMessage({ type: 'stop', id, at });
  }

  silence() {
    this.singer?.port.postMessage({ type: 'silence' });
    for (const id of [...this.pedals.keys()]) this.pedalUp(id);
  }

  /** A deep synthesizer note, of the kind bass players play with their feet. */
  pedalDown(id, pitch, at = this.time) {
    if (!this.context) return;
    const { node } = this;
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    const filter = node('BiquadFilter', { type: 'lowpass', Q: 5 });
    filter.frequency.setValueAtTime(110, at);
    filter.frequency.linearRampToValueAtTime(900, at + 0.05);
    filter.frequency.setTargetAtTime(260, at + 0.05, 0.5);
    const gain = node('Gain', { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.42, at + 0.012);
    const waves = [[1, 'sawtooth', -5], [1, 'sawtooth', 6], [0.5, 'square', 0]].map(([times, type, detune]) => {
      const wave = node('Oscillator', { type, frequency: hz * times, detune });
      wave.connect(filter);
      wave.start(at);
      return wave;
    });
    filter.connect(gain).connect(this.low);
    this.pedals.set(id, { gain, waves });
  }

  pedalUp(id, at = this.time) {
    const pedal = this.pedals.get(id);
    if (!pedal) return;
    this.pedals.delete(id);
    pedal.gain.gain.cancelScheduledValues(at);
    pedal.gain.gain.setTargetAtTime(0, at, 0.06);
    for (const wave of pedal.waves) wave.stop(at + 0.5);
  }

  /** The last moment of sound, for the eyes to draw. */
  readWave() {
    this.analyser?.getFloatTimeDomainData(this.wave);
    return this.wave;
  }
}
