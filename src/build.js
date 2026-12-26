// Compiles a build spec (parts made of architectural operations) into blocks.
import { block, withProps, swapBlock, family, isAir, isPlant, DIRS, OPP, CW, CCW } from './blocks.js';

const LIMIT = 256;
const MAX_BLOCKS = 1_500_000;
const OFF = 1024;
const key = (x, y, z) => (y + OFF) * 4194304 + (z + OFF) * 2048 + (x + OFF);
const unkey = k => [k % 2048 - OFF, Math.floor(k / 4194304) - OFF, Math.floor(k / 2048) % 2048 - OFF];

/** Stable pseudo-random number in [0,1) for a position. */
export function rnd(x, y, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647 - 1274126177) ^ Math.imul(seed | 0, 1103515245);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(x, z, scale, seed) {
  const X = x / scale, Z = z / scale, x0 = Math.floor(X), z0 = Math.floor(Z);
  const f = t => t * t * (3 - 2 * t), u = f(X - x0), v = f(Z - z0);
  const a = rnd(x0, 0, z0, seed), b = rnd(x0 + 1, 0, z0, seed), c = rnd(x0, 0, z0 + 1, seed), d = rnd(x0 + 1, 0, z0 + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

const list = v => (Array.isArray(v) ? v : [v]);
const vec = (v, n, what) => {
  if (!Array.isArray(v) || v.length !== n || v.some(c => typeof c !== 'number' || !Number.isFinite(c))) throw new Error(`${what} must be ${n} numbers, got ${JSON.stringify(v)}`);
  return v;
};
const sort2 = (a, b) => (a <= b ? [a, b] : [b, a]);

class Ctx {
  constructor(palette, seed) {
    this.cells = new Map();
    this.palette = palette || {};
    this.seed = seed;
    this.part = 0;
    this.tf = [];
    this.only = null;
    this.mixes = new Map();
  }

  name(s) {
    let out = String(s);
    for (let i = 0; i < 5 && out.includes('$'); i++) {
      out = out.replace(/\$([A-Za-z0-9_]+)/g, (_, k) => {
        if (!(k in this.palette)) throw new Error(`Palette has no "${k}". It has: ${Object.keys(this.palette).join(', ') || 'nothing'}.`);
        return this.palette[k];
      });
    }
    return out;
  }

  /** A block, or a weighted mix such as "70%stone_bricks,30%cracked_stone_bricks". */
  mix(s) {
    if (s === undefined || s === null) throw new Error('This operation needs a "block".');
    const text = this.name(s);
    let m = this.mixes.get(text);
    if (m) return m;
    const items = text.split(/,(?![^[]*\])/).map(t => /^\s*(?:(\d+(?:\.\d+)?)%)?\s*(.+)$/.exec(t)).map(r => [r[1] ? +r[1] : 1, block(r[2])]);
    const total = items.reduce((a, b) => a + b[0], 0);
    let acc = 0;
    m = items.map(([w, r]) => [(acc += w) / total, r]);
    this.mixes.set(text, m);
    return m;
  }

  pick(s, x, y, z) {
    const m = this.mix(s);
    if (m.length === 1) return m[0][1];
    const r = rnd(x, y, z, this.seed + 7);
    return m.find(e => r < e[0])?.[1] || m[m.length - 1][1];
  }

  map(x, y, z, rec) {
    for (let i = this.tf.length - 1; i >= 0; i--) [x, y, z, rec] = this.tf[i](x, y, z, rec);
    return [x, y, z, rec];
  }

  put(x, y, z, b) {
    let rec = typeof b === 'string' ? this.pick(b, x, y, z) : b;
    [x, y, z, rec] = this.map(Math.round(x), Math.round(y), Math.round(z), rec);
    if (Math.abs(x) > LIMIT || Math.abs(y) > LIMIT || Math.abs(z) > LIMIT) throw new Error(`Position ${x},${y},${z} is outside the ±${LIMIT} working area.`);
    const k = key(x, y, z);
    const old = this.cells.get(k);
    if (this.only && !this.only(old?.rec)) return;
    if (isAir(rec)) { this.cells.delete(k); return; }
    this.cells.set(k, { rec, part: this.part });
    if (this.cells.size > MAX_BLOCKS) throw new Error(`The build is over ${MAX_BLOCKS} blocks. Make it smaller.`);
  }

  get(x, y, z) {
    [x, y, z] = this.map(x, y, z, null);
    return this.cells.get(key(x, y, z))?.rec;
  }
}

const mapDir = (rec, f) => {
  if (!rec) return rec;
  const ch = {};
  if (rec.props.facing && DIRS[rec.props.facing]) ch.facing = f(rec.props.facing);
  if (rec.props.axis && rec.props.axis !== 'y') {
    const d = f(rec.props.axis === 'x' ? 'east' : 'south');
    ch.axis = d === 'east' || d === 'west' ? 'x' : 'z';
  }
  return Object.keys(ch).length ? withProps(rec, ch) : rec;
};
const rotY = turns => (x, y, z, rec) => {
  for (let i = 0; i < turns; i++) { [x, z] = [-z, x]; rec = mapDir(rec, d => CW[d]); }
  return [x, y, z, rec];
};
const shift = (dx, dy, dz) => (x, y, z, rec) => [x + dx, y + dy, z + dz, rec];
const flip = (axis, at) => (x, y, z, rec) => {
  if (rec) {
    rec = mapDir(rec, d => ((axis === 'x' ? d === 'east' || d === 'west' : d === 'north' || d === 'south') ? OPP[d] : d));
    if (rec.props.hinge) rec = withProps(rec, { hinge: rec.props.hinge === 'left' ? 'right' : 'left' });
  }
  return axis === 'x' ? [2 * at - x, y, z, rec] : [x, y, 2 * at - z, rec];
};

const range = op => {
  const a = vec(op.from, 3, 'from'), b = vec(op.to, 3, 'to');
  const [x0, x1] = sort2(a[0], b[0]), [y0, y1] = sort2(a[1], b[1]), [z0, z1] = sort2(a[2], b[2]);
  return { x0, x1, y0, y1, z0, z1 };
};
const side = f => {
  if (!DIRS[f]) throw new Error(`facing must be north, south, east or west, got ${JSON.stringify(f)}`);
  const [dx, , dz] = DIRS[f];
  return { dx, dz, ux: dz !== 0 ? 1 : 0, uz: dx !== 0 ? 1 : 0 }; // u = along the wall, toward +x or +z
};

const OPS = {
  box(c, op) {
    const { x0, x1, y0, y1, z0, z1 } = range(op), mode = op.mode || 'fill';
    if (!['fill', 'walls', 'shell', 'frame'].includes(mode)) throw new Error(`box mode must be fill, walls, shell or frame, got "${mode}"`);
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const ex = x === x0 || x === x1, ey = y === y0 || y === y1, ez = z === z0 || z === z1;
      if (mode === 'walls' && !(ex || ez)) continue;
      if (mode === 'shell' && !(ex || ey || ez)) continue;
      if (mode === 'frame' && ex + ey + ez < 2) continue;
      let r = c.pick(op.block, x, y, z);
      if (mode === 'frame' && r.props.axis) r = withProps(r, { axis: ex && ez ? 'y' : ez ? 'x' : 'z' });
      c.put(x, y, z, r);
    }
  },

  clear(c, op) { OPS.box(c, { ...op, block: 'air', mode: 'fill' }); },

  set(c, op) {
    const pts = Array.isArray(op.at?.[0]) ? op.at : [op.at];
    for (const p of pts) c.put(...vec(p, 3, 'at'), c.name(op.block));
  },

  pattern(c, op) {
    if (!['x', 'y', 'z'].includes(op.axis)) throw new Error('pattern needs axis: z for a south or north wall, x for an east or west wall, y for a flat layer.');
    if (!Array.isArray(op.rows) || !op.rows.length || !op.rows.every(r => typeof r === 'string')) throw new Error('pattern needs rows: one text per row, from top to bottom.');
    const [p0, q0] = vec(op.from, 2, 'from'), at = Math.round(op.at), top = q0 + op.rows.length - 1;
    if (!Number.isFinite(at)) throw new Error('pattern needs at: the position of the layer.');
    op.rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === '.' || ch === ' ') return;
      if (!op.key?.[ch]) throw new Error(`pattern uses "${ch}", but key has no block for it.`);
      const p = p0 + i, q = op.axis === 'y' ? q0 + j : top - j;
      c.put(...(op.axis === 'z' ? [p, q, at] : op.axis === 'x' ? [at, q, p] : [p, at, q]), c.name(op.key[ch]));
    }));
  },

  line(c, op) {
    const pts = op.points || [op.from, op.to];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = vec(pts[i], 3, 'line point'), b = vec(pts[i + 1], 3, 'line point');
      const n = Math.max(...a.map((v, j) => Math.abs(b[j] - v)), 1);
      const ax = [0, 1, 2].sort((p, q) => Math.abs(b[q] - a[q]) - Math.abs(b[p] - a[p]))[0];
      for (let t = 0; t <= n; t++) {
        const p = a.map((v, j) => Math.round(v + ((b[j] - v) * t) / n));
        let r = c.pick(op.block, ...p);
        if (r.props.axis && !/axis=/.test(c.name(op.block))) r = withProps(r, { axis: 'xyz'[ax] });
        c.put(...p, r);
      }
    }
  },

  replace(c, op) {
    const { x0, x1, y0, y1, z0, z1 } = range(op);
    const names = list(op.match).map(n => c.name(n).replace(/^minecraft:/, ''));
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const r = c.get(x, y, z);
      if (r && names.includes(r.name)) c.put(x, y, z, c.name(op.block));
    }
  },

  roof(c, op) {
    const [ax, az] = vec(op.from, 2, 'roof from [x,z]'), [bx, bz] = vec(op.to, 2, 'roof to [x,z]');
    const [x0, x1] = sort2(ax, bx), [z0, z1] = sort2(az, bz);
    const ov = op.overhang ?? 1, y = op.y, style = op.style || 'gable';
    if (typeof y !== 'number') throw new Error('roof needs "y": the first layer above the wall tops');
    const main = family(c.name(op.block)), trim = op.trim ? family(c.name(op.trim)) : main;
    const rise = op.steep ? 2 : 1;
    const st = (fam, x, yy, z, facing) => {
      if (op.steep) { c.put(x, yy, z, fam.full); c.put(x, yy + 1, z, `${fam.stairs}[facing=${facing}]`); } else c.put(x, yy, z, `${fam.stairs}[facing=${facing}]`);
    };
    const cap = (fam, x, yy, z) => c.put(x, yy, z, op.ridge ? c.name(op.ridge) : op.steep ? fam.full : fam.slab || fam.full);

    if (style === 'gable') {
      const axis = op.axis || (x1 - x0 >= z1 - z0 ? 'x' : 'z');
      const alongX = axis === 'x';
      const [s0, s1] = alongX ? [z0, z1] : [x0, x1]; // span the slope crosses
      const [l0, l1] = alongX ? [x0, x1] : [z0, z1]; // ridge direction
      const lo = s0 - ov, hi = s1 + ov;
      const at = (l, yy, s, fn) => (alongX ? fn(l, yy, s) : fn(s, yy, l));
      const [up, down] = alongX ? ['south', 'north'] : ['east', 'west'];
      for (let i = 0; lo + i <= hi - i; i++) {
        const yy = y + (i - ov) * rise, a = lo + i, b = hi - i;
        for (let l = l0 - ov; l <= l1 + ov; l++) {
          const edge = ov > 0 && (l === l0 - ov || l === l1 + ov), fam = edge ? trim : main;
          if (a === b) at(l, yy, a, (X, Y, Z) => cap(fam, X, Y, Z));
          else {
            at(l, yy, a, (X, Y, Z) => st(fam, X, Y, Z, up));
            at(l, yy, b, (X, Y, Z) => st(fam, X, Y, Z, down));
            // Upside-down stairs under the rake give the edge real thickness.
            if (edge && op.trim && !op.steep && b - a > 2) {
              at(l, yy, a + 1, (X, Y, Z) => c.put(X, Y, Z, `${fam.stairs}[facing=${down},half=top]`));
              at(l, yy, b - 1, (X, Y, Z) => c.put(X, Y, Z, `${fam.stairs}[facing=${up},half=top]`));
            }
          }
        }
        if (op.gable && a >= s0) {
          for (const l of [l0, l1]) for (let s = a + 1; s < b; s++) for (let h = 0; h < rise; h++) at(l, yy + h, s, (X, Y, Z) => c.put(X, Y, Z, c.name(op.gable)));
        }
      }
    } else if (style === 'hip') {
      for (let i = 0; ; i++) {
        const X0 = x0 - ov + i, X1 = x1 + ov - i, Z0 = z0 - ov + i, Z1 = z1 + ov - i, yy = y + (i - ov) * rise;
        if (X0 > X1 || Z0 > Z1) break;
        const fam = i === 0 ? trim : main;
        if (X0 === X1 || Z0 === Z1) {
          for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) cap(fam, x, yy, z);
          break;
        }
        for (let x = X0; x <= X1; x++) { st(fam, x, yy, Z0, 'south'); st(fam, x, yy, Z1, 'north'); }
        for (let z = Z0 + 1; z < Z1; z++) { st(fam, X0, yy, z, 'east'); st(fam, X1, yy, z, 'west'); }
      }
    } else if (style === 'flat') {
      for (let x = x0 - ov; x <= x1 + ov; x++) for (let z = z0 - ov; z <= z1 + ov; z++) {
        const edge = x === x0 - ov || x === x1 + ov || z === z0 - ov || z === z1 + ov;
        c.put(x, y, z, edge ? trim.full : main.full);
        if (edge && op.parapet) c.put(x, y + 1, z, c.name(op.parapet));
      }
    } else throw new Error(`roof style must be gable, hip or flat, got "${style}"`);
  },

  cylinder(c, op) {
    const [cx, cz] = vec(op.center, 2, 'cylinder center [x,z]'), [y0, y1] = sort2(...vec(op.y, 2, 'cylinder y [bottom,top]'));
    const R = op.radius, inside = (x, z) => (x - cx) ** 2 + (z - cz) ** 2 <= (R + 0.35) ** 2;
    for (let x = Math.floor(cx - R - 1); x <= cx + R + 1; x++) for (let z = Math.floor(cz - R - 1); z <= cz + R + 1; z++) {
      if (!inside(x, z)) continue;
      const edge = !(inside(x + 1, z) && inside(x - 1, z) && inside(x, z + 1) && inside(x, z - 1));
      if (op.hollow && !edge) continue;
      for (let y = y0; y <= y1; y++) c.put(x, y, z, c.name(op.block));
    }
  },

  cone(c, op) {
    const [cx, cz] = vec(op.center, 2, 'cone center [x,z]'), R = op.radius, H = op.height, fam = family(c.name(op.block));
    const rad = i => (R + 0.35) * (1 - (i / H) ** (op.curve ?? 1));
    for (let i = 0; i < H; i++) {
      const r = rad(i), next = rad(i + 1);
      for (let x = Math.floor(cx - R - 1); x <= cx + R + 1; x++) for (let z = Math.floor(cz - R - 1); z <= cz + R + 1; z++) {
        const d = Math.hypot(x - cx, z - cz);
        if (d > Math.max(r, 0.3)) continue;
        const exposed = d > next, rim = Math.hypot(Math.abs(x - cx) + 1, Math.abs(z - cz)) > r || Math.hypot(Math.abs(x - cx), Math.abs(z - cz) + 1) > r;
        if (!exposed && !rim && d < next - 1 && i < H - 1) continue; // hollow inside, but each ring rests on the one below
        if (exposed && rim && R / H > 0.8) { // stairs only suit shallow cones; on steep ones they read as bumps
          const X = x - cx, Z = z - cz;
          const f = Math.abs(X) > Math.abs(Z) ? (X > 0 ? 'west' : 'east') : Z > 0 ? 'north' : 'south';
          c.put(x, op.y + i, z, `${fam.stairs}[facing=${f}]`);
        } else c.put(x, op.y + i, z, fam.full);
      }
    }
    if (op.tip) c.put(Math.round(cx), op.y + H, Math.round(cz), c.name(op.tip));
  },

  sphere(c, op) {
    const [cx, cy, cz] = vec(op.center, 3, 'sphere center'), R = op.radius;
    const inside = (x, y, z) => (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 <= (R + 0.3) ** 2;
    for (let y = op.dome ? cy : cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) for (let z = cz - R; z <= cz + R; z++) {
      if (!inside(x, y, z)) continue;
      if (op.hollow && inside(x + 1, y, z) && inside(x - 1, y, z) && inside(x, y + 1, z) && (op.dome && y === cy || inside(x, y - 1, z)) && inside(x, y, z + 1) && inside(x, y, z - 1)) continue;
      c.put(x, y, z, c.name(op.block));
    }
  },

  window(c, op) {
    const [x, y, z] = vec(op.at, 3, 'window at'), { dx, dz, ux, uz } = side(op.facing), w = op.width ?? 1, h = op.height ?? 2;
    const glass = c.name(op.glass || 'glass_pane');
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) c.put(x + ux * i, y + j, z + uz * i, glass);
    const out = (i, j, b) => c.put(x + ux * i + dx, y + j, z + uz * i + dz, b);
    if (op.shutters) for (const i of [-1, w]) for (let j = 0; j < h; j++) out(i, j, `${c.name(op.shutters)}[facing=${op.facing},open=true]`);
    if (op.sill) {
      const s = c.name(op.sill);
      if (s.endsWith('_trapdoor')) for (let i = 0; i < w; i++) out(i, -1, `${s}[facing=${op.facing},half=top]`);
      else for (let i = 0; i < w; i++) out(i, -1, `${family(s).stairs}[facing=${OPP[op.facing]},half=top]`);
    }
    if (op.lintel) for (let i = 0; i < w; i++) out(i, h, `${family(c.name(op.lintel)).slab}[type=bottom]`);
  },

  door(c, op) {
    const [x, y, z] = vec(op.at, 3, 'door at'), { ux, uz } = side(op.facing), b = c.name(op.block || 'oak_door'), f = OPP[op.facing];
    const leaf = (X, Z, hinge) => { for (const [j, half] of [[0, 'lower'], [1, 'upper']]) c.put(X, y + j, Z, `${b}[facing=${f},half=${half},hinge=${hinge}]`); };
    if (!op.double) return leaf(x, z, op.hinge || 'left');
    // Hinges sit on the outer edges of a double door.
    const rightIsPlus = CW[f] === (ux ? 'east' : 'south');
    leaf(x, z, rightIsPlus ? 'left' : 'right');
    leaf(x + ux, z + uz, rightIsPlus ? 'right' : 'left');
  },

  ground(c, op) {
    const [ax, az] = vec(op.from, 2, 'ground from [x,z]'), [bx, bz] = vec(op.to, 2, 'ground to [x,z]');
    const [x0, x1] = sort2(ax, bx), [z0, z1] = sort2(az, bz), y = op.y ?? 0, depth = op.depth ?? 3, seed = c.seed + (op.seed ?? 0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0 + 1) / 2, hz = (z1 - z0 + 1) / 2;
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      let down = depth;
      if (op.organic !== false) {
        const d = (Math.abs((x - cx) / hx) ** 4 + Math.abs((z - cz) / hz) ** 4) ** 0.25 + (smooth(x, z, 5, seed) - 0.5) * 0.22;
        if (d > 0.97) continue;
        down = Math.max(1, Math.round(depth * Math.min(1, (1.08 - d) * 2.2) + (smooth(x, z, 4, seed + 1) - 0.5) * 2));
      }
      c.put(x, y, z, c.name(op.block || 'grass_block'));
      for (let i = 1; i <= down; i++) c.put(x, y - i, z, i < 3 ? c.name(op.under || 'dirt') : c.name(op.deep || '70%stone,20%andesite,10%cobblestone'));
    }
  },

  path(c, op) {
    const w = (op.width ?? 2) / 2, y = op.y ?? 0, pts = op.points.map(p => vec(p, 2, 'path point [x,z]'));
    const seen = new Set();
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) || 1;
      for (let t = 0; t <= n; t++) {
        const px = a[0] + ((b[0] - a[0]) * t) / n, pz = a[1] + ((b[1] - a[1]) * t) / n;
        for (let x = Math.floor(px - w); x <= px + w; x++) for (let z = Math.floor(pz - w); z <= pz + w; z++) {
          const d = Math.hypot(x - px, z - pz), k = `${x},${z}`;
          if (seen.has(k) || d > w - rnd(x, 1, z, c.seed) * 0.5 + 0.15 || !c.get(x, y, z)) continue;
          seen.add(k);
          c.put(x, y, z, c.name(op.block || '60%dirt_path,25%coarse_dirt,15%gravel'));
          const top = c.get(x, y + 1, z);
          if (top && isPlant(top)) c.put(x, y + 1, z, 'air');
        }
      }
    }
  },

  scatter(c, op) {
    const [ax, az] = vec(op.from, 2, 'scatter from [x,z]'), [bx, bz] = vec(op.to, 2, 'scatter to [x,z]');
    const [x0, x1] = sort2(ax, bx), [z0, z1] = sort2(az, bz), y = op.y ?? 0, on = list(op.on || 'grass_block');
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const r = c.get(x, y, z);
      if (!r || !on.includes(r.name) || c.get(x, y + 1, z)) continue;
      const dens = (op.density ?? 0.2) * (0.4 + 1.2 * smooth(x, z, 4, c.seed + 3));
      if (rnd(x, 2, z, c.seed + (op.seed ?? 0)) >= dens) continue;
      const b = c.pick(op.block, x, y, z);
      if (b.props.half === 'lower') { c.put(x, y + 1, z, b); c.put(x, y + 2, z, withProps(b, { half: 'upper' })); } else c.put(x, y + 1, z, b);
    }
  },

  tree(c, op) {
    const [x, y, z] = vec(op.at, 3, 'tree at'), kind = op.kind || 'oak', H = op.height ?? 6, seed = c.seed + x * 31 + z * 17;
    const log = `${kind}_log`, leaf = op.leaves ? c.name(op.leaves) : `${kind}_leaves`;
    const keep = c.only;
    const blob = (bx, by, bz, r, flat = 0.75) => {
      c.only = o => !o || isPlant(o);
      for (let i = -r - 1; i <= r + 1; i++) for (let j = -r - 1; j <= r + 1; j++) for (let k = -r - 1; k <= r + 1; k++) {
        const d = Math.hypot(i, j / flat, k) + (rnd(bx + i, by + j, bz + k, seed) - 0.5) * 0.9;
        if (d <= r) c.put(bx + i, by + j, bz + k, leaf);
      }
      c.only = keep;
    };
    if (kind === 'spruce') {
      for (let j = 0; j < H; j++) c.put(x, y + j, z, log);
      c.only = o => !o || isPlant(o);
      // Skirts of branches: each tier is wide at its base and tucks in under the next one.
      const wide = op.spread ?? Math.max(2, H / 3.4);
      for (let j = 2; j <= H + 1; j++) {
        const up = (H + 1 - j) / (H - 1), tier = (H + 1 - j) % 3;
        const r = j > H ? 0 : j === H ? 1 : Math.max(1, up * wide + [-0.5, 0.25, 0.9][tier]);
        for (let i = -6; i <= 6; i++) for (let k = -6; k <= 6; k++) {
          if (Math.hypot(i, k) <= r + (rnd(i, j, k, seed) - 0.5) * 0.45 + 0.1) c.put(x + i, y + j, z + k, leaf);
        }
      }
      c.only = keep;
      return;
    }
    // Trunk with a slight lean and three or four branches, each ending in its own canopy.
    const lean = [rnd(x, 1, z, seed) - 0.5, rnd(x, 2, z, seed) - 0.5];
    const tr = j => [Math.round(x + lean[0] * (j / H) ** 2 * 3), Math.round(z + lean[1] * (j / H) ** 2 * 3)];
    const [tx, tz] = tr(H - 1), R = op.spread ?? Math.max(2, Math.round(H / 2.6));
    blob(tx, y + H, tz, R);
    const arms = H >= 6 ? 3 + (rnd(x, 3, z, seed) > 0.5 ? 1 : 0) : 0;
    const tips = [];
    for (let a = 0; a < arms; a++) {
      const ang = ((a + rnd(a, 4, z, seed) * 0.6) / arms) * Math.PI * 2, j0 = Math.round(H * (0.5 + 0.12 * (a % 3))), len = R * 0.95;
      const [bx, bz] = tr(j0), e = [Math.round(bx + Math.cos(ang) * len), y + j0 + Math.round(len * 0.6), Math.round(bz + Math.sin(ang) * len)];
      tips.push([[bx, y + j0, bz], e]);
      blob(e[0], e[1], e[2], Math.max(1.6, R * 0.72));
    }
    for (const [s, e] of tips) OPS.line(c, { from: s, to: e, block: log });
    for (let j = 0; j < H; j++) { const [X, Z] = tr(j); c.put(X, y + j, Z, `${log}[axis=y]`); }
  },

  repeat(c, op) {
    const s = vec(op.step, 3, 'repeat step');
    for (let i = 0; i < op.count; i++) { c.tf.push(shift(s[0] * i, s[1] * i, s[2] * i)); run(c, op.ops); c.tf.pop(); }
  },

  mirror(c, op) {
    if (op.axis !== 'x' && op.axis !== 'z') throw new Error('mirror axis must be "x" or "z"');
    run(c, op.ops);
    c.tf.push(flip(op.axis, op.at)); run(c, op.ops); c.tf.pop();
  },

  use(c, op) {
    const ops = c.components?.[op.name];
    if (!ops) throw new Error(`No component "${op.name}". Defined: ${Object.keys(c.components || {}).join(', ') || 'none'}.`);
    if (c.tf.length > 12) throw new Error('Components are nested too deeply.');
    const turns = (((op.rotate ?? 0) / 90) % 4 + 4) % 4;
    if (!Number.isInteger(turns)) throw new Error('rotate must be 0, 90, 180 or 270');
    c.tf.push(shift(...vec(op.at, 3, 'use at')), rotY(turns));
    run(c, ops);
    c.tf.pop(); c.tf.pop();
  },
};
export const OP_NAMES = Object.keys(OPS);

