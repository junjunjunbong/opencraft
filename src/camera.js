// Where a picture was taken from, and how large the things in it are.
// A camera is { eye, yaw, pitch, fov }: yaw 0 looks at the south front, 90 at the east side; pitch is how far it looks down.
//
// Everything in Minecraft runs along three directions, so every straight edge in a picture points at one of three vanishing
// points. That gives away the direction of the camera from the pixels alone. Corners that somebody points at then only
// have to say what belongs together; the pixels say exactly where it is, and whole blocks say how large.
import { crop } from './picture.js';

const rad = a => (a * Math.PI) / 180, deg = a => (a * 180) / Math.PI;
const GAME_FOV = 70;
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
/** The spot in space behind a spot in the picture, on a plane such as { z: 5 } or { y: 1 }. */
export function locate(cam, [u, v], plane, aspect) {
  const a = 'xyz'.split('').findIndex(k => typeof plane[k] === 'number');
  if (a < 0) throw new Error('Say which plane the spot is on: x, y or z.');
  const { back, right, up } = axes(rad(cam.yaw), rad(cam.pitch)), t = Math.tan(rad(cam.fov) / 2), sx = (u - 0.5) * 2 * t * aspect, sy = (0.5 - v) * 2 * t;
  const d = [0, 1, 2].map(i => right[i] * sx + up[i] * sy - back[i]), n = (plane['xyz'[a]] - cam.eye[a]) / d[a];
  return n > 0 && Number.isFinite(n) ? cam.eye.map((e, i) => (i === a ? plane['xyz'[a]] : e + d[i] * n)) : null;
}

// Direction -----------------------------------------------------------------------

/**
 * Straight edges in a picture, as { x, y, dx, dy, len }: the middle and direction in picture heights from the centre, up positive.
 * Neighbouring pixels whose brightness changes in the same direction are gathered into one stretch, then a line is fitted.
 */
export function segments(img) {
  const c = crop(img, [0, 0, 1, 1], Math.min(1280, img.w), 4000), { w, h } = c, n = w * h, soft = new Float32Array(n * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
    let s = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += c.rgb[(Math.max(0, Math.min(h - 1, y + j)) * w + Math.max(0, Math.min(w - 1, x + i))) * 3 + k] * (2 - Math.abs(i)) * (2 - Math.abs(j));
    soft[(y * w + x) * 3 + k] = s / 16;
  }
  const size = new Float32Array(n), way = new Float32Array(n), order = [];
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const o = y * w + x; let best = 0;
    for (let k = 0; k < 3; k++) {
      const a = soft[o * 3 + k], b = soft[(o + 1) * 3 + k], d = soft[(o + w) * 3 + k], e = soft[(o + w + 1) * 3 + k], gx = (b + e - a - d) / 2, gy = (d + e - a - b) / 2, m = gx * gx + gy * gy;
      if (m > best) { best = m; way[o] = Math.atan2(gy, gx); }
    }
    size[o] = Math.sqrt(best);
    if (size[o] > 5) order.push(o);
  }
  order.sort((a, b) => size[b] - size[a]);
  const used = new Uint8Array(n), out = [], turn = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return Math.abs(a); };
  for (const seed of order) {
    if (used[seed]) continue;
    const region = [seed]; let cx = Math.cos(way[seed]), cy = Math.sin(way[seed]), angle = way[seed];
    used[seed] = 1;
    for (let i = 0; i < region.length; i++) {
      const o = region[i], x = o % w, y = (o - x) / w;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const X = x + k, Y = y + j, q = Y * w + X;
        if (X < 0 || Y < 0 || X >= w || Y >= h || used[q] || size[q] <= 5 || turn(way[q] - angle) > 0.39) continue;
        used[q] = 1; region.push(q); cx += Math.cos(way[q]); cy += Math.sin(way[q]); angle = Math.atan2(cy, cx);
      }
    }
    if (region.length < 14) continue;
    const fit = list => {
      let m = 0, mx = 0, my = 0, a = 0, b = 0, d = 0;
      for (const o of list) { const s = size[o], x = o % w, y = (o - x) / w; m += s; mx += x * s; my += y * s; }
      mx /= m; my /= m;
      for (const o of list) { const s = size[o], x = o % w - mx, y = (o - o % w) / w - my; a += s * x * x; b += s * x * y; d += s * y * y; }
      const t = 0.5 * Math.atan2(2 * b, a - d); return { mx, my, ux: Math.cos(t), uy: Math.sin(t) };
    };
    let l = fit(region), near = region.filter(o => { const x = o % w - l.mx, y = (o - o % w) / w - l.my; return Math.abs(x * l.uy - y * l.ux) < 1.6; });
    if (near.length < 12) continue;
    l = fit(near);
    let lo = 1e9, hi = -1e9; const along = new Set();
    for (const o of near) { const x = o % w - l.mx, y = (o - o % w) / w - l.my, t = x * l.ux + y * l.uy; lo = Math.min(lo, t); hi = Math.max(hi, t); along.add(Math.round(t)); }
    const len = hi - lo + 1;
    if (len < 14 || along.size < len * 0.75 || near.length < region.length * 0.55) continue;
    // The line must run across the direction in which the brightness changes.
    if (Math.abs(Math.cos(angle) * l.ux + Math.sin(angle) * l.uy) > 0.3) continue;
    const mid = (lo + hi) / 2;
    out.push({ x: (l.mx + l.ux * mid + 1 - w / 2) / h, y: (h / 2 - l.my - l.uy * mid - 1) / h, dx: l.ux, dy: -l.uy, len: len / h, px: len });
  }
  return out;
}

/** How well the edges agree with a camera; wide: how many degrees off still counts. per: support for each of the three directions. */
function agreement(list, yaw, pitch, F, wide, per) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), D = [[cy, -sy * sp, sy * cp], [0, cp, sp], [-sy, -cy * sp, cy * cp]], sum = [0, 0, 0];
  for (const s of list) {
    const u = s.x / F, v = s.y / F, reach = Math.hypot(rad(wide), 2 / s.px), r2 = reach * reach;
    let best = 1e9, which = 0;
    for (let a = 0; a < 3; a++) {
      const ex = D[a][0] + u * D[a][2], ey = D[a][1] + v * D[a][2], c = ex * s.dy - ey * s.dx, m = (c * c) / (ex * ex + ey * ey + 1e-12);
      if (m < best) { best = m; which = a; }
    }
    if (best < r2) { const k = 1 - best / r2; sum[which] += Math.min(s.px, 160) * k * k; }
  }
  if (per) return sum;
  return sum[0] + sum[1] + sum[2];
}

