<template>
  <div class="v2sk-root">
    <div class="v2sk-header">
      <button class="v2sk-btn" @click="goBack">← 返回标题</button>
      <div class="v2sk-title-wrap">
        <div class="v2sk-title">快速会战 · 3D 舰队作战编成</div>
        <div class="v2sk-sub">真实银英 186 名提督 · 28 维标签个性 AI · 专属 3D 旗舰模型 · 精准实舰战损结算</div>
      </div>
      <div class="v2sk-presets">
        <span class="v2sk-preset-lbl">经典预设：</span>
        <button class="v2sk-btn mini" @click="applyPreset('astarte')">亚斯提会战</button>
        <button class="v2sk-btn mini warn" @click="applyPreset('iserlohn')">伊谢尔伦攻略战</button>
        <button class="v2sk-btn mini cyan" @click="applyPreset('artemis')">海尼森·女神的首饰</button>
        <button class="v2sk-btn mini cyan" @click="applyPreset('vermilion')">巴米利恩(同盟)</button>
        <button class="v2sk-btn mini" @click="applyPreset('ensign')">尉官边境巡逻</button>
        <button class="v2sk-btn mini warn" @click="showShipGallery = true">⬡ 3D 模型巡览</button>
      </div>
    </div>

    <div class="v2sk-body">
      <!-- 左侧：战场与编制全局配置 -->
      <aside class="v2sk-config-col">
        <div class="v2sk-card">
          <div class="v2sk-card-title">01 · 我方阵营</div>
          <div class="v2sk-seg">
            <button
              class="v2sk-seg-btn"
              :class="{ active: playerFaction === 'empire', gold: playerFaction === 'empire' }"
              @click="switchPlayerFaction('empire')"
            >
              银河帝国军
            </button>
            <button
              class="v2sk-seg-btn"
              :class="{ active: playerFaction === 'alliance', cyan: playerFaction === 'alliance' }"
              @click="switchPlayerFaction('alliance')"
            >
              自由行星同盟
            </button>
          </div>
        </div>

        <div class="v2sk-card">
          <div class="v2sk-card-title">02 · 作战宙域</div>
          <div class="v2sk-map-list">
            <button
              v-for="m in MAP_PRESETS"
              :key="m.id"
              class="v2sk-map-btn"
              :class="{ active: mapId === m.id }"
              @click="mapId = m.id"
            >
              <b>{{ m.name }}</b>
              <small>{{ m.desc }}</small>
            </button>
          </div>
          <label class="v2sk-toggle-row">
            <input type="checkbox" v-model="fogOfWarEnabled" />
            <span>启用太空战争迷雾与侦察探测</span>
          </label>
        </div>

        <div class="v2sk-card">
          <div class="v2sk-card-title">03 · 舰队军衔编制</div>
          <div class="v2sk-scale-list">
            <button
              v-for="sc in SCALE_OPTIONS"
              :key="sc.id"
              class="v2sk-scale-btn"
              :class="{ active: rankScale === sc.id }"
              @click="rankScale = sc.id"
            >
              <b>{{ sc.label }}</b>
              <small>{{ sc.desc }}</small>
            </button>
          </div>
        </div>

        <button class="v2sk-launch-btn" :disabled="playerIds.length === 0 || enemyIds.length === 0" @click="launchBattle">
          ★ 授权全舰队跃迁 · 进入 3D 决战
        </button>
      </aside>

      <!-- 中央：双军出战席位（最多 3v3） -->
      <section class="v2sk-sides-col">
        <!-- 我方舰队群 -->
        <div class="v2sk-side-box" :class="playerFaction">
          <div class="v2sk-side-head">
            <span>我方出战序列（{{ playerFaction === 'empire' ? '银河帝国' : '自由行星同盟' }} · {{ playerIds.length }}/3）</span>
            <button class="v2sk-btn mini" @click="randomizeSide('player')">随机编成</button>
          </div>
          <div class="v2sk-slot-list">
            <div
              v-for="idx in 3"
              :key="'p-' + idx"
              class="v2sk-slot"
              :class="{
                selected: pickerTarget.side === 'player' && pickerTarget.slot === idx - 1,
                empty: playerIds[idx - 1] === undefined,
              }"
              @click="selectSlot('player', idx - 1)"
            >
              <template v-if="playerProfiles[idx - 1]">
                <img :src="getPortrait(playerProfiles[idx - 1]!.imageId)" class="v2sk-avatar" alt="" />
                <div class="v2sk-slot-info">
                  <div class="v2sk-slot-top">
                    <b>{{ playerProfiles[idx - 1]!.name }}</b>
                    <span class="v2sk-rank">{{ playerProfiles[idx - 1]!.rankName }}</span>
                    <span v-if="idx === 1" class="v2sk-badge main">玩家亲控</span>
                    <span v-else class="v2sk-badge ally">AI友军翼</span>
                    <span v-if="hasExclusiveFlagship(playerProfiles[idx - 1]!)" class="v2sk-badge flag">
                      ★{{ playerProfiles[idx - 1]!.flagshipName }}
                    </span>
                  </div>
                  <div class="v2sk-slot-stats">
                    <span>统{{ playerProfiles[idx - 1]!.stats.command }}</span>
                    <span>攻{{ playerProfiles[idx - 1]!.stats.attack }}</span>
                    <span>防{{ playerProfiles[idx - 1]!.stats.defense }}</span>
                    <span>机{{ playerProfiles[idx - 1]!.stats.mobility }}</span>
                    <span>情{{ playerProfiles[idx - 1]!.stats.intelligence }}</span>
                    <span>营{{ playerProfiles[idx - 1]!.stats.operations }}</span>
                  </div>
                  <div class="v2sk-slot-meta">
                    <span>{{ tacticalSummary(playerProfiles[idx - 1]!) }}</span>
                    <span>· {{ compPreview(playerProfiles[idx - 1]!) }}</span>
                  </div>
                </div>
                <button v-if="playerIds.length > 1" class="v2sk-rm" @click.stop="removeSlot('player', idx - 1)">×</button>
              </template>
              <div v-else class="v2sk-empty">+ 点击指派我方分舰队提督</div>
            </div>
          </div>
        </div>

        <!-- 敌方舰队群 -->
        <div class="v2sk-side-box" :class="enemyFaction">
          <div class="v2sk-side-head">
            <span>敌方参战序列（{{ enemyFaction === 'empire' ? '银河帝国' : '自由行星同盟' }} · {{ enemyIds.length }}/3）</span>
            <button class="v2sk-btn mini" @click="randomizeSide('enemy')">随机对手</button>
          </div>
          <div class="v2sk-slot-list">
            <div
              v-for="idx in 3"
              :key="'e-' + idx"
              class="v2sk-slot"
              :class="{
                selected: pickerTarget.side === 'enemy' && pickerTarget.slot === idx - 1,
                empty: enemyIds[idx - 1] === undefined,
              }"
              @click="selectSlot('enemy', idx - 1)"
            >
              <template v-if="enemyProfiles[idx - 1]">
                <img :src="getPortrait(enemyProfiles[idx - 1]!.imageId)" class="v2sk-avatar" alt="" />
                <div class="v2sk-slot-info">
                  <div class="v2sk-slot-top">
                    <b>{{ enemyProfiles[idx - 1]!.name }}</b>
                    <span class="v2sk-rank">{{ enemyProfiles[idx - 1]!.rankName }}</span>
                    <span v-if="idx === 1" class="v2sk-badge enemy">敌方主帅</span>
                    <span v-if="hasExclusiveFlagship(enemyProfiles[idx - 1]!)" class="v2sk-badge flag">
                      ★{{ enemyProfiles[idx - 1]!.flagshipName }}
                    </span>
                  </div>
                  <div class="v2sk-slot-stats">
                    <span>统{{ enemyProfiles[idx - 1]!.stats.command }}</span>
                    <span>攻{{ enemyProfiles[idx - 1]!.stats.attack }}</span>
                    <span>防{{ enemyProfiles[idx - 1]!.stats.defense }}</span>
                    <span>机{{ enemyProfiles[idx - 1]!.stats.mobility }}</span>
                    <span>情{{ enemyProfiles[idx - 1]!.stats.intelligence }}</span>
                    <span>营{{ enemyProfiles[idx - 1]!.stats.operations }}</span>
                  </div>
                  <div class="v2sk-slot-meta">
                    <span>{{ tacticalSummary(enemyProfiles[idx - 1]!) }}</span>
                    <span>· {{ compPreview(enemyProfiles[idx - 1]!) }}</span>
                  </div>
                </div>
                <button v-if="enemyIds.length > 1" class="v2sk-rm" @click.stop="removeSlot('enemy', idx - 1)">×</button>
              </template>
              <div v-else class="v2sk-empty">+ 点击指派敌方分舰队提督</div>
            </div>
          </div>
        </div>
      </section>

      <!-- 右侧：186 名真实银英提督名录检索与点将台 -->
      <aside class="v2sk-roster-col">
        <div class="v2sk-roster-head">
          <div class="v2sk-card-title">
            点将台 · 当前指派：{{ pickerTarget.side === 'player' ? '我方' : '敌方' }}第 {{ pickerTarget.slot + 1 }} 舰队
          </div>
          <div class="v2sk-roster-filters">
            <input v-model="searchQuery" class="v2sk-input" placeholder="搜索提督姓名/旗舰…" />
            <label class="v2sk-mini-chk">
              <input type="checkbox" v-model="onlyFlagship" /> 专属旗舰
            </label>
          </div>
        </div>
        <div class="v2sk-roster-list">
          <div
            v-for="adm in filteredRoster"
            :key="adm.id"
            class="v2sk-adm-row"
            :class="{ assigned: isAssigned(adm.id) }"
            @click="assignAdmiral(adm.id)"
          >
            <img :src="getPortrait(adm.imageId)" class="v2sk-row-avatar" alt="" />
            <div class="v2sk-row-main">
              <div class="v2sk-row-top">
                <b>{{ adm.name }}</b>
                <span class="v2sk-rank">{{ adm.rankName }}</span>
                <span v-if="hasExclusiveFlagship(adm)" class="v2sk-flag-dot" :title="'专属3D模型：' + adm.flagshipName">★{{ adm.flagshipName }}</span>
                <span v-else-if="adm.flagshipName" class="v2sk-flag-plain">{{ adm.flagshipName }}</span>
              </div>
              <div class="v2sk-row-sub">
                <span>统{{ adm.stats.command }} 攻{{ adm.stats.attack }} 防{{ adm.stats.defense }} 机{{ adm.stats.mobility }}</span>
                <span class="v2sk-row-style">{{ deriveAdmiralTacticalProfile(adm).styleSummary }}</span>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <ShipGalleryOverlay v-if="showShipGallery" @close="showShipGallery = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { admiralsData } from '../../config/admiralsData';
