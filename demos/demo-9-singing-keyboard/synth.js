// The instrument: a wooden case, 37 keys, a row of knobs, a small display, and
// the lacquered cabinet that serves as its head.

import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, Quaternion, RepeatWrapping, Shape, SRGBColorSpace, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { randomizer } from '../../shared/random.js';

export const LOWEST = 48; // the C at the left end
export const COUNT = 37;
export const HEAD = { width: 13.6, height: 11, round: 5.2, depth: 4, front: -8.5, bottom: 1.3 };
export const MOUTH = { x: 0, y: 3.35, a: 3.5, b: 2.3 }; // the opening in the cabinet, from its foot
const DEEP = 6; // length of the white keys
const BLACK = [1, 3, 6, 8, 10];

const paint = (width, height, draw) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d'), width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

function walnut() {
  const random = randomizer(7);
  const texture = paint(1024, 256, (c, w, h) => {
    c.fillStyle = '#5a2f18';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const y = random() * h;
      const [bend, phase] = [4 + random() * 12, random() * 6];
      c.strokeStyle = random() < 0.6 ? `rgb(28 12 5 / ${0.08 + random() * 0.25})` : `rgb(170 98 52 / ${0.05 + random() * 0.16})`;
      c.lineWidth = 0.5 + random() * 2.4;
      c.beginPath();
      for (let x = 0; x <= w; x += 32) c.lineTo(x, y + Math.sin(x * 0.006 + phase + y * 0.02) * bend);
      c.stroke();
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** The glittering finish of an old drum kit. */
function sparkle() {
  const random = randomizer(3);
  const texture = paint(1024, 1024, (c, w, h) => {
    c.fillStyle = '#1f7f7d';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) {
      const bright = random();
      c.fillStyle = `hsl(${170 + random() * 24} ${45 + random() * 30}% ${bright < 0.94 ? 18 + random() * 28 : 72}% / 0.75)`;
      c.fillRect(random() * w, random() * h, 1.5 + random() * 2.5, 1.5 + random() * 2.5);
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(0.22, 0.22);
  return texture;
}

export function headShape(grow = 0) {
  const w = HEAD.width / 2 + grow;
  const h = HEAD.height + grow;
  const r = HEAD.round + grow;
  const shape = new Shape();
  shape.moveTo(-w + 0.3, 0);
  shape.lineTo(w - 0.3, 0);
  shape.quadraticCurveTo(w, 0, w, 0.3);
  shape.lineTo(w, h - r);
  shape.absarc(w - r, h - r, r, 0, Math.PI / 2);
  shape.lineTo(-w + r, h);
  shape.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI);
  shape.lineTo(-w, 0.3);
  shape.quadraticCurveTo(-w, 0, -w + 0.3, 0);
  return shape;
}

export class Synth {
  constructor() {
    this.group = new Group();
    this.head = new Group();
    this.head.position.set(0, HEAD.bottom, HEAD.front);
    this.group.add(this.head);
    this.wood = new MeshPhysicalMaterial({ map: walnut(), roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    this.black = new MeshPhysicalMaterial({ color: '#0c0b0d', roughness: 0.38, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.16 });
    this.lacquer = new MeshPhysicalMaterial({ map: sparkle(), roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.14 });
    this.chrome = new MeshStandardMaterial({ color: '#e8e6e2', roughness: 0.16, metalness: 1 });
    this.satin = new MeshStandardMaterial({ color: '#17161a', roughness: 0.62, metalness: 0.45 });
    this.#case();
    this.#keys();
    this.#deck();
    this.#cabinet();
    this.group.traverse((o) => {
      if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = o.receiveShadow = true;
    });
  }

  #box(w, h, d, x, y, z, material, round = 0.12, parent = this.group) {
    const mesh = new Mesh(round ? new RoundedBoxGeometry(w, h, d, 4, round) : new BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  #case() {
    this.#box(24, 1.5, 13.6, 0, -1.75, -5.9, this.satin, 0.15); // bed
    for (const side of [-1, 1]) {
      // Wooden cheeks, cut with a slope at the front.
      const cheek = new Shape();
      cheek.moveTo(0.5, -2);
      cheek.lineTo(-13, -2);
      cheek.lineTo(-13, 2.5);
      cheek.quadraticCurveTo(-10, 2.6, -8.6, 2.1);
      cheek.quadraticCurveTo(-6.4, 1.2, -4, 1.05);
      cheek.lineTo(0.4, 0.9);
      cheek.quadraticCurveTo(1, 0.8, 1, 0.2);
      cheek.lineTo(1, -1.5);
      cheek.quadraticCurveTo(1, -2, 0.5, -2);
      const geometry = new ExtrudeGeometry(cheek, { depth: 0.9, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 4, curveSegments: 16 });
      geometry.rotateY(-Math.PI / 2);
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.09, uv.getY(i) * 0.12);
      const mesh = new Mesh(geometry, this.wood);
      mesh.position.x = side * 11.75 + 0.45;
      this.group.add(mesh);
    }
    const strip = this.#box(22.5, 1.3, 0.5, 0, -1.3, 0.6, this.wood, 0.1);
    strip.geometry.attributes.uv.needsUpdate = true;
    this.#box(22.4, 0.1, 0.12, 0, -0.62, 0.7, this.chrome, 0.04);
    // The red felt under the keys.
    this.#box(22.3, 0.12, 0.5, 0, 0.42, -5.98, new MeshStandardMaterial({ color: '#8d1420', roughness: 1 }), 0);
  }

  #keys() {
    this.keys = [];
    const white = new RoundedBoxGeometry(0.955, 0.9, DEEP, 4, 0.07).translate(0, -0.45, DEEP / 2);
    const black = new ExtrudeGeometry(
      (() => {
        const s = new Shape();
        s.moveTo(0, -0.6);
        s.lineTo(3.95, -0.6);
        s.lineTo(3.9, 0.12);
        s.quadraticCurveTo(3.76, 0.5, 3.4, 0.53);
        s.lineTo(0, 0.58);
        return s;
      })(),
      { depth: 0.4, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 4, curveSegments: 8 },
    ).rotateY(-Math.PI / 2).translate(0.2, 0, 0);
    let across = -11;
    for (let i = 0; i < COUNT; i++) {
      const dark = BLACK.includes(i % 12);
      const material = dark
        ? new MeshPhysicalMaterial({ color: '#121113', roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2 })
        : new MeshPhysicalMaterial({ color: '#f1e9da', roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.2 });
      const mesh = new Mesh(dark ? black : white, material);
      const nudge = { 1: -0.1, 3: 0.1, 6: -0.13, 8: 0, 10: 0.13 }[i % 12] ?? 0;
      mesh.position.set(dark ? across + nudge : across + 0.5, 0, -DEEP);
      if (!dark) across += 1;
      mesh.userData.key = i;
      this.group.add(mesh);
      this.keys.push({ mesh, material, dark, down: 0, speed: 0, held: 0, glow: 0, base: material.color.clone(), hue: new Color() });
    }
    this.labels = new Map();
  }

  /** Prints computer-key letters on the keys: a map from key number to letter. */
  print(letters) {
    for (const [mesh] of this.labels.values()) mesh.removeFromParent();
    this.labelCache ??= new Map();
    this.labels.clear();
    for (const [index, letter] of letters) {
      const key = this.keys[index];
      if (!key) continue;
      const name = letter + key.dark;
      if (!this.labelCache.has(name)) {
        const map = paint(128, 128, (c) => {
          c.font = '700 92px "Familjen Grotesk Variable", system-ui, sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = key.dark ? '#f6efe0' : '#2a1c17';
          c.fillText(letter, 64, 68);
        });
        this.labelCache.set(name, new Mesh(new PlaneGeometry(0.8, 0.8).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })));
      }
      const mesh = this.labelCache.get(name).clone();
      mesh.position.set(0, key.dark ? 0.63 : 0.012, key.dark ? 3.0 : DEEP - 0.75);
      if (key.dark) mesh.rotation.x = 0.014;
      key.mesh.add(mesh);
      this.labels.set(index, [mesh]);
    }
  }

  #deck() {
    // A sloping panel behind the keys.
    const deck = new Group();
    deck.position.set(0, 0.86, -7.25);
    deck.rotation.x = 0.42;
    this.group.add(deck);
    this.#box(22.45, 1, 2.75, 0, -0.5, 0, this.satin, 0.08, deck);
    this.#box(22.45, 1.6, 4.5, 0, 0.45, -10.4, this.satin, 0.1);

    this.display = Object.assign(document.createElement('canvas'), { width: 1536, height: 176 });
    this.displayMap = new CanvasTexture(this.display);
    this.displayMap.colorSpace = SRGBColorSpace;
    this.displayMap.anisotropy = 8;
    const screen = new Mesh(new PlaneGeometry(12.4, 1.42).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: this.displayMap, toneMapped: true }));
    screen.position.set(0, 0.035, 0.12);
    deck.add(screen);
    for (const [w, d, x, z] of [[12.8, 0.14, 0, -0.66], [12.8, 0.14, 0, 0.9], [0.14, 1.7, -6.33, 0.12], [0.14, 1.7, 6.33, 0.12]]) this.#box(w, 0.16, d, x, 0.03, z, this.chrome, 0.05, deck);

    const knob = new CylinderGeometry(0.3, 0.36, 0.42, 32).translate(0, 0.21, 0);
    const cap = new CylinderGeometry(0.24, 0.26, 0.06, 32).translate(0, 0.45, 0);
    const mark = new BoxGeometry(0.05, 0.03, 0.26).translate(0, 0.485, -0.12);
    const places = [];
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) for (const z of [-0.5, 0.6]) places.push([side * (7.25 + i * 1.12), z]);
    this.knobs = places.map(([x, z], i) => ({ x, z, turn: Math.sin(i * 7.3) * 2, speed: 0 }));
    this.knobMeshes = [[knob, this.black], [cap, this.chrome], [mark, new MeshBasicMaterial({ color: '#ff5a2c' })]].map(([geometry, material]) => {
      const mesh = new InstancedMesh(geometry, material, places.length);
      deck.add(mesh);
      return mesh;
    });
    this.#turnKnobs();
  }

  #turnKnobs() {
    const matrix = new Matrix4();
    const [spin, up, one] = [new Quaternion(), new Vector3(0, 1, 0), new Vector3(1, 1, 1)];
    this.knobs.forEach(({ x, z, turn }, i) => {
      matrix.compose(new Vector3(x, 0, z), spin.setFromAxisAngle(up, turn), one);
      for (const mesh of this.knobMeshes) mesh.setMatrixAt(i, matrix);
    });
    for (const mesh of this.knobMeshes) mesh.instanceMatrix.needsUpdate = true;
  }

  /** Shows a line of words, with one of them lit. */
  show(words, lit, hue = '#ff7a3c') {
    const c = this.display.getContext('2d');
    const { width, height } = this.display;
    c.fillStyle = '#120503';
    c.fillRect(0, 0, width, height);
    let size = 112;
    const font = () => (c.font = `640 ${size}px "Familjen Grotesk Variable", system-ui, sans-serif`);
    const parts = words.map(({ word, joined }) => (joined ? word : ` ${word}`));
    if (parts.length) parts[0] = parts[0].trim();
    font();
    const total = () => parts.reduce((sum, part) => sum + c.measureText(part).width, 0);
    const wide = total();
    if (wide > width - 70) size *= (width - 70) / wide;
    font();
    let x = (width - total()) / 2;
    c.textBaseline = 'middle';
    parts.forEach((part, i) => {
      c.fillStyle = i === lit ? '#fff1dc' : i < lit ? '#8f3a1c' : hue;
      c.fillText(part, x, height / 2 + 6);
      x += c.measureText(part).width;
    });
    // The gaps between the lamps.
    c.fillStyle = 'rgb(18 5 3 / 0.55)';
    for (let i = 0; i < width; i += 4) c.fillRect(i, 0, 1, height);
    for (let i = 0; i < height; i += 4) c.fillRect(0, i, width, 1);
    this.displayMap.needsUpdate = true;
  }

  #cabinet() {
    const shape = headShape();
    const hole = new Path();
    hole.absellipse(MOUTH.x, MOUTH.y, MOUTH.a, MOUTH.b, 0, Math.PI * 2);
    shape.holes.push(hole);
    const body = new Mesh(new ExtrudeGeometry(shape, { depth: HEAD.depth, bevelSize: 0.16, bevelThickness: 0.16, bevelOffset: -0.16, bevelSegments: 5, curveSegments: 64 }), this.lacquer);
    body.position.z = -HEAD.depth - 0.16;
    this.head.add(body);
  }

  press(index, hue) {
    const key = this.keys[index];
    if (!key) return;
    key.held++;
    key.hue.copy(hue);
    this.knobs[(index * 5) % this.knobs.length].speed += index % 2 ? 9 : -9;
  }

  lift(index) {
    const key = this.keys[index];
    if (key) key.held = Math.max(0, key.held - 1);
  }

  update(step) {
    for (const key of this.keys) {
      const goal = key.held ? 1 : 0;
      key.speed += ((goal - key.down) * 1500 - key.speed * 62) * step;
      key.down = Math.min(1.1, Math.max(-0.15, key.down + key.speed * step));
      key.glow += (goal - key.glow) * Math.min(1, step * (goal ? 30 : 7));
      key.mesh.rotation.x = key.down * (key.dark ? 0.07 : 0.062);
      key.material.emissive.copy(key.hue).multiplyScalar(key.glow * (key.dark ? 0.75 : 0.5));
      key.material.color.copy(key.base).lerp(key.hue, key.glow * 0.65);
    }
    for (const knob of this.knobs) {
      knob.turn += knob.speed * step;
      knob.speed *= Math.exp(-step * 7);
    }
    this.#turnKnobs();
  }
}
