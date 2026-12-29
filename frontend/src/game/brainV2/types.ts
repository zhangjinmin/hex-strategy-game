/**
 * brainV2/types.ts — 可插拔分层 AI 决策层统一协议（RuleBrain ↔ LLMBrain 热切换）
 *
 * 设计原则（定稿 strategic_v2_master_plan.md §二 支柱A）：
 * 1. 不接入外部 AI 时走 100% 离线 RuleBrain（完整消费 28 维标签 + 7 维属性 + 相性）；
 * 2. 接入外部 AI（OpenAI Chat Completions 兼容，通吃云端 API 与本机 Ollama）后，
 *    覆盖三大能力：战略/战术拐点意图、人际/军议对话、星球突发事件动态叙事；
 * 3. 战术层绝不逐帧调用 LLM，仅在开战部署与 25~35s 关键拐点下发结构化宏观意图，
 *    超时或异常 0ms 自动回落 RuleBrain。
 */

import type { AdmiralTag } from '../../types/game';
import type { V2Faction, V2FormationType } from '../tacticalV2/types';

export interface BrainLLMConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** 五大 AI 职责域独立开关（向后兼容旧版 3 域存档字段） */
  domains: {
    /** 兼容旧字段：战略与战术总开关 */
    strategicAndTactical: boolean;
    /** 域 ①：统帅部月度战略总方针与多舰队协同 */
    supremeStrategy?: boolean;
    /** 域 ②：3D 战术开局与 30s 拐点变阵与喊话 */
    tacticalCommander?: boolean;
    /** 域 ③：官邸拜访 / 拜师 / 献策审批 / 军议辩论 / 军令验收 */
    dialogueAndCouncil: boolean;
    /** 域 ④：驻地星球与朝局突发事件动态导演 */
    planetEventDirector: boolean;
    /** 域 ⑤：重大战役与 IF 分岔「后世战史编年官」评注 */
    warHistorian?: boolean;
  };
}

export const DEFAULT_BRAIN_LLM_CONFIG: Readonly<BrainLLMConfig> = Object.freeze({
  enabled: false,
  baseUrl: 'http://127.0.0.1:11434/v1',
  apiKey: '',
  model: 'qwen2.5:14b',
  timeoutMs: 4500,
  domains: {
    strategicAndTactical: true,
    supremeStrategy: true,
    tacticalCommander: true,
    dialogueAndCouncil: true,
    planetEventDirector: true,
    warHistorian: true,
  },
});

export interface AdmiralStats7 {
  command: number;
  operations: number;
  intelligence: number;
  mobility: number;
  attack: number;
  defense: number;
  tactics: number;
}

/** 统一提督/军官档案（兼容 186 原著人物 + M3 自定义人物） */
export interface AdmiralProfile {
  id: number;
  name: string;
  faction: V2Faction;
  rankName: string;
  flagshipName: string;
  /** 显式绑定的 3D 旗舰 GLB 文件名（可选，优先于 flagshipName 别名查找；支持全船坞与跨次元模型） */
  flagshipModelFile?: string;
  imageId: string;
  /** 本地上传或自定义头像 DataURL/路径（可选，优先于 imageId） */
  customPortraitUrl?: string;
  stats: AdmiralStats7;
  /** 4EX 原作空战/舰载机指挥值（0..100，用于计算空母放飞效率与舰载机狗斗增益） */
  airCombat?: number;
  tags: AdmiralTag[];
  compatibility: number;
  ambition: number;
  righteousness: number;
  isCustom?: boolean;
}

/** 提督属性映射到 3D 战术引擎的标准化战斗乘数（含最多 5 名舰队副官协同合成后上限） */
export interface AdmiralTacticalMods {
  attackMul: number;       // 0.84 ~ 1.36
  defenseMul: number;      // 0.84 ~ 1.36
  speedMul: number;        // 0.88 ~ 1.28
  turnMul: number;         // 0.88 ~ 1.28
  sensorMul: number;       // 0.84 ~ 1.40
  supplyMul: number;       // 0.84 ~ 1.35
  moraleResilience: number;// 0.84 ~ 1.36
  fighterMul?: number;     // 0.90 ~ 1.30（空战/舰载机加成，波布兰/高尼夫等王牌副官显著提升）
}

export type TacticalRoleHint = 'main' | 'flanker' | 'raider' | 'guardian';

