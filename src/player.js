// The player's game mode and what they own. Shared by the viewer and every connected AI.
import { events, readJson, writeJson } from './home.js';
import { isItem, isOther } from './items.js';

export const MODES = ['creative', 'survival'];
const EMPTY = { mode: 'creative', items: {}, source: null, containers: null, updated: 0 };
let seen = -1;

export function getPlayer() { const p = { ...EMPTY, ...readJson('player.json', {}) }; if (!MODES.includes(p.mode)) p.mode = 'creative'; return p; }

/** items replaces the whole stock, or is added to it with { add: true }. A count of 0 removes an item. */
export function setPlayer({ mode, items, add, source, containers } = {}) {
  const p = getPlayer();
  if (mode !== undefined) { if (!MODES.includes(mode)) throw new Error(`mode must be creative or survival, got "${mode}"`); p.mode = mode; }
  if (items) {
    const next = add ? { ...p.items } : {};
    for (const [k, v] of Object.entries(items)) {
      const n = Math.floor(Number(v)), name = k.replace(/^minecraft:/, '');
      if (!/^[a-z0-9_]{1,80}$/.test(name) || !Number.isFinite(n) || Math.abs(n) > 1e8) throw new Error(`Cannot store ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
      const total = (add ? next[name] || 0 : 0) + n;
      if (total > 0) next[name] = total; else delete next[name];
    }
    p.items = next;
    p.source = source || { type: 'manual' };
    p.containers = containers || null; // real slots, known only when they were read from a world
  }
  p.updated = Math.max(Date.now(), p.updated + 1);
  writeJson('player.json', p);
  tell();
  return p;
}
/** Tell viewers once per change, whichever process made it. */
export function tell() { const p = getPlayer(); if (p.updated !== seen) { seen = p.updated; events.emit('event', { type: 'player' }); } }
/** Items this version of OpenCraft does not know, such as ones from newer game versions. */
export const strangers = p => Object.keys(p.items).filter(n => !isItem(n) && !isOther(n));
