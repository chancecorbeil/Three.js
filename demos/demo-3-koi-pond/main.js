import { Vector2, WebGLRenderer } from 'three';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { Lilies, MAX_PADS } from './lilies.js';
import { PondRenderer } from './render.js';
import { School } from './school.js';
import { MAX_KOI, Skins, VARIETY_CHOICES } from './varieties.js';
import { Water, WATERS } from './water.js';

const VIEW = 7.6; // units across the shorter way on a wide screen
const NARROW_VIEW = 5.4; // and on a tall one
const MARGIN = 0.9; // water beyond the edge of the view
const MAX_ZOOM = 4;
const canvas = document.querySelector('#view');

function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    throw new Error('Float render targets are not supported');
  }
  const randomSeed = () => Math.floor(Math.random() * 1e6);
  const seed = randomSeed();
  const skins = new Skins(seed);
  const school = new School(seed + 1, skins);
  const lilies = new Lilies(seed + 2);
  const water = new Water(renderer, seed + 3);
  const view = new PondRenderer(renderer, { skins, school, lilies, water });

  bindControls({
    quantity: (value) => (school.quantity = value),
    variety(value) {
      skins.choice = value;
      skins.write();
    },
    water: (value) => (water.choice = value),
    pads: (value) => (lilies.quantity = value),
  });
  water.settle(1);
  document.querySelector('#new').addEventListener('click', () => skins.reroll(randomSeed()));

  const whole = new Vector2(); // half the view when zoomed out
  const look = { center: new Vector2(), wanted: new Vector2(), zoom: 1, wantedZoom: 1, extent: new Vector2() };
  const place = (step) => {
    const share = 1 - Math.exp(-9 * step);
    look.zoom += (look.wantedZoom - look.zoom) * share;
    look.center.lerp(look.wanted, share);
    look.extent.copy(whole).divideScalar(look.zoom);
    const spare = whole.clone().sub(look.extent);
    look.center.clamp(spare.clone().negate(), spare);
  };

  const resolution = new AdaptiveResolution();
  let covered = '';
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * resolution.scale);
    renderer.setSize(w, h, false);
    view.resize(canvas.width, canvas.height);
    // Lay the pond out again only when the shape of the window changes.
    const aspect = w / h;
    if (covered === aspect.toFixed(3)) return;
    covered = aspect.toFixed(3);
    if (aspect >= 1) whole.set((VIEW / 2) * aspect, VIEW / 2);
    else whole.set(NARROW_VIEW / 2, NARROW_VIEW / 2 / aspect);
    school.cover(whole.x, whole.y);
    lilies.cover(whole.x, whole.y);
    view.cover(whole.x + MARGIN, whole.y + MARGIN);
    water.cover(whole.x + MARGIN, whole.y + MARGIN, view.floating.texture);
  };
  resize();
  // Resizing blanks the canvas, so wait until just before the next picture.
  let resized = false;
  new ResizeObserver(() => (resized = true)).observe(canvas);

  bindTouch(look, whole, {
    ripple: (x, y, strength) => water.splash(x, y, 0.09, strength),
    feed: (x, y) => school.feed(x, y),
  });

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const advance = (step) => {
    school.update(step, water.splash);
    school.stir(step, water.splash);
    lilies.update(step, school.time, school.food);
    view.prepare();
    water.update(step);
  };
  // Start with the pads open and the ripples already moving.
  for (const item of lilies.items.slice(0, lilies.quantity)) item.shown = 1;
  for (let i = 0; i < 20; i++) advance(0.05);

  let last = 0;
  renderer.setAnimationLoop((now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    if (resized) resolution.reset();
    if (resolution.frame(elapsed) || resized) resize();
    resized = false;
    // After a pause, carry on rather than catch up.
    const step = Math.min(elapsed, 0.05);
    advance(step * (calm.matches ? 0.35 : 1));
    place(step);
    view.render(look.center, look.extent);
  });
}

