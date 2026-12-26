// Builds data/items.json: how every placeable item is made and what it takes to collect it.
//   node scripts/items.mjs <folder with recipe.json, tag_item.json, loot_table.json, item_components.json>
// The four inputs are the game's own data, as collected by github.com/misode/mcmeta (<version>-summary).
import fs from 'node:fs';
import path from 'node:path';
import { initCatalog, block } from '../src/blocks.js';
import { itemsFor } from '../src/items.js';

const dir = process.argv[2];
if (!dir) throw new Error('Give the folder that holds recipe.json, tag_item.json, loot_table.json and item_components.json.');
const read = f => JSON.parse(fs.readFileSync(path.join(dir, `${f}.json`)));
const cat = JSON.parse(fs.readFileSync(new URL('../data/blocks.json', import.meta.url)));
initCatalog(cat);
const id = s => s.replace(/^minecraft:/, '');
const recipes = read('recipe'), tags = read('tag_item'), loot = read('loot_table');
const comps = Object.fromEntries(Object.entries(read('item_components')).map(([k, v]) => [id(k), v]));

const expand = (t, seen = new Set()) => (tags[t]?.values || []).flatMap(v => {
  const s = id(typeof v === 'string' ? v : v.id);
  if (!s.startsWith('#')) return [s];
  const n = id(s.slice(1));
  return seen.has(n) ? [] : expand(n, seen.add(n));
});
const usedTags = {};
/** An ingredient is an item, "#tag", or alternatives written a|b. */
const ingredient = v => {
  if (Array.isArray(v)) return v.map(ingredient).join('|');
  const s = typeof v === 'string' ? v : v.item || `#${v.tag}`;
  if (!s.startsWith('#')) return id(s);
  const n = id(s.slice(1));
  usedTags[n] = expand(n);
  return `#${n}`;
};
const count = list => { const m = {}; for (const i of list) m[i] = (m[i] || 0) + 1; return m; };

const out = {};
const add = (item, how, n, need) => { (out[item] ||= []).push([how, n, need]); };
for (const r of Object.values(recipes)) {
  const t = id(r.type), res = r.result && id(typeof r.result === 'string' ? r.result : r.result.id), n = r.result?.count || 1;
  if (t === 'crafting_shaped') add(res, 'craft', n, count([...r.pattern.join('')].filter(c => c !== ' ').map(c => ingredient(r.key[c]))));
  else if (t === 'crafting_shapeless') add(res, 'craft', n, count(r.ingredients.map(ingredient)));
  else if (t === 'crafting_transmute') add(res, 'craft', n, count([ingredient(r.input), ingredient(r.material)]));
  else if (t === 'stonecutting') add(res, 'cut', n, { [ingredient(r.ingredient)]: 1 });
  else if (t === 'smelting') {
    // Melting worn tools into nuggets is real but never how a builder gets iron.
    const ing = ingredient(r.ingredient);
    if (!ing.split('|').some(i => comps[i]?.['minecraft:max_damage'])) add(res, 'smelt', n, { [ing]: 1 });
  }
}
add('decorated_pot', 'craft', 1, { brick: 4 });

// Things players do in the world rather than in a grid.
const items = new Set(Object.keys(comps));
for (const n of items) {
  let m;
  if ((m = /^stripped_(.+)$/.exec(n)) && items.has(m[1])) add(n, 'strip', 1, { [m[1]]: 1 });
  if ((m = /^(.+)_concrete$/.exec(n))) add(n, 'wet', 1, { [`${n}_powder`]: 1 });
}
add('tall_grass', 'grow', 1, { short_grass: 1, bone_meal: 1 });
add('large_fern', 'grow', 1, { fern: 1, bone_meal: 1 });
add('mud', 'wet', 1, { dirt: 1 });
add('carved_pumpkin', 'shear', 1, { pumpkin: 1 });
add('water_bucket', 'fill', 1, { bucket: 1 });
add('lava_bucket', 'fill', 1, { bucket: 1 });
add('powder_snow_bucket', 'fill', 1, { bucket: 1 });

