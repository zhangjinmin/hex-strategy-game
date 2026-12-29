<template>
  <div class="cs2-root">
    <!-- 深空星空底纹 -->
    <div class="cs2-bg-glow"></div>

    <!-- 顶部整备导航栏 -->
    <header class="cs2-header">
      <div class="cs2-title-group">
        <div class="cs2-kicker">LEGEND OF THE GALACTIC HEROES · GALACTIC CHRONICLE</div>
        <h1 class="cs2-title">银河大战略 · 战役整备大厅</h1>
      </div>
      <div class="cs2-header-actions">
        <button
          v-if="activeCampaignSummary"
          class="cs2-btn resume"
          @click="resumeActiveCampaign"
        >
          ▶ 继续当前战局（{{ activeCampaignSummary.dateLabel }} · {{ activeCampaignSummary.protagonistName }}）
        </button>
        <button class="cs2-btn ghost" @click="goBackTitle">← 返回标题</button>
      </div>
    </header>

    <!-- 三栏核心整备区：左=剧本年代 | 中=4EX态势与实录舰队 | 右=历史名将/自建人物 -->
    <main class="cs2-main">
      <!-- 第 1 栏：剧本与宇宙历时代列表（11 部：少尉自建线 + 10 部 4EX 官方实录） -->
      <section class="cs2-col cs2-col-scenarios">
        <div class="cs2-sec-head">
          <span>① 选择剧本与宇宙历年代</span>
          <small>共 {{ SCENARIOS.length }} 部</small>
        </div>
        <div class="cs2-scenario-list">
          <button
            v-for="sc in SCENARIOS"
            :key="sc.id"
            class="cs2-sc-item"
            :data-scenario-id="sc.id"
            :class="{ active: selectedScenarioId === sc.id, official: sc.isFourExOfficial }"
            @click="selectScenario(sc.id)"
          >
            <div class="cs2-sc-top">
              <span class="cs2-sc-code" :class="{ custom: sc.recommendedForCustom }">{{ sc.code }}</span>
              <span class="cs2-sc-date">UC {{ sc.year }}.{{ sc.month }}.{{ sc.day }}</span>
              <span v-if="sc.recommendedForCustom" class="cs2-tag gold">推荐自建</span>
              <span v-else-if="sc.isFourExOfficial" class="cs2-tag cyan">正史剧本</span>
            </div>
            <div class="cs2-sc-name">{{ sc.name.replace(/^UC[\d.]+\s*·\s*/, '') }}</div>
            <div class="cs2-sc-sub">{{ sc.subtitle }}</div>
          </button>
        </div>
      </section>

      <!-- 第 2 栏：剧本战略态势预览、4EX 历史简报、阵营切换与实录舰队清单 -->
      <section class="cs2-col cs2-col-brief">
        <div class="cs2-sec-head">
          <span>② 剧本实录态势与效忠阵营</span>
          <small>{{ selectedScenario.code }} · 宇宙历 {{ selectedScenario.year }}年{{ selectedScenario.month }}月{{ selectedScenario.day }}日</small>
        </div>

        <div class="cs2-brief-scroll">
          <!-- 剧本标题与 4EX 简报 -->
          <div class="cs2-brief-card">
            <div class="cs2-brief-title">{{ selectedScenario.name }}</div>
            <p class="cs2-brief-text">{{ scenarioBriefingText }}</p>

            <!-- 59星域势力分布条 -->
            <div class="cs2-territory-bar-wrap">
              <div class="cs2-territory-labels">
                <span class="t-emp">银河帝国 {{ scenarioStats.empireStars }} 星系</span>
                <span class="t-neu">中立/费沙 {{ scenarioStats.neutralStars }}</span>
                <span class="t-all">自由行星同盟 {{ scenarioStats.allianceStars }} 星系</span>
              </div>
              <div class="cs2-territory-bar">
                <i class="b-emp" :style="{ width: (scenarioStats.empireStars / 59 * 100) + '%' }"></i>
                <i class="b-neu" :style="{ width: (scenarioStats.neutralStars / 59 * 100) + '%' }"></i>
                <i class="b-all" :style="{ width: (scenarioStats.allianceStars / 59 * 100) + '%' }"></i>
              </div>
              <div class="cs2-landmark-pills">
                <span class="cs2-lm-pill" :class="scenarioStats.iserlohnOwner">
                  伊谢尔伦要塞：<b>{{ ownerLabel(scenarioStats.iserlohnOwner) }}</b>
                </span>
                <span class="cs2-lm-pill" :class="scenarioStats.fezzanOwner">
                  费沙回廊：<b>{{ fezzanStatusLabel }}</b>
                </span>
                <span v-if="scenarioStats.contestedNames.length > 0" class="cs2-lm-pill alert">
                  ⚔ 开局对峙：<b>{{ scenarioStats.contestedNames.join('、') }}</b>
                </span>
              </div>
            </div>

            <!-- 双方现役兵力实录对比 -->
            <div class="cs2-force-compare">
              <div class="cs2-force-box empire">
                <div class="cs2-force-head">银河帝国现役军力</div>
                <div class="cs2-force-num">
                  <b>{{ scenarioStats.empireFleets.length }}</b> 支舰队 ·
                  <b>{{ scenarioStats.empireTotalShips.toLocaleString() }}</b> 艘
                </div>
              </div>
              <div class="cs2-force-box alliance">
                <div class="cs2-force-head">自由行星同盟现役军力</div>
                <div class="cs2-force-num">
                  <b>{{ scenarioStats.allianceFleets.length }}</b> 支舰队 ·
                  <b>{{ scenarioStats.allianceTotalShips.toLocaleString() }}</b> 艘
                </div>
              </div>
            </div>
          </div>

          <!-- 效忠阵营选择 -->
          <div class="cs2-faction-pick">
            <button
              class="cs2-fac-btn empire"
              data-faction="empire"
              :class="{ active: selectedFaction === 'empire' }"
              @click="selectFaction('empire')"
            >
              <div class="cs2-fac-title">★ 效忠银河帝国</div>
              <div class="cs2-fac-sub">首都奥丁（瓦尔哈拉） · 高登巴姆 / 罗严克拉姆体系</div>
            </button>
            <button
              class="cs2-fac-btn alliance"
              data-faction="alliance"
              :class="{ active: selectedFaction === 'alliance' }"
              @click="selectFaction('alliance')"
            >
              <div class="cs2-fac-title">★ 效忠自由行星同盟</div>
              <div class="cs2-fac-sub">首都海尼森（巴拉特） · 民主共和宇宙舰队</div>
            </button>
          </div>

          <!-- 本阵营 4EX 实录现役舰队配置一览（点击舰队选司令，点击副官标签直选该副官！） -->
          <div class="cs2-fleets-preview">
            <div class="cs2-sub-head">
              <span>{{ selectedFaction === 'empire' ? '银河帝国' : '自由行星同盟' }} · 本剧本现役舰队配置（{{ activeFactionFleets.length }} 支）</span>
              <small>点舰队选司令 · 点副官标签直选副官</small>
            </div>
            <div class="cs2-fleet-table">
              <div
                v-for="fl in activeFactionFleets"
                :key="fl.fleetNo + '_' + fl.commanderId"
                class="cs2-fl-row"
                :class="{ active: protagonistMode === 'historical' && selectedHistoricalId === fl.commanderId }"
                @click="pickOfficerById(fl.commanderId)"
              >
                <div class="cs2-fl-left">
                  <span class="cs2-fl-no">#{{ fl.fleetNo }}</span>
                  <b>{{ fl.name }}</b>
                  <span v-if="fl.flagshipName" class="cs2-fl-flag">{{ fl.flagshipName }}</span>
                </div>
                <div class="cs2-fl-mid">
                  <div class="cs2-fl-node-line">
                    <span class="cs2-fl-node">驻 {{ nodeNameOf(fl.nodeId) }}</span>
                    <span v-if="fl.staffIds.length > 0" class="cs2-fl-bonus">
                      副官 {{ fl.staffIds.length }}/5 · 战力 +{{ previewFleetPowerBonus(fl) }}%
                    </span>
                  </div>
                  <div v-if="fl.staffIds.length > 0" class="cs2-fl-staff-chips">
                    <button
                      v-for="(sid, si) in fl.staffIds"
                      :key="sid"
                      type="button"
                      class="cs2-staff-chip"
                      :class="{ active: protagonistMode === 'historical' && selectedHistoricalId === sid }"
                      :title="'点击以副官【' + fl.staffNames[si] + '】身份随本舰队出征'"
                      @click.stop="pickOfficerById(sid)"
                    >
                      {{ fl.staffNames[si] }}
                    </button>
                  </div>
                </div>
                <div class="cs2-fl-right">
                  <b>{{ totalShipsOf(fl.composition).toLocaleString() }} 艘</b>
                  <small>
                    战{{ fl.composition.battleships }} · 巡{{ fl.composition.cruisers }} · 驱{{ fl.composition.destroyers }}
                    <template v-if="fl.composition.carriers > 0"> · 航{{ fl.composition.carriers }}</template>
                  </small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 第 3 栏：主角选定（历史人物 4EX 实录名录 vs 自定义建角） -->
      <section class="cs2-col cs2-col-officer">
        <div class="cs2-sec-head">
          <span>③ 选定出战主角（历史 / 自建）</span>
        </div>

        <div class="cs2-mode-tabs">
          <button
            class="cs2-tab"
            data-mode="historical"
            :class="{ active: protagonistMode === 'historical' }"
            @click="protagonistMode = 'historical'"
          >
            历史人物（在籍 {{ factionOfficers.length }} 名）
          </button>
          <button
            class="cs2-tab"
            data-mode="custom"
            :class="{ active: protagonistMode === 'custom' }"
            @click="protagonistMode = 'custom'"
          >
            自定义人物（{{ factionCustomOfficers.length }} / {{ allCustomOfficers.length }}）
          </button>
        </div>

        <!-- 模式 A：历史人物（4EX 全量在世在籍军官 · 含准尉至元帅与舰队副官） -->
        <div v-if="protagonistMode === 'historical'" class="cs2-officer-panel">
          <div class="cs2-search-row">
            <input
              v-model.trim="officerQuery"
              class="cs2-search"
              placeholder="搜索姓名、军衔、旗舰或驻地..."
            />
          </div>
          <div class="cs2-role-filters">
            <button type="button" class="cs2-filter-pill" data-role-filter="all" :class="{ active: officerRoleFilter === 'all' }" @click="officerRoleFilter = 'all'">
              全部 {{ factionOfficers.length }}
            </button>
            <button type="button" class="cs2-filter-pill" data-role-filter="commander" :class="{ active: officerRoleFilter === 'commander' }" @click="officerRoleFilter = 'commander'">
              舰队司令 {{ officerRoleCounts.commander }}
            </button>
            <button type="button" class="cs2-filter-pill" data-role-filter="staff" :class="{ active: officerRoleFilter === 'staff' }" @click="officerRoleFilter = 'staff'">
              舰队副官 {{ officerRoleCounts.staff }}
            </button>
            <button type="button" class="cs2-filter-pill" data-role-filter="junior" :class="{ active: officerRoleFilter === 'junior' }" @click="officerRoleFilter = 'junior'">
              校尉基层 {{ officerRoleCounts.junior }}
            </button>
          </div>

          <div class="cs2-officer-list">
            <button
              v-for="off in filteredOfficers"
              :key="off.id"
              class="cs2-off-card"
              :data-officer-id="off.id"
              :data-officer-name="off.name"
              :class="{ active: selectedHistoricalId === off.id }"
              @click="selectedHistoricalId = off.id"
            >
              <img :src="off.portraitUrl" class="cs2-off-ava" alt="" />
              <div class="cs2-off-body">
                <div class="cs2-off-top">
                  <b>{{ off.name }}</b>
                  <span class="cs2-rank-badge" :class="{ junior: off.rankLevel < 7 }">{{ off.rankName }}</span>
                  <span v-if="off.fleetRole === 'staff'" class="cs2-staff-badge">副官</span>
                  <span class="cs2-node-mini">{{ nodeNameOf(off.nodeId) }}</span>
                </div>
                <div class="cs2-off-role">{{ off.roleLabel }}</div>
                <div class="cs2-off-mini-stats">
                  <span>统{{ off.profile.stats.command }}</span>
                  <span>攻{{ off.profile.stats.attack }}</span>
                  <span>防{{ off.profile.stats.defense }}</span>
                  <span>机{{ off.profile.stats.mobility }}</span>
                  <span>情{{ off.profile.stats.intelligence }}</span>
                  <span>运{{ off.profile.stats.operations }}</span>
                </div>
              </div>
            </button>
          </div>
        </div>

        <!-- 模式 B：自定义人物建角库 -->
        <div v-else class="cs2-officer-panel">
          <button class="cs2-btn gold w-full" style="margin-bottom: 10px;" @click="showCustomCreator = true">
            + 新建 / 编辑自定义人物（头像 · 7维配点 · 28维标签 · 专属旗舰）
          </button>

          <div v-if="factionCustomOfficers.length === 0" class="cs2-empty-custom">
            <p>当前「{{ selectedFaction === 'empire' ? '银河帝国' : '自由行星同盟' }}」尚无已保存的自建军官。</p>
            <p class="muted">点击上方按钮即可捏出你的原创军官，支持从「少尉」起步或直接以「准将/中将」统兵改写银河史！</p>
          </div>

          <div v-else class="cs2-officer-list">
            <button
              v-for="co in factionCustomOfficers"
              :key="co.id"
              class="cs2-off-card"
              :data-custom-id="co.id"
              :class="{ active: selectedCustomOfficerId === co.id }"
              @click="selectedCustomOfficerId = co.id"
            >
              <img :src="resolveOfficerPortrait(co)" class="cs2-off-ava" alt="" />
              <div class="cs2-off-body">
                <div class="cs2-off-top">
                  <b>{{ co.name }}</b>
                  <span class="cs2-rank-badge">{{ selectedScenarioId === 'academy_793' ? '少尉（剧本限定）' : co.startingRank }}</span>
                </div>
                <div class="cs2-off-role">旗舰：{{ co.flagshipName }} · {{ co.bio || '原创银河军官' }}</div>
                <div class="cs2-off-mini-stats">
                  <span>统{{ co.stats.command }}</span>
                  <span>攻{{ co.stats.attack }}</span>
                  <span>防{{ co.stats.defense }}</span>
                  <span>机{{ co.stats.mobility }}</span>
                  <span>战{{ co.stats.tactics }}</span>
                </div>
              </div>
            </button>
          </div>
        </div>

        <!-- 当前选中主角详览卡片 -->
        <div v-if="spotlightProtagonist" class="cs2-spotlight">
          <div class="cs2-sp-head">
            <img :src="spotlightProtagonist.portraitUrl" class="cs2-sp-ava" alt="" />
            <div class="cs2-sp-info">
              <div class="cs2-sp-name">
                <b>{{ spotlightProtagonist.name }}</b>
                <span class="cs2-rank-badge" :class="{ junior: spotlightProtagonist.isJunior }">
                  {{ spotlightProtagonist.rankName }}
                </span>
                <span class="cs2-tier-chip" :class="'t' + spotlightProtagonist.authority.tier">
                  {{ spotlightProtagonist.authority.tierCode }} · {{ spotlightProtagonist.authority.tierLabel }}
                </span>
              </div>
              <div class="cs2-sp-meta">
                官职：<b>{{ spotlightProtagonist.authority.officeTitle }}</b> · 驻地：<b>{{ spotlightProtagonist.garrisonName }}</b>
              </div>
              <div class="cs2-sp-duty">{{ spotlightProtagonist.authority.dutyBrief }}</div>
              <div v-if="spotlightProtagonist.staffSummary" class="cs2-sp-staff">{{ spotlightProtagonist.staffSummary }}</div>
            </div>
          </div>

          <div class="cs2-sp-stats">
            <div v-for="st in spotlightStats" :key="st.label" class="cs2-sp-stat">
              <span>{{ st.label }}</span>
              <div class="cs2-sp-bar"><i :style="{ width: st.pct + '%' }"></i></div>
              <b>{{ st.val }}<em v-if="st.delta > 0" class="cs2-sp-delta">+{{ st.delta }}</em></b>
            </div>
          </div>

          <label class="cs2-roster-toggle">
            <input v-model="includeCustomRoster" type="checkbox" />
            <span>启用「多自建人物库同局共存」（其余自建角色将作为同僚/敌将登场）</span>
          </label>
        </div>
      </section>
    </main>

    <!-- 底部正式启航行动条 -->
    <footer class="cs2-footer">
      <div class="cs2-launch-summary">
        <span class="cs2-sum-badge" :class="selectedFaction">
          {{ selectedFaction === 'empire' ? '银河帝国' : '自由行星同盟' }}
        </span>
        <b>{{ selectedScenario.name }}</b>
        <span class="cs2-sum-sep">|</span>
        <span>主角：<b>{{ spotlightProtagonist?.name ?? '未选定' }}</b>（{{ spotlightProtagonist?.rankName ?? '-' }}）</span>
        <span class="cs2-sum-sep">|</span>
        <span>初始驻地：<b>{{ spotlightProtagonist?.garrisonName ?? '-' }}</b></span>
      </div>

      <button
        class="cs2-launch-btn"
        :disabled="!canLaunch"
        @click="launchCampaign"
      >
        ★ 正式启航 · 进入 3D 银河星图
      </button>
    </footer>

    <!-- 自定义人物建角器弹窗 -->
    <CustomOfficerCreator
      v-if="showCustomCreator"
      @close="showCustomCreator = false"
      @saved="onCustomSaved"
      @launch="onCustomLaunchDirect"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useGameStore } from '../../store/gameStore';
