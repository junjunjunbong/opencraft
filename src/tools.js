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
import { decode, ruled, solveCamera, betterProportions, project, locate, sideBySide, outlined } from './picture.js';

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
export const session = { pictures: process.env.OPENCRAFT_PICTURES ? JSON.parse(process.env.OPENCRAFT_PICTURES) : [], cameras: {}, used: null };
const opened = new Map();
function picture(n = 1) {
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
/** What a save returns: laid over the picture when there is one, otherwise a plain view. */
function result(b, view, from) {
  const n = from || session.used;
  if (n && session.pictures[n - 1]) {
    session.used = n;
    if (!store.reference(b.id)) store.reference(b.id, session.pictures[n - 1]);
    if (session.cameras[n]) { store.camera(b.id, session.cameras[n]); return [text(summary(b)), ...over(b, n)]; }
  }
  return [text(summary(b)), image(shot(b, { view }))];
}

const op = z.object({ type: z.string() }).passthrough();
const part = z.object({ name: z.string(), kind: z.enum(['build', 'landscape', 'terrain']).optional(), ops: z.array(op) });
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

  { name: 'create_build', annotations: WRITE, description: 'Create a build from a spec (see guide). Returns a summary, problems, what a survival player can afford, and a picture to check.',
    input: { name: z.string(), seed: z.number().int().optional(), palette: z.record(z.string(), z.string()).optional(), components: z.record(z.string(), z.array(op)).optional(), parts: z.array(part).min(1),
      from_picture: z.number().int().optional().describe('Number of the picture this build is made from, usually 1. Leave out for other builds') },
    run: ({ from_picture, ...spec }) => { if (from_picture) picture(from_picture); return result(store.save(spec), 'south-east', from_picture); } },

  { name: 'look_at_picture', annotations: READ, description: 'See an attached picture, whole or zoomed in, with a ruler in fractions of the whole picture. Zoom in to count blocks and to read exact positions for measure_picture.',
    input: { picture: z.number().int().min(1).optional().describe('Which picture, 1 if left out'), crop: z.array(z.number()).length(4).optional().describe('[left, top, right, bottom] in fractions, such as [0.4, 0.3, 0.6, 0.6]'), path: z.string().optional().describe('Absolute path of a PNG or JPEG file, when the picture was not attached in the app') },
    run: ({ picture: n, crop, path: file }) => {
      if (file) { if (!fs.existsSync(file)) throw new Error(`No file at ${file}`); if (!session.pictures.includes(file)) session.pictures.push(file); n = session.pictures.indexOf(file) + 1; }
      const img = picture(n), box = crop ? [Math.max(0, Math.min(crop[0], crop[2])), Math.max(0, Math.min(crop[1], crop[3])), Math.min(1, Math.max(crop[0], crop[2])), Math.min(1, Math.max(crop[1], crop[3]))] : [0, 0, 1, 1];
      if (box[2] - box[0] < 0.01 || box[3] - box[1] < 0.01) throw new Error('That crop is too small.');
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

  { name: 'measure_picture', annotations: READ, description: 'Check sizes against a picture and read positions from it. Give points whose place in your plan and in the picture you know: it finds where the camera stood, says how well your sizes fit, and what would fit better. After that, "find" turns any spot in the picture into a block position on a wall or on the ground.',
    input: { picture: z.number().int().min(1).optional(),
      points: z.array(z.object({ at: z.array(z.number()).length(3).describe('[x, y, z] corner in space. A block at x 5 reaches from 5 to 6'), seen: z.array(z.number()).length(2).describe('[across, down] in fractions of the picture') })).max(20).optional().describe('6 to 10 sharp corners on both visible sides and at different heights'),
      fov: z.number().min(10).max(120).optional().describe('Vertical field of view if known. Minecraft uses 70 unless the player changed it'),
      find: z.array(z.object({ what: z.string().optional(), seen: z.array(z.number()).length(2), x: z.number().optional(), y: z.number().optional(), z: z.number().optional() })).max(40).optional().describe('Spots to locate, each with the plane it lies on: z for a south wall face, x for an east or west face, y for the ground or a flat top') },
    run: ({ picture: n = 1, points, fov, find }) => {
      const img = picture(n), aspect = img.w / img.h, out = [];
      if (points?.length) {
        const r = solveCamera(points, aspect, { fov }), pct = v => `${(v * 100).toFixed(1)}%`, good = r.error < 0.01;
        session.cameras[n] = r.cam; session.used = n;
        out.push(`Average miss: ${pct(r.error)} of the picture height. ${good ? 'Good: your sizes fit the picture.' : r.error < 0.02 ? 'Usable, but something is off by about a block.' : 'Poor: a size or a point is wrong. Do not build on this yet.'}`);
        const worst = points.map((p, i) => ({ i, p, off: r.off[i] })).filter(w => w.off > Math.max(0.008, r.error * 1.3)).sort((a, b) => b.off - a.off).slice(0, 3);
        for (const w of worst) { const [u, v] = project(r.cam, w.p.at, aspect); out.push(`- [${w.p.at.join(', ')}] would be seen at [${u.toFixed(3)}, ${v.toFixed(3)}], but you saw it at [${w.p.seen.map(x => x.toFixed(3)).join(', ')}]`); }
        if (!good) for (const h of betterProportions(points, aspect, r, { fov }).slice(0, 2)) { const span = Math.max(...points.map(p => p.at['xyz'.indexOf(h.axis)])) - Math.min(...points.map(p => p.at['xyz'.indexOf(h.axis)])); out.push(`- It would fit better (${pct(h.error)}) if the building were ${h.scale.toFixed(2)} times as large ${h.name}: ${(span * h.scale).toFixed(1)} instead of ${span.toFixed(1)} blocks between your points.`); }
        out.push(`Camera: standing at x ${r.cam.eye[0].toFixed(1)}, y ${r.cam.eye[1].toFixed(1)}, z ${r.cam.eye[2].toFixed(1)}, field of view ${r.cam.fov.toFixed(0)}.`);
      }
      const cam = session.cameras[n];
      if (find?.length) {
        if (!cam) throw new Error('Give points first, so the camera is known.');
        for (const f of find) {
          const p = locate(cam, f.seen, f, aspect), name = f.what || `[${f.seen.join(', ')}]`;
          out.push(p ? `${name}: x ${p[0].toFixed(2)}, y ${p[1].toFixed(2)}, z ${p[2].toFixed(2)}` : `${name}: not on that plane`);
        }
      }
      if (!out.length) throw new Error('Give points, find, or both.');
      return [text(out.join('\n'))];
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
    input: { id, set_parts: z.array(part).optional(), remove_parts: z.array(z.string()).optional(), set_palette: z.record(z.string(), z.string()).optional(), set_components: z.record(z.string(), z.array(op)).optional(),
      order: z.array(z.string()).optional().describe('All part names in the new order'), name: z.string().optional(), seed: z.number().int().optional(),
      clear_swaps: z.boolean().optional().describe('Undo the material swaps made by fit_to_resources'), view: z.enum(Object.keys(VIEWS)).optional().describe('Angle of the returned picture') },
    run: a => {
      const old = store.load(a.id).spec, spec = structuredClone(old);
      for (const n of a.remove_parts || []) { const i = spec.parts.findIndex(p => p.name === n); if (i < 0) throw new Error(`No part "${n}". Parts: ${spec.parts.map(p => p.name).join(', ')}.`); spec.parts.splice(i, 1); }
      for (const p of a.set_parts || []) { const i = spec.parts.findIndex(q => q.name === p.name); i < 0 ? spec.parts.push(p) : (spec.parts[i] = { kind: spec.parts[i].kind, ...p }); }
      if (a.order) { const s = [...a.order].sort().join('|'); if (s !== spec.parts.map(p => p.name).sort().join('|')) throw new Error(`order must list exactly these parts: ${spec.parts.map(p => p.name).join(', ')}.`); spec.parts.sort((p, q) => a.order.indexOf(p.name) - a.order.indexOf(q.name)); }
      if (a.set_palette) spec.palette = { ...spec.palette, ...a.set_palette };
      if (a.set_components) spec.components = { ...spec.components, ...a.set_components };
      if (a.name) spec.name = a.name;
      if (a.seed !== undefined) spec.seed = a.seed;
      if (a.clear_swaps) delete spec.swap;
      if (JSON.stringify(spec) === JSON.stringify(old)) throw new Error('Nothing changed. Give set_parts, remove_parts, set_palette, set_components, order, name or seed.');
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

/** Run a tool by name with unchecked arguments. Mistakes come back as text the AI can act on. */
export async function callTool(name, args) {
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
