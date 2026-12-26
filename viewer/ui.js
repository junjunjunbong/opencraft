// Small helpers shared by the viewer's parts.
import { block } from '/src/blocks.js';
import { tileFor, draw } from '/src/textures.js';
import { catalog } from '/src/blocks.js';
import { stackSize } from '/src/items.js';

export const $ = id => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => { const { dataset, ...rest } = props, e = Object.assign(document.createElement(tag), rest); Object.assign(e.dataset, dataset); e.append(...kids.filter(k => k !== null && k !== undefined && k !== false)); return e; };
export const num = n => n.toLocaleString('ko-KR');

async function answer(r) { const d = await r.json().catch(() => ({ error: `HTTP ${r.status}` })); if (!r.ok) throw Object.assign(new Error(d.error || 'failed'), { code: d.code }); return d; }
export const get = async p => answer(await fetch(p));
export const post = async (p, body = {}) => answer(await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-OpenCraft': '1' }, body: JSON.stringify(body) }));

let hide;
export function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(hide); hide = setTimeout(() => { t.hidden = true; }, 4500); }

/** Stacks the way players count them. */
export const stacks = (item, n) => { const per = stackSize(item), s = Math.floor(n / per), r = n % per; return per > 1 && s ? `${num(s)}세트${r ? ` + ${r}` : ''}` : ''; };

// Icons for items that are not blocks: a few simple shapes in the item's colour.
const SHAPES = {
  ingot: '5:7-10 6:5-11 7:3-12 8:2-13 9:2-13 10:2-12 11:3-10 12:5-8', nugget: '7:6-9 8:5-10 9:5-10 10:6-9', gem: '3:6-9 4:5-10 5:4-11 6:4-11 7:4-11 8:5-10 9:5-10 10:6-9 11:6-9 12:7-8',
  dust: '7:7-8 8:5-10 9:4-11 10:3-12 11:3-12 12:5-10', stick: '2:12-13 3:11-13 4:10-12 5:9-11 6:8-10 7:7-9 8:6-8 9:5-7 10:4-6 11:3-5 12:2-4 13:2-3', ball: '4:6-9 5:5-10 6:4-11 7:4-11 8:4-11 9:4-11 10:5-10 11:6-9',
  sheet: '2:4-11 3:4-11 4:4-11 5:4-11 6:4-11 7:4-11 8:4-11 9:4-11 10:4-11 11:4-11 12:4-11 13:4-11', bucket: '4:3-12 5:3-12 6:4-11 7:4-11 8:4-11 9:5-10 10:5-10 11:5-10 12:6-9', lump: '4:7-10 5:5-11 6:4-12 7:3-12 8:3-12 9:4-12 10:4-11 11:6-9',
};
const LOOK = [
  [/^raw_iron/, 'lump', 'd8af93'], [/^raw_gold/, 'lump', 'f0c04a'], [/^raw_copper/, 'lump', 'c46a4a'], [/^iron_nugget/, 'nugget', 'd8d8d8'], [/^gold_nugget/, 'nugget', 'f5cf3e'],
  [/^iron_ingot/, 'ingot', 'd8d8d8'], [/^gold_ingot/, 'ingot', 'f5cf3e'], [/^copper_ingot/, 'ingot', 'c86f4c'], [/^netherite/, 'ingot', '4f494c'], [/^charcoal/, 'lump', '4a4038'], [/^coal/, 'lump', '2c2c2e'], [/^diamond/, 'gem', '5fe0dc'], [/^emerald/, 'gem', '2acb58'],
  [/^lapis/, 'lump', '2a55b5'], [/^redstone/, 'dust', 'c8200f'], [/^quartz/, 'gem', 'e4dcd2'], [/^amethyst/, 'gem', 'a678f1'], [/^prismarine/, 'gem', '7fbfae'], [/^glowstone/, 'dust', 'f0bf62'], [/^stick|_rod$/, 'stick', '8a6a3e'], [/^string/, 'stick', 'dedede'], [/^bone$/, 'stick', 'e8e5d6'], [/^bone_meal/, 'dust', 'ecece6'],
  [/^flint/, 'lump', '3f3f42'], [/^clay/, 'ball', 'a4a9b8'], [/^nether_brick/, 'ingot', '4a2229'], [/^resin/, 'ingot', 'e0701c'], [/^brick/, 'ingot', 'a5533c'], [/^paper/, 'sheet', 'ececec'], [/^leather|_hide/, 'sheet', 'b0643a'], [/^book/, 'sheet', '8a4a2a'], [/^honeycomb/, 'sheet', 'e8942a'], [/^slime/, 'ball', '7ec06a'], [/^snowball/, 'ball', 'eef6f8'],
  [/^lava_bucket/, 'bucket', 'd45a12'], [/^water_bucket/, 'bucket', '4a7ed8'], [/bucket$/, 'bucket', 'bcbcbc'], [/^wheat$/, 'stick', 'd8bb4c'], [/seeds$|beans$/, 'nugget', '6f8a3a'],
];
const DYES = { white: 'f0f0f0', orange: 'f07613', magenta: 'bd44b3', light_blue: '3aafd9', yellow: 'f8c527', lime: '70b919', pink: 'ed8dac', gray: '4e5457', light_gray: '9a9a92', cyan: '158991', purple: '792aac', blue: '35399d', brown: '724728', green: '546d1b', red: 'a12722', black: '24252c' };
function itemPixels(name) {
  const dye = /^(.+)_dye$/.exec(name), [, shape, colour] = dye ? [0, 'dust', DYES[dye[1]] || '999999'] : LOOK.find(([re]) => re.test(name)) || [0, 'ball', '9a8f7a'];
  const px = new Uint8Array(1024), c = [0, 2, 4].map(i => parseInt(colour.slice(i, i + 2), 16));
  for (const row of SHAPES[shape].split(' ')) {
    const [y, span] = row.split(':'), [a, z] = span.split('-').map(Number);
    for (let x = a; x <= z; x++) { const o = (+y * 16 + x) * 4, f = x === a || x === z ? 0.62 : x - a < 3 ? 1.12 : 0.92; for (let k = 0; k < 3; k++) px[o + k] = Math.min(255, c[k] * f); px[o + 3] = 255; }
  }
  return px;
}
const PLACED = { water_bucket: null, redstone: null, string: null, wheat: null };
export function icon(name) {
  const c = el('canvas', { className: 'icon', width: 16, height: 16 });
  let px;
  if (catalog().blocks[name] && !(name in PLACED)) px = draw(tileFor(block(name), /_log$|_stem$|_door$|bed$|grass_block|dirt_path/.test(name) ? 'side' : 'front'));
  else px = itemPixels(name);
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), 16, 16), 0, 0);
  return c;
}

/** A window with a title and a close button. */
export function openDialog(id, title, ...kids) {
  const d = $(id), close = el('button', { type: 'button', className: 'quiet', textContent: '닫기', onclick: () => d.close() });
  d.replaceChildren(el('header', {}, el('h2', { id: `${id}Title`, textContent: title }), close), el('div', { className: 'inside' }, ...kids));
  if (!d.open) d.showModal();
  d.onclick = e => { if (e.target === d) d.close(); };
  return d;
}
