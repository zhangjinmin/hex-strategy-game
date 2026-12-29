/**
 * tacticalV2/tacticalEngine.ts — 银英多对多立体大会战物理引擎 v2.3
 *
 * 完整架构：
 * 1. 多对多银英会战模式：1v1（单主力对决）/ 2v2（双翼大会战）/ 3v3（三路银英决战：莱因哈特+米达麦亚+罗严塔尔 vs 杨威利+比克古+亚典波罗）；
 * 2. 丰富 3D 宇宙空域与主动机关（terrainV2.ts）：星云隐蔽+破云奇袭、杰夫粒子云激光引爆、机雷区断招、小行星带掩体、引力井弹射；
 * 3. 后勤补给网与斩链玩法（logisticsV2.ts）：东西基地 + 中线 3 座可争夺中继站 + 真实海战物理往返 AUX 运输船队（可被猎杀斩链）；
 * 4. 真正智能的多对多友军/敌军协同 AI（multiFleetAI.ts）：避雷、星云伏击、主动绕后突袭运输船、反突袭截击、钳形夹击(+35%)、玩家一键友军信号 [Z/X/C/V]（受中继通信延迟约束）；
 * 5. 纯海战物理（零横移、同步转向前队变后队、O(N) 碰撞、850u 舰载机放飞+减速进近回库闭环、5 乘区高倍率爆发、前摇 0.25x 战术减速、战后复盘）。
 */

import {
  V2_RANK_SCALES,
  V2_SHIP_SPECS,
  type V2EnemyDoctrineId,
  type V2Explosion,
  type V2Faction,
  type V2Fighter,
  type V2Fleet,
  type V2FormationType,
  type V2LaserBeam,
  type V2RankScaleId,
  type V2ScoutUnit,
  type V2ShieldImpact,
  type V2Ship,
  type V2ShipClass,
} from './types';
import {
  V2_FORMATION_META,
  buildFormationSlots3D,
  reassignFormationSlotsByProximity,
  slotToWorld,
} from './formations';
import {
  angleDiff,
  clamp,
  computeStationKeepingOrder,
  stepNavalShip,
  wrapAngle,
} from './navalPhysics';
import { resolveShipCollisions } from './collision';
import {
  FIGHTER_AUTO_LAUNCH_RANGE,
  launchFighterWaves,
  stepFighters,
} from './fighters';
import { getDoctrineMeta } from './aiCommander';
import {
  createFleetTerrainStatus,
  findLiveZephyrAt,
  terrainIncomingDmgMul,
  terrainSpeedMul,
  tickTerrainZones,
  updateFleetTerrainStatus,
  type FleetTerrainStatus,
  type V2TerrainZone,
} from './terrainV2';
import {
  generateTacticalMap,
  type V2BackdropPlanet,
  type V2GeneratedMap,
  type V2MapId,
} from './mapsV2';
import {
  damageFortress,
  isPointInThorCorridor,
  stepFortress,
  type V2FortressState,
} from './fortressV2';
import {
  createFogOfWarState,
  markFleetFiringReveal,
  updateFogOfWar,
  type FogOfWarState,
} from './fogOfWarV2';
import {
  createLogisticsState,
  getRelayDelaySec,
  stepLogistics,
  type LogisticsState,
} from './logisticsV2';
import {
  ALLY_SIGNAL_META,
  evaluateSmartFleetAI,
  isFleetUnderPincer,
  type AllySignalType,
  type FleetAIBrain,
  type PendingAllySignal,
} from './multiFleetAI';
import {
  TACTICAL_ORDER_SPECS,
  addMomentum,
  castMomentumUltimate,
  castTacticalOrder,
  createPlayerTacticalState,
  isOrderActive,
  isUltimateActive,
  type PlayerTacticalState,
  type TacticalOrderId,
} from '../battle/PlayerOrderLock';
import {
  TELEGRAPH_SPECS,
  checkTelegraphCounter,
  createTelegraphState,
  dismissSlowMo,
  getEmpoweredDmgMul,
  isFleetVulnerable,
  tickTelegraph,
  tryStartTelegraph,
  type TelegraphState,
} from '../battle/TacticalTelegraphSystem';
import { computeDamageV2, type HitSide } from '../battle/DamageModelV2';
import { createCPState, updateCPState, type CPState } from '../../services/CommandPointSystem';
import { deriveAdmiralTacticalProfile, safeDecideTacticalIntent } from '../brainV2';
import { computeFleetEffectiveReport } from '../strategicV2/fleetStaffSystem';
import {
  findAdmiralProfileByName,
  publishBattleOutcome,
  resolveFlagshipModelFiles,
  totalLoreShipsOf,
  type BattleFleetInput,
  type BattleLaunchPayload,
  type BattleOutcomeReport,
  type FleetOutcomeRecord,
  type LoreFleetComposition,
} from './battleBridgeV2';

export type BattleMatchupMode = '1v1' | '2v2' | '3v3';

export interface SandboxConfig {
  matchup: BattleMatchupMode;
  rankScale: V2RankScaleId;
  enemyDoctrine: V2EnemyDoctrineId;
  combatEnabled: boolean;
  mapId?: V2MapId;
  mapSeed?: number;
  fogOfWarEnabled?: boolean;
}

export interface BattleFeedEvent {
  id: number;
  text: string;
  color: string;
  ts: number;
}

export interface BattleResultSummary {
  winner: 'empire' | 'alliance';
  reason: string;
  durationSec: number;
  empireRemaining: number;
  empireInitial: number;
  allianceRemaining: number;
  allianceInitial: number;
  countersTriggered: number;
  peakDamageMul: number;
  collisions: number;
  fightersLaunched: number;
  fightersRecovered: number;
  zephyrDetonations: number;
  pincerHits: number;
  enemyConvoysDestroyed: number;
  fortressDestroyed?: boolean;
  thorShotsSurvived?: number;
}

export class TacticalV2Engine {
  public matchup: BattleMatchupMode = '3v3';
  public playerFaction: V2Faction = 'empire';
  public activePayload: BattleLaunchPayload | null = null;
  public mapId: V2MapId = 'random_sector';
  public mapInfo!: V2GeneratedMap;
  public fortress: V2FortressState | null = null;
  public planets: V2BackdropPlanet[] = [];
  public fogOfWar: FogOfWarState = createFogOfWarState(true);

  public fleets: V2Fleet[] = [];
  public scouts: V2ScoutUnit[] = [];
  public fighters: V2Fighter[] = [];
  public lasers: V2LaserBeam[] = [];
  public explosions: V2Explosion[] = [];
  public shieldImpacts: V2ShieldImpact[] = [];
  public terrainZones: V2TerrainZone[] = [];
  public fleetTerrain: Map<number, FleetTerrainStatus> = new Map();
  public logistics!: LogisticsState;
  public aiBrains: Map<number, FleetAIBrain> = new Map();

  public elapsedSec = 0;
  public combatEnabled = true;
  public paused = false;
  public timeScale = 1.0;

  // ── 战术博弈 & 友军协同信号 ──
  public cpState: CPState = createCPState(90);
  public playerTactical: PlayerTacticalState = createPlayerTacticalState();
  public telegraphState: TelegraphState = createTelegraphState();
  public activeAllySignal: AllySignalType | null = null;
  public pendingAllySignal: PendingAllySignal | null = null;

  // ── 实时遥测与统计 ──
  public collisionCount = 0;
  public zephyrDetonations = 0;
  public pincerHits = 0;
  public fightersLaunched = { empire: 0, alliance: 0 };
  public fightersRecovered = { empire: 0, alliance: 0 };
  public lastCallout: { text: string; color: string; ts: number } | null = null;
  public dramaBanner: { text: string; color: string; ts: number } | null = null;
  public feedLog: BattleFeedEvent[] = [];
  public battleResult: BattleResultSummary | null = null;

  private nextShipId = 1;
  private nextFxId = 1;
  private nextLogId = 1;
  private shipSpacing = 36;
  private nextTelegraphCheckSec = 8;
  private nextBrainInflectionSec = 5;
  private brainInflectionInFlight = false;
  private manualSortiePulse = false;
  private battleSeed = Math.floor(Math.random() * 8999) + 1000;
  private pincerAnnouncedAt = -100;
  private fortressSlowMoUntilRealMs = 0;

  constructor(config?: Partial<SandboxConfig>) {
    this.resetSandbox({
      matchup: config?.matchup ?? '3v3',
      rankScale: config?.rankScale ?? 'rear_admiral',
      enemyDoctrine: config?.enemyDoctrine ?? 'yang',
      combatEnabled: config?.combatEnabled ?? true,
      mapId: config?.mapId ?? 'random_sector',
      mapSeed: config?.mapSeed,
      fogOfWarEnabled: config?.fogOfWarEnabled ?? true,
    });
  }

