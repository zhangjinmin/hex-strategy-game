/**
 * brainV2/ruleBrain.ts — 零延迟离线规则 AI 大脑（完整消费 28 维标签 + 7 维属性 + 相性）
 *
 * 既是「不接入外部大模型」时的完整高质量默认策略大脑，也是 M5 LLMBrain 超时/异常时的 0ms 无痕降级底座。
 */

import { MILITARY_STYLE_PARAMS, TAG_META_MAP } from '../../config/tagConfig';
import { resolveAdmiralStyleTag } from '../../config/admiralDoctrine';
import type { AdmiralTag, MilitaryTag } from '../../types/game';
import { counterFormationAgainst } from '../tacticalV2/aiCommander';
import type { V2FormationType } from '../tacticalV2/types';
import type {
  AdmiralProfile,
  AdmiralTacticalMods,
  AdmiralTacticalProfile,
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
  TacticalRoleHint,
  WarChronicleContext,
  WarChronicleResponse,
} from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mapStat(statValue: number, lo: number, hi: number): number {
  const t = clamp((statValue - 20) / 80, 0, 1);
  return lo + (hi - lo) * t;
}

/** 支持副官团叠加后突破 100 上限（100..124 缓坡延伸，令莱因哈特/杨威利配名参谋依旧收益显著） */
function mapStatWithStaffCeiling(statValue: number, lo: number, hiAt100: number, extraAt124: number): number {
  if (statValue <= 100) return mapStat(statValue, lo, hiAt100);
  const over = clamp((statValue - 100) / 24, 0, 1);
  return hiAt100 + extraAt124 * over;
}

const FAMOUS_OPENING_CRIES: Record<string, string> = {
  '莱因哈特': '全舰前进！让宇宙见证常胜之剑的锋芒！',
  '杨威利': '唉，真不想打仗啊……各位，按预定方案稳步迎击吧。',
  '米达麦亚': '全速突进！疾风之狼不会给敌人喘息的机会！',
  '罗严塔尔': '右翼展翼推进，把敌人的阵脚彻底撕碎。',
  '吉尔菲艾斯': '保持阵型与通讯联络，精准火力覆盖目标空域。',
  '比克古': '老骨头还没生锈，守住战线，绝不后退半步！',
  '亚典波罗': '那就是不败魔术师教出来的游击战——打完就跑，别被咬住！',
  '毕典菲尔特': '黑色枪骑兵全速突击！把敢挡路的家伙统统碾碎！',
  '梅尔卡兹': '稳扎稳打，严防侧翼漏洞，以老练的阵法压制对手。',
  '缪拉': '铁壁之阵展开，掩护友军稳步推进。',
  '奥贝斯坦': '感情用事毫无意义，以最小代价换取最大战略收益。',
};

function resolveOpeningCry(admiral: AdmiralProfile, styleTag: MilitaryTag | null): string {
  if (FAMOUS_OPENING_CRIES[admiral.name]) {
    return `【${admiral.name}】「${FAMOUS_OPENING_CRIES[admiral.name]}」`;
  }
  const tags = admiral.tags || [];
  if (styleTag === 'frontal_assault' || tags.includes('aggressive')) {
    return `【${admiral.name}】「全舰队主炮充能，正面击穿敌阵！」`;
  }
  if (styleTag === 'mobile_raid') {
    return `【${admiral.name}】「机动编队散开，切入敌军侧翼与补给线！」`;
  }
  if (styleTag === 'counter_defense' || styleTag === 'cautious') {
    return `【${admiral.name}】「收缩防线，诱敌深入后再行反击。」`;
  }
  if (styleTag === 'firepower') {
    return `【${admiral.name}】「保持最佳射距，用炮火风暴覆盖敌舰队！」`;
  }
  if (styleTag === 'logistics_focus') {
    return `【${admiral.name}】「确保运输航道与中继站畅通，持久战必胜！」`;
  }
  if (styleTag === 'intel_focus') {
    return `【${admiral.name}】「先遣侦察与电子压制就位，掌握情报即掌握胜局。」`;
  }
  return admiral.faction === 'empire'
    ? `【${admiral.name}】「银河帝国舰队展开战斗队形，准备接敌！」`
    : `【${admiral.name}】「自由行星同盟舰队进入战斗状态，各舰保持协同！」`;
}

