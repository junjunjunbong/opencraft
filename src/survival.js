// Survival: what a player can build with what they own, what to craft, and what is still missing.
import { block, swapBlock, catalog } from './blocks.js';
import { itemsFor, isReusable, isItem, materials, recipesOf, alternatives, costOf, usualRecipe, recipeOrder, reachable, collect } from './items.js';
import { stepsOf, kindOf } from './steps.js';
import { tileFor } from './textures.js';

/** A stock of items that crafts whatever is asked of it. Every change can be undone, so options can be tried out. */
class Bench {
  constructor(stock) {
    this.stock = new Map(Object.entries(stock).filter(([, n]) => n > 0));
    this.missing = new Map();
    this.made = new Map();
    this.total = new Map([['short', 0]]);
    this.log = [];
    this.keep = new Map(); // what the build itself still needs, so crafting uses other wood first
    this.fresh();
  }
  /** Start a new request: look again at what the remaining stock can still become. */
  fresh() { this.reach = reachable([...this.stock].filter(([, n]) => n > 0).map(([k]) => k)); this.tries = 0; }
  set(map, k, v) { this.log.push([map, k, map.get(k)]); map.set(k, v); }
  undo(mark) { while (this.log.length > mark) { const [m, k, v] = this.log.pop(); v === undefined ? m.delete(k) : m.set(k, v); } }
  /** Weight of everything that could not be covered so far. */
  get short() { return this.total.get('short'); }
  add(map, k, n) { this.set(map, k, (map.get(k) || 0) + n); }

  take(item, n) {
    const have = this.stock.get(item) || 0, t = Math.min(have, n);
    if (t) this.set(this.stock, item, have - t);
    return n - t;
  }
  miss(item, n) { this.add(this.missing, item, n); this.set(this.total, 'short', this.short + n * Math.min(costOf(item), 1e6)); }

  /** Get n of an item: from the stock, else by crafting from the stock, else from scratch. */
  get(item, n, path = []) {
    n = this.take(item, n);
    if (!n) return;
    if (collect(item) === 'no') return this.miss(item, n);
    const loop = path.includes(item), usual = usualRecipe(item);
    if (!loop && this.reach.has(item) && path.length < 9) {
      let best = null;
      for (const j of recipeOrder(item).slice(0, 6)) {
        const r = recipesOf(item)[j];
        if (this.tries > 150 || !Object.keys(r[2]).some(k => alternatives(k).some(a => this.reach.has(a)))) continue;
        this.tries++;
        const mark = this.log.length, before = this.short;
        this.craft(item, n, j, path);
        if (this.short === before) return;
        const lack = this.short - before;
        this.undo(mark);
        if (!best || lack < best.lack) best = { lack, j };
      }
      // Partly covered still beats starting from nothing, except for things players simply dig up: nobody makes andesite out of quartz.
      if (best && usual >= 0 && best.lack < n * costOf(item) - 1e-6) return this.craft(item, n, best.j, path);
    }
    if (usual < 0 || loop) this.miss(item, n); else this.craft(item, n, usual, path);
  }

  craft(item, n, j, path) {
    const [, out, need] = recipesOf(item)[j], times = Math.ceil(n / out), deeper = [...path, item];
    for (const [k, q] of Object.entries(need)) this.ingredient(k, q * times, deeper);
    if (times * out > n) this.add(this.stock, item, times * out - n);
    this.add(this.made, `${item}|${j}`, times);
  }

  /** An ingredient may allow several items, such as any planks. */
  ingredient(k, n, path) {
    const alts = alternatives(k);
    if (alts.length === 1) return this.get(alts[0], n, path);
    const spare = a => Math.max(0, (this.stock.get(a) || 0) - Math.max(0, this.keep.get(a) || 0));
    for (const a of [...alts].sort((x, y) => spare(y) - spare(x))) { const t = Math.min(n, spare(a)); if (t) { this.take(a, t); n -= t; } if (!n) return; }
    const open = alts.filter(a => !path.includes(a)).sort((x, y) => (this.keep.get(x) > 0) - (this.keep.get(y) > 0) || costOf(x) - costOf(y));
    let best = null;
    for (const a of open.filter(x => this.reach.has(x)).slice(0, 5)) {
      if (this.tries++ > 150) break; // the same budget as recipes, or choices multiply at every level
      const mark = this.log.length, before = this.short;
      this.get(a, n, path);
      if (this.short === before) return;
      const lack = this.short - before;
      this.undo(mark);
      if (!best || lack < best.lack) best = { lack, a };
    }
    this.get(best?.a || open[0] || alts[0], n, path);
  }
}

