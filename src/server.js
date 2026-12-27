#!/usr/bin/env node
// MCP server: gives Claude Code, Codex, Grok Build and any other MCP client the OpenCraft tools.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { TOOLS, callTool, viewer } from './tools.js';

// When the OpenCraft app starts this server for its own chat, the viewer is already open.
if (!viewer.url) {
  const { serve } = await import('./web.js');
  await serve().catch(e => console.error(`viewer not started: ${e.message}`));
}

const server = new McpServer({ name: 'opencraft', version: '0.2.0' }, {
  instructions: 'OpenCraft designs Minecraft Java builds from words or pictures, shows them in 3D layer by layer, and exports them to the game. Read `guide` once before the first build, and `get_player` to learn whether the player is in creative or survival and what they own. After creating or editing, study the returned picture, fix what looks wrong, and repeat before showing the person the viewer link.',
});
for (const t of TOOLS) server.registerTool(t.name, { description: t.description, inputSchema: t.input, annotations: t.annotations }, args => callTool(t.name, args));

await server.connect(new StdioServerTransport());
// The AI tool closes this pipe when it quits. The viewer would otherwise keep running with nobody to serve.
process.stdin.on('close', () => process.exit(0));
console.error(`OpenCraft ready. Viewer: ${viewer.url || 'none'}`);
