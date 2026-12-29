<template>
  <div class="slv2-mask" @click.self="$emit('close')">
    <div class="slv2-dialog">
      <header class="slv2-head">
        <div>
          <div class="slv2-kicker">LOGH V2 · CAMPAIGN ARCHIVE MATRIX</div>
          <h2>{{ mode === 'manage' ? '银河大战略 · 存读档中枢' : '读取战役存档' }}</h2>
        </div>
        <div class="slv2-head-actions">
          <button
            v-if="showLegacyEntry"
            type="button"
            class="slv2-btn subtle"
            @click="$emit('openLegacy')"
          >
            查看旧版归档存档
          </button>
          <label class="slv2-btn subtle slv2-import-lbl" title="从本地 JSON 备份恢复到首个空闲槽位">
            📥 导入 JSON 备份
            <input type="file" accept=".json,application/json" style="display:none;" @change="onImportFile" />
          </label>
          <button type="button" class="slv2-btn danger" @click="$emit('close')">关闭</button>
        </div>
      </header>

      <div v-if="notice" class="slv2-notice" :class="noticeTone">{{ notice }}</div>

      <!-- 自动月度存档横幅 -->
      <section class="slv2-auto-bar">
        <div class="slv2-auto-left">
          <span class="slv2-auto-badge">AUTO · 月初 / 战后自动存档</span>
          <template v-if="autoMeta">
            <img
              :src="resolvePortrait(autoMeta)"
              class="slv2-avatar sm"
              alt=""
            />
            <div class="slv2-auto-info">
              <b>{{ autoMeta.label }}</b>
              <small>
                {{ autoMeta.dateLabel }} · {{ autoMeta.faction === 'empire' ? '银河帝国' : '自由行星同盟' }}
                · {{ autoMeta.rankName }} · 领星 {{ autoMeta.systemCount }}/59 · 舰队 {{ autoMeta.fleetCount }}
                · 保存于 {{ fmtTime(autoMeta.savedAt) }}
              </small>
            </div>
          </template>
          <div v-else class="slv2-auto-empty">
            尚无自动存档 · 每次月初结算与大型会战结束后自动保存
          </div>
        </div>
        <div class="slv2-auto-actions">
          <button
            v-if="autoMeta"
            type="button"
            class="slv2-btn gold"
            data-load-slot="autosave"
            @click="loadSlot('autosave')"
          >
            ▶ 读取自动存档
          </button>
          <button
            v-if="autoMeta"
            type="button"
            class="slv2-btn mini"
            @click="downloadSlot('autosave')"
          >
            导出
          </button>
        </div>
      </section>

      <!-- 快捷保存栏（仅战役内管理模式可见） -->
      <section v-if="mode === 'manage' && engine" class="slv2-quick-save">
        <input
          v-model="customLabel"
          maxlength="32"
          placeholder="自定义存档备注（可选，例如：伊谢尔伦决战前夕）"
          class="slv2-input"
        />
        <button
          type="button"
          class="slv2-btn gold"
          data-quick-save-v2
          @click="quickSaveFirstFree"
        >
          💾 快捷保存至空闲槽
        </button>
      </section>

      <!-- 8 个手动存档槽位 -->
      <div class="slv2-grid">
        <div
          v-for="(slotId, idx) in MANUAL_SLOTS"
          :key="slotId"
          class="slv2-slot"
          :class="[slotMap[slotId]?.faction || 'empty', { occupied: Boolean(slotMap[slotId]) }]"
          :data-slot-id="slotId"
        >
          <div class="slv2-slot-top">
            <span class="slv2-slot-no">SLOT 0{{ idx + 1 }}</span>
            <span v-if="slotMap[slotId]" class="slv2-slot-time">{{ fmtTime(slotMap[slotId]!.savedAt) }}</span>
            <span v-else class="slv2-slot-empty-tag">空闲槽位</span>
          </div>

          <template v-if="slotMap[slotId]">
            <div class="slv2-slot-body">
              <img :src="resolvePortrait(slotMap[slotId]!)" class="slv2-avatar" alt="" />
              <div class="slv2-slot-meta">
                <div class="slv2-slot-title">
                  <b>{{ slotMap[slotId]!.label }}</b>
                  <span v-if="slotMap[slotId]!.winnerFaction" class="slv2-clear-pill">已通关</span>
                </div>
                <div class="slv2-slot-sub">
                  <span class="slv2-fac" :class="slotMap[slotId]!.faction">
                    {{ slotMap[slotId]!.faction === 'empire' ? '帝国' : '同盟' }}
                  </span>
                  <span>{{ slotMap[slotId]!.protagonistName }}（{{ slotMap[slotId]!.rankName }}）</span>
                  <span>· {{ slotMap[slotId]!.dateLabel }}</span>
                </div>
                <div class="slv2-slot-stats">
                  <span>领星 {{ slotMap[slotId]!.systemCount }}/59</span>
                  <span>舰队 {{ slotMap[slotId]!.fleetCount }}</span>
                  <span>国库 {{ slotMap[slotId]!.treasury.toLocaleString() }}</span>
                  <span v-if="slotMap[slotId]!.historyForkCount > 0" class="slv2-fork">IF分岔 {{ slotMap[slotId]!.historyForkCount }}</span>
                </div>
              </div>
            </div>
            <div class="slv2-slot-actions">
              <button
                type="button"
                class="slv2-btn gold mini"
                :data-load-slot="slotId"
                @click="loadSlot(slotId)"
              >
                ▶ 读取
              </button>
              <button
                v-if="mode === 'manage' && engine"
                type="button"
                class="slv2-btn mini"
                :data-save-slot="slotId"
                @click="saveToSlot(slotId)"
              >
                覆盖保存
              </button>
              <button type="button" class="slv2-btn mini" @click="downloadSlot(slotId)">导出</button>
              <button type="button" class="slv2-btn mini danger" @click="removeSlot(slotId)">删除</button>
            </div>
          </template>

          <template v-else>
            <div class="slv2-empty-body">
              <span>未写入档案</span>
              <button
                v-if="mode === 'manage' && engine"
                type="button"
                class="slv2-btn gold mini"
                :data-save-slot="slotId"
                @click="saveToSlot(slotId)"
              >
                💾 保存到此槽位
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { StrategicV2Engine } from '../../game/strategicV2/strategicEngineV2';
import {
  V2_AUTOSAVE_SLOT_ID,
  V2_MANUAL_SLOT_IDS,
  deleteSaveSlotV2,
  exportSaveSlotJsonV2,
  importSaveJsonToSlotV2,
  listSaveMetasV2,
  loadSaveDataFromSlotV2,
  saveCampaignToSlotV2,
} from '../../game/strategicV2/saveStoreV2';
import { resolveOfficerPortrait } from '../../game/strategicV2/careerContentV2';
import type { StrategicV2SaveData, StrategicV2SaveMeta } from '../../game/strategicV2/types';

