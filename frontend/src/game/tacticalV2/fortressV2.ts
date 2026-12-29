/**
 * tacticalV2/fortressV2.ts — 银英超级要塞与特殊战略兵器系统（纯计算，零渲染依赖）
 *
 * 架构可扩展，面向战略大地图特殊节点：
 * - 'iserlohn'：伊谢尔伦要塞（直径 60km 级流体金属人造天体 + 主炮【雷神之锤】+ 浮游防卫炮塔 + 守备舰载机）
 * - （后续扩展位）'artemis_necklace'（海尼森·女神的首饰 12 卫星阵）、'geiersburg'（秃鹰之城·机动要塞主炮）
 *
 * 雷神之锤四段式演出与博弈闭环：
 * 1. cooldown：流体金属缓慢自愈，蓄能推进；
 * 2. telegraph（6.5s）：炮口流体金属张开、多层聚能环旋转，在战场投射 2200u×190u 致命红色射界走廊（可触发智能慢镜）；
 *    玩家需立即用 [W]紧急转向 + [A/D] 拉出射界，成功规避触发高额士气与气势奖励！
 * 3. firing（2.8s）：毁灭光束贯穿整条走廊，走廊内未规避战舰遭受持续巨幅蒸发；
 * 4. overheat（5.5s）：炮口散热裸露，此窗口内要塞承伤 ×1.60（攻略破甲黄金时机！）。
 */

import type { V2Faction, V2Fleet, V2LaserBeam, V2Explosion, V2ShieldImpact, V2Ship } from './types';
import { V2_SHIP_SPECS } from './types';
import { angleDiff, clamp, wrapAngle } from './navalPhysics';

export type V2FortressKind = 'iserlohn' | 'geiersburg' | 'artemis_necklace';

export interface V2FortressHitRipple {
  dirX: number;
  dirY: number;
  dirZ: number;
  hitAtSec: number;
  strength: number;
}

export type ThorHammerPhase = 'cooldown' | 'telegraph' | 'firing' | 'overheat' | 'disabled';

export interface V2FortressTurret {
  id: number;
  angleOffset: number;
  elevOffset: number;
  fireCooldown: number;
}

export interface V2FortressState {
  id: string;
  kind: V2FortressKind;
  name: string;
  faction: V2Faction;
  team: 1 | 2;
  x: number;
  y: number;
  z: number;
  /** 视觉与物理半径（165u 级巨构，约为 30u 旗舰的 5.5 倍） */
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  /** 流体金属表层完整度（0..1，受击波动，慢速自愈） */
  liquidMetalPulse: number;
  /** 最近一次被击中时间（用于流体金属自愈延迟与闪光） */
  lastHitAtSec: number;
  /** 最近 8 处球面精确受击波纹记录（用于伊谢尔伦/秃鹰之城液态金属同心波纹荡漾！） */
  recentHits: V2FortressHitRipple[];

  // ── 雷神之锤主炮状态机 ──
  weaponName: string;
  phase: ThorHammerPhase;
  phaseElapsedSec: number;
  phaseDurationSec: number;
  /** 本次主炮发射角度（指向目标舰队的射界中心线，弧度） */
  aimHeading: number;
  /** 光束最大射程与致命走廊半宽 */
  beamRange: number;
  beamHalfWidth: number;
  /** 累计开火次数与累计蒸发敌舰数 */
  shotsFired: number;
  shipsVaporized: number;
  /** 本轮齐射中是否命中过玩家主力（用于判定“完美规避雷神之锤！”） */
  hitPlayerMainThisShot: boolean;
  /** 伤害脉冲节流计时 */
  beamDamageTick: number;

  // ── 浮游防卫炮台群 ──
  turrets: V2FortressTurret[];
  /** 守备舰载机放飞冷却 */
  garrisonFighterCd: number;
  /** 仅女神的首饰：是否已触发「杨威利奇策 · 12 推进冰块同步撞击破阵」 */
  iceAssaultTriggered?: boolean;
  iceAssaultStartSec?: number;
}

