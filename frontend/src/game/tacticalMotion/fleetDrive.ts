/**
 * fleetDrive.ts — 舰队刚体驱动（战术运动 v2 的「舰队级」唯一真源）
 *
 * ============================================================================
 * 为什么重写（取代 v14~v108 在 BattleScene.update 里的补丁链）
 * ============================================================================
 * 旧管线把舰队运动拆成四个互相耦合的量：
 *   fAngle（目标/火控）→ facingSmooth（舰首）→ formFacing（阵面）→ 位移方向，
 * 再加上 brake/turn/reform 相位机、紧凑转横向压缩、morph 插值、槽位追赶……
 * 实机观感 = 「先停车 8 秒 → 原地快转 → 阵型绕中心转 14 秒 → 舰船飘回槽位」，
 * 既不像战舰，又处处轻飘。
 *
 * 新管线的第一性原理只有三条：
 *   ① 舰队是一艘有质量的「大船」：速度、角速度都有**上限与加速度上限**；
 *   ② 主引擎沿舰首推进（速度矢量 = 舰首方向 × 标量速度），大角度转向时
 *      推进效率按航向对齐度连续衰减 —— 自动得到「重舰转弯先减速、转过来再加速」
 *      的连续弧线，不再存在离散的「停车相位」；
 *   ③ 姿态由**角速度积分 + 临界制动律**给出（不出过冲、不振荡），
 *      角速度上限同时受舰种（omegaMax）与编队半宽（omegaCap）约束。
 *
 * 量纲约定（与 BattleScene 全文件一致）：
 *   · 速度/角速度：px/帧、rad/帧（@ dt = 1），积分时统一乘 dt；
 *   · x/y/heading 直接写回 fleet。
 * 纯函数、零依赖、零实例状态（状态由调用方持有），可直接被台架 require。
 */

export interface DriveProfile {
  /** 巡航速度上限（px/帧 @dt=1） */
  vMax: number;
  /** 线加速度上限（px/帧² @dt=1） */
  accel: number;
  /** 满转角速度上限（rad/帧 @dt=1，自由空间） */
  omegaMax: number;
  /** 角加速度上限（rad/帧² @dt=1） */
  alphaMax: number;
}

export interface DriveState {
  x: number;
  y: number;
  /** 舰首朝向（rad） */
  heading: number;
  /** 沿舰首的标量速度（px/帧 @dt=1；负值 = 倒退/拖刀） */
  speed: number;
  /** 当前角速度（rad/帧 @dt=1） */
  omega: number;
  /** 宇宙惯性真实速度矢量（px/帧 @dt=1；可选以向后兼容，转向时保留动量弧线） */
  vx?: number;
  vy?: number;
}

export interface DriveInput {
  /** 期望舰首朝向（rad）；null = 保持当前朝向并阻尼角速度 */
  desiredHeading: number | null;
  /**
   * 期望巡航速度（px/帧 @dt=1，带正负号）：
   *   · > 0：沿舰首前进
   *   · < 0 且 reverseAllowed：保持舰首朝向「倒车」（拖刀/倒退脱离）
   * 场景层已把补给/士气/撤退/指挥点/地形倍率折进本值，引擎只负责动力学。
   */
  cruiseSpeed: number;
  /** 是否允许负速度（倒退推进） */
  reverseAllowed?: boolean;
  /** 距目的地距离（px）：用于 Arrive 制动上限 √(2·a·d)；null = 不限制 */
  arriveDist?: number | null;
  /** 附加角速度上限（rad/帧 @dt=1）：编队半宽约束等 */
  omegaCap?: number;
  /** 外力平移扰动（px/帧 @dt=1，场景层已限幅；如友/敌舰队排斥） */
  driftX?: number;
  driftY?: number;
}

export interface DriveOutput {
  state: DriveState;
  /** 转向负荷 0..1（|omega| / omegaMax） */
  turnLoad: number;
  /** 本帧转向前的航向误差（绝对值，rad） */
  headingError: number;
  /** 是否在倒车推进 */
  backing: boolean;
}

/**
 * 大角度转向时的速度保留下限。
 * 航向对齐因子 = max(FLOOR, 0.35 + 0.65·cos(Δh))：
 *   · Δh = 0°   → 1.00（直航全速）
 *   · Δh = 30°  → 0.91（轻微修正不掉速）
 *   · Δh = 60°  → 0.675
 *   · Δh = 90°  → 0.35（急转明显掉速，但仍在前冲 —— 不会「先停车再转」）
 *   · Δh = 180° → 0.15（近乎原地回转，同时保留一点点前冲 ⇒ 不会绕目标画大圈）
 * 这个连续因子就是「转向靠减速/划弧完成」的物理来源，取代旧的 brake/turn/reform 三相位。
 */
export const DRIVE_ALIGN_FLOOR = 0.15;
export const DRIVE_ALIGN_MID = 0.35;

/** 高速舵效衰减（与 shipKinematics.SPEED_STEER_PENALTY 同口径）：满速时转角速率上限 ×(1−0.45)。 */
export const DRIVE_STEER_SPEED_PENALTY = 0.45;

/** 临界制动安全系数（与 combatControl/bench 既有口径一致） */
export const DRIVE_BRAKE_SAFETY = 0.85;

/** 把角度归一到 (−π, π] */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** 航向误差的绝对角距（rad） */
export function headingGap(a: number, b: number): number {
  return Math.abs(wrapAngle(a - b));
}

/** 航向对齐因子（见 DRIVE_ALIGN_FLOOR 注释）：连续、无相位跳变。 */
export function thrustAlignFactor(headingError: number): number {
  const c = Math.cos(headingError);
  return Math.max(DRIVE_ALIGN_FLOOR, DRIVE_ALIGN_MID + (1 - DRIVE_ALIGN_MID) * c);
}

