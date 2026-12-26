// The making tab: a conversation with whichever AI the player connected, and the window to connect one.
import { $, el, get, post, toast, num, openDialog } from './ui.js';
import { S, on, emit, survival } from './state.js';

let job = null, chat = [], links = null, target = null, pics = [], tick = null, shown = null;
const DONE = { create_build: n => `${n || '건축물'} 설계`, edit_build: n => (n ? `${n} 고침` : '설계 고침'), look: () => '여러 방향에서 살펴봄', read_layer: () => '층을 하나씩 확인', get_spec: () => '지금 설계를 읽음', find_blocks: () => '쓸 블록을 찾음', get_player: () => '내 재료 확인', set_player: () => '내 재료 기록', check_resources: () => '필요한 재료 계산', fit_to_resources: () => '가진 재료에 맞춤', export_build: () => '게임용 파일로 저장', place_in_world: () => '월드에 넣음', list_builds: () => '건축물 목록 확인' };
const WHY = {
  signin: p => `${p}에 로그인되어 있지 않습니다. 터미널에서 로그인한 뒤 다시 보내주세요.`, missing: p => `${p}가 이 컴퓨터에 없습니다. 설치하거나 다른 AI를 연결하세요.`, key: () => 'API 키가 없거나 맞지 않습니다. AI 연결에서 확인해주세요.', credit: () => '이 계정에 남은 크레딧이 없습니다. 공급사 사이트에서 충전하거나 다른 AI로 바꾸세요.',
  limit: p => `${p} 사용 한도에 걸렸습니다. 나중에 다시 하거나 다른 AI로 바꾸세요.`, model: () => '이 모델은 쓸 수 없습니다. AI 연결에서 모델을 골라주세요.', offline: p => `${p}에 연결하지 못했습니다. 인터넷이나 로컬 서버가 켜져 있는지 확인해주세요.`, refused: () => 'AI가 이 요청을 받지 않았습니다. 표현을 바꿔 다시 적어보세요.',
  cut: () => '답이 너무 길어 중간에 끊겼습니다. 더 작게 나눠서 요청해보세요.', long: () => '작업이 너무 길어져 멈췄습니다. 이어서 요청하면 지금 상태에서 계속합니다.', tools: () => 'OpenCraft 도구를 AI에 연결하지 못했습니다. 앱을 다시 시작해보세요.', failed: () => '문제가 생겨 끝내지 못했습니다.', address: () => '서버 주소를 먼저 적어주세요.', provider: () => '먼저 AI를 연결해주세요.',
  busy: () => '지금 하는 일이 끝나면 보낼 수 있습니다.', attachment: () => '사진이 너무 크거나 지원하지 않는 형식입니다.', empty: () => '짓고 싶은 것을 적어주세요.',
};
const why = (code, name = 'AI') => (WHY[code] || WHY.failed)(name);
const current = () => links?.providers.find(p => p.id === links.current);
const NAMES = { custom: '직접 지정한 서버' }, nameOf = p => NAMES[p.id] || p.name;

