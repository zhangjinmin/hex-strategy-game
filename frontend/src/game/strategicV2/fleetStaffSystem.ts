/**
 * strategicV2/fleetStaffSystem.ts — 4EX 正统「1 司令 × 最多 5 副官」幕僚编成与战力合成系统
 *
 * 严格遵循《银河英雄传说 4EX》军官编制与参谋补强精髓：
 * 1. 每支舰队除主将（舰队司令）外，最多可编入 MAX_FLEET_STAFF_SLOTS = 5 名副官/参谋；
 * 2. 副官通过「补短板（副官某项高于主将时按强权重弥补）+ 专精协防（副官提供参谋深度）」
 *    双机制实时提升舰队七维有效属性与空战能力；
 * 3. 结合 28 维标签与派系相性（MUTUAL_EXCLUSION_GROUPS）：默契心腹触发额外协同加成，
 *    将对立派系（如大贵族派 vs 改革派）硬塞同一舰队则协同打折；
 * 4. 统一输出给：
 *    - 3D 实时战术引擎（TacticalV2Engine：攻/防/速/转向/战雾视野/补给与舰载机/士气韧性）；
 *    - 战略自动演算（autoResolvePendingEncounter）；
 *    - 选人界面 & 战略内政舰队编制面板实时展示（基础值 + 副官增量 + 综合战力 +%）。
 */

import { admiralsData } from '../../config/admiralsData';
import { MUTUAL_EXCLUSION_GROUPS } from '../../config/tagConfig';
import type { AdmiralTag } from '../../types/game';
import { computeAdmiralMods } from '../brainV2/ruleBrain';
import type { AdmiralProfile, AdmiralStats7, AdmiralTacticalMods } from '../brainV2/types';
import type { V2Faction } from '../tacticalV2/types';

export const MAX_FLEET_STAFF_SLOTS = 5;

/** 5 个副官槽按贡献从高到低排序后的递减权重（避免无脑堆人数数值爆炸，同时让 5 满编明显强于单人） */
const SLOT_DIMINISHING_WEIGHTS = [1.0, 0.84, 0.70, 0.58, 0.48] as const;

const STAT_KEYS: readonly (keyof AdmiralStats7)[] = [
  'command',
  'operations',
  'intelligence',
  'mobility',
  'attack',
  'defense',
  'tactics',
] as const;

const STAT_CN_SHORT: Record<keyof AdmiralStats7, string> = {
  command: '统率',
  operations: '运营',
  intelligence: '情报',
  mobility: '机动',
  attack: '攻击',
  defense: '防御',
  tactics: '战术',
};

const ADMIRALS_BY_ID = new Map(admiralsData.map((a) => [a.id, a]));

/** 将 4EX 原始 8 维数组 [统, 运, 情, 机, 攻, 防, 陆, 空] 归一化为 AdmiralStats7 + airCombat */
export function convertFourExStats8(stats8: readonly number[]): { stats: AdmiralStats7; airCombat: number } {
  const command = Math.max(1, Math.min(100, Math.round(stats8[0] ?? 50)));
  const operations = Math.max(1, Math.min(100, Math.round(stats8[1] ?? 50)));
  const intelligence = Math.max(1, Math.min(100, Math.round(stats8[2] ?? 50)));
  const mobility = Math.max(1, Math.min(100, Math.round(stats8[3] ?? 50)));
  const attack = Math.max(1, Math.min(100, Math.round(stats8[4] ?? 50)));
  const defense = Math.max(1, Math.min(100, Math.round(stats8[5] ?? 50)));
  const airCombat = Math.max(1, Math.min(100, Math.round(stats8[7] ?? 50)));
  const tactics = Math.max(
    1,
    Math.min(100, Math.round(command * 0.35 + intelligence * 0.25 + attack * 0.20 + defense * 0.10 + airCombat * 0.10)),
  );
  return {
    stats: { command, operations, intelligence, mobility, attack, defense, tactics },
    airCombat,
  };
}

