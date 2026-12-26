#!/usr/bin/env node
// Local web server for the 3D viewer. Listens on this computer only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const FILES = {
  '/': 'viewer/index.html', '/app.js': 'viewer/app.js', '/style.css': 'viewer/style.css', '/blocks.json': 'data/blocks.json',
  '/three/three.module.js': 'node_modules/three/build/three.module.js', '/three/three.core.js': 'node_modules/three/build/three.core.js',
  '/three/OrbitControls.js': 'node_modules/three/examples/jsm/controls/OrbitControls.js',
};
for (const f of ['blocks', 'build', 'mesh', 'textures', 'names']) FILES[`/src/${f}.js`] = `src/${f}.js`;

export function handler(exporter) {
  return async (req, res) => {
    const send = (code, body, type = 'application/json', extra = {}) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(body); };
    try {
      // Other websites must not reach this server through the visitor's browser.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return send(403, '{"error":"local only"}');
      const url = new URL(req.url, 'http://localhost'), p = decodeURIComponent(url.pathname);
      if (req.method !== 'GET') return send(405, '{"error":"read only"}');
      if (FILES[p]) return send(200, fs.readFileSync(path.join(store.ROOT, FILES[p])), TYPES[path.extname(FILES[p])]);
      if (p === '/api/builds') return send(200, JSON.stringify(store.list()));
      if (p === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(': hello\n\n');
        const on = e => res.write(`data: ${JSON.stringify(e)}\n\n`), beat = setInterval(() => res.write(': beat\n\n'), 25000);
        store.events.on('change', on);
        req.on('close', () => { store.events.off('change', on); clearInterval(beat); });
        return;
      }
      const m = /^\/api\/builds\/([^/]+)(?:\/(reference|export))?$/.exec(p);
      if (m) {
        const v = url.searchParams.get('v'), b = store.load(m[1], v ? +v : undefined);
        if (m[2] === 'reference') { const f = store.reference(b.id); return f ? send(200, fs.readFileSync(f), TYPES[path.extname(f)]) : send(404, '{}'); }
        if (m[2] === 'export') {
          if (!exporter) return send(501, '{"error":"no exporter"}');
          const out = exporter(b, url.searchParams.get('format'));
          return send(200, out.data, 'application/octet-stream', { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(out.name)}` });
        }
        const { blocks, parts, ...rest } = b.build;
        return send(200, JSON.stringify({ id: b.id, version: b.version, versions: b.versions, hasReference: !!store.reference(b.id), ...rest, blocks: Buffer.from(blocks.buffer).toString('base64'), parts: Buffer.from(parts.buffer).toString('base64') }));
      }
      send(404, '{"error":"not found"}');
    } catch (e) { send(400, JSON.stringify({ error: e.message })); }
  };
}

/** Start on the first free port from `port` up. */
export function serve(port = +(process.env.PORT || 4180), exporter) {
  store.watch();
  return new Promise((ok, fail) => {
    const s = http.createServer(handler(exporter));
    let tries = 0;
    s.on('error', e => (e.code === 'EADDRINUSE' && tries++ < 20 ? s.listen(++port, '127.0.0.1') : fail(e)));
    s.on('listening', () => ok({ server: s, url: `http://localhost:${port}/` }));
    s.listen(port, '127.0.0.1');
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const exporter = await import('./export.js').then(m => m.exportBuild).catch(() => null);
  const { url } = await serve(undefined, exporter);
  console.log(`OpenCraft viewer: ${url}`);
}
