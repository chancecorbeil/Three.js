// The pieces the machines are assembled from. A "face" is a frame lying on one
// side of a beam: x runs along the beam and z points out of it.

import { Vector3 } from 'three';
import { Frame } from './builder.js';
import { CUTS, STONES, gemGeometry } from './gems.js';
import { alongX, ball, box, circle, dome, gear, hose, lathe, merge, lifted, pitch, prism, ring, rod, roundedRectangle, sleeve } from './kit.js';

const STONE_NAMES = Object.keys(STONES);
const pick = (b, list) => list[Math.floor(b.random() * list.length)];

export function gem(b, frame, size, cut, stone, { open = 0, bright = true, ...rest } = {}) {
  b.add(`gem:${cut}`, `gem ${cut}`, () => gemGeometry(CUTS[cut]), frame, { look: [STONE_NAMES.indexOf(stone), b.random(), 0, open], scale: size, ...rest });
  if (bright) b.gems.push({ real: frame.o.clone(), shown: b.shown(frame.o), size, stone });
}

const bolt = () => merge(
  lathe([[0.036, -0.02], [0.036, 0.004], [0.03, 0.008, 1], [0, 0.008]], 14),
  lifted(prism(circle(0.025, 6), [], 0.026, 0.005), 0, 0, 0.018),
);
const rivet = () => lathe([[0.026, -0.01], [0.026, 0], [0.022, 0.012], [0.012, 0.019], [0, 0.021]], 10);

export function bolts(b, face, points, kind = 'iron') {
  for (const [x, y] of points) b.metal(kind, 'bolt', bolt, face.at(x, y, 0).turn(b.random()));
}
export function rivets(b, face, points, options) {
  for (const [x, y] of points) b.metal('iron', 'rivet', rivet, face.at(x, y, 0), options);
}
const corners = (x, y) => [[-x, -y], [x, -y], [x, y], [-x, y]];

/** A cover plate, with the glass that takes its place. */
function plate(b, face, w, h, tint, z = -0.06) {
  const name = `${w.toFixed(2)}x${h.toFixed(2)}`;
  b.metal('paint', `plate ${name}`, () => box(w, h, 0.05), face.at(0, 0, z), { tint, cover: 1 });
  b.pane(`plate glass ${name}`, () => box(w, h, 0.05), face.at(0, 0, z), { cover: 1 });
  const nx = Math.max(2, Math.round(w / 0.27));
  const spots = [];
  for (let i = 0; i < nx; i++) {
    const x = -w / 2 + 0.055 + ((w - 0.11) * i) / (nx - 1);
    spots.push([x, h / 2 - 0.05], [x, -h / 2 + 0.05]);
  }
  rivets(b, face.at(0, 0, z + 0.025), spots);
}

/** A brass-rimmed stone. */
export function setStone(b, face, r, cut, stone) {
  b.metal('brass', `setting ${r}`, () => merge(
    lathe([[r * 1.42, -0.03], [r * 1.42, 0.012], [r * 1.36, 0.03, 1], [r * 1.24, 0.03], [r * 1.2, 0.06], [r * 1.12, 0.075, 1], [r * 1.02, 0.07], [r * 0.93, 0.03], [r * 0.6, -0.028], [0, -0.03]], 40),
    ...Array.from({ length: 8 }, (_, i) => lifted(ball(r * 0.075, 10, 6), Math.cos((i + 0.5) * Math.PI / 4) * r * 1.31, Math.sin((i + 0.5) * Math.PI / 4) * r * 1.31, 0.03)),
  ), face);
  gem(b, face.at(0, 0, 0.05), r, cut, stone);
}

const dial = (r) => lathe([[r, -0.01], [r, 0.01], [0, 0.01]], 40);
const needle = (r) => merge(prism([[-r * 0.25, -0.012], [r * 0.2, -0.012], [r * 0.8, -0.003], [r * 0.8, 0.003], [r * 0.2, 0.012], [-r * 0.25, 0.012]], [], 0.01, 0.002), lathe([[0.03, -0.01], [0.03, 0.012], [0, 0.014]], 14));

