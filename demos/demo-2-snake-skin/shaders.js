// Three programs share this code: the height map seen from straight above, the
// shade worked out from it, and the picture itself.
//
// Lengths are in grid units: neighbouring snakes are one unit apart.

import { FLATNESS, GIRTH } from './contact.js';

export const HEAD = 2; // the part of a snake drawn by the head mesh, not the strand
export const FLOOR = -0.9; // the snakes far below, seen through any crack

const shape = /* glsl */ `
  // Width and height of a head and neck, every quarter unit from the nose.
  const float WIDE[11] = float[](0.40, 0.54, 0.68, 0.86, 0.97, 0.94, 0.84, 0.79, 0.78, 0.79, 0.80);
  const float TALL[11] = float[](0.34, 0.46, 0.60, 0.70, 0.72, 0.70, 0.68, 0.70, 0.73, 0.76, 0.78);

  const vec2 FULL = vec2(${GIRTH.toFixed(3)}, ${(GIRTH * FLATNESS).toFixed(3)}); // half width and height of a full body

  float tailLength(float body) { return min(3.6, body * 0.32); }

  // Half width and height at distance d behind the nose, as a share of the full body.
  vec2 bodyShape(float d, float body) {
    vec2 size;
    if (d < 2.25) {
      float x = max(d, 0.0) / 0.25;
      int i = min(int(x), 9);
      float f = smoothstep(0.0, 1.0, x - float(i));
      f = mix(x - float(i), f, 0.35);
      size = mix(vec2(WIDE[i], TALL[i]), vec2(WIDE[i + 1], TALL[i + 1]), f);
      float nose = 1.0 - clamp(d / 0.3, 0.0, 1.0);
      size *= sqrt(max(1.0 - nose * nose, 0.0));
    } else {
      size = mix(vec2(0.79, 0.77), vec2(1.0), smoothstep(2.0, 4.5, d));
    }
    float tail = clamp((body - d) / tailLength(body), 0.0, 1.0);
    return size * max(pow(tail, 0.7), 0.02);
  }

  // Distance for laying out scales. Runs faster along the tail, so scales
  // shrink with it and keep their proportions.
  float scaleDistance(float d, float body, out float rate) {
    float t = tailLength(body), left = clamp((body - d) / t, 0.0005, 1.0);
    rate = pow(left, -0.7);
    return left < 1.0 ? body - t + t / 0.3 * (1.0 - pow(left, 0.3)) : d;
  }
`;

