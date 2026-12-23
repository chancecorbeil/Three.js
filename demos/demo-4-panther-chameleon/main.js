import { DirectionalLight, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { createBranch } from './branch.js';
import { Chameleon } from './chameleon.js';
import { loadChameleon } from './data.js';
import { SUN, growForest } from './forest.js';
import { LOOKS, cross } from './looks.js';
import { Motion } from './motion.js';

const canvas = document.querySelector('#view');
const message = document.querySelector('#message');
const LONGEST = 3.9; // how far a change has to travel to cover the whole animal
const REST = 9; // seconds between changes, at normal speed
const MOODS = ['Calm', 'Easy', 'Alert', 'Bold', 'Fired up'];

async function start() {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) throw new Error('Float render targets are not supported');
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const sculpture = await loadChameleon();

  const scene = new Scene();
  const { background, environment } = growForest(renderer);
  scene.background = background;
  scene.environment = environment;
  scene.environmentIntensity = 0.7;
  const sun = new DirectionalLight('#fff0d6', 4.2);
  sun.position.copy(SUN).multiplyScalar(6).add(new Vector3(-0.4, 0.3, 0));
  sun.target.position.set(-0.4, 0.3, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 2.5;
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 1.9, bottom: -1.9, near: 1, far: 11 });
  scene.add(sun, sun.target);

  const motion = new Motion();
  const chameleon = new Chameleon(renderer, sculpture, motion);
  const branch = createBranch(sculpture);
  scene.add(chameleon, branch.group);

  const camera = new PerspectiveCamera(26, 1, 0.05, 60);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 0.9;
  controls.rotateSpeed = 0.7;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = 2.3;
  const aim = new Vector3(-0.4, 0.3, 0.05);
  const offset = new Vector3(1.1, 0.75, 5.9);
  controls.target.copy(aim);

  const change = bindChanges(chameleon);

  const resolution = new AdaptiveResolution();
  let standBack = 0;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * resolution.scale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Stand further back on narrow screens, so the same width still fits.
    const wanted = Math.max(1, 1.62 / camera.aspect);
    if (!standBack) camera.position.copy(aim).add(offset.clone().multiplyScalar(wanted));
    else camera.position.sub(controls.target).multiplyScalar(wanted / standBack).add(controls.target);
    controls.maxDistance = offset.length() * wanted * 1.35;
    standBack = wanted;
    camera.updateProjectionMatrix();
    controls.update();
  };
  resize();
  // Resizing blanks the canvas, so wait until just before the next picture.
  let resized = false;
  new ResizeObserver(() => (resized = true)).observe(canvas);

  const pointer = bindPointer(camera, controls, (ray) => {
    let hit = null;
    let nearest = Infinity;
    for (const { now, rest, radius } of motion.spine()) {
      const off = ray.distanceToPoint(now);
      const depth = ray.origin.distanceTo(now) + off;
      if (off < radius && depth < nearest) [nearest, hit] = [depth, rest];
    }
    if (hit) change.ask(hit);
  });

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const target = new Vector3();
  const advance = (step) => {
    change.update(step);
    chameleon.change(step);
    motion.update(step * (calm.matches ? 0.3 : 1), pointer.watching(step));
    chameleon.place();
    branch.update(motion.time * (calm.matches ? 0 : 1));
  };
  const draw = () => {
    const distance = camera.position.distanceTo(controls.target);
    chameleon.fine = distance < 3.4 && resolution.scale === 1;
    chameleon.uniforms.uSunView.value.copy(target.copy(SUN).transformDirection(camera.matrixWorldInverse));
    renderer.render(scene, camera);
  };

  message.hidden = true;
  document.querySelector('#controls').hidden = false;
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const elapsed = (now - last) / 1000;
    last = now;
    if (resized) resolution.reset();
    if (resolution.frame(elapsed) || resized) resize();
    resized = false;
    // After a pause, carry on rather than catch up.
    advance(Math.min(Math.max(elapsed, 0), 0.05));
    pointer.update(Math.min(elapsed, 0.05));
    controls.update();
    draw();
  });
}