const TOOL = { cut: 'stonecutter', smelt: 'furnace', strip: 'axe', shear: 'shears', wet: 'water' };
const rows = m => [...m].filter(([, n]) => n > 0).map(([name, count]) => ({ name, count }));

/**
 * Everything needed to turn a stock into the given items.
 * missing: raw things to collect. crafts: what to make, in an order that works. tools: stations and tools it takes.
 */
export function plan(needs, stock) {
  const b = new Bench(stock), rest = [];
  for (const { name, count } of needs) { const left = b.take(name, count); if (left) rest.push([name, left]); }
  for (const [name, left] of rest) { b.fresh(); b.get(name, left); }
  const made = rows(b.made).map(({ name, count }) => { const [item, j] = name.split('|'), [how, out, need] = recipesOf(item)[j]; return { item, how, times: count, count: count * out, need: Object.fromEntries(Object.entries(need).map(([k, q]) => [k, q * count])) }; });
  // Ingredients before the things made from them.
  const makers = new Map(made.map(m => [m.item, m])), depth = new Map();
  const level = (item, seen = []) => {
    if (!makers.has(item) || seen.includes(item)) return 0;
    if (!depth.has(item)) depth.set(item, 1 + Math.max(0, ...Object.keys(makers.get(item).need).flatMap(alternatives).map(a => level(a, [...seen, item]))));
    return depth.get(item);
  };
  made.sort((x, y) => level(x.item) - level(y.item) || y.count - x.count);
  const missing = rows(b.missing).sort((x, y) => y.count - x.count), tools = new Set(made.map(m => TOOL[m.how]).filter(Boolean));
  for (const m of missing) if (collect(m.name) === 'silk') tools.add('silk'); else if (collect(m.name) === 'shears') tools.add('shears');
  const smelts = made.filter(m => m.how === 'smelt').reduce((a, m) => a + m.times, 0);
  return { missing, crafts: made, tools: [...tools], fuel: Math.ceil(smelts / 8), weight: b.short };
}

/** Blocks that cannot be had in survival at all. */
export const impossible = b => materials(b, i => kindOf(b, i) !== 'terrain').filter(m => collect(m.name) === 'no');

export const CAN = 1, CANNOT = 2;
/**
 * Build step by step from the stock, crafting on the way, and see how far it goes.
 * state[i] is CAN or CANNOT for every cell that belongs to a step.
 */
export function simulate(b, stock, steps = stepsOf(b)) {
  const bench = new Bench(stock), state = new Uint8Array(b.blocks.length), recs = b.palette.map(block), need = recs.map(itemsFor), carried = new Set(), dry = new Set();
  for (const s of steps) for (const i of s.cells) for (const [item, n] of need[b.blocks[i]]) bench.keep.set(item, (bench.keep.get(item) || 0) + n);
  let placed = 0, total = 0;
  const report = steps.map(s => {
    const groups = new Map(), lacking = new Map();
    let done = 0, count = 0;
    for (const i of s.cells) { const q = need[b.blocks[i]]; if (!q.length) continue; const k = q.join('+'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
    for (const cells of groups.values()) {
      const q = need[b.blocks[cells[0]]];
      for (const [item, each] of q) bench.keep.set(item, bench.keep.get(item) - each * cells.length);
      const attempt = (n, keep) => {
        const mark = bench.log.length, before = bench.short, picked = [];
        bench.fresh();
        for (const [item, each] of q) {
          if (!isReusable(item)) bench.get(item, each * n);
          else if (!carried.has(item)) { bench.get(item, 1); picked.push(item); }
        }
        const ok = bench.short === before;
        if (!ok || !keep) bench.undo(mark); else picked.forEach(p => carried.add(p));
        return ok;
      };
      // Once something has run out it stays out: the stock only shrinks. Leftovers of the item itself still count.
      const key = q.join('+'), out = dry.has(key) && !q.some(([item]) => bench.stock.get(item));
      let n = out ? 0 : cells.length;
      if (out || !attempt(n, true)) {
        dry.add(key);
        let lo = 0, hi = n - 1;
        while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); attempt(mid, false) ? lo = mid : hi = mid - 1; }
        n = lo;
        if (n) attempt(n, true);
        for (const [item, each] of q) lacking.set(item, (lacking.get(item) || 0) + (isReusable(item) ? 1 : each * (cells.length - n)));
      }
      cells.forEach((i, at) => { state[i] = at < n ? CAN : CANNOT; });
      done += n; count += cells.length;
    }
    if (!s.late) { placed += done; total += count; }
    return { done, count, lacking: rows(lacking).sort((x, y) => y.count - x.count) };
  });
  // Upper halves of doors and heads of beds follow the half that was paid for.
  const [W, , L] = b.size, step = { north: -W, south: W, west: -1, east: 1 };
  for (const s of steps) for (const i of s.cells) if (!state[i]) {
    const p = recs[b.blocks[i]].props, other = p.part === 'head' ? i - (step[p.facing] || 0) : i - W * L;
    state[i] = state[other] || CAN;
  }
  const stuck = report.findIndex((r, i) => !steps[i].late && r.done < r.count);
  return { state, steps: report, placed, total, share: total ? placed / total : 1, stuck, left: Object.fromEntries(rows(bench.stock).map(r => [r.name, r.count])) };
}

