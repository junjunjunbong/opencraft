// Tools the player already has: Claude Code, Codex and Grok Build. Each is started exactly as installed, signed in the
// way the player signed in, and is given the OpenCraft tools and nothing else: no files, no shell, no other servers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { spawn } from 'cross-spawn';
import { HOME } from '../home.js';
import { viewer, session, TOOLS, schemaOf } from '../tools.js';
import { check, cleanEnv, modelOf, GROK_ENV } from './providers.js';
import { AgentError } from './api.js';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));
const serverEnv = () => ({ OPENCRAFT_PICTURES: JSON.stringify(session.pictures), ...(process.env.OPENCRAFT_TRACE ? { OPENCRAFT_TRACE: process.env.OPENCRAFT_TRACE } : {}), OPENCRAFT_HOME: HOME, OPENCRAFT_VIEWER: viewer.url || 'http://localhost:4180/' });
const short = name => name.replace(/^mcp__opencraft__|^opencraft__/, '');

async function start(id, build, { signal, env = {} }) {
  const s = await check(id, true);
  if (s.state !== 'ready') throw new AgentError(s.state === 'signin' ? 'signin' : 'missing');
  // An empty folder of its own, so the tool finds no project and no instructions.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencraft-run-')), { args, input } = build(dir);
  const p = spawn(s.bin, args, { cwd: dir, env: cleanEnv(env), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let err = '';
  p.stderr.on('data', d => { err = (err + d).slice(-4000); });
  p.stdin.on('error', () => {}); // the tool may quit before it has read everything
  if (input !== undefined) p.stdin.end(input);
  const stop = () => { p.kill('SIGTERM'); setTimeout(() => p.exitCode === null && p.kill('SIGKILL'), 3000).unref(); };
  signal.addEventListener('abort', stop, { once: true });
  const closed = new Promise(ok => { p.on('error', e => { err += e.message; ok(-1); }); p.on('close', ok); }).finally(() => { signal.removeEventListener('abort', stop); fs.rmSync(dir, { recursive: true, force: true }); });
  return { p, dir, stop, closed, error: () => err.trim().split('\n').slice(-6).join('\n') };
}

const lines = (p, fn) => readline.createInterface({ input: p.stdout }).on('line', l => { let e; try { e = JSON.parse(l); } catch { return; } fn(e); });
/** Turn a tool's own words for a problem into one the viewer can explain. */
const reason = t => (/log ?in|sign ?in|unauthori|authenticat|401/i.test(t) ? 'signin' : /limit|quota|429|credits?\b/i.test(t) ? 'limit' : /model.*(not|unknown|unsupported|exist)/i.test(t) ? 'model' : 'failed');

export async function runClaude({ p: info, system, prompt, images, on, signal }) {
  const message = { type: 'user', message: { role: 'user', content: [...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), { type: 'text', text: prompt }] } };
  const run = await start('claude-code', () => ({
    input: `${JSON.stringify(message)}\n`,
    args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--mcp-config', JSON.stringify({ mcpServers: { opencraft: { command: process.execPath, args: [SERVER], env: serverEnv() } } }), '--strict-mcp-config',
      '--tools', '', '--allowedTools', 'mcp__opencraft', '--disallowedTools', 'mcp__opencraft__guide', '--permission-mode', 'dontAsk',
      // The player's own settings still apply, because they may hold how they sign in. Hooks, skills and personal notes do not.
      '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}', '--disable-slash-commands', '--no-session-persistence',
      '--system-prompt', system, ...(modelOf(info) ? ['--model', modelOf(info)] : [])],
  }), { signal, env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } });
  let result = null, fail = null;
  lines(run.p, e => {
    if (e.type === 'system' && e.subtype === 'init' && !e.mcp_servers?.some(s => s.name === 'opencraft' && s.status !== 'failed')) { fail = new AgentError('tools'); run.stop(); }
    else if (e.type === 'stream_event') {
      const v = e.event;
      if (v.type === 'content_block_start') on(v.content_block.type === 'text' ? { type: 'break' } : { type: v.content_block.type === 'tool_use' ? 'writing' : 'thinking', n: 0 });
      else if (v.type === 'content_block_delta' && v.delta.type === 'text_delta') on({ type: 'text', text: v.delta.text });
      else if (v.type === 'content_block_delta' && v.delta.type === 'input_json_delta') on({ type: 'writing', n: v.delta.partial_json.length });
    } else if (e.type === 'assistant') { for (const c of e.message?.content || []) if (c.type === 'tool_use') on({ type: 'tool', name: short(c.name), args: c.input }); } else if (e.type === 'result') result = e;
  });
  await run.closed;
  if (signal.aborted) throw new AgentError('stopped');
  if (fail) throw fail;
  if (!result) throw new AgentError(reason(run.error()), run.error());
  if (result.is_error || result.subtype !== 'success') { const t = String(result.result || result.subtype); throw new AgentError(reason(t), t); }
}