  public resetSandbox(config: SandboxConfig): void {
    this.activePayload = null;
    this.playerFaction = 'empire';
    this.matchup = config.matchup;
    this.mapId = config.mapId ?? this.mapId ?? 'random_sector';
    this.fleets = [];
    this.scouts = [];
    this.fighters = [];
    this.lasers = [];
    this.explosions = [];
    this.shieldImpacts = [];
    this.fleetTerrain.clear();
    this.aiBrains.clear();

    this.elapsedSec = 0;
    this.combatEnabled = config.combatEnabled;
    this.paused = false;
    this.collisionCount = 0;
    this.zephyrDetonations = 0;
    this.pincerHits = 0;
    this.fightersLaunched = { empire: 0, alliance: 0 };
    this.fightersRecovered = { empire: 0, alliance: 0 };
    this.lastCallout = null;
    this.dramaBanner = null;
    this.feedLog = [];
    this.battleResult = null;
    this.activeAllySignal = null;
    this.pendingAllySignal = null;
    this.nextShipId = 1;
    this.nextFxId = 1;
    this.nextTelegraphCheckSec = 7.5;
    this.nextBrainInflectionSec = 5;
    this.brainInflectionInFlight = false;
    this.manualSortiePulse = false;
    this.pincerAnnouncedAt = -100;
    this.fortressSlowMoUntilRealMs = 0;
    if (typeof config.mapSeed === 'number') {
      this.battleSeed = config.mapSeed;
    } else {
      // 每次重开随机星域跳到全新星系种子，保证每局地形原型与排布迥然不同
      this.battleSeed = (this.battleSeed * 1664525 + 1013904223 + Math.floor(Math.random() * 997)) % 89999 + 1000;
    }

    this.cpState = createCPState(90);
    this.playerTactical = createPlayerTacticalState();
    this.telegraphState = createTelegraphState();
    this.fogOfWar = createFogOfWarState(config.fogOfWarEnabled ?? this.fogOfWar?.enabled ?? true);

    const preset = V2_RANK_SCALES.find((r) => r.id === config.rankScale) ?? V2_RANK_SCALES[1];
    const doc = getDoctrineMeta(config.enemyDoctrine);
    const fleetPerSide = config.matchup === '3v3' ? 3 : (config.matchup === '2v2' ? 2 : 1);

    // 多对多时按分舰队合理分摊实体上限，确保 3v3 也能稳保 60FPS 且每支舰队依然恢弘立体（单队 110~320 艘，总计 650~900 艘！）
    const visualPerFleet = fleetPerSide === 1
      ? preset.visualShips
      : Math.max(95, Math.round(Math.min(preset.visualShips, 440 / fleetPerSide)));
    const lorePerFleet = preset.loreShips;
    this.shipSpacing = visualPerFleet >= 280 ? 35 : (visualPerFleet >= 160 ? 33 : 30);
    const defaultStartOffset = fleetPerSide >= 2 ? 840 : (visualPerFleet >= 300 ? 720 : 580);

    // 1. 生成真正随机的星域地图 OR 特殊标志地图（如伊谢尔伦要塞回廊）
    this.mapInfo = generateTacticalMap(this.mapId, this.battleSeed, defaultStartOffset);
    const startOffset = this.mapInfo.recommendedStartOffset ?? defaultStartOffset;
    this.terrainZones = this.mapInfo.terrainZones;
    this.fortress = this.mapInfo.fortress;
    this.planets = this.mapInfo.planets;

    // 2. 生成后勤补给基地 + 中线 3 座可争夺中继站 + AUX 运输船队
    const convoysPerSide = fleetPerSide >= 2 ? 3 : 2;
    this.logistics = createLogisticsState(
      startOffset,
      convoysPerSide,
      () => this.nextShipId++,
      this.mapInfo.relayPositions,
      this.playerFaction,
    );
    // 伊谢尔伦地图把敌方基地后移到要塞东侧庇护所
    if (this.fortress) {
      const eBase = this.logistics.nodes.find((n) => n.id === 'base_enemy');
      if (eBase) eBase.x = this.fortress.x + 420;
    }

    // 3. 构建帝国（玩家主力 id=1 + 友军分舰队）与同盟（敌军主力 id=2 + 敌军侧翼/游击分舰队）
    const enemyMainX = this.fortress ? this.fortress.x - 410 : startOffset;
    const reinhard = findAdmiralProfileByName('莱因哈特');
    const enemyAdm = findAdmiralProfileByName(doc.admiralName);
    const playerMain = this.createFleet({
      id: 1,
      name: `莱因哈特主力（总旗舰·${lorePerFleet.toLocaleString()}艘）`,
      faction: 'empire',
      team: 1,
      loreTotalShips: lorePerFleet,
      formation: 'wedge',
      anchorX: -startOffset,
      anchorZ: 0,
      heading: 0,
      shipCount: visualPerFleet,
      isPlayerControlled: true,
      admiral: reinhard ?? undefined,
    });
    const enemyMain = this.createFleet({
      id: 2,
      name: `${doc.admiralName}主力（敌旗舰·${lorePerFleet.toLocaleString()}艘）`,
      faction: 'alliance',
      team: 2,
      loreTotalShips: lorePerFleet,
      formation: doc.preferredFormation,
      anchorX: enemyMainX,
      anchorZ: 0,
      heading: Math.PI,
      shipCount: visualPerFleet,
      admiral: enemyAdm ?? undefined,
    });
    this.fleets.push(playerMain, enemyMain);
    this.registerFleetBrain(enemyMain.id, doc.admiralName, 'main', doc.aggression, doc.counterAdaptRate, 1);

    if (fleetPerSide >= 2) {
      const wingZ = this.fortress ? 470 : 540;
      const mitter = findAdmiralProfileByName('米达麦亚');
      const atten = findAdmiralProfileByName('亚典波罗');
      const allyNorth = this.createFleet({
        id: 3,
        name: '米达麦亚分舰队（疾风右翼）',
        faction: 'empire',
        team: 1,
        loreTotalShips: Math.round(lorePerFleet * 0.75),
        formation: 'spindle',
        anchorX: -startOffset + 80,
        anchorZ: -wingZ,
        heading: 0.08,
        shipCount: Math.round(visualPerFleet * 0.85),
        admiral: mitter ?? undefined,
      });
      const enemyNorth = this.createFleet({
        id: 4,
        name: '亚典波罗分舰队（敌游击翼）',
        faction: 'alliance',
        team: 2,
        loreTotalShips: Math.round(lorePerFleet * 0.75),
        formation: 'spindle',
        anchorX: enemyMainX + 60,
        anchorZ: -wingZ,
        heading: Math.PI - 0.08,
        shipCount: Math.round(visualPerFleet * 0.85),
        admiral: atten ?? undefined,
      });
      this.fleets.push(allyNorth, enemyNorth);
      this.registerFleetBrain(allyNorth.id, '米达麦亚', 'flanker', 0.88, 0.75, -1);
      this.registerFleetBrain(enemyNorth.id, '亚典波罗', 'raider', 0.82, 0.78, -1);
    }

    if (fleetPerSide >= 3) {
      const wingZ = this.fortress ? 470 : 540;
      const reuenthal = findAdmiralProfileByName('罗严塔尔');
      const bucock = findAdmiralProfileByName('比克古');
      const allySouth = this.createFleet({
        id: 5,
        name: '罗严塔尔分舰队（双璧左翼）',
        faction: 'empire',
        team: 1,
        loreTotalShips: Math.round(lorePerFleet * 0.75),
        formation: 'line',
        anchorX: -startOffset + 60,
        anchorZ: wingZ,
        heading: -0.08,
        shipCount: Math.round(visualPerFleet * 0.85),
        admiral: reuenthal ?? undefined,
      });
      const enemySouth = this.createFleet({
        id: 6,
        name: '比克古分舰队（敌铁壁翼）',
        faction: 'alliance',
        team: 2,
        loreTotalShips: Math.round(lorePerFleet * 0.75),
        formation: 'square',
        anchorX: enemyMainX + 60,
        anchorZ: wingZ,
        heading: Math.PI + 0.08,
        shipCount: Math.round(visualPerFleet * 0.85),
        admiral: bucock ?? undefined,
      });
      this.fleets.push(allySouth, enemySouth);
      this.registerFleetBrain(allySouth.id, '罗严塔尔', 'guardian', 0.76, 0.82, 1);
      this.registerFleetBrain(enemySouth.id, '比克古', 'flanker', 0.55, 0.84, 1);
    }

    for (const fl of this.fleets) {
      this.fleetTerrain.set(fl.id, createFleetTerrainStatus());
      (fl as any).supply = 100;
      (fl as any).inSupply = true;
    }

    // 双方主力各放出一支正规巡哨侦察分队（迷雾下侦察舰开局前出点亮敌情至关重要！）
    this.spawnScoutDetachment(playerMain, enemyMain.id);
    this.spawnScoutDetachment(enemyMain, playerMain.id);

    // 立即计算第 0 帧战争迷雾（避免开局一帧闪现全图敌舰）
    const initCenters = new Map<number, { x: number; y: number; z: number }>();
    for (const fl of this.fleets) initCenters.set(fl.id, this.computeFleetCentroid(fl));
    updateFogOfWar(this.fogOfWar, {
      fleets: this.fleets,
      centers: initCenters,
      scouts: this.scouts,
      fighters: this.fighters,
      logistics: this.logistics,
      terrainZones: this.terrainZones,
      fleetTerrain: this.fleetTerrain,
      fortress: this.fortress,
      elapsedSec: 0,
    });

    if (this.fortress) {
      this.pushDrama(`★ 【${this.fortress.name}攻防战】开幕！警觉【${this.fortress.weaponName}】周期齐射，躲避红廊并攻陷要塞！`, '#fbbf24');
    } else {
      const modeTitle = config.matchup === '3v3' ? '三路会战(3v3)' : (config.matchup === '2v2' ? '双翼会战(2v2)' : '主力单挑(1v1)');
      this.pushDrama(`★ 【${this.mapInfo.sectorTitle}】${modeTitle} · ${this.mapInfo.archetypeDesc}`, '#38bdf8');
    }
  }

  /**
   * M1 正式战局加载器：从 BattleBridgeV2 接收真实提督、专属旗舰 GLB、实舰编成与 28 维标签个性开战！
   * 支持玩家执掌帝国或同盟任一阵营，也支持尉官巡逻小分队模式与主力大会战。
   */
  public loadBattlePayload(payload: BattleLaunchPayload): void {
    this.activePayload = payload;
    this.playerFaction = payload.playerFaction;
    this.mapId = payload.mapId;

    const team1Inputs = payload.fleets.filter((f) => f.team === 1);
    const team2Inputs = payload.fleets.filter((f) => f.team === 2);
    const maxPerSide = Math.max(1, team1Inputs.length, team2Inputs.length);
    this.matchup = maxPerSide >= 3 ? '3v3' : (maxPerSide === 2 ? '2v2' : '1v1');

    this.fleets = [];
    this.scouts = [];
    this.fighters = [];
    this.lasers = [];
    this.explosions = [];
    this.shieldImpacts = [];
    this.fleetTerrain.clear();
    this.aiBrains.clear();

    this.elapsedSec = 0;
    this.combatEnabled = true;
    this.paused = false;
    this.collisionCount = 0;
    this.zephyrDetonations = 0;
    this.pincerHits = 0;
    this.fightersLaunched = { empire: 0, alliance: 0 };
    this.fightersRecovered = { empire: 0, alliance: 0 };
    this.lastCallout = null;
    this.dramaBanner = null;
    this.feedLog = [];
    this.battleResult = null;
    this.activeAllySignal = null;
    this.pendingAllySignal = null;
    this.nextShipId = 1;
    this.nextFxId = 1;
    this.nextTelegraphCheckSec = 7.5;
    this.nextBrainInflectionSec = 5;
    this.brainInflectionInFlight = false;
    this.manualSortiePulse = false;
    this.pincerAnnouncedAt = -100;
    this.fortressSlowMoUntilRealMs = 0;
    if (typeof payload.mapSeed === 'number') {
      this.battleSeed = payload.mapSeed;
    } else {
      this.battleSeed = (this.battleSeed * 1664525 + 1013904223 + Math.floor(Math.random() * 997)) % 89999 + 1000;
    }

    this.cpState = createCPState(90);
    this.playerTactical = createPlayerTacticalState();
    this.telegraphState = createTelegraphState();
    this.fogOfWar = createFogOfWarState(payload.fogOfWarEnabled);

    const visualCapPerSide = maxPerSide === 1 ? 320 : (maxPerSide === 2 ? 380 : 420);
    const visualBudgetPerFleet = Math.round(visualCapPerSide / maxPerSide);
    this.shipSpacing = visualBudgetPerFleet >= 260 ? 35 : (visualBudgetPerFleet >= 140 ? 33 : 28);
    const defaultStartOffset = maxPerSide >= 2 ? 840 : (payload.source === 'ensign_mission' ? 520 : 680);

    this.mapInfo = generateTacticalMap(this.mapId, this.battleSeed, defaultStartOffset);
    if (payload.sectorName) this.mapInfo.sectorTitle = payload.sectorName;
    const startOffset = this.mapInfo.recommendedStartOffset ?? defaultStartOffset;
    this.terrainZones = this.mapInfo.terrainZones;
    this.fortress = this.mapInfo.fortress;
    if (this.fortress && payload.fortressTeam) {
      this.fortress.team = payload.fortressTeam;
      this.fortress.faction = payload.fortressTeam === 1
        ? payload.playerFaction
        : (payload.playerFaction === 'empire' ? 'alliance' : 'empire');
    }
    this.planets = this.mapInfo.planets;

    const convoysPerSide = payload.source === 'ensign_mission' ? 1 : (maxPerSide >= 2 ? 3 : 2);
    this.logistics = createLogisticsState(
      startOffset,
      convoysPerSide,
      () => this.nextShipId++,
      this.mapInfo.relayPositions,
      payload.playerFaction,
    );
    if (this.fortress) {
      const fortBase = this.logistics.nodes.find((n) => n.ownerTeam === this.fortress!.team && n.kind === 'base');
      if (fortBase) fortBase.x = this.fortress.x + (this.fortress.team === 2 ? 420 : -420);
    }

    const enemyMainX = this.fortress && this.fortress.team === 2 ? this.fortress.x - 410 : startOffset;
    const wingZ = this.fortress ? 470 : 540;
    const zOffsetsFor = (idx: number): number => (idx === 0 ? 0 : (idx === 1 ? -wingZ : wingZ));

    const spawnFromInput = (input: BattleFleetInput, localIdx: number, runtimeId: number) => {
      const staffRep = computeFleetEffectiveReport(input.admiral, input.staff ?? []);
      const profile = deriveAdmiralTacticalProfile(staffRep.effectiveProfile);
      const loreTotal = totalLoreShipsOf(input.loreComposition);
      const autoVisual = Math.max(
        28,
        Math.min(visualBudgetPerFleet, Math.round((loreTotal / 12000) * 280)),
      );
      const visualCount = input.visualShipOverride ?? autoVisual;
      const isTeam1 = input.team === 1;
      const zOff = zOffsetsFor(localIdx);
      const xPos = isTeam1
        ? (-startOffset + (localIdx > 0 ? 70 : 0))
        : (enemyMainX + (localIdx > 0 ? 60 : 0));
      const heading = isTeam1
        ? (localIdx === 1 ? 0.08 : (localIdx === 2 ? -0.08 : 0))
        : (localIdx === 1 ? Math.PI - 0.08 : (localIdx === 2 ? Math.PI + 0.08 : Math.PI));

      const fleet = this.createFleet({
        id: runtimeId,
        name: input.name,
        faction: input.faction,
        team: input.team,
        loreTotalShips: loreTotal,
        formation: input.formation ?? profile.preferredFormation,
        anchorX: xPos,
        anchorZ: zOff,
        heading,
        shipCount: visualCount,
        isPlayerControlled: !!input.isPlayerControlled,
        strategicFleetId: input.strategicFleetId,
        admiral: input.admiral,
        staff: input.staff,
        loreComposition: input.loreComposition,
      });
      this.fleets.push(fleet);

      if (!fleet.isPlayerControlled) {
        const role = input.role ?? (localIdx === 0 ? 'main' : profile.role);
        const flankSign: 1 | -1 = localIdx === 1 ? -1 : 1;
        this.registerFleetBrain(
          fleet.id,
          input.admiral.name,
          role,
          profile.aggression,
          profile.adaptRate,
          flankSign,
        );
      }
      return { fleet, profile };
    };

    let nextFleetId = 1;
    let playerMainFleet: V2Fleet | null = null;
    let enemyMainFleet: V2Fleet | null = null;
    let playerOpeningCry = '';

    // 确保玩家直控舰队先拿到 id=1（兼容既有快捷键与渲染器），其次敌主舰队拿到 id=2
    const orderedT1 = [...team1Inputs].sort((a, b) => (b.isPlayerControlled ? 1 : 0) - (a.isPlayerControlled ? 1 : 0));
    if (orderedT1.length > 0 && !orderedT1.some((f) => f.isPlayerControlled)) {
      orderedT1[0] = { ...orderedT1[0], isPlayerControlled: true };
    }

    if (orderedT1.length > 0) {
      const r = spawnFromInput(orderedT1[0], 0, nextFleetId++);
      playerMainFleet = r.fleet;
      playerOpeningCry = r.profile.openingCry;
    }
    if (team2Inputs.length > 0) {
      const r = spawnFromInput(team2Inputs[0], 0, nextFleetId++);
      enemyMainFleet = r.fleet;
    }
    for (let i = 1; i < orderedT1.length; i++) {
      spawnFromInput(orderedT1[i], i, nextFleetId++);
    }
    for (let i = 1; i < team2Inputs.length; i++) {
      spawnFromInput(team2Inputs[i], i, nextFleetId++);
    }

    for (const fl of this.fleets) {
      this.fleetTerrain.set(fl.id, createFleetTerrainStatus());
      (fl as any).supply = 100;
      (fl as any).inSupply = true;
    }

    if (playerMainFleet && enemyMainFleet) {
      this.spawnScoutDetachment(playerMainFleet, enemyMainFleet.id);
      this.spawnScoutDetachment(enemyMainFleet, playerMainFleet.id);
    }

    const initCenters = new Map<number, { x: number; y: number; z: number }>();
    for (const fl of this.fleets) initCenters.set(fl.id, this.computeFleetCentroid(fl));
    updateFogOfWar(this.fogOfWar, {
      fleets: this.fleets,
      centers: initCenters,
      scouts: this.scouts,
      fighters: this.fighters,
      logistics: this.logistics,
      terrainZones: this.terrainZones,
      fleetTerrain: this.fleetTerrain,
      fortress: this.fortress,
      elapsedSec: 0,
    });

    if (this.fortress) {
      this.pushDrama(`★ 【${this.mapInfo.sectorTitle}】开幕！${playerOpeningCry}`, '#fbbf24');
    } else {
      this.pushDrama(`★ 【${this.mapInfo.sectorTitle}】${playerOpeningCry}`, '#38bdf8');
    }
    if (enemyMainFleet?.admiralName) {
      this.pushFeed(`敌方主帅：${enemyMainFleet.admiralRank || ''}${enemyMainFleet.admiralName}（${enemyMainFleet.styleSummary || '常规阵法'}）`, '#f472b6');
    }
  }

