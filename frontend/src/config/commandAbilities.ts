/**
 * commandAbilities.ts — 指挥点命令数据定义
 *
 * 结构：
 *   COMMAND_ABILITIES: 命令定义（通用命令 + 提督专属命令）
 *   getAvailableCommands(): 根据当前战场提督返回可用命令列表
 *   getAbilityById():     ID查找
 */

export interface CommandEffect {
  type: 'damage_boost' | 'heal' | 'shield' | 'debuff' | 'teleport' | 'morale' | 'reflect' | 'speed_boost';
  value: number;
  durationMs: number;         // 0 = 瞬时
  range?: number;             // px，作用范围
}

export interface CommandAbility {
  id: string;
  name: string;
  description: string;
  cpCost: number;
  cooldownMs: number;
  requiresTarget: boolean;
  targetType: 'enemy' | 'self' | 'ally' | 'none' | 'enemy_fleet' | 'self_fleet';
  admiralId?: number;         // 专属命令 → 绑定提督ID，undefined = 通用
  requireAllyAdmiralId?: number; // 齐格飞→需要莱因哈特同场
  implemented?: boolean;      // false = 效果层尚未实现，UI 应置灰禁用（默认 undefined = 已实现）
  partialNote?: string;       // 半生效说明：命令可用，但部分效果未实现，在描述下方提示
  effect: CommandEffect;
}

// ── 6 种通用命令 ──

const GENERIC_COMMANDS: CommandAbility[] = [
  {
    id: 'focus_fire',
    name: '集中火力',
    description: '指定舰队所有舰船集火单一目标，伤害+30%',
    cpCost: 2,
    cooldownMs: 60000,
    requiresTarget: true,
    targetType: 'enemy_fleet',
    effect: { type: 'damage_boost', value: 0.3, durationMs: 20000 },
  },
  {
    id: 'emergency_repair',
    name: '紧急抢修',
    description: '旗舰立即恢复20%HP，5秒内护盾增强50%',
    cpCost: 1,
    cooldownMs: 90000,
    requiresTarget: false,
    targetType: 'self_fleet',
    effect: { type: 'shield', value: 0.5, durationMs: 5000 },
    // 瞬时 heal 在 showCommandEffect 落地；护盾经 getIncomingMultiplier 生效（不再要求驻守）
  },
  {
    id: 'ecm_jam',
    name: '电子干扰',
    description: '目标敌方舰队视野减半、命中率-25%',
    cpCost: 2,
    cooldownMs: 120000,
    requiresTarget: true,
    targetType: 'enemy_fleet',
    effect: { type: 'debuff', value: 0.25, durationMs: 15000 },
  },
  {
    id: 'evasive_maneuver',
    name: '紧急回避',
    description: '指定舰队获得2秒无敌帧，闪避所有攻击',
    cpCost: 1,
    cooldownMs: 180000,
    requiresTarget: false,
    targetType: 'self_fleet',
    effect: { type: 'shield', value: 1.0, durationMs: 2000 },
    // shield=1.0 → getIncomingMultiplier 下限 0.05，近似无敌帧
  },
  {
    id: 'morale_rally',
    name: '士气鼓舞',
    description: '全军士气+30，持续15秒',
    cpCost: 2,
    cooldownMs: 60000,
    requiresTarget: false,
    targetType: 'none',
    effect: { type: 'morale', value: 30, durationMs: 15000 },
    // getMoraleModifier 已接入伤害乘区（每10点士气+3%伤害）
  },
  {
    id: 'formation_charge',
    name: '阵型突击',
    description: '楔形阵→前3秒速度×2，冲锋到目标身后',
    cpCost: 2,
    cooldownMs: 90000,
    requiresTarget: true,
    targetType: 'enemy_fleet',
    effect: { type: 'speed_boost', value: 1.0, durationMs: 3000 },
    partialNote: '速度×2 已生效；自动冲锋到目标身后由玩家自行走位',
    // getSpeedMultiplier 已接入 fleetBaseSpeed 乘区
  },
];

