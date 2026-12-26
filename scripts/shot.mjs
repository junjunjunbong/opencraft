// node scripts/shot.mjs spec.json out.png [view] [maxLayer]
import fs from 'node:fs';
import { initCatalog } from '../src/blocks.js';
import { compile } from '../src/build.js';
import { render } from '../src/render.js';
initCatalog(JSON.parse(fs.readFileSync(new URL('../data/blocks.json', import.meta.url))));
const [spec, out, view = 'south-east', max] = process.argv.slice(2);
const b = compile(JSON.parse(fs.readFileSync(spec))), t = Date.now(), [W, , L] = b.size;
const show = max === undefined ? undefined : i => Math.floor(i / (W * L)) + b.origin[1] <= +max;
fs.writeFileSync(out, render(b, { view: view.includes(',') ? view.split(',').map(Number) : view, show, width: 1100, height: 780 }));
console.log(out, Date.now() - t + 'ms', JSON.stringify(b.warnings));
