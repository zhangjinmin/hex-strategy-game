<template>
  <div class="coc-mask" @click.self="$emit('close')">
    <div class="coc-shell" :class="draft.faction">
      <!-- 顶部主控标题条 -->
      <header class="coc-head">
        <div class="coc-head-title">
          <div class="coc-kicker">LOGH V2 · ADMIRALTY OFFICER &amp; FLAGSHIP STUDIO</div>
          <h2>自定义人物与 3D 专属旗舰船坞</h2>
        </div>
        <div class="coc-head-actions">
          <button type="button" class="coc-btn" @click="startNewDraft">+ 新建军官档案</button>
          <button type="button" class="coc-btn danger" @click="$emit('close')">关闭</button>
        </div>
      </header>

      <!-- 三栏协同主体：左(军官身份/立绘/存档) · 中(3D旗舰检视台+可视化船坞选舰) · 右(出身/七维能力/28维标签/生平) -->
      <div class="coc-body">
        <!-- ═══ 第一栏：军官立绘、基础身份与已存档人物库 ═══ -->
        <aside class="coc-col coc-col-identity">
          <!-- 立绘 + 上传控制区（横排紧凑，减少垂直浪费） -->
          <div class="coc-portrait-hero">
            <div class="coc-portrait-frame" :class="draft.faction">
              <img :src="previewPortraitUrl" alt="Officer Portrait" />
              <div class="coc-portrait-badge">
                {{ draft.faction === 'empire' ? '银河帝国' : '自由行星同盟' }} · {{ draft.startingRank }}
              </div>
            </div>
            <div class="coc-portrait-meta">
              <div class="coc-meta-name">{{ draft.name || '未命名军官' }}</div>
              <div class="coc-meta-sub">
                {{ draft.faction === 'empire' ? '银河帝国军' : '自由行星同盟军' }} · {{ draft.gender === 'male' ? '男' : '女' }}
              </div>
              <div class="coc-meta-stat-pill" :class="{ warn: remainingPoints < 0 }">
                七维能力 <b>{{ statSum }}</b> / {{ statBudget }}
              </div>
              <label class="coc-upload-btn">
                上传本地头像 (4:5)
                <input type="file" accept="image/*" hidden @change="onUploadPortrait" />
              </label>
              <button
                v-if="draft.customPortraitUrl"
                type="button"
                class="coc-btn mini w-full"
                @click="draft.customPortraitUrl = ''"
              >
                恢复 OVA 预设
              </button>
            </div>
          </div>

          <!-- 90s OVA 头像阵列 (4×2) -->
          <div class="coc-block">
            <div class="coc-sec-title">
              <span>90s OVA 原创头像（{{ filteredPortraits.length }} 张）</span>
            </div>
            <div class="coc-ova-grid">
              <button
                v-for="p in filteredPortraits"
                :key="p.id"
                type="button"
                class="coc-ova-tile"
                :class="{ active: !draft.customPortraitUrl && draft.imageId === p.id }"
                :title="p.label"
                @click="selectOvaPortrait(p.id)"
              >
                <img :src="p.url" :alt="p.label" />
              </button>
            </div>
          </div>

          <!-- 姓名与随机生成 -->
          <div class="coc-field">
            <span>军官姓名（切阵营/性别自动切换银英风）</span>
            <div class="coc-name-row">
              <input
                v-model="draft.name"
                maxlength="16"
                placeholder="例如：克劳斯·冯·阿尔登"
                @input="isAutoName = false"
              />
              <button
                type="button"
                class="coc-btn mini gold"
                title="按当前阵营、性别与出身随机生成银英风姓名"
                @click="rollRandomName"
              >
                🎲 随机
              </button>
            </div>
          </div>

          <!-- 效忠阵营与性别 -->
          <div class="coc-field">
            <span>效忠阵营</span>
            <div class="coc-seg">
              <button type="button" :class="{ active: draft.faction === 'empire' }" @click="setFaction('empire')">银河帝国</button>
              <button type="button" :class="{ active: draft.faction === 'alliance' }" @click="setFaction('alliance')">自由行星同盟</button>
            </div>
          </div>

          <div class="coc-row-compact">
            <div class="coc-field">
              <span>性别</span>
              <div class="coc-seg">
                <button type="button" :class="{ active: draft.gender === 'male' }" @click="setGender('male')">男</button>
                <button type="button" :class="{ active: draft.gender === 'female' }" @click="setGender('female')">女</button>
              </div>
            </div>
            <div class="coc-field" style="flex: 1.55;">
              <span>初始军衔</span>
              <div class="coc-seg">
                <button
                  v-for="rk in START_RANKS"
                  :key="rk"
                  type="button"
                  :class="{ active: draft.startingRank === rk }"
                  @click="draft.startingRank = rk"
                >
                  {{ rk }}
                </button>
              </div>
            </div>
          </div>

          <!-- 紧凑型已存档人物库（0 人时零冗余占位，多人时支持同局共存与一键开局） -->
          <div class="coc-roster-box">
            <div class="coc-sec-title coc-roster-head">
              <span>已存档自建人物（{{ roster.length }} 名）</span>
              <small>支持多角色同局共存</small>
            </div>
            <div v-if="roster.length === 0" class="coc-empty-compact">
              暂无存档 · 右下保存后可在此切换或同局登场
            </div>
            <div v-else class="coc-roster-list">
              <div
                v-for="off in roster"
                :key="off.id"
                class="coc-roster-card"
                :class="[off.faction, { active: editingId === off.id }]"
                @click="loadOfficerIntoDraft(off)"
              >
                <img :src="resolveOfficerPortrait(off)" class="coc-r-avatar" alt="" />
                <div class="coc-r-info">
                  <div class="coc-r-top">
                    <b>{{ off.name }}</b>
                    <span class="coc-r-rank">{{ off.startingRank }}</span>
                  </div>
                  <div class="coc-r-sub">
                    {{ off.faction === 'empire' ? '帝国' : '同盟' }} · {{ off.flagshipName }}
                  </div>
                  <div class="coc-r-actions">
                    <button type="button" class="coc-mini gold" @click.stop="$emit('launch', off)">以此人开局</button>
                    <button type="button" class="coc-mini danger" @click.stop="removeOfficer(off.id)">删除</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <!-- ═══ 第二栏（视觉核心）：3D 专属旗舰 360° 检视台 + 可视化船坞选舰 ═══ -->
        <section class="coc-col coc-col-hangar">
          <!-- 实时 3D 旗舰转台（默认 3/4 雄姿，支持 360° 自由旋转、缩放、全息/实模切换） -->
          <div class="coc-preview-wrap">
            <FlagshipPreview3D
              :model-file="selectedFlagshipFile"
              :flagship-name="draft.flagshipName || activeFlagshipOption?.name || '专属旗舰'"
              :faction="draft.faction"
              :hull-note="activeFlagshipOption?.hullNote || ''"
            />
          </div>

          <!-- 船坞分组筛选 + 全模型巡览展厅入口 -->
          <div class="coc-dock-bar">
            <div class="coc-dock-tabs" role="tablist" aria-label="旗舰船坞分类">
              <button
                v-for="tab in dockTabs"
                :key="tab.id"
                type="button"
                role="tab"
                class="coc-dock-tab"
                :data-dock-tab="tab.id"
                :class="{ active: flagshipTab === tab.id }"
                @click="flagshipTab = tab.id"
              >
                {{ tab.label }}
                <span class="coc-dock-count">{{ tab.count }}</span>
              </button>
            </div>
            <button
              type="button"
              class="coc-mini gold coc-gallery-btn"
              title="打开 3D 模型巡览展厅，自由旋转查看所有舰船 GLB 并校准朝向"
              @click="showShipGallery = true"
            >
              🔭 3D 巡览模型库
            </button>
          </div>

          <!-- 可视化旗舰船坞卡片阵列（点击即刻在上方 3D 检视台换装预览！） -->
          <div class="coc-dock-grid">
            <button
              v-for="fl in visibleFlagships"
              :key="fl.modelFile"
              type="button"
              class="coc-ship-card"
              :data-model-file="fl.modelFile"
              :class="[fl.group, { active: selectedFlagshipFile === fl.modelFile }]"
              @click="selectFlagship(fl)"
            >
              <div class="coc-ship-card-top">
                <strong class="coc-ship-name">{{ fl.name }}</strong>
                <span class="coc-ship-tag" :class="fl.group">{{ GROUP_SHORT_LABEL[fl.group] }}</span>
              </div>
              <div class="coc-ship-note">{{ fl.hullNote }}</div>
            </button>
          </div>

          <!-- 自定义旗舰命名与 3D 绑定提示条 -->
          <div class="coc-flagship-foot">
            <div class="coc-flagship-rename">
              <span class="coc-rename-label">自定义舰名</span>
              <input
                v-model="draft.flagshipName"
                maxlength="18"
                placeholder="可改写舰名（保留已选 3D 舰体）"
              />
            </div>
            <div class="coc-model-hint">
              绑定 GLB：<b>{{ draft.flagshipModelFile || '自动匹配' }}</b> · 放入 <code>assets/ship/</code> 可零代码扩容
            </div>
          </div>
        </section>

        <!-- ═══ 第三栏：阵营出身、七维配点、28 维个性标签与人物列传 ═══ -->
        <section class="coc-col coc-col-dossier">
          <!-- 阵营专属人物出身（帝国 6 种 / 同盟 6 种含蔷薇骑士团） -->
          <div class="coc-field">
            <span>{{ draft.faction === 'empire' ? '银河帝国' : '自由行星同盟' }}专属出身（决定初始人脉、事件红利与败战庇护）</span>
            <div class="coc-origin-grid">
              <button
                v-for="og in factionOrigins"
                :key="og.id"
                type="button"
                class="coc-origin-card"
                :data-origin-id="og.id"
                :class="{ active: draft.origin === og.id }"
                :title="og.desc"
                @click="selectOrigin(og)"
              >
                <b>{{ og.label }}</b>
                <small>{{ og.startingAffinityHint }}</small>
              </button>
            </div>
          </div>

          <!-- 七维能力配点 -->
          <div class="coc-stats-box">
            <div class="coc-stats-head">
              <span>七维能力（<b>{{ statSum }}</b>/{{ statBudget }} · 剩 <b :class="{ warn: remainingPoints < 0 }">{{ remainingPoints }}</b>）</span>
              <div class="coc-stat-presets">
                <button type="button" class="coc-mini" @click="applyStatPreset('vanguard')">猛将</button>
                <button type="button" class="coc-mini" @click="applyStatPreset('strategist')">智囊</button>
                <button type="button" class="coc-mini" @click="applyStatPreset('governor')">内政</button>
                <button type="button" class="coc-mini" @click="applyStatPreset('balanced')">均衡</button>
                <button type="button" class="coc-mini" @click="rollRandomStats">随机</button>
                <button type="button" class="coc-mini" :class="{ gold: legendBudget }" @click="toggleLegendBudget">
                  {{ legendBudget ? '传奇池 600' : '标准池 520' }}
                </button>
              </div>
            </div>
            <div class="coc-stats-grid">
              <div v-for="st in STAT_KEYS" :key="st.key" class="coc-stat-row">
                <span>{{ st.label }}</span>
                <input
                  type="range"
                  min="35"
                  max="98"
                  :value="draft.stats[st.key]"
                  @input="onStatChange(st.key, Number(($event.target as HTMLInputElement).value))"
                />
                <b>{{ draft.stats[st.key] }}</b>
              </div>
            </div>
          </div>

          <!-- 28 维个性与战略标签（上限 6 个） -->
          <div class="coc-tags-box">
            <div class="coc-sec-title coc-tags-head">
              <span>个性与战略标签（{{ draft.tags.length }}/6 · 悬停查看机制）</span>
              <small class="coc-tag-note">驱动 3D 战场 AI / 阵型 / 相性</small>
            </div>
            <div class="coc-tag-groups">
              <div v-for="grp in TAG_GROUPS" :key="grp.cat" class="coc-tag-grp">
                <div class="coc-tag-cat">{{ grp.label }}</div>
                <div class="coc-tag-list">
                  <button
                    v-for="tm in grp.items"
                    :key="tm.id"
                    type="button"
                    class="coc-tag-pill"
                    :class="{ active: draft.tags.includes(tm.id) }"
                    :title="tagTooltip(tm.id)"
                    @click="toggleTag(tm.id)"
                  >
                    {{ tm.label }}
                  </button>
                </div>
              </div>
            </div>
            <div class="coc-tag-impact">
              <b>⚡ 当前标签实时生效：</b>
              <span>{{ tagImpactSummary }}</span>
            </div>
          </div>

          <!-- 人物生平与志向 -->
          <label class="coc-field">
            <span>人物生平与志向（选填）</span>
            <input
              v-model="draft.bio"
              maxlength="90"
              placeholder="例如：誓以一介边陲少尉之身，终结延续百五十年的银河战乱。"
              @input="isAutoBio = false"
            />
          </label>
        </section>
      </div>

      <!-- 底部固定操作栏 -->
      <footer class="coc-footer">
        <div class="coc-footer-left">
          <span class="coc-summary-pill">
            {{ draft.name || '未命名军官' }} · {{ draft.faction === 'empire' ? '银河帝国' : '自由行星同盟' }}{{ draft.startingRank }} · 座舰「{{ draft.flagshipName || activeFlagshipOption?.name || '旗舰' }}」
          </span>
          <span v-if="statusMsg" class="coc-status">{{ statusMsg }}</span>
        </div>
        <div class="coc-footer-btns">
          <button type="button" class="coc-btn" :disabled="remainingPoints < 0" @click="saveDraftOnly">
            保存至人物库
          </button>
          <button type="button" class="coc-btn gold" :disabled="remainingPoints < 0" @click="saveAndLaunch">
            ★ 保存并以此人开启新征程
          </button>
        </div>
      </footer>
    </div>

    <!-- 3D 战舰模型巡览展厅（与主菜单/战术层完全同源，含朝向校准与保存） -->
    <ShipGalleryOverlay v-if="showShipGallery" @close="showShipGallery = false" />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { listCustomPortraits } from '../../config/customPortraits';
