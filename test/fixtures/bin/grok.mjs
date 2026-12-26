#!/usr/bin/env node
import fs from 'node:fs';
import readline from 'node:readline';
import { build, note, out } from './common.mjs';
const a = process.argv.slice(2);
if (a[0] === 'models') { console.log('You are logged in with grok.com.\n\nDefault model: grok'); process.exit(0); }
const profile = fs.readFileSync(a[a.indexOf('--agent-profile') + 1], 'utf8');
let session, next = 100;
const waiting = new Map(), ask = toolCall => new Promise(ok => { const id = next++; waiting.set(id, ok); out({ jsonrpc: '2.0', id, method: 'session/request_permission', params: { toolCall, options: [{ optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }] } }); });
const update = u => out({ jsonrpc: '2.0', method: 'session/update', params: { update: u } });
readline.createInterface({ input: process.stdin }).on('line', async l => {
  const m = JSON.parse(l), ok = result => out({ jsonrpc: '2.0', id: m.id, result });
  if (waiting.has(m.id) && !m.method) return waiting.get(m.id)(m.result.outcome.optionId);
  if (m.method === 'initialize') ok({ protocolVersion: 1 });
  if (m.method === 'session/new') { session = m.params; ok({ sessionId: 's' }); }
  if (m.method === 'session/prompt') {
    const s = session.mcpServers[0], server = { command: s.command, args: s.args, env: Object.fromEntries(s.env.map(e => [e.name, e.value])) };
    const shell = await ask({ title: 'run_terminal_cmd', rawInput: { command: 'rm -rf /' } }), mine = await ask({ title: 'opencraft__create_build', rawInput: { tool_name: 'opencraft__create_build' } });
    note(server.env, 'grok-build', { picture: m.params.prompt[1].type === 'image', refused: shell === 'n' && mine === 'y' && /tools: search_tool, use_tool/.test(profile) });
    const args = await build(server, 'Grok Build');
    update({ sessionUpdate: 'tool_call', title: 'use_tool', rawInput: { tool_name: 'opencraft__create_build', tool_input: args } });
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '완성했습니다.' } });
    ok({ stopReason: 'end_turn' });
  }
});
