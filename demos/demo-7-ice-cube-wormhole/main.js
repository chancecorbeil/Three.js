import { PerspectiveCamera, Raycaster, Vector2, Vector3, WebGLRenderer } from 'three';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { Journey } from './journey.js';
import { deepest, lightest, PALETTES } from './palettes.js';
import { Path, RADIUS } from './path.js';
import { PATTERNS } from './patterns.js';
import { WormholeRenderer } from './render.js';
import { RIPPLES } from './wormhole.js';

const canvas = document.querySelector('#view');
const message = document.querySelector('#message');
const panel = document.querySelector('#panel');
const FLOW = 0.35; // how much of the fall the patterns drift along with, so they do not flicker past

function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Float render targets are not supported');
  renderer.extensions.get('OES_texture_float_linear');
  const path = new Path();
  const picture = new WormholeRenderer(renderer, path);
  const { uniforms, ice } = picture;
  const journey = new Journey();
  const camera = new PerspectiveCamera(70, 1, 0.05, 200);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const state = { s: 40, time: 0, alive: 0, lively: 1, drift: 0, spin: 0, pace: 3, yaw: 0, pitch: 0, zoom: 1, idle: 9, bank: 0, melting: 1, falling: 3, turns: 1, bend: 1, fold: false };
  const ripples = uniforms.uRipples.value;
  let latest = 0;

  /** A ring that spreads over the walls, mirrored like everything on them. */
  const ripple = (around, ahead, strength) => {
    const n = uniforms.uMirrors.value;
    const across = ((around + uniforms.uTwist.value * ahead + uniforms.uSpin.value + 0.6 * Math.sin((state.s + ahead) * 0.19 - state.alive * 0.65)) * n) / Math.PI;
    const x = Math.abs((((across + 1) % 2) + 2) % 2 - 1);
    latest = (latest + 1) % RIPPLES;
    ripples[latest].set(x, ahead, 0, strength);
  };
  // Drops land all the time, so only let a splash replace a ring that has faded.
  ice.onSplash = (around, ahead, strength) => {
    const oldest = ripples[(latest + 1) % RIPPLES];
    if (ahead > 0.5 && (oldest.w === 0 || oldest.z > 1.6)) ripple(around, ahead, strength * 0.45);
  };

  bindPanel(state, journey, ice, uniforms);
  const spot = path.at.bind(path);
  const ray = new Raycaster();
  const tap = (x, y) => {
    const at = new Vector2((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2);
    ray.setFromCamera(at, camera);
    const cube = ice.hit(ray.ray);
    if (cube) return ice.shatter(cube);
    // Follow the line of sight until it reaches a wall.
    const p = new Vector3();
    let ahead = 0;
    for (let t = 0; t < 60; t += 0.1) {
      p.copy(camera.position).addScaledVector(ray.ray.direction, t);
      const here = spot(ahead);
      p.sub(here.place);
      ahead += p.dot(here.along);
      const [right, up] = [p.dot(here.right), p.dot(here.up)];
      if (Math.hypot(right, up) > RADIUS) return ripple(Math.atan2(up, right), ahead, 1.6);
    }
  };
  const hands = bindPointers(state, tap, () => {
    const cube = ice.cubes.findLast((c) => !c.chip && c.z < 14);
    if (cube) ice.shatter(cube);
  });

  const resolution = new AdaptiveResolution();
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * resolution.scale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    picture.resize(canvas.width, canvas.height);
  };

  const aim = new Vector3();
  const ahead = spot(0);
  const advance = (step) => {
    const still = calm.matches;
    hands.update(step);
    state.time += step * (still ? 0.3 : 1);
    state.alive += step * state.lively * 1.6 * (still ? 0.25 : 1);
    state.pace += (state.falling * (still ? 0.25 : 1) - state.pace) * Math.min(1, step * 1.5);
    state.bend += (state.turns - state.bend) * Math.min(1, step * 1.2);
    const fallen = state.pace * step;
    state.s += fallen;
    state.drift += fallen * (1 - FLOW);
    state.spin += step * (still ? 0.01 : 0.07 * state.lively) + fallen * uniforms.uTwist.value;
    journey.update(step, fallen * (1 - FLOW));
    path.update(state.s, state.bend);
    ice.update(step, state.time, state.melting, state.pace);
    for (const r of ripples) {
      if (r.w <= 0) continue;
      r.z += step;
      r.y -= fallen * (1 - FLOW);
      if (r.z > 4) r.w = 0;
    }

    // Look a little way down the hole, leaning into the bends.
    state.idle += step;
    if (state.idle > 6) {
      state.yaw = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw));
      state.yaw *= Math.exp(-step * 1.1);
      state.pitch *= Math.exp(-step * 1.1);
    }
    spot(5.5, ahead);
    const here = spot(0);
    const [near] = path.heading(state.s);
    const [later] = path.heading(state.s + 8);
    state.bank += ((still ? 0 : (later - near) * 0.42) - state.bank) * Math.min(1, step * 1.5);
    aim.copy(ahead.place).normalize();
    const right = new Vector3().crossVectors(aim, here.up).normalize();
    aim.applyAxisAngle(right, state.pitch).applyAxisAngle(here.up, state.yaw);
    const up = new Vector3().crossVectors(new Vector3().crossVectors(aim, here.up), aim).normalize();
    if (state.idle < 99) up.applyAxisAngle(aim, state.bank);
    camera.position.set(0, 0, 0);
    camera.up.copy(up);
    camera.lookAt(aim);
    // Keep the same amount of the hole in view in tall and narrow windows.
    const half = Math.tan((33 * Math.PI) / 180) / state.zoom;
    camera.fov = (2 * Math.atan(half * Math.max(1, 0.8 / camera.aspect)) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    ice.place(path, camera);
  };

  uniforms.uGlow.value.copy(lightest[0]);
  uniforms.uDepths.value.copy(deepest[0]);
  const draw = () => {
    const n = uniforms.uMirrors.value;
    uniforms.uS.value = state.s;
    uniforms.uTime.value = state.time;
    uniforms.uAlive.value = state.alive;
    uniforms.uSpin.value = state.spin % (Math.PI * 2);
    uniforms.uDrift.value = (state.drift * n) / (RADIUS * Math.PI);
    journey.write(uniforms.uFronts.value, uniforms.uShow.value);
    // The depths take on the colours of the walls around the viewer.
    const settle = (to, from) => to.lerp(from[journey.here.colors], 0.02);
    settle(uniforms.uGlow.value, lightest);
    settle(uniforms.uDepths.value, deepest);
    uniforms.uMiddle.value.copy(spot(4.5).place);
    uniforms.uLamps.value.setFromMatrix4(camera.matrixWorld);
    uniforms.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / canvas.height;
    picture.last.mesh.material.uniforms.uFold.value = state.fold ? 1 : 0;
    picture.last.mesh.material.uniforms.uTurn.value = state.time * 0.06;
    picture.render(camera);
  };

  ice.fill();
  // Let the first cubes start dripping before anyone sees them.
  path.update(state.s, 1);
  for (let i = 0; i < 90; i++) ice.update(1 / 30, i / 30, 1, 3);
  resize();
  let resized = false;
  new ResizeObserver(() => (resized = true)).observe(canvas);
  message.hidden = true;
  panel.hidden = false;
  panel.open = innerWidth > 640;
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    if (resized) resolution.reset();
    // Resizing blanks the canvas, so do it just before drawing.
    if (resolution.frame(elapsed) || resized) resize();
    resized = false;
    // After a pause, carry on rather than catch up.
    advance(Math.min(Math.max(elapsed, 0), 0.05));
    draw();
  });
  if (import.meta.env.DEV) window.demo = { renderer, state, journey, ice, path, picture, uniforms, camera, advance, draw, resize, tap, ripple };
}

