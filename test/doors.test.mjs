// Doors, windows and chimneys, with the walls pointed at the way a model really did it. Blocks can all be in the right place while
// the door is a plank and the window a stone, so these are checked by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-')), scenes = ['farmhouse', 'modern', 'blind'];
Object.assign(process.env, { OPENCRAFT_HOME: home, OPENCRAFT_NO_EXAMPLES: '1', OPENCRAFT_PICTURES: JSON.stringify(scenes.map(s => path.join(home, `${s}.png`))) });
const store = await import('../src/store.js'), { callTool, session, TOOLS } = await import('../src/tools.js'), { compile } = await import('../src/build.js'), { render } = await import('../src/render.js');
const scene = s => JSON.parse(fs.readFileSync(new URL(`pictures/${s}.json`, import.meta.url))), shoot = (name, { spec, camera }) => fs.writeFileSync(path.join(home, `${name}.png`), render(compile(spec), { camera, width: 1280, height: 720 }));
shoot('farmhouse', scene('farmhouse')); shoot('modern', scene('modern'));
{ const s = scene('farmhouse'); for (const p of s.spec.parts) p.ops = p.ops.filter(o => o.type !== 'door'); shoot('blind', { ...s, spec: { ...s.spec, parts: s.spec.parts.map(p => (p.name === 'house' ? { ...p, ops: [...p.ops, { type: 'box', from: [1, 2, 4], to: [1, 3, 4], block: '$wall' }] } : p)) } }); }
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const front = (...corners) => ({ faces: 'front', corners }), said = r => r.content.map(c => c.text || '').join('\n');
const at = (b, x, y, z) => b.palette[b.blocks[((y - b.origin[1]) * b.size[2] + z - b.origin[2]) * b.size[0] + x - b.origin[0]]];
/** One of the eight tries of explore.js, the one that won, without the threads. Then the build is saved from it. */
async function read(n, walls) {
  Object.assign(session, { bare: true, rank: 0 }); TOOLS.find(t => t.name === 'measure_picture').run({ picture: n, read_walls: walls });
  const lines = session.finish(); Object.assign(session, { bare: false, used: n });
  return { t: `${lines}\n${said(await callTool('create_build', { name: scenes[n - 1], from_picture: n, use_walls: true }))}`, build: store.load(scenes[n - 1]).build };
}
const FARM = [front([0.389630054, 0.562325876], [0.520999419, 0.427241911]), front([0.524791912, 0.56766097], [0.637925215, 0.459087515])];

test('a pale door in a pale wall and the windows in the shade of the roof', async () => {
  const { t, build } = await read(1, FARM);
  assert.match(t, /^Door: oak_door at 6, 2, -1, facing south/m);
  for (const x of [2, 3, 8]) assert.match(at(build, x, 3, -1), /glass_pane/, `window at ${x}`);
  assert.match(t, /so finish now/);
});

test('a dark door between dark panels in a front of glass', async () => {
  const { t, build } = await read(2, [front([0.419630054, 0.572325876], [0.660999419, 0.397241911]), front([0.444791912, 0.39766097], [0.637925215, 0.259087515])]);
  assert.match(t, /^Door: dark_oak_door at 7, 1, -1, facing south/m);
  for (const x of [6, 8]) assert.match(at(build, x, 2, -1), /gray_concrete/, `panel at ${x}`);
});

test('the corner between house and shed is not taken for a chimney', async () => {
  const { t } = await read(1, [front([0.357942842, 0.565349558], [0.520024603, 0.433509703]), front([0.54757086, 0.573442543], [0.628819484, 0.499070093])]);
  assert.deepEqual(t.match(/^Chimney.*$/gm), ['Chimney: x 2 to 3, z -7 to -7, up to y 12, of stone_bricks.']);
});

test('no door is made up, and the AI is told that none was found', async () => {
  const { t } = await read(3, FARM);
  assert.doesNotMatch(t, /^Door:/m); assert.match(t, /no door was found/);
});
