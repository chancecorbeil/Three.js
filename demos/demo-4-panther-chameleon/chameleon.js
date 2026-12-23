// The chameleon itself. The skin is 50,000 or so scales; each has its own row in
// a few small textures that hold its place, its ink and where it is going.

import {
  BufferAttribute, BufferGeometry, DataTexture, FloatType, Group, MeshDepthMaterial, Mesh, MeshPhysicalMaterial,
  NearestFilter, RGBADepthPacking, RGBAFormat, RGBAIntegerFormat, RGFormat, Sphere, SphereGeometry, Uint8BufferAttribute, UnsignedByteType, UnsignedShortType,
  Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { EYE } from './anatomy.js';
import { writeLook } from './looks.js';
import { changeGLSL, inkGLSL, mouthGLSL, noiseGLSL, placeGLSL, poseGLSL } from './skin-glsl.js';

const SIDE = 256; // scales per row of a texture
const dataTexture = (data, width, height, format, type) => {
  const texture = new DataTexture(data, width, height, format, type);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
};
const padded = (Type, source, length) => {
  const all = new Type(length);
  all.set(source);
  return all;
};
const target = (count = 1) => new WebGLRenderTarget(SIDE, SIDE, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, count });

/** Shared by the picture and the shadow: build each corner from the three scales round it. */
const scaleVertexGLSL = /* glsl */ `
uniform highp sampler2D uPlace;
uniform highp sampler2D uFacing;
uniform highp usampler2D uTriangles;
uniform sampler2D uDetail;
uniform highp sampler2D uRest;
uniform int uFine; // split every triangle in four, so close-up outlines are bumpy rather than flat

ivec2 scaleAt(uint id) { return ivec2(int(id) % ${SIDE}, int(id) / ${SIDE}); }

const vec3 CORNERS[12] = vec3[12](
  vec3(1, 0, 0), vec3(0.5, 0.5, 0), vec3(0.5, 0, 0.5), vec3(0.5, 0.5, 0), vec3(0, 1, 0), vec3(0, 0.5, 0.5),
  vec3(0.5, 0, 0.5), vec3(0, 0.5, 0.5), vec3(0, 0, 1), vec3(0.5, 0.5, 0), vec3(0, 0.5, 0.5), vec3(0.5, 0, 0.5));

struct Corner { uvec3 id; vec3 share; vec3 place; vec3 facing; mat3 places; };
Corner corner() {
  int each = uFine == 1 ? 12 : 3;
  int triangle = gl_VertexID / each;
  int k = gl_VertexID - triangle * each;
  Corner c;
  c.id = texelFetch(uTriangles, ivec2(triangle % 512, triangle / 512), 0).xyz;
  c.share = uFine == 1 ? CORNERS[k] : vec3(k == 0, k == 1, k == 2);
  mat3 n;
  for (int i = 0; i < 3; i++) {
    c.places[i] = texelFetch(uPlace, scaleAt(c.id[i]), 0).xyz;
    n[i] = texelFetch(uFacing, scaleAt(c.id[i]), 0).xyz;
  }
  vec3 flatPlace = c.places * c.share;
  c.facing = normalize(n * c.share);
  vec3 round = vec3(0.0);
  for (int i = 0; i < 3; i++) round += c.share[i] * (flatPlace - n[i] * dot(flatPlace - c.places[i], n[i]));
  c.place = mix(flatPlace, round, 0.65);
  if (uFine == 1 && max(c.share.x, max(c.share.y, c.share.z)) < 0.9) {
    // Sink the middle of each side by its own length, so neighbouring triangles agree.
    int skip = c.share.x < 0.1 ? 0 : c.share.y < 0.1 ? 1 : 2;
    c.place -= c.facing * 0.09 * distance(c.places[(skip + 1) % 3], c.places[(skip + 2) % 3]);
  }
  return c;
}
`;

