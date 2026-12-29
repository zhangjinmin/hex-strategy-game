<template>
  <div class="chm-mask" @click.self="!socialBusy && $emit('close')">
    <div class="chm-shell">
      <header class="chm-head">
        <div class="chm-tabs">
          <button :class="{ active: tab === 'profile' }" @click="tab = 'profile'">个人履历与官职</button>
          <button :class="{ active: tab === 'social' }" @click="tab = 'social'">
            官邸人脉与拜师（可访 {{ accessibleRelations.length }} / 共 {{ relations.length }}）
          </button>
          <button :class="{ active: tab === 'history' }" @click="tab = 'history'">
            历史引力与 IF 分岔录（{{ historyForks.length }}）
          </button>
        </div>
        <div class="chm-head-right">
          <span class="chm-tier-pill" :class="'t' + authority.tier">{{ authority.tierCode }} · {{ authority.tierLabel }}</span>
          <span class="chm-ap-pill">剩余行动点 AP {{ ap }}/{{ maxAp }}</span>
          <button class="chm-close" :disabled="socialBusy" @click="$emit('close')">关闭</button>
        </div>
      </header>

      <!-- Tab 1：个人档案、官职权限、7维成长与专属特技 -->
      <section v-if="tab === 'profile'" class="chm-body">
        <div class="chm-profile-grid">
          <div class="chm-card chm-id-card" :class="career.admiral.faction">
            <img :src="resolveOfficerPortrait(career.admiral)" class="chm-portrait" alt="" />
            <div class="chm-id-name">{{ career.admiral.name }}</div>
            <div class="chm-id-sub">
              {{ career.admiral.faction === 'empire' ? '银河帝国' : '自由行星同盟' }} · <b>{{ career.rankName }}</b>
            </div>
            <div class="chm-office-badge" :class="'t' + authority.tier">
              {{ authority.tierCode }} · {{ authority.officeTitle }}
            </div>
            <div class="chm-id-meta">
              <span>出身：<b>{{ originLabel }}</b></span>
              <span>旗舰：<b>{{ career.admiral.flagshipName || '标准旗舰' }}</b></span>
              <span>驻地：<b>{{ garrisonName }}</b></span>
              <span>举荐信：<b>{{ career.recommendations }} 封</b></span>
              <span>基层实战：<b>{{ career.ensignMissionsCompleted }} 场</b></span>
              <span>直属长官：<b>{{ career.superiorName || '统帅部直属' }}</b></span>
            </div>
            <div class="chm-rank-prog">
              <div class="chm-rp-head">
                <span>晋升功勋进度</span>
                <b>{{ career.merits }} / {{ career.nextRankMerits }}</b>
              </div>
              <div class="chm-bar"><i :style="{ width: meritPct + '%' }"></i></div>
              <small v-if="authority.tier === 1">
                ※ 功勋 ≥260 或持举荐信可调任主力幕僚（T2）；晋升「准将」（2,400功勋）获授 6,000 艘独立大舰队（T3）
              </small>
              <small v-else-if="authority.tier === 2">
                ※ 晋升「准将」（2,400功勋）将正式脱离副官/校官序列，独立统帅大舰队与 5 名幕僚（T3）
              </small>
              <small v-else-if="authority.tier === 3" class="ok">
                ★ 已具备独立大舰队统帅权（晋升元帅解锁 T4 全军总调与国家大政）
              </small>
              <small v-else class="ok">★★★ 已执掌全阵营最高军政统帅权（T4）</small>
            </div>
            <div v-if="career.woundedMonthsLeft > 0" class="chm-warn-box">
              ⚠ 战败休整期：剩余 {{ career.woundedMonthsLeft }} 个月（已保留全部属性、特技与人脉以图东山再起）
            </div>
          </div>

          <div class="chm-right-col">
            <div class="chm-card chm-authority-card">
              <div class="chm-sec-title">当前官职权责边界（军阶与职权体系）</div>
              <p class="chm-auth-brief">{{ authority.dutyBrief }}</p>
              <div class="chm-perm-pills">
                <span class="chm-perm" :class="{ on: authority.canRunReconIntel }">✓ 星域情报侦察</span>
                <span class="chm-perm" :class="{ on: authority.canProposeToSuperior || authority.canCommandOwnFleet }">
                  {{ authority.canCommandOwnFleet ? '✓ 直辖专属大舰队' : (authority.canProposeToSuperior ? '✓ 向长官献策/随军战' : '🔒 尚未获授大舰队') }}
                </span>
                <span class="chm-perm" :class="{ on: authority.canManageOwnStaff }">
                  {{ authority.canManageAllStaff ? '✓ 全国副官调配' : (authority.canManageOwnStaff ? '✓ 本队 5 副官任免' : '🔒 无权任免副官') }}
                </span>
                <span class="chm-perm" :class="{ on: authority.canSubmitCouncil }">
                  {{ authority.canSubmitCouncil ? '✓ 统帅部军议提案' : '🔒 准将解锁军议' }}
                </span>
                <span class="chm-perm" :class="{ on: authority.canCommandAllFleets }">
                  {{ authority.canCommandAllFleets ? '✓ 全军总调与费沙大政' : '🔒 元帅/三长官解锁全军总调' }}
                </span>
              </div>
            </div>

            <div class="chm-card">
              <div class="chm-sec-title">七维军政能力（含已学特技加成 · 实时影响 3D 会战）</div>
              <div class="chm-stats-list">
                <div v-for="st in STAT_ROWS" :key="st.key" class="chm-stat-item">
                  <span>{{ st.label }}</span>
                  <div class="chm-bar"><i :style="{ width: effectiveStats[st.key] + '%' }"></i></div>
                  <b>
                    {{ effectiveStats[st.key] }}
                    <em v-if="effectiveStats[st.key] > career.admiral.stats[st.key]">
                      (+{{ effectiveStats[st.key] - career.admiral.stats[st.key] }})
                    </em>
                  </b>
                </div>
              </div>
              <div class="chm-tags-row">
                <span v-for="t in career.admiral.tags" :key="t" class="chm-tag">
                  {{ TAG_META_MAP[t]?.label || t }}
                </span>
              </div>
            </div>

            <div class="chm-card">
              <div class="chm-sec-title">已习得名将专属战术特技（{{ career.learnedSkills.length }} / 8）</div>
              <div v-if="career.learnedSkills.length === 0" class="chm-empty">
                尚未习得名将专属特技。请先在「官邸人脉与拜师」中结交上司/前辈获取引荐信，叩开名将官邸并将亲密度提升至 65 以上后请教领悟！
              </div>
              <div v-else class="chm-skills-grid">
                <div v-for="sid in career.learnedSkills" :key="sid" class="chm-skill-card">
                  <div class="chm-sk-top">
                    <b>✦ {{ SIGNATURE_SKILLS[sid].name }}</b>
                    <span>师承 {{ SIGNATURE_SKILLS[sid].mentorName }}</span>
                  </div>
                  <p>{{ SIGNATURE_SKILLS[sid].summary }}</p>
                  <small>{{ SIGNATURE_SKILLS[sid].tacticalHint }}</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Tab 2：官邸人脉、异步会谈实录与阶层门禁 -->
      <section v-if="tab === 'social'" class="chm-body">
        <!-- 异步请求实时候见横幅（彻底防止卡顿误判与多点连扣 AP！） -->
        <div v-if="socialBusy" class="chm-busy-banner" data-social-loading>
          <span class="chm-spinner"></span>
          <b>正在前往官邸拜会【{{ socialBusyName }}】并等候回应…</b>
          <small>已锁定操作防止重复扣除 AP，请稍候片刻</small>
        </div>

        <!-- 官邸会谈实录面板（展示完整多句对话、DeepSeek/离线来源徽标、耗时与收获！） -->
        <div v-if="latestDialogue" class="chm-dialogue-stage" data-dialogue-stage>
          <div class="chm-dlg-head">
            <img
              :src="resolveOfficerPortrait({ imageId: latestDialogue.speakerImageId, customPortraitUrl: latestDialogue.speakerCustomPortrait })"
              class="chm-dlg-ava"
              alt=""
            />
            <div class="chm-dlg-meta">
              <div class="chm-dlg-title">
                <b>{{ latestDialogue.speakerName }}</b>
                <span class="chm-dlg-rank">{{ latestDialogue.speakerRank }}</span>
                <span class="chm-dlg-occ">{{ occasionLabel(latestDialogue.occasion) }}</span>
                <span class="chm-dlg-src" :class="latestDialogue.source">
                  <template v-if="latestDialogue.source === 'llm'">
                    ✦ AI 对白（{{ latestDialogue.modelLabel || 'LLM' }} · {{ ((latestDialogue.latencyMs ?? 0) / 1000).toFixed(1) }}s）
                  </template>
                  <template v-else>
                    ⚙ 离线剧本对白{{ latestDialogue.fallbackReason ? `（AI回退：${latestDialogue.fallbackReason}）` : '' }}
                  </template>
                </span>
              </div>
              <p class="chm-dlg-text">{{ latestDialogue.text }}</p>
              <div class="chm-dlg-foot">
                <span class="chm-dlg-gain">✦ {{ latestDialogue.summaryNote }}</span>
                <button
                  v-if="recentDialogues.length > 1"
                  type="button"
                  class="chm-dlg-toggle"
                  @click="showDlgHistory = !showDlgHistory"
                >
                  {{ showDlgHistory ? '收起往期实录' : `查看最近 ${recentDialogues.length} 条会谈记录` }}
                </button>
              </div>
            </div>
          </div>
          <div v-if="showDlgHistory && recentDialogues.length > 1" class="chm-dlg-history">
            <div v-for="entry in recentDialogues.slice(1, 6)" :key="entry.id" class="chm-dlg-hist-row">
              <b>{{ entry.dateLabel.replace('宇宙历 ', '') }} · {{ entry.speakerName }}（{{ occasionLabel(entry.occasion) }}）</b>
              <span>{{ entry.text }}</span>
            </div>
          </div>
        </div>

        <div class="chm-social-bar">
          <span>请教方向（拜师耗 1 AP）：</span>
          <div class="chm-stat-picks">
            <button
              v-for="st in STAT_ROWS"
              :key="st.key"
              :disabled="socialBusy"
              :class="{ active: trainStatKey === st.key }"
              @click="trainStatKey = st.key"
            >
              {{ st.label }}
            </button>
          </div>
        </div>

        <!-- 分区 A：当前职权/引荐下可登门拜会的人脉 -->
        <div class="chm-group-head">
          <span>✦ 可登门拜会（直属上司 · 驻地同袍 · 已引荐名将 · 共 {{ accessibleRelations.length }} 位）</span>
          <small>与直属上司或前辈亲密 ≥ 60、或取得举荐信后，将为你引荐更高阶名将</small>
        </div>
        <div class="chm-rel-grid">
          <div
            v-for="item in accessibleRelations"
            :key="item.rel.admiral.id"
            class="chm-rel-card"
            :class="{ superior: item.access.tag === 'superior' }"
            :data-rel-accessible="item.rel.admiral.name"
          >
            <div class="chm-rel-top">
              <img :src="resolveOfficerPortrait(item.rel.admiral)" class="chm-rel-avatar" alt="" />
              <div class="chm-rel-meta">
                <div class="chm-rel-name">
                  <b>{{ item.rel.admiral.name }}</b>
                  <span class="chm-camp" :class="item.access.tag">{{ item.rel.campLabel }}</span>
                </div>
                <div class="chm-rel-sub">
                  {{ item.rel.admiral.rankName }} · 驻 {{ nodeNameOf(item.rel.stationNodeId) }}
                </div>
                <div class="chm-access-ok">{{ item.access.reason }}</div>
                <div class="chm-aff-row">
                  <span>亲密 {{ item.rel.affinity }}/100</span>
                  <div class="chm-bar sm"><i :style="{ width: item.rel.affinity + '%' }"></i></div>
                </div>
              </div>
            </div>

            <div
              v-if="item.rel.teachableSkillId"
              class="chm-mentor-pill"
              :class="{ learned: career.learnedSkills.includes(item.rel.teachableSkillId) }"
            >
              <template v-if="career.learnedSkills.includes(item.rel.teachableSkillId)">
                ✓ 已习得秘传特技「{{ SIGNATURE_SKILLS[item.rel.teachableSkillId].name }}」
              </template>
              <template v-else>
                ✦ 可传授特技「{{ SIGNATURE_SKILLS[item.rel.teachableSkillId].name }}」（需亲密 ≥ 65 后请教）
              </template>
            </div>

            <div class="chm-quote">{{ item.rel.lastQuote }}</div>

            <div class="chm-rel-actions">
              <button
                class="chm-act"
                :data-visit-id="item.rel.admiral.id"
                :disabled="socialBusy || ap <= 0"
                @click="$emit('visit', item.rel.admiral.id)"
              >
                {{ socialBusy ? '候见中…' : '拜访交流 (-1 AP)' }}
              </button>
              <button
                class="chm-act cyan"
                :disabled="socialBusy || ap <= 0 || item.rel.affinity < 35"
                :title="item.rel.affinity < 35 ? '需亲密度达到 35 以上' : `请教提升${statLabel(trainStatKey)}`"
                @click="$emit('train', item.rel.admiral.id, trainStatKey)"
              >
                请教·{{ statLabel(trainStatKey) }}
              </button>
              <button
                class="chm-act gold"
                :disabled="socialBusy || ap <= 0 || item.rel.affinity < 55 || item.rel.hasRecommended"
                :title="item.rel.hasRecommended ? '已获举荐信' : '亲密 ≥ 55 可请求联名保荐并引荐高官'"
                @click="$emit('recommend', item.rel.admiral.id)"
              >
                {{ item.rel.hasRecommended ? '已获举荐' : '求举荐信' }}
              </button>
            </div>
          </div>
        </div>

        <!-- 分区 B：受军衔阶层门禁限制的高层将帅（杜绝少尉直闯元帅府！） -->
        <template v-if="lockedRelations.length > 0">
          <div class="chm-group-head locked-head">
            <span>🔒 高阶官邸门禁名录（暂不可直访 · 共 {{ lockedRelations.length }} 位）</span>
            <small>需通过晋升军衔、获得直属长官举荐引荐，或调任其麾下幕僚解锁</small>
          </div>
          <div class="chm-rel-grid">
            <div
              v-for="item in lockedRelations"
              :key="item.rel.admiral.id"
              class="chm-rel-card locked"
              :data-rel-locked="item.rel.admiral.name"
            >
              <div class="chm-rel-top">
                <img :src="resolveOfficerPortrait(item.rel.admiral)" class="chm-rel-avatar dim" alt="" />
                <div class="chm-rel-meta">
                  <div class="chm-rel-name">
                    <b>{{ item.rel.admiral.name }}</b>
                    <span class="chm-camp locked">{{ item.rel.admiral.rankName }}</span>
                  </div>
                  <div class="chm-rel-sub">
                    {{ item.rel.campLabel }} · 驻 {{ nodeNameOf(item.rel.stationNodeId) }}
                  </div>
                  <div class="chm-lock-reason">🔒 {{ item.access.reason }}</div>
                </div>
              </div>
              <div v-if="item.rel.teachableSkillId" class="chm-mentor-pill locked">
                ✦ 秘传特技「{{ SIGNATURE_SKILLS[item.rel.teachableSkillId].name }}」（解锁拜见后可请教）
              </div>
            </div>
          </div>
        </template>
      </section>

      <!-- Tab 3：历史引力与 IF 分岔编年史 -->
      <section v-if="tab === 'history'" class="chm-body">
        <div class="chm-hist-intro">
          本局采用<b>「历史引力 + 职权分流 + IF 分岔」双轨制</b>：身处基层尉校（T1/T2）时以银河军报与基层视角参与时代洪流；晋升独立提督（T3）与最高统帅（T4）后，你的战略抉择与星域攻防将永久改写银英正史！
        </div>
        <div v-if="historyForks.length === 0" class="chm-empty">
          尚未记录重大历史转折节点。推进月度时间线或主动改写星域归属，即可在此留存你的银河编年史。
        </div>
        <div v-else class="chm-fork-list">
          <div v-for="fk in historyForks" :key="fk.eventId" class="chm-fork-card" :class="fk.branch">
            <div class="chm-fk-head">
              <span class="chm-fk-badge" :class="fk.branch">
                {{ fk.branch === 'if_fork' ? '✦ IF 历史分岔' : '◆ 正史轨道' }}
              </span>
              <b>{{ fk.title }}</b>
              <small>{{ fk.dateLabel }}</small>
            </div>
            <div class="chm-fk-choice">抉择：{{ fk.choiceLabel }}</div>
            <p class="chm-fk-desc">{{ fk.summary }}</p>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { TAG_META_MAP } from '../../config/tagConfig';