function run(c, ops) {
  for (const [i, op] of (ops || []).entries()) {
    const type = op.type || op.op;
    if (!OPS[type]) throw new Error(`Operation ${i + 1}: unknown type "${type}". Use one of: ${OP_NAMES.join(', ')}.`);
    const prev = c.only;
    if (op.only === 'air') c.only = o => !o;
    else if (op.only) { const names = list(op.only).map(n => c.name(n)); c.only = o => o && names.includes(o.name); }
    try { OPS[type](c, op); } catch (e) {
      if (!e.op) { e.op = true; e.message = `Operation ${i + 1} (${type}): ${e.message}`; }
      throw e;
    } finally { c.only = prev; }
  }
}

const isStairs = r => r && r.name.endsWith('_stairs');
const NOT_STURDY = /leaves|pumpkin|melon|shulker|barrier/;
const isWallBlock = r => r.name.endsWith('_wall');
const isPane = r => r.name.endsWith('glass_pane') || r.name === 'iron_bars';
const isFence = r => r.name.endsWith('_fence');

/** Set the properties the game would set itself: stair corners, fences, panes, walls. */
function connect(cells) {
  const at = (x, y, z) => cells.get(key(x, y, z))?.rec;
  const out = [];
  for (const [k, cell] of cells) {
    const r = cell.rec, [x, y, z] = unkey(k);
    const n = d => at(x + DIRS[d][0], y, z + DIRS[d][2]);
    if (isStairs(r)) {
      const f = r.props.facing, half = r.props.half;
      const free = d => { const o = n(d); return !isStairs(o) || o.props.facing !== f || o.props.half !== half; };
      const across = o => isStairs(o) && o.props.half === half && (o.props.facing === CW[f] || o.props.facing === CCW[f]);
      let shape = 'straight';
      const back = n(f), front = n(OPP[f]);
      if (across(back) && free(OPP[back.props.facing])) shape = back.props.facing === CCW[f] ? 'outer_left' : 'outer_right';
      else if (across(front) && free(front.props.facing)) shape = front.props.facing === CCW[f] ? 'inner_left' : 'inner_right';
      if (shape !== r.props.shape) out.push([cell, withProps(r, { shape })]);
    } else if (isFence(r) || isPane(r) || isWallBlock(r)) {
      const ch = {}, joined = [];
      for (const d of Object.keys(DIRS)) {
        const o = n(d);
        let yes = !!o && o.cube && !NOT_STURDY.test(o.name);
        if (o && !yes) {
          if (isFence(r)) yes = isFence(o) && (o.name === 'nether_brick_fence') === (r.name === 'nether_brick_fence');
          else yes = isPane(o) || isWallBlock(o);
          if (o.name.endsWith('_fence_gate') && !isPane(r)) yes = o.props.facing === CW[d] || o.props.facing === CCW[d];
          if (isStairs(o) && o.props.facing === OPP[d]) yes = true; // full back of a stair
        }
        joined.push(yes);
        ch[d] = String(yes);
      }
      if (isWallBlock(r)) {
        const above = at(x, y + 1, z), covered = above && (above.cube || isWallBlock(above));
        Object.keys(DIRS).forEach((d, i) => { ch[d] = joined[i] ? (covered ? 'tall' : 'low') : 'none'; });
        const [N, S, W, E] = joined, straight = (N && S && !W && !E) || (W && E && !N && !S);
        ch.up = String(!straight || (!!above && !above.cube));
      }
      out.push([cell, withProps(r, ch)]);
    }
  }
  for (const [cell, rec] of out) cell.rec = rec;
}