export class Chameleon extends Group {
  constructor(renderer, sculpture, motion) {
    super();
    this.renderer = renderer;
    this.sculpture = sculpture;
    this.motion = motion;
    const { scales, triangles, position, index, detail, map, low, high } = sculpture;

    const rest = new Float32Array(SIDE * SIDE * 4);
    for (let i = 0; i < scales; i++) for (let c = 0; c < 3; c++) rest[i * 4 + c] = low[c] + ((high[c] - low[c]) * position[i * 3 + c]) / 65535;
    this.rest = rest;
    const rows = Math.ceil(triangles / 512);
    const corners = new Uint16Array(512 * rows * 4);
    for (let i = 0; i < triangles; i++) corners.set(index.subarray(i * 3, i * 3 + 3), i * 4);
    const triangleTexture = dataTexture(corners, 512, rows, RGBAIntegerFormat, UnsignedShortType);
    triangleTexture.internalFormat = 'RGBA16UI';

    this.inks = [target(), target()];
    this.places = target(2);
    const vectors = () => Array.from({ length: 11 }, () => new Vector4());
    this.uniforms = {
      uRest: { value: dataTexture(rest, SIDE, SIDE, RGBAFormat, FloatType) },
      uDetail: { value: dataTexture(padded(Uint8Array, detail, SIDE * SIDE * 8), SIDE * 2, SIDE, RGBAFormat, UnsignedByteType) },
      uLeg: { value: dataTexture(padded(Uint8Array, map, SIDE * SIDE * 2), SIDE, SIDE, RGFormat, UnsignedByteType) },
      uTriangles: { value: triangleTexture },
      uPlace: { value: this.places.textures[0] },
      uFacing: { value: this.places.textures[1] },
      uInk: { value: this.inks[0].texture },
      uFine: { value: 0 },
      uNow: { value: vectors() },
      uNext: { value: vectors() },
      uFront: { value: new Vector4(0, 0, 0, -1) },
      uTime: { value: 0 },
      uStep: { value: -1 },
      uSunView: { value: new Vector3(0, 1, 0) },
      ...motion.uniforms,
    };
    this.changePass = new FullscreenPass(changeGLSL, this.uniforms);
    this.placePass = new FullscreenPass(placeGLSL, this.uniforms);

    this.#skin(triangles);
    this.#spikes();
    this.#eyes();
    this.place();
  }

  #skin(triangles) {
    // Corners are looked up by number, so the geometry holds nothing but a count.
    this.geometry = new BufferGeometry();
    const nothing = new Uint8BufferAttribute(new Uint8Array(triangles * 12), 1);
    this.geometry.setAttribute('position', nothing);
    this.geometry.setAttribute('normal', nothing); // without one, three.js would shade it flat
    this.geometry.boundingSphere = new Sphere(new Vector3(), 4);
    this.geometry.setDrawRange(0, triangles * 3);
    this.corners = triangles;