const props = withDefaults(defineProps<{
  mode?: 'manage' | 'load';
  engine?: StrategicV2Engine | null;
  showLegacyEntry?: boolean;
}>(), {
  mode: 'load',
  engine: null,
  showLegacyEntry: false,
});

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'loaded', data: StrategicV2SaveData, meta: StrategicV2SaveMeta): void;
  (e: 'openLegacy'): void;
}>();

const MANUAL_SLOTS = V2_MANUAL_SLOT_IDS;
const customLabel = ref('');
const notice = ref('');
const noticeTone = ref<'ok' | 'err'>('ok');
const tick = ref(0);

const metas = computed(() => {
  void tick.value;
  return listSaveMetasV2();
});

const autoMeta = computed(() => metas.value.find((m) => m.slotId === V2_AUTOSAVE_SLOT_ID) ?? null);
const slotMap = computed(() => {
  const out: Record<string, StrategicV2SaveMeta | undefined> = {};
  for (const m of metas.value) out[m.slotId] = m;
  return out;
});

function showNotice(msg: string, tone: 'ok' | 'err' = 'ok') {
  notice.value = msg;
  noticeTone.value = tone;
}

function resolvePortrait(meta: StrategicV2SaveMeta): string {
  return resolveOfficerPortrait({
    imageId: meta.protagonistImageId,
    customPortraitUrl: meta.protagonistCustomPortrait,
  });
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function saveToSlot(slotId: string) {
  if (!props.engine) return;
  const res = saveCampaignToSlotV2(props.engine, slotId, customLabel.value);
  if (res.ok && res.meta) {
    tick.value += 1;
    customLabel.value = '';
    showNotice(`已保存档案「${res.meta.label}」至 ${slotId.toUpperCase()}！`, 'ok');
  } else {
    showNotice(res.error || '保存失败', 'err');
  }
}

function quickSaveFirstFree() {
  const freeSlot = MANUAL_SLOTS.find((id) => !slotMap.value[id]) ?? MANUAL_SLOTS[0];
  saveToSlot(freeSlot);
}

function loadSlot(slotId: string) {
  const data = loadSaveDataFromSlotV2(slotId);
  const meta = slotId === V2_AUTOSAVE_SLOT_ID ? autoMeta.value : slotMap.value[slotId];
  if (!data || !meta) {
    showNotice('读取失败：存档已损坏或不存在', 'err');
    return;
  }
  emit('loaded', data, meta);
}

function removeSlot(slotId: string) {
  if (deleteSaveSlotV2(slotId)) {
    tick.value += 1;
    showNotice(`已删除槽位 ${slotId.toUpperCase()}。`, 'ok');
  }
}

function downloadSlot(slotId: string) {
  const txt = exportSaveSlotJsonV2(slotId);
  if (!txt) return;
  const blob = new Blob([txt], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `logh_v2_${slotId}_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showNotice(`已导出 ${slotId.toUpperCase()} JSON 备份文件。`, 'ok');
}

function onImportFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || '');
    const target = MANUAL_SLOTS.find((id) => !slotMap.value[id]) ?? MANUAL_SLOTS[MANUAL_SLOTS.length - 1];
    const res = importSaveJsonToSlotV2(text, target);
    if (res.ok && res.meta) {
      tick.value += 1;
      showNotice(`已导入「${res.meta.label}」至 ${target.toUpperCase()}！`, 'ok');
    } else {
      showNotice(res.error || '导入失败', 'err');
    }
    input.value = '';
  };
  reader.readAsText(file);
}
</script>

<style scoped>
.slv2-mask {
  position: fixed;
  inset: 0;
  z-index: 2600;
  background: rgba(4, 8, 18, 0.80);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.slv2-dialog {
  width: min(1080px, 95%);
  max-height: 92%;
  overflow-y: auto;
  background: linear-gradient(160deg, rgba(13, 21, 38, 0.98), rgba(7, 12, 24, 0.99));
  border: 1px solid rgba(212, 168, 83, 0.36);
  border-radius: 12px;
  padding: 20px 22px;
  color: #e2e8f0;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.slv2-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  padding-bottom: 12px;
}
.slv2-kicker {
  font-size: 11px;
  letter-spacing: 0.14em;
  color: #d4a853;
  font-weight: 700;
}
.slv2-head h2 {
  margin: 2px 0 0;
  font-size: 20px;
  color: #f8fafc;
}
.slv2-head-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
.slv2-notice {
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
}
.slv2-notice.ok {
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.45);
  color: #6ee7b7;
}
.slv2-notice.err {
  background: rgba(239, 68, 68, 0.16);
  border: 1px solid rgba(239, 68, 68, 0.45);
  color: #fca5a5;
}
.slv2-auto-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 8px;
  background: rgba(212, 168, 83, 0.08);
  border: 1px solid rgba(212, 168, 83, 0.30);
}
.slv2-auto-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.slv2-auto-badge {
  font-size: 11px;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 4px;
  background: rgba(212, 168, 83, 0.22);
  color: #fcd34d;
  white-space: nowrap;
}
.slv2-auto-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.slv2-auto-info small, .slv2-auto-empty {
  color: #94a3b8;
  font-size: 12px;
}
.slv2-auto-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
.slv2-quick-save {
  display: flex;
  gap: 10px;
}
.slv2-input {
  flex: 1;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 6px;
  color: #f1f5f9;
  padding: 8px 12px;
  font-size: 13px;
}
.slv2-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.slv2-slot {
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.20);
  background: rgba(15, 23, 42, 0.72);
  padding: 11px 13px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.slv2-slot.empire {
  border-color: rgba(212, 168, 83, 0.35);
}
.slv2-slot.alliance {
  border-color: rgba(56, 189, 248, 0.35);
}
.slv2-slot-top {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #94a3b8;
}
.slv2-slot-no {
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #cbd5e1;
}
.slv2-slot-body {
  display: flex;
  gap: 10px;
  align-items: center;
}
.slv2-avatar {
  width: 44px;
  height: 55px;
  border-radius: 5px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.2);
  flex-shrink: 0;
}
.slv2-avatar.sm {
  width: 34px;
  height: 42px;
}
.slv2-slot-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.slv2-slot-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: #f8fafc;
}
.slv2-slot-title b {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.slv2-clear-pill {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(250, 204, 21, 0.2);
  color: #fde047;
  font-weight: 700;
}
.slv2-slot-sub {
  font-size: 12px;
  color: #cbd5e1;
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.slv2-fac {
  font-weight: 700;
}
.slv2-fac.empire { color: #fbbf24; }
.slv2-fac.alliance { color: #38bdf8; }
.slv2-slot-stats {
  display: flex;
  gap: 10px;
  font-size: 11px;
  color: #94a3b8;
}
.slv2-fork {
  color: #c084fc;
  font-weight: 700;
}
.slv2-slot-actions {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}
.slv2-empty-body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  color: #64748b;
  font-size: 12px;
}
.slv2-btn {
  padding: 7px 13px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.32);
  background: rgba(30, 41, 59, 0.85);
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.slv2-btn:hover { background: rgba(51, 65, 85, 0.95); }
.slv2-btn.mini { padding: 5px 10px; font-size: 11px; }
.slv2-btn.gold {
  border-color: rgba(234, 179, 8, 0.6);
  background: rgba(202, 138, 4, 0.26);
  color: #fef08a;
}
.slv2-btn.gold:hover { background: rgba(202, 138, 4, 0.42); }
.slv2-btn.danger {
  border-color: rgba(239, 68, 68, 0.45);
  background: rgba(153, 27, 27, 0.25);
  color: #fca5a5;
}
.slv2-btn.subtle {
  background: rgba(15, 23, 42, 0.7);
  color: #cbd5e1;
}
.slv2-import-lbl { display: inline-flex; align-items: center; }
</style>
