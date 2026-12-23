# Ice cube wormhole

Ice cubes fall down a wormhole that twists and turns without end. They start out frosted, then turn clear, go round at the corners, drip, and end as a few drops of water. The walls are a kaleidoscope with eight patterns and six sets of colours.

- **Pattern** and **Colours** keep changing by themselves, or stay on the one you choose.
- **Movement** is how lively the patterns are. They slide behind the mirrors, so shapes merge and split, and the whole wall twists back and forth. Each also moves in its own way: stars and petals keep opening from the middle, the feathers' eyes look about and blink, bulges twist, gems rise and light up in turn, and a pulse runs down the walls.
- **Ice cubes**, **Melting**, **Falling** and **Turns** set how many there are, how fast they melt and fall, and how sharply the hole bends.
- **Mirrors** is how many times the pattern repeats around the hole. **Mirror the ice too** folds the whole picture, not only the walls.
- Click an ice cube to shatter it. Click a wall to send out ripples, which the mirrors repeat. Drops that hit a wall do the same.
- Drag to look around, and scroll or pinch to zoom.

## How it works

Everything is placed by how far along the hole it is. Each frame, the bends are worked out from the viewer outwards, so the hole can go on for ever and can bend while you watch.

The walls are really one narrow strip of pattern, painted afresh each frame. It is copied around the hole, mirrored every other time, which is why any pattern joins up with itself. The strip also holds how raised each spot is, and that is what gives the walls their carved look.

The ice is not made of triangles. For each pixel, a ray looks for the surface of a rounded box with dents, a hollow and three drips blended into it. It bends on the way in, passes bubbles, cracks and cloudy ice, and bends again on the way out, with red, green and blue bending by slightly different amounts. What it then sees comes from a picture of the walls taken from between the cubes, so cubes do not show up inside each other.

## Files

- `patterns.js` has the wall patterns. Add one to the list and it appears in the menu. `palettes.js` has the colours.
- `path.js` bends the hole, `wormhole.js` paints and draws the walls, and `journey.js` decides when they change.
- `ice.js` moves and melts the cubes and drops. `ice-glsl.js` is how they look.
- `render.js` draws a frame, and `main.js` is the view and the controls.
