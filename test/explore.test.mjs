// Pointing that is off by more than a block, as a model really did it. One reading alone gets the size of the house wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-')), file = path.join(home, 'farmhouse.png');
Object.assign(process.env, { OPENCRAFT_HOME: home, OPENCRAFT_NO_EXAMPLES: '1' });
await import('../src/store.js');
const { explore } = await import('../src/explore.js'), { compile } = await import('../src/build.js'), { render } = await import('../src/render.js');
const { spec, camera } = JSON.parse(fs.readFileSync(new URL('pictures/farmhouse.json', import.meta.url)));
fs.writeFileSync(file, render(compile(spec), { camera, width: 1280, height: 720 }));
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const front = (...corners) => ({ faces: 'front', corners });

test('roughly pointed walls still give the true size', async () => {
  const { said, read } = await explore(file, [front([0.38, 0.57], [0.53, 0.43]), front([0.54, 0.58], [0.66, 0.46])]);
  assert.match(said, /^Body 1: x 0 to 10, y 1 to 5, z -\d+ to -1, walls of birch_planks, gable roof of brick/m);
  assert.match(said, /^Body 2: x 1[01] to 14, y 1 to 4, z -\d+ to -4/m, 'the shed stands beside it, set back');
  assert.deepEqual(read.map(p => p.name).filter(n => /Land|Walls|Roof/.test(n)), ['Land', 'Walls', 'Roof']);
});

test('pointing at the sky is refused in words an AI can act on', async () => {
  await assert.rejects(explore(file, [front([0.05, 0.1], [0.2, 0.02])], { tries: 2 }), /wall|camera/i);
});

test('a slim tower beside a low house keeps its height', async () => {
  const wall = (from, to, block) => ({ type: 'box', mode: 'walls', from, to, block }), tower = path.join(home, 'tower.png'), yaw = (28 * Math.PI) / 180, pitch = (4 * Math.PI) / 180;
  const build = compile({ name: 'tower', seed: 4, parts: [{ name: 'land', kind: 'terrain', ops: [{ type: 'ground', from: [-45, -45], to: [60, 45], y: 0, depth: 2, organic: false }] }, { name: 'house', ops: [
    wall([0, 1, -7], [10, 5, -1], 'birch_planks'), { type: 'roof', from: [0, -7], to: [10, -1], y: 6, style: 'gable', axis: 'x', overhang: 1, block: 'brick', gable: 'birch_planks' },
    wall([11, 1, -5], [15, 12, -1], 'cobblestone'), { type: 'roof', from: [11, -5], to: [15, -1], y: 13, style: 'hip', overhang: 1, block: 'deepslate_tile' }, { type: 'door', at: [5, 1, -1], facing: 'south', block: 'dark_oak_door' }] }] });
  const eye = [5 + Math.sin(yaw) * Math.cos(pitch) * 32, 7 + Math.sin(pitch) * 32, -4 + Math.cos(yaw) * Math.cos(pitch) * 32]; fs.writeFileSync(tower, render(build, { camera: { eye, yaw: 28, pitch: 4, fov: 70 }, width: 1280, height: 720 }));
  const { project } = await import('../src/camera.js'), at = p => project({ eye, yaw: 28, pitch: 4, fov: 70 }, p, 16 / 9).slice(0, 2);
  const { said } = await explore(tower, [front(at([0, 1, 0]), at([11, 6, 0])), front(at([11, 1, 0]), at([16, 13, 0]))]);
  assert.match(said, /^Body \d: x \S+ to \S+, y 1 to 12, z -\d+ to -1, .*hip roof/m, said.match(/^Body.*$/gm)?.join('\n'));
  assert.match(said, /^Body \d: x \S+ to \S+, y 1 to 5, z -\d+ to -1, walls of birch_planks, gable roof of brick/m);
  assert.match(said, /^Door: dark_oak_door/m);
});
