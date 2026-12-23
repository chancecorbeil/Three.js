// Everything clean: cut gems, marbles, panes, tubes and running water.

import { corrosionGLSL, partGLSL, roomGLSL } from './parts-glsl.js';

export const clearVertex = /* glsl */ `
  ${partGLSL}
  out vec3 vLocal;
  out vec3 vNormal;
  out vec3 vReal;
  out vec3 vShown;
  out float vWear;
  flat out vec4 vLook;
  flat out mat3 vTurned;
  void main() {
    place();
    vLocal = localPoint;
    vNormal = turned * localNormal;
    vReal = realPoint;
    vShown = shownPoint;
    vWear = wear;
    vLook = aLook;
    vTurned = turned;
    gl_Position = uCamera * vec4(shownPoint, 1.0);
  }`;

const header = /* glsl */ `
  precision highp float;
  in vec3 vLocal;
  in vec3 vNormal;
  in vec3 vReal;
  in vec3 vShown;
  in float vWear;
  flat in vec4 vLook;
  flat in mat3 vTurned;
  layout(location = 0) out vec4 outColor;
  uniform vec3 uToEye;
  uniform vec3 uSunDir;
  uniform vec3 uSun;
  uniform float uNight;
  uniform float uTime;
  uniform mat4 uCamera;
  uniform sampler2D uBehind; // the machine without its glass
  uniform vec2 uResolution;
  ${roomGLSL}
  float fresnel(float c, float f0) { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
  float sparkle(vec3 n, float tight) { return pow(max(dot(reflect(-uToEye, n), uSunDir), 0.0), tight); }
`;

/** Follows the view into a gem and around its facets until the light has left. */
export const gemFragment = (facets) => /* glsl */ `
  ${header}
  uniform vec4 uFacets[${facets}];
  uniform vec3 uStones[8];

  const float INDEX = 1.85;

  /** What the light meets after leaving the gem. Behind it is a dark setting. */
  vec3 outside(vec3 dir) {
    vec3 c = room(vTurned * dir / length(vTurned[0]), 1.0);
    return c * mix(0.16, 1.0, smoothstep(-0.55, 0.15, dir.z + vLook.w));
  }

  void main() {
    mat3 toLocal = transpose(vTurned) / dot(vTurned[0], vTurned[0]);
    vec3 eye = normalize(toLocal * -uToEye);
    vec3 n = normalize(toLocal * vNormal);
    vec3 world = normalize(vNormal);
    vec3 absorb = uStones[int(vLook.x + 0.5)];
    float f = fresnel(dot(n, -eye), 0.09);
    vec3 color = f * room(reflect(-uToEye, world), 0.0);
    color += uSun * 0.35 * sparkle(world, 700.0);

    vec3 dir = refract(eye, n, 1.0 / INDEX);
    vec3 p = vLocal - n * 1e-4;
    vec3 left = vec3(1.0 - f);
    for (int bounce = 0; bounce < 7; bounce++) {
      float t = 1e3;
      vec3 hit = -dir;
      for (int i = 0; i < ${facets}; i++) {
        float toward = dot(uFacets[i].xyz, dir);
        if (toward < 1e-5) continue;
        float d = (uFacets[i].w - dot(uFacets[i].xyz, p)) / toward;
        if (d < t) { t = d; hit = uFacets[i].xyz; }
      }
      t = max(t, 0.0);
      vec3 kept = exp(-absorb * t * 0.62);
      left *= kept;
      p += dir * t;
      // Red bends least and violet most, which is where a gem's fire comes from.
      vec3 r = refract(dir, -hit, INDEX - 0.035);
      vec3 g = refract(dir, -hit, INDEX);
      vec3 b = refract(dir, -hit, INDEX + 0.045);
      float through = dot(g, g) > 0.0 ? 1.0 - fresnel(dot(g, hit), 0.09) : 0.0;
      if (dot(r, r) > 0.0) {
        vec3 fire;
        fire.r = outside(r).r;
        fire.g = through > 0.0 ? outside(g).g : fire.r * 0.4;
        fire.b = dot(b, b) > 0.0 ? outside(b).b : fire.g * 0.4;
        color += left * fire * max(through, 0.25);
      }
      // After dark a flame inside the setting shows through the facets.
      color += uNight * left * max(through, 0.1) * (0.22 + 4.2 * pow(0.5 + 0.5 * sin(dir.x * 5.0 + dir.y * 3.7 + dir.z * 2.0 + float(bounce)), 4.0));
      left *= 1.0 - max(through, dot(r, r) > 0.0 ? 0.25 : 0.0);
      if (max(left.r, max(left.g, left.b)) < 0.02) break;
      dir = reflect(dir, hit);
      p -= hit * 1e-4;
    }
    vec3 hue = exp(-absorb * 0.9);
    color += uNight * hue * 0.28;
    outColor = vec4(color, 1.0);
  }`;

