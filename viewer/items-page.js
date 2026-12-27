// The materials tab: a plain list in creative; in survival, how far the player's own resources go.
import { materials, collect, alternatives, isOther } from '/src/items.js';
import { kindOf } from '/src/steps.js';
import { plan, impossible } from '/src/survival.js';
import { parseItems, searchItems, findItem } from '/src/names.js';
import { t, itemName, LOCALE } from './lang.js';
import { $, el, icon, num, stacks, get, post, toast, openDialog } from './ui.js';
import { S, on, emit, survival, partOn, layerName } from './state.js';
import { slotWindow, packed, INVENTORY } from './gui.js';

const page = $('items');
const HOW = { craft: t('crafting table', '제작대'), cut: t('stonecutter', '석재 절단기'), smelt: t('furnace', '화로'), strip: t('strip with an axe', '도끼로 껍질 벗기기'), wet: t('wet it with water', '물에 적시기'), shear: t('shears', '가위'), fill: t('fill a bucket', '양동이에 담기'), grow: t('grow with bone meal', '뼛가루로 키우기') };
// Where raw materials come from, for the ones a builder usually has to go and get.
const WHERE = [
  [/^(crimson|warped)_stem$/, t('Nether forests', '네더의 숲')], [/_log$/, t('Chop trees', '나무 베기')], [/^cobblestone$/, t('Mine stone with a pickaxe', '돌을 곡괭이로 캐기')], [/^cobbled_deepslate$|^tuff$/, t('Mine below height 0', '높이 0 아래에서 캐기')], [/^sand$/, t('Deserts and beaches', '사막, 해변')], [/^red_sand$/, t('Badlands', '악지')], [/^gravel$/, t('River beds and mountains', '강바닥, 산')], [/^clay_ball$/, t('Clay in rivers and swamps', '강과 늪 바닥의 점토')],
  [/^(granite|diorite|andesite)$/, t('Mine underground', '땅속에서 캐기')], [/^calcite$|^amethyst/, t('Amethyst geodes', '자수정 정동')], [/dripstone/, t('Dripstone caves', '점적석 동굴')], [/^raw_iron$/, t('Iron ore in mountains and near height 16', '산, 높이 16 부근의 철 광석')], [/^raw_copper$/, t('Copper ore near height 48', '높이 48 부근의 구리 광석')], [/^raw_gold$/, t('Gold ore near height -16', '높이 -16 부근의 금 광석')], [/^coal$/, t('Coal ore in mountains', '산의 석탄 광석')], [/^diamond$|^redstone$/, t('Near height -59', '높이 -59 부근')], [/^lapis_lazuli$/, t('Near height 0', '높이 0 부근')], [/^emerald$/, t('Ore in mountains', '산 지형의 광석')],
  [/^(quartz|netherrack|blackstone|glowstone_dust|soul_sand|soul_soil|nether_wart|magma_block)$/, t('The Nether', '네더')], [/^basalt$/, t('Basalt deltas in the Nether', '네더의 현무암 삼각주')], [/^white_wool$/, t('Shear sheep', '양털 깎기')], [/^string$/, t('Spiders', '거미 잡기')], [/^leather$/, t('Cows', '소 잡기')], [/^bone$/, t('Skeletons', '스켈레톤 잡기')], [/^slime_ball$/, t('Slimes in swamps', '늪의 슬라임')], [/^ink_sac$/, t('Squid', '오징어 잡기')], [/^honeycomb$/, t('Shear a bee nest', '벌집을 가위로 자르기')], [/^sugar_cane$/, t('Beside water', '물가')], [/^wheat$/, t('Grow wheat', '밀 농사')], [/^bamboo$/, t('Jungles', '정글')],
  [/^prismarine_/, t('Ocean monuments', '바다 유적')], [/^ender_pearl$/, t('Endermen', '엔더맨 잡기')], [/^blaze_rod$/, t('Nether fortresses', '네더 요새')], [/^obsidian$/, t('Mine with a diamond pickaxe', '다이아몬드 곡괭이로 캐기')], [/^flint$/, t('Dig gravel', '자갈 캐기')], [/^snowball$/, t('Snowy places', '눈 덮인 곳')], [/^lily_pad$/, t('Swamps', '늪')], [/moss/, t('Lush caves', '무성한 동굴')], [/^cactus$/, t('Deserts', '사막')], [/^resin_clump$/, t('Pale gardens', '창백한 정원')],
];
const where = n => (collect(n) === 'silk' ? t('Mine with Silk Touch', '섬세한 손길로 캐기') : collect(n) === 'shears' ? t('Cut with shears', '가위로 자르기') : WHERE.find(([re]) => re.test(n))?.[1] || '');
const row = (name, right, note, cls = '') => el('li', {}, icon(name), el('span', { title: name }, itemName(name), note ? el('small', { textContent: note }) : null), el('span', { className: `n ${cls}` }, ...(Array.isArray(right) ? right : [right])));
const amount = (name, n) => [num(n), stacks(name, n) ? el('small', { textContent: stacks(name, n) }) : null].filter(Boolean);
const section = (title, right, ...kids) => el('section', {}, el('div', { className: 'head' }, el('h2', { textContent: title }), right), ...kids);

