import { Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { randomizer } from '../../shared/random.js';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { Follower } from './camera.js';
import { growDandelions } from './dandelions.js';
import { createFairy } from './fairy.js';
import { Fireflies } from './fireflies.js';
import { Flight, RADIUS, smooth } from './flight.js';
import { blend, CHESTS } from './gems.js';
import { growMeadow } from './meadow.js';
import { common } from './night-glsl.js';
import { groundLight, SHAPES } from './patterns.js';
import { NightRenderer } from './render.js';
import { paintSky, scatterStars } from './sky.js';
import { Story } from './story.js';

const canvas = document.querySelector('#view');
const message = document.querySelector('#message');
const panel = document.querySelector('#controls');
/** The big blowballs: x, z, height. */
const PLACES = [[0.1, 0.1, 1.42], [1.75, -1.15, 1.32], [-1.7, -1.0, 1.5], [1.25, 0.75, 1.2], [-1.3, 0.85, 1.28], [2.9, 0.1, 1.45], [-2.9, 0.2, 1.36]];
const SLOW = 0.22;

/** Smaller dandelions, kept clear of the big ones. */
function scatter() {
  const random = randomizer(5);
  const some = (count, near, far, low, high) => {
    const plants = [];
    while (plants.length < count) {
      const [a, r] = [random() * 6.283, near + (far - near) * Math.sqrt(random())];
      const [x, z] = [r * Math.cos(a), r * Math.sin(a)];
      const tall = low + random() * (high - low);
      if (PLACES.some(([p, q]) => Math.hypot(p - x, q - z) < 0.6) || (z > 1.4 && tall > 0.85)) continue;
      plants.push([x, z, tall, random()]);
    }
    return plants;
  };
  return { clocks: some(62, 1.8, 12.8, 0.65, 1.35), flowers: some(34, 1.1, 9, 0.4, 0.95) };
}

async function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Float render targets are not supported');
  const fairy = await createFairy(renderer);
  const { clocks, flowers } = scatter();
  const flight = new Flight(PLACES);
  const dandelions = growDandelions(flight, clocks, flowers);
  const flies = new Fireflies();
  const story = new Story(fairy, flight);
  const follower = new Follower();
  const { camera } = follower;

  const behind = new Scene();
  behind.add(paintSky(renderer), growMeadow(clocks, flowers), dandelions.rooted);
  const front = new Scene();
  front.add(fairy.solid, dandelions.solid, flies.solid, scatterStars(), dandelions.fluff, fairy.wings, dandelions.soft, flies.halos);
  const picture = new NightRenderer(renderer, { behind, front, pools: [groundLight(), dandelions.pools, flies.pools] });

  const state = { slow: false, pace: 1 };
  bindPanel(flight, flies, story, state);
  const hands = bindPointers(follower, (x, y) => {
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2), camera);
    const hit = flight.clocks
      .filter(({ head }) => ray.ray.distanceToPoint(head) < RADIUS * 1.15)
      .sort((a, b) => a.head.distanceTo(camera.position) - b.head.distanceTo(camera.position));
    hit.find((clock) => story.visit(clock));
  }, () => story.another());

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
  const light = (i, place, color, reach) => {
    common.uLamps.value[i].set(place.x, place.y, place.z, reach);
    common.uLampColors.value[i].copy(color);
  };
  const [spot, color] = [new Vector3(), new Vector3()];
  const advance = (elapsed) => {
    hands.update(elapsed);
    state.pace += ((state.slow ? SLOW : 1) - state.pace) * (1 - Math.exp(-elapsed * 4));
    const step = elapsed * state.pace;
    common.uTime.value += step;
    const time = common.uTime.value;
    // Colours of the moment follow the stones last blown.
    common.uTints.value.forEach((tint, i) => tint.lerp(color.fromArray(blend(flight.theme, i / 5 + time * 0.004)), 1 - Math.exp(-step * 0.9)));
    const lately = flight.show ? flight.show.t : 99;
    common.uSurge.value = smooth(0.3, 2.5, lately) * smooth(14, 8, lately);
    story.update(step);
    flight.update(step, time, story.breath);
    flies.update(step, story.place);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const beside = w > 640;
    follower.update(elapsed, story, flight, time, { still: calm.matches, panel: beside ? [Math.min(0.09, 110 / w), 0] : [0, panel.offsetHeight / h * 0.42] });

    light(0, flight.cloud.place, flight.cloud.color, 1.1);
    light(1, flight.near.place, flight.near.color, 0.9);
    for (let i = 0; i < 3; i++) {
      const o = flies.nearest[i];
      if (o === undefined) color.set(0, 0, 0);
      else {
        spot.fromArray(flies.data, o);
        color.fromArray(flies.data, o + 8).multiplyScalar(flies.data[o + 3] * 1.1);
      }
      light(2 + i, spot, color, 0.5);
    }
    // The fairy gives off a little warmth.
    fairy.rig.point('head', [0.10, 0.80, 0.42], spot);
    light(5, spot, color.set(0.50, 0.37, 0.25), 0.55);
  };
  const draw = () => {
    common.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / canvas.height;
    common.uFocus.value = follower.focus;
    picture.render(camera);
  };

  resize();
  let resized = false;
  new ResizeObserver(() => (resized = true)).observe(canvas);
  message.hidden = true;
  panel.hidden = false;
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
  if (import.meta.env.DEV) window.demo = { renderer, story, flight, flies, follower, fairy, picture, common, state, camera, advance, draw, resize };
}

function bindPanel(flight, flies, story, state) {
  const box = document.querySelector('#gems');
  CHESTS.forEach(([name, , color], i) => {
    const label = document.createElement('label');
    label.className = 'choice';
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'gems', checked: i === 0 });
    const dot = document.createElement('i');
    if (color) dot.style.background = `conic-gradient(${[...color, color[0]].join(', ')})`;
    const text = document.createElement('span');
    text.append(dot, name);
    label.append(input, text);
    input.addEventListener('change', () => (flight.chest = i));
    box.append(label);
  });
  const shapes = document.querySelector('#shapes');
  SHAPES.forEach(([name], i) => shapes.add(new Option(name, i)));
  shapes.addEventListener('change', () => (flight.shape = Number(shapes.value)));
  const slider = (id, act) => {
    const input = document.querySelector(`#${id}`);
    input.addEventListener('input', () => act(input.valueAsNumber));
    act(input.valueAsNumber);
  };
  slider('fireflies', (value) => (flies.shown = value));
  slider('wind', (value) => (common.uGust.value = value));
  const slow = document.querySelector('#slow');
  slow.addEventListener('change', () => (state.slow = slow.checked));
  state.slow = slow.checked;
  document.querySelector('#next').addEventListener('click', () => story.another());
  panel.addEventListener('submit', (e) => e.preventDefault());
}

/** Dragging, pinching, scrolling, clicking and keys. */
function bindPointers(follower, tap, next) {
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
      follower.scale(before / Math.max(gap(), 1));
      return;
    }
    moved += Math.hypot(dx, dy);
    if (moved > 5) follower.turn(dx * 0.005, dy * 0.004);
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
    follower.scale(Math.exp(e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0015)));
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
      follower.turn((has('ArrowRight') - has('ArrowLeft')) * step, (has('ArrowDown') - has('ArrowUp')) * step * 0.8);
      follower.scale(Math.exp((has('-') - Math.max(has('+'), has('='))) * step));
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
