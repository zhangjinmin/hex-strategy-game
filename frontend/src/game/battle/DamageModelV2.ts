/**
 * DamageModelV2.ts — 5 大显性核心伤害乘区模型（纯函数，零副作用）
 *
 * 取代 BattleScene.ts 旧的 13 个互相稀释且被 [0.30, 1.80] 压平的乘区：
 *   最终伤害 = 基础火力 × M_阵型 × M_朝向 × M_破防反制 × M_士气补给 × M_地形
 *
 * 关键修复与设计：
 * 1. 修复旧代码 `flankVulnMul` 正面受击也误触发的 Bug（仅在 side / rear 受击生效）。
 * 2. 正式消费 `FORMATIONS.attackMod` / `defenseMod`，并与五边形互克环合并为 `M_阵型`。
 * 3. 总倍率放宽至 [0.35, 2.80]，确保手操打出「克制 + 侧击 + 破防齐射」可直观打出 2.3x~2.8x 爆发。
 * 4. 输出最显著的战场飘字标签（如「破防! ×2.4」「背击 ×1.8」「阵型克制」），让机制完全透明。
 */

import { FORMATIONS, type FormationType } from '../../config/formations';

export type HitSide = 'front' | 'side' | 'rear';

export interface DamageV2Input {
  /** 单舰基础攻击力（含提督攻击加成与特技 attack_bonus） */
  baseAtk: number;
  /** 目标有效防御（含提督防御加成与特技 defense_bonus） */
  targetDef: number;
  /** 攻守双方阵型 */
  attackerFormation: FormationType | string;
  defenderFormation: FormationType | string;
  /** 命中受击面（正面/侧面/背面） */
  hitSide: HitSide;
  /** 攻方是否处于侧舷全炮门射界（60°~108°） */
  broadside: boolean;
  /** 目标是否处于「破防」（被前摇破招打断） */
  targetVulnerable: boolean;
  /** 攻方是否开启「全舰齐射」或「友军夹击」 */
  attackerSalvoOrFlankBoost: boolean;
  /** 攻方额外战术爆发倍率（如敌方未被打断的蓄力齐射 / 名将大招） */
  extraBurstMul?: number;
  /** 攻方士气 0..100 */
  attackerMorale: number;
  /** 攻方补给 0..100 */
  attackerSupply: number;
  /** 守方是否处于阵型崩溃 */
  defenderCollapsed: boolean;
  /** 守方是否处于变阵重组期 */
  defenderReforming?: boolean;
  /** 地形修正（星云 0.75 / 小行星 0.85 / 粒子云易伤 1.30 / 默认 1.0） */
  terrainMul?: number;
  /** 防空/护盾/减伤等外部最终承伤乘数（默认 1.0） */
  incomingMul?: number;
}

export interface DamageV2Breakdown {
  damage: number;
  totalMul: number;
  mFormation: number;
  mFacing: number;
  mCounter: number;
  mMoraleSupply: number;
  mTerrain: number;
  /** 给战场飘字/日志的显性主标签（null = 普通命中） */
  callout: string | null;
  /** 飘字颜色建议 */
  calloutColor: string;
}

