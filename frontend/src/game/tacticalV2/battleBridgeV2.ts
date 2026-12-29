/**
 * tacticalV2/battleBridgeV2.ts — 战略层 / 快速会战 ↔ TacticalV2 双向标准战局契约
 *
 * 彻底解耦旧版 202KB gameStore.ts：
 * 1. 上层（快速会战 V2SkirmishSetup、M2 战略引擎 strategicV2、M3 尉官分遣任务）只需构建
 *    干净的 BattleLaunchPayload 并调用 launchTacticalV2Battle(payload)；
 * 2. TacticalV2Engine 严格按真实提督档案、专属旗舰 GLB、28 维标签个性、实舰编成比例开战；
 * 3. 战毕自动生成结构化 BattleOutcomeReport（各舰队与各舰种精确存活实舰数、旗舰命运、功勋），
 *    供战略层回写领土/舰队/军衔或结算单展示。
 */

import { reactive } from 'vue';
import { admiralsData, type BaseAdmiral } from '../../config/admiralsData';
import { resolveAdmiralComposition, resolveAdmiralStyleTag } from '../../config/admiralDoctrine';
import { FLAGSHIP_MODEL_ALIAS } from '../three/shipModels';
import type { AdmiralProfile } from '../brainV2/types';
import { deriveAdmiralTacticalProfile } from '../brainV2';
import type { V2Faction, V2FormationType, V2RankScaleId } from './types';
import type { V2MapId } from './mapsV2';

/** 实舰编制（战略层账面艘数，按比例映射到 3D 实体数并在战后精确回写） */
export interface LoreFleetComposition {
  battleships: number;
  /** 高速战舰（帝国优势突击主力 / 同盟高速战列编队；可选以兼容旧档） */
  fastBattleships?: number;
  cruisers: number;
  destroyers: number;
  carriers: number;
  supplies: number;
}

export interface BattleFleetInput {
  strategicFleetId: string;
  name: string;
  faction: V2Faction;
  /** 1 = 玩家所属阵营（含友军分舰队），2 = 敌方阵营 */
  team: 1 | 2;
  /** 玩家在 3D 战场里直接操控的主舰队/侧翼分队（全场仅 1 支为 true） */
  isPlayerControlled?: boolean;
  role?: 'main' | 'flanker' | 'raider' | 'guardian';
  admiral: AdmiralProfile;
  /** 4EX 正统舰队副官/幕僚团（最多 5 人，实时参与 3D 战术攻防/机动/视野/空战/士气合成） */
  staff?: AdmiralProfile[];
  loreComposition: LoreFleetComposition;
  formation?: V2FormationType;
  /** 可选覆盖视觉渲染舰数（如尉官巡逻分遣队 28~48 艘实绘） */
  visualShipOverride?: number;
}

export type BattleSourceMode = 'skirmish' | 'strategic' | 'ensign_mission' | 'sandbox';

export interface BattleLaunchPayload {
  source: BattleSourceMode;
  sectorName: string;
  mapId: V2MapId;
  mapSeed?: number;
  fogOfWarEnabled: boolean;
  playerFaction: V2Faction;
  /** 要塞归属（伊谢尔伦地图默认属敌方 team 2，战略防守时也可设为 team 1） */
  fortressTeam?: 1 | 2;
  fleets: BattleFleetInput[];
  /** 返回路由目标（例如 'title' / 'v2skirmish' / 'strategyV2'） */
  returnState: string;
  /** 战后回写回调（供战略层/生涯引擎消费） */
  onComplete?: (report: BattleOutcomeReport) => void;
}

export interface FleetOutcomeRecord {
  strategicFleetId: string;
  fleetName: string;
  faction: V2Faction;
  team: 1 | 2;
  admiralId: number;
  admiralName: string;
  admiralImageId: string;
  flagshipName: string;
  flagshipDestroyed: boolean;
  initialLoreShips: number;
  survivingLoreShips: number;
  lostLoreShips: number;
  survivalRatio: number;
  initialVisualShips: number;
  survivingVisualShips: number;
  survivingComposition: LoreFleetComposition;
  meritsEarned: number;
}