import { mapTopologyData } from '../../config/mapTopologyData';
import type { AdmiralProfile } from '../../game/brainV2/types';
import {
  totalLoreShipsOf,
  type LoreFleetComposition,
} from '../../game/tacticalV2/battleBridgeV2';
import type { V2Faction } from '../../game/tacticalV2/types';
import {
  getActiveCampaignSummaryV2,
  startNewCampaignV2,
} from '../../game/strategicV2/campaignSessionV2';
import { resolveFourExPackage } from '../../game/strategicV2/strategicEngineV2';
import type { FourExFleetSeed } from '../../game/strategicV2/fourExScenariosData';
import {
  buildFourExOfficerProfile,
  computeFleetEffectiveReport,
  MAX_FLEET_STAFF_SLOTS,
  type FleetEffectiveReport,
} from '../../game/strategicV2/fleetStaffSystem';
import { customOfficerState, type CustomOfficerRecord } from '../../game/strategicV2/customOfficerStore';
import { resolveOfficerPortrait } from '../../game/strategicV2/careerContentV2';
import {
  previewSetupAuthorityTier,
  rankNameToIndex,
} from '../../game/strategicV2/authoritySystemV2';
import {
  STRATEGIC_V2_SCENARIOS,
  type StrategicOwner,
  type StrategicScenarioId,
} from '../../game/strategicV2/types';
import CustomOfficerCreator from './CustomOfficerCreator.vue';

