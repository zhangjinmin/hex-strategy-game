<template>
  <div class="fsy-root" :class="playerFaction">
    <!-- 左侧：实时 3D 船坞编队视口 + 舰队选择 + 硬编制上限与六维战力 -->
    <section class="fsy-left">
      <div class="fsy-fleet-selector">
        <label class="fsy-sel-label">检视/整编舰队</label>
        <select v-model="selectedFleetId" class="fsy-select" data-shipyard-fleet-select>
          <option v-for="fl in factionFleets" :key="fl.id" :value="fl.id">
            {{ fl.name }} · {{ fl.admiral.name }}（{{ fl.admiral.rankName }} · {{ totalShipsOf(fl).toLocaleString() }}/{{ engine.getFleetMaxCap(fl.id).toLocaleString() }}艘 · {{ fl.march ? '行军中' : sysName(fl.currentNodeId) }}）
          </option>
        </select>
      </div>

      <!-- 3D 船坞实景舞台 -->
      <div class="fsy-stage-wrap">
        <div ref="dockStageRef" class="fsy-stage-canvas"></div>
        <div class="fsy-stage-top">
          <span class="fsy-dock-pill">
            ⚓ 3D 轨道编成船坞 · {{ selectedFleet ? (selectedFleet.admiral.flagshipName || '标准旗舰') : '待命' }}
          </span>
          <div class="fsy-stage-btns">
            <button type="button" class="fsy-mini-btn" :class="{ active: dockMode === 'holo' }" @click="setDockMode('holo')">全息实舰</button>
            <button type="button" class="fsy-mini-btn" :class="{ active: dockMode === 'metal' }" @click="setDockMode('metal')">金属实模</button>
            <button type="button" class="fsy-mini-btn" @click="applyPreset('formation')">编队全景</button>
            <button type="button" class="fsy-mini-btn" @click="applyPreset('flagship')">旗舰特写</button>
            <button type="button" class="fsy-mini-btn" @click="applyPreset('top')">俯视阵型</button>
          </div>
        </div>
        <div class="fsy-stage-foot" v-if="selectedFleet">
          <span>司令：<b>{{ selectedFleet.admiral.name }}</b>（{{ selectedFleet.admiral.rankName }}）</span>
          <span>停泊：<b>{{ selectedFleet.march ? '星际航行中（不可整编）' : sysName(selectedFleet.currentNodeId) }}</b></span>
          <span>左键 360° 旋转 · 滚轮缩放</span>
        </div>
      </div>

      <!-- 军阶硬编制上限与六维战力实时评估 -->
      <div class="fsy-profile-card" v-if="selectedFleet && combatProfile">
        <div class="fsy-cap-head">
          <span>军阶编制上限（严禁超编）</span>
          <strong :class="{ full: combatProfile.totalShips >= combatProfile.maxCap }" data-shipyard-cap-readout>
            {{ combatProfile.totalShips.toLocaleString() }} / {{ combatProfile.maxCap.toLocaleString() }} 艘
            <em v-if="combatProfile.totalShips >= combatProfile.maxCap">（已满编）</em>
          </strong>
        </div>
        <div class="fsy-cap-bar">
          <div class="fsy-cap-fill" :class="{ full: combatProfile.totalShips >= combatProfile.maxCap }" :style="{ width: combatProfile.fillPct + '%' }"></div>
        </div>

        <div class="fsy-metrics-grid">
          <div class="fsy-metric"><span>主炮火力</span><div class="fsy-mbar"><i :style="{ width: combatProfile.firepower + '%', background: '#f59e0b' }"></i></div><b>{{ combatProfile.firepower }}</b></div>
          <div class="fsy-metric"><span>编队机动</span><div class="fsy-mbar"><i :style="{ width: combatProfile.mobility + '%', background: '#38bdf8' }"></i></div><b>{{ combatProfile.mobility }}</b></div>
          <div class="fsy-metric"><span>装甲防护</span><div class="fsy-mbar"><i :style="{ width: combatProfile.defense + '%', background: '#a78bfa' }"></i></div><b>{{ combatProfile.defense }}</b></div>
          <div class="fsy-metric"><span>空战舰载</span><div class="fsy-mbar"><i :style="{ width: combatProfile.airPower + '%', background: '#34d399' }"></i></div><b>{{ combatProfile.airPower }}</b></div>
          <div class="fsy-metric"><span>远征续航</span><div class="fsy-mbar"><i :style="{ width: combatProfile.endurance + '%', background: '#fb7185' }"></i></div><b>{{ combatProfile.endurance }}</b></div>
          <div class="fsy-metric score"><span>综合战力</span><strong>{{ combatProfile.powerScore.toLocaleString() }}</strong></div>
        </div>
      </div>
    </section>

    <!-- 右侧：三合一整编操作区（舰种编成 / 副官参谋 / 造船订单与建制） -->
    <section class="fsy-right">
      <div class="fsy-tabs">
        <button type="button" class="fsy-tab" :class="{ active: activeTab === 'compose' }" data-shipyard-tab="compose" @click="activeTab = 'compose'">
          ① 舰种编成与预备库
        </button>
        <button type="button" class="fsy-tab" :class="{ active: activeTab === 'staff' }" data-shipyard-tab="staff" @click="activeTab = 'staff'">
          ② 参谋副官 ({{ staffReport?.staff.length ?? 0 }}/5)
        </button>
        <button type="button" class="fsy-tab" :class="{ active: activeTab === 'build' }" data-shipyard-tab="build" @click="activeTab = 'build'">
          ③ 兵工厂造船与建制
        </button>
      </div>

      <!-- TAB 1: 六舰种滑块编成 + 预备舰库 -->
      <div v-if="activeTab === 'compose' && selectedFleet" class="fsy-pane">
        <div class="fsy-reserve-banner">
          <div>
            <b>国家预备舰库余量：{{ totalReserveCount.toLocaleString() }} 艘</b>
            <small>全国 {{ arsenalSummary.arsenalSystems }} 座兵工厂每月自然产舰 +{{ arsenalSummary.passiveMonthlyTotal.toLocaleString() }} 艘</small>
          </div>
          <div class="fsy-quick-fills">
            <button type="button" class="fsy-btn" :disabled="!canEditSelectedFleet" @click="resetDraft">重置草案</button>
            <button type="button" class="fsy-btn cyan" :disabled="!canEditSelectedFleet" @click="autoFillBalanced" data-shipyard-autofill>按上限均衡满编</button>
          </div>
        </div>

        <div v-if="!canEditSelectedFleet" class="fsy-lock-note">
          🔒 {{ editBlockedReason }}（你仍可在左侧 360° 检视该舰队 3D 实景编成与战力参数）
        </div>

        <div class="fsy-class-list">
          <div v-for="spec in SHIP_CATALOG" :key="spec.key" class="fsy-class-row">
            <div class="fsy-cls-head">
              <div>
                <strong>{{ spec.name }}</strong>
                <small>{{ spec.role }}</small>
              </div>
              <div class="fsy-cls-nums">
                <span class="fsy-cls-cur">{{ draftComp[spec.key].toLocaleString() }} 艘</span>
                <span v-if="deltaOf(spec.key) !== 0" class="fsy-cls-delta" :class="deltaOf(spec.key) > 0 ? 'plus' : 'minus'">
                  {{ deltaOf(spec.key) > 0 ? '+' : '' }}{{ deltaOf(spec.key).toLocaleString() }}
                </span>
                <span class="fsy-cls-res">库 {{ reservePool[spec.key].toLocaleString() }}</span>
              </div>
            </div>
            <div class="fsy-cls-ctrl">
              <button type="button" class="fsy-step-btn" :disabled="!canEditSelectedFleet || draftComp[spec.key] <= 0" @click="adjustClass(spec.key, -spec.stepSize * 2)">-{{ spec.stepSize * 2 }}</button>
              <button type="button" class="fsy-step-btn" :disabled="!canEditSelectedFleet || draftComp[spec.key] <= 0" @click="adjustClass(spec.key, -spec.stepSize)">-{{ spec.stepSize }}</button>
              <input
                type="range"
                class="fsy-slider"
                :disabled="!canEditSelectedFleet"
                :min="0"
                :max="maxAllowedForClass(spec.key)"
                :step="spec.stepSize"
                :value="draftComp[spec.key]"
                @input="onSliderInput(spec.key, Number(($event.target as HTMLInputElement).value))"
              />
              <button type="button" class="fsy-step-btn" :disabled="!canEditSelectedFleet || draftComp[spec.key] >= maxAllowedForClass(spec.key)" @click="adjustClass(spec.key, spec.stepSize)">+{{ spec.stepSize }}</button>
              <button type="button" class="fsy-step-btn" :disabled="!canEditSelectedFleet || draftComp[spec.key] >= maxAllowedForClass(spec.key)" @click="adjustClass(spec.key, spec.stepSize * 2)">+{{ spec.stepSize * 2 }}</button>
            </div>
          </div>
        </div>

        <div class="fsy-commit-bar">
          <div class="fsy-commit-info">
            <span>本次调入：<b>+{{ draftSummary.added.toLocaleString() }}</b> · 退库：<b>-{{ draftSummary.returned.toLocaleString() }}</b></span>
            <span>整装整备费：<b>{{ draftSummary.refitCost.toLocaleString() }}</b>（国库 {{ treasury.toLocaleString() }}）</span>
          </div>
          <button
            type="button"
            class="fsy-commit-btn"
            data-shipyard-commit
            :disabled="!canEditSelectedFleet || !hasChanges || draftSummary.refitCost > treasury"
            @click="commitReorganization"
          >
            ⚓ 签发舰队整编令
          </button>
        </div>
      </div>

      <!-- TAB 2: 1 司令 × 5 副官参谋编制 -->
      <div v-if="activeTab === 'staff' && selectedFleet" class="fsy-pane">
        <div class="fsy-staff-summary" v-if="staffReport">
          <span>现任副官：<b>{{ staffReport.staff.length }}/5</b></span>
          <span>综合战力加成：<b>+{{ staffReport.powerBonusPct }}%</b></span>
          <small>副官按统率/攻防/机动/情报/空战专长实时增幅 3D 战场与大地图战力</small>
        </div>

        <div class="fsy-staff-slots">
          <div v-for="(ad, idx) in selectedFleet.staff" :key="ad.id" class="fsy-staff-card">
            <img :src="resolveOfficerPortrait(ad)" class="fsy-ava" alt="" />
            <div class="fsy-st-meta">
              <b>{{ ad.name }} <small>{{ ad.rankName }}</small></b>
              <small>槽位 #{{ idx + 1 }} · 攻{{ ad.stats.attack }} 防{{ ad.stats.defense }} 机{{ ad.stats.mobility }} 情{{ ad.stats.intelligence }}</small>
            </div>
            <button v-if="canManageStaff" type="button" class="fsy-btn danger" @click="removeStaff(ad.id)">解任</button>
          </div>
          <div v-if="selectedFleet.staff.length === 0" class="fsy-empty">当前尚未任命随舰参谋副官。</div>
        </div>

        <div v-if="canManageStaff && selectedFleet.staff.length < 5" class="fsy-cand-section">
          <div class="fsy-sub-title">可任命待命军官（按相性与综合能力排序）</div>
          <div class="fsy-cand-list">
            <div v-for="c in staffCandidates.slice(0, 14)" :key="c.officer.id" class="fsy-cand-row">
              <img :src="resolveOfficerPortrait(c.officer.profile)" class="fsy-ava sm" alt="" />
              <div class="fsy-st-meta">
                <b>{{ c.officer.name }} <small>{{ c.officer.rankName }} · {{ c.specialty }}</small></b>
                <small>相性 {{ c.compatibility.label }} · 攻{{ c.officer.profile.stats.attack }} 机{{ c.officer.profile.stats.mobility }} 情{{ c.officer.profile.stats.intelligence }}</small>
              </div>
              <button type="button" class="fsy-btn cyan" @click="assignStaff(c.officer.id)">任命</button>
            </div>
          </div>
        </div>
        <div v-else-if="!canManageStaff" class="fsy-lock-note">
          🔒 仅舰队直辖司令（准将 T3）或军政最高层（T4）可任免该舰队参谋副官。
        </div>
      </div>

      <!-- TAB 3: 兵工厂紧急造船订单 + T4 新建/解散舰队 -->
      <div v-if="activeTab === 'build'" class="fsy-pane">
        <div class="fsy-sub-card">
          <div class="fsy-sub-title">
            🏭 兵工厂紧急造船订单（本月已用产能 {{ monthlyUsed.toLocaleString() }} / {{ arsenalSummary.emergencyOrderCapacity.toLocaleString() }} 艘）
          </div>
          <div class="fsy-order-form">
            <select v-model.number="buildNodeId" class="fsy-select sm">
              <option v-for="s in arsenalSystems" :key="s.id" :value="s.id">
                {{ s.name }}（兵工厂 Lv.{{ s.arsenalLevel ?? 1 }} · 工业 {{ s.industry }}）
              </option>
            </select>
            <select v-model="buildClass" class="fsy-select sm">
              <option v-for="sp in SHIP_CATALOG" :key="sp.key" :value="sp.key">
                {{ sp.name }}（{{ sp.costPer100 }}/百艘 · 工期 {{ sp.buildMonths }} 月）
              </option>
            </select>
            <select v-model.number="buildCount" class="fsy-select xs">
              <option :value="400">400 艘</option>
              <option :value="800">800 艘</option>
              <option :value="1200">1,200 艘</option>
              <option :value="2000">2,000 艘</option>
            </select>
            <button
              type="button"
              class="fsy-btn gold"
              data-shipyard-place-order
              :disabled="authority.tier < 3 || arsenalSystems.length === 0 || orderCost > treasury"
              @click="placeOrder"
            >
              下单造船（费 {{ orderCost.toLocaleString() }}）
            </button>
          </div>
          <div class="fsy-queue-list" v-if="myBuildOrders.length > 0">
            <div v-for="ord in myBuildOrders" :key="ord.id" class="fsy-queue-row">
              <span>🏭 {{ ord.nodeName }} · <b>{{ shipSpecName(ord.shipClass) }} × {{ ord.count.toLocaleString() }} 艘</b></span>
              <span class="fsy-q-eta">剩余 {{ ord.monthsRemaining }}/{{ ord.totalMonths }} 月竣工入库</span>
            </div>
          </div>
          <div v-else class="fsy-empty sm">当前无排队建造中的紧急造船订单（兵工厂每月仍会自动向预备库产出新舰）。</div>
        </div>

        <!-- T4 最高统帅部：新建 / 解散舰队 -->
        <div class="fsy-sub-card">
          <div class="fsy-sub-title">👑 最高统帅部 · 舰队建制新设与撤编（T4 元帅/三长官专属）</div>
          <template v-if="authority.canCommandAllFleets">
            <div class="fsy-order-form">
              <select v-model.number="newCmdId" class="fsy-select sm">
                <option :value="0" disabled>选择待命将官出任司令（准将+）</option>
                <option v-for="off in idleFlagOfficers" :key="off.id" :value="off.id">
                  {{ off.name }}（{{ off.rankName }} · 统{{ off.profile.stats.command }} 攻{{ off.profile.stats.attack }}）
                </option>
              </select>
              <input v-model="newFleetName" type="text" class="fsy-input" placeholder="舰队番号（如：第14舰队）" />
              <select v-model.number="newFleetNodeId" class="fsy-select sm">
                <option v-for="s in arsenalSystems" :key="s.id" :value="s.id">{{ s.name }}军港</option>
              </select>
              <button
                type="button"
                class="fsy-btn cyan"
                :disabled="!newCmdId || ap <= 0 || totalReserveCount < 3000"
                @click="commissionFleet"
              >
                新建舰队 (-1AP · 抽调3,000预备舰)
              </button>
            </div>
            <div v-if="selectedFleet && !selectedFleet.march && selectedFleet.admiral.id !== engine.career.admiral.id" class="fsy-disband-row">
              <span>当前检视舰队「{{ selectedFleet.name }}」停泊在{{ sysName(selectedFleet.currentNodeId) }}：</span>
              <button type="button" class="fsy-btn danger" @click="disbandSelected">撤编解散并回收全部战舰入库</button>
            </div>
          </template>
          <div v-else class="fsy-lock-note">
            🔒 需晋升军政最高层（T4 元帅/三长官）方可新设或解散国家正规番号舰队。
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { AuthorityProfile } from '../../game/strategicV2/authoritySystemV2';
import { resolveOfficerPortrait } from '../../game/strategicV2/careerContentV2';
import { FleetFormationDock3D, type ShipyardCamPreset, type ShipyardRenderMode } from '../../game/strategicV2/FleetFormationDock3D';
import {
  deriveDefaultFacilities,
  evaluateFleetCombatProfile,
  getShipClassSpec,
  normalizeComposition,
  SHIP_CLASS_CATALOG,
  totalReserveShips,
} from '../../game/strategicV2/shipyardSystemV2';
import type { StrategicV2Engine } from '../../game/strategicV2/strategicEngineV2';
import type { ShipClassKey, ShipyardReservePool, StrategicFleetV2 } from '../../game/strategicV2/types';
import { totalLoreShipsOf } from '../../game/tacticalV2/battleBridgeV2';

