// Draws a frame: the strip of pattern, the surroundings for the ice to bend,
// the walls with the ice and water in front, then a little glow.

import { Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix3, Scene, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { blurGLSL, finishGLSL } from '../../shared/glsl.js';
import { noiseTexture } from './ice-glsl.js';
import { Ice } from './ice.js';
import { Wormhole } from './wormhole.js';

export class WormholeRenderer {
  constructor(renderer, path) {
    this.renderer = renderer;
    this.depths = new Color();
    renderer.sortObjects = false;
    this.wormhole = new Wormhole(renderer, path);
    this.uniforms = Object.assign(this.wormhole.uniforms, {
      uNoise: { value: noiseTexture() }, uMiddle: { value: new Vector3() }, uLamps: { value: new Matrix3() }, uPixel: { value: 0.001 },
    });
    this.ice = new Ice(this.uniforms);
    this.scene = new Scene().add(this.wormhole.mesh, this.ice.dropMesh, this.ice.cubeMesh);

    this.main = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
    this.glow = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true });
    this.brightest = new FullscreenPass(/* glsl */ `
      uniform sampler2D uFrom;
      void main() {
        vec3 c = min(texture(uFrom, vUv).rgb, vec3(8.0));
        float level = max(c.r, max(c.g, c.b));
        outColor = vec4(c * max(level - 0.85, 0.0) / max(level, 1e-3), 1.0);
      }`, { uFrom: { value: this.main.texture } });
    this.last = new FullscreenPass(/* glsl */ `
      ${blurGLSL}
      ${finishGLSL}
      uniform sampler2D uFrom, uGlowing;
      uniform float uFold, uMirrors, uTurn;
      uniform vec2 uSize;
      void main() {
        vec2 uv = vUv;
        vec2 q = (vUv - 0.5) * uSize / uSize.y;
        if (uFold > 0.5) {
          // Fold the whole picture into one slice, as if seen through the mirrors too.
          float slice = 3.14159265 / uMirrors, a = atan(q.y, q.x);
          a = abs(mod(a + slice, 2.0 * slice) - slice) + uTurn;
          uv = length(q) * vec2(cos(a), sin(a)) * uSize.y / uSize + 0.5 + 0.10 * vec2(cos(uTurn * 1.7), sin(uTurn * 1.7));
          uv = 1.0 - abs(mod(uv, 2.0) - 1.0);
        }
        // Colours part slightly towards the corners.
        vec2 part = (uv - 0.5) * dot(q, q) * 0.003;
        vec3 c = vec3(textureLod(uFrom, uv - part, 0.0).r, textureLod(uFrom, uv, 0.0).g, textureLod(uFrom, uv + part, 0.0).b);
        c += smoothLod(uGlowing, uv, 1.0).rgb * 0.14 + smoothLod(uGlowing, uv, 3.0).rgb * 0.14 + smoothLod(uGlowing, uv, 5.0).rgb * 0.12;
        c = max(mix(vec3(dot(c, vec3(0.25, 0.65, 0.10))), c, 1.16), 0.0);
        c *= 1.0 - 0.42 * smoothstep(0.35, 1.15, length(q));
        outColor = vec4(finish(c, gl_FragCoord.xy), 1.0);
      }`, { uFrom: { value: this.main.texture }, uGlowing: { value: this.glow.texture }, uFold: { value: 0 }, uTurn: { value: 0 }, uMirrors: this.uniforms.uMirrors, uSize: { value: new Vector2(1, 1) } });
  }

  resize(width, height) {
    this.main.setSize(width, height);
    this.glow.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1));
    this.last.mesh.material.uniforms.uSize.value.set(width, height);
  }

  render(camera) {
    const { renderer, uniforms } = this;
    this.wormhole.update(renderer, uniforms.uMiddle.value);
    renderer.setClearColor(this.depths.setRGB(...uniforms.uDepths.value.toArray()));
    renderer.setRenderTarget(this.main);
    renderer.render(this.scene, camera);
    this.brightest.render(renderer, this.glow);
    this.last.render(renderer);
  }
}
