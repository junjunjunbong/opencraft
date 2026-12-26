import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initCatalog } from '../src/blocks.js';
import { initItems } from '../src/items.js';
import { compile } from '../src/build.js';
import { render } from '../src/render.js';
import { decode, crop, ruled, project, solveCamera, betterProportions, locate, sideBySide, outlined } from '../src/picture.js';
import jpeg from 'jpeg-js';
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
test('wrong proportions are noticed and named', () => {
  const cam = { eye: [14, 5, 24], yaw: 28, pitch: 4, fov: 70 }, aspect = 1.6, pts = corners.map(at => ({ at: [at[0] * 0.8, at[1], at[2]], seen: project(cam, at, aspect).slice(0, 2) })), r = solveCamera(pts, aspect), hint = betterProportions(pts, aspect, r);
  assert.ok(r.error > 0.004, `error ${r.error}`);
  assert.equal(hint[0]?.axis, 'x');
  near(hint[0].scale, 1.25, 0.1, 'scale');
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
