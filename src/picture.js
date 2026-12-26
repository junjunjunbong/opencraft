// Working from a picture: reading it, finding where it was taken from, turning spots in it into block positions,
// and laying a build over it.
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

// Camera ----------------------------------------------------------------------
// A camera is { eye, yaw, pitch, fov }: yaw 0 looks at the south front, 90 at the east side; pitch is how far it looks down.
const rad = a => (a * Math.PI) / 180;
function axes(yaw, pitch) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  return { back: [sy * cp, sp, cy * cp], right: [cy, 0, -sy], up: [-sy * sp, cp, -cy * sp] };
}
/** Where a point in space lands in the picture, as fractions, and how far away it is. */
export function project(cam, p, aspect) {
  const { back, right, up } = axes(rad(cam.yaw), rad(cam.pitch)), d = p.map((v, i) => v - cam.eye[i]), t = Math.tan(rad(cam.fov) / 2);
  const z = -(d[0] * back[0] + d[1] * back[1] + d[2] * back[2]), x = d[0] * right[0] + d[2] * right[2], y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
  return [0.5 + x / z / t / aspect / 2, 0.5 - y / z / t / 2, z];
}

const GAME_FOV = 70;
/** Residuals of a guess: how far each point lands from where it was seen, in picture heights. */
function miss(v, points, aspect, prior) {
  const [ex, ey, ez, yaw, pitch, lt] = v, { back, right, up } = axes(yaw, pitch), t = Math.exp(lt), out = [];
  for (const { at, seen } of points) {
    const a = at[0] - ex, b = at[1] - ey, c = at[2] - ez, z = -(a * back[0] + b * back[1] + c * back[2]);
    if (z < 0.2) { out.push(3 + (0.2 - z), 3); continue; }
    out.push((a * right[0] + c * right[2]) / z / t / 2 - (seen[0] - 0.5) * aspect, -(a * up[0] + b * up[1] + c * up[2]) / z / t / 2 - (seen[1] - 0.5));
  }
  out.push(prior * (lt - Math.log(Math.tan(rad(GAME_FOV) / 2))), 0.3 * Math.max(0, Math.abs(pitch) - 1.45));
  return out;
}
const sum2 = r => r.reduce((a, x) => a + x * x, 0);