export interface BattleOutcomeReport {
  source: BattleSourceMode;
  sectorName: string;
  mapId: V2MapId;
  winner: V2Faction;
  playerFaction: V2Faction;
  playerVictory: boolean;
  reason: string;
  durationSec: number;
  fortressDestroyed: boolean;
  thorShotsSurvived: number;
  countersTriggered: number;
  peakDamageMul: number;
  pincerHits: number;
  zephyrDetonations: number;
  enemyConvoysDestroyed: number;
  fleets: FleetOutcomeRecord[];
}

/** 轻量级响应桥接状态（独立于旧 202KB gameStore） */
export const battleBridgeState = reactive<{
  activePayload: BattleLaunchPayload | null;
  lastOutcome: BattleOutcomeReport | null;
}>({
  activePayload: null,
  lastOutcome: null,
});

export function setActiveBattlePayload(payload: BattleLaunchPayload | null): void {
  battleBridgeState.activePayload = payload;
  if (payload) battleBridgeState.lastOutcome = null;
}

export function publishBattleOutcome(report: BattleOutcomeReport): boolean {
  battleBridgeState.lastOutcome = report;
  if (battleBridgeState.activePayload?.onComplete) {
    battleBridgeState.activePayload.onComplete(report);
    return true;
  }
  return false;
}

/** 将 BaseAdmiral（admiralsData.ts）标准化为 AdmiralProfile（修复旧库 tactics>100 原始功勋值） */
export function toAdmiralProfile(raw: BaseAdmiral): AdmiralProfile {
  const normTactics = raw.stats.tactics > 100
    ? Math.max(1, Math.min(100, Math.round(raw.stats.command * 0.40 + raw.stats.intelligence * 0.30 + raw.stats.attack * 0.20 + raw.stats.defense * 0.10)))
    : raw.stats.tactics;
  return {
    id: raw.id,
    name: raw.name,
    faction: raw.faction,
    rankName: raw.rankName || '准将',
    flagshipName: raw.flagshipName || '',
    imageId: raw.imageId || '9000',
    stats: { ...raw.stats, tactics: normTactics },
    tags: [...(raw.tags || [])],
    compatibility: raw.hiddenStats?.compatibility ?? 50,
    ambition: raw.hiddenStats?.ambition ?? 50,
    righteousness: raw.hiddenStats?.righteousness ?? 50,
  };
}

/** 按军衔文本/预设档位换算 4EX 军衔数值档（8=准将, 9=少将, 10=中将, 11=上将, 12=元帅） */
export function rankScaleToMilRank(scale: V2RankScaleId | 'ensign'): number {
  switch (scale) {
    case 'ensign': return 5;
    case 'commodore': return 8;
    case 'rear_admiral': return 9;
    case 'vice_admiral': return 10;
    case 'admiral': return 11;
    default: return 10;
  }
}

export function rankNameToMilRank(rankName: string): number {
  if (rankName.includes('元帅')) return 12;
  if (rankName.includes('上将')) return 11;
  if (rankName.includes('中将')) return 10;
  if (rankName.includes('少将')) return 9;
  if (rankName.includes('准将')) return 8;
  if (rankName.includes('校')) return 7;
  return 5;
}

