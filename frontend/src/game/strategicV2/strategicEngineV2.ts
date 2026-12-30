/**
 * strategicV2/strategicEngineV2.ts — 纯 TypeScript 银英大战略双节奏内核（零渲染依赖）
 *
 * 完整实现 M2 核心闭环：
 * 1. 读取 mapTopologyData.ts 59 星系并构建 3D 立体坐标与 5 指标 / 4 档视觉演化等级；
 * 2. 混合双节奏：
 *    - 月度回合 AP 阶段：驻地行星治理（开发/治安/船坞/城防/补给/费沙联络）与舰队调度；
 *    - 实时出征流逝阶段（1x/2x/4x/暂停）：全军沿 3D 航道实时行军，敌方 AI 按 RuleBrain 决策出击/回防；
 * 3. 遭遇战自动暂停 → 经 BattleBridgeV2 无缝启动 TacticalV2（伊谢尔伦自动进要塞图、其余进随机星域）→
 *    战后精确回写各舰队实舰战损、星系易主与军功晋升，也支持一键自动演算。
 */

import { mapTopologyData } from '../../config/mapTopologyData';
import { admiralsData } from '../../config/admiralsData';
import { TAG_META_MAP } from '../../config/tagConfig';
import {
  getActiveBrain,
  isLLMBrainActive,
  safeDecideCampaignDoctrine,
  safeDecideStrategicTurn,
  safeGenerateDialogue,
  safeGeneratePlanetEvent,
  safeWriteWarChronicle,
} from '../brainV2';
import type { AdmiralProfile, AdmiralStats7 } from '../brainV2/types';
import {
  buildLoreCompositionForAdmiral,
  findAdmiralProfileByName,
  toAdmiralProfile,
  totalLoreShipsOf,
  type BattleFleetInput,
  type BattleLaunchPayload,
  type BattleOutcomeReport,
  type LoreFleetComposition,
} from '../tacticalV2/battleBridgeV2';
import type { V2Faction } from '../tacticalV2/types';
import { customOfficerState, type OfficerOriginId } from './customOfficerStore';
import {
  applyLearnedSkillBonuses,
  evaluateHistoryGravityEvent,
  findTeachableSkillForAdmiral,
  generatePlanetIncidentV2,
  getInitialPastHistoryIds,
  SIGNATURE_SKILLS,
} from './careerContentV2';
import { FOUR_EX_SCENARIOS, type FourExScenarioPackage } from './fourExScenariosData';
import {
  buildFourExOfficerProfile,
  computeFleetEffectiveReport,
  computeStaffCompatibility,
  inferStaffSpecialty,
  MAX_FLEET_STAFF_SLOTS,
  type FleetEffectiveReport,
  type StaffCompatibilityInfo,
} from './fleetStaffSystem';
import { getStarAstroEntry } from './starCatalogV2';
import {
  computeStrategicIntelMap,
  evaluateSocialAccess,
  rankNameToIndex,
  resolveAuthorityProfile,
  type AuthorityProfile,
  type SocialAccessDecision,
  type StrategicIntelLevel,
} from './authoritySystemV2';
import {
  buildInitialReservePool,
  computeMonthlyArsenalSummary,
  deriveDefaultFacilities,
  FACILITY_SPECS,
  getFleetMaxShipCap,
  getShipClassSpec,
  normalizeComposition,
  SHIP_CLASS_CATALOG,
  totalReserveShips,
  type MonthlyArsenalSummary,
} from './shipyardSystemV2';
import {
  STRATEGIC_V2_SCENARIOS,
  type CampaignStartConfig,
  type ChronicleEntryV2,
  type CouncilProposalKind,
  type CouncilProposalResultV2,
  type FacilityBuildKind,
  type FacilityBuildOrderV2,
  type FezzanActionKind,
  type FezzanDiplomacyV2,
  type HistoryEventNodeV2,
  type HistoryForkRecordV2,
  type JointOperationPlanV2,
  type MonthlyCampaignDoctrineV2,
  type OfficerRelationV2,
  type PendingEncounterV2,
  type PlanetIncidentV2,
  type PlanetVisualTier,
  type PlayerCareerSnapshot,
  type ShipClassKey,
  type ShipbuildingOrderV2,
  type ShipyardReservePool,
  type SignatureSkillId,
  type SocialDialogueLogEntry,
  type StarSystemV2,
  type StrategicClockMode,
  type StrategicFleetV2,
  type StrategicOfficerV2,
  type StrategicV2SaveData,
  type StrategicOwner,
  type StrategicScenarioId,
  type StrategicScenarioOption,
  type SuperiorDirectiveV2,
  type TaxRatePolicy,
  type WarChronicleCommentV2,
} from './types';

const RANK_LADDER = [
  { idx: 1, name: '少尉', merits: 0 },
  { idx: 2, name: '中尉', merits: 180 },
  { idx: 3, name: '上尉', merits: 420 },
  { idx: 4, name: '少校', merits: 760 },
  { idx: 5, name: '中校', merits: 1200 },
  { idx: 6, name: '上校', merits: 1750 },
  { idx: 7, name: '准将', merits: 2400 },
  { idx: 8, name: '少将', merits: 3400 },
  { idx: 9, name: '中将', merits: 4800 },
  { idx: 10, name: '上将', merits: 6600 },
  { idx: 11, name: '元帅', merits: 9000 },
] as const;

export function computePlanetVisualTier(sys: Pick<StarSystemV2, 'economy' | 'security' | 'kind'>): PlanetVisualTier {
  if (sys.kind === 'capital') return 4;
  if (sys.kind === 'empty') return 1;
  if (sys.economy >= 85 && sys.security >= 75) return 4;
  if (sys.economy >= 60) return 3;
  if (sys.economy >= 32) return 2;
  return 1;
}

function deterministicHash(seed: number): number {
  let x = (seed * 374761393 + 668265263) | 0;
  x = ((x ^ (x >> 13)) * 1274126177) | 0;
  return ((x ^ (x >> 16)) >>> 0) / 4294967296;
}

function normalizeScenarioId(id: StrategicScenarioId): StrategicScenarioId {
  if (id === 'astarte_795') return 'four_ex_01';
  if (id === 'lippstadt_797') return 'four_ex_05';
  if (id === 'ragnarok_799') return 'four_ex_07';
  return id;
}

export function resolveFourExPackage(scenarioId: StrategicScenarioId): FourExScenarioPackage {
  const norm = normalizeScenarioId(scenarioId);
  if (norm === 'academy_793') {
    // 793年军校慢热开局：以 4EX-S00 全星域为底图，但将尚在迪亚马特前线交战的双方舰队撤回各自驻地，呈现战前平和格局！
    const base = FOUR_EX_SCENARIOS[0];
    return {
      ...base,
      id: 'academy_793',
      code: 'V2-793',
      year: 793,
      month: 4,
      day: 1,
      fezzanEmpirePassage: false,
      fezzanAlliancePassage: false,
      fleets: base.fleets.map((fl) => ({
        ...fl,
        nodeId: fl.nodeId === 2 ? (fl.faction === 'empire' ? 1 : 6) : fl.nodeId,
      })),
    };
  }
  return FOUR_EX_SCENARIOS.find((s) => s.id === norm) ?? FOUR_EX_SCENARIOS[1] ?? FOUR_EX_SCENARIOS[0];
}

export class StrategicV2Engine {
  public scenarioId: StrategicScenarioOption['id'] = 'four_ex_01';
  public playerFaction: V2Faction = 'empire';
  public systems: StarSystemV2[] = [];
  public fleets: StrategicFleetV2[] = [];
  /** 全银河在籍军官档案池（含 4EX 全量在世历史军官 + 同局共存自建军官，供副官任免与调遣） */
  public officers: StrategicOfficerV2[] = [];
  public career!: PlayerCareerSnapshot;

  // ── 混合双节奏时钟 ──
  public clockMode: StrategicClockMode = 'monthly_ap';
  public year = 796;
  public month = 2;
  public day = 1;
  public ap = 3;
  public maxAp = 3;
  public realtimePaused = true;
  public realtimeSpeed: 1 | 2 | 4 = 1;
  private dayAccum = 0;

  // ── 资源、费沙与态势 ──
  public treasury: Record<V2Faction, number> = { empire: 18500, alliance: 15200 };
  public fezzan: FezzanDiplomacyV2 = {
    empirePassage: false,
    alliancePassage: false,
    empireRelation: 55,
    allianceRelation: 55,
    empireDebt: 0,
    allianceDebt: 0,
    intelRevealedMonths: 0,
    enemyEmbargoMonths: 0,
  };
  /** 自动存档触发钩子（月初结算与大型会战结束后由外部持久化层自动写入 autosave 槽） */
  public onAutoSaveNeeded?: () => void;
  public pendingEncounter: PendingEncounterV2 | null = null;
  public winnerFaction: V2Faction | null = null;
  public chronicle: ChronicleEntryV2[] = [];
  // ── M3 生涯玩法状态：人脉拜师 / 星球突发事件链 / 历史引力与 IF 分岔 ──
  public relations: OfficerRelationV2[] = [];
  public activeIncident: PlanetIncidentV2 | null = null;
  public pendingHistoryEvent: HistoryEventNodeV2 | null = null;
  public historyForks: HistoryForkRecordV2[] = [];
  /** Phase 1 分权与战争迷雾状态：侦明节点、引荐解锁池、官邸会谈实录、上司月度军令与异步社交防重入锁 */
  public reconRevealedNodes: Record<number, number> = {};
  public unlockedSocialIds = new Set<number>();
  public recentDialogues: SocialDialogueLogEntry[] = [];
  public activeDirective: SuperiorDirectiveV2 | null = null;
  public socialActionInFlight = false;
  // ── 据点部门、3D 星际船坞、兵工厂预备库与 AI 战史/统帅方针状态 ──
  public reservePool: Record<V2Faction, ShipyardReservePool> = {
    empire: buildInitialReservePool('empire'),
    alliance: buildInitialReservePool('alliance'),
  };
  public shipbuildOrders: ShipbuildingOrderV2[] = [];
  public facilityOrders: FacilityBuildOrderV2[] = [];
  public operationPlans: JointOperationPlanV2[] = [];
  public warChronicle: WarChronicleCommentV2[] = [];
  public monthlyDoctrine: Record<V2Faction, MonthlyCampaignDoctrineV2 | null> = {
    empire: null,
    alliance: null,
  };
  public taxPolicy: Record<V2Faction, TaxRatePolicy> = {
    empire: 'normal',
    alliance: 'normal',
  };
  public monthlyShipbuildUsed: Record<V2Faction, number> = {
    empire: 0,
    alliance: 0,
  };
  private triggeredHistoryIds = new Set<string>();
  private usedIncidentTemplates = new Set<string>();
  private incidentSeed = 1;
  private nextLogId = 1;
  private nextFleetSeq = 1;
  private aiThinkCooldownDays = 10;
  private remoteBattleCooldownDays = 3;

  constructor(opts?: Partial<CampaignStartConfig>) {
    this.initCampaign({
      scenarioId: opts?.scenarioId ?? 'four_ex_01',
      playerFaction: opts?.playerFaction ?? 'empire',
      customOfficerId: opts?.customOfficerId ?? null,
      historicalAdmiralId: opts?.historicalAdmiralId ?? null,
      historicalAdmiralName: opts?.historicalAdmiralName ?? null,
      includeCustomRoster: opts?.includeCustomRoster ?? true,
    });
  }

  public initCampaign(
    scenarioOrConfig: StrategicScenarioOption['id'] | CampaignStartConfig,
    playerFactionArg?: V2Faction,
  ): void {
    const cfg: CampaignStartConfig = typeof scenarioOrConfig === 'string'
      ? { scenarioId: scenarioOrConfig, playerFaction: playerFactionArg ?? 'empire', includeCustomRoster: true }
      : scenarioOrConfig;
    const scenarioId = normalizeScenarioId(cfg.scenarioId);
    const playerFaction = cfg.playerFaction;
    this.scenarioId = scenarioId;
    this.playerFaction = playerFaction;
    const sc = STRATEGIC_V2_SCENARIOS.find((s) => s.id === scenarioId) ?? STRATEGIC_V2_SCENARIOS[1];
    const fourExPkg = resolveFourExPackage(scenarioId);
    const isAcademy793 = scenarioId === 'academy_793';

    this.year = sc.year;
    this.month = sc.month;
    this.day = sc.day ?? (isAcademy793 ? 1 : fourExPkg.day);
    this.clockMode = 'monthly_ap';
    this.ap = 3;
    this.maxAp = 3;
    this.realtimePaused = true;
    this.realtimeSpeed = 1;
    this.dayAccum = 0;
    this.pendingEncounter = null;
    this.winnerFaction = null;
    this.chronicle = [];
    this.relations = [];
    this.activeIncident = null;
    this.pendingHistoryEvent = null;
    this.historyForks = [];
    this.reconRevealedNodes = {};
    this.unlockedSocialIds = new Set<number>();
    this.recentDialogues = [];
    this.activeDirective = null;
    this.socialActionInFlight = false;
    this.triggeredHistoryIds = new Set<string>(getInitialPastHistoryIds(this.year, this.month));
    this.usedIncidentTemplates.clear();
    this.incidentSeed = this.year * 100 + this.month;
    this.nextLogId = 1;
    this.nextFleetSeq = 1;
    this.aiThinkCooldownDays = 12;
    this.remoteBattleCooldownDays = 3;

    this.treasury = { empire: 19000, alliance: 16200 };
    this.fezzan = {
      empirePassage: isAcademy793 ? false : fourExPkg.fezzanEmpirePassage,
      alliancePassage: isAcademy793 ? false : fourExPkg.fezzanAlliancePassage,
      empireRelation: (!isAcademy793 && fourExPkg.fezzanEmpirePassage) ? 88 : 55,
      allianceRelation: (!isAcademy793 && fourExPkg.fezzanAlliancePassage) ? 88 : 55,
      empireDebt: 0,
      allianceDebt: 0,
      intelRevealedMonths: 0,
      enemyEmbargoMonths: 0,
    };

    // 1. 将 59 星系拓扑升级为三维立体星系数据结构，并严格注入 4EX 剧本实录星域归属！
    this.systems = mapTopologyData.map((raw) => {
      const id = raw.id ?? 0;
      const defaultOwner: StrategicOwner = raw.ownerFactionId === 2 ? 'empire' : (raw.ownerFactionId === 1 ? 'alliance' : 'neutral');
      const finalOwner: StrategicOwner = id === 99
        ? 'neutral'
        : (fourExPkg.starOwners[id] ?? defaultOwner);
      const kind = (raw.type as StarSystemV2['kind']) || 'resource';
      const normX = ((raw.x ?? 0) + 220) * 0.40;
      const normZ = ((raw.y ?? 0) - 420) * 0.44;
      let elevY = (deterministicHash(id * 31 + 7) - 0.5) * 190 + Math.sin(normX * 0.004) * 38;
      if (id === 1 || id === 14 || id === 56 || id === 29) elevY *= 0.22;

      let landmark: StarSystemV2['landmark'];
      if (id === 1) landmark = 'iserlohn';
      else if (id === 14) landmark = 'artemis_necklace';
      else if (id === 56) landmark = 'odin';
      else if (id === 49) landmark = 'geiersburg';
      else if (id === 29) landmark = 'fezzan';
      else if (id === 99) landmark = 'earth';

      const baseEco = kind === 'capital' ? 92 : (kind === 'fortress' ? 68 : (kind === 'empty' ? 8 : Math.round(35 + deterministicHash(id * 13) * 45)));
      const baseSec = kind === 'capital' ? 94 : (kind === 'fortress' ? 88 : (kind === 'empty' ? 50 : Math.round(52 + deterministicHash(id * 19) * 34)));
      const baseInd = kind === 'capital' ? 90 : (kind === 'fortress' ? 82 : (kind === 'empty' ? 0 : Math.round(25 + deterministicHash(id * 23) * 42)));
      const baseDef = kind === 'fortress' ? 95 : (kind === 'capital' ? 88 : (kind === 'empty' ? 0 : Math.round(24 + deterministicHash(id * 29) * 32)));
      const baseMor = kind === 'capital' ? 86 : Math.round(58 + deterministicHash(id * 37) * 28);

      const astro = getStarAstroEntry(id, raw.name || `星系-${id}`);

      const sys: StarSystemV2 = {
        id,
        name: raw.name || `星系-${id}`,
        kind,
        owner: finalOwner,
        connections: [...(raw.connections || [])],
        x: Math.round(normX),
        y: Math.round(elevY),
        z: Math.round(normZ),
        starName: astro.starName,
        starClass: astro.starClass,
        starColorHex: astro.starColorHex,
        region: astro.region,
        planets: astro.planets,
        primaryPlanetId: astro.primaryPlanetId,
        economy: baseEco,
        security: baseSec,
        industry: baseInd,
        defense: baseDef,
        morale: baseMor,
        visualTier: 1,
        landmark,
        inSupply: true,
        crisisActive: baseSec < 42,
      };
      const facDefaults = deriveDefaultFacilities(sys);
      sys.arsenalLevel = facDefaults.arsenalLevel;
      sys.defenseBaseLevel = facDefaults.defenseBaseLevel;
      sys.stationBaseLevel = facDefaults.stationBaseLevel;
      sys.visualTier = computePlanetVisualTier(sys);
      return sys;
    });

    // 确保连接双向对称
    const sysMap = new Map(this.systems.map((s) => [s.id, s]));
    for (const s of this.systems) {
      for (const cid of s.connections) {
        const peer = sysMap.get(cid);
        if (peer && !peer.connections.includes(s.id)) {
          peer.connections.push(s.id);
        }
      }
    }

    // 2. 初始化全银河在籍军官档案池（无损直解全部 4EX 在世军官：含准尉~元帅全阶层与精准头像/能力）
    this.officers = [];
    this.fleets = [];
    const officerById = new Map<number, StrategicOfficerV2>();

    for (const seed of fourExPkg.officers) {
      if (officerById.has(seed.id)) continue;
      const validNode = sysMap.has(seed.nodeId) ? seed.nodeId : (seed.faction === 'empire' ? 56 : 14);
      const profile = buildFourExOfficerProfile({
        id: seed.id,
        name: seed.name,
        faction: seed.faction,
        rankName: seed.rankName,
        stats4ex: seed.stats4ex,
      });
      const rec: StrategicOfficerV2 = {
        id: seed.id,
        name: profile.name,
        faction: seed.faction,
        profile,
        rankIndex: Math.max(1, Math.min(RANK_LADDER.length, seed.rankLevel)),
        rankName: seed.rankName,
        merits: seed.merits,
        nodeId: validNode,
        assignment: 'garrison',
        assignedFleetId: null,
        staffSlotIndex: null,
        isPlayer: false,
        isCustom: false,
        status: 'active',
      };
      this.officers.push(rec);
      officerById.set(rec.id, rec);
    }

    const getOrCreateOfficerProfile = (
      id: number | undefined,
      name: string,
      fac: V2Faction,
      flagshipOverride?: string,
      rankOverride?: string,
    ): AdmiralProfile => {
      if (id !== undefined && officerById.has(id)) {
        const off = officerById.get(id)!;
        const copy: AdmiralProfile = {
          ...off.profile,
          stats: { ...off.profile.stats },
          tags: [...off.profile.tags],
        };
        if (flagshipOverride && flagshipOverride.trim().length > 0) copy.flagshipName = flagshipOverride.trim();
        if (rankOverride && rankOverride.trim().length > 0) copy.rankName = rankOverride;
        return copy;
      }
      if (id !== undefined) {
        return buildFourExOfficerProfile({
          id,
          name,
          faction: fac,
          rankName: rankOverride || '中将',
          flagshipName: flagshipOverride,
        });
      }
      const found = findAdmiralProfileByName(name);
      if (found) {
        const copy: AdmiralProfile = { ...found, stats: { ...found.stats }, tags: [...found.tags] };
        if (flagshipOverride && flagshipOverride.trim().length > 0) copy.flagshipName = flagshipOverride.trim();
        if (rankOverride && rankOverride.trim().length > 0) copy.rankName = rankOverride;
        return copy;
      }
      const fallbackRaw = admiralsData.find((a) => a.faction === fac)!;
      return {
        ...toAdmiralProfile(fallbackRaw),
        name,
        faction: fac,
        rankName: rankOverride || '中将',
        flagshipName: flagshipOverride || (fac === 'empire' ? '帝国战舰' : '同盟战舰'),
      };
    };

    // 2.5 加载 4EX 剧本全部真实双方现役舰队 + 完整 5 槽副官团（与全军官池双向绑定）
    for (const fs of fourExPkg.fleets) {
      const cmdOff = officerById.get(fs.commanderId);
      const adm = getOrCreateOfficerProfile(fs.commanderId, fs.commanderName, fs.faction, fs.flagshipName, cmdOff?.rankName);
      const validNodeId = sysMap.has(fs.nodeId) ? fs.nodeId : (fs.faction === 'empire' ? 56 : 14);
      const comp: LoreFleetComposition = {
        battleships: Math.max(0, fs.composition.battleships),
        cruisers: Math.max(0, fs.composition.cruisers),
        destroyers: Math.max(0, fs.composition.destroyers),
        carriers: Math.max(0, fs.composition.carriers),
        supplies: Math.max(0, fs.composition.supplies),
      };
      if (totalLoreShipsOf(comp) <= 0) continue;

      const fleetId = `sf_${this.nextFleetSeq++}`;
      const staffProfiles: AdmiralProfile[] = [];
      const staffIds = fs.staffIds || [];
      for (let i = 0; i < staffIds.length && staffProfiles.length < MAX_FLEET_STAFF_SLOTS; i++) {
        const sid = staffIds[i];
        if (sid === adm.id || staffProfiles.some((s) => s.id === sid)) continue;
        const stOff = officerById.get(sid);
        const stProfile = getOrCreateOfficerProfile(sid, fs.staffNames[i] || `幕僚#${sid}`, fs.faction, undefined, stOff?.rankName);
        staffProfiles.push(stProfile);
        if (stOff) {
          stOff.assignment = 'fleet_staff';
          stOff.assignedFleetId = fleetId;
          stOff.staffSlotIndex = staffProfiles.length - 1;
          stOff.nodeId = validNodeId;
        }
      }

      if (cmdOff) {
        cmdOff.assignment = 'fleet_commander';
        cmdOff.assignedFleetId = fleetId;
        cmdOff.staffSlotIndex = null;
        cmdOff.nodeId = validNodeId;
        if (adm.flagshipName) cmdOff.profile.flagshipName = adm.flagshipName;
      }

      this.fleets.push({
        id: fleetId,
        fleetNo: fs.fleetNo,
        name: fs.name,
        faction: fs.faction,
        admiral: adm,
        staff: staffProfiles,
        staffNames: staffProfiles.map((s) => s.name),
        composition: comp,
        currentNodeId: validNodeId,
        march: null,
        morale: 96,
        supply: 100,
        isPlayerCommanded: false,
        recoveryDays: 0,
      });
    }

    const spawnFleetForProfile = (
      adm: AdmiralProfile,
      fac: V2Faction,
      nodeId: number,
      scale: 'ensign' | 'commodore' | 'rear_admiral' | 'vice_admiral' | 'admiral',
      isPlayer: boolean,
    ) => {
      const comp = buildLoreCompositionForAdmiral(adm, scale);
      const fl: StrategicFleetV2 = {
        id: `sf_${this.nextFleetSeq++}`,
        name: scale === 'ensign' ? `${adm.name}巡逻分遣队` : `${adm.name}舰队`,
        faction: fac,
        admiral: { ...adm, stats: { ...adm.stats }, tags: [...adm.tags] },
        staff: [],
        staffNames: [],
        composition: comp,
        currentNodeId: nodeId,
        march: null,
        morale: 96,
        supply: 100,
        isPlayerCommanded: isPlayer,
        playerRoleInFleet: isPlayer ? 'commander' : undefined,
        recoveryDays: 0,
      };
      this.fleets.push(fl);
      const rec = officerById.get(adm.id);
      if (rec) {
        rec.assignment = 'fleet_commander';
        rec.assignedFleetId = fl.id;
        rec.staffSlotIndex = null;
        rec.nodeId = nodeId;
      }
      return fl;
    };

    const customRec = cfg.customOfficerId
      ? customOfficerState.officers.find((o) => o.id === cfg.customOfficerId) ?? null
      : null;

    const resolveRankIdx = (rankName: string, fallback: number): number => {
      if (rankName.includes('一级上将')) return 10;
      const f = RANK_LADDER.find((r) => r.name === rankName);
      return f ? f.idx : fallback;
    };

    // 3. 确定主角档案、真实剧本军衔、任职路径（独立司令 / 随军副官 / 驻地基层校尉）与主控舰队
    const defaultHistName = playerFaction === 'empire' ? sc.defaultEmpireAdmiral : sc.defaultAllianceAdmiral;
    const chosenHistId = !customRec ? (cfg.historicalAdmiralId ?? null) : null;
    const chosenHistName = cfg.historicalAdmiralName || defaultHistName;
    const chosenFourExOff = !customRec
      ? (
          (chosenHistId !== null ? fourExPkg.officers.find((o) => o.id === chosenHistId && o.faction === playerFaction) : null)
          ?? fourExPkg.officers.find((o) => o.name === chosenHistName && o.faction === playerFaction)
          ?? null
        )
      : null;

    let startRankIdx: number;
    if (customRec) {
      startRankIdx = isAcademy793 ? 1 : resolveRankIdx(customRec.startingRank, 1);
    } else if (isAcademy793) {
      startRankIdx = 1;
    } else if (chosenFourExOff) {
      startRankIdx = Math.max(1, Math.min(RANK_LADDER.length, chosenFourExOff.rankLevel));
    } else {
      startRankIdx = 9;
    }

    const isJuniorStart = startRankIdx < 7;
    const startRankEntry = RANK_LADDER[Math.max(0, Math.min(RANK_LADDER.length - 1, startRankIdx - 1))];
    const nextRankEntry = RANK_LADDER[Math.min(RANK_LADDER.length - 1, startRankIdx)];
    const displayRankName = (!customRec && !isAcademy793 && chosenFourExOff?.rankName)
      ? chosenFourExOff.rankName
      : startRankEntry.name;

    const playerOrigin: OfficerOriginId = customRec?.origin
      ?? (isJuniorStart
        ? (playerFaction === 'empire' ? 'imp_academy' : 'all_academy')
        : (playerFaction === 'empire' ? 'imp_military_family' : 'all_iserlohn_veteran'));
    let protagonistAdm: AdmiralProfile;
    let garrisonNodeId: number;
    let dutyRole: PlayerCareerSnapshot['dutyRole'] = 'commander';
    let servingFleetId: string | null = null;
    let superiorName: string | null = null;

    if (customRec) {
      const capId = playerFaction === 'empire' ? 56 : 14;
      const frontierId = playerFaction === 'empire' ? 48 : 9;
      garrisonNodeId = isJuniorStart
        ? (sysMap.get(frontierId)?.owner === playerFaction ? frontierId : capId)
        : capId;
      const pScale = startRankIdx < 7 ? 'ensign' : (startRankIdx === 7 ? 'commodore' : (startRankIdx >= 10 ? 'admiral' : 'vice_admiral'));
      const customProfile: AdmiralProfile = { ...customRec, rankName: startRankEntry.name, isCustom: true };
      const customOfficerRow: StrategicOfficerV2 = {
        id: customProfile.id,
        name: customProfile.name,
        faction: playerFaction,
        profile: customProfile,
        rankIndex: startRankIdx,
        rankName: startRankEntry.name,
        merits: startRankEntry.merits,
        nodeId: garrisonNodeId,
        assignment: 'garrison',
        assignedFleetId: null,
        staffSlotIndex: null,
        isPlayer: true,
        isCustom: true,
        status: 'active',
      };
      this.officers.unshift(customOfficerRow);
      officerById.set(customOfficerRow.id, customOfficerRow);
      if (isJuniorStart) {
        // 基层校尉不凭空获授战略大舰队：作为驻地执勤军官履任，晋升准将后正式建军！
        protagonistAdm = customProfile;
        dutyRole = 'garrison';
      } else {
        const pFl = spawnFleetForProfile(customProfile, playerFaction, garrisonNodeId, pScale, true);
        protagonistAdm = pFl.admiral;
        dutyRole = 'commander';
      }
    } else if (isAcademy793) {
      const juniorAdm = getOrCreateOfficerProfile(chosenFourExOff?.id, chosenHistName, playerFaction, undefined, startRankEntry.name);
      garrisonNodeId = playerFaction === 'empire' ? 48 : 9;
      protagonistAdm = juniorAdm;
      dutyRole = 'garrison';
      const offRec = officerById.get(protagonistAdm.id);
      if (offRec) {
        offRec.isPlayer = true;
        offRec.rankIndex = 1;
        offRec.rankName = startRankEntry.name;
        offRec.nodeId = garrisonNodeId;
        offRec.assignment = 'garrison';
        offRec.assignedFleetId = null;
      }
    } else {
      // 4EX 正统历史人物：精准按 ID 匹配（司令开局 / 随军副官开局 / 驻地校尉基层开局）
      const chosenAdm = getOrCreateOfficerProfile(
        chosenFourExOff?.id,
        chosenFourExOff?.name ?? chosenHistName,
        playerFaction,
        undefined,
        displayRankName,
      );
      const directFleet = this.fleets.find(
        (f) => f.faction === playerFaction && (f.admiral.id === chosenAdm.id || f.admiral.name === chosenAdm.name),
      );
      const staffFleet = !directFleet
        ? this.fleets.find((f) => f.faction === playerFaction && f.staff.some((s) => s.id === chosenAdm.id || s.name === chosenAdm.name))
        : undefined;

      const offRec = officerById.get(chosenAdm.id);
      if (offRec) offRec.isPlayer = true;

      if (directFleet) {
        directFleet.isPlayerCommanded = true;
        directFleet.playerRoleInFleet = 'commander';
        directFleet.admiral.rankName = displayRankName;
        protagonistAdm = directFleet.admiral;
        garrisonNodeId = directFleet.currentNodeId;
        dutyRole = 'commander';
      } else if (staffFleet) {
        // 实录副官开局（例：S01 杨威利/亚典波罗/波布兰任第2舰队副官、吉尔菲艾斯任莱因哈特副官）：
        // 保留原长官与完整 5 副官编制，主角作为真实副官随军参与会战、可向司令献策并指挥分遣队，攒功升准将后独立成军！
        staffFleet.isPlayerCommanded = false;
        staffFleet.playerRoleInFleet = 'staff';
        protagonistAdm = staffFleet.staff.find((s) => s.id === chosenAdm.id) ?? chosenAdm;
        protagonistAdm.rankName = displayRankName;
        garrisonNodeId = staffFleet.currentNodeId;
        dutyRole = 'staff';
        servingFleetId = staffFleet.id;
        superiorName = staffFleet.admiral.name;
      } else {
        const targetNode = (chosenFourExOff && sysMap.has(chosenFourExOff.nodeId))
          ? chosenFourExOff.nodeId
          : (playerFaction === 'empire' ? 56 : 14);
        if (isJuniorStart) {
          protagonistAdm = chosenAdm;
          garrisonNodeId = targetNode;
          dutyRole = 'garrison';
        } else {
          const pScale = startRankIdx === 7 ? 'commodore' : (startRankIdx >= 10 ? 'admiral' : 'vice_admiral');
          const pFl = spawnFleetForProfile(chosenAdm, playerFaction, targetNode, pScale, true);
          protagonistAdm = pFl.admiral;
          garrisonNodeId = targetNode;
          dutyRole = 'commander';
        }
      }
    }

    // D7 多自建人物同局共存：全部加入在籍军官池（准将以上独立带队，校尉以下可在副官池被任命！）
    if (cfg.includeCustomRoster !== false && customOfficerState.officers.length > 0) {
      const others = customOfficerState.officers.filter((o) => o.id !== customRec?.id).slice(0, 10);
      others.forEach((o, idx) => {
        const homeNode = o.faction === 'empire' ? [56, 49, 41, 48][idx % 4] : [14, 9, 6, 10][idx % 4];
        const oRankIdx = resolveRankIdx(o.startingRank, 7);
        const coProfile: AdmiralProfile = { ...o, isCustom: true };
        const coRec: StrategicOfficerV2 = {
          id: coProfile.id,
          name: coProfile.name,
          faction: o.faction,
          profile: coProfile,
          rankIndex: oRankIdx,
          rankName: o.startingRank,
          merits: RANK_LADDER[Math.max(0, Math.min(RANK_LADDER.length - 1, oRankIdx - 1))].merits,
          nodeId: homeNode,
          assignment: 'garrison',
          assignedFleetId: null,
          staffSlotIndex: null,
          isPlayer: false,
          isCustom: true,
          status: 'active',
        };
        if (!officerById.has(coRec.id)) {
          this.officers.push(coRec);
          officerById.set(coRec.id, coRec);
        }
        if (oRankIdx >= 7) {
          spawnFleetForProfile(coProfile, o.faction, homeNode, oRankIdx >= 10 ? 'vice_admiral' : 'commodore', false);
        }
      });
    }

    // 高运营或边陲出身给予额外行动力加成提示
    this.maxAp = protagonistAdm.stats.operations >= 85 ? 4 : 3;
    this.ap = this.maxAp;

    this.career = {
      admiral: protagonistAdm,
      origin: playerOrigin,
      rankIndex: startRankEntry.idx,
      rankName: displayRankName,
      merits: (() => {
        if (customRec || isAcademy793 || !chosenFourExOff) return startRankEntry.merits;
        const span = Math.max(0, nextRankEntry.merits - startRankEntry.merits);
        if (span <= 0) return startRankEntry.merits;
        // 4EX 原作功勋量纲高达数十万，按当前军衔区间平滑映射至 0~45% 进度，避免打完一场就跨 4 级直升元帅！
        const frac = Math.min(0.45, ((chosenFourExOff.merits % 10000) / 10000) * 0.45);
        return Math.round(startRankEntry.merits + span * frac);
      })(),
      nextRankMerits: nextRankEntry.merits,
      garrisonNodeId,
      isWoundedOrDemoted: false,
      woundedMonthsLeft: 0,
      demotionCount: 0,
      recommendations: 0,
      learnedSkills: [],
      ensignMissionsCompleted: 0,
      canCommandMainFleet: startRankEntry.idx >= 7,
      dutyRole,
      servingFleetId,
      superiorName,
    };

    // 初始化真实阶层社交网络（直属上司 + 驻地基层同僚 + 原著高层名将 + 同阵营自建角色）
    this.initOfficerRelations(cfg.includeCustomRoster !== false);

    // 仅在己方宜居驻地星系自动推送首月突发急报（开局正处敌占或前线对峙星系时不强弹）
    const garSys = this.getSystem(garrisonNodeId);
    if (garSys && garSys.owner === playerFaction && !this.isNodeContested(garrisonNodeId)) {
      this.triggerGarrisonIncident(garrisonNodeId);
    }

    // 初始化国家预备舰库、造船队列、设施建设队列、作战计划与战史编年
    this.reservePool = {
      empire: buildInitialReservePool('empire'),
      alliance: buildInitialReservePool('alliance'),
    };
    this.shipbuildOrders = [];
    this.facilityOrders = [];
    this.operationPlans = [];
    this.warChronicle = [{
      id: 'wc_init',
      dateLabel: this.getDateLabel(),
      headline: `${sc.name} · 银河战局揭幕`,
      commentary: `宇宙历 ${this.year} 年 ${this.month} 月，${sc.briefing} 历史学家指出，此刻尚无人知晓这一节点将如何改写银河两大阵营的命运走向。`,
      kind: 'doctrine',
      source: 'rule',
    }];
    this.monthlyDoctrine = { empire: null, alliance: null };
    this.taxPolicy = { empire: 'normal', alliance: 'normal' };
    this.monthlyShipbuildUsed = { empire: 0, alliance: 0 };

    this.recomputeSupplyNetwork();
    // 为 T1/T2 基层尉校生成首月直属长官军令，并异步推演双阵营月度战役总方针
    this.generateMonthlyDirective();
    void this.refreshMonthlyCampaignDoctrine('empire');
    void this.refreshMonthlyCampaignDoctrine('alliance');

    const auth = this.getAuthorityProfile();
    const myFleetCount = this.fleets.filter((f) => f.faction === playerFaction).length;
    const contestedNames = this.getContestedNodeIds()
      .filter((nid) => this.getNodeIntelLevel(nid) === 'full' || this.getNodeIntelLevel(nid) === 'radar')
      .map((nid) => this.getSystem(nid)?.name)
      .filter(Boolean);
    this.logChronicle(
      `【${sc.name}】开启（本阵营现役 ${myFleetCount} 支主力舰队 · 敌腹地处于战略战争迷雾中）。你以「${auth.officeTitle}」【${this.career.admiral.name} · ${this.career.rankName}】履任于「${garSys?.name ?? '首都'}」，本月拥有 ${this.ap} 点行动点。`,
      'info',
    );
    if (contestedNames.length > 0) {
      const frontlineNodeId = this.getContestedNodeIds().find((nid) => this.isPlayerPresentAtNode(nid));
      if (frontlineNodeId !== undefined) {
        const pf = this.getPlayerPresentFleetAtNode(frontlineNodeId);
        const fSysName = this.getSystem(frontlineNodeId)?.name ?? contestedNames[0];
        const isStaffHere = this.career.dutyRole === 'staff' && pf?.id === this.career.servingFleetId;
        this.logChronicle(
          isStaffHere
            ? `⚔ 随军接敌急报：你随属的「${pf?.name ?? '主力舰队'}」已在「${fSysName}」与敌军主力正面遭遇！战火一触即发，须即刻随军迎战或启用快速演算。`
            : `⚔ 正面接敌急报：你亲率的「${pf?.name ?? '主力舰队'}」已在「${fSysName}」与敌军主力狭路相逢！双方已进入射程，请即刻裁定迎战、快速演算或战略撤退。`,
          'battle',
        );
        // 4EX 正统流程：开局本人/直辖或随军舰队正身处交战星域时，直接弹出强制遭遇战指挥台（允许首月暂先检视星图，推演启动即强制交战！）
        this.triggerEncounter(frontlineNodeId, playerFaction, { deferrable: true, silentLog: true });
      } else if (auth.canEngageRemoteEncounter) {
        this.logChronicle(
          `📡 统帅部前线急电：双方主力已在「${contestedNames.join('、')}」正面接敌！启动实时推演即刻全面开火，你可越级亲临 3D 指挥或委任前线提督自主迎战。`,
          'battle',
        );
      } else {
        this.logChronicle(
          `📡 银河战讯：前线「${contestedNames.join('、')}」正爆发主力对峙。你当前任「${auth.officeTitle}」，请立足驻地执勤与军令历练，前线会战将由主力提督自主展开。`,
          'battle',
        );
      }
    }
  }