/** 精准按 4EX admiralId (0..180) 构造完整 AdmiralProfile（100% 匹配真实头像、28 维标签与剧本实时能力） */
export function buildFourExOfficerProfile(opts: {
  id: number;
  name: string;
  faction: V2Faction;
  rankName: string;
  flagshipName?: string;
  stats4ex?: readonly number[];
}): AdmiralProfile {
  const raw = ADMIRALS_BY_ID.get(opts.id);
  const converted = opts.stats4ex ? convertFourExStats8(opts.stats4ex) : null;
  if (raw) {
    const rawTactics = raw.stats.tactics > 100
      ? Math.round(raw.stats.command * 0.40 + raw.stats.intelligence * 0.30 + raw.stats.attack * 0.20 + raw.stats.defense * 0.10)
      : raw.stats.tactics;
    const stats: AdmiralStats7 = converted
      ? converted.stats
      : {
          command: raw.stats.command,
          operations: raw.stats.operations,
          intelligence: raw.stats.intelligence,
          mobility: raw.stats.mobility,
          attack: raw.stats.attack,
          defense: raw.stats.defense,
          tactics: Math.max(1, Math.min(100, rawTactics)),
        };
    return {
      id: raw.id,
      name: opts.name || raw.name,
      faction: opts.faction,
      rankName: opts.rankName || raw.rankName || '准将',
      flagshipName: (opts.flagshipName && opts.flagshipName.trim())
        ? opts.flagshipName.trim()
        : (raw.flagshipName || ''),
      imageId: raw.imageId || '9000',
      stats,
      airCombat: converted?.airCombat ?? Math.round((stats.mobility + stats.tactics) * 0.5),
      tags: [...(raw.tags || [])],
      compatibility: raw.hiddenStats?.compatibility ?? 50,
      ambition: raw.hiddenStats?.ambition ?? 50,
      righteousness: raw.hiddenStats?.righteousness ?? 50,
    };
  }

  const fallbackStats: AdmiralStats7 = converted?.stats ?? {
    command: 62,
    operations: 58,
    intelligence: 58,
    mobility: 60,
    attack: 60,
    defense: 60,
    tactics: 60,
  };
  return {
    id: opts.id,
    name: opts.name,
    faction: opts.faction,
    rankName: opts.rankName || '少尉',
    flagshipName: opts.flagshipName || '',
    imageId: opts.faction === 'empire' ? '9000' : '9156',
    stats: fallbackStats,
    airCombat: converted?.airCombat ?? 58,
    tags: [],
    compatibility: 50,
    ambition: 50,
    righteousness: 55,
  };
}

export interface StaffCompatibilityInfo {
  synergyMul: number; // 0.72 .. 1.18
  label: '心腹默契' | '协同顺畅' | '磨合尚可' | '派系掣肘';
  tone: 'great' | 'good' | 'neutral' | 'clash';
}

/** 计算舰队司令与单个副官之间的相性协同系数（消费 28 维互斥标签 + 隐藏相性值） */
export function computeStaffCompatibility(
  commander: AdmiralProfile,
  adjutant: AdmiralProfile,
): StaffCompatibilityInfo {
  const cTags = new Set(commander.tags || []);
  const aTags = adjutant.tags || [];

  let shared = 0;
  let conflicts = 0;
  for (const t of aTags) {
    if (cTags.has(t)) shared++;
    for (const grp of MUTUAL_EXCLUSION_GROUPS) {
      if (grp.includes(t)) {
        for (const other of grp) {
          if (other !== t && cTags.has(other)) conflicts++;
        }
      }
    }
  }

  // 隐藏相性接近度（-0.06 .. +0.06）
  const compatDist = Math.abs((commander.compatibility ?? 50) - (adjutant.compatibility ?? 50));
  const compatDelta = ((50 - compatDist) / 50) * 0.06;

  const rawMul = 1.0 + Math.min(0.14, shared * 0.045) - Math.min(0.26, conflicts * 0.11) + compatDelta;
  const synergyMul = Number(Math.max(0.72, Math.min(1.18, rawMul)).toFixed(3));

  if (synergyMul >= 1.10) return { synergyMul, label: '心腹默契', tone: 'great' };
  if (synergyMul >= 0.98) return { synergyMul, label: '协同顺畅', tone: 'good' };
  if (synergyMul >= 0.86) return { synergyMul, label: '磨合尚可', tone: 'neutral' };
  return { synergyMul, label: '派系掣肘', tone: 'clash' };
}

