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
