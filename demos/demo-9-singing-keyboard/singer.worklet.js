// Runs the voices in the browser's audio thread.
import { Singer } from './voice.js';

class SingerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.singer = new Singer(sampleRate);
    this.queue = [];
    this.quarter = 0;
    this.port.onmessage = ({ data }) => {
      if (data.type === 'settings') return void Object.assign(this.singer.settings, data.settings);
      if (data.type === 'silence') {
        this.queue = [];
        for (const voice of this.singer.voices) voice.release(true);
        return;
      }
      const at = data.at ?? 0;
      const place = this.queue.findIndex((other) => (other.at ?? 0) > at);
      this.queue.splice(place < 0 ? this.queue.length : place, 0, data);
    };
  }

  process(inputs, [output]) {
    while (this.queue.length && (this.queue[0].at ?? 0) <= currentTime) {
      const event = this.queue.shift();
      if (event.type === 'start') this.singer.start(event);
      else this.singer.stop(event.id);
    }
    this.singer.render(output[0]);
    if (++this.quarter % 6 === 0) {
      const { lead } = this.singer;
      let level = 0;
      for (const voice of this.singer.voices) if (voice.active) level += voice.level;
      const mouth = lead && { jaw: lead.now.jaw, wide: lead.now.wide, tongue: lead.now.tongue, bite: lead.now.bite, pitch: lead.pitch };
      this.port.postMessage({ level, mouth });
    }
    return true;
  }
}
registerProcessor('singer', SingerProcessor);
