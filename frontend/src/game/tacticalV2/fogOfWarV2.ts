/**
 * tacticalV2/fogOfWarV2.ts — 战场迷雾、侦察探测与隐蔽/暴露系统（纯计算，零渲染依赖）
 *
 * 让侦察巡哨舰、通信中继站、星云隐蔽真正产生不可替代的战术价值：
 * 1. 多源探测圈（为玩家阵营 team=1 维护实时太空雷达视野）：
 *    - 总旗舰：740u，主力舰队中心：620u
 *    - 高速侦察巡哨舰（Scout）：920u（开局唯一能高速前出点亮敌方阵型与绕后分队的眼睛！）
 *    - 己方基地 / 己方占领的中继站：800u（夺取中继站 = 在战线中轴立起大型预警雷达）
 *    - 己方在空舰载机中队：340u
 *    - 己方要塞（若有）：1150u
 * 2. 星云隐蔽（Nebula Stealth）：
 *    - 处于星云区内的敌舰队 / 运输船，其雷达特征大幅降低（仅在探测半径 × 0.42 以内才会被直接发现）；
 * 3. 开火暴露（Firing Reveal）：
 *    - 任何敌舰队、敌运输船或要塞一旦开火，立即被电子侦测锁定并强制点亮 5.5 秒；
 * 4. 最后目击幽灵接触（Last-Known Ghost Contacts）：
 *    - 敌舰队一旦脱出探测圈或钻入星云隐蔽，在 3D 战场与 2D 雷达上保留 22 秒的淡青虚影位置，提示指挥官警惕敌军绕后。
 */

import type { V2Fighter, V2Fleet, V2ScoutUnit } from './types';
import type { LogisticsState } from './logisticsV2';
import type { FleetTerrainStatus, V2TerrainZone } from './terrainV2';
import type { V2FortressState } from './fortressV2';

export interface SensorCircle {
  x: number;
  z: number;
  radius: number;
  kind: 'fleet' | 'scout' | 'node' | 'fighter' | 'fortress';
}

export interface GhostContact {
  fleetId: number;
  name: string;
  x: number;
  z: number;
  heading: number;
  lastSeenSec: number;
  expiresAtSec: number;
}

export interface FogOfWarState {
  enabled: boolean;
  /** 本帧玩家(team=1)的所有有效探测圆（同时供 3D 渲染器与 2D 雷达直接绘制） */
  playerSensors: SensorCircle[];
  /** 当前对玩家可见的敌方舰队 ID 集合 */
  spottedFleetIds: Set<number>;
  /** 当前对玩家可见的敌方侦察舰 shipId 集合 */
  spottedScoutShipIds: Set<number>;
  /** 当前对玩家可见的敌方运输船 convoyId 集合 */
  spottedConvoyIds: Set<number>;
  /** 当前对玩家可见的敌方舰载机 fighterId 集合 */
  spottedFighterIds: Set<number>;
  /** 因开火而强制暴露截止秒数（key = fleetId） */
  firingRevealUntil: Map<number, number>;
  /** 敌方运输船开火/受击暴露截止秒数 */
  convoyRevealUntil: Map<number, number>;
  /** 脱出视野后的幽灵最后目击点（key = fleetId） */
  ghostContacts: Map<number, GhostContact>;
  /** 统计：开局以来总共侦测到的敌方舰队独立接触数 */
  totalEnemyFleetsSpotted: number;
  /** 实时敌军点亮比例 0..1 */
  spottedRatio: number;
}

export const SENSOR_RADIUS_FLAGSHIP = 740;
export const SENSOR_RADIUS_FLEET = 620;
export const SENSOR_RADIUS_SCOUT = 920;
export const SENSOR_RADIUS_NODE = 800;
export const SENSOR_RADIUS_FIGHTER = 340;
export const SENSOR_RADIUS_FORTRESS = 1150;
export const NEBULA_STEALTH_FACTOR = 0.42;
export const FIRING_REVEAL_SEC = 5.5;
export const GHOST_DURATION_SEC = 22.0;

export function createFogOfWarState(enabled = true): FogOfWarState {
  return {
    enabled,
    playerSensors: [],
    spottedFleetIds: new Set(),
    spottedScoutShipIds: new Set(),
    spottedConvoyIds: new Set(),
    spottedFighterIds: new Set(),
    firingRevealUntil: new Map(),
    convoyRevealUntil: new Map(),
    ghostContacts: new Map(),
    totalEnemyFleetsSpotted: 0,
    spottedRatio: 0,
  };
}

