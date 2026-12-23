// The mouth. Its lips are built again every frame from how open and how wide
// the sound being sung needs them.

import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  Object3D, PointLight, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MOUTH } from './synth.js';

const AROUND = 144;
const LIP = 18;
const SKIN = 9;
const mix = (a, b, t) => a + (b - a) * t;

function sheet(rows) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array((AROUND + 1) * rows * 3), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array((AROUND + 1) * rows * 2), 2));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array((AROUND + 1) * rows * 3), 3));
  const index = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < AROUND; i++) {
    const a = j * (AROUND + 1) + i;
    const b = a + AROUND + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  geometry.setIndex(index);
  return geometry;
}

/** Normals that also match across the join at the end of each ring. */
function smooth(geometry, rows) {
  geometry.computeVertexNormals();
  const { normal } = geometry.attributes;
  for (let j = 0; j < rows; j++) {
    const [a, b] = [j * (AROUND + 1), j * (AROUND + 1) + AROUND];
    const n = new Vector3(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
  geometry.attributes.position.needsUpdate = normal.needsUpdate = true;
}

export class Mouth {
  constructor(lacquer) {
    this.group = new Group();
    this.group.position.set(MOUTH.x, MOUTH.y, 0);
    this.shape = { jaw: 0.05, wide: 0.15, tongue: 0, bite: 0 };

    this.lips = new Mesh(sheet(LIP + 1), new MeshPhysicalMaterial({ color: '#9a4a4a', roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.28, side: DoubleSide }));
    this.skin = new Mesh(sheet(SKIN + 1), Object.assign(lacquer.clone(), { side: DoubleSide }));
    this.lips.frustumCulled = this.skin.frustumCulled = false;
    this.group.add(this.lips, this.skin);

    // Inside: a dark red hollow, two rows of teeth and a tongue.
    const flesh = new MeshPhysicalMaterial({ color: '#7d1626', roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const hollow = new Mesh(new SphereGeometry(1, 48, 32, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#3a070d', roughness: 0.8, side: 1 }));
    hollow.position.z = -0.12;
    hollow.scale.set(MOUTH.a + 0.05, MOUTH.b + 0.05, 3.6);
    this.group.add(hollow);
    const enamel = new MeshPhysicalMaterial({ color: '#f6efdd', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 });
    const row = (upper) => {
      const holder = new Group();
      const widths = upper ? [0.56, 0.46, 0.48, 0.44, 0.44, 0.5, 0.5] : [0.38, 0.4, 0.44, 0.44, 0.44, 0.5, 0.5];
      const teeth = new InstancedMesh(new RoundedBoxGeometry(1, 1, 0.3, 4, 0.1), enamel, widths.length * 2);
      const place = new Object3D();
      let count = 0;
      const arch = (along) => {
        const angle = along / 1.75;
        return [Math.sin(angle) * 2.05, -(1 - Math.cos(angle)) * 1.9, angle];
      };
      for (const side of [-1, 1]) {
        let along = 0;
        widths.forEach((width, i) => {
          const [x, z, angle] = arch(along + width / 2);
          along += width * 0.98;
          const tall = (upper ? [0.86, 0.76, 0.88, 0.74, 0.72, 0.66, 0.62] : [0.66, 0.68, 0.74, 0.68, 0.66, 0.6, 0.58])[i];
          place.position.set(side * x, upper ? -tall / 2 : tall / 2, z);
          place.rotation.set(upper ? 0.07 : -0.05, side * angle, 0);
          place.scale.set(width * 1.1, tall, 1);
          place.updateMatrix();
          teeth.setMatrixAt(count++, place.matrix);
        });
      }
      const gum = new CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => {
        const [x, z] = arch((i / 12 - 1) * 3.3);
        return new Vector3(x, upper ? 0.16 : -0.16, z - 0.04);
      }));
      holder.add(teeth, new Mesh(new TubeGeometry(gum, 60, 0.27, 12), flesh));
      this.group.add(holder);
      return holder;
    };
    this.upper = row(true);
    this.lower = row(false);

    const tongue = new CapsuleGeometry(1, 1.5, 20, 40).rotateX(Math.PI / 2);
    const p = tongue.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const groove = Math.exp(-x * x * 26) * 0.17 * Math.max(0, y);
      p.setXYZ(i, x * 1.24, y * 0.42 - groove, z);
    }
    tongue.computeVertexNormals();
    this.tongue = new Mesh(tongue, new MeshPhysicalMaterial({ color: '#d14a5c', roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.25 }));
    this.group.add(this.tongue);

    this.light = new PointLight('#ffb27a', 0, 7, 1.6);
    this.light.position.set(0, 0.1, 0.35);
    this.group.add(this.light);
    this.group.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
    });
    hollow.castShadow = false;
    this.#build(0);
  }

  update(step, target, level, time) {
    const goal = target ?? { jaw: 0.04, wide: 0.35 + 0.1 * Math.sin(time * 0.7), tongue: 0, bite: 0 };
    const speed = 1 - Math.exp(-step * (target ? 34 : 9));
    for (const name of Object.keys(this.shape)) this.shape[name] += (goal[name] - this.shape[name]) * speed;
    this.#build(level, time);
  }

  #build(level, time = 0) {
    const { jaw, wide, tongue, bite } = this.shape;
    const round = Math.max(0, -wide);
    const loud = Math.min(1, level * 9);
    const quiver = loud * 0.018 * Math.sin(time * 75);
    const half = mix(2.25, 1.02, round) + Math.max(0, wide) * 0.42 - jaw * 0.12;
    const open = Math.max(0.015, jaw - 0.03) * (1.12 + 0.3 * loud) + Math.max(0, wide) * 0.42 * Math.min(1, Math.max(0, jaw - 0.1) * 5);
    const top = open * mix(0.6, 0.72, round) + quiver;
    const bottom = open * mix(1.32, 0.9, round) + quiver;
    const power = mix(1.55, 2.05, Math.max(round, jaw * 0.5));
    const pout = 0.2 + round * 0.5;
    const [lip, skin] = [this.lips.geometry.attributes.position.array, this.skin.geometry.attributes.position.array];

    for (let i = 0; i <= AROUND; i++) {
      const t = (i / AROUND) * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      const upper = s > 0;
      const across = Math.sign(c) * Math.abs(c) ** 0.9;
      const inX = across * half;
      const bow = upper ? -0.09 * Math.exp(-((across * 4) ** 2)) * (1 - round) : 0;
      const inY = Math.sign(s) * (1 - Math.abs(across) ** power) ** (1 / power) * (upper ? top : bottom) + bow * (1 - open * 0.6) + bite * (upper ? 0 : 0.2 * (1 - across * across));
      // The upper lip has two peaks, the lower one is fuller.
      const middle = 1 - Math.abs(across) ** 2.4;
      const peaks = upper ? 0.07 * Math.exp(-(((Math.abs(across) - 0.2) * 6) ** 2)) - 0.08 * Math.exp(-((across * 9) ** 2)) : 0;
      const thick = 0.12 + (upper ? 0.27 : 0.4) * middle + peaks * (1 - round * 0.7);
      const outX = inX + across * mix(0.42, 0.62, round);
      const outY = inY + Math.sign(s || 1) * thick * Math.min(1, Math.abs(s) * 2.4);
      const bulge = pout + 0.2 * middle;

      for (let j = 0; j <= LIP; j++) {
        const v = j / LIP; // from inside the mouth, over the front, to the edge
        const turn = mix(-0.75, 1, v);
        const spread = turn < 0 ? turn * turn * 0.22 : 1 - Math.cos((turn * Math.PI) / 2) ** 1.25;
        const deep = turn < 0 ? -Math.abs(turn) * 1.1 : 0;
        const o = (j * (AROUND + 1) + i) * 3;
        const roll = turn < 0 ? 0 : Math.sin(Math.PI * Math.min(1, turn * 0.93 + 0.07)) ** 0.8;
        lip[o] = inX + (outX - inX) * spread;
        lip[o + 1] = inY + (outY - inY) * spread;
        lip[o + 2] = 0.1 + deep + bulge * roll * (turn < 0 ? 0 : 1);
      }
      for (let j = 0; j <= SKIN; j++) {
        const v = j / SKIN;
        const o = (j * (AROUND + 1) + i) * 3;
        const last = (LIP * (AROUND + 1) + i) * 3;
        skin[o] = mix(lip[last], c * (MOUTH.a + 0.4), v * (0.35 + 0.65 * v));
        skin[o + 1] = mix(lip[last + 1], s * (MOUTH.b + 0.4), v * (0.35 + 0.65 * v));
        skin[o + 2] = 0.012 + (lip[last + 2] - 0.02) * (1 - v) ** 3 * (1 + 3 * v);
      }
    }
    const uv = this.skin.geometry.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, skin[k * 3] + MOUTH.x, skin[k * 3 + 1] + MOUTH.y); // carries the cabinet's glitter on
    uv.needsUpdate = true;
    smooth(this.lips.geometry, LIP + 1);
    smooth(this.skin.geometry, SKIN + 1);

    const squeeze = mix(1, 0.72, round);
    this.upper.position.set(0, 0.55 + top * 0.35, -0.5);
    this.upper.scale.setScalar(squeeze);
    this.lower.position.set(0, -0.72 - bottom * 0.62 + bite * 0.25, -0.6);
    this.lower.scale.setScalar(squeeze);
    const lifted = tongue * 0.75;
    this.tongue.position.set(0, -0.66 - bottom * 0.52 + lifted * 0.6 + loud * 0.03 * Math.sin(time * 61), -1.95 + lifted * 0.35);
    this.tongue.rotation.x = 0.12 - lifted * 0.55;
    this.tongue.scale.set(squeeze, 1, 1);
    this.light.intensity = 1.2 + loud * 2.6 * jaw;
  }
}