import type { AdmiralStats7 } from '../../game/brainV2/types';
import { resolveOriginDef } from '../../game/strategicV2/customOfficerStore';
import {
  applyLearnedSkillBonuses,
  resolveOfficerPortrait,
  SIGNATURE_SKILLS,
} from '../../game/strategicV2/careerContentV2';
import type {
  AuthorityProfile,
  SocialAccessDecision,
} from '../../game/strategicV2/authoritySystemV2';
import type {
  HistoryForkRecordV2,
  OfficerRelationV2,
  PlayerCareerSnapshot,
  SocialDialogueLogEntry,
} from '../../game/strategicV2/types';

const props = defineProps<{
  initialTab?: 'profile' | 'social' | 'history';
  career: PlayerCareerSnapshot;
  authority: AuthorityProfile;
  garrisonName: string;
  relations: OfficerRelationV2[];
  getSocialAccess: (admiralId: number) => SocialAccessDecision;
  recentDialogues: SocialDialogueLogEntry[];
  socialBusy: boolean;
  socialBusyName: string;
  nodeNameOf: (nodeId: number) => string;
  historyForks: HistoryForkRecordV2[];
  ap: number;
  maxAp: number;
}>();

defineEmits<{
  (e: 'close'): void;
  (e: 'visit', admiralId: number): void;
  (e: 'train', admiralId: number, statKey: keyof AdmiralStats7): void;
  (e: 'recommend', admiralId: number): void;
}>();

