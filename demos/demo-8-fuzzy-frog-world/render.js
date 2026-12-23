// Draws a frame: the world, a gentle blur for what is far from the middle of attention, a milky glow and the final colours.

import { DepthTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, RawShaderMaterial, GLSL3, UnsignedIntType, Vector2, WebGLRenderTarget } from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { common, world } from './world-glsl.js';

const BLOOMS = 6;
const target = (options) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...options });

/** Fog all the way up, with slow paler banks in it. Drawn last, behind everything. */
export function hangFog() {
  const mesh = new Mesh(new PlaneGeometry(2, 2), new RawShaderMaterial({
    glslVersion: GLSL3, uniforms: common, depthWrite: false,
    vertexShader: `${world}
      in vec3 position;
      out vec3 vRay;
      void main() {
        vRay = transpose(mat3(viewMatrix)) * vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
        vRay += transpose(mat3(viewMatrix)) * vec3(projectionMatrix[2][0] / projectionMatrix[0][0], projectionMatrix[2][1] / projectionMatrix[1][1], 0.0);
        gl_Position = vec4(position.xy, 0.99999, 1.0);
      }`,
    fragmentShader: `${world}
      in vec3 vRay;
      out vec4 outColor;
      void main() {
        vec3 dir = normalize(vRay);
        vec3 c = air(dir);
        vec2 q = vec2(atan(dir.x, dir.z) * 2.2, dir.y * 7.0);
        float t = uTime * 0.02;
        float wisp = noise(q + vec2(t, 0.0)) * 0.5 + noise(q * 2.1 + vec2(-t * 1.6, 4.0)) * 0.3 + noise(q * 4.3 + vec2(t * 2.0, 9.0)) * 0.2;
        c *= 0.965 + 0.085 * smoothstep(0.25, 0.8, wisp) * smoothstep(-0.05, 0.12, dir.y);
        outColor = vec4(c, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

export class Picture {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    renderer.sortObjects = false;
    this.whole = target({ depthBuffer: true, samples: 4, depthTexture: new DepthTexture(4, 4, UnsignedIntType) });
    this.half = target({ generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.soft = target();
    this.blooms = Array.from({ length: BLOOMS }, () => target());
    this.climbs = Array.from({ length: BLOOMS - 1 }, () => target());
    this.uniforms = {
      uWhole: { value: this.whole.texture }, uDepth: { value: this.whole.depthTexture }, uHalf: { value: this.half.texture }, uSoft: { value: this.soft.texture },
      uBloom: { value: null }, uFrom: { value: null }, uUnder: { value: null }, uTexel: { value: new Vector2() }, uRange: { value: new Vector2(0.1, 100) },
      uFocus: { value: 5 }, uAspect: { value: 1.5 }, uTime: common.uTime,
    };
    const depth = /* glsl */ `
      precision highp sampler2D;
      uniform sampler2D uDepth;
      uniform vec2 uRange;
      uniform float uFocus;
      float far(vec2 uv) {
        float z = textureLod(uDepth, uv, 0.0).r * 2.0 - 1.0;
        return 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - z * (uRange.y - uRange.x));
      }
      /** Radius of blur as a share of the picture's height: below zero in front of the focus, above behind it. */
      float blurOf(float d) {
        float off = d - uFocus;
        off = sign(off) * max(0.0, abs(off) - uFocus * 0.16);
        return clamp(off / d * 0.014, -0.0085, 0.0085);
      }`;
    const pass = (source) => new FullscreenPass(source, this.uniforms);
    this.shrink = pass(`${depth}
      uniform sampler2D uWhole;
      uniform vec2 uTexel;
      void main() {
        vec3 c = vec3(0.0);
        float b = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 uv = vUv + (vec2(i & 1, i >> 1) - 0.5) * uTexel;
          c += clamp(texture(uWhole, uv).rgb, 0.0, 8.0);
          b += blurOf(far(uv));
        }
        outColor = vec4(c, b) / 4.0;
      }`);
    this.gather = pass(/* glsl */ `
      uniform sampler2D uHalf;
      uniform float uAspect;
      void main() {
        vec4 here = textureLod(uHalf, vUv, 0.0);
        float mine = abs(here.a), weight = 1.0, blur = mine;
        vec3 sum = here.rgb;
        for (int i = 1; i < 32; i++) {
          float r = sqrt(float(i) / 31.0), a = float(i) * 2.39996;
          vec4 s = textureLod(uHalf, vUv + vec2(cos(a) / uAspect, sin(a)) * r * 0.014, 1.0);
          float reach = abs(s.a);
          // Something sharp behind does not spread; something blurred in front does.
          if (s.a > here.a) reach = min(reach, mine);
          float w = smoothstep(r * 0.014 - 0.0014, r * 0.014 + 0.0014, reach);
          sum += s.rgb * w;
          blur += reach * w;
          weight += w;
        }
        outColor = vec4(sum / weight, max(mine, blur / weight));
      }`);
    this.down = pass(/* glsl */ `
      uniform sampler2D uFrom;
      uniform vec2 uTexel;
      void main() {
        vec3 c = max(textureLod(uFrom, vUv, 0.0).rgb, vec3(0.0)) * 4.0;
        for (int i = 0; i < 4; i++) c += max(textureLod(uFrom, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uTexel, 0.0).rgb, vec3(0.0));
        outColor = vec4(c / 8.0, 1.0);
      }`);
    this.up = pass(/* glsl */ `
      uniform sampler2D uFrom, uUnder;
      uniform vec2 uTexel;
      void main() {
        vec3 c = vec3(0.0);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += textureLod(uUnder, vUv + vec2(x, y) * uTexel, 0.0).rgb * float((2 - abs(x)) * (2 - abs(y)));
        outColor = vec4(mix(textureLod(uFrom, vUv, 0.0).rgb, c / 16.0, 0.62), 1.0);
      }`);
    this.finish = pass(/* glsl */ `
      uniform sampler2D uWhole, uSoft, uBloom;
      uniform float uTime, uAspect;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main() {
        vec4 soft = texture(uSoft, vUv);
        vec3 c = mix(clamp(texture(uWhole, vUv).rgb, 0.0, 8.0), soft.rgb, smoothstep(0.0006, 0.0024, soft.a));
        c = mix(c, texture(uBloom, vUv).rgb, 0.17);
        // Colours stay as they are up to a point, then ease towards white.
        c *= 0.98;
        vec3 k = max(c - 0.62, 0.0);
        c = min(c, 0.62) + 0.38 * (1.0 - exp(-k / 0.38));
        c = pow(c, vec3(1.0 / 2.2));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.30);
        float grey = dot(c, vec3(0.3, 0.59, 0.11));
        c = mix(vec3(grey), c, 1.10);
        vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0);
        c *= mix(vec3(1.0), vec3(0.90, 0.80, 0.86), smoothstep(0.45, 1.05, length(q)));
        c += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.012;
        outColor = vec4(c, 1.0);
      }`);
  }

  resize(width, height) {
    this.whole.setSize(width, height);
    const [w, h] = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
    this.half.setSize(w, h);
    this.soft.setSize(w, h);
    this.blooms.forEach((bloom, i) => bloom.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.climbs.forEach((climb, i) => climb.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.uniforms.uAspect.value = width / height;
  }

  render(camera, focus) {
    const { renderer, uniforms: u } = this;
    renderer.setRenderTarget(this.whole);
    renderer.render(this.scene, camera);
    u.uRange.value.set(camera.near, camera.far);
    u.uFocus.value = focus;
    u.uTexel.value.set(1 / this.whole.width, 1 / this.whole.height);
    this.shrink.render(renderer, this.half);
    this.gather.render(renderer, this.soft);
    let from = this.soft;
    for (const bloom of this.blooms) {
      u.uFrom.value = from.texture;
      u.uTexel.value.set(1 / from.width, 1 / from.height);
      this.down.render(renderer, bloom);
      from = bloom;
    }
    let under = this.blooms[BLOOMS - 1];
    for (let i = BLOOMS - 2; i >= 0; i--) {
      u.uFrom.value = this.blooms[i].texture;
      u.uUnder.value = under.texture;
      u.uTexel.value.set(1 / under.width, 1 / under.height);
      this.up.render(renderer, this.climbs[i]);
      under = this.climbs[i];
    }
    u.uBloom.value = under.texture;
    this.finish.render(renderer, null);
  }
}
