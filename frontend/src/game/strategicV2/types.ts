/**
 * strategicV2/types.ts — 银英 V2 大战略与双节奏生涯核心数据契约
 *
 * 严格遵循定稿方案 strategic_v2_master_plan.md：
 * - D1 混合双节奏：驻地内政/社交用「月度回合 + AP」，出征行军与会战用「可暂停实时天数流动」
 * - D5 历史引力 + 条件分岔骨架
 * - D6 59 星系立体坐标 + 5 指标 + 4 档繁荣视觉演化等级
 * - D7 费沙中立势力交互 + 败战贬官容错预留字段
 */

import type { AdmiralProfile, AdmiralStats7 } from '../brainV2/types';
import type { LoreFleetComposition } from '../tacticalV2/battleBridgeV2';
import type { V2Faction } from '../tacticalV2/types';
import type { V2MapId } from '../tacticalV2/mapsV2';
import type { OfficerOriginId } from './customOfficerStore';

export type StrategicClockMode = 'monthly_ap' | 'campaign_realtime';
export type StrategicOwner = 'neutral' | 'empire' | 'alliance';
export type PlanetVisualTier = 1 | 2 | 3 | 4;

export type StarSpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';
export type GalacticRegion =
  | 'alliance_arm'
  | 'empire_arm'
  | 'iserlohn_corridor'
  | 'fezzan_corridor'
  | 'solar_frontier';

export type PlanetBodyKind =
  | 'capital_empire'
  | 'capital_alliance'
  | 'fezzan'
  | 'iserlohn'
  | 'geiersburg'
  | 'earth'
  | 'terrestrial'
  | 'ocean'
  | 'desert'
  | 'lava'
  | 'ice'
  | 'barren'
  | 'venus'
  | 'mars'
  | 'gas_giant'
  | 'ringed_giant'
  | 'ice_giant'
  | 'sub_fortress';

export interface PlanetBodyV2 {
  id: string;
  name: string;
  subtitle: string;
  orbitIndex: number;
  kind: PlanetBodyKind;
  habitable: boolean;
  loreEco: number;
  loreDef: number;
  colorHex: number;
  size: number;
  orbitRadius: number;
  orbitSpeed: number;
  orbitPhase: number;
  orbitTilt: number;
  hasRing?: boolean;
  hasMoon?: boolean;
  landmark?: 'iserlohn' | 'artemis_necklace' | 'odin' | 'geiersburg' | 'fezzan' | 'earth';
}

export interface StarSystemV2 {
  id: number;
  name: string;
  kind: 'capital' | 'fortress' | 'resource' | 'empty';
  owner: StrategicOwner;
  connections: number[];
  /** 三维星图坐标（x/z 源自 mapTopologyData.ts 经典银英布局，y 为立体高差） */
  x: number;
  y: number;
  z: number;
  // ── 恒星与银河分区设定（源自 4EX 实录 + 银英设定集） ──
  starName: string;
  starClass: StarSpectralClass;
  starColorHex: number;
  region: GalacticRegion;
  /** 该星系内环绕主星公转的全部行星 / 要塞天体（每星系 2~8 颗） */
  planets: PlanetBodyV2[];
  /** 默认主焦天体 ID（首都星 / 核心要塞 / 地球 / 首府殖民星） */
  primaryPlanetId: string;
  // ── 5 大治理与演化指标（0..100） ──
  economy: number;    // 繁荣度
  security: number;   // 治安度（<40 触发红警与海盗事件）
  industry: number;   // 船坞工业度
  defense: number;    // 城防要塞度
  morale: number;     // 民心度
  /** 由 5 指标计算出的 3D 视觉演化档位（1 边陲荒星 → 4 星际大都会） */
  visualTier: PlanetVisualTier;
  /** 是否有特殊地标建筑 */
  landmark?: 'iserlohn' | 'artemis_necklace' | 'odin' | 'geiersburg' | 'fezzan' | 'earth';
  /** 是否与本阵营首都保持补给连通（BFS 实时计算） */
  inSupply: boolean;
  /** 是否正处于战火围困或治安危机 */
  crisisActive: boolean;
  // ── 战略基建设施等级（0..3，源自兵工厂 / 防卫基地 / 驻留基地体系） ──
  /** 兵工厂等级（决定每月自动造船产能与可下达的造船订单上限） */
  arsenalLevel?: number;
  /** 防卫基地等级（决定城防炮台与要塞防御抗性） */
  defenseBaseLevel?: number;
  /** 驻留基地等级（支持舰队整编、船坞补给与后勤辐射） */
  stationBaseLevel?: number;
}

