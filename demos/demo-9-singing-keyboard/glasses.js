// Round wire glasses. Each lens is an oscilloscope: the ring inside is the
// sound itself, drawn in a circle, and it doubles as an eye.

import { CatmullRomCurve3, Color, DataTexture, FloatType, Group, LinearFilter, Mesh, MeshStandardMaterial, RedFormat, ShaderMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';

const RADIUS = 2.05;

export class Glasses {
  constructor() {
    this.group = new Group();
    const gold = new MeshStandardMaterial({ color: '#e9b65a', roughness: 0.2, metalness: 1 });
    this.wave = new DataTexture(new Float32Array(512), 512, 1, RedFormat, FloatType);
    this.wave.minFilter = this.wave.magFilter = LinearFilter;
    this.uniforms = {
      wave: { value: this.wave }, look: { value: new Vector2() }, blink: { value: 0 }, loud: { value: 0 }, squint: { value: 0 },
      hue: { value: new Color('#ffb35c') }, time: { value: 0 },
    };
    const lens = new SphereGeometry(4.4, 48, 24, 0, Math.PI * 2, 0, Math.asin(RADIUS / 4.4)).rotateX(Math.PI / 2);
    lens.translate(0, 0, -Math.sqrt(4.4 ** 2 - RADIUS ** 2));
    for (const side of [-1, 1]) {
      const eye = new Group();
      eye.position.x = side * 2.62;
      eye.rotation.y = side * 0.05;
      const glass = new Mesh(lens, new ShaderMaterial({
        uniforms: { ...this.uniforms, side: { value: side } },
        vertexShader: /* glsl */ `
          varying vec2 at; varying vec3 seen, facing;
          void main() {
            at = position.xy / ${RADIUS.toFixed(2)};
            vec4 world = modelMatrix * vec4(position, 1.0);
            seen = world.xyz - cameraPosition;
            facing = mat3(modelMatrix) * normal;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D wave; uniform vec2 look; uniform float blink, loud, squint, side, time; uniform vec3 hue;
          varying vec2 at; varying vec3 seen, facing;
          float line(float d, float w) { return exp(-d * d / (w * w)); }
          void main() {
            // Smoked glass, darker at the top.
            vec3 color = mix(vec3(0.055, 0.02, 0.008), vec3(0.012, 0.006, 0.008), smoothstep(-0.8, 0.7, at.y));
            // The grid of an old oscilloscope.
            vec2 cell = abs(fract(at * 4.0 + 0.5) - 0.5) / fwidth(at * 4.0);
            float grid = max(1.0 - cell.x, 1.0 - cell.y);
            color += hue * 0.035 * clamp(grid, 0.0, 1.0);

            float shut = max(blink, squint);
            vec2 p = at - look * 0.3;
            p.y /= max(0.04, 1.0 - shut);
            float r = length(p), a = atan(p.y, p.x);
            // The wave runs round one way and back the other, so its ends meet.
            float sound = texture2D(wave, vec2(abs(a) / 3.14159 * 0.96 + 0.02, 0.5)).r;
            float ring = 0.4 + 0.045 * loud + sound * 0.34;
            float thin = mix(0.016, 0.03, shut) + fwidth(r) * 0.7;
            float trace = line(r - ring, thin) + 0.22 * line(r - ring, 0.09);
            float pupil = smoothstep(0.15, 0.12, r) + 0.18 * line(r, 0.24);
            float sweep = 0.8 + 0.2 * sin(a * 2.0 - time * 5.0);
            color += (hue * 1.35 + 0.12) * trace * sweep + hue * pupil * (0.85 + 0.6 * loud);
            // Lids.
            color *= smoothstep(1.02, 0.9, length(at)) * 0.75 + 0.25;

            // Reflections of the stage lamps.
            vec3 bounce = reflect(normalize(seen), normalize(facing));
            float edge = pow(max(0.0, 1.0 - abs(dot(normalize(seen), normalize(facing)))), 4.0);
            float window = smoothstep(0.05, 0.0, abs(bounce.x + 0.3) - 0.16) * smoothstep(0.04, 0.0, abs(bounce.y - 0.44) - 0.1);
            color += vec3(1.0, 0.86, 0.7) * (window * 0.2 + edge * 0.25);
            gl_FragColor = vec4(color, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
      const rim = new Mesh(new TorusGeometry(RADIUS + 0.04, 0.095, 16, 96), gold);
      rim.castShadow = true;
      const arm = new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(side * RADIUS, 0.3, 0), new Vector3(side * (RADIUS + 0.5), 0.34, -0.05), new Vector3(side * (RADIUS + 2.2), 0.36, -0.5)]), 20, 0.07, 10), gold);
      eye.add(glass, rim, arm);
      this.group.add(eye);
    }
    const bridge = new Mesh(new TubeGeometry(new CatmullRomCurve3([[-0.62, 0.42], [-0.35, 0.68], [0, 0.78], [0.35, 0.68], [0.62, 0.42]].map(([x, y]) => new Vector3(x, y, 0.08))), 24, 0.085, 12), gold);
    this.group.add(bridge);
    this.next = 2;
    this.lid = 0;
    this.goal = new Vector2();
  }

  update(step, time, { wave, level, hue, look, strain }) {
    const { data } = this.wave.image;
    // Start each picture where the wave crosses zero, so it holds still.
    let start = 0;
    while (start < 500 && !(wave[start] <= 0 && wave[start + 1] > 0)) start++;
    for (let i = 0; i < 512; i++) data[i] = wave[start + i] ?? 0;
    this.wave.needsUpdate = true;
    const u = this.uniforms;
    u.time.value = time;
    u.loud.value += (Math.min(1, level * 9) - u.loud.value) * Math.min(1, step * 14);
    u.hue.value.lerp(hue, Math.min(1, step * 9));
    this.goal.set(look.x, look.y).clampLength(0, 1);
    u.look.value.lerp(this.goal, Math.min(1, step * 7));
    this.next -= step;
    if (this.next < 0) this.next = 1.8 + Math.random() * 3.5;
    const closing = this.next < 0.16 ? 1 - Math.abs(this.next - 0.08) / 0.08 : 0;
    u.blink.value = closing;
    u.squint.value += (strain - u.squint.value) * Math.min(1, step * 6);
  }
}
