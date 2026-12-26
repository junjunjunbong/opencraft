// Finds the slots of a Minecraft inventory in a screenshot and shows each one enlarged, so no count is misread.
import { encodePng } from './render.js';
import { label } from './picture.js';

/** A slot has a dark top edge 17 units long, and slots repeat every 18 units. One unit is the interface scale. */
export const findSlots = img => scan(img, false) || scan(img, true);
/** loose bridges single stray pixels, as in a compressed picture. */
function scan(img, loose) {
  const { w, h, rgb } = img, dark = (x, y) => { const o = (y * w + x) * 3, r = rgb[o], g = rgb[o + 1], b = rgb[o + 2]; return r > 28 && r < 88 && Math.abs(r - g) < 14 && Math.abs(g - b) < 14; };
  const rows = [], votes = new Map();
  for (let y = 0; y < h; y++) {
    const runs = [];
    for (let x = 0; x < w; x++) { if (!dark(x, y)) continue; const a = x; while (x < w && (dark(x, y) || (loose && x + 1 < w && dark(x + 1, y)))) x++; if (x - a >= 14) runs.push([a, x - a]); }
    // Neighbouring slots: equal lengths at equal distances.
    for (let i = 0; i + 1 < runs.length; i++) {
      const [a, n] = runs[i], p = runs[i + 1][0] - a, s = p / 18;
      if (s < 0.95 || Math.abs(n - 17 * s) > Math.max(2, s) || Math.abs(runs[i + 1][1] - n) > 2) continue;
      const k = Math.round(p);
      votes.set(k, (votes.get(k) || 0) + 1);
      rows.push({ y, a, b: runs[i + 1][0], p: k });
    }
  }
  if (!votes.size) return null;
  const pitch = [...votes].map(([k, n]) => [k, n + (votes.get(k - 1) || 0) + (votes.get(k + 1) || 0)]).sort((a, b) => b[1] - a[1])[0][0], s = pitch / 18, lines = new Map();
  for (const r of rows) if (Math.abs(r.p - pitch) <= 1) { if (!lines.has(r.y)) lines.set(r.y, new Set()); for (const x of [r.a, r.b]) lines.get(r.y).add(x); }
  // The edge is one unit thick: keep the first line of each bundle.
  const slots = [];
  let last = -1e9;
  for (const y of [...lines.keys()].sort((a, b) => a - b)) {
    if (y - last < pitch * 0.5) { continue; }
    const xs = [...lines.get(y)].sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > pitch * 0.5);
    if (xs.length < 3) continue;
    last = y;
    for (const x of xs) slots.push({ x: Math.round(x + s), y: Math.round(y + s), size: Math.round(16 * s), row: slots.length && slots.at(-1).top === y ? slots.at(-1).row : (slots.at(-1)?.row ?? -1) + 1, top: y });
  }
  for (const t of slots) {
    let other = 0;
    for (let j = 1; j < t.size - 1; j++) for (let i = 1; i < t.size - 1; i++) { const o = ((t.y + j) * w + t.x + i) * 3; if (Math.abs(rgb[o] - 139) > 14 || Math.abs(rgb[o + 1] - 139) > 14 || Math.abs(rgb[o + 2] - 139) > 14) other++; }
    t.full = other > (t.size - 2) ** 2 * 0.05;
  }
  return slots.length >= 3 ? slots : null;
}

/** Occupied slots side by side, each enlarged and numbered. */
export function slotSheets(img, slots, per = 50) {
  const full = slots.map((s, i) => ({ ...s, n: i + 1 })).filter(s => s.full), out = [], cell = 112, pic = 96;
  for (let at = 0; at < full.length; at += per) {
    const part = full.slice(at, at + per), W = 10 * cell, H = Math.ceil(part.length / 10) * (cell + 22), sheet = { w: W, h: H, rgb: new Uint8Array(W * H * 3).fill(236) };
    part.forEach((s, i) => {
      const x0 = (i % 10) * cell + 8, y0 = Math.floor(i / 10) * (cell + 22) + 26;
      for (let y = 0; y < pic; y++) for (let x = 0; x < pic; x++) {
        const sx = Math.min(img.w - 1, s.x + Math.floor((x / pic) * (s.size + 1))), sy = Math.min(img.h - 1, s.y + Math.floor((y / pic) * (s.size + 1)));
        for (let k = 0; k < 3; k++) sheet.rgb[((y0 + y) * W + x0 + x) * 3 + k] = img.rgb[(sy * img.w + sx) * 3 + k];
      }
      label(sheet, x0, y0 - 23, String(s.n));
    });
    out.push(encodePng(sheet.rgb, W, H));
  }
  return out;
}
