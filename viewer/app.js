import { initCatalog, block, isPlant } from '/src/blocks.js';
import { initItems } from '/src/items.js';
import { tileFor, draw as texture } from '/src/textures.js';
import { stepsOf, kindOf, layerOf } from '/src/steps.js';
import { simulate, CANNOT } from '/src/survival.js';
import { t, itemName } from './lang.js';
import { $, el, icon, num, get, post, toast } from './ui.js';
import { S, on, emit, survival, partOn, layerName } from './state.js';
import { createScene } from './scene.js';

const [blocks, items] = await Promise.all([get('/blocks.json'), get('/items.json')]);
initCatalog(blocks); initItems(items);
await Promise.all([import('./items-page.js'), import('./make.js')]);
const scene = createScene($('view'), $('stage'));

// Counting -------------------------------------------------------------------
/** Steps depend on the build and the chosen parts; the simulation also on what the player owns. */
function recount() {
  const { B } = S;
  S.steps = stepsOf(B, partOn);
  S.placedAt = new Int32Array(B.blocks.length).fill(1e9);
  S.steps.forEach((s, n) => s.cells.forEach(i => { S.placedAt[i] = n; }));
  for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i] && kindOf(B, i) === 'terrain') S.placedAt[i] = -1;
  S.step = Math.min(S.step, Math.max(0, S.steps.length - 1));
  S.sim = survival() ? simulate(B, S.player.items, S.steps) : null;
}
const visible = i => partOn(i) && (S.view === 'layer' ? layerOf(S.B, i) <= S.level : S.view === 'steps' ? S.placedAt[i] <= S.step : S.view === 'explode' ? kindOf(S.B, i) === 'build' : true);
const lacking = () => (S.sim && S.ghost && Object.keys(S.player.items).length ? i => S.sim.state[i] === CANNOT : null);

// Drawing --------------------------------------------------------------------
let queued = false;
function refresh() {
  if (queued || !S.B) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    scene.draw({ show: visible, missing: lacking(), explode: S.view === 'explode', cur: S.view === 'layer' ? S.level : -1, marked: S.view === 'steps' ? S.steps[S.step]?.cells || [] : [] });
    panels();
    emit('draw');
  });
}
const aim = jump => scene.aim(i => partOn(i) && (S.view !== 'explode' || kindOf(S.B, i) === 'build'), { gap: S.view === 'explode' ? +$('gap').value : 0, jump });

function panels() {
  const { B, sim } = S, layer = S.view === 'layer', steps = S.view === 'steps';
  $('planBox').hidden = !(layer || steps);
  if (layer || steps) plan(layer ? S.level : S.steps[S.step]?.y ?? 0);
  $('scrub').hidden = !layer;
  $('gapBox').hidden = S.view !== 'explode';
  $('ghostBox').hidden = !sim || sim.placed === sim.total || !Object.keys(S.player.items).length;
  $('step').hidden = !steps || !S.steps.length;
  $('level').max = B.size[1] - 1; $('level').value = S.level;
  $('levelText').textContent = layerName(S.level);
  if (steps && S.steps.length) {
    const s = S.steps[S.step], r = sim?.steps[S.step], short = new Map(r?.lacking.map(l => [l.name, l.count]));
    $('stepTitle').textContent = `${B.partNames[s.part]}, ${layerName(s.y)}`;
    $('stepInfo').textContent = t(`Step ${S.step + 1} of ${S.steps.length}`, `${S.step + 1} / ${S.steps.length}단계`);
    $('stepItems').replaceChildren(...s.items.map(m => el('li', { title: itemName(m.name), className: short.has(m.name) ? 'short' : '' }, icon(m.name), `${itemName(m.name)} ${m.count}${short.has(m.name) ? t(` (${short.get(m.name)} short)`, ` (${short.get(m.name)}개 모자람)`) : ''}`)));
    $('stepState').hidden = !(r && r.done < r.count && Object.keys(S.player.items).length);
    $('stepState').textContent = r ? t(`What you own covers ${r.done} of the ${r.count} blocks in this step.`, `가진 재료로는 이 단계의 ${r.count}개 중 ${r.done}개까지 놓을 수 있습니다.`) : '';
    $('prev').disabled = S.step === 0; $('next').disabled = S.step === S.steps.length - 1;
    $('stepBar').max = S.steps.length; $('stepBar').value = S.step + 1;
    $('play').textContent = playing ? t('Stop', '멈추기') : t('Play the build', '짓는 과정 재생');
  }
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-selected', b.dataset.mode === S.view);
  for (const b of document.querySelectorAll('#game button')) b.setAttribute('aria-checked', b.dataset.game === S.player.mode);
}

