import { Color, Matrix4, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { BLOBS } from './blobs.js';
import { PALETTES } from './palettes.js';
import { SoftBodies } from './physics.js';
import { JellyRenderer } from './render.js';
import { BlobSurface } from './surface.js';

const STEP = 1 / 60;
const MAX_SPIN = 7;
const canvas = document.querySelector('#view');

function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Float render targets are not supported');

  const bodies = new SoftBodies(BLOBS);
  const surface = new BlobSurface(bodies.bodies);
  const view = new JellyRenderer(renderer, surface.geometry);

  // Begin a little turned, so the cube shows three faces.
  bodies.rotation.set(new Matrix4().makeRotationY(0.62).transpose().elements.filter((_, i) => i % 4 < 3 && i < 12));

  // Camera: fixed angle, zoomable distance.
  const camera = new PerspectiveCamera(28, 1, 0.5, 40);
  const direction = new Vector3(0, 0.36, 1).normalize();
  let zoom = 1;
  const placeCamera = () => {
    // Stand back further on narrow screens so the cube still fits.
    const distance = (8.6 * Math.max(1, 0.92 / camera.aspect)) / zoom;
    camera.position.copy(direction).multiplyScalar(distance);
    camera.lookAt(0, -0.22, 0);
  };
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    view.setSize(canvas.width, canvas.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    placeCamera();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  const setPalette = (name) => {
    const { colors, milk } = PALETTES[name];
    view.look.uMilk.value = milk;
    BLOBS.forEach((_, i) => {
      const { r, g, b } = new Color(colors[i % colors.length]);
      surface.setAbsorption(i, [r, g, b].map((c) => -Math.log(Math.max(c, 0.004)) * 1.5));
    });
  };
  bindControls({
    palette: setPalette,
    softness: (value) => (bodies.softness = value),
    frost: (value) => (view.look.uFrost.value = value),
  });

  const turn = bindTurning(camera, (factor) => {
    zoom = Math.min(1.8, Math.max(0.6, zoom * factor));
    placeCamera();
  });

  let last = 0;
  let owed = 0;
  renderer.setAnimationLoop((now) => {
    // After a pause or a slow frame, carry on rather than catch up.
    owed = Math.min(owed + (now - last) / 1000, 2 * STEP);
    last = now;
    while (owed >= STEP) {
      bodies.spin = turn.spin(STEP);
      bodies.step(STEP);
      owed -= STEP;
    }
    surface.update(bodies.x);
    view.render(camera, bodies.rotation);
  });
}

function bindControls(on) {
  const palettes = document.querySelector('#palettes');
  Object.entries(PALETTES).forEach(([name, { swatch }], i) => {
    const label = document.createElement('label');
    label.className = 'swatch';
    label.title = name;
    label.style.setProperty('--c', swatch);
    const input = Object.assign(document.createElement('input'), {
      type: 'radio', name: 'palette', value: name, checked: i === 0,
    });
    input.setAttribute('aria-label', name);
    input.addEventListener('change', () => on.palette(name));
    label.append(input, document.createElement('span'));
    palettes.append(label);
    if (i === 0) on.palette(name);
  });
  for (const id of ['softness', 'frost']) {
    const input = document.querySelector(`#${id}`);
    const apply = () => on[id](input.valueAsNumber);
    input.addEventListener('input', apply);
    apply();
  }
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

try {
  start();
} catch (error) {
  console.error(error);
  const message = document.querySelector('#message');
  message.textContent = 'This demo needs WebGL 2 with float textures, which this browser did not provide.';
  message.hidden = false;
  document.querySelector('#controls').hidden = true;
}
