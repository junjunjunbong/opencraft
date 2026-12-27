import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initCatalog, block } from '../src/blocks.js';
import { initItems, itemsFor, materials, collect } from '../src/items.js';
import { compile } from '../src/build.js';
import { stepsOf } from '../src/steps.js';
import { plan, simulate, fit, mergeSwap, impossible, CAN, CANNOT } from '../src/survival.js';
import { ko, findItem, parseItems, searchItems } from '../src/names.js';
const data = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
initCatalog(data('blocks')); initItems(data('items'));
const example = n => JSON.parse(fs.readFileSync(new URL(`../examples/${n}.json`, import.meta.url)));
const need = o => Object.entries(o).map(([name, count]) => ({ name, count }));
const missing = (n, s) => Object.fromEntries(plan(need(n), s).missing.map(m => [m.name, m.count]));

test('crafting follows the game: logs to planks to stairs', () => {
  assert.deepEqual(missing({ oak_stairs: 4 }, { oak_log: 2 }), {});
  assert.deepEqual(missing({ oak_stairs: 4 }, { oak_log: 1 }), { oak_log: 1 });
  assert.deepEqual(missing({ spruce_stairs: 100 }, {}), { spruce_log: 38 }); // 25 x 6 planks = 150, four to a log
  assert.deepEqual(plan(need({ oak_stairs: 4 }), { oak_log: 2 }).crafts.map(c => [c.item, c.count]), [['oak_planks', 8], ['oak_stairs', 4]]);
});
test('a lantern can come from an ingot, coal and a log', () => {
  const p = plan(need({ lantern: 1 }), { iron_ingot: 1, coal: 1, oak_log: 1 });
  assert.deepEqual(p.missing, []);
  assert.deepEqual(new Set(p.crafts.map(c => c.item)), new Set(['iron_nugget', 'oak_planks', 'stick', 'torch', 'lantern']));
  assert.equal(p.crafts.at(-1).item, 'lantern');
});
test('mixed planks count together and nothing is used twice', () => {
  assert.deepEqual(missing({ chest: 1 }, { oak_planks: 5, birch_planks: 3 }), {});
  assert.deepEqual(missing({ chest: 2 }, { oak_planks: 5, birch_planks: 3, spruce_log: 2 }), {});
  assert.notDeepEqual(missing({ chest: 2 }, { oak_planks: 5, birch_planks: 3, spruce_log: 1 }), {});
});
test('stone goes through the stonecutter and the furnace', () => {
  const p = plan(need({ stone_brick_stairs: 40, glass_pane: 16 }), { cobblestone: 30, sand: 6 });
  assert.deepEqual(p.missing, [{ name: 'cobblestone', count: 10 }]);
  assert.deepEqual(new Set(p.tools), new Set(['stonecutter', 'furnace']));
  assert.equal(p.fuel, 6); // 40 stone and 6 glass at 8 per coal
});
test('raw needs name things players really collect', () => {
  assert.deepEqual(missing({ andesite: 10, iron_block: 1, bookshelf: 1 }, {}), { andesite: 10, raw_iron: 9, sugar_cane: 9, leather: 3, oak_log: 2 });
  assert.equal(collect('mushroom_stem'), 'silk');
  assert.deepEqual(plan(need({ mushroom_stem: 3 }), {}).tools, ['silk']);
});
test('stone that is dug up is never made from something harder to get', () => {
  assert.deepEqual(missing({ andesite: 40 }, { cobblestone: 500 }), { andesite: 40 });
  assert.deepEqual(missing({ andesite: 40 }, { cobblestone: 20, diorite: 20 }), {}, 'unless everything is already there');
  assert.deepEqual(missing({ polished_andesite_stairs: 10 }, { cobblestone: 64 }), { andesite: 10 });
});
test('no cycles and no endless search with a full chest', () => {
  const all = Object.fromEntries(data('items').items.map(i => [i, 1])), t = Date.now();
  plan(need(Object.fromEntries(data('items').items.map(i => [i, 3]))), all);
  assert.ok(Date.now() - t < 4000, `took ${Date.now() - t}ms`);
});
test('second halves are free and pots, slabs and buckets are counted properly', () => {
  assert.deepEqual(itemsFor(block('oak_door[half=upper]')), []);
  assert.deepEqual(itemsFor(block('potted_poppy')), [['flower_pot', 1], ['poppy', 1]]);
  const b = compile({ parts: [{ name: 'a', ops: [{ type: 'box', from: [0, 0, 0], to: [4, 0, 4], block: 'water' }, { type: 'box', from: [0, 1, 0], to: [1, 1, 0], block: 'oak_slab[type=double]' }] }] });
  assert.deepEqual(materials(b), [{ name: 'oak_slab', count: 4 }, { name: 'water_bucket', count: 1 }]);
});