export type ShipClassKey =
  | 'battleships'
  | 'fastBattleships'
  | 'cruisers'
  | 'destroyers'
  | 'carriers'
  | 'supplies';

/** 国家预备舰库（按六大舰种独立统计，绝不可凭空无限刷船！） */
export interface ShipyardReservePool {
  battleships: number;
  fastBattleships: number;
  cruisers: number;
  destroyers: number;
  carriers: number;
  supplies: number;
}

/** 船坞排队建造订单（下单后需耗时 1~2 月竣工交付至预备舰库） */
export interface ShipbuildingOrderV2 {
  id: string;
  faction: V2Faction;
  nodeId: number;
  nodeName: string;
  shipClass: ShipClassKey;
  count: number;
  monthsRemaining: number;
  totalMonths: number;
  costPaid: number;
  orderedDate: string;
}

export type FacilityBuildKind = 'arsenal' | 'defense_base' | 'station_base';

/** 战略设施建设计划（兵工厂 / 防卫基地 / 驻留基地） */
export interface FacilityBuildOrderV2 {
  id: string;
  faction: V2Faction;
  nodeId: number;
  nodeName: string;
  kind: FacilityBuildKind;
  targetLevel: number;
  monthsRemaining: number;
  totalMonths: number;
  costPaid: number;
  orderedDate: string;
}

/** 统帅作战本部 · 跨星系协同作战计划 */
export interface JointOperationPlanV2 {
  id: string;
  faction: V2Faction;
  title: string;
  targetNodeId: number;
  targetNodeName: string;
  fleetIds: string[];
  status: 'planned' | 'launched' | 'completed' | 'cancelled';
  createdDate: string;
}

/** 银河战史编年官评注（后世历史学家视角记录重大战役与 IF 分岔） */
export interface WarChronicleCommentV2 {
  id: string;
  dateLabel: string;
  headline: string;
  commentary: string;
  kind: 'battle' | 'fortress' | 'if_fork' | 'doctrine';
  source: 'rule' | 'llm';
}

/** 统帅部月度战役总方针（AI 战略总大脑产出） */
export interface MonthlyCampaignDoctrineV2 {
  monthKey: string;
  faction: V2Faction;
  supremeName: string;
  strategyTitle: string;
  objectiveText: string;
  priorityNodeId: number | null;
  priorityNodeName?: string;
  source: 'rule' | 'llm';
}

export type TaxRatePolicy = 'low' | 'normal' | 'high';

export type DepartmentId =
  | 'hub'
  | 'chancellery'
  | 'shipyard'
  | 'operations'
  | 'intelligence'
  | 'mansions'
  | 'archives';

export interface FleetMarchState {
  fromNodeId: number;
  toNodeId: number;
  /** 剩余完整跃迁路径（包含当前 toNodeId） */
  path: number[];
  /** 当前跳进度 0..1 */
  progress: number;
  /** 每跳所需天数（受提督机动属性与星系距离影响） */
  daysPerHop: number;
}

export interface StrategicOfficerV2 {
  id: number;
  name: string;
  faction: V2Faction;
  profile: AdmiralProfile;
  rankIndex: number;   // 1=准尉/少尉 .. 11=元帅
  rankName: string;
  merits: number;
  nodeId: number;
  assignment: 'fleet_commander' | 'fleet_staff' | 'garrison';
  assignedFleetId: string | null;
  staffSlotIndex: number | null;
  isPlayer: boolean;
  isCustom: boolean;
  status: 'active' | 'wounded' | 'kia';
}