export function gauge(b, face, r) {
  b.metal('brass', `gauge ${r}`, () => lathe([[r * 1.2, -0.04], [r * 1.2, 0.05], [r * 1.14, 0.08, 1], [r * 1.05, 0.08], [r, 0.06, 1], [r, 0.0]], 40), face);
  b.metal('enamel', `dial ${r}`, () => dial(r), face, { tint: r });
  b.metal('steel', `needle ${r}`, () => needle(r), face.at(0, 0, 0.03).turn(0.8), { move: [5, 0.7 + b.random(), 0.6, 0.9] });
  b.pane(`dome ${r}`, () => dome(r * 1.02, r * 0.3), face.at(0, 0, 0.055), { bend: 0 });
}

/** A stone in the middle of something that turns. */
export function hubStone(b, at, r, stone, move) {
  b.metal('brass', `hub ${r.toFixed(3)}`, () => lathe([[r * 1.25, 0], [r * 1.25, 0.03], [r * 1.12, 0.045, 1], [r, 0.03], [0, 0]], 28), at, { move });
  gem(b, at.at(0, 0, 0.045), r, 'brilliant', stone, { move, bright: r > 0.1 });
}

/** Adds a gear and returns what the next one needs in order to mesh with it. */
export function wheel(b, face, teeth, { rate = 1, phase = 0, z = 0, style = 'spokes', kind = 'iron', tint = 0, thick = 0.09, stone, ...rest } = {}) {
  const at = face.at(0, 0, z);
  b.metal(kind, `gear ${teeth} ${style} ${thick}`, () => gear(teeth, thick, style), at, { move: [1, rate, phase, 0], tint, ...rest });
  if (stone) hubStone(b, at.at(0, 0, thick * 0.8), Math.min(pitch(teeth) * 0.3, 0.13), stone, [1, rate, phase, 0]);
  return { face, teeth, rate, phase, z };
}
/** A gear in direction `angle` from another, turned so their teeth fit. */
export function meshed(b, other, teeth, angle, options = {}) {
  const reach = pitch(other.teeth) + pitch(teeth);
  const ratio = other.teeth / teeth;
  return wheel(b, other.face.at(Math.cos(angle) * reach, Math.sin(angle) * reach), teeth, {
    z: other.z, ...options, rate: -other.rate * ratio, phase: angle + Math.PI - Math.PI / teeth + (angle - other.phase) * ratio,
  });
}

export const pipe = (b, face, points, r = 0.06, kind = 'copper') => {
  // Straight runs joined by quarter turns.
  const bend = r * 1.9;
  const path = points.map((p) => new Vector3(...p));
  const pieces = [];
  let from = path[0];
  for (let i = 1; i < path.length; i++) {
    const to = path[i];
    const along = to.clone().sub(path[i - 1]).normalize();
    if (i < path.length - 1) {
      const next = path[i + 1].clone().sub(to).normalize();
      const [start, end] = [to.clone().addScaledVector(along, -bend), to.clone().addScaledVector(next, bend)];
      pieces.push([from, start], { start, to, end });
      from = end;
    } else pieces.push([from, to]);
  }
  const name = `pipe ${r} ${JSON.stringify(points.map((p) => p.map((x) => +x.toFixed(3))))}`;
  b.metal(kind, name, () => merge(...pieces.map((piece) => {
    if (Array.isArray(piece)) return hose((t) => piece[0].clone().lerp(piece[1], t).toArray(), r, 1, 16);
    const { start, to, end } = piece;
    const center = start.clone().add(end).sub(to);
    return hose((t) => center.clone().addScaledVector(start.clone().sub(center), Math.cos(t * Math.PI / 2)).addScaledVector(end.clone().sub(center), Math.sin(t * Math.PI / 2)).toArray(), r, 7, 16);
  })), face);
};
export const flange = (b, frame, r, kind = 'brass') =>
  b.metal(kind, `flange ${r}`, () => merge(lathe([[r, -0.035], [r * 1.55, -0.035], [r * 1.62, -0.028, 1], [r * 1.62, 0.028], [r * 1.55, 0.035, 1], [r, 0.035]], 24), ...Array.from({ length: 6 }, (_, i) => lifted(lathe([[r * 0.17, -0.05], [r * 0.17, 0.05], [0, 0.055, 1]], 8), Math.cos(i * 1.0472) * r * 1.33, Math.sin(i * 1.0472) * r * 1.33, 0))), frame);

