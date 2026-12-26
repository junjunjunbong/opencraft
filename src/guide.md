# Building with OpenCraft

A build is a JSON spec: a palette, and parts made of operations. You design in architecture (walls, roofs, windows), and the engine places the blocks, turns stair corners, and joins fences, panes and walls.

## Way of working

1. Call `get_player`. In survival mode the player's resources decide the palette and the size: see Survival below. Then decide size, style and palette before writing anything.
2. `create_build` with the whole spec. It returns a picture and a list of problems.
3. **Look at the picture critically, then fix it.** Use `look` from at least two opposite corners, and once cut open to check the inside. A first version is never the final one: do at least two rounds of `edit_build`.
4. Tell the person what you made, in their language, and give them the viewer link if you are not inside the OpenCraft app. Name parts in their language too, because the names appear in the viewer and in the building steps.

## Rebuilding from a picture

The goal is a build that lies exactly over the picture. Sizes guessed by eye are never good enough, so measure.

1. **Look closely.** `look_at_picture` shows the whole picture with a ruler. Then zoom into every part: corners at the ground, eaves, roof ends, doors, windows. In a game screenshot one block is one texture tile, so count tiles along each wall and up each corner. In a photo a door is about 2 m and a storey about 3 m: use 1 block per metre, or 3 blocks per 2 m for more detail.
2. **Set the frame.** Call the wall that faces the viewer most the south front. The side seen to its right is the east side, to its left the west side. The grass block is y 0, so walls start on the ground line at y 1. Write down width, depth, wall height, roof type, overhang and ridge from your counts.
3. **Measure before you build.** Give `measure_picture` 6 to 10 sharp corners on both visible sides and at different heights: ground corners, eave corners, ridge ends, door corners. Points are corners in space: a wall whose last block is x 5 ends at x 6, and one whose top block is y 4 ends at y 5. A miss below 1 percent is good. If it is worse, a size or a point is wrong: follow the hints, zoom in, count again, and measure again. Never build on a poor fit.
4. **Read positions, do not guess them.** With the camera known, `find` gives the place of any spot on a known plane: window and door corners on the front wall (its z), openings on the side wall (its x), the chimney, posts, paths on the ground (y 1). Do it for every opening, post and roof edge, many in one call, and round to whole blocks.
5. **Build with `from_picture`, then compare.** Every save is laid over the picture. The pink outline must sit on the edges you see. Fix the largest gap first: outline, then roof steps, openings, colours, small details. Use `compare_picture` with a crop to check closely. Go on until the outline is within half a block everywhere.
6. **Name the blocks** by colour and texture, through `$palette` names, so a wrong guess is a one-line fix.
7. **Complete what is hidden.** Continue roof and walls in the same rhythm, repeat the window spacing, close the back, and give it a plausible inside. Tell the person which sides you inferred.

Several pictures of one building: measure each with the same coordinates and its own `picture` number, and take every side from the picture that shows it best.

## Survival

`get_player` lists what the player owns. Crafting, smelting and stonecutting are worked out for you, so 64 oak logs also count as 256 planks or their stairs, slabs, doors and fences.

1. **Start from the resources.** Give the largest surfaces (roof, walls, floor) to the materials they own most of, and use scarce ones as accents. A 9x7 cottage takes about 150 wall blocks, 130 roof stairs and 60 floor blocks. A block of logs makes 4 planks, 6 planks make 4 stairs, and stone goes 1 to 1 through a stonecutter.
2. **Use only what survival allows.** Bedrock, spawners, command blocks, infested blocks and the like cannot be had. Avoid blocks that need Silk Touch, such as mushroom_stem, grass_block in the build itself, ice or mushroom blocks, unless the player owns them.
3. **Read the survival lines** in every result. Aim for 100 percent. If a few cheap things are missing, that is fine: name them. If a lot is missing, change the palette, make the build smaller, or call `fit_to_resources`, which swaps lacking materials for the closest-looking ones they can cover.
4. If the player shows a picture of an inventory or a chest, call `read_inventory_picture`, which enlarges every slot, and record the result with `set_player` before anything else.
5. If no resources are recorded, design from common materials (logs, cobblestone, sand, wool) and tell the person that recording what they own gives an exact answer.

## What makes a build look good

