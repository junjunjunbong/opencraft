// What stands on the bodies of a building and lies around them: chimneys, railings on open terraces, and the land with its
// paths and pools. Found the same way as the bodies: put a guess where it could be and keep it when it explains the picture.
import { block } from './blocks.js';
import { tileFor, draw } from './textures.js';
import { compile } from './build.js';
import { render } from './render.js';
import { crop } from './picture.js';
import { project, flatten } from './camera.js';
import { cast, misfit, apart, stage } from './volumes.js';
import { lab } from './walls.js';

/** Chimneys as bodies without a roof. Looks at everything that rises above the building or breaks the colour of a roof. */
export function chimneys(img, cam0, bodies) {
  // Small things need a sharper copy of the picture, with room above the roofs.
  const S = stage(img, cam0, bodies.map(b => ({ ...b, y: [b.y[0], b.y[1] + (/gable|hip/.test(b.roof.style) ? Math.ceil((b.roof.style === 'gable-z' ? b.x[1] - b.x[0] : b.z[1] - b.z[0]) / 2) * (b.roof.steep ? 2 : 1) : 0) + 4] })), 26000), { w, h, n, box, cam, rgb, away } = S, aspect = S.img.w / S.img.h, found = [], at = p => { const [u, v] = project(cam, p, aspect); return [((u - box[0]) / (box[2] - box[0])) * w, ((v - box[1]) / (box[3] - box[1])) * h]; };
  // A stack beside the house has to show more clearly, with sky above it. What ends in front of a roof is a corner or a shadow.
  const inside = (x, z, W, D) => bodies.some(b => x < b.x[1] && x + W > b.x[0] && z < b.z[1] && z + D > b.z[0]), sky = (x, y, z, W, D) => [0.2, 0.5, 0.8].filter(q => { const p = at([x + W * q, y, z + D / 2]), X = Math.round(p[0]), Y = Math.round(p[1]) - 3; return X >= 0 && Y >= 0 && X < w && Y < h && S.seen[Y * w + X]; }).length < 2;
  for (let turn = 0; turn < 3; turn++) {
    const all = [...bodies, ...found], { e, mid } = misfit(S, all, true), odd = new Uint8Array(n), [fx, fy, fz] = S.from, [dx, dy, dz] = S.dim;
    // A chimney rises above every roof next to it. What does not is a beam or a shadow on a wall.
    const height = (x, z) => { x -= fx; z -= fz; if (x < 0 || z < 0 || x >= dx || z >= dz) return -99; for (let y = dy - 1; y >= 0; y--) if (S.cell[(y * dz + z) * dx + x]) return y + fy + 1; return -99; }, tall = Array.from({ length: dz }, (_, z) => Array.from({ length: dx }, (_, x) => height(x + fx, z + fz)));
    const above = (x, z, W, D) => { let m = -99; for (let q = z - 1; q <= z + D; q++) for (let p = x - 1; p <= x + W; p++) m = Math.max(m, tall[q - fz]?.[p - fx] ?? -99); return m; };
    for (let o = 0; o < n; o++) { const c = S.seen[o]; odd[o] = c ? (Math.floor(c / 3) % 2 === 0 && apart(rgb, o * 3, mid, c * 9) > 0.85 ? 1 : 0) : away[o] > 0.6 ? 1 : 0; }
    // Thin strips along the edges only say that the camera is a little off.
    const solid = new Uint8Array(n), R = 2; for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) { let c = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) c += odd[(y + j) * w + x + i]; if (c >= 20) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) solid[(y + j) * w + x + i] = odd[(y + j) * w + x + i]; } odd.set(solid);
    const spots = [];
    for (let s = 0; s < n; s++) if (odd[s]) {
      const q = [s], b = { n: 0, l: w, r: 0, t: h, all: [] }; odd[s] = 0;
      while (q.length) { const o = q.pop(), x = o % w, y = (o - x) / w; b.n++; b.all.push([x, y]); b.t = Math.min(b.t, y); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j, p = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && odd[p]) { odd[p] = 0; q.push(p); } } }
      if (b.n < 16) continue;
      for (const [x, y] of b.all) if (y < b.t + 9) { b.l = Math.min(b.l, x); b.r = Math.max(b.r, x + 1); } // its width where it ends
      spots.push(b);
    }
    let best = null;
    for (const s of spots.sort((p, q) => q.n - p.n).slice(0, 6)) for (const b of bodies) for (const [W, D] of [[1, 1], [2, 1], [1, 2], [2, 2]]) for (let x = b.x[0] - W; x <= b.x[1]; x++) for (let z = b.z[0] - D; z <= b.z[1]; z++) {
      // The highest corner tells how tall it is at this place, then its width must fit too.
      const top = Y => { const c = [[x, z], [x + W, z], [x, z + D], [x + W, z + D]].map(([p, q]) => at([p, Y, q])); return { t: Math.min(...c.map(p => p[1])), l: Math.min(...c.map(p => p[0])), r: Math.max(...c.map(p => p[0])) }; };
      let Y = b.y[1] + 1; while (Y < b.y[1] + 16 && Math.abs(top(Y + 1).t - s.t) < Math.abs(top(Y).t - s.t)) Y++;
      const roof = above(x, z, W, D), unit = Math.abs(at([x + 1, Y, z])[0] - at([x, Y, z])[0]) || 1, m = top(Y); if (Math.abs(m.l - s.l) > unit * 0.75 || Math.abs(m.r - s.r) > unit * 0.75) continue;
      for (const y of [Y - 1, Y, Y + 1]) { if (y <= b.y[1] + 1 || y <= roof) continue; const c = { x: [x, x + W], y: [b.y[0], y], z: [z, z + D], roof: { style: 'none', over: 0, steep: 0 }, chimney: true }, gain = e - misfit(S, [...all, c]) - W * D * 0.5; if (gain > Math.max(16, s.n * 0.35) && gain > (best?.gain || 0) && (inside(x, z, W, D) || (gain > 32 && sky(x, y, z, W, D)))) best = { gain, c }; }
    }
    if (!best) break; found.push(best.c);
  }
  return found;
}