const handwheel = () => merge(
  hose((t) => [0.17 * Math.cos(t * 6.28319), 0.17 * Math.sin(t * 6.28319), 0], 0.02, 32, 8),
  ...Array.from({ length: 5 }, (_, i) => hose((t) => [t * 0.17 * Math.cos(i * 1.2566), t * 0.17 * Math.sin(i * 1.2566), (1 - t) * -0.02], 0.012, 1, 6)),
  lathe([[0.04, -0.05], [0.04, 0.02], [0.03, 0.03, 1], [0, 0.03]], 14),
);

// ---- What can be fitted to a face, by how many cells it covers ----

const MODULES = {
  stone(b, f, stone) {
    plate(b, f, 0.86, 0.72, pick(b, [0, 0, 0, 1]));
    setStone(b, f.at(0, 0, -0.035), 0.2, pick(b, ['brilliant', 'cushion', 'emerald']), stone);
    bolts(b, f.at(0, 0, -0.035), corners(0.34, 0.27));
  },
  gauge(b, f) {
    plate(b, f, 0.86, 0.72, pick(b, [0, 1, 0]));
    gauge(b, f.at(0, 0, -0.03), 0.25);
  },
  window(b, f) {
    b.metal('brass', 'window', () => prism(roundedRectangle(0.86, 0.72, 0.06), [roundedRectangle(0.66, 0.52, 0.12)], 0.06, 0.012), f.at(0, 0, -0.04));
    b.pane('window glass', () => prism(roundedRectangle(0.68, 0.54, 0.12), [], 0.03, 0.008), f.at(0, 0, -0.045));
    rivets(b, f.at(0, 0, -0.01), [...corners(0.385, 0.31), [0, 0.31], [0, -0.31], [0.385, 0], [-0.385, 0]]);
  },
  vent(b, f) {
    b.metal('iron', 'vent rim', () => prism(roundedRectangle(0.86, 0.72, 0.03), [roundedRectangle(0.72, 0.58, 0.02)], 0.06), f.at(0, 0, -0.05));
    for (let i = 0; i < 6; i++) {
      const at = f.at(-0.3 + i * 0.12, 0, -0.06);
      const slat = new Frame(at.o, at.x.clone().multiplyScalar(0.75).addScaledVector(at.z, 0.66), at.y);
      b.metal('paint', 'slat', () => box(0.12, 0.58, 0.018, 0.005), slat, { tint: 0 });
    }
  },
  bigGear(b, f, stone) {
    // Two cells: a wheel wider than the beam, driven by a small one.
    plate(b, f, 1.86, 0.72, pick(b, [0, 1]), -0.09);
    const rate = pick(b, [-0.5, 0.5]);
    const big = wheel(b, f.at(-0.16, 0), 30, { z: 0.1, rate, style: pick(b, ['spokes', 'holes']), kind: pick(b, ['iron', 'brass']), stone, thick: 0.11 });
    const small = meshed(b, big, 11, 0.12, { style: 'solid', kind: 'brass' });
    for (const g of [big, small]) b.metal('steel', 'stub', () => lathe([[0.05, -0.14], [0.05, 0.12], [0.035, 0.13, 1], [0, 0.13]], 14), g.face.at(0, 0, 0.06));
  },
  train(b, f, stone) {
    // Two cells, open: the works inside.
    b.metal('iron', 'strap', () => box(0.13, 0.86, 0.045), f.at(-0.52, 0, -0.03));
    b.metal('iron', 'strap', () => box(0.13, 0.86, 0.045), f.at(0.32, 0, -0.03));
    const first = wheel(b, f.at(-0.52, -0.05), 17, { z: -0.12, rate: 1.2, style: 'holes', kind: 'brass' });
    const second = meshed(b, first, 12, 0.35, { style: 'solid', kind: 'iron' });
    const third = meshed(b, second, 9, -0.6, { style: 'solid', kind: 'copper' });
    const top = wheel(b, f.at(0.32, 0.02), 22, { z: 0.045, rate: -0.62, style: 'spokes', kind: 'iron', stone });
    meshed(b, top, 10, 0.55, { style: 'solid', kind: 'brass' });
    for (const g of [first, second, third]) b.metal('steel', 'axle', () => lathe([[0.035, -0.4], [0.035, 0.17], [0.025, 0.18, 1], [0, 0.18]], 12), g.face.at(0, 0, -0.1));
    bolts(b, f.at(0, 0, -0.008), [[-0.52, 0.39], [-0.52, -0.39], [0.32, 0.39], [0.32, -0.39]]);
  },
  pipes(b, f) {
    plate(b, f, 1.86, 0.72, pick(b, [0, 1]));
    const z = 0.08;
    pipe(b, f, [[-0.78, 0.2, -0.1], [-0.78, 0.2, z], [0.1, 0.2, z], [0.1, -0.05, z], [0.78, -0.05, z], [0.78, -0.05, -0.1]], 0.055);
    pipe(b, f, [[-0.6, -0.2, -0.1], [-0.6, -0.2, z], [0.55, -0.2, z], [0.55, -0.2, -0.1]], 0.04, 'brass');
    for (const [x, y, r] of [[-0.78, 0.2, 0.055], [0.78, -0.05, 0.055], [-0.6, -0.2, 0.04], [0.55, -0.2, 0.04]]) flange(b, f.at(x, y, -0.01), r, 'iron');
    const along = f.at(-0.25, 0.2, z);
    flange(b, along.roll(), 0.055);
    b.metal('paint', 'handwheel', handwheel, f.at(0.42, 0.17, 0.12), { tint: 2, move: [1, 0.25, 0, 0] });
    b.metal('steel', 'valve stem', () => lathe([[0.022, -0.2], [0.022, 0.03], [0, 0.03]], 10), f.at(0.42, 0.17, 0.12));
  },
  piston(b, f, stone) {
    // Three cells: a crank, its rod and a piston in a glass cylinder.
    plate(b, f, 2.86, 0.72, pick(b, [0, 0, 1]), -0.09);
    const [r, rate, phase] = [0.19, 1.1, b.random() * 6];
    const crank = f.at(-0.98, 0, 0);
    const spin = [1, rate, phase, 0];
    b.metal('iron', 'crank', () => merge(gear(16, 0.06, 'solid'), lathe([[0.27, 0.0], [0.27, 0.05], [0.255, 0.065, 1], [0, 0.065]], 32)), crank, { move: spin });
    b.metal('steel', 'crank pin', () => lifted(lathe([[0.045, 0], [0.045, 0.15], [0.03, 0.165, 1], [0, 0.165]], 14), r, 0, 0.04), crank, { move: spin });
    gem(b, crank.at(0, 0, 0.075), 0.075, 'brilliant', stone, { move: spin, bright: false });
    const l = r * 3;
    b.metal('steel', 'connecting rod', () => merge(
      prism([...arc(0, 0.075, Math.PI * 0.62, Math.PI * 1.38), ...arc(l, 0.06, -Math.PI * 0.38, Math.PI * 0.38)], [circle(0.046, 14), circle(0.034, 14, l)], 0.05, 0.008),
    ), crank.at(0, 0, 0.14), { move: [3, rate, phase, r] });
    const slider = [4, rate, phase, r];
    b.metal('brass', 'crosshead', () => merge(box(0.16, 0.18, 0.06), lifted(lathe([[0.034, 0], [0.034, 0.12], [0, 0.125, 1]], 12), 0, 0, 0)), crank.at(0, 0, 0.08), { move: slider });
    b.metal('steel', 'piston rod', () => merge(lifted(rod(0.78, 0.032), 0.42, 0, 0), lifted(alongX(lathe([[0, -0.07], [0.15, -0.07], [0.165, -0.055, 1], [0.165, -0.02], [0.15, -0.015], [0.15, 0.015], [0.165, 0.02], [0.165, 0.055], [0.15, 0.07, 1], [0, 0.07]], 28)), 0.8, 0, 0)), crank.at(0, 0, 0.08), { move: slider });
    b.metal('iron', 'slide bar', () => box(0.72, 0.035, 0.05), f.at(-0.42, 0.125, 0.08));
    b.metal('iron', 'slide bar', () => box(0.72, 0.035, 0.05), f.at(-0.42, -0.125, 0.08));
    const cylinder = f.at(0.72, 0, 0.08);
    b.pane('cylinder', () => sleeve(1.0, 0.2, 32), cylinder, { bend: 0 });
    const cap = () => lathe([[0.034, -0.05], [0.235, -0.05], [0.25, -0.035, 1], [0.25, 0.035], [0.235, 0.05, 1], [0.034, 0.05]], 32);
    for (const x of [-0.5, 0.5]) b.metal('brass', 'cylinder cap', cap, cylinder.at(x).roll());
    for (const y of [-0.215, 0.215]) b.metal('steel', 'tie rod', () => rod(1.12, 0.014, 8), cylinder.at(0, y, 0.07));
  },
};
const arc = (x, r, from, to) => Array.from({ length: 9 }, (_, i) => [x + r * Math.cos(from + ((to - from) * i) / 8), r * Math.sin(from + ((to - from) * i) / 8)]);