// ── 6 个核心提督专属命令（全部完整生效，无置灰半残项）──

const ADMIRAL_COMMANDS: CommandAbility[] = [
  {
    id: 'yang_magic_counter',
    name: '魔术师的反击',
    description: '打断敌方前摇并令其破防6s，己方5s反伤50%且全军士气+30',
    cpCost: 3,
    cooldownMs: 120000,
    requiresTarget: false,
    targetType: 'self_fleet',
    admiralId: 156, // 杨威利
    effect: { type: 'reflect', value: 0.5, durationMs: 6000 },
  },
  {
    id: 'reinhard_roar',
    name: '黄金狮子的咆哮',
    description: '全军10s伤害+45%、移速+30%，立即打断敌前摇并震慑敌全军士气-20',
    cpCost: 3,
    cooldownMs: 120000,
    requiresTarget: false,
    targetType: 'none',
    admiralId: 81, // 莱因哈特
    effect: { type: 'damage_boost', value: 0.45, durationMs: 10000 },
  },
  {
    id: 'kirscheis_guardian',
    name: '红发的守护',
    description: '8s内己方全军减伤45%+护盾，并反弹30%敌方激光火力',
    cpCost: 3,
    cooldownMs: 120000,
    requiresTarget: false,
    targetType: 'self_fleet',
    admiralId: 15, // 吉尔菲艾斯(齐格飞)
    effect: { type: 'shield', value: 0.45, durationMs: 8000 },
  },
  {
    id: 'mittermeier_gale',
    name: '疾风之狼',
    description: '10s内全舰航速与转向×1.9、无视转向惩罚，绕侧背击伤害激增',
    cpCost: 2,
    cooldownMs: 110000,
    requiresTarget: false,
    targetType: 'self_fleet',
    admiralId: 80, // 米达麦亚
    effect: { type: 'speed_boost', value: 0.9, durationMs: 10000 },
  },
  {
    id: 'bucock_bastion',
    name: '老将的坚壁',
    description: '10s内自动转入坚壁驻守：全向减伤55%、反击伤害+35%、免疫崩溃',
    cpCost: 2,
    cooldownMs: 120000,
    requiresTarget: false,
    targetType: 'self_fleet',
    admiralId: 136, // 比克古
    effect: { type: 'shield', value: 0.55, durationMs: 10000 },
  },
  {
    id: 'reuenthal_blitz',
    name: '双璧的猛袭',
    description: '8s内发动高速无畏突击（航速+70%/伤害+40%），立即打断敌前摇并诱发破防',
    cpCost: 3,
    cooldownMs: 120000,
    requiresTarget: false,
    targetType: 'self_fleet',
    admiralId: 98, // 罗严塔尔
    effect: { type: 'damage_boost', value: 0.40, durationMs: 8000 },
  },
];

// ── 合并 ──

const ALL_COMMANDS: CommandAbility[] = [...GENERIC_COMMANDS, ...ADMIRAL_COMMANDS];

// ── 导出查询函数 ──

/** 获取指定提督可用的所有命令（通用 + 该提督的专属） */
export function getAvailableCommands(
  fleetAdmiralId: number,
  allBattleAdmiralIds: number[]
): CommandAbility[] {
  const commands = [...GENERIC_COMMANDS];
  for (const cmd of ADMIRAL_COMMANDS) {
    if (cmd.admiralId !== fleetAdmiralId) continue;
    // 齐格飞专属需要莱因哈特同场
    if (cmd.requireAllyAdmiralId && !allBattleAdmiralIds.includes(cmd.requireAllyAdmiralId)) {
      continue;
    }
    commands.push(cmd);
  }
  return commands;
}

export function getAbilityById(id: string): CommandAbility | undefined {
  return ALL_COMMANDS.find(c => c.id === id);
}

export function getAdmiralCommandIds(): number[] {
  return ADMIRAL_COMMANDS.map(c => c.admiralId).filter((id): id is number => id !== undefined);
}
