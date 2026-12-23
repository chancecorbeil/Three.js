// The five machines.
//
// `view` is the direction the impossible picture is seen from. Two points that
// differ by a multiple of it land on the same spot in the picture, and every
// loop here has its ends exactly that far apart.

import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { randomizer } from '../../shared/random.js';
import { Builder, Frame, STRIDE } from './builder.js';
import { SPANS, backing, bolts, cage, collar, column, fit, flange, gauge, gyroscope, hubStone, joint, meshed, rivets, setStone, wheel } from './fittings.js';
import { alongX, box, lathe, lifted, merge, prism, ring, rod, sleeve } from './kit.js';

const v = (x, y, z) => new Vector3(x, y, z);
const [X, Y, Z] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)];
const ISO = v(1, 1, 1);
const TUBE = 0.25;

/** Picks fittings that add up to `cells`, never the same one twice in a row. */
function plan(b, cells, longest) {
  const names = ['stone', 'stone', 'window', 'window', 'gauge', 'vent', 'bigGear', 'bigGear', 'train', 'train', 'pipes', 'piston'];
  const out = [];
  for (let left = cells; left > 0; left -= SPANS[out.at(-1)]) {
    const fits = names.filter((name) => SPANS[name] <= Math.min(left, longest) && name !== out.at(-1));
    out.push(fits[Math.floor(b.random() * fits.length)]);
  }
  return out;
}

/** The two or three sides of a beam along `along` that can be seen. */
const seenSides = (along, view) => [X, Y, Z].flatMap((axis) => (Math.abs(axis.dot(along)) > 0.5 ? [] : [axis.clone().multiplyScalar(Math.sign(axis.dot(view)) || 1)]));

/**
 * A square beam from joint a to joint b. `depths` gives how near each cell's
 * ends should be drawn, and `modules` the fittings for each seen side.
 */
function beam(b, a, c, { depths, modules, stones, from = 0, to = 1, tube = true, hideTop = false }) {
  const along = c.clone().sub(a);
  const length = Math.round(along.length());
  along.normalize();
  const point = (i) => a.clone().addScaledVector(along, i);
  const depthAt = typeof depths === 'function' ? depths : (i) => depths[0] + ((depths[1] - depths[0]) * i) / length;
  const slideFor = (i, j) => b.slide(point(i), point(j), depthAt(i), depthAt(j));
  const [s1, s2] = seenSides(along, b.view);
  const frameAt = (p) => new Frame(p, along, s1, along.clone().cross(s1));
  const when = (i) => from + ((to - from) * i) / length;
  for (let i = 1; i < length; i++) {
    slideFor(i - 0.5, i + 0.5);
    b.t = when(i);
    cage(b, frameAt(point(i)));
    for (const side of [s1, s2]) backing(b, Frame.facing(point(i).addScaledVector(side, -0.5), side.clone().negate(), along));
    collar(b, frameAt(point(i - 0.5)));
    if (tube) {
      b.out = v(0, 0, 0);
      b.pane('core tube', () => sleeve(1, TUBE, 24), frameAt(point(i)), { bend: 0 });
    }
  }
  slideFor(length - 1, length);
  collar(b, frameAt(point(length - 0.5)));
  [s1, s2].forEach((side, k) => {
    if (hideTop && side.y > 0.5) return;
    let i = 0.5;
    for (const [n, name] of modules[k].entries()) {
      const span = SPANS[name];
      slideFor(i, i + span);
      b.t = when(i + span / 2);
      fit(b, name, Frame.facing(point(i + span / 2).addScaledVector(side, 0.5), side, along), stones[(n + k) % stones.length]);
      i += span;
    }
  });
}

// ---------------------------------------------------------------- Triangle
function triangle() {
  const L = 7;
  const b = new Builder(ISO, randomizer(11));
  const stops = [v(0, 0, 0), v(L, 0, 0), v(L, L, 0), v(L, L, L)];
  const D = L; // the depth all of it is drawn at
  const stones = ['ruby', 'sapphire', 'topaz'];
  const plans = [
    [['bigGear', 'stone', 'piston'], ['window', 'train', 'gauge', 'pipes']],
    [['train', 'gauge', 'bigGear', 'window'], ['stone', 'piston', 'vent', 'stone']],
    [['piston', 'window', 'bigGear'], ['pipes', 'stone', 'train', 'gauge']],
  ];
  for (let i = 0; i < 3; i++) {
    beam(b, stops[i], stops[i + 1], { depths: [D, D], modules: plans[i], stones: [stones[i], stones[(i + 1) % 3]], from: i / 3, to: (i + 1) / 3 });
    const at = stops[i];
    const near = [X, Y, Z][i];
    const before = [Z, X, Y][i].clone().negate();
    b.slide(at, at.clone().add(near), D, D);
    // One slide for the whole joint, so its faces stay square.
    b.shift = [0, 0, 0, D - b.depth(at)];
    b.t = i / 3;
    joint(b, at, [near, before], X, Y, stones[i], 0);
  }

  // The heart hangs in the middle from three shafts.
  const heart = v((2 * L) / 3, L / 3, 0);
  b.t = 0.5;
  b.shift = [0, 0, 0, D - b.depth(heart)];
  gyroscope(b, new Frame(heart, X, Y), 0.92, 'aquamarine');
  const ends = [v(L / 2, 0.5, 0), v(L - 0.5, L / 2, 0), v(L, L - 0.5, L / 2)];
  for (const end of ends) shaft(b, end, heart, 0.72, D);

  const path = stops.slice(1).map((to, i) => ({ from: stops[i], to, near: [D, D] }));
  return finish(b, { path, marbles: { count: 21, size: 0.2, speed: 0.55 }, repeat: v(L, L, L), paint: [0.045, 0.20, 0.19], colors: ['ruby', 'topaz', 'sapphire'] });
}

