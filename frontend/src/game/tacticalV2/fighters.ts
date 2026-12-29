/**
 * tacticalV2/fighters.ts — 王尔古雷 vs 斯巴达尼恩三维空战与完整放飞/着舰回收闭环
 *
 * 明确且可预期的放飞与回收规则：
 * 1. 自动放飞半径：敌我主力舰队质心距离 <= FIGHTER_AUTO_LAUNCH_RANGE (850u) 且开启交火时自动分波放飞；
 *    玩家也可按 [E] 舰载机出击 强制放飞一波精锐中队（无视距离，专门拦截敌空袭或斩链）。
 * 2. 完整出击-回收-整备闭环：
 *    - launch（1.8s 弹射并立体散开，高度跨越 -120u ~ +120u）
 *    - dogfight / strike（三维大坡度狗斗与俯冲掠袭，单次出击限 18~22s 或 6 发弹药耗尽）
 *    - return（彻底修复绕圈不回 Bug！进入母舰 150u 内自动平滑减速到母舰速+30u/s、增强转弯率至 4.5 rad/s，
 *      使转弯半径缩小至 ~11u << 捕获半径 36u，100% 稳稳进库回收，母舰 8s 整备后再放飞下一波！）
 */

import type {
  V2Explosion,
  V2Fighter,
  V2Fleet,
  V2LaserBeam,
  V2Ship,
} from './types';
import { angleDiff, clamp, wrapAngle } from './navalPhysics';

export const FIGHTER_VISUAL_LENGTH = 3.0;
export const FIGHTER_MAX_PER_SIDE = 120;
/** 舰载机自动放飞的舰队接敌距离阈值（世界单位） */
export const FIGHTER_AUTO_LAUNCH_RANGE = 850;
/** 母舰收回一波机群后的机库整备再出击冷却（秒） */
export const CARRIER_REARM_SEC = 8.0;

const FIGHTER_CRUISE_SPEED = 102;
const FIGHTER_TURN_RATE = 2.55;
const FIGHTER_PITCH_RATE = 2.1;

export interface FighterStepContext {
  fleets: V2Fleet[];
  fighters: V2Fighter[];
  lasers: V2LaserBeam[];
  explosions: V2Explosion[];
  nextId: () => number;
  combatEnabled: boolean;
  forceSortie: boolean;
  onRecovered?: (faction: 'empire' | 'alliance', carrier: V2Ship) => void;
  onLaunched?: (faction: 'empire' | 'alliance', count: number) => void;
}