const props = defineProps<{
  engine: StrategicV2Engine;
  authority: AuthorityProfile;
  initialFleetId?: string | null;
  revision: number;
}>();

const emit = defineEmits<{
  (e: 'changed', message: string): void;
}>();

const SHIP_CATALOG = SHIP_CLASS_CATALOG;
const dockStageRef = ref<HTMLDivElement | null>(null);
let dock3D: FleetFormationDock3D | null = null;

const activeTab = ref<'compose' | 'staff' | 'build'>('compose');
const dockMode = ref<ShipyardRenderMode>('holo');

const playerFaction = computed(() => props.engine.playerFaction);
const ap = computed(() => { void props.revision; return props.engine.ap; });
const treasury = computed(() => { void props.revision; return props.engine.treasury[props.engine.playerFaction]; });

const factionFleets = computed<StrategicFleetV2[]>(() => {
  void props.revision;
  return props.engine.fleets.filter((f) => f.faction === props.engine.playerFaction);
});

const selectedFleetId = ref<string>(
  props.initialFleetId
  || props.engine.getPlayerDirectFleet()?.id
  || props.engine.fleets.find((f) => f.faction === props.engine.playerFaction)?.id
  || '',
);

const selectedFleet = computed<StrategicFleetV2 | null>(() => {
  void props.revision;
  return factionFleets.value.find((f) => f.id === selectedFleetId.value) ?? factionFleets.value[0] ?? null;
});

