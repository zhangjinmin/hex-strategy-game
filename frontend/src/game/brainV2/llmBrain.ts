/**
 * brainV2/llmBrain.ts — 统一 OpenAI Chat Completions 兼容外部 AI 大脑（云端 API / 本机 Ollama 通用）
 *
 * 严格遵循安全与性能边界：
 * 1. 绝不在控制台/日志打印 apiKey 或 Authorization 头；
 * 2. 所有请求带 AbortController 超时控制，任何网络失败/格式错误均抛出异常交由 brainV2/index.ts 0ms 回落 RuleBrain；
 * 3. 返回值严格走白名单与数值钳制校验，杜绝 LLM 幻觉破坏战局数值或阵型枚举；
 * 4. 战术画像 deriveTacticalProfile 始终同步走纯计算，绝不阻塞 60fps 渲染循环。
 */

import { TAG_META_MAP } from '../../config/tagConfig';
import type { V2FormationType } from '../tacticalV2/types';
import { defaultRuleBrain } from './ruleBrain';
import type {
  AdmiralProfile,
  AdmiralTacticalProfile,
  BrainLLMConfig,
  CampaignDoctrineContext,
  CampaignDoctrineDecision,
  DialogueContext,
  DialogueResponse,
  ICommanderBrain,
  PlanetEventContext,
  PlanetEventDecision,
  StrategicDecision,
  StrategicTurnContext,
  TacticalIntentContext,
  TacticalIntentDecision,
  WarChronicleContext,
  WarChronicleResponse,
} from './types';

const VALID_FORMATIONS: ReadonlySet<V2FormationType> = new Set([
  'wedge', 'line', 'spindle', 'circle', 'square',
]);
const VALID_STANCES: ReadonlySet<TacticalIntentDecision['stance']> = new Set([
  'advance', 'flank', 'hold', 'raid_supply', 'regroup',
]);
const VALID_STRAT_ACTIONS: ReadonlySet<StrategicDecision['action']> = new Set([
  'attack', 'defend', 'reinforce', 'hold',
]);

