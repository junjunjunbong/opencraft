#!/usr/bin/env node
// opencraft            open the app in the browser
// opencraft mcp        run as an MCP server, for Claude Code, Codex, Grok Build and others
// opencraft connect    show how to add OpenCraft to those tools
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const [command = 'open'] = process.argv.slice(2), server = fileURLToPath(new URL('../src/server.js', import.meta.url));

if (command === 'mcp') await import('../src/server.js');
else if (command === 'connect') {
  const run = `-- node "${server}"`;
  console.log(['Claude Code', `  claude mcp add --scope user opencraft ${run}`, 'Codex', `  codex mcp add opencraft ${run}`, 'Grok Build', `  grok mcp add opencraft ${run}`, 'Other MCP clients', `  ${JSON.stringify({ mcpServers: { opencraft: { command: 'node', args: [server] } } })}`].join('\n'));
} else if (command === 'open' || command === '--no-open') {
  const { serve } = await import('../src/web.js'), { url } = await serve();
  console.log(`OpenCraft: ${url}\nPress Ctrl+C to stop.`);
  if (command === 'open') {
    const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
} else {
  console.error('Usage: opencraft [mcp | connect]');
  process.exitCode = 1;
}