  private initOfficerRelations(includeCustomRoster: boolean): void {
    const keyNames = this.playerFaction === 'empire'
      ? ['莱因哈特', '吉尔菲艾斯', '米达麦亚', '罗严塔尔', '缪拉', '毕典菲尔特', '奥贝斯坦', '梅尔卡兹', '法伦海特', '布朗胥百克']
      : ['杨威利', '比克古', '亚典波罗', '伍兰夫', '菲列特利加', '敏兹', '先寇布', '卡介伦', '波布兰', '特留尼西特'];

    const seen = new Set<number>([this.career.admiral.id]);
    const list: OfficerRelationV2[] = [];

    const inferCampLabel = (adm: AdmiralProfile): string => {
      for (const t of adm.tags) {
        const meta = TAG_META_MAP[t];
        if (meta && meta.category === 'political') return meta.label;
      }
      return adm.faction === 'empire' ? '帝国军务派' : '同盟实干派';
    };

    const calcInitAffinity = (adm: AdmiralProfile): number => {
      const compDiff = Math.abs((adm.compatibility ?? 50) - (this.career.admiral.compatibility ?? 50));
      let base = Math.round(30 + Math.max(0, 20 - compDiff * 0.42));
      const og = this.career.origin;
      if (og === 'noble' || og === 'imp_noble') {
        if (adm.tags.includes('aristocrat') || adm.tags.includes('royalist')) base += 12;
        if (adm.tags.includes('reformer') || adm.tags.includes('democrat')) base -= 8;
      } else if (og === 'academy' || og === 'imp_academy' || og === 'all_academy') {
        if (adm.tags.includes('tactician') || adm.tags.includes('strategist')) base += 10;
      } else if (og === 'military_family' || og === 'imp_military_family') {
        if (adm.tags.includes('militarist') || adm.tags.includes('righteous')) base += 10;
      } else if (og === 'frontier' || og === 'imp_knight' || og === 'all_el_facil') {
        if (adm.tags.includes('administrator') || adm.tags.includes('democrat') || adm.tags.includes('reformer')) base += 10;
      } else if (og === 'imp_guard') {
        if (adm.tags.includes('royalist') || adm.tags.includes('counter_defense') || adm.tags.includes('righteous')) base += 12;
      } else if (og === 'imp_fezzan_envoy' || og === 'all_fezzan_merchant') {
        if (adm.tags.includes('intel_focus') || adm.tags.includes('realist') || adm.tags.includes('diplomat') || adm.tags.includes('logistics_focus')) base += 10;
      } else if (og === 'all_rosen_ritter') {
        if (adm.name === '先寇布' || adm.tags.includes('frontal_assault') || adm.tags.includes('aggressive') || adm.tags.includes('mobile_raid')) base += 15;
      } else if (og === 'all_heinessen_civic') {
        if (adm.tags.includes('politician') || adm.tags.includes('diplomat') || adm.tags.includes('high_eq') || adm.tags.includes('democrat')) base += 12;
      } else if (og === 'all_iserlohn_veteran') {
        if (adm.tags.includes('righteous') || adm.tags.includes('counter_defense') || adm.name === '比克古' || adm.name === '伍兰夫') base += 12;
      }
      return Math.max(15, Math.min(48, base));
    };

    // 1. 优先纳入玩家「直属上司」（随军舰队司令，或驻地高 2~5 阶的带队/防卫长官），保证基层开局有真实的直属汇报与引荐渠道！
    let superiorProfile: AdmiralProfile | null = null;
    let superiorNodeId = this.career.garrisonNodeId;
    if (this.career.dutyRole === 'staff' && this.career.servingFleetId) {
      const sf = this.fleets.find((f) => f.id === this.career.servingFleetId);
      if (sf && !seen.has(sf.admiral.id)) {
        superiorProfile = sf.admiral;
        superiorNodeId = sf.currentNodeId;
      }
    } else if (this.career.rankIndex < 7) {
      const localBoss = this.officers
        .filter((o) =>
          o.faction === this.playerFaction
          && !seen.has(o.id)
          && o.rankIndex >= Math.max(3, this.career.rankIndex + 2)
          && o.rankIndex <= 8,
        )
        .sort((a, b) =>
          (a.nodeId === this.career.garrisonNodeId ? 0 : 1) - (b.nodeId === this.career.garrisonNodeId ? 0 : 1)
          || Math.abs(a.rankIndex - (this.career.rankIndex + 3)) - Math.abs(b.rankIndex - (this.career.rankIndex + 3)),
        )[0];
      if (localBoss) {
        superiorProfile = localBoss.profile;
        superiorNodeId = localBoss.nodeId;
        this.career.superiorName = localBoss.name;
      }
    }
    if (superiorProfile && !seen.has(superiorProfile.id)) {
      seen.add(superiorProfile.id);
      this.unlockedSocialIds.add(superiorProfile.id);
      list.push({
        admiral: superiorProfile,
        affinity: Math.max(38, calcInitAffinity(superiorProfile) + 6),
        stationNodeId: superiorNodeId,
        campLabel: '直属长官',
        teachableSkillId: findTeachableSkillForAdmiral(superiorProfile.name),
        hasRecommended: false,
        interactedThisMonth: false,
        lastQuote: '「既已分派至我麾下执勤，便踏实办差；遇到疑难可随时前来官邸述职。」',
        isDirectSuperior: true,
        isLocalPeer: true,
      });
    }

    // 2. 纳入 4 位真实 4EX 驻地同袍/校尉军官（阶位接近，少尉开局可自由结交切磋！）
    if (this.career.rankIndex < 7) {
      const peers = this.officers
        .filter((o) =>
          o.faction === this.playerFaction
          && !seen.has(o.id)
          && o.rankIndex <= Math.max(5, this.career.rankIndex + 2),
        )
        .sort((a, b) =>
          (a.nodeId === this.career.garrisonNodeId ? 0 : 1) - (b.nodeId === this.career.garrisonNodeId ? 0 : 1)
          || Math.abs(a.rankIndex - this.career.rankIndex) - Math.abs(b.rankIndex - this.career.rankIndex),
        )
        .slice(0, 4);
      for (const peer of peers) {
        seen.add(peer.id);
        list.push({
          admiral: peer.profile,
          affinity: Math.max(32, calcInitAffinity(peer.profile) + 4),
          stationNodeId: peer.nodeId,
          campLabel: peer.nodeId === this.career.garrisonNodeId ? '同驻地同僚' : '基层同袍',
          teachableSkillId: findTeachableSkillForAdmiral(peer.name),
          hasRecommended: false,
          interactedThisMonth: false,
          lastQuote: '「同为军中少壮同袍，得空不妨来官邸喝杯茶，交流下前线战讯与治军心得。」',
          isLocalPeer: true,
        });
      }
    }

    // 3. 纳入本阵营 10 位核心名将（保持完整银河名将名录，但对基层军官严格套用阶层门禁与引荐链！）
    for (const nm of keyNames) {
      const liveOff = this.officers.find((o) => o.faction === this.playerFaction && o.name === nm);
      const found = liveOff ? liveOff.profile : findAdmiralProfileByName(nm);
      if (!found || seen.has(found.id)) continue;
      seen.add(found.id);
      const fleetHere = this.fleets.find((f) => f.admiral.id === found.id || f.admiral.name === found.name);
      const stationNodeId = fleetHere?.currentNodeId ?? liveOff?.nodeId ?? (this.playerFaction === 'empire' ? 56 : 14);
      list.push({
        admiral: found,
        affinity: calcInitAffinity(found),
        stationNodeId,
        campLabel: inferCampLabel(found),
        teachableSkillId: findTeachableSkillForAdmiral(found.name),
        hasRecommended: false,
        interactedThisMonth: false,
        lastQuote: '尚未登门拜访；符合阶层条件或获引荐后可消耗 1 AP 拜会交流。',
      });
    }

    // 4. 自建人物库中同阵营其他角色作为同僚加入人脉圈（默认可互访）
    if (includeCustomRoster) {
      for (const co of customOfficerState.officers) {
        if (co.faction !== this.playerFaction || seen.has(co.id)) continue;
        seen.add(co.id);
        this.unlockedSocialIds.add(co.id);
        list.push({
          admiral: co,
          affinity: 46,
          stationNodeId: this.career.garrisonNodeId,
          campLabel: '自建同僚',
          teachableSkillId: null,
          hasRecommended: false,
          interactedThisMonth: false,
          lastQuote: co.bio || '同窗同僚，可随时密谈切磋。',
          isLocalPeer: true,
        });
      }
    }

    // 5. 若主角有特定出身（如蔷薇骑士团 → 先寇布，贵族门阀 → 1 位同派系前辈），给予 1 条合乎设定的初始引荐人脉（绝非元帅）
    const og = this.career.origin;
    if (og === 'all_rosen_ritter') {
      const sk = list.find((r) => r.admiral.name === '先寇布');
      if (sk) this.unlockedSocialIds.add(sk.admiral.id);
    } else if (og === 'all_academy' || og === 'all_el_facil') {
      const c = list.find((r) => r.admiral.name === '卡介伦' || r.admiral.name === '亚典波罗');
      if (c) this.unlockedSocialIds.add(c.admiral.id);
    } else if (og === 'imp_academy' || og === 'imp_knight') {
      const m = list.find((r) => r.admiral.name === '缪拉' || r.admiral.name === '吉尔菲艾斯');
      if (m) this.unlockedSocialIds.add(m.admiral.id);
    }

    this.relations = list;
  }

  /** 将已习得的专属特技属性同步到主角所在舰队（司令位或副官位均实时生效！） */
  private syncProtagonistStatsToFleet(): void {
    const effectiveStats = applyLearnedSkillBonuses(this.career.admiral.stats, this.career.learnedSkills);
    const pFl = this.fleets.find((f) => f.isPlayerCommanded && f.admiral.id === this.career.admiral.id);
    if (pFl) {
      pFl.admiral.stats = { ...effectiveStats };
      pFl.admiral.rankName = this.career.rankName;
    }
    if (this.career.dutyRole === 'staff' && this.career.servingFleetId) {
      const sFl = this.fleets.find((f) => f.id === this.career.servingFleetId);
      const st = sFl?.staff.find((s) => s.id === this.career.admiral.id);
      if (st) {
        st.stats = { ...effectiveStats };
        st.rankName = this.career.rankName;
      }
    }
    const offRec = this.officers.find((o) => o.id === this.career.admiral.id);
    if (offRec) {
      offRec.profile.stats = { ...effectiveStats };
      offRec.rankIndex = this.career.rankIndex;
      offRec.rankName = this.career.rankName;
      offRec.merits = this.career.merits;
    }
  }

  // ════════════════════════════════════════════════════════════
  // 4EX 正统「1 司令 × 最多 5 副官」幕僚编成与任免 API
  // ════════════════════════════════════════════════════════════

