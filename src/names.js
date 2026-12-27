// Korean names, matching the Korean version of the game so they can be typed into the recipe book.
import { catalog } from './blocks.js';
import { itemData, stackSize, displayName } from './items.js';

const WOOD = { oak: '참나무', spruce: '가문비나무', birch: '자작나무', jungle: '정글나무', acacia: '아카시아나무', dark_oak: '짙은 참나무', mangrove: '맹그로브나무', cherry: '벚나무', pale_oak: '창백한 참나무', crimson: '진홍빛', warped: '뒤틀린', bamboo: '대나무' };
const COLOUR = { white: '하얀색', orange: '주황색', magenta: '자홍색', light_blue: '하늘색', yellow: '노란색', lime: '연두색', pink: '분홍색', gray: '회색', light_gray: '회백색', cyan: '청록색', purple: '보라색', blue: '파란색', brown: '갈색', green: '초록색', red: '빨간색', black: '검은색' };
const KIND = { planks: '판자', log: '원목', stem: '자루', hyphae: '균사', leaves: '잎', sapling: '묘목', stairs: '계단', slab: '반 블록', fence_gate: '울타리 문', fence: '울타리', wall: '담장', trapdoor: '다락문', door: '문', button: '버튼', pressure_plate: '압력판', hanging_sign: '매다는 표지판', sign: '표지판', wool: '양털', carpet: '양탄자', glazed_terracotta: '유광 테라코타', terracotta: '테라코타', concrete_powder: '콘크리트 가루', concrete: '콘크리트', stained_glass_pane: '색유리 판', stained_glass: '색유리', bed: '침대', candle: '초', banner: '현수막', shulker_box: '셜커 상자', dye: '염료', tulip: '튤립', bulb: '전구', grate: '격자', fungus: '균', nylium: '네사체', roots: '뿌리', propagule: '주아' };
// "chiseled_tuff" is "조각된" + the name of tuff, and so on.
const PREFIX = { waxed: '밀랍칠한', stripped: '껍질 벗긴', infested: '벌레 먹은', chiseled: '조각된', cracked: '금 간', mossy: '이끼 낀', polished: '윤나는', smooth: '매끄러운', cut: '깎인', exposed: '약간 녹슨', weathered: '녹슨', oxidized: '산화된', dead: '죽은' };
const ORE = { coal: '석탄', copper: '구리', diamond: '다이아몬드', emerald: '에메랄드', gold: '금', iron: '철', lapis: '청금석', redstone: '레드스톤' };
const CORAL = { tube: '관 산호', brain: '뇌 산호', bubble: '거품 산호', fire: '불 산호', horn: '사방산호' };
const FULL = {
  stone: '돌', cobblestone: '조약돌', stone_bricks: '석재 벽돌', bricks: '벽돌', granite: '화강암', diorite: '섬록암', andesite: '안산암', tuff: '응회암', tuff_bricks: '응회암 벽돌', calcite: '방해석', dripstone_block: '점적석 블록', pointed_dripstone: '뾰족한 점적석',
  deepslate: '심층암', cobbled_deepslate: '심층암 조약돌', deepslate_bricks: '심층암 벽돌', deepslate_tiles: '심층암 타일', reinforced_deepslate: '보강된 심층암', blackstone: '흑암', polished_blackstone_bricks: '윤나는 흑암 벽돌', cracked_polished_blackstone_bricks: '금 간 윤나는 흑암 벽돌', gilded_blackstone: '황금이 박힌 흑암', basalt: '현무암',
  sandstone: '사암', red_sandstone: '붉은 사암', sand: '모래', red_sand: '붉은 모래', suspicious_sand: '수상한 모래', suspicious_gravel: '수상한 자갈', gravel: '자갈', clay: '점토', dirt: '흙', coarse_dirt: '거친 흙', rooted_dirt: '뿌리내린 흙', podzol: '회백토', mycelium: '균사체', grass_block: '잔디 블록', dirt_path: '흙 길', farmland: '경작지', mud: '진흙', packed_mud: '단단한 진흙', mud_bricks: '진흙 벽돌', muddy_mangrove_roots: '진흙에 묻힌 맹그로브나무 뿌리', moss_block: '이끼 블록', moss_carpet: '이끼 바닥', pale_moss_block: '창백한 이끼 블록', pale_moss_carpet: '창백한 이끼 바닥', pale_hanging_moss: '창백한 매달린 이끼',
  quartz_block: '석영 블록', smooth_quartz: '매끄러운 석영 블록', quartz_bricks: '석영 벽돌', quartz_pillar: '석영 기둥', quartz_slab: '석영 반 블록', quartz_stairs: '석영 계단', prismarine: '프리즈머린', prismarine_bricks: '프리즈머린 벽돌', dark_prismarine: '짙은 프리즈머린', nether_bricks: '네더 벽돌', red_nether_bricks: '붉은 네더 벽돌', netherrack: '네더랙', nether_wart_block: '네더 사마귀 블록', warped_wart_block: '뒤틀린 사마귀 블록', soul_sand: '영혼 모래', soul_soil: '영혼 흙', end_stone: '엔드 돌', end_stone_bricks: '엔드 석재 벽돌', purpur_block: '퍼퍼 블록', purpur_pillar: '퍼퍼 기둥', obsidian: '흑요석', crying_obsidian: '우는 흑요석', bedrock: '기반암', magma_block: '마그마 블록', resin_bricks: '수지 벽돌', resin_block: '수지 블록', resin_clump: '수지 덩어리', bamboo_mosaic: '대나무 모자이크', bamboo_block: '대나무 블록',
  terracotta: '테라코타', snow_block: '눈 블록', snow: '눈', ice: '얼음', packed_ice: '꽁꽁 언 얼음', blue_ice: '푸른얼음', glass: '유리', glass_pane: '유리판', tinted_glass: '차광 유리', iron_bars: '철 창살', chain: '사슬', iron_door: '철 문', iron_trapdoor: '철 다락문', heavy_weighted_pressure_plate: '중형 무게 압력판', light_weighted_pressure_plate: '경형 무게 압력판',
  lantern: '랜턴', soul_lantern: '영혼 랜턴', torch: '횃불', soul_torch: '영혼 횃불', redstone_torch: '레드스톤 횃불', glowstone: '발광석', sea_lantern: '바다 랜턴', shroomlight: '버섯불', campfire: '모닥불', soul_campfire: '영혼 모닥불', jack_o_lantern: '잭오랜턴', carved_pumpkin: '조각된 호박', pumpkin: '호박', melon: '수박', end_rod: '엔드 막대기', redstone_lamp: '레드스톤 조명', ochre_froglight: '황톳빛 개구리불', verdant_froglight: '잔딧빛 개구리불', pearlescent_froglight: '진줏빛 개구리불', candle: '초', sea_pickle: '불우렁쉥이',
  bookshelf: '책장', crafting_table: '제작대', furnace: '화로', blast_furnace: '용광로', smoker: '훈연기', barrel: '통', chest: '상자', trapped_chest: '덫 상자', ender_chest: '엔더 상자', shulker_box: '셜커 상자', loom: '베틀', cartography_table: '지도 제작대', fletching_table: '화살 작업대', smithing_table: '대장장이 작업대', lectern: '독서대', composter: '퇴비통', grindstone: '숫돌', stonecutter: '석재 절단기', enchanting_table: '마법 부여대', brewing_stand: '양조기', cauldron: '가마솥', anvil: '모루', chipped_anvil: '금 간 모루', damaged_anvil: '손상된 모루', bell: '종', ladder: '사다리', scaffolding: '비계', flower_pot: '화분', decorated_pot: '장식된 도자기', hay_block: '건초 더미', beacon: '신호기', conduit: '전달체', lodestone: '자석석', respawn_anchor: '리스폰 정박기', lightning_rod: '피뢰침', jukebox: '주크박스', note_block: '소리 블록', cake: '케이크', bee_nest: '벌집', beehive: '벌통', target: '과녁', tnt: 'TNT', cobweb: '거미줄', sponge: '스펀지', wet_sponge: '젖은 스펀지', honey_block: '꿀 블록', honeycomb_block: '벌집 조각 블록', slime_block: '슬라임 블록', bone_block: '뼈 블록', dried_kelp_block: '말린 켈프 블록',
  hopper: '호퍼', dispenser: '발사기', dropper: '공급기', crafter: '제작기', observer: '관측기', piston: '피스톤', sticky_piston: '끈끈이 피스톤', repeater: '레드스톤 중계기', comparator: '레드스톤 비교기', daylight_detector: '햇빛 감지기', lever: '레버', tripwire_hook: '철사 덫 갈고리', rail: '레일', powered_rail: '동력 레일', detector_rail: '감지 레일', activator_rail: '활성화 레일', sculk: '스컬크', sculk_vein: '스컬크 정맥', sculk_catalyst: '스컬크 촉매', sculk_shrieker: '스컬크 비명체', sculk_sensor: '스컬크 감지체', calibrated_sculk_sensor: '조율한 스컬크 감지체', creaking_heart: '크리킹 심장', heavy_core: '무거운 코어',
  short_grass: '키 작은 잔디', tall_grass: '키 큰 잔디', fern: '고사리', large_fern: '큰 고사리', dead_bush: '마른 덤불', poppy: '양귀비', dandelion: '민들레', oxeye_daisy: '데이지', cornflower: '수레국화', azure_bluet: '선애기별꽃', allium: '알리움', blue_orchid: '파란색 난초', lily_of_the_valley: '은방울꽃', wither_rose: '위더 장미', torchflower: '횃불꽃', pitcher_plant: '벌레잡이풀', open_eyeblossom: '뜬 눈망울꽃', closed_eyeblossom: '감은 눈망울꽃', rose_bush: '장미 덤불', peony: '모란', lilac: '라일락', sunflower: '해바라기', azalea: '진달래', flowering_azalea: '꽃 핀 진달래', azalea_leaves: '진달래 잎', flowering_azalea_leaves: '꽃 핀 진달래 잎', pink_petals: '분홍 꽃잎', spore_blossom: '포자 꽃', vine: '덩굴', weeping_vines: '늘어진 덩굴', twisting_vines: '휘어진 덩굴', glow_lichen: '발광 이끼', hanging_roots: '매달린 뿌리', nether_sprouts: '네더 싹', nether_wart: '네더 사마귀', lily_pad: '수련잎', big_dripleaf: '큰 흘림잎', small_dripleaf: '작은 흘림잎', seagrass: '해초', kelp: '켈프', sugar_cane: '사탕수수', cactus: '선인장', bamboo: '대나무', chorus_flower: '후렴화', brown_mushroom: '갈색 버섯', red_mushroom: '빨간색 버섯', mushroom_stem: '버섯 자루', brown_mushroom_block: '갈색 버섯 블록', red_mushroom_block: '빨간색 버섯 블록',
  iron_block: '철 블록', gold_block: '금 블록', diamond_block: '다이아몬드 블록', emerald_block: '에메랄드 블록', lapis_block: '청금석 블록', redstone_block: '레드스톤 블록', coal_block: '석탄 블록', netherite_block: '네더라이트 블록', ancient_debris: '고대 잔해', copper_block: '구리 블록', copper: '구리', cut_copper: '깎인 구리', amethyst_block: '자수정 블록', budding_amethyst: '싹 틔우는 자수정', small_amethyst_bud: '작은 자수정 봉오리', medium_amethyst_bud: '중간 자수정 봉오리', large_amethyst_bud: '큰 자수정 봉오리', amethyst_cluster: '자수정 군집', nether_gold_ore: '네더 금 광석', nether_quartz_ore: '네더 석영 광석',
  turtle_egg: '거북알', sniffer_egg: '스니퍼 알', frogspawn: '개구리알', dragon_egg: '드래곤 알', dragon_head: '드래곤 머리', creeper_head: '크리퍼 머리', piglin_head: '피글린 머리', player_head: '플레이어 머리', zombie_head: '좀비 머리', skeleton_skull: '스켈레톤 해골', wither_skeleton_skull: '위더 스켈레톤 해골', petrified_oak_slab: '규화한 참나무 반 블록',
  barrier: '방벽', light: '빛', structure_void: '구조물 공허 공간', structure_block: '구조물 블록', jigsaw: '직소 블록', command_block: '명령 블록', chain_command_block: '연쇄형 명령 블록', repeating_command_block: '반복형 명령 블록', spawner: '몬스터 생성기', trial_spawner: '시련 생성기', vault: '금고', end_portal_frame: '엔드 차원문 틀', water: '물', lava: '용암',
  // Items that are not blocks
  stick: '막대기', string: '실', paper: '종이', book: '책', leather: '가죽', rabbit_hide: '토끼 가죽', flint: '부싯돌', coal: '석탄', charcoal: '숯', brick: '벽돌', nether_brick: '네더 벽돌', resin_brick: '수지 벽돌', clay_ball: '점토 덩이', quartz: '네더 석영', glowstone_dust: '발광석 가루', redstone: '레드스톤 가루', lapis_lazuli: '청금석', diamond: '다이아몬드', emerald: '에메랄드', amethyst_shard: '자수정 조각', prismarine_shard: '프리즈머린 조각', prismarine_crystals: '프리즈머린 수정', iron_ingot: '철 주괴', gold_ingot: '금 주괴', copper_ingot: '구리 주괴', netherite_ingot: '네더라이트 주괴', netherite_scrap: '네더라이트 파편', iron_nugget: '철 조각', gold_nugget: '금 조각', raw_iron: '철 원석', raw_gold: '금 원석', raw_copper: '구리 원석', raw_iron_block: '철 원석 블록', raw_gold_block: '금 원석 블록', raw_copper_block: '구리 원석 블록',
  bone: '뼈다귀', bone_meal: '뼛가루', ink_sac: '먹물 주머니', gunpowder: '화약', slime_ball: '슬라임볼', magma_cream: '마그마 크림', blaze_rod: '블레이즈 막대기', blaze_powder: '블레이즈 가루', ender_pearl: '엔더 진주', ender_eye: '엔더의 눈', nether_star: '네더의 별', heart_of_the_sea: '바다의 심장', nautilus_shell: '앵무조개 껍데기', shulker_shell: '셜커 껍데기', honeycomb: '벌집 조각', honey_bottle: '꿀이 든 병', glass_bottle: '유리병', snowball: '눈덩이', chorus_fruit: '후렴과', popped_chorus_fruit: '튀긴 후렴과', dried_kelp: '말린 켈프', bow: '활', egg: '달걀', sugar: '설탕', wheat: '밀', carrot: '당근', potato: '감자', beetroot: '비트', melon_slice: '수박 조각', sweet_berries: '달콤한 열매', glow_berries: '발광 열매', cocoa_beans: '코코아 콩', wheat_seeds: '밀 씨앗', beetroot_seeds: '비트 씨앗', melon_seeds: '수박씨', pumpkin_seeds: '호박씨', torchflower_seeds: '횃불꽃 씨앗', pitcher_pod: '벌레잡이풀 꼬투리', bucket: '양동이', water_bucket: '물 양동이', lava_bucket: '용암 양동이', milk_bucket: '우유 양동이', powder_snow_bucket: '가루눈 양동이',
};
// Things that are never part of a build but do lie in inventories.
const GEAR = { pickaxe: '곡괭이', axe: '도끼', shovel: '삽', hoe: '괭이', sword: '검', helmet: '투구', chestplate: '흉갑', leggings: '레깅스', boots: '부츠', horse_armor: '말 갑옷' }, METAL = { wooden: '나무', stone: '돌', iron: '철', golden: '금', diamond: '다이아몬드', netherite: '네더라이트', chainmail: '사슬', leather: '가죽' };
Object.assign(FULL, {
  leather_helmet: '가죽 모자', leather_chestplate: '가죽 조끼', leather_leggings: '가죽 바지', leather_boots: '가죽 장화', turtle_helmet: '거북 등딱지', shears: '가위', shield: '방패', crossbow: '쇠뇌', trident: '삼지창', mace: '철퇴', fishing_rod: '낚싯대', carrot_on_a_stick: '당근 낚싯대', warped_fungus_on_a_stick: '뒤틀린 균 낚싯대', flint_and_steel: '부싯돌과 부시', brush: '솔', spyglass: '망원경', compass: '나침반', recovery_compass: '만회 나침반', clock: '시계', map: '빈 지도', filled_map: '지도', lead: '끈', name_tag: '이름표', saddle: '안장', elytra: '겉날개', wolf_armor: '늑대 갑옷', totem_of_undying: '불사의 토템', goat_horn: '염소 뿔', debug_stick: '디버그 막대기', knowledge_book: '지식의 책',
  arrow: '화살', spectral_arrow: '분광 화살', tipped_arrow: '물약이 묻은 화살', firework_rocket: '폭죽 로켓', firework_star: '폭죽 탄약', fire_charge: '화염구', wind_charge: '돌풍구', end_crystal: '엔드 수정', experience_bottle: '경험치 병', potion: '물약', splash_potion: '투척용 물약', lingering_potion: '잔류형 물약', dragon_breath: '드래곤의 숨결', ominous_bottle: '불길한 병', trial_key: '시련 열쇠', ominous_trial_key: '불길한 시련 열쇠', enchanted_book: '마법이 부여된 책', writable_book: '책과 깃펜', written_book: '글이 쓰인 책',
  bread: '빵', apple: '사과', golden_apple: '황금 사과', enchanted_golden_apple: '마법이 부여된 황금 사과', golden_carrot: '황금 당근', baked_potato: '구운 감자', poisonous_potato: '독이 있는 감자', cookie: '쿠키', pumpkin_pie: '호박 파이', glistering_melon_slice: '반짝이는 수박 조각', bowl: '그릇', mushroom_stew: '버섯 스튜', rabbit_stew: '토끼 스튜', beetroot_soup: '비트 수프', suspicious_stew: '수상한 스튜', beef: '익히지 않은 소고기', cooked_beef: '스테이크', porkchop: '익히지 않은 돼지고기', cooked_porkchop: '익힌 돼지고기', mutton: '익히지 않은 양고기', cooked_mutton: '익힌 양고기', chicken: '익히지 않은 닭고기', cooked_chicken: '익힌 닭고기', rabbit: '익히지 않은 토끼고기', cooked_rabbit: '익힌 토끼고기', cod: '익히지 않은 대구', cooked_cod: '익힌 대구', salmon: '익히지 않은 연어', cooked_salmon: '익힌 연어', tropical_fish: '열대어', pufferfish: '복어', rotten_flesh: '썩은 살점', spider_eye: '거미 눈', fermented_spider_eye: '발효된 거미 눈',
  feather: '깃털', rabbit_foot: '토끼발', ghast_tear: '가스트 눈물', phantom_membrane: '팬텀 막', glow_ink_sac: '발광 먹물 주머니', breeze_rod: '브리즈 막대기', echo_shard: '메아리 조각', disc_fragment_5: '음반 파편', turtle_scute: '거북 인갑', armadillo_scute: '아르마딜로 인갑', chorus_plant: '후렴초', bundle: '꾸러미', painting: '그림', item_frame: '아이템 액자', glow_item_frame: '발광 아이템 액자', armor_stand: '갑옷 거치대',
  minecart: '광산 수레', chest_minecart: '상자가 실린 광산 수레', furnace_minecart: '화로가 실린 광산 수레', hopper_minecart: '호퍼가 실린 광산 수레', tnt_minecart: 'TNT가 실린 광산 수레', command_block_minecart: '명령 블록이 실린 광산 수레', bamboo_raft: '대나무 뗏목', bamboo_chest_raft: '상자가 실린 대나무 뗏목',
  axolotl_bucket: '아홀로틀이 담긴 양동이', cod_bucket: '대구가 담긴 양동이', salmon_bucket: '연어가 담긴 양동이', pufferfish_bucket: '복어가 담긴 양동이', tropical_fish_bucket: '열대어가 담긴 양동이', tadpole_bucket: '올챙이가 담긴 양동이',
});
const longest = o => Object.keys(o).sort((a, b) => b.length - a.length);
const WOODS = longest(WOOD), COLOURS = longest(COLOUR), KINDS = longest(KIND);

