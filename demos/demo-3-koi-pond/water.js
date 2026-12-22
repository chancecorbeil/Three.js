// The water: ripples that spread and bounce, small waves across the whole
// pond, and the net of light they throw on the floor.

import {
  AddEquation, BufferGeometry, Camera, CustomBlending, DynamicDrawUsage, Float32BufferAttribute, GLSL3, HalfFloatType,
  InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor,
  RawShaderMaterial, Uint32BufferAttribute, Vector2, Vector4, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { randomizer } from '../../shared/random.js';
import {
  causticsShader, causticsVertexShader, rippleShader, splashShader, splashVertexShader, surfaceShader,
} from './shaders.js';

const RIPPLE_DETAIL = 48; // ripple map pixels per unit
const SURFACE_DETAIL = 80;
const CAUSTIC_DETAIL = 88;
const CAUSTIC_MESH = 34; // squares per unit
const STEP = 1 / 120; // seconds of ripple movement at a time
const WAVES = 44;
const MAX_SPLASHES = 160;

/**
 * How the water moves. `slope(length, wind)` is how steep waves of that length
 * are, where `wind` is 1 for waves going with the wind and 0 for the rest.
 * `focus` sharpens the light on the floor. `source` stirs the water by itself.
 */
export const WATERS = [
  { name: 'Glassy', slope: (l) => 0.010 * Math.exp(-(((l - 2.2) / 1.3) ** 2)), focus: 1.5 },
  { name: 'Dappled', slope: (l) => 0.021 * Math.exp(-(((l - 1.1) / 0.8) ** 2)) + 0.004, focus: 1.25 },
  {
    name: 'Breeze',
    slope: (l, wind) => (wind ? 0.036 * Math.exp(-(((l - 0.5) / 0.4) ** 2)) + 0.012 : 0.005),
    focus: 0.85,
  },
  {
    name: 'Rain',
    slope: (l) => 0.007 * Math.exp(-(((l - 1.4) / 1) ** 2)) + 0.002,
    focus: 1.1,
    source({ half, dt, random, splash, carry }) {
      carry.drops = (carry.drops ?? 0) + dt * half.x * half.y * 0.95;
      for (; carry.drops > 1; carry.drops--) {
        splash((random() * 2 - 1) * half.x, (random() * 2 - 1) * half.y, 0.035 + 0.03 * random(), -0.05 - 0.07 * random());
      }
    },
  },
  {
    name: 'Fountain',
    slope: (l) => 0.004 * Math.exp(-(((l - 1.8) / 1) ** 2)) + 0.001,
    focus: 1.1,
    source: ({ half, dt, time, splash }) => splash(half.x * 0.2, half.y * 0.16, 0.12, Math.sin(time * 13) * dt * 0.48),
  },
  {
    name: 'Crossing rings',
    slope: (l) => 0.003 * Math.exp(-(((l - 1.8) / 1) ** 2)) + 0.0008,
    focus: 1,
    source({ half, dt, time, splash }) {
      const strength = Math.sin(time * 14.5) * dt * 0.5;
      for (const [x, y] of [[-0.42, 0.25], [0.42, -0.1], [0.02, -0.6]]) splash(half.x * x, half.y * y, 0.105, strength);
    },
  },
];

export class Water {
  constructor(renderer, seed) {
    this.renderer = renderer;
    this.choice = 0;
    this.time = 0;
    this.late = 0;
    this.carry = {};
    this.random = randomizer(seed);
    this.half = new Vector2(1, 1);
    const target = (minFilter = LinearFilter) =>
      new WebGLRenderTarget(4, 4, {
        type: HalfFloatType, minFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: minFilter !== LinearFilter,
      });
    this.ripples = [target(), target()];
    this.surface = target(LinearMipmapLinearFilter);
    this.caustics = target(LinearMipmapLinearFilter);

    // Half the waves go roughly with the wind, half go anywhere.
    this.waves = Array.from({ length: WAVES }, (_, i) => {
      const wind = i % 2;
      const length = 0.24 * (3.4 / 0.24) ** ((i + this.random()) / WAVES);
      const angle = wind ? -0.6 + (this.random() + this.random() - 1) * 0.95 : (i * 2.39996 + this.random()) % (Math.PI * 2);
      const k = (Math.PI * 2) / length;
      // Real water: long waves travel by weight, tiny ones by surface tension. Slowed down to be calmer.
      return { wind, length, k, angle, rate: 0.36 * Math.sqrt(32 * k + 0.02 * k ** 3), start: this.random() * 6.283, slope: 0 };
    });
    this.focus = 1;

    const half = { value: this.half };
    const waves = { value: this.waves.map(() => new Vector4()) };
    this.uniforms = {
      ripple: { uRipples: { value: null }, uFloating: { value: null }, uTexel: { value: new Vector2() } },
      surface: { uRipples: { value: null }, uFloating: { value: null }, uTexel: { value: new Vector2() }, uHalf: half, uWaves: waves },
      caustics: { uSurface: { value: this.surface.texture }, uHalf: half, uFocus: { value: 1 }, uCell: { value: new Vector2() } },
    };
    this.ripplePass = new FullscreenPass(rippleShader, this.uniforms.ripple);
    this.surfacePass = new FullscreenPass(surfaceShader(WAVES), this.uniforms.surface);

    const add = { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, depthTest: false, depthWrite: false };
    this.splashes = [];
    this.splashData = new InstancedBufferAttribute(new Float32Array(MAX_SPLASHES * 4), 4).setUsage(DynamicDrawUsage);
    const quad = new InstancedBufferGeometry();
    quad.setAttribute('position', new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], 2));
    quad.setAttribute('splash', this.splashData);
    this.splashMesh = new Mesh(quad, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: splashVertexShader, fragmentShader: splashShader, uniforms: { uHalf: half }, transparent: true, ...add,
    }));
    this.causticsMesh = new Mesh(new BufferGeometry(), new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: causticsVertexShader, fragmentShader: causticsShader, uniforms: this.uniforms.caustics,
      transparent: true, side: 2, ...add,
    }));
    this.splashMesh.frustumCulled = this.causticsMesh.frustumCulled = false;
    this.camera = new Camera();
    this.splash = (x, y, radius, strength) => {
      if (this.splashes.length < MAX_SPLASHES) this.splashes.push([x, y, radius, strength]);
    };
    this.settle(1);
  }

  /** `floating` is a map of where lily pads cover the water. */
  cover(x, y, floating) {
    this.half.set(x, y);
    const size = (map, detail) => map.setSize(Math.round(x * 2 * detail), Math.round(y * 2 * detail));
    for (const map of this.ripples) size(map, RIPPLE_DETAIL);
    size(this.surface, SURFACE_DETAIL);
    size(this.caustics, CAUSTIC_DETAIL);
    const texel = new Vector2(1 / this.ripples[0].width, 1 / this.ripples[0].height);
    for (const pass of [this.uniforms.ripple, this.uniforms.surface]) {
      pass.uTexel.value.copy(texel);
      pass.uFloating.value = floating;
    }
    this.uniforms.caustics.uCell.value.set((2 * x) / this.caustics.width, (2 * y) / this.caustics.height);
    this.causticsMesh.geometry.dispose();
    this.causticsMesh.geometry = sheet(Math.round(x * 2 * CAUSTIC_MESH), Math.round(y * 2 * CAUSTIC_MESH));
    for (const map of this.ripples) {
      this.renderer.setRenderTarget(map);
      this.renderer.setClearColor(0, 1);
      this.renderer.clear();
    }
  }

  /** Moves the waves towards the chosen water. `share` 1 is all the way. */
  settle(share) {
    const { slope, focus } = WATERS[this.choice];
    for (const wave of this.waves) wave.slope += (slope(wave.length, wave.wind) - wave.slope) * share;
    this.focus += (focus - this.focus) * share;
  }

  update(dt) {
    const { renderer, uniforms, random, splash, half, carry } = this;
    this.time += dt;
    this.settle(1 - Math.exp(-1.6 * dt));
    WATERS[this.choice].source?.({ half, dt, time: this.time, random, splash, carry });
    this.waves.forEach(({ k, angle, slope, rate, start }, i) => {
      const phase = (start - rate * this.time) % (Math.PI * 2);
      uniforms.surface.uWaves.value[i].set(Math.cos(angle) * k, Math.sin(angle) * k, (slope * 1.414) / k, phase);
    });

    renderer.autoClear = false;
    if (this.splashes.length) {
      this.splashes.forEach((values, i) => this.splashData.array.set(values, i * 4));
      this.splashData.needsUpdate = true;
      this.splashMesh.geometry.instanceCount = this.splashes.length;
      renderer.setRenderTarget(this.ripples[0]);
      renderer.render(this.splashMesh, this.camera);
      this.splashes.length = 0;
    }
    this.late = Math.min(this.late + dt, STEP * 6);
    for (; this.late >= STEP; this.late -= STEP) {
      uniforms.ripple.uRipples.value = this.ripples[0].texture;
      this.ripplePass.render(renderer, this.ripples[1]);
      this.ripples.reverse();
    }

    uniforms.surface.uRipples.value = this.ripples[0].texture;
    this.surfacePass.render(renderer, this.surface);
    uniforms.caustics.uFocus.value = this.focus;
    renderer.setRenderTarget(this.caustics);
    renderer.setClearColor(0, 1);
    renderer.clear();
    renderer.render(this.causticsMesh, this.camera);
  }
}

/** A flat grid of squares across the whole map. */
function sheet(columns, rows) {
  const position = new Float32Array((columns + 1) * (rows + 1) * 2);
  const index = new Uint32Array(columns * rows * 6);
  let p = 0;
  let q = 0;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      position[p++] = (i / columns) * 2 - 1;
      position[p++] = (j / rows) * 2 - 1;
      if (i === columns || j === rows) continue;
      const a = j * (columns + 1) + i;
      const c = a + columns + 1;
      // Alternate the diagonal, so the light has no grain.
      index.set((i + j) % 2 ? [a, a + 1, c, a + 1, c + 1, c] : [a, a + 1, c + 1, a, c + 1, c], q);
      q += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 2));
  geometry.setIndex(new Uint32BufferAttribute(index, 1));
  return geometry;
}
