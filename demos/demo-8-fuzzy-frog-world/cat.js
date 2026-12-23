// The white long-haired cat: its coat, its face, and the ways it lies about.

import { Group, Matrix4, Quaternion, Vector2, Vector3 } from 'three';
import skinUrl from './cat.bin?url';
import { bonesGlsl, coatMaterial, creatureUniforms, drawn, eyeballs, growCoat, loadSkin, surface, thinCoat } from './creature.js';
import { heightAt, normalAt } from './land.js';
import { Rig } from './rig.js';
import { CAT, CAT_EYE, CAT_HEAD, TAIL } from './skeleton.js';

const { sin, cos, abs, min, max, exp, hypot, atan2 } = Math;
const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
export const CAT_SIZE = 1.3;

/** How the hair is at a point: long everywhere but the face and paws. */
function groom(p, n) {
  const [x, y, z] = p;
  const s = abs(x);
  const h = p.map((v, i) => (v - CAT_HEAD.at[i]) / CAT_HEAD.size);
  const head = smooth(-0.95, -0.6, h[1] + max(0, h[2]) * 0.6) * smooth(-1.3, -1.0, h[2]);
  const width = 0.0047;
  if (head > 0.5) {
    const hs = abs(h[0]);
    if (hypot(h[0] * 0.95, (h[1] + 0.17) * 1.3, h[2] - 1.02) < 0.105) return null; // nose
    // The line of the mouth
    if (h[2] > 0.75 && ((hs < 0.022 && h[1] < -0.2 && h[1] > -0.4) || (hs < 0.25 && h[1] < -0.36 && abs(hypot(hs - 0.12, h[1] + 0.33) - 0.125) < 0.022))) return null;
    const muzzle = smooth(0.42, 0.2, hypot(hs, h[1] + 0.33)) * smooth(0.6, 0.8, h[2]);
    const eye = hypot(hs - CAT_EYE.at[0], h[1] - CAT_EYE.at[1], h[2] - CAT_EYE.at[2]) / CAT_EYE.radius;
    if (eye < 1.0) return null;
    const ear = smooth(0.72, 0.9, h[1]) * smooth(0.3, 0.45, hs);
    if (ear > 0.5) {
      if (n[2] > 0.1) return h[1] < 0.95 ? { long: 0.055, comb: [x * 2, 0.9, 0.2], wide: 0.003, dense: 1.2 } : null; // bare and pink inside
      return { long: 0.028, comb: [x, 1, -0.2], wide: 0.004, dense: 2.4 };
    }
    // Away from the nose, short in front and longer to the sides and back
    const back = smooth(0.75, -0.25, h[2]);
    const ruff = smooth(0.1, -0.55, h[1]) * smooth(0.6, 0.05, h[2]);
    const lash = smooth(1.5, 1.05, eye);
    return {
      long: mix(mix(0.020, 0.062, back), 0.17, ruff) * (1 - 0.45 * lash) * (1 - 0.5 * muzzle), comb: [h[0] * 1.2, h[1] + 0.2 + 0.35 * back, h[2] - 1.25],
      wide: mix(0.0032, width, back), dense: mix(6.5, 3, back), curl: 0.03 + 0.05 * ruff,
    };
  }
  if (z < -0.52 && y < 0.24 && s < 0.13) {
    const t = (-z - 0.5) / 0.83;
    return { long: 0.17 + 0.20 * sin(min(1, t * 1.15 + 0.12) * 3.0), comb: [n[0] * 0.7, n[1] * 0.6 + 0.1, -1], wide: width, dense: 2.1, curl: 0.07 };
  }
  const paw = smooth(0.44, 0.66, z) * smooth(0.2, 0.1, y);
  if (paw > 0.03) return { long: mix(0.1, 0.022, paw), comb: [n[0] * 0.3, -0.25, 1], wide: mix(width, 0.0035, paw), dense: 1.5 + paw * 2 };
  const foot = smooth(-0.12, 0.0, z) * smooth(0.13, 0.07, y) * smooth(0.17, 0.2, s);
  if (foot > 0.3) return { long: 0.04, comb: [0, -0.2, 1], wide: 0.004, dense: 2 };
  // The bib
  const bib = smooth(0.18, 0.38, z) * smooth(0.12, 0.3, y);
  return {
    long: mix(0.25, 0.27, bib) * (0.75 + 0.25 * smooth(0.02, 0.2, y)), comb: [n[0] * mix(0.35, 0.9, bib), mix(-0.45, -1, bib), mix(-1, 0.25, bib)],
    wide: width, dense: 1.15, curl: 0.075,
  };
}

