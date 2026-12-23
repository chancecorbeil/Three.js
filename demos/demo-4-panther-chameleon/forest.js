// The rainforest behind the chameleon, painted once into a cube: out-of-focus
// leaves, gaps in the canopy and discs of sunlight. It also lights the scene.

import {
  AdditiveBlending, BackSide, BoxGeometry, CubeCamera, Float32BufferAttribute, HalfFloatType, InstancedBufferGeometry, LinearFilter,
  LinearMipmapLinearFilter, Mesh, NormalBlending, PMREMGenerator, Scene, ShaderMaterial, Vector3, WebGLCubeRenderTarget,
} from 'three';
import { noiseGLSL } from './skin-glsl.js';

export const SUN = new Vector3(0.42, 0.78, 0.5).normalize();
const LEAVES = 620;
const DISCS = 700;

const wallVertex = 'varying vec3 vDirection;\nvoid main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

const depthsFragment = /* glsl */ `
varying vec3 vDirection;
uniform float uBright;
${noiseGLSL}
void main() {
  vec3 dir = normalize(vDirection);
  float up = dir.y;
  float mist = wander(dir * 2.2 + 4.0);
  vec3 color = mix(vec3(0.008, 0.018, 0.009), vec3(0.035, 0.085, 0.03), smoothstep(-0.7, 0.35, up + 0.3 * mist));
  color = mix(color, vec3(0.15, 0.26, 0.09), smoothstep(-0.15, 0.95, up + 0.35 * mist));
  // A brighter clearing far behind.
  color += vec3(0.11, 0.17, 0.07) * pow(max(dot(dir, normalize(vec3(-0.35, 0.16, -1.0))), 0.0), 9.0) * (1.0 + 0.6 * mist);

  // Trunks.
  float a = atan(dir.x, -dir.z);
  for (int i = 0; i < 12; i++) {
    float f = float(i);
    float at = hash(vec3(f, 3.0, 4.0)) * 6.2832 - 3.1416 + 0.06 * sin(up * 3.0 + f);
    float width = 0.03 + 0.08 * hash(vec3(f, 8.0, 4.0));
    float d = abs(mod(a - at + 3.1416, 6.2832) - 3.1416);
    color = mix(color, vec3(0.018, 0.024, 0.014), 0.6 * smoothstep(width + 0.05, width - 0.03, d) * smoothstep(0.95, 0.5, abs(up)));
  }
  gl_FragColor = vec4(color * uBright * (1.0 + 0.06 * (hash(gl_FragCoord.xyz) - 0.5)), 1.0); // a little grain hides banding
}
`;

/** A flat card for each leaf or disc, facing the middle of the cube. */
const cardVertex = (size) => /* glsl */ `
varying vec2 vCard;
varying vec3 vDirection;
flat varying float vNumber;
${noiseGLSL}
vec3 scatter(float i, float seed) {
  float y = hash(vec3(i, seed, 1.0)) * 2.0 - 1.0, a = hash(vec3(i, seed, 2.0)) * 6.2832;
  return vec3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y));
}
void main() {
  float f = vNumber = float(gl_InstanceID);
  vec3 center;
  float size, turned;
  ${size}
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.001), center));
  vec3 up = cross(center, right);
  vCard = position.xy;
  vec2 p = mat2(cos(turned), -sin(turned), sin(turned), cos(turned)) * position.xy * size;
  vDirection = center + right * p.x + up * p.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vDirection, 1.0);
}
`;
const cardHead = `varying vec2 vCard;\nvarying vec3 vDirection;\nflat varying float vNumber;\nuniform float uBright;\n${noiseGLSL}`;

// Far to near: nearer leaves are bigger and more blurred.
const leafSize = `
  center = scatter(f, 21.0);
  float near = f / ${LEAVES}.0;
  size = mix(0.05, 0.17, near * near) * (0.6 + 0.8 * hash(vec3(f, 5.0, 5.0)));
  turned = hash(vec3(f, 6.0, 6.0)) * 6.2832;`;
