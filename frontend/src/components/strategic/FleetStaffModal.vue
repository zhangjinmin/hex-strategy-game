<template>
  <div class="fsm-mask" @click.self="$emit('close')">
    <div class="fsm-shell" :class="fleet.faction">
      <header class="fsm-head">
        <div>
          <div class="fsm-kicker">ADMIRALTY FLEET STAFF COMMAND · 1 COMMANDER × 5 ADJUTANTS</div>
          <h2>{{ fleet.name }} · 幕僚副官编制台</h2>
        </div>
        <div class="fsm-head-right">
          <span class="fsm-power-pill">
            副官 {{ report.staff.length }}/{{ MAX_SLOTS }} · 综合战力 <b>+{{ report.powerBonusPct }}%</b>
          </span>
          <button type="button" class="fsm-btn danger" @click="$emit('close')">关闭</button>
        </div>
      </header>

      <div class="fsm-body">
        <!-- 左侧：主将 + 实效战力合成 + 5 槽位现役副官 -->
        <section class="fsm-col fsm-col-left">
          <!-- 舰队司令卡片 -->
          <div class="fsm-cmd-card">
            <img :src="resolveOfficerPortrait(fleet.admiral)" class="fsm-cmd-ava" alt="" />
            <div class="fsm-cmd-info">
              <div class="fsm-cmd-top">
                <b>{{ fleet.admiral.name }}</b>
                <span class="fsm-rank">{{ fleet.admiral.rankName }}</span>
                <span class="fsm-role-tag">舰队司令</span>
              </div>
              <div class="fsm-cmd-sub">
                旗舰 <b>{{ fleet.admiral.flagshipName || '标准旗舰' }}</b>
                · 实舰 <b>{{ totalShips.toLocaleString() }}</b> 艘
                · 驻地 <b>{{ stationName }}</b>
              </div>
              <div class="fsm-mods-strip">
                <span>火力 ×{{ report.effectiveMods.attackMul.toFixed(2) }}</span>
                <span>防盾 ×{{ report.effectiveMods.defenseMul.toFixed(2) }}</span>
                <span>航速 ×{{ report.effectiveMods.speedMul.toFixed(2) }}</span>
                <span>战雾雷达 ×{{ report.effectiveMods.sensorMul.toFixed(2) }}</span>
                <span>空战 ×{{ (report.effectiveMods.fighterMul ?? 1).toFixed(2) }}</span>
              </div>
            </div>
          </div>

          <!-- 七维 + 空战实效能力合成面板（清晰标出基础值 + 副官团增量！） -->
          <div class="fsm-stats-box">
            <div class="fsm-sec-title">
              <span>舰队实效能力（司令基础 + 副官团补强 · 实时同步 3D 战场）</span>
              <small>平均协同系数 {{ Math.round(report.synergyAvg * 100) }}%</small>
            </div>
            <div class="fsm-stats-grid">
              <div v-for="row in statRows" :key="row.label" class="fsm-stat-row">
                <span class="fsm-st-lbl">{{ row.label }}</span>
                <div class="fsm-st-bar">
                  <i class="fsm-st-base" :style="{ width: Math.min(100, row.base) + '%' }"></i>
                  <i
                    v-if="row.delta > 0"
                    class="fsm-st-delta"
                    :style="{ left: Math.min(100, row.base) + '%', width: Math.min(100 - Math.min(100, row.base), row.delta) + '%' }"
                  ></i>
                </div>
                <span class="fsm-st-num">
                  <b>{{ row.base }}</b><em v-if="row.delta > 0">+{{ row.delta }}</em>
                </span>
              </div>
            </div>
          </div>

          <!-- 5 槽位舰队副官列表 -->
          <div class="fsm-slots-box">
            <div class="fsm-sec-title">
              <span>现役舰队副官团（{{ report.staff.length }} / {{ MAX_SLOTS }} 槽位）</span>
              <small v-if="!canManage" class="fsm-warn-text">{{ manageHint }}</small>
              <small v-else>点击右侧待命军官即可实时补齐短板</small>
            </div>

            <div class="fsm-slots-list">
              <div
                v-for="(slot, idx) in fiveSlots"
                :key="idx"
                class="fsm-slot-card"
                :class="{ empty: !slot }"
              >
                <span class="fsm-slot-idx">#{{ idx + 1 }}</span>
                <template v-if="slot">
                  <img :src="resolveOfficerPortrait(slot.profile)" class="fsm-st-ava" alt="" />
                  <div class="fsm-st-main">
                    <div class="fsm-st-top">
                      <b>{{ slot.profile.name }}</b>
                      <span class="fsm-rank mini">{{ slot.profile.rankName }}</span>
                      <span class="fsm-spec">{{ slot.specialty }}</span>
                      <span class="fsm-compat" :class="slot.compatibility.tone">{{ slot.compatibility.label }}</span>
                    </div>
                    <div class="fsm-st-boosts">
                      <template v-if="slot.topBoosts.length > 0">
                        实效贡献：<b>{{ slot.topBoosts.join(' · ') }}</b>
                      </template>
                      <template v-else>参谋协防支援中</template>
                    </div>
                  </div>
                  <button
                    v-if="canManage"
                    type="button"
                    class="fsm-mini danger"
                    :data-remove-staff-id="slot.profile.id"
                    @click="$emit('remove', slot.profile.id)"
                  >
                    调离
                  </button>
                </template>
                <template v-else>
                  <div class="fsm-empty-slot">
                    空缺副官位 · 可从右侧全阵营在籍待命军官中任命（最多 5 人）
                  </div>
                </template>
              </div>
            </div>
          </div>
        </section>

        <!-- 右侧：全阵营在籍待命军官名录（按本星系优先 + 实时战力增幅预览） -->
        <section class="fsm-col fsm-col-right">
          <div class="fsm-sec-title">
            <span>全阵营在籍待命军官（{{ candidates.length }} 名可选）</span>
            <small>优先显示驻守「{{ stationName }}」的同星系军官</small>
          </div>

          <div class="fsm-filter-bar">
            <input
              v-model.trim="query"
              class="fsm-search"
              placeholder="搜索姓名、军衔、专长或驻地..."
            />
            <div class="fsm-filter-pills">
              <button type="button" class="fsm-pill" :class="{ active: filterMode === 'all' }" @click="filterMode = 'all'">
                全部 ({{ candidates.length }})
              </button>
              <button type="button" class="fsm-pill" :class="{ active: filterMode === 'local' }" @click="filterMode = 'local'">
                同星系 ({{ localCount }})
              </button>
              <button type="button" class="fsm-pill" :class="{ active: filterMode === 'junior' }" @click="filterMode = 'junior'">
                校尉 ({{ juniorCount }})
              </button>
              <button type="button" class="fsm-pill" :class="{ active: filterMode === 'senior' }" @click="filterMode = 'senior'">
                将官 ({{ seniorCount }})
              </button>
            </div>
          </div>

          <div v-if="filteredCandidates.length === 0" class="fsm-empty-list">
            没有符合条件的待命军官。
          </div>

          <div v-else class="fsm-cand-list">
            <div
              v-for="item in filteredCandidates"
              :key="item.officer.id"
              class="fsm-cand-card"
              :class="{ local: item.sameNode }"
            >
              <img :src="resolveOfficerPortrait(item.officer.profile)" class="fsm-cand-ava" alt="" />
              <div class="fsm-cand-info">
                <div class="fsm-cand-top">
                  <b>{{ item.officer.name }}</b>
                  <span class="fsm-rank mini" :class="{ junior: item.officer.rankIndex < 7 }">{{ item.officer.rankName }}</span>
                  <span class="fsm-spec">{{ item.specialty }}</span>
                  <span class="fsm-compat" :class="item.compatibility.tone">{{ item.compatibility.label }}</span>
                </div>
                <div class="fsm-cand-mid">
                  <span class="fsm-node-chip" :class="{ local: item.sameNode }">
                    {{ item.sameNode ? '★ 本星系驻守' : '驻 ' + nodeNameOf(item.officer.nodeId) }}
                  </span>
                  <span>统{{ item.officer.profile.stats.command }}</span>
                  <span>攻{{ item.officer.profile.stats.attack }}</span>
                  <span>防{{ item.officer.profile.stats.defense }}</span>
                  <span>机{{ item.officer.profile.stats.mobility }}</span>
                  <span>情{{ item.officer.profile.stats.intelligence }}</span>
                  <span>运{{ item.officer.profile.stats.operations }}</span>
                </div>
              </div>
              <div class="fsm-cand-act">
                <span v-if="item.previewPowerGainPct > 0" class="fsm-gain-badge">+{{ item.previewPowerGainPct }}% 战力</span>
                <button
                  type="button"
                  class="fsm-mini gold"
                  :data-assign-staff-id="item.officer.id"
                  :disabled="!canManage || report.staff.length >= MAX_SLOTS"
                  @click="$emit('assign', item.officer.id)"
                >
                  + 任命
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { totalLoreShipsOf } from '../../game/tacticalV2/battleBridgeV2';
import { resolveOfficerPortrait } from '../../game/strategicV2/careerContentV2';
import {
  MAX_FLEET_STAFF_SLOTS,
  type FleetEffectiveReport,
  type StaffCompatibilityInfo,
} from '../../game/strategicV2/fleetStaffSystem';
import type { StrategicFleetV2, StrategicOfficerV2 } from '../../game/strategicV2/types';

