// The materials tab: a plain list in creative; in survival, how far the player's own resources go.
import { materials, collect, alternatives, isOther } from '/src/items.js';
import { kindOf } from '/src/steps.js';
import { plan, impossible } from '/src/survival.js';
import { ko, parseItems, searchItems, findItem } from '/src/names.js';
import { $, el, icon, num, stacks, get, post, toast, openDialog } from './ui.js';
import { S, on, emit, survival, partOn, layerName } from './state.js';
import { slotWindow, packed, INVENTORY } from './gui.js';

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

const ago = t => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
const BOX = { ender_chest: '엔더 상자', chest: '상자', barrel: '통', shulker_box: '셜커 상자' };
let chosen = null;

/** Pictures of an inventory go through the connected AI, which reads every slot. */
function photo(add) {
  const f = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true });
  f.onchange = () => f.files.length && emit('inventory-pictures', { files: [...f.files], add });
  f.click();
}

function own() {
  const { items, source, strangers, containers } = S.player, odd = new Set(strangers), list = Object.entries(items).filter(([n]) => !odd.has(n) && !isOther(n)).sort((a, b) => b[1] - a[1]), world = source?.type === 'world', live = world && source.live, reading = S.reading;
  const box = el('textarea', { className: 'field', rows: 2, placeholder: '참나무 원목 64, 조약돌 3세트', ariaLabel: '가진 재료 적기' }), hint = el('div', { className: 'chips', hidden: true });
  box.oninput = () => {
    const last = /[^,\n;]*$/.exec(box.value)[0], word = last.replace(/\s*[\d,.]+\s*(세트|셋|스택|개)?\s*$/, '').trim(), found = word && !findItem(word) ? searchItems(word, 4) : [];
    hint.hidden = !found.length;
    hint.replaceChildren(...found.map(n => el('button', { type: 'button', textContent: ko(n), onclick: () => { box.value = `${box.value.slice(0, box.value.length - last.length)}${/^\s/.test(last) ? ' ' : ''}${ko(n)} `; hint.hidden = true; box.focus(); } })));
  };
  const put = async () => {
    const { items: read, unknown } = parseItems(box.value);
    if (Object.keys(read).length) { await post('/api/player', { items: read, add: true }); box.value = unknown.join(', '); }
    if (unknown.length) toast(`찾지 못한 이름: ${unknown.join(', ')}`);
  };
  const button = (text, fn, cls = 'plain') => el('button', { type: 'button', className: cls, textContent: text, onclick: fn, disabled: !!reading });
  const kids = [];
  if (reading) kids.push(el('p', { className: 'soft', textContent: '사진에서 아이템과 개수를 읽는 중입니다. 다 읽으면 여기에 나타납니다.' }));

  if (containers) {
    const inv = containers.find(c => c.kind === 'inventory'), rest = containers.filter(c => c !== inv && c.kind !== 'ender_chest'), ender = containers.find(c => c.kind === 'ender_chest'), hand = inv?.slots.find(s => s.slot === 40), show = c => slotWindow({ title: BOX[c.kind] || '상자', note: c.at ? c.at.join(', ') : '', slots: c.slots, rows: Math.max(3, Math.ceil((Math.max(...c.slots.map(s => s.slot)) + 1) / 9)) });
    if (inv) kids.push(slotWindow({ title: '인벤토리', note: hand ? `왼손: ${ko(hand.item)}${hand.count > 1 ? ` ${hand.count}` : ''}` : '', slots: inv.slots, rows: 4, ...INVENTORY }));
    if (ender) kids.push(show(ender));
    if (rest.length) { const d = el('details', { open: rest.length <= 2 }, el('summary', { textContent: `주변 상자 ${rest.length}개` })); const fill = () => { if (d.open && d.children.length === 1) d.append(...rest.map(show)); }; d.ontoggle = fill; fill(); kids.push(d); }
  } else if (list.length) {
    const slots = packed(Object.fromEntries(list)), edit = el('div', { className: 'edit', hidden: true });
    const pick = s => {
      chosen = s.item; edit.hidden = false;
      const n = el('input', { className: 'field', type: 'number', min: 0, value: items[s.item], ariaLabel: `${ko(s.item)} 개수` }), save = v => { chosen = null; post('/api/player', { items: { ...items, [s.item]: Math.max(0, Math.floor(+v || 0)) } }); };
      n.onkeydown = e => { if (e.key === 'Enter') save(n.value); };
      edit.replaceChildren(el('b', { textContent: ko(s.item) }), n, button('바꾸기', () => save(n.value)), button('빼기', () => save(0), 'quiet'));
      n.focus({ preventScroll: true }); n.select();
    };
    kids.push(slotWindow({ title: '내 재료', slots, rows: Math.max(3, Math.ceil(slots.length / 9)), pick }), edit);
    if (chosen && items[chosen]) pick({ item: chosen });
  }
  if (odd.size) kids.push(el('p', { className: 'soft', style: 'margin-top:8px', textContent: `이 버전이 모르는 새 아이템 ${odd.size}가지는 계산에서 뺍니다.` }));

  if (world) kids.push(el('div', { className: 'actions' }, button('지금 다시 읽기', async () => { try { await post('/api/player/sync'); toast('월드에서 다시 읽었습니다'); } catch (e) { toast(e.message); } }), live ? button('연동 끊기', () => post('/api/player/unlink'), 'quiet') : null, button('다른 월드', worlds, 'quiet')));
  else kids.push(el('div', { className: 'actions' }, button('월드와 연동', worlds), button(list.length ? '사진으로 더하기' : '사진으로 읽기', () => photo(list.length > 0)), list.length ? button('모두 비우기', () => post('/api/player', { items: {} }), 'quiet') : null));
  const typing = el('div', { className: 'stack' }, box, hint, el('div', { className: 'actions', style: 'margin-top:8px' }, button('더하기', put), world ? el('small', { textContent: '직접 더하면 월드 연동이 끊깁니다.' }) : null));
  kids.push(el('details', { open: !list.length, style: 'margin-top:16px' }, el('summary', { textContent: '글로 적기' }), typing));
  const from = live ? el('small', { className: 'live', textContent: `${source.name}, ${ago(source.time)} 갱신` }) : world ? el('small', { textContent: `${source.name}, ${ago(source.time)}` }) : source?.type === 'ai' ? el('small', { textContent: 'AI가 읽음. 틀린 칸은 눌러서 고치세요' }) : null;
  return section('내 인벤토리', from, ...kids);
}

