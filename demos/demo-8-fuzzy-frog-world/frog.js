// An orange frog: its skin, its hop, its enormous mouth, and the long orange hair it can grow.

import { Group, InstancedBufferGeometry, Quaternion, Vector2, Vector3 } from 'three';
import { bonesGlsl, coatMaterial, creatureUniforms, drawn, eyeballs, growCoat, loadSkin, surface, thinCoat } from './creature.js';
import skinUrl from './frog.bin?url';
import { heightAt, normalAt } from './land.js';
import { Rig } from './rig.js';
import { FROG, FROG_EYE, FROG_MOUTH, GAPE } from './skeleton.js';

const { sin, cos, abs, min, max, exp, hypot, atan2, sqrt, PI } = Math;
export const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const LIMBS = [['armL', 'forearmL', 'handL', null], ['armR', 'forearmR', 'handR', null], ['thighL', 'shinL', 'footL', 'toesL'], ['thighR', 'shinR', 'footR', 'toesR']];

/** Long over the back and head, short round the eyes and lips, none in the mouth or on the toes. */
function groom(p, n) {
  const [x, y, z] = p;
  const s = abs(x);
  const eye = hypot(s - FROG_EYE.at[0], y - FROG_EYE.at[1], z - FROG_EYE.at[2]) / FROG_EYE.radius;
  if (eye < 1.05) return null;
  const wide = 0.0085;
  if (s > 0.3) { // legs
    if (s > 0.78 || (z > 0.12 && y < 0.09)) return null;
    const hind = z < -0.15;
    return hind ? { long: 0.26 * smooth(0.8, 0.6, s) + 0.05, comb: [0.4 * Math.sign(x), -1, -0.5], wide, dense: 0.9, curl: 0.06 } : { long: 0.12, comb: [x, -1, 0], wide, dense: 0.9, curl: 0.05 };
  }
  const front = smooth(0.0, 0.36, z);
  const top = smooth(0.24, 0.42, y);
  const near = smooth(2.1, 1.1, eye);
  if (y > 0.27 && z > 0.42) return { long: 0.05 + 0.2 * smooth(0.5, 0.42, z), comb: [x * 3, 0.9, -1], wide: 0.006, dense: 1.8, curl: 0.04 }; // up over the snout
  if (z > 0.05 && y < 0.3) return { long: 0.16 * smooth(0.1, 0.5, hypot(x, z)) + 0.05, comb: [x * 1.5, -1, -0.25], wide, dense: 0.8, curl: 0.05 }; // beard
  // A parting down the middle, falling to both sides
  return {
    long: mix(0.66, 0.24, front) * (1 - 0.76 * near) * mix(0.8, 1, top), comb: [(x + 0.02 * Math.sign(x)) * 4.5, -0.5 + 0.35 * top, mix(-0.75, -0.9, front)],
    wide, dense: 1.25 + front * 0.5, curl: 0.09,
  };
}

/** The same strands, to be counted separately. */
const twin = (geometry) => {
  const copy = new InstancedBufferGeometry();
  copy.setIndex(geometry.index);
  for (const [name, attribute] of Object.entries(geometry.attributes)) copy.setAttribute(name, attribute);
  copy.instanceCount = geometry.instanceCount;
  return copy;
};

