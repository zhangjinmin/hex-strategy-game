/**
 * tacticalV2/terrainV2.ts — 3D 宇宙空域地形与主动战术机关（纯计算，零渲染依赖）
 *
 * 彻底告别「空荡荡的宇宙」：每场会战在战场生成 5 类兼具立体视觉与强玩法互动的宇宙空域：
 * 1. nebula（星云区）：进入隐蔽（承伤 -28%），出云后 6s 内获得「破云奇袭！+35% 伤害 + 敌士气震慑」；
 * 2. zephyr（杰夫粒子云）：激光命中云内战舰时触发「杰夫粒子连锁引爆！」范围高伤 + 6s 易伤 + 震撼 3D 冲击波；
 * 3. minefield（机雷区）：高速冲入持续受损减速 45%，并直接打断敌方「纺锤突击/侧翼包抄」前摇；
 * 4. asteroid（小行星带）：天然掩体（承伤 -22%、航速 -18%），迫使绕翼或空战；
 * 5. gravity（引力异常点）：切线擦过获得 4.5s「引力弹射加速（×1.55）」，适合疾风绕后或紧急突围。
 */

export type V2TerrainKind = 'nebula' | 'zephyr' | 'minefield' | 'asteroid' | 'gravity';

export interface V2TerrainZone {
  id: string;
  kind: V2TerrainKind;
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** 仅杰夫粒子云：引爆后进入消散（cooldown 秒内不再连续爆炸） */
  detonated: boolean;
  detonateCooldown: number;
}

export interface FleetTerrainStatus {
  inNebula: boolean;
  inZephyr: boolean;
  inMinefield: boolean;
  inAsteroid: boolean;
  inGravity: boolean;
  /** 出星云后的「破云奇袭」有效截止秒数 */
  ambushUntilSec: number;
  /** 引力弹射加速有效截止秒数 */
  slingshotUntilSec: number;
  /** 杰夫粒子引爆造成的易伤有效截止秒数 */
  zephyrBurnUntilSec: number;
  /** 机雷持续伤害节流计时 */
  mineTickAccum: number;
}

export function createFleetTerrainStatus(): FleetTerrainStatus {
  return {
    inNebula: false,
    inZephyr: false,
    inMinefield: false,
    inAsteroid: false,
    inGravity: false,
    ambushUntilSec: 0,
    slingshotUntilSec: 0,
    zephyrBurnUntilSec: 0,
    mineTickAccum: 0,
  };
}

/** 按会战规模与种子生成层次丰富、具有明确战略博弈价值的 3D 空域地形布局 */
export function generateBattleTerrain(seed = 1): V2TerrainZone[] {
  const s = (n: number) => {
    const x = Math.sin(seed * 91.7 + n * 17.3) * 43758.5453;
    return x - Math.floor(x);
  };
  const jitter = (n: number, amp: number) => (s(n) - 0.5) * 2 * amp;

  return [
    // 北翼星云（天然伏击/突袭通道！）
    {
      id: 'neb_north',
      kind: 'nebula',
      name: '北翼离子星云',
      x: jitter(1, 140),
      y: 20,
      z: -520 + jitter(2, 70),
      radius: 250,
      detonated: false,
      detonateCooldown: 0,
    },
    // 南翼星云（反突袭/隐藏侧翼）
    {
      id: 'neb_south',
      kind: 'nebula',
      name: '南翼尘埃星云',
      x: jitter(3, 140),
      y: -25,
      z: 540 + jitter(4, 70),
      radius: 240,
      detonated: false,
      detonateCooldown: 0,
    },
    // 中央偏北杰夫粒子云（诱敌引爆名场面核心区！）
    {
      id: 'zephyr_1',
      kind: 'zephyr',
      name: '杰夫粒子云团',
      x: -40 + jitter(5, 110),
      y: 10,
      z: -170 + jitter(6, 60),
      radius: 175,
      detonated: false,
      detonateCooldown: 0,
    },
    // 中央偏南小行星带（阻隔直冲、天然掩体）
    {
      id: 'ast_1',
      kind: 'asteroid',
      name: '碎裂小行星带',
      x: 60 + jitter(7, 100),
      y: -15,
      z: 220 + jitter(8, 60),
      radius: 185,
      detonated: false,
      detonateCooldown: 0,
    },
    // 翼侧机雷区（封锁捷径，高速突击误入直接断招！）
    {
      id: 'mine_1',
      kind: 'minefield',
      name: '战术磁感机雷区',
      x: -220 + jitter(9, 80),
      y: 0,
      z: 300 + jitter(10, 60),
      radius: 145,
      detonated: false,
      detonateCooldown: 0,
    },
    {
      id: 'mine_2',
      kind: 'minefield',
      name: '前沿封锁机雷区',
      x: 230 + jitter(11, 80),
      y: 0,
      z: -290 + jitter(12, 60),
      radius: 145,
      detonated: false,
      detonateCooldown: 0,
    },
    // 外翼引力异常点（避开星云重叠，成为疾风侧翼弹射绕后的黄金航道！）
    {
      id: 'grav_1',
      kind: 'gravity',
      name: '北翼引力弹射井',
      x: 340 + jitter(13, 90),
      y: 0,
      z: -860 + jitter(14, 40),
      radius: 165,
      detonated: false,
      detonateCooldown: 0,
    },
    {
      id: 'grav_2',
      kind: 'gravity',
      name: '南翼引力弹射井',
      x: -340 + jitter(15, 90),
      y: 0,
      z: 860 + jitter(16, 40),
      radius: 165,
      detonated: false,
      detonateCooldown: 0,
    },
  ];
}

