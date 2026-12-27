// One request at a time: picks the provider, streams what it does to the viewer, and remembers the conversation.
import fs from 'node:fs';
import path from 'node:path';
import { HOME, events, readJson, writeJson } from '../home.js';
import { session } from '../tools.js';
import { decode, ruled, subject } from '../picture.js';
import { findSlots, slotSheets } from '../slots.js';
import * as store from '../store.js';
import { provider, settings, modelOf, check } from './providers.js';
import { SYSTEM, request } from './prompt.js';
import { AgentError, runAnthropic, runResponses, runChat } from './api.js';
import { runClaude, runCodex, runGrok } from './cli.js';

const CLI = { 'claude-code': runClaude, codex: runCodex, 'grok-build': runGrok }, API = { anthropic: runAnthropic, responses: runResponses, chat: runChat };
const LIMIT = 30 * 60 * 1000;
let job = null, stopper = null, timer = null;

/** What the viewer shows about the current or last request. */
export const current = () => job;
const okId = id => /^[a-z0-9가-힣][a-z0-9가-힣-]{0,60}$/.test(id || '');
export const chatOf = id => (okId(id) ? readJson(`chats/${id}.json`, []) : []);
function tell(now) {
  if (now) { clearTimeout(timer); timer = null; events.emit('event', { type: 'job', job }); } else timer ||= setTimeout(() => { timer = null; events.emit('event', { type: 'job', job }); }, 120);
}
export function stop() { stopper?.abort(); }

const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export async function start({ text, images = [], build = null }) {
  if (job?.state === 'running') throw new Error('busy');
  text = String(text || '').trim();
  if (!text && !images.length) throw new Error('empty');
  if (text.length > 20000 || images.length > 6 || images.some(i => !TYPES.includes(i.type) || typeof i.data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(i.data) || i.data.length > 14e6)) throw new Error('attachment');
  const id = settings().provider;
  if (!id) throw new Error('provider');
  const p = provider(id), ready = await check(id);
  if (p.kind !== 'cli' && !modelOf(p)) throw new Error('model');
  if (ready.state !== 'ready') throw new Error(ready.state);
  if (build) store.load(build); // a wrong id fails here, before anything is spent
  const chat = build ? chatOf(build) : [], mine = { who: 'me', text: text || '(picture)', pictures: images.length, time: Date.now() };
  job = { id: Date.now(), state: 'running', provider: p.name, build, asked: mine, steps: [], doing: 'thinking', wrote: 0, saved: null, error: null, started: Date.now() };
  stopper = new AbortController();
  tell(true);
  work(p, { text: text || 'Follow the picture.', images, build, chat, mine }, stopper);
  return job;
}

/** Prepare pictures so that a model can point at things precisely: buildings with a ruler, inventories slot by slot. */
function prepare(images) {
  const shown = [], notes = []; let buildings = 0; const png = b => ({ type: 'image/png', data: b.toString('base64') });
  images.forEach((i, n) => {
    const name = `picture ${n + 1}`;
    try {
      const img = decode(Buffer.from(i.data, 'base64')), slots = findSlots(img);
      if (slots) { const sheets = slotSheets(img, slots); shown.push(i, ...sheets.map(png)); notes.push(`${name}, an inventory with ${slots.length} slots, then its ${slots.filter(s => s.full).length} occupied slots enlarged and numbered. The amount stands in the lower right corner of a slot; without one it holds 1`); return; }
      buildings++;
      const box = subject(img), close = (box[2] - box[0]) * (box[3] - box[1]) < 0.7;
      shown.push(png(ruled(img)), ...(close ? [png(ruled(img, box))] : []));
      notes.push(`${name} with a ruler in fractions of the whole picture${close ? `, then the same picture zoomed in to [${box.map(v => v.toFixed(2)).join(', ')}], with the ruler still counting the whole picture` : ''}`);
    } catch { shown.push(i); notes.push(`${name} as it is`); }
  });
  return { shown, notes, measured: buildings > 0 && buildings === images.length };
}

