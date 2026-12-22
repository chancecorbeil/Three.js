// Each frame:
//   surface   nearest jelly surface: normal and distance
//   depth     light soaked up along each eye ray: back faces add their
//             distance, front faces subtract it, so what is left is the
//             length of jelly crossed, in any draw order
//   shadow    the same trick seen from the light, for the coloured shadow
//   backdrop  floor, shadow, and the far walls of the glass
//   jelly     the inside of the glass, with how far behind the glass it sits
//   glass     front walls, blurring the inside by that distance

import {
  AddEquation, CustomBlending, DoubleSide, FloatType, GLSL3, HalfFloatType, LinearFilter,
  LinearMipmapLinearFilter, Matrix3, Matrix4, Mesh, NearestFilter, NoBlending, OneFactor,
  OrthographicCamera, RawShaderMaterial, Scene, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../../shared/fullscreen.js';
import { KEY_DIRECTION, blurGLSL, finishGLSL, studioGLSL } from '../../shared/glsl.js';
import { SHAPE_NAMES, containerGLSL } from './container.js';

const SHADOW_SIZE = 512;
const SHADOW_REACH = 2.1;
const KEY_DIR = new Vector3(...KEY_DIRECTION).normalize();

const jellyVertex = /* glsl */ `
  uniform mat4 uViewProjection;
  in vec3 position;
  in vec3 normal;
  in vec3 absorption;
  out vec3 vPosition;
  out vec3 vNormal;
  out vec3 vAbsorption;
  void main() {
    vPosition = position;
    vNormal = normal;
    vAbsorption = absorption;
    gl_Position = uViewProjection * vec4(position, 1.0);
  }`;

const sceneGLSL = /* glsl */ `
  uniform vec3 uEye;
  uniform mat4 uInverseViewProjection;
  uniform mat3 uTurn;
  uniform vec2 uResolution;
  uniform float uPixel; // size of a pixel at distance 1
  ${studioGLSL}
  ${containerGLSL}

  const float FLOOR_Y = -2.15;

  vec3 eyeRay(vec2 uv) {
    vec4 far = uInverseViewProjection * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    return normalize(far.xyz / far.w - uEye);
  }

  // Distance along the ray to the wall pushed out by \`offset\`, or to the
  // point that comes closest. \`gap\` is how far the ray misses by.
  float trace(vec3 ro, vec3 rd, float offset, out float gap) {
    float b = dot(ro, rd);
    float disc = b * b - dot(ro, ro) + BOUND * BOUND;
    gap = 1.0;
    if (disc < 0.0) return -b;
    float t = max(-b - sqrt(disc), 0.0), end = -b + sqrt(disc);
    float nearest = t;
    for (int i = 0; i < 72; i++) {
      float d = innerWall(ro + rd * t) - offset;
      if (d < gap) { gap = d; nearest = t; }
      if (d < 0.0004) { gap = 0.0; return t + d; }
      t += max(d, 0.01); // so rays that skim one side of the donut still reach the other
      if (t > end) break;
    }
    return nearest;
  }

  float fresnel(float cosine) {
    return 0.04 + 0.96 * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
  }
`;

const backdropFragment = /* glsl */ `
  ${sceneGLSL}
  ${blurGLSL}
  uniform sampler2D uShadow;
  uniform mat4 uLight;

  float glassShadow(vec3 p) {
    // March toward the light, remembering the narrowest miss.
    vec3 ro = p * uTurn, rd = KEY_DIR * uTurn;
    float b = dot(ro, rd);
    float t = max(-b - 2.0, 0.0), open = 1.0;
    for (int i = 0; i < 40; i++) {
      float d = innerWall(ro + rd * t) - WALL;
      open = min(open, 0.5 + 3.2 * d / max(t, 0.5));
      t += 0.1;
    }
    return smoothstep(0.0, 1.0, clamp(open, 0.0, 1.0));
  }

  vec3 backdrop(vec3 ro, vec3 rd) {
    vec3 far = FLOOR_COLOR * 0.97;
    if (rd.y > -0.02) return far;
    vec3 p = ro + rd * (FLOOR_Y - ro.y) / rd.y;
    float away = length(p.xz);
    vec3 light = vec3(1.0);
    vec3 s = (uLight * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(s.xy, vec2(0.0))) && all(lessThan(s.xy, vec2(1.0)))) {
      vec4 soaked = max(blurred(uShadow, s.xy, 20.0), 0.0);
      float glass = 1.0 - glassShadow(p);
      // Milky jelly sends some light back, and what passes takes its colour.
      vec3 through = exp(-soaked.rgb * 0.5) * exp(-soaked.a * 0.12);
      light = through;
      light *= 1.0 - 0.24 * glass;
      light += 0.22 * through * smoothstep(0.2, 1.4, soaked.a);
    }
    float under = 1.0 - 0.20 * exp(-dot(p.xz, p.xz) * 0.35);
    vec3 lit = FLOOR_COLOR * (0.36 * under + 0.74 * light);
    return mix(lit, far, smoothstep(3.5, 13.0, away));
  }

  void main() {
    vec3 rd = eyeRay(vUv);
    vec3 color = backdrop(uEye, rd);

    // The far walls, seen from inside: tinted where the path through is long.
    vec3 ro = uEye * uTurn, dir = rd * uTurn;
    float gap, gapOut;
    float reach = 2.0 * length(uEye);
    float a = reach - trace(ro + dir * reach, -dir, 0.0, gap);
    float b = reach - trace(ro + dir * reach, -dir, WALL, gapOut);
    if (gap == 0.0) {
      vec3 p = ro + dir * a;
      vec3 n = uTurn * -wallNormal(p);
      float length_ = b - a;
      float edge = smoothstep(WALL * 1.6, WALL * 6.0, length_);
      color *= mix(vec3(1.0), vec3(0.80, 0.84, 0.84), edge);
      float f = fresnel(dot(n, -rd));
      color = mix(color, studio(reflect(rd, n)), f * 0.8);
    }
    outColor = vec4(color, 1.0);
  }`;

const jellyFragment = /* glsl */ `
  ${sceneGLSL}
  ${blurGLSL}
  uniform sampler2D uSurface;
  uniform sampler2D uDepth;
  uniform sampler2D uBackdrop;
  uniform float uMilk;

  void main() {
    vec3 rd = eyeRay(vUv);
    vec3 ro = uEye * uTurn, dir = rd * uTurn;
    float gap;
    float entry = trace(ro, dir, 0.0, gap);
    if (gap > 0.0) {
      // Outside the inner space, but near it: blurs reach out here.
      outColor = vec4(texture(uBackdrop, vUv).rgb, 0.6);
      return;
    }

    vec4 surface = texture(uSurface, vUv);
    vec4 soaked = max(texture(uDepth, vUv), 0.0);
    float thick = soaked.a;
    float cover = surface.w > 0.0 ? smoothstep(0.0, 0.06, thick) : 0.0;
    vec3 n = cover > 0.0 ? normalize(surface.xyz) : -rd;

    // What is behind, bent by the skin's slope and blurred by the jelly.
    vec3 right = normalize(cross(rd, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, rd);
    vec2 bend = -vec2(dot(n, right), dot(n, up)) * min(thick, 0.8) * 0.09;
    vec3 behind = blurred(uBackdrop, vUv + bend * vec2(uResolution.y / uResolution.x, 1.0), thick * 14.0).rgb;
    vec3 color = behind * exp(-soaked.rgb);

    // Milk: light that scatters inside and comes back in the jelly's colour.
    vec3 perUnit = soaked.rgb / max(thick, 1e-3);
    vec3 own = exp(-perUnit * 0.8);
    float wrap = 0.5 + 0.5 * dot(n, KEY_DIR);
    vec3 glow = own * (0.34 + 0.95 * wrap * wrap);
    // Light arriving from behind lights up the thin edges.
    glow += own * own * 0.35 * pow(1.0 - max(dot(n, -rd), 0.0), 2.0);
    color = mix(color, glow, (1.0 - exp(-uMilk * thick)) * cover);

    color += (studio(reflect(rd, n)) - color) * fresnel(dot(n, -rd)) * 0.75 * cover;

    float reach = 2.0 * length(uEye);
    float far = reach - trace(ro + dir * reach, -dir, 0.0, gap);
    float behindGlass = cover > 0.0 ? max(surface.w - entry, 0.0) : min(far - entry, 0.9);
    outColor = vec4(color, behindGlass);
  }`;

const glassFragment = /* glsl */ `
  ${sceneGLSL}
  ${blurGLSL}
  ${finishGLSL}
  uniform sampler2D uJelly;
  uniform sampler2D uBackdrop;
  uniform float uFrost;

  void main() {
    vec3 rd = eyeRay(vUv);
    vec3 color = texture(uBackdrop, vUv).rgb;
    vec3 ro = uEye * uTurn, dir = rd * uTurn;
    float gap;
    float outer = trace(ro, dir, WALL, gap);
    // Rays that miss by less than a pixel blend, which smooths the outline.
    float cover = 1.0 - clamp(gap / (uPixel * outer), 0.0, 1.0);

    if (cover > 0.0) {
      vec3 p = ro + dir * outer;
      vec3 nLocal = wallNormal(p);
      vec3 n = uTurn * nLocal;
      float gapIn, gapOut;
      float inner = trace(ro, dir, 0.0, gapIn);
      float reach = 2.0 * length(uEye);
      float exit_ = reach - trace(ro + dir * reach, -dir, WALL, gapOut);
      float path = gapIn == 0.0 ? inner - outer : exit_ - outer;
      float rim = smoothstep(WALL * 1.5, WALL * 2.9, path);
      rim = max(rim, clamp(gapIn / (uPixel * inner), 0.0, 1.0));

      // The inside, sharp at the glass and softer further back.
      float pixelsPerUnit = 1.0 / (uPixel * outer);
      float distance_ = blurred(uJelly, vUv, 0.035 * pixelsPerUnit).a;
      float radius = uFrost * distance_ * pixelsPerUnit;
      vec3 inside = blurred(uJelly, vUv, radius).rgb;
      // Haze in the glass itself.
      inside = mix(inside, vec3(0.93, 0.915, 0.90), min(uFrost, 0.3) * (0.12 + 0.40 * min(distance_, 1.0)));

      // The rim is a long path through solid glass, so it bends like a lens
      // and picks up a wide glow from the jelly beside it.
      vec3 bent = refract(rd, n, 1.0 / 1.47);
      vec3 glow = blurred(uJelly, vUv - vec2(dot(n, normalize(cross(rd, vec3(0.0, 1.0, 0.0)))), n.y) * 0.05, 0.13 * pixelsPerUnit).rgb;
      vec3 edge = mix(studio(bent), glow, 0.72) * vec3(1.0, 1.02, 1.015);
      edge *= 1.0 - 0.30 * pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
      vec3 glass = mix(inside, edge, rim * 0.85);

      float f = fresnel(dot(n, -rd));
      glass = mix(glass, studio(reflect(rd, n)), f);
      if (gapIn == 0.0) {
        vec3 back = uTurn * wallNormal(ro + dir * inner);
        glass += studio(reflect(rd, back)) * fresnel(dot(back, -rd)) * 0.45 * (1.0 - f) * (1.0 - rim);
      }
      color = mix(color, glass, cover);
    }

    vec2 q = vUv - 0.5;
    color *= 1.0 - 0.28 * dot(q, q);
    outColor = vec4(finish(color, gl_FragCoord.xy), 1.0);
  }`;

export class JellyRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    renderer.autoClear = false;

    const blurable = {
      type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter, depthBuffer: false,
    };
    this.surface = new WebGLRenderTarget(1, 1, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter });
    this.depth = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    this.backdrop = new WebGLRenderTarget(1, 1, blurable);
    this.jelly = new WebGLRenderTarget(1, 1, blurable);
    this.shadow = new WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, blurable);

    this.light = new OrthographicCamera(-SHADOW_REACH, SHADOW_REACH, SHADOW_REACH, -SHADOW_REACH, 1, 9);
    this.light.position.copy(KEY_DIR).multiplyScalar(5);
    this.light.lookAt(0, 0, 0);
    this.light.updateMatrixWorld();
    this.lightMatrix = new Matrix4().multiplyMatrices(this.light.projectionMatrix, this.light.matrixWorldInverse);

    const view = {
      uEye: { value: new Vector3() },
      uInverseViewProjection: { value: new Matrix4() },
      uTurn: { value: new Matrix3() },
      uResolution: { value: new Vector2() },
      uPixel: { value: 0 },
      uFrom: { value: 0 },
      uTo: { value: 0 },
      uBlend: { value: 1 },
    };
    this.view = view;
    this.viewProjection = { value: new Matrix4() };
    this.look = { uFrost: { value: 0.12 }, uMilk: { value: 1 } };

    const surfaceMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      blending: NoBlending,
      uniforms: { uViewProjection: this.viewProjection, uEye: view.uEye },
      vertexShader: jellyVertex,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uEye;
        in vec3 vPosition;
        in vec3 vNormal;
        out vec4 outColor;
        void main() { outColor = vec4(normalize(vNormal), distance(vPosition, uEye)); }`,
    });

    const thickness = (viewProjection, distance, uniforms) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        uniforms: { uViewProjection: viewProjection, ...uniforms },
        vertexShader: jellyVertex,
        fragmentShader: /* glsl */ `
          precision highp float;
          uniform vec3 uEye;
          in vec3 vPosition;
          in vec3 vAbsorption;
          out vec4 outColor;
          void main() {
            // Measured from the centre, to keep the numbers small.
            float d = ${distance};
            outColor = vec4(vAbsorption, 1.0) * (gl_FrontFacing ? -d : d);
          }`,
      });
    const depthMaterial = thickness(this.viewProjection, 'distance(vPosition, uEye) - length(uEye)', { uEye: view.uEye });
    const shadowMaterial = thickness({ value: this.lightMatrix }, '-dot(vPosition, normalize(uEye))', {
      uEye: { value: this.light.position },
    });

    [this.surfaceScene, this.depthScene, this.shadowScene] = [surfaceMaterial, depthMaterial, shadowMaterial].map((material) => {
      const mesh = new Mesh(undefined, material);
      mesh.frustumCulled = false;
      return new Scene().add(mesh);
    });

    this.backdropPass = new FullscreenPass(backdropFragment, {
      ...view,
      uShadow: { value: this.shadow.texture },
      uLight: { value: this.lightMatrix },
    });
    this.jellyPass = new FullscreenPass(jellyFragment, {
      ...view,
      uSurface: { value: this.surface.texture },
      uDepth: { value: this.depth.texture },
      uBackdrop: { value: this.backdrop.texture },
      uMilk: this.look.uMilk,
    });
    this.glassPass = new FullscreenPass(glassFragment, {
      ...view,
      uJelly: { value: this.jelly.texture },
      uBackdrop: { value: this.backdrop.texture },
      uFrost: this.look.uFrost,
    });
  }

  setSize(width, height) {
    for (const target of [this.surface, this.depth, this.backdrop, this.jelly]) target.setSize(width, height);
    this.view.uResolution.value.set(width, height);
  }

  setGeometry(geometry) {
    for (const scene of [this.surfaceScene, this.depthScene, this.shadowScene]) scene.children[0].geometry = geometry;
  }

  /** @param rotation the glass's local-to-world rotation, row by row */
  render(camera, container, rotation) {
    const { renderer, view } = this;
    camera.updateMatrixWorld();
    this.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    view.uInverseViewProjection.value.copy(this.viewProjection.value).invert();
    view.uEye.value.copy(camera.position);
    view.uTurn.value.set(...rotation);
    view.uFrom.value = SHAPE_NAMES.indexOf(container.from);
    view.uTo.value = SHAPE_NAMES.indexOf(container.to);
    view.uBlend.value = container.blend;
    view.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / view.uResolution.value.y;

    renderer.setClearColor(0x000000, 0);
    for (const [target, scene, eye] of [
      [this.surface, this.surfaceScene, camera],
      [this.depth, this.depthScene, camera],
      [this.shadow, this.shadowScene, this.light],
    ]) {
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, eye);
    }
    this.backdropPass.render(renderer, this.backdrop);
    this.jellyPass.render(renderer, this.jelly);
    this.glassPass.render(renderer, null);
  }
}
