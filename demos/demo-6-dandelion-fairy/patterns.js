// The shapes that blown seeds fly into, and the pattern of light each one sends out
// across the grass and through the fireflies.

import { GLSL3, Mesh, PlaneGeometry, RawShaderMaterial } from 'three';
import { ADDED, common, FIELD, night, tints } from './night-glsl.js';

const { sin, cos, PI, sqrt, abs, floor, max, min, hypot, atan2 } = Math;
const TURN = PI * 2;
const spin = (x, z, a) => [x * cos(a) + z * sin(a), z * cos(a) - x * sin(a)];
/** Spreads k = 0, 1, 2... evenly between 0 and 1 in any order. */
const scatter = (k, by = 0.618034) => (k * by) % 1;
/** A point part of the way round a list of corners. */
const outline = (corners, u) => {
  const at = u * corners.length;
  const [i, t] = [floor(at) % corners.length, at % 1];
  const [a, b] = [corners[i], corners[(i + 1) % corners.length]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
const STAR = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 0.40 : 1;
  return [sin((i / 10) * TURN) * r, cos((i / 10) * TURN) * r];
});

/**
 * Name; where seed k of n belongs after t seconds, as [across, up, towards the viewer, colour]
 * and, if not straight out from the middle, which way it points;
 * and its pattern on the grass: arms, rings, lobes, how deep the lobes are, and whether it is a heart.
 */
export const SHAPES = [
  ['Spiral', (k, n, t) => {
    const u = sqrt((k + 0.5) / n);
    const a = (k % 3) * (TURN / 3) + u * 4.4 - t * 0.75;
    const [x, z] = [cos(a) * u * 0.78, sin(a) * u * 0.78];
    return [x, z * 0.80 + 0.05 * sin(t + u * 5), z * 0.55, u * 0.9];
  }, [3, 3.4, 0, 0, 0]],
  ['Rainbow', (k, n, t) => {
    const band = k % 7;
    const u = (floor(k / 7) + 0.5) / floor(n / 7);
    const a = PI * min(1, u) + 0.06 * sin(t * 1.4 + band * 0.6);
    const r = 0.86 - band * 0.075 + 0.012 * sin(t * 2.2 + u * 14);
    return [cos(a) * r, sin(a) * r - 0.32, 0.05 * sin(a * 3 + t), band / 7];
  }, [0, 4.6, 0, 0, 0]],
  ['Rings', (k, n, t) => {
    const ring = k % 3;
    const a = scatter(k) * TURN + t * (0.7 - ring * 0.55);
    const r = 0.76 - ring * 0.2;
    // Like a gyroscope: each ring tips about its own axis.
    const tip = t * (0.55 + ring * 0.22) + ring * 1.1;
    const [x, y] = [cos(a) * r, sin(a) * r];
    const [q, z] = spin(ring % 2 ? x : y, 0, tip);
    return ring % 2 ? [q, y, z, ring / 3 + a / TURN / 3] : [x, q, z, ring / 3 + a / TURN / 3];
  }, [0, 3.4, 0, 0, 0]],
  ['Heart', (k, n, t) => {
    const layer = [1, 1, 0.78, 0.55][k % 4];
    const a = scatter(k) * TURN;
    const beat = 1 + 0.10 * max(0, sin(t * 4.2)) ** 6 + 0.06 * max(0, sin(t * 4.2 - 0.9)) ** 6;
    const s = 0.047 * layer * beat;
    return [16 * sin(a) ** 3 * s, (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a) + 2.5) * s, 0.10 * (1 - layer) * sin(a * 2 + t), layer * 0.8 + t * 0.02];
  }, [0, 3.0, 0, 0, 1]],
  ['Butterfly', (k, n, t) => {
    if (k % 16 === 0) return [0, (k / n - 0.5) * 0.44, 0.02, 0.05]; // the body
    const a = scatter(k) * TURN;
    const inner = [1, 1, 0.72, 0.45][k % 4];
    const r = (Math.exp(cos(a)) - 2 * cos(4 * a) + sin(a / 2) ** 5) * 0.25 * inner;
    const x = sin(a) * r * 1.25;
    const flap = 0.42 * sin(t * 3.4) + 0.30;
    return [x * cos(flap), cos(a) * r + 0.02 + 0.05 * sin(t * 3.4), abs(x) * sin(flap), abs(x) * 0.9 + (1 - inner) * 0.5];
  }, [2, 1.8, 4, 0.32, 0]],
  ['Flower', (k, n, t) => {
    if (k % 6 === 0) { // the heart of it
      const [r, a] = [sqrt(k / n) * 0.17, k * 2.399963 + t];
      return [cos(a) * r, sin(a) * r, 0.06, 0.95];
    }
    const layer = k % 2;
    const a = scatter(k) * TURN;
    const r = (0.30 + 0.48 * abs(cos(a * 2.5)) ** 0.7) * (layer ? 1 : 0.70) * (0.82 + 0.18 * sin(t * 1.1));
    const b = a + (layer ? 1 : -1) * t * 0.28;
    return [cos(b) * r, sin(b) * r, layer ? -0.05 : 0.06, r * 0.9];
  }, [5, 1.4, 5, 0.25, 0]],
  ['Fireworks', (k, n, t) => {
    const burst = k % 5;
    const [x, y] = [[-0.52, 0.05], [0.10, 0.42], [0.60, 0.02], [-0.10, -0.30], [0.62, 0.58]][burst];
    const u = scatter(k, 0.381966) * 2 - 1;
    const a = k * 2.399963;
    const age = (t * 0.42 + burst * 0.37) % 1;
    const r = 0.36 * (1 - (1 - age) ** 3) + 0.02;
    const s = sqrt(1 - u * u);
    return [x + cos(a) * s * r, y + u * r - 0.16 * age * age, sin(a) * s * r, burst / 5 + age * 0.15, cos(a) * s, u, sin(a) * s];
  }, [7, 0.5, 7, 0.35, 0]],
  ['Double helix', (k, n, t) => {
    const u = (k + 0.5) / n;
    const x = (u - 0.5) * 1.9;
    const a = u * 13 - t * 1.7 + (k % 2) * PI;
    // Every so often a rung joins the two strands.
    const r = floor(k / 2) % 6 === 0 ? 0.24 * (scatter(k) * 2 - 1) : 0.24;
    return [x, sin(a) * r + x * 0.28, cos(a) * r, (k % 2) * 0.5 + u * 0.4];
  }, [1, 3.0, 2, 0.4, 0]],
  ['Star', (k, n, t) => {
    const layer = k % 3;
    const [x, y] = outline(STAR, scatter(k));
    const s = 0.80 - layer * 0.21 + 0.03 * sin(t * 2.5 + layer * 2);
    const [p, z] = spin(x * s, 0, 0.7 * sin(t * 0.8));
    const a = 0.12 * sin(t * 0.7);
    return [p * cos(a) - y * s * sin(a), y * s * cos(a) + p * sin(a), z, layer / 3 + hypot(x, y) * 0.2];
  }, [5, 2.4, 5, 0.28, 0]],
  ['Free flight', null, [2, 1.6, 3, 0.5, 0]],
];

