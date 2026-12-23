// Four wings. Their veins and cells are drawn once as a picture; a shader adds
// the colours of thin film, like a soap bubble's.

import { CanvasTexture, LinearMipmapLinearFilter } from 'three';
import { randomizer } from '../../shared/random.js';

// Outlines, as curves from the root and back. x runs outwards, y up, both 0 to 1.
const UPPER = [[0, 0.3], [0.16, 0.72, 0.45, 0.97, 0.72, 0.97], [0.93, 0.97, 1.0, 0.84, 0.97, 0.7], [0.93, 0.5, 0.74, 0.42, 0.58, 0.33], [0.38, 0.22, 0.14, 0.2, 0, 0.3]];
const LOWER = [[0, 0.8], [0.2, 0.93, 0.5, 0.97, 0.7, 0.86], [0.92, 0.74, 0.9, 0.5, 0.78, 0.36], [0.7, 0.24, 0.74, 0.1, 0.62, 0.05], [0.42, 0, 0.12, 0.42, 0, 0.8]];

export function drawWings(anisotropy) {
  const size = 1024;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const pen = canvas.getContext('2d');
  const random = randomizer(14);
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, size, size);
  pen.globalCompositeOperation = 'lighter';
  pen.lineCap = pen.lineJoin = 'round';
  [UPPER, LOWER].forEach((outline, half) => {
    const X = (x) => 12 + x * (size - 24);
    const Y = (y) => half * 512 + 12 + (1 - y) * (512 - 24);
    const path = new Path2D();
    path.moveTo(X(outline[0][0]), Y(outline[0][1]));
    const edge = [];
    let last = outline[0];
    for (const c of outline.slice(1)) {
      path.bezierCurveTo(X(c[0]), Y(c[1]), X(c[2]), Y(c[3]), X(c[4]), Y(c[5]));
      for (let i = 0; i < 40; i++) {
        const [t, u] = [i / 40, 1 - i / 40];
        edge.push([0, 1].map((k) => u ** 3 * last.at(k - 2) + 3 * u * u * t * c[k] + 3 * u * t * t * c[2 + k] + t ** 3 * c[4 + k]));
      }
      last = c;
    }
    // Green: the film itself. Blue: how near the rim.
    pen.fillStyle = 'rgb(0,255,0)';
    pen.fill(path);
    pen.save();
    pen.clip(path);
    for (let w = 90; w > 0; w -= 6) {
      pen.strokeStyle = 'rgb(0,0,13)';
      pen.lineWidth = w;
      pen.stroke(path);
    }
    // Red: veins fanning from the root, with cells between them
    const root = outline[0];
    const veins = Array.from({ length: 10 }, (_, i) => {
      const end = edge[Math.round(14 + (i / 9) * (edge.length - 34))];
      const bow = (i / 9 - 0.42) * -0.16;
      return (t) => {
        const mid = [(root[0] + end[0]) / 2 + bow * 0.4, (root[1] + end[1]) / 2 - bow * (half ? 0.7 : 1) + 0.03];
        return [0, 1].map((k) => (1 - t) ** 2 * root[k] + 2 * t * (1 - t) * mid[k] + t * t * end[k]);
      };
    });
    const line = (points, width, strong) => {
      pen.strokeStyle = `rgb(${strong},0,0)`;
      pen.lineWidth = width;
      pen.beginPath();
      points.forEach(([x, y], i) => (i ? pen.lineTo(X(x), Y(y)) : pen.moveTo(X(x), Y(y))));
      pen.stroke();
    };
    veins.forEach((vein) => {
      for (let i = 0; i < 24; i++) line([vein(i / 24), vein((i + 1) / 24)], 5.5 - i * 0.15, 235);
    });
    for (let i = 0; i < veins.length - 1; i++) {
      const [a, b] = [veins[i], veins[i + 1]];
      const between = (t, s) => [0, 1].map((k) => a(t)[k] * (1 - s) + b(t)[k] * s);
      // Wide gaps are split by a zigzag, which makes six-sided cells.
      let t = 0.2 + random() * 0.06;
      let up = false;
      let before = null;
      while (t < 0.985) {
        const [p, q] = [a(t), b(t)];
        const gap = Math.hypot(p[0] - q[0], (p[1] - q[1]) * 0.5);
        const s = up ? 0.36 : 0.64;
        const here = between(t, s);
        if (gap > 0.045) {
          line([up ? a(t) : b(t), here], 2.2, 170);
          if (before) line([before, here], 2.0, 160);
          before = here;
          up = !up;
        } else line([p, q], 2.2, 170);
        t += 0.026 + random() * 0.016 + gap * 0.12;
      }
    }
    pen.restore();
    pen.strokeStyle = 'rgb(255,0,0)';
    pen.lineWidth = 5;
    pen.stroke(path);
  });
  const texture = new CanvasTexture(canvas);
  Object.assign(texture, { minFilter: LinearMipmapLinearFilter, anisotropy, flipY: true });
  return texture;
}

/** A flat grid for each wing. look: outward, up, side (-1 or 1), 0 for upper and 1 for lower. */
export function wingShape() {
  const look = [];
  const index = [];
  for (const lower of [1, 0]) for (const side of [-1, 1]) {
    const from = look.length / 4;
    const [w, h] = [18, 10];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) look.push(i / w, j / h, side, lower);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = from + j * (w + 1) + i;
      index.push(a, a + 1, a + w + 2, a, a + w + 2, a + w + 1);
    }
  }
  return { attributes: { look: [4, look] }, index };
}
