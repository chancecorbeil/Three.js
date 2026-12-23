// The concert around it: haze, lamps, a laser for every key, and a backline of
// tumble dryers standing where the amplifiers would be.

import {
  AdditiveBlending, BackSide, BoxGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, PointLight, Scene, ShaderMaterial, SphereGeometry, SpotLight, TorusGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { randomizer } from '../../shared/random.js';
import { COUNT } from './synth.js';

const FLOOR = -6.4;

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  float smoke(vec2 p) { return 0.5 * noise(p) + 0.27 * noise(p * 2.1 + 7.0) + 0.15 * noise(p * 4.3 + 3.0) + 0.08 * noise(p * 8.7); }`;

/** What shiny things reflect: dark hall, a warm bank of lamps, a cool side. */
function reflections(renderer) {
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(50, 32, 16), new MeshBasicMaterial({ color: '#0d0608', side: BackSide })));
  const panel = (color, power, w, h, x, y, z) => {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel('#fff0dc', 9, 22, 5, -6, 26, 20);
  panel('#ffd9ae', 5, 5, 16, -30, 8, 12);
  panel('#ff7a30', 5, 6, 20, 32, 6, 2);
  panel('#ff4a20', 3, 40, 3, 0, 10, -34);
  panel('#5fb8b0', 1.6, 14, 5, 14, 20, 28);
  panel('#3a1a14', 1, 80, 80, 0, -20, 0);
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene, 0.015, 0.1, 100);
  generator.dispose();
  return texture;
}

export class Stage {
  constructor(renderer, scene) {
    this.group = new Group();
    scene.add(this.group);
    scene.environment = reflections(renderer);
    scene.environmentIntensity = 0.5;
    this.time = { value: 0 };
    this.glow = { value: new Color('#c4501c') };
    this.loud = { value: 0 };
    this.#lamps(scene);
    this.#hall();
    this.#floor();
    this.#dryers();
    this.#beams();
    this.#lasers();
  }

  #lamps(scene) {
    const key = new SpotLight('#ffe9cf', 2300, 90, 0.52, 0.6, 1.9);
    key.position.set(-9, 26, 24);
    key.target.position.set(0, 2, -4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 15;
    key.shadow.camera.far = 60;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 5;
    const side = new DirectionalLight('#ff8a3c', 0.5);
    side.position.set(18, 9, -6);
    this.spill = new PointLight('#ffffff', 0, 40, 1.4);
    this.spill.position.set(0, 15, 9);
    scene.add(key, key.target, side, this.spill, new HemisphereLight('#6b3a2c', '#120a0a', 0.6));
  }

  #hall() {
    const hall = new Mesh(new PlaneGeometry(240, 120), new ShaderMaterial({
      uniforms: { time: this.time, glow: this.glow, loud: this.loud },
      depthWrite: false,
      vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float time, loud; uniform vec3 glow; varying vec2 at; ${NOISE}
        void main() {
          float mist = smoke(at * 0.055 + vec2(time * 0.03, -time * 0.012)) * 0.7 + 0.45 * smoke(at * 0.14 - vec2(time * 0.05, 0.0));
          float middle = exp(-dot(at * vec2(0.026, 0.045), at * vec2(0.026, 0.045)));
          vec3 color = vec3(0.012, 0.006, 0.009) + vec3(0.42, 0.075, 0.022) * middle * mist * mist * 0.5;
          color += glow * middle * mist * loud * 0.13;
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    hall.position.set(0, 10, -42);
    this.group.add(hall);
  }

  #floor() {
    const floor = new Mesh(new PlaneGeometry(200, 90).rotateX(-Math.PI / 2), new MeshPhysicalMaterial({ color: '#120b0c', roughness: 0.36, metalness: 0.3, envMapIntensity: 0.5 }));
    floor.position.set(0, FLOOR, -8);
    floor.receiveShadow = true;
    // The road case it stands on.
    const board = new MeshPhysicalMaterial({ color: '#141216', roughness: 0.7 });
    const metal = new MeshStandardMaterial({ color: '#c9c6c2', roughness: 0.3, metalness: 1 });
    const box = new Mesh(new BoxGeometry(25, 4.3, 12), board);
    box.position.set(0, FLOOR + 2.25, -6);
    box.castShadow = box.receiveShadow = true;
    this.group.add(floor, box);
    const bar = (w, h, d, x, y, z) => {
      const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.08), metal);
      mesh.position.set(x, FLOOR + 2.25 + y, -6 + z);
      this.group.add(mesh);
    };
    for (const y of [-2.1, 2.1]) bar(25.2, 0.3, 0.3, 0, y, 6);
    for (const x of [-12.5, 12.5]) {
      bar(0.3, 4.4, 0.3, x, 0, 6);
      for (const y of [-2.1, 2.1]) bar(0.3, 0.3, 12, x, y, 0);
    }
    for (const x of [-7, 7]) bar(1.6, 0.9, 0.14, x, 0, 6);
  }

  #dryers() {
    const random = randomizer(74);
    const enamel = new MeshPhysicalMaterial({ color: '#8f877c', roughness: 0.35, clearcoat: 0.7 });
    const chrome = new MeshStandardMaterial({ color: '#eae7e2', roughness: 0.2, metalness: 1 });
    const inside = new MeshStandardMaterial({ color: '#4a382b', emissive: '#ff8a3a', emissiveIntensity: 0.1, roughness: 0.6, side: DoubleSide });
    const dark = new MeshStandardMaterial({ color: '#1b1719', roughness: 0.5 });
    const glass = new MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.12, roughness: 0.05, clearcoat: 1 });
    const cloth = new PlaneGeometry(1.7, 1.5, 12, 12);
    const p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [p.getX(i), p.getY(i)];
      p.setZ(i, 0.28 * Math.sin(x * 2.6 + y) + 0.22 * Math.cos(y * 3.4 - x * 1.4));
      p.setX(i, x * (0.75 + 0.2 * Math.sin(y * 3)));
    }
    cloth.computeVertexNormals();
    this.drums = [];
    const colors = ['#c8202c', '#f2c14b', '#1f8f86', '#f4efe6', '#e8702a', '#2c3f8f', '#d95a8a'];
    for (const [x, level, turn] of [[-13.6, 0, 0.16], [-13.6, 1, 0.16], [-20.4, 0, 0.3], [-20.4, 1, 0.3], [13.6, 0, -0.16], [13.6, 1, -0.16], [20.4, 0, -0.3], [20.4, 1, -0.3]]) {
      const dryer = new Group();
      dryer.position.set(x, FLOOR + 4.05 + level * 8.15, -25 + Math.abs(x) * 0.12);
      dryer.rotation.y = turn;
      const body = new Mesh(new RoundedBoxGeometry(6.5, 8, 5.5, 5, 0.3), enamel);
      const door = new Mesh(new TorusGeometry(2.2, 0.3, 20, 72), chrome);
      door.position.set(0, -0.7, 2.86);
      // The drum is a shallow bowl sitting just proud of the front.
      const drum = new Mesh(new CylinderGeometry(2.15, 2.0, 1.0, 48, 1, true).rotateX(Math.PI / 2), inside);
      drum.position.set(0, -0.7, 2.9);
      const back = new Mesh(new CircleGeometry(2.2, 48), inside);
      back.position.set(0, -0.7, 2.78);
      const pane = new Mesh(new SphereGeometry(4, 32, 16, 0, Math.PI * 2, 0, 0.58).rotateX(Math.PI / 2).translate(0, 0, -3.35), glass);
      pane.position.set(0, -0.7, 3.0);
      const strip = new Mesh(new RoundedBoxGeometry(5.7, 1.1, 0.16, 3, 0.07), dark);
      strip.position.set(0, 3, 2.75);
      dryer.add(body, door, drum, back, pane, strip);
      for (const at of [-2.2, -1.2, 2.1]) {
        const knob = new Mesh(new CylinderGeometry(0.33, 0.36, 0.3, 24).rotateX(Math.PI / 2), chrome);
        knob.position.set(at, 3, 2.95);
        dryer.add(knob);
      }
      const lamp = new Mesh(new SphereGeometry(0.12, 12, 8), new MeshBasicMaterial({ color: new Color('#ff5a2c').multiplyScalar(3) }));
      lamp.position.set(0.6, 3, 2.86);
      dryer.add(lamp);
      const wash = Array.from({ length: 5 }, () => {
        const color = new Color(colors[Math.floor(random() * colors.length)]);
        const mesh = new Mesh(cloth, new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.14, roughness: 0.9, side: DoubleSide }));
        dryer.add(mesh);
        return { mesh, at: random() * 6.28, speed: 1.7 + random() * 0.9, spin: random() * 6 };
      });
      body.castShadow = body.receiveShadow = true;
      this.group.add(dryer);
      this.drums.push({ wash, drum });
    }
  }

  #beams() {
    this.beams = [];
    const geometry = new CylinderGeometry(0.35, 4.2, 40, 40, 1, true).translate(0, -20, 0);
    for (let i = 0; i < 6; i++) {
      const mesh = new Mesh(geometry, new ShaderMaterial({
        uniforms: { time: this.time, loud: this.loud, tint: { value: new Color(['#ff9a3d', '#ff5a26', '#ffc37a'][i % 3]) }, seed: { value: i * 3.7 } },
        transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
        vertexShader: /* glsl */ `
          varying float down, facing; varying vec2 at;
          void main() {
            down = -position.y / 40.0;
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            facing = abs(dot(normalize(normalMatrix * normal), normalize(view.xyz)));
            at = (modelMatrix * vec4(position, 1.0)).xy;
            gl_Position = projectionMatrix * view;
          }`,
        fragmentShader: /* glsl */ `
          uniform float time, seed, loud; uniform vec3 tint; varying float down, facing; varying vec2 at; ${NOISE}
          void main() {
            float mist = smoke(at * 0.22 + vec2(time * 0.12 + seed, time * 0.05));
            float strength = pow(max(facing, 0.0), 2.2) * (1.0 - smoothstep(0.15, 0.95, down)) * (0.25 + 1.3 * mist * mist) * (0.07 + 0.09 * loud);
            gl_FragColor = vec4(tint * strength, 1.0);
          }`,
      }));
      const x = (i - 2.5) * 8.4;
      mesh.position.set(x, 27, -17);
      this.group.add(mesh);
      this.beams.push({ mesh, lean: -x * 0.013, seed: i });
    }
  }

  #lasers() {
    this.lasers = Array.from({ length: COUNT }, (_, i) => {
      const uniforms = { time: this.time, hue: { value: new Color() }, power: { value: 0 } };
      const mesh = new Mesh(new PlaneGeometry(0.9, 90).translate(0, 45, 0), new ShaderMaterial({
        uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
        vertexShader: 'varying vec2 at; void main() { at = vec2(position.x / 0.45, position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float time, power; uniform vec3 hue; varying vec2 at; ${NOISE}
          void main() {
            float mist = 0.45 + 1.1 * smoke(vec2(at.y * 0.35 - time * 0.8, time * 0.3 + hue.r * 9.0));
            float core = exp(-at.x * at.x * 260.0), halo = exp(-abs(at.x) * 7.0) - 0.0009;
            vec3 color = (hue * 2.6 + 0.5) * core + hue * 0.42 * max(halo, 0.0);
            gl_FragColor = vec4(color * mist * power * smoothstep(0.0, 3.0, at.y) * exp(-at.y * 0.018), 1.0);
          }`,
      }));
      const t = i / (COUNT - 1) - 0.5;
      mesh.position.set(t * 12, 3, -15);
      mesh.rotation.z = -t * 2.9;
      mesh.visible = false;
      this.group.add(mesh);
      return { mesh, uniforms, base: -t * 2.9, on: 0, power: 0 };
    });
  }

  press(index, hue) {
    const laser = this.lasers[index];
    if (!laser) return;
    laser.on++;
    laser.uniforms.hue.value.copy(hue);
  }

  lift(index) {
    const laser = this.lasers[index];
    if (laser) laser.on = Math.max(0, laser.on - 1);
  }

  update(step, time, { level, hue, calm }) {
    this.time.value = time;
    this.loud.value += (Math.min(1, level * 9) - this.loud.value) * Math.min(1, step * 8);
    this.glow.value.lerp(hue, Math.min(1, step * 5));
    this.spill.color.copy(this.glow.value);
    this.spill.intensity = this.loud.value * 45;
    for (const laser of this.lasers) {
      const goal = laser.on ? 0.55 + 0.5 * this.loud.value : 0;
      laser.power += (goal - laser.power) * Math.min(1, step * (goal ? 26 : 5));
      laser.mesh.visible = laser.power > 0.004;
      laser.uniforms.power.value = laser.power;
      laser.mesh.rotation.z = laser.base + (calm ? 0 : 0.03 * Math.sin(time * 1.1 + laser.base * 4));
    }
    for (const { mesh, lean, seed } of this.beams) mesh.rotation.set(0.1, 0, lean + (calm ? 0 : 0.16 * Math.sin(time * 0.37 + seed * 1.9)));
    const rush = 1 + this.loud.value * 0.8;
    for (const { wash } of this.drums) for (const piece of wash) {
      // Carried up one side, then dropped.
      piece.at = (piece.at + step * piece.speed * rush) % (Math.PI * 2);
      const a = piece.at;
      const fall = a > 3.6 ? Math.sin(((a - 3.6) / 2.68) * Math.PI) * 0.8 : 0;
      piece.mesh.position.set(-Math.sin(a) * (1.15 - fall * 0.5), -0.7 - Math.cos(a) * 1.15 - fall * 0.7, 3.12);
      piece.mesh.rotation.set(0.25 * Math.sin(a * 2 + piece.spin), 0.25 * Math.cos(a + piece.spin), a * 1.4 + piece.spin);
      piece.mesh.scale.set(0.95, 0.95, 0.35);
    }
  }
}
