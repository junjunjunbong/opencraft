// From walls to whole bodies: how deep each part of a building is and which roof it carries. A body is a front wall with
// a depth and a roof. Every guess is drawn roughly from the known camera, and the one whose patches of colour lie on the
// same patches in the picture wins. Nothing has to be known about the blocks for that.
import { crop } from './picture.js';
import { project, locate, camerasFromWall, surveyWalls } from './camera.js';

const STYLES = ['none', 'flat', 'gable-x', 'gable-z', 'hip'], TALL = 44;

/** The layers a roof puts on a body: calls put(x, y, z, shape) with shape 0 full, 1 to 4 stairs rising to +z -z +x -x, 5 slab. */
function roofCells(b, put, inside) {
  const { style, over: o, steep } = b.roof, [x0, x1, z0, z1] = [b.x[0], b.x[1] - 1, b.z[0], b.z[1] - 1], y = b.y[1], rise = steep ? 2 : 1;
  if (style === 'flat') { for (let x = x0 - o; x <= x1 + o; x++) for (let z = z0 - o; z <= z1 + o; z++) put(x, y, z, 0); return; }
  const step = (x, yy, z, s) => { if (steep) { put(x, yy, z, 0); put(x, yy + 1, z, s); } else put(x, yy, z, s); };
  if (style === 'hip') {
    for (let i = 0; ; i++) {
      const X0 = x0 - o + i, X1 = x1 + o - i, Z0 = z0 - o + i, Z1 = z1 + o - i, yy = y + (i - o) * rise; if (X0 > X1 || Z0 > Z1) return;
      for (let x = X0; x <= X1; x++) { step(x, yy, Z0, 1); step(x, yy, Z1, 2); }
      for (let z = Z0 + 1; z < Z1; z++) { step(X0, yy, z, 3); step(X1, yy, z, 4); }
      for (let x = X0 + 1; x < X1; x++) for (let z = Z0 + 1; z < Z1; z++) for (let h = 0; h < rise; h++) inside(x, yy + h, z);
    }
  }
  const along = style === 'gable-x', [s0, s1, l0, l1] = along ? [z0, z1, x0, x1] : [x0, x1, z0, z1];
  for (let i = 0; s0 - o + i <= s1 + o - i; i++) {
    const a = s0 - o + i, c = s1 + o - i, yy = y + (i - o) * rise;
    for (let l = l0 - o; l <= l1 + o; l++) {
      const at = (s, shape) => (along ? step(l, yy, s, shape) : step(s, yy, l, shape));
      if (a === c) { if (along) put(l, yy, a, steep ? 0 : 5); else put(a, yy, l, steep ? 0 : 5); } else { at(a, along ? 1 : 3); at(c, along ? 2 : 4); }
      if (a >= s0 && l >= l0 && l <= l1) for (let s = a + 1; s < c; s++) for (let h = 0; h < rise; h++) along ? inside(l, yy + h, s) : inside(s, yy + h, l);
    }
  }
}