/** A glass marble with a twist of colour in it. */
export const marbleFragment = /* glsl */ `
  ${header}
  void main() {
    vec3 n = normalize(vNormal);
    float size = length(vTurned[0]);
    vec3 dir = refract(-uToEye, n, 1.0 / 1.5);
    float across = -2.0 * dot(n, dir);
    vec3 out_ = n + dir * across;
    vec3 leave = refract(dir, -out_, 1.5);
    vec3 far = vShown + (out_ - n) * size + leave * size * 2.2;
    vec4 seen = uCamera * vec4(far, 1.0);
    vec2 uv = clamp(seen.xy * 0.5 + 0.5, 0.002, 0.998);
    vec3 behind = mix(textureLod(uBehind, uv, 0.5).rgb, room(leave, 1.0), 0.35);
    float f = fresnel(dot(n, uToEye), 0.04);

    // The twist: thin ribbons around an axis that rolls with the marble.
    mat3 toLocal = transpose(vTurned) / size;
    vec3 a = toLocal * n, step_ = toLocal * dir * across / 14.0;
    float thick = 0.0;
    float light = 0.0;
    for (int i = 0; i < 14; i++) {
      a += step_;
      float r = length(a.xy);
      float twist = atan(a.y, a.x) - a.z * 2.2;
      float d = abs(sin(twist * 1.5)) * r;
      float here = smoothstep(0.17, 0.05, d) * smoothstep(0.80, 0.62, r) * smoothstep(0.86, 0.6, abs(a.z));
      light += here * (1.0 - thick) * (0.55 + 0.45 * a.y);
      thick += here * (1.0 - thick) * 0.6;
    }
    vec3 tint = vLook.rgb;
    vec3 glass = behind * mix(vec3(1.0), sqrt(tint) * 0.9 + 0.1, 0.5) * (1.0 - 0.35 * pow(1.0 - dot(n, uToEye), 2.0));
    vec3 color = mix(glass, tint * (0.25 + light * 1.3) * (0.4 + 0.6 * room(n, 6.0)), thick);
    color = mix(color, room(reflect(-uToEye, n), 0.0), f);
    color += uSun * 0.9 * sparkle(n, 900.0);
    // Light gathers on the side away from the sun.
    color += (tint * 0.7 + 0.3) * uSun * 0.10 * pow(max(dot(-n, uSunDir) * 0.5 + 0.5, 0.0), 3.0);
    color += uNight * tint * (0.35 + 1.7 * thick + 0.5 * pow(max(dot(n, uToEye), 0.0), 3.0));
    outColor = vec4(color, 1.0);
  }`;

