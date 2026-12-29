/**
 * formationStations.ts — 逐舰站位保持 & 换阵机动（战术运动 v2 的「舰级」唯一真源）
 *
 * ============================================================================
 * 设计要点（为什么不是旧的「追槽位 + 追赶预算 + morph 插值」）
 * ============================================================================
 * 旧实现里每艘船是一个 0.9px/帧、accel 0.28 的「小飞点」去追一个由舰队中心
 * 旋转出来的槽位；舰队一转向，外缘槽位摆速可达 4~6px/帧，船追不上就欠账，
 * 于是补了「残差自适应追赶预算」「紧凑转横向压缩」「槽位翻转」「3.5s morph 插值」
 * 一层又一层的补丁。结果是：换阵像一块布在融化，转弯像被甩出去的绳子 —— 轻飘飘。
 *
 * 新模型按**真实海军站位保持**来写：
 *   ① 槽位目标与槽位速度**解析给出**（不再有限差分噪声）：
 *        p_slot = C + R(heading)·offset
 *        v_slot = v_fleet + ω × r
 *   ② 舰只自己是一个有质量的点：速度向 (v_slot + 临界制动修正) 靠拢，
 *      受**本舰种**的站位加速度上限与绝对速度上限约束 —— 重舰慢、驱逐快；
 *   ③ 舰首跟随自身航迹（同样有角加速度/角速率上限），近静止时回舰队朝向。
 *      ⇒ 换阵时各舰是「各自转向、划出一段弧线驶向新站位」，而不是平移滑过去；
 *   ④ 换阵 = 各舰去自己的**新站位**（用最近分配 + 2-opt 交换，减少交叉穿越），
 *      不再做全局偏移插值；舰队转向时外翼舰按 v = ω·r 自然划弧。
 *
 * 舰队转向角速度上限（编队不散架的物理约束，由 fleetDrive 的 omegaCap 消费）：
 *   外翼相对速度 ω·r_outer ≤ FORMATION_WING_SWEEP（站位保持余量），
 *   与旧 4.4px/帧 的「追逐预算」不同，这个量级与舰种航速同阶（~0.5px/帧），
 *   所以大编队转向是「整队一起压弯」，不会出现外翼船飞来飞去。
 *
 * 单位约定：速度 px/帧 @dt=1，角度 rad，积分时统一乘 dt（与 fleetDrive 一致）。
 * 纯函数、零实例状态；台架可直接 require。
 */

import { kinematicsOf } from '../../config/shipKinematics';
import type { FormationCell } from '../../config/formationLayout';

// ══════════════════════════════════════════════════════════════════════
// A. 站位运动学上限（由舰种档案派生，单一真源 = shipKinematics）
// ══════════════════════════════════════════════════════════════════════

export interface StationLimits {
  /** 站位修正/换阵的线加速度上限（px/帧² @dt=1） */
  accel: number;
  /** 在岗站位修正余量（px/帧 @dt=1）：**相对槽速**的额外机动速度上限。
   *  速度帽 = |v_slot| + relMax —— 「跟随槽位自身的平移/转动」不占余量；
   *  否则舰队航速一高（提督机动加成）或一转弯，外翼船就永远被速度帽卡住而掉队。 */
  relMax: number;
  /** 换阵（脱离站位）时的相对机动余量（px/帧 @dt=1） */
  relTransit: number;
  /** 舰首/航迹转向角速率上限（rad/帧 @dt=1） */
  omegaMax: number;
  /** 舰首转向角加速度上限（rad/帧² @dt=1） */
  alphaMax: number;
}

export interface StationState {
  x: number;
  y: number;
  /** 速度矢量（px/帧 @dt=1） */
  vx: number;
  vy: number;
  /** 舰首朝向（rad） */
  heading: number;
  /** 舰首角速度（rad/帧 @dt=1） */
  omega: number;
}

export interface StationStepResult {
  state: StationState;
  /** 舰位到站位的距离（px） */
  dist: number;
  /** 本帧站位修正速度大小（px/帧 @dt=1，不含槽速前馈） */
  correctionSpeed: number;
  /** 本帧相对站位是否处于换阵/追赶（高速档）状态 */
  transit: boolean;
}