/** Everything needed to draw bodies quickly: a small copy of the picture round the building and a ray for every pixel. */
export function stage(img, cam, bodies, size = 9000) {
  const aspect = img.w / img.h, at = bodies.flatMap(b => b.x.flatMap(x => b.y.flatMap(y => b.z.map(z => project(cam, [x, y, z], aspect))))).filter(p => p[2] > 0.3);
  const [u0, u1, v0, v1] = [Math.min(...at.map(p => p[0])), Math.max(...at.map(p => p[0])), Math.min(...at.map(p => p[1])), Math.max(...at.map(p => p[1]))], W = u1 - u0, H = v1 - v0;
  const box = [Math.max(0, u0 - W * 0.22), Math.max(0, v0 - Math.max(H * 0.9, W * aspect * 0.45)), Math.min(1, u1 + W * 0.22), Math.min(1, v1 + H * 0.12)];
  const w = Math.round(Math.min(img.w * (box[2] - box[0]), Math.sqrt((size * (box[2] - box[0]) * aspect) / (box[3] - box[1])))), small = crop(img, box, w, 4000), n = small.w * small.h, dirs = new Float32Array(n * 3), away = new Float32Array(n);
  const r = a => (a * Math.PI) / 180, sy = Math.sin(r(cam.yaw)), cy = Math.cos(r(cam.yaw)), sp = Math.sin(r(cam.pitch)), cp = Math.cos(r(cam.pitch)), t = Math.tan(r(cam.fov) / 2);
  const back = [sy * cp, sp, cy * cp], right = [cy, 0, -sy], up = [-sy * sp, cp, -cy * sp];
  // What the surroundings look like at each height: colours seen left and right of the building.
  const wide = crop(img, [0, box[1], 1, box[3]], 160, 4000), around = Array.from({ length: wide.h }, (_, y) => { const l = []; for (let x = 0; x < 160; x += 2) { const u = (x + 0.5) / 160; if (u > box[0] && u < box[2]) continue; const o = (y * 160 + x) * 3; l.push([wide.rgb[o], wide.rgb[o + 1], wide.rgb[o + 2]]); } return l; });
  for (let y = 0; y < small.h; y++) for (let x = 0; x < small.w; x++) {
    const o = y * small.w + x, u = box[0] + ((x + 0.5) / small.w) * (box[2] - box[0]), v = box[1] + ((y + 0.5) / small.h) * (box[3] - box[1]), a = (u - 0.5) * 2 * t * aspect, c = (0.5 - v) * 2 * t;
    for (let k = 0; k < 3; k++) dirs[o * 3 + k] = right[k] * a + up[k] * c - back[k];
    // A single tree or another house out there does not make its colour a colour of the surroundings.
    const row = Math.floor(((y + 0.5) / small.h) * wide.h); let low = 1;
    for (const j of [row - 2, row, row + 2]) { const l = around[Math.max(0, Math.min(wide.h - 1, j))].map(p => apart(small.rgb, o * 3, p, 0)).sort((p, q) => p - q); low = Math.min(low, l[Math.floor(l.length * 0.2)] ?? 0.5); }
    away[o] = low;
  }
  const lo = [0, 1, 2].map(k => Math.min(...bodies.map(b => [b.x, b.y, b.z][k][0]))), hi = [0, 1, 2].map(k => Math.max(...bodies.map(b => [b.x, b.y, b.z][k][1])));
  const from = [lo[0] - 8, lo[1] - 2, lo[2] - 28], dim = [hi[0] - lo[0] + 16, Math.min(TALL, hi[1] - lo[1] + 24), hi[2] - lo[2] + 34];
  const skip = new Uint8Array(n); for (let o = 0; o < n; o++) if (leafy(small.rgb[o * 3], small.rgb[o * 3 + 1], small.rgb[o * 3 + 2])) skip[o] = 1;
  return { img, cam, box, w: small.w, h: small.h, n, skip, rgb: small.rgb, dirs, away, from, dim, cell: new Uint8Array(dim[0] * dim[1] * dim[2]), shape: new Uint8Array(dim[0] * dim[1] * dim[2]), seen: new Uint8Array(n) };
}
/** Leaves of a tree: green, and clearly darker than a meadow. They say nothing about what is behind them. */
export const leafy = (r, g, b) => g > r * 1.14 && g > b * 1.28 && r * 0.35 + g * 0.45 + b * 0.2 < 112;
/** Difference between two colours, 1 when they have nothing in common. */
export const apart = (a, i, b, j) => { const r = a[i] - b[j], g = a[i + 1] - b[j + 1], c = a[i + 2] - b[j + 2]; return Math.min(1, Math.sqrt(r * r + g * g + c * c) / 62); };