const top = name => { const c = tileFor(block(name), 'top')[1]; return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); }, grey = c => c[0] * 0.35 + c[1] * 0.45 + c[2] * 0.2;
const NATURAL = ['grass_block', 'sand', 'red_sand', 'snow_block', 'stone', 'podzol'], LAID = ['dirt_path', 'cobblestone', 'gravel', 'coarse_dirt', 'sand', 'stone_bricks', 'smooth_stone', 'stone', 'andesite', 'bricks', 'oak_planks', 'spruce_planks', 'birch_planks', 'dark_oak_planks', 'white_concrete', 'light_gray_concrete', 'gray_concrete', 'polished_andesite', 'smooth_sandstone', 'smooth_quartz', 'farmland', 'deepslate_tiles', 'snow_block'];
const TRODDEN = ['dirt_path', 'coarse_dirt', 'cobblestone', 'gravel'];
const nearest = (rgb, light, names) => { const v = lab(rgb.map(c => c / light)); let best = null; for (const n of names) { const t = lab(top(n)), d = Math.hypot((v[0] - t[0]) * 0.7, v[1] - t[1], v[2] - t[2]); if (!best || d < best.d) best = { d, n }; } return best; };

/**
 * The land around the bodies as drawing operations: natural ground, and on it every patch of something else, such as a
 * terrace, a path or a pool. Call it with the stage the bodies were fitted on. by: where the new numbers start.
 */