/** Loads what all frogs share, and returns a function that makes one. */
export async function hatchery() {
  const geometry = await loadSkin(skinUrl);
  const coat = growCoat(geometry, 38000, groom, [], 8);
  const balls = eyeballs(FROG_EYE, [0.66, 0.16, 0.74]);
  const count = FROG.length;
  let made = 0;

  const skinVertex = `${bonesGlsl(count)}
    uniform float uThroat, uBelly, uSink;
    in vec4 position, normal;
    out vec3 vPlace, vNormal, vRest;
    out float vShade, vMouth;
    void main() {
      vec3 p = position.xyz, n = normal.xyz;
      vec3 chin = (p - vec3(0.0, 0.14, 0.10)) / vec3(0.24, 0.13, 0.2);
      p += n * exp(-dot(chin, chin) * 1.6) * 0.075 * uThroat * (1.0 - position.w);
      vec3 gut = (p - vec3(0.0, 0.25, -0.12)) / vec3(0.32, 0.26, 0.36);
      p += normalize(p - vec3(0.0, 0.27, -0.12)) * exp(-dot(gut, gut) * 1.1) * 0.20 * uBelly * step(abs(p.x), 0.32) * (1.0 - position.w);
      // Eyes sink into the head to push food down, as a real frog's do.
      vec3 e = vec3(abs(p.x), p.yz) - vec3(${FROG_EYE.at.join(', ')});
      p.y -= smoothstep(1.7, 0.9, length(e) / ${FROG_EYE.radius}) * smoothstep(-0.09, 0.02, e.y) * uSink * 0.105;
      mat4 m = skin();
      vPlace = (m * vec4(p, 1.0)).xyz;
      vNormal = mat3(m) * n;
      vRest = position.xyz;
      vMouth = position.w;
      vShade = normal.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
    }`;
  const wet = /* glsl */ `
    uniform float uSunny, uHue, uSeed, uGrown;
    /** Damp skin that lets some light through. */
    vec3 damp(vec3 n, vec3 v, vec3 c, float shade, float gloss_) {
      float wrap = max(0.0, (dot(n, uSun) + 0.35) / 1.35);
      vec3 l = c * (around(n) * shade * 1.05 + SUNLIGHT * wrap * mix(shade, 1.0, 0.4) * uSunny);
      l += c * c * vec3(1.2, 0.5, 0.2) * pow(max(dot(-v, uSun), 0.0), 2.0) * 0.4 * pow(1.0 - max(dot(n, v), 0.0), 2.0) * uSunny;
      vec3 r = reflect(-v, n);
      float f = 0.035 + 0.55 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
      l += air(r) * f * shade * gloss_ * smoothstep(-0.4, 0.4, r.y);
      vec3 h = normalize(uSun + v);
      l += SUNLIGHT * (pow(max(dot(n, h), 0.0), 90.0) * 1.1 + pow(max(dot(n, h), 0.0), 18.0) * 0.12) * gloss_ * uSunny;
      // The bright fog overhead makes a broad soft shine.
      l += vec3(0.9, 0.92, 1.0) * pow(max(dot(n, normalize(v + vec3(0.1, 1.3, 0.2))), 0.0), 34.0) * 0.30 * gloss_ * shade;
      return l;
    }
    float eggy(vec3 p, vec3 r) { float k = length(p / r); return k * (k - 1.0) / max(length(p / (r * r)), 1e-4); }
    vec3 orange(float up, float spots) {
      vec3 back = mix(vec3(0.93, 0.21, 0.018), vec3(0.98, 0.37, 0.03), uHue);
      vec3 c = mix(vec3(0.98, 0.70, 0.40), back, up);
      return mix(c, vec3(0.62, 0.07, 0.012), spots * up);
    }`;
  const skinFragment = `${wet}
    in vec3 vPlace, vNormal, vRest;
    in float vShade, vMouth;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal), q = vRest;
      // Tiny bumps
      float e = 0.004;
      vec3 k = q * 95.0;
      float bump = noise(k);
      vec3 g = vec3(noise(k + vec3(0.3, 0, 0)), noise(k + vec3(0, 0.3, 0)), noise(k + vec3(0, 0, 0.3))) - bump;
      n = normalize(n - (g - n * dot(g, n)) * 0.42 * smoothstep(9.0, 3.0, distance(vPlace, cameraPosition)));
      float edge = noise(q * 9.0 + uSeed * 7.0) - 0.5;
      float up = smoothstep(0.155, 0.30, q.y + edge * 0.07 + smoothstep(0.3, 0.5, abs(q.x)) * 0.1 + smoothstep(0.24, 0.34, abs(q.x)) * smoothstep(-0.10, -0.03, q.z) * 0.3);
      float spots = smoothstep(0.60, 0.69, noise(q * vec3(13.0, 13.0, 10.0) + uSeed * 31.0) + 0.05 * edge) * 0.75;
      // Bands across the legs
      spots = max(spots, smoothstep(0.35, 0.8, sin(abs(q.x) * 34.0 + q.z * 13.0 + edge * 2.0)) * smoothstep(0.34, 0.42, abs(q.x)) * 0.6);
      vec3 c = orange(up, spots);
      // A pale line along the lip and a golden one down each side
      float fold = smoothstep(0.022, 0.0, abs(abs(q.x) - mix(0.17, 0.2, smoothstep(-0.3, 0.1, q.z)))) * smoothstep(0.36, 0.42, q.y) * smoothstep(0.14, 0.05, q.z);
      c = mix(c, vec3(1.0, 0.62, 0.14), fold * 0.7);
      c = mix(c, vec3(0.80, 0.19, 0.02), uGrown); // under the hair
      c *= 0.9 + 0.2 * bump;
      vec3 inside = mix(vec3(0.72, 0.16, 0.19), vec3(0.30, 0.03, 0.05), smoothstep(0.24, 0.02, q.z));
      // Pink from just inside the lips. The lower jaw is measured as if it were shut.
      vec2 w = q.yz - vec2(${FROG_MOUTH[1]}, ${FROG_MOUTH[2]});
      vec2 down = vec2(w.x * ${cos(GAPE).toFixed(5)} + w.y * ${sin(GAPE).toFixed(5)}, w.y * ${cos(GAPE).toFixed(5)} - w.x * ${sin(GAPE).toFixed(5)});
      if (w.x < -w.y * ${Math.tan(GAPE / 2).toFixed(5)}) w = down;
      vec3 h = vec3(q.x, w + vec2(${FROG_MOUTH[1]}, ${FROG_MOUTH[2]}));
      float skull = min(eggy(h - vec3(0.0, 0.32, 0.16), vec3(0.285, 0.15, 0.345)), eggy(h - vec3(0.0, 0.29, 0.18), vec3(0.30, 0.075, 0.32)));
      c = mix(c, inside, smoothstep(-0.014, -0.022, skull) * smoothstep(0.0, 0.03, w.y) * smoothstep(0.28, 0.25, abs(q.x)));
      float shade = mix(vShade, vShade * 0.75, vMouth);
      vec3 l = damp(n, v, c, shade, 0.85 * (1.0 - 0.75 * uGrown));
      outColor = vec4(milky(l, vPlace), 1.0);
    }`;
  const eyeVertex = balls.vertex(count, FROG.findIndex(([name]) => name === 'head'));
  const eyeFragment = `${wet}
    uniform vec2 uLids, uGaze;
    in vec3 vPlace, vNormal, vBall;
    in float vSide;
    out vec4 outColor;
    void main() {
      vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal), b = normalize(vBall);
      vec3 aim = normalize(vec3(uGaze, 1.0));
      vec2 q = b.xy - aim.xy * b.z / aim.z;
      float r = length(q) / 0.80 + step(b.z, 0.0);
      float a = atan(q.y, q.x);
      float flecks = noise(vec2(a * 14.0, r * 7.0)) * 0.6 + noise(q * 34.0) * 0.4;
      vec3 c = mix(vec3(0.98, 0.62, 0.07), vec3(1.0, 0.86, 0.32), smoothstep(0.3, 0.8, flecks));
      c = mix(c, vec3(0.42, 0.13, 0.02), smoothstep(0.62, 1.0, r) * 0.9);
      float pupil = length(q / vec2(0.50, 0.30)); // lying down, like a frog's
      c = mix(vec3(0.006, 0.005, 0.008), c, smoothstep(0.95, 1.05, pupil));
      c += vec3(0.5, 0.35, 0.05) * smoothstep(0.10, 0.0, abs(pupil - 1.08));
      c *= around(n) + SUNLIGHT * 0.2;
      vec3 glint = reflect(-v, n);
      c += air(glint) * (0.04 + 0.6 * pow(1.0 - max(dot(n, v), 0.0), 4.0)) * step(0.0, glint.y);
      vec3 shine = normalize(v * 1.5 + vec3(-0.45, 0.95, 0.2));
      c += vec3(1.0) * smoothstep(0.978, 0.986, dot(n, shine)) * 1.2;
      // Lids close from above and below.
      float top = mix(-0.15, 0.93, uLids.x) - 0.18 * b.x * b.x - 0.05 * vSide * b.x;
      float low = mix(-0.17, -0.86, uLids.y) + 0.12 * b.x * b.x;
      float open = min(min(top - b.y, b.y - low), (0.99 - r) * 0.8);
      vec3 lid = damp(n, v, orange(1.0, smoothstep(0.62, 0.7, noise(b * 6.0 + uSeed * 9.0)) * 0.5), 0.95, 0.8);
      lid = mix(lid * 0.35, lid, smoothstep(0.0, -0.10, open));
      c = mix(lid, c * mix(0.45, 1.0, smoothstep(0.0, 0.3, top - b.y)), smoothstep(-0.015, 0.015, open));
      outColor = vec4(milky(c, vPlace), 1.0);
    }`;
  const coatColors = /* glsl */ `
    deep = mix(vec3(0.72, 0.10, 0.010), vec3(0.84, 0.17, 0.015), uHue);
    pale = mix(vec3(1.0, 0.31, 0.025), vec3(1.0, 0.54, 0.13), smoothstep(0.35, 0.95, noise(q * 0.6) * 0.7 + hash(seed * 19.0) * 0.45));`;

  return () => {
    const rig = new Rig(FROG, LIMBS.map(([a, b, c, tip]) => [a, b, c, tip ?? b])); // hands point the way set below
    rig.limbs.slice(0, 2).forEach((limb, i) => limb.along.set(i ? -0.45 : 0.45, 0, 0.9).normalize());
    const uniforms = {
      ...creatureUniforms(rig),
      uThroat: { value: 0 }, uBelly: { value: 0 }, uSink: { value: 0 }, uHue: { value: 0.5 }, uSeed: { value: made++ * 0.37 },
      uLids: { value: new Vector2(1, 1) }, uGaze: { value: new Vector2() },
    };
    uniforms.uGrown.value = 0;
    const parts = [
      drawn(geometry, surface(uniforms, skinVertex, skinFragment)),
      drawn(balls.geometry, surface(uniforms, eyeVertex, eyeFragment, { side: 2 })),
      drawn(twin(coat), coatMaterial(uniforms, count, coatColors)),
    ];
    parts[2].material.vertexShader = parts[2].material.vertexShader.replace('uniform vec3 uSwing;', 'uniform vec3 uSwing;\n  uniform float uHue;');
    return new Frog(rig, uniforms, parts);
  };
}

