/**
 * strategicV2/authoritySystemV2.ts — 银英 4EX × 三国志8/10 四阶官职分权、战略战争迷雾与阶层社交内核
 *
 * 彻底解决「少尉开局与元帅开局体验雷同」的根本架构问题：
 * 1. 四阶官职权限矩阵（T1 基层尉官 → T2 校官/舰队幕僚 → T3 独立提督 → T4 军政最高层/元帅）
 * 2. 三级战略战争迷雾（full 完全透明 / radar 前线1跳预警 / fog 敌国腹地严密遮蔽）
 * 3. 真实官场阶层社交门禁（军衔差/直属上司/同星系/引荐通道）
 */

import type { V2Faction } from '../tacticalV2/types';
import type {
  OfficerRelationV2,
  PlayerCareerSnapshot,
  StarSystemV2,
  StrategicFleetV2,
} from './types';

export type AuthorityTier = 1 | 2 | 3 | 4;
export type StrategicIntelLevel = 'full' | 'radar' | 'fog';

export interface AuthorityProfile {
  tier: AuthorityTier;
  tierCode: 'T1' | 'T2' | 'T3' | 'T4';
  tierLabel: string;
  officeTitle: string;
  dutyBrief: string;
  /** 可直接指挥自己直辖的那支舰队 */
  canCommandOwnFleet: boolean;
  /** 可总调全阵营所有舰队（仅 T4 三长官/最高司令官） */
  canCommandAllFleets: boolean;
  /** 可对远方非自己参战的遭遇战亲临/决定开战 */
  canEngageRemoteEncounter: boolean;
  /** 可任免自己直辖舰队的副官 */
  canManageOwnStaff: boolean;
  /** 可跨舰队任免全阵营副官 */
  canManageAllStaff: boolean;
  /** 可治理全阵营任意星系（否则仅限当前驻地/防区星系） */
  canGovernAnySystem: boolean;
  /** 可动用军费/国库（T1/T2 不直接动国库，按驻地配额执行执勤） */
  canAccessTreasury: boolean;
  /** 可进入费沙情报黑市（T3 仅买情报，T4 全权借道/借贷/封锁） */
  canBuyFezzanIntel: boolean;
  /** 可动用费沙国家外交（借道密约/战时国债/封锁敌国） */
  canConductNationalFezzan: boolean;
  /** 可正式出席统帅部军议提交战区提案 */
  canSubmitCouncil: boolean;
  /** 作为舰队副官可向直属司令献策出征/防卫 */
  canProposeToSuperior: boolean;
  /** 可向友军舰队发协同作战电报（T3+） */
  canSendAllyTelegram: boolean;
  /** 基层尉官可申请调入主力舰队任幕僚副官（T1 → T2） */
  canApplyStaffTransfer: boolean;
  /** 可展开 4EX 情报工作（侦察邻接/前线敌星） */
  canRunReconIntel: boolean;
}

export interface SocialAccessDecision {
  accessible: boolean;
  reason: string;
  tag: 'superior' | 'peer' | 'colleague' | 'patron' | 'high_rank' | 'locked';
  rankGap: number;
  requiredRankName?: string;
}

const RANK_NAME_BY_INDEX: readonly string[] = [
  '', '少尉', '中尉', '上尉', '少校', '中校', '上校', '准将', '少将', '中将', '上将', '元帅',
];

/** 4EX 原作剧本中的最高统帅部人物名单（军衔 >= 上将时自动授予 T4 最高统帅职权） */
const SUPREME_OFFICE_NAMES = new Set<string>([
  '缪肯贝尔加', '缪肯贝格', '格列高尔·冯·缪肯贝尔加',
  '罗波斯', '西特列', '席特雷', '库布斯里',
  '布朗胥百克', '立典拉德', '比克古',
]);

/** 从军衔名称反推 1..11 阶位（容错兼容「准尉」「一级上将」「大将」等 4EX 译法） */
export function rankNameToIndex(rankName: string | undefined, fallback = 7): number {
  if (!rankName) return fallback;
  const r = rankName.trim();
  if (r.includes('元帅')) return 11;
  if (r.includes('一级上将') || r.includes('大将') || r.includes('上将')) return 10;
  if (r.includes('中将')) return 9;
  if (r.includes('少将')) return 8;
  if (r.includes('准将')) return 7;
  if (r.includes('上校')) return 6;
  if (r.includes('中校')) return 5;
  if (r.includes('少校')) return 4;
  if (r.includes('上尉')) return 3;
  if (r.includes('中尉')) return 2;
  if (r.includes('少尉') || r.includes('准尉')) return 1;
  return fallback;
}