export interface StrategicFleetV2 {
  id: string;
  /** 4EX 原作舰队番号（可选） */
  fleetNo?: number;
  name: string;
  faction: V2Faction;
  admiral: AdmiralProfile;
  /** 4EX 正统舰队副官/幕僚团（最多 5 人，实时参与战略与 3D 战术战力合成） */
  staff: AdmiralProfile[];
  /** 兼容展示与序列化的副官名字列表（与 staff 实时同步） */
  staffNames?: string[];
  composition: LoreFleetComposition;
  currentNodeId: number;
  march: FleetMarchState | null;
  morale: number;     // 0..100
  supply: number;     // 0..100
  isPlayerCommanded: boolean;
  /** 主角在本舰队中的身份：独立司令 or 随军副官参谋 */
  playerRoleInFleet?: 'commander' | 'staff';
  /** 阵亡/重伤恢复剩余天数（0 = 正常可战） */
  recoveryDays: number;
}

export interface PendingEncounterV2 {
  id: string;
  nodeId: number;
  nodeName: string;
  mapId: V2MapId;
  attackerFaction: V2Faction;
  defenderFaction: V2Faction;
  empireFleetIds: string[];
  allianceFleetIds: string[];
  hasFortress: boolean;
  fortressOwner: StrategicOwner;
  triggeredDateLabel: string;
  /** frontline_mandatory = 玩家本人/直辖/随军舰队正身处交战星域（强制参战）；supreme_remote = T4 最高统帅在后方远程裁决 */
  involvement: 'frontline_mandatory' | 'supreme_remote';
  /** 玩家所在参战舰队名称与身份描述 */
  playerFleetLabel?: string;
  /** 玩家当前是否具备撤退决定权且存在安全撤退航路 */
  canRetreat: boolean;
  retreatTargetNodeId?: number;
  retreatTargetNodeName?: string;
  retreatBlockedReason?: string;
  /** 是否允许先关闭弹窗回到星图检视（仅限月度阶段开局预检；点击推进实时推演或行军接敌时不可暂缓！） */
  canDeferToMap: boolean;
}

export interface FezzanDiplomacyV2 {
  empirePassage: boolean;
  alliancePassage: boolean;
  empireRelation: number;   // 0..100
  allianceRelation: number; // 0..100
  /** 费沙商团战时贷款余额（每月自动偿还 400 或主动一次还清） */
  empireDebt?: number;
  allianceDebt?: number;
  /** 费沙黑市买通的敌军全图情报剩余月数（>0 时在黑市与星图揭示敌方国库与主力动向） */
  intelRevealedMonths?: number;
  /** 外交斡旋封锁敌方费沙借道剩余月数 */
  enemyEmbargoMonths?: number;
}

export type FezzanActionKind = 'passage' | 'buy_intel' | 'merchant_loan' | 'repay_loan' | 'bribe_embargo';

export type CouncilProposalKind = 'offensive_push' | 'fortress_bastion' | 'logistics_surge' | 'intelligence_net';

export interface CouncilProposalResultV2 {
  ok: boolean;
  approved: boolean;
  supportPct: number;
  message: string;
  supporters: string[];
}

export interface ChronicleEntryV2 {
  id: number;
  dateLabel: string;
  text: string;
  tone: 'info' | 'battle' | 'victory' | 'alert' | 'politics';
}

export type SignatureSkillId =
  | 'gale_wolf'
  | 'invincible_magician'
  | 'precision_fire'
  | 'iron_wall'
  | 'black_lancer'
  | 'twin_star_eye'
  | 'veteran_line'
  | 'guerrilla_sting';

