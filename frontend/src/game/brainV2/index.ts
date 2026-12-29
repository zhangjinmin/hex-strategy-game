/**
 * brainV2/index.ts — AI 决策大脑统一注册与调度入口（RuleBrain ↔ LLMBrain 热插拔 + 0ms 降级）
 *
 * - 未开启外部 AI 或对应域开关关闭时：0ms 直接走本地 RuleBrain；
 * - 开启外部 AI 后：按域名路由至 LLMBrain，附带超时与异常兜底，任何失败瞬间回落 RuleBrain 不阻塞游戏！
 */

import { defaultRuleBrain } from './ruleBrain';
import { LLMBrain, testBrainConnection, type BrainConnectionTestResult } from './llmBrain';
import {
  DEFAULT_BRAIN_LLM_CONFIG,
  type AdmiralProfile,
  type AdmiralTacticalProfile,
  type BrainLLMConfig,
  type CampaignDoctrineContext,
  type CampaignDoctrineDecision,
  type DialogueContext,
  type DialogueResponse,
  type ICommanderBrain,
  type PlanetEventContext,
  type PlanetEventDecision,
  type StrategicDecision,
  type StrategicTurnContext,
  type TacticalIntentContext,
  type TacticalIntentDecision,
  type WarChronicleContext,
  type WarChronicleResponse,
} from './types';

let currentConfig: BrainLLMConfig = {
  ...DEFAULT_BRAIN_LLM_CONFIG,
  domains: { ...DEFAULT_BRAIN_LLM_CONFIG.domains },
};

const defaultLLMBrain = new LLMBrain(() => currentConfig);
let activeBrain: ICommanderBrain = defaultRuleBrain;

export function getActiveBrain(): ICommanderBrain {
  return activeBrain;
}

export function setActiveBrain(brain: ICommanderBrain): void {
  activeBrain = brain;
}

export function getBrainConfig(): BrainLLMConfig {
  return currentConfig;
}

export function isLLMBrainActive(): boolean {
  return currentConfig.enabled && activeBrain.id === 'llm';
}

export function updateBrainConfig(patch: Partial<BrainLLMConfig>): void {
  currentConfig = {
    ...currentConfig,
    ...patch,
    domains: {
      ...currentConfig.domains,
      ...(patch.domains ?? {}),
    },
  };
  activeBrain = currentConfig.enabled ? defaultLLMBrain : defaultRuleBrain;
}

/** 同步推导提督战术画像（始终走极速纯计算，不阻塞 60fps 帧循环） */
export function deriveAdmiralTacticalProfile(admiral: AdmiralProfile): AdmiralTacticalProfile {
  return activeBrain.deriveTacticalProfile(admiral);
}

async function withTimeoutFallback<T>(
  enabled: boolean,
  runPrimary: () => Promise<T>,
  runFallback: (errMsg?: string) => Promise<T>,
  timeoutOverrideMs?: number,
): Promise<T> {
  if (!enabled || !currentConfig.enabled || activeBrain.id !== 'llm') {
    return runFallback();
  }
  const baseMs = timeoutOverrideMs ?? (currentConfig.timeoutMs || 4500);
  const timeoutMs = Math.max(1500, Math.min(20000, baseMs));
  try {
    return await Promise.race([
      runPrimary(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`请求超时(>${timeoutMs}ms)`)), timeoutMs),
      ),
    ]);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err || 'llm_error');
    return runFallback(reason);
  }
}

/** 域 ②：3D 战术开局 / 30s 拐点宏意图与战场喊话（0ms 降级 RuleBrain） */
export async function safeDecideTacticalIntent(ctx: TacticalIntentContext): Promise<TacticalIntentDecision> {
  const on = currentConfig.domains.tacticalCommander ?? currentConfig.domains.strategicAndTactical;
  return withTimeoutFallback(
    on,
    () => activeBrain.decideTacticalIntent(ctx),
    () => defaultRuleBrain.decideTacticalIntent(ctx),
  );
}

/** 域 ①A：战略大地图舰队出征/防卫决策（0ms 降级 RuleBrain） */
export async function safeDecideStrategicTurn(ctx: StrategicTurnContext): Promise<StrategicDecision> {
  const on = currentConfig.domains.supremeStrategy ?? currentConfig.domains.strategicAndTactical;
  return withTimeoutFallback(
    on,
    () => activeBrain.decideStrategicTurn(ctx),
    () => defaultRuleBrain.decideStrategicTurn(ctx),
  );
}

/** 域 ①B：双阵营最高统帅部月度战役总方针（0ms 降级 RuleBrain） */
export async function safeDecideCampaignDoctrine(ctx: CampaignDoctrineContext): Promise<CampaignDoctrineDecision> {
  const on = currentConfig.domains.supremeStrategy ?? currentConfig.domains.strategicAndTactical;
  return withTimeoutFallback(
    on,
    () => activeBrain.decideCampaignDoctrine(ctx),
    () => defaultRuleBrain.decideCampaignDoctrine(ctx),
    Math.max(currentConfig.timeoutMs || 4500, 8000),
  );
}

/** 域 ③：官邸拜访 / 拜师 / 军议辩论 / 献策审批 / 军令验收活对话（放宽超时至 >=9500ms） */
export async function safeGenerateDialogue(ctx: DialogueContext): Promise<DialogueResponse> {
  const dialogueTimeout = Math.max(currentConfig.timeoutMs || 4500, 9500);
  return withTimeoutFallback(
    currentConfig.domains.dialogueAndCouncil,
    () => activeBrain.generateDialogue(ctx),
    async (errMsg) => {
      const fb = await defaultRuleBrain.generateDialogue(ctx);
      if (errMsg && currentConfig.enabled && currentConfig.domains.dialogueAndCouncil) {
        return { ...fb, fallbackReason: errMsg };
      }
      return fb;
    },
    dialogueTimeout,
  );
}

/** 域 ④：星球与朝局突发事件动态叙事导演（0ms 降级 RuleBrain） */
export async function safeGeneratePlanetEvent(ctx: PlanetEventContext): Promise<PlanetEventDecision> {
  return withTimeoutFallback(
    currentConfig.domains.planetEventDirector,
    () => activeBrain.generatePlanetEvent(ctx),
    () => defaultRuleBrain.generatePlanetEvent(ctx),
  );
}

/** 域 ⑤：重大战局与 IF 分岔「后世银河战史编年官」评注（0ms 降级 RuleBrain） */
export async function safeWriteWarChronicle(ctx: WarChronicleContext): Promise<WarChronicleResponse> {
  const on = currentConfig.domains.warHistorian ?? true;
  return withTimeoutFallback(
    on,
    () => activeBrain.writeWarChronicle(ctx),
    () => defaultRuleBrain.writeWarChronicle(ctx),
    Math.max(currentConfig.timeoutMs || 4500, 8000),
  );
}

export { testBrainConnection, type BrainConnectionTestResult };
export * from './types';
export { RuleBrain, defaultRuleBrain, computeAdmiralMods } from './ruleBrain';
export { LLMBrain } from './llmBrain';