const STAT_ROWS: Array<{ key: keyof AdmiralStats7; label: string }> = [
  { key: 'command', label: '统率' },
  { key: 'operations', label: '运营' },
  { key: 'intelligence', label: '情报' },
  { key: 'mobility', label: '机动' },
  { key: 'attack', label: '攻击' },
  { key: 'defense', label: '防御' },
  { key: 'tactics', label: '战术' },
];

const tab = ref<'profile' | 'social' | 'history'>(props.initialTab ?? 'profile');
const trainStatKey = ref<keyof AdmiralStats7>('tactics');
const showDlgHistory = ref(false);

watch(() => props.initialTab, (v) => { if (v) tab.value = v; });

const originLabel = computed(() =>
  resolveOriginDef(props.career.origin, props.career.admiral.faction).label,
);
const effectiveStats = computed(() =>
  applyLearnedSkillBonuses(props.career.admiral.stats, props.career.learnedSkills),
);
const meritPct = computed(() =>
  Math.min(100, Math.round((props.career.merits / Math.max(1, props.career.nextRankMerits)) * 100)),
);

const evaluatedRelations = computed(() =>
  props.relations.map((rel) => ({
    rel,
    access: props.getSocialAccess(rel.admiral.id),
  })),
);
const accessibleRelations = computed(() => evaluatedRelations.value.filter((x) => x.access.accessible));
const lockedRelations = computed(() => evaluatedRelations.value.filter((x) => !x.access.accessible));
const latestDialogue = computed(() => props.recentDialogues[0] ?? null);

