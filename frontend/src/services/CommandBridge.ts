/**
 * CommandBridge — 指挥点系统在 BattleScene (Phaser) 和 CommandPanel (Vue) 之间的共享状态桥
 */
import { reactive } from 'vue';
import type { CPState } from './CommandPointSystem';
import type { BandwidthState } from './CommandBandwidthSystem';
import type { FormationType } from '../config/formations';
import type { TacticalOrderId } from '../game/battle/PlayerOrderLock';

export interface TacticalHudSnapshot {
  active: boolean;
  formation: FormationType;
  formationLockedSec: number;
  formationCooldownSec: number;
  autoDelegate: boolean;
  smartSlowMoEnabled: boolean;
  slowMoActive: boolean;
  momentum: number;
  ultimateName: string;
  ultimateReady: boolean;
  ultimateActiveSec: number;
  orders: Array<{
    id: TacticalOrderId;
    hotkey: string;
    name: string;
    shortDesc: string;
    cpCost: number;
    cooldownSec: number;
    activeSec: number;
    canCast: boolean;
  }>;
  telegraph: {
    fleetName: string;
    name: string;
    counterHint: string;
    remainSec: number;
    progress: number;
  } | null;
  lastCallout: {
    text: string;
    color: string;
    ts: number;
  } | null;
}

interface CommandBridgeState {
  visible: boolean;               // 命令面板是否显示
  cpState: CPState | null;        // 当前CP状态
  bwState: BandwidthState | null; // 指挥带宽状态（链路/频道）
  fleetAdmiralId: number;         // 当前玩家舰队的提督ID
  battleAdmiralIds: number[];     // 战场上所有提督ID
  selectedAbilityId: string | null; // 选中的命令ID
  pendingCallback: ((targetFleetId: number | null) => void) | null; // 完成选目标后的回调
  staffBriefing: string;          // 参谋敌情摘要（面板顶部一行；空串=无情报）
  hasVisibleTargets: boolean;     // [2a] 面板打开时"是否有可见敌方舰队" —— 4 个目标命令卡片置灰依据（07 §6）
  /**
   * [W5.2] UI → BattleScene 的「开关指挥点面板」请求计数（GameControls 的「⚡指挥点」按钮每次点击 +1）。
   * BattleScene 每帧消费（`_lastPanelToggleReq` 比对）后走**与空格键同一条**
   * `openCommandPanel()/closeCommandPanel()` 实现 ⇒ 键盘与按钮行为完全一致，无第二套逻辑。
   */
  panelToggleRequest: number;
  /** Phase 1 旗舰提督高频战术栏与前摇预警状态 */
  tacticalHud: TacticalHudSnapshot;
  tacticalHandlers: {
    onFormation?: (f: FormationType) => void;
    onOrder?: (id: TacticalOrderId) => void;
    onUltimate?: () => void;
    onToggleAuto?: () => void;
    onToggleSlowMo?: () => void;
    onDismissSlowMo?: () => void;
  };
}

export const commandBridge = reactive<CommandBridgeState>({
  visible: false,
  cpState: null,
  bwState: null,
  fleetAdmiralId: -1,
  battleAdmiralIds: [],
  selectedAbilityId: null,
  pendingCallback: null,
  staffBriefing: '',
  hasVisibleTargets: true,
  panelToggleRequest: 0,
  tacticalHud: {
    active: false,
    formation: 'wedge',
    formationLockedSec: 0,
    formationCooldownSec: 0,
    autoDelegate: false,
    smartSlowMoEnabled: true,
    slowMoActive: false,
    momentum: 0,
    ultimateName: '提督大招',
    ultimateReady: false,
    ultimateActiveSec: 0,
    orders: [],
    telegraph: null,
    lastCallout: null,
  },
  tacticalHandlers: {},
});