export function land(S, bodies, by = { x: 0, y: 0, z: 0 }) {
  const { img, cam } = S, Y = Math.min(...bodies.map(b => b.y[0])), aspect = img.w / img.h, span = k => [Math.min(...bodies.map(b => b[k][0])), Math.max(...bodies.map(b => b[k][1]))], [x0, x1] = span('x'), [z0, z1] = span('z');
  const X = [x0 - 9, x1 + 9], Z = [z0 - 6, z1 + 12], per = 6, W = X[1] - X[0], H = Z[1] - Z[0], cells = Array(W * H).fill(null);
  if (cam.eye[1] < Y + 0.5) return null;
  misfit(S, bodies); const flat = flatten(img, cam, 'y', Y, X, Z, per);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = X[0] + i, z = Z[0] + j, c = [[x, z], [x + 1, z], [x, z + 1], [x + 1, z + 1]].map(([p, q]) => project(cam, [p, Y, q], aspect)); if (c.some(p => p[2] < 0.3)) continue;
    const wide = (Math.max(...c.map(p => p[0])) - Math.min(...c.map(p => p[0]))) * img.w, high = (Math.max(...c.map(p => p[1])) - Math.min(...c.map(p => p[1]))) * img.h; if (high < 2.5 || wide < 4) continue;
    if ([[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].some(([p, q]) => cast(S, x + p - cam.eye[0], Y - cam.eye[1], z + q - cam.eye[2]))) continue;
    const px = []; for (let q = 1; q < per - 1; q++) for (let p = 1; p < per - 1; p++) { const o = ((j * per + q) * flat.w + i * per + p) * 3; if (Number.isFinite(flat.f[o])) px.push([flat.f[o], flat.f[o + 1], flat.f[o + 2]]); } if (px.length < 12) continue;
    const mid = [0, 1, 2].map(k => px.map(p => p[k]).sort((a, b) => a - b)[px.length >> 1]); cells[j * W + i] = { i, j, rgb: mid, v: lab(mid) };
  }
  const list = cells.filter(Boolean), far = (a, b) => Math.hypot((a[0] - b[0]) * 0.35, a[1] - b[1], a[2] - b[2]); if (list.length < 30) return null;
  // The commonest colour out there is the natural ground.
  const crowd = list.filter((_, i) => i % 3 === 0).map(c => [list.filter(o => far(o.v, c.v) < 9), c]).sort((p, q) => q[0].length - p[0].length)[0][0], mean = l => [0, 1, 2].map(k => l.reduce((a, c) => a + c.rgb[k], 0) / l.length), ground = mean(crowd), G = lab(ground);
  const base = NATURAL.map(n => { const t = top(n), l = grey(ground) / grey(t); return { n, l, d: far(lab(ground.map(c => c / l)), lab(t)) + Math.abs(Math.log(l / 0.95)) * 12 }; }).sort((p, q) => p.d - q.d)[0], light = Math.max(0.4, Math.min(1.3, base.l));
  const kind = c => (c.rgb[2] > c.rgb[0] + 28 && c.rgb[2] >= c.rgb[1] - 4 ? 'water' : nearest(c.rgb, light, LAID).n), patches = [], leafy = c => base.n === 'grass_block' && c.rgb[1] > c.rgb[0] * 1.08 && c.rgb[1] > c.rgb[2] * 1.2, left = new Set(list.filter(c => far(c.v, G) > 13 && !leafy(c)));
  while (left.size) {
    const first = left.values().next().value, q = [first], patch = []; left.delete(first);
    while (q.length) { const c = q.pop(); patch.push(c); for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) { const o = c.i + a >= 0 && c.i + a < W && cells[(c.j + b) * W + c.i + a]; if (o && left.has(o)) { left.delete(o); q.push(o); } } }
    if (patch.length >= 4) patches.push(patch);
  }
  // Water stands a little lower than the ground, so its far edge is judged at that height.
  const wet = (x, z) => { let n = 0; for (const [p, q] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const at = [x + p, Y - 0.125, z + q], [u, v] = project(cam, at, aspect), i = Math.floor(u * img.w), j = Math.floor(v * img.h); if (i < 0 || j < 0 || i >= img.w || j >= img.h || cast(S, at[0] - cam.eye[0], at[1] - cam.eye[1], at[2] - cam.eye[2])) continue; const o = (j * img.w + i) * 3; if (kind({ rgb: [img.rgb[o], img.rgb[o + 1], img.rgb[o + 2]] }) === 'water') n++; } return n >= 3; };
  const ops = [], notes = [], where = c => [X[0] + c.i, Z[0] + c.j], range = (l, k) => [Math.min(...l.map(c => where(c)[k])), Math.max(...l.map(c => where(c)[k]))];
  for (const patch of patches) {
    // Inside a patch: large even areas become one block each, the rest is a mixture such as a trodden path.
    let rest = patch;
    for (let more = 0; more < 4 && rest.length; more++) {
      const same = rest.map(c => rest.filter(o => far(o.v, c.v) < 9)).sort((p, q) => q.length - p.length)[0]; if (same.length < 6) break;
      const keep = k => { const m = new Map(); for (const c of same) m.set(where(c)[k], (m.get(where(c)[k]) || 0) + 1); const most = Math.max(...m.values()); return [...m].filter(([, v]) => v >= most * 0.5).map(([p]) => p); }, xs = keep(0), zs = keep(1), a = [Math.min(...xs), Math.max(...xs)], b = [Math.min(...zs), Math.max(...zs)], inside = c => { const [x, z] = where(c); return x >= a[0] && x <= a[1] && z >= b[0] && z <= b[1]; };
      if (same.filter(inside).length < (a[1] - a[0] + 1) * (b[1] - b[0] + 1) * 0.72) break;
      const name = kind({ rgb: mean(same) }), like = new Set(patch.filter(c => kind(c) === name).map(c => where(c).join()));
      // The last row often shows the rim as well, so its colour is a little off.
      for (const [r, s, k] of [[a, b, 0], [b, a, 1]]) for (const end of [0, 1]) for (let go = 0; go < 2; go++) { const p = r[end] + (end ? 1 : -1); let hits = 0; for (let q = s[0]; q <= s[1]; q++) hits += like.has((k ? [q, p] : [p, q]).join()) || (name === 'water' && wet(...(k ? [q, p] : [p, q]))); if (hits < (s[1] - s[0] + 1) * 0.6) break; r[end] = p; }
      ops.push({ type: 'box', from: [a[0], Y - 1, b[0]], to: [a[1], Y - 1, b[1]], block: name }); notes.push({ name, x: a, z: b }); rest = rest.filter(c => !inside(c) && !same.includes(c));
    }
    if (rest.length < 5) continue;
    const [a, b] = [range(rest, 0), range(rest, 1)], key = {}, rows = Array.from({ length: b[1] - b[0] + 1 }, () => Array(a[1] - a[0] + 1).fill('.')), letters = new Map();
    for (const c of rest) { const name = nearest(c.rgb, light, TRODDEN).n, [x, z] = where(c); if (!letters.has(name)) letters.set(name, String.fromCharCode(65 + letters.size)); key[letters.get(name)] = name; rows[z - b[0]][x - a[0]] = letters.get(name); }
    for (let r = 1; r + 1 < rows.length; r++) if (rows[r].every(c => c === '.')) rows[r] = [...rows[r - 1]];
    ops.push({ type: 'pattern', axis: 'y', at: Y - 1, from: [a[0], b[0]], rows: rows.map(r => r.join('')), key }); notes.push({ name: 'a path', x: a, z: b });
  }
  const reach = k => { const l = [...span(k).map((v, i) => v + (i ? 5 : -6)), ...notes.flatMap(p => [p[k][0] - 2, p[k][1] + 2])]; return [Math.min(...l), Math.max(...l)]; }, [gx, gz] = [reach('x'), reach('z')];
  const all = [{ type: 'ground', from: [gx[0], gz[0]], to: [gx[1], gz[1]], y: Y - 1, depth: 3, organic: false, ...(base.n === 'grass_block' ? {} : { block: base.n, under: base.n }) }, ...ops];
  for (const o of all) { if (o.type === 'box') { o.from = o.from.map((v, k) => v - by['xyz'[k]]); o.to = o.to.map((v, k) => v - by['xyz'[k]]); continue; } o.from = [o.from[0] - by.x, o.from[1] - by.z]; if (o.to) o.to = [o.to[0] - by.x, o.to[1] - by.z]; if (o.at !== undefined) o.at -= by.y; if (o.y !== undefined) o.y -= by.y; }
  return { ops: all, notes: notes.map(p => ({ ...p, x: p.x.map(v => v - by.x), z: p.z.map(v => v - by.z) })), base: base.n };
}