// What breaking a block gives, read from the drop tables.
const RANK = { '': 0, shears: 1, silk: 2 };
function toolOf(cond) {
  const all = [];
  const walk = c => {
    const t = id(c.condition || '');
    if (t === 'any_of') { const best = c.terms.map(x => toolOf(x)).filter(Boolean).sort((a, b) => RANK[a] - RANK[b])[0]; if (best) all.push(best); }
    else if (t === 'all_of') c.terms.forEach(walk);
    else if (t === 'match_tool') {
      const p = c.predicate || {}, s = JSON.stringify(p);
      if (s.includes('silk_touch')) all.push('silk');
      else if (s.includes('shears')) all.push('shears');
    }
  };
  walk(cond);
  return all.sort((a, b) => RANK[b] - RANK[a])[0] || '';
}
const best = {}; // item -> easiest tool among all blocks that drop it
for (const [k, t] of Object.entries(loot)) if (k.startsWith('blocks/')) {
  const walk = (e, need) => {
    for (const c of e.conditions || []) { const tl = toolOf(c); if (RANK[tl] > RANK[need]) need = tl; }
    if (e.children) e.children.forEach(x => walk(x, need));
    else if (e.name && id(e.type) === 'item') { const n = id(e.name); if (!(n in best) || RANK[need] < RANK[best[n]]) best[n] = need; }
  };
  for (const p of t.pools || []) for (const e of p.entries || []) walk(e, (p.conditions || []).map(toolOf).sort((a, b) => RANK[b] - RANK[a])[0] || '');
}

// Everything a build can use, and everything that goes into it.
const placed = new Set();
for (const n of Object.keys(cat.blocks)) for (const [i] of itemsFor(block(n))) placed.add(i);
const keep = new Set(), queue = [...placed];
while (queue.length) {
  const n = queue.pop();
  if (keep.has(n) || !items.has(n)) continue;
  keep.add(n);
  for (const [, , need] of out[n] || []) for (const k of Object.keys(need)) for (const a of k.split('|')) queue.push(...(a.startsWith('#') ? usedTags[a.slice(1)] : [a]));
}

// No recipe and nothing drops it, or the drop exists only for creative worlds.
const CREATIVE = new Set(['petrified_oak_slab', 'player_head', 'spawner', 'bedrock', 'barrier', 'light', 'structure_void']);
const get = {};
for (const n of keep) {
  if (CREATIVE.has(n) || (placed.has(n) && !out[n] && !(n in best))) get[n] = 'no';
  else if (best[n]) get[n] = best[n];
}

const recipesKept = {}, tagsKept = {};
for (const n of [...keep].sort()) {
  if (!out[n]) continue;
  recipesKept[n] = out[n];
  for (const [, , need] of out[n]) for (const k of Object.keys(need)) for (const a of k.split('|')) if (a.startsWith('#')) tagsKept[a.slice(1)] = usedTags[a.slice(1)];
}
const stack = {};
for (const [k, c] of Object.entries(comps)) { const s = c['minecraft:max_stack_size'] ?? 64; if (s !== 64) stack[k] = s; }

fs.writeFileSync(new URL('../data/items.json', import.meta.url), JSON.stringify({ version: cat.version, items: [...keep].sort(), others: [...items].filter(n => !keep.has(n) && n !== 'air').sort(), stack, tags: tagsKept, get, recipes: recipesKept }));
const size = fs.statSync(new URL('../data/items.json', import.meta.url)).size;
console.log(`${keep.size} items, ${Object.keys(recipesKept).length} with recipes, ${Object.keys(tagsKept).length} tags, ${size >> 10}KB`);
console.log('not obtainable:', Object.keys(get).filter(k => get[k] === 'no').join(' '));
console.log('silk touch:', Object.keys(get).filter(k => get[k] === 'silk').length, '| shears:', Object.keys(get).filter(k => get[k] === 'shears').join(' '));
const missing = [...placed].filter(n => !items.has(n));
console.log('placed blocks without an item:', missing.join(' ') || 'none');
