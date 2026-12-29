<template>
  <div
    class="ha-wrap"
    :class="[
      faction,
      { collapsed, orbit: viewMode === 'orbit', urgent: currentItem?.level === 'alert' },
    ]"
    data-holo-adjutant
  >
    <!-- 收起态：紧凑全息通讯信标（有紧急战报/未办政务时呼吸提醒） -->
    <button
      v-if="collapsed"
      type="button"
      class="ha-pill-btn"
      data-holo-expand
      @click="expandWidget"
    >
      <span class="ha-pulse-dot" :class="{ alert: alertCount > 0 }"></span>
      <span class="ha-pill-title">📡 全息副官 · {{ activePresetLabel }}</span>
      <span v-if="briefingItems.length > 0" class="ha-pill-badge" :class="{ alert: alertCount > 0 }">
        {{ briefingItems.length }} 项通报
      </span>
    </button>

    <!-- 展开态：左侧 3D 透明底部投影全息副官 + 右侧可交互战情通报卡 -->
    <div v-else class="ha-panel">
      <!-- 左侧 3D 全息投影区（底部投影仪 + 渐变皮肤全息人物 + 体积光锥 + 鼠标360°拖拽） -->
      <div class="ha-stage-box">
        <div ref="stageRef" class="ha-stage-canvas" data-holo-canvas></div>
        <button
          type="button"
          class="ha-stage-tag"
          data-holo-cycle-pose
          title="点击切换下一个真人动捕站姿（平时也会自动平滑轮播）"
          @click="cyclePose"
        >
          <span class="ha-dot" :class="currentMood"></span>
          <span>{{ moodBadgeText }}</span>
          <span class="ha-tag-cycle">↻</span>
        </button>
        <div class="ha-stage-tools">
          <button
            type="button"
            class="ha-mini-tool"
            :class="{ active: visualStyle === 'gradual' }"
            title="切换「脚部虚化→面部高清皮肤渐变全息」与「纯科幻条纹全息」"
            data-holo-style-toggle
            @click="toggleVisualStyle"
          >
            {{ visualStyle === 'gradual' ? '渐变皮肤' : '纯全息' }}
          </button>
          <button
            type="button"
            class="ha-mini-tool"
            :class="{ active: camFraming === 'portrait' }"
            title="切换全身投影与半身面部特写"
            data-holo-framing-toggle
            @click="toggleFraming"
          >
            {{ camFraming === 'portrait' ? '全身' : '特写' }}
          </button>
          <button
            type="button"
            class="ha-mini-tool"
            title="重新播放底部全息扫描投影入场"
            data-holo-rebeam
            @click="triggerRebeam"
          >
            ⚡
          </button>
        </div>
      </div>

      <!-- 右侧副官简报与控制区 -->
      <div class="ha-info-box">
        <header class="ha-head">
          <div class="ha-head-l">
            <span class="ha-kicker">HOLO-ADJUTANT · 全息通讯官</span>
            <strong class="ha-name">{{ adjutantDisplayName }}</strong>
          </div>
          <div class="ha-head-r">
            <span class="ha-counter">{{ activeIdx + 1 }}/{{ Math.max(1, briefingItems.length) }}</span>
            <button type="button" class="ha-icon-btn" title="切换下一条简报" @click="nextBriefing">›</button>
            <button type="button" class="ha-icon-btn" title="收起全息投影" data-holo-collapse @click="collapsed = true">─</button>
          </div>
        </header>

        <!-- 当前主通报内容卡 -->
        <div class="ha-msg-card" :class="currentItem?.level || 'info'">
          <div class="ha-msg-top">
            <span class="ha-lvl-tag" :class="currentItem?.level || 'info'">{{ currentItem?.tag || '日常值守' }}</span>
            <span class="ha-msg-time">{{ dateLabel }}</span>
          </div>
          <div class="ha-msg-title">{{ currentItem?.title || '星域通讯链路畅通' }}</div>
          <p class="ha-msg-body" data-holo-message>{{ currentItem?.body || '司令官，全军通讯正常，随时待命为您调度情报与政务。' }}</p>
          <div v-if="currentItem?.actionLabel" class="ha-msg-actions">
            <button
              type="button"
              class="ha-act-btn"
              :class="currentItem.level"
              @click="runItemAction(currentItem)"
            >
              {{ currentItem.actionLabel }}
            </button>
            <button
              v-if="briefingItems.length > 1"
              type="button"
              class="ha-act-btn ghost"
              @click="nextBriefing"
            >
              下条 ({{ briefingItems.length - 1 }})
            </button>
          </div>
        </div>

        <!-- 动作姿态试演条（实时驱动 3D 骨骼动作与光效） -->
        <div class="ha-mood-bar">
          <button
            v-for="m in MOOD_BUTTONS"
            :key="m.id"
            type="button"
            class="ha-mood-btn"
            :class="{ active: currentMood === m.id }"
            :data-holo-mood="m.id"
            @click="selectMood(m.id)"
          >
            {{ m.label }}
          </button>
        </div>

        <!-- 底部模型切换 + 光效色系切换（即插即用兼容 GLB/FBX 自定义副官） -->
        <div class="ha-footer-ctrl">
          <select v-model="selectedPresetId" class="ha-select" data-holo-avatar-select title="切换 3D 全息副官形象">
            <option v-for="p in presets" :key="p.id" :value="p.id">{{ p.label }}</option>
          </select>
          <div class="ha-theme-dots" title="切换全息投影光谱">
            <button
              type="button"
              class="ha-tdot cyan"
              :class="{ active: userTheme === 'cyan' }"
              title="经典科幻冰青"
              @click="setTheme('cyan')"
            ></button>
            <button
              type="button"
              class="ha-tdot gold"
              :class="{ active: userTheme === 'empire_gold' }"
              title="帝国苍金投影"
              @click="setTheme('empire_gold')"
            ></button>
            <button
              type="button"
              class="ha-tdot emerald"
              :class="{ active: userTheme === 'emerald' }"
              title="费沙翡翠光谱"
              @click="setTheme('emerald')"
            ></button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  HologramAdjutant3D,
  listHoloAvatarPresets,
  type HoloAdjutantMood,
  type HoloCameraFraming,
  type HoloColorTheme,
  type HoloVisualStyle,
} from '../../game/strategicV2/HologramAdjutant3D';
import type { V2Faction } from '../../game/tacticalV2/types';