export const SPANS = { stone: 1, gauge: 1, window: 1, vent: 1, bigGear: 2, train: 2, pipes: 2, piston: 3 };

export function fit(b, name, face, stone) {
  const before = b.out;
  b.out = face.z.clone().multiplyScalar(0.9);
  MODULES[name](b, face, stone);
  b.out = before;
}

/** The far side of a beam, seen only when the trick is shown. */
export function backing(b, face) {
  const before = b.out;
  b.out = face.z.clone().multiplyScalar(0.7);
  plate(b, face, 0.86, 0.72, 0);
  b.out = before;
}

/** One cell of open framework, with x along the beam. */
export function cage(b, frame) {
  const before = b.out;
  for (const y of [-1, 1]) for (const z of [-1, 1]) {
    b.out = frame.y.clone().multiplyScalar(y * 0.45).addScaledVector(frame.z, z * 0.45);
    b.metal('iron', 'rail', () => box(1, 0.14, 0.14, 0.018), frame.at(0, y * 0.43, z * 0.43));
  }
  b.out = before;
}

/** The square collar between two cells. */
export function collar(b, frame) {
  const before = b.out;
  b.out = new Vector3();
  const square = (s) => [[s, s], [-s, s], [-s, -s], [s, -s]];
  b.metal('iron', 'collar', () => prism(square(0.535), [square(0.36)], 0.12, 0.016), frame.roll());
  for (const side of [frame.y, frame.z, frame.y.clone().negate(), frame.z.clone().negate()]) {
    const face = Frame.facing(frame.o.clone().addScaledVector(side, 0.535), side, frame.x);
    b.out = side.clone().multiplyScalar(0.5);
    rivets(b, face, [[0, -0.44], [0, 0.44], [0, -0.15], [0, 0.15]]);
  }
  b.out = before;
}

