// The lights. Each one shines on the jelly, shows in the reflections, and
// casts its own shadow, tinted by the jelly it passed through.

import { Color, Vector3 } from 'three';
import { KEY_DIRECTION, softboxGLSL } from '../../shared/glsl.js';

/** Soft light from everywhere. */
const ROOM = { name: 'Room', on: true, color: '#ffffff', brightness: 1 };

/** Lights with a direction; `size` is half the width and height of the panel seen in reflections. */
const PANELS = [
  { name: 'Top', on: true, color: '#fffcf8', brightness: 1, direction: KEY_DIRECTION, size: [0.42, 0.3] },
  { name: 'Right', on: true, color: '#eef4ff', brightness: 0.35, direction: [0.82, 0.52, 0.25], size: [0.1, 0.7] },
  { name: 'Left', on: false, color: '#ff2e88', brightness: 1, direction: [-0.82, 0.52, -0.2], size: [0.14, 0.6] },
  { name: 'Back', on: false, color: '#2f6bff', brightness: 1, direction: [0.2, 0.62, -0.76], size: [0.5, 0.22] },
];

export const DIRECTIONS = PANELS.map(({ direction }) => new Vector3(...direction).normalize());
export const PANEL_COUNT = PANELS.length;

const ROOM_ON_FLOOR = 0.36;
const PANEL_ON_FLOOR = 0.62;
const FADE = 7; // how quickly a change fades in, per second

export class Lights {
  constructor() {
    /** What the controls edit: the room first, then the panels. */
    this.settings = [ROOM, ...PANELS].map(({ name, on, color, brightness }) => ({ name, on, color, brightness }));
    this.current = this.settings.map(() => new Vector3());
    this.uniforms = {
      uRoom: { value: new Vector3() },
      uPanels: { value: PANELS.map(() => new Vector3()) },
      uAmbient: { value: new Vector3() },
    };
    this.update(Infinity);
  }

  update(dt) {
    const k = 1 - Math.exp(-FADE * dt);
    this.settings.forEach(({ on, color, brightness }, i) => {
      const { r, g, b } = new Color(color);
      const target = new Vector3(r, g, b).multiplyScalar(on ? brightness : 0);
      this.current[i].lerp(target, k);
      if (this.current[i].distanceToSquared(target) < 1e-6) this.current[i].copy(target);
    });

    // Like a camera, expose for the total, so adding a coloured light tints
    // the scene instead of bleaching it.
    const [room, ...panels] = this.current;
    const total = room.clone().multiplyScalar(ROOM_ON_FLOOR);
    for (const panel of panels) total.addScaledVector(panel, PANEL_ON_FLOOR);
    const brightest = Math.max(total.x, total.y, total.z);
    const exposure = Math.min(1.6, (1.2 / Math.max(brightest, 0.01)) ** 0.75);

    const { uRoom, uPanels, uAmbient } = this.uniforms;
    uRoom.value.copy(room).multiplyScalar(exposure);
    uAmbient.value.copy(uRoom.value).multiplyScalar(0.5);
    panels.forEach((panel, i) => {
      uPanels.value[i].copy(panel).multiplyScalar(exposure);
      uAmbient.value.addScaledVector(uPanels.value[i], i === 0 ? 0.42 : 0.2);
    });
  }

  isLit(panel) {
    return this.current[panel + 1].lengthSq() > 0;
  }
}

const vec3 = (v) => `vec3(${v.toArray().map((c) => c.toFixed(5)).join(', ')})`;

export const lightsGLSL = /* glsl */ `
const int PANELS = ${PANEL_COUNT};
const vec3 PANEL_DIR[PANELS] = vec3[](${DIRECTIONS.map(vec3).join(', ')});
const vec2 PANEL_SIZE[PANELS] = vec2[](${PANELS.map(({ size }) => `vec2(${size.map((v) => v.toFixed(3))})`).join(', ')});
const vec3 FLOOR_COLOR = vec3(0.80, 0.765, 0.74);
const float ROOM_ON_FLOOR = ${ROOM_ON_FLOOR.toFixed(3)};
const float PANEL_ON_FLOOR = ${PANEL_ON_FLOOR.toFixed(3)};

uniform vec3 uRoom;           // light from everywhere
uniform vec3 uPanels[PANELS]; // light from each panel
uniform vec3 uAmbient;        // all of it, after bouncing around the room

${softboxGLSL}

/** What a reflection sees in direction \`dir\`. */
vec3 studio(vec3 dir) {
  vec3 seen = mix(FLOOR_COLOR * 0.62, vec3(0.90, 0.89, 0.88), smoothstep(-0.25, 0.7, dir.y));
  seen *= (0.85 + 0.15 * dir.x) * uAmbient;
  for (int i = 0; i < PANELS; i++) {
    seen += uPanels[i] * 5.0 * softbox(dir, PANEL_DIR[i], PANEL_SIZE[i], 0.03);
  }
  return seen;
}
`;