/** Decides what the chameleon wears next, and when. */
function bindChanges(chameleon) {
  const names = ['Wandering', ...LOOKS.map(({ name }) => name)];
  const slider = (id, describe, act) => {
    const input = document.querySelector(`#${id}`);
    const output = document.querySelector(`output[for="${id}"]`);
    const show = () => {
      output.value = describe(input.valueAsNumber);
      input.setAttribute('aria-valuetext', output.value);
      act(input.valueAsNumber);
    };
    input.addEventListener('input', show);
    return { show, get value() { return input.valueAsNumber; } };
  };
  document.querySelector('#pattern').max = LOOKS.length;
  document.querySelector('#controls').addEventListener('submit', (e) => e.preventDefault());

  const HEAD = [1.15, 0.7, 0];
  let speed = 1;
  let mood = 0.5;
  let worn = Math.floor(Math.random() * 3);
  let wait = 3;
  let look = LOOKS[worn];
  let seed = Math.random() * 50;
  let ready = false;
  let asked = false; // a change someone asked for runs even while paused

  const pick = () => {
    if (pattern.value > 0) return LOOKS[pattern.value - 1];
    // Wander: always different colours from now, and often shapes borrowed from another look.
    worn = (worn + 1 + Math.floor(Math.random() * (LOOKS.length - 1))) % LOOKS.length;
    const other = LOOKS[Math.floor(Math.random() * LOOKS.length)];
    return Math.random() < 0.6 ? cross(LOOKS[worn], other) : LOOKS[worn];
  };
  const begin = (next, from) => {
    look = next;
    seed = Math.random() * 50;
    chameleon.become({ ...look, mood, seed }, from);
  };

  const ask = (from) => {
    asked = true;
    begin(pick(), from);
  };

  const pattern = slider('pattern', (value) => names[value], () => ready && ask(HEAD));
  const pace = slider('speed', (value) => (value === 0 ? 'Paused' : value === 4 ? 'Slow' : value < 4 ? 'Very slow' : value < 7 ? 'Medium' : value < 10 ? 'Quick' : 'Quickest'), (value) => {
    speed = value === 0 ? 0 : 1.42 ** (value - 4);
    asked = false;
  });
  const temper = slider('mood', (value) => MOODS[Math.round((value / 10) * (MOODS.length - 1))], (value) => {
    mood = value / 10;
    // A mood swing shows all over at once.
    if (ready) {
      chameleon.become({ ...look, mood, seed }, HEAD);
      chameleon.spread = LONGEST;
    }
  });
  for (const { show } of [pattern, pace, temper]) show();
  chameleon.wear({ ...look, mood, seed });
  ready = true;
  document.querySelector('#next').addEventListener('click', () => ask(HEAD));
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') ask(HEAD);
  });

  return {
    ask,
    update(step) {
      if (chameleon.spread >= 0 && chameleon.spread < LONGEST) {
        // The change creeps outwards from where it began.
        chameleon.spread += step * (speed || (asked ? 1 : 0)) * 0.17;
        wait = REST;
      } else {
        wait -= step * speed;
        if (wait < 0) {
          const { rest, sculpture } = chameleon;
          const at = Math.floor(Math.random() * sculpture.scales) * 4;
          begin(pick(), pattern.value ? HEAD : [rest[at], rest[at + 1], rest[at + 2]]);
          wait = REST;
        }
      }
    },
  };
}

/** Looking around with keys, clicks on the chameleon, and where the pointer is for its eyes. */
function bindPointer(camera, controls, tap) {
  const at = new Vector2();
  const ray = new Raycaster();
  const spot = new Vector3();
  const plane = new Plane();
  let idle = Infinity;
  let down = null;
  const keys = new Set();
  const place = (e) => {
    const box = canvas.getBoundingClientRect();
    at.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    idle = 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
    place(e);
  });
  canvas.addEventListener('pointermove', place);
  canvas.addEventListener('pointerleave', () => (idle = Infinity));
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    place(e);
    ray.setFromCamera(at, camera);
    tap(ray.ray);
  });
  const moves = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, '+': 1, '=': 1, '-': 1 };
  canvas.addEventListener('keydown', (e) => {
    if (!moves[e.key]) return;
    keys.add(e.key);
    e.preventDefault();
  });
  canvas.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('blur', () => keys.clear());

  return {
    /** The point in front of the chameleon that the pointer is over, if it moved lately. */
    watching(step) {
      idle += step;
      if (idle > 5) return null;
      ray.setFromCamera(at, camera);
      const toward = camera.position.clone().sub(controls.target).normalize();
      plane.setFromNormalAndCoplanarPoint(toward, controls.target.clone().addScaledVector(toward, 1.1));
      return ray.ray.intersectPlane(plane, spot);
    },
    update(step) {
      if (!keys.size) return;
      const offset = camera.position.clone().sub(controls.target);
      const has = (key) => (keys.has(key) ? 1 : 0);
      offset.applyAxisAngle(camera.up, (has('ArrowLeft') - has('ArrowRight')) * step * 1.2);
      const side = new Vector3().crossVectors(offset, camera.up).normalize();
      const tilted = offset.clone().applyAxisAngle(side, (has('ArrowDown') - has('ArrowUp')) * step);
      if (tilted.angleTo(camera.up) > 0.35 && tilted.angleTo(camera.up) < 2.3) offset.copy(tilted);
      offset.multiplyScalar(1 + (has('-') - Math.max(has('+'), has('='))) * step);
      camera.position.copy(controls.target).add(offset.clampLength(controls.minDistance, controls.maxDistance));
    },
  };
}

start().catch((error) => {
  console.error(error);
  message.textContent = 'This demo could not start. It needs a recent browser with WebGL 2.';
  message.setAttribute('role', 'alert');
  message.hidden = false;
  document.querySelector('#controls').hidden = true;
});