function build(S, bodies) {
  const { from, dim, cell, shape } = S, lo = S.lo = [1e9, 1e9, 1e9], hi = S.hi = [0, 0, 0]; cell.fill(0);
  // Rays only have to look where something stands, so remember how far that reaches.
  const index = (x, y, z) => {
    x -= from[0]; y -= from[1]; z -= from[2]; if (x < 0 || y < 0 || z < 0 || x >= dim[0] || y >= dim[1] || z >= dim[2]) return -1;
    if (x < lo[0]) lo[0] = x; if (y < lo[1]) lo[1] = y; if (z < lo[2]) lo[2] = z; if (x >= hi[0]) hi[0] = x + 1; if (y >= hi[1]) hi[1] = y + 1; if (z >= hi[2]) hi[2] = z + 1;
    return (y * dim[2] + z) * dim[0] + x;
  };
  bodies.forEach((b, n) => { for (let y = b.y[0]; y < b.y[1]; y++) for (let z = b.z[0]; z < b.z[1]; z++) for (let x = b.x[0]; x < b.x[1]; x++) { const i = index(x, y, z); if (i >= 0) { cell[i] = n * 2 + 1; shape[i] = 0; } } });
  bodies.forEach((b, n) => { if (b.roof.style !== 'none') roofCells(b, (x, y, z, s) => { const i = index(x, y, z); if (i >= 0 && !cell[i]) { cell[i] = n * 2 + 2; shape[i] = s; } }, (x, y, z) => { const i = index(x, y, z); if (i >= 0 && !cell[i]) { cell[i] = n * 2 + 1; shape[i] = 0; } }); });
}

const hit = { t: 0, axis: 0 };
function enter(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let near = -1e9, far = 1e9, axis = 0;
  for (let k = 0; k < 3; k++) { const o = k === 0 ? ox : k === 1 ? oy : oz, d = k === 0 ? dx : k === 1 ? dy : dz, a = k === 0 ? x0 : k === 1 ? y0 : z0, b = k === 0 ? x1 : k === 1 ? y1 : z1; if (Math.abs(d) < 1e-9) { if (o < a || o > b) return false; continue; } let p = (a - o) / d, q = (b - o) / d; if (p > q) { const m = p; p = q; q = m; } if (p > near) { near = p; axis = k; } if (q < far) far = q; }
  if (near > far || far < 0) return false; hit.t = near; hit.axis = axis; return true;
}
/** What a ray meets first: body and side as one number, 0 for nothing. Sides: 0 facing left or right, 1 top or bottom, 2 front. */
export function cast(S, dx, dy, dz, stop) {
  const { from, dim, cell, shape, cam, lo, hi } = S, x0 = lo[0], y0 = lo[1], z0 = lo[2], x1 = hi[0], y1 = hi[1], z1 = hi[2], ox = cam.eye[0] - from[0], oy = cam.eye[1] - from[1], oz = cam.eye[2] - from[2];
  if (x0 >= x1 || !enter(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1)) return 0;
  let t = Math.max(0, hit.t), axis = hit.axis; const e = t + 1e-6;
  let x = Math.min(x1 - 1, Math.max(x0, Math.floor(ox + dx * e))), y = Math.min(y1 - 1, Math.max(y0, Math.floor(oy + dy * e))), z = Math.min(z1 - 1, Math.max(z0, Math.floor(oz + dz * e)));
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = 1 / Math.abs(dx || 1e-12), iy = 1 / Math.abs(dy || 1e-12), iz = 1 / Math.abs(dz || 1e-12);
  let tx = ((dx > 0 ? x + 1 : x) - ox) / (dx || 1e-12), ty = ((dy > 0 ? y + 1 : y) - oy) / (dy || 1e-12), tz = ((dz > 0 ? z + 1 : z) - oz) / (dz || 1e-12);
  for (;;) {
    const i = (y * dim[2] + z) * dim[0] + x, c = cell[i];
    if (c) {
      const s = shape[i]; let got = !s, side = axis;
      if (s) {
        let best = enter(ox, oy, oz, dx, dy, dz, x, y, z, x + 1, y + 0.5, z + 1) ? hit.t : 1e9; if (best < 1e9) { got = true; side = hit.axis; }
        if (s < 5 && enter(ox, oy, oz, dx, dy, dz, s === 3 ? x + 0.5 : x, y + 0.5, s === 1 ? z + 0.5 : z, s === 4 ? x + 0.5 : x + 1, y + 1, s === 2 ? z + 0.5 : z + 1) && hit.t < best) { got = true; side = hit.axis; }
      }
      if (got) { if (stop) { stop[0] = x + from[0]; stop[1] = y + from[1]; stop[2] = z + from[2]; } return c * 3 + side; }
    }
    if (tx < ty && tx < tz) { x += sx; if (x < x0 || x >= x1) return 0; tx += ix; axis = 0; } else if (ty < tz) { y += sy; if (y < y0 || y >= y1) return 0; ty += iy; axis = 1; } else { z += sz; if (z < z0 || z >= z1) return 0; tz += iz; axis = 2; }
  }
}