function creative() {
  const layer = S.view === 'layer', pick = kind => materials(S.B, i => partOn(i) && (!layer || Math.floor(i / (S.B.size[0] * S.B.size[2])) === S.level) && kindOf(S.B, i) === kind).map(m => row(m.name, amount(m.name, m.count)));
  const main = pick('build'), green = pick('landscape');
  return [section(layer ? t(`${layerName(S.level)} materials`, `${layerName(S.level)} 재료`) : t('Building materials', '건물 재료'), null, el('ul', { className: 'rows' }, ...main, ...(green.length ? [el('li', { className: 'sub', textContent: t('Landscaping', '조경 재료') }), ...green] : [])),
    ...(main.length || green.length ? [] : [el('p', { className: 'soft', textContent: t('No blocks to place in this layer.', '이 층에는 놓을 블록이 없습니다.') })])),
  el('p', { className: 'soft', textContent: t('Switch to Survival to see how far your own materials go.', '서바이벌로 바꾸면 가진 재료로 어디까지 지을 수 있는지 계산합니다.') })];
}

const swappedNote = () => el('button', { type: 'button', className: 'plain', textContent: t('Go back to the original materials', '원래 재료로 되돌리기'), onclick: async () => {
  // The newest version without swaps is the design as it was before fitting.
  for (const v of [...S.B.versions].reverse()) { const b = await get(`/api/builds/${encodeURIComponent(S.B.id)}?v=${v}`); if (!b.swapped) { await post(`/api/builds/${encodeURIComponent(S.B.id)}/restore`, { version: v }); return toast(t('Back to the original materials', '원래 재료로 되돌렸습니다')); } }
} });

async function fit(e) {
  e.target.disabled = true;
  try {
    const r = await post(`/api/builds/${encodeURIComponent(S.B.id)}/fit`);
    if (!r.version) return toast(t('Nothing you own is a better match', '가진 재료 중에는 더 나은 대안이 없습니다'));
    toast(t(`Swapped ${r.changes.slice(0, 2).map(c => `${itemName(c.from[0])} for ${itemName(c.to[0])}`).join(', ')}${r.changes.length > 2 ? ` and ${r.changes.length - 2} more` : ''}`, `${r.changes.slice(0, 2).map(c => `${itemName(c.from[0])} 대신 ${itemName(c.to[0])}`).join(', ')}${r.changes.length > 2 ? ` 등 ${r.changes.length}가지를` : '로'} 바꿨습니다`));
  } catch (x) { toast(x.message); } finally { e.target.disabled = false; }
}

const ago = time => { const m = Math.floor((Date.now() - time) / 60000); return m < 1 ? t('just now', '방금') : m < 60 ? t(`${m} min ago`, `${m}분 전`) : m < 1440 ? t(`${Math.floor(m / 60)} h ago`, `${Math.floor(m / 60)}시간 전`) : t(`${Math.floor(m / 1440)} d ago`, `${Math.floor(m / 1440)}일 전`); };
const BOX = { ender_chest: t('Ender Chest', '엔더 상자'), chest: t('Chest', '상자'), barrel: t('Barrel', '통'), shulker_box: t('Shulker Box', '셜커 상자') };
let chosen = null;

/** Pictures of an inventory go through the connected AI, which reads every slot. */
function photo(add) {
  const f = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple: true });
  f.onchange = () => f.files.length && emit('inventory-pictures', { files: [...f.files], add });
  f.click();
}