export const vertexShader = /* glsl */ `
  precision highp float;
  precision highp int;
  uniform mat4 viewProjection;
  uniform sampler2D uPaths, uTable, uHeads;
  uniform float uRings;

  #ifdef IS_HEAD
    in vec4 position; // how far behind the nose, sideways, up, and which part
    in vec3 bump;     // normal of an eye
  #else
    in vec2 position; // share of the strand, angle from the top of the back
  #endif

  out vec3 vPosition;
  out vec3 vNormal;
  out vec3 vForward;
  out vec3 vLocal;
  out float vBehind; // distance behind the nose of the first snake in the loop
  out float vAngle;
  flat out vec4 vLoop; // first snake, spacing between snakes, body length, loop length
  flat out int vPart;  // 0 body, 1 eye, 2 tongue

  ${shape}

  void path(int strand, float at, out vec4 point, out vec3 forward) {
    float x = clamp(at, 0.0, 1.0) * (uRings - 1.0);
    int i = int(min(floor(x + 1e-4), uRings - 2.0));
    float f = clamp(x - float(i), 0.0, 1.0);
    int last = int(uRings) - 1;
    vec4 a = texelFetch(uPaths, ivec2(max(i - 1, 0), strand), 0);
    vec4 b = texelFetch(uPaths, ivec2(i, strand), 0);
    vec4 c = texelFetch(uPaths, ivec2(i + 1, strand), 0);
    vec4 d = texelFetch(uPaths, ivec2(min(i + 2, last), strand), 0);
    vec4 k1 = 0.5 * (c - a);
    vec4 k2 = a - 2.5 * b + 2.0 * c - 0.5 * d;
    vec4 k3 = 0.5 * (d - a) + 1.5 * (b - c);
    point = b + f * (k1 + f * (k2 + f * k3));
    forward = normalize((k1 + f * (2.0 * k2 + f * 3.0 * k3)).xyz);
  }

  void main() {
    int strand;
    float at, behind, angle;
    vPart = 0;
    vLocal = vec3(0.0);
    #ifdef IS_HEAD
      vec4 head = texelFetch(uHeads, ivec2(gl_InstanceID, 0), 0);
      strand = int(head.x);
      vPart = int(position.w);
      behind = position.x;
      if (vPart == 2) behind = 0.06 + position.x * head.w;
      angle = vPart == 0 ? position.y : 0.0;
      at = (head.y - behind) / texelFetch(uTable, ivec2(0, strand), 0).y;
      float body = head.z;
      vLoop = vec4(float(gl_InstanceID), 1e4, body, 1e5);
      vBehind = behind;
    #else
      strand = gl_InstanceID;
      at = position.x;
      angle = position.y;
      vec4 row = texelFetch(uTable, ivec2(0, strand), 0);
      vec4 loop = texelFetch(uTable, ivec2(1, strand), 0);
      vBehind = row.z - row.x - at * row.y;
      vLoop = vec4(loop.x, row.w, loop.y, loop.z);
      float body = loop.y;
      behind = mod(mod(vBehind, loop.z), row.w);
    #endif
    vAngle = angle;

    vec4 point;
    vec3 forward;
    path(strand, at, point, forward);
    #ifdef IS_HEAD
      // A skull doesn't bend. The neck eases from its line onto the path.
      vec4 skull;
      vec3 facing;
      path(strand, at + (behind - 0.75) / texelFetch(uTable, ivec2(0, strand), 0).y, skull, facing);
      facing = normalize(facing * vec3(1.0, 1.0, 0.45)); // heads stay fairly level
      float bend = smoothstep(0.9, 1.95, behind);
      point.xyz = mix(skull.xyz + facing * (0.75 - behind), point.xyz, bend);
      forward = normalize(mix(facing, forward, bend));
    #endif
    vec3 side = normalize(cross(forward, vec3(0.0, 0.0, 1.0)));
    vec3 up = cross(side, forward);
    vForward = forward;

    vec2 full = FULL;
    vec2 size = full * bodyShape(behind, body);
    vec2 before = full * bodyShape(behind - 0.02, body);
    vec2 after = full * bodyShape(behind + 0.02, body);
    size = max(size, vec2(1e-4));
    vec2 slope = (after - before) / 0.04;

    vec2 ring = vec2(sin(angle), cos(angle));
    vec2 across = ring * size;
    vec3 normal = side * ring.x / size.x + up * ring.y / size.y
      + forward * (ring.x * ring.x * slope.x / size.x + ring.y * (ring.y + 1.0) * slope.y / size.y);
    // Thin necks and tails rest on what is below them instead of floating.
    vec3 center = point.xyz + up * (size.y - full.y);
    #ifdef IS_HEAD
      if (vPart == 1) {
        // Eyes sit in the side of the head, 0.62 behind the nose.
        float out1 = sign(position.y);
        across = size * vec2(out1 * 0.74, 0.5) + full.x * 0.165 * bump.xy;
        center += forward * bump.z * full.x * 0.165;
        normal = side * bump.x + up * bump.y + forward * bump.z;
        vLocal = vec3(bump.x * out1, bump.yz);
      } else if (vPart == 2) {
        float wave = position.x * head.w;
        across = vec2(position.y, position.z - 0.02 + 0.25 * wave * wave * sin(wave * 9.0)) ;
        normal = up;
      }
    #endif
    vPosition = center + side * across.x + up * across.y;
    vNormal = normalize(normal);
    gl_Position = viewProjection * vec4(vPosition, 1.0);
  }
`;

