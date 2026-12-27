// One try of explore.js: reads the walls it is given and says how much the bodies look like the picture. The best try is
// then asked for the rest. Saves nothing.
import { parentPort, workerData } from 'node:worker_threads';
import { TOOLS, session, picture } from './tools.js';
import { compile } from './build.js';
import { likeness } from './picture.js';
import { kindOf } from './steps.js';

const guard = fn => (...a) => { try { fn(...a); } catch (e) { parentPort.postMessage({ error: e.message }); } };
let said = '', plain = '';
parentPort.once('message', guard(() => { const all = session.finish(); parentPort.postMessage({ camera: session.cameras[1], found: session.found[1], read: session.read[1], said: said.replace(plain, () => all) }); parentPort.close(); }));
guard(() => {
  Object.assign(session, { pictures: [workerData.file], bare: true, second: workerData.second });
  said = TOOLS.find(t => t.name === 'measure_picture').run({ picture: 1, read_walls: workerData.pieces }).map(c => c.text || '').join('\n');
  if (!session.read[1]) throw new Error(said);
  plain = said.slice(said.indexOf('Read block by block'));
  const build = compile({ name: 'try', seed: 1, parts: session.read[1] }), f = likeness(picture(1), build, session.cameras[1], i => kindOf(build, i) === 'build');
  parentPort.postMessage({ score: f?.total || 0 });
})();
