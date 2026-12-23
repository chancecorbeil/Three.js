// The walls. Each frame starts by painting one strip of pattern into a texture.
// The walls then show that strip all the way round, mirrored, and so does the
// picture of the surroundings that the ice bends and reflects.

import {
  BufferGeometry, CubeCamera, DoubleSide, Float32BufferAttribute, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter,
  Mesh, RawShaderMaterial, Scene, Vector3, Vector4, WebGLCubeRenderTarget, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { darkest, lightest, PALETTES, paletteTexture } from './palettes.js';
import { pathGLSL, RADIUS } from './path.js';
import { patternsGLSL } from './patterns.js';

export const RIPPLES = 10;
const ACROSS = 512;
const ALONG = 3584;
export const CHANGES = 6; // of pattern, in sight at once
// Rows of the strip are spaced by the angle they are seen at, so that they are
// closest together where the wall is nearest.
const LOW = -1.535;
const HIGH = 1.535;

const rowsGLSL = /* glsl */ `
const float LOW = ${LOW}, HIGH = ${HIGH}, RADIUS = ${RADIUS.toFixed(1)};
float rowToRel(float v) { return RADIUS * tan(mix(LOW, HIGH, v)); }
float relToRow(float rel) { return (atan(rel / RADIUS) - LOW) / (HIGH - LOW); }
`;

function tube(around, along) {
  const [spots, index] = [[], []];
  for (let j = 0; j <= along; j++) {
    for (let i = 0; i <= around; i++) spots.push(i / around, j / along, 0);
  }
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i;
      const b = a + around + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(spots, 3)).setIndex(index);
}

