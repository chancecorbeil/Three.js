// The branch and what grows on it: bark, moss, lichen, twigs, leaves and drops of water.

import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DataTexture, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Quaternion, RedFormat, RepeatWrapping, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import { randomizer } from '../../shared/random.js';
import { BRANCH, branchRadius, branchY, branchZ } from './branch-shape.js';
import { SUN } from './forest.js';
import { noiseGLSL } from './skin-glsl.js';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const FEET = [0.56, 0.93, -0.6, -0.94];
const held = (x) => Math.min(...FEET.map((foot) => Math.abs(x - foot)));
const turned = (x, angle, out = 0) => {
  const r = branchRadius(x) + out;
  return new Vector3(x, branchY(x) + Math.sin(angle) * r, branchZ(x) + Math.cos(angle) * r);
};
/** Lumps and knots, kept away from where the toes hold on. */
const lumps = (x, a) => {
  const free = smooth(0.12, 0.35, held(x));
  const ridges = Math.sin(a * 5 + x * 3.1 + 1.4 * Math.sin(x * 4.3)) * 0.35 + Math.sin(a * 9 - x * 5 + 2 * Math.sin(x * 2.1 + a)) * 0.2;
  let y = ridges * 0.008 * (0.35 + 0.65 * free);
  for (const [at, angle, size] of [[-1.95, 0.6, 0.05], [1.62, 1.2, 0.045], [0.05, -0.4, 0.028], [2.4, 0.2, 0.05], [-3.1, 1.4, 0.05]]) {
    const d = Math.hypot((x - at) / 0.13, Math.sin((a - angle) / 2) * 2.2);
    y += size * Math.exp(-d * d) * (1 - 0.55 * Math.exp(-d * d * 7));
  }
  return y;
};

const barkGLSL = /* glsl */ `
varying vec3 vBark;
uniform sampler2D uOpen;
/** x height, y moss, z lichen, w crack */
vec4 bark(vec3 p) {
  vec3 q = vec3(p.x * 2.6, p.y * 9.0, p.z * 9.0);
  float warp = wander(q * 0.8);
  float plates = abs(wander(vec3(q.x * 1.3, q.yz * 1.5) + warp * 0.8));
  float crack = smoothstep(0.1, 0.0, plates + 0.1 * wander(p * 40.0));
  float grain = wander(vec3(p.x * 14.0, p.yz * 75.0));
  float fine = wander(p * 95.0);
  float ribs = abs(wander(vec3(p.x * 5.0 + 9.0, p.yz * 34.0 + warp)));
  float height = 0.45 * warp - 0.7 * crack + 0.5 * smoothstep(0.0, 0.35, ribs) + 0.3 * grain + 0.16 * fine - 0.4;
  float moss = smoothstep(0.0, 0.45, wander(p * vec3(1.9, 6.0, 6.0) + 20.0) + 0.75 * normalize(vec3(0.0, p.y - (-0.02 + 0.055 * p.x + 0.03 * sin(1.7 * p.x + 0.5)), p.z - 0.04 * sin(1.3 * p.x + 1.0))).y - 0.42);
  float ring = wander(p * vec3(5.0, 11.0, 11.0) + 40.0);
  float lichen = smoothstep(0.24, 0.32, ring + 0.1 * fine) * (1.0 - moss);
  height = mix(height, 0.5 + 0.8 * wander(p * 60.0) + 0.5 * fine, moss * 0.8) + lichen * (0.35 + 0.3 * fine);
  return vec4(height, moss, lichen, crack);
}
`;