export interface TerrainStepEvent {
  kind: 'ambush_ready' | 'slingshot' | 'mine_hit';
  zoneName: string;
}

/** 评估某舰队当前所处空域地形并更新状态与触发事件 */
export function updateFleetTerrainStatus(
  status: FleetTerrainStatus,
  zones: readonly V2TerrainZone[],
  cx: number,
  cz: number,
  elapsedSec: number,
  dt: number,
): TerrainStepEvent[] {
  const events: TerrainStepEvent[] = [];
  const wasInNebula = status.inNebula;
  const wasInGravity = status.inGravity;

  status.inNebula = false;
  status.inZephyr = false;
  status.inMinefield = false;
  status.inAsteroid = false;
  status.inGravity = false;

  let mineZoneName = '';
  let gravZoneName = '';
  let nebZoneName = '';

  for (const z of zones) {
    if (z.kind === 'zephyr' && z.detonated) continue;
    const d = Math.hypot(cx - z.x, cz - z.z);
    if (d <= z.radius) {
      if (z.kind === 'nebula') { status.inNebula = true; nebZoneName = z.name; }
      else if (z.kind === 'zephyr') { status.inZephyr = true; }
      else if (z.kind === 'minefield') { status.inMinefield = true; mineZoneName = z.name; }
      else if (z.kind === 'asteroid') { status.inAsteroid = true; }
      else if (z.kind === 'gravity') { status.inGravity = true; gravZoneName = z.name; }
    }
  }

  // 破云而出 → 获得 7 秒「星云奇袭」伏击 Buff！
  if (wasInNebula && !status.inNebula && elapsedSec > status.ambushUntilSec) {
    status.ambushUntilSec = elapsedSec + 7.0;
    events.push({ kind: 'ambush_ready', zoneName: nebZoneName || '离子星云' });
  }

  // 切入引力异常点 → 获得 4.5 秒「引力弹射加速」
  if (!wasInGravity && status.inGravity && elapsedSec > status.slingshotUntilSec) {
    status.slingshotUntilSec = elapsedSec + 4.5;
    events.push({ kind: 'slingshot', zoneName: gravZoneName });
  }

  // 机雷区每 2.2s 触发一次真实引爆损伤
  if (status.inMinefield) {
    status.mineTickAccum += dt;
    if (status.mineTickAccum >= 2.2) {
      status.mineTickAccum = 0;
      events.push({ kind: 'mine_hit', zoneName: mineZoneName });
    }
  } else {
    status.mineTickAccum = 0;
  }

  return events;
}

/** 推进杰夫粒子云冷却（引爆后 35s 附近残余粒子重新聚拢，保持中后期仍有战术看点） */
export function tickTerrainZones(zones: V2TerrainZone[], dt: number): void {
  for (const z of zones) {
    if (z.kind === 'zephyr' && z.detonated) {
      z.detonateCooldown -= dt;
      if (z.detonateCooldown <= 0) {
        z.detonated = false;
      }
    }
  }
}

/** 计算地形给舰队的速度倍率 */
export function terrainSpeedMul(st: FleetTerrainStatus, elapsedSec: number): number {
  let mul = 1.0;
  if (st.inMinefield) mul *= 0.58;
  if (st.inAsteroid) mul *= 0.82;
  if (st.inNebula) mul *= 0.88;
  if (elapsedSec < st.slingshotUntilSec) mul *= 1.55;
  return mul;
}

/** 计算地形给受击方的伤害倍率（<1 掩体减伤，>1 杰夫粒子引爆灼烧易伤） */
export function terrainIncomingDmgMul(st: FleetTerrainStatus, elapsedSec: number): number {
  let mul = 1.0;
  if (st.inNebula) mul *= 0.72;
  if (st.inAsteroid) mul *= 0.78;
  if (elapsedSec < st.zephyrBurnUntilSec) mul *= 1.32;
  return mul;
}

/** 查找给定坐标是否处于未引爆的杰夫粒子云内 */
export function findLiveZephyrAt(zones: readonly V2TerrainZone[], x: number, z: number): V2TerrainZone | null {
  for (const zone of zones) {
    if (zone.kind === 'zephyr' && !zone.detonated) {
      if (Math.hypot(x - zone.x, z - zone.z) <= zone.radius) return zone;
    }
  }
  return null;
}
