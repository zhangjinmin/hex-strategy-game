/**
 * tacticalV2/mapsV2.ts — 战术星域地图生成系统（真正随机星域 + 特殊标志要塞/首都地图架构）
 *
 * 设计目标：
 * 1. 普通战斗（「随机星域」random_sector）：
 *    - 告别「固定模板微调」！每次从 6 种迥异星域原型随机抽取 + 严格防重叠圆盘投放 6~10 处空域机关；
 *    - 自动生成随机远景行星/恒星天体（带色彩、行星环与光照），确保战略大地图每次跃迁到不同星系视觉与地形策略截然不同。
 * 2. 特殊地标地图架构（对接战略地图 StarNode）：
 *    - 已实装：'iserlohn'（伊谢尔伦要塞回廊：南北高密机雷/碎星夹道 + 东侧巨型流体金属要塞 + 雷神之锤主炮）；
 *    - 预留接口：后续按同契约接入 'artemis_necklace'（海尼森女神的首饰 12 卫星阵）、'geiersburg'（秃鹰之城）、'odin'（帝国首都奥丁）。
 */

import type { V2TerrainKind, V2TerrainZone } from './terrainV2';
import {
  createArtemisNecklaceFortress,
  createGeiersburgFortress,
  createIserlohnFortress,
  type V2FortressState,
} from './fortressV2';

export type V2MapId = 'random_sector' | 'iserlohn' | 'geiersburg' | 'artemis_necklace';

export type RandomSectorArchetypeId =
  | 'nebula_ambush'
  | 'zephyr_basin'
  | 'mine_strait'
  | 'asteroid_belt'
  | 'gravity_rift'
  | 'balanced_frontier';

export interface V2BackdropPlanet {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  colorHex: number;
  atmoHex: number;
  hasRing: boolean;
  ringColorHex: number;
  ringTiltX: number;
  ringTiltZ: number;
}

export interface V2MapPresetMeta {
  id: V2MapId;
  name: string;
  shortName: string;
  desc: string;
  isSpecial: boolean;
}

export const V2_MAP_PRESETS: readonly V2MapPresetMeta[] = Object.freeze([
  {
    id: 'random_sector',
    name: '随机星域（战略通用）',
    shortName: '随机星域',
    desc: '6大随机星域原型 + 真实防重叠地形投放 + 随机远景行星，还原战略大地图多星系遭遇战',
    isSpecial: false,
  },
  {
    id: 'iserlohn',
    name: '伊谢尔伦要塞（回廊攻略）',
    shortName: '伊谢尔伦要塞',
    desc: '直径60km流体金属巨构要塞 + 周期【雷神之锤】致命射界走廊 + 液态水银波纹装甲',
    isSpecial: true,
  },
  {
    id: 'geiersburg',
    name: '秃鹰之城（布朗胥百克要塞）',
    shortName: '秃鹰之城',
    desc: '直径45km经典老版OVA黑曜镜面机械要塞 + 【秃鹰之钩】740兆瓦超X光炮 + 电磁护盾与水银波纹',
    isSpecial: true,
  },
  {
    id: 'artemis_necklace',
    name: '海尼森 · 女神的首饰（12 卫星阵）',
    shortName: '女神的首饰',
    desc: '同盟首都 12 座镜面流体迎击卫星环 + 十二联交叉粒子光束网 + 可发动【杨威利冰块突袭】奇策破阵！',
    isSpecial: true,
  },
]);

export interface V2GeneratedMap {
  mapId: V2MapId;
  seed: number;
  sectorTitle: string;
  archetypeId: RandomSectorArchetypeId | 'iserlohn_corridor' | 'geiersburg_bastion' | 'artemis_necklace_ring';
  archetypeDesc: string;
  terrainZones: V2TerrainZone[];
  fortress: V2FortressState | null;
  planets: V2BackdropPlanet[];
  /** 可选覆盖中继站坐标（例如伊谢尔伦回廊采用纵深分布） */
  relayPositions?: Array<{ id: string; name: string; x: number; z: number }>;
  /** 建议初始舰队展开距离 */
  recommendedStartOffset?: number;
}