export interface HoloBriefingItem {
  id: string;
  level: 'alert' | 'warn' | 'info';
  tag: string;
  title: string;
  body: string;
  mood: HoloAdjutantMood;
  actionLabel?: string;
  actionType?: 'open_incident' | 'open_hq' | 'open_shipyard' | 'open_operations' | 'focus_node' | 'open_directive';
  actionNodeId?: number;
}

const props = defineProps<{
  faction: V2Faction;
  viewMode: 'galaxy' | 'orbit';
  dateLabel: string;
  items: HoloBriefingItem[];
  liveDispatchText?: string;
  liveDispatchSeq?: number;
}>();

const emit = defineEmits<{
  (e: 'action', item: HoloBriefingItem): void;
}>();

const MOOD_BUTTONS: ReadonlyArray<{ id: HoloAdjutantMood; label: string }> = [
  { id: 'idle', label: '待机' },
  { id: 'report', label: '通报' },
  { id: 'talk', label: '简报' },
  { id: 'alert', label: '警报' },
];

const presets = listHoloAvatarPresets();
const selectedPresetId = ref<string>(presets[0]?.id ?? 'deepseek_holo');
const userTheme = ref<HoloColorTheme>(props.faction === 'empire' ? 'cyan' : 'cyan');
const visualStyle = ref<HoloVisualStyle>('gradual');
const camFraming = ref<HoloCameraFraming>('full');
const collapsed = ref(false);
const activeIdx = ref(0);
const currentMood = ref<HoloAdjutantMood>('idle');
const activeClipName = ref<string>('idle');
const manualMoodLockUntil = ref(0);

const CLIP_LABELS: Record<string, string> = {
  idle: '优雅待命',
  report: '礼貌呈报',
  talk: '温柔简报',
  alert: '关切警报',
};

const stageRef = ref<HTMLDivElement | null>(null);
let holo3D: HologramAdjutant3D | null = null;

// 若有刚刚发生的即时军情（如指令反馈/事件通报），置顶插入为临时通报条目
const liveNotice = ref<HoloBriefingItem | null>(null);

const briefingItems = computed<HoloBriefingItem[]>(() => {
  const arr = [...props.items];
  if (liveNotice.value) {
    arr.unshift(liveNotice.value);
  }
  return arr;
});

const currentItem = computed<HoloBriefingItem | null>(() => {
  if (briefingItems.value.length === 0) return null;
  const idx = activeIdx.value % briefingItems.value.length;
  return briefingItems.value[idx] ?? briefingItems.value[0];
});

