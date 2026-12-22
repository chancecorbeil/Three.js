# Jelly in glass

Soft blobs squashed inside frosted glass. Choose from 1 to 200 balls, how full the glass is, and five glass shapes: cube, sphere, pill, cylinder and donut. Five lights can be switched on and off and coloured. Drag or use the arrow keys to turn it, scroll or pinch to zoom.

- `physics.js` moves the blobs: closed skins of particles that keep their volume.
- `simulation.js` runs the physics and the change from one set to the next, in its own thread (`simulation.worker.js`).
- `shared/resolution.js` lowers the drawing resolution when frames are slow.
- `container.js` holds each glass shape as a formula, shared by the physics and the glass shader.
- `lights.js` holds the lights: a room light and four panels, each with its own colour, brightness and shadow.
- `surface.js` turns the particles into a smooth mesh.
- `render.js` draws the jelly by how much of it light crosses, then the glass over it.
- `blobs.js` picks sizes and start points that fill the chosen shape.
- `palettes.js` holds the colours.

The techniques come from [How Membrane squeezes](https://spite.github.io/codevember-2026/9/explainer.html) by Jaume Sanchez Elias. The code here is our own.
