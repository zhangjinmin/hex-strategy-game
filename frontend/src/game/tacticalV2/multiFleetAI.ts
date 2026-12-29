/**
 * tacticalV2/multiFleetAI.ts — 多对多（1v1 / 2v2 / 3v3）智能协同 AI + 突袭反突袭 + 钳形夹击 + 友军信号
 *
 * 彻底告别呆板 1v1 排队对射：
 * 1. 每支非玩家直控舰队（包括友军分舰队与多支敌军舰队）都拥有独立战术角色（主战/疾风侧翼/后勤游击/铁壁护卫）
 *    与智能态势决策树：
 *    - **反突袭应变**：当侦测到敌高速分队绕后偷袭己方旗舰侧翼或己方运输船队时，立即截击拦截！
 *    - **主动突袭斩链**：游击/高速角色若发现敌运输船队无人护卫或敌中继站空虚，主动长途穿插斩链！
 *    - **钳形夹击**：与友军主力形成 >= 75° 夹角同步攻击同一目标，触发「钳形合围 +35% 破防伤害」！
 *    - **星云伏击与避雷**：聪明提督自动绕开机雷区、利用星云发起破云突袭、借引力井弹射绕翼！
 * 2. 玩家一键「友军即时协同信号」（受中继站通信延迟约束）：
 *    - [Z] 钳形包抄 / [X] 护卫反突袭 / [C] 斩链偷袭 / [V] 同步集火
 */

import type { V2Fleet, V2FormationType } from './types';
import type { V2TerrainZone } from './terrainV2';
import type { LogisticsState } from './logisticsV2';
import { counterFormationAgainst } from './aiCommander';
import { angleDiff, wrapAngle } from './navalPhysics';

export type FleetRole = 'main' | 'flanker' | 'raider' | 'guardian';
export type AllySignalType = 'pincer' | 'intercept_cover' | 'raid_supply' | 'focus_target';

export const ALLY_SIGNAL_META: Readonly<Record<AllySignalType, {
  hotkey: string;
  name: string;
  desc: string;
}>> = Object.freeze({
  pincer: {
    hotkey: 'Z',
    name: '钳形包抄',
    desc: '友军绕往敌主力侧翼，与旗舰形成 ≥75° 钳形夹击破防(+35%)',
  },
  intercept_cover: {
    hotkey: 'X',
    name: '护卫反突袭',
    desc: '友军回防旗舰侧翼与运输船队，截击敌方绕后偷袭分队',
  },
  raid_supply: {
    hotkey: 'C',
    name: '斩链偷袭',
    desc: '友军高速穿插敌后，专猎敌方运输补给舰与夺取中继站',
  },
  focus_target: {
    hotkey: 'V',
    name: '全军集火',
    desc: '全军转向集中主炮痛击敌方核心主力',
  },
});

export interface FleetAIBrain {
  fleetId: number;
  admiralName: string;
  role: FleetRole;
  aggression: number;       // 0..1
  adaptRate: number;        // 变阵克制敏捷度 0..1
  nextThinkSec: number;
  nextFormSec: number;
  flankSign: 1 | -1;
  currentIntent: string;
  targetFleetId: number | null;
}

export interface PendingAllySignal {
  signal: AllySignalType;
  executeAtSec: number;
  issuedAtSec: number;
  delivered: boolean;
}

export interface FleetAIDecision {
  fleetId: number;
  moveTo?: { x: number; z: number };
  headingOrder?: number;
  switchFormation?: V2FormationType;
  intentLabel: string;
  dramaBanner?: { text: string; color: string };
}