/** 根据副官最强能力推导其在舰队中的专业幕僚职能 */
export function inferStaffSpecialty(adjutant: AdmiralProfile): string {
  const s = adjutant.stats;
  const air = adjutant.airCombat ?? 0;
  if (air >= 85 && air >= Math.max(s.attack, s.defense, s.intelligence, s.operations)) {
    return '空战王牌副官';
  }
  const pairs: Array<[keyof AdmiralStats7, number, string]> = [
    ['attack', s.attack, '炮术火力副官'],
    ['defense', s.defense, '铁壁防卫副官'],
    ['mobility', s.mobility, '机动航行副官'],
    ['intelligence', s.intelligence, '情报侦察参谋'],
    ['operations', s.operations, '后勤补给参谋'],
    ['command', s.command, '首席参谋长'],
    ['tactics', s.tactics, '战术参谋'],
  ];
  pairs.sort((a, b) => b[1] - a[1]);
  return pairs[0][2];
}

export interface StaffMemberBreakdown {
  profile: AdmiralProfile;
  specialty: string;
  compatibility: StaffCompatibilityInfo;
  topBoosts: string[];
}

export interface FleetEffectiveReport {
  commander: AdmiralProfile;
  staff: AdmiralProfile[];
  effectiveStats: AdmiralStats7;
  effectiveAirCombat: number;
  statDeltas: AdmiralStats7;
  airCombatDelta: number;
  /** 将副官协同后合成出的虚拟「完整指挥团档案」（直接送入 TacticalV2Engine 与 RuleBrain） */
  effectiveProfile: AdmiralProfile;
  soloMods: AdmiralTacticalMods;
  effectiveMods: AdmiralTacticalMods;
  /** 相比单人司令，副官团带来的综合实战战力增幅百分比（0..32） */
  powerBonusPct: number;
  synergyAvg: number;
  staffDetails: StaffMemberBreakdown[];
  summaryText: string;
}

function avgCombatPower(m: AdmiralTacticalMods): number {
  return (
    m.attackMul * 0.24
    + m.defenseMul * 0.24
    + m.speedMul * 0.12
    + m.turnMul * 0.08
    + m.sensorMul * 0.10
    + m.supplyMul * 0.08
    + m.moraleResilience * 0.08
    + (m.fighterMul ?? 1.0) * 0.06
  );
}

/**
 * 核心 4EX 舰队副官战力合成算法（纯函数，战略/3D战术/UI 三端同源）：
 * - 支持 0..5 名副官；
 * - 补短板（副官高于主将的差值 × 0.32）+ 参谋深度（副官超出基准 36 的部分 × 0.085）；
 * - 乘以司令↔副官相性系数与 5 槽递减权重；
 * - 副官拥有的关键战术标签（情报/后勤/机动/防反）可为舰队补齐短板协同。
 */