let planState = null;
function plan(y) {
  const { B } = S, [W, , L] = B.size, cur = S.view === 'steps' ? S.steps[S.step] : null, kind = cur?.late ? 'landscape' : 'build', miss = lacking();
  let x0 = W, x1 = -1, z0 = L, z1 = -1;
  for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i] && partOn(i) && kindOf(B, i) === kind) { const [x, , z] = scene.xyz(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (x1 < 0) [x0, x1, z0, z1] = [0, W - 1, 0, L - 1];
  x0 = Math.max(0, x0 - 1); z0 = Math.max(0, z0 - 1); x1 = Math.min(W - 1, x1 + 1); z1 = Math.min(L - 1, z1 + 1);
  const w = x1 - x0 + 1, l = z1 - z0 + 1, c = $('plan'), px = Math.max(8, Math.min(40, Math.floor(680 / Math.max(w, l)))), g = c.getContext('2d');
  c.width = w * px; c.height = l * px;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#e7e9e2'; g.fillRect(0, 0, c.width, c.height);
  const tiles = new Map(), at = (x, yy, z) => (yy < 0 ? 0 : B.blocks[(yy * L + z) * W + x]);
  const img = id => {
    if (!tiles.has(id)) { const o = el('canvas', { width: 16, height: 16 }), r = block(B.palette[id]); o.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(texture(tileFor(r, isPlant(r) ? 'side' : 'top'))), 16, 16), 0, 0); tiles.set(id, o); }
    return tiles.get(id);
  };
  const now = new Set(cur?.cells);
  g.setTransform(1, 0, 0, 1, -x0 * px, -z0 * px);
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = (y * L + z) * W + x, id = at(x, y, z), shown = id && visible(i), under = at(x, y - 1, z);
    if (!shown && under && partOn(i - W * L)) { g.globalAlpha = 0.22; g.drawImage(img(under), x * px, z * px, px, px); g.globalAlpha = 1; }
    if (!shown) continue;
    if (cur && !now.has(i)) g.globalAlpha = 0.45;
    g.drawImage(img(id), x * px, z * px, px, px);
    g.globalAlpha = 1;
    const r = block(B.palette[id]);
    if (r.props.facing && r.name.endsWith('_stairs')) { // the arrow points up the stair
      const [dx, dz] = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[r.props.facing], cx = (x + 0.5) * px, cz = (z + 0.5) * px, h = px * 0.3;
      g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, px / 9); g.beginPath();
      g.moveTo(cx + dx * -h * 0.5 - dz * h, cz + dz * -h * 0.5 - dx * h); g.lineTo(cx + dx * h * 0.6, cz + dz * h * 0.6); g.lineTo(cx + dx * -h * 0.5 + dz * h, cz + dz * -h * 0.5 + dx * h); g.stroke();
    }
    if (miss?.(i)) { g.fillStyle = 'rgba(214, 226, 240, .72)'; g.fillRect(x * px, z * px, px, px); g.strokeStyle = '#b4501f'; g.lineWidth = Math.max(1.5, px / 10); g.beginPath(); g.moveTo(x * px + px * 0.3, z * px + px * 0.3); g.lineTo(x * px + px * 0.7, z * px + px * 0.7); g.moveTo(x * px + px * 0.7, z * px + px * 0.3); g.lineTo(x * px + px * 0.3, z * px + px * 0.7); g.stroke(); }
    if (now.has(i)) { g.strokeStyle = '#ffb400'; g.lineWidth = 2; g.strokeRect(x * px + 1, z * px + 1, px - 2, px - 2); }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.strokeStyle = 'rgba(0,0,0,.13)'; g.lineWidth = 1; g.beginPath();
  for (let x = 0; x <= w; x++) { g.moveTo(x * px + 0.5, 0); g.lineTo(x * px + 0.5, c.height); }
  for (let z = 0; z <= l; z++) { g.moveTo(0, z * px + 0.5); g.lineTo(c.width, z * px + 0.5); }
  g.stroke();
  $('planTitle').textContent = t(`${layerName(y)}: floor plan, north is up`, `${layerName(y)} 평면도 (위쪽이 북쪽)`);
  if (!planState || planState.y !== y) $('planHover').textContent = t('Point at a square to see its block', '칸을 가리키면 블록 이름이 나옵니다');
  planState = { y, W, L, x0, z0, w, l };
}
$('plan').onpointermove = e => {
  if (!planState) return;
  const r = e.target.getBoundingClientRect(), { y, W, L, x0, z0, w, l } = planState, k = Math.min(r.width / w, r.height / l), x = Math.floor((e.clientX - r.left - (r.width - w * k) / 2) / k), z = Math.floor((e.clientY - r.top - (r.height - l * k) / 2) / k);
  if (x < 0 || z < 0 || x >= w || z >= l) return;
  const i = (y * L + z + z0) * W + x + x0, id = S.B.blocks[i];
  $('planHover').textContent = id && visible(i) ? t(`${itemName(block(S.B.palette[id]).name)} (${x + 1} from the left, ${z + 1} from the top)${lacking()?.(i) ? ', not enough' : ''}`, `${itemName(block(S.B.palette[id]).name)} (왼쪽에서 ${x + 1}, 위에서 ${z + 1})${lacking()?.(i) ? ', 재료 모자람' : ''}`) : t('Empty', '빈칸');
};

