// The order a player would build in.
import { materials } from './items.js';

export const kindOf = (b, i) => b.kinds[b.parts[i]];
export const layerOf = (b, i) => Math.floor(i / (b.size[0] * b.size[2]));

/** One step is one part in one layer, bottom to top. Landscaping comes after the building is done, land is skipped. */
export function stepsOf(b, on = () => true) {
  const map = new Map();
  for (let i = 0; i < b.blocks.length; i++) {
    if (!b.blocks[i] || !on(i) || kindOf(b, i) === 'terrain') continue;
    const y = layerOf(b, i), part = b.parts[i], k = `${y}|${part}`;
    if (!map.has(k)) map.set(k, { y, part, late: kindOf(b, i) === 'landscape' ? 1 : 0, cells: [] });
    map.get(k).cells.push(i);
  }
  const steps = [...map.values()].sort((a, z) => a.late - z.late || a.y - z.y || a.part - z.part);
  for (const s of steps) s.items = materials(b, s.cells);
  return steps;
}