/** Which way the camera looked: { yaw (0 to 90, the side is not known), pitch, fov, sure }, or null when the picture does not show it. */
export function orient(img, { fov, list = segments(img) } = {}) {
  if (list.length < 12) return null;
  const total = list.reduce((a, s) => a + Math.min(s.px, 160), 0), focal = f => 0.5 / Math.tan(rad(f) / 2), start = [];
  for (const f of fov ? [fov] : [70]) for (let y = 0; y < 90; y += 2) for (let p = -60; p <= 80; p += 2) start.push([y, p, f, agreement(list, rad(y), rad(p), focal(f), 3)]);
  start.sort((a, b) => b[3] - a[3]);
  const picks = [];
  for (const s of start) { if (picks.every(p => Math.abs(p[1] - s[1]) > 5 || Math.abs(((p[0] - s[0] + 135) % 90) - 45) > 5)) picks.push(s); if (picks.length >= 8) break; }
  const climb = (s, wide, step, open) => {
    let [y, p, f] = s, best = agreement(list, rad(y), rad(p), focal(f), wide);
    for (let d = step; d > step / 40; d /= 2) for (let moved = true, n = 0; moved && n < 40; n++) {
      moved = false;
      for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], ...(open ? [[0, 0, 3], [0, 0, -3], [1, 0, 3], [-1, 0, -3], [1, 0, -3], [-1, 0, 3], [0, 1, 3], [0, -1, -3], [0, 1, -3], [0, -1, 3]] : [])]) {
        const q = [y + a * d, p + b * d, Math.max(25, Math.min(115, f + c * d))], v = agreement(list, rad(q[0]), rad(q[1]), focal(q[2]), wide);
        if (v > best) { [y, p, f] = q; best = v; moved = true; }
      }
    }
    return [y, p, f, best];
  };
  const fine = open => picks.map(s => climb(climb(s, 2, 2, open), 1, 0.5, open)).sort((a, b) => b[3] - a[3])[0];
  // The game's own angle is by far the most common, so another one has to earn it.
  let best = fine(false);
  if (!fov) { const free = fine(true); if (free[3] > best[3] * 1.08) best = free; }
  const per = agreement(list, rad(best[0]), rad(best[1]), focal(best[2]), 1, true);
  return { yaw: ((best[0] % 90) + 90) % 90, pitch: best[1], fov: best[2], sure: best[3] / total, per: per.map(v => v / total), edges: list.length };
}

// Position from points --------------------------------------------------------------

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

/** Levenberg-Marquardt: change the free numbers of v until the residuals of f are as small as they get. */
function descend(v, f, free, rounds) {
  let r = f(v), e = sum2(r), damp = 1e-2;
  const n = free.length;
  for (let it = 0; it < rounds; it++) {
    const J = free.map(k => { const h = k === 3 || k === 4 || k === 5 ? 1e-5 : 1e-3, w = [...v]; w[k] += h; return f(w).map((x, i) => (x - r[i]) / h); });
    const A = J.map((a, i) => J.map((b, j) => a.reduce((s, x, m) => s + x * b[m], 0) * (i === j ? 1 + damp : 1) + (i === j ? 1e-12 : 0))), g = J.map(a => -a.reduce((s, x, m) => s + x * r[m], 0));
    // Solve A d = g by elimination.
    for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; [g[i], g[p]] = [g[p], g[i]]; for (let j = i + 1; j < n; j++) { const m = A[j][i] / A[i][i]; for (let k = i; k < n; k++) A[j][k] -= m * A[i][k]; g[j] -= m * g[i]; } }
    const d = Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) d[i] = (g[i] - A[i].slice(i + 1).reduce((s, x, m) => s + x * d[i + 1 + m], 0)) / A[i][i];
    if (d.some(x => !Number.isFinite(x))) break;
    const w = [...v]; free.forEach((k, i) => { w[k] += d[i]; });
    const q = f(w), m = sum2(q);
    if (m < e) { const gain = e - m; v = w; r = q; e = m; damp = Math.max(1e-7, damp / 4); if (gain < 1e-12) break; } else { damp *= 6; if (damp > 1e8) break; }
  }
  return { v, e };
}
const refine = (v, points, aspect, prior, free, rounds) => descend(v, w => miss(w, points, aspect, prior), [0, 1, 2, 3, 4, 5].slice(0, free), rounds);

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


// Walls seen straight on -------------------------------------------------------------
/**
 * Cut a wall out of the picture as if one stood right in front of it. axis and value say which plane: ('z', 5) is a front.
 * across and up are the ranges in blocks, per the pixels per block. Spots outside the picture are NaN.
 */
export function flatten(img, cam, axis, value, across, up, per) {
  const w = Math.round((across[1] - across[0]) * per), h = Math.round((up[1] - up[0]) * per), f = new Float32Array(w * h * 3).fill(NaN), aspect = img.w / img.h;
  const at = axis === 'z' ? (p, q) => [p, q, value] : axis === 'x' ? (p, q) => [value, q, p] : (p, q) => [p, value, q];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [u, v, z] = project(cam, at(across[0] + (i + 0.5) / per, axis === 'y' ? up[0] + (j + 0.5) / per : up[1] - (j + 0.5) / per), aspect), x = u * img.w - 0.5, y = v * img.h - 0.5, X = Math.floor(x), Y = Math.floor(y);
    if (z < 0.2 || X < 0 || Y < 0 || X >= img.w - 1 || Y >= img.h - 1) continue;
    const a = x - X, b = y - Y, o = (Y * img.w + X) * 3, d = img.rgb, r = img.w * 3;
    for (let k = 0; k < 3; k++) f[(j * w + i) * 3 + k] = (d[o + k] * (1 - a) + d[o + 3 + k] * a) * (1 - b) + (d[o + r + k] * (1 - a) + d[o + r + 3 + k] * a) * b;
  }
  return { w, h, f, per };
}

/**
 * Find the block grid on a flattened wall. Borders between blocks show as lines at equal distances, whatever the blocks are.
 * For each distance in lags (in the units of the wall) returns how clearly lines at that distance stand out, and where the
 * first one is, once across the wall and once up.
 */
function grids({ w, h, f, per }, lags) {
  return [0, 1].map(dir => {
    const n = dir ? h : w, m = dir ? w : h, line = new Float32Array(n + 1), r = Math.round(per * 0.6);
    for (let i = 1; i < n; i++) {
      let s = 0, c = 0;
      for (let j = 0; j < m; j++) { const p = (dir ? i * w + j : j * w + i) * 3, q = p - (dir ? w : 1) * 3, e = (f[p] - f[q]) ** 2 + (f[p + 1] - f[q + 1]) ** 2 + (f[p + 2] - f[q + 2]) ** 2; if (Number.isFinite(e)) { s += Math.min(30, Math.sqrt(e)); c++; } }
      line[i] = c > m * 0.3 ? s / c : NaN;
    }
    const rise = new Float32Array(n + 1); let dev = 0, count = 0;
    for (let i = 1; i < n; i++) { let s = 0, c = 0; for (let k = Math.max(1, i - r); k <= Math.min(n - 1, i + r); k++) if (Number.isFinite(line[k])) { s += line[k]; c++; } if (Number.isFinite(line[i])) { rise[i] = line[i] - s / c; dev += rise[i] ** 2; count++; } }
    dev = Math.sqrt(dev / Math.max(1, count)) || 1;
    const found = lags.map(L => {
      let top = 0, at = 0;
      for (let start = 0; start < L * per; start += 0.5) { let s = 0, t = 0; for (let x = start; x < n; x += L * per) { const X = Math.round(x); if (X < 1 || X >= n) continue; s += Math.max(rise[X], (rise[X - 1] || 0) * 0.9, (rise[X + 1] || 0) * 0.9); t++; } const z = t > 1 ? s / Math.sqrt(t) / dev : 0; if (z > top) { top = z; at = start / per; } }
      return { top, at };
    });
    const usual = found.map(x => x.top).sort((a, b) => a - b)[found.length >> 1];
    return found.map(x => ({ clear: Math.max(0, x.top - usual), at: x.at }));
  });
}