export async function runCodex({ p: info, system, prompt, images, on, signal }) {
  const env = serverEnv(), toml = JSON.stringify; // JSON strings and lists are valid TOML
  const run = await start('codex', dir => {
    const files = images.map((i, n) => { const f = path.join(dir, `picture-${n + 1}.${i.type.split('/')[1]}`); fs.writeFileSync(f, Buffer.from(i.data, 'base64')); return f; });
    return {
      input: prompt,
      args: ['exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '-s', 'read-only', '-C', dir,
        ...['shell_tool', 'unified_exec', 'apps', 'plugins', 'image_generation', 'multi_agent', 'hooks', 'memories', 'view_image'].flatMap(f => ['--disable', f]),
        '-c', 'approval_policy="never"', '-c', `developer_instructions=${toml(system)}`,
        '-c', `mcp_servers.opencraft.command=${toml(process.execPath)}`, '-c', `mcp_servers.opencraft.args=${toml([SERVER])}`,
        '-c', `mcp_servers.opencraft.env={${Object.entries(env).map(([k, v]) => `${k}=${toml(v)}`).join(',')}}`,
        '-c', 'mcp_servers.opencraft.default_tools_approval_mode="approve"', '-c', 'mcp_servers.opencraft.tool_timeout_sec=300', '-c', 'mcp_servers.opencraft.startup_timeout_sec=30',
        ...(modelOf(info) ? ['-m', modelOf(info)] : []), ...files.flatMap(f => ['-i', f]), '-'],
    };
  }, { signal });
  let ok = false, fail = null;
  on({ type: 'thinking' });
  lines(run.p, e => {
    const i = e.item || {};
    if (e.type === 'item.started' && i.type === 'mcp_tool_call') on({ type: 'tool', name: short(i.tool), args: i.arguments });
    else if (e.type === 'item.completed' && i.type === 'agent_message') { on({ type: 'break' }); on({ type: 'text', text: i.text }); on({ type: 'thinking' }); } else if (e.type === 'item.completed' && i.type === 'mcp_tool_call') on({ type: 'thinking' });
    else if (e.type === 'turn.completed') ok = true;
    else if (e.type === 'turn.failed' || e.type === 'error') fail = e.error?.message || e.message || 'failed';
  });
  await run.closed;
  if (signal.aborted) throw new AgentError('stopped');
  if (!ok) { const t = fail || run.error(); throw new AgentError(reason(t), t); }
}

// Grok looks tools up one by one before it uses them. With the usual ones at hand it can start at once.
const READY = `The tools are reached with use_tool. These need no search_tool first:\n${['create_build', 'edit_build'].map(n => { const t = TOOLS.find(x => x.name === n); return `- opencraft__${n}: ${t.description} Input: ${JSON.stringify(schemaOf(t))}`; }).join('\n')}`;

/** Grok Build speaks the Agent Client Protocol: JSON-RPC over stdin and stdout. */
export async function runGrok({ p: info, system, prompt, images, measured, on, signal }) {
  const run = await start('grok-build', dir => {
    // The profile leaves only the two tools Grok uses to reach MCP servers.
    const f = path.join(dir, 'opencraft.md');
    fs.writeFileSync(f, `---\nname: opencraft\ndescription: Designs Minecraft builds with the OpenCraft tools\ntools: search_tool, use_tool\n---\n${system}\n\n${READY}\n`);
    // Buildings in pictures are measured by the tools, which leaves little to think about.
    return { args: ['agent', '--no-leader', '--reasoning-effort', process.env.OPENCRAFT_GROK_EFFORT || (measured ? 'low' : 'medium'), ...(modelOf(info) ? ['--model', modelOf(info)] : []), '--agent-profile', f, 'stdio'] };
  }, { signal, env: GROK_ENV });
  let n = 0, speaking = false;
  const waiting = new Map(), send = m => run.p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  const call = (method, params) => new Promise((ok, no) => { const id = ++n; waiting.set(id, { ok, no }); send({ id, method, params }); });
  const target = u => u?.rawInput?.tool_name || u?.title || '';
  lines(run.p, m => {
    if (m.method === 'session/request_permission') {
      // Only OpenCraft's own tools may run.
      const mine = /^opencraft__/.test(target(m.params.toolCall)), want = mine ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always'], o = want.map(k => m.params.options.find(x => x.kind === k)).find(Boolean);
      send({ id: m.id, result: { outcome: o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' } } });
    } else if (m.method && m.id !== undefined) send({ id: m.id, error: { code: -32601, message: 'Not supported' } });
    else if (m.method === 'session/update') {
      const u = m.params.update;
      if (u.sessionUpdate === 'agent_message_chunk') { if (!speaking) on({ type: 'break' }); speaking = true; on({ type: 'text', text: u.content?.text || '' }); return; }
      if (u.sessionUpdate === 'agent_thought_chunk') { speaking = false; on({ type: 'thinking' }); }
      if (u.sessionUpdate === 'tool_call') { speaking = false; const t = target(u); if (/^opencraft__/.test(t)) on({ type: 'tool', name: short(t), args: u.rawInput?.tool_input }); }
    } else if (waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new AgentError(reason(JSON.stringify(m.error)), m.error.data?.message || m.error.message)) : w.ok(m.result); }
  });
  const quit = run.closed.then(() => { throw new AgentError(signal.aborted ? 'stopped' : reason(run.error()), run.error()); });
  quit.catch(() => {});
  try {
    on({ type: 'thinking' });
    await Promise.race([quit, call('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'opencraft', version: '0.2.0' } })]);
    const s = await Promise.race([quit, call('session/new', { cwd: run.dir, mcpServers: [{ name: 'opencraft', command: process.execPath, args: [SERVER], env: Object.entries(serverEnv()).map(([name, value]) => ({ name, value })) }] })]);
    const r = await Promise.race([quit, call('session/prompt', { sessionId: s.sessionId, prompt: [{ type: 'text', text: prompt }, ...images.map(i => ({ type: 'image', mimeType: i.type, data: i.data }))] })]);
    if (r.stopReason === 'refusal') throw new AgentError('refused');
    if (r.stopReason === 'max_tokens' || r.stopReason === 'max_turn_requests') throw new AgentError('cut', r.stopReason);
  } finally { run.stop(); await run.closed.catch(() => {}); }
}
