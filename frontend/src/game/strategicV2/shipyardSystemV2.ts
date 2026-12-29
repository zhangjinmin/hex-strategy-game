/**
 * strategicV2/shipyardSystemV2.ts — 舰队军阶编制上限、预备舰库、兵工厂产能、六舰种整编与六大部门目录
 *
 * 彻底根治无限刷船漏洞（四重硬约束）：
 * 1. 军阶编制硬上限（准将 6,000 / 少将 10,000 / 中将 14,000~15,000 / 上将~元帅 16,000，史诗特编天花板 20,000）
 * 2. 国家预备舰库按六大舰种独立核算，无预备舰则只能下达兵工厂造船订单等待 1~2 月竣工
 * 3. 星系兵工厂等级决定每月自动造船产出与当月紧急订单产能上限
 * 4. 整编提交制：试算通过后一次性签发，杜绝连点刷船
 */

import type { LoreFleetComposition } from '../tacticalV2/battleBridgeV2';
import { totalLoreShipsOf } from '../tacticalV2/battleBridgeV2';
import type { V2Faction } from '../tacticalV2/types';
import { rankNameToIndex } from './authoritySystemV2';
import type { FleetEffectiveReport } from './fleetStaffSystem';
import type {
  DepartmentId,
  FacilityBuildKind,
  ShipClassKey,
  ShipyardReservePool,
  StarSystemV2,
  StrategicFleetV2,
} from './types';

export interface ShipClassSpec {
  key: ShipClassKey;
  name: string;
  shortName: string;
  role: string;
  /** 每 100 艘紧急造船造价（国库） */
  costPer100: number;
  /** 从预备库调入舰队的每 100 艘整装整备费 */
  refitPer100: number;
  /** 兵工厂新建工期（月） */
  buildMonths: 1 | 2;
  /** 占月度兵工厂产能权重 */
  capacityWeight: number;
  firepower: number;
  mobility: number;
  defense: number;
  airPower: number;
  endurance: number;
  stepSize: number;
  empireFiles: string[];
  allianceFiles: string[];
}

export const SHIP_CLASS_CATALOG: readonly ShipClassSpec[] = Object.freeze([
  {
    key: 'battleships',
    name: '标准战舰',
    shortName: '战舰',
    role: '舰队炮战中坚，正面重火力与装甲核心',
    costPer100: 150,
    refitPer100: 18,
    buildMonths: 2,
    capacityWeight: 1.2,
    firepower: 1.35,
    mobility: 0.72,
    defense: 1.35,
    airPower: 0.05,
    endurance: 0.75,
    stepSize: 200,
    empireFiles: ['hd_imp_standard_battle.glb', 'empire_battleship.glb'],
    allianceFiles: ['hd_fpa_battle_2.glb', 'alliance_battleship.glb'],
  },
  {
    key: 'fastBattleships',
    name: '高速战舰',
    shortName: '高速舰',
    role: '高机动突破箭矢，侧翼穿插与强袭主力',
    costPer100: 175,
    refitPer100: 22,
    buildMonths: 2,
    capacityWeight: 1.3,
    firepower: 1.22,
    mobility: 1.25,
    defense: 1.05,
    airPower: 0.05,
    endurance: 0.78,
    stepSize: 200,
    empireFiles: ['empire_fast_battleship.glb', 'hd_imp_battle_1.glb'],
    allianceFiles: ['hd_fpa_battle_3.glb', 'alliance_battleship121.glb'],
  },
  {
    key: 'cruisers',
    name: '巡航舰',
    shortName: '巡航舰',
    role: '均衡护卫与中程火力支援，防线承重骨架',
    costPer100: 100,
    refitPer100: 12,
    buildMonths: 1,
    capacityWeight: 1.0,
    firepower: 0.95,
    mobility: 1.08,
    defense: 0.92,
    airPower: 0.08,
    endurance: 0.85,
    stepSize: 200,
    empireFiles: ['hd_imp_cruiser.glb', 'empire_cruiser.glb'],
    allianceFiles: ['hd_fpa_cruiser.glb', 'alliance_cruiser.glb'],
  },
  {
    key: 'destroyers',
    name: '驱逐舰',
    shortName: '驱逐舰',
    role: '高速侦察、防空护盾与侧翼缠斗轻锐',
    costPer100: 68,
    refitPer100: 8,
    buildMonths: 1,
    capacityWeight: 0.75,
    firepower: 0.62,
    mobility: 1.42,
    defense: 0.56,
    airPower: 0.14,
    endurance: 0.70,
    stepSize: 200,
    empireFiles: ['hd_imp_destroyer.glb', 'empire_destroyer.glb'],
    allianceFiles: ['hd_fpa_destroyer.glb', 'alliance_destroyer.glb'],
  },
  {
    key: 'carriers',
    name: '宇宙母舰',
    shortName: '空母',
    role: '搭载王尔古雷/斯巴达尼恩中队夺取空战优势',
    costPer100: 190,
    refitPer100: 24,
    buildMonths: 2,
    capacityWeight: 1.4,
    firepower: 0.45,
    mobility: 0.80,
    defense: 0.72,
    airPower: 3.40,
    endurance: 0.82,
    stepSize: 100,
    empireFiles: ['hd_imp_carrier.glb', 'empire_carrier.glb'],
    allianceFiles: ['hd_fpa_carrier.glb', 'alliance_carrier.glb'],
  },
  {
    key: 'supplies',
    name: '工作·补给舰',
    shortName: '补给舰',
    role: '维系远征补给线续航、弹药供给与战损抢修',
    costPer100: 75,
    refitPer100: 8,
    buildMonths: 1,
    capacityWeight: 0.8,
    firepower: 0.10,
    mobility: 0.68,
    defense: 0.45,
    airPower: 0.0,
    endurance: 3.80,
    stepSize: 100,
    empireFiles: ['hd_imp_transport.glb', 'empire_supply.glb'],
    allianceFiles: ['hd_fpa_cargo.glb', 'alliance_supply.glb'],
  },
]);