/** A steel shaft from `a` part of the way to `c`, all drawn at one depth if given. */
function shaft(b, a, c, share, depth) {
  if (depth === undefined) b.still();
  else b.slide(a, c, depth, depth);
  const along = c.clone().sub(a);
  const length = along.length() * share;
  along.normalize();
  const frame = new Frame(a.clone(), along, along.clone().cross(Math.abs(along.y) > 0.9 ? X : Y).normalize());
  b.out = along.clone().multiplyScalar(0.6);
  b.metal('steel', `shaft ${length.toFixed(2)}`, () => rod(length, 0.05, 16), frame.at(length / 2));
  b.metal('brass', 'shaft collar', () => alongX(lathe([[0.05, -0.08], [0.1, -0.08], [0.115, -0.06, 1], [0.115, 0.06], [0.1, 0.08, 1], [0.05, 0.08]], 20)), frame.at(length));
  b.metal('brass', 'shaft foot', () => alongX(lathe([[0.17, -0.06], [0.17, 0.02], [0.15, 0.04, 1], [0.08, 0.06], [0.07, 0.14, 1], [0.05, 0.14]], 24)), frame.at(0.06));
}

// ------------------------------------------------------------------ Stairs
function stairs() {
  const legs = [[X, 8], [Z, 8], [X.clone().negate(), 3], [Z.clone().negate(), 3]];
  const steps = legs.reduce((sum, [, n]) => sum + n, 0);
  const rise = 5 / steps; // as high as the loop fails to close by
  const b = new Builder(ISO, randomizer(5));
  const stones = ['amethyst', 'topaz', 'emerald', 'ruby'];
  const nodes = [v(0, 0, 0)];
  for (const [dir, n] of legs) nodes.push(nodes.at(-1).clone().addScaledVector(dir, n).setY(nodes.at(-1).y + n * rise));
  const near = [0, 1.6, 3.2, 1.6, 0];
  const plans = [
    ['window', 'bigGear', 'stone', 'piston'],
    ['bigGear', 'window', 'piston', 'gauge'],
    ['bigGear'],
    ['train'],
  ];
  let count = 0;
  legs.forEach(([dir, n], leg) => {
    const [a, c] = [nodes[leg], nodes[leg + 1]];
    const side = dir.x ? Z : X;
    const point = (i) => a.clone().lerp(c, i / n);
    const slideFor = (i, j) => b.slide(point(i), point(j), near[leg] + ((near[leg + 1] - near[leg]) * i) / n, near[leg] + ((near[leg + 1] - near[leg]) * j) / n);
    for (let i = 0; i < n; i++) {
      const at = point(i);
      const frame = new Frame(at, dir, Y);
      slideFor(i, i + 1);
      b.t = (count + i) / steps;
      if (i === 0) {
        const back = legs[(leg + 3) % 4][0].clone().negate();
        joint(b, at.clone().addScaledVector(Y, -0.02), [dir, back, Y], X, Y, stones[leg], 0);
      } else {
        cage(b, frame);
        backing(b, Frame.facing(at.clone().addScaledVector(side, -0.5), side.clone().negate(), dir));
        backing(b, Frame.facing(at.clone().addScaledVector(Y, -0.5), Y.clone().negate(), dir));
      }
      collar(b, new Frame(at.clone().addScaledVector(dir, 0.5).addScaledVector(Y, rise / 2 - 0.03), dir, Y));
      tread(b, frame.at(0, 0.62), (count + i) % 3 === 1, stones[(count + i) % 4]);
    }
    let i = 0.5;
    plans[leg].forEach((name, k) => {
      const span = SPANS[name];
      slideFor(i, i + span);
      b.t = (count + i + span / 2) / steps;
      fit(b, name, Frame.facing(point(i + span / 2).addScaledVector(side, 0.5), side, dir), stones[(leg + k) % 4]);
      i += span;
    });
    // A pipe slung underneath.
    b.out = Y.clone().multiplyScalar(-0.8);
    for (let k = 0; k < n; k += 2) {
      const span = Math.min(2, n - k);
      slideFor(k, k + span);
      b.t = (count + k + 1) / steps;
      const from = point(k + span / 2).addScaledVector(Y, -0.78);
      const slope = dir.clone().addScaledVector(Y, rise).normalize();
      const frame = new Frame(from, slope, Y.clone().addScaledVector(dir, -rise).normalize());
      b.metal('copper', `slung pipe ${span}`, () => rod(span * 1.03, 0.11, 18), frame);
      flange(b, frame.at(0.1 - span / 2).roll(), 0.11, 'iron');
      b.metal('iron', 'hanger', () => box(0.05, 0.36, 0.05), frame.at(-span * 0.28, 0.2));
      b.metal('iron', 'hanger', () => box(0.05, 0.36, 0.05), frame.at(span * 0.23, 0.2));
    }
    count += n;
  });

  // A tower in the courtyard.
  const foot = v(4.8, 0.2, 3.3);
  b.t = 0.5;
  b.shift = [0, 0, 0, 1.5 - b.depth(foot)];
  tower(b, foot, 'sapphire');

  const path = legs.map((_, i) => ({ from: nodes[i], to: nodes[i + 1], near: [near[i], near[i + 1]] })).reverse().map(({ from, to, near: [p, q] }) => ({ from: to, to: from, near: [q, p] }));
  return finish(b, {
    path, marbles: { count: 12, size: 0.2, speed: 1.0, hop: 0.62, lift: 0.69 + 0.2, rise }, repeat: v(5, 5, 5), paint: [0.105, 0.05, 0.125], colors: ['amethyst', 'emerald', 'topaz', 'aquamarine'],
  });
}