// Fitting a design to a stock -------------------------------------------------
const WOODS = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'cherry', 'pale_oak', 'crimson', 'warped', 'bamboo'];
const WOOD_RE = new RegExp(`^(stripped_)?(${[...WOODS].sort((a, z) => z.length - a.length).join('|')})_(.+)$`);
const SHAPE_RE = /_(stairs|slab|wall)$/;
const PLAIN = new Set(['speckle', 'tile', 'tiles', 'bricks', 'smallbricks', 'cobble', 'strata', 'sandstone', 'planks', 'wool', 'chiseled']);
const NOT_PLAIN = /sand$|gravel|powder$|_ore$|raw_|_table$|furnace|smoker|tnt|infested|observer|piston|dispenser|dropper|crafter|lamp$|jukebox|note_block|target|sculk|spawner|command|structure|jigsaw|bedrock|barrier|sponge|ice$|copper$|_block$(?<!snow_block|quartz_block|purpur_block|mud_block|moss_block)|dirt|podzol|mycelium|farmland|path$|grass|clay$|nylium|netherrack|soul|magma|loom|barrel|composter|lodestone|respawn|ancient|gilded|obsidian|amethyst|melon|pumpkin|hay|kelp|honeycomb/;

const woodKind = k => (/^(log|wood|stem|hyphae|block)$/.test(k) ? 'log' : 'wood');
const familyName = n => { const b = n.replace(SHAPE_RE, ''); for (const x of [b, b.replace(/s$/, ''), b.replace(/_block$/, '')]) if (catalog().blocks[`${x}_stairs`] || catalog().blocks[`${x}_slab`]) return x; return null; };
/** Materials that should change together: all of one wood, all of one stone, or a single block. */
function groupOf(n) {
  const w = WOOD_RE.exec(n);
  if (w && woodKind(w[3]) === 'log') return `log:${w[1] || ''}${w[2]}`;
  if (w && !/leaves|sapling|propagule|roots|sign|mosaic/.test(w[3])) return `wood:${w[2]}`;
  if (/glass_pane$/.test(n)) return `pane:${n}`;
  if (/glass$/.test(n) && n !== 'tinted_glass') return `glass:${n}`;
  const f = familyName(n);
  if (f && (SHAPE_RE.test(n) || PLAIN.has(tileFor(block(n), 'side')[0]))) return `stone:${f}`;
  const r = block(n);
  return r.opaque && PLAIN.has(tileFor(r, 'side')[0]) && !NOT_PLAIN.test(n) ? `one:${n}` : null;
}

const COLOURS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const has = n => (n && catalog().blocks[n] && isItem(n) && collect(n) !== 'no' ? n : null);
const fullOf = f => [`${f}_planks`, `${f}s`, f, `${f}_block`].find(has) || null;

/** Every way to swap a set of blocks for another material, as { from: to } maps. */
function choices(kind, names) {
  const out = [], put = fn => { const m = {}; for (const n of names) { const to = has(fn(n)); if (!to) return; m[n] = to; } if (names.some(n => m[n] !== n)) out.push(m); };
  if (kind === 'log') {
    const logs = WOODS.flatMap(w => ['stripped_', ''].map(s => [w, s]));
    for (const [w, s] of logs) put(n => { const k = WOOD_RE.exec(n)[3]; const whole = /wood|hyphae/.test(k); return ['crimson', 'warped'].includes(w) ? `${s}${w}_${whole ? 'hyphae' : 'stem'}` : w === 'bamboo' ? `${s}bamboo_block` : `${s}${w}_${whole ? 'wood' : 'log'}`; });
  } else if (kind === 'glass' || kind === 'pane') {
    const end = kind === 'pane' ? 'glass_pane' : 'glass';
    put(() => end);
    for (const c of COLOURS) put(() => `${c}_stained_${end}`);
  } else if (kind === 'one') {
    for (const n of Object.keys(catalog().blocks)) { const g = has(n) && !SHAPE_RE.test(n) ? groupOf(n) : null; if (g && /^(one|stone|wood):/.test(g) && block(n).opaque) put(() => n); }
  }
  if (kind === 'wood') for (const w of WOODS) put(n => `${w}_${WOOD_RE.exec(n)[3]}`);
  if (kind === 'wood' || kind === 'stone') {
    const fams = new Set(Object.keys(catalog().blocks).filter(n => n.endsWith('_stairs')).map(n => n.slice(0, -7)));
    const shape = n => (SHAPE_RE.exec(n)?.[1] ?? 'full');
    if (names.every(n => kind === 'stone' || /(planks|stairs|slab)$/.test(n))) for (const f of fams) if (!/^(waxed_|bamboo_mosaic)/.test(f)) put(n => (shape(n) === 'full' ? fullOf(f) : `${f}_${shape(n)}`));
  }
  return out;
}

