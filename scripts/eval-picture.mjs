// How well does a model rebuild a building from one picture? The answer is known, so the result can be measured.
//   node scripts/eval-picture.mjs <scene> <provider> <output folder> [model]
// Scenes: farmhouse, modern (test/pictures) or inn (examples). Spends the usage of the chosen provider.
import fs from 'node:fs';
import path from 'node:path';
const [scene, provider, out, model] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
Object.assign(process.env, { OPENCRAFT_TRACE: path.resolve(out, 'trace.jsonl'), OPENCRAFT_HOME: path.resolve(out, 'home'), OPENCRAFT_NO_EXAMPLES: '1', OPENCRAFT_VIEWER: 'http://localhost:4180/' });
const { ROOT, events } = await import('../src/home.js');
const store = await import('../src/store.js');
const { compile } = await import('../src/build.js');
const { block } = await import('../src/blocks.js');
const { render, encodePng } = await import('../src/render.js');
const { decode, sideBySide, outlined } = await import('../src/picture.js');
const { configure } = await import('../src/agent/providers.js');
const { kindOf } = await import('../src/steps.js');
const { tileFor } = await import('../src/textures.js');
const job = await import('../src/agent/job.js');

const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f)));
const { spec, camera } = scene === 'inn' ? { spec: read('examples/inn.json'), camera: { eye: [17, 4.6, 27], yaw: 27, pitch: -3, fov: 70 } } : read(`test/pictures/${scene}.json`);
const truth = compile(spec), W = 1280, H = 720, png = render(truth, { camera, width: W, height: H });
fs.writeFileSync(path.join(out, 'picture.png'), png);

