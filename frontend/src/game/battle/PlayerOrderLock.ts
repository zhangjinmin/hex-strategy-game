/**
 * PlayerOrderLock.ts — 玩家主权锁 + 高频基础战术令 + 气势大招状态机（纯逻辑）
 *
 * 设计目标：
 * 1. 彻底解决「玩家战中变阵/下令被 AI 覆写」：玩家手动变阵后锁定 20s 主权，AI 状态机不得篡改。
 * 2. 提供 4 个高频低耗基础战术令（Q 齐射 / W 急转 / E 舰载机 / R 电子干扰）+ 气势槽（T 名将大招）。
 * 3. 保留一键「参谋长全自动托管」开关，应对碾压局/收尾阶段。
 */

import type { FormationType } from '../../config/formations';

export type TacticalOrderId = 'salvo' | 'hard_turn' | 'fighter_sortie' | 'ecm_burst';

export interface TacticalOrderSpec {
  id: TacticalOrderId;
  hotkey: string;
  name: string;
  shortDesc: string;
  cpCost: number;
  cooldownMs: number;
  durationMs: number;
}

export const TACTICAL_ORDER_SPECS: Readonly<Record<TacticalOrderId, TacticalOrderSpec>> = Object.freeze({
  salvo: {
    id: 'salvo',
    hotkey: 'Q',
    name: '全舰齐射',
    shortDesc: '5s 射速+50%/伤害+35%，可打断敌方纺锤突击',
    cpCost: 2,
    cooldownMs: 14000,
    durationMs: 5000,
  },
  hard_turn: {
    id: 'hard_turn',
    hotkey: 'W',
    name: '紧急转向',
    shortDesc: '4s 无视交战转向惩罚，转向×2.5且免侧翼暴露',
    cpCost: 1,
    cooldownMs: 12000,
    durationMs: 4000,
  },
  fighter_sortie: {
    id: 'fighter_sortie',
    hotkey: 'E',
    name: '舰载机出击',
    shortDesc: '立即放飞制空/突击波次，可拦截敌方舰载机总攻',
    cpCost: 2,
    cooldownMs: 18000,
    durationMs: 6000,
  },
  ecm_burst: {
    id: 'ecm_burst',
    hotkey: 'R',
    name: '电子干扰',
    shortDesc: '5s 扰乱敌锁定与蓄力齐射（敌齐射威力-45%）',
    cpCost: 2,
    cooldownMs: 20000,
    durationMs: 5000,
  },
});

export const FORMATION_LOCK_DURATION_MS = 20000;
export const FORMATION_MANUAL_COOLDOWN_MS = 8000;
export const MOMENTUM_MAX = 100;

export interface PlayerTacticalState {
  /** 玩家手动锁定的阵型；null 表示未锁定（由 AI 兜底） */
  lockedFormation: FormationType | null;
  /** 阵型主权锁到期时间（战斗时间戳 ms） */
  formationLockUntil: number;
  /** 上次手动变阵时间（用于 8s 轻冷却） */
  lastManualFormationAt: number;
  /** 是否开启「参谋长全自动托管」 */
  autoDelegate: boolean;
  /** 是否开启「智能战术减速（0.25x 子弹时间）」 */
  smartSlowMoEnabled: boolean;
  /** 高频基础战术令冷却截止时间戳 */
  orderCooldownUntil: Record<TacticalOrderId, number>;
  /** 高频基础战术令持续效果截止时间戳 */
  orderActiveUntil: Record<TacticalOrderId, number>;
  /** 气势值 0..100（手操破招/克制/侧击快速积攒） */
  momentum: number;
  /** 名将大招持续截止时间戳 */
  ultimateActiveUntil: number;
  /** 本场手操统计（供战后复盘与验收） */
  stats: {
    manualFormations: number;
    ordersCast: number;
    ultimatesCast: number;
    countersTriggered: number;
    peakDamageMul: number;
  };
}

export function createPlayerTacticalState(): PlayerTacticalState {
  return {
    lockedFormation: null,
    formationLockUntil: 0,
    lastManualFormationAt: -1e9,
    autoDelegate: false,
    smartSlowMoEnabled: true,
    orderCooldownUntil: { salvo: 0, hard_turn: 0, fighter_sortie: 0, ecm_burst: 0 },
    orderActiveUntil: { salvo: 0, hard_turn: 0, fighter_sortie: 0, ecm_burst: 0 },
    momentum: 25,
    ultimateActiveUntil: 0,
    stats: {
      manualFormations: 0,
      ordersCast: 0,
      ultimatesCast: 0,
      countersTriggered: 0,
      peakDamageMul: 1.0,
    },
  };
}