// Parts tab --------------------------------------------------------------------
const KIND = { lantern: t('A lantern has nothing to hang from or stand on', '랜턴이 매달리거나 놓일 곳이 없습니다'), 'door-floor': t('There is no floor under a door', '문 아래에 바닥이 없습니다'), 'door-blocked': t('A door is blocked', '문 앞이 블록으로 막혀 있습니다'), plant: t('A plant is not on soil', '식물이 흙 위에 있지 않습니다'), 'wall-mounted': t('Something on a wall has no block behind it', '벽에 붙일 블록이 뒤에 없습니다'), falling: t('Sand or gravel will fall', '모래나 자갈이 떨어집니다'), floating: t('Something floats in the air', '공중에 떠 있는 부분이 있습니다') };
let ground = false;
function drawParts() {
  const { B } = S, id = encodeURIComponent(B.id), counts = B.partNames.map(() => 0), out = [], sec = (t, ...kids) => out.push(el('section', {}, el('div', { className: 'head' }, el('h2', { textContent: t })), ...kids)), newest = B.versions.at(-1);
  for (let i = 0; i < B.blocks.length; i++) if (B.blocks[i]) counts[B.parts[i]]++;
  if (B.warnings.length) sec(t('Worth checking', '확인할 점'), ...B.warnings.map(w => el('p', { className: 'warn', textContent: `${KIND[w.kind] || w.text}${w.count > 1 ? t(` (${w.count} places)`, ` (${w.count}곳)`) : ''}` })));
  sec(t('Parts to show', '보일 부분'), el('ul', { className: 'rows' }, ...B.partNames.map((n, i) => { const c = el('input', { type: 'checkbox', checked: !S.off.has(i), id: `part${i}`, onchange: () => { c.checked ? S.off.delete(i) : S.off.add(i); recount(); refresh(); } }); return el('li', {}, c, el('label', { htmlFor: `part${i}`, textContent: n }), el('span', { className: 'n soft', textContent: num(counts[i]) })); })));
  if (B.versions.length > 1) sec(t('Versions', '버전'), el('div', { className: 'actions', style: 'margin:0' }, el('select', { className: 'plain', ariaLabel: t('Choose a version', '버전 고르기'), onchange: e => open(B.id, true, +e.target.value) }, ...[...B.versions].reverse().map(v => el('option', { value: v, selected: v === B.version, textContent: v === newest ? t(`Version ${v} (newest)`, `버전 ${v} (최신)`) : t(`Version ${v}`, `버전 ${v}`) }))),
    B.version !== newest ? el('button', { type: 'button', className: 'main', textContent: t('Go back to this version', '이 버전으로 되돌리기'), onclick: async () => { await post(`/api/builds/${id}/restore`, { version: B.version }); toast(t(`Back to how version ${B.version} looked`, `버전 ${B.version}의 모습으로 되돌렸습니다`)); } }) : null));
  const file = { litematic: ['Litematica', survival() ? t('Build it yourself along a hologram in the game. Best for survival.', '게임 안에서 홀로그램을 보며 직접 짓습니다. 서바이벌에 가장 알맞습니다.') : t('Build along a hologram in the game.', '게임 안에서 홀로그램을 보며 짓습니다.')], datapack: [t('Data pack', '데이터팩'), t('One command builds it, no mods needed. Cheats must be on.', '모드 없이 명령어 한 줄로 지어줍니다. 치트가 켜져 있어야 합니다.')], schem: ['WorldEdit', t('One paste builds it. Needs WorldEdit.', '붙여넣기 한 번으로 짓습니다. WorldEdit이 필요합니다.')] };
  const world = S.player.source?.type === 'world' ? S.player.source : null, how = el('div');
  sec(t('Take it into the game', '게임으로 가져가기'), el('div', { className: 'choices' }, ...(survival() ? ['litematic', 'datapack', 'schem'] : ['datapack', 'schem', 'litematic']).map(f => el('a', { className: 'choice', style: 'display:block;padding:10px 14px;color:inherit;text-decoration:none;font-weight:600', href: `/api/builds/${id}/export?format=${f}&v=${B.version}${ground ? '&ground=1' : ''}` }, file[f][0], el('small', { style: 'display:block;font-weight:400', textContent: file[f][1] })))),
    el('label', { style: 'display:flex;gap:8px;align-items:center;margin-top:10px' }, el('input', { type: 'checkbox', checked: ground, onchange: e => { ground = e.target.checked; drawParts(); } }), t('Include the land', '땅까지 함께 넣기')),
    world ? el('div', { className: 'actions' }, el('button', { type: 'button', className: 'plain', textContent: t(`Add the data pack to “${world.name}”`, `“${world.name}” 월드에 데이터팩 넣기`), onclick: async () => { try { const r = await post(`/api/builds/${id}/place`, { version: B.version }); how.replaceChildren(el('p', { style: 'margin-top:10px', textContent: t('Added. In the game, stand in front of the spot, face north and type these in order. Blocks already in that space are cleared.', '넣었습니다. 게임에서 지을 자리 앞에 북쪽을 보고 서서 차례로 입력하세요. 건물이 들어갈 자리에 있던 블록은 지워집니다.') }), ...r.commands.map(c => el('p', {}, el('code', { textContent: c })))); } catch (e) { toast(e.message); } } })) : null, how);
  $('parts').replaceChildren(...out);
}