/** Tries things on a draft: which pixels something new changes, and how much closer to the picture each of them gets. */
function tryout(img, cam, shadows = false) {
  const w = 800, h = Math.round((w * img.h) / img.w), pic = crop(img, [0, 0, 1, 1], w, 4000), H = Math.min(h, pic.h), draw = parts => render(compile({ name: 'x', seed: 1, parts }), { camera: cam, width: w, height: h, raw: true, shadows });
  const off = (shot, o) => Math.min(60, (Math.abs(shot.rgb[o] - pic.rgb[o]) + Math.abs(shot.rgb[o + 1] - pic.rgb[o + 1]) + Math.abs(shot.rgb[o + 2] - pic.rgb[o + 2])) / 3);
  const compare = (before, parts) => { const shot = draw(parts), list = []; for (let i = 0; i < w * H; i++) { const o = i * 3; if (Math.abs(shot.rgb[o] - before.rgb[o]) + Math.abs(shot.rgb[o + 1] - before.rgb[o + 1]) + Math.abs(shot.rgb[o + 2] - before.rgb[o + 2]) >= 24) list.push([i, off(before, o) - off(shot, o)]); } return list; };
  /** The same, added up for each place: { gain, n, good }. places: points in space, every pixel counts for the nearest one. */
  const per = (list, places) => {
    const seen = places.map(p => project(cam, p, img.w / img.h)), sums = places.map(() => ({ gain: 0, n: 0, good: 0 }));
    for (const [i, d] of list) { const u = (i % w + 0.5) / w, v = (Math.floor(i / w) + 0.5) / h; let k = -1, near = 1e9; seen.forEach((p, q) => { const g = Math.hypot((p[0] - u) * w, (p[1] - v) * h); if (p[2] > 0.3 && g < near) { near = g; k = q; } }); if (k >= 0) { sums[k].gain += d; sums[k].n++; if (d > 0) sums[k].good++; } }
    return sums;
  };
  return { draw, compare, per };
}
const total = list => ({ gain: list.reduce((a, [, d]) => a + d, 0), n: list.length, good: list.filter(([, d]) => d > 0).length }), fits = (s, least = 20, clear = 8, share = 0.66) => s.n >= least && s.gain / s.n > clear && s.good / s.n > share;

const RAILS = ['glass_pane', 'oak_fence', 'spruce_fence', 'dark_oak_fence', 'birch_fence', 'iron_bars', 'cobblestone_wall', 'stone_brick_wall'];
/**
 * Railings along the open edge of flat tops. parts: the draft so far. A railing is kept when the picture looks clearly more
 * like the draft with it than without. clean(y): the draft again without what was read right above level y, because a wall
 * behind a railing is easily misread. Returns [{ ops, y, block, cells }].
 */
