// Draws a frame. The meadow is drawn first and blurred like the background of a
// close-up photo; the fairy, big blowballs and lights go on top, then everything bright blooms.

import {
  Camera, DepthTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, PlaneGeometry, RawShaderMaterial, GLSL3, Scene,
  UnsignedIntType, Vector2, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { common } from './night-glsl.js';

const GLOW_SIZE = 320;
const BLOOMS = 6;
const target = (options) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...options });

const depthOf = /* glsl */ `
uniform sampler2D uDepth;
uniform vec2 uRange;
uniform float uFocus, uSpread;
float far(vec2 uv) {
  float z = textureLod(uDepth, uv, 0.0).r * 2.0 - 1.0;
  return 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - z * (uRange.y - uRange.x));
}
/** Radius of blur as a share of the picture's height. */
float blurOf(float d) { return clamp((d - uFocus) / d * uSpread, -0.018, 0.0125); }`;

export class NightRenderer {
  constructor(renderer, { behind, front, pools }) {
    this.renderer = renderer;
    renderer.autoClear = false;
    renderer.sortObjects = false;
    this.behind = behind;
    this.front = front;
    this.pools = new Scene();
    this.pools.add(...pools);
    this.flat = new Camera();
    this.glow = target();
    this.glow.setSize(GLOW_SIZE, GLOW_SIZE);
    common.uGlow.value = this.glow.texture;
    this.meadow = target({ depthBuffer: true, samples: 4, depthTexture: new DepthTexture(4, 4, UnsignedIntType) });
    this.half = target({ generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.soft = target();
    this.whole = target({ depthBuffer: true, samples: 4 });
    this.blooms = Array.from({ length: BLOOMS }, () => target());
    this.climbs = Array.from({ length: BLOOMS - 1 }, () => target());
    const size = { value: new Vector2(1, 1) };
    this.uniforms = {
      uMeadow: { value: this.meadow.texture }, uDepth: { value: this.meadow.depthTexture }, uHalf: { value: this.half.texture },
      uSoft: { value: this.soft.texture }, uWhole: { value: this.whole.texture }, uBloom: { value: null }, uFrom: { value: null }, uUnder: { value: null },
      uRange: { value: new Vector2(0.1, 100) }, uFocus: common.uFocus, uSpread: { value: 0.022 }, uAspect: { value: 1.5 }, uTime: common.uTime,
      uTexel: size, uFade: { value: 1 },
    };
    // Shrink, keeping how blurred each spot should be in the last channel.
    this.shrink = new FullscreenPass(/* glsl */ `${depthOf}
      uniform sampler2D uMeadow;
      uniform vec2 uTexel;
      void main() {
        vec3 c = vec3(0.0);
        float b = 0.0, most = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 uv = vUv + (vec2(i & 1, i >> 1) - 0.5) * uTexel;
          c += min(texture(uMeadow, uv).rgb, vec3(12.0));
          float r = blurOf(far(uv));
          b += r;
        }
        outColor = vec4(c / 4.0, b / 4.0);
      }`, this.uniforms);
    this.gather = new FullscreenPass(/* glsl */ `
      uniform sampler2D uHalf;
      uniform float uAspect;
      void main() {
        vec4 here = textureLod(uHalf, vUv, 0.0);
        float mine = abs(here.a);
        vec3 sum = here.rgb;
        float weight = 1.0, blur = mine;
        for (int i = 1; i < 40; i++) {
          float r = sqrt(float(i) / 39.0);
          float a = float(i) * 2.39996;
          vec2 at = vec2(cos(a) / uAspect, sin(a)) * r;
          vec4 s = textureLod(uHalf, vUv + at * 0.018, 1.0);
          float reach = abs(s.a);
          // Something sharp behind does not spread; something blurred in front does.
          if (s.a > here.a) reach = min(reach, mine);
          float w = smoothstep(r * 0.018 - 0.0014, r * 0.018 + 0.0014, reach);
          sum += s.rgb * w;
          blur += reach * w;
          weight += w;
        }
        outColor = vec4(sum / weight, max(mine, blur / weight));
      }`, this.uniforms);
    // Lay the meadow down with its depth, so what comes next is hidden behind the right things.
    this.lay = new Mesh(new PlaneGeometry(2, 2), new RawShaderMaterial({
      glslVersion: GLSL3, uniforms: this.uniforms, depthFunc: 1,
      vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `precision highp float;
        in vec2 vUv;
        out vec4 outColor;
        uniform sampler2D uMeadow, uSoft, uDepth;
        void main() {
          vec4 soft = texture(uSoft, vUv);
          vec3 sharp = min(texture(uMeadow, vUv).rgb, vec3(12.0));
          outColor = vec4(mix(sharp, soft.rgb, smoothstep(0.0006, 0.0022, soft.a)), 1.0);
          gl_FragDepth = textureLod(uDepth, vUv, 0.0).r;
        }`,
    }));
    this.lay.frustumCulled = false;
    this.lay.renderOrder = -1;
    front.children.unshift(this.lay);
    this.lay.parent = front;
    this.down = new FullscreenPass(/* glsl */ `
      uniform sampler2D uFrom;
      uniform vec2 uTexel;
      void main() {
        vec3 c = max(textureLod(uFrom, vUv, 0.0).rgb, vec3(0.0)) * 4.0;
        for (int i = 0; i < 4; i++) c += max(textureLod(uFrom, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uTexel, 0.0).rgb, vec3(0.0));
        outColor = vec4(min(c / 8.0, vec3(14.0)), 1.0);
      }`, this.uniforms);
    this.up = new FullscreenPass(/* glsl */ `
      uniform sampler2D uFrom, uUnder;
      uniform vec2 uTexel;
      void main() {
        vec3 c = vec3(0.0);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += textureLod(uUnder, vUv + vec2(x, y) * uTexel, 0.0).rgb * float((2 - abs(x)) * (2 - abs(y)));
        outColor = vec4(textureLod(uFrom, vUv, 0.0).rgb + c / 16.0 * 0.92, 1.0);
      }`, this.uniforms);
    this.finish = new FullscreenPass(/* glsl */ `
      uniform sampler2D uWhole, uBloom;
      uniform float uTime, uAspect, uFade;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 film(vec3 x) {
        // Bright colours lean towards white as they would on film, but slowly, so gems stay rich.
        float peak = max(x.r, max(x.g, x.b));
        float t = 1.0 - exp(-peak * 1.05);
        vec3 c = x / max(peak, 1e-4);
        c = mix(c, vec3(1.0), smoothstep(2.2, 12.0, peak) * 0.7);
        return c * t;
      }
      void main() {
        vec3 c = min(textureLod(uWhole, vUv, 0.0).rgb, vec3(14.0));
        c = mix(c, textureLod(uBloom, vUv, 0.0).rgb / 5.0, 0.105) * 1.28;
        vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0);
        c *= 1.0 - 0.55 * smoothstep(0.25, 1.05, length(q));
        c = film(c * 1.18);
        c = pow(c, vec3(1.0 / 2.2));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.55);
        c += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.014;
        outColor = vec4(c * uFade, 1.0);
      }`, this.uniforms);
  }

  resize(width, height) {
    const [w, h] = [Math.max(2, Math.round(width * 0.8)), Math.max(2, Math.round(height * 0.8))];
    this.meadow.setSize(w, h);
    const [hw, hh] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.half.setSize(hw, hh);
    this.soft.setSize(hw, hh);
    this.whole.setSize(width, height);
    this.blooms.forEach((b, i) => b.setSize(Math.max(1, hw >> i), Math.max(1, hh >> i)));
    this.climbs.forEach((b, i) => b.setSize(Math.max(1, hw >> i), Math.max(1, hh >> i)));
    this.uniforms.uAspect.value = width / height;
  }

  render(camera) {
    const { renderer, uniforms: u } = this;
    const draw = (scene, to, eye = camera) => {
      renderer.setRenderTarget(to);
      renderer.setClearColor(0, 1);
      renderer.clear();
      renderer.render(scene, eye);
    };
    u.uRange.value.set(camera.near, camera.far);
    draw(this.pools, this.glow, this.flat);
    draw(this.behind, this.meadow);
    u.uTexel.value.set(0.5 / this.half.width, 0.5 / this.half.height);
    this.shrink.render(renderer, this.half);
    this.gather.render(renderer, this.soft);
    draw(this.front, this.whole);
    // Bloom: shrink again and again, then add the sizes back together.
    let from = this.whole;
    for (const to of this.blooms) {
      u.uFrom.value = from.texture;
      u.uTexel.value.set(1 / from.width, 1 / from.height);
      this.down.render(renderer, to);
      from = to;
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
