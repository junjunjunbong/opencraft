// Turns blocks into textured quads. Used by the browser viewer and by the picture renderer.
import { block, DIRS, OPP, CW, CCW, isPlant } from './blocks.js';
import { tileFor } from './textures.js';

// Face order: down, up, north, south, west, east.
const FACES = [
  { n: [0, -1, 0], shade: 0.55, side: 'bottom' }, { n: [0, 1, 0], shade: 1, side: 'top' },
  { n: [0, 0, -1], shade: 0.78, side: 'side', dir: 'north' }, { n: [0, 0, 1], shade: 0.86, side: 'side', dir: 'south' },
  { n: [-1, 0, 0], shade: 0.66, side: 'side', dir: 'west' }, { n: [1, 0, 0], shade: 0.7, side: 'side', dir: 'east' },
];
const P = v => v / 16;
const B = (...a) => a.map(P);

/** Boxes that make up a block, in block units. Most come from the game's own collision shapes. */
export function shapeOf(r) {
  const n = r.name, p = r.props;
  if (r.cube) return r.boxes;
  if (isPlant(r)) return null; // drawn as crossed planes
  if (/_fence$/.test(n)) {
    const out = [B(6, 0, 6, 10, 16, 10)];
    for (const [a, b] of [[6, 9], [12, 15]]) {
      if (p.north === 'true') out.push(B(7, a, 0, 9, b, 6));
      if (p.south === 'true') out.push(B(7, a, 10, 9, b, 16));
      if (p.west === 'true') out.push(B(0, a, 7, 6, b, 9));
      if (p.east === 'true') out.push(B(10, a, 7, 16, b, 9));
    }
    return out;
  }
  if (/_fence_gate$/.test(n)) {
    const x = p.facing === 'north' || p.facing === 'south', o = [[0, 5, 2, 16], [14, 5, 16, 16], [2, 6, 14, 9], [2, 12, 14, 15], [6, 9, 10, 12]];
    return o.map(([a, y0, b, y1]) => (x ? B(a, y0, 7, b, y1, 9) : B(7, y0, a, 9, y1, b)));
  }
  if (/_wall$/.test(n)) {
    const out = p.up === 'true' ? [B(4, 0, 4, 12, 16, 12)] : [], h = d => (p[d] === 'tall' ? 16 : 14), c = p.up === 'true' ? 4 : 8;
    if (p.north !== 'none') out.push(B(5, 0, 0, 11, h('north'), c));
    if (p.south !== 'none') out.push(B(5, 0, 16 - c, 11, h('south'), 16));
    if (p.west !== 'none') out.push(B(0, 0, 5, c, h('west'), 11));
    if (p.east !== 'none') out.push(B(16 - c, 0, 5, 16, h('east'), 11));
    return out;
  }
  if (/lantern$/.test(n)) {
    const y = p.hanging === 'true' ? 1 : 0, out = [B(5, y, 5, 11, y + 7, 11), B(6, y + 7, 6, 10, y + 9, 10)];
    if (y) out.push(B(7.4, 10, 7.4, 8.6, 16, 8.6));
    return out;
  }
  if (/^(soul_|redstone_)?torch$/.test(n)) return [B(7, 0, 7, 9, 10, 9)];
  if (/wall_torch$/.test(n)) { const [dx, , dz] = DIRS[p.facing]; return [B(7 - dx * 5, 3, 7 - dz * 5, 9 - dx * 5, 13, 9 - dz * 5)]; }
  if (n === 'water' || n === 'lava') return [B(0, 0, 0, 16, 14, 16)];
  if (/_button$|^lever$/.test(n)) { const [dx, , dz] = DIRS[p.facing] || [0, 0, 0]; return p.face === 'wall' ? [B(6 - dx * 6, 6, 6 - dz * 6, 10 - dx * 6, 10, 10 - dz * 6)] : p.face === 'ceiling' ? [B(5, 14, 6, 11, 16, 10)] : [B(5, 0, 6, 11, 2, 10)]; }
  if (/_pressure_plate$/.test(n)) return [B(1, 0, 1, 15, 1, 15)];
  if (n === 'snow') return [B(0, 0, 0, 16, 2 * +p.layers, 16)];
  if (/wall_(hanging_)?sign$|wall_banner$/.test(n)) { const [dx, , dz] = DIRS[p.facing], t = dx ? [2, 16] : [16, 2]; const x0 = dx > 0 ? 0 : dx < 0 ? 14 : 0, z0 = dz > 0 ? 0 : dz < 0 ? 14 : 0; return [B(x0, 4, z0, x0 + t[0], 12, z0 + t[1])]; }
  if (/sign$|banner$/.test(n)) return [B(7, 0, 7, 9, 8, 9), B(0, 8, 7, 16, 16, 9)];
  if (/rail$|^redstone_wire$|^tripwire/.test(n)) return [B(0, 0, 0, 16, 1, 16)];
  if (n === 'vine' || n === 'glow_lichen') { const o = []; if (p.north === 'true') o.push(B(0, 0, 0, 16, 16, 0.6)); if (p.south === 'true') o.push(B(0, 0, 15.4, 16, 16, 16)); if (p.west === 'true') o.push(B(0, 0, 0, 0.6, 16, 16)); if (p.east === 'true') o.push(B(15.4, 0, 0, 16, 16, 16)); return o; }
  if (/fire$/.test(n) && !/campfire/.test(n)) return null;
  if (!r.boxes.length) return null;
  return r.boxes.map(b => [b[0], b[1], b[2], b[3], Math.min(1, b[4]), b[5]]);
}

const front = (r, f) => {
  if (!r.props.facing || f.side !== 'side') return f.side;
  return f.dir === r.props.facing ? 'front' : 'side';
};

