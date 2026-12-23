// Small things: the sticky tongue, fluff in the air, and tufts that fly up when somebody is eaten.

import {
  BufferGeometry, Float32BufferAttribute, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, RawShaderMaterial, Vector3,
} from 'three';
import { randomizer } from '../../shared/random.js';
import { heightAt } from './land.js';
import { common, lock, world } from './world-glsl.js';

export class Tongue {
  constructor() {
    const position = [];
    const index = [];
    const [LONG, ROUND] = [24, 12];
    for (let j = 0; j <= LONG; j++) for (let k = 0; k <= ROUND; k++) {
      position.push(j / LONG, (k / ROUND) * Math.PI * 2, 0);
      if (j && k) {
        const q = j * (ROUND + 1) + k;
        index.push(q, q - 1, q - ROUND - 2, q, q - ROUND - 2, q - ROUND - 1);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    this.uniforms = { ...common, uFrom: { value: new Vector3() }, uTo: { value: new Vector3() }, uThick: { value: 0.05 }, uSag: { value: 0 } };
    this.mesh = new Mesh(geometry, new RawShaderMaterial({
      glslVersion: GLSL3, uniforms: this.uniforms, side: 2,
      vertexShader: `${world}
        uniform vec3 uFrom, uTo;
        uniform float uThick, uSag;
        in vec3 position;
        out vec3 vPlace, vNormal;
        void main() {
          float t = position.x;
          vec3 along = uTo - uFrom;
          float far = max(length(along), 1e-3);
          vec3 z = along / far;
          vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), z) + 1e-4), y = cross(z, x);
          // Thick at the root, thin in the middle, a sticky pad at the end
          float r = uThick * (0.62 - 0.30 * sin(min(1.0, t * 1.2) * 3.14159) + 1.0 * smoothstep(0.80, 0.95, t)) * sqrt(max(0.0, 1.0 - pow(max(0.0, (t - 0.9) / 0.1), 2.0)));
          vec3 n = x * cos(position.y) + y * sin(position.y);
          vPlace = uFrom + along * t + n * r * vec3(1.0, 0.75, 1.0);
          vPlace.y += sin(t * 3.14159) * uSag * far + sin(t * 14.0 - uTime * 40.0) * 0.012 * far * sin(t * 3.14159);
          vNormal = n;
          gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
        }`,
      fragmentShader: `${world}
        in vec3 vPlace, vNormal;
        out vec4 outColor;
        void main() {
          vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal);
          if (dot(n, v) < 0.0) n = -n;
          vec3 c = vec3(0.93, 0.25, 0.33) * (around(n) + SUNLIGHT * max(0.0, dot(n, uSun) * 0.6 + 0.4));
          c += vec3(1.0) * pow(max(dot(n, normalize(v + vec3(0.1, 1.2, 0.1))), 0.0), 40.0) * 0.6;
          outColor = vec4(milky(c, vPlace), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  show(from, to, thick, sag) {
    this.mesh.visible = true;
    this.uniforms.uFrom.value.copy(from);
    this.uniforms.uTo.value.copy(to);
    this.uniforms.uThick.value = thick;
    this.uniforms.uSag.value = sag;
  }

  hide() { this.mesh.visible = false; }
}

const AFLOAT = 150;
const TUFTS = 420;
/** Little balls of fluff: some always drifting, more thrown up when needed. */
export class Fluff {
  constructor() {
    const random = this.random = randomizer(77);
    this.items = Array.from({ length: AFLOAT + TUFTS }, (_, i) => ({
      at: new Vector3((random() * 2 - 1) * 8, random() * 3.2 + 0.2, (random() * 2 - 1) * 8), go: new Vector3(), size: i < AFLOAT ? 0.010 + 0.022 * random() ** 3 : 0,
      life: i < AFLOAT ? 1 : 0, color: i < AFLOAT ? [1, 0.72 + 0.2 * random(), 0.8 + 0.12 * random()] : [1, 1, 1], seed: random(),
    }));
    const count = this.items.length;
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.b = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
    geometry.setAttribute('ball', this.a);
    geometry.setAttribute('look', this.b);
    geometry.instanceCount = count;
    this.mesh = new Mesh(geometry, new RawShaderMaterial({
      glslVersion: GLSL3, uniforms: common, transparent: true, depthWrite: false,
      vertexShader: `${world}
        in vec2 position;
        in vec4 ball, look;
        out vec2 vAt;
        out vec3 vPlace;
        flat out vec4 vLook;
        out float vClear;
        void main() {
          float d = distance(cameraPosition, ball.xyz);
          float size = max(ball.w, uPixel * d * 1.5) * step(0.0001, ball.w);
          vClear = min(1.0, ball.w / max(size, 1e-5)) * smoothstep(0.5, 1.4, d);
          vec3 x = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vPlace = ball.xyz + (x * position.x + y * position.y) * size;
          vAt = position;
          vLook = look;
          gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
        }`,
      fragmentShader: `${world}${lock}
        in vec2 vAt;
        in vec3 vPlace;
        flat in vec4 vLook;
        in float vClear;
        out vec4 outColor;
        void main() {
          float r = length(vAt), a = atan(vAt.y, vAt.x) + vLook.w * 40.0;
          float ray = 0.55 + 0.45 * noise(vec2(a * 6.0, vLook.w * 60.0));
          float strand = 0.55 + 0.45 * noise(vec2(a * 17.0 + r * 3.0, vLook.w * 90.0));
          float clear = smoothstep(ray, ray * 0.25, r) * strand;
          vec3 c = vLook.rgb * (vec3(0.72, 0.68, 0.72) + SUNLIGHT * 0.32 * (0.6 + 0.5 * dot(normalize(vec3(vAt, 0.6)), vec3(-0.4, 0.75, 0.3))));
          outColor = vec4(milky(c, vPlace), clear * vClear * 0.9);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.next = 0;
  }

  /** Throws up tufts of this colour. */
  burst(at, color, count, size, force) {
    const { random } = this;
    for (let i = 0; i < count; i++) {
      const item = this.items[AFLOAT + (this.next++ % TUFTS)];
      const [a, h] = [random() * 6.283, random() * 1.3 - 0.25];
      item.go.set(Math.cos(a), h, Math.sin(a)).multiplyScalar(force * (0.3 + random()));
      item.at.copy(at).addScaledVector(item.go, 0.08);
      item.size = size * (0.35 + random() ** 2);
      item.life = 1;
      item.color = color.map((v) => v * (0.9 + 0.15 * random()));
    }
  }

  update(step, time) {
    const wind = common.uBreeze.value;
    this.items.forEach((item, i) => {
      const { at, go } = item;
      const drifting = i < AFLOAT;
      if (item.life > 0) {
        const swirl = Math.sin(time * 0.6 + item.seed * 40 + at.z * 0.7);
        const aim = [wind * 0.34 + swirl * 0.07, drifting ? 0.05 * Math.sin(time * 0.5 + item.seed * 60) : -0.16, wind * 0.13 + 0.06 * Math.cos(time * 0.7 + item.seed * 30)];
        const k = 1 - Math.exp(-step * 2.4);
        go.set(go.x + (aim[0] - go.x) * k, go.y + (aim[1] - go.y) * k, go.z + (aim[2] - go.z) * k);
        at.addScaledVector(go, step);
        const floor = heightAt(at.x, at.z) + 0.16;
        if (at.y < floor) {
          at.y = floor;
          if (!drifting) item.life = Math.max(0, item.life - step * 1.2);
        }
        if (!drifting) item.life = Math.max(0, item.life - step * 0.11);
        else {
          if (at.x > 8) at.x -= 16;
          if (at.z > 8) at.z -= 16;
        }
      }
      this.a.setXYZW(i, at.x, at.y, at.z, item.size * Math.min(1, item.life * 3));
      this.b.setXYZW(i, ...item.color, item.seed);
    });
    this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
