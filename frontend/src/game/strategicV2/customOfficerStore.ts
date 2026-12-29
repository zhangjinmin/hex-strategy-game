/**
 * strategicV2/customOfficerStore.ts — 自定义人物持久化库（支持阵营差异化出身、阵营×性别随机姓名、显式 3D 旗舰绑定、多自建人物共存）
 */

import { reactive } from 'vue';
import type { AdmiralTag } from '../../types/game';
import type { AdmiralProfile, AdmiralStats7 } from '../brainV2/types';
import type { V2Faction } from '../tacticalV2/types';

export type OfficerOriginId =
  // 兼容旧版 4 出身 ID
  | 'noble'
  | 'academy'
  | 'frontier'
  | 'military_family'
  // 银河帝国专属出身
  | 'imp_noble'
  | 'imp_academy'
  | 'imp_guard'
  | 'imp_knight'
  | 'imp_military_family'
  | 'imp_fezzan_envoy'
  // 自由行星同盟专属出身
  | 'all_rosen_ritter'
  | 'all_academy'
  | 'all_el_facil'
  | 'all_heinessen_civic'
  | 'all_iserlohn_veteran'
  | 'all_fezzan_merchant';

export interface OfficerOriginDef {
  id: OfficerOriginId;
  faction: V2Faction;
  label: string;
  desc: string;
  startingAffinityHint: string;
  /** 建议开局自带的出身风味小句（用于新建默认生平） */
  defaultBio: string;
  /** 是否倾向于帝国贵族「·冯·」姓氏格式 */
  prefersVon?: boolean;
}

export interface CustomOfficerRecord extends AdmiralProfile {
  origin: OfficerOriginId;
  gender: 'male' | 'female';
  startingRank: '少尉' | '少校' | '准将' | '元帅';
  bio: string;
  createdAt: number;
}