export function computeAdmiralMods(admiral: AdmiralProfile): AdmiralTacticalMods {
  const s = admiral.stats;
  const tags = admiral.tags || [];
  const airStat = admiral.airCombat ?? Math.round(s.tactics * 0.55 + s.mobility * 0.45);

  let attackMul = mapStatWithStaffCeiling(s.attack, 0.86, 1.18, 0.14);
  let defenseMul = mapStatWithStaffCeiling(s.defense, 0.86, 1.18, 0.14);
  let speedMul = mapStatWithStaffCeiling(s.mobility, 0.89, 1.15, 0.10);
  let turnMul = mapStatWithStaffCeiling(s.mobility, 0.89, 1.16, 0.10);
  let sensorMul = mapStatWithStaffCeiling(s.intelligence, 0.86, 1.24, 0.14);
  let supplyMul = mapStatWithStaffCeiling(s.operations, 0.86, 1.20, 0.13);
  let moraleResilience = mapStatWithStaffCeiling(s.command, 0.86, 1.22, 0.12);
  let fighterMul = mapStatWithStaffCeiling(airStat, 0.90, 1.18, 0.12);

  if (tags.includes('frontal_assault') || tags.includes('firepower')) attackMul *= 1.05;
  if (tags.includes('counter_defense') || tags.includes('cautious')) defenseMul *= 1.06;
  if (tags.includes('mobile_raid')) { speedMul *= 1.06; turnMul *= 1.06; }
  if (tags.includes('intel_focus')) sensorMul *= 1.10;
  if (tags.includes('logistics_focus')) supplyMul *= 1.10;
  if (tags.includes('high_charisma') || tags.includes('idealist')) moraleResilience *= 1.08;

  return {
    attackMul: Number(clamp(attackMul, 0.84, 1.36).toFixed(3)),
    defenseMul: Number(clamp(defenseMul, 0.84, 1.36).toFixed(3)),
    speedMul: Number(clamp(speedMul, 0.88, 1.28).toFixed(3)),
    turnMul: Number(clamp(turnMul, 0.88, 1.28).toFixed(3)),
    sensorMul: Number(clamp(sensorMul, 0.84, 1.40).toFixed(3)),
    supplyMul: Number(clamp(supplyMul, 0.84, 1.35).toFixed(3)),
    moraleResilience: Number(clamp(moraleResilience, 0.84, 1.36).toFixed(3)),
    fighterMul: Number(clamp(fighterMul, 0.90, 1.30).toFixed(3)),
  };
}

function inferStyleTag(admiral: AdmiralProfile): MilitaryTag | null {
  try {
    return resolveAdmiralStyleTag(admiral.tags, admiral.stats);
  } catch {
    return null;
  }
}

function resolveFormation(admiral: AdmiralProfile, styleTag: MilitaryTag | null): V2FormationType {
  if (styleTag) {
    const f = MILITARY_STYLE_PARAMS[styleTag]?.formation;
    if (f && f !== 'flexible') return f;
    // flexible 根据攻防/机动倾向动态定型
    if (admiral.stats.mobility >= 80) return 'spindle';
    if (admiral.stats.attack >= admiral.stats.defense + 10) return 'wedge';
    return 'line';
  }
  if (admiral.stats.mobility >= 82) return 'spindle';
  if (admiral.stats.attack >= 80) return 'wedge';
  if (admiral.stats.defense >= 80) return 'square';
  return 'line';
}

function resolveRole(admiral: AdmiralProfile, styleTag: MilitaryTag | null): TacticalRoleHint {
  if (styleTag === 'mobile_raid') return admiral.stats.intelligence >= 75 ? 'raider' : 'flanker';
  if (styleTag === 'intel_focus' || styleTag === 'logistics_focus') return 'raider';
  if (styleTag === 'counter_defense' || styleTag === 'cautious') return 'guardian';
  if (admiral.stats.mobility >= 85 && admiral.stats.attack >= 75) return 'flanker';
  return 'main';
}

function buildStyleSummary(tags: AdmiralTag[], styleTag: MilitaryTag | null): string {
  const labels: string[] = [];
  if (styleTag && TAG_META_MAP[styleTag]) labels.push(TAG_META_MAP[styleTag].label);
  for (const t of tags) {
    const meta = TAG_META_MAP[t];
    if (meta && !labels.includes(meta.label)) labels.push(meta.label);
    if (labels.length >= 3) break;
  }
  return labels.length > 0 ? labels.join(' · ') : '均衡指挥';
}

export class RuleBrain implements ICommanderBrain {
  public readonly id = 'rule' as const;