const store = useGameStore() as any;
const SCENARIOS = STRATEGIC_V2_SCENARIOS;

const NODE_NAME_MAP = new Map<number, string>(
  mapTopologyData.map((n) => [n.id ?? 0, n.name || `星系-${n.id}`]),
);

const activeCampaignSummary = computed(() => getActiveCampaignSummaryV2());

// 默认进入经典 4EX-S01「亚斯提星域会战」（或继续查看上次选择的剧本）
const selectedScenarioId = ref<StrategicScenarioId>('four_ex_01');
const selectedFaction = ref<V2Faction>('empire');
const protagonistMode = ref<'historical' | 'custom'>('historical');
const selectedHistoricalId = ref<number>(81); // 默认莱因哈特 (4EX id=81)
const selectedCustomOfficerId = ref<number | null>(null);
const includeCustomRoster = ref<boolean>(true);
const officerQuery = ref<string>('');
const officerRoleFilter = ref<'all' | 'commander' | 'staff' | 'junior'>('all');
const showCustomCreator = ref<boolean>(false);

const selectedScenario = computed(
  () => SCENARIOS.find((s) => s.id === selectedScenarioId.value) ?? SCENARIOS[1],
);

const fourExPkg = computed(() => resolveFourExPackage(selectedScenarioId.value));

