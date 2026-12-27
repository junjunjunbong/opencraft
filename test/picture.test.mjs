import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initCatalog } from '../src/blocks.js';
import { initItems } from '../src/items.js';
import { compile } from '../src/build.js';
import { render } from '../src/render.js';
import { decode, crop, ruled, subject, sideBySide, outlined, likeness } from '../src/picture.js';
import { orient, project, solveCamera, solveSizes, locate, findWall, flatten, cameraFromWall, surveyWalls, splitAtCorner, facingOf } from '../src/camera.js';
import { fitBodies, seenOf, pickCamera } from '../src/volumes.js';
import { readWalls, draft } from '../src/walls.js';
import jpeg from 'jpeg-js';
import { kindOf } from '../src/steps.js';
import { findSlots, slotSheets } from '../src/slots.js';
const data = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
initCatalog(data('blocks')); initItems(data('items'));
const build = compile(JSON.parse(fs.readFileSync(new URL('../examples/inn.json', import.meta.url))));
const corners = [[-8, 1, 6], [5, 1, 6], [-8, 9, 6], [5, 9, 6], [5, 9, -4], [5, 14, 1], [-1, 3, 5], [8, 13, 3]];
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} is not ${b}`);
const noise = n => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5) * 2 * n; }; };

test('the camera is found from a handful of points, even when they are pointed at loosely', () => {
  for (const cam of [{ eye: [14, 3.6, 24], yaw: 28, pitch: 2, fov: 70 }, { eye: [-18, 16, 20], yaw: -38, pitch: 24, fov: 70 }, { eye: [30, 9, 4], yaw: 82, pitch: 10, fov: 50 }]) for (const loose of [0, 0.004]) {
    const n = noise(loose), aspect = 16 / 9, pts = corners.map(at => { const [u, v] = project(cam, at, aspect); return { at, seen: [u + n(), v + n()] }; }), t = Date.now(), r = solveCamera(pts, aspect);
    assert.ok(r.error < 0.002 + loose * 1.5, `error ${r.error}`);
    near(r.cam.yaw, cam.yaw, loose ? 4 : 0.6, 'yaw'); near(r.cam.pitch, cam.pitch, loose ? 4 : 0.6, 'pitch');
    if (!loose) cam.eye.forEach((e, i) => near(r.cam.eye[i], e, 0.8, 'eye'));
    assert.ok(Date.now() - t < 1500, 'fast enough to call often');
  }
});
test('the direction of the camera follows from the pixels alone', () => {
  for (const cam of [{ eye: [17, 4.6, 27], yaw: 27, pitch: -3, fov: 70 }, { eye: [-18, 12, 20], yaw: -40, pitch: 18, fov: 85 }]) {
    const look = orient(decode(render(build, { camera: cam, width: 1280, height: 720 })));
    near((((look.yaw - cam.yaw) % 90) + 135) % 90 - 45, 0, 0.6, 'yaw'); near(look.pitch, cam.pitch, 0.5, 'pitch'); near(look.fov, cam.fov, 2, 'field of view');
  }
});
test('guesses a quarter off, pointed at loosely, turn into the true sizes', () => {
  const { spec, camera } = JSON.parse(fs.readFileSync(new URL('./pictures/modern.json', import.meta.url))), aspect = 16 / 9, img = decode(render(compile(spec), { camera, width: 1280, height: 720 })), look = orient(img), n = noise(0.007);
  const real = [[-7, 1, 5], [8, 1, 5], [-7, 1, -5], [-7, 6, 5], [8, 6, 5], [-7, 6, -5], [-4, 10, 4], [9, 10, 4], [-4, 10, -6], [-4, 11, 4], [9, 11, 4], [-4, 11, -6]];
  const wrong = { x: { [-7]: -7, [-4]: -5, 8: 4, 9: 5 }, y: { 1: 1, 6: 5, 10: 8, 11: 9 }, z: { [-6]: -3, [-5]: -2, 4: 4, 5: 5 } };
  const r = solveSizes(real.map(p => { const [u, v] = project(camera, p, aspect); return { at: [wrong.x[p[0]], wrong.y[p[1]], wrong.z[p[2]]], seen: [u + n() / aspect, v + n()] }; }), aspect, { img, look });
  const size = (l, a) => l.map(p => p[a] - l[0][a]);
  for (const a of [0, 1, 2]) assert.deepEqual(size(r.points.map(p => p.at), a), size(real, a), `axis ${'xyz'[a]}`);
});
test('a spot in the picture becomes a place on a wall', () => {
  const cam = { eye: [14, 3.6, 24], yaw: 28, pitch: 2, fov: 70 }, at = [1.5, 3, 5], [u, v] = project(cam, at, 1.5);
  locate(cam, [u, v], { z: 5 }, 1.5).forEach((x, i) => near(x, at[i], 1e-6, 'place'));
  assert.equal(locate(cam, [0.5, 0.05], { y: 1 }, 1.5), null, 'the sky is not on the ground');
});
test('the build drawn from the camera covers the same picture', () => {
  const cam = { eye: [16, 6, 26], yaw: 26, pitch: -8, fov: 70 }, w = 640, h = 400, a = decode(render(build, { camera: cam, width: w, height: h }));
  // A corner of the roof lands where the camera says it should: sky above, building below.
  const sky = at => { const [u, v] = project(cam, at, w / h), o = (Math.round(v * h) * w + Math.round(u * w)) * 3; return a.rgb[o + 2] - a.rgb[o] > 20; };
  assert.deepEqual([[8.5, 25, -0.5], [8.5, 18, -0.5], [-2, 11, 6], [-2, 17, 6]].map(sky), [true, false, false, true], 'tower and gable are where they belong');
  for (const png of [ruled(a), ruled(a, [0.3, 0.2, 0.6, 0.6]), sideBySide(a, build, cam), outlined(a, build, cam, { box: [0.3, 0.2, 0.7, 0.8] })]) assert.ok(decode(png).w > 500);
  const j = decode(jpeg.encode({ width: w, height: h, data: Buffer.from(Array.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : a.rgb[Math.floor(i / 4) * 3 + (i % 4)]))) }, 90).data);
  assert.deepEqual([j.w, j.h], [w, h]);
  assert.throws(() => decode(Buffer.from('GIF89a')), /PNG or JPEG/);
  assert.equal(crop(a, [0, 0, 0.5, 0.5], 200).w, 200);
});

/** The game's own window: light panel, grey slots with a dark upper and a white lower edge, here at interface scale s. */
function chest(s, filled) {
  const w = 300 * s, h = 190 * s, rgb = new Uint8Array(w * h * 3), put = (x, y, a, b, c) => { for (let j = y * s; j < (y + b) * s; j++) for (let i = x * s; i < (x + a) * s; i++) rgb.set(c, (j * w + i) * 3); };
  put(0, 0, 300, 190, [96, 140, 70]); put(60, 10, 176, 166, [198, 198, 198]);
  const grid = (y0, rows) => { for (let r = 0; r < rows; r++) for (let c = 0; c < 9; c++) { const x = 67 + c * 18, y = y0 + r * 18; put(x, y, 18, 18, [139, 139, 139]); put(x, y, 17, 1, [55, 55, 55]); put(x, y, 1, 17, [55, 55, 55]); put(x + 1, y + 17, 17, 1, [255, 255, 255]); put(x + 17, y + 1, 1, 17, [255, 255, 255]); } };
  grid(27, 3); grid(93, 3); grid(151, 1);
  filled.forEach(n => { const r = Math.floor(n / 9), y = r < 3 ? 27 + r * 18 : r < 6 ? 93 + (r - 3) * 18 : 151; put(67 + (n % 9) * 18 + 3, y + 3, 12, 12, [150, 90, 40]); });
  return { w, h, rgb };
}
test('slots of a screenshot are found at any interface scale', () => {
  for (const s of [1, 2, 3, 4]) {
    const slots = findSlots(chest(s, [0, 8, 30, 62]));
    assert.equal(slots.length, 63, `scale ${s}`);
    assert.deepEqual(slots.map((x, i) => (x.full ? i : -1)).filter(i => i >= 0), [0, 8, 30, 62]);
    assert.deepEqual([slots[0].x, slots[0].y, slots[0].size], [68 * s, 28 * s, 16 * s]);
    assert.equal(slotSheets(chest(s, [0, 8]), slots).length, 1);
  }
  assert.equal(findSlots(decode(render(build, { width: 640, height: 400 }))), null, 'a building has no slots');
});
test('the match number falls when a build gets worse', () => {
  const { spec, camera } = JSON.parse(fs.readFileSync(new URL('./pictures/modern.json', import.meta.url))), good = compile(spec), img = decode(render(good, { camera, width: 1280, height: 720 })), of = b => likeness(img, b, camera, i => kindOf(b, i) === 'build').total;
  const low = structuredClone(spec); low.parts[1].ops = low.parts[1].ops.slice(0, 7); const off = structuredClone(spec); off.palette = {}; off.swap = { white_concrete: 'red_concrete' };
  assert.ok(of(good) > 0.85, `${of(good)}`); assert.ok(of(compile(low)) < of(good) - 0.1); assert.ok(of(compile(off)) < of(good) - 0.05);
});
test('two loose corners are enough to find a wall and read its blocks', () => {
  const { spec, camera } = JSON.parse(fs.readFileSync(new URL('./pictures/modern.json', import.meta.url))), img = decode(render(compile(spec), { camera, width: 1280, height: 720 })), n = noise(0.004);
  const walls = [['z', 5, [-7, 1, 5], [8, 6, 5]], ['x', -7, [-7, 1, -5], [-7, 6, 5]], ['z', 3, [-3, 6, 3], [8, 10, 3]]].map(([axis, value, ...c]) => { const w = findWall(img, camera, axis, c.map(p => { const [u, v] = project(camera, p, 16 / 9); return [u + n() / 1.78, v + n()]; })); assert.equal(w.value, value, `${axis} ${value}`); return w; });
  assert.deepEqual([walls[0].across, walls[0].up, walls[2].across], [[-7, 8], [1, 6], [-3, 8]]);
  const d = draft(walls, readWalls(walls.map(w => ({ axis: w.axis, flat: flatten(img, camera, w.axis, w.value, w.across, w.up, 16) }))), camera.eye), b = compile({ name: 'x', parts: [{ name: 'w', ops: d.ops }] }), names = new Set(b.palette.map(p => p.split('[')[0]));
  for (const want of ['white_concrete', 'gray_concrete', 'dark_oak_planks']) assert.ok(names.has(want), `${want} in ${[...names]}`);
  assert.ok([...names].some(x => /blue_stained_glass|cyan_stained_glass/.test(x)));
  assert.throws(() => compile({ name: 'x', parts: [{ name: 'w', ops: [{ type: 'pattern', axis: 'z', at: 0, from: [0, 1], rows: ['AB'], key: { A: 'stone' } }] }] }), /no block for it/);
});
test('one wall pointed at roughly gives the camera, and walls settle each other', () => {
  const { spec, camera } = JSON.parse(fs.readFileSync(new URL('./pictures/modern.json', import.meta.url))), img = decode(render(compile(spec), { camera, width: 1280, height: 720 })), look = orient(img);
  const front = [[0.45, 0.595], [0.638, 0.412]]; // what a model really gave; the wall ends at 0.462, 0.616 and 0.666, 0.401
  const { cam } = cameraFromWall(img, look, front), d = cam.eye.map((x, i) => x - camera.eye[i]);
  near(cam.eye[2], camera.eye[2] - 5, 0.3, 'distance'); d.forEach(x => near(x, Math.round(x), 0.25, 'the block grid'));
  const { walls } = surveyWalls(img, cam, [{ faces: 'front', corners: front }, { faces: 'side', corners: [[0.45, 0.595], [0.365, 0.4]] }]), [f, s] = ['z', 'x'].map(a => walls.find(w => w.axis === a));
  assert.deepEqual([f.across[1] - f.across[0], s.across[1] - s.across[0]], [15, 10]);
  // Five blocks of wall. The railing on top is flush with it, so its row may be counted in; fitting whole bodies sorts that out later.
  assert.ok([5, 6].includes(f.up[1] - f.up[0]), `height ${f.up[1] - f.up[0]}`);
});
const scene = name => { const { spec, camera } = JSON.parse(fs.readFileSync(new URL(`./pictures/${name}.json`, import.meta.url))); return { spec, camera, img: decode(render(compile(spec), { camera, width: 1280, height: 720 })) }; };
test('a piece that goes round a corner is cut there, a flat one is left alone', () => {
  const { img } = scene('modern'), look = facingOf(img, orient(img), [[[0.39, 0.55], [0.64, 0.39]]]), cut = c => splitAtCorner(img, look, c); // corners a model really gave
  near(look.facing, -36, 0.5, 'direction');
  near(cut([[0.44, 0.4], [0.62, 0.28]]).front[0][0], 0.508, 0.006, 'upper floor'); near(cut([[0.39, 0.55], [0.64, 0.39]]).front[0][0], 0.462, 0.006, 'ground floor');
  assert.equal(cut([[0.51, 0.4], [0.64, 0.29]]), null);
});
test('depth and roof of every body come from the picture', () => {
  const f = scene('farmhouse'), m = scene('modern');
  const [house] = fitBodies(f.img, f.camera, [{ value: 5, across: [-5, 6], up: [1, 5] }]).bodies; // the eaves hide the top row
  assert.deepEqual([house.x, house.y, house.z, house.roof], [[-5, 6], [1, 6], [-4, 5], { style: 'gable-x', over: 1, steep: 0 }]);
  const { bodies: [ground, upper] } = fitBodies(m.img, m.camera, [{ value: 5, across: [-7, 8], up: [1, 6] }, { value: 3, across: [-3, 8], up: [6, 10] }]);
  assert.deepEqual([ground.x, ground.y, ground.z, ground.roof.style], [[-7, 8], [1, 6], [-5, 5], 'none']);
  assert.deepEqual([upper.x, upper.y, upper.z, upper.roof], [[-3, 8], [6, 10], [-5, 3], { style: 'flat', over: 1, steep: 0 }]);
});
test('from two roughly pointed fronts to a closed house with its roof', () => {
  const { img } = scene('farmhouse'), fronts = [[[0.385, 0.575], [0.525, 0.435]], [[0.54, 0.57], [0.625, 0.47]]], look = facingOf(img, orient(img), fronts), pieces = fronts.map(corners => ({ faces: 'front', corners }));
  const s = surveyWalls(img, pickCamera(img, look, fronts[0], pieces).cam, pieces, [], { fronts: 'loose' }), fit = fitBodies(img, s.cam, s.walls.filter(w => w.axis === 'z')), seen = seenOf(fit.stage, fit.bodies);
  const reads = readWalls(seen.walls.map(w => ({ axis: w.axis, flat: { ...flatten(img, s.cam, w.axis, w.value, w.across, w.up, 16), mask: w.mask } }))), d = draft(seen.walls, reads, s.cam.eye, fit.bodies, seen.roofs), [house, shed] = d.bodies;
  assert.deepEqual([house.x[1] - house.x[0], house.y[1] - house.y[0], house.z[1] - house.z[0], house.roof.style, house.block, house.wall], [11, 5, 9, 'gable-x', 'brick', 'birch_planks']);
  assert.equal(shed.wall, 'spruce_planks');
  assert.ok(compile({ name: 'x', parts: [{ name: 'w', ops: d.ops }] }).count > 300);
});