/** 检测某目标舰队是否正被两支或以上敌军形成 >= 75° 的「钳形夹击」！ */
export function isFleetUnderPincer(
  targetFleet: V2Fleet,
  allFleets: readonly V2Fleet[],
  centers: Map<number, { x: number; y: number; z: number }>,
): boolean {
  const tc = centers.get(targetFleet.id);
  if (!tc) return false;
  const attackerAngles: number[] = [];
  for (const fl of allFleets) {
    if (fl.team === targetFleet.team) continue;
    if (!fl.ships.some((s) => s.alive)) continue;
    const c = centers.get(fl.id);
    if (!c) continue;
    if (Math.hypot(c.x - tc.x, c.z - tc.z) <= 680) {
      attackerAngles.push(Math.atan2(c.z - tc.z, c.x - tc.x));
    }
  }
  if (attackerAngles.length < 2) return false;
  for (let i = 0; i < attackerAngles.length; i++) {
    for (let j = i + 1; j < attackerAngles.length; j++) {
      if (Math.abs(angleDiff(attackerAngles[i], attackerAngles[j])) >= 1.30) { // >= 74.5°
        return true;
      }
    }
  }
  return false;
}

/** 智能避雷点修正：若航向直穿机雷区，自动向外侧偏折 180u 绕过 */
function avoidMinefields(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  zones: readonly V2TerrainZone[],
): { x: number; z: number } {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const len = Math.hypot(dx, dz);
  if (len < 60) return { x: toX, z: toZ };

  const ux = dx / len;
  const uz = dz / len;
  for (const z of zones) {
    if (z.kind !== 'minefield') continue;
    const vx = z.x - fromX;
    const vz = z.z - fromZ;
    const proj = vx * ux + vz * uz;
    if (proj <= 0 || proj >= len) continue;
    const perpX = vx - proj * ux;
    const perpZ = vz - proj * uz;
    const perpDist = Math.hypot(perpX, perpZ);
    if (perpDist < z.radius + 55) {
      // 从远离机雷中心的一侧绕行
      const side = (perpX * (-uz) + perpZ * ux) >= 0 ? -1 : 1;
      const midX = fromX + ux * proj + (-uz) * side * (z.radius + 115);
      const midZ = fromZ + uz * proj + (ux) * side * (z.radius + 115);
      return { x: midX, z: midZ };
    }
  }
  return { x: toX, z: toZ };
}

/**
 * 为一支 AI 舰队（友军分舰队或敌军舰队）做出富有智慧的协同与应变决策
 */
