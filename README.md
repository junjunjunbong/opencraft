<div align="center">

<img src="docs/images/banner.png" width="100%" alt="OpenCraft, written in blocks on a floating island">

### Pictures and words in. Minecraft builds out.

**Turn a sentence, a blueprint or a screenshot into a Minecraft build you can take apart, simulate and follow block by block.**

![Minecraft Java 1.21.4](https://img.shields.io/badge/Minecraft%20Java-1.21.4-5b8c3e)
![Node 22.13+](https://img.shields.io/badge/Node-22.13%2B-339933)
![MCP server](https://img.shields.io/badge/MCP-server-6b4a31)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Quick start](#quick-start) · [Features](#features) · [How it works](#how-it-reads-a-picture) · [Supported AI](#supported-ai) · [Accuracy](#accuracy-and-limits)

English · [한국어](README.ko.md)

<img src="docs/images/build.gif" width="640" alt="An inn going up step by step in OpenCraft, then turning around">

</div>

OpenCraft is a desktop web app and an [MCP](https://modelcontextprotocol.io) server that run on your own computer. The AI you already use does the designing. OpenCraft measures the picture, draws the result, counts the materials and writes files for the game.

> [!NOTE]
> Early version. See [what is not proven yet](#accuracy-and-limits).

## One picture in, a full building out

| Picture given to the AI | What it built, same angle | The same build from another side |
| :---: | :---: | :---: |
| <img src="docs/images/farmhouse-photo.png" alt="Picture of a farmhouse with a red roof"> | <img src="docs/images/farmhouse-build.png" alt="The rebuilt farmhouse from the same angle"> | <img src="docs/images/farmhouse-other.png" alt="The rebuilt farmhouse from its hidden left side"> |
| <img src="docs/images/modern-photo.png" alt="Picture of a modern two-storey house"> | <img src="docs/images/modern-build.png" alt="The rebuilt modern house from the same angle"> | <img src="docs/images/modern-other.png" alt="The rebuilt modern house from another side"> |

Built from the left picture alone, with Grok only pointing at the walls. The pictures are test scenes drawn by OpenCraft's own renderer, so the right answer is known and the result can be scored.

## Features

- **Build from a picture.** Paste a capture and get the same building in 3D, then lay it over the picture to check it.
- **Build from words.** Describe it, then keep changing it in conversation. Every version is kept.
- **Take it apart.** Go through it floor by floor, pull the layers apart, or follow it step by step with the materials for each step.
- **Survival and creative.** In survival, OpenCraft works out how far your resources reach, what to craft in which order and what to gather. It can also swap in blocks you do own.
- **Your inventory.** Shown the way the game shows it. Type it in, read it from a screenshot, or link a Java world and keep it in step.
- **Into the game.** Export to Litematica, WorldEdit or a data pack, or install straight into a world.

| Survival: missing blocks fade out | Layers pulled apart |
| :---: | :---: |
| <img src="docs/images/survival.jpg" alt="Survival view with an inventory and a list of missing materials"> | <img src="docs/images/layers.jpg" alt="An inn with its layers pulled apart"> |

## Quick start

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
git clone https://github.com/junjunjunbong/opencraft.git
cd opencraft
npm install
npm start
```

Your browser opens http://localhost:4180 with two example builds. Click **Connect an AI**, pick one, and type or paste what you want built. The app is in English, with Korean one click away.

### Use it from Claude Code, Codex or another AI tool

OpenCraft is also an MCP server. Connect it once, then just ask.

<div align="center">
<img src="docs/images/mcp.gif" width="820" alt="A terminal connects OpenCraft to Claude Code, asks for a stone watchtower, and the tower goes up in the viewer">

<sub>A real Claude Code session, shortened. The whole tower took 44 seconds.</sub>
</div>

**1. Connect it.** Run the line for your tool once, inside the `opencraft` folder:

```bash
claude mcp add --scope user opencraft -- node "$PWD/src/server.js"
```

```bash
codex mcp add opencraft -- node "$PWD/src/server.js"
```

For Grok Build and other MCP clients, `node bin/opencraft.js connect` prints what to use.

**2. Ask.** Start `claude` or `codex` in any folder and say what you want:

> Build a small stone watchtower with OpenCraft

**3. Watch.** Open the link it gives you. The build appears there and changes as you keep talking, for example *"make the roof steeper"* or *"what do I still need to gather?"*

To rebuild a picture, give the path of the file: *"Rebuild the house in ~/Pictures/house.png with OpenCraft"*.

<details>
<summary>All 18 tools</summary>

| Tool | What it does |
| --- | --- |
| `guide` | How to design a good build |
| `create_build`, `edit_build` | Make a build, or change parts of it as a new version |
| `look`, `read_layer`, `get_spec`, `list_builds` | Check a build in pictures, one layer at a time, or as data |
| `look_at_picture`, `measure_picture`, `compare_picture` | Zoom into a picture, measure it, and lay the build over it |
| `find_blocks` | Search the block list |
| `get_player`, `set_player`, `read_inventory_picture` | Game mode and what the player owns |
| `check_resources`, `fit_to_resources` | What is missing in survival, and swaps that fit |
| `export_build`, `place_in_world` | Files for the game, or straight into a world |

</details>

## Supported AI

| How | Which |
| --- | --- |
| Tools you have installed | Grok Build (recommended), Claude Code, Codex |
| API keys | xAI, Claude, OpenAI, Gemini, OpenRouter |
| On your computer | Ollama, LM Studio, any OpenAI-compatible server |

Installed tools run as they are, with your own sign-in. OpenCraft never sees or stores that sign-in. API keys are saved only on your computer, in `~/.opencraft`. Pictures and text go to the AI you pick and nowhere else.

## How it reads a picture

Every edge in Minecraft runs in one of three directions. OpenCraft uses that to measure pixels instead of trusting the AI's eye.

1. **Camera.** The directions in which straight lines meet give the camera's angle and field of view.
2. **Scale.** The repeating block edges on a wall tell how many blocks wide and high it is.
3. **Shape.** Each wall is flattened and read block by block. This runs eight times at once with slightly different corners, because nobody points exactly, and the best result wins. Depth and roof shape are found by trying candidates and keeping the one that matches the picture best.
4. **Details.** Chimneys, doors, small windows and railings are put on one at a time and kept only when the picture looks more like the build with them. The land gets its paths, terraces and pools.
5. **The AI** only points at the walls to begin with, and at the end corrects what is left. The first version is there 10 to 20 seconds after its first answer.

## Accuracy and limits

The first version, before any AI corrects it, scored against the known answer:

| Picture | Blocks in the right place | Door |
| --- | ---: | --- |
| Farmhouse and modern house, pointed at in 18 slightly different ways | 97 to 100% | right in all 18 |
| The same two with sunset, dusk, glare, fog, heavy compression, or the hotbar and hand in view | 88 to 100% | right in 10 of 14, in fog the wrong wood |
| Cut out of a larger picture | 90 and 98% | right |
| Field of view turned up to 90 | 97 and 60% | right |
| House with two extensions, house with a tower | 92 and 100% | right |
| L-shaped house | 82% | right |
| Inn with a round tower, castle with four towers | 23 and 23% | wrong; the castle has none |
| House mostly hidden behind trees | 24 and 19% | not found |

"Blocks in the right place" is the overlap of all outer blocks, hidden sides included, whatever their material. Of these, the modern house in plain daylight gets all materials right, the farmhouse about three in four: its cobblestone is read as stone bricks. These pictures were used while tuning, so expect less from others. On 16 random houses that were not, the main building was exactly right in 15 and off by two blocks in depth in one. On 24 more, the door was right in 23, and 76% of the window blocks in view were found.

Most of the wait is the AI thinking: four runs with Grok took between one and a half and six minutes from picture to answer.

Not proven yet:

- **Real game screenshots.** All of the above were drawn by OpenCraft. Shaders and resource packs may lower the scores.
- **Small annexes.** On the 16 houses 3 of 9 attached parts were exactly right. Four of the others were almost out of sight; the rest were a block or two off. When a draft does not match the picture, the AI is told to point again.
- **Block names in fog.** The shape is right, but pale colours are easily mistaken.
- **Hidden sides** are a guess. No single picture shows them.
- **Loading exports in the game.** The files are checked by tests, not yet in a running copy of Minecraft.
- **API key connections** are tested against stand-in servers, not live accounts.

## Development

```bash
npm test
```

| Path | What is there |
| --- | --- |
| `src/camera.js`, `src/walls.js`, `src/volumes.js` | Reading a picture: camera, wall blocks, depth and roofs |
| `src/build.js`, `src/render.js` | Turning a design into blocks, and drawing it without a browser |
| `src/survival.js`, `src/items.js` | Resources, crafting and substitutions |
| `src/tools.js`, `src/guide.md` | The MCP tools and what the AI is taught |
| `src/agent/` | Connections to each AI |
| `viewer/` | The app's screens |

See [CONTRIBUTING.md](CONTRIBUTING.md) before sending a change.

## Credits

Block data comes from [minecraft-data](https://github.com/PrismarineJS/minecraft-data), recipes and tags from [mcmeta](https://github.com/misode/mcmeta). The 3D view uses [three.js](https://threejs.org). Block textures are drawn by code; no game textures are included.

## License

[MIT](LICENSE). Minecraft itself, its name and its data belong to Mojang and Microsoft.

---

NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.
