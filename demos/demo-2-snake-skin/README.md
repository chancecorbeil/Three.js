# Snake skin

Snakes weave over and under each other until the whole screen is skin. Sliders set how many snakes there are (1 to 50), their pattern, how many scales fit across a body, and how they slither. "New skins" dresses them all again, and clicking a snake changes just that one. Drag or use the arrow keys to tilt the view, scroll or pinch to zoom in.

- `weave.js` decides where the snakes are. They travel along the rows and columns of a grid, so bodies always cover the view. Each head picks over or under at the next crossing, and its body follows.
- `contact.js` makes snakes push each other aside, so bodies rest on one another instead of cutting through.
- `slithers.js` holds the ways that grid can bend.
- `skins.js` holds the patterns' names and colours, and gives each snake its own mix.
- `shaders.js` draws the bodies, heads, scales, patterns and light. Every scale has its own shade, tilt and shine.
- `render.js` builds the meshes and draws each frame: a height map from above, the shade it casts, then the picture.

Bodies have one thickness everywhere, and the skin is laid out by real distance along the body, so nothing stretches. Heads are rigid.

The amount of drawing hardly depends on the number of snakes: more snakes means the same bodies, shared out differently.

To add a pattern, add an entry to `PATTERNS` in `skins.js` and draw it in `pattern()` in `shaders.js`, in the same order.