const alertCount = computed(() => briefingItems.value.filter((x) => x.level === 'alert').length);

const activePresetLabel = computed(() => {
  return presets.find((p) => p.id === selectedPresetId.value)?.label ?? 'DeepSeek 蓝鲸娘';
});

const adjutantDisplayName = computed(() => {
  if (selectedPresetId.value === 'deepseek_holo') {
    return props.faction === 'empire' ? '帝国 AI 副官 · DeepSeek 蓝鲸娘' : '同盟 AI 副官 · DeepSeek 蓝鲸娘';
  }
  if (selectedPresetId.value === 'frederica_holo') {
    return props.faction === 'empire' ? '帝国副官 · 菲列特利加（全息）' : '副官 · 菲列特利加·格林希尔';
  }
  return activePresetLabel.value;
});

const moodBadgeText = computed(() => {
  const clipLabel = CLIP_LABELS[activeClipName.value];
  if (clipLabel) {
    return clipLabel;
  }
  switch (currentMood.value) {
    case 'alert': return '紧急战备警报';
    case 'report': return '军情呈报中';
    case 'talk': return '参谋简报语音';
    default: return '全息待命监测';
  }
});

function mountHolo3D() {
  if (!stageRef.value || holo3D) return;
  holo3D = new HologramAdjutant3D(stageRef.value, userTheme.value);
  holo3D.setOnClipChange((clip) => {
    activeClipName.value = clip;
  });
  holo3D.setVisualStyle(visualStyle.value);
  holo3D.setCameraFraming(camFraming.value);
  const preset = presets.find((p) => p.id === selectedPresetId.value) ?? presets[0];
  if (preset) {
    void holo3D.loadAvatar(preset);
  }
  holo3D.playMood(currentMood.value, true);
}

function toggleVisualStyle() {
  visualStyle.value = visualStyle.value === 'gradual' ? 'pure_holo' : 'gradual';
  holo3D?.setVisualStyle(visualStyle.value);
}

function toggleFraming() {
  camFraming.value = camFraming.value === 'full' ? 'portrait' : 'full';
  holo3D?.setCameraFraming(camFraming.value);
}

function disposeHolo3D() {
  holo3D?.dispose();
  holo3D = null;
}

async function expandWidget() {
  collapsed.value = false;
  await nextTick();
  mountHolo3D();
  holo3D?.triggerBeamIn();
}

function triggerRebeam() {
  holo3D?.triggerBeamIn();
}

function selectMood(m: HoloAdjutantMood) {
  currentMood.value = m;
  manualMoodLockUntil.value = performance.now() + 8000;
  holo3D?.playMood(m);
  if (holo3D) activeClipName.value = holo3D.getActiveClipName();
}

function cyclePose() {
  if (!holo3D) return;
  manualMoodLockUntil.value = performance.now() + 10000;
  activeClipName.value = holo3D.cycleNextPose();
}

function setTheme(theme: HoloColorTheme) {
  userTheme.value = theme;
  holo3D?.setBaseTheme(theme);
}

function nextBriefing() {
  if (briefingItems.value.length <= 1) return;
  activeIdx.value = (activeIdx.value + 1) % briefingItems.value.length;
  const item = currentItem.value;
  if (item) {
    currentMood.value = item.mood;
    holo3D?.playMood(item.mood);
  }
}

function runItemAction(item: HoloBriefingItem) {
  emit('action', item);
}

watch(selectedPresetId, (id) => {
  const preset = presets.find((p) => p.id === id);
  if (preset && holo3D) {
    void holo3D.loadAvatar(preset);
  }
});

watch(collapsed, (isCollapsed) => {
  if (isCollapsed) {
    disposeHolo3D();
  }
});

watch(
  () => props.liveDispatchSeq,
  () => {
    const txt = (props.liveDispatchText || '').trim();
    if (!txt) return;
    const isUrgent = /敌|交战|警报|拦截|危机|爆发|急报|失利/.test(txt);
    liveNotice.value = {
      id: `live_${props.liveDispatchSeq}`,
      level: isUrgent ? 'alert' : 'info',
      tag: isUrgent ? '实时战讯' : '副官回执',
      title: isUrgent ? '前线紧急通联回传' : '最新司令部执行回执',
      body: txt,
      mood: isUrgent ? 'alert' : 'report',
    };
    activeIdx.value = 0;
    currentMood.value = liveNotice.value.mood;
    holo3D?.playMood(liveNotice.value.mood);
    holo3D?.triggerBeamIn();
  },
);