export function railings(img, cam, parts, bodies, clean = () => parts) {
  const own = bodies.filter(b => !b.chimney), terraces = own.flatMap(b => {
    if (!/none|flat/.test(b.roof.style)) return [];
    const o = b.roof.style === 'flat' ? b.roof.over : 0, y = b.y[1] + (b.roof.style === 'flat' ? 1 : 0), taken = (x, z) => own.some(q => q !== b && q.y[0] <= y && q.y[1] > y && x >= q.x[0] && x < q.x[1] && z >= q.z[0] && z < q.z[1]), cells = [];
    let open = 0;
    for (let x = b.x[0] - o; x < b.x[1] + o; x++) for (let z = b.z[0] - o; z < b.z[1] + o; z++) { if (taken(x, z)) continue; open++; if (taken(x - 1, z) || taken(x + 1, z) || taken(x, z - 1) || taken(x, z + 1) || x === b.x[0] - o || x === b.x[1] + o - 1 || z === b.z[0] - o || z === b.z[1] + o - 1) cells.push([x, y, z]); }
    return open >= 4 && cells.length >= 3 && cells.length <= 110 ? [{ y, cells }] : [];
  }), out = [];
  if (!terraces.length) return out;
  const { draw, compare, per } = tryout(img, cam);
  for (const t of terraces) {
    const before = draw([...parts, ...out]), bases = [parts, clean(t.y)], test = (cells, name, base) => compare(before, [...base, ...out, { name: `rail ${t.y}`, ops: [{ type: 'set', at: cells, block: name }] }]); let best = null;
    // Edges a railing can follow: the outer ones, and the ones along a wall that stands on the terrace.
    const xs = t.cells.map(c => c[0]), zs = t.cells.map(c => c[2]), edges = [...new Set([[0, Math.min(...xs)], [0, Math.max(...xs)], [2, Math.min(...zs)], [2, Math.max(...zs)], ...own.filter(b => b.y[0] <= t.y && b.y[1] > t.y).flatMap(b => [[0, b.x[0] - 1], [0, b.x[1]], [2, b.z[0] - 1], [2, b.z[1]]])].map(e => e.join()))].map(e => e.split(',').map(Number));
    for (const base of bases) for (const name of RAILS) {
      // First all the way round, to see where it helps. Then only the stretch along each edge that does.
      const sums = per(test(t.cells, name, base), t.cells.map(c => c.map(v => v + 0.5))), cells = new Set();
      for (const [k, v] of edges) {
        const run = t.cells.map((c, q) => [c, sums[q].gain]).filter(([c]) => c[k] === v).sort((p, q) => p[0][2 - k] - q[0][2 - k]); let sum = 0, from = 0, top = { sum: 0 };
        run.forEach(([, g], q) => { if (sum <= 0) { sum = 0; from = q; } sum += g; if (sum > top.sum) top = { sum, from, to: q }; });
        if (top.sum <= 60 || top.to === top.from) continue;
        // A railing ends at a corner or at a wall, not a block or two before it.
        const stops = own.flatMap(b => (b.y[1] > t.y ? [b['x-z'[2 - k]][0] - 1, b['x-z'[2 - k]][1]] : [])); let { from: a, to: b } = top;
        if (a <= 2) a = 0; if (b >= run.length - 3) b = run.length - 1;
        for (const d of [1, 2]) if (run[b + d] && stops.includes(run[b + d][0][2 - k])) { b += d; break; }
        for (const d of [1, 2]) if (run[a - d] && stops.includes(run[a - d][0][2 - k])) { a -= d; break; }
        for (const [c] of run.slice(a, b + 1)) cells.add(c);
      }
      if (cells.size < 3) continue;
      const s = total(test([...cells], name, base)); if (fits(s) && s.gain > (best?.gain || 0)) best = { gain: s.gain, part: { name: `rail ${t.y}`, ops: [{ type: 'set', at: [...cells], block: name }], y: t.y, block: name, cells: [...cells] } };
    }
    if (best) out.push(best.part);
  }
  return out;
}