export function getShipClassSpec(key: ShipClassKey): ShipClassSpec {
  return SHIP_CLASS_CATALOG.find((s) => s.key === key) ?? SHIP_CLASS_CATALOG[0];
}

export function normalizeComposition(c: LoreFleetComposition): ShipyardReservePool {
  return {
    battleships: Math.max(0, Math.round(c.battleships || 0)),
    fastBattleships: Math.max(0, Math.round(c.fastBattleships || 0)),
    cruisers: Math.max(0, Math.round(c.cruisers || 0)),
    destroyers: Math.max(0, Math.round(c.destroyers || 0)),
    carriers: Math.max(0, Math.round(c.carriers || 0)),
    supplies: Math.max(0, Math.round(c.supplies || 0)),
  };
}

export function totalReserveShips(pool: ShipyardReservePool): number {
  return (
    Math.max(0, pool.battleships) +
    Math.max(0, pool.fastBattleships) +
    Math.max(0, pool.cruisers) +
    Math.max(0, pool.destroyers) +
    Math.max(0, pool.carriers) +
    Math.max(0, pool.supplies)
  );
}

/**
 * 舰队硬编制上限（严格遵循军阶与阵营体制，彻底杜绝无限刷到 27,200 艘！）
 * - 校尉分遣：3,000
 * - 准将（半编舰队，如第13舰队）：6,000
 * - 少将（偏师舰队）：10,000
 * - 中将（满编主力）：帝国 14,000 / 同盟 15,000
 * - 上将 / 一级上将 / 元帅：16,000（若历史开局为 20,000 特编如亚斯提莱因哈特，封顶锁死在 20,000）
 */
export function getFleetMaxShipCap(fleet: Pick<StrategicFleetV2, 'faction' | 'admiral' | 'composition'>): number {
  const rIdx = rankNameToIndex(fleet.admiral.rankName, 8);
  const currentTotal = totalLoreShipsOf(fleet.composition);
  let baseCap: number;
  if (rIdx < 7) baseCap = 3000;
  else if (rIdx === 7) baseCap = 6000;
  else if (rIdx === 8) baseCap = 10000;
  else if (rIdx === 9) baseCap = fleet.faction === 'alliance' ? 15000 : 14000;
  else baseCap = 16000;

  // 允许历史上将/元帅特编舰队维持 20,000 天花板，但绝不可超过 20,000！
  if (rIdx >= 10 && currentTotal > baseCap) {
    return Math.min(20000, Math.max(baseCap, Math.ceil(currentTotal / 1000) * 1000));
  }
  return baseCap;
}

/** 初始化国家预备舰库（开局储备一定战备余量，后续依赖各星系兵工厂月产与订单） */
export function buildInitialReservePool(faction: V2Faction): ShipyardReservePool {
  if (faction === 'empire') {
    return {
      battleships: 3200,
      fastBattleships: 1800,
      cruisers: 2800,
      destroyers: 2200,
      carriers: 1000,
      supplies: 1000,
    }; // 共 12,000 艘
  }
  return {
    battleships: 3000,
    fastBattleships: 800,
    cruisers: 2600,
    destroyers: 2000,
    carriers: 800,
    supplies: 800,
  }; // 共 10,000 艘
}

