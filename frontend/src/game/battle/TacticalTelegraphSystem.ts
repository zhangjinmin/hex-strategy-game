/**
 * TacticalTelegraphSystem.ts — 敌方战术前摇与智能战术减速状态机（纯逻辑）
 *
 * 解决「平滑对射缺乏博弈窗口」的核心模块：
 * 1. 敌方舰队按冷却/距离/提督风格发动可见前摇（蓄力齐射 / 纺锤突击 / 舰载机总攻 / 侧翼包抄 / 后勤前出）。
 * 2. 预警期触发可选的智能战术减速（0.25x 子弹时间，最多持续 2.5s 实时时长，玩家按键立刻恢复）。
 * 3. 玩家使用对应反制手段（变阵克制 / 全舰齐射 / 紧急转向 / 舰载机拦截 / 电子干扰）可触发「破招！」，
 *    打断敌方动作并赋予敌方 5~6s「破防」易伤窗口 + 我方气势奖励。
 */

import type { FormationType } from '../../config/formations';
import type { TacticalOrderId } from './PlayerOrderLock';

export type TelegraphType =
  | 'charged_salvo'   // ① 蓄力齐射
  | 'spindle_charge'  // ② 纺锤突击
  | 'carrier_strike'  // ③ 舰载机总攻
  | 'flank_envelop'   // ④ 侧翼包抄
  | 'supply_push';    // ⑤ 后勤前出

export interface TelegraphSpec {
  type: TelegraphType;
  name: string;
  windupMs: number;
  counterHint: string;
  /** 哪些阵型可克制/减伤该前摇 */
  counterFormations: readonly FormationType[];
  /** 哪些高频战术令可直接破招 */
  counterOrders: readonly TacticalOrderId[];
  /** 破招成功给玩家的气势值 */
  counterMomentum: number;
  /** 破招成功给敌方的破防易伤时长（ms） */
  vulnerableMs: number;
  /** 未被反制时的爆发伤害倍率（挂在敌方短时执行窗） */
  unblockedDmgMul: number;
}

export const TELEGRAPH_SPECS: Readonly<Record<TelegraphType, TelegraphSpec>> = Object.freeze({
  charged_salvo: {
    type: 'charged_salvo',
    name: '蓄力齐射',
    windupMs: 3500,
    counterHint: '按 [R]电子干扰 或 [2]横阵/[4]圆阵 规避',
    counterFormations: ['line', 'circle'],
    counterOrders: ['ecm_burst'],
    counterMomentum: 20,
    vulnerableMs: 5000,
    unblockedDmgMul: 1.75,
  },
  spindle_charge: {
    type: 'spindle_charge',
    name: '纺锤突击',
    windupMs: 3000,
    counterHint: '按 [Q]全舰齐射 或 [5]方阵/[2]横阵 迎头痛击',
    counterFormations: ['square', 'line'],
    counterOrders: ['salvo'],
    counterMomentum: 22,
    vulnerableMs: 6000,
    unblockedDmgMul: 1.65,
  },
  carrier_strike: {
    type: 'carrier_strike',
    name: '舰载机总攻',
    windupMs: 3500,
    counterHint: '按 [E]舰载机出击 制空拦截',
    counterFormations: ['circle', 'square'],
    counterOrders: ['fighter_sortie'],
    counterMomentum: 18,
    vulnerableMs: 5000,
    unblockedDmgMul: 1.60,
  },
  flank_envelop: {
    type: 'flank_envelop',
    name: '侧翼包抄',
    windupMs: 4000,
    counterHint: '按 [W]紧急转向 对正舰首反抢 T 字头',
    counterFormations: ['circle', 'wedge'],
    counterOrders: ['hard_turn'],
    counterMomentum: 18,
    vulnerableMs: 5500,
    unblockedDmgMul: 1.55,
  },
  supply_push: {
    type: 'supply_push',
    name: '后勤抢修',
    windupMs: 4500,
    counterHint: '按 [Q]全舰齐射 或 [E]舰载机 集火斩链',
    counterFormations: ['wedge', 'spindle'],
    counterOrders: ['salvo', 'fighter_sortie'],
    counterMomentum: 25,
    vulnerableMs: 6000,
    unblockedDmgMul: 1.25,
  },
});

export interface ActiveTelegraph {
  id: string;
  fleetId: string;
  fleetName: string;
  type: TelegraphType;
  startedAt: number;
  executeAt: number;
  resolved: boolean;
  countered: boolean;
  counterReason?: string;
}

export interface TelegraphState {
  active: ActiveTelegraph | null;
  /** 全局前摇冷却截止时间（避免多支敌舰同时刷屏） */
  globalCooldownUntil: number;
  /** 各敌方舰队的破防易伤截止时间戳（fleetId -> untilMs） */
  vulnerableUntil: Record<string, number>;
  /** 各敌方舰队未被打断时的爆发窗口截止时间（fleetId -> { until, dmgMul }） */
  empoweredUntil: Record<string, { until: number; dmgMul: number }>;
  /** 智能战术减速截止的墙钟时间（ms，real-time Date.now()） */
  slowMoRealUntil: number;
  /** 是否处于智能战术减速中 */
  slowMoActive: boolean;
}

export const TELEGRAPH_GLOBAL_COOLDOWN_MS = 16000;
export const SMART_SLOWMO_FACTOR = 0.25;
export const SMART_SLOWMO_REAL_MS = 2500;

