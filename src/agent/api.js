// Models reached through an API: Claude through its official SDK, everything else through the two OpenAI-style protocols.
import Anthropic from '@anthropic-ai/sdk';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { TOOLS, callTool, schemaOf } from '../tools.js';
import { keyOf, urlOf, modelOf } from './providers.js';

const MAX_TURNS = 40;
export class AgentError extends Error { constructor(code, detail) { super(detail || code); this.code = code; } }

const dataUrl = i => `data:${i.type};base64,${i.data}`;
/** Tools for the chat: the guide is already in the instructions. */
const CHAT_TOOLS = TOOLS.filter(t => t.name !== 'guide');

// Claude ------------------------------------------------------------------
const FALLBACK = /^claude-(fable-5-[12]|opus-5(-[56])?|sonnet-5-[56])$/;
const EFFORT = /^claude-(fable-5|opus-5|sonnet-5|opus-4-[678]|sonnet-4-6|haiku-5)/;

export async function runAnthropic({ p, system, prompt, images, on, signal }) {
  const key = keyOf(p), model = modelOf(p), client = new Anthropic({ ...(key ? { apiKey: key } : {}), ...(process.env.OPENCRAFT_ANTHROPIC_URL ? { baseURL: process.env.OPENCRAFT_ANTHROPIC_URL } : {}) });
  const tools = CHAT_TOOLS.map(t => betaTool({
    name: t.name, description: t.description, inputSchema: schemaOf(t), eager_input_streaming: true,
    // callTool checks the input itself; a thrown error reaches the model as a failed result.
    run: async input => {
      on({ type: 'tool', name: t.name, args: input });
      const r = await callTool(t.name, input);
      if (r.isError) throw new Error(r.content[0].text);
      return r.content.map(c => (c.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: c.mimeType, data: c.data } } : { type: 'text', text: c.text }));
    },
  }));
  let runner = client.beta.messages.toolRunner({
    model, max_tokens: 64000, stream: true, max_iterations: MAX_TURNS, thread: false, tools,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    cache_control: { type: 'ephemeral' },
    ...(EFFORT.test(model) ? { output_config: { effort: 'medium' } } : {}),
    // If a safety check declines a harmless request by mistake, let the API retry it on another Claude model.
    ...(FALLBACK.test(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
    messages: [{ role: 'user', content: [...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), { type: 'text', text: prompt }] }],
  }, { signal });
  for (let attempt = 0; ; attempt++) {
    try {
      for await (const stream of runner) {
        for await (const e of stream) {
          if (e.type === 'content_block_start') on(e.content_block.type === 'text' ? { type: 'break' } : { type: e.content_block.type === 'tool_use' ? 'writing' : 'thinking', n: 0 });
          else if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') on({ type: 'text', text: e.delta.text });
          else if (e.type === 'content_block_delta' && e.delta.type === 'input_json_delta') on({ type: 'writing', n: e.delta.partial_json.length });
        }
        const m = await stream.finalMessage(), calls = m.content.some(b => b.type === 'tool_use');
        attempt = 0;
        if (m.stop_reason === 'refusal') throw new AgentError('refused', m.stop_details?.explanation);
        if (calls && m.stop_reason === 'end_turn') break;
        if (calls && m.stop_reason !== 'tool_use') throw new AgentError('cut', m.stop_reason);
      }
      return;
    } catch (e) {
      if (signal.aborted) throw new AgentError('stopped');
      if (e instanceof AgentError) throw e;
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AgentError('key', e.message);
      if (e instanceof Anthropic.RateLimitError) throw new AgentError('limit', e.message);
      if (e instanceof Anthropic.NotFoundError) throw new AgentError('model', e.message);
      if (e instanceof Anthropic.APIError && e.status) throw new AgentError(/credit balance/i.test(e.message) ? 'credit' : 'failed', e.message);
      // A dropped connection or unreadable tool input: send the same turn again.
      if (attempt >= 2) throw new AgentError(e instanceof Anthropic.APIConnectionError ? 'offline' : 'failed', e.message);
      runner = client.beta.messages.toolRunner({ ...runner.params }, { signal });
    }
  }
}

