// Pictures: reading them, cutting pieces out, drawing a ruler on them, and laying a build over them.
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { render, encodePng } from './render.js';

/** PNG or JPEG to plain pixels: { w, h, rgb }. */
export function decode(buf) {
  let d;
  if (buf[0] === 0x89 && buf[1] === 0x50) d = PNG.sync.read(buf);
  else if (buf[0] === 0xff && buf[1] === 0xd8) d = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 1024 });
  else throw new Error('The picture must be a PNG or JPEG file.');
  const n = d.width * d.height, rgb = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { const a = d.data[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) rgb[i * 3 + k] = d.data[i * 4 + k] * a + 255 * (1 - a); }
  return { w: d.width, h: d.height, rgb };
}

/** Cut out a box given in fractions of the picture and draw it at a new width. */
export function crop(img, [l, t, r, b] = [0, 0, 1, 1], w = 1200, maxH = 1000) {
  const bw = (r - l) * img.w, bh = (b - t) * img.h;
  let h = Math.round((w * bh) / bw);
  if (h > maxH) { w = Math.round((w * maxH) / h); h = maxH; }
  const out = new Uint8Array(w * h * 3), sx = bw / w, sy = bh / h, nx = Math.max(1, Math.min(6, Math.round(sx))), ny = Math.max(1, Math.min(6, Math.round(sy)));
  const at = (x, y, k) => {
    x = Math.max(0, Math.min(img.w - 1.001, x)); y = Math.max(0, Math.min(img.h - 1.001, y));
    const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, X1 = Math.min(img.w - 1, X + 1), Y1 = Math.min(img.h - 1, Y + 1), p = (a, c) => img.rgb[(c * img.w + a) * 3 + k];
    return (p(X, Y) * (1 - u) + p(X1, Y) * u) * (1 - v) + (p(X, Y1) * (1 - u) + p(X1, Y1) * u) * v;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
    let s = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) s += at(l * img.w + (x + (i + 0.5) / nx) * sx - 0.5, t * img.h + (y + (j + 0.5) / ny) * sy - 0.5, k);
    out[(y * w + x) * 3 + k] = s / (nx * ny);
  }
  return { w, h, rgb: out };
}

const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001010010', '111101111101111', '111101111001111'];
function dot(img, x, y, c, a = 1) { if (x < 0 || y < 0 || x >= img.w || y >= img.h) return; const o = (y * img.w + x) * 3; for (let k = 0; k < 3; k++) img.rgb[o + k] = img.rgb[o + k] * (1 - a) + c[k] * a; }
/** Small numbers on a dark plate. */
export function label(img, x, y, text, s = 3) {
  const w = [...text].reduce((a, c) => a + (c === '.' ? 2 : 4), 1) * s, h = 7 * s;
  x = Math.max(0, Math.min(img.w - w, Math.round(x))); y = Math.max(0, Math.min(img.h - h, Math.round(y)));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(img, x + i, y + j, [20, 24, 20], 0.86);
  let px = 1;
  for (const c of text) {
    if (c === '-') { for (let j = 0; j < s; j++) for (let i = 0; i < 3 * s; i++) dot(img, x + px * s + i, y + 3 * s + j, [255, 255, 255]); px += 4; continue; }
    if (c === '.') { for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) dot(img, x + px * s + i, y + 5 * s + j, [255, 255, 255]); px += 2; continue; }
    [...DIGITS[+c]].forEach((b, n) => { if (b === '1') for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) dot(img, x + (px + (n % 3)) * s + i, y + (1 + Math.floor(n / 3)) * s + j, [255, 255, 255]); });
    px += 4;
  }
}

