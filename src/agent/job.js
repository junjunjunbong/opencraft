// One request at a time: picks the provider, streams what it does to the viewer, and remembers the conversation.
import fs from 'node:fs';
import path from 'node:path';
import { HOME, events, readJson, writeJson } from '../home.js';
import { session } from '../tools.js';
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

async function work(p, { text, images, build, chat, mine }, abort) {
  const j = job, versions = new Map(store.list().map(b => [b.id, b.version])), limit = setTimeout(() => abort.abort(), LIMIT);
  // Tools read the pictures from files, wherever they run.
  const shelf = path.join(HOME, 'pictures'), kept = build && store.reference(build);
  fs.rmSync(shelf, { recursive: true, force: true });
  fs.mkdirSync(shelf, { recursive: true });
  Object.assign(session, { cameras: {}, used: null, pictures: images.map((i, n) => { const f = path.join(shelf, `${n + 1}.${i.type.split('/')[1]}`); fs.writeFileSync(f, Buffer.from(i.data, 'base64')); return f; }) });
  // Changing a build that came from a picture: keep that picture at hand.
  if (!images.length && kept) { session.pictures = [kept]; const cam = store.camera(build); if (cam) session.cameras[1] = cam; }
  const last = () => j.steps.at(-1);
  const on = e => {
    if (j.state !== 'running') return;
    if (e.type === 'text') { if (last()?.kind !== 'say') j.steps.push({ kind: 'say', text: '' }); last().text += e.text; j.doing = 'answering'; } else if (e.type === 'break') { if (last()?.kind !== 'say' || last().text) j.steps.push({ kind: 'say', text: '' }); } else if (e.type === 'tool') { if (last()?.kind === 'say' && !last().text) j.steps.pop(); j.steps.push({ kind: 'do', tool: e.name, name: e.args?.name || e.args?.set_parts?.map(x => x.name).join(', ') || null }); j.doing = 'working'; j.wrote = 0; } else if (e.type === 'writing') { if (j.doing !== 'writing') j.wrote = 0; j.doing = 'writing'; j.wrote += e.n; } else if (e.type === 'thinking') j.doing = 'thinking';
    else if (e.type === 'note') j.steps.push({ kind: 'note', code: e.code });
    tell();
  };
  // The viewer follows a new build as soon as its first version is saved.
  const follow = e => { if (e.type === 'build' && (e.id === build || !versions.has(e.id))) { j.saved = e.id; tell(true); } };
  events.on('event', follow);
  try {
    await (p.kind === 'cli' ? CLI[p.id] : API[p.kind])({ p, system: SYSTEM, prompt: request(text, { build, chat, pictures: images.length }), images, on, signal: abort.signal });
    j.state = 'done';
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
