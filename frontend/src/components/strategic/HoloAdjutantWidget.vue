<template>
  <div
    class="ha-wrap"
    :class="[
      faction,
      {
        collapsed,
        orbit: viewMode === 'orbit',
        urgent: currentItem?.level === 'alert',
        mode2d: isShenshen2D,
      },
    ]"
    data-holo-adjutant
  >
    <!-- 收起态：极简全息通讯信标 -->
    <button
      v-if="collapsed"
      type="button"
      class="ha-pill-btn"
      data-holo-expand
      @click="expandWidget"
    >
      <span class="ha-pulse-dot" :class="{ alert: alertCount > 0 }"></span>
      <span class="ha-pill-title">{{ isShenshen2D ? '🐟 深深' : '📡 ' + activeShortName }}</span>
      <span v-if="briefingItems.length > 0" class="ha-pill-badge" :class="{ alert: alertCount > 0 }">
        {{ briefingItems.length }}
      </span>
    </button>

    <!-- 展开态：无边框悬浮角色（左） + 紧凑自适应战情气泡卡（右） -->
    <div v-else class="ha-floating-dock">
      <!-- 左侧：无边框透明悬浮舞台（2D 深深 106段透明WebM / 3D 透明全息投影） -->
      <div
        class="ha-char-stage"
        :class="{ 'is-3d': !isShenshen2D, poking: pokeBounce }"
        @mouseenter="stageHovered = true"
        @mouseleave="stageHovered = false"
      >
        <!-- 2D 深深：双 <video> 无缝淡入切换透明通道 WebM 桌宠 -->
        <div
          v-if="isShenshen2D"
          class="ha-shenshen-box"
          data-holo-shenshen
          title="点击戳戳深深触发随机回应（共 106 段透明动画，自动随战局切换）"
          @click="onPokeShenshen"
        >
          <div class="ha-floor-glow" :class="currentMood"></div>
          <video
            ref="videoRef0"
            class="ha-shenshen-video"
            :class="{ active: activeVideoSlot === 0 }"
            :src="videoSlots[0].src"
            :loop="videoSlots[0].loop"
            autoplay
            muted
            playsinline
            @ended="onVideoEnded(0)"
          ></video>
          <video
            ref="videoRef1"
            class="ha-shenshen-video"
            :class="{ active: activeVideoSlot === 1 }"
            :src="videoSlots[1].src"
            :loop="videoSlots[1].loop"
            autoplay
            muted
            playsinline
            @ended="onVideoEnded(1)"
          ></video>
          <transition name="ha-fade">
            <div v-if="showClipBadge" class="ha-clip-pill" data-holo-clip-badge>
              <span class="ha-dot" :class="currentMood"></span>
              <span>{{ activeShenshenClip.label }}</span>
            </div>
          </transition>
        </div>

        <!-- 3D 全息副官：透明底直浮星海（无黑色方框墙，支持360°拖拽） -->
        <div v-else class="ha-3d-box">
          <div ref="stageRef" class="ha-stage-canvas" data-holo-canvas></div>
          <transition name="ha-fade">
            <button
              v-if="stageHovered"
              type="button"
              class="ha-clip-pill interactive"
              data-holo-cycle-pose
              title="点击切换下一个 3D 动作"
              @click="cyclePose"
            >
              <span class="ha-dot" :class="currentMood"></span>
              <span>{{ moodBadgeText }} ↻</span>
            </button>
          </transition>
        </div>
      </div>

      <!-- 右侧：紧凑自适应战情气泡卡（紧贴内容，零留白废区） -->
      <div class="ha-bubble-col">
        <!-- 向上弹出的轻量设置与动作点播抽屉（平时隐藏，点击 ⚙ 打开） -->
        <transition name="ha-pop">
          <div v-if="settingsOpen" class="ha-drawer" data-holo-drawer>
            <div class="ha-drawer-head">
              <strong>{{ isShenshen2D ? '🐟 深深 · 106段透明动画控台' : '📡 3D 全息副官控台' }}</strong>
              <button type="button" class="ha-icon-btn" @click="settingsOpen = false">✕</button>
            </div>

            <!-- 形象切换：2D 深深 + 所有 3D 全息形象 -->
            <label class="ha-drawer-label">副官形象</label>
            <select
              v-model="selectedAvatarId"
              class="ha-select"
              data-holo-avatar-select
              title="切换 2D 桌宠深深或 3D 全息副官"
            >
              <option value="shenshen_2d">🐟 DeepSeek 桌宠·深深（2D·106动画）</option>
              <option v-for="p in presets" :key="p.id" :value="p.id">✨ {{ p.label }}</option>
            </select>

            <!-- 2D 深深专属：8大分类快捷点播 + 全部106段任选 -->
            <template v-if="isShenshen2D">
              <div class="ha-drawer-label-row">
                <span class="ha-drawer-label">场景动画点播</span>
                <span class="ha-now-playing">播放中：{{ activeShenshenClip.label }}</span>
              </div>
              <div class="ha-cat-grid">
                <button
                  v-for="cat in SHENSHEN_QUICK_CATS"
                  :key="cat.tag"
                  type="button"
                  class="ha-cat-btn"
                  :data-shenshen-cat="cat.tag"
                  @click="triggerShenshenCategory(cat.tag)"
                >
                  {{ cat.label }}
                </button>
              </div>
              <label class="ha-drawer-label">全部 106 段动画直选</label>
              <select
                class="ha-select"
                :value="activeShenshenClip.id"
                data-shenshen-clip-select
                @change="onSelectSpecificClip"
              >
                <option v-for="c in SHENSHEN_CLIPS" :key="c.id" :value="c.id">
                  {{ c.label }}（{{ c.category }}）
                </option>
              </select>
            </template>

            <!-- 3D 全息专属：动作 / 视觉风格 / 景别 / 光谱 -->
            <template v-else>
              <label class="ha-drawer-label">3D 姿态试演</label>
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
              <div class="ha-3d-ctrl-row">
                <button
                  type="button"
                  class="ha-mini-tool"
                  :class="{ active: visualStyle === 'gradual' }"
                  data-holo-style-toggle
                  @click="toggleVisualStyle"
                >
                  {{ visualStyle === 'gradual' ? '渐变皮肤' : '纯全息' }}
                </button>
                <button
                  type="button"
                  class="ha-mini-tool"
                  :class="{ active: camFraming === 'portrait' }"
                  data-holo-framing-toggle
                  @click="toggleFraming"
                >
                  {{ camFraming === 'portrait' ? '全身' : '特写' }}
                </button>
                <button type="button" class="ha-mini-tool" data-holo-rebeam @click="triggerRebeam">⚡ 重投</button>
                <div class="ha-theme-dots" title="全息光谱">
                  <button
                    type="button"
                    class="ha-tdot cyan"
                    :class="{ active: userTheme === 'cyan' }"
                    @click="setTheme('cyan')"
                  ></button>
                  <button
                    type="button"
                    class="ha-tdot gold"
                    :class="{ active: userTheme === 'empire_gold' }"
                    @click="setTheme('empire_gold')"
                  ></button>
                  <button
                    type="button"
                    class="ha-tdot emerald"
                    :class="{ active: userTheme === 'emerald' }"
                    @click="setTheme('emerald')"
                  ></button>
                </div>
              </div>
            </template>
          </div>
        </transition>

        <!-- 主战情气泡卡 -->
        <div class="ha-bubble" :class="currentItem?.level || 'info'">
          <header class="ha-head">
            <div class="ha-head-l">
              <span class="ha-dot" :class="currentMood"></span>
              <strong class="ha-name">{{ activeShortName }}</strong>
              <span class="ha-lvl-tag" :class="currentItem?.level || 'info'">
                {{ currentItem?.tag || '值守' }}
              </span>
            </div>
            <div class="ha-head-r">
              <span class="ha-counter">{{ activeIdx + 1 }}/{{ Math.max(1, briefingItems.length) }}</span>
              <button
                v-if="briefingItems.length > 1"
                type="button"
                class="ha-icon-btn"
                title="下一条通报"
                @click="nextBriefing"
              >
                ›
              </button>
              <button
                type="button"
                class="ha-icon-btn"
                :class="{ active: settingsOpen }"
                title="切换副官形象与动作点播"
                data-holo-settings
                @click="settingsOpen = !settingsOpen"
              >
                ⚙
              </button>
              <button
                type="button"
                class="ha-icon-btn"
                title="收起副官浮窗"
                data-holo-collapse
                @click="collapsed = true"
              >
                ─
              </button>
            </div>
          </header>

          <div class="ha-msg-title">{{ currentItem?.title || '星域通讯链路畅通' }}</div>
          <p class="ha-msg-body" data-holo-message>
            {{ currentItem?.body || '司令官，全军通讯正常，随时待命为您调度情报与政务。' }}
          </p>

          <div v-if="currentItem?.actionLabel || briefingItems.length > 1" class="ha-msg-actions">
            <button
              v-if="currentItem?.actionLabel"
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
              下条
            </button>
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
import {
  SHENSHEN_CLIPS,
  getShenshenClipsByTag,
  getShenshenIdleMain,
  pickRandomShenshenClip,
  type ShenshenClip,
} from '../../game/strategicV2/shenshenCatalog';
import type { V2Faction } from '../../game/tacticalV2/types';