watch(
  () => currentItem.value?.id,
  () => {
    if (performance.now() < manualMoodLockUntil.value) return;
    const item = currentItem.value;
    if (item && holo3D) {
      currentMood.value = item.mood;
      holo3D.playMood(item.mood);
    }
  },
);

onMounted(() => {
  if (!collapsed.value) {
    mountHolo3D();
  }
});

onUnmounted(() => {
  disposeHolo3D();
});
</script>

<style scoped>
.ha-wrap {
  position: fixed;
  left: calc(clamp(310px, 22vw, 368px) + 26px);
  bottom: 68px;
  z-index: 34;
  pointer-events: auto;
  transition: left 0.22s ease, bottom 0.22s ease;
}
.ha-wrap.orbit {
  left: 18px;
  bottom: 52px;
}

.ha-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid rgba(34, 211, 238, 0.52);
  background: linear-gradient(135deg, rgba(6, 20, 38, 0.90), rgba(10, 34, 58, 0.86));
  color: #e0f7ff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.55), 0 0 18px rgba(34, 211, 238, 0.22);
  backdrop-filter: blur(8px);
}
.ha-pill-btn:hover {
  border-color: rgba(103, 232, 249, 0.9);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.6), 0 0 24px rgba(34, 211, 238, 0.36);
}
.ha-pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #22d3ee;
  box-shadow: 0 0 10px #22d3ee;
}
.ha-pulse-dot.alert {
  background: #fb7185;
  box-shadow: 0 0 12px #fb7185;
  animation: ha-blink 1.1s infinite ease-in-out;
}
.ha-pill-badge {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  background: rgba(34, 211, 238, 0.2);
  color: #67e8f9;
}
.ha-pill-badge.alert {
  background: rgba(244, 63, 94, 0.26);
  color: #fda4af;
}

.ha-panel {
  display: grid;
  grid-template-columns: 204px 236px;
  gap: 0;
  width: 440px;
  height: 316px;
  border-radius: 14px;
  border: 1px solid rgba(34, 211, 238, 0.38);
  background: linear-gradient(155deg, rgba(4, 15, 30, 0.84), rgba(6, 20, 38, 0.90));
  box-shadow:
    0 14px 36px rgba(0, 0, 0, 0.62),
    inset 0 0 24px rgba(34, 211, 238, 0.08),
    0 0 22px rgba(34, 211, 238, 0.14);
  backdrop-filter: blur(8px);
  overflow: hidden;
}
.ha-wrap.urgent .ha-panel {
  border-color: rgba(251, 113, 133, 0.56);
  box-shadow:
    0 14px 36px rgba(0, 0, 0, 0.65),
    inset 0 0 26px rgba(251, 113, 133, 0.10),
    0 0 24px rgba(251, 113, 133, 0.22);
}

.ha-stage-box {
  position: relative;
  width: 204px;
  height: 316px;
  background: radial-gradient(ellipse at 50% 84%, rgba(34, 211, 238, 0.18), rgba(2, 10, 22, 0.45) 68%, transparent 100%);
  border-right: 1px solid rgba(56, 189, 248, 0.18);
  overflow: hidden;
}
.ha-wrap.urgent .ha-stage-box {
  background: radial-gradient(ellipse at 50% 84%, rgba(251, 113, 133, 0.22), rgba(18, 6, 14, 0.45) 68%, transparent 100%);
}
.ha-stage-canvas {
  width: 100%;
  height: 100%;
  cursor: grab;
}
.ha-stage-canvas:active {
  cursor: grabbing;
}

.ha-stage-tag {
  position: absolute;
  left: 8px;
  top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(4, 14, 28, 0.80);
  border: 1px solid rgba(56, 189, 248, 0.34);
  color: #bae6fd;
  font-size: 10.5px;
  cursor: pointer;
}
.ha-stage-tag:hover {
  border-color: rgba(103, 232, 249, 0.8);
  background: rgba(8, 36, 62, 0.9);
  color: #f0f9ff;
}
.ha-tag-cycle {
  font-size: 10px;
  opacity: 0.78;
}
.ha-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #22d3ee;
}
.ha-dot.alert {
  background: #fb7185;
  animation: ha-blink 0.9s infinite;
}
.ha-dot.talk {
  background: #34d399;
}
.ha-dot.report {
  background: #fbbf24;
}