// OpenAI-style protocols --------------------------------------------------
async function* sse(res) {
  const dec = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    for (let i; (i = buf.search(/\r?\n\r?\n/)) >= 0;) {
      const data = buf.slice(0, i).split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      if (data && data !== '[DONE]') yield JSON.parse(data);
    }
  }
}

async function post(p, route, body, signal) {
  const key = keyOf(p);
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`${urlOf(p)}${route}`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
    } catch (e) {
      if (signal.aborted) throw new AgentError('stopped');
      if (attempt < 2) { await new Promise(r => setTimeout(r, 800 * 2 ** attempt)); continue; }
      throw new AgentError('offline', e.cause?.message || e.message);
    }
    if (res.ok) return res;
    const raw = await res.text(), why = (() => { try { const j = JSON.parse(raw), x = Array.isArray(j) ? j[0] : j; return x.error?.message || x.message || (typeof x.error === 'string' ? x.error : raw); } catch { return raw; } })().slice(0, 500);
    if (res.status === 401 || res.status === 403) throw new AgentError('key', why);
    if (/insufficient_quota|credit|billing/i.test(raw)) throw new AgentError('credit', why);
    if ((res.status === 429 || res.status >= 500) && attempt < 2) { await new Promise(r => setTimeout(r, Math.min(20000, (Number(res.headers.get('retry-after')) || 2 ** attempt * 2) * 1000))); continue; }
    if (res.status === 429) throw new AgentError('limit', why);
    if (res.status === 404) throw new AgentError('model', why);
    throw Object.assign(new AgentError('failed', why), { status: res.status });
  }
}

/** Run one tool call the way both protocols describe it: a name and arguments as JSON text. */
async function execute(name, raw, on) {
  let args;
  try { args = JSON.parse(raw || '{}'); } catch { return { isError: true, content: [{ type: 'text', text: 'The arguments were not valid JSON. Send the call again.' }] }; }
  on({ type: 'tool', name, args });
  return callTool(name, args);
}
const words = r => r.content.filter(c => c.type === 'text').map(c => c.text).join('\n'), shots = r => r.content.filter(c => c.type === 'image').map(c => `data:${c.mimeType};base64,${c.data}`);

/** OpenAI and xAI. Nothing is stored on their side: the whole conversation is sent each time. */
export async function runResponses({ p, system, prompt, images, on, signal }) {
  const input = [{ role: 'user', content: [...images.map(i => ({ type: 'input_image', image_url: dataUrl(i) })), { type: 'input_text', text: prompt }] }];
  const tools = CHAT_TOOLS.map(t => ({ type: 'function', name: t.name, description: t.description, parameters: schemaOf(t), strict: false }));
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const res = await post(p, '/responses', { model: modelOf(p), instructions: system, input, tools, stream: true, store: false, include: ['reasoning.encrypted_content'] }, signal);
    let done = null;
    try {
      for await (const e of sse(res)) {
        if (e.type === 'response.output_text.delta') on({ type: 'text', text: e.delta });
        else if (e.type === 'response.output_item.added') on(e.item.type === 'message' ? { type: 'break' } : { type: e.item.type === 'function_call' ? 'writing' : 'thinking', n: 0 });
        else if (e.type === 'response.function_call_arguments.delta') on({ type: 'writing', n: e.delta.length });
        else if (e.type === 'response.completed' || e.type === 'response.incomplete') done = e.response;
        else if (e.type === 'response.failed' || e.type === 'error') throw new AgentError('failed', e.response?.error?.message || e.message || e.error?.message);
      }
    } catch (e) { if (signal.aborted) throw new AgentError('stopped'); throw e; }
    if (!done) throw new AgentError('offline', 'The answer ended early.');
    const calls = done.output.filter(o => o.type === 'function_call');
    if (done.status === 'incomplete') throw new AgentError(done.incomplete_details?.reason === 'content_filter' ? 'refused' : 'cut', done.incomplete_details?.reason);
    if (!calls.length) return;
    input.push(...done.output);
    const seen = [];
    for (const c of calls) {
      const r = await execute(c.name, c.arguments, on), pics = shots(r);
      // OpenAI takes pictures inside a tool result. For others they follow as a message.
      if (p.id === 'openai' && pics.length) input.push({ type: 'function_call_output', call_id: c.call_id, output: [{ type: 'input_text', text: words(r) }, ...pics.map(u => ({ type: 'input_image', image_url: u }))] });
      else { input.push({ type: 'function_call_output', call_id: c.call_id, output: words(r) }); seen.push(...pics); }
    }
    if (seen.length) input.push({ role: 'user', content: [{ type: 'input_text', text: 'Pictures returned by the tools above:' }, ...seen.map(u => ({ type: 'input_image', image_url: u }))] });
  }
  throw new AgentError('long');
}