export interface SignatureSkillDef {
  id: SignatureSkillId;
  name: string;
  mentorName: string;
  faction: V2Faction;
  summary: string;
  /** 学会后永久生效的 7 维属性微增益（同时注入 TacticalV2 战斗加成） */
  statBonus: Partial<AdmiralStats7>;
  tacticalHint: string;
}

export interface OfficerRelationV2 {
  admiral: AdmiralProfile;
  /** 亲密度 0..100 */
  affinity: number;
  /** 所在驻地星系 ID */
  stationNodeId: number;
  /** 派系标签提示 */
  campLabel: string;
  /** 该名将可传授的专属特技（若无则为 null） */
  teachableSkillId: SignatureSkillId | null;
  /** 是否已向主角签发举荐信 */
  hasRecommended: boolean;
  /** 本月是否已拜访/互动 */
  interactedThisMonth: boolean;
  /** 最近一次互动台词 */
  lastQuote: string;
  /** 是否为玩家当前直属长官 */
  isDirectSuperior?: boolean;
  /** 是否属于基层/驻地同僚圈 */
  isLocalPeer?: boolean;
}

/** 官邸会谈实录条目（展示多句完整人设对白、DeepSeek/离线引擎来源与收获） */
export interface SocialDialogueLogEntry {
  id: string;
  dateLabel: string;
  speakerId: number;
  speakerName: string;
  speakerRank: string;
  speakerImageId: string;
  speakerCustomPortrait?: string;
  occasion: 'visit' | 'mentor' | 'promotion_recommend' | 'council' | 'staff_proposal' | 'directive_review';
  text: string;
  source: 'llm' | 'rule';
  modelLabel?: string;
  latencyMs?: number;
  fallbackReason?: string;
  affinityDelta: number;
  affinityAfter: number;
  summaryNote: string;
}

/** T1/T2 上司月度军令（取代越权乱拖国家主力，提供明确、高代入感的基层晋升路线！） */
export interface SuperiorDirectiveV2 {
  id: string;
  title: string;
  issuerName: string;
  issuerRank: string;
  kind: 'security_patrol' | 'economy_audit' | 'recon_border' | 'combat_patrol' | 'flank_escort';
  targetNodeId: number;
  targetNodeName: string;
  description: string;
  rewardMerits: number;
  completed: boolean;
}

export interface PlanetIncidentChoiceV2 {
  id: string;
  label: string;
  hint: string;
  /** 若玩家满足特定出身/属性/标签时显示额外红利标注 */
  bonusTag?: string;
  economyDelta: number;
  securityDelta: number;
  industryDelta: number;
  defenseDelta: number;
  moraleDelta: number;
  treasuryDelta: number;
  meritDelta: number;
  statGain?: Partial<AdmiralStats7>;
  outcomeText: string;
}

export interface PlanetIncidentV2 {
  id: string;
  templateId: string;
  nodeId: number;
  nodeName: string;
  category: 'smuggling' | 'aristocrat_tax' | 'starport_bid' | 'earth_cult' | 'pirates' | 'fezzan_intel' | 'shipyard_strike' | 'refugee_relief';
  severity: 'routine' | 'urgent' | 'crisis';
  title: string;
  description: string;
  dateLabel: string;
  choices: PlanetIncidentChoiceV2[];
}

export interface HistoryChoiceV2 {
  id: string;
  label: string;
  hint: string;
  /** 选择此项将强化正史或开启 IF 分岔 */
  branchKind: 'canon' | 'if_fork';
  outcomeSummary: string;
  meritDelta: number;
  treasuryDelta: number;
  fezzanOpenDelta?: boolean;
  /** 额外星系控制权变动（可选） */
  captureNodeId?: number;
  captureOwner?: StrategicOwner;
}

export interface HistoryEventNodeV2 {
  id: string;
  year: number;
  month: number;
  title: string;
  eraLabel: string;
  /** 触发时的实时分支判定：canon=按正史推进，if_fork=因玩家/自定义人物提前改写局势触发 IF 历史分岔 */
  resolvedBranch: 'canon' | 'if_fork';
  forkReason?: string;
  description: string;
  choices: HistoryChoiceV2[];
}

