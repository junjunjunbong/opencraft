// The built-in chat against stand-ins for every provider: the same request must end in a saved build each time.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-')), bins = fileURLToPath(new URL('./fixtures/bin', import.meta.url));
Object.assign(process.env, { OPENCRAFT_HOME: home, OPENCRAFT_NO_EXAMPLES: '1', OPENCRAFT_CLAUDE_BIN: `${bins}/claude.mjs`, OPENCRAFT_CODEX_BIN: `${bins}/codex.mjs`, OPENCRAFT_GROK_BIN: `${bins}/grok.mjs`, OPENCRAFT_VIEWER: 'http://localhost:1/' });
const { events } = await import('../src/home.js');
const { configure } = await import('../src/agent/providers.js');
const { setPlayer } = await import('../src/player.js');
const job = await import('../src/agent/job.js');
const store = await import('../src/store.js');

const hut = n => ({ name: `Hut ${n}`, parts: [{ name: 'Walls', ops: [{ type: 'box', mode: 'walls', from: [0, 0, 0], to: [4, 2, 4], block: 'oak_planks' }] }] });
const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const run = (text, extra = {}) => new Promise((ok, no) => {
  const on = e => { if (e.type === 'job' && e.job.state !== 'running') { events.off('event', on); ok(structuredClone(e.job)); } };
  events.on('event', on);
  job.start({ text, ...extra }).catch(e => { events.off('event', on); no(e); });
});
/** A server that answers each request with the next script and keeps what it was sent. */
async function fake(scripts) {
  const got = [], s = http.createServer(async (req, res) => {
    let t = ''; for await (const c of req) t += c;
    // Checking whether a local server runs asks for its model list, which is not part of the script.
    if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"data":[]}'); }
    const body = t ? JSON.parse(t) : null; got.push({ url: req.url, headers: req.headers, body });
    const step = scripts[got.length - 1] || scripts.at(-1);
    if (step.status) { res.writeHead(step.status, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(step.json)); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const e of step) res.write(typeof e === 'string' ? `data: ${e}\n\n` : `${e.type ? `event: ${e.type}\n` : ''}data: ${JSON.stringify(e)}\n\n`);
    if (step.hang) return; // left open until the client goes away
    res.end();
  });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  return { got, url: `http://127.0.0.1:${s.address().port}`, close: () => { s.closeAllConnections(); s.close(); } };
}
const cut = (s, n = 40) => s.match(new RegExp(`[\\s\\S]{1,${n}}`, 'g'));
function check(j, provider, name) {
  assert.equal(j.state, 'done', JSON.stringify(j.error));
  assert.equal(j.provider, provider);
  assert.ok(j.steps.some(s => s.kind === 'do' && s.tool === 'create_build' && s.name === name), JSON.stringify(j.steps));
  assert.match(j.steps.at(-1).text, /완성/);
  assert.equal(store.load(j.saved).build.name, name);
  const chat = job.chatOf(j.saved);
  assert.deepEqual([chat[0].who, chat[1].who, chat[1].provider], ['me', 'ai', provider]);
}

const claudeTurn = (blocks, stop) => [
  { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
  ...blocks.flatMap((b, i) => (b.text
    ? [{ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }, ...cut(b.text, 5).map(t => ({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: t } }))]
    : [{ type: 'content_block_start', index: i, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }, ...cut(JSON.stringify(b.input)).map(t => ({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: t } }))]).concat({ type: 'content_block_stop', index: i })),
  { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 9 } }, { type: 'message_stop' }];

