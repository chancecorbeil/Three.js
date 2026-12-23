// Watches over the scene, leaning in when something happens, while leaving the angle and zoom to whoever is looking.

import { PerspectiveCamera, Vector3 } from 'three';
import { heightAt } from './land.js';

const { min, max, sin, cos, exp } = Math;
const wanted = new Vector3();

export class Watcher {
  constructor() {
    this.camera = new PerspectiveCamera(32, 1, 0.1, 90);
    this.target = new Vector3(0, 0.42, 0);
    this.span = 1;
    this.yaw = this.pitch = 0;
    this.zoom = 1;
    this.focus = 5;
  }

  turn(dx, dy) {
    this.yaw -= dx;
    this.pitch = min(1.1, max(-0.16, this.pitch + dy));
  }

  scale(by) { this.zoom = min(1.28, max(0.3, this.zoom * by)); }

  update(step, story, time, { still, panel }) {
    const { camera, target } = this;
    const ease = 1 - exp(-step * 1.3);
    // Up close, look at a face rather than the whole scene.
    wanted.copy(story.interest).lerp(story.face, min(1, max(0, (0.8 - this.zoom) / 0.4)));
    target.lerp(wanted, ease);
    this.span += (story.span - this.span) * ease;
    const drift = still ? 0 : 1;
    const yaw = this.yaw + 0.06 + drift * 0.16 * sin(time * 0.07);
    const pitch = 0.155 + this.pitch + drift * 0.025 * sin(time * 0.11);
    // On tall screens, stand further back and take in a wider view, so that nearly the same width fits.
    const narrow = max(1, 1.15 / camera.aspect);
    const back = min(1.28, narrow);
    camera.fov = (360 / Math.PI) * Math.atan(0.287 * max(1, (narrow / back) * 0.85));
    const far = min(7.8, 6.1 * this.span * this.zoom * back); // any further and it would be among the trees
    camera.position.set(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)).multiplyScalar(far).add(target);
    camera.position.y = max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.42);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    // Keep the middle clear of the panel.
    camera.projectionMatrix.elements[8] += panel[0] * 2;
    camera.projectionMatrix.elements[9] -= panel[1] * 2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    this.focus = camera.position.distanceTo(target);
  }
}
