// Reading a wall block by block. The wall comes flattened from camera.js, so every cell shows exactly one block.
// Blocks are told apart by their average colour and by how rough they look; light and shade are worked out per wall.
import { block, catalog, family } from './blocks.js';
import { tileFor, draw } from './textures.js';
import { leafy } from './volumes.js';

/** Perceived lightness and the two colour directions, 0 to 100. */
export function lab([r, g, b]) {
  const l = v => { v = Math.max(0, Math.min(255, v)) / 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }, f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), R = l(r), G = l(g), B = l(b);
  const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = f(R * 0.2126 + G * 0.7152 + B * 0.0722), z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// What walls are usually made of: everyday blocks, then less usual ones, then the ones hardly anybody builds a wall from.
const USUAL = /_planks$|_log$|^stripped_.*_log$|_concrete$|^(stone|cobblestone|stone_bricks|bricks|deepslate_bricks|deepslate_tiles|sandstone|quartz_block|white_terracotta|glass)$/;
const SOMETIMES = /_stained_glass$|_wool$|^(mossy_cobblestone|mossy_stone_bricks|andesite|polished_andesite|diorite|polished_diorite|granite|cobbled_deepslate|polished_deepslate|smooth_sandstone|cut_sandstone|smooth_quartz|quartz_bricks|calcite|smooth_stone|mud_bricks|packed_mud|terracotta|tuff_bricks|bookshelf|hay_block|polished_blackstone_bricks|nether_bricks|red_sandstone)$/;
const SELDOM = /_terracotta$|_concrete_powder$|^(smooth_red_sandstone|red_nether_bricks|blackstone|polished_blackstone|prismarine|prismarine_bricks|dark_prismarine|end_stone_bricks|purpur_block|basalt|dirt|tuff|polished_tuff|iron_block|gold_block|copper_block|oxidized_copper|obsidian|snow_block|bamboo_block)$/;

// Woods from far away or from newer versions are seen less than oak, spruce, birch and dark oak.
const FARTHER = /^(stripped_)?(acacia|jungle|mangrove|cherry)_/, RARE = /^(stripped_)?(pale_oak|bamboo|crimson|warped)_/, uncommon = n => (RARE.test(n) ? 4 : FARTHER.test(n) ? 2 : 0) + (/^stripped_/.test(n) ? 1 : 0);

/** How strongly a small grey picture changes from left to right and from top to bottom. */
function grain(g, n) {
  let x = 0, y = 0, s = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { s += g[j * n + i]; if (i) x += (g[j * n + i] - g[j * n + i - 1]) ** 2; if (j) y += (g[j * n + i] - g[(j - 1) * n + i]) ** 2; }
  const m = Math.max(30, s / n / n); return { x: Math.sqrt(x / n / n) / m, y: Math.sqrt(y / n / n) / m };
}
/** Lines across (planks) give 1, lines upright (bark) give -1, neither gives 0. */
const lines = ({ x, y }) => (y - x) / (x + y + 0.03);
let known = null;
function candidates() {
  if (known) return known;
  known = Object.keys(catalog().blocks).filter(n => (USUAL.test(n) || SOMETIMES.test(n) || SELDOM.test(n)) && !/glazed|infested/.test(n)).map(name => {
    const tile = tileFor(block(name), 'side'), c = tile[1], rgb = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)), px = draw(tile), g = new Float32Array(256);
    for (let i = 0; i < 256; i++) g[i] = px[i * 4] * 0.35 + px[i * 4 + 1] * 0.45 + px[i * 4 + 2] * 0.2;
    const m = g.reduce((a, b) => a + b, 0) / 256, glass = /glass$/.test(name);
    // Through glass one sees whatever is behind it: a dark room or the garden on the other side.
    const looks = glass ? [[38, 42, 44], [105, 140, 80], [175, 200, 225]].map(b => lab(b.map((v, k) => v * 0.5 + (name === 'glass' ? v : rgb[k]) * 0.5))) : [lab(rgb)];
    return { name, glass, looks, rough: Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / 256) / Math.max(30, m), lines: lines(grain(g, 16)), odd: /(brown|red|orange|pink|magenta|purple|yellow|lime|green)_stained_glass/.test(name) ? 9 : (USUAL.test(name) ? 0 : SOMETIMES.test(name) ? 2.5 : 6) + uncommon(name) };
  });
  return known;
}

