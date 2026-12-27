import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-'));
const client = new Client({ name: 'test', version: '1' });
await client.connect(new StdioClientTransport({ command: 'node', args: [fileURLToPath(new URL('../src/server.js', import.meta.url))], env: { ...process.env, OPENCRAFT_HOME: home, OPENCRAFT_NO_EXAMPLES: '1', PORT: '4390' }, stderr: 'ignore' }));
const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { ...r, t: r.content.filter(c => c.type === 'text').map(c => c.text).join('\n'), img: r.content.filter(c => c.type === 'image') }; };
const spec = JSON.parse(fs.readFileSync(new URL('../examples/cottage.json', import.meta.url)));
test.after(() => client.close());

test('create, look, edit, read and export through MCP', async () => {
  assert.ok((await client.listTools()).tools.length >= 10);
  const made = await call('create_build', spec), id = /id "([^"]+)"/.exec(made.t)[1];
  assert.ok(!made.isError && made.img.length === 1, made.t);
  assert.ok(Buffer.from(made.img[0].data, 'base64').length > 20000);
  const look = await call('look', { id, views: ['north-west', [20, 60]], to_layer: 4 });
  assert.equal(look.img.length, 2, look.t);
  const edit = await call('edit_build', { id, set_palette: { roof: 'spruce' } });
  assert.match(edit.t, /version 2/);
  assert.match((await call('check_resources', { id })).t, /Needs:.*spruce_stairs/);
  assert.match((await call('check_resources', { id, version: 1 })).t, /Needs:.*deepslate_tile_stairs/);
  assert.match((await call('read_layer', { id, y: 2 })).t, /spruce_door/);
  for (const format of ['datapack', 'litematic', 'schem']) assert.ok(fs.existsSync(/Saved (.+)/.exec((await call('export_build', { id, format })).t)[1]));
  const url = /Viewer: (http\S+?)#/.exec(made.t)[1];
  assert.equal((await (await fetch(`${url}api/builds`)).json())[0].version, 2);
});
test('survival: record resources, see the gap, and fit the design to them', async () => {
  assert.match((await call('get_player')).t, /Mode: creative/);
  assert.match((await call('set_player', { mode: 'survival', items: { '참나무 원목': 320, cobblestone: 640, 'minecraft:sand': 64, coal: 64 } })).t, /4 kinds/);
  assert.match((await call('get_player')).t, /640 cobblestone, 320 oak_log/);
  const wrong = await call('set_player', { items: { cobbelstone: 5 } });
  assert.ok(wrong.isError && /cobbelstone.*did you mean/.test(wrong.t) && /640 cobblestone/.test((await call('get_player')).t), 'a wrong name saves nothing');
  const id = (await call('list_builds')).t.split(':')[0], before = await call('check_resources', { id });
  assert.match(before.t, /can place \d+ of \d+ blocks/);
  assert.match(before.t, /Still to collect/);
  const fit = await call('fit_to_resources', { id });
  const [, a, b] = /before: (\d+)%, now: (\d+)%/.exec(fit.t);
  assert.ok(+b > +a, fit.t);
  assert.equal(fit.img.length, 1);
  await call('set_player', { mode: 'creative' });
  assert.doesNotMatch((await call('edit_build', { id, seed: 99 })).t, /Survival/);
});
test('mistakes come back as readable errors and save nothing', async () => {
  const bad = await call('create_build', { name: 'bad', parts: [{ name: 'a', ops: [{ type: 'box', from: [0, 0, 0], to: [1, 1, 1], block: 'oak_plnks' }] }] });
  assert.ok(bad.isError);
  assert.match(bad.t, /Part "a" - Operation 1 \(box\): Unknown block "oak_plnks".*oak_planks/);
  assert.match((await call('look', { id: '../..', views: ['top'] })).t, /No build/);
  assert.equal((await call('list_builds')).t.split('\n').length, 1);
});

test('the server stops when the AI tool that started it goes away', async () => {
  const c = spawn('node', [fileURLToPath(new URL('../src/server.js', import.meta.url))], { env: { ...process.env, OPENCRAFT_HOME: home, PORT: '4460' }, stdio: ['pipe', 'ignore', 'pipe'] });
  await new Promise(ok => c.stderr.on('data', d => /ready/.test(d) && ok()));
  const gone = new Promise(ok => c.on('exit', ok));
  c.stdin.end();
  const late = setTimeout(() => c.kill('SIGKILL'), 5000);
  assert.equal(await gone, 0);
  clearTimeout(late);
});