test('Claude API through the official SDK', async () => {
  const s = await fake([claudeTurn([{ text: '집을 짓겠습니다.' }, { id: 't1', name: 'create_build', input: hut('A') }], 'tool_use'), claudeTurn([{ id: 't2', name: 'look', input: { id: 'hut-a', views: ['north-west', [10, 60]] } }], 'tool_use'), claudeTurn([{ text: '작은 집을 완성했습니다.' }], 'end_turn')]);
  process.env.OPENCRAFT_ANTHROPIC_URL = s.url;
  configure({ id: 'anthropic', key: 'test-key', use: true });
  check(await run('작은 집', { images: [{ type: 'image/png', data: pixel }] }), 'Claude API', 'Hut A');
  const [a, b, c] = s.got.map(g => g.body);
  assert.equal(s.got[0].headers.authorization || `Bearer ${s.got[0].headers['x-api-key']}`, 'Bearer test-key');
  assert.deepEqual([a.model, a.stream, a.fallbacks, a.output_config.effort, 'thinking' in a, 'temperature' in a], ['claude-opus-5-6', true, 'default', 'medium', false, false]);
  assert.match(s.got[0].headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.ok(a.tools.length >= 13 && a.tools.every(t => t.eager_input_streaming && t.input_schema.type === 'object'));
  assert.equal(a.messages[0].content[0].source.media_type, 'image/png', 'the picture goes along');
  assert.match(a.messages[0].content.at(-1).text, /Mode: creative[\s\S]*picture 1 with a ruler/);
  assert.equal(b.messages.length, 3);
  const result = b.messages[2].content[0];
  assert.equal(result.tool_use_id, 't1');
  assert.ok(result.content.some(x => x.type === 'image'), 'the model sees its own build');
  assert.equal(c.messages[4].content[0].content.filter(x => x.type === 'image').length, 2);
  assert.ok(store.reference('hut-a'), 'the picture is kept next to the build');
  s.close();
});

const responses = (output, extra = {}) => [
  ...output.flatMap((o, i) => (o.type === 'function_call' ? [{ type: 'response.output_item.added', output_index: i, item: { ...o, arguments: '' } }, ...cut(o.arguments).map(d => ({ type: 'response.function_call_arguments.delta', output_index: i, delta: d }))] : o.type === 'message' ? [{ type: 'response.output_item.added', output_index: i, item: o }, { type: 'response.output_text.delta', delta: o.content[0].text }] : [])),
  { type: 'response.completed', response: { status: 'completed', output, ...extra } }];
const say = t => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: t }] }), fn = (id, name, args) => ({ type: 'function_call', id: `fc_${id}`, call_id: id, name, arguments: JSON.stringify(args) });
for (const [id, name, inside] of [['openai', 'OpenAI API', true], ['xai', 'xAI API', false]]) test(`${name} through the Responses protocol`, async () => {
  const s = await fake([responses([{ type: 'reasoning', id: 'r1', encrypted_content: 'xyz' }, fn('c1', 'create_build', hut(id))]), responses([say('완성했습니다.')])]);
  configure({ id, key: 'k', url: s.url, use: true });
  check(await run('집'), name, `Hut ${id}`);
  const [a, b] = s.got.map(g => g.body);
  assert.deepEqual([s.got[0].url, s.got[0].headers.authorization, a.store, a.stream], ['/responses', 'Bearer k', false, true]);
  assert.deepEqual(b.input.slice(1, 3).map(i => i.type), ['reasoning', 'function_call'], 'reasoning is sent back with the call');
  const out = b.input[3];
  if (inside) assert.ok(out.output.some(o => o.type === 'input_image'));
  else { assert.equal(typeof out.output, 'string'); assert.ok(b.input[4].content.some(o => o.type === 'input_image')); }
  s.close();
});

