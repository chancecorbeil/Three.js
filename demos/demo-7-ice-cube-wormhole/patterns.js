// The patterns on the walls. Each one paints a strip that runs the length of the
// hole and is two units wide. The strip is repeated all the way round, never
// mirrored, so shapes stay whole and can turn, look about and wander. That means
// a pattern must be the same at x and x + 2.
//
//   p  the place: x across the strip, y along the hole
//   w  the size of one pixel there, to keep far edges from flickering
//   h  returned: how raised the wall is, 0 to 1

const helpers = /* glsl */ `
uniform sampler2D uPalette;
uniform vec3 uDarkest[PALETTES], uLightest[PALETTES];
uniform float uAlive;
int gSet;
vec3 DARK, LIGHT;
const float PI = 3.14159265;
vec3 pal(float t) { return textureLod(uPalette, vec2(t, (float(gSet) + 0.5) / float(PALETTES)), 0.0).rgb; }
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030) + 0.137); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
/** 1 inside, where d is below zero. */
float inside(float d, float w) { return smoothstep(w, -w, d); }
/** A line half as wide as "wide", which fades rather than breaks up when it gets thinner than a pixel. */
float line(float d, float wide, float w) { float e = max(wide, w); return smoothstep(e + w, e - w, abs(d)) * min(1.0, wide / w); }
mat2 turned(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** From the middle of the nearest cell of a honeycomb, which repeats every "wrap" across. */
vec2 honeycomb(vec2 p, float wrap, out vec2 id) {
  const vec2 r = vec2(2.0, 3.4641016);
  vec2 a = mod(p, r) - 0.5 * r, b = mod(p - 0.5 * r, r) - 0.5 * r;
  vec2 h = dot(a, a) < dot(b, b) ? a : b;
  id = floor((p - h) / vec2(1.0, 1.7320508) + 0.5);
  id.x = mod(id.x, wrap);
  return h;
}
float hexagon(vec2 h) { h = abs(h); return max(h.x, dot(h, vec2(0.5, 0.8660254))); }
/** Distance from the edge of a star with n points, "dip" deep between them. */
float star(vec2 h, float n, float size, float dip) {
  float s = PI / n, a = mod(atan(h.y, h.x) + s, 2.0 * s) - s;
  vec2 q = length(h) * vec2(cos(a), abs(sin(a)));
  vec2 tip = vec2(size, 0.0), low = size * dip * vec2(cos(s), sin(s));
  vec2 e = low - tip;
  return dot(q - tip, normalize(vec2(e.y, -e.x)));
}
`;

