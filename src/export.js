// Writes builds as files Minecraft Java and its mods can read.
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { block, parseBlock, catalog, isPlant } from './blocks.js';

// NBT ---------------------------------------------------------------------
const T = { byte: 1, short: 2, int: 3, long: 4, bytes: 7, string: 8, list: 9, compound: 10, ints: 11, longs: 12 };
const tag = Object.fromEntries(Object.keys(T).map(k => [k, v => ({ t: k, v })]));
tag.list = (of, v) => ({ t: 'list', of, v });

function payload(n, out) {
  const num = (size, fn) => { const b = Buffer.alloc(size); fn(b); out.push(b); };
  const len = l => num(4, b => b.writeInt32BE(l));
  switch (n.t) {
    case 'byte': return num(1, b => b.writeInt8(n.v));
    case 'short': return num(2, b => b.writeUInt16BE(n.v));
    case 'int': return num(4, b => b.writeInt32BE(n.v));
    case 'long': return num(8, b => b.writeBigInt64BE(BigInt(n.v)));
    case 'bytes': len(n.v.length); return out.push(Buffer.from(n.v));
    case 'string': { const s = Buffer.from(n.v, 'utf8'); num(2, b => b.writeUInt16BE(s.length)); return out.push(s); }
    case 'ints': len(n.v.length); return num(n.v.length * 4, b => n.v.forEach((x, i) => b.writeInt32BE(x, i * 4)));
    case 'longs': len(n.v.length); return num(n.v.length * 8, b => n.v.forEach((x, i) => b.writeBigUInt64BE(x, i * 8)));
    case 'list': num(1, b => b.writeUInt8(n.v.length ? T[n.of] : 0)); len(n.v.length); return n.v.forEach(x => payload(x, out));
    case 'compound':
      for (const [k, x] of Object.entries(n.v)) { num(1, b => b.writeUInt8(T[x.t])); payload(tag.string(k), out); payload(x, out); }
      return out.push(Buffer.from([0]));
  }
}
function nbt(name, root) {
  const out = [Buffer.from([10])];
  payload(tag.string(name), out);
  payload(tag.compound(root), out);
  return zlib.gzipSync(Buffer.concat(out));
}

// Selection ---------------------------------------------------------------
/** The build without its land (unless asked for), trimmed to the blocks that remain. */
function pick(b, ground) {
  const [W, H, L] = b.size, keep = i => b.blocks[i] && (ground || b.kinds[b.parts[i]] !== 'terrain');
  const lo = [W, H, L], hi = [-1, -1, -1];
  for (let i = 0; i < b.blocks.length; i++) if (keep(i)) [i % W, Math.floor(i / (W * L)), Math.floor(i / W) % L].forEach((v, a) => { lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); });
  if (hi[0] < 0) throw new Error('This build has only land, so there is nothing to export. Export it with the ground.');
  const size = hi.map((v, a) => v - lo[a] + 1), [w, h, l] = size, palette = ['air'], map = new Map(), data = new Uint16Array(w * h * l);
  let count = 0;
  for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
    const i = ((y + lo[1]) * L + z + lo[2]) * W + x + lo[0];
    if (!keep(i)) continue;
    const s = b.palette[b.blocks[i]];
    if (!map.has(s)) { map.set(s, palette.length); palette.push(s); }
    data[(y * l + z) * w + x] = map.get(s);
    count++;
  }
  return { size, palette, data, count, y0: lo[1] + b.origin[1] };
}