import {
  MAX_TAGS_PER_ADMIRAL,
  MUTUAL_EXCLUSION_GROUPS,
  TAG_META_MAP,
} from '../../config/tagConfig';
import type { AdmiralTag, TagCategory } from '../../types/game';
import type { AdmiralStats7 } from '../../game/brainV2/types';
import { defaultRuleBrain } from '../../game/brainV2';
import type { V2Faction } from '../../game/tacticalV2/types';
import {
  customOfficerState,
  deleteCustomOfficer,
  generateRandomOfficerName,
  getOriginsForFaction,
  resolveOriginDef,
  upsertCustomOfficer,
  type CustomOfficerRecord,
  type OfficerOriginDef,
  type OfficerOriginId,
} from '../../game/strategicV2/customOfficerStore';
import {
  listFlagshipCatalogForFaction,
  resolveOfficerPortrait,
  type FlagshipCatalogGroup,
  type FlagshipOption,
} from '../../game/strategicV2/careerContentV2';
import ShipGalleryOverlay from '../battle/ShipGalleryOverlay.vue';
import FlagshipPreview3D from './FlagshipPreview3D.vue';

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saved', officer: CustomOfficerRecord): void;
  (e: 'launch', officer: CustomOfficerRecord): void;
}>();

const START_RANKS = ['少尉', '少校', '准将', '元帅'] as const;
const STAT_KEYS: Array<{ key: keyof AdmiralStats7; label: string }> = [
  { key: 'command', label: '统率' },
  { key: 'operations', label: '运营' },
  { key: 'intelligence', label: '情报' },
  { key: 'mobility', label: '机动' },
  { key: 'attack', label: '攻击' },
  { key: 'defense', label: '防御' },
  { key: 'tactics', label: '战术' },
];

