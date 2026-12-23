// Draws a frame:
//   shadows   what the sun sees. For the looping machines it is drawn three
//             times, one loop apart, because the machine follows on from itself
//   corners   how enclosed each spot is, so crevices are dark
//   metal     the wall and everything solid
//   glass     water, gems and marbles, which bend that picture, then panes
//   glow      bright spots spill a little light

import {
  Camera, CustomBlending, DepthTexture, FloatType, GLSL3, HalfFloatType, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  NearestFilter, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, RawShaderMaterial, RedFormat, Scene, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { blurGLSL, finishGLSL } from '../../shared/glsl.js';
import { CUTS, STONES } from './gems.js';
import { clearVertex, gemFragment, marbleFragment, paneFragment, waterFragment } from './glass.js';
import { LAMPS, metalFragment, metalVertex, plainFragment, plainVertex } from './metal.js';
import { Workshop, bakeCorrosion } from './room.js';

const SHADOW_SIZE = 2048;
export const SUN = new Vector3(0.30, 0.80, 0.52).normalize();
const DAY = new Vector3(1.0, 0.93, 0.82).multiplyScalar(3.1);
const MOON = new Vector3(0.45, 0.62, 1.0).multiplyScalar(0.22);

export class MachineRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    renderer.autoClear = false;
    renderer.sortObjects = false;
    const { corrosion, bumps } = bakeCorrosion(renderer);
    this.workshop = new Workshop(renderer);
    const picture = (options = {}) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...options });
    const mipped = { minFilter: LinearMipmapLinearFilter, generateMipmaps: true };
    this.main = picture({ depthBuffer: true, samples: 4 });
    this.behind = picture(mipped);
    this.glow = picture(mipped);
    this.surface = picture({ type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true });
    const gray = { type: UnsignedByteType, format: RedFormat };
    this.corners = [picture(gray), picture(gray)];
    const depthTexture = new DepthTexture(SHADOW_SIZE, SHADOW_SIZE);
    depthTexture.compareFunction = LessEqualCompare;
    depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
    this.shadow = new WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, { depthTexture });

    this.uniforms = Object.fromEntries(Object.entries({
      uTurn: 0, uTime: 0, uJoin: 1, uBurst: 0, uGrow: 1, uRust: 0.6, uBare: 0, uNight: 0,
      uKnock: new Vector4(0, 0, 0, 99), uCopy: new Vector3(),
      uToEye: new Vector3(1, 1, 1).normalize(), uView: new Vector3(1, 1, 1),
      uCamera: new Matrix4(), uSunCamera: new Matrix4(), uSunDir: SUN, uSun: DAY.clone(), uPaint: new Vector3(),
      uRoom: this.workshop.texture, uCorrosion: corrosion, uBumps: bumps, uShadow: depthTexture,
      uCorners: this.corners[0].texture, uBehind: this.behind.texture, uResolution: new Vector2(1, 1),
      uLamps: Array.from({ length: LAMPS }, () => new Vector4(0, 0, 0, 0)), uLampColors: Array.from({ length: LAMPS }, () => new Vector3()),
      uStones: [...Object.values(STONES), [0, 0, 0]].map((c) => new Vector3(...c)),
    }).map(([name, value]) => [name, { value }]));

    const material = (vertexShader, fragmentShader, { uniforms, ...options } = {}) =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: { ...this.uniforms, ...uniforms }, blending: NoBlending, ...options });
    this.materials = {
      metal: material(metalVertex, metalFragment),
      water: material(clearVertex, waterFragment),
      marble: material(clearVertex, marbleFragment),
      pane: material(clearVertex, paneFragment, {
        depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
      }),
      ...Object.fromEntries(Object.entries(CUTS).map(([cut, facets]) => [
        `gem:${cut}`, material(clearVertex, gemFragment(facets.length), { uniforms: { uFacets: { value: facets.map((f) => new Vector4(...f)) } } }),
      ])),
    };
    this.fromSun = material(plainVertex, plainFragment, { defines: { FROM_SUN: '' }, side: 2, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 6 });
    this.fromEye = material(plainVertex, plainFragment);
    this.camera = new Camera();
    this.sunCamera = new OrthographicCamera();
    this.scenes = Object.fromEntries(['metal', 'clear', 'panes', 'marbles'].map((name) => {
      const scene = new Scene();
      scene.matrixWorldAutoUpdate = false;
      return [name, scene];
    }));
    this.#passes();
  }

  #passes() {
    const { uniforms } = this;
    this.uPixels = { value: 100 }; // pixels per unit, at full size
    this.uWall = { value: new Vector4(1, 0, 0, 0) };
    this.wall = new FullscreenPass(/* glsl */ `
      uniform float uNight;
      uniform vec2 uResolution;
      uniform vec4 uWall; // units across per half height, offset, how square-on the view is
      // Tumbling blocks pressed into plaster, on the same grid the machine is built on.
      float relief(vec2 p) {
        vec2 s = vec2(0.8660254, 1.5);
        // From the nearest middle of a hexagon, which side of its block is this?
        vec2 a = mod(p, s * 2.0) - s, b = mod(p - s, s * 2.0) - s;
        vec2 h = dot(a, a) < dot(b, b) ? a : b;
        return floor(mod(atan(h.y, h.x) - 0.5235988, 6.2831853) / 2.0943951);
      }
      void main() {
        vec2 q = (vUv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
        vec2 p = q * uWall.x + uWall.yz;
        vec3 plaster = mix(vec3(0.50, 0.475, 0.435), vec3(0.70, 0.685, 0.655), smoothstep(0.75, -0.65, length(q - vec2(-0.22, 0.26))));
        float px = uWall.x / uResolution.y;
        float tone = 0.0;
        for (int i = 0; i < 4; i++) {
          float side = relief(p * 0.612 + px * 0.612 * (vec2(i & 1, i >> 1) - 0.5) * 0.6);
          tone += (side < 0.5 ? 0.045 : side < 1.5 ? 0.0 : -0.045) * 0.25;
        }
        float fade = smoothstep(0.15, 0.75, length(q * vec2(0.8, 1.0)));
        plaster *= 1.0 + tone * fade * uWall.w * 1.3;
        plaster *= 1.0 - 0.42 * smoothstep(0.35, 1.15, length(q));
        vec3 dark = mix(vec3(0.006, 0.008, 0.014), vec3(0.022, 0.032, 0.052), smoothstep(0.95, 0.0, length(q - vec2(-0.1, 0.1))));
        dark *= 1.0 + tone * fade * uWall.w * 3.0;
        outColor = vec4(mix(plaster, dark, uNight), 1.0);
      }`, { uNight: uniforms.uNight, uResolution: uniforms.uResolution, uWall: this.uWall });

    this.cornerPass = new FullscreenPass(/* glsl */ `
      uniform sampler2D uSurface;
      uniform float uPixels; // of this picture, per unit
      uniform mat4 uCamera;
      uniform vec3 uToEye;
      const float REACH = 0.62;
      void main() {
        ivec2 c = ivec2(gl_FragCoord.xy);
        vec4 here = texelFetch(uSurface, c, 0);
        if (here.w < -900.0) { outColor = vec4(1.0); return; }
        vec3 right = normalize(vec3(uCamera[0][0], uCamera[1][0], uCamera[2][0])), up = normalize(vec3(uCamera[0][1], uCamera[1][1], uCamera[2][1]));
        vec3 n = vec3(dot(here.xyz, right), dot(here.xyz, up), dot(here.xyz, uToEye));
        float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float sum = 0.0;
        for (int i = 0; i < 18; i++) {
          float r = (float(i) + 0.5) / 18.0, a = turn + float(i) * 2.39996;
          vec2 o = r * REACH * vec2(cos(a), sin(a));
          float z = texelFetch(uSurface, clamp(c + ivec2(o * uPixels), ivec2(0), textureSize(uSurface, 0) - 1), 0).w;
          vec3 d = vec3(o, z - here.w);
          float d2 = dot(d, d);
          sum += max(dot(d, n) - 0.012, 0.0) / (d2 + 0.004) * sqrt(d2) * smoothstep(REACH * REACH * 2.0, 0.0, d2) / max(sqrt(d2), 0.05) * 0.5;
        }
        outColor = vec4(clamp(1.0 - sum / 18.0 * 1.35, 0.0, 1.0));
        outColor *= outColor;
      }`, { uSurface: { value: this.surface.texture }, uPixels: { value: 50 }, uCamera: uniforms.uCamera, uToEye: uniforms.uToEye });
    const soften = (from) => new FullscreenPass(/* glsl */ `
      uniform sampler2D uFrom, uSurface;
      uniform vec2 uStep;
      void main() {
        ivec2 c = ivec2(gl_FragCoord.xy), top = textureSize(uSurface, 0) - 1;
        vec4 here = texelFetch(uSurface, c, 0);
        float sum = 0.0, total = 0.0;
        for (int i = -3; i <= 3; i++) {
          ivec2 q = clamp(c + ivec2(uStep) * i, ivec2(0), top);
          vec4 there = texelFetch(uSurface, q, 0);
          float w = exp(-float(i * i) * 0.12) * step(abs(there.w - here.w), 0.12) * step(0.7, dot(there.xyz, here.xyz) + 1e-3) + 1e-4;
          sum += w * texelFetch(uFrom, q, 0).r; total += w;
        }
        outColor = vec4(sum / total);
      }`, { uFrom: { value: from.texture }, uSurface: { value: this.surface.texture }, uStep: { value: new Vector2(from === this.corners[0] ? 1 : 0, from === this.corners[0] ? 0 : 1) } });
    this.soften = [soften(this.corners[0]), soften(this.corners[1])];

    this.copy = new FullscreenPass('uniform sampler2D uFrom; void main() { outColor = texture(uFrom, vUv); }', { uFrom: { value: this.main.texture } });
    this.glowPass = new FullscreenPass(/* glsl */ `
      uniform sampler2D uFrom;
      uniform float uNight;
      void main() {
        vec3 c = min(texture(uFrom, vUv).rgb, vec3(12.0));
        float level = max(c.r, max(c.g, c.b));
        float from = mix(1.15, 0.45, uNight);
        outColor = vec4(c * max(level - from, 0.0) / max(level, 1e-3), 1.0);
      }`, { uFrom: { value: this.main.texture }, uNight: uniforms.uNight });
    this.last = new FullscreenPass(/* glsl */ `
      ${blurGLSL}
      ${finishGLSL}
      uniform sampler2D uFrom, uGlow;
      uniform float uNight;
      void main() {
        vec3 c = texture(uFrom, vUv).rgb;
        vec3 glow = smoothLod(uGlow, vUv, 1.0).rgb * 0.30 + smoothLod(uGlow, vUv, 3.0).rgb * 0.30 + smoothLod(uGlow, vUv, 5.0).rgb * 0.28;
        c += glow * mix(0.30, 0.85, uNight);
        outColor = vec4(finish(c, gl_FragCoord.xy), 1.0);
      }`, { uFrom: { value: this.main.texture }, uGlow: { value: this.glow.texture }, uNight: uniforms.uNight });
  }

  /** Swaps in another machine. */
  show(machine, marbles) {
    for (const scene of Object.values(this.scenes)) {
      for (const mesh of [...scene.children]) {
        // The shapes are shared between machines, only the placements are thrown away.
        mesh.geometry.dispose();
        scene.remove(mesh);
      }
    }
    const add = (scene, geometry, material) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.scenes[scene].add(mesh);
    };
    const order = { water: 0, gem: 1 };
    const rank = ({ set }) => order[set.split(':')[0]] ?? 2;
    for (const { set, geometry } of [...machine.groups].sort((a, b) => rank(a) - rank(b))) {
      add(set === 'metal' ? 'metal' : set === 'pane' ? 'panes' : 'clear', geometry, this.materials[set]);
    }
    add('clear', marbles, this.materials.marble);
    add('marbles', marbles, this.materials.marble);
    this.repeat = machine.repeat;
    this.uniforms.uView.value.copy(machine.view);
    this.uniforms.uPaint.value.set(...machine.paint);
    // Fit the shadow to the machine.
    const { center, radius } = machine.bounds;
    Object.assign(this.sunCamera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0, far: radius * 6 });
    this.sunCamera.position.copy(center).addScaledVector(SUN, radius * 3);
    this.sunCamera.lookAt(center);
    this.sunCamera.updateMatrixWorld();
    this.sunCamera.updateProjectionMatrix();
    this.uniforms.uSunCamera.value.multiplyMatrices(this.sunCamera.projectionMatrix, this.sunCamera.matrixWorldInverse);
  }

  resize(width, height) {
    this.main.setSize(width, height);
    this.behind.setSize(width, height);
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    for (const target of [this.glow, this.surface, ...this.corners]) target.setSize(w, h);
    this.uniforms.uResolution.value.set(width, height);
  }

  setNight(night) {
    if (night === this.uniforms.uNight.value) return;
    this.uniforms.uNight.value = night;
    this.uniforms.uSun.value.lerpVectors(DAY, MOON, night);
    this.workshop.paint(night);
  }

  /** `span` is how many units fit in the height of the picture. */
  render(span) {
    const { renderer, scenes, uniforms, camera } = this;
    const gl = renderer.getContext();
    const draw = (scene, material = null) => {
      scene.overrideMaterial = material;
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
    };

    renderer.setRenderTarget(this.shadow);
    renderer.clear();
    for (const step of this.repeat ? [0, -1, 1] : [0]) {
      if (step) uniforms.uCopy.value.copy(this.repeat).multiplyScalar(step);
      else uniforms.uCopy.value.set(0, 0, 0);
      this.fromSun.uniformsNeedUpdate = true;
      draw(scenes.metal, this.fromSun);
      draw(scenes.marbles, this.fromSun);
    }

    renderer.setRenderTarget(this.surface);
    renderer.clear(false, true, false);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, -1000]);
    draw(scenes.metal, this.fromEye);
    draw(scenes.marbles, this.fromEye);
    this.cornerPass.mesh.material.uniforms.uPixels.value = this.surface.height / span;
    this.cornerPass.render(renderer, this.corners[0]);
    this.soften[0].render(renderer, this.corners[1]);
    this.soften[1].render(renderer, this.corners[0]);

    renderer.setRenderTarget(this.main);
    renderer.clear();
    this.wall.render(renderer, this.main);
    draw(scenes.metal);
    this.copy.render(renderer, this.behind);
    renderer.setRenderTarget(this.main);
    draw(scenes.clear);
    draw(scenes.panes);
    this.glowPass.render(renderer, this.glow);
    this.last.render(renderer, null);
  }
}