function statLabel(key: keyof AdmiralStats7): string {
  return STAT_ROWS.find((r) => r.key === key)?.label ?? '战术';
}

function occasionLabel(occ: SocialDialogueLogEntry['occasion']): string {
  if (occ === 'mentor') return '拜师请教';
  if (occ === 'promotion_recommend') return '恳请举荐';
  return '官邸拜会';
}
</script>

<style scoped>
.chm-mask {
  position: fixed;
  inset: 0;
  z-index: 1180;
  background: rgba(2, 6, 16, 0.78);
  backdrop-filter: blur(7px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
}
.chm-shell {
  width: min(1160px, 95%);
  max-height: 92%;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  border: 1px solid rgba(56, 189, 248, 0.42);
  background: linear-gradient(168deg, rgba(10, 18, 34, 0.98), rgba(6, 11, 23, 0.99));
  color: #e2e8f0;
  box-shadow: 0 24px 68px rgba(0, 0, 0, 0.72);
  overflow: hidden;
  font-size: 14px;
}
.chm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 20px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.20);
  background: rgba(15, 23, 42, 0.72);
  flex-shrink: 0;
}
.chm-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
.chm-tabs button {
  padding: 8px 16px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(15, 23, 42, 0.75);
  color: #cbd5e1;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.chm-tabs button.active {
  border-color: #f5c451;
  background: rgba(245, 196, 81, 0.18);
  color: #fef08a;
}
.chm-head-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.chm-tier-pill {
  padding: 5px 11px;
  border-radius: 99px;
  font-size: 12.5px;
  font-weight: 700;
  border: 1px solid rgba(56, 189, 248, 0.42);
  background: rgba(14, 165, 233, 0.16);
  color: #bae6fd;
}
.chm-tier-pill.t3, .chm-tier-pill.t4 {
  border-color: rgba(245, 196, 81, 0.55);
  background: rgba(245, 196, 81, 0.18);
  color: #fef08a;
}
.chm-ap-pill {
  padding: 5px 11px;
  border-radius: 99px;
  border: 1px solid rgba(245, 196, 81, 0.40);
  background: rgba(245, 196, 81, 0.14);
  color: #fde68a;
  font-size: 12.5px;
  font-weight: 700;
}
.chm-close {
  padding: 7px 14px;
  border-radius: 6px;
  border: 1px solid rgba(248, 113, 113, 0.42);
  background: rgba(127, 29, 29, 0.25);
  color: #fca5a5;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
}
.chm-close:disabled { opacity: 0.45; cursor: wait; }