const draftComp = ref<ShipyardReservePool>({
  battleships: 0, fastBattleships: 0, cruisers: 0, destroyers: 0, carriers: 0, supplies: 0,
});

function loadDraftFromFleet() {
  const fl = selectedFleet.value;
  if (!fl) return;
  draftComp.value = normalizeComposition(fl.composition);
}

// 仅在切换检视舰队时重置整编草案（绝不在周期性 revision 刷新时冲掉玩家正在拖拽的滑块！）
watch(
  () => selectedFleet.value?.id,
  () => {
    loadDraftFromFleet();
    syncDock();
  },
  { immediate: true },
);

const reservePool = computed<ShipyardReservePool>(() => {
  void props.revision;
  return { ...props.engine.reservePool[props.engine.playerFaction] };
});
const totalReserveCount = computed(() => totalReserveShips(reservePool.value));
const arsenalSummary = computed(() => { void props.revision; return props.engine.getArsenalSummary(props.engine.playerFaction); });
const monthlyUsed = computed(() => { void props.revision; return props.engine.monthlyShipbuildUsed[props.engine.playerFaction] ?? 0; });

const maxCapOfSelected = computed(() => {
  void props.revision;
  return selectedFleet.value ? props.engine.getFleetMaxCap(selectedFleet.value.id) : 6000;
});
const staffReport = computed(() => {
  void props.revision;
  return selectedFleet.value ? props.engine.getFleetStaffReport(selectedFleet.value.id) : null;
});
const combatProfile = computed(() => {
  void props.revision;
  if (!selectedFleet.value) return null;
  return evaluateFleetCombatProfile(draftComp.value, maxCapOfSelected.value, staffReport.value);
});