export interface HoloBriefingItem {
  id: string;
  level: 'alert' | 'warn' | 'info';
  tag: string;
  title: string;
  body: string;
  mood: HoloAdjutantMood;
  actionLabel?: string;
  actionType?: 'open_incident' | 'open_hq' | 'open_shipyard' | 'open_operations' | 'focus_node' | 'open_directive' | 'open_encounter';
  actionNodeId?: number;
}

const props = defineProps<{
  faction: V2Faction;
  viewMode: 'galaxy' | 'orbit';
  dateLabel: string;
  treasury?: number;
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

const SHENSHEN_QUICK_CATS: ReadonlyArray<{ tag: string; label: string }> = [
  { tag: 'click', label: '🎲 卖萌互动' },
  { tag: 'report', label: '🫡 礼仪呈报' },
  { tag: 'talk', label: '💭 思考写码' },
  { tag: 'alert', label: '⚠️ 慌张警报' },
  { tag: 'victory', label: '🎉 庆祝跳舞' },
  { tag: 'treasury', label: '💰 国库反应' },
  { tag: 'food', label: '🍰 吃货日常' },
  { tag: 'festival', label: '🏮 节日彩蛋' },
];

const CLIP_LABELS: Record<string, string> = {
  idle: '优雅待命',
  report: '礼貌呈报',
  talk: '温柔简报',
  alert: '关切警报',
};

const presets = listHoloAvatarPresets();
// 默认启用 2D 透明 WebM 桌宠「深深」（106段动画），随时可在 ⚙ 控台切换 3D 全息副官
const selectedAvatarId = ref<string>('shenshen_2d');
const isShenshen2D = computed(() => selectedAvatarId.value === 'shenshen_2d');

const userTheme = ref<HoloColorTheme>('cyan');
const visualStyle = ref<HoloVisualStyle>('gradual');
const camFraming = ref<HoloCameraFraming>('full');
const collapsed = ref(false);
const settingsOpen = ref(false);
const stageHovered = ref(false);
const pokeBounce = ref(false);
const activeIdx = ref(0);
const currentMood = ref<HoloAdjutantMood>('idle');
const activeClipName = ref<string>('idle');
const manualMoodLockUntil = ref(0);

// === 2D 深深双视频槽零闪烁引擎 ===
const idleMainClip = getShenshenIdleMain();
const activeShenshenClip = ref<ShenshenClip>(idleMainClip);
const activeVideoSlot = ref<0 | 1>(0);
const videoSlots = ref<[ { src: string; loop: boolean }, { src: string; loop: boolean } ]>([
  { src: idleMainClip.url, loop: true },
  { src: '', loop: false },
]);
const videoRef0 = ref<HTMLVideoElement | null>(null);
const videoRef1 = ref<HTMLVideoElement | null>(null);
const clipBadgeTimer = ref<number | null>(null);
const clipBadgePulse = ref(false);
let idleVarietyTimer: number | null = null;
let shenshenSwitchToken = 0;

const showClipBadge = computed(() => stageHovered.value || clipBadgePulse.value);

// === 3D 全息实例 ===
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

const activeShortName = computed(() => {
  if (isShenshen2D.value) return '深深';
  if (selectedAvatarId.value === 'deepseek_holo') return '蓝鲸娘';
  if (selectedAvatarId.value === 'frederica_holo') return '菲列特利加';
  return presets.find((p) => p.id === selectedAvatarId.value)?.label ?? '副官';
});

const moodBadgeText = computed(() => {
  return CLIP_LABELS[activeClipName.value] ?? '全息待命';
});

function pulseClipBadge(ms = 3000) {
  clipBadgePulse.value = true;
  if (clipBadgeTimer.value !== null) window.clearTimeout(clipBadgeTimer.value);
  clipBadgeTimer.value = window.setTimeout(() => {
    clipBadgePulse.value = false;
    clipBadgeTimer.value = null;
  }, ms);
}

function clearIdleVarietyTimer() {
  if (idleVarietyTimer !== null) {
    window.clearTimeout(idleVarietyTimer);
    idleVarietyTimer = null;
  }
}

function scheduleNextIdleVariety() {
  clearIdleVarietyTimer();
  if (!isShenshen2D.value || collapsed.value) return;
  const delayMs = 7800 + Math.floor(Math.random() * 5200);
  idleVarietyTimer = window.setTimeout(() => {
    if (!isShenshen2D.value || collapsed.value) return;
    if (performance.now() < manualMoodLockUntil.value) {
      scheduleNextIdleVariety();
      return;
    }
    // 平时待机自动轮播全部 80+ 休闲 / 吃货 / 节日 / 思考趣味动画！
    const ambientTags = ['idle_var', 'idle_var', 'food', 'festival', 'talk', 'move'];
    const pickTag = ambientTags[Math.floor(Math.random() * ambientTags.length)];
    const clip = pickRandomShenshenClip(pickTag, activeShenshenClip.value.id);
    playShenshenClip(clip, { loop: false, announce: false });
  }, delayMs);
}

function playShenshenClip(clip: ShenshenClip, opts: { loop?: boolean; announce?: boolean } = {}) {
  if (!isShenshen2D.value || collapsed.value) return;
  const loop = Boolean(opts.loop);
  activeShenshenClip.value = clip;
  if (opts.announce !== false && clip.id !== idleMainClip.id) {
    pulseClipBadge(3200);
  }
  clearIdleVarietyTimer();

  const curSlot = activeVideoSlot.value;
  const curEl = curSlot === 0 ? videoRef0.value : videoRef1.value;
  // 若同槽位已是目标 URL，直接续播/重头播，避免重加载闪烁
  if (videoSlots.value[curSlot].src === clip.url && curEl) {
    videoSlots.value[curSlot].loop = loop;
    curEl.loop = loop;
    if (!loop) {
      try { curEl.currentTime = 0; } catch { /* ignore */ }
    }
    void curEl.play().catch(() => {});
    if (loop && clip.id === idleMainClip.id) {
      scheduleNextIdleVariety();
    }
    return;
  }

  const nextSlot: 0 | 1 = curSlot === 0 ? 1 : 0;
  const token = ++shenshenSwitchToken;
  videoSlots.value[nextSlot] = { src: clip.url, loop };

  void nextTick(() => {
    const nextEl = nextSlot === 0 ? videoRef0.value : videoRef1.value;
    if (!nextEl || token !== shenshenSwitchToken) return;
    let swapped = false;
    const commitSwap = () => {
      if (swapped || token !== shenshenSwitchToken) return;
      swapped = true;
      nextEl.removeEventListener('canplay', commitSwap);
      nextEl.removeEventListener('loadeddata', commitSwap);
      void nextEl.play().catch(() => {});
      activeVideoSlot.value = nextSlot;
      if (loop && clip.id === idleMainClip.id) {
        scheduleNextIdleVariety();
      }
    };
    nextEl.addEventListener('canplay', commitSwap, { once: true });
    nextEl.addEventListener('loadeddata', commitSwap, { once: true });
    try {
      nextEl.load();
    } catch { /* ignore */ }
    // 兜底：若已命中浏览器缓存或事件迟滞，220ms 后强制切入
    window.setTimeout(commitSwap, 220);
  });
}

function onVideoEnded(slot: 0 | 1) {
  if (slot !== activeVideoSlot.value) return;
  if (videoSlots.value[slot].loop) return;
  // 非循环一次性动作播完后，平滑回到「待机呼吸休闲」并预约下一段随机趣味动画
  playShenshenClip(idleMainClip, { loop: true, announce: false });
}

function playShenshenForMood(mood: HoloAdjutantMood, announce = false) {
  if (!isShenshen2D.value) return;
  if (mood === 'idle') {
    playShenshenClip(idleMainClip, { loop: true, announce: false });
    return;
  }
  const clip = pickRandomShenshenClip(mood, activeShenshenClip.value.id);
  playShenshenClip(clip, { loop: false, announce });
}

function onPokeShenshen() {
  if (!isShenshen2D.value) return;
  pokeBounce.value = false;
  void nextTick(() => {
    pokeBounce.value = true;
    window.setTimeout(() => { pokeBounce.value = false; }, 320);
  });
  manualMoodLockUntil.value = performance.now() + 7000;
  // 点击互动池：5段原生点击回应 + 招牌特效（蓝鲸现世/鲸鱼吐泡泡/吃Token/变鸽子）
  const clickPool = [
    ...getShenshenClipsByTag('click'),
    ...SHENSHEN_CLIPS.filter((c) => /蓝鲸现世|鲸鱼吐泡泡|吃Token|变鸽子|开心跃动|雀跃庆祝/.test(c.label)),
  ];
  const filtered = clickPool.filter((c) => c.id !== activeShenshenClip.value.id);
  const src = filtered.length > 0 ? filtered : clickPool;
  const pick = src[Math.floor(Math.random() * src.length)] ?? pickRandomShenshenClip('click');
  playShenshenClip(pick, { loop: false, announce: true });
}

function triggerShenshenCategory(tag: string) {
  manualMoodLockUntil.value = performance.now() + 8000;
  if (tag === 'treasury') {
    const t = props.treasury ?? 10000;
    const subTag = t < 5000 ? 'treasury_poor' : 'treasury_rich';
    playShenshenClip(pickRandomShenshenClip(subTag, activeShenshenClip.value.id), { loop: false, announce: true });
    return;
  }
  playShenshenClip(pickRandomShenshenClip(tag, activeShenshenClip.value.id), { loop: false, announce: true });
}

function onSelectSpecificClip(ev: Event) {
  const id = (ev.target as HTMLSelectElement).value;
  const clip = SHENSHEN_CLIPS.find((c) => c.id === id);
  if (!clip) return;
  manualMoodLockUntil.value = performance.now() + 10000;
  playShenshenClip(clip, { loop: clip.id === idleMainClip.id, announce: true });
}

// === 3D 全息副官控制 ===
function mountHolo3D() {
  if (isShenshen2D.value || !stageRef.value || holo3D) return;
  holo3D = new HologramAdjutant3D(stageRef.value, userTheme.value);
  holo3D.setOnClipChange((clip) => {
    activeClipName.value = clip;
  });
  holo3D.setVisualStyle(visualStyle.value);
  holo3D.setCameraFraming(camFraming.value);
  const preset = presets.find((p) => p.id === selectedAvatarId.value) ?? presets[0];
  if (preset) {
    void holo3D.loadAvatar(preset);
  }
  holo3D.playMood(currentMood.value, true);
}

function disposeHolo3D() {
  holo3D?.dispose();
  holo3D = null;
}

function toggleVisualStyle() {
  visualStyle.value = visualStyle.value === 'gradual' ? 'pure_holo' : 'gradual';
  holo3D?.setVisualStyle(visualStyle.value);
}

function toggleFraming() {
  camFraming.value = camFraming.value === 'full' ? 'portrait' : 'full';
  holo3D?.setCameraFraming(camFraming.value);
}

async function expandWidget() {
  collapsed.value = false;
  await nextTick();
  if (isShenshen2D.value) {
    playShenshenClip(idleMainClip, { loop: true, announce: false });
  } else {
    mountHolo3D();
    holo3D?.triggerBeamIn();
  }
}

function triggerRebeam() {
  holo3D?.triggerBeamIn();
}

function selectMood(m: HoloAdjutantMood) {
  currentMood.value = m;
  manualMoodLockUntil.value = performance.now() + 9000;
  if (isShenshen2D.value) {
    playShenshenForMood(m, true);
  } else {
    holo3D?.playMood(m);
    if (holo3D) activeClipName.value = holo3D.getActiveClipName();
  }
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
    if (isShenshen2D.value) {
      playShenshenForMood(item.mood, true);
    } else {
      holo3D?.playMood(item.mood);
    }
  }
}

