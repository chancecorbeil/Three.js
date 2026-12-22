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

This copies `demos/_template`, a plain scene with a camera and no lighting or style of its own, to `demos/my-demo`. The gallery lists it by itself, newest first, using the title, description and date in its `index.html`.

For its picture, save a screenshot as `thumbnail.jpg` in the demo's folder, about 1920 by 1200 with the subject in the middle. The gallery crops it to a square, or to a wide banner for the newest demo.

### Optional studio lighting

To start from a lit photo studio instead, with a floor, soft shadows and reflections:

```
npm run new:studio my-demo "My demo"
```

The studio lives in `shared/`, and nothing uses it unless a demo imports it:

- `stage.js` sets up the renderer, camera, orbit controls, floor, lighting, shadows, resizing and the frame loop.
- `glsl.js` has the same studio as a shader function, plus blur and colour finishing, for demos that draw with their own shaders.
- `fullscreen.js` runs a shader over the whole screen or into a texture.

`shared/resolution.js` is separate from the studio: it lowers a demo's drawing resolution when frames are slow.

## Publishing

Every push to `main` builds the gallery and publishes it with GitHub Pages (`.github/workflows/pages.yml`). This needs **Settings > Pages > Source** set to **GitHub Actions** once.