/** What the pattern on the grass is now. Where and when it began; its shape. */
const ground = { x: 0, z: 0, since: -99, form: SHAPES[0][2] };
const form = { value: [3, 2.6, 0, 0] };
const from = { value: [0, 0, 99, 0] };

export function startGround(x, z, time, shape) {
  Object.assign(ground, { x, z, since: time, form: SHAPES[shape][2] });
}

/** The same pattern at one place, for fireflies to blink to. From 0 to 1. */
export function pulseAt(x, z, time) {
  const [arms, rings, lobes, deep] = ground.form;
  const [dx, dz] = [x - ground.x, z - ground.z];
  const a = atan2(dz, dx);
  const r = hypot(dx, dz) * (1 - deep * 0.5 + deep * 0.5 * cos(a * lobes));
  return max(0, sin(r * rings * 0.7 + a * arms - time * 2.2)) ** 3;
}

/** Draws the pattern into the picture of light on the meadow, which grass, fluff and fairy all look up. */
export function groundLight() {
  const mesh = new Mesh(new PlaneGeometry(2, 2), new RawShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthTest: false, depthWrite: false, ...ADDED, uniforms: { ...common, uForm: form, uFrom: from },
    vertexShader: `in vec3 position; out vec2 vAt; void main() { vAt = position.xy * ${FIELD.toFixed(1)}; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `${night}${tints}
      in vec2 vAt;
      uniform vec4 uForm; // arms, rings, lobes, depth of the lobes
      uniform vec4 uFrom; // x, z, seconds since it began, heart
      out vec4 outColor;
      void main() {
        vec2 q = vAt - uFrom.xy;
        float far = length(q), a = atan(q.y, q.x);
        float r = far * (1.0 - uForm.w * 0.5 + uForm.w * 0.5 * cos(a * uForm.z));
        if (uFrom.w > 0.5) {
          // Distance to a heart, seen the right way up by the viewer
          vec2 h = vec2(abs(q.x), -q.y * 1.1 + 0.25 * far);
          r = length(vec2(h.x, h.y - h.x * 0.75)) * 1.05;
        }
        float t = uFrom.z;
        float wave = r * uForm.y * 1.5 + a * uForm.x - uTime * 1.7;
        float line = pow(0.5 + 0.5 * sin(wave), 3.0);
        float front = smoothstep(0.0, 1.2, t * 1.7 - far) * (1.0 + 1.6 * exp(-pow((t * 1.7 - far - 0.6) * 1.6, 2.0)));
        float strong = mix(0.35, 1.0, smoothstep(0.0, 1.0, t) * smoothstep(17.0, 8.0, t)) * front * exp(-far * 0.20) * smoothstep(0.15, 0.7, far);
        vec3 c = tintAt(r * 0.30 + a / 6.2831853 * min(uForm.x, 1.0) - uTime * 0.05) * line * strong * 1.25;
        // Slow pools of colour everywhere, so no part of the meadow is only green
        float flow = fbm(vAt * 0.42 + vec2(uTime * 0.05, -uTime * 0.03));
        c += tintAt(flow * 1.7 + uTime * 0.015) * smoothstep(0.42, 0.75, flow) * 0.34;
        outColor = vec4(c, 0.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.onBeforeRender = () => {
    form.value = ground.form.slice(0, 4);
    from.value = [ground.x, ground.z, common.uTime.value - ground.since, ground.form[4]];
  };
  return mesh;
}
