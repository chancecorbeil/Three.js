# Dandelion fairy

A fairy in a moonlit meadow full of fireflies. She flies to a giant blowball, tugs it out of the ground, breathes in and blows. Every seed lights up as a gem, and together they fly into a shape: a spiral, a rainbow, a heart, a butterfly. The same pattern of light runs out across the grass and through the fireflies, and the northern lights take on its colours. Then she picks the next one, and new blowballs grow where the old ones stood.

- **Colours** chooses the stones. Surprise brings a different set each time.
- **Pattern** chooses the shape the seeds fly into. Surprise goes through them all.
- **Fireflies** and **Wind** set how many and how strong.
- **Slow motion** is best during the blow.
- Click any big blowball to send the fairy there, or press **Pick another blowball**. A blowball she is already holding gets blown first.
- Drag to look around. Scroll or pinch to zoom in on the fairy's face.

## Files

- `story.js` is what the fairy does, part by part: fly, reach, tug, lift, admire, breathe in, blow, watch. `camera.js` follows along.
- `flight.js` moves the big blowballs and every seed on them. `dandelions.js` draws them, and turns each seed into a cut gem.
- `gems.js` has the stones. Add a row to `CHESTS` and it appears in the panel.
- `patterns.js` has the shapes. Add a row to `SHAPES`: a function that says where each seed goes, and the numbers for its pattern on the grass. It appears in the panel too.
- `fairy.js` puts the fairy together from `wings.js`, `hair.js` (combed lock by lock over the head), `wardrobe.js` (a white petal dress, silver cords and daisies), `fairy.bin` (body and hands) and `face.js` (her head, which can blink, smile, pucker, puff and raise its brows). `rig.js` bends it all, and works out the elbows from where the hands are.
- `meadow.js` is the grass, tall grasses, leaves and yellow flowers. `fireflies.js` and `sky.js` are what they say.
- `night-glsl.js` is the light and wind everything shares. The light of all the seeds and fireflies is first drawn as a small picture of the meadow from above, and the grass looks itself up in it, so there can be any number of lights.
- `render.js` draws the meadow, blurs it like the background of a close-up photo, then draws the fairy and lights on top.
- `sculpt/` makes the body and the face.
  - After changing `shape.js` or `skeleton.js`, run `node demos/demo-6-dandelion-fairy/sculpt/build.js`, which saves `fairy.bin`. Put `COARSE=1.4` in front for a quick rough one.
  - `human.js` lists what makes her face, such as how full the lips are. After changing it, download [MakeHuman](https://github.com/makehumancommunity/makehuman) and run `node demos/demo-6-dandelion-fairy/sculpt/face.js <its folder>`, which saves `face.bin`.

## Credit

Her head starts from the MakeHuman base mesh and shape targets, which are in the public domain (CC0).