import { FLAGSHIP_MODEL_ALIAS } from '../../game/three/shipModels';
import { V2_MAP_PRESETS, type V2MapId } from '../../game/tacticalV2/mapsV2';
import { V2_FORMATION_META } from '../../game/tacticalV2/formations';
import { deriveAdmiralTacticalProfile, type AdmiralProfile } from '../../game/brainV2';
import {
  buildLoreCompositionForAdmiral,
  buildSkirmishPayload,
  findAdmiralProfileById,
  findAdmiralProfileByName,
  setActiveBattlePayload,
  toAdmiralProfile,
  totalLoreShipsOf,
} from '../../game/tacticalV2/battleBridgeV2';
import type { V2Faction, V2RankScaleId } from '../../game/tacticalV2/types';
import { useGameStore, getPortrait } from '../../store/gameStore';
import ShipGalleryOverlay from './ShipGalleryOverlay.vue';

const store = useGameStore() as any;
const showShipGallery = ref(false);

const MAP_PRESETS = V2_MAP_PRESETS;
const SCALE_OPTIONS: Array<{ id: V2RankScaleId | 'ensign'; label: string; desc: string }> = [
  { id: 'ensign', label: '尉官巡逻分队', desc: '约 800 艘轻型编队 · 42 实绘舰/队（巡洋/驱逐实战）' },
  { id: 'commodore', label: '准将半编', desc: '6,000 艘半支舰队 · 第13舰队起步规格' },
  { id: 'rear_admiral', label: '少将主力', desc: '10,000 艘主力分舰队 · 均衡大规模会战' },
  { id: 'vice_admiral', label: '中将全编', desc: '12,000 艘标准宇宙舰队 · 经典银英决战' },
  { id: 'admiral', label: '上将特大', desc: '15,000 艘满编集团军 · 宏大立体舰海' },
];