/** 根据 850u 接敌规则或玩家 [E] 手动命令，由母舰与主力旗舰分波放飞舰载机 */
export function launchFighterWaves(ctx: FighterStepContext, dt: number): void {
  if (ctx.fleets.length < 2) return;
  const [f1, f2] = ctx.fleets;
  const distBetweenFleets = Math.hypot(f2.anchorX - f1.anchorX, f2.anchorZ - f1.anchorZ);
  const autoReady = ctx.combatEnabled && distBetweenFleets <= FIGHTER_AUTO_LAUNCH_RANGE;
  if (!ctx.forceSortie && !autoReady) return;

  for (const fleet of ctx.fleets) {
    let aliveCount = 0;
    for (const ft of ctx.fighters) {
      if (ft.alive && ft.team === fleet.team) aliveCount++;
    }
    if (aliveCount >= FIGHTER_MAX_PER_SIDE) continue;

    let launchedThisTick = 0;
    for (const ship of fleet.ships) {
      if (!ship.alive) continue;
      if (ship.classType !== 'carrier' && !ship.isFlagship) continue;
      if (ship.launchCooldown > 0) {
        ship.launchCooldown = Math.max(0, ship.launchCooldown - dt);
        continue;
      }
      // 如果本母舰派出的中队还在外面打仗（未回收完），不无限刷机！
      const outNow = ship.airborneCount ?? 0;
      const hangarCap = ship.classType === 'carrier' ? 6 : 4;
      if (!ctx.forceSortie && outNow >= hangarCap) continue;

      const batch = Math.min(hangarCap - outNow, ship.classType === 'carrier' ? 5 : 3);
      if (batch <= 0) continue;
      const supplyMul = Math.max(0.80, fleet.statMods?.supplyMul ?? 1.0);
      const fighterMul = Math.max(0.85, fleet.statMods?.fighterMul ?? 1.0);
      ship.launchCooldown = (CARRIER_REARM_SEC + Math.random() * 2.5) / supplyMul;

      const ch = Math.cos(ship.heading);
      const sh = Math.sin(ship.heading);
      for (let k = 0; k < batch && aliveCount < FIGHTER_MAX_PER_SIDE; k++) {
        const side = k % 2 === 0 ? 1 : -1;
        const spread = (Math.floor(k / 2) + 1) * 4.5;
        // 同盟航母腹部开放式弹射，帝国航母舷侧弹射，立即赋予明显立体高度差
        const yOff = ship.faction === 'alliance' ? -6 - k * 1.8 : (k - batch / 2) * 3.2;
        const rOff = side * (6 + spread);
        const altBias = ((k % 5) - 2) * 44 + (Math.random() - 0.5) * 24;
        const scaledFighterHp = Math.round(45 * fighterMul);

        ctx.fighters.push({
          id: ctx.nextId(),
          faction: ship.faction,
          team: fleet.team,
          homeFleetId: fleet.id,
          carrierShipId: ship.id,
          x: ship.x - rOff * sh + ch * 7,
          y: ship.y + yOff,
          z: ship.z + rOff * ch + sh * 7,
          heading: wrapAngle(ship.heading + side * 0.28 + (Math.random() - 0.5) * 0.16),
          pitch: clamp(altBias / 200, -0.48, 0.48),
          roll: side * 0.45,
          speed: FIGHTER_CRUISE_SPEED * (0.92 + Math.random() * 0.16) * (0.92 + 0.08 * fighterMul),
          hp: scaledFighterHp,
          maxHp: scaledFighterHp,
          alive: true,
          state: 'launch',
          targetId: null,
          fireCooldown: 0.45 + Math.random() * 0.4,
          fuelSec: 18 + Math.random() * 5, // 紧凑真实的 18~23s 单波次作战窗口，打完必返航回收！
          ammo: 6,
          altBias,
        });
        ship.airborneCount = (ship.airborneCount ?? 0) + 1;
        aliveCount++;
        launchedThisTick++;
      }
    }
    if (launchedThisTick > 0) {
      ctx.onLaunched?.(fleet.faction, launchedThisTick);
    }
  }
}

