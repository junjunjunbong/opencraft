// Original 16x16 textures drawn by code. Nothing here is copied from the game's files.
import { rnd } from './build.js';

export const TILE = 16;
const hex = s => [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];

const WOOD = {
  oak: ['b08d57', '6b5433'], spruce: ['7a5a34', '3f2b17'], birch: ['c8b77d', 'dcdad3'], jungle: ['a87a56', '574519'],
  acacia: ['ad5d32', '676157'], dark_oak: ['4a3019', '3a2a17'], mangrove: ['793631', '544029'], cherry: ['e3b4ac', '37202c'],
  pale_oak: ['e6dcd9', '584d4a'], crimson: ['693149', '5c191d'], warped: ['2c6f6b', '3b3b4e'], bamboo: ['c4ae52', '8b9038'],
};
const STRIPPED = { oak: 'b39157', spruce: '755b36', birch: 'c6b177', jungle: 'ac8655', acacia: 'b05d3c', dark_oak: '493923', mangrove: '783730', cherry: 'd9929a', pale_oak: 'f6eeed', crimson: '8a3a5b', warped: '3a9795', bamboo: 'c2ae4f' };
const DYE = { white: 'e9ecec', orange: 'f07613', magenta: 'bd44b3', light_blue: '3aafd9', yellow: 'f8c527', lime: '70b919', pink: 'ed8dac', gray: '3e4447', light_gray: '8e8e86', cyan: '158991', purple: '792aac', blue: '35399d', brown: '724728', green: '546d1b', red: 'a12722', black: '141519' };
const CONCRETE = { white: 'cfd5d6', orange: 'e06101', magenta: 'a9309f', light_blue: '2489c7', yellow: 'f1af15', lime: '5ea918', pink: 'd6658f', gray: '373a3e', light_gray: '7d7d73', cyan: '157788', purple: '64209c', blue: '2d2f8f', brown: '603c20', green: '495b24', red: '8e2121', black: '080a0f' };
const TERRA = { white: 'd2b2a1', orange: 'a25426', magenta: '96586d', light_blue: '716d8a', yellow: 'ba8523', lime: '687635', pink: 'a24e4f', gray: '3a2a24', light_gray: '876b62', cyan: '575b5b', purple: '764656', blue: '4a3c5b', brown: '4d3324', green: '4c532a', red: '8f3d2f', black: '251710' };
const LEAF = { oak: '4c7a33', spruce: '3a5a3c', birch: '6d9447', jungle: '3f9420', acacia: '6a8f2c', dark_oak: '3c6a28', mangrove: '4d8a2b', cherry: 'efb0cf', azalea: '5f7d30', pale_oak: '757a72' };