function runItemAction(item: HoloBriefingItem) {
  emit('action', item);
}

// 切换 2D 深深 <-> 3D 全息副官
watch(selectedAvatarId, async (id) => {
  if (id === 'shenshen_2d') {
    disposeHolo3D();
    await nextTick();
    playShenshenClip(pickRandomShenshenClip('greet'), { loop: false, announce: true });
    return;
  }
  clearIdleVarietyTimer();
  await nextTick();
  const preset = presets.find((p) => p.id === id);
  if (!holo3D) {
    mountHolo3D();
  } else if (preset) {
    void holo3D.loadAvatar(preset);
  }
});

watch(collapsed, (isCollapsed) => {
  if (isCollapsed) {
    settingsOpen.value = false;
    clearIdleVarietyTimer();
    disposeHolo3D();
  }
});

// 监听即时战讯 / 指令回执
watch(
  () => props.liveDispatchSeq,
  () => {
    const txt = (props.liveDispatchText || '').trim();
    if (!txt) return;
    const isUrgent = /敌|交战|警报|拦截|危机|爆发|急报|失利/.test(txt);
    const isVictory = /胜利|大捷|晋升|竣工|完成|整编|圆满|攻克|击退|达成/.test(txt);
    liveNotice.value = {
      id: `live_${props.liveDispatchSeq}`,
      level: isUrgent ? 'alert' : 'info',
      tag: isUrgent ? '实时战讯' : (isVictory ? '捷报喜讯' : '副官回执'),
      title: isUrgent ? '前线紧急通联' : (isVictory ? '捷报回传！' : '司令部执行回执'),
      body: txt,
      mood: isUrgent ? 'alert' : 'report',
    };
    activeIdx.value = 0;
    currentMood.value = liveNotice.value.mood;
    if (isShenshen2D.value) {
      const targetTag = isUrgent ? 'alert' : (isVictory ? 'victory' : 'report');
      playShenshenClip(pickRandomShenshenClip(targetTag, activeShenshenClip.value.id), { loop: false, announce: true });
    } else {
      holo3D?.playMood(liveNotice.value.mood);
      holo3D?.triggerBeamIn();
    }
  },
);

