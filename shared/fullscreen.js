import { BufferGeometry, Camera, Float32BufferAttribute, GLSL3, Mesh, RawShaderMaterial } from 'three';

const triangle = new BufferGeometry();
triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const camera = new Camera();

/** A shader that fills a render target (or the screen, with `null`). */
export class FullscreenPass {
  constructor(fragmentShader, uniforms) {
    this.mesh = new Mesh(
      triangle,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        depthTest: false,
        depthWrite: false,
        uniforms,
        vertexShader: /* glsl */ `
          in vec3 position;
          out vec2 vUv;
          void main() {
            vUv = position.xy * 0.5 + 0.5;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }`,
        fragmentShader: `precision highp float;\nin vec2 vUv;\nlayout(location = 0) out vec4 outColor;\n${fragmentShader}`,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  render(renderer, target = null) {
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, camera);
  }
}
