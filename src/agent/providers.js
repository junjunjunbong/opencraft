// Every way to reach a language model, and whether each one is ready on this computer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'cross-spawn';
import { events, readJson, writeJson } from '../home.js';

/**
 * cli: a tool the player has installed and signed in to. OpenCraft starts it as it is and never sees the sign-in.
 * anthropic, responses, chat: an API with the player's own key, or a model server on their computer.
 */
export const PROVIDERS = [
  { id: 'grok-build', name: 'Grok Build', pick: true, kind: 'cli', bin: 'grok', signin: 'grok login', site: 'https://x.ai/cli' },
  { id: 'claude-code', name: 'Claude Code', kind: 'cli', bin: 'claude', signin: 'claude', site: 'https://code.claude.com/docs', models: ['fable', 'opus', 'sonnet', 'haiku'] },
  { id: 'codex', name: 'Codex', kind: 'cli', bin: 'codex', signin: 'codex login', site: 'https://learn.chatgpt.com/docs' },
  { id: 'xai', name: 'xAI API', kind: 'responses', url: 'https://api.grok.com/v1', env: 'XAI_API_KEY', model: 'grok-4.7', site: 'https://console.x.ai' },
  { id: 'anthropic', name: 'Claude API', kind: 'anthropic', env: 'ANTHROPIC_API_KEY', model: 'claude-opus-5-6', site: 'https://platform.claude.com/settings/keys' },
  { id: 'openai', name: 'OpenAI API', kind: 'responses', url: 'https://api.openai.com/v1', env: 'OPENAI_API_KEY', model: 'gpt-6.2-sol', site: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', name: 'Gemini API', kind: 'chat', url: 'https://generativelanguage.googleapis.com/v1beta/openai', env: 'GEMINI_API_KEY', model: 'gemini-4-neon', site: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'chat', url: 'https://openrouter.ai/api/v1', env: 'OPENROUTER_API_KEY', site: 'https://openrouter.ai/keys' },
  { id: 'ollama', name: 'Ollama', kind: 'chat', url: 'http://localhost:11434/v1', local: true, site: 'https://ollama.com' },
  { id: 'lmstudio', name: 'LM Studio', kind: 'chat', url: 'http://localhost:1234/v1', local: true, site: 'https://lmstudio.ai' },
  { id: 'custom', name: 'Custom', kind: 'chat', url: '', custom: true },
];
export const provider = id => { const p = PROVIDERS.find(x => x.id === id); if (!p) throw new Error(`Unknown provider "${id}".`); return p; };

// Settings ---------------------------------------------------------------
const blank = { provider: null, models: {}, urls: {}, keys: {}, bins: {} };
export const settings = () => { const s = readJson('settings.json', {}); return { ...blank, ...s, models: s.models || {}, urls: s.urls || {}, keys: s.keys || {}, bins: s.bins || {} }; };
const okUrl = u => { let x; try { x = new URL(u); } catch { throw new Error('That is not a web address.'); } if (!/^https?:$/.test(x.protocol)) throw new Error('The address must start with http:// or https://.'); return u.replace(/\/+$/, ''); };

/** An empty string clears a value. Keys are kept in a file only this user can read and are never sent back out. */
export function configure({ id, model, url, key, bin, use }) {
  const s = settings(), p = provider(id), put = (box, v) => { if (v === undefined) return; if (v === '' || v === null) delete s[box][id]; else s[box][id] = String(v).trim(); };
  if (url) url = okUrl(url);
  if (key && /[\s"']/.test(key.trim())) throw new Error('The key contains spaces or quotes. Paste only the key itself.');
  put('models', model); put('urls', url); put('keys', key); put('bins', bin);
  if (use) s.provider = p.id;
  writeJson('settings.json', s);
  cache.delete(id);
  events.emit('event', { type: 'settings' });
}
export const keyOf = p => settings().keys[p.id] || (p.env && process.env[p.env]) || (p.id === 'gemini' && process.env.GOOGLE_API_KEY) || null;
export const urlOf = p => settings().urls[p.id] || p.url;
export const modelOf = p => settings().models[p.id] || p.model || null;

// Programs ----------------------------------------------------------------
const home = os.homedir(), exe = process.platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : [''];
// Apps started from a dock or menu get a short PATH, so the usual install folders are searched too.
const FOLDERS = [...(process.env.PATH || '').split(path.delimiter), ...['.local/bin', '.claude/local', '.grok/bin', '.npm-global/bin', '.bun/bin', '.volta/bin'].map(d => path.join(home, d)), '/opt/homebrew/bin', '/usr/local/bin', path.join(home, 'AppData/Roaming/npm')].filter(Boolean);
const runnable = f => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
function which(name) { for (const d of FOLDERS) for (const e of exe) { const f = path.join(d, name + e); if (runnable(f)) return f; } return null; }

/** The environment a tool would see in the player's own terminal, without leftovers from a session that started OpenCraft. */
export function cleanEnv(extra = {}) {
  const env = { ...process.env, PATH: FOLDERS.join(path.delimiter) };
  if (env.CLAUDECODE) for (const k of Object.keys(env)) if (k === 'CLAUDECODE' || (/^CLAUDE_CODE_/.test(k) && !/_USE_|_SKIP_|TOKEN|API_KEY|CONFIG/.test(k))) delete env[k];
  return { ...env, ...extra };
}

function ask(bin, args, extra) {
  return new Promise(ok => {
    let out = '', done = false;
    const end = code => { if (!done) { done = true; clearTimeout(t); ok({ code, out: out.replace(/\x1b\[[0-9;]*m/g, '').trim() }); } };
    const p = spawn(bin, args, { env: cleanEnv(extra), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }), t = setTimeout(() => { p.kill(); end(-1); }, 15000);
    for (const s of [p.stdout, p.stderr]) s.on('data', d => { if (out.length < 20000) out += d; });
    p.on('error', () => end(-1)); p.on('close', end);
  });
}

/** Grok builds up to 1.x sign in with grok.com; from 2.x on they may bill a Cursor account. Prefer the former when both exist. */
function grokBuilds() {
  const dir = path.join(home, '.grok/downloads');
  let old = [];
  try { old = fs.readdirSync(dir).map(f => [/^grok-(1)\.(\d+)\.(\d+)-/.exec(f), path.join(dir, f)]).filter(([m, f]) => m && runnable(f)).sort((a, b) => b[0][2] - a[0][2] || b[0][3] - a[0][3]).map(x => x[1]).slice(0, 1); } catch { /* no such folder */ }
  return [...old, which('grok')].filter(Boolean);
}

export const GROK_ENV = { GROK_DISABLE_AUTOUPDATER: '1' };
async function checkCli(p) {
  const own = settings().bins[p.id] || process.env[`OPENCRAFT_${p.bin.toUpperCase()}_BIN`], found = own ? [own] : p.id === 'grok-build' ? grokBuilds() : [which(p.bin)].filter(Boolean);
  if (!found.length) return { state: 'missing' };
  if (own && !runnable(own)) return { state: 'missing', detail: own };
  if (p.id === 'claude-code') {
    const { out } = await ask(found[0], ['auth', 'status']);
    let s = null; try { s = JSON.parse(out); } catch { /* older versions print nothing useful */ }
    if (s && !s.loggedIn) return { state: 'signin', bin: found[0] };
    return { state: 'ready', bin: found[0], account: s?.subscriptionType ? `Claude ${s.subscriptionType[0].toUpperCase()}${s.subscriptionType.slice(1)}` : s?.authMethod && s.authMethod !== 'none' ? 'API' : null };
  }
  if (p.id === 'codex') {
    const { code, out } = await ask(found[0], ['login', 'status']);
    return code === 0 && /logged in/i.test(out) ? { state: 'ready', bin: found[0], account: /chatgpt/i.test(out) ? 'ChatGPT' : 'API' } : { state: 'signin', bin: found[0] };
  }
  let last = { state: 'signin', bin: found[0] };
  for (const bin of found) {
    const { out } = await ask(bin, ['models'], GROK_ENV);
    if (/logged in with grok\.com/i.test(out)) return { state: 'ready', bin, account: 'Grok' };
    if (/cursor\.com/i.test(out)) last = { state: 'ready', bin, account: 'Cursor', bills: 'Cursor' };
    else if (/logged in|api key/i.test(out) && !/not logged in/i.test(out) && last.state !== 'ready') last = { state: 'ready', bin, account: 'xAI API' };
  }
  return last;
}

async function reach(url) { try { return (await fetch(`${url}/models`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } }

const cache = new Map();
/** state: ready, missing (not installed), signin, key (no key yet), offline (local server not running), address */
export async function check(id, fresh) {
  const p = provider(id), hit = cache.get(id);
  if (hit && !fresh && Date.now() - hit.at < 60000) return hit.value;
  let v;
  if (p.kind === 'cli') v = await checkCli(p);
  else if (p.custom && !urlOf(p)) v = { state: 'address' };
  else if (p.local || p.custom) v = { state: (await reach(urlOf(p))) ? 'ready' : 'offline' };
  else if (keyOf(p)) v = { state: 'ready', account: settings().keys[p.id] ? null : p.env };
  // The Claude SDK can also use a browser sign-in made with "ant auth login".
  else if (p.id === 'anthropic' && (process.env.ANTHROPIC_AUTH_TOKEN || fs.existsSync(path.join(home, '.config/anthropic/credentials')))) v = { state: 'ready', account: 'ant' };
  else v = { state: 'key' };
  cache.set(id, { at: Date.now(), value: v });
  return v;
}

/** What the settings window shows. Holds no keys, only whether one is saved. */
export async function overview(fresh) {
  const s = settings(), all = await Promise.all(PROVIDERS.map(async p => ({ id: p.id, name: p.name, kind: p.kind, local: !!p.local, custom: !!p.custom, site: p.site || null, signin: p.signin || null, env: p.env || null, model: modelOf(p), url: p.kind === 'chat' ? urlOf(p) : null, hasKey: !!s.keys[p.id], ...(({ bin, ...rest }) => rest)(await check(p.id, fresh)) })));
  return { current: s.provider, providers: all };
}

/** Models to choose from: asked from the provider itself, so new ones appear without an update. */
export async function listModels(id) {
  const p = provider(id);
  if (p.kind === 'cli') return p.models || [];
  if (p.kind === 'anthropic') {
    const { default: Anthropic } = await import('@anthropic-ai/sdk'), out = [];
    for await (const m of new Anthropic(keyOf(p) ? { apiKey: keyOf(p) } : {}).models.list()) out.push(m.id);
    return out;
  }
  const r = await fetch(`${urlOf(p)}/models`, { headers: keyOf(p) ? { Authorization: `Bearer ${keyOf(p)}` } : {}, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${p.name} answered ${r.status}.`);
  const all = (await r.json()).data || [];
  return all.filter(m => !m.supported_parameters || m.supported_parameters.includes('tools')).map(m => m.id.replace(/^models\//, '')).filter(m => !/embed|whisper|tts|audio|voice|image|video|imagine|moderation|realtime|transcribe|dall|sora|veo|lyria|aqa/i.test(m)).sort();
}
