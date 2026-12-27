// An inventory window that looks and behaves like the one in the game, drawn from scratch.
import { block, catalog, withProps } from '/src/blocks.js';
import { shapeOf } from '/src/mesh.js';
import { tileFor, draw } from '/src/textures.js';
import { stackSize } from '/src/items.js';
import { t, itemName } from './lang.js';
import { el, itemPixels, num, stacks } from './ui.js';

const FLAT = /(_door|_pane|_bars|^ladder|rail|_sign|_banner|torch|^chain|^vine|lichen|^sculk_vein|^lever|^tripwire)$|^iron_bars$/;
const tiles = new Map();
function tile(spec) {
  const k = spec.join('|');
  if (!tiles.has(k)) { const c = el('canvas', { width: 16, height: 16 }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(draw(spec)), 16, 16), 0, 0); tiles.set(k, c); }
  return tiles.get(k);
}

const SIZE = 96, icons = new Map();
/** One item as the game shows it: blocks as little cubes seen from a corner, everything else flat. */
export function itemIcon(name) {
  if (icons.has(name)) return icons.get(name);
  const c = el('canvas', { width: SIZE, height: SIZE }), g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  icons.set(name, c);
  let r = null;
  if (catalog().blocks[name] && !/^(wheat|string|redstone|water_bucket)$|torch$/.test(name)) {
    r = block(name);
    const p = r.props, turn = {};
    if (p.facing && !name.endsWith('_stairs')) turn.facing = 'south';
    if (/_fence$/.test(name)) Object.assign(turn, { east: 'true', west: 'true' });
    if (/_wall$/.test(name)) Object.assign(turn, { east: 'low', west: 'low' });
    if (Object.keys(turn).length) try { r = withProps(r, turn); } catch { /* keeps its default direction */ }
  }
  const boxes = r && !FLAT.test(name) ? shapeOf(r) : null;
  if (!boxes?.length) {
    const flat = r ? tile(tileFor(r, 'side')) : (() => { const t = el('canvas', { width: 16, height: 16 }); t.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(itemPixels(name)), 16, 16), 0, 0); return t; })();
    g.drawImage(flat, 0, 0, SIZE, SIZE);
    return c;
  }
  const a = SIZE * 0.46, b = a / 2, h = a * 1.13, top = SIZE * 0.01, at = (x, y, z) => [SIZE / 2 + (x - z) * a, top + (x + z) * b + (1 - y) * h];
  /** One face: its texture laid along u and v, then shaded. */
  const face = (img, o, u, v, [su, sv, w, l], shade) => {
    if (w <= 0 || l <= 0) return;
    g.setTransform((u[0]) / 16, (u[1]) / 16, (v[0]) / 16, (v[1]) / 16, o[0], o[1]);
    g.drawImage(img, su, sv, w, l, su, sv, w + 0.12, l + 0.12);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(0,0,0,${1 - shade})`; g.fillRect(su, sv, w + 0.12, l + 0.12); g.globalCompositeOperation = 'source-over';
    g.setTransform(1, 0, 0, 1, 0, 0);
  };
  const side = d => tile(tileFor(r, r.props.facing === d ? 'front' : 'side'));
  for (const [x0, y0, z0, x1, y1, z1] of [...boxes].sort((p, q) => p[0] + p[1] + p[2] + p[3] + p[4] + p[5] - (q[0] + q[1] + q[2] + q[3] + q[4] + q[5]))) {
    face(side('south'), at(0, 1, z1), [a, b], [0, h], [x0 * 16, (1 - y1) * 16, (x1 - x0) * 16, (y1 - y0) * 16], 0.8);
    face(side('east'), at(x1, 1, 1), [a, -b], [0, h], [(1 - z1) * 16, (1 - y1) * 16, (z1 - z0) * 16, (y1 - y0) * 16], 0.6);
    face(tile(tileFor(r, 'top')), at(0, y1, 0), [a, b], [-a, b], [x0 * 16, z0 * 16, (x1 - x0) * 16, (z1 - z0) * 16], 1);
  }
  return c;
}

// Numbers in the blocky style of the game.
const DIGITS = ['0e11131519110e', '040c040404041f', '0e11010608111f', '0e11010601110e', '0305091 11f0101'.replace(' ', ''), '1f101e0101110e', '0608101e11110e', '1f110102040404', '0e11110e11110e', '0e11110f01020c'].map(h => h.match(/../g).map(x => parseInt(x, 16)));
function number(g, text, right, bottom, u) {
  let x = right - text.length * 6 * u + u;
  const y = bottom - 7 * u;
  for (const [dx, colour] of [[u, '#3f3f3f'], [0, '#ffffff']]) { let px = x + dx; g.fillStyle = colour; for (const c of text) { DIGITS[+c].forEach((row, j) => { for (let i = 0; i < 5; i++) if (row >> (4 - i) & 1) g.fillRect(px + i * u, y + dx + j * u, u, u); }); px += 6 * u; } }
}

let tip = null;
const hideTip = () => { tip?.remove(); tip = null; };
function showTip(e, s, extra) {
  hideTip();
  tip = el('div', { className: 'tip' }, el('b', { textContent: itemName(s.item) }), el('span', { textContent: t(`${num(s.count)}${extra ? `, ${extra}` : ''}`, `${num(s.count)}개${extra ? `, ${extra}` : ''}`) }), el('i', { textContent: `minecraft:${s.item}` }));
  (document.querySelector('dialog[open]') || document.body).append(tip);
  const { width, height } = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(innerWidth - width - 8, e.clientX + 14)}px`;
  tip.style.top = `${Math.max(8, Math.min(innerHeight - height - 8, e.clientY - 30))}px`;
}