// Position and sizes from points and pixels ----------------------------------------
/** Shared coordinates of the points, and which of them every point uses. */
function layout(points) {
  const vals = [0, 1, 2].map(a => [...new Set(points.map(p => p.at[a]))].sort((x, y) => x - y)), at = points.map(p => p.at.map((v, a) => vals[a].indexOf(v)));
  return { vals, at, n: [3, 3 + vals[0].length, 3 + vals[0].length + vals[1].length] };
}

/** Straight edges of the building that follow from the points: pairs that differ in one direction only, nearest neighbours first. */
function edgesOf(at) {
  const out = [];
  for (let a = 0; a < 3; a++) {
    const lines = new Map();
    at.forEach((p, i) => { const k = p.filter((_, b) => b !== a).join(); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(i); });
    for (const l of lines.values()) { const s = [...new Map(l.map(i => [at[i][a], i])).entries()].sort((x, y) => x[0] - y[0]).map(x => x[1]); for (let i = 0; i + 1 < s.length; i++) out.push([s[i], s[i + 1]]); }
  }
  return out;
}

/** The picture as three smooth layers. */
function layers(img) {
  const c = crop(img, [0, 0, 1, 1], Math.min(1600, img.w), 4000), f = new Float32Array(c.rgb.length);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) for (let k = 0; k < 3; k++) { let s = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < c.w && Y < c.h) { s += c.rgb[(Y * c.w + X) * 3 + k]; n++; } } f[(y * c.w + x) * 3 + k] = s / n; }
  return { w: c.w, h: c.h, f };
}
function sample(L, x, y, k) {
  x -= 0.5; y -= 0.5;
  const X = Math.floor(x), Y = Math.floor(y);
  if (X < 0 || Y < 0 || X >= L.w - 1 || Y >= L.h - 1) return NaN;
  const u = x - X, v = y - Y, o = (Y * L.w + X) * 3 + k, f = L.f;
  return (f[o] * (1 - u) + f[o + 3] * u) * (1 - v) + (f[o + L.w * 3] * (1 - u) + f[o + L.w * 3 + 3] * u) * v;
}

/**
 * How far beside a predicted edge the real one lies, in pixels. A real edge changes the same way along its length, while
 * textures and grass do not; what lies behind it may change, so the length is judged in pieces.
 */
function besides(L, p, q, reach) {
  const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
  if (len < 12) return null;
  const nx = -dy / len, ny = dx / len, pieces = Math.max(1, Math.min(6, Math.round(len / 24))), per = Math.max(6, Math.min(24, Math.round(len / pieces / 1.5))), score = [];
  for (let d = -reach; d <= reach; d++) {
    let sum = 0, seen = 0;
    for (let s = 0; s < pieces; s++) {
      let e = 0, bad = 0;
      for (let k = 0; k < 3; k++) {
        let g = 0, m = 0;
        for (let i = 0; i < per; i++) { const t = (s + (i + 0.5) / per) / pieces, x = p[0] + dx * t + nx * d, y = p[1] + dy * t + ny * d, v = sample(L, x + nx * 1.5, y + ny * 1.5, k) - sample(L, x - nx * 1.5, y - ny * 1.5, k); if (Number.isFinite(v)) { g += v; m++; } }
        if (m < per * 0.7) bad = 1; else e += (g / m) ** 2;
      }
      if (!bad) { sum += Math.min(45, Math.sqrt(e)); seen++; }
    }
    if (seen < pieces * 0.6) return null;
    score.push(sum / seen);
  }
  const typical = [...score].sort((a, b) => a - b)[score.length >> 1];
  let best = -1, top = 0;
  score.forEach((v, i) => { const w = v * Math.exp(-(((i - reach) / (reach * 0.8)) ** 2)); if (w > top) { top = w; best = i; } });
  if (best < 0 || score[best] < 8 || score[best] < typical * 1.5) return null;
  const [a, b, c] = [score[best - 1] ?? 0, score[best], score[best + 1] ?? 0], bend = a - 2 * b + c;
  return { d: best - reach + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / bend)) : 0), nx, ny, strong: Math.min(1, score[best] / 30) };
}

/** How much of an edge there is right where one is expected, 0 to 1. full: the contrast that counts as a clear edge. */
function edgeAt(L, p, q, full = 30) {
  const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
  if (len < 5) return 0;
  const nx = -dy / len, ny = dx / len, pieces = Math.max(1, Math.min(8, Math.round(len / 20))), per = Math.max(5, Math.min(16, Math.round(len / pieces / 1.5)));
  let top = 0;
  for (const d of [-1, 0, 1]) {
    let sum = 0;
    for (let s = 0; s < pieces; s++) {
      let e = 0;
      for (let k = 0; k < 3; k++) { let g = 0, m = 0; for (let i = 0; i < per; i++) { const t = (s + (i + 0.5) / per) / pieces, x = p[0] + dx * t + nx * d, y = p[1] + dy * t + ny * d, v = sample(L, x + nx * 1.5, y + ny * 1.5, k) - sample(L, x - nx * 1.5, y - ny * 1.5, k); if (Number.isFinite(v)) { g += v; m++; } } if (m) e += (g / m) ** 2; }
      sum += Math.min(1, Math.sqrt(e) / full);
    }
    top = Math.max(top, (sum / pieces) * (d ? 0.85 : 1));
  }
  return top;
}

const pixel = (L, cam, p, aspect) => { const [x, y, z] = project(cam, p, aspect); return z > 0.3 ? [x * L.w, y * L.h] : null; };
/** The point in space at a place on a wall. */
const onWall = (axis, value, p, q) => (axis === 'z' ? [p, q, value] : [value, q, p]);

/** Move the eye until the block grid of these walls, { axis, value, across, up }, lies on the lines in the picture. */
function settleEye(L, cam, list, aspect) {
  for (const part of [0.4, 0.25, 0.15]) {
    const seen = [];
    for (const { axis, value, across: [p0, p1], up: [q0, q1] } of list) {
      const look = (from, to) => { const p = pixel(L, cam, from, aspect), q = pixel(L, cam, to, aspect), r = p && q && pixel(L, cam, from.map((y, n) => y + Math.sign(to[n] - y)), aspect); if (!r) return; const hit = besides(L, p, q, Math.max(3, Math.round(Math.hypot(r[0] - p[0], r[1] - p[1]) * part))); if (hit) { const mid = from.map((x, i) => (x + to[i]) / 2), m = pixel(L, cam, mid, aspect); seen.push({ mid, x: m[0] + hit.nx * hit.d, y: m[1] + hit.ny * hit.d, nx: hit.nx, ny: hit.ny, w: hit.strong }); } };
      for (let p = p0; p <= p1; p++) for (let q = q0; q < q1; q += 3) look(onWall(axis, value, p, q), onWall(axis, value, p, Math.min(q1, q + 3)));
      for (let q = q0; q <= q1; q++) for (let p = p0; p < p1; p += 4) look(onWall(axis, value, p, q), onWall(axis, value, Math.min(p1, p + 4), q));
    }
    if (seen.length < 8) return cam;
    const gap = e => { const c = { ...cam, eye: e }; return seen.map(o => { const p = pixel(L, c, o.mid, aspect), d = p ? ((p[0] - o.x) * o.nx + (p[1] - o.y) * o.ny) / L.h : 1; return (o.w * d) / Math.sqrt(1 + (d / 0.003) ** 2); }); };
    const eye = descend(cam.eye, gap, [0, 1, 2], 30).v;
    if (!eye.every((x, i) => Math.abs(x - cam.eye[i]) < 1.5)) return cam; // ran away: keep what we had
    cam = { ...cam, eye };
  }
  return cam;
}

