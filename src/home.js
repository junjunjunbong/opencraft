// Where OpenCraft keeps a player's builds, resources and settings: ~/.opencraft, or OPENCRAFT_HOME.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const HOME = process.env.OPENCRAFT_HOME || path.join(os.homedir(), '.opencraft');
/** Everything an open viewer should hear about: { type: 'build' | 'player' | 'settings' | 'job', … } */
export const events = new EventEmitter();
events.setMaxListeners(0);

export function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(HOME, name), 'utf8')); } catch { return fallback; }
}
/** Written whole and then moved into place, readable by this user only. */
export function writeJson(name, value) {
  const f = path.join(HOME, name), t = `${f}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  fs.writeFileSync(t, JSON.stringify(value, null, 1), { mode: 0o600 });
  fs.renameSync(t, f);
}