/** A solid joint where beams meet. `open` lists the directions its beams leave in. */
export function joint(b, center, open, x, y, stone, fitted = 0) {
  const frame = new Frame(center.clone(), x, y);
  b.out = new Vector3();
  b.metal('paint', 'joint', () => box(1.1, 1.1, 1.1, 0.05), frame, { cover: 1 });
  b.pane('joint glass', () => box(1.1, 1.1, 1.1, 0.05), frame, { cover: 1, bend: 0.5 });
  const axes = [frame.x, frame.y, frame.z];
  let count = fitted;
  axes.forEach((axis, i) => {
    for (const s of [1, -1]) {
      const n = axis.clone().multiplyScalar(s);
      if (open.some((d) => d.dot(n) > 0.9)) continue;
      const face = Frame.facing(center.clone().addScaledVector(n, 0.55), n, axes[(i + 1) % 3]);
      b.out = n.clone().multiplyScalar(0.9);
      bolts(b, face, corners(0.43, 0.43), 'brass');
      if (n.dot(b.view) <= 0) continue;
      if (count++ % 2 === 0) setStone(b, face, 0.33, 'brilliant', stone);
      else gauge(b, face, 0.31);
    }
  });
  b.out = new Vector3();
}

/** Rings turning around a large stone. */
export function gyroscope(b, frame, size, stone, cut = 'star') {
  const before = b.out;
  b.out = new Vector3();
  gem(b, frame, size * 0.55, cut, stone, { open: 1, move: [1, 0.22, 0, 0] });
  const flat = (outer, inner, d) => () => alongX(merge(ring(outer, inner, d, 72), ...[0, Math.PI].map((a) => lifted(lathe([[0.05, -d], [0.05, d], [0.035, d * 1.3, 1], [0, d * 1.3]], 12), Math.cos(a) * (outer + inner) / 2, Math.sin(a) * (outer + inner) / 2, 0))));
  const turns = [[0.78, 0.68, 'brass', 0.62, 0.3], [0.98, 0.86, 'iron', -0.45, 1.9], [1.2, 1.06, 'copper', 0.33, 3.6]];
  turns.forEach(([outer, inner, kind, rate, lean], i) => {
    const axis = new Vector3(Math.cos(lean) * 0.6, 0.8, Math.sin(lean) * 0.6).normalize();
    const side = axis.clone().cross(frame.x).normalize();
    b.out = axis.clone().multiplyScalar(0.8 + i * 0.4);
    b.metal(kind, `gimbal ${outer}`, flat(outer, inner, 0.09), new Frame(frame.o, side, axis.clone().cross(side), axis), { move: [1, rate, lean, 0], scale: size });
  });
  b.out = before;
}