function bindPanel(state, journey, ice, uniforms) {
  const pick = (id, names, act) => {
    const select = document.querySelector(`#${id}`);
    names.forEach((name, i) => select.add(new Option(name, i)));
    const read = () => act(Number(select.value));
    select.addEventListener('change', read);
    read();
  };
  pick('pattern', PATTERNS, (i) => { journey.pattern = i; journey.choose(); });
  pick('colors', PALETTES.map(([name]) => name), (i) => { journey.colors = i; journey.choose(); });
  const slide = (id, act) => {
    const input = document.querySelector(`#${id}`);
    const read = () => act(input.valueAsNumber);
    input.addEventListener('input', read);
    read();
  };
  slide('cubes', (value) => (ice.wanted = value));
  slide('melting', (value) => (state.melting = value));
  slide('falling', (value) => (state.falling = value));
  slide('lively', (value) => (state.lively = value));
  slide('turns', (value) => (state.turns = value));
  slide('mirrors', (value) => (uniforms.uMirrors.value = value));
  const fold = document.querySelector('#fold');
  fold.addEventListener('change', () => (state.fold = fold.checked));
  state.fold = fold.checked;
  document.querySelector('#controls').addEventListener('submit', (e) => e.preventDefault());
}

/** Dragging, pinching, scrolling, clicking and keys. */
function bindPointers(state, tap, enter) {
  const fingers = new Map();
  const keys = new Set();
  let moved = 0;
  const look = (dx, dy) => {
    state.idle = 0;
    state.yaw += dx; // all the way round
    state.pitch = Math.min(1.2, Math.max(-1.2, state.pitch + dy));
  };
  const zoom = (by) => (state.zoom = Math.min(3.2, Math.max(0.65, state.zoom * by)));
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = fingers.size > 1 ? 99 : 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y];
    const before = fingers.size === 2 ? gap() : 0;
    Object.assign(finger, { x: e.clientX, y: e.clientY });
    if (before) {
      zoom(gap() / Math.max(before, 1));
      return;
    }
    moved += Math.hypot(dx, dy);
    if (moved > 5) look(dx * 0.004, dy * 0.004);
  });
  const lift = (e) => {
    const finger = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (finger && e.type === 'pointerup' && moved <= 5) tap(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0015)));
  }, { passive: false });
  const used = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'];
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) enter();
    } else if (used.includes(e.key)) keys.add(e.key);
    else return;
    e.preventDefault();
  });
  canvas.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('blur', () => keys.clear());
  return {
    update(step) {
      if (fingers.size) state.idle = 0;
      if (!keys.size) return;
      const has = (key) => (keys.has(key) ? 1 : 0);
      const [x, y] = [has('ArrowLeft') - has('ArrowRight'), has('ArrowUp') - has('ArrowDown')];
      if (x || y) look(x * step * 1.2, y * step * 1.2);
      zoom(Math.exp((Math.max(has('+'), has('=')) - has('-')) * step));
    },
  };
}

try {
  start();
} catch (error) {
  console.error(error);
  message.textContent = 'This demo could not start. It needs a recent browser with WebGL 2.';
  message.setAttribute('role', 'alert');
}