export interface FortressStepEvent {
  kind: 'telegraph_start' | 'fire_start' | 'overheat_start' | 'evaded_thor' | 'destroyed';
  text: string;
  color: string;
  triggerSlowMo?: boolean;
}

export const THOR_FIRST_COOLDOWN_SEC = 14;
export const THOR_COOLDOWN_SEC = 32;
export const THOR_TELEGRAPH_SEC = 8.0;
export const THOR_FIRING_SEC = 2.8;
export const THOR_OVERHEAT_SEC = 5.5;
export const THOR_BEAM_RANGE = 2550;
export const THOR_BEAM_HALF_WIDTH = 108;

/** 创建伊谢尔伦要塞实例（默认置于东侧回廊要冲，由防守方驻守） */
export function createIserlohnFortress(opts: {
  x: number;
  z: number;
  team: 1 | 2;
  faction: V2Faction;
  maxHp?: number;
}): V2FortressState {
  const turrets: V2FortressTurret[] = [];
  for (let i = 0; i < 12; i++) {
    turrets.push({
      id: i + 1,
      angleOffset: (i / 12) * Math.PI * 2,
      elevOffset: (i % 3 - 1) * 48,
      fireCooldown: 0.6 + (i % 4) * 0.35,
    });
  }
  const maxHp = opts.maxHp ?? 68000;
  return {
    id: 'fortress_iserlohn',
    kind: 'iserlohn',
    name: '伊谢尔伦要塞',
    faction: opts.faction,
    team: opts.team,
    x: opts.x,
    y: 0,
    z: opts.z,
    radius: 280,
    hp: maxHp,
    maxHp,
    destroyed: false,
    liquidMetalPulse: 0,
    lastHitAtSec: -99,
    recentHits: [],
    weaponName: '雷神之锤',
    phase: 'cooldown',
    phaseElapsedSec: 0,
    phaseDurationSec: THOR_FIRST_COOLDOWN_SEC,
    aimHeading: opts.team === 2 ? Math.PI : 0,
    beamRange: THOR_BEAM_RANGE,
    beamHalfWidth: THOR_BEAM_HALF_WIDTH,
    shotsFired: 0,
    shipsVaporized: 0,
    hitPlayerMainThisShot: false,
    beamDamageTick: 0,
    turrets,
    garrisonFighterCd: 8,
  };
}

/** 判定某点 (px, pz) 是否落在雷神之锤射界走廊内 */
export function isPointInThorCorridor(
  fort: V2FortressState,
  px: number,
  pz: number,
  extraMargin = 0,
): boolean {
  const dx = px - fort.x;
  const dz = pz - fort.z;
  const ux = Math.cos(fort.aimHeading);
  const uz = Math.sin(fort.aimHeading);
  const along = dx * ux + dz * uz;
  if (along < fort.radius * 0.65 || along > fort.beamRange) return false;
  const perp = Math.abs(-dx * uz + dz * ux);
  return perp <= fort.beamHalfWidth + extraMargin;
}

/** 获取要塞当前炮口世界坐标（浮现在流体金属朝向目标的球面） */
export function getFortressMuzzlePos(fort: V2FortressState): { x: number; y: number; z: number } {
  return {
    x: fort.x + Math.cos(fort.aimHeading) * (fort.radius + 8),
    y: fort.y,
    z: fort.z + Math.sin(fort.aimHeading) * (fort.radius + 8),
  };
}

