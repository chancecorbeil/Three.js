// Draws the weave: first a height map from above, then the shade it casts,
// then the picture.

import {
  BufferGeometry, Camera, Float32BufferAttribute, GLSL3, HalfFloatType, InstancedBufferGeometry, LinearFilter, Matrix4,
  Mesh, RawShaderMaterial, Scene, Vector2, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import {
  FLOOR, HEAD, floorShader, floorVertexShader, heightShader, shadeShader, snakeShader, vertexShader,
} from './shaders.js';
import { RINGS } from './weave.js';

const DETAIL = 96; // height map pixels per unit
const REACH = 2.15; // how far round the body the mesh goes from the top, in radians; the belly is never seen

export class SnakeRenderer {
  constructor(renderer, skins) {
    this.renderer = renderer;
    renderer.sortObjects = false; // drawn in the order they were added
    const target = (depthBuffer) =>
      new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer });
    this.height = target(true);
    this.shade = target(false);
    const half = { value: new Vector2(1, 1) };
    this.uniforms = {
      viewProjection: { value: new Matrix4() },
      uPaths: { value: null },
      uTable: { value: null },
      uHeads: { value: null },
      uRings: { value: RINGS },
      uSkins: { value: skins.texture },
      uShade: { value: this.shade.texture },
      uHalf: half,
      uEye: { value: null },
      uScales: { value: 14 },
      uSnakes: { value: 1 },
      uTime: { value: 0 },
    };
    this.fromAbove = new Matrix4();
    this.shadePass = new FullscreenPass(shadeShader, { uHeight: { value: this.height.texture }, uHalf: half });

    const material = (vertex, fragment, defines = {}, uniforms = this.uniforms) =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: vertex, fragmentShader: fragment, uniforms, defines });
    const above = { ...this.uniforms, viewProjection: { value: this.fromAbove } };
    this.strands = strandGeometry(RINGS * 2, 28);
    this.strandsFromAbove = strandGeometry(RINGS, 18);
    this.heads = headGeometry();
    const head = { IS_HEAD: '' };
    const scene = (...meshes) => {
      const group = new Scene();
      group.matrixWorldAutoUpdate = false;
      for (const [geometry, surface] of meshes) {
        const mesh = new Mesh(geometry, surface);
        mesh.frustumCulled = false;
        surface.side = 2;
        group.add(mesh);
      }
      return group;
    };
    const floor = new BufferGeometry();
    floor.setAttribute('position', new Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2));
    this.heightScene = scene(
      [this.strandsFromAbove, material(vertexShader, heightShader, {}, above)],
      [this.heads, material(vertexShader, heightShader, head, above)],
    );
    this.scene = scene(
      [this.heads, material(vertexShader, snakeShader, head)],
      [this.strands, material(vertexShader, snakeShader)],
      [floor, material(floorVertexShader, floorShader)],
    );

    this.blank = new Camera();
  }

  /** Sizes the height map to an area this far from the middle. */
  cover(halfWidth, halfHeight) {
    this.uniforms.uHalf.value.set(halfWidth, halfHeight);
    this.height.setSize(Math.round(halfWidth * 2 * DETAIL), Math.round(halfHeight * 2 * DETAIL));
    this.shade.setSize(this.height.width, this.height.height);
    this.fromAbove.makeOrthographic(-halfWidth, halfWidth, halfHeight, -halfHeight, -2, 2);
  }

  render(camera, weave) {
    const { renderer, uniforms } = this;
    camera.updateMatrixWorld();
    uniforms.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    uniforms.uEye.value = camera.position;
    uniforms.uPaths.value = weave.paths;
    uniforms.uTable.value = weave.table;
    uniforms.uHeads.value = weave.heads;
    uniforms.uSnakes.value = weave.quantity;
    uniforms.uTime.value = weave.time;
    this.strands.instanceCount = this.strandsFromAbove.instanceCount = weave.strands.length;
    this.heads.instanceCount = weave.quantity;

    renderer.setClearColor(0, 1);
    renderer.autoClear = true;
    renderer.setRenderTarget(this.height);
    renderer.clear();
    // The clear value stands in for the floor.
    const gl = renderer.getContext();
    gl.clearBufferfv(gl.COLOR, 0, [FLOOR, 0, 0, 1]);
    renderer.autoClear = false;
    renderer.render(this.heightScene, this.blank);
    this.shadePass.render(renderer, this.shade);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.scene, this.blank);
  }
}

function grid(columns, rows, vertex, start = 0) {
  const points = [];
  const index = [];
  for (let i = 0; i <= columns; i++) {
    for (let j = 0; j <= rows; j++) {
      points.push(vertex(i / columns, j / rows));
      if (i === columns || j === rows) continue;
      const a = start + i * (rows + 1) + j;
      index.push(a, a + 1, a + rows + 1, a + 1, a + rows + 2, a + rows + 1);
    }
  }
  return { points, index };
}

function strandGeometry(along, around) {
  const { points, index } = grid(along, around, (x, y) => [x, (y * 2 - 1) * REACH]);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 2));
  geometry.setIndex(index);
  return geometry;
}

/** A head and neck, two eyes and a forked tongue. */
function headGeometry() {
  const position = [];
  const bump = [];
  const index = [];
  const add = (columns, rows, vertex) => {
    const part = grid(columns, rows, vertex, position.length / 4);
    for (const [place, normal = [0, 0, 1]] of part.points) {
      position.push(...place);
      bump.push(...normal);
    }
    for (const i of part.index) index.push(i);
  };
  // Finer towards the nose.
  add(52, 30, (x, y) => [[(HEAD + 0.02) * x ** 1.6, (y * 2 - 1) * REACH, 0, 0]]);
  for (const side of [-1, 1]) {
    add(14, 10, (x, y) => {
      const a = x * Math.PI * 2;
      const b = y * Math.PI;
      return [[0.62, side, 0, 1], [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)]];
    });
    add(14, 1, (x, y) => {
      const fork = Math.max(0, x - 0.55) / 0.45;
      const middle = side * 0.13 * fork ** 1.4;
      return [[-0.75 * x, middle + (y - 0.5) * 0.045 * (1 - 0.7 * fork), 0, 2]];
    });
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 4));
  geometry.setAttribute('bump', new Float32BufferAttribute(bump, 3));
  geometry.setIndex(index);
  return geometry;
}
