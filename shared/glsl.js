// GLSL snippets any demo can paste into its shaders.

/** Direction from the scene to the key light, for JS and GLSL alike. */
export const KEY_DIRECTION = [-0.465, 0.797, 0.3853];

/** A soft-edged rectangle of light in direction `center`, as seen in direction `dir`. */
export const softboxGLSL = /* glsl */ `
float softbox(vec3 dir, vec3 center, vec2 size, float soft) {
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), center));
  vec3 up = cross(center, right);
  float facing = dot(dir, center);
  vec2 p = abs(vec2(dot(dir, right), dot(dir, up)) / max(facing, 1e-3)) - size;
  float d = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0);
  return facing > 0.0 ? smoothstep(soft, -soft, d) : 0.0;
}
`;

/** A small photo studio: a warm-white room, one big softbox and a strip light. */
export const studioGLSL = /* glsl */ `
const vec3 KEY_DIR = vec3(${KEY_DIRECTION.join(', ')});
const vec3 FLOOR_COLOR = vec3(0.80, 0.765, 0.74);

${softboxGLSL}

vec3 studio(vec3 dir) {
  vec3 room = mix(FLOOR_COLOR * 0.62, vec3(0.90, 0.89, 0.88), smoothstep(-0.25, 0.7, dir.y));
  room *= 0.85 + 0.15 * dir.x;
  room += vec3(1.0, 0.97, 0.93) * 5.0 * softbox(dir, KEY_DIR, vec2(0.42, 0.3), 0.03);
  room += vec3(0.92, 0.96, 1.0) * 2.2 * softbox(dir, normalize(vec3(0.95, 0.25, 0.25)), vec2(0.09, 0.8), 0.03);
  return room;
}
`;

/** Smooth reads at any blur radius from a texture with mipmaps. */
export const blurGLSL = /* glsl */ `
vec4 smoothLod(sampler2D map, vec2 uv, float lod) {
  // Cubic B-spline from four bilinear taps, so coarse levels show no blocks.
  vec2 size = vec2(textureSize(map, int(lod)));
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  p -= f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (p + w1 / g0 - 0.5) / size, b = (p + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * textureLod(map, a, lod) + g1.x * textureLod(map, vec2(b.x, a.y), lod))
       + g1.y * (g0.x * textureLod(map, vec2(a.x, b.y), lod) + g1.x * textureLod(map, b, lod));
}

/** radius is in pixels of the full-size image. */
vec4 blurred(sampler2D map, vec2 uv, float radius) {
  float lod = clamp(log2(max(radius, 1.0)), 0.0, 7.0);
  float base = floor(lod);
  vec4 soft = mix(smoothLod(map, uv, base), smoothLod(map, uv, base + 1.0), lod - base);
  return mix(textureLod(map, uv, 0.0), soft, clamp(radius, 0.0, 1.0));
}
`;

/** Last step of a frame: gentle highlight roll-off, sRGB, and dither against banding. */
export const finishGLSL = /* glsl */ `
vec3 finish(vec3 color, vec2 pixel) {
  color = max(color, 0.0);
  vec3 over = max(color - 0.7, 0.0);
  color = min(color, 0.7) + 0.3 * (1.0 - exp(-over / 0.3));
  color = mix(12.92 * color, 1.055 * pow(color, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
  float noise = fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
  return color + (noise - 0.5) / 255.0;
}
`;