// name pattern -> [pattern, colour, option]
const TABLE = {
  stone: ['speckle', '7e7e7e', 0.09], granite: ['speckle', '956756', 0.16], diorite: ['speckle', 'bdbcbd', 0.2], andesite: ['speckle', '888989', 0.13],
  polished_granite: ['tile', '9a6b59'], polished_diorite: ['tile', 'c1c1c3'], polished_andesite: ['tile', '848786'], smooth_stone: ['tile', 'a0a0a0'],
  cobblestone: ['cobble', '808080'], mossy_cobblestone: ['cobble', '7b8069', 'moss'], stone_bricks: ['bricks', '7b7a7b'], mossy_stone_bricks: ['bricks', '757a68', 'moss'],
  cracked_stone_bricks: ['bricks', '777677', 'crack'], chiseled_stone_bricks: ['chiseled', '787878'], bricks: ['smallbricks', '96614f'],
  deepslate: ['strata', '505053'], cobbled_deepslate: ['cobble', '4d4d51'], polished_deepslate: ['tile', '484849'], deepslate_bricks: ['bricks', '474748'],
  cracked_deepslate_bricks: ['bricks', '414142', 'crack'], deepslate_tiles: ['tiles', '373739'], cracked_deepslate_tiles: ['tiles', '353536', 'crack'], chiseled_deepslate: ['chiseled', '373738'],
  tuff: ['speckle', '6d6e67', 0.12], polished_tuff: ['tile', '626964'], tuff_bricks: ['bricks', '636760'], calcite: ['speckle', 'dfe0dc', 0.05], dripstone_block: ['strata', '866c5d'],
  blackstone: ['cobble', '2b252c'], polished_blackstone: ['tile', '363139'], polished_blackstone_bricks: ['bricks', '302b33'], basalt: ['strata', '505156'], smooth_basalt: ['speckle', '48484e', 0.1],
  sandstone: ['sandstone', 'd8cb9b'], smooth_sandstone: ['speckle', 'dfd6aa', 0.04], cut_sandstone: ['tile', 'd9ce9f'], chiseled_sandstone: ['chiseled', 'd8ca9b'],
  red_sandstone: ['sandstone', 'ba631d'], smooth_red_sandstone: ['speckle', 'b5621f', 0.04], cut_red_sandstone: ['tile', 'bd6520'],
  sand: ['speckle', 'dbcfa3', 0.07], red_sand: ['speckle', 'be6621', 0.08], gravel: ['pebbles', '837f7e'], clay: ['speckle', 'a0a6b3', 0.04],
  dirt: ['speckle', '866043', 0.17], coarse_dirt: ['pebbles', '77553b'], rooted_dirt: ['speckle', '906750', 0.17], podzol: ['speckle', '5b3f18', 0.17], mycelium: ['speckle', '6f6265', 0.12],
  mud: ['speckle', '3c393d', 0.1], packed_mud: ['speckle', '8e6b50', 0.08], mud_bricks: ['smallbricks', '89674f'], farmland: ['strata', '51301a'], moss_block: ['speckle', '596e2d', 0.14], moss_carpet: ['speckle', '596e2d', 0.14],
  grass_block: ['speckle', '6f9a4a', 0.15], dirt_path: ['speckle', '947a41', 0.1], snow_block: ['speckle', 'f8fdfd', 0.03], snow: ['speckle', 'f8fdfd', 0.03], ice: ['glass', '91b7fd', 0.6], packed_ice: ['speckle', '8db4fa', 0.05], blue_ice: ['speckle', '74a7fd', 0.05],
  quartz_block: ['tile', 'ece6df'], smooth_quartz: ['speckle', 'ece6df', 0.015], quartz_bricks: ['bricks', 'eae5dd'], quartz_pillar: ['strata', 'ebe6e0'], chiseled_quartz_block: ['chiseled', 'e7e2da'],
  prismarine: ['cobble', '639c97'], prismarine_bricks: ['smallbricks', '63ab9e'], dark_prismarine: ['tiles', '335b4b'], sea_lantern: ['glow', 'c8ddd5'],
  nether_bricks: ['smallbricks', '2c151a'], red_nether_bricks: ['smallbricks', '450709'], netherrack: ['speckle', '612626', 0.2], soul_sand: ['speckle', '513e32', 0.15], soul_soil: ['speckle', '4b392e', 0.12],
  end_stone: ['speckle', 'dbde9e', 0.08], end_stone_bricks: ['bricks', 'dae0a2'], purpur_block: ['tiles', 'a97da9'], purpur_pillar: ['strata', 'ab80ab'], obsidian: ['speckle', '0f0a18', 0.3], bedrock: ['cobble', '555555'],
  terracotta: ['speckle', '985e43', 0.04], glass: ['glass', 'cfe8ee', 0.16], glowstone: ['glow', 'c69a5c'], shroomlight: ['glow', 'f0924a'], magma_block: ['glow', '8e3f1f'], jack_o_lantern: ['pumpkin', 'c57818', 'lit'], carved_pumpkin: ['pumpkin', 'c57818', 'face'], pumpkin: ['pumpkin', 'c57818'], melon: ['strata', '729a1e'],
  ochre_froglight: ['glow', 'fbf5ce'], verdant_froglight: ['glow', 'e5f4e4'], pearlescent_froglight: ['glow', 'f5f0ef'], redstone_lamp: ['tiles', '5f3a1e'],
  copper_block: ['tile', 'c06c50'], exposed_copper: ['tile', 'a17e68'], weathered_copper: ['tile', '6d916b'], oxidized_copper: ['tile', '52a384'], cut_copper: ['tiles', 'bf6a50'], exposed_cut_copper: ['tiles', '9b7a65'], weathered_cut_copper: ['tiles', '6d916b'], oxidized_cut_copper: ['tiles', '4f997e'],
  iron_block: ['strata', 'dcdcdc'], gold_block: ['tile', 'f6d03e'], diamond_block: ['tile', '62ede4'], emerald_block: ['tile', '2acb58'], lapis_block: ['speckle', '1f438c', 0.12], redstone_block: ['tile', 'b01905'], coal_block: ['speckle', '101010', 0.4], netherite_block: ['tile', '433d40'], amethyst_block: ['tile', '8662bf'],
  bookshelf: ['books', 'a98a55'], chiseled_bookshelf: ['books', 'a98a55'], crafting_table: ['craft', '8a5f36'], furnace: ['furnace', '7b7b7b'], blast_furnace: ['furnace', '6e6d6f'], smoker: ['furnace', '6b5a45'], barrel: ['barrel', '86653a'], loom: ['strata', 'a98a63'], cartography_table: ['craft', '5f4630'], fletching_table: ['craft', 'c5b487'], smithing_table: ['craft', '39393f'],
  chest: ['chest', 'a06f2a'], trapped_chest: ['chest', 'a06f2a'], ender_chest: ['chest', '26393b'], hay_block: ['hay', 'b8982c'], sponge: ['pebbles', 'c4c04b'], tnt: ['strata', 'b5432f'], note_block: ['tile', '5a3a28'], jukebox: ['tile', '6a4431'],
  water: ['water', '3f76e4', 0.62], lava: ['glow', 'd45a12'], cobweb: ['glass', 'e6eaeb', 0.3], bone_block: ['strata', 'e0dcc6'], honeycomb_block: ['tiles', 'e5941d'], honey_block: ['glass', 'fbb934', 0.7], slime_block: ['glass', '6fbf5a', 0.7], dried_kelp_block: ['strata', '323a26'],
  anvil: ['speckle', '474747', 0.06], cauldron: ['speckle', '4a494a', 0.08], hopper: ['speckle', '4b4a4b', 0.08], bell: ['speckle', 'f0c93e', 0.08], lectern: ['planks', 'ac8a55'], composter: ['barrel', '7d5a32'], grindstone: ['speckle', '8d8d8d', 0.08], stonecutter: ['tile', '7a7675'], enchanting_table: ['tile', '7d2a34'], brewing_stand: ['speckle', '7a6551', 0.12], beacon: ['glass', '76ddd6', 0.8],
  iron_bars: ['metal', '888b88'], iron_door: ['metal', 'c2c1c1'], iron_trapdoor: ['metal', 'cac9c9'], chain: ['metal', '3a4154'], ladder: ['ladder', '8a6b3e'], lantern: ['lantern', 'ffb84d'], soul_lantern: ['lantern', '6fe0e6'], torch: ['torch', 'ffd36b'], wall_torch: ['torch', 'ffd36b'], soul_torch: ['torch', '7ff0f4'], soul_wall_torch: ['torch', '7ff0f4'], end_rod: ['glow', 'f2ece4'], campfire: ['ember', '6b5433'], soul_campfire: ['ember', '6b5433'],
  flower_pot: ['speckle', '7c4535', 0.05], decorated_pot: ['speckle', '8e4a3a', 0.05], vine: ['leaves', '3f7a24'], lily_pad: ['speckle', '208030', 0.1], cactus: ['strata', '587f2d'], sugar_cane: ['stalk', '94c065'], bamboo: ['stalk', '6d9632'], brown_mushroom_block: ['speckle', '956f51', 0.06], red_mushroom_block: ['speckle', 'c82e2d', 0.08], mushroom_stem: ['speckle', 'cbc4b9', 0.04],
  short_grass: ['blades', '6f9a4a'], fern: ['blades', '5f9440'], tall_grass: ['blades', '6f9a4a'], large_fern: ['blades', '5f9440'], dead_bush: ['blades', '946428'], wheat: ['blades', 'c9ab4a'], seagrass: ['blades', '2f7a1f'],
  poppy: ['flower', 'e02f24'], dandelion: ['flower', 'ffd83d'], oxeye_daisy: ['flower', 'f4f4f0'], cornflower: ['flower', '4a6fe0'], azure_bluet: ['flower', 'e8efe0'], allium: ['flower', 'b878e0'], blue_orchid: ['flower', '2ab2f0'], lily_of_the_valley: ['flower', 'fafafa'], red_tulip: ['flower', 'd8341f'], orange_tulip: ['flower', 'ee8a2a'], white_tulip: ['flower', 'f0f0f0'], pink_tulip: ['flower', 'eab6d6'], wither_rose: ['flower', '22201a'], torchflower: ['flower', 'f08a24'],
  rose_bush: ['bush', 'd8301f'], peony: ['bush', 'e6b0dc'], lilac: ['bush', 'c49acb'], sunflower: ['bush', 'f6c82a'], sweet_berry_bush: ['bush', 'a01f24'], azalea: ['leaves', '64802f'], flowering_azalea: ['leaves', '8a7a55'], pink_petals: ['flower', 'f3b8d6'], red_mushroom: ['flower', 'd8302a'], brown_mushroom: ['flower', '9a7455'],
};