/** 到位死区（px）：距离小于它时不再施加修正项，期望速度 = 槽速前馈（防极限环微摆）。 */
export const STATION_DEADBAND_PX = 2.0;

/**
 * 编队转向的外翼摆速余量（px/帧 @dt=1）—— 相对舰队**实际巡航速**的倍数。
 * 外翼槽速 = v_fleet + ω·r_outer；ω ≤ (cruiseSpeed × 本系数 × turnMul) / r_outer。
 *
 * 物理含义：外翼船为了留在队形里要额外付出的相对速度（引擎/姿控余量）。
 * 取 1.6×巡航速：既不会像旧实现那样 20× 巡航速「甩尾发飘」，也不至于让大编队
 * 转身慢到不可玩；且随 cruiseSpeed 缩放 ⇒ 快舰队转弯角速度天然更高。
 * 转弯时船能否跟上不由硬速度帽卡（见 relMax：跟随槽速本身不占余量），
 * 而由这条摆速预算 + 船体加速度上限决定。
 */
export const FORMATION_WING_SWEEP_K = 1.35;
/** 最小外翼摆速余量（px/帧 @dt=1），给慢速编队（空母/补给混编）兜底。 */
export const FORMATION_WING_SWEEP_MIN = 0.28;

/**
 * 编队半宽约束下的转向角速度上限（rad/帧 @dt=1）。
 * @param cruiseSpeed 舰队当前巡航速度（px/帧；传**实际生效值** fleetBaseSpeed，
 *                    含提督机动加成/补给/士气等，不是裸 vMax）
 * @param turnMul     阵型 turnMul（formations.FORMATIONS[x].turnMul）
 * @param rOuter      最外站位到锚点的距离（px） = max_i hypot(cell_i) × spacing
 */
export function formationOmegaCap(cruiseSpeed: number, turnMul: number, rOuter: number): number {
  if (!(rOuter > 1)) return Infinity;
  const wingBudget = Math.max(FORMATION_WING_SWEEP_MIN, Math.max(0, cruiseSpeed) * FORMATION_WING_SWEEP_K);
  return (wingBudget * Math.max(0.1, turnMul)) / rOuter;
}

/** 换阵收尾半径（px）：进入该半径内一律按在岗模式处理（避免对着近距站位方向来回甩头）。 */
export const STATION_SETTLE_RADIUS_PX = 6;

/** 换阵期间舰体转舵速率倍率（相对舰种 omegaMax）：克制沉稳，避免无人机式急甩头。 */
export const STATION_TRANSIT_TURN_MUL = 1.15;

/** 常规换阵期间允许舰首相对舰队主朝向的最大偏航角（rad，约 ±24°）：
 *  大舰队变阵时保持舰首稳指敌阵，靠姿控侧推与主副引擎斜切滑步入位，消灭全队 180° 乱指。 */
export const STATION_MAX_TRANSIT_YAW = 0.42;

/** 超过该掉队距离（px）才允许舰首大角度转向追赶编队 */
export const STATION_STRAGGLER_DIST_PX = 180;

/** 在岗修正速度比例项（× accel，1/帧）：站位误差很小时修正速度按比例收敛，避免近距猛冲。
 *  与 accel 成比例 ⇒ 轻舰近距收敛快、重舰慢（保持舰种差异）。 */
export const STATION_CORRECTION_PROP_K = 2.0;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

const LIMIT_CACHE = new Map<string, StationLimits>();

/**
 * 由舰种档案派生站位运动学上限。
 *   · accel  ：舰种线加速度 ×40，钳在 [0.012, 0.09] px/帧²
 *              （战列 0.0168 / 巡洋 0.038 / 驱逐 0.087 —— 重舰挪窝慢、轻舰快）
 *   · relMax：在岗修正余量 = max(0.30, vMax×1.3) px/帧
 *              （战列 0.30 / 巡洋 0.44 / 驱逐 0.68 —— 相对槽速的额外机动速度）
 *   · relTransit：换阵余量 = max(0.55, vMax×4.0) px/帧
 *              （战列 0.88 / 巡洋 1.36 / 驱逐 2.08 —— 换阵/归位时的高速档）
 *   · omegaMax/alphaMax：直接用舰种档案（战列 12.6°/s，驱逐 81°/s）
 */