/** 创建银河帝国第二超级要塞「秃鹰之城（45km · 秃鹰之钩 100埃 740兆瓦超X光炮）」 */
export function createGeiersburgFortress(opts: {
  x: number;
  z: number;
  team: 1 | 2;
  faction: V2Faction;
  maxHp?: number;
}): V2FortressState {
  const turrets: V2FortressTurret[] = [];
  for (let i = 0; i < 10; i++) {
    turrets.push({
      id: i + 1,
      angleOffset: (i / 10) * Math.PI * 2,
      elevOffset: (i % 3 - 1) * 40,
      fireCooldown: 0.7 + (i % 4) * 0.32,
    });
  }
  const maxHp = opts.maxHp ?? 56000;
  return {
    id: 'fortress_geiersburg',
    kind: 'geiersburg',
    name: '秃鹰之城',
    faction: opts.faction,
    team: opts.team,
    x: opts.x,
    y: 0,
    z: opts.z,
    // 严格按原著比例（直径 45km vs 伊谢尔伦 60km ≈ 0.80）
    radius: 225,
    hp: maxHp,
    maxHp,
    destroyed: false,
    liquidMetalPulse: 0,
    lastHitAtSec: -99,
    recentHits: [],
    weaponName: '秃鹰之钩（超X光炮）',
    phase: 'cooldown',
    phaseElapsedSec: 0,
    phaseDurationSec: THOR_FIRST_COOLDOWN_SEC,
    aimHeading: opts.team === 2 ? Math.PI : 0,
    beamRange: 2380,
    beamHalfWidth: 96,
    shotsFired: 0,
    shipsVaporized: 0,
    hitPlayerMainThisShot: false,
    beamDamageTick: 0,
    turrets,
    garrisonFighterCd: 9,
  };
}

/** 创建海尼森首都轨道防线「女神的首饰（Artemis Necklace · 12 座流体镜面迎击卫星阵）」 */
export function createArtemisNecklaceFortress(opts: {
  x: number;
  z: number;
  team: 1 | 2;
  faction: V2Faction;
  maxHp?: number;
}): V2FortressState {
  const turrets: V2FortressTurret[] = [];
  for (let i = 0; i < 12; i++) {
    turrets.push({
      id: i + 1,
      angleOffset: (i / 12) * Math.PI * 2,
      elevOffset: Math.sin((i / 12) * Math.PI * 4) * 38,
      fireCooldown: 0.45 + (i % 4) * 0.28,
    });
  }
  const maxHp = opts.maxHp ?? 58000;
  return {
    id: 'fortress_artemis_necklace',
    kind: 'artemis_necklace',
    name: '海尼森 · 女神的首饰',
    faction: opts.faction,
    team: opts.team,
    x: opts.x,
    y: 0,
    z: opts.z,
    radius: 265,
    hp: maxHp,
    maxHp,
    destroyed: false,
    liquidMetalPulse: 0,
    lastHitAtSec: -99,
    recentHits: [],
    weaponName: '十二联交叉粒子光束网',
    phase: 'cooldown',
    phaseElapsedSec: 0,
    phaseDurationSec: THOR_FIRST_COOLDOWN_SEC,
    aimHeading: opts.team === 2 ? Math.PI : 0,
    beamRange: 2350,
    beamHalfWidth: 112,
    shotsFired: 0,
    shipsVaporized: 0,
    hitPlayerMainThisShot: false,
    beamDamageTick: 0,
    turrets,
    garrisonFighterCd: 7,
    iceAssaultTriggered: false,
  };
}