// 监听国库变化 -> 深深自动演「钱袋满溢 / 数金皱眉 / 袋空如洗」
const lastTreasury = ref<number | undefined>(props.treasury);
watch(
  () => props.treasury,
  (val) => {
    if (val === undefined) return;
    const prev = lastTreasury.value;
    lastTreasury.value = val;
    if (!isShenshen2D.value || collapsed.value || prev === undefined) return;
    const delta = val - prev;
    if (delta >= 500) {
      playShenshenClip(pickRandomShenshenClip('treasury_rich', activeShenshenClip.value.id), { loop: false, announce: true });
    } else if (delta <= -500 || (val < 4000 && prev >= 4000)) {
      playShenshenClip(pickRandomShenshenClip('treasury_poor', activeShenshenClip.value.id), { loop: false, announce: true });
    }
  },
);

// 监听当前主战报变更
watch(
  () => currentItem.value?.id,
  () => {
    if (performance.now() < manualMoodLockUntil.value) return;
    const item = currentItem.value;
    if (!item) return;
    currentMood.value = item.mood;
    if (isShenshen2D.value) {
      playShenshenForMood(item.mood, false);
    } else if (holo3D) {
      holo3D.playMood(item.mood);
    }
  },
);

onMounted(() => {
  if (collapsed.value) return;
  if (isShenshen2D.value) {
    // 初登场由深深元气挥手或对应战情开场，然后平滑衔接待机与随机动画轮播
    const initMood = currentItem.value?.mood ?? 'idle';
    currentMood.value = initMood;
    if (initMood === 'alert') {
      playShenshenClip(pickRandomShenshenClip('alert'), { loop: false, announce: true });
    } else {
      playShenshenClip(pickRandomShenshenClip('greet'), { loop: false, announce: true });
    }
  } else {
    mountHolo3D();
  }
});