export function stationLimitsOf(classType: string | null | undefined): StationLimits {
  const key = String(classType ?? '');
  const hit = LIMIT_CACHE.get(key);
  if (hit) return hit;
  const k = kinematicsOf(classType);
  const lim: StationLimits = {
    accel: clamp(k.accel * 10, 0.004, 0.028),
    relMax: Math.max(0.18, k.vMax * 0.9),
    relTransit: Math.max(0.28, k.vMax * 1.45),
    omegaMax: Math.max(1e-5, k.omegaMax),
    alphaMax: Math.max(1e-7, k.alphaMax),
  };
  LIMIT_CACHE.set(key, lim);
  return lim;
}

// ══════════════════════════════════════════════════════════════════════
// B. 舰首姿态（临界制动律，不过冲、不振荡）
// ══════════════════════════════════════════════════════════════════════

function steerHeading(
  cur: number, omega: number, want: number,
  omegaMax: number, alphaMax: number, dt: number,
): { heading: number; omega: number } {
  const d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
  const brake = Math.sqrt(2 * alphaMax * 0.85 * Math.abs(d));
  const wantRate = Math.sign(d) * Math.min(omegaMax, brake);
  const dCap = alphaMax * dt;
  omega += clamp(wantRate - omega, -dCap, dCap);
  if (Math.abs(omega) > omegaMax) omega = Math.sign(omega) * omegaMax;
  if (Math.abs(d) <= omegaMax * dt) return { heading: want, omega: 0 };
  return { heading: Math.atan2(Math.sin(cur + omega * dt), Math.cos(cur + omega * dt)), omega };
}

// ══════════════════════════════════════════════════════════════════════
// C. 单舰站位积分
// ══════════════════════════════════════════════════════════════════════

/**
 * 单舰站位推进（纯函数）。
 *
 * @param state       舰只当前状态（位置/速度/舰首）
 * @param slotX/slotY 本帧站位世界坐标（= 质心 + 旋转后的阵型偏移）
 * @param slotVx/slotVy 站位速度（解析前馈：v_fleet + ω × r，px/帧 @dt=1）
 * @param fleetHeading 舰队朝向（近静止时舰首回落到它）
 * @param limits      本舰种站位上限
 * @param dt          帧时间倍率（与舰队位移同一 dt）
 * @param transit     是否换阵（远离站位 ⇒ 用 relTransit 高速档，舰首朝新站位）
 */