export interface HistoryForkRecordV2 {
  eventId: string;
  dateLabel: string;
  title: string;
  branch: 'canon' | 'if_fork';
  choiceLabel: string;
  summary: string;
}

export type StrategicScenarioId =
  | 'academy_793'
  | 'four_ex_00'
  | 'four_ex_01'
  | 'four_ex_02'
  | 'four_ex_03'
  | 'four_ex_04'
  | 'four_ex_05'
  | 'four_ex_06'
  | 'four_ex_07'
  | 'four_ex_08'
  | 'four_ex_09'
  | 'astarte_795'
  | 'lippstadt_797'
  | 'ragnarok_799';

export interface CampaignStartConfig {
  scenarioId: StrategicScenarioId;
  playerFaction: V2Faction;
  /** 若传入自定义军官 ID，则以该自定义人物为主角开局 */
  customOfficerId?: number | null;
  /** 可选指定历史军官 4EX 精确 ID（0..180，优先于名字查找，杜绝译名错配） */
  historicalAdmiralId?: number | null;
  /** 可选指定历史名将名（仅非自定义人物时有效） */
  historicalAdmiralName?: string | null;
  /** 是否让自建人物库中其他已保存角色作为 NPC 同局登场（D7 多自建人物共存） */
  includeCustomRoster?: boolean;
}

export interface PlayerCareerSnapshot {
  admiral: AdmiralProfile;
  origin: OfficerOriginId;
  rankIndex: number;      // 1=少尉 .. 11=元帅
  rankName: string;
  merits: number;
  nextRankMerits: number;
  garrisonNodeId: number;
  isWoundedOrDemoted: boolean;
  woundedMonthsLeft: number;
  demotionCount: number;
  recommendations: number;
  learnedSkills: SignatureSkillId[];
  ensignMissionsCompleted: number;
  /** 是否达到准将（rankIndex >= 7），可独立统率大舰队 */
  canCommandMainFleet: boolean;
  /** 当前任职身份：舰队司令 / 舰队副官参谋 / 驻地基层军官 */
  dutyRole: 'commander' | 'staff' | 'garrison';
  /** 若当前担任某舰队副官，记录所属舰队 ID 与长官名 */
  servingFleetId?: string | null;
  superiorName?: string | null;
  /** 生涯战绩统计（用于终局战史结算与生涯档案） */
  battlesFought?: number;
  victories?: number;
  defeats?: number;
  totalMonthsServed?: number;
  councilSubmittedThisMonth?: boolean;
}

export interface StrategicV2SaveMeta {
  slotId: string;
  isAutosave: boolean;
  label: string;
  savedAt: number;
  scenarioId: StrategicScenarioId;
  scenarioName: string;
  dateLabel: string;
  faction: V2Faction;
  protagonistName: string;
  protagonistImageId: string;
  protagonistCustomPortrait?: string;
  rankName: string;
  flagshipName: string;
  systemCount: number;
  fleetCount: number;
  treasury: number;
  merits: number;
  historyForkCount: number;
  winnerFaction: V2Faction | null;
}