/**
 * How badly these bodies explain the picture, in pixels that do not fit. Every side of a body or roof has one main colour.
 * Walls may have a second and a third for windows and doors, but those count as a worse explanation.
 */
export function misfit(S, bodies, keep) {
  build(S, bodies);
  const { n, dirs, rgb, away, seen, skip } = S, kinds = (bodies.length * 2 + 1) * 3, count = new Int32Array(kinds), hist = new Int32Array(kinds * 512), mid = new Float32Array(kinds * 9).fill(-999), left = new Uint8Array(n);
  for (let o = 0; o < n; o++) { const c = cast(S, dirs[o * 3], dirs[o * 3 + 1], dirs[o * 3 + 2]); seen[o] = c; left[o] = c && !skip[o] ? 1 : 0; if (left[o]) count[c]++; }
  let e = 0;
  const bin = o => ((rgb[o * 3] >> 5) << 6) | ((rgb[o * 3 + 1] >> 5) << 3) | (rgb[o * 3 + 2] >> 5), rows = [0, 1, 2];
  for (const r of rows) {
    if (r) hist.fill(0);
    for (let o = 0; o < n; o++) if (left[o]) hist[seen[o] * 512 + bin(o)]++;
    const top = new Int32Array(kinds).fill(-1);
    for (let c = 3; c < kinds; c++) { if (!count[c] || (r && Math.floor(c / 3) % 2 === 0)) continue; let m = r ? Math.max(5, count[c] * 0.06) : 0; for (let b = 0; b < 512; b++) if (hist[c * 512 + b] > m) { m = hist[c * 512 + b]; top[c] = b; } if (top[c] >= 0) e += r ? 3 : 5; }
    // The middle of the commonest colours, then once more over everything close to it.
    for (let again = 0; again < 2; again++) {
      const sum = new Float32Array(kinds * 4);
      for (let o = 0; o < n; o++) { const c = seen[o]; if (!left[o] || top[c] < 0 || (again ? apart(rgb, o * 3, mid, c * 9 + r * 3) > 0.6 : bin(o) !== top[c])) continue; for (let k = 0; k < 3; k++) sum[c * 4 + k] += rgb[o * 3 + k]; sum[c * 4 + 3]++; }
      for (let c = 3; c < kinds; c++) if (sum[c * 4 + 3]) for (let k = 0; k < 3; k++) mid[c * 9 + r * 3 + k] = sum[c * 4 + k] / sum[c * 4 + 3];
    }
    for (let o = 0; o < n; o++) if (left[o] && apart(rgb, o * 3, mid, seen[o] * 9 + r * 3) < 0.6) left[o] = 0;
  }
  for (let o = 0; o < n; o++) {
    if (skip[o]) continue;
    const c = seen[o]; if (!c) { e += away[o]; continue; }
    let d = 1; for (const r of rows) d = Math.min(d, r ? 0.35 + apart(rgb, o * 3, mid, c * 9 + r * 3) * 0.65 : apart(rgb, o * 3, mid, c * 9));
    e += Math.max(d, 0.75 * (1 - away[o]));
  }
  return keep ? { e, count, mid } : e;
}

const copy = b => ({ x: [...b.x], y: [...b.y], z: [...b.z], roof: { ...b.roof } });
const fine = b => b.x[1] - b.x[0] >= 2 && b.z[1] - b.z[0] >= 2 && b.y[1] - b.y[0] >= 1 && b.z[1] - b.z[0] <= 26;

/**
 * Give every front wall, { value, across, up }, its depth and roof. depth: known from a side wall, if any.
 * Returns the camera, put right by up to a block, and bodies { x, y, z, roof: { style, over, steep } } in the same order, all ranges as [from, to) in blocks.
 */