const rgb = n => { const c = tileFor(block(n), 'side')[1]; return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); };
/** How different two blocks look. Brightness counts most, because that is what carries a design. */
function unlike(a, b) {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b), y = (r, g, bl) => 0.3 * r + 0.59 * g + 0.11 * bl;
  const style = tileFor(block(a), 'side')[0] === tileFor(block(b), 'side')[0] ? 0 : 14;
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2) + 1.4 * Math.abs(y(r1, g1, b1) - y(r2, g2, b2)) + style;
}

/**
 * Replace materials the player lacks with the closest-looking ones they can cover.
 * Returns the swaps for the blocks as they are now, or an empty object when nothing helps.
 */
export function fit(b, stock) {
  const steps = stepsOf(b, i => kindOf(b, i) === 'build'), { state } = simulate(b, stock, steps), recs = b.palette.map(block);
  const groups = new Map();
  for (const s of steps) for (const i of s.cells) {
    const r = recs[b.blocks[i]], g = groupOf(r.name);
    if (!g) continue; // chests, beds and the like take whatever wood is left
    if (!groups.has(g)) groups.set(g, { kind: g.split(':')[0], cells: [], short: 0, names: new Set() });
    const e = groups.get(g);
    e.cells.push(i); e.names.add(r.name);
    if (state[i] === CANNOT) e.short++;
  }
  const bench = new Bench(stock), spend = list => { for (const { name, count } of list) { bench.fresh(); bench.get(name, count); } };
  const count = (cells, swap) => { const m = new Map(); for (const i of cells) { const r = recs[b.blocks[i]], to = swap?.[r.name]; for (const [item, n] of itemsFor(to ? swapBlock(r, to) : r)) m.set(item, (m.get(item) || 0) + n); } return rows(m); };
  // Whatever already works keeps its materials.
  const ok = [...groups.values()].filter(g => !g.short), bad = [...groups.values()].filter(g => g.short).sort((x, y) => y.cells.length - x.cells.length);
  for (const g of ok) spend(count(g.cells));
  const swap = {}, changes = [];
  for (const g of bad) {
    const names = [...g.names], big = names.map(n => [n, g.cells.filter(i => recs[b.blocks[i]].name === n).length]);
    const price = list => { const mark = bench.log.length, before = bench.short; spend(list); const d = bench.short - before; bench.undo(mark); return d; };
    const now = price(count(g.cells));
    bench.fresh();
    const list = choices(g.kind, names).filter(m => Object.values(m).every(n => bench.reach.has(n)))
      .map(m => ({ m, look: big.reduce((a, [n, c]) => a + c * unlike(n, m[n]), 0) / g.cells.length })).sort((x, y) => x.look - y.look).slice(0, 60);
    let pick = null;
    for (const o of list) {
      o.lack = price(count(g.cells, o.m));
      if (o.lack === 0) { pick = o; break; }
      // Not enough for everything: only worth it when it covers far more than the original.
      if (o.lack < now * 0.6 && (!pick || o.lack + o.look * 0.02 * g.cells.length < pick.lack + pick.look * 0.02 * g.cells.length)) pick = o;
    }
    if (pick) { Object.assign(swap, Object.fromEntries(Object.entries(pick.m).filter(([a, z]) => a !== z))); changes.push({ from: names, to: names.map(n => pick.m[n]), blocks: g.cells.length, covered: pick.lack === 0 }); }
    spend(count(g.cells, pick?.m));
  }
  return { swap, changes };
}

/** Put new swaps on top of the ones a spec already has. */
export function mergeSwap(old = {}, add) {
  const out = {};
  for (const [a, z] of Object.entries(old)) out[a] = add[z] || z;
  for (const [a, z] of Object.entries(add)) if (!(a in out)) out[a] = z;
  return Object.fromEntries(Object.entries(out).filter(([a, z]) => a !== z));
}