/**
 * 单步积分（纯函数）。
 *
 * 顺序（即物理因果，不可交换）：
 *   ① 速度目标：巡航速度 × 航向对齐因子，再受 Arrive 制动上限 √(2·a·d) 夹逼；
 *   ② 线速度：以 accel 为硬上限逼近目标速度（起步/刹车/换档同一预算）；
 *   ③ 角速度：临界制动律 + 角加速度上限 + 硬钳 omegaCap（含高速舵效 + 编队半宽约束）；
 *   ④ 位置：沿舰首方向位移（速度方向永远 = 舰首；倒退时为舰尾方向）+ 外力漂移。
 */
export function stepFleetDrive(
  state: DriveState,
  input: DriveInput,
  profile: DriveProfile,
  dt: number,
): DriveOutput {
  const step = Math.max(0, dt);
  if (step <= 0) {
    return { state, turnLoad: 0, headingError: 0, backing: false };
  }
  const vMax = Math.max(1e-6, profile.vMax);
  const accel = Math.max(1e-9, profile.accel);
  const alpha = Math.max(1e-9, profile.alphaMax);
  const omegaMax = Math.max(1e-9, profile.omegaMax);

  let { x, y, heading, speed, omega } = state;

  const errSigned = input.desiredHeading == null ? 0 : wrapAngle(input.desiredHeading - heading);
  const headingError = Math.abs(errSigned);
  const backing = !!(input.reverseAllowed && input.cruiseSpeed < 0 && input.desiredHeading != null);

  // ── ① 速度目标 ──
  let targetSpeed = input.cruiseSpeed;
  if (!backing && targetSpeed > 0 && input.desiredHeading != null) {
    targetSpeed *= thrustAlignFactor(headingError);
  }
  if (input.arriveDist != null && input.arriveDist >= 0) {
    const vAllow = Math.sqrt(2 * accel * Math.max(0, input.arriveDist)) * DRIVE_BRAKE_SAFETY;
    if (Math.abs(targetSpeed) > vAllow) {
      targetSpeed = Math.sign(targetSpeed) * vAllow;
    }
  }

  // ── ② 线速度：硬加速度上限 ──
  const dv = targetSpeed - speed;
  const dvCap = accel * step;
  if (Math.abs(dv) <= dvCap) speed = targetSpeed;
  else speed += Math.sign(dv) * dvCap;

  // ── ③ 角速度：临界制动律（到位可停住、不过冲）──
  if (input.desiredHeading != null) {
    const speedRatio = Math.min(1, Math.abs(speed) / vMax);
    const omegaBase = omegaMax * (1 - DRIVE_STEER_SPEED_PENALTY * speedRatio);
    const cap = Math.max(1e-6, Math.min(omegaBase, input.omegaCap ?? Infinity));
    const brake = Math.sqrt(2 * alpha * DRIVE_BRAKE_SAFETY * headingError);
    const want = Math.sign(errSigned) * Math.min(cap, brake);
    const dOmegaCap = alpha * step;
    omega += Math.max(-dOmegaCap, Math.min(dOmegaCap, want - omega));
    if (Math.abs(omega) > cap) omega = Math.sign(omega) * cap;
    if (headingError <= cap * step) {
      heading = input.desiredHeading;
      omega = 0;
    } else {
      heading = wrapAngle(heading + omega * step);
    }
  } else {
    // 无转向意图：角速度阻尼到 0（不改变朝向）
    const dOmegaCap = alpha * step;
    omega += Math.max(-dOmegaCap, Math.min(dOmegaCap, -omega));
    if (Math.abs(omega) < 1e-9) omega = 0;
    heading = wrapAngle(heading + omega * step);
  }

  // ── ④ 宇宙动量惯性位置积分（主引擎沿舰首施推，真实速度矢量带质量惯性缓慢掰弯）──
  const prevVx = typeof state.vx === 'number' && Number.isFinite(state.vx)
    ? state.vx
    : Math.cos(state.heading) * state.speed;
  const prevVy = typeof state.vy === 'number' && Number.isFinite(state.vy)
    ? state.vy
    : Math.sin(state.heading) * state.speed;
  const thrustVx = Math.cos(heading) * speed;
  const thrustVy = Math.sin(heading) * speed;
  // 横向惯性阻尼与舰种加速度挂钩：重舰（accel 小）惯性更重、压弯弧线更沉稳，轻舰响应更快
  const vecBlend = Math.min(1, Math.max(0.035, accel * 36) * step);
  const vx = prevVx + (thrustVx - prevVx) * vecBlend;
  const vy = prevVy + (thrustVy - prevVy) * vecBlend;
  x += (vx + (input.driftX || 0)) * step;
  y += (vy + (input.driftY || 0)) * step;

  return {
    state: { x, y, heading, speed, omega, vx, vy },
    turnLoad: Math.abs(omega) / omegaMax,
    headingError,
    backing,
  };
}

/**
 * 给定当前速度与角速度，外推 `frames` 帧后的位置与航向（用于 AI 前置量/联动）。
 * 仅供确定性强度的轻量预测：假定速度与角速度不变。
 */
export function extrapolateDrive(state: DriveState, frames: number): { x: number; y: number; heading: number } {
  const h = state.heading + state.omega * frames;
  const d = state.speed * frames;
  // 恒定 ω 的圆弧近似：取起止中点朝向（足够小角度时误差 O(ω²)）
  const mid = state.heading + state.omega * frames * 0.5;
  return {
    x: state.x + Math.cos(mid) * d,
    y: state.y + Math.sin(mid) * d,
    heading: wrapAngle(h),
  };
}