/** Nearest whole numbers for a rising list, at least one apart, with one entry fixed at 0. */
function whole(d, fixed) {
  let paths = [{ w: [], e: 0 }];
  d.forEach((x, k) => {
    const next = new Map();
    for (const p of paths) for (const o of k === fixed ? [0] : [-1, 0, 1]) {
      const w = k === fixed ? 0 : Math.round(x) + o;
      if (k && w <= p.w[k - 1]) continue;
      const e = p.e + Math.min(0.12, (x - w) ** 2), old = next.get(w); // a post or a slab may well sit between two blocks
      if (!old || e < old.e) next.set(w, { w: [...p.w, w], e });
    }
    paths = next.size ? [...next.values()] : [{ w: [...paths[0].w, (paths[0].w[k - 1] ?? -1) + 1], e: paths[0].e + 9 }];
  });
  return paths.sort((a, b) => a.e - b.e)[0];
}

/**
 * Let the picture decide the sizes. The points only have to say roughly where corners are and which of them share a line:
 * coordinates given as equal stay equal, apart from that every one may move. look: the direction from orient().
 * Returns the corrected points with their camera, or null when the picture does not settle it.
 */
export function solveSizes(points, aspect, options = {}) {
  const straight = solve(points, aspect, options);
  // Some count depth away from the viewer instead of towards the south. Then the points only make sense mirrored.
  const back = options.look && solve(points.map(p => ({ ...p, at: [p.at[0], p.at[1], -p.at[2]] })), aspect, options);
  if (!back || (straight && straight.cost < back.cost * 2.5)) return straight;
  return { ...back, mirrored: true, changes: back.changes.map((l, a) => (a === 2 ? l.map(([x, y]) => [-x, y]).reverse() : l)) };
}
function solve(points, aspect, { img, look, fov } = {}) {
  if (points.length < 5) return null;
  const { vals, at, n } = layout(points);
  if (vals.filter(v => v.length > 1).length < 2) return null;
  if (!look) { // no direction from the pixels: take the one that fits the points best
    if (vals.some(v => v.length < 2) || points.length < 6) return null;
    const c = solveCamera(points, aspect, { fov: fov || GAME_FOV }).cam;
    look = { yaw: c.yaw, pitch: c.pitch, fov: c.fov, open: true };
  }
  const t = Math.tan(rad(look.fov) / 2), place = v => points.map((p, i) => ({ at: at[i].map((k, a) => v[n[a] + k]), seen: p.seen })), size = 3 + vals.flat().length, all = Array.from({ length: size }, (_, i) => i);
  // Pixels say nothing about scale. Short lengths do: nobody misjudges a door of two blocks, but everybody misjudges a wall of twelve.
  const steps = vals.flatMap((l, a) => l.slice(1).map((x, k) => { const g = x - l[k]; return [n[a] + k, g, g <= 2 ? 0.0012 : g <= 4 ? 0.0008 : 0.0004]; }));
  // The order of the coordinates is certain, so a solution that turns the building inside out is none.
  const hold = v => steps.flatMap(([k, g, f]) => { const x = (v[k + 1] - v[k]) / g; return [f * (x - 1), Math.max(0, 0.25 - x) * 0.3]; }), camera = (v, yaw) => ({ eye: v.slice(0, 3), yaw, pitch: look.pitch, fov: look.fov });
  const off = (v, yaw, weight) => {
    const { back, right, up } = axes(rad(yaw), rad(look.pitch)), out = [];
    points.forEach((p, i) => {
      const a = v[n[0] + at[i][0]] - v[0], b = v[n[1] + at[i][1]] - v[1], c = v[n[2] + at[i][2]] - v[2], z = -(a * back[0] + b * back[1] + c * back[2]);
      if (z < 0.2) { out.push(3 + (0.2 - z), 3); return; }
      const x = (a * right[0] + c * right[2]) / z / t / 2 - (p.seen[0] - 0.5) * aspect, y = -(a * up[0] + b * up[1] + c * up[2]) / z / t / 2 - (p.seen[1] - 0.5), far = Math.hypot(x, y), soft = weight / Math.sqrt(1 + (far / 0.03) ** 2);
      out.push(x * soft, y * soft);
    });
    return out;
  };
  // Which of the four sides is the front? The one with which the points make sense.
  const base = [n[0], n[1], n[2]].map((k, a) => [k, vals[a][0]]), pin = v => base.map(([k, x]) => (v[k] - x) * 0.05);
  const c0 = vals.map(l => (l[0] + l.at(-1)) / 2), wide = Math.max(4, ...vals.map(l => l.at(-1) - l[0])), sides = [];
  for (const turn of look.open ? [0] : [0, 90, 180, 270]) {
    const yaw = look.yaw + turn, { back } = axes(rad(yaw), rad(look.pitch));
    let r = null;
    for (const far of [1.6, 4]) { const start = [...c0.map((v, i) => v + back[i] * wide * far), ...vals.flat()], q = descend(descend(start, v => off(v, yaw, 1), [0, 1, 2], 20).v, v => [...off(v, yaw, 1), ...hold(v), ...pin(v)], all, 50); if (!r || q.e < r.e) r = q; }
    // The south front is by definition the wall that faces the viewer most.
    const aside = Math.abs(((yaw + 540) % 360) - 180);
    sides.push({ v: r.v, e: r.e * (look.open || aside <= 46 ? 1 : aside <= 60 ? 3 : 9), yaw });
  }
  sides.sort((a, b) => a.e - b.e);
  let { v, yaw } = sides[0], edges = 0;
  const missed = Math.sqrt(sum2(off(v, yaw, 1)) / points.length);
  if (img && missed < 0.05) {
    const L = layers(img), pairs = edgesOf(at), px = (cam, p) => { const [x, y, z] = project(cam, p, aspect); return z > 0.3 ? [x * L.w, y * L.h] : null; };
    for (const reach of [0.024, 0.018, 0.012, 0.008, 0.005]) {
      const cam = camera(v, yaw), pts = place(v).map(p => p.at), found = [];
      for (const [i, j] of pairs) {
        const lerp = m => pts[i].map((x, a) => x + (pts[j][a] - x) * m), p = px(cam, lerp(0.05)), q = px(cam, lerp(0.95)), hit = p && q && besides(L, p, q, Math.max(4, Math.round(reach * L.h)));
        if (hit) { const s = px(cam, lerp(0.5)); found.push({ i, j, x: s[0] + hit.nx * hit.d, y: s[1] + hit.ny * hit.d, nx: hit.nx, ny: hit.ny, w: hit.strong * Math.min(1, 0.4 + Math.hypot(q[0] - p[0], q[1] - p[1]) / 120) }); }
      }
      if (found.length < 4) break;
      const beside = w => { const k = camera(w, yaw), q = place(w).map(p => p.at); return found.map(f => { const s = px(k, q[f.i].map((x, a) => (x + q[f.j][a]) / 2)), e = s ? ((s[0] - f.x) * f.nx + (s[1] - f.y) * f.ny) / L.h : 1; return (f.w * e) / Math.sqrt(1 + (e / 0.004) ** 2); }); };
      const r = descend(v, w => [...beside(w), ...off(w, yaw, 0.1), ...hold(w), ...pin(w)], all, 40);
      if (!r.v.every(Number.isFinite)) break;
      v = r.v; edges = found.length;
    }
  }
  const eye = v.slice(0, 3), solved = vals.map((l, a) => l.map((_, k) => v[n[a] + k])), anchor = vals.map((l, a) => { if (a === 1) return 0; const uses = l.map((_, k) => at.filter(q => q[a] === k).length); return uses.indexOf(Math.max(...uses)); });
  // Seen from the eye, a building twice as large and twice as far looks the same. The block grid on its walls tells which
  // one it is, together with corners having to sit on whole blocks.
  const scales = Array.from({ length: 280 }, (_, i) => 0.6 * Math.exp((i * Math.log(2.4 / 0.6)) / 279)), walls = [];
  if (img) {
    const cam = camera(v, yaw);
    for (const a of [2, 0]) solved[a].forEach((value, k) => {
      const on = at.filter(q => q[a] === k); if (on.length < 3) return;
      const b = 2 - a, p = on.map(q => solved[b][q[b]]), q = on.map(r => solved[1][r[1]]), across = [Math.min(...p), Math.max(...p)], up = [Math.min(...q), Math.max(...q)];
      if (across[1] - across[0] >= 2.5 && up[1] - up[0] >= 1.8) walls.push({ a, k, across, up, area: (across[1] - across[0]) * (up[1] - up[0]) });
    });
    walls.sort((x, y) => y.area - x.area).splice(5);
    for (const w of walls) w.grid = grids(flatten(img, cam, 'xyz'[w.a], solved[w.a][w.k], w.across, w.up, 18), scales.map(x => 1 / x));
  }
  const tries = scales.map((s, i) => {
    const w = solved.map((l, a) => whole(l.map(x => s * (x - l[anchor[a]])), anchor[a]));
    return { s, i, w: w.map(x => x.w), fit: w.reduce((a, x) => a + x.e, 0) / 0.1, grid: walls.reduce((a, x) => a + x.grid[0][i].clear + x.grid[1][i].clear, 0) * 3, prior: (Math.log(s) / 0.35) ** 2 / 2 };
  });
  for (const t of tries) t.e = t.fit - t.grid + t.prior;
  tries.sort((a, b) => a.e - b.e);
  const { s, w } = tries[0], origin = vals.map((l, a) => Math.round(l[anchor[a]])), sizes = w.map((l, a) => l.map(x => x + origin[a]));
  let cam = camera(eye.map((e, a) => origin[a] + s * (e - solved[a][anchor[a]])), yaw);
  const exact = solved.map((l, a) => l.map(x => origin[a] + s * (x - l[anchor[a]])));
  if (img && walls.length) {
    const L = layers(img), px = (c, p) => { const [x, y, z] = project(c, p, aspect); return z > 0.3 ? [x * L.w, y * L.h] : null; }, pairs = edgesOf(at);
    const align = list => { cam = settleEye(L, cam, list.map(g => { const [x, y] = [[2 - g.a, g.across], [1, g.up]].map(([ax, r]) => r.map(v => Math.round(origin[ax] + s * (v - solved[ax][anchor[ax]])))); return { axis: 'xyz'[g.a], value: sizes[g.a][g.k], across: x, up: y }; }), aspect); };
    walls.forEach(g => { const n = tries[0].i; g.clear = g.grid[0][n].clear + g.grid[1][n].clear; });
    walls.sort((x, y) => y.clear * Math.sqrt(y.area) - x.clear * Math.sqrt(x.area));
    align(walls.slice(0, 1));
    // With the eye in place every corner follows from where it was pointed at, whatever its size was guessed to be.
    const settle = () => {
      const g = walls[0], fixed = n[g.a] + g.k, start = [...cam.eye, ...sizes.flat()], move = start.map((_, i) => i).filter(i => i > 2 && i !== fixed);
      const r = descend(start, w => [...off(w, yaw, 1), ...steps.map(([k, gap]) => Math.max(0, 0.25 - (w[k + 1] - w[k]) / gap) * 0.3)], move, 60).v;
      vals.forEach((l, a) => { const w = whole(l.map((_, k) => r[n[a] + k]), -1).w; w.forEach((x, k) => { if (n[a] + k !== fixed) sizes[a][k] = x; }); });
    };
    // The grid is known now, so every corner can only be in a few places. Take the ones where the picture has its edges.
    const cost = (list, lines) => {
      let e = 0;
      for (const i of list) {
        const P = at[i].map((k, a) => sizes[a][k]), c = px(cam, P); if (!c) { e += 9; continue; }
        const d = Math.hypot(c[0] - points[i].seen[0] * L.w, c[1] - points[i].seen[1] * L.h) / L.h;
        e += Math.min(7, (d / 0.013) ** 2 / 2);
        for (let a = 0; a < 3; a++) { let top = 0; for (const o of [1.3, -1.3]) { const q = px(cam, P.map((x, n) => (n === a ? x + o : x))); if (q) top = Math.max(top, edgeAt(L, c, q)); } e -= top * 1.6; }
      }
      for (const [i, j] of lines) { const p = px(cam, at[i].map((k, a) => sizes[a][k])), q = px(cam, at[j].map((k, a) => sizes[a][k])); if (p && q) e -= edgeAt(L, p, q) * 2.5; }
      return e;
    };
    const everyone = points.map((_, i) => i), worth = () => cost(everyone, pairs) + sizes.flat().filter(x => x % 1).length * 1.2;
    const improve = () => {
      let moved = false;
      sizes.forEach((l, a) => l.forEach((now, k) => {
        const list = at.map((q, i) => (q[a] === k ? i : -1)).filter(i => i >= 0), lines = pairs.filter(([i, j]) => list.includes(i) || list.includes(j));
        let best = now, low = Infinity;
        for (let c = -2; c <= 2; c += 0.5) {
          const x = Math.round(now * 2) / 2 + c;
          if ((k && x <= l[k - 1]) || (k + 1 < l.length && x >= l[k + 1])) continue;
          l[k] = x; const e = cost(list, lines) + (x % 1 ? 1.2 : 0) + (x === now ? -0.2 : 0);
          if (e < low) { low = e; best = x; }
        }
        l[k] = best; if (best !== now) moved = true;
      }));
      return moved;
    };
    const keep = () => sizes.map(l => [...l]), load = q => q.forEach((l, a) => l.forEach((x, k) => { sizes[a][k] = x; }));
    // Two ways to begin: from the measured sizes, and from the rays through the points. The one the picture supports better wins.
    const start = keep(); improve(); const one = { e: worth(), q: keep() };
    load(start); settle(); improve(); if (worth() > one.e - 0.5) load(one.q);
    for (let pass = 0; pass < 2; pass++) { align(walls.filter(g => Number.isInteger(sizes[g.a][g.k])).slice(0, 4)); if (!improve()) break; }
  }
  // Corners that were said to share a line but do not: move only them, along one direction, to where they are seen.
  const place2 = points.map((p, i) => at[i].map((k, a) => sizes[a][k])), miss2 = P => { const q = project(cam, P, aspect); return q[2] > 0.3 ? (i => Math.hypot((q[0] - points[i].seen[0]) * aspect, q[1] - points[i].seen[1])) : () => 9; };
  let apart = 0;
  if (img && walls.length) place2.forEach((P, i) => {
    const now = miss2(P)(i); if (now < 0.028) return;
    let best = null; for (let a = 0; a < 3; a++) for (let d = -9; d <= 9; d++) if (d) { const Q = [...P]; Q[a] += d; const e = miss2(Q)(i); if (!best || e + Math.abs(d) * 0.0006 < best.e) best = { e: e + Math.abs(d) * 0.0006, Q }; }
    if (best.e < 0.016 && best.e < now * 0.5) { place2[i] = best.Q; apart++; }
  });
  const out = points.map((p, i) => ({ at: place2[i], seen: p.seen })), gaps = out.map(p => { const q = project(cam, p.at, aspect); return Math.hypot((q[0] - p.seen[0]) * aspect, q[1] - p.seen[1]); });
  return { cost: sides[0].e, apart, cam, points: out, off: gaps, error: Math.sqrt(sum2(gaps) / gaps.length), missed, edges, scale: s, tries: tries.slice(0, 3), exact, changes: vals.map((l, a) => l.map((x, k) => [x, sizes[a][k]])) };
}