function barkMaterial(open) {
  const material = new MeshStandardMaterial({ color: '#fff', roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uOpen = { value: open };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBark;\nvarying vec2 vWrap;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBark = position;\nvWrap = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vWrap;\n${noiseGLSL}\n${barkGLSL}`)
      .replace('#include <color_fragment>', `
        vec4 skin = bark(vBark);
        vec3 wood = mix(vec3(0.075, 0.05, 0.034), vec3(0.26, 0.19, 0.135), smoothstep(-0.6, 0.7, skin.x));
        wood = mix(wood, vec3(0.2, 0.18, 0.15), 0.5 * smoothstep(-0.1, 0.6, wander(vBark * vec3(2.0, 7.0, 7.0))));
        wood *= (1.0 - 0.7 * skin.w) * (1.0 + 0.35 * wander(vec3(vBark.x * 22.0, vBark.yz * 130.0)) + 0.25 * wander(vBark * 180.0));
        vec3 green = mix(vec3(0.05, 0.08, 0.012), vec3(0.2, 0.28, 0.04), smoothstep(-0.2, 1.2, skin.x));
        vec3 crust = mix(vec3(0.27, 0.34, 0.27), vec3(0.42, 0.45, 0.33), smoothstep(0.0, 1.0, skin.x));
        diffuseColor.rgb = mix(mix(wood, green, skin.y), crust, skin.z * 0.85);`)
      .replace('#include <normal_fragment_maps>', `
        // Tilt the surface by how the bark's height changes around this point.
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        const float e = 0.0035;
        vec3 local = inverseTransformDirection(normal, viewMatrix);
        vec3 slope = vec3(bark(vBark + vec3(e, 0, 0)).x, bark(vBark + vec3(0, e, 0)).x, bark(vBark + vec3(0, 0, e)).x) - skin.x;
        slope -= local * dot(slope, local);
        normal = normalize((viewMatrix * vec4(local - slope * 1.9, 0.0)).xyz);`)
      .replace('#include <aomap_fragment>', `
        float open = texture2D(uOpen, vWrap).r;
        open = 0.3 + 0.7 * open;
        reflectedLight.indirectDiffuse *= open * (1.0 - 0.5 * skin.w);
        reflectedLight.indirectSpecular *= open * 0.5;`);
  };
  return material;
}

/** A leaf along +x: folded along its middle, drooping at the tip, with a wavy edge. */
function leafGeometry() {
  const LONG = 28, WIDE = 12;
  const positions = [], uvs = [], index = [];
  for (let i = 0; i <= LONG; i++) for (let j = 0; j <= WIDE; j++) {
    const t = i / LONG, s = (j / WIDE) * 2 - 1;
    const half = 0.235 * Math.sin(Math.PI * t ** 0.72) ** 0.85 * (1 - 0.35 * t) + 0.003;
    const z = s * half * (1 + 0.025 * Math.sin(t * 34));
    const y = Math.abs(z) * 0.42 - 0.34 * t * t + 0.012 * Math.sin(t * 22 + s * 2) * Math.abs(s);
    positions.push(t, y, z);
    uvs.push(t, s);
    if (i < LONG && j < WIDE) {
      const a = i * (WIDE + 1) + j;
      index.push(a, a + 1, a + WIDE + 1, a + 1, a + WIDE + 2, a + WIDE + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function leafMaterial(clock) {
  const material = new MeshPhysicalMaterial({ color: '#fff', roughness: 0.38, side: 2, specularIntensity: 0.7 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uClock = clock;
    shader.uniforms.uSunDirection = { value: SUN };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLeaf;\nvarying float vWhich;\nuniform float uClock;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLeaf = uv;
        vWhich = float(gl_InstanceID);
        transformed.y += 0.05 * uv.x * uv.x * sin(uClock * 1.1 + vWhich * 2.0);
        transformed.z += 0.04 * uv.x * uv.x * sin(uClock * 0.8 + vWhich * 3.7);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vLeaf;\nvarying float vWhich;\nuniform vec3 uSunDirection;\n${noiseGLSL}`)
      .replace('#include <color_fragment>', `
        float s = abs(vLeaf.y);
        float rib = vLeaf.x * 11.0 - s * 2.6;
        float vein = abs(fract(rib) - 0.5) * 2.0;
        float veins = smoothstep(0.86, 0.97, vein) * (1.0 - 0.6 * s);
        float middle = smoothstep(0.07, 0.02, s * (1.2 - vLeaf.x));
        float cloud = wander(vec3(vLeaf * vec2(7.0, 2.5), vWhich * 3.0));
        vec3 leaf = mix(vec3(0.022, 0.085, 0.014), vec3(0.075, 0.2, 0.022), 0.5 + 0.5 * cloud);
        leaf = mix(leaf, vec3(0.2, 0.24, 0.03), 0.35 * hash(vec3(vWhich, 2.0, 2.0)));
        leaf = mix(leaf, vec3(0.2, 0.34, 0.09), max(veins * 0.5, middle * 0.85));
        leaf = mix(leaf, vec3(0.13, 0.07, 0.02), smoothstep(0.35, 0.6, wander(vec3(vLeaf * vec2(16.0, 6.0), vWhich)) + 0.5 * smoothstep(0.85, 1.0, max(s, vLeaf.x)) - 0.25));
        diffuseColor.rgb = leaf;`)
      .replace('#include <normal_fragment_maps>', `
        float bulge = cos(rib * 6.2832);
        normal = normalize(normal + 0.16 * sin(rib * 6.2832) * normalize(dFdx(-vViewPosition)) * (1.0 - middle) + 0.03 * bulge);`)
      .replace('#include <aomap_fragment>', `
        // Sunlight coming through from behind.
        vec3 sunView = normalize((viewMatrix * vec4(uSunDirection, 0.0)).xyz);
        float behind = max(0.0, -dot(normal, sunView));
        reflectedLight.directDiffuse += (leaf * vec3(2.4, 2.2, 0.8) + vec3(0.02, 0.035, 0.0)) * behind * (1.0 - 0.45 * max(veins, middle)) * 1.4;`);
  };
  return material;
}