/** An iron and glass column standing on `foot`, with x pointing up. */
export function column(b, frame, height, stone) {
  b.out = new Vector3();
  const cap = () => alongX(lathe([[0, -0.09], [0.2, -0.09], [0.2, -0.05], [0.19, -0.04, 1], [0.16, 0.0], [0.155, 0.06], [0.18, 0.07], [0.18, 0.1, 1], [0, 0.1]], 28));
  const flip = new Frame(frame.point(height - 0.09, 0, 0), frame.x.clone().negate(), frame.y);
  b.metal('iron', 'column cap', cap, frame.at(0.09));
  b.metal('iron', 'column cap', cap, flip);
  const inner = height - 0.36;
  const count = Math.max(1, Math.round(inner / 1.25));
  const each = inner / count;
  for (let i = 0; i < count; i++) {
    const middle = frame.at(0.18 + each * (i + 0.5));
    b.pane(`column glass ${each.toFixed(3)}`, () => sleeve(each, 0.15, 24), middle, { bend: 0 });
    b.metal('steel', `column core ${each.toFixed(3)}`, () => rod(each, 0.024, 8), middle);
    gem(b, middle, Math.min(0.115, each * 0.2), 'crystal', stone, { open: 1, bright: false });
    if (i) b.metal('brass', 'column ring', () => alongX(lathe([[0.13, -0.05], [0.18, -0.05], [0.195, -0.03, 1], [0.195, 0.03], [0.18, 0.05, 1], [0.13, 0.05]], 24)), frame.at(0.18 + each * i));
  }
}