/**
 * Which plane does a wall stand on? corners are two opposite corners as seen in the picture. The camera is known, so on
 * the right plane the block borders fall on whole numbers and so do the corners. near: planes that are likely, from
 * walls already known. Returns { axis, value, across, up, clear } or null.
 */
export function findWall(img, cam, axis, corners, { near = [], within, home } = {}) {
  const aspect = img.w / img.h, a = 'xyz'.indexOf(axis), b = 2 - a, tries = [];
  for (let value = Math.round(cam.eye[a]) - 40; value <= Math.round(cam.eye[a]) + 40; value++) {
    if (Math.abs(value - cam.eye[a]) < 2 || (within && (value < within[a][0] || value > within[a][1]))) continue;
    const [p, q] = corners.map(c => locate(cam, c, { [axis]: value }, aspect)); if (!p || !q) continue;
    const raw = [Math.min(p[b], q[b]), Math.max(p[b], q[b]), Math.min(p[1], q[1]), Math.max(p[1], q[1])], r = raw.map(Math.round);
    if (r[1] - r[0] < 2 || r[3] - r[2] < 2 || r[1] - r[0] > 48 || r[3] - r[2] > 40 || r[2] < -3 || (within && (r[0] < within[b][0] || r[1] > within[b][1]))) continue;
    const g = grids(flatten(img, cam, axis, value, [r[0], r[1]], [r[2], r[3]], 18), [1, 0.83, 0.87, 0.91, 1.09, 1.13, 1.18]), on = d => (Math.min(d[0].at, 1 - d[0].at) < 0.12 ? d[0].clear : 0);
    const loose = raw.reduce((e, x, i) => e + (x - r[i]) ** 2, 0) / 4;
    tries.push({ axis, value, across: [r[0], r[1]], up: [r[2], r[3]], clear: on(g[0]) + on(g[1]), score: on(g[0]) + on(g[1]) - loose * 8 + (near.includes(value) ? 4 : 0) - Math.abs(value - (home ?? value)) * 0.12 });
  }
  return tries.sort((x, y) => y.score - x.score)[0] || null;
}

