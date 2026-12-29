/**
 * tacticalV2/types.ts — 全新纯净 3D 海战物理引擎数据契约（v2.1 大编制多层立体 + 真实尺度 + 碰撞 + 舰载机）
 *
 * 尺寸比例严格参考《银河英雄传说》原作（1 世界单位 ≈ 30 米，兼顾真实阶梯与辨识度）：
 *   - 总旗舰（伯伦希尔 1007m / 休伯利安 915m）：length = 30
 *   - 战列舰（~650m）：length = 20
 *   - 宇宙母舰/航母（~600m）：length = 19
 *   - 巡航舰（~375m）：length = 12.5
 *   - 驱逐舰（~210m）：length = 7.5
 *   - 侦察舰（采用驱逐/轻巡级巡哨舰，绝不用舰载机）：length = 7.2
 *   - 舰载机（王尔古雷 18m / 斯巴达尼恩 16.5m，视觉微放大保证可见但严格远小于战舰）：length = 3.0
 */

export type V2FormationType = 'wedge' | 'line' | 'spindle' | 'circle' | 'square';

export type V2ShipClass = 'flagship' | 'battleship' | 'carrier' | 'cruiser' | 'destroyer' | 'scout';

export type V2Faction = 'empire' | 'alliance';

export type V2FleetManeuverMode =
  | 'cruise'             // 巡航/温和压弯（航向差 <= 42°）
  | 'simultaneous_turn'  // 海军全舰同步转向（航向差 > 42°：每舰等半径各自压弯，前队变后队）
  | 'reform';            // 转向完成或切换阵型后的顺航向就近重排（速度差退位 + 弧线切入）

export type V2RankScaleId = 'commodore' | 'rear_admiral' | 'vice_admiral' | 'admiral';

export type V2EnemyDoctrineId = 'yang' | 'mittermeier' | 'reinhard' | 'bucock';

export interface EnemyDoctrineMeta {
  id: V2EnemyDoctrineId;
  admiralName: string;
  title: string;
  preferredFormation: V2FormationType;
  desc: string;
  aggression: number;
  flankTendency: number;
  counterAdaptRate: number;
}

export const V2_ENEMY_DOCTRINES: readonly EnemyDoctrineMeta[] = Object.freeze([
  {
    id: 'yang',
    admiralName: '杨威利',
    title: '不败的魔术师（诡道防反）',
    preferredFormation: 'line',
    desc: '主动克制玩家阵型、高频放飞斯巴达尼恩制空与蓄力齐射反击',
    aggression: 0.55,
    flankTendency: 0.55,
    counterAdaptRate: 0.92,
  },
  {
    id: 'mittermeier',
    admiralName: '米达麦亚',
    title: '疾风之狼（高速包抄）',
    preferredFormation: 'spindle',
    desc: '高速纺锤阵绕侧翼抢 T 字头，频繁发动侧翼包抄与纺锤突击',
    aggression: 0.88,
    flankTendency: 0.95,
    counterAdaptRate: 0.65,
  },
  {
    id: 'reinhard',
    admiralName: '莱因哈特',
    title: '常胜天才（霸王压制）',
    preferredFormation: 'wedge',
    desc: '立体楔形阵正面强压破阵，蓄力齐射与纺锤突击连续压迫',
    aggression: 0.82,
    flankTendency: 0.60,
    counterAdaptRate: 0.78,
  },
  {
    id: 'bucock',
    admiralName: '比克古',
    title: '老将铁壁（稳守反击）',
    preferredFormation: 'square',
    desc: '立体方阵/圆阵稳守护卫母舰，靠密集防空与持久消耗反杀',
    aggression: 0.35,
    flankTendency: 0.25,
    counterAdaptRate: 0.72,
  },
]);

export interface RankScalePreset {
  id: V2RankScaleId;
  rankLabel: string;
  /** 银英 4EX 账面舰队编制数 */
  loreShips: number;
  /** 3D 战场每支舰队真实物理渲染的战舰实体数 */
  visualShips: number;
  /** 视觉比例说明 */
  desc: string;
}

export const V2_RANK_SCALES: readonly RankScalePreset[] = Object.freeze([
  { id: 'commodore', rankLabel: '准将(半支)', loreShips: 6000, visualShips: 150, desc: '第13舰队初始规模 · 150实绘舰/队' },
  { id: 'rear_admiral', rankLabel: '少将(主力)', loreShips: 10000, visualShips: 240, desc: '分舰队主力 · 240实绘舰/队' },
  { id: 'vice_admiral', rankLabel: '中将(全编)', loreShips: 12000, visualShips: 320, desc: '标准正规宇宙舰队 · 320实绘舰/队' },
  { id: 'admiral', rankLabel: '上将(特大)', loreShips: 15000, visualShips: 450, desc: '满编决战大舰队 · 450实绘舰/队' },
]);

