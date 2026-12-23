import '@fontsource-variable/familjen-grotesk';
import { ACESFilmicToneMapping, Color, HalfFloatType, PCFShadowMap, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AdaptiveResolution } from '../../shared/resolution.js';
import { Sound } from './audio.js';
import { Glasses } from './glasses.js';
import { makeHair } from './hair.js';
import { Mouth } from './mouth.js';
import { Player } from './player.js';
import { Stage } from './stage.js';
import { COUNT, LOWEST, Synth } from './synth.js';

const $ = (id) => document.querySelector(`#${id}`);
const canvas = $('view');
const message = $('message');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The two rows that look like a piano: A is C, W is C sharp, and so on up.
const LAYOUT = [
  ['KeyA', 'A'], ['KeyW', 'W'], ['KeyS', 'S'], ['KeyE', 'E'], ['KeyD', 'D'], ['KeyF', 'F'], ['KeyT', 'T'], ['KeyG', 'G'], ['KeyY', 'Y'],
  ['KeyH', 'H'], ['KeyU', 'U'], ['KeyJ', 'J'], ['KeyK', 'K'], ['KeyO', 'O'], ['KeyL', 'L'], ['KeyP', 'P'], ['Semicolon', ';'], ['Quote', "'"],
];
const NOTE_COLORS = ['#ff4a2a', '#ff7426', '#ffa22e', '#ffd23f', '#c8e04a', '#5fd66a', '#2fd0a4', '#36bfe0', '#4a8cff', '#8a6cff', '#d45cf0', '#ff4d94'].map((c) => new Color(c));
const IDLE = new Color('#ffb35c');