  private registerFleetBrain(
    fleetId: number,
    admiralName: string,
    role: 'main' | 'flanker' | 'raider' | 'guardian',
    aggression: number,
    adaptRate: number,
    flankSign: 1 | -1,
  ): void {
    this.aiBrains.set(fleetId, {
      fleetId,
      admiralName,
      role,
      aggression,
      adaptRate,
      nextThinkSec: 1.5 + (fleetId % 3) * 0.6,
      nextFormSec: 6.5 + (fleetId % 3) * 1.5,
      flankSign,
      currentIntent: '展开阵型接敌',
      targetFleetId: null,
    });
  }

  private pushFeed(text: string, color = '#cbd5e1'): void {
    this.feedLog.unshift({ id: this.nextLogId++, text, color, ts: Date.now() });
    if (this.feedLog.length > 10) this.feedLog.pop();
  }

  private pushCallout(text: string, color = '#38bdf8'): void {
    this.lastCallout = { text, color, ts: Date.now() };
  }

  private pushDrama(text: string, color = '#fbbf24'): void {
    this.dramaBanner = { text, color, ts: Date.now() };
    this.pushFeed(text, color);
  }

  private createFleet(opts: {
    id: number;
    name: string;
    faction: V2Faction;
    team: 1 | 2;
    loreTotalShips: number;
    formation: V2FormationType;
    anchorX: number;
    anchorZ: number;
    heading: number;
    shipCount: number;
    isPlayerControlled?: boolean;
    strategicFleetId?: string;
    admiral?: import('../brainV2/types').AdmiralProfile;
    staff?: import('../brainV2/types').AdmiralProfile[];
    loreComposition?: LoreFleetComposition;
  }): V2Fleet {
    const slots = buildFormationSlots3D(opts.formation, opts.shipCount, this.shipSpacing);
    const ships: V2Ship[] = [];
    const staffRep = opts.admiral ? computeFleetEffectiveReport(opts.admiral, opts.staff ?? []) : null;
    const profile = staffRep ? deriveAdmiralTacticalProfile(staffRep.effectiveProfile) : null;
    const mergedMods = staffRep ? staffRep.effectiveMods : profile?.mods;
    const speedMul = mergedMods?.speedMul ?? 1.0;
    const hpMul = mergedMods?.defenseMul ?? 1.0;
    const baseCruise = 22 * speedMul;

    // 按真实实舰编制比例切分各舰种视觉数量（无编制时走标准比例）
    const nonFlag = Math.max(0, opts.shipCount - 1);
    let bbCount: number;
    let cvCount: number;
    let crCount: number;
    if (opts.loreComposition) {
      const c = opts.loreComposition;
      const bbLore = c.battleships + (c.fastBattleships ?? 0);
      const combatTotal = Math.max(1, bbLore + c.carriers + c.cruisers + c.destroyers);
      bbCount = Math.round(nonFlag * (bbLore / combatTotal));
      cvCount = c.carriers > 0 ? Math.max(1, Math.round(nonFlag * (c.carriers / combatTotal))) : 0;
      crCount = Math.round(nonFlag * (c.cruisers / combatTotal));
      // 防止舍入溢出
      const sum3 = bbCount + cvCount + crCount;
      if (sum3 > nonFlag) {
        bbCount = Math.max(0, bbCount - (sum3 - nonFlag));
      }
    } else {
      cvCount = Math.max(3, Math.round(opts.shipCount * 0.08));
      bbCount = Math.round(opts.shipCount * 0.42);
      crCount = Math.round(opts.shipCount * 0.28);
    }

    const battleshipEnd = 1 + bbCount;
    const carrierEnd = battleshipEnd + cvCount;
    const cruiserEnd = carrierEnd + crCount;
    const initialClassCounts: Record<V2ShipClass, number> = {
      flagship: 0,
      battleship: 0,
      carrier: 0,
      cruiser: 0,
      destroyer: 0,
      scout: 0,
    };

    for (let i = 0; i < opts.shipCount; i++) {
      let cls: V2ShipClass;
      if (i === 0) cls = 'flagship';
      else if (i < battleshipEnd) cls = 'battleship';
      else if (i < carrierEnd) cls = 'carrier';
      else if (i < cruiserEnd) cls = 'cruiser';
      else cls = 'destroyer';

      initialClassCounts[cls]++;
      const spec = V2_SHIP_SPECS[cls];
      const scaledMaxHp = Math.round(spec.maxHp * hpMul);
      const wpos = slotToWorld(opts.anchorX, opts.anchorZ, opts.heading, slots[i]);
      ships.push({
        id: this.nextShipId++,
        fleetId: opts.id,
        faction: opts.faction,
        classType: cls,
        isFlagship: i === 0,
        x: wpos.x,
        y: wpos.y,
        z: wpos.z,
        heading: opts.heading,
        speed: baseCruise * 0.65,
        omega: 0,
        roll: 0,
        pitch: 0,
        slotIndex: i,
        turnTargetHeading: null,
        turnDirection: 0,
        hp: scaledMaxHp,
        maxHp: scaledMaxHp,
        alive: true,
        fireCooldown: Math.random() * spec.fireInterval,
        launchCooldown: cls === 'carrier' ? (1.5 + Math.random() * 4.0) : (4 + Math.random() * 6),
        airborneCount: 0,
        collisionHitCooldown: 0,
        throttle: 0.6,
        trail: [{ x: wpos.x, y: wpos.y, z: wpos.z }],
        trailAccum: 0,
      });
    }

    const flagMeta = resolveFlagshipModelFiles(
      opts.admiral?.flagshipName || '',
      opts.faction,
      opts.admiral?.flagshipModelFile,
    );

    return {
      id: opts.id,
      name: opts.name,
      faction: opts.faction,
      team: opts.team,
      loreTotalShips: opts.loreTotalShips,
      formation: opts.formation,
      anchorX: opts.anchorX,
      anchorZ: opts.anchorZ,
      heading: opts.heading,
      cruiseSpeed: baseCruise * V2_FORMATION_META[opts.formation].cruiseMul,
      waypoint: null,
      orderedHeading: null,
      maneuverMode: 'cruise',
      maneuverElapsed: 0,
      syncTurnDir: 1,
      slots,
      ships,
      reformProgress: 1,
      avgSlotError: 0,
      morale: 100,
      collapsed: false,
      initialShipCount: opts.shipCount,
      strategicFleetId: opts.strategicFleetId ?? `fl_${opts.id}`,
      isPlayerControlled: opts.isPlayerControlled ?? (opts.id === 1),
      admiralId: opts.admiral?.id,
      admiralName: opts.admiral?.name,
      admiralProfile: opts.admiral,
      admiralImageId: opts.admiral?.imageId,
      admiralRank: opts.admiral?.rankName,
      admiralCustomPortrait: opts.admiral?.customPortraitUrl,
      flagshipName: opts.admiral?.flagshipName || (opts.faction === 'empire' ? '帝国总旗舰' : '同盟总旗舰'),
      flagshipModelFile: opts.admiral?.flagshipModelFile,
      flagshipModelKey: flagMeta.modelKey,
      styleSummary: profile?.styleSummary,
      admiralTags: opts.admiral?.tags,
      staffNames: staffRep ? staffRep.staff.map((s) => s.name) : [],
      staffPowerBonusPct: staffRep?.powerBonusPct ?? 0,
      statMods: mergedMods,
      loreComposition: opts.loreComposition,
      initialClassCounts,
    };
  }

  private spawnScoutDetachment(homeFleet: V2Fleet, targetFleetId: number): void {
    const offsets = [-1, 0, 1];
    const ch = Math.cos(homeFleet.heading);
    const sh = Math.sin(homeFleet.heading);
    const spec = V2_SHIP_SPECS.scout;

    for (const off of offsets) {
      const fwd = 180;
      const right = off * 150;
      const sx = homeFleet.anchorX + fwd * ch - right * sh;
      const sz = homeFleet.anchorZ + fwd * sh + right * ch;
      const sy = off * 35;
      const initHeading = wrapAngle(homeFleet.heading + off * 0.28);

      const ship: V2Ship = {
        id: this.nextShipId++,
        fleetId: homeFleet.id,
        faction: homeFleet.faction,
        classType: 'scout',
        isFlagship: false,
        x: sx, y: sy, z: sz,
        heading: initHeading,
        speed: spec.vMax * 0.72,
        omega: 0, roll: 0, pitch: 0,
        slotIndex: -1, turnTargetHeading: null, turnDirection: 0,
        hp: spec.maxHp, maxHp: spec.maxHp, alive: true,
        fireCooldown: 1.0, launchCooldown: 999, collisionHitCooldown: 0,
        throttle: 0.8,
        trail: [{ x: sx, y: sy, z: sz }],
        trailAccum: 0,
      };

      this.scouts.push({
        ship,
        team: homeFleet.team,
        homeFleetId: homeFleet.id,
        sectorOffset: off,
        phase: 'outbound',
        orbitAngle: Math.atan2(sz, sx),
        orbitRadius: 460 + off * 55,
        targetFleetId,
      });
    }
  }

  public getPlayerFleet(): V2Fleet | null {
    return this.fleets.find((f) => f.isPlayerControlled) ?? this.fleets.find((f) => f.id === 1) ?? null;
  }

  public getEnemyFleet(): V2Fleet | null {
    return this.fleets.find((f) => f.team === 2 && f.id === 2) ?? this.fleets.find((f) => f.team === 2) ?? null;
  }

  public getFleetDistance(): number {
    const pf = this.getPlayerFleet();
    const ef = this.getEnemyFleet();
    if (!pf || !ef) return 9999;
    return Math.hypot(ef.anchorX - pf.anchorX, ef.anchorZ - pf.anchorZ);
  }