const cacheT = new Map();
/** Which texture a block shows on a face ("top", "bottom" or "side"). */
export function tileFor(rec, face) {
  const k = `${rec.name}|${face}|${rec.props.axis || ''}|${rec.props.lit || ''}|${rec.props.half || ''}|${rec.props.part || ''}`;
  let t = cacheT.get(k);
  if (!t) { t = resolve(rec, face); cacheT.set(k, t); }
  return t;
}

function resolve(rec, face) {
  const n = rec.name;
  if (n === 'grass_block' && face !== 'top') return face === 'side' ? ['grass_side', '866043', 0] : TABLE.dirt;
  if (n === 'podzol' && face !== 'top') return TABLE.dirt;
  if (n === 'dirt_path' && face !== 'top') return TABLE.dirt;
  if (n === 'redstone_lamp' && rec.props.lit === 'true') return ['glow', 'e0a860', 0];
  if (/^(tall_grass|large_fern)$/.test(n)) return [rec.props.half === 'upper' ? 'blades' : 'bladesfull', TABLE[n][1], 0];
  if (/^(rose_bush|peony|lilac|sunflower)$/.test(n) && rec.props.half === 'lower') return ['bladesfull', '4d8a2b', 0];
  if (['furnace', 'blast_furnace', 'smoker'].includes(n) && face !== 'front') return ['tile', TABLE[n][1], 0];
  if (['carved_pumpkin', 'jack_o_lantern'].includes(n) && face !== 'front') return TABLE.pumpkin;
  if (n === 'bookshelf' && face !== 'side' && face !== 'front') return ['planks', WOOD.oak[0], 0];
  if (n === 'barrel' && (face === 'top' || face === 'front')) return ['barreltop', '7a5a34', 0];
  if (n === 'hay_block' && face === 'top') return ['rings', 'a68b0d', 'b8982c'];
  if (TABLE[n]) return [TABLE[n][0], TABLE[n][1], TABLE[n][2] ?? 0];

  let m;
  if ((m = /^(stripped_)?(.+)_(log|wood|stem|hyphae|block)$/.exec(n)) && WOOD[m[2]] && (m[3] !== 'block' || m[2] === 'bamboo')) {
    const inner = STRIPPED[m[2]], bark = m[1] ? inner : WOOD[m[2]][1];
    if (face === 'top' && /log|stem|block/.test(m[3])) return ['rings', inner, bark];
    return [m[1] ? 'grain' : m[2] === 'birch' ? 'birchbark' : 'bark', bark, 0];
  }
  if ((m = /^(.+)_leaves$/.exec(n))) return ['leaves', LEAF[m[1]] || (n.includes('azalea') ? LEAF.azalea : LEAF.oak), 0];
  for (const w of Object.keys(WOOD).sort((a, b) => b.length - a.length)) if (n.startsWith(w + '_')) {
    if (n.endsWith('_door')) return ['door', WOOD[w][0], rec.props.half === 'upper' ? 1 : 0];
    if (n.endsWith('_trapdoor')) return ['trapdoor', WOOD[w][0], 0];
    if (n.endsWith('_sapling') || n.endsWith('_propagule')) return ['blades', LEAF[w] || LEAF.oak, 0];
    return ['planks', WOOD[w][0], 0];
  }
  for (const c of Object.keys(DYE).sort((a, b) => b.length - a.length)) if (n.startsWith(c + '_')) {
    const rest = n.slice(c.length + 1);
    if (rest === 'terracotta') return ['speckle', TERRA[c], 0.03];
    if (rest === 'glazed_terracotta') return ['chiseled', DYE[c], 0];
    if (rest === 'concrete') return ['speckle', CONCRETE[c], 0.012];
    if (rest === 'concrete_powder') return ['speckle', DYE[c], 0.07];
    if (/^stained_glass/.test(rest)) return ['glass', DYE[c], 0.5];
    if (rest === 'bed') return ['bed', DYE[c], rec.props.part === 'head' ? 1 : 0];
    if (rest === 'candle') return ['speckle', DYE[c], 0.05];
    return ['wool', DYE[c], 0];
  }
  // Shapes made from a base block: stone_brick_stairs -> stone_bricks.
  const base = n.replace(/^waxed_/, '').replace(/^infested_/, '').replace(/^potted_.+/, 'flower_pot').replace(/_(stairs|slab|wall|fence_gate|fence|button|pressure_plate|pane|carpet|trapdoor|door|bulb|grate)$/, '');
  for (const b of [base, base + 's', base + '_block', base + '_bricks']) if (TABLE[b]) return [TABLE[b][0], TABLE[b][1], TABLE[b][2] ?? 0];
  if (/_ore$/.test(n)) return ['pebbles', n.includes('deepslate') ? '5a5a60' : '82807e', 0];
  const words = n.split('_').map(w => DYE[w]).filter(Boolean);
  const h = [...n].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return ['speckle', words[0] || ((h % 90 + 90) * 65793).toString(16).padStart(6, '0'), 0.1];
}

