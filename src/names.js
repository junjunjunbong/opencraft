// Korean names for blocks, close to the ones used in the Korean version of the game.
import { catalog } from './blocks.js';
const WOOD = { oak: '참나무', spruce: '가문비나무', birch: '자작나무', jungle: '정글나무', acacia: '아카시아나무', dark_oak: '짙은 참나무', mangrove: '맹그로브나무', cherry: '벚나무', pale_oak: '창백한 참나무', crimson: '진홍빛', warped: '뒤틀린', bamboo: '대나무' };
const COLOUR = { white: '하얀색', orange: '주황색', magenta: '자홍색', light_blue: '하늘색', yellow: '노란색', lime: '연두색', pink: '분홍색', gray: '회색', light_gray: '회백색', cyan: '청록색', purple: '보라색', blue: '파란색', brown: '갈색', green: '초록색', red: '빨간색', black: '검은색' };
const KIND = { planks: '판자', log: '원목', wood: '나무', stem: '자루', hyphae: '균사', leaves: '잎', sapling: '묘목', stairs: '계단', slab: '반 블록', fence_gate: '울타리 문', fence: '울타리', wall: '담장', trapdoor: '다락문', door: '문', button: '버튼', pressure_plate: '압력판', hanging_sign: '매다는 표지판', sign: '표지판', wool: '양털', carpet: '양탄자', glazed_terracotta: '유광 테라코타', terracotta: '테라코타', concrete_powder: '콘크리트 가루', concrete: '콘크리트', stained_glass_pane: '색유리 판', stained_glass: '색유리', bed: '침대', candle: '양초', banner: '현수막', tulip: '튤립' };
const BASE = {
  stone: '돌', cobblestone: '조약돌', mossy_cobblestone: '이끼 낀 조약돌', stone_bricks: '석재 벽돌', cracked_stone_bricks: '금 간 석재 벽돌', mossy_stone_bricks: '이끼 낀 석재 벽돌', chiseled_stone_bricks: '조각된 석재 벽돌', smooth_stone: '매끄러운 돌', bricks: '벽돌',
  granite: '화강암', diorite: '섬록암', andesite: '안산암', polished_granite: '윤나는 화강암', polished_diorite: '윤나는 섬록암', polished_andesite: '윤나는 안산암', tuff: '응회암', tuff_bricks: '응회암 벽돌', polished_tuff: '윤나는 응회암', calcite: '방해석',
  deepslate: '심층암', cobbled_deepslate: '심층암 조약돌', polished_deepslate: '윤나는 심층암', deepslate_bricks: '심층암 벽돌', deepslate_tiles: '심층암 타일', cracked_deepslate_bricks: '금 간 심층암 벽돌', cracked_deepslate_tiles: '금 간 심층암 타일', blackstone: '흑암', polished_blackstone: '윤나는 흑암', polished_blackstone_bricks: '윤나는 흑암 벽돌', basalt: '현무암', smooth_basalt: '매끄러운 현무암',
  sandstone: '사암', smooth_sandstone: '매끄러운 사암', cut_sandstone: '깎인 사암', red_sandstone: '붉은 사암', sand: '모래', red_sand: '붉은 모래', gravel: '자갈', clay: '점토', dirt: '흙', coarse_dirt: '거친 흙', rooted_dirt: '뿌리내린 흙', podzol: '회백토', grass_block: '잔디 블록', dirt_path: '흙길', farmland: '경작지', mud: '진흙', packed_mud: '단단한 진흙', mud_bricks: '진흙 벽돌', moss_block: '이끼 블록', moss_carpet: '이끼 양탄자',
  quartz_block: '석영 블록', smooth_quartz: '매끄러운 석영 블록', quartz_bricks: '석영 벽돌', quartz_pillar: '석영 기둥', prismarine: '프리즈머린', prismarine_bricks: '프리즈머린 벽돌', dark_prismarine: '짙은 프리즈머린', nether_bricks: '네더 벽돌', red_nether_bricks: '붉은 네더 벽돌', end_stone_bricks: '엔드 석재 벽돌', purpur_block: '퍼퍼 블록', obsidian: '흑요석', terracotta: '테라코타', snow_block: '눈 블록', snow: '눈', ice: '얼음', packed_ice: '단단한 얼음', blue_ice: '푸른얼음',
  glass: '유리', glass_pane: '유리판', iron_bars: '철창', chain: '사슬', lantern: '랜턴', soul_lantern: '영혼 랜턴', torch: '횃불', soul_torch: '영혼 횃불', glowstone: '발광석', sea_lantern: '바다 랜턴', shroomlight: '버섯불', campfire: '모닥불', soul_campfire: '영혼 모닥불', jack_o_lantern: '잭 오 랜턴', carved_pumpkin: '조각된 호박', pumpkin: '호박', end_rod: '엔드 막대기', redstone_lamp: '레드스톤 조명',
  bookshelf: '책장', crafting_table: '제작대', furnace: '화로', blast_furnace: '용광로', smoker: '훈연기', barrel: '통', chest: '상자', loom: '베틀', cartography_table: '지도 제작대', fletching_table: '화살 제작대', smithing_table: '대장장이 작업대', lectern: '독서대', composter: '퇴비통', grindstone: '숫돌', stonecutter: '석재 절단기', enchanting_table: '마법 부여대', brewing_stand: '양조기', cauldron: '가마솥', anvil: '모루', bell: '종', ladder: '사다리', flower_pot: '화분', hay_block: '건초 더미', beacon: '신호기', hopper: '호퍼', bamboo: '대나무', bamboo_block: '대나무 블록',
  short_grass: '짧은 잔디', tall_grass: '긴 잔디', fern: '고사리', large_fern: '큰 고사리', dead_bush: '마른 덤불', poppy: '양귀비', dandelion: '민들레', oxeye_daisy: '데이지', cornflower: '수레국화', azure_bluet: '푸른 삼백초', allium: '알리움', blue_orchid: '파란색 난초', lily_of_the_valley: '은방울꽃', rose_bush: '장미 덤불', peony: '모란', lilac: '라일락', sunflower: '해바라기', azalea: '진달래', flowering_azalea: '꽃 핀 진달래', pink_petals: '분홍 꽃잎', vine: '덩굴', lily_pad: '수련잎', sugar_cane: '사탕수수', cactus: '선인장', wheat: '밀',
  water: '물', water_bucket: '물 양동이', lava: '용암', mushroom_stem: '버섯 자루', brown_mushroom_block: '갈색 버섯 블록', red_mushroom_block: '붉은 버섯 블록', iron_block: '철 블록', gold_block: '금 블록', diamond_block: '다이아몬드 블록', emerald_block: '에메랄드 블록', copper_block: '구리 블록', cut_copper: '깎인 구리', oxidized_copper: '산화된 구리', oxidized_cut_copper: '산화된 깎인 구리', weathered_cut_copper: '풍화된 깎인 구리', exposed_cut_copper: '노출된 깎인 구리', iron_door: '철문', iron_trapdoor: '철 다락문',
};
const longest = o => Object.keys(o).sort((a, b) => b.length - a.length);
const memo = new Map();
export function ko(name) {
  if (!memo.has(name)) memo.set(name, make(name));
  return memo.get(name);
}
function make(name) {
  if (BASE[name]) return BASE[name];
  if (name.startsWith('waxed_')) return `밀랍칠한 ${ko(name.slice(6))}`;
  if (name.startsWith('stripped_')) return `껍질 벗긴 ${ko(name.slice(9))}`;
  for (const [set] of [[WOOD], [COLOUR]]) for (const k of longest(set)) if (name.startsWith(k + '_') && KIND[name.slice(k.length + 1)]) return `${set[k]} ${KIND[name.slice(k.length + 1)]}`;
  for (const k of longest(KIND)) if (name.endsWith('_' + k)) {
    const b = name.slice(0, -k.length - 1), base = BASE[b] || BASE[b + 's'] || BASE[b + '_block'];
    if (base) return `${base} ${KIND[k]}`;
  }
  return catalog()?.blocks[name]?.id || name;
}