export function indexToRankName(idx: number): string {
  const clamped = Math.max(1, Math.min(RANK_NAME_BY_INDEX.length - 1, Math.round(idx)));
  return RANK_NAME_BY_INDEX[clamped] || '少尉';
}

/** 根据主角当前军衔、任职身份与剧本年份推导四阶官职权限 */
export function resolveAuthorityProfile(
  career: Pick<PlayerCareerSnapshot, 'admiral' | 'rankIndex' | 'rankName' | 'dutyRole' | 'superiorName' | 'garrisonNodeId'>,
  opts?: { year?: number; garrisonKind?: StarSystemV2['kind'] },
): AuthorityProfile {
  const fac = career.admiral.faction;
  const isEmp = fac === 'empire';
  const rIdx = career.rankIndex;
  const name = career.admiral.name;
  const year = opts?.year ?? 796;

  // T4 判定：元帅（11）或 4EX 最高统帅部实职（上将及以上且为最高司令/三长官，或 797+ 莱因哈特）
  const isSupremeByName = (SUPREME_OFFICE_NAMES.has(name) && rIdx >= 10)
    || (name.includes('莱因哈特') && (rIdx >= 11 || year >= 797));
  if (rIdx >= 11 || isSupremeByName) {
    return {
      tier: 4,
      tierCode: 'T4',
      tierLabel: '军政最高层',
      officeTitle: isEmp ? '宇宙舰队司令长官 · 帝国元帅' : '同盟军最高司令官 · 统合作战本部长',
      dutyBrief: '执掌全阵营最高军政权：总调全军主力舰队、统筹国库预算与全国幕僚、主导费沙大外交与历史大战略。',
      canCommandOwnFleet: true,
      canCommandAllFleets: true,
      canEngageRemoteEncounter: true,
      canManageOwnStaff: true,
      canManageAllStaff: true,
      canGovernAnySystem: true,
      canAccessTreasury: true,
      canBuyFezzanIntel: true,
      canConductNationalFezzan: true,
      canSubmitCouncil: true,
      canProposeToSuperior: false,
      canSendAllyTelegram: true,
      canApplyStaffTransfer: false,
      canRunReconIntel: true,
    };
  }

  // T3 判定：准将 ~ 上将 且为独立司令（或非副官身份的将官）
  if (rIdx >= 7 && career.dutyRole !== 'staff') {
    const isFortressDef = opts?.garrisonKind === 'fortress';
    const title = isFortressDef
      ? (isEmp ? '帝国要塞防卫司令官' : '同盟要塞司令官')
      : (isEmp ? '帝国舰队司令官' : '同盟舰队司令官');
    return {
      tier: 3,
      tierCode: 'T3',
      tierLabel: '独立提督',
      officeTitle: title,
      dutyBrief: '直辖本人专属大舰队与最多 5 名副官，可亲临 3D 大决战、出席军议提案并电邀友军协同；无权擅自强拖其他提督舰队。',
      canCommandOwnFleet: true,
      canCommandAllFleets: false,
      canEngageRemoteEncounter: false,
      canManageOwnStaff: true,
      canManageAllStaff: false,
      canGovernAnySystem: false,
      canAccessTreasury: true,
      canBuyFezzanIntel: true,
      canConductNationalFezzan: false,
      canSubmitCouncil: true,
      canProposeToSuperior: false,
      canSendAllyTelegram: true,
      canApplyStaffTransfer: false,
      canRunReconIntel: true,
    };
  }

  // T2 判定：随军舰队副官（不论军衔）或 少校 ~ 上校（校官）
  if (career.dutyRole === 'staff' || rIdx >= 4) {
    const isStaff = career.dutyRole === 'staff';
    return {
      tier: 2,
      tierCode: 'T2',
      tierLabel: isStaff ? '舰队幕僚' : '校官参谋',
      officeTitle: isStaff
        ? `舰队参谋副官（隶属${career.superiorName || '主力司令'}）`
        : (isEmp ? '星域防卫校官 · 巡逻支队长' : '同盟驻地校官 · 机动参谋'),
      dutyBrief: isStaff
        ? `随「${career.superiorName || '长官'}」舰队出征，可向长官献策、在会战中统帅侧翼分遣队立功，攒功晋升准将即可独立建军！`
        : '负责驻地星系治安、侦察情报工作与前线分遣任务；无权调动国家主力，晋升准将（2,400功勋）即获授独立大舰队。',
      canCommandOwnFleet: false,
      canCommandAllFleets: false,
      canEngageRemoteEncounter: false,
      canManageOwnStaff: false,
      canManageAllStaff: false,
      canGovernAnySystem: false,
      canAccessTreasury: false,
      canBuyFezzanIntel: false,
      canConductNationalFezzan: false,
      canSubmitCouncil: false,
      canProposeToSuperior: isStaff,
      canSendAllyTelegram: false,
      canApplyStaffTransfer: !isStaff,
      canRunReconIntel: true,
    };
  }

  // T1 判定：少尉 ~ 上尉 · 基层驻地军官
  return {
    tier: 1,
    tierCode: 'T1',
    tierLabel: '基层尉官',
    officeTitle: isEmp ? '帝国驻地尉官 · 星港执勤官' : '同盟驻地尉官 · 防卫执勤官',
    dutyBrief: '专注驻地行星治安、商港执勤、突发急报与上司派发的清剿/护航任务；积累军功与同僚人脉，争取调任名将麾下幕僚！',
    canCommandOwnFleet: false,
    canCommandAllFleets: false,
    canEngageRemoteEncounter: false,
    canManageOwnStaff: false,
    canManageAllStaff: false,
    canGovernAnySystem: false,
    canAccessTreasury: false,
    canBuyFezzanIntel: false,
    canConductNationalFezzan: false,
    canSubmitCouncil: false,
    canProposeToSuperior: false,
    canSendAllyTelegram: false,
    canApplyStaffTransfer: true,
    canRunReconIntel: true,
  };
}