/**
 * The whole camera from one wall that faces the viewer, given by two loosely pointed opposite corners. How far away it is
 * follows from the size its blocks have in the picture, so nobody has to count or guess anything. The lower left corner
 * of the wall becomes x 0, y 1, and the wall stands on z 0. slack: how much fainter the grid of other sizes may be.
 */
export function camerasFromWall(img, look, corners, slack = 2.2) {
  const aspect = img.w / img.h, yaw = turned(look), unit = { eye: [0, 0, 0], yaw, pitch: look.pitch, fov: look.fov };
  const [a, b] = corners.map(c => locate(unit, c, { z: -1 }, aspect)); if (!a || !b) return null;
  const across = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], up = [Math.min(a[1], b[1]), Math.max(a[1], b[1])], tall = up[1] - up[0], guess = Math.sqrt(tall * (across[1] - across[0])) / 7; // whether a low house or a slim tower, most walls have about fifty blocks
  if (tall < 0.01 || across[1] - across[0] < 0.01) return null;
  const scales = Array.from({ length: 420 }, (_, i) => 0.38 * Math.exp((i * Math.log(2.6 / 0.38)) / 419)), total = scales.map(s => -((Math.log(s) / 0.38) ** 2)), views = [0, 0.12].map(m => {
    const wide = [across[0] - m * tall, across[1] + m * tall], g = grids({ ...flatten(img, unit, 'z', -1, wide, up, 18 / guess), per: 18 }, scales);
    scales.forEach((_, i) => { total[i] += g[0][i].clear + g[1][i].clear; }); return { wide, g };
  });
  // Usually one size stands out. When the grid is faint, other sizes stay in the running.
  const peaks = total.map((t, i) => [t, i]).filter(([t, i]) => total.slice(Math.max(0, i - 12), i + 13).every(x => x <= t)).sort((p, q) => q[0] - p[0]);
  return peaks.filter(([t], i) => !i || (i < 5 && t > peaks[0][0] - slack)).map(([, best]) => {
  const size = guess * scales[best], far = 1 / size, { wide, g } = views[0];
  const line = (from, at, near) => { const first = from + at * guess; return first + Math.round((near - first) / size) * size; };
  let cam = { ...unit, eye: [-line(wide[0], g[0][best].at, across[0]) * far, 1 - line(up[0], tall / guess - g[1][best].at, up[0]) * far, far] };
  const W = Math.max(2, Math.round((across[1] - across[0]) / size)), H = Math.max(2, Math.round(tall / size)), L = layers(img);
  // Rows of planks look alike, so the height is checked against the strongest level lines: the ground and the top.
  if (g[1][best].clear < 1.5) {
    let top = -1, shift = 0;
    for (let d = -0.8; d <= 0.8; d += 0.05) { const c = { ...cam, eye: [cam.eye[0], cam.eye[1] + d, cam.eye[2]] }; let e = -d * d * 0.3; for (let q = 1; q <= H + 1; q++) { const p = pixel(L, c, [0.2, q, 0], aspect), r = pixel(L, c, [W - 0.2, q, 0], aspect); if (p && r) e += edgeAt(L, p, r); } if (e > top) { top = e; shift = d; } }
    cam.eye[1] += shift;
  }
  cam = settleEye(L, cam, [{ axis: 'z', value: 0, across: [0, W], up: [1, H + 1] }], aspect);
  return { cam, clear: total[best] };
  });
}
export const cameraFromWall = (...a) => camerasFromWall(...a)?.[0] || null;