const GROUP_SHORT_LABEL: Record<FlagshipCatalogGroup, string> = {
  canon: '原著',
  hd_dock: '制式',
  crossover: '跨次元',
  custom_drop: '扩展',
};

const TAG_GROUPS: Array<{ cat: TagCategory; label: string; items: Array<typeof TAG_META_MAP[AdmiralTag]> }> = [
  { cat: 'political', label: '政治立场', items: Object.values(TAG_META_MAP).filter((t) => t.category === 'political') },
  { cat: 'military', label: '军事风格', items: Object.values(TAG_META_MAP).filter((t) => t.category === 'military') },
  { cat: 'personality', label: '人格特质', items: Object.values(TAG_META_MAP).filter((t) => t.category === 'personality') },
  { cat: 'ability', label: '能力倾向', items: Object.values(TAG_META_MAP).filter((t) => t.category === 'ability') },
];

const roster = computed(() => customOfficerState.officers);
const editingId = ref<number | undefined>(undefined);
const legendBudget = ref(false);
const statusMsg = ref('');
const showShipGallery = ref(false);
const isAutoName = ref(true);
const isAutoBio = ref(true);
const flagshipTab = ref<'all' | FlagshipCatalogGroup>('all');

const draft = reactive<{
  name: string;
  faction: V2Faction;
  gender: 'male' | 'female';
  origin: OfficerOriginId;
  startingRank: '少尉' | '少校' | '准将' | '元帅';
  flagshipName: string;
  flagshipModelFile: string;
  imageId: string;
  customPortraitUrl: string;
  stats: AdmiralStats7;
  tags: AdmiralTag[];
  bio: string;
}>({
  name: '莱昂·冯·施特恩',
  faction: 'empire',
  gender: 'male',
  origin: 'imp_academy',
  startingRank: '少尉',
  flagshipName: '伯伦希尔（新版·DNT）',
  flagshipModelFile: 'flagship_brunhild_new.glb',
  imageId: 'emp_m_01',
  customPortraitUrl: '',
  stats: { command: 76, operations: 74, intelligence: 78, mobility: 75, attack: 74, defense: 70, tactics: 73 },
  tags: ['reformer', 'mobile_raid', 'high_iq', 'tactician'],
  bio: '帝国军官学校优等毕业生，立志以实绩打破门阀垄断。',
});

