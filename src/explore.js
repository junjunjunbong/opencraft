// Where exactly somebody points at a wall decides how well it is read, and nobody points exactly. So the same walls are
// read several times at once, each time pointed at a little differently and with another likely size of a block, and the reading that looks most like the picture
// is taken. Runs in threads of its own, so the app stays quick meanwhile.
import os from 'node:os';
import { Worker } from 'node:worker_threads';

const LIMIT = 150000;
// Which likely block size a try starts from: mostly the clearest one. Where none is given, a quick comparison decides.
const RANKS = [0, 1, 0, undefined, 0, 1, 0, 2];
/** The same corners, moved by up to about a hundredth and a half of the picture. The first try leaves them alone. */
function moved(pieces, k) {
  let s = k * 7919 + 3; const next = () => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5) * 0.03; }; next(); next();
  return k ? pieces.map(p => ({ ...p, corners: p.corners.map(c => c.map(v => Math.min(1, Math.max(0, v + next())))) })) : pieces;
}

/** Read walls in one picture file. Returns { camera, found, read, said } of the best try. at: how many run side by side. */
export async function explore(file, pieces, { tries = 8, at = Math.max(1, Math.min(tries, os.availableParallelism() - 2)) } = {}) {
  const workers = [], done = []; let error = null, limit = null, last = null, closed = false;
  try {
    await new Promise(ok => {
      const begun = Date.now(); let next = 0, open = tries;
      const start = () => {
        if (closed || next >= tries) return;
        const k = next++, w = workers[k] = new Worker(new URL('./explore-worker.js', import.meta.url), { workerData: { file, pieces: moved(pieces, k), rank: RANKS[k % RANKS.length] } }); let over = false;
        const end = m => {
          if (over) return; over = true; open--;
          if (m?.error) error ||= m.error; else if (m) done.push({ score: m.score, k });
          // Tries that got lost take longest, so once most are back the others get only a little more time.
          if (!open) ok(); else if (!last && done.length >= tries * 0.6) last = setTimeout(ok, (Date.now() - begun) * 0.35);
          start();
        };
        w.on('message', end); w.on('error', e => end({ error: e.message })); w.on('exit', () => end());
      };
      limit = setTimeout(ok, LIMIT); for (let i = 0; i < at; i++) start();
    });
    closed = true;
    const best = done.sort((a, b) => b.score - a.score || a.k - b.k)[0]; if (!best) throw new Error(error || 'Nothing could be read in time.');
    workers.forEach((w, k) => { if (k !== best.k) w.terminate(); });
    return await new Promise((ok, no) => { const w = workers[best.k]; w.on('message', m => (m.error ? no(new Error(m.error)) : ok(m))); w.on('error', no); w.on('exit', () => no(new Error('stopped'))); w.postMessage('finish'); });
  } finally { closed = true; clearTimeout(limit); clearTimeout(last); for (const w of workers) w.terminate(); }
}
