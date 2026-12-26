// Items: what a block costs to place, how things are made, and how a player collects them.
import { block, catalog } from './blocks.js';

let IT = null;
export function initItems(json) { IT = json; costs = null; }
export const itemData = () => IT;
export const stackSize = item => IT?.stack[item] ?? 64;
export const isItem = name => IT.items.includes(name);
/** Tools, food and other things that are real but never part of a build. */
export const isOther = name => IT.others.includes(name);

// Blocks whose item has another name. Everything else is placed with an item of the same name.
const PLACED_WITH = {
  redstone_wire: 'redstone', tripwire: 'string', cocoa: 'cocoa_beans', wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato', beetroots: 'beetroot_seeds',
  sweet_berry_bush: 'sweet_berries', cave_vines: 'glow_berries', cave_vines_plant: 'glow_berries', kelp_plant: 'kelp', twisting_vines_plant: 'twisting_vines', weeping_vines_plant: 'weeping_vines',
  bamboo_sapling: 'bamboo', pitcher_crop: 'pitcher_pod', torchflower_crop: 'torchflower_seeds', melon_stem: 'melon_seeds', attached_melon_stem: 'melon_seeds', pumpkin_stem: 'pumpkin_seeds', attached_pumpkin_stem: 'pumpkin_seeds',
  tall_seagrass: 'seagrass', water: 'water_bucket', lava: 'lava_bucket', powder_snow: 'powder_snow_bucket', water_cauldron: 'cauldron', lava_cauldron: 'cauldron', powder_snow_cauldron: 'cauldron',
  dirt_path: 'dirt', farmland: 'dirt', candle_cake: 'cake', chorus_plant: 'chorus_flower', frosted_ice: 'ice',
};
const NOTHING = /^(air|cave_air|void_air|piston_head|moving_piston|big_dripleaf_stem|bubble_column|fire|soul_fire|nether_portal|end_portal|end_gateway)$/;
const COUNTED = ['candles', 'pickles', 'eggs', 'flower_amount', 'segment_amount'];

/** Items a player needs to place one block, as [item, count] pairs. Second halves of doors and beds cost nothing. */
export function itemsFor(r) {
  const n = r.name, p = r.props;
  if (NOTHING.test(n) || (p.half === 'upper' && /_door$|^(tall_|large_fern|rose_bush|peony|lilac|sunflower|pitcher_plant|small_dripleaf)/.test(n)) || p.part === 'head') return [];
  if (n.startsWith('potted_')) return [['flower_pot', 1], [n.slice(7).replace(/_bush$/, m => (/azalea/.test(n) ? '' : m)), 1]];
  if (/^.+_candle_cake$/.test(n)) return [['cake', 1], [n.replace('_cake', ''), 1]];
  const item = PLACED_WITH[n] || n.replace(/_wall_(?=torch$|sign$|banner$|hanging_sign$|head$|skull$|fan$)/, '_').replace(/^wall_torch$/, 'torch');
  let count = 1;
  if (p.type === 'double' && n.endsWith('_slab')) count = 2;
  else if (n === 'snow') count = +p.layers;
  else for (const k of COUNTED) if (p[k]) count = +p[k];
  return [[item, count]];
}

/** Buckets are carried along and used again, so a pool costs one bucket and not one per block. */
export const isReusable = item => item.endsWith('_bucket');

/** Items for a set of cells (indices), or for every cell a filter accepts. Most used first. */
export function materials(b, cells = () => true) {
  const m = new Map(), recs = b.palette.map(block).map(itemsFor);
  const take = i => { for (const [item, n] of recs[b.blocks[i]] || []) m.set(item, isReusable(item) ? 1 : (m.get(item) || 0) + n); };
  if (typeof cells === 'function') { for (let i = 0; i < b.blocks.length; i++) if (b.blocks[i] && cells(i)) take(i); } else for (const i of cells) take(i);
  return [...m].map(([name, count]) => ({ name, count })).sort((a, z) => z.count - a.count || a.name.localeCompare(z.name));
}

/** "silk", "shears" or "no" (cannot be had in survival) when an item needs more than breaking a block. */
export const collect = item => IT.get[item] || '';
export const recipesOf = item => IT.recipes[item] || [];
export const alternatives = need => need.split('|').flatMap(a => (a.startsWith('#') ? IT.tags[a.slice(1)] || [] : [a]));

