// Follows the fairy, moving in for the breath and back for the flight, while
// leaving the angle and zoom to whoever is watching.

import { PerspectiveCamera, Vector3 } from 'three';

/** For each part of the story: distance, and how far towards the seeds to look. */
const SHOTS = { fly: [3.7, 0.12], reach: [2.75, 0.45], tug: [2.7, 0.45], lift: [2.55, 0.45], admire: [2.3, 0.5], inhale: [2.15, 0.5], blow: [3.3, 0.7], watch: [4.5, 0.5] };
const { min, max, sin, cos, exp } = Math;
const v = new Vector3();

export class Follower {
  constructor() {
    this.camera = new PerspectiveCamera(30, 1, 0.08, 100);
    this.target = new Vector3(-0.8, 1.3, 0.3);
    this.distance = 4.6;
    this.yaw = this.pitch = 0;
    this.zoom = 1;
    this.focus = 4;
    this.idle = 99;
  }

  turn(dx, dy) {
    this.yaw -= dx;
    this.pitch = min(1.15, max(-0.22, this.pitch + dy));
  }

  scale(by) {
    this.zoom = min(1.9, max(0.24, this.zoom * by));
  }

  update(step, story, flight, time, { still, panel }) {
    const { camera } = this;
    const [distance, across] = SHOTS[story.part];
    const { clock, place } = story;
    v.copy(place);
    v.y += 0.11;
    const wanted = v.clone();
    if (story.part === 'fly') wanted.lerp(clock.head, 0.18);
    else if (story.part === 'watch') {
      // Between the fairy and the seeds, for as long as both fit
      wanted.addScaledVector(story.toward, across).setY(wanted.y + 0.16);
      if (flight.cloud.color.lengthSq() > 0) wanted.lerp(flight.cloud.place, 0.42 * min(1, story.t / 2) * min(1, this.zoom));
    }
    else if (story.part === 'blow') wanted.addScaledVector(story.toward, across * min(1, story.t / 1.8));
    else wanted.lerp(clock.head, across);
    // Up close, look at the face rather than the whole scene.
    if (this.zoom < 0.75) wanted.lerp(v.copy(story.mouth), min(1, (0.75 - this.zoom) / 0.3));
    const quick = story.part === 'fly' ? 1.7 : 1.5;
    this.target.lerp(wanted, 1 - exp(-step * quick));
    this.distance += (distance - this.distance) * (1 - exp(-step * 0.95));
    const drift = still ? 0 : 1;
    const yaw = this.yaw + drift * 0.09 * sin(time * 0.13);
    const pitch = max(-0.24, 0.045 + this.pitch + drift * 0.02 * sin(time * 0.17));
    // Tall screens stand further back so the same width fits.
    const wide = max(1, 1.12 / camera.aspect);
    const d = this.distance * this.zoom * wide;
    camera.position.set(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)).multiplyScalar(d).add(this.target);
    camera.position.y = max(0.55, camera.position.y);
    camera.lookAt(this.target);
    // Keep the subject clear of the panel.
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] += panel[0] * 2;
    camera.projectionMatrix.elements[9] -= panel[1] * 2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    this.focus = camera.position.distanceTo(this.zoom < 0.6 ? story.mouth : place);
  }
}