/** Levenberg-Marquardt on the six numbers of a camera; the last one stays put when the field of view is known. */
function refine(v, points, aspect, prior, free, rounds) {
  let r = miss(v, points, aspect, prior), e = sum2(r), damp = 1e-2;
  for (let it = 0; it < rounds; it++) {
    const J = [];
    for (let k = 0; k < free; k++) { const h = k < 3 ? 1e-3 : 1e-5, w = [...v]; w[k] += h; J.push(miss(w, points, aspect, prior).map((x, i) => (x - r[i]) / h)); }
    const A = J.map((a, i) => J.map((b, j) => a.reduce((s, x, n) => s + x * b[n], 0) * (i === j ? 1 + damp : 1) + (i === j ? 1e-12 : 0))), g = J.map(a => -a.reduce((s, x, n) => s + x * r[n], 0));
    // Solve A d = g by elimination.
    for (let i = 0; i < free; i++) { let p = i; for (let j = i + 1; j < free; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [g[i], g[p]] = [g[p], g[i]]; for (let j = i + 1; j < free; j++) { const m = A[j][i] / A[i][i]; for (let k = i; k < free; k++) A[j][k] -= m * A[i][k]; g[j] -= m * g[i]; } }
    const d = Array(free).fill(0);
    for (let i = free - 1; i >= 0; i--) d[i] = (g[i] - A[i].slice(i + 1).reduce((s, x, n) => s + x * d[i + 1 + n], 0)) / A[i][i];
    if (d.some(x => !Number.isFinite(x))) break;
    const w = v.map((x, i) => x + (d[i] || 0)), q = miss(w, points, aspect, prior), n = sum2(q);
    if (n < e) { const gain = e - n; v = w; r = q; e = n; damp = Math.max(1e-7, damp / 4); if (gain < 1e-12) break; } else { damp *= 6; if (damp > 1e8) break; }
  }
  return { v, e };
}

const spread = points => { const c = [0, 1, 2].map(i => points.reduce((a, p) => a + p.at[i], 0) / points.length); return { c, size: Math.max(2, ...points.map(p => Math.hypot(...p.at.map((v, i) => v - c[i])))) }; };
const finish = ({ v, e }, points, aspect) => {
  const cam = { eye: v.slice(0, 3), yaw: ((v[3] * 180) / Math.PI % 360 + 540) % 360 - 180, pitch: (v[4] * 180) / Math.PI, fov: (Math.atan(Math.exp(v[5])) * 360) / Math.PI };
  const off = points.map(p => { const [x, y, z] = project(cam, p.at, aspect); return z > 0 ? Math.hypot((x - p.seen[0]) * aspect, y - p.seen[1]) : 9; });
  return { cam, off, error: Math.sqrt(off.reduce((a, x) => a + x * x, 0) / off.length), e };
};

/**
 * Find the camera from points whose place in space and in the picture are both known.
 * Needs four points that are not all on one wall. error is the average miss as a fraction of the picture height.
 */
export function solveCamera(points, aspect, { fov } = {}) {
  if (points.length < 4) throw new Error('Give at least 4 points, better 6 to 10, on two sides of the building and at different heights.');
  const { c, size } = spread(points), free = fov || points.length < 5 ? 5 : 6, prior = free === 6 ? 0.008 : 0;
  let best = null;
  const lt = Math.log(Math.tan(rad(fov || GAME_FOV) / 2)), starts = [];
  for (let yaw = 0; yaw < 360; yaw += 30) for (const pitch of [3, 22, 45]) for (const far of [2, 4.5]) { const { back } = axes(rad(yaw), rad(pitch)); starts.push([...c.map((v, i) => v + back[i] * size * far), rad(yaw), rad(pitch), lt]); }
  // A few quick steps for every start, then full care for the best ones.
  const quick = starts.map(v => refine(v, points, aspect, prior, free, 8)).sort((a, b) => a.e - b.e).slice(0, 6);
  for (const q of quick) { const r = refine(q.v, points, aspect, prior, free, 60); if (!best || r.e < best.e) best = r; }
  return finish(best, points, aspect);
}

/** Would other proportions explain the picture better? Tries each direction on its own. */
export function betterProportions(points, aspect, found, opts) {
  const { c } = spread(points), names = ['east to west', 'in height', 'north to south'], out = [];
  for (let a = 0; a < 3; a++) {
    if (Math.max(...points.map(p => p.at[a])) - Math.min(...points.map(p => p.at[a])) < 2) continue;
    let best = null;
    for (const s of [0.7, 0.78, 0.85, 0.92, 1.08, 1.16, 1.26, 1.4]) {
      const r = solveCamera(points.map(p => ({ ...p, at: p.at.map((v, i) => (i === a ? c[a] + (v - c[a]) * s : v)) })), aspect, opts);
      if (!best || r.error < best.error) best = { s, error: r.error };
    }
    if (best.error < found.error * 0.6 && found.error - best.error > 0.002) out.push({ axis: 'xyz'[a], name: names[a], scale: best.s, error: best.error });
  }
  return out.sort((x, y) => x.error - y.error);
}

/** The spot in space behind a spot in the picture, on a plane such as { z: 5 } or { y: 1 }. */
export function locate(cam, [u, v], plane, aspect) {
  const a = 'xyz'.split('').findIndex(k => typeof plane[k] === 'number');
  if (a < 0) throw new Error('Say which plane the spot is on: x, y or z.');
  const { back, right, up } = axes(rad(cam.yaw), rad(cam.pitch)), t = Math.tan(rad(cam.fov) / 2), sx = (u - 0.5) * 2 * t * aspect, sy = (0.5 - v) * 2 * t;
  const d = [0, 1, 2].map(i => right[i] * sx + up[i] * sy - back[i]), n = (plane['xyz'[a]] - cam.eye[a]) / d[a];
  return n > 0 && Number.isFinite(n) ? cam.eye.map((e, i) => (i === a ? plane['xyz'[a]] : e + d[i] * n)) : null;
}

// Laying a build over the picture -------------------------------------------------
/** The build drawn from the picture's own spot, at the size of the wanted box. */
function fromCamera(build, cam, aspect, box, w, show) {
  const [l, t, r, b] = box, full = Math.min(2600, Math.round(w / (r - l))), shot = render(build, { camera: cam, width: full, height: Math.round(full / aspect), show, raw: true });
  const x0 = Math.round(l * shot.w), y0 = Math.round(t * shot.h), cw = Math.round((r - l) * shot.w), ch = Math.round((b - t) * shot.h);
  const cut = (src, k, T) => { const o = new T(cw * ch * k); for (let y = 0; y < ch; y++) for (let x = 0; x < cw * k; x++) o[y * cw * k + x] = src[(y + y0) * shot.w * k + x0 * k + x]; return o; };
  return { w: cw, h: ch, rgb: cut(shot.rgb, 3, Uint8Array), depth: cut(shot.depth, 1, Float32Array), face: cut(shot.face, 1, Uint8Array) };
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