function tread(b, frame, clear, stone) {
  b.out = Y.clone().multiplyScalar(0.8);
  if (clear) {
    b.pane('glass tread', () => box(0.98, 0.09, 1.04, 0.02), frame, { bend: 0.6 });
    const inside = Frame.facing(frame.point(0, -0.12, 0), Y, frame.x);
    const g = wheel(b, inside.at(-0.12, 0.1), 15, { rate: 0.8, kind: 'brass', style: 'spokes', thick: 0.05, stone });
    meshed(b, g, 10, -0.75, { style: 'solid', thick: 0.05 });
  } else {
    b.metal('paint', 'tread', () => box(0.9, 0.09, 1.04, 0.015), frame.at(0.04), { tint: 1 });
    const top = Frame.facing(frame.point(0.04, 0.045, 0), Y, frame.x);
    b.metal('iron', 'grip', () => merge(...[-0.24, -0.08, 0.08, 0.24].map((x) => lifted(box(0.045, 0.8, 0.02, 0.006), x, 0, 0))), top);
    rivets(b, top, [[-0.36, -0.44], [-0.36, 0.44], [0.36, -0.44], [0.36, 0.44]]);
  }
  b.metal('brass', 'nosing', () => box(0.09, 0.115, 1.08, 0.03), frame.at(-0.46));
}