/** 由提督 28 标签 + 7 维属性推导出的完整战术个性包 */
export interface AdmiralTacticalProfile {
  admiralId: number;
  admiralName: string;
  preferredFormation: V2FormationType;
  role: TacticalRoleHint;
  aggression: number;        // 0.25 ~ 0.96
  adaptRate: number;         // 0.35 ~ 0.96
  flankTendency: number;     // 0.15 ~ 0.95
  retreatThreshold: number;  // 0.12 ~ 0.48
  styleSummary: string;
  mods: AdmiralTacticalMods;
  openingCry: string;
}

/** 战术拐点上下文（用于每 25~35s 或突发事件调用） */
export interface TacticalIntentContext {
  admiral: AdmiralProfile;
  fleetAliveRatio: number;
  enemyAliveRatio: number;
  supplyRatio: number;
  moraleRatio: number;
  currentFormation: V2FormationType;
  enemyMainFormation: V2FormationType | null;
  fortressThreat: boolean;
  elapsedSec: number;
}

export interface TacticalIntentDecision {
  preferredFormation: V2FormationType;
  stance: 'advance' | 'flank' | 'hold' | 'raid_supply' | 'regroup';
  aggressionDelta: number;
  battleCry?: string;
  source: 'rule' | 'llm';
}

/** 战略回合决策上下文（M2/M5 复用） */
export interface StrategicTurnContext {
  monthIndex: number;
  faction: V2Faction;
  commander: AdmiralProfile;
  summaryText: string;
  availableTargets: Array<{ nodeId: number; name: string; powerRatio: number; isCapitalOrFortress: boolean }>;
}

export interface StrategicDecision {
  action: 'attack' | 'defend' | 'reinforce' | 'hold';
  targetNodeId?: number;
  radioMessage: string;
  source: 'rule' | 'llm';
}

/** 人际拜访/军议/献策/军令对话上下文 */
export interface DialogueContext {
  speaker: AdmiralProfile;
  listenerName: string;
  listenerRank?: string;
  affinity: number;
  occasion: 'visit' | 'mentor' | 'council' | 'promotion_recommend' | 'staff_proposal' | 'directive_review';
  topicSummary: string;
}

export interface DialogueResponse {
  text: string;
  affinityDelta: number;
  source: 'rule' | 'llm';
  latencyMs?: number;
  modelLabel?: string;
  fallbackReason?: string;
}

/** 域 ①：双阵营最高统帅月度战役总方针上下文 */
export interface CampaignDoctrineContext {
  dateLabel: string;
  faction: V2Faction;
  supremeCommander: AdmiralProfile;
  ownedSystemsCount: number;
  enemySystemsCount: number;
  totalFleets: number;
  totalShips: number;
  fezzanPassageOpen: boolean;
  frontlineTargets: Array<{ nodeId: number; name: string; isFortressOrCapital: boolean; enemyPresent: boolean }>;
}

export interface CampaignDoctrineDecision {
  strategyTitle: string;
  objectiveText: string;
  priorityNodeId: number | null;
  source: 'rule' | 'llm';
}

/** 域 ⑤：银河战史编年官评注上下文 */
export interface WarChronicleContext {
  dateLabel: string;
  headline: string;
  summaryFacts: string;
  kind: 'battle' | 'fortress' | 'if_fork' | 'doctrine';
}

export interface WarChronicleResponse {
  commentary: string;
  source: 'rule' | 'llm';
}

/** 星球突发事件导演上下文（M4/M5 复用） */
export interface PlanetEventContext {
  planetName: string;
  faction: V2Faction;
  economy: number;
  security: number;
  morale: number;
  officerName: string;
  officerRank: string;
}

export interface PlanetEventDecision {
  title: string;
  description: string;
  choices: Array<{
    label: string;
    effectHint: string;
    economyDelta: number;
    securityDelta: number;
    moraleDelta: number;
    meritDelta: number;
  }>;
  source: 'rule' | 'llm';
}

/** 统一 AI 大脑接口（RuleBrain 与 LLMBrain 共用，覆盖五大职责域） */
export interface ICommanderBrain {
  readonly id: 'rule' | 'llm';
  deriveTacticalProfile(admiral: AdmiralProfile): AdmiralTacticalProfile;
  decideTacticalIntent(ctx: TacticalIntentContext): Promise<TacticalIntentDecision>;
  decideStrategicTurn(ctx: StrategicTurnContext): Promise<StrategicDecision>;
  decideCampaignDoctrine(ctx: CampaignDoctrineContext): Promise<CampaignDoctrineDecision>;
  generateDialogue(ctx: DialogueContext): Promise<DialogueResponse>;
  generatePlanetEvent(ctx: PlanetEventContext): Promise<PlanetEventDecision>;
  writeWarChronicle(ctx: WarChronicleContext): Promise<WarChronicleResponse>;
}
