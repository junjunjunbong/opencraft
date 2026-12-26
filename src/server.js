#!/usr/bin/env node
// MCP server: lets an AI design builds, look at them, and hand them to the game.
import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import * as store from './store.js';
import { materials } from './build.js';
import { catalog, suggest } from './blocks.js';
import { render, VIEWS } from './render.js';
import { exportBuild, installToWorld, FORMATS } from './export.js';
import { serve } from './web.js';

const web = await serve(undefined, exportBuild).catch(e => { console.error(`viewer not started: ${e.message}`); return null; });
const server = new McpServer({ name: 'opencraft', version: '0.1.0' }, {
  instructions: 'OpenCraft designs Minecraft Java builds from words or pictures, shows them in 3D layer by layer, and exports them to the game. Read `guide` once before the first build. After creating or editing, study the returned picture, fix what looks wrong, and repeat before showing the person the viewer link.',
});

const text = t => ({ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t) });
const image = buf => ({ type: 'image', data: buf.toString('base64'), mimeType: 'image/png' });
const link = id => (web ? `${web.url}#${encodeURIComponent(id)}` : 'viewer not running');
const tool = (name, description, inputSchema, fn, annotations = {}) => server.registerTool(name, { description, inputSchema, annotations }, async args => {
  try { const out = await fn(args); return { content: Array.isArray(out) ? out : [text(out)] }; } catch (e) { return { isError: true, content: [text(e.message)] }; }
});
const READ = { readOnlyHint: true, openWorldHint: false };

const op = z.object({ type: z.string() }).passthrough();
const part = z.object({ name: z.string(), kind: z.enum(['build', 'landscape', 'terrain']).optional(), ops: z.array(op) });
const id = z.string().describe('Build id, from create_build or list_builds');
const version = z.number().int().optional().describe('Leave out for the newest version');

function summary(b) {
  const { build } = b, w = build.warnings.map(x => `- ${x.text}${x.count > 1 ? ` (${x.count} places)` : ''}, e.g. at ${x.at[0].join(',')}`);
  const per = build.partNames.map(() => 0);
  for (let i = 0; i < build.blocks.length; i++) if (build.blocks[i]) per[build.parts[i]]++;
  return [`${build.name}: id "${b.id}", version ${b.version}, ${build.size.join('x')} (x,y,z), lowest corner ${build.origin.join(',')}, ${build.count} blocks`,
    `Parts: ${build.partNames.map((n, i) => `${n} ${per[i]}`).join(', ')}`,
    w.length ? `Problems to fix:\n${w.join('\n')}` : 'No problems found by the checks.', `Viewer: ${link(b.id)}`].join('\n');
}

function shot(b, { view, from_layer, to_layer, parts, hide_landscape, zoom, focus, width, height }) {
  const { build } = b, [W, , L] = build.size, names = parts?.map(p => { const i = build.partNames.indexOf(p); if (i < 0) throw new Error(`No part "${p}". Parts: ${build.partNames.join(', ')}.`); return i; });
  const show = i => {
    const y = Math.floor(i / (W * L)) + build.origin[1], p = build.parts[i];
    return (to_layer === undefined || y <= to_layer) && (from_layer === undefined || y >= from_layer) && (!names || names.includes(p)) && !(hide_landscape && build.kinds[p] !== 'build');
  };
  return render(build, { view, show, zoom, focus: focus?.map((v, a) => v - build.origin[a] + 0.5), width, height });
}

tool('guide', 'How to design a build: way of working, rebuilding from a screenshot, what makes a build look good, and every operation. Read it once before the first create_build.', {},
  () => fs.readFileSync(new URL('./guide.md', import.meta.url), 'utf8'), READ);

tool('find_blocks', `Search the ${catalog().version} block list by words, for example "deepslate stairs".`, { query: z.string() }, ({ query }) => {
  const words = query.toLowerCase().split(/[\s_]+/).filter(Boolean), hits = Object.keys(catalog().blocks).filter(n => words.every(w => n.includes(w)));
  return hits.length ? hits.slice(0, 60).map(n => { const s = catalog().blocks[n].s.filter(x => x[0] !== 'waterlogged'); return n + (s.length ? `[${s.map(([k, v]) => `${k}=${v.join('|')}`).join(', ')}]` : ''); }).join('\n') : `Nothing matches. Closest: ${suggest(words.join('_'), 8).join(', ')}`;
}, READ);