const leafFragment = /* glsl */ `
${cardHead}
void main() {
  float f = vNumber;
  float blur = mix(0.2, 0.36, f / ${LEAVES}.0);
  vec2 p = vCard;
  p.y += 0.25 * p.x * p.x;
  float leaf = abs(p.y) - 0.36 * (1.0 - p.x * p.x);
  float cover = smoothstep(blur, -blur, leaf) * smoothstep(1.0 + blur, 1.0 - blur, abs(p.x));
  float lit = hash(vec3(f, 7.0, 7.0));
  vec3 green = mix(vec3(0.012, 0.035, 0.012), vec3(0.15, 0.31, 0.05), lit * lit * (0.55 + 0.45 * smoothstep(-0.6, 0.7, normalize(vDirection).y)));
  green = mix(green, vec3(0.03, 0.09, 0.07), step(0.8, hash(vec3(f, 8.0, 8.0))));
  green *= 1.0 + 0.35 * p.x + 0.4 * smoothstep(0.12, 0.0, abs(p.y));
  gl_FragColor = vec4(green * uBright, cover * 0.8);
}
`;

// Sunlight through gaps, spread into discs by the lens.
const discSize = `
  center = normalize(scatter(f, 40.0) + vec3(0.0, 0.25, 0.0));
  size = mix(0.008, 0.034, hash(vec3(f, 41.0, 1.0)));
  turned = 0.0;`;
const discFragment = /* glsl */ `
${cardHead}
void main() {
  float f = vNumber;
  float d = length(vCard);
  float disc = smoothstep(1.12, 0.88, d) * (0.65 + 0.35 * smoothstep(0.5, 1.0, d));
  float bright = pow(hash(vec3(f, 43.0, 1.0)), 3.0);
  vec3 color = mix(vec3(0.16, 0.26, 0.07), vec3(0.5, 0.42, 0.2), hash(vec3(f, 44.0, 1.0))) * smoothstep(-0.75, 0.3, normalize(vDirection).y);
  gl_FragColor = vec4(color * disc * bright * uBright, 1.0);
}
`;

// Open sky and the sun's glow, seen only in reflections and soft light.
const skyFragment = /* glsl */ `
varying vec3 vDirection;
${noiseGLSL}
void main() {
  vec3 dir = normalize(vDirection);
  vec3 color = vec3(1.35, 1.5, 1.5) * smoothstep(0.35, 0.95, dir.y + 0.2 * wander(dir * 2.2 + 4.0));
  color += vec3(9.0, 8.0, 6.0) * smoothstep(0.93, 0.985, dot(dir, vec3(${SUN.toArray().map((v) => v.toFixed(4)).join(', ')})));
  color += vec3(0.9, 1.0, 1.05) * smoothstep(0.8, 0.95, dot(dir, normalize(vec3(-0.7, 0.35, 0.62))));
  gl_FragColor = vec4(color, 1.0);
}
`;

const cards = (count, reach) => {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0].map((v) => v * reach), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;
  return geometry;
};

export function growForest(renderer) {
  const uBright = { value: 1 };
  const layer = (order, geometry, vertexShader, fragmentShader, blending) => {
    const mesh = new Mesh(geometry, new ShaderMaterial({
      vertexShader, fragmentShader, blending, uniforms: { uBright }, transparent: true, depthTest: false, depthWrite: false,
      side: geometry.isInstancedBufferGeometry ? 2 : BackSide,
    }));
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return mesh;
  };
  const wall = new BoxGeometry(2, 2, 2);
  const sky = layer(3, wall, wallVertex, skyFragment, AdditiveBlending);
  const layers = [
    layer(0, wall, wallVertex, depthsFragment, NormalBlending),
    layer(1, cards(LEAVES, 1.45), cardVertex(leafSize), leafFragment, NormalBlending),
    layer(2, cards(DISCS, 1.15), cardVertex(discSize), discFragment, AdditiveBlending),
    sky,
  ];
  const forest = new Scene().add(...layers);
  const paint = (size, options) => {
    const cube = new WebGLCubeRenderTarget(size, { type: HalfFloatType, magFilter: LinearFilter, ...options });
    new CubeCamera(0.1, 10, cube).update(renderer, forest);
    return cube;
  };

  uBright.value = 1.2;
  const lit = paint(128, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  sky.visible = false;
  uBright.value = 0.68;
  const background = paint(1024, { generateMipmaps: false, minFilter: LinearFilter }).texture;

  const generator = new PMREMGenerator(renderer);
  const environment = generator.fromCubemap(lit.texture).texture;
  generator.dispose();
  lit.dispose();
  for (const { geometry, material } of layers) {
    geometry.dispose();
    material.dispose();
  }
  return { background, environment };
}
