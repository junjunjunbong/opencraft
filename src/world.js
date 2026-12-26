// Reads what a player owns from a Minecraft Java world. Worlds are only ever read, never written.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readNbt } from './nbt.js';

const home = os.homedir();
/** Folders where launchers keep single-player worlds. */
function saveFolders() {
  const mac = path.join(home, 'Library/Application Support'), win = process.env.APPDATA || path.join(home, 'AppData/Roaming'), lin = path.join(home, '.local/share');
  const base = process.platform === 'darwin' ? mac : process.platform === 'win32' ? win : lin, out = [];
  out.push(process.platform === 'darwin' ? path.join(mac, 'minecraft/saves') : path.join(process.platform === 'win32' ? win : home, '.minecraft/saves'));
  // Launchers that give every pack its own folder.
  for (const [dir, sub] of [['PrismLauncher/instances', '.minecraft/saves'], ['PrismLauncher/instances', 'minecraft/saves'], ['MultiMC/instances', '.minecraft/saves'], ['ModrinthApp/profiles', 'saves'], ['com.modrinth.theseus/profiles', 'saves'], ['ATLauncher/instances', 'saves']]) {
    try { for (const i of fs.readdirSync(path.join(base, dir))) out.push(path.join(base, dir, i, sub)); } catch { /* not installed */ }
  }
  for (const cf of [path.join(home, 'Documents/curseforge/minecraft/Instances'), path.join(home, 'curseforge/minecraft/Instances')]) try { for (const i of fs.readdirSync(cf)) out.push(path.join(cf, i, 'saves')); } catch { /* not installed */ }
  return out;
}

const isWorld = dir => fs.existsSync(path.join(dir, 'level.dat'));
const id = s => String(s || '').replace(/^minecraft:/, '');

/** Worlds found on this computer, last played first. */
export function listWorlds() {
  const out = [];
  for (const dir of saveFolders()) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) {
      const w = path.join(dir, n);
      try { if (isWorld(w)) out.push({ path: w, name: level(w).LevelName || n, time: fs.statSync(path.join(w, 'level.dat')).mtimeMs }); } catch { /* unreadable world */ }
    }
  }
  return out.sort((a, b) => b.time - a.time).slice(0, 40);
}

const HEAVY = new Set(['block_states', 'Heightmaps', 'structures', 'biomes', 'PostProcessing', 'sections', 'Sections', 'BlockLight', 'SkyLight', 'Biomes', 'recipeBook', 'WorldGenSettings', 'DragonFight', 'GameRules']);
const level = world => readNbt(fs.readFileSync(path.join(world, 'level.dat')), HEAVY).Data || {};

