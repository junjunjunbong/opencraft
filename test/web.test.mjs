import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-'));
process.env.OPENCRAFT_HOME = home;
for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'XAI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY']) delete process.env[k];
const { serve } = await import('../src/web.js');
const { server, url } = await serve(4420);
test.after(() => { server.closeAllConnections(); server.close(); });
const get = async p => (await fetch(url + p)).json();
const post = async (p, b, headers = {}) => { const r = await fetch(url + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-OpenCraft': '1', ...headers }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
/** fetch will not send a false Host or Origin, so these requests are written by hand. */
const raw = (method, p, headers, body) => new Promise(ok => { const r = http.request(url + p, { method, headers }, x => { let t = ''; x.on('data', d => { t += d; }); x.on('end', () => ok({ status: x.statusCode, headers: x.headers, text: t })); }); if (body) r.write(body); r.end(); });
const worlds = fileURLToPath(new URL('./fixtures/worlds', import.meta.url));

test('new players find the example builds', async () => {
  assert.deepEqual((await get('api/builds')).map(b => b.name).sort(), ['Inn with a Tower', 'Timber Cottage']);
});
test('other websites cannot use the server', async () => {
  const json = { 'Content-Type': 'application/json', 'X-OpenCraft': '1' }, b = '{"mode":"survival"}';
  assert.equal((await raw('POST', 'api/player', { ...json, Origin: 'https://evil.example' }, b)).status, 403);
  assert.equal((await raw('POST', 'api/player', { ...json, 'Sec-Fetch-Site': 'cross-site' }, b)).status, 403);
  assert.equal((await raw('POST', 'api/player', { 'Content-Type': 'text/plain' }, b)).status, 403, 'a plain form post');
  assert.equal((await raw('GET', 'api/player', { Host: 'evil.example' })).status, 403, 'a rebound host name');
  assert.equal((await raw('GET', 'api/player', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await get('api/player')).mode, 'creative', 'nothing changed');
  const page = await raw('GET', '', {});
  assert.match(page.headers['content-security-policy'], /script-src 'self' 'sha256-/);
  assert.equal((await raw('OPTIONS', 'api/player', { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' })).headers['access-control-allow-origin'], undefined);
});
test('files outside the viewer are not served', async () => {
  for (const p of ['src/home.js', 'src/agent/providers.js', '..%2f..%2fetc/passwd', 'package.json', 'src/..%2fpackage.json']) assert.equal((await raw('GET', p, {})).status, 404, p);
});
test('worlds from before and after 26.1 fill the resources', async () => {
  for (const [w, torches] of [['new', 20], ['old', undefined]]) {
    const { body } = await post('api/player/world', { path: path.join(worlds, w) });
    assert.equal(body.player.mode, 'survival');
    assert.equal(body.player.source.name, '내 야생 월드');
    const i = body.player.items;
    assert.deepEqual([i.cobblestone, i.spruce_log, i.oak_planks, i.sand, i.diamond, i.torch], [145, 96, 64, 40, 5, torches]);
    assert.ok(!i.dirt && !i.iron_ore && !i.bedrock, 'far chests, furnaces and other players stay out');
    assert.equal(body.world.stored.boxes, 3);
    const c = body.player.containers;
    assert.deepEqual(c.map(x => x.kind), ['inventory', 'ender_chest', 'chest', 'barrel', 'shulker_box']);
    assert.deepEqual(c[0].slots.filter(s => s.slot < 2), [{ slot: 0, item: 'cobblestone', count: 64 }, { slot: 1, item: 'cobblestone', count: 17 }], 'slots stay where they are in the game');
    assert.equal(c[0].slots.some(s => s.slot === 40 && s.item === 'torch'), w === 'new');
  }
  const near = await post('api/player/world', { path: path.join(worlds, 'new'), near: false });
  assert.equal(near.body.player.items.cobblestone, 81);
  assert.match((await post('api/player/world', { path: '/' })).body.error, /not a Minecraft Java world/);
});
test('a linked world is read again whenever the game saves', async () => {
  const copy = path.join(home, 'linked'); fs.cpSync(path.join(worlds, 'old'), copy, { recursive: true });
  await post('api/player/world', { path: copy, near: false });
  assert.equal((await get('api/player')).source.live, true);
  assert.equal((await get('api/player')).items.cobblestone, 81);
  // The game saves: here the same player suddenly carries what the other fixture world's player has.
  const { readNbt, writeNbt, tag } = await import('../src/nbt.js');
  assert.ok(readNbt(fs.readFileSync(path.join(copy, 'level.dat'))).Data);
  const item = (s, id, n) => tag.compound({ Slot: tag.byte(s), id: tag.string(`minecraft:${id}`), Count: tag.byte(n) });
  fs.writeFileSync(path.join(copy, 'level.dat'), writeNbt('', { Data: tag.compound({ LevelName: tag.string('linked'), Player: tag.compound({ Inventory: tag.list('compound', [item(4, 'glass', 12)]) }) }) }));
  let p; for (let i = 0; i < 60; i++) { p = await get('api/player'); if (p.items.glass) break; await new Promise(r => setTimeout(r, 100)); }
  assert.deepEqual(p.items, { glass: 12 });
  assert.equal((await post('api/player/unlink', {})).body.source.live, false);
  await post('api/player', { items: { stone: 1 } });
  assert.deepEqual([(await get('api/player')).source.type, (await get('api/player')).containers], ['manual', null]);
});
test('resources can be set, added to and cleared', async () => {
  assert.deepEqual((await post('api/player', { items: { oak_log: 5 } })).body.items, { oak_log: 5 });
  assert.deepEqual((await post('api/player', { items: { oak_log: 3, sand: 2 }, add: true })).body.items, { oak_log: 8, sand: 2 });
  assert.deepEqual((await post('api/player', { items: { oak_log: -8 }, add: true })).body.items, { sand: 2 });
  assert.equal((await post('api/player', { items: { '../x': 1 } })).status, 400);
  assert.deepEqual((await post('api/player', { items: { future_block: 4, sand: 1 } })).body.strangers, ['future_block']);
});
test('fitting saves a new version and restoring brings the old one back', async () => {
  await post('api/player', { mode: 'survival', items: { spruce_log: 700, cobblestone: 2500, birch_planks: 900, sand: 256, coal: 256, iron_ingot: 64, stone_bricks: 700, andesite: 300 } });
  const id = 'inn-with-a-tower', { body } = await post(`api/builds/${id}/fit`, {});
  assert.equal(body.version, 2);
  assert.ok(body.after > body.before + 0.3, `${body.before} -> ${body.after}`);
  assert.equal((await get(`api/builds/${id}`)).swapped, true);
  assert.equal((await post(`api/builds/${id}/restore`, { version: 1 })).body.version, 3);
  assert.equal((await get(`api/builds/${id}`)).swapped, false);
});
test('keys are stored privately and never sent back', async () => {
  const secret = 'sk-test-THIS-IS-SECRET';
  const { body } = await post('api/providers', { id: 'openai', key: secret, use: true });
  const p = body.providers.find(x => x.id === 'openai');
  assert.deepEqual([body.current, p.hasKey, p.state], ['openai', true, 'ready']);
  assert.ok(!JSON.stringify(body).includes(secret) && !JSON.stringify(await get('api/providers')).includes(secret));
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(home, 'settings.json')).mode & 0o777, 0o600);
  assert.match((await post('api/providers', { id: 'custom', url: 'file:///etc/passwd' })).body.error, /http/);
  await post('api/providers', { id: 'openai', key: '' });
  assert.equal((await get('api/providers')).providers.find(x => x.id === 'openai').state, 'key');
  assert.equal((await post('api/job', { text: 'hi' })).body.error, 'key', 'nothing starts without a key');
});
test('open viewers hear about changes, also from other processes', async () => {
  const r = await fetch(`${url}api/events`), reader = r.body.getReader(), seen = [];
  const wait = async want => { for (let i = 0; i < 40; i++) { const { value } = await Promise.race([reader.read(), new Promise((_, no) => setTimeout(() => no(new Error(`no ${want} event`)), 4000))]); seen.push(new TextDecoder().decode(value)); if (seen.join('').includes(want)) return; } };
  await post('api/player', { mode: 'creative' });
  await wait('"player"');
  const dir = path.join(home, 'builds', 'from-elsewhere');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'v1.json'), JSON.stringify({ name: 'x', parts: [{ name: 'a', ops: [{ type: 'set', at: [0, 0, 0], block: 'stone' }] }] }));
  await wait('"from-elsewhere"');
  await reader.cancel();
});

test('screens are in English, with Korean beside every text', () => {
  const read = f => fs.readFileSync(new URL(`../viewer/${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(read('index.html').replace(/data-ko[a-z-]*="[^"]*"/g, ''), /[가-힣]/);
  for (const f of ['app', 'make', 'items-page', 'ui', 'gui', 'state']) for (const [i, line] of read(`${f}.js`).split('\n').entries()) if (/[가-힣]/.test(line) && !line.includes('.exec(')) assert.match(line, /\bt\(/, `${f}.js:${i + 1} has Korean without English`);
});
