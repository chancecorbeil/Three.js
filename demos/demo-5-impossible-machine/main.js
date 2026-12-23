import { Matrix4, OrthographicCamera, Vector3, Vector4, WebGLRenderer } from 'three';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { COLORS, Journey } from './journey.js';
import { LAMPS } from './metal.js';
import { MachineRenderer } from './render.js';
import { SHAPES } from './shapes.js';

const canvas = document.querySelector('#view');
const message = document.querySelector('#message');
const panel = document.querySelector('#controls');
const MODES = ['Running', 'Glass', 'After dark', 'Taken apart', 'Show the trick'];
const UP = new Vector3(0, 1, 0);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const toward = (from, to, step) => (Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step);

/** A row of choices that behave like radio buttons. */
function choices(id, names, act) {
  const box = document.querySelector(`#${id}`);
  names.forEach((name, i) => {
    const label = document.createElement('label');
    label.className = 'choice';
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: id, checked: i === 0 });
    const text = document.createElement('span');
    text.textContent = name;
    label.append(input, text);
    input.addEventListener('change', () => act(i));
    box.append(label);
  });
}

class View {
  constructor() {
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    this.yaw = this.pitch = 0; // how far it is turned away from where the trick works
    this.zoom = 1;
    this.pan = [0, 0]; // in heights of the picture
    this.base = [0, 0]; // moves the machine clear of the panel
    this.join = 1;
    this.direction = new Vector3(0, 0, 1);
    this.idle = 9;
  }

  frame(machine) {
    this.machine = machine;
    const d = machine.view.clone().normalize();
    this.home = { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y) };
    this.yaw = machine.free ? 1.2 : 0;
    this.pitch = 0;
    this.zoom = 1;
    this.pan = [0, 0];
  }

  turn(dx, dy) {
    this.idle = 0;
    this.yaw -= dx;
    this.pitch = Math.min(1.5 - this.home.pitch, Math.max(-1.45 - this.home.pitch, this.pitch + dy));
  }

  /** Zooms about a point given in heights of the picture from its middle. */
  scale(by, x = -this.base[0], y = -this.base[1]) {
    const zoom = Math.min(9, Math.max(0.7, this.zoom * by));
    const k = zoom / this.zoom;
    this.pan = [x, y].map((at, i) => (this.base[i] + this.pan[i] + at) * k - this.base[i] - at);
    this.zoom = zoom;
    this.#keepIn();
  }

  #keepIn() {
    const most = 0.55 * Math.max(0, this.zoom - 1);
    this.pan = this.pan.map((x) => Math.min(most, Math.max(-most, x)));
  }

  update(step, time, { trick, held, still }) {
    const { machine, camera } = this;
    this.idle += held ? 0 : step;
    const wrapped = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    if (!held) {
      if (trick || machine.free) {
        // Turn slowly, resting for a moment wherever the trick works.
        const near = machine.free ? 1 : 0.06 + 0.94 * smooth(0.0, 0.30, Math.abs(wrapped));
        if (this.idle > (trick ? 0.8 : 1.5) && (trick || !still)) this.yaw += step * near * (machine.free ? 0.16 : 0.42);
        if (trick && !machine.free) this.pitch += (-0.22 * smooth(0.1, 1.2, Math.abs(wrapped)) - this.pitch) * Math.min(1, step * 1.2);
      } else if (this.idle > 1.2) {
        // Spring back to where the shape is impossible.
        this.yaw = wrapped * Math.exp(-step * 2.6);
        this.pitch *= Math.exp(-step * 2.6);
      }
    }
    const resting = machine.free || still ? 0 : Math.max(0, 1 - Math.hypot(wrapped, this.pitch) * 20);
    const yaw = this.home.yaw + this.yaw + resting * 0.022 * Math.sin(time * 0.31);
    const pitch = this.home.pitch + this.pitch + resting * 0.018 * Math.sin(time * 0.23);
    this.direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const away = this.direction.angleTo(machine.view);
    this.join = machine.free ? 0 : 1 - smooth(0.07, 0.42, away);

    // Leave room for the panel.
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const box = panel.getBoundingClientRect();
    const beside = w > 640 && w > h * 0.9;
    const [freeW, freeH] = [beside ? w - box.width - 24 : w, beside || w > 640 ? h : h - box.height - 48];
    const { bounds } = machine;
    const lock = Math.max((bounds.width * h) / freeW, (bounds.height * h) / freeH) * 1.07;
    const open = (bounds.radius * 1.9 * h) / Math.min(freeW, freeH);
    this.span = ((machine.free ? lock * 1.05 : lock * this.join + Math.max(open, lock) * (1 - this.join)) || 10) / this.zoom;
    this.base = [(w - freeW) / 2 / h, (h - freeH) / 2 / h - (h - freeH ? 0.02 : 0)];
    const shiftX = this.base[0] + this.pan[0];
    const shiftY = this.base[1] + this.pan[1];

    const [halfH, halfW] = [this.span / 2, (this.span / 2) * (w / h)];
    Object.assign(camera, { left: -halfW + shiftX * this.span, right: halfW + shiftX * this.span, top: halfH - shiftY * this.span, bottom: -halfH - shiftY * this.span });
    camera.position.copy(bounds.aim).lerp(bounds.center, 1 - this.join).addScaledVector(this.direction, 60);
    camera.up.copy(UP);
    camera.lookAt(camera.position.clone().sub(this.direction));
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    this.shift = [shiftX, shiftY];
  }
}

