// What the machine stands in: a workshop to reflect, a wall behind it, and
// the textures its rust is made of. All painted by shaders when the page opens.

import { Camera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, UnsignedByteType, WebGLCubeRenderTarget, WebGLRenderTarget } from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { softboxGLSL } from '../../shared/glsl.js';

const NOWHERE = new Camera();

const noiseGLSL = /* glsl */ `
  uvec2 mixBits(uvec2 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * 1664525u; v.y += v.x * 1664525u;
    v ^= v >> 16u;
    v.x += v.y * 1664525u; v.y += v.x * 1664525u;
    return v ^ (v >> 16u);
  }
  vec2 hash(ivec2 c, int period, int seed) {
    c = ((c % period) + period) % period;
    return vec2(mixBits(uvec2(c) + uvec2(seed * 7919, seed * 104729))) / 4294967295.0;
  }
  float lattice(vec2 p, int period, int seed) {
    ivec2 c = ivec2(floor(p));
    vec2 f = p - vec2(c), s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    #define CORNER(o) dot(hash(c + ivec2 o, period, seed) * 2.0 - 1.0, f - vec2 o)
    return mix(mix(CORNER((0, 0)), CORNER((1, 0)), s.x), mix(CORNER((0, 1)), CORNER((1, 1)), s.x), s.y);
  }
  float layers(vec2 uv, int period, int count, float keep, int seed) {
    float sum = 0.0, size = 1.0, total = 0.0;
    for (int i = 0; i < count; i++) {
      sum += size * lattice(uv * float(period), period, seed + i);
      total += size * size;
      size *= keep; period *= 2;
    }
    return sum / sqrt(total);
  }
  /** Distances to the nearest and next nearest of scattered points. */
  vec2 cells(vec2 uv, int period, int seed) {
    vec2 p = uv * float(period);
    ivec2 c = ivec2(floor(p));
    vec2 near = vec2(9.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec2 k = c + ivec2(x, y);
      float d = length(vec2(k) + hash(k, period, seed) - p);
      near = d < near.x ? vec2(d, near.x) : vec2(near.x, min(near.y, d));
    }
    return near;
  }
  /** Spreads noise evenly over 0..1, so "half rusted" covers about half. */
  float even(float v, float gain) { return 0.5 + 0.5 * tanh(v * gain); }
`;

export function bakeCorrosion(renderer) {
  const size = 1024;
  const make = () => {
    const target = new WebGLRenderTarget(size, size, {
      type: UnsignedByteType, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false,
    });
    target.texture.anisotropy = 8;
    return target;
  };
  const [corrosion, bumps] = [make(), make()];
  new FullscreenPass(/* glsl */ `
    ${noiseGLSL}
    void main() {
      vec2 warp = vec2(layers(vUv, 4, 4, 0.55, 50), layers(vUv, 4, 4, 0.55, 60)) * 0.05;
      float patches = even(layers(vUv + warp, 5, 8, 0.66, 1), 3.1);
      vec2 c = cells(vUv + warp * 0.7, 26, 3), d = cells(vUv - warp * 0.5, 61, 4);
      float blisters = clamp((1.0 - c.x) * 0.55 + (1.0 - d.x) * 0.35 + layers(vUv, 32, 5, 0.7, 20) * 0.75, 0.0, 1.0);
      float grain = even(layers(vUv, 96, 4, 0.85, 30), 2.6);
      float scratches = even(layers(vUv * vec2(1.0, 1.0) + warp * 0.1, 3, 2, 0.6, 90) * 0.6 + lattice(vUv * vec2(8.0, 256.0), 256, 40) + 0.8 * lattice(vUv * vec2(16.0, 512.0), 512, 41), 1.8);
      outColor = vec4(patches, blisters, grain, scratches);
    }`, {}).render(renderer, corrosion);
  new FullscreenPass(/* glsl */ `
    ${noiseGLSL}
    uniform sampler2D uFrom;
    float crust(vec2 uv) {
      vec4 t = textureLod(uFrom, uv, 0.0);
      return t.r * 1.6 + t.g * 1.5 + t.b * 0.42;
    }
    float casting(vec2 uv) { return layers(uv, 60, 3, 0.7, 70); }
    void main() {
      float e = 1.0 / ${size}.0;
      vec2 x = vec2(e, 0.0), y = vec2(0.0, e);
      vec2 a = vec2(crust(vUv + x) - crust(vUv - x), crust(vUv + y) - crust(vUv - y)) * 1.5;
      vec2 b = vec2(casting(vUv + x) - casting(vUv - x), casting(vUv + y) - casting(vUv - y)) * 2.2;
      outColor = vec4(clamp(a, -1.0, 1.0), clamp(b, -1.0, 1.0)) * 0.5 + 0.5;
    }`, { uFrom: { value: corrosion.texture } }).render(renderer, bumps);
  return { corrosion: corrosion.texture, bumps: bumps.texture };
}