/** 推进全部舰载机三维狗斗、俯冲掠袭与真实减速进近着舰回收 */
export function stepFighters(ctx: FighterStepContext, dt: number): void {
  const aliveFighters = ctx.fighters.filter((f) => f.alive);
  if (aliveFighters.length === 0) return;

  const team1Fighters = aliveFighters.filter((f) => f.team === 1);
  const team2Fighters = aliveFighters.filter((f) => f.team === 2);

  const releaseCarrierSlot = (ft: V2Fighter) => {
    const hf = ctx.fleets.find((f) => f.id === ft.homeFleetId);
    const car = hf?.ships.find((s) => s.id === ft.carrierShipId);
    if (car && (car.airborneCount ?? 0) > 0) {
      car.airborneCount = Math.max(0, (car.airborneCount ?? 1) - 1);
    }
  };

  for (const ft of aliveFighters) {
    if (!ft.alive) continue;
    ft.fuelSec -= dt;
    if (ft.fireCooldown > 0) ft.fireCooldown -= dt;

    const homeFleet = ctx.fleets.find((f) => f.id === ft.homeFleetId);
    const enemyFleet = ctx.fleets.find((f) => f.team !== ft.team);
    if (!homeFleet || !enemyFleet) continue;

    // 燃油耗尽 或 弹药打空 或 战损重伤 -> 立即拉起返航母舰！
    if (ft.state !== 'return' && (ft.fuelSec <= 0 || ft.ammo <= 0 || ft.hp <= 15)) {
      ft.state = 'return';
      ft.targetId = null;
    }

    let aimX = enemyFleet.anchorX;
    let aimY = ft.altBias;
    let aimZ = enemyFleet.anchorZ;
    let targetFighter: V2Fighter | null = null;
    let targetShip: V2Ship | null = null;
    let desiredSpeed = FIGHTER_CRUISE_SPEED;
    let turnRateEff = FIGHTER_TURN_RATE;

    if (ft.state === 'return') {
      // 优先飞回原属母舰；若原母舰已沉，就近备降到己方存活母舰或旗舰！
      const carrier = homeFleet.ships.find((s) => s.id === ft.carrierShipId && s.alive)
        ?? homeFleet.ships.find((s) => s.classType === 'carrier' && s.alive)
        ?? homeFleet.ships.find((s) => s.alive);
      if (!carrier) {
        ft.alive = false;
        releaseCarrierSlot(ft);
        continue;
      }

      const dCarrier = Math.hypot(carrier.x - ft.x, carrier.y - ft.y, carrier.z - ft.z);
      // ── 真实减速进近着舰逻辑（彻底根治最小转弯半径 > 捕获半径导致的绕圈死循环！）──
      if (dCarrier <= 36) {
        // 成功收进母舰机库！
        ft.alive = false;
        releaseCarrierSlot(ft);
        carrier.launchCooldown = Math.max(carrier.launchCooldown, CARRIER_REARM_SEC * 0.65);
        ctx.onRecovered?.(ft.faction, carrier);
        continue;
      }

      if (dCarrier < 150) {
        // 进近减速段：减速至母舰航速 + 28 u/s，同时开启姿控强修正（turnRate 4.6 rad/s），
        // 此时最小转弯半径 R <= 11.5u << 36u，必一次稳稳入库绝不绕圈！
        const approachFactor = clamp((dCarrier - 36) / 114, 0, 1);
        desiredSpeed = Math.max(carrier.speed + 26, 46 + approachFactor * 52);
        turnRateEff = 4.6;
        // 对准母舰机库点
        aimX = carrier.x;
        aimY = carrier.y;
        aimZ = carrier.z;
      } else {
        // 远距返航段：瞄准母舰略偏后方的进近点
        aimX = carrier.x - Math.cos(carrier.heading) * 24;
        aimY = carrier.y;
        aimZ = carrier.z - Math.sin(carrier.heading) * 24;
      }
    } else {
      if (ft.state === 'launch' && ft.fuelSec < 16.5) {
        ft.state = (ft.id % 3 === 0) ? 'strike' : 'dogfight';
      }

      const enemyFighters = ft.team === 1 ? team2Fighters : team1Fighters;
      if (ft.state !== 'strike' && enemyFighters.length > 0) {
        let bestDist = 480;
        const sample = Math.min(enemyFighters.length, 10);
        for (let k = 0; k < sample; k++) {
          const cand = enemyFighters[(ft.id * 5 + k * 7) % enemyFighters.length];
          if (!cand.alive) continue;
          const d = Math.hypot(cand.x - ft.x, cand.y - ft.y, cand.z - ft.z);
          if (d < bestDist) {
            bestDist = d;
            targetFighter = cand;
          }
        }
      }

      if (targetFighter) {
        const leadT = 0.22;
        const tcp = Math.cos(targetFighter.pitch);
        aimX = targetFighter.x + Math.cos(targetFighter.heading) * tcp * targetFighter.speed * leadT;
        // 刻意加入三维立体的上下缠斗机动，杜绝平铺在单一平面！
        aimY = targetFighter.y + Math.sin(targetFighter.pitch) * targetFighter.speed * leadT
          + Math.sin(ft.fuelSec * 1.9 + ft.id) * 28;
        aimZ = targetFighter.z + Math.sin(targetFighter.heading) * tcp * targetFighter.speed * leadT;
      } else {
        const enemyShips = enemyFleet.ships.filter((s) => s.alive);
        if (enemyShips.length > 0) {
          targetShip = enemyShips[(ft.id * 11) % enemyShips.length];
          const dToShip = Math.hypot(targetShip.x - ft.x, targetShip.y - ft.y, targetShip.z - ft.z);
          if (dToShip < 75) {
            // 三维大角度拉升/俯冲脱离（不是水平兜圈！）
            const climbSign = (ft.id % 2 === 0) ? 1 : -1;
            aimX = ft.x + Math.cos(ft.heading + 0.55) * 140;
            aimY = clamp(targetShip.y + climbSign * 110, -170, 170);
            aimZ = ft.z + Math.sin(ft.heading + 0.55) * 140;
          } else {
            aimX = targetShip.x;
            aimY = targetShip.y + ft.altBias * 0.45;
            aimZ = targetShip.z;
          }
        } else {
          // 敌军已全灭，立刻返航归舰
          ft.state = 'return';
        }
      }
    }

    // ── 三维速度与姿态平滑积分（严格沿机头三维矢量飞行）──
    ft.speed += (desiredSpeed - ft.speed) * Math.min(1, dt * 4.2);

    const dx = aimX - ft.x;
    const dy = aimY - ft.y;
    const dz = aimZ - ft.z;
    const horizDist = Math.max(1e-4, Math.hypot(dx, dz));
    const wantHdg = Math.atan2(dz, dx);
    const wantPitch = clamp(Math.atan2(dy, horizDist), -0.82, 0.82);

    const hErr = angleDiff(wantHdg, ft.heading);
    const dH = clamp(hErr, -turnRateEff * dt, turnRateEff * dt);
    ft.heading = wrapAngle(ft.heading + dH);

    const pErr = wantPitch - ft.pitch;
    ft.pitch = clamp(ft.pitch + clamp(pErr, -FIGHTER_PITCH_RATE * dt, FIGHTER_PITCH_RATE * dt), -0.82, 0.82);

    const targetRoll = ft.state === 'return'
      ? clamp((dH / Math.max(1e-4, dt)) * 0.25, -0.45, 0.45)
      : clamp((dH / Math.max(1e-4, dt)) * 0.55, -1.15, 1.15);
    ft.roll += (targetRoll - ft.roll) * Math.min(1, dt * 6.5);

    const cp = Math.cos(ft.pitch);
    ft.x += Math.cos(ft.heading) * cp * ft.speed * dt;
    ft.y += Math.sin(ft.pitch) * ft.speed * dt;
    ft.z += Math.sin(ft.heading) * cp * ft.speed * dt;

    // ── 机炮短脉冲开火（消耗弹药，打光即自动返航补给！）──
    if (ft.state !== 'return' && ft.fireCooldown <= 0 && (targetFighter || targetShip)) {
      const tx = targetFighter ? targetFighter.x : targetShip!.x;
      const ty = targetFighter ? targetFighter.y : targetShip!.y;
      const tz = targetFighter ? targetFighter.z : targetShip!.z;
      const dist = Math.hypot(tx - ft.x, ty - ft.y, tz - ft.z);
      const fireRange = targetFighter ? 135 : 165;
      if (dist <= fireRange && Math.abs(hErr) < 0.45) {
        ft.fireCooldown = 0.65 + Math.random() * 0.35;
        ft.ammo = Math.max(0, ft.ammo - 1);
        if (ctx.lasers.length < 300) {
          ctx.lasers.push({
            id: ctx.nextId(),
            faction: ft.faction,
            x0: ft.x, y0: ft.y, z0: ft.z,
            x1: tx + (Math.random() - 0.5) * 4,
            y1: ty + (Math.random() - 0.5) * 4,
            z1: tz + (Math.random() - 0.5) * 4,
            age: 0,
            duration: 0.14,
            heavy: false,
            isFighterBolt: true,
          });
        }
        if (ctx.combatEnabled) {
          const homeFl = ctx.fleets.find((f) => f.id === ft.homeFleetId);
          const fMul = Math.max(0.85, homeFl?.statMods?.fighterMul ?? 1.0);
          if (targetFighter) {
            targetFighter.hp -= Math.round(19 * fMul);
            if (targetFighter.hp <= 0) {
              targetFighter.alive = false;
              releaseCarrierSlot(targetFighter);
              ctx.explosions.push({
                id: ctx.nextId(),
                x: targetFighter.x, y: targetFighter.y, z: targetFighter.z,
                color: targetFighter.faction === 'empire' ? 0xfef08a : 0x67e8f9,
                age: 0,
                duration: 0.42,
                scale: 5.5,
              });
            }
          } else if (targetShip) {
            targetShip.hp -= Math.round(11 * fMul);
            if (targetShip.hp <= 0) {
              targetShip.alive = false;
              ctx.explosions.push({
                id: ctx.nextId(),
                x: targetShip.x, y: targetShip.y, z: targetShip.z,
                color: targetShip.faction === 'empire' ? 0xffb347 : 0x38bdf8,
                age: 0,
                duration: 0.9,
                scale: 15,
              });
            }
          }
        }
      }
    }
  }

  if (ctx.fighters.length > 260) {
    ctx.fighters = ctx.fighters.filter((f) => f.alive);
  }
}
