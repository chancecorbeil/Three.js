# Three.js demos

A collection of three.js visuals. Each demo lives in its own folder under `demos/`.

```
npm install
npm run dev
```

Then open the address it prints and pick a demo.

## Adding a demo

```
npm run new my-demo "My demo"
```

This copies `demos/_template` to `demos/my-demo`. The start page lists it by itself, using the title and description in its `index.html`.

The template opens with a lit studio already in place, from `shared/`:

- `stage.js` sets up the renderer, camera, orbit controls, floor, lighting, shadows, resizing and the frame loop.
- `glsl.js` has the same studio as a shader function, plus blur and colour finishing, for demos that draw with their own shaders.
- `fullscreen.js` runs a shader over the whole screen or into a texture.