export function createTelegraphState(): TelegraphState {
  return {
    active: null,
    globalCooldownUntil: 8000, // 开局前 8 秒不突脸，让玩家先看态势
    vulnerableUntil: {},
    empoweredUntil: {},
    slowMoRealUntil: 0,
    slowMoActive: false,
  };
}

export interface EnemyTelegraphCandidate {
  fleetId: string;
  fleetName: string;
  distToPlayer: number;
  hasCarrier: boolean;
  hasSupplyShip: boolean;
  hpRatio: number;
  /** 提督攻击/机动偏好（0~1） */
  aggression: number;
}

/** 挑选并启动一个新的敌方战术前摇 */
export function tryStartTelegraph(
  state: TelegraphState,
  candidate: EnemyTelegraphCandidate,
  nowMs: number,
  realNowMs: number,
  smartSlowMoEnabled: boolean,
): ActiveTelegraph | null {
  if (state.active && !state.active.resolved) return null;
  if (nowMs < state.globalCooldownUntil) return null;
  if (candidate.distToPlayer > 980) return null;

  // 按态势与提督倾向选择最具戏剧性的前摇类型
  let type: TelegraphType = 'charged_salvo';
  if (candidate.hasSupplyShip && candidate.hpRatio < 0.72) {
    type = 'supply_push';
  } else if (candidate.hasCarrier && candidate.distToPlayer > 420 && ((Math.floor(nowMs / 1000) % 3) === 0)) {
    type = 'carrier_strike';
  } else if (candidate.distToPlayer < 480 && candidate.aggression >= 0.55) {
    type = 'spindle_charge';
  } else if (candidate.aggression >= 0.65 && ((Math.floor(nowMs / 1000) % 2) === 1)) {
    type = 'flank_envelop';
  } else {
    type = 'charged_salvo';
  }

  const spec = TELEGRAPH_SPECS[type];
  const tele: ActiveTelegraph = {
    id: `${candidate.fleetId}:${nowMs}`,
    fleetId: candidate.fleetId,
    fleetName: candidate.fleetName,
    type,
    startedAt: nowMs,
    executeAt: nowMs + spec.windupMs,
    resolved: false,
    countered: false,
  };
  state.active = tele;
  if (smartSlowMoEnabled) {
    state.slowMoActive = true;
    state.slowMoRealUntil = realNowMs + SMART_SLOWMO_REAL_MS;
  }
  return tele;
}

/** 玩家施放战术令或手动变阵时，检查是否命中当前前摇破招 */
export function checkTelegraphCounter(
  state: TelegraphState,
  nowMs: number,
  action: { kind: 'order'; orderId: TacticalOrderId } | { kind: 'formation'; formation: FormationType },
): { countered: boolean; spec?: TelegraphSpec; fleetId?: string; fleetName?: string; reason?: string } {
  const tele = state.active;
  if (!tele || tele.resolved) return { countered: false };
  const spec = TELEGRAPH_SPECS[tele.type];

  let hit = false;
  let reason = '';
  if (action.kind === 'order' && spec.counterOrders.includes(action.orderId)) {
    hit = true;
    reason = `战术令打断「${spec.name}」`;
  } else if (action.kind === 'formation' && spec.counterFormations.includes(action.formation)) {
    hit = true;
    reason = `克制变阵化解「${spec.name}」`;
  }

  if (!hit) return { countered: false };

  tele.resolved = true;
  tele.countered = true;
  tele.counterReason = reason;
  state.vulnerableUntil[tele.fleetId] = nowMs + spec.vulnerableMs;
  state.globalCooldownUntil = nowMs + TELEGRAPH_GLOBAL_COOLDOWN_MS;
  state.slowMoActive = false;
  state.slowMoRealUntil = 0;

  return {
    countered: true,
    spec,
    fleetId: tele.fleetId,
    fleetName: tele.fleetName,
    reason,
  };
}

/** 每帧推进前摇倒计时与智能战术减速 */
export function tickTelegraph(
  state: TelegraphState,
  nowMs: number,
  realNowMs: number,
): { executed?: { fleetId: string; fleetName: string; spec: TelegraphSpec }; speedMul: number } {
  if (state.slowMoActive && realNowMs >= state.slowMoRealUntil) {
    state.slowMoActive = false;
  }

  const tele = state.active;
  if (tele && !tele.resolved && nowMs >= tele.executeAt) {
    const spec = TELEGRAPH_SPECS[tele.type];
    tele.resolved = true;
    tele.countered = false;
    state.empoweredUntil[tele.fleetId] = { until: nowMs + 4500, dmgMul: spec.unblockedDmgMul };
    state.globalCooldownUntil = nowMs + TELEGRAPH_GLOBAL_COOLDOWN_MS;
    state.slowMoActive = false;
    return {
      executed: { fleetId: tele.fleetId, fleetName: tele.fleetName, spec },
      speedMul: 1.0,
    };
  }

  return {
    speedMul: state.slowMoActive ? SMART_SLOWMO_FACTOR : 1.0,
  };
}

/** 玩家按下任意操作键时提前结束智能战术减速，保持节奏流畅 */
export function dismissSlowMo(state: TelegraphState): void {
  state.slowMoActive = false;
  state.slowMoRealUntil = 0;
}

export function isFleetVulnerable(state: TelegraphState, fleetId: string, nowMs: number): boolean {
  return nowMs < (state.vulnerableUntil[fleetId] || 0);
}

export function getEmpoweredDmgMul(state: TelegraphState, fleetId: string, nowMs: number): number {
  const entry = state.empoweredUntil[fleetId];
  if (!entry || nowMs >= entry.until) return 1.0;
  return entry.dmgMul;
}