const editBlockedReason = computed(() => {
  void props.revision;
  const fl = selectedFleet.value;
  if (!fl) return '当前无可整编舰队';
  if (!props.authority.canAccessTreasury || !props.engine.canPlayerControlFleet(fl.id)) {
    return '当前官职仅可检视该舰队（准将 T3 可整编直辖舰队，元帅/三长官 T4 可整编全军）';
  }
  if (fl.march) return '舰队正处于星际航行中，待进港停泊后方可整编';
  const sys = props.engine.getSystem(fl.currentNodeId);
  const fac = sys ? deriveDefaultFacilities(sys) : null;
  if (!sys || sys.owner !== props.engine.playerFaction || !fac || (fac.stationBaseLevel < 1 && fac.arsenalLevel < 1 && sys.industry < 25)) {
    return '舰队未停靠在具备驻留基地或兵工厂的己方星港，暂不可整编';
  }
  return '';
});
const canEditSelectedFleet = computed(() => editBlockedReason.value === '');

function deltaOf(key: ShipClassKey): number {
  const fl = selectedFleet.value;
  if (!fl) return 0;
  const base = normalizeComposition(fl.composition)[key];
  return draftComp.value[key] - base;
}

function maxAllowedForClass(key: ShipClassKey): number {
  const fl = selectedFleet.value;
  if (!fl) return 0;
  const curBase = normalizeComposition(fl.composition)[key];
  const otherDraftTotal = totalReserveShips(draftComp.value) - draftComp.value[key];
  const capRoom = Math.max(0, maxCapOfSelected.value - otherDraftTotal);
  const reserveRoom = curBase + reservePool.value[key];
  return Math.max(draftComp.value[key], Math.min(capRoom, reserveRoom));
}