  public deriveTacticalProfile(admiral: AdmiralProfile): AdmiralTacticalProfile {
    const styleTag = inferStyleTag(admiral);
    const params = styleTag ? MILITARY_STYLE_PARAMS[styleTag] : null;
    const preferredFormation = resolveFormation(admiral, styleTag);
    const role = resolveRole(admiral, styleTag);

    const baseAggr = params ? clamp((params.attackMod - 0.5) / 1.0, 0.25, 0.92) : 0.58;
    const statAggr = mapStat(admiral.stats.attack, 0.35, 0.90);
    const aggression = clamp(baseAggr * 0.65 + statAggr * 0.35 + (admiral.ambition - 50) * 0.0015, 0.25, 0.96);

    const iqBoost = admiral.tags.includes('high_iq') || admiral.tags.includes('tactician') ? 0.14 : 0;
    const adaptRate = clamp(
      mapStat((admiral.stats.intelligence + admiral.stats.command) * 0.5, 0.40, 0.88) + iqBoost,
      0.35,
      0.96,
    );

    const flankBoost = (styleTag === 'mobile_raid' || admiral.tags.includes('tactician')) ? 0.22 : 0;
    const flankTendency = clamp(mapStat(admiral.stats.mobility, 0.20, 0.78) + flankBoost, 0.15, 0.95);

    const retreatThreshold = params ? params.retreatThreshold : 0.28;

    return {
      admiralId: admiral.id,
      admiralName: admiral.name,
      preferredFormation,
      role,
      aggression: Number(aggression.toFixed(3)),
      adaptRate: Number(adaptRate.toFixed(3)),
      flankTendency: Number(flankTendency.toFixed(3)),
      retreatThreshold,
      styleSummary: buildStyleSummary(admiral.tags || [], styleTag),
      mods: computeAdmiralMods(admiral),
      openingCry: resolveOpeningCry(admiral, styleTag),
    };
  }

  public async decideTacticalIntent(ctx: TacticalIntentContext): Promise<TacticalIntentDecision> {
    const profile = this.deriveTacticalProfile(ctx.admiral);

    if (ctx.supplyRatio < 0.34) {
      return {
        preferredFormation: 'circle',
        stance: 'regroup',
        aggressionDelta: -0.25,
        battleCry: `【${ctx.admiral.name}】「补给线吃紧，向后勤节点收缩重整！」`,
        source: 'rule',
      };
    }

    if (ctx.fortressThreat && ctx.fleetAliveRatio < 0.72) {
      return {
        preferredFormation: 'spindle',
        stance: 'flank',
        aggressionDelta: -0.1,
        battleCry: `【${ctx.admiral.name}】「避开要塞主炮射界，从侧翼切入！」`,
        source: 'rule',
      };
    }

    // 高应变提督根据敌主阵型主动变阵克制
    let nextForm = profile.preferredFormation;
    if (ctx.enemyMainFormation && profile.adaptRate >= 0.70) {
      nextForm = counterFormationAgainst(ctx.enemyMainFormation);
    }

    if (ctx.fleetAliveRatio < profile.retreatThreshold) {
      return {
        preferredFormation: 'square',
        stance: 'hold',
        aggressionDelta: -0.2,
        battleCry: `【${ctx.admiral.name}】「稳住防线，掩护主力保存有生力量！」`,
        source: 'rule',
      };
    }

    const stance: TacticalIntentDecision['stance'] =
      profile.role === 'raider' ? 'raid_supply'
      : profile.flankTendency >= 0.68 ? 'flank'
      : profile.aggression >= 0.65 ? 'advance'
      : 'hold';

    return {
      preferredFormation: nextForm,
      stance,
      aggressionDelta: ctx.fleetAliveRatio > ctx.enemyAliveRatio + 0.15 ? 0.12 : 0,
      source: 'rule',
    };
  }

  public async decideStrategicTurn(ctx: StrategicTurnContext): Promise<StrategicDecision> {
    const profile = this.deriveTacticalProfile(ctx.commander);
    const threshold = profile.aggression >= 0.72 ? 1.08 : (profile.aggression <= 0.45 ? 1.48 : 1.25);

    const bestTarget = [...ctx.availableTargets]
      .filter((t) => t.powerRatio >= threshold)
      .sort((a, b) => (b.isCapitalOrFortress ? 1 : 0) - (a.isCapitalOrFortress ? 1 : 0) || b.powerRatio - a.powerRatio)[0];

    if (bestTarget) {
      return {
        action: 'attack',
        targetNodeId: bestTarget.nodeId,
        radioMessage: `【${ctx.commander.name}】「战机已至，向${bestTarget.name}发动攻势！」`,
        source: 'rule',
      };
    }
    return {
      action: 'defend',
      radioMessage: `【${ctx.commander.name}】「敌情未明，暂守现有星域并充实补给。」`,
      source: 'rule',
    };
  }