const varyings = /* glsl */ `
  in vec3 vPosition;
  in vec3 vNormal;
  in vec3 vForward;
  in vec3 vLocal;
  in float vBehind;
  in float vAngle;
  flat in vec4 vLoop;
  flat in int vPart;

  // Which snake this is and how far behind its nose. Leaves out the gaps
  // between snakes, and the heads, which have their own mesh.
  int findSnake(out float behind) {
    behind = vBehind;
    #ifndef IS_HEAD
      float turn = mod(vBehind, vLoop.w);
      float order = floor(turn / vLoop.y);
      behind = turn - order * vLoop.y;
      if (behind < ${HEAD.toFixed(1)} || behind > vLoop.z) discard;
      return int(vLoop.x + order + 0.5);
    #else
      return int(vLoop.x + 0.5);
    #endif
  }
`;

export const heightShader = /* glsl */ `
  precision highp float;
  precision highp int;
  ${varyings}
  out vec4 outColor;
  void main() {
    float behind;
    findSnake(behind);
    outColor = vec4(vPosition.z, 0.0, 0.0, 1.0);
  }
`;

const LIGHT = 'normalize(vec3(-0.62, 0.55, 0.72))';

/** From the height map: how much light reaches each spot (x), how open it is (y), and its height (z). */
export const shadeShader = /* glsl */ `
  uniform sampler2D uHeight;
  uniform vec2 uHalf; // half the size of the map
  const vec3 LIGHT = ${LIGHT};

  void main() {
    float z = texture(uHeight, vUv).x;
    vec2 unit = 0.5 / uHalf;
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

    // Walk towards the light and see how nearly something blocks it.
    vec2 way = normalize(LIGHT.xy);
    float climb = LIGHT.z / length(LIGHT.xy);
    float light = 1.0;
    for (int i = 0; i < 20; i++) {
      float t = 0.04 + 1.3 * (float(i) + 0.35 * jitter) / 20.0;
      float clear = z + 0.02 + t * climb - texture(uHeight, vUv + way * t * unit).x;
      light = min(light, 0.5 + 2.4 * clear / (t + 0.14));
    }

    // Where two bodies touch, the surface folds into a crease. Darken it softly.
    float crease = 0.0;
    for (int i = 0; i < 8; i++) {
      float angle = 0.7854 * (float(i) + jitter);
      vec2 o = vec2(cos(angle), sin(angle)) * unit;
      float near = 0.5 * (texture(uHeight, vUv + o * 0.05).x + texture(uHeight, vUv - o * 0.05).x) - z;
      float wide = 0.5 * (texture(uHeight, vUv + o * 0.12).x + texture(uHeight, vUv - o * 0.12).x) - z;
      crease += clamp(near * 14.0, 0.0, 1.0) + clamp(wide * 6.0, 0.0, 1.0);
    }

    float blocked = 0.0;
    for (int i = 0; i < 14; i++) {
      float angle = 2.39996 * float(i) + jitter * 6.2832;
      float r = 0.62 * sqrt((float(i) + 0.5) / 14.0);
      float rise = texture(uHeight, vUv + vec2(cos(angle), sin(angle)) * r * unit).x - z;
      blocked += clamp(rise / (r + 0.08) - 0.05, 0.0, 1.4);
    }
    outColor = vec4(clamp(light, 0.0, 1.0), exp(-3.4 * blocked / 14.0 - 1.6 * crease / 16.0), z, 1.0);
  }
`;

