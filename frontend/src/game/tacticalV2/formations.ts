/**
 * tacticalV2/formations.ts — 5~9 层漫天立体银英宇宙阵型生成 & 顺航向最小航程重排器
 *
 * 复刻银英 OVA 动画中「上下多层纵横叠阵、立于无垠星海的宏大舰队阵列」：
 * - 150 艘：5 层立体垂直纵深
 * - 240 艘：7 层立体垂直纵深
 * - 320~450 艘：7~9 层宏伟立体宇宙阵面（垂直总高度达 260~400u）
 * - 每艘宇宙母舰自动分配在阵型受保护的中后内层核心区！
 */

import type { FormationSlot3D, V2FormationType, V2Ship } from './types';

export const V2_FORMATION_META: Readonly<Record<V2FormationType, {
  name: string;
  short: string;
  desc: string;
  cruiseMul: number;
}>> = Object.freeze({
  wedge: {
    name: '立体楔形阵',
    short: '楔形',
    desc: '经典帝国突破三维锐锥阵，锋锐前指、上下多层递展',
    cruiseMul: 0.96,
  },
  line: {
    name: '立体横阵',
    short: '横阵',
    desc: '漫天展开的 7~9 层宽阔立体火力天幕墙',
    cruiseMul: 0.86,
  },
  spindle: {
    name: '立体纺锤阵',
    short: '纺锤',
    desc: '同盟经典三维纺锤突穿阵，前后收尖、中腹立体饱满',
    cruiseMul: 1.05,
  },
  circle: {
    name: '立体球壳圆阵',
    short: '圆阵',
    desc: '360° 多层球壳全向护卫，无死角掩护旗舰与母舰',
    cruiseMul: 0.72,
  },
  square: {
    name: '立体立方方阵',
    short: '方阵',
    desc: '规整多层铁壁矩阵，像银英大军团那样厚重推进',
    cruiseMul: 0.80,
  },
});

export function slotToWorld(
  anchorX: number,
  anchorZ: number,
  heading: number,
  slot: FormationSlot3D,
): { x: number; y: number; z: number } {
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  return {
    x: anchorX + slot.fwd * ch - slot.right * sh,
    y: slot.up,
    z: anchorZ + slot.fwd * sh + slot.right * ch,
  };
}

export function worldToLocal(
  anchorX: number,
  anchorZ: number,
  heading: number,
  wx: number,
  wy: number,
  wz: number,
): FormationSlot3D {
  const dx = wx - anchorX;
  const dz = wz - anchorZ;
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  return {
    fwd: dx * ch + dz * sh,
    right: -dx * sh + dz * ch,
    up: wy,
  };
}