  public async generateDialogue(ctx: DialogueContext): Promise<DialogueResponse> {
    const warm = ctx.affinity >= 55;
    const isEmp = ctx.speaker.faction === 'empire';
    const rankPrefix = ctx.listenerRank ? `${ctx.listenerName}${ctx.listenerRank}` : `${ctx.listenerName}君`;
    const tags = ctx.speaker.tags || [];
    const isBlunt = tags.includes('aggressive') || tags.includes('frontal_assault');
    const isPolitician = tags.includes('politician') || tags.includes('realist') || tags.includes('diplomat');

    if (ctx.occasion === 'mentor') {
      const text = warm
        ? `「${rankPrefix}，你能沉下心来钻研战史与调度，这份定力在年轻军官里不多见。把这套阵型转换与补给线衔接的节奏记牢——星海作战胜负往往不在炮火最烈那一刻，而在变阵前的三十秒。」`
        : `「${rankPrefix}，纸上谈兵救不了战舰。先从补给半径、航道节点与侦察纵深打牢底子，等你真把驻地防务理顺了，我再把压箱底的心得倾囊相授。」`;
      return { text, affinityDelta: warm ? 7 : 5, source: 'rule', latencyMs: 1 };
    }
    if (ctx.occasion === 'promotion_recommend') {
      const text = isEmp
        ? `「${rankPrefix}，你在驻地与前线的履历我都看在眼里。这份保荐函我会亲笔署名送呈军务省，但愿你晋升之后不负帝国武人之名，也别让我看走了眼。」`
        : `「${rankPrefix}，同盟军眼下正缺像你这样肯干实事的军官。这份联名保荐我会递交统合作战本部——不过上面那些评议员的脸色可不好看，接下来的战功还得靠你自己打出来。」`;
      return { text, affinityDelta: 6, source: 'rule', latencyMs: 1 };
    }
    if (ctx.occasion === 'council') {
      return {
        text: `「关于「${ctx.topicSummary}」，我的立场很明确：战略必须建立在兵力与后勤的冰冷算术之上，任何赌徒式冒进最终都会让前线水兵买单。」`,
        affinityDelta: 3,
        source: 'rule',
        latencyMs: 1,
      };
    }
    if (ctx.occasion === 'staff_proposal') {
      const text = isBlunt
        ? `「${rankPrefix}，你呈上的「${ctx.topicSummary}」切中要害！既然敢于主动出击，我便准你作为先遣参谋随军推进，切记不可贻误战机！」`
        : `「${rankPrefix}，你的参谋意见「${ctx.topicSummary}」颇具眼光。司令部已将其纳入本舰队作战案，接下来就由你协同调度补给与侦察节点。」`;
      return { text, affinityDelta: 5, source: 'rule', latencyMs: 1 };
    }
    if (ctx.occasion === 'directive_review') {
      return {
        text: `「${rankPrefix}，本月「${ctx.topicSummary}」差事办得干净利落。这份考评我已亲笔签批入档，莫要骄矜，继续稳住防区秩序。」`,
        affinityDelta: 4,
        source: 'rule',
        latencyMs: 1,
      };
    }

    let text: string;
    if (warm) {
      text = isBlunt
        ? `「哈哈，${rankPrefix}，总算来了个说话痛快的人！官邸里那些文牍快把我闷死了，来喝一杯——前线回廊迟早要再起风暴，到时候别忘了和我并肩冲一回！」`
        : isPolitician
          ? `「请坐，${rankPrefix}。${ctx.topicSummary}这步棋你走得还算稳妥。眼下${isEmp ? '帝都贵族与新锐军部' : '最高评议会与前线舰队'}之间暗流涌动，多留心风向，我们日后还有不少需要互相照应的地方。」`
          : `「${rankPrefix}，难得有空过来坐坐。听闻你在${ctx.topicSummary}一带颇有建树，如今局势山雨欲来，像你这样踏实肯干的同袍越来越可贵，日后若有难处尽管开口。」`;
    } else {
      text = isBlunt
        ? `「${rankPrefix}？听过你的名字。军人靠战功说话，客套话就不必多讲了——若真有本事，就把驻地治安和演训抓出个样子让我瞧瞧。」`
        : isPolitician
          ? `「原来是${rankPrefix}。既然专程登门拜会，想必对当前星域局势也有自己的盘算。先谈谈你对${ctx.topicSummary}的看法吧，我也正好听听基层的声音。」`
          : `「${rankPrefix}，公务繁忙，暂且长话短说吧。关于${ctx.topicSummary}的情况我已经知晓，做好分内职责、积累实绩，军部自然会看到你的价值。」`;
    }
    return { text, affinityDelta: warm ? 7 : 5, source: 'rule', latencyMs: 1 };
  }

