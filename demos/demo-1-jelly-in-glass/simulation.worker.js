// The physics thread. Each message asks for some steps and brings back the
// arrays from an earlier reply, so nothing is copied or thrown away.

import { Simulation } from './simulation.js';
import { vertexCount, writeSurface } from './surface.js';

let simulation;

self.addEventListener('message', ({ data }) => {
  const { settings, rotation, spin, steps, dt, spare } = data;
  simulation ??= new Simulation(settings, rotation);

  const began = performance.now();
  for (let i = 0; i < steps; i++) simulation.step(dt, settings, spin);

  const { bodies, container, count } = simulation;
  const size = vertexCount(count) * 3;
  const [position, normal] = spare?.[0].length === size ? spare : [new Float32Array(size), new Float32Array(size)];
  writeSurface(bodies, position, normal);

  const { from, to, blend } = container;
  self.postMessage(
    {
      count, position, normal, container: { from, to, blend }, rotation: simulation.rotation,
      stepTime: steps ? (performance.now() - began) / 1000 / steps : 0,
    },
    [position.buffer, normal.buffer],
  );
});