export interface StaffCandidateItem {
  officer: StrategicOfficerV2;
  sameNode: boolean;
  compatibility: StaffCompatibilityInfo;
  specialty: string;
  previewPowerGainPct: number;
}

const props = defineProps<{
  fleet: StrategicFleetV2;
  report: FleetEffectiveReport;
  candidates: StaffCandidateItem[];
  canManage: boolean;
  stationName: string;
  nodeNameOf: (nodeId: number) => string;
}>();

defineEmits<{
  (e: 'close'): void;
  (e: 'assign', officerId: number): void;
  (e: 'remove', officerId: number): void;
}>();

const MAX_SLOTS = MAX_FLEET_STAFF_SLOTS;
const query = ref('');
const filterMode = ref<'all' | 'local' | 'junior' | 'senior'>('all');

const totalShips = computed(() => totalLoreShipsOf(props.fleet.composition));

const manageHint = computed(() => {
  if (props.fleet.march) return '舰队行军途中，需停泊星系后调整幕僚';
  return '仅可调配自身统率舰队（晋升少将后可统筹全阵营舰队）';
});

const statRows = computed(() => {
  const c = props.report.commander.stats;
  const d = props.report.statDeltas;
  const baseAir = props.report.commander.airCombat ?? Math.round((c.tactics + c.mobility) * 0.5);
  return [
    { label: '统率', base: c.command, delta: d.command },
    { label: '运营', base: c.operations, delta: d.operations },
    { label: '情报', base: c.intelligence, delta: d.intelligence },
    { label: '机动', base: c.mobility, delta: d.mobility },
    { label: '攻击', base: c.attack, delta: d.attack },
    { label: '防御', base: c.defense, delta: d.defense },
    { label: '战术', base: c.tactics, delta: d.tactics },
    { label: '空战', base: baseAir, delta: props.report.airCombatDelta },
  ];
});