/** Wires up the sliders, and applies where they start. */
function bindControls(on) {
  const names = { variety: VARIETY_CHOICES, water: WATERS.map(({ name }) => name) };
  document.querySelector('#quantity').max = MAX_KOI;
  document.querySelector('#variety').max = names.variety.length - 1;
  document.querySelector('#water').max = names.water.length - 1;
  document.querySelector('#pads').max = MAX_PADS;
  // Enter on a slider must not reload the page.
  document.querySelector('#controls').addEventListener('submit', (e) => e.preventDefault());
  for (const [name, change] of Object.entries(on)) {
    const input = document.querySelector(`#${name}`);
    const output = document.querySelector(`output[for="${name}"]`);
    const show = () => {
      const value = input.valueAsNumber;
      output.value = names[name]?.[value] ?? value;
      input.setAttribute('aria-valuetext', output.value);
      change(value);
    };
    input.addEventListener('input', show);
    show();
  }
}

/** Move to ripple the water, tap to feed, scroll or pinch to zoom, arrow keys to look around. */
function bindTouch(look, whole, { ripple, feed }) {
  const pointers = new Map();
  let moved = 0;
  let pinch = null;

  const toWater = (clientX, clientY) => {
    const box = canvas.getBoundingClientRect();
    return new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2)
      .multiply(look.extent).add(look.center);
  };
  const pan = (x, y) => {
    const spareX = whole.x * (1 - 1 / look.wantedZoom);
    const spareY = whole.y * (1 - 1 / look.wantedZoom);
    look.wanted.set(Math.min(spareX, Math.max(-spareX, x)), Math.min(spareY, Math.max(-spareY, y)));
  };
  /** Zooms while keeping the spot under the pointer where it is. */
  const zoom = (factor, clientX, clientY) => {
    const box = canvas.getBoundingClientRect();
    const at = new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2).multiply(whole);
    const before = look.wantedZoom;
    look.wantedZoom = Math.min(MAX_ZOOM, Math.max(1, before * factor));
    const shift = 1 / before - 1 / look.wantedZoom;
    pan(look.wanted.x + at.x * shift, look.wanted.y + at.y * shift);
  };
  const middle = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) moved = 0;
    if (pointers.size === 2) pinch = middle();
  });
  let trail = null;
  canvas.addEventListener('pointermove', (e) => {
    const from = pointers.get(e.pointerId);
    if (from) {
      moved += Math.hypot(e.clientX - from.x, e.clientY - from.y);
      from.x = e.clientX;
      from.y = e.clientY;
    }
    if (pointers.size === 2 && pinch) {
      const now = middle();
      const box = canvas.getBoundingClientRect();
      zoom(now.spread / pinch.spread, now.x, now.y);
      pan(
        look.wanted.x - (((now.x - pinch.x) / box.width) * 2 * whole.x) / look.wantedZoom,
        look.wanted.y + (((now.y - pinch.y) / box.height) * 2 * whole.y) / look.wantedZoom,
      );
      pinch = now;
      moved = Infinity;
      return;
    }
    // Leave a trail of small dents, evenly spaced however fast the pointer goes.
    const to = toWater(e.clientX, e.clientY);
    const gap = trail ? to.distanceTo(trail) : Infinity;
    if (gap > 1.5) trail = to;
    else if (gap > 0.07) {
      const dents = Math.min(8, Math.floor(gap / 0.07));
      for (let i = 1; i <= dents; i++) {
        const at = trail.clone().lerp(to, i / dents);
        ripple(at.x, at.y, from ? -0.016 : -0.007);
      }
      trail = to;
    }
  });
  canvas.addEventListener('pointerleave', () => (trail = null));
  canvas.addEventListener('pointerup', (e) => {
    if (pointers.size === 1 && moved <= 8) {
      const at = toWater(e.clientX, e.clientY);
      feed(at.x, at.y);
    }
    pointers.delete(e.pointerId);
    pinch = null;
  });
  canvas.addEventListener('pointercancel', (e) => {
    pointers.delete(e.pointerId);
    pinch = null;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    const box = canvas.getBoundingClientRect();
    const zoomBy = (factor) => zoom(factor, box.left + box.width / 2, box.top + box.height / 2);
    if (step) pan(look.wanted.x + step[0] * look.extent.x * 0.25, look.wanted.y + step[1] * look.extent.y * 0.25);
    else if (e.key === '+' || e.key === '=') zoomBy(1.2);
    else if (e.key === '-') zoomBy(1 / 1.2);
    else if (e.key === 'Enter' || e.key === ' ') feed(look.center.x, look.center.y);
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