const list = [
  ['Stars', /* glsl */ `
    vec2 id;
    vec2 c = honeycomb(p, 2.0, id);
    float k = hash(id), W = length(w) * 0.7, t = uAlive * 0.25;
    float hex = hexagon(c);
    vec3 col = mix(DARK, pal(k + 0.1 + 0.25 * hex), 0.35 + 0.4 * smoothstep(0.7, 1.0, hex));
    col = mix(col, LIGHT, line(hex - 0.985, 0.018, W));
    h = 0.12 + 0.3 * smoothstep(0.93, 1.0, hex);
    // Each star is born in the middle, grows, and fades at the edge as others follow.
    float now = t * 1.7 + k * 5.0, born = floor(now), part = now - born;
    for (int i = 0; i < 7; i++) {
      float age = 6.0 - float(i) + part, one = born - 6.0 + float(i), odd = mod(one, 2.0);
      float size = 0.155 * age * (1.0 + 0.04 * sin(t * 6.0 - age * 1.5)), n = mod(one, 3.0) < 0.5 ? 6.0 : 12.0;
      float d = star(turned((odd - 0.5) * t * 2.6) * c, n, size, (n < 7.0 ? 0.62 : 0.70) + 0.07 * sin(t * 4.0 + one));
      float there = smoothstep(6.8, 6.1, age), in_ = inside(d, W) * there;
      col *= mix(1.0, 0.55, smoothstep(0.09, 0.0, d) * (1.0 - in_) * there);
      vec3 paint = pal(one * 0.1667 + k * 0.5) * (0.72 + 0.5 * smoothstep(0.0, -0.22, d));
      col = mix(col, paint, in_);
      col = mix(col, LIGHT, line(d + 0.012, 0.010, W) * there);
      h = mix(h, 0.96 - 0.105 * age + 0.10 * smoothstep(0.0, -0.05, d), in_);
    }
    // Comets race round each star, neighbours in opposite directions.
    float way = mod(id.x, 2.0) < 0.5 ? 1.0 : -1.0, around = mod(atan(c.y, c.x) * way - t * 3.2, PI * 2.0 / 3.0);
    float rail = length(c) - 0.90 - 0.02 * sin(t * 5.0 + k * 6.0), tail = 1.0 - (PI * 2.0 / 3.0 - around) / 1.5;
    float comet = line(rail, 0.038 * max(tail, 0.0), W) * step(0.0, tail);
    float head = length(vec2(rail, min(around, PI * 2.0 / 3.0 - around) * 0.9));
    col = mix(col, mix(pal(k * 0.5 + t * 0.2), LIGHT, 0.6 * max(tail, 0.0)), comet);
    col = mix(col, LIGHT * 1.25, inside(head - 0.062, W));
    h = max(h, 0.95 * max(comet * tail, inside(head - 0.062, W)));`],
  ['Feathers', /* glsl */ `
    const float ROW = 0.56;
    float W = length(w) * 0.7, t = uAlive * 0.25;
    float first = ceil((p.y - 1.0) / ROW);
    vec3 col = DARK;
    h = 0.0;
    for (int i = 0; i < 5; i++) {
      float j = first + float(i);
      vec2 q = vec2(mod(p.x - mod(j, 2.0) + 1.0, 2.0) - 1.0, p.y - j * ROW);
      float d = length(q);
      if (d > 1.0) continue;
      float k = hash(vec2(mod(j, 64.0), 3.0)), a = atan(q.x, q.y), wave = 0.5 + 0.5 * sin(t * 4.5 - j * 0.9);
      // A shiver runs down the feathers. The eyes look about, widen, and blink.
      // They dart from one spot to the next, then rest there.
      float when = t * 1.9 + k * 7.0, dart = smoothstep(0.0, 0.16, fract(when));
      vec2 from = vec2(hash(vec2(floor(when), k * 91.0)), hash(vec2(k * 57.0, floor(when)))), to = vec2(hash(vec2(floor(when) + 1.0, k * 91.0)), hash(vec2(k * 57.0, floor(when) + 1.0)));
      vec2 gaze = (mix(from, to, dart) - 0.5) * vec2(0.17, 0.22);
      float turnOf = fract(t * 0.55 + k * 3.0), shut = smoothstep(0.0, 0.05, turnOf) * smoothstep(0.17, 0.09, turnOf);
      a += 0.055 * sin(d * 7.0 - t * 6.0 + j) * sign(a);
      float barb = 0.5 + 0.5 * sin(a * 46.0 + (d * 9.0 - t * 3.0) * sign(a));
      barb = mix(0.5, barb, clamp(1.0 - 46.0 * W / max(d, 0.1) * 0.6, 0.0, 1.0));
      col = pal(0.30 * d + j * 0.045 - t * 0.35) * (0.55 + 0.6 * barb);
      col = mix(col, pal(0.55 + j * 0.045), 0.6 * smoothstep(0.80, 0.97, d));
      float e = length((q - vec2(0.0, 0.50)) * vec2(1.25, 1.0)) / (0.88 + 0.16 * wave);
      col = mix(col, LIGHT, line(e - 0.40, 0.012, W));
      col = mix(col, pal(0.02 + j * 0.05 + t * 0.1), inside(e - 0.38, W));
      float iris = length((q - vec2(0.0, 0.50) - gaze) * vec2(1.25, 1.0)), ray = 0.5 + 0.5 * sin(atan(q.x - gaze.x, q.y - 0.5 - gaze.y) * 18.0);
      col = mix(col, pal(0.36 + j * 0.05 + t * 0.1), inside(iris - 0.255, W));
      col = mix(col, pal(0.72 + j * 0.05 + t * 0.1) * (0.8 + 0.35 * ray), inside(iris - 0.19, W));
      col = mix(col, DARK, inside(iris - 0.075 - 0.05 * wave, W));
      float lid = 0.40 * sqrt(max(1.0 - q.x * q.x * 9.0, 0.0)) * (1.0 - shut) - abs(q.y - 0.50), closed = inside(e - 0.39, W) * step(0.001, shut) * smoothstep(-W, W, -lid);
      col = mix(col, pal(0.30 + j * 0.045 - t * 0.35) * (0.7 + 0.3 * cos((q.y - 0.5) * 30.0)), closed);
      col = mix(col, DARK, line(lid, 0.012, W) * step(0.001, shut) * inside(e - 0.39, W));
      col = mix(col, LIGHT, line(d - 0.985, 0.013, W));
      col *= 0.45 + 0.55 * smoothstep(0.0, 0.35, d);
      h = 0.25 + 0.5 * d + 0.12 * barb * smoothstep(0.42, 0.5, e) + 0.18 * smoothstep(0.42, 0.10, e);
      break;
    }`],
  ['Lace', /* glsl */ `
    float t = uAlive * 0.22, W = length(w), scale = 1.0, trap = 9.0, ring = 9.0;
    vec2 z = p;
    float s = 1.18 + 0.17 * sin(t * 2.6 - p.y * 0.8) + 0.03 * sin(t * 7.0 + p.y * 2.0); // the cells swell in turn
    for (int i = 0; i < 7; i++) {
      z = -1.0 + 2.0 * fract(0.5 * z + 0.5);
      float r2 = dot(z, z), k = s / r2;
      z *= k;
      scale *= k;
      trap = min(trap, r2);
      ring = min(ring, abs(r2 - 0.55) + 0.12 * float(i));
    }
    float d = 0.25 * abs(z.y) / scale;
    float fine = clamp(1.3 - W * scale * 0.16, 0.0, 1.0);
    float tone = 0.11 * log2(scale) + 0.5 * sqrt(trap) - t * 0.32;
    vec3 col = pal(mix(0.15 * p.y, tone, 0.35 + 0.65 * fine));
    col *= mix(0.7, 0.30 + 0.62 * smoothstep(0.0, 0.05, d), fine);
    // Rings of light spread through every cell.
    col *= 1.0 + 0.30 * fine * smoothstep(0.55, 1.0, sin(sqrt(trap) * 9.0 - t * 9.0));
    col = mix(col, DARK, 0.75 * fine * smoothstep(0.10, 0.0, trap));
    // Sparks travel along the threads.
    float spark = pow(0.5 + 0.5 * sin(p.y * 5.0 + 2.0 * sin(p.x * PI) - t * 16.0), 6.0);
    col = mix(col, LIGHT * (1.0 + 0.5 * spark), line(d, 0.0045 + 0.008 * spark, W * 0.6) * mix(0.4, 1.0, fine));
    h = 0.5 + 0.4 * fine * (smoothstep(0.03, 0.0, d) - 0.6 * smoothstep(0.0, 0.10, d));`],
  ['Bulges', /* glsl */ `
    float t = uAlive * 0.45;
    vec2 id = floor((p + 1.0) / 2.0), q = p - id * 2.0;
    float swell = 0.62 + 0.38 * sin(t * 2.2 - id.y * 1.1);
    // The bulges roam about under the cloth, which stays where it is.
    vec2 o = q - 0.17 * vec2(cos(t * 1.9 + id.y * 2.4), sin(t * 1.9 + id.y * 2.4));
    float r = length(o), R = 0.82, u = min(r / R, 1.0);
    float zoom = mix(1.0, 0.34 + 0.66 * u * u, swell);
    vec2 c = q * 4.0 + (turned(2.6 * sin(t * 1.3 - id.y * 0.6) * (1.0 - u) * (1.0 - u) * (3.0 - 2.0 * (1.0 - u))) * o * zoom - o) * 4.0; // wrung back and forth
    float W = length(w) * 4.0 * zoom;
    vec2 s = sin(c * PI) / max(PI * W, 0.02);
    float check = clamp(s.x, -1.0, 1.0) * clamp(s.y, -1.0, 1.0) * 0.5 + 0.5;
    check = mix(check, 0.5, smoothstep(0.35, 0.9, W));
    vec2 tile = floor(c);
    vec3 warm = pal(0.10 * length(tile + 0.5) - t * 0.30 + id.y * 0.21);
    vec3 cool = mix(DARK, pal(0.5 + 0.08 * length(tile + 0.5) - t * 0.30 + id.y * 0.21), 0.09);
    float dome = sqrt(max(0.0, 1.0 - u * u)) * swell;
    vec3 col = mix(cool, mix(warm, LIGHT, 0.25 * dome), check);
    col *= 0.62 + 0.62 * dome;
    h = 0.1 + 0.85 * dome + 0.05 * check;`],
  ['Liquid', /* glsl */ `
    float t = uAlive * 0.30, v[3];
    vec2 e = vec2(0.01, 0.0);
    for (int k = 0; k < 3; k++) {
      vec2 q = p * vec2(1.0, 0.8) + (k == 1 ? e.xy : k == 2 ? e.yx : e.yy);
      for (int i = 1; i < 5; i++) {
        float f = float(i);
        q += vec2(0.62 / f * sin(f * 1.45 * q.y + t * 1.7 + f * 1.1), 0.55 / f * cos(floor(f * 0.5 + 0.6) * PI * q.x - t * 1.3 + f * 2.3));
      }
      v[k] = (0.55 * sin(PI * q.x) + q.y * 0.8) * 2.4 - t * 0.7;
    }
    vec2 g = vec2(v[1] - v[0], v[2] - v[0]) / 0.01;
    float W = length(g * w * vec2(1.0, 0.8)) + 1e-4, band = floor(v[0]), f = v[0] - band;
    float edge = min(f, 1.0 - f), soft = clamp(1.4 - W, 0.0, 1.0);
    vec3 col = pal(mix(v[0] - 0.5, band, soft) * 0.137 + t * 0.05);
    col *= mix(0.85, 0.50 + 0.75 * f, soft);
    float thin = 0.5 + 0.5 * sin(band * 2.4);
    col = mix(col, LIGHT, 0.8 * line(f - 0.62, 0.05, W) * step(0.55, thin));
    col = mix(col, thin < 0.4 ? DARK : LIGHT, line(edge, 0.055, W));
    h = mix(0.5, 0.15 + 0.7 * sin(PI * f), soft);`],
  ['Flowers', /* glsl */ `
    vec2 id;
    vec2 c = honeycomb(p, 2.0, id);
    float k = hash(id), W = length(w) * 0.8, t = uAlive * 0.22, r = length(c);
    float leaf = abs(sin(p.y * 7.2552 + 0.0)) * abs(sin((p.y + p.x * 1.7320508) * 3.6276)) * abs(sin((p.y - p.x * 1.7320508) * 3.6276));
    vec3 col = mix(DARK, pal(0.6 + k * 0.3), 0.12 + 0.34 * smoothstep(0.2, 0.6, leaf));
    h = 0.08 + 0.1 * leaf;
    // Petals open from the middle without end, swaying, and the oldest melt away.
    float now = t * 1.5 + k * 5.0, born = floor(now), part = now - born;
    float sway = 0.36 * sin(t * 5.0 - r * 3.0 + k * 6.0) * r;
    for (int i = 0; i < 7; i++) {
      float age = 6.0 - float(i) + part, one = born - 6.0 + float(i);
      float a = atan(c.y, c.x) + sway * (mod(one, 2.0) - 0.3) + one * PI / 6.0 + t * 0.35;
      float across = abs(mod(a, PI / 3.0) * 3.0 / PI - 0.5) * 2.0;
      float size = 0.155 * age * (1.0 + 0.035 * sin(t * 6.0 - age * 1.2));
      float petal = size * (0.46 + 0.54 * pow(max(1.0 - across * across, 0.0), 0.6));
      float d = r - petal, there = smoothstep(6.8, 6.1, age), in_ = inside(d, W * 1.6) * there;
      col *= mix(1.0, 0.5, smoothstep(0.10, 0.0, d) * (1.0 - in_) * there);
      float vein = 0.5 + 0.5 * cos(across * 22.0);
      vein = mix(0.5, vein, clamp(1.2 - 14.0 * W / max(r, 0.1), 0.0, 1.0));
      vec3 paint = pal(0.1667 * one + k * 0.4 + 0.14 * r / size);
      paint *= (0.45 + 0.75 * smoothstep(0.15, 0.95, r / size)) * (0.88 + 0.2 * vein);
      col = mix(col, paint, in_);
      col = mix(col, LIGHT, 0.85 * line(d + 0.012, 0.009, W * 1.4) * there);
      h = mix(h, 0.90 - 0.10 * age + 0.16 * (1.0 - across) * smoothstep(0.0, -0.1, d), in_);
    }
    float heart = r - 0.09 - 0.018 * sin(t * 7.0 + k * 6.0);
    col = mix(col, LIGHT, inside(heart, W));
    h = mix(h, 1.0, inside(heart, W * 2.0));
    // A butterfly flutters round each one.
    float way = mod(id.x, 2.0) < 0.5 ? 1.0 : -1.0, at = t * 3.4 + k * 6.28 + 0.35 * sin(t * 7.0 + k * 9.0);
    vec2 b = turned(at) * vec2(c.x, c.y * way) - vec2(0.70 + 0.06 * sin(t * 9.0 + k * 5.0), 0.0);
    float flap = 0.30 + 0.70 * abs(sin(t * 22.0 + k * 10.0));
    b /= 1.55;
    vec2 wing = vec2(abs(b.x) / flap, b.y);
    vec2 u = turned(0.62) * (wing - vec2(0.080, 0.050)), l = turned(-0.75) * (wing - vec2(0.056, -0.050));
    float upper = length(u * vec2(1.0, 1.75)) - 0.092, lower = length(l * vec2(1.0, 1.45)) - 0.060;
    float wings = min(upper, lower), on = inside(wings, W);
    col *= 1.0 - 0.5 * smoothstep(0.045, 0.0, wings) * (1.0 - on);
    vec3 dust = mix(LIGHT, pal(0.10 + k * 0.6 + t * 0.1), smoothstep(0.02, 0.13, length(wing))) * (0.75 + 0.35 * flap);
    float veins = 0.5 + 0.5 * sin(atan(wing.y, wing.x) * 14.0);
    dust = mix(dust, DARK, 0.35 * smoothstep(0.75, 1.0, veins) * smoothstep(0.04, 0.10, length(wing)));
    col = mix(col, mix(DARK, dust, inside(wings + 0.011, W)), on);
    col = mix(col, DARK, inside(length(b * vec2(1.0, 0.17)) - 0.011, W));
    h = max(h, on);`],
  ['Zigzag', /* glsl */ `
    float t = uAlive * 0.40, slope = 1.0 + 1.0 * sin(t * 1.1 + p.y * 0.25);
    float y = p.y * 1.25 + slope * abs(mod(p.x + 1.0, 2.0) - 1.0), W = length(w * vec2(slope, 1.25)), id = floor(y), f = y - id;
    float kind = mod(id, 4.0), k = id * 0.219 + t * 0.10;
    vec3 col;
    h = 0.35;
    if (kind < 0.5) {
      float s = fract(f * 2.0 - t * 0.5), e = min(s, 1.0 - s) * 0.5;
      float on = smoothstep(-W, W, (s < 0.5 ? e : -e));
      col = mix(pal(k), DARK, on);
      h = 0.65 - 0.4 * on;
    } else if (kind < 1.5) {
      vec2 q = vec2(abs(fract(p.x * 3.0 - t * 0.55) - 0.5) / 3.0, (f - 0.5) / 1.25);
      float d = q.x * 1.5 + abs(q.y) - 0.25 - 0.05 * sin(t * 4.0 + p.x * 2.0 * PI), W2 = W * 1.3;
      col = mix(pal(k + 0.5) * 0.7, pal(k + 0.02), inside(d, W2));
      col = mix(col, LIGHT, inside(d + 0.11, W2));
      col = mix(col, pal(k + 0.3), inside(d + 0.17, W2));
      h = 0.3 + 0.55 * smoothstep(0.02, -0.2, d);
    } else if (kind < 2.5) {
      col = pal(k + 0.35 * f - t * 0.35) * (0.65 + 0.5 * sin(PI * f));
      h = 0.25 + 0.6 * sin(PI * f);
    } else {
      float x = abs(fract(p.x * 2.0 + t * 0.45) * 2.0 - 1.0), d = (f - mix(0.5, x, 0.62 + 0.38 * sin(t * 4.0))) * 0.6; // teeth that bite
      col = mix(pal(k), pal(k + 0.42), smoothstep(-W, W, d));
      float in2 = min(abs(d), 1.0);
      col = mix(col, DARK, line(in2 - 0.10, 0.03, W));
      h = 0.35 + 0.4 * smoothstep(-0.05, 0.05, d);
    }
    float seam = min(f, 1.0 - f);
    col = mix(col, LIGHT, line(seam, 0.045, W));
    h = mix(h, 0.95, line(seam, 0.06, W + 0.02));`],
  ['Gems', /* glsl */ `
    vec2 id;
    float t = uAlive * 0.3;
    vec2 c = honeycomb(p * 2.0, 4.0, id);
    float k = hash(id), rise = 0.5 + 0.5 * sin(t * 3.4 - id.y * 1.3 + k * 2.2); // each stone lifts and lights up in turn
    c *= 1.10 - 0.12 * rise;
    float W = length(w) * 1.6, hex = hexagon(c), r = length(c);
    float a = atan(c.y, c.x), six = floor(a / (PI / 3.0) + 0.5) * PI / 3.0;
    float twelve = (floor(a / (PI / 6.0)) + 0.5) * PI / 6.0;
    float light = t * 3.2 + id.y * 0.87 + id.x * PI * 0.5 + k * 1.5;
    float girdle = 0.55 + 0.45 * cos(six - light), crown = 0.55 + 0.45 * cos(twelve * 2.0 + light * 1.3);
    float inner = star(turned(t * 1.3 * (mod(id.x, 2.0) < 0.5 ? 1.0 : -1.0)) * c, 6.0, 0.86, 0.80);
    float facet = mix(girdle, crown, inside(inner, W));
    vec3 stone = pal(0.095 * id.y + 0.07 * sin(id.x * PI * 0.5) + t * 0.16 + 0.05 * k) * (0.72 + 0.55 * rise * rise);
    vec3 col = stone * (0.28 + 1.05 * facet);
    float table = hexagon(c.yx) - 0.44;
    float tone = 0.65 + 0.35 * sin(light * 0.9 + c.x * 2.0 + c.y * 3.0);
    col = mix(col, stone * tone + LIGHT * 0.30 * pow(tone, 6.0), inside(table, W));
    col = mix(col, LIGHT, 0.5 * line(table, 0.012, W) + 0.35 * line(inner, 0.010, W));
    col += LIGHT * 0.35 * pow(facet, 10.0) * (1.0 - inside(table, W));
    float gap = hex - 0.93;
    col = mix(col, DARK, smoothstep(-W, W, gap));
    col = mix(col, LIGHT, 0.7 * line(gap + 0.01, 0.012, W));
    h = mix((0.95 - 0.55 * smoothstep(0.44, 0.93, hex)) * (0.45 + 0.55 * rise), 0.05, smoothstep(-W, W, gap));`],
];

export const PATTERNS = list.map(([name]) => name);

export const patternsGLSL = (palettes) => /* glsl */ `
#define PALETTES ${palettes}
${helpers}
${list.map(([, code], i) => `vec3 pattern${i}(vec2 p, vec2 w, out float h) {${code}\n    return col;\n}`).join('\n')}
vec3 pattern(int kind, int set, vec2 p, vec2 w, out float h) {
  gSet = set;
  DARK = uDarkest[set];
  LIGHT = uLightest[set];
  ${list.map((_, i) => `if (kind == ${i}) return pattern${i}(p, w, h);`).join('\n  ')}
  h = 0.0;
  return vec3(0.0);
}
`;