/** Problems a player would notice in the game. */
function review(cells) {
  const warn = [], at = (x, y, z) => cells.get(key(x, y, z))?.rec;
  const add = (kind, p, text) => {
    const w = warn.find(e => e.kind === kind);
    if (w) { w.count++; if (w.at.length < 4) w.at.push(p); } else warn.push({ kind, text, count: 1, at: [p] });
  };
  let minY = Infinity;
  for (const [k, { rec: r }] of cells) {
    const [x, y, z] = unkey(k), below = at(x, y - 1, z), above = at(x, y + 1, z);
    minY = Math.min(minY, y);
    if (/^(soul_)?lantern$/.test(r.name)) {
      if (r.props.hanging === 'true' ? !above : !below) add('lantern', [x, y, z], 'Lantern has nothing to hang from or stand on');
    } else if (/_door$/.test(r.name) && r.props.half === 'lower') {
      if (!below || !below.boxes.length) add('door-floor', [x, y, z], 'Door has no floor under it');
      const [dx, , dz] = DIRS[r.props.facing];
      for (const s of [1, -1]) for (const h of [0, 1]) if (at(x + dx * s, y + h, z + dz * s)?.cube) add('door-blocked', [x, y, z], 'Doorway is blocked by a solid block');
    } else if (isPlant(r) && r.props.half !== 'upper' && !/^(potted|hanging|spore|.*roots$|glow_|weeping|twisting|cave_|kelp|sea)/.test(r.name)) {
      if (!below || !/grass_block|dirt|podzol|moss_block|mud|farmland|mycelium|sand/.test(below.name)) add('plant', [x, y, z], 'Plant is not on soil, so it pops off');
    } else if (/^(wall_torch|soul_wall_torch|ladder)$/.test(r.name) || /_wall_(sign|banner)$/.test(r.name)) {
      const [dx, , dz] = DIRS[r.props.facing];
      if (!at(x - dx, y, z - dz)) add('wall-mounted', [x, y, z], `${r.name} has no block behind it`);
    } else if (/^(sand|red_sand|gravel)$|_concrete_powder$/.test(r.name) && !below && y > minY) add('falling', [x, y, z], `${r.name} falls down here`);
  }
  // Pieces that touch nothing connected to the lowest layer.
  const seen = new Set();
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    const stack = [start], comp = [];
    let grounded = false, leaves = true;
    seen.add(start);
    while (stack.length) {
      const k = stack.pop(), [x, y, z] = unkey(k);
      comp.push(k);
      if (y <= minY + 6 && cells.get(k).rec.cube && !cells.has(key(x, y - 1, z)) && y === minY) grounded = true;
      if (!cells.get(k).rec.name.endsWith('_leaves')) leaves = false;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const n = key(x + dx, y + dy, z + dz);
        if (cells.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); }
      }
    }
    if (!grounded && !leaves) warn.push({ kind: 'floating', text: `${comp.length} block(s) float, touching nothing else (${cells.get(comp[0]).rec.name})`, count: 1, at: [unkey(comp[0])] });
  }
  return warn;
}

