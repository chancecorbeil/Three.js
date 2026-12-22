// A photo studio to put things in: renderer, camera, floor, lighting and loop.

import {
  BackSide, CanvasTexture, CircleGeometry, Color, DirectionalLight, Mesh, MeshStandardMaterial, NeutralToneMapping,
  PerspectiveCamera, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, VSMShadowMap, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { KEY_DIRECTION, studioGLSL } from './glsl.js';

/** The studio from glsl.js as an environment map, so ordinary materials reflect the same room. */
function studioEnvironment(renderer) {
  const room = new Mesh(
    new SphereGeometry(10, 64, 32),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        ${studioGLSL}
        void main() { gl_FragColor = vec4(studio(normalize(vDir)), 1.0); }`,
    }),
  );
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(new Scene().add(room), 0, 0.1, 100);
  generator.dispose();
  room.geometry.dispose();
  room.material.dispose();
  return texture;
}

/** A floor that fades into the background, so no horizon shows. */
function createFloor(color, radius, envMap) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const fade = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.35, '#fff');
  fade.addColorStop(1, '#000');
  context.fillStyle = fade;
  context.fillRect(0, 0, 256, 256);

  const floor = new Mesh(
    new CircleGeometry(radius, 96),
    // Its own, dimmer share of the room light, so shadows stay visible.
    new MeshStandardMaterial({
      color, roughness: 1, envMap, envMapIntensity: 0.5, alphaMap: new CanvasTexture(canvas), transparent: true,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.renderOrder = -1;
  return floor;
}

/**
 * @param canvas the canvas to draw on; its CSS size sets the resolution
 * @param options.background colour of the room
 * @param options.position where the camera starts
 * @param options.target what it looks at
 * @param options.reach half the width, in units, that shadows cover
 */
export function createStage(canvas, { background = '#dedad7', position = [0, 2.6, 8], target = [0, 0.9, 0], reach = 5 } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;

  const scene = new Scene();
  scene.background = new Color(background);
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.75;

  const key = new DirectionalLight('#fffdfb', 2.3);
  key.position.set(...KEY_DIRECTION).multiplyScalar(reach * 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 16;
  key.shadow.blurSamples = 24;
  key.shadow.normalBias = 0.01;
  key.shadow.bias = -0.0005;
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 5 });
  scene.add(key);

  const floor = createFloor(background, reach * 4, scene.environment);
  scene.add(floor);

  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const aim = new Vector3(...target);
  const offset = new Vector3(...position).sub(aim);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(aim);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  controls.minDistance = offset.length() * 0.4;

  // Stand further back on narrow screens, so the same width still fits.
  let standBack = 0;
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const wanted = Math.max(1, 1.4 / camera.aspect);
    if (!standBack) camera.position.copy(aim).add(offset.multiplyScalar(wanted));
    else camera.position.sub(aim).multiplyScalar(wanted / standBack).add(aim);
    controls.maxDistance = offset.length() * 2.5;
    standBack = wanted;
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  return {
    renderer, scene, camera, controls, key, floor,

    /** Calls `update(dt, time)` in seconds before each frame. */
    run(update) {
      let last;
      let time = 0;
      renderer.setAnimationLoop((now) => {
        // After a pause, carry on rather than jump.
        const dt = last === undefined ? 0 : Math.min((now - last) / 1000, 0.05);
        last = now;
        time += dt;
        update?.(dt, time);
        controls.update();
        renderer.render(scene, camera);
      });
    },
  };
}

/** Runs a demo's `start`, and shows a plain message if the browser can't. */
export function launch(start) {
  try {
    start();
  } catch (error) {
    console.error(error);
    const message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;margin:0;padding:24px;text-align:center;font:18px/1.4 system-ui,sans-serif';
    message.textContent = 'This demo could not start. It needs a browser with WebGL 2.';
    document.body.append(message);
  }
}
