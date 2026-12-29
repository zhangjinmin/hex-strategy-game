import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import type { FactionSchemeKey } from '../config/factionThemes';
import { DEFAULT_UI_FONT_ID, findFont } from '../services/fontManager';
import { updateBrainConfig } from '../game/brainV2';

export const useSettingsStore = defineStore('settings', () => {
  // ===== 音频 =====
  const musicVolume = ref(80);
  const sfxVolume = ref(100);
  const musicEnabled = ref(true);
  const sfxEnabled = ref(true);
  const musicTrack = ref('default');

  // ===== 界面 =====
  const briefingDisabled = ref(false);
  // UI 缩放因子（80%~140%）：全局统一放大按钮/菜单/文字，解决"文字太小"
  const uiScale = ref(100);
  /**
   * [v66] 界面字体：assets/fonts 下某个字体文件的文件名（见 services/fontManager.ts 的 FONT_CATALOG）。
   * [v99] 默认值改为 `DEFAULT_UI_FONT_ID`（得意黑）—— 原先默认是系统栈，在 Windows 上实际落到
   * **微软雅黑**，那是商业授权字体，不能作为项目默认依赖。空串仍保留为"系统字体"选项。
   */
  const uiFont = ref<string>(DEFAULT_UI_FONT_ID);
  /**
   * [v66] 字号独立缩放（100~140%）：**只放大文字**，不动间距与容器尺寸。
   * 与 uiScale（zoom，整体等比放大）分离 —— 用户抱怨"100% 字太小，但 120% 界面又太大"的正是这个。
   * 落地方式是全局 font-size: calc(Npx * var(--font-scale))，见 theme/tokens.css。
   */
  const fontScale = ref(120);

  // ===== 战场 =====
  // [2026-09-20] 原「战场显示」模式选择（星域棋盘 hex / 全息战术投影 crt / 3D 战场 3d /
  //   指挥制 command）已**整体删除**：后续玩法只有指挥制纯宇宙舰队战，其余三种模式的
  //   代码也已从 BattleScene / Battle3DOverlay / CrtRenderer 中移除。
  //   ⚠ 不要再引入 `battlefieldMode` —— 它会让"写了却不显示的代码"重新出现。
  /** 是否显示补给链可视化（补给圈/运输舰/链路）。默认开启，让玩家看清补给范围。 */
  const showSupplyChain = ref(true);
  /** 舰船模型档位：high=原始 ~5万面 / medium=LOD1 ~20% / low=LOD2 ~5%（离线减面产物，缺文件自动回落原始） */
  const shipModelDetail = ref<'high' | 'medium' | 'low'>('high');
  /**
   * 3D 战场画质档：high=现状观感（devicePixelRatio≤2 + 离屏 MSAA 4×）/
   * medium（dpr≤1.5 + MSAA 2×）/ low（dpr≤1 + 无 MSAA）。降低 3D 渲染分辨率与抗锯齿，缓解核显卡顿。
   * 语义 = **下一场战斗生效**（与 shipModelDetail 同规则：3D 层创建时读取一次，热切换需重建整层）。
   */
  const battle3dQuality = ref<'high' | 'medium' | 'low'>('high');
  /**
   * 3D 战场帧率保护：开启后实测帧时 EMA 持续超预算时，自动把多余实体退回光点层（保住帧率）。
   * [v12.1 C3] 默认 **true**（用户实机"帧数很低 / 打着打着就卡" ⇒ 兜底应默认开）；
   * 存量存档经 settingsVersion 迁移也会被置为 true（见 load()：ver<2 强制 true）。
   */
  const battle3dPerfGuard = ref(true);
  /** 3D 战场舰船航迹线显示模式：subtle=极淡优雅轨迹（默认开启）/ bright=高亮调试轨迹 / off=关闭 */
  const tacticalTrailMode = ref<'subtle' | 'bright' | 'off'>('subtle');
  /** 3D 战场显示帧率：开启时在 3D 容器一角显示极简实时 FPS，用于对比调档前后。默认关。 */
  const battle3dShowFps = ref(false);
  /**
   * [v4 开场动画] 开场（切片传送入场）的**特效形式**：
   *   · `'door'`   = 传送门（能量块组装 / 消散；用户实机反馈"门的观感更好" ⇒ 默认）
   *   · `'sphere'` = 六边形能量球（用户认可其质量，**保留**）
   *   · `'off'`    = 关闭（**不建任何特效对象、不聚焦、不暂停**，舰队照常显示）
   * 语义 = **下一场战斗生效**（与 battle3dQuality / shipModelDetail 同规则：3D 层创建时读取一次，
   * 热切换需重建整层）。存量存档经 settingsVersion 迁移一律回落 `'door'`（见 load()）。
   */
  const entryFxStyle = ref<'door' | 'sphere' | 'off'>('door');

  // ===== 战略星图显示模式 =====
  // 'universe' 宇宙模式：无悬浮板，纯星际状态（全息沙盘原始观感）—— 默认模式
  // 'holo' 悬浮板：四角三维竖牌（垂直托盘、随地图侧转、暂停回正+微浮动）
  const starmapDisplayMode = ref<'universe' | 'holo'>('universe');

  // ===== 势力配色方案 =====
  const factionColorScheme = ref<FactionSchemeKey>('default');

  // ===== 外部 AI 大脑热插拔（五大职责域独立开关，兼容本机 Ollama / DeepSeek / OpenAI） =====
  const aiEnabled = ref(false);
  const apiKey = ref('');
  const apiModel = ref('qwen2.5:14b');
  const apiUrl = ref('http://127.0.0.1:11434/v1');
  const aiTimeoutMs = ref(4500);
  const aiDomainStrategy = ref(true);
  const aiDomainTactical = ref(true);
  const aiDomainDialogue = ref(true);
  const aiDomainPlanetEvent = ref(true);
  const aiDomainHistorian = ref(true);

  const syncBrainRuntime = () => {
    updateBrainConfig({
      enabled: aiEnabled.value,
      baseUrl: apiUrl.value,
      apiKey: apiKey.value,
      model: apiModel.value,
      timeoutMs: aiTimeoutMs.value,
      domains: {
        strategicAndTactical: aiDomainStrategy.value || aiDomainTactical.value,
        supremeStrategy: aiDomainStrategy.value,
        tacticalCommander: aiDomainTactical.value,
        dialogueAndCouncil: aiDomainDialogue.value,
        planetEventDirector: aiDomainPlanetEvent.value,
        warHistorian: aiDomainHistorian.value,
      },
    });
  };

  // ===== 持久化 =====
  const STORAGE_KEY = 'logh_settings';

  const load = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        // [v12.1 C3] 设置结构版本：用于把存量存档迁移到新的默认值（缺字段的旧档视为 ver=1）。
        const ver = data.settingsVersion ?? 1;
        musicVolume.value = data.musicVolume ?? 80;
        sfxVolume.value = data.sfxVolume ?? 100;
        musicEnabled.value = data.musicEnabled ?? true;
        sfxEnabled.value = data.sfxEnabled ?? true;
        musicTrack.value = data.musicTrack ?? 'default';
        showSupplyChain.value = data.showSupplyChain ?? true;
        // 白名单校验：非法值回落 'high'（不静默降画质）
        shipModelDetail.value = (data.shipModelDetail === 'high' || data.shipModelDetail === 'medium' || data.shipModelDetail === 'low')
          ? data.shipModelDetail
          : 'high';
        // 3D 战场性能档（白名单校验：非法值回落 'high'，不静默降画质）
        battle3dQuality.value = (data.battle3dQuality === 'high' || data.battle3dQuality === 'medium' || data.battle3dQuality === 'low')
          ? data.battle3dQuality
          : 'high';
        battle3dPerfGuard.value = ver < 2 ? true : (data.battle3dPerfGuard ?? true);
        battle3dShowFps.value = data.battle3dShowFps ?? false;
        tacticalTrailMode.value = (data.tacticalTrailMode === 'subtle' || data.tacticalTrailMode === 'bright' || data.tacticalTrailMode === 'off')
          ? data.tacticalTrailMode
          : 'subtle';
        // [v4] 开场动画形式：白名单校验，非法/缺失（ver<3 存量档）一律回落 'door'（默认传送门）
        entryFxStyle.value = (data.entryFxStyle === 'door' || data.entryFxStyle === 'sphere' || data.entryFxStyle === 'off')
          ? data.entryFxStyle
          : 'door';
        factionColorScheme.value = data.factionColorScheme ?? 'default';
        // 尊重已保存的模式（旧存档里的 'holo' 也保留）；无存储值时默认 'universe'
        starmapDisplayMode.value = (data.starmapDisplayMode === 'universe' || data.starmapDisplayMode === 'holo')
          ? data.starmapDisplayMode
          : 'universe';
        aiEnabled.value = Boolean(data.aiEnabled ?? false);
        apiKey.value = data.apiKey ?? '';
        apiModel.value = data.apiModel ?? 'qwen2.5:14b';
        apiUrl.value = data.apiUrl ?? 'http://127.0.0.1:11434/v1';
        aiTimeoutMs.value = Number.isFinite(Number(data.aiTimeoutMs))
          ? Math.max(1500, Math.min(15000, Number(data.aiTimeoutMs)))
          : 4500;
        aiDomainStrategy.value = data.aiDomainStrategy ?? (data.aiDomainTactical ?? true);
        aiDomainTactical.value = data.aiDomainTactical ?? true;
        aiDomainDialogue.value = data.aiDomainDialogue ?? true;
        aiDomainPlanetEvent.value = data.aiDomainPlanetEvent ?? true;
        aiDomainHistorian.value = data.aiDomainHistorian ?? true;
        briefingDisabled.value = data.briefingDisabled ?? false;
        uiScale.value = data.uiScale ?? 100;
        // [v66] 字体：值非法（用户删了字体文件 / 手改存档）一律回落默认，不静默用错字体。
        // [v99] 不再有"系统字体"选项（用户口径：列表里只列具体字体）。
        //   因此：空串（老存档的"未设置"）、历史遗留的 `'system'`、以及查不到的 id
        //   全部收敛到默认字体 —— 没有第四种状态需要保留。
        {
          const raw = typeof data.uiFont === 'string' ? data.uiFont : DEFAULT_UI_FONT_ID;
          uiFont.value = findFont(raw) ? raw : DEFAULT_UI_FONT_ID;
        }
        // 字号缩放：钳制到 100~140（100 以下没有意义，且会让本来就小的字更难看清）
        {
          const raw = Number(data.fontScale);
          fontScale.value = Number.isFinite(raw) ? Math.min(140, Math.max(100, raw)) : 120;
        }
      }
    } catch { /* ignore */ }
  };

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        settingsVersion: 3,   // [v4] 2 → 3：新增 entryFxStyle（存量档 ver<3 ⇒ 回落 'door'）
        // [v66] uiFont / fontScale 不占用版本号迁移：缺字段时直接回落默认（字体=系统、字号=120%），
        //   保持 ver=3 以免打乱台架 entryDoorSim.cjs 对 settingsVersion 的断言。
        musicVolume: musicVolume.value,
        sfxVolume: sfxVolume.value,
        musicEnabled: musicEnabled.value,
        sfxEnabled: sfxEnabled.value,
        musicTrack: musicTrack.value,
        showSupplyChain: showSupplyChain.value,
        shipModelDetail: shipModelDetail.value,
        battle3dQuality: battle3dQuality.value,
        battle3dPerfGuard: battle3dPerfGuard.value,
        battle3dShowFps: battle3dShowFps.value,
        tacticalTrailMode: tacticalTrailMode.value,
        entryFxStyle: entryFxStyle.value,
        factionColorScheme: factionColorScheme.value,
        starmapDisplayMode: starmapDisplayMode.value,
        aiEnabled: aiEnabled.value,
        apiKey: apiKey.value,
        apiModel: apiModel.value,
        apiUrl: apiUrl.value,
        aiTimeoutMs: aiTimeoutMs.value,
        aiDomainStrategy: aiDomainStrategy.value,
        aiDomainTactical: aiDomainTactical.value,
        aiDomainDialogue: aiDomainDialogue.value,
        aiDomainPlanetEvent: aiDomainPlanetEvent.value,
        aiDomainHistorian: aiDomainHistorian.value,
        briefingDisabled: briefingDisabled.value,
        uiScale: uiScale.value,
        uiFont: uiFont.value,
        fontScale: fontScale.value,
      }));
    } catch { /* ignore */ }
  };

  // 自动持久化 & 实时同步 M5 LLMBrain 配置
  watch([
    musicVolume, sfxVolume, musicEnabled, sfxEnabled, musicTrack, factionColorScheme,
    starmapDisplayMode, briefingDisabled, uiScale, uiFont, fontScale,
    aiEnabled, apiKey, apiModel, apiUrl, aiTimeoutMs,
    aiDomainStrategy, aiDomainTactical, aiDomainDialogue, aiDomainPlanetEvent, aiDomainHistorian,
    showSupplyChain, shipModelDetail, battle3dQuality, battle3dPerfGuard, battle3dShowFps, tacticalTrailMode, entryFxStyle,
  ], () => {
    save();
    syncBrainRuntime();
  }, { deep: true });

  // 初始化加载
  load();
  syncBrainRuntime();

  const resetDefaults = () => {
    musicVolume.value = 80;
    sfxVolume.value = 100;
    musicEnabled.value = true;
    sfxEnabled.value = true;
    musicTrack.value = 'default';
    showSupplyChain.value = true;   // 修复：原实现漏重置该项
    shipModelDetail.value = 'high';
    battle3dQuality.value = 'high';
    battle3dPerfGuard.value = true;   // [v12.1 C3] 与默认值一致（帧率保护默认开）
    battle3dShowFps.value = false;
    tacticalTrailMode.value = 'subtle';
    entryFxStyle.value = 'door';      // [v4] 恢复默认：传送门开场动画
    factionColorScheme.value = 'default';
    starmapDisplayMode.value = 'universe';
    aiEnabled.value = false;
    apiKey.value = '';
    apiModel.value = 'qwen2.5:14b';
    apiUrl.value = 'http://127.0.0.1:11434/v1';
    aiTimeoutMs.value = 4500;
    aiDomainStrategy.value = true;
    aiDomainTactical.value = true;
    aiDomainDialogue.value = true;
    aiDomainPlanetEvent.value = true;
    aiDomainHistorian.value = true;
    syncBrainRuntime();
    briefingDisabled.value = false;
    uiScale.value = 100;
    uiFont.value = DEFAULT_UI_FONT_ID;
    fontScale.value = 120;
  };

  /**
   * 读取舰船模型档位。
   *  ⚠️ 必须用**函数**而不是直接暴露 ref 读值：本仓 pinia 3.0.4 + TS 4.9.5 下 setup store 的
   *  ref 字段在类型层未被解包（实测类型为 `{ value; [RefSymbol] }`，运行时 pinia 已解包为纯值），
   *  直接 `useSettingsStore().shipModelDetail` 拿到的是错类型，下游只能用 as any 压回去。
   *  返回值是普通函数 → 类型原样透传，调用方拿到正确的字面量联合类型，无需任何断言。
   */
  const getShipModelDetailValue = (): 'high' | 'medium' | 'low' => shipModelDetail.value;

  /** 3D 战场性能三项：同样用函数 getter 透传正确类型（理由见 getShipModelDetailValue）。 */
  const getBattle3dQualityValue = (): 'high' | 'medium' | 'low' => battle3dQuality.value;
  const getBattle3dPerfGuardValue = (): boolean => battle3dPerfGuard.value;
  const getBattle3dShowFpsValue = (): boolean => battle3dShowFps.value;
  const getTacticalTrailModeValue = (): 'subtle' | 'bright' | 'off' => tacticalTrailMode.value;
  /** [v4] 开场动画形式 —— 同样用函数 getter 透传正确类型（理由见 getShipModelDetailValue）。 */
  const getEntryFxStyleValue = (): 'door' | 'sphere' | 'off' => entryFxStyle.value;

  return {
    musicVolume, sfxVolume, musicEnabled, sfxEnabled, musicTrack,
    showSupplyChain,
    shipModelDetail,
    getShipModelDetailValue,
    battle3dQuality,
    battle3dPerfGuard,
    battle3dShowFps,
    tacticalTrailMode,
    entryFxStyle,
    getBattle3dQualityValue,
    getBattle3dPerfGuardValue,
    getBattle3dShowFpsValue,
    getTacticalTrailModeValue,
    getEntryFxStyleValue,
    factionColorScheme,
    starmapDisplayMode,
    aiEnabled, apiKey, apiModel, apiUrl, aiTimeoutMs,
    aiDomainStrategy, aiDomainTactical, aiDomainDialogue, aiDomainPlanetEvent, aiDomainHistorian,
    syncBrainRuntime,
    briefingDisabled, uiScale, uiFont, fontScale,
    load, save, resetDefaults,
  };
});
