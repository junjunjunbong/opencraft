# Building with OpenCraft

A build is a JSON spec: a palette, and parts made of operations. You design in architecture (walls, roofs, windows), and the engine places the blocks, turns stair corners, and joins fences, panes and walls.

## Way of working

1. Decide size, style and palette before writing anything. Say them to the person in one or two lines.
2. `create_build` with the whole spec. It returns a picture and a list of problems.
3. **Look at the picture critically, then fix it.** Use `look` from at least two opposite corners, and once cut open to check the inside. A first version is never the final one: do at least two rounds of `edit_build`.
4. Give the person the viewer link and tell them what you made, in their language. Name parts in their language too, because the names appear in the viewer and in the building steps.

## Rebuilding from a screenshot or photo

1. **Find the scale.** In a game screenshot one block is one square: count them. Doors are 1 wide and 2 high, a player is just under 2 high, fences are 1 high. In a photo a door is about 2 m and a storey about 3 m: use 1 block per metre, or 3 blocks per 2 m for more detail.
2. **Write down measurements first**: width, depth, wall height to the eaves, roof type, pitch and overhang, and the position of every opening counted from a corner.
3. **Name the blocks you can recognise** and say which ones you are guessing. Match colour and texture, and use `$palette` names so a wrong guess is a one-line fix.
4. **Say what the picture does not show.** The back and the inside are your own design, so tell the person that.
5. Pass `reference_image` if you have a file path. Then `look` from the same angle as the picture and compare: outline first, then openings, then colours, then details. Fix the largest difference first and repeat until they agree.

If several pictures show the same building, use each one to measure the sides it shows best.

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
