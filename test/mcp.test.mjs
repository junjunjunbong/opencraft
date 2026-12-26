import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-')), 'builds');
const client = new Client({ name: 'test', version: '1' });
await client.connect(new StdioClientTransport({ command: 'node', args: [fileURLToPath(new URL('../src/server.js', import.meta.url))], env: { ...process.env, OPENCRAFT_HOME: home, PORT: '4390' }, stderr: 'ignore' }));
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
  assert.match((await call('list_materials', { id })).t, /spruce_stairs/);
  assert.match((await call('list_materials', { id, version: 1 })).t, /deepslate_tile_stairs/);
  assert.match((await call('read_layer', { id, y: 2 })).t, /spruce_door/);
  for (const format of ['datapack', 'litematic', 'schem']) assert.ok(fs.existsSync(/Saved (.+)/.exec((await call('export_build', { id, format })).t)[1]));
  const url = /Viewer: (http\S+?)#/.exec(made.t)[1];
  assert.equal((await (await fetch(`${url}api/builds`)).json())[0].version, 2);
});
test('mistakes come back as readable errors and save nothing', async () => {
  const bad = await call('create_build', { name: 'bad', parts: [{ name: 'a', ops: [{ type: 'box', from: [0, 0, 0], to: [1, 1, 1], block: 'oak_plnks' }] }] });
  assert.ok(bad.isError);
  assert.match(bad.t, /Part "a" - Operation 1 \(box\): Unknown block "oak_plnks".*oak_planks/);
  assert.match((await call('look', { id: '../..', views: ['top'] })).t, /No build/);
  assert.equal((await call('list_builds')).t.split('\n').length, 1);
});