const fiveSlots = computed(() => {
  const out = [];
  for (let i = 0; i < MAX_SLOTS; i++) {
    out.push(props.report.staffDetails[i] ?? null);
  }
  return out;
});

const localCount = computed(() => props.candidates.filter((c) => c.sameNode).length);
const juniorCount = computed(() => props.candidates.filter((c) => c.officer.rankIndex < 7).length);
const seniorCount = computed(() => props.candidates.filter((c) => c.officer.rankIndex >= 7).length);

const filteredCandidates = computed(() => {
  const q = query.value.toLowerCase();
  return props.candidates.filter((c) => {
    if (filterMode.value === 'local' && !c.sameNode) return false;
    if (filterMode.value === 'junior' && c.officer.rankIndex >= 7) return false;
    if (filterMode.value === 'senior' && c.officer.rankIndex < 7) return false;
    if (!q) return true;
    return c.officer.name.toLowerCase().includes(q)
      || c.officer.rankName.toLowerCase().includes(q)
      || c.specialty.toLowerCase().includes(q)
      || props.nodeNameOf(c.officer.nodeId).toLowerCase().includes(q);
  });
});
</script>

<style scoped>
.fsm-mask {
  position: fixed;
  inset: 0;
  z-index: 1220;
  background: rgba(2, 6, 16, 0.82);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.fsm-shell {
  width: min(1240px, 96%);
  height: min(860px, 94%);
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  border: 1px solid rgba(245, 196, 81, 0.44);
  background: linear-gradient(165deg, rgba(10, 17, 32, 0.98), rgba(5, 9, 20, 0.99));
  color: #e2e8f0;
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.78);
  overflow: hidden;
}
.fsm-shell.alliance {
  border-color: rgba(56, 189, 248, 0.46);
}
.fsm-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 18px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.20);
  background: rgba(15, 24, 44, 0.85);
}
.fsm-kicker {
  font-size: 10px;
  letter-spacing: 0.18em;
  color: #f5c451;
  font-weight: 700;
}
.fsm-shell.alliance .fsm-kicker { color: #38bdf8; }
.fsm-head h2 { margin: 2px 0 0; font-size: 17px; color: #f8fafc; }
.fsm-head-right { display: flex; align-items: center; gap: 10px; }
.fsm-power-pill {
  padding: 5px 11px;
  border-radius: 99px;
  background: rgba(245, 196, 81, 0.14);
  border: 1px solid rgba(245, 196, 81, 0.45);
  font-size: 12px;
  color: #fde68a;
}
.fsm-shell.alliance .fsm-power-pill {
  background: rgba(56, 189, 248, 0.15);
  border-color: rgba(56, 189, 248, 0.48);
  color: #bae6fd;
}

.fsm-body {
  display: grid;
  grid-template-columns: 1.05fr 1fr;
  min-height: 0;
  flex: 1;
  overflow: hidden;
}
.fsm-col {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
}
.fsm-col-left {
  border-right: 1px solid rgba(148, 163, 184, 0.16);
  overflow-y: auto;
}
.fsm-col-right {
  overflow: hidden;
  background: rgba(6, 11, 24, 0.48);
}

.fsm-cmd-card {
  display: flex;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid rgba(245, 196, 81, 0.36);
  background: rgba(15, 23, 42, 0.78);
}
.fsm-shell.alliance .fsm-cmd-card { border-color: rgba(56, 189, 248, 0.40); }
.fsm-cmd-ava {
  width: 58px;
  height: 72px;
  object-fit: cover;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  flex-shrink: 0;
}
.fsm-cmd-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.fsm-cmd-top { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; font-size: 15px; }
.fsm-cmd-sub { font-size: 11px; color: #cbd5e1; }
.fsm-cmd-sub b { color: #fde68a; }
.fsm-shell.alliance .fsm-cmd-sub b { color: #bae6fd; }
.fsm-mods-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}
.fsm-mods-strip span {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 4px;
  background: rgba(30, 41, 59, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.24);
  color: #93c5fd;
}

.fsm-sec-title {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  font-weight: 700;
  color: #e2e8f0;
}
.fsm-sec-title small { font-size: 10.5px; font-weight: 500; color: #94a3b8; }
.fsm-warn-text { color: #fbbf24 !important; }

.fsm-stats-box {
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.56);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fsm-stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 14px;
}
.fsm-stat-row {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) 54px;
  align-items: center;
  gap: 7px;
  font-size: 11px;
}
.fsm-st-lbl { color: #94a3b8; }
.fsm-st-bar {
  position: relative;
  height: 7px;
  border-radius: 99px;
  background: rgba(30, 41, 59, 0.9);
  overflow: hidden;
}
.fsm-st-base {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: linear-gradient(90deg, #b45309, #f5c451);
  border-radius: 99px;
}
.fsm-shell.alliance .fsm-st-base {
  background: linear-gradient(90deg, #0369a1, #38bdf8);
}
.fsm-st-delta {
  position: absolute;
  top: 0;
  bottom: 0;
  background: #4ade80;
  box-shadow: 0 0 8px rgba(74, 222, 128, 0.7);
}
.fsm-st-num { text-align: right; white-space: nowrap; }
.fsm-st-num b { color: #f8fafc; }
.fsm-st-num em { font-style: normal; color: #4ade80; font-weight: 700; margin-left: 2px; }

.fsm-slots-box {
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex: 1;
}
.fsm-slots-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.fsm-slot-card {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(15, 23, 42, 0.72);
}
.fsm-slot-card.empty {
  border-style: dashed;
  border-color: rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.32);
  min-height: 52px;
}
.fsm-slot-idx {
  font-size: 11px;
  font-weight: 800;
  color: #64748b;
  width: 18px;
  text-align: center;
  flex-shrink: 0;
}
.fsm-st-ava {
  width: 38px;
  height: 46px;
  object-fit: cover;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.20);
  flex-shrink: 0;
}
.fsm-st-main { flex: 1; min-width: 0; }
.fsm-st-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 12px; }
.fsm-st-boosts { font-size: 10.5px; color: #94a3b8; margin-top: 2px; }
.fsm-st-boosts b { color: #4ade80; }
.fsm-empty-slot { font-size: 11px; color: #64748b; }

.fsm-rank {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(245, 196, 81, 0.18);
  color: #fde68a;
  font-weight: 700;
}
.fsm-rank.mini { font-size: 9.5px; padding: 1px 5px; }
.fsm-rank.junior { background: rgba(56, 189, 248, 0.16); color: #7dd3fc; }
.fsm-role-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(148, 163, 184, 0.20);
  color: #e2e8f0;
}
.fsm-spec {
  font-size: 9.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(56, 189, 248, 0.14);
  color: #bae6fd;
}
.fsm-compat {
  font-size: 9.5px;
  padding: 1px 5px;
  border-radius: 4px;
  font-weight: 600;
}
.fsm-compat.great { background: rgba(74, 222, 128, 0.18); color: #86efac; }
.fsm-compat.good { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; }
.fsm-compat.neutral { background: rgba(148, 163, 184, 0.16); color: #cbd5e1; }
.fsm-compat.clash { background: rgba(248, 113, 113, 0.20); color: #fca5a5; }

.fsm-filter-bar { display: flex; flex-direction: column; gap: 6px; flex-shrink: 0; }
.fsm-search {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.30);
  background: rgba(15, 23, 42, 0.85);
  color: #f8fafc;
  font-size: 12px;
}
.fsm-filter-pills { display: flex; gap: 5px; flex-wrap: wrap; }
.fsm-pill {
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  font-size: 11px;
  cursor: pointer;
}
.fsm-pill.active {
  border-color: #f5c451;
  background: rgba(245, 196, 81, 0.18);
  color: #fef08a;
  font-weight: 700;
}
.fsm-shell.alliance .fsm-pill.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.18);
  color: #e0f2fe;
}

.fsm-cand-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 3px;
}
.fsm-empty-list {
  padding: 28px;
  text-align: center;
  color: #64748b;
  font-size: 12px;
  border: 1px dashed rgba(148, 163, 184, 0.22);
  border-radius: 8px;
}
.fsm-cand-card {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.20);
  background: rgba(15, 23, 42, 0.66);
}
.fsm-cand-card.local {
  border-color: rgba(245, 196, 81, 0.34);
  background: rgba(24, 34, 56, 0.78);
}
.fsm-cand-ava {
  width: 38px;
  height: 46px;
  object-fit: cover;
  border-radius: 5px;
  flex-shrink: 0;
}
.fsm-cand-info { flex: 1; min-width: 0; }
.fsm-cand-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 12px; }
.fsm-cand-mid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 3px;
  font-size: 10px;
  color: #94a3b8;
}
.fsm-node-chip { color: #94a3b8; }
.fsm-node-chip.local { color: #fde68a; font-weight: 700; }
.fsm-cand-act {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex-shrink: 0;
}
.fsm-gain-badge {
  font-size: 10px;
  font-weight: 700;
  color: #4ade80;
}

.fsm-btn {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.85);
  color: #e2e8f0;
  font-size: 12px;
  cursor: pointer;
}
.fsm-btn.danger { border-color: rgba(248, 113, 113, 0.45); color: #fca5a5; }
.fsm-mini {
  padding: 4px 8px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.30);
  background: rgba(30, 41, 59, 0.8);
  color: #cbd5e1;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.fsm-mini.gold { border-color: #f5c451; color: #fef08a; background: rgba(245, 196, 81, 0.16); }
.fsm-mini.danger { border-color: rgba(248, 113, 113, 0.45); color: #fca5a5; }
.fsm-mini:disabled { opacity: 0.42; cursor: not-allowed; }

.fsm-col-left::-webkit-scrollbar,
.fsm-cand-list::-webkit-scrollbar { width: 5px; }
.fsm-col-left::-webkit-scrollbar-thumb,
.fsm-cand-list::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.28);
  border-radius: 99px;
}
</style>