/** 查询当前是否处于玩家阵型主权锁定中 */
export function isFormationLocked(state: PlayerTacticalState, nowMs: number): boolean {
  if (state.autoDelegate) return false;
  return state.lockedFormation !== null && nowMs < state.formationLockUntil;
}

/** 玩家手动变阵（锁定 20s，附带 8s 轻冷却） */
export function requestManualFormation(
  state: PlayerTacticalState,
  formation: FormationType,
  nowMs: number,
  currentFormation?: FormationType | string,
): { ok: boolean; reason?: string; cooldownLeftMs?: number } {
  if (currentFormation === formation && isFormationLocked(state, nowMs)) {
    // 续期锁，不耗冷却
    state.formationLockUntil = nowMs + FORMATION_LOCK_DURATION_MS;
    return { ok: true };
  }
  const cdLeft = state.lastManualFormationAt + FORMATION_MANUAL_COOLDOWN_MS - nowMs;
  if (cdLeft > 0) {
    return { ok: false, reason: '变阵整备中', cooldownLeftMs: cdLeft };
  }
  state.autoDelegate = false;
  state.lockedFormation = formation;
  state.formationLockUntil = nowMs + FORMATION_LOCK_DURATION_MS;
  state.lastManualFormationAt = nowMs;
  state.stats.manualFormations += 1;
  return { ok: true };
}

/** 解除阵型锁定（交还参谋托管） */
export function releaseFormationLock(state: PlayerTacticalState): void {
  state.lockedFormation = null;
  state.formationLockUntil = 0;
}

/** 释放高频基础战术令 */
export function castTacticalOrder(
  state: PlayerTacticalState,
  orderId: TacticalOrderId,
  nowMs: number,
  currentCp: number,
): { ok: boolean; cpCost: number; reason?: string; cooldownLeftMs?: number } {
  const spec = TACTICAL_ORDER_SPECS[orderId];
  const cdLeft = (state.orderCooldownUntil[orderId] || 0) - nowMs;
  if (cdLeft > 0) {
    return { ok: false, cpCost: 0, reason: '冷却中', cooldownLeftMs: cdLeft };
  }
  if (currentCp < spec.cpCost) {
    return { ok: false, cpCost: 0, reason: `指挥点不足（需 ${spec.cpCost} CP）` };
  }
  state.autoDelegate = false;
  state.orderCooldownUntil[orderId] = nowMs + spec.cooldownMs;
  state.orderActiveUntil[orderId] = nowMs + spec.durationMs;
  state.stats.ordersCast += 1;
  return { ok: true, cpCost: spec.cpCost };
}

/** 查询某高频战术令当前是否激活 */
export function isOrderActive(state: PlayerTacticalState, orderId: TacticalOrderId, nowMs: number): boolean {
  return nowMs < (state.orderActiveUntil[orderId] || 0);
}

/** 增加气势值（自动托管模式下增速减半，鼓励手操） */
export function addMomentum(state: PlayerTacticalState, amount: number, fromManual = true): number {
  if (!(amount > 0)) return state.momentum;
  const eff = (state.autoDelegate && !fromManual) ? amount * 0.4 : amount;
  state.momentum = Math.min(MOMENTUM_MAX, state.momentum + eff);
  return state.momentum;
}

/** 释放气势名将大招（需满 100 气势） */
export function castMomentumUltimate(
  state: PlayerTacticalState,
  nowMs: number,
  durationMs = 10000,
): { ok: boolean; reason?: string } {
  if (state.momentum < MOMENTUM_MAX) {
    return { ok: false, reason: `气势不足（${Math.floor(state.momentum)}/${MOMENTUM_MAX}）` };
  }
  state.momentum = 0;
  state.ultimateActiveUntil = nowMs + durationMs;
  state.stats.ultimatesCast += 1;
  return { ok: true };
}

export function isUltimateActive(state: PlayerTacticalState, nowMs: number): boolean {
  return nowMs < state.ultimateActiveUntil;
}