/** Average colour and roughness of every cell. */
function cells({ w, h, f, per, mask }) {
  const W = Math.round(w / per), H = Math.round(h / per), out = [], edge = Math.max(1, Math.round(per * 0.12));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (mask && !mask[j * W + i]) { out.push(null); continue; } // something stands in front of it
    const sum = [0, 0, 0], v = []; let ring = 0, rings = 0;
    for (let y = 0; y < per; y++) for (let x = 0; x < per; x++) {
      const o = ((j * per + y) * w + i * per + x) * 3; if (!Number.isFinite(f[o])) continue;
      const l = f[o] * 0.35 + f[o + 1] * 0.45 + f[o + 2] * 0.2;
      if (x < edge || y < edge || x >= per - edge || y >= per - edge) { ring += l; rings++; continue; }
      for (let k = 0; k < 3; k++) sum[k] += f[o + k]; v.push(l);
    }
    if (v.length < per * per * 0.3) { out.push(null); continue; }
    const rgb = sum.map(s => s / v.length), m = v.reduce((a, b) => a + b, 0) / v.length;
    const g = new Float32Array(per * per).fill(m); for (let y = 0; y < per; y++) for (let x = 0; x < per; x++) { const o = ((j * per + y) * w + i * per + x) * 3; if (Number.isFinite(f[o])) g[y * per + x] = f[o] * 0.35 + f[o + 1] * 0.45 + f[o + 2] * 0.2; }
    out.push({ i, j, g, rgb, rough: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / Math.max(30, m), ring: rings ? ring / rings / Math.max(30, m) : 1 });
  }
  return { W, H, all: out };
}
const outdoors = ([r, g, b]) => (b > r + 12 && b >= g - 2 && b > 130) || (g > r * 1.12 && g > b * 1.3);

/** The cells that belong to a wall, gathered into kinds that look alike. */
function gather(flat) {
  const { W, H, all } = cells(flat); for (let k = 0; k < all.length; k++) if (all[k] && leafy(...all[k].rgb)) all[k] = null; // a tree stands in front
  const at = (i, j) => (i >= 0 && j >= 0 && i < W && j < H ? all[j * W + i] : null);
  // Sky and grass that reach in from outside are not part of the wall. Behind windows they may well be seen.
  const open = new Set(), queue = [];
  const reach = (i, j) => { const c = at(i, j), k = j * W + i; if (i < 0 || j < 0 || i >= W || j >= H || open.has(k) || (c && !outdoors(c.rgb))) return; open.add(k); queue.push([i, j]); };
  for (let i = 0; i < W; i++) reach(i, 0);
  for (let j = 0; j < H; j++) { reach(0, j); reach(W - 1, j); }
  while (queue.length) { const [i, j] = queue.pop(); reach(i + 1, j); reach(i - 1, j); reach(i, j + 1); reach(i, j - 1); }
  const kinds = [];
  for (const c of all.filter((c, k) => c && !open.has(k))) {
    const v = lab(c.rgb); let best = null, low = 9;
    for (const k of kinds) { const d = Math.hypot((v[0] - k.v[0]) * 0.45, v[1] - k.v[1], v[2] - k.v[2]) + Math.abs(c.rough - k.rough) * 14; if (d < low) { low = d; best = k; } }
    if (!best) kinds.push(best = { v, rgb: [...c.rgb], rough: c.rough, ring: c.ring, g: Float32Array.from(c.g), list: [] });
    best.list.push(c); const n = best.list.length, move = (a, b) => a + (b - a) / n;
    best.rgb = best.rgb.map((x, k) => move(x, c.rgb[k])); best.rough = move(best.rough, c.rough); best.ring = move(best.ring, c.ring); for (let q = 0; q < best.g.length; q++) best.g[q] = move(best.g[q], c.g[q]); best.v = lab(best.rgb);
  }
  for (const k of kinds) { const g = grain(k.g, flat.per); k.lines = lines(g); k.plain = g.x + g.y < 0.05; }
  return { W, H, kinds };
}