export function fitBodies(img, cam, fronts, { free = true, quick = false } = {}) {
  // Clear walls first, then the unclear ones around them.
  const clear = fronts.filter(f => !f.weak), settled = clear.length && clear.length < fronts.length ? fitBodies(img, cam, clear, { free, quick }).bodies : null;
  let bodies = fronts.map(f => settled && !f.weak ? copy(settled[clear.indexOf(f)]) : ({ x: [...f.across], y: [...f.up], z: [f.value - (f.depth || Math.max(4, Math.min(9, f.across[1] - f.across[0]))), f.value], roof: { style: 'none', over: 0, steep: 0 } }));
  // A body that carries another one has no sloped roof.
  const carries = fronts.map((f, i) => fronts.some((g, k) => k !== i && Math.abs(g.up[0] - f.up[1]) <= 1 && Math.min(f.across[1], g.across[1]) - Math.max(f.across[0], g.across[0]) >= (f.across[1] - f.across[0]) * 0.5));
  const rough = stage(img, cam, bodies, 4500), exact = stage(img, cam, bodies); let S = rough;
  const order = bodies.map((b, i) => i).sort((p, q) => size(bodies[q]) - size(bodies[p]));
  // Parts of one building touch: side by side, one in front of the other, or one on top. Neither a gap nor an overlap is usual.
  const apartFrom = (b, o) => {
    const over = (p, q) => Math.min(p[1], q[1]) - Math.max(p[0], q[0]), up = over(b.y, o.y); if (up <= 0) return over(b.x, o.x) > 0 && over(b.z, o.z) > 0 ? Math.min(Math.abs(b.y[0] - o.y[1]), Math.abs(o.y[0] - b.y[1])) : 9;
    const x = over(b.x, o.x), z = over(b.z, o.z); return x > 0 && z > 0 ? Math.min(x, z) : Math.max(0, -x) + Math.max(0, -z);
  };
  const usualDepth = b => { const d = Math.abs(b.z[1] - b.z[0] - Math.max(4, Math.min(9, b.x[1] - b.x[0]))); return d * 0.6 + Math.max(0, d - 4) * 2; };
  // An upper floor usually lines up with the one below on some side.
  const inLine = (list, i) => { const b = list[i], o = list.find((o, k) => k !== i && Math.abs(b.y[0] - o.y[1]) <= 1 && apartFrom(b, o) <= 1); return o ? 4 * (3 - (b.x[0] === o.x[0]) - (b.x[1] === o.x[1]) - (b.z[0] === o.z[0])) : 0; };
  const joined = (list, i) => (list.length < 2 || i === order[0] ? 0 : Math.min(3, ...list.map((o, k) => (k === i ? 9 : apartFrom(list[i], o)))) * 14);
  // The ends of a wall were pointed at and measured. They may be off by as much as a finger is wide, not by more.
  const slack = fronts.map(f => { const [p, q] = [0, 1].map(y => project(cam, [(f.across[0] + f.across[1]) / 2, f.up[0] + y, f.value], img.w / img.h)); return 1 + Math.min(2, Math.ceil(0.02 / Math.max(0.004, Math.abs(p[1] - q[1])))); });
  // An end that disappears behind something nearer can be anywhere.
  const hidden = fronts.map((f, i) => [f.across[0] - 1, f.across[1]].map(x => fronts.some((g, k) => k !== i && g.value > f.value && x >= g.across[0] - 1 && x <= g.across[1] && g.up[1] > f.up[0] && g.up[0] < f.up[1])));
  const strayed = (b, i) => { const f = fronts[i], over = (d, free) => Math.max(0, Math.abs(d) - free); return ((hidden[i][0] ? 0 : over(b.x[0] - f.across[0], slack[i])) + (hidden[i][1] ? 0 : over(b.x[1] - f.across[1], slack[i])) + over(b.y[1] - f.up[1], slack[i]) + over(b.y[0] - f.up[0], slack[i])) * (f.weak ? 6 : 40) + (i === order[0] ? 0 : Math.max(0, bodies[order[0]].y[0] - b.y[0]) * 40); };
  const worth = list => misfit(S, list) + list.reduce((a, b, i) => a + (b.roof.style === 'none' ? 0 : 6) + b.roof.over * 2 + b.roof.steep * 6 + (fronts[i].depth ? Math.min(3, Math.abs(b.z[1] - b.z[0] - fronts[i].depth)) * 4 : 0) + (Math.abs(b.x[0] - fronts[i].across[0]) + Math.abs(b.x[1] - fronts[i].across[1]) + Math.abs(b.y[1] - fronts[i].up[1]) + Math.abs(b.y[0] - fronts[i].up[0]) * 4 + Math.abs(b.z[1] - fronts[i].value)) * (fronts[i].weak ? 0.5 : 3) + (fronts[i].firm ? (Math.abs(b.x[0] - fronts[i].across[0]) + Math.abs(b.x[1] - fronts[i].across[1])) * 40 : 0)
    // Everything stands on the ground or on top of something else.
    + Math.min(3, ...list.map((o, k) => (k === i ? Math.abs(b.y[0] - Math.min(...list.map(q => q.y[0]))) : Math.abs(b.y[0] - o.y[1])))) * 25
    // Where the picture does not show how far back a body goes: about as far as it is wide, and flush with its neighbour.
    + usualDepth(b) + Math.min(4, ...list.map((o, k) => (k === i || o.y[1] < b.y[0] || b.y[1] < o.y[0] ? 4 : Math.abs(o.z[0] - b.z[0])))) * 0.4 + joined(list, i) + inLine(list, i) + strayed(b, i), 0) * (S.n / exact.n);
  const swap = (list, i, b) => list.map((o, k) => (k === i ? b : o));
  // The same patch of the picture on a plane further forward or back: everything about it grows or shrinks along.
  const slide = (c, d) => { const aspect = img.w / img.h, z = c.z[1] + d, [p, q] = [[c.x[0], c.y[1], c.z[1]], [c.x[1], c.y[1], c.z[1]]].map(o => { const [u, v] = project(cam, o, aspect); return locate(cam, [u, v], { z }, aspect); }); if (!p || !q) return; c.x = [Math.round(p[0]), Math.round(q[0])]; c.y[1] = Math.max(c.y[0] + 1, Math.round((p[1] + q[1]) / 2)); c.z = [c.z[0] + d, z]; };
  const styles = i => (carries[i] ? STYLES.slice(0, 2) : STYLES), polish = (i, b, e) => {
    for (let round = 0; round < 8; round++) {
      let best = null;
      const tries = [c => c.z[0]--, c => c.z[0]++, c => (c.z[0] -= 2), c => (c.z[0] += 2), c => c.y[1]++, c => c.y[1]--, c => c.y[0]--, c => c.y[0]++, c => { c.y[0]--; c.y[1]--; }, c => { c.y[0]++; c.y[1]++; }, c => c.roof.over++, c => c.roof.over--, c => { c.roof.steep ^= 1; }, c => { c.y[1]++; c.z[0]++; }, c => { c.y[1]--; c.z[0]--; }, c => { c.y[1]++; c.roof.over++; }, c => { c.y[1]--; c.roof.over--; }, ...(free ? [c => c.x[0]--, c => c.x[0]++, c => c.x[1]++, c => c.x[1]--] : []),
        // How far forward it stands was found from one wall only. A block nearer looks larger, so the width may change along.
        ...(free && i ? [-1, 1].flatMap(d => [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].flatMap(([p, q]) => [0, d].map(back => c => { c.z[1] += d; c.z[0] += back; c.x[0] += p; c.x[1] += q; }))) : []), ...(free && i ? [-3, -2, -1, 1, 2, 3].map(d => c => slide(c, d)) : []), ...styles(i).map(s => c => { c.roof.style = s; }),
        // A wide roof on a small body looks much like a small roof on a wide body.
        ...(/gable|hip/.test(b.roof.style) ? [-1, 1].flatMap(d => [0, 1].flatMap(l => [0, 1].flatMap(r => [0, 1, 2, 3].map(k => c => { c.roof.over += d; c.y[1] += d; c.x[0] += l * d; c.x[1] -= r * d; c.z[0] += k * d; })))) : [])];
      for (const t of tries) { const c = copy(b); t(c); if (!fine(c) || c.roof.over < 0 || c.roof.over > 2) continue; const v = worth(swap(bodies, i, c)); if (v < (best?.v ?? e) - 0.5) best = { v, c }; }
      if (!best) break; b = best.c; e = best.v;
    }
    return { b, e };
  };
  // The camera came from one wall and may be off by part of a block. With whole bodies to go by it can be put right.
  const settle = () => {
    S = exact; const main = bodies[order[0]], p = [(main.x[0] + main.x[1]) / 2, (main.y[0] + main.y[1]) / 2, main.z[1]], put = eye => { cam = { ...cam, eye }; rough.cam = exact.cam = cam; }; let e = misfit(S, bodies);
    for (const step of [0.4, 0.2, 0.1, 0.05]) for (let go = 0; go < 4; go++) {
      const at = cam.eye, far = Math.hypot(...at.map((v, k) => v - p[k])), tries = [...[0, 1, 2].flatMap(k => [-step, step].map(d => at.map((v, j) => (j === k ? v + d : v)))), ...[-step, step].map(d => at.map((v, k) => p[k] + (v - p[k]) * (1 + d / far)))]; let best = null;
      for (const eye of tries) { put(eye); const v = misfit(S, bodies); if (v < (best?.v ?? e) - 0.5) best = { v, eye }; }
      put(best ? best.eye : at); if (!best) break; e = best.v;
    }
  };
  for (let pass = 0; pass < (quick ? 1 : 3); pass++) { if (pass === 2) settle(); for (const i of order) {
    S = pass > 1 ? exact : rough; if ((pass === 1 && order.length === 1) || (pass < 2 && settled && !fronts[i].weak)) continue;
    const starts = [{ b: bodies[i], e: worth(bodies) }];
    // Without a block grid the distance is a rough guess from where the foot was pointed at, so try all around it.
    if (!pass && fronts[i].weak) { const low = bodies[order[0]].y[0], foot = bodies[i].y[0]; for (let d = -8; d <= 12; d++) for (const D of [4, 7]) for (const y of Math.abs(foot - low) < 4 && foot !== low ? [foot, low] : [foot]) { const c = copy(bodies[i]); slide(c, d); c.y[0] = y; c.z[0] = c.z[1] - D; if (fine(c)) starts.push({ b: c, e: worth(swap(bodies, i, c)) }); } }
    else if (pass < 2) for (const style of styles(i)) for (const D of fronts[i].depth ? [fronts[i].depth] : [3, 5, 7, 9, 11, 14, 17]) for (const over of style === 'none' ? [0] : [0, 1]) for (const lift of [0, 1]) for (const steep of /gable|hip/.test(style) ? [0, 1] : [0]) { for (const cut of pass ? [0] : [0, 2]) { const c = copy(bodies[i]); if (cam.eye[0] < (c.x[0] + c.x[1]) / 2) c.x[0] += cut; else c.x[1] -= cut; c.z[0] = c.z[1] - D; c.y[1] += lift; c.roof = { style, over, steep }; if (fine(c)) starts.push({ b: c, e: worth(swap(bodies, i, c)) }); } }
    const first = new Map(); for (const s of starts.sort((p, q) => p.e - q.e)) { const l = first.get(s.b.roof.style) || []; if (l.length < (pass > 1 ? 1 : 2)) l.push(s); first.set(s.b.roof.style, l); }
    const top = [...first.values()].flat().sort((p, q) => p.e - q.e).slice(0, pass > 1 ? 1 : 4).map(s => polish(i, s.b, s.e)).sort((p, q) => p.e - q.e);
    bodies = swap(bodies, i, top[0].b); bodies[i].runner = top.find(t => t.b.roof.style !== top[0].b.roof.style);
  } }
  if (!quick) settle();
  if (quick) return { bodies, e: worth(bodies) / S.n };
  // Pieces that had to be placed without a clear block grid must earn their place.
  // One that ended up well below the ground of the largest got lost.
  const floor = bodies[order[0]].y[0];
  S = exact; const keep = bodies.map((b, i) => i === order[0] || (b.y[0] >= floor - 1 && !fronts[i].weak) || b.y[0] >= floor - 1 && misfit(S, bodies.filter((_, k) => k !== i)) - misfit(S, bodies) > 15);
  bodies = bodies.filter((_, i) => keep[i]); misfit(S, bodies);
  return { bodies, keep, stage: exact, cam };
}
const size = b => (b.x[1] - b.x[0]) * (b.y[1] - b.y[0]);