/** Four numbers to the text form used in file names. */
const uuid = a => { const h = a.map(v => (v >>> 0).toString(16).padStart(8, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };

function player(world, data) {
  // Since 26.1 player files live in players/data and level.dat only names the owner's file.
  const dirs = ['players/data', 'playerdata'].map(d => path.join(world, d)).filter(d => fs.existsSync(d));
  const open = f => readNbt(fs.readFileSync(f), new Set(['recipeBook', 'Attributes', 'attributes']));
  const own = data.singleplayer_uuid;
  if (own) { const name = `${Array.isArray(own) ? uuid(own) : own}.dat`; for (const d of dirs) if (fs.existsSync(path.join(d, name))) return open(path.join(d, name)); }
  if (data.Player) return data.Player;
  // A server world: take whoever played last.
  const files = dirs.flatMap(d => fs.readdirSync(d).filter(f => /^[0-9a-f-]{36}\.dat$/.test(f)).map(f => path.join(d, f))).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!files.length) throw new Error('This world has no player data yet. Join it once, then save and quit.');
  return open(files[0]);
}

/** Count one stack and everything packed inside it. Handles item data from before and after 1.20.5. */
function count(stack, out, depth = 0) {
  if (!stack?.id || depth > 4) return;
  const n = Number(stack.count ?? stack.Count ?? 1), name = id(stack.id);
  if (n > 0) out[name] = (out[name] || 0) + n;
  const c = stack.components || {};
  for (const e of c['minecraft:container'] || []) count(e.item, out, depth + 1);
  for (const e of c['minecraft:bundle_contents'] || []) count(e, out, depth + 1);
  for (const e of stack.tag?.BlockEntityTag?.Items || stack.tag?.Items || []) count(e, out, depth + 1);
}

/** Stacks as they lie in their slots, for showing an inventory the way the game does. */
const slots = list => (list || []).map(s => ({ slot: Number(s.Slot ?? s.slot ?? 0), item: id(s.id), count: Number(s.count ?? s.Count ?? 1) })).filter(s => s.item && s.count > 0);

const DIMS = { overworld: ['dimensions/minecraft/overworld/region', 'region'], the_nether: ['dimensions/minecraft/the_nether/region', 'DIM-1/region'], the_end: ['dimensions/minecraft/the_end/region', 'DIM1/region'] };
const STORES = /^(chest|trapped_chest|barrel|(\w+_)?shulker_box)$/;

/** Block entities of every chunk within reach of a point. */
function* chunks(world, dim, cx, cz, r) {
  const dir = (DIMS[dim] || [`dimensions/${dim}/region`]).map(d => path.join(world, d)).find(d => fs.existsSync(d));
  if (!dir) return;
  for (let rx = (cx - r) >> 5; rx <= (cx + r) >> 5; rx++) for (let rz = (cz - r) >> 5; rz <= (cz + r) >> 5; rz++) {
    const f = path.join(dir, `r.${rx}.${rz}.mca`);
    if (!fs.existsSync(f) || fs.statSync(f).size < 8192) continue;
    const fd = fs.openSync(f, 'r');
    try {
      const head = Buffer.alloc(4096);
      fs.readSync(fd, head, 0, 4096, 0);
      for (let i = 0; i < 1024; i++) {
        const x = rx * 32 + (i & 31), z = rz * 32 + (i >> 5), at = head.readUIntBE(i * 4, 3);
        if (!at || Math.abs(x - cx) > r || Math.abs(z - cz) > r) continue;
        const h = Buffer.alloc(5);
        if (fs.readSync(fd, h, 0, 5, at * 4096) < 5) continue;
        const size = h.readInt32BE(0) - 1, kind = h[4];
        if (size <= 0 || size > 64 * 1024 * 1024) continue;
        if (kind & 128) { const o = path.join(dir, `c.${x}.${z}.mcc`); if (fs.existsSync(o)) yield readNbt(fs.readFileSync(o), HEAVY); continue; }
        if (kind === 4) throw new Error('This world stores its chunks with LZ4, which OpenCraft cannot read yet. The inventory still works.');
        const body = Buffer.alloc(size);
        fs.readSync(fd, body, 0, size, at * 4096 + 5);
        yield readNbt(body, HEAVY);
      }
    } finally { fs.closeSync(fd); }
  }
}

/**
 * Everything the player carries, keeps in the ender chest, and stores in chests, barrels and shulker boxes nearby.
 * radius is in chunks around the player; 0 reads only what the player carries.
 */
export function readWorld(world, { radius = 6 } = {}) {
  if (!isWorld(world)) throw new Error(`"${world}" is not a Minecraft Java world: it has no level.dat.`);
  const data = level(world), p = player(world, data), carried = {}, ender = {}, stored = {}, notes = [], containers = [];
  for (const s of p.Inventory || []) count(s, carried);
  for (const s of Object.values(p.equipment || {})) count(s, carried);
  for (const s of p.EnderItems || []) count(s, ender);
  const hand = p.equipment?.offhand;
  containers.push({ kind: 'inventory', slots: [...slots(p.Inventory).filter(s => s.slot >= 0 && s.slot < 36), ...slots(p.Inventory).filter(s => s.slot === -106).map(s => ({ ...s, slot: 40 })), ...(hand ? slots([{ ...hand, Slot: 40 }]) : [])] });
  if (p.EnderItems?.length) containers.push({ kind: 'ender_chest', slots: slots(p.EnderItems) });
  const pos = (p.Pos || []).map(Number), dim = typeof p.Dimension === 'number' ? { 0: 'overworld', [-1]: 'the_nether', 1: 'the_end' }[p.Dimension] : id(p.Dimension || 'overworld');
  let boxes = 0;
  if (radius > 0 && pos.length === 3) {
    try {
      for (const c of chunks(world, dim, Math.floor(pos[0]) >> 4, Math.floor(pos[2]) >> 4, radius)) {
        for (const e of c.block_entities || c.Level?.TileEntities || []) {
          if (!STORES.test(id(e.id)) || !e.Items?.length) continue;
          boxes++;
          for (const s of e.Items) count(s, stored);
          containers.push({ kind: id(e.id).replace(/^trapped_|^\w+_(?=shulker)/, ''), at: [e.x, e.y, e.z].map(Number), slots: slots(e.Items) });
        }
      }
    } catch (e) { notes.push(e.message); }
  }
  const items = {};
  for (const m of [carried, ender, stored]) for (const [k, n] of Object.entries(m)) items[k] = (items[k] || 0) + n;
  const kinds = o => ({ kinds: Object.keys(o).length, count: Object.values(o).reduce((a, n) => a + n, 0) });
  return {
    name: data.LevelName || path.basename(world), version: data.Version?.Name || null, mode: { 0: 'survival', 1: 'creative' }[p.playerGameType ?? data.GameType] || null,
    items, carried: kinds(carried), ender: kinds(ender), stored: { ...kinds(stored), boxes }, position: pos.map(Math.floor), dimension: dim, notes, containers,
  };
}