function adjustClass(key: ShipClassKey, delta: number) {
  const next = Math.max(0, Math.min(maxAllowedForClass(key), draftComp.value[key] + delta));
  draftComp.value = { ...draftComp.value, [key]: next };
  syncDock();
}

function onSliderInput(key: ShipClassKey, val: number) {
  const clamped = Math.max(0, Math.min(maxAllowedForClass(key), val));
  draftComp.value = { ...draftComp.value, [key]: clamped };
  syncDock();
}

function resetDraft() {
  loadDraftFromFleet();
  syncDock();
}

function autoFillBalanced() {
  const fl = selectedFleet.value;
  if (!fl) return;
  const base = normalizeComposition(fl.composition);
  const pool = reservePool.value;
  const maxCap = maxCapOfSelected.value;
  const next: ShipyardReservePool = { ...draftComp.value };
  let curTotal = totalReserveShips(next);
  let room = Math.max(0, maxCap - curTotal);
  const weights: Array<[ShipClassKey, number]> = [
    ['battleships', 0.30],
    ['fastBattleships', fl.faction === 'empire' ? 0.16 : 0.08],
    ['cruisers', 0.24],
    ['destroyers', 0.16],
    ['carriers', 0.07],
    ['supplies', 0.07],
  ];
  for (const [k, w] of weights) {
    if (room <= 0) break;
    const avail = Math.max(0, base[k] + pool[k] - next[k]);
    const want = Math.min(room, Math.round((room * w) / 100) * 100 || 100);
    const take = Math.min(avail, want, room);
    next[k] += take;
    room -= take;
  }
  // 补齐剩余零头
  for (const [k] of weights) {
    if (room < 100) break;
    const avail = Math.max(0, base[k] + pool[k] - next[k]);
    const take = Math.min(avail, Math.floor(room / 100) * 100);
    next[k] += take;
    room -= take;
  }
  draftComp.value = next;
  syncDock();
}

const draftSummary = computed(() => {
  const fl = selectedFleet.value;
  if (!fl) return { added: 0, returned: 0, refitCost: 0 };
  const base = normalizeComposition(fl.composition);
  let added = 0;
  let returned = 0;
  let refitCost = 0;
  for (const spec of SHIP_CLASS_CATALOG) {
    const d = draftComp.value[spec.key] - base[spec.key];
    if (d > 0) {
      added += d;
      refitCost += Math.round((d / 100) * spec.refitPer100);
    } else if (d < 0) {
      returned += -d;
    }
  }
  return { added, returned, refitCost };
});

const hasChanges = computed(() => draftSummary.value.added > 0 || draftSummary.value.returned > 0 || (selectedFleet.value?.supply ?? 100) < 100);

function commitReorganization() {
  if (!selectedFleet.value) return;
  const res = props.engine.reorganizeFleetComposition(selectedFleet.value.id, draftComp.value);
  if (res.ok) {
    loadDraftFromFleet();
    syncDock();
  }
  emit('changed', res.message);
}

