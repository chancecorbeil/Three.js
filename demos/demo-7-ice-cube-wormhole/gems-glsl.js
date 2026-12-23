// The gems on the walls, up close. Each is a real cut stone: the space inside
// 31 flat planes. A ray goes in, bounces off the facets underneath, and leaves
// by the ones on top. A light burns in the heart of every stone, so its image
// repeats in the facets and moves as the viewer does.
//
// Places are in cells of the honeycomb: a cell is 2 across, x runs round the
// hole, y along it, and z towards the middle.

export const gemsGLSL = /* glsl */ `
const float TOP = 0.74, FLOOR = -0.34;
/** How raised and how bright a stone is: they take turns. */
float gemRise(vec2 id, float t) { return 0.5 + 0.5 * sin(t * 3.4 - id.y * 1.3 + hash(id) * 2.2); }
vec3 gemStone(vec2 id, float t) {
  vec3 stone = pal(0.095 * id.y + 0.07 * sin(id.x * PI * 0.5) + t * 0.12 + 0.05 * hash(id));
  return max(mix(vec3(dot(stone, vec3(0.3, 0.5, 0.2))), stone, 1.25), 0.0);
}

#ifndef PLAIN
const vec2 SIDES[6] = vec2[6](vec2(1.0, 0.0), vec2(0.5, 0.8660254), vec2(-0.5, 0.8660254), vec2(-1.0, 0.0), vec2(-0.5, -0.8660254), vec2(0.5, -0.8660254));
const vec2 CORNERS[6] = vec2[6](vec2(0.8660254, 0.5), vec2(0.0, 1.0), vec2(-0.8660254, 0.5), vec2(-0.8660254, -0.5), vec2(0.0, -1.0), vec2(0.8660254, -0.5));
/** Where a ray enters (near) and leaves (far) the stone, and the facets it does so by. */
void facets(vec3 p, vec3 d, out float near, out float far, out vec3 nearN, out vec3 farN) {
  near = -1e3; far = 1e3;
  nearN = farN = vec3(0.0, 0.0, 1.0);
#define CUT(N, D) { vec3 n_ = N; float a_ = dot(d, n_), t_ = (D - dot(p, n_)) / (abs(a_) < 1e-5 ? 1e-5 : a_); if (a_ < 0.0) { if (t_ > near) { near = t_; nearN = n_; } } else if (t_ < far) { far = t_; farN = n_; } }
  CUT(vec3(0.0, 0.0, 1.0), 0.38)
  for (int i = 0; i < 6; i++) {
    vec2 u = SIDES[i], v = CORNERS[i];
    CUT(vec3(u, 0.0), 0.90)
    CUT(vec3(u * 0.707, 0.707), 0.679)
    CUT(vec3(v * 0.560, 0.8285), 0.603)
    CUT(vec3(u * 0.635, -0.7725), 0.618)
    CUT(vec3(v * 0.660, -0.7513), 0.690)
  }
}

vec3 gemTrace(vec2 at, vec3 d, float pixel, mat3 world, vec2 bump) {
  float t = uAlive * 0.3;
  vec3 p = vec3(at, TOP), col = vec3(0.0);
  float left = 1.0; // how much of the ray is still to be accounted for
  for (int cell = 0; cell < 5 && left > 0.02; cell++) {
    vec2 id, c = honeycomb(p.xy, 4.0, id);
    float rise = clamp(gemRise(id, t) + bump.x, 0.0, 1.5), glow = 0.28 + 1.0 * rise * rise;
    vec3 stone = gemStone(id, t), o = vec3(c, p.z - (0.02 + 0.30 * rise));
    float near, far;
    vec3 n, m;
    facets(o, d, near, far, n, m);
    float cover = near > -0.01 ? smoothstep(0.0, pixel * 3.0, far - near) * left : 0.0;
    if (cover > 0.0) {
      vec3 q = o + d * near, r = refract(d, n, 1.0 / 1.85), body = vec3(0.0), through = vec3(1.0);
      vec3 thin = pow(clamp(stone, 0.02, 0.98), vec3(0.85));
      for (int i = 0; i < 4; i++) {
        float a, b;
        vec3 x, y;
        facets(q + r * 1e-3, r, a, b, x, y);
        b = max(b, 0.0);
        // The burning heart, as near as the ray comes to it.
        vec3 heart = q - vec3(0.0, 0.0, -0.16);
        float along = clamp(-dot(heart, r), 0.0, b), d2 = dot(heart + r * along, heart + r * along);
        body += through * glow * (stone * (1.7 / (1.0 + 30.0 * d2) + 0.15 * b) + LIGHT * 2.2 / ((1.0 + 160.0 * d2) * (1.0 + 160.0 * d2)));
        through *= pow(thin, vec3(b * 1.25));
        q += r * b;
        vec3 leave = refract(r, -y, 1.85);
        float back_ = 1.0;
        if (dot(leave, leave) > 0.01) {
          back_ = 0.08 + 0.92 * pow(1.0 - abs(dot(leave, y)), 5.0);
          // Out at the top it sees the hole. Out at the bottom, the setting it sits in.
          vec3 seen = leave.z > 0.0 ? min(textureLod(uAround, world * leave, 1.5).rgb, 3.0) : stone * 0.10 * glow;
          body += through * seen * (1.0 - back_) * 0.95;
        }
        through *= back_;
        if (max(through.r, max(through.g, through.b)) < 0.03) break;
        r = reflect(r, y);
      }
      float facing = max(-dot(d, n), 0.0), polish = 0.09 + 0.91 * pow(1.0 - facing, 5.0);
      vec3 bounce = reflect(d, n);
      vec3 shine = min(textureLod(uAround, world * bounce, 1.0).rgb, 3.0);
      shine += uGlow * 2.6 * smoothstep(0.980, 0.996, dot(bounce, normalize(vec3(0.25, 0.45, 0.85))));
      col += mix(body, shine, min(polish, 0.75)) * cover;
      left -= cover;
    }
    // Past the stone: down to the setting, or across into the next cell.
    float side_ = 1e3;
    for (int i = 0; i < 3; i++) {
      vec2 u = SIDES[i];
      float s = dot(d.xy, u);
      side_ = min(side_, (1.0 - sign(s) * dot(c, u)) / max(abs(s), 1e-4));
    }
    float ground = (FLOOR - p.z) / min(d.z, -1e-3);
    if (ground < side_ || cell == 4) {
      vec2 g = c + d.xy * min(ground, side_);
      float gap = max(hexagon(g) - 0.80, 0.0), bead = smoothstep(0.93, 1.0, hexagon(g));
      vec3 metal = mix(DARK * 0.5, LIGHT * 0.22, 0.35 * bead);
      col += left * (metal + stone * glow * 0.42 * exp(-gap * 8.0));
      left = 0.0;
    }
    p += d * (max(side_, 0.0) + 0.006); // a little too far, to be sure of the next cell
  }
  return col;
}
#endif
`;
