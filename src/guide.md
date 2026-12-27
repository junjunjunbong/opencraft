# Building with OpenCraft

A build is a JSON spec: a palette, and parts made of operations. You design in architecture (walls, roofs, windows), and the engine places the blocks, turns stair corners, and joins fences, panes and walls.

## Way of working

1. Call `get_player`. In survival mode the player's resources decide the palette and the size: see Survival below. Then decide size, style and palette before writing anything.
2. `create_build` with the whole spec. It returns a picture and a list of problems.
3. **Look at the picture critically, then fix it.** Use `look` from at least two opposite corners, and once cut open to check the inside. A first version is never the final one: do at least two rounds of `edit_build`.
4. Tell the person what you made, in their language, and give them the viewer link if you are not inside the OpenCraft app. Name parts in their language too, because the names appear in the viewer and in the building steps.

## Rebuilding from a picture

The goal is a build that lies exactly over the picture. You say what belongs together, the tools measure. Never count blocks along a wall and never work out perspective in your head: both are slow and wrong.

1. **Call `create_build` right away** with `name`, `from_picture` and `read_walls`, and nothing else. In `read_walls` goes one box for every front wall: `faces` "front" and two opposite corners, read off the ruler of the attached pictures. A rough box is enough, so do not deliberate, do not zoom in and count nothing. The tool finds the camera, how large and how deep every body is, its sides, roof, chimney, door, windows and railings, the blocks, and the land with its paths and pools. It saves all that as version 1.
   - A front is a wall that runs along with the largest wall facing the viewer. Every part of the building needs its own box, also an upper floor, a wing or a shed.
   - Leave out the walls that run away from the viewer, roofs, chimneys, railings, and what is hidden behind something else.
2. **Look once.** The answer shows the picture next to version 1, with the pink outline of the build on the picture, and says how well they match and what to do next. Usually that is to finish.
3. **Correct in one `edit_build`, and only what is plainly wrong**: a block, a door it missed, a part that is off. New parts lie on top of the measured ones, so never write walls, roofs or land again.
4. **Finish.** Offer to furnish the inside or to change things, but do not do it unasked: every round costs the person minutes. When an edit made the match worse, leave it: the best version is kept.
5. **Name the blocks** by colour and texture, through `$palette` names, so a wrong guess is a one-line fix.
6. **What is hidden** is closed the way the seen sides are. Tell the person which sides you inferred.

Outside the OpenCraft app the picture is a file: call `look_at_picture` with its `path` once, which shows it with the ruler, then go on with step 1.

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
| `pattern` | `axis`, `at`, `from`, `rows`, `key`. One layer drawn with letters. `axis` z: a south or north wall, `from` is [x, y] of the lower left block; x: an east or west wall, [z, y]; y: a flat layer, [x, z]. `rows` run from top to bottom (for y from north to south), `.` leaves a spot alone, `key` names the block of each letter |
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
