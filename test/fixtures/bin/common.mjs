// Shared by the stand-in tools: connects to the MCP server exactly as the real tool would be told to.
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
export async function build({ command, args, env }, name) {
  const c = new Client({ name: 'stand-in', version: '1' });
  await c.connect(new StdioClientTransport({ command, args, env: { ...process.env, ...env }, stderr: 'ignore' }));
  const input = { name: `Hut ${name}`, parts: [{ name: 'Walls', ops: [{ type: 'box', mode: 'walls', from: [0, 0, 0], to: [4, 2, 4], block: 'oak_planks' }] }] };
  const r = await c.callTool({ name: 'create_build', arguments: input });
  await c.close();
  if (r.isError) throw new Error(r.content[0].text);
  return input;
}
export const note = (env, id, seen) => fs.writeFileSync(path.join(env.OPENCRAFT_HOME, `${id}.seen.json`), JSON.stringify({ cwd: process.cwd(), ...seen }));
export const out = e => process.stdout.write(`${JSON.stringify(e)}\n`);
export const input = async () => { let t = ''; for await (const c of process.stdin) t += c; return t; };
