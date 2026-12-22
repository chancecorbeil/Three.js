# Koi pond

Koi seen from straight above, through moving water. Sliders set how many koi there are (1 to 40), their variety, how the water moves, and how many lily pads float on it. "New koi" gives every fish new markings. Move across the water to ripple it, click to drop food, scroll or pinch to zoom in, and use the arrow keys to look around when zoomed.

- `varieties.js` holds the twelve varieties, and gives each koi its own colours, markings, size and fins. About one in four is a long-finned butterfly koi.
- `school.js` moves the koi. Each one wanders, keeps clear of the others, passes over or under them, and comes up for food. Bodies bend but never stretch.
- `geometry.js` is the shape of a koi: body, eyes, whiskers and fins.
- `water.js` moves the water: ripples that spread and bounce off lily pads, plus 44 small waves. It also works out the net of light on the floor by following sunlight down through that same surface, so every ripple shows up below.
- `lilies.js` places the lily pads and lotus flowers.
- `shaders.js` draws all of it: pebbles, scales, markings, fins, pads and the view through the surface.
- `render.js` puts each frame together: shadows, everything under water, the surface, then what floats.

To add a variety, add an entry to `VARIETIES` in `varieties.js`. To add a kind of water, add one to `WATERS` in `water.js`. The sliders pick both up.