    const material = new MeshPhysicalMaterial({ color: '#fff', roughness: 0.5, specularIntensity: 0.6, envMapIntensity: 1 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          ${scaleVertexGLSL}
          flat varying uvec3 vScales;
          flat varying vec4 vFlat; // corners 2 and 3 of the triangle, laid out flat with corner 1 at 0
          flat varying vec3 vRight;
          flat varying vec3 vSizes;
          varying vec2 vSpot;
          varying vec3 vRest;`)
        .replace('#include <beginnormal_vertex>', `
          Corner c = corner();
          vec3 objectNormal = c.facing;
          vScales = c.id;
          vec3 one = c.places[1] - c.places[0], two = c.places[2] - c.places[0];
          float reach = length(one);
          vec3 right = one / reach;
          vec3 over = two - right * dot(two, right);
          vFlat = vec4(reach, 0.0, dot(two, right), length(over));
          vSpot = vFlat.xy * c.share.y + vFlat.zw * c.share.z;
          vRight = normalMatrix * right;
          vRest = vec3(0.0);
          for (int i = 0; i < 3; i++) vRest += c.share[i] * texelFetch(uRest, scaleAt(c.id[i]), 0).xyz;
          for (int i = 0; i < 3; i++) vSizes[i] = texelFetch(uDetail, scaleAt(c.id[i]) * ivec2(2, 1), 0).w * 0.03;`)
        .replace('#include <begin_vertex>', 'vec3 transformed = c.place;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform highp sampler2D uInk;
          uniform sampler2D uDetail;
          uniform highp sampler2D uRest;
          uniform vec3 uSunView;
          flat varying uvec3 vScales;
          flat varying vec4 vFlat;
          flat varying vec3 vRight;
          flat varying vec3 vSizes;
          varying vec2 vSpot;
          varying vec3 vRest;
          ${inkGLSL}
          ${noiseGLSL}
          ivec2 scaleAt(uint id) { return ivec2(int(id) % ${SIDE}, int(id) / ${SIDE}); }
          float gThin;`)
        .replace('#include <color_fragment>', `
          // Which of the three scales is this? Bigger scales claim more room.
          vec2 spots[3] = vec2[3](vec2(0.0), vFlat.xy, vFlat.zw);
          vec3 d;
          for (int i = 0; i < 3; i++) d[i] = dot(vSpot - spots[i], vSpot - spots[i]) - 0.42 * vSizes[i] * vSizes[i] * hash(vec3(float(vScales[i] % 977u), float(vScales[i] / 977u), 1.0));
          int mine = d.x < d.y ? (d.x < d.z ? 0 : 2) : (d.y < d.z ? 1 : 2);
          int a = (mine + 1) % 3, b = (mine + 2) % 3;
          float edge = min((d[a] - d[mine]) / distance(spots[a], spots[mine]), (d[b] - d[mine]) / distance(spots[b], spots[mine])) * 0.5;
          vec2 off = vSpot - spots[mine];
          float size = vSizes[mine];
          float rim = length(off) / (length(off) + edge + 1e-6);
          ivec2 scale = scaleAt(vScales[mine]);
          vec4 more = texelFetch(uDetail, scale * ivec2(2, 1) + ivec2(1, 0), 0);
          float chance = hash(vec3(scale, 3.0) + 0.5);
          // How many pixels a scale covers. Detail fades out before it gets too small to draw.
          float across = size / max(length(fwidth(vSpot)), 1e-6);
          float clear = smoothstep(1.6, 5.0, across);
          float close = smoothstep(14.0, 45.0, across);
          float seam = smoothstep(0.015, 0.14, edge / size);
          vec3 faceOn = normalize(vNormal);
          float tilt = 1.0 - clamp(dot(faceOn, normalize(vViewPosition)), 0.0, 1.0);

          vec4 ink = texelFetch(uInk, scale, 0);
          // Crystals reflect a slightly bluer colour from the side.
          ink.x -= 0.07 * tilt * tilt * (1.0 - ink.w);
          vec3 grainAt = vec3(off / size * 5.0, chance * 50.0);
          float grain = close > 0.0 ? wander(grainAt) : 0.0;
          ink.x += 0.03 * grain * close;
          vec3 color = inkColor(ink);
          color *= 1.0 + close * (0.22 * grain + 0.2 * (0.5 - rim));
          // The skin between scales is darker, and shows more as you get closer.
          vec3 between = color * 0.26 + vec3(0.004, 0.005, 0.007);
          color = mix(color * 0.86, mix(between, color, seam), clear);
          // The line between the lips.
          float smile = 1.0;
          if (vRest.x > 0.88 && vRest.y > 0.4) {
            vec2 h = vec2(dot(vRest.xy - vec2(1.0, 0.61), vec2(0.9982, 0.06)), dot(vRest.xy - vec2(1.0, 0.61), vec2(-0.06, 0.9982)));
            float t = (h.x + 0.07) / 0.5;
            float mouth = ${mouthGLSL};
            float gap = abs(h.y - mouth) + 0.02 * smoothstep(0.03, -0.01, t);
            smile = smoothstep(0.0012, 0.0055 + 0.5 * fwidth(h.y), gap);
          }
          color *= mix(0.07, 1.0, smile);
          diffuseColor.rgb = color;
          float shade = more.x;
          gThin = 1.0 - more.y;`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = mix(0.62, mix(0.8, 0.3 + 0.2 * chance + 0.12 * grain * close, seam), clear) + 0.1 * ink.z;`)
        .replace('#include <normal_fragment_maps>', `
          vec3 right = normalize(vRight - normal * dot(vRight, normal));
          vec3 ahead = cross(normal, right);
          // Each scale is a small dome with a flattened top, leaning its own way.
          vec2 slope = off / max(length(off), 1e-6) * (0.25 * rim + 1.25 * pow(rim, 4.0));
          slope += 0.26 * (vec2(hash(vec3(scale, 7.0)), hash(vec3(scale, 9.0))) - 0.5);
          if (close > 0.0) slope += 0.35 * close * vec2(wander(grainAt * 1.7 + 3.0), wander(grainAt * 1.7 + 9.0));
          normal = normalize(normal + (right * slope.x + ahead * slope.y) * clear);`)
        .replace('#include <aomap_fragment>', `
          float hollow = shade * (0.4 + 0.6 * smile) * mix(1.0, 0.55 + 0.45 * seam, clear);
          reflectedLight.indirectDiffuse *= hollow;
          reflectedLight.indirectSpecular *= hollow * hollow;
          reflectedLight.directDiffuse *= mix(1.0, 0.7 + 0.3 * seam, clear) * (0.55 + 0.45 * smoothstep(0.1, 0.6, shade));
          // Light glows through thin parts: the crest, the casque's edge, the toes.
          float through = pow(clamp(dot(-normalize(vViewPosition), uSunView) * 0.5 + 0.5, 0.0, 1.0), 2.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.85, 0.6) * gThin * through * 0.7;`);
    };
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
    depth.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${scaleVertexGLSL}`)
        .replace('#include <begin_vertex>', 'vec3 transformed = corner().place;');
    };
    this.skin = new Mesh(this.geometry, material);
    this.skin.customDepthMaterial = depth;
    this.skin.castShadow = this.skin.receiveShadow = true;
    this.skin.frustumCulled = false;
    this.add(this.skin);
  }

  /** Crest, beard and claws: small curved cones that take the colour of the scale they grow from. */
  #spikes() {
    const { spikes, spikeData, scales, detail } = this.sculpture;
    const RINGS = 6, ROUND = 9;
    const positions = [], normals = [], roots = [], kinds = [], index = [];
    const [a, m, b] = [new Vector3(), new Vector3(), new Vector3()];
    for (let s = 0; s < spikes; s++) {
      const d = spikeData.subarray(s * 11, s * 11 + 11);
      a.fromArray(d, 0);
      m.fromArray(d, 3);
      b.fromArray(d, 6);
      // The three nearest scales. Their middle colour keeps one odd scale from colouring a whole spine.
      const near = [0, 0, 0];
      const best = [Infinity, Infinity, Infinity];
      for (let i = 0; i < scales; i++) {
        const far = (this.rest[i * 4] - a.x) ** 2 + (this.rest[i * 4 + 1] - a.y) ** 2 + (this.rest[i * 4 + 2] - a.z) ** 2;
        const rank = far < best[0] ? 0 : far < best[1] ? 1 : far < best[2] ? 2 : 3;
        if (rank === 3) continue;
        best.splice(rank, 0, far);
        near.splice(rank, 0, i);
        best.length = near.length = 3;
      }
      const claw = d[10] === 2;
      const first = positions.length / 3;
      for (let r = 0; r <= RINGS; r++) {
        const t = r / RINGS;
        const at = a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(m, 2 * t * (1 - t)).addScaledVector(b, t * t);
        const along = m.clone().sub(a).multiplyScalar(1 - t).addScaledVector(b.clone().sub(m), t).normalize();
        const side = new Vector3(0, 0, 1).cross(along).normalize();
        if (side.lengthSq() < 0.5) side.set(1, 0, 0);
        const out = along.clone().cross(side);
        const width = d[9] * (1 - t) ** (claw ? 0.75 : 0.85) * (r === RINGS ? 0 : 1);
        for (let k = 0; k < ROUND; k++) {
          const w = (k / ROUND) * Math.PI * 2;
          const n = side.clone().multiplyScalar(Math.cos(w)).addScaledVector(out, Math.sin(w));
          const p = at.clone().addScaledVector(n, width * (claw ? 0.8 : 1));
          n.addScaledVector(along, 0.3).normalize();
          positions.push(p.x, p.y, p.z);
          normals.push(n.x, n.y, n.z);
          roots.push(...near);
          kinds.push(t, claw ? 1 : 0, detail[near[0] * 8 + 6] / 255);
          if (r < RINGS) {
            const i = first + r * ROUND + k, j = first + r * ROUND + ((k + 1) % ROUND);
            index.push(i, j, i + ROUND, j, j + ROUND, i + ROUND);
          }
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('root', new BufferAttribute(new Float32Array(roots), 3));
    geometry.setAttribute('kind', new BufferAttribute(new Float32Array(kinds), 3));
    geometry.setIndex(index);
    const move = (shader, ready) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec3 root;\nattribute vec3 kind;\nflat varying vec3 vRoot;\nvarying vec2 vKind;\n${poseGLSL}`)
        .replace('#include <beginnormal_vertex>', `
          vec3 objectNormal = normalize(pose(position + normal * 0.003, kind.z) - pose(position, kind.z));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = pose(position, kind.z);\nvRoot = root;\nvKind = kind.xy;');
      ready?.(shader);
    };
    const material = new MeshPhysicalMaterial({ color: '#fff', roughness: 0.42 });
    material.side = 2;
    material.onBeforeCompile = (shader) => move(shader, () => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform highp sampler2D uInk;\nflat varying vec3 vRoot;\nvarying vec2 vKind;\n${inkGLSL}`)
        .replace('#include <color_fragment>', `
          mat3x4 inks;
          for (int i = 0; i < 3; i++) {
            int id = int(vRoot[i] + 0.5);
            inks[i] = texelFetch(uInk, ivec2(id % ${SIDE}, id / ${SIDE}), 0);
          }
          vec4 ink = max(min(inks[0], inks[1]), min(max(inks[0], inks[1]), inks[2]));
          ink.z *= 0.6;
          vec3 spine = mix(inkColor(ink) * 0.75, mix(inkColor(ink), vec3(0.75, 0.72, 0.55), 0.6), smoothstep(0.1, 0.9, vKind.x));
          vec3 claw = mix(vec3(0.16, 0.11, 0.07), vec3(0.03, 0.02, 0.015), vKind.x);
          diffuseColor.rgb = mix(spine, claw, vKind.y);`);
    });
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
    depth.onBeforeCompile = (shader) => move(shader);
    const mesh = new Mesh(geometry, material);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.add(mesh);
  }

  #eyes() {
    const material = new MeshPhysicalMaterial({ color: '#fff', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBall = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vBall;\n${noiseGLSL}`)
        .replace('#include <color_fragment>', `
          vec3 ball = normalize(vBall);
          float out1 = length(ball.xy) * ${(EYE.ball / 0.021).toFixed(3)}; // 1 at the edge of the eyelid
          float streak = wander(vec3(normalize(ball.xy + 1e-5) * 6.0, out1 * 1.5));
          vec3 iris = mix(vec3(0.95, 0.55, 0.12), vec3(0.32, 0.1, 0.02), smoothstep(0.55, 1.0, out1)) * (1.0 + 0.5 * streak);
          diffuseColor.rgb = mix(vec3(0.004), iris, smoothstep(0.5, 0.56, out1 + 0.02 * streak)) * smoothstep(1.35, 0.9, out1);`);
    };
    const geometry = new SphereGeometry(EYE.ball, 40, 24);
    geometry.rotateX(Math.PI / 2);
    this.balls = this.motion.eyes.map(() => {
      const ball = new Mesh(geometry, material);
      ball.matrixAutoUpdate = false;
      ball.receiveShadow = true;
      this.add(ball);
      return ball;
    });
  }

  /** Close up, draw outlines with four times the triangles. */
  set fine(on) {
    if (this.uniforms.uFine.value === Number(on)) return;
    this.uniforms.uFine.value = Number(on);
    this.geometry.setDrawRange(0, this.corners * (on ? 12 : 3));
  }

  /** Puts a look on at once. */
  wear(look) {
    writeLook(this.uniforms.uNow.value, look);
    writeLook(this.uniforms.uNext.value, look);
    this.uniforms.uFront.value.w = -1;
    this.change(-1);
  }

  /** Starts changing into a look, from a point on the resting sculpture outwards. */
  become(look, from) {
    const { uNow, uNext, uFront } = this.uniforms;
    if (uFront.value.w > 0) uNow.value.forEach((v, i) => v.copy(uNext.value[i]));
    writeLook(uNext.value, look);
    uFront.value.set(...from, 0);
  }

  get spread() {
    return this.uniforms.uFront.value.w;
  }

  set spread(distance) {
    this.uniforms.uFront.value.w = distance;
  }

  change(step) {
    this.uniforms.uStep.value = step;
    if (step > 0) this.uniforms.uTime.value += step;
    this.uniforms.uInk.value = this.inks[0].texture;
    this.changePass.render(this.renderer, this.inks[1]);
    this.renderer.setRenderTarget(null);
    this.inks.reverse();
    this.uniforms.uInk.value = this.inks[0].texture;
  }

  place() {
    this.placePass.render(this.renderer, this.places);
    this.renderer.setRenderTarget(null);
    this.motion.eyes.forEach((eye, i) => this.balls[i].matrix.copy(eye.ball));
  }
}