/**
 * Read flattened walls of one building together: [{ flat, axis }]. Each comes back as { rows, kinds }: rows from top to
 * bottom, every cell a kind with its block name, or null where nothing of the wall is seen. sure is 0 to 1.
 */
export function readWalls(walls) {
  const list = candidates(), read = walls.map(w => ({ ...gather(w.flat), axis: w.axis })), steps = Array.from({ length: 24 }, (_, i) => 0.38 * 1.05 ** i);
  const far = (k, light) => {
    const v = lab(k.rgb.map(x => x / light)), framed = Math.abs(k.ring - 1) > 0.07;
    return list.map(b => {
      let d = 99; for (const l of b.looks) { const up = v[0] - l[0]; d = Math.min(d, Math.hypot(up * (up > 0 ? 0.8 : 0.45), v[1] - l[1], v[2] - l[2])); } // darker may be shade, brighter may not
      // Behind glass there is always something to see, so what is quite even is no glass.
      return d + (b.glass && k.rough < 0.035 ? 3 : 0) + Math.min(5, Math.abs(k.rough - b.rough) * 22) + (k.plain || b.glass ? 0 : Math.abs(k.lines - b.lines) * 6) + b.odd + (b.glass ? (framed ? 0 : 5) : framed && k.ring > 1.12 ? 3 : 0);
    });
  };
  const all = read.flatMap((w, n) => w.kinds.map(k => ({ k, n, weight: Math.sqrt(k.list.length) }))); if (!all.length) return null;
  const table = all.map(a => steps.map(l => far(a.k, l))), top = table.map(t => t.map(d => { let i = 0; d.forEach((x, k) => { if (x < d[i]) i = k; }); return i; }));
  // Buildings use few different blocks. Using one again, on another wall or in the shade, is cheaper than naming a new one.
  const NEW = 9, judge = light => {
    let pick = all.map((a, i) => top[i][light(a.n)]);
    const cost = (i, b) => Math.min(24, table[i][light(all[i].n)][b]) * all[i].weight;
    for (let pass = 0; pass < 3; pass++) { const used = [...new Set(pick)]; for (const old of used) { let best = 0, to = null; for (const b of used) if (b !== old && pick.includes(b)) { let d = -NEW; pick.forEach((p, i) => { if (p === old) d += cost(i, b) - cost(i, p); }); if (d < best) { best = d; to = b; } } if (to !== null) pick = pick.map(p => (p === old ? to : p)); } pick = pick.map((p, i) => { let q = p; for (const b of new Set(pick)) if (cost(i, b) < cost(i, q)) q = b; return q; }); }
    return { pick, e: pick.reduce((a, b, i) => a + cost(i, b), 0) + new Set(pick).size * NEW };
  };
  let best = null;
  const fronts = read.some(w => w.axis === 'z'), sides = read.some(w => w.axis === 'x');
  for (let f = 0; f < steps.length; f++) for (let x = Math.max(0, f - 14); x <= Math.min(steps.length - 1, f + 6); x++) {
    if ((!fronts || !sides) && x !== f) continue;
    const { pick, e } = judge(n => (read[n].axis === 'x' ? x : f)), odds = e + Math.abs(Math.log(steps[f] / 0.85)) * 8 + (fronts && sides ? Math.abs(Math.log(steps[x] / steps[f] / 0.75)) * 6 : 0);
    if (!best || odds < best.odds) best = { odds, pick, f, x };
  }
  all.forEach((a, i) => { const d = table[i][a.n === undefined ? best.f : read[a.n].axis === 'x' ? best.x : best.f], second = d.map((v, k) => [v, k]).filter(([, k]) => k !== best.pick[i]).sort((p, q) => p[0] - q[0])[0]; a.k.name = list[best.pick[i]].name; a.k.other = list[second[1]].name; a.k.sure = Math.max(0, Math.min(1, 1.3 - d[best.pick[i]] / 14)); });
  return read.map(w => { const rows = Array.from({ length: w.H }, () => Array(w.W).fill(null)); for (const k of w.kinds) for (const c of k.list) rows[c.j][c.i] = k; return { rows, kinds: w.kinds.sort((a, b) => b.list.length - a.list.length), light: steps[w.axis === 'x' ? best.x : best.f] }; });
}