/**
 * Build quads for the blocks `show(index)` accepts.
 * Returns { pos, uv, tile, light, count } with four vertices per quad, split into solid and clear sets.
 */
export function mesh(b, atlas, { show = () => true, gapY = false } = {}) {
  const [W, H, L] = b.size, recs = b.palette.map(block);
  const idx = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= L ? -1 : (y * L + z) * W + x);
  const recAt = (x, y, z) => { const i = idx(x, y, z); return i < 0 || !b.blocks[i] || !show(i) ? null : recs[b.blocks[i]]; };
  const make = () => ({ pos: [], uv: [], tile: [], light: [], layer: [] });
  const solid = make(), clear = make();
  const occl = (x, y, z) => { const r = recAt(x, y, z); return r && (r.opaque || r.name.endsWith('_leaves')) ? 1 : 0; };

  const quad = (tile, pts, uvs, lights, y) => {
    const t = atlas.tiles[tile], out = t.alpha < 1 ? clear : solid;
    out.pos.push(...pts.flat()); out.uv.push(...uvs.flat()); out.light.push(...lights);
    out.tile.push(tile); out.layer.push(y);
  };

  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    const i = idx(x, y, z);
    if (!b.blocks[i] || !show(i)) continue;
    const r = recs[b.blocks[i]], shape = shapeOf(r);
    if (!shape) {
      const tile = atlas.id(tileFor(r, 'side')), s = 0.146, e = 0.854;
      for (const [ax, az, bx, bz] of [[s, s, e, e], [e, s, s, e]]) {
        const pts = [[x + ax, y, z + az], [x + bx, y, z + bz], [x + bx, y + 1, z + bz], [x + ax, y + 1, z + az]], uv = [[0, 1], [1, 1], [1, 0], [0, 0]];
        quad(tile, pts, uv, [0.86, 0.86, 1, 1], y);
        quad(tile, [pts[1], pts[0], pts[3], pts[2]], uv, [0.86, 0.86, 1, 1], y);
      }
      continue;
    }
    for (const [x0, y0, z0, x1, y1, z1] of shape) {
      FACES.forEach((f, fi) => {
        const [nx, ny, nz] = f.n;
        const flush = fi === 0 ? y0 <= 0 : fi === 1 ? y1 >= 1 : fi === 2 ? z0 <= 0 : fi === 3 ? z1 >= 1 : fi === 4 ? x0 <= 0 : x1 >= 1;
        if (flush && !(gapY && ny)) {
          const o = recAt(x + nx, y + ny, z + nz);
          if (o && (o.opaque || (o.name === r.name && (r.cube || r.name === 'water') && !r.name.endsWith('_leaves')))) return;
        }
        let side = front(r, f);
        if (r.props.axis && r.cube) side = (r.props.axis === 'y') === (ny !== 0) && (ny || (r.props.axis === 'x') === (nx !== 0)) ? 'top' : (r.props.axis === 'x' && nx) || (r.props.axis === 'z' && nz) ? 'top' : 'side';
        const tile = atlas.id(tileFor(r, side));
        let pts, uv;
        if (fi === 1) { pts = [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]; uv = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]; }
        else if (fi === 0) { pts = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]; uv = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; }
        else if (fi === 2) { pts = [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]; uv = [[1 - x1, 1 - y0], [1 - x0, 1 - y0], [1 - x0, 1 - y1], [1 - x1, 1 - y1]]; }
        else if (fi === 3) { pts = [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]; uv = [[x0, 1 - y0], [x1, 1 - y0], [x1, 1 - y1], [x0, 1 - y1]]; }
        else if (fi === 4) { pts = [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]; uv = [[z0, 1 - y0], [z1, 1 - y0], [z1, 1 - y1], [z0, 1 - y1]]; }
        else { pts = [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]; uv = [[1 - z1, 1 - y0], [1 - z0, 1 - y0], [1 - z0, 1 - y1], [1 - z1, 1 - y1]]; }
        // Grain follows the log when it lies on its side.
        if (r.props.axis && r.cube && side === 'side' && (r.props.axis === 'x' || (r.props.axis === 'z' && ny === 0))) uv = uv.map(([a, c]) => [c, a]);
        // Beds are drawn along their length.
        if (/_bed$/.test(r.name) && fi === 1) { const d = r.props.facing; uv = pts.map(([a, , c]) => (d === 'north' ? [a, c] : d === 'south' ? [1 - a, 1 - c] : d === 'west' ? [1 - c, a] : [c, 1 - a])); }
        const base = atlas.tiles[tile].glow ? 1.12 : f.shade;
        // Darken corners where neighbours meet, sampled on the open side of the face.
        const lights = pts.map(v => {
          if (atlas.tiles[tile].glow || !flush) return base * (flush || atlas.tiles[tile].glow ? 1 : 0.95);
          const s = [0, 1, 2].map(a => (f.n[a] ? 0 : v[a] > 0.5 ? 1 : -1)), q = [x + nx, y + ny, z + nz], ax = [0, 1, 2].filter(a => !f.n[a]);
          const o = m => occl(q[0] + (m[0] ? s[0] : 0), q[1] + (m[1] ? s[1] : 0), q[2] + (m[2] ? s[2] : 0));
          const ma = [0, 0, 0], mb = [0, 0, 0]; ma[ax[0]] = 1; mb[ax[1]] = 1;
          const a = o(ma), c = o(mb), d = a && c ? 1 : o([ma[0] || mb[0], ma[1] || mb[1], ma[2] || mb[2]]);
          return base * (1 - (a + c + d) * 0.155);
        });
        quad(tile, pts.map(v => [v[0] + x, v[1] + y, v[2] + z]), uv, lights, y);
      });
    }
  }
  return { solid, clear };
}