// Conversation --------------------------------------------------------------
function doing() {
  const s = Math.floor((Date.now() - job.started) / 1000), time = s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초`;
  return `${job.doing === 'writing' ? `설계도 쓰는 중${job.wrote > 400 ? ` ${num(Math.round(job.wrote / 100) * 100)}자` : ''}` : job.doing === 'working' ? '블록으로 옮기는 중' : job.doing === 'answering' ? '정리하는 중' : '생각하는 중'}, ${time}`;
}
function live() {
  const out = [el('div', { className: 'mine', textContent: job.asked.text === '(picture)' ? `사진 ${job.asked.pictures}장` : job.asked.text })];
  let steps = null;
  for (const s of job.steps) {
    if (s.kind === 'say') { if (s.text.trim()) out.push(el('p', { className: 'ai', textContent: s.text.trim() })); steps = null; continue; }
    if (!steps) out.push(steps = el('div', { className: 'done' }));
    steps.append(el('span', { textContent: s.kind === 'note' ? '이 모델은 그림을 못 봐서 글로 확인합니다' : (DONE[s.tool] || (() => s.tool))(s.name) }));
  }
  if (job.state === 'running') out.push(el('div', { className: 'doing' }, el('span', { id: 'doing', textContent: doing() }), el('button', { type: 'button', className: 'plain', textContent: '멈추기', onclick: () => post('/api/job/stop') })));
  else if (job.state === 'failed') out.push(el('p', { className: 'bad' }, why(job.error.code, job.provider), job.error.detail && job.error.detail !== job.error.code ? el('small', { textContent: job.error.detail }) : null));
  else if (job.state === 'stopped') out.push(el('p', { className: 'soft', textContent: '멈췄습니다.' }));
  return out;
}
const past = c => (c.who === 'me' ? [el('div', { className: 'mine', textContent: c.text === '(picture)' ? `사진 ${c.pictures}장` : c.text })] : [c.text ? el('p', { className: 'ai', textContent: c.text }) : null, c.state === 'failed' ? el('p', { className: 'bad', textContent: why(c.error?.code, c.provider) }) : c.state === 'stopped' ? el('p', { className: 'soft', textContent: '멈췄습니다.' }) : null].filter(Boolean));

function ideas() {
  const list = target ? ['지붕을 더 가파르게 해줘', '옆에 작은 창고를 붙여줘', '벽을 더 밝은 색으로 바꿔줘'] : survival() ? ['내가 가진 재료로 지을 수 있는 집', '첫날 밤을 보낼 작은 오두막', '광산 입구에 붙은 대장간'] : ['호숫가에 있는 2층 통나무집', '깃발이 달린 언덕 위 작은 성', '벚나무가 있는 일본식 찻집'];
  return el('div', { className: 'start' }, el('h2', { textContent: target ? '무엇을 바꿀까요?' : '무엇을 지을까요?' }), el('p', { className: 'soft', textContent: target ? '말로 적으면 지금 건축물을 고칩니다.' : '말로 적거나, 마인크래프트 캡처나 건물 사진을 붙여넣으세요.' }),
    el('div', { className: 'ideas' }, ...list.map(t => el('button', { type: 'button', className: 'plain', textContent: t, onclick: () => { $('ask').value = t; grow(); $('ask').focus(); } }))),
    links && !current() ? el('div', { className: 'actions' }, el('button', { type: 'button', className: 'main', textContent: 'AI 연결하기', onclick: () => connect() })) : null);
}

/** A running or unsaved request belongs to the build it changes, or to the empty page when it makes a new one. */
const mineToo = () => job && (job.state === 'running' ? (job.build === target || job.saved === target) : !job.saved && !job.build && !target);
export function drawThread() {
  const t = $('thread'), low = t.scrollHeight - t.scrollTop - t.clientHeight < 80, kids = chat.flatMap(past);
  if (mineToo()) kids.push(...live());
  t.replaceChildren(...(kids.length ? kids : [ideas()]));
  if (kids.length && (low || shown !== target)) t.scrollTop = t.scrollHeight;
  shown = target;
  const p = current(), run = job?.state === 'running';
  $('who').textContent = p ? nameOf(p) : links ? 'AI 연결하기' : '';
  $('who').className = `quiet${p ? '' : ' none'}`;
  $('who').title = 'AI 연결 바꾸기';
  $('send').disabled = run;
  $('target').replaceChildren(...(S.B ? [el('button', { type: 'button', ariaPressed: String(!target), textContent: '새로 만들기', onclick: () => aimAt(null) }), el('button', { type: 'button', ariaPressed: String(!!target), textContent: `${S.B.name} 고치기`, onclick: () => aimAt(S.B.id) })] : []));
  clearInterval(tick);
  if (run) tick = setInterval(() => { const d = $('doing'); if (d) d.textContent = doing(); }, 1000);
}
async function aimAt(id) { target = id; chat = id ? await get(`/api/builds/${encodeURIComponent(id)}/chat`).catch(() => []) : []; drawThread(); }

const grow = () => { const a = $('ask'); a.style.height = 'auto'; a.style.height = `${Math.min(a.scrollHeight + 2, 180)}px`; };
/** Pictures are shrunk before they are sent: models do not see more detail than this. */
async function addPictures(files) {
  for (const f of [...files].filter(x => /^image\/(png|jpeg|webp)$/.test(x.type))) {
    if (pics.length >= 4) { toast('사진은 네 장까지 보낼 수 있습니다'); break; }
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let url = c.toDataURL('image/png');
      if (url.length > 4.5e6) url = c.toDataURL('image/jpeg', 0.9);
      pics.push({ type: url.slice(5, url.indexOf(';')), data: url.slice(url.indexOf(',') + 1), url });
    } catch { toast('이 사진은 열 수 없습니다'); }
  }
  drawPictures();
}
function drawPictures() { $('pics').replaceChildren(...pics.map((p, i) => el('button', { type: 'button', ariaLabel: `사진 ${i + 1} 빼기`, onclick: () => { pics.splice(i, 1); drawPictures(); } }, el('img', { src: p.url, alt: '' })))); }

$('attach').onclick = () => $('file').click();
$('file').onchange = e => { addPictures(e.target.files); e.target.value = ''; };
$('ask').oninput = grow;
$('ask').onpaste = e => { if (e.clipboardData.files.length) { e.preventDefault(); addPictures(e.clipboardData.files); } };
$('ask').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('composer').requestSubmit(); } };
for (const z of [$('stage'), $('panel')]) { z.ondragover = e => e.preventDefault(); z.ondrop = e => { e.preventDefault(); if (e.dataTransfer.files.length) addPictures(e.dataTransfer.files); }; }
$('who').onclick = () => connect();
$('composer').onsubmit = async e => {
  e.preventDefault();
  const text = $('ask').value.trim();
  if (!text && !pics.length) return $('ask').focus();
  if (!current()) return connect();
  try {
    await post('/api/job', { text, build: target, images: pics.map(({ type, data }) => ({ type, data })) });
    $('ask').value = ''; pics = []; drawPictures(); grow();
  } catch (x) { toast(why(x.message, nameOf(current()))); if (['signin', 'missing', 'key', 'address', 'offline', 'model'].includes(x.message)) connect(links.current); }
};

on('job', async j => {
  const ended = job?.state === 'running' && j?.state !== 'running';
  job = j;
  if (ended && S.reading) { S.reading = false; emit('draw'); if (j.state === 'failed') toast(why(j.error.code, j.provider)); else if (j.state === 'done') toast('사진에서 읽었습니다. 맞는지 한번 확인해주세요'); }
  if (ended && (j.saved || j.build)) await aimAt(j.saved || j.build); else drawThread();
});
on('opened', b => {
  // Follow the build on screen, unless the player is in the middle of asking for a new one.
  if (job?.state === 'running' && !job.build && target === null && !(b && job.saved === b.id)) return drawThread();
  aimAt(b?.id || null);
});
on('player', drawThread);
on('inventory-pictures', async ({ files, add }) => {
  if (!current()) return connect();
  const kept = pics; pics = [];
  await addPictures(files);
  const images = pics.map(({ type, data }) => ({ type, data })); pics = kept; drawPictures();
  if (!images.length) return;
  try {
    await post('/api/job', { text: `이 사진은 내 인벤토리나 상자입니다. 모든 칸의 아이템과 개수를 정확히 읽어서 ${add ? '지금 기록된 재료에 더해' : '내 재료로 기록해'} 주세요. 건축물은 만들지 마세요.`, build: null, images });
    S.reading = true; emit('draw');
  } catch (x) { toast(why(x.message, nameOf(current()))); }
});
on('settings', async () => { links = await get('/api/providers'); drawThread(); });

// Connecting an AI ----------------------------------------------------------
const ABOUT = {
  missing: () => '설치되어 있지 않음', signin: () => '로그인 필요', key: () => 'API 키 필요', offline: () => '실행 중이 아님', address: () => '주소 필요',
  ready: p => (p.bills ? `${p.bills} 사용량을 씀` : p.kind === 'cli' ? `쓸 수 있음${p.account ? `, ${p.account}` : ''}` : '쓸 수 있음'),
};
let openId = null;
async function save(p, patch) { try { links = await post('/api/providers', { id: p.id, ...patch }); drawThread(); drawConnect(); } catch (e) { toast(e.message); } }

function settingsFor(p) {
  const kids = [];
  if (p.state === 'missing') kids.push(el('p', { className: 'soft' }, `${p.name}를 먼저 설치해주세요. `, el('a', { href: p.site, target: '_blank', rel: 'noreferrer', textContent: '설치 안내 열기' })));
  if (p.state === 'signin') kids.push(el('p', { className: 'soft' }, '터미널에서 ', el('code', { textContent: p.signin }), ' 를 실행해 직접 로그인한 뒤 다시 확인해주세요. OpenCraft는 로그인 정보를 보지 않습니다.'));
  if (p.bills) kids.push(el('p', { className: 'warn', textContent: `이 컴퓨터의 ${p.name}는 ${p.bills} 계정으로 로그인되어 있어 ${p.bills} 사용량이 줄어듭니다.` }));
  if (p.custom) kids.push(el('label', {}, 'OpenAI 호환 주소', el('input', { className: 'field', value: p.url || '', placeholder: 'http://localhost:8000/v1', onchange: e => save(p, { url: e.target.value.trim() }) })));
  if (p.kind !== 'cli' && !p.local) {
    const box = el('input', { className: 'field', type: 'password', autocomplete: 'off', placeholder: p.hasKey ? '저장되어 있음. 바꾸려면 새 키 입력' : p.custom ? '필요한 경우에만' : 'API 키', onchange: e => e.target.value.trim() && save(p, { key: e.target.value.trim() }) });
    kids.push(el('label', {}, 'API 키', box), el('p', { className: 'soft' }, p.hasKey ? '키는 이 컴퓨터에만 저장됩니다. ' : `키는 이 컴퓨터에만 저장되고 ${p.custom ? '적은 주소로만' : `${p.name.replace(/ API$/, '')}에만`} 보냅니다. `, p.site && !p.hasKey ? el('a', { href: p.site, target: '_blank', rel: 'noreferrer', textContent: '키 만들기' }) : null, p.hasKey ? el('button', { type: 'button', className: 'quiet', textContent: '키 지우기', onclick: () => save(p, { key: '' }) }) : null));
  }
  if (p.state === 'ready') {
    const list = el('datalist', { id: 'models' }), box = el('input', { className: 'field', value: p.model || '', placeholder: p.kind === 'cli' ? '비워두면 그 도구의 기본 모델' : '모델 이름', onchange: e => save(p, { model: e.target.value.trim() }) });
    box.setAttribute('list', 'models');
    get(`/api/providers/${p.id}/models`).then(m => list.replaceChildren(...m.map(v => el('option', { value: v })))).catch(() => {});
    kids.push(el('label', {}, '모델', box, list));
  }
  if (p.local && p.state === 'offline') kids.push(el('p', { className: 'soft', textContent: `${p.name}를 켜고 도구를 쓸 수 있는 모델을 받은 뒤 다시 확인해주세요.` }));
  const usable = p.state === 'ready' && (p.kind === 'cli' || p.model);
  kids.push(el('div', { className: 'actions', style: 'margin:0' }, el('button', { type: 'button', className: 'main', disabled: !usable || links.current === p.id, textContent: links.current === p.id ? '지금 쓰는 중' : '이 AI로 만들기', onclick: async () => { await save(p, { use: true }); $('connect').close(); } }),
    p.kind === 'cli' || p.local ? el('button', { type: 'button', className: 'plain', textContent: '다시 확인', onclick: async () => { links = await get('/api/providers?fresh=1'); drawThread(); drawConnect(); } }) : null));
  return el('div', { className: 'set' }, ...kids);
}
const choice = p => el('div', { className: `choice${links.current === p.id ? ' on' : ''}` }, el('button', { type: 'button', ariaExpanded: String(openId === p.id), onclick: () => { openId = openId === p.id ? null : p.id; drawConnect(); } }, p.custom ? '직접 지정' : p.name, p.pick ? el('span', { className: 'pick', textContent: '추천' }) : null, el('small', { className: p.state === 'ready' && !p.bills ? 'good' : '', textContent: ABOUT[p.state](p) })), openId === p.id ? settingsFor(p) : null);

let paths = null;
function commands() {
  const run = `-- node "${paths.server}"`, line = (n, c) => el('div', {}, el('h2', { textContent: n }), el('div', { className: 'command' }, el('code', { textContent: c }), el('button', { type: 'button', className: 'plain', textContent: '복사', onclick: async () => { await navigator.clipboard.writeText(c); toast('복사했습니다'); } })));
  return el('details', {}, el('summary', { textContent: '다른 앱에서 OpenCraft 쓰기 (MCP)' }), el('div', { className: 'stack' }, el('p', { className: 'soft', textContent: '터미널에서 한 번만 실행하면 그 앱의 대화에서 바로 건축물을 만들 수 있습니다. 결과는 이 화면에 나타납니다.' }),
    line('Claude Code', `claude mcp add --scope user opencraft ${run}`), line('Codex', `codex mcp add opencraft ${run}`), line('Grok Build', `grok mcp add opencraft ${run}`), line('그 밖의 MCP 앱', JSON.stringify({ mcpServers: { opencraft: { command: 'node', args: [paths.server] } } }))));
}
function drawConnect() {
  if (!$('connect').open && !links) return;
  const at = $('connect').querySelector('.inside')?.scrollTop || 0, group = (title, note, list) => el('section', {}, el('h2', { textContent: title }), el('p', { className: 'soft', textContent: note }), el('div', { className: 'choices' }, ...list.map(choice))), all = links.providers;
  openDialog('connect', 'AI 연결', group('이 컴퓨터에 설치한 도구', '이미 쓰는 구독이나 계정을 그대로 씁니다. API 키가 필요 없습니다.', all.filter(p => p.kind === 'cli')),
    group('API 키로 연결', '쓴 만큼 공급사에 직접 요금을 냅니다.', all.filter(p => p.kind !== 'cli' && !p.local && !p.custom)), group('내 컴퓨터에서 도는 모델', '무료이고 인터넷이 없어도 되지만, 큰 모델이 아니면 결과가 거칠 수 있습니다.', all.filter(p => p.local || p.custom)), commands());
  $('connect').querySelector('.inside').scrollTop = at;
}
async function connect(id) {
  paths ||= await get('/api/connect');
  links ||= await get('/api/providers');
  openId = id ?? openId ?? links.current;
  drawConnect();
}

get('/api/providers').then(l => { links = l; drawThread(); });
get('/api/job').then(j => { if (j) { job = j; drawThread(); } });
