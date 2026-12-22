// The weave starts as a flat grid: rows and columns one unit apart. Each
// slither bends that whole grid like a sheet of rubber, so neighbouring snakes
// always nest together and never leave a gap between them.
//
// Each entry adds its shift of the grid point (u, v) to `out`. `t` is a slow
// clock that keeps the shapes drifting.

const { sin, cos, exp } = Math;

// Whirlpools for Coil: centre, radius, turn in radians.
const WHIRLS = [
  [-3.1, 0.7, 3.1, 1.25],
  [3.3, -0.9, 3.1, -1.25],
  [0.2, 5.6, 2.8, 1.1],
  [0.4, -5.8, 2.8, 1.1],
];

export const SLITHERS = [
  {
    name: 'Glide',
    shift(u, v, t, out) {
      out[0] += 0.4 * sin(0.5 * v + t);
      out[1] += 0.45 * sin(0.55 * u - 0.8 * t);
    },
  },
  {
    name: 'Serpentine',
    shift(u, v, t, out) {
      out[0] += 0.62 * sin(0.72 * v + 0.7 * t + 1);
      out[1] += 1.25 * sin(0.74 * u - t);
    },
  },
  {
    name: 'Sidewind',
    shift(u, v, t, out) {
      const a = 0.62 * u + 0.18 * v - t;
      const b = 0.6 * v - 0.16 * u + 0.8 * t;
      out[0] += 0.75 * sin(b + 0.55 * sin(b));
      out[1] += 1.15 * sin(a + 0.6 * sin(a));
    },
  },
  {
    name: 'Concertina',
    shift(u, v, t, out) {
      // Tight folds that bunch up, then stretch out again.
      const a = 0.5 + 0.5 * sin(0.42 * u + 0.6 * t);
      const b = 0.5 + 0.5 * sin(0.42 * v - 0.6 * t + 2);
      out[0] += 0.34 * b * sin(1.55 * v);
      out[1] += 0.62 * a * sin(1.6 * u);
    },
  },
  {
    name: 'Coil',
    shift(u, v, t, out) {
      let x = u;
      let y = v;
      for (const [cx, cy, radius, turn] of WHIRLS) {
        const dx = x - cx;
        const dy = y - cy;
        const far = (dx * dx + dy * dy) / (radius * radius);
        if (far > 9) continue;
        const angle = turn * (1 + 0.12 * sin(t + cx)) * exp(-far);
        const c = cos(angle);
        const s = sin(angle);
        x = cx + c * dx - s * dy;
        y = cy + s * dx + c * dy;
      }
      out[0] += x - u;
      out[1] += y - v;
    },
  },
  {
    name: 'Wander',
    shift(u, v, t, out) {
      out[0] += 0.7 * sin(0.47 * v + 0.31 * u + 0.7 * t) + 0.32 * sin(1.03 * v - 0.4 * u - t + 1.7);
      out[1] += 0.95 * sin(0.53 * u - 0.27 * v - 0.6 * t + 0.6) + 0.36 * sin(1.13 * u + 0.35 * v + t);
    },
  },
];