const log = l => { fs.appendFileSync(path.join(out, 'log.txt'), `${l}\n`); };
if (!fs.existsSync(path.join(out, 'home/builds'))) {
  configure({ id: provider, use: true, ...(model ? { model } : {}) });
  const t0 = Date.now(); let n = 0;
  const finished = new Promise(ok => events.on('event', e => { if (e.type !== 'job') return; for (; n < e.job.steps.length - 1; n++) { const s = e.job.steps[n]; log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${s.kind === 'do' ? `${s.tool} ${s.name || ''}` : `"${(s.text || s.code || '').trim().slice(0, 400)}"`}`); } if (e.job.state !== 'running') ok(e.job); }));
  await job.start({ text: 'Build exactly the building in this picture.', images: [{ type: 'image/png', data: png.toString('base64') }] });
  const j = await finished;
  log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${j.state} ${JSON.stringify(j.error)} ${(j.steps.at(-1)?.text || '').slice(0, 500)}`);
}
const id = store.list()[0]?.id;
if (!id) { console.log(JSON.stringify({ scene, provider, failed: true })); process.exit(1); }

// Score the last version against the truth, after moving it to where it fits best.
// Ground is y 0 in the true build and in every rebuild. Paths and pools that lie in it are not part of the building.
const cells = b => { const [w, , l] = b.size, m = new Map(); for (let i = 0; i < b.blocks.length; i++) if (b.blocks[i] && kindOf(b, i) === 'build' && Math.floor(i / (w * l)) + b.origin[1] > 0) m.set(`${i % w + b.origin[0]},${Math.floor(i / (w * l)) + b.origin[1]},${Math.floor(i / w) % l + b.origin[2]}`, b.palette[b.blocks[i]]); return m; };
/** Only what can be seen from outside counts: walls and roofs, not furniture. */
function shell(m) {
  const p = [...m.keys()].map(k => k.split(',').map(Number)), lo = [0, 1, 2].map(a => Math.min(...p.map(q => q[a])) - 1), hi = [0, 1, 2].map(a => Math.max(...p.map(q => q[a])) + 1), seen = new Set(), out = new Map(), queue = [lo];
  const solid = k => { const s = m.get(k); return s && (block(s).opaque || /glass|stairs|slab|pane|door|leaves/.test(s)); };
  while (queue.length) { const q = queue.pop(), k = q.join(); if (seen.has(k) || q.some((v, a) => v < lo[a] || v > hi[a])) continue; seen.add(k); if (m.has(k)) out.set(k, m.get(k)); if (solid(k)) continue; for (const [a, d] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const n = [...q]; n[a] += d; queue.push(n); } }
  return out;
}
const A = shell(cells(truth)), rgb = s => { const c = tileFor(block(s), 'side')[1]; return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); };
const size = m => [0, 1, 2].map(a => { const v = [...m.keys()].map(k => +k.split(',')[a]); return Math.max(...v) - Math.min(...v) + 1; }), mid = m => [0, 1, 2].map(a => { const v = [...m.keys()].map(k => +k.split(',')[a]); return a === 1 ? Math.min(...v) : Math.round((Math.max(...v) + Math.min(...v)) / 2); });
// The build knows from where it was seen, so it is judged as it stands. Without that, the best of four sides counts.
const seenFrom = store.camera(id), quarter = seenFrom ? (((camera.yaw - seenFrom.yaw) % 360) + 360) % 360 / 90 : null, facing = quarter !== null && Math.abs(quarter - Math.round(quarter)) < 0.1 ? Math.round(quarter) % 4 : null;
function score(b) {
  const B = shell(cells(b)), turn = t => ([x, y, z]) => { for (let i = 0; i < t; i++) [x, z] = [-z, x]; return [x, y, z]; };
  let best = { iou: -1 };
  for (let t = 0; t < 4; t++) {
    if (facing !== null && t !== facing) continue;
    const pts = [...B].map(([k, s]) => [turn(t)(k.split(',').map(Number)), s]), m = new Map(pts.map(([p]) => [p.join(), 1])), a = mid(A), c = mid(m);
    for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) for (let dy = -2; dy <= 2; dy++) {
      const d = [a[0] - c[0] + dx, a[1] - c[1] + dy, a[2] - c[2] + dz]; let hit = 0;
      for (const [p] of pts) if (A.has(`${p[0] + d[0]},${p[1] + d[1]},${p[2] + d[2]}`)) hit++;
      const iou = hit / (A.size + B.size - hit);
      if (iou > best.iou) best = { iou, t, d, hit };
    }
  }
  let colour = 0, n = 0, named = 0; const name = s => s.split('[')[0], glass = s => /glass/.test(s), same = (p, q) => name(p) === name(q) || (glass(p) && glass(q)), there = new Map();
  for (const [k, s] of B) { const p = turn(best.t)(k.split(',').map(Number)).map((v, i) => v + best.d[i]).join(); if (A.has(p)) { const [x, y] = [rgb(A.get(p)), rgb(s)]; colour += Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); n++; if (same(A.get(p), s)) named++; } there.set(p, s); }
  // Being in the right place says nothing about doors and windows, so they are counted on their own.
  const share = what => { const l = [...A].filter(([, s]) => what.test(name(s))); return `${l.filter(([k, s]) => there.has(k) && same(s, there.get(k))).length}/${l.length}`; };
  // Look at the result from the true camera: turn and move the camera instead of the build.
  let [ex, ey, ez] = camera.eye.map((v, i) => v - best.d[i]); ex -= best.t % 2 ? 0 : 0;
  for (let i = 0; i < best.t; i++) [ex, ez] = [ez, 1 - ex];
  const cam = { ...camera, eye: [ex, ey, ez], yaw: camera.yaw + 90 * best.t }, show = q => i => kindOf(q, i) === 'build', f = (q, c) => render(q, { camera: c, width: 640, height: 360, show: show(q), raw: true }).face, fa = f(truth, camera), fb = f(b, cam);
  let and = 0, or = 0; for (let i = 0; i < fa.length; i++) { and += fa[i] && fb[i] ? 1 : 0; or += fa[i] || fb[i] ? 1 : 0; }
  return { shape: best.iou, outline: and / or, colour: colour / Math.max(1, n), named: named / Math.max(1, n), doors: share(/_door$/), panes: share(/glass/), cam };
}
const versions = store.load(id).versions, r = versions.map(v => ({ v, ...score(store.load(id, v).build) })), last = r.at(-1), b = store.load(id).build, img = decode(png);
fs.writeFileSync(path.join(out, 'side.png'), sideBySide(img, b, last.cam)); fs.writeFileSync(path.join(out, 'outline.png'), outlined(img, b, last.cam, { show: i => kindOf(b, i) === 'build' })); fs.writeFileSync(path.join(out, 'free.png'), render(b, { view: 'south-east' }));
const pct = x => `${(x * 100).toFixed(0)}%`;
console.log(JSON.stringify({ scene, provider, model: model || null, size: { picture: size(A).join('x'), built: size(shell(cells(b))).join('x') }, versions: r.map(x => `v${x.v} shape ${pct(x.shape)} outline ${pct(x.outline)} colour ${x.colour.toFixed(0)} right block ${pct(x.named)} door halves ${x.doors} window blocks ${x.panes}`) }, null, 1));
process.exit(0);
