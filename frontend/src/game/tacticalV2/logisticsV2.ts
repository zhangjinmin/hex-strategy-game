/**
 * tacticalV2/logisticsV2.ts — 后勤补给基地 + 可争夺中继站 + 真实物理 AUX 运输船队（斩链玩法！）
 *
 * 完整还原银英后勤战与「破网 → 斩链 → 拔旗」三段式博弈：
 * 1. 补给基地（战场东西两翼）：直接补给半径 480u，是己方运输船队的装货母港；
 * 2. 通信/补给中继站（战线中轴 3 座）：可被舰队靠近占领（改变归属！）；
 *    - 己方占据中继站扩大补给覆盖（420u），且保证友军协同信号几乎零延迟响应；
 *    - 失去中继站后，友军协同信号延迟升至 3~5s，且前线完全依赖运输船前出补给！
 * 3. AUX 独立运输补给船队（严格走 stepNavalShip 纯海战物理，零横移）：
 *    - 状态机：loading（母港装货）→ outbound（飞往前线最缺补给的主力）→ supplying（拉出橙色补给光束）→ returning（返航补货）；
 *    - 可被敌我高速突击队专门猎杀拦截！运输舰全灭或前线长期断补 ⇒ 敌军进入「补给线被彻底切断」士气雪崩！
 */

import type { V2Faction, V2Fleet, V2Ship } from './types';
import { clamp, stepNavalShip } from './navalPhysics';

export const BASE_SUPPLY_RADIUS = 480;
export const RELAY_SUPPLY_RADIUS = 430;
export const AUX_SUPPLY_RADIUS = 280;

export interface V2SupplyNode {
  id: string;
  kind: 'base' | 'relay';
  name: string;
  x: number;
  y: number;
  z: number;
  /** 0 = 中立，1 = 帝国(team 1)，2 = 同盟(team 2) */
  ownerTeam: 0 | 1 | 2;
  /** 占领进度 -100 (同盟) .. 0 (中立) .. +100 (帝国) */
  captureProgress: number;
  radius: number;
}

export interface V2SupplyConvoy {
  id: number;
  faction: V2Faction;
  team: 1 | 2;
  homeNodeId: string;
  /** 运输船本身复用 V2Ship（classType='scout' 规格或专属重船参数，零横移海战物理） */
  ship: V2Ship;
  cargo: number; // 0..100
  state: 'loading' | 'outbound' | 'supplying' | 'returning';
  targetFleetId: number | null;
}

export interface LogisticsState {
  nodes: V2SupplyNode[];
  convoys: V2SupplyConvoy[];
  /** 每个阵营记录曾有过的运输船总数（用于判定「敌方运输船全灭斩链！」） */
  initialConvoys: { 1: number; 2: number };
  /** 已经播报过的斩链状态，防止刷屏 */
  supplyCutAnnounced: { 1: boolean; 2: boolean };
}

export function createLogisticsState(
  startOffset: number,
  convoysPerSide: number,
  nextId: () => number,
  customRelays?: Array<{ id: string; name: string; x: number; z: number }>,
  playerFaction: V2Faction = 'empire',
): LogisticsState {
  const enemyFaction: V2Faction = playerFaction === 'empire' ? 'alliance' : 'empire';
  const pLabel = playerFaction === 'empire' ? '帝国' : '同盟';
  const eLabel = enemyFaction === 'empire' ? '帝国' : '同盟';
  const baseDist = startOffset + 420;
  const relays = customRelays ?? [
    { id: 'relay_north', name: '北翼通信中继站', x: 0, z: -600 },
    { id: 'relay_center', name: '中央核心中继站', x: 0, z: 0 },
    { id: 'relay_south', name: '南翼通信中继站', x: 0, z: 600 },
  ];
  const nodes: V2SupplyNode[] = [
    {
      id: 'base_player',
      kind: 'base',
      name: `${pLabel}前沿补给基地`,
      x: -baseDist,
      y: 0,
      z: 0,
      ownerTeam: 1,
      captureProgress: 100,
      radius: BASE_SUPPLY_RADIUS,
    },
    {
      id: 'base_enemy',
      kind: 'base',
      name: `${eLabel}前沿补给基地`,
      x: baseDist,
      y: 0,
      z: 0,
      ownerTeam: 2,
      captureProgress: -100,
      radius: BASE_SUPPLY_RADIUS,
    },
    ...relays.map((r) => ({
      id: r.id,
      kind: 'relay' as const,
      name: r.name,
      x: r.x,
      y: 0,
      z: r.z,
      ownerTeam: 0 as const,
      captureProgress: 0,
      radius: RELAY_SUPPLY_RADIUS,
    })),
  ];

  const convoys: V2SupplyConvoy[] = [];
  const spawnSide = (team: 1 | 2, faction: V2Faction, baseNode: V2SupplyNode) => {
    const dir = team === 1 ? 1 : -1;
    const hdg = team === 1 ? 0 : Math.PI;
    for (let i = 0; i < convoysPerSide; i++) {
      const zOff = (i - (convoysPerSide - 1) / 2) * 180;
      const sx = baseNode.x + dir * 90;
      const sz = baseNode.z + zOff;
      const ship: V2Ship = {
        id: nextId(),
        fleetId: team === 1 ? -101 : -102,
        faction,
        classType: 'carrier', // 复用重船慢舵物理（大转弯半径、沉稳厚重）
        isFlagship: false,
        x: sx,
        y: -18 + (i % 2) * 36,
        z: sz,
        heading: hdg,
        speed: 14,
        omega: 0,
        roll: 0,
        pitch: 0,
        slotIndex: -1,
        turnTargetHeading: null,
        turnDirection: 0,
        hp: 720,
        maxHp: 720,
        alive: true,
        fireCooldown: 99,
        launchCooldown: 999,
        collisionHitCooldown: 0,
        throttle: 0.65,
        trail: [{ x: sx, y: 0, z: sz }],
        trailAccum: 0,
      };
      convoys.push({
        id: ship.id,
        faction,
        team,
        homeNodeId: baseNode.id,
        ship,
        cargo: 100,
        state: 'outbound',
        targetFleetId: null,
      });
    }
  };

  spawnSide(1, playerFaction, nodes[0]);
  spawnSide(2, enemyFaction, nodes[1]);

  return {
    nodes,
    convoys,
    initialConvoys: { 1: convoysPerSide, 2: convoysPerSide },
    supplyCutAnnounced: { 1: false, 2: false },
  };
}