/** Clear casings, laid over what is behind them. Alpha is how much they hide. */
export const paneFragment = /* glsl */ `
  ${header}
  ${corrosionGLSL}
  void main() {
    if (vLook.w > 0.5 && uBare < 0.05) discard;
    vec3 n = normalize(vNormal);
    // Old glass is never quite flat, so reflections bend across it.
    vec3 bulge = vTurned * vec3(vLocal.xy, 0.0);
    float flatness = smoothstep(0.98, 1.0, abs(normalize(transpose(vTurned) * n).z));
    vec3 m = normalize(n + bulge * 0.28 * flatness * vLook.z);
    float c = abs(dot(n, uToEye));
    float f = fresnel(abs(dot(m, uToEye)), 0.05);
    vec3 shine = room(reflect(-uToEye, m), 0.5);
    vec3 color = shine * f * 1.15 + uSun * 0.55 * sparkle(m, 500.0);
    float rim = pow(1.0 - c, 2.5) * (1.0 - flatness) + vWear * 0.8;
    vec3 body = vec3(0.10, 0.23, 0.20) * room(n, 6.0) * 1.2;
    float hide = clamp(rim * 0.55 + f * 0.6 + 0.03, 0.0, 0.9);
    color += body * rim * 0.6 + uNight * vec3(0.02, 0.05, 0.05) * rim;
    float shown = vLook.w > 0.5 ? smoothstep(0.05, 0.6, uBare) : 1.0;
    outColor = vec4(color, hide) * shown;
  }`;

/** Running water. It flows along the part's own x. */
export const waterFragment = /* glsl */ `
  ${header}
  ${corrosionGLSL}
  uniform float uTurn;
  void main() {
    float fall = vLook.z; // 0 in the channel, 1 where it drops
    float speed = uTurn * mix(0.55, 1.6, fall);
    vec3 q = vLocal;
    // Follow the flow in world space, so one piece joins the next.
    float along = dot(vReal, normalize(vTurned[0]));
    float across = dot(vReal, normalize(vTurned[1])) + dot(vReal, normalize(vTurned[2])) * 0.7;
    vec2 a = vec2(along * mix(0.45, 0.16, fall) - speed * 0.45 * mix(1.0, 0.5, fall), across * mix(0.7, 1.5, fall));
    vec4 w1 = texture(uBumps, a), w2 = texture(uBumps, a * vec2(0.53, 0.61) + vec2(-speed * 0.07, 0.37));
    vec2 slope = (w1.xy - 0.5) + (w2.xy - 0.5) * 1.4;
    vec3 base = normalize(vNormal);
    vec3 n = normalize(base + (normalize(vTurned[0]) * slope.x + normalize(cross(base, vTurned[0])) * slope.y) * mix(0.42, 0.75, fall));
    vec2 uv = gl_FragCoord.xy / uResolution;
    vec2 bend = (uCamera * vec4(n - base, 0.0)).xy * mix(0.10, 0.16, fall);
    vec3 behind = textureLod(uBehind, uv + bend, 0.5).rgb;
    float f = fresnel(dot(n, uToEye), 0.03);
    vec3 deep = vec3(0.06, 0.24, 0.25) * room(vec3(0.0, 1.0, 0.0), 6.0);
    vec3 color = mix(behind * vec3(0.66, 0.90, 0.90), deep, mix(0.52, 0.12, fall));
    color = mix(color, room(reflect(-uToEye, n), 1.0), f);
    color += uSun * 0.5 * pow(max(dot(reflect(-uToEye, n), uSunDir), 0.0), 90.0);
    float foam = texture(uCorrosion, a * vec2(0.8, 1.7)).r;
    float edge = fall > 0.5 ? smoothstep(0.55, 0.95, foam) * 0.75 : smoothstep(0.82, 1.0, foam) * 0.35;
    color = mix(color, room(n, 6.0) * 1.0 + uSun * 0.12, edge);
    color += uNight * vec3(0.04, 0.30, 0.34) * (0.25 + edge * 1.6 + 0.8 * max(slope.x, 0.0));
    outColor = vec4(color, 1.0);
  }`;
