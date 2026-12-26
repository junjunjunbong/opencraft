// The materials tab: a plain list in creative; in survival, how far the player's own resources go.
import { materials, collect, alternatives } from '/src/items.js';
import { kindOf } from '/src/steps.js';
import { plan, impossible } from '/src/survival.js';
import { ko, parseItems, searchItems, findItem } from '/src/names.js';
import { $, el, icon, num, stacks, get, post, toast, openDialog } from './ui.js';
import { S, on, emit, survival, partOn, layerName } from './state.js';

const page = $('items');
const HOW = { craft: '제작대', cut: '석재 절단기', smelt: '화로', strip: '도끼로 껍질 벗기기', wet: '물에 적시기', shear: '가위', fill: '양동이에 담기', grow: '뼛가루로 키우기' };
// Where raw materials come from, for the ones a builder usually has to go and get.
const WHERE = [
  [/^(crimson|warped)_stem$/, '네더의 숲'], [/_log$/, '나무 베기'], [/^cobblestone$/, '돌을 곡괭이로 캐기'], [/^cobbled_deepslate$|^tuff$/, '높이 0 아래에서 캐기'], [/^sand$/, '사막, 해변'], [/^red_sand$/, '악지'], [/^gravel$/, '강바닥, 산'], [/^clay_ball$/, '강과 늪 바닥의 점토'],
  [/^(granite|diorite|andesite)$/, '땅속에서 캐기'], [/^calcite$|^amethyst/, '자수정 정동'], [/dripstone/, '점적석 동굴'], [/^raw_iron$/, '산, 높이 16 부근의 철 광석'], [/^raw_copper$/, '높이 48 부근의 구리 광석'], [/^raw_gold$/, '높이 -16 부근의 금 광석'], [/^coal$/, '산의 석탄 광석'], [/^diamond$|^redstone$/, '높이 -59 부근'], [/^lapis_lazuli$/, '높이 0 부근'], [/^emerald$/, '산 지형의 광석'],
  [/^(quartz|netherrack|blackstone|glowstone_dust|soul_sand|soul_soil|nether_wart|magma_block)$/, '네더'], [/^basalt$/, '네더의 현무암 삼각주'], [/^white_wool$/, '양털 깎기'], [/^string$/, '거미 잡기'], [/^leather$/, '소 잡기'], [/^bone$/, '스켈레톤 잡기'], [/^slime_ball$/, '늪의 슬라임'], [/^ink_sac$/, '오징어 잡기'], [/^honeycomb$/, '벌집을 가위로 자르기'], [/^sugar_cane$/, '물가'], [/^wheat$/, '밀 농사'], [/^bamboo$/, '정글'],
  [/^prismarine_/, '바다 유적'], [/^ender_pearl$/, '엔더맨 잡기'], [/^blaze_rod$/, '네더 요새'], [/^obsidian$/, '다이아몬드 곡괭이로 캐기'], [/^flint$/, '자갈 캐기'], [/^snowball$/, '눈 덮인 곳'], [/^lily_pad$/, '늪'], [/moss/, '무성한 동굴'], [/^cactus$/, '사막'], [/^resin_clump$/, '창백한 정원'],
];
const where = n => (collect(n) === 'silk' ? '섬세한 손길로 캐기' : collect(n) === 'shears' ? '가위로 자르기' : WHERE.find(([re]) => re.test(n))?.[1] || '');
const row = (name, right, note, cls = '') => el('li', {}, icon(name), el('span', { title: name }, ko(name), note ? el('small', { textContent: note }) : null), el('span', { className: `n ${cls}` }, ...(Array.isArray(right) ? right : [right])));
const amount = (name, n) => [num(n), stacks(name, n) ? el('small', { textContent: stacks(name, n) }) : null].filter(Boolean);
const section = (title, right, ...kids) => el('section', {}, el('div', { className: 'head' }, el('h2', { textContent: title }), right), ...kids);

function creative() {
  const layer = S.view === 'layer', pick = kind => materials(S.B, i => partOn(i) && (!layer || Math.floor(i / (S.B.size[0] * S.B.size[2])) === S.level) && kindOf(S.B, i) === kind).map(m => row(m.name, amount(m.name, m.count)));
  const main = pick('build'), green = pick('landscape');
  return [section(layer ? `${layerName(S.level)} 재료` : '건물 재료', null, el('ul', { className: 'rows' }, ...main, ...(green.length ? [el('li', { className: 'sub', textContent: '조경 재료' }), ...green] : [])),
    ...(main.length || green.length ? [] : [el('p', { className: 'soft', textContent: '이 층에는 놓을 블록이 없습니다.' })])),
  el('p', { className: 'soft', textContent: '서바이벌로 바꾸면 가진 재료로 어디까지 지을 수 있는지 계산합니다.' })];
}