onUnmounted(() => {
  clearIdleVarietyTimer();
  if (clipBadgeTimer.value !== null) window.clearTimeout(clipBadgeTimer.value);
  disposeHolo3D();
});
</script>

<style scoped>
.ha-wrap {
  position: fixed;
  left: calc(clamp(310px, 22vw, 368px) + 26px);
  bottom: 64px;
  z-index: 34;
  pointer-events: none;
  transition: left 0.22s ease, bottom 0.22s ease;
}
.ha-wrap.orbit {
  left: 16px;
  bottom: 52px;
}

.ha-pill-btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgba(56, 189, 248, 0.5);
  background: rgba(6, 18, 36, 0.88);
  color: #e0f7ff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55), 0 0 14px rgba(34, 211, 238, 0.2);
  backdrop-filter: blur(8px);
}
.ha-pill-btn:hover {
  border-color: rgba(103, 232, 249, 0.9);
}
.ha-pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #22d3ee;
  box-shadow: 0 0 8px #22d3ee;
}
.ha-pulse-dot.alert {
  background: #fb7185;
  box-shadow: 0 0 10px #fb7185;
  animation: ha-blink 1.1s infinite ease-in-out;
}
.ha-pill-badge {
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  background: rgba(34, 211, 238, 0.22);
  color: #67e8f9;
}
.ha-pill-badge.alert {
  background: rgba(244, 63, 94, 0.28);
  color: #fda4af;
}