function tower(b, foot, stone) {
  b.out = new Vector3();
  const up = Frame.facing(foot, Y, X);
  const drum = (r, h) => lathe([[0, 0], [r, 0], [r, h * 0.08], [r * 0.94, h * 0.1, 1], [r * 0.94, h * 0.9], [r, h * 0.92, 1], [r, h * 0.985], [r * 0.98, h, 1], [0, h]], 48);
  b.metal('iron', 'drum low', () => drum(1.15, 0.7), up.at(0, 0, -0.8));
  b.metal('paint', 'drum mid', () => drum(0.92, 0.8), up.at(0, 0, -0.1), { tint: 1 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const n = v(Math.cos(a), 0, Math.sin(a));
    rivets(b, Frame.facing(foot.clone().addScaledVector(n, 1.15).addScaledVector(Y, -0.77), n, Y), [[0, 0], [0.64, 0]]);
  }
  for (const a of [0.15, Math.PI / 2 - 0.15, Math.PI / 4]) {
    const n = v(Math.cos(a), 0, Math.sin(a));
    b.out = n.clone();
    const face = Frame.facing(foot.clone().addScaledVector(n, 0.875).addScaledVector(Y, 0.3), n, Y);
    if (a === Math.PI / 4) setStone(b, face, 0.24, 'brilliant', stone);
    else gauge(b, face, 0.2);
  }
  b.out = Y.clone();
  const base = wheel(b, up.at(0, 0, 0.78), 44, { rate: 0.4, kind: 'brass', style: 'holes', thick: 0.1 });
  meshed(b, base, 13, 0.4, { style: 'solid' });
  meshed(b, base, 17, 1.9, { style: 'holes' });
  b.metal('steel', 'tower post', () => lathe([[0.09, 0], [0.09, 0.4], [0.05, 0.46, 1], [0.05, 0.62], [0, 0.62]], 20), up.at(0, 0, 0.8));
  gyroscope(b, new Frame(foot.clone().addScaledVector(Y, 2.35), X, Y), 0.98, stone);
}

// --------------------------------------------------------------- Waterfall
function waterfall() {
  const H = 8;
  const b = new Builder(ISO, randomizer(23));
  const stones = ['aquamarine', 'emerald', 'sapphire'];
  const nodes = [v(4, 0, 0), v(-4, 0, 0), v(-4, 0, -H), v(-8, 0, -H)];
  const plans = [['bigGear', 'window', 'train', 'pipes'], ['stone', 'piston', 'window', 'bigGear'], ['bigGear', 'stone']];
  const natural = (p) => b.depth(p);
  const total = 20;
  let count = 0;
  nodes.slice(0, 3).forEach((a, i) => {
    const c = nodes[i + 1];
    const n = Math.round(c.distanceTo(a));
    const side = seenSides(c.clone().sub(a).normalize(), ISO);
    const modules = side.map((s) => (s.y > 0.5 ? [] : plans[i]));
    beam(b, a, c, { depths: [natural(a), natural(c)], modules, stones, from: count / total, to: (count + n) / total, tube: false });
    b.still();
    channel(b, a, c, i, (k) => (b.t = (count + k) / total));
    b.t = count / total;
    const open = [c.clone().sub(a).normalize(), Y];
    if (i) open.push(nodes[i - 1].clone().sub(a).normalize());
    joint(b, a, open, X, Y, stones[i], i === 1 ? 1 : 0);
    count += n;
  });
  b.t = 1;
  joint(b, nodes[3], [X, Y], X, Y, stones[0], 0);

  // The fall. Its foot is by the wheel and its top is at the far end of the channel.
  b.out = v(0, 0, 0);
  const x = -0.62;
  const [lipY, clearY] = [H + 0.73, H - 2.37]; // below clearY it hangs in front of everything
  const sheet = (y1, y2, shift) => {
    b.shift = shift;
    const h = y1 - y2;
    b.add('water', `sheet ${h.toFixed(2)}`, () => fallShape(h), new Frame(v(x, (y1 + y2) / 2, 0), Y.clone().negate(), Z), { look: [0, 0.3, 1, 0] });
  };
  const slope = -H / (lipY - clearY);
  sheet(lipY, clearY, [0, slope, 0, -slope * clearY]);
  sheet(clearY, 0.7, [0, 0, 0, 0]);

  // The wheel it turns.
  b.still();
  b.t = 0.15;
  const R = 1.85;
  const hub = v(x + R - 0.05, 0.72 + R, 0);
  waterWheel(b, hub, R, stones[1]);

  // Columns that stand on one channel and hold up another one beside it.
  const hold = (x, z, h, sides) => {
    for (const [dx, dz] of sides) {
      const foot = v(x + dx, 0.5, z + dz);
      const height = h - 1;
      b.t = 0.6;
      b.shift = [0, -h / height, 0, (h / height) * 0.5];
      column(b, new Frame(foot, Y, Z), height, stones[2]);
    }
  };
  const [front, back] = [[0, 0.42], [0, -0.42]];
  hold(-2, 0, 2, [front, back]);
  hold(4, 0, 8, [[0.36, 0.36], [-0.36, 0.36], [0.36, -0.36]]);
  hold(-4, -4, 4, [[0.42, 0], [-0.42, 0]]);
  hold(-4, -6, 2, [[0.42, 0], [-0.42, 0]]);
  b.still();

  // Towers on the two corners.
  for (const [i, node] of [nodes[1], nodes[2]].entries()) {
    b.t = 0.4 + i * 0.3;
    canopy(b, node, stones[i + 1], i);
  }

  const leg = (from, to, depth = natural) => ({ from, to, near: [depth(from), natural(to)] });
  const [start, lip, brink, clear] = [v(-0.38, 0, 0), v(-8.38, 0, -H), v(-0.38, H, 0), v(-0.38, H - 3.1, 0)];
  const path = [leg(start, nodes[1]), leg(nodes[1], nodes[2]), leg(nodes[2], lip), { ...leg(brink, clear, () => natural(lip)), fall: true }, { ...leg(clear, v(-0.38, 0, 0)), fall: true }];
  return finish(b, { path, marbles: { count: 13, size: 0.19, speed: 0.75, lift: 0.8, drift: 0.13 }, paint: [0.055, 0.12, 0.21], colors: ['ruby', 'topaz', 'amethyst', 'emerald'] });
}

/** A rippled sheet, thicker in the middle and narrowing as it drops. */
function fallShape(h) {
  const [rows, columns] = [24, 16];
  const wide = (t) => 0.40 - 0.05 * t;
  const p = (t, s, side) => {
    const a = s * 2 - 1;
    return [-h / 2 + h * t, a * wide(t), side * (0.10 + 0.03 * Math.sin(a * 9)) * Math.sqrt(1 - a * a * 0.98)];
  };
  const outline = (t) => [...Array.from({ length: columns }, (_, i) => p(t, i / columns, 1)), ...Array.from({ length: columns }, (_, i) => p(t, 1 - i / columns, -1))];
  return loft(Array.from({ length: rows + 1 }, (_, i) => outline(i / rows)));
}

/** Skins a row of matching loops. */
function loft(loops) {
  const n = loops[0].length;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(loops.flat(2), 3));
  geometry.setAttribute('wear', new Float32BufferAttribute(new Float32Array(loops.length * n), 1));
  const index = [];
  for (let i = 0; i < loops.length - 1; i++) for (let k = 0; k < n; k++) {
    const [a, b2, c, d] = [i * n + k, i * n + ((k + 1) % n), (i + 1) * n + ((k + 1) % n), (i + 1) * n + k];
    index.push(a, c, b2, a, d, c);
  }
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The open trough along the top of a beam, with water in it. */
function channel(b, a, c, leg, when) {
  const along = c.clone().sub(a).normalize();
  const n = Math.round(c.distanceTo(a));
  const across = along.clone().cross(Y);
  const wall = (at, dir, side) => {
    b.out = side.clone().multiplyScalar(0.6).addScaledVector(Y, 0.4);
    const frame = new Frame(at.clone().addScaledVector(side, 0.5).addScaledVector(Y, 0.72), dir, Y);
    b.metal('paint', 'trough wall', () => box(1.0, 0.4, 0.08), frame, { tint: 0 });
    b.metal('brass', 'trough lip', () => box(1.0, 0.05, 0.14, 0.015), frame.at(0, 0.215));
    const face = Frame.facing(at.clone().addScaledVector(side, 0.54).addScaledVector(Y, 0.72), side, dir);
    rivets(b, face, [[-0.42, -0.1], [-0.42, 0.1], [0, -0.1], [0, 0.1]]);
  };
  for (let i = 0; i <= n; i++) {
    const at = a.clone().addScaledVector(along, i);
    when(i);
    const corner = i === 0 || (i === n && leg < 2);
    if (!corner) for (const s of [1, -1]) wall(at, along, across.clone().multiplyScalar(s));
    else if (i === 0) {
      // The outside of the bend, or the closed end of the first channel.
      wall(at, across, along.clone().negate());
      if (leg === 0) for (const s of [1, -1]) wall(at, along, across.clone().multiplyScalar(s));
      else wall(at, along, across.clone().negate());
    }
    if (i === n && leg < 2) continue;
    b.out = Y.clone().multiplyScalar(0.3);
    b.metal('iron', 'trough floor', () => box(1.0, 0.05, 1.0), new Frame(at.clone().addScaledVector(Y, 0.53), along, Y));
  }
  // One stretch of water, up to the edge of the next channel's.
  const [near, far] = [leg ? -0.47 : -0.46, n + (leg < 2 ? -0.47 : 0.6)];
  b.out = Y.clone().multiplyScalar(0.3);
  b.add('water', `water ${far - near}`, () => box(far - near, 0.1, 0.94, 0.004), new Frame(a.clone().addScaledVector(along, (near + far) / 2).addScaledVector(Y, 0.7), along, Y), { look: [0, 0.1, 0, 0] });
}

function waterWheel(b, hub, R, stone) {
  const spin = [1, 0.42, 0, 0];
  b.out = v(0, 0, 0);
  for (const s of [1, -1]) {
    b.out = Z.clone().multiplyScalar(s * 0.8);
    const face = Frame.facing(hub.clone().addScaledVector(Z, s * 0.33), Z.clone().multiplyScalar(s), X);
    const turning = [1, 0.42 * s, 0, 0];
    b.metal('iron', 'wheel rim', () => ring(R, R - 0.3, 0.07, 72), face, { move: turning });
    b.metal('brass', 'wheel hoop', () => ring(R - 0.28, R - 0.36, 0.1, 72), face, { move: turning });
    b.metal('paint', 'wheel spokes', () => merge(...Array.from({ length: 4 }, (_, i) => {
      const a = (i / 4) * Math.PI;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const [w, l] = [0.055, R - 0.32];
      return prism([[-l * c + w * d, -l * d - w * c], [l * c + w * d, l * d - w * c], [l * c - w * d, l * d + w * c], [-l * c - w * d, -l * d + w * c]], [], 0.06 - i * 0.002);
    }), lathe([[0, -0.06], [0.36, -0.06], [0.36, 0.05], [0.34, 0.07, 1], [0.2, 0.07], [0.18, 0.16, 1], [0, 0.16]], 36)), face, { move: turning, tint: 1 });
    if (s > 0) {
      hubStone(b, face.at(0, 0, 0.28), 0.15, stone, turning);
      const g = wheel(b, face.at(0, 0, 0.1), 34, { rate: 0.42, style: 'holes', kind: 'brass', z: 0.02 });
      const second = meshed(b, g, 13, -0.95, { style: 'solid' });
      meshed(b, second, 20, -2.0, { style: 'spokes', kind: 'copper' });
    }
  }
  b.out = v(0, 0, 0);
  b.metal('steel', 'wheel axle', () => rod(1.35, 0.07), new Frame(hub, Z, X));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.metal('iron', 'bucket', () => lifted(box(0.3, 0.035, 0.6, 0.008), R - 0.16, 0, 0), new Frame(hub, X, Y).turn(a), { move: spin });
  }
  // Legs from the axle down to the channel.
  for (const s of [1, -1]) for (const side of [1, -1]) {
    const from = hub.clone().addScaledVector(Z, s * 0.6);
    const to = v(hub.x + side * 0.95, 0.9, s * 0.6);
    const along = to.clone().sub(from);
    const length = along.length();
    along.normalize();
    b.out = Z.clone().multiplyScalar(s * 0.7);
    b.metal('iron', 'wheel leg', () => box(length + 0.16, 0.11, 0.1), new Frame(from.clone().lerp(to, 0.5), along, Z.clone().cross(along)));
  }
}
function canopy(b, node, stone, tall) {
  b.out = Y.clone();
  const base = 0.94;
  const height = tall ? 0.95 : 0.7;
  for (const x of [-0.46, 0.46]) for (const z of [-0.46, 0.46]) {
    b.metal('brass', `post ${height}`, () => rod(height, 0.055, 14), new Frame(node.clone().add(v(x, base + height / 2, z)), Y, Z));
  }
  const at = (y) => Frame.facing(node.clone().addScaledVector(Y, base + height + y), Y, X);
  b.metal('iron', 'canopy', () => prism(square(0.62), [], 0.12, 0.02), at(0.06));
  b.metal('paint', 'roof', () => lathe([[0, 0], [0.6, 0], [0.6, 0.06], [0.56, 0.09, 1], [0.4, 0.17], [0.3, 0.3], [0.26, 0.42], [0.3, 0.44], [0.3, 0.5, 1], [0, 0.5]], 40), at(0.12), { tint: 1 });
  for (const n of [X, Z]) {
    b.out = n.clone();
    rivets(b, Frame.facing(node.clone().addScaledVector(Y, base + height + 0.06).addScaledVector(n, 0.62), n, Y.clone().cross(n)), [[-0.5, 0], [-0.25, 0], [0, 0], [0.25, 0], [0.5, 0]]);
  }
  b.out = Y.clone().multiplyScalar(1.4);
  gyroscope(b, new Frame(node.clone().addScaledVector(Y, base + height + 1.28), X, Y), 0.62, stone);
}
const square = (s) => [[s, s], [-s, s], [-s, -s], [s, -s]];