/** The direction from orient() leaves open which way is the front: that is a matter of naming. facing: settled by facingOf(). */
const turned = look => look.facing ?? (look.yaw > 45 ? look.yaw - 90 : look.yaw);
/** How steep a line along x (a = 0) or along z (a = 2) runs through a spot of the picture. */
const slopeAt = (cam, aspect, u, v, a) => { const d = locate(cam, [u, v], { z: cam.eye[2] - 1 }, aspect), e = [...d]; e[a] += 1e-3; const q = project(cam, e, aspect), p = project(cam, d, aspect); return (q[1] - p[1]) / (q[0] - p[0]); };
/** Every level line in a part of the picture, be it a rim, a window or a border between blocks: w above 0 runs along x, below 0 along z. */
function levels(img, cam, [u0, v0, u1, v1]) {
  const aspect = img.w / img.h, votes = [];
  for (const l of linesOf(img)) {
    const u = l.x / aspect + 0.5, v = 0.5 - l.y; if (u < u0 || u > u1 || v < v0 || v > v1) continue;
    const [x, z] = [0, 2].map(a => Math.atan(slopeAt(cam, aspect, u, v, a) / aspect)), off = k => Math.abs(Math.atan(Math.tan(Math.atan2(-l.dy, l.dx) - k))), f = off(x), s = off(z), split = Math.abs(x - z);
    if (split < 0.06 || Math.min(f, s) > Math.min(0.06, split * 0.35)) continue;
    votes.push({ u, w: l.len * Math.min(1, split / 0.2) * (f < s ? 1 : -1) });
  }
  return votes;
}
/** Which of the two directions is the front? The one along which the lines of the walls that were called front run. */
export function facingOf(img, look, fronts) {
  const yaw = turned(look), cam = { eye: [0, 0, 0], yaw, pitch: look.pitch, fov: look.fov }; let sum = 0, all = 0;
  for (const c of fronts) { const [u0, u1] = [c[0][0], c[1][0]].sort((p, q) => p - q), [v0, v1] = [c[0][1], c[1][1]].sort((p, q) => p - q); for (const l of levels(img, cam, [u0, v0, u1, v1])) { sum += l.w; all += Math.abs(l.w); } }
  return { ...look, facing: sum < -all * 0.6 ? (yaw > 0 ? yaw - 90 : yaw + 90) : yaw };
}

/**
 * A piece that was pointed at as one front wall often holds a corner of the building: a front and the side next to it.
 * Where upper and lower edge both change direction at one upright line, it is cut there. look: the direction from
 * orient(), no position is needed. Returns { front, side, sure }, each two corners, or null when it is one flat wall.
 */
export function splitAtCorner(img, look, corners) {
  const L = layersOf(img), aspect = img.w / img.h, yaw = turned(look), cam = { eye: [0, 0, 0], yaw, pitch: look.pitch, fov: look.fov };
  if (Math.abs(yaw) < 4) return null;
  const [u0, u1] = [corners[0][0], corners[1][0]].sort((p, q) => p - q), [v0, v1] = [corners[0][1], corners[1][1]].sort((p, q) => p - q), wide = u1 - u0, tall = v1 - v0;
  const slope = (u, v, a) => slopeAt(cam, aspect, u, v, a);
  const px = (u, v) => [u * L.w, v * L.h], run = (u, v, to, a) => { const from = u + (to - u) * 0.04, end = u + (to - u) * 0.96, k = slope(u, v, a); return edgeAt(L, px(from, v + k * (from - u)), px(end, v + k * (end - u)), 80) * Math.abs(end - from); };
  const left = yaw < 0, near = Math.max(0.03, tall * 0.28), steps = Math.max(8, Math.round((near * 2 * L.h) / 2.5));
  const rim = (u, at, whole) => { let best = null; for (let i = 0; i <= steps; i++) { const v = at - near + (2 * near * i) / steps, e = whole ? run(u, v, whole > 0 ? u1 : u0, 0) / wide : (run(u, v, u0, left ? 2 : 0) + run(u, v, u1, left ? 0 : 2)) / wide; if (!best || e > best.e) best = { v, e }; } return best; };
  const votes = levels(img, cam, [u0, v0 - near, u1, v1 + near]);
  const worth = u => votes.reduce((e, o) => e + o.w * ((o.u > u) === left ? 1 : -1), 0), all = votes.reduce((e, o) => e + Math.abs(o.w), 0);
  let best = null;
  for (let i = 0; i <= 80; i++) {
    const u = u0 + wide * (0.05 + (0.9 * i) / 80), t = rim(u, v0), b = rim(u, v1), up = Array.from({ length: 6 }, (_, k) => edgeAt(L, px(u, t.v + ((b.v - t.v) * (k + 0.1)) / 6), px(u, t.v + ((b.v - t.v) * (k + 0.9)) / 6), 20)).sort((p, q) => p - q)[1], e = worth(u) / Math.max(1e-6, all) + (t.e + b.e) * 0.3 + up * 0.3;
    if (!best || e > best.e) best = { u, t, b, up, e };
  }
  const flat = votes.reduce((e, o) => e + o.w, 0), sure = (worth(best.u) - flat) / Math.max(1e-6, all);
  if (best.up < 0.25 || sure < 0.12 || worth(best.u) < all * 0.8 || all < tall * 0.5) return null;
  const { u, t, b } = best, end = left ? u1 : u0, back = left ? u0 : u1, far = (to, v, a) => v + slope(u, v, a) * (to - u);
  return { sure, front: [[u, b.v], [end, far(end, t.v, 0)]], side: [[u, b.v], [back, far(back, t.v, 2)]] };
}

/** Move the four sides of a wall to where it really ends: the outermost line nearby that is an edge along its whole length. */
export function trimWall(img, cam, wall) {
  const L = layersOf(img), aspect = img.w / img.h, w = { ...wall, across: [...wall.across], up: [...wall.up] };
  const side = (k, q) => { const p = k < 2 ? [onWall(w.axis, w.value, q, w.up[0] + 0.3), onWall(w.axis, w.value, q, w.up[1] - 0.3)] : [onWall(w.axis, w.value, w.across[0] + 0.3, q), onWall(w.axis, w.value, w.across[1] - 0.3, q)], [a, b] = p.map(x => pixel(L, cam, x, aspect)); return a && b ? edgeAt(L, a, b) : 0; };
  for (let pass = 0; pass < 2; pass++) for (const k of [2, 3, 0, 1]) {
    const box = k < 2 ? w.across : w.up, now = box[k % 2], out = k % 2 ? 1 : -1, reach = k < 2 ? 3 : 2, list = [];
    for (let d = -reach; d <= reach; d++) { const q = now + d; if ((k % 2 ? q - box[0] : box[1] - q) < 2) continue; list.push({ q, e: side(k, q) - Math.abs(d) * 0.07, d }); }
    // Inside a wall there are strong edges too, such as between a post and the planks. Only go there when nothing ends here.
    if ((list.find(x => !x.d)?.e ?? 0) > 0.18) for (let i = list.length - 1; i >= 0; i--) if (list[i].d * out < 0) list.splice(i, 1);
    const top = Math.max(...list.map(x => x.e)); if (!(top > 0.2)) continue;
    box[k % 2] = list.filter(x => x.e >= top * 0.85).sort((x, y) => (y.q - x.q) * out)[0].q;
  }
  // A piece that was pointed at round a corner: beyond the corner the lower and upper edge leave the lines of this wall.
  const rims = w.up.map(q => { const l = Array.from({ length: w.across[1] - w.across[0] }, (_, i) => { const [a, b] = [i + 0.05, i + 0.95].map(p => pixel(L, cam, onWall(w.axis, w.value, w.across[0] + p, q), aspect)); return a && b ? edgeAt(L, a, b, 400) : 0; }), usual = Math.max(0.05, [...l].sort((x, y) => x - y)[l.length >> 1]); return l.map(x => x / usual); });
  const held = rims[0].map((x, i) => Math.max(x, rims[1][i])), good = held.filter(x => x > 0.6).length;
  if (good >= held.length * 0.5) {
    const past = l => { if (Math.min(...l.slice(0, 3)) > 0.35) return 0; let n = 0; l.slice(0, l.length >> 1).forEach((x, i) => { if (x < 0.42) n = i + 1; }); return n; };
    const from = past(held), to = held.length - past([...held].reverse());
    w.across = [w.across[0] + from, w.across[0] + to];
  }
  return w;
}

