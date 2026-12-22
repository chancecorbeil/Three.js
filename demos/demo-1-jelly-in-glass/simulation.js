// The glass and the jelly in it, including the change from one set to the
// next. Runs in the physics thread.

import { createBlobs } from './blobs.js';
import { Container } from './container.js';
import { SHRINK_TIME, SoftBodies } from './physics.js';

export class Simulation {
  /**
   * @param settings { shape, count, fill, softness }
   * @param rotation the glass's starting orientation, a local-to-world matrix row by row
   */
  constructor(settings, rotation) {
    this.rotation = Float64Array.from(rotation);
    this.container = new Container(settings.shape);
    this.changing = null;
    this.#createSet(settings);
  }

  #createSet(settings) {
    const { shape, count, fill } = settings;
    this.count = count;
    this.bodies = new SoftBodies(createBlobs(shape, count), this.container, this.rotation, fill);
  }

  step(dt, settings, spin) {
    this.#advanceChange(dt, settings);
    this.bodies.fill = settings.fill;
    this.bodies.softness = settings.softness;
    this.bodies.spin = spin;
    this.bodies.step(dt);
  }

  /**
   * A new set never cuts in: the old blobs shrink away while the glass
   * changes shape, then the new ones swell into place.
   */
  #advanceChange(dt, settings) {
    const { container } = this;
    if (this.changing === null) {
      if (settings.count === this.count && settings.shape === container.to) return;
      this.changing = 0;
      this.bodies.shrink();
    }
    if (container.blend >= 1 && container.to !== settings.shape) {
      container.from = container.to;
      container.to = settings.shape;
      container.blend = 0;
      this.changing = 0;
    }
    this.changing = Math.min(1, this.changing + dt / SHRINK_TIME);
    if (container.blend < 1) container.blend = this.changing ** 2 * (3 - 2 * this.changing);
    if (this.changing === 1 && container.to === settings.shape) {
      this.changing = null;
      this.#createSet(settings);
    }
  }
}
