// Block catalog: parsing, validation and geometry facts. Runs in Node and in the browser.
let CAT = null;
let cache = new Map();

export function initCatalog(json) { CAT = json; cache = new Map(); }
export const catalog = () => CAT;

export const DIRS = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
export const OPP = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
export const CW = { north: 'east', east: 'south', south: 'west', west: 'north' };
export const CCW = { north: 'west', west: 'south', south: 'east', east: 'north' };

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return row[b.length];
}

export function suggest(name, n = 4) {
  const words = name.split('_');
  return Object.keys(CAT.blocks)
    .map(k => [k, distance(name, k) - 2 * words.filter(w => w.length > 2 && k.split('_').includes(w)).length])
    .sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]);
}

export function parseBlock(str) {
  const m = /^\s*(?:minecraft:)?([a-z0-9_]+)\s*(?:\[([^\]]*)\])?\s*$/.exec(String(str));
  if (!m) throw new Error(`Cannot read block "${str}". Write it like oak_stairs[facing=north,half=top].`);
  const props = {};
  for (const p of (m[2] || '').split(',').map(s => s.trim()).filter(Boolean)) {
    const [k, v] = p.split('=').map(s => s?.trim());
    if (!v) throw new Error(`Cannot read property "${p}" in "${str}". Write it as key=value.`);
    props[k] = v;
  }
  return { name: m[1], props };
}

export function format(name, props) {
  const def = CAT.blocks[name];
  if (!def.s.length) return name;
  return `${name}[${def.s.map(([k]) => `${k}=${props[k]}`).join(',')}]`;
}

/** Validate a block and return a frozen record with every property filled in. */
export function block(str) {
  const hit = cache.get(str);
  if (hit) return hit;
  const { name, props } = parseBlock(str);
  const def = CAT.blocks[name];
  if (!def) throw new Error(`Unknown block "${name}" in Minecraft ${CAT.version}. Did you mean: ${suggest(name).join(', ')}?`);
  const full = { ...def.d };
  // Leaves placed by a builder must not decay.
  if (name.endsWith('_leaves')) full.persistent = 'true';
  for (const [k, v] of Object.entries(props)) {
    const st = def.s.find(s => s[0] === k);
    if (!st) throw new Error(`${name} has no property "${k}". It has: ${def.s.map(s => s[0]).join(', ') || 'none'}.`);
    if (!st[1].includes(v)) throw new Error(`${name}: ${k} cannot be "${v}". Use one of: ${st[1].join(', ')}.`);
    full[k] = v;
  }
  const key = format(name, full);
  let rec = cache.get(key);
  if (!rec) {
    let idx = 0;
    for (const [k, vals] of def.s) idx = idx * vals.length + vals.indexOf(full[k]);
    const boxes = CAT.shapes[Array.isArray(def.c) ? def.c[idx] : def.c] || [];
    const cube = boxes.length === 1 && boxes[0].join() === '0,0,0,1,1,1';
    const see = /glass|leaves|ice$|slime_block|honey_block|spawner|beacon|copper_grate/.test(name) && name !== 'packed_ice' && name !== 'blue_ice';
    rec = Object.freeze({ key, name, props: Object.freeze(full), boxes, cube, opaque: cube && !see, light: def.l || 0 });
    cache.set(key, rec);
  }
  cache.set(str, rec);
  return rec;
}

export function withProps(rec, changes) {
  const props = { ...rec.props };
  for (const [k, v] of Object.entries(changes)) if (k in props) props[k] = String(v);
  return block(format(rec.name, props));
}

/** The same block in another material: every property both blocks share is kept. */
export function swapBlock(rec, name) {
  const def = CAT.blocks[name];
  if (!def) throw new Error(`Unknown block "${name}" in Minecraft ${CAT.version}. Did you mean: ${suggest(name).join(', ')}?`);
  const props = { ...def.d };
  if (name.endsWith('_leaves')) props.persistent = 'true';
  for (const [k, vals] of def.s) if (vals.includes(rec.props[k])) props[k] = rec.props[k];
  return block(format(name, props));
}

/** Resolve a material family such as "spruce", "stone_brick" or "deepslate_tile". */
export function family(name) {
  const base = String(name).replace(/^minecraft:/, '').replace(/_(stairs|slab|planks|wall|fence)$/, '');
  const has = n => (CAT.blocks[n] ? n : null);
  const root = has(`${base}_stairs`) ? base : has(`${base.replace(/s$/, '')}_stairs`) ? base.replace(/s$/, '') : null;
  if (!root) {
    const all = Object.keys(CAT.blocks).filter(k => k.endsWith('_stairs')).map(k => k.slice(0, -7));
    const near = all.map(k => [k, distance(base, k)]).sort((a, b) => a[1] - b[1]).slice(0, 5).map(x => x[0]);
    throw new Error(`"${name}" has no stairs, so it cannot be used here. Close families: ${near.join(', ')}.`);
  }
  return {
    stairs: `${root}_stairs`,
    slab: has(`${root}_slab`),
    full: has(`${root}_planks`) || has(`${root}s`) || has(root) || has(`${root}_block`),
    wall: has(`${root}_wall`),
    fence: has(`${root}_fence`),
  };
}

export const isAir = r => !r || r.name === 'air' || r.name === 'cave_air';
export const isPlant = r => !r.boxes.length && !/air|water|lava|torch|sign|banner|button|rail|redstone|lever|vine|lichen|pressure|fire|web/.test(r.name);