// Actions ----------------------------------------------------------------------
let playing = null;
function halt() { clearInterval(playing); playing = null; }
function setView(v) { halt(); S.view = v; aim(); refresh(); }
const setLevel = v => { S.level = Math.max(0, Math.min(S.B.size[1] - 1, v)); refresh(); };
const setStep = v => { S.step = Math.max(0, Math.min(S.steps.length - 1, v)); refresh(); };
/** Watch the build go up. In survival it stops where the resources do. */
function play() {
  if (playing) { halt(); return refresh(); }
  const rich = i => !S.sim || S.sim.steps[i].done >= S.sim.steps[i].count, owns = Object.keys(S.player.items).length;
  if (S.step >= S.steps.length - 1 || (S.sim && owns && !rich(S.step))) S.step = 0;
  playing = setInterval(() => {
    if (S.sim && owns && !rich(S.step) && !S.steps[S.step].late) { halt(); toast(t('This is as far as your materials go', '가진 재료로는 여기까지 지을 수 있습니다')); } else if (S.step >= S.steps.length - 1) halt(); else S.step++;
    refresh();
  }, Math.max(70, Math.min(420, 14000 / S.steps.length)));
  refresh();
}
// Over the picture -----------------------------------------------------------------
let overlay = false;
const mix = () => { $('over').style.opacity = $('mix').value / 100; };
function fitPicture() { const p = $('refPic'); if (!overlay || !p.naturalWidth) return; Object.assign($('over').style, Object.fromEntries(Object.entries(scene.frame(p.naturalWidth / p.naturalHeight)).map(([k, v]) => [k, `${v}px`]))); }
/** Look from where the picture was taken, with the picture on top. */
async function lay() {
  const p = $('refPic');
  try { await p.decode(); } catch { return toast(t('Could not open the picture', '사진을 열지 못했습니다')); }
  halt(); S.view = 'all'; overlay = true;
  scene.pose(S.B.camera, p.naturalWidth / p.naturalHeight);
  $('over').src = p.src; $('over').hidden = $('blend').hidden = false; $('ref').hidden = $('foot').hidden = true;
  fitPicture(); mix(); refresh();
}
function unlay(quiet) {
  overlay = false;
  scene.pose(null);
  $('over').hidden = $('blend').hidden = true; $('ref').hidden = !S.B.hasReference; $('foot').hidden = false;
  if (!quiet) { aim(true); refresh(); }
}
$('lay').onclick = lay;
$('unlay').onclick = () => unlay();
$('mix').oninput = mix;
new ResizeObserver(fitPicture).observe($('stage'));