const swappedNote = () => el('button', { type: 'button', className: 'plain', textContent: '원래 재료로 되돌리기', onclick: async () => {
  // The newest version without swaps is the design as it was before fitting.
  for (const v of [...S.B.versions].reverse()) { const b = await get(`/api/builds/${encodeURIComponent(S.B.id)}?v=${v}`); if (!b.swapped) { await post(`/api/builds/${encodeURIComponent(S.B.id)}/restore`, { version: v }); return toast('원래 재료로 되돌렸습니다'); } }
} });

async function fit(e) {
  e.target.disabled = true;
  try {
    const r = await post(`/api/builds/${encodeURIComponent(S.B.id)}/fit`);
    if (!r.version) return toast('가진 재료 중에는 더 나은 대안이 없습니다');
    toast(`${r.changes.slice(0, 2).map(c => `${ko(c.from[0])} 대신 ${ko(c.to[0])}`).join(', ')}${r.changes.length > 2 ? ` 등 ${r.changes.length}가지를` : '로'} 바꿨습니다`);
  } catch (x) { toast(x.message); } finally { e.target.disabled = false; }
}

function own() {
  const { items, source, strangers } = S.player, odd = new Set(strangers), list = Object.entries(items).filter(([n]) => !odd.has(n)).sort((a, b) => b[1] - a[1]);
  const from = source?.type === 'world' ? `“${source.name}”에서 불러옴` : source?.type === 'ai' ? 'AI가 기록함' : '';
  const box = el('textarea', { className: 'field', rows: 2, placeholder: '참나무 원목 64, 조약돌 3세트', ariaLabel: '가진 재료 적기' }), hint = el('div', { className: 'chips', hidden: true });
  box.oninput = () => {
    const last = /[^,\n;]*$/.exec(box.value)[0], word = last.replace(/\s*[\d,.]+\s*(세트|셋|스택|개)?\s*$/, '').trim(), found = word && !findItem(word) ? searchItems(word, 4) : [];
    hint.hidden = !found.length;
    hint.replaceChildren(...found.map(n => el('button', { type: 'button', textContent: ko(n), onclick: () => { box.value = `${box.value.slice(0, box.value.length - last.length)}${/^\s/.test(last) ? ' ' : ''}${ko(n)} `; hint.hidden = true; box.focus(); } })));
  };
  const put = async add => {
    const { items: read, unknown } = parseItems(box.value);
    if (Object.keys(read).length) { await post('/api/player', { items: read, add }); box.value = unknown.join(', '); }
    if (unknown.length) toast(`찾지 못한 이름: ${unknown.join(', ')}`);
  };
  const line = ([n, c]) => row(n, [el('input', { type: 'number', min: 0, value: c, ariaLabel: `${ko(n)} 개수`, onchange: e => post('/api/player', { items: { ...items, [n]: Math.max(0, Math.floor(+e.target.value || 0)) } }) })], stacks(n, c));
  const kids = [el('div', { className: 'stack' }, box, hint, el('div', { className: 'actions' }, el('button', { type: 'button', className: 'plain', textContent: '더하기', onclick: () => put(true) }), el('button', { type: 'button', className: 'plain', textContent: '월드에서 불러오기', onclick: worlds }), list.length ? el('button', { type: 'button', className: 'quiet', textContent: '모두 비우기', onclick: () => post('/api/player', { items: {} }) }) : null))];
  if (list.length) kids.push(el('details', { open: list.length <= 12, style: 'margin-top:16px' }, el('summary', {}, `${list.length}가지 보기`, odd.size ? el('small', { textContent: `새 버전 아이템 ${odd.size}가지는 계산에서 뺍니다` }) : null), el('ul', { className: 'rows' }, ...list.map(line))));
  return section('내 재료', el('small', { textContent: from }), ...kids);
}

