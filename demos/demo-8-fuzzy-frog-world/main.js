import { Plane, Raycaster, Scene, Sphere, Vector2, Vector3, WebGLRenderer } from 'three';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { Fluff, Tongue } from './bits.js';
import { Watcher } from './camera.js';
import { createCat } from './cat.js';
import { hatchery } from './frog.js';
import { growWorld, Trodden } from './fur.js';
import { hangFog, Picture } from './render.js';
import { Story } from './story.js';
import { common } from './world-glsl.js';

const canvas = document.querySelector('#view');
const message = document.querySelector('#message');
const panel = document.querySelector('#controls');

async function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Float render targets are not supported');
  const [cat, hatch] = await Promise.all([createCat(), hatchery()]);
  const world = growWorld();
  const [tongue, fluff, trodden] = [new Tongue(), new Fluff(), new Trodden()];
  const story = new Story(hatch, cat, tongue, fluff, trodden);
  const watcher = new Watcher();
  const { camera } = watcher;
  const scene = new Scene();
  scene.add(cat.group, ...story.frogs.map(({ group }) => group), tongue.mesh, world.group, hangFog(), fluff.mesh);
  const picture = new Picture(renderer, scene);

  bindPanel(story, world);
  const hands = bindPointers(watcher, (x, y) => {
    const caster = new Raycaster();
    caster.setFromCamera(new Vector2((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2), camera);
    const { ray } = caster;
    const ball = new Sphere();
    const spot = new Vector3();
    const hits = [];
    const test = (place, high, size, act) => {
      ball.center.copy(place).setY(place.y + high);
      ball.radius = size;
      if (ray.intersectSphere(ball, spot)) hits.push([spot.distanceTo(camera.position), act]);
    };
    for (const frog of story.frogs) if (frog.group.visible) test(frog.place, frog.size * 0.35 + frog.air, frog.size * 0.5, () => story.feed(frog));
    if (cat.group.visible) test(cat.place, 0.45, 0.72, () => story.stroke());
    if (hits.length) hits.sort((a, b) => a[0] - b[0])[0][1]();
    else if (ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -0.1), spot)) story.call(spot.x, spot.z);
  }, () => story.feed());

  const resolution = new AdaptiveResolution();
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * resolution.scale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    picture.resize(canvas.width, canvas.height);
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const advance = (step) => {
    hands.update(step);
    common.uTime.value += step;
    story.view = watcher.yaw;
    story.update(step);
    fluff.update(step, common.uTime.value);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    watcher.update(step, story, common.uTime.value, { still: calm.matches, panel: w > 640 ? [Math.min(0.06, 90 / w), 0] : [0, (panel.offsetHeight / h) * 0.42] });
    trodden.render(renderer, step);
  };
  const draw = () => {
    common.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / canvas.height;
    common.uClear.value = Math.max(2, watcher.focus * 0.9);
    picture.render(camera, watcher.focus);
  };

  resize();
  let resized = false;
  new ResizeObserver(() => (resized = true)).observe(canvas);
  message.hidden = true;
  panel.hidden = false;
  let last = performance.now();
  let slowest = 0; // seconds spent at the lowest resolution and still slow
  let share = 1; // of the hairs drawn
  const loop = (now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    if (resized) resolution.reset();
    // Resizing blanks the canvas, so do it just before drawing.
    if (resolution.frame(elapsed) || resized) resize();
    resized = false;
    // If fewer pixels did not help enough, draw fewer hairs.
    if (resolution.settled && elapsed < 0.4) slowest = elapsed > 1 / 40 ? slowest + elapsed : Math.max(0, slowest - elapsed);
    if (slowest > 2 && share > 0.4) {
      share *= 0.75;
      slowest = 0;
      world.thin(share);
      story.thin(share);
    }
    // After a pause, carry on rather than catch up.
    advance(Math.min(Math.max(elapsed, 0), 0.05));
    draw();
  };
  renderer.setAnimationLoop(loop);
  if (import.meta.env.DEV) window.demo = { renderer, story, cat, watcher, world, picture, common, camera, advance, draw, resize };
}

function bindPanel(story, world) {
  const slider = (id, act) => {
    const input = document.querySelector(`#${id}`);
    input.addEventListener('input', () => act(input.valueAsNumber));
    act(input.valueAsNumber);
  };
  slider('frogs', (value) => (story.wanted = value));
  slider('appetite', (value) => (story.appetite = value));
  slider('fur', (value) => (world.long = value));
  slider('fog', (value) => (common.uMilk.value = value));
  document.querySelector('#feed').addEventListener('click', () => story.feed());
  document.querySelector('#again').addEventListener('click', () => story.restart());
  panel.addEventListener('submit', (e) => e.preventDefault());
}

/** Dragging, pinching, scrolling, clicking and keys. */
function bindPointers(watcher, tap, next) {
  const fingers = new Map();
  const keys = new Set();
  let moved = 0;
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
      watcher.scale(before / Math.max(gap(), 1));
      return;
    }
    moved += Math.hypot(dx, dy);
    if (moved > 5) watcher.turn(dx * 0.005, dy * 0.004);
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
    watcher.scale(Math.exp(e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0015)));
  }, { passive: false });
  const used = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'];
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') next();
    else if (used.includes(e.key)) keys.add(e.key);
    else return;
    e.preventDefault();
  });
  canvas.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('blur', () => keys.clear());
  return {
    update(step) {
      if (!keys.size) return;
      const has = (key) => (keys.has(key) ? 1 : 0);
      watcher.turn((has('ArrowRight') - has('ArrowLeft')) * step, (has('ArrowDown') - has('ArrowUp')) * step * 0.8);
      watcher.scale(Math.exp((has('-') - Math.max(has('+'), has('='))) * step));
    },
  };
}

start().catch((error) => {
  console.error(error);
  message.textContent = 'This demo could not start. It needs a recent browser with WebGL 2.';
  message.setAttribute('role', 'alert');
  message.hidden = false;
  panel.hidden = true;
});
