import { PerspectiveCamera, Vector2, Vector3, WebGLRenderer } from 'three';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { SnakeRenderer } from './render.js';
import { PATTERN_CHOICES, Skins } from './skins.js';
import { SLITHERS } from './slithers.js';
import { MAX_SNAKES, Weave } from './weave.js';

const VIEW = 6.2; // units across the shorter way on a wide screen
const NARROW_VIEW = 4.4; // and on a tall one
const MAX_TILT = 0.24; // radians
const MAX_ZOOM = 3;
const TOP = 0.75; // nothing rises above this
const canvas = document.querySelector('#view');

function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    throw new Error('Float render targets are not supported');
  }
  const seed = Math.floor(Math.random() * 1e6);
  const skins = new Skins(seed);
  const weave = new Weave(seed);
  const view = new SnakeRenderer(renderer, skins);

  const camera = new PerspectiveCamera(30, 1, 0.5, 60);
  const look = { tilt: new Vector2(), wanted: new Vector2(), zoom: 1 };
  const placeCamera = (tilt, zoom) => {
    const shown = camera.aspect >= 1 ? VIEW : NARROW_VIEW / camera.aspect;
    const distance = shown / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const down = Math.cos(tilt.x) * Math.cos(tilt.y);
    camera.position.set(Math.sin(tilt.x) * Math.cos(tilt.y), Math.sin(tilt.y), down).multiplyScalar(distance / zoom);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
  };

  /** Half the width and height of everything the camera could see at any tilt. */
  const visibleArea = () => {
    const half = new Vector2();
    const ray = new Vector3();
    for (const tx of [-1, 0, 1]) {
      for (const ty of [-1, 0, 1]) {
        placeCamera(new Vector2(tx, ty).multiplyScalar(MAX_TILT), 1);
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ray.set(x, y, 0.5).unproject(camera).sub(camera.position);
          for (const height of [-TOP, 0]) {
            const reach = (height - camera.position.z) / ray.z;
            half.x = Math.max(half.x, Math.abs(camera.position.x + ray.x * reach));
            half.y = Math.max(half.y, Math.abs(camera.position.y + ray.y * reach));
          }
        }
      }
    }
    return half;
  };

  const controls = bindControls({
    quantity: (value) => weave.setQuantity(value),
    pattern(value) {
      skins.choice = value;
      skins.write();
    },
    scales: (value) => (view.uniforms.uScales.value = value),
    slither: (value) => (weave.slither = value),
  });
  document.querySelector('#new').addEventListener('click', () => skins.reroll(Math.floor(Math.random() * 1e6)));

  const resolution = new AdaptiveResolution();
  let covered = '';
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * resolution.scale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // Lay the weave out again only when the shape of the window changes.
    if (covered === camera.aspect.toFixed(3)) return;
    covered = camera.aspect.toFixed(3);
    const { x, y } = visibleArea();
    weave.quantity = controls.quantity;
    weave.cover(x, y);
    view.cover(x + 0.5, y + 0.5);
  };
  weave.slither = controls.slither;
  weave.weights = SLITHERS.map((_, i) => (i === controls.slither ? 1 : 0));
  resize();
  // Resizing blanks the canvas, so wait until just before the next picture.
  let resized = false;
  new ResizeObserver(() => (resized = true)).observe(canvas);

  bindLooking(look, (x, y) => {
    const ray = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position);
    const reach = (0.4 - camera.position.z) / ray.z;
    const snake = weave.snakeAt(camera.position.x + ray.x * reach, camera.position.y + ray.y * reach);
    if (snake >= 0) skins.change(snake);
  });

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0;
  renderer.setAnimationLoop((now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    if (resized) resolution.reset();
    if (resolution.frame(elapsed) || resized) resize();
    resized = false;
    // After a pause, carry on rather than catch up.
    const step = Math.min(elapsed, 0.05);
    weave.update(step * (calm.matches ? 0.3 : 1));
    look.tilt.lerp(look.wanted, 1 - Math.exp(-6 * step));
    placeCamera(look.tilt, look.zoom);
    view.render(camera, weave);
  });
}

/** Wires up the sliders. Returns their values, kept up to date. */
function bindControls(on) {
  const names = { pattern: PATTERN_CHOICES, slither: SLITHERS.map(({ name }) => name) };
  document.querySelector('#quantity').max = MAX_SNAKES;
  document.querySelector('#pattern').max = names.pattern.length - 1;
  document.querySelector('#slither').max = names.slither.length - 1;
  // Enter on a slider must not reload the page.
  document.querySelector('#controls').addEventListener('submit', (e) => e.preventDefault());
  const values = {};
  for (const [name, change] of Object.entries(on)) {
    const input = document.querySelector(`#${name}`);
    const output = document.querySelector(`output[for="${name}"]`);
    const show = () => {
      values[name] = input.valueAsNumber;
      output.value = names[name]?.[values[name]] ?? values[name];
      input.setAttribute('aria-valuetext', output.value);
    };
    input.addEventListener('input', () => {
      show();
      change(values[name]);
    });
    show();
    // A reloaded page can keep its sliders where they were.
    if (name === 'pattern' || name === 'scales') change(values[name]);
  }
  return values;
}

/** Drag or arrow keys to tilt, scroll or pinch to zoom in, tap a snake to change its skin. */
function bindLooking(look, onTap) {
  const pointers = new Map();
  let moved = 0;
  let pinch = 0;
  const tilt = (x, y) => {
    const limit = (value) => Math.min(MAX_TILT, Math.max(-MAX_TILT, value));
    look.wanted.set(limit(look.wanted.x + x), limit(look.wanted.y + y));
  };
  const zoom = (factor) => (look.zoom = Math.min(MAX_ZOOM, Math.max(1, look.zoom * factor)));
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) moved = 0;
    if (pointers.size === 2) pinch = spread();
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = pointers.get(e.pointerId);
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    moved += Math.hypot(dx, dy);
    if (pointers.size === 1 && moved > 6) tilt(-dx * 0.0015, dy * 0.0015);
    from.x = e.clientX;
    from.y = e.clientY;
    if (pointers.size === 2) {
      const now = spread();
      moved = Infinity;
      zoom(now / pinch);
      pinch = now;
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (pointers.size === 1 && moved <= 6) {
      const box = canvas.getBoundingClientRect();
      onTap(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    }
    pointers.delete(e.pointerId);
  });
  canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.001));
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (step) tilt(step[0] * 0.05, step[1] * 0.05);
    else if (e.key === '+' || e.key === '=') zoom(1.15);
    else if (e.key === '-') zoom(1 / 1.15);
    else return;
    e.preventDefault();
  });
}

try {
  start();
} catch (error) {
  console.error(error);
  const message = document.querySelector('#message');
  message.textContent = 'This demo could not start. It needs a recent browser with WebGL 2.';
  message.hidden = false;
  document.querySelector('#controls').hidden = true;
}
