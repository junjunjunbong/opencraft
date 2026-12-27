#!/usr/bin/env node
// Local web server for the viewer. Listens on this computer only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ROOT, events } from './home.js';
import * as store from './store.js';
import { getPlayer, setPlayer, strangers } from './player.js';
import { listWorlds } from './world.js';
import { link, unlink, sync, relink } from './link.js';
import { exportBuild, installToWorld } from './export.js';
import { fitBuild, viewer } from './tools.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const FILES = {
  '/': 'viewer/index.html', '/blocks.json': 'data/blocks.json', '/items.json': 'data/items.json',
  '/three/three.module.js': 'node_modules/three/build/three.module.js', '/three/three.core.js': 'node_modules/three/build/three.core.js',
  '/three/OrbitControls.js': 'node_modules/three/examples/jsm/controls/OrbitControls.js',
};
for (const f of fs.readdirSync(path.join(ROOT, 'viewer'))) if (/\.(js|css)$/.test(f)) FILES[`/${f}`] = `viewer/${f}`;
// Only the modules the viewer needs. Everything else in src stays private to the server.
for (const f of ['blocks', 'build', 'mesh', 'textures', 'names', 'items', 'steps', 'survival']) FILES[`/src/${f}.js`] = `src/${f}.js`;
/** Packages may sit next to this one when it was installed as a dependency. */
const locate = f => { const own = path.join(ROOT, f); if (fs.existsSync(own) || !f.startsWith('node_modules/')) return own; return path.join(ROOT, '..', f.slice('node_modules/'.length)); };

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
/** Other websites must not reach this server through the visitor's browser. */
function fromHere(req) {
  const host = req.headers.host || '', { origin, 'sec-fetch-site': site } = req.headers;
  return LOCAL.test(host) && (!origin || origin === `http://${host}`) && (!site || site === 'same-origin' || site === 'none');
}

async function body(req) {
  let size = 0;
  const parts = [];
  for await (const c of req) { size += c.length; if (size > 90e6) throw new Error('too large'); parts.push(c); }
  return parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {};
}

const agent = () => import('./agent/job.js'), providers = () => import('./agent/providers.js');
const shown = p => ({ ...p, strangers: strangers(p) });

const GET = {
  '/api/builds': () => store.list(),
  '/api/player': () => shown(getPlayer()),
  '/api/worlds': () => listWorlds(),
  '/api/providers': async q => (await providers()).overview(q.has('fresh')),
  '/api/job': async () => (await agent()).current(),
  '/api/connect': () => ({ node: process.execPath, server: path.join(ROOT, 'src/server.js') }),
};
const POST = {
  '/api/player': b => { if (b.items) unlink(); return shown(setPlayer({ mode: b.mode, items: b.items, add: !!b.add, source: b.items ? { type: 'manual' } : undefined })); },
  '/api/player/world': b => { const w = link(String(b.path || ''), { near: b.near !== false, live: b.live !== false }); return { player: shown(getPlayer()), world: { ...w, items: undefined, containers: undefined } }; },
  '/api/player/sync': () => { sync(true); return shown(getPlayer()); },
  '/api/player/unlink': () => { unlink(); const p = getPlayer(); return shown(setPlayer({ items: p.items, source: { ...p.source, live: false }, containers: p.containers })); },
  '/api/providers': async b => { const p = await providers(); p.configure(b); return p.overview(); },
  '/api/job': async b => (await agent()).start(b),
  '/api/job/stop': async () => { (await agent()).stop(); return {}; },
};