// ------------------------------------------------------------------- Crate
function crate() {
  const L = 7;
  const view = v(0.62, 0.72, 1.18).normalize();
  const b = new Builder(view, randomizer(41));
  const h = L / 2;
  const stones = ['ruby', 'emerald', 'amethyst', 'topaz'];
  const right = Y.clone().cross(view).normalize();
  const up = view.clone().cross(right);
  const flat = (p) => [p.dot(right), p.dot(up)];
  const beams = [];
  [X, Y, Z].forEach((along, i) => {
    const [p, q] = [[Y, Z], [Z, X], [X, Y]][i];
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const a = v(0, 0, 0).addScaledVector(p, s * h).addScaledVector(q, t * h).addScaledVector(along, -h);
      beams.push({ a, c: a.clone().addScaledVector(along, L), along, axis: i, bumps: [] });
    }
  });
  // Wherever an upright passes behind a level beam, bring it to the front instead.
  for (const post of beams.filter((x) => x.axis === 1)) for (const level of beams.filter((x) => x.axis !== 1)) {
    const [p, q, r, s] = [post.a, post.c, level.a, level.c].map(flat);
    const cross = (m, n) => m[0] * n[1] - m[1] * n[0];
    const [d1, d2, d3] = [[q[0] - p[0], q[1] - p[1]], [s[0] - r[0], s[1] - r[1]], [r[0] - p[0], r[1] - p[1]]];
    const k = cross(d1, d2);
    const [t, u] = [cross(d3, d2) / k, cross(d3, d1) / k];
    if (t < 0.12 || t > 0.88 || u < 0.12 || u > 0.88) continue;
    const gap = b.depth(level.a.clone().lerp(level.c, u)) - b.depth(post.a.clone().lerp(post.c, t));
    if (gap < 0) continue;
    post.bumps.push({ at: t * L, by: (gap + 1.9) / 2 });
    level.bumps.push({ at: u * L, by: -(gap + 1.9) / 2 });
  }
  beams.forEach(({ a, c, along, bumps }, n) => {
    const base = (i) => b.depth(a.clone().addScaledVector(along, i));
    const hat = (x, center) => 1 - Math.max(0, Math.abs(x - center) - 0.3) / ((x < center ? center - 0.5 : L - 0.5 - center) - 0.3);
    // Long fittings would cut the corner where a beam bends.
    const modules = seenSides(along, view).map(() => plan(b, L - 1, bumps.length ? 1 : 3));
    beams[n].depthAt = (i) => {
      // Nodes only, so each cell slides evenly and neighbours meet.
      const j = Math.floor(i + 0.5) - 0.5;
      const f = i - j;
      const at = (x) => bumps.reduce((sum, { at: center, by }) => sum + by * hat(x, center) * (x <= 0.5 || x >= L - 0.5 ? 0 : 1), 0);
      return base(i) + at(j) * (1 - f) + at(j + 1) * f;
    };
    beam(b, a, c, { depths: beams[n].depthAt, modules, stones: [stones[n % 4], stones[(n + 1) % 4]], from: n / 12, to: (n + 1) / 12 });
  });
  b.still();
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    b.t = (x + y * 2 + z * 3 + 6) / 12;
    joint(b, v(x * h, y * h, z * h), [X.clone().multiplyScalar(-x), Y.clone().multiplyScalar(-y), Z.clone().multiplyScalar(-z)], X, Y, stones[(x + y * 2 + z + 4) % 4]);
  }
  b.t = 0.5;
  gyroscope(b, new Frame(v(0, 0, 0), X, Y), 1.55, 'diamond');
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) if (x * y * z > 0) shaft(b, v(x, y, z).multiplyScalar(h - 0.5), v(0, 0, 0), 0.62);
  const loop = [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1], [-1, -1, 1]].map((p) => v(...p).multiplyScalar(h));
  const path = loop.slice(1).map((to, i) => {
    const from = loop[i];
    const ahead = beams.find(({ a, c }) => a.equals(from) && c.equals(to));
    const behind = beams.find(({ a, c }) => a.equals(to) && c.equals(from));
    return { from, to, near: (t) => (ahead ? ahead.depthAt(t * L) : behind.depthAt((1 - t) * L)) };
  });
  return finish(b, { path, marbles: { count: 42, size: 0.2, speed: 0.55 }, paint: [0.085, 0.135, 0.075], colors: ['ruby', 'emerald', 'topaz', 'amethyst'] });
}