const fileName = (b, ext) => `${b.id}-v${b.version}.${ext}`;
const slug = id => {
  const s = id.toLowerCase().replace(/[^a-z0-9_-]+/g, '').replace(/^-+|-+$/g, '');
  return /[a-z0-9]/.test(s) && s.length > 2 ? s : `build_${[...id].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
};

function schem(b, ground) {
  const p = pick(b, ground), [w, h, l] = p.size, bytes = [];
  for (let v of p.data) { while (v > 127) { bytes.push((v & 127) | 128); v >>>= 7; } bytes.push(v); }
  return {
    name: fileName(b, 'schem'),
    data: nbt('Schematic', {
      Version: tag.int(2), DataVersion: tag.int(catalog().dataVersion), Width: tag.short(w), Height: tag.short(h), Length: tag.short(l),
      PaletteMax: tag.int(p.palette.length), Palette: tag.compound(Object.fromEntries(p.palette.map((s, i) => [`minecraft:${s}`, tag.int(i)]))),
      BlockData: tag.bytes(bytes), BlockEntities: tag.list('compound', []), Offset: tag.ints([0, 0, 0]),
      // Paste with the player standing in front of the middle of the build.
      Metadata: tag.compound({ Name: tag.string(b.build.name), WEOffsetX: tag.int(-(w >> 1)), WEOffsetY: tag.int(p.y0 - 1), WEOffsetZ: tag.int(-l - 1) }),
    }),
  };
}

function litematic(b, ground) {
  const p = pick(b, ground), [w, h, l] = p.size, bits = BigInt(Math.max(2, Math.ceil(Math.log2(p.palette.length)))), longs = new Array(Number((BigInt(p.data.length) * bits + 63n) / 64n)).fill(0n);
  const mask = (1n << 64n) - 1n;
  for (let i = 0; i < p.data.length; i++) {
    if (!p.data[i]) continue;
    const at = BigInt(i) * bits, word = Number(at >> 6n), off = at & 63n, v = BigInt(p.data[i]);
    longs[word] |= (v << off) & mask;
    if (off + bits > 64n) longs[word + 1] |= v >> (64n - off);
  }
  const xyz = (x, y, z) => tag.compound({ x: tag.int(x), y: tag.int(y), z: tag.int(z) }), now = Date.now();
  return {
    name: fileName(b, 'litematic'),
    data: nbt('', {
      MinecraftDataVersion: tag.int(catalog().dataVersion), Version: tag.int(7), SubVersion: tag.int(1),
      Metadata: tag.compound({ Name: tag.string(b.build.name), Author: tag.string('OpenCraft'), Description: tag.string(''), RegionCount: tag.int(1), TotalBlocks: tag.int(p.count), TotalVolume: tag.int(p.data.length), TimeCreated: tag.long(now), TimeModified: tag.long(now), EnclosingSize: xyz(w, h, l) }),
      Regions: tag.compound({ [b.build.name]: tag.compound({
        Position: xyz(0, 0, 0), Size: xyz(w, h, l),
        BlockStatePalette: tag.list('compound', p.palette.map(s => { const { name, props } = parseBlock(s); return tag.compound({ Name: tag.string(`minecraft:${name}`), ...(Object.keys(props).length ? { Properties: tag.compound(Object.fromEntries(Object.entries(props).map(([k, v]) => [k, tag.string(v)]))) } : {}) }); })),
        BlockStates: tag.longs(longs), Entities: tag.list('compound', []), TileEntities: tag.list('compound', []), PendingBlockTicks: tag.list('compound', []), PendingFluidTicks: tag.list('compound', []),
      }) }),
    }),
  };
}

// Data pack ---------------------------------------------------------------
/** Merge equal neighbours into boxes, so thousands of blocks become a few hundred commands. */
function boxes(p, want) {
  const [w, h, l] = p.size, done = new Uint8Array(p.data.length), at = (x, y, z) => (y * l + z) * w + x, out = [];
  for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
    const v = p.data[at(x, y, z)];
    if (!v || done[at(x, y, z)] || !want[v]) continue;
    const same = (X, Y, Z) => p.data[at(X, Y, Z)] === v && !done[at(X, Y, Z)];
    let x1 = x, z1 = z, y1 = y;
    while (x1 + 1 < w && same(x1 + 1, y, z)) x1++;
    const row = (Y, Z) => { for (let X = x; X <= x1; X++) if (!same(X, Y, Z)) return false; return true; };
    while (z1 + 1 < l && row(y, z1 + 1)) z1++;
    const slab = Y => { for (let Z = z; Z <= z1; Z++) if (!row(Y, Z)) return false; return true; };
    while (y1 + 1 < h && slab(y1 + 1) && (x1 - x + 1) * (z1 - z + 1) * (y1 - y + 2) <= 32768) y1++;
    for (let Y = y; Y <= y1; Y++) for (let Z = z; Z <= z1; Z++) for (let X = x; X <= x1; X++) done[at(X, Y, Z)] = 1;
    out.push([x, y, z, x1, y1, z1, v]);
  }
  return out;
}

const COMMAND_LIMIT = 60000; // a function stops at 65,536 commands
export function functions(b) {
  const make = ground => {
    const p = pick(b, ground), [w, h, l] = p.size, dx = -(w >> 1), dy = p.y0 - 1, dz = -l - 1, r = v => (v ? `~${v}` : '~');
    const pos = (x, y, z) => `${r(x + dx)} ${r(y + dy)} ${r(z + dz)}`;
    // Things that hang on or stand on other blocks go last, or they would drop as items.
    const loose = p.palette.map(s => { if (s === 'air') return false; const k = block(s); return isPlant(k) || /torch|lantern|_door$|_bed$|ladder|sign$|banner$|button|lever|carpet|pressure_plate|rail|vine|candle|pot$|potted|^snow$|bell/.test(k.name); });
    const one = [...boxes(p, loose.map((v, i) => i > 0 && !v)), ...boxes(p, loose)]
      .map(([x0, y0, z0, x1, y1, z1, v]) => (x0 === x1 && y0 === y1 && z0 === z1 ? `setblock ${pos(x0, y0, z0)} minecraft:${p.palette[v]}` : `fill ${pos(x0, y0, z0)} ${pos(x1, y1, z1)} minecraft:${p.palette[v]}`));
    const clear = [], step = Math.max(1, Math.floor(32768 / (w * l)));
    if (w * l > 32768) throw new Error('This build is too wide for a data pack. Use the WorldEdit or Litematica file.');
    for (let y = h - 1; y >= 0; y -= step) clear.push(`fill ${pos(0, Math.max(0, y - step + 1), 0)} ${pos(w - 1, y, l - 1)} minecraft:air`);
    if (one.length + clear.length > COMMAND_LIMIT) throw new Error('This build needs too many commands for a data pack. Use the WorldEdit or Litematica file.');
    return { build: [...clear, ...one], clear };
  };
  const out = {}, bare = make(false);
  out.build = bare.build;
  out.remove = bare.clear;
  if (b.build.kinds.includes('terrain')) out.build_with_ground = make(true).build;
  return out;
}

function packFiles(b) {
  const id = slug(b.id), files = {
    // Covers 1.21 and later; the min/max fields are what 1.21.9 and later read.
    'pack.mcmeta': JSON.stringify({ pack: { description: `OpenCraft: ${b.build.name}`, pack_format: 61, supported_formats: { min_inclusive: 48, max_inclusive: 9999 }, min_format: 48, max_format: 9999 } }, null, 2),
  };
  for (const [name, lines] of Object.entries(functions({ ...b, ...b.build }))) files[`data/opencraft/function/${id}/${name}.mcfunction`] = `${lines.join('\n')}\n`;
  return { id, files };
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const v of buf) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const body = [], dir = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), n = Buffer.from(name), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    body.push(h, n, z); dir.push(c, n);
    at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22), k = Object.keys(files).length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(k, 8); e.writeUInt16LE(k, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...body, d, e]);
}

export const FORMATS = ['datapack', 'litematic', 'schem'];
/** b is a stored build: { id, version, build }. */
export function exportBuild(b, format, { ground = false } = {}) {
  const flat = { ...b, ...b.build, build: b.build };
  if (format === 'schem') return schem(flat, ground);
  if (format === 'litematic') return litematic(flat, ground);
  if (format === 'datapack') return { name: fileName(b, 'zip'), data: zip(packFiles(b).files) };
  throw new Error(`Format must be one of: ${FORMATS.join(', ')}.`);
}

/** Put the data pack into a world folder. Never touches the world's own files. */
export function installToWorld(b, world) {
  if (!fs.existsSync(path.join(world, 'level.dat'))) throw new Error(`"${world}" is not a Minecraft Java world: it has no level.dat.`);
  const { id, files } = packFiles(b), root = path.join(world, 'datapacks', `opencraft-${id}`);
  for (const [name, text] of Object.entries(files)) { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
  return { folder: root, commands: ['/reload', `/function opencraft:${id}/build`], remove: `/function opencraft:${id}/remove` };
}