/** 阵营专属人物出身库（帝国 6 种 / 同盟 6 种） */
export const FACTION_OFFICER_ORIGINS: ReadonlyArray<OfficerOriginDef> = Object.freeze([
  // ── 银河帝国（6 种） ──
  {
    id: 'imp_noble',
    faction: 'empire',
    label: '门阀大贵族世家',
    desc: '高登巴姆王朝旧门阀嫡系，开局坐拥显赫社交人脉与财政斡旋优势，但改革派对你心存戒备。',
    startingAffinityHint: '贵族/保皇派+15 · 改革派-10 · 征税斡旋加成',
    defaultBio: '出身帝国世代大贵族领地，誓以门阀荣耀与实绩重塑帝国秩序。',
    prefersVon: true,
  },
  {
    id: 'imp_academy',
    faction: 'empire',
    label: '帝国军官学校优等生',
    desc: '奥丁帝国幼年军校首席毕业，深受一线实干名将赏识，拜师成长与反谍推演效率显著提升。',
    startingAffinityHint: '战术/战略家+12 · 拜师成长+25% · 反谍加成',
    defaultBio: '帝国军官学校优等毕业生，立志以实绩打破门阀垄断。',
    prefersVon: false,
  },
  {
    id: 'imp_guard',
    faction: 'empire',
    label: '帝都近卫军出身',
    desc: '曾服役于无忧宫帝国近卫旅团，深谙宫廷仪轨与坚阵防卫，战败时更容易获得帝都政治庇护。',
    startingAffinityHint: '保皇/铁壁派+14 · 败战政治庇护 · 城防加成',
    defaultBio: '自无忧宫近卫旅团调任宇宙舰队，以忠诚与铁壁军纪著称。',
    prefersVon: true,
  },
  {
    id: 'imp_knight',
    faction: 'empire',
    label: '没落骑士领（下级贵族）',
    desc: '虽具「冯」之骑士封号却无豪门依托，深知平民与边疆疾苦，获改革派强烈共鸣。',
    startingAffinityHint: '改革派+14 · 治安/走私加成 · 行政效率+15%',
    defaultBio: '出身没落骑士家系，不甘屈居门阀之下，决心凭战功开辟新天地。',
    prefersVon: true,
  },
  {
    id: 'imp_military_family',
    faction: 'empire',
    label: '帝国军旅世家',
    desc: '祖辈累世效力于银河帝国宇宙舰队，在军中威望稳固，遭遇败战时享军部庇护容错。',
    startingAffinityHint: '军国/义理派+12 · 败战容错提升 · 随军战功+',
    defaultBio: '世代效忠帝国舰队的军旅后裔，视银河疆场为毕生归宿。',
    prefersVon: true,
  },
  {
    id: 'imp_fezzan_envoy',
    faction: 'empire',
    label: '驻费沙武官 / 情报背景',
    desc: '曾任帝国驻费沙自治领联络武官，熟稔商贸航道与黑市脉络，情报及商港事件收益突出。',
    startingAffinityHint: '情报/现实派+12 · 费沙商馆事件红利 · 贸易加成',
    defaultBio: '曾常驻费沙自治领洞察银河财税与谍报暗流，擅长以智破局。',
    prefersVon: false,
  },

  // ── 自由行星同盟（6 种） ──
  {
    id: 'all_rosen_ritter',
    faction: 'alliance',
    label: '蔷薇骑士团（Rosen Ritter）',
    desc: '同盟最负盛名的白兵与特种突击联队出身！深得先寇布等突击名将赏识，清剿与突袭战功大幅强化。',
    startingAffinityHint: '突击/强硬派+18 · 清剿海盗/地球教专属加成 · 战功+15%',
    defaultBio: '曾随蔷薇骑士团屡次执行绝地白兵突击，转任舰队指挥官后依然悍勇果决。',
  },
  {
    id: 'all_academy',
    faction: 'alliance',
    label: '同盟士官学校战史系',
    desc: '海尼森国防军士官学校出身，精研古今宇宙战史与以弱胜强之术，深受杨威利一系青睐。',
    startingAffinityHint: '战术/战略家+14 · 拜师成长+25% · 反谍推演加成',
    defaultBio: '原想在士官学校战史研究室度过余生，却被时代推向星海最前线。',
  },
  {
    id: 'all_el_facil',
    faction: 'alliance',
    label: '艾尔·法西尔边陲移民',
    desc: '出身边境殖民星域拓荒世家，深谙基层民生治安与星港补给运作，治理与移民事件收益极高。',
    startingAffinityHint: '民主/行政派+14 · 治安/走私/安置红利 · 行政+15%',
    defaultBio: '成长于边境殖民星艾尔·法西尔，誓言守卫每一座边疆平民的灯火。',
  },
  {
    id: 'all_heinessen_civic',
    faction: 'alliance',
    label: '海尼森政界学阀 / 议会秘书',
    desc: '出身首都名门或最高评议会幕僚系统，擅长舆论、预算与派系周旋，败战时易获政界保释。',
    startingAffinityHint: '政客/外交/高情商+14 · 败战议会庇护 · 税改斡旋加成',
    defaultBio: '熟悉海尼森议会政治与军政预算博弈，力图以制度与资源支撑民主防线。',
  },
  {
    id: 'all_iserlohn_veteran',
    faction: 'alliance',
    label: '回廊前线老兵子弟',
    desc: '父辈历经多次伊谢尔伦攻略战，在同盟老将群体中极具人缘，擅长持久防卫与败战重整。',
    startingAffinityHint: '老将/义理派+14 · 败战容错提升 · 防御/船坞加成',
    defaultBio: '出身伊谢尔伦回廊前线军人家庭，以老练沉稳的防线统御闻名军中。',
  },
  {
    id: 'all_fezzan_merchant',
    faction: 'alliance',
    label: '费沙通商航线护航出身',
    desc: '长期率护航舰队往返同盟与费沙商路，精于星港贸易、反走私与远洋补给调度。',
    startingAffinityHint: '后勤/情报派+12 · 费沙密使与商港招标专属红利',
    defaultBio: '常年护航于费沙回廊商路，深知补给线与情报网才是银河战争的命脉。',
  },
]);

/** 旧版导出兼容：返回全部 12 出身（或筛选指定阵营） */
export const OFFICER_ORIGINS = FACTION_OFFICER_ORIGINS;

export function getOriginsForFaction(faction: V2Faction): OfficerOriginDef[] {
  return FACTION_OFFICER_ORIGINS.filter((o) => o.faction === faction);
}

/** 兼容旧版 4 出身 ID，映射到等价的新版阵营专属出身定义 */
export function resolveOriginDef(origin: OfficerOriginId, faction: V2Faction): OfficerOriginDef {
  const exact = FACTION_OFFICER_ORIGINS.find((o) => o.id === origin);
  if (exact) return exact;
  if (faction === 'empire') {
    if (origin === 'noble') return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'imp_noble')!;
    if (origin === 'frontier') return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'imp_knight')!;
    if (origin === 'military_family') return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'imp_military_family')!;
    return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'imp_academy')!;
  }
  if (origin === 'noble') return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'all_heinessen_civic')!;
  if (origin === 'frontier') return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'all_el_facil')!;
  if (origin === 'military_family') return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'all_iserlohn_veteran')!;
  return FACTION_OFFICER_ORIGINS.find((o) => o.id === 'all_academy')!;
}