export interface StrategicV2SaveData {
  version: 1;
  scenarioId: StrategicScenarioId;
  playerFaction: V2Faction;
  year: number;
  month: number;
  day: number;
  clockMode: StrategicClockMode;
  ap: number;
  maxAp: number;
  realtimePaused: boolean;
  realtimeSpeed: 1 | 2 | 4;
  dayAccum: number;
  systems: StarSystemV2[];
  fleets: StrategicFleetV2[];
  officers: StrategicOfficerV2[];
  career: PlayerCareerSnapshot;
  treasury: Record<V2Faction, number>;
  fezzan: FezzanDiplomacyV2;
  pendingEncounter: PendingEncounterV2 | null;
  winnerFaction: V2Faction | null;
  chronicle: ChronicleEntryV2[];
  relations: OfficerRelationV2[];
  activeIncident: PlanetIncidentV2 | null;
  pendingHistoryEvent: HistoryEventNodeV2 | null;
  historyForks: HistoryForkRecordV2[];
  triggeredHistoryIds: string[];
  usedIncidentTemplates: string[];
  incidentSeed: number;
  nextLogId: number;
  nextFleetSeq: number;
  aiThinkCooldownDays: number;
  /** Phase 1 新增：情报工作侦明节点（nodeId -> 剩余有效月数） */
  reconRevealedNodes?: Record<number, number>;
  /** Phase 1 新增：经上司/同僚引荐已解锁拜访权限的军官 ID 集合 */
  unlockedSocialIds?: number[];
  /** Phase 1 新增：官邸会谈历史实录（最新 12 条） */
  recentDialogues?: SocialDialogueLogEntry[];
  /** Phase 1 新增：本月上司派发军令 */
  activeDirective?: SuperiorDirectiveV2 | null;
  /** 据点与船坞重构新增状态（向后兼容旧档） */
  reservePool?: Record<V2Faction, ShipyardReservePool>;
  shipbuildOrders?: ShipbuildingOrderV2[];
  facilityOrders?: FacilityBuildOrderV2[];
  operationPlans?: JointOperationPlanV2[];
  warChronicle?: WarChronicleCommentV2[];
  monthlyDoctrine?: Record<V2Faction, MonthlyCampaignDoctrineV2 | null>;
  taxPolicy?: Record<V2Faction, TaxRatePolicy>;
  monthlyShipbuildUsed?: Record<V2Faction, number>;
}

export interface StrategicV2SaveSlot {
  meta: StrategicV2SaveMeta;
  data: StrategicV2SaveData;
}

export interface StrategicScenarioOption {
  id: StrategicScenarioId;
  code: string;
  name: string;
  year: number;
  month: number;
  day: number;
  subtitle: string;
  briefing: string;
  defaultEmpireAdmiral: string;
  defaultAllianceAdmiral: string;
  recommendedForCustom?: boolean;
  isFourExOfficial?: boolean;
}

