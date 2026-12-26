// Builds data/blocks.json (names, states, defaults, collision shapes) from minecraft-data.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const md = createRequire(import.meta.url)('minecraft-data');
const version = process.argv[2] || '1.21.4';
const d = md(version);
const shapes = d.blockCollisionShapes;
const blocks = {};
for (const b of d.blocksArray) {
  const states = b.states.map(s => [s.name, s.type === 'bool' ? ['true', 'false'] : (s.values || Array.from({ length: s.num_values }, (_, i) => String(i))).map(String)]);
  let idx = b.defaultState - b.minStateId;
  const def = {};
  for (let i = states.length - 1; i >= 0; i--) {
    const vals = states[i][1];
    def[states[i][0]] = vals[idx % vals.length];
    idx = Math.floor(idx / vals.length);
  }
  const e = { s: states, d: def, c: shapes.blocks[b.name] ?? 0, id: b.displayName };
  if (b.transparent) e.t = 1;
  if (b.emitLight) e.l = b.emitLight;
  blocks[b.name] = e;
}
fs.writeFileSync('data/blocks.json', JSON.stringify({ version, dataVersion: d.version.dataVersion, shapes: shapes.shapes, blocks }));
console.log(version, Object.keys(blocks).length, 'blocks', (fs.statSync('data/blocks.json').size / 1024 | 0) + 'KB');