// ------------------------------------------------------------------ Moebius
function moebius() {
  const COUNT = 17; // an odd ring of gears would jam on any ordinary band
  const TEETH = 35;
  const R = (TEETH * 0.042) / 2 / Math.sin(Math.PI / COUNT);
  const W = 1.06;
  const b = new Builder(ISO, randomizer(77));
  b.still();
  const stones = ['ruby', 'topaz', 'emerald', 'aquamarine', 'sapphire', 'amethyst'];
  const at = (angle, w = 0) => {
    const e = v(Math.cos(angle), 0, Math.sin(angle));
    const wide = e.clone().multiplyScalar(Math.cos(angle / 2)).addScaledVector(Y, Math.sin(angle / 2));
    const along = v(-Math.sin(angle), 0, Math.cos(angle));
    return new Frame(e.multiplyScalar(R).addScaledVector(wide, w), along, wide);
  };
  for (let i = 0; i < COUNT; i++) {
    const angle = (i / COUNT) * Math.PI * 2;
    const f = at(angle);
    b.t = i / COUNT;
    b.out = f.z.clone().multiplyScalar(0.8);
    const kind = ['iron', 'brass', 'iron', 'copper'][i % 4];
    const stone = stones[i % stones.length];
    const rate = i % 2 ? -0.5 : 0.5;
    wheel(b, f, TEETH, { rate, style: i % 2 ? 'holes' : 'spokes', kind, thick: 0.13, stone });
    // The other side of the same gear.
    const back = new Frame(f.o, f.x.clone().negate(), f.y, f.z.clone().negate());
    hubStone(b, back.at(0, 0, 0.104), 0.13, stones[(i + 3) % stones.length], [1, -rate, 0, 0]);
    // Every other gear is under glass.
    if (i % 2) for (const s of [1, -1]) {
      b.out = f.z.clone().multiplyScalar(s * 1.6);
      const cover = Frame.facing(f.point(0, 0, s * 0.255), f.z.clone().multiplyScalar(s), f.x);
      b.pane('gear cover', () => box(1.2, W * 2 - 0.12, 0.03, 0.01), cover);
      for (const y of [-0.93, 0.93]) for (const x of [-0.5, 0, 0.5]) b.metal('brass', 'clip', () => box(0.09, 0.16, 0.05, 0.012), cover.at(x, y));
    }
    // Bridges across the band, where two gears meet.
    const between = at(angle + Math.PI / COUNT);
    for (const s of [1, -1]) {
      b.out = f.z.clone().multiplyScalar(s * 1.2);
      b.metal('paint', 'bridge', () => box(0.13, W * 2 - 0.1, 0.05), between.at(0, 0, s * 0.17), { tint: 1 });
    }
  }
  const SEGMENTS = 68;
  for (let i = 0; i < SEGMENTS; i++) {
    const angle = (i / SEGMENTS) * Math.PI * 2;
    const f = at(angle);
    b.t = i / SEGMENTS;
    for (const s of [1, -1]) {
      const [p, q] = [at(angle - Math.PI / SEGMENTS, s * W), at(angle + Math.PI / SEGMENTS, s * W)];
      const along = q.o.clone().sub(p.o);
      const length = Math.round((along.length() + 0.03) * 20) / 20;
      along.normalize();
      const y = f.y.clone().addScaledVector(along, -f.y.dot(along)).normalize();
      const rail = new Frame(p.o.clone().lerp(q.o, 0.5), along, y);
      b.out = f.y.clone().multiplyScalar(s * 0.7);
      for (const z of [1, -1]) b.metal('iron', `band rail ${length}`, () => box(length, 0.17, 0.09, 0.014), rail.at(0, 0, z * 0.19));
      const edge = rail.at(0, s * -0.05);
      b.metal('paint', `band edge ${length}`, () => box(length, 0.06, 0.3, 0.01), edge, { cover: 1 });
      b.pane(`band edge ${length}`, () => box(length, 0.06, 0.3, 0.01), edge, { cover: 1 });
      if (i % 2) for (const z of [1, -1]) {
        const face = Frame.facing(rail.point(0, 0, z * 0.235), rail.z.clone().multiplyScalar(z), along);
        bolts(b, face, [[0, 0]], 'brass');
      }
    }
  }
  const PIECES = 160;
  const path = Array.from({ length: PIECES }, (_, i) => {
    const [p, q] = [i, i + 1].map((k) => at((k / PIECES) * Math.PI * 4, W + 0.08 + 0.16).o);
    return { from: p, to: q, near: [b.depth(p), b.depth(q)] };
  });
  return finish(b, { path, marbles: { count: 36, size: 0.16, speed: 0.6 }, free: true, paint: [0.03, 0.13, 0.19], colors: ['aquamarine', 'ruby', 'topaz', 'sapphire', 'emerald'] });
}