const scenarioBriefingText = computed(() => {
  if (selectedScenarioId.value === 'academy_793') {
    return selectedScenario.value.briefing;
  }
  return fourExPkg.value.briefing || selectedScenario.value.briefing;
});

function nodeNameOf(id: number): string {
  if (id === 99) return '太阳系 · 地球';
  return NODE_NAME_MAP.get(id) ?? `星系 #${id}`;
}

function ownerLabel(o: StrategicOwner): string {
  if (o === 'empire') return '银河帝国';
  if (o === 'alliance') return '自由行星同盟';
  return '中立';
}

function totalShipsOf(c: LoreFleetComposition): number {
  return totalLoreShipsOf(c);
}

const scenarioStats = computed(() => {
  const pkg = fourExPkg.value;
  let empireStars = 0;
  let allianceStars = 0;
  let neutralStars = 0;
  for (const raw of mapTopologyData) {
    const id = raw.id ?? 0;
    const ow: StrategicOwner = id === 99
      ? 'neutral'
      : (pkg.starOwners[id] ?? (raw.ownerFactionId === 2 ? 'empire' : (raw.ownerFactionId === 1 ? 'alliance' : 'neutral')));
    if (ow === 'empire') empireStars++;
    else if (ow === 'alliance') allianceStars++;
    else neutralStars++;
  }

  const empireFleets = pkg.fleets.filter((f) => f.faction === 'empire');
  const allianceFleets = pkg.fleets.filter((f) => f.faction === 'alliance');
  const empireTotalShips = empireFleets.reduce((s, f) => s + totalLoreShipsOf(f.composition), 0);
  const allianceTotalShips = allianceFleets.reduce((s, f) => s + totalLoreShipsOf(f.composition), 0);

  const empNodes = new Set(empireFleets.map((f) => f.nodeId));
  const contestedIds = [...new Set(allianceFleets.map((f) => f.nodeId).filter((nid) => empNodes.has(nid)))];
  const contestedNames = contestedIds.map((nid) => nodeNameOf(nid));

  return {
    empireStars,
    allianceStars,
    neutralStars,
    empireFleets,
    allianceFleets,
    empireTotalShips,
    allianceTotalShips,
    iserlohnOwner: (pkg.starOwners[1] ?? 'empire') as StrategicOwner,
    fezzanOwner: (pkg.starOwners[29] ?? 'neutral') as StrategicOwner,
    contestedNames,
  };
});

const fezzanStatusLabel = computed(() => {
  if (selectedScenarioId.value === 'academy_793') return '中立自治领（封锁）';
  if (scenarioStats.value.fezzanOwner === 'empire') return '已被帝国军压制占领';
  if (fourExPkg.value.fezzanEmpirePassage) return '帝国已获借道密约';
  if (fourExPkg.value.fezzanAlliancePassage) return '同盟已获借道密约';
  return '中立自治领（封锁）';
});

const activeFactionFleets = computed(() =>
  selectedFaction.value === 'empire'
    ? scenarioStats.value.empireFleets
    : scenarioStats.value.allianceFleets,
);

interface SelectableHistoricalOfficer {
  id: number;
  name: string;
  faction: V2Faction;
  rankLevel: number;
  rankName: string;
  nodeId: number;
  fleetRole: 'commander' | 'staff' | 'garrison';
  hasFleet: boolean;
  fleetName: string;
  flagshipName: string;
  fleetShips: number;
  roleLabel: string;
  staffSummary: string;
  staffReport: FleetEffectiveReport | null;
  profile: AdmiralProfile;
  portraitUrl: string;
}

const officerProfileCache = computed(() => {
  const pkg = fourExPkg.value;
  const map = new Map<number, AdmiralProfile>();
  for (const off of pkg.officers) {
    map.set(off.id, buildFourExOfficerProfile({
      id: off.id,
      name: off.name,
      faction: off.faction,
      rankName: off.rankName,
      stats4ex: off.stats4ex,
    }));
  }
  return map;
});

function computePreviewReportForFleet(fl: FourExFleetSeed): FleetEffectiveReport {
  const cache = officerProfileCache.value;
  const cmd = cache.get(fl.commanderId) ?? buildFourExOfficerProfile({
    id: fl.commanderId,
    name: fl.commanderName,
    faction: fl.faction,
    rankName: '中将',
    flagshipName: fl.flagshipName,
  });
  const staff = fl.staffIds
    .map((sid, idx) => cache.get(sid) ?? buildFourExOfficerProfile({
      id: sid,
      name: fl.staffNames[idx] || `幕僚#${sid}`,
      faction: fl.faction,
      rankName: '上校',
    }))
    .slice(0, MAX_FLEET_STAFF_SLOTS);
  return computeFleetEffectiveReport(cmd, staff);
}

function previewFleetPowerBonus(fl: FourExFleetSeed): number {
  return computePreviewReportForFleet(fl).powerBonusPct;
}