const filteredPortraits = computed(() => listCustomPortraits({ faction: draft.faction, gender: draft.gender }));
const factionOrigins = computed(() => getOriginsForFaction(draft.faction));
const factionFlagships = computed(() => listFlagshipCatalogForFaction(draft.faction));
const groupedFlagships = computed(() => {
  const list = factionFlagships.value;
  return {
    canon: list.filter((f) => f.group === 'canon'),
    hd_dock: list.filter((f) => f.group === 'hd_dock'),
    crossover: list.filter((f) => f.group === 'crossover'),
    custom_drop: list.filter((f) => f.group === 'custom_drop'),
  };
});

const dockTabs = computed(() => {
  const g = groupedFlagships.value;
  const tabs: Array<{ id: 'all' | FlagshipCatalogGroup; label: string; count: number }> = [
    { id: 'all', label: '全部', count: factionFlagships.value.length },
    { id: 'canon', label: '原著旗舰', count: g.canon.length },
    { id: 'hd_dock', label: '制式指挥舰', count: g.hd_dock.length },
    { id: 'crossover', label: '跨次元收藏', count: g.crossover.length },
  ];
  if (g.custom_drop.length > 0) {
    tabs.push({ id: 'custom_drop', label: '扩展', count: g.custom_drop.length });
  }
  return tabs;
});

const visibleFlagships = computed(() => {
  if (flagshipTab.value === 'all') return factionFlagships.value;
  return groupedFlagships.value[flagshipTab.value] ?? [];
});

const selectedFlagshipFile = computed(() => {
  const list = factionFlagships.value;
  if (draft.flagshipModelFile && list.some((f) => f.modelFile === draft.flagshipModelFile)) {
    return draft.flagshipModelFile;
  }
  const byName = list.find((f) => f.name === draft.flagshipName);
  return byName?.modelFile ?? list[0]?.modelFile ?? '';
});

const activeFlagshipOption = computed(() =>
  factionFlagships.value.find((f) => f.modelFile === selectedFlagshipFile.value) ?? factionFlagships.value[0],
);

const previewPortraitUrl = computed(() =>
  resolveOfficerPortrait({ imageId: draft.imageId, customPortraitUrl: draft.customPortraitUrl || undefined }),
);
const statBudget = computed(() => (legendBudget.value ? 600 : 520));
const statSum = computed(() =>
  draft.stats.command + draft.stats.operations + draft.stats.intelligence + draft.stats.mobility
  + draft.stats.attack + draft.stats.defense + draft.stats.tactics,
);
const remainingPoints = computed(() => statBudget.value - statSum.value);

const TAG_MECHANIC_HINTS: Partial<Record<AdmiralTag, string>> = {
  frontal_assault: '3D战场攻击×1.05 · 偏好楔形正突 · 低撤退阈值',
  counter_defense: '3D战场防御×1.06 · 偏好方阵反击',
  firepower: '3D战场攻击×1.05 · 偏好横阵远程压制',
  mobile_raid: '3D战场航速与转向×1.06 · 侧翼穿插倾向+22%',
  logistics_focus: '3D战场补给效率×1.10 · 偏好圆阵持久战',
  intel_focus: '3D战场迷雾侦察×1.10 · 擅长奇袭与情报战',
  cautious: '3D战场防御×1.06 · 保全兵力撤退线45%',
  aggressive: '极高AI进攻激进度 · 死战撤退线15%',
  high_charisma: '3D战场士气韧性×1.08 · 拜访名将亲密额外+4',
  high_eq: '拜访名将亲密额外+4 · 政军协调更强',
  high_iq: 'AI临阵变阵克制频率+14%',
  idealist: '3D战场士气韧性×1.08 · 坚守信念',
  tactician: 'AI变阵响应+14% · 侧翼包抄倾向+22%',
  aristocrat: '与门阀/保皇派名将相性+15（与改革派-20）',
  reformer: '与改革派名将相性+15（与大贵族派-20）',
  democrat: '与同盟民主派名将相性+15',
  militarist: '与主战将领相性+15（与和平派-20）',
  pacifist: '与和平派相性+15（与军国派-20）',
  royalist: '与帝国保皇派相性+15（与野心派-20）',
  ambition_faction: '隐藏野心提升 · 战略出击更激进',
  righteous: '隐藏义理提升 · 忠诚稳固（与冷酷/投机对立）',
};

function tagTooltip(tag: AdmiralTag): string {
  const base = TAG_META_MAP[tag]?.description ?? '';
  const mech = TAG_MECHANIC_HINTS[tag];
  return mech ? `${base}\n【实战机制】${mech}` : base;
}

const FORMATION_CN: Record<string, string> = {
  wedge: '楔形突击阵',
  line: '横阵火力网',
  spindle: '纺锤穿插阵',
  circle: '圆阵全向防御',
  square: '方阵铁壁守势',
};
const ROLE_CN: Record<string, string> = {
  main: '主力决战',
  flanker: '侧翼包抄',
  raider: '奇袭断粮',
  guardian: '防线铁壁',
};

const tagImpactSummary = computed(() => {
  const prof = defaultRuleBrain.deriveTacticalProfile({
    id: 0,
    name: draft.name,
    faction: draft.faction,
    rankName: draft.startingRank,
    flagshipName: draft.flagshipName,
    imageId: draft.imageId,
    stats: { ...draft.stats },
    tags: [...draft.tags],
    compatibility: 50,
    ambition: draft.tags.includes('ambition_faction') ? 82 : 55,
    righteousness: draft.tags.includes('righteous') ? 85 : 60,
  });
  const bits: string[] = [
    `AI偏好「${FORMATION_CN[prof.preferredFormation] ?? prof.preferredFormation} / ${ROLE_CN[prof.role] ?? prof.role}」`,
  ];
  const t = draft.tags;
  if (t.includes('frontal_assault') || t.includes('firepower')) bits.push('攻×1.05');
  if (t.includes('counter_defense') || t.includes('cautious')) bits.push('防×1.06');
  if (t.includes('mobile_raid')) bits.push('速/转向×1.06');
  if (t.includes('intel_focus')) bits.push('侦察×1.10');
  if (t.includes('logistics_focus')) bits.push('补给×1.10');
  if (t.includes('high_charisma') || t.includes('idealist')) bits.push('士气韧性×1.08');
  if (t.includes('high_iq') || t.includes('tactician')) bits.push('变阵应变+14%');
  if (t.includes('high_eq') || t.includes('high_charisma')) bits.push('拜访亲密+4');
  return bits.join(' · ');
});