function own() {
  const { items, source, strangers, containers } = S.player, odd = new Set(strangers), list = Object.entries(items).filter(([n]) => !odd.has(n) && !isOther(n)).sort((a, b) => b[1] - a[1]), world = source?.type === 'world', live = world && source.live, reading = S.reading;
  const box = el('textarea', { className: 'field', rows: 2, placeholder: t('64 oak logs, 3 stacks of cobblestone', '참나무 원목 64, 조약돌 3세트'), ariaLabel: t('Type what you own', '가진 재료 적기') }), hint = el('div', { className: 'chips', hidden: true });
  box.oninput = () => {
    const last = /[^,\n;]*$/.exec(box.value)[0], lead = /^\s*(?:\d[\d.]*\s*(?:stacks?\s+)?(?:of\s+)?)?/i.exec(last)[0], word = last.slice(lead.length).replace(/\s*[\d,.]+\s*(세트|셋|스택|개|stacks?)?\s*$/i, '').trim(), found = word && !findItem(word) ? searchItems(word, 4) : [];
    hint.hidden = !found.length;
    hint.replaceChildren(...found.map(n => el('button', { type: 'button', textContent: itemName(n), onclick: () => { box.value = `${box.value.slice(0, box.value.length - last.length)}${lead}${itemName(n)} `; hint.hidden = true; box.focus(); } })));
  };
  const put = async () => {
    const { items: read, unknown } = parseItems(box.value);
    if (Object.keys(read).length) { await post('/api/player', { items: read, add: true }); box.value = unknown.join(', '); }
    if (unknown.length) toast(t(`Not found: ${unknown.join(', ')}`, `찾지 못한 이름: ${unknown.join(', ')}`));
  };
  const button = (text, fn, cls = 'plain') => el('button', { type: 'button', className: cls, textContent: text, onclick: fn, disabled: !!reading });
  const kids = [];
  if (reading) kids.push(el('p', { className: 'soft', textContent: t('Reading items and counts from the picture. They will appear here when done.', '사진에서 아이템과 개수를 읽는 중입니다. 다 읽으면 여기에 나타납니다.') }));

  if (containers) {
    const inv = containers.find(c => c.kind === 'inventory'), rest = containers.filter(c => c !== inv && c.kind !== 'ender_chest'), ender = containers.find(c => c.kind === 'ender_chest'), hand = inv?.slots.find(s => s.slot === 40), show = c => slotWindow({ title: BOX[c.kind] || t('Chest', '상자'), note: c.at ? c.at.join(', ') : '', slots: c.slots, rows: Math.max(3, Math.ceil((Math.max(...c.slots.map(s => s.slot)) + 1) / 9)) });
    if (inv) kids.push(slotWindow({ title: t('Inventory', '인벤토리'), note: hand ? t(`Off hand: ${itemName(hand.item)}${hand.count > 1 ? ` ${hand.count}` : ''}`, `왼손: ${itemName(hand.item)}${hand.count > 1 ? ` ${hand.count}` : ''}`) : '', slots: inv.slots, rows: 4, ...INVENTORY }));
    if (ender) kids.push(show(ender));
    if (rest.length) { const d = el('details', { open: rest.length <= 2 }, el('summary', { textContent: t(`Chests nearby: ${rest.length}`, `주변 상자 ${rest.length}개`) })); const fill = () => { if (d.open && d.children.length === 1) d.append(...rest.map(show)); }; d.ontoggle = fill; fill(); kids.push(d); }
  } else if (list.length) {
    const slots = packed(Object.fromEntries(list)), edit = el('div', { className: 'edit', hidden: true });
    const pick = s => {
      chosen = s.item; edit.hidden = false;
      const n = el('input', { className: 'field', type: 'number', min: 0, value: items[s.item], ariaLabel: t(`How many: ${itemName(s.item)}`, `${itemName(s.item)} 개수`) }), save = v => { chosen = null; post('/api/player', { items: { ...items, [s.item]: Math.max(0, Math.floor(+v || 0)) } }); };
      n.onkeydown = e => { if (e.key === 'Enter') save(n.value); };
      edit.replaceChildren(el('b', { textContent: itemName(s.item) }), n, button(t('Change', '바꾸기'), () => save(n.value)), button(t('Remove', '빼기'), () => save(0), 'quiet'));
      n.focus({ preventScroll: true }); n.select();
    };
    kids.push(slotWindow({ title: t('My materials', '내 재료'), slots, rows: Math.max(3, Math.ceil(slots.length / 9)), pick }), edit);
    if (chosen && items[chosen]) pick({ item: chosen });
  }
  if (odd.size) kids.push(el('p', { className: 'soft', style: 'margin-top:8px', textContent: t(`New items this version does not know are left out: ${odd.size}.`, `이 버전이 모르는 새 아이템 ${odd.size}가지는 계산에서 뺍니다.`) }));

  if (world) kids.push(el('div', { className: 'actions' }, button(t('Read again now', '지금 다시 읽기'), async () => { try { await post('/api/player/sync'); toast(t('Read again from the world', '월드에서 다시 읽었습니다')); } catch (e) { toast(e.message); } }), live ? button(t('Unlink', '연동 끊기'), () => post('/api/player/unlink'), 'quiet') : null, button(t('Another world', '다른 월드'), worlds, 'quiet')));
  else kids.push(el('div', { className: 'actions' }, button(t('Link a world', '월드와 연동'), worlds), button(list.length ? t('Add from a picture', '사진으로 더하기') : t('Read a picture', '사진으로 읽기'), () => photo(list.length > 0)), list.length ? button(t('Clear all', '모두 비우기'), () => post('/api/player', { items: {} }), 'quiet') : null));
  const typing = el('div', { className: 'stack' }, box, hint, el('div', { className: 'actions', style: 'margin-top:8px' }, button(t('Add', '더하기'), put), world ? el('small', { textContent: t('Adding by hand unlinks the world.', '직접 더하면 월드 연동이 끊깁니다.') }) : null));
  kids.push(el('details', { open: !list.length, style: 'margin-top:16px' }, el('summary', { textContent: t('Type it in', '글로 적기') }), typing));
  const from = live ? el('small', { className: 'live', textContent: t(`${source.name}, updated ${ago(source.time)}`, `${source.name}, ${ago(source.time)} 갱신`) }) : world ? el('small', { textContent: `${source.name}, ${ago(source.time)}` }) : source?.type === 'ai' ? el('small', { textContent: t('Read by the AI. Click a slot to correct it', 'AI가 읽음. 틀린 칸은 눌러서 고치세요') }) : null;
  return section(t('My inventory', '내 인벤토리'), from, ...kids);
}