/** The picture, or a box of it, with a ruler in fractions of the whole picture, so a model can say exactly where things are. */
export function ruled(img, box = [0, 0, 1, 1]) {
  const out = crop(img, box), [l, t, r, b] = box;
  const step = span => [0.01, 0.02, 0.05, 0.1].find(s => span / s <= 10.5) || 0.1;
  const lines = (from, to, size, draw) => { const s = step(to - from), d = s < 0.05 ? 2 : s === 0.05 ? 2 : 1; for (let v = Math.ceil(from / s - 1e-6) * s; v <= to + 1e-6; v += s) draw(Math.round(((v - from) / (to - from)) * size), v.toFixed(d)); };
  lines(l, r, out.w, x => { for (let y = 0; y < out.h; y++) { dot(out, x, y, [255, 255, 255], 0.42); dot(out, x + 1, y, [0, 0, 0], 0.32); } });
  lines(t, b, out.h, y => { for (let x = 0; x < out.w; x++) { dot(out, x, y, [255, 255, 255], 0.42); dot(out, x, y + 1, [0, 0, 0], 0.32); } });
  lines(l, r, out.w, (x, s) => { label(out, x + 3, 2, s); label(out, x + 3, out.h - 23, s); });
  lines(t, b, out.h, (y, s) => { if (y > 24 && y < out.h - 40) { label(out, 2, y + 3, s); label(out, out.w - 50, y + 3, s); } });
  return encodePng(out.rgb, out.w, out.h);
}

/** A guess at where the building stands: the largest patch that is neither sky nor grass. Falls back to the middle. */
export function subject(img) {
  const W = 48, H = Math.max(12, Math.round((W * img.h) / img.w)), small = crop(img, [0, 0, 1, 1], W * 4, 4000), on = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const o = (Math.min(small.h - 1, y * 4 + j) * small.w + x * 4 + i) * 3, [r, g, b] = [small.rgb[o], small.rgb[o + 1], small.rgb[o + 2]]; if (!(g > r * 1.08 && g > b * 1.12) && !(b > r + 10 && b >= g && b > 120) && !(Math.min(r, g, b) > 225)) n++; }
    on[y * W + x] = n >= 7 ? 1 : 0;
  }
  let best = null;
  const seen = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) if (on[s] && !seen[s]) {
    const q = [s], box = [W, H, 0, 0]; let n = 0; seen[s] = 1;
    while (q.length) { const o = q.pop(), x = o % W, y = (o - x) / W; n++; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j, p = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && on[p] && !seen[p]) { seen[p] = 1; q.push(p); } } }
    if (!best || n > best.n) best = { n, box };
  }
  if (!best || best.n < W * H * 0.015) return [0.2, 0.15, 0.8, 0.85];
  const [l, t, r, b] = best.box, m = 1.5;
  return [Math.max(0, (l - m) / W), Math.max(0, (t - m) / H), Math.min(1, (r + m) / W), Math.min(1, (b + m) / H)];
}

/** A flattened wall as a picture with the block grid on it. Every cell is one block, numbered with its position. */
export function gridded({ w, h, f, per }, [p0], [, q1]) {
  const S = Math.max(1, Math.round(44 / per)), W = w * S, H = h * S, out = { w: W, h: H, rgb: new Uint8Array(W * H * 3) }, unit = per * S;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) { const v = f[(Math.floor(y / S) * w + Math.floor(x / S)) * 3 + k]; out.rgb[(y * W + x) * 3 + k] = Number.isFinite(v) ? v : 30; }
  for (let i = 0; i * unit <= W; i++) for (let y = 0; y < H; y++) { dot(out, i * unit, y, [255, 255, 255], 0.55); dot(out, i * unit + 1, y, [0, 0, 0], 0.45); }
  for (let j = 0; j * unit <= H; j++) for (let x = 0; x < W; x++) { dot(out, x, j * unit, [255, 255, 255], 0.55); dot(out, x, j * unit + 1, [0, 0, 0], 0.45); }
  for (let i = 0; i * unit < W; i++) for (const y of [2, H - 16]) label(out, (i + 0.5) * unit - 8, y, String(p0 + i), 2);
  for (let j = 0; j * unit < H; j++) for (const x of [2, W - 24]) label(out, x, (j + 0.5) * unit - 7, String(q1 - 1 - j), 2);
  return encodePng(out.rgb, W, H);
}

