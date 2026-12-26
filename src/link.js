// Keeps the player's resources in step with a world. The game saves every few minutes and whenever it is paused,
// so pressing Esc in the game is enough to bring OpenCraft up to date.
import fs from 'node:fs';
import path from 'node:path';
import { getPlayer, setPlayer } from './player.js';
import { readWorld } from './world.js';

const SAVED = /(^|[/\\])(level\.dat|playerdata[/\\][^/\\]+\.dat|players[/\\]data[/\\][^/\\]+\.dat|region[/\\][^/\\]+\.mca)$/;
let watcher = null, timer = null, tries = 0;

const read = s => readWorld(s.path, { radius: s.near === false ? 0 : 6 });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Read the linked world again. Quiet when the game is in the middle of writing: it tries once more a moment later. */
export function sync(loud) {
  const p = getPlayer(), s = p.source;
  if (s?.type !== 'world') { if (loud) throw new Error('No world is linked.'); return; }
  try {
    const w = read(s);
    tries = 0;
    if (loud || !same(w.items, p.items) || !same(w.containers, p.containers)) setPlayer({ items: w.items, containers: w.containers, source: { ...s, name: w.name, time: Date.now() } });
  } catch (e) {
    if (loud) throw e;
    if (tries++ < 3) later(2500);
  }
}
const later = ms => { clearTimeout(timer); timer = setTimeout(() => sync(), ms); timer.unref?.(); };

function watch(world) {
  watcher?.close();
  watcher = null;
  try { watcher = fs.watch(world, { recursive: true }, (_, f) => { if (SAVED.test(f || '')) { tries = 0; later(700); } }); watcher.on('error', () => {}); watcher.unref(); } catch { /* the button still works */ }
}

/** Take the resources from a world, and keep them up to date unless live is false. */
export function link(world, { near = true, live = true } = {}) {
  const w = readWorld(world, { radius: near ? 6 : 0 });
  setPlayer({ mode: 'survival', items: w.items, containers: w.containers, source: { type: 'world', name: w.name, path: path.resolve(world), near, live, time: Date.now() } });
  if (live) watch(world); else unlink();
  return w;
}
export function unlink() { watcher?.close(); watcher = null; clearTimeout(timer); }
/** After a restart, go on where it stopped. */
export function relink() { const s = getPlayer().source; if (s?.type === 'world' && s.live && fs.existsSync(s.path)) { watch(s.path); later(200); } }
