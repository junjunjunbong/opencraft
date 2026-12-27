// The tools an AI uses to design builds. The MCP server and the built-in chat share this one list.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import * as store from './store.js';
import { HOME } from './home.js';
import { getPlayer, setPlayer, strangers } from './player.js';
import { materials, collect, itemData, isOther } from './items.js';
import { kindOf } from './steps.js';
import { plan, simulate, fit, mergeSwap, impossible } from './survival.js';
import { findItem } from './names.js';
import { catalog, suggest } from './blocks.js';
import { render, VIEWS } from './render.js';
import { exportBuild, installToWorld, FORMATS } from './export.js';
import { findSlots, slotSheets } from './slots.js';
import { decode, ruled, sideBySide, outlined, gridded, likeness } from './picture.js';
import { readWalls, planesOf, draft } from './walls.js';
import { solveCamera, solveSizes, orient, project, locate, flatten, surveyWalls, splitAtCorner, facingOf } from './camera.js';
import { fitBodies, seenOf, pickCamera } from './volumes.js';
import { chimneys, land, railings, openings, findDoor } from './around.js';
import { explore } from './explore.js';
import { inDaylight } from './light.js';

export const GUIDE = fs.readFileSync(new URL('./guide.md', import.meta.url), 'utf8');

/** Set by whoever runs the viewer, so results can point people to it. */
export const viewer = { url: process.env.OPENCRAFT_VIEWER || null };
const link = id => (viewer.url ? `${viewer.url}#${encodeURIComponent(id)}` : 'viewer not running');

const text = t => ({ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t) });
const image = buf => ({ type: 'image', data: buf.toString('base64'), mimeType: 'image/png' });
const list = (rows, n = 14) => rows.slice(0, n).map(r => `${r.count} ${r.name}`).join(', ') + (rows.length > n ? `, and ${rows.length - n} more` : '');
const building = b => materials(b, i => kindOf(b, i) === 'build');

/** What the design means for a survival player. Empty in creative mode. */
function survivalReport(b, player = getPlayer(), always = false) {
  if (player.mode !== 'survival' && !always) return [];
  const no = impossible(b), sim = simulate(b, player.items), p = plan(building(b), player.items), out = [];
  if (no.length) out.push(`Cannot be had in survival, replace these: ${list(no)}`);
  if (!Object.keys(player.items).length) out.push('Survival mode, but no resources are recorded. Ask what the player owns, or design from common materials.');
  else out.push(`Survival: with what they own the player can place ${sim.placed} of ${sim.total} blocks (${Math.floor(sim.share * 100)}%), crafting included.`);
  if (p.missing.length) out.push(`Still to collect: ${list(p.missing)}`);
  const silk = p.missing.filter(m => collect(m.name) === 'silk');
  if (silk.length) out.push(`Only with a Silk Touch tool: ${silk.map(m => m.name).join(', ')}`);
  if (p.missing.length && Object.keys(player.items).length) out.push('To close the gap: change the palette to materials they own, make it smaller, or call fit_to_resources.');
  return out;
}

function summary(b) {
  const { build } = b, w = build.warnings.map(x => `- ${x.text}${x.count > 1 ? ` (${x.count} places)` : ''}, e.g. at ${x.at[0].join(',')}`), per = build.partNames.map(() => 0);
  for (let i = 0; i < build.blocks.length; i++) if (build.blocks[i]) per[build.parts[i]]++;
  return [`${build.name}: id "${b.id}", version ${b.version}, ${build.size.join('x')} (x,y,z), lowest corner ${build.origin.join(',')}, ${build.count} blocks`,
    `Parts: ${build.partNames.map((n, i) => `${n} ${per[i]}`).join(', ')}`,
    w.length ? `Problems to fix:\n${w.join('\n')}` : 'No problems found by the checks.', ...survivalReport(build), `Viewer: ${link(b.id)}`].join('\n');
}

function shot(b, { view, from_layer, to_layer, parts, hide_landscape, zoom, focus, width, height }) {
  const { build } = b, [W, , L] = build.size, names = parts?.map(p => { const i = build.partNames.indexOf(p); if (i < 0) throw new Error(`No part "${p}". Parts: ${build.partNames.join(', ')}.`); return i; });
  const show = i => {
    const y = Math.floor(i / (W * L)) + build.origin[1], p = build.parts[i];
    return (to_layer === undefined || y <= to_layer) && (from_layer === undefined || y >= from_layer) && (!names || names.includes(p)) && !(hide_landscape && build.kinds[p] !== 'build');
  };
  return render(build, { view, show, zoom, focus: focus?.map((v, a) => v - build.origin[a] + 0.5), width, height });
}