  public getPlayerRelayDelaySec(): number {
    return getRelayDelaySec(this.logistics, 1);
  }

  // ════════════════════════════════════════════════════════════════════════
  // 玩家直控指令 + 友军协同信号 [Z/X/C/V] + 战术令 [Q/W/E/R] + 大招 [T]
  // ════════════════════════════════════════════════════════════════════════

  public commandMoveTo(fleetId: number, wx: number, wz: number): void {
    if (this.battleResult) return;
    if (fleetId === 1) this.fortressSlowMoUntilRealMs = 0;
    const fleet = this.fleets.find((f) => f.id === fleetId);
    if (!fleet) return;
    const center = this.computeFleetCentroid(fleet);
    if (Math.hypot(wx - center.x, wz - center.z) < 25) return;

    const desiredHdg = Math.atan2(wz - center.z, wx - center.x);
    fleet.waypoint = { x: wx, z: wz };
    this.applyHeadingOrder(fleet, desiredHdg);
  }

  public commandRelativeTurn(fleetId: number, deltaRad: number): void {
    if (this.battleResult) return;
    if (fleetId === 1) this.fortressSlowMoUntilRealMs = 0;
    const fleet = this.fleets.find((f) => f.id === fleetId);
    if (!fleet) return;
    const baseHdg = fleet.orderedHeading ?? fleet.heading;
    const targetHdg = wrapAngle(baseHdg + deltaRad);
    fleet.waypoint = null;
    this.applyHeadingOrder(fleet, targetHdg, deltaRad >= 0 ? 1 : -1);
  }

  public commandAttackFortress(): void {
    const pf = this.getPlayerFleet();
    if (!pf || !this.fortress || this.fortress.destroyed || this.battleResult) return;
    // 引导舰队停在要塞西南/正西炮击位（避开球体中心，迅速进入巨构炮击射界）
    const tx = this.fortress.x - (this.fortress.radius + 260);
    const tz = this.fortress.z + (pf.anchorZ >= 0 ? 140 : -140);
    this.commandMoveTo(pf.id, tx, tz);
    this.pushCallout(`全军逼近${this.fortress.name}：进入巨构射界后立即覆盖轰击！`, '#fbbf24');
  }

  /** 海尼森「女神的首饰」专属破阵奇策：消耗 6 CP 发射 12 块亚光速推进冰块，11.4s 后同步粉碎整圈 12 颗迎击卫星！ */
  public triggerYangIceStrike(): { ok: boolean; reason?: string } {
    if (!this.fortress || this.fortress.kind !== 'artemis_necklace' || this.fortress.destroyed || this.battleResult) {
      return { ok: false, reason: '当前战场不存在可摧毁的「女神的首饰」防线' };
    }
    if (this.fortress.iceAssaultTriggered) {
      return { ok: false, reason: '推进冰块集群已在亚光速突进中！' };
    }
    const cost = 6;
    if (this.cpState.currentCP < cost) {
      return { ok: false, reason: `指挥点不足（需要 ${cost} CP，当前 ${Math.floor(this.cpState.currentCP)} CP）` };
    }
    this.cpState.currentCP -= cost;
    this.fortress.iceAssaultTriggered = true;
    this.fortress.iceAssaultStartSec = this.elapsedSec;
    this.pushDrama('🧊 杨威利奇策发动！12 块推进宇宙冰块以亚光速扑向「女神的首饰」！', '#38bdf8');
    this.pushFeed('🧊 发动【杨威利冰块突袭奇策】（-6 CP）：12 块推进冰岩已点火加速，预计 11.4s 后同步撞碎 12 颗迎击卫星！', '#38bdf8');
    this.pushCallout('🧊 12 块推进冰块全速突进中！', '#38bdf8');
    return { ok: true };
  }

  public setFogOfWarEnabled(enabled: boolean): void {
    this.fogOfWar.enabled = enabled;
    const centers = new Map<number, { x: number; y: number; z: number }>();
    for (const fl of this.fleets) centers.set(fl.id, this.computeFleetCentroid(fl));
    updateFogOfWar(this.fogOfWar, {
      fleets: this.fleets,
      centers,
      scouts: this.scouts,
      fighters: this.fighters,
      logistics: this.logistics,
      terrainZones: this.terrainZones,
      fleetTerrain: this.fleetTerrain,
      fortress: this.fortress,
      elapsedSec: this.elapsedSec,
    });
  }

  public isFortressSlowMoActive(): boolean {
    return Date.now() < this.fortressSlowMoUntilRealMs;
  }

  public commandChargeEnemy(): void {
    const pf = this.getPlayerFleet();
    const ef = this.getEnemyFleet();
    if (!pf || !ef || this.battleResult) return;
    const ec = this.computeFleetCentroid(ef);
    this.commandFormation(pf.id, 'wedge', true);
    this.commandMoveTo(pf.id, ec.x, ec.z);
    this.pushCallout('全军楔形突进：楔入敌阵！', '#fb923c');
  }

  /** 向友军分舰队发送即时协同信号（受中继站通信带宽延迟约束！） */
  public issueAllySignal(signal: AllySignalType): void {
    if (this.battleResult) return;
    const allies = this.fleets.filter((f) => f.team === 1 && f.id !== 1 && f.ships.some((s) => s.alive));
    if (allies.length === 0) {
      this.pushCallout('当前为单主力 1v1 模式（切换 2v2/3v3 启用友军协同）', '#94a3b8');
      return;
    }
    const delay = this.getPlayerRelayDelaySec();
    const meta = ALLY_SIGNAL_META[signal];
    this.pendingAllySignal = {
      signal,
      issuedAtSec: this.elapsedSec,
      executeAtSec: this.elapsedSec + delay,
      delivered: false,
    };
    this.pushCallout(`📡 通信发信：友军【${meta.name}】（中继延迟 ${delay.toFixed(1)}s）`, '#38bdf8');
  }

  public commandFormation(fleetId: number, newFormation: V2FormationType, isPlayer = false): void {
    const fleet = this.fleets.find((f) => f.id === fleetId);
    if (!fleet) return;
    const aliveShips = fleet.ships.filter((s) => s.alive);
    if (aliveShips.length === 0) return;

    fleet.formation = newFormation;
    fleet.cruiseSpeed = 22 * V2_FORMATION_META[newFormation].cruiseMul;
    fleet.slots = buildFormationSlots3D(newFormation, aliveShips.length, this.shipSpacing);

    if (fleet.maneuverMode !== 'simultaneous_turn') {
      this.enterReformFromCurrentPositions(fleet);
    }

    if (isPlayer) {
      this.dismissSmartSlowMo();
      const nowMs = this.elapsedSec * 1000;
      const cnt = checkTelegraphCounter(this.telegraphState, nowMs, { kind: 'formation', formation: newFormation });
      if (cnt.countered && cnt.spec) {
        this.onCounterSuccess(cnt.reason || '克制变阵破招', cnt.spec.counterMomentum);
      } else {
        this.pushCallout(`变阵指令：${V2_FORMATION_META[newFormation].name}`, '#4ade80');
      }
    }
  }

  public castPlayerOrder(orderId: TacticalOrderId): boolean {
    if (this.battleResult) return false;
    const nowMs = this.elapsedSec * 1000;
    const res = castTacticalOrder(this.playerTactical, orderId, nowMs, this.cpState.currentCP);
    if (!res.ok) {
      this.pushCallout(res.reason || '暂不可施放', '#f59e0b');
      return false;
    }
    this.cpState.currentCP = Math.max(0, this.cpState.currentCP - res.cpCost);
    this.dismissSmartSlowMo();

    const spec = TACTICAL_ORDER_SPECS[orderId];
    if (orderId === 'fighter_sortie') {
      this.manualSortiePulse = true;
      for (const fl of this.fleets) {
        if (fl.team !== 1) continue;
        for (const s of fl.ships) if (s.classType === 'carrier' || s.isFlagship) s.launchCooldown = 0;
      }
    } else if (orderId === 'ecm_burst') {
      const pf = this.getPlayerFleet();
      if (pf) pf.morale = Math.min(100, pf.morale + 8);
    }

    const cnt = checkTelegraphCounter(this.telegraphState, nowMs, { kind: 'order', orderId });
    if (cnt.countered && cnt.spec) {
      this.onCounterSuccess(cnt.reason || `${spec.name} 破招`, cnt.spec.counterMomentum);
    } else {
      this.pushCallout(`战术令生效：${spec.name}`, '#fbbf24');
      this.pushFeed(`我军下达【${spec.name}】`, '#fbbf24');
    }
    return true;
  }

  public castPlayerUltimate(): boolean {
    if (this.battleResult) return false;
    const nowMs = this.elapsedSec * 1000;
    const res = castMomentumUltimate(this.playerTactical, nowMs, 10000);
    if (!res.ok) {
      this.pushCallout(res.reason || '气势不足', '#f472b6');
      return false;
    }
    this.dismissSmartSlowMo();
    for (const fl of this.fleets) {
      if (fl.team === 1) {
        fl.morale = Math.min(100, fl.morale + 25);
        fl.collapsed = false;
      } else {
        fl.morale = Math.max(0, fl.morale - 22);
        this.telegraphState.vulnerableUntil[String(fl.id)] = nowMs + 6000;
      }
    }
    if (this.telegraphState.active && !this.telegraphState.active.resolved) {
      this.telegraphState.active.resolved = true;
      this.telegraphState.active.countered = true;
    }
    const pf = this.getPlayerFleet();
    const pName = pf?.admiralName || (this.playerFaction === 'empire' ? '莱因哈特' : '杨威利');
    const ultTitle = this.playerFaction === 'empire' ? '黄金狮子的咆哮' : '自由之翼·全军总反击';
    this.pushDrama(`★ ${pName}发动【${ultTitle}】！我军火力+45%，敌军全线破防震慑！`, '#fbbf24');
    return true;
  }

  private onCounterSuccess(reason: string, momentumGain: number): void {
    this.playerTactical.stats.countersTriggered += 1;
    addMomentum(this.playerTactical, momentumGain, true);
    const ef = this.getEnemyFleet();
    if (ef) ef.morale = Math.max(0, ef.morale - 14);
    this.pushCallout(`⚡ 破招成功！${reason}（敌破防 +气势${momentumGain}）`, '#38bdf8');
    this.pushFeed(`⚡ 破招！${reason}，敌军陷入 5~6s 破防易伤！`, '#38bdf8');
  }

  public dismissSmartSlowMo(): void {
    dismissSlowMo(this.telegraphState);
    this.fortressSlowMoUntilRealMs = 0;
  }

  private applyHeadingOrder(fleet: V2Fleet, targetHeading: number, preferDir?: 1 | -1): void {
    const diff = angleDiff(targetHeading, fleet.heading);
    const absDiff = Math.abs(diff);
    fleet.orderedHeading = targetHeading;

    if (absDiff > 0.73) {
      const dir: 1 | -1 = preferDir ?? (diff >= 0 ? 1 : -1);
      fleet.maneuverMode = 'simultaneous_turn';
      fleet.maneuverElapsed = 0;
      fleet.syncTurnDir = dir;
      for (const s of fleet.ships) {
        if (!s.alive) continue;
        s.turnTargetHeading = targetHeading;
        s.turnDirection = dir;
      }
    } else if (fleet.maneuverMode === 'simultaneous_turn') {
      for (const s of fleet.ships) {
        if (!s.alive) continue;
        s.turnTargetHeading = targetHeading;
      }
    }
  }

  private enterReformFromCurrentPositions(fleet: V2Fleet): void {
    const aliveShips = fleet.ships.filter((s) => s.alive);
    if (aliveShips.length === 0) return;

    const c = this.computeFleetCentroid(fleet);
    fleet.anchorX = c.x + Math.cos(fleet.heading) * 45;
    fleet.anchorZ = c.z + Math.sin(fleet.heading) * 45;

    if (fleet.slots.length < aliveShips.length) {
      fleet.slots = buildFormationSlots3D(fleet.formation, aliveShips.length, this.shipSpacing);
    }

    const assigned = reassignFormationSlotsByProximity(
      aliveShips,
      fleet.slots,
      fleet.anchorX,
      fleet.anchorZ,
      fleet.heading,
    );
    for (let i = 0; i < aliveShips.length; i++) {
      aliveShips[i].slotIndex = assigned[i];
      aliveShips[i].turnTargetHeading = null;
      aliveShips[i].turnDirection = 0;
    }

    fleet.maneuverMode = 'reform';
    fleet.maneuverElapsed = 0;
  }

