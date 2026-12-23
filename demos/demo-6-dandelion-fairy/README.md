# Dandelion fairy

A fairy in a moonlit meadow full of fireflies. They fly to a giant blowball, tug it out of the ground, breathe in and blow. Every seed lights up as a gem and drifts away on the wind, colouring the grass it passes over. Then they pick the next one, and new blowballs grow where the old ones stood.

- **Gems** chooses the stones: all of them, or one family.
- **Fireflies** and **Wind** set how many and how strong.
- **Slow motion** is best during the blow.
- Click any big blowball to send the fairy there, or press **Pick another blowball**. A blowball they are already holding gets blown first.
- Drag to look around. Scroll or pinch to zoom in on the fairy's face.

## Files

- `story.js` is what the fairy does, part by part: fly, reach, tug, lift, admire, breathe in, blow, watch. `camera.js` follows along.
- `flight.js` moves the big blowballs and every seed on them. `dandelions.js` draws them, and turns each seed into a cut gem.
- `gems.js` has the stones. Add a row to `CHESTS` and it appears in the panel.
- `fairy.js` puts the fairy together from `wings.js`, `hair.js` (combed lock by lock over the head), `wardrobe.js` (a white petal dress, silver cords and daisies) and `fairy.bin` (the body). `rig.js` bends it all, and works out the elbows from where the hands are.
- `meadow.js` is the grass, tall grasses, leaves and yellow flowers. `fireflies.js` and `sky.js` are what they say.
- `night-glsl.js` is the light and wind everything shares. The light of all the seeds and fireflies is first drawn as a small picture of the meadow from above, and the grass looks itself up in it, so there can be any number of lights.
- `render.js` draws the meadow, blurs it like the background of a close-up photo, then draws the fairy and lights on top.
- `sculpt/` makes the body. After changing `shape.js` or `skeleton.js`, run `node demos/demo-6-dandelion-fairy/sculpt/build.js`, which takes about 20 seconds and saves `fairy.bin`. Put `COARSE=1.4` in front for a quick rough one.