/** What a wall is mostly made of. The same block in light and in shade counts as one. */
const mainOf = rows => { const c = new Map(); for (const k of rows.flat()) if (k && !/glass/.test(k.name)) c.set(k.name, (c.get(k.name) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0]; };

const DOORS = ['oak', 'spruce', 'birch', 'dark_oak', 'jungle', 'acacia', 'mangrove', 'cherry', 'iron'];
let leaves = null;
/** Both halves of every door as small pictures, 16 wide and 32 high. */
const doorPictures = () => (leaves ||= DOORS.flatMap(wood => { try { const px = new Float32Array(16 * 32 * 3); for (const [k, half] of ['upper', 'lower'].entries()) { const t = draw(tileFor(block(`${wood}_door[half=${half},facing=north]`), 'front')); for (let o = 0; o < 256; o++) for (let c = 0; c < 3; c++) px[(k * 256 + o) * 3 + c] = t[o * 4 + c]; } return [{ block: `${wood}_door`, px }]; } catch { return []; } }));

/** The same pictures as they look from afar: bx and by say how many of their pixels fall on one pixel of the photo. */
function blurred(pics, bx, by) {
  const tent = b => { const r = Math.ceil(b) - 1, l = []; for (let i = -r; i <= r; i++) l.push([i, 1 - Math.abs(i) / b]); return l; }, X = tent(Math.max(1, bx)), Y = tent(Math.max(1, by)); if (X.length + Y.length === 2) return pics;
  return pics.map(({ block, px }) => {
    const out = new Float32Array(px.length);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) { let n = 0; const s = [0, 0, 0]; for (const [j, q] of Y) for (const [i, p] of X) { const u = x + i, v = y + j; if (u < 0 || v < 0 || u > 15 || v > 31) continue; const o = (v * 16 + u) * 3, k = p * q; n += k; for (let c = 0; c < 3; c++) s[c] += px[o + c] * k; } for (let c = 0; c < 3; c++) out[(y * 16 + x) * 3 + c] = s[c] / n; }
    return { block, px: out };
  });
}

/**
 * e: how far a spot is from the picture of a door, wall: from the wall around it, flatly: from being of one colour. A dark
 * panel differs from its wall as much as a door does, but it is plainer than one. The limits come from houses with a known answer.
 */
const isDoor = ({ e, wall, flatly, gain }) => e < 18 && gain > 6 && e < wall * 0.65 && e < flatly * 0.85;

/**
 * The likeliest door. Every wall that stands on the ground is laid flat; there a door is two cells on top of each other that
 * differ from the wall around them and look like a door. Works in the plane of the wall, so a camera that is a little off
 * does no harm. Returns { at, facing, block } or null.
 */