export interface LogisticsEvent {
  text: string;
  color: string;
  teamAffected: 1 | 2;
  isSupplyCut?: boolean;
}

/** 计算某阵营当前掌控的中继站数（决定友军协同信号延迟：>=1 站 = 0.6s 瞬达，0 站 = 3.5s 延迟） */
export function getRelayDelaySec(logi: LogisticsState, team: 1 | 2): number {
  const relays = logi.nodes.filter((n) => n.kind === 'relay' && n.ownerTeam === team).length;
  if (relays >= 2) return 0.4;
  if (relays === 1) return 1.1;
  return 3.4;
}

/** 每帧推进中继站争夺、运输船物理往返补给与各舰队补给/士气结算 */
export function stepLogistics(
  logi: LogisticsState,
  fleets: V2Fleet[],
  fleetCenters: Map<number, { x: number; y: number; z: number }>,
  dt: number,
  combatEnabled: boolean,
): LogisticsEvent[] {
  const events: LogisticsEvent[] = [];

  // 1. 中继站占领推进（靠近 260u 内的主力舰队自动夺取中继控制权）
  for (const node of logi.nodes) {
    if (node.kind !== 'relay') continue;
    let power1 = 0;
    let power2 = 0;
    for (const fl of fleets) {
      const alive = fl.ships.filter((s) => s.alive).length;
      if (alive === 0) continue;
      const c = fleetCenters.get(fl.id);
      if (!c) continue;
      if (Math.hypot(c.x - node.x, c.z - node.z) <= 270) {
        if (fl.team === 1) power1 += alive;
        else power2 += alive;
      }
    }
    if (power1 > power2 * 1.15) {
      const prevOwner = node.ownerTeam;
      node.captureProgress = clamp(node.captureProgress + 16 * dt, -100, 100);
      if (node.captureProgress >= 100 && prevOwner !== 1) {
        node.ownerTeam = 1;
        events.push({ text: `📡 帝国军占领【${node.name}】！通信带宽与补给网扩大`, color: '#4ade80', teamAffected: 2 });
      }
    } else if (power2 > power1 * 1.15) {
      const prevOwner = node.ownerTeam;
      node.captureProgress = clamp(node.captureProgress - 16 * dt, -100, 100);
      if (node.captureProgress <= -100 && prevOwner !== 2) {
        node.ownerTeam = 2;
        events.push({ text: `⚠ 敌军夺取【${node.name}】！我方前沿补给与通信受压`, color: '#f87171', teamAffected: 1 });
      }
    }
  }

  // 2. AUX 运输船队状态机与纯海战物理航行（绝不横移！）
  for (const cv of logi.convoys) {
    if (!cv.ship.alive) continue;
    const home = logi.nodes.find((n) => n.id === cv.homeNodeId) ?? logi.nodes[0];
    const teamFleets = fleets.filter((f) => f.team === cv.team && f.ships.some((s) => s.alive));

    // 选择最需要补给的前线主力舰队
    let tgtFleet: V2Fleet | null = null;
    if (teamFleets.length > 0) {
      tgtFleet = [...teamFleets].sort((a, b) => ((a as any).supply ?? 100) - ((b as any).supply ?? 100))[0];
      cv.targetFleetId = tgtFleet.id;
    }

    let destX = home.x;
    let destZ = home.z;
    let wantSpeed = 23;

    if (cv.state === 'loading') {
      cv.cargo = Math.min(100, cv.cargo + 18 * dt);
      wantSpeed = 6;
      if (cv.cargo >= 98 && tgtFleet) cv.state = 'outbound';
    } else if (cv.state === 'outbound' || cv.state === 'supplying') {
      if (!tgtFleet) {
        cv.state = 'returning';
      } else {
        const tc = fleetCenters.get(tgtFleet.id) ?? { x: tgtFleet.anchorX, y: 0, z: tgtFleet.anchorZ };
        // 停靠在主力后方安全补给位
        destX = tc.x - Math.cos(tgtFleet.heading) * 140;
        destZ = tc.z - Math.sin(tgtFleet.heading) * 140;
        const dist = Math.hypot(destX - cv.ship.x, destZ - cv.ship.z);
        if (dist <= AUX_SUPPLY_RADIUS * 0.85) {
          cv.state = 'supplying';
          wantSpeed = Math.max(8, tgtFleet.cruiseSpeed * 0.85);
          // 卸载补给给目标舰队
          const curSup = (tgtFleet as any).supply ?? 100;
          if (curSup < 98 && cv.cargo > 0) {
            const transfer = Math.min(cv.cargo, 14 * dt);
            cv.cargo -= transfer;
            (tgtFleet as any).supply = Math.min(100, curSup + transfer * 1.15);
          }
          if (cv.cargo <= 2) cv.state = 'returning';
        } else {
          cv.state = 'outbound';
        }
      }
    } else if (cv.state === 'returning') {
      // 优先去最近的己方中继站或母港补货
      const ownNodes = logi.nodes.filter((n) => n.ownerTeam === cv.team);
      let bestNode = home;
      let bestD = Infinity;
      for (const n of ownNodes) {
        const d = Math.hypot(n.x - cv.ship.x, n.z - cv.ship.z);
        if (d < bestD) { bestD = d; bestNode = n; }
      }
      destX = bestNode.x;
      destZ = bestNode.z;
      if (bestD <= 130) {
        cv.state = 'loading';
      }
    }

    const desiredHeading = Math.atan2(destZ - cv.ship.z, destX - cv.ship.x);
    stepNavalShip(cv.ship, {
      desiredHeading,
      desiredSpeed: wantSpeed,
      desiredY: cv.ship.y,
    }, dt);
  }

  // 3. 结算每支舰队的补给连通性、断补掉士气与斩链判定
  const teamCutCount: Record<1 | 2, { total: number; starved: number }> = {
    1: { total: 0, starved: 0 },
    2: { total: 0, starved: 0 },
  };

  for (const fl of fleets) {
    if (!fl.ships.some((s) => s.alive)) continue;
    if (typeof (fl as any).supply !== 'number') (fl as any).supply = 100;
    const c = fleetCenters.get(fl.id) ?? { x: fl.anchorX, y: 0, z: fl.anchorZ };

    // 检查是否在己方基地 / 中继站 / 存活运输船的补给覆盖范围内
    let inSupply = false;
    for (const n of logi.nodes) {
      if (n.ownerTeam === fl.team && Math.hypot(c.x - n.x, c.z - n.z) <= n.radius) {
        inSupply = true;
        break;
      }
    }
    if (!inSupply) {
      for (const cv of logi.convoys) {
        if (cv.ship.alive && cv.team === fl.team && cv.cargo > 5
          && Math.hypot(c.x - cv.ship.x, c.z - cv.ship.z) <= AUX_SUPPLY_RADIUS) {
          inSupply = true;
          break;
        }
      }
    }
    (fl as any).inSupply = inSupply;

    if (combatEnabled) {
      if (inSupply) {
        (fl as any).supply = Math.min(100, (fl as any).supply + 6.5 * dt);
      } else {
        (fl as any).supply = Math.max(0, (fl as any).supply - 2.6 * dt);
      }
      // 断粮三段式：补给 < 35 迅速掉士气；归零触发崩溃风险
      if ((fl as any).supply < 35) {
        fl.morale = Math.max(0, fl.morale - 2.4 * dt);
      }
    }

    teamCutCount[fl.team].total += 1;
    if ((fl as any).supply < 30) teamCutCount[fl.team].starved += 1;
  }

  // 检测某一方运输船是否被彻底斩断（斩链成就！）
  for (const team of [1, 2] as const) {
    const liveConvoys = logi.convoys.filter((cv) => cv.team === team && cv.ship.alive).length;
    const allCut = (logi.initialConvoys[team] > 0 && liveConvoys === 0)
      || (teamCutCount[team].total > 0 && teamCutCount[team].starved >= teamCutCount[team].total);
    if (allCut && !logi.supplyCutAnnounced[team]) {
      logi.supplyCutAnnounced[team] = true;
      for (const fl of fleets) {
        if (fl.team === team) fl.morale = Math.max(0, fl.morale - 22);
      }
      events.push({
        text: team === 2
          ? '⚡ 斩链大捷！敌方补给线已被彻底切断，敌全军士气暴跌！'
          : '⚠ 警报！我军后勤补给线被敌方切断，全军士气剧烈动摇！',
        color: team === 2 ? '#4ade80' : '#f87171',
        teamAffected: team,
        isSupplyCut: true,
      });
    }
  }

  return events;
}