function rollRandomName() {
  draft.name = generateRandomOfficerName(draft.faction, draft.gender, draft.origin, draft.name);
  isAutoName.value = true;
}

function selectOrigin(og: OfficerOriginDef) {
  draft.origin = og.id;
  if (isAutoBio.value) draft.bio = og.defaultBio;
}

function selectFlagship(fl: FlagshipOption) {
  draft.flagshipModelFile = fl.modelFile;
  draft.flagshipName = fl.name;
}

function syncDefaultPortraitAndFlagship() {
  const list = filteredPortraits.value;
  if (list.length > 0 && !list.some((p) => p.id === draft.imageId)) {
    draft.imageId = list[0].id;
  }
  const fls = factionFlagships.value;
  const keepCurrent = fls.find((f) => f.modelFile === draft.flagshipModelFile);
  if (!keepCurrent && fls.length > 0) {
    draft.flagshipName = fls[0].name;
    draft.flagshipModelFile = fls[0].modelFile;
  }
}

function syncOriginForFaction(f: V2Faction) {
  const curOrigins = getOriginsForFaction(f);
  if (!curOrigins.some((o) => o.id === draft.origin)) {
    const mapped = resolveOriginDef(draft.origin, f);
    const next = curOrigins.find((o) => o.id === mapped.id) ?? curOrigins[0];
    if (next) {
      draft.origin = next.id;
      if (isAutoBio.value) draft.bio = next.defaultBio;
    }
  }
}

function setFaction(f: V2Faction) {
  if (draft.faction === f) return;
  draft.faction = f;
  syncOriginForFaction(f);
  syncDefaultPortraitAndFlagship();
  if (isAutoName.value) {
    draft.name = generateRandomOfficerName(f, draft.gender, draft.origin, draft.name);
  }
}

function setGender(g: 'male' | 'female') {
  if (draft.gender === g) return;
  draft.gender = g;
  syncDefaultPortraitAndFlagship();
  if (isAutoName.value) {
    draft.name = generateRandomOfficerName(draft.faction, g, draft.origin, draft.name);
  }
}

function selectOvaPortrait(id: string) {
  draft.customPortraitUrl = '';
  draft.imageId = id;
}

function onStatChange(key: keyof AdmiralStats7, val: number) {
  draft.stats[key] = Math.max(35, Math.min(98, val));
}

function toggleLegendBudget() {
  legendBudget.value = !legendBudget.value;
}

function applyStatPreset(kind: 'vanguard' | 'strategist' | 'governor' | 'balanced') {
  const boost = legendBudget.value ? 11 : 0;
  const presets: Record<typeof kind, AdmiralStats7> = {
    vanguard: { command: 78, operations: 62, intelligence: 66, mobility: 84, attack: 88, defense: 72, tactics: 70 },
    strategist: { command: 76, operations: 74, intelligence: 88, mobility: 72, attack: 66, defense: 64, tactics: 80 },
    governor: { command: 74, operations: 90, intelligence: 78, mobility: 64, attack: 62, defense: 78, tactics: 74 },
    balanced: { command: 76, operations: 74, intelligence: 76, mobility: 74, attack: 74, defense: 72, tactics: 74 },
  };
  const p = presets[kind];
  for (const st of STAT_KEYS) {
    draft.stats[st.key] = Math.min(98, p[st.key] + boost);
  }
}

function rollRandomStats() {
  const pool = statBudget.value;
  const weights = STAT_KEYS.map(() => 0.6 + Math.random() * 0.8);
  const wSum = weights.reduce((a, b) => a + b, 0);
  const baseMin = 42;
  const free = pool - baseMin * STAT_KEYS.length;
  let assigned = 0;
  STAT_KEYS.forEach((st, idx) => {
    const add = idx === STAT_KEYS.length - 1
      ? Math.max(0, free - assigned)
      : Math.round((weights[idx] / wSum) * free);
    const val = Math.max(35, Math.min(96, baseMin + add));
    draft.stats[st.key] = val;
    assigned += val - baseMin;
  });
}

function toggleTag(tag: AdmiralTag) {
  const idx = draft.tags.indexOf(tag);
  if (idx >= 0) {
    draft.tags.splice(idx, 1);
    statusMsg.value = '';
    return;
  }
  let replacedLabel = '';
  for (const grp of MUTUAL_EXCLUSION_GROUPS) {
    if (grp.includes(tag)) {
      const conflict = grp.find((other) => other !== tag && draft.tags.includes(other));
      if (conflict) {
        draft.tags.splice(draft.tags.indexOf(conflict), 1);
        replacedLabel = TAG_META_MAP[conflict]?.label ?? conflict;
      }
    }
  }
  if (draft.tags.length >= MAX_TAGS_PER_ADMIRAL) {
    statusMsg.value = `最多选择 ${MAX_TAGS_PER_ADMIRAL} 个个性标签（与原著提督上限一致），请先取消一个再选。`;
    return;
  }
  draft.tags.push(tag);
  statusMsg.value = replacedLabel
    ? `已将互斥标签「${replacedLabel}」自动替换为「${TAG_META_MAP[tag]?.label}」。`
    : '';
}

function onUploadPortrait(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 400;
      const ctx = canvas.getContext('2d')!;
      const targetAspect = 320 / 400;
      const srcAspect = img.width / Math.max(1, img.height);
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (srcAspect > targetAspect) {
        sw = img.height * targetAspect;
        sx = (img.width - sw) * 0.5;
      } else {
        sh = img.width / targetAspect;
        sy = (img.height - sh) * 0.5;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 320, 400);
      draft.customPortraitUrl = canvas.toDataURL('image/jpeg', 0.86);
      statusMsg.value = '已导入并自动裁切为 4:5 标准立绘！';
    };
    img.src = String(reader.result || '');
  };
  reader.readAsDataURL(file);
}

