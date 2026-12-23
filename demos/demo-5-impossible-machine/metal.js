// Rusty iron, chipped paint, brass, copper and steel.

import { corrosionGLSL, partGLSL, roomGLSL } from './parts-glsl.js';

export const KINDS = { iron: 0, paint: 1, brass: 2, copper: 3, steel: 4, enamel: 5 };

export const metalVertex = /* glsl */ `
  ${partGLSL}
  out vec3 vLocal;
  out vec3 vLocalNormal;
  out vec3 vReal;
  out vec3 vShown;
  out float vWear;
  flat out vec4 vLook;
  flat out mat3 vTurned;
  void main() {
    place();
    vLocal = localPoint * length(aX.xyz);
    vLocalNormal = localNormal;
    vReal = realPoint;
    vShown = shownPoint;
    vWear = wear;
    vLook = aLook;
    vTurned = turned;
    gl_Position = uCamera * vec4(shownPoint, 1.0);
  }`;

export const LAMPS = 14;

export const metalFragment = /* glsl */ `
  precision highp float;
  precision highp sampler2DShadow;
  in vec3 vLocal;
  in vec3 vLocalNormal;
  in vec3 vReal;
  in vec3 vShown;
  in float vWear;
  flat in vec4 vLook;
  flat in mat3 vTurned;
  layout(location = 0) out vec4 outColor;

  uniform float uRust;
  uniform float uNight;
  uniform vec3 uToEye;
  uniform vec3 uSunDir;
  uniform vec3 uSun;
  uniform vec3 uPaint;
  uniform mat4 uSunCamera;
  uniform sampler2DShadow uShadow;
  uniform sampler2D uCorners;
  uniform vec2 uResolution;
  uniform vec4 uLamps[${LAMPS}];
  uniform vec3 uLampColors[${LAMPS}];
  ${roomGLSL}
  ${corrosionGLSL}

  vec4 corrosion;
  vec3 rustSlope, castSlope;

  /** Reads the two textures from the three sides, mixed by which way the surface faces. */
  void readSurface(vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(6.0));
    w /= w.x + w.y + w.z;
    corrosion = vec4(0.0);
    rustSlope = castSlope = vec3(0.0);
    vec3 dx = dFdx(p), dy = dFdy(p);
    if (w.x > 0.02) {
      corrosion += w.x * textureGrad(uCorrosion, p.zy, dx.zy, dy.zy);
      vec4 b = textureGrad(uBumps, p.zy, dx.zy, dy.zy) * 2.0 - 1.0;
      rustSlope.zy += w.x * b.xy; castSlope.zy += w.x * b.zw;
    }
    if (w.y > 0.02) {
      corrosion += w.y * textureGrad(uCorrosion, p.xz, dx.xz, dy.xz);
      vec4 b = textureGrad(uBumps, p.xz, dx.xz, dy.xz) * 2.0 - 1.0;
      rustSlope.xz += w.y * b.xy; castSlope.xz += w.y * b.zw;
    }
    if (w.z > 0.02) {
      corrosion += w.z * textureGrad(uCorrosion, p.xy, dx.xy, dy.xy);
      vec4 b = textureGrad(uBumps, p.xy, dx.xy, dy.xy) * 2.0 - 1.0;
      rustSlope.xy += w.z * b.xy; castSlope.xy += w.z * b.zw;
    }
  }

  float shadow() {
    vec3 s = (uSunCamera * vec4(vReal, 1.0)).xyz * 0.5 + 0.5;
    if (any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 1.0;
    float texel = 1.0 / float(textureSize(uShadow, 0).x);
    float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float lit = 0.0;
    for (int i = 0; i < 8; i++) {
      float r = sqrt((float(i) + 0.5) / 8.0) * 2.4, t = a + float(i) * 2.39996;
      lit += texture(uShadow, vec3(s.xy + r * texel * vec2(cos(t), sin(t)), s.z));
    }
    return lit / 8.0;
  }

  float glint(vec3 n, vec3 h, float rough) {
    float a = rough * rough, d = dot(n, h);
    float k = d * d * (a * a - 1.0) + 1.0;
    return a * a / (3.14159 * k * k);
  }

  void main() {
    if (flaked(vLocal + vLook.y * 7.0, vLook.w)) discard;
    int kind = int(vLook.x + 0.5);
    float seed = vLook.y;
    vec3 at = vLocal * 0.55 + vec3(seed, seed * 3.7, seed * 7.3);
    readSurface(at, vLocalNormal);
    float corners = texture(uCorners, gl_FragCoord.xy / uResolution).r;

    vec3 flatNormal = normalize(vTurned * vLocalNormal);
    // Water runs down upright faces, and rust with it.
    vec2 side = abs(flatNormal.x) > abs(flatNormal.z) ? vReal.zy : vReal.xy;
    float streak = texture(uCorrosion, vec2(side.x * 1.1 + seed, side.y * 0.07 + seed)).r;
    float upright = 1.0 - abs(flatNormal.y);

    float hold = kind == 4 ? -0.42 : kind == 5 ? -0.6 : kind == 2 || kind == 3 ? 0.08 : kind == 1 ? -0.05 : 0.12;
    float field = corrosion.r * 0.62 + corrosion.g * 0.26 + corrosion.b * 0.12;
    field += vWear * 0.16 + (1.0 - corners) * 0.2 + (streak - 0.5) * 0.22 * upright + hold + (fract(seed * 5.31) - 0.5) * 0.16;
    float age = uRust * 0.97 - 0.05;
    float bite = field - (1.0 - age);              // above zero where it has rusted
    float rust = smoothstep(-0.015, 0.03, bite);
    float stain = smoothstep(-0.16, 0.03, bite);
    float crust = smoothstep(0.02, 0.4, bite);

    // Rust: thin and orange at the edge, thick and dark where it is oldest.
    vec3 young = mix(vec3(0.40, 0.130, 0.032), vec3(0.56, 0.25, 0.075), corrosion.b);
    vec3 old = mix(vec3(0.085, 0.030, 0.016), vec3(0.235, 0.070, 0.024), corrosion.g);
    vec3 rusty = mix(young, old, clamp(crust * 1.0 + corrosion.b * 0.42 - 0.05 + smoothstep(0.35, 0.9, corrosion.r) * 0.35, 0.0, 1.0));
    rusty = mix(rusty, vec3(0.46, 0.20, 0.07), 0.35 * smoothstep(0.55, 0.8, corrosion.g) * corrosion.b);

    vec3 albedo;
    float metal, rough;
    vec3 slope;
    if (kind == 1) {
      // Paint chips off iron, leaving a rim of bare metal and a stain around it.
      vec3 paint = vLook.z < 0.5 ? uPaint : vLook.z < 1.5 ? vec3(0.62, 0.56, 0.43) : vec3(0.42, 0.045, 0.030);
      paint *= 0.82 + 0.3 * corrosion.b;
      paint = mix(paint, paint * vec3(0.75, 0.5, 0.35) + vec3(0.07, 0.025, 0.005), stain * 0.7);
      paint = mix(paint, vec3(dot(paint, vec3(0.33))) * vec3(1.05, 1.0, 0.92), 0.25 * uRust);
      albedo = mix(paint, rusty, rust);
      metal = 0.0;
      rough = mix(0.34 + 0.25 * uRust * corrosion.b, 0.88, rust);
      // The lifted edge of the paint catches the light.
      float lip = smoothstep(-0.02, 0.0, bite) * smoothstep(0.03, 0.005, bite);
      albedo = mix(albedo, vec3(0.55, 0.50, 0.42), lip * 0.35);
      slope = castSlope * 0.05 + rustSlope * (rust * 0.75 + lip * 0.9);
    } else if (kind == 2 || kind == 3) {
      vec3 fresh = kind == 2 ? vec3(0.87, 0.62, 0.27) : vec3(0.88, 0.45, 0.29);
      vec3 dull = kind == 2 ? vec3(0.40, 0.235, 0.085) : vec3(0.33, 0.125, 0.065);
      float tarnish = smoothstep(-0.45, 0.12, bite - vWear * 0.35);
      albedo = mix(fresh, dull, tarnish * 0.85);
      rough = 0.18 + 0.25 * tarnish + 0.12 * corrosion.a;
      float green = smoothstep(kind == 2 ? 0.30 : 0.18, kind == 2 ? 0.50 : 0.40, bite - vWear * 0.3) * (0.75 + 0.25 * corrosion.b);
      vec3 verdigris = mix(vec3(0.075, 0.20, 0.165), vec3(0.24, 0.42, 0.34), corrosion.b);
      albedo = mix(albedo, verdigris, green);
      rough = mix(rough, 0.92, green);
      metal = 1.0 - green;
      slope = castSlope * 0.05 + rustSlope * green * 0.45;
    } else if (kind == 5) {
      // White enamel with printed marks. Dials are one unit across before scaling.
      vec2 d = vLocal.xy;
      float r = length(d), a = atan(d.y, d.x);
      float edge = vLook.z;
      float ticks = abs(fract(a * 24.0 / 6.28319 + 0.5) - 0.5) / 24.0 * 6.28319 * r;
      float major = abs(fract(a * 6.0 / 6.28319 + 0.5) - 0.5) / 6.0 * 6.28319 * r;
      float px = max(fwidth(r), 1e-4);
      float ink = (1.0 - smoothstep(0.003, 0.003 + px, ticks)) * smoothstep(edge * 0.78, edge * 0.78 + px, r) * smoothstep(edge * 0.92, edge * 0.92 - px, r);
      ink = max(ink, (1.0 - smoothstep(0.006, 0.006 + px, major)) * smoothstep(edge * 0.64, edge * 0.64 + px, r) * smoothstep(edge * 0.92, edge * 0.92 - px, r));
      float redPart = smoothstep(edge * 0.8, edge * 0.8 + px, r) * smoothstep(edge * 0.88, edge * 0.88 - px, r) * step(0.2, a) * step(a, 1.25);
      ink *= step(0.5, vLocalNormal.z);
      albedo = mix(vec3(0.80, 0.77, 0.69), vec3(0.62, 0.07, 0.04), redPart);
      albedo = mix(albedo, vec3(0.03), ink);
      albedo *= mix(vec3(1.0), vec3(0.80, 0.62, 0.42), smoothstep(0.55, 1.0, uRust) * smoothstep(edge * 0.5, edge, r) * corrosion.r);
      metal = 0.0; rough = 0.3; slope = vec3(0.0);
    } else {
      vec3 bare = kind == 4 ? vec3(0.66, 0.66, 0.65) : vec3(0.30, 0.305, 0.31);
      albedo = mix(bare * (0.85 + 0.25 * corrosion.a), bare * vec3(0.75, 0.55, 0.42), stain * 0.6);
      // Worn edges stay bright until the rust is deep.
      albedo = mix(albedo, vec3(0.62), vWear * 0.5 * (1.0 - stain));
      rough = kind == 4 ? 0.16 + 0.14 * corrosion.a : 0.42 + 0.16 * corrosion.b;
      albedo = mix(albedo, rusty, rust);
      rough = mix(rough, 0.9, rust);
      metal = 1.0 - rust;
      slope = castSlope * (kind == 4 ? 0.02 : 0.16) + rustSlope * rust;
    }

    vec3 local = normalize(vLocalNormal - (slope - vLocalNormal * dot(slope, vLocalNormal)) * 0.9);
    vec3 n = normalize(vTurned * local);
    vec3 v = uToEye;
    float nv = clamp(dot(n, v), 0.03, 1.0);

    vec3 f0 = mix(vec3(0.04), albedo, metal);
    vec3 diffuse = albedo * (1.0 - metal);
    vec3 color = diffuse * room(n, 6.0) * corners;

    // Mirror-like light from the room (fit by Karis).
    vec4 r4 = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a004 = min(r4.x * r4.x, exp2(-9.28 * nv)) * r4.x + r4.y;
    vec2 ab = vec2(-1.04, 1.04) * a004 + r4.zw;
    float hidden = clamp(pow(nv + corners, exp2(-16.0 * rough - 1.0)) - 1.0 + corners, 0.0, 1.0);
    color += room(reflect(-v, n), rough * 6.0) * (f0 * ab.x + ab.y) * hidden;

    float nl = dot(n, uSunDir);
    if (nl > 0.0 && dot(flatNormal, uSunDir) > 0.0) {
      vec3 h = normalize(uSunDir + v);
      float shine = glint(n, h, max(rough, 0.12)) * 0.25 / max(0.1, mix(nv * nl, 1.0, 0.3));
      vec3 f = f0 + (1.0 - f0) * pow(1.0 - max(dot(h, v), 0.0), 5.0);
      color += uSun * nl * shadow() * (diffuse / 3.14159 + min(f * shine, vec3(3.0)));
    }

    // After dark, the gems and marbles are the lamps.
    if (uNight > 0.01) {
      for (int i = 0; i < ${LAMPS}; i++) {
        vec3 to = uLamps[i].xyz - vShown;
        float d2 = dot(to, to);
        float reach = uLamps[i].w;
        if (d2 > reach * reach * 9.0) continue;
        vec3 l = to / sqrt(d2 + 1e-4);
        float fall = reach * reach / (d2 + 0.12 * reach * reach) * smoothstep(9.0, 4.0, d2 / (reach * reach));
        float wrap = max(dot(n, l) * 0.8 + 0.2, 0.0);
        vec3 h = normalize(l + v);
        color += uNight * uLampColors[i] * fall * corners * (diffuse * wrap * 0.32 + f0 * min(glint(n, h, max(rough, 0.3)) * 0.12, 1.5) * max(dot(n, l), 0.0));
      }
    }
    outColor = vec4(color, 1.0);
  }`;