const chat = (deltas, why) => [...deltas.map(d => ({ choices: [{ index: 0, delta: d }] })), { choices: [{ index: 0, delta: {}, finish_reason: why }] }, '[DONE]'];
const toolDeltas = (id, name, args, extra = {}) => [{ tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: '' }, ...extra }] }, ...cut(JSON.stringify(args)).map(t => ({ tool_calls: [{ index: 0, function: { arguments: t } }] }))];
test('Gemini, OpenRouter, Ollama and others through chat completions', async () => {
  const s = await fake([chat(toolDeltas('c1', 'create_build', hut('G'), { extra_content: { google: { thought_signature: 'sig' } } }), 'tool_calls'), chat([{ content: '완성' }, { content: '했습니다.' }], 'stop')]);
  configure({ id: 'gemini', key: 'k', url: s.url, use: true });
  check(await run('집'), 'Gemini API', 'Hut G');
  const b = s.got[1].body;
  assert.equal(b.messages[2].tool_calls[0].extra_content.google.thought_signature, 'sig', 'provider extras are returned');
  assert.deepEqual(b.messages.slice(3).map(m => m.role), ['tool', 'user']);
  assert.ok(b.messages[4].content.some(c => c.type === 'image_url'));
  assert.ok(!JSON.stringify(b.tools).includes('propertyNames') && !JSON.stringify(b.tools).includes('$schema') && !JSON.stringify(b.tools).includes('prefixItems'));
  s.close();
});
test('models that cannot see go on without pictures', async () => {
  const s = await fake([chat(toolDeltas('c1', 'create_build', hut('B')), 'tool_calls'), { status: 400, json: { error: { message: 'this model does not support image input' } } }, chat([{ content: '완성했습니다.' }], 'stop')]);
  configure({ id: 'custom', url: s.url, model: 'local-model', use: true });
  const j = await run('집');
  check(j, 'Custom', 'Hut B');
  assert.ok(j.steps.some(x => x.kind === 'note' && x.code === 'blind'));
  assert.ok(!JSON.stringify(s.got[2].body.messages).includes('image_url'));
  s.close();
});
test('problems are named so the viewer can explain them', async () => {
  for (const [status, message, code] of [[401, 'bad key', 'key'], [404, 'no such model', 'model'], [402, 'Insufficient credits', 'credit']]) {
    const s = await fake([{ status, json: { error: { message } } }]);
    configure({ id: 'openrouter', key: 'k', url: s.url, model: 'm', use: true });
    const j = await run('집');
    assert.deepEqual([j.state, j.error.code, j.saved], ['failed', code, null]);
    s.close();
  }
  configure({ id: 'openrouter', url: 'http://127.0.0.1:9', key: 'k' });
});
test('a mistake in a tool call goes back to the model, and stopping keeps what was saved', async () => {
  const hang = chat(toolDeltas('c3', 'edit_build', { id: 'hut-s' }).slice(0, 1), null).slice(0, 1); hang.hang = true;
  const s = await fake([chat(toolDeltas('c1', 'create_build', { name: 'x', parts: [{ name: 'a', ops: [{ type: 'box', from: [0, 0, 0], to: [1, 1, 1], block: 'oak_plnks' }] }] }), 'tool_calls'), chat(toolDeltas('c2', 'create_build', hut('S')), 'tool_calls'), hang]);
  configure({ id: 'custom', url: s.url, model: 'm', use: true });
  const wait = run('집');
  for (let i = 0; i < 100 && s.got.length < 3; i++) await new Promise(r => setTimeout(r, 30));
  await assert.rejects(() => job.start({ text: 'again' }), /busy/);
  job.stop();
  const j = await wait;
  assert.match(s.got[1].body.messages.at(-1).content, /Did you mean.*oak_planks/);
  assert.deepEqual([j.state, j.saved], ['stopped', 'hut-s']);
  s.close();
});
test('survival resources and the open build reach the model', async () => {
  setPlayer({ mode: 'survival', items: { spruce_log: 77 } });
  const s = await fake([chat([{ content: '완성했습니다.' }], 'stop')]);
  configure({ id: 'custom', url: s.url, model: 'm', use: true });
  await run('지붕을 더 가파르게', { build: 'hut-a' });
  const t = s.got[0].body.messages[1].content[0].text;
  for (const want of [/Mode: survival/, /77 spruce_log/, /id "hut-a"/, /Person: 작은 집/, /지붕을 더 가파르게$/]) assert.match(t, want);
  assert.equal(job.chatOf('hut-a').length, 4, 'the conversation continues');
  setPlayer({ mode: 'creative' });
  s.close();
});
for (const [id, name] of [['claude-code', 'Claude Code'], ['codex', 'Codex'], ['grok-build', 'Grok Build']]) test(`${name}: started with only OpenCraft's tools`, async () => {
  configure({ id, use: true });
  const j = await run('집', { images: [{ type: 'image/png', data: pixel }] });
  check(j, name, `Hut ${name}`);
  const seen = JSON.parse(fs.readFileSync(path.join(home, `${id}.seen.json`)));
  assert.equal(seen.picture, true, 'the picture arrives');
  assert.equal(seen.refused, true, 'other tools stay closed');
  assert.ok(!fs.existsSync(seen.cwd), 'its folder is cleaned up');
});