// Rough effort of getting one item from nothing. Only used to choose between recipes.
const GATHER = {
  granite: 1, diorite: 1, andesite: 1, white_wool: 1.2, sandstone: 1.4, red_sandstone: 1.8, terracotta: 2.6, prismarine: 3, dripstone_block: 1.2, moss_block: 2, mud: 1.6,
  nether_wart_block: 1.6, warped_wart_block: 1.6, amethyst_block: 2.6, packed_ice: 2.6, mossy_cobblestone: 2.6, melon: 1, pumpkin: 1, smooth_basalt: 1.8, coal: 0.8, raw_iron: 2, raw_gold: 3, raw_copper: 1, bone_block: 6,
  diamond: 25, emerald: 25, lapis_lazuli: 0.6, redstone: 0.4, wheat: 1, slime_ball: 3, honey_bottle: 4, resin_clump: 3, leather: 2, clay_ball: 0.3, snowball: 0.2, glowstone_dust: 0.8, quartz: 0.8, string: 1, sugar_cane: 0.6,
  nether_star: 400, dragon_egg: 1000, netherite_scrap: 60, ancient_debris: 60, wither_skeleton_skull: 80, heart_of_the_sea: 80, nautilus_shell: 15, ender_pearl: 6, blaze_rod: 6, shulker_shell: 25, echo_shard: 25, sponge: 30, wet_sponge: 30, honeycomb: 2, crying_obsidian: 4, obsidian: 3, bamboo: 0.3, stick: 1.5, dried_kelp: 1, dead_bush: 1,
};
const STEP = { grow: 0.1, craft: 0.02, cut: 0.01, smelt: 0.35, strip: 0.03, wet: 0.08, shear: 0.05, fill: 0.05 };
let costs = null;
function buildCosts() {
  const c = new Map(), pick = new Map();
  const all = new Set([...IT.items, ...Object.keys(IT.recipes)]);
  for (const n of all) {
    if (collect(n) === 'no') { c.set(n, Infinity); continue; }
    const g = GATHER[n] ?? (/_ore$/.test(n) ? 9 : IT.recipes[n] ? Infinity : collect(n) === 'silk' ? 1.7 : collect(n) === 'shears' ? 1.2 : 1);
    c.set(n, g);
    if (g < Infinity) pick.set(n, -1);
  }
  const price = (n, r) => { let s = STEP[r[0]]; for (const [k, q] of Object.entries(r[2])) s += q * Math.min(...alternatives(k).map(a => c.get(a) ?? Infinity)); return s / r[1]; };
  for (let again = true, i = 0; again && i < 40; i++) {
    again = false;
    for (const n of Object.keys(IT.recipes)) {
      if (collect(n) === 'no') continue;
      IT.recipes[n].forEach((r, j) => { const p = price(n, r); if (p < (c.get(n) ?? Infinity) - 1e-9) { c.set(n, p); pick.set(n, j); again = true; } });
    }
  }
  const order = new Map();
  for (const n of Object.keys(IT.recipes)) order.set(n, IT.recipes[n].map((r, j) => [price(n, r), j]).filter(x => x[0] < Infinity).sort((a, z) => a[0] - z[0]).map(x => x[1]));
  // What each item can be turned into, so hopeless recipes are never tried.
  const uses = new Map();
  for (const [n, rs] of Object.entries(IT.recipes)) for (const r of rs) for (const k of Object.keys(r[2])) for (const a of alternatives(k)) { if (!uses.has(a)) uses.set(a, new Set()); uses.get(a).add(n); }
  const id = new Map([...all].map((n, i) => [n, i])), words = (id.size >> 5) + 1, memo = new Map();
  const of = n => {
    if (!memo.has(n)) {
      const b = new Uint32Array(words), queue = id.has(n) ? [n] : [];
      while (queue.length) { const x = queue.pop(), i = id.get(x); if (b[i >> 5] >>> (i & 31) & 1) continue; b[i >> 5] |= 1 << (i & 31); for (const y of uses.get(x) || []) queue.push(y); }
      memo.set(n, b);
    }
    return memo.get(n);
  };
  costs = { c, pick, order, bits: { id, words, of } };
}
const K = () => { if (!costs) buildCosts(); return costs; };
export const costOf = item => K().c.get(item) ?? 5;
/** Index of the usual recipe, or -1 when the item is normally gathered. */
export const usualRecipe = item => K().pick.get(item) ?? -1;
export const recipeOrder = item => K().order.get(item) || [];
/**
 * Everything the given items can become, themselves included, as a bit set. Asked thousands of times per
 * simulation, so what each single item can become is worked out once and only joined here.
 */
export function reachable(items) {
  const { bits } = K(), out = new Uint32Array(bits.words);
  for (const n of items) { const b = bits.of(n); for (let w = 0; w < out.length; w++) out[w] |= b[w]; }
  return { has: n => { const i = bits.id.get(n); return i !== undefined && (out[i >> 5] >>> (i & 31) & 1) === 1; } };
}
export const displayName = item => catalog()?.blocks[item]?.id || item.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