// Pictures to rebuild from. The app fills this before a chat starts; other MCP clients name a file themselves.
export const session = { pictures: process.env.OPENCRAFT_PICTURES ? JSON.parse(process.env.OPENCRAFT_PICTURES) : [], cameras: {}, read: {}, found: {}, made: {}, used: null };
const opened = new Map();
export function picture(n = 1) {
  const f = session.pictures[n - 1];
  if (!f) throw new Error(session.pictures.length ? `There are ${session.pictures.length} pictures, numbered from 1.` : 'No picture is attached. Give the absolute path of a PNG or JPEG file as "path".');
  if (!opened.has(f)) opened.set(f, decode(fs.readFileSync(f)));
  return opened.get(f);
}
const buildOnly = b => i => kindOf(b, i) === 'build';
/** The build next to its picture and drawn over it, when the camera of the picture is known. */
function over(b, n, box, wide) {
  const img = picture(n), cam = session.cameras[n], show = buildOnly(b.build);
  return [text('Left: the picture. Right: the build from the same spot.'), image(sideBySide(img, b.build, cam, { box, w: wide ? 760 : 620 })), text('Pink: edges of the build drawn over the picture. They should lie on the edges in the picture. Fix the largest gap first.'), image(outlined(img, b.build, cam, { box, show, w: wide ? 1200 : 1000 }))];
}
/** Tell the AI in a number whether a change helped, and where to go back to when it did not. */
function judge(b, n) {
  const f = likeness(inDaylight(picture(n)), b.build, session.cameras[n], buildOnly(b.build)); if (!f) return 'The build cannot be seen from the spot of the picture. Check its position.';
  const now = Math.round(f.total * 100), before = Object.entries(store.match(b.id)).sort((x, y) => y[1] - x[1])[0], worse = before && before[1] > now + 1;
  store.match(b.id, b.version, now);
  // Models like to go on polishing. Each round costs a minute or more and hardly ever helps after the first.
  const next = !before && now < 80 ? 'That is not close yet. Compare the two pictures. When a body is wrong or missing, call create_build again with read_walls for that wall only, pointed at more exactly; otherwise put it right with one edit_build.'
    : !before && session.read[n] && !session.read[n].some(p => p.name === 'Door') ? 'That is close, but no door was found. If the picture shows one, add it with one edit_build: a new part with a door op, `at` its lower half, on the block layer and in the column of the rows above where you see it. Then finish.'
    : !before ? 'That is close, so finish now with your answer, and offer to furnish the inside or change things. Only when the pictures plainly show a wrong block or a missing part, put that right first in one edit_build: parts with new names lie on top of what is there, so there is no need to read the spec or to look again.'
    : worse ? `Version ${before[0]} matched better (${before[1]}), so this change made it worse. If you know why, one more edit with base_version ${before[0]}. Otherwise finish: the best version is kept.`
      : b.version >= 3 ? 'Finish now with your answer. Further rounds do not help.' : 'Finish now, unless a whole part of the building is still missing or in the wrong place.';
  return `Match with the picture: ${now} of 100 (colours ${Math.round(f.colour * 100)}, outline ${Math.round(f.outline * 100)}). ${next}`;
}
/** What a save returns: laid over the picture when there is one, otherwise a plain view. */
function result(b, view, from) {
  const n = from || session.used;
  if (n && session.pictures[n - 1]) {
    session.used = n;
    if (!store.reference(b.id)) store.reference(b.id, session.pictures[n - 1]);
    if (session.cameras[n]) { store.camera(b.id, session.cameras[n]); session.looks = 0; return [text(summary(b)), text(judge(b, n)), ...over(b, n)]; }
  }
  return [text(summary(b)), image(shot(b, { view }))];
}

const op = z.object({ type: z.string() }).passthrough();
const part = z.object({ name: z.string(), kind: z.enum(['build', 'landscape', 'terrain']).optional(), ops: z.array(op) });
const WALLS = z.array(z.object({ faces: z.enum(['front', 'side']), corners: z.array(z.array(z.number()).length(2)).length(2) })).max(8).optional();
const id = z.string().describe('Build id, from create_build or list_builds');
const version = z.number().int().optional().describe('Leave out for the newest version');
const READ = { readOnlyHint: true, openWorldHint: false }, WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