function survivalPage() {
  const { B, sim, player } = S, needs = materials(B, i => partOn(i) && kindOf(B, i) === 'build'), p = plan(needs, player.items), empty = !Object.keys(player.items).length, no = impossible(B), full = sim.placed === sim.total;
  const out = [], pct = Math.floor(sim.share * 100);
  if (no.length) out.push(el('p', { className: 'bad' }, `서바이벌에서 구할 수 없는 블록이 있습니다: ${no.map(m => ko(m.name)).join(', ')}`));
  if (empty) out.push(el('section', {}, el('p', { id: 'share', textContent: '가진 재료를 알려주면 어디까지 지을 수 있는지 계산합니다' }), el('p', { className: 'soft', textContent: '월드와 연동하면 인벤토리와 주변 상자가 저절로 들어옵니다. 인벤토리 캡처를 올려도 읽어냅니다.' })), own());
  else {
    const at = S.steps[sim.stuck], lack = sim.steps[sim.stuck]?.lacking[0];
    out.push(el('section', {}, el('p', { id: 'share', textContent: full ? '가진 재료로 끝까지 지을 수 있습니다' : `가진 재료로 ${pct}%까지 지을 수 있습니다` }), el('progress', { className: 'good', max: sim.total || 1, value: sim.placed }),
      at ? el('p', { id: 'where', className: 'soft', textContent: `블록 ${num(sim.total)}개 중 ${num(sim.placed)}개. ${B.partNames[at.part]}의 ${layerName(at.y)}에서 ${ko(lack.name)}부터 모자랍니다.` }) : null,
      el('div', { className: 'actions' }, full ? null : el('button', { type: 'button', className: B.swapped ? 'plain' : 'main', textContent: '가진 재료에 맞추기', onclick: fit }), B.swapped ? swappedNote() : null)));
  }
  if (!empty) out.push(own());
  if (p.missing.length) out.push(section(empty ? '모아야 할 재료' : '더 모아야 할 재료', null, el('ul', { className: 'rows' }, ...p.missing.map(m => row(m.name, amount(m.name, m.count), where(m.name), empty ? '' : 'short')))));
  const tools = [...p.tools].filter(t => t === 'silk' || t === 'shears' || t === 'axe').map(t => ({ silk: '섬세한 손길이 붙은 도구', shears: '가위', axe: '도끼' })[t]);
  if (p.crafts.length) out.push(el('section', {}, el('details', {}, el('summary', {}, '만드는 순서', el('small', { textContent: `${p.crafts.length}가지${p.fuel ? `, 연료로 석탄 ${num(p.fuel)}개쯤` : ''}` })),
    el('ul', { className: 'rows' }, ...p.crafts.map(c => row(c.item, amount(c.item, c.count), `${Object.entries(c.need).map(([k, n]) => `${ko(alternatives(k)[0])}${alternatives(k).length > 1 ? ' 등' : ''} ${num(n)}`).join(', ')} (${HOW[c.how]})`))), tools.length ? el('p', { className: 'soft', textContent: `필요한 도구: ${tools.join(', ')}` }) : null)));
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
  const near = el('input', { type: 'checkbox', checked: true }), live = el('input', { type: 'checkbox', checked: true }), path = el('input', { className: 'field', placeholder: '월드 폴더 경로', ariaLabel: '월드 폴더 경로' }), list = el('div', { className: 'choices' }, el('p', { className: 'soft', textContent: '이 컴퓨터의 월드를 찾는 중입니다.' }));
  const load = async p => {
    try {
      const { world: w } = await post('/api/player/world', { path: p, near: near.checked, live: live.checked }), n = o => `${num(o.count)}개`;
      $('worlds').close();
      toast(`${w.name}: 가진 것 ${n(w.carried)}, 엔더 상자 ${n(w.ender)}${near.checked ? `, 주변 상자 ${num(w.stored.boxes)}개에서 ${n(w.stored)}` : ''}${w.notes.length ? '. 상자는 읽지 못했습니다' : ''}`);
    } catch (e) { toast(/level\.dat/.test(e.message) ? '자바판 월드 폴더가 아닙니다. level.dat이 들어 있는 폴더를 고르세요.' : e.message); }
  };
  openDialog('worlds', '월드와 연동', el('div', { className: 'stack' }, el('p', { textContent: '자바판 월드를 골라주세요. 읽기만 하고 월드는 바꾸지 않습니다.' }), el('label', { className: 'check' }, live, el('span', {}, '게임이 저장될 때마다 자동으로 갱신', el('small', { style: 'display:block;font-weight:400', textContent: '게임에서 Esc를 누르면 저장되니, 그때마다 여기도 바뀝니다.' }))), el('label', { className: 'check' }, near, '내 주변 100블록 안의 상자, 통, 셜커 상자까지')), list,
    el('div', { className: 'stack' }, el('h2', { textContent: '목록에 없다면' }), path, el('button', { type: 'button', className: 'plain', textContent: '이 폴더와 연동', onclick: () => load(path.value.trim()) })));
  try {
    const all = await get('/api/worlds');
    list.replaceChildren(...(all.length ? all.map(w => el('div', { className: 'choice' }, el('button', { type: 'button', onclick: () => load(w.path) }, w.name, el('small', { textContent: new Date(w.time).toLocaleDateString('ko-KR') })))) : [el('p', { className: 'soft', textContent: '이 컴퓨터에서 마인크래프트 월드를 찾지 못했습니다. 다른 곳에 있다면 아래에 폴더 경로를 적어주세요.' })]));
  } catch (e) { list.replaceChildren(el('p', { className: 'bad', textContent: e.message })); }
}