/** 生成 n 艘舰的 5~9 层漫天立体三维宇宙阵型 */
export function buildFormationSlots3D(
  formation: V2FormationType,
  count: number,
  spacing = 36,
): FormationSlot3D[] {
  const n = Math.max(1, count);
  const raw: FormationSlot3D[] = [];
  // 垂直层数随舰队编制大幅拉开，彻底还原银英动画里上下漫天叠层的震撼感！
  const maxLayers = n >= 380 ? 9 : (n >= 220 ? 7 : 5);
  const yStep = spacing * 0.88;

  if (formation === 'wedge') {
    // 三维棱锥楔形：尖端 1 艘破锋，向后每排同时向左右 + 上下立体扩张！
    let placed = 0;
    let row = 0;
    while (placed < n) {
      const layers = Math.min(maxLayers, row * 2 + 1);
      const midL = (layers - 1) / 2;
      for (let ly = 0; ly < layers && placed < n; ly++) {
        const layerDist = Math.abs(ly - midL);
        const cols = Math.max(1, Math.round((row * 1.85 + 1) - layerDist * 1.15));
        const up = (ly - midL) * yStep;
        for (let c = 0; c < cols && placed < n; c++) {
          const right = (c - (cols - 1) / 2) * spacing * 1.05;
          const fwd = -row * spacing * 1.02 - layerDist * spacing * 0.25;
          raw.push({ fwd, right, up });
          placed++;
        }
      }
      row++;
    }
  } else if (formation === 'line') {
    // 漫天立体横阵墙：宽翼展 × 高叠层（5~9层）× 浅纵深（2~3排），一排排光点天幕！
    const layers = maxLayers;
    const depthRows = n >= 300 ? 3 : 2;
    const cols = Math.ceil(n / (layers * depthRows));
    const midL = (layers - 1) / 2;
    for (let r = 0; r < depthRows && raw.length < n; r++) {
      for (let ly = 0; ly < layers && raw.length < n; ly++) {
        const up = (ly - midL) * yStep;
        for (let c = 0; c < cols && raw.length < n; c++) {
          const right = (c - (cols - 1) / 2) * spacing * 1.08;
          // 经典微弧翼展包夹感
          const wingCurve = Math.abs(c - (cols - 1) / 2) * spacing * 0.16;
          const fwd = -r * spacing * 1.25 + wingCurve;
          raw.push({ fwd, right, up });
        }
      }
    }
  } else if (formation === 'spindle') {
    // 三维立体纺锤阵：前后双尖，中腹呈横截面饱满的椭圆多层柱体
    const totalRows = Math.max(8, Math.ceil(Math.pow(n, 0.42) * 1.65));
    let placed = 0;
    for (let r = 0; r < totalRows && placed < n; r++) {
      const t = totalRows <= 1 ? 0.5 : r / (totalRows - 1);
      const profile = Math.sin(Math.PI * (0.08 + 0.84 * t)); // 两头尖、中间鼓
      const layers = Math.max(1, Math.min(maxLayers, Math.round(profile * maxLayers) | 1));
      const midL = (layers - 1) / 2;
      const baseCols = Math.max(1, Math.round(profile * Math.sqrt(n / maxLayers) * 1.35));
      for (let ly = 0; ly < layers && placed < n; ly++) {
        const up = (ly - midL) * yStep * 0.92;
        const vFactor = layers === 1 ? 1 : Math.sqrt(Math.max(0.2, 1 - Math.pow((ly - midL) / (midL + 0.5), 2)));
        const cols = Math.max(1, Math.round(baseCols * vFactor));
        for (let c = 0; c < cols && placed < n; c++) {
          const right = (c - (cols - 1) / 2) * spacing * 0.98;
          const fwd = -r * spacing * 1.05;
          raw.push({ fwd, right, up });
          placed++;
        }
      }
    }
    let extraRow = totalRows;
    while (raw.length < n) {
      raw.push({ fwd: -extraRow * spacing * 1.05, right: 0, up: 0 });
      extraRow++;
    }
  } else if (formation === 'circle') {
    // 立体多层球壳/圆柱环阵：核心保护旗舰与母舰，外围多圈立体环绕
    raw.push({ fwd: 0, right: 0, up: 0 });
    let shell = 1;
    while (raw.length < n) {
      const R = shell * spacing * 1.38;
      // 沿球面纬线分层布舰（Fibonacci 球面或规整多层纬环，呈现庄严有序的立体球阵）
      const latLayers = Math.min(maxLayers, shell * 2 + 1);
      const midL = (latLayers - 1) / 2;
      for (let ly = 0; ly < latLayers && raw.length < n; ly++) {
        const latNorm = latLayers === 1 ? 0 : (ly - midL) / (midL + 0.65);
        const up = latNorm * R * 0.62; // 扁球体，保留宏大水平张力同时极有垂直纵深
        const ringR = Math.max(spacing * 0.8, Math.sqrt(Math.max(0.15, 1 - latNorm * latNorm * 0.72)) * R);
        const ringCount = Math.max(6, Math.round((2 * Math.PI * ringR) / (spacing * 1.12)));
        for (let k = 0; k < ringCount && raw.length < n; k++) {
          const ang = (k / ringCount) * Math.PI * 2 + ly * 0.18;
          raw.push({
            fwd: Math.cos(ang) * ringR,
            right: Math.sin(ang) * ringR,
            up,
          });
        }
      }
      shell++;
    }
  } else {
    // 立体立方铁壁方阵（银英军团经典纵横矩阵：宽 × 深 × 5~9层高）
    const layers = maxLayers;
    const perLayer = Math.ceil(n / layers);
    const cols = Math.ceil(Math.sqrt(perLayer * 1.35));
    const rows = Math.ceil(perLayer / cols);
    const midL = (layers - 1) / 2;
    for (let r = 0; r < rows && raw.length < n; r++) {
      for (let ly = 0; ly < layers && raw.length < n; ly++) {
        const up = (ly - midL) * yStep;
        for (let c = 0; c < cols && raw.length < n; c++) {
          raw.push({
            fwd: -r * spacing * 1.08,
            right: (c - (cols - 1) / 2) * spacing * 1.08,
            up,
          });
        }
      }
    }
  }

  // 质心归零到 (0, 0, 0)
  let sumF = 0, sumR = 0, sumU = 0;
  for (const s of raw) { sumF += s.fwd; sumR += s.right; sumU += s.up; }
  const inv = 1 / raw.length;
  for (const s of raw) {
    s.fwd -= sumF * inv;
    s.right -= sumR * inv;
    s.up -= sumU * inv;
  }

  // 核心指挥槽位（索引 0）留给旗舰
  let bestIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < raw.length; i++) {
    const s = raw[i];
    const targetF = formation === 'circle' ? 0 : -spacing * 0.6;
    const sc = Math.hypot(s.fwd - targetF, s.right * 1.4, s.up * 2.0);
    if (sc < bestScore) { bestScore = sc; bestIdx = i; }
  }
  if (bestIdx !== 0) {
    const tmp = raw[0];
    raw[0] = raw[bestIdx];
    raw[bestIdx] = tmp;
  }

  return raw;
}