/** 解析专属旗舰中文名或显式 GLB 文件 → GLB 候选文件列表（优先显式模型文件，其次专属别名，自动兜底到阵营通用旗舰） */
export function resolveFlagshipModelFiles(
  flagshipName: string,
  faction: V2Faction,
  explicitModelFile?: string,
): {
  modelKey: string;
  files: string[];
} {
  const fallbackFiles = faction === 'empire'
    ? ['hd_imp_flag_3.glb', 'hd_imp_flag_4.glb', 'hd_imp_standard_battle.glb', 'empire_battleship.glb']
    : ['hd_fpa_flagship2.glb', 'hd_fpa_battle_2.glb', 'alliance_battleship.glb'];

  if (explicitModelFile && explicitModelFile.trim().endsWith('.glb')) {
    const cleanFile = explicitModelFile.trim();
    const stem = cleanFile.replace(/\.glb$/i, '');
    return {
      modelKey: `file:${stem}`,
      files: [cleanFile, ...fallbackFiles],
    };
  }

  const cleanFlagName = flagshipName ? flagshipName.replace(/（[^）]*）|\([^)]*\)/g, '').trim() : '';
  const preferOva = /老版|OVA/i.test(flagshipName || '');
  const alias = flagshipName ? (FLAGSHIP_MODEL_ALIAS[flagshipName] || FLAGSHIP_MODEL_ALIAS[cleanFlagName]) : undefined;
  if (alias) {
    const candidates: string[] = [];
    if (alias === 'brunhild') {
      candidates.push(...(preferOva ? ['flagship_brunhild.glb', 'flagship_brunhild_new.glb'] : ['flagship_brunhild_new.glb', 'flagship_brunhild.glb']));
    } else if (alias === 'hyperion') {
      candidates.push(...(preferOva ? ['flagship_hyperion.glb', 'flagship_hyperion_new.glb'] : ['flagship_hyperion_new.glb', 'flagship_hyperion.glb']));
    } else {
      candidates.push(`flagship_${alias}.glb`);
    }

    candidates.push(...fallbackFiles);
    return { modelKey: preferOva ? `${alias}_ova` : alias, files: candidates };
  }
  return faction === 'empire'
    ? { modelKey: 'default_empire', files: fallbackFiles }
    : { modelKey: 'default_alliance', files: fallbackFiles };
}

/** 根据提督数据 + 军衔规模推导真实舰种实舰编成 */
export function buildLoreCompositionForAdmiral(
  admiral: AdmiralProfile,
  scale: V2RankScaleId | 'ensign',
): LoreFleetComposition {
  if (scale === 'ensign') {
    // 尉官巡逻/护航分遣队（约 600~1000 艘轻型分队，驱逐/巡洋为主，含 1 艘旗舰级护航舰）
    return {
      battleships: 60,
      cruisers: 240,
      destroyers: 380,
      carriers: 40,
      supplies: 80,
    };
  }
  const milRank = rankScaleToMilRank(scale);
  const styleTag = resolveAdmiralStyleTag(admiral.tags, admiral.stats);
  const comp = resolveAdmiralComposition({
    faction: admiral.faction,
    styleTag,
    milRank,
    admiralId: admiral.id,
  });
  return {
    battleships: Math.max(100, Math.round(comp.battleships)),
    cruisers: Math.max(100, Math.round(comp.cruisers)),
    destroyers: Math.max(100, Math.round(comp.destroyers)),
    carriers: Math.max(40, Math.round(comp.carriers ?? 200)),
    supplies: Math.max(80, Math.round(comp.supplies)),
  };
}

export function totalLoreShipsOf(c: LoreFleetComposition): number {
  return Math.max(0, c.battleships + (c.fastBattleships ?? 0) + c.cruisers + c.destroyers + c.carriers + c.supplies);
}

/** 查找著名提督辅助函数（按名字或 id） */
export function findAdmiralProfileById(id: number): AdmiralProfile | null {
  const found = admiralsData.find((a) => a.id === id);
  return found ? toAdmiralProfile(found) : null;
}

const ADMIRAL_NAME_ALIAS_4EX: Record<string, string> = {
  '缪肯贝尔加': '谬肯贝尔加',
  '连列肯普': '连内肯普',
  '鲁克拉西': '鲁格拉希',
  '亚拉肯': '雅拉肯',
};