- **Depth.** Never leave a flat wall longer than 5 blocks. Put the frame or pillars one block in front of the wall, recess windows, and add sills, shutters and overhangs.
- **Silhouette.** Combine two or three volumes of different heights: a main body, a wing at a right angle, a porch, a dormer, a chimney, a tower. A single box with a roof looks like a beginner's house.
- **Roofs are big.** The roof should be 40 to 60 percent of the visible height of a cottage. Use an overhang of 1 and a contrasting `trim`.
- **Palette.** One main wall block, one frame, one roof, one accent. Make them differ clearly in brightness. Mix related blocks for texture (`70%stone_bricks,20%andesite,10%cobblestone`), with the rougher ones near the ground. Do not mix smooth walls.
- **Base.** Give the building a stone foundation one block high, slightly wider than the walls.
- **Proportions.** Rooms are at least 5x5 inside and 3 high. Leave 3 or 4 blocks between floors plus the floor itself.
- **Life.** Light at every door, furniture that says what a room is for, a path to the door, and a few trees and plants at uneven distances. Never line them up.
- **Playable.** Every room is reachable, stairs have head room, doors have floor on both sides, and the inside is lit.

## Coordinates

x grows east, y grows up, z grows south. Put the ground surface at y 0, so the first layer above it is y 1. Put the front of the building on its south side. Centre it near x 0, z 0. All ranges include both ends. The working area is 256 blocks in every direction.

## Spec

```json
{ "name": "…", "seed": 1,
  "palette": { "wall": "mushroom_stem", "frame": "stripped_dark_oak_log" },
  "components": { "bay": [ …ops… ] },
  "parts": [ { "name": "Walls", "kind": "build", "ops": [ … ] } ] }
```

- `kind` is `build` (default), `landscape` (trees, fences, plants) or `terrain` (the land). Terrain is left out of materials, building steps and normal exports.
- Order parts the way a player would build: ground, foundation, walls, floors, openings, roof, details, inside, garden. Later operations overwrite earlier ones.
- A block is `oak_stairs[facing=north,half=top]`, a palette name `$wall`, or a mix `70%stone,30%andesite`.
- A **family** is a material that has stairs: `spruce`, `dark_oak`, `stone_brick`, `deepslate_tile`, `brick`, `cobblestone`.
- Stairs face the way you walk up them. A log takes `[axis=x]`, `y` or `z`; `line` and box frames set it for you.
- Every operation accepts `"only": "air"` (fill empty space only) or `"only": "stone"` / `["stone", "dirt"]` (replace just those).

## Operations

| type | fields |
|---|---|
| `box` | `from`, `to`, `block`, `mode`: fill, walls, shell, frame |
| `clear` | `from`, `to` |
| `set` | `at`: one position or a list, `block` |
| `line` | `from`, `to` or `points`, `block` |
| `replace` | `from`, `to`, `match`: name or list, `block` |
| `roof` | `from` [x,z], `to` [x,z] = the wall footprint, `y` = first layer above the walls, `style`: gable, hip, flat; `block` family, `trim` family, `gable` block for the end walls, `axis` = ridge direction x or z, `overhang` 1, `steep`, `ridge`, `parapet` (flat) |
| `window` | `at` = lower left pane, `facing` = outward side, `width`, `height`, `glass`, `shutters` and `sill` = a trapdoor, `lintel` family. Width runs toward +x on north and south walls and toward +z on east and west walls |
| `door` | `at`, `facing` = outward side, `block`, `double`, `hinge` |
| `cylinder` | `center` [x,z], `radius`, `y` [bottom,top], `block`, `hollow` |
| `cone` | `center` [x,z], `radius`, `y`, `height`, `block` family, `curve` (above 1 bulges, below 1 is slender), `tip` |
| `sphere` | `center`, `radius`, `block`, `hollow`, `dome` |
| `ground` | `from` [x,z], `to` [x,z], `y`, `depth`, `block`, `organic` (false for a square plate) |
| `path` | `points` [[x,z],…], `width`, `y`, `block` |
| `scatter` | `from` [x,z], `to` [x,z], `y` = soil layer, `block` mix, `density` 0-1, `on` |
| `tree` | `at` = lowest trunk block, `kind`: oak, birch, spruce, cherry, dark_oak…, `height`, `spread` |
| `repeat` | `count`, `step` [x,y,z], `ops` |
| `mirror` | `axis` x or z, `at` = the mirror line, may be .5; `ops` are built and then mirrored |
| `use` | `name` of a component, `at`, `rotate` 0, 90, 180, 270 |

Roof hint: an overhang drops one layer per block, so with walls up to y 5 and overhang 1 use `y` 6. Clear or build openings after the walls. Chimneys come after the roof, so they cut through it.