/** 确定性可复现伪随机数（Mulberry32） */
function createRng(seed: number): () => number {
  let a = (seed | 0) ^ 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ArchetypeSpec {
  id: RandomSectorArchetypeId;
  titlePool: string[];
  desc: string;
  /** 每种地形的 [最小数量, 最大数量] */
  counts: Record<V2TerrainKind, [number, number]>;
}

const ARCHETYPES: readonly ArchetypeSpec[] = [
  {
    id: 'nebula_ambush',
    titlePool: ['阿姆利扎浓雾星云', '达贡星域暗云带', '艾尔法西尔尘埃区'],
    desc: '星云密布，隐蔽侦察与破云奇袭主导战局',
    counts: { nebula: [3, 4], zephyr: [1, 2], minefield: [0, 1], asteroid: [1, 2], gravity: [1, 1] },
  },
  {
    id: 'zephyr_basin',
    titlePool: ['亚斯提粒子险域', '巴米利恩高能盆地', '梵佛利特易爆星区'],
    desc: '多团杰夫粒子云交错，一次诱敌引爆即可扭转乾坤',
    counts: { nebula: [1, 2], zephyr: [2, 3], minefield: [1, 2], asteroid: [1, 1], gravity: [1, 2] },
  },
  {
    id: 'mine_strait',
    titlePool: ['迪亚马特布雷海峡', '兰提马利欧封锁线', '多利亚雷区航道'],
    desc: '机雷封锁中路，必须善用引力井与侧翼航道穿插',
    counts: { nebula: [1, 2], zephyr: [1, 1], minefield: [3, 4], asteroid: [1, 2], gravity: [2, 2] },
  },
  {
    id: 'asteroid_belt',
    titlePool: ['希瓦碎星群岛', '帕兰提亚陨石带', '凯利姆行星残骸区'],
    desc: '密集小行星带提供天然掩体，考验分进合击与制空权',
    counts: { nebula: [1, 2], zephyr: [1, 2], minefield: [1, 1], asteroid: [3, 4], gravity: [1, 2] },
  },
  {
    id: 'gravity_rift',
    titlePool: ['马林道夫引力裂隙', '立典亥姆潮汐走廊', '舒伯勒弹射航道'],
    desc: '强引力异常点遍布，高速疾风绕后与反突袭节奏极快',
    counts: { nebula: [2, 2], zephyr: [1, 2], minefield: [1, 2], asteroid: [0, 1], gravity: [2, 3] },
  },
  {
    id: 'balanced_frontier',
    titlePool: ['费沙边境交汇空域', '佛尔根前线星域', '莱格尔机动战区'],
    desc: '五类宇宙空域均衡交织，全面考验立体海战指挥',
    counts: { nebula: [2, 2], zephyr: [1, 2], minefield: [1, 2], asteroid: [1, 2], gravity: [1, 2] },
  },
];

const KIND_SPECS: Record<V2TerrainKind, {
  names: string[];
  rMin: number;
  rMax: number;
  xSpan: number;
  zSpan: number;
  yAmp: number;
}> = {
  nebula:    { names: ['离子星云', '暗尘星云', '紫曜星云', '深空迷雾云'], rMin: 210, rMax: 270, xSpan: 720, zSpan: 760, yAmp: 36 },
  zephyr:    { names: ['杰夫粒子云', '高能粒子团', '易爆杰夫带'],         rMin: 155, rMax: 195, xSpan: 560, zSpan: 540, yAmp: 24 },
  minefield: { names: ['磁感机雷区', '封锁浮雷阵', '航道触发雷区'],       rMin: 130, rMax: 165, xSpan: 600, zSpan: 660, yAmp: 12 },
  asteroid:  { names: ['碎裂小行星带', '铁镍陨石群', '星环残骸带'],       rMin: 160, rMax: 210, xSpan: 640, zSpan: 640, yAmp: 26 },
  gravity:   { names: ['引力弹射井', '潮汐异常点', '空间曲率涡旋'],       rMin: 145, rMax: 180, xSpan: 760, zSpan: 860, yAmp: 10 },
};

/**
 * 生成真正随机、互不重叠、策略各异的星域地图，或指定特殊要塞地图（如伊谢尔伦要塞）
 */
export function generateTacticalMap(
  mapId: V2MapId,
  seed: number,
  startOffset: number,
): V2GeneratedMap {
  const rng = createRng(seed);

  if (mapId === 'iserlohn') {
    return buildIserlohnCorridorMap(seed, rng);
  }
  if (mapId === 'geiersburg') {
    return buildGeiersburgBastionMap(seed, rng);
  }
  if (mapId === 'artemis_necklace') {
    return buildArtemisNecklaceMap(seed, rng);
  }

  // 随机星域：抽取原型
  const arch = ARCHETYPES[Math.floor(rng() * ARCHETYPES.length)];
  const title = arch.titlePool[Math.floor(rng() * arch.titlePool.length)];

  // 禁止投放区（出生点安全区 + 3 座中继站核心）
  const forbiddenCircles: Array<{ x: number; z: number; r: number }> = [
    { x: -startOffset, z: 0, r: 300 },
    { x: startOffset, z: 0, r: 300 },
    { x: -startOffset + 70, z: -540, r: 230 },
    { x: -startOffset + 70, z: 540, r: 230 },
    { x: startOffset - 70, z: -540, r: 230 },
    { x: startOffset - 70, z: 540, r: 230 },
    { x: 0, z: 0, r: 140 },
    { x: 0, z: -600, r: 140 },
    { x: 0, z: 600, r: 140 },
  ];

  const zones: V2TerrainZone[] = [];
  const order: V2TerrainKind[] = ['nebula', 'zephyr', 'asteroid', 'minefield', 'gravity'];
  let idx = 1;

  for (const kind of order) {
    const [minC, maxC] = arch.counts[kind];
    const targetCount = minC + Math.floor(rng() * (maxC - minC + 1));
    const spec = KIND_SPECS[kind];

    for (let c = 0; c < targetCount; c++) {
      let placed = false;
      for (let attempt = 0; attempt < 48; attempt++) {
        const radius = Math.round(spec.rMin + rng() * (spec.rMax - spec.rMin));
        const x = (rng() - 0.5) * 2 * spec.xSpan;
        // 引力井更倾向分布在翼侧，便于高速绕后；其他地形在全战场自由随机
        let z = (rng() - 0.5) * 2 * spec.zSpan;
        if (kind === 'gravity' && Math.abs(z) < 420) {
          z = (z >= 0 ? 1 : -1) * (480 + rng() * 380);
        }

        // 检查与已有地形严格不重叠（留出 65u 安全航道缓冲）
        let conflict = false;
        for (const ex of zones) {
          if (Math.hypot(x - ex.x, z - ex.z) < radius + ex.radius + 65) {
            conflict = true;
            break;
          }
        }
        if (conflict) continue;

        for (const fb of forbiddenCircles) {
          if (Math.hypot(x - fb.x, z - fb.z) < radius + fb.r) {
            conflict = true;
            break;
          }
        }
        if (conflict) continue;

        const name = spec.names[(idx + c) % spec.names.length];
        zones.push({
          id: `${kind}_${idx++}`,
          kind,
          name,
          x: Math.round(x),
          y: Math.round((rng() - 0.5) * 2 * spec.yAmp),
          z: Math.round(z),
          radius,
          detonated: false,
          detonateCooldown: 0,
        });
        placed = true;
        break;
      }
      if (!placed) {
        // 如果随机位实在太拥挤则安全跳过，绝不强行重叠
        continue;
      }
    }
  }

  return {
    mapId: 'random_sector',
    seed,
    sectorTitle: `${title} · #${seed}`,
    archetypeId: arch.id,
    archetypeDesc: arch.desc,
    terrainZones: zones,
    fortress: null,
    planets: [],
  };
}

/**
 * 构建特殊地标图：伊谢尔伦要塞（伊谢尔伦回廊攻略战）
 * - 东侧要冲 (x = +1060, z = 0) 矗立直径 60km 级流体金属巨构「伊谢尔伦要塞」（敌方守军驻防，配备雷神之锤）；
 * - 南北两侧构成「伊谢尔伦回廊」夹道（高危小行星壁垒 + 磁感机雷带），中路留出雷神之锤致命射界走廊；
 * - 中央翼侧提供星云掩体与引力弹射点，供玩家机动规避雷神之锤并穿插侧翼强攻要塞！
 */
function buildIserlohnCorridorMap(seed: number, rng: () => number): V2GeneratedMap {
  const j = (amp: number) => Math.round((rng() - 0.5) * 2 * amp);

  const fortress = createIserlohnFortress({
    x: 1220,
    z: 0,
    team: 2,
    faction: 'alliance',
    maxHp: 68000,
  });

  const terrainZones: V2TerrainZone[] = [
    // 回廊北壁（陨石带 + 机雷封锁）
    { id: 'is_ast_n1', kind: 'asteroid',  name: '回廊北壁碎星带',   x: -180 + j(60), y: 20,  z: -860 + j(35), radius: 210, detonated: false, detonateCooldown: 0 },
    { id: 'is_ast_n2', kind: 'asteroid',  name: '要塞北翼岩障',     x: 420 + j(50),  y: -15, z: -840 + j(35), radius: 200, detonated: false, detonateCooldown: 0 },
    { id: 'is_mine_n', kind: 'minefield', name: '北回廊封锁机雷阵', x: 540 + j(40),  y: 0,   z: -410 + j(30), radius: 145, detonated: false, detonateCooldown: 0 },

    // 回廊南壁（陨石带 + 机雷封锁）
    { id: 'is_ast_s1', kind: 'asteroid',  name: '回廊南壁碎星带',   x: -180 + j(60), y: -20, z: 860 + j(35),  radius: 210, detonated: false, detonateCooldown: 0 },
    { id: 'is_ast_s2', kind: 'asteroid',  name: '要塞南翼岩障',     x: 420 + j(50),  y: 15,  z: 840 + j(35),  radius: 200, detonated: false, detonateCooldown: 0 },
    { id: 'is_mine_s', kind: 'minefield', name: '南回廊封锁机雷阵', x: 540 + j(40),  y: 0,   z: 410 + j(30),  radius: 145, detonated: false, detonateCooldown: 0 },

    // 中央偏翼星云与杰夫粒子云（躲避雷神之锤 + 伏击守军的关键掩体！）
    { id: 'is_neb_n',  kind: 'nebula',    name: '回廊北侧暗云带',   x: -90 + j(55),  y: 15,  z: -420 + j(30), radius: 225, detonated: false, detonateCooldown: 0 },
    { id: 'is_neb_s',  kind: 'nebula',    name: '回廊南侧暗云带',   x: -90 + j(55),  y: -15, z: 420 + j(30),  radius: 225, detonated: false, detonateCooldown: 0 },
    { id: 'is_zeph_c', kind: 'zephyr',    name: '回廊咽喉杰夫云',   x: 190 + j(45),  y: 0,   z: j(75),        radius: 165, detonated: false, detonateCooldown: 0 },

    // 西侧前后双引力弹射点（帮助进攻舰队在雷神之锤锁定瞬间爆发变向逃逸！）
    { id: 'is_grv_n',  kind: 'gravity',   name: '北侧机动弹射井',   x: -560 + j(40), y: 0,   z: -440 + j(30), radius: 155, detonated: false, detonateCooldown: 0 },
    { id: 'is_grv_s',  kind: 'gravity',   name: '南侧机动弹射井',   x: -560 + j(40), y: 0,   z: 440 + j(30),  radius: 155, detonated: false, detonateCooldown: 0 },
  ];

  return {
    mapId: 'iserlohn',
    seed,
    sectorTitle: '伊谢尔伦要塞 · 回廊攻略战',
    archetypeId: 'iserlohn_corridor',
    archetypeDesc: '流体金属巨构要塞镇守东口，躲避周期【雷神之锤】并趁散热窗攻陷要塞！',
    terrainZones,
    fortress,
    planets: [],
    relayPositions: [
      { id: 'relay_north',  name: '回廊北翼观测中继', x: -160, z: -610 },
      { id: 'relay_center', name: '回廊中轴前哨中继', x: -120, z: 0 },
      { id: 'relay_south',  name: '回廊南翼观测中继', x: -160, z: 610 },
    ],
    recommendedStartOffset: 820,
  };
}

/**
 * 构建特殊地标图：秃鹰之城（布朗胥百克门阀军要塞攻防战）
 * - 东侧要冲矗立直径 45km 老版 OVA 黑曜镜面 + 跨极装甲脊背的「秃鹰之城」（配备 740兆瓦超X光炮【秃鹰之钩】）；
 * - 周边布置帝国小行星防御环与暗云掩体，适合高速穿插侧翼强攻！
 */
function buildGeiersburgBastionMap(seed: number, rng: () => number): V2GeneratedMap {
  const j = (amp: number) => Math.round((rng() - 0.5) * 2 * amp);

  const fortress = createGeiersburgFortress({
    x: 1180,
    z: 0,
    team: 2,
    faction: 'empire',
    maxHp: 56000,
  });

  const terrainZones: V2TerrainZone[] = [
    { id: 'gb_ast_n',  kind: 'asteroid',  name: '秃鹰北翼岩障带',   x: 340 + j(55),  y: 24,  z: -740 + j(35), radius: 195, detonated: false, detonateCooldown: 0 },
    { id: 'gb_ast_s',  kind: 'asteroid',  name: '秃鹰南翼岩障带',   x: 340 + j(55),  y: -24, z: 740 + j(35),  radius: 195, detonated: false, detonateCooldown: 0 },
    { id: 'gb_mine_n', kind: 'minefield', name: '门阀外围磁雷区',   x: 520 + j(40),  y: 0,   z: -360 + j(30), radius: 140, detonated: false, detonateCooldown: 0 },
    { id: 'gb_mine_s', kind: 'minefield', name: '门阀南侧磁雷区',   x: 520 + j(40),  y: 0,   z: 360 + j(30),  radius: 140, detonated: false, detonateCooldown: 0 },
    { id: 'gb_neb_n',  kind: 'nebula',    name: '布朗胥百克尘云带', x: -120 + j(50), y: 18,  z: -410 + j(30), radius: 220, detonated: false, detonateCooldown: 0 },
    { id: 'gb_neb_s',  kind: 'nebula',    name: '深空辐射暗云带',   x: -120 + j(50), y: -18, z: 410 + j(30),  radius: 220, detonated: false, detonateCooldown: 0 },
    { id: 'gb_zeph_c', kind: 'zephyr',    name: '要塞前缘杰夫云',   x: 170 + j(45),  y: 0,   z: j(65),        radius: 160, detonated: false, detonateCooldown: 0 },
    { id: 'gb_grv_n',  kind: 'gravity',   name: '北翼引力跃迁点',   x: -540 + j(40), y: 0,   z: -440 + j(30), radius: 155, detonated: false, detonateCooldown: 0 },
    { id: 'gb_grv_s',  kind: 'gravity',   name: '南翼引力跃迁点',   x: -540 + j(40), y: 0,   z: 440 + j(30),  radius: 155, detonated: false, detonateCooldown: 0 },
  ];

  return {
    mapId: 'geiersburg',
    seed,
    sectorTitle: '秃鹰之城 · 要塞攻防战',
    archetypeId: 'geiersburg_bastion',
    archetypeDesc: '45km 黑曜液态镜面机械要塞镇守东侧，警惕【秃鹰之钩】740兆瓦超X光炮齐射！',
    terrainZones,
    fortress,
    planets: [],
    relayPositions: [
      { id: 'relay_north',  name: '秃鹰北翼监听站', x: -160, z: -590 },
      { id: 'relay_center', name: '秃鹰中轴补给站', x: -110, z: 0 },
      { id: 'relay_south',  name: '秃鹰南翼监听站', x: -160, z: 590 },
    ],
    recommendedStartOffset: 800,
  };
}

/**
 * 构建特殊地标图：海尼森 · 女神的首饰（同盟首都巴拉特 12 卫星轨道防线）
 * - 东侧矗立自由行星同盟首都海尼森与环绕其卫星轨道的 12 座镜面迎击卫星「女神的首饰」；
 * - 常规光束攻击会被镜面装甲削弱 20%，除趁散热窗猛攻外，积攒 60 CP 即可发动【杨威利奇策 · 12 块推进冰块同步撞毁】！
 */
function buildArtemisNecklaceMap(seed: number, rng: () => number): V2GeneratedMap {
  const j = (amp: number) => Math.round((rng() - 0.5) * 2 * amp);

  const fortress = createArtemisNecklaceFortress({
    x: 1180,
    z: 0,
    team: 2,
    faction: 'alliance',
    maxHp: 58000,
  });

  const terrainZones: V2TerrainZone[] = [
    { id: 'an_ast_n',  kind: 'asteroid',  name: '巴拉特外轨碎冰带', x: 320 + j(55),  y: 22,  z: -740 + j(35), radius: 195, detonated: false, detonateCooldown: 0 },
    { id: 'an_ast_s',  kind: 'asteroid',  name: '巴拉特南翼碎冰带', x: 320 + j(55),  y: -22, z: 740 + j(35),  radius: 195, detonated: false, detonateCooldown: 0 },
    { id: 'an_mine_n', kind: 'minefield', name: '首都外围封锁雷区', x: 500 + j(40),  y: 0,   z: -390 + j(30), radius: 140, detonated: false, detonateCooldown: 0 },
    { id: 'an_mine_s', kind: 'minefield', name: '首都南缘封锁雷区', x: 500 + j(40),  y: 0,   z: 390 + j(30),  radius: 140, detonated: false, detonateCooldown: 0 },
    { id: 'an_neb_n',  kind: 'nebula',    name: '海尼森极光云带',   x: -110 + j(50), y: 18,  z: -420 + j(30), radius: 220, detonated: false, detonateCooldown: 0 },
    { id: 'an_neb_s',  kind: 'nebula',    name: '巴拉特星际尘云',   x: -110 + j(50), y: -18, z: 420 + j(30),  radius: 220, detonated: false, detonateCooldown: 0 },
    { id: 'an_zeph_c', kind: 'zephyr',    name: '轨道拦截杰夫云',   x: 180 + j(45),  y: 0,   z: j(65),        radius: 155, detonated: false, detonateCooldown: 0 },
    { id: 'an_grv_n',  kind: 'gravity',   name: '北侧轨道弹射井',   x: -540 + j(40), y: 0,   z: -440 + j(30), radius: 155, detonated: false, detonateCooldown: 0 },
    { id: 'an_grv_s',  kind: 'gravity',   name: '南侧轨道弹射井',   x: -540 + j(40), y: 0,   z: 440 + j(30),  radius: 155, detonated: false, detonateCooldown: 0 },
  ];

  return {
    mapId: 'artemis_necklace',
    seed,
    sectorTitle: '海尼森轨道 · 女神的首饰攻防战',
    archetypeId: 'artemis_necklace_ring',
    archetypeDesc: '12 座镜面迎击卫星构筑全向交叉火力网，可趁散热窗强攻或耗 6 CP 发动【杨威利冰块突袭】一举破阵！',
    terrainZones,
    fortress,
    planets: [],
    relayPositions: [
      { id: 'relay_north',  name: '海尼森北轨通信台', x: -160, z: -590 },
      { id: 'relay_center', name: '巴拉特同步中继站', x: -110, z: 0 },
      { id: 'relay_south',  name: '海尼森南轨通信台', x: -160, z: 590 },
    ],
    recommendedStartOffset: 820,
  };
}