const playerFaction = ref<V2Faction>('empire');
const enemyFaction = computed<V2Faction>(() => (playerFaction.value === 'empire' ? 'alliance' : 'empire'));
const mapId = ref<V2MapId>('random_sector');
const fogOfWarEnabled = ref(true);
const rankScale = ref<V2RankScaleId | 'ensign'>('rear_admiral');
const sectorName = ref('自由星域会战');

const idOf = (name: string, fallback: number) => findAdmiralProfileByName(name)?.id ?? fallback;

const playerIds = ref<number[]>([
  idOf('莱因哈特', 0),
  idOf('米达麦亚', 1),
  idOf('罗严塔尔', 4),
]);
const enemyIds = ref<number[]>([
  idOf('杨威利', 100),
  idOf('亚典波罗', 101),
  idOf('比克古', 102),
]);

const pickerTarget = ref<{ side: 'player' | 'enemy'; slot: number }>({ side: 'player', slot: 0 });
const searchQuery = ref('');
const onlyFlagship = ref(false);

const allProfiles: AdmiralProfile[] = admiralsData.map(toAdmiralProfile);

const playerProfiles = computed(() => playerIds.value.map((id) => findAdmiralProfileById(id)));
const enemyProfiles = computed(() => enemyIds.value.map((id) => findAdmiralProfileById(id)));