/** 对要塞施加伤害（散热窗口 overheat 期间弱点裸露承伤 ×1.6，同时精确记录球面受击点驱动液态金属波纹荡漾！） */
export function damageFortress(
  fort: V2FortressState,
  rawDamage: number,
  elapsedSec: number,
  hitWorldPos?: { x: number; y: number; z: number },
): { applied: number; destroyedNow: boolean } {
  if (fort.destroyed || rawDamage <= 0) return { applied: 0, destroyedNow: false };
  const baseMul = fort.phase === 'overheat' ? 1.6 : (fort.phase === 'telegraph' ? 1.15 : 0.85);
  // 女神的首饰配备准完全镜面流体装甲：非散热期对常规光束额外偏折 20%，鼓励抢抓散热窗或动用「杨威利冰块奇策」
  const mirrorMul = (fort.kind === 'artemis_necklace' && fort.phase !== 'overheat') ? 0.80 : 1.0;
  const applied = rawDamage * baseMul * mirrorMul;
  fort.hp = Math.max(0, fort.hp - applied);
  fort.lastHitAtSec = elapsedSec;
  fort.liquidMetalPulse = 1.0;

  if (hitWorldPos) {
    const dx = hitWorldPos.x - fort.x;
    const dy = hitWorldPos.y - fort.y;
    const dz = hitWorldPos.z - fort.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    // 节流防止同一帧大量激光把 8 个波纹槽全塞在同一个像素点
    const last = fort.recentHits[fort.recentHits.length - 1];
    const shouldPush = !last
      || (elapsedSec - last.hitAtSec) > 0.14
      || Math.hypot(dx / len - last.dirX, dy / len - last.dirY, dz / len - last.dirZ) > 0.16;
    if (shouldPush) {
      fort.recentHits.push({
        dirX: dx / len,
        dirY: dy / len,
        dirZ: dz / len,
        hitAtSec: elapsedSec,
        strength: clamp(0.65 + rawDamage / 240, 0.72, 1.35),
      });
      if (fort.recentHits.length > 8) fort.recentHits.shift();
    }
  }

  if (fort.hp <= 0) {
    fort.destroyed = true;
    fort.phase = 'disabled';
    fort.phaseElapsedSec = 0;
    return { applied, destroyedNow: true };
  }
  return { applied, destroyedNow: false };
}