const whiskers = (head) => [1, -1].flatMap((s) => Array.from({ length: 13 }, (_, i) => {
  const brow = i > 9;
  const [row, k] = [i % 3, Math.floor(i / 3)];
  const h = brow ? [s * (0.42 + (i - 10) * 0.07), 0.42, 0.72] : [s * (0.2 + 0.055 * k), -0.27 - row * 0.05, 0.99 - 0.05 * k];
  const out = brow ? [s * 0.3, 0.8, 0.5] : [s * 0.75, 0.05 - row * 0.12, 0.55];
  const l = hypot(...out);
  return {
    at: h.map((v, c) => v * CAT_HEAD.size + CAT_HEAD.at[c]), out: out.map((v) => v / l), bone: head,
    long: brow ? 0.085 : 0.17 + 0.03 * k - 0.02 * row, comb: brow ? [s * 0.4, 0.4, -0.5] : [s, -0.25 - row * 0.12, -0.35], stiff: 0.85, wide: 0.0011, tint: 0,
  };
}));

export async function createCat() {
  const geometry = await loadSkin(skinUrl);
  const rig = new Rig(CAT);
  const uniforms = {
    ...creatureUniforms(rig),
    uSink: { value: 0 }, uLids: { value: new Vector2(1, 1) }, uGaze: { value: new Vector2() }, uPupil: { value: 0.35 }, uBreath: { value: 0 },
  };
  const count = CAT.length;
  const skin = drawn(geometry, surface(uniforms, `${bonesGlsl(count)}
    in vec4 position, normal;
    out vec3 vPlace, vNormal, vRest;
    out float vShade;
    void main() {
      mat4 m = skin();
      vPlace = (m * vec4(position.xyz, 1.0)).xyz;
      vNormal = mat3(m) * normal.xyz;
      vRest = position.xyz;
      vShade = normal.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
    }`, /* glsl */ `
    uniform float uSunny;
    in vec3 vPlace, vNormal, vRest;
    in float vShade;
    out vec4 outColor;
    void main() {
      vec3 h = (vRest - vec3(${CAT_HEAD.at.join(', ')})) / ${CAT_HEAD.size};
      h.x = abs(h.x);
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
      vec3 c = vec3(0.93, 0.89, 0.88);
      // A pink nose and the pink of the ears, dark lines round the eyes and mouth
      float nose = smoothstep(0.115, 0.095, length((h - vec3(0.0, -0.17, 1.02)) * vec3(0.95, 1.3, 1.0)));
      float ear = smoothstep(0.7, 0.9, h.y) * smoothstep(0.3, 0.5, h.x) * smoothstep(-0.1, 0.4, n.z);
      c = mix(c, vec3(0.95, 0.60, 0.61), ear);
      c = mix(c, vec3(0.86, 0.33, 0.36), nose);
      float eye = length(h - vec3(${CAT_EYE.at.join(', ')})) / ${CAT_EYE.radius};
      c = mix(c, vec3(0.40, 0.29, 0.30), smoothstep(1.09, 1.03, eye) * step(0.0, h.z));
      float lips = smoothstep(0.03, 0.0, abs(length(vec2(h.x - 0.12, h.y + 0.33)) - 0.125)) * step(h.y, -0.36) * step(0.75, h.z) * step(h.x, 0.25);
      lips = max(lips, smoothstep(0.016, 0.004, h.x) * step(h.y, -0.2) * step(-0.42, h.y) * step(0.85, h.z));
      c = mix(c, vec3(0.42, 0.17, 0.18), lips * 0.85);
      vec3 l = furLight(normalize(cross(n, vec3(0.3, 0.9, 0.2))), n, v, c, mix(0.8, 1.0, nose), mix(vShade, 1.0, 0.35 + 0.3 * ear), uSunny);
      l += nose * pow(max(dot(n, normalize(v + vec3(0.0, 0.8, 0.1))), 0.0), 40.0) * 0.35;
      outColor = vec4(milky(l, vPlace), 1.0);
    }`));
  const balls = eyeballs({ at: CAT_EYE.at.map((v, c) => v * CAT_HEAD.size + CAT_HEAD.at[c]), radius: CAT_EYE.radius * CAT_HEAD.size }, [0.3, 0.0, 0.95]);
  const eyes = drawn(balls.geometry, surface(uniforms, balls.vertex(count, rig.index.head), /* glsl */ `
    uniform vec2 uLids, uGaze;
    uniform float uPupil, uSunny;
    in vec3 vPlace, vNormal, vBall;
    in float vSide;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal), b = normalize(vBall);
      vec3 aim = normalize(vec3(uGaze, 1.0));
      // Look through the clear front of the eye to the iris behind it.
      vec2 q = (b.xy - aim.xy * b.z / aim.z) / 0.86;
      float r = length(q);
      float a = atan(q.y, q.x);
      float fibres = noise(vec2(a * 9.0, r * 3.0)) * 0.6 + noise(vec2(a * 23.0, r * 5.0)) * 0.4;
      vec3 iris = mix(vec3(0.10, 0.34, 0.62), vec3(0.36, 0.70, 0.88), smoothstep(0.25, 0.75, r) * 0.6 + fibres * 0.5);
      iris = mix(iris, vec3(0.72, 0.80, 0.55), smoothstep(0.55, 0.15, r) * 0.55);
      iris *= mix(1.0, 0.25, smoothstep(0.80, 1.02, r));
      iris *= 0.72 + 0.5 * smoothstep(0.4, -0.6, q.y);
      float slit = length(q / vec2(mix(0.10, 0.56, uPupil), mix(0.62, 0.60, uPupil)));
      iris = mix(vec3(0.008, 0.008, 0.012), iris, smoothstep(0.92, 1.06, slit));
      vec3 c = iris;
      c *= mix(around(n), vec3(0.8), 0.4) + SUNLIGHT * 0.12;
      vec3 glint = reflect(-v, n);
      c += air(glint) * (0.03 + 0.5 * pow(1.0 - max(dot(n, v), 0.0), 4.0)) * step(0.0, glint.y);
      c += vec3(1.0, 0.98, 0.96) * smoothstep(0.075, 0.05, length((b.xy - vec2(-0.20, 0.30)) * vec2(1.0, 0.85))) * 1.1;
      c += vec3(1.0) * smoothstep(0.035, 0.02, length(b.xy - vec2(0.2, -0.16))) * 0.5;
      // The lids: an almond, a little higher at the outer corner
      float x = b.x * vSide;
      float slant = x * 0.16;
      float curve = 1.0 - pow(min(1.0, abs(x) / 0.97), 2.4);
      float top = mix(-0.12, 0.86, uLids.x) * curve + slant - 0.1 * (1.0 - curve);
      float low = mix(-0.14, -0.80, uLids.y) * curve + slant - 0.1 * (1.0 - curve);
      float inside = min(top - b.y, b.y - low);
      c *= smoothstep(-0.05, 0.22, top - b.y) * 0.45 + 0.55;
      vec3 lid = furLight(vec3(0, 1, 0), n, v, vec3(0.97, 0.92, 0.90), 0.85, 0.95, uSunny);
      lid *= 0.88 + 0.24 * noise(vec2(b.x * 46.0, b.y * 9.0));
      lid = mix(vec3(0.035, 0.02, 0.024), lid, smoothstep(-0.05, -0.11, inside));
      c = mix(lid, c, smoothstep(-0.02, 0.015, inside));
      outColor = vec4(milky(c, vPlace), 1.0);
    }`, { side: 2 }));
  const coat = drawn(growCoat(geometry, 62000, groom, whiskers(rig.index.head)), coatMaterial(uniforms, count, /* glsl */ `
    lift = 0.34;
    deep = mix(vec3(0.86, 0.78, 0.79), vec3(0.80, 0.42, 0.42), tint);
    pale = mix(vec3(0.95, 0.925, 0.91), vec3(0.95, 0.68, 0.67), tint);`));
  return new Cat(rig, uniforms, [skin, eyes, coat]);
}