const filteredRoster = computed(() => {
  const targetFaction = pickerTarget.value.side === 'player' ? playerFaction.value : enemyFaction.value;
  const q = searchQuery.value.trim().toLowerCase();
  return allProfiles
    .filter((a) => a.faction === targetFaction)
    .filter((a) => !onlyFlagship.value || hasExclusiveFlagship(a))
    .filter((a) => !q || a.name.toLowerCase().includes(q) || (a.flagshipName || '').toLowerCase().includes(q))
    .sort((a, b) => {
      const fa = hasExclusiveFlagship(a) ? 1 : 0;
      const fb = hasExclusiveFlagship(b) ? 1 : 0;
      if (fb !== fa) return fb - fa;
      return (b.stats.command + b.stats.attack + b.stats.tactics * 0.01) - (a.stats.command + a.stats.attack + a.stats.tactics * 0.01);
    });
});

function hasExclusiveFlagship(adm: AdmiralProfile): boolean {
  return Boolean(adm.flagshipName && FLAGSHIP_MODEL_ALIAS[adm.flagshipName]);
}

function isAssigned(id: number): boolean {
  return playerIds.value.includes(id) || enemyIds.value.includes(id);
}

function selectSlot(side: 'player' | 'enemy', slot: number): void {
  pickerTarget.value = { side, slot };
}