// ── 银英风阵营 × 性别随机姓名生成库 ──
const EMPIRE_MALE_GIVEN = [
  '莱昂', '奥斯卡', '克劳斯', '弗里德里希', '海因里希', '齐格蒙特', '沃尔夫冈', '古斯塔夫',
  '威廉', '埃里希', '康拉德', '格奥尔格', '迪特里希', '维尔纳', '洛塔尔', '阿尔布雷希特',
  '卡尔', '鲁道夫', '尤利乌斯', '霍斯特', '君特', '布鲁诺', '费迪南德', '奥托',
  '赫尔曼', '路德维希', '乌尔里希', '塞巴斯蒂安', '莱因霍尔德', '汉斯', '马库斯', '恩斯特',
];

const EMPIRE_FEMALE_GIVEN = [
  '希尔德加德', '安妮罗洁', '克里斯蒂娜', '伊丽莎白', '夏洛特', '阿德莱德', '卡塔琳娜', '玛格丽特',
  '索菲亚', '维多利亚', '弗里德里克', '路易莎', '瓦莱丽', '埃琳娜', '克劳迪娅', '海伦娜',
  '英格丽德', '贝娅特丽克丝', '格蕾塔', '艾尔莎', '多萝西娅', '莉莉安', '伊莎贝拉', '特蕾莎',
  '阿斯特丽德', '赫德维希',
];

const EMPIRE_VON_SURNAMES = [
  '施特恩', '阿尔登', '莱茵', '霍恩海姆', '法尔肯堡', '克劳塞维茨', '阿德勒', '艾森巴赫',
  '瓦尔德斯坦', '克鲁格', '贝格曼', '林登', '布吕歇尔', '毛奇', '兰茨贝格', '格奈森瑙',
  '罗森贝格', '海德堡', '斯特拉斯', '施陶芬贝格', '温克勒', '诺伊豪斯', '布兰登', '弗莱堡',
];

const EMPIRE_COMMON_SURNAMES = [
  '克莱因', '韦伯', '施密特', '霍夫曼', '诺伊曼', '布兰特', '里希特', '克雷默',
  '瓦格纳', '贝克尔', '席勒', '舒伯特', '鲍曼', '凯勒', '迈尔', '弗兰克',
];

const ALLIANCE_WESTERN_MALE_GIVEN = [
  '艾伦', '达斯提', '沃尔特', '爱德华', '亚历山大', '丹尼尔', '马丁', '雷蒙德',
  '奥利弗', '安东尼', '查尔斯', '维克托', '罗伯特', '托马斯', '塞缪尔', '大卫',
  '加布里埃尔', '尼古拉斯', '克里斯托弗', '菲利普', '阿瑟', '本杰明', '伊森', '诺亚',
  '卢卡斯', '亨利', '欧文', '塞巴斯蒂安',
];

const ALLIANCE_WESTERN_FEMALE_GIVEN = [
  '菲列特利加', '克莱尔', '艾米丽', '索菲', '维奥莱特', '爱丽丝', '伊芙琳', '娜塔莉',
  '格蕾丝', '奥黛丽', '艾琳', '米歇尔', '瑞秋', '汉娜', '莉莉', '凯瑟琳',
  '安娜', '瓦伦蒂娜', '塞琳娜', '克洛伊', '玛丽亚', '维罗妮卡', '艾玛', '奥利维亚',
];

const ALLIANCE_WESTERN_SURNAMES = [
  '凯恩', '格林希尔', '亚当斯', '卡特', '汉密尔顿', '斯图尔特', '莫里斯', '劳伦斯',
  '布莱克伍德', '斯特林', '霍华德', '道格拉斯', '弗雷泽', '阿什顿', '加西亚', '莫雷诺',
  '杜邦', '洛朗', '贝尔纳', '林德伯格', '索伦森', '科瓦尔斯基', '格兰特', '沃克',
  '怀特', '米勒', '贝内特', '帕克',
];

const ALLIANCE_EAST_SURNAMES = ['杨', '林', '陈', '周', '陆', '沈', '顾', '裴', '韩', '徐', '白', '叶'];
const ALLIANCE_EAST_MALE_GIVEN = ['明哲', '志远', '浩然', '景行', '维明', '书桓', '怀安', '承泽', '思齐', '清和'];
const ALLIANCE_EAST_FEMALE_GIVEN = ['清雅', '若兰', '文静', '思涵', '知微', '语嫣', '明月', '素心', '静姝', '安然'];

function pickRand<T>(arr: readonly T[], exclude?: string): T {
  if (arr.length <= 1) return arr[0];
  for (let i = 0; i < 6; i++) {
    const v = arr[Math.floor(Math.random() * arr.length)];
    if (String(v) !== exclude) return v;
  }
  return arr[Math.floor(Math.random() * arr.length)];
}