export interface ShipSpec {
  classType: V2ShipClass;
  name: string;
  /** 模型视觉长度（世界单位） */
  length: number;
  /** 物理碰撞半径（用于空间哈希舰间避让与突进撞击） */
  collisionRadius: number;
  /** 相对质量（用于碰撞动量交换：大舰撞小舰把小舰挤开） */
  mass: number;
  /** 巡航最高航速（u/s） */
  vMax: number;
  /** 最低航速（保持舵效与航行姿态，u/s） */
  vMin: number;
  /** 线加速度（u/s²） */
  accel: number;
  /** 减速度（u/s²） */
  decel: number;
  /** 最大转舵角速度（rad/s） */
  omegaMax: number;
  /** 角加速度（rad/s²） */
  alphaMax: number;
  /** 最大压弯侧倾角（rad） */
  maxBankRad: number;
  maxHp: number;
  range: number;
  fireInterval: number;
  damage: number;
}

export const V2_SHIP_SPECS: Readonly<Record<V2ShipClass, ShipSpec>> = Object.freeze({
  flagship: {
    classType: 'flagship',
    name: '总旗舰',
    length: 30,
    collisionRadius: 11.5,
    mass: 16,
    vMax: 28,
    vMin: 5,
    accel: 5.5,
    decel: 4.5,
    omegaMax: 0.23,
    alphaMax: 0.13,
    maxBankRad: 0.09,
    maxHp: 4200,
    range: 560,
    fireInterval: 2.0,
    damage: 110,
  },
  battleship: {
    classType: 'battleship',
    name: '战列舰',
    length: 20,
    collisionRadius: 7.2,
    mass: 8,
    vMax: 29,
    vMin: 5,
    accel: 6.2,
    decel: 5.2,
    omegaMax: 0.26,
    alphaMax: 0.16,
    maxBankRad: 0.11,
    maxHp: 1100,
    range: 500,
    fireInterval: 2.7,
    damage: 46,
  },
  carrier: {
    classType: 'carrier',
    name: '宇宙母舰',
    length: 19,
    collisionRadius: 7.5,
    mass: 9,
    vMax: 24,
    vMin: 4.5,
    accel: 4.8,
    decel: 4.2,
    omegaMax: 0.21,
    alphaMax: 0.12,
    maxBankRad: 0.08,
    maxHp: 1000,
    range: 340,
    fireInterval: 3.6,
    damage: 18,
  },
  cruiser: {
    classType: 'cruiser',
    name: '巡航舰',
    length: 12.5,
    collisionRadius: 4.8,
    mass: 4,
    vMax: 37,
    vMin: 6,
    accel: 9.5,
    decel: 8.0,
    omegaMax: 0.42,
    alphaMax: 0.30,
    maxBankRad: 0.17,
    maxHp: 620,
    range: 400,
    fireInterval: 2.1,
    damage: 28,
  },
  destroyer: {
    classType: 'destroyer',
    name: '驱逐舰',
    length: 7.5,
    collisionRadius: 3.2,
    mass: 1.8,
    vMax: 48,
    vMin: 8,
    accel: 15.0,
    decel: 12.0,
    omegaMax: 0.68,
    alphaMax: 0.55,
    maxBankRad: 0.24,
    maxHp: 340,
    range: 300,
    fireInterval: 1.55,
    damage: 16,
  },
  scout: {
    classType: 'scout',
    name: '高速侦察巡哨舰',
    length: 7.2,
    collisionRadius: 3.0,
    mass: 1.6,
    vMax: 60,
    vMin: 18,
    accel: 18.0,
    decel: 13.0,
    omegaMax: 0.82,
    alphaMax: 0.66,
    maxBankRad: 0.28,
    maxHp: 280,
    range: 220,
    fireInterval: 1.8,
    damage: 11,
  },
});

export interface FormationSlot3D {
  fwd: number;
  right: number;
  up: number;
}

export interface V2Ship {
  id: number;
  fleetId: number;
  faction: V2Faction;
  classType: V2ShipClass;
  isFlagship: boolean;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  omega: number;
  roll: number;
  pitch: number;
  slotIndex: number;
  turnTargetHeading: number | null;
  turnDirection: 1 | -1 | 0;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireCooldown: number;
  /** 航母/大型舰放飞舰载机冷却（秒） */
  launchCooldown: number;
  /** 机库当前在途未归的舰载机数（回收后释放名额，8s 整备后可再放飞） */
  airborneCount?: number;
  /** 物理碰撞冷却（防止连续每帧疯狂重复扣血） */
  collisionHitCooldown: number;
  throttle: number;
  trail: Array<{ x: number; y: number; z: number }>;
  trailAccum: number;
}