function assignAdmiral(id: number): void {
  const list = pickerTarget.value.side === 'player' ? playerIds : enemyIds;
  const arr = [...list.value];
  const existIdx = arr.indexOf(id);
  if (existIdx >= 0 && existIdx !== pickerTarget.value.slot) {
    // 交换位置
    const old = arr[pickerTarget.value.slot];
    arr[pickerTarget.value.slot] = id;
    if (old !== undefined) arr[existIdx] = old;
    else arr.splice(existIdx, 1);
  } else {
    arr[pickerTarget.value.slot] = id;
  }
  list.value = arr.filter((x) => x !== undefined).slice(0, 3);
}

function removeSlot(side: 'player' | 'enemy', slot: number): void {
  const list = side === 'player' ? playerIds : enemyIds;
  if (list.value.length <= 1) return;
  const arr = [...list.value];
  arr.splice(slot, 1);
  list.value = arr;
}

function switchPlayerFaction(fac: V2Faction): void {
  if (playerFaction.value === fac) return;
  const oldP = [...playerIds.value];
  const oldE = [...enemyIds.value];
  playerFaction.value = fac;
  playerIds.value = oldE;
  enemyIds.value = oldP;
}

function randomizeSide(side: 'player' | 'enemy'): void {
  const fac = side === 'player' ? playerFaction.value : enemyFaction.value;
  const pool = allProfiles.filter((a) => a.faction === fac && a.stats.command >= 55);
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 3).map((a) => a.id);
  if (side === 'player') playerIds.value = shuffled;
  else enemyIds.value = shuffled;
}

function applyPreset(key: 'astarte' | 'iserlohn' | 'artemis' | 'vermilion' | 'ensign'): void {
  if (key === 'astarte') {
    playerFaction.value = 'empire';
    mapId.value = 'random_sector';
    rankScale.value = 'vice_admiral';
    sectorName.value = '亚斯提星域会战';
    playerIds.value = [idOf('莱因哈特', 0), idOf('吉尔菲艾斯', 1)];
    enemyIds.value = [idOf('杨威利', 100), idOf('派特', 101), idOf('拉普', 102)];
  } else if (key === 'iserlohn') {
    playerFaction.value = 'empire';
    mapId.value = 'iserlohn';
    rankScale.value = 'vice_admiral';
    sectorName.value = '伊谢尔伦要塞攻略战';
    playerIds.value = [idOf('莱因哈特', 0), idOf('米达麦亚', 1), idOf('罗严塔尔', 4)];
    enemyIds.value = [idOf('杨威利', 100), idOf('比克古', 101), idOf('亚典波罗', 102)];
  } else if (key === 'artemis') {
    playerFaction.value = 'empire';
    mapId.value = 'artemis_necklace';
    rankScale.value = 'vice_admiral';
    sectorName.value = '海尼森轨道 · 女神的首饰攻防战';
    playerIds.value = [idOf('莱因哈特', 0), idOf('米达麦亚', 1), idOf('缪拉', 3)];
    enemyIds.value = [idOf('杨威利', 100), idOf('比克古', 101), idOf('亚典波罗', 102)];
  } else if (key === 'vermilion') {
    playerFaction.value = 'alliance';
    mapId.value = 'random_sector';
    rankScale.value = 'admiral';
    sectorName.value = '巴米利恩星域决战';
    playerIds.value = [idOf('杨威利', 100), idOf('亚典波罗', 101), idOf('费雪', 102)];
    enemyIds.value = [idOf('莱因哈特', 0), idOf('缪拉', 1), idOf('毕典菲尔特', 4)];
  } else {
    playerFaction.value = 'alliance';
    mapId.value = 'random_sector';
    rankScale.value = 'ensign';
    sectorName.value = '边境哨戒巡逻遭遇战';
    playerIds.value = [idOf('敏兹', 100)];
    enemyIds.value = [idOf('法伦海特', 0)];
  }
}

function tacticalSummary(adm: AdmiralProfile): string {
  const p = deriveAdmiralTacticalProfile(adm);
  const f = V2_FORMATION_META[p.preferredFormation]?.short ?? p.preferredFormation;
  return `${f}阵 · ${p.styleSummary}`;
}

