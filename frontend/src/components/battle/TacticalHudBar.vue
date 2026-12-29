<template>
  <div v-if="hud.active" class="tactical-hud-root">
    <!-- 敌方战术前摇预警条（含智能战术减速提示） -->
    <div v-if="hud.telegraph" class="telegraph-banner" :class="{ slowmo: hud.slowMoActive }">
      <div class="tele-head">
        <span class="tele-badge">⚠ 敌方战术前摇</span>
        <span class="tele-title">{{ hud.telegraph.fleetName }} 正在蓄力「{{ hud.telegraph.name }}」</span>
        <span class="tele-timer">{{ hud.telegraph.remainSec.toFixed(1) }}s</span>
        <button v-if="hud.slowMoActive" class="tele-skip" @click="dismissSlowMo">恢复常速</button>
      </div>
      <div class="tele-hint">反制：{{ hud.telegraph.counterHint }}</div>
      <div class="tele-bar">
        <div class="tele-fill" :style="{ width: Math.round(hud.telegraph.progress * 100) + '%' }"></div>
      </div>
    </div>

    <!-- 破招 / 战术反馈横幅 -->
    <div v-if="showCallout" class="callout-toast" :style="{ borderColor: hud.lastCallout?.color, color: hud.lastCallout?.color }">
      {{ hud.lastCallout?.text }}
    </div>

    <!-- 底部紧凑旗舰指挥栏 -->
    <div class="tactical-dock">
      <!-- 1-5 手动变阵区 -->
      <div class="dock-group">
        <div class="group-label">
          阵型 [1-5]
          <span v-if="hud.formationLockedSec > 0" class="lock-tag">锁 {{ Math.ceil(hud.formationLockedSec) }}s</span>
        </div>
        <div class="btn-row">
          <button
            v-for="(f, idx) in FORM_LIST"
            :key="f.id"
            class="tac-btn form-btn"
            :class="{ active: hud.formation === f.id, cooling: hud.formationCooldownSec > 0 && hud.formation !== f.id }"
            :title="f.desc"
            @click="onFormation(f.id)"
          >
            <span class="hk">{{ idx + 1 }}</span>
            <span class="lbl">{{ f.short }}</span>
          </button>
        </div>
      </div>

      <div class="dock-sep"></div>

      <!-- Q/W/E/R 高频基础战术令 -->
      <div class="dock-group">
        <div class="group-label">
          战术令 [Q-R]
          <span class="cp-mini">CP {{ Math.floor(cpNow) }}/{{ cpMax }}</span>
        </div>
        <div class="btn-row">
          <button
            v-for="ord in hud.orders"
            :key="ord.id"
            class="tac-btn order-btn"
            :class="{
              active: ord.activeSec > 0,
              disabled: !ord.canCast && ord.activeSec <= 0,
            }"
            :title="`${ord.name}（${ord.cpCost}CP）：${ord.shortDesc}`"
            @click="onOrder(ord.id)"
          >
            <span class="hk">{{ ord.hotkey }}</span>
            <span class="lbl">{{ ord.name }}</span>
            <span v-if="ord.activeSec > 0" class="sub act">{{ ord.activeSec.toFixed(1) }}s</span>
            <span v-else-if="ord.cooldownSec > 0" class="sub cd">{{ Math.ceil(ord.cooldownSec) }}s</span>
            <span v-else class="sub cost">{{ ord.cpCost }}CP</span>
          </button>
        </div>
      </div>

      <div class="dock-sep"></div>

      <!-- T 气势槽与名将大招 -->
      <div class="dock-group ult-group">
        <div class="group-label">
          气势 [T]
          <span class="mom-val">{{ Math.floor(hud.momentum) }}/100</span>
        </div>
        <button
          class="ult-btn"
          :class="{ ready: hud.ultimateReady, active: hud.ultimateActiveSec > 0 }"
          @click="onUltimate"
        >
          <div class="ult-bg" :style="{ width: Math.min(100, hud.momentum) + '%' }"></div>
          <span class="ult-text">
            <template v-if="hud.ultimateActiveSec > 0">★ {{ hud.ultimateName }} ({{ hud.ultimateActiveSec.toFixed(1) }}s)</template>
            <template v-else-if="hud.ultimateReady">★ [T] {{ hud.ultimateName }}</template>
            <template v-else>{{ hud.ultimateName }}</template>
          </span>
        </button>
      </div>

      <div class="dock-sep"></div>

      <!-- 开关区：智能减速 / 参谋自动托管 -->
      <div class="dock-toggles">
        <button
          class="mini-toggle"
          :class="{ on: hud.smartSlowMoEnabled }"
          title="敌方前摇预警时自动 0.25x 战术减速"
          @click="onToggleSlowMo"
        >
          慢镜 {{ hud.smartSlowMoEnabled ? '开' : '关' }}
        </button>
        <button
          class="mini-toggle"
          :class="{ on: hud.autoDelegate }"
          title="交由参谋长全自动接管（收尾/碾压局适用）"
          @click="onToggleAuto"
        >
          托管 {{ hud.autoDelegate ? '开' : '关' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { commandBridge } from '../../services/CommandBridge';
import type { FormationType } from '../../config/formations';
import type { TacticalOrderId } from '../../game/battle/PlayerOrderLock';

const FORM_LIST: Array<{ id: FormationType; short: string; desc: string }> = [
  { id: 'wedge', short: '楔形', desc: '突击破阵，克制横阵' },
  { id: 'line', short: '横阵', desc: '正面火力最大，克制纺锤' },
  { id: 'spindle', short: '纺锤', desc: '高速机动，克制圆阵' },
  { id: 'circle', short: '圆阵', desc: '全向护卫防绕后，克制方阵' },
  { id: 'square', short: '方阵', desc: '铁壁迎击，克制楔形' },
];

const hud = computed(() => commandBridge.tacticalHud);
const cpNow = computed(() => commandBridge.cpState?.currentCP ?? 0);
const cpMax = computed(() => commandBridge.cpState?.maxCP ?? 6);
const showCallout = computed(() => {
  const c = hud.value.lastCallout;
  return !!c && (Date.now() - c.ts < 2800);
});

const onFormation = (f: FormationType) => commandBridge.tacticalHandlers.onFormation?.(f);
const onOrder = (id: TacticalOrderId) => commandBridge.tacticalHandlers.onOrder?.(id);
const onUltimate = () => commandBridge.tacticalHandlers.onUltimate?.();
const onToggleAuto = () => commandBridge.tacticalHandlers.onToggleAuto?.();
const onToggleSlowMo = () => commandBridge.tacticalHandlers.onToggleSlowMo?.();
const dismissSlowMo = () => commandBridge.tacticalHandlers.onDismissSlowMo?.();
</script>

<style scoped>
.tactical-hud-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 42;
}

.telegraph-banner {
  position: fixed;
  top: 66px;
  left: 50%;
  transform: translateX(-50%);
  min-width: 420px;
  max-width: 580px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(248, 113, 113, 0.85);
  border-radius: 6px;
  padding: 8px 14px;
  box-shadow: 0 0 22px rgba(239, 68, 68, 0.35);
  pointer-events: auto;
  color: #f8fafc;
}
.telegraph-banner.slowmo {
  border-color: #38bdf8;
  box-shadow: 0 0 28px rgba(56, 189, 248, 0.45);
}
.tele-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
}
.tele-badge {
  background: #dc2626;
  color: #fff;
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 11px;
}
.tele-timer {
  margin-left: auto;
  color: #fbbf24;
  font-family: monospace;
  font-size: 14px;
}
.tele-skip {
  background: rgba(56, 189, 248, 0.2);
  border: 1px solid #38bdf8;
  color: #e0f2fe;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 3px;
  cursor: pointer;
}
.tele-hint {
  margin-top: 4px;
  font-size: 12px;
  color: #bae6fd;
}
.tele-bar {
  margin-top: 6px;
  height: 4px;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 2px;
  overflow: hidden;
}
.tele-fill {
  height: 100%;
  background: linear-gradient(90deg, #f59e0b, #ef4444);
  transition: width 80ms linear;
}

.callout-toast {
  position: fixed;
  top: 142px;
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 14px;
  background: rgba(15, 23, 42, 0.88);
  border: 1px solid #38bdf8;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.tactical-dock {
  position: fixed;
  bottom: 44px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  background: rgba(10, 15, 28, 0.88);
  border: 1px solid rgba(148, 163, 184, 0.35);
  border-radius: 8px;
  backdrop-filter: blur(6px);
  pointer-events: auto;
  color: #e2e8f0;
}

.dock-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.group-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: #94a3b8;
  letter-spacing: 0.4px;
}
.lock-tag {
  color: #38bdf8;
  font-weight: 600;
}
.cp-mini {
  color: #fbbf24;
  font-weight: 700;
  margin-left: auto;
}
.mom-val {
  color: #f472b6;
  font-weight: 700;
  margin-left: auto;
}
.btn-row {
  display: flex;
  gap: 5px;
}
.tac-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  background: rgba(30, 41, 59, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-radius: 4px;
  color: #e2e8f0;
  font-size: 12px;
  cursor: pointer;
  transition: all 120ms ease;
}
.tac-btn:hover:not(.disabled) {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.16);
}
.tac-btn.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.28);
  color: #fff;
  box-shadow: 0 0 10px rgba(56, 189, 248, 0.35);
}
.tac-btn.disabled,
.tac-btn.cooling {
  opacity: 0.48;
}
.hk {
  font-family: monospace;
  font-size: 10px;
  padding: 1px 4px;
  background: rgba(15, 23, 42, 0.85);
  border-radius: 3px;
  color: #93c5fd;
}
.sub {
  font-size: 10px;
  font-family: monospace;
}
.sub.cost { color: #fbbf24; }
.sub.cd { color: #94a3b8; }
.sub.act { color: #4ade80; font-weight: 700; }

.dock-sep {
  width: 1px;
  height: 36px;
  background: rgba(148, 163, 184, 0.22);
}

.ult-btn {
  position: relative;
  min-width: 150px;
  height: 28px;
  padding: 0 10px;
  background: rgba(30, 41, 59, 0.9);
  border: 1px solid rgba(244, 114, 182, 0.4);
  border-radius: 4px;
  overflow: hidden;
  cursor: pointer;
  color: #f8fafc;
  font-size: 12px;
  font-weight: 700;
}
.ult-btn.ready {
  border-color: #fbbf24;
  box-shadow: 0 0 14px rgba(251, 191, 36, 0.5);
}
.ult-btn.active {
  border-color: #4ade80;
  box-shadow: 0 0 14px rgba(74, 222, 128, 0.45);
}
.ult-bg {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, rgba(236, 72, 153, 0.35), rgba(251, 191, 36, 0.45));
  transition: width 150ms ease;
}
.ult-text {
  position: relative;
  z-index: 1;
}

.dock-toggles {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.mini-toggle {
  padding: 2px 7px;
  font-size: 10px;
  background: rgba(30, 41, 59, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-radius: 3px;
  color: #94a3b8;
  cursor: pointer;
}
.mini-toggle.on {
  border-color: #38bdf8;
  color: #e0f2fe;
  background: rgba(56, 189, 248, 0.22);
}
</style>
