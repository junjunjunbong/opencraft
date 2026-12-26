// The tools an AI uses to design builds. The MCP server and the built-in chat share this one list.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import * as store from './store.js';
import { HOME } from './home.js';
import { getPlayer, setPlayer, strangers } from './player.js';
import { materials, collect, itemData } from './items.js';
import { kindOf } from './steps.js';
import { plan, simulate, fit, mergeSwap, impossible } from './survival.js';
import { findItem } from './names.js';
import { catalog, suggest } from './blocks.js';
import { render, VIEWS } from './render.js';
import { exportBuild, installToWorld, FORMATS } from './export.js';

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
      const p = getPlayer(), odd = new Set(strangers(p)), rows = Object.entries(p.items).filter(([n]) => !odd.has(n)).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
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
      reference_image: z.string().optional().describe('Absolute path of the picture being rebuilt, shown next to the build in the viewer') },
    run: ({ reference_image, ...spec }) => {
      if (reference_image && !fs.existsSync(reference_image)) throw new Error(`No file at ${reference_image}`);
      const b = store.save(spec);
      if (reference_image) store.reference(b.id, reference_image);
      return [text(summary(b)), image(shot(b, { view: 'south-east' }))];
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
      const b = store.save(spec, a.id);
      return [text(summary(b)), image(shot(b, { view: a.view || 'south-east' }))];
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