function survivalPage() {
  const { B, sim, player } = S, needs = materials(B, i => partOn(i) && kindOf(B, i) === 'build'), p = plan(needs, player.items), empty = !Object.keys(player.items).length, no = impossible(B), full = sim.placed === sim.total;
  const out = [], pct = Math.floor(sim.share * 100);
  if (no.length) out.push(el('p', { className: 'bad' }, t(`Some blocks cannot be obtained in survival: ${no.map(m => itemName(m.name)).join(', ')}`, `서바이벌에서 구할 수 없는 블록이 있습니다: ${no.map(m => itemName(m.name)).join(', ')}`)));
  if (empty) out.push(el('section', {}, el('p', { id: 'share', textContent: t('Say what you own to see how far you can build', '가진 재료를 알려주면 어디까지 지을 수 있는지 계산합니다') }), el('p', { className: 'soft', textContent: t('Link a world to bring in your inventory and nearby chests, or add a screenshot of your inventory.', '월드와 연동하면 인벤토리와 주변 상자가 저절로 들어옵니다. 인벤토리 캡처를 올려도 읽어냅니다.') })), own());
  else {
    const at = S.steps[sim.stuck], lack = sim.steps[sim.stuck]?.lacking[0];
    out.push(el('section', {}, el('p', { id: 'share', textContent: full ? t('You own enough to finish this', '가진 재료로 끝까지 지을 수 있습니다') : t(`You own enough for ${pct}% of this`, `가진 재료로 ${pct}%까지 지을 수 있습니다`) }), el('progress', { className: 'good', max: sim.total || 1, value: sim.placed }),
      at ? el('p', { id: 'where', className: 'soft', textContent: t(`${num(sim.placed)} of ${num(sim.total)} blocks. First to run out: ${itemName(lack.name)} (${B.partNames[at.part]}, ${layerName(at.y).toLowerCase()}).`, `블록 ${num(sim.total)}개 중 ${num(sim.placed)}개. ${B.partNames[at.part]}의 ${layerName(at.y)}에서 ${itemName(lack.name)}부터 모자랍니다.`) }) : null,
      el('div', { className: 'actions' }, full ? null : el('button', { type: 'button', className: B.swapped ? 'plain' : 'main', textContent: t('Fit to what I own', '가진 재료에 맞추기'), onclick: fit }), B.swapped ? swappedNote() : null)));
  }
  if (!empty) out.push(own());
  if (p.missing.length) out.push(section(empty ? t('Still to gather', '모아야 할 재료') : t('Still to gather', '더 모아야 할 재료'), null, el('ul', { className: 'rows' }, ...p.missing.map(m => row(m.name, amount(m.name, m.count), where(m.name), empty ? '' : 'short')))));
  const tools = [...p.tools].filter(x => x === 'silk' || x === 'shears' || x === 'axe').map(x => ({ silk: t('a tool with Silk Touch', '섬세한 손길이 붙은 도구'), shears: t('shears', '가위'), axe: t('axe', '도끼') })[x]);
  if (p.crafts.length) out.push(el('section', {}, el('details', {}, el('summary', {}, t('Crafting order', '만드는 순서'), el('small', { textContent: t(`${p.crafts.length} steps${p.fuel ? `, about ${num(p.fuel)} coal as fuel` : ''}`, `${p.crafts.length}가지${p.fuel ? `, 연료로 석탄 ${num(p.fuel)}개쯤` : ''}`) })),
    el('ul', { className: 'rows' }, ...p.crafts.map(c => row(c.item, amount(c.item, c.count), `${Object.entries(c.need).map(([k, n]) => `${itemName(alternatives(k)[0])}${alternatives(k).length > 1 ? t(' or similar', ' 등') : ''} ${num(n)}`).join(', ')} (${HOW[c.how]})`))), tools.length ? el('p', { className: 'soft', textContent: t(`Tools needed: ${tools.join(', ')}`, `필요한 도구: ${tools.join(', ')}`) }) : null)));
  out.push(el('section', {}, el('details', {}, el('summary', { textContent: t('Everything the building needs', '건물에 들어가는 전체 재료') }), el('ul', { className: 'rows' }, ...needs.map(m => { const h = player.items[m.name] || 0; return row(m.name, [`${num(Math.min(h, m.count))} / ${num(m.count)}`], '', h >= m.count ? 'good' : ''); })))));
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
  const near = el('input', { type: 'checkbox', checked: true }), live = el('input', { type: 'checkbox', checked: true }), path = el('input', { className: 'field', placeholder: t('Path of the world folder', '월드 폴더 경로'), ariaLabel: t('Path of the world folder', '월드 폴더 경로') }), list = el('div', { className: 'choices' }, el('p', { className: 'soft', textContent: t('Looking for worlds on this computer.', '이 컴퓨터의 월드를 찾는 중입니다.') }));
  const load = async p => {
    try {
      const { world: w } = await post('/api/player/world', { path: p, near: near.checked, live: live.checked }), n = o => t(`${num(o.count)} items`, `${num(o.count)}개`);
      $('worlds').close();
      toast(t(`${w.name}: ${n(w.carried)} carried, ${n(w.ender)} in the ender chest${near.checked ? `, ${n(w.stored)} in ${num(w.stored.boxes)} chests nearby` : ''}${w.notes.length ? '. The chests could not be read' : ''}`, `${w.name}: 가진 것 ${n(w.carried)}, 엔더 상자 ${n(w.ender)}${near.checked ? `, 주변 상자 ${num(w.stored.boxes)}개에서 ${n(w.stored)}` : ''}${w.notes.length ? '. 상자는 읽지 못했습니다' : ''}`));
    } catch (e) { toast(/level\.dat/.test(e.message) ? t('This is not a Java Edition world. Choose the folder that holds level.dat.', '자바판 월드 폴더가 아닙니다. level.dat이 들어 있는 폴더를 고르세요.') : e.message); }
  };
  openDialog('worlds', t('Link a world', '월드와 연동'), el('div', { className: 'stack' }, el('p', { textContent: t('Choose a Java Edition world. It is only read, never changed.', '자바판 월드를 골라주세요. 읽기만 하고 월드는 바꾸지 않습니다.') }), el('label', { className: 'check' }, live, el('span', {}, t('Update whenever the game saves', '게임이 저장될 때마다 자동으로 갱신'), el('small', { style: 'display:block;font-weight:400', textContent: t('Pressing Esc in the game saves it, and this view follows.', '게임에서 Esc를 누르면 저장되니, 그때마다 여기도 바뀝니다.') }))), el('label', { className: 'check' }, near, t('Include chests, barrels and shulker boxes within 100 blocks', '내 주변 100블록 안의 상자, 통, 셜커 상자까지'))), list,
    el('div', { className: 'stack' }, el('h2', { textContent: t('Not in the list?', '목록에 없다면') }), path, el('button', { type: 'button', className: 'plain', textContent: t('Link this folder', '이 폴더와 연동'), onclick: () => load(path.value.trim()) })));
  try {
    const all = await get('/api/worlds');
    list.replaceChildren(...(all.length ? all.map(w => el('div', { className: 'choice' }, el('button', { type: 'button', onclick: () => load(w.path) }, w.name, el('small', { textContent: new Date(w.time).toLocaleDateString(LOCALE) })))) : [el('p', { className: 'soft', textContent: t('No Minecraft worlds were found on this computer. If yours is elsewhere, enter its folder below.', '이 컴퓨터에서 마인크래프트 월드를 찾지 못했습니다. 다른 곳에 있다면 아래에 폴더 경로를 적어주세요.') })]));
  } catch (e) { list.replaceChildren(el('p', { className: 'bad', textContent: e.message })); }
}