export function computeFleetEffectiveReport(
  commander: AdmiralProfile,
  rawStaff: readonly AdmiralProfile[] = [],
): FleetEffectiveReport {
  // 去重、排除司令本人、严格上限 5 人
  const seen = new Set<number>([commander.id]);
  const staff: AdmiralProfile[] = [];
  for (const st of rawStaff) {
    if (!st || seen.has(st.id)) continue;
    seen.add(st.id);
    staff.push(st);
    if (staff.length >= MAX_FLEET_STAFF_SLOTS) break;
  }

  const soloMods = computeAdmiralMods(commander);

  if (staff.length === 0) {
    const zeroDeltas: AdmiralStats7 = {
      command: 0,
      operations: 0,
      intelligence: 0,
      mobility: 0,
      attack: 0,
      defense: 0,
      tactics: 0,
    };
    const baseAir = commander.airCombat ?? Math.round((commander.stats.tactics + commander.stats.mobility) * 0.5);
    return {
      commander,
      staff: [],
      effectiveStats: { ...commander.stats },
      effectiveAirCombat: baseAir,
      statDeltas: zeroDeltas,
      airCombatDelta: 0,
      effectiveProfile: { ...commander, stats: { ...commander.stats }, tags: [...commander.tags] },
      soloMods,
      effectiveMods: soloMods,
      powerBonusPct: 0,
      synergyAvg: 1.0,
      staffDetails: [],
      summaryText: '未配置副官（最多可任命 5 名幕僚提升舰队战力）',
    };
  }

  const compatMap = new Map<number, StaffCompatibilityInfo>();
  for (const st of staff) {
    compatMap.set(st.id, computeStaffCompatibility(commander, st));
  }

  const statDeltas: AdmiralStats7 = {
    command: 0,
    operations: 0,
    intelligence: 0,
    mobility: 0,
    attack: 0,
    defense: 0,
    tactics: 0,
  };
  const effectiveStats: AdmiralStats7 = { ...commander.stats };

  // 记录每位副官单项贡献，用于 UI 透明展示「最突出贡献」
  const perStaffContribs = new Map<number, Array<{ key: keyof AdmiralStats7 | 'air'; label: string; gain: number }>>();
  for (const st of staff) perStaffContribs.set(st.id, []);

  for (const key of STAT_KEYS) {
    const cmdVal = commander.stats[key];
    const items = staff.map((st) => {
      const aVal = st.stats[key];
      const syn = compatMap.get(st.id)!.synergyMul;
      const gapFill = Math.max(0, aVal - cmdVal) * 0.34;
      const depth = Math.max(0, aVal - 36) * 0.09;
      return { id: st.id, raw: (gapFill + depth) * syn };
    });
    items.sort((a, b) => b.raw - a.raw);

    let totalGain = 0;
    items.forEach((it, idx) => {
      const w = SLOT_DIMINISHING_WEIGHTS[idx] ?? 0.42;
      const g = it.raw * w;
      totalGain += g;
      if (g >= 1.2) {
        perStaffContribs.get(it.id)!.push({ key, label: STAT_CN_SHORT[key], gain: g });
      }
    });

    const rounded = Math.min(24, Math.round(totalGain));
    statDeltas[key] = rounded;
    effectiveStats[key] = Math.min(124, cmdVal + rounded);
  }

  // 空战/舰载机能力合成（让波布兰、伊凡·高尼夫等王牌飞行员副官在 3D 战场大放异彩！）
  const cmdAir = commander.airCombat ?? Math.round((commander.stats.tactics + commander.stats.mobility) * 0.5);
  const airItems = staff.map((st) => {
    const aAir = st.airCombat ?? Math.round((st.stats.tactics + st.stats.mobility) * 0.5);
    const syn = compatMap.get(st.id)!.synergyMul;
    const gapFill = Math.max(0, aAir - cmdAir) * 0.38;
    const depth = Math.max(0, aAir - 40) * 0.10;
    return { id: st.id, raw: (gapFill + depth) * syn };
  });
  airItems.sort((a, b) => b.raw - a.raw);
  let airGain = 0;
  airItems.forEach((it, idx) => {
    const g = it.raw * (SLOT_DIMINISHING_WEIGHTS[idx] ?? 0.42);
    airGain += g;
    if (g >= 1.5) perStaffContribs.get(it.id)!.push({ key: 'air', label: '空战', gain: g });
  });
  const airCombatDelta = Math.min(24, Math.round(airGain));
  const effectiveAirCombat = Math.min(124, cmdAir + airCombatDelta);

  // 副官专精标签协同（仅吸收高默契副官的 4 个非冲突辅助军风标签：情报/后勤/机动/防反）
  const mergedTags = new Set<AdmiralTag>(commander.tags || []);
  const supportTags: AdmiralTag[] = ['intel_focus', 'logistics_focus', 'mobile_raid', 'counter_defense'];
  for (const st of staff) {
    const comp = compatMap.get(st.id)!;
    if (comp.synergyMul < 0.92) continue;
    for (const tg of supportTags) {
      if (st.tags.includes(tg)) mergedTags.add(tg);
    }
  }

  const effectiveProfile: AdmiralProfile = {
    ...commander,
    stats: effectiveStats,
    airCombat: effectiveAirCombat,
    tags: [...mergedTags],
  };

  const synergyAvg = Number(
    (staff.reduce((s, st) => s + compatMap.get(st.id)!.synergyMul, 0) / staff.length).toFixed(2),
  );

  // 舰桥幕僚协同指挥红利：每多编入 1 名副官即分担舰队炮术/导航/损管压力（最多 5 人封顶 +10.5%）
  const cohesionMul = 1 + Math.min(0.105, staff.length * 0.019 * synergyAvg);
  const rawEffMods = computeAdmiralMods(effectiveProfile);
  const effectiveMods: AdmiralTacticalMods = {
    attackMul: Number(Math.min(1.42, rawEffMods.attackMul * cohesionMul).toFixed(3)),
    defenseMul: Number(Math.min(1.42, rawEffMods.defenseMul * cohesionMul).toFixed(3)),
    speedMul: Number(Math.min(1.30, rawEffMods.speedMul * (1 + (cohesionMul - 1) * 0.45)).toFixed(3)),
    turnMul: Number(Math.min(1.32, rawEffMods.turnMul * (1 + (cohesionMul - 1) * 0.55)).toFixed(3)),
    sensorMul: Number(Math.min(1.45, rawEffMods.sensorMul * (1 + (cohesionMul - 1) * 0.70)).toFixed(3)),
    supplyMul: Number(Math.min(1.40, rawEffMods.supplyMul * (1 + (cohesionMul - 1) * 0.75)).toFixed(3)),
    moraleResilience: Number(Math.min(1.42, rawEffMods.moraleResilience * cohesionMul).toFixed(3)),
    fighterMul: Number(Math.min(1.38, (rawEffMods.fighterMul ?? 1.0) * cohesionMul).toFixed(3)),
  };

  const soloPower = avgCombatPower(soloMods);
  const effPower = avgCombatPower(effectiveMods);
  const powerBonusPct = Math.max(1, Math.round(((effPower / Math.max(0.5, soloPower)) - 1) * 100));

  const staffDetails: StaffMemberBreakdown[] = staff.map((st) => {
    const contribs = (perStaffContribs.get(st.id) || [])
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 3)
      .map((c) => {
        const capVal = c.key === 'air' ? airCombatDelta : statDeltas[c.key];
        return `${c.label}+${Math.min(capVal, Math.max(1, Math.round(c.gain)))}`;
      });
    return {
      profile: st,
      specialty: inferStaffSpecialty(st),
      compatibility: compatMap.get(st.id)!,
      topBoosts: contribs,
    };
  });

  const highlightDeltas = STAT_KEYS
    .filter((k) => statDeltas[k] > 0)
    .sort((a, b) => statDeltas[b] - statDeltas[a])
    .slice(0, 4)
    .map((k) => `${STAT_CN_SHORT[k]}+${statDeltas[k]}`);
  if (airCombatDelta >= 4) highlightDeltas.push(`空战+${airCombatDelta}`);

  const summaryText = `副官 ${staff.length}/${MAX_FLEET_STAFF_SLOTS}（综合战力 +${powerBonusPct}%）· ${highlightDeltas.join(' · ') || '均衡支援'}`;

  return {
    commander,
    staff,
    effectiveStats,
    effectiveAirCombat,
    statDeltas,
    airCombatDelta,
    effectiveProfile,
    soloMods,
    effectiveMods,
    powerBonusPct,
    synergyAvg,
    staffDetails,
    summaryText,
  };
}