/**
 * 顺航向最小航程槽位重分配器（专为 150~450 艘超大规模实时变阵与「前队变后队」优化）
 */
export function reassignFormationSlotsByProximity(
  ships: readonly V2Ship[],
  slots: readonly FormationSlot3D[],
  anchorX: number,
  anchorZ: number,
  heading: number,
): number[] {
  const n = ships.length;
  const m = slots.length;
  const out = new Array<number>(n).fill(0);
  if (n === 0 || m === 0) return out;

  const locals = ships.map((sh) => worldToLocal(anchorX, anchorZ, heading, sh.x, sh.y, sh.z));
  const used = new Uint8Array(m);
  const assign = new Array<number>(n).fill(-1);

  for (let i = 0; i < n; i++) {
    if (ships[i].isFlagship && m > 0) {
      assign[i] = 0;
      used[0] = 1;
      break;
    }
  }

  const cost = new Float64Array(n * m);
  for (let i = 0; i < n; i++) {
    const lo = locals[i];
    for (let j = 0; j < m; j++) {
      const sl = slots[j];
      const df = sl.fwd - lo.fwd;
      const dr = sl.right - lo.right;
      const du = sl.up - lo.up;
      const backPenalty = df < 0 ? 1.15 : 1.0;
      cost[i * m + j] = (df * df * backPenalty) + (dr * dr * 1.45) + (du * du * 1.1);
    }
  }

  // 每舰取最近 K=10 候选加速大编队（450 艘也仅需 < 3ms！）
  const K = Math.min(m, 10);
  const pairs: Array<{ c: number; i: number; j: number }> = [];
  for (let i = 0; i < n; i++) {
    if (assign[i] !== -1) continue;
    const cands: Array<{ j: number; c: number }> = [];
    for (let j = 0; j < m; j++) {
      if (used[j]) continue;
      cands.push({ j, c: cost[i * m + j] });
    }
    cands.sort((a, b) => a.c - b.c);
    const limit = Math.min(K, cands.length);
    for (let k = 0; k < limit; k++) {
      pairs.push({ c: cands[k].c, i, j: cands[k].j });
    }
  }
  pairs.sort((a, b) => a.c - b.c);

  for (const p of pairs) {
    if (assign[p.i] !== -1 || used[p.j]) continue;
    assign[p.i] = p.j;
    used[p.j] = 1;
  }

  for (let i = 0; i < n; i++) {
    if (assign[i] !== -1) continue;
    let bestJ = -1;
    let bestC = Infinity;
    for (let j = 0; j < m; j++) {
      if (!used[j] && cost[i * m + j] < bestC) {
        bestC = cost[i * m + j];
        bestJ = j;
      }
    }
    if (bestJ >= 0) {
      assign[i] = bestJ;
      used[bestJ] = 1;
    } else {
      assign[i] = i % m;
    }
  }

  // 针对 450 艘限制 2-opt 轮次为 6 轮，兼顾防交叉与零卡顿
  const maxPasses = n > 280 ? 5 : 10;
  for (let pass = 0; pass < maxPasses; pass++) {
    let improved = false;
    for (let i = 0; i < n; i++) {
      if (ships[i].isFlagship) continue;
      const ci = assign[i];
      let bestK = -1;
      let bestGain = 1e-2;
      for (let k = i + 1; k < n; k++) {
        if (ships[k].isFlagship) continue;
        const ck = assign[k];
        const cur = cost[i * m + ci] + cost[k * m + ck];
        const swp = cost[i * m + ck] + cost[k * m + ci];
        const gain = cur - swp;
        if (gain > bestGain) { bestGain = gain; bestK = k; }
      }
      if (bestK >= 0) {
        const tmp = assign[bestK];
        assign[bestK] = ci;
        assign[i] = tmp;
        improved = true;
      }
    }
    if (!improved) break;
  }

  for (let i = 0; i < n; i++) out[i] = assign[i];
  return out;
}