/** The walls that corners pointed at span: every upright plane with at least three of them. */
export function planesOf(points) {
  return ['z', 'x'].flatMap(axis => {
    const a = 'xyz'.indexOf(axis), b = 2 - a;
    return [...new Set(points.map(p => p.at[a]))].filter(Number.isInteger).map(value => {
      const on = points.filter(p => p.at[a] === value).map(p => p.at), span = k => [Math.floor(Math.min(...on.map(p => p[k]))), Math.ceil(Math.max(...on.map(p => p[k])))];
      return { axis, value, n: on.length, across: span(b), up: [Math.max(1, span(1)[0]), span(1)[1]] };
    }).filter(w => w.n >= 3 && w.across[1] - w.across[0] >= 2 && w.up[1] - w.up[0] >= 2 && w.across[1] - w.across[0] <= 48);
  }).sort((p, q) => (q.across[1] - q.across[0]) * (q.up[1] - q.up[0]) - (p.across[1] - p.across[0]) * (p.up[1] - p.up[0])).slice(0, 6);
}

const FAMILIES = /^(oak|spruce|birch|dark_oak|acacia|jungle|brick|stone_brick|cobblestone|deepslate_tile|deepslate_brick|sandstone|quartz|stone)$/;
let tops = null;
/**
 * The block of a roof from its average colours, [{ face, n, rgb }] as seenOf gives them. light: how bright the front walls
 * are, tops catch about a fifth more. sloped: only what has stairs will do; the name of the family comes back.
 */