  public async generatePlanetEvent(ctx: PlanetEventContext): Promise<PlanetEventDecision> {
    if (ctx.security < 55) {
      return {
        title: `${ctx.planetName} · 航道走私与海盗滋扰`,
        description: `近期${ctx.planetName}外围商路频现武装走私艇，部分星港官员涉嫌包庇，民众怨声渐起。`,
        choices: [
          { label: '亲率巡逻分队彻查清剿', effectHint: '治安++ / 军功+ / 短期经济微降', economyDelta: -3, securityDelta: 12, moraleDelta: 6, meritDelta: 45 },
          { label: '联合本地商团招安整编', effectHint: '经济+ / 治安+ / 民心微降', economyDelta: 6, securityDelta: 5, moraleDelta: -3, meritDelta: 20 },
        ],
        source: 'rule',
      };
    }
    return {
      title: `${ctx.planetName} · 轨道星港扩容招标`,
      description: `随贸易量增长，${ctx.planetName}轨道转运码头趋近饱和，本地财团与军方船坞就扩建方案争执不下。`,
      choices: [
        { label: '优先扩建民用商贸环港', effectHint: '繁荣++ / 民心+ / 军功+', economyDelta: 11, securityDelta: 0, moraleDelta: 6, meritDelta: 30 },
        { label: '改建军用补给与防卫船坞', effectHint: '治安+ / 经济+ / 军功++', economyDelta: 5, securityDelta: 7, moraleDelta: 2, meritDelta: 45 },
      ],
      source: 'rule',
    };
  }
  public async decideCampaignDoctrine(ctx: CampaignDoctrineContext): Promise<CampaignDoctrineDecision> {
    const profile = this.deriveTacticalProfile(ctx.supremeCommander);
    const keyTarget = [...ctx.frontlineTargets]
      .sort((a, b) => (b.isFortressOrCapital ? 2 : 0) - (a.isFortressOrCapital ? 2 : 0) || (b.enemyPresent ? 1 : 0) - (a.enemyPresent ? 1 : 0))[0];
    const isAgg = profile.aggression >= 0.66;
    if (keyTarget && isAgg) {
      return {
        strategyTitle: ctx.fezzanPassageOpen ? '双线穿插 · 强击咽喉' : `集中优势 · 威压「${keyTarget.name}」`,
        objectiveText: `最高统帅「${ctx.supremeCommander.name}」下令前线各主力向「${keyTarget.name}」方向集结压迫，把握主动权并在有利战损比下展开决战。`,
        priorityNodeId: keyTarget.nodeId,
        source: 'rule',
      };
    }
    if (keyTarget) {
      return {
        strategyTitle: `稳固回廊 · 严防「${keyTarget.name}」`,
        objectiveText: `「${ctx.supremeCommander.name}」审时度势，指令前线舰队依托要冲与补给线固守待机，先充实船坞预备舰与情报网，再伺机反扑。`,
        priorityNodeId: keyTarget.nodeId,
        source: 'rule',
      };
    }
    return {
      strategyTitle: '整军经武 · 蓄势待发',
      objectiveText: `「${ctx.supremeCommander.name}」指令全军优先整编预备舰队与扩充兵工厂产能，为下一轮战略攻势做好后勤准备。`,
      priorityNodeId: null,
      source: 'rule',
    };
  }

  public async writeWarChronicle(ctx: WarChronicleContext): Promise<WarChronicleResponse> {
    if (ctx.kind === 'if_fork') {
      return {
        commentary: `后世银河战史学者普遍认为，${ctx.dateLabel}围绕「${ctx.headline}」作出的那次决断，彻底扭转了原本近乎宿命的历史惯性。${ctx.summaryFacts} 人类星海史由此驶入未知的深水航道。`,
        source: 'rule',
      };
    }
    if (ctx.kind === 'fortress') {
      return {
        commentary: `${ctx.dateLabel}，「${ctx.headline}」震动全银河。超级要塞的易手不仅改写了回廊军事天平，更在两国朝野掀起剧烈政治余波。${ctx.summaryFacts}`,
        source: 'rule',
      };
    }
    return {
      commentary: `${ctx.dateLabel}爆发的「${ctx.headline}」，成为这一阶段银河战争的关键注脚。${ctx.summaryFacts} 史家评述，此役既考验了提督的临阵决断，也检验了两国兵工厂与补给线的耐力极限。`,
      source: 'rule',
    };
  }
}

export const defaultRuleBrain = new RuleBrain();