/** 标记某敌方舰队开火暴露（持续 5.5 秒） */
export function markFleetFiringReveal(fow: FogOfWarState, fleetId: number, elapsedSec: number): void {
  fow.firingRevealUntil.set(fleetId, elapsedSec + FIRING_REVEAL_SEC);
}

/** 判断某世界坐标 (x, z) 是否位于星云区内部 */
function isInAnyNebula(x: number, z: number, zones: readonly V2TerrainZone[]): boolean {
  for (const zn of zones) {
    if (zn.kind === 'nebula' && Math.hypot(x - zn.x, z - zn.z) <= zn.radius) return true;
  }
  return false;
}

/** 检测某目标坐标是否被任一探测圆覆盖（考虑星云隐蔽缩减系数） */
export function isPointDetectedBySensors(
  x: number,
  z: number,
  sensors: readonly SensorCircle[],
  inNebula: boolean,
  targetExtraRadius = 0,
): boolean {
  const stealthMul = inNebula ? NEBULA_STEALTH_FACTOR : 1.0;
  for (const sc of sensors) {
    const effR = sc.radius * stealthMul + targetExtraRadius;
    if (Math.hypot(x - sc.x, z - sc.z) <= effR) return true;
  }
  return false;
}

/** 每帧重算玩家阵营（team=1）的太空探测网与所有敌军单位可见性 */
export function updateFogOfWar(
  fow: FogOfWarState,
  opts: {
    fleets: readonly V2Fleet[];
    centers: Map<number, { x: number; y: number; z: number }>;
    scouts: readonly V2ScoutUnit[];
    fighters: readonly V2Fighter[];
    logistics: LogisticsState;
    terrainZones: readonly V2TerrainZone[];
    fleetTerrain: Map<number, FleetTerrainStatus>;
    fortress: V2FortressState | null;
    elapsedSec: number;
  },
): { newlySpottedFleets: V2Fleet[] } {
  const { fleets, centers, scouts, fighters, logistics, terrainZones, fleetTerrain, fortress, elapsedSec } = opts;
  const newlySpottedFleets: V2Fleet[] = [];

  // 1. 收集玩家(team=1)全部探测源
  const sensors: SensorCircle[] = [];

  for (const fl of fleets) {
    if (fl.team !== 1) continue;
    const alive = fl.ships.filter((s) => s.alive);
    if (alive.length === 0) continue;
    const c = centers.get(fl.id) ?? { x: fl.anchorX, y: 0, z: fl.anchorZ };
    const hasFlag = alive.some((s) => s.isFlagship);
    const sensorMul = fl.statMods?.sensorMul ?? 1.0;
    sensors.push({
      x: c.x,
      z: c.z,
      radius: (hasFlag ? SENSOR_RADIUS_FLAGSHIP : SENSOR_RADIUS_FLEET) * sensorMul,
      kind: 'fleet',
    });
  }

  for (const sc of scouts) {
    if (!sc.ship.alive) continue;
    if (sc.team !== 1) continue;
    const homeFl = fleets.find((f) => f.id === sc.homeFleetId);
    const sensorMul = homeFl?.statMods?.sensorMul ?? 1.0;
    sensors.push({
      x: sc.ship.x,
      z: sc.ship.z,
      radius: SENSOR_RADIUS_SCOUT * sensorMul,
      kind: 'scout',
    });
  }

  for (const node of logistics.nodes) {
    if (node.ownerTeam !== 1) continue;
    sensors.push({
      x: node.x,
      z: node.z,
      radius: SENSOR_RADIUS_NODE,
      kind: 'node',
    });
  }

  // 在空舰载机做抽样探测圆（避免 200 架机叠 200 个圆）
  let fighterStep = 0;
  for (const ft of fighters) {
    if (!ft.alive || ft.team !== 1) continue;
    if ((fighterStep++ % 6) !== 0) continue;
    sensors.push({ x: ft.x, z: ft.z, radius: SENSOR_RADIUS_FIGHTER, kind: 'fighter' });
  }

  if (fortress && !fortress.destroyed && fortress.team === 1) {
    sensors.push({ x: fortress.x, z: fortress.z, radius: SENSOR_RADIUS_FORTRESS, kind: 'fortress' });
  }

  fow.playerSensors = sensors;

  // 若迷雾总开关关闭，则全图明牌可见
  if (!fow.enabled) {
    fow.spottedFleetIds.clear();
    fow.spottedScoutShipIds.clear();
    fow.spottedConvoyIds.clear();
    fow.spottedFighterIds.clear();
    for (const fl of fleets) if (fl.team === 2 && fl.ships.some((s) => s.alive)) fow.spottedFleetIds.add(fl.id);
    for (const sc of scouts) if (sc.ship.alive && sc.team === 2) fow.spottedScoutShipIds.add(sc.ship.id);
    for (const cv of logistics.convoys) if (cv.ship.alive && cv.team === 2) fow.spottedConvoyIds.add(cv.id);
    for (const ft of fighters) if (ft.alive && ft.team === 2) fow.spottedFighterIds.add(ft.id);
    fow.ghostContacts.clear();
    fow.spottedRatio = 1;
    return { newlySpottedFleets };
  }

  const prevSpottedFleets = new Set(fow.spottedFleetIds);
  fow.spottedFleetIds.clear();
  fow.spottedScoutShipIds.clear();
  fow.spottedConvoyIds.clear();
  fow.spottedFighterIds.clear();

  // 2. 判定敌方每支舰队的可见性与幽灵接触更新
  let enemyAliveFleets = 0;
  for (const fl of fleets) {
    if (fl.team !== 2) continue;
    if (!fl.ships.some((s) => s.alive)) {
      fow.ghostContacts.delete(fl.id);
      continue;
    }
    enemyAliveFleets++;
    const c = centers.get(fl.id) ?? { x: fl.anchorX, y: 0, z: fl.anchorZ };
    const inNebula = fleetTerrain.get(fl.id)?.inNebula ?? isInAnyNebula(c.x, c.z, terrainZones);
    const firingReveal = (fow.firingRevealUntil.get(fl.id) ?? -1) > elapsedSec;

    // 舰队本体有一定阵面宽度（约 120u），允许前沿战舰先被发现
    const detected = firingReveal || isPointDetectedBySensors(c.x, c.z, sensors, inNebula, 110);
    if (detected) {
      fow.spottedFleetIds.add(fl.id);
      fow.ghostContacts.delete(fl.id);
      if (!prevSpottedFleets.has(fl.id)) {
        fow.totalEnemyFleetsSpotted++;
        newlySpottedFleets.push(fl);
      }
    } else if (prevSpottedFleets.has(fl.id)) {
      // 刚刚脱出视野或钻进星云 → 生成最后目击幽灵标记
      fow.ghostContacts.set(fl.id, {
        fleetId: fl.id,
        name: fl.name.slice(0, 8),
        x: c.x,
        z: c.z,
        heading: fl.heading,
        lastSeenSec: elapsedSec,
        expiresAtSec: elapsedSec + GHOST_DURATION_SEC,
      });
    }
  }

  // 清理过期的幽灵标记
  for (const [fid, gh] of fow.ghostContacts.entries()) {
    if (elapsedSec >= gh.expiresAtSec) fow.ghostContacts.delete(fid);
  }

  // 3. 敌方侦察舰
  for (const sc of scouts) {
    if (!sc.ship.alive || sc.team !== 2) continue;
    const inNeb = isInAnyNebula(sc.ship.x, sc.ship.z, terrainZones);
    if (isPointDetectedBySensors(sc.ship.x, sc.ship.z, sensors, inNeb, 20)) {
      fow.spottedScoutShipIds.add(sc.ship.id);
    }
  }

  // 4. 敌方 AUX 运输补给舰
  for (const cv of logistics.convoys) {
    if (!cv.ship.alive || cv.team !== 2) continue;
    const inNeb = isInAnyNebula(cv.ship.x, cv.ship.z, terrainZones);
    const rev = (fow.convoyRevealUntil.get(cv.id) ?? -1) > elapsedSec;
    if (rev || isPointDetectedBySensors(cv.ship.x, cv.ship.z, sensors, inNeb, 25)) {
      fow.spottedConvoyIds.add(cv.id);
    }
  }

  // 5. 敌方舰载机
  for (const ft of fighters) {
    if (!ft.alive || ft.team !== 2) continue;
    if (isPointDetectedBySensors(ft.x, ft.z, sensors, false, 15)) {
      fow.spottedFighterIds.add(ft.id);
    }
  }

  fow.spottedRatio = enemyAliveFleets > 0 ? fow.spottedFleetIds.size / enemyAliveFleets : 1;
  return { newlySpottedFleets };
}