const wall = compile({ parts: [{ name: 'wall', ops: [{ type: 'box', from: [0, 0, 0], to: [9, 9, 0], block: 'oak_planks' }, { type: 'door', at: [4, 0, 0], facing: 'south' }] }] });
test('the simulation builds from the ground up until the stock runs out', () => {
  const s = simulate(wall, { oak_log: 12 }); // 48 planks, 6 of them for three doors
  assert.equal(s.total, 99);
  assert.ok(s.placed >= 40 && s.placed <= 48, `placed ${s.placed}`);
  const rows = Array.from({ length: 10 }, (_, y) => [...s.state.slice(y * 10, y * 10 + 10)].filter(v => v === CAN).length);
  assert.deepEqual(rows, [...rows].sort((a, z) => z - a), 'lower layers fill first');
  assert.equal(s.state[wall.size[0] + 4], s.state[4], 'both halves of the door agree');
  assert.equal(simulate(wall, { oak_log: 200 }).share, 1);
  assert.equal(simulate(wall, {}).share, 0);
  assert.equal(simulate(wall, {}).stuck, 0);
});
test('fitting swaps to the closest owned material and keeps the design', () => {
  const b = compile(example('inn')), stock = { spruce_log: 640, cobblestone: 2000, birch_planks: 640, sand: 256, coal: 256, iron_ingot: 64, white_wool: 128, stone_bricks: 640, andesite: 200 };
  const before = simulate(b, stock), f = fit(b, stock), after = compile({ ...example('inn'), swap: f.swap }), then = simulate(after, stock);
  assert.ok(then.share > before.share + 0.25, `${before.share} -> ${then.share}`);
  assert.equal(after.count, b.count);
  assert.equal(f.swap.mangrove_stairs && f.swap.mangrove_stairs.endsWith('_stairs'), true);
  assert.deepEqual(after.warnings, []);
});
test('crafting leaves alone what the build itself needs', () => {
  const b = compile({ parts: [{ name: 'a', ops: [{ type: 'box', from: [0, 0, 0], to: [3, 0, 0], block: 'chest' }, { type: 'box', from: [0, 1, 0], to: [9, 1, 1], block: 'birch_planks' }] }] });
  assert.equal(simulate(b, { birch_planks: 25, spruce_log: 9 }).share, 1, 'the chests are made of spruce');
  assert.equal(simulate(b, { birch_planks: 52 }).share, 1, 'or of birch when nothing else is there and it suffices');
});
test('swaps stack', () => {
  assert.deepEqual(mergeSwap({ a: 'b' }, { b: 'c' }), { a: 'c', b: 'c' });
  assert.deepEqual(mergeSwap({ a: 'b' }, { b: 'a' }), { b: 'a' });
});
test('creative-only blocks are named', () => {
  assert.deepEqual(impossible(compile({ parts: [{ name: 'a', ops: [{ type: 'set', at: [0, 0, 0], block: 'bedrock' }] }] })), [{ name: 'bedrock', count: 1 }]);
});
test('typed lists are read in Korean and English', () => {
  assert.deepEqual(parseItems('참나무 원목 64, 조약돌 3세트\ndirt x120; 심층암 조약돌: 1,200개, 64 sand, 없는것 5'), { items: { oak_log: 64, cobblestone: 192, dirt: 120, cobbled_deepslate: 1200, sand: 64 }, unknown: ['없는것 5'] });
  assert.deepEqual(parseItems('표지판 2세트, 셜커 상자 2').items, parseItems('참나무 표지판 32, shulker_box 2').items);
  assert.deepEqual(parseItems('64 oak logs, 3 stacks of cobblestone\nstone bricks x40; 2 stacks dirt, 12 torches, 1 shulker box of sand, 2 shulker boxes, no such thing 5'), { items: { oak_log: 64, cobblestone: 192, stone_bricks: 40, dirt: 128, torch: 12, sand: 1728, shulker_box: 2 }, unknown: ['no such thing 5'] });
  assert.equal(findItem('석재 벽돌'), 'stone_bricks');
  assert.equal(ko('short_grass'), '키 작은 잔디');
  assert.equal(searchItems('가문비나무 판자')[0], 'spruce_planks');
});
test('building steps go bottom to top with landscaping last', () => {
  const s = stepsOf(compile(example('inn')));
  const main = s.filter(x => !x.late).map(x => x.y);
  assert.deepEqual(main, [...main].sort((a, z) => a - z));
  assert.ok(s.findIndex(x => x.late) >= main.length);
});