const factionOfficers = computed<SelectableHistoricalOfficer[]>(() => {
  const pkg = fourExPkg.value;
  const fac = selectedFaction.value;
  const isAcademy = selectedScenarioId.value === 'academy_793';

  const fleetByCommanderId = new Map(
    pkg.fleets.filter((f) => f.faction === fac).map((f) => [f.commanderId, f]),
  );
  const staffFleetById = new Map<number, FourExFleetSeed>();
  for (const fl of pkg.fleets) {
    if (fl.faction !== fac) continue;
    for (const sid of fl.staffIds) {
      if (!staffFleetById.has(sid)) staffFleetById.set(sid, fl);
    }
  }

  const seen = new Set<number>();
  const rows: SelectableHistoricalOfficer[] = [];
  const cache = officerProfileCache.value;

  for (const off of pkg.officers) {
    if (off.faction !== fac || seen.has(off.id)) continue;
    seen.add(off.id);

    const fl = fleetByCommanderId.get(off.id);
    const stFl = !fl ? staffFleetById.get(off.id) : undefined;
    const baseProf = cache.get(off.id) ?? buildFourExOfficerProfile({
      id: off.id,
      name: off.name,
      faction: fac,
      rankName: off.rankName,
      stats4ex: off.stats4ex,
    });
    const profile: AdmiralProfile = {
      ...baseProf,
      stats: { ...baseProf.stats },
      tags: [...baseProf.tags],
    };

    const effectiveRankLevel = isAcademy ? 1 : off.rankLevel;
    const effectiveRankName = isAcademy ? '少尉' : off.rankName;
    const effectiveNode = isAcademy ? (fac === 'empire' ? 48 : 9) : (fl?.nodeId ?? stFl?.nodeId ?? off.nodeId);
    const flagship = (fl?.flagshipName && fl.flagshipName.trim())
      ? fl.flagshipName
      : (profile.flagshipName || (fac === 'empire' ? '标准帝国战舰' : '标准同盟战舰'));

    let roleLabel = '';
    let staffSummary = '';
    let staffReport: FleetEffectiveReport | null = null;
    let fleetShips = 0;
    const fleetRole: 'commander' | 'staff' | 'garrison' = isAcademy
      ? 'garrison'
      : (fl ? 'commander' : (stFl ? 'staff' : 'garrison'));

    if (isAcademy) {
      roleLabel = '军校新任少尉 · 边陲巡逻分遣队（慢热晋升线）';
    } else if (fl) {
      fleetShips = totalLoreShipsOf(fl.composition);
      staffReport = computePreviewReportForFleet(fl);
      roleLabel = `实录统帅：${fl.name}（${fleetShips.toLocaleString()}艘 · 副官 ${fl.staffIds.length}/5）`;
      staffSummary = fl.staffIds.length > 0
        ? `配属副官 ${fl.staffIds.length}/5（战力 +${staffReport.powerBonusPct}%）：${fl.staffNames.join('、')}`
        : '当前无配属副官 · 进入战略星图后最多可任命 5 名副官';
    } else if (stFl) {
      fleetShips = totalLoreShipsOf(stFl.composition);
      roleLabel = `实录舰队副官：隶属「${stFl.name}」（司令 ${stFl.commanderName} · ${fleetShips.toLocaleString()}艘）`;
      staffSummary = `随本舰队参与 3D 会战并累计副官军功，晋升准将后独立成军并可自选 5 名副官`;
    } else if (effectiveRankLevel < 7) {
      roleLabel = `驻地基层${effectiveRankName} · 巡逻分遣队（治理驻地 + 攒功升准将）`;
    } else {
      roleLabel = `驻地待命将官 · 率特遣分队启航（可任命 5 名副官）`;
    }

    rows.push({
      id: off.id,
      name: off.name,
      faction: fac,
      rankLevel: effectiveRankLevel,
      rankName: effectiveRankName,
      nodeId: effectiveNode,
      fleetRole,
      hasFleet: !!fl,
      fleetName: fl?.name ?? stFl?.name ?? '',
      flagshipName: flagship,
      fleetShips,
      roleLabel,
      staffSummary,
      staffReport,
      profile,
      portraitUrl: resolveOfficerPortrait(profile),
    });
  }

  const defLead = fac === 'empire' ? selectedScenario.value.defaultEmpireAdmiral : selectedScenario.value.defaultAllianceAdmiral;
  const roleOrd = { commander: 0, staff: 1, garrison: 2 };
  return rows.sort((a, b) => {
    if (a.name === defLead) return -1;
    if (b.name === defLead) return 1;
    if (roleOrd[a.fleetRole] !== roleOrd[b.fleetRole]) return roleOrd[a.fleetRole] - roleOrd[b.fleetRole];
    return b.rankLevel - a.rankLevel || b.profile.stats.command - a.profile.stats.command;
  });
});

const officerRoleCounts = computed(() => {
  const list = factionOfficers.value;
  return {
    commander: list.filter((o) => o.fleetRole === 'commander').length,
    staff: list.filter((o) => o.fleetRole === 'staff').length,
    junior: list.filter((o) => o.rankLevel < 7).length,
  };
});

const filteredOfficers = computed(() => {
  const q = officerQuery.value.toLowerCase();
  return factionOfficers.value.filter((o) => {
    if (officerRoleFilter.value === 'commander' && o.fleetRole !== 'commander') return false;
    if (officerRoleFilter.value === 'staff' && o.fleetRole !== 'staff') return false;
    if (officerRoleFilter.value === 'junior' && o.rankLevel >= 7) return false;
    if (!q) return true;
    return o.name.toLowerCase().includes(q)
      || o.rankName.toLowerCase().includes(q)
      || o.flagshipName.toLowerCase().includes(q)
      || nodeNameOf(o.nodeId).toLowerCase().includes(q)
      || o.fleetName.toLowerCase().includes(q);
  });
});

const allCustomOfficers = computed(() => customOfficerState.officers);
const factionCustomOfficers = computed(() =>
  customOfficerState.officers.filter((o) => o.faction === selectedFaction.value),
);

function syncDefaultProtagonist() {
  const sc = selectedScenario.value;
  if (protagonistMode.value === 'historical') {
    const defName = selectedFaction.value === 'empire' ? sc.defaultEmpireAdmiral : sc.defaultAllianceAdmiral;
    const list = factionOfficers.value;
    const match = list.find((o) => o.name === defName || o.name.includes(defName)) ?? list[0];
    if (match) selectedHistoricalId.value = match.id;
  } else {
    const fList = factionCustomOfficers.value;
    if (!fList.some((c) => c.id === selectedCustomOfficerId.value)) {
      selectedCustomOfficerId.value = fList[0]?.id ?? null;
    }
  }
}

watch([selectedScenarioId, selectedFaction], () => {
  officerRoleFilter.value = 'all';
  syncDefaultProtagonist();
}, { immediate: true });

watch(protagonistMode, () => {
  syncDefaultProtagonist();
});

function selectScenario(id: StrategicScenarioId) {
  selectedScenarioId.value = id;
  if (id === 'academy_793' && factionCustomOfficers.value.length > 0) {
    protagonistMode.value = 'custom';
    selectedCustomOfficerId.value = factionCustomOfficers.value[0].id;
  }
}

function selectFaction(f: V2Faction) {
  selectedFaction.value = f;
}

function pickOfficerById(officerId: number) {
  protagonistMode.value = 'historical';
  officerRoleFilter.value = 'all';
  selectedHistoricalId.value = officerId;
}

const selectedHistoricalObj = computed(
  () => factionOfficers.value.find((o) => o.id === selectedHistoricalId.value) ?? factionOfficers.value[0] ?? null,
);

const selectedCustomObj = computed(
  () => factionCustomOfficers.value.find((c) => c.id === selectedCustomOfficerId.value) ?? null,
);