function normalizeChatCompletionsUrl(baseUrl: string): string {
  const clean = (baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return 'http://127.0.0.1:11434/v1/chat/completions';
  if (/\/chat\/completions$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/chat/completions`;
  // 对齐 DeepSeek 官方接口文档 (https://api-docs.deepseek.com/zh-cn/)：
  // OpenAI 兼容 base_url = https://api.deepseek.com，官方直连路径为 /chat/completions
  if (/^https?:\/\/api\.deepseek\.com$/i.test(clean)) {
    return `${clean}/chat/completions`;
  }
  return `${clean}/v1/chat/completions`;
}

function formatAdmiralPersona(adm: AdmiralProfile): string {
  const tagLabels = (adm.tags || [])
    .map((t) => TAG_META_MAP[t]?.label || t)
    .slice(0, 8)
    .join('、');
  const fac = adm.faction === 'empire' ? '银河帝国' : '自由行星同盟';
  const s = adm.stats;
  return [
    `姓名：${adm.name}（${fac} · ${adm.rankName} · 旗舰：${adm.flagshipName || '制式旗舰'}）`,
    `七维能力：统率${s.command}/运营${s.operations}/情报${s.intelligence}/机动${s.mobility}/攻击${s.attack}/防御${s.defense}/战术${s.tactics}`,
    `性格与战术标签：${tagLabels || '平衡稳健'}`,
    `相性${adm.compatibility} / 野心${adm.ambition} / 义理${adm.righteousness}`,
  ].join('\n');
}

function extractJsonObject(raw: string): Record<string, unknown> {
  // 兼容本地 Ollama / 思考模型在正文中输出 <think>...</think> 推理标签
  const stripped = (raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = stripped.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : stripped;
  try {
    const direct = JSON.parse(candidate);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // 尝试截取首个最外层 JSON 对象
  }
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      throw new Error(`llm_invalid_json:${candidate.slice(0, 60)}`);
    }
  }
  throw new Error(`llm_invalid_json:${candidate.slice(0, 60)}`);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function isDeepSeekEndpointOrModel(url: string, model: string): boolean {
  return /deepseek\.com/i.test(url) || /^deepseek[-_]/i.test(model);
}

async function callOpenAIChatJson(
  config: BrainLLMConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens = 640,
  opts?: { temperature?: number; timeoutOverrideMs?: number },
): Promise<Record<string, unknown>> {
  const url = normalizeChatCompletionsUrl(config.baseUrl);
  const model = (config.model || '').trim() || 'qwen2.5:14b';
  const timeoutMs = clampNum(opts?.timeoutOverrideMs ?? config.timeoutMs, 1500, 20000, 4500);
  const temperature = clampNum(opts?.temperature ?? 0.85, 0, 1.8, 0.85);
  const useDeepSeekFastMode = isDeepSeekEndpointOrModel(url, model);

  const sendOnce = async (withThinkingDisable: boolean, withJsonFormat: boolean): Promise<Response> => {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const key = (config.apiKey || '').trim();
    if (key.length > 0) {
      headers.Authorization = `Bearer ${key}`;
    }

    const reqBody: Record<string, unknown> = {
      model,
      stream: false,
      temperature,
      max_tokens: Math.max(maxTokens, 512),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };
    if (withThinkingDisable) {
      // 对齐 DeepSeek 官方文档 (guides/thinking_mode)：
      // deepseek-flash / deepseek-v4-pro 默认开启思考模式，关闭需显式传 thinking:{type:'disabled'}
      // 且不可同时传递 reasoning_effort 以防参数冲突。
      reqBody.thinking = { type: 'disabled' };
    }
    if (withJsonFormat) {
      reqBody.response_format = { type: 'json_object' };
    }

    try {
      return await fetch(url, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(reqBody),
      });
    } finally {
      globalThis.clearTimeout(timer);
    }
  };

  const parseResponse = async (resp: Response): Promise<{ ok: true; obj: Record<string, unknown> } | { ok: false; code: string }> => {
    if (!resp.ok) {
      let detail = '';
      try {
        const errJson = await resp.json() as any;
        detail = String(errJson?.error?.message || errJson?.message || '').trim().slice(0, 100);
      } catch {
        // 忽略非 JSON 错误体
      }
      return { ok: false, code: `llm_http_${resp.status}${detail ? `:${detail}` : ''}` };
    }

    const payload = await resp.json() as any;
    const msg = payload?.choices?.[0]?.message;
    const content: string = typeof msg?.content === 'string' ? msg.content : '';
    if (!content.trim()) {
      const hasReasoning = typeof msg?.reasoning_content === 'string' && msg.reasoning_content.trim().length > 0;
      return { ok: false, code: hasReasoning ? 'llm_reasoning_exhausted' : 'llm_empty_content' };
    }
    return { ok: true, obj: extractJsonObject(content) };
  };

  let resp = await sendOnce(useDeepSeekFastMode, useDeepSeekFastMode);
  // 若第三方中转站不识别 DeepSeek 官方 thinking 字段返回 400，退回标准 OpenAI 请求重试一次
  if (!resp.ok && resp.status === 400 && useDeepSeekFastMode) {
    resp = await sendOnce(false, false);
  }
  const first = await parseResponse(resp);
  if (first.ok) return first.obj;

  // 对齐 DeepSeek 官方 JSON Output 规范 (guides/json_mode)：
  // 若启用 json_object 时服务端因输出非 JSON 而用 U+0020 空格替换导致 content 为空，自动关闭 response_format 重试一次！
  if (first.code === 'llm_empty_content' && useDeepSeekFastMode) {
    const retryResp = await sendOnce(true, false);
    const second = await parseResponse(retryResp);
    if (second.ok) return second.obj;
    throw new Error(second.code);
  }
  throw new Error(first.code);
}

export interface BrainConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  modelUsed: string;
  sampleReply?: string;
  error?: string;
}

/** 设置页一键连通性测速（绝不打印或回传 apiKey，且如实反馈根因不掩盖真实错误） */
export async function testBrainConnection(config: BrainLLMConfig): Promise<BrainConnectionTestResult> {
  const t0 = performance.now();
  const modelUsed = (config.model || '').trim() || 'qwen2.5:14b';
  const effectiveTimeout = Math.max(config.timeoutMs || 4500, 8000);
  try {
    const obj = await callOpenAIChatJson(
      { ...config, timeoutMs: effectiveTimeout },
      '你是《银河英雄传说》战术通信测试节点。请严格仅输出 JSON 对象：{"ok":true,"echo":"不超过12字银英风格应答"}',
      '请回复通信校验报文 JSON。',
      512,
    );
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    const echo = typeof obj.echo === 'string' && obj.echo.trim() ? obj.echo.trim().slice(0, 24) : '战术回路已接通';
    return { ok: true, latencyMs, modelUsed, sampleReply: echo };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    const errName = err instanceof Error ? err.name : '';
    const rawMsg = err instanceof Error ? err.message : String(err || '连接失败');
    let friendly: string;
    if (errName === 'AbortError' || /abort/i.test(rawMsg)) {
      friendly = `请求超时（>${effectiveTimeout}ms，可适当调大超时阈值）`;
    } else if (rawMsg.startsWith('llm_http_')) {
      const body = rawMsg.slice('llm_http_'.length);
      const colonIdx = body.indexOf(':');
      const code = colonIdx >= 0 ? body.slice(0, colonIdx) : body;
      const detail = colonIdx >= 0 ? body.slice(colonIdx + 1) : '';
      const hintMap: Record<string, string> = {
        '400': '请求参数或模型名不被接受',
        '401': 'API Key 鉴权失败，请检查密钥是否正确',
        '402': '账户余额不足，请检查平台配额',
        '404': '接口路径或模型名不存在',
        '429': '请求频率超限或额度用尽',
      };
      friendly = `HTTP ${code}（${hintMap[code] || '服务端拒绝'}${detail ? `：${detail}` : ''}）`;
    } else if (rawMsg === 'llm_reasoning_exhausted') {
      friendly = '接口已通，但模型深度思考耗尽了 Token 未输出正文（已自动补足并建议检查模型是否支持关闭思考）';
    } else if (rawMsg === 'llm_empty_content') {
      friendly = '接口已连通（HTTP 200），但模型返回正文为空';
    } else if (rawMsg.startsWith('llm_invalid_json')) {
      const preview = rawMsg.slice('llm_invalid_json:'.length);
      friendly = `接口已连通，但未返回合法 JSON${preview ? `（返回片段：${preview}）` : ''}`;
    } else {
      friendly = `网络无法连通（${rawMsg}；请检查网络、代理、Base URL 或本机 Ollama 是否启动）`;
    }
    return { ok: false, latencyMs, modelUsed, error: friendly };
  }
}

export class LLMBrain implements ICommanderBrain {
  public readonly id = 'llm' as const;
  private readonly getConfig: () => BrainLLMConfig;

  constructor(getConfig: () => BrainLLMConfig) {
    this.getConfig = getConfig;
  }

  public deriveTacticalProfile(admiral: AdmiralProfile): AdmiralTacticalProfile {
    return defaultRuleBrain.deriveTacticalProfile(admiral);
  }

  public async decideTacticalIntent(ctx: TacticalIntentContext): Promise<TacticalIntentDecision> {
    const cfg = this.getConfig();
    const sys = [
      '你是《银河英雄传说》3D 宇宙舰队战术指挥 AI。请严格代入该提督性格、标签与战况，仅输出合法 JSON 对象，禁止额外解释。',
      '字段约束：preferredFormation ∈ {"wedge","line","spindle","circle","square"}；stance ∈ {"advance","flank","hold","raid_supply","regroup"}；aggressionDelta ∈ [-0.25,0.25]；battleCry 不超过26字简体中文喊话。',
      '示例 JSON：{"preferredFormation":"wedge","stance":"flank","aggressionDelta":0.12,"battleCry":"全舰队加速左翼迂回，撕裂敌军侧翼！"}',
    ].join('\n');

    const user = [
      formatAdmiralPersona(ctx.admiral),
      `当前战况（已激战 ${Math.round(ctx.elapsedSec)} 秒）：`,
      `我军存活 ${(ctx.fleetAliveRatio * 100).toFixed(0)}%，敌军存活 ${(ctx.enemyAliveRatio * 100).toFixed(0)}%，补给 ${(ctx.supplyRatio * 100).toFixed(0)}%，士气 ${(ctx.moraleRatio * 100).toFixed(0)}%`,
      `我方当前阵型：${ctx.currentFormation}；敌方主力阵型：${ctx.enemyMainFormation ?? '未知'}；要塞主炮威胁：${ctx.fortressThreat ? '极高' : '无'}`,
      '请输出下一步战术拐点意图 JSON：',
    ].join('\n');

    const obj = await callOpenAIChatJson(cfg, sys, user, 512);
    const formation = VALID_FORMATIONS.has(obj.preferredFormation as V2FormationType)
      ? (obj.preferredFormation as V2FormationType)
      : ctx.currentFormation;
    const stance = VALID_STANCES.has(obj.stance as TacticalIntentDecision['stance'])
      ? (obj.stance as TacticalIntentDecision['stance'])
      : 'advance';
    const aggressionDelta = clampNum(obj.aggressionDelta, -0.25, 0.25, 0);
    const battleCry = typeof obj.battleCry === 'string' && obj.battleCry.trim()
      ? obj.battleCry.trim().slice(0, 36)
      : undefined;

    return {
      preferredFormation: formation,
      stance,
      aggressionDelta,
      battleCry,
      source: 'llm',
    };
  }

  public async decideStrategicTurn(ctx: StrategicTurnContext): Promise<StrategicDecision> {
    const cfg = this.getConfig();
    const sys = [
      '你是《银河英雄传说》银河大战略司令官 AI。根据提督人设与备选星系战力比，仅输出合法 JSON：',
      '示例 JSON：{"action":"attack","targetNodeId":6,"radioMessage":"战机已至，全舰队即刻向亚斯提星域跃迁！"}',
      'action 必须为 "attack" | "defend" | "reinforce" | "hold" 之一，无攻势目标时 targetNodeId 为 null。',
    ].join('\n');

    const targetsText = ctx.availableTargets
      .map((t) => `nodeId=${t.nodeId}「${t.name}」我敌兵力比=${t.powerRatio.toFixed(2)}${t.isCapitalOrFortress ? '(要冲/首都)' : ''}`)
      .join('；');

    const user = [
      formatAdmiralPersona(ctx.commander),
      `当前态势：${ctx.summaryText}`,
      `候选目标星系：${targetsText || '无邻接敌星'}`,
      '请给出战略决策 JSON：',
    ].join('\n');

    const obj = await callOpenAIChatJson(cfg, sys, user, 512);
    const action = VALID_STRAT_ACTIONS.has(obj.action as StrategicDecision['action'])
      ? (obj.action as StrategicDecision['action'])
      : 'hold';
    const validIds = new Set(ctx.availableTargets.map((t) => t.nodeId));
    const parsedTarget = Number(obj.targetNodeId);
    const targetNodeId = action === 'attack' && validIds.has(parsedTarget)
      ? parsedTarget
      : (action === 'attack' ? ctx.availableTargets[0]?.nodeId : undefined);
    const radioMessage = typeof obj.radioMessage === 'string' && obj.radioMessage.trim()
      ? obj.radioMessage.trim().slice(0, 48)
      : `【${ctx.commander.name}】全舰队按既定战略方案行动！`;

    return {
      action,
      targetNodeId,
      radioMessage,
      source: 'llm',
    };
  }

  public async generateDialogue(ctx: DialogueContext): Promise<DialogueResponse> {
    const cfg = this.getConfig();
    const t0 = performance.now();
    const occasionCn: Record<DialogueContext['occasion'], string> = {
      visit: '官邸拜访寒暄与时局密谈',
      mentor: '请教兵法与指挥心得（拜师学艺）',
      council: '统帅部军议辩论与战略表态',
      promotion_recommend: '恳请联名保荐晋升',
      staff_proposal: '舰队参谋副官向司令献策审批',
      directive_review: '长官验收下属月度军令并嘉许点评',
    };
    const sys = [
      '你是《银河英雄传说》角色对话引擎。请完全贴合该人物的性格、阵营口吻、军阶上下级关系与当前亲密度，写出 2~3 句有银英太空歌剧厚重感的自然对白（75~150字简体中文），严格仅输出合法 JSON，禁止多余说明。',
      '示例 JSON：{"text":"请坐吧。你在前线驻地递交的那份补给调度报告我已看过，思路颇为老道。如今伊谢尔伦回廊风声日紧，基层像你这样务实的军官弥足珍贵，日后在军中若有难处，不妨直言。","affinityDelta":8}',
    ].join('\n');
    const listenerLabel = ctx.listenerRank ? `${ctx.listenerName}（军衔：${ctx.listenerRank}）` : ctx.listenerName;
    const user = [
      formatAdmiralPersona(ctx.speaker),
      `来访者：${listenerLabel}（当前亲密度：${ctx.affinity}/100）`,
      `场合：${occasionCn[ctx.occasion]} · 议题：${ctx.topicSummary}`,
      '请输出严格合法的 JSON 对话结果：',
    ].join('\n');

    const obj = await callOpenAIChatJson(cfg, sys, user, 640, {
      temperature: 1.15,
      timeoutOverrideMs: Math.max(cfg.timeoutMs || 4500, 9500),
    });
    const rawText = typeof obj.text === 'string' && obj.text.trim()
      ? obj.text.trim().slice(0, 220)
      : '';
    if (!rawText) throw new Error('llm_empty_dialogue');
    const text = rawText.startsWith('「') ? rawText : `「${rawText}」`;
    const affinityDelta = Math.round(clampNum(obj.affinityDelta, 4, 14, 8));
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    return {
      text,
      affinityDelta,
      source: 'llm',
      latencyMs,
      modelLabel: (cfg.model || 'llm').trim(),
    };
  }

  public async generatePlanetEvent(ctx: PlanetEventContext): Promise<PlanetEventDecision> {
    const cfg = this.getConfig();
    const fac = ctx.faction === 'empire' ? '银河帝国' : '自由行星同盟';
    const sys = [
      '你是《银河英雄传说》星球治理突发事件叙事导演。请结合驻地经济、治安、民心创作一桩富有银英政治与太空歌剧色彩的突发治理急报，严格仅输出纯 JSON：',
      '{"title":"不超过22字标题","description":"不超过90字事件经过","choices":[{"label":"选项文案(<=20字)","effectHint":"效果预告","economyDelta":-8到12,"securityDelta":-8到14,"moraleDelta":-8到12,"meritDelta":40到110}]}',
      'choices 数组必须包含 2 到 3 个有取舍张力的选项。',
    ].join('\n');
    const user = [
      `驻地星系：${ctx.planetName}（隶属${fac}）`,
      `当前指标：繁荣${ctx.economy}% · 治安${ctx.security}% · 民心${ctx.morale}%`,
      `值守军官：${ctx.officerName}（${ctx.officerRank}）`,
      '请生成突发治理急报 JSON：',
    ].join('\n');

    const obj = await callOpenAIChatJson(cfg, sys, user, 768);
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 28) : '';
    const description = typeof obj.description === 'string' && obj.description.trim() ? obj.description.trim().slice(0, 140) : '';
    const rawChoices = Array.isArray(obj.choices) ? obj.choices : [];
    if (!title || !description || rawChoices.length < 2) {
      throw new Error('llm_invalid_planet_event');
    }

    const choices = rawChoices.slice(0, 3).map((c: any) => ({
      label: typeof c?.label === 'string' && c.label.trim() ? c.label.trim().slice(0, 26) : '依法稳妥处置',
      effectHint: typeof c?.effectHint === 'string' && c.effectHint.trim() ? c.effectHint.trim().slice(0, 42) : '按驻地军规稳步处置',
      economyDelta: Math.round(clampNum(c?.economyDelta, -10, 14, 2)),
      securityDelta: Math.round(clampNum(c?.securityDelta, -10, 14, 4)),
      moraleDelta: Math.round(clampNum(c?.moraleDelta, -10, 14, 3)),
      meritDelta: Math.round(clampNum(c?.meritDelta, 35, 120, 65)),
    }));

    return {
      title,
      description,
      choices,
      source: 'llm',
    };
  }

  public async decideCampaignDoctrine(ctx: CampaignDoctrineContext): Promise<CampaignDoctrineDecision> {
    const cfg = this.getConfig();
    const fac = ctx.faction === 'empire' ? '银河帝国' : '自由行星同盟';
    const sys = [
      '你是《银河英雄传说》最高统帅部月度战役总规划 AI。请代入最高统帅的性格、阵营处境与前线态势，制定本月战役总方针，严格仅输出合法 JSON：',
      '示例 JSON：{"strategyTitle":"佯攻伊谢尔伦 · 蓄力费沙侧翼","objectiveText":"命前线两支舰队在亚斯提保持高压牵制，同时要求兵工厂优先补齐高速战舰，待费沙通道明朗后一举合围。","priorityNodeId":6}',
      'strategyTitle 不超过 18 字，objectiveText 45~95 字简体中文，priorityNodeId 必须取自候选星系 nodeId 或 null。',
    ].join('\n');
    const targets = ctx.frontlineTargets
      .map((t) => `nodeId=${t.nodeId}「${t.name}」${t.isFortressOrCapital ? '(要冲/首都)' : ''}${t.enemyPresent ? '[敌主力在场]' : ''}`)
      .join('；');
    const user = [
      `日期：${ctx.dateLabel} · 阵营：${fac}`,
      formatAdmiralPersona(ctx.supremeCommander),
      `当前版图：我方 ${ctx.ownedSystemsCount} 星 / 敌方 ${ctx.enemySystemsCount} 星 · 现役 ${ctx.totalFleets} 支舰队（共 ${ctx.totalShips.toLocaleString()} 艘）· 费沙回廊：${ctx.fezzanPassageOpen ? '已通行' : '未开放'}`,
      `前线候选目标：${targets || '无直接前线目标'}`,
      '请输出本月战役总方针 JSON：',
    ].join('\n');

    const obj = await callOpenAIChatJson(cfg, sys, user, 512);
    const strategyTitle = typeof obj.strategyTitle === 'string' && obj.strategyTitle.trim()
      ? obj.strategyTitle.trim().slice(0, 24)
      : '整军经武 · 伺机破局';
    const objectiveText = typeof obj.objectiveText === 'string' && obj.objectiveText.trim()
      ? obj.objectiveText.trim().slice(0, 140)
      : '';
    if (!objectiveText) throw new Error('llm_empty_doctrine');
    const validIds = new Set(ctx.frontlineTargets.map((t) => t.nodeId));
    const pid = Number(obj.priorityNodeId);
    return {
      strategyTitle,
      objectiveText,
      priorityNodeId: validIds.has(pid) ? pid : (ctx.frontlineTargets[0]?.nodeId ?? null),
      source: 'llm',
    };
  }

  public async writeWarChronicle(ctx: WarChronicleContext): Promise<WarChronicleResponse> {
    const cfg = this.getConfig();
    const sys = [
      '你是《银河英雄传说》原著风格「后世银河战史编年官」。请用冷静、典雅、富有历史纵深感的太空史诗笔调（80~145字简体中文），对刚发生的战局或历史分岔撰写一段战史评注，严格仅输出合法 JSON：',
      '示例 JSON：{"commentary":"宇宙历796年2月的亚斯提星域之战，后世史家常视为双雄时代正式揭幕的钟声。此役不仅暴露了同盟军在分兵合围上的僵化，更令帝国旧贵族首次意识到金发青年的锋芒已不可遏制。"}',
    ].join('\n');
    const user = [
      `历史日期：${ctx.dateLabel}`,
      `事件标题：${ctx.headline}`,
      `战史事实：${ctx.summaryFacts}`,
      '请撰写后世战史评注 JSON：',
    ].join('\n');
    const obj = await callOpenAIChatJson(cfg, sys, user, 512, { temperature: 1.05 });
    const commentary = typeof obj.commentary === 'string' && obj.commentary.trim()
      ? obj.commentary.trim().slice(0, 220)
      : '';
    if (!commentary) throw new Error('llm_empty_chronicle');
    return { commentary, source: 'llm' };
  }
}