export function evaluateSmartFleetAI(
  brain: FleetAIBrain,
  fleet: V2Fleet,
  allFleets: readonly V2Fleet[],
  centers: Map<number, { x: number; y: number; z: number }>,
  zones: readonly V2TerrainZone[],
  logistics: LogisticsState,
  activeAllySignal: AllySignalType | null,
  elapsedSec: number,
  combatEnabled: boolean,
): FleetAIDecision | null {
  if (elapsedSec < brain.nextThinkSec) return null;
  brain.nextThinkSec = elapsedSec + 2.8;

  if (fleet.maneuverMode === 'simultaneous_turn') return null;

  const myCenter = centers.get(fleet.id) ?? { x: fleet.anchorX, y: 0, z: fleet.anchorZ };
  const allies = allFleets.filter((f) => f.team === fleet.team && f.id !== fleet.id && f.ships.some((s) => s.alive));
  const enemies = allFleets.filter((f) => f.team !== fleet.team && f.ships.some((s) => s.alive));
  if (enemies.length === 0) return null;

  const decision: FleetAIDecision = { fleetId: fleet.id, intentLabel: brain.currentIntent };

  // 找到本队主旗舰与敌方主旗舰
  const friendlyMain = allies.find((f) => f.id === 1 || f.id === 2) ?? allies[0] ?? null;
  const enemyMain = enemies.find((f) => f.id === 1 || f.id === 2) ?? enemies[0];
  const enemyMainC = centers.get(enemyMain.id) ?? { x: enemyMain.anchorX, y: 0, z: enemyMain.anchorZ };

  // ── 0. 自救优先级：若自己补给告急（< 32%），主动向最近己方补给基地/中继/运输船靠拢！──
  const mySupply = (fleet as any).supply ?? 100;
  if (combatEnabled && mySupply < 32) {
    const ownNodes = logistics.nodes.filter((n) => n.ownerTeam === fleet.team);
    if (ownNodes.length > 0) {
      const nearestNode = [...ownNodes].sort(
        (a, b) => Math.hypot(a.x - myCenter.x, a.z - myCenter.z) - Math.hypot(b.x - myCenter.x, b.z - myCenter.z),
      )[0];
      decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, nearestNode.x, nearestNode.z, zones);
      decision.switchFormation = fleet.formation !== 'circle' ? 'circle' : undefined;
      decision.intentLabel = '断补回撤整补';
      brain.currentIntent = decision.intentLabel;
      return decision;
    }
  }

  // ── 1. 如果是玩家友军分舰队，优先严格响应玩家下达的「友军协同信号」！──
  if (fleet.team === 1 && activeAllySignal) {
    const playerMain = allFleets.find((f) => f.id === 1);
    const pC = playerMain ? (centers.get(playerMain.id) ?? { x: playerMain.anchorX, y: 0, z: playerMain.anchorZ }) : myCenter;

    if (activeAllySignal === 'pincer') {
      // 钳形包抄：绕到与玩家主力夹角 90°~115° 的敌方侧后翼！
      const angPlayerToEnemy = Math.atan2(enemyMainC.z - pC.z, enemyMainC.x - pC.x);
      const flankAng = wrapAngle(angPlayerToEnemy + brain.flankSign * 1.65);
      const rawX = enemyMainC.x + Math.cos(flankAng) * 340;
      const rawZ = enemyMainC.z + Math.sin(flankAng) * 340;
      decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, rawX, rawZ, zones);
      if (fleet.formation !== 'spindle') decision.switchFormation = 'spindle';
      decision.intentLabel = '协同：钳形包抄敌侧翼';
      brain.currentIntent = decision.intentLabel;
      return decision;
    }

    if (activeAllySignal === 'intercept_cover') {
      // 反突袭截击：找出离我方旗舰或我方运输船最近的敌方突击分队，迎头痛击！
      const threatEnemy = [...enemies].sort((a, b) => {
        const ca = centers.get(a.id)!;
        const cb = centers.get(b.id)!;
        return Math.hypot(ca.x - pC.x, ca.z - pC.z) - Math.hypot(cb.x - pC.x, cb.z - pC.z);
      })[0];
      const tc = centers.get(threatEnemy.id)!;
      const midX = (pC.x + tc.x) * 0.5;
      const midZ = (pC.z + tc.z) * 0.5;
      decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, midX, midZ, zones);
      const counterF = counterFormationAgainst(threatEnemy.formation);
      if (fleet.formation !== counterF) decision.switchFormation = counterF;
      decision.intentLabel = `协同：反突袭截击 ${threatEnemy.name.slice(0, 6)}`;
      brain.currentIntent = decision.intentLabel;
      return decision;
    }

    if (activeAllySignal === 'raid_supply') {
      // 斩链偷袭：直扑存活敌方运输船队，若已全灭则抢占敌方中继站！
      const enemyConvoy = logistics.convoys.find((cv) => cv.team === 2 && cv.ship.alive);
      if (enemyConvoy) {
        decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, enemyConvoy.ship.x, enemyConvoy.ship.z, zones);
        if (fleet.formation !== 'wedge') decision.switchFormation = 'wedge';
        decision.intentLabel = '协同：高速穿插猎杀敌运输舰';
      } else {
        const enemyRelay = logistics.nodes.find((n) => n.kind === 'relay' && n.ownerTeam !== 1);
        if (enemyRelay) {
          decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, enemyRelay.x, enemyRelay.z, zones);
          decision.intentLabel = `协同：夺取 ${enemyRelay.name}`;
        } else {
          decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, enemyMainC.x, enemyMainC.z, zones);
          decision.intentLabel = '协同：斩链完成回师合围';
        }
      }
      brain.currentIntent = decision.intentLabel;
      return decision;
    }

    if (activeAllySignal === 'focus_target') {
      const ang = Math.atan2(enemyMainC.z - myCenter.z, enemyMainC.x - myCenter.x);
      const tx = enemyMainC.x - Math.cos(ang) * 350;
      const tz = enemyMainC.z - Math.sin(ang) * 350;
      decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, tx, tz, zones);
      if (fleet.formation !== 'line') decision.switchFormation = 'line';
      decision.intentLabel = '协同：全炮门同步集火敌主力';
      brain.currentIntent = decision.intentLabel;
      return decision;
    }
  }

  // ── 2. 自主智能决策树（敌军各支舰队 + 未收到信号的友军自主协同）──

  // A. 反突袭侦测：如果敌方有游击队正在逼近己方运输船或己方主力侧后（< 420u），护卫/空闲分队立刻反突袭拦截！
  if (brain.role === 'guardian' || brain.role === 'flanker') {
    const myConvoys = logistics.convoys.filter((cv) => cv.team === fleet.team && cv.ship.alive);
    for (const enemy of enemies) {
      const ec = centers.get(enemy.id);
      if (!ec) continue;
      const threateningConvoy = myConvoys.some((cv) => Math.hypot(ec.x - cv.ship.x, ec.z - cv.ship.z) < 420);
      const threateningMainRear = friendlyMain && (() => {
        const fc = centers.get(friendlyMain.id);
        if (!fc) return false;
        const d = Math.hypot(ec.x - fc.x, ec.z - fc.z);
        const bear = Math.atan2(ec.z - fc.z, ec.x - fc.x);
        return d < 520 && Math.abs(angleDiff(bear, friendlyMain.heading)) > 1.3;
      })();
      if (threateningConvoy || threateningMainRear) {
        decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, ec.x, ec.z, zones);
        const cf = counterFormationAgainst(enemy.formation);
        if (elapsedSec >= brain.nextFormSec && fleet.formation !== cf) {
          brain.nextFormSec = elapsedSec + 13;
          decision.switchFormation = cf;
        }
        decision.intentLabel = '反突袭：截击敌绕后分队';
        if (brain.currentIntent !== decision.intentLabel) {
          decision.dramaBanner = {
            text: `⚡ ${brain.admiralName} 识破敌军偷袭，率队紧急反突袭截击！`,
            color: fleet.team === 1 ? '#38bdf8' : '#f472b6',
          };
        }
        brain.currentIntent = decision.intentLabel;
        return decision;
      }
    }
  }

  // B. 角色分化战术
  if (brain.role === 'raider' && combatEnabled) {
    // 后勤突袭型（如亚典波罗 / 罗严塔尔左翼）：先尝试利用北/南星云隐蔽切入，直扑敌方中继站或运输船队！
    const enemyConvoy = logistics.convoys.find((cv) => cv.team !== fleet.team && cv.ship.alive);
    const contestRelay = logistics.nodes.find((n) => n.kind === 'relay' && n.ownerTeam !== fleet.team);
    if (enemyConvoy && elapsedSec > 10) {
      decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, enemyConvoy.ship.x, enemyConvoy.ship.z, zones);
      if (fleet.formation !== 'spindle') decision.switchFormation = 'spindle';
      decision.intentLabel = '突袭斩链：猎杀敌补给船队';
      if (brain.currentIntent !== decision.intentLabel) {
        decision.dramaBanner = {
          text: `⚡ 突袭警报！${brain.admiralName} 绕开正面战线，高速突袭后勤补给线！`,
          color: fleet.team === 1 ? '#4ade80' : '#fb923c',
        };
      }
      brain.currentIntent = decision.intentLabel;
      return decision;
    } else if (contestRelay) {
      decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, contestRelay.x, contestRelay.z, zones);
      decision.intentLabel = `抢占战略要地：${contestRelay.name}`;
      brain.currentIntent = decision.intentLabel;
      return decision;
    }
  }

  if (brain.role === 'flanker' && combatEnabled) {
    // 疾风包抄型（米达麦亚 / 同盟侧翼）：主动与主力配合形成 90°~110° 钳形合围！
    const allyRef = friendlyMain ? (centers.get(friendlyMain.id) ?? myCenter) : myCenter;
    const mainLineAng = Math.atan2(enemyMainC.z - allyRef.z, enemyMainC.x - allyRef.x);
    const pincerAng = wrapAngle(mainLineAng + brain.flankSign * 1.55);
    const goalX = enemyMainC.x + Math.cos(pincerAng) * 350;
    const goalZ = enemyMainC.z + Math.sin(pincerAng) * 350;
    decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, goalX, goalZ, zones);

    if (elapsedSec >= brain.nextFormSec) {
      brain.nextFormSec = elapsedSec + 14;
      const desiredF = Math.hypot(myCenter.x - enemyMainC.x, myCenter.z - enemyMainC.z) < 420
        ? 'wedge' : 'spindle';
      if (fleet.formation !== desiredF) decision.switchFormation = desiredF;
    }
    decision.intentLabel = '疾风包抄：切入敌翼构造钳形合围';
    brain.currentIntent = decision.intentLabel;
    return decision;
  }

  // C. 主力统帅型（杨威利 / 莱因哈特 / 比克古）：针对最近对手阵型犀利反制 + 控距拉扯 + 争抢中央中继！
  const nearestEnemy = [...enemies].sort((a, b) => {
    const ca = centers.get(a.id)!;
    const cb = centers.get(b.id)!;
    return Math.hypot(ca.x - myCenter.x, ca.z - myCenter.z) - Math.hypot(cb.x - myCenter.x, cb.z - myCenter.z);
  })[0];
  const nearC = centers.get(nearestEnemy.id)!;
  const distToNear = Math.hypot(nearC.x - myCenter.x, nearC.z - myCenter.z);
  const bearToNear = Math.atan2(nearC.z - myCenter.z, nearC.x - myCenter.x);

  // 智能变阵反制
  if (combatEnabled && elapsedSec >= brain.nextFormSec) {
    brain.nextFormSec = elapsedSec + 13;
    const counterF = counterFormationAgainst(nearestEnemy.formation);
    const underPincer = isFleetUnderPincer(fleet, allFleets, centers);
    const desiredF: V2FormationType = (fleet.morale < 42 || underPincer)
      ? 'circle'
      : (((Math.floor(elapsedSec) % 10) / 10) < brain.adaptRate ? counterF : fleet.formation);
    if (desiredF !== fleet.formation) {
      decision.switchFormation = desiredF;
      if (underPincer) {
        decision.dramaBanner = {
          text: `🛡 ${brain.admiralName} 遭钳形夹击，果断收缩为立体圆阵稳固防线！`,
          color: '#38bdf8',
        };
      }
    }
  }

  // 控距占位与规避杰夫粒子云
  const idealDist = brain.aggression >= 0.75 ? 360 : 450;
  if (distToNear > idealDist + 95) {
    const rawX = nearC.x - Math.cos(bearToNear) * (idealDist * 0.78);
    const rawZ = nearC.z - Math.sin(bearToNear) * (idealDist * 0.78);
    decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, rawX, rawZ, zones);
    decision.intentLabel = '主力整队压进交火线';
  } else if (brain.aggression <= 0.6 && distToNear < 320) {
    // 诡道防反：拉开距离诱敌深入
    const retreatAng = wrapAngle(bearToNear + Math.PI + brain.flankSign * 0.48);
    const rawX = myCenter.x + Math.cos(retreatAng) * 330;
    const rawZ = myCenter.z + Math.sin(retreatAng) * 330;
    decision.moveTo = avoidMinefields(myCenter.x, myCenter.z, rawX, rawZ, zones);
    decision.intentLabel = '防反拉扯：诱敌暴露侧翼';
  } else if (Math.abs(angleDiff(bearToNear, fleet.heading)) > 1.0) {
    decision.headingOrder = bearToNear;
    decision.intentLabel = '同步转向抢占齐射炮位';
  } else {
    decision.intentLabel = '主力正面对峙齐射';
  }

  brain.currentIntent = decision.intentLabel;
  return decision;
}
