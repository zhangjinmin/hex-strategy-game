/**
 * strategicV2/careerContentV2.ts — M3 生涯内容库：专属特技 / 星球突发事件链 / 历史引力与 IF 分岔 / 头像统一解析
 */

import { getPortrait } from '../../store/gameStore';
import { listCustomPortraits } from '../../config/customPortraits';
import {
  isLegacyOrDuplicateShipFile,
  isSupersededGenericShipFile,
  listShipModelFiles,
} from '../three/shipModels';
import type { AdmiralProfile, AdmiralStats7 } from '../brainV2/types';
import type { V2Faction } from '../tacticalV2/types';
import type { OfficerOriginId } from './customOfficerStore';
import type { AuthorityTier } from './authoritySystemV2';
import type {
  HistoryEventNodeV2,
  PlanetIncidentV2,
  SignatureSkillDef,
  SignatureSkillId,
  StarSystemV2,
} from './types';

// ── 1. 统一军官头像解析（支持本地上传 DataURL + M0 32 张自建 OVA 头像 + 186 原著提督立绘） ──
const CUSTOM_PORTRAIT_URL_MAP = new Map<string, string>(
  listCustomPortraits().map((p) => [p.id, p.url]),
);

export function resolveOfficerPortrait(
  admiral: Pick<AdmiralProfile, 'imageId' | 'customPortraitUrl'> | null | undefined,
): string {
  if (!admiral) return getPortrait('9000');
  if (admiral.customPortraitUrl && admiral.customPortraitUrl.trim().length > 0) {
    return admiral.customPortraitUrl;
  }
  const id = admiral.imageId || '9000';
  const customUrl = CUSTOM_PORTRAIT_URL_MAP.get(id);
  if (customUrl) return customUrl;
  return getPortrait(id);
}

// ── 2. 可预约专属旗舰清单（直连全模型库 GLB + 跨次元收藏船坞 + 新增 GLB 零代码自动发现！） ──
export type FlagshipCatalogGroup = 'canon' | 'hd_dock' | 'crossover' | 'custom_drop';

export interface FlagshipOption {
  name: string;
  faction: V2Faction | 'any';
  modelFile: string;
  group: FlagshipCatalogGroup;
  hullNote: string;
  hasDedicatedGlb: boolean;
}

export const RESERVE_FLAGSHIP_OPTIONS: readonly FlagshipOption[] = Object.freeze([
  // ── 银英帝国原著专属旗舰（伯伦希尔保留新版动画 DNT 与老版动画 OVA 双版本！） ──
  { name: '伯伦希尔（新版·DNT）', faction: 'empire', modelFile: 'flagship_brunhild_new.glb', group: 'canon', hullNote: '白银流线针翼帝皇级旗舰 · 新版动画《全新命题》造型', hasDedicatedGlb: true },
  { name: '伯伦希尔（老版·OVA）', faction: 'empire', modelFile: 'flagship_brunhild.glb', group: 'canon', hullNote: '白鹤弧线与双垂尾帝皇级旗舰 · 老版动画 OVA 经典造型', hasDedicatedGlb: true },
  { name: '巴尔巴洛沙', faction: 'empire', modelFile: 'flagship_barbarossa.glb', group: 'canon', hullNote: '绯红高速旗舰 · 均衡火控（专属精模 GLB）', hasDedicatedGlb: true },
  { name: '人狼', faction: 'empire', modelFile: 'flagship_Beiowolf.glb', group: 'canon', hullNote: '疾风舰队高速旗舰 · 极致机动（专属 GLB）', hasDedicatedGlb: true },
  { name: '帕西法尔', faction: 'empire', modelFile: 'flagship_Parcivale.glb', group: 'canon', hullNote: '铁壁重装旗舰 · 坚盾护航（专属精模 GLB）', hasDedicatedGlb: true },
  { name: '王虎', faction: 'empire', modelFile: 'flagship_Koenigstiger.glb', group: 'canon', hullNote: '黑色枪骑兵重火力突击旗舰（专属 GLB）', hasDedicatedGlb: true },
  { name: '维札尔', faction: 'empire', modelFile: 'flagship_Vissarr.glb', group: 'canon', hullNote: '沉默提督长程指挥旗舰（专属 GLB）', hasDedicatedGlb: true },
  { name: '亚斯古里', faction: 'empire', modelFile: 'flagship_Ashgrimm.glb', group: 'canon', hullNote: '突击战列旗舰 · 均衡攻坚（专属 GLB）', hasDedicatedGlb: true },
  { name: '柏林', faction: 'empire', modelFile: 'flagship_Berlin.glb', group: 'canon', hullNote: '门阀大贵族巨型礼仪旗舰（专属 GLB）', hasDedicatedGlb: true },
  { name: '冯凯尔', faction: 'empire', modelFile: 'flagship_Vonkel.glb', group: 'canon', hullNote: '稳健防卫旗舰（专属 GLB）', hasDedicatedGlb: true },
  // ── 银英同盟原著专属旗舰（含新版动画 DNT 与老版动画 OVA 双版本休伯利安！） ──
  { name: '休伯利安（新版·DNT）', faction: 'alliance', modelFile: 'flagship_hyperion_new.glb', group: 'canon', hullNote: '两段式舰体与下挂舰桥 · 新版动画《全新命题》造型', hasDedicatedGlb: true },
  { name: '休伯利安（老版·OVA）', faction: 'alliance', modelFile: 'flagship_hyperion.glb', group: 'canon', hullNote: '经典长方体双排天线第13舰队旗舰 · 老版动画 OVA 造型', hasDedicatedGlb: true },
  { name: '尤利西斯', faction: 'alliance', modelFile: 'flagship_Ulysses.glb', group: 'canon', hullNote: '幸运战列舰 · 同盟高机动旗舰（专属 GLB）', hasDedicatedGlb: true },
  { name: '特里古拉夫', faction: 'alliance', modelFile: 'flagship_Triglav.glb', group: 'canon', hullNote: '游击舰队快攻指挥旗舰（专属 GLB）', hasDedicatedGlb: true },
  { name: '盘古', faction: 'alliance', modelFile: 'flagship_Pangu.glb', group: 'canon', hullNote: '同盟重装攻坚旗舰（专属 GLB）', hasDedicatedGlb: true },
  { name: '列达Ⅱ号', faction: 'alliance', modelFile: 'alliance_leda2.glb', group: 'canon', hullNote: '同盟高速指挥巡航旗舰（专属 GLB）', hasDedicatedGlb: true },

  // ── 帝国/同盟制式指挥舰船坞（独立造型舰体，已移除与老版伯伦希尔重复的 hd_imp_flag_1） ──
  { name: '帝国Ⅲ型战列旗舰', faction: 'empire', modelFile: 'hd_imp_flag_3.glb', group: 'hd_dock', hullNote: '重炮流线舰体 · 帝国主力标准舰队旗舰', hasDedicatedGlb: true },
  { name: '帝国Ⅳ型重装旗舰', faction: 'empire', modelFile: 'hd_imp_flag_4.glb', group: 'hd_dock', hullNote: '强化装甲舰桥 · 前线提督标准指挥舰', hasDedicatedGlb: true },
  { name: '帝国Ⅵ型突击旗舰', faction: 'empire', modelFile: 'hd_imp_flag_6.glb', group: 'hd_dock', hullNote: '大型前掠腹翼 · 高速突击编队领舰', hasDedicatedGlb: true },
  { name: '帝国Ⅶ型近卫旗舰', faction: 'empire', modelFile: 'hd_imp_flag_7.glb', group: 'hd_dock', hullNote: '四联尾天线仪仗级超重指挥战舰', hasDedicatedGlb: true },
  { name: '帝国双体联装旗舰', faction: 'empire', modelFile: 'hd_imp_flag_double.glb', group: 'hd_dock', hullNote: '罕见双舰体联装超重型指挥旗舰', hasDedicatedGlb: true },
  { name: '同盟Ⅱ型指挥旗舰', faction: 'alliance', modelFile: 'hd_fpa_flagship2.glb', group: 'hd_dock', hullNote: '阿贾克斯/帕德克洛斯系主力指挥旗舰', hasDedicatedGlb: true },
  { name: '同盟Ⅲ型指挥旗舰', faction: 'alliance', modelFile: 'hd_fpa_flagship3.glb', group: 'hd_dock', hullNote: '同盟重炮舰队制式领舰', hasDedicatedGlb: true },
  { name: '同盟Ⅳ型指挥旗舰', faction: 'alliance', modelFile: 'hd_fpa_flagship4.glb', group: 'hd_dock', hullNote: '同盟厚甲防线指挥旗舰', hasDedicatedGlb: true },
  { name: '同盟Ⅴ型指挥旗舰', faction: 'alliance', modelFile: 'hd_fpa_flagship5.glb', group: 'hd_dock', hullNote: '宽体强化机动远征旗舰', hasDedicatedGlb: true },
  { name: '同盟Ⅵ型指挥旗舰', faction: 'alliance', modelFile: 'hd_fpa_flagship6.glb', group: 'hd_dock', hullNote: '同盟高火力攻坚指挥旗舰', hasDedicatedGlb: true },
  { name: '同盟Ⅶ型指挥旗舰', faction: 'alliance', modelFile: 'hd_fpa_flagship7.glb', group: 'hd_dock', hullNote: '同盟大舰队统帅级旗舰', hasDedicatedGlb: true },
  { name: '同盟Ⅷ型指挥旗舰', faction: 'alliance', modelFile: 'hd_fpa_flagship8.glb', group: 'hd_dock', hullNote: '同盟新型号实验指挥旗舰', hasDedicatedGlb: true },
  { name: '自由级突击指挥舰', faction: 'alliance', modelFile: 'hd_untitled.glb', group: 'hd_dock', hullNote: '多联推进实验级高速巡洋指挥舰', hasDedicatedGlb: true },

  // ── 跨次元特别收藏船坞（全阵营通用，含星际迷航 / 星球大战 / 宇宙战舰大和号！） ──
  { name: '进取号 (NCC-1701)', faction: 'any', modelFile: 'flagship_NC1701.glb', group: 'crossover', hullNote: '星际迷航 · 星际联邦宪章级企业号（跨次元收藏 GLB）', hasDedicatedGlb: true },
  { name: '帝国歼星舰', faction: 'any', modelFile: 'flagship_StarDestroyer.glb', group: 'crossover', hullNote: '星球大战 · 楔形超巨型歼星舰（跨次元收藏 GLB）', hasDedicatedGlb: true },
  { name: '宇宙战舰大和号', faction: 'any', modelFile: 'flagship_Yamato2205.glb', group: 'crossover', hullNote: '宇宙战舰大和号 2205 · 波动炮战舰（跨次元收藏 GLB）', hasDedicatedGlb: true },
  { name: '千年隼号', faction: 'any', modelFile: 'flagship_MillenniumFalcon.glb', group: 'crossover', hullNote: '星球大战 · 柯尔里亚高速改造型（跨次元收藏 GLB）', hasDedicatedGlb: true },
  { name: '克林贡猛禽战舰', faction: 'any', modelFile: 'flagship_BirdofPrey.glb', group: 'crossover', hullNote: '星际迷航 · 隐形突袭猛禽级战舰（跨次元收藏 GLB）', hasDedicatedGlb: true },
]);

