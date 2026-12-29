<template>
  <div class="fcm-mask" @click.self="$emit('close')">
    <div class="fcm-dialog">
      <header class="fcm-head">
        <div>
          <div class="fcm-kicker">FEZZAN AUTONOMY & SUPREME COMMAND COUNCIL</div>
          <h2>费沙暗流商贸 · 统帅部军议中枢</h2>
        </div>
        <div class="fcm-head-right">
          <span class="fcm-chip">国库 <b>{{ treasury.toLocaleString() }}</b></span>
          <span class="fcm-chip">行动点 <b>{{ ap }}/{{ maxAp }} AP</b></span>
          <button type="button" class="fcm-btn danger" @click="$emit('close')">关闭</button>
        </div>
      </header>

      <div class="fcm-tabs">
        <button
          type="button"
          class="fcm-tab"
          :class="{ active: tab === 'fezzan' }"
          data-fcm-tab="fezzan"
          @click="tab = 'fezzan'"
        >
          💎 费沙自治领 · 黑市 / 情报 / 借道
        </button>
        <button
          type="button"
          class="fcm-tab"
          :class="{ active: tab === 'council' }"
          data-fcm-tab="council"
          @click="tab = 'council'"
        >
          🏛 统帅部军议 · 战略提案
        </button>
      </div>

      <div v-if="feedback" class="fcm-feedback" :class="feedbackOk ? 'ok' : 'warn'">
        {{ feedback }}
      </div>

      <!-- ═══ Tab 1: 费沙自治领黑市与秘密外交 ═══ -->
      <section v-if="tab === 'fezzan'" class="fcm-body">
        <div v-if="!authority.canConductNationalFezzan" class="fcm-feedback warn">
          🔒 当前官职为「{{ authority.tierCode }} · {{ authority.officeTitle }}」：
          {{ authority.canBuyFezzanIntel
            ? '仅可动用战区情报经费采购「敌军绝密星域军情」；费沙回廊借道密约、战时国债与外交封锁仅三长官/元帅（T4）有权决断。'
            : '基层校尉暂无法接触国家级费沙暗流渠道，请先在星图使用「情报工作」侦察前线，晋升准将（T3）后解锁费沙军情采购！' }}
        </div>
        <div class="fcm-status-grid">
          <div class="fcm-stat">
            <span>费沙外交关系</span>
            <b class="emerald">{{ myFezzanRelation }} / 100</b>
            <small>{{ hasDiscount ? '已享 75 折暗流优惠' : '关系 ≥75 享全单 75 折' }}</small>
          </div>
          <div class="fcm-stat">
            <span>我方费沙回廊借道权</span>
            <b :class="myPassage ? 'emerald' : 'muted'">{{ myPassage ? '已授权畅通' : '未授权（封锁）' }}</b>
            <small>敌方通行：{{ enemyPassage ? '畅通' : '受阻' }}</small>
          </div>
          <div class="fcm-stat">
            <span>费沙银团战时债务</span>
            <b :class="myDebt > 0 ? 'amber' : 'emerald'">{{ myDebt.toLocaleString() }}</b>
            <small>{{ myDebt > 0 ? '每月自动扣还 400 · 可随时结清' : '信用良好 · 零负债' }}</small>
          </div>
          <div class="fcm-stat">
            <span>绝密军情覆盖</span>
            <b :class="(fezzan.intelRevealedMonths || 0) > 0 ? 'cyan' : 'muted'">
              {{ (fezzan.intelRevealedMonths || 0) > 0 ? `有效（余 ${fezzan.intelRevealedMonths} 月）` : '未购入' }}
            </b>
            <small>实时穿透敌方国库与主力布防</small>
          </div>
        </div>

        <!-- 绝密军情实报卡片（已购入时展示敌方真实部署！） -->
        <div v-if="(fezzan.intelRevealedMonths || 0) > 0" class="fcm-intel-box">
          <div class="fcm-intel-head">
            <span>🕵️ 费沙密报 · 敌方实时国库与主力动向</span>
            <b>敌国库：{{ enemyTreasury.toLocaleString() }} · 主力 {{ enemyFleets.length }} 支</b>
          </div>
          <div class="fcm-intel-list">
            <div v-for="ef in enemyFleets.slice(0, 6)" :key="ef.id" class="fcm-intel-row">
              <b>{{ ef.name }}</b>
              <span>驻地：{{ nodeNameOf(ef.currentNodeId) }}</span>
              <span>{{ ef.march ? `→ 奔袭 ${nodeNameOf(ef.march.toNodeId)}` : '驻防戒备' }}</span>
              <span class="cyan">{{ ef.shipCount.toLocaleString() }} 艘</span>
            </div>
          </div>
        </div>

        <div class="fcm-cards">
          <div class="fcm-card">
            <h4>签订费沙回廊借道密约</h4>
            <p>打通南方费沙商业回廊，允许我方主力大舰队经由费沙奇袭敌军后方并延伸补给链。</p>
            <div class="fcm-card-foot">
              <small>消耗 1 AP · {{ costOf(2400).toLocaleString() }} 国库</small>
              <button
                type="button"
                class="fcm-btn gold"
                data-fezzan-action="passage"
                :disabled="myPassage || ap <= 0 || !authority.canConductNationalFezzan"
                @click="runFezzan('passage')"
              >
                {{ myPassage ? '已授权' : (authority.canConductNationalFezzan ? '签订借道密约' : '🔒 需 T4 元帅/三长官') }}
              </button>
            </div>
          </div>

          <div class="fcm-card">
            <h4>采购敌军绝密星域军情</h4>
            <p>通过费沙驻外商馆购入敌国国库虚实与全部主力舰队实时驻地，主角情报属性永久 +1。</p>
            <div class="fcm-card-foot">
              <small>消耗 1 AP · {{ costOf(1200).toLocaleString() }} 国库 · 持续 3 月</small>
              <button
                type="button"
                class="fcm-btn cyan"
                data-fezzan-action="buy_intel"
                :disabled="ap <= 0 || !authority.canBuyFezzanIntel"
                @click="runFezzan('buy_intel')"
              >
                {{ authority.canBuyFezzanIntel ? '采购黑市情报' : '🔒 需 T3 准将+' }}
              </button>
            </div>
          </div>

          <div class="fcm-card">
            <h4>发行费沙战时紧急密债</h4>
            <p>战时军费捉襟见肘时向费沙银团紧急融资 +5,000（不耗 AP，本息 5,600，月还 400）。</p>
            <div class="fcm-card-foot">
              <small>0 AP · 上限 12,000</small>
              <div style="display:flex; gap:6px;">
                <button
                  type="button"
                  class="fcm-btn gold"
                  data-fezzan-action="merchant_loan"
                  :disabled="myDebt >= 12000 || !authority.canConductNationalFezzan"
                  @click="runFezzan('merchant_loan')"
                >
                  {{ authority.canConductNationalFezzan ? '融资 +5,000' : '🔒 需 T4' }}
                </button>
                <button
                  v-if="myDebt > 0 && authority.canConductNationalFezzan"
                  type="button"
                  class="fcm-btn"
                  data-fezzan-action="repay_loan"
                  @click="runFezzan('repay_loan')"
                >
                  提前还债
                </button>
              </div>
            </div>
          </div>

          <div class="fcm-card">
            <h4>暗流斡旋 · 封锁敌方借道权</h4>
            <p>向费沙自治领主施压游说，强行中止敌方在费沙回廊的借道通行许可（持续 6 个月）。</p>
            <div class="fcm-card-foot">
              <small>需关系 ≥60 · 1 AP · {{ costOf(3200).toLocaleString() }} 国库</small>
              <button
                type="button"
                class="fcm-btn"
                data-fezzan-action="bribe_embargo"
                :disabled="ap <= 0 || myFezzanRelation < 60 || !authority.canConductNationalFezzan"
                @click="runFezzan('bribe_embargo')"
              >
                {{ authority.canConductNationalFezzan ? '运作商路封锁' : '🔒 需 T4 元帅/三长官' }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- ═══ Tab 2: 统帅部军议 · 战略提案 ═══ -->
      <section v-else class="fcm-body">
        <div v-if="!authority.canSubmitCouncil" class="fcm-feedback warn">
          🔒 统帅部军议仅准将以上独立提督（T3）与最高统帅（T4）有权列席表决！当前任「{{ authority.officeTitle }}」，请先在驻地建功、争取调任主力幕僚并晋升准将。
        </div>
        <div class="fcm-council-banner">
          <div>
            <b>当前提案身份：{{ career.admiral.name }}（{{ career.rankName }} · 获举荐 {{ career.recommendations }} 次）</b>
            <small>
              提案通过门槛 52% · 受自身军衔、对应属性与高亲密名将（亲密 ≥55 共 {{ supporterCount }} 位）联名支持影响。每月可提议 1 次。
            </small>
          </div>
          <span class="fcm-chip" :class="{ muted: career.councilSubmittedThisMonth }">
            {{ career.councilSubmittedThisMonth ? '本月已提议' : '本月可提议 (1 AP)' }}
          </span>
        </div>

        <div class="fcm-cards">
          <div v-for="p in COUNCIL_PROPOSALS" :key="p.id" class="fcm-card">
            <div class="fcm-prop-top">
              <h4>{{ p.title }}</h4>
              <span class="fcm-support-pill" :class="predictSupport(p.id) >= 52 ? 'pass' : 'low'">
                预估支持率 {{ predictSupport(p.id) }}%
              </span>
            </div>
            <p>{{ p.desc }}</p>
            <div class="fcm-card-foot">
              <small>{{ p.effectHint }}</small>
              <button
                type="button"
                class="fcm-btn gold"
                :data-council-kind="p.id"
                :disabled="ap <= 0 || Boolean(career.councilSubmittedThisMonth) || !authority.canSubmitCouncil"
                @click="runCouncil(p.id)"
              >
                {{ authority.canSubmitCouncil ? '提交军议表决' : '🔒 需准将 (T3+)' }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AuthorityProfile } from '../../game/strategicV2/authoritySystemV2';
import type {
  CouncilProposalKind,
  CouncilProposalResultV2,
  FezzanActionKind,
  FezzanDiplomacyV2,
  OfficerRelationV2,
  PlayerCareerSnapshot,
} from '../../game/strategicV2/types';
import type { V2Faction } from '../../game/tacticalV2/types';

export interface EnemyIntelFleetItem {
  id: string;
  name: string;
  currentNodeId: number;
  march: { toNodeId: number } | null;
  shipCount: number;
}

const props = withDefaults(defineProps<{
  initialTab?: 'fezzan' | 'council';
  playerFaction: V2Faction;
  treasury: number;
  enemyTreasury: number;
  enemyFleets: EnemyIntelFleetItem[];
  fezzan: FezzanDiplomacyV2;
  career: PlayerCareerSnapshot;
  authority: AuthorityProfile;
  relations: OfficerRelationV2[];
  ap: number;
  maxAp: number;
  nodeNameOf: (nodeId: number) => string;
  onFezzanAction: (action: FezzanActionKind) => { ok: boolean; message: string };
  onCouncilProposal: (kind: CouncilProposalKind) => CouncilProposalResultV2;
}>(), {
  initialTab: 'fezzan',
});

defineEmits<{ (e: 'close'): void }>();

const tab = ref<'fezzan' | 'council'>(props.initialTab);
const feedback = ref('');
const feedbackOk = ref(true);

const isEmp = computed(() => props.playerFaction === 'empire');
const myFezzanRelation = computed(() => (isEmp.value ? props.fezzan.empireRelation : props.fezzan.allianceRelation));
const myPassage = computed(() => (isEmp.value ? props.fezzan.empirePassage : props.fezzan.alliancePassage));
const enemyPassage = computed(() => (isEmp.value ? props.fezzan.alliancePassage : props.fezzan.empirePassage));
const myDebt = computed(() => (isEmp.value ? (props.fezzan.empireDebt ?? 0) : (props.fezzan.allianceDebt ?? 0)));
const hasDiscount = computed(() =>
  props.career.origin === 'imp_fezzan_envoy'
  || props.career.origin === 'all_fezzan_merchant'
  || myFezzanRelation.value >= 75,
);
const supporterCount = computed(() => props.relations.filter((r) => r.affinity >= 55).length);

function costOf(base: number): number {
  return Math.round(base * (hasDiscount.value ? 0.75 : 1.0));
}

function predictSupport(kind: CouncilProposalKind): number {
  const st = props.career.admiral.stats;
  const rankScore = Math.min(34, props.career.rankIndex * 3.1);
  const socialScore = Math.min(28, supporterCount.value * 6 + props.career.recommendations * 7);
  const statMetric = kind === 'offensive_push'
    ? (st.attack + st.tactics) * 0.24
    : kind === 'fortress_bastion'
      ? (st.defense + st.command) * 0.24
      : kind === 'logistics_surge'
        ? (st.operations + st.command) * 0.24
        : (st.intelligence + st.tactics) * 0.24;
  return Math.max(25, Math.min(98, Math.round(rankScore + socialScore + statMetric)));
}

const COUNCIL_PROPOSALS: ReadonlyArray<{ id: CouncilProposalKind; title: string; desc: string; effectHint: string }> = [
  {
    id: 'offensive_push',
    title: '前线攻势作战提案',
    desc: '吁请统帅部调遣友军空闲主力舰队向前线接敌推进，同时提振全阵营士气。',
    effectHint: '友军主动出击 + 全军士气+8 + 功勋+115',
  },
  {
    id: 'fortress_bastion',
    title: '要塞与枢轴防线整备案',
    desc: '集中工兵与防卫预算强化首都、超级要塞及我方驻地的轨道防御网与治安。',
    effectHint: '要冲城防+8 · 治安+6 + 功勋+115',
  },
  {
    id: 'logistics_surge',
    title: '战时特别军费与后勤增拨案',
    desc: '向后方财政部门紧急追加军费预算，并全面补满所有前线主力舰队的舰船补给。',
    effectHint: '国库+2,400 · 全军补给100% + 功勋+115',
  },
  {
    id: 'intelligence_net',
    title: '全星域反谍与侦察网扩编案',
    desc: '扩充远程侦察艇与密码破译部门，掌握 2 个月敌军主力动向并精进自身情报能力。',
    effectHint: '敌情揭露 2 月 · 情报+1 + 功勋+115',
  },
];

function runFezzan(action: FezzanActionKind) {
  const res = props.onFezzanAction(action);
  feedback.value = res.message;
  feedbackOk.value = res.ok;
}

function runCouncil(kind: CouncilProposalKind) {
  const res = props.onCouncilProposal(kind);
  feedback.value = res.message;
  feedbackOk.value = res.ok && res.approved;
}
</script>

<style scoped>
.fcm-mask {
  position: fixed;
  inset: 0;
  z-index: 2550;
  background: rgba(4, 8, 18, 0.78);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.fcm-dialog {
  width: min(980px, 95%);
  max-height: 92%;
  overflow-y: auto;
  background: linear-gradient(160deg, rgba(12, 22, 36, 0.98), rgba(7, 13, 24, 0.99));
  border: 1px solid rgba(16, 185, 129, 0.36);
  border-radius: 12px;
  padding: 20px 22px;
  color: #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.68);
  font-size: 14px;
}
.fcm-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  padding-bottom: 12px;
}
.fcm-kicker { font-size: 11px; letter-spacing: 0.14em; color: #34d399; font-weight: 700; }
.fcm-head h2 { margin: 2px 0 0; font-size: 20px; color: #f8fafc; }
.fcm-head-right { display: flex; gap: 8px; align-items: center; }
.fcm-chip {
  font-size: 12px;
  padding: 5px 10px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.28);
  color: #cbd5e1;
}
.fcm-chip.muted { color: #64748b; }
.fcm-tabs { display: flex; gap: 8px; }
.fcm-tab {
  flex: 1;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.65);
  color: #94a3b8;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.fcm-tab.active {
  border-color: rgba(52, 211, 153, 0.6);
  background: rgba(16, 185, 129, 0.16);
  color: #ecfdf5;
}
.fcm-feedback {
  padding: 9px 13px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 600;
}
.fcm-feedback.ok {
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.45);
  color: #6ee7b7;
}
.fcm-feedback.warn {
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.45);
  color: #fde68a;
}
.fcm-body { display: flex; flex-direction: column; gap: 12px; }
.fcm-status-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.fcm-stat {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.18);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.fcm-stat span { font-size: 11px; color: #94a3b8; }
.fcm-stat b { font-size: 15px; }
.fcm-stat small { font-size: 11px; color: #64748b; }
.emerald { color: #34d399; }
.amber { color: #fbbf24; }
.cyan { color: #38bdf8; }
.muted { color: #94a3b8; }
.fcm-intel-box {
  padding: 10px 13px;
  border-radius: 8px;
  background: rgba(14, 165, 233, 0.10);
  border: 1px solid rgba(56, 189, 248, 0.35);
}
.fcm-intel-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #bae6fd;
  margin-bottom: 6px;
}
.fcm-intel-list { display: flex; flex-direction: column; gap: 4px; }
.fcm-intel-row {
  display: grid;
  grid-template-columns: 1.3fr 1fr 1fr 0.7fr;
  font-size: 12px;
  color: #e2e8f0;
}
.fcm-council-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 8px;
  background: rgba(212, 168, 83, 0.10);
  border: 1px solid rgba(212, 168, 83, 0.30);
}
.fcm-council-banner b { display: block; font-size: 13px; color: #fef08a; margin-bottom: 3px; }
.fcm-council-banner small { font-size: 12px; color: #cbd5e1; }
.fcm-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.fcm-card {
  padding: 13px 14px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.20);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
}
.fcm-prop-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.fcm-card h4 { margin: 0; font-size: 14px; color: #f8fafc; }
.fcm-card p { margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.5; }
.fcm-support-pill {
  font-size: 11px;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 4px;
  white-space: nowrap;
}
.fcm-support-pill.pass { background: rgba(16, 185, 129, 0.2); color: #6ee7b7; }
.fcm-support-pill.low { background: rgba(245, 158, 11, 0.2); color: #fde68a; }
.fcm-card-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
}
.fcm-card-foot small { font-size: 11px; color: #cbd5e1; }
.fcm-btn {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.34);
  background: rgba(30, 41, 59, 0.9);
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.fcm-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.fcm-btn.gold { border-color: rgba(234, 179, 8, 0.55); background: rgba(202, 138, 4, 0.28); color: #fef08a; }
.fcm-btn.cyan { border-color: rgba(56, 189, 248, 0.55); background: rgba(14, 165, 233, 0.25); color: #bae6fd; }
.fcm-btn.danger { border-color: rgba(239, 68, 68, 0.45); background: rgba(153, 27, 27, 0.25); color: #fca5a5; }
</style>
