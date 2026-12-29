/**
 * tacticalV2/collision.ts — O(N) 三维空间哈希物理碰撞与突进挤压引擎
 *
 * 实现真实的宇宙战舰物理接触：
 * 1. 同阵营友舰：温和物理分离，防止变阵/转弯时两艘大舰重叠穿模；
 * 2. 敌我舰突进相撞：按双方真实质量（mass）计算动量挤压分离 + 航向受撞偏转 + 减速震荡
 *    + 撞击结构损伤 + 返回火花碰撞点用于 3D 爆炸特效！
 */

import { V2_SHIP_SPECS, type V2Ship } from './types';
import { clamp, wrapAngle } from './navalPhysics';

export interface CollisionEvent {
  x: number;
  y: number;
  z: number;
  intensity: number;
  hostile: boolean;
}

const CELL_SIZE = 28;

function cellKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

/**
 * 求解所有存活战舰间的三维真实物理碰撞与突进挤压（每帧调用一次，900 舰耗时 < 0.5ms）
 */
export function resolveShipCollisions(
  ships: readonly V2Ship[],
  dt: number,
  enableHostileDamage: boolean,
): CollisionEvent[] {
  const events: CollisionEvent[] = [];
  const grid = new Map<string, V2Ship[]>();

  // 1. 构建三维空间哈希表
  for (const s of ships) {
    if (!s.alive) continue;
    if (s.collisionHitCooldown > 0) s.collisionHitCooldown = Math.max(0, s.collisionHitCooldown - dt);
    const cx = Math.floor(s.x / CELL_SIZE);
    const cy = Math.floor(s.y / CELL_SIZE);
    const cz = Math.floor(s.z / CELL_SIZE);
    const key = cellKey(cx, cy, cz);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(s);
  }

  // 2. 检测本格与 26 邻格（按 id 偏序每对只测一次）
  for (const a of ships) {
    if (!a.alive) continue;
    const specA = V2_SHIP_SPECS[a.classType];
    const cx = Math.floor(a.x / CELL_SIZE);
    const cy = Math.floor(a.y / CELL_SIZE);
    const cz = Math.floor(a.z / CELL_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
          if (!bucket) continue;
          for (const b of bucket) {
            if (!b.alive || b.id <= a.id) continue;
            const specB = V2_SHIP_SPECS[b.classType];
            const minDist = specA.collisionRadius + specB.collisionRadius;

            const rx = b.x - a.x;
            const ry = b.y - a.y;
            const rz = b.z - a.z;
            const d2 = rx * rx + ry * ry + rz * rz;
            if (d2 >= minDist * minDist) continue;

            const dist = Math.sqrt(Math.max(1e-5, d2));
            const overlap = minDist - dist;
            const nx = rx / dist;
            const ny = ry / dist;
            const nz = rz / dist;

            const totalMass = specA.mass + specB.mass;
            const shareA = specB.mass / totalMass; // 质量越小的船被撞开越多！
            const shareB = specA.mass / totalMass;
            const hostile = a.faction !== b.faction;

            // 物理分离（友军温和避让避免突兀抖动，敌军硬核撞击弹开！）
            const sepFactor = hostile ? 0.85 : 0.42;
            a.x -= nx * overlap * shareA * sepFactor;
            a.y -= ny * overlap * shareA * sepFactor * 0.6;
            a.z -= nz * overlap * shareA * sepFactor;
            b.x += nx * overlap * shareB * sepFactor;
            b.y += ny * overlap * shareB * sepFactor * 0.6;
            b.z += nz * overlap * shareB * sepFactor;

            if (hostile) {
              // 计算相对撞击速度
              const rvx = Math.cos(b.heading) * b.speed - Math.cos(a.heading) * a.speed;
              const rvz = Math.sin(b.heading) * b.speed - Math.sin(a.heading) * a.speed;
              const closingSpeed = Math.max(4, -(rvx * nx + rvz * nz));

              // 撞击导致减速、船体震荡侧倾与航向小幅偏转（大舰撞穿小舰线！）
              a.speed = Math.max(specA.vMin * 0.5, a.speed * (1 - 0.18 * shareA));
              b.speed = Math.max(specB.vMin * 0.5, b.speed * (1 - 0.18 * shareB));
              const kickA = clamp(shareA * 0.22, 0.03, 0.25);
              const kickB = clamp(shareB * 0.22, 0.03, 0.25);
              a.roll = clamp(a.roll + (nx >= 0 ? -1 : 1) * kickA, -0.38, 0.38);
              b.roll = clamp(b.roll + (nx >= 0 ? 1 : -1) * kickB, -0.38, 0.38);
              a.heading = wrapAngle(a.heading + (nz * Math.cos(a.heading) - nx * Math.sin(a.heading)) * -kickA * 0.35);
              b.heading = wrapAngle(b.heading + (nz * Math.cos(b.heading) - nx * Math.sin(b.heading)) * kickB * 0.35);

              if (a.collisionHitCooldown <= 0 && b.collisionHitCooldown <= 0) {
                a.collisionHitCooldown = 0.65;
                b.collisionHitCooldown = 0.65;
                if (enableHostileDamage) {
                  // 撞击伤害与对手质量与相对速度成正比（战列舰硬撞驱逐舰一撞重创！）
                  const dmgToA = Math.round(closingSpeed * specB.mass * 2.8);
                  const dmgToB = Math.round(closingSpeed * specA.mass * 2.8);
                  a.hp -= dmgToA;
                  b.hp -= dmgToB;
                  if (a.hp <= 0) a.alive = false;
                  if (b.hp <= 0) b.alive = false;
                }
                events.push({
                  x: (a.x + b.x) * 0.5,
                  y: (a.y + b.y) * 0.5,
                  z: (a.z + b.z) * 0.5,
                  intensity: clamp(closingSpeed / 35, 0.5, 2.0),
                  hostile: true,
                });
              }
            }
          }
        }
      }
    }
  }

  return events;
}