/** Measures the machine and hands it over. */
function finish(b, options) {
  const right = Y.clone().cross(b.view).normalize();
  const up = b.view.clone().cross(right).normalize();
  const low = v(Infinity, Infinity, Infinity);
  const high = low.clone().negate();
  const [left, top] = [[Infinity, -Infinity], [Infinity, -Infinity]];
  const groups = b.build();
  for (const { geometry } of groups) {
    const { array } = geometry.userData.buffer;
    for (let i = 0; i < array.length; i += STRIDE) {
      const p = v(array[i + 3], array[i + 7], array[i + 11]);
      low.min(p);
      high.max(p);
      for (const [range, axis] of [[left, right], [top, up]]) {
        range[0] = Math.min(range[0], p.dot(axis));
        range[1] = Math.max(range[1], p.dot(axis));
      }
    }
  }
  const center = low.clone().add(high).multiplyScalar(0.5);
  const bounds = {
    center, radius: high.distanceTo(low) / 2 + 1,
    // The middle of the picture, at the depth of the middle of the machine.
    aim: right.clone().multiplyScalar((left[0] + left[1]) / 2).addScaledVector(up, (top[0] + top[1]) / 2).addScaledVector(b.view, b.depth(center)),
    width: left[1] - left[0] + 1.1, height: top[1] - top[0] + 1.1,
  };
  return { view: b.view, groups, gems: b.gems, bounds, free: false, repeat: null, ...options };
}

export const SHAPES = [
  { name: 'Triangle', build: triangle },
  { name: 'Stairs', build: stairs },
  { name: 'Waterfall', build: waterfall },
  { name: 'Crate', build: crate },
  { name: 'Möbius', build: moebius },
];