function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Float render targets are not supported');
  renderer.extensions.get('OES_texture_float_linear');
  const picture = new MachineRenderer(renderer);
  const { uniforms } = picture;
  const view = new View();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const state = { shape: 0, mode: 0, wanted: 0, turn: 0, time: 0, grow: 0, rust: 0.58, speed: 0.8, night: 0, bare: 0, burst: 0, knock: 99 };
  let machine;
  let journey;

  const load = (index) => {
    state.shape = index;
    machine = SHAPES[index].build();
    journey = new Journey(machine);
    picture.show(machine, journey.geometry);
    view.frame(machine);
    lightLamps.fixed = null;
  };

  /** The brightest stones and some of the marbles light what is around them after dark. */
  const lightLamps = () => {
    lightLamps.fixed ??= [...machine.gems].sort((a, b) => b.size - a.size).slice(0, LAMPS - 6);
    const lamps = uniforms.uLamps.value;
    const colors = uniforms.uLampColors.value;
    const shine = (i, real, shown, reach, color, power) => {
      const at = real.clone().lerp(shown, view.join);
      lamps[i].set(at.x, at.y, at.z, reach);
      colors[i].set(...color).addScalar(0.02).multiplyScalar(power);
    };
    lightLamps.fixed.forEach(({ real, shown, size, stone }, i) => shine(i, real, shown, 0.8 + size * 1.7, COLORS[stone], 2.0 + size));
    for (let i = lightLamps.fixed.length; i < LAMPS; i++) {
      const m = Math.floor(((i - lightLamps.fixed.length) * journey.count) / (LAMPS - lightLamps.fixed.length));
      shine(i, journey.real[m], journey.shown[m], 0.95, journey.colors[m], 2.2);
    }
  };

  choices('shape', SHAPES.map(({ name }) => name), (i) => (state.wanted = i));
  choices('mode', MODES, (i) => {
    state.mode = i;
    view.idle = 9;
  });
  for (const id of ['rust', 'speed']) {
    const input = document.querySelector(`#${id}`);
    const read = () => (state[id] = input.valueAsNumber);
    input.addEventListener('input', read);
    read();
  }
  panel.addEventListener('submit', (e) => e.preventDefault());

  const resolution = new AdaptiveResolution();
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * resolution.scale);
    renderer.setSize(w, h, false);
    picture.resize(canvas.width, canvas.height);
  };

  const knockAt = (x, y) => {
    // The point under the pointer, on a plane through the machine facing the viewer.
    const p = new Vector3((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2, 0).unproject(view.camera);
    uniforms.uKnock.value.set(p.x, p.y, p.z, 0);
    state.knock = 0;
  };
  const hands = bindPointers(view, knockAt);

  const clip = new Matrix4();
  const advance = (step) => {
    const still = calm.matches;
    if (state.wanted !== state.shape) {
      // Fold the old machine away, then let the new one put itself together.
      state.grow = toward(state.grow, 0, step * 1.8);
      if (state.grow === 0 || still) load(state.wanted);
    } else state.grow = toward(state.grow, 1, step * 0.55);
    state.time += step;
    state.turn += step * state.speed * (still ? 0.3 : 1);
    state.knock += step;
    state.bare = toward(state.bare, state.mode === 1 ? 1 : 0, step * 0.6);
    state.burst = toward(state.burst, state.mode === 3 ? 1 : 0, step * 0.7);
    state.night = toward(state.night, state.mode === 2 ? 1 : 0, step * 1.1);
    hands.update(step);
    journey.update(state.turn, still ? 0 : state.time);
    view.update(step, state.time, { trick: state.mode === 4, held: hands.held, still });
  };
  const draw = () => {
    picture.setNight(state.night * state.night * (3 - 2 * state.night));
    uniforms.uTurn.value = state.turn;
    uniforms.uTime.value = calm.matches ? 0 : state.time;
    uniforms.uGrow.value = state.grow;
    uniforms.uRust.value = state.rust;
    uniforms.uBare.value = state.bare;
    uniforms.uBurst.value = state.burst * state.burst * (3 - 2 * state.burst);
    uniforms.uKnock.value.w = state.knock;
    uniforms.uJoin.value = view.join;
    uniforms.uToEye.value.copy(view.direction);
    uniforms.uCamera.value.copy(clip.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse));
    picture.uWall.value = new Vector4(view.span, view.shift[0] * view.span * -0.15, view.shift[1] * view.span * -0.15, 1);
    lightLamps();
    picture.render(view.span);
  };

  load(0);
  resize();
  let resized = false;
  new ResizeObserver(() => (resized = true)).observe(canvas);
  message.hidden = true;
  panel.hidden = false;
  let last = performance.now();
  const tick = (now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    if (resized) resolution.reset();
    if (resolution.frame(elapsed) || resized) resize();
    resized = false;
    // After a pause, carry on rather than catch up.
    advance(Math.min(Math.max(elapsed, 0), 0.05));
    draw();
  };
  renderer.setAnimationLoop(tick);
  if (import.meta.env.DEV) window.demo = { renderer, state, view, advance, draw, resize, tick, load, picture, get machine() { return machine; } };
}