export function findAdmiralProfileByName(name: string): AdmiralProfile | null {
  const canonical = ADMIRAL_NAME_ALIAS_4EX[name] ?? name;
  const found = admiralsData.find((a) => a.name === canonical || a.name === name);
  return found ? toAdmiralProfile(found) : null;
}

/**
 * 快速构建「真实提督对决」战局载荷（用于快速会战 V2SkirmishSetup 或一键开打）
 */
export function buildSkirmishPayload(opts: {
  playerFaction: V2Faction;
  playerAdmiralIds: number[];
  enemyAdmiralIds: number[];
  rankScale: V2RankScaleId | 'ensign';
  mapId: V2MapId;
  fogOfWarEnabled: boolean;
  sectorName?: string;
  returnState?: string;
}): BattleLaunchPayload {
  const enemyFaction: V2Faction = opts.playerFaction === 'empire' ? 'alliance' : 'empire';
  const fleets: BattleFleetInput[] = [];

  const fallbackAllies = admiralsData.filter((a) => a.faction === opts.playerFaction).slice(0, 3);
  const fallbackEnemies = admiralsData.filter((a) => a.faction === enemyFaction).slice(0, 3);

  const pIds = opts.playerAdmiralIds.length > 0 ? opts.playerAdmiralIds.slice(0, 3) : [fallbackAllies[0].id];
  const eIds = opts.enemyAdmiralIds.length > 0 ? opts.enemyAdmiralIds.slice(0, 3) : [fallbackEnemies[0].id];

  pIds.forEach((id, idx) => {
    const adm = findAdmiralProfileById(id) ?? toAdmiralProfile(fallbackAllies[idx % fallbackAllies.length]);
    const prof = deriveAdmiralTacticalProfile(adm);
    const comp = buildLoreCompositionForAdmiral(adm, opts.rankScale);
    const total = totalLoreShipsOf(comp);
    fleets.push({
      strategicFleetId: `sk_p_${idx + 1}`,
      name: `${adm.name}舰队（${adm.flagshipName || '旗舰'}·${total.toLocaleString()}艘）`,
      faction: opts.playerFaction,
      team: 1,
      isPlayerControlled: idx === 0,
      role: idx === 0 ? 'main' : prof.role,
      admiral: adm,
      loreComposition: comp,
      formation: prof.preferredFormation,
      visualShipOverride: opts.rankScale === 'ensign' ? 42 : undefined,
    });
  });

  eIds.forEach((id, idx) => {
    const adm = findAdmiralProfileById(id) ?? toAdmiralProfile(fallbackEnemies[idx % fallbackEnemies.length]);
    const prof = deriveAdmiralTacticalProfile(adm);
    const comp = buildLoreCompositionForAdmiral(adm, opts.rankScale);
    const total = totalLoreShipsOf(comp);
    fleets.push({
      strategicFleetId: `sk_e_${idx + 1}`,
      name: `${adm.name}舰队（${adm.flagshipName || '旗舰'}·${total.toLocaleString()}艘）`,
      faction: enemyFaction,
      team: 2,
      isPlayerControlled: false,
      role: idx === 0 ? 'main' : prof.role,
      admiral: adm,
      loreComposition: comp,
      formation: prof.preferredFormation,
      visualShipOverride: opts.rankScale === 'ensign' ? 42 : undefined,
    });
  });

  return {
    source: opts.rankScale === 'ensign' ? 'ensign_mission' : 'skirmish',
    sectorName: opts.sectorName || (opts.mapId === 'iserlohn' ? '伊谢尔伦要塞回廊' : '自由星域会战'),
    mapId: opts.mapId,
    fogOfWarEnabled: opts.fogOfWarEnabled,
    playerFaction: opts.playerFaction,
    fortressTeam: 2,
    fleets,
    returnState: opts.returnState ?? 'v2skirmish',
  };
}