export function stepStation(
  state: StationState,
  slotX: number,
  slotY: number,
  slotVx: number,
  slotVy: number,
  fleetHeading: number,
  limits: StationLimits,
  dt: number,
  transit = false,
): StationStepResult {
  const step = Math.max(0, dt);
  const dist0 = Math.hypot(slotX - state.x, slotY - state.y);
  if (step <= 0) {
    return { state, dist: dist0, correctionSpeed: 0, transit };
  }
  let { x, y, vx, vy, heading, omega } = state;

  // ① 期望速度 = 槽速前馈 + 临界制动修正
  const ex = slotX - x;
  const ey = slotY - y;
  const toSlot = Math.atan2(ey, ex);
  let desVx = slotVx;
  let desVy = slotVy;
  let correctionSpeed = 0;
  let want = heading;
  const transitMode = transit && dist0 > STATION_SETTLE_RADIUS_PX;
  const omegaEff = limits.omegaMax * (transitMode ? STATION_TRANSIT_TURN_MUL : 1);
  if (dist0 > STATION_DEADBAND_PX) {
    const vBrake = Math.sqrt(2 * limits.accel * Math.max(0, dist0 - STATION_DEADBAND_PX)) * 0.9;
    // 近距按比例限速（误差几 px 时不要猛冲）：min(制动曲线, k·accel·d + 底噪)
    const vAllow = Math.min(vBrake, dist0 * limits.accel * STATION_CORRECTION_PROP_K + 0.015);
    if (transitMode) {
      const baseHdg = Number.isFinite(fleetHeading) ? fleetHeading : heading;
      const dToSlotFromFleet = Math.atan2(Math.sin(toSlot - baseHdg), Math.cos(toSlot - baseHdg));
      if (dist0 > STATION_STRAGGLER_DIST_PX) {
        // 极度掉队：允许转向新站位追赶（仍受沉稳 accel 与 relTransit 约束）
        const dAng = Math.atan2(Math.sin(toSlot - heading), Math.cos(toSlot - heading));
        const align = Math.max(0.20, 0.40 + 0.60 * Math.cos(dAng));
        correctionSpeed = Math.min(limits.relTransit, vAllow) * align;
        desVx += Math.cos(heading) * correctionSpeed;
        desVy += Math.sin(heading) * correctionSpeed;
        want = toSlot;
      } else {
        // 常规庄重变阵：舰首保持对敌（仅朝移动方向微偏 ≤ ±24°），以姿控侧推 + 主副引擎稳重滑步入位
        correctionSpeed = Math.min(limits.relTransit, vAllow);
        desVx += (ex / dist0) * correctionSpeed;
        desVy += (ey / dist0) * correctionSpeed;
        const yawOffset = clamp(dToSlotFromFleet * 0.35, -STATION_MAX_TRANSIT_YAW, STATION_MAX_TRANSIT_YAW);
        want = Math.atan2(Math.sin(baseHdg + yawOffset), Math.cos(baseHdg + yawOffset));
      }
    } else {
      // 在岗修正（小位移 RCS 站位保持）：沿误差方向直接修正，由 accel 上限平滑
      correctionSpeed = Math.min(limits.relMax, vAllow);
      desVx += (ex / dist0) * correctionSpeed;
      desVy += (ey / dist0) * correctionSpeed;
      want = Number.isFinite(fleetHeading) ? fleetHeading : heading;
    }
  } else {
    want = Number.isFinite(fleetHeading) ? fleetHeading : heading;
  }

  // ② 线加速度上限（速度矢量以 accel 为硬上限逼近期望速度）
  let dvx = desVx - vx;
  let dvy = desVy - vy;
  const dvMag = Math.hypot(dvx, dvy);
  const dvCap = limits.accel * step;
  if (dvMag > dvCap && dvMag > 1e-9) {
    const k = dvCap / dvMag;
    dvx *= k;
    dvy *= k;
  }
  vx += dvx;
  vy += dvy;

  // ③ 位置积分
  x += vx * step;
  y += vy * step;

  // ④ 舰首姿态：
  //   · 在岗/编队机动 ⇒ **舰首 = 舰队朝向**（刚体航行时全队姿态一致；舰队转向时各舰
  //     「一起转舵」，不是各自朝绕锚点的切向速度扭头 —— 后者在宽编队转向时会让
  //     后半队舰首甩向后方，读起来像在绕圈）。
  //   · 换阵/落后追赶（transit） ⇒ 舰首转向前方目标站位，主引擎沿舰首推进（见 ①）。
  const hs = steerHeading(heading, omega, want, omegaEff, limits.alphaMax * (transitMode ? STATION_TRANSIT_TURN_MUL : 1), step);
  heading = hs.heading;
  omega = hs.omega;

  return {
    state: { x, y, vx, vy, heading, omega },
    dist: Math.hypot(slotX - x, slotY - y),
    correctionSpeed,
    transit: transitMode,
  };
}

// ══════════════════════════════════════════════════════════════════════
// D. 换阵站位分配（最近分配 + 2-opt 交换，减少舰船交叉穿越）
// ══════════════════════════════════════════════════════════════════════

export interface StationUnitPoint {
  x: number;
  y: number;
}

/**
 * 把 n 艘舰分配到阵型的格位上（每舰一个互不重复的格位下标）。
 *
 * 目标：Σ |当前局部坐标 − 目标格位|² 最小 —— 换阵时各舰「就近入位」，
 * 大部分舰只在自己附近挪一小段，不会出现全队横穿中心换位（旧实现按槽号硬映射
 * 时楔形→横阵后半段整体对穿）。
 *
 * 算法：每舰取 K=12 个最近格位构造候选对 → 全局按代价升序贪心 →
 * 若干轮 2-opt（交换两舰格位若能降低总代价）→ 未安置者兜底分配。
 * 复杂度 O(n·K·log + n²·passes)，n ≤ 300 时 < 数毫秒（只在换阵时触发）。
 */