/** Spec in, finished build out. Coordinates are shifted so the lowest corner is 0,0,0; `origin` keeps the spec's corner. */
export function compile(spec) {
  if (!spec || !Array.isArray(spec.parts) || !spec.parts.length) throw new Error('A build needs "parts": [{ "name": "...", "ops": [...] }].');
  const c = new Ctx(spec.palette, spec.seed ?? 1);
  c.components = spec.components || {};
  spec.parts.forEach((p, i) => {
    c.part = i;
    try { run(c, p.ops); } catch (e) { e.message = `Part "${p.name ?? i + 1}" - ${e.message}`; throw e; }
  });
  if (!c.cells.size) throw new Error('The build is empty.');
  // Swaps change materials after the design is finished, so any build can be fitted to what a player owns.
  if (spec.swap) for (const cell of c.cells.values()) { const to = spec.swap[cell.rec.name]; if (to) cell.rec = swapBlock(cell.rec, to); }
  connect(c.cells);

  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const k of c.cells.keys()) unkey(k).forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
  const size = hi.map((v, i) => v - lo[i] + 1), [W, H, L] = size;
  if (W * H * L > 24_000_000) throw new Error(`The bounding box ${size.join('x')} is too large.`);
  const blocks = new Uint16Array(W * H * L), parts = new Uint8Array(W * H * L).fill(255);
  const palette = ['air'], index = new Map([['air', 0]]);
  for (const [k, { rec, part }] of c.cells) {
    const [x, y, z] = unkey(k), i = ((y - lo[1]) * L + (z - lo[2])) * W + (x - lo[0]);
    let p = index.get(rec.key);
    if (p === undefined) { p = palette.length; palette.push(rec.key); index.set(rec.key, p); }
    blocks[i] = p;
    parts[i] = part;
  }
  return {
    name: spec.name || 'Untitled build', size, origin: lo, palette, blocks, parts,
    partNames: spec.parts.map((p, i) => p.name || `Part ${i + 1}`),
    // terrain: the land itself. landscape: trees, plants, paths. build: everything a player actually constructs.
    kinds: spec.parts.map(p => p.kind || ((p.ops || []).some(o => (o.type || o.op) === 'ground') ? 'terrain' : (p.ops || []).every(o => ['tree', 'scatter', 'path'].includes(o.type || o.op)) ? 'landscape' : 'build')), count: c.cells.size,
    warnings: review(c.cells).map(w => ({ ...w, at: w.at.map(p => [...p]) })),
  };
}