const [a, b, c, d] = Array.from({ length: 4 }, () => new Vector3());
const [q, q2] = [new Quaternion(), new Quaternion()];
const UP = new Vector3(0, 1, 0);
const LIFT = 0.055; // how much the fur holds a frog up

export class Frog {
  constructor(rig, uniforms, parts) {
    this.rig = rig;
    this.uniforms = uniforms;
    this.group = new Group();
    this.group.add(...parts);
    [, , this.coat] = parts;
    this.place = new Vector3();
    this.goal = new Vector3(); // what it looks at
    this.appear(0, 0, 0, 0.35);
    this.rise = 1;
  }

  /** Starts it afresh, under the fur. */
  appear(x, z, heading, size) {
    this.place.set(x, heightAt(x, z), z);
    this.heading = this.facing = heading;
    this.size = this.wantSize = size;
    this.swell = 0; // speed of growing
    this.rise = 0;
    this.going = false; // sinking back under
    this.hop = null;
    this.air = 0;
    this.crouch = 0;
    this.squash = this.squashing = 0;
    this.open = this.wantOpen = 0;
    this.jawSpeed = 0;
    this.gulp = 9;
    this.hair = this.wantHair = 0;
    this.lounge = 0;
    this.wantLounge = 0;
    this.lean = 0;
    this.pull = null;
    this.t = Math.random() * 50;
    this.blink = 1 + Math.random() * 4;
    this.gaze = new Vector2();
    this.head = new Vector2();
    this.swing = new Vector3();
    this.was = this.place.clone();
    this.speed = new Vector3();
    this.goal.set(0, 0.4, 0);
    this.uniforms.uHue.value = Math.random();
  }