/** The workshop as a cube of pictures, blurrier at each smaller size. */
export class Workshop {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new WebGLCubeRenderTarget(256, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false });
    this.uniforms = { uFace: { value: 0 }, uNight: { value: 0 } };
    this.pass = new FullscreenPass(/* glsl */ `
      uniform int uFace;
      uniform float uNight;
      ${softboxGLSL}
      float bars(vec2 p, vec2 count, float width) {
        vec2 g = abs(fract(p * count) - 0.5);
        return smoothstep(0.5 - width, 0.5 - width * 1.6, max(g.x, g.y));
      }
      /** A tall window with small panes. */
      vec3 window(vec3 dir, vec3 center, vec2 size, vec2 panes) {
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), center)), up = cross(center, right);
        vec2 p = vec2(dot(dir, right), dot(dir, up)) / max(dot(dir, center), 1e-3);
        float sky = 0.75 + 0.35 * p.y / size.y;
        return vec3(sky) * softbox(dir, center, size, 0.02) * bars(p / size * 0.5 + 0.5, panes, 0.07);
      }
      void main() {
        float u = vUv.x * 2.0 - 1.0, v = vUv.y * 2.0 - 1.0;
        vec3 dir = normalize(uFace == 0 ? vec3(1, -v, -u) : uFace == 1 ? vec3(-1, -v, u) : uFace == 2 ? vec3(u, 1, v)
          : uFace == 3 ? vec3(u, -1, -v) : uFace == 4 ? vec3(u, -v, 1) : vec3(-u, -v, -1));
        // Walls, a dark floor and a skylight.
        vec3 day = mix(vec3(0.60, 0.565, 0.52), vec3(0.80, 0.82, 0.84), smoothstep(-0.1, 0.9, dir.y));
        day = mix(vec3(0.17, 0.125, 0.095), day, smoothstep(-0.32, 0.02, dir.y));
        day *= 1.0 - 0.72 * softbox(dir, normalize(vec3(0.9, 0.1, -0.5)), vec2(0.55, 0.9), 0.15);
        day *= 1.0 - 0.55 * softbox(dir, normalize(vec3(-0.75, 0.35, 0.75)), vec2(0.22, 1.2), 0.08);
        day += vec3(1.0, 0.95, 0.87) * 5.2 * window(dir, normalize(vec3(0.25, 0.75, 0.62)), vec2(0.40, 0.50), vec2(3.0, 4.0));
        day += vec3(0.86, 0.94, 1.0) * 3.6 * window(dir, normalize(vec3(-0.92, 0.42, -0.12)), vec2(0.42, 0.6), vec2(3.0, 4.0));
        day += vec3(0.86, 0.94, 1.0) * 2.4 * window(dir, normalize(vec3(0.35, 0.25, -0.95)), vec2(0.5, 0.35), vec2(4.0, 2.0));
        day += vec3(1.0, 0.62, 0.30) * 2.0 * softbox(dir, normalize(vec3(0.95, 0.02, 0.42)), vec2(0.10, 0.30), 0.06);
        vec3 night = mix(vec3(0.010, 0.012, 0.020), vec3(0.030, 0.045, 0.080), smoothstep(-0.3, 0.9, dir.y));
        night += vec3(0.32, 0.52, 0.95) * 0.75 * window(dir, normalize(vec3(-0.92, 0.42, -0.12)), vec2(0.42, 0.6), vec2(3.0, 4.0));
        night += vec3(0.32, 0.52, 0.95) * 0.35 * window(dir, normalize(vec3(0.25, 0.75, 0.62)), vec2(0.40, 0.50), vec2(3.0, 4.0));
        outColor = vec4(mix(day, night, uNight), 1.0);
      }`, this.uniforms);
    this.paint(0);
  }

  get texture() {
    return this.target.texture;
  }

  paint(night) {
    this.uniforms.uNight.value = night;
    this.target.texture.generateMipmaps = false;
    for (let face = 0; face < 6; face++) {
      this.uniforms.uFace.value = face;
      if (face === 5) this.target.texture.generateMipmaps = true;
      this.renderer.setRenderTarget(this.target, face);
      this.renderer.render(this.pass.mesh, NOWHERE);
    }
    this.renderer.setRenderTarget(null);
  }
}