// ── Tab 2: 参谋副官 ──
const canManageStaff = computed(() => {
  void props.revision;
  return selectedFleet.value ? props.engine.canManageFleetStaff(selectedFleet.value.id) : false;
});
const staffCandidates = computed(() => {
  void props.revision;
  return selectedFleet.value ? props.engine.getAvailableStaffCandidates(selectedFleet.value.id) : [];
});

function assignStaff(officerId: number) {
  if (!selectedFleet.value) return;
  const res = props.engine.assignStaffToFleet(selectedFleet.value.id, officerId);
  emit('changed', res.message);
}
function removeStaff(officerId: number) {
  if (!selectedFleet.value) return;
  const res = props.engine.removeStaffFromFleet(selectedFleet.value.id, officerId);
  emit('changed', res.message);
}

// ── Tab 3: 造船订单与新建/解散 ──
const arsenalSystems = computed(() => {
  void props.revision;
  return props.engine.systems
    .filter((s) => s.owner === props.engine.playerFaction && deriveDefaultFacilities(s).arsenalLevel >= 1)
    .sort((a, b) => (b.arsenalLevel ?? 0) - (a.arsenalLevel ?? 0) || b.industry - a.industry);
});
const buildNodeId = ref<number>(arsenalSystems.value[0]?.id ?? (props.engine.playerFaction === 'empire' ? 56 : 14));
const buildClass = ref<ShipClassKey>('battleships');
const buildCount = ref<number>(800);
const orderCost = computed(() => Math.round((buildCount.value / 100) * getShipClassSpec(buildClass.value).costPer100));
const myBuildOrders = computed(() => {
  void props.revision;
  return props.engine.shipbuildOrders.filter((o) => o.faction === props.engine.playerFaction);
});

const idleFlagOfficers = computed(() => {
  void props.revision;
  return props.engine.officers
    .filter((o) => o.faction === props.engine.playerFaction && o.status === 'active' && o.assignment === 'garrison' && o.rankIndex >= 7)
    .sort((a, b) => b.rankIndex - a.rankIndex || b.profile.stats.command - a.profile.stats.command);
});
const newCmdId = ref<number>(idleFlagOfficers.value[0]?.id ?? 0);
const newFleetName = ref('');
const newFleetNodeId = ref<number>(arsenalSystems.value[0]?.id ?? (props.engine.playerFaction === 'empire' ? 56 : 14));

function placeOrder() {
  const res = props.engine.placeShipbuildingOrder(buildNodeId.value, buildClass.value, buildCount.value);
  emit('changed', res.message);
}

function commissionFleet() {
  const pool = reservePool.value;
  const init: ShipyardReservePool = {
    battleships: Math.min(pool.battleships, 1000),
    fastBattleships: Math.min(pool.fastBattleships, 400),
    cruisers: Math.min(pool.cruisers, 700),
    destroyers: Math.min(pool.destroyers, 500),
    carriers: Math.min(pool.carriers, 200),
    supplies: Math.min(pool.supplies, 200),
  };
  const res = props.engine.createNewFleet(newCmdId.value, newFleetName.value, newFleetNodeId.value, init);
  if (res.ok) newFleetName.value = '';
  emit('changed', res.message);
}

function disbandSelected() {
  if (!selectedFleet.value) return;
  const res = props.engine.disbandFleet(selectedFleet.value.id);
  if (res.ok) {
    selectedFleetId.value = factionFleets.value[0]?.id ?? '';
  }
  emit('changed', res.message);
}

function totalShipsOf(fl: StrategicFleetV2): number {
  return totalLoreShipsOf(fl.composition);
}
function sysName(id: number): string {
  return props.engine.getSystem(id)?.name ?? `#${id}`;
}
function shipSpecName(key: ShipClassKey): string {
  return getShipClassSpec(key).name;
}

function syncDock() {
  if (!dock3D || !selectedFleet.value) return;
  dock3D.syncFormation({
    faction: selectedFleet.value.faction,
    flagshipName: selectedFleet.value.admiral.flagshipName,
    flagshipModelFile: selectedFleet.value.admiral.flagshipModelFile,
    composition: draftComp.value,
  });
}

function setDockMode(mode: ShipyardRenderMode) {
  dockMode.value = mode;
  dock3D?.setRenderMode(mode);
}
function applyPreset(preset: ShipyardCamPreset) {
  dock3D?.applyCameraPreset(preset);
}

onMounted(() => {
  if (dockStageRef.value) {
    dock3D = new FleetFormationDock3D(dockStageRef.value, props.engine.playerFaction);
    syncDock();
  }
});

onUnmounted(() => {
  dock3D?.dispose();
  dock3D = null;
});
</script>