/** 智能选择雷神之锤瞄准角：锁定敌方兵力最密集方向，并尽量避开己方友军主力 */
function pickThorAimHeading(
  fort: V2FortressState,
  fleets: readonly V2Fleet[],
  centers: Map<number, { x: number; y: number; z: number }>,
): number | null {
  const enemies = fleets.filter((f) => f.team !== fort.team && f.ships.some((s) => s.alive));
  if (enemies.length === 0) return null;

  const allies = fleets.filter((f) => f.team === fort.team && f.ships.some((s) => s.alive));
  let bestHeading: number | null = null;
  let bestScore = -Infinity;

  for (const ef of enemies) {
    const ec = centers.get(ef.id);
    if (!ec) continue;
    const dist = Math.hypot(ec.x - fort.x, ec.z - fort.z);
    if (dist > fort.beamRange || dist < fort.radius + 50) continue;

    // 预瞄 1.5s 提前量，让走直线不规避的舰队吃满
    const leadX = ec.x + Math.cos(ef.heading) * ef.cruiseSpeed * 1.5;
    const leadZ = ec.z + Math.sin(ef.heading) * ef.cruiseSpeed * 1.5;
    const hdg = Math.atan2(leadZ - fort.z, leadX - fort.x);

    // 限制在要塞主回廊半球射界内（防止向后打自家基地）
    const baseDir = fort.team === 2 ? Math.PI : 0;
    if (Math.abs(angleDiff(hdg, baseDir)) > Math.PI * 0.62) continue;

    let score = ef.ships.filter((s) => s.alive).length * 2.2;
    if (ef.id === 1 || ef.id === 2) score += 120; // 优先威慑敌军主力旗舰队

    // 检查是否穿过友军舰队中心（避免误伤）
    const ux = Math.cos(hdg);
    const uz = Math.sin(hdg);
    for (const af of allies) {
      const ac = centers.get(af.id);
      if (!ac) continue;
      const along = (ac.x - fort.x) * ux + (ac.z - fort.z) * uz;
      const perp = Math.abs(-(ac.x - fort.x) * uz + (ac.z - fort.z) * ux);
      if (along > fort.radius && along < dist && perp < fort.beamHalfWidth * 1.15) {
        score -= 180;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestHeading = hdg;
    }
  }

  return bestHeading;
}

/** 每帧推进伊谢尔伦要塞：流体金属自愈、雷神之锤状态机与毁灭光束、浮游防卫炮台反击 */
export function stepFortress(
  fort: V2FortressState,
  fleets: V2Fleet[],
  centers: Map<number, { x: number; y: number; z: number }>,
  lasers: V2LaserBeam[],
  explosions: V2Explosion[],
  nextFxId: () => number,
  elapsedSec: number,
  dt: number,
  combatEnabled: boolean,
  shieldImpacts?: V2ShieldImpact[],
): FortressStepEvent[] {
  const events: FortressStepEvent[] = [];
  if (fort.destroyed) return events;

  fort.liquidMetalPulse = Math.max(0, fort.liquidMetalPulse - dt * 1.8);

  // 1. 流体金属装甲自愈（未持续挨打 4s 后开始缓慢修补装甲）
  if (elapsedSec - fort.lastHitAtSec > 4.0 && fort.hp < fort.maxHp) {
    fort.hp = Math.min(fort.maxHp, fort.hp + fort.maxHp * 0.0045 * dt);
  }

  // 2. 防止任何舰船穿入要塞 165u 巨型球体内部（刚性球体排斥）
  const pushRadius = fort.radius + 26;
  for (const fl of fleets) {
    for (const s of fl.ships) {
      if (!s.alive) continue;
      const dx = s.x - fort.x;
      const dz = s.z - fort.z;
      const d = Math.hypot(dx, dz);
      if (d < pushRadius && d > 1e-3) {
        const push = (pushRadius - d) * 0.65;
        s.x += (dx / d) * push;
        s.z += (dz / d) * push;
      }
    }
  }

  if (!combatEnabled) return events;

  // 2.5 女神的首饰专属：杨威利推进冰块高速撞击破阵倒计时结算（11.4s 同步撞毁全 12 颗卫星！）
  if (
    fort.kind === 'artemis_necklace'
    && fort.iceAssaultTriggered
    && fort.iceAssaultStartSec !== undefined
    && elapsedSec - fort.iceAssaultStartSec >= 11.4
  ) {
    fort.hp = 0;
    fort.destroyed = true;
    fort.phase = 'disabled';
    fort.phaseElapsedSec = 0;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      explosions.push({
        id: nextFxId(),
        x: fort.x + Math.cos(ang) * fort.radius * 1.08,
        y: fort.y + Math.sin(ang * 2) * 32,
        z: fort.z + Math.sin(ang) * fort.radius * 1.08,
        color: i % 2 === 0 ? 0xbae6fd : 0xfef08a,
        age: 0,
        duration: 1.5,
        scale: 78,
      });
    }
    events.push({
      kind: 'destroyed',
      text: '🧊💥 杨威利奇策大成！12 块亚光速推进冰块同步贯通「女神的首饰」，海尼森卫星防线瞬间全灭！',
      color: '#38bdf8',
    });
    return events;
  }

  // 3. 主炮状态机
  fort.phaseElapsedSec += dt;

  if (fort.phase === 'cooldown') {
    if (fort.phaseElapsedSec >= fort.phaseDurationSec) {
      const aim = pickThorAimHeading(fort, fleets, centers);
      if (aim !== null) {
        fort.aimHeading = aim;
        fort.phase = 'telegraph';
        fort.phaseElapsedSec = 0;
        fort.phaseDurationSec = THOR_TELEGRAPH_SEC;
        fort.hitPlayerMainThisShot = false;
        events.push({
          kind: 'telegraph_start',
          text: fort.kind === 'artemis_necklace'
            ? `✦ 警报！【${fort.name}】12 颗浑天仪卫星虹膜同步锁定——「${fort.weaponName}」8.0s 后覆盖齐射！立刻转向撤出警戒走廊！`
            : fort.kind === 'geiersburg'
              ? `⚡ 警报！【${fort.name}】主炮装甲光圈解锁——「${fort.weaponName}」8.0s 后齐射！立刻全军转向 [W/A/D] 撤出红色走廊！`
              : `⚡ 警报！【${fort.name}】8 座浮游主炮塔浮出——「${fort.weaponName}」8.0s 后齐射！立刻全军转向 [W/A/D] 撤出红色走廊！`,
          color: '#ef4444',
          triggerSlowMo: fort.team === 2,
        });
      } else {
        // 暂无射界内目标，2s 后再扫描
        fort.phaseElapsedSec = fort.phaseDurationSec - 2.0;
      }
    }
  } else if (fort.phase === 'telegraph') {
    if (fort.phaseElapsedSec >= fort.phaseDurationSec) {
      fort.phase = 'firing';
      fort.phaseElapsedSec = 0;
      fort.phaseDurationSec = THOR_FIRING_SEC;
      fort.beamDamageTick = 0;
      fort.shotsFired += 1;

      const muz = getFortressMuzzlePos(fort);
      explosions.push({
        id: nextFxId(),
        x: muz.x, y: muz.y, z: muz.z,
        color: 0xfef08a, age: 0, duration: 1.2, scale: 85,
      });
      events.push({
        kind: 'fire_start',
        text: `💥 【${fort.weaponName}】全功率齐射！毁灭光束贯穿${fort.kind === 'artemis_necklace' ? '海尼森轨道防线' : (fort.kind === 'geiersburg' ? '秃鹰之城防线' : '伊谢尔伦回廊')}！`,
        color: '#f97316',
      });
    }
  } else if (fort.phase === 'firing') {
    fort.beamDamageTick += dt;
    if (fort.beamDamageTick >= 0.25) {
      fort.beamDamageTick = 0;
      // 对致命走廊内的敌方舰船施加毁灭性蒸发打击（含轻度友军避让：仅伤害非己方）
      for (const fl of fleets) {
        if (fl.team === fort.team) continue;
        let fleetHitCount = 0;
        for (const s of fl.ships) {
          if (!s.alive) continue;
          if (!isPointInThorCorridor(fort, s.x, s.z, 8)) continue;
          fleetHitCount++;
          // 普通舰 2~3 跳直接蒸发，旗舰也会重创（单跳 480~620 伤害）
          const dmg = s.isFlagship ? 340 : 540;
          s.hp -= dmg;
          if (s.hp <= 0) {
            s.alive = false;
            fort.shipsVaporized++;
            if (explosions.length < 72) {
              explosions.push({
                id: nextFxId(),
                x: s.x, y: s.y, z: s.z,
                color: 0xfef08a, age: 0, duration: 0.9, scale: s.isFlagship ? 44 : 18,
              });
            }
          }
        }
        if (fleetHitCount > 0) {
          fl.morale = Math.max(0, fl.morale - Math.min(9, fleetHitCount * 0.45));
          if (fl.id === 1) fort.hitPlayerMainThisShot = true;
        }
      }
    }

    if (fort.phaseElapsedSec >= fort.phaseDurationSec) {
      fort.phase = 'overheat';
      fort.phaseElapsedSec = 0;
      fort.phaseDurationSec = THOR_OVERHEAT_SEC;

      if (fort.team === 2 && !fort.hitPlayerMainThisShot) {
        events.push({
          kind: 'evaded_thor',
          text: `★ 完美机动规避【${fort.weaponName}】！全军士气 +15、气势 +25，趁炮口散热窗口(5.5s 承伤×1.6)猛攻要塞！`,
          color: '#4ade80',
        });
      } else {
        events.push({
          kind: 'overheat_start',
          text: `🔥 【${fort.weaponName}】进入炮口散热冷却（5.5s），要塞装甲薄弱、承伤 ×1.6！`,
          color: '#38bdf8',
        });
      }
    }
  } else if (fort.phase === 'overheat') {
    if (fort.phaseElapsedSec >= fort.phaseDurationSec) {
      fort.phase = 'cooldown';
      fort.phaseElapsedSec = 0;
      fort.phaseDurationSec = THOR_COOLDOWN_SEC;
    }
  }

  // 4. 浮游防御炮台群（820u 射程自动激光防卫近身敌舰）
  const enemyShips: V2Ship[] = [];
  for (const fl of fleets) {
    if (fl.team === fort.team) continue;
    for (const s of fl.ships) {
      if (!s.alive) continue;
      if (Math.hypot(s.x - fort.x, s.z - fort.z) <= 840) enemyShips.push(s);
    }
  }
  if (enemyShips.length > 0) {
    for (const t of fort.turrets) {
      t.fireCooldown -= dt;
      if (t.fireCooldown > 0) continue;
      t.fireCooldown = 1.65 + (t.id % 3) * 0.25;
      const ang = wrapAngle(t.angleOffset + elapsedSec * 0.14);
      const tx = fort.x + Math.cos(ang) * (fort.radius + 14);
      const ty = fort.y + t.elevOffset;
      const tz = fort.z + Math.sin(ang) * (fort.radius + 14);

      const tgt = enemyShips[(t.id * 5 + Math.floor(elapsedSec * 3)) % enemyShips.length];
      if (Math.hypot(tgt.x - tx, tgt.z - tz) > 760) continue;
      tgt.hp -= 58;
      if (tgt.hp <= 0) {
        tgt.alive = false;
        if (explosions.length < 72) {
          explosions.push({
            id: nextFxId(),
            x: tgt.x, y: tgt.y, z: tgt.z,
            color: 0x38bdf8, age: 0, duration: 0.75, scale: 14,
          });
        }
      }
      if (lasers.length < 340) {
        lasers.push({
          id: nextFxId(),
          faction: fort.faction,
          x0: tx, y0: ty, z0: tz,
          x1: tgt.x, y1: tgt.y, z1: tgt.z,
          age: 0, duration: 0.34, heavy: true,
        });
      }
      if (shieldImpacts && tgt.alive && shieldImpacts.length < 56) {
        const dx = tx - tgt.x;
        const dy = ty - tgt.y;
        const dz = tz - tgt.z;
        const dLen = Math.hypot(dx, dy, dz) || 1;
        shieldImpacts.push({
          id: nextFxId(),
          faction: tgt.faction,
          x: tgt.x, y: tgt.y, z: tgt.z,
          inX: dx / dLen, inY: dy / dLen, inZ: dz / dLen,
          shipLength: V2_SHIP_SPECS[tgt.classType].length,
          isFlagship: tgt.isFlagship,
          heavy: true,
          age: 0,
          duration: tgt.isFlagship ? 0.78 : 0.62,
        });
      }
    }
  }

  return events;
}

/** 雷神之锤倒计时/状态简要描述（供 HUD 要塞面板显示） */
export function getFortressPhaseHud(fort: V2FortressState): {
  label: string;
  remainSec: number;
  progress: number;
  urgent: boolean;
} {
  if (fort.destroyed || fort.phase === 'disabled') {
    return { label: '主炮已瘫痪', remainSec: 0, progress: 0, urgent: false };
  }
  const remain = Math.max(0, fort.phaseDurationSec - fort.phaseElapsedSec);
  const prog = clamp(fort.phaseElapsedSec / Math.max(0.1, fort.phaseDurationSec), 0, 1);
  if (fort.phase === 'telegraph') {
    return { label: `${fort.weaponName}锁定中！`, remainSec: remain, progress: prog, urgent: true };
  }
  if (fort.phase === 'firing') {
    return { label: '主炮轰击中！', remainSec: remain, progress: 1 - prog, urgent: true };
  }
  if (fort.phase === 'overheat') {
    return { label: '散热弱点(×1.6伤)', remainSec: remain, progress: 1 - prog, urgent: false };
  }
  return { label: '主炮充能中', remainSec: remain, progress: prog, urgent: false };
}