export function findDoor(img, cam, walls, reads, bodies) {
  const own = bodies.filter(b => !b.chimney), low = Math.min(...own.map(b => b.y[0])), P = 16, aspect = img.w / img.h; let best = null;
  walls.forEach((w, n) => {
    const body = bodies[w.body]; if (!body || body.chimney || body.y[0] !== low) return;
    const W = w.across[1] - w.across[0], H = w.up[1] - w.up[0], M = 5, flat = flatten(img, cam, w.axis, w.value, [w.across[0] - 1, w.across[1] + 1], [w.up[0] - 1, w.up[1] + 1], P), seen = (i, j) => !w.mask || w.mask[j * W + i], glass = (i, j) => /glass/.test(reads[n].rows[j]?.[i]?.name || '');
    const day = reads[n].light, mid = [w.across[0] + W / 2, low + 1], spot = (p, y) => project(cam, w.axis === 'z' ? [p, y, w.value] : [w.value, y, p], aspect), [m, r, u] = [spot(...mid), spot(mid[0] + 1, mid[1]), spot(mid[0], mid[1] + 1)], pics = blurred(doorPictures(), P / Math.max(1, Math.hypot((r[0] - m[0]) * img.w, (r[1] - m[1]) * img.h)), P / Math.max(1, Math.hypot((u[0] - m[0]) * img.w, (u[1] - m[1]) * img.h)));
    /** The two cells whose lower one is column i, moved by a few pixels, as colours. */
    const patch = (i, j, dx = 0, dy = 0) => { const out = new Float32Array(P * 2 * P * 3); for (let y = 0; y < 2 * P; y++) for (let x = 0; x < P; x++) { const o = ((j * P + y + dy) * flat.w + (i + 1) * P + x + dx) * 3; for (let c = 0; c < 3; c++) out[(y * P + x) * 3 + c] = flat.f[o + c]; } return out; };
    for (const y of [low, low + 1]) {
      const j = w.up[1] - 1 - y, all = []; if (j < 1) continue;
      for (let i = 0; i < W; i++) if (seen(i, j) && seen(i, j - 1)) all.push({ i, p: patch(i, j), known: reads[n].rows[j]?.[i] && !glass(i, j) });
      if (all.length < 3) continue;
      // What the wall itself looks like here: the middle of all columns, pixel by pixel. The ends may be posts.
      const solid = all.filter(a => a.known), inner = solid.filter(a => a.i && a.i < W - 1), row = inner.length > 2 ? inner : solid.length > 2 ? solid : all, plain = new Float32Array(P * 2 * P * 3), l = []; for (let o = 0; o < plain.length; o++) { l.length = 0; for (const a of row) if (Number.isFinite(a.p[o])) l.push(a.p[o]); l.sort((a, b) => a - b); plain[o] = l[l.length >> 1] ?? 0; }
      const off = (p, q, gain, from, to) => { let e = 0, k = 0; for (let o = from; o < to; o++) { const v = p[o]; if (!Number.isFinite(v)) continue; e += Math.min(70, Math.abs(v - q[o] * gain)); k++; } return k > (to - from) * 0.7 ? e / k : 99; }, half = P * P * 3;
      /** How far the patch is from being all of one colour, above and below. */
      const even = p => { let e = 0, k = 0; for (const [from, to] of [[0, half], [half, 2 * half]]) { const m = [0, 0, 0]; let q = 0; for (let o = from; o < to; o += 3) if (Number.isFinite(p[o])) { q++; for (let c = 0; c < 3; c++) m[c] += p[o + c]; } for (let o = from; o < to; o++) if (Number.isFinite(p[o])) { e += Math.min(70, Math.abs(p[o] - m[o % 3] / q)); k++; } } return k ? e / k : 0; };
      const usual = row.map(a => off(a.p, plain, 1, 0, 2 * half)).sort((a, b) => a - b)[row.length >> 1];
      for (const { i } of all) {
        if (i === 0 || i === W - 1) continue;
        // Where both neighbours are alike, they tell better than the whole wall what would be there without a door.
        const sides = [i - 1, i + 1].map(c => all.find(a => a.i === c && a.known)), alike = sides[0] && sides[1] && off(sides[0].p, sides[1].p, 1, 0, 2 * half) < 9, bare = alike ? sides[0].p.map((v, o) => (v + sides[1].p[o]) / 2) : plain;
        const own = patch(i, j), upper = off(own, bare, 1, 0, half), lower = off(own, bare, 1, half, 2 * half); if (Math.min(upper, lower) < Math.max(4, alike ? 0 : usual * 1.15)) continue;
        // Beside a door comes wall, except where two doors stand together, and above it as well.
        if (!alike && sides.every(a => a && off(a.p, plain, 1, 0, 2 * half) > (upper + lower) * 0.4)) continue;
        let top = null;
        for (let dy = -M; dy <= M; dy += 1) for (let dx = -M; dx <= M; dx += 1) {
          const p = patch(i, j, dx, dy), wall = off(p, bare, 1, 0, 2 * half), flatly = even(p);
          for (const t of pics) {
            let a = 0, b = 0; for (let o = 0; o < p.length; o += 3) if (Number.isFinite(p[o])) { a += p[o] * t.px[o] + p[o + 1] * t.px[o + 1] + p[o + 2] * t.px[o + 2]; b += t.px[o] ** 2 + t.px[o + 1] ** 2 + t.px[o + 2] ** 2; }
            const light = Math.max(day * 0.7, Math.min(day * 1.4, a / b)), e = off(p, t.px, light, 0, 2 * half), gain = wall - e - (Math.abs(dx) + Math.abs(dy)) * 0.25; if (gain > (top?.gain ?? -99)) top = { gain, e, i, y, w, wall, flatly, t: t.block };
          }
        }
        if (top && isDoor(top) && top.gain > (best?.gain ?? 0)) best = top;
      }
    }
  });
  if (!best) return null;
  const { w, i, y } = best, out = cam.eye['xyz'.indexOf(w.axis)] > w.value ? 1 : -1, layer = out > 0 ? w.value - 1 : w.value, c = w.across[0] + i;
  return { at: w.axis === 'z' ? [c, y, layer] : [layer, y, c], facing: w.axis === 'z' ? (out > 0 ? 'south' : 'north') : out > 0 ? 'east' : 'west', block: best.t };
}

/**
 * Cells of a wall that do not look like the rest of it, whatever they were named. Every cell is held against the middle of
 * all cells of the main block, pixel by pixel; shade over a whole cell does not count.
 */
function strange(flat, rows, main) {
  const P = flat.per, W = rows[0].length, list = []; rows.forEach((r, j) => r.forEach((k, i) => { if (!k) return; const p = new Float32Array(P * P * 3); for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) for (let c = 0; c < 3; c++) p[(y * P + x) * 3 + c] = flat.f[((j * P + y) * flat.w + i * P + x) * 3 + c]; list.push({ i, j, p, main: k.name === main }); }));
  const usual = list.filter(c => c.main); if (usual.length < 5) return new Set();
  const plain = new Float32Array(P * P * 3), l = []; for (let o = 0; o < plain.length; o++) { l.length = 0; for (const c of usual) if (Number.isFinite(c.p[o])) l.push(c.p[o]); l.sort((a, b) => a - b); plain[o] = l[l.length >> 1] ?? 0; }
  for (const c of list) { let a = 0, b = 0, e = 0, n = 0; for (let o = 0; o < plain.length; o++) if (Number.isFinite(c.p[o])) { a += c.p[o] * plain[o]; b += plain[o] ** 2; } const light = Math.max(0.5, Math.min(1.6, a / b || 1)); for (let o = 0; o < plain.length; o++) if (Number.isFinite(c.p[o])) { e += Math.min(70, Math.abs(c.p[o] / light - plain[o])); n++; } c.e = n ? e / n : 0; }
  const noise = usual.map(c => c.e).sort((a, b) => a - b)[usual.length >> 2];
  return new Set(list.filter(c => c.e > Math.max(4.5, noise * 1.6)).map(c => c.j * W + c.i));
}

