# Jelly in glass

Seven soft blobs squashed inside a frosted glass cube. Drag or use the arrow keys to turn it, scroll or pinch to zoom.

- `physics.js` moves the blobs: closed skins of particles that keep their volume.
- `container.js` holds the cube's shape as a formula, shared by the physics and the glass shader.
- `surface.js` turns the particles into a smooth mesh.
- `render.js` draws the jelly by how much of it light crosses, then the glass over it.
- `blobs.js` and `palettes.js` are the things to play with.

The techniques come from [How Membrane squeezes](https://spite.github.io/codevember-2026/9/explainer.html) by Jaume Sanchez Elias. The code here is our own.
