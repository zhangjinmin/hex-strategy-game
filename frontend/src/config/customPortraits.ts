/**
 * customPortraits.ts — M0 生成的 32 张 90s 银英 OVA 风格原创男女军官头像清单
 *
 * 存放路径：frontend/src/assets/admirals/custom/{emp_m|emp_f|all_m|all_f}_{01..08}.jpg
 * 使用 Vite eager glob 自动收集，供 CustomOfficerCreator 建角器与随机新秀复用。
 */

import type { V2Faction } from '../game/tacticalV2/types';

export interface CustomPortraitEntry {
  id: string;
  faction: V2Faction;
  gender: 'male' | 'female';
  label: string;
  url: string;
}

const RAW_FILES = import.meta.glob('../assets/admirals/custom/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const GROUP_LABELS: Record<string, { faction: V2Faction; gender: 'male' | 'female'; cn: string }> = {
  emp_m: { faction: 'empire', gender: 'male', cn: '帝国男军官' },
  emp_f: { faction: 'empire', gender: 'female', cn: '帝国女军官' },
  all_m: { faction: 'alliance', gender: 'male', cn: '同盟男军官' },
  all_f: { faction: 'alliance', gender: 'female', cn: '同盟女军官' },
};

export function listCustomPortraits(filter?: {
  faction?: V2Faction;
  gender?: 'male' | 'female';
}): CustomPortraitEntry[] {
  const out: CustomPortraitEntry[] = [];
  for (const [path, url] of Object.entries(RAW_FILES)) {
    const m = /\/(emp_m|emp_f|all_m|all_f)_(\d+)\.jpg$/i.exec(path);
    if (!m) continue;
    const grp = GROUP_LABELS[m[1]];
    if (!grp) continue;
    if (filter?.faction && grp.faction !== filter.faction) continue;
    if (filter?.gender && grp.gender !== filter.gender) continue;
    out.push({
      id: `${m[1]}_${m[2]}`,
      faction: grp.faction,
      gender: grp.gender,
      label: `${grp.cn} #${m[2]}`,
      url,
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}
