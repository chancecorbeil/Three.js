# Fuzzy frog world

A land covered in pink fur, under a sky like milky fog. A white long-haired cat lounges in the middle: it watches the frogs, naps, and rolls onto its side. Orange frogs hop about. Every so often one shoots out its tongue, eats another and grows. When a frog is bigger than the cat, it eats the cat, and long orange hair grows all over it. The hairy frog lounges for a while just as the cat did, then hops off to rest in the mist, and a new cat comes up out of the fur.

Left alone, it takes about a minute and a half to get from the first meal to the cat.

- **Frogs** sets how many little frogs there are. New ones come up out of the fur.
- **Appetite** sets how often they eat. At zero they only eat when told to.
- **Fur** sets how long the fur on the ground is, and **Fog** how thick the fog is.
- **Feed a frog** (or Enter) starts the next meal. **Start again** begins with small frogs and a new cat.
- Click a frog to make that one eat next, the cat to stroke it, or the fur to call a frog over.
- Drag to look around. Scroll or pinch to zoom.

## Files

- `story.js` decides who hops where, who eats whom and what follows. `camera.js` leans in when something happens.
- `frog.js` and `cat.js` are the two animals: how they move, how they look, and in `groom` how long the hair is at every spot and which way it is combed.
- `creature.js` is what they share: skin that bends with the bones, hair that grows out of the skin, and eyes.
- `rig.js` works out where every bone is, and bends the frogs' legs to reach where their feet are. `skeleton.js` lists the bones.
- `fur.js` is the ground and the pompom trees, about 200,000 locks of fur. It also keeps a small picture of the ground from above, where animals leave dents that slowly spring back.
- `land.js` is the shape of the hills. `world-glsl.js` is the sunlight, breeze and fog that everything shares.
- `bits.js` is the tongue and the floating fluff. `render.js` adds the soft blur, glow and colours.
- `sculpt/` makes the bodies. After changing `shape.js` or `skeleton.js`, run `node demos/demo-8-fuzzy-frog-world/sculpt/build.js`, which saves `frog.bin` and `cat.bin`. Put `COARSE=1.5` in front for a quick rough one.

If a computer is slow, the demo first draws fewer pixels and then fewer hairs.