/** 动态聚合全部可用专属旗舰：内置银英/高清/跨次元船坞 + 自动扫描 assets/ship/ 下新增未登记 GLB（零改代码扩容！） */
export function listFlagshipCatalogForFaction(faction: V2Faction): FlagshipOption[] {
  const knownFiles = new Set<string>(RESERVE_FLAGSHIP_OPTIONS.map((o) => o.modelFile));
  const baseList = RESERVE_FLAGSHIP_OPTIONS.filter((o) => o.faction === faction || o.faction === 'any');

  // 自动扫描 assets/ship/*.glb 中所有用户新增的未登记扩展旗舰（自动排除通用杂兵舰、重复文件与旧版废稿）
  const genericSkip = /^(empire|alliance)_fast_battleship\.glb$|^hd_(imp|fpa)_(battle_|cruiser|destroyer|carrier|corvette|cargo|transport|builder|engineering|valkyrie|spartinian|standard_battle)/i;
  const extras: FlagshipOption[] = [];
  for (const file of listShipModelFiles()) {
    if (knownFiles.has(file) || isLegacyOrDuplicateShipFile(file) || isSupersededGenericShipFile(file) || genericSkip.test(file)) {
      continue;
    }
    const stem = file.replace(/\.glb$/i, '').replace(/^flagship_/i, '');
    extras.push({
      name: `扩展舰·${stem}`,
      faction: 'any',
      modelFile: file,
      group: 'custom_drop',
      hullNote: `自动识别新增 3D 模型 (${file}) · 零代码直通战场`,
      hasDedicatedGlb: true,
    });
  }
  return [...baseList, ...extras];
}

// ── 3. 八大名将可传授专属战术特技（拜师亲密度 >= 65 习得，永久加成并实装进 TacticalV2！） ──
export const SIGNATURE_SKILLS: Record<SignatureSkillId, SignatureSkillDef> = {
  gale_wolf: {
    id: 'gale_wolf',
    name: '疾风之狼',
    mentorName: '米达麦亚',
    faction: 'empire',
    summary: '极速穿插与变阵响应，战场机动与转向效率显著跃升。',
    statBonus: { mobility: 6, attack: 3 },
    tacticalHint: '机动 +6 · 攻击 +3（3D 战场航速/转向与侧翼包抄强化）',
  },
  precision_fire: {
    id: 'precision_fire',
    name: '精准火控',
    mentorName: '吉尔菲艾斯',
    faction: 'empire',
    summary: '舰队协同与主炮集火精密无缺，攻防后勤全面均衡。',
    statBonus: { command: 4, attack: 4, operations: 3 },
    tacticalHint: '统率 +4 · 攻击 +4 · 运营 +3（高稳定输出与补给续航）',
  },
  iron_wall: {
    id: 'iron_wall',
    name: '铁壁之阵',
    mentorName: '缪拉',
    faction: 'empire',
    summary: '危局中稳如磐石的防卫阵法，大幅降低战损与士气崩溃。',
    statBonus: { defense: 7, command: 3 },
    tacticalHint: '防御 +7 · 统率 +3（正面抗压与残局守线核心技）',
  },
  black_lancer: {
    id: 'black_lancer',
    name: '黑色枪骑兵突贯',
    mentorName: '毕典菲尔特',
    faction: 'empire',
    summary: '舍身楔形突击，以压倒性正面火力撕碎敌军中军。',
    statBonus: { attack: 8, mobility: 2 },
    tacticalHint: '攻击 +8 · 机动 +2（极高爆发力与楔形突穿加成）',
  },
  twin_star_eye: {
    id: 'twin_star_eye',
    name: '金银妖瞳·双翼合围',
    mentorName: '罗严塔尔',
    faction: 'empire',
    summary: '洞察敌阵弱点，攻守转换凌厉且擅长大舰队夹击。',
    statBonus: { tactics: 5, command: 4, attack: 3 },
    tacticalHint: '战术 +5 · 统率 +4 · 攻击 +3（全能统帅级特技）',
  },
  invincible_magician: {
    id: 'invincible_magician',
    name: '不败魔术',
    mentorName: '杨威利',
    faction: 'alliance',
    summary: '以弱胜强的反制与诱敌艺术，极大提升侦察、变阵与以少打多能力。',
    statBonus: { intelligence: 6, tactics: 6 },
    tacticalHint: '情报 +6 · 战术 +6（战雾侦察与阵型克制收益大幅提升）',
  },
  veteran_line: {
    id: 'veteran_line',
    name: '老将坚阵',
    mentorName: '比克古',
    faction: 'alliance',
    summary: '历经数十载星际战火的沉稳统御，绝境中仍能维持全军死战。',
    statBonus: { defense: 6, command: 5 },
    tacticalHint: '防御 +6 · 统率 +5（士气韧性与持久防线核心技）',
  },
  guerrilla_sting: {
    id: 'guerrilla_sting',
    name: '革命游击',
    mentorName: '亚典波罗',
    faction: 'alliance',
    summary: '专切补给线与侧翼骚扰的灵动战法，打完即撤令重兵无计可施。',
    statBonus: { mobility: 5, intelligence: 4, operations: 2 },
    tacticalHint: '机动 +5 · 情报 +4 · 运营 +2（绕后断粮与伏击专精）',
  },
};

