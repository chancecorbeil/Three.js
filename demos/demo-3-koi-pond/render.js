// Draws each frame: shadows from the sun's side, then everything under water,
// then the surface looking down through it, then what floats on top.

import {
  BufferGeometry, Camera, CustomBlending, DynamicDrawUsage, Float32BufferAttribute, GLSL3, HalfFloatType,
  InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  Mesh, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, Scene, SRGBColorSpace, SrcAlphaFactor, UnsignedByteType,
  Vector2, WebGLRenderTarget, ZeroFactor,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { bodyGeometry, finGeometry } from './geometry.js';
import {
  bodyShader, bodyVertexShader, finShader, finVertexShader, floatShader, floatShadowShader, floatVertexShader,
  floorBakeShader, floorShader, floorVertexShader, pondShader, shadowShader,
} from './shaders.js';

const SHADOW_DETAIL = 80; // map pixels per unit
const FLOOR_WIDTH = 3072;
const SPILL = 0.16; // units drawn beyond the edge of the view
const BELOW_LIMIT = 1500; // most rows of pixels for the picture under water, which the surface softens anyway

export class PondRenderer {
  constructor(renderer, { skins, school, lilies, water }) {
    Object.assign(this, { renderer, school, lilies });
    renderer.sortObjects = false; // drawn in the order they were added
    this.shadow = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
    this.floating = new WebGLRenderTarget(4, 4, { type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: true });
    this.below = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, samples: 4 });
    this.floor = new WebGLRenderTarget(4, 4, {
      type: UnsignedByteType, colorSpace: SRGBColorSpace, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
      generateMipmaps: true, depthBuffer: false,
    });
    this.uniforms = {
      uHalf: { value: new Vector2(1, 1) },
      uCenter: { value: new Vector2() },
      uExtent: { value: new Vector2(1, 1) },
      uKoi: { value: school.texture },
      uSkins: { value: skins.texture },
      uShadow: { value: this.shadow.texture },
      uCaustics: { value: water.caustics.texture },
      uFloating: { value: this.floating.texture },
      uSurface: { value: water.surface.texture },
      uFloor: { value: this.floor.texture },
      uSpill: { value: new Vector2(1, 1) },
      uBelow: { value: this.below.texture },
    };
    this.floorPass = new FullscreenPass(floorBakeShader, this.uniforms);
    this.pondPass = new FullscreenPass(pondShader, this.uniforms);

    const material = (vertexShader, fragmentShader, options = {}) =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: this.uniforms, side: 2, ...options });
    const scene = (...meshes) => {
      const group = new Scene();
      group.matrixWorldAutoUpdate = false;
      for (const [geometry, surface] of meshes) {
        const mesh = new Mesh(geometry, surface);
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      return group;
    };
    // Alpha holds the depth of what is there, so blending must leave it alone.
    const seeThrough = {
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    };
    this.bodies = bodyGeometry();
    this.fins = finGeometry();
    const floor = new BufferGeometry();
    floor.setAttribute('position', new Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2));

    this.floats = new InstancedBufferGeometry();
    this.floats.setAttribute('position', new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], 2));
    this.floatData = new InstancedInterleavedBuffer(lilies.data, 8).setUsage(DynamicDrawUsage);
    this.floats.setAttribute('place', new InterleavedBufferAttribute(this.floatData, 4, 0));
    this.floats.setAttribute('kind', new InterleavedBufferAttribute(this.floatData, 4, 4));

    const sun = { defines: { FROM_SUN: '' } };
    this.shadowScene = scene(
      [this.bodies, material(bodyVertexShader, shadowShader, sun)],
      [this.fins, material(finVertexShader, shadowShader, sun)],
      [this.floats, material(floatVertexShader, floatShadowShader, sun)],
    );
    this.belowScene = scene(
      [this.bodies, material(bodyVertexShader, bodyShader)],
      [floor, material(floorVertexShader, floorShader)],
      [this.fins, material(finVertexShader, finShader, seeThrough)],
    );
    this.floatScene = scene([this.floats, material(floatVertexShader, floatShader, { transparent: true, depthTest: false, depthWrite: false })]);
    this.maskScene = scene([this.floats, material(floatVertexShader, floatShadowShader, { defines: { MASK: '' }, depthTest: false })]);
    this.camera = new Camera();
  }

  /** Sizes every map to an area this far from the middle. */
  cover(x, y) {
    this.uniforms.uHalf.value.set(x, y);
    this.shadow.setSize(Math.round(x * 2 * SHADOW_DETAIL), Math.round(y * 2 * SHADOW_DETAIL));
    this.floating.setSize(Math.round(x * 2 * 48), Math.round(y * 2 * 48));
    const width = x > y ? FLOOR_WIDTH : Math.round((FLOOR_WIDTH * x) / y);
    this.floor.setSize(width, Math.round((width * y) / x));
    this.floorPass.render(this.renderer, this.floor);
  }

  resize(width, height) {
    const scale = Math.min(1, BELOW_LIMIT / Math.min(width, height));
    this.below.setSize(Math.round(width * scale), Math.round(height * scale));
  }

  #draw(scene, target, clear) {
    const { renderer } = this;
    renderer.setRenderTarget(target);
    if (clear !== undefined) {
      renderer.setClearColor(0, 1);
      renderer.clear();
      if (clear) renderer.getContext().clearBufferfv(renderer.getContext().COLOR, 0, [clear, 0, 0, 1]);
    }
    renderer.render(scene, this.camera);
  }

  /** Call before the water moves: it needs to know what is floating where. */
  prepare() {
    this.bodies.instanceCount = this.fins.instanceCount = this.school.quantity;
    this.floats.instanceCount = this.lilies.count;
    this.floatData.needsUpdate = true;
    this.renderer.autoClear = false;
    const { uCenter, uExtent, uHalf } = this.uniforms;
    const view = [uCenter.value, uExtent.value];
    uCenter.value = new Vector2();
    uExtent.value = uHalf.value;
    this.#draw(this.maskScene, this.floating, 0);
    [uCenter.value, uExtent.value] = view;
  }

  render(center, extent) {
    this.uniforms.uCenter.value.copy(center);
    const { uExtent, uSpill } = this.uniforms;
    this.#draw(this.shadowScene, this.shadow, -10);
    uExtent.value.copy(extent).addScalar(SPILL);
    uSpill.value.copy(extent).divide(uExtent.value);
    this.#draw(this.belowScene, this.below, 0);
    uExtent.value.copy(extent);
    this.pondPass.render(this.renderer, null);
    this.#draw(this.floatScene, null);
  }
}
