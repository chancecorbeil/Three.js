# Impossible machine

Rusty clockwork with cut gems, brass and clear glass, in five impossible shapes: a triangle, a staircase and a waterfall with no end, a crate whose back post passes in front, and a band of gears with only one side.

- **Shape** folds the machine away and puts the next one together.
- **Mode** is Running, Glass (the painted covers flake off and leave clear ones), After dark (the stones and marbles are the only lamps), Taken apart, or Show the trick.
- **Rust** runs from freshly painted to rusted through.
- Drag to turn the machine and see where it comes apart. Let go and it springs back. Click it to knock its parts loose, and scroll or pinch to zoom in.

## How the trick works

The picture has no perspective, so a part can slide straight towards or away from the viewer without looking any different. The two ends of the triangle are really far apart, one behind the other. Every part slides just enough to bring them together, which closes the loop and puts each piece in front of the right neighbour. As the view turns, the slide fades out and you see the real, open shape.

Shadows need the same care. The sun sees each looping machine three times, one loop apart, so shadows carry on across the join.

The Möbius band is the odd one out: it is a real shape, and could be made. It has 17 gears in a ring. On an ordinary ring an odd number would jam, but the twist in the band turns the last gear over so that it fits the first.

## Files

- `shapes.js` lays out the five machines. Add one to `SHAPES` and it appears in the panel.
- `fittings.js` has the pieces they are made of: gear trains, pistons, gauges, pipes, gem settings, columns.
- `kit.js` makes the basic solids, and `gems.js` the gem cuts and colours.
- `builder.js` collects parts, so that all parts of one shape are drawn together.
- `parts-glsl.js` places, turns and slides every part. `metal.js` is rust, paint and brass; `glass.js` is gems, marbles, panes and water.
- `room.js` paints the workshop that everything reflects, and the textures the rust is made from.
- `journey.js` moves the marbles, `render.js` draws a frame, and `main.js` is the view and the controls.