/* 无边框悬浮组合：左侧透明角色直浮星海，右侧紧致自适应战情气泡 */
.ha-floating-dock {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  pointer-events: none;
}

.ha-char-stage {
  position: relative;
  width: 152px;
  height: 184px;
  flex-shrink: 0;
  pointer-events: auto;
  transition: transform 0.24s cubic-bezier(0.22, 1.4, 0.36, 1);
}
.ha-char-stage.is-3d {
  width: 158px;
  height: 204px;
}
.ha-char-stage.poking {
  transform: scale(1.06) translateY(-4px);
}

/* 2D 深深透明舞台（无实心黑盒，仅脚下柔和微光垫） */
.ha-shenshen-box {
  position: relative;
  width: 100%;
  height: 100%;
  cursor: pointer;
  overflow: visible;
}
.ha-floor-glow {
  position: absolute;
  left: 50%;
  bottom: 4px;
  transform: translateX(-50%);
  width: 114px;
  height: 22px;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(56, 189, 248, 0.34) 0%, rgba(34, 211, 238, 0.12) 48%, transparent 74%);
  pointer-events: none;
  filter: blur(1px);
}
.ha-floor-glow.alert {
  background: radial-gradient(ellipse at center, rgba(251, 113, 133, 0.42) 0%, rgba(244, 63, 94, 0.14) 50%, transparent 74%);
}
.ha-floor-glow.report {
  background: radial-gradient(ellipse at center, rgba(251, 191, 36, 0.34) 0%, rgba(245, 158, 11, 0.12) 50%, transparent 74%);
}