/**
 * The camera from the largest front wall. When its block grid is too faint to tell the size of a block for sure, the
 * building is put up once for every likely size, and the one that looks most like the picture is taken. rank: take the
 * size with the clearest grid (0), the second clearest (1) and so on instead, for when several tries go on at once.
 */
export function pickCamera(img, look, main, pieces, rank) {
  if (rank !== undefined) { const l = (camerasFromWall(img, look, main, 6) || []).filter(c => c.clear > 0.4); return l[rank] || l[0] || null; }
  const all = (camerasFromWall(img, look, main) || []).filter(c => c.clear > 0.4), fronts = [{ faces: 'front', corners: main }, ...pieces.filter(p => p.faces === 'front' && p.corners !== main)];
  if (all.length < 2) return all[0] || null;
  return all.map(c => { const s = surveyWalls(img, c.cam, fronts, [], { fronts: 'loose', placed: true }), walls = s.walls.filter(w => w.axis === 'z'); return { c, e: walls.length ? fitBodies(img, s.cam, walls, { quick: true }).e * 100 - c.clear * 1.5 : 99 }; }).sort((p, q) => p.e - q.e)[0].c;
}

/**
 * What of these bodies the picture shows: for each its front and the side turned to the viewer, gables included, with a
 * mask of the cells that nothing hides, and the average colours of its roof per side (0 side, 1 top, 2 front).
 * Call it right after fitBodies, with its stage.
 */