export function handler() {
  // The page holds one inline script, the import map. Its hash lets the policy forbid every other inline script.
  const inline = /<script type="importmap">([\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(ROOT, 'viewer/index.html'), 'utf8'))?.[1] || '';
  const POLICY = `default-src 'self'; script-src 'self' 'sha256-${crypto.createHash('sha256').update(inline).digest('base64')}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;
  return async (req, res) => {
    const send = (code, data, type = 'application/json', extra = {}) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra }); res.end(data); };
    const json = (v, code = 200) => send(code, JSON.stringify(v ?? null));
    try {
      if (!LOCAL.test(req.headers.host || '')) return json({ error: 'local only' }, 403);
      const url = new URL(req.url, 'http://localhost'), p = decodeURIComponent(url.pathname), q = url.searchParams;
      if (req.method === 'GET' && FILES[p]) return send(200, fs.readFileSync(locate(FILES[p])), TYPES[path.extname(FILES[p])], p === '/' ? { 'Content-Security-Policy': POLICY } : {});
      if (!p.startsWith('/api/')) return json({ error: 'not found' }, 404);
      if (!fromHere(req)) return json({ error: 'local only' }, 403);
      const m = /^\/api\/builds\/([^/]+)(?:\/(reference|export|chat|fit|restore|place))?$/.exec(p), v = q.get('v') ? +q.get('v') : undefined;

      if (req.method === 'POST') {
        // A custom header cannot be sent across sites without asking first, and this server never says yes.
        if (req.headers['x-opencraft'] !== '1' || !/^application\/json/.test(req.headers['content-type'] || '')) return json({ error: 'local only' }, 403);
        const b = await body(req);
        if (POST[p]) return json(await POST[p](b));
        if (m?.[2] === 'fit') { const r = fitBuild(m[1]); return json({ version: r.b?.version ?? null, changes: r.changes, before: r.before, after: r.after }); }
        if (m?.[2] === 'place') {
          // Only the world the player chose to read from, never a path sent by the page.
          const w = getPlayer().source;
          if (w?.type !== 'world') return json({ error: 'Load your resources from a world first.' }, 400);
          return json(installToWorld(store.load(m[1], b.version ? +b.version : undefined), w.path));
        }
        if (m?.[2] === 'restore') return json({ version: store.save(store.load(m[1], +b.version).spec, m[1]).version });
        return json({ error: 'not found' }, 404);
      }
      if (req.method !== 'GET') return json({ error: 'not allowed' }, 405);

      if (GET[p]) return json(await GET[p](q));
      if (p === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(': hello\n\n');
        const on = e => res.write(`data: ${JSON.stringify(e)}\n\n`), beat = setInterval(() => res.write(': beat\n\n'), 25000);
        events.on('event', on);
        req.on('close', () => { events.off('event', on); clearInterval(beat); });
        return;
      }
      const models = /^\/api\/providers\/([a-z-]+)\/models$/.exec(p);
      if (models) return json(await (await providers()).listModels(models[1]));
      if (m) {
        if (m[2] === 'chat') return json((await agent()).chatOf(m[1]));
        const b = store.load(m[1], v);
        if (m[2] === 'reference') { const f = store.reference(b.id); return f ? send(200, fs.readFileSync(f), TYPES[path.extname(f)]) : json({ error: 'none' }, 404); }
        if (m[2] === 'export') { const out = exportBuild(b, q.get('format'), { ground: q.has('ground') }); return send(200, out.data, 'application/octet-stream', { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(out.name)}` }); }
        if (m[2]) return json({ error: 'not allowed' }, 405);
        const { blocks, parts, ...rest } = b.build;
        return json({ id: b.id, version: b.version, versions: b.versions, swapped: Object.keys(b.spec.swap || {}).length > 0, hasReference: !!store.reference(b.id), camera: store.camera(b.id), ...rest, blocks: Buffer.from(blocks.buffer).toString('base64'), parts: Buffer.from(parts.buffer).toString('base64') });
      }
      json({ error: 'not found' }, 404);
    } catch (e) { if (!res.headersSent) json({ error: e.message, code: e.code }, 400); else res.end(); }
  };
}

/** Start on the first free port from `port` up. */
export function serve(port = +(process.env.PORT || 4180)) {
  store.seed();
  const unwatch = store.watch();
  relink();
  return new Promise((ok, fail) => {
    const s = http.createServer(handler());
    let tries = 0;
    s.on('close', () => { unwatch(); unlink(); });
    s.on('error', e => (e.code === 'EADDRINUSE' && tries++ < 20 ? s.listen(++port, '127.0.0.1') : fail(e)));
    s.on('listening', () => { viewer.url = `http://localhost:${port}/`; ok({ server: s, url: viewer.url }); });
    s.listen(port, '127.0.0.1');
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve();
  console.log(`OpenCraft: ${url}`);
}