  /** 获取任意舰队的副官协同与七维有效战力报告 */
  public getFleetStaffReport(fleetId: string): FleetEffectiveReport | null {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl) return null;
    return computeFleetEffectiveReport(fl.admiral, fl.staff);
  }

  // ════════════════════════════════════════════════════════════
  // 四阶官职分权、战略战争迷雾与阶层社交统一查询接口
  // ════════════════════════════════════════════════════════════

  /** 获取主角当前官职与四阶权限画像（T1 基层尉官 / T2 舰队幕僚 / T3 独立提督 / T4 军政最高层） */
  public getAuthorityProfile(): AuthorityProfile {
    const garSys = this.getSystem(this.career.garrisonNodeId);
    return resolveAuthorityProfile(this.career, {
      year: this.year,
      garrisonKind: garSys?.kind,
    });
  }

  /** 获取全 59 星系的三级战略情报可见度映射 */
  public getStrategicIntelMap(): Record<number, StrategicIntelLevel> {
    return computeStrategicIntelMap({
      systems: this.systems,
      fleets: this.fleets,
      playerFaction: this.playerFaction,
      fezzanIntelMonths: this.fezzan.intelRevealedMonths ?? 0,
      reconNodes: this.reconRevealedNodes,
    });
  }

  public getNodeIntelLevel(nodeId: number): StrategicIntelLevel {
    return this.getStrategicIntelMap()[nodeId] ?? 'fog';
  }

  /** 判断某支舰队在 3D 星图与右侧情报面板上是否对玩家可见（严格执行战略战争迷雾！） */
  public isFleetVisibleToPlayer(fl: StrategicFleetV2): boolean {
    if (fl.faction === this.playerFaction) return true;
    const intel = this.getStrategicIntelMap();
    if (fl.march) {
      return intel[fl.march.fromNodeId] === 'full' || intel[fl.march.toNodeId] === 'full';
    }
    return intel[fl.currentNodeId] === 'full';
  }

  /** 获取主角当前直接所属或统率的舰队（T3=本人舰队，T2随军=所属长官舰队，T1=null） */
  public getPlayerDirectFleet(): StrategicFleetV2 | null {
    const own = this.fleets.find(
      (f) => f.faction === this.playerFaction && f.admiral.id === this.career.admiral.id,
    );
    if (own) return own;
    if (this.career.dutyRole === 'staff' && this.career.servingFleetId) {
      return this.fleets.find((f) => f.id === this.career.servingFleetId) ?? null;
    }
    return null;
  }

  /** 判断玩家当前官职是否有权直接指挥/调动指定舰队 */
  public canPlayerControlFleet(fleetId: string): boolean {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl || fl.faction !== this.playerFaction) return false;
    const auth = this.getAuthorityProfile();
    if (auth.canCommandAllFleets) return true;
    if (auth.canCommandOwnFleet && fl.admiral.id === this.career.admiral.id) return true;
    return false;
  }

  /** 获取玩家当前职权下可直接下达出征命令的舰队列表（T1/T2为空，T3仅本人1队，T4为全阵营！） */
  public getControllableFleets(): StrategicFleetV2[] {
    return this.fleets.filter((f) => this.canPlayerControlFleet(f.id));
  }

  /** 判断玩家当前是否有权治理指定星系（T4全境 / T3驻地及本队停泊星系 / T1-T2仅限当前驻地星系） */
  public canPlayerGovernNode(nodeId: number): boolean {
    const sys = this.getSystem(nodeId);
    if (!sys || sys.owner !== this.playerFaction || sys.kind === 'empty') return false;
    const auth = this.getAuthorityProfile();
    if (auth.canGovernAnySystem) return true;
    if (nodeId === this.career.garrisonNodeId) return true;
    const direct = this.getPlayerDirectFleet();
    if (direct && !direct.march && direct.currentNodeId === nodeId) return true;
    return false;
  }

  /** 获取玩家本人亲率或随军参战、且正驻留于指定星系的舰队 */
  public getPlayerPresentFleetAtNode(nodeId: number): StrategicFleetV2 | null {
    const fls = this.getFleetsAtNode(nodeId);
    return fls.find(
      (f) => f.faction === this.playerFaction && (
        f.admiral.id === this.career.admiral.id
        || (this.career.dutyRole === 'staff' && f.id === this.career.servingFleetId)
      ),
    ) ?? null;
  }

  /** 判断玩家本人（直辖舰队司令或随军幕僚）是否正身处该交战星系（满足即强制参战！） */
  public isPlayerPresentAtNode(nodeId: number): boolean {
    if (!this.isNodeContested(nodeId)) return false;
    return this.getPlayerPresentFleetAtNode(nodeId) !== null;
  }

  /** 判断玩家当前是否有权对指定星系的遭遇战作出指挥裁决（本人在场强制参战，或 T4 最高统帅远程急电） */
  public canPlayerEngageNode(nodeId: number): boolean {
    if (!this.isNodeContested(nodeId)) return false;
    if (this.isPlayerPresentAtNode(nodeId)) return true;
    const auth = this.getAuthorityProfile();
    return auth.canEngageRemoteEncounter;
  }

  /** 为撤退舰队寻找最合理的己方安全后撤星系（优先直接邻接己方非交战星系，其次 BFS 最近己方星系） */
  public findRetreatTargetNode(nodeId: number, faction: V2Faction): StarSystemV2 | null {
    const origin = this.getSystem(nodeId);
    if (!origin) return null;
    // 1) 优先直连己方非交战星系
    for (const cid of origin.connections) {
      const s = this.getSystem(cid);
      if (s && s.owner === faction && !this.isNodeContested(s.id)) return s;
    }
    // 2) 次选直连己方星系（即使邻近也有小规模接敌）
    for (const cid of origin.connections) {
      const s = this.getSystem(cid);
      if (s && s.owner === faction) return s;
    }
    // 3) BFS 寻路到最近己方非交战星系（防止孤立败军卡死在敌占区）
    const visited = new Set<number>([nodeId]);
    const queue: number[] = [nodeId];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const cur = this.getSystem(curId);
      if (!cur) continue;
      for (const nid of cur.connections) {
        if (visited.has(nid)) continue;
        visited.add(nid);
        const ns = this.getSystem(nid);
        if (!ns) continue;
        if (ns.owner === faction && !this.isNodeContested(ns.id)) return ns;
        queue.push(nid);
      }
    }
    return null;
  }

  /** 评估玩家对指定人脉对象的阶层门禁状态 */
  public getSocialAccess(admiralId: number): SocialAccessDecision {
    const rel = this.relations.find((r) => r.admiral.id === admiralId);
    if (!rel) {
      return { accessible: false, reason: '未在人脉名录中。', tag: 'locked', rankGap: 99 };
    }
    return evaluateSocialAccess({
      career: this.career,
      authority: this.getAuthorityProfile(),
      relation: rel,
      unlockedIds: this.unlockedSocialIds,
    });
  }

  /** 为 T1/T2 基层尉校生成当月直属上司军令（明确当月目标，绝不越权且有扎实成就感！） */
  public generateMonthlyDirective(): SuperiorDirectiveV2 | null {
    const auth = this.getAuthorityProfile();
    if (auth.tier >= 3) {
      this.activeDirective = null;
      return null;
    }
    const gar = this.getSystem(this.career.garrisonNodeId);
    const bossRel = this.relations.find((r) => r.isDirectSuperior);
    const issuerName = bossRel?.admiral.name ?? this.career.superiorName ?? (this.playerFaction === 'empire' ? '驻地防卫长官' : '星域防卫司令');
    const issuerRank = bossRel?.admiral.rankName ?? '准将';
    const garName = gar?.name ?? '驻地星系';

    // 寻找 1 个前线可侦察的敌/中立星系
    const intel = this.getStrategicIntelMap();
    const borderEnemy = this.systems.find(
      (s) => s.owner !== this.playerFaction && s.owner !== 'neutral' && intel[s.id] === 'radar',
    );

    const roll = (this.year * 13 + this.month * 7 + this.career.ensignMissionsCompleted) % 4;
    if (gar && gar.security < 72 && roll === 0) {
      this.activeDirective = {
        id: `dir_${this.year}_${this.month}_sec`,
        title: `肃清「${garName}」外轨治安与走私`,
        issuerName,
        issuerRank,
        kind: 'security_patrol',
        targetNodeId: gar.id,
        targetNodeName: garName,
        description: `近期「${garName}」商路治安吃紧（当前 ${gar.security}），限本月率巡逻组执行 1 次治安巡逻执勤。`,
        rewardMerits: 90,
        completed: false,
      };
    } else if (borderEnemy && roll === 1) {
      this.activeDirective = {
        id: `dir_${this.year}_${this.month}_recon`,
        title: `侦察前线「${borderEnemy.name}」敌军动向`,
        issuerName,
        issuerRank,
        kind: 'recon_border',
        targetNodeId: borderEnemy.id,
        targetNodeName: borderEnemy.name,
        description: `前线雷达监测到「${borderEnemy.name}」方向异常信号，命你本月开展 1 次「情报工作」摸清敌军编制。`,
        rewardMerits: 110,
        completed: false,
      };
    } else if (roll === 2) {
      this.activeDirective = {
        id: `dir_${this.year}_${this.month}_combat`,
        title: `率哨戒分队清剿「${garName}」外轨海盗`,
        issuerName,
        issuerRank,
        kind: 'combat_patrol',
        targetNodeId: gar?.id ?? this.career.garrisonNodeId,
        targetNodeName: garName,
        description: `外轨航道出现武装海盗袭扰商船，命你亲率哨戒分队出击清剿（直连 3D 实战）。`,
        rewardMerits: 130,
        completed: false,
      };
    } else {
      this.activeDirective = {
        id: `dir_${this.year}_${this.month}_flank`,
        title: `随主力舰队执行侧翼警戒护航实战`,
        issuerName,
        issuerRank,
        kind: 'flank_escort',
        targetNodeId: gar?.id ?? this.career.garrisonNodeId,
        targetNodeName: garName,
        description: `前线巡弋编队急需基层军官带队掩护侧翼，完成 1 次随军侧翼实战即可获长官额外记功。`,
        rewardMerits: 150,
        completed: false,
      };
    }
    return this.activeDirective;
  }

  private checkCompleteDirective(kind: SuperiorDirectiveV2['kind'], nodeId?: number): void {
    const dir = this.activeDirective;
    if (!dir || dir.completed || dir.kind !== kind) return;
    if (nodeId !== undefined && kind === 'recon_border' && dir.targetNodeId !== nodeId) return;
    dir.completed = true;
    this.awardMerits(dir.rewardMerits);
    const boss = this.relations.find((r) => r.isDirectSuperior);
    if (boss) {
      boss.affinity = Math.min(100, boss.affinity + 8);
      void this.recordAsyncDialogueReaction(boss.admiral, boss.affinity, 'directive_review', `圆满完成月度军令「${dir.title}」`);
    }
    this.logChronicle(
      `★ 【军令达成】圆满完成「${dir.title}」，${dir.issuerName}通令嘉奖（额外功勋 +${dir.rewardMerits}，上司好感 +8）！`,
      'victory',
    );
  }

  /** 4EX 正统「情报工作」（1 AP）：对前线雷达/迷雾星系展开侦察渗透，3 个月内完全揭示其敌军编制与指标！ */
  public runReconIntelligence(targetNodeId: number): { ok: boolean; message: string } {
    if (this.pendingEncounter) return { ok: false, message: '战区有未决遭遇战，请先处置！' };
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）已耗尽。' };
    const sys = this.getSystem(targetNodeId);
    if (!sys) return { ok: false, message: '目标星系不存在。' };
    if (sys.owner === this.playerFaction) return { ok: false, message: '己方星系情报本就透明，无需重复侦察。' };

    const intel = this.getStrategicIntelMap();
    const curLevel = intel[targetNodeId];
    // 仅允许侦察前线 1 跳（radar）或距离前线 1 跳以内（2 跳深侦）的目标，不可无视地理凭空透视宇宙另一端
    const isNearRadar = curLevel === 'radar' || sys.connections.some((cid) => intel[cid] === 'radar' || intel[cid] === 'full');
    if (!isNearRadar && curLevel === 'fog') {
      return { ok: false, message: '该星系距我方前沿过远，请先侦察前线邻接星系或经由费沙情报网渗透！' };
    }

    this.ap -= 1;
    this.reconRevealedNodes[targetNodeId] = 3;
    const intelGain = this.career.admiral.stats.intelligence < 95 ? 1 : 0;
    if (intelGain > 0) {
      this.career.admiral.stats.intelligence += intelGain;
      this.syncProtagonistStatsToFleet();
    }
    this.awardMerits(65);
    this.checkCompleteDirective('recon_border', targetNodeId);

    const enemyFls = this.getFleetsAtNode(targetNodeId).filter((f) => f.faction !== this.playerFaction);
    const totalEnemyShips = enemyFls.reduce((sum, f) => sum + totalLoreShipsOf(f.composition), 0);
    const report = enemyFls.length > 0
      ? `发现敌军 ${enemyFls.length} 支舰队（共 ${totalEnemyShips.toLocaleString()} 艘 · 主帅：${enemyFls.map((f) => f.admiral.name).join('、')}）！`
      : '确认该星系当前无敌方主力舰队驻防。';
    const msg = `🔍 【情报工作成功 · 3个月有效】已摸清「${sys.name}」虚实：${report}（功勋 +65${intelGain ? ' · 情报 +1' : ''}）`;
    this.logChronicle(msg, 'politics');
    return { ok: true, message: msg };
  }

  /** T1 基层尉官 → T2 舰队幕僚调任申请（1 AP）：达到 260 功勋、上尉或持 1 封举荐信即可调入主力名将麾下任副官！ */
  public applyForStaffTransfer(targetFleetId: string): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (!auth.canApplyStaffTransfer) return { ok: false, message: '当前官职无需申请基层调任。' };
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）不足。' };
    const eligible = this.career.merits >= 260 || this.career.recommendations >= 1 || this.career.rankIndex >= 3;
    if (!eligible) {
      return { ok: false, message: '资历尚浅：需累计功勋 ≥ 260、晋升上尉，或持 1 封上司举荐信方可申请调任主力舰队幕僚！' };
    }
    const fl = this.fleets.find((f) => f.id === targetFleetId && f.faction === this.playerFaction && !f.march);
    if (!fl) return { ok: false, message: '未找到停泊中的目标己方主力舰队。' };
    if (fl.staff.some((s) => s.id === this.career.admiral.id)) {
      return { ok: false, message: '你已在该舰队幕僚团中任职。' };
    }

    // 若该舰队 5 副官已满，调离最后 1 名非主角副官腾出空位
    if (fl.staff.length >= MAX_FLEET_STAFF_SLOTS) {
      const displaced = fl.staff.pop();
      if (displaced) {
        const dOff = this.officers.find((o) => o.id === displaced.id);
        if (dOff) {
          dOff.assignment = 'garrison';
          dOff.assignedFleetId = null;
          dOff.staffSlotIndex = null;
          dOff.nodeId = fl.currentNodeId;
        }
      }
    }

    const meCopy: AdmiralProfile = {
      ...this.career.admiral,
      stats: { ...this.career.admiral.stats },
      tags: [...this.career.admiral.tags],
    };
    fl.staff.push(meCopy);
    fl.staffNames = fl.staff.map((s) => s.name);
    fl.playerRoleInFleet = 'staff';

    const meOff = this.officers.find((o) => o.id === this.career.admiral.id);
    if (meOff) {
      meOff.assignment = 'fleet_staff';
      meOff.assignedFleetId = fl.id;
      meOff.staffSlotIndex = fl.staff.length - 1;
      meOff.nodeId = fl.currentNodeId;
    }

    this.career.dutyRole = 'staff';
    this.career.servingFleetId = fl.id;
    this.career.superiorName = fl.admiral.name;
    this.career.garrisonNodeId = fl.currentNodeId;
    this.unlockedSocialIds.add(fl.admiral.id);
    // 将新长官更新/加入人脉圈并标为直属长官
    for (const r of this.relations) r.isDirectSuperior = false;
    const bossRel = this.relations.find((r) => r.admiral.id === fl.admiral.id);
    if (bossRel) {
      bossRel.isDirectSuperior = true;
      bossRel.affinity = Math.min(100, bossRel.affinity + 10);
    } else {
      this.relations.unshift({
        admiral: fl.admiral,
        affinity: 48,
        stationNodeId: fl.currentNodeId,
        campLabel: '直属司令',
        teachableSkillId: findTeachableSkillForAdmiral(fl.admiral.name),
        hasRecommended: false,
        interactedThisMonth: false,
        lastQuote: '「欢迎调入本舰队幕僚团。接下来就随我一同奔赴前线吧！」',
        isDirectSuperior: true,
        isLocalPeer: true,
      });
    }

    this.ap -= 1;
    this.awardMerits(120);
    this.generateMonthlyDirective();
    const msg = `★★★ 【人事调令】你正式调任「${fl.name}」（司令：${fl.admiral.name}）参谋副官！晋入 T2 舰队幕僚序列，已解锁向长官献策与随军参战权！`;
    this.logChronicle(msg, 'victory');
    return { ok: true, message: msg };
  }

  /** T2 舰队幕僚：向所属 AI 舰队司令献策进军/转进目标（1 AP） */
  public proposeToSuperior(targetNodeId: number): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (!auth.canProposeToSuperior || !this.career.servingFleetId) {
      return { ok: false, message: '仅现役舰队参谋副官可向直属司令献策。' };
    }
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）不足。' };
    const fl = this.fleets.find((f) => f.id === this.career.servingFleetId);
    if (!fl) return { ok: false, message: '所属舰队不存在。' };
    const targetSys = this.getSystem(targetNodeId);
    if (!targetSys) return { ok: false, message: '目标星系不存在。' };

    const bossRel = this.relations.find((r) => r.admiral.id === fl.admiral.id);
    const aff = bossRel?.affinity ?? 45;
    const score = aff * 0.6 + this.career.admiral.stats.tactics * 0.45 + this.career.rankIndex * 3;
    this.ap -= 1;
    if (score < 62) {
      this.awardMerits(25);
      const msg = `向司令【${fl.admiral.name}】进言进军「${targetSys.name}」，但因亲密度与威望尚浅暂未采纳（建议先拜访深交或提升战术属性）。`;
      this.logChronicle(msg, 'politics');
      return { ok: true, message: msg };
    }
    const moveRes = this.orderFleetMove(fl.id, targetNodeId, true);
    if (!moveRes.ok) {
      this.ap += 1;
      return { ok: false, message: moveRes.reason || '航路暂不可达该星系。' };
    }
    this.awardMerits(85);
    const msg = `★ 【献策获纳】司令【${fl.admiral.name}】采纳你的参谋方案，「${fl.name}」已奉令起航指向「${targetSys.name}」！（功勋 +85）`;
    this.logChronicle(msg, 'victory');
    void this.recordAsyncDialogueReaction(fl.admiral, aff, 'staff_proposal', `参谋献策：率「${fl.name}」进军「${targetSys.name}」并已获采纳`);
    return { ok: true, message: msg };
  }

  /** T3 独立提督：向同阵营友军舰队发协同作战电报（1 AP，取代上帝强拖友军！） */
  public sendAllyCoordinationTelegram(allyFleetId: string, targetNodeId: number): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (!auth.canSendAllyTelegram) {
      return { ok: false, message: '需晋升独立提督（准将 T3）后方可向友军舰队发协同作战电报。' };
    }
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）不足。' };
    const fl = this.fleets.find((f) => f.id === allyFleetId && f.faction === this.playerFaction);
    if (!fl) return { ok: false, message: '未找到指定友军舰队。' };
    if (fl.admiral.id === this.career.admiral.id) {
      return { ok: false, message: '本人直辖舰队可直接右键下达出征指令，无需发电报。' };
    }
    const targetSys = this.getSystem(targetNodeId);
    if (!targetSys) return { ok: false, message: '目标星系不存在。' };

    const rel = this.relations.find((r) => r.admiral.id === fl.admiral.id || r.admiral.name === fl.admiral.name);
    const aff = rel?.affinity ?? 48;
    const acceptScore = aff * 0.55 + this.career.admiral.stats.command * 0.4 + this.career.rankIndex * 3.5;
    this.ap -= 1;

    if (acceptScore < 64) {
      const msg = `已向【${fl.name}（${fl.admiral.name}）】发出协同电报，但对方以防区吃紧为由婉拒调动（提升与该提督亲密度或军衔可提高响应率）。`;
      this.logChronicle(msg, 'politics');
      return { ok: true, message: msg };
    }
    const moveRes = this.orderFleetMove(fl.id, targetNodeId, true);
    if (!moveRes.ok) {
      this.ap += 1;
      return { ok: false, message: moveRes.reason || '该友军舰队暂无法规划至目标星系的航线。' };
    }
    if (rel) rel.affinity = Math.min(100, rel.affinity + 4);
    this.awardMerits(55);
    const msg = `📡 【友军协同回应】【${fl.admiral.name}】回电响应你的协同请求，「${fl.name}」已启航策应「${targetSys.name}」！`;
    this.logChronicle(msg, 'victory');
    return { ok: true, message: msg };
  }

  /** 判断玩家当前是否有权任免指定舰队的副官（严格按 T3 仅管本队 / T4 管全军分权！） */
  public canManageFleetStaff(fleetId: string): boolean {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl || fl.faction !== this.playerFaction) return false;
    if (fl.march) return false;
    const auth = this.getAuthorityProfile();
    if (auth.canManageAllStaff) return true;
    return auth.canManageOwnStaff && fl.admiral.id === this.career.admiral.id;
  }

  /** 列出可任命至指定舰队的在籍待命军官（本星系驻守优先，其次全阵营待命高能力/高相性军官） */
  public getAvailableStaffCandidates(fleetId: string): Array<{
    officer: StrategicOfficerV2;
    sameNode: boolean;
    compatibility: StaffCompatibilityInfo;
    specialty: string;
    previewPowerGainPct: number;
  }> {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl) return [];
    const baseReport = computeFleetEffectiveReport(fl.admiral, fl.staff);
    const occupiedIds = new Set<number>([fl.admiral.id, ...fl.staff.map((s) => s.id)]);

    const list = this.officers
      .filter((o) =>
        o.faction === fl.faction
        && o.status === 'active'
        && o.assignment === 'garrison'
        && !occupiedIds.has(o.id),
      )
      .map((officer) => {
        const sameNode = officer.nodeId === fl.currentNodeId;
        const compatibility = computeStaffCompatibility(fl.admiral, officer.profile);
        const specialty = inferStaffSpecialty(officer.profile);
        const nextReport = fl.staff.length < MAX_FLEET_STAFF_SLOTS
          ? computeFleetEffectiveReport(fl.admiral, [...fl.staff, officer.profile])
          : baseReport;
        const previewPowerGainPct = Math.max(0, nextReport.powerBonusPct - baseReport.powerBonusPct);
        return { officer, sameNode, compatibility, specialty, previewPowerGainPct };
      });

    return list.sort((a, b) =>
      (a.sameNode === b.sameNode ? 0 : (a.sameNode ? -1 : 1))
      || (b.previewPowerGainPct - a.previewPowerGainPct)
      || (b.compatibility.synergyMul - a.compatibility.synergyMul)
      || (b.officer.profile.stats.command + b.officer.profile.stats.attack - (a.officer.profile.stats.command + a.officer.profile.stats.attack)),
    );
  }

  /** 任命一名在籍待命军官担任舰队副官（最多 5 人，实时提升舰队战略/3D 战术战力！） */
  public assignStaffToFleet(fleetId: string, officerId: number): { ok: boolean; message: string } {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl) return { ok: false, message: '未找到指定舰队。' };
    if (fl.faction !== this.playerFaction) return { ok: false, message: '仅可调整己方阵营舰队副官。' };
    if (fl.march) return { ok: false, message: '舰队正在星际跃迁途中，需停泊星系后方可调整幕僚。' };
    if (!this.canManageFleetStaff(fleetId)) {
      return { ok: false, message: '当前军衔权限不足，仅可管理自身统率舰队或晋升少将后统筹幕僚。' };
    }
    if (fl.staff.length >= MAX_FLEET_STAFF_SLOTS) {
      return { ok: false, message: `该舰队副官位已满编（上限 ${MAX_FLEET_STAFF_SLOTS} 名），请先调离一名副官。` };
    }

    const officer = this.officers.find((o) => o.id === officerId);
    if (!officer || officer.faction !== fl.faction) return { ok: false, message: '未找到该同阵营在籍军官。' };
    if (officer.status !== 'active') return { ok: false, message: `${officer.name} 当前不可出勤。` };
    if (officer.assignment !== 'garrison') return { ok: false, message: `${officer.name} 已任职于其他舰队。` };
    if (officer.id === fl.admiral.id || fl.staff.some((s) => s.id === officer.id)) {
      return { ok: false, message: `${officer.name} 已在该舰队编制内。` };
    }

    const copyProfile: AdmiralProfile = {
      ...officer.profile,
      stats: { ...officer.profile.stats },
      tags: [...officer.profile.tags],
    };
    fl.staff.push(copyProfile);
    fl.staffNames = fl.staff.map((s) => s.name);

    officer.assignment = 'fleet_staff';
    officer.assignedFleetId = fl.id;
    officer.staffSlotIndex = fl.staff.length - 1;
    officer.nodeId = fl.currentNodeId;

    const report = computeFleetEffectiveReport(fl.admiral, fl.staff);
    const msg = `已任命${officer.rankName}【${officer.name}】出任「${fl.name}」副官（${fl.staff.length}/${MAX_FLEET_STAFF_SLOTS} · 综合战力 +${report.powerBonusPct}%）！`;
    this.logChronicle(msg, 'politics');
    return { ok: true, message: msg };
  }

  /** 将一名副官调离舰队返回当前星系待命池 */
  public removeStaffFromFleet(fleetId: string, officerId: number): { ok: boolean; message: string } {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl) return { ok: false, message: '未找到指定舰队。' };
    if (fl.faction !== this.playerFaction) return { ok: false, message: '仅可调整己方阵营舰队副官。' };
    if (fl.march) return { ok: false, message: '舰队正在行军途中，暂不可调离幕僚。' };
    if (!this.canManageFleetStaff(fleetId)) {
      return { ok: false, message: '当前权限不足以调整该舰队幕僚。' };
    }
    const idx = fl.staff.findIndex((s) => s.id === officerId);
    if (idx < 0) return { ok: false, message: '该军官不在本舰队副官名单中。' };
    if (officerId === this.career.admiral.id && this.career.dutyRole === 'staff') {
      return { ok: false, message: '你当前正以副官身份随本舰队服役，不可自行解职。' };
    }

    const [removed] = fl.staff.splice(idx, 1);
    fl.staffNames = fl.staff.map((s) => s.name);

    const offRec = this.officers.find((o) => o.id === officerId);
    if (offRec) {
      offRec.assignment = 'garrison';
      offRec.assignedFleetId = null;
      offRec.staffSlotIndex = null;
      offRec.nodeId = fl.currentNodeId;
    }
    // 重新整理剩余副官的槽位编号
    fl.staff.forEach((st, slotI) => {
      const o = this.officers.find((x) => x.id === st.id);
      if (o) o.staffSlotIndex = slotI;
    });

    const report = computeFleetEffectiveReport(fl.admiral, fl.staff);
    const msg = `已将【${removed.name}】调离「${fl.name}」幕僚团，返回「${this.getSystem(fl.currentNodeId)?.name ?? '驻地'}」待命（当前副官 ${fl.staff.length}/${MAX_FLEET_STAFF_SLOTS} · 战力 +${report.powerBonusPct}%）。`;
    this.logChronicle(msg, 'info');
    return { ok: true, message: msg };
  }

  /** 舰队移动/撤退时同步更新司令与全员副官所在星系坐标 */
  private syncFleetOfficersNode(fl: StrategicFleetV2, nodeId: number): void {
    const ids = new Set<number>([fl.admiral.id, ...fl.staff.map((s) => s.id)]);
    for (const o of this.officers) {
      if (ids.has(o.id)) o.nodeId = nodeId;
    }
    if (this.career.dutyRole === 'staff' && this.career.servingFleetId === fl.id) {
      this.career.garrisonNodeId = nodeId;
    }
  }

  /** 引荐链：高好感上司或前辈可顺势为你引荐 1 位更高阶层的本阵营名将，叩开元帅府大门！ */
  private tryUnlockHigherPatron(sponsorName: string): string | null {
    const lockedHigh = this.relations.find((r) => {
      if (this.unlockedSocialIds.has(r.admiral.id)) return false;
      const acc = this.getSocialAccess(r.admiral.id);
      return !acc.accessible;
    });
    if (!lockedHigh) return null;
    this.unlockedSocialIds.add(lockedHigh.admiral.id);
    return `【${sponsorName}】顺势为你递上名帖引荐，已解锁拜谒【${lockedHigh.admiral.name}（${lockedHigh.admiral.rankName}）】！`;
  }

  private pushDialogueLog(
    rel: OfficerRelationV2,
    occasion: 'visit' | 'mentor' | 'promotion_recommend',
    resp: { text: string; source: 'llm' | 'rule'; modelLabel?: string; latencyMs?: number; fallbackReason?: string },
    affinityDelta: number,
    summaryNote: string,
  ): SocialDialogueLogEntry {
    const entry: SocialDialogueLogEntry = {
      id: `dlg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dateLabel: this.getDateLabel(),
      speakerId: rel.admiral.id,
      speakerName: rel.admiral.name,
      speakerRank: rel.admiral.rankName,
      speakerImageId: rel.admiral.imageId,
      speakerCustomPortrait: rel.admiral.customPortraitUrl,
      occasion,
      text: resp.text,
      source: resp.source,
      modelLabel: resp.modelLabel,
      latencyMs: resp.latencyMs,
      fallbackReason: resp.fallbackReason,
      affinityDelta,
      affinityAfter: rel.affinity,
      summaryNote,
    };
    this.recentDialogues.unshift(entry);
    if (this.recentDialogues.length > 12) this.recentDialogues.pop();
    return entry;
  }

  /** M3 人脉社交：拜访军官（1 AP，原子防连点锁 + 阶层门禁校验 + 完整会谈实录！） */
  public async visitOfficer(
    admiralId: number,
  ): Promise<{ ok: boolean; message: string; quote?: string; affinityDelta?: number; dialogue?: SocialDialogueLogEntry }> {
    if (this.socialActionInFlight) return { ok: false, message: '正在官邸候见交流中，请稍候片刻…' };
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）已耗尽。' };
    const rel = this.relations.find((r) => r.admiral.id === admiralId);
    if (!rel) return { ok: false, message: '未找到该军官档案。' };

    const access = this.getSocialAccess(admiralId);
    if (!access.accessible) {
      return { ok: false, message: access.reason };
    }

    this.socialActionInFlight = true;
    try {
      const resp = await safeGenerateDialogue({
        speaker: rel.admiral,
        listenerName: this.career.admiral.name,
        listenerRank: this.career.rankName,
        affinity: rel.affinity,
        occasion: 'visit',
        topicSummary: `当前于${this.getSystem(this.career.garrisonNodeId)?.name ?? '驻地'}值守`,
      });

      const eqBonus = this.career.admiral.tags.includes('high_eq') || this.career.admiral.tags.includes('high_charisma') ? 4 : 0;
      const compBonus = Math.abs(rel.admiral.compatibility - this.career.admiral.compatibility) < 16 ? 3 : 0;
      const delta = Math.max(6, resp.affinityDelta + eqBonus + compBonus);
      rel.affinity = Math.min(100, rel.affinity + delta);
      rel.interactedThisMonth = true;
      rel.lastQuote = resp.text;
      this.ap = Math.max(0, this.ap - 1);
      this.awardMerits(30);

      let introNote = '';
      if (rel.affinity >= 60 && (rel.isDirectSuperior || rankNameToIndex(rel.admiral.rankName, 5) >= 5)) {
        const unlockedMsg = this.tryUnlockHigherPatron(rel.admiral.name);
        if (unlockedMsg) introNote = ` ${unlockedMsg}`;
      }

      const summaryNote = `亲密度 +${delta} → ${rel.affinity} · 功勋 +30${introNote}`;
      const dialogue = this.pushDialogueLog(rel, 'visit', resp, delta, summaryNote);
      const msg = `拜访【${rel.admiral.name}】收获良多（亲密度 +${delta} → ${rel.affinity}）。${introNote}`;
      this.logChronicle(`${msg} ${resp.text}`, 'politics');
      return { ok: true, message: msg, quote: resp.text, affinityDelta: delta, dialogue };
    } finally {
      this.socialActionInFlight = false;
    }
  }

  /** M3 拜师学艺：向名将请教 7 维属性；亲密度 ≥ 65 时可习得其标志专属战术特技！ */
  public async trainWithMentor(
    admiralId: number,
    statKey: keyof AdmiralStats7 = 'tactics',
  ): Promise<{ ok: boolean; message: string; unlockedSkillName?: string; dialogue?: SocialDialogueLogEntry }> {
    if (this.socialActionInFlight) return { ok: false, message: '正在官邸请教交流中，请稍候片刻…' };
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）已耗尽。' };
    const rel = this.relations.find((r) => r.admiral.id === admiralId);
    if (!rel) return { ok: false, message: '未找到该军官。' };
    const access = this.getSocialAccess(admiralId);
    if (!access.accessible) return { ok: false, message: access.reason };
    if (rel.affinity < 35) return { ok: false, message: `与【${rel.admiral.name}】亲密度不足 35（当前 ${rel.affinity}），请先拜访熟络。` };

    this.socialActionInFlight = true;
    try {
      const statCnMap: Record<keyof AdmiralStats7, string> = {
        command: '统率', operations: '运营', intelligence: '情报',
        mobility: '机动', attack: '攻击', defense: '防御', tactics: '战术',
      };
      const resp = await safeGenerateDialogue({
        speaker: rel.admiral,
        listenerName: this.career.admiral.name,
        listenerRank: this.career.rankName,
        affinity: rel.affinity,
        occasion: 'mentor',
        topicSummary: `请教${statCnMap[statKey]}要诀`,
      });

      const mentorVal = rel.admiral.stats[statKey];
      const myVal = this.career.admiral.stats[statKey];
      const rawGain = mentorVal > myVal ? Math.min(4, Math.max(2, Math.round((mentorVal - myVal) / 10))) : 1;
      const academyMul = (this.career.origin === 'academy' || this.career.origin === 'imp_academy' || this.career.origin === 'all_academy') ? 1.25 : 1.0;
      const gain = Math.max(1, Math.round(rawGain * academyMul));
      this.career.admiral.stats[statKey] = Math.min(100, myVal + gain);

      rel.affinity = Math.min(100, rel.affinity + 5);
      rel.interactedThisMonth = true;
      rel.lastQuote = resp.text;
      this.ap = Math.max(0, this.ap - 1);

      let unlockedSkillName: string | undefined;
      if (
        rel.teachableSkillId
        && rel.affinity >= 65
        && !this.career.learnedSkills.includes(rel.teachableSkillId)
      ) {
        this.career.learnedSkills.push(rel.teachableSkillId);
        const def = SIGNATURE_SKILLS[rel.teachableSkillId];
        unlockedSkillName = def.name;
        this.logChronicle(
          `★★★ 拜师得传！【${rel.admiral.name}】倾囊相授专属战术特技「${def.name}」（${def.tacticalHint}）！`,
          'victory',
        );
        this.awardMerits(140);
      } else {
        this.awardMerits(45);
      }

      this.syncProtagonistStatsToFleet();
      const summaryNote = unlockedSkillName
        ? `${statCnMap[statKey]} +${gain} · 领悟特技「${unlockedSkillName}」· 亲密 +5`
        : `${statCnMap[statKey]} +${gain}（→ ${this.career.admiral.stats[statKey]}）· 亲密 +5 · 功勋 +45`;
      const dialogue = this.pushDialogueLog(rel, 'mentor', resp, 5, summaryNote);
      const msg = unlockedSkillName
        ? `向【${rel.admiral.name}】请教：${statCnMap[statKey]} +${gain}，并领悟专属特技「${unlockedSkillName}」！`
        : `向【${rel.admiral.name}】请教：${statCnMap[statKey]} +${gain}（当前 ${this.career.admiral.stats[statKey]}），亲密度 → ${rel.affinity}`;
      this.logChronicle(msg, unlockedSkillName ? 'victory' : 'politics');
      return { ok: true, message: msg, unlockedSkillName, dialogue };
    } finally {
      this.socialActionInFlight = false;
    }
  }

  /** M3 派系举荐：亲密度 ≥ 55 时请求签发举荐信，加速晋升、解锁高阶名将拜见权并获败战庇护！ */
  public async requestRecommendation(
    admiralId: number,
  ): Promise<{ ok: boolean; message: string; dialogue?: SocialDialogueLogEntry }> {
    if (this.socialActionInFlight) return { ok: false, message: '正在官邸洽谈举荐中，请稍候片刻…' };
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）已耗尽。' };
    const rel = this.relations.find((r) => r.admiral.id === admiralId);
    if (!rel) return { ok: false, message: '未找到该军官。' };
    const access = this.getSocialAccess(admiralId);
    if (!access.accessible) return { ok: false, message: access.reason };
    if (rel.hasRecommended) return { ok: false, message: `【${rel.admiral.name}】已为你签发过举荐信。` };
    if (rel.affinity < 55) return { ok: false, message: `需亲密度 ≥ 55 方可请托举荐（当前 ${rel.affinity}）。` };

    this.socialActionInFlight = true;
    try {
      const resp = await safeGenerateDialogue({
        speaker: rel.admiral,
        listenerName: this.career.admiral.name,
        listenerRank: this.career.rankName,
        affinity: rel.affinity,
        occasion: 'promotion_recommend',
        topicSummary: '联名保荐晋升与引荐高层名将',
      });

      rel.hasRecommended = true;
      rel.interactedThisMonth = true;
      rel.lastQuote = resp.text;
      this.career.recommendations += 1;
      this.ap = Math.max(0, this.ap - 1);
      this.awardMerits(320);
      const introMsg = this.tryUnlockHigherPatron(rel.admiral.name);

      const summaryNote = `举荐信 +1 · 功勋 +320${introMsg ? ` · ${introMsg}` : ''}`;
      const dialogue = this.pushDialogueLog(rel, 'promotion_recommend', resp, 4, summaryNote);
      const msg = `★ 获得【${rel.admiral.name}】亲笔举荐信！功勋 +320，且已拓展更高阶人脉通道。${introMsg ? ` ${introMsg}` : ''}`;
      this.logChronicle(`${msg} ${resp.text}`, 'victory');
      return { ok: true, message: msg, dialogue };
    } finally {
      this.socialActionInFlight = false;
    }
  }

  /** M4 星球突发事件链：为己方星系触发一桩高沉浸抉择事件 */
  public triggerGarrisonIncident(nodeId?: number): PlanetIncidentV2 | null {
    const targetId = nodeId ?? this.career.garrisonNodeId;
    const sys = this.getSystem(targetId);
    if (!sys || sys.owner !== this.playerFaction || sys.kind === 'empty') return null;

    this.incidentSeed += 17;
    if (this.usedIncidentTemplates.size >= 7) this.usedIncidentTemplates.clear();
    const inc = generatePlanetIncidentV2({
      sys,
      faction: this.playerFaction,
      officerName: this.career.admiral.name,
      officerRank: this.career.rankName,
      origin: this.career.origin,
      dateLabel: this.getDateLabel(),
      seed: this.incidentSeed + sys.id * 13,
      usedTemplateIds: this.usedIncidentTemplates,
    });
    this.usedIncidentTemplates.add(inc.templateId);
    this.activeIncident = inc;
    return inc;
  }

  /** 处置当前星球突发事件抉择（消耗 0 AP 紧急响应，直接驱动星球 5 指标、视觉 Tier 与个人成长！） */
  public resolvePlanetIncident(choiceId: string): { ok: boolean; message: string } {
    const inc = this.activeIncident;
    if (!inc) return { ok: false, message: '当前没有待处置的星球突发事件。' };
    const choice = inc.choices.find((c) => c.id === choiceId);
    if (!choice) return { ok: false, message: '无效的事件抉择。' };
    const sys = this.getSystem(inc.nodeId);
    if (!sys) {
      this.activeIncident = null;
      return { ok: false, message: '目标星系已失效。' };
    }

    const prevTier = sys.visualTier;
    sys.economy = Math.max(0, Math.min(100, sys.economy + choice.economyDelta));
    sys.security = Math.max(0, Math.min(100, sys.security + choice.securityDelta));
    sys.industry = Math.max(0, Math.min(100, sys.industry + choice.industryDelta));
    sys.defense = Math.max(0, Math.min(100, sys.defense + choice.defenseDelta));
    sys.morale = Math.max(0, Math.min(100, sys.morale + choice.moraleDelta));
    sys.crisisActive = sys.security < 42;
    sys.visualTier = computePlanetVisualTier(sys);

    this.treasury[this.playerFaction] = Math.max(0, this.treasury[this.playerFaction] + choice.treasuryDelta);
    if (choice.statGain) {
      for (const [k, v] of Object.entries(choice.statGain)) {
        const key = k as keyof AdmiralStats7;
        this.career.admiral.stats[key] = Math.min(100, this.career.admiral.stats[key] + (v ?? 0));
      }
      this.syncProtagonistStatsToFleet();
    }

    this.activeIncident = null;
    this.awardMerits(choice.meritDelta);

    let msg = `${choice.outcomeText}（功勋 +${choice.meritDelta}）`;
    if (sys.visualTier > prevTier) {
      msg += ` ★「${sys.name}」跃升至 Tier ${sys.visualTier}！`;
    }
    this.logChronicle(`【${inc.title}】${msg}`, sys.visualTier > prevTier ? 'victory' : 'politics');
    return { ok: true, message: msg };
  }

  /** M3 历史引力与 IF 分岔抉择处置 */
  public resolveHistoryEvent(choiceId: string): { ok: boolean; message: string } {
    const ev = this.pendingHistoryEvent;
    if (!ev) return { ok: false, message: '当前无待决历史转折事件。' };
    const choice = ev.choices.find((c) => c.id === choiceId);
    if (!choice) return { ok: false, message: '无效的历史选择。' };

    this.triggeredHistoryIds.add(ev.id);
    this.treasury[this.playerFaction] += choice.treasuryDelta;
    if (choice.fezzanOpenDelta) {
      if (this.playerFaction === 'empire') this.fezzan.empirePassage = true;
      else this.fezzan.alliancePassage = true;
      this.recomputeSupplyNetwork();
    }
    if (choice.captureNodeId && choice.captureOwner) {
      const target = this.getSystem(choice.captureNodeId);
      if (target) {
        target.owner = choice.captureOwner;
        this.recomputeSupplyNetwork();
      }
    }

    const finalBranch: 'canon' | 'if_fork' = (ev.resolvedBranch === 'if_fork' || choice.branchKind === 'if_fork')
      ? 'if_fork'
      : 'canon';
    this.historyForks.unshift({
      eventId: ev.id,
      dateLabel: this.getDateLabel(),
      title: ev.title,
      branch: finalBranch,
      choiceLabel: choice.label,
      summary: choice.outcomeSummary,
    });

    this.pendingHistoryEvent = null;
    this.awardMerits(choice.meritDelta);
    const badge = finalBranch === 'if_fork' ? '✦ 历史 IF 分岔达成' : '◆ 正史节点推进';
    const msg = `${badge}：${choice.outcomeSummary}`;
    this.logChronicle(msg, finalBranch === 'if_fork' ? 'victory' : 'politics');
    if (finalBranch === 'if_fork') {
      void this.appendWarChronicleCommentary(ev.title, `${choice.outcomeSummary}（由【${this.career.admiral.name}】拍板开启历史分岔）`, 'if_fork');
    }
    return { ok: true, message: msg };
  }

  /** M3 尉官/校官随军侧翼实战与巡逻清剿任务：一键直连真实 TacticalV2 3D 战场攒真战功！ */
  public buildEnsignMissionPayload(
    missionKind: 'patrol_pirates' | 'flank_escort',
    onCompleteHook?: (report: BattleOutcomeReport) => void,
  ): BattleLaunchPayload | null {
    if (this.ap <= 0) return null;
    if (this.career.woundedMonthsLeft > 0) return null;
    this.ap -= 1;

    const enemyFac: V2Faction = this.playerFaction === 'empire' ? 'alliance' : 'empire';
    const effectiveStats = applyLearnedSkillBonuses(this.career.admiral.stats, this.career.learnedSkills);
    const playerAdm: AdmiralProfile = { ...this.career.admiral, stats: effectiveStats };
    const playerProf = getActiveBrain().deriveTacticalProfile(playerAdm);

    // 随军侧翼模式：邀请 1 支同阵营名将主力作为友军协同作战！
    const alliedLead = this.relations.find((r) => r.admiral.stats.command >= 82)?.admiral
      ?? toAdmiralProfile(admiralsData.find((a) => a.faction === this.playerFaction)!);
    const enemyAdm = toAdmiralProfile(
      admiralsData.find((a) => a.faction === enemyFac && a.stats.command >= 70 && a.stats.command <= 88)
        ?? admiralsData.find((a) => a.faction === enemyFac)!,
    );

    const fleets: BattleFleetInput[] = [
      {
        strategicFleetId: `ensign_player_${Date.now()}`,
        name: `${playerAdm.name}特遣分队`,
        faction: this.playerFaction,
        team: 1,
        isPlayerControlled: true,
        role: 'flanker',
        admiral: playerAdm,
        loreComposition: buildLoreCompositionForAdmiral(playerAdm, 'ensign'),
        formation: playerProf.preferredFormation,
        visualShipOverride: 38,
      },
    ];

    if (missionKind === 'flank_escort') {
      fleets.push({
        strategicFleetId: `ensign_ally_${Date.now()}`,
        name: `${alliedLead.name}本队（友军主力）`,
        faction: this.playerFaction,
        team: 1,
        isPlayerControlled: false,
        role: 'main',
        admiral: alliedLead,
        loreComposition: buildLoreCompositionForAdmiral(alliedLead, 'commodore'),
        formation: getActiveBrain().deriveTacticalProfile(alliedLead).preferredFormation,
        visualShipOverride: 56,
      });
    }

    fleets.push({
      strategicFleetId: `ensign_enemy_${Date.now()}`,
      name: missionKind === 'patrol_pirates' ? `星域袭扰舰队（${enemyAdm.name}）` : `${enemyAdm.name}前卫分舰队`,
      faction: enemyFac,
      team: 2,
      isPlayerControlled: false,
      role: 'main',
      admiral: enemyAdm,
      loreComposition: buildLoreCompositionForAdmiral(enemyAdm, missionKind === 'flank_escort' ? 'commodore' : 'ensign'),
      formation: getActiveBrain().deriveTacticalProfile(enemyAdm).preferredFormation,
      visualShipOverride: missionKind === 'flank_escort' ? 74 : 42,
    });

    const garrisonName = this.getSystem(this.career.garrisonNodeId)?.name ?? '前线星域';
    return {
      source: 'ensign_mission',
      sectorName: missionKind === 'patrol_pirates' ? `${garrisonName}外轨清剿战` : `${garrisonName}随军侧翼会战`,
      mapId: 'random_sector',
      mapSeed: this.year * 997 + this.month * 31 + this.career.ensignMissionsCompleted * 17,
      fogOfWarEnabled: true,
      playerFaction: this.playerFaction,
      fleets,
      returnState: 'strategyV2',
      onComplete: (report) => {
        this.applyEnsignMissionOutcome(report, missionKind === 'flank_escort' ? alliedLead.id : null);
        if (onCompleteHook) onCompleteHook(report);
      },
    };
  }

  private applyEnsignMissionOutcome(report: BattleOutcomeReport, alliedMentorId: number | null): void {
    this.career.ensignMissionsCompleted += 1;
    const sys = this.getSystem(this.career.garrisonNodeId);
    if (report.playerVictory) {
      const rosenMul = this.career.origin === 'all_rosen_ritter' ? 1.15 : (this.career.origin === 'imp_military_family' ? 1.10 : 1.0);
      const gain = Math.round((240 + Math.round(report.pincerHits * 25)) * rosenMul);
      this.career.admiral.stats.tactics = Math.min(100, this.career.admiral.stats.tactics + 1);
      this.career.admiral.stats.command = Math.min(100, this.career.admiral.stats.command + 1);
      this.syncProtagonistStatsToFleet();
      if (sys) {
        sys.security = Math.min(100, sys.security + 8);
        sys.morale = Math.min(100, sys.morale + 6);
        sys.crisisActive = sys.security < 42;
        sys.visualTier = computePlanetVisualTier(sys);
      }
      if (alliedMentorId) {
        const rel = this.relations.find((r) => r.admiral.id === alliedMentorId);
        if (rel) rel.affinity = Math.min(100, rel.affinity + 10);
      }
      this.awardMerits(gain);
      this.checkCompleteDirective(alliedMentorId ? 'flank_escort' : 'combat_patrol', this.career.garrisonNodeId);
      this.logChronicle(
        `★ 【基层实战捷报】「${report.sectorName}」取胜！战术+1、统率+1，获军功 +${gain}。`,
        'victory',
      );
    } else {
      this.handleProtagonistDefeatComeback(report.sectorName);
    }
  }

  /** D7 败战容错机制：重伤休养 / 派系庇护免责 / 降级贬官边陲东山再起（绝不直接 Game Over） */
  private handleProtagonistDefeatComeback(sectorName: string): void {
    const shieldOrigins = new Set<OfficerOriginId>(['military_family', 'imp_military_family', 'imp_guard', 'all_heinessen_civic', 'all_iserlohn_veteran']);
    const hasShield = this.career.recommendations > 0 || shieldOrigins.has(this.career.origin);
    if (hasShield && this.career.recommendations > 0) {
      this.career.recommendations -= 1;
      this.career.woundedMonthsLeft = 1;
      this.career.isWoundedOrDemoted = true;
      this.logChronicle(
        `⚠ 【败战政治庇护】你在「${sectorName}」受挫，凭举荐派系力保免于降职，仅需休整 1 个月整补待战。`,
        'alert',
      );
      return;
    }

    this.career.isWoundedOrDemoted = true;
    this.career.woundedMonthsLeft = 2;
    if (this.career.rankIndex > 1) {
      this.career.rankIndex -= 1;
      const demoted = RANK_LADDER[this.career.rankIndex - 1];
      this.career.rankName = demoted.name;
      this.career.admiral.rankName = demoted.name;
      this.career.nextRankMerits = RANK_LADDER[this.career.rankIndex]?.merits ?? demoted.merits;
      this.career.demotionCount += 1;
      this.career.canCommandMainFleet = this.career.rankIndex >= 7;
    }
    const frontierNode = this.systems.find((s) => s.owner === this.playerFaction && s.kind === 'resource')?.id ?? this.career.garrisonNodeId;
    this.career.garrisonNodeId = frontierNode;
    this.logChronicle(
      `⚠ 【败战贬官东山再起】因「${sectorName}」失利，降调为「${this.career.rankName}」并派驻边陲「${this.getSystem(frontierNode)?.name}」休养 2 个月，已学特技与人脉完整保留！`,
      'alert',
    );
  }

  public getDateLabel(): string {
    return `宇宙历 ${this.year}年 ${this.month}月 ${this.day}日`;
  }

  public getSystem(id: number): StarSystemV2 | undefined {
    return this.systems.find((s) => s.id === id);
  }

  public getFleetsAtNode(nodeId: number): StrategicFleetV2[] {
    return this.fleets.filter((f) => !f.march && f.currentNodeId === nodeId && totalLoreShipsOf(f.composition) > 0);
  }

  /** 检查星系是否正处于双方舰队同星域直接对峙状态（4EX 开局热战剧本如亚斯提/阿姆利札/巴米利恩！） */
  public isNodeContested(nodeId: number): boolean {
    const fls = this.getFleetsAtNode(nodeId);
    const hasEmp = fls.some((f) => f.faction === 'empire');
    const hasAll = fls.some((f) => f.faction === 'alliance');
    return hasEmp && hasAll;
  }

  public getContestedNodeIds(): number[] {
    const ids: number[] = [];
    for (const s of this.systems) {
      if (this.isNodeContested(s.id)) ids.push(s.id);
    }
    return ids;
  }

  /** 打开对峙星域的战前指挥台（本人在场为强制参战，T4 最高统帅为前线急电裁决） */
  public engageContestedNode(nodeId: number): boolean {
    if (!this.canPlayerEngageNode(nodeId)) return false;
    this.triggerEncounter(nodeId, this.playerFaction, { deferrable: this.clockMode === 'monthly_ap' });
    return true;
  }

  public logChronicle(text: string, tone: ChronicleEntryV2['tone'] = 'info'): void {
    this.chronicle.unshift({
      id: this.nextLogId++,
      dateLabel: this.getDateLabel(),
      text,
      tone,
    });
    if (this.chronicle.length > 40) this.chronicle.pop();
  }

  /** BFS 计算从首都/要塞出发的补给连通性 */
  public recomputeSupplyNetwork(): void {
    const sysMap = new Map(this.systems.map((s) => [s.id, s]));
    for (const s of this.systems) s.inSupply = false;

    const flood = (owner: 'empire' | 'alliance') => {
      const seeds = this.systems.filter((s) => s.owner === owner && (s.kind === 'capital' || s.kind === 'fortress'));
      const visited = new Set<number>(seeds.map((s) => s.id));
      const queue = [...seeds];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        cur.inSupply = true;
        for (const nid of cur.connections) {
          if (visited.has(nid)) continue;
          const next = sysMap.get(nid);
          if (!next) continue;
          const canPassFezzan = next.id === 29 && (owner === 'empire' ? this.fezzan.empirePassage : this.fezzan.alliancePassage);
          if (next.owner === owner || canPassFezzan) {
            visited.add(nid);
            queue.push(next);
          }
        }
      }
    };

    flood('empire');
    flood('alliance');
  }

  /** BFS 查找两星系间最短航线（尊重费沙中立通行权） */
  public findPath(fromId: number, toId: number, faction: V2Faction): number[] | null {
    if (fromId === toId) return [];
    const sysMap = new Map(this.systems.map((s) => [s.id, s]));
    const visited = new Set<number>([fromId]);
    const parent = new Map<number, number>();
    const queue: number[] = [fromId];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur === toId) {
        const path: number[] = [];
        let p: number | undefined = toId;
        while (p !== undefined && p !== fromId) {
          path.unshift(p);
          p = parent.get(p);
        }
        return path;
      }
      const sys = sysMap.get(cur);
      if (!sys) continue;
      for (const nid of sys.connections) {
        if (visited.has(nid)) continue;
        const next = sysMap.get(nid);
        if (!next) continue;
        // 费沙若未授权通行则不可借道穿越（除非目标是费沙本身进行外交/突袭）
        if (next.id === 29 && nid !== toId) {
          const allowed = faction === 'empire' ? this.fezzan.empirePassage : this.fezzan.alliancePassage;
          if (!allowed) continue;
        }
        // 不可直接穿过多层敌占星系（到达第一个敌占星系即止步交战）
        if (cur !== fromId && sys.owner !== faction && sys.owner !== 'neutral') continue;
        visited.add(nid);
        parent.set(nid, cur);
        queue.push(nid);
      }
    }
    return null;
  }

  /** 下达舰队跃迁出征指令（玩家调用严格校验官职权限；系统双边 AI 与协同电报传 isSystemAI=true） */
  public orderFleetMove(fleetId: string, targetNodeId: number, isSystemAI = false): { ok: boolean; reason?: string } {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl) return { ok: false, reason: '未找到指定舰队' };
    if (!isSystemAI && !this.canPlayerControlFleet(fleetId)) {
      const auth = this.getAuthorityProfile();
      return {
        ok: false,
        reason: auth.tier <= 2
          ? `当前为「${auth.officeTitle}」，无权直接调动主力舰队（晋升准将独立建军，或以副官身份向司令献策）。`
          : `仅可直接指挥本人直辖舰队；欲调动友军【${fl.name}】请发送「协同作战电报」或晋升元帅/三长官总调全军！`,
      };
    }
    if (fl.recoveryDays > 0) return { ok: false, reason: '该舰队仍在整补恢复期' };
    if (!isSystemAI && !fl.march && this.isNodeContested(fl.currentNodeId)) {
      const curName = this.getSystem(fl.currentNodeId)?.name ?? '当前星域';
      return {
        ok: false,
        reason: `「${curName}」正与敌军正面接敌！请进入战前指挥台迎战或下令战略撤退，不可在射界内无损脱离接触。`,
      };
    }
    if (fl.currentNodeId === targetNodeId && !fl.march) return { ok: false, reason: '舰队已驻扎于该星系' };

    const originId = fl.march ? fl.march.toNodeId : fl.currentNodeId;
    const path = this.findPath(originId, targetNodeId, fl.faction);
    if (!path || path.length === 0) return { ok: false, reason: '航路不通或费沙回廊未获通行授权' };

    const nextId = path[0];
    const fromSys = this.getSystem(originId)!;
    const toSys = this.getSystem(nextId)!;
    const dist = Math.hypot(toSys.x - fromSys.x, toSys.z - fromSys.z);
    const effMobility = computeFleetEffectiveReport(fl.admiral, fl.staff).effectiveStats.mobility;
    const mobFactor = 1.25 - (Math.min(115, effMobility) / 100) * 0.45;
    const daysPerHop = Math.max(3, Math.round((dist / 32) * mobFactor));

    fl.march = {
      fromNodeId: originId,
      toNodeId: nextId,
      path,
      progress: 0,
      daysPerHop,
    };

    this.logChronicle(`【${fl.name}】启航，沿跃迁航道驶向「${this.getSystem(targetNodeId)?.name}」（预计 ${daysPerHop * path.length} 天）。`, 'info');
    return { ok: true };
  }

  /** 驻地月度 AP 治理行动（消耗 1 AP，立刻改变星球 5 指标与 3D 演化档位！） */
  public performPlanetAction(
    nodeId: number,
    action: 'develop_economy' | 'patrol_security' | 'expand_industry' | 'fortify_defense' | 'fezzan_deal',
  ): { ok: boolean; message: string } {
    if (this.pendingEncounter) return { ok: false, message: '战区有未决会战，请先处置遇敌态势！' };
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）已耗尽，请推进至实况行军或进入下月。' };
    const sys = this.getSystem(nodeId);
    if (!sys) return { ok: false, message: '星系不存在' };

    if (action === 'fezzan_deal') {
      return this.executeFezzanAction('passage');
    }

    if (!this.canPlayerGovernNode(nodeId)) {
      const auth = this.getAuthorityProfile();
      return {
        ok: false,
        message: sys.owner !== this.playerFaction
          ? '仅可治理本阵营占领星系。'
          : `职权边界：当前任「${auth.officeTitle}」，仅可治理本人驻地「${this.getSystem(this.career.garrisonNodeId)?.name ?? '驻地'}」或直辖舰队停泊星系（晋升三长官/元帅可统筹全境）。`,
      };
    }

    const opBonus = 1 + (this.career.admiral.stats.operations / 100) * 0.45;
    const prevTier = sys.visualTier;
    let msg = '';

    if (action === 'develop_economy') {
      const gain = Math.round(10 * opBonus);
      sys.economy = Math.min(100, sys.economy + gain);
      sys.morale = Math.min(100, sys.morale + 4);
      msg = `在「${sys.name}」推进轨道商港与贸易开发：繁荣 +${gain}（当前 ${sys.economy}）`;
    } else if (action === 'patrol_security') {
      const gain = Math.round(12 * opBonus);
      sys.security = Math.min(100, sys.security + gain);
      sys.morale = Math.min(100, sys.morale + 3);
      sys.crisisActive = sys.security < 42;
      msg = `率巡逻艇清剿「${sys.name}」周边走私与海盗：治安 +${gain}（当前 ${sys.security}）`;
    } else if (action === 'expand_industry') {
      const gain = Math.round(10 * opBonus);
      sys.industry = Math.min(100, sys.industry + gain);
      msg = `扩建「${sys.name}」轨道造船厂坞台：工业 +${gain}（当前 ${sys.industry}）`;
    } else if (action === 'fortify_defense') {
      const gain = Math.round(11 * opBonus);
      sys.defense = Math.min(100, sys.defense + gain);
      msg = `部署「${sys.name}」轨道防御卫星与预警阵列：城防 +${gain}（当前 ${sys.defense}）`;
    }

    this.ap -= 1;
    sys.visualTier = computePlanetVisualTier(sys);
    this.awardMerits(45);
    if (action === 'patrol_security') this.checkCompleteDirective('security_patrol', nodeId);
    if (action === 'develop_economy') this.checkCompleteDirective('economy_audit', nodeId);

    if (sys.visualTier > prevTier) {
      msg += ` ★「${sys.name}」跃升至 Tier ${sys.visualTier} 级星际景观！`;
      this.logChronicle(msg, 'victory');
    } else {
      this.logChronicle(msg, 'info');
    }
    return { ok: true, message: msg };
  }

  /** 获取舰队硬编制上限（严守军阶上限，绝不可无限刷船！） */
  public getFleetMaxCap(fleetId: string): number {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl) return 6000;
    return getFleetMaxShipCap(fl);
  }

  /** 获取阵营全国兵工厂月产能汇总 */
  public getArsenalSummary(faction: V2Faction = this.playerFaction): MonthlyArsenalSummary {
    return computeMonthlyArsenalSummary(this.systems, faction);
  }

  /** 兼容旧快捷调用的船坞安全补编：严格受军阶编制上限 + 国家预备舰库 + 国库约束，彻底杜绝无限刷船！ */
  public reinforceFleet(fleetId: string): { ok: boolean; message: string } {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl || fl.faction !== this.playerFaction) return { ok: false, message: '无法整补该舰队' };
    const maxCap = getFleetMaxShipCap(fl);
    const curNorm = normalizeComposition(fl.composition);
    const curTotal = totalReserveShips(curNorm);
    const headroom = Math.max(0, maxCap - curTotal);
    if (headroom < 100) {
      return { ok: false, message: `「${fl.name}」已达当前军阶满编上限（${curTotal.toLocaleString()} / ${maxCap.toLocaleString()} 艘），不可继续增编！` };
    }
    const pool = this.reservePool[this.playerFaction];
    const target: ShipyardReservePool = { ...curNorm };
    let budget = Math.min(headroom, 1600);
    const weights: Array<[ShipClassKey, number]> = [
      ['battleships', 0.30],
      ['fastBattleships', fl.faction === 'empire' ? 0.16 : 0.08],
      ['cruisers', 0.24],
      ['destroyers', 0.16],
      ['carriers', 0.07],
      ['supplies', 0.07],
    ];
    let added = 0;
    for (const [k, w] of weights) {
      const want = Math.min(budget - added, Math.round((budget * w) / 50) * 50);
      const take = Math.min(pool[k], Math.max(0, want));
      target[k] += take;
      added += take;
    }
    if (added < 100) {
      return { ok: false, message: '国家预备舰库余量不足，请前往「3D 星际船坞」向兵工厂下达造船订单！' };
    }
    return this.reorganizeFleetComposition(fleetId, target);
  }

  /**
   * 3D 星际船坞 · 六舰种精细整编（一次性原子校验提交）：
   * 1. 严格校验军阶硬编制上限（准将 6k / 少将 10k / 中将 14k~15k / 上将~元帅 16k~20k）；
   * 2. 停泊于己方船坞/驻留基地/首都/要塞星系；
   * 3. 净增舰艇从国家预备舰库扣除，净减舰艇退回预备库调剂他队；
   * 4. 仅对净增舰艇收取合理整装整备费，并补满舰队补给。
   */
  public reorganizeFleetComposition(
    fleetId: string,
    targetRaw: LoreFleetComposition,
  ): { ok: boolean; message: string } {
    const fl = this.fleets.find((f) => f.id === fleetId);
    if (!fl || fl.faction !== this.playerFaction) return { ok: false, message: '未找到可整编的己方舰队。' };
    const auth = this.getAuthorityProfile();
    if (!auth.canAccessTreasury || !this.canPlayerControlFleet(fleetId)) {
      return { ok: false, message: '职权不足：仅独立提督（准将+）可整编直辖舰队，最高统帅层（T4）可整编全军。' };
    }
    if (fl.march) return { ok: false, message: '舰队正在星际航行途中，需停泊星港后方可整编。' };
    const sys = this.getSystem(fl.currentNodeId);
    const fac = sys ? deriveDefaultFacilities(sys) : null;
    if (!sys || sys.owner !== this.playerFaction || (!fac || (fac.stationBaseLevel < 1 && fac.arsenalLevel < 1 && sys.industry < 25))) {
      return { ok: false, message: '需停靠在具备驻留基地或兵工厂（工业 ≥ 25）的己方船坞星系。' };
    }

    const cur = normalizeComposition(fl.composition);
    const target = normalizeComposition(targetRaw);
    const targetTotal = totalReserveShips(target);
    const maxCap = getFleetMaxShipCap(fl);
    if (targetTotal < 200) {
      return { ok: false, message: '现役主力舰队总舰数不可低于 200 艘（如需撤编请使用「解散舰队」）。' };
    }
    if (targetTotal > maxCap) {
      return {
        ok: false,
        message: `超出军阶编制上限！司令「${fl.admiral.name}（${fl.admiral.rankName}）」最大编制为 ${maxCap.toLocaleString()} 艘，当前方案为 ${targetTotal.toLocaleString()} 艘。`,
      };
    }

    const pool = this.reservePool[this.playerFaction];
    let refitCost = 0;
    let totalAdded = 0;
    let totalReturned = 0;

    for (const spec of SHIP_CLASS_CATALOG) {
      const delta = target[spec.key] - cur[spec.key];
      if (delta > 0) {
        if (pool[spec.key] < delta) {
          return {
            ok: false,
            message: `国家预备舰库「${spec.name}」余量不足（需要 +${delta.toLocaleString()}，库存仅 ${pool[spec.key].toLocaleString()} 艘），请先向兵工厂下单造船。`,
          };
        }
        totalAdded += delta;
        refitCost += Math.round((delta / 100) * spec.refitPer100);
      } else if (delta < 0) {
        totalReturned += -delta;
      }
    }

    if (totalAdded === 0 && totalReturned === 0 && fl.supply >= 100) {
      return { ok: false, message: '编制未作调整且补给已满，无需签发整编令。' };
    }
    if (this.treasury[this.playerFaction] < refitCost) {
      return { ok: false, message: `国库军费不足整装费 ${refitCost.toLocaleString()}。` };
    }

    for (const spec of SHIP_CLASS_CATALOG) {
      const delta = target[spec.key] - cur[spec.key];
      pool[spec.key] = Math.max(0, pool[spec.key] - delta);
    }
    this.treasury[this.playerFaction] -= refitCost;
    fl.composition = { ...target };
    fl.supply = 100;
    if (totalAdded > 0) fl.morale = Math.min(100, fl.morale + 6);

    const msg = `⚓ 【船坞整编令签发】「${fl.name}」在${sys.name}船坞完成编成（总计 ${targetTotal.toLocaleString()}/${maxCap.toLocaleString()} 艘，调入 +${totalAdded.toLocaleString()} / 退库 -${totalReturned.toLocaleString()}，整备费 ${refitCost.toLocaleString()}）。`;
    this.logChronicle(msg, 'info');
    return { ok: true, message: msg };
  }

  /** 在己方兵工厂星系下达紧急造船订单（受当月兵工厂总产能上限约束，需 1~2 个月竣工交付至预备舰库！） */
  public placeShipbuildingOrder(
    nodeId: number,
    shipClass: ShipClassKey,
    count: number,
  ): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (auth.tier < 3) {
      return { ok: false, message: '职权不足：需独立提督（T3）或军政最高层（T4）方可向兵工厂下达造船订单。' };
    }
    const sys = this.getSystem(nodeId);
    if (!sys || sys.owner !== this.playerFaction) return { ok: false, message: '须指定本阵营控制的星系。' };
    const fac = deriveDefaultFacilities(sys);
    if (fac.arsenalLevel < 1) {
      return { ok: false, message: `「${sys.name}」尚未建成兵工厂，请先在总督府/军务省建设兵工厂或选择首都/重工业星系。` };
    }
    const cleanCount = Math.max(100, Math.round(count / 100) * 100);
    const summary = this.getArsenalSummary(this.playerFaction);
    const used = this.monthlyShipbuildUsed[this.playerFaction] ?? 0;
    if (used + cleanCount > summary.emergencyOrderCapacity) {
      return {
        ok: false,
        message: `超出本月全国兵工厂紧急造船产能上限（已用 ${used.toLocaleString()} / 上限 ${summary.emergencyOrderCapacity.toLocaleString()} 艘），请待下月或扩建兵工厂！`,
      };
    }
    const spec = getShipClassSpec(shipClass);
    const cost = Math.round((cleanCount / 100) * spec.costPer100);
    if (this.treasury[this.playerFaction] < cost) {
      return { ok: false, message: `国库军费不足造船经费 ${cost.toLocaleString()}。` };
    }

    this.treasury[this.playerFaction] -= cost;
    this.monthlyShipbuildUsed[this.playerFaction] = used + cleanCount;
    this.shipbuildOrders.unshift({
      id: `sb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      faction: this.playerFaction,
      nodeId: sys.id,
      nodeName: sys.name,
      shipClass,
      count: cleanCount,
      monthsRemaining: spec.buildMonths,
      totalMonths: spec.buildMonths,
      costPaid: cost,
      orderedDate: this.getDateLabel(),
    });
    const msg = `🏭 【兵工厂造船令】「${sys.name}」船坞接单建造 ${spec.name} ${cleanCount.toLocaleString()} 艘（耗费 ${cost.toLocaleString()}，工期 ${spec.buildMonths} 个月交付入预备库）。`;
    this.logChronicle(msg, 'info');
    return { ok: true, message: msg };
  }

  /** T4 最高统帅部：新建正规番号舰队（任命闲置将官为司令，从预备舰库划拨初始舰艇，1 AP） */
  public createNewFleet(
    commanderOfficerId: number,
    fleetName: string,
    nodeId: number,
    initialRaw: LoreFleetComposition,
  ): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (!auth.canCommandAllFleets) {
      return { ok: false, message: '职权不足：新建独立舰队建制须军政最高层（T4 元帅/三长官）批准。' };
    }
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）已耗尽。' };
    const off = this.officers.find(
      (o) => o.id === commanderOfficerId && o.faction === this.playerFaction && o.status === 'active' && o.assignment === 'garrison',
    );
    if (!off) return { ok: false, message: '须指定一名本阵营当前闲置待命的在籍军官出任司令。' };
    if (off.rankIndex < 7) {
      return { ok: false, message: `「${off.name}（${off.rankName}）」尚未晋升准将，不具备独立统率大舰队资格。` };
    }
    const sys = this.getSystem(nodeId);
    if (!sys || sys.owner !== this.playerFaction) return { ok: false, message: '须在本阵营星港组建新舰队。' };

    const init = normalizeComposition(initialRaw);
    const total = totalReserveShips(init);
    const maxCap = getFleetMaxShipCap({ faction: this.playerFaction, admiral: off.profile, composition: init });
    if (total < 1000) return { ok: false, message: '新建主力舰队至少需划拨 1,000 艘战舰。' };
    if (total > maxCap) return { ok: false, message: `超过司令军阶上限（${maxCap.toLocaleString()} 艘）。` };

    const pool = this.reservePool[this.playerFaction];
    for (const spec of SHIP_CLASS_CATALOG) {
      if (pool[spec.key] < init[spec.key]) {
        return { ok: false, message: `预备舰库「${spec.name}」不足（需 ${init[spec.key].toLocaleString()}，库存 ${pool[spec.key].toLocaleString()}）。` };
      }
    }
    const commissionCost = 1200;
    if (this.treasury[this.playerFaction] < commissionCost) {
      return { ok: false, message: `国库不足开府编成费 ${commissionCost.toLocaleString()}。` };
    }

    for (const spec of SHIP_CLASS_CATALOG) pool[spec.key] -= init[spec.key];
    this.treasury[this.playerFaction] -= commissionCost;
    this.ap -= 1;

    const fleetId = `fl_new_${this.nextFleetSeq++}`;
    const cleanName = fleetName.trim() || `${off.name}舰队`;
    const newFleet: StrategicFleetV2 = {
      id: fleetId,
      name: cleanName,
      faction: this.playerFaction,
      admiral: { ...off.profile },
      staff: [],
      staffNames: [],
      composition: { ...init },
      currentNodeId: sys.id,
      march: null,
      morale: 88,
      supply: 100,
      isPlayerCommanded: off.isPlayer,
      playerRoleInFleet: off.isPlayer ? 'commander' : undefined,
      recoveryDays: 0,
    };
    this.fleets.push(newFleet);
    off.assignment = 'fleet_commander';
    off.assignedFleetId = fleetId;
    off.nodeId = sys.id;

    const msg = `★ 【新舰队成军】在${sys.name}正式组建「${cleanName}」，任命【${off.name}·${off.rankName}】为司令官（现役 ${total.toLocaleString()} 艘）！`;
    this.logChronicle(msg, 'victory');
    return { ok: true, message: msg };
  }

  /** T4 最高统帅部：解散停泊舰队（全部现存舰艇完整退回预备舰库，司令与副官回待命池） */
  public disbandFleet(fleetId: string): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (!auth.canCommandAllFleets) {
      return { ok: false, message: '职权不足：解散正规舰队建制须军政最高层（T4）签署命令。' };
    }
    const idx = this.fleets.findIndex((f) => f.id === fleetId && f.faction === this.playerFaction);
    if (idx < 0) return { ok: false, message: '未找到指定己方舰队。' };
    const fl = this.fleets[idx];
    if (fl.march) return { ok: false, message: '行军中的舰队不可解散，请待其进港后再行撤编。' };
    if (fl.admiral.id === this.career.admiral.id) {
      return { ok: false, message: '不可解散主角本人直辖旗舰队。' };
    }
    const myCount = this.fleets.filter((f) => f.faction === this.playerFaction).length;
    if (myCount <= 1) return { ok: false, message: '不可解散本阵营最后一支现役舰队。' };

    const norm = normalizeComposition(fl.composition);
    const returned = totalReserveShips(norm);
    const pool = this.reservePool[this.playerFaction];
    for (const spec of SHIP_CLASS_CATALOG) pool[spec.key] += norm[spec.key];

    for (const off of this.officers) {
      if (off.assignedFleetId === fl.id) {
        off.assignment = 'garrison';
        off.assignedFleetId = null;
        off.staffSlotIndex = null;
        off.nodeId = fl.currentNodeId;
      }
    }
    this.fleets.splice(idx, 1);
    const msg = `【舰队撤编】「${fl.name}」已奉命解散，${returned.toLocaleString()} 艘战舰悉数退回国家预备舰库，原司令与副官转入待命名录。`;
    this.logChronicle(msg, 'politics');
    return { ok: true, message: msg };
  }

  /** 战略三大设施建设（兵工厂 / 防卫基地 / 驻留基地，需 1~2 月竣工） */
  public startFacilityConstruction(nodeId: number, kind: FacilityBuildKind): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (!this.canPlayerGovernNode(nodeId)) {
      return { ok: false, message: '仅可在本人有权治理的驻地/防区星系兴建战略设施。' };
    }
    if (kind === 'arsenal' && auth.tier < 3) {
      return { ok: false, message: '新建/扩建星系兵工厂需准将（T3）以上军政预算权限。' };
    }
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）不足。' };
    const sys = this.getSystem(nodeId);
    if (!sys || sys.owner !== this.playerFaction) return { ok: false, message: '须选择己方星系。' };

    const curFac = deriveDefaultFacilities(sys);
    const curLv = kind === 'arsenal' ? curFac.arsenalLevel : (kind === 'defense_base' ? curFac.defenseBaseLevel : curFac.stationBaseLevel);
    const spec = FACILITY_SPECS[kind];
    if (curLv >= spec.maxLevel) {
      return { ok: false, message: `「${sys.name}」的${spec.name}已达最高等级（Lv.${spec.maxLevel}）。` };
    }
    const alreadyBuilding = this.facilityOrders.some((o) => o.nodeId === nodeId && o.kind === kind && o.faction === this.playerFaction);
    if (alreadyBuilding) {
      return { ok: false, message: `「${sys.name}」已有正在施工的${spec.name}工程，请待竣工。` };
    }
    const cost = auth.canAccessTreasury ? Math.round(spec.costBase * (1 + curLv * 0.35)) : 0;
    if (cost > 0 && this.treasury[this.playerFaction] < cost) {
      return { ok: false, message: `国库军费不足基建经费 ${cost.toLocaleString()}。` };
    }

    if (cost > 0) this.treasury[this.playerFaction] -= cost;
    this.ap -= 1;
    this.facilityOrders.unshift({
      id: `fac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      faction: this.playerFaction,
      nodeId: sys.id,
      nodeName: sys.name,
      kind,
      targetLevel: curLv + 1,
      monthsRemaining: spec.buildMonths,
      totalMonths: spec.buildMonths,
      costPaid: cost,
      orderedDate: this.getDateLabel(),
    });
    this.awardMerits(70);
    const msg = `🏗 【战略基建开工】「${sys.name}」动工兴建「${spec.name} Lv.${curLv + 1}」（工期 ${spec.buildMonths} 个月，军功 +70）。`;
    this.logChronicle(msg, 'info');
    return { ok: true, message: msg };
  }

  /** T4 军务省/国防委：调整全国战时税率政策 */
  public setTaxPolicy(rate: TaxRatePolicy): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (!auth.canConductNationalFezzan) {
      return { ok: false, message: '仅军政最高层（T4）有权颁布全国战时税率政策。' };
    }
    this.taxPolicy[this.playerFaction] = rate;
    const label = rate === 'low' ? '轻税休养（税收 -15%，全境民心回升）' : rate === 'high' ? '战时重税（税收 +28%，治安/民心承压）' : '标准常税（财政与民生均衡）';
    const msg = `⚖ 【军务财政敕令】全阵营税率已调整为：${label}。`;
    this.logChronicle(msg, 'politics');
    return { ok: true, message: msg };
  }

  /** 作战参谋室 / 演训场：对直辖/停泊舰队实施实弹演训（-1 AP，大幅提振士气与战备，积攒军功） */
  public drillFleet(fleetId: string): { ok: boolean; message: string } {
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）已耗尽。' };
    const fl = this.fleets.find((f) => f.id === fleetId && f.faction === this.playerFaction);
    if (!fl) return { ok: false, message: '未找到指定己方舰队。' };
    if (!this.canPlayerControlFleet(fleetId) && this.career.servingFleetId !== fleetId) {
      return { ok: false, message: '仅可对自己直辖或任职参谋的舰队组织实弹演训。' };
    }
    if (fl.march) return { ok: false, message: '行军途中无法开展演训。' };
    this.ap -= 1;
    fl.morale = Math.min(100, fl.morale + 14);
    fl.supply = Math.min(100, fl.supply + 15);
    this.awardMerits(75);
    const msg = `⚔ 【实弹演训完成】「${fl.name}」完成阵型切换与炮火协同演练（士气 → ${fl.morale}%，补给 → ${fl.supply}%，个人军功 +75）。`;
    this.logChronicle(msg, 'info');
    return { ok: true, message: msg };
  }

  /** 统帅作战本部：立案跨星系多舰队协同「军事作战计划」（T3/T4） */
  public createJointOperationPlan(
    targetNodeId: number,
    fleetIds: string[],
    title?: string,
  ): { ok: boolean; message: string } {
    const auth = this.getAuthorityProfile();
    if (auth.tier < 3) return { ok: false, message: '仅准将以上独立提督（T3+）可拟定军事作战计划。' };
    const sys = this.getSystem(targetNodeId);
    if (!sys) return { ok: false, message: '目标星系不存在。' };
    const validFleets = fleetIds.filter((fid) => this.fleets.some((f) => f.id === fid && f.faction === this.playerFaction && !f.march));
    if (validFleets.length === 0) return { ok: false, message: '请至少勾选 1 支停泊待命的己方舰队参战。' };
    const opTitle = title?.trim() || `「${sys.name}」联合攻略作战`;
    this.operationPlans.unshift({
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      faction: this.playerFaction,
      title: opTitle,
      targetNodeId: sys.id,
      targetNodeName: sys.name,
      fleetIds: validFleets,
      status: 'planned',
      createdDate: this.getDateLabel(),
    });
    const msg = `📋 【作战计划立案】统帅作战本部登记「${opTitle}」，编入 ${validFleets.length} 支参战舰队指向「${sys.name}」。`;
    this.logChronicle(msg, 'info');
    return { ok: true, message: msg };
  }

  /** 签发执行作战计划：一键令全部参战舰队同步启航！ */
  public launchJointOperationPlan(planId: string): { ok: boolean; message: string } {
    const plan = this.operationPlans.find((p) => p.id === planId && p.faction === this.playerFaction);
    if (!plan || plan.status !== 'planned') return { ok: false, message: '该作战计划不可重复签发。' };
    const auth = this.getAuthorityProfile();
    let moved = 0;
    for (const fid of plan.fleetIds) {
      const canForce = auth.canCommandAllFleets || this.canPlayerControlFleet(fid);
      const res = this.orderFleetMove(fid, plan.targetNodeId, canForce);
      if (res.ok) moved++;
    }
    if (moved === 0) {
      return { ok: false, message: '参战舰队航路受阻（可能费沙未通行或舰队正在途中），计划暂缓执行。' };
    }
    plan.status = 'launched';
    const msg = `🚀 【作战计划发动】「${plan.title}」正式出击！${moved}/${plan.fleetIds.length} 支参战主力同步跃迁指向「${plan.targetNodeName}」！`;
    this.logChronicle(msg, 'battle');
    return { ok: true, message: msg };
  }

  public cancelJointOperationPlan(planId: string): void {
    const plan = this.operationPlans.find((p) => p.id === planId);
    if (plan && plan.status === 'planned') plan.status = 'cancelled';
  }

  /** 切换双节奏模式：从月度 AP 阶段切入实时行军，或恢复实时流动（若有未决正面接敌星域则强制进入战前指挥台！） */
  public startCampaignRealtime(): void {
    if (this.pendingEncounter || this.winnerFaction) return;
    // 4EX 强制接敌守门：本人身处交战星域或最高统帅有未决前线接敌，启动推演立刻打响，绝不跳过！
    const contested = this.getContestedNodeIds();
    const mandatoryNid = contested.find((nid) => this.isPlayerPresentAtNode(nid));
    if (mandatoryNid !== undefined) {
      this.triggerEncounter(mandatoryNid, this.playerFaction, { deferrable: false });
      return;
    }
    const supremeNid = contested.find((nid) => this.canPlayerEngageNode(nid));
    if (supremeNid !== undefined) {
      this.triggerEncounter(supremeNid, this.playerFaction, { deferrable: false });
      return;
    }
    this.clockMode = 'campaign_realtime';
    this.realtimePaused = false;
  }

  public toggleRealtimePause(): void {
    if (this.clockMode === 'monthly_ap') {
      this.startCampaignRealtime();
      return;
    }
    this.realtimePaused = !this.realtimePaused;
  }

  /** 实时行军帧步进（默认 1x ≈ 每秒推进 2.2 游戏天；月末自动切回月度 AP 汇报！） */
  public stepRealtime(dtSec: number): void {
    if (this.clockMode !== 'campaign_realtime' || this.realtimePaused || this.pendingEncounter || this.winnerFaction) {
      return;
    }
    const daysPerSec = 2.2 * this.realtimeSpeed;
    this.dayAccum += dtSec * daysPerSec;
    while (this.dayAccum >= 1) {
      this.dayAccum -= 1;
      this.advanceOneDay();
      if (this.pendingEncounter || (this.clockMode as StrategicClockMode) === 'monthly_ap' || this.winnerFaction) {
        this.dayAccum = 0;
        break;
      }
    }
  }

  private advanceOneDay(): void {
    this.day += 1;

    // 1. 推进所有在途舰队
    for (const fl of this.fleets) {
      if (fl.recoveryDays > 0) fl.recoveryDays = Math.max(0, fl.recoveryDays - 1);
      if (!fl.march) {
        const sys = this.getSystem(fl.currentNodeId);
        if (sys && sys.owner === fl.faction && sys.inSupply) {
          fl.supply = Math.min(100, fl.supply + 3);
        } else {
          fl.supply = Math.max(15, fl.supply - 1.5);
        }
        continue;
      }

      fl.march.progress += 1 / Math.max(1, fl.march.daysPerHop);
      fl.supply = Math.max(20, fl.supply - 0.6);

      if (fl.march.progress >= 1) {
        fl.currentNodeId = fl.march.toNodeId;
        this.syncFleetOfficersNode(fl, fl.currentNodeId);
        const arrivedNode = this.getSystem(fl.currentNodeId)!;
        const restPath = fl.march.path.slice(1);

        // 检查该星系是否遭遇敌军或敌方要塞/星系
        const enemyAtNode = this.fleets.filter(
          (other) => other.faction !== fl.faction && !other.march && other.currentNodeId === fl.currentNodeId && totalLoreShipsOf(other.composition) > 0,
        );
        const isHostileFortress = arrivedNode.kind === 'fortress' && arrivedNode.owner !== fl.faction && arrivedNode.owner !== 'neutral';

        if (enemyAtNode.length > 0 || isHostileFortress) {
          fl.march = null;
          this.triggerEncounter(fl.currentNodeId, fl.faction);
          return;
        }

        // 无敌军驻守的敌方普通星系 → 直接占领！
        if (arrivedNode.owner !== fl.faction && arrivedNode.owner !== 'neutral') {
          arrivedNode.owner = fl.faction;
          arrivedNode.security = Math.max(25, arrivedNode.security - 18);
          arrivedNode.crisisActive = arrivedNode.security < 42;
          arrivedNode.visualTier = computePlanetVisualTier(arrivedNode);
          this.recomputeSupplyNetwork();
          this.logChronicle(
            `★ 【${fl.name}】不战而克「${arrivedNode.name}」，${fl.faction === 'empire' ? '帝国' : '同盟'}星域疆界扩展！`,
            fl.faction === this.playerFaction ? 'victory' : 'alert',
          );
          this.checkVictoryCondition();
        }

        if (restPath.length > 0) {
          const nextId = restPath[0];
          const nextSys = this.getSystem(nextId)!;
          const dist = Math.hypot(nextSys.x - arrivedNode.x, nextSys.z - arrivedNode.z);
          const mobFactor = 1.25 - (fl.admiral.stats.mobility / 100) * 0.45;
          fl.march = {
            fromNodeId: fl.currentNodeId,
            toNodeId: nextId,
            path: restPath,
            progress: 0,
            daysPerHop: Math.max(4, Math.round((dist / 32) * mobFactor)),
          };
        } else {
          fl.march = null;
          this.logChronicle(`【${fl.name}】顺利抵达「${arrivedNode.name}」并转入戒备。`, 'info');
        }
      }
    }

    // 2. 双边 AI 舰队战略决策（帝国与同盟所有非玩家直辖主力均自主推进/防卫！）
    this.aiThinkCooldownDays -= 1;
    if (this.aiThinkCooldownDays <= 0) {
      this.aiThinkCooldownDays = 10;
      this.runStrategicAIStep('empire');
      this.runStrategicAIStep('alliance');
    }

    // 2.5 清理星图上所有尚未决出胜负的对峙星域：有玩家在场/最高统帅则立即强制弹出战前指挥台，否则由双边 AI 自主决战并播报战讯！
    this.remoteBattleCooldownDays -= 1;
    if (this.remoteBattleCooldownDays <= 0) {
      this.remoteBattleCooldownDays = 3;
      const contested = this.getContestedNodeIds();
      const playerNid = contested.find((nid) => this.isPlayerPresentAtNode(nid))
        ?? contested.find((nid) => this.canPlayerEngageNode(nid));
      if (playerNid !== undefined) {
        this.triggerEncounter(playerNid, this.playerFaction, { deferrable: false });
        return;
      }
      for (const nid of contested) {
        this.autoResolveRemoteAiClash(nid);
        if (this.winnerFaction) return;
        break;
      }
    }

    // 3. 月末结算 → 切回「月度 AP 治理阶段」
    if (this.day > 30) {
      this.day = 1;
      this.month += 1;
      if (this.month > 12) {
        this.month = 1;
        this.year += 1;
      }
      this.runMonthlySettlement();
    }
  }

  private runMonthlySettlement(): void {
    const taxMul = (fac: V2Faction) => (this.taxPolicy[fac] === 'low' ? 0.85 : (this.taxPolicy[fac] === 'high' ? 1.28 : 1.0));
    let empInc = 0;
    let allInc = 0;
    for (const s of this.systems) {
      if (s.owner === 'empire') {
        empInc += Math.round((s.economy * 12 + s.industry * 5) * taxMul('empire'));
        if (this.taxPolicy.empire === 'low') s.morale = Math.min(100, s.morale + 2);
        else if (this.taxPolicy.empire === 'high') {
          s.morale = Math.max(15, s.morale - 3);
          s.security = Math.max(15, s.security - 3);
          s.crisisActive = s.security < 42;
        }
      } else if (s.owner === 'alliance') {
        allInc += Math.round((s.economy * 12 + s.industry * 5) * taxMul('alliance'));
        if (this.taxPolicy.alliance === 'low') s.morale = Math.min(100, s.morale + 2);
        else if (this.taxPolicy.alliance === 'high') {
          s.morale = Math.max(15, s.morale - 3);
          s.security = Math.max(15, s.security - 3);
          s.crisisActive = s.security < 42;
        }
      }
    }
    this.treasury.empire += empInc;
    this.treasury.alliance += allInc;
    this.maxAp = this.career.admiral.stats.operations >= 85 ? 4 : 3;
    this.ap = this.maxAp;
    this.clockMode = 'monthly_ap';
    this.realtimePaused = true;
    this.monthlyShipbuildUsed = { empire: 0, alliance: 0 };

    // 0. 兵工厂月度自然产舰交付至双方预备舰库 + 结算在建船坞订单 & 战略基建工程！
    for (const fac of ['empire', 'alliance'] as const) {
      const ar = computeMonthlyArsenalSummary(this.systems, fac);
      const pool = this.reservePool[fac];
      for (const spec of SHIP_CLASS_CATALOG) {
        pool[spec.key] = Math.min(36000, pool[spec.key] + ar.passiveMonthlyOutput[spec.key]);
      }
    }
    const nextSbOrders: ShipbuildingOrderV2[] = [];
    for (const ord of this.shipbuildOrders) {
      ord.monthsRemaining -= 1;
      if (ord.monthsRemaining <= 0) {
        this.reservePool[ord.faction][ord.shipClass] += ord.count;
        if (ord.faction === this.playerFaction) {
          const sp = getShipClassSpec(ord.shipClass);
          this.logChronicle(`⚓ 【造船竣工入库】「${ord.nodeName}」兵工厂交付 ${sp.name} ${ord.count.toLocaleString()} 艘至国家预备舰库！`, 'victory');
        }
      } else {
        nextSbOrders.push(ord);
      }
    }
    this.shipbuildOrders = nextSbOrders;

    const nextFacOrders: FacilityBuildOrderV2[] = [];
    for (const fo of this.facilityOrders) {
      fo.monthsRemaining -= 1;
      if (fo.monthsRemaining <= 0) {
        const s = this.getSystem(fo.nodeId);
        if (s && s.owner === fo.faction) {
          if (fo.kind === 'arsenal') {
            s.arsenalLevel = fo.targetLevel;
            s.industry = Math.min(100, s.industry + 12);
          } else if (fo.kind === 'defense_base') {
            s.defenseBaseLevel = fo.targetLevel;
            s.defense = Math.min(100, s.defense + 14);
          } else {
            s.stationBaseLevel = fo.targetLevel;
            s.economy = Math.min(100, s.economy + 8);
          }
          s.visualTier = computePlanetVisualTier(s);
          if (fo.faction === this.playerFaction) {
            this.logChronicle(`🏗 【战略基建竣工】「${s.name}」${FACILITY_SPECS[fo.kind].name} 正式晋升 Lv.${fo.targetLevel}！`, 'victory');
          }
        }
      } else {
        nextFacOrders.push(fo);
      }
    }
    this.facilityOrders = nextFacOrders;

    void this.refreshMonthlyCampaignDoctrine('empire');
    void this.refreshMonthlyCampaignDoctrine('alliance');

    // 刷新本月人脉互动状态与重伤休养倒计时
    for (const rel of this.relations) rel.interactedThisMonth = false;
    if (this.career.woundedMonthsLeft > 0) {
      this.career.woundedMonthsLeft -= 1;
      if (this.career.woundedMonthsLeft === 0) {
        this.career.isWoundedOrDemoted = false;
        this.logChronicle(`【伤愈复出】${this.career.admiral.name} 休整期满，重新恢复战备指挥权！`, 'victory');
      }
    }

    // 1. 衰减情报工作侦明节点倒计时，并检查按身份分流的「历史引力 + IF 分岔」大事件
    for (const [nidStr, rem] of Object.entries(this.reconRevealedNodes)) {
      const nid = Number(nidStr);
      if (rem <= 1) delete this.reconRevealedNodes[nid];
      else this.reconRevealedNodes[nid] = rem - 1;
    }

    const curAuth = this.getAuthorityProfile();
    if (!this.pendingHistoryEvent) {
      const hist = evaluateHistoryGravityEvent({
        year: this.year,
        month: this.month,
        playerFaction: this.playerFaction,
        playerName: this.career.admiral.name,
        playerRankIndex: this.career.rankIndex,
        playerRankName: this.career.rankName,
        authorityTier: curAuth.tier,
        systems: this.systems,
        fezzanEmpireOpen: this.fezzan.empirePassage,
        fezzanAllianceOpen: this.fezzan.alliancePassage,
        triggeredIds: this.triggeredHistoryIds,
      });
      if (hist) this.pendingHistoryEvent = hist;
    }

    // 2. 每月为驻地星系刷新一桩突发治理事件链，并为 T1/T2 刷新本月直属上司军令
    if (!this.activeIncident) {
      this.triggerGarrisonIncident(this.career.garrisonNodeId);
      if (isLLMBrainActive()) {
        void this.tryUpgradeIncidentWithLLM(this.career.garrisonNodeId);
      }
    }
    this.generateMonthlyDirective();

    // 3. 生涯服役月数、军议冷却与费沙暗流倒计时结算
    this.career.totalMonthsServed = (this.career.totalMonthsServed ?? 0) + 1;
    this.career.councilSubmittedThisMonth = false;
    if ((this.fezzan.intelRevealedMonths ?? 0) > 0) {
      this.fezzan.intelRevealedMonths = Math.max(0, (this.fezzan.intelRevealedMonths ?? 0) - 1);
    }
    if ((this.fezzan.enemyEmbargoMonths ?? 0) > 0) {
      this.fezzan.enemyEmbargoMonths = Math.max(0, (this.fezzan.enemyEmbargoMonths ?? 0) - 1);
    }
    const myDebtKey = this.playerFaction === 'empire' ? 'empireDebt' : 'allianceDebt';
    const curDebt = this.fezzan[myDebtKey] ?? 0;
    if (curDebt > 0) {
      const repay = Math.min(curDebt, 400);
      this.treasury[this.playerFaction] = Math.max(0, this.treasury[this.playerFaction] - repay);
      this.fezzan[myDebtKey] = curDebt - repay;
    }

    const myInc = this.playerFaction === 'empire' ? empInc : allInc;
    this.logChronicle(
      `【月度结算 · ${this.year}年${this.month}月】本阵营税收 +${myInc.toLocaleString()}，行动点已恢复至 ${this.ap}/${this.maxAp}。`,
      'info',
    );
    this.onAutoSaveNeeded?.();
  }

  /** 费沙自治领黑市 / 情报 / 借贷 / 借道 / 封锁外交统一执行器（严格按官职分权！） */
  public executeFezzanAction(action: FezzanActionKind): { ok: boolean; message: string } {
    if (this.pendingEncounter) return { ok: false, message: '战区有未决会战，请先处置遇敌态势！' };
    const auth = this.getAuthorityProfile();
    if (action === 'buy_intel') {
      if (!auth.canBuyFezzanIntel) {
        return { ok: false, message: `职权不足：采购费沙绝密全图军情需晋升独立提督（准将 T3），基层军官请在星图执行「情报工作」侦察前线。` };
      }
    } else if (!auth.canConductNationalFezzan) {
      return { ok: false, message: `职权不足：费沙借道密约、战时国债与外交封锁属国家最高政略，仅三长官/元帅（T4）有权决断！` };
    }
    const isEmp = this.playerFaction === 'empire';
    const relKey = isEmp ? 'empireRelation' : 'allianceRelation';
    const debtKey = isEmp ? 'empireDebt' : 'allianceDebt';
    const myRel = this.fezzan[relKey];
    const hasOriginDiscount = this.career.origin === 'imp_fezzan_envoy' || this.career.origin === 'all_fezzan_merchant' || myRel >= 75;
    const discountMul = hasOriginDiscount ? 0.75 : 1.0;

    if (action === 'passage') {
      if ((isEmp && this.fezzan.empirePassage) || (!isEmp && this.fezzan.alliancePassage)) {
        return { ok: false, message: '我方已取得费沙回廊借道权，无需重复签约。' };
      }
      if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）不足。' };
      const cost = Math.round(2400 * discountMul);
      if (this.treasury[this.playerFaction] < cost) {
        return { ok: false, message: `国库军费不足 ${cost.toLocaleString()}，无法签订费沙借道密约。` };
      }
      this.treasury[this.playerFaction] -= cost;
      this.ap -= 1;
      if (isEmp) this.fezzan.empirePassage = true;
      else this.fezzan.alliancePassage = true;
      this.fezzan[relKey] = Math.min(100, myRel + 20);
      this.recomputeSupplyNetwork();
      this.awardMerits(85);
      const msg = `与费沙自治领签订密约（花费 ${cost.toLocaleString()}）：获得费沙回廊舰队借道权与补给中转许可！`;
      this.logChronicle(msg, 'politics');
      return { ok: true, message: msg };
    }

    if (action === 'buy_intel') {
      if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）不足。' };
      const cost = Math.round(1200 * discountMul);
      if (this.treasury[this.playerFaction] < cost) {
        return { ok: false, message: `国库军费不足 ${cost.toLocaleString()}，无法采购费沙绝密军情。` };
      }
      this.treasury[this.playerFaction] -= cost;
      this.ap -= 1;
      this.fezzan[relKey] = Math.min(100, myRel + 8);
      this.fezzan.intelRevealedMonths = Math.max(this.fezzan.intelRevealedMonths ?? 0, 3);
      this.career.admiral.stats.intelligence = Math.min(100, this.career.admiral.stats.intelligence + 1);
      this.syncProtagonistStatsToFleet();
      this.awardMerits(65);
      const enemyFac: V2Faction = isEmp ? 'alliance' : 'empire';
      const enemyFleets = this.fleets.filter((f) => f.faction === enemyFac);
      const enemyTotalShips = enemyFleets.reduce((s, f) => s + totalLoreShipsOf(f.composition), 0);
      const topFleet = [...enemyFleets].sort((a, b) => totalLoreShipsOf(b.composition) - totalLoreShipsOf(a.composition))[0];
      const topLoc = topFleet ? (this.getSystem(topFleet.currentNodeId)?.name ?? '未知') : '未知';
      const msg = `【费沙绝密军情 · 3个月有效】敌军国库 ${this.treasury[enemyFac].toLocaleString()}、总兵力 ${enemyFleets.length} 支 / ${enemyTotalShips.toLocaleString()} 艘；头号主力【${topFleet?.name ?? '无'}】现驻「${topLoc}」！（情报 +1）`;
      this.logChronicle(msg, 'politics');
      return { ok: true, message: msg };
    }

    if (action === 'merchant_loan') {
      const curDebt = this.fezzan[debtKey] ?? 0;
      if (curDebt >= 12000) return { ok: false, message: '费沙财团授信已达上限（12,000），请先清偿部分债务。' };
      this.treasury[this.playerFaction] += 5000;
      this.fezzan[debtKey] = curDebt + 5600;
      this.fezzan[relKey] = Math.min(100, myRel + 6);
      const msg = `向费沙商业银团发行战时密债：国库立刻到账 +5,000（本息合计 5,600，每月自动偿还 400 或随时提前结清）。`;
      this.logChronicle(msg, 'politics');
      return { ok: true, message: msg };
    }

    if (action === 'repay_loan') {
      const curDebt = this.fezzan[debtKey] ?? 0;
      if (curDebt <= 0) return { ok: false, message: '我方当前无费沙债务。' };
      const pay = Math.min(curDebt, this.treasury[this.playerFaction]);
      if (pay <= 0) return { ok: false, message: '国库不足，暂无法还款。' };
      this.treasury[this.playerFaction] -= pay;
      this.fezzan[debtKey] = curDebt - pay;
      if (this.fezzan[debtKey] === 0) {
        this.fezzan[relKey] = Math.min(100, myRel + 10);
        this.awardMerits(40);
      }
      const msg = this.fezzan[debtKey] === 0
        ? `一次性结清费沙战时债务（${pay.toLocaleString()}），费沙信用与关系大幅提升！`
        : `提前偿还费沙债务 ${pay.toLocaleString()}，剩余欠款 ${this.fezzan[debtKey]?.toLocaleString()}。`;
      this.logChronicle(msg, 'info');
      return { ok: true, message: msg };
    }

    // bribe_embargo: 外交施压封锁敌方费沙借道
    if (this.ap <= 0) return { ok: false, message: '本月行动点（AP）不足。' };
    if (myRel < 60) return { ok: false, message: `需与费沙关系 ≥ 60 方可运作商路封锁（当前 ${myRel}）。` };
    const cost = Math.round(3200 * discountMul);
    if (this.treasury[this.playerFaction] < cost) {
      return { ok: false, message: `国库不足 ${cost.toLocaleString()}。` };
    }
    this.treasury[this.playerFaction] -= cost;
    this.ap -= 1;
    if (isEmp) this.fezzan.alliancePassage = false;
    else this.fezzan.empirePassage = false;
    this.fezzan.enemyEmbargoMonths = 6;
    this.recomputeSupplyNetwork();
    this.awardMerits(110);
    const msg = `费沙暗流斡旋成功！敌军费沙回廊通行许可已被中止（封锁期 6 个月），我方赢得战略主动权！`;
    this.logChronicle(msg, 'victory');
    return { ok: true, message: msg };
  }

  /** 统帅部军议提案（1 AP，每月 1 次）：仅准将以上独立提督（T3）与最高统帅（T4）有列席提案权！ */
  public submitCouncilProposal(kind: CouncilProposalKind): CouncilProposalResultV2 {
    if (this.pendingEncounter) {
      return { ok: false, approved: false, supportPct: 0, message: '战区有未决遭遇战，请先处置！', supporters: [] };
    }
    const auth = this.getAuthorityProfile();
    if (!auth.canSubmitCouncil) {
      return {
        ok: false,
        approved: false,
        supportPct: 0,
        message: `职权不足：统帅部军议仅准将以上将官（T3+）有列席提案权；当前任「${auth.officeTitle}」，请先专注驻地执勤或向直属司令献策！`,
        supporters: [],
      };
    }
    if (this.ap <= 0) {
      return { ok: false, approved: false, supportPct: 0, message: '本月行动点（AP）已耗尽。', supporters: [] };
    }
    if (this.career.councilSubmittedThisMonth) {
      return { ok: false, approved: false, supportPct: 0, message: '本月已向统帅部提交过军议提案，请待下月再议。', supporters: [] };
    }

    const st = this.career.admiral.stats;
    const rankScore = Math.min(34, this.career.rankIndex * 3.1);
    const highAff = this.relations.filter((r) => r.affinity >= 55);
    const supporterNames = highAff.slice(0, 4).map((r) => r.admiral.name);
    const socialScore = Math.min(28, highAff.length * 6 + this.career.recommendations * 7);
    const statMetric = kind === 'offensive_push'
      ? (st.attack + st.tactics) * 0.24
      : kind === 'fortress_bastion'
        ? (st.defense + st.command) * 0.24
        : kind === 'logistics_surge'
          ? (st.operations + st.command) * 0.24
          : (st.intelligence + st.tactics) * 0.24;
    const supportPct = Math.max(25, Math.min(98, Math.round(rankScore + socialScore + statMetric)));
    const approved = supportPct >= 52;

    this.ap -= 1;
    this.career.councilSubmittedThisMonth = true;

    if (!approved) {
      this.awardMerits(25);
      const msg = `军议提案支持率仅 ${supportPct}%（需 ≥52%），暂遭搁置。建议多拜访名将拉近人脉或提升资历后再度进言。（仍获资历功勋 +25）`;
      this.logChronicle(msg, 'politics');
      return { ok: true, approved: false, supportPct, message: msg, supporters: supporterNames };
    }

    let detail = '';
    if (kind === 'offensive_push') {
      // 调动一支己方空闲主力舰队向敌方前线推进
      const allyIdle = this.fleets.find((f) => f.faction === this.playerFaction && !f.isPlayerCommanded && !f.march && totalLoreShipsOf(f.composition) >= 2500);
      let movedDesc = '全军士气振奋（己方主力士气 +8）';
      if (allyIdle) {
        const cur = this.getSystem(allyIdle.currentNodeId);
        const enemyTarget = cur?.connections
          .map((id) => this.getSystem(id)!)
          .find((s) => s && s.owner !== this.playerFaction && s.owner !== 'neutral');
        if (enemyTarget) {
          this.orderFleetMove(allyIdle.id, enemyTarget.id, true);
          movedDesc = `友军【${allyIdle.name}】已奉统帅部令进军「${enemyTarget.name}」`;
        }
      }
      for (const f of this.fleets) {
        if (f.faction === this.playerFaction) f.morale = Math.min(100, f.morale + 8);
      }
      detail = `「前线攻势作战提案」获批：${movedDesc}！`;
    } else if (kind === 'fortress_bastion') {
      const myKeySys = this.systems.filter((s) => s.owner === this.playerFaction && (s.kind === 'fortress' || s.kind === 'capital' || s.id === this.career.garrisonNodeId));
      for (const s of myKeySys) {
        s.defense = Math.min(100, s.defense + 8);
        s.security = Math.min(100, s.security + 6);
        s.crisisActive = s.security < 42;
      }
      detail = `「要塞与枢轴防线整备案」获批：${myKeySys.length} 处要冲城防 +8、治安 +6！`;
    } else if (kind === 'logistics_surge') {
      this.treasury[this.playerFaction] += 2400;
      for (const f of this.fleets) {
        if (f.faction === this.playerFaction) f.supply = 100;
      }
      detail = `「战时特别军费与后勤增拨案」获批：国库拨款 +2,400，全军补给恢复至 100%！`;
    } else {
      this.fezzan.intelRevealedMonths = Math.max(this.fezzan.intelRevealedMonths ?? 0, 2);
      this.career.admiral.stats.intelligence = Math.min(100, this.career.admiral.stats.intelligence + 1);
      this.syncProtagonistStatsToFleet();
      detail = `「全星域反谍与侦察网扩编案」获批：掌握 2 个月敌军动向，情报属性 +1！`;
    }

    for (const rel of highAff.slice(0, 3)) {
      rel.affinity = Math.min(100, rel.affinity + 3);
    }
    this.awardMerits(115);
    const msg = `★ 统帅部军议通过（支持率 ${supportPct}%）！${detail}（功勋 +115）`;
    this.logChronicle(msg, 'victory');
    const councilPeer = highAff[0] ?? this.relations[0];
    if (councilPeer) {
      void this.recordAsyncDialogueReaction(councilPeer.admiral, councilPeer.affinity, 'council', `统帅部军议投票表决：${detail}`);
    }
    return { ok: true, approved: true, supportPct, message: msg, supporters: supporterNames };
  }

  /** 导出 100% 无损战略 V2 存档 JSON 结构 */
  public exportSaveData(): StrategicV2SaveData {
    return JSON.parse(JSON.stringify({
      version: 1,
      scenarioId: this.scenarioId,
      playerFaction: this.playerFaction,
      year: this.year,
      month: this.month,
      day: this.day,
      clockMode: this.clockMode,
      ap: this.ap,
      maxAp: this.maxAp,
      realtimePaused: this.realtimePaused,
      realtimeSpeed: this.realtimeSpeed,
      dayAccum: this.dayAccum,
      systems: this.systems,
      fleets: this.fleets,
      officers: this.officers,
      career: this.career,
      treasury: this.treasury,
      fezzan: this.fezzan,
      pendingEncounter: this.pendingEncounter,
      winnerFaction: this.winnerFaction,
      chronicle: this.chronicle.slice(0, 120),
      relations: this.relations,
      activeIncident: this.activeIncident,
      pendingHistoryEvent: this.pendingHistoryEvent,
      historyForks: this.historyForks,
      triggeredHistoryIds: Array.from(this.triggeredHistoryIds),
      usedIncidentTemplates: Array.from(this.usedIncidentTemplates),
      incidentSeed: this.incidentSeed,
      nextLogId: this.nextLogId,
      nextFleetSeq: this.nextFleetSeq,
      aiThinkCooldownDays: this.aiThinkCooldownDays,
      reconRevealedNodes: { ...this.reconRevealedNodes },
      unlockedSocialIds: Array.from(this.unlockedSocialIds),
      recentDialogues: this.recentDialogues.slice(0, 12),
      activeDirective: this.activeDirective,
      reservePool: this.reservePool,
      shipbuildOrders: this.shipbuildOrders,
      facilityOrders: this.facilityOrders,
      operationPlans: this.operationPlans.slice(0, 20),
      warChronicle: this.warChronicle.slice(0, 30),
      monthlyDoctrine: this.monthlyDoctrine,
      taxPolicy: this.taxPolicy,
      monthlyShipbuildUsed: this.monthlyShipbuildUsed,
    })) as StrategicV2SaveData;
  }

  /** 从 V2 存档 JSON 完整无损还原战役全部状态 */
  public importSaveData(data: StrategicV2SaveData): void {
    const snap = JSON.parse(JSON.stringify(data)) as StrategicV2SaveData;
    this.scenarioId = snap.scenarioId;
    this.playerFaction = snap.playerFaction;
    this.year = snap.year;
    this.month = snap.month;
    this.day = snap.day;
    this.clockMode = snap.clockMode;
    this.ap = snap.ap;
    this.maxAp = snap.maxAp;
    this.realtimePaused = true;
    this.realtimeSpeed = snap.realtimeSpeed ?? 1;
    this.dayAccum = snap.dayAccum ?? 0;
    this.systems = snap.systems ?? [];
    this.fleets = snap.fleets ?? [];
    this.officers = snap.officers ?? [];
    this.career = snap.career;
    this.treasury = snap.treasury ?? { empire: 18500, alliance: 15200 };
    this.fezzan = {
      empirePassage: Boolean(snap.fezzan?.empirePassage),
      alliancePassage: Boolean(snap.fezzan?.alliancePassage),
      empireRelation: snap.fezzan?.empireRelation ?? 55,
      allianceRelation: snap.fezzan?.allianceRelation ?? 55,
      empireDebt: snap.fezzan?.empireDebt ?? 0,
      allianceDebt: snap.fezzan?.allianceDebt ?? 0,
      intelRevealedMonths: snap.fezzan?.intelRevealedMonths ?? 0,
      enemyEmbargoMonths: snap.fezzan?.enemyEmbargoMonths ?? 0,
    };
    this.pendingEncounter = snap.pendingEncounter
      ? {
          ...snap.pendingEncounter,
          involvement: snap.pendingEncounter.involvement ?? 'frontline_mandatory',
          canRetreat: snap.pendingEncounter.canRetreat ?? false,
          canDeferToMap: snap.pendingEncounter.canDeferToMap ?? false,
        }
      : null;
    this.winnerFaction = snap.winnerFaction ?? null;
    this.chronicle = snap.chronicle ?? [];
    this.relations = snap.relations ?? [];
    this.activeIncident = snap.activeIncident ?? null;
    this.pendingHistoryEvent = snap.pendingHistoryEvent ?? null;
    this.historyForks = snap.historyForks ?? [];
    this.triggeredHistoryIds = new Set(snap.triggeredHistoryIds ?? []);
    this.usedIncidentTemplates = new Set(snap.usedIncidentTemplates ?? []);
    this.incidentSeed = snap.incidentSeed ?? (this.year * 100 + this.month);
    this.nextLogId = snap.nextLogId ?? (this.chronicle.length + 1);
    this.nextFleetSeq = snap.nextFleetSeq ?? (this.fleets.length + 1);
    this.aiThinkCooldownDays = snap.aiThinkCooldownDays ?? 10;
    this.reconRevealedNodes = snap.reconRevealedNodes ? { ...snap.reconRevealedNodes } : {};
    this.unlockedSocialIds = new Set(snap.unlockedSocialIds ?? []);
    this.recentDialogues = snap.recentDialogues ? [...snap.recentDialogues] : [];
    this.activeDirective = snap.activeDirective ?? null;
    this.reservePool = snap.reservePool ?? {
      empire: buildInitialReservePool('empire'),
      alliance: buildInitialReservePool('alliance'),
    };
    this.shipbuildOrders = snap.shipbuildOrders ?? [];
    this.facilityOrders = snap.facilityOrders ?? [];
    this.operationPlans = snap.operationPlans ?? [];
    this.warChronicle = snap.warChronicle ?? [];
    this.monthlyDoctrine = snap.monthlyDoctrine ?? { empire: null, alliance: null };
    this.taxPolicy = snap.taxPolicy ?? { empire: 'normal', alliance: 'normal' };
    this.monthlyShipbuildUsed = snap.monthlyShipbuildUsed ?? { empire: 0, alliance: 0 };
    for (const s of this.systems) {
      const df = deriveDefaultFacilities(s);
      if (s.arsenalLevel === undefined) s.arsenalLevel = df.arsenalLevel;
      if (s.defenseBaseLevel === undefined) s.defenseBaseLevel = df.defenseBaseLevel;
      if (s.stationBaseLevel === undefined) s.stationBaseLevel = df.stationBaseLevel;
    }
    this.socialActionInFlight = false;
    this.recomputeSupplyNetwork();
    if (!this.activeDirective && this.getAuthorityProfile().tier <= 2) {
      this.generateMonthlyDirective();
    }
  }

  /** 异步尝试使用 M5 LLM 叙事导演替换当前驻地未决事件（失败或关闭静默保留离线模板事件） */
  private async tryUpgradeIncidentWithLLM(nodeId: number): Promise<void> {
    const sys = this.getSystem(nodeId);
    if (!sys || sys.owner !== this.playerFaction) return;
    const dec = await safeGeneratePlanetEvent({
      planetName: sys.name,
      faction: this.playerFaction,
      economy: sys.economy,
      security: sys.security,
      morale: sys.morale,
      officerName: this.career.admiral.name,
      officerRank: this.career.rankName,
    });
    if (dec.source !== 'llm' || !this.activeIncident || this.activeIncident.nodeId !== nodeId) return;
    this.activeIncident = {
      id: `inc_llm_${Date.now()}`,
      templateId: 'llm_dynamic',
      nodeId: sys.id,
      nodeName: sys.name,
      category: 'fezzan_intel',
      severity: sys.security < 50 ? 'urgent' : 'routine',
      title: `✦【AI导演】${dec.title}`,
      description: dec.description,
      dateLabel: this.getDateLabel(),
      choices: dec.choices.map((c, idx) => ({
        id: `llm_ch_${idx}`,
        label: c.label,
        hint: c.effectHint,
        bonusTag: 'LLM动态叙事',
        economyDelta: c.economyDelta,
        securityDelta: c.securityDelta,
        industryDelta: c.economyDelta > 0 ? 2 : 0,
        defenseDelta: c.securityDelta > 0 ? 2 : 0,
        moraleDelta: c.moraleDelta,
        treasuryDelta: c.economyDelta * 90,
        meritDelta: c.meritDelta,
        outcomeText: `【${this.career.admiral.name}】在「${sys.name}」果断执行了「${c.label}」，局势随之改写。`,
      })),
    };
  }

  private aiThinkingInFlight = false;

  private runStrategicAIStep(fac: V2Faction): void {
    const auth = this.getAuthorityProfile();
    // 玩家身为 T4 最高统帅时，己方舰队完全由玩家手控，AI 仅驱动敌方阵营；
    // 玩家身为 T1/T2/T3 时，所有非玩家本人直辖的帝国与同盟舰队均由各自名将 AI 自主决策，令全银河真正运转起来！
    if (fac === this.playerFaction && auth.canCommandAllFleets) return;

    const idleFleets = this.fleets.filter(
      (f) => f.faction === fac
        && !f.march
        && f.recoveryDays <= 0
        && f.admiral.id !== this.career.admiral.id
        && totalLoreShipsOf(f.composition) >= 2000,
    );
    if (idleFleets.length === 0) return;

    const mover = idleFleets[Math.floor(Math.random() * idleFleets.length)];
    const curSys = this.getSystem(mover.currentNodeId);
    if (!curSys) return;

    // 从邻接星系中评估出击目标
    const myShips = totalLoreShipsOf(mover.composition);
    const candidates = curSys.connections
      .map((cid) => this.getSystem(cid)!)
      .filter((s) => s && s.owner !== fac && s.id !== 29 && s.id !== 99)
      .map((s) => {
        const defFleets = this.getFleetsAtNode(s.id).filter((f) => f.faction !== fac);
        const defShips = defFleets.reduce((sum, f) => sum + totalLoreShipsOf(f.composition), 0)
          + (s.kind === 'fortress' ? 7000 : 1200);
        return {
          nodeId: s.id,
          name: s.name,
          powerRatio: myShips / Math.max(1000, defShips),
          isCapitalOrFortress: s.kind === 'capital' || s.kind === 'fortress',
        };
      });

    if (candidates.length === 0) return;

    // 若启用 M5 LLMBrain，走非阻塞异步战略推演（超预算自动 0ms 回落 RuleBrain）
    if (isLLMBrainActive() && !this.aiThinkingInFlight) {
      this.aiThinkingInFlight = true;
      const moverId = mover.id;
      const isEnemyMover = fac !== this.playerFaction;
      void safeDecideStrategicTurn({
        monthIndex: this.year * 12 + this.month,
        faction: fac,
        commander: mover.admiral,
        summaryText: `${this.getDateLabel()}，我舰队「${mover.name}」（${myShips.toLocaleString()}艘）驻守「${curSys.name}」。`,
        availableTargets: candidates,
      }).then((dec) => {
        if (this.pendingEncounter || this.winnerFaction) return;
        if (dec.action === 'attack' && dec.targetNodeId !== undefined) {
          const res = this.orderFleetMove(moverId, dec.targetNodeId, true);
          if (res.ok && dec.source === 'llm') {
            this.logChronicle(
              isEnemyMover ? `✦ [AI敌将电文] ${dec.radioMessage}` : `📡 [友军主力动向] ${dec.radioMessage}`,
              isEnemyMover ? 'alert' : 'info',
            );
          }
        }
      }).finally(() => {
        this.aiThinkingInFlight = false;
      });
      return;
    }

    const prof = getActiveBrain().deriveTacticalProfile(mover.admiral);
    const doctrineTargetId = this.monthlyDoctrine[fac]?.priorityNodeId ?? null;
    const threshold = prof.aggression >= 0.72 ? 1.05 : 1.32;
    const target = candidates
      .filter((c) => c.powerRatio >= (c.nodeId === doctrineTargetId ? threshold * 0.88 : threshold))
      .sort((a, b) =>
        (b.nodeId === doctrineTargetId ? 2 : 0) - (a.nodeId === doctrineTargetId ? 2 : 0)
        || (b.isCapitalOrFortress ? 1 : 0) - (a.isCapitalOrFortress ? 1 : 0)
        || b.powerRatio - a.powerRatio,
      )[0];

    if (target) {
      this.orderFleetMove(mover.id, target.nodeId, true);
    }
  }

  /** 远方非玩家参战星域的 AI 自主会战结算（不越权弹窗打断驻地少尉/非参战提督，仅真实演算战损与易主并播报军报！） */
  private autoResolveRemoteAiClash(nodeId: number): void {
    const sys = this.getSystem(nodeId);
    if (!sys) return;
    const empFleets = this.fleets.filter((f) => f.faction === 'empire' && !f.march && f.currentNodeId === nodeId && totalLoreShipsOf(f.composition) > 0);
    const allFleets = this.fleets.filter((f) => f.faction === 'alliance' && !f.march && f.currentNodeId === nodeId && totalLoreShipsOf(f.composition) > 0);
    if (empFleets.length === 0 || allFleets.length === 0) return;

    const prevPending = this.pendingEncounter;
    this.pendingEncounter = {
      id: `remote_${Date.now()}_${nodeId}`,
      nodeId,
      nodeName: sys.name,
      mapId: sys.landmark === 'iserlohn'
        ? 'iserlohn'
        : sys.landmark === 'geiersburg'
          ? 'geiersburg'
          : sys.landmark === 'artemis_necklace'
            ? 'artemis_necklace'
            : 'random_sector',
      attackerFaction: sys.owner === 'empire' ? 'alliance' : 'empire',
      defenderFaction: sys.owner === 'empire' ? 'empire' : 'alliance',
      empireFleetIds: empFleets.map((f) => f.id),
      allianceFleetIds: allFleets.map((f) => f.id),
      hasFortress: sys.kind === 'fortress' || sys.landmark === 'artemis_necklace',
      fortressOwner: sys.owner,
      triggeredDateLabel: this.getDateLabel(),
      involvement: 'supreme_remote',
      canRetreat: false,
      canDeferToMap: false,
    };
    const rep = this.autoResolvePendingEncounter(true);
    this.pendingEncounter = prevPending;
    if (rep) {
      const leadEmp = empFleets[0]?.admiral.name ?? '帝国主力';
      const leadAll = allFleets[0]?.admiral.name ?? '同盟主力';
      const winCn = rep.winner === 'empire' ? '银河帝国军' : '自由行星同盟军';
      this.logChronicle(
        `📡 【前线战局公报 · ${sys.name}】${leadEmp}与${leadAll}在「${sys.name}」激战落幕，${winCn}夺取战区控制权！`,
        rep.winner === this.playerFaction ? 'victory' : 'battle',
      );
    }
  }

  private triggerEncounter(
    nodeId: number,
    attackerFaction: V2Faction,
    opts?: { deferrable?: boolean; silentLog?: boolean },
  ): void {
    const sys = this.getSystem(nodeId)!;
    const empFleets = this.fleets.filter((f) => f.faction === 'empire' && !f.march && f.currentNodeId === nodeId && totalLoreShipsOf(f.composition) > 0);
    const allFleets = this.fleets.filter((f) => f.faction === 'alliance' && !f.march && f.currentNodeId === nodeId && totalLoreShipsOf(f.composition) > 0);

    // 若进攻无舰队驻守的敌方超级要塞，自动为要塞生成一支临时防卫守备舰队以支撑 TacticalV2 开战
    if (sys.kind === 'fortress' && sys.owner !== attackerFaction) {
      const defFac: V2Faction = sys.owner === 'empire' ? 'empire' : 'alliance';
      const defList = defFac === 'empire' ? empFleets : allFleets;
      if (defList.length === 0) {
        const guardAdm = toAdmiralProfile(admiralsData.find((a) => a.faction === defFac)!);
        const guardFleet: StrategicFleetV2 = {
          id: `sf_guard_${this.nextFleetSeq++}`,
          name: `${sys.name}要塞守备舰队`,
          faction: defFac,
          admiral: guardAdm,
          staff: [],
          staffNames: [],
          composition: buildLoreCompositionForAdmiral(guardAdm, 'commodore'),
          currentNodeId: nodeId,
          march: null,
          morale: 95,
          supply: 100,
          isPlayerCommanded: false,
          recoveryDays: 0,
        };
        this.fleets.push(guardFleet);
        defList.push(guardFleet);
      }
    }

    // 关键分权红线：若玩家既不是 T4 最高统帅、本人/随军舰队也不在此星系，则由双方 AI 自主演算并播报军报，绝不弹窗让少尉接管莱因哈特主力！
    if (!this.canPlayerEngageNode(nodeId)) {
      this.autoResolveRemoteAiClash(nodeId);
      return;
    }

    const presentFleet = this.getPlayerPresentFleetAtNode(nodeId);
    const involvement: 'frontline_mandatory' | 'supreme_remote' = presentFleet ? 'frontline_mandatory' : 'supreme_remote';
    const isStaffOnlyHere = Boolean(presentFleet && this.career.dutyRole === 'staff' && presentFleet.id === this.career.servingFleetId);
    const playerFleetLabel = presentFleet
      ? (isStaffOnlyHere ? `${presentFleet.name}（随军参谋副官）` : `${presentFleet.name}（亲率直辖主力）`)
      : '最高统帅部远程前线急电';

    // 战略撤退资格与退路判定（符合 4EX 军规：随军副官无权替司令擅自撤军；保卫己方首都星不得弃都而逃；四面被封则无路可退！）
    const retreatTarget = this.findRetreatTargetNode(nodeId, this.playerFaction);
    let canRetreat = false;
    let retreatBlockedReason: string | undefined;
    if (involvement === 'frontline_mandatory') {
      if (isStaffOnlyHere) {
        retreatBlockedReason = `你当前作为【${presentFleet?.admiral.name ?? '舰队司令'}】麾下随军副官，无权擅自下令全军撤退。`;
      } else if (sys.kind === 'capital' && sys.owner === this.playerFaction) {
        retreatBlockedReason = `「${sys.name}」为帝国/同盟首都星，背水死守不可退避！`;
      } else if (!retreatTarget) {
        retreatBlockedReason = '周边跃迁航道均无己方安全退路，已陷入包围，唯有一战！';
      } else {
        canRetreat = true;
      }
    }

    this.realtimePaused = true;
    const defenderFaction: V2Faction = attackerFaction === 'empire' ? 'alliance' : 'empire';
    this.pendingEncounter = {
      id: `enc_${Date.now()}`,
      nodeId,
      nodeName: sys.name,
      mapId: sys.landmark === 'iserlohn'
        ? 'iserlohn'
        : sys.landmark === 'geiersburg'
          ? 'geiersburg'
          : sys.landmark === 'artemis_necklace'
            ? 'artemis_necklace'
            : 'random_sector',
      attackerFaction,
      defenderFaction,
      empireFleetIds: empFleets.map((f) => f.id),
      allianceFleetIds: allFleets.map((f) => f.id),
      hasFortress: sys.kind === 'fortress' || sys.landmark === 'artemis_necklace',
      fortressOwner: sys.owner,
      triggeredDateLabel: this.getDateLabel(),
      involvement,
      playerFleetLabel,
      canRetreat,
      retreatTargetNodeId: retreatTarget?.id,
      retreatTargetNodeName: retreatTarget?.name,
      retreatBlockedReason,
      canDeferToMap: Boolean(opts?.deferrable),
    };
    if (!opts?.silentLog) {
      this.logChronicle(
        involvement === 'frontline_mandatory'
          ? `⚔ 【强制接敌 · ${sys.name}】双方舰队已在「${sys.name}」正面遭遇！战局已自动暂停，请即刻下达作战决断。`
          : `📡 【统帅部前线急电 · ${sys.name}】双方主力已在「${sys.name}」交火！请裁定是否越级接管 3D 指挥或委任前线提督自主迎战。`,
        'battle',
      );
    }
  }

  /** 仅限月度阶段开局预检时暂缓关闭弹窗先检视星图（推进实时推演时仍将强制弹出交战！） */
  public deferPendingEncounter(): boolean {
    if (!this.pendingEncounter || !this.pendingEncounter.canDeferToMap) return false;
    const nodeName = this.pendingEncounter.nodeName;
    this.pendingEncounter = null;
    this.logChronicle(`📋 暂缓「${nodeName}」开火，先行检视星图与整编（点击「启动实时推演」将立刻强制开战）。`, 'info');
    return true;
  }

  /** 4EX 正统战略撤退：承受殿后战损（约 10%）与士气下降，撤出正面交战星域退往后方安全星系 */
  public retreatFromPendingEncounter(): { ok: boolean; message: string } {
    const enc = this.pendingEncounter;
    if (!enc) return { ok: false, message: '当前无未决遭遇战。' };
    if (!enc.canRetreat || enc.retreatTargetNodeId === undefined) {
      return { ok: false, message: enc.retreatBlockedReason ?? '当前态势不具备战略撤退条件。' };
    }
    const targetSys = this.getSystem(enc.retreatTargetNodeId);
    const originSys = this.getSystem(enc.nodeId);
    if (!targetSys || !originSys) return { ok: false, message: '未找到撤退目标星系。' };

    const myFleetIds = this.playerFaction === 'empire' ? enc.empireFleetIds : enc.allianceFleetIds;
    const enemyFaction: V2Faction = this.playerFaction === 'empire' ? 'alliance' : 'empire';
    let totalRearguardLost = 0;

    for (const fid of myFleetIds) {
      const fl = this.fleets.find((f) => f.id === fid);
      if (!fl) continue;
      const before = totalLoreShipsOf(fl.composition);
      const survRate = 0.90;
      fl.composition = {
        battleships: Math.max(0, Math.round(fl.composition.battleships * survRate)),
        cruisers: Math.max(0, Math.round(fl.composition.cruisers * survRate)),
        destroyers: Math.max(0, Math.round(fl.composition.destroyers * survRate)),
        carriers: Math.max(0, Math.round(fl.composition.carriers * survRate)),
        supplies: Math.max(0, Math.round(fl.composition.supplies * survRate)),
      };
      totalRearguardLost += Math.max(0, before - totalLoreShipsOf(fl.composition));
      fl.morale = Math.max(25, fl.morale - 16);
      fl.recoveryDays = 12;
      fl.march = null;
      fl.currentNodeId = targetSys.id;
      this.syncFleetOfficersNode(fl, targetSys.id);
    }

    // 撤出交战星域后，若该星系原属己方则由敌军顺势占领
    if (originSys.owner === this.playerFaction) {
      originSys.owner = enemyFaction;
      originSys.security = Math.max(24, originSys.security - 18);
      originSys.visualTier = computePlanetVisualTier(originSys);
    }

    this.recomputeSupplyNetwork();
    this.pendingEncounter = null;
    const msg = `🏳 【战略撤退】我军脱离「${originSys.name}」星域退往「${targetSys.name}」（殿后损失 ${totalRearguardLost.toLocaleString()} 艘，士气 -16）。`;
    this.logChronicle(msg, 'alert');
    this.checkVictoryCondition();
    this.onAutoSaveNeeded?.();
    return { ok: true, message: msg };
  }

  /** 将当前遭遇战打包为标准 BattleBridgeV2 战局载荷，直连 TacticalV2 3D 战场！ */
  public buildEncounterPayload(onCompleteHook?: (report: BattleOutcomeReport) => void): BattleLaunchPayload | null {
    const enc = this.pendingEncounter;
    if (!enc) return null;

    const pIds = this.playerFaction === 'empire' ? enc.empireFleetIds : enc.allianceFleetIds;
    const eIds = this.playerFaction === 'empire' ? enc.allianceFleetIds : enc.empireFleetIds;
    const pFleets = pIds.map((id) => this.fleets.find((f) => f.id === id)!).filter(Boolean).slice(0, 3);
    const eFleets = eIds.map((id) => this.fleets.find((f) => f.id === id)!).filter(Boolean).slice(0, 3);

    const toInput = (fl: StrategicFleetV2, team: 1 | 2, idx: number): BattleFleetInput => {
      const staffRep = computeFleetEffectiveReport(fl.admiral, fl.staff);
      const prof = getActiveBrain().deriveTacticalProfile(staffRep.effectiveProfile);
      return {
        strategicFleetId: fl.id,
        name: `${fl.name}（${totalLoreShipsOf(fl.composition).toLocaleString()}艘）`,
        faction: fl.faction,
        team,
        isPlayerControlled: team === 1 && idx === 0,
        role: idx === 0 ? 'main' : prof.role,
        admiral: fl.admiral,
        staff: fl.staff.map((s) => ({ ...s, stats: { ...s.stats }, tags: [...s.tags] })),
        loreComposition: { ...fl.composition },
        formation: prof.preferredFormation,
      };
    };

    const battleFleets: BattleFleetInput[] = [
      ...pFleets.map((f, i) => toInput(f, 1, i)),
      ...eFleets.map((f, i) => toInput(f, 2, i)),
    ];

    const fortTeam: 1 | 2 = enc.fortressOwner === this.playerFaction ? 1 : 2;
    return {
      source: this.scenarioId === 'academy_793' ? 'ensign_mission' : 'strategic',
      sectorName: `${enc.nodeName}星域会战`,
      mapId: enc.mapId,
      mapSeed: enc.nodeId * 97 + this.year * 13 + this.month,
      fogOfWarEnabled: true,
      playerFaction: this.playerFaction,
      fortressTeam: fortTeam,
      fleets: battleFleets,
      returnState: 'strategyV2',
      onComplete: (report) => {
        this.applyBattleOutcome(report);
        if (onCompleteHook) onCompleteHook(report);
      },
    };
  }

  /** 自动演算遭遇战（适合快速跳过 3D 战斗或委任前线提督自主决战） */
  public autoResolvePendingEncounter(isRemoteAiOnly = false): BattleOutcomeReport | null {
    const enc = this.pendingEncounter;
    if (!enc) return null;

    const getPower = (ids: string[], isFortOwner: boolean) => {
      const fls = ids.map((id) => this.fleets.find((f) => f.id === id)!).filter(Boolean);
      const base = fls.reduce((acc, f) => {
        const s = totalLoreShipsOf(f.composition);
        const rep = computeFleetEffectiveReport(f.admiral, f.staff);
        const m = rep.effectiveMods;
        const mod = (m.attackMul * 0.34 + m.defenseMul * 0.34 + m.moraleResilience * 0.16 + (m.fighterMul ?? 1.0) * 0.16);
        return acc + s * mod * (f.morale / 100);
      }, 0);
      return base + (isFortOwner && enc.hasFortress ? 8500 : 0);
    };

    const empPow = getPower(enc.empireFleetIds, enc.fortressOwner === 'empire');
    const allPow = getPower(enc.allianceFleetIds, enc.fortressOwner === 'alliance');
    const winner: V2Faction = empPow >= allPow ? 'empire' : 'alliance';
    const ratio = Math.max(empPow, allPow) / Math.max(1000, Math.min(empPow, allPow));
    const winSurv = Math.min(0.88, Math.max(0.52, 0.55 + (ratio - 1) * 0.22));
    const loseSurv = Math.min(0.45, Math.max(0.08, 0.42 - (ratio - 1) * 0.22));

    const scaleComp = (c: LoreFleetComposition, r: number): LoreFleetComposition => ({
      battleships: Math.round(c.battleships * r),
      cruisers: Math.round(c.cruisers * r),
      destroyers: Math.round(c.destroyers * r),
      carriers: Math.round(c.carriers * r),
      supplies: Math.round(c.supplies * r),
    });

    const allIds = [...enc.empireFleetIds, ...enc.allianceFleetIds];
    const fleetRecords = allIds.map((fid) => {
      const fl = this.fleets.find((f) => f.id === fid)!;
      const won = fl.faction === winner;
      const surv = won ? winSurv : loseSurv;
      const initTotal = totalLoreShipsOf(fl.composition);
      const nextComp = scaleComp(fl.composition, surv);
      const survTotal = totalLoreShipsOf(nextComp);
      return {
        strategicFleetId: fl.id,
        fleetName: fl.name,
        faction: fl.faction,
        team: (fl.faction === this.playerFaction ? 1 : 2) as 1 | 2,
        admiralId: fl.admiral.id,
        admiralName: fl.admiral.name,
        admiralImageId: fl.admiral.imageId,
        flagshipName: fl.admiral.flagshipName || '总旗舰',
        flagshipDestroyed: !won && surv < 0.22,
        initialLoreShips: initTotal,
        survivingLoreShips: survTotal,
        lostLoreShips: Math.max(0, initTotal - survTotal),
        survivalRatio: surv,
        initialVisualShips: 100,
        survivingVisualShips: Math.round(100 * surv),
        survivingComposition: nextComp,
        meritsEarned: won ? 260 : 60,
      };
    });

    const report: BattleOutcomeReport = {
      source: 'strategic',
      sectorName: `${enc.nodeName}星域会战`,
      mapId: enc.mapId,
      winner,
      playerFaction: this.playerFaction,
      playerVictory: winner === this.playerFaction,
      reason: `自动战略推演：${winner === 'empire' ? '银河帝国军' : '自由行星同盟军'}凭借兵力与将领优势击退对手。`,
      durationSec: 45,
      fortressDestroyed: enc.hasFortress && winner !== enc.fortressOwner,
      thorShotsSurvived: enc.hasFortress ? 1 : 0,
      countersTriggered: 0,
      peakDamageMul: 1.4,
      pincerHits: 0,
      zephyrDetonations: 0,
      enemyConvoysDestroyed: 0,
      fleets: fleetRecords,
    };

    this.applyBattleOutcome(report, isRemoteAiOnly);
    return report;
  }

  /** 将 TacticalV2 或自动演算战果精准回写至战略星图、实舰编制、领土归属与生涯功勋！ */
  public applyBattleOutcome(report: BattleOutcomeReport, isRemoteAiOnly = false): void {
    const enc = this.pendingEncounter;
    if (!enc) return;

    const sys = this.getSystem(enc.nodeId)!;
    const playerParticipated = !isRemoteAiOnly && enc.involvement === 'frontline_mandatory';
    let playerMeritsGain = 0;

    for (const rec of report.fleets) {
      const fl = this.fleets.find((f) => f.id === rec.strategicFleetId);
      if (!fl) continue;
      fl.composition = { ...rec.survivingComposition };
      fl.morale = Math.max(20, Math.min(100, fl.morale + (rec.faction === report.winner ? 10 : -22)));

      if (playerParticipated && rec.faction === this.playerFaction) {
        playerMeritsGain = Math.max(playerMeritsGain, rec.meritsEarned);
      }

      // 败方幸存舰队自动撤往最近己方安全星系（BFS 兜底，杜绝孤立败军残留造成同星系死循环！）
      if (rec.faction !== report.winner && totalLoreShipsOf(fl.composition) > 0) {
        const retreatNode = this.findRetreatTargetNode(sys.id, fl.faction);
        if (retreatNode) {
          fl.currentNodeId = retreatNode.id;
          this.syncFleetOfficersNode(fl, retreatNode.id);
          fl.recoveryDays = 18;
        } else {
          // 全银河已无任何己方退路 → 残部全灭瓦解
          fl.composition = { battleships: 0, cruisers: 0, destroyers: 0, carriers: 0, supplies: 0 };
        }
      }
    }

    // 清除彻底全灭的舰队，并将其司令与幸存副官归还至就近己方星系待命池（避免军官凭空失踪！）
    const survivingFleets: StrategicFleetV2[] = [];
    for (const f of this.fleets) {
      const keep = totalLoreShipsOf(f.composition) > 0 || (f.isPlayerCommanded && f.admiral.id === this.career.admiral.id);
      if (keep) {
        survivingFleets.push(f);
      } else {
        const fallbackNode = this.systems.find((s) => s.owner === f.faction)?.id ?? (f.faction === 'empire' ? 56 : 14);
        const releaseIds = new Set<number>([f.admiral.id, ...f.staff.map((st) => st.id)]);
        for (const o of this.officers) {
          if (releaseIds.has(o.id)) {
            o.assignment = 'garrison';
            o.assignedFleetId = null;
            o.staffSlotIndex = null;
            o.nodeId = fallbackNode;
          }
        }
      }
    }
    this.fleets = survivingFleets;

    // 主角败战容错：若主角舰队几乎全灭，走 D7 重伤休养 / 派系庇护 / 降级贬官东山再起机制
    if (!report.playerVictory) {
      const pFl = this.fleets.find((f) => f.isPlayerCommanded && f.admiral.id === this.career.admiral.id);
      if (pFl && totalLoreShipsOf(pFl.composition) < 300) {
        pFl.composition = { battleships: 120, cruisers: 220, destroyers: 360, carriers: 40, supplies: 80 };
        pFl.recoveryDays = 25;
        this.handleProtagonistDefeatComeback(sys.name);
      }
    }

    // 胜方夺取星系控制权（含伊谢尔伦要塞易主！）
    if (sys.owner !== report.winner) {
      sys.owner = report.winner;
      sys.security = Math.max(24, sys.security - 24);
      sys.economy = Math.max(15, sys.economy - 12);
      sys.crisisActive = sys.security < 42;
      sys.visualTier = computePlanetVisualTier(sys);
    }

    this.recomputeSupplyNetwork();
    if (playerParticipated) {
      this.career.battlesFought = (this.career.battlesFought ?? 0) + 1;
      if (report.playerVictory) this.career.victories = (this.career.victories ?? 0) + 1;
      else this.career.defeats = (this.career.defeats ?? 0) + 1;
      if (playerMeritsGain > 0) this.awardMerits(playerMeritsGain);
    }

    if (!isRemoteAiOnly) {
      this.logChronicle(
        `★ 【${sys.name}会战落幕】${report.winner === 'empire' ? '银河帝国' : '自由行星同盟'}获胜！${report.reason}`,
        report.playerVictory ? 'victory' : 'alert',
      );
    }
    const isMajor = sys.kind === 'fortress' || sys.kind === 'capital' || report.fleets.length >= 2;
    if (isMajor) {
      const totalLost = report.fleets.reduce((acc, f) => acc + f.lostLoreShips, 0);
      void this.appendWarChronicleCommentary(
        `${sys.name}星域会战`,
        `${report.winner === 'empire' ? '银河帝国' : '自由行星同盟'}夺得战局胜利，双方合计损失约 ${totalLost.toLocaleString()} 艘战舰。${report.reason}`,
        sys.kind === 'fortress' ? 'fortress' : 'battle',
      );
    }
    this.pendingEncounter = null;
    this.checkVictoryCondition();
    this.onAutoSaveNeeded?.();
  }

  /** AI 职责域 ①：异步刷新双阵营最高统帅部本月战役总方针（0ms 本地规则降级，绝不阻塞 UI） */
  private async refreshMonthlyCampaignDoctrine(fac: V2Faction): Promise<void> {
    const owned = this.systems.filter((s) => s.owner === fac);
    const enemyFac: V2Faction = fac === 'empire' ? 'alliance' : 'empire';
    const enemyOwned = this.systems.filter((s) => s.owner === enemyFac);
    const myFleets = this.fleets.filter((f) => f.faction === fac);
    const supreme = myFleets
      .map((f) => f.admiral)
      .sort((a, b) => rankNameToIndex(b.rankName, 7) - rankNameToIndex(a.rankName, 7) || b.stats.command - a.stats.command)[0]
      ?? this.career.admiral;
    const totalShips = myFleets.reduce((sum, f) => sum + totalLoreShipsOf(f.composition), 0);

    const frontlineIds = new Set<number>();
    for (const s of owned) {
      for (const cid of s.connections) {
        const peer = this.getSystem(cid);
        if (peer && peer.owner === enemyFac) frontlineIds.add(peer.id);
      }
    }
    const frontlineTargets = Array.from(frontlineIds).slice(0, 6).map((nid) => {
      const s = this.getSystem(nid)!;
      const enemyPresent = this.fleets.some((f) => f.faction === enemyFac && !f.march && f.currentNodeId === nid);
      return {
        nodeId: s.id,
        name: s.name,
        isFortressOrCapital: s.kind === 'fortress' || s.kind === 'capital',
        enemyPresent,
      };
    });

    const dec = await safeDecideCampaignDoctrine({
      dateLabel: this.getDateLabel(),
      faction: fac,
      supremeCommander: supreme,
      ownedSystemsCount: owned.length,
      enemySystemsCount: enemyOwned.length,
      totalFleets: myFleets.length,
      totalShips,
      fezzanPassageOpen: fac === 'empire' ? this.fezzan.empirePassage : this.fezzan.alliancePassage,
      frontlineTargets,
    });
    const pSys = dec.priorityNodeId !== null ? this.getSystem(dec.priorityNodeId) : undefined;
    const monthKey = `${this.year}-${this.month}`;
    this.monthlyDoctrine[fac] = {
      monthKey,
      faction: fac,
      supremeName: supreme.name,
      strategyTitle: dec.strategyTitle,
      objectiveText: dec.objectiveText,
      priorityNodeId: dec.priorityNodeId,
      priorityNodeName: pSys?.name,
      source: dec.source,
    };
    if (fac === this.playerFaction && dec.source === 'llm') {
      this.logChronicle(`✦ [统帅部月度方针 · ${supreme.name}] ${dec.strategyTitle}：${dec.objectiveText}`, 'politics');
    }
  }

  /** AI 职责域 ③：异步写入献策/军议/军令验收的活人设点评至社交手札 */
  private async recordAsyncDialogueReaction(
    speaker: AdmiralProfile,
    affinity: number,
    occasion: 'staff_proposal' | 'council' | 'directive_review',
    topicSummary: string,
  ): Promise<void> {
    const resp = await safeGenerateDialogue({
      speaker,
      listenerName: this.career.admiral.name,
      listenerRank: this.career.rankName,
      affinity,
      occasion,
      topicSummary,
    });
    this.recentDialogues.unshift({
      id: `dlg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dateLabel: this.getDateLabel(),
      speakerId: speaker.id,
      speakerName: speaker.name,
      speakerRank: speaker.rankName,
      speakerImageId: speaker.imageId,
      speakerCustomPortrait: speaker.customPortraitUrl,
      occasion,
      text: resp.text,
      affinityDelta: resp.affinityDelta,
      affinityAfter: Math.min(100, affinity + resp.affinityDelta),
      summaryNote: topicSummary,
      source: resp.source,
      latencyMs: resp.latencyMs,
      modelLabel: resp.modelLabel,
    });
    if (this.recentDialogues.length > 16) this.recentDialogues.length = 16;
    if (resp.source === 'llm') {
      this.logChronicle(`💬 [${speaker.name}批复] ${resp.text}`, 'politics');
    }
  }

  /** AI 职责域 ⑤：异步生成「后世银河战史编年官」评注写入战史馆 */
  private async appendWarChronicleCommentary(
    headline: string,
    summaryFacts: string,
    kind: WarChronicleCommentV2['kind'],
  ): Promise<void> {
    const resp = await safeWriteWarChronicle({
      dateLabel: this.getDateLabel(),
      headline,
      summaryFacts,
      kind,
    });
    this.warChronicle.unshift({
      id: `wc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dateLabel: this.getDateLabel(),
      headline,
      commentary: resp.commentary,
      kind,
      source: resp.source,
    });
    if (this.warChronicle.length > 30) this.warChronicle.length = 30;
  }

  private awardMerits(amount: number): void {
    this.career.merits += amount;
    while (this.career.rankIndex < RANK_LADDER.length) {
      const next = RANK_LADDER[this.career.rankIndex];
      if (!next || this.career.merits < next.merits) break;
      const wasJunior = this.career.rankIndex < 7;
      this.career.rankIndex = next.idx;
      this.career.rankName = next.name;
      this.career.admiral.rankName = next.name;
      this.career.nextRankMerits = RANK_LADDER[this.career.rankIndex]?.merits ?? next.merits;
      this.career.canCommandMainFleet = this.career.rankIndex >= 7;

      // 晋升准将里程碑：若原为驻地校尉或舰队副官，则独立编成正式半支大舰队（~6,000艘），解锁独立统帅权与 5 副官任命权！
      if (wasJunior && this.career.rankIndex >= 7) {
        if (this.career.dutyRole === 'staff' && this.career.servingFleetId) {
          const bossFleet = this.fleets.find((f) => f.id === this.career.servingFleetId);
          if (bossFleet) {
            bossFleet.staff = bossFleet.staff.filter((s) => s.id !== this.career.admiral.id);
            bossFleet.staffNames = bossFleet.staff.map((s) => s.name);
            bossFleet.isPlayerCommanded = false;
            bossFleet.playerRoleInFleet = undefined;
          }
          const newFl: StrategicFleetV2 = {
            id: `sf_${this.nextFleetSeq++}`,
            name: `${this.career.admiral.name}舰队`,
            faction: this.playerFaction,
            admiral: { ...this.career.admiral, stats: { ...this.career.admiral.stats }, tags: [...this.career.admiral.tags] },
            staff: [],
            staffNames: [],
            composition: buildLoreCompositionForAdmiral(this.career.admiral, 'commodore'),
            currentNodeId: this.career.garrisonNodeId,
            march: null,
            morale: 98,
            supply: 100,
            isPlayerCommanded: true,
            playerRoleInFleet: 'commander',
            recoveryDays: 0,
          };
          this.fleets.push(newFl);
          const meOff = this.officers.find((o) => o.id === this.career.admiral.id);
          if (meOff) {
            meOff.assignment = 'fleet_commander';
            meOff.assignedFleetId = newFl.id;
            meOff.staffSlotIndex = null;
            meOff.nodeId = this.career.garrisonNodeId;
          }
          this.career.dutyRole = 'commander';
          this.career.servingFleetId = null;
          this.career.superiorName = null;
        } else {
          const pFl = this.fleets.find((f) => f.admiral.id === this.career.admiral.id);
          if (pFl) {
            pFl.name = `${this.career.admiral.name}舰队`;
            pFl.composition = buildLoreCompositionForAdmiral(this.career.admiral, 'commodore');
            pFl.isPlayerCommanded = true;
            pFl.playerRoleInFleet = 'commander';
          } else {
            const newFl: StrategicFleetV2 = {
              id: `sf_${this.nextFleetSeq++}`,
              name: `${this.career.admiral.name}舰队`,
              faction: this.playerFaction,
              admiral: { ...this.career.admiral, stats: { ...this.career.admiral.stats }, tags: [...this.career.admiral.tags] },
              staff: [],
              staffNames: [],
              composition: buildLoreCompositionForAdmiral(this.career.admiral, 'commodore'),
              currentNodeId: this.career.garrisonNodeId,
              march: null,
              morale: 98,
              supply: 100,
              isPlayerCommanded: true,
              playerRoleInFleet: 'commander',
              recoveryDays: 0,
            };
            this.fleets.push(newFl);
            const meOff = this.officers.find((o) => o.id === this.career.admiral.id);
            if (meOff) {
              meOff.assignment = 'fleet_commander';
              meOff.assignedFleetId = newFl.id;
              meOff.staffSlotIndex = null;
              meOff.nodeId = this.career.garrisonNodeId;
            }
          }
          this.career.dutyRole = 'commander';
          this.activeDirective = null;
        }
        this.logChronicle(
          `★★★ 跨入将官行列！【${this.career.admiral.name}】晋升「准将」，正式获授半编大舰队（~6,000艘）独立指挥权，并可任命最多 5 名舰队副官！`,
          'victory',
        );
      } else {
        this.logChronicle(`★ 晋升喜报：【${this.career.admiral.name}】因军功卓著，正式晋升为「${next.name}」！`, 'victory');
      }
      this.syncProtagonistStatsToFleet();
    }
  }

  private checkVictoryCondition(): void {
    const odin = this.getSystem(56);
    const heinessen = this.getSystem(14);
    if (odin && odin.owner === 'alliance') {
      this.winnerFaction = 'alliance';
      this.realtimePaused = true;
      this.logChronicle('★★★ 自由行星同盟攻占帝国首都瓦尔哈拉，银河统一大业告成！', 'victory');
    } else if (heinessen && heinessen.owner === 'empire') {
      this.winnerFaction = 'empire';
      this.realtimePaused = true;
      this.logChronicle('★★★ 银河帝国攻占同盟首都巴拉特，全银河归于统一！', 'victory');
    }
  }
}