function resting(cam, corners, base, aspect) {
  const value = base.value - 2, [p, q] = corners.map(c => locate(cam, c, { z: value }, aspect)); if (!p || !q) return null;
  const across = [Math.round(Math.min(p[0], q[0])), Math.round(Math.max(p[0], q[0]))], up = [base.up[1], Math.round(Math.max(p[1], q[1]))];
  return Math.min(p[1], q[1]) < base.up[1] - 1.2 || across[1] - across[0] < 2 || across[1] - across[0] > 40 || up[1] - up[0] < 2 || up[1] - up[0] > 20 || across[0] >= base.across[1] || across[1] <= base.across[0] ? null : { axis: 'z', value, across, up, clear: 0, weak: true };
}
function grounded(cam, corners, y, aspect) {
  const [low, high] = [...corners].sort((p, q) => q[1] - p[1]), foot = locate(cam, low, { y }, aspect); if (!foot) return null;
  const value = Math.round(foot[2]), [p, q] = [low, high].map(c => locate(cam, c, { z: value }, aspect)); if (!p || !q) return null;
  const across = [Math.round(Math.min(p[0], q[0])), Math.round(Math.max(p[0], q[0]))], up = [y, Math.round(q[1])];
  return across[1] - across[0] < 2 || across[1] - across[0] > 40 || up[1] - y < 2 || up[1] - y > 30 ? null : { axis: 'z', value, across, up, clear: 0, weak: true };
}

/**
 * Find all pieces of wall, { faces: 'front' or 'side', corners }, that were pointed at. known: walls found earlier.
 * Walls of one building meet: a side wall stands where a front wall ends, so they settle each other's edges.
 */
export function surveyWalls(img, cam, pieces, known = [], options = {}) {
  const main = known[0], out = [...known], missing = [];
  const order = pieces.map((w, i) => ({ ...w, i, area: Math.abs((w.corners[0][0] - w.corners[1][0]) * (w.corners[0][1] - w.corners[1][1])) })).sort((p, q) => (p.faces === q.faces ? q.area - p.area : p.faces === 'front' ? -1 : 1));
  for (const w of order) {
    const axis = w.faces === 'front' ? 'z' : 'x', fronts = out.filter(o => o.axis === 'z'), base = main || fronts[0];
    // A camera that was worked out from the largest front has that wall on z 0. It is not looked for anywhere else.
    const within = base && base.axis === 'z' ? [[base.across[0] - 16, base.across[1] + 16], null, [base.value - 34, base.value + 12]] : !base && options.placed && axis === 'z' ? [[-40, 60], null, [-1, 1]] : undefined;
    const near = axis === 'x' ? fronts.flatMap(f => f.across) : out.filter(o => o.axis === 'x').flatMap(o => o.across);
    let f = findWall(img, cam, axis, w.corners, { near, within, home: axis === 'z' ? base?.value ?? (options.placed ? 0 : undefined) : undefined });
    // No clear block grid, as on a small dark shed: then it is taken to stand on the ground, which also tells how far away it is.
    // One that begins at the top of the first wall stands on that, a little further back.
    if (axis === 'z' && base && (!f || f.clear < 1.2)) { const g = resting(cam, w.corners, base, img.w / img.h) || grounded(cam, w.corners, base.up[0], img.w / img.h); if (g && within && g.value >= within[2][0] && g.value <= within[2][1]) { out.push(g); continue; } }
    // A side wall stands at the end of a front wall. One that does not, without a clear grid of its own, was pointed at wrongly.
    if (!f || (out.length && f.clear < 1.2) || (axis === 'x' && fronts.length && f.clear < 5 && near.every(x => Math.abs(x - f.value) > 2))) { missing.push(w.i); continue; }
    // Bodies are fitted as a whole later, which finds the ends of a front better than its edges alone do.
    const t = axis === 'z' && options.fronts === 'loose' ? f : trimWall(img, cam, f);
    const shared = (p, q) => Math.max(0, Math.min(p[1], q[1]) - Math.max(p[0], q[0])), room = w => (w.across[1] - w.across[0]) * (w.up[1] - w.up[0]), twin = out.findIndex(o => o.axis === axis && o.value === t.value && shared(o.across, t.across) * shared(o.up, t.up) > Math.min(room(o), room(t)) * 0.5);
    if (twin < 0) out.push(t); else out[twin] = t;
  }
  for (const s of out.filter(o => o.axis === 'x')) {
    const f = out.filter(o => o.axis === 'z' && o.up[0] < s.up[1] && s.up[0] < o.up[1]).map(o => ({ o, e: Math.min(...o.across.map(x => Math.abs(x - s.value))) + Math.min(...s.across.map(z => Math.abs(z - o.value))) })).sort((p, q) => p.e - q.e)[0];
    if (!f || f.e > 4) continue;
    const end = Math.abs(f.o.across[0] - s.value) <= Math.abs(f.o.across[1] - s.value) ? 0 : 1, close = Math.abs(s.across[0] - f.o.value) <= Math.abs(s.across[1] - f.o.value) ? 0 : 1;
    f.o.across[end] = s.value; s.across[close] = f.o.value;
    if (Math.abs(s.up[1] - f.o.up[1]) === 1) s.up[1] = f.o.up[1];
    if (Math.abs(s.up[0] - f.o.up[0]) <= 1) s.up[0] = f.o.up[0];
  }
  const walls = out.filter(w => w.across[1] - w.across[0] >= 2 && w.up[1] - w.up[0] >= 1), first = !known.length && walls.find(w => w.axis === 'z');
  if (!first) return { cam, walls, missing };
  // Now that the ends of the first wall are known: its lower left corner becomes x 0, y 1, and it stands on z 0.
  const move = [first.across[0], first.up[0] - 1, first.value], by = { x: move[0], y: move[1], z: move[2] };
  for (const w of walls) { w.value -= by[w.axis]; const o = by[w.axis === 'z' ? 'x' : 'z']; w.across = w.across.map(v => v - o); w.up = w.up.map(v => v - by.y); }
  return { cam: { ...cam, eye: cam.eye.map((v, i) => v - move[i]) }, walls, missing };
}
const drawn = new WeakMap(), linesOf = img => { if (!drawn.has(img)) drawn.set(img, segments(img)); return drawn.get(img); };
const kept = new WeakMap(), layersOf = img => { if (!kept.has(img)) kept.set(img, layers(img)); return kept.get(img); };