/**
 * Doors and small windows. walls and reads: what was read, with the body of each wall in bodies. Every spot that differs
 * from its wall is tried as glass. Returns { doors: [{ at, facing, block }], windows: [{ at: [cells], block }] }.
 */
export function openings(img, cam, parts, walls, reads, bodies) {
  const panes = [], door = findDoor(img, cam, walls, reads, bodies), taken = new Set(door ? [door.at, [door.at[0], door.at[1] + 1, door.at[2]]].map(String) : []);
  walls.forEach((w, n) => {
    const body = bodies[w.body]; if (!body || body.chimney) return;
    const { rows } = reads[n], H = rows.length, W = rows[0].length, main = mainOf(rows), at = (i, j) => rows[j]?.[i], named = (i, j) => { const k = at(i, j); return k && !/glass/.test(k.name) && (k.name !== main || (k.sure < 0.35 && k.list.length < 4)); };
    const out = cam.eye['xyz'.indexOf(w.axis)] > w.value ? 1 : -1, layer = out > 0 ? w.value - 1 : w.value, place = (i, j) => { const c = w.across[0] + i, y = w.up[1] - 1 - j; return w.axis === 'z' ? [c, y, layer] : [layer, y, c]; }, face = p => p.map((v, k) => (k === 'xyz'.indexOf(w.axis) ? w.value : v + 0.5));
    // Bands and posts are part of the wall. A row of windows has wall between them, a band has not.
    const band = rows.map((r, j) => { let run = 0, most = 0, all = 0; for (let i = 1; i < W - 1; i++) { if (!r[i]) continue; all++; run = r[i].name !== main && !/glass/.test(r[i].name) ? run + 1 : 0; most = Math.max(most, run); } return all > 2 && most > all * 0.6; });
    const look = strange(flatten(img, cam, w.axis, w.value, w.across, w.up, 16), rows, main), odd = (i, j) => i > 0 && i < W - 1 && j >= 0 && j < H && at(i, j) && !band[j] && !/glass/.test(at(i, j).name) && !taken.has(String(place(i, j))) && (named(i, j) || look.has(j * W + i)), seen = new Set();
    for (let j = 0; j < H; j++) for (let i = 1; i < W - 1; i++) {
      if (seen.has(j * W + i) || !odd(i, j)) continue;
      const q = [[i, j]], l = []; seen.add(j * W + i);
      while (q.length) { const [a, b] = q.pop(); l.push([a, b]); for (const [c, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const A = a + c, B = b + d; if (odd(A, B) && !seen.has(B * W + A)) { seen.add(B * W + A); q.push([A, B]); } } }
      if (!l.some(([, b]) => w.up[1] - 1 - b > body.y[0])) continue;
      panes.push(l.map(([a, b]) => ({ at: place(a, b), mid: face(place(a, b)) })));
    }
  });
  const windows = [];
  if (panes.length) {
    const { draw, compare, per } = tryout(img, cam, true), before = draw(parts), cells = panes.flat(), tinted = new Map(); reads.forEach(r => r.rows.flat().forEach(k => { if (k && /_stained_glass$/.test(k.name)) tinted.set(k.name, (tinted.get(k.name) || 0) + 1); }));
    // Clear glass, or the colour that other windows of the building have.
    const names = ['glass_pane', 'glass', ...[...tinted].sort((a, b) => b[1] - a[1]).slice(0, 2).filter(([, n]) => n > 3).map(([name]) => name)];
    const all = names.map(block => per(compare(before, [...parts, { name: 'try', ops: [{ type: 'set', at: cells.map(c => c.at), block }] }]), cells.map(c => c.mid))), sum = (spot, k) => spot.map(c => all[k][cells.indexOf(c)]).reduce((a, b) => ({ gain: a.gain + b.gain, n: a.n + b.n, good: a.good + b.good }));
    // A small spot is one window. When it is none as a whole, or is large, every block has to show for itself.
    const settle = spot => { const k = names.reduce((b, _, i) => (sum(spot, i).gain > sum(spot, b).gain ? i : b), 0), s = sum(spot, k), whole = spot.length === 1 || spot.length <= 6; if (whole && fits(s, 30 * spot.length, 5, 0.6)) windows.push({ at: spot.map(c => c.at), block: names[k] }); else if (spot.length > 1) for (const c of spot) settle([c]); };
    panes.forEach(settle);
  }
  return { windows, doors: door ? [door] : [] };
}