function startNewDraft() {
  editingId.value = undefined;
  isAutoName.value = true;
  isAutoBio.value = true;
  draft.customPortraitUrl = '';
  draft.startingRank = '少尉';
  const defOrigin = getOriginsForFaction(draft.faction)[0];
  draft.origin = defOrigin?.id ?? (draft.faction === 'empire' ? 'imp_academy' : 'all_academy');
  draft.bio = defOrigin?.defaultBio ?? '';
  draft.name = generateRandomOfficerName(draft.faction, draft.gender, draft.origin, draft.name);
  applyStatPreset('balanced');
  syncDefaultPortraitAndFlagship();
  statusMsg.value = '已新建军官档案并生成阵营专属姓名。';
}

function loadOfficerIntoDraft(off: CustomOfficerRecord) {
  editingId.value = off.id;
  isAutoName.value = false;
  isAutoBio.value = false;
  draft.name = off.name;
  draft.faction = off.faction;
  draft.gender = off.gender;
  draft.origin = resolveOriginDef(off.origin, off.faction).id;
  draft.startingRank = off.startingRank;
  draft.flagshipName = off.flagshipName;
  const matchedFl = listFlagshipCatalogForFaction(off.faction).find(
    (f) => f.modelFile === off.flagshipModelFile || f.name === off.flagshipName,
  );
  draft.flagshipModelFile = off.flagshipModelFile || matchedFl?.modelFile || '';
  flagshipTab.value = 'all';
  draft.imageId = off.imageId;
  draft.customPortraitUrl = off.customPortraitUrl || '';
  draft.stats = { ...off.stats };
  draft.tags = [...off.tags];
  draft.bio = off.bio;
  if (statSum.value > 520) legendBudget.value = true;
  statusMsg.value = `正在编辑「${off.name}」。`;
}

function removeOfficer(id: number) {
  deleteCustomOfficer(id);
  if (editingId.value === id) editingId.value = undefined;
  statusMsg.value = '已从自建人物库移除。';
}

function commitDraft(): CustomOfficerRecord {
  const saved = upsertCustomOfficer({
    id: editingId.value,
    name: draft.name,
    faction: draft.faction,
    gender: draft.gender,
    origin: draft.origin,
    startingRank: draft.startingRank,
    flagshipName: draft.flagshipName,
    flagshipModelFile: draft.flagshipModelFile || undefined,
    imageId: draft.imageId,
    customPortraitUrl: draft.customPortraitUrl || undefined,
    stats: { ...draft.stats },
    tags: [...draft.tags],
    bio: draft.bio,
  });
  editingId.value = saved.id;
  return saved;
}

function saveDraftOnly() {
  if (remainingPoints.value < 0) return;
  const saved = commitDraft();
  statusMsg.value = `已保存「${saved.name}」至自建人物库！`;
  emit('saved', saved);
}

function saveAndLaunch() {
  if (remainingPoints.value < 0) return;
  const saved = commitDraft();
  emit('launch', saved);
}
</script>

<style scoped>
.coc-mask {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(2, 6, 16, 0.84);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px;
}

.coc-shell {
  width: min(1440px, 97%);
  height: min(870px, 94%);
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  border: 1px solid rgba(245, 196, 81, 0.42);
  background: linear-gradient(165deg, rgba(10, 17, 32, 0.98), rgba(5, 9, 20, 0.99));
  color: #e2e8f0;
  box-shadow: 0 28px 80px rgba(0, 0, 0, 0.78);
  overflow: hidden;
}
.coc-shell.alliance {
  border-color: rgba(56, 189, 248, 0.44);
}

.coc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 18px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.20);
  background: linear-gradient(90deg, rgba(15, 24, 44, 0.86), rgba(10, 17, 32, 0.78));
  flex-shrink: 0;
}
.coc-kicker {
  font-size: 10px;
  letter-spacing: 0.20em;
  color: #f5c451;
  font-weight: 700;
}
.coc-shell.alliance .coc-kicker {
  color: #38bdf8;
}
.coc-head h2 {
  margin: 2px 0 0;
  font-size: 17px;
  color: #f8fafc;
  letter-spacing: 0.02em;
}
.coc-head-actions {
  display: flex;
  gap: 8px;
}

/* 三栏精密工作台网格 */
.coc-body {
  display: grid;
  grid-template-columns: 294px minmax(440px, 1fr) 406px;
  min-height: 0;
  flex: 1;
  overflow: hidden;
}

.coc-col {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
}

/* 第一栏：军官身份与立绘 */
.coc-col-identity {
  border-right: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(6, 11, 24, 0.56);
  overflow-y: auto;
}

.coc-portrait-hero {
  display: flex;
  gap: 10px;
  align-items: stretch;
}
.coc-portrait-frame {
  position: relative;
  width: 118px;
  height: 148px;
  flex-shrink: 0;
  border-radius: 9px;
  overflow: hidden;
  border: 2px solid rgba(245, 196, 81, 0.62);
  background: #0b1222;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
}
.coc-portrait-frame.alliance {
  border-color: rgba(56, 189, 248, 0.68);
}
.coc-portrait-frame img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.coc-portrait-badge {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 5px 4px 4px;
  background: linear-gradient(transparent, rgba(2, 6, 18, 0.94));
  font-size: 10px;
  font-weight: 700;
  color: #fde68a;
  text-align: center;
}
.coc-portrait-frame.alliance .coc-portrait-badge {
  color: #bae6fd;
}

.coc-portrait-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 5px;
}
.coc-meta-name {
  font-size: 14px;
  font-weight: 700;
  color: #f8fafc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.coc-meta-sub {
  font-size: 11px;
  color: #94a3b8;
}
.coc-meta-stat-pill {
  padding: 4px 7px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.22);
  font-size: 11px;
  color: #cbd5e1;
}
.coc-meta-stat-pill b {
  color: #fde68a;
}
.coc-meta-stat-pill.warn {
  border-color: rgba(248, 113, 113, 0.55);
  color: #fca5a5;
}