  /** Draws only a share of the hairs, each a little wider. */
  thin(share) { thinCoat(this.coat, share); }

  get busy() { return !!this.hop || this.rise < 1; }
  /** How high it stands. */
  get tall() { return this.size * 0.68; }

  mouth(out = new Vector3()) {
    return this.rig.point('head', [0, FROG_MOUTH[1], 0.30], out);
  }

  leap(x, z, lively = 1) {
    const [dx, dz] = [x - this.place.x, z - this.place.z];
    const far = hypot(dx, dz);
    this.hop = {
      from: this.place.clone(), to: new Vector3(x, heightAt(x, z), z), t: 0, far, heading: atan2(dx, dz), was: this.heading,
      ready: 0.2 + 0.07 * this.size, time: (0.34 + 0.2 * sqrt(far)) * (0.92 + 0.12 * this.size) / lively, high: (0.16 + 0.27 * far) * (0.85 + 0.2 * this.size),
    };
  }

  face(x, z) { this.facing = atan2(x - this.place.x, z - this.place.z); }

  swallow() { this.gulp = 0; }

  update(step) {
    const { rig, uniforms } = this;
    this.t += step;
    const ease = (from, to, speed) => from + (to - from) * (1 - exp(-step * speed));
    const swingTo = (from, to, speed) => from + atan2(sin(to - from), cos(to - from)) * (1 - exp(-step * speed));

    // Growing overshoots and wobbles.
    this.swell += ((this.wantSize - this.size) * 60 - this.swell * 6) * step;
    this.size += this.swell * step;
    this.squashing += (-this.squash * 190 - this.squashing * 13) * step;
    this.squash += this.squashing * step;
    this.jawSpeed += ((this.wantOpen - this.open) * 260 - this.jawSpeed * 24) * step;
    this.open = max(0, this.open + this.jawSpeed * step);
    this.hair += (this.wantHair - this.hair) * (1 - exp(-step * 0.55));
    this.lounge = ease(this.lounge, this.wantLounge, 1.4);
    this.rise = this.going ? max(0, this.rise - step / 1.1) : min(1, this.rise + step / 0.9);
    this.gulp += step;

    let u = -1;
    this.air = 0;
    let climb = 0;
    if (this.hop) {
      const { hop } = this;
      hop.t += step;
      this.facing = hop.heading;
      this.heading = swingTo(this.heading, hop.heading, 14);
      this.crouch = smooth(0, hop.ready * 0.8, hop.t) * (1 - smooth(hop.ready * 0.85, hop.ready * 1.2, hop.t));
      u = (hop.t - hop.ready) / hop.time;
      if (u >= 1) {
        this.place.copy(hop.to);
        this.hop = null;
        this.squashing = -2.3 - min(1.5, hop.far * 0.6);
        this.crouch = 0;
        u = -1;
        this.landed = true;
      } else if (u > 0) {
        this.place.lerpVectors(hop.from, hop.to, u);
        this.air = 4 * u * (1 - u) * hop.high;
        climb = (4 * (1 - 2 * u) * hop.high + hop.to.y - hop.from.y) / max(hop.far, 0.1);
      }
    } else this.heading = swingTo(this.heading, this.facing, 5);

    const flying = u > 0 ? smooth(0, 0.12, u) * smooth(1, 0.86, u) : 0;
    const { lounge, open } = this;
    // Look at things with the head first, then the eyes.
    a.copy(this.goal).sub(b.copy(this.place).setY(this.place.y + this.tall));
    const side = atan2(a.x, a.z) - this.heading;
    let yaw = atan2(sin(side), cos(side));
    if (abs(yaw) > 2) yaw = 0;
    const pitch = -atan2(a.y, max(0.2, hypot(a.x, a.z)));
    this.head.x = ease(this.head.x, max(-0.42, min(0.42, yaw * 0.6)) * (1 - flying), 5);
    this.head.y = ease(this.head.y, max(-0.35, min(0.3, pitch * 0.5)) * (1 - flying), 5);

    const tilt = mix(mix(-0.47, -0.16, lounge), -atan2(climb * 0.8, 1) * 0.8 - 0.08, flying) + this.crouch * 0.22 - this.lean * 0.12;
    const low = 0.345 - 0.085 * lounge - 0.075 * this.crouch + this.squash * 0.35;
    rig.place.set(0, mix(low, 0.34, flying), -0.06 + this.crouch * -0.03 + this.lean * 0.14);
    rig.bend('body', tilt + 0.008 * sin(this.t * 2.2), 0, 0.02 * sin(this.t * 0.7) * lounge);
    const gulp = this.gulp < 1.5 ? sin(min(1, this.gulp / 0.5) * PI) + 0.6 * sin(min(1, max(0, this.gulp - 0.6) / 0.45) * PI) : 0;
    rig.bend('head', -tilt * 0.45 - open * 0.42 + this.head.y - gulp * 0.18, this.head.x, 0);
    rig.bend('jaw', open * 0.72 - GAPE - 0.03);

    // Feet stay planted at take-off, trail behind in the air and swing forward to land.
    const { sin: sh, cos: ch } = { sin: sin(this.heading), cos: cos(this.heading) };
    const gone = u > 0 ? hypot(this.place.x - this.hop.from.x, this.place.z - this.hop.from.z) / this.size : 0;
    const planted = u > 0 ? 1 - smooth(0.06, 0.24, u) : 0;
    const trail = u > 0 ? smooth(0.06, 0.24, u) * (1 - smooth(0.58, 0.95, u)) : 0;
    const spread = lounge * 0.10;
    q.copy(rig.turn[0]);
    rig.limbs.forEach((limb, i) => {
      const s = i % 2 ? -1 : 1;
      if (i < 2) {
        const reaching = u > 0 ? smooth(0.45, 0.9, u) : 0;
        limb.goal.set(s * (0.25 + spread), 0.03, 0.30 + lounge * 0.16 + this.lean * 0.05);
        a.set(s * 0.25, mix(0.10, 0.02, reaching), mix(-0.02, 0.42, reaching));
        limb.goal.lerp(a, flying);
        limb.pole.set(s, 0.05, -0.55);
        rig.footing(limb, a.set(s * mix(0.45, 0.3, lounge), -flying * 0.6, 0.9), UP, limb.foot);
      } else {
        limb.goal.set(s * (0.30 + spread * 0.7), 0.045, -0.30 - 0.05 * lounge);
        limb.goal.y -= planted * (this.air / this.size);
        limb.goal.z -= planted * gone;
        // Where the ankles trail, in step with the body
        a.set(s * 0.19, -0.05, -1.02).applyQuaternion(q).add(rig.place);
        limb.goal.lerp(a, trail);
        limb.pole.set(s * mix(0.85, 1, trail), mix(0.42, 0.3, trail), mix(0.55, 0.2, trail));
        rig.footing(limb, a.set(s * 0.55, -planted * 0.3, 0.85), UP, limb.foot);
        rig.footing(limb, a.set(s * 0.22, -0.25, -1).applyQuaternion(q), b.set(0, 1, -0.2).applyQuaternion(q), q2);
        limb.foot.slerp(q2, trail);
      }
    });

    // Eyes
    this.blink -= step;
    if (this.blink < -0.22) this.blink = 1.5 + Math.random() * 5;
    const wink = this.blink < 0 ? sin(min(1, -this.blink / 0.22) * PI) : 0;
    const shut = max(wink, gulp * 0.9, lounge * (0.42 + 0.14 * sin(this.t * 0.4)));
    uniforms.uLids.value.set(1 - min(1, shut), 1 - min(1, max(wink, gulp * 0.8)));
    uniforms.uSink.value = min(1, max(0, gulp)) * 0.9;
    this.gaze.x = ease(this.gaze.x, max(-0.4, min(0.4, (yaw - this.head.x) * 0.5)), 9);
    this.gaze.y = ease(this.gaze.y, max(-0.3, min(0.3, -(pitch - this.head.y) * 0.5)), 9);
    uniforms.uGaze.value.copy(this.gaze);
    const croak = max(0, sin(this.t * 0.7)) ** 6;
    uniforms.uThroat.value = 0.22 + 0.2 * sin(this.t * 9) * (1 - flying) + croak * 1.1 * (1 - open) + gulp * 1.6;
    uniforms.uBelly.value = 0.05 * sin(this.t * 2.2) + smooth(0.35, 0.8, this.gulp) * exp(-max(0, this.gulp - 0.8) * 0.8) * 0.9;
    uniforms.uGrown.value = this.hair;

    // Stand it on the ground, leaning with the slope.
    const { x, z } = this.place;
    const n = normalAt(x, z, 0.12 + this.size * 0.3);
    const y = this.place.y + LIFT * (1 - 0.5 * min(1, this.size / 2)) + this.air - (1 - smooth(0, 1, this.rise)) * (0.85 * this.size + 0.2);
    q.setFromUnitVectors(UP, a.set(n[0] * (1 - flying), n[1], n[2] * (1 - flying)).normalize()).multiply(q2.setFromAxisAngle(UP, this.heading));
    const wide = 1 - this.squash * 0.35;
    d.set(this.size * wide, this.size * (1 + this.squash * 0.7), this.size * wide);
    rig.root.compose(b.set(x, y, z), q, d);
    if (this.pull) {
      // On its way down another frog's throat
      const { to, amount } = this.pull;
      const size = this.size * mix(1, 0.22, smooth(0.15, 0.9, amount));
      b.lerp(to, amount * amount * (3 - 2 * amount));
      b.y += sin(amount * PI) * 0.12;
      rig.root.compose(b, q.multiply(q2.setFromAxisAngle(a.set(1, 0, 0), amount * 2.2)), d.set(size, size * 0.9, size));
    }
    uniforms.uFloor.value.set(n[0], n[1], n[2], n[0] * x + n[1] * this.place.y + n[2] * z - (this.rise < 1 ? 5 : 0));
    rig.solve();

    // Loose hair lags behind.
    c.copy(this.place).setY(y);
    d.copy(c).sub(this.was).divideScalar(max(step, 1e-3)).clampLength(0, 6);
    this.was.copy(c);
    a.copy(d).sub(this.speed).multiplyScalar(-0.9).addScaledVector(d, -0.35);
    this.speed.lerp(d, 1 - exp(-step * 7));
    this.swing.lerp(a.clampLength(0, 2.2), 1 - exp(-step * 8));
    uniforms.uSwing.value.copy(this.swing);
    this.coat.visible = this.hair > 0.01;
    this.group.visible = this.rise > 0.01 && !(this.pull?.amount >= 1);
  }
}