/** Gemini, OpenRouter, Ollama, LM Studio and any other server that speaks chat completions. */
export async function runChat({ p, system, prompt, images, on, signal }) {
  let blind = false;
  const messages = [{ role: 'system', content: system }, { role: 'user', content: [...images.map(i => ({ type: 'image_url', image_url: { url: dataUrl(i) } })), { type: 'text', text: prompt }] }];
  const tools = CHAT_TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: schemaOf(t) } }));
  const noPictures = () => { blind = true; for (const m of messages) if (Array.isArray(m.content)) m.content = m.content.map(c => (c.type === 'image_url' ? { type: 'text', text: '(picture left out: this model cannot see pictures, so check your work with read_layer)' } : c)); };
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const body = () => ({ model: modelOf(p), messages, tools, stream: true });
    let res;
    try { res = await post(p, '/chat/completions', body(), signal); } catch (e) {
      // Many local models read text only. Go on without pictures instead of failing.
      if (blind || !(e.status >= 400 && e.status < 500) || !messages.some(m => Array.isArray(m.content) && m.content.some(c => c.type === 'image_url'))) throw e;
      noPictures();
      on({ type: 'note', code: 'blind' });
      res = await post(p, '/chat/completions', body(), signal);
    }
    const msg = { role: 'assistant', content: '' }, calls = [];
    let why = null;
    on({ type: 'thinking' });
    try {
      for await (const e of sse(res)) {
        if (e.error) throw new AgentError('failed', e.error.message || String(e.error));
        const c = e.choices?.[0];
        if (!c) continue;
        if (c.delta?.content) { if (!msg.content) on({ type: 'break' }); msg.content += c.delta.content; on({ type: 'text', text: c.delta.content }); }
        for (const d of c.delta?.tool_calls || []) {
          const i = d.index ?? (d.id ? calls.length : calls.length - 1), t = (calls[i] ||= { id: '', type: 'function', function: { name: '', arguments: '' } });
          const { index, function: f = {}, ...rest } = d;
          Object.assign(t, Object.fromEntries(Object.entries(rest).filter(([, v]) => v))); // keeps extras a provider wants back, such as thought signatures
          if (f.name) t.function.name = f.name;
          if (f.arguments) { t.function.arguments += f.arguments; on({ type: 'writing', n: f.arguments.length }); }
        }
        if (c.finish_reason) why = c.finish_reason;
      }
    } catch (e) { if (signal.aborted) throw new AgentError('stopped'); throw e; }
    const list = calls.filter(Boolean);
    if (why === 'length') throw new AgentError('cut', why);
    if (why === 'content_filter') throw new AgentError('refused');
    if (!list.length) { if (!why && !msg.content) throw new AgentError('offline', 'The answer ended early.'); return; }
    list.forEach((t, i) => { t.id ||= `call_${turn}_${i}`; });
    messages.push({ ...msg, content: msg.content || null, tool_calls: list });
    const seen = [];
    for (const t of list) { const r = await execute(t.function.name, t.function.arguments, on); messages.push({ role: 'tool', tool_call_id: t.id, content: words(r) }); seen.push(...shots(r)); }
    if (seen.length && !blind) messages.push({ role: 'user', content: [{ type: 'text', text: 'Pictures returned by the tools above:' }, ...seen.map(u => ({ type: 'image_url', image_url: { url: u } }))] });
  }
  throw new AgentError('long');
}