/** The same parts, for shadows and for finding corners. */
export const plainVertex = /* glsl */ `
  ${partGLSL}
  uniform vec3 uCopy;
  uniform mat4 uSunCamera;
  out vec3 vLocal;
  out vec3 vShown;
  flat out vec2 vCover;
  void main() {
    place();
    vLocal = localPoint * length(aX.xyz) + aLook.y * 7.0;
    vCover = vec2(aLook.w, 0.0);
    vShown = shownPoint;
    #ifdef FROM_SUN
      gl_Position = uSunCamera * vec4(realPoint + uCopy, 1.0);
    #else
      gl_Position = uCamera * vec4(shownPoint, 1.0);
    #endif
  }`;

export const plainFragment = /* glsl */ `
  precision highp float;
  in vec3 vLocal;
  in vec3 vShown;
  flat in vec2 vCover;
  layout(location = 0) out vec4 outColor;
  uniform vec3 uToEye;
  ${corrosionGLSL}
  void main() {
    if (flaked(vLocal, vCover.x)) discard;
    #ifdef FROM_SUN
      outColor = vec4(1.0);
    #else
      vec3 n = normalize(cross(dFdx(vShown), dFdy(vShown)));
      outColor = vec4(n * sign(dot(n, uToEye)), dot(vShown, uToEye));
    #endif
  }`;