.coc-upload-btn {
  display: block;
  text-align: center;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px dashed rgba(148, 163, 184, 0.44);
  background: rgba(30, 41, 59, 0.55);
  color: #cbd5e1;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.14s ease;
}
.coc-upload-btn:hover {
  border-color: #f5c451;
  color: #fef08a;
}

.coc-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.coc-ova-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.coc-ova-tile {
  padding: 0;
  border: 2px solid transparent;
  border-radius: 6px;
  overflow: hidden;
  cursor: pointer;
  background: #0f172a;
  aspect-ratio: 4 / 5;
  transition: border-color 0.14s ease, transform 0.12s ease;
}
.coc-ova-tile:hover {
  border-color: rgba(148, 163, 184, 0.5);
}
.coc-ova-tile.active {
  border-color: #f5c451;
  box-shadow: 0 0 10px rgba(245, 196, 81, 0.42);
}
.coc-shell.alliance .coc-ova-tile.active {
  border-color: #38bdf8;
  box-shadow: 0 0 10px rgba(56, 189, 248, 0.42);
}
.coc-ova-tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.coc-row-compact {
  display: flex;
  gap: 8px;
}

/* 紧凑型存档人物抽屉 */
.coc-roster-box {
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid rgba(148, 163, 184, 0.16);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.coc-roster-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.coc-roster-head small {
  font-size: 10px;
  font-weight: 500;
  color: #64748b;
}
.coc-empty-compact {
  padding: 9px 10px;
  border-radius: 7px;
  border: 1px dashed rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.36);
  font-size: 11px;
  color: #64748b;
  text-align: center;
}
.coc-roster-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 170px;
  overflow-y: auto;
}
.coc-roster-card {
  display: flex;
  gap: 8px;
  padding: 6px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.62);
  cursor: pointer;
}
.coc-roster-card.active {
  border-color: #f5c451;
  background: rgba(245, 196, 81, 0.10);
}
.coc-r-avatar {
  width: 38px;
  height: 48px;
  object-fit: cover;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.18);
}
.coc-r-info {
  flex: 1;
  min-width: 0;
}
.coc-r-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}
.coc-r-rank {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 99px;
  background: rgba(245, 196, 81, 0.18);
  color: #fde68a;
}
.coc-r-sub {
  font-size: 10px;
  color: #94a3b8;
  margin-top: 1px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.coc-r-actions {
  display: flex;
  gap: 5px;
  margin-top: 4px;
}

/* 第二栏（视觉核心）：3D 旗舰船坞 */
.coc-col-hangar {
  border-right: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(7, 12, 24, 0.35);
  overflow: hidden;
}
.coc-preview-wrap {
  flex: 1.25;
  min-height: 290px;
  display: flex;
}

.coc-dock-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.coc-dock-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.coc-dock-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}
.coc-dock-tab:hover {
  border-color: rgba(245, 196, 81, 0.45);
  color: #f8fafc;
}
.coc-dock-tab.active {
  border-color: #f5c451;
  background: rgba(245, 196, 81, 0.18);
  color: #fef08a;
}
.coc-shell.alliance .coc-dock-tab.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.18);
  color: #e0f2fe;
}
.coc-dock-count {
  font-size: 10px;
  padding: 0 5px;
  border-radius: 99px;
  background: rgba(2, 6, 18, 0.55);
  color: #94a3b8;
}
.coc-dock-tab.active .coc-dock-count {
  color: inherit;
}
.coc-gallery-btn {
  padding: 5px 9px;
  font-size: 11px;
  flex-shrink: 0;
}

.coc-dock-grid {
  flex: 0.85;
  min-height: 170px;
  max-height: 245px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  gap: 7px;
  overflow-y: auto;
  padding-right: 3px;
}

.coc-ship-card {
  text-align: left;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(13, 21, 38, 0.78);
  color: #e2e8f0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: all 0.14s ease;
}
.coc-ship-card:hover {
  border-color: rgba(245, 196, 81, 0.50);
  background: rgba(20, 32, 56, 0.86);
}
.coc-ship-card.active {
  border-color: #f5c451;
  background: linear-gradient(135deg, rgba(245, 196, 81, 0.16), rgba(30, 41, 59, 0.84));
  box-shadow: inset 3px 0 0 #f5c451;
}
.coc-shell.alliance .coc-ship-card.active {
  border-color: #38bdf8;
  background: linear-gradient(135deg, rgba(56, 189, 248, 0.17), rgba(18, 34, 58, 0.86));
  box-shadow: inset 3px 0 0 #38bdf8;
}
.coc-ship-card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
.coc-ship-name {
  font-size: 12px;
  font-weight: 700;
  color: #f8fafc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.coc-ship-card.active .coc-ship-name {
  color: #fef08a;
}
.coc-shell.alliance .coc-ship-card.active .coc-ship-name {
  color: #e0f2fe;
}
.coc-ship-tag {
  font-size: 9px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 4px;
  flex-shrink: 0;
  background: rgba(148, 163, 184, 0.18);
  color: #cbd5e1;
}
.coc-ship-tag.canon {
  background: rgba(245, 196, 81, 0.20);
  color: #fde68a;
}
.coc-ship-tag.hd_dock {
  background: rgba(56, 189, 248, 0.18);
  color: #7dd3fc;
}
.coc-ship-tag.crossover {
  background: rgba(168, 85, 247, 0.24);
  color: #d8b4fe;
}
.coc-ship-tag.custom_drop {
  background: rgba(52, 211, 153, 0.20);
  color: #6ee7b7;
}
.coc-ship-note {
  font-size: 10px;
  color: #94a3b8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.coc-flagship-foot {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.14);
  flex-shrink: 0;
}
.coc-flagship-rename {
  display: flex;
  align-items: center;
  gap: 8px;
}
.coc-rename-label {
  font-size: 11px;
  color: #94a3b8;
  white-space: nowrap;
}
.coc-flagship-rename input {
  flex: 1;
  min-width: 0;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.30);
  background: rgba(15, 23, 42, 0.86);
  color: #f8fafc;
  font-size: 12px;
}