.ha-stage-tools {
  position: absolute;
  left: 7px;
  right: 7px;
  bottom: 7px;
  display: flex;
  justify-content: space-between;
  gap: 4px;
}
.ha-mini-tool {
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid rgba(56, 189, 248, 0.35);
  background: rgba(4, 16, 32, 0.82);
  color: #bae6fd;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
}
.ha-mini-tool.active {
  border-color: rgba(34, 211, 238, 0.85);
  background: rgba(14, 116, 144, 0.45);
  color: #f0f9ff;
}
.ha-mini-tool:hover {
  background: rgba(14, 116, 144, 0.6);
  color: #fff;
}

.ha-info-box {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 9px 11px;
  gap: 6px;
  min-width: 0;
}

.ha-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 6px;
  border-bottom: 1px solid rgba(56, 189, 248, 0.16);
  padding-bottom: 5px;
}
.ha-head-l {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ha-kicker {
  font-size: 9.5px;
  letter-spacing: 0.08em;
  color: #38bdf8;
  font-weight: 700;
}
.ha-name {
  font-size: 12.5px;
  color: #f1f5f9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ha-head-r {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.ha-counter {
  font-size: 11px;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}
.ha-icon-btn {
  width: 21px;
  height: 21px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.ha-icon-btn:hover {
  border-color: rgba(56, 189, 248, 0.65);
  color: #fff;
}

.ha-msg-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 8px;
  border-radius: 8px;
  background: rgba(8, 22, 42, 0.78);
  border: 1px solid rgba(56, 189, 248, 0.22);
}
.ha-msg-card.alert {
  background: rgba(44, 12, 24, 0.72);
  border-color: rgba(251, 113, 133, 0.45);
}
.ha-msg-card.warn {
  background: rgba(38, 26, 8, 0.72);
  border-color: rgba(251, 191, 36, 0.38);
}
.ha-msg-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.ha-lvl-tag {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(34, 211, 238, 0.18);
  color: #67e8f9;
}
.ha-lvl-tag.alert {
  background: rgba(244, 63, 94, 0.28);
  color: #fda4af;
}
.ha-lvl-tag.warn {
  background: rgba(245, 158, 11, 0.24);
  color: #fde68a;
}
.ha-msg-time {
  font-size: 10px;
  color: #94a3b8;
}
.ha-msg-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #f8fafc;
  line-height: 1.25;
}
.ha-msg-body {
  margin: 0;
  flex: 1;
  font-size: 11.5px;
  line-height: 1.45;
  color: #cbd5e1;
  overflow-y: auto;
}
.ha-msg-actions {
  display: flex;
  gap: 5px;
  margin-top: 2px;
}
.ha-act-btn {
  flex: 1;
  padding: 4px 7px;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.48);
  background: rgba(14, 116, 144, 0.32);
  color: #e0f7ff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.ha-act-btn:hover {
  background: rgba(14, 116, 144, 0.56);
}
.ha-act-btn.alert {
  border-color: rgba(251, 113, 133, 0.65);
  background: rgba(190, 18, 60, 0.42);
  color: #ffe4e6;
}
.ha-act-btn.warn {
  border-color: rgba(251, 191, 36, 0.58);
  background: rgba(180, 83, 9, 0.38);
  color: #fef3c7;
}
.ha-act-btn.ghost {
  flex: 0 0 auto;
  border-color: rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.65);
  color: #94a3b8;
}

.ha-mood-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}
.ha-mood-btn {
  padding: 3px 0;
  border-radius: 5px;
  border: 1px solid rgba(56, 189, 248, 0.22);
  background: rgba(10, 22, 40, 0.72);
  color: #94a3b8;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
}
.ha-mood-btn.active {
  border-color: rgba(34, 211, 238, 0.75);
  background: rgba(14, 116, 144, 0.38);
  color: #e0f7ff;
}

.ha-footer-ctrl {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ha-select {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  border-radius: 5px;
  border: 1px solid rgba(56, 189, 248, 0.28);
  background: rgba(8, 18, 34, 0.9);
  color: #e2e8f0;
  font-size: 11px;
}
.ha-theme-dots {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.ha-tdot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.25);
  cursor: pointer;
  padding: 0;
}
.ha-tdot.cyan { background: #22d3ee; }
.ha-tdot.gold { background: #f5c45e; }
.ha-tdot.emerald { background: #34d399; }
.ha-tdot.active {
  border-color: #fff;
  box-shadow: 0 0 8px currentColor;
  transform: scale(1.12);
}

@keyframes ha-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
</style>