export function assignStations(
  units: readonly StationUnitPoint[],
  cells: readonly FormationCell[],
  spacing: number,
  fleetX: number,
  fleetY: number,
  heading: number,
): number[] {
  const n = units.length;
  const m = cells.length;
  const result = new Array<number>(n).fill(-1);
  if (n === 0 || m === 0) return result;

  const c = Math.cos(heading);
  const s = Math.sin(heading);
  const sp = Math.max(1e-6, spacing);
  const ux = new Array<number>(n);
  const uy = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const dx = units[i].x - fleetX;
    const dy = units[i].y - fleetY;
    ux[i] = (dx * c + dy * s) / sp;
    uy[i] = (-dx * s + dy * c) / sp;
  }

  // 代价 = 位移²  +  「掉头罚」：需要舰尾对新阵位（向后的分量）时加价，
  //   让分配倾向于「向前/侧向」的站位 —— 战舰换阵不该先集体掉头。
  const ASSIGN_BACK_PENALTY = 0.75;
  const cost = new Float64Array(n * m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const dx = cells[j][0] - ux[i];
      const dy = cells[j][1] - uy[i];
      const d2 = dx * dx + dy * dy;
      let back = 0;
      if (d2 > 1e-9) {
        const cosAhead = dx / Math.sqrt(d2);   // 舰队前方 = +gx
        if (cosAhead < 0) back = -cosAhead;
      }
      cost[i * m + j] = d2 * (1 + ASSIGN_BACK_PENALTY * back);
    }
  }

  // 每舰最多取 K 个最近格位进入候选（大舰队时避免 n·m 对排序）
  const K = Math.min(m, 12);
  const pairs: Array<{ c: number; i: number; j: number }> = [];
  for (let i = 0; i < n; i++) {
    let cand: number[];
    if (m <= K) {
      cand = Array.from({ length: m }, (_, j) => j);
    } else {
      cand = Array.from({ length: m }, (_, j) => j)
        .sort((a, b) => cost[i * m + a] - cost[i * m + b] || a - b)
        .slice(0, K);
    }
    for (const j of cand) pairs.push({ c: cost[i * m + j], i, j });
  }
  pairs.sort((a, b) => a.c - b.c || a.i - b.i || a.j - b.j);

  const usedCell = new Uint8Array(m);
  let assigned = 0;
  for (const p of pairs) {
    if (result[p.i] !== -1 || usedCell[p.j]) continue;
    result[p.i] = p.j;
    usedCell[p.j] = 1;
    assigned++;
    if (assigned === Math.min(n, m)) break;
  }
  // 兜底：候选被抢光的舰从全量格位里找最近空位
  if (assigned < n) {
    for (let i = 0; i < n; i++) {
      if (result[i] !== -1) continue;
      let bestJ = -1;
      let bestC = Infinity;
      for (let j = 0; j < m; j++) {
        if (!usedCell[j] && cost[i * m + j] < bestC) { bestC = cost[i * m + j]; bestJ = j; }
      }
      if (bestJ >= 0) { result[i] = bestJ; usedCell[bestJ] = 1; assigned++; }
    }
  }

  // 2-opt 局部改进（每轮为每舰找收益最大的交换对象；降低总平方距离）
  const MAX_PASSES = 16;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let improved = false;
    for (let i = 0; i < n; i++) {
      const ci = result[i];
      if (ci < 0) continue;
      let bestK = -1;
      let bestGain = 1e-9;
      for (let k = i + 1; k < n; k++) {
        const ck = result[k];
        if (ck < 0) continue;
        const cur = cost[i * m + ci] + cost[k * m + ck];
        const swp = cost[i * m + ck] + cost[k * m + ci];
        const gain = cur - swp;
        if (gain > bestGain) { bestGain = gain; bestK = k; }
      }
      if (bestK >= 0) {
        const ck = result[bestK];
        result[bestK] = ci;
        result[i] = ck;
        improved = true;
      }
    }
    if (!improved) break;
  }
  return result;
}

/**
 * 校验现有站位号是否合法且互不重复（0..n0-1 的整数）。
 * 任何一项不成立（分兵/合并/增援遗留）⇒ 调用方触发重新分配。
 */
export function stationsValid(slots: readonly unknown[], n0: number): boolean {
  const seen = new Set<number>();
  for (const s of slots) {
    if (typeof s !== 'number' || !Number.isInteger(s) || s < 0 || s >= n0) return false;
    if (seen.has(s)) return false;
    seen.add(s);
  }
  return true;
}
