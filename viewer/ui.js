// Small helpers shared by the viewer's parts.
import { block } from '/src/blocks.js';
import { tileFor, draw } from '/src/textures.js';
import { catalog } from '/src/blocks.js';
import { stackSize } from '/src/items.js';
import { t, LOCALE } from './lang.js';

export const $ = id => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => { const { dataset, ...rest } = props, e = Object.assign(document.createElement(tag), rest); Object.assign(e.dataset, dataset); e.append(...kids.filter(k => k !== null && k !== undefined && k !== false)); return e; };
export const num = n => n.toLocaleString(LOCALE);

async function answer(r) { const d = await r.json().catch(() => ({ error: `HTTP ${r.status}` })); if (!r.ok) throw Object.assign(new Error(d.error || 'failed'), { code: d.code }); return d; }
export const get = async p => answer(await fetch(p));
export const post = async (p, body = {}) => answer(await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-OpenCraft': '1' }, body: JSON.stringify(body) }));

let hide;
export function toast(text) { const e = $('toast'); e.textContent = text; e.hidden = false; clearTimeout(hide); hide = setTimeout(() => { e.hidden = true; }, 4500); }

/** Stacks the way players count them. */
export const stacks = (item, n) => { const per = stackSize(item), s = Math.floor(n / per), r = n % per; return per > 1 && s ? t(`${num(s)} ${s === 1 ? 'stack' : 'stacks'}${r ? ` + ${r}` : ''}`, `${num(s)}세트${r ? ` + ${r}` : ''}`) : ''; };

// Icons for items that are not blocks: a few simple shapes in the item's colour.
const SHAPES = {
  ingot: '5:7-10 6:5-11 7:3-12 8:2-13 9:2-13 10:2-12 11:3-10 12:5-8', nugget: '7:6-9 8:5-10 9:5-10 10:6-9', gem: '3:6-9 4:5-10 5:4-11 6:4-11 7:4-11 8:5-10 9:5-10 10:6-9 11:6-9 12:7-8',
  dust: '7:7-8 8:5-10 9:4-11 10:3-12 11:3-12 12:5-10', stick: '2:12-13 3:11-13 4:10-12 5:9-11 6:8-10 7:7-9 8:6-8 9:5-7 10:4-6 11:3-5 12:2-4 13:2-3', ball: '4:6-9 5:5-10 6:4-11 7:4-11 8:4-11 9:4-11 10:5-10 11:6-9',
  sheet: '2:4-11 3:4-11 4:4-11 5:4-11 6:4-11 7:4-11 8:4-11 9:4-11 10:4-11 11:4-11 12:4-11 13:4-11', bucket: '4:3-12 5:3-12 6:4-11 7:4-11 8:4-11 9:5-10 10:5-10 11:5-10 12:6-9', torch: '3:7-8 4:7-8 5:7-8 6:7-8 7:7-8 8:7-8 9:7-8 10:7-8 11:7-8 12:7-8 13:7-8', shield: '1:3-12 2:3-12 3:3-12 4:3-12 5:3-12 6:3-12 7:3-12 8:3-12 9:4-11 10:4-11 11:5-10 12:6-9 13:7-8', flask: '2:6-9 3:7-8 4:7-8 5:6-9 6:5-10 7:4-11 8:4-11 9:4-11 10:4-11 11:5-10 12:6-9', lump: '4:7-10 5:5-11 6:4-12 7:3-12 8:3-12 9:4-12 10:4-11 11:6-9',
};
// Tools: a wooden handle and a head in the colour of the material.
const HANDLE = '6:9-10 7:8-9 8:7-8 9:6-7 10:5-6 11:4-5 12:3-4 13:2-3', HEAD = {
  pickaxe: '2:5-10 3:4-12 4:10-13 5:11-13 6:12-13 7:12-13 8:12-13 9:12-13 10:12-13', axe: '1:8-9 2:6-11 3:5-12 4:5-12 5:6-11 6:6-8 7:6-7', shovel: '1:11-13 2:10-14 3:9-14 4:9-14 5:9-13 6:10-11', hoe: '2:5-11 3:5-12 4:10-12 5:10-11', sword: '1:12-14 2:11-14 3:10-13 4:9-12 5:8-11 6:7-10 7:6-9 8:5-8 9:3-7 10:3-5 11:5-7',
  helmet: '4:4-11 5:3-12 6:3-12 7:3-12 8:3-5 9:3-5 10:3-5', chestplate: '2:2-5 3:2-13 4:1-14 5:1-14 6:4-11 7:4-11 8:4-11 9:4-11 10:4-11 11:4-11 12:5-10', leggings: '2:3-12 3:3-12 4:3-12 5:3-6 6:3-6 7:3-6 8:3-6 9:3-6 10:3-6 11:3-6 12:3-6', boots: '4:2-5 5:2-5 6:2-5 7:2-5 8:2-5 9:1-6 10:1-6 11:1-6',
}, METALS = { wooden: '9a7443', stone: '8b8b8b', iron: 'e0e0e0', golden: 'f6d548', diamond: '5fe0dc', netherite: '4f4a4e', chainmail: 'a9a9a9', leather: 'a5623a' };
const LOOK = [
  [/^torch$/, 'torch', 'ffd35c'], [/^soul_torch$/, 'torch', '7ff0f4'], [/^redstone_torch$/, 'torch', 'ff4a2a'], [/^shield$/, 'shield', '8a6a3e'], [/bread|cookie|_pie$/, 'lump', 'b5792f'], [/golden_apple|golden_carrot/, 'ball', 'f6d548'], [/apple$/, 'ball', 'd8281e'], [/carrot/, 'stick', 'f08a24'], [/potato$/, 'lump', 'c9a05a'], [/^cooked_|baked/, 'lump', '8f5630'], [/^(beef|porkchop|mutton|chicken|rabbit|cod|salmon)$|_flesh$/, 'lump', 'd8707a'],
  [/arrow$|^feather$|_horn$/, 'stick', 'c9c9c9'], [/potion$|bottle|breath$/, 'flask', '8f6ae0'], [/_book$|^map$|^filled_map$|painting|_frame$|name_tag/, 'sheet', 'b98a52'], [/boat$|raft$|minecart$/, 'bucket', '9a7443'], [/^gunpowder/, 'dust', '6f6f6f'], [/pearl$|_eye$/, 'ball', '2f7a68'], [/compass|clock/, 'ball', 'c9b04a'], [/^egg$/, 'ball', 'e9dcb4'], [/bundle$/, 'bucket', 'b57a4a'], [/_disc_/, 'ball', '3a3a3e'],
  [/^raw_iron/, 'lump', 'd8af93'], [/^raw_gold/, 'lump', 'f0c04a'], [/^raw_copper/, 'lump', 'c46a4a'], [/^iron_nugget/, 'nugget', 'd8d8d8'], [/^gold_nugget/, 'nugget', 'f5cf3e'],
  [/^iron_ingot/, 'ingot', 'd8d8d8'], [/^gold_ingot/, 'ingot', 'f5cf3e'], [/^copper_ingot/, 'ingot', 'c86f4c'], [/^netherite/, 'ingot', '4f494c'], [/^charcoal/, 'lump', '4a4038'], [/^coal/, 'lump', '2c2c2e'], [/^diamond/, 'gem', '5fe0dc'], [/^emerald/, 'gem', '2acb58'],
  [/^lapis/, 'lump', '2a55b5'], [/^redstone/, 'dust', 'c8200f'], [/^quartz/, 'gem', 'e4dcd2'], [/^amethyst/, 'gem', 'a678f1'], [/^prismarine/, 'gem', '7fbfae'], [/^glowstone/, 'dust', 'f0bf62'], [/^stick|_rod$/, 'stick', '8a6a3e'], [/^string/, 'stick', 'dedede'], [/^bone$/, 'stick', 'e8e5d6'], [/^bone_meal/, 'dust', 'ecece6'],
  [/^flint/, 'lump', '3f3f42'], [/^clay/, 'ball', 'a4a9b8'], [/^nether_brick/, 'ingot', '4a2229'], [/^resin/, 'ingot', 'e0701c'], [/^brick/, 'ingot', 'a5533c'], [/^paper/, 'sheet', 'ececec'], [/^leather|_hide/, 'sheet', 'b0643a'], [/^book/, 'sheet', '8a4a2a'], [/^honeycomb/, 'sheet', 'e8942a'], [/^slime/, 'ball', '7ec06a'], [/^snowball/, 'ball', 'eef6f8'],
  [/^lava_bucket/, 'bucket', 'd45a12'], [/^water_bucket/, 'bucket', '4a7ed8'], [/bucket$/, 'bucket', 'bcbcbc'], [/^wheat$/, 'stick', 'd8bb4c'], [/seeds$|beans$/, 'nugget', '6f8a3a'],
];
const DYES = { white: 'f0f0f0', orange: 'f07613', magenta: 'bd44b3', light_blue: '3aafd9', yellow: 'f8c527', lime: '70b919', pink: 'ed8dac', gray: '4e5457', light_gray: '9a9a92', cyan: '158991', purple: '792aac', blue: '35399d', brown: '724728', green: '546d1b', red: 'a12722', black: '24252c' };
export function itemPixels(name) {
  const dye = /^(.+)_dye$/.exec(name), [, shape, colour] = dye ? [0, 'dust', DYES[dye[1]] || '999999'] : LOOK.find(([re]) => re.test(name)) || [0, 'ball', '9a8f7a'];
  const px = new Uint8Array(1024), gear = /^([a-z]+)_(pickaxe|axe|shovel|hoe|sword|helmet|chestplate|leggings|boots)$/.exec(name), worn = gear && /helmet|chest|legg|boots/.test(gear[2]);
  const fill = (rows, hex, tone) => {
    const c = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    for (const row of rows.split(' ')) { const [y, span] = row.split(':'), [a, z] = span.split('-').map(Number); for (let x = a; x <= z; x++) { const o = (+y * 16 + x) * 4, f = tone(x, a, z, +y); for (let k = 0; k < 3; k++) px[o + k] = Math.min(255, c[k] * f); px[o + 3] = 255; } }
  }, edge = (x, a, z) => (x === a || x === z ? 0.62 : x - a < 3 ? 1.12 : 0.92);
  if (gear && METALS[gear[1]]) {
    if (!worn) fill(gear[2] === 'sword' ? '12:3-4 13:2-3' : HANDLE, '7a5a34', (x, a) => (x === a ? 0.7 : 1));
    fill(HEAD[gear[2]], METALS[gear[1]], edge);
    if (/leggings|boots/.test(gear[2])) for (let y = 4; y < 13; y++) for (let x = 0; x < 8; x++) { const s = (y * 16 + x) * 4, t = (y * 16 + 15 - x) * 4; if (px[s + 3]) px.copyWithin(t, s, s + 4); }
    return px;
  }
  if (shape === 'torch') { fill(SHAPES.torch, '7a5a34', (x, a) => (x === a ? 0.75 : 1)); fill('2:7-8 3:6-9 4:7-8', colour, () => 1); return px; }
  const c = [0, 2, 4].map(i => parseInt(colour.slice(i, i + 2), 16));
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
  if (catalog().blocks[name] && !(name in PLACED) && !/torch$/.test(name)) px = draw(tileFor(block(name), /_log$|_stem$|_door$|bed$|grass_block|dirt_path/.test(name) ? 'side' : 'front'));
  else px = itemPixels(name);
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), 16, 16), 0, 0);
  return c;
}

/** A window with a title and a close button. */
export function openDialog(id, title, ...kids) {
  const d = $(id), close = el('button', { type: 'button', className: 'quiet', textContent: t('Close', '닫기'), onclick: () => d.close() });
  d.replaceChildren(el('header', {}, el('h2', { id: `${id}Title`, textContent: title }), close), el('div', { className: 'inside' }, ...kids));
  if (!d.open) d.showModal();
  d.onclick = e => { if (e.target === d) d.close(); };
  return d;
}