/** 推导星系初始三大设施等级（兼容旧存档） */
export function deriveDefaultFacilities(sys: StarSystemV2): {
  arsenalLevel: number;
  defenseBaseLevel: number;
  stationBaseLevel: number;
} {
  const arsenalLevel = sys.arsenalLevel ?? (
    sys.kind === 'capital' ? 3 : (sys.industry >= 65 ? 2 : (sys.industry >= 35 ? 1 : 0))
  );
  const defenseBaseLevel = sys.defenseBaseLevel ?? (
    sys.kind === 'fortress' ? 3 : (sys.kind === 'capital' ? 2 : (sys.defense >= 55 ? 1 : 0))
  );
  const stationBaseLevel = sys.stationBaseLevel ?? (
    sys.kind === 'capital' || sys.kind === 'fortress' ? 3 : (sys.industry >= 30 || sys.economy >= 45 ? 1 : 0)
  );
  return { arsenalLevel, defenseBaseLevel, stationBaseLevel };
}

export interface MonthlyArsenalSummary {
  /** 本阵营兵工厂总数（星系数） */
  arsenalSystems: number;
  /** 每月自然产出自动入库艘数 */
  passiveMonthlyOutput: ShipyardReservePool;
  passiveMonthlyTotal: number;
  /** 每月可额外下达的紧急造船订单产能上限（艘） */
  emergencyOrderCapacity: number;
}

export function computeMonthlyArsenalSummary(systems: StarSystemV2[], faction: V2Faction): MonthlyArsenalSummary {
  const owned = systems.filter((s) => s.owner === faction);
  let arsenalPower = 0;
  let arsenalSystems = 0;
  for (const s of owned) {
    const f = deriveDefaultFacilities(s);
    if (f.arsenalLevel > 0) {
      arsenalSystems++;
      arsenalPower += f.arsenalLevel * (0.65 + s.industry / 120);
    }
  }
  // 典型开局（帝国约 28 星、同盟约 25 星）：月自然入库约 1,400 ~ 2,400 艘，月紧急订单上限约 2,600 ~ 4,800 艘
  const totalPassive = Math.max(600, Math.min(3200, Math.round(arsenalPower * 82 / 100) * 100));
  const isEmp = faction === 'empire';
  const passiveMonthlyOutput: ShipyardReservePool = {
    battleships: Math.round((totalPassive * (isEmp ? 0.28 : 0.32)) / 50) * 50,
    fastBattleships: Math.round((totalPassive * (isEmp ? 0.16 : 0.08)) / 50) * 50,
    cruisers: Math.round((totalPassive * 0.24) / 50) * 50,
    destroyers: Math.round((totalPassive * 0.16) / 50) * 50,
    carriers: Math.round((totalPassive * 0.08) / 50) * 50,
    supplies: Math.round((totalPassive * 0.08) / 50) * 50,
  };
  const passiveMonthlyTotal = totalReserveShips(passiveMonthlyOutput);
  const emergencyOrderCapacity = Math.max(1200, Math.min(6000, Math.round(arsenalPower * 165 / 200) * 200));
  return {
    arsenalSystems,
    passiveMonthlyOutput,
    passiveMonthlyTotal,
    emergencyOrderCapacity,
  };
}

export const FACILITY_SPECS: Record<
  FacilityBuildKind,
  {
    name: string;
    desc: string;
    costBase: number;
    buildMonths: number;
    maxLevel: number;
  }
> = {
  arsenal: {
    name: '星系兵工厂（造船坞）',
    desc: '提升每月自动入库战舰产量与紧急造船订单上限，同时增加工业度 +12。',
    costBase: 2400,
    buildMonths: 2,
    maxLevel: 3,
  },
  defense_base: {
    name: '轨道防卫基地',
    desc: '加固星系防御火网与要塞守备（城防 +14，敌军强攻战损大幅提高）。',
    costBase: 1900,
    buildMonths: 1,
    maxLevel: 3,
  },
  station_base: {
    name: '舰队驻留基地',
    desc: '完善舰队停泊、船坞整编与后勤补给枢纽（支持远方舰队整编补给，繁荣 +8）。',
    costBase: 1600,
    buildMonths: 1,
    maxLevel: 3,
  },
};

export interface FleetCombatProfile {
  totalShips: number;
  maxCap: number;
  fillPct: number;
  firepower: number;   // 0..100
  mobility: number;    // 0..100
  defense: number;     // 0..100
  airPower: number;    // 0..100
  endurance: number;   // 0..100
  powerScore: number;  // 综合评估战力值
}

