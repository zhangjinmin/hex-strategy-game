/**
 * strategicV2/saveStoreV2.ts — 银河大战略 V2 多槽位存读档持久化库
 *
 * - 支持 1 个自动月度存档槽（autosave） + 8 个手动存档槽（slot_1..slot_8）
 * - 完整持久化 59 星系指标、全部舰队与 1×5 副官编制、180+ 在籍军官池、主角生涯、费沙外交与历史 IF 分岔
 * - 支持一键导出 JSON 备份文件与从 JSON 恢复，彻底杜绝刷新丢档风险
 */

import type { StrategicV2Engine } from './strategicEngineV2';
import {
  STRATEGIC_V2_SCENARIOS,
  type StrategicV2SaveData,
  type StrategicV2SaveMeta,
  type StrategicV2SaveSlot,
} from './types';

const STORAGE_KEY = 'logh_strategic_v2_saves_v1';
export const V2_MANUAL_SLOT_IDS = [
  'slot_1', 'slot_2', 'slot_3', 'slot_4',
  'slot_5', 'slot_6', 'slot_7', 'slot_8',
] as const;
export const V2_AUTOSAVE_SLOT_ID = 'autosave';

type SaveStoreMap = Record<string, StrategicV2SaveSlot>;

function readStoreMap(): SaveStoreMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as SaveStoreMap) : {};
  } catch {
    return {};
  }
}

function writeStoreMap(map: SaveStoreMap): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '浏览器本地存储空间不足' };
  }
}

function buildMetaFromData(
  slotId: string,
  data: StrategicV2SaveData,
  customLabel?: string,
): StrategicV2SaveMeta {
  const sc = STRATEGIC_V2_SCENARIOS.find((s) => s.id === data.scenarioId);
  const sysCount = data.systems.filter((s) => s.owner === data.playerFaction).length;
  const flCount = data.fleets.filter((f) => f.faction === data.playerFaction).length;
  const dateLabel = `宇宙历 ${data.year}年${data.month}月${data.day}日`;
  const isAutosave = slotId === V2_AUTOSAVE_SLOT_ID;
  const defaultLabel = isAutosave
    ? `自动存档 · ${data.career.admiral.name} (${data.year}.${data.month})`
    : `${data.career.admiral.name} · ${sc?.code ?? data.scenarioId} (${data.year}.${data.month})`;

  return {
    slotId,
    isAutosave,
    label: (customLabel && customLabel.trim()) ? customLabel.trim() : defaultLabel,
    savedAt: Date.now(),
    scenarioId: data.scenarioId,
    scenarioName: sc?.name ?? data.scenarioId,
    dateLabel,
    faction: data.playerFaction,
    protagonistName: data.career.admiral.name,
    protagonistImageId: data.career.admiral.imageId || '9000',
    protagonistCustomPortrait: data.career.admiral.customPortraitUrl,
    rankName: data.career.rankName,
    flagshipName: data.career.admiral.flagshipName || '制式旗舰',
    systemCount: sysCount,
    fleetCount: flCount,
    treasury: data.treasury[data.playerFaction] ?? 0,
    merits: data.career.merits ?? 0,
    historyForkCount: (data.historyForks || []).filter((h) => h.branch === 'if_fork').length,
    winnerFaction: data.winnerFaction ?? null,
  };
}

/** 列出全部 V2 存档元数据（自动存档置顶，其余按保存时间倒序） */
export function listSaveMetasV2(): StrategicV2SaveMeta[] {
  const map = readStoreMap();
  const list = Object.values(map)
    .filter((entry) => entry && entry.meta && entry.data && entry.data.version === 1)
    .map((entry) => entry.meta);
  list.sort((a, b) => {
    if (a.isAutosave !== b.isAutosave) return a.isAutosave ? -1 : 1;
    return b.savedAt - a.savedAt;
  });
  return list;
}

/** 获取指定槽位元数据 */
export function getSaveMetaV2(slotId: string): StrategicV2SaveMeta | null {
  const map = readStoreMap();
  return map[slotId]?.meta ?? null;
}

/** 是否存在至少 1 份 V2 存档 */
export function hasAnySaveV2(): boolean {
  return listSaveMetasV2().length > 0;
}

/** 返回最近保存的 V2 存档数量 */
export function getSaveCountV2(): number {
  return listSaveMetasV2().length;
}

/** 将当前战略引擎状态保存到指定槽位 */
export function saveCampaignToSlotV2(
  engine: StrategicV2Engine,
  slotId: string,
  customLabel?: string,
): { ok: boolean; meta?: StrategicV2SaveMeta; error?: string } {
  const data = engine.exportSaveData();
  const meta = buildMetaFromData(slotId, data, customLabel);
  const map = readStoreMap();
  map[slotId] = { meta, data };
  const res = writeStoreMap(map);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, meta };
}

/** 自动月度/战后存档（写入 autosave 槽） */
export function autosaveCampaignV2(engine: StrategicV2Engine): { ok: boolean; meta?: StrategicV2SaveMeta } {
  return saveCampaignToSlotV2(engine, V2_AUTOSAVE_SLOT_ID);
}

/** 读取指定槽位的完整存档数据 */
export function loadSaveDataFromSlotV2(slotId: string): StrategicV2SaveData | null {
  const map = readStoreMap();
  const entry = map[slotId];
  if (!entry || !entry.data || entry.data.version !== 1) return null;
  return JSON.parse(JSON.stringify(entry.data)) as StrategicV2SaveData;
}

/** 删除指定槽位存档 */
export function deleteSaveSlotV2(slotId: string): boolean {
  const map = readStoreMap();
  if (!map[slotId]) return false;
  delete map[slotId];
  return writeStoreMap(map).ok;
}

/** 导出指定槽位为可下载的 JSON 文本 */
export function exportSaveSlotJsonV2(slotId: string): string | null {
  const map = readStoreMap();
  const entry = map[slotId];
  if (!entry) return null;
  return JSON.stringify(entry, null, 2);
}

/** 从 JSON 备份文件导入至指定手动槽位 */
export function importSaveJsonToSlotV2(
  jsonText: string,
  targetSlotId: string,
): { ok: boolean; meta?: StrategicV2SaveMeta; error?: string } {
  try {
    const parsed = JSON.parse(jsonText);
    const rawData: StrategicV2SaveData | null =
      parsed?.version === 1
        ? parsed
        : (parsed?.data?.version === 1 ? parsed.data : null);
    if (!rawData || !Array.isArray(rawData.systems) || !rawData.career?.admiral) {
      return { ok: false, error: '文件格式无效：不是银河大战略 V2 存档文件' };
    }
    const label = typeof parsed?.meta?.label === 'string' ? parsed.meta.label : undefined;
    const meta = buildMetaFromData(targetSlotId, rawData, label);
    const map = readStoreMap();
    map[targetSlotId] = { meta, data: rawData };
    const res = writeStoreMap(map);
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, meta };
  } catch {
    return { ok: false, error: 'JSON 解析失败，请确认选择的是有效的 V2 存档备份文件' };
  }
}
