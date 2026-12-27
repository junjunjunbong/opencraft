// Builds on disk: one folder per build, every version kept.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, HOME, events } from './home.js';
import { initCatalog } from './blocks.js';
import { initItems } from './items.js';
import { compile } from './build.js';
import { tell } from './player.js';

const DIR = path.join(HOME, 'builds');
const data = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', `${f}.json`)));
initCatalog(data('blocks'));
initItems(data('items'));

const told = new Map(), cache = new Map();
/** Tell open viewers once about each new version. */
function notify(id, version) { if ((told.get(id) || 0) < version) { told.set(id, version); events.emit('event', { type: 'build', id, version }); } }

/** Notice what other OpenCraft processes save, such as the ones an AI tool starts. Returns a function that stops it. */
export function watch() {
  fs.mkdirSync(DIR, { recursive: true });
  try {
    const w = fs.watch(HOME, { recursive: true }, (_, f) => {
      const name = (f || '').normalize('NFC').replace(/\\/g, '/'), m = /^builds\/([^/]+)\/v(\d+)\.json$/.exec(name);
      if (m) setTimeout(() => notify(m[1], +m[2]), 80); else if (name === 'player.json') setTimeout(tell, 80);
    });
    w.on('error', () => {}).unref();
    return () => w.close();
  } catch { return () => {}; /* live updates from other processes are optional */ }
}

/** A first look for new players: the example builds, copied once. */
export function seed() {
  if (fs.existsSync(DIR) || process.env.OPENCRAFT_NO_EXAMPLES) return;
  for (const f of ['cottage', 'inn']) save(JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', `${f}.json`))));
}

const okId = id => /^[a-z0-9가-힣][a-z0-9가-힣-]{0,60}$/.test(id);
const dir = id => { if (!okId(String(id))) throw new Error(`"${id}" is not a build id.`); return path.join(DIR, id); };
const versions = id => fs.readdirSync(dir(id)).map(f => /^v(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);

export function list() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).map(n => n.normalize('NFC')).filter(okId).map(id => {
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
    cache.set(k, { id, version: v, spec, build: compile(spec) });
  }
  return { ...cache.get(k), versions: all };
}

export function save(spec, id) {
  const build = compile(spec); // refuse broken specs before anything is written
  if (!id) {
    const base = (spec.name || 'build').toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'build';
    id = base;
    for (let i = 2; fs.existsSync(path.join(DIR, id)); i++) id = `${base}-${i}`;
  }
  fs.mkdirSync(dir(id), { recursive: true });
  const v = (versions(id).at(-1) || 0) + 1;
  fs.writeFileSync(path.join(dir(id), `v${v}.json`), JSON.stringify(spec, null, 1), { flag: 'wx' });
  cache.set(`${id}@${v}`, { id, version: v, spec, build });
  notify(id, v);
  return load(id, v);
}

/** How well each version matched its picture, 0 to 100, as { version: number }. */
export function match(id, version, value) {
  const f = path.join(dir(id), 'match.json'), all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : {};
  if (value !== undefined) { all[version] = value; fs.writeFileSync(f, JSON.stringify(all)); }
  return all;
}

/** Where the picture a build was made from was taken, so the build can be laid over it. */
export function camera(id, cam) {
  const f = path.join(dir(id), 'camera.json');
  if (cam) fs.writeFileSync(f, JSON.stringify(cam));
  try { return JSON.parse(fs.readFileSync(f)); } catch { return null; }
}

const PICTURES = ['.png', '.jpg', '.jpeg', '.webp'];
/** The picture a build was made from. Give a file, or { data, ext }, to set it. */
export function reference(id, from) {
  if (from) {
    const ext = (typeof from === 'string' ? path.extname(from) : from.ext).toLowerCase();
    if (!PICTURES.includes(ext)) throw new Error('The reference picture must be a png, jpg or webp file.');
    for (const f of fs.readdirSync(dir(id))) if (f.startsWith('reference.')) fs.rmSync(path.join(dir(id), f));
    const to = path.join(dir(id), `reference${ext}`);
    if (typeof from === 'string') fs.copyFileSync(from, to); else fs.writeFileSync(to, from.data);
  }
  const f = fs.existsSync(dir(id)) && fs.readdirSync(dir(id)).find(n => n.startsWith('reference.'));
  return f ? path.join(dir(id), f) : null;
}