tool('create_build', 'Create a build from a spec (see guide). Returns a summary, problems, and a picture to check.', {
  name: z.string(), seed: z.number().int().optional(), palette: z.record(z.string(), z.string()).optional(), components: z.record(z.string(), z.array(op)).optional(), parts: z.array(part).min(1),
  reference_image: z.string().optional().describe('Absolute path of the picture being rebuilt, shown next to the build in the viewer'),
}, ({ reference_image, ...spec }) => {
  if (reference_image && !fs.existsSync(reference_image)) throw new Error(`No file at ${reference_image}`);
  const b = store.save(spec);
  if (reference_image) store.reference(b.id, reference_image);
  return [text(summary(b)), image(shot(b, { view: 'south-east' }))];
}, { destructiveHint: false, openWorldHint: false });

tool('edit_build', 'Change a build and save it as a new version. Parts are matched by name: a known name is replaced, a new name is added.', {
  id, set_parts: z.array(part).optional(), remove_parts: z.array(z.string()).optional(), set_palette: z.record(z.string(), z.string()).optional(), set_components: z.record(z.string(), z.array(op)).optional(),
  order: z.array(z.string()).optional().describe('All part names in the new order'), name: z.string().optional(), seed: z.number().int().optional(),
  view: z.enum(Object.keys(VIEWS)).optional().describe('Angle of the returned picture'),
}, a => {
  const old = store.load(a.id).spec, spec = structuredClone(old);
  for (const n of a.remove_parts || []) { const i = spec.parts.findIndex(p => p.name === n); if (i < 0) throw new Error(`No part "${n}". Parts: ${spec.parts.map(p => p.name).join(', ')}.`); spec.parts.splice(i, 1); }
  for (const p of a.set_parts || []) { const i = spec.parts.findIndex(q => q.name === p.name); i < 0 ? spec.parts.push(p) : (spec.parts[i] = { kind: spec.parts[i].kind, ...p }); }
  if (a.order) { const s = [...a.order].sort().join('|'); if (s !== spec.parts.map(p => p.name).sort().join('|')) throw new Error(`order must list exactly these parts: ${spec.parts.map(p => p.name).join(', ')}.`); spec.parts.sort((p, q) => a.order.indexOf(p.name) - a.order.indexOf(q.name)); }
  if (a.set_palette) spec.palette = { ...spec.palette, ...a.set_palette };
  if (a.set_components) spec.components = { ...spec.components, ...a.set_components };
  if (a.name) spec.name = a.name;
  if (a.seed !== undefined) spec.seed = a.seed;
  if (JSON.stringify(spec) === JSON.stringify(old)) throw new Error('Nothing changed. Give set_parts, remove_parts, set_palette, set_components, order, name or seed.');
  const b = store.save(spec, a.id);
  return [text(summary(b)), image(shot(b, { view: a.view || 'south-east' }))];
}, { destructiveHint: false, openWorldHint: false });

tool('look', 'Pictures of a build from any side, cut open, or close up. Use it to check your own work.', {
  id, version, views: z.array(z.union([z.enum(Object.keys(VIEWS)), z.tuple([z.number(), z.number()])])).min(1).max(4).describe('Named angles, or [yaw, pitch] in degrees: yaw 0 looks at the south front, 90 at the east side'),
  from_layer: z.number().int().optional().describe('Lowest y to show, in spec coordinates'), to_layer: z.number().int().optional().describe('Highest y to show: cut the roof off to see inside'),
  parts: z.array(z.string()).optional(), hide_landscape: z.boolean().optional(), zoom: z.number().min(0.5).max(12).optional(), focus: z.tuple([z.number(), z.number(), z.number()]).optional().describe('Spec position to centre on, use with zoom'),
}, ({ id: n, version: v, views, ...o }) => { const b = store.load(n, v); return views.flatMap(view => [text(`From ${view}`), image(shot(b, { ...o, view, width: views.length > 1 ? 720 : 960, height: views.length > 1 ? 520 : 690 }))]); }, READ);