/** 快捷用于开局大厅预览指定人物将获得的官职层级 */
export function previewSetupAuthorityTier(opts: {
  name: string;
  faction: V2Faction;
  rankIndex: number;
  dutyRole: 'commander' | 'staff' | 'garrison';
  superiorName?: string | null;
  year: number;
}): AuthorityProfile {
  return resolveAuthorityProfile(
    {
      admiral: {
        id: 0,
        name: opts.name,
        faction: opts.faction,
        rankName: indexToRankName(opts.rankIndex),
        flagshipName: '',
        imageId: '9000',
        stats: { command: 60, operations: 60, intelligence: 60, mobility: 60, attack: 60, defense: 60, tactics: 60 },
        tags: [],
        compatibility: 50,
        ambition: 50,
        righteousness: 50,
      },
      rankIndex: opts.rankIndex,
      rankName: indexToRankName(opts.rankIndex),
      dutyRole: opts.dutyRole,
      superiorName: opts.superiorName ?? null,
      garrisonNodeId: 0,
    },
    { year: opts.year },
  );
}

/**
 * 计算全 59 星系的三级战略情报可见度（Strategic Fog of War）：
 * - 'full'  完全透明：己方领星、我方舰队所在星系、情报工作侦明节点、或费沙全图密报生效期
 * - 'radar' 前线预警：与己方领星或我方舰队相距 1 跳的邻接星系（只报热源，不报精确编制与将领）
 * - 'fog'   战略迷雾：敌国腹地（>=2 跳，彻底隐藏敌方 3D 舰队、精确队数与星球内部 5 指标）
 */
export function computeStrategicIntelMap(opts: {
  systems: readonly StarSystemV2[];
  fleets: readonly StrategicFleetV2[];
  playerFaction: V2Faction;
  fezzanIntelMonths: number;
  reconNodes: Readonly<Record<number, number>>;
}): Record<number, StrategicIntelLevel> {
  const { systems, fleets, playerFaction, fezzanIntelMonths, reconNodes } = opts;
  const result: Record<number, StrategicIntelLevel> = {};

  if (fezzanIntelMonths > 0) {
    for (const s of systems) result[s.id] = 'full';
    return result;
  }

  const friendlyFleetNodes = new Set<number>();
  for (const fl of fleets) {
    if (fl.faction !== playerFaction) continue;
    friendlyFleetNodes.add(fl.currentNodeId);
    if (fl.march) friendlyFleetNodes.add(fl.march.toNodeId);
  }

  const fullSet = new Set<number>();
  for (const s of systems) {
    if (
      s.owner === playerFaction
      || friendlyFleetNodes.has(s.id)
      || (reconNodes[s.id] ?? 0) > 0
    ) {
      fullSet.add(s.id);
    }
  }

  const radarSet = new Set<number>();
  for (const s of systems) {
    if (!fullSet.has(s.id)) continue;
    for (const cid of s.connections) {
      if (!fullSet.has(cid)) radarSet.add(cid);
    }
  }

  for (const s of systems) {
    if (fullSet.has(s.id)) {
      result[s.id] = 'full';
    } else if (radarSet.has(s.id)) {
      result[s.id] = 'radar';
    } else {
      result[s.id] = 'fog';
    }
  }
  return result;
}