export const TOOLS = [
  { name: 'guide', annotations: READ, input: {},
    description: 'How to design a build: way of working, rebuilding from a screenshot, survival budgets, what makes a build look good, and every operation. Read it once before the first create_build.',
    run: () => [text(GUIDE)] },

  { name: 'get_player', annotations: READ, input: {},
    description: 'The player\'s mode (creative or survival) and, in survival, everything they own.',
    run: () => {
      const p = getPlayer(), odd = new Set(strangers(p)), rows = Object.entries(p.items).filter(([n]) => !odd.has(n) && !isOther(n)).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
      return [text([`Mode: ${p.mode}`, rows.length ? `Owns: ${list(rows, 200)}` : 'No resources recorded.', odd.size ? `Also owns items OpenCraft does not know: ${[...odd].join(', ')}` : ''].filter(Boolean).join('\n'))];
    } },

  { name: 'set_player', annotations: WRITE,
    description: 'Record the player\'s mode, or what they own, from their words or from a picture of an inventory or chest. Read stack counts exactly; a slot without a number holds 1.',
    input: { mode: z.enum(['creative', 'survival']).optional(), items: z.record(z.string(), z.number().int()).optional().describe('Item id to count, such as {"spruce_log": 128}'), add: z.boolean().optional().describe('Add to what is recorded instead of replacing it') },
    run: ({ mode, items, add }) => {
      const wrong = [], clean = {};
      for (const [k, n] of Object.entries(items || {})) { const f = findItem(k); if (f) clean[f] = (clean[f] || 0) + n; else wrong.push(k); }
      if (wrong.length) throw new Error(`Unknown items: ${wrong.map(w => `${w} (did you mean ${suggestItem(w)}?)`).join('; ')}. Nothing was saved.`);
      const p = setPlayer({ mode, items: items && clean, add, source: { type: 'ai' } });
      return [text(`Mode: ${p.mode}. ${Object.keys(p.items).length} kinds of items recorded.`)];
    } },

  { name: 'find_blocks', annotations: READ, input: { query: z.string() }, description: `Search the block list by words, for example "deepslate stairs".`,
    run: ({ query }) => {
      const words = query.toLowerCase().split(/[\s_]+/).filter(Boolean), hits = Object.keys(catalog().blocks).filter(n => words.every(w => n.includes(w)));
      return [text(hits.length ? hits.slice(0, 60).map(n => { const s = catalog().blocks[n].s.filter(x => x[0] !== 'waterlogged'); return n + (s.length ? `[${s.map(([k, v]) => `${k}=${v.join('|')}`).join(', ')}]` : ''); }).join('\n') : `Nothing matches. Closest: ${suggest(words.join('_'), 8).join(', ')}`)];
    } },

  { name: 'create_build', annotations: WRITE, description: 'Create a build from a spec (see guide). To rebuild a picture, give name, from_picture and read_walls: the tool measures the picture and saves the first version by itself. Returns a summary, problems, what a survival player can afford, and a picture to check.',
    input: { name: z.string(), seed: z.number().int().optional(), palette: z.record(z.string(), z.string()).optional(), components: z.record(z.string(), z.array(op)).optional(), parts: z.array(part).optional(),
      read_walls: WALLS.describe('Only with from_picture. Every flat piece of wall you see, also upper floors and wings: front (towards the south) or side, and two opposite corners as seen in the picture, lower one first. Roughly right is enough'),
      use_walls: z.boolean().optional().describe('Start from what measure_picture read. Not needed with read_walls'),
      from_picture: z.number().int().optional().describe('Number of the picture this build is made from, usually 1. Leave out for other builds') },
    run: async ({ from_picture, use_walls, read_walls, ...spec }) => {
      if (from_picture) picture(from_picture);
      let told = null;
      if (read_walls?.length) {
        const n = from_picture ||= 1, help = 'Nothing was saved. Point at one large front wall that is clearly seen, or call measure_picture with points.'; picture(n);
        if (session.found[n]?.length) { // more walls of a building that is known already
          delete session.read[n]; told = TOOLS.find(t => t.name === 'measure_picture').run({ picture: n, read_walls }).map(c => c.text || '').join('\n');
          if (!session.read[n]) throw new Error(`${told}\n${help}`);
        } else {
          const best = await explore(session.pictures[n - 1], read_walls).catch(e => { throw new Error(`${e.message}\n${help}`); });
          told = best.said; session.cameras[n] = best.camera; session.found[n] = best.found; session.read[n] = best.read; session.used = n;
        }
        use_walls = true;
      }
      const walls = use_walls && session.read[from_picture || session.used];
      if (use_walls && !walls) throw new Error('No walls were read yet. Call measure_picture with read_walls first.');
      const own = new Set((spec.parts || []).map(p => p.name));
      spec.parts = [...(walls || []).filter(p => !own.has(p.name)), ...(spec.parts || [])];
      if (!spec.parts.length) throw new Error('Give parts, or use_walls after measuring a picture.');
      // Pointing again after a poor first draft improves that build instead of starting another one.
      const n = from_picture || (walls && session.used), again = walls && session.made[n], b = store.save(spec, again && fs.existsSync(path.join(HOME, 'builds', again)) ? again : undefined); if (walls) session.made[n] = b.id;
      const saved = result(b, 'south-east', from_picture);
      return told ? [text(told), ...saved] : saved; } },

  { name: 'look_at_picture', annotations: READ, description: 'See an attached picture, whole or zoomed in, with a ruler in fractions of the whole picture. Zoom in to count blocks and to read exact positions for measure_picture.',
    input: { picture: z.number().int().min(1).optional().describe('Which picture, 1 if left out'), crop: z.array(z.number()).length(4).optional().describe('[left, top, right, bottom] in fractions, such as [0.4, 0.3, 0.6, 0.6]'), path: z.string().optional().describe('Absolute path of a PNG or JPEG file, when the picture was not attached in the app') },
    run: ({ picture: n, crop, path: file }) => {
      if (file) { if (!fs.existsSync(file)) throw new Error(`No file at ${file}`); if (!session.pictures.includes(file)) session.pictures.push(file); n = session.pictures.indexOf(file) + 1; }
      const img = picture(n), box = crop ? [Math.max(0, Math.min(crop[0], crop[2])), Math.max(0, Math.min(crop[1], crop[3])), Math.min(1, Math.max(crop[0], crop[2])), Math.min(1, Math.max(crop[1], crop[3]))] : [0, 0, 1, 1];
      if (box[2] - box[0] < 0.01 || box[3] - box[1] < 0.01) throw new Error('That crop is too small.');
      if (crop && (session.looks = (session.looks || 0) + 1) > 4) return [text('That is enough zooming. Rough corners are fine: the tool finds the exact spots. Call measure_picture now, and use its walls to read details block by block.')];
      return [text(`Picture ${n || 1}, ${img.w}x${img.h}. The ruler counts from 0 at the left and top to 1 at the right and bottom of the whole picture.`), image(ruled(img, box))];
    } },

  { name: 'read_inventory_picture', annotations: READ, description: 'For a screenshot of an inventory, chest or any other container: finds its slots and shows every occupied one enlarged and numbered. Use it before set_player, then record exactly what the slots show.',
    input: { picture: z.number().int().min(1).optional() },
    run: ({ picture: n }) => {
      const img = picture(n), slots = findSlots(img);
      if (!slots) return [text('No standard Minecraft slots were found, perhaps because of a resource pack, a photo of a screen, or another game version. Zoom in with look_at_picture and read the slots yourself.'), image(ruled(img))];
      const full = slots.filter(s => s.full).length, lines = Math.max(...slots.map(s => s.row)) + 1;
      return [text(`${slots.length} slots in ${lines} rows, ${full} of them occupied. Each occupied slot is shown enlarged under its number. The amount stands in its lower right corner; without one the slot holds 1. Identify every item, add up equal ones, and call set_player.`), ...slotSheets(img, slots).map(image)];
    } },

  { name: 'measure_picture', annotations: READ, description: 'Work out sizes from a picture. Give corners with your rough guess of their position in blocks and where they are seen: perspective tells the true sizes in whole blocks and where the camera stood. After that, "find" turns any spot in the picture into a block position on a wall or on the ground.',
    input: { picture: z.number().int().min(1).optional(),
      points: z.array(z.object({ at: z.array(z.number()).length(3).describe('[x, y, z] corner in space. A block at x 5 reaches from 5 to 6'), seen: z.array(z.number()).length(2).describe('[across, down] in fractions of the picture') })).max(24).optional().describe('8 to 12 corners on both visible sides and at different heights. Guess the numbers roughly; corners on the same line must share the same number'),
      fov: z.number().min(10).max(120).optional().describe('Vertical field of view if known. Minecraft uses 70 unless the player changed it'),
      read_walls: WALLS.describe('Every flat piece of wall you see, also upper floors, wings and gables: front (towards the south) or side, and two opposite corners as seen in the picture, lower one first. The tool finds how deep the wall stands and reads it block by block'),
      drop_walls: z.array(z.number().int().min(1)).optional().describe('Numbers of bodies that were read wrongly and should not be in the build'),
      walls: z.array(z.object({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional(), across: z.array(z.number()).length(2), up: z.array(z.number()).length(2) })).max(5).optional().describe('More planes to see straight on with the block grid: the plane (z, x or y), the range of the columns (across) and of the rows (up) in blocks'),
      find: z.array(z.object({ what: z.string().optional(), seen: z.array(z.number()).length(2), x: z.number().optional(), y: z.number().optional(), z: z.number().optional() })).max(40).optional().describe('Spots to locate, each with the plane it lies on: z for a south wall face, x for an east or west face, y for the ground or a flat top') },
    run: ({ picture: n = 1, points, fov, find, walls: ask, read_walls: pieces, drop_walls: drop }) => {
      const img = inDaylight(picture(n)), aspect = img.w / img.h, out = [], walls = [];
      let read = null;
      if (points?.length) {
        const pct = v => `${(v * 100).toFixed(1)}%`, look = fov ? orient(img, { fov }) : direction(img), sure = look && look.sure > 0.4 ? look : null;
        const plain = points.length >= 4 ? solveCamera(points, aspect, { fov: fov || sure?.fov }) : null, better = solveSizes(points, aspect, { fov, img, look: sure });
        const use = better && (sure || better.error < plain.error) ? better : plain, pts = use.points || points;
        if (!use) throw new Error('Give at least 5 corners, on two sides of the building and at different heights.');
        session.cameras[n] = use.cam; session.used = n; session.looks = 0;
        if (use === better) {
          out.push(sure ? 'Sizes measured from the block grid in the picture. Use these numbers from now on, also where they differ from your guess:' : 'Sizes that fit your points best:');
          for (const [a, l] of better.changes.entries()) out.push(`- ${'xyz'[a]}: ${l.map(([x, y]) => (x === y ? `${x} stays` : `${x} becomes ${y}`)).join(', ')}`);
          if (better.mirrored) out.push('Your z ran away from the viewer. It must grow towards the south front, so it is turned round above.');
          walls.push(...mainWalls(pts));
          if (sure && !pieces?.length) read = readFrom(img, use.cam, planesOf(pts), n);
          delete session.found[n];
        } else out.push(`Your sizes miss the picture by ${pct(plain.error)} of its height${plain.error < 0.008 ? ': good, keep them.' : '.'}`);
        const far = pts.map((p, i) => ({ p, off: use.off[i] })).filter(w => w.off > 0.02).sort((a, b) => b.off - a.off).slice(0, 3);
        for (const w of far) { const [u, v] = project(use.cam, w.p.at, aspect); out.push(`Check [${w.p.at.join(', ')}]: it should be seen at [${u.toFixed(3)}, ${v.toFixed(3)}], you pointed at [${w.p.seen.map(x => x.toFixed(3)).join(', ')}].`); }
        out.push('The camera is known now.');
        if (read) out.push(read);
        if (pieces?.length) walls.length = 0; // the letters say it all
      }
      let cam = session.cameras[n];
      if (drop?.length && session.found[n]) { session.found[n] = session.found[n].filter((_, i) => !drop.includes(i + 1)); if (!pieces?.length) { const t = session.found[n].length && readFrom(img, cam, session.found[n], n); out.push(t || 'No walls are left.'); } }
      if (pieces?.length) {
        const area = w => Math.abs((w.corners[0][0] - w.corners[1][0]) * (w.corners[0][1] - w.corners[1][1]));
        let look = direction(img); if (look?.sure > 0.4) look = facingOf(img, session.found[n]?.length ? { ...look, facing: cam.yaw } : look, session.found[n]?.length ? [] : pieces.filter(w => w.faces === 'front').map(w => w.corners));
        // Pieces that go round a corner are cut there. What was called a side at that place is known better now.
        if (look?.sure > 0.4) {
          const cut = pieces.map(w => w.faces === 'front' && splitAtCorner(img, look, w.corners)), sides = cut.filter(Boolean).map(c => c.side), mid = (c, k) => (c[0][k] + c[1][k]) / 2, over = (s, c) => Math.min(...s.map(q => q[1])) < mid(c, 1) && Math.max(...s.map(q => q[1])) > mid(c, 1) && Math.min(...s.map(q => q[0])) - 0.04 < mid(c, 0) && Math.max(...s.map(q => q[0])) + 0.04 > mid(c, 0);
          pieces = [...pieces.flatMap((w, i) => (cut[i] ? [{ faces: 'front', corners: cut[i].front }] : w.faces === 'side' && sides.some(s => over(s, w.corners)) ? [] : [w])), ...sides.map(corners => ({ faces: 'side', corners }))];
        }
        const fronts = pieces.filter(w => w.faces === 'front');
        let placed = false;
        // The largest front wall alone tells where the camera stood, more surely than any numbers somebody guessed.
        if (!session.found[n]?.length && look?.sure > 0.4 && fronts.length) {
          const c = pickCamera(img, look, [...fronts].sort((p, q) => area(q) - area(p))[0].corners, pieces, session.rank);
          if (c) { placed = true; cam = session.cameras[n] = c.cam; session.used = n; out.length = 0; out.push('Camera found from the front wall. Its lower left corner is x 0, y 1; the wall stands on z 0, with its blocks at z -1; y 0 is the ground. x grows to the right, z towards the viewer. Use these positions, not the ones you guessed.'); }
        }
        if (!cam) throw new Error('The camera is not known. Give points too, or a larger piece of a front wall.');
        const { walls: found, missing, cam: moved } = surveyWalls(img, cam, pieces, session.found[n], { fronts: 'loose', placed });
        cam = session.cameras[n] = moved;
        for (const i of missing) out.push(`No wall fits the corners ${JSON.stringify(pieces[i].corners)}. Check them.`);
        session.found[n] = found; session.looks = 0;
        const t = found.length && readFrom(img, cam, found, n); if (t) out.push(t); cam = session.cameras[n];
      }
      if (find?.length) {
        if (!cam) throw new Error('Give points first, so the camera is known.');
        for (const f of find) {
          const p = locate(cam, f.seen, f, aspect), name = f.what || `[${f.seen.join(', ')}]`;
          out.push(p ? `${name}: x ${p[0].toFixed(2)}, y ${p[1].toFixed(2)}, z ${p[2].toFixed(2)}` : `${name}: not on that plane`);
        }
      }
      const cut = [];
      for (const w of [...walls, ...(ask || [])].slice(0, 5)) {
        if (!cam) throw new Error('Give points first, so the camera is known.');
        const axis = ['z', 'x', 'y'].find(a => typeof w[a] === 'number'); if (!axis) throw new Error('Say which plane: z for a south or north wall, x for an east or west wall, y for the ground or a flat roof.');
        const across = [Math.floor(w.across[0]), Math.min(Math.ceil(w.across[1]), Math.floor(w.across[0]) + 26)], up = [Math.floor(w.up[0]), Math.min(Math.ceil(w.up[1]), Math.floor(w.up[0]) + 20)];
        cut.push(text(`Plane ${axis} = ${w[axis]} seen straight on, one cell per block. Columns are ${axis === 'x' ? 'z' : 'x'}, rows are ${axis === 'y' ? 'z' : 'y'}. Only what lies on this plane is true to the grid; things in front of or behind it are shifted.`), image(gridded(flatten(img, cam, axis, w[axis], across, up, 22), across, up)));
      }
      if (!out.length && !cut.length) throw new Error('Give points, find, walls, or several of them.');
      return [...(out.length ? [text(out.join('\n'))] : []), ...cut];
    } },

  { name: 'compare_picture', annotations: READ, description: 'Lay a build over the picture it is made from, whole or zoomed in, from the exact spot the picture was taken. Needs measure_picture first.',
    input: { id, picture: z.number().int().min(1).optional(), crop: z.array(z.number()).length(4).optional().describe('[left, top, right, bottom] in fractions of the picture') },
    run: ({ id: name, picture: n, crop }) => {
      const b = store.load(name), k = n || session.used || 1;
      if (!session.pictures.length && store.reference(name)) session.pictures.push(store.reference(name));
      session.cameras[k] ||= store.camera(name);
      if (!session.cameras[k]) throw new Error('The camera is not known yet. Call measure_picture with points first.');
      return over(b, k, crop, true);
    } },

  { name: 'edit_build', annotations: WRITE, description: 'Change a build and save it as a new version. Parts are matched by name: a known name is replaced, a new name is added.',
    input: { id, base_version: z.number().int().min(1).optional().describe('Start from this earlier version instead of the newest'), set_parts: z.array(part).optional(), remove_parts: z.array(z.string()).optional(), set_palette: z.record(z.string(), z.string()).optional(), set_components: z.record(z.string(), z.array(op)).optional(),
      order: z.array(z.string()).optional().describe('All part names in the new order'), name: z.string().optional(), seed: z.number().int().optional(),
      clear_swaps: z.boolean().optional().describe('Undo the material swaps made by fit_to_resources'), view: z.enum(Object.keys(VIEWS)).optional().describe('Angle of the returned picture') },
    run: a => {
      const old = store.load(a.id, a.base_version).spec, spec = structuredClone(old);
      for (const n of a.remove_parts || []) { const i = spec.parts.findIndex(p => p.name === n); if (i < 0) throw new Error(`No part "${n}". Parts: ${spec.parts.map(p => p.name).join(', ')}.`); spec.parts.splice(i, 1); }
      for (const p of a.set_parts || []) { const i = spec.parts.findIndex(q => q.name === p.name); i < 0 ? spec.parts.push(p) : (spec.parts[i] = { kind: spec.parts[i].kind, ...p }); }
      if (a.order) { const s = [...a.order].sort().join('|'); if (s !== spec.parts.map(p => p.name).sort().join('|')) throw new Error(`order must list exactly these parts: ${spec.parts.map(p => p.name).join(', ')}.`); spec.parts.sort((p, q) => a.order.indexOf(p.name) - a.order.indexOf(q.name)); }
      if (a.set_palette) spec.palette = { ...spec.palette, ...a.set_palette };
      if (a.set_components) spec.components = { ...spec.components, ...a.set_components };
      if (a.name) spec.name = a.name;
      if (a.seed !== undefined) spec.seed = a.seed;
      if (a.clear_swaps) delete spec.swap;
      if (JSON.stringify(spec) === JSON.stringify(a.base_version ? store.load(a.id).spec : old)) throw new Error('Nothing changed. Give set_parts, remove_parts, set_palette, set_components, order, name or seed.');
      return result(store.save(spec, a.id), a.view || 'south-east');
    } },

  { name: 'look', annotations: READ, description: 'Pictures of a build from any side, cut open, or close up. Use it to check your own work.',
    input: { id, version, views: z.array(z.union([z.enum(Object.keys(VIEWS)), z.array(z.number()).length(2)])).min(1).max(4).describe('Named angles, or [yaw, pitch] in degrees: yaw 0 looks at the south front, 90 at the east side'),
      from_layer: z.number().int().optional().describe('Lowest y to show, in spec coordinates'), to_layer: z.number().int().optional().describe('Highest y to show: cut the roof off to see inside'),
      parts: z.array(z.string()).optional(), hide_landscape: z.boolean().optional(), zoom: z.number().min(0.5).max(12).optional(), focus: z.array(z.number()).length(3).optional().describe('Spec position [x,y,z] to centre on, use with zoom') },
    run: ({ id: n, version: v, views, ...o }) => { const b = store.load(n, v), many = views.length > 1; return views.flatMap(view => [text(`From ${view}`), image(shot(b, { ...o, view, width: many ? 720 : 960, height: many ? 520 : 690 }))]); } },

  { name: 'read_layer', annotations: READ, description: 'One layer as a letter map with exact blocks, for checking positions.', input: { id, version, y: z.number().int().describe('Layer in spec coordinates') },
    run: ({ id: n, version: v, y }) => {
      const { build: b } = store.load(n, v), [W, H, L] = b.size, Y = y - b.origin[1];
      if (Y < 0 || Y >= H) throw new Error(`Layers go from ${b.origin[1]} to ${b.origin[1] + H - 1}.`);
      const keys = new Map(), abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', rows = [];
      for (let zz = 0; zz < L; zz++) { let r = ''; for (let x = 0; x < W; x++) { const k = b.blocks[(Y * L + zz) * W + x]; if (!k) { r += '.'; continue; } if (!keys.has(k)) keys.set(k, abc[keys.size] || '?'); r += keys.get(k); } rows.push(`${String(zz + b.origin[2]).padStart(4)} ${r}`); }
      return [text(`y ${y}, x starts at ${b.origin[0]}, rows are z\n${rows.join('\n')}\n${[...keys].map(([k, c]) => `${c} ${b.palette[k]}`).join('\n')}`)];
    } },

  { name: 'list_builds', annotations: READ, input: {}, description: 'All saved builds, newest first.',
    run: () => { const l = store.list(); return [text(l.length ? l.map(b => `${b.id}: ${b.name}, version ${b.version}, ${link(b.id)}`).join('\n') : 'No builds yet.')]; } },

  { name: 'get_spec', annotations: READ, description: 'The full spec of a build, or only some parts of it. Read it before editing a build you did not just make.', input: { id, version, parts: z.array(z.string()).optional() },
    run: ({ id: n, version: v, parts }) => { const { spec } = store.load(n, v); return [text(JSON.stringify(parts ? { ...spec, parts: spec.parts.filter(p => parts.includes(p.name)) } : spec))]; } },

  { name: 'check_resources', annotations: READ, description: 'For survival: how much of a build the player can make from what they own, what to craft, and what is still missing.', input: { id, version },
    run: ({ id: n, version: v }) => {
      const { build: b } = store.load(n, v), player = getPlayer(), p = plan(building(b), player.items);
      return [text([`Needs: ${list(building(b), 60)}`, ...survivalReport(b, player, true), p.crafts.length ? `Craft in this order: ${p.crafts.map(c => `${c.count} ${c.item} (${c.how})`).join(', ')}` : '', p.fuel ? `Smelting takes about ${p.fuel} coal or charcoal.` : ''].filter(Boolean).join('\n'))];
    } },

  { name: 'fit_to_resources', annotations: WRITE, description: 'Swap the materials a survival player lacks for the closest-looking ones they can cover, and save a new version. The shape stays the same.', input: { id },
    run: ({ id: n }) => {
      const { b, changes, before, after } = fitBuild(n);
      if (!b) return [text('Nothing they own would cover more of this build. Make it smaller, or tell the player what to collect.')];
      return [text([`Covered before: ${Math.floor(before * 100)}%, now: ${Math.floor(after * 100)}%.`, ...changes.map(c => `- ${c.from.join(', ')} became ${c.to.join(', ')} (${c.blocks} blocks)`), summary(b)].join('\n')), image(shot(b, { view: 'south-east' }))];
    } },

  { name: 'export_build', annotations: WRITE, description: 'Write a file for the game: datapack (no mods needed), litematic (Litematica hologram, best for survival) or schem (WorldEdit).',
    input: { id, version, format: z.enum(FORMATS), with_ground: z.boolean().optional().describe('Include the land. Data packs always offer both') },
    run: ({ id: n, version: v, format, with_ground }) => {
      const out = exportBuild(store.load(n, v), format, { ground: with_ground }), dir = path.join(HOME, 'exports'), f = path.join(dir, out.name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(f, out.data);
      const how = { datapack: 'Put the zip in the world\'s datapacks folder, run /reload, then /function opencraft:… (Tab completes the name).', litematic: 'Put it in .minecraft/schematics and load it from the Litematica menu.', schem: 'Put it in config/worldedit/schematics, then //schem load and //paste.' }[format];
      return [text(`Saved ${f}\n${how}`)];
    } },

  { name: 'place_in_world', annotations: { ...WRITE, idempotentHint: true }, description: 'Install a build into a Minecraft Java world as a data pack. It adds one folder under datapacks and changes nothing else. The player then runs the returned commands (cheats on). The build command first clears the space it needs, so tell the player to stand somewhere empty. Only use a world the person named.',
    input: { id, version, world: z.string().describe('Absolute path of the world folder, the one with level.dat') },
    run: ({ id: n, version: v, world }) => {
      const r = installToWorld(store.load(n, v), world);
      return [text(`Installed in ${r.folder}\nIn the game, stand in front of the spot facing north and run:\n${r.commands.join('\n')}\nIt replaces everything in the space the building fills. This removes it again, but does not bring back what was there before: ${r.remove}`)];
    } },
];

const suggestItem = w => { const q = w.replace(/^minecraft:/, '').toLowerCase(), words = q.split('_'); return itemData().items.map(i => [i, words.filter(x => i.split('_').includes(x)).length * 10 - Math.abs(i.length - q.length)]).sort((a, b) => b[1] - a[1])[0][0]; };

/** Used by the fit_to_resources tool and by the button in the viewer. */
export function fitBuild(n) {
  const old = store.load(n), { items } = getPlayer(), before = simulate(old.build, items).share, { swap, changes } = fit(old.build, items);
  if (!Object.keys(swap).length) return { b: null, changes: [], before, after: before };
  const b = store.save({ ...old.spec, swap: mergeSwap(old.spec.swap, swap) }, n);
  return { b, changes, before, after: simulate(b.build, items).share };
}

/** The direction of the camera, worked out once per picture. */
const looks = new WeakMap(), direction = img => { if (!looks.has(img)) looks.set(img, orient(img)); return looks.get(img); };
/** Read every wall the corners span, keep it for create_build, and show it as a map of letters. */
function readFrom(img, cam, walls, n, again = false) {
  const start = cam;
  delete session.read[n]; if (!walls.length) return null;
  // Every front wall becomes a body with a depth and a roof. A side wall that ends at one says how deep it is.
  const facing = walls.filter(w => w.axis === 'z' && cam.eye[2] > w.value), sides = walls.filter(w => !facing.includes(w)), used = new Set();
  const fronts = facing.map(f => { const s = sides.find(s => s.axis === 'x' && f.across.includes(s.value) && s.across[1] === f.value && s.up[0] < f.up[1] && s.up[1] > f.up[0]); if (s) used.add(s); return { ...f, depth: s && s.across[1] - s.across[0] }; });
  const fit = fronts.length ? fitBodies(img, cam, fronts) : null, rest = sides.filter(s => !used.has(s)), kept = fit ? facing.filter((_, i) => fit.keep[i]) : facing, retry = better => { session.cameras[n] = start; return readFrom(img, start, [...better, ...sides], n, true); };
  // With several tries going on, only the best one is worth finishing.
  if (session.bare) { session.finish = () => describe(img, n, { fit, cam, kept, rest, facing }); return describe(img, n, { fit, cam, kept, rest, facing, bare: true, retry: again ? null : retry }); }
  return describe(img, n, { fit, cam, kept, rest, facing, retry: again ? null : retry });
}
/** From fitted bodies to a draft with blocks, chimneys, openings, railings and land, and the words for it. bare: only the bodies. */
function describe(img, n, { fit, cam, kept, rest, facing, bare, retry }) {
  let bodies = [], roofs = [], list = rest, stage = null;
  if (fit) { ({ stage, cam } = fit); session.cameras[n] = cam; bodies = [...fit.bodies, ...(bare ? [] : chimneys(img, cam, fit.bodies))]; const seen = seenOf(stage, bodies); roofs = seen.roofs; list = [...seen.walls, ...rest]; }
  // The first body gives the numbers: its lower left front corner is x 0, y 1, and it stands on z 0.
  const first = session.found[n] && bodies[0], by = first ? { x: first.x[0], y: first.y[0] - 1, z: first.z[1] } : { x: 0, y: 0, z: 0 };
  const around = stage && !bare && land(stage, bodies, by);
  if (by.x || by.y || by.z) {
    cam = session.cameras[n] = { ...cam, eye: cam.eye.map((v, i) => v - by['xyz'[i]]) }; bodies = bodies.map(b => ({ ...b, ...Object.fromEntries(['x', 'y', 'z'].map(k => [k, b[k].map(v => v - by[k])])) }));
    list = list.map(w => { const o = by[w.axis === 'z' ? 'x' : 'z']; return { ...w, value: w.value - by[w.axis], across: w.across.map(v => v - o), up: w.up.map(v => v - by.y), eaves: w.eaves - by.y }; });
  }
  if (!list.length) return null;
  const reads = readWalls(list.map(w => ({ axis: w.axis, flat: { ...flatten(img, cam, w.axis, w.value, w.across, w.up, 16), mask: w.mask } }))); if (!reads) return null;
  // A wide roof on a narrow body can pass for a wide body. Then the ends of its wall show sky or grass: try again without them.
  if (retry) {
    let odd = false;
    const better = kept.map((f, b) => {
      const i = list.findIndex(w => w.body === b && w.axis === 'z'); if (i < 0) return f;
      const w = list[i], W = w.across[1] - w.across[0], rows = reads[i].rows.map((r, j) => [r, j]).filter(([, j]) => w.up[1] - 1 - j < w.eaves), bare = c => { const seen = rows.filter(([, j]) => w.mask[j * W + c]); return seen.length >= 2 && seen.filter(([r]) => !r[c]).length >= seen.length * 0.7; };
      let l = 0, r = 0; while (l < 3 && bare(l)) l++; while (r < 3 && bare(W - 1 - r)) r++;
      if (!(l + r) || W - l - r < 3) return f;
      odd = true; const x = w.across[0] + by.x; return { ...f, firm: true, across: [x + l, x + W - r], up: [...bodies[b].y].map(v => v + by.y), value: bodies[b].z[1] + by.z };
    });
    if (odd) return retry(better);
  }
  let d = draft(list, reads, cam.eye, bodies, roofs);
  if (bare) { const door = findDoor(img, cam, list, reads, bodies); session.trust = { door: door && door.at[1] === Math.min(...bodies.map(b => b.y[0])) }; }
  const ground = around ? [{ name: 'Land', kind: 'terrain', ops: around.ops }] : [], rails = bodies.length && !bare ? railings(img, cam, [...ground, ...d.parts], bodies, y => [...ground, ...draft(list, reads.map((r, i) => ({ ...r, rows: r.rows.map((row, j) => (list[i].body !== undefined && list[i].up[0] === y && list[i].up[1] - 1 - j === y ? row.map(() => null) : row)) })), cam.eye, bodies, roofs).parts]) : [];
  if (rails.length) {
    // What was read through a railing is not to be trusted.
    const bars = new Set(rails.flatMap(r => r.cells.map(c => c.join()))), behind = p => { const v = p.map((c, k) => c - cam.eye[k]), far = Math.hypot(...v); for (let t = far - 0.6; t > 0; t -= 0.2) if (bars.has(p.map((_, k) => Math.floor(cam.eye[k] + (v[k] * t) / far)).join())) return true; return false; };
    list.forEach((w, i) => reads[i].rows.forEach((r, j) => r.forEach((k, c) => { if (k && behind(w.axis === 'z' ? [w.across[0] + c + 0.5, w.up[1] - 0.5 - j, w.value] : [w.value, w.up[1] - 0.5 - j, w.across[0] + c + 0.5])) r[c] = null; })));
    d = draft(list, reads, cam.eye, bodies, roofs);
  }
  const railing = rails.length ? [{ name: 'Railing', ops: rails.flatMap(r => r.ops) }] : [], open = bare ? { doors: [], windows: [] } : openings(img, cam, [...ground, ...d.parts, ...railing], list, reads, bodies);
  if (open.windows.length) {
    // Small windows were read as some block. Named rightly they also go on round the back.
    const glass = new Map(open.windows.flatMap(p => p.at.map(c => [c.join(), p.block])));
    list.forEach((w, i) => { const deep = cam.eye['xyz'.indexOf(w.axis)] > w.value ? w.value - 1 : w.value; reads[i].rows.forEach((r, j) => r.forEach((k, c) => { const y = w.up[1] - 1 - j, p = w.across[0] + c, name = k && glass.get((w.axis === 'z' ? [p, y, deep] : [deep, y, p]).join()); if (name) r[c] = { ...k, name, sure: 1 }; })); });
    d = draft(list, reads, cam.eye, bodies, roofs);
  }
  d.parts.push(...railing, ...(open.doors.length ? [{ name: 'Door', ops: open.doors.map(p => ({ type: 'door', ...p })) }] : []));
  const to = ([p, q]) => `${p} to ${q - 1}`; session.read[n] = [...ground, ...d.parts];
  if (session.found[n]) session.found[n] = [...bodies.filter(b => !b.chimney).map((b, i) => ({ ...kept[i], value: b.z[1], across: [...b.x], up: [...b.y] })), ...list.filter(w => w.body === undefined)];
  const roof = b => ({ none: `closed on top with ${b.wall}`, flat: `flat roof of ${b.block} at y ${b.y[1]}`, hip: `hip roof of ${b.block}` }[b.roof.style] || `gable roof of ${b.block}, ridge along ${b.roof.style[6]}`) + (/gable|hip/.test(b.roof.style) ? ` from y ${b.y[1]}${b.roof.steep ? ', steep' : ''}` : '') + (b.roof.over ? `, overhang ${b.roof.over}` : '');
  const map = m => [`${m.axis === 'z' ? 'Front' : 'Side'}, block layer ${m.axis} ${m.at}, ${m.axis === 'x' ? 'z' : 'x'} from ${m.across[0]} to ${m.across[1] - 1}:`, ...m.rows.map((r, j) => `y ${String(m.up[1] - 1 - j).padStart(2)}  ${r}`)].join('\n');
  const lost = facing.length - kept.length;
  return [...(lost ? [`${lost} piece${lost > 1 ? 's' : ''} you pointed at did not turn out to be a wall.`] : []), `Read block by block (. hidden or nothing, ? unclear): ${Object.entries(d.key).map(([c, b]) => `${c} ${b}`).join(', ')}`,
    ...d.bodies.flatMap((b, i) => [b.chimney ? `Chimney: x ${to(b.x)}, z ${to(b.z)}, up to y ${b.y[1] - 1}, of ${b.wall}.` : `Body ${i + 1}: x ${to(b.x)}, y ${to(b.y)}, z ${to(b.z)}, walls of ${b.wall}, ${roof(b)}.`, ...(b.chimney ? [] : d.maps.filter(m => m.body === i).map(map))]), ...d.maps.filter(m => m.body === undefined).map(map),
    ...open.doors.map(p => `Door: ${p.block} at ${p.at.join(', ')}, facing ${p.facing}.`), ...rails.map(r => `Railing of ${r.block} at y ${r.y}, ${r.cells.length} blocks along the open edge.`), ...(around ? [`Land: ${around.base} at y 0${around.notes.length ? `, on it ${around.notes.map(p => `${p.name} (x ${p.x[0]} to ${p.x[1]}, z ${p.z[0]} to ${p.z[1]})`).join(', ')}` : ''}.`] : []),
    'Windows, foundation, beams and corner posts go on round the hidden sides.'].join('\n');
}
/** The largest front and side wall among measured corners, with some room around them. */
function mainWalls(points) {
  return ['z', 'x'].flatMap(axis => {
    const a = 'xyz'.indexOf(axis), b = 2 - a, all = [...new Set(points.map(p => p.at[a]))].map(v => { const on = points.filter(p => p.at[a] === v).map(p => p.at), c = on.map(p => p[b]), h = on.map(p => p[1]); return { v, n: on.length, across: [Math.min(...c), Math.max(...c)], up: [Math.min(...h), Math.max(...h)] }; });
    const best = all.filter(w => w.n >= 2 && Number.isInteger(w.v)).sort((x, y) => (y.across[1] - y.across[0]) * (y.up[1] - y.up[0]) - (x.across[1] - x.across[0]) * (x.up[1] - x.up[0]))[0];
    return best ? [{ [axis]: best.v, across: [best.across[0] - 2, best.across[1] + 2], up: [Math.max(0, best.up[0] - 1), Math.max(...points.map(p => p.at[1])) + 2] }] : [];
  });
}

/** Run a tool by name with unchecked arguments. Mistakes come back as text the AI can act on. */
export async function callTool(name, args) {
  if (!process.env.OPENCRAFT_TRACE) return run(name, args);
  // For tuning: everything a model asks for and is told, one line each.
  const t = Date.now(), r = await run(name, args);
  fs.appendFileSync(process.env.OPENCRAFT_TRACE, `${JSON.stringify({ at: new Date(t).toISOString().slice(11, 19), ms: Date.now() - t, name, args, error: !!r.isError, pictures: r.content.filter(c => c.type === 'image').length, text: r.content.filter(c => c.type === 'text').map(c => c.text).join('\n').slice(0, 3000) })}\n`);
  return r;
}
async function run(name, args) {
  const t = TOOLS.find(x => x.name === name);
  if (!t) return { isError: true, content: [text(`There is no tool "${name}". Tools: ${TOOLS.map(x => x.name).join(', ')}.`)] };
  const p = z.object(t.input).safeParse(args ?? {});
  if (!p.success) return { isError: true, content: [text(`Arguments for ${name} do not fit: ${p.error.issues.slice(0, 6).map(i => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`)] };
  try { return { content: await t.run(p.data) }; } catch (e) { return { isError: true, content: [text(e.message)] }; }
}

/** Tool input as plain JSON Schema, in the subset every provider accepts. */
export function schemaOf(t) {
  const tidy = s => {
    if (Array.isArray(s)) return s.map(tidy);
    if (!s || typeof s !== 'object') return s;
    const { $schema, propertyNames, ...rest } = s;
    if (rest.maximum === Number.MAX_SAFE_INTEGER) delete rest.maximum;
    if (rest.minimum === Number.MIN_SAFE_INTEGER) delete rest.minimum;
    return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, k === 'properties' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, tidy(b)])) : tidy(v)]));
  };
  return tidy(z.toJSONSchema(z.object(t.input), { io: 'input' }));
}