<style scoped>
.fsy-root {
  display: grid;
  grid-template-columns: minmax(410px, 1.05fr) minmax(460px, 1.15fr);
  gap: 14px;
  height: 100%;
  min-height: 0;
}
.fsy-left, .fsy-right {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}
.fsy-fleet-selector {
  display: flex;
  align-items: center;
  gap: 10px;
}
.fsy-sel-label {
  font-size: 13.5px;
  font-weight: 700;
  color: #fde68a;
  white-space: nowrap;
}
.fsy-select, .fsy-input {
  flex: 1;
  min-width: 0;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(10, 19, 38, 0.92);
  color: #f8fafc;
  font-size: 13px;
}
.fsy-select.sm { flex: 1.2; }
.fsy-select.xs { flex: 0.7; }
.fsy-stage-wrap {
  position: relative;
  flex: 1;
  min-height: 290px;
  border-radius: 11px;
  overflow: hidden;
  border: 1px solid rgba(56, 189, 248, 0.35);
  background: #040915;
}
.fsy-stage-canvas { width: 100%; height: 100%; }
.fsy-stage-top {
  position: absolute; top: 8px; left: 8px; right: 8px;
  display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap;
  pointer-events: none;
}
.fsy-dock-pill {
  font-size: 12.5px; font-weight: 700; color: #e0f2fe;
  padding: 4px 10px; border-radius: 99px;
  background: rgba(6, 14, 32, 0.84); border: 1px solid rgba(56, 189, 248, 0.42);
}
.fsy-stage-btns { display: flex; gap: 4px; pointer-events: auto; flex-wrap: wrap; }
.fsy-mini-btn {
  padding: 3px 8px; border-radius: 5px; font-size: 12px; cursor: pointer;
  border: 1px solid rgba(148, 163, 184, 0.34); background: rgba(10, 19, 38, 0.85); color: #cbd5e1;
}
.fsy-mini-btn.active, .fsy-mini-btn:hover {
  border-color: #38bdf8; color: #e0f2fe; background: rgba(14, 165, 233, 0.25);
}
.fsy-stage-foot {
  position: absolute; bottom: 0; left: 0; right: 0;
  display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  padding: 6px 12px; font-size: 12px; color: #cbd5e1;
  background: linear-gradient(0deg, rgba(4, 9, 21, 0.92), transparent);
  pointer-events: none;
}
.fsy-stage-foot b { color: #fef08a; }
.fsy-profile-card {
  padding: 11px 13px; border-radius: 10px;
  background: rgba(12, 22, 42, 0.88); border: 1px solid rgba(148, 163, 184, 0.26);
}
.fsy-cap-head {
  display: flex; justify-content: space-between; align-items: center;
  font-size: 13.5px; color: #cbd5e1; margin-bottom: 6px;
}
.fsy-cap-head strong { color: #7dd3fc; }
.fsy-cap-head strong.full { color: #fde047; }
.fsy-cap-head em { font-style: normal; font-size: 12px; color: #fbbf24; }
.fsy-cap-bar {
  height: 8px; border-radius: 99px; background: rgba(30, 41, 59, 0.9); overflow: hidden; margin-bottom: 10px;
}
.fsy-cap-fill {
  height: 100%; background: linear-gradient(90deg, #0ea5e9, #38bdf8); transition: width 0.15s ease;
}
.fsy-cap-fill.full { background: linear-gradient(90deg, #d97706, #fde047); }
.fsy-metrics-grid {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 12px;
}
.fsy-metric {
  display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: #cbd5e1;
}
.fsy-mbar { flex: 1; height: 6px; border-radius: 4px; background: rgba(30, 41, 59, 0.95); overflow: hidden; }
.fsy-mbar i { display: block; height: 100%; border-radius: 4px; }
.fsy-metric.score strong { color: #fef08a; font-size: 14px; }

.fsy-tabs { display: flex; gap: 6px; }
.fsy-tab {
  flex: 1; padding: 9px 10px; border-radius: 8px; font-size: 13.5px; font-weight: 700;
  border: 1px solid rgba(148, 163, 184, 0.28); background: rgba(15, 23, 42, 0.78); color: #94a3b8; cursor: pointer;
}
.fsy-tab.active {
  border-color: #f5c451; color: #fef08a; background: rgba(245, 196, 81, 0.16);
}
.fsy-pane {
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 10px; padding-right: 4px;
}
.fsy-reserve-banner {
  display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 12px; border-radius: 9px;
  background: rgba(14, 28, 54, 0.88); border: 1px solid rgba(56, 189, 248, 0.34);
}
.fsy-reserve-banner b { display: block; font-size: 14px; color: #7dd3fc; }
.fsy-reserve-banner small { font-size: 12px; color: #94a3b8; }
.fsy-quick-fills { display: flex; gap: 6px; }
.fsy-lock-note {
  padding: 9px 12px; border-radius: 8px; font-size: 13px; color: #fde68a;
  background: rgba(120, 53, 15, 0.28); border: 1px dashed rgba(251, 191, 36, 0.45);
}
.fsy-class-list { display: flex; flex-direction: column; gap: 8px; }
.fsy-class-row {
  padding: 9px 11px; border-radius: 8px;
  background: rgba(13, 23, 44, 0.84); border: 1px solid rgba(148, 163, 184, 0.22);
}
.fsy-cls-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 6px; }
.fsy-cls-head strong { font-size: 14px; color: #f8fafc; margin-right: 8px; }
.fsy-cls-head small { font-size: 12px; color: #94a3b8; }
.fsy-cls-nums { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
.fsy-cls-cur { font-size: 14px; font-weight: 800; color: #fef08a; }
.fsy-cls-delta { font-size: 12.5px; font-weight: 700; padding: 1px 6px; border-radius: 4px; }
.fsy-cls-delta.plus { background: rgba(34, 197, 94, 0.22); color: #86efac; }
.fsy-cls-delta.minus { background: rgba(248, 113, 113, 0.22); color: #fca5a5; }
.fsy-cls-res { font-size: 12px; color: #7dd3fc; }
.fsy-cls-ctrl { display: flex; align-items: center; gap: 6px; }
.fsy-step-btn {
  padding: 3px 8px; border-radius: 5px; font-size: 12px; font-weight: 700; cursor: pointer;
  border: 1px solid rgba(148, 163, 184, 0.30); background: rgba(15, 23, 42, 0.9); color: #e2e8f0;
}
.fsy-step-btn:hover:not(:disabled) { border-color: #38bdf8; color: #bae6fd; }
.fsy-step-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.fsy-slider { flex: 1; accent-color: #38bdf8; cursor: pointer; }
.fsy-commit-bar {
  display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 13px; border-radius: 9px;
  background: rgba(15, 28, 52, 0.94); border: 1px solid rgba(251, 191, 36, 0.45);
}
.fsy-commit-info { display: flex; flex-direction: column; gap: 2px; font-size: 12.5px; color: #cbd5e1; }
.fsy-commit-info b { color: #fef08a; }
.fsy-commit-btn {
  padding: 9px 18px; border-radius: 8px; font-size: 14px; font-weight: 800; cursor: pointer;
  border: 1px solid #f5c451; color: #fef9c3;
  background: linear-gradient(135deg, rgba(217, 119, 6, 0.72), rgba(180, 83, 9, 0.85));
}
.fsy-commit-btn:disabled { opacity: 0.4; cursor: not-allowed; }

.fsy-btn {
  padding: 6px 12px; border-radius: 6px; font-size: 12.5px; font-weight: 700; cursor: pointer;
  border: 1px solid rgba(148, 163, 184, 0.35); background: rgba(15, 23, 42, 0.88); color: #e2e8f0;
}
.fsy-btn.cyan { border-color: rgba(56, 189, 248, 0.55); background: rgba(14, 165, 233, 0.22); color: #bae6fd; }
.fsy-btn.gold { border-color: rgba(251, 191, 36, 0.65); background: rgba(217, 119, 6, 0.30); color: #fef08a; }
.fsy-btn.danger { border-color: rgba(248, 113, 113, 0.55); background: rgba(153, 27, 27, 0.35); color: #fecaca; }
.fsy-btn:disabled { opacity: 0.4; cursor: not-allowed; }

.fsy-staff-summary {
  display: flex; gap: 14px; flex-wrap: wrap; align-items: center;
  padding: 9px 12px; border-radius: 8px; font-size: 13px; color: #cbd5e1;
  background: rgba(14, 28, 54, 0.86); border: 1px solid rgba(56, 189, 248, 0.3);
}
.fsy-staff-summary b { color: #fef08a; }
.fsy-staff-slots, .fsy-cand-list { display: flex; flex-direction: column; gap: 7px; }
.fsy-staff-card, .fsy-cand-row {
  display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px;
  background: rgba(13, 23, 44, 0.82); border: 1px solid rgba(148, 163, 184, 0.22);
}
.fsy-ava { width: 42px; height: 50px; object-fit: cover; border-radius: 5px; flex-shrink: 0; }
.fsy-ava.sm { width: 34px; height: 42px; }
.fsy-st-meta { flex: 1; min-width: 0; }
.fsy-st-meta b { display: block; font-size: 13.5px; color: #f8fafc; }
.fsy-st-meta small { font-size: 12px; color: #94a3b8; }
.fsy-sub-title { font-size: 13.5px; font-weight: 800; color: #fde68a; margin-bottom: 8px; }
.fsy-sub-card {
  padding: 12px; border-radius: 9px;
  background: rgba(13, 23, 44, 0.84); border: 1px solid rgba(148, 163, 184, 0.24);
}
.fsy-order-form { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
.fsy-queue-list { display: flex; flex-direction: column; gap: 6px; }
.fsy-queue-row {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 7px 10px; border-radius: 6px; font-size: 13px; color: #e2e8f0;
  background: rgba(15, 23, 42, 0.88); border-left: 3px solid #38bdf8;
}
.fsy-q-eta { color: #fde047; font-weight: 700; font-size: 12.5px; }
.fsy-disband-row {
  display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
  padding-top: 8px; border-top: 1px dashed rgba(148, 163, 184, 0.25); font-size: 13px; color: #cbd5e1;
}
.fsy-empty { padding: 14px; text-align: center; font-size: 13px; color: #94a3b8; }
.fsy-empty.sm { padding: 8px; }
</style>