/**
 * A window with rows of nine slots. slots: { slot, item, count }. gapBefore: slot numbers that start a separate row group,
 * as above the hotbar. pick is called with a slot when it is clicked.
 */
export function slotWindow({ title, slots, rows, order, gapBefore = [], pick, note }) {
  const U = 2, P = 18 * U, GAP = 4 * U, dpr = Math.min(3, Math.max(2, Math.ceil(devicePixelRatio))), at = new Map(slots.map(s => [s.slot, s])), cells = order || Array.from({ length: rows * 9 }, (_, i) => i);
  const place = []; let y = 0;
  cells.forEach((n, i) => { if (i % 9 === 0 && i) y += P; if (gapBefore.includes(n) && i % 9 === 0) y += GAP; place.push([n, (i % 9) * P, y]); });
  const W = 9 * P, H = y + P, c = el('canvas', { width: W * dpr, height: H * dpr, className: 'slots' }), g = c.getContext('2d');
  c.style.width = `${W}px`; c.style.height = `${H}px`;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', `${title}: ${slots.length ? slots.slice(0, 40).map(s => `${itemName(s.item)} ${s.count}`).join(', ') : t('empty', '비어 있음')}`);
  let lit = null;
  const paint = () => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);
    for (const [n, x, top] of place) {
      g.fillStyle = '#8b8b8b'; g.fillRect(x, top, P, P);
      g.fillStyle = '#373737'; g.fillRect(x, top, P - U, U); g.fillRect(x, top, U, P - U);
      g.fillStyle = '#ffffff'; g.fillRect(x + U, top + P - U, P - U, U); g.fillRect(x + P - U, top + U, U, P - U);
      const s = at.get(n);
      if (s) { g.imageSmoothingEnabled = true; g.drawImage(itemIcon(s.item), x + U, top + U, 16 * U, 16 * U); g.imageSmoothingEnabled = false; if (s.count > 1) number(g, String(s.count), x + P - U + 1, top + P - U + 1, U); }
      if (lit === n) { g.fillStyle = 'rgba(255,255,255,.42)'; g.fillRect(x + U, top + U, 16 * U, 16 * U); }
    }
  };
  paint();
  const hit = e => { const b = c.getBoundingClientRect(), x = e.clientX - b.left, t = e.clientY - b.top; return place.find(([, px, py]) => x >= px && x < px + P && t >= py && t < py + P)?.[0] ?? null; };
  c.onpointermove = e => { const n = hit(e), s = at.get(n); if (n !== lit) { lit = n; paint(); } c.style.cursor = s && pick ? 'pointer' : 'default'; if (s) showTip(e, s, stacks(s.item, s.count)); else hideTip(); };
  c.onpointerleave = () => { lit = null; paint(); hideTip(); };
  c.onclick = e => { const s = at.get(hit(e)); if (s && pick) { hideTip(); pick(s); } };
  return el('div', { className: 'gui' }, el('p', {}, title, note ? el('span', { textContent: note }) : null), c);
}

/** Counts without slots, laid out as full stacks, biggest first. */
export function packed(items) {
  const out = [];
  for (const [item, total] of Object.entries(items).sort((a, b) => b[1] - a[1])) { const per = stackSize(item); for (let left = total; left > 0; left -= per) { out.push({ slot: out.length, item, count: Math.min(per, left), total }); if (out.length >= 9 * 40) return out; } }
  return out;
}
/** The player's own inventory: three rows, then the hotbar, as in the game. */
export const INVENTORY = { order: [...Array.from({ length: 27 }, (_, i) => i + 9), ...Array.from({ length: 9 }, (_, i) => i)], gapBefore: [0] };
