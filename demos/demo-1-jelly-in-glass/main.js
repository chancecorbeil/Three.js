import { Color, Matrix4, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { SHAPE_NAMES } from './container.js';
import { Lights } from './lights.js';
import { PALETTES } from './palettes.js';
import { JellyRenderer } from './render.js';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { BlobMesh } from './surface.js';

const STEP = 1 / 60;
const MAX_SPIN = 7;
const canvas = document.querySelector('#view');

function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Float render targets are not supported');

  const lights = new Lights();
  const view = new JellyRenderer(renderer, lights);
  const chosen = { shape: SHAPE_NAMES[0], count: 7, palette: Object.keys(PALETTES)[0] };
  let mesh;
  const paint = () => {
    const { colors, milk } = PALETTES[chosen.palette];
    view.look.uMilk.value = milk;
    for (let i = 0; i < (mesh?.blobs ?? 0); i++) {
      const { r, g, b } = new Color(colors[i % colors.length]);
      mesh.setAbsorption(i, [r, g, b].map((c) => -Math.log(Math.max(c, 0.004)) * 1.5));
    }
  };

  // Camera: fixed angle, zoomable distance.
  const camera = new PerspectiveCamera(28, 1, 0.5, 40);
  const direction = new Vector3(0, 0.36, 1).normalize();
  let zoom = 1;
  const placeCamera = () => {
    // Stand back further on narrow screens so the glass still fits.
    const distance = (8.6 * Math.max(1, 0.92 / camera.aspect)) / zoom;
    camera.position.copy(direction).multiplyScalar(distance);
    camera.lookAt(0, -0.22, 0);
  };
  const resolution = new AdaptiveResolution();
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * resolution.scale);
    renderer.setSize(w, h, false);
    view.setSize(canvas.width, canvas.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    placeCamera();
  };
  new ResizeObserver(() => {
    resolution.reset();
    resize();
  }).observe(canvas);
  resize();

  bindControls(chosen, {
    palette: paint,
    frost: () => (view.look.uFrost.value = chosen.frost),
  });

  bindLights(lights.settings);

  const turn = bindTurning(camera, (factor) => {
    zoom = Math.min(1.8, Math.max(0.6, zoom * factor));
    placeCamera();
  });

  view.look.uFrost.value = chosen.frost;

  // The physics runs in its own thread, one request at a time, while the page
  // keeps drawing the latest reply.
  const physics = new Worker(new URL('./simulation.worker.js', import.meta.url), { type: 'module' });
  physics.addEventListener('error', fail);
  let state = null;
  let spare = null;
  let waiting = false;
  let stepTime = 0;
  const ask = (steps) => {
    waiting = true;
    const { shape, count, fill, softness } = chosen;
    physics.postMessage(
      {
        settings: { shape, count, fill, softness },
        spin: turn.spin(steps * STEP), steps, dt: STEP, spare,
        // Begin a little turned, so the cube shows three faces.
        rotation: new Matrix4().makeRotationY(0.62).transpose().elements.filter((_, i) => i % 4 < 3 && i < 12),
      },
      spare?.map(({ buffer }) => buffer) ?? [],
    );
    spare = null;
  };
  physics.addEventListener('message', ({ data }) => {
    waiting = false;
    state = data;
    stepTime += (data.stepTime - stepTime) * 0.1;
    if (mesh?.blobs !== data.count) {
      mesh?.geometry.dispose();
      mesh = new BlobMesh(data.count);
      view.setGeometry(mesh.geometry);
      paint();
    }
    spare = mesh.swap(data.position, data.normal);
  });

  let last = 0;
  let owed = STEP;
  renderer.setAnimationLoop((now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    // After a pause, carry on rather than catch up. If the physics can't keep
    // up, it runs in slow motion, not in jerks.
    owed = Math.min(owed + elapsed, stepTime > 0.8 * STEP ? STEP : 3 * STEP);
    // Allow for frames that arrive a hair early.
    const steps = Math.floor(owed / STEP + 0.05);
    if (!waiting && steps > 0) {
      owed -= steps * STEP;
      ask(steps);
    }
    if (!state) return;
    lights.update(Math.min(elapsed, 0.1));
    view.render(camera, state.container, state.rotation);
    if (resolution.frame(elapsed)) resize();
  });
}

