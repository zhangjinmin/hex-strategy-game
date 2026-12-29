/**
 * tacticalV2/navalPhysics.ts — 纯海战单舰物理步进内核（零横移、真实转弯半径、沉稳压弯）
 *
 * 三条绝对物理铁律（数学强制，不可绕过）：
 *   1. 速度方向恒等于舰首方向：vx = cos(heading) * speed, vz = sin(heading) * speed，speed >= 0。
 *      => 从根本上杜绝任何横移飘动、原地倒飞、方块滑步！
 *   2. 转向由「角加速度 alphaMax + 最大舵角速率 omegaMax + 临界制动律」共同约束，
 *      转弯半径 R = speed / omega >= 数倍舰长，肉眼可见雄壮的宇宙海战弧线。
 *   3. 转向时自然赋予 3D 压弯侧倾（roll），垂直层位变化限制在温和俯仰角（±8°）内。
 */

import { V2_SHIP_SPECS, type V2Ship } from './types';

export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function angleDiff(target: number, current: number): number {
  return wrapAngle(target - current);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export interface NavalSteeringOrder {
  /** 期望航向（rad） */
  desiredHeading: number;
  /** 期望航速（u/s，必须 >= 0） */
  desiredSpeed: number;
  /** 期望垂直高度 Y（u） */
  desiredY: number;
  /** 可选：强制转向方向（+1 / -1），用于全舰同步 180° 反航防止半数左转半数右转 */
  forcedTurnDir?: 1 | -1 | 0;
  /** 可选：统一编队角速度上限（全舰同步转向时，快舰按重舰角速度同步压弯，队形绝不散架！） */
  syncOmegaCap?: number;
}

/**
 * 单舰海战物理单步推进（就地更新 ship 状态）
 */
export function stepNavalShip(ship: V2Ship, order: NavalSteeringOrder, dt: number): void {
  if (!ship.alive || dt <= 0) return;
  const spec = V2_SHIP_SPECS[ship.classType];

  // ── 1. 计算带符号的航向误差（支持同步转向强制定向，防止 180° 边界跳变）──
  let err = angleDiff(order.desiredHeading, ship.heading);
  if (order.forcedTurnDir && Math.abs(err) > 0.35) {
    // 沿 forcedTurnDir 走单侧圆弧（例如 180° 时统一顺时针或统一逆时针）
    if (order.forcedTurnDir > 0 && err < 0) err += Math.PI * 2;
    if (order.forcedTurnDir < 0 && err > 0) err -= Math.PI * 2;
  }

  // ── 2. 舵效与临界制动角速度（转舵起势沉稳、收舵无过冲抖动）──
  // 航速越高时略微增强流体/推进舵效，低速保留 0.45 姿控下限，高速满舵略收紧保持大半径感
  const spdRatio = clamp(ship.speed / Math.max(1, spec.vMax), 0, 1);
  const rudderEff = 0.55 + 0.45 * Math.sin(spdRatio * Math.PI * 0.65);
  const baseOmegaMax = spec.omegaMax * rudderEff;
  const omegaCap = order.syncOmegaCap != null
    ? Math.min(baseOmegaMax, Math.max(0.05, order.syncOmegaCap))
    : baseOmegaMax;

  const absErr = Math.abs(err);
  const brakeOmega = Math.sqrt(2 * spec.alphaMax * 0.85 * absErr);
  const wantOmega = Math.sign(err) * Math.min(omegaCap, brakeOmega);

  const dOmegaMax = spec.alphaMax * dt;
  const dOmega = clamp(wantOmega - ship.omega, -dOmegaMax, dOmegaMax);
  ship.omega = clamp(ship.omega + dOmega, -omegaCap, omegaCap);

  if (absErr <= Math.max(0.002, Math.abs(ship.omega) * dt * 1.1) && Math.abs(ship.omega) < spec.alphaMax * dt * 2.5) {
    ship.heading = wrapAngle(order.desiredHeading);
    ship.omega = 0;
  } else {
    ship.heading = wrapAngle(ship.heading + ship.omega * dt);
  }

  // ── 3. 前向推进速度（大角度打舵时自然略降速，受 accel/decel 严格约束，恒 >= 0）──
  const turnSlowdown = 0.72 + 0.28 * Math.cos(clamp(absErr, 0, Math.PI * 0.75));
  const targetSpd = clamp(order.desiredSpeed * turnSlowdown, 0, spec.vMax * 1.25);
  const dv = targetSpd - ship.speed;
  const rate = dv >= 0 ? spec.accel : spec.decel;
  const dvStep = clamp(dv, -rate * dt, rate * dt);
  ship.speed = Math.max(0, ship.speed + dvStep);

  // 引擎推力比（供 3D 尾焰强弱表现）
  const targetThrottle = clamp((ship.speed / spec.vMax) * 0.75 + (dv > 0.5 ? 0.35 : 0), 0.15, 1.0);
  ship.throttle += (targetThrottle - ship.throttle) * Math.min(1, dt * 4.5);

  // ── 4. 铁律位移积分：水平速度矢量 100% 沿舰首 heading 推进，绝无横向蟹行！──
  const stepDist = ship.speed * dt;
  ship.x += Math.cos(ship.heading) * stepDist;
  ship.z += Math.sin(ship.heading) * stepDist;

  // ── 5. 立体垂直层位缓步爬升/俯冲（最大俯仰角 ±8°，绝不垂直电梯升降）──
  const dy = order.desiredY - ship.y;
  const maxClimb = Math.max(2.0, ship.speed * 0.14) * dt;
  const actualDy = clamp(dy, -maxClimb, maxClimb);
  ship.y += actualDy;
  const targetPitch = stepDist > 0.01 ? clamp(Math.atan2(actualDy, stepDist), -0.14, 0.14) : 0;
  ship.pitch += (targetPitch - ship.pitch) * Math.min(1, dt * 3.5);

  // ── 6. 3D 压弯侧倾角（顺弯心沉稳倾侧，回正缓慢阻尼）──
  const turnFrac = omegaCap > 1e-4 ? clamp(ship.omega / spec.omegaMax, -1, 1) : 0;
  // 在 Three.js 右手系中，沿 +X 航行向右转（+omega，朝 +Z）时右舷下压
  const targetRoll = turnFrac * spec.maxBankRad;
  ship.roll += (targetRoll - ship.roll) * Math.min(1, dt * 3.0);

  // ── 7. 记录航迹点（每隔 10u 采一点，最多保留 28 点，肉眼直观检验每艘船的弧线）──
  ship.trailAccum += stepDist;
  if (ship.trailAccum >= 12) {
    ship.trailAccum = 0;
    ship.trail.push({ x: ship.x, y: ship.y, z: ship.z });
    if (ship.trail.length > 28) ship.trail.shift();
  }
}

/**
 * 编队巡航 / 变阵重排时的单舰导引律（纯海战「前瞻追击 + 速度差退位」模型）
 *
 * 绝不使用「掉头回开」来退位！
 *   - 槽位在前方：适当提速并温和压舵对准前瞻点；
 *   - 槽位在后方（例如原尖刀需要退居二线，或阵型收拢）：绝不掉头！而是保持舰队主航向、
 *     减速到低速让编队整体超车过去，同时微调侧向航向滑入新纵列！
 *   - 槽位在左右侧翼（例如楔形展开成横阵）：温和偏航 ≤ ±38°，拉出 S 形海军切线弧优雅入位！
 */
export function computeStationKeepingOrder(
  ship: V2Ship,
  slotWorld: { x: number; y: number; z: number },
  fleetHeading: number,
  fleetCruiseSpeed: number,
  isReforming: boolean,
): NavalSteeringOrder {
  const spec = V2_SHIP_SPECS[ship.classType];
  const dx = slotWorld.x - ship.x;
  const dz = slotWorld.z - ship.z;
  const ch = Math.cos(fleetHeading);
  const sh = Math.sin(fleetHeading);

  // 站位相对本舰的前向/右舷误差
  const errFwd = dx * ch + dz * sh;
  const errRight = -dx * sh + dz * ch;
  const dist = Math.hypot(errFwd, errRight);

  // ① 前向航速控制：用速度差实现纵向进退（绝不掉头倒车！）
  //    - 槽位在前方 60u：加力到 1.25× 编队巡航速追赶
  //    - 槽位在后方 60u：降至 0.42× 编队巡航速让编队自然前移把自己“落入”后排！
  const speedAdjust = clamp(errFwd * 0.24, -fleetCruiseSpeed * 0.58, fleetCruiseSpeed * 0.38);
  const desiredSpeed = clamp(fleetCruiseSpeed + speedAdjust, spec.vMin, spec.vMax * 1.18);

  // ② 航向控制（S 形海军切线切入，限制最大偏航角避免全队散乱掉头）
  //    - 用前瞻距离 lookahead 把侧向误差映射成温和偏航角 atan2(errRight, lookahead)
  //    - 若严重掉队在很后面（errFwd > 150u），允许更大偏航追队
  const lookahead = isReforming ? 75 : 95;
  const maxYawOff = errFwd > 150 ? 0.95 : (isReforming ? 0.68 : 0.46); // ~39° / ~26°
  const rawYaw = Math.atan2(errRight, lookahead);
  // 近距防抖死区：侧向误差 < 3u 时稳稳保持编队主航向
  const yawOff = Math.abs(errRight) < 2.5 && dist < 8 ? 0 : clamp(rawYaw, -maxYawOff, maxYawOff);
  const desiredHeading = wrapAngle(fleetHeading + yawOff);

  return {
    desiredHeading,
    desiredSpeed,
    desiredY: slotWorld.y,
  };
}
