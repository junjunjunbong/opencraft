#!/usr/bin/env node
import { build, note, out, input } from './common.mjs';
const a = process.argv.slice(2), opt = n => a[a.indexOf(n) + 1];
if (a[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'pro' })); process.exit(0); }
const msg = JSON.parse(await input()), server = JSON.parse(opt('--mcp-config')).mcpServers.opencraft;
note(server.env, 'claude-code', { picture: msg.message.content[0].type === 'image', refused: opt('--tools') === '' && a.includes('--strict-mcp-config') && opt('--allowedTools') === 'mcp__opencraft' && /disableAllHooks/.test(opt('--settings')) });
out({ type: 'system', subtype: 'init', mcp_servers: [{ name: 'opencraft', status: 'connected' }] });
const args = await build(server, 'Claude Code');
out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__opencraft__create_build', input: args }] } });
out({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } });
out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '완성했습니다.' } } });
out({ type: 'result', subtype: 'success', is_error: false, result: '완성했습니다.' });