const skin = /* glsl */ `
  uniform sampler2D uSkins, uShade;
  uniform vec2 uHalf;
  uniform vec3 uEye;
  uniform float uScales; // seen across the body
  uniform float uTime;
  const vec3 LIGHT = ${LIGHT};
  const float PI = 3.14159265;

  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise(vec2 p, float seed) {
    vec2 i = floor(p), f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(vec3(i, seed)), hash(vec3(i + vec2(1, 0), seed)), f.x),
      mix(hash(vec3(i + vec2(0, 1), seed)), hash(vec3(i + vec2(1, 1), seed)), f.x), f.y);
  }

  struct Skin { float type, len, seed, sheen, ridge, size, eye; vec3 main, mark, edge, pale; };
  Skin readSkin(int snake) {
    vec4 a = texelFetch(uSkins, ivec2(0, snake), 0);
    vec4 b = texelFetch(uSkins, ivec2(5, snake), 0);
    return Skin(a.x, a.y, a.z, a.w, b.x, b.y, b.z,
      texelFetch(uSkins, ivec2(1, snake), 0).rgb, texelFetch(uSkins, ivec2(2, snake), 0).rgb,
      texelFetch(uSkins, ivec2(3, snake), 0).rgb, texelFetch(uSkins, ivec2(4, snake), 0).rgb);
  }

  // The pattern at s along the body and angle a from the top of the back.
  vec3 pattern(Skin k, float s, float a, float random) {
    float turn = s / k.len + k.seed;
    float cell = floor(turn);
    float y = fract(turn) - 0.5;
    float side = abs(a);
    vec3 color = k.main;
    int type = int(k.type + 0.5);
    if (type == 0) { // Diamonds
      float m = (abs(y) * 2.0 + side / 1.12) / k.size;
      color = mix(k.main, k.pale, 0.15 * random);
      if (m < 1.12) color = k.pale;
      if (m < 0.94) color = k.edge;
      if (m < 0.72) color = k.mark;
      if (m < 0.4) color = mix(k.mark, k.main, 0.75);
    } else if (type == 1) { // Bands
      float f = fract(turn + 0.02 * sin(a * 3.0 + cell));
      color = f < 0.46 ? k.main : f < 0.6 ? k.mark : f < 0.76 ? k.pale : f < 0.9 ? k.mark : k.main;
      if (f < 0.46 && random > 0.86) color = mix(color, k.mark, 0.6);
    } else if (type == 2) { // Stripes
      color = k.main;
      if (side < 0.17 * k.size) color = k.pale;
      else if (side < 0.3) color = k.mark;
      else if (side > 0.78 && side < 1.02) color = k.pale;
      else if (side < 0.78 && mod(floor(turn * 2.0) + floor(side * 4.2), 2.0) < 0.5) color = k.edge;
    } else if (type == 3) { // Saddles
      float wobble = 0.42 * (noise(vec2(s * 2.3, a * 1.7), k.seed) - 0.5);
      float m = length(vec2(y * 2.15, a / 1.0)) / k.size + wobble;
      float z = fract(turn + 0.5) - 0.5;
      float spot = length(vec2(z * 2.4, (side - 1.22) * 1.9)) + wobble;
      if (spot < 0.56) color = k.edge;
      if (spot < 0.38) color = k.mark;
      if (m < 1.02) color = k.pale;
      if (m < 0.9) color = k.edge;
      if (m < 0.74) color = mix(k.mark, k.main, 0.25 * smoothstep(0.5, 0.0, m));
    } else if (type == 4) { // Net
      float p = turn * PI, wobble = 0.5 * (noise(vec2(s * 1.6, a * 1.4), k.seed) - 0.5);
      float one = abs(sin(p + a * 1.5 + wobble)), two = abs(sin(p - a * 1.5 - wobble));
      float m = min(one, two);
      color = mix(k.main, k.mark, smoothstep(0.75, 0.95, m));
      if (m < 0.42) color = k.pale;
      if (m < 0.25) color = k.edge;
      if (max(one, two) < 0.36 && side > 0.6) color = vec3(0.9, 0.88, 0.8);
    } else if (type == 5) { // Zigzag
      float swing = 0.42 * (abs(fract(turn) * 4.0 - 2.0) - 1.0);
      float m = abs(a - swing) / k.size;
      color = mix(k.main, k.pale, 0.25 * random);
      if (m < 0.5) color = k.edge;
      if (m < 0.36) color = k.mark;
      if (length(vec2((fract(turn * 2.0) - 0.5) * 1.1, side - 1.2)) < 0.24) color = k.mark;
    } else if (type == 6) { // Freckles
      color = mix(k.main, k.edge, smoothstep(0.1, 1.2, side + 0.7 * (noise(vec2(s * 1.4, a * 2.0), k.seed) - 0.5)));
      float patchy = noise(vec2(s * 1.8, a * 1.6), k.seed + 9.0);
      if (random > 1.02 - 0.42 * patchy) color = k.pale;
      if (random < 0.3 * (1.0 - patchy)) color = k.mark;
    } else { // Lightning
      float shift = noise(vec2(a * 2.4, cell), k.seed) - 0.5;
      float reach = 0.35 + 0.8 * hash(vec3(cell, k.seed, 3.0));
      float m = abs(y + shift * 0.7);
      color = mix(k.main, k.edge, smoothstep(0.3, 1.3, side));
      if (side < reach * k.size + 0.1 && m < 0.2) color = k.mark;
      if (side < reach * k.size && m < 0.125) color = k.pale;
      if (side < 0.11) color = k.pale;
    }
    // Paler towards the belly.
    return mix(color, k.pale, 0.55 * smoothstep(1.3, 1.75, side + 0.12 * random));
  }

  struct Surface { vec3 color; vec2 slope; float open, gloss, random, start; }; // start: where this scale's middle is

  // Rows of overlapping scales. Each one is a rounded diamond whose tip lies
  // over the row behind it, and each has its own shade, tilt and shine.
  Surface scales(Skin k, float s, float a, vec2 fineness) {
    float around = uScales * 2.0;
    float pitch = 1.62 / uScales;
    vec2 q = vec2(a / (2.0 * PI) * around, s / pitch);
    float row = floor(q.y);
    float covered = 1.0;
    vec2 id = vec2(0.0), local = vec2(0.0);
    float edge = 1.0;
    for (int i = 2; i >= 0; i--) {
      float r = row - float(i);
      float half_ = 0.5 * mod(r, 2.0);
      float column = floor(q.x - half_ + 0.5);
      vec2 p = vec2(q.x - half_ - column, q.y - r - 1.0);
      float e = pow(pow(abs(p.x) / 0.52, 1.45) + pow(abs(p.y) / 1.1, 1.45), 1.0 / 1.45);
      id = vec2(column + half_, r);
      local = p;
      edge = e;
      if (e < 1.0) break;
      covered *= smoothstep(0.96, 1.32, e);
    }
    Surface o;
    o.start = (id.y + 1.0) * pitch;
    o.random = hash(vec3(id + 200.0, k.seed));
    float other = hash(vec3(id.yx + 70.0, k.seed + 5.0));
    float detail = 1.0 - smoothstep(0.3, 0.85, max(fineness.x / (2.0 * PI) * around, fineness.y / pitch));

    vec3 color = pattern(k, (id.y + 1.0) * pitch, id.x / around * 2.0 * PI, o.random);
    color *= 0.74 + 0.5 * other;
    color = mix(color, color.gbr, 0.07 * (o.random - 0.5));
    if (o.random > 0.965) color = mix(color, k.pale, 0.45);
    // Darker root, worn tip, dark skin in the creases.
    color *= mix(1.0, 0.72 + 0.4 * smoothstep(-1.0, 0.7, local.y), detail);
    color *= mix(1.0, 1.0 - 0.72 * smoothstep(0.8, 1.0, edge), detail);
    o.color = color;
    o.open = mix(0.86, covered, detail);

    float bevel = smoothstep(0.55, 1.0, edge);
    vec2 slope = vec2(local.x * 1.25, 0.0);
    slope += bevel * vec2(sign(local.x) * smoothstep(0.0, 0.2, abs(local.x)) * 0.75, local.y * 0.6);
    slope.y -= 0.3;
    // A ridge down the middle, stronger on some snakes.
    float line = local.x / 0.07;
    slope.x += k.ridge * 0.75 * line * exp(-line * line) * (1.0 - bevel);
    slope += 0.26 * (vec2(o.random, other) - 0.5);
    o.slope = slope * detail;
    o.gloss = mix(0.45, 0.62 + 0.38 * other, detail);
    return o;
  }

  // The large plates on top of a head, mirrored left and right.
  const vec2 PLATES[11] = vec2[](
    vec2(0.0, 0.03), vec2(0.09, 0.17), vec2(0.11, 0.33), vec2(0.0, 0.56), vec2(0.21, 0.58), vec2(0.13, 0.88),
    vec2(0.33, 0.86), vec2(0.24, 0.27), vec2(0.36, 0.52), vec2(0.42, 0.72), vec2(0.28, 1.1));
  Surface plates(Skin k, float s, float a, float width) {
    vec2 p = vec2(sin(a) * width, s);
    float near = 9.0, next = 9.0;
    vec2 nearest = vec2(0.0), second = vec2(0.0);
    float id = 0.0;
    for (int i = 0; i < 22; i++) {
      vec2 c = PLATES[i / 2];
      if (i % 2 == 1) { if (c.x == 0.0) continue; c.x = -c.x; }
      float d = length(p - c);
      if (d < near) { next = near; second = nearest; near = d; nearest = c; id = float(i); }
      else if (d < next) { next = d; second = c; }
    }
    float border = (next * next - near * near) / (2.0 * max(length(second - nearest), 0.01));
    Surface o;
    o.random = hash(vec3(id, 4.0, k.seed));
    vec3 color = mix(k.main, k.mark, 0.25 + 0.15 * o.random);
    float top = abs(a);
    if (int(k.type + 0.5) == 1) color = nearest.y < 0.3 ? k.mark : nearest.y < 0.6 ? k.pale : k.mark;
    // An arrow on the crown, a stripe through the eye, pale lips.
    float arrow = abs(p.x) - 0.42 * (s - 0.42);
    color = mix(color, k.edge, 0.55 * smoothstep(0.4, 0.55, s) * smoothstep(0.07, 0.035, abs(arrow)));
    float stripe = abs(top - 1.02 - 0.12 * (s - 0.6));
    if (stripe < 0.17) color = mix(k.edge, k.mark, 0.3);
    else if (top > 1.15) color = mix(k.main, k.pale, 0.35);
    color *= 0.92 + 0.16 * o.random;
    color *= 0.86 + 0.28 * noise(p * 30.0, k.seed);
    float nostril = length(vec2((top - 0.75) * 0.22, s - 0.1));
    float mouth = smoothstep(0.035, 0.0, abs(top - 1.5));
    color *= 1.0 - 0.9 * smoothstep(0.035, 0.018, nostril);
    color *= 1.0 - 0.8 * mouth;
    float groove = smoothstep(0.022, 0.0, border);
    color *= 1.0 - 0.6 * groove;
    o.color = color;
    vec2 outward = normalize(second - nearest + 1e-4);
    o.slope = outward * 0.55 * smoothstep(0.045, 0.0, border) + 0.1 * (vec2(noise(p * 14.0, k.seed), noise(p * 14.0 + 40.0, k.seed)) - 0.5);
    o.start = s;
    o.open = 1.0;
    o.gloss = 0.55;
    return o;
  }

  // Light and shade at a spot, blended over its neighbours in the map. Lower
  // ones hardly count, so shade never creeps onto the edge of the body on top.
  // Higher ones mean the spot is tucked under a body, and count as dark.
  vec2 readShade(vec3 p) {
    vec2 size = vec2(textureSize(uShade, 0));
    vec2 x = (p.xy / uHalf * 0.5 + 0.5) * size - 0.5;
    vec2 middle = floor(x + 0.5), f = x - middle;
    vec3 sum = vec3(0.0);
    for (int n = 0; n < 9; n++) {
      vec2 o = vec2(n % 3, n / 3) - 1.0;
      vec3 s = texelFetch(uShade, ivec2(clamp(middle + o, vec2(0.0), size - 1.0)), 0).xyz;
      vec2 near = 1.5 - abs(o - f);
      float rise = s.z - p.z;
      float w = max(near.x, 0.0) * max(near.y, 0.0) * 0.02 / (0.02 + max(-rise - 0.02, 0.0));
      sum += vec3(s.xy * mix(1.0, 0.1, smoothstep(0.04, 0.2, rise)), 1.0) * (w + 1e-5);
    }
    return sum.xy / sum.z;
  }

  vec3 surroundings(vec3 r) {
    vec3 color = mix(vec3(0.05, 0.035, 0.03), vec3(0.20, 0.27, 0.36), smoothstep(-0.2, 1.0, r.z));
    // A long soft window, and a warm glow low on the other side.
    float window = smoothstep(0.34, 0.1, abs(dot(r, normalize(vec3(0.6, 0.62, 0.0))) - 0.1)) * smoothstep(0.35, 0.8, r.z);
    color += vec3(0.75, 0.9, 1.1) * window * 0.8;
    color += vec3(1.0, 0.45, 0.2) * 0.5 * smoothstep(0.3, 1.0, dot(r, normalize(vec3(0.75, -0.6, 0.25))));
    return color;
  }

  vec3 lit(vec3 color, vec3 n, vec3 smoothNormal, vec3 p, float gloss, float sheen, float random, vec2 shade, float open) {
    vec3 v = normalize(uEye - p);
    vec3 h = normalize(LIGHT + v);
    float nl = max(dot(n, LIGHT), 0.0);
    float nv = max(dot(n, v), 0.02);
    float nh = max(dot(n, h), 0.0);
    float sun = shade.x * smoothstep(-0.1, 0.25, dot(smoothNormal, LIGHT));
    float ao = shade.y * open;
    float rough = mix(0.5, 0.24, gloss);
    float a2 = rough * rough * rough * rough;
    float dd = nh * nh * (a2 - 1.0) + 1.0;
    float highlight = a2 / (PI * dd * dd) * 0.25 / mix(1.0, nl + nv, 0.5);
    float rim = 0.04 + 0.96 * pow(1.0 - nv, 5.0);

    // The flanks turn away into the pile, where little light reaches.
    float flank = smoothstep(-0.1, 0.6, smoothNormal.z);
    ao *= flank;
    ao *= mix(0.55, 1.0, smoothstep(-0.3, 0.45, p.z));
    vec3 warm = vec3(1.0, 0.9, 0.76) * 2.7 * mix(0.35, 1.0, flank);
    vec3 sky = mix(vec3(0.17, 0.13, 0.12), vec3(0.38, 0.46, 0.58), 0.5 + 0.5 * n.z);
    vec3 result = color * (warm * nl * sun * mix(0.55, 1.0, shade.y) * mix(open, 1.0, 0.4) + sky * ao);
    // Light that has bounced off the skin itself keeps creases rich, not grey.
    result += color * color * 0.3 * ao;
    // Thin-film colours that shift as a scale turns.
    vec3 film = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + 1.5 * nv + 0.25 * random + 0.2 * h.x));
    vec3 tint = mix(vec3(1.0), film * 1.9, sheen);
    result += warm * tint * highlight * nl * sun * 0.42;
    result += surroundings(reflect(-v, n)) * tint * (0.6 * rim + 0.05 + 0.16 * sheen) * gloss * ao * 1.3;
    return result;
  }

  vec3 finish(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return pow(c, vec3(1.0 / 2.2));
  }
`;