tool('read_layer', 'One layer as a letter map with exact blocks, for checking positions.', { id, version, y: z.number().int().describe('Layer in spec coordinates') }, ({ id: n, version: v, y }) => {
  const { build: b } = store.load(n, v), [W, H, L] = b.size, Y = y - b.origin[1];
  if (Y < 0 || Y >= H) throw new Error(`Layers go from ${b.origin[1]} to ${b.origin[1] + H - 1}.`);
  const keys = new Map(), abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', rows = [];
  for (let zz = 0; zz < L; zz++) { let r = ''; for (let x = 0; x < W; x++) { const k = b.blocks[(Y * L + zz) * W + x]; if (!k) { r += '.'; continue; } if (!keys.has(k)) keys.set(k, abc[keys.size] || '?'); r += keys.get(k); } rows.push(`${String(zz + b.origin[2]).padStart(4)} ${r}`); }
  return `y ${y}, x starts at ${b.origin[0]}, rows are z\n${rows.join('\n')}\n${[...keys].map(([k, c]) => `${c} ${b.palette[k]}`).join('\n')}`;
}, READ);

tool('list_builds', 'All saved builds, newest first.', {}, () => { const l = store.list(); return l.length ? l.map(b => `${b.id}: ${b.name}, version ${b.version}, ${link(b.id)}`).join('\n') : 'No builds yet.'; }, READ);
tool('get_spec', 'The full spec of a build, or only some parts of it.', { id, version, parts: z.array(z.string()).optional() }, ({ id: n, version: v, parts }) => { const { spec } = store.load(n, v); return JSON.stringify(parts ? { ...spec, parts: spec.parts.filter(p => parts.includes(p.name)) } : spec); }, READ);
tool('list_materials', 'What a player has to gather, without the land.', { id, version }, ({ id: n, version: v }) => { const { build: b } = store.load(n, v); return materials(b, i => b.kinds[b.parts[i]] !== 'terrain').map(m => `${m.count} ${m.name}`).join('\n'); }, READ);

tool('export_build', 'Write a file for the game: datapack (no mods needed), litematic (Litematica hologram) or schem (WorldEdit). Files go into the exports folder.', {
  id, version, format: z.enum(FORMATS), with_ground: z.boolean().optional().describe('Include the land. Data packs always offer both'),
}, ({ id: n, version: v, format, with_ground }) => {
  const out = exportBuild(store.load(n, v), format, { ground: with_ground }), dir = path.join(store.HOME, '..', 'exports'), f = path.join(dir, out.name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, out.data);
  const how = { datapack: 'Put the zip in the world\'s datapacks folder, run /reload, then /function opencraft:… (Tab completes the name).', litematic: 'Put it in .minecraft/schematics and load it from the Litematica menu.', schem: 'Put it in config/worldedit/schematics, then //schem load and //paste.' }[format];
  return `Saved ${f}\n${how}`;
}, { destructiveHint: false, openWorldHint: false });

tool('place_in_world', 'Install a build into a Minecraft Java world as a data pack. It adds one folder under datapacks and changes nothing else. The player then runs the returned commands (cheats on). The build command first clears the space it needs, so tell the player to stand somewhere empty. Only use a world the person named.', {
  id, version, world: z.string().describe('Absolute path of the world folder, the one with level.dat'),
}, ({ id: n, version: v, world }) => {
  const r = installToWorld(store.load(n, v), world);
  return `Installed in ${r.folder}\nIn the game, stand in front of the spot facing north and run:\n${r.commands.join('\n')}\nIt replaces everything in the space the building fills. This removes it again, but does not bring back what was there before: ${r.remove}`;
}, { destructiveHint: false, idempotentHint: true, openWorldHint: false });

await server.connect(new StdioServerTransport());
console.error(`OpenCraft ready. Viewer: ${web?.url}`);