function compPreview(adm: AdmiralProfile): string {
  const c = buildLoreCompositionForAdmiral(adm, rankScale.value);
  return `${totalLoreShipsOf(c).toLocaleString()}艘(战${c.battleships}/母${c.carriers})`;
}

function launchBattle(): void {
  const payload = buildSkirmishPayload({
    playerFaction: playerFaction.value,
    playerAdmiralIds: playerIds.value,
    enemyAdmiralIds: enemyIds.value,
    rankScale: rankScale.value,
    mapId: mapId.value,
    fogOfWarEnabled: fogOfWarEnabled.value,
    sectorName: mapId.value === 'iserlohn'
      ? '伊谢尔伦要塞回廊'
      : (mapId.value === 'geiersburg'
        ? '秃鹰之城要塞防线'
        : (mapId.value === 'artemis_necklace' ? '海尼森轨道 · 女神的首饰' : sectorName.value)),
    returnState: 'v2skirmish',
  });
  setActiveBattlePayload(payload);
  store.gameState = 'v2sandbox';
}

function goBack(): void {
  setActiveBattlePayload(null);
  store.gameState = 'title';
}
</script>

<style scoped>
.v2sk-root {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: radial-gradient(ellipse at 30% 10%, #0d1b32 0%, #050a14 75%);
  color: #e2e8f0;
  display: flex;
  flex-direction: column;
  font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif;
}

.v2sk-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 20px;
  background: rgba(6, 12, 24, 0.88);
  border-bottom: 1px solid rgba(56, 189, 248, 0.22);
}