function survivalPage() {
  const { B, sim, player } = S, needs = materials(B, i => partOn(i) && kindOf(B, i) === 'build'), p = plan(needs, player.items), empty = !Object.keys(player.items).length, no = impossible(B), full = sim.placed === sim.total;
  const out = [], pct = Math.floor(sim.share * 100);
  if (no.length) out.push(el('p', { className: 'bad' }, `서바이벌에서 구할 수 없는 블록이 있습니다: ${no.map(m => ko(m.name)).join(', ')}`));
  if (empty) out.push(el('section', {}, el('p', { id: 'share', textContent: '가진 재료를 알려주면 어디까지 지을 수 있는지 계산합니다' }), el('p', { className: 'soft', textContent: '월드에서 인벤토리와 주변 상자를 불러오거나 직접 적을 수 있습니다. 만들기에서 인벤토리 캡처를 보여줘도 됩니다.' })), own());
  else {
    const at = S.steps[sim.stuck], lack = sim.steps[sim.stuck]?.lacking[0];
    out.push(el('section', {}, el('p', { id: 'share', textContent: full ? '가진 재료로 끝까지 지을 수 있습니다' : `가진 재료로 ${pct}%까지 지을 수 있습니다` }), el('progress', { className: 'good', max: sim.total || 1, value: sim.placed }),
      at ? el('p', { id: 'where', className: 'soft', textContent: `블록 ${num(sim.total)}개 중 ${num(sim.placed)}개. ${B.partNames[at.part]}의 ${layerName(at.y)}에서 ${ko(lack.name)}부터 모자랍니다.` }) : null,
      el('div', { className: 'actions' }, full ? null : el('button', { type: 'button', className: B.swapped ? 'plain' : 'main', textContent: '가진 재료에 맞추기', onclick: fit }), B.swapped ? swappedNote() : null)));
  }
  if (p.missing.length) out.push(section(empty ? '모아야 할 재료' : '더 모아야 할 재료', null, el('ul', { className: 'rows' }, ...p.missing.map(m => row(m.name, amount(m.name, m.count), where(m.name), empty ? '' : 'short')))));
  const tools = [...p.tools].filter(t => t === 'silk' || t === 'shears' || t === 'axe').map(t => ({ silk: '섬세한 손길이 붙은 도구', shears: '가위', axe: '도끼' })[t]);
  if (p.crafts.length) out.push(el('section', {}, el('details', {}, el('summary', {}, '만드는 순서', el('small', { textContent: `${p.crafts.length}가지${p.fuel ? `, 연료로 석탄 ${num(p.fuel)}개쯤` : ''}` })),
    el('ul', { className: 'rows' }, ...p.crafts.map(c => row(c.item, amount(c.item, c.count), `${Object.entries(c.need).map(([k, n]) => `${ko(alternatives(k)[0])}${alternatives(k).length > 1 ? ' 등' : ''} ${num(n)}`).join(', ')} (${HOW[c.how]})`))), tools.length ? el('p', { className: 'soft', textContent: `필요한 도구: ${tools.join(', ')}` }) : null)));
  if (!empty) out.push(own());
  out.push(el('section', {}, el('details', {}, el('summary', { textContent: '건물에 들어가는 전체 재료' }), el('ul', { className: 'rows' }, ...needs.map(m => { const h = player.items[m.name] || 0; return row(m.name, [`${num(Math.min(h, m.count))} / ${num(m.count)}`], '', h >= m.count ? 'good' : ''); })))));
  return out;
}

export function drawItems() {
  if (!S.B) return;
  const at = page.scrollTop, open = [...page.querySelectorAll('details')].map(d => [d.querySelector('summary').firstChild.textContent.replace(/\d+/g, ''), d.open]);
  page.replaceChildren(...(survival() ? survivalPage() : creative()));
  for (const d of page.querySelectorAll('details')) { const o = open.find(([t]) => t === d.querySelector('summary').firstChild.textContent.replace(/\d+/g, '')); if (o) d.open = o[1]; }
  page.scrollTop = at;
}
on('draw', drawItems);

async function worlds() {
  const near = el('input', { type: 'checkbox', checked: true }), path = el('input', { className: 'field', placeholder: '월드 폴더 경로', ariaLabel: '월드 폴더 경로' }), list = el('div', { className: 'choices' }, el('p', { className: 'soft', textContent: '이 컴퓨터의 월드를 찾는 중입니다.' }));
  const load = async p => {
    try {
      const { world: w } = await post('/api/player/world', { path: p, near: near.checked }), n = o => `${num(o.count)}개`;
      $('worlds').close();
      toast(`${w.name}: 가진 것 ${n(w.carried)}, 엔더 상자 ${n(w.ender)}${near.checked ? `, 주변 상자 ${num(w.stored.boxes)}개에서 ${n(w.stored)}` : ''}${w.notes.length ? '. 상자는 읽지 못했습니다' : ''}`);
    } catch (e) { toast(/level\.dat/.test(e.message) ? '자바판 월드 폴더가 아닙니다. level.dat이 들어 있는 폴더를 고르세요.' : e.message); }
  };
  openDialog('worlds', '월드에서 불러오기', el('div', { className: 'stack' }, el('p', { textContent: '자바판 월드를 골라주세요. 읽기만 하고 월드는 바꾸지 않습니다. 게임에서 저장하고 나온 뒤에 불러오면 가장 정확합니다.' }), el('label', { style: 'display:flex;gap:8px;align-items:center;font-weight:600' }, near, '내 주변 100블록 안의 상자, 통, 셜커 상자까지')), list,
    el('div', { className: 'stack' }, el('h2', { textContent: '목록에 없다면' }), path, el('button', { type: 'button', className: 'plain', textContent: '이 폴더에서 불러오기', onclick: () => load(path.value.trim()) })));
  try {
    const all = await get('/api/worlds');
    list.replaceChildren(...(all.length ? all.map(w => el('div', { className: 'choice' }, el('button', { type: 'button', onclick: () => load(w.path) }, w.name, el('small', { textContent: new Date(w.time).toLocaleDateString('ko-KR') })))) : [el('p', { className: 'soft', textContent: '이 컴퓨터에서 마인크래프트 월드를 찾지 못했습니다. 다른 곳에 있다면 아래에 폴더 경로를 적어주세요.' })]));
  } catch (e) { list.replaceChildren(el('p', { className: 'bad', textContent: e.message })); }
}
