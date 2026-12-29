/**
 * strategicV2/starCatalogV2.ts — 银河英雄传说 4EX 全 59 星系多行星天体设定库
 *
 * 数据考据来源：
 * - 全部 58 座银英星系的 97 颗实名行星与要塞直接考据提取自《银河英雄传说 4EX》原版数据（G4XCONST.DAT / G4XSNR00.DAT）；
 * - 太阳系（id=99 地球）完整收录水星、金星、地球（含月球）、火星、木星、土星（巨型光环）、天王星、海王星八大行星；
 * - 为单殖民星星系补齐真实天文学伴星（气态巨星 / 冰环巨星 / 岩质伴星），确保全银河 59 星系皆具备 2~8 颗动态公转天体。
 */

import type { GalacticRegion, PlanetBodyV2, StarSpectralClass } from './types';

export interface StarSystemAstroEntry {
  starName: string;
  starClass: StarSpectralClass;
  starColorHex: number;
  region: GalacticRegion;
  primaryPlanetId: string;
  planets: PlanetBodyV2[];
}

export const STAR_CATALOG_V2: Record<number, StarSystemAstroEntry> = {
  1: {
    starName: "阿尔提纳主星 (A2V)",
    starClass: 'A',
    starColorHex: 0xe0f2fe,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys1_iserlohn',
    planets: [
      { id: 'sys1_p1', name: "阿尔提纳 I", subtitle: "内轨灼热无大气岩星", orbitIndex: 1, kind: 'lava', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe85d2a, size: 0.72, orbitRadius: 13.5, orbitSpeed: 0.74, orbitPhase: 1.2, orbitTilt: 0.05 },
      { id: 'sys1_iserlohn', name: "伊谢尔伦要塞", subtitle: "60km 重液态金属人工要塞 · 雷神之锤", orbitIndex: 2, kind: 'iserlohn', habitable: true, loreEco: 0, loreDef: 55000, colorHex: 0x94a3b8, size: 1.36, orbitRadius: 22.0, orbitSpeed: 0.42, orbitPhase: 3.6, orbitTilt: 0.02, landmark: 'iserlohn' },
      { id: 'sys1_p3', name: "阿尔提纳 IV", subtitle: "外轨冰晶荒漠观测星", orbitIndex: 3, kind: 'ice', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xa5d8ff, size: 0.96, orbitRadius: 32.5, orbitSpeed: 0.24, orbitPhase: 5.2, orbitTilt: -0.04 },
    ],
  },
  2: {
    starName: "迪亚马特主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys2_p1',
    planets: [
      { id: 'sys2_p1', name: "拉姆", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 67, loreDef: 1500, colorHex: 0xa5d8ff, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.777, orbitTilt: -0.021 },
      { id: 'sys2_p2', name: "安夏尔", subtitle: "干燥高原矿业星", orbitIndex: 2, kind: 'desert', habitable: true, loreEco: 67, loreDef: 1500, colorHex: 0xd99b52, size: 0.89, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.479, orbitTilt: 0.015 },
      { id: 'sys2_c3', name: "迪亚马特 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 3.178, orbitTilt: 0.021, hasRing: true },
    ],
  },
  3: {
    starName: "梵佛利特主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys3_p1',
    planets: [
      { id: 'sys3_p1', name: "卡托布拉", subtitle: "干燥高原矿业星", orbitIndex: 1, kind: 'desert', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0xd99b52, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.888, orbitTilt: -0.016 },
      { id: 'sys3_c2', name: "梵佛利特 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.326, orbitTilt: 0.045 },
    ],
  },
  4: {
    starName: "艾尔雷斯海姆主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys4_p1',
    planets: [
      { id: 'sys4_p1', name: "坦姆斯", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 135, loreDef: 1000, colorHex: 0xa5d8ff, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 6.276, orbitTilt: 0.007 },
      { id: 'sys4_c2', name: "艾尔雷斯海姆 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.801, orbitTilt: 0.032 },
      { id: 'sys4_c3', name: "艾尔雷斯海姆 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.969, orbitTilt: 0.014, hasRing: true },
    ],
  },
  5: {
    starName: "达贡主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys5_p1',
    planets: [
      { id: 'sys5_p1', name: "卡布其兰加", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 0.179, orbitTilt: 0.052 },
      { id: 'sys5_c2', name: "达贡 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 2.499, orbitTilt: 0.048 },
      { id: 'sys5_c3', name: "达贡 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 4.7, orbitTilt: 0.002 },
    ],
  },
  6: {
    starName: "亚斯提主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys6_p3',
    planets: [
      { id: 'sys6_p1', name: "奥特拉·哈希斯", subtitle: "宜居农工行星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 40, loreDef: 1500, colorHex: 0x5c9e72, size: 0.88, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 6.05, orbitTilt: 0.008 },
      { id: 'sys6_p2', name: "阿斯贝伦", subtitle: "宜居农工行星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 40, loreDef: 1500, colorHex: 0x5c9e72, size: 0.88, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.95, orbitTilt: 0.025 },
      { id: 'sys6_p3', name: "乌格利特", subtitle: "重工业熔岩采矿星", orbitIndex: 3, kind: 'lava', habitable: true, loreEco: 54, loreDef: 1500, colorHex: 0xe85d2a, size: 0.88, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.659, orbitTilt: 0.051 },
    ],
  },
  7: {
    starName: "帕兰提亚主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys7_p1',
    planets: [
      { id: 'sys7_p1', name: "盖尔柯波特", subtitle: "宜居农工行星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0x5c9e72, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.72, orbitTilt: -0.013 },
      { id: 'sys7_c2', name: "帕兰提亚 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.94, orbitTilt: 0.058 },
    ],
  },
  8: {
    starName: "多利亚主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'alliance_arm',
    primaryPlanetId: 'sys8_p2',
    planets: [
      { id: 'sys8_p1', name: "波伊欧迪亚", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 540, loreDef: 3500, colorHex: 0x38bdf8, size: 0.92, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.068, orbitTilt: 0.011 },
      { id: 'sys8_p2', name: "提尔摩布莱", subtitle: "海洋群岛殖民星", orbitIndex: 2, kind: 'ocean', habitable: true, loreEco: 540, loreDef: 11000, colorHex: 0x38bdf8, size: 0.92, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.721, orbitTilt: -0.033 },
      { id: 'sys8_c3', name: "多利亚 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.296, orbitTilt: 0.051, hasRing: true },
    ],
  },
  9: {
    starName: "艾尔法西尔主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'alliance_arm',
    primaryPlanetId: 'sys9_p1',
    planets: [
      { id: 'sys9_p1', name: "艾斯特雷马德勒", subtitle: "宜居农工行星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 810, loreDef: 3500, colorHex: 0x5c9e72, size: 0.94, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 4.735, orbitTilt: -0.029 },
      { id: 'sys9_p2', name: "艾尔·法西尔", subtitle: "重工业熔岩采矿星", orbitIndex: 2, kind: 'lava', habitable: true, loreEco: 810, loreDef: 3500, colorHex: 0xe85d2a, size: 0.94, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.446, orbitTilt: 0.0 },
      { id: 'sys9_c3', name: "艾尔法西尔 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.221, orbitTilt: -0.022 },
    ],
  },
  10: {
    starName: "艾尔根主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'alliance_arm',
    primaryPlanetId: 'sys10_p1',
    planets: [
      { id: 'sys10_p1', name: "香波尔", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 1350, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.99, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.36, orbitTilt: 0.04 },
      { id: 'sys10_p2', name: "沃夫·马纳夫", subtitle: "宜居农工行星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 810, loreDef: 3500, colorHex: 0x5c9e72, size: 0.94, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.045, orbitTilt: -0.058 },
      { id: 'sys10_p3', name: "梅赫勒普", subtitle: "极地冰原资源星", orbitIndex: 3, kind: 'ice', habitable: true, loreEco: 1080, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.97, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 3.718, orbitTilt: -0.009 },
    ],
  },
  11: {
    starName: "希瓦主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'alliance_arm',
    primaryPlanetId: 'sys11_p1',
    planets: [
      { id: 'sys11_p1', name: "密特拉", subtitle: "宜居农工行星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0x5c9e72, size: 1.01, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.076, orbitTilt: -0.03 },
      { id: 'sys11_p2', name: "吉维", subtitle: "重工业熔岩采矿星", orbitIndex: 2, kind: 'lava', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0xe85d2a, size: 1.01, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 6.139, orbitTilt: 0.059 },
      { id: 'sys11_c3', name: "希瓦 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 2.533, orbitTilt: -0.057, hasRing: true },
    ],
  },
  12: {
    starName: "杰姆希德主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'alliance_arm',
    primaryPlanetId: 'sys12_p1',
    planets: [
      { id: 'sys12_p1', name: "塔夫提·杰姆希德", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 2025, loreDef: 3500, colorHex: 0xa5d8ff, size: 1.04, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.18, orbitTilt: 0.035 },
      { id: 'sys12_p2', name: "卡法", subtitle: "海洋群岛殖民星", orbitIndex: 2, kind: 'ocean', habitable: true, loreEco: 2025, loreDef: 3500, colorHex: 0x38bdf8, size: 1.04, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.836, orbitTilt: 0.002 },
      { id: 'sys12_c3', name: "杰姆希德 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 6.158, orbitTilt: 0.002 },
    ],
  },
  13: {
    starName: "凯利姆主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'alliance_arm',
    primaryPlanetId: 'sys13_p1',
    planets: [
      { id: 'sys13_p1', name: "奈布提斯", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 2430, loreDef: 6000, colorHex: 0x38bdf8, size: 1.07, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.11, orbitTilt: 0.057 },
      { id: 'sys13_p2', name: "伊杰克恩", subtitle: "海洋群岛殖民星", orbitIndex: 2, kind: 'ocean', habitable: true, loreEco: 2430, loreDef: 6000, colorHex: 0x38bdf8, size: 1.07, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.202, orbitTilt: -0.032 },
      { id: 'sys13_c3', name: "凯利姆 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 4.55, orbitTilt: 0.057 },
    ],
  },
  14: {
    starName: "巴拉特主星 (F5V)",
    starClass: 'F',
    starColorHex: 0xe8f5ff,
    region: 'alliance_arm',
    primaryPlanetId: 'sys14_heinessen',
    planets: [
      { id: 'sys14_p1', name: "提尔纽森", subtitle: "巴拉特第III行星 · 工业军港", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 2700, loreDef: 6000, colorHex: 0x5c9e72, size: 1.08, orbitRadius: 15.0, orbitSpeed: 0.62, orbitPhase: 1.1, orbitTilt: 0.03 },
      { id: 'sys14_heinessen', name: "海尼森", subtitle: "同盟首都 · 女神的首饰 12 卫星", orbitIndex: 2, kind: 'capital_alliance', habitable: true, loreEco: 8775, loreDef: 11000, colorHex: 0x4db8ff, size: 1.38, orbitRadius: 22.5, orbitSpeed: 0.44, orbitPhase: 3.4, orbitTilt: 0.02, landmark: 'artemis_necklace' },
      { id: 'sys14_p3', name: "希流纳加尔", subtitle: "巴拉特第V行星 · 农业补给星", orbitIndex: 3, kind: 'ocean', habitable: true, loreEco: 2025, loreDef: 3500, colorHex: 0x38bdf8, size: 1.04, orbitRadius: 30.2, orbitSpeed: 0.3, orbitPhase: 5.3, orbitTilt: -0.03 },
      { id: 'sys14_p4', name: "巴拉特 VI", subtitle: "外轨气态巨星 · 氦-3 补给采集带", orbitIndex: 4, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.56, orbitRadius: 39.5, orbitSpeed: 0.19, orbitPhase: 0.6, orbitTilt: 0.05 },
    ],
  },
  15: {
    starName: "巴拉特外围主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'alliance_arm',
    primaryPlanetId: 'sys15_p1',
    planets: [
      { id: 'sys15_p1', name: "乌格利特", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.425, orbitTilt: -0.046 },
      { id: 'sys15_p2', name: "拉特波特", subtitle: "极地冰原资源星", orbitIndex: 2, kind: 'ice', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0xa5d8ff, size: 0.89, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 5.648, orbitTilt: 0.004 },
      { id: 'sys15_c3', name: "巴拉特外围 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.738, orbitTilt: -0.006 },
    ],
  },
  16: {
    starName: "兰提马利欧主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'alliance_arm',
    primaryPlanetId: 'sys16_p2',
    planets: [
      { id: 'sys16_p1', name: "拉提哥斯特", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 3500, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 0.154, orbitTilt: -0.015 },
      { id: 'sys16_p2', name: "史文特维特", subtitle: "海洋群岛殖民星", orbitIndex: 2, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 6000, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.183, orbitTilt: -0.058 },
      { id: 'sys16_p3', name: "耶罗维特", subtitle: "极地冰原资源星", orbitIndex: 3, kind: 'ice', habitable: true, loreEco: 135, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.89, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.297, orbitTilt: -0.054 },
    ],
  },
  17: {
    starName: "里欧瓦尔提主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'alliance_arm',
    primaryPlanetId: 'sys17_p1',
    planets: [
      { id: 'sys17_p1', name: "艾洛优·托·摩利诺", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 2295, loreDef: 3500, colorHex: 0x38bdf8, size: 1.06, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.102, orbitTilt: -0.036 },
      { id: 'sys17_p2', name: "卡希纳", subtitle: "极地冰原资源星", orbitIndex: 2, kind: 'ice', habitable: true, loreEco: 2295, loreDef: 3500, colorHex: 0xa5d8ff, size: 1.06, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.634, orbitTilt: 0.053 },
      { id: 'sys17_c3', name: "里欧瓦尔提 IV", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 3, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 5.14, orbitTilt: 0.028 },
    ],
  },
  18: {
    starName: "佛尔塞提主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'alliance_arm',
    primaryPlanetId: 'sys18_p1',
    planets: [
      { id: 'sys18_p1', name: "奈菲尔卡布塔哈", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0xe85d2a, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.365, orbitTilt: -0.041 },
      { id: 'sys18_c2', name: "佛尔塞提 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 0.627, orbitTilt: -0.004 },
      { id: 'sys18_c3', name: "佛尔塞提 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 3.888, orbitTilt: -0.031, hasRing: true },
    ],
  },
  19: {
    starName: "梅尔阿迪特主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'alliance_arm',
    primaryPlanetId: 'sys19_p1',
    planets: [
      { id: 'sys19_p1', name: "帕弗拉维", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 4.047, orbitTilt: -0.044 },
      { id: 'sys19_c2', name: "梅尔阿迪特 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.081, orbitTilt: -0.043 },
    ],
  },
  20: {
    starName: "流卡斯主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'alliance_arm',
    primaryPlanetId: 'sys20_p1',
    planets: [
      { id: 'sys20_p1', name: "维特利亚", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 2025, loreDef: 3500, colorHex: 0x38bdf8, size: 1.04, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.796, orbitTilt: -0.053 },
      { id: 'sys20_c2', name: "流卡斯 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 6.123, orbitTilt: 0.008 },
      { id: 'sys20_c3', name: "流卡斯 IV", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 3, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 3.07, orbitTilt: 0.006 },
    ],
  },
  21: {
    starName: "干瓦多主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'alliance_arm',
    primaryPlanetId: 'sys21_p1',
    planets: [
      { id: 'sys21_p1', name: "乌尔瓦希", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 1215, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.98, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.135, orbitTilt: -0.033 },
      { id: 'sys21_p2', name: "布鲁拉瓦斯", subtitle: "海洋群岛殖民星", orbitIndex: 2, kind: 'ocean', habitable: true, loreEco: 1215, loreDef: 3500, colorHex: 0x38bdf8, size: 0.98, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.744, orbitTilt: -0.026 },
      { id: 'sys21_c3', name: "干瓦多 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 4.766, orbitTilt: 0.066 },
    ],
  },
  22: {
    starName: "波列维特主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'fezzan_corridor',
    primaryPlanetId: 'sys22_p1',
    planets: [
      { id: 'sys22_p1', name: "路西安娜", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 135, loreDef: 6000, colorHex: 0xe85d2a, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.298, orbitTilt: 0.025 },
      { id: 'sys22_c2', name: "波列维特 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.423, orbitTilt: 0.015 },
    ],
  },
  23: {
    starName: "罗佛登主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'alliance_arm',
    primaryPlanetId: 'sys23_p1',
    planets: [
      { id: 'sys23_p1', name: "基贝隆", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 405, loreDef: 6000, colorHex: 0x38bdf8, size: 0.91, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.543, orbitTilt: 0.03 },
      { id: 'sys23_p2', name: "鲁特米拉", subtitle: "海洋群岛殖民星", orbitIndex: 2, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 11000, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 0.719, orbitTilt: 0.023 },
      { id: 'sys23_c3', name: "罗佛登 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 3.945, orbitTilt: 0.041 },
    ],
  },
  24: {
    starName: "艾略赛拉主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'alliance_arm',
    primaryPlanetId: 'sys24_p1',
    planets: [
      { id: 'sys24_p1', name: "艾克泰恩", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 2025, loreDef: 3500, colorHex: 0x38bdf8, size: 1.04, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 0.993, orbitTilt: -0.002 },
      { id: 'sys24_c2', name: "艾略赛拉 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.67, orbitTilt: -0.058 },
    ],
  },
  25: {
    starName: "塔纳特斯主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'alliance_arm',
    primaryPlanetId: 'sys25_p1',
    planets: [
      { id: 'sys25_p1', name: "艾可尼亚", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 2160, loreDef: 3500, colorHex: 0xa5d8ff, size: 1.05, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.064, orbitTilt: -0.055 },
      { id: 'sys25_p2', name: "马斯吉特", subtitle: "海洋群岛殖民星", orbitIndex: 2, kind: 'ocean', habitable: true, loreEco: 2160, loreDef: 3500, colorHex: 0x38bdf8, size: 1.05, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 0.096, orbitTilt: 0.003 },
      { id: 'sys25_c3', name: "塔纳特斯 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 5.864, orbitTilt: -0.008 },
    ],
  },
  26: {
    starName: "尚达路亚主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'alliance_arm',
    primaryPlanetId: 'sys26_p1',
    planets: [
      { id: 'sys26_p1', name: "爱尔艾利斯", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0xa5d8ff, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.684, orbitTilt: -0.014 },
      { id: 'sys26_c2', name: "尚达路亚 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.631, orbitTilt: 0.006 },
      { id: 'sys26_c3', name: "尚达路亚 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 5.92, orbitTilt: 0.026 },
    ],
  },
  27: {
    starName: "舒伯勒主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'alliance_arm',
    primaryPlanetId: 'sys27_p1',
    planets: [
      { id: 'sys27_p1', name: "亚历修格", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 0.133, orbitTilt: -0.038 },
      { id: 'sys27_c2', name: "舒伯勒 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 0.642, orbitTilt: 0.022 },
      { id: 'sys27_c3', name: "舒伯勒 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 1.506, orbitTilt: 0.054, hasRing: true },
    ],
  },
  28: {
    starName: "巴米利恩主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'alliance_arm',
    primaryPlanetId: 'sys28_p1',
    planets: [
      { id: 'sys28_p1', name: "蒙米勒优", subtitle: "宜居农工行星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 1080, loreDef: 3500, colorHex: 0x5c9e72, size: 0.97, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 4.993, orbitTilt: -0.02 },
      { id: 'sys28_c2', name: "巴米利恩 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.635, orbitTilt: -0.022 },
    ],
  },
  29: {
    starName: "费沙主星 (F8V)",
    starClass: 'F',
    starColorHex: 0xd1fae5,
    region: 'fezzan_corridor',
    primaryPlanetId: 'sys29_fezzan',
    planets: [
      { id: 'sys29_p1', name: "费沙 II", subtitle: "内轨熔炼矿业岩星", orbitIndex: 1, kind: 'lava', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe85d2a, size: 0.76, orbitRadius: 13.5, orbitSpeed: 0.7, orbitPhase: 0.5, orbitTilt: 0.04 },
      { id: 'sys29_fezzan', name: "费沙", subtitle: "自治领首都 · 银河金融商贸枢纽", orbitIndex: 2, kind: 'fezzan', habitable: true, loreEco: 16200, loreDef: 1000, colorHex: 0x34d399, size: 1.36, orbitRadius: 22.0, orbitSpeed: 0.44, orbitPhase: 3.5, orbitTilt: 0.02, landmark: 'fezzan' },
      { id: 'sys29_p3', name: "费沙 V", subtitle: "外轨翡翠冰环巨星 · 自由港补给圈", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x5eead4, size: 1.48, orbitRadius: 33.5, orbitSpeed: 0.22, orbitPhase: 5.4, orbitTilt: 0.07, hasRing: true },
    ],
  },
  30: {
    starName: "达希利主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'alliance_arm',
    primaryPlanetId: 'sys30_p1',
    planets: [
      { id: 'sys30_p1', name: "巴拉斯", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 810, loreDef: 11000, colorHex: 0xe85d2a, size: 0.94, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.189, orbitTilt: -0.01 },
      { id: 'sys30_c2', name: "达希利 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 6.053, orbitTilt: -0.02 },
      { id: 'sys30_c3', name: "达希利 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 2.702, orbitTilt: -0.032, hasRing: true },
    ],
  },
  31: {
    starName: "特利普勒主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'alliance_arm',
    primaryPlanetId: 'sys31_p1',
    planets: [
      { id: 'sys31_p1', name: "帕尔梅兰", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0xa5d8ff, size: 1.01, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.406, orbitTilt: -0.022 },
      { id: 'sys31_c2', name: "特利普勒 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.073, orbitTilt: -0.039 },
      { id: 'sys31_c3', name: "特利普勒 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.277, orbitTilt: -0.024 },
    ],
  },
  32: {
    starName: "伦比尼主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'fezzan_corridor',
    primaryPlanetId: 'sys32_p1',
    planets: [
      { id: 'sys32_p1', name: "卡斯提里奥内", subtitle: "宜居农工行星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 135, loreDef: 1500, colorHex: 0x5c9e72, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.283, orbitTilt: 0.026 },
      { id: 'sys32_c2', name: "伦比尼 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 6.202, orbitTilt: -0.06 },
    ],
  },
  33: {
    starName: "巴拉特路普主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'fezzan_corridor',
    primaryPlanetId: 'sys33_p1',
    planets: [
      { id: 'sys33_p1', name: "普尔夏·斯克达", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 135, loreDef: 1000, colorHex: 0x38bdf8, size: 0.89, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.027, orbitTilt: -0.0 },
      { id: 'sys33_c2', name: "巴拉特路普 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 2.152, orbitTilt: -0.036 },
    ],
  },
  34: {
    starName: "艾森赫尔兹主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'fezzan_corridor',
    primaryPlanetId: 'sys34_p1',
    planets: [
      { id: 'sys34_p1', name: "维斯特法利亚", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 675, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.93, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.185, orbitTilt: 0.008 },
      { id: 'sys34_p2', name: "迪沙乌", subtitle: "温带大陆殖民星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 675, loreDef: 3500, colorHex: 0x5c9e72, size: 0.93, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.034, orbitTilt: -0.057 },
      { id: 'sys34_c3', name: "艾森赫尔兹 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 3.275, orbitTilt: 0.028 },
    ],
  },
  35: {
    starName: "莱格尔主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'alliance_arm',
    primaryPlanetId: 'sys35_p1',
    planets: [
      { id: 'sys35_p1', name: "马格·多雷德", subtitle: "海洋群岛殖民星", orbitIndex: 1, kind: 'ocean', habitable: true, loreEco: 2160, loreDef: 3500, colorHex: 0x38bdf8, size: 1.05, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.206, orbitTilt: 0.052 },
      { id: 'sys35_c2', name: "莱格尔 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 5.02, orbitTilt: -0.059 },
      { id: 'sys35_c3', name: "莱格尔 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.955, orbitTilt: 0.034 },
    ],
  },
  36: {
    starName: "艾克哈特主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'fezzan_corridor',
    primaryPlanetId: 'sys36_p1',
    planets: [
      { id: 'sys36_p1', name: "札克斯·寇布尔克", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 1080, loreDef: 3500, colorHex: 0x5c9e72, size: 0.97, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.297, orbitTilt: -0.003 },
      { id: 'sys36_c2', name: "艾克哈特 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.741, orbitTilt: -0.016 },
    ],
  },
  37: {
    starName: "艾森福特主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'fezzan_corridor',
    primaryPlanetId: 'sys37_p1',
    planets: [
      { id: 'sys37_p1', name: "达尔姆修塔特", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 2160, loreDef: 3500, colorHex: 0xe85d2a, size: 1.05, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 4.174, orbitTilt: 0.037 },
      { id: 'sys37_c2', name: "艾森福特 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 0.998, orbitTilt: -0.029 },
    ],
  },
  38: {
    starName: "夏亨主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'empire_arm',
    primaryPlanetId: 'sys38_p1',
    planets: [
      { id: 'sys38_p1', name: "舒瓦兹堡", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0xa5d8ff, size: 1.01, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.733, orbitTilt: 0.035 },
      { id: 'sys38_c2', name: "夏亨 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 2.516, orbitTilt: -0.052 },
    ],
  },
  39: {
    starName: "哈恩主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'empire_arm',
    primaryPlanetId: 'sys39_p1',
    planets: [
      { id: 'sys39_p1', name: "札尔菲尔特", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 1350, loreDef: 3500, colorHex: 0x5c9e72, size: 0.99, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 6.062, orbitTilt: 0.002 },
      { id: 'sys39_c2', name: "哈恩 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 6.139, orbitTilt: -0.03 },
    ],
  },
  40: {
    starName: "佛尔根主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'empire_arm',
    primaryPlanetId: 'sys40_p1',
    planets: [
      { id: 'sys40_p1', name: "亚凡哈尔", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 540, loreDef: 3500, colorHex: 0x5c9e72, size: 0.92, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.275, orbitTilt: -0.011 },
      { id: 'sys40_p2', name: "梵斯提德", subtitle: "温带大陆殖民星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 540, loreDef: 3500, colorHex: 0x5c9e72, size: 0.92, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.572, orbitTilt: -0.008 },
      { id: 'sys40_p3', name: "流格恩", subtitle: "重工业熔岩采矿星", orbitIndex: 3, kind: 'lava', habitable: true, loreEco: 540, loreDef: 3500, colorHex: 0xe85d2a, size: 0.92, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 5.02, orbitTilt: 0.025 },
    ],
  },
  41: {
    starName: "亚姆立扎主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys41_p1',
    planets: [
      { id: 'sys41_p1', name: "克莱因盖尔特", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 675, loreDef: 3500, colorHex: 0xe85d2a, size: 0.93, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.361, orbitTilt: -0.029 },
      { id: 'sys41_p2', name: "多维尔格", subtitle: "温带大陆殖民星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 540, loreDef: 3500, colorHex: 0x5c9e72, size: 0.92, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.022, orbitTilt: 0.041 },
      { id: 'sys41_p3', name: "摩尔根", subtitle: "温带大陆殖民星", orbitIndex: 3, kind: 'terrestrial', habitable: true, loreEco: 675, loreDef: 3500, colorHex: 0x5c9e72, size: 0.93, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 1.086, orbitTilt: 0.004 },
    ],
  },
  42: {
    starName: "波顿主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'iserlohn_corridor',
    primaryPlanetId: 'sys42_p1',
    planets: [
      { id: 'sys42_p1', name: "波尔索伦", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 810, loreDef: 3500, colorHex: 0x5c9e72, size: 0.94, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.576, orbitTilt: -0.016 },
      { id: 'sys42_p2', name: "比尔罗斯特", subtitle: "温带大陆殖民星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 810, loreDef: 3500, colorHex: 0x5c9e72, size: 0.94, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.564, orbitTilt: 0.057 },
      { id: 'sys42_p3', name: "艾尔维斯", subtitle: "温带大陆殖民星", orbitIndex: 3, kind: 'terrestrial', habitable: true, loreEco: 810, loreDef: 3500, colorHex: 0x5c9e72, size: 0.94, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 5.266, orbitTilt: -0.04 },
    ],
  },
  43: {
    starName: "华天倍尔克主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'empire_arm',
    primaryPlanetId: 'sys43_p1',
    planets: [
      { id: 'sys43_p1', name: "布连亥姆", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 1080, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.97, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.261, orbitTilt: -0.057 },
      { id: 'sys43_p2', name: "卡尔修塔特", subtitle: "温带大陆殖民星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 1080, loreDef: 3500, colorHex: 0x5c9e72, size: 0.97, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 5.349, orbitTilt: 0.056 },
      { id: 'sys43_c3', name: "华天倍尔克 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.448, orbitTilt: 0.025, hasRing: true },
    ],
  },
  44: {
    starName: "艾尔曼托夫贝尔主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'empire_arm',
    primaryPlanetId: 'sys44_p1',
    planets: [
      { id: 'sys44_p1', name: "巴顿·杜拉哈", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 1890, loreDef: 3500, colorHex: 0x5c9e72, size: 1.03, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.29, orbitTilt: 0.0 },
      { id: 'sys44_c2', name: "艾尔曼托夫贝尔 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.744, orbitTilt: -0.048 },
      { id: 'sys44_c3', name: "艾尔曼托夫贝尔 IV", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 3, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.334, orbitTilt: -0.02 },
    ],
  },
  45: {
    starName: "威廉斯坦主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'empire_arm',
    primaryPlanetId: 'sys45_p1',
    planets: [
      { id: 'sys45_p1', name: "雷欧波德修塔特", subtitle: "干燥高原矿业星", orbitIndex: 1, kind: 'desert', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0xd99b52, size: 1.01, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.101, orbitTilt: 0.029 },
      { id: 'sys45_p2', name: "格拉兹", subtitle: "干燥高原矿业星", orbitIndex: 2, kind: 'desert', habitable: true, loreEco: 1350, loreDef: 3500, colorHex: 0xd99b52, size: 0.99, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.889, orbitTilt: -0.009 },
      { id: 'sys45_c3', name: "威廉斯坦 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.678, orbitTilt: -0.066, hasRing: true },
    ],
  },
  46: {
    starName: "基佛伊萨主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'empire_arm',
    primaryPlanetId: 'sys46_p2',
    planets: [
      { id: 'sys46_p1', name: "格尔米修", subtitle: "要塞化防卫卫星（城防 30,000）", orbitIndex: 1, kind: 'sub_fortress', habitable: true, loreEco: 0, loreDef: 30000, colorHex: 0x9aa9be, size: 1.12, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 5.946, orbitTilt: -0.032 },
      { id: 'sys46_p2', name: "史鲁兹亥姆", subtitle: "温带大陆殖民星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 1350, loreDef: 6000, colorHex: 0x5c9e72, size: 0.99, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 2.571, orbitTilt: -0.038 },
      { id: 'sys46_p3', name: "格拉赫伦", subtitle: "重工业熔岩采矿星", orbitIndex: 3, kind: 'lava', habitable: true, loreEco: 1215, loreDef: 6000, colorHex: 0xe85d2a, size: 0.98, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.402, orbitTilt: 0.044 },
    ],
  },
  47: {
    starName: "优兹黑姆主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'empire_arm',
    primaryPlanetId: 'sys47_p1',
    planets: [
      { id: 'sys47_p1', name: "罗斯巴哈", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0xe85d2a, size: 1.01, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.523, orbitTilt: -0.052 },
      { id: 'sys47_c2', name: "优兹黑姆 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.988, orbitTilt: -0.04 },
      { id: 'sys47_c3', name: "优兹黑姆 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 6.052, orbitTilt: -0.052 },
    ],
  },
  48: {
    starName: "香陶主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'empire_arm',
    primaryPlanetId: 'sys48_p1',
    planets: [
      { id: 'sys48_p1', name: "艾斯林格", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 1350, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.99, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.119, orbitTilt: -0.013 },
      { id: 'sys48_p2', name: "克内斯道夫", subtitle: "极地冰原资源星", orbitIndex: 2, kind: 'ice', habitable: true, loreEco: 1350, loreDef: 3500, colorHex: 0xa5d8ff, size: 0.99, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 1.245, orbitTilt: 0.025 },
      { id: 'sys48_p3', name: "冯特诺伊", subtitle: "干燥高原矿业星", orbitIndex: 3, kind: 'desert', habitable: true, loreEco: 1350, loreDef: 3500, colorHex: 0xd99b52, size: 0.99, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 1.49, orbitTilt: -0.023 },
    ],
  },
  49: {
    starName: "布朗胥百克主星 (K2V)",
    starClass: 'K',
    starColorHex: 0xffd79a,
    region: 'empire_arm',
    primaryPlanetId: 'sys49_geiersburg',
    planets: [
      { id: 'sys49_geiersburg', name: "秃鹰之城", subtitle: "45km 帝国第二人工要塞 · 秃鹰之钩", orbitIndex: 1, kind: 'geiersburg', habitable: true, loreEco: 0, loreDef: 50000, colorHex: 0x7c8fa6, size: 1.32, orbitRadius: 16.5, orbitSpeed: 0.54, orbitPhase: 2.8, orbitTilt: 0.03, landmark: 'geiersburg' },
      { id: 'sys49_p2', name: "维斯塔兰特", subtitle: "贵族领工业重镇（200万人口）", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0x5c9e72, size: 1.08, orbitRadius: 25.0, orbitSpeed: 0.36, orbitPhase: 0.7, orbitTilt: -0.03 },
      { id: 'sys49_p3', name: "卓恩道夫", subtitle: "布朗胥百克公爵直辖星", orbitIndex: 3, kind: 'desert', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0xd99b52, size: 1.02, orbitRadius: 33.2, orbitSpeed: 0.24, orbitPhase: 4.9, orbitTilt: 0.04 },
    ],
  },
  50: {
    starName: "艾尔提纳主星 (GV)",
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'empire_arm',
    primaryPlanetId: 'sys50_p1',
    planets: [
      { id: 'sys50_p1', name: "赫塞·卡歇尔", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 2160, loreDef: 3500, colorHex: 0x5c9e72, size: 1.05, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 6.145, orbitTilt: 0.049 },
      { id: 'sys50_c2', name: "艾尔提纳 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.241, orbitTilt: 0.061 },
    ],
  },
  51: {
    starName: "特拉巴哈主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'empire_arm',
    primaryPlanetId: 'sys51_p1',
    planets: [
      { id: 'sys51_p1', name: "霍赫基尔希", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 1755, loreDef: 3500, colorHex: 0xe85d2a, size: 1.02, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.797, orbitTilt: -0.006 },
      { id: 'sys51_p2', name: "维登贝尔克", subtitle: "重工业熔岩采矿星", orbitIndex: 2, kind: 'lava', habitable: true, loreEco: 1755, loreDef: 3500, colorHex: 0xe85d2a, size: 1.02, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 0.575, orbitTilt: -0.048 },
      { id: 'sys51_c3', name: "特拉巴哈 IV", subtitle: "外轨冰环气态巨星 · 无人采集带", orbitIndex: 3, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.38, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 4.134, orbitTilt: 0.039, hasRing: true },
    ],
  },
  52: {
    starName: "立典亥姆主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'empire_arm',
    primaryPlanetId: 'sys52_p1',
    planets: [
      { id: 'sys52_p1', name: "丘斯特林", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 1620, loreDef: 6000, colorHex: 0xa5d8ff, size: 1.01, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 4.845, orbitTilt: -0.05 },
      { id: 'sys52_p2', name: "艾克穆尔", subtitle: "温带大陆殖民星", orbitIndex: 2, kind: 'terrestrial', habitable: true, loreEco: 1620, loreDef: 3500, colorHex: 0x5c9e72, size: 1.01, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.147, orbitTilt: 0.045 },
      { id: 'sys52_c3', name: "立典亥姆 IV", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 3, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 2.834, orbitTilt: 0.036 },
    ],
  },
  53: {
    starName: "佛雷亚主星 (MV)",
    starClass: 'M',
    starColorHex: 0xfca5a5,
    region: 'empire_arm',
    primaryPlanetId: 'sys53_p1',
    planets: [
      { id: 'sys53_p1', name: "尼佛亥姆", subtitle: "极地冰原资源星", orbitIndex: 1, kind: 'ice', habitable: true, loreEco: 2025, loreDef: 6000, colorHex: 0xa5d8ff, size: 1.04, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 1.072, orbitTilt: -0.051 },
      { id: 'sys53_p2', name: "兰登贝尔克", subtitle: "要塞化防卫卫星（城防 30,000）", orbitIndex: 2, kind: 'sub_fortress', habitable: true, loreEco: 0, loreDef: 30000, colorHex: 0x9aa9be, size: 1.12, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.573, orbitTilt: -0.029 },
      { id: 'sys53_c3', name: "佛雷亚 IV", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 3, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 0.961, orbitTilt: -0.052 },
    ],
  },
  54: {
    starName: "马尔巴哈主星 (AV)",
    starClass: 'A',
    starColorHex: 0xdbeafe,
    region: 'empire_arm',
    primaryPlanetId: 'sys54_p1',
    planets: [
      { id: 'sys54_p1', name: "明顿", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 2970, loreDef: 3500, colorHex: 0x5c9e72, size: 1.12, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 3.707, orbitTilt: -0.009 },
      { id: 'sys54_c2', name: "马尔巴哈 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 5.511, orbitTilt: 0.028 },
    ],
  },
  55: {
    starName: "立希登拉德主星 (FV)",
    starClass: 'F',
    starColorHex: 0xfef3c7,
    region: 'empire_arm',
    primaryPlanetId: 'sys55_p1',
    planets: [
      { id: 'sys55_p1', name: "爱尔辛根", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 4320, loreDef: 3500, colorHex: 0x5c9e72, size: 1.2, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 0.018, orbitTilt: -0.025 },
      { id: 'sys55_c2', name: "立希登拉德 III", subtitle: "外轨气态巨星 · 氦-3 燃料库", orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.44, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 4.666, orbitTilt: 0.068 },
    ],
  },
  56: {
    starName: "瓦尔哈拉主星 (G1V)",
    starClass: 'G',
    starColorHex: 0xfff0c4,
    region: 'empire_arm',
    primaryPlanetId: 'sys56_odin',
    planets: [
      { id: 'sys56_p1', name: "厄斯格尔兹", subtitle: "帝国重工业与舰队军港星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 1620, loreDef: 6000, colorHex: 0x5c9e72, size: 1.06, orbitRadius: 15.0, orbitSpeed: 0.62, orbitPhase: 0.9, orbitTilt: 0.03 },
      { id: 'sys56_odin', name: "奥丁", subtitle: "银河帝国首都 · 新无忧宫", orbitIndex: 2, kind: 'capital_empire', habitable: true, loreEco: 4455, loreDef: 3500, colorHex: 0xe8c47a, size: 1.4, orbitRadius: 22.8, orbitSpeed: 0.42, orbitPhase: 3.2, orbitTilt: 0.02, landmark: 'odin' },
      { id: 'sys56_p3', name: "优格德拉希尔", subtitle: "贵族农林花园行星", orbitIndex: 3, kind: 'ocean', habitable: true, loreEco: 1620, loreDef: 6000, colorHex: 0x38bdf8, size: 1.04, orbitRadius: 30.8, orbitSpeed: 0.29, orbitPhase: 5.1, orbitTilt: -0.03 },
      { id: 'sys56_p4', name: "瓦尔哈拉 V", subtitle: "外轨金环气态巨星 · 皇家禁猎外环", orbitIndex: 4, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe6c786, size: 1.54, orbitRadius: 40.0, orbitSpeed: 0.18, orbitPhase: 2.2, orbitTilt: 0.07, hasRing: true },
    ],
  },
  57: {
    starName: "马林道夫主星 (KV)",
    starClass: 'K',
    starColorHex: 0xfdba74,
    region: 'empire_arm',
    primaryPlanetId: 'sys57_p1',
    planets: [
      { id: 'sys57_p1', name: "泰勒珍修塔特", subtitle: "重工业熔岩采矿星", orbitIndex: 1, kind: 'lava', habitable: true, loreEco: 2430, loreDef: 3500, colorHex: 0xe85d2a, size: 1.07, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 2.961, orbitTilt: -0.056 },
      { id: 'sys57_c2', name: "马林道夫 III", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 2, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 3.114, orbitTilt: 0.055 },
    ],
  },
  58: {
    starName: "卡斯特路普主星 (BV)",
    starClass: 'B',
    starColorHex: 0xbae6fd,
    region: 'empire_arm',
    primaryPlanetId: 'sys58_p1',
    planets: [
      { id: 'sys58_p1', name: "凯尼希格拉兹", subtitle: "温带大陆殖民星", orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 3375, loreDef: 3500, colorHex: 0x5c9e72, size: 1.15, orbitRadius: 12.5, orbitSpeed: 0.72, orbitPhase: 4.743, orbitTilt: -0.057 },
      { id: 'sys58_c2', name: "卡斯特路普 III", subtitle: "远轨冰巨星 · 无人观测站", orbitIndex: 2, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x67c8e8, size: 1.15, orbitRadius: 20.3, orbitSpeed: 0.58, orbitPhase: 5.091, orbitTilt: -0.017 },
      { id: 'sys58_c3', name: "卡斯特路普 IV", subtitle: "无大气岩质伴星 · 自动信标站", orbitIndex: 3, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x9ca3af, size: 0.74, orbitRadius: 28.1, orbitSpeed: 0.44, orbitPhase: 4.332, orbitTilt: 0.002 },
    ],
  },
  99: {
    starName: "太阳 · Sol (G2V)",
    starClass: 'G',
    starColorHex: 0xffe49e,
    region: 'solar_frontier',
    primaryPlanetId: 'sol_3',
    planets: [
      { id: 'sol_1', name: "水星", subtitle: "太阳系第1行星 · 内轨焦灼岩星", orbitIndex: 1, kind: 'barren', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xa8a29e, size: 0.56, orbitRadius: 11.0, orbitSpeed: 0.92, orbitPhase: 0.4, orbitTilt: 0.04 },
      { id: 'sol_2', name: "金星", subtitle: "太阳系第2行星 · 浓硫酸云层行星", orbitIndex: 2, kind: 'venus', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe9c46a, size: 0.86, orbitRadius: 15.2, orbitSpeed: 0.68, orbitPhase: 2.1, orbitTilt: 0.03 },
      { id: 'sol_3', name: "地球", subtitle: "太阳系第3行星 · 荒废人类母星（十三日战争废墟 · 含月球）", orbitIndex: 3, kind: 'earth', habitable: true, loreEco: 420, loreDef: 1500, colorHex: 0xc9a75c, size: 1.05, orbitRadius: 20.0, orbitSpeed: 0.52, orbitPhase: 4.2, orbitTilt: 0.02, hasMoon: true, landmark: 'earth' },
      { id: 'sol_4', name: "火星", subtitle: "太阳系第4行星 · 赤红峡谷行星", orbitIndex: 4, kind: 'mars', habitable: false, loreEco: 120, loreDef: 500, colorHex: 0xd65f38, size: 0.78, orbitRadius: 24.8, orbitSpeed: 0.41, orbitPhase: 1.1, orbitTilt: 0.04 },
      { id: 'sol_5', name: "木星", subtitle: "太阳系第5行星 · 巨型条纹气态巨星", orbitIndex: 5, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd9a06c, size: 1.85, orbitRadius: 31.5, orbitSpeed: 0.27, orbitPhase: 5.1, orbitTilt: 0.03 },
      { id: 'sol_6', name: "土星", subtitle: "太阳系第6行星 · 金沙巨型光环行星", orbitIndex: 6, kind: 'ringed_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xe8cd8c, size: 1.62, orbitRadius: 39.2, orbitSpeed: 0.2, orbitPhase: 2.8, orbitTilt: 0.08, hasRing: true },
      { id: 'sol_7', name: "天王星", subtitle: "太阳系第7行星 · 青色倾斜冰巨星", orbitIndex: 7, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x7dd3fc, size: 1.24, orbitRadius: 46.2, orbitSpeed: 0.15, orbitPhase: 0.7, orbitTilt: 0.06 },
      { id: 'sol_8', name: "海王星", subtitle: "太阳系第8行星 · 深钴蓝风暴冰巨星", orbitIndex: 8, kind: 'ice_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0x3b82f6, size: 1.2, orbitRadius: 52.0, orbitSpeed: 0.11, orbitPhase: 3.9, orbitTilt: 0.05 },
    ],
  },
};

export function getStarAstroEntry(systemId: number, fallbackName: string): StarSystemAstroEntry {
  const hit = STAR_CATALOG_V2[systemId];
  if (hit) {
    return { ...hit, planets: hit.planets.map((p) => ({ ...p })) };
  }
  return {
    starName: `${fallbackName}主星 (GV)`,
    starClass: 'G',
    starColorHex: 0xfde68a,
    region: 'empire_arm',
    primaryPlanetId: `sys${systemId}_p1`,
    planets: [
      { id: `sys${systemId}_p1`, name: `${fallbackName} I`, subtitle: '殖民行星', orbitIndex: 1, kind: 'terrestrial', habitable: true, loreEco: 500, loreDef: 1500, colorHex: 0x5c9e72, size: 1.0, orbitRadius: 14, orbitSpeed: 0.55, orbitPhase: 0.8, orbitTilt: 0.03 },
      { id: `sys${systemId}_p2`, name: `${fallbackName} II`, subtitle: '外轨气态巨星', orbitIndex: 2, kind: 'gas_giant', habitable: false, loreEco: 0, loreDef: 0, colorHex: 0xd8a878, size: 1.4, orbitRadius: 24, orbitSpeed: 0.28, orbitPhase: 3.6, orbitTilt: -0.04 },
    ],
  };
}
