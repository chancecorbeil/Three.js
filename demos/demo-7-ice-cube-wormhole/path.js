// The way the wormhole winds. Everything that falls is placed by how far along
// the hole it is (`s`), and how far to the right and up of the middle. The bends
// are worked out afresh each frame, outwards from the viewer, who is always at
// the origin. So the hole can go on for ever, and can bend while you watch.

import { DataTexture, FloatType, NearestFilter, RGBAFormat, Vector3 } from 'three';

export const RADIUS = 3;
const STEP = 0.25;
const BEHIND = 344; // samples
const COUNT = 696;
export const FARTHEST = (COUNT - BEHIND - 2) * STEP;

export class Path {
  constructor() {
    this.data = new Float32Array(COUNT * 2 * 4); // a row of places, then a row of headings
    this.texture = new DataTexture(this.data, COUNT, 2, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
  }

  /** Which way the hole points, left to right and up and down, in radians. */
  heading(s) {
    const { turns } = this;
    return [
      turns * (0.95 * Math.sin(s * 0.083 + 1) + 0.6 * Math.sin(s * 0.139)),
      turns * (0.55 * Math.sin(s * 0.069 + 2.2) + 0.36 * Math.sin(s * 0.157 + 0.5)),
    ];
  }

  update(s, turns) {
    this.turns = turns;
    const { data } = this;
    const walk = (from, to, dir) => {
      const place = [0, 0, 0];
      for (let i = from; i !== to; i += dir) {
        const rel = (i - BEHIND) * STEP;
        const [yaw, pitch] = this.heading(s + rel);
        data.set(place, i * 4);
        data.set([yaw, pitch], (COUNT + i) * 4);
        const [y, p] = this.heading(s + rel + (dir * STEP) / 2);
        place[0] += dir * STEP * Math.sin(y) * Math.cos(p);
        place[1] += dir * STEP * Math.sin(p);
        place[2] -= dir * STEP * Math.cos(y) * Math.cos(p);
      }
    };
    walk(BEHIND, COUNT, 1);
    walk(BEHIND, -1, -1);
    this.texture.needsUpdate = true;
  }

  /** The middle of the hole `rel` ahead of the viewer, with the directions along, right and up there. */
  at(rel, out = { place: new Vector3(), along: new Vector3(), right: new Vector3(), up: new Vector3() }) {
    const x = Math.min(COUNT - 1.001, Math.max(0, rel / STEP + BEHIND));
    const i = Math.floor(x);
    const f = x - i;
    const mix = (o) => this.data[o] + (this.data[o + 4] - this.data[o]) * f;
    out.place.set(mix(i * 4), mix(i * 4 + 1), mix(i * 4 + 2));
    const [yaw, pitch] = [mix((COUNT + i) * 4), mix((COUNT + i) * 4 + 1)];
    out.along.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    out.right.set(Math.cos(yaw), 0, Math.sin(yaw));
    out.up.crossVectors(out.right, out.along);
    return out;
  }
}

export const pathGLSL = /* glsl */ `
uniform highp sampler2D uPath;
void pathAt(float rel, out vec3 place, out vec3 along, out vec3 right, out vec3 up) {
  float x = clamp(rel / ${STEP} + ${BEHIND}.0, 0.0, ${COUNT - 1}.0 - 0.001);
  int i = int(x);
  float f = x - float(i);
  place = mix(texelFetch(uPath, ivec2(i, 0), 0).xyz, texelFetch(uPath, ivec2(i + 1, 0), 0).xyz, f);
  vec2 h = mix(texelFetch(uPath, ivec2(i, 1), 0).xy, texelFetch(uPath, ivec2(i + 1, 1), 0).xy, f);
  along = vec3(sin(h.x) * cos(h.y), sin(h.y), -cos(h.x) * cos(h.y));
  right = vec3(cos(h.x), 0.0, sin(h.x));
  up = cross(right, along);
}
`;
