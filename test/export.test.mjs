import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.OPENCRAFT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-'));
process.env.OPENCRAFT_NO_EXAMPLES = '1';
const store = await import('../src/store.js');
const { exportBuild, functions, installToWorld } = await import('../src/export.js');
const b = store.save(JSON.parse(fs.readFileSync(new URL('../examples/cottage.json', import.meta.url))));

test('data pack commands rebuild exactly the same blocks', () => {
  const fns = functions({ ...b, ...b.build }), world = new Map(), n = s => (s === '~' ? 0 : +s.slice(1));
  for (const line of fns.build_with_ground) {
    const t = line.split(' '), a = t.slice(1, 4).map(n), z = t[0] === 'fill' ? t.slice(4, 7).map(n) : a, id = t.at(-1).replace('minecraft:', '');
    assert.ok(t[0] === 'fill' || t[0] === 'setblock');
    assert.ok((z[0] - a[0] + 1) * (z[1] - a[1] + 1) * (z[2] - a[2] + 1) <= 32768);
    for (let x = a[0]; x <= z[0]; x++) for (let y = a[1]; y <= z[1]; y++) for (let k = a[2]; k <= z[2]; k++) id === 'air' ? world.delete(`${x},${y},${k}`) : world.set(`${x},${y},${k}`, id);
  }
  const [W, H, L] = b.build.size;
  assert.equal(world.size, b.build.count);
  for (let i = 0; i < b.build.blocks.length; i++) if (b.build.blocks[i]) {
    const x = i % W, y = Math.floor(i / (W * L)), z = Math.floor(i / W) % L;
    // The player stands on the ground (y 0) in front of the build.
    assert.equal(world.get(`${x - (W >> 1)},${y + b.build.origin[1] - 1},${z - L - 1}`), b.build.palette[b.build.blocks[i]]);
  }
  assert.ok(fns.build.length < b.build.count / 3);
});
test('things that hang come after the blocks that hold them', () => {
  const lines = functions({ ...b, ...b.build }).build, first = lines.findIndex(l => /torch|lantern|_door\[|poppy/.test(l));
  assert.ok(lines.slice(first).every(l => !/stem|planks|_log|stairs|bricks(?!_)/.test(l.split('minecraft:')[1])));
});
test('install refuses folders that are not worlds and writes only the data pack', () => {
  const w = fs.mkdtempSync(path.join(os.tmpdir(), 'world-'));
  assert.throws(() => installToWorld(b, w), /level.dat/);
  fs.writeFileSync(path.join(w, 'level.dat'), 'x');
  const r = installToWorld(b, w);
  assert.deepEqual(fs.readdirSync(w).sort(), ['datapacks', 'level.dat']);
  assert.match(r.commands[1], /^\/function opencraft:[a-z0-9_-]+\/build$/);
});
const out = process.env.EXPORT_OUT;
if (out) for (const f of ['schem', 'litematic', 'datapack']) fs.writeFileSync(path.join(out, `t.${f}`), exportBuild(b, f, { ground: true }).data);
if (out) fs.writeFileSync(path.join(out, 'truth.json'), JSON.stringify({ size: b.build.size, palette: b.build.palette, blocks: [...b.build.blocks] }));