const memo = new Map();
export function ko(name) {
  if (!memo.has(name)) memo.set(name, make(name) || catalog()?.blocks[name]?.id || displayName(name));
  return memo.get(name);
}

function make(n) {
  if (FULL[n]) return FULL[n];
  let m;
  if ((m = /^([a-z]+)_(pickaxe|axe|shovel|hoe|sword|helmet|chestplate|leggings|boots|horse_armor)$/.exec(n)) && METAL[m[1]]) return `${METAL[m[1]]} ${GEAR[m[2]]}`;
  if ((m = /^(\w+?)(_chest)?_boat$/.exec(n)) && WOOD[m[1]]) return `${m[2] ? '상자가 실린 ' : ''}${WOOD[m[1]]} 보트`;
  if ((m = /^(\w+)_bundle$/.exec(n)) && COLOUR[m[1]]) return `${COLOUR[m[1]]} 꾸러미`;
  if (n.startsWith('music_disc_')) return '음반';
  if (n.endsWith('_smithing_template')) return '대장장이 형판';
  if (n.endsWith('_pottery_sherd')) return '도자기 조각';
  if (n.endsWith('_banner_pattern')) return '현수막 무늬';
  if ((m = /^(dead_)?(\w+)_coral(_block|_fan)?$/.exec(n)) && CORAL[m[2]]) return `${m[1] ? '죽은 ' : ''}${m[3] === '_fan' ? '부채형 ' : ''}${CORAL[m[2]]}${m[3] === '_block' ? ' 블록' : ''}`;
  if ((m = /^(deepslate_)?(\w+)_ore$/.exec(n)) && ORE[m[2]]) return `${m[1] ? '심층암 ' : ''}${ORE[m[2]]} 광석`;
  for (const w of WOODS) if (n.startsWith(`${w}_`)) { const k = n.slice(w.length + 1); if (k === 'wood') return WOOD[w]; if (KIND[k]) return `${WOOD[w]} ${KIND[k]}`; }
  for (const c of COLOURS) if (n.startsWith(`${c}_`) && KIND[n.slice(c.length + 1)]) return `${COLOUR[c]} ${KIND[n.slice(c.length + 1)]}`;
  // Shapes drop the word for "block": quartz_slab is 석영 반 블록.
  for (const k of KINDS) if (n.endsWith(`_${k}`)) {
    const b = n.slice(0, -k.length - 1);
    for (const x of [b, `${b}s`, `${b}_block`]) { const base = make(x); if (base) return `${base.replace(/ 블록$/, '')} ${KIND[k]}`; }
  }
  for (const [p, t] of Object.entries(PREFIX)) if (n.startsWith(`${p}_`)) { const base = make(n.slice(p.length + 1)); if (base) return `${t} ${base}`; }
  return null;
}