export const snakeShader = /* glsl */ `
  precision highp float;
  precision highp int;
  ${varyings}
  ${shape}
  ${skin}
  out vec4 outColor;

  void main() {
    vec2 fineness = vec2(fwidth(vAngle), fwidth(vBehind));
    float behind;
    int snake = findSnake(behind);
    Skin k = readSkin(snake);
    vec3 n = normalize(vNormal);
    vec2 shade = readShade(vPosition);

    #ifdef IS_HEAD
      if (vPart == 1) {
        // An eye: a slit pupil in a coloured iris.
        vec3 gaze = normalize(vec3(0.72, 0.69, 0.1));
        vec3 o = normalize(vLocal);
        float across = dot(o, normalize(vec3(-0.05, -0.1, 1.0)));
        float tall = dot(o, normalize(cross(gaze, vec3(0.0, 0.0, 1.0))));
        float r = length(vec2(across, tall));
        vec3 iris = mix(vec3(1.0, 0.62, 0.05), mix(vec3(0.95, 0.12, 0.04), vec3(0.55, 0.9, 0.2), step(0.6, k.eye)), step(0.35, k.eye));
        iris *= 0.6 + 0.6 * noise(vec2(atan(across, tall) * 9.0, r * 3.0), k.seed);
        vec3 color = mix(iris, vec3(0.01), smoothstep(0.78, 0.95, r));
        color = mix(vec3(0.004), color, smoothstep(0.0, 0.07, abs(across) - 0.2 * (1.0 - tall * tall * 2.0)));
        outColor = vec4(finish(lit(color, n, n, vPosition, 1.0, 0.0, 0.0, vec2(1.0), 1.0)), 1.0);
        return;
      }
      if (vPart == 2) {
        outColor = vec4(finish(lit(vec3(0.16, 0.01, 0.02), n, n, vPosition, 0.8, 0.0, 0.0, shade, 1.0)), 1.0);
        return;
      }
      Surface o;
      o = scales(k, behind, vAngle, fineness);
      // Whole scales take over from the plates, further forward at the sides.
      if (o.start < 1.12 - 0.3 * vAngle * vAngle) o = plates(k, behind, vAngle, FULL.x * bodyShape(behind, 99.0).x);
      k.sheen *= smoothstep(0.7, 2.0, behind) * 0.8 + 0.2;
    #else
      float rate;
      float laid = scaleDistance(behind, vLoop.z, rate);
      Surface o = scales(k, laid, vAngle, fineness * vec2(1.0, rate));
    #endif

    vec3 backward = -normalize(vForward - n * dot(n, vForward));
    vec3 around = normalize(cross(backward, n));
    if (dot(around, cross(vForward, vec3(0.0, 0.0, 1.0))) < 0.0) around = -around;
    vec3 bumped = normalize(n - around * o.slope.x - backward * o.slope.y);
    outColor = vec4(finish(lit(o.color, bumped, n, vPosition, o.gloss, k.sheen, o.random, shade, o.open)), 1.0);
  }
`;