  public computeFleetCentroid(fleet: V2Fleet): { x: number; y: number; z: number } {
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (const s of fleet.ships) {
      if (!s.alive) continue;
      sx += s.x; sy += s.y; sz += s.z; cnt++;
    }
    if (cnt === 0) return { x: fleet.anchorX, y: 0, z: fleet.anchorZ };
    return { x: sx / cnt, y: sy / cnt, z: sz / cnt };
  }

  // ════════════════════════════════════════════════════════════════════════
  // 主模拟步进
  // ════════════════════════════════════════════════════════════════════════

  public step(rawDt: number): void {
    if (this.paused || this.battleResult) return;

    const realNowMs = Date.now();
    const nowMs = this.elapsedSec * 1000;
    const teleTick = tickTelegraph(this.telegraphState, nowMs, realNowMs);
    if (teleTick.executed) {
      const pf = this.getPlayerFleet();
      if (pf) pf.morale = Math.max(0, pf.morale - 10);
      this.pushCallout(`⚠ 敌军【${teleTick.executed.spec.name}】爆发！`, '#f87171');
      this.pushFeed(`⚠ ${teleTick.executed.fleetName} 完成蓄力，发动【${teleTick.executed.spec.name}】！`, '#f87171');
      if (teleTick.executed.spec.type === 'carrier_strike') {
        for (const fl of this.fleets) {
          if (fl.team === 2) {
            for (const s of fl.ships) if (s.classType === 'carrier') s.launchCooldown = 0;
          }
        }
      }
    }

    const fortSlowMul = realNowMs < this.fortressSlowMoUntilRealMs ? 0.25 : 1.0;
    const dt = Math.min(0.05, Math.max(0, rawDt)) * this.timeScale * Math.min(teleTick.speedMul, fortSlowMul);
    if (dt <= 0) return;
    this.elapsedSec += dt;

    updateCPState(this.cpState, dt * 1000);
    tickTerrainZones(this.terrainZones, dt);

    // 投递中继延迟中的友军协同信号
    if (this.pendingAllySignal && !this.pendingAllySignal.delivered && this.elapsedSec >= this.pendingAllySignal.executeAtSec) {
      this.pendingAllySignal.delivered = true;
      this.activeAllySignal = this.pendingAllySignal.signal;
      const meta = ALLY_SIGNAL_META[this.activeAllySignal];
      this.pushDrama(`📡 友军分舰队收到指令：立即执行【${meta.name}】！`, '#38bdf8');
      // 立刻唤醒所有友军 AI 大脑响应
      for (const fl of this.fleets) {
        if (fl.team === 1 && fl.id !== 1) {
          const br = this.aiBrains.get(fl.id);
          if (br) br.nextThinkSec = this.elapsedSec;
        }
      }
    }

    // 汇总各舰队质心（每帧算一次复用）
    const centers = new Map<number, { x: number; y: number; z: number }>();
    for (const fl of this.fleets) centers.set(fl.id, this.computeFleetCentroid(fl));

    // 1. 地形机关评估（星云出云奇袭 / 引力弹射 / 机雷爆破断招）
    this.stepTerrainInteractions(centers, dt);

    // 2. 多对多智能协同 AI（所有敌军 + 友军分舰队）& 敌方前摇触发
    this.stepAllAIBrainsAndTelegraph(centers, realNowMs);

    // 3. 更新全部主力与分舰队物理航行与士气
    for (const fleet of this.fleets) {
      this.stepFleet(fleet, dt);
      this.updateFleetMoraleState(fleet, dt);
    }

    // 4. 更新侦察巡哨舰
    for (const scout of this.scouts) this.stepScout(scout, dt);

    // 4.5 超级要塞（伊谢尔伦 / 秃鹰之城：液态金属波纹自愈 + 主炮四段式演出 + 浮游防御炮台）
    if (this.fortress && !this.fortress.destroyed) {
      const fEvents = stepFortress(
        this.fortress, this.fleets, centers, this.lasers, this.explosions,
        () => this.nextFxId++, this.elapsedSec, dt, this.combatEnabled, this.shieldImpacts,
      );
      for (const fev of fEvents) {
        this.pushDrama(fev.text, fev.color);
        if (fev.kind === 'telegraph_start') {
          if (fev.triggerSlowMo && this.playerTactical.smartSlowMoEnabled) {
            this.fortressSlowMoUntilRealMs = realNowMs + 2600;
          }
          // 友军 AI 分舰队若正处于雷神之锤射界走廊内，立即聪明地垂直拉出红廊！
          for (const fl of this.fleets) {
            if (fl.team === this.fortress.team || fl.id === 1) continue;
            const c = centers.get(fl.id);
            if (!c || !isPointInThorCorridor(this.fortress, c.x, c.z, 60)) continue;
            const perpAng = this.fortress.aimHeading + Math.PI / 2;
            const side = ((c.x - this.fortress.x) * Math.cos(perpAng) + (c.z - this.fortress.z) * Math.sin(perpAng)) >= 0 ? 1 : -1;
            const escX = c.x + Math.cos(perpAng) * side * 340;
            const escZ = c.z + Math.sin(perpAng) * side * 340;
            this.commandMoveTo(fl.id, escX, escZ);
            const br = this.aiBrains.get(fl.id);
            if (br) br.currentIntent = '紧急规避雷神之锤射界！';
          }
        } else if (fev.kind === 'evaded_thor') {
          const pf = this.getPlayerFleet();
          if (pf) pf.morale = Math.min(100, pf.morale + 15);
          addMomentum(this.playerTactical, 25, true);
        }
      }
    }

    // 4.8 战场迷雾与侦察隐蔽更新（星云隐蔽 + 开火暴露 + 最后目击幽灵接触）
    const fowRes = updateFogOfWar(this.fogOfWar, {
      fleets: this.fleets,
      centers,
      scouts: this.scouts,
      fighters: this.fighters,
      logistics: this.logistics,
      terrainZones: this.terrainZones,
      fleetTerrain: this.fleetTerrain,
      fortress: this.fortress,
      elapsedSec: this.elapsedSec,
    });
    for (const sp of fowRes.newlySpottedFleets) {
      if (this.elapsedSec > 1.2) {
        this.pushFeed(`🔭 雷达侦测！发现敌军【${sp.name.slice(0, 10)}】`, '#38bdf8');
      }
    }

    // 5. 后勤补给网、中继站占领、AUX 运输船物理往返与斩链判定
    const logiEvents = stepLogistics(this.logistics, this.fleets, centers, dt, this.combatEnabled);
    for (const ev of logiEvents) {
      if (ev.isSupplyCut) this.pushDrama(ev.text, ev.color);
      else this.pushFeed(ev.text, ev.color);
    }

    // 6. 三维空间哈希物理碰撞（含运输船与主力舰）
    const allShips: V2Ship[] = [];
    for (const fl of this.fleets) for (const s of fl.ships) if (s.alive) allShips.push(s);
    const hits = resolveShipCollisions(allShips, dt, this.combatEnabled);
    for (const ev of hits) {
      if (!ev.hostile) continue;
      this.collisionCount++;
      if (this.explosions.length < 70) {
        this.explosions.push({
          id: this.nextFxId++,
          x: ev.x, y: ev.y, z: ev.z,
          color: 0xffe4b5,
          age: 0, duration: 0.55, scale: 12 * ev.intensity,
        });
      }
    }

    // 7. 舰载机波次放飞与减速着舰回收闭环
    const fighterCtx = {
      fleets: this.fleets,
      fighters: this.fighters,
      lasers: this.lasers,
      explosions: this.explosions,
      nextId: () => this.nextFxId++,
      combatEnabled: this.combatEnabled,
      forceSortie: this.manualSortiePulse,
      onLaunched: (faction: 'empire' | 'alliance', cnt: number) => { this.fightersLaunched[faction] += cnt; },
      onRecovered: (faction: 'empire' | 'alliance', carrier: V2Ship) => {
        this.fightersRecovered[faction] += 1;
        if (this.explosions.length < 70) {
          this.explosions.push({
            id: this.nextFxId++,
            x: carrier.x, y: carrier.y, z: carrier.z,
            color: faction === 'empire' ? 0xfef08a : 0x67e8f9,
            age: 0, duration: 0.32, scale: 8,
          });
        }
      },
    };
    launchFighterWaves(fighterCtx, dt);
    this.manualSortiePulse = false;
    stepFighters(fighterCtx, dt);
    this.fighters = fighterCtx.fighters;

    // 8. 多对多 5 乘区齐射 + 杰夫粒子云引爆 + 运输船猎杀 + 钳形夹击判定
    if (this.combatEnabled) {
      this.stepMultiFleetCombat(centers, dt);
      this.checkBattleOutcome();
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      this.lasers[i].age += dt;
      if (this.lasers[i].age >= this.lasers[i].duration) this.lasers.splice(i, 1);
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].age += dt;
      if (this.explosions[i].age >= this.explosions[i].duration) this.explosions.splice(i, 1);
    }
    for (let i = this.shieldImpacts.length - 1; i >= 0; i--) {
      this.shieldImpacts[i].age += dt;
      if (this.shieldImpacts[i].age >= this.shieldImpacts[i].duration) this.shieldImpacts.splice(i, 1);
    }
  }

  private stepTerrainInteractions(
    centers: Map<number, { x: number; y: number; z: number }>,
    dt: number,
  ): void {
    for (const fl of this.fleets) {
      const aliveShips = fl.ships.filter((s) => s.alive);
      if (aliveShips.length === 0) continue;
      const c = centers.get(fl.id)!;
      const st = this.fleetTerrain.get(fl.id) ?? createFleetTerrainStatus();
      this.fleetTerrain.set(fl.id, st);

      const evs = updateFleetTerrainStatus(st, this.terrainZones, c.x, c.z, this.elapsedSec, dt);
      for (const ev of evs) {
        if (ev.kind === 'ambush_ready') {
          this.pushDrama(`🌫 星云奇袭！${fl.name.slice(0, 8)} 破云而出，首轮齐射伤害 +35%！`, '#a78bfa');
        } else if (ev.kind === 'slingshot') {
          this.pushFeed(`🌀 ${fl.name.slice(0, 8)} 借【${ev.zoneName}】完成引力弹射加速！`, '#38bdf8');
        } else if (ev.kind === 'mine_hit' && this.combatEnabled) {
          // 机雷炸伤部分前排战舰，且直接打断该舰队正在蓄力的前摇！
          const victims = aliveShips.slice(0, Math.min(8, aliveShips.length));
          for (const v of victims) {
            v.hp -= Math.round(v.maxHp * 0.14);
            if (v.hp <= 0) v.alive = false;
          }
          fl.morale = Math.max(0, fl.morale - 4);
          if (this.telegraphState.active && !this.telegraphState.active.resolved
            && this.telegraphState.active.fleetId === String(fl.id)) {
            this.telegraphState.active.resolved = true;
            this.telegraphState.active.countered = true;
            this.telegraphState.vulnerableUntil[String(fl.id)] = this.elapsedSec * 1000 + 5000;
            this.pushDrama(`💥 ${fl.name.slice(0, 8)} 误入机雷区，战术突击被打断并陷入破防！`, '#fb923c');
          }
          if (this.explosions.length < 70) {
            this.explosions.push({
              id: this.nextFxId++,
              x: c.x + (Math.random() - 0.5) * 90,
              y: (Math.random() - 0.5) * 40,
              z: c.z + (Math.random() - 0.5) * 90,
              color: 0xf87171,
              age: 0, duration: 0.7, scale: 18,
            });
          }
        }
      }
    }
  }

  private stepAllAIBrainsAndTelegraph(
    centers: Map<number, { x: number; y: number; z: number }>,
    realNowMs: number,
  ): void {
    for (const [fleetId, brain] of this.aiBrains.entries()) {
      const fl = this.fleets.find((f) => f.id === fleetId);
      if (!fl || !fl.ships.some((s) => s.alive)) continue;

      const dec = evaluateSmartFleetAI(
        brain, fl, this.fleets, centers, this.terrainZones,
        this.logistics, fl.team === 1 ? this.activeAllySignal : null,
        this.elapsedSec, this.combatEnabled,
      );
      if (!dec) continue;
      if (dec.switchFormation) {
        this.commandFormation(fl.id, dec.switchFormation, false);
        this.pushFeed(`${brain.admiralName} 变阵 → ${V2_FORMATION_META[dec.switchFormation].short}`, fl.team === 1 ? '#4ade80' : '#f472b6');
      }
      if (dec.moveTo) this.commandMoveTo(fl.id, dec.moveTo.x, dec.moveTo.z);
      else if (dec.headingOrder !== undefined) {
        fl.waypoint = null;
        this.applyHeadingOrder(fl, dec.headingOrder);
      }
      if (dec.dramaBanner) this.pushDrama(dec.dramaBanner.text, dec.dramaBanner.color);
    }

    // M5 战术拐点 AI 大脑（开战 ~5s + 每 30s 触发一次，绝不逐帧调用；无 LLM 时 0ms 走 RuleBrain）
    if (this.combatEnabled && !this.brainInflectionInFlight && this.elapsedSec >= this.nextBrainInflectionSec) {
      this.nextBrainInflectionSec = this.elapsedSec + 30;
      const enemyLive = this.fleets.filter((f) => f.team === 2 && f.ships.some((s) => s.alive));
      const leadEnemy = enemyLive[0];
      const leadBrain = leadEnemy ? this.aiBrains.get(leadEnemy.id) : undefined;
      if (leadEnemy && leadBrain) {
        const admProfile = leadEnemy.admiralProfile
          ?? findAdmiralProfileByName(leadEnemy.admiralName || leadBrain.admiralName)
          ?? {
            id: leadEnemy.admiralId ?? 999,
            name: leadEnemy.admiralName || leadBrain.admiralName,
            faction: leadEnemy.faction,
            rankName: leadEnemy.admiralRank || '中将',
            flagshipName: leadEnemy.flagshipName || '旗舰',
            imageId: leadEnemy.admiralImageId || '9000',
            stats: { command: 80, operations: 78, intelligence: 78, mobility: 78, attack: 80, defense: 78, tactics: 80 },
            tags: (leadEnemy.admiralTags || []) as any,
            compatibility: 50,
            ambition: 55,
            righteousness: 60,
          };
        const pf = this.getPlayerFleet();
        const myAlive = leadEnemy.ships.filter((s) => s.alive).length / Math.max(1, leadEnemy.ships.length);
        const enemyAlive = pf ? pf.ships.filter((s) => s.alive).length / Math.max(1, pf.ships.length) : 0.7;
        const mySup = clamp(((leadEnemy as any).supply ?? 100) / 100, 0, 1);
        this.brainInflectionInFlight = true;
        const targetFleetId = leadEnemy.id;
        void safeDecideTacticalIntent({
          admiral: admProfile,
          fleetAliveRatio: myAlive,
          enemyAliveRatio: enemyAlive,
          supplyRatio: mySup,
          moraleRatio: clamp((leadEnemy.morale ?? 80) / 100, 0, 1),
          currentFormation: leadEnemy.formation,
          enemyMainFormation: pf?.formation ?? null,
          fortressThreat: Boolean(this.fortress && (this.fortress.phase === 'telegraph' || this.fortress.phase === 'firing')),
          elapsedSec: this.elapsedSec,
        }).then((intent) => {
          const fl = this.fleets.find((f) => f.id === targetFleetId);
          const br = this.aiBrains.get(targetFleetId);
          if (!fl || !br || !fl.ships.some((s) => s.alive) || this.battleResult) return;
          br.aggression = clamp(br.aggression + intent.aggressionDelta, 0.25, 0.98);
          if (intent.preferredFormation !== fl.formation) {
            this.commandFormation(fl.id, intent.preferredFormation, false);
          }
          if (intent.battleCry) {
            const tag = intent.source === 'llm' ? '✦ AI统帅电文' : '⚡ 敌将呼号';
            this.pushDrama(`${tag} · ${br.admiralName}：${intent.battleCry}`, '#f472b6');
            this.pushFeed(`${br.admiralName}：${intent.battleCry}（阵型→${V2_FORMATION_META[intent.preferredFormation].short}）`, '#f472b6');
          }
        }).finally(() => {
          this.brainInflectionInFlight = false;
        });
      }
    }

    // 敌方前摇触发（挑离玩家最近且活跃的敌方舰队）
    if (this.combatEnabled && this.elapsedSec >= this.nextTelegraphCheckSec) {
      this.nextTelegraphCheckSec = this.elapsedSec + 2.4;
      const pf = this.getPlayerFleet();
      if (!pf) return;
      const pc = centers.get(pf.id)!;
      const liveEnemies = this.fleets.filter((f) => f.team === 2 && f.ships.some((s) => s.alive));
      if (liveEnemies.length === 0) return;
      const closestE = [...liveEnemies].sort((a, b) => {
        const ca = centers.get(a.id)!;
        const cb = centers.get(b.id)!;
        return Math.hypot(ca.x - pc.x, ca.z - pc.z) - Math.hypot(cb.x - pc.x, cb.z - pc.z);
      })[0];
      const ec = centers.get(closestE.id)!;
      const dist = Math.hypot(ec.x - pc.x, ec.z - pc.z);
      const brain = this.aiBrains.get(closestE.id);
      const hasCarrier = closestE.ships.some((s) => s.alive && s.classType === 'carrier');
      const hasSupply = this.logistics.convoys.some((cv) => cv.team === 2 && cv.ship.alive);
      const curHp = closestE.ships.reduce((s, u) => s + (u.alive ? u.hp : 0), 0);
      const maxHp = Math.max(1, closestE.ships.reduce((s, u) => s + u.maxHp, 0));

      const tele = tryStartTelegraph(
        this.telegraphState,
        {
          fleetId: String(closestE.id),
          fleetName: `${brain?.admiralName ?? '敌军'}舰队`,
          distToPlayer: dist,
          hasCarrier,
          hasSupplyShip: hasSupply,
          hpRatio: curHp / maxHp,
          aggression: brain?.aggression ?? 0.65,
        },
        this.elapsedSec * 1000,
        realNowMs,
        this.playerTactical.smartSlowMoEnabled,
      );
      if (tele) {
        const sp = TELEGRAPH_SPECS[tele.type];
        this.pushFeed(`⚠ 预警：${tele.fleetName} 正在蓄力【${sp.name}】！${sp.counterHint}`, '#fbbf24');
      }
    }
  }

  private updateFleetMoraleState(fleet: V2Fleet, dt: number): void {
    const aliveCount = fleet.ships.filter((s) => s.alive).length;
    const lossRatio = 1 - aliveCount / Math.max(1, fleet.initialShipCount);
    const flagAlive = fleet.ships.some((s) => s.isFlagship && s.alive);
    if (!flagAlive) {
      fleet.morale = Math.max(0, fleet.morale - 5.5 * dt);
    } else if (lossRatio > 0.35) {
      fleet.morale = Math.max(0, fleet.morale - lossRatio * 1.3 * dt);
    } else if ((fleet as any).inSupply !== false) {
      fleet.morale = Math.min(100, fleet.morale + 0.35 * dt);
    }
    fleet.collapsed = !flagAlive || (fleet.morale < 32 && lossRatio > 0.32);
  }

  private stepFleet(fleet: V2Fleet, dt: number): void {
    const aliveShips = fleet.ships.filter((s) => s.alive);
    if (aliveShips.length === 0) return;
    fleet.maneuverElapsed += dt;

    const nowMs = this.elapsedSec * 1000;
    const isPlayer = fleet.id === 1;
    const hardTurnBoost = (isPlayer && isOrderActive(this.playerTactical, 'hard_turn', nowMs)) ? 2.2 : 1.0;
    const collapseSpeedMul = fleet.collapsed ? 0.72 : 1.0;
    const tSt = this.fleetTerrain.get(fleet.id);
    const tSpdMul = tSt ? terrainSpeedMul(tSt, this.elapsedSec) : 1.0;

    if (fleet.maneuverMode === 'simultaneous_turn') {
      const targetHdg = fleet.orderedHeading ?? fleet.heading;
      const syncOmega = V2_SHIP_SPECS.battleship.omegaMax * 0.90 * hardTurnBoost;
      const turnSpeed = Math.max(14, fleet.cruiseSpeed * 0.82 * collapseSpeedMul * tSpdMul);

      let alignedCount = 0;
      for (const ship of aliveShips) {
        stepNavalShip(ship, {
          desiredHeading: targetHdg,
          desiredSpeed: turnSpeed,
          desiredY: ship.y,
          forcedTurnDir: fleet.syncTurnDir,
          syncOmegaCap: syncOmega,
        }, dt);
        if (Math.abs(angleDiff(targetHdg, ship.heading)) < 0.16) alignedCount++;
      }

      const c = this.computeFleetCentroid(fleet);
      fleet.anchorX = c.x;
      fleet.anchorZ = c.z;
      fleet.heading = aliveShips[0].heading;
      fleet.reformProgress = alignedCount / aliveShips.length;

      if (alignedCount / aliveShips.length >= 0.92 || fleet.maneuverElapsed > 24) {
        fleet.heading = targetHdg;
        fleet.orderedHeading = null;
        this.enterReformFromCurrentPositions(fleet);
      }
      return;
    }

    let anchorSpeed = fleet.cruiseSpeed * collapseSpeedMul * tSpdMul;
    if (fleet.waypoint) {
      const dx = fleet.waypoint.x - fleet.anchorX;
      const dz = fleet.waypoint.z - fleet.anchorZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 48) {
        fleet.waypoint = null;
      } else {
        const toWp = Math.atan2(dz, dx);
        const diff = angleDiff(toWp, fleet.heading);
        if (Math.abs(diff) > 0.85 && fleet.maneuverMode !== 'reform') {
          this.applyHeadingOrder(fleet, toWp);
          return;
        }
        const gentleRate = 0.075 * hardTurnBoost * dt;
        fleet.heading = wrapAngle(fleet.heading + clamp(diff, -gentleRate, gentleRate));
      }
    } else if (fleet.orderedHeading != null) {
      const diff = angleDiff(fleet.orderedHeading, fleet.heading);
      if (Math.abs(diff) < 0.02) {
        fleet.heading = fleet.orderedHeading;
        fleet.orderedHeading = null;
      } else {
        const gentleRate = 0.075 * hardTurnBoost * dt;
        fleet.heading = wrapAngle(fleet.heading + clamp(diff, -gentleRate, gentleRate));
      }
    }

    if (fleet.maneuverMode === 'reform') anchorSpeed *= 0.82;

    fleet.anchorX += Math.cos(fleet.heading) * anchorSpeed * dt;
    fleet.anchorZ += Math.sin(fleet.heading) * anchorSpeed * dt;

    let errSum = 0;
    let settledCount = 0;
    const isReforming = fleet.maneuverMode === 'reform';

    for (const ship of aliveShips) {
      const sl = fleet.slots[Math.min(ship.slotIndex, fleet.slots.length - 1)] ?? { fwd: 0, right: 0, up: 0 };
      const targetPos = slotToWorld(fleet.anchorX, fleet.anchorZ, fleet.heading, sl);
      const order = computeStationKeepingOrder(ship, targetPos, fleet.heading, anchorSpeed, isReforming);
      if (hardTurnBoost > 1) order.syncOmegaCap = V2_SHIP_SPECS[ship.classType].omegaMax * hardTurnBoost;
      stepNavalShip(ship, order, dt);

      const err = Math.hypot(targetPos.x - ship.x, targetPos.z - ship.z);
      errSum += err;
      if (err < 24) settledCount++;
    }

    fleet.avgSlotError = errSum / aliveShips.length;
    fleet.reformProgress = settledCount / aliveShips.length;
    if (fleet.maneuverMode === 'reform' && (fleet.reformProgress >= 0.86 || fleet.maneuverElapsed > 20)) {
      fleet.maneuverMode = 'cruise';
    }
  }

  private stepScout(sc: V2ScoutUnit, dt: number): void {
    const ship = sc.ship;
    if (!ship.alive) return;
    const spec = V2_SHIP_SPECS.scout;
    const targetFleet = this.fleets.find((f) => f.id === sc.targetFleetId && f.ships.some((s) => s.alive))
      ?? this.fleets.find((f) => f.team !== (sc.homeFleetId === 1 ? 1 : 2) && f.ships.some((s) => s.alive));
    if (!targetFleet) return;

    const tc = this.computeFleetCentroid(targetFleet);
    const dx = tc.x - ship.x;
    const dz = tc.z - ship.z;
    const dist = Math.hypot(dx, dz);

    let desiredHeading = ship.heading;
    let desiredSpeed = spec.vMax * 0.86;
    const desiredY = sc.sectorOffset * 48 + Math.sin(this.elapsedSec * 0.4 + sc.sectorOffset) * 12;

    if (sc.phase === 'outbound') {
      const bearing = Math.atan2(dz, dx);
      const fanOffset = dist > 620 ? sc.sectorOffset * 0.24 : sc.sectorOffset * 0.55;
      desiredHeading = wrapAngle(bearing + fanOffset);
      if (dist <= sc.orbitRadius * 1.15) sc.phase = 'orbit';
    } else {
      const radialAngle = Math.atan2(ship.z - tc.z, ship.x - tc.x);
      const orbitDir = sc.sectorOffset >= 0 ? 1 : -1;
      const tangentAngle = wrapAngle(radialAngle + orbitDir * (Math.PI / 2));
      const radialErr = clamp((dist - sc.orbitRadius) / 160, -0.55, 0.55);
      desiredHeading = wrapAngle(tangentAngle - orbitDir * radialErr);
      desiredSpeed = spec.vMax * 0.76;
    }

    stepNavalShip(ship, { desiredHeading, desiredSpeed, desiredY }, dt);
  }

  /** 多对多齐射：支持钳形夹击(+35%)、杰夫粒子云引爆、星云奇袭、AUX 运输船猎杀！ */
  private stepMultiFleetCombat(
    centers: Map<number, { x: number; y: number; z: number }>,
    dt: number,
  ): void {
    const nowMs = this.elapsedSec * 1000;

    for (const attacker of this.fleets) {
      if (!attacker.ships.some((s) => s.alive)) continue;
      const ac = centers.get(attacker.id)!;
      const atkTerrain = this.fleetTerrain.get(attacker.id);
      const ambushActive = !!atkTerrain && this.elapsedSec < atkTerrain.ambushUntilSec;

      // 优先选择射程内最近敌方舰队（或附近敌运输船）
      const enemyFleets = this.fleets.filter((f) => f.team !== attacker.team && f.ships.some((s) => s.alive));
      if (enemyFleets.length === 0) continue;
      const defender = [...enemyFleets].sort((a, b) => {
        const ca = centers.get(a.id)!;
        const cb = centers.get(b.id)!;
        return Math.hypot(ca.x - ac.x, ca.z - ac.z) - Math.hypot(cb.x - ac.x, cb.z - ac.z);
      })[0];

      const defUnderPincer = isFleetUnderPincer(defender, this.fleets, centers);
      if (defUnderPincer && defender.team === 2 && this.elapsedSec - this.pincerAnnouncedAt > 18) {
        this.pincerAnnouncedAt = this.elapsedSec;
        this.pushDrama(`⚔ 钳形合围成立！我军多路夹击 ${defender.name.slice(0, 8)}，触发 +35% 破防伤害！`, '#4ade80');
      }

      const defTerrain = this.fleetTerrain.get(defender.id);
      const terrainDmgMul = defTerrain ? terrainIncomingDmgMul(defTerrain, this.elapsedSec) : 1.0;

      const isPlayerMain = attacker.id === 1;
      const salvoActive = (isPlayerMain && isOrderActive(this.playerTactical, 'salvo', nowMs)) || defUnderPincer;
      const ultActive = attacker.team === 1 && isUltimateActive(this.playerTactical, nowMs);
      const ecmDebuff = attacker.team === 2 && isOrderActive(this.playerTactical, 'ecm_burst', nowMs) ? 0.55 : 1.0;
      const empMul = getEmpoweredDmgMul(this.telegraphState, String(attacker.id), nowMs);
      const defVulnerable = isFleetVulnerable(this.telegraphState, String(defender.id), nowMs);
      const fireRateBoost = (isPlayerMain && isOrderActive(this.playerTactical, 'salvo', nowMs) ? 1.5 : 1.0) * (ultActive ? 1.25 : 1.0);

      const enemies = defender.ships.filter((s) => s.alive);
      const enemyConvoys = this.logistics.convoys.filter((cv) => cv.team !== attacker.team && cv.ship.alive);

      for (const ship of attacker.ships) {
        if (!ship.alive) continue;
        ship.fireCooldown -= dt * fireRateBoost;
        if (ship.fireCooldown > 0) continue;

        const spec = V2_SHIP_SPECS[ship.classType];
        // 检查附近是否有敌方 AUX 运输船可顺手猎杀斩链！
        let targetConvoy = enemyConvoys.find((cv) => Math.hypot(cv.ship.x - ship.x, cv.ship.z - ship.z) <= spec.range * 0.92);
        if (targetConvoy) {
          ship.fireCooldown = spec.fireInterval;
          targetConvoy.ship.hp -= spec.damage * 1.1;
          if (this.lasers.length < 280) {
            this.lasers.push({
              id: this.nextFxId++,
              faction: ship.faction,
              x0: ship.x, y0: ship.y, z0: ship.z,
              x1: targetConvoy.ship.x, y1: targetConvoy.ship.y, z1: targetConvoy.ship.z,
              age: 0, duration: 0.3, heavy: true,
            });
          }
          if (targetConvoy.ship.hp > 0 && this.shieldImpacts.length < 56) {
            const ddx = ship.x - targetConvoy.ship.x;
            const ddy = ship.y - targetConvoy.ship.y;
            const ddz = ship.z - targetConvoy.ship.z;
            const dL = Math.hypot(ddx, ddy, ddz) || 1;
            this.shieldImpacts.push({
              id: this.nextFxId++,
              faction: targetConvoy.faction,
              x: targetConvoy.ship.x, y: targetConvoy.ship.y, z: targetConvoy.ship.z,
              inX: ddx / dL, inY: ddy / dL, inZ: ddz / dL,
              shipLength: 24,
              isFlagship: false,
              heavy: false,
              age: 0,
              duration: 0.58,
            });
          }
          if (targetConvoy.ship.hp <= 0) {
            targetConvoy.ship.alive = false;
            this.pushDrama(
              targetConvoy.team === 2
                ? '🔥 斩链战果！一艘敌方 AUX 补给运输舰已被击沉！'
                : '⚠ 警告！我军一艘前出运输补给舰被敌偷袭击沉！',
              targetConvoy.team === 2 ? '#4ade80' : '#fb923c',
            );
            this.explosions.push({
              id: this.nextFxId++,
              x: targetConvoy.ship.x, y: targetConvoy.ship.y, z: targetConvoy.ship.z,
              color: 0xfb923c, age: 0, duration: 1.4, scale: 28,
            });
          } else if (targetConvoy.team === 2) {
            this.fogOfWar.convoyRevealUntil.set(targetConvoy.id, this.elapsedSec + 5.0);
          }
          continue;
        }

        // 检查是否可对敌方巨型要塞（伊谢尔伦/秃鹰之城）进行远程炮击压制（巨构目标视界大，1.55倍常规射程即开火压制！）
        if (this.fortress && !this.fortress.destroyed && this.fortress.team !== attacker.team) {
          const distToFort = Math.hypot(this.fortress.x - ship.x, this.fortress.z - ship.z);
          if (distToFort <= spec.range * 1.55 + this.fortress.radius) {
            const bearF = Math.atan2(this.fortress.z - ship.z, this.fortress.x - ship.x);
            if (Math.abs(angleDiff(bearF, ship.heading)) <= 2.3) {
              ship.fireCooldown = spec.fireInterval * (0.88 + Math.random() * 0.25);
              const hitX = this.fortress.x - Math.cos(bearF) * this.fortress.radius;
              const hitZ = this.fortress.z - Math.sin(bearF) * this.fortress.radius;
              const hitY = (Math.random() - 0.5) * this.fortress.radius * 0.72;
              const dmgF = spec.damage * (salvoActive ? 1.35 : 1.0) * (ultActive ? 1.45 : 1.0);
              const fRes = damageFortress(this.fortress, dmgF, this.elapsedSec, { x: hitX, y: hitY, z: hitZ });
              if (attacker.team === 1) addMomentum(this.playerTactical, 0.22, true);
              if (this.lasers.length < 320) {
                const muzzleFwd = spec.length * 0.46;
                this.lasers.push({
                  id: this.nextFxId++,
                  faction: ship.faction,
                  x0: ship.x + Math.cos(ship.heading) * muzzleFwd,
                  y0: ship.y,
                  z0: ship.z + Math.sin(ship.heading) * muzzleFwd,
                  x1: hitX, y1: hitY, z1: hitZ,
                  age: 0, duration: ship.isFlagship ? 0.45 : 0.28,
                  heavy: ship.isFlagship || ship.classType === 'battleship',
                });
              }
              if (fRes.destroyedNow) {
                for (const fl of this.fleets) {
                  if (fl.team === this.fortress.team) fl.morale = Math.max(0, fl.morale - 40);
                }
                for (let k = 0; k < 6; k++) {
                  this.explosions.push({
                    id: this.nextFxId++,
                    x: this.fortress.x + (Math.random() - 0.5) * 180,
                    y: (Math.random() - 0.5) * 120,
                    z: this.fortress.z + (Math.random() - 0.5) * 180,
                    color: k % 2 === 0 ? 0xfef08a : 0x38bdf8,
                    age: 0, duration: 2.6, scale: 95 + k * 22,
                  });
                }
                this.pushDrama(`★ 史诗大捷！【${this.fortress.name}】核心装甲击穿，【${this.fortress.weaponName}】永久瘫痪！`, '#4ade80');
              }
              continue;
            }
          }
        }

        let bestTarget: V2Ship | null = null;
        let bestDist = spec.range;
        const sampleCount = Math.min(enemies.length, 8);
        for (let k = 0; k < sampleCount; k++) {
          const cand = enemies[(ship.id * 7 + k * 13 + Math.floor(this.elapsedSec * 10)) % enemies.length];
          const d = Math.hypot(cand.x - ship.x, cand.z - ship.z);
          if (d > bestDist) continue;
          const bear = Math.atan2(cand.z - ship.z, cand.x - ship.x);
          if (Math.abs(angleDiff(bear, ship.heading)) > 2.2) continue;
          bestDist = d;
          bestTarget = cand;
        }

        if (!bestTarget) {
          ship.fireCooldown = 0.45;
          continue;
        }

        ship.fireCooldown = spec.fireInterval * (0.85 + Math.random() * 0.3);

        // 敌方开火立即被电子侦测捕获并暴露 5.5 秒！
        if (attacker.team === 2) {
          markFleetFiringReveal(this.fogOfWar, attacker.id, this.elapsedSec);
        }

        // 检查激光是否命中「杰夫粒子云」内目标 → 震撼连锁引爆！
        const liveZephyr = findLiveZephyrAt(this.terrainZones, bestTarget.x, bestTarget.z);
        if (liveZephyr) {
          this.detonateZephyrCloud(liveZephyr);
        }

        const bearToTgt = Math.atan2(bestTarget.z - ship.z, bestTarget.x - ship.x);
        const atkOff = Math.abs(angleDiff(bearToTgt, ship.heading));
        const isBroadside = atkOff >= Math.PI / 3 && atkOff <= Math.PI * 0.65;

        const bearFromTgt = Math.atan2(ship.z - bestTarget.z, ship.x - bestTarget.x);
        const hitOff = Math.abs(angleDiff(bearFromTgt, bestTarget.heading));
        const hitSide: HitSide = hitOff <= Math.PI / 4 ? 'front' : (hitOff <= Math.PI * 0.75 ? 'side' : 'rear');

        const atkStatMul = attacker.statMods?.attackMul ?? 1.0;
        const dmgRes = computeDamageV2({
          baseAtk: spec.damage * atkStatMul,
          targetDef: V2_SHIP_SPECS[bestTarget.classType].mass * 1.4,
          attackerFormation: attacker.formation,
          defenderFormation: defender.formation,
          hitSide,
          broadside: isBroadside,
          targetVulnerable: defVulnerable,
          attackerSalvoOrFlankBoost: salvoActive,
          extraBurstMul: (ultActive ? 1.45 : 1.0) * (ambushActive ? 1.35 : 1.0) * empMul * ecmDebuff,
          attackerMorale: attacker.morale,
          attackerSupply: (attacker as any).supply ?? 100,
          defenderCollapsed: defender.collapsed,
          defenderReforming: defender.maneuverMode === 'reform',
          terrainMul: terrainDmgMul,
        });

        bestTarget.hp -= dmgRes.damage;
        if (defUnderPincer && attacker.team === 1) this.pincerHits++;
        if (attacker.team === 1) {
          if (dmgRes.totalMul > this.playerTactical.stats.peakDamageMul) {
            this.playerTactical.stats.peakDamageMul = dmgRes.totalMul;
          }
          if (dmgRes.mCounter > 1.2 || dmgRes.mFacing > 1.25 || dmgRes.mFormation > 1.2) {
            addMomentum(this.playerTactical, 0.28, true);
          }
        }
        if (hitSide !== 'front' || defVulnerable || defUnderPincer) {
          defender.morale = Math.max(0, defender.morale - (hitSide === 'rear' ? 0.14 : 0.08));
        }

        const isHeavyShot = ship.isFlagship || ship.classType === 'battleship' || dmgRes.totalMul >= 1.65;
        if (this.lasers.length < 280) {
          const muzzleFwd = spec.length * 0.46;
          this.lasers.push({
            id: this.nextFxId++,
            faction: ship.faction,
            x0: ship.x + Math.cos(ship.heading) * muzzleFwd,
            y0: ship.y,
            z0: ship.z + Math.sin(ship.heading) * muzzleFwd,
            x1: bestTarget.x + (Math.random() - 0.5) * 4,
            y1: bestTarget.y + (Math.random() - 0.5) * 3,
            z1: bestTarget.z + (Math.random() - 0.5) * 4,
            age: 0,
            duration: ship.isFlagship ? 0.45 : 0.28,
            heavy: isHeavyShot,
          });
        }

        // 受击能量偏折护盾演出：旗舰每次受击必展盾，主力战舰高频展盾，其余舰种智能节流保证满屏星海清晰不杂乱！
        const shouldSpawnShield = bestTarget.isFlagship
          || (bestTarget.hp > 0 && (isHeavyShot || Math.random() < 0.62));
        if (shouldSpawnShield && (this.shieldImpacts.length < 56 || bestTarget.isFlagship)) {
          if (this.shieldImpacts.length >= 56) this.shieldImpacts.shift();
          const sdx = ship.x - bestTarget.x;
          const sdy = ship.y - bestTarget.y;
          const sdz = ship.z - bestTarget.z;
          const sdL = Math.hypot(sdx, sdy, sdz) || 1;
          this.shieldImpacts.push({
            id: this.nextFxId++,
            faction: bestTarget.faction,
            x: bestTarget.x,
            y: bestTarget.y,
            z: bestTarget.z,
            inX: sdx / sdL,
            inY: sdy / sdL,
            inZ: sdz / sdL,
            shipLength: V2_SHIP_SPECS[bestTarget.classType].length,
            isFlagship: bestTarget.isFlagship,
            heavy: isHeavyShot,
            age: 0,
            duration: bestTarget.isFlagship ? 0.82 : (isHeavyShot ? 0.68 : 0.56),
          });
        }

        if (bestTarget.hp <= 0) {
          bestTarget.alive = false;
          const moraleRes = Math.max(0.75, defender.statMods?.moraleResilience ?? 1.0);
          defender.morale = Math.max(0, defender.morale - (bestTarget.isFlagship ? 32 : 0.26) / moraleRes);
          if (attacker.team === 1) addMomentum(this.playerTactical, bestTarget.isFlagship ? 38 : 1.0, true);
          if (this.explosions.length < 70) {
            this.explosions.push({
              id: this.nextFxId++,
              x: bestTarget.x, y: bestTarget.y, z: bestTarget.z,
              color: bestTarget.faction === 'empire' ? 0xffb347 : 0x38bdf8,
              age: 0,
              duration: bestTarget.isFlagship ? 2.2 : 0.85,
              scale: bestTarget.isFlagship ? 42 : 14,
            });
          }
          if (bestTarget.isFlagship) {
            const isEnemyLoss = defender.team === 2;
            this.pushDrama(
              isEnemyLoss
                ? `★ 战果显赫！敌军【${defender.admiralName || defender.name.slice(0, 8)}】旗舰「${defender.flagshipName || '总旗舰'}」被击沉！`
                : `⚠ 警报！我军【${defender.admiralName || defender.name.slice(0, 8)}】旗舰「${defender.flagshipName || '总旗舰'}」沉没！`,
              isEnemyLoss ? '#4ade80' : '#f87171',
            );
          }
        }
      }
    }
  }

  /** 引爆杰夫粒子云：银英名场面！云内全舰巨幅范围损伤 + 6s 易伤 + 巨大 3D 橙紫冲击波！ */
  private detonateZephyrCloud(zone: V2TerrainZone): void {
    zone.detonated = true;
    zone.detonateCooldown = 35;
    this.zephyrDetonations++;

    for (const fl of this.fleets) {
      let affected = false;
      for (const s of fl.ships) {
        if (!s.alive) continue;
        if (Math.hypot(s.x - zone.x, s.z - zone.z) <= zone.radius * 1.15) {
          s.hp -= Math.round(s.maxHp * 0.28);
          if (s.hp <= 0) s.alive = false;
          affected = true;
        }
      }
      if (affected) {
        fl.morale = Math.max(0, fl.morale - 18);
        const st = this.fleetTerrain.get(fl.id);
        if (st) st.zephyrBurnUntilSec = this.elapsedSec + 6.5;
      }
    }

    this.explosions.push({
      id: this.nextFxId++,
      x: zone.x, y: zone.y, z: zone.z,
      color: 0xf97316,
      age: 0, duration: 2.0, scale: zone.radius * 0.95,
    });
    this.pushDrama(`🔥 杰夫粒子连锁引爆！【${zone.name}】化作烈焰火海，云内舰队重创并易伤！`, '#fb923c');
  }

  private checkBattleOutcome(): void {
    let t1Alive = 0, t1Init = 0, t2Alive = 0, t2Init = 0;
    let empAlive = 0, empInit = 0, allAlive = 0, allInit = 0;
    for (const fl of this.fleets) {
      const a = fl.ships.filter((s) => s.alive).length;
      if (fl.team === 1) { t1Alive += a; t1Init += fl.initialShipCount; }
      else { t2Alive += a; t2Init += fl.initialShipCount; }
      if (fl.faction === 'empire') { empAlive += a; empInit += fl.initialShipCount; }
      else { allAlive += a; allInit += fl.initialShipCount; }
    }
    const playerMain = this.getPlayerFleet();
    const enemyMain = this.getEnemyFleet();
    const pFlagAlive = !!playerMain?.ships.some((s) => s.isFlagship && s.alive);
    const eFlagAlive = !!enemyMain?.ships.some((s) => s.isFlagship && s.alive);
    const enemyFaction: V2Faction = this.playerFaction === 'empire' ? 'alliance' : 'empire';
    const pFlagName = playerMain?.flagshipName || '总旗舰';
    const eFlagName = enemyMain?.flagshipName || '敌旗舰';

    let winner: 'empire' | 'alliance' | null = null;
    let reason = '';
    if (this.fortress && this.fortress.destroyed) {
      winner = this.fortress.team === 2 ? this.playerFaction : enemyFaction;
      reason = this.fortress.team === 2
        ? `${this.fortress.name}攻陷大捷：流体金属防线瓦解，${this.fortress.weaponName}彻底沉寂！`
        : `${this.fortress.name}失陷：防线崩塌，我军被迫撤出战区！`;
    } else if ((!eFlagAlive && t2Alive < t2Init * 0.55) || t2Alive <= Math.max(2, Math.floor(t2Init * 0.14))) {
      winner = this.playerFaction;
      reason = !eFlagAlive ? `斩首与压制大捷：敌军旗舰「${eFlagName}」沉没、残部溃散` : '全线击溃：敌方舰队群丧失战力';
    } else if ((!pFlagAlive && t1Alive < t1Init * 0.55) || t1Alive <= Math.max(2, Math.floor(t1Init * 0.14))) {
      winner = enemyFaction;
      reason = !pFlagAlive ? `总旗舰失守：「${pFlagName}」沉没、全线动摇` : '兵力耗尽：我方舰队被迫撤退';
    }

    if (winner) {
      dismissSlowMo(this.telegraphState);
      this.fortressSlowMoUntilRealMs = 0;
      const deadEnemyConvoys = this.logistics.convoys.filter((cv) => cv.team === 2 && !cv.ship.alive).length;
      this.battleResult = {
        winner,
        reason,
        durationSec: this.elapsedSec,
        empireRemaining: empAlive,
        empireInitial: empInit,
        allianceRemaining: allAlive,
        allianceInitial: allInit,
        countersTriggered: this.playerTactical.stats.countersTriggered,
        peakDamageMul: this.playerTactical.stats.peakDamageMul,
        collisions: this.collisionCount,
        fightersLaunched: this.fightersLaunched.empire + this.fightersLaunched.alliance,
        fightersRecovered: this.fightersRecovered.empire + this.fightersRecovered.alliance,
        zephyrDetonations: this.zephyrDetonations,
        pincerHits: this.pincerHits,
        enemyConvoysDestroyed: deadEnemyConvoys,
        fortressDestroyed: !!this.fortress?.destroyed,
        thorShotsSurvived: this.fortress?.shotsFired ?? 0,
      };
      const outcome = this.exportBattleOutcome();
      if (outcome) {
        const firedByBridge = publishBattleOutcome(outcome);
        if (!firedByBridge && this.activePayload?.onComplete) {
          this.activePayload.onComplete(outcome);
        }
      }
    }
  }

  /** 导出标准化战果回写报告（供战略层回写实舰战损、旗舰生死与军功） */
  public exportBattleOutcome(): BattleOutcomeReport | null {
    if (!this.battleResult) return null;
    const res = this.battleResult;
    const playerVictory = res.winner === this.playerFaction;

    const fleets: FleetOutcomeRecord[] = this.fleets.map((fl) => {
      const aliveShips = fl.ships.filter((s) => s.alive);
      const survivingVisual = aliveShips.length;
      const survivalRatio = fl.initialShipCount > 0 ? survivingVisual / fl.initialShipCount : 0;
      const flagshipDestroyed = !aliveShips.some((s) => s.isFlagship);

      const baseComp: LoreFleetComposition = fl.loreComposition ?? {
        battleships: Math.round(fl.loreTotalShips * 0.42),
        cruisers: Math.round(fl.loreTotalShips * 0.28),
        destroyers: Math.round(fl.loreTotalShips * 0.16),
        carriers: Math.round(fl.loreTotalShips * 0.08),
        supplies: Math.round(fl.loreTotalShips * 0.06),
      };

      const classRatio = (cls: V2ShipClass): number => {
        const initC = fl.initialClassCounts?.[cls] ?? 0;
        if (initC <= 0) return survivalRatio;
        const aliveC = aliveShips.filter((s) => s.classType === cls).length;
        return aliveC / initC;
      };

      const survivingComposition: LoreFleetComposition = {
        battleships: Math.round(baseComp.battleships * classRatio('battleship')),
        fastBattleships: Math.round((baseComp.fastBattleships ?? 0) * classRatio('battleship')),
        cruisers: Math.round(baseComp.cruisers * classRatio('cruiser')),
        destroyers: Math.round(baseComp.destroyers * classRatio('destroyer')),
        carriers: Math.round(baseComp.carriers * classRatio('carrier')),
        supplies: Math.round(baseComp.supplies * survivalRatio),
      };
      const initialLoreShips = totalLoreShipsOf(baseComp);
      const survivingLoreShips = totalLoreShipsOf(survivingComposition);
      const lostLoreShips = Math.max(0, initialLoreShips - survivingLoreShips);

      const won = fl.faction === res.winner;
      const meritsEarned = Math.round(
        (won ? 280 : 65)
        + survivalRatio * 140
        + (won && res.fortressDestroyed ? 240 : 0)
        + (fl.isPlayerControlled ? res.countersTriggered * 45 + res.pincerHits * 3 : 0),
      );

      return {
        strategicFleetId: fl.strategicFleetId ?? `fl_${fl.id}`,
        fleetName: fl.name,
        faction: fl.faction,
        team: fl.team,
        admiralId: fl.admiralId ?? -1,
        admiralName: fl.admiralName ?? fl.name.slice(0, 6),
        admiralImageId: fl.admiralImageId ?? '9000',
        flagshipName: fl.flagshipName ?? '总旗舰',
        flagshipDestroyed,
        initialLoreShips,
        survivingLoreShips,
        lostLoreShips,
        survivalRatio,
        initialVisualShips: fl.initialShipCount,
        survivingVisualShips: survivingVisual,
        survivingComposition,
        meritsEarned,
      };
    });

    return {
      source: this.activePayload?.source ?? 'sandbox',
      sectorName: this.mapInfo?.sectorTitle ?? '星域会战',
      mapId: this.mapId,
      winner: res.winner,
      playerFaction: this.playerFaction,
      playerVictory,
      reason: res.reason,
      durationSec: res.durationSec,
      fortressDestroyed: !!res.fortressDestroyed,
      thorShotsSurvived: res.thorShotsSurvived ?? 0,
      countersTriggered: res.countersTriggered,
      peakDamageMul: res.peakDamageMul,
      pincerHits: res.pincerHits,
      zephyrDetonations: res.zephyrDetonations,
      enemyConvoysDestroyed: res.enemyConvoysDestroyed,
      fleets,
    };
  }
}

export { FIGHTER_AUTO_LAUNCH_RANGE };