/** Dragging, pinching, scrolling, clicking and keys. */
function bindPointers(view, tap) {
  const fingers = new Map();
  const keys = new Set();
  let moved = 0;
  const local = (x, y) => [(x - canvas.clientWidth / 2) / canvas.clientHeight, (y - canvas.clientHeight / 2) / canvas.clientHeight];
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return { gap: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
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
    if (fingers.size === 2) {
      const before = spread();
      Object.assign(finger, { x: e.clientX, y: e.clientY });
      const after = spread();
      view.pan[0] -= (after.x - before.x) / canvas.clientHeight;
      view.pan[1] -= (after.y - before.y) / canvas.clientHeight;
      view.scale(after.gap / Math.max(before.gap, 1), ...local(after.x, after.y));
      return;
    }
    moved += Math.hypot(dx, dy);
    Object.assign(finger, { x: e.clientX, y: e.clientY });
    if (moved > 5) view.turn(dx * 0.006, dy * 0.006);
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
    const by = Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0015));
    view.scale(by, ...local(e.clientX, e.clientY));
  }, { passive: false });
  const used = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'];
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') tap(canvas.clientWidth / 2, canvas.clientHeight / 2);
    else if (used.includes(e.key)) keys.add(e.key);
    else return;
    e.preventDefault();
  });
  canvas.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('blur', () => keys.clear());
  return {
    get held() {
      return (fingers.size > 0 && moved > 5) || [...keys].some((key) => key.startsWith('Arrow'));
    },
    update(step) {
      if (!keys.size) return;
      const has = (key) => (keys.has(key) ? 1 : 0);
      const [x, y] = [has('ArrowRight') - has('ArrowLeft'), has('ArrowDown') - has('ArrowUp')];
      if (x || y) view.turn(x * step * 1.2, y * step * 1.2);
      const zoom = Math.max(has('+'), has('=')) - has('-');
      if (zoom) view.scale(Math.exp(zoom * step));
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
