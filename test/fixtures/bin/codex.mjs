#!/usr/bin/env node
import fs from 'node:fs';
import { build, note, out, input } from './common.mjs';
const a = process.argv.slice(2), all = n => a.flatMap((x, i) => (x === n ? [a[i + 1]] : []));
if (a[0] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); }
await input();
const c = Object.fromEntries(all('-c').map(x => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]));
const env = Object.fromEntries([...c['mcp_servers.opencraft.env'].matchAll(/(\w+)=("(?:[^"\\]|\\.)*")/g)].map(m => [m[1], JSON.parse(m[2])]));
note(env, 'codex', { picture: fs.statSync(all('-i')[0]).size > 20, refused: a.includes('--ignore-user-config') && all('--disable').includes('shell_tool') && all('-s')[0] === 'read-only' });
const args = await build({ command: JSON.parse(c['mcp_servers.opencraft.command']), args: JSON.parse(c['mcp_servers.opencraft.args']), env }, 'Codex');
out({ type: 'item.started', item: { type: 'mcp_tool_call', server: 'opencraft', tool: 'create_build', arguments: args } });
out({ type: 'item.completed', item: { type: 'agent_message', text: '완성했습니다.' } });
out({ type: 'turn.completed', usage: {} });