async function start() {
  await document.fonts.load('640 40px "Familjen Grotesk Variable"');
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 1, 200);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, enablePan: false, minAzimuthAngle: -0.75, maxAzimuthAngle: 0.75, minPolarAngle: 0.7, maxPolarAngle: 1.52 });

  const stage = new Stage(renderer, scene);
  const synth = new Synth();
  const mouth = new Mouth(synth.lacquer);
  mouth.group.position.z = 0;
  const glasses = new Glasses();
  glasses.group.position.set(0, 7.75, 0.3);
  const small = Math.min(screen.width, screen.height) < 600;
  const hair = makeHair(small ? 4000 : 15000);
  synth.head.add(mouth.group, glasses.group, hair);
  scene.add(synth.group);

  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.26, 0.5, 1);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const resolution = new AdaptiveResolution();
  const target = new Vector3();
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2) * resolution.scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    camera.aspect = width / height;
    // Fit the whole keyboard when there is room; on a tall screen, the middle of it.
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const away = Math.max(20.5 / 2 / tan, Math.min(27, 11 + camera.aspect * 10) / 2 / tan / camera.aspect);
    target.set(0, 4.7, -5);
    const from = camera.position.clone().sub(controls.target);
    if (!resize.done) from.set(0, 0.36, 1);
    resize.done = true;
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(from.normalize(), away);
    controls.minDistance = away * 0.4;
    controls.maxDistance = away * 1.25;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  // What a note does to the picture.
  const sound = new Sound();
  const hue = IDLE.clone();
  const head = { at: new Vector3(), speed: new Vector3(), side: 1 };
  const glance = new Vector2();
  let glanced = -9;
  let clock = 0;
  let highest = 60;
  const player = new Player(sound, {
    press(pitch) {
      const color = NOTE_COLORS[pitch % 12];
      hue.copy(color);
      highest = pitch;
      synth.press(pitch - LOWEST, color);
      stage.press(pitch - LOWEST, color);
      const key = synth.keys[pitch - LOWEST];
      if (key) glance.set(key.mesh.position.x / 11, -0.75);
      glanced = clock;
      if (!calm) {
        head.side *= -1;
        head.speed.x += head.side * 5;
        head.speed.z += 5.5;
      }
      $('hint').classList.add('done');
    },
    lift(pitch) {
      synth.lift(pitch - LOWEST);
      stage.lift(pitch - LOWEST);
    },
    words: (line, lit) => synth.show(line, lit),
    song(on) {
      $('song').textContent = on ? 'Stop the song' : 'Play a song';
    },
  });

  let octave = 60;
  const printLetters = () => synth.print(new Map(LAYOUT.map(([, letter], i) => [octave + i - LOWEST, letter])));
  printLetters();
  const shift = (by) => {
    const next = Math.min(LOWEST + COUNT - 13, Math.max(LOWEST, octave + by));
    if (next === octave) return;
    octave = next;
    printLetters();
  };

  // Computer keys.
  addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('select')) return;
    const index = LAYOUT.findIndex(([code]) => code === event.code);
    if (index >= 0) {
      event.preventDefault();
      const pitch = octave + index;
      if (!event.repeat && pitch < LOWEST + COUNT) player.down(event.code, pitch);
      return;
    }
    if (event.code === 'Space' && !event.target.closest?.('button, summary, input')) {
      event.preventDefault();
      player.setPedal(true);
    }
    if (event.repeat) return;
    if (event.code === 'KeyZ') shift(-12);
    if (event.code === 'KeyX') shift(12);
  });
  addEventListener('keyup', (event) => {
    if (event.code === 'Space') player.setPedal(false);
    else player.up(event.code);
    // A Mac does not report letters let go while Command is held.
    if (event.key === 'Meta') player.allUp();
  });
  addEventListener('blur', () => player.allUp());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      player.allUp();
      player.stopSong();
    }
  });

  // Mouse, pen and touch. Sliding across the keys plays each one.
  const ray = new Raycaster();
  const pointer = new Vector2();
  const touching = new Map();
  const keyMeshes = synth.keys.map((key) => key.mesh);
  const aim = (event) => {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
  };
  const keyUnder = (event) => {
    aim(event);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects(keyMeshes, false)[0]?.object.userData.key ?? null;
  };
  canvas.addEventListener('pointerdown', (event) => {
    sound.wake();
    const key = keyUnder(event);
    if (key === null) return;
    // The keys take this touch, so the view does not turn as well.
    event.stopImmediatePropagation();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    touching.set(event.pointerId, key);
    player.down(`p${event.pointerId}`, LOWEST + key);
  }, { capture: true });
  canvas.addEventListener('pointermove', (event) => {
    if (!touching.has(event.pointerId)) {
      aim(event);
      if (event.pointerType === 'mouse' && !event.buttons) canvas.style.cursor = keyUnder(event) === null ? '' : 'pointer';
      return;
    }
    event.stopImmediatePropagation();
    const key = keyUnder(event);
    if (key === touching.get(event.pointerId)) return;
    player.up(`p${event.pointerId}`);
    touching.set(event.pointerId, key);
    if (key !== null) player.down(`p${event.pointerId}`, LOWEST + key);
  }, { capture: true });
  const letGo = (event) => {
    if (!touching.delete(event.pointerId)) return;
    player.up(`p${event.pointerId}`);
  };
  canvas.addEventListener('pointerup', letGo, { capture: true });
  canvas.addEventListener('pointercancel', letGo, { capture: true });

  // The panel.
  const slider = (id, act) => {
    const input = $(id);
    const change = () => act(Number(input.value));
    input.addEventListener('input', change);
    change();
  };
  slider('shriek', (shriek) => sound.set({ shriek }));
  slider('grit', (grit) => sound.set({ grit }));
  slider('vibrato', (vibrato) => sound.set({ vibrato }));
  slider('echo', (value) => sound.setEcho(value));
  slider('volume', (value) => sound.setVolume(value));
  $('words').addEventListener('change', (event) => {
    player.stopSong();
    player.setWords(event.target.value);
    canvas.focus({ preventScroll: true }); // so the letters play again
  });
  $('bass').addEventListener('change', (event) => player.setBass(event.target.checked));
  $('song').addEventListener('click', () => (player.song ? player.stopSong() : player.playSong()));

  await sound.load();

  let last = performance.now();
  const look = new Vector2();
  const goalHue = new Color();
  const frame = (now = performance.now()) => {
    const elapsed = (now - last) / 1000;
    last = now;
    const step = Math.min(0.05, Math.max(0, elapsed));
    clock += step;
    player.update();
    const level = sound.singing ? sound.level : 0;
    const open = sound.singing ? sound.mouth : null;
    const loud = Math.min(1, level * 9);
    goalHue.copy(open ? hue : IDLE);

    // The head is on a spring, and every note gives it a knock.
    for (let i = 0; i < 4; i++) {
      const dt = step / 4;
      head.speed.addScaledVector(head.at, -46 * dt).multiplyScalar(Math.exp(-3.4 * dt));
      head.at.addScaledVector(head.speed, dt);
    }
    const sway = calm ? 0 : Math.sin(clock * 0.8) * 0.12;
    synth.head.rotation.set(head.at.z * 0.04 - 0.02 - loud * 0.02, 0, -(head.at.x + sway) * 0.045);
    hair.userData.update(step, clock, new Vector3(head.at.x + sway, 0, head.at.z).multiplyScalar(1.1), { wind: calm ? 0 : loud * 0.5, hue: goalHue, loud });

    look.copy(clock - glanced < 1.3 ? glance : pointer);
    glasses.update(step, clock, { wave: sound.readWave(), level, hue: goalHue, look, strain: open && highest >= 77 ? 0.55 : 0 });
    mouth.update(step, open, level, clock);
    synth.update(step);
    stage.update(step, clock, { level, hue: goalHue, calm });
    controls.update();
    composer.render(step);
    if (resolution.frame(elapsed)) {
      resize();
      if (resolution.scale < 0.6) hair.geometry.instanceCount = Math.min(hair.geometry.instanceCount, 7000);
    }
  };
  renderer.setAnimationLoop(frame);
  message.hidden = true;
  $('panel').hidden = $('hint').hidden = $('song').hidden = false;
  if (import.meta.env.DEV) window.demo = { sound, player, synth, stage, mouth, glasses, hair, camera, controls, scene, renderer, composer, frame };
}

start().catch((error) => {
  console.error(error);
  message.hidden = false;
  message.textContent = 'This demo needs a browser with WebGL 2 and Web Audio. Please try a recent version of Chrome, Edge, Safari or Firefox.';
});