.ha-shenshen-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 52%;
  transform: scale(1.22);
  transform-origin: 50% 62%;
  opacity: 0;
  transition: opacity 0.16s ease;
  pointer-events: none;
  filter: drop-shadow(0 6px 14px rgba(2, 12, 28, 0.62));
}
.ha-shenshen-video.active {
  opacity: 1;
}

/* 3D 透明直浮画布 */
.ha-3d-box {
  position: relative;
  width: 100%;
  height: 100%;
}
.ha-stage-canvas {
  width: 100%;
  height: 100%;
  cursor: grab;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.45));
}
.ha-stage-canvas:active {
  cursor: grabbing;
}

.ha-clip-pill {
  position: absolute;
  left: 50%;
  top: 2px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(5, 16, 34, 0.84);
  border: 1px solid rgba(56, 189, 248, 0.42);
  color: #e0f7ff;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
}
.ha-clip-pill.interactive {
  pointer-events: auto;
  cursor: pointer;
}
.ha-clip-pill.interactive:hover {
  border-color: rgba(103, 232, 249, 0.88);
  background: rgba(10, 38, 66, 0.92);
}

.ha-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #22d3ee;
  flex-shrink: 0;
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

/* 右侧紧致战情气泡列 */
.ha-bubble-col {
  position: relative;
  width: 242px;
  pointer-events: auto;
}

.ha-bubble {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px 9px;
  border-radius: 12px;
  border: 1px solid rgba(56, 189, 248, 0.36);
  background: linear-gradient(155deg, rgba(6, 18, 36, 0.86), rgba(8, 22, 44, 0.90));
  box-shadow:
    0 10px 28px rgba(0, 0, 0, 0.56),
    inset 0 0 18px rgba(34, 211, 238, 0.06);
  backdrop-filter: blur(8px);
}
.ha-bubble.alert {
  border-color: rgba(251, 113, 133, 0.54);
  background: linear-gradient(155deg, rgba(32, 10, 22, 0.86), rgba(14, 16, 32, 0.90));
  box-shadow:
    0 10px 28px rgba(0, 0, 0, 0.6),
    inset 0 0 18px rgba(251, 113, 133, 0.09);
}
.ha-bubble.warn {
  border-color: rgba(251, 191, 36, 0.42);
}