export function findTeachableSkillForAdmiral(name: string): SignatureSkillId | null {
  for (const def of Object.values(SIGNATURE_SKILLS)) {
    if (def.mentorName === name) return def.id;
  }
  return null;
}

export function applyLearnedSkillBonuses(base: AdmiralStats7, skills: SignatureSkillId[]): AdmiralStats7 {
  const out: AdmiralStats7 = { ...base };
  for (const sid of skills) {
    const def = SIGNATURE_SKILLS[sid];
    if (!def) continue;
    for (const [k, v] of Object.entries(def.statBonus)) {
      const key = k as keyof AdmiralStats7;
      out[key] = Math.min(100, out[key] + (v ?? 0));
    }
  }
  return out;
}

// ── 4. 星球突发事件链生成（M4 玩法内核，深度融合 5 指标、出身与 28 维标签） ──
export function generatePlanetIncidentV2(opts: {
  sys: StarSystemV2;
  faction: V2Faction;
  officerName: string;
  officerRank: string;
  origin: OfficerOriginId;
  dateLabel: string;
  seed: number;
  usedTemplateIds: Set<string>;
}): PlanetIncidentV2 {
  const { sys, faction, officerName, officerRank, origin, dateLabel, seed, usedTemplateIds } = opts;
  const isEmp = faction === 'empire';
  const frontierBonus = origin === 'frontier' || origin === 'imp_knight' || origin === 'all_el_facil';
  const nobleBonus = origin === 'noble' || origin === 'imp_noble' || origin === 'all_heinessen_civic';
  const academyBonus = origin === 'academy' || origin === 'imp_academy' || origin === 'all_academy';
  const rosenBonus = origin === 'all_rosen_ritter';
  const fezzanBonus = origin === 'imp_fezzan_envoy' || origin === 'all_fezzan_merchant';
  const guardVetBonus = origin === 'imp_guard' || origin === 'all_iserlohn_veteran';

  const pool: Array<() => PlanetIncidentV2> = [
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'smuggling_ring',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'smuggling',
      severity: sys.security < 55 ? 'urgent' : 'routine',
      title: `【${sys.name}】轨道黑市与违禁军需走私案`,
      description: `海关雷达截获三艘无标识费沙货轮正暗中向「${sys.name}」外轨空间站卸载军用氦-3 与光束聚焦晶体。涉案人员声称背后有军部要员默许，作为驻地${officerRank}，你决定如何处置？`,
      dateLabel,
      choices: [
        {
          id: 'raid_clean',
          label: '连夜率巡逻舰突袭查封，全数充公',
          hint: frontierBonus ? '治安+12 · 军费+1,200 · 军功+95（边陲子弟额外破案加成！）' : '治安+9 · 军费+900 · 军功+75 · 繁荣-2',
          bonusTag: frontierBonus ? '边陲出身加成' : undefined,
          economyDelta: frontierBonus ? 0 : -2,
          securityDelta: frontierBonus ? 12 : 9,
          industryDelta: 2,
          defenseDelta: 0,
          moraleDelta: 4,
          treasuryDelta: frontierBonus ? 1200 : 900,
          meritDelta: frontierBonus ? 95 : 75,
          statGain: { intelligence: 1 },
          outcomeText: `你带队精确封锁泊港气闸，起获大批走私燃料并移交宪兵队，「${sys.name}」商港秩序大为肃清。`,
        },
        {
          id: 'tax_legalize',
          label: '课以重额罚金并收编为特许补给航线',
          hint: '繁荣+8 · 军费+1,600 · 治安-4 · 军功+50',
          economyDelta: 8,
          securityDelta: -4,
          industryDelta: 3,
          defenseDelta: 0,
          moraleDelta: -2,
          treasuryDelta: 1600,
          meritDelta: 50,
          statGain: { operations: 1 },
          outcomeText: `商团缴纳高额关税后转为半公开补给渠道，星港吞吐量与财政立刻激增，但底层宪兵颇有微词。`,
        },
        {
          id: 'trace_upstream',
          label: '放长线追踪幕后联络人，顺藤摸瓜呈报统帅部',
          hint: '情报+2 · 治安+5 · 军功+85',
          economyDelta: 1,
          securityDelta: 5,
          industryDelta: 0,
          defenseDelta: 3,
          moraleDelta: 2,
          treasuryDelta: 400,
          meritDelta: 85,
          statGain: { intelligence: 2 },
          outcomeText: `你密令侦察艇静默尾随，成功锁定渗透星域的敌方谍报中继站，情报部门对你刮目相看。`,
        },
      ],
    }),
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'aristocrat_tax',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'aristocrat_tax',
      severity: 'urgent',
      title: isEmp ? `【${sys.name}】领地门阀抗缴战时军税` : `【${sys.name}】地方财团抵制战时特别预算`,
      description: isEmp
        ? `「${sys.name}」的旧贵族领主联合三座庄园拒绝履行本月战时补给征调，并扬言向帝国首都门阀告状。星港船坞正急需资金运转。`
        : `「${sys.name}」的几家军工财团以评议会程序争议为由拖延缴税，致使舰队船坞补给预算出现缺口，舆论议论纷纷。`,
      dateLabel,
      choices: [
        {
          id: 'enforce_law',
          label: '依法铁腕强制征缴，绝不姑息特权',
          hint: '军费+1,800 · 民心+8 · 工业+4 · 军功+85',
          economyDelta: -2,
          securityDelta: 5,
          industryDelta: 4,
          defenseDelta: 0,
          moraleDelta: 8,
          treasuryDelta: 1800,
          meritDelta: 85,
          statGain: { command: 1 },
          outcomeText: `你亲自押送审计官接管滞纳金库，平民与基层水兵拍手称快，船坞补给得以按期复工。`,
        },
        {
          id: 'diplomatic_deal',
          label: '登门斡旋，以轨道商港优先泊位换取足额献金',
          hint: nobleBonus ? '军费+2,200 · 繁荣+8 · 军功+90（门阀世家周旋加成！）' : '军费+1,300 · 繁荣+6 · 民心-3 · 军功+65',
          bonusTag: nobleBonus ? '门阀世家加成' : undefined,
          economyDelta: nobleBonus ? 8 : 6,
          securityDelta: 2,
          industryDelta: 2,
          defenseDelta: 0,
          moraleDelta: nobleBonus ? 1 : -3,
          treasuryDelta: nobleBonus ? 2200 : 1300,
          meritDelta: nobleBonus ? 90 : 65,
          statGain: { operations: 1 },
          outcomeText: `一番体面的礼节博弈后，地方豪绅不仅补齐税款，还额外出资扩建了民用星港航站楼。`,
        },
      ],
    }),
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'starport_bid',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'starport_bid',
      severity: 'routine',
      title: `【${sys.name}】轨道船坞与环形星港扩建招标`,
      description: `随着星域贸易升温，「${sys.name}」低轨泊位长期爆满。工程部呈上两份扩建蓝图：一份偏向民用星际商业环，一份偏向重装甲舰船维修干船坞。`,
      dateLabel,
      choices: [
        {
          id: 'commercial_hub',
          label: '批准环形商贸星港蓝图（优先拉动繁荣演进）',
          hint: '繁荣+13 · 民心+6 · 军费-900 · 军功+70',
          economyDelta: 13,
          securityDelta: 0,
          industryDelta: 3,
          defenseDelta: 0,
          moraleDelta: 6,
          treasuryDelta: -900,
          meritDelta: 70,
          statGain: { operations: 2 },
          outcomeText: `崭新的环形商业星港投入运营，行星轨道灯网肉眼可见地璀璨扩张！`,
        },
        {
          id: 'military_dock',
          label: '批准重型军用干船坞蓝图（强化造舰与城防）',
          hint: '工业+13 · 城防+7 · 军费-900 · 军功+80',
          economyDelta: 2,
          securityDelta: 2,
          industryDelta: 13,
          defenseDelta: 7,
          moraleDelta: 2,
          treasuryDelta: -900,
          meritDelta: 80,
          statGain: { defense: 1, operations: 1 },
          outcomeText: `三座大型战列舰维修坞台封顶竣工，前线舰队在此地的整补吞吐效率大幅跃升。`,
        },
        {
          id: 'audit_joint',
          label: '公开透明联合招标，严审预算避免虚报',
          hint: '繁荣+7 · 工业+7 · 治安+4 · 军费-400 · 军功+75',
          economyDelta: 7,
          securityDelta: 4,
          industryDelta: 7,
          defenseDelta: 2,
          moraleDelta: 5,
          treasuryDelta: -400,
          meritDelta: 75,
          statGain: { operations: 1 },
          outcomeText: `你逐项核减了虚高承包条款，以极低财政代价实现了商贸与船坞的双线均衡扩容。`,
        },
      ],
    }),
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'earth_cult',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'earth_cult',
      severity: 'crisis',
      title: `【${sys.name}】疑似「地球教」地下狂热据点现踪`,
      description: `安全局在行星地下城截获一批印有荒废地球徽记的密信，数名基层通讯兵疑似被狂热分子渗透，企图在轨道防御网中植入后门！`,
      dateLabel,
      choices: [
        {
          id: 'purge_cell',
          label: rosenBonus ? '率蔷薇骑士团精锐突击破门，雷霆端掉地下巢穴' : '联合宪兵全城布控，雷霆端掉地下传教巢穴',
          hint: rosenBonus ? '治安+16 · 城防+10 · 军功+145 · 攻击+1 · 情报+1（蔷薇骑士团突击加成！）' : '治安+13 · 城防+8 · 军功+110 · 情报+1',
          bonusTag: rosenBonus ? '蔷薇骑士团加成' : undefined,
          economyDelta: -1,
          securityDelta: rosenBonus ? 16 : 13,
          industryDelta: 0,
          defenseDelta: rosenBonus ? 10 : 8,
          moraleDelta: rosenBonus ? 6 : 3,
          treasuryDelta: -300,
          meritDelta: rosenBonus ? 145 : 110,
          statGain: rosenBonus ? { attack: 1, intelligence: 1, defense: 1 } : { intelligence: 1, defense: 1 },
          outcomeText: rosenBonus
            ? `蔷薇骑士团白兵突击队神兵天降，三分钟内生擒地球教全部潜伏骨干，全星域士气大振！`
            : `突击队在午夜一举捣毁地球教暗桩，缴获全套加密通讯码本，及时化解轨道防线瘫痪危机。`,
        },
        {
          id: 'honey_trap',
          label: '将计就计发送假布防图，反向诱捕幕后主教使者',
          hint: academyBonus ? '情报+2 · 战术+1 · 军功+125 · 治安+10（军校推演加成！）' : '情报+2 · 军功+105 · 治安+8',
          bonusTag: academyBonus ? '军校优等生加成' : undefined,
          economyDelta: 0,
          securityDelta: academyBonus ? 10 : 8,
          industryDelta: 0,
          defenseDelta: 6,
          moraleDelta: 4,
          treasuryDelta: 200,
          meritDelta: academyBonus ? 125 : 105,
          statGain: academyBonus ? { intelligence: 2, tactics: 1 } : { intelligence: 2 },
          outcomeText: `假情报成功诱出潜伏多年的高层联络官，你的反谍战例被收录为军部示范教材。`,
        },
      ],
    }),
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'pirates_raid',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'pirates',
      severity: 'urgent',
      title: `【${sys.name}】宇宙海盗舰队劫掠外轨补给航线`,
      description: `一伙装备退役巡洋舰的武装海盗趁防务空档袭扰「${sys.name}」外轨民船，商路受阻，民心惶惶。${officerName}，前线急需决断！`,
      dateLabel,
      choices: [
        {
          id: 'ambush_pirates',
          label: rosenBonus ? '亲率突击艇强行接舷白兵战，斩首海盗旗舰' : '亲率快艇分队设伏陨石带，全歼海盗先锋',
          hint: rosenBonus ? '治安+15 · 民心+11 · 军功+135 · 机动+1 · 攻击+2（蔷薇骑士团加成！）' : '治安+12 · 民心+8 · 军功+105 · 机动+1 · 攻击+1',
          bonusTag: rosenBonus ? '蔷薇骑士团加成' : undefined,
          economyDelta: 3,
          securityDelta: rosenBonus ? 15 : 12,
          industryDelta: 0,
          defenseDelta: 5,
          moraleDelta: rosenBonus ? 11 : 8,
          treasuryDelta: rosenBonus ? 950 : 600,
          meritDelta: rosenBonus ? 135 : 105,
          statGain: rosenBonus ? { mobility: 1, attack: 2 } : { mobility: 1, attack: 1 },
          outcomeText: rosenBonus
            ? `你带队以教科书般的强袭接舷战直接夺下海盗母舰，战利品与声望双丰收！`
            : `你借小行星带隐蔽跃迁包抄海盗归路，一举击沉贼首座舰并追回全部被劫商货！`,
        },
        {
          id: 'escort_convoy',
          label: '重组轨道预警卫星网与护航编队，固守商路',
          hint: guardVetBonus ? '城防+14 · 治安+10 · 繁荣+6 · 军功+95（近卫/老兵阵地加成！）' : '城防+10 · 治安+8 · 繁荣+5 · 军费-400 · 军功+75',
          bonusTag: guardVetBonus ? '防线老兵加成' : undefined,
          economyDelta: guardVetBonus ? 6 : 5,
          securityDelta: guardVetBonus ? 10 : 8,
          industryDelta: 0,
          defenseDelta: guardVetBonus ? 14 : 10,
          moraleDelta: 5,
          treasuryDelta: guardVetBonus ? -200 : -400,
          meritDelta: guardVetBonus ? 95 : 75,
          statGain: { defense: 2 },
          outcomeText: `海盗见护航网密不透风只得远遁，星系航运迅速恢复通畅。`,
        },
      ],
    }),
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'fezzan_intel_broker',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'fezzan_intel',
      severity: 'routine',
      title: `【${sys.name}】费沙驻外商馆密使来访`,
      description: `一位身着暗绿礼服的费沙情报商秘密递上名帖：只要支付一笔信息咨询费，他愿提供敌方前线补给薄弱环节与最新星域商贸配额。`,
      dateLabel,
      choices: [
        {
          id: 'buy_intel',
          label: '秘密购入敌情与商贸配额',
          hint: fezzanBonus ? '军费-400 · 繁荣+13 · 情报+2 · 运营+1 · 军功+105（费沙人脉半价加成！）' : '军费-800 · 繁荣+9 · 情报+2 · 军功+80',
          bonusTag: fezzanBonus ? '费沙人脉加成' : undefined,
          economyDelta: fezzanBonus ? 13 : 9,
          securityDelta: 0,
          industryDelta: 3,
          defenseDelta: 3,
          moraleDelta: 2,
          treasuryDelta: fezzanBonus ? -400 : -800,
          meritDelta: fezzanBonus ? 105 : 80,
          statGain: fezzanBonus ? { intelligence: 2, operations: 1 } : { intelligence: 2 },
          outcomeText: `费沙商馆果然消息灵通，你据此调整了防务与商船航表，军政业绩双双飙升。`,
        },
        {
          id: 'decline_clean',
          label: '婉拒黑市交易，坚守军人本分并加强反间谍检查',
          hint: '治安+7 · 民心+6 · 统率+1 · 军功+65',
          economyDelta: 0,
          securityDelta: 7,
          industryDelta: 0,
          defenseDelta: 4,
          moraleDelta: 6,
          treasuryDelta: 0,
          meritDelta: 65,
          statGain: { command: 1 },
          outcomeText: `你不为商贾利诱所动的风骨在军中传开，驻军纪律与信任度明显提升。`,
        },
      ],
    }),
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'shipyard_strike',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'shipyard_strike',
      severity: 'routine',
      title: `【${sys.name}】轨道船坞技师连轴赶工引发工潮`,
      description: `战时紧急增产令导致「${sys.name}」3 号船坞技师连续超负荷轮班，部分资深工程师停工请愿，新舰舾装面临延期风险。`,
      dateLabel,
      choices: [
        {
          id: 'improve_welfare',
          label: '特批加班津贴并优化轮班排程，安抚核心技师',
          hint: '军费-700 · 工业+10 · 民心+10 · 军功+75',
          economyDelta: 3,
          securityDelta: 4,
          industryDelta: 10,
          defenseDelta: 0,
          moraleDelta: 10,
          treasuryDelta: -700,
          meritDelta: 75,
          statGain: { operations: 1, command: 1 },
          outcomeText: `技师们深受鼓舞，不但迅速复工，还自发改良了推进器组装工艺，产能创新高！`,
        },
        {
          id: 'military_discipline',
          label: '以战时军法强令复工，严保交付节点',
          hint: '工业+6 · 城防+4 · 民心-7 · 治安-3 · 军功+55',
          economyDelta: 0,
          securityDelta: -3,
          industryDelta: 6,
          defenseDelta: 4,
          moraleDelta: -7,
          treasuryDelta: 0,
          meritDelta: 55,
          outcomeText: `船坞在宪兵监督下勉强按期交舰，但地方民众对军政当局的怨气悄然累积。`,
        },
      ],
    }),
    () => ({
      id: `inc_${Date.now()}_${seed}`,
      templateId: 'refugee_relief',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'refugee_relief',
      severity: 'routine',
      title: `【${sys.name}】前线战区移民船队请求靠泊安置`,
      description: `五艘满载边陲移民的民用运输船因附近星域交火逃抵「${sys.name}」外轨，港务部门因收容能力紧张请示你的意见。`,
      dateLabel,
      choices: [
        {
          id: 'open_port',
          label: '开放军港备用舱段紧急安置，并吸纳青壮进厂就业',
          hint: '军费-600 · 民心+12 · 繁荣+7 · 工业+5 · 军功+85',
          economyDelta: 7,
          securityDelta: -1,
          industryDelta: 5,
          defenseDelta: 0,
          moraleDelta: 12,
          treasuryDelta: -600,
          meritDelta: 85,
          statGain: { command: 1, operations: 1 },
          outcomeText: `移民中的熟练工程师与商贩很快融入本地社区，为「${sys.name}」注入了勃勃生机。`,
        },
        {
          id: 'supply_redirect',
          label: '免费补给食物与燃料，护送其转往后方安全星系',
          hint: '军费-300 · 治安+6 · 民心+6 · 军功+65',
          economyDelta: 2,
          securityDelta: 6,
          industryDelta: 0,
          defenseDelta: 2,
          moraleDelta: 6,
          treasuryDelta: -300,
          meritDelta: 65,
          outcomeText: `安排妥帖有序，既保全了星系防务秩序，也赢得了难民由衷的感激。`,
        },
      ],
    }),
  ];

  // 优先匹配危机类型（低治安优先出盗匪/地球教/走私）并避免短期重复
  let candidates = pool.map((fn) => fn());
  const unused = candidates.filter((c) => !usedTemplateIds.has(c.templateId));
  if (unused.length > 0) candidates = unused;

  if (sys.security < 48) {
    const urgentOnes = candidates.filter((c) => c.severity !== 'routine');
    if (urgentOnes.length > 0) candidates = urgentOnes;
  }

  return candidates[Math.abs(seed) % candidates.length];
}