async function work(p, { text, images, build, chat, mine }, abort) {
  const j = job, versions = new Map(store.list().map(b => [b.id, b.version])), limit = setTimeout(() => abort.abort(), LIMIT);
  // Tools read the pictures from files, wherever they run.
  const shelf = path.join(HOME, 'pictures'), kept = build && store.reference(build);
  fs.rmSync(shelf, { recursive: true, force: true });
  fs.mkdirSync(shelf, { recursive: true });
  Object.assign(session, { cameras: {}, read: {}, found: {}, made: {}, used: null, looks: 0, pictures: images.map((i, n) => { const f = path.join(shelf, `${n + 1}.${i.type.split('/')[1]}`); fs.writeFileSync(f, Buffer.from(i.data, 'base64')); return f; }) });
  // Changing a build that came from a picture: keep that picture at hand.
  if (!images.length && kept) { session.pictures = [kept]; const cam = store.camera(build); if (cam) session.cameras[1] = cam; }
  const last = () => j.steps.at(-1);
  const on = e => {
    if (j.state !== 'running') return;
    if (e.type === 'text') { if (last()?.kind !== 'say') j.steps.push({ kind: 'say', text: '' }); last().text += e.text; j.doing = 'answering'; } else if (e.type === 'break') { if (last()?.kind !== 'say' || last().text) j.steps.push({ kind: 'say', text: '' }); } else if (e.type === 'tool') { if (last()?.kind === 'say' && !last().text) j.steps.pop(); j.steps.push({ kind: 'do', tool: e.name, name: e.args?.name || e.args?.set_parts?.map(x => x.name).join(', ') || null }); j.doing = 'working'; j.wrote = 0; } else if (e.type === 'writing') { if (j.doing !== 'writing') j.wrote = 0; j.doing = 'writing'; j.wrote += e.n; } else if (e.type === 'thinking') j.doing = 'thinking';
    else if (e.type === 'note') j.steps.push({ kind: 'note', code: e.code });
    tell();
  };
  const ready = prepare(images);
  // The viewer follows a new build as soon as its first version is saved.
  const follow = e => { if (e.type === 'build' && (e.id === build || !versions.has(e.id))) { j.saved = e.id; tell(true); } };
  events.on('event', follow);
  try {
    await (p.kind === 'cli' ? CLI[p.id] : API[p.kind])({ p, system: SYSTEM, prompt: request(text, { build, chat, pictures: ready.notes }), images: ready.shown, measured: ready.measured, on, signal: abort.signal });
    j.state = abort.signal.aborted ? 'stopped' : 'done';
  } catch (e) {
    j.state = e.code === 'stopped' || abort.signal.aborted ? 'stopped' : 'failed';
    if (j.state === 'failed') j.error = { code: e instanceof AgentError ? e.code : 'failed', detail: String(e.message || '').slice(0, 600) };
  }
  clearTimeout(limit);
  events.off('event', follow);
  j.steps = j.steps.filter(s => s.kind !== 'say' || s.text.trim());
  j.doing = null;
  // Whatever was saved belongs to this request, also when it was stopped halfway.
  const touched = store.list().filter(b => b.version > (versions.get(b.id) || 0)).map(b => b.id);
  j.saved = touched.includes(build) ? build : touched.find(id => !versions.has(id)) || touched[0] || null;
  // A later change can make things worse. When rebuilding a picture, the version that matches it best is the result.
  if (images.length && j.saved) {
    const first = versions.get(j.saved) || 0, now = store.load(j.saved).version, all = store.match(j.saved), best = Object.keys(all).map(Number).filter(v => v > first).sort((a, b) => all[b] - all[a] || b - a)[0];
    if (best && best !== now && all[best] > (all[now] ?? 0) + 1) { const b = store.save(store.load(j.saved, best).spec, j.saved); store.match(j.saved, b.version, all[best]); }
  }
  const home = j.saved || build;
  if (home) {
    const fresh = home !== build, said = j.steps.filter(s => s.kind === 'say').at(-1)?.text.trim(), old = fresh ? [] : chat;
    // A picture of an inventory is not what the build looks like.
    const stock = j.steps.some(x => x.tool === 'set_player');
    if (fresh && images.length && !stock && !store.reference(home)) try { store.reference(home, session.pictures[0]); } catch { /* the build matters more than its picture */ }
    writeJson(`chats/${home}.json`, [...old, mine, { who: 'ai', text: said || '', provider: p.name, state: j.state, error: j.error, time: Date.now() }].slice(-60));
  }
  tell(true);
}