/** Wires each control to its entry in `chosen`, then calls `on[name]()`, if there is one. */
function bindControls(chosen, on) {
  // Enter in the number box must not reload the page.
  document.querySelector('#controls').addEventListener('submit', (e) => e.preventDefault());

  const icons = document.querySelector('#shape-icons').content;
  const choices = (name, options, mark) => {
    for (const option of options) {
      const label = document.createElement('label');
      label.className = 'choice';
      label.title = option;
      const input = Object.assign(document.createElement('input'), {
        type: 'radio', name, value: option, checked: option === chosen[name],
      });
      input.setAttribute('aria-label', option);
      input.addEventListener('change', () => {
        chosen[name] = option;
        on[name]?.();
      });
      label.append(input, mark(option));
      document.querySelector(`#${name}`).append(label);
    }
  };
  choices('palette', Object.keys(PALETTES), (option) => {
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = PALETTES[option].swatch;
    return dot;
  });
  choices('shape', SHAPE_NAMES, (option) => icons.querySelector(`[data-shape="${option}"]`).cloneNode(true));

  for (const name of ['fill', 'softness', 'frost']) {
    const input = document.querySelector(`#${name}`);
    const output = document.querySelector(`output[for="${name}"]`);
    chosen[name] = input.valueAsNumber;
    input.addEventListener('input', () => {
      chosen[name] = input.valueAsNumber;
      if (output) output.value = `${Math.round(input.value * 100)}%`;
      on[name]?.();
    });
  }

  // The slider is finer at the low end, where each ball matters more. The
  // number beside it can be typed too.
  const count = document.querySelector('#count');
  const slider = document.querySelector('#count-slider');
  const range = Number(count.max) - 1;
  const setCount = (value) => {
    const whole = Math.round(Math.min(range + 1, Math.max(1, value)));
    if (whole === chosen.count) return;
    chosen.count = whole;
  };
  const showCount = () => {
    count.value = chosen.count;
    slider.value = Math.sqrt((chosen.count - 1) / range);
    slider.setAttribute('aria-valuetext', String(chosen.count));
  };
  slider.addEventListener('input', () => {
    setCount(1 + range * slider.valueAsNumber ** 2);
    count.value = chosen.count;
    slider.setAttribute('aria-valuetext', String(chosen.count));
  });
  count.addEventListener('input', () => {
    if (!Number.isFinite(count.valueAsNumber)) return;
    setCount(count.valueAsNumber);
    slider.value = Math.sqrt((chosen.count - 1) / range);
  });
  count.addEventListener('change', showCount);
  showCount();
}

/** One row per light: on or off, colour, brightness. */
function bindLights(settings) {
  const rows = document.querySelector('#light-rows');
  const row = document.querySelector('#light-row').content;
  for (const light of settings) {
    const item = row.cloneNode(true);
    const [on, color, brightness] = item.querySelectorAll('input');
    item.querySelector('.name').textContent = light.name;
    on.checked = light.on;
    color.value = light.color;
    color.setAttribute('aria-label', `${light.name} light colour`);
    brightness.value = light.brightness;
    brightness.setAttribute('aria-label', `${light.name} light brightness`);

    const switchOn = () => (light.on = on.checked = true);
    on.addEventListener('change', () => (light.on = on.checked));
    // Changing a light that is off is a sign you want to see it.
    color.addEventListener('input', () => {
      light.color = color.value;
      switchOn();
    });
    brightness.addEventListener('input', () => {
      light.brightness = brightness.valueAsNumber;
      switchOn();
    });
    rows.append(item);
  }
  // Leave the view clear on small screens.
  document.querySelector('#lights').open = innerWidth >= 800;
}

/** Drag, arrow keys and a slow idle tumble, all as one spin in radians per second. */
function bindTurning(camera, onZoom) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const spin = new Vector3();
  const wanted = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const pointers = new Map();
  const keys = new Set();
  let dragX = 0;
  let dragY = 0;
  let idle = 0;
  let pinch = 0;

  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) pinch = spread();
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = pointers.get(e.pointerId);
    if (!from) return;
    if (pointers.size === 1) {
      dragX += e.clientX - from.x;
      dragY += e.clientY - from.y;
    }
    from.x = e.clientX;
    from.y = e.clientY;
    if (pointers.size === 2) {
      const now = spread();
      onZoom(now / pinch);
      pinch = now;
    }
  });
  for (const type of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    onZoom(Math.exp(-e.deltaY * 0.001));
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    keys.add(e.key);
  });
  canvas.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('blur', () => keys.clear());

  return {
    spin(dt) {
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      const kx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
      const ky = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
      const held = pointers.size > 0 || kx || ky;
      idle = held ? 0 : idle + dt;

      if (held) {
        const scale = 0.0065 / dt;
        wanted.set(0, 0, 0).addScaledVector(up, dragX * scale + kx * 1.8).addScaledVector(right, dragY * scale + ky * 1.8);
        spin.lerp(wanted, 1 - Math.exp(-14 * dt));
      } else {
        const drift = calm.matches ? 0 : Math.min(1, idle / 3);
        wanted.set(0.16, 0.3, 0.11).multiplyScalar(drift);
        spin.lerp(wanted, 1 - Math.exp(-1.6 * dt));
      }
      dragX = dragY = 0;
      return spin.clampLength(0, MAX_SPIN).toArray();
    },
  };
}

function fail(error) {
  console.error(error);
  const message = document.querySelector('#message');
  message.textContent = 'This demo could not start. It needs a recent browser with WebGL 2.';
  message.hidden = false;
  for (const id of ['#controls', '#lights']) document.querySelector(id).hidden = true;
}

try {
  start();
} catch (error) {
  fail(error);
}