const spotlightProtagonist = computed(() => {
  const scYear = selectedScenario.value.year;
  if (protagonistMode.value === 'custom') {
    const co = selectedCustomObj.value;
    if (!co) return null;
    const isAcad = selectedScenarioId.value === 'academy_793';
    const rankStr: string = isAcad ? '少尉' : co.startingRank;
    const rankIdx = isAcad ? 1 : rankNameToIndex(rankStr, 1);
    const isJunior = rankIdx < 7;
    const garId = isJunior
      ? (co.faction === 'empire' ? 48 : 9)
      : (co.faction === 'empire' ? 56 : 14);
    const authority = previewSetupAuthorityTier({
      name: co.name,
      faction: co.faction,
      rankIndex: rankIdx,
      dutyRole: isJunior ? 'garrison' : 'commander',
      year: scYear,
    });
    return {
      name: co.name,
      rankName: rankStr,
      isJunior,
      garrisonName: nodeNameOf(garId),
      flagshipName: co.flagshipName,
      dutyText: isJunior ? '原创军官基层慢热生涯 · 驻地执勤 + 军令历练 + 拜师晋升' : '原创将官统帅 · 率定制专属旗舰出征银河（可任命 5 副官）',
      staffSummary: '',
      staffDeltas: null as FleetEffectiveReport['statDeltas'] | null,
      portraitUrl: resolveOfficerPortrait(co),
      stats: co.stats,
      authority,
    };
  }
  const hi = selectedHistoricalObj.value;
  if (!hi) return null;
  const authority = previewSetupAuthorityTier({
    name: hi.name,
    faction: hi.faction,
    rankIndex: hi.rankLevel,
    dutyRole: hi.fleetRole,
    year: scYear,
  });
  return {
    name: hi.name,
    rankName: hi.rankName,
    isJunior: hi.rankLevel < 7,
    garrisonName: nodeNameOf(hi.nodeId),
    flagshipName: hi.flagshipName,
    dutyText: hi.roleLabel,
    staffSummary: hi.staffSummary,
    staffDeltas: hi.staffReport?.statDeltas ?? null,
    portraitUrl: hi.portraitUrl,
    stats: hi.profile.stats,
    authority,
  };
});

const spotlightStats = computed(() => {
  const sp = spotlightProtagonist.value;
  const s = sp?.stats;
  if (!s) return [];
  const d = sp.staffDeltas;
  const normTactics = s.tactics > 100 ? Math.min(99, Math.round(55 + Math.min(3000, s.tactics) / 70)) : s.tactics;
  const rows: Array<{ label: string; val: number; delta: number; pct: number }> = [
    { label: '统率', val: s.command, delta: d?.command ?? 0, pct: Math.min(100, s.command) },
    { label: '运营', val: s.operations, delta: d?.operations ?? 0, pct: Math.min(100, s.operations) },
    { label: '情报', val: s.intelligence, delta: d?.intelligence ?? 0, pct: Math.min(100, s.intelligence) },
    { label: '机动', val: s.mobility, delta: d?.mobility ?? 0, pct: Math.min(100, s.mobility) },
    { label: '攻击', val: s.attack, delta: d?.attack ?? 0, pct: Math.min(100, s.attack) },
    { label: '防御', val: s.defense, delta: d?.defense ?? 0, pct: Math.min(100, s.defense) },
    { label: '战术', val: normTactics, delta: d?.tactics ?? 0, pct: Math.min(100, normTactics) },
  ];
  return rows;
});

const canLaunch = computed(() => {
  if (protagonistMode.value === 'custom') return !!selectedCustomObj.value;
  return !!selectedHistoricalObj.value;
});

function launchCampaign() {
  if (!canLaunch.value) return;
  startNewCampaignV2({
    scenarioId: selectedScenarioId.value,
    playerFaction: selectedFaction.value,
    customOfficerId: protagonistMode.value === 'custom' ? selectedCustomOfficerId.value : null,
    historicalAdmiralId: protagonistMode.value === 'historical' ? selectedHistoricalObj.value?.id ?? null : null,
    historicalAdmiralName: protagonistMode.value === 'historical' ? selectedHistoricalObj.value?.name ?? null : null,
    includeCustomRoster: includeCustomRoster.value,
  });
  store.gameState = 'strategyV2';
}

function resumeActiveCampaign() {
  store.gameState = 'strategyV2';
}

function goBackTitle() {
  store.gameState = 'title';
}

function onCustomSaved(off: CustomOfficerRecord) {
  selectedFaction.value = off.faction;
  protagonistMode.value = 'custom';
  selectedCustomOfficerId.value = off.id;
  showCustomCreator.value = false;
}

function onCustomLaunchDirect(off: CustomOfficerRecord) {
  showCustomCreator.value = false;
  selectedFaction.value = off.faction;
  protagonistMode.value = 'custom';
  selectedCustomOfficerId.value = off.id;
  if (off.startingRank === '少尉' || off.startingRank === '少校') {
    selectedScenarioId.value = 'academy_793';
  }
  launchCampaign();
}
</script>

<style scoped>
.cs2-root {
  position: fixed;
  inset: 0;
  z-index: 980;
  display: flex;
  flex-direction: column;
  background: radial-gradient(ellipse at 50% 0%, #0f1f3d 0%, #060b18 58%, #03060f 100%);
  color: #e2e8f0;
  overflow: hidden;
  user-select: none;
}

.cs2-bg-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(circle at 18% 22%, rgba(217, 160, 54, 0.08), transparent 40%),
    radial-gradient(circle at 82% 76%, rgba(14, 165, 233, 0.09), transparent 44%);
}

.cs2-header {
  position: relative;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 22px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(8, 14, 28, 0.85);
  backdrop-filter: blur(10px);
  flex-shrink: 0;
}

.cs2-kicker {
  font-size: 10px;
  letter-spacing: 0.22em;
  color: #eab308;
  font-weight: 700;
}

.cs2-title {
  margin: 2px 0 0;
  font-size: 20px;
  font-weight: 900;
  letter-spacing: 0.06em;
  color: #f8fafc;
}

.cs2-header-actions {
  display: flex;
  gap: 10px;
  align-items: center;
}

.cs2-main {
  position: relative;
  z-index: 2;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 315px minmax(360px, 1fr) 415px;
  gap: 14px;
  padding: 14px 18px;
}

.cs2-col {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: rgba(11, 19, 36, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 10px;
  padding: 12px;
  backdrop-filter: blur(8px);
}

.cs2-sec-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-bottom: 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  font-size: 13px;
  font-weight: 800;
  color: #fde68a;
  flex-shrink: 0;
}

.cs2-sec-head small {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
}

/* ── 左栏：11部剧本列表 ── */
.cs2-scenario-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-right: 4px;
}

.cs2-sc-item {
  width: 100%;
  text-align: left;
  padding: 9px 11px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(15, 25, 48, 0.65);
  color: #e2e8f0;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cs2-sc-item:hover {
  border-color: rgba(234, 179, 8, 0.5);
  background: rgba(25, 39, 70, 0.85);
}

.cs2-sc-item.active {
  border-color: #eab308;
  background: linear-gradient(135deg, rgba(217, 160, 54, 0.22), rgba(15, 29, 58, 0.92));
  box-shadow: inset 3px 0 0 #facc15;
}

.cs2-sc-top {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 3px;
}

.cs2-sc-code {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 3px;
  background: rgba(56, 189, 248, 0.18);
  color: #7dd3fc;
}