const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
const [q, q2, m] = [new Quaternion(), new Quaternion(), new Matrix4()];
const UP = new Vector3(0, 1, 0);

class Cat {
  constructor(rig, uniforms, parts) {
    this.rig = rig;
    this.uniforms = uniforms;
    this.group = new Group();
    this.group.add(...parts);
    this.coat = parts[2];
    this.place = new Vector3();
    this.heading = 0.5;
    this.rise = 1; // 0 when still under the fur
    this.nap = 0;
    this.roll = 0;
    this.wantNap = 0;
    this.wantRoll = 0;
    this.alarm = 0;
    this.shut = 0;
    this.nextBlink = 2;
    this.t = 0;
    this.watching = new Vector3(0, 0.4, 5);
    this.look = new Vector2();
    this.pull = null; // { to, amount } while being swallowed
  }

  /** Draws only a share of the hairs, each a little wider. */
  thin(share) { thinCoat(this.coat, share); }

  settle(x, z, heading) {
    this.place.set(x, heightAt(x, z), z);
    this.heading = heading;
    this.pull = null;
    this.nap = this.roll = this.wantNap = this.wantRoll = this.alarm = 0;
  }

  update(step) {
    const { rig, uniforms } = this;
    this.t += step;
    const t = this.t;
    const ease = (from, to, speed) => from + (to - from) * (1 - exp(-step * speed));
    this.nap = ease(this.nap, this.wantNap * (1 - this.alarm), 1.1);
    this.roll = ease(this.roll, this.wantRoll * (1 - this.alarm), 1.5);
    const { nap, roll, alarm } = this;
    const breath = sin(t * mix(1.7, 1.1, nap) + 0.4 * sin(t * 0.3));

    // Turn the head towards whatever is worth watching.
    a.copy(this.watching).sub(b.copy(this.place).setY(this.place.y + 0.75));
    const side = atan2(a.x, a.z) - this.heading;
    let yaw = atan2(sin(side), cos(side));
    if (abs(yaw) > 1.9 && this.alarm < 0.05) yaw = 0;
    const pitch = -atan2(a.y, hypot(a.x, a.z));
    this.look.x = ease(this.look.x, max(-1.05 - 0.4 * alarm, min(1.05 + 0.4 * alarm, yaw)) * (1 - nap) * (1 - 0.6 * roll), 2.6 + alarm * 5);
    this.look.y = ease(this.look.y, max(-0.6, min(0.5, pitch)) * (1 - nap), 2.6 + alarm * 5);
    const { x: turn, y: tilt } = this.look;

    rig.bend('hips', 0, 0, roll * 1.18 + 0.05);
    rig.place.set(-roll * 0.05, 0.2 - 0.015 * nap - 0.065 * roll + breath * 0.001, -0.28);
    rig.bend('spine', -0.02 + 0.05 * nap, 0.12 * roll, 0.18 * roll);
    rig.bend('chest', -0.05 - 0.05 * alarm + 0.013 * breath + 0.06 * nap, 0.05 * sin(t * 0.21), 0.12 * roll);
    rig.bend('neck', 0.72 * nap - 0.12 * alarm + tilt * 0.3 - 0.35 * roll, turn * 0.4, -turn * 0.1 - 0.25 * roll);
    rig.bend('head', -0.3 * nap + tilt * 0.65 - 0.16 * roll + 0.02 * breath, turn * 0.58, 0.07 * sin(t * 0.37) - turn * 0.12 + 0.1 * nap - 0.5 * roll);
    for (const [name, s, k] of [['L', 1, 0], ['R', -1, 1.7]]) {
      const twitch = max(0, sin(t * 0.9 + k) * sin(t * 2.3 + k * 3) - 0.72) * 2.6 * sin(t * 26);
      rig.bend(`ear${name}`, -0.75 * alarm + twitch * 0.3, s * (0.12 + 0.5 * alarm + twitch * 0.35), s * (-0.55 * alarm - 0.1 * nap));
      // Paws knead now and then.
      const knead = smooth(0.35, 0.8, sin(t * 0.16 + 1)) * (1 - nap) * sin(t * 3.1 + s * 1.57) * (1 - alarm);
      rig.bend(`arm${name}`, -0.07 * knead - 0.35 * roll * (s > 0 ? 1.8 : 0.6), s * (0.02 + 0.10 * nap) + (s < 0 ? -0.05 : 0.02));
      rig.bend(`forearm${name}`, 0.1 * knead + roll * (s > 0 ? 0.75 : 0.35), 0);
      rig.bend(`paw${name}`, 0.12 * max(0, knead) + roll * 0.55 - 0.02, 0);
    }
    for (let i = 0; i < TAIL; i++) {
      const along = i / (TAIL - 1);
      const lazy = sin(t * 0.8 - i * 0.45) * 0.10 * along + max(0, sin(t * 0.31 + 2)) * sin(t * 2.2 - i * 0.6) * 0.16 * along * along;
      rig.bend(`tail${i}`, (i === 0 ? 0.06 : -0.015) + 0.05 * along * max(0, sin(t * 0.63)) - alarm * 0.16 * (i < 4 ? 1 : 0.2), 0.17 + 0.27 * along * (1 - 0.7 * alarm) + lazy, -roll * (i === 0 ? 1.1 : 0));
    }

    // Eyes: slow blinks, wide when frightened
    this.nextBlink -= step;
    if (this.nextBlink < -0.55) this.nextBlink = 2.5 + 5 * abs(sin(t * 7.7));
    const blink = this.nextBlink < 0 ? sin(min(1, -this.nextBlink / 0.55) * Math.PI) : 0;
    const drowsy = 0.12 + 0.26 * smooth(0.2, 0.9, sin(t * 0.23));
    const lids = (1 - max(blink, smooth(0.25, 0.8, nap))) * mix(1 - drowsy, 1.2, alarm) * mix(1, 0.55, roll);
    uniforms.uLids.value.set(lids, max(lids, 0.15) * mix(0.9, 1.1, alarm) * (1 - smooth(0.6, 1, blink)));
    uniforms.uPupil.value = ease(uniforms.uPupil.value, mix(0.42 + 0.14 * sin(t * 0.4), 0.95, alarm), 5);
    uniforms.uGaze.value.set(max(-0.35, min(0.35, (yaw - turn) * 0.7)), max(-0.25, min(0.25, (tilt - pitch) * 0.6)));
    uniforms.uFluffed.value = alarm * 0.75;

    // Stand it on the ground
    const { x, z } = this.place;
    const n = normalAt(x, z, 0.5);
    const y = heightAt(x, z) + 0.03 - (1 - smooth(0, 1, this.rise)) * 1.25;
    q.setFromUnitVectors(UP, a.set(...n)).multiply(q2.setFromAxisAngle(UP, this.heading));
    b.set(x, y, z);
    if (this.rise < 1) b.x += sin(t * 22) * 0.02 * smooth(1, 0.6, this.rise);
    c.setScalar(CAT_SIZE);
    rig.root.compose(b, q, c);
    if (this.pull) this.#stretch(this.pull);
    uniforms.uFloor.value.set(n[0], n[1], n[2], n[0] * x + n[1] * heightAt(x, z) + n[2] * z - (this.pull || this.rise < 1 ? 3 : 0)); // no floor while it is off the ground or under it
    rig.solve();
    this.group.visible = this.rise > 0.02 && !(this.pull?.amount >= 1);
  }

  /** Drawn out into a noodle on its way to the mouth. */
  #stretch({ to, amount }) {
    const middle = a.copy(b).setY(b.y + 0.4);
    const along = c.copy(to).sub(middle);
    const far = along.length() || 1;
    along.divideScalar(far);
    const size = mix(1, 0.1, smooth(0.25, 1, amount));
    const long = size * (1 + 1.1 * sin(min(1, amount * 1.15) * Math.PI));
    const at = middle.clone().lerp(to, amount * amount);
    const thin = size / Math.sqrt(long / size);
    // Scale by `long` along the pull and `thin` across it
    const k = long - thin;
    const { x, y, z } = along;
    m.set(
      thin + k * x * x, k * x * y, k * x * z, 0,
      k * x * y, thin + k * y * y, k * y * z, 0,
      k * x * z, k * y * z, thin + k * z * z, 0,
      0, 0, 0, 1,
    );
    m.setPosition(at.sub(middle.clone().applyMatrix4(m)));
    this.rig.root.premultiply(m);
  }
}
