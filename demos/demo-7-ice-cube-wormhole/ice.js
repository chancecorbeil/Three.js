// The ice cubes and the water that comes off them. Everything here is placed by
// how far ahead of the viewer it is, and how far right and up of the middle.

import {
  CustomBlending, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Matrix4, Mesh,
  OneFactor, OneMinusSrcAlphaFactor, Quaternion, RawShaderMaterial, Vector3,
} from 'three';
import { dropFragment, dropVertex, iceFragment, iceVertex } from './ice-glsl.js';
import { FARTHEST, RADIUS } from './path.js';

const MOST = 64;
const DROPS = 420;
const FAR = 46; // how far ahead new ice appears
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const between = (a, b) => a + (b - a) * Math.random();
const BACK = new Vector3(0, 0, -1); // in the hole's own directions: right, up, along

/** Squares facing the viewer, one per thing drawn, with numbers of their own. */
function squares(count, fields) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, size] of Object.entries(fields)) {
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage));
  }
  geometry.instanceCount = 0;
  return geometry;
}

export class Ice {
  constructor(uniforms) {
    this.wanted = 9;
    this.cubes = [];
    this.drops = [];
    const drip = { iDrip0: 4, iDrip1: 4, iDrip2: 4 };
    this.cubeShapes = squares(MOST, { iPlace: 4, iTurn: 4, iShape: 4, iState: 4, ...drip, iPipe: 3, iAxis: 3 });
    this.dropShapes = squares(DROPS, { iPlace: 4, iAxis: 4, iPipe: 3 });
    const material = (vertexShader, fragmentShader, options) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, ...options });
    this.cubeMesh = new Mesh(this.cubeShapes, material(iceVertex, iceFragment, {
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
    }));
    this.dropMesh = new Mesh(this.dropShapes, material(dropVertex, dropFragment, { alphaToCoverage: true }));
    this.cubeMesh.frustumCulled = this.dropMesh.frustumCulled = false;
    this.count = 0; // cubes made so far
    this.onSplash = () => {};
  }

  /** A fresh cube, far ahead unless `near`. */
  #make(near) {
    const i = this.count++;
    const deep = (i * 0.618 + 0.22) % 1;
    const home = 3.5 + 6.2 * deep; // where it settles, ahead of the viewer
    const angle = i * 2.39996 + 0.6;
    const wide = Math.min(1.7, 1.0 + 0.7 * ((i * 0.4142) % 1));
    return {
      z: near ? home + between(0, 2) : FAR + between(0, 8), home, angle, wide,
      x: wide * Math.cos(angle), y: wide * Math.sin(angle), vx: 0, vy: 0, vz: 0,
      turn: new Quaternion().random(), spin: new Vector3().randomDirection().multiplyScalar(between(0.25, 0.75)),
      size: between(0.60, 0.82), sides: [between(0.9, 1.06), between(0.9, 1.06), between(0.86, 1.02)],
      melt: near ? (i * 0.38) % 0.8 : 0, pace: between(0.8, 1.25), seed: Math.random(), drips: [0, 1, 2].map((k) => ({ at: -k * 0.7 - Math.random(), pace: between(0.5, 0.9), lean: new Vector3().randomDirection() })),
      phase: between(0, 6.28), chip: false,
    };
  }

  fill() {
    while (this.cubes.length < this.wanted) this.cubes.push(this.#make(true));
  }

  static size({ size, melt }) {
    return size * (1 - 0.70 * Math.min(1, melt) ** 1.25);
  }

  #shed(cube, place, radius, push) {
    if (this.drops.length >= DROPS) this.drops.shift();
    this.drops.push({
      x: cube.x + place.x, y: cube.y + place.y, z: cube.z + place.z, r: radius, seed: Math.random(), age: 0,
      vx: cube.vx + push.x, vy: cube.vy + push.y, vz: cube.vz + push.z,
    });
  }

  #burst(cube, count, force) {
    const size = Ice.size(cube);
    for (let i = 0; i < count; i++) {
      const way = new Vector3().randomDirection();
      this.#shed(cube, way.clone().multiplyScalar(size * between(0.3, 0.9)), between(0.03, 0.09), way.multiplyScalar(force * between(0.4, 1)).add(new Vector3(0, 0, -0.5)));
    }
  }

  /** Breaks a cube into eight. */
  shatter(cube) {
    const at = this.cubes.indexOf(cube);
    if (at < 0) return;
    const size = Ice.size(cube);
    if (size > 0.2) {
      for (let i = 0; i < 8 && this.cubes.length < MOST - 24; i++) {
        const corner = new Vector3(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).applyQuaternion(cube.turn);
        corner.z *= -1;
        const piece = this.#make(true);
        Object.assign(piece, {
          chip: true, size: size * between(0.40, 0.52), melt: Math.max(0.05, cube.melt * 0.5), pace: between(2, 3.2), turn: cube.turn.clone(),
          spin: new Vector3().randomDirection().multiplyScalar(between(1, 3)), home: cube.home + corner.z * 0.7,
          x: cube.x + corner.x * size * 0.55, y: cube.y + corner.y * size * 0.55, z: cube.z + corner.z * size * 0.55,
          vx: corner.x * between(0.5, 1), vy: corner.y * between(0.5, 1), vz: corner.z * between(0.4, 0.8),
        });
        this.cubes.push(piece);
      }
    }
    this.#burst(cube, 26, 2.4);
    this.cubes.splice(this.cubes.indexOf(cube), 1);
  }

  /** `heat` is how fast ice melts, `fall` how fast the walls go by. */
  update(step, time, heat, fall) {
    const { cubes, drops } = this;
    const whole = cubes.filter((c) => !c.chip);
    for (let n = whole.length; n < this.wanted; n++) cubes.push(this.#make(false));
    // Asked for fewer: the extra ones melt away quickly.
    whole.slice(this.wanted).forEach((c) => (c.pace = 12));

    for (const a of cubes) {
      const arrive = Math.max(0, a.z - a.home);
      a.vz += (Math.max(-9, -arrive * 0.55) + (a.z < a.home ? (a.home - a.z) * 0.5 : 0) + 0.35 * Math.sin(time * 0.31 + a.phase) - a.vz) * Math.min(1, step * 1.6);
      const roam = a.angle + 0.10 * time + 0.5 * Math.sin(time * 0.17 + a.phase);
      const wide = a.wide * (0.85 + 0.2 * Math.sin(time * 0.23 + a.phase * 2));
      a.vx += ((wide * Math.cos(roam) - a.x) * 0.9 - a.vx * 1.5) * step;
      a.vy += ((wide * Math.sin(roam) - a.y) * 0.9 - a.vy * 1.5) * step;
      const mine = Ice.size(a);
      for (const b of cubes) {
        if (a === b) continue;
        const [dx, dy, dz] = [a.x - b.x, a.y - b.y, a.z - b.z];
        const gap = (mine + Ice.size(b)) * 1.55;
        const d = Math.hypot(dx, dy, dz) || 1e-3;
        if (d > gap) continue;
        const push = ((gap - d) / d) * 5 * step;
        a.vx += dx * push;
        a.vy += dy * push;
        a.vz += dz * push;
      }
      a.x += a.vx * step;
      a.y += a.vy * step;
      a.z = Math.max(2.4, a.z + a.vz * step);
      const out = Math.hypot(a.x, a.y);
      const most = RADIUS - 0.5 - mine * 1.55;
      if (out > most) {
        a.x *= most / out;
        a.y *= most / out;
      }
      const angle = a.spin.length() * step;
      a.turn.premultiply(new Quaternion().setFromAxisAngle(a.spin.clone().normalize(), angle)).normalize();
      if (a.z < 20) a.melt += (step * heat * a.pace) / 34;

      // Water gathers at the back, stretches and lets go.
      const water = smooth(0.06, 0.25, a.melt) * smooth(1.05, 0.85, a.melt);
      for (const drip of a.drips) {
        drip.at += step * drip.pace * Math.min(2, 0.35 + heat * 0.65) * (drip.at > 0 ? 1 : water);
        if (drip.at < 1) continue;
        const { place, radius } = this.#drip(a, drip);
        this.#shed(a, place, radius, new Vector3(drip.lean.x * 0.25, drip.lean.y * 0.25, -0.9));
        drip.at = -between(0.1, 1.1);
        drip.lean.randomDirection();
      }
      if (a.melt >= 1) {
        this.#burst(a, a.chip ? 4 : 11, 0.7);
        a.gone = true;
      }
    }
    this.cubes = cubes.filter((c) => !c.gone);

    for (const d of drops) {
      d.age += step;
      // The air carries drops back towards the viewer and out to the walls.
      const out = Math.hypot(d.x, d.y) || 1;
      d.vz += (-0.5 - fall * 0.55 - d.vz) * step * 0.55;
      d.vx += (d.x / out) * 0.32 * step;
      d.vy += (d.y / out) * 0.32 * step;
      d.x += d.vx * step;
      d.y += d.vy * step;
      d.z += d.vz * step;
      if (out > RADIUS - 0.12) {
        d.gone = true;
        this.onSplash(Math.atan2(d.y, d.x), d.z, Math.min(1, d.r * 11));
      }
    }
    this.drops = drops.filter((d) => !d.gone && d.z > -22);
  }

  /** Where a drip is, from the middle of its cube, in the hole's own directions. */
  #drip(cube, { at, lean }) {
    const size = Ice.size(cube);
    const t = Math.max(0, at);
    const far = size * (0.55 + 1.0 * t) + 0.42 * t * t * t;
    const place = BACK.clone().multiplyScalar(far).addScaledVector(lean, size * 0.55 * (1 - 0.3 * t));
    return { place, radius: smooth(0, 0.35, t) * (0.05 + 0.08 * cube.size) * (1 - 0.25 * t) };
  }

  /** Fills in what the shaders need, farthest cube first. */
  place(path, camera) {
    const spot = path.at(0);
    const frame = new Matrix4();
    const turn = new Quaternion();
    const v = new Vector3();
    const locate = ({ x, y, z }) => {
      path.at(Math.min(z, FARTHEST), spot);
      return v.copy(spot.place).addScaledVector(spot.right, x).addScaledVector(spot.up, y);
    };
    const eye = camera.position;
    for (const cube of this.cubes) cube.away = locate(cube).distanceTo(eye);
    this.cubes.sort((a, b) => b.away - a.away);

    const { iPlace, iTurn, iShape, iState, iDrip0, iDrip1, iDrip2, iPipe, iAxis } = this.cubeShapes.attributes;
    this.cubes.forEach((cube, i) => {
      const at = locate(cube);
      cube.world = at.clone();
      const size = Ice.size(cube);
      const melt = Math.min(1, cube.melt);
      // From the hole's own directions to the world's. Its third one points back, to stay right-handed.
      frame.makeBasis(spot.right, spot.up, spot.along.clone().negate());
      turn.setFromRotationMatrix(frame).multiply(cube.turn);
      const undo = cube.turn.clone().invert();
      let reach = size * 1.78;
      [iDrip0, iDrip1, iDrip2].forEach((slot, k) => {
        const { place, radius } = this.#drip(cube, cube.drips[k]);
        place.z *= -1;
        if (radius > 0.002) reach = Math.max(reach, place.length() + radius + 0.05);
        place.applyQuaternion(undo);
        slot.setXYZW(i, place.x, place.y, place.z, radius > 0.002 ? radius : 0);
      });
      const sides = cube.sides.map((s) => size * (s + (1 - s) * melt));
      const round = 0.07 + (Math.min(...sides) - 0.07) * smooth(0.02, 0.92, melt) * 0.97;
      iPlace.setXYZW(i, at.x, at.y, at.z, reach);
      iTurn.setXYZW(i, turn.x, turn.y, turn.z, turn.w);
      iShape.setXYZW(i, ...sides, Math.min(round, Math.min(...sides) * 0.98));
      iState.setXYZW(i, melt, smooth(0.30, 0.0, cube.melt), cube.seed, 1 - Math.exp(-((Math.max(cube.z - 12, 0) / 34) ** 1.4)));
      iPipe.setXYZ(i, spot.place.x, spot.place.y, spot.place.z);
      iAxis.setXYZ(i, spot.along.x, spot.along.y, spot.along.z);
    });
    this.cubeShapes.instanceCount = this.cubes.length;

    const drop = this.dropShapes.attributes;
    this.drops.forEach((d, i) => {
      const at = locate(d);
      const near = smooth(0.25, 0.9, at.distanceTo(eye)); // none right in the viewer's face
      drop.iPlace.setXYZW(i, at.x, at.y, at.z, d.r * near);
      drop.iAxis.setXYZW(i, spot.along.x, spot.along.y, spot.along.z, d.seed);
      drop.iPipe.setXYZ(i, spot.place.x, spot.place.y, spot.place.z);
    });
    this.dropShapes.instanceCount = this.drops.length;
    for (const { attributes } of [this.cubeShapes, this.dropShapes]) {
      for (const [name, attribute] of Object.entries(attributes)) if (name !== 'position') attribute.needsUpdate = true;
    }
  }

  /** The nearest cube a line of sight goes through. */
  hit(ray) {
    return this.cubes.findLast((cube) => cube.world && ray.distanceToPoint(cube.world) < Math.max(0.16, Ice.size(cube) * 1.15));
  }
}
