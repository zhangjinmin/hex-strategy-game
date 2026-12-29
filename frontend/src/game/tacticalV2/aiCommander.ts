/**
 * tacticalV2/aiCommander.ts — V2 敌方名将战术 AI 指挥官（纯逻辑，零渲染依赖）
 *
 * 解决旧版 AI「永远一条流水线直冲对射」的单调问题：
 * 1. 按 4 位银英名将性格（杨威利/米达麦亚/莱因哈特/比克古）执行差异化战术：
 *    - 主动识别玩家当前阵型并按五边形互克环（楔→横→纺→圆→方→楔）切克制阵型；
 *    - 根据侧翼偏好（如米达麦亚 0.95）主动向玩家侧翼大弧线穿插抢 T 字头；
 *    - 周期性触发高戏剧性的敌方战术前摇（蓄力齐射/纺锤突击/舰载机总攻/侧翼包抄），
 *      给玩家提供「看见前摇 → 0.25x 战术减速 → 破招反杀」的强博弈循环！
 */

import {
  V2_ENEMY_DOCTRINES,
  type EnemyDoctrineMeta,
  type V2EnemyDoctrineId,
  type V2Fleet,
  type V2FormationType,
} from './types';
import { angleDiff, wrapAngle } from './navalPhysics';

/** 谁克制 targetFormation？（五边形闭环：楔→横→纺→圆→方→楔） */
export function counterFormationAgainst(target: V2FormationType): V2FormationType {
  switch (target) {
    case 'line': return 'wedge';
    case 'spindle': return 'line';
    case 'circle': return 'spindle';
    case 'square': return 'circle';
    case 'wedge': return 'square';
  }
}

export interface AICommanderState {
  doctrineId: V2EnemyDoctrineId;
  nextDecisionAtSec: number;
  nextFormationAdaptAtSec: number;
  flankSide: 1 | -1;
  lastActionNote: string;
}

export function createAICommanderState(doctrineId: V2EnemyDoctrineId = 'yang'): AICommanderState {
  return {
    doctrineId,
    nextDecisionAtSec: 3.0,
    nextFormationAdaptAtSec: 6.5,
    flankSide: 1,
    lastActionNote: '阵列展开观测中',
  };
}

export function getDoctrineMeta(id: V2EnemyDoctrineId): EnemyDoctrineMeta {
  return V2_ENEMY_DOCTRINES.find((d) => d.id === id) ?? V2_ENEMY_DOCTRINES[0];
}

export interface AICommanderActions {
  moveTo?: { x: number; z: number };
  headingOrder?: number;
  switchFormation?: V2FormationType;
  note?: string;
}

/** 定期评估敌我态势并输出真实海军机动与变阵决策 */
export function evaluateEnemyAI(
  ai: AICommanderState,
  enemy: V2Fleet,
  player: V2Fleet,
  enemyCenter: { x: number; z: number },
  playerCenter: { x: number; z: number },
  elapsedSec: number,
  combatEnabled: boolean,
): AICommanderActions | null {
  if (elapsedSec < ai.nextDecisionAtSec) return null;
  ai.nextDecisionAtSec = elapsedSec + 3.2;

  const doc = getDoctrineMeta(ai.doctrineId);
  const dx = playerCenter.x - enemyCenter.x;
  const dz = playerCenter.z - enemyCenter.z;
  const dist = Math.hypot(dx, dz);
  const bearingToPlayer = Math.atan2(dz, dx);

  // 同步转向中不频繁改主意，保证海军机动完整舒展
  if (enemy.maneuverMode === 'simultaneous_turn') return null;

  const out: AICommanderActions = {};

  // 1. 阵型博弈：每隔 14s 按提督应变率切克制阵型或招牌阵型（不限制 reform，确保名将犀利变阵）
  if (combatEnabled && elapsedSec >= ai.nextFormationAdaptAtSec) {
    ai.nextFormationAdaptAtSec = elapsedSec + 14;
    const idealCounter = counterFormationAgainst(player.formation);
    const shouldCounter = ((Math.floor(elapsedSec) % 10) / 10) < doc.counterAdaptRate;
    const desiredForm: V2FormationType = enemy.morale < 42
      ? 'circle'
      : (shouldCounter ? idealCounter : doc.preferredFormation);
    if (desiredForm !== enemy.formation) {
      out.switchFormation = desiredForm;
      out.note = `${doc.admiralName} 变阵反制 → ${desiredForm}`;
    }
  }

  // 2. 机动与占位决策（按名将性格分化！）
  if (!combatEnabled) {
    if (Math.hypot(enemyCenter.x, enemyCenter.z) > 1200) {
      out.headingOrder = Math.atan2(-enemyCenter.z, -enemyCenter.x);
      out.note = `${doc.admiralName} 转向回巡中央空域`;
    }
    return Object.keys(out).length > 0 ? out : null;
  }

  // 交战态势机动
  const idealDist = doc.id === 'bucock' ? 470 : (doc.id === 'yang' ? 450 : (doc.id === 'mittermeier' ? 350 : 390));

  if (doc.flankTendency >= 0.75 && dist < 850) {
    // 疾风包抄型（米达麦亚）：主动向玩家侧翼大弧线绕切，抢占侧击与 T 字头！
    const playerRightX = -Math.sin(player.heading);
    const playerRightZ = Math.cos(player.heading);
    const targetX = playerCenter.x + playerRightX * ai.flankSide * 320 - Math.cos(player.heading) * 140;
    const targetZ = playerCenter.z + playerRightZ * ai.flankSide * 320 - Math.sin(player.heading) * 140;
    if (Math.hypot(targetX - enemyCenter.x, targetZ - enemyCenter.z) < 120) {
      ai.flankSide = ai.flankSide === 1 ? -1 : 1; // 绕完一侧切另一侧或穿插
    }
    out.moveTo = { x: targetX, z: targetZ };
    out.note = `${doc.admiralName} 率疾风舰队侧翼包抄`;
  } else if (dist > idealDist + 90) {
    // 接敌推进
    out.moveTo = {
      x: playerCenter.x - Math.cos(bearingToPlayer) * (idealDist * 0.75),
      z: playerCenter.z - Math.sin(bearingToPlayer) * (idealDist * 0.75),
    };
    out.note = `${doc.admiralName} 整队压进射程`;
  } else if (doc.id === 'yang' && dist < 340) {
    // 杨威利诡道：贴太近就主动斜拉脱离、诱导玩家追击露侧翼！
    const evadeAngle = wrapAngle(bearingToPlayer + Math.PI + ai.flankSide * 0.55);
    out.moveTo = {
      x: enemyCenter.x + Math.cos(evadeAngle) * 340,
      z: enemyCenter.z + Math.sin(evadeAngle) * 340,
    };
    out.note = `${doc.admiralName} 佯退拉扯阵线`;
  } else {
    // 维持火力交战朝向（若正面对敌偏角 > 55° 则调整航向抢横阵/侧舷）
    const hDiff = Math.abs(angleDiff(bearingToPlayer, enemy.heading));
    if (hDiff > 1.05) {
      out.headingOrder = bearingToPlayer;
      out.note = `${doc.admiralName} 同步转向重整炮门朝向`;
    }
  }

  if (out.note) ai.lastActionNote = out.note;
  return Object.keys(out).length > 0 ? out : null;
}