.chm-body { padding: 16px 20px; overflow-y: auto; flex: 1; }
.chm-profile-grid { display: grid; grid-template-columns: 280px 1fr; gap: 16px; }
.chm-card {
  padding: 14px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.20);
  background: rgba(15, 23, 42, 0.56);
}
.chm-id-card { text-align: center; }
.chm-id-card.empire { border-color: rgba(245, 196, 81, 0.40); }
.chm-id-card.alliance { border-color: rgba(56, 189, 248, 0.42); }
.chm-portrait {
  width: 140px;
  height: 174px;
  object-fit: cover;
  border-radius: 8px;
  border: 2px solid rgba(245, 196, 81, 0.45);
}
.chm-id-name { font-size: 18px; font-weight: 800; color: #f8fafc; margin-top: 8px; }
.chm-id-sub { font-size: 12px; color: #cbd5e1; margin-top: 2px; }
.chm-office-badge {
  display: inline-block;
  margin-top: 6px;
  padding: 3px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(56, 189, 248, 0.16);
  border: 1px solid rgba(56, 189, 248, 0.38);
  color: #bae6fd;
}
.chm-office-badge.t3, .chm-office-badge.t4 {
  background: rgba(245, 196, 81, 0.16);
  border-color: rgba(245, 196, 81, 0.48);
  color: #fef08a;
}
.chm-id-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
  text-align: left;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(148, 163, 184, 0.16);
  font-size: 11px;
  color: #94a3b8;
}
.chm-id-meta b { color: #f1f5f9; }
.chm-rank-prog { margin-top: 12px; text-align: left; }
.chm-rp-head { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px; color: #cbd5e1; }
.chm-rank-prog small { display: block; margin-top: 5px; font-size: 10px; color: #94a3b8; line-height: 1.4; }
.chm-rank-prog small.ok { color: #34d399; }
.chm-warn-box {
  margin-top: 10px;
  padding: 7px 9px;
  border-radius: 6px;
  background: rgba(239, 68, 68, 0.14);
  border: 1px solid rgba(248, 113, 113, 0.35);
  color: #fca5a5;
  font-size: 11px;
  text-align: left;
}

.chm-right-col { display: flex; flex-direction: column; gap: 12px; }
.chm-sec-title { font-size: 12px; font-weight: 700; color: #fde68a; margin-bottom: 8px; }
.chm-auth-brief { margin: 0 0 8px; font-size: 12px; color: #cbd5e1; line-height: 1.5; }
.chm-perm-pills { display: flex; flex-wrap: wrap; gap: 6px; }
.chm-perm {
  padding: 3px 9px;
  border-radius: 6px;
  font-size: 11px;
  background: rgba(30, 41, 59, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.22);
  color: #64748b;
}
.chm-perm.on {
  background: rgba(16, 185, 129, 0.14);
  border-color: rgba(52, 211, 153, 0.42);
  color: #6ee7b7;
}
.chm-stats-list { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; }
.chm-stat-item { display: grid; grid-template-columns: 38px 1fr 56px; align-items: center; gap: 8px; font-size: 12px; }
.chm-stat-item b { text-align: right; color: #f8fafc; font-size: 12px; }
.chm-stat-item em { font-style: normal; color: #34d399; font-size: 10px; }
.chm-bar { height: 7px; border-radius: 99px; background: rgba(30, 41, 59, 0.9); overflow: hidden; }
.chm-bar.sm { height: 5px; flex: 1; }
.chm-bar i { display: block; height: 100%; background: linear-gradient(90deg, #38bdf8, #f5c451); }
.chm-tags-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.chm-tag {
  padding: 2px 9px;
  border-radius: 99px;
  border: 1px solid rgba(56, 189, 248, 0.35);
  background: rgba(14, 165, 233, 0.12);
  color: #bae6fd;
  font-size: 11px;
}

.chm-skills-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.chm-skill-card {
  padding: 10px;
  border-radius: 8px;
  border: 1px solid rgba(245, 196, 81, 0.35);
  background: rgba(245, 196, 81, 0.08);
}
.chm-sk-top { display: flex; justify-content: space-between; font-size: 12px; color: #fef08a; }
.chm-skill-card p { margin: 5px 0 4px; font-size: 11px; color: #cbd5e1; line-height: 1.45; }
.chm-skill-card small { font-size: 10px; color: #34d399; }

.chm-busy-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 12px;
  border-radius: 8px;
  border: 1px solid rgba(245, 196, 81, 0.65);
  background: linear-gradient(90deg, rgba(245, 196, 81, 0.16), rgba(56, 189, 248, 0.12));
  color: #fef08a;
  font-size: 12px;
}
.chm-busy-banner small { margin-left: auto; color: #cbd5e1; font-size: 11px; }
.chm-spinner {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 2px solid rgba(254, 240, 138, 0.25);
  border-top-color: #fde047;
  animation: chmSpin 0.8s linear infinite;
  flex-shrink: 0;
}
@keyframes chmSpin { to { transform: rotate(360deg); } }

.chm-dialogue-stage {
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid rgba(245, 196, 81, 0.45);
  background: linear-gradient(155deg, rgba(16, 26, 48, 0.92), rgba(9, 16, 32, 0.95));
}
.chm-dlg-head { display: flex; gap: 12px; align-items: flex-start; }
.chm-dlg-ava {
  width: 58px;
  height: 72px;
  object-fit: cover;
  border-radius: 7px;
  border: 1px solid rgba(245, 196, 81, 0.5);
  flex-shrink: 0;
}
.chm-dlg-meta { flex: 1; min-width: 0; }
.chm-dlg-title { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 15px; }
.chm-dlg-rank { font-size: 12.5px; padding: 2px 8px; border-radius: 4px; background: rgba(56, 189, 248, 0.16); color: #bae6fd; }
.chm-dlg-occ { font-size: 13px; color: #fde68a; }
.chm-dlg-src {
  margin-left: auto;
  font-size: 12px;
  padding: 2px 9px;
  border-radius: 99px;
  background: rgba(148, 163, 184, 0.16);
  color: #cbd5e1;
}
.chm-dlg-src.llm { background: rgba(16, 185, 129, 0.18); color: #6ee7b7; border: 1px solid rgba(52, 211, 153, 0.4); }
.chm-dlg-text { margin: 8px 0; font-size: 15px; color: #f8fafc; line-height: 1.68; }
.chm-dlg-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.chm-dlg-gain { font-size: 13px; color: #6ee7b7; font-weight: 600; }
.chm-dlg-toggle {
  padding: 4px 10px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(30, 41, 59, 0.7);
  color: #bae6fd;
  font-size: 12.5px;
  cursor: pointer;
}
.chm-dlg-history {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(148, 163, 184, 0.18);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.chm-dlg-hist-row { font-size: 13px; color: #cbd5e1; line-height: 1.5; }
.chm-dlg-hist-row b { display: block; color: #94a3b8; font-size: 12px; }

.chm-social-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
  padding: 9px 14px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.20);
  font-size: 13.5px;
}
.chm-stat-picks { display: flex; gap: 6px; flex-wrap: wrap; }
.chm-stat-picks button {
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(30, 41, 59, 0.7);
  color: #cbd5e1;
  font-size: 13px;
  cursor: pointer;
}
.chm-stat-picks button.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.20);
  color: #e0f2fe;
  font-weight: 700;
}

.chm-group-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 6px 0 10px;
  font-size: 14px;
  font-weight: 700;
  color: #fef08a;
}
.chm-group-head small { font-weight: 400; font-size: 12.5px; color: #94a3b8; }
.chm-group-head.locked-head { margin-top: 18px; color: #94a3b8; }

.chm-rel-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
.chm-rel-card {
  padding: 13px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.20);
  background: rgba(15, 23, 42, 0.62);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.chm-rel-card.superior { border-color: rgba(245, 196, 81, 0.50); background: rgba(245, 196, 81, 0.06); }
.chm-rel-card.locked { opacity: 0.74; border-style: dashed; border-color: rgba(148, 163, 184, 0.28); }
.chm-rel-top { display: flex; gap: 11px; }
.chm-rel-avatar { width: 54px; height: 68px; object-fit: cover; border-radius: 6px; border: 1px solid rgba(255,255,255,0.22); }
.chm-rel-avatar.dim { filter: grayscale(0.55) brightness(0.75); }
.chm-rel-meta { flex: 1; min-width: 0; }
.chm-rel-name { display: flex; justify-content: space-between; align-items: center; font-size: 15px; }
.chm-camp { font-size: 12px; padding: 2px 8px; border-radius: 99px; background: rgba(56, 189, 248, 0.14); color: #7dd3fc; }
.chm-camp.superior { background: rgba(245, 196, 81, 0.22); color: #fef08a; }
.chm-camp.locked { background: rgba(100, 116, 139, 0.25); color: #cbd5e1; }
.chm-rel-sub { font-size: 12.5px; color: #94a3b8; margin-top: 3px; }
.chm-access-ok { font-size: 12px; color: #6ee7b7; margin-top: 2px; }
.chm-lock-reason { font-size: 12.5px; color: #fca5a5; margin-top: 5px; line-height: 1.45; }
.chm-aff-row { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 12.5px; color: #fde68a; }
.chm-mentor-pill {
  padding: 5px 10px;
  border-radius: 6px;
  background: rgba(245, 196, 81, 0.10);
  border: 1px solid rgba(245, 196, 81, 0.28);
  color: #fde68a;
  font-size: 12.5px;
}
.chm-mentor-pill.learned {
  background: rgba(16, 185, 129, 0.12);
  border-color: rgba(52, 211, 153, 0.35);
  color: #6ee7b7;
}
.chm-mentor-pill.locked {
  background: rgba(30, 41, 59, 0.65);
  border-color: rgba(148, 163, 184, 0.22);
  color: #94a3b8;
}
.chm-quote { font-size: 13px; color: #cbd5e1; line-height: 1.55; font-style: italic; }
.chm-rel-actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-top: auto; }
.chm-act {
  padding: 7px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(30, 41, 59, 0.78);
  color: #e2e8f0;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.chm-act.cyan { border-color: rgba(56, 189, 248, 0.40); color: #bae6fd; }
.chm-act.gold { border-color: rgba(245, 196, 81, 0.45); color: #fef08a; }
.chm-act:disabled { opacity: 0.40; cursor: not-allowed; }

.chm-hist-intro {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(56, 189, 248, 0.08);
  border: 1px solid rgba(56, 189, 248, 0.26);
  font-size: 12px;
  line-height: 1.55;
  color: #cbd5e1;
  margin-bottom: 12px;
}
.chm-empty {
  padding: 24px 16px;
  text-align: center;
  color: #94a3b8;
  font-size: 12px;
  border: 1px dashed rgba(148, 163, 184, 0.24);
  border-radius: 8px;
}
.chm-fork-list { display: flex; flex-direction: column; gap: 10px; }
.chm-fork-card {
  padding: 12px 14px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.62);
}
.chm-fork-card.if_fork {
  border-color: rgba(245, 196, 81, 0.48);
  background: rgba(245, 196, 81, 0.08);
}
.chm-fk-head { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.chm-fk-head small { margin-left: auto; color: #94a3b8; font-size: 11px; }
.chm-fk-badge {
  padding: 2px 8px;
  border-radius: 99px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
}
.chm-fk-badge.if_fork { background: rgba(245, 196, 81, 0.22); color: #fef08a; }
.chm-fk-choice { margin-top: 6px; font-size: 11px; color: #fde68a; }
.chm-fk-desc { margin: 4px 0 0; font-size: 12px; color: #cbd5e1; line-height: 1.5; }
</style>