/* 第三栏：出身、七维属性、标签与列传 */
.coc-col-dossier {
  overflow-y: auto;
  background: rgba(6, 11, 24, 0.42);
}

.coc-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11px;
  color: #94a3b8;
}
.coc-field input {
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.30);
  background: rgba(15, 23, 42, 0.85);
  color: #f8fafc;
  font-size: 12px;
}
.coc-name-row {
  display: flex;
  gap: 6px;
  align-items: stretch;
}
.coc-name-row input {
  flex: 1;
  min-width: 0;
}

.coc-seg {
  display: flex;
  gap: 5px;
}
.coc-seg button {
  flex: 1;
  padding: 5px 6px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  font-size: 11px;
  cursor: pointer;
}
.coc-seg button.active {
  border-color: #f5c451;
  background: rgba(245, 196, 81, 0.18);
  color: #fef08a;
  font-weight: 700;
}
.coc-shell.alliance .coc-seg button.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.18);
  color: #e0f2fe;
}

.coc-origin-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}
.coc-origin-card {
  text-align: left;
  padding: 6px 8px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(15, 23, 42, 0.70);
  color: #e2e8f0;
  cursor: pointer;
}
.coc-origin-card b {
  display: block;
  font-size: 11.5px;
}
.coc-origin-card small {
  display: block;
  font-size: 10px;
  color: #94a3b8;
  margin-top: 2px;
  line-height: 1.3;
}
.coc-origin-card.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.14);
}

.coc-model-hint {
  font-size: 10px;
  color: #94a3b8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.coc-model-hint b {
  color: #7dd3fc;
}
.coc-model-hint code {
  color: #fde68a;
  background: rgba(15, 23, 42, 0.75);
  padding: 1px 4px;
  border-radius: 3px;
}

.coc-stats-box {
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.55);
}
.coc-stats-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11px;
  margin-bottom: 7px;
}
.coc-stats-head .warn {
  color: #f87171;
}
.coc-stat-presets {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.coc-stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
}
.coc-stat-row {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) 24px;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
}
.coc-stat-row input[type='range'] {
  width: 100%;
  min-width: 0;
  margin: 0;
  accent-color: #f5c451;
}
.coc-shell.alliance .coc-stat-row input[type='range'] {
  accent-color: #38bdf8;
}
.coc-stat-row b {
  text-align: right;
  color: #fde68a;
}
.coc-shell.alliance .coc-stat-row b {
  color: #bae6fd;
}

.coc-tags-box {
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.20);
  background: rgba(15, 23, 42, 0.48);
}
.coc-sec-title {
  font-size: 11px;
  font-weight: 700;
  color: #cbd5e1;
  letter-spacing: 0.04em;
}
.coc-tags-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px;
}
.coc-tag-note {
  font-size: 10px;
  font-weight: 500;
  color: #94a3b8;
}
.coc-tag-groups {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 6px;
}
.coc-tag-grp {
  display: grid;
  grid-template-columns: 52px 1fr;
  align-items: start;
  gap: 6px;
}
.coc-tag-cat {
  font-size: 10px;
  color: #94a3b8;
  padding-top: 3px;
}
.coc-tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.coc-tag-pill {
  padding: 2px 7px;
  border-radius: 99px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  font-size: 10.5px;
  cursor: pointer;
}
.coc-tag-pill.active {
  border-color: #f5c451;
  background: rgba(245, 196, 81, 0.20);
  color: #fef08a;
  font-weight: 700;
}
.coc-shell.alliance .coc-tag-pill.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.20);
  color: #e0f2fe;
}
.coc-tag-impact {
  margin-top: 7px;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(14, 165, 233, 0.10);
  border: 1px solid rgba(56, 189, 248, 0.25);
  font-size: 10.5px;
  color: #bae6fd;
  line-height: 1.42;
}
.coc-tag-impact b {
  color: #fde68a;
}

/* 底部固定栏 */
.coc-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 10px 18px;
  background: rgba(7, 12, 26, 0.96);
  border-top: 1px solid rgba(148, 163, 184, 0.20);
  flex-shrink: 0;
}
.coc-footer-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex-wrap: wrap;
}
.coc-summary-pill {
  padding: 4px 10px;
  border-radius: 99px;
  background: rgba(15, 23, 42, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.24);
  font-size: 11px;
  color: #cbd5e1;
}
.coc-status {
  font-size: 12px;
  color: #38bdf8;
}
.coc-footer-btns {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.coc-btn {
  padding: 7px 14px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.85);
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.coc-btn.gold {
  border-color: #f5c451;
  background: linear-gradient(135deg, rgba(245, 196, 81, 0.28), rgba(180, 118, 22, 0.24));
  color: #fef08a;
}
.coc-shell.alliance .coc-btn.gold {
  border-color: #38bdf8;
  background: linear-gradient(135deg, rgba(56, 189, 248, 0.26), rgba(14, 116, 144, 0.26));
  color: #e0f2fe;
}
.coc-btn.danger {
  border-color: rgba(248, 113, 113, 0.45);
  color: #fca5a5;
}
.coc-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.coc-btn.mini {
  padding: 5px 8px;
  font-size: 11px;
}
.coc-mini {
  padding: 3px 7px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.30);
  background: rgba(30, 41, 59, 0.72);
  color: #cbd5e1;
  font-size: 10px;
  cursor: pointer;
}
.coc-mini.gold {
  border-color: #f5c451;
  color: #fef08a;
  background: rgba(245, 196, 81, 0.16);
}
.coc-mini.danger {
  border-color: rgba(248, 113, 113, 0.45);
  color: #fca5a5;
}
.w-full {
  width: 100%;
}

/* 精致细滚动条 */
.coc-col::-webkit-scrollbar,
.coc-dock-grid::-webkit-scrollbar,
.coc-roster-list::-webkit-scrollbar {
  width: 5px;
}
.coc-col::-webkit-scrollbar-thumb,
.coc-dock-grid::-webkit-scrollbar-thumb,
.coc-roster-list::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.30);
  border-radius: 99px;
}

@media (max-width: 1180px) {
  .coc-body {
    grid-template-columns: 268px minmax(360px, 1fr) 348px;
  }
}
</style>