export const V2_MIN_MUL = 0.35;
export const V2_MAX_MUL = 2.80;
export const V2_FORMATION_COUNTER_BONUS = 1.35;
export const V2_FORMATION_COUNTER_PENALTY = 0.70;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function computeDamageV2(input: DamageV2Input): DamageV2Breakdown {
  const atkCfg = FORMATIONS[input.attackerFormation as FormationType];
  const defCfg = FORMATIONS[input.defenderFormation as FormationType];

  // ── 1. M_阵型（五边形互克 + 阵型攻防特质，温和折算避免失控）──
  let counterMul = 1.0;
  let isCounter = false;
  if (atkCfg && defCfg) {
    if (atkCfg.counters === defCfg.id) {
      counterMul = V2_FORMATION_COUNTER_BONUS;
      isCounter = true;
    } else if (defCfg.counters === atkCfg.id) {
      counterMul = V2_FORMATION_COUNTER_PENALTY;
    }
  }
  const atkTrait = atkCfg ? (1 + (atkCfg.attackMod - 1) * 0.45) : 1.0;
  const defTrait = defCfg ? (1 + (defCfg.defenseMod - 1) * 0.45) : 1.0;
  const mFormation = clamp(counterMul * (atkTrait / Math.max(0.6, defTrait)), 0.62, 1.55);

  // ── 2. M_朝向（修复 Bug：flankVulnMul 仅在侧击/背击生效！）──
  let mFacing = 1.0;
  if (input.hitSide === 'side') {
    const flankVuln = defCfg ? defCfg.flankVulnMul : 1.0;
    mFacing = 1.30 * (0.75 + 0.25 * flankVuln);
  } else if (input.hitSide === 'rear') {
    const flankVuln = defCfg ? defCfg.flankVulnMul : 1.0;
    mFacing = 1.55 * (0.75 + 0.25 * flankVuln);
  }
  if (input.broadside) {
    mFacing *= 1.15;
  }
  mFacing = clamp(mFacing, 1.0, 1.85);

  // ── 3. M_破防反制（核心手操红利）──
  let mCounter = 1.0;
  if (input.targetVulnerable) mCounter *= 1.50;
  if (input.attackerSalvoOrFlankBoost) mCounter *= 1.35;
  if (input.extraBurstMul && input.extraBurstMul > 0) mCounter *= input.extraBurstMul;
  mCounter = clamp(mCounter, 0.5, 2.20);

  // ── 4. M_士气补给 ──
  const moraleNorm = clamp(input.attackerMorale / 100, 0, 1);
  let mMoraleSupply = moraleNorm >= 0.8 ? 1.15 : (0.65 + 0.45 * (moraleNorm / 0.8));
  if (input.attackerSupply <= 30) {
    mMoraleSupply *= 0.60;
  } else if (input.attackerSupply < 50) {
    mMoraleSupply *= 0.85;
  }
  if (input.defenderCollapsed) mMoraleSupply *= 1.35;
  else if (input.defenderReforming) mMoraleSupply *= 1.10;
  mMoraleSupply = clamp(mMoraleSupply, 0.45, 1.55);

  // ── 5. M_地形 ──
  const mTerrain = clamp(input.terrainMul ?? 1.0, 0.60, 1.40);

  // ── 汇总与显性飘字标签 ──
  const rawTotalMul = mFormation * mFacing * mCounter * mMoraleSupply * mTerrain;
  const totalMul = clamp(rawTotalMul, V2_MIN_MUL, V2_MAX_MUL);
  const incoming = clamp(input.incomingMul ?? 1.0, 0.05, 2.0);

  const baseDiff = Math.max(input.baseAtk * 0.22, input.baseAtk - input.targetDef * 0.45);
  const damage = Math.max(1, Math.round(baseDiff * totalMul * incoming));

  let callout: string | null = null;
  let calloutColor = '#f8fafc';
  if (input.targetVulnerable && totalMul >= 1.75) {
    callout = `破防! ×${totalMul.toFixed(1)}`;
    calloutColor = '#38bdf8';
  } else if (input.hitSide === 'rear' && totalMul >= 1.45) {
    callout = `背击 ×${totalMul.toFixed(1)}`;
    calloutColor = '#fb923c';
  } else if (input.hitSide === 'side' && totalMul >= 1.35) {
    callout = `侧击 ×${totalMul.toFixed(1)}`;
    calloutColor = '#fbbf24';
  } else if (input.defenderCollapsed && totalMul >= 1.35) {
    callout = `崩溃痛击 ×${totalMul.toFixed(1)}`;
    calloutColor = '#f43f5e';
  } else if (isCounter && totalMul >= 1.25) {
    callout = `克制 ×${totalMul.toFixed(1)}`;
    calloutColor = '#4ade80';
  } else if (totalMul >= 1.60) {
    callout = `暴击 ×${totalMul.toFixed(1)}`;
    calloutColor = '#facc15';
  }

  return {
    damage,
    totalMul,
    mFormation,
    mFacing,
    mCounter,
    mMoraleSupply,
    mTerrain,
    callout,
    calloutColor,
  };
}
