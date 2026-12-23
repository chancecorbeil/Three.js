# Panther chameleon

A male panther chameleon on a mossy branch. Its patterns slowly change, one scale at a time. Left alone it wanders through new mixes forever; the Pattern slider picks one of nine looks instead. "Change speed" runs from paused to quickest, and "Mood" from calm (darker and greener) to fired up (brighter and warmer). Click the chameleon to start a change from that spot. Its eyes move separately and follow the pointer. Drag to look around, scroll or pinch to zoom in on the scales.

Its skin is about 50,000 separate scales, and each one keeps its own colour. As in a real panther chameleon, that colour comes mostly from the spacing of tiny crystals: a blue scale turning orange passes through green and yellow on the way.

- `looks.js` holds the nine looks: colours, and shapes such as bars, spots and the pale side stripe.
- `skin-glsl.js` draws those shapes on the skin, moves every scale a small step towards its next colour, and bends the body.
- `chameleon.js` draws the scales, spines, claws and eyes. Every corner of the mesh is the middle of a scale, so a pixel only has to compare the three nearest.
- `motion.js` is breathing, rocking, the tail, the head and the eyes.
- `branch.js` is the bark, moss, leaves and drops. `forest.js` paints the blurred forest and lights the scene with it.
- `anatomy.js` and `branch-shape.js` say where everything is.
- `sculpt/` makes the body. `shape.js` is the sculpture and `build.js` covers it in scales and saves `chameleon.bin`. After changing the shape, run `node demos/demo-4-panther-chameleon/sculpt/build.js`, which takes about two minutes.

To add a look, add an entry to `LOOKS` in `looks.js`. The slider picks it up.

The colour names follow places in Madagascar where panther chameleons live, but the looks are artistic, not a field guide. The crystal idea is from [Teyssier and others, 2015](https://www.doi.org/10.1038/NCOMMS7368).