// Reading names people type --------------------------------------------------
let index = null;
const squash = s => s.toLowerCase().replace(/minecraft:/g, '').replace(/[\s_\-'’.]/g, '');
function names() {
  if (!index) {
    index = new Map();
    for (const n of [...itemData().items, ...itemData().others]) for (const s of [n, displayName(n), ko(n)]) if (!index.has(squash(s))) index.set(squash(s), n);
    // Everyday words for the most common things.
    for (const [s, n] of Object.entries({ 나무: 'oak_log', 원목: 'oak_log', 통나무: 'oak_log', 판자: 'oak_planks', 나무판자: 'oak_planks', 코블: 'cobblestone', 돌벽돌: 'stone_bricks', 철: 'iron_ingot', 금: 'gold_ingot', 구리: 'copper_ingot', 레드스톤: 'redstone', 석영: 'quartz', 잔디: 'grass_block', 양털: 'white_wool', 콘크리트: 'white_concrete', 물: 'water_bucket', 표지판: 'oak_sign', 침대: 'white_bed', 문: 'oak_door', 울타리: 'oak_fence', 다락문: 'oak_trapdoor', iron: 'iron_ingot', gold: 'gold_ingot', wood: 'oak_log', log: 'oak_log', planks: 'oak_planks', cobble: 'cobblestone', copper: 'copper_ingot', quartz: 'quartz', grass: 'grass_block', wool: 'white_wool', concrete: 'white_concrete', water: 'water_bucket', sign: 'oak_sign', bed: 'white_bed', door: 'oak_door', fence: 'oak_fence', trapdoor: 'oak_trapdoor' })) if (!index.has(squash(s))) index.set(squash(s), n);
  }
  return index;
}
/** Item id for a Korean name, an English name or an id. */
export function findItem(text) {
  const all = names(), s = squash(text);
  // People write "oak logs" and "torches"; the game's names are mostly singular.
  return all.get(s) || all.get(s.replace(/s$/, '')) || all.get(s.replace(/es$/, '')) || null;
}

/** Items whose name contains the text, best matches first. */
export function searchItems(text, n = 8) {
  const q = squash(text);
  if (!q) return [];
  const score = i => { const a = squash(ko(i)), b = squash(i); return a === q || b === q ? 0 : a.startsWith(q) || b.startsWith(q) ? 1 : a.includes(q) || b.includes(q) ? 2 : 9; };
  return itemData().items.map(i => [score(i) * 10 + (score(i) ? (/_log$|_stem$|_planks$|^cobble|^stone$/.test(i) ? 0 : /_(wood|hyphae|button|pressure_plate|sign|banner|candle)$|^stripped|^infested|^waxed/.test(i) ? 2 : 1) : 0), ko(i).length, i]).filter(x => x[0] < 90).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map(x => x[2]);
}

/** Reads lists such as "64 oak logs, 3 stacks of cobblestone, dirt x120" or "참나무 원목 64, 조약돌 3세트". */
export function parseItems(text) {
  const items = {}, unknown = [];
  for (const raw of text.split(/[\n;·]+|,(?!\d{3}(?!\d))/).map(s => s.trim()).filter(Boolean)) {
    const m = /^(.*?)(?:\s+x\s*|\s*[:×*]\s*|\s+|(?<=\D))(\d[\d,.]*)\s*(세트|셋|스택|stacks?|셜커|shulkers?|개|장|묶음)?\s*$/i.exec(raw) || /^(\d[\d,.]*)\s*[x×*]?\s*(?:(stacks?)\s+(?:of\s+)?|(shulkers?(?:\s+box(?:es)?)?)\s+of\s+)?(.+)$/i.exec(raw);
    let name, num = 1, unit = '';
    if (!m) name = raw;
    else if (m.length === 5) { [, num, , , name] = m; unit = m[2] || m[3] || ''; }
    else [, name, num, unit = ''] = m;
    const item = findItem(name || '');
    if (!item) { unknown.push(raw); continue; }
    const per = /세트|셋|스택|stack|묶음/i.test(unit) ? stackSize(item) : /셜커|shulker/i.test(unit) ? 27 * stackSize(item) : 1;
    items[item] = (items[item] || 0) + Math.round(parseFloat(String(num).replace(/,/g, '')) * per);
  }
  return { items, unknown };
}
