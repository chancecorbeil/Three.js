// The night behind everything: moon, clouds, stars, and hills with trees along them.

import {
  BufferGeometry, ClampToEdgeWrapping, Float32BufferAttribute, GLSL3, HalfFloatType, LinearFilter,
  LinearMipmapLinearFilter, Mesh, Points, RawShaderMaterial, RepeatWrapping, SphereGeometry, Vector3, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { randomizer } from '../../shared/random.js';
import { ADDED, MOON, common, night, noise, tints } from './night-glsl.js';

const painting = /* glsl */ `
${noise}
uniform vec3 uMoon;
float ridge(float a, float scale, float seed) {
  // Wraps round: a runs from 0 to 1.
  vec2 c = vec2(cos(a * 6.2831853), sin(a * 6.2831853)) * scale;
  return fbm(c + seed);
}
float trees(float a, float scale, float seed) {
  float s = 0.0;
  for (int k = 0; k < 2; k++) {
    float x = a * scale * (k == 0 ? 1.0 : 0.63) + seed + float(k) * 7.7;
    float i = floor(x), f = fract(x) - 0.5;
    float r = hash(vec2(i, seed + float(k)));
    float tall = 0.35 + 0.65 * r;
    float spire = max(0.0, 1.0 - abs(f + (r - 0.5) * 0.3) * (2.0 + r)) * tall;
    spire *= 0.86 + 0.14 * sin(spire * 60.0 + r * 9.0);
    float round_ = sqrt(max(0.0, 1.0 - pow(abs(f) * 2.0, 2.0))) * tall * 0.75 + noise(vec2(x * 7.0, r)) * 0.1;
    s = max(s, r > 0.45 ? spire : round_);
  }
  return s;
}
void main() {
  float a = vUv.x * 6.2831853 - 3.14159265;
  float e = (vUv.y - 0.5) * 3.14159265;
  vec3 d = vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e));
  float toMoon = dot(d, uMoon);
  float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.018, 0.048, 0.105), vec3(0.004, 0.009, 0.040), smoothstep(0.0, 0.5, up));
  c = mix(c, vec3(0.004, 0.007, 0.026), smoothstep(0.4, 1.0, up));
  c += vec3(0.055, 0.036, 0.075) * exp(-up * 9.0) * (0.35 + 0.65 * smoothstep(-0.3, 1.0, toMoon));
  c += vec3(0.13, 0.19, 0.32) * pow(max(toMoon, 0.0), 24.0) * 0.32 + vec3(0.30, 0.34, 0.42) * pow(max(toMoon, 0.0), 260.0) * 0.55;
  // The Milky Way
  vec3 pole = normalize(vec3(0.55, 0.42, 0.62));
  float band = dot(d, pole);
  float dust = fbm(d.xy * 5.0 + d.z * 3.0);
  c += vec3(0.10, 0.11, 0.19) * exp(-band * band * 26.0) * smoothstep(0.3, 0.75, dust) * smoothstep(0.05, 0.5, up) * 0.7;
  // Thin clouds, brightest near the moon
  vec2 q = d.xz / (abs(d.y) + 0.16);
  float cloud = fbm(q * vec2(0.55, 1.3) + 3.0 + fbm(q * 0.8) * 1.3);
  cloud = smoothstep(0.46, 0.86, cloud) * smoothstep(0.02, 0.2, up);
  c = mix(c, vec3(0.026, 0.040, 0.085) + vec3(0.62, 0.66, 0.78) * pow(max(toMoon, 0.0), 14.0) * 0.45, cloud * 0.62);
  // Hills, each row nearer and darker, with mist between them
  for (int k = 0; k < 3; k++) {
    float s = float(k);
    float top = 0.095 - s * 0.022 + (ridge(vUv.x, 1.6 + s * 0.8, 3.0 + s * 11.0) - 0.5) * (0.13 - s * 0.03);
    top += trees(vUv.x, 170.0 - s * 48.0, 5.0 + s * 3.0) * (0.018 + s * 0.013) * (0.5 + ridge(vUv.x, 9.0, s));
    float in_ = smoothstep(0.0012, -0.0012, e - top);
    float mist = smoothstep(0.02 + s * 0.02, -0.05, e - top);
    vec3 hill = mix(vec3(0.014, 0.030, 0.060), vec3(0.005, 0.012, 0.020), s * 0.5);
    vec3 fog = vec3(0.018, 0.042, 0.078) * (0.75 + 0.7 * pow(max(toMoon, 0.0), 8.0));
    c = mix(c, mix(hill, fog, mist * (0.75 - s * 0.12)), in_);
  }
  outColor = vec4(c, 1.0);
}`;

export function paintSky(renderer) {
  const target = new WebGLRenderTarget(2048, 1024, {
    type: HalfFloatType, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false,
  });
  new FullscreenPass(painting, { uMoon: { value: MOON } }).render(renderer, target);
  common.uSky.value = target.texture;

  const sky = new Mesh(new SphereGeometry(80, 48, 32), new RawShaderMaterial({
    glslVersion: GLSL3, side: 1, depthWrite: false, uniforms: { ...common, uMoon: { value: MOON } },
    vertexShader: /* glsl */ `${night}
      in vec3 position;
      out vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
      }`,
    fragmentShader: /* glsl */ `${night}${tints}
      in vec3 vDir;
      uniform vec3 uMoon;
      out vec4 outColor;
      /** Curtains of northern light: a bright hem that folds along the sky, with rays standing on it. */
      vec3 aurora(vec3 d) {
        if (d.y < 0.04) return vec3(0.0);
        float a = atan(d.x, -d.z), e = asin(d.y);
        vec3 c = vec3(0.0);
        for (int k = 0; k < 3; k++) {
          float s = float(k), t = uTime * (0.045 + 0.012 * s);
          float fold = noise(vec2(a * 2.3 + s * 9.0 + t, t * 1.4)) + 0.45 * noise(vec2(a * 6.5 - t * 2.0, s * 5.0 + t));
          float hem = 0.085 + 0.045 * s + 0.085 * fold;
          float up = e - hem;
          float rays = 0.35 + 0.65 * noise(vec2(a * 34.0 + fold * 9.0 + s * 21.0, t * 5.0));
          rays *= 0.55 + 0.45 * noise(vec2(a * 90.0 + fold * 20.0, t * 9.0 + s));
          float tall = 0.05 + 0.10 * rays;
          float curtain = smoothstep(-0.012, 0.012, up) * exp(-max(up, 0.0) / tall);
          float patch_ = smoothstep(0.15, 0.65, noise(vec2(a * 1.4 + s * 4.0 - t, t + s)));
          vec3 hue = mix(tintAt(0.08 + s * 0.31 + a * 0.10 + uTime * 0.012), tintAt(0.42 + s * 0.31 + a * 0.10 + uTime * 0.012), smoothstep(0.0, 0.14, up));
          c += (hue + 0.03) * curtain * rays * patch_ * (0.85 - 0.18 * s);
        }
        return c * (0.42 + 0.40 * uSurge);
      }
      void main() {
        vec3 d = normalize(vDir);
        vec2 uv = vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, asin(d.y) / 3.14159265 + 0.5);
        vec3 c = textureLod(uSky, uv, 0.0).rgb;
        c += aurora(d) * smoothstep(0.095, 0.16, d.y);
        // The moon, big as in a picture book
        vec3 side = normalize(cross(vec3(0, 1, 0), uMoon));
        vec2 m = vec2(dot(d, side), dot(d, cross(uMoon, side))) / 0.058;
        float r = length(m);
        if (dot(d, uMoon) > 0.0 && r < 1.05) {
          float z = sqrt(max(0.0, 1.0 - r * r));
          vec3 s = vec3(m, z);
          float seas = smoothstep(0.42, 0.62, fbm(s.xy * 1.9 + 4.6));
          float rough_ = fbm(s.xy * 7.0 + 9.0);
          float craters = 0.0;
          for (int i = 0; i < 9; i++) {
            float h = float(i);
            vec2 at = vec2(hash(vec2(h, 3.0)), hash(vec2(h, 8.0))) * 1.7 - 0.85;
            float size = 0.05 + 0.10 * hash(vec2(h, 5.0));
            float q = length(m - at) / size;
            craters += smoothstep(1.25, 1.0, q) * smoothstep(0.7, 1.0, q) * 0.22 - smoothstep(1.0, 0.6, q) * 0.07;
          }
          vec3 face = vec3(1.0, 0.965, 0.88) * (0.92 - seas * 0.34 + rough_ * 0.16 - 0.08 + craters) * (0.72 + 0.28 * z);
          c = mix(c, face * 1.05, smoothstep(1.0, 0.965, r));
        }
        outColor = vec4(c, 1.0);
      }`,
  }));
  sky.frustumCulled = false;
  return sky;
}

export function scatterStars() {
  const random = randomizer(61);
  const place = [];
  const look = [];
  const d = new Vector3();
  while (place.length < 2600 * 3) {
    d.set(random() * 2 - 1, random(), random() * 2 - 1);
    if (d.lengthSq() > 1 || d.lengthSq() < 0.05) continue;
    d.normalize();
    if (d.y < 0.1 || d.angleTo(MOON) < 0.11) continue;
    place.push(d.x, d.y, d.z);
    look.push(random() ** 7, random() * 6.28, random());
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(place, 3));
  geometry.setAttribute('look', new Float32BufferAttribute(look, 3));
  const stars = new Points(geometry, new RawShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, ...ADDED, uniforms: common,
    vertexShader: /* glsl */ `${night}
      in vec3 position, look;
      out vec3 vColor;
      void main() {
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 50.0, 1.0);
        gl_Position.z = gl_Position.w * 0.99995;
        gl_PointSize = (0.0026 + 0.0040 * look.x) / uPixel;
        float twinkle = 0.72 + 0.28 * sin(uTime * (1.0 + look.z * 2.5) + look.y);
        vec3 tint = mix(vec3(0.72, 0.83, 1.0), vec3(1.0, 0.86, 0.70), step(0.75, look.z));
        vColor = tint * (0.7 + 3.0 * look.x) * twinkle * smoothstep(0.10, 0.24, position.y);
      }`,
    fragmentShader: /* glsl */ `precision highp float;
      in vec3 vColor;
      out vec4 outColor;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        outColor = vec4(vColor * smoothstep(1.0, 0.0, r) * smoothstep(1.0, 0.3, r), 0.0);
      }`,
  }));
  stars.frustumCulled = false;
  return stars;
}
