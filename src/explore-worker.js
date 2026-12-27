// One try of explore.js: reads the walls it is given and says how much the bodies look like the picture. The best try is
// then asked for the rest. Saves nothing.
import { parentPort, workerData } from 'node:worker_threads';
import { TOOLS, session, picture } from './tools.js';
import { compile } from './build.js';
import { likeness } from './picture.js';
import { inDaylight } from './light.js';
import { kindOf } from './steps.js';

const guard = fn => (...a) => { try { fn(...a); } catch (e) { parentPort.postMessage({ error: e.message }); } };
let said = '', plain = '';
parentPort.once('message', guard(() => { const all = session.finish(); parentPort.postMessage({ camera: session.cameras[1], found: session.found[1], read: session.read[1], said: said.replace(plain, () => all) }); parentPort.close(); }));
guard(() => {
  Object.assign(session, { pictures: [workerData.file], bare: true, rank: workerData.rank });
  said = TOOLS.find(t => t.name === 'measure_picture').run({ picture: 1, read_walls: workerData.pieces }).map(c => c.text || '').join('\n');
  if (!session.read[1]) throw new Error(said);
  plain = said.slice(said.indexOf('Read block by block'));
  const build = compile({ name: 'try', seed: 1, parts: session.read[1] }), f = likeness(inDaylight(picture(1)), build, session.cameras[1], i => kindOf(build, i) === 'build');
  // A door is one block wide and two high. Seeing one stand on the ground is a good sign that the size of a block is right.
  // Whoever pointed at a wall did see one, so a try that lost it is worth less.
  const lost = workerData.pieces.filter(p => p.faces === 'front').length - (session.found[1] || []).filter(w => w.axis === 'z').length;
  parentPort.postMessage({ score: (f?.total || 0) + (session.trust?.door ? 0.05 : 0) - Math.max(0, lost) * 0.05 });
})();
