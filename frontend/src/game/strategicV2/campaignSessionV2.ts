/**
 * strategicV2/campaignSessionV2.ts — 跨页面持久化 V2 战略战役实例
 * 保证从 3D 银河星图进入 TacticalV2 亲自打完会战后返回星图时，战役状态、舰队与占领变化完整无缝承接！
 */

import { StrategicV2Engine } from './strategicEngineV2';
import type { CampaignStartConfig, StrategicScenarioOption, StrategicV2SaveData } from './types';
import type { V2Faction } from '../tacticalV2/types';

let activeCampaign: StrategicV2Engine | null = null;

export function getOrCreateCampaignV2(opts?: Partial<CampaignStartConfig>): StrategicV2Engine {
  if (!activeCampaign) {
    activeCampaign = new StrategicV2Engine(opts);
  }
  return activeCampaign;
}

export function startNewCampaignV2(
  scenarioOrConfig: StrategicScenarioOption['id'] | CampaignStartConfig,
  playerFaction?: V2Faction,
): StrategicV2Engine {
  const cfg: CampaignStartConfig = typeof scenarioOrConfig === 'string'
    ? { scenarioId: scenarioOrConfig, playerFaction: playerFaction ?? 'empire' }
    : scenarioOrConfig;
  activeCampaign = new StrategicV2Engine(cfg);
  return activeCampaign;
}

/** 从 V2 存读档快照完整恢复战役实例 */
export function restoreCampaignFromSaveV2(saveData: StrategicV2SaveData): StrategicV2Engine {
  const eng = new StrategicV2Engine({
    scenarioId: saveData.scenarioId,
    playerFaction: saveData.playerFaction,
  });
  eng.importSaveData(saveData);
  activeCampaign = eng;
  return eng;
}

export function hasActiveCampaignV2(): boolean {
  return activeCampaign !== null;
}

export function getActiveCampaignSummaryV2(): {
  scenarioId: StrategicScenarioOption['id'];
  dateLabel: string;
  protagonistName: string;
  rankName: string;
  faction: V2Faction;
} | null {
  if (!activeCampaign) return null;
  return {
    scenarioId: activeCampaign.scenarioId,
    dateLabel: activeCampaign.getDateLabel(),
    protagonistName: activeCampaign.career.admiral.name,
    rankName: activeCampaign.career.rankName,
    faction: activeCampaign.playerFaction,
  };
}

export function clearCampaignV2(): void {
  activeCampaign = null;
}