// ── 5. 4EX 经典历史引力 + 实时条件 IF 分岔引擎（D5 + 4EX 原作事件触发条件全面移植！） ──
// 每个事件严格绑定：宇宙历触发时间窗 + 实时星系归属/要塞状态/费沙通行权/主角军衔！
export function getInitialPastHistoryIds(startYear: number, startMonth: number): string[] {
  const ym = startYear * 100 + startMonth;
  const milestones: Array<[string, number]> = [
    ['hist_794_vanfleet', 79405],
    ['hist_795_diamant', 79509],
    ['hist_796_astarte', 79602],
    ['hist_796_13th_fleet', 79605],
    ['hist_796_invasion', 79608],
    ['hist_796_amritsar', 79610],
    ['hist_797_lippstadt', 79704],
    ['hist_798_fortress_duel', 79804],
    ['hist_798_ragnarok', 79811],
    ['hist_799_vermilion', 79904],
  ];
  // 晚于某历史节点开局时，把早于当前年月 1 个月以上的旧节点标记为「既往正史」，只触发当前与未来事件！
  return milestones.filter(([, mYm]) => mYm < ym).map(([id]) => id);
}

export function evaluateHistoryGravityEvent(opts: {
  year: number;
  month: number;
  playerFaction: V2Faction;
  playerName: string;
  playerRankIndex: number;
  playerRankName?: string;
  authorityTier?: AuthorityTier;
  systems: StarSystemV2[];
  fezzanEmpireOpen: boolean;
  fezzanAllianceOpen: boolean;
  triggeredIds: Set<string>;
}): HistoryEventNodeV2 | null {
  const {
    year,
    month,
    playerFaction,
    playerName,
    playerRankIndex,
    playerRankName = '军官',
    authorityTier = (playerRankIndex >= 11 ? 4 : (playerRankIndex >= 7 ? 3 : (playerRankIndex >= 4 ? 2 : 1))),
    systems,
    fezzanEmpireOpen,
    triggeredIds,
  } = opts;
  const raw = evaluateRawHistoryEvent({
    year, month, playerFaction, playerName, playerRankIndex, systems, fezzanEmpireOpen, triggeredIds,
  });
  if (!raw) return null;

  // T4 最高统帅：完整国家大战略抉择（可调动国库与费沙通道）
  if (authorityTier >= 4) return raw;

  // T3 独立舰队司令官：保留战场大局抉择，但不可凭空批复全国国库，改为前线军功与战区主动权
  if (authorityTier === 3) {
    return {
      ...raw,
      choices: raw.choices.map((ch) => ({
        ...ch,
        treasuryDelta: Math.round(ch.treasuryDelta * 0.35),
        fezzanOpenDelta: false,
        hint: ch.hint
          .replace(/国库\s*\+[\d,]+/g, '战区特别补给津贴')
          .replace(/军费\s*\+[\d,]+/g, '战区特别补给津贴')
          .replace(/解锁我方费沙回廊通行权\s*·\s*/g, ''),
      })),
    };
  }

  // T1 基层尉官 / T2 舰队幕僚：严格按真实身份以「银河前线军报 · 基层视角回应」呈现，绝不越权指挥主力或动用国库！
  const cleanTitle = raw.title.replace(/^【(?:历史事件|IF 分岔)】/, '');
  const isStaff = authorityTier === 2;
  return {
    ...raw,
    title: isStaff ? `【前线军报 · 幕僚视角】${cleanTitle}` : `【银河战局公报】${cleanTitle}`,
    description: `${raw.description}\n\n（你当前身为${playerRankName}，尚无权介入最高统帅部决策。面对震动全银河的战局公报，你决定如何立足本职回应？）`,
    choices: [
      {
        id: `${raw.id}_junior_analyze`,
        label: isStaff ? '连夜整理敌我兵力与阵型推演，呈交所属舰队司令参考' : '撰写战例复盘心得呈报驻地直属长官',
        hint: '个人军功 +95 · 不越权干政 · 展现参谋潜质',
        branchKind: 'canon',
        outcomeSummary: `【${playerName}】撰写的冷静战报分析获直属长官批注嘉许，在驻地军官圈渐露锋芒。`,
        meritDelta: 95,
        treasuryDelta: 0,
      },
      {
        id: `${raw.id}_junior_volunteer`,
        label: isStaff ? '主动请缨担任舰队先遣侦察与侧翼掩护任务' : '递交前线请战书，争取早日调入主力舰队幕僚团',
        hint: '个人军功 +115 · 锐意进取 · 积累晋升资历',
        branchKind: 'canon',
        outcomeSummary: `【${playerName}】的请战呈文被收录入人事考评档案，军部已留意到这位敢于担当的年轻军官。`,
        meritDelta: 115,
        treasuryDelta: 0,
      },
      {
        id: `${raw.id}_junior_duty`,
        label: '严守驻地治安与后方补给航线，稳妥保障前线后勤',
        hint: '个人军功 +80 · 稳健履职 · 赢得地方与宪兵信赖',
        branchKind: 'canon',
        outcomeSummary: `【${playerName}】在前线激战之际将驻地防务打理得井井有条，后勤运转零差错。`,
        meritDelta: 80,
        treasuryDelta: 0,
      },
    ],
  };
}

