// Builds on disk: one folder per build, every version kept.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { initCatalog } from './blocks.js';
import { compile } from './build.js';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const HOME = process.env.OPENCRAFT_HOME || path.join(ROOT, 'builds');
initCatalog(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/blocks.json'))));

export const events = new EventEmitter();
const told = new Map();
/** Tell open viewers once about each new version. */
export function notify(id, version) { if ((told.get(id) || 0) < version) { told.set(id, version); events.emit('change', { id, version }); } }
/** Notice versions saved by another OpenCraft process. */
export function watch() {
  fs.mkdirSync(HOME, { recursive: true });
  try { fs.watch(HOME, { recursive: true }, (_, f) => { const m = /^([^/\\]+)[/\\]v(\d+)\.json$/.exec((f || '').normalize('NFC')); if (m) setTimeout(() => notify(m[1], +m[2]), 80); }).unref(); } catch { /* live updates from other processes are optional */ }
}
const cache = new Map();
const okId = id => /^[a-z0-9가-힣][a-z0-9가-힣-]{0,60}$/.test(id);
const dir = id => { if (!okId(String(id))) throw new Error(`"${id}" is not a build id.`); return path.join(HOME, id); };
const versions = id => fs.readdirSync(dir(id)).map(f => /^v(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);

export function list() {
  if (!fs.existsSync(HOME)) return [];
  return fs.readdirSync(HOME).map(n => n.normalize('NFC')).filter(okId).map(id => {
    try { const v = versions(id).at(-1), f = path.join(dir(id), `v${v}.json`); return { id, name: JSON.parse(fs.readFileSync(f)).name || id, version: v, time: fs.statSync(f).mtimeMs }; } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.time - a.time);
}

export function load(id, version) {
  if (!okId(String(id)) || !fs.existsSync(dir(id))) throw new Error(`No build "${id}". Builds: ${list().map(b => b.id).join(', ') || 'none yet'}.`);
  const all = versions(id), v = version ?? all.at(-1);
  if (!all.includes(v)) throw new Error(`"${id}" has no version ${v}. Versions: ${all.join(', ')}.`);
  const k = `${id}@${v}`;
  if (!cache.has(k)) {
    const spec = JSON.parse(fs.readFileSync(path.join(dir(id), `v${v}.json`)));
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    cache.set(k, { id, version: v, versions: all, spec, build: compile(spec) });
  }
  return { ...cache.get(k), versions: all };
}

export function save(spec, id) {
  const build = compile(spec); // refuse broken specs before anything is written
  if (!id) {
    const base = (spec.name || 'build').toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'build';
    id = base;
    for (let i = 2; fs.existsSync(path.join(HOME, id)); i++) id = `${base}-${i}`;
  }
  fs.mkdirSync(dir(id), { recursive: true });
  const v = (versions(id).at(-1) || 0) + 1;
  fs.writeFileSync(path.join(dir(id), `v${v}.json`), JSON.stringify(spec, null, 1), { flag: 'wx' });
  cache.set(`${id}@${v}`, { id, version: v, versions: versions(id), spec, build });
  notify(id, v);
  return load(id, v);
}

export function reference(id, file) {
  if (file) {
    const ext = path.extname(file).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) throw new Error('The reference picture must be a png, jpg or webp file.');
    fs.copyFileSync(file, path.join(dir(id), `reference${ext}`));
  }
  const f = fs.existsSync(dir(id)) && fs.readdirSync(dir(id)).find(n => n.startsWith('reference.'));
  return f ? path.join(dir(id), f) : null;
}