export function seenOf(S, bodies) {
  const { mid } = misfit(S, bodies, true), eye = S.cam.eye, stop = [0, 0, 0], walls = [], roofs = [];
  bodies.forEach((b, i) => {
    const { style, steep } = b.roof, peak = w => Math.ceil(w / 2) * (steep ? 2 : 1), x = eye[0] < b.x[0] ? b.x[0] : eye[0] > b.x[1] ? b.x[1] : null;
    const add = (axis, value, across, top) => {
      const up = [b.y[0], b.y[1] + top], W = across[1] - across[0], H = up[1] - up[0], mask = new Uint8Array(W * H), a = axis === 'z' ? 2 : 0, deep = eye[a] > value ? value - 1 : value;
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        let n = 0;
        for (const [p, q] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) { const at = axis === 'z' ? [across[0] + c + p, up[1] - 1 - r + q, value] : [value, up[1] - 1 - r + q, across[0] + c + p], k = cast(S, at[0] - eye[0], at[1] - eye[1], at[2] - eye[2], stop); if (k === (i * 2 + 1) * 3 + a && stop[a] === deep && stop[1] === up[1] - 1 - r && stop[2 - a] === across[0] + c) n++; }
        mask[r * W + c] = n >= 4 ? 1 : 0;
      }
      if (mask.some(v => v)) walls.push({ body: i, axis, value, across, up, eaves: b.y[1], mask });
    };
    add('z', b.z[1], [...b.x], style === 'gable-z' ? peak(b.x[1] - b.x[0]) : 0);
    if (x !== null) add('x', x, [...b.z], style === 'gable-x' ? peak(b.z[1] - b.z[0]) : 0);
    if (style === 'none') return;
    const sum = [0, 1, 2].map(() => [0, 0, 0, 0]), c0 = (i * 2 + 2) * 3;
    for (let o = 0; o < S.n; o++) { const f = S.seen[o] - c0; if (f < 0 || f > 2 || apart(S.rgb, o * 3, mid, S.seen[o] * 9) > 0.75) continue; for (let k = 0; k < 3; k++) sum[f][k] += S.rgb[o * 3 + k]; sum[f][3]++; }
    roofs[i] = sum.map((s, face) => ({ face, n: s[3], rgb: s.slice(0, 3).map(v => v / Math.max(1, s[3])) })).filter(s => s.n >= 6);
  });
  return { walls, roofs };
}