function tab(t) {
  for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', b.dataset.tab === t);
  for (const p of ['make', 'items', 'parts']) $(p).hidden = p !== t;
  try { localStorage.setItem('tab', t); } catch { /* private window */ }
}
for (const b of document.querySelectorAll('#modes button')) b.onclick = () => S.B && setView(b.dataset.mode);
for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => tab(b.dataset.tab);
for (const b of document.querySelectorAll('#game button')) b.onclick = () => { if (b.dataset.game === S.player.mode) return; if (b.dataset.game === 'survival') tab('items'); post('/api/player', { mode: b.dataset.game }).then(gotPlayer); };
$('ghost').onchange = e => { S.ghost = e.target.checked; refresh(); };
$('gap').oninput = () => aim();
$('level').oninput = e => setLevel(+e.target.value);
$('up').onclick = () => setLevel(S.level + 1);
$('down').onclick = () => setLevel(S.level - 1);
$('prev').onclick = () => { halt(); setStep(S.step - 1); };
$('next').onclick = () => { halt(); setStep(S.step + 1); };
$('play').onclick = play;
$('builds').onchange = e => open(e.target.value);
addEventListener('keydown', e => {
  if (overlay && e.key === 'Escape') return unlay();
  if (!S.B || overlay || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (k.length === 1 && '1234'.includes(k)) setView(['all', 'layer', 'explode', 'steps'][k - 1]);
  else if (S.view === 'layer' && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); setLevel(S.level + (k === 'ArrowUp' ? 1 : -1)); } else if (S.view === 'steps' && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); halt(); setStep(S.step + (k === 'ArrowRight' ? 1 : -1)); }
});

// Data ---------------------------------------------------------------------------
function gotPlayer(p) {
  const other = p.mode !== S.player.mode;
  S.player = p;
  if (S.B) { recount(); drawParts(); refresh(); }
  if (other) halt();
  emit('player');
}
async function open(id, keep, version) {
  let d;
  try { d = await get(`/api/builds/${encodeURIComponent(id)}${version ? `?v=${version}` : ''}`); } catch (e) { return toast(e.message); }
  const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), old = S.B, same = keep && old?.id === d.id, sized = same && old.size.join() === d.size.join();
  halt();
  S.B = { ...d, blocks: new Uint16Array(raw(d.blocks).buffer), parts: raw(d.parts) };
  if (!same) { S.off.clear(); S.step = 0; } else S.off = new Set([...S.off].filter(i => i < d.partNames.length));
  if (!sized) S.level = Math.min(d.size[1] - 1, Math.max(0, -d.origin[1] + 3));
  scene.setBuild(S.B, !same);
  recount();
  if (!sized) aim(!same);
  document.title = `${d.name} - OpenCraft`;
  $('facts').textContent = t(`${d.size[0]} × ${d.size[2]}, ${d.size[1]} high, ${num(d.count)} blocks`, `${d.size[0]} × ${d.size[2]}칸, 높이 ${d.size[1]}, 블록 ${num(d.count)}개`);
  const laid = overlay;
  if (laid) unlay(true);
  $('ref').hidden = !d.hasReference;
  if (d.hasReference) $('refPic').src = `/api/builds/${encodeURIComponent(d.id)}/reference?t=${d.version}`;
  $('lay').hidden = !d.camera;
  if (laid && same && d.camera) lay();
  $('builds').value = d.id;
  history.replaceState(null, '', `#${encodeURIComponent(d.id)}`);
  drawParts();
  refresh();
  if (!same) emit('opened', S.B);
}
async function start(prefer) {
  const all = await get('/api/builds');
  $('builds').hidden = !all.length;
  $('foot').hidden = !all.length;
  $('builds').replaceChildren(...all.map(b => el('option', { value: b.id, textContent: b.name })));
  const want = prefer || decodeURIComponent(location.hash.slice(1));
  if (all.length) await open(all.some(b => b.id === want) ? want : all[0].id, !!prefer); else emit('opened', null);
}
const heard = { build: e => start(e.id), player: () => get('/api/player').then(gotPlayer), settings: () => emit('settings'), job: e => emit('job', e.job) };
new EventSource('/api/events').onmessage = m => { const e = JSON.parse(m.data); heard[e.type]?.(e); };

let first = 'make';
try { first = localStorage.getItem('tab') || first; } catch { /* private window */ }
tab(['make', 'items', 'parts'].includes(first) ? first : 'make');
S.player = await get('/api/player');
await start();
emit('player');