.ha-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  padding-bottom: 4px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}
.ha-head-l {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.ha-name {
  font-size: 11.5px;
  color: #f1f5f9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ha-lvl-tag {
  font-size: 9.5px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(34, 211, 238, 0.18);
  color: #67e8f9;
  flex-shrink: 0;
}
.ha-lvl-tag.alert {
  background: rgba(244, 63, 94, 0.28);
  color: #fda4af;
}
.ha-lvl-tag.warn {
  background: rgba(245, 158, 11, 0.24);
  color: #fde68a;
}

.ha-head-r {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}
.ha-counter {
  font-size: 10px;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
  margin-right: 1px;
}
.ha-icon-btn {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}
.ha-icon-btn:hover,
.ha-icon-btn.active {
  border-color: rgba(56, 189, 248, 0.7);
  background: rgba(14, 116, 144, 0.36);
  color: #fff;
}

.ha-msg-title {
  font-size: 12px;
  font-weight: 700;
  color: #f8fafc;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ha-msg-body {
  margin: 0;
  font-size: 11px;
  line-height: 1.44;
  color: #cbd5e1;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ha-msg-actions {
  display: flex;
  gap: 5px;
  margin-top: 2px;
}
.ha-act-btn {
  flex: 1;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.48);
  background: rgba(14, 116, 144, 0.34);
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
  background: rgba(190, 18, 60, 0.44);
  color: #ffe4e6;
}
.ha-act-btn.warn {
  border-color: rgba(251, 191, 36, 0.58);
  background: rgba(180, 83, 9, 0.40);
  color: #fef3c7;
}
.ha-act-btn.ghost {
  flex: 0 0 auto;
  border-color: rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.65);
  color: #94a3b8;
}

/* 向上弹出的轻量设置与动作点播抽屉 */
.ha-drawer {
  position: absolute;
  bottom: calc(100% + 8px);
  right: 0;
  width: 268px;
  padding: 10px 11px;
  border-radius: 12px;
  border: 1px solid rgba(56, 189, 248, 0.48);
  background: rgba(6, 16, 34, 0.95);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.72), 0 0 20px rgba(34, 211, 238, 0.16);
  backdrop-filter: blur(10px);
  display: flex;
  flex-direction: column;
  gap: 7px;
  z-index: 40;
}
.ha-drawer-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  color: #e0f7ff;
  padding-bottom: 5px;
  border-bottom: 1px solid rgba(56, 189, 248, 0.2);
}
.ha-drawer-label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.ha-drawer-label {
  font-size: 10.5px;
  color: #94a3b8;
  font-weight: 600;
}
.ha-now-playing {
  font-size: 10.5px;
  color: #67e8f9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ha-select {
  width: 100%;
  padding: 5px 7px;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.34);
  background: rgba(8, 20, 38, 0.94);
  color: #f1f5f9;
  font-size: 11.5px;
}

.ha-cat-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
}
.ha-cat-btn {
  padding: 5px 6px;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.26);
  background: rgba(12, 28, 52, 0.78);
  color: #e2e8f0;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.ha-cat-btn:hover {
  border-color: rgba(56, 189, 248, 0.78);
  background: rgba(14, 116, 144, 0.38);
  color: #fff;
}

.ha-mood-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}
.ha-mood-btn {
  padding: 4px 0;
  border-radius: 5px;
  border: 1px solid rgba(56, 189, 248, 0.24);
  background: rgba(10, 22, 40, 0.78);
  color: #94a3b8;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.ha-mood-btn.active {
  border-color: rgba(34, 211, 238, 0.8);
  background: rgba(14, 116, 144, 0.42);
  color: #e0f7ff;
}

.ha-3d-ctrl-row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.ha-mini-tool {
  padding: 4px 7px;
  border-radius: 5px;
  border: 1px solid rgba(56, 189, 248, 0.34);
  background: rgba(8, 22, 42, 0.85);
  color: #bae6fd;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
}
.ha-mini-tool.active {
  border-color: rgba(34, 211, 238, 0.85);
  background: rgba(14, 116, 144, 0.48);
  color: #f0f9ff;
}
.ha-theme-dots {
  display: flex;
  gap: 4px;
  margin-left: auto;
}
.ha-tdot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.28);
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

.ha-fade-enter-active, .ha-fade-leave-active { transition: opacity 0.2s ease; }
.ha-fade-enter-from, .ha-fade-leave-to { opacity: 0; }
.ha-pop-enter-active, .ha-pop-leave-active { transition: opacity 0.16s ease, transform 0.16s ease; }
.ha-pop-enter-from, .ha-pop-leave-to { opacity: 0; transform: translateY(6px); }

@keyframes ha-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
</style>