export function nameRoof(colours, light, sloped) {
  if (!colours?.length) return null;
  tops ||= Object.keys(catalog().blocks).filter(n => n.endsWith('_stairs')).map(n => { const root = n.slice(0, -7); let full = null; try { full = family(root).full; } catch { /* no full block */ } return full && { name: root, odd: (FAMILIES.test(root) ? 0 : 4) + uncommon(`${root}_`), rgb: [0, 2, 4].map(i => parseInt(tileFor(block(full), 'side')[1].slice(i, i + 2), 16)) }; }).filter(Boolean);
  const list = sloped ? tops : candidates().filter(b => !b.glass && !/_log$/.test(b.name)).map(b => ({ name: b.name, odd: b.odd, v: b.looks[0] })), all = colours.reduce((a, c) => a + c.n, 0);
  let best = null;
  for (const b of list) for (const more of [0.86, 0.93, 1, 1.07]) {
    const v = b.v || lab(b.rgb); let d = b.odd + Math.abs(1 - more) * 12;
    for (const c of colours) { const l = light * more * [0.75, 1.22, 1][c.face], p = lab(c.rgb.map(x => x / l)); d += (Math.hypot((p[0] - v[0]) * 0.7, p[1] - v[1], p[2] - v[2]) * c.n) / all; }
    if (!best || d < best.d) best = { d, name: b.name };
  }
  return best.name;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
/** What the seen walls of a body tell about the others: a foundation or beam that goes all round, and posts at the corners. */
function rhythm(own, wall, b) {
  const bands = [], sure = k => k && (k.sure >= 0.35 || k.list.length >= 4) ? k.name : null, common = l => { const c = new Map(); for (const n of l) c.set(n, (c.get(n) || 0) + 1); return [...c].sort((p, q) => q[1] - p[1])[0]; };
  for (let y = b.y[0]; y < b.y[1]; y++) {
    const row = own.flatMap(w => { const r = w.read.rows[w.up[1] - 1 - y] || []; return r.filter((k, i) => k && i && i < r.length - 1).map(sure); }).filter(Boolean), odd = row.filter(n => n !== wall && !/glass/.test(n)); if (row.length < 3 || odd.length < row.length * 0.65) continue;
    bands.push({ y, block: common(odd)[0] });
  }
  const front = own.find(w => w.axis === 'z'), edge = i => common((front?.read.rows || []).filter((_, j) => front.up[1] - 1 - j < b.y[1]).map(r => sure(r.at(i))).filter(Boolean)), [l, r] = [edge(0), edge(-1)], tall = b.y[1] - b.y[0];
  const post = l && r && l[0] === r[0] && l[0] !== wall && !/glass/.test(l[0]) && l[1] + r[1] >= tall * 1.2 ? l[0] : null;
  return { bands, post };
}

/**
 * Turn walls that were read into the first draft of a build. bodies: from fitBodies, with walls and roofs from seenOf.
 * Every body is closed with its main block and gets its roof; on it comes exactly what the picture shows. Blocks that were
 * hard to tell become the main block of their body. Walls without a body are drawn as they are. What the picture hides
 * goes on the way the seen sides do. Returns the operations, all together and as named parts.
 */
export function draft(walls, reads, eye, bodies = [], roofs = []) {
  const letter = new Map(), of = n => { if (!letter.has(n)) letter.set(n, LETTERS[letter.size] || '#'); return letter.get(n); }, ops = [], stack = [], back = [], maps = [];
  const main = (list, gable) => { const c = new Map(); for (const w of list) w.read.rows.forEach((r, j) => { if (gable !== undefined && w.up[1] - 1 - j >= w.eaves !== gable) return; for (const k of r) if (k && !/glass/.test(k.name)) c.set(k.name, (c.get(k.name) || 0) + 1); }); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const list = walls.map((w, i) => ({ ...w, read: reads[i], at: eye['xyz'.indexOf(w.axis)] > w.value ? w.value - 1 : w.value }));
  const about = bodies.map((b, i) => {
    const own = list.filter(w => w.body === i), wall = main(own, false) || main(own) || 'stone', { style } = b.roof, lights = own.filter(w => w.axis === 'z').map(w => w.read.light), light = lights[0] || (own[0]?.read.light || 0.64) / 0.75;
    const roof = style === 'none' ? null : nameRoof(roofs[i], light, style !== 'flat') || (style === 'flat' ? wall : 'oak'), gable = main(own, true) || wall;
    for (const w of own) w.main = wall;
    return { ...b, wall, block: roof, gable, own };
  });
  const span = b => [[b.x[0], b.y[0], b.z[0]], [b.x[1] - 1, b.y[1] - 1, b.z[1] - 1]], low = Math.min(...about.map(b => b.y[0]));
  // Where two bodies overlap, the larger one stays whole.
  const big = b => (b.x[1] - b.x[0]) * (b.y[1] - b.y[0]) * (b.z[1] - b.z[0]);
  for (const [i, b] of [...about].sort((p, q) => big(q) - big(p)).entries()) {
    const [from, to] = span(b), only = i ? { only: 'air' } : {}, out = b.chimney ? stack : ops;
    if (!b.chimney) {
      const { bands, post } = rhythm(b.own, b.wall, b);
      if (post) for (const x of [from[0], to[0]]) for (const z of [from[2], to[2]]) ops.push({ type: 'line', from: [x, from[1], z], to: [x, to[1], z], block: post, ...only });
      // The lowest band is a foundation, so it carries the floor as well.
      for (const { y, block } of bands) ops.push({ type: 'box', ...(y === low ? {} : { mode: 'walls' }), from: [from[0], y, from[2]], to: [to[0], y, to[2]], block, only: 'air' });
    }
    out.push({ type: 'box', mode: 'walls', from, to, block: b.wall, only: 'air' });
    if (b.roof.style === 'none') out.push({ type: 'box', from: [from[0], to[1], from[2]], to, block: b.wall, only: 'air' });
  }
  const taken = (b, x, y, z) => about.some(q => q !== b && x >= q.x[0] && x < q.x[1] && y >= q.y[0] && y < q.y[1] && z >= q.z[0] && z < q.z[1]);
  for (const w of list) {
    w.main ||= main([w]); if (!w.main) continue;
    const key = {}, unsure = k => k.sure < 0.35 && k.list.length < 4, body = about[w.body];
    const rows = w.read.rows.map(r => r.map(k => { if (!k) return '.'; const n = unsure(k) ? w.main : k.name, c = of(n); key[c] = n; return c; }).join(''));
    (body?.chimney ? stack : ops).push({ type: 'pattern', axis: w.axis, at: w.at, from: [w.across[0], w.up[0]], rows, key });
    maps.push({ ...w, rows: w.read.rows.map(r => r.map(k => (!k ? '.' : unsure(k) ? '?' : of(k.name))).join('')) });
    if (!body || body.chimney) continue;
    // The wall on the far side gets the same windows, as long as they are windows and not whole fronts of glass.
    const pane = (i, j) => { const k = w.read.rows[j]?.[i]; return k && /glass/.test(k.name); }, large = new Set(), done = new Set();
    w.read.rows.forEach((r, j) => r.forEach((_, i) => { if (!pane(i, j) || done.has(`${i},${j}`)) return; const q = [[i, j]], l = []; done.add(`${i},${j}`); while (q.length) { const [a, c] = q.pop(); l.push(`${a},${c}`); for (const [p, s] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (pane(a + p, c + s) && !done.has(`${a + p},${c + s}`)) { done.add(`${a + p},${c + s}`); q.push([a + p, c + s]); } } if (l.length > 6) for (const c of l) large.add(c); }));
    const far = w.axis === 'z' ? body.z[0] : w.at === body.x[0] ? body.x[1] - 1 : body.x[0], out = w.axis === 'z' ? -1 : w.at === body.x[0] ? 1 : -1, cells = new Map();
    w.read.rows.forEach((r, j) => r.forEach((k, i) => { if (!k || unsure(k) || !/glass/.test(k.name) || large.has(`${i},${j}`)) return; const y = w.up[1] - 1 - j, c = w.across[0] + i, at = w.axis === 'z' ? [c, y, far] : [far, y, c]; if (y < body.y[1] && !taken(body, ...at) && !taken(body, at[0] + (w.axis === 'x' ? out : 0), y, at[2] + (w.axis === 'z' ? out : 0))) cells.set(k.name, [...(cells.get(k.name) || []), at]); }));
    for (const [block, at] of cells) back.push({ type: 'set', at, block });
  }
  const roofed = [];
  for (const b of about) {
    const { style, over: o, steep } = b.roof, [[x0, , z0], [x1, , z1]] = span(b), y = b.y[1];
    if (style === 'flat') roofed.push({ type: 'box', from: [x0 - o, y, z0 - o], to: [x1 + o, y, z1 + o], block: b.block, only: 'air' });
    else if (style !== 'none') roofed.push({ type: 'roof', style: style.split('-')[0], ...(style[6] ? { axis: style[6], gable: b.gable } : {}), from: [x0, z0], to: [x1, z1], y, overhang: o, ...(steep ? { steep: true } : {}), block: b.block, only: 'air' });
  }
  const parts = [['Walls', ops], ['Windows on hidden sides', back], ['Chimney', stack], ['Roof', roofed]].filter(([, l]) => l.length).map(([name, l]) => ({ name, ops: l }));
  return { ops: parts.flatMap(p => p.ops), parts, maps, bodies: about.map(({ own, ...b }) => b), key: Object.fromEntries([...letter].map(([n, c]) => [c, n])) };
}