export function evaluateFleetCombatProfile(
  comp: LoreFleetComposition,
  maxCap: number,
  staffReport?: FleetEffectiveReport | null,
): FleetCombatProfile {
  const norm = normalizeComposition(comp);
  const total = totalReserveShips(norm);
  const safeTotal = Math.max(1, total);
  const staffMul = 1 + ((staffReport?.powerBonusPct ?? 0) / 100);

  let fp = 0, mob = 0, def = 0, air = 0, end = 0;
  for (const spec of SHIP_CLASS_CATALOG) {
    const cnt = norm[spec.key];
    fp += cnt * spec.firepower;
    mob += cnt * spec.mobility;
    def += cnt * spec.defense;
    air += cnt * spec.airPower;
    end += cnt * spec.endurance;
  }

  // 归一化到 0..100 便于雷达/条形展示
  const scaleFactor = Math.min(1.15, total / 12000);
  const firepower = Math.min(100, Math.round((fp / safeTotal) * 68 * (0.45 + 0.55 * scaleFactor) * staffMul));
  const mobility = Math.min(100, Math.round((mob / safeTotal) * 76 * staffMul));
  const defense = Math.min(100, Math.round((def / safeTotal) * 68 * (0.45 + 0.55 * scaleFactor) * staffMul));
  const airPower = Math.min(100, Math.round((air / safeTotal) * 145 * staffMul));
  const endurance = Math.min(100, Math.round((end / safeTotal) * 160 * staffMul));
  const powerScore = Math.round((fp * 0.42 + def * 0.30 + air * 0.16 + mob * 0.12) * staffMul);

  return {
    totalShips: total,
    maxCap,
    fillPct: Math.min(100, Math.round((total / Math.max(1, maxCap)) * 100)),
    firepower,
    mobility,
    defense,
    airPower,
    endurance,
    powerScore,
  };
}

export interface DepartmentMeta {
  id: Exclude<DepartmentId, 'hub'>;
  icon: string;
  empireName: string;
  allianceName: string;
  empireSub: string;
  allianceSub: string;
  accent: 'gold' | 'cyan' | 'red' | 'emerald' | 'purple' | 'slate';
}

export const DEPARTMENT_DIRECTORY: readonly DepartmentMeta[] = Object.freeze([
  {
    id: 'chancellery',
    icon: '🏛️',
    empireName: '新无忧宫 · 军务省 / 驻地总督府',
    allianceName: '最高评议会 · 国防委 / 驻地司令部',
    empireSub: '军令领交 · 星系政务与三大基地建设 · 财政税率 · 军功晋升与军议',
    allianceSub: '军令领交 · 星系治理与三大基地建设 · 国防预算 · 军功晋升与军议',
    accent: 'gold',
  },
  {
    id: 'shipyard',
    icon: '⚓',
    empireName: '帝国轨道军港 · 3D 星际船坞',
    allianceName: '海尼森星际船坞 · 3D 舰队整编厅',
    empireSub: '3D 实景舰队编成 · 六舰种配比与预备舰库 · 5 副官人事 · 兵工厂造船与建制',
    allianceSub: '3D 实景舰队编成 · 六舰种配比与预备舰库 · 5 副官人事 · 造船订单与建制',
    accent: 'cyan',
  },
  {
    id: 'operations',
    icon: '⚔️',
    empireName: '统帅作战本部 / 驻军演训场',
    allianceName: '统合作战本部 / 驻军演训场',
    empireSub: '基层清剿出击 · 舰队实弹演训 · 幕僚献策 · 跨星系协同作战计划',
    allianceSub: '基层防卫出击 · 舰队实弹演训 · 幕僚献策 · 跨星系协同作战计划',
    accent: 'red',
  },
  {
    id: 'intelligence',
    icon: '🛰️',
    empireName: '统帅本部调查局 · 费沙联络处',
    allianceName: '国防委员会情报部 · 费沙联络处',
    empireSub: '星域情报侦察破雾 · 敌军军情档案 · 费沙回廊外交与暗流情报商行',
    allianceSub: '星域情报侦察破雾 · 敌军军情档案 · 费沙回廊外交与暗流情报商行',
    accent: 'emerald',
  },
  {
    id: 'mansions',
    icon: '🏡',
    empireName: '帝都贵族街 · 军官官邸区',
    allianceName: '海尼森官邸区 · 军官沙龙',
    empireSub: '登门拜访长官与同袍 · 拜师请教名将秘传特技 · 恳求举荐信与社交手札',
    allianceSub: '登门拜访长官与同袍 · 拜师请教名将秘传特技 · 恳求举荐信与社交手札',
    accent: 'purple',
  },
  {
    id: 'archives',
    icon: '📜',
    empireName: '帝国军事战史档案馆',
    allianceName: '同盟军事战史档案馆',
    empireSub: '个人七维履历成长 · 后世战史编年官评注 · 历史 IF 分岔录 · 存读档中枢',
    allianceSub: '个人七维履历成长 · 后世战史编年官评注 · 历史 IF 分岔录 · 存读档中枢',
    accent: 'slate',
  },
]);