export const isCutout = t => ['leaves', 'blades', 'bladesfull', 'flower', 'bush', 'ladder', 'metal', 'stalk', 'torch'].includes(t[0]);
export const alphaOf = t => (t[0] === 'glass' || t[0] === 'water' ? t[2] : 1);
export const glows = t => ['glow', 'lantern', 'torch', 'ember'].includes(t[0]) || t[2] === 'lit';

/** Draw one texture as 16x16 RGBA. */
export function draw([kind, colour, opt]) {
  const px = new Uint8Array(TILE * TILE * 4), base = hex(colour), seed = [...(kind + colour)].reduce((a, c) => (a * 33 + c.charCodeAt(0)) | 0, 5);
  // Clear pixels still carry the colour, so they do not blend to black when seen from afar.
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) px[i + k] = base[k];
  const n = (x, y, s = 0) => rnd(x, y, s, seed) - 0.5;
  const set = (x, y, f, c = base, a = 255) => {
    if (x < 0 || y < 0 || x > 15 || y > 15) return;
    const i = (y * TILE + x) * 4;
    for (let k = 0; k < 3; k++) px[i + k] = Math.max(0, Math.min(255, Math.round(c[k] * f)));
    px[i + 3] = a;
  };
  const all = fn => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) fn(x, y); };
  const soft = (x, y, s = 1) => n(x, y) * 0.6 * s + n(x >> 1, y >> 1, 1) * 0.6 * s;
  const moss = hex('5d7a34');

  // Rows of bricks: h = row height, w = brick width.
  const bricks = (h, w, joint = 0.72, light = 1.1) => all((x, y) => {
    const row = Math.floor(y / h), X = (x + (row % 2) * (w >> 1)) % 16, inY = y % h, inX = X % w, id = n(Math.floor(X / w), row, 5);
    let f = 1 + id * 0.14 + n(x, y) * 0.09;
    if (inY === h - 1 || inX === w - 1) f = joint + n(x, y) * 0.06;
    else if (inY === 0) f *= light;
    else if (inY === h - 2) f *= 0.93;
    let c = base;
    if (opt === 'moss' && n(x >> 1, y >> 1, 9) + n(x, y, 8) * 0.5 > 0.18) { c = moss; f = 1 + n(x, y) * 0.3; }
    if (opt === 'crack' && Math.abs(((x * 7 + (y >> 1) * 5 + (y >> 2) * 3) % 17) - 8) < 1 && n(x >> 2, y >> 2, 4) > -0.1) f *= 0.72;
    set(x, y, f, c);
  });

  switch (kind) {
    case 'speckle': all((x, y) => set(x, y, 1 + soft(x, y) * 1.7 * (opt || 0.1))); break;
    case 'tile': all((x, y) => { const e = x === 0 || y === 0 ? 1.1 : x === 15 || y === 15 ? 0.82 : 1; set(x, y, e + n(x, y) * 0.05); }); break;
    case 'tiles': all((x, y) => {
      const X = x % 8, Y = y % 8, id = n(x >> 3, y >> 3, 3);
      let f = 1 + id * 0.16 + n(x, y) * 0.08;
      if (X === 7 || Y === 7) f = 0.68; else if (X === 0 || Y === 0) f *= 1.14;
      if (opt === 'crack' && (x + (y >> 1)) % 9 === 0) f *= 0.75;
      set(x, y, f);
    }); break;
    case 'bricks': bricks(8, 16); break;
    case 'smallbricks': bricks(4, 8, 1.25, 1.08); break;
    case 'cobble': case 'pebbles': {
      const count = kind === 'cobble' ? 13 : 26, pts = Array.from({ length: count }, (_, i) => [rnd(i, 1, 0, seed) * 16, rnd(i, 2, 0, seed) * 16, rnd(i, 3, 0, seed) - 0.5]);
      all((x, y) => {
        let a = 99, b = 99, id = 0;
        for (const [px0, py0, v] of pts) for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) {
          const d = Math.hypot(x + 0.5 - px0 - ox, y + 0.5 - py0 - oy);
          if (d < a) { b = a; a = d; id = v; } else if (d < b) b = d;
        }
        const edge = b - a;
        let f = 1 + id * 0.3 + n(x, y) * 0.1 + (edge > 2.4 ? 0.06 : 0);
        if (edge < (kind === 'cobble' ? 0.95 : 0.6)) f *= 0.68;
        let c = base;
        if (opt === 'moss' && n(x >> 1, y >> 1, 9) + n(x, y, 8) * 0.5 > 0.12) { c = moss; f = 1 + n(x, y) * 0.3; }
        set(x, y, f, c);
      });
      break;
    }
    case 'strata': all((x, y) => set(x, y, 1 + n(0, y, 2) * 0.16 + n(x >> 2, y, 3) * 0.1 + n(x, y) * 0.07)); break;
    case 'sandstone': all((x, y) => set(x, y, (y < 3 ? 1.05 : y === 3 || y === 12 ? 0.88 : 1) + n(x >> 1, y, 2) * 0.07 + n(x, y) * 0.04)); break;
    case 'chiseled': all((x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); set(x, y, (d > 7 ? 0.82 : d > 6 ? 1.1 : d > 4 && d < 5 ? 0.74 : d > 2 && d < 3 ? 0.84 : 1.02) + n(x, y) * 0.06); }); break;
    case 'planks': all((x, y) => {
      const row = y >> 2, cut = [11, 3, 14, 6][row];
      let f = 1 + n(row, 0, 6) * 0.1 + n(x >> 2, y, 2) * 0.13 + n(x, y) * 0.04;
      if (y % 4 === 3) f *= 0.74; else if (x === cut) f *= 0.8; else if (y % 4 === 0) f *= 1.05;
      set(x, y, f);
    }); break;
    case 'grain': all((x, y) => set(x, y, 1 + n(x, y >> 2, 2) * 0.16 + n(x, 0, 3) * 0.14 + (x === 0 || x === 15 ? -0.12 : 0))); break;
    case 'bark': all((x, y) => { const g = n(x + Math.round(n(0, y >> 2, 4) * 2), y >> 2, 2); set(x, y, 1 + g * 0.55 + n(x, y) * 0.12); }); break;
    case 'birchbark': all((x, y) => { const m = n(x >> 2, y, 5) > 0.34; set(x, y, m ? 1 : 1 + n(x, y) * 0.07, m ? hex('4a4844') : base); }); break;
    case 'rings': { const bark = hex(opt); all((x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); set(x, y, d > 7 ? 1 + n(x, y) * 0.2 : 1.03 + ((Math.floor(d) % 2) ? -0.12 : 0.03) + n(x, y) * 0.06, d > 7 ? bark : base); }); break; }
    case 'leaves': all((x, y) => { const v = n(x, y) + n(x >> 1, y >> 1, 1) * 0.9; set(x, y, 0.92 + v * 0.55, base, v < -0.52 ? 0 : 255); }); break;
    case 'wool': all((x, y) => set(x, y, 1 + (((x + (y >> 1) * 2) % 4 < 2) ? 0.035 : -0.035) + n(x, y) * 0.07)); break;
    case 'grass_side': { const g = hex('6f9a4a'); all((x, y) => { const e = 3 + Math.round(n(x, 0, 3) * 2.4); y < e ? set(x, y, 0.95 + soft(x, y) * 0.3, g) : set(x, y, 1 + soft(x, y) * 0.3); }); break; }
    case 'glass': all((x, y) => { const e = x === 0 || y === 0 || x === 15 || y === 15, s = (x + y === 9 || x + y === 10) && x > 1 && y > 1 && x < 8; set(x, y, e ? 0.92 : s ? 1.25 : 1, base, e ? 235 : s ? Math.min(255, (opt + 0.35) * 255) : opt * 255); }); break;
    case 'water': all((x, y) => set(x, y, 1 + n(x >> 2, y, 2) * 0.12, base, opt * 255)); break;
    case 'glow': all((x, y) => { const d = Math.hypot(x - 7.5, y - 7.5) / 10; set(x, y, 1.28 - d * 0.35 + n(x >> 1, y >> 1, 2) * 0.28); }); break;
    case 'books': all((x, y) => {
      const shelf = y === 0 || y === 7 || y === 8 || y === 15 || x === 0 || x === 15;
      if (shelf) return set(x, y, 0.95 + n(x, y) * 0.08);
      const i = Math.floor(x / 2) + (y > 7 ? 9 : 0), c = [hex('8c3a32'), hex('3d5a8a'), hex('4f7a3c'), hex('8a6a34'), hex('6a4580')][Math.floor(rnd(i, 1, 0, seed) * 5)], top = (y > 7 ? 9 : 1) + (rnd(i, 2, 0, seed) > 0.6 ? 1 : 0);
      set(x, y, y < top ? 0.3 : x % 2 ? 0.8 : 1.1, y < top ? [40, 28, 16] : c);
    }); break;
    case 'craft': all((x, y) => { const e = x < 1 || y < 1 || x > 14 || y > 14, g = x % 5 === 0 || y % 5 === 0; set(x, y, (e ? 0.7 : g ? 0.82 : 1.08) + n(x, y) * 0.07); }); break;
    case 'furnace': all((x, y) => { const hole = x > 3 && x < 12 && ((y > 8 && y < 14) || (y > 2 && y < 5)); set(x, y, hole ? 0.24 : (x === 0 || y === 0 || x === 15 || y === 15 ? 0.8 : 1) + n(x, y) * 0.1); }); break;
    case 'barrel': all((x, y) => { const band = y === 2 || y === 3 || y === 12 || y === 13; set(x, y, band ? 0.55 : (x % 4 === 3 ? 0.76 : 1) + n(x, y >> 2, 1) * 0.1); }); break;
    case 'barreltop': all((x, y) => { const e = x < 2 || y < 2 || x > 13 || y > 13; set(x, y, e ? 0.72 : (y % 4 === 3 ? 0.78 : 1.02) + n(x >> 2, y, 1) * 0.1); }); break;
    case 'chest': all((x, y) => { const e = x === 0 || y === 0 || x === 15 || y === 15 || y === 5, lock = x > 6 && x < 9 && y > 3 && y < 8; set(x, y, lock ? 1 : e ? 0.5 : 1 + n(x >> 2, y, 2) * 0.12, lock ? hex('b9b9b9') : base); }); break;
    case 'hay': all((x, y) => { const s = y === 4 || y === 5 || y === 11 || y === 12; set(x, y, 1 + n(x, y >> 2, 1) * 0.35, s && x % 5 !== 0 ? hex('8a4a22') : base); }); break;
    case 'pumpkin': all((x, y) => {
      const face = opt && ((y > 4 && y < 8 && ((x > 2 && x < 6) || (x > 9 && x < 13))) || (y > 9 && y < 13 && x > 2 && x < 13 && !(y === 10 && x % 4 === 0)));
      face ? set(x, y, 1, opt === 'lit' ? hex('ffd75e') : hex('4a2a0c')) : set(x, y, (x % 5 === 0 ? 0.82 : 1) + n(x, y) * 0.08);
    }); break;
    case 'bed': all((x, y) => (opt && y < 7 ? set(x, y, 1 + n(x, y) * 0.05, hex('ece8e2')) : set(x, y, 1 + n(x, y) * 0.08))); break;
    case 'door': all((x, y) => {
      const e = x === 0 || x === 15, rail = opt ? y === 0 || y === 1 || y === 15 : y === 0 || y > 13, mid = x === 7 || x === 8, win = opt && y > 2 && y < 11 && x > 2 && x < 13 && !mid && y !== 6;
      win ? set(x, y, 1, hex('9fc4cf')) : set(x, y, (e || rail ? 0.72 : mid ? 0.84 : 1.03) + n(x >> 2, y, 1) * 0.1);
      if (!opt && y > 1 && y < 4 && x > 11 && x < 14) set(x, y, 1, hex('d0cbb5'));
    }); break;
    case 'trapdoor': all((x, y) => { const e = x < 2 || y < 2 || x > 13 || y > 13; set(x, y, (e ? 0.8 : y % 4 === 3 ? 0.68 : 1.02) + n(x >> 2, y, 1) * 0.1); }); break;
    case 'ladder': all((x, y) => { const r = x === 2 || x === 3 || x === 12 || x === 13, s = y % 4 === 1 || y % 4 === 2; set(x, y, (r ? 1.05 : 0.88) + n(x, y) * 0.08, base, r || s ? 255 : 0); }); break;
    case 'metal': all((x, y) => { const on = x % 4 < 2 || y === 0 || y === 15 || y === 8; set(x, y, (x % 4 === 0 ? 1.1 : 0.85) + n(x, y) * 0.06, base, on ? 255 : 0); }); break;
    case 'lantern': all((x, y) => { const f = x % 5 === 0 || y < 2 || y > 13; set(x, y, f ? 1 : 1.1 - Math.abs(y - 8) * 0.03, f ? hex('3a4154') : base); }); break;
    case 'torch': all((x, y) => set(x, y, 1, y < 3 ? base : hex('7a5a34'), 255)); break;
    case 'ember': all((x, y) => { const hot = n(x >> 1, y >> 1, 3) > 0.12; set(x, y, hot ? 1 : 0.75 + n(x, y) * 0.2, hot ? hex('ff9a3c') : base); }); break;
    case 'stalk': all((x, y) => { const on = x % 6 > 0 && x % 6 < 4; set(x, y, y % 5 === 0 ? 0.75 : 1 + n(x, y) * 0.12, base, on ? 255 : 0); }); break;
    case 'blades': case 'bladesfull': for (let i = 0; i < 9; i++) {
      const x0 = 1 + Math.floor(rnd(i, 1, 0, seed) * 14), h = kind === 'blades' ? 6 + rnd(i, 2, 0, seed) * 9 : 16, lean = (rnd(i, 3, 0, seed) - 0.5) * 5;
      for (let j = 0; j < h; j++) set(Math.round(x0 + lean * (j / h) ** 2), 15 - j, 0.72 + (j / h) * 0.42);
    } break;
    case 'flower': {
      const green = hex('4d8a2b');
      for (let j = 0; j < 9; j++) set(7 + (j > 4 ? 1 : 0), 15 - j, 0.8 + j * 0.03, green);
      set(6, 13, 1, green); set(5, 12, 1.1, green); set(9, 12, 1, green); set(10, 11, 1.1, green);
      for (let y = 3; y < 8; y++) for (let x = 5; x < 11; x++) if (Math.hypot(x - 7.6, y - 5) < 2.7) set(x, y, 1.06 - Math.hypot(x - 7, y - 4.4) * 0.07);
      const mid = colour === 'f4f4f0' || colour === 'e8efe0' ? hex('f2c62e') : base.map(v => v * 0.6);
      set(7, 5, 1, mid); set(8, 5, 1, mid);
      break;
    }
    case 'bush': { const green = hex('4d8a2b'); all((x, y) => { const v = n(x, y) + n(x >> 1, y >> 1, 1); if (Math.hypot(x - 7.5, (y - 9) * 0.9) < 7.5 && v > -0.4) set(x, y, 0.95 + v * 0.3, n(x >> 1, y >> 1, 7) > 0.2 ? base : green); }); break; }
    default: all((x, y) => set(x, y, 1));
  }
  return px;
}

/** All textures used by a build, packed into one image. */
export class Atlas {
  constructor() { this.index = new Map(); this.tiles = []; }
  id(t) {
    const k = t.join('|');
    let i = this.index.get(k);
    if (i === undefined) { i = this.tiles.length; this.tiles.push({ spec: t, px: draw(t), cutout: isCutout(t), alpha: alphaOf(t), glow: glows(t) }); this.index.set(k, i); }
    return i;
  }
}