.v2sk-title-wrap { flex: 1; }
.v2sk-title { font-size: 18px; font-weight: 800; letter-spacing: 0.08em; color: #f8fafc; }
.v2sk-sub { font-size: 11px; color: #94a3b8; margin-top: 2px; }
.v2sk-presets { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.v2sk-preset-lbl { font-size: 11px; color: #94a3b8; }

.v2sk-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 280px 1fr 330px;
  gap: 14px;
  padding: 14px 18px;
}

.v2sk-config-col, .v2sk-sides-col, .v2sk-roster-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.v2sk-card, .v2sk-side-box, .v2sk-roster-col {
  background: rgba(9, 17, 32, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 10px;
  padding: 12px;
}

.v2sk-card-title {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #7dd3fc;
  margin-bottom: 8px;
}

.v2sk-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.v2sk-seg-btn {
  padding: 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.7);
  color: #cbd5e1;
  font-weight: 700;
  cursor: pointer;
}
.v2sk-seg-btn.gold { border-color: #fbbf24; background: rgba(251, 191, 36, 0.16); color: #fde047; }
.v2sk-seg-btn.cyan { border-color: #38bdf8; background: rgba(56, 189, 248, 0.16); color: #7dd3fc; }

.v2sk-map-list, .v2sk-scale-list { display: flex; flex-direction: column; gap: 6px; }
.v2sk-map-btn, .v2sk-scale-btn {
  text-align: left;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.55);
  color: #e2e8f0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.v2sk-map-btn small, .v2sk-scale-btn small { font-size: 10px; color: #94a3b8; }
.v2sk-map-btn.active, .v2sk-scale-btn.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.14);
}

.v2sk-toggle-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: 12px;
  color: #cbd5e1;
  cursor: pointer;
}

.v2sk-launch-btn {
  margin-top: auto;
  padding: 13px 16px;
  border-radius: 9px;
  border: 1px solid #fbbf24;
  background: linear-gradient(135deg, rgba(217, 119, 6, 0.35), rgba(56, 189, 248, 0.28));
  color: #fef08a;
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.v2sk-launch-btn:hover { transform: translateY(-1px); box-shadow: 0 0 18px rgba(251, 191, 36, 0.32); }
.v2sk-launch-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.v2sk-side-box { flex: 1; display: flex; flex-direction: column; gap: 8px; }
.v2sk-side-box.empire { border-color: rgba(251, 191, 36, 0.38); }
.v2sk-side-box.alliance { border-color: rgba(56, 189, 248, 0.38); }
.v2sk-side-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  font-weight: 700;
}

.v2sk-slot-list { display: flex; flex-direction: column; gap: 8px; flex: 1; }
.v2sk-slot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.65);
  cursor: pointer;
  min-height: 76px;
}
.v2sk-slot.selected { border-color: #38bdf8; box-shadow: 0 0 0 1px rgba(56, 189, 248, 0.45); }
.v2sk-slot.empty { border-style: dashed; justify-content: center; color: #64748b; }

.v2sk-avatar {
  width: 48px;
  height: 60px;
  object-fit: cover;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.35);
}
.v2sk-slot-info { flex: 1; min-width: 0; }
.v2sk-slot-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 13px; }
.v2sk-rank { font-size: 11px; color: #94a3b8; }
.v2sk-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  font-weight: 700;
}
.v2sk-badge.main { background: rgba(251, 191, 36, 0.2); color: #fde047; border: 1px solid rgba(251, 191, 36, 0.5); }
.v2sk-badge.ally { background: rgba(74, 222, 128, 0.16); color: #86efac; }
.v2sk-badge.enemy { background: rgba(248, 113, 113, 0.18); color: #fca5a5; }
.v2sk-badge.flag { background: rgba(56, 189, 248, 0.16); color: #7dd3fc; }

.v2sk-slot-stats {
  display: flex;
  gap: 8px;
  font-size: 11px;
  color: #cbd5e1;
  margin-top: 4px;
}
.v2sk-slot-meta {
  font-size: 11px;
  color: #94a3b8;
  margin-top: 3px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.v2sk-rm {
  background: transparent;
  border: 1px solid rgba(248, 113, 113, 0.35);
  color: #f87171;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  cursor: pointer;
}

.v2sk-roster-col { overflow: hidden; }
.v2sk-roster-filters { display: flex; gap: 8px; align-items: center; }
.v2sk-input {
  flex: 1;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.3);
  border-radius: 6px;
  padding: 5px 8px;
  color: #f8fafc;
  font-size: 12px;
}
.v2sk-mini-chk { font-size: 11px; color: #cbd5e1; display: flex; align-items: center; gap: 4px; white-space: nowrap; }

.v2sk-roster-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-right: 4px;
}
.v2sk-adm-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.15);
  background: rgba(15, 23, 42, 0.5);
  cursor: pointer;
}
.v2sk-adm-row:hover { border-color: rgba(56, 189, 248, 0.55); background: rgba(30, 41, 59, 0.72); }
.v2sk-adm-row.assigned { border-color: rgba(251, 191, 36, 0.55); background: rgba(251, 191, 36, 0.08); }
.v2sk-row-avatar { width: 34px; height: 42px; object-fit: cover; border-radius: 4px; }
.v2sk-row-main { flex: 1; min-width: 0; }
.v2sk-row-top { display: flex; align-items: center; gap: 5px; font-size: 12px; }
.v2sk-flag-dot { font-size: 10px; color: #fde047; }
.v2sk-flag-plain { font-size: 10px; color: #94a3b8; }
.v2sk-row-sub { display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; margin-top: 2px; gap: 6px; }
.v2sk-row-style { color: #7dd3fc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.v2sk-btn {
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.8);
  color: #e2e8f0;
  font-size: 12px;
  cursor: pointer;
}
.v2sk-btn:hover { border-color: #38bdf8; color: #fff; }
.v2sk-btn.mini { padding: 4px 9px; font-size: 11px; }
.v2sk-btn.warn { border-color: rgba(251, 191, 36, 0.5); color: #fde047; }
.v2sk-btn.cyan { border-color: rgba(56, 189, 248, 0.5); color: #7dd3fc; }
</style>
