import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initCatalog, block } from '../src/blocks.js';
import { compile } from '../src/build.js';
import { initItems, materials } from '../src/items.js';
const data = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
initCatalog(data('blocks'));
initItems(data('items'));
const one = (ops, extra) => compile({ parts: [{ name: 'p', ops }], ...extra });
const at = (b, x, y, z) => b.palette[b.blocks[((y - b.origin[1]) * b.size[2] + (z - b.origin[2])) * b.size[0] + (x - b.origin[0])]];

test('unknown blocks are refused with suggestions', () => {
  assert.throws(() => one([{ type: 'box', from: [0, 0, 0], to: [1, 1, 1], block: 'oak_plank' }]), /oak_planks/);
  assert.throws(() => block('oak_stairs[facing=up]'), /facing cannot be/);
});
test('roof corners turn like in the game', () => {
  const b = one([{ type: 'roof', style: 'hip', from: [0, 0], to: [6, 6], y: 0, overhang: 0, block: 'oak' }]);
  assert.match(at(b, 0, 0, 0), /facing=south.*shape=outer_left|shape=outer_left.*facing=south/);
  assert.match(at(b, 6, 0, 0), /shape=outer_right/);
  assert.match(at(b, 3, 0, 0), /shape=straight/);
});
test('gable roof closes at the ridge for odd and even spans', () => {
  for (const w of [6, 7]) {
    const b = one([{ type: 'roof', axis: 'x', from: [0, 0], to: [8, w], y: 0, overhang: 0, block: 'spruce' }]);
    for (let z = 0; z <= w; z++) assert.ok([...Array(b.size[1]).keys()].some(y => at(b, 4, y + b.origin[1], z) !== 'air'), `hole at span ${w}, z ${z}`);
  }
});
test('fences and panes connect', () => {
  const b = one([{ type: 'line', from: [0, 0, 0], to: [2, 0, 0], block: 'oak_fence' }]);
  assert.match(at(b, 1, 0, 0), /east=true.*north=false.*west=true/);
  assert.match(at(b, 0, 0, 0), /west=false/);
});
test('mirror flips facings and rotate turns them', () => {
  const m = one([{ type: 'mirror', axis: 'x', at: 0, ops: [{ type: 'set', at: [2, 0, 0], block: 'oak_stairs[facing=west]' }] }]);
  assert.match(at(m, -2, 0, 0), /facing=east/);
  const r = one([{ type: 'use', name: 'a', at: [0, 0, 0], rotate: 90 }], { components: { a: [{ type: 'set', at: [0, 0, -3], block: 'oak_stairs[facing=north]' }] } });
  assert.match(at(r, 3, 0, 0), /facing=east/);
});
test('problems are reported', () => {
  const b = one([{ type: 'box', from: [0, 0, 0], to: [3, 0, 3], block: 'stone' }, { type: 'set', at: [0, 5, 0], block: 'stone' }, { type: 'set', at: [1, 1, 1], block: 'poppy' }]);
  assert.deepEqual(b.warnings.map(w => w.kind).sort(), ['floating', 'plant']);
});
test('the sample cottage compiles without problems', () => {
  const b = compile(JSON.parse(fs.readFileSync(new URL('../examples/cottage.json', import.meta.url))));
  assert.ok(b.count > 2000);
  assert.equal(materials(b).find(m => m.name === 'spruce_door').count, 1);
  assert.deepEqual(b.warnings, []);
});
test('cones are one connected piece at any size', () => {
  for (const [radius, height, curve] of [[3, 4, 1], [4, 9, 0.85], [6, 7, 1.4], [5, 14, 0.7]]) {
    const b = one([{ type: 'cylinder', center: [0, 0], radius, y: [0, 1], block: 'stone' }, { type: 'cone', center: [0, 0], radius: radius + 1, y: 2, height, curve, block: 'spruce' }]);
    assert.deepEqual(b.warnings.filter(w => w.kind === 'floating'), [], `radius ${radius}, height ${height}`);
  }
});