function evaluateRawHistoryEvent(opts: {
  year: number;
  month: number;
  playerFaction: V2Faction;
  playerName: string;
  playerRankIndex: number;
  systems: StarSystemV2[];
  fezzanEmpireOpen: boolean;
  triggeredIds: Set<string>;
}): HistoryEventNodeV2 | null {
  const { year, month, playerFaction, playerName, playerRankIndex, systems, fezzanEmpireOpen, triggeredIds } = opts;
  const ym = year * 100 + month;
  const getOwner = (id: number) => systems.find((s) => s.id === id)?.owner ?? 'neutral';
  const iserOwner = getOwner(1);
  const diamantOwner = getOwner(2);
  const astarteOwner = getOwner(6);
  const amritsarOwner = getOwner(41);
  const geierOwner = getOwner(49);
  const fezzanOwner = getOwner(29);
  const vermilionOwner = getOwner(13);

  // 1) 794.05 · 凡佛利特星域前哨战（793 慢热线专属早期事件）
  if (ym >= 79405 && !triggeredIds.has('hist_794_vanfleet')) {
    const isIf = playerRankIndex >= 4;
    return {
      id: 'hist_794_vanfleet',
      year: 794,
      month: 5,
      title: isIf ? '【IF 分岔】凡佛利特补给基地提前奇袭战' : '【历史事件】凡佛利特星域前哨摩擦升温',
      eraLabel: 'UC794.5 · 回廊暗流',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `【${playerName}】提前晋升校官并强化边陲布防，打破了原史平淡的前哨僵局！` : undefined,
      description: isIf
        ? `你在基层展现出的敏锐战略嗅觉已被统帅部关注。凡佛利特星域补给基地暴露在敌方侧翼面前，军部征询你是否发动改变战区节奏的奇袭。`
        : `伊谢尔伦回廊外缘的凡佛利特星域摩擦加剧，帝国与同盟的年轻将星开始在局部战斗中崭露头角，银河大战的序幕正徐徐拉开。`,
      choices: [
        {
          id: 'proactive_if',
          label: '主动请缨策划突袭方案，改写前哨格局（IF 分岔）',
          hint: '军功 +180 · 国库 +1,500 · 开启激进历史分岔',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】力排众议实施外围快攻，提前夺取回廊侦察主动权，历史齿轮发生偏移！`,
          meritDelta: 180,
          treasuryDelta: 1500,
        },
        {
          id: 'steady_canon',
          label: '按部就班固守驻地，积蓄后勤与人脉（顺应正史）',
          hint: '军功 +95 · 国库 +1,000 · 稳健过渡',
          branchKind: 'canon',
          outcomeSummary: `双方在前哨试探后各自休整，大战的火药桶正静候 795 年迪亚马特与 796 年亚斯提的引爆。`,
          meritDelta: 95,
          treasuryDelta: 1000,
        },
      ],
    };
  }

  // 2) 795.09 · 第四次迪亚马特会战（4EX SNR00 原作历史条件）
  if (ym >= 79509 && !triggeredIds.has('hist_795_diamant')) {
    const isIf = iserOwner === 'alliance' || diamantOwner === 'empire';
    return {
      id: 'hist_795_diamant',
      year: 795,
      month: 9,
      title: isIf ? '【IF 分岔】迪亚马特防线失衡 · 提前总决战' : '【历史事件】征服星星的大海 · 第四次迪亚马特会战',
      eraLabel: 'UC795.9 · 双星初露锋芒',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `触发条件偏移：迪亚马特或伊谢尔伦归属已提前易主！` : undefined,
      description: `帝国宇宙舰队司令长官缪肯贝格率领远征舰队推进至迪亚马特星系，同盟军倾巢迎击。莱因哈特与杨威利在这场会战中初展非凡才华！`,
      choices: [
        {
          id: 'diamant_bold',
          label: '向司令部建议以快艇迂回直插敌军旗舰阵脚（IF 奇策）',
          hint: '军功 +200 · 国库 +1,800 · 提前改写迪亚马特战局',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】的穿插方案在迪亚马特星域引发奇效，双方战损与功勋格局大幅偏离原史！`,
          meritDelta: 200,
          treasuryDelta: 1800,
        },
        {
          id: 'diamant_canon',
          label: '稳守本阵侧翼，配合主力完成拉锯消耗（正史线）',
          hint: '军功 +120 · 国库 +1,200',
          branchKind: 'canon',
          outcomeSummary: `第四次迪亚马特会战以惨烈平局落幕，年轻的莱因哈特因功跃升帝国军坛核心。`,
          meritDelta: 120,
          treasuryDelta: 1200,
        },
      ],
    };
  }

  // 3) 796.02 · 亚斯提星域会战（4EX SNR01 原作条件：亚斯提属同盟且伊谢尔伦属帝国）
  if (ym >= 79602 && !triggeredIds.has('hist_796_astarte')) {
    const isIf = astarteOwner === 'empire' || iserOwner === 'alliance';
    return {
      id: 'hist_796_astarte',
      year: 796,
      month: 2,
      title: isIf ? '【IF 分岔】亚斯提防线逆转 · 走廊易势' : '【历史事件】在永远的黑夜之中 · 亚斯提星域会战',
      eraLabel: 'UC796.2 · 常胜与不败的初遇',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `原作条件「亚斯提属同盟且伊谢尔伦属帝国」已被打破，星域战略态势已提前反转！` : undefined,
      description: isIf
        ? `因你的提前战略运作，亚斯提与伊谢尔伦回廊力量对比彻底改写，原定以少胜多的包围战演变为双强正面大决战！`
        : `帝国年轻统帅莱因哈特率2万精锐挺进亚斯提星域，同盟军以第2、4、6三支舰队4万兵力三面合围，常胜天才与不败魔术师迎来首次宿命交锋！`,
      choices: [
        {
          id: 'rewrite_astarte',
          label: '力主集中全军反包抄敌军中枢（IF 改写亚斯提）',
          hint: '军功 +230 · 国库 +2,000 · 写入 IF 历史编年史',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】提出的非常规战术方案震动军界，亚斯提战局偏离正史轨道！`,
          meritDelta: 230,
          treasuryDelta: 2000,
        },
        {
          id: 'follow_astarte',
          label: '谨守战区部署，密切观察双雄动向（正史线）',
          hint: '军功 +130 · 国库 +1,200',
          branchKind: 'canon',
          outcomeSummary: `亚斯提会战震动全银河！同盟军虽遭重创却因杨威利力挽狂澜保存了第2舰队主力。`,
          meritDelta: 130,
          treasuryDelta: 1200,
        },
      ],
    };
  }

  // 4) 796.05 · 第十三舰队诞生与第7次伊谢尔伦攻略战（4EX SNR02 原作条件：伊谢尔伦属帝国）
  if (ym >= 79605 && !triggeredIds.has('hist_796_13th_fleet')) {
    const isIf = iserOwner === 'alliance';
    return {
      id: 'hist_796_13th_fleet',
      year: 796,
      month: 5,
      title: isIf ? '【IF 分岔】伊谢尔伦提前陷落 · 帝国震怒' : '【历史事件】第十三舰队诞生 · 第七次伊谢尔伦攻略战',
      eraLabel: 'UC796.5 · 不流血攻陷要塞？',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `同盟军已提前攻占伊谢尔伦要塞，原史「半编第13舰队智取伊谢尔伦」已改写！` : undefined,
      description: isIf
        ? `60公里重液态金属要塞竟已提前落入同盟之手！帝国统帅部颜面尽失，正在紧急集结反攻大军。`
        : `同盟将亚斯提残兵与新兵混编为半编第13舰队交由杨威利统率，并秘密筹划借助蔷薇骑士团潜入智取伊谢尔伦要塞！`,
      choices: [
        {
          id: 'iserlohn_if_gambit',
          label: playerFaction === 'empire' ? '严密核查要塞通讯与泊港警戒（力破奇袭 · IF）' : '全力调拨补给策应第13舰队奔袭回廊（扩大战果 · IF）',
          hint: '军功 +260 · 国库 +2,400 · 改写第七次伊谢尔伦攻防史',
          branchKind: 'if_fork',
          outcomeSummary: playerFaction === 'empire'
            ? `【${playerName}】识破伪装求救信号并封锁要塞泊港，粉碎了奇袭企图，帝国牢牢守住铁壁大门！`
            : `【${playerName}】促成后勤与侦察全力策应，第13舰队如神兵天降震慑全帝国！`,
          meritDelta: 260,
          treasuryDelta: 2400,
        },
        {
          id: 'iserlohn_canon',
          label: '按原定军令推进前线布防（正史线）',
          hint: '军功 +150 · 国库 +1,500',
          branchKind: 'canon',
          outcomeSummary: `围绕伊谢尔伦要塞的攻防牵动着两国政局，一场决定国运的大远征已箭在弦上。`,
          meritDelta: 150,
          treasuryDelta: 1500,
        },
      ],
    };
  }

  // 5) 796.08 · 同盟军帝国领域大侵攻（4EX SNR03 原作条件：伊谢尔伦属同盟）
  if (ym >= 79608 && !triggeredIds.has('hist_796_invasion')) {
    const isIf = iserOwner !== 'alliance';
    return {
      id: 'hist_796_invasion',
      year: 796,
      month: 8,
      title: isIf ? '【IF 分岔】伊谢尔伦未失 · 帝国率先反攻回廊' : '【历史事件】山雨欲来风满楼 · 帝国领域大侵攻',
      eraLabel: 'UC796.8 · 三千万大军远征',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `因伊谢尔伦仍在帝国控制下，同盟大侵攻失去跳板，战略攻守彻底逆转！` : undefined,
      description: isIf
        ? `帝国牢守伊谢尔伦要塞令同盟主战派计划彻底破产，帝国军反而在回廊一线抢占了进攻先手！`
        : `同盟最高评议会力排众议批准大规模远征帝国领土，罗波斯率3,000万大军越过回廊，却正步入莱因哈特设下的焦土补给陷阱……`,
      choices: [
        {
          id: 'invasion_if',
          label: playerFaction === 'alliance' ? '力谏严守补给线、拒绝冒进孤军深入（IF 止损）' : '提议加快袭扰敌方后勤船队、速战速决（IF 歼灭）',
          hint: '军功 +260 · 国库 +2,200 · 改写帝国领远征走向',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】精准抓住补给线命脉，令整个帝国领域攻防战局彻底偏离原史！`,
          meritDelta: 260,
          treasuryDelta: 2200,
        },
        {
          id: 'invasion_canon',
          label: '严格执行统帅部既定战役计划（正史线）',
          hint: '军功 +150 · 国库 +1,400',
          branchKind: 'canon',
          outcomeSummary: `庞大舰队在广袤星域展开拉锯，决战的烽火正向阿姆利札星域汇聚。`,
          meritDelta: 150,
          treasuryDelta: 1400,
        },
      ],
    };
  }

  // 6) 796.10 · 阿姆利札死线会战（4EX SNR04）
  if (ym >= 79610 && !triggeredIds.has('hist_796_amritsar')) {
    const isIf = amritsarOwner === 'alliance' && iserOwner === 'alliance';
    return {
      id: 'hist_796_amritsar',
      year: 796,
      month: 10,
      title: isIf ? '【IF 分岔】阿姆利札反客为主 · 同盟稳住防线' : '【历史事件】死线 · 阿姆利札星域大决战',
      eraLabel: 'UC796.10 · 帝国反扑合围',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `同盟军稳固控制阿姆利札与伊谢尔伦双支点，避免了补给全溃！` : undefined,
      description: `帝国各主力舰队从四面八方扑向阿姆利札星域，企图一举歼灭补给枯竭的同盟远征军主力！`,
      choices: [
        {
          id: 'amritsar_if',
          label: '主动请求担任突击/断后箭头，扭转局部战局（IF 分岔）',
          hint: '军功 +280 · 国库 +2,400',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】在阿姆利札死线中打出了惊世骇俗的机动反制，极大改写了双方兵力天平！`,
          meritDelta: 280,
          treasuryDelta: 2400,
        },
        {
          id: 'amritsar_canon',
          label: '固守既定战区协同撤退/追击（正史线）',
          hint: '军功 +160 · 国库 +1,500',
          branchKind: 'canon',
          outcomeSummary: `阿姆利札会战后同盟元气大伤，而帝国皇帝驾崩的噩耗也将引爆新的内战风暴。`,
          meritDelta: 160,
          treasuryDelta: 1500,
        },
      ],
    };
  }

  // 7) 797.04 · 黄金之树倒下 · 立普休塔特战役 & 救国军事会议（4EX SNR05）
  if (ym >= 79704 && !triggeredIds.has('hist_797_lippstadt')) {
    const isIf = geierOwner === 'alliance' || playerRankIndex >= 8;
    return {
      id: 'hist_797_lippstadt',
      year: 797,
      month: 4,
      title: isIf ? '【IF 分岔】双强政局剧变 · 新兴将星主导风向' : '【历史事件】黄金之树倒下 · 立普休塔特与救国会议',
      eraLabel: 'UC797.4 · 双雄内乱风暴',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `【${playerName}】已具举足轻重的军政威望或秃鹰之城局势剧变，各方势力竞相拉拢！` : undefined,
      description: `银河帝国第36代皇帝驾崩，布朗胥百克公爵纠集门阀贵族以「秃鹰之城」为大本营结成立普休塔特同盟公开叛乱；自由行星同盟首都海尼森亦爆发救国军事会议政变！`,
      choices: [
        {
          id: 'reform_push',
          label: '旗帜鲜明支持革新与宪政阵线，雷霆平叛（IF 强力改革）',
          hint: '军功 +300 · 国库 +2,600 · 军政威望大增',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】以雷霆手腕稳住前线并支持革新阵线，大幅缩短了内耗周期！`,
          meritDelta: 300,
          treasuryDelta: 2600,
        },
        {
          id: 'maintain_order',
          label: '坚守边防不涉党争，以军功保全实力（正史线）',
          hint: '军功 +180 · 国库 +1,800',
          branchKind: 'canon',
          outcomeSummary: `内乱平息后，帝国彻底铲除门阀割据，重新将全部锋芒对准了伊谢尔伦要塞。`,
          meritDelta: 180,
          treasuryDelta: 1800,
        },
      ],
    };
  }

  // 8) 798.04 · 要塞对要塞 · 第八次伊谢尔伦攻防战（4EX SNR06 原作条件：秃鹰属帝国且伊谢尔伦属同盟）
  if (ym >= 79804 && !triggeredIds.has('hist_798_fortress_duel')) {
    const isIf = !(geierOwner === 'empire' && iserOwner === 'alliance');
    return {
      id: 'hist_798_fortress_duel',
      year: 798,
      month: 4,
      title: isIf ? '【IF 分岔】要塞格局已改 · 取消跃迁奇袭计划' : '【历史事件】要塞对要塞 · 秃鹰之城跃迁伊谢尔伦！',
      eraLabel: 'UC798.4 · 45km vs 60km 超级炮战',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? `因伊谢尔伦或秃鹰之城归属与原史不同，「要塞跃迁奇袭」前提已彻底改写！` : undefined,
      description: isIf
        ? `两座超级人工要塞的归属已不再是原史对峙局面，科技总监的「要塞跃迁计划」被迫调整为全新常规主力决战方案！`
        : `帝国科技总监力推疯狂构想：为45公里「秃鹰之城」装上瓦普推进器，直接跃迁至伊谢尔伦要塞面前展开「秃鹰之钩」对「雷神之锤」的史诗对轰！`,
      choices: [
        {
          id: 'fortress_if',
          label: playerFaction === 'empire' ? '力主为秃鹰之城配齐重兵护航与推进器防御（IF 强化）' : '预判推进器弱点，集中精准火力瘫痪要塞机动（IF 反制）',
          hint: '军功 +320 · 国库 +2,800 · 改写第八次要塞战结局',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】精准点出要塞跃迁的战术命门，令两大巨型堡垒的对决诞生了全新结局！`,
          meritDelta: 320,
          treasuryDelta: 2800,
        },
        {
          id: 'fortress_canon',
          label: '按既定兵力配属协同会战（正史线）',
          hint: '军功 +190 · 国库 +1,800',
          branchKind: 'canon',
          outcomeSummary: `要塞对要塞的雷霆轰鸣震撼宇宙，帝国军决定改道南方费沙回廊发动终极总攻。`,
          meritDelta: 190,
          treasuryDelta: 1800,
        },
      ],
    };
  }

  // 9) 798.11 · 终结号角响起 · 『诸神的黄昏』作战（4EX SNR07）
  if (ym >= 79811 && !triggeredIds.has('hist_798_ragnarok')) {
    const isIf = fezzanOwner === 'alliance' || (fezzanEmpireOpen && playerFaction === 'alliance');
    return {
      id: 'hist_798_ragnarok',
      year: 798,
      month: 11,
      title: isIf ? '【IF 分岔】费沙防线逆袭 · 破晓之剑' : '【历史事件】终结号角响起 · 『诸神的黄昏』作战',
      eraLabel: 'UC798.11 · 费沙回廊奇袭',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? '费沙回廊归属或通行权已提前改写，南北双线决战走向彻底不同！' : undefined,
      description: `延续百五十年的战略僵局彻底打破！罗严塔尔在北部伊谢尔伦猛攻牵制，莱因哈特直指中立商业枢纽费沙，欲借南方回廊直捣同盟首都海尼森！`,
      choices: [
        {
          id: 'open_fezzan_push',
          label: '抢占费沙回廊战略借道权，发动南北双线大迂回！（IF/总攻）',
          hint: '解锁我方费沙回廊通行权 · 军费 +3,500 · 军功 +350',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】力推费沙回廊大迂回战略，全军吹响决定银河归属的总攻号角！`,
          meritDelta: 350,
          treasuryDelta: 3500,
          fezzanOpenDelta: true,
        },
        {
          id: 'frontal_corridor',
          label: '尊重费沙中立，于伊谢尔伦正面堂堂决战（正史/正道）',
          hint: '军费 +2,500 · 军功 +260',
          branchKind: 'canon',
          outcomeSummary: `庞大舰队云集回廊正面，人类历史上最宏大的星际大决战正式拉开帷幕！`,
          meritDelta: 260,
          treasuryDelta: 2500,
        },
      ],
    };
  }

  // 10) 799.04 · 皇帝万岁 · 巴米利恩终极会战（4EX SNR09）
  if (ym >= 79904 && !triggeredIds.has('hist_799_vermilion')) {
    const isIf = vermilionOwner === 'empire' && fezzanOwner !== 'empire';
    return {
      id: 'hist_799_vermilion',
      year: 799,
      month: 4,
      title: isIf ? '【IF 分岔】决战移师 · 新银河黎明' : '【历史事件】皇帝万岁 · 巴米利恩终极决战',
      eraLabel: 'UC799.4 · 宿命终章',
      resolvedBranch: isIf ? 'if_fork' : 'canon',
      forkReason: isIf ? '巴米利恩与费沙战局早已偏离原史，终局决战迎来全新格局！' : undefined,
      description: `经过兰提马利欧血战与漫长游击消耗，银河帝国与自由行星同盟的全部国运最终聚焦于巴米利恩星域——常胜天才与不败魔术师迎来决定人类历史的最终对决！`,
      choices: [
        {
          id: 'vermilion_all_in',
          label: '倾尽全军精锐直取敌帅本阵，一战定鼎银河！（终局 IF）',
          hint: '军费 +4,000 · 军功 +420 · 写入银河终章史诗',
          branchKind: 'if_fork',
          outcomeSummary: `【${playerName}】亲率精锐投入最终决战，整个银河的历史在此刻迎来不可逆转的转折！`,
          meritDelta: 420,
          treasuryDelta: 4000,
        },
        {
          id: 'vermilion_hold',
          label: '稳守首都防线与补给生命线，谋定而后动（正史线）',
          hint: '军费 +2,800 · 军功 +280',
          branchKind: 'canon',
          outcomeSummary: `巴米利恩的炮火照亮深空，无论胜负，银河英雄传说的史诗都将铭刻今日。`,
          meritDelta: 280,
          treasuryDelta: 2800,
        },
      ],
    };
  }

  return null;
}