const vertexShader = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 projectionMatrix, viewMatrix;
uniform float uMirrors, uTwist, uSpin, uS, uAlive;
${pathGLSL}
${rowsGLSL}
out vec3 vPlace, vAlong, vOut, vSide;
out float vRel, vAngle;
float radius(float s, float a) {
  return RADIUS + 0.15 * sin(s * 0.9) + 0.13 * sin(s * 0.37 + 1.0) + 0.10 * cos(a * uMirrors) * sin(s * 0.45 + uAlive * 0.7)
    + 0.25 * sin(s * 0.8 - uAlive * 1.5); // it swallows
}
void main() {
  vRel = rowToRel(position.y);
  float around = position.x * 6.2831853;
  vAngle = around + uTwist * vRel + uSpin + 0.6 * sin((uS + vRel) * 0.19 - uAlive * 0.65); // wrung like a cloth
  vec3 place, along, right, up;
  pathAt(vRel, place, along, right, up);
  vec3 away = cos(around) * right + sin(around) * up;
  float s = uS + vRel, r = radius(s, vAngle), slope = (radius(s + 0.05, vAngle) - r) / 0.05;
  vPlace = place + away * r;
  vOut = away - along * slope;
  vAlong = along;
  vSide = cos(around) * up - sin(around) * right; // the way the angle grows
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const fragmentShader = /* glsl */ `
precision highp float;
precision highp samplerCube;
in vec3 vPlace, vAlong, vOut, vSide;
in float vRel, vAngle;
layout(location = 0) out vec4 outColor;
uniform sampler2D uStrip;
uniform samplerCube uAround;
uniform float uMirrors;
uniform vec3 uEye, uGlow, uDepths;
${rowsGLSL}
const float PI = 3.14159265, DEEP = 0.17;
vec4 strip(vec2 q, vec2 dx, vec2 dy) { return textureGrad(uStrip, vec2(abs(mod(q.x + 1.0, 2.0) - 1.0), q.y), dx, dy); }
void main() {
  float wide = RADIUS * PI / uMirrors;
  vec2 q = vec2(vAngle * uMirrors / PI, relToRow(vRel));
  vec2 dx = dFdx(q), dy = dFdy(q);
  vec3 outward = normalize(vOut), along = normalize(vAlong - outward * dot(vAlong, outward)), side = normalize(vSide);
  vec3 look = normalize(vPlace - uEye);
  // How much of the strip one step across or along the wall covers.
  float c = cos(mix(LOW, HIGH, q.y));
  vec2 per = vec2(1.0 / wide, c * c / (RADIUS * (HIGH - LOW)));
#ifndef PLAIN
  // Sink into the carving: follow the line of sight until it meets the raised wall.
  float sink = DEEP * smoothstep(34.0, 14.0, abs(vRel));
  if (sink > 0.001) {
    vec2 slide = vec2(dot(look, side), dot(look, along)) / max(dot(look, outward), 0.22) * per * sink;
    float before = 0.0, depth = 0.0;
    for (int i = 1; i <= 14; i++) {
      depth = float(i) / 14.0;
      if (depth + strip(q + slide * depth, dx, dy).a >= 1.0) break;
      before = depth;
    }
    for (int i = 0; i < 4; i++) {
      float middle = (before + depth) * 0.5;
      if (middle + strip(q + slide * middle, dx, dy).a >= 1.0) depth = middle;
      else before = middle;
    }
    q += slide * depth;
  }
#endif
  vec4 paint = strip(q, dx, dy);
  vec3 col = paint.rgb;
#ifdef PLAIN
  col *= 1.05;
#else
  vec2 e = max(vec2(0.012), vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))) / per * 0.7);
  vec2 rise = vec2(
    strip(q + vec2(e.x * per.x, 0.0), dx, dy).a - strip(q - vec2(e.x * per.x, 0.0), dx, dy).a,
    strip(q + vec2(0.0, e.y * per.y), dx, dy).a - strip(q - vec2(0.0, e.y * per.y), dx, dy).a) / (2.0 * e) * DEEP;
  vec3 n = normalize(-outward - side * rise.x - along * rise.y);
  // Lit from the far end, and a little from behind the viewer.
  float far_ = dot(n, normalize(along * 0.75 - outward * 0.65)), near_ = max(dot(n, -look), 0.0);
  col *= 0.30 + 0.85 * max(far_, 0.0) + 0.30 * near_;
  col *= 0.50 + 0.50 * smoothstep(0.0, 0.45, paint.a);
  vec3 bounce = reflect(look, n);
  float shine = 0.02 + 0.40 * pow(1.0 - near_, 5.0) * smoothstep(0.0, 0.2, near_);
  col += min(textureLod(uAround, bounce, 2.5).rgb, 2.0) * shine;
  col += uGlow * 0.55 * pow(max(dot(bounce, normalize(along - outward * 0.35)), 0.0), 60.0);
#endif
  // Farther walls deepen in colour, both ways, which keeps the pale ice easy to see.
  float haze = 1.0 - exp(-pow(max(abs(vRel) - 5.0, 0.0) / 30.0, 1.25));
  col = mix(col, uDepths, haze);
  outColor = vec4(col, 1.0);
}`;

const stripFragment = /* glsl */ `
#define CHANGES ${CHANGES}
${patternsGLSL(PALETTES.length)}
${rowsGLSL}
uniform float uMirrors, uDrift, uFronts[CHANGES];
uniform ivec2 uShow[CHANGES + 1]; // pattern and colours behind the first change, then after each
uniform vec4 uRipples[${RIPPLES}]; // across, how far ahead, age, strength
void main() {
  float wide = RADIUS * PI / uMirrors, rel = rowToRel(vUv.y);
  float c = cos(mix(LOW, HIGH, vUv.y)), pixel = RADIUS * (HIGH - LOW) / (c * c) / ${ALONG}.0;
  vec2 spot = vec2(vUv.x * wide, rel), push = vec2(0.0);
  float wave = 0.0;
  for (int i = 0; i < ${RIPPLES}; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    vec2 d = spot - vec2(r.x * wide, r.y);
    float l = length(d), out_ = l - 2.1 * r.z;
    float lift = r.w * sin(out_ * 9.0) * exp(-out_ * out_ * 2.2) * exp(-1.1 * r.z) * smoothstep(0.0, 0.12, r.z);
    wave += lift;
    push += d / max(l, 1e-3) * lift * 0.13;
  }
  vec2 p = (spot + push) / wide + vec2(0.0, uDrift);
  // Nothing keeps still: the strip sways between its mirrors, and a pulse runs down the hole.
  float ahead = spot.y + uDrift * wide;
  // It also slides sideways, so shapes run into their own reflections, merge and split.
  vec2 sway = vec2(0.10 * sin(uAlive * 1.1 + p.y * 1.9), 0.13 * sin(uAlive * 0.9 - p.y * 1.3) * cos(PI * vUv.x));
  float slide = uAlive * 0.17 + 0.55 * sin(p.y * 0.42 + uAlive * 0.45), surge = 0.42 * sin(p.y * 0.55 - uAlive * 0.8);
  p += sway + vec2(slide, surge);
  float pulse = pow(0.5 + 0.5 * sin(ahead * 0.62 - uAlive * 2.0 + 0.5 * cos(PI * vUv.x)), 5.0);
  vec2 w = vec2(1.0 / ${ACROSS}.0, pixel / wide);
  // A new pattern arrives behind a zigzag edge.
  float edge = 1e3, zigzag = 0.9 * abs(vUv.x - 0.5) + 0.25 * sin(vUv.x * 18.85);
  ivec2 show = uShow[0];
  int border = show.y;
  for (int i = 0; i < CHANGES; i++) {
    float e = rel - uFronts[i] + zigzag;
    if (e > 0.0) show = uShow[i + 1];
    if (abs(e) < abs(edge)) { edge = e; border = uShow[i + 1].y; }
  }
  float h;
  vec3 col = pattern(show.x, show.y, p, w, h);
  float trim = line(edge, 0.16, pixel), thread = line(abs(edge) - 0.10, 0.025, pixel);
  col = mix(mix(col, uDarkest[border], trim), uLightest[border] * 1.3, thread);
  h = clamp(mix(h, 0.9, trim) * (0.86 + 0.14 * pulse) + wave * 0.32, 0.0, 1.0);
  col *= 0.94 + 0.42 * pulse + 0.9 * wave;
  outColor = vec4(max(col, 0.0), h);
}`;

export class Wormhole {
  constructor(renderer, path) {
    this.strip = new WebGLRenderTarget(ACROSS, ALONG, {
      type: HalfFloatType, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true,
      anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    });
    this.surroundings = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.camera = new CubeCamera(0.05, 200, this.surroundings);

    const value = (v) => ({ value: v });
    this.uniforms = {
      uPath: value(path.texture), uStrip: value(this.strip.texture), uAround: value(this.surroundings.texture),
      uMirrors: value(6), uTwist: value(0.05), uSpin: value(0), uS: value(0), uEye: value(new Vector3()), uGlow: value(new Vector3(1, 1, 1)), uDepths: value(new Vector3()),
      uPalette: value(paletteTexture()), uDarkest: value(darkest), uLightest: value(lightest), uTime: value(0), uAlive: value(0),
      uDrift: value(0), uFronts: value(new Array(CHANGES).fill(999)), uShow: value(new Int32Array((CHANGES + 1) * 2)),
      uRipples: value(Array.from({ length: RIPPLES }, () => new Vector4(0, 0, 0, 0))),
    };
    this.painter = new FullscreenPass(stripFragment, this.uniforms);
    const wall = (geometry, defines) => {
      const mesh = new Mesh(geometry, new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: this.uniforms, side: DoubleSide, defines }));
      mesh.frustumCulled = false;
      return mesh;
    };
    this.mesh = wall(tube(192, 560), {});
    this.plain = new Scene().add(wall(tube(72, 280), { PLAIN: '' }));
  }

  /** Paints the strip, then the surroundings as seen from `middle`. */
  update(renderer, middle) {
    this.painter.render(renderer, this.strip);
    this.camera.position.copy(middle);
    this.camera.update(renderer, this.plain);
  }
}