/**
 * 评估官邸拜访阶层门禁：杜绝少尉 1 AP 直接闯进元帅府！
 * - 同阶/低阶/高出 <= 2 阶：随时自由拜访
 * - 直属上司 / 已被高官引荐 / 亲密度已 >= 45：放行
 * - 同星系且高出 <= 4 阶（例：同城少尉求见准将/上校）：放行
 * - 独立提督（T3）拜见中将/上将放行；拜见元帅需少将+或持举荐信或功勋>=3000
 * - 其余高阶名将：锁定，并明确提示解锁路径！
 */
export function evaluateSocialAccess(opts: {
  career: PlayerCareerSnapshot;
  authority: AuthorityProfile;
  relation: OfficerRelationV2;
  unlockedIds: ReadonlySet<number>;
}): SocialAccessDecision {
  const { career, authority, relation, unlockedIds } = opts;
  const targetRankIdx = rankNameToIndex(relation.admiral.rankName, 7);
  const rankGap = targetRankIdx - career.rankIndex;
  const sameStation = relation.stationNodeId === career.garrisonNodeId;
  const isDirectSuperior = Boolean(
    (career.superiorName && relation.admiral.name === career.superiorName)
    || relation.isDirectSuperior,
  );

  if (isDirectSuperior) {
    return { accessible: true, reason: '直属长官 · 可随时述职请教', tag: 'superior', rankGap };
  }
  if (authority.tier >= 4) {
    return { accessible: true, reason: '最高统帅 · 全军官邸畅通无阻', tag: 'high_rank', rankGap };
  }
  if (unlockedIds.has(relation.admiral.id) || relation.affinity >= 50) {
    return { accessible: true, reason: '已获同僚引荐 / 素有私交', tag: 'patron', rankGap };
  }
  if (rankGap <= 2) {
    return {
      accessible: true,
      reason: sameStation ? '同驻地同袍 · 随时可访' : '阶位接近 · 可递帖拜会',
      tag: sameStation ? 'colleague' : 'peer',
      rankGap,
    };
  }
  if (sameStation && rankGap <= 4 && targetRankIdx <= 7) {
    return { accessible: true, reason: '同驻地直辖将官 · 可登门求见', tag: 'colleague', rankGap };
  }
  if (authority.tier === 3) {
    // 准将~上将：可自由拜访中将/上将；元帅（11）需少将以上或有举荐信或功勋 >= 3000
    if (targetRankIdx < 11 || career.rankIndex >= 8 || career.recommendations >= 1 || career.merits >= 3000) {
      return { accessible: true, reason: '将官同僚 · 可递交拜帖', tag: 'high_rank', rankGap };
    }
    return {
      accessible: false,
      reason: '元帅府门禁森严：需晋升「少将」或持 1 封名将举荐信方可递帖拜谒。',
      tag: 'locked',
      rankGap,
      requiredRankName: '少将',
    };
  }

  // T1/T2 基层尉校想见高出 >= 3 阶的高级将领/元帅：需要引荐信、晋升或先调任其麾下幕僚！
  const requiredRankIdx = Math.max(4, targetRankIdx - 2);
  const reqRankName = indexToRankName(requiredRankIdx);
  if (career.recommendations >= 1 && targetRankIdx <= 9) {
    return { accessible: true, reason: '凭前辈亲笔举荐信获准拜见', tag: 'patron', rankGap };
  }
  if (career.recommendations >= 2 && targetRankIdx >= 10) {
    return { accessible: true, reason: '凭多封联名举荐信获准觐见元帅/上将', tag: 'patron', rankGap };
  }
  return {
    accessible: false,
    reason: targetRankIdx >= 10
      ? `阶层门禁（高出 ${rankGap} 阶）：需晋升「${reqRankName}」、累计 2 封举荐信，或先获上司引荐解锁。`
      : `阶层门禁（高出 ${rankGap} 阶）：需晋升「${reqRankName}」、获得 1 封上司举荐信，或调任主力舰队幕僚。`,
    tag: 'locked',
    rankGap,
    requiredRankName: reqRankName,
  };
}