export const floorVertexShader = /* glsl */ `
  precision highp float;
  uniform mat4 viewProjection;
  in vec2 position;
  out vec3 vPosition;
  void main() {
    vPosition = vec3(position * 60.0, ${FLOOR.toFixed(2)});
    gl_Position = viewProjection * vec4(vPosition, 1.0);
  }
`;

/** More snakes, side by side in deep shade, so even a crack between bodies shows skin. */
export const floorShader = /* glsl */ `
  precision highp float;
  precision highp int;
  in vec3 vPosition;
  ${skin}
  uniform float uSnakes;
  out vec4 outColor;
  void main() {
    vec2 p = mat2(0.8, 0.6, -0.6, 0.8) * vPosition.xy;
    p.y += 0.3 * sin(p.x * 0.8);
    float lane = floor(p.y);
    float x = (p.y - lane) * 2.0 - 1.0;
    float way = mod(lane, 2.0) * 2.0 - 1.0;
    float a = asin(clamp(x, -0.999, 0.999)), s = p.x * way + uTime * 0.5 + 400.0;
    Skin k = readSkin(int(mod(lane * 7.0, uSnakes)));
    Surface o = scales(k, s, a, vec2(fwidth(p.y) * 2.0, fwidth(p.x)));
    vec3 side = vec3(-0.6, 0.8, 0.0), along = vec3(0.8, 0.6, 0.0);
    vec3 n = normalize(side * x + vec3(0.0, 0.0, sqrt(1.0 - x * x * 0.98)));
    vec3 bumped = normalize(n - side * o.slope.x - along * way * o.slope.y);
    vec2 shade = readShade(vPosition) * vec2(1.3, 2.4) * (1.0 - 0.8 * x * x * x * x);
    outColor = vec4(finish(lit(o.color, bumped, n, vPosition, o.gloss, k.sheen, o.random, shade, o.open)), 1.0);
  }
`;