export const STRATEGIC_V2_SCENARIOS: readonly StrategicScenarioOption[] = Object.freeze([
  {
    id: 'academy_793',
    code: 'UC793',
    name: 'UC793.4 · 军校毕业少尉初任（慢热生涯线）',
    year: 793,
    month: 4,
    day: 1,
    subtitle: '从基层行星治安、突发急报与拜师学艺起步，2~3 年熬资历步步改写银河史',
    briefing: '宇宙历793年4月，帝国与同盟仍在伊谢尔伦回廊两端积蓄军力。你以一介新任少尉身份外放边陲，在完整银河星域版图与双方主力舰队对峙格局下，从零书写自己的银河传奇。',
    defaultEmpireAdmiral: '缪拉',
    defaultAllianceAdmiral: '尤里安·敏兹',
    recommendedForCustom: true,
  },
  {
    id: 'four_ex_00',
    code: 'EP-01',
    name: 'UC795.9 · 征服星星的大海',
    year: 795,
    month: 9,
    day: 11,
    subtitle: '第4次迪亚马特会战（帝国16队8.9万舰 / 同盟13队14.9万舰）',
    briefing: '宇宙历795年9月11日，银河帝国宇宙舰队司令长官缪肯贝格率远征军与同盟军对峙迪亚马特星系，莱因哈特与杨威利即将崭露头角。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_01',
    code: 'EP-02',
    name: 'UC796.2 · 在永远的黑夜之中',
    year: 796,
    month: 2,
    day: 1,
    subtitle: '亚斯提星域会战（莱因哈特2万舰孤军破敌 vs 同盟第2/4/6舰队4万大军）',
    briefing: '宇宙历796年2月，年轻的莱因哈特率2万精锐侵入亚斯提星域，同盟军以第2、4、6舰队三面合围。身任第2舰队参谋的杨威利即将以奇迹一战成名。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_02',
    code: 'EP-03',
    name: 'UC796.5 · 第十三舰队诞生',
    year: 796,
    month: 5,
    day: 1,
    subtitle: '第7次伊谢尔伦要塞攻防战（杨威利7千半编第13舰队智取伊谢尔伦！）',
    briefing: '宇宙历796年5月，同盟重组残兵设立半编第13舰队，由杨威利少将挂帅，直指帝国在回廊的铁壁门户——伊谢尔伦要塞。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_03',
    code: 'EP-04',
    name: 'UC796.8 · 山雨欲来风满楼',
    year: 796,
    month: 8,
    day: 12,
    subtitle: '同盟军帝国领域大侵攻（伊谢尔伦已归同盟，罗波斯率大军远征帝国腹地）',
    briefing: '宇宙历796年8月12日，夺取伊谢尔伦后的同盟军举国倾兵远征帝国领土；莱因哈特元帅布下清野焦土大网静候决战。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_04',
    code: 'EP-05',
    name: 'UC796.10 · 死线',
    year: 796,
    month: 10,
    day: 10,
    subtitle: '阿姆利札星域会战（帝国16队18.7万舰反扑合围，同盟残部背水血战）',
    briefing: '宇宙历796年10月10日，补给线崩断的同盟远征军被帝国大军围困于阿姆利札星域，杨威利舰队殿后苦战力保残部生还。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_05',
    code: 'EP-06',
    name: 'UC797.4 · 黄金之树倒下',
    year: 797,
    month: 4,
    day: 1,
    subtitle: '立普休塔特战役（帝国门阀贵族割据内乱，莱因哈特群星迎战旧贵族）',
    briefing: '宇宙历797年4月，帝国皇帝驾崩引发门阀贵族以秃鹰之城为据点公然叛乱；同盟亦爆发救国军事会议政变，双强同陷内乱风暴。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_06',
    code: 'EP-07',
    name: 'UC798.4 · 要塞对要塞',
    year: 798,
    month: 4,
    day: 10,
    subtitle: '第8次伊谢尔伦攻防战（秃鹰之城跃迁回廊，两大超级要塞正面炮击！）',
    briefing: '宇宙历798年4月10日，帝国军为秃鹰之城加装瓦普引擎将其直接跃迁至伊谢尔伦回廊，史无前例的「要塞对要塞」炮击战一触即发。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_07',
    code: 'EP-08',
    name: 'UC798.11 · 终结号角响起',
    year: 798,
    month: 11,
    day: 20,
    subtitle: '『诸神的黄昏』作战（罗严塔尔牵制回廊，莱因哈特剑指费沙回廊！）',
    briefing: '宇宙历798年11月20日，罗严塔尔率重兵在伊谢尔伦牵制杨威利，莱因哈特决意撕破费沙中立防线，对同盟本土发起总攻。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_08',
    code: 'EP-09',
    name: 'UC799.2 · 双头之蛇',
    year: 799,
    month: 2,
    day: 8,
    subtitle: '兰提马利欧星域会战（费沙已陷落，帝国13万大军压境同盟腹地）',
    briefing: '宇宙历799年2月8日，压制费沙后的帝国远征军全线涌入同盟领，比克古与同盟主力在兰提马利欧展开悲壮迎击。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
  {
    id: 'four_ex_09',
    code: 'EP-10',
    name: 'UC799.4 · 皇帝万岁',
    year: 799,
    month: 4,
    day: 1,
    subtitle: '巴米利恩星域决战（莱因哈特与杨威利宿命终极对决！）',
    briefing: '宇宙历799年4月，同盟仅存17座星系，杨威利在巴米利恩布下层层诱敌之阵直指莱因哈特本阵；米达麦亚与罗严塔尔疾驰援救。',
    defaultEmpireAdmiral: '莱因哈特',
    defaultAllianceAdmiral: '杨威利',
    isFourExOfficial: true,
  },
]);