.cs2-sc-code.custom {
  background: rgba(234, 179, 8, 0.24);
  color: #fde047;
}

.cs2-sc-date {
  font-size: 11px;
  color: #cbd5e1;
  font-weight: 700;
}

.cs2-tag {
  margin-left: auto;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  font-weight: 700;
}

.cs2-tag.gold { background: rgba(234, 179, 8, 0.22); color: #fde047; }
.cs2-tag.cyan { background: rgba(14, 165, 233, 0.18); color: #bae6fd; }

.cs2-sc-name {
  font-size: 13.5px;
  font-weight: 800;
  color: #f8fafc;
  margin-bottom: 2px;
}

.cs2-sc-sub {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* ── 中栏：4EX 实录简报、态势与现役舰队 ── */
.cs2-brief-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-right: 4px;
}

.cs2-brief-card {
  background: rgba(15, 26, 48, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 8px;
  padding: 12px 14px;
}

.cs2-brief-title {
  font-size: 16px;
  font-weight: 900;
  color: #f8fafc;
  margin-bottom: 6px;
}

.cs2-brief-text {
  margin: 0 0 10px;
  font-size: 12.5px;
  line-height: 1.55;
  color: #cbd5e1;
}

.cs2-territory-bar-wrap {
  margin-bottom: 10px;
}

.cs2-territory-labels {
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
  font-weight: 700;
  margin-bottom: 4px;
}

.t-emp { color: #facc15; }
.t-neu { color: #94a3b8; }
.t-all { color: #38bdf8; }

.cs2-territory-bar {
  display: flex;
  height: 7px;
  border-radius: 4px;
  overflow: hidden;
  background: #1e293b;
  margin-bottom: 8px;
}

.cs2-territory-bar .b-emp { background: linear-gradient(90deg, #ca8a04, #facc15); }
.cs2-territory-bar .b-neu { background: #475569; }
.cs2-territory-bar .b-all { background: linear-gradient(90deg, #0284c7, #38bdf8); }

.cs2-landmark-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.cs2-lm-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(30, 41, 59, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.25);
  color: #cbd5e1;
}

.cs2-lm-pill.empire { border-color: rgba(234, 179, 8, 0.45); }
.cs2-lm-pill.alliance { border-color: rgba(56, 189, 248, 0.45); }
.cs2-lm-pill.alert {
  border-color: rgba(248, 113, 113, 0.65);
  background: rgba(127, 29, 29, 0.4);
  color: #fecaca;
}

.cs2-force-compare {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.cs2-force-box {
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.2);
}

.cs2-force-box.empire {
  background: rgba(217, 160, 54, 0.1);
  border-color: rgba(217, 160, 54, 0.35);
}

.cs2-force-box.alliance {
  background: rgba(14, 165, 233, 0.1);
  border-color: rgba(14, 165, 233, 0.35);
}

.cs2-force-head {
  font-size: 11px;
  color: #94a3b8;
  margin-bottom: 2px;
}

.cs2-force-num {
  font-size: 13px;
  color: #f8fafc;
}

.cs2-force-box.empire b { color: #fde047; }
.cs2-force-box.alliance b { color: #7dd3fc; }

/* 阵营切换按钮 */
.cs2-faction-pick {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.cs2-fac-btn {
  text-align: left;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cs2-fac-btn.empire.active {
  border-color: #facc15;
  background: linear-gradient(135deg, rgba(217, 160, 54, 0.26), rgba(30, 27, 18, 0.88));
  color: #fef08a;
  box-shadow: 0 0 14px rgba(234, 179, 8, 0.22);
}

.cs2-fac-btn.alliance.active {
  border-color: #38bdf8;
  background: linear-gradient(135deg, rgba(14, 165, 233, 0.26), rgba(12, 28, 46, 0.88));
  color: #bae6fd;
  box-shadow: 0 0 14px rgba(56, 189, 248, 0.22);
}

.cs2-fac-title {
  font-size: 14px;
  font-weight: 900;
  margin-bottom: 2px;
}

.cs2-fac-sub {
  font-size: 11px;
  opacity: 0.82;
}

/* 现役舰队实录预览 */
.cs2-fleets-preview {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cs2-sub-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 12px;
  font-weight: 800;
  color: #e2e8f0;
}

.cs2-sub-head small {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 500;
}

.cs2-fleet-table {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.cs2-fl-row {
  display: grid;
  grid-template-columns: 1.2fr 1.1fr 1fr;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 6px;
  background: rgba(15, 24, 44, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.15);
  cursor: pointer;
  font-size: 12px;
  transition: all 0.14s ease;
}

.cs2-fl-row:hover {
  border-color: rgba(234, 179, 8, 0.45);
  background: rgba(24, 38, 68, 0.85);
}

.cs2-fl-row.active {
  border-color: #facc15;
  background: rgba(217, 160, 54, 0.18);
}

.cs2-fl-left {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.cs2-fl-no {
  font-size: 10px;
  color: #94a3b8;
  font-weight: 700;
}

.cs2-fl-flag {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(250, 204, 21, 0.14);
  color: #fde68a;
}

.cs2-fl-mid {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: 11px;
}

.cs2-fl-node { color: #7dd3fc; font-weight: 700; }
.cs2-fl-staff { color: #94a3b8; font-size: 10.5px; }

.cs2-fl-right {
  text-align: right;
  display: flex;
  flex-direction: column;
}

.cs2-fl-right b { color: #f8fafc; font-size: 12px; }
.cs2-fl-right small { color: #94a3b8; font-size: 10px; }

/* ── 右栏：历史人物 / 自定义建角 ── */
.cs2-mode-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin-bottom: 9px;
  flex-shrink: 0;
}

.cs2-tab {
  padding: 7px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.72);
  color: #94a3b8;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}

.cs2-tab.active {
  border-color: #eab308;
  background: rgba(217, 160, 54, 0.22);
  color: #fef08a;
}

.cs2-officer-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.cs2-search-row {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
  flex-shrink: 0;
}

.cs2-search {
  flex: 1;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(8, 14, 28, 0.85);
  color: #f8fafc;
  font-size: 12px;
  outline: none;
}

.cs2-search:focus { border-color: #eab308; }

.cs2-filter-pill {
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(15, 23, 42, 0.8);
  color: #cbd5e1;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.cs2-filter-pill.active {
  border-color: #38bdf8;
  background: rgba(14, 165, 233, 0.22);
  color: #bae6fd;
}

.cs2-officer-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 4px;
}

.cs2-off-card {
  width: 100%;
  display: flex;
  gap: 10px;
  align-items: center;
  text-align: left;
  padding: 7px 9px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(15, 24, 44, 0.72);
  color: #e2e8f0;
  cursor: pointer;
  transition: all 0.14s ease;
}

.cs2-off-card:hover {
  border-color: rgba(234, 179, 8, 0.45);
  background: rgba(24, 37, 66, 0.88);
}

.cs2-off-card.active {
  border-color: #facc15;
  background: linear-gradient(135deg, rgba(217, 160, 54, 0.22), rgba(15, 29, 58, 0.92));
}

.cs2-off-ava {
  width: 44px;
  height: 52px;
  object-fit: cover;
  border-radius: 5px;
  border: 1px solid rgba(250, 204, 21, 0.35);
  flex-shrink: 0;
  background: #0f172a;
}

.cs2-off-body {
  flex: 1;
  min-width: 0;
}

.cs2-off-top {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}

.cs2-off-top b { font-size: 13px; color: #f8fafc; }

.cs2-rank-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 3px;
  background: rgba(234, 179, 8, 0.22);
  color: #fde047;
  font-weight: 800;
}

.cs2-rank-badge.junior {
  background: rgba(52, 211, 153, 0.2);
  color: #6ee7b7;
}

.cs2-node-mini {
  margin-left: auto;
  font-size: 10.5px;
  color: #7dd3fc;
}

.cs2-off-role {
  font-size: 11px;
  color: #cbd5e1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}

.cs2-off-mini-stats {
  display: flex;
  gap: 8px;
  font-size: 10.5px;
  color: #94a3b8;
  font-weight: 700;
}

.cs2-empty-custom {
  padding: 18px 12px;
  text-align: center;
  background: rgba(15, 23, 42, 0.55);
  border: 1px dashed rgba(148, 163, 184, 0.3);
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.5;
}

.cs2-empty-custom .muted {
  color: #94a3b8;
  font-size: 11.5px;
}

/* 主角详览卡片 */
.cs2-spotlight {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(8, 15, 30, 0.88);
  border: 1px solid rgba(234, 179, 8, 0.35);
  flex-shrink: 0;
}

.cs2-sp-head {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 8px;
}

.cs2-sp-ava {
  width: 52px;
  height: 62px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid rgba(250, 204, 21, 0.55);
  flex-shrink: 0;
}

.cs2-sp-info {
  flex: 1;
  min-width: 0;
}

.cs2-sp-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  color: #f8fafc;
}

.cs2-sp-meta {
  font-size: 11.5px;
  color: #cbd5e1;
  margin-top: 2px;
}

.cs2-sp-meta b { color: #fde68a; }

.cs2-sp-duty {
  font-size: 11px;
  color: #7dd3fc;
  margin-top: 2px;
}

.cs2-sp-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 12px;
  margin-bottom: 8px;
}

.cs2-sp-stat {
  display: grid;
  grid-template-columns: 28px 1fr 24px;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}

.cs2-sp-stat span { color: #94a3b8; }
.cs2-sp-stat b { text-align: right; color: #f8fafc; }

.cs2-sp-bar {
  height: 5px;
  background: #1e293b;
  border-radius: 3px;
  overflow: hidden;
}

.cs2-sp-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #0ea5e9, #facc15);
}

.cs2-roster-toggle {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11px;
  color: #94a3b8;
  cursor: pointer;
}

/* ── 底部启航条 ── */
.cs2-footer {
  position: relative;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 11px 22px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(8, 14, 28, 0.92);
  flex-shrink: 0;
}

.cs2-launch-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #cbd5e1;
}

.cs2-launch-summary b { color: #f8fafc; }
.cs2-sum-sep { opacity: 0.35; }

.cs2-sum-badge {
  padding: 2px 9px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 800;
}

.cs2-sum-badge.empire { background: rgba(217, 160, 54, 0.28); color: #fde047; border: 1px solid rgba(250, 204, 21, 0.45); }
.cs2-sum-badge.alliance { background: rgba(14, 165, 233, 0.28); color: #bae6fd; border: 1px solid rgba(56, 189, 248, 0.45); }

.cs2-btn {
  padding: 7px 14px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.85);
  color: #e2e8f0;
  font-size: 12.5px;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cs2-btn:hover { border-color: #eab308; color: #fef08a; }

.cs2-btn.gold {
  border-color: #eab308;
  background: linear-gradient(135deg, rgba(217, 160, 54, 0.3), rgba(161, 98, 7, 0.4));
  color: #fef08a;
}

.cs2-btn.resume {
  border-color: #38bdf8;
  background: rgba(14, 165, 233, 0.2);
  color: #bae6fd;
}

.cs2-btn.w-full { width: 100%; }

.cs2-launch-btn {
  padding: 10px 28px;
  border-radius: 7px;
  border: 1px solid #facc15;
  background: linear-gradient(135deg, #ca8a04, #eab308);
  color: #0b1120;
  font-size: 14.5px;
  font-weight: 900;
  letter-spacing: 0.06em;
  cursor: pointer;
  box-shadow: 0 0 22px rgba(234, 179, 8, 0.35);
  transition: all 0.15s ease;
}

.cs2-launch-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 0 30px rgba(250, 204, 21, 0.55);
}

.cs2-launch-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 4EX 舰队 5 副官标签与全量在籍军官筛选条 */
.cs2-fl-node-line {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.cs2-fl-bonus {
  font-size: 10px;
  font-weight: 700;
  color: #4ade80;
  background: rgba(74, 222, 128, 0.12);
  border: 1px solid rgba(74, 222, 128, 0.28);
  padding: 0 5px;
  border-radius: 4px;
}
.cs2-fl-staff-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}
.cs2-staff-chip {
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.80);
  color: #bae6fd;
  font-size: 10px;
  cursor: pointer;
  transition: all 0.12s ease;
}
.cs2-staff-chip:hover {
  border-color: #f5c451;
  color: #fef08a;
}
.cs2-staff-chip.active {
  border-color: #facc15;
  background: rgba(245, 196, 81, 0.22);
  color: #fef08a;
  font-weight: 700;
}
.cs2-role-filters {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 8px;
}
.cs2-staff-badge {
  font-size: 9.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(56, 189, 248, 0.18);
  color: #7dd3fc;
  font-weight: 700;
}
.cs2-sp-staff {
  margin-top: 3px;
  font-size: 10.5px;
  color: #86efac;
  line-height: 1.35;
}
.cs2-sp-delta {
  font-style: normal;
  color: #4ade80;
  margin-left: 2px;
  font-size: 10px;
}
.cs2-tier-chip {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 7px;
  border-radius: 99px;
  border: 1px solid rgba(56, 189, 248, 0.45);
  background: rgba(14, 165, 233, 0.16);
  color: #bae6fd;
}
.cs2-tier-chip.t3 {
  border-color: rgba(251, 191, 36, 0.55);
  background: rgba(251, 191, 36, 0.18);
  color: #fde68a;
}
.cs2-tier-chip.t4 {
  border-color: rgba(244, 114, 182, 0.58);
  background: rgba(219, 39, 119, 0.22);
  color: #fbcfe8;
}
</style>
