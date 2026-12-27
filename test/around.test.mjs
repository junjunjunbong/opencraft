// One call with roughly pointed walls must give a whole building: bodies, roof, chimney, door, windows, railing and land.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-')), scenes = ['farmhouse', 'modern'];
Object.assign(process.env, { OPENCRAFT_HOME: home, OPENCRAFT_NO_EXAMPLES: '1', OPENCRAFT_PICTURES: JSON.stringify(scenes.map(s => path.join(home, `${s}.png`))) });
const store = await import('../src/store.js'), { callTool } = await import('../src/tools.js'), { compile } = await import('../src/build.js'), { render } = await import('../src/render.js');
for (const s of scenes) { const { spec, camera } = JSON.parse(fs.readFileSync(new URL(`pictures/${s}.json`, import.meta.url))); fs.writeFileSync(path.join(home, `${s}.png`), render(compile(spec), { camera, width: 1280, height: 720 })); }
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const said = r => r.content.map(c => c.text || '').join('\n'), match = t => +/Match with the picture: (\d+)/.exec(t)?.[1];

test('a farmhouse comes back with chimney, door, windows and path', async () => {
  const walls = [{ faces: 'front', corners: [[0.378, 0.555], [0.532, 0.428]] }, { faces: 'front', corners: [[0.552, 0.56], [0.63, 0.468]] }], r = await callTool('create_build', { name: 'Farm', from_picture: 1, read_walls: walls }), t = said(r);
  assert.ok(!r.isError, t);
  assert.match(t, /^Chimney: x 2 to 3, z -7 to -7, up to y 12/m);
  assert.match(t, /^Door: oak_door at 6, 2, -1, facing south/m);
  assert.match(t, /^Land: grass_block at y 0, on it a path/m);
  assert.doesNotMatch(t, /^Railing/m);
  const { spec, build } = store.load('farm');
  assert.ok(JSON.stringify(spec.parts.find(p => p.name === 'Walls')).includes('glass_pane'), 'small windows are named');
  assert.deepEqual(build.warnings, []);
  assert.ok(match(t) >= 85, `match ${match(t)}`);
  // Pointing once more goes on with the same build.
  await callTool('create_build', { name: 'Farm', from_picture: 1, use_walls: true });
  assert.deepEqual(store.load('farm').versions, [1, 2]);
});

test('a modern house comes back with railing, terrace and pool', async () => {
  const r = await callTool('create_build', { name: 'Modern', from_picture: 2, read_walls: [{ faces: 'front', corners: [[0.4, 0.56], [0.68, 0.42]] }, { faces: 'front', corners: [[0.44, 0.4], [0.66, 0.3]] }] }), t = said(r);
  assert.ok(!r.isError, t);
  assert.match(t, /^Railing of glass_pane at y 6/m);
  assert.match(t, /^Door: dark_oak_door at 7, 1, -1, facing south/m);
  assert.match(t, /smooth_stone \(x 0 to 6, z 0 to 4\), water \(x 9 to 15, z 1 to 5\)/);
  assert.doesNotMatch(t, /^Chimney/m);
  assert.ok(match(t) >= 85, `match ${match(t)}`);
});

test('evening light is taken out of the colours, a plain day is left alone', async () => {
  const { lightOf, inDaylight } = await import('../src/light.js'), { decode } = await import('../src/picture.js');
  const day = decode(fs.readFileSync(path.join(home, 'farmhouse.png'))), evening = { ...day, rgb: Uint8Array.from(day.rgb, (v, i) => Math.min(255, v * [1.1, 0.82, 0.62][i % 3])) };
  assert.equal(lightOf(day), null);
  const { gain: l } = lightOf(evening); assert.ok(l[0] > l[1] && l[1] > l[2], `${l}`);
  // Leave out what the evening had already washed out to full red.
  let off = 0, n = 0; const back = inDaylight(evening); for (let i = 0; i < day.rgb.length; i += 97) if (evening.rgb[i] < 250) { off += Math.abs(back.rgb[i] - day.rgb[i]); n++; }
  assert.ok(off / n < 20, `colours are off by ${off / n}`);
  // The blue sky and bright meadow of the game itself are a plain day too, although they differ from the pictures drawn here.
  const game = { w: 200, h: 100, rgb: Uint8Array.from({ length: 60000 }, (_, i) => (i < 30000 ? [120, 167, 255] : [145, 189, 89])[i % 3]) }; assert.equal(lightOf(game), null);
});