/** 按阵营、性别、出身自动生成符合银英世界观的随机军官姓名 */
export function generateRandomOfficerName(
  faction: V2Faction,
  gender: 'male' | 'female',
  origin?: OfficerOriginId,
  prevName?: string,
): string {
  for (let attempt = 0; attempt < 6; attempt++) {
    let candidate = '';
    if (faction === 'empire') {
      const given = pickRand(gender === 'female' ? EMPIRE_FEMALE_GIVEN : EMPIRE_MALE_GIVEN);
      const originDef = origin ? resolveOriginDef(origin, 'empire') : null;
      const useVon = originDef?.prefersVon !== undefined
        ? (originDef.prefersVon ? Math.random() < 0.85 : Math.random() < 0.35)
        : Math.random() < 0.65;
      if (useVon) {
        candidate = `${given}·冯·${pickRand(EMPIRE_VON_SURNAMES)}`;
      } else {
        candidate = `${given}·${pickRand(EMPIRE_COMMON_SURNAMES)}`;
      }
    } else {
      // 同盟多民族共和风：约 72% 欧美/拉丁/法/北欧名，约 28% 东亚名（致敬杨威利等设定）
      if (Math.random() < 0.28) {
        const sn = pickRand(ALLIANCE_EAST_SURNAMES);
        const gn = pickRand(gender === 'female' ? ALLIANCE_EAST_FEMALE_GIVEN : ALLIANCE_EAST_MALE_GIVEN);
        candidate = `${sn}${gn}`;
      } else {
        const given = pickRand(gender === 'female' ? ALLIANCE_WESTERN_FEMALE_GIVEN : ALLIANCE_WESTERN_MALE_GIVEN);
        const surname = pickRand(ALLIANCE_WESTERN_SURNAMES);
        candidate = `${given}·${surname}`;
      }
    }
    if (candidate !== prevName) return candidate;
  }
  return faction === 'empire' ? '奥斯卡·冯·莱茵' : '艾伦·凯恩';
}

const STORAGE_KEY = 'logh_v2_custom_officers_v1';

function loadSavedOfficers(): CustomOfficerRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfficers(list: CustomOfficerRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 忽略配额异常
  }
}

export const customOfficerState = reactive<{
  officers: CustomOfficerRecord[];
}>({
  officers: loadSavedOfficers(),
});

export function upsertCustomOfficer(draft: {
  id?: number;
  name: string;
  faction: V2Faction;
  gender: 'male' | 'female';
  origin: OfficerOriginId;
  startingRank: '少尉' | '少校' | '准将' | '元帅';
  flagshipName: string;
  flagshipModelFile?: string;
  imageId: string;
  customPortraitUrl?: string;
  stats: AdmiralStats7;
  tags: AdmiralTag[];
  bio: string;
}): CustomOfficerRecord {
  const existingIdx = draft.id ? customOfficerState.officers.findIndex((o) => o.id === draft.id) : -1;
  const nextId = draft.id ?? (90000 + Math.floor(Date.now() % 89999));

  const rec: CustomOfficerRecord = {
    id: nextId,
    name: draft.name.trim() || generateRandomOfficerName(draft.faction, draft.gender, draft.origin),
    faction: draft.faction,
    gender: draft.gender,
    origin: draft.origin,
    startingRank: draft.startingRank,
    rankName: draft.startingRank,
    flagshipName: draft.flagshipName.trim() || (draft.faction === 'empire' ? '苍狼' : '晨星'),
    flagshipModelFile: draft.flagshipModelFile?.trim() || undefined,
    imageId: draft.imageId || '9000',
    customPortraitUrl: draft.customPortraitUrl,
    stats: { ...draft.stats },
    tags: [...draft.tags],
    compatibility: 50 + (nextId % 35),
    ambition: draft.tags.includes('ambition_faction') ? 82 : 55,
    righteousness: draft.tags.includes('righteous') ? 85 : 60,
    isCustom: true,
    bio: draft.bio.trim(),
    createdAt: Date.now(),
  };

  if (existingIdx >= 0) {
    customOfficerState.officers.splice(existingIdx, 1, rec);
  } else {
    customOfficerState.officers.unshift(rec);
  }
  saveOfficers(customOfficerState.officers);
  return rec;
}

export function deleteCustomOfficer(id: number): void {
  const idx = customOfficerState.officers.findIndex((o) => o.id === id);
  if (idx >= 0) {
    customOfficerState.officers.splice(idx, 1);
    saveOfficers(customOfficerState.officers);
  }
}