// Laying a build over the picture -------------------------------------------------
/** The build drawn from the picture's own spot, at the size of the wanted box. */
function fromCamera(build, cam, aspect, box, w, show) {
  const [l, t, r, b] = box, full = Math.min(2600, Math.round(w / (r - l))), shot = render(build, { camera: cam, width: full, height: Math.round(full / aspect), show, raw: true });
  const x0 = Math.round(l * shot.w), y0 = Math.round(t * shot.h), cw = Math.round((r - l) * shot.w), ch = Math.round((b - t) * shot.h);
  const cut = (src, k, T) => { const o = new T(cw * ch * k); for (let y = 0; y < ch; y++) for (let x = 0; x < cw * k; x++) o[y * cw * k + x] = src[(y + y0) * shot.w * k + x0 * k + x]; return o; };
  return { w: cw, h: ch, rgb: cut(shot.rgb, 3, Uint8Array), depth: cut(shot.depth, 1, Float32Array), face: cut(shot.face, 1, Uint8Array) };
}

/**
 * How well a build matches the picture, 0 to 1, without knowing the answer: how alike the colours are where the building
 * stands, and how much of its outline lies on an edge in the picture. Good for telling whether a change helped.
 * The outline only judges what was built, so the colours count more: they also notice what is missing.
 */
export function likeness(img, build, cam, show) {
  const aspect = img.w / img.h, all = [0, 0, 1, 1], w = 480, whole = fromCamera(build, cam, aspect, all, w), only = fromCamera(build, cam, aspect, all, w, show), a = crop(img, all, w, 4000), h = Math.min(a.h, whole.h, only.h), box = subject(img);
  const px = (p, x, y, k) => p.rgb[(y * w + x) * 3 + k], near = (x, y) => { let top = 0; for (const [i, j] of [[1, 0], [0, 1]]) { let g = 0; for (let k = 0; k < 3; k++) g += Math.abs(px(a, x + i, y + j, k) - px(a, x - i, y - j, k)); top = Math.max(top, g); } return top; };
  let same = 0, seen = 0, on = 0, edge = 0;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const o = y * w + x, u = x / w, v = y / h, mine = only.face[o] > 0;
    if (mine || (u > box[0] && u < box[2] && v > box[1] && v < box[3])) { let d = 0; for (let k = 0; k < 3; k++) d += Math.abs(px(a, x, y, k) - px(whole, x, y, k)); same += Math.max(0, 1 - d / 150); seen++; }
    if (mine !== only.face[o + 1] > 0 || mine !== only.face[o + w] > 0) { edge++; if (Math.max(near(x, y), near(x + 1, y), near(x, y + 1)) > 60) on++; }
  }
  return seen && edge ? { colour: same / seen, outline: on / edge, total: (same / seen) * 0.75 + (on / edge) * 0.25 } : null;
}

/** The picture on the left, the build from the same spot on the right. */
export function sideBySide(img, build, cam, { box = [0, 0, 1, 1], show, w = 760 } = {}) {
  const aspect = img.w / img.h, b = fromCamera(build, cam, aspect, box, w, show), a = crop(img, box, b.w, 4000), h = Math.min(a.h, b.h), W = a.w + b.w + 8, out = new Uint8Array(W * h * 3).fill(255);
  for (let y = 0; y < h; y++) { out.set(a.rgb.subarray(y * a.w * 3, (y + 1) * a.w * 3), y * W * 3); out.set(b.rgb.subarray(y * b.w * 3, (y + 1) * b.w * 3), (y * W + a.w + 8) * 3); }
  return encodePng(out, W, h);
}

/** The picture with the edges of the build drawn over it. Where a line and the picture disagree, the build is wrong. */
export function outlined(img, build, cam, { box = [0, 0, 1, 1], show, w = 1100 } = {}) {
  const aspect = img.w / img.h, b = fromCamera(build, cam, aspect, box, w, show), a = crop(img, box, b.w, 4000), h = Math.min(a.h, b.h), edge = new Uint8Array(b.w * h);
  for (let i = 0; i < a.rgb.length; i++) a.rgb[i] = a.rgb[i] * 0.72 + 50;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
    const o = y * b.w + x;
    for (const q of [o + 1, o + b.w]) if ((b.face[o] || b.face[q]) && (b.face[o] !== b.face[q] || Math.abs(b.depth[o] - b.depth[q]) > 0.6 + Math.min(b.depth[o], b.depth[q]) * 0.02)) edge[o] = 1;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < b.w; x++) if (edge[y * b.w + x]) for (const [i, j] of [[0, 0], [1, 0], [0, 1]]) dot(a, x + i, y + j, [255, 0, 170], 0.95);
  return encodePng(a.rgb, a.w, a.h);
}