export interface V2Fleet {
  id: number;
  name: string;
  faction: V2Faction;
  team: 1 | 2;
  loreTotalShips: number;
  formation: V2FormationType;
  anchorX: number;
  anchorZ: number;
  heading: number;
  cruiseSpeed: number;
  waypoint: { x: number; z: number } | null;
  orderedHeading: number | null;
  maneuverMode: V2FleetManeuverMode;
  maneuverElapsed: number;
  syncTurnDir: 1 | -1;
  slots: FormationSlot3D[];
  ships: V2Ship[];
  reformProgress: number;
  avgSlotError: number;
  /** 舰队士气 0..100（受侧击/破招/旗舰重创/减员影响） */
  morale: number;
  /** 是否进入阵型崩溃状态（士气 < 32 且兵力 < 65% 或旗舰沉没） */
  collapsed: boolean;
  /** 初始总实体数（计算战损比） */
  initialShipCount: number;
  // ── M1 真实提督与战略桥接元数据（可选，沙盒与战略/快速会战共用） ──
  strategicFleetId?: string;
  isPlayerControlled?: boolean;
  admiralId?: number;
  admiralName?: string;
  /** 可选完整提督档案（由战略/快速会战透传，供 M5 LLMBrain 30s 战术拐点读取 28 维标签） */
  admiralProfile?: import('../brainV2/types').AdmiralProfile;
  admiralImageId?: string;
  admiralRank?: string;
  admiralCustomPortrait?: string;
  flagshipName?: string;
  /** 显式绑定的 3D 旗舰 GLB 文件名（支持全船坞与跨次元特别收藏舰） */
  flagshipModelFile?: string;
  /** 对应 shipModels.ts FLAGSHIP_MODEL_ALIAS（用于加载真实专属旗舰 GLB） */
  flagshipModelKey?: string;
  styleSummary?: string;
  admiralTags?: string[];
  /** 4EX 舰队副官团元数据（最多 5 人） */
  staffNames?: string[];
  staffPowerBonusPct?: number;
  statMods?: {
    attackMul: number;
    defenseMul: number;
    speedMul: number;
    turnMul: number;
    sensorMul: number;
    supplyMul: number;
    moraleResilience: number;
    fighterMul?: number;
  };
  loreComposition?: {
    battleships: number;
    cruisers: number;
    destroyers: number;
    carriers: number;
    supplies: number;
  };
  initialClassCounts?: Record<V2ShipClass, number>;
}

export interface V2ScoutUnit {
  ship: V2Ship;
  team: 1 | 2;
  homeFleetId: number;
  sectorOffset: number;
  phase: 'outbound' | 'orbit' | 'returning';
  orbitAngle: number;
  orbitRadius: number;
  targetFleetId: number | null;
}

/** 逼真小尺寸单座空间战斗艇（王尔古雷 / 斯巴达尼恩）三维狗斗实体 */
export interface V2Fighter {
  id: number;
  faction: V2Faction;
  team: 1 | 2;
  homeFleetId: number;
  carrierShipId: number;
  x: number;
  y: number;
  z: number;
  /** 水平航向 */
  heading: number;
  /** 三维俯仰角（支持大角度三维俯冲与拉起） */
  pitch: number;
  /** 战斗机大坡度滚转压弯（最高 ±65°） */
  roll: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  state: 'launch' | 'dogfight' | 'strike' | 'return';
  targetId: number | null;
  fireCooldown: number;
  fuelSec: number;
  /** 剩余对舰/空战弹药次数（耗尽自动返航补给！） */
  ammo: number;
  /** 三维垂直巡航偏置（避免全机群挤在同一平面转圈） */
  altBias: number;
}

export interface V2LaserBeam {
  id: number;
  faction: V2Faction;
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  age: number;
  duration: number;
  heavy: boolean;
  /** 是否为舰载机高速机炮短脉冲 */
  isFighterBolt?: boolean;
}

export interface V2Explosion {
  id: number;
  x: number; y: number; z: number;
  color: number;
  age: number;
  duration: number;
  scale: number;
}

/** 战舰受击时的 3D 定向曲面能量偏折护盾事件 */
export interface V2ShieldImpact {
  id: number;
  faction: V2Faction;
  x: number; y: number; z: number;
  /** 由受击舰指向来袭激光方向的单位向量（护盾朝来袭方向展开弧罩） */
  inX: number; inY: number; inZ: number;
  shipLength: number;
  isFlagship: boolean;
  heavy: boolean;
  age: number;
  duration: number;
}