export function createBranch({ bark, along, around }) {
  const group = new Group();
  const random = randomizer(11);
  const clock = { value: 0 };
  const solid = (mesh) => {
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Soften the shade under the feet.
  const soft = Uint8Array.from(bark, (_, i) => {
    const [x, y] = [i % along, Math.floor(i / along)];
    let sum = 0;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) sum += bark[((y + b + around) % around) * along + Math.min(along - 1, Math.max(0, x + a))];
    return sum / 49;
  });
  const open = new DataTexture(soft, along, around, RedFormat);
  open.minFilter = open.magFilter = LinearFilter;
  open.wrapT = RepeatWrapping;
  open.unpackAlignment = 1;
  open.needsUpdate = true;
  const wood = barkMaterial(open);

  const LONG = 700, ROUND = 72;
  const positions = [], uvs = [], index = [];
  for (let i = 0; i <= LONG; i++) for (let j = 0; j <= ROUND; j++) {
    const x = BRANCH.from + ((BRANCH.to - BRANCH.from) * i) / LONG;
    const a = (j / ROUND) * Math.PI * 2;
    positions.push(...turned(x, a, lumps(x, a % (Math.PI * 2))));
    uvs.push(i / LONG, j / ROUND);
    if (i < LONG && j < ROUND) {
      const k = i * (ROUND + 1) + j;
      index.push(k, k + ROUND + 1, k + 1, k + 1, k + ROUND + 1, k + ROUND + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  solid(new Mesh(geometry, wood));

  // Twigs, with leaves along them.
  const leaves = [];
  const twigWood = new MeshStandardMaterial({ color: '#4d3b28', roughness: 0.85 });
  const twig = (points, width, count, size) => {
    const root = points[0][0];
    const curve = new CatmullRomCurve3([[root, branchY(root), branchZ(root)], ...points.slice(1)].map((p) => new Vector3(...p)));
    const tube = new TubeGeometry(curve, 60, width, 10);
    const { position } = tube.attributes;
    for (let i = 0; i < position.count; i++) {
      const t = Math.floor(i / 11) / 60;
      const center = curve.getPointAt(t);
      const p = new Vector3().fromBufferAttribute(position, i).sub(center).multiplyScalar(1 - 0.75 * t + 0.35 * Math.exp(-t * 14) + 0.1 * Math.max(0, Math.sin(t * count * Math.PI)) ** 8).add(center);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    tube.computeVertexNormals();
    solid(new Mesh(tube, twigWood));
    for (let i = 0; i < count; i++) {
      const t = 0.32 + (0.68 * (i + 0.6 * random())) / count;
      const last = i === count - 1;
      const along = curve.getTangent(Math.min(1, t));
      const side = new Vector3(0, 0, 1).cross(along).normalize().multiplyScalar(i % 2 ? 1 : -1).addScaledVector(new Vector3(0, 0, 1), 1.1 * (random() - 0.35));
      const out = along.clone().multiplyScalar(last ? 1.6 : 0.55).add(side.multiplyScalar(last ? 0.15 : 0.8)).normalize();
      leaves.push({ at: curve.getPoint(last ? 1 : t), out, size: size * (0.75 + 0.45 * random()) * (last ? 1.05 : 1) });
    }
  };
  twig([[1.72, 0.2, 0.05], [1.9, 0.46, 0.12], [2.05, 0.75, 0.05], [2.3, 1.02, -0.1]], 0.02, 6, 0.5);
  twig([[2.45, 0.14, 0.08], [2.62, 0.0, 0.32], [2.72, -0.22, 0.5], [2.75, -0.45, 0.6]], 0.017, 5, 0.46);
  twig([[-2.0, 0, 0.02], [-2.25, 0.3, -0.12], [-2.4, 0.68, -0.25], [-2.3, 1.05, -0.4]], 0.021, 6, 0.52);
  twig([[-3.0, -0.12, 0.08], [-3.2, -0.35, 0.3], [-3.1, -0.65, 0.42]], 0.016, 4, 0.44);
  twig([[-2.95, -0.05, 0], [-3.25, 0.3, 0.1], [-3.3, 0.62, 0.2]], 0.016, 5, 0.46);

  twig([[-0.18, -0.06, 0.1], [-0.3, -0.28, 0.2], [-0.24, -0.52, 0.22], [-0.05, -0.72, 0.2]], 0.014, 5, 0.34);
  twig([[-1.25, -0.12, 0.05], [-1.42, -0.36, -0.1], [-1.75, -0.55, -0.2], [-2.05, -0.62, -0.22]], 0.014, 6, 0.36);
  twig([[1.35, 0, 0.02], [1.3, -0.26, -0.1], [1.12, -0.48, -0.15]], 0.012, 4, 0.32);

  const foliage = solid(new InstancedMesh(leafGeometry(), leafMaterial(clock), leaves.length));
  leaves.forEach(({ at, out, size }, i) => {
    // Leaves turn their faces to the light.
    const face = new Vector3(0.1, 1, 0.55).addScaledVector(out, -new Vector3(0.1, 1, 0.55).dot(out)).normalize();
    const across = out.clone().cross(face);
    foliage.setMatrixAt(i, new Matrix4().makeBasis(out, face, across).scale(new Vector3(size, size, size)).setPosition(at));
  });
  foliage.frustumCulled = false;

  // Moss: tens of thousands of short curved blades in cushions along the top.
  const patches = Array.from({ length: 52 }, () => ({ x: BRANCH.from + (BRANCH.to - BRANCH.from) * random(), a: Math.PI / 2 + (random() - 0.5) * 1.7, r: 0.04 + 0.1 * random() }))
    .filter(({ x, r }) => held(x) > 0.1 + r * 0.6);
  const blade = new BufferGeometry();
  blade.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.55, 0.1, 0.32, 0.55, 0.1, 0, 1, 0.42]), 3));
  blade.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const COUNT = 60000;
  const mossMaterial = new MeshStandardMaterial({ color: '#fff', roughness: 0.8, side: 2 });
  mossMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTall = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTall;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.25 + 0.95 * vTall;');
  };
  const moss = new InstancedMesh(blade, mossMaterial, COUNT);
  const upward = new Vector3(0, 1, 0);
  const color = new Color();
  for (let i = 0; i < COUNT; i++) {
    const cushion = patches[Math.floor(random() ** 0.8 * patches.length)];
    const far = random() ** 0.62;
    const w = random() * Math.PI * 2;
    const x = cushion.x + Math.cos(w) * far * cushion.r * 1.7;
    const a = cushion.a + (Math.sin(w) * far * cushion.r) / 0.14;
    const free = smooth(0.09, 0.16, held(x));
    const at = turned(x, a, lumps(x, a) - 0.004);
    const out = new Vector3((random() - 0.5) * 1.1, Math.sin(a) + (random() - 0.5) * 0.9, Math.cos(a) + (random() - 0.5) * 0.9).normalize();
    const turn = new Quaternion().setFromUnitVectors(upward, out).multiply(new Quaternion().setFromAxisAngle(upward, random() * 7));
    const tall = (0.008 + 0.015 * random()) * (1.1 - far ** 3) * free;
    moss.setMatrixAt(i, new Matrix4().compose(at, turn, new Vector3(0.0034, tall, tall)));
    moss.setColorAt(i, color.setHSL(0.2 + 0.07 * random(), 0.62, 0.17 + 0.13 * random()));
  }
  moss.receiveShadow = true;
  moss.frustumCulled = false;
  group.add(moss);

  // Drops hanging under the branch.
  const drops = new InstancedMesh(new SphereGeometry(1, 20, 14), new MeshPhysicalMaterial({ color: '#dfeee6', roughness: 0.02, metalness: 0, transparent: true, opacity: 0.32, clearcoat: 1, specularIntensity: 1, envMapIntensity: 2.2 }), 26);
  for (let i = 0; i < drops.count; i++) {
    const x = -3.2 + 5.8 * random();
    const a = -Math.PI / 2 + (random() - 0.5) * 0.9;
    const size = held(x) < 0.12 ? 0 : 0.006 + 0.012 * random() ** 2;
    drops.setMatrixAt(i, new Matrix4().compose(turned(x, a, lumps(x, a) + size * 0.6), new Quaternion(), new Vector3(size * 0.9, size * 1.2, size * 0.9)));
  }
  drops.frustumCulled = false;
  group.add(drops);

  return { group, update: (time) => (clock.value = time) };
}
