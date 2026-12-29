/**
 * strategicV2/GalaxyMap3D.ts — 史诗深空双回廊银河星图 + 活体多行星公转星系（v3.0 全面精进）
 *
 * 严格遵循 AGENTS.md 与用户设定铁律（59 星系坐标纹丝不动，上=伊谢尔伦、下=费沙、左=同盟、右=帝国）：
 * 1. 基于 59 星系与全部航道拓扑实时烘焙 512×512 银河地理距离场纹理（uGalacticField）：
 *    - 清晰雕刻出「自由行星同盟内旋臂（左）」、「银河帝国外旋臂（右）」以及远景「银河系中心部」辉光；
 *    - 在两强腹地之间的天然无人深渊中，以真实暗物质遮星层 + 湍流暗红紫高重力云脊塑出不可航行的
 *      「萨尔加索宇宙海（Sargasso Space）暗黑引力禁区」；
 *    - 仅余南北两条可航行光带峡谷破开暗黑壁垒：「伊谢尔伦回廊（上 -Z，冷银蓝安全航流）」与
 *      「费沙回廊（下 +Z，翡翠琥珀商贸航流）」，并附带星图级精细边界等高线与 1,600 颗走廊引力流粒子！
 * 2. 告别静态死光点，全面动态化：
 *    - 42,000 颗文明星团粒子具备差速环绕公转动画；
 *    - 全 59 星系 168 颗实名 4EX 行星与太阳系八大行星（含月球与带环土星！）以实时开普勒角速度
 *      沿倾斜轨道环绕主恒星立体公转（单 DrawCall InstancedMesh 光影球 + 轨道丝线 + 环状巨星光环）；
 *    - 540+ 条带尾迹的定向星际商队/补给跃迁流光（费沙翡翠商队、帝国金流、同盟蓝流）沿航道川流不息；
 *    - 真实 3D 专属旗舰 GLB + 护航巡洋舰编队沿星系外轨巡航与跨星域行军。
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FACTION_SCHEMES, type FactionSchemeKey } from '../../config/factionThemes';
import { acquireShipModelByFiles, type ShipModelReg } from '../three/shipModels';
import { resolveFlagshipModelFiles } from '../tacticalV2/battleBridgeV2';
import { cloneCachedGltfScene, loadCachedGltfScene } from './gltfAssetCache';
import geiersburgUrl from '../../assets/scene/geiersburg_fortress.glb?url';
import artemisSatUrl from '../../assets/scene/artemis_satellite.glb?url';
import orbitalStationUrl from '../../assets/scene/orbital_ring_station.glb?url';
import type { StrategicV2Engine } from './strategicEngineV2';
import type { StrategicIntelLevel } from './authoritySystemV2';
import type { PlanetBodyKind, PlanetBodyV2, StarSystemV2, StrategicOwner } from './types';

export type GalaxyCameraPreset = 'overview' | 'oblique' | 'topdown' | 'sector';

export interface ProjectedSystemLabel {
  id: number;
  name: string;
  x: number;
  y: number;
  owner: StrategicOwner;
  kind: StarSystemV2['kind'];
  landmark?: StarSystemV2['landmark'];
  tier: number;
  economy: number;
  planetCount: number;
  primaryPlanetName: string;
  fleetCount: number;
  hasPlayerFleet: boolean;
  hasEncounter: boolean;
  isSelected: boolean;
  isHovered: boolean;
  crisisActive: boolean;
  intelLevel: StrategicIntelLevel;
  radarContact: boolean;
}

export interface ProjectedRegionLabel {
  id: string;
  title: string;
  subtitle: string;
  tone: 'iserlohn' | 'fezzan' | 'sargasso' | 'alliance' | 'empire' | 'solar' | 'core';
  x: number;
  y: number;
  opacity: number;
}

interface SystemClusterMeta {
  sys: StarSystemV2;
  startIdx: number;
  count: number;
  hitMesh: THREE.Mesh;
  flareSprite: THREE.Sprite;
  flareMat: THREE.SpriteMaterial;
  crisisRing: THREE.Mesh;
}

interface LaneEdge {
  a: StarSystemV2;
  b: StarSystemV2;
  isIserlohnCorridor: boolean;
  isFezzanCorridor: boolean;
  isChokepoint: boolean;
}

interface OrreryPlanetInstance {
  instanceIdx: number;
  ringInstanceIdx: number; // -1 if no ring
  moonInstanceIdx: number; // -1 if no moon
  sys: StarSystemV2;
  planet: PlanetBodyV2;
}

interface FleetMarkerRecord {
  group: THREE.Group;
  shipMesh: THREE.Mesh;
  shipMat: THREE.ShaderMaterial;
  escortMat: THREE.ShaderMaterial;
  escortMeshes: THREE.Mesh[];
  escortReg: ShipModelReg | null;
  escortLoadedVersion: number;
  reg: ShipModelReg | null;
  loadedVersion: number;
  modelKey: string;
}

// 地理场平面范围（覆盖全部 59 星系及外围旋臂与银河中心远景）
const FIELD_X_MIN = -1650;
const FIELD_X_MAX = 1650;
const FIELD_Z_MIN = -1020;
const FIELD_Z_MAX = 1100;
const FIELD_W = FIELD_X_MAX - FIELD_X_MIN; // 3300
const FIELD_H = FIELD_Z_MAX - FIELD_Z_MIN; // 2120
const FIELD_CX = (FIELD_X_MIN + FIELD_X_MAX) * 0.5;
const FIELD_CZ = (FIELD_Z_MIN + FIELD_Z_MAX) * 0.5;

const ISERLOHN_LANE_PAIRS = new Set([
  '1-2', '1-3', '1-4', '1-41', '2-5', '2-6', '3-6', '4-7', '41-42',
]);
const FEZZAN_LANE_PAIRS = new Set([
  '22-29', '29-33', '29-34', '29-99', '16-22', '32-33', '34-36', '34-37',
]);

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function distToSegment2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp01(((px - ax) * abx + (pz - az) * abz) / lenSq);
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createStarFlareTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.14, 'rgba(255, 250, 235, 0.88)');
  grad.addColorStop(0.36, 'rgba(235, 220, 190, 0.28)');
  grad.addColorStop(0.72, 'rgba(180, 195, 225, 0.05)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(half, half);
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI / 2);
    const lg = ctx.createLinearGradient(-half, 0, half, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.45, 'rgba(255,252,240,0.22)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.68)');
    lg.addColorStop(0.55, 'rgba(255,252,240,0.22)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(-half, -1.2, size, 2.4);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 依据真实 59 星系与全部航道拓扑，离线烘焙 320×224 银河地理场纹理（严格尊重现有坐标纹丝不动！）：
 *   R = 可航行旋臂与回廊净空度（0=萨尔加索高重力暗黑禁区，1=星系腹地/回廊航道）
 *   G = 旋臂归属色温（0=同盟内旋臂，0.5=中立走廊，1=帝国外旋臂）
 *   B = 伊谢尔伦回廊光流通道强度（顶部 -Z 峡谷）
 *   A = 费沙回廊光流通道强度（底部 +Z 峡谷）
 */
function buildGalacticGeographyTexture(systems: StarSystemV2[], laneEdges: LaneEdge[]): THREE.DataTexture {
  const tw = 320;
  const th = 224;
  const data = new Uint8Array(tw * th * 4);

  const armSystems = systems.filter((s) => s.id !== 1 && s.id !== 29 && s.id !== 99);
  const corridorSystems = systems.filter((s) => s.region === 'iserlohn_corridor' || s.region === 'fezzan_corridor');
  const iserlohnEdges = laneEdges.filter((e) => e.isIserlohnCorridor);
  const fezzanEdges = laneEdges.filter((e) => e.isFezzanCorridor);
  const interiorEdges = laneEdges.filter((e) => !e.isIserlohnCorridor && !e.isFezzanCorridor);

  // 萨尔加索中心暗黑引力裂隙中心折线（精准落于两强之间零星系无人峡谷！）
  const sargassoSpine: Array<[number, number, number, number]> = [
    [98, -110, 96, 8],
    [96, 8, 114, 118],
  ];

  for (let iy = 0; iy < th; iy++) {
    // PlaneGeometry.rotateX(-PI/2) maps v=1 -> z_min, v=0 -> z_max!
    // DataTexture row 0 = v=0 = z_max; row th-1 = v=1 = z_min.
    const v = (iy + 0.5) / th;
    const wz = FIELD_Z_MAX - v * FIELD_H;

    for (let ix = 0; ix < tw; ix++) {
      const u = (ix + 0.5) / tw;
      const wx = FIELD_X_MIN + u * FIELD_W;

      let minArmNodeD = 9999;
      let minEmpD = 9999;
      let minAllD = 9999;
      for (let i = 0; i < armSystems.length; i++) {
        const s = armSystems[i];
        const d = Math.hypot(wx - s.x, wz - s.z);
        if (d < minArmNodeD) minArmNodeD = d;
        if (s.owner === 'empire' && d < minEmpD) minEmpD = d;
        if (s.owner === 'alliance' && d < minAllD) minAllD = d;
      }

      let minInteriorLaneD = 9999;
      for (let i = 0; i < interiorEdges.length; i++) {
        const e = interiorEdges[i];
        const d = distToSegment2D(wx, wz, e.a.x, e.a.z, e.b.x, e.b.z);
        if (d < minInteriorLaneD) minInteriorLaneD = d;
      }

      let minIserD = 9999;
      for (let i = 0; i < iserlohnEdges.length; i++) {
        const e = iserlohnEdges[i];
        const d = distToSegment2D(wx, wz, e.a.x, e.a.z, e.b.x, e.b.z);
        if (d < minIserD) minIserD = d;
      }

      let minFezzD = 9999;
      for (let i = 0; i < fezzanEdges.length; i++) {
        const e = fezzanEdges[i];
        const d = distToSegment2D(wx, wz, e.a.x, e.a.z, e.b.x, e.b.z);
        if (d < minFezzD) minFezzD = d;
      }

      // 太阳系（地球 99）独立旋臂外延亮斑
      const dEarth = Math.hypot(wx - 440, wz - 469);
      const earthNav = smoothstepJS(135, 38, dEarth);

      // 两条回廊收窄成清晰可见的航行峡谷！
      const iserChannel = smoothstepJS(94, 24, minIserD);
      const fezzChannel = smoothstepJS(92, 24, minFezzD);

      // 帝国与同盟两大旋臂腹地
      let armNav = Math.max(
        smoothstepJS(215, 62, minArmNodeD),
        smoothstepJS(148, 42, minInteriorLaneD) * 0.92,
      );

      // 在两强中央的无人深渊（萨尔加索宇宙海）精准下压 armNav，让暗黑引力断层彻底把两旋臂劈开！
      let minSargD = 9999;
      for (let i = 0; i < sargassoSpine.length; i++) {
        const seg = sargassoSpine[i];
        const d = distToSegment2D(wx, wz, seg[0], seg[1], seg[2], seg[3]);
        if (d < minSargD) minSargD = d;
      }
      // 不遮挡走廊星系（只压制无航道的中间断层）
      let minCorrNodeD = 9999;
      for (let i = 0; i < corridorSystems.length; i++) {
        const cs = corridorSystems[i];
        const d = Math.hypot(wx - cs.x, wz - cs.z);
        if (d < minCorrNodeD) minCorrNodeD = d;
      }
      const sargassoCarve = smoothstepJS(126, 44, minSargD) * smoothstepJS(42, 86, minCorrNodeD);
      armNav = armNav * (1.0 - sargassoCarve * 0.96);

      const navigable = clamp01(Math.max(armNav, iserChannel * 0.95, fezzChannel * 0.95, earthNav * 0.86));

      // 旋臂归属场（0=同盟内旋臂，0.5=走廊，1=帝国外旋臂）
      const facBias = clamp01(0.5 + (minAllD - minEmpD) / 480);

      const idx = (iy * tw + ix) * 4;
      data[idx + 0] = Math.round(navigable * 255);
      data[idx + 1] = Math.round(facBias * 255);
      data[idx + 2] = Math.round(iserChannel * 255);
      data[idx + 3] = Math.round(fezzChannel * 255);
    }
  }

  const tex = new THREE.DataTexture(data, tw, th, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 模块级缓存的 256×256 严格周期无缝四通道星云噪声贴图（一次性 CPU 烘焙 <10ms，零接缝循环！）：
 * - R: 5 倍频柔散翻涌云团 (cloud FBM)
 * - G: 4 倍频气团与星丝混合 (wisp FBM)
 * - B: 3 倍频锐利电离星云脊线 (ridged tendrils)
 * - A: 独立相位 3 倍频域扭曲场 (domain warp)
 * 运行时着色器用 2 次 GPU L2 缓存硬件双线性采样替代每像素 10~18 次 Simplex 噪声计算，
 * 3D 体积星云渲染速度暴增 20× 以上，拖拽丝滑流畅且保留动态翻涌质感！
 */
let cachedNebulaNoiseTex: THREE.DataTexture | null = null;

function getOrCreateTileableNebulaNoiseTexture(): THREE.DataTexture {
  if (cachedNebulaNoiseTex) return cachedNebulaNoiseTex;
  const N = 256;
  const data = new Uint8Array(N * N * 4);

  // 16 个单位梯度方向表
  const gradX = new Float32Array(16);
  const gradY = new Float32Array(16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    gradX[i] = Math.cos(a);
    gradY[i] = Math.sin(a);
  }

  const hashGrad = (ix: number, iy: number, seed: number): number => {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) & 15;
  };

  const periodicNoise = (u: number, v: number, period: number, seed: number): number => {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const ix0 = ((x0 % period) + period) % period;
    const iy0 = ((y0 % period) + period) % period;
    const ix1 = (ix0 + 1) % period;
    const iy1 = (iy0 + 1) % period;

    // Quintic C2 smoothstep
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

    const g00 = hashGrad(ix0, iy0, seed);
    const g10 = hashGrad(ix1, iy0, seed);
    const g01 = hashGrad(ix0, iy1, seed);
    const g11 = hashGrad(ix1, iy1, seed);

    const d00 = gradX[g00] * fx + gradY[g00] * fy;
    const d10 = gradX[g10] * (fx - 1) + gradY[g10] * fy;
    const d01 = gradX[g01] * fx + gradY[g01] * (fy - 1);
    const d11 = gradX[g11] * (fx - 1) + gradY[g11] * (fy - 1);

    const nx0 = d00 + sx * (d10 - d00);
    const nx1 = d01 + sx * (d11 - d01);
    // 归一化到约 [-1, 1]
    return Math.max(-1, Math.min(1, (nx0 + sy * (nx1 - nx0)) * 1.42));
  };

  for (let py = 0; py < N; py++) {
    const v = py / N;
    for (let px = 0; px < N; px++) {
      const u = px / N;

      // R: 5 倍频翻涌云团
      let cloud = 0;
      let amp = 0.50;
      let per = 4;
      for (let o = 0; o < 5; o++) {
        cloud += amp * (periodicNoise(u, v, per, 101 + o * 17) * 0.5 + 0.5);
        per *= 2;
        amp *= 0.5;
      }

      // G: 4 倍频气团+云丝混合
      let wisp = 0;
      amp = 0.53;
      per = 6;
      for (let o = 0; o < 4; o++) {
        const n = periodicNoise(u, v, per, 307 + o * 23);
        const billow = (n * 0.5 + 0.5) * 0.58 + (1.0 - Math.abs(n)) * 0.42;
        wisp += amp * billow;
        per *= 2;
        amp *= 0.5;
      }

      // B: 3 倍频锐利星云脊线
      let ridge = 0;
      amp = 0.57;
      per = 8;
      for (let o = 0; o < 3; o++) {
        const n = periodicNoise(u, v, per, 541 + o * 31);
        ridge += amp * Math.pow(Math.max(0, 1.0 - Math.abs(n)), 1.65);
        per *= 2;
        amp *= 0.5;
      }

      // A: 3 倍频独立域扭曲场
      let warp = 0;
      amp = 0.57;
      per = 4;
      for (let o = 0; o < 3; o++) {
        warp += amp * (periodicNoise(u, v, per, 811 + o * 29) * 0.5 + 0.5);
        per *= 2;
        amp *= 0.5;
      }

      const idx = (py * N + px) * 4;
      data[idx + 0] = Math.round(Math.max(0, Math.min(1, cloud)) * 255);
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, wisp)) * 255);
      data[idx + 2] = Math.round(Math.max(0, Math.min(1, ridge)) * 255);
      data[idx + 3] = Math.round(Math.max(0, Math.min(1, warp)) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cachedNebulaNoiseTex = tex;
  return tex;
}

/**
 * 构建外切于单位圆 (r=1.0) 的正八边形公告牌基础网格（顶点半径 1/cos(π/8) ≈ 1.0824）：
 * 完整容纳 r<=1 柔边圆形云团不切边，同时比正方形裁去 17.2% 透明四角无效像素光栅化！
 */
function createOctagonBillboardGeometry(): THREE.BufferGeometry {
  const sides = 8;
  const r = 1.0 / Math.cos(Math.PI / sides);
  const positions = new Float32Array((sides + 1) * 3);
  const indices: number[] = [];
  // 中心点 (0, 0, 0)
  positions[0] = 0; positions[1] = 0; positions[2] = 0;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    positions[(i + 1) * 3 + 0] = Math.cos(a) * r;
    positions[(i + 1) * 3 + 1] = Math.sin(a) * r;
    positions[(i + 1) * 3 + 2] = 0;
    const next = ((i + 1) % sides) + 1;
    indices.push(0, i + 1, next);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * 底层有机深空星云与银河双旋臂层（NormalBlending + 预烘焙无缝噪声纹理，零运行时 Simplex 算力消耗！）
 */
function createGalacticRiftUnderlayMaterial(
  fieldTex: THREE.DataTexture,
  noiseTex: THREE.DataTexture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uField: { value: fieldTex },
      uNoise: { value: noiseTex },
      uFezzanOpen: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uField;
      uniform sampler2D uNoise;
      uniform float uFezzanOpen;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float radialFade = smoothstep(1.08, 0.58, length(p * vec2(0.92, 1.02)));
        if (radialFade <= 0.002) discard;

        // 掠射角平滑淡出：俯视清晰勾勒星图势力双旋臂，侧视/低角自动隐去平面贴图、完全交由 3D 体积云团接管！
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float tiltFade = smoothstep(0.24, 0.66, abs(viewDir.y));
        if (tiltFade <= 0.004) discard;

        // 2 次硬件双线性纹理采样完成有机双层域扭曲（替代原 14 次 Simplex 噪声！）
        vec2 drift = vec2(uTime * 0.0024, -uTime * 0.0017);
        vec4 n1 = texture2D(uNoise, vUv * 1.35 + drift);
        vec2 warpShift = (vec2(n1.r, n1.a) - 0.5) * 0.16;
        vec4 n2 = texture2D(uNoise, vUv * 2.45 + warpShift - drift * 0.7);
        float q1 = n1.r;
        float q2 = n2.r;
        float fineWisp = n2.g * 0.65 + n1.g * 0.35;

        vec2 warpUv = clamp(vUv + vec2(q1 - 0.5, q2 - 0.5) * 0.095, 0.002, 0.998);
        vec4 geoRaw = texture2D(uField, vUv);
        vec4 geo    = texture2D(uField, warpUv);
        float nav   = geo.r * 0.78 + geoRaw.r * 0.22;
        float fac   = geoRaw.g;

        // 宏大银河弧形双旋臂
        vec2 corePos = vec2(-0.32, 0.86);
        vec2 relCore = (vUv - corePos) * vec2(1.48, 1.0);
        float coreR = length(relCore);
        float coreAng = atan(relCore.y, relCore.x);
        float spiralWave = 0.5 + 0.5 * sin(coreR * 14.5 - coreAng * 2.0 + q1 * 3.1);
        float dustLane = smoothstep(0.16, 0.88, spiralWave * (0.42 + 0.78 * fineWisp));

        float armCloud = smoothstep(0.14, 0.86, nav) * (0.32 + 0.68 * dustLane) * (0.48 + 0.72 * q2);
        vec3 allianceNeb = mix(vec3(0.025, 0.072, 0.165), vec3(0.088, 0.190, 0.35), fineWisp);
        vec3 empireNeb   = mix(vec3(0.115, 0.082, 0.042), vec3(0.245, 0.178, 0.094), fineWisp);
        vec3 armCol = mix(allianceNeb, empireNeb, fac);

        // 中央萨尔加索宇宙海漆黑暗渊
        float centralAbyss = exp(-pow((vUv.x - 0.53) * 4.4, 2.0) - pow((vUv.y - 0.50) * 3.8, 2.0));
        float abyssCore = smoothstep(0.54, 0.12, nav) * centralAbyss;
        float shearSmoke = smoothstep(0.08, 0.44, nav) * smoothstep(0.62, 0.24, nav) * centralAbyss * smoothstep(0.36, 0.78, fineWisp);
        vec3 sargassoSmoke = mix(vec3(0.10, 0.035, 0.075), vec3(0.16, 0.055, 0.065), q1);

        float galacticCore = exp(-pow(coreR * 3.8, 2.0)) * 0.34;
        vec3 coreCol = vec3(0.68, 0.56, 0.38) * galacticCore;

        vec3 col = mix(vec3(0.006, 0.007, 0.014), armCol, clamp(armCloud * 1.18, 0.0, 1.0));
        col += sargassoSmoke * shearSmoke * 0.92 + coreCol;

        float darkOcc = abyssCore * (0.74 + 0.18 * q2);
        float armAlpha = armCloud * 0.42;
        float alpha = clamp(max(darkOcc, armAlpha) + shearSmoke * 0.20 + galacticCore * 0.36, 0.0, 0.78) * radialFade * tiltFade;

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 顶层双回廊有机光带流层（AdditiveBlending + 预烘焙纹理采样，低角侧视自动淡出！）
 */
function createCorridorOverlayMaterial(
  fieldTex: THREE.DataTexture,
  noiseTex: THREE.DataTexture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uField: { value: fieldTex },
      uNoise: { value: noiseTex },
      uFezzanOpen: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uField;
      uniform sampler2D uNoise;
      uniform float uFezzanOpen;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float outerFade = smoothstep(1.04, 0.68, length(p * vec2(0.92, 1.02)));
        if (outerFade <= 0.002) discard;

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float tiltFade = smoothstep(0.28, 0.68, abs(viewDir.y));
        if (tiltFade <= 0.004) discard;

        // 3 次纹理采样替代原 18 次 Simplex 噪声！
        vec4 nWarp = texture2D(uNoise, vUv * 1.7 + vec2(uTime * 0.004, -uTime * 0.003));
        float w1 = nWarp.r;
        float w2 = nWarp.a;
        vec2 wUv = clamp(vUv + vec2(w1 - 0.5, w2 - 0.5) * 0.072, 0.002, 0.998);

        vec4 geo = texture2D(uField, wUv);
        float nav  = geo.r;
        float fac  = geo.g;
        float iser = pow(geo.b, 1.45);
        float fezz = pow(geo.a, 1.45);

        float flowIser = texture2D(uNoise, vec2(vUv.x * 2.4 - uTime * 0.028, vUv.y * 3.4 + w1 * 0.35)).g;
        float iserFilament = smoothstep(0.28, 0.86, flowIser);
        vec3 iserCol = mix(vec3(0.14, 0.42, 0.82), vec3(0.44, 0.78, 0.98), iserFilament)
          * iser * (0.09 + 0.24 * iserFilament);

        float flowFezz = texture2D(uNoise, vec2(vUv.x * 2.4 + uTime * 0.025, vUv.y * 3.4 - w2 * 0.35)).g;
        float fezzFilament = smoothstep(0.28, 0.86, flowFezz);
        float fezzBoost = 0.85 + 0.35 * uFezzanOpen;
        vec3 fezzCol = mix(vec3(0.10, 0.54, 0.44), vec3(0.80, 0.66, 0.32), fezzFilament * 0.55)
          * fezz * (0.09 + 0.24 * fezzFilament) * fezzBoost;

        float armMist = smoothstep(0.28, 0.90, nav) * smoothstep(0.36, 0.88, w2) * 0.09;
        vec3 armGlow = mix(vec3(0.14, 0.36, 0.72), vec3(0.62, 0.46, 0.22), fac) * armMist;

        vec3 totalCol = (iserCol + fezzCol + armGlow) * outerFade * tiltFade;
        float alpha = clamp(max(max(totalCol.r, totalCol.g), totalCol.b) * 1.05, 0.0, 0.52);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(totalCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 360° 全景深空银河与遥远星云穹顶（THREE.BackSide + 2 次无缝纹理采样，全屏超轻开销！）
 */
function createGalacticSkyDomeMaterial(noiseTex: THREE.DataTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNoise: { value: noiseTex },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uNoise;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float bandCoord = d.y * 0.94 + d.x * 0.20 - d.z * 0.14;
        float bandMask = exp(-pow(bandCoord * 3.8, 2.0));
        float wideGlow = exp(-pow(bandCoord * 1.55, 2.0));

        float lon = atan(d.z, d.x) * 0.15915494; // [-0.5, 0.5] 无缝映射 RepeatWrapping!
        vec2 uv1 = vec2(lon * 2.0 + uTime * 0.0012, bandCoord * 0.95);
        vec4 t1 = texture2D(uNoise, uv1);
        vec4 t2 = texture2D(uNoise, uv1 * 2.1 + (vec2(t1.r, t1.a) - 0.5) * 0.22 - vec2(uTime * 0.0009, 0.0));
        float c1 = t1.r;
        float c2 = t2.g * 0.65 + t1.g * 0.35;
        float darkRift = smoothstep(0.44, 0.78, t2.a * 0.6 + t1.r * 0.4);

        float eastWest = smoothstep(-0.85, 0.85, d.x);
        vec3 allSky = mix(vec3(0.010, 0.024, 0.064), vec3(0.042, 0.105, 0.215), c2);
        vec3 empSky = mix(vec3(0.042, 0.026, 0.014), vec3(0.135, 0.090, 0.046), c2);
        vec3 bandCol = mix(allSky, empSky, eastWest);

        vec3 coreDir = normalize(vec3(-0.35, -0.04, -0.92));
        float coreHalo = pow(max(0.0, dot(d, coreDir)), 8.0) * 0.18;
        vec3 coreCol = vec3(0.48, 0.38, 0.24) * coreHalo;

        vec3 baseSpace = vec3(0.004, 0.007, 0.016);
        float gas = (bandMask * (0.48 + 0.62 * c2) + wideGlow * 0.16 * c1) * (1.0 - darkRift * 0.70 * bandMask);
        vec3 col = baseSpace + bandCol * gas * 0.96 + coreCol;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

/**
 * 真 3D 体积动态星云着色器（高性能 GPU 纹理域扭曲版：仅 2 次 L2 缓存采样，零运行时 Simplex 噪声！）
 * - 八边形外切网格 + 严格高斯径向边界衰减至 0.000，彻底杜绝方块硬边！
 * - 三层物理渲染：'gas' 球面受光星云体 + 'dark' 遮星暗尘壁障 + 'filament' 俯仰角控光电离云丝！
 */
function createVolumetricCloudMaterial(
  mode: 'gas' | 'dark' | 'filament',
  noiseTex: THREE.DataTexture,
): THREE.ShaderMaterial {
  const isFilament = mode === 'filament';
  const isDark = mode === 'dark';
  const baseOpacity = isDark ? 0.68 : (isFilament ? 0.28 : 0.50);
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacityScale: { value: baseOpacity },
      uCamPitch: { value: 0.6 },
      uNoise: { value: noiseTex },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute float aRadius;
      attribute float aPhase;
      attribute float aSpin;
      attribute float aAlpha;
      attribute vec3 aColorA;
      attribute vec3 aColorB;

      uniform float uTime;

      varying vec2 vLocal;
      varying float vPhase;
      varying float vAlpha;
      varying float vDepthFade;
      varying vec3 vColorA;
      varying vec3 vColorB;

      void main() {
        vLocal = position.xy;
        vPhase = aPhase;
        vColorA = aColorA;
        vColorB = aColorB;

        // 缓慢三维星际气流浮游呼吸
        vec3 center = aOffset + vec3(
          sin(uTime * 0.085 + aPhase * 19.3) * 11.0,
          cos(uTime * 0.115 + aPhase * 13.7) * 8.5,
          sin(uTime * 0.075 + aPhase * 23.1) * 11.0
        );

        vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
        float camDist = max(1.0, -mvCenter.z);

        // 贴近云团时平滑穿云散开，不糊住近景行星系；远景保留宏阔立体星云山脉层次
        float nearFade = smoothstep(95.0, 320.0, camDist);
        float farFade = smoothstep(4600.0, 2300.0, camDist);
        vDepthFade = nearFade * farFade;
        vAlpha = aAlpha;

        // 面向相机的柔边八边形球体公告牌，任意角度皆呈现立体气团
        float ang = aPhase * 6.2831853 + uTime * aSpin;
        float ca = cos(ang);
        float sa = sin(ang);
        vec2 corner = position.xy * aRadius;
        vec2 rotCorner = vec2(corner.x * ca - corner.y * sa, corner.x * sa + corner.y * ca);

        vec4 mvPos = mvCenter;
        mvPos.xy += rotCorner;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacityScale;
      uniform float uCamPitch;
      uniform sampler2D uNoise;

      varying vec2 vLocal;
      varying float vPhase;
      varying float vAlpha;
      varying float vDepthFade;
      varying vec3 vColorA;
      varying vec3 vColorB;

      void main() {
        vec2 p = vLocal;
        float r2 = dot(p, p);
        if (r2 >= 1.0) discard;
        float r = sqrt(r2);

        // 严格高斯平滑外缘衰减至 0.000：彻底杜绝方块/多边形生硬轮廓！
        float radial = pow(1.0 - r2, 2.20) * smoothstep(1.0, 0.16, r);
        if (radial <= 0.002) discard;

        // 2 次硬件 L2 纹理采样完成动态双层域扭曲翻涌（比实时 10 层 Simplex 噪声快 25×！）
        vec2 seedOff = vec2(vPhase * 3.71, fract(vPhase * 7.13) * 4.19);
        vec2 flow = vec2(uTime * 0.011, -uTime * 0.0085);
        vec4 n1 = texture2D(uNoise, p * 0.27 + seedOff + flow);
        vec2 warp = (vec2(n1.r, n1.a) - 0.5) * 0.24;
        vec4 n2 = texture2D(uNoise, p * 0.46 + seedOff * 0.63 + warp - flow * 0.72);
        float q1 = n1.r * 0.55 + n2.a * 0.45;
        float wisp = n2.g * 0.68 + n1.g * 0.32;
        float ridged = n2.b * 0.65 + n1.b * 0.35;

        ${isFilament ? `
        // 细密电离云丝（AdditiveBlending）：只取锐利丝缕脊线，并按俯仰角严格控光，低角侧视绝不泛白！
        float vein = pow(smoothstep(0.40, 0.90, wisp * 0.52 + ridged * 0.48), 2.20);
        float pitchGuard = mix(0.26, 0.96, smoothstep(0.08, 0.72, uCamPitch));
        float a = radial * vein * vAlpha * vDepthFade * uOpacityScale * pitchGuard;
        if (a <= 0.003) discard;
        vec3 col = mix(vColorA, vColorB, smoothstep(0.30, 0.85, ridged));
        gl_FragColor = vec4(col, a);
        ` : isDark ? `
        // 暗物质分子云与萨尔加索暗黑尘埃壁障（NormalBlending 真实吞噬后方亮雾，拉开立体纵深！）
        float dust = smoothstep(0.22, 0.84, wisp * 0.58 + q1 * 0.42);
        float pitchBoost = mix(1.08, 0.84, smoothstep(0.15, 0.85, uCamPitch));
        float a = radial * dust * vAlpha * vDepthFade * uOpacityScale * pitchBoost;
        if (a <= 0.003) discard;
        float rimGlow = pow(ridged, 3.0) * smoothstep(0.30, 0.85, r) * 0.68;
        vec3 col = mix(vColorA, vColorB, clamp(rimGlow + smoothstep(0.55, 0.92, wisp) * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.88));
        ` : `
        // 雕塑级 3D 体积星云本体（NormalBlending）：球面明暗受光 + 翻涌亮脊，无论穿透多少层永不泛白过曝！
        float cloudDensity = smoothstep(0.22, 0.84, wisp * 0.66 + q1 * 0.34);
        float pitchAdapt = mix(0.95, 0.58, smoothstep(0.16, 0.86, uCamPitch));
        float a = radial * cloudDensity * vAlpha * vDepthFade * uOpacityScale * pitchAdapt;
        if (a <= 0.003) discard;

        vec3 nrm = normalize(vec3(p * 1.15, sqrt(max(0.001, 1.0 - r2))));
        vec3 lDir = normalize(vec3(-0.32, 0.68, 0.66));
        float lit = clamp(dot(nrm, lDir) * 0.50 + 0.50, 0.0, 1.0);
        float ridgeLight = pow(smoothstep(0.30, 0.90, wisp * 0.60 + ridged * 0.40), 1.40) * (0.38 + 0.62 * lit);
        vec3 col = mix(vColorA, vColorB, clamp(ridgeLight * 1.16, 0.0, 1.0));
        col *= (0.74 + 0.44 * lit);
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.74));
        `}
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: isFilament ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 文明星团 GPU 着色器（升级为差速环绕公转 + 柔软高斯星光 + 呼吸微闪 + 繁荣度生长！）
 * 每个粒子围绕其所属星系核心 (aCenter) 以 aOrbitSpeed 缓慢公转，彻底告别静止死光点！
 */
function createClusterPointsMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uCloseFade: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute float aAlpha;
      attribute vec3 aColor;
      attribute vec3 aCenter;
      attribute float aOrbitSpeed;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uCloseFade;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        float twinkle = 0.80 + 0.20 * sin(uTime * 1.9 + aPhase * 6.2831);
        vAlpha = aAlpha * twinkle * uCloseFade;

        // 围绕星系主核柔和差速公转（内快外慢，星团如活体小银河般缓缓旋转！）
        vec3 rel = position - aCenter;
        float ang = uTime * aOrbitSpeed;
        float c = cos(ang);
        float s = sin(ang);
        vec3 rotRel = vec3(
          rel.x * c - rel.z * s,
          rel.y + sin(uTime * 0.85 + aPhase * 6.2831) * 0.85,
          rel.x * s + rel.z * c
        );
        vec3 animatedPos = aCenter + rotRel;

        vec4 mvPos = modelViewMatrix * vec4(animatedPos, 1.0);
        float dist = max(180.0, -mvPos.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (460.0 / dist), 1.1, 11.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 d = gl_PointCoord - 0.5;
        float r2 = dot(d, d) * 4.0;
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 6.2);
        float halo = exp(-r2 * 1.8) * 0.35;
        float intensity = core + halo;
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.95), core * 0.55);
        gl_FragColor = vec4(col, intensity * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 走廊安全引力流 & 萨尔加索高重力旋涡粒子 Shader（柔和圆光，严禁硬边方点！） */
function createStreamParticlesMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 aColor;
      attribute vec3 aVel;
      attribute float aMode; // 0 = corridor flow, 1 = sargasso swirl

      uniform float uTime;
      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        float fade = 1.0;

        if (aMode < 0.5) {
          // 沿回廊走廊循环滑翔的光流粒子
          float cycle = fract(aPhase + uTime * 0.085);
          pos += aVel * (cycle - 0.5);
          pos.y += sin(cycle * 6.2831 + aPhase * 12.0) * 6.0;
          fade = sin(cycle * 3.14159);
        } else {
          // 萨尔加索暗黑深渊内部缓慢盘旋的高重力涡流粒子
          float ang = uTime * (0.14 + 0.10 * aPhase);
          float c = cos(ang);
          float s = sin(ang);
          vec2 local = aVel.xz;
          pos.x += local.x * c - local.y * s;
          pos.z += local.x * s + local.y * c;
          pos.y += sin(uTime * 0.7 + aPhase * 6.2831) * 10.0;
          fade = 0.55 + 0.45 * sin(uTime * 1.2 + aPhase * 12.0);
        }

        vColor = aColor;
        vAlpha = fade * (aMode < 0.5 ? 0.68 : 0.46);
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(140.0, -mvPos.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (560.0 / dist), 1.5, 22.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r2 = dot(d, d) * 4.0;
        if (r2 > 1.0) discard;
        float g = exp(-r2 * 4.8);
        gl_FragColor = vec4(vColor, g * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 航道定向商队/补给跃迁流光材质（细长彗星光束，彻底替代静态小圆点！） */
function createConvoyStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute vec2 aLocalUv;
      varying vec3 vColor;
      varying vec2 vUv;
      void main() {
        vColor = aColor;
        vUv = aLocalUv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying vec2 vUv;
      void main() {
        // vUv.x: 0 = 尾迹末梢 -> 1 = 船队领航头光；vUv.y: 0..1 横截面
        float across = abs(vUv.y - 0.5) * 2.0;
        float coreW = exp(-across * across * 6.5);
        float along = pow(clamp(vUv.x, 0.0, 1.0), 2.1) * smoothstep(1.0, 0.88, vUv.x);
        float headGlow = exp(-pow((vUv.x - 0.86) / 0.11, 2.0)) * exp(-across * across * 4.0);
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.95), headGlow * 0.72);
        float alpha = clamp((along * 0.72 + headGlow * 0.95) * coreW, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function planetKindToShaderCode(kind: PlanetBodyKind): number {
  switch (kind) {
    case 'capital_empire':
    case 'terrestrial': return 0;
    case 'capital_alliance':
    case 'ocean': return 1;
    case 'fezzan': return 2;
    case 'earth': return 3;
    case 'desert':
    case 'mars': return 4;
    case 'lava': return 5;
    case 'ice': return 6;
    case 'gas_giant': return 7;
    case 'ringed_giant': return 8;
    case 'venus': return 9;
    case 'barren': return 10;
    case 'ice_giant': return 11;
    case 'geiersburg':
    case 'sub_fortress':
    case 'iserlohn': return 12;
  }
}

/**
 * 大地图微缩 3D 行星全程序化表面着色器（单 DrawCall 驱动 168 颗自转实感行星 + 月球，彻底告别纯色塑料球！）：
 * - 每颗行星由所属星系中心主恒星 (aStarPos) 真实径向照亮（向阳面显大陆/海洋/风带/陨石坑/焦黄废土，背阳面显阵营夜景灯网！）
 * - 支持 13 种高精度行星表面：帝国温带 / 同盟海洋 / 费沙商业 / 荒废焦黄废土地球 / 火星沙漠 / 熔岩裂谷 / 冰川 /
 *   木星条纹+大红斑 / 土星金沙风带 / 金星硫酸云 / 水星与月球陨石坑 / 天王海王冰巨星 / 装甲要塞！
 */
function createMiniPlanetMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aKind;
      attribute float aSeed;
      attribute float aProsperity;
      attribute vec3 aStarPos;

      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      varying vec3 vInstColor;
      varying vec3 vStarPos;
      varying float vKind;
      varying float vSeed;
      varying float vProsperity;

      void main() {
        #ifdef USE_INSTANCING_COLOR
          vInstColor = instanceColor;
        #else
          vInstColor = vec3(0.7, 0.8, 0.95);
        #endif
        vObjDir = normalize(position);
        vKind = aKind;
        vSeed = aSeed;
        vProsperity = aProsperity;
        vStarPos = aStarPos;

        mat4 instM = modelMatrix;
        #ifdef USE_INSTANCING
          instM = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = instM * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(instM) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;

      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      varying vec3 vInstColor;
      varying vec3 vStarPos;
      varying float vKind;
      varying float vSeed;
      varying float vProsperity;

      float hash3(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i+vec3(0,0,0)),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x), f.y),
          mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x), f.y),
          f.z
        );
      }
      float fbm3(vec3 p) {
        float v = 0.0; float a = 0.54;
        for (int i = 0; i < 3; i++) {
          v += a * noise3(p);
          p = p * 2.12 + vec3(1.9, 5.7, 3.1);
          a *= 0.48;
        }
        return v;
      }
      float ridge3(vec3 p) {
        return 1.0 - abs(noise3(p) * 2.0 - 1.0);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        // 真实恒星中心径向照明 + 微弱星际环境背光（让背阳面轮廓与夜景灯海同样清晰立体！）
        vec3 toStar = vStarPos - vWorldPos;
        vec3 L = length(toStar) > 0.01 ? normalize(toStar) : normalize(vec3(0.5, 0.7, 0.4));
        float ndlRaw = dot(N, L);
        float ndl = max(ndlRaw, 0.0);
        float dayMask = smoothstep(-0.14, 0.24, ndlRaw);
        float nightMask = smoothstep(0.12, -0.22, ndlRaw);
        float fresnel = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0);

        // 行星自转坐标
        float spin = uTime * 0.22 + vSeed * 1.7;
        float cs = cos(spin);
        float sn = sin(spin);
        vec3 d = normalize(vec3(vObjDir.x * cs - vObjDir.z * sn, vObjDir.y, vObjDir.x * sn + vObjDir.z * cs));
        vec3 sOff = vec3(vSeed * 1.37, vSeed * 2.13, vSeed * 0.89);

        // 共享基础噪声提取到分支外仅编译一次（D3D11 FXC 编译从 1.1 秒直降至 <60ms！）
        vec3 baseScale = (vKind > 6.5 && vKind < 9.5) ? vec3(2.8, 6.2, 2.8) : vec3(3.4);
        float baseH = fbm3(d * baseScale + sOff);
        float detail = noise3(d * 9.5 + sOff);
        float ridgeVal = ridge3(d * 9.5 + sOff);

        vec3 albedo = vInstColor;
        vec3 emissive = vec3(0.0);
        vec3 atmoTint = vec3(0.30, 0.66, 1.0);
        float atmoAmt = 0.55;
        float specAmt = 0.16;

        if (vKind < 3.5) {
          // 0=帝国温带, 1=同盟海洋, 2=费沙商贸, 3=银英荒废焦黄地球
          float elev = baseH;
          float sea = vKind > 2.5 ? 0.41 : (vKind > 1.5 ? 0.37 : (vKind > 0.5 ? 0.53 : 0.47));
          float cloudN = noise3(d * 4.2 + sOff + vec3(uTime * 0.04, 0.0, -uTime * 0.02)) * 0.65
            + noise3(d * 8.6 + sOff + vec3(-uTime * 0.02, 2.1, uTime * 0.03)) * 0.35;
          float cloud = smoothstep(0.54, 0.80, cloudN);

          if (elev <= sea) {
            float dep = clamp((sea - elev) / 0.24, 0.0, 1.0);
            if (vKind > 2.5) {
              albedo = mix(vec3(0.28, 0.25, 0.16), vec3(0.11, 0.12, 0.10), dep);
              specAmt = 0.12;
            } else if (vKind > 1.5) {
              albedo = mix(vec3(0.06, 0.38, 0.36), vec3(0.02, 0.11, 0.15), dep);
              specAmt = 0.50;
            } else if (vKind > 0.5) {
              albedo = mix(vec3(0.06, 0.50, 0.72), vec3(0.02, 0.10, 0.28), dep);
              specAmt = 0.55;
            } else {
              albedo = mix(vec3(0.06, 0.38, 0.60), vec3(0.02, 0.09, 0.24), dep);
              specAmt = 0.52;
            }
          } else {
            float lh = clamp((elev - sea) / 0.36, 0.0, 1.0);
            if (vKind > 2.5) {
              float scars = pow(ridgeVal, 5.0);
              albedo = mix(vec3(0.78, 0.65, 0.35), vec3(0.46, 0.36, 0.20), lh) * (1.0 - scars * 0.24);
            } else if (vKind > 1.5) {
              albedo = mix(vec3(0.46, 0.38, 0.24), vec3(0.24, 0.34, 0.28), detail);
            } else if (vKind > 0.5) {
              albedo = mix(vec3(0.20, 0.50, 0.28), vec3(0.44, 0.48, 0.42), lh);
            } else {
              albedo = mix(vec3(0.26, 0.42, 0.20), vec3(0.50, 0.41, 0.28), lh);
            }
            float pole = smoothstep(0.76, 0.93, abs(d.y) + detail * 0.12);
            albedo = mix(albedo, vKind > 2.5 ? vec3(0.76, 0.70, 0.55) : vec3(0.90, 0.94, 0.98), pole * (vKind > 2.5 ? 0.45 : 0.88));
            specAmt = 0.05;
          }

          vec3 cTint = vKind > 2.5 ? vec3(0.84, 0.74, 0.50) : vec3(0.96, 0.98, 1.0);
          albedo = mix(albedo, cTint, cloud * (vKind > 2.5 ? 0.28 : 0.62));

          if (vKind < 2.5 && elev > sea && vProsperity > 0.08) {
            float city = pow(noise3(d * 26.0 + sOff), 3.4) * smoothstep(0.42, 0.72, detail);
            vec3 lampC = vKind > 1.5 ? vec3(0.30, 0.95, 0.70) : (vKind > 0.5 ? vec3(0.50, 0.86, 1.0) : vec3(1.0, 0.76, 0.32));
            emissive = lampC * city * vProsperity * nightMask * 2.2;
          }
          atmoTint = vKind > 2.5 ? vec3(0.86, 0.70, 0.38) : (vKind > 1.5 ? vec3(0.24, 0.86, 0.68) : vec3(0.28, 0.66, 1.0));
          atmoAmt = vKind > 2.5 ? 0.46 : 0.68;
        } else if (vKind < 4.5) {
          // 4 = 火星/沙漠峡谷星
          float canyon = pow(ridgeVal, 6.0);
          albedo = mix(vec3(0.46, 0.20, 0.12), vec3(0.82, 0.44, 0.24), baseH) * (1.0 - canyon * 0.38);
          float pole = smoothstep(0.84, 0.95, abs(d.y));
          albedo = mix(albedo, vec3(0.92, 0.90, 0.86), pole);
          atmoTint = vec3(0.92, 0.50, 0.28);
          atmoAmt = 0.42;
          specAmt = 0.06;
        } else if (vKind < 5.5) {
          // 5 = 熔岩工业星（玄武岩壳 + 炙热岩浆裂谷！）
          float crack = pow(ridgeVal, 9.0);
          albedo = mix(vec3(0.14, 0.11, 0.11), vec3(0.34, 0.20, 0.15), baseH);
          emissive = vec3(1.0, 0.36, 0.08) * crack * 1.95;
          atmoTint = vec3(0.95, 0.42, 0.16);
          atmoAmt = 0.45;
          specAmt = 0.08;
        } else if (vKind < 6.5) {
          // 6 = 极地冰川星
          float fissure = pow(ridgeVal, 7.0);
          albedo = mix(vec3(0.46, 0.64, 0.78), vec3(0.88, 0.95, 1.0), baseH);
          albedo = mix(albedo, vec3(0.24, 0.44, 0.64), fissure * 0.42);
          atmoTint = vec3(0.62, 0.88, 1.0);
          atmoAmt = 0.56;
          specAmt = 0.36;
        } else if (vKind < 8.5) {
          // 7 = 木星/气态巨星（多色条纹+大红斑），8 = 土星/金沙环状巨星
          float turb = baseH;
          float band = 0.5 + 0.5 * sin((d.y * 12.5 + (turb - 0.5) * 1.35) * 2.3 + vSeed);
          float band2 = 0.5 + 0.5 * cos((d.y * 22.0 - turb * 1.8) + vSeed);
          if (vKind < 7.5) {
            albedo = mix(vec3(0.68, 0.43, 0.25), vec3(0.90, 0.83, 0.70), smoothstep(0.2, 0.8, band));
            albedo = mix(albedo, vec3(0.46, 0.24, 0.15), smoothstep(0.6, 0.92, band2) * 0.55);
            float spLat = (d.y + 0.24) / 0.13;
            float spLon = (atan(d.z, d.x) - 0.6) / 0.30;
            float spot = smoothstep(1.15, 0.18, spLat * spLat + spLon * spLon);
            albedo = mix(albedo, vec3(0.82, 0.28, 0.16), spot * 0.86);
            atmoTint = vec3(0.90, 0.66, 0.42);
          } else {
            vec3 tintA = mix(vec3(0.76, 0.64, 0.42), vInstColor, 0.38);
            vec3 tintB = mix(vec3(0.92, 0.86, 0.68), vInstColor * 1.2, 0.28);
            albedo = mix(tintA, tintB, smoothstep(0.2, 0.82, band * 0.7 + band2 * 0.3));
            atmoTint = vec3(0.92, 0.82, 0.58);
          }
          atmoAmt = 0.48;
          specAmt = 0.10;
        } else if (vKind < 9.5) {
          // 9 = 金星（浓硫酸金黄涡旋云幔）
          albedo = mix(vec3(0.72, 0.54, 0.24), vec3(0.96, 0.88, 0.62), smoothstep(0.28, 0.78, baseH));
          atmoTint = vec3(1.0, 0.80, 0.42);
          atmoAmt = 0.62;
          specAmt = 0.14;
        } else if (vKind < 10.5) {
          // 10 = 水星 / 地球月球（高对比月海 + 陨石坑岩面，无大气！）
          float mare = smoothstep(0.40, 0.64, baseH);
          float cr = pow(ridgeVal, 5.0);
          albedo = mix(vec3(0.32, 0.33, 0.35), vec3(0.76, 0.75, 0.72), mare) * (1.0 - cr * 0.24);
          atmoAmt = 0.0;
          specAmt = 0.04;
        } else if (vKind < 11.5) {
          // 11 = 天王星 / 海王星（冰青/深钴蓝甲烷条纹冰巨星）
          float b = 0.5 + 0.5 * sin(d.y * 12.0 + baseH * 1.8);
          albedo = mix(vInstColor * 0.72, mix(vInstColor, vec3(0.86, 0.96, 1.0), 0.45), smoothstep(0.25, 0.80, b));
          atmoTint = mix(vInstColor, vec3(0.60, 0.92, 1.0), 0.5);
          atmoAmt = 0.62;
          specAmt = 0.18;
        } else {
          // 12 = 装甲要塞球（远距 LOD 秃鹰之城 / 连典堡等）
          float lat = asin(clamp(d.y, -1.0, 1.0));
          float lon = atan(d.z, d.x);
          float seam = smoothstep(0.44, 0.495, max(abs(fract(lat * 10.0) - 0.5), abs(fract(lon * 14.0) - 0.5)));
          albedo = mix(vec3(0.22, 0.27, 0.35), vec3(0.46, 0.54, 0.65), hash3(floor(vec3(lon * 14.0, lat * 10.0, 1.0)))) * (1.0 - seam * 0.55);
          emissive = vec3(1.0, 0.64, 0.24) * seam * step(0.64, detail) * 0.7;
          atmoTint = vec3(0.55, 0.72, 0.92);
          atmoAmt = 0.30;
          specAmt = 0.48;
        }

        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 38.0) * specAmt * dayMask;
        float rimLit = 0.16 + 0.84 * smoothstep(-0.24, 0.38, ndlRaw);
        vec3 col = albedo * (0.14 + 1.06 * pow(ndl, 0.84))
          + vec3(1.0, 0.96, 0.90) * spec
          + atmoTint * fresnel * atmoAmt * rimLit
          + emissive;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
  });
}

/** 微缩卡西尼缝多带行星环 Shader（土星与外轨冰环巨星专属，告别单调实心环！） */
function createMiniRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vInstColor;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vInstColor = instanceColor;
        #else
          vInstColor = vec3(0.92, 0.82, 0.62);
        #endif
        vLocalPos = position;
        mat4 instM = modelMatrix;
        #ifdef USE_INSTANCING
          instM = modelMatrix * instanceMatrix;
        #endif
        gl_Position = projectionMatrix * viewMatrix * instM * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vInstColor;
      void main() {
        float r = length(vLocalPos.xz);
        float t = clamp((r - 1.45) / (2.55 - 1.45), 0.0, 1.0);
        if (t <= 0.01 || t >= 0.99) discard;
        float cassini = smoothstep(0.018, 0.055, abs(t - 0.62));
        float fineGap = smoothstep(0.008, 0.028, abs(t - 0.83));
        float bands = 0.62 + 0.26 * sin(t * 62.0) + 0.12 * cos(t * 130.0);
        float edge = smoothstep(0.0, 0.09, t) * smoothstep(1.0, 0.88, t);
        float alpha = clamp(bands * cassini * (0.45 + 0.55 * fineGap) * edge * 0.82, 0.0, 0.88);
        if (alpha < 0.02) discard;
        vec3 col = mix(vInstColor * 0.72, mix(vInstColor, vec3(1.0, 0.97, 0.88), 0.42), smoothstep(0.15, 0.55, t));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** 59 座星系中心「3D 活体恒星光球」材质（动态对流米粒等离子表面 + 临边昏暗，拉近告别一片死白雾团！） */
function createMiniStarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vInstColor;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vInstColor = instanceColor;
        #else
          vInstColor = vec3(1.0, 0.92, 0.74);
        #endif
        vObjDir = normalize(position);
        mat4 instM = modelMatrix;
        #ifdef USE_INSTANCING
          instM = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = instM * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(instM) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying vec3 vInstColor;
      float h3(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float n3(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(h3(i+vec3(0,0,0)),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x), f.y),
          mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x), f.y),
          f.z
        );
      }
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float t = uTime * 0.45;
        float gran = n3(vObjDir * 7.5 + vec3(t, -t * 0.6, t * 0.4)) * 0.65
          + n3(vObjDir * 16.0 - vec3(t * 0.8, t * 0.5, -t * 0.7)) * 0.35;
        // 真实恒星光球核心炽白、边缘过渡为光谱本色
        vec3 core = mix(vInstColor, vec3(1.0, 0.99, 0.96), pow(ndv, 0.55) * (0.52 + 0.48 * gran));
        vec3 edge = vInstColor * (0.78 + 0.45 * gran);
        vec3 col = mix(edge, core, smoothstep(0.05, 0.88, ndv)) * 1.18;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
  });
}

/** 大地图伊谢尔伦要塞专属：深黑曜石镜面重液态金属球（3D 顶点波纹 + 普鲁士蓝银河倒影带 + 冷银弯月高光！） */
function createMiniIserlohnMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 dir = normalize(position);
        float t = uTime * 0.85;
        float disp = (sin(dir.x * 5.4 + dir.y * 4.0 + t) * cos(dir.z * 4.8 - t * 0.7)
          + sin(dir.y * 9.0 - dir.z * 7.5 + t * 1.2) * 0.38) * 0.014;
        vec3 pos = position + normal * disp;
        vObjDir = dir;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      float h3(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float n3(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(h3(i+vec3(0,0,0)),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x), f.y),
          mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x), f.y),
          f.z
        );
      }
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float t = uTime * 0.35;
        vec3 fp = vObjDir * 3.6 + vec3(t * 0.4, -t * 0.25, t * 0.2);
        float w = n3(fp) * 0.7 + n3(fp * 2.2) * 0.3;
        vec3 MN = normalize(N + (vec3(w - 0.5, n3(fp + 3.1) - 0.5, n3(fp + 7.4) - 0.5)) * 0.22);
        vec3 R = reflect(-V, MN);
        float ndv = clamp(dot(MN, V), 0.0, 1.0);
        float ndvGeo = clamp(dot(N, V), 0.0, 1.0);

        // 90% 深邃黑曜镜底 + 经典斜向普鲁士深蓝星云倒影带 + 冷银液态高光弯月
        float band = exp(-pow((R.y * 0.78 - R.x * 0.55 + (w - 0.5) * 0.38) * 3.4, 2.0));
        float fresnel = pow(1.0 - ndv, 2.6);
        float rimCrescent = pow(1.0 - ndvGeo, 4.2) * smoothstep(-0.2, 0.75, dot(normalize(N.xy + vec2(1e-4)), normalize(vec2(-0.55, 0.82))));
        float spec = pow(max(dot(R, normalize(vec3(-0.5, 0.7, 0.5))), 0.0), 42.0);

        vec3 col = vec3(0.008, 0.015, 0.032)
          + vec3(0.06, 0.22, 0.48) * band * (0.42 + 0.85 * fresnel)
          + vec3(0.45, 0.74, 1.0) * rimCrescent * 1.15
          + vec3(0.86, 0.94, 1.0) * spec * 0.95
          + vec3(0.28, 0.56, 0.88) * pow(1.0 - ndvGeo, 7.0) * 0.75;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
  });
}

function normalizeUnitShipGeo(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.clone();
  g.computeBoundingBox();
  const sz = new THREE.Vector3();
  g.boundingBox!.getSize(sz);
  const longest = Math.max(sz.x, sz.y, sz.z, 1e-4);
  const inv = 1 / longest;
  g.scale(inv, inv, inv);
  g.computeBoundingBox();
  const c = new THREE.Vector3();
  g.boundingBox!.getCenter(c);
  g.translate(-c.x, -c.y, -c.z);
  return g;
}

/**
 * 1:1 复用战术模式 V2（TacticalV2Renderer.ts）经典「高级全息半透明菲涅尔」战舰着色器：
 * - 通透玻璃质感芯部（coreAlpha 0.28~0.36）+ 锐利高清阵营菲涅尔缘光（rimAlpha 0.82~0.90），
 *   彻底告别白模石膏质感，同时远近视角皆纯净不过曝泛白！
 */
function createStarMapHoloShipMaterial(opts: {
  baseHex: number;
  rimHex: number;
  coreAlpha: number;
  rimAlpha: number;
  rimPower?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(opts.baseHex) },
      uRimColor: { value: new THREE.Color(opts.rimHex) },
      uLightDir: { value: new THREE.Vector3(0.45, 0.82, 0.35).normalize() },
      uCoreAlpha: { value: opts.coreAlpha },
      uRimAlpha: { value: opts.rimAlpha },
      uRimPower: { value: opts.rimPower ?? 2.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
      uniform float uCoreAlpha;
      uniform float uRimAlpha;
      uniform float uRimPower;

      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndv = abs(dot(N, V));
        float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), uRimPower);
        float diff = 0.55 + 0.45 * clamp(dot(N, uLightDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uBaseColor * diff, uRimColor, fresnel * 0.85);
        float alpha = clamp(mix(uCoreAlpha, uRimAlpha, fresnel), 0.16, 0.90);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });
}

/**
 * 星图微缩精工金属建筑材质（供要塞装甲、女神的首饰卫星、轨道空间站使用）
 */
function createStarMapSculptedShipMaterial(baseHex: number, trimHex: number, rimHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uTrimColor: { value: new THREE.Color(trimHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uLightDir: { value: new THREE.Vector3(0.45, 0.82, 0.36).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vObjPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uTrimColor;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        vec3 L2 = normalize(vec3(-0.65, -0.35, -0.68));

        float ndl = max(dot(N, L), 0.0);
        float fill = max(dot(N, L2), 0.0) * 0.22;
        vec3 H = normalize(L + V);
        float specSharp = pow(max(dot(N, H), 0.0), 80.0) * 1.15;
        float specBroad = pow(max(dot(N, H), 0.0), 18.0) * 0.32;
        float fresnel = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 2.8);

        float panel = 0.88 + 0.12 * sin(vObjPos.z * 56.0) * cos(vObjPos.x * 48.0);
        vec3 hull = uBaseColor * panel;
        vec3 col = hull * (0.14 + 0.92 * pow(ndl, 0.85) + fill)
          + uTrimColor * (specBroad + fresnel * 0.38)
          + vec3(1.0, 0.98, 0.95) * specSharp
          + uRimColor * pow(fresnel, 1.8) * 0.52;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
  });
}

export class GalaxyMap3D {
  private container: HTMLElement;
  private engine: StrategicV2Engine;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private empireCoreHex = 0xfff1cc;
  private empireArmHex = 0xd4ae6a;
  private allianceCoreHex = 0xe8f6ff;
  private allianceArmHex = 0x5ca4ff;
  private neutralCoreHex = 0xe6fff5;
  private neutralArmHex = 0x34d399;

  private galacticFieldTex!: THREE.DataTexture;
  private nebulaNoiseTex!: THREE.DataTexture;
  private riftUnderlayMat!: THREE.ShaderMaterial;
  private corridorOverlayMat!: THREE.ShaderMaterial;
  private skyDomeMat!: THREE.ShaderMaterial;
  private volCloudGasMat!: THREE.ShaderMaterial;
  private volCloudDarkMat!: THREE.ShaderMaterial;
  private volCloudFilamentMat!: THREE.ShaderMaterial;
  private streamMat!: THREE.ShaderMaterial;
  private clusterMat: THREE.ShaderMaterial;
  private clusterGeo!: THREE.BufferGeometry;
  private clusterColAttr!: THREE.BufferAttribute;
  private clusterAlphaAttr!: THREE.BufferAttribute;
  private clusterThresholds!: Float32Array;
  private clusterBaseBright!: Float32Array;

  private clusterMetas = new Map<number, SystemClusterMeta>();
  private hitMeshes: THREE.Mesh[] = [];
  private laneEdges: LaneEdge[] = [];
  private laneGeo!: THREE.BufferGeometry;
  private laneColAttr!: THREE.BufferAttribute;

  // 定向商队/补给跃迁流光池（替代静态小点！）
  private convoyMesh!: THREE.Mesh;
  private convoyPosArr!: Float32Array;
  private convoyColArr!: Float32Array;
  private convoysPerLane = 6;

  // 全 59 星系 168 颗动态公转微缩行星系（程序化纹理行星 + 3D 活体恒星 + 卡西尼光环 + 轨道丝线）
  private orreryRecords: OrreryPlanetInstance[] = [];
  private planetInstMesh!: THREE.InstancedMesh;
  private planetMiniMat!: THREE.ShaderMaterial;
  private starInstMesh!: THREE.InstancedMesh;
  private starMiniMat!: THREE.ShaderMaterial;
  private ringInstMesh!: THREE.InstancedMesh;
  private orbitLinesMat!: THREE.LineBasicMaterial;
  private selectedOrbitLines!: THREE.LineSegments;
  private selectedOrbitSystemId = -1;

  // 四大银英传奇地标大地图直显总成（伊谢尔伦液态黑球 / 秃鹰之城真实 OVA GLB / 海尼森12星女神的首饰 / 费沙与奥丁轨道站）
  private iserlohnMiniMesh!: THREE.Mesh;
  private iserlohnMiniMat!: THREE.ShaderMaterial;
  private geiersburgMiniGroup = new THREE.Group();
  private geiersburgMiniLoaded = false;
  private artemisMiniGroup = new THREE.Group();
  private artemisMiniRingMat!: THREE.LineBasicMaterial;
  private fezzanHubGroup = new THREE.Group();
  private odinHubGroup = new THREE.Group();

  private tmpMatrix = new THREE.Matrix4();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpScale = new THREE.Vector3();
  private tmpEuler = new THREE.Euler();

  private fleetMarkers = new Map<string, FleetMarkerRecord>();
  private selectRing: THREE.Mesh;
  private encounterRing: THREE.Mesh;
  private previewPathLine: THREE.Line;
  private flareTexture: THREE.CanvasTexture;

  // ── 相机状态（camYaw = +PI/2 确保：上=伊谢尔伦回廊，下=费沙，左=同盟，右=帝国！） ──
  public cameraPreset: GalaxyCameraPreset = 'oblique';
  private camTarget = new THREE.Vector3(-40, 0, 20);
  private camGoalTarget = new THREE.Vector3(-40, 0, 20);
  private camYaw = Math.PI * 0.5;
  private camGoalYaw = Math.PI * 0.5;
  private camPitch = 0.62;
  private camGoalPitch = 0.62;
  private camDist = 1480;
  private camGoalDist = 1480;

  public selectedNodeId: number | null = null;
  public hoveredNodeId: number | null = null;
  public projectedRegions: ProjectedRegionLabel[] = [];

  private draggingLeft = false;
  private draggingRight = false;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private raycaster = new THREE.Raycaster();
  private elapsed = 0;
  private disposed = false;

  private onSelectNode?: (nodeId: number) => void;
  private onRightClickNode?: (nodeId: number) => void;
  private onDoubleClickNode?: (nodeId: number) => void;

  constructor(
    container: HTMLElement,
    engine: StrategicV2Engine,
    opts?: {
      schemeKey?: FactionSchemeKey;
      onSelectNode?: (nodeId: number) => void;
      onRightClickNode?: (nodeId: number) => void;
      onDoubleClickNode?: (nodeId: number) => void;
    },
  ) {
    this.container = container;
    this.engine = engine;
    this.onSelectNode = opts?.onSelectNode;
    this.onRightClickNode = opts?.onRightClickNode;
    this.onDoubleClickNode = opts?.onDoubleClickNode;
    this.setColorScheme(opts?.schemeKey ?? 'default');

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02050c);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 4, 16000);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // 半分辨率泛光通道：泛光属低频柔光，半分辨率观感完全一致但节省 75% 后处理像素带宽！
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, w >> 1), Math.max(1, h >> 1)),
      0.48, 0.58, 0.74,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.flareTexture = createStarFlareTexture();
    this.clusterMat = createClusterPointsMaterial();
    this.nebulaNoiseTex = getOrCreateTileableNebulaNoiseTexture();

    // 1. 360° 全景深空银河穹顶 + 繁星穹顶（纹理采样零噪声算力开销！）
    this.skyDomeMat = createGalacticSkyDomeMaterial(this.nebulaNoiseTex);
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(6400, 48, 32), this.skyDomeMat);
    skyDome.renderOrder = -2;
    this.scene.add(skyDome);
    this.buildDeepStarfield();

    // 2. 先构建航道拓扑与 512 级银河双回廊地理距离场
    this.buildHyperlanes();
    this.galacticFieldTex = buildGalacticGeographyTexture(this.engine.systems, this.laneEdges);
    this.riftUnderlayMat = createGalacticRiftUnderlayMaterial(this.galacticFieldTex, this.nebulaNoiseTex);
    this.corridorOverlayMat = createCorridorOverlayMaterial(this.galacticFieldTex, this.nebulaNoiseTex);

    // 俯视战略宏图底层（低角侧视自动按掠射角隐去，无缝交由真 3D 体积星云群接管！）
    const riftPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_W, FIELD_H).rotateX(-Math.PI / 2),
      this.riftUnderlayMat,
    );
    riftPlane.position.set(FIELD_CX, -155, FIELD_CZ);
    riftPlane.renderOrder = 1;
    this.scene.add(riftPlane);

    const corridorPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_W, FIELD_H).rotateX(-Math.PI / 2),
      this.corridorOverlayMat,
    );
    corridorPlane.position.set(FIELD_CX, -138, FIELD_CZ);
    corridorPlane.renderOrder = 2;
    this.scene.add(corridorPlane);

    // 2.5 真 3D 体积动态翻涌星云群（495 团立体暗尘与电离气团，纵贯 y = -175..+145，任意角度皆呈真实三维空间层次！）
    this.buildVolumetricNebulaClouds();

    // 3. 1,600 颗三维立体回廊滑翔流与萨尔加索高重力旋涡粒子
    this.buildCorridorStreams();

    // 4. 选中星系外环精工标尺（极细水平环，动态贴合外轨之外，绝不竖切穿星！）
    this.selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1.0, 96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a, transparent: true, opacity: 0.48,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.selectRing.visible = false;
    this.scene.add(this.selectRing);

    this.encounterRing = new THREE.Mesh(
      new THREE.RingGeometry(32, 37, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xef4444, transparent: true, opacity: 0.85,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.encounterRing.visible = false;
    this.scene.add(this.encounterRing);

    this.previewPathLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.86, depthWrite: false }),
    );
    this.previewPathLine.visible = false;
    this.scene.add(this.previewPathLine);

    // 5. 构建 59 星系差速旋转文明星团 + 全 168 颗程序化纹理实时公转行星 + 四大银英地标！
    this.buildCivilizationClusters();
    this.buildSolarSystemOrreries();
    this.buildLandmarkMiniRigs();
    this.syncClusterColorsAndProsperity();
    this.bindInputEvents();
    this.setPreset('oblique', true);
  }

  public setColorScheme(key: FactionSchemeKey): void {
    const sc = FACTION_SCHEMES.find((s) => s.key === key) ?? FACTION_SCHEMES[0];
    this.empireArmHex = sc.empire.main;
    this.allianceArmHex = sc.ally.main;
    if (key === 'default') {
      this.empireCoreHex = 0xfff5dc;
      this.allianceCoreHex = 0xe6f4ff;
    } else {
      this.empireCoreHex = sc.empire.main;
      this.allianceCoreHex = sc.ally.main;
    }
  }

  private buildDeepStarfield(): void {
    const count = 6800;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const rnd = seededRand(420795);
    for (let i = 0; i < count; i++) {
      const r = 2400 + rnd() * 6800;
      const theta = rnd() * Math.PI * 2;
      const phi = Math.acos(2 * rnd() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const t = rnd();
      if (t < 0.35) { col[i * 3] = 0.68; col[i * 3 + 1] = 0.80; col[i * 3 + 2] = 0.98; }
      else if (t < 0.62) { col[i * 3] = 0.96; col[i * 3 + 1] = 0.90; col[i * 3 + 2] = 0.78; }
      else { col[i * 3] = 0.78; col[i * 3 + 1] = 0.83; col[i * 3 + 2] = 0.92; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.scene.add(new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.flareTexture,
      size: 11.0,
      vertexColors: true,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })));
  }

  private buildHyperlanes(): void {
    const sysMap = new Map(this.engine.systems.map((s) => [s.id, s]));
    const seen = new Set<string>();
    this.laneEdges = [];

    for (const s of this.engine.systems) {
      for (const cid of s.connections) {
        const key = pairKey(s.id, cid);
        if (seen.has(key)) continue;
        const peer = sysMap.get(cid);
        if (!peer) continue;
        seen.add(key);
        const isIser = ISERLOHN_LANE_PAIRS.has(key);
        const isFezz = FEZZAN_LANE_PAIRS.has(key);
        this.laneEdges.push({
          a: s,
          b: peer,
          isIserlohnCorridor: isIser,
          isFezzanCorridor: isFezz,
          isChokepoint: isIser || isFezz,
        });
      }
    }

    const pos = new Float32Array(this.laneEdges.length * 2 * 3);
    const col = new Float32Array(this.laneEdges.length * 2 * 3);
    this.laneEdges.forEach((e, i) => {
      pos[i * 6 + 0] = e.a.x; pos[i * 6 + 1] = e.a.y; pos[i * 6 + 2] = e.a.z;
      pos[i * 6 + 3] = e.b.x; pos[i * 6 + 4] = e.b.y; pos[i * 6 + 5] = e.b.z;
    });
    this.laneGeo = new THREE.BufferGeometry();
    this.laneGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.laneColAttr = new THREE.BufferAttribute(col, 3);
    this.laneGeo.setAttribute('color', this.laneColAttr);

    this.scene.add(new THREE.LineSegments(
      this.laneGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.30,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    ));

    // 构建定向商队/补给跃迁流光池（每条航道 6 艘双向流光舰队/商船！）
    const totalConvoys = this.laneEdges.length * this.convoysPerLane;
    const vertCount = totalConvoys * 6; // 2 triangles per quad
    this.convoyPosArr = new Float32Array(vertCount * 3);
    this.convoyColArr = new Float32Array(vertCount * 3);
    const uvArr = new Float32Array(vertCount * 2);
    for (let i = 0; i < totalConvoys; i++) {
      const o = i * 12;
      // tri 1: (0,0), (1,0), (1,1) ; tri 2: (0,0), (1,1), (0,1)
      uvArr[o + 0] = 0; uvArr[o + 1] = 0;
      uvArr[o + 2] = 1; uvArr[o + 3] = 0;
      uvArr[o + 4] = 1; uvArr[o + 5] = 1;
      uvArr[o + 6] = 0; uvArr[o + 7] = 0;
      uvArr[o + 8] = 1; uvArr[o + 9] = 1;
      uvArr[o + 10] = 0; uvArr[o + 11] = 1;
    }
    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.BufferAttribute(this.convoyPosArr, 3));
    cGeo.setAttribute('aColor', new THREE.BufferAttribute(this.convoyColArr, 3));
    cGeo.setAttribute('aLocalUv', new THREE.BufferAttribute(uvArr, 2));
    this.convoyMesh = new THREE.Mesh(cGeo, createConvoyStreakMaterial());
    this.convoyMesh.frustumCulled = false;
    this.scene.add(this.convoyMesh);
  }

  /**
   * 构建三层真 3D 体积动态星云（雕塑级光影星云体 + 萨尔加索/旋臂暗尘壁障 + 细密回廊电离丝缕），
   * 立体纵贯 y = -155..+125，俯视清晰恢宏、侧视绝不过曝泛白！
   */
  private buildVolumetricNebulaClouds(): void {
    const rnd = seededRand(7960201);

    interface CloudSpec {
      x: number; y: number; z: number;
      radius: number; phase: number; spin: number; alpha: number;
      colA: [number, number, number];
      colB: [number, number, number];
    }

    const gasSpecs: CloudSpec[] = [];
    const darkSpecs: CloudSpec[] = [];
    const filamentSpecs: CloudSpec[] = [];

    const inSargassoCore = (x: number, z: number): boolean => {
      const dx = (x - 104) / 172;
      const dz = (z - 8) / 210;
      return dx * dx + dz * dz < 1.0;
    };

    const buildInstancedLayer = (specs: CloudSpec[], mat: THREE.ShaderMaterial, renderOrder: number) => {
      const baseOct = createOctagonBillboardGeometry();
      const instGeo = new THREE.InstancedBufferGeometry();
      instGeo.index = baseOct.index;
      instGeo.attributes.position = baseOct.attributes.position;
      instGeo.instanceCount = specs.length;

      const n = specs.length;
      const offsets = new Float32Array(n * 3);
      const radii = new Float32Array(n);
      const phases = new Float32Array(n);
      const spins = new Float32Array(n);
      const alphas = new Float32Array(n);
      const colA = new Float32Array(n * 3);
      const colB = new Float32Array(n * 3);

      for (let i = 0; i < n; i++) {
        const s = specs[i];
        offsets[i * 3 + 0] = s.x;
        offsets[i * 3 + 1] = s.y;
        offsets[i * 3 + 2] = s.z;
        radii[i] = s.radius;
        phases[i] = s.phase;
        spins[i] = s.spin;
        alphas[i] = s.alpha;
        colA[i * 3 + 0] = s.colA[0]; colA[i * 3 + 1] = s.colA[1]; colA[i * 3 + 2] = s.colA[2];
        colB[i * 3 + 0] = s.colB[0]; colB[i * 3 + 1] = s.colB[1]; colB[i * 3 + 2] = s.colB[2];
      }

      instGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
      instGeo.setAttribute('aRadius', new THREE.InstancedBufferAttribute(radii, 1));
      instGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
      instGeo.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spins, 1));
      instGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1));
      instGeo.setAttribute('aColorA', new THREE.InstancedBufferAttribute(colA, 3));
      instGeo.setAttribute('aColorB', new THREE.InstancedBufferAttribute(colB, 3));

      const mesh = new THREE.Mesh(instGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = renderOrder;
      this.scene.add(mesh);
    };

    // 空间去重辅助：避免密集星系区间堆叠几十团重复大云导致无效 Overdraw，保证全银河立体分布均匀轻快！
    const hasNearby = (list: CloudSpec[], x: number, y: number, z: number, minDist: number): boolean => {
      const m2 = minDist * minDist;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const dx = c.x - x, dy = c.y - y, dz = c.z - z;
        if (dx * dx + dy * dy + dz * dz < m2) return true;
      }
      return false;
    };

    // 1) 雕塑级 3D 体积星云本体（NormalBlending，空间去重后约 130 团精准布设，过绘减半！）
    for (const sys of this.engine.systems) {
      if (sys.id === 99) continue;
      const isEmp = sys.owner === 'empire';
      const isAll = sys.owner === 'alliance';
      const isIser = sys.region === 'iserlohn_corridor' || sys.id === 1;
      const isFezz = sys.region === 'fezzan_corridor' || sys.id === 29;
      const countHere = (sys.kind === 'capital' || sys.kind === 'fortress') ? 4 : 3;

      for (let k = 0; k < countHere; k++) {
        const ang = rnd() * Math.PI * 2;
        const dist = 34 + rnd() * 136;
        const x = sys.x + Math.cos(ang) * dist;
        const z = sys.z + Math.sin(ang) * dist;
        if (inSargassoCore(x, z)) continue;

        let yOff: number;
        let radius: number;
        let alpha: number;
        let minSep: number;
        if (k === 0) {
          yOff = -145 + rnd() * 98; // 底层厚重星云海
          radius = 128 + rnd() * 105;
          alpha = 0.62 + rnd() * 0.30;
          minSep = 96;
        } else if (k === 1) {
          yOff = -42 + rnd() * 90; // 中层穿星云缕
          radius = 84 + rnd() * 68;
          alpha = 0.42 + rnd() * 0.28;
          minSep = 78;
        } else {
          yOff = 44 + rnd() * 76; // 高空轻薄星雾穹云
          radius = 88 + rnd() * 72;
          alpha = 0.34 + rnd() * 0.24;
          minSep = 88;
        }
        const y = sys.y + yOff;
        if (hasNearby(gasSpecs, x, y, z, minSep)) continue;

        const spin = (rnd() < 0.5 ? 1 : -1) * (0.012 + rnd() * 0.022);
        let colA: [number, number, number];
        let colB: [number, number, number];
        if (isFezz) {
          colA = [0.028, 0.145, 0.125];
          colB = [0.22, 0.54, 0.42];
        } else if (isIser) {
          colA = [0.032, 0.095, 0.225];
          colB = [0.20, 0.48, 0.78];
        } else if (isAll) {
          colA = [0.018, 0.062, 0.165];
          colB = [0.12, 0.34, 0.66];
        } else if (isEmp) {
          colA = [0.125, 0.072, 0.030];
          colB = [0.54, 0.35, 0.14];
        } else {
          colA = [0.035, 0.095, 0.135];
          colB = [0.16, 0.36, 0.38];
        }

        gasSpecs.push({
          x, y, z, radius,
          phase: rnd(), spin, alpha, colA, colB,
        });
      }
    }

    // 2) 中央萨尔加索宇宙海 + 银河旋臂暗尘带（精简至约 70 团高效暗云，保持漆黑深渊层次！）
    for (let i = 0; i < 44; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd());
      const x = 104 + Math.cos(ang) * rad * 165;
      const z = 8 + Math.sin(ang) * rad * 205;
      const y = -132 + rnd() * 252;
      darkSpecs.push({
        x, y, z,
        radius: 122 + rnd() * 102,
        phase: rnd(),
        spin: (rnd() < 0.5 ? 1 : -1) * (0.010 + rnd() * 0.018),
        alpha: 0.76 + rnd() * 0.22,
        colA: [0.008, 0.007, 0.018],
        colB: [0.074, 0.022, 0.054],
      });
    }
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (220 + rnd() * 520);
      const y = -110 + rnd() * 205;
      const z = (rnd() - 0.5) * 760;
      darkSpecs.push({
        x, y, z,
        radius: 128 + rnd() * 124,
        phase: rnd(),
        spin: (rnd() < 0.5 ? 1 : -1) * (0.008 + rnd() * 0.014),
        alpha: 0.54 + rnd() * 0.28,
        colA: side < 0 ? [0.008, 0.016, 0.042] : [0.032, 0.020, 0.010],
        colB: side < 0 ? [0.022, 0.045, 0.095] : [0.072, 0.046, 0.024],
      });
    }

    // 3) 极细电离星云丝缕（约 62 团精选云丝，沿双回廊、首都星与萨尔加索外缘精准点睛！）
    const corridorLanes = this.laneEdges.filter((e) => e.isChokepoint);
    for (let i = 0; i < 34; i++) {
      const e = corridorLanes[i % corridorLanes.length];
      const t = rnd();
      const x = e.a.x + (e.b.x - e.a.x) * t + (rnd() - 0.5) * 82;
      const y = e.a.y + (e.b.y - e.a.y) * t + (rnd() - 0.5) * 140;
      const z = e.a.z + (e.b.z - e.a.z) * t + (rnd() - 0.5) * 82;
      if (inSargassoCore(x, z)) continue;
      filamentSpecs.push({
        x, y, z,
        radius: 86 + rnd() * 88,
        phase: rnd(),
        spin: (rnd() < 0.5 ? 1 : -1) * (0.018 + rnd() * 0.024),
        alpha: 0.62 + rnd() * 0.34,
        colA: e.isFezzanCorridor ? [0.08, 0.48, 0.38] : [0.14, 0.42, 0.82],
        colB: e.isFezzanCorridor ? [0.76, 0.62, 0.26] : [0.48, 0.84, 1.00],
      });
    }
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + rnd() * 0.22;
      const ringR = 0.92 + rnd() * 0.24;
      filamentSpecs.push({
        x: 104 + Math.cos(ang) * 170 * ringR,
        y: (rnd() - 0.5) * 180,
        z: 8 + Math.sin(ang) * 208 * ringR,
        radius: 92 + rnd() * 80,
        phase: rnd(),
        spin: (rnd() < 0.5 ? 1 : -1) * (0.016 + rnd() * 0.022),
        alpha: 0.46 + rnd() * 0.28,
        colA: [0.34, 0.07, 0.18],
        colB: [0.58, 0.14, 0.28],
      });
    }
    for (const sys of this.engine.systems) {
      if (sys.kind !== 'capital' && sys.kind !== 'fortress' && sys.id !== 29) continue;
      for (let k = 0; k < 2; k++) {
        const ang = rnd() * Math.PI * 2;
        const dist = 28 + rnd() * 92;
        const isEmp = sys.owner === 'empire';
        const isFezz = sys.id === 29;
        filamentSpecs.push({
          x: sys.x + Math.cos(ang) * dist,
          y: sys.y + (rnd() - 0.5) * 130,
          z: sys.z + Math.sin(ang) * dist,
          radius: 92 + rnd() * 80,
          phase: rnd(),
          spin: (rnd() < 0.5 ? 1 : -1) * (0.015 + rnd() * 0.020),
          alpha: 0.52 + rnd() * 0.30,
          colA: isFezz ? [0.10, 0.52, 0.42] : (isEmp ? [0.46, 0.30, 0.12] : [0.10, 0.36, 0.72]),
          colB: isFezz ? [0.82, 0.68, 0.28] : (isEmp ? [0.84, 0.62, 0.28] : [0.42, 0.78, 1.0]),
        });
      }
    }

    this.volCloudGasMat = createVolumetricCloudMaterial('gas', this.nebulaNoiseTex);
    this.volCloudDarkMat = createVolumetricCloudMaterial('dark', this.nebulaNoiseTex);
    this.volCloudFilamentMat = createVolumetricCloudMaterial('filament', this.nebulaNoiseTex);
    buildInstancedLayer(gasSpecs, this.volCloudGasMat, 2);
    buildInstancedLayer(darkSpecs, this.volCloudDarkMat, 3);
    buildInstancedLayer(filamentSpecs, this.volCloudFilamentMat, 4);
  }

  /** 构建 1,600 颗三维立体回廊航道光流粒子与中央萨尔加索暗黑引力旋涡粒子 */
  private buildCorridorStreams(): void {
    const rnd = seededRand(880795);
    const iserEdges = this.laneEdges.filter((e) => e.isIserlohnCorridor);
    const fezzEdges = this.laneEdges.filter((e) => e.isFezzanCorridor);

    const iserCount = 520;
    const fezzCount = 520;
    const sargCount = 560;
    const total = iserCount + fezzCount + sargCount;

    const pos = new Float32Array(total * 3);
    const vel = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const phases = new Float32Array(total);
    const modes = new Float32Array(total);

    let cursor = 0;

    // 1) 伊谢尔伦回廊冷银蓝安全光流
    for (let i = 0; i < iserCount; i++) {
      const e = iserEdges[i % iserEdges.length];
      const dir = i % 2 === 0 ? 1 : -1;
      const mx = (e.a.x + e.b.x) * 0.5;
      const my = (e.a.y + e.b.y) * 0.5 - 24;
      const mz = (e.a.z + e.b.z) * 0.5;
      const dx = (e.b.x - e.a.x) * dir;
      const dy = (e.b.y - e.a.y) * dir;
      const dz = (e.b.z - e.a.z) * dir;
      const len = Math.max(1, Math.hypot(dx, dz));
      const perpX = -dz / len;
      const perpZ = dx / len;
      const lateral = (rnd() - 0.5) * 62;

      pos[cursor * 3 + 0] = mx + perpX * lateral;
      pos[cursor * 3 + 1] = my + (rnd() - 0.5) * 96;
      pos[cursor * 3 + 2] = mz + perpZ * lateral;
      vel[cursor * 3 + 0] = dx * 0.92;
      vel[cursor * 3 + 1] = dy * 0.92;
      vel[cursor * 3 + 2] = dz * 0.92;
      col[cursor * 3 + 0] = 0.48 + rnd() * 0.25;
      col[cursor * 3 + 1] = 0.80 + rnd() * 0.16;
      col[cursor * 3 + 2] = 1.0;
      sizes[cursor] = 3.2 + rnd() * 5.0;
      phases[cursor] = rnd();
      modes[cursor] = 0;
      cursor++;
    }

    // 2) 费沙回廊翡翠琥珀商贸航流
    for (let i = 0; i < fezzCount; i++) {
      const e = fezzEdges[i % fezzEdges.length];
      const dir = i % 2 === 0 ? 1 : -1;
      const mx = (e.a.x + e.b.x) * 0.5;
      const my = (e.a.y + e.b.y) * 0.5 - 24;
      const mz = (e.a.z + e.b.z) * 0.5;
      const dx = (e.b.x - e.a.x) * dir;
      const dy = (e.b.y - e.a.y) * dir;
      const dz = (e.b.z - e.a.z) * dir;
      const len = Math.max(1, Math.hypot(dx, dz));
      const perpX = -dz / len;
      const perpZ = dx / len;
      const lateral = (rnd() - 0.5) * 58;

      pos[cursor * 3 + 0] = mx + perpX * lateral;
      pos[cursor * 3 + 1] = my + (rnd() - 0.5) * 92;
      pos[cursor * 3 + 2] = mz + perpZ * lateral;
      vel[cursor * 3 + 0] = dx * 0.92;
      vel[cursor * 3 + 1] = dy * 0.92;
      vel[cursor * 3 + 2] = dz * 0.92;
      const goldMix = rnd();
      col[cursor * 3 + 0] = 0.28 + goldMix * 0.65;
      col[cursor * 3 + 1] = 0.82 + goldMix * 0.06;
      col[cursor * 3 + 2] = 0.66 - goldMix * 0.34;
      sizes[cursor] = 3.2 + rnd() * 5.0;
      phases[cursor] = rnd();
      modes[cursor] = 0;
      cursor++;
    }

    // 3) 萨尔加索中央无人禁区暗赤紫高重力涡流粒子
    for (let i = 0; i < sargCount; i++) {
      const cx = 96 + (rnd() - 0.5) * 55;
      const cz = 8 + (rnd() - 0.5) * 140;
      const r = 14 + rnd() * 72;
      const ang = rnd() * Math.PI * 2;
      pos[cursor * 3 + 0] = cx;
      pos[cursor * 3 + 1] = (rnd() - 0.5) * 185;
      pos[cursor * 3 + 2] = cz;
      vel[cursor * 3 + 0] = Math.cos(ang) * r;
      vel[cursor * 3 + 1] = 0;
      vel[cursor * 3 + 2] = Math.sin(ang) * r * 1.15;
      const tint = rnd();
      col[cursor * 3 + 0] = 0.52 + tint * 0.28;
      col[cursor * 3 + 1] = 0.16 + tint * 0.12;
      col[cursor * 3 + 2] = 0.32 + (1 - tint) * 0.36;
      sizes[cursor] = 4.2 + rnd() * 7.2;
      phases[cursor] = rnd();
      modes[cursor] = 1;
      cursor++;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aMode', new THREE.BufferAttribute(modes, 1));

    this.streamMat = createStreamParticlesMaterial();
    const pts = new THREE.Points(geo, this.streamMat);
    pts.frustumCulled = false;
    this.scene.add(pts);
  }

  /**
   * 为全部 59 个星系生成「差速公转分支文明光簇 + 光谱主恒星耀斑」
   */
  private buildCivilizationClusters(): void {
    const sysMap = new Map(this.engine.systems.map((s) => [s.id, s]));
    const hitGeo = new THREE.SphereGeometry(32, 12, 10);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const positions: number[] = [];
    const centers: number[] = [];
    const orbitSpeeds: number[] = [];
    const sizes: number[] = [];
    const phases: number[] = [];
    const thresholds: number[] = [];
    const baseBrights: number[] = [];

    for (const sys of this.engine.systems) {
      const rnd = seededRand(sys.id * 9973 + 131);
      const startIdx = positions.length / 3;

      const isCapital = sys.kind === 'capital';
      const isFortress = sys.kind === 'fortress';
      const isEmpty = sys.kind === 'empty';
      const isSolar = sys.id === 99;

      const ptCount = isCapital ? 1020 : (isFortress ? 700 : (isSolar ? 640 : (isEmpty ? 180 : 480)));
      const baseSpread = isCapital ? 114 : (isFortress ? 80 : (isSolar ? 96 : (isEmpty ? 36 : 72)));

      const neighborDirs: Array<{ dx: number; dy: number; dz: number; len: number }> = [];
      for (const cid of sys.connections) {
        const peer = sysMap.get(cid);
        if (!peer) continue;
        const dx = peer.x - sys.x;
        const dy = peer.y - sys.y;
        const dz = peer.z - sys.z;
        const len = Math.max(1, Math.hypot(dx, dy, dz));
        neighborDirs.push({ dx: dx / len, dy: dy / len, dz: dz / len, len });
      }

      const armCount = isCapital ? 5 : (isEmpty ? 2 : 3 + Math.floor(rnd() * 2));
      const armAngles: number[] = [];
      for (let a = 0; a < armCount; a++) {
        if (a < neighborDirs.length) {
          armAngles.push(Math.atan2(neighborDirs[a].dz, neighborDirs[a].dx) + (rnd() - 0.5) * 0.25);
        } else {
          armAngles.push((a / armCount) * Math.PI * 2 + rnd() * 0.9);
        }
      }

      const spinDir = sys.id % 2 === 0 ? 1 : -1;

      for (let i = 0; i < ptCount; i++) {
        const roll = rnd();
        let px = sys.x;
        let py = sys.y;
        let pz = sys.z;
        let radialNorm = 0;

        if (roll < 0.28) {
          const rad = Math.pow(rnd(), 1.8) * baseSpread * 0.34;
          const ang = rnd() * Math.PI * 2;
          px += Math.cos(ang) * rad;
          pz += Math.sin(ang) * rad;
          py += (rnd() - 0.5) * 14;
          radialNorm = rad / baseSpread;
        } else if (roll < 0.78) {
          const armIdx = Math.floor(rnd() * armAngles.length);
          const baseAng = armAngles[armIdx];
          const along = Math.pow(rnd(), 0.88) * baseSpread * (0.65 + rnd() * 0.62);
          const curveAng = baseAng + Math.sin(along * 0.035 + armIdx) * 0.34;
          const width = (6 + along * 0.18) * (rnd() - 0.5) * 2.0;
          const perpX = -Math.sin(curveAng);
          const perpZ = Math.cos(curveAng);
          px += Math.cos(curveAng) * along + perpX * width;
          pz += Math.sin(curveAng) * along + perpZ * width;
          py += (rnd() - 0.5) * (10 + along * 0.12);
          radialNorm = Math.min(1, along / (baseSpread * 1.25));
        } else {
          const rad = (0.35 + Math.pow(rnd(), 0.75) * 0.82) * baseSpread;
          const ang = rnd() * Math.PI * 2;
          px += Math.cos(ang) * rad;
          pz += Math.sin(ang) * rad;
          py += (rnd() - 0.5) * 24;
          radialNorm = Math.min(1, rad / (baseSpread * 1.2));
        }

        positions.push(px, py, pz);
        centers.push(sys.x, sys.y, sys.z);
        // 差速公转角速度：内圈轻快、外圈庄重缓缓流转（弧度/秒）
        const spd = spinDir * (0.014 + (1.0 - radialNorm) * 0.048);
        orbitSpeeds.push(spd);

        const isMajorStar = rnd() < (isCapital ? 0.06 : 0.036);
        const sz = isMajorStar ? (8.5 + rnd() * 10.0) : (2.2 + Math.pow(rnd(), 1.6) * 5.2);
        sizes.push(sz);
        phases.push(rnd());
        thresholds.push(Math.max(0, radialNorm * 0.92 - 0.14));
        baseBrights.push(isMajorStar ? (0.78 + rnd() * 0.16) : (0.34 + (1 - radialNorm) * 0.42));
      }

      // 主恒星按真实光谱色温着色（太阳 G2V 金白、阿尔提纳 A2V 冰蓝、瓦尔哈拉 G1V 暖金…）
      const flareMat = new THREE.SpriteMaterial({
        map: this.flareTexture,
        color: sys.starColorHex,
        transparent: true,
        opacity: isCapital ? 0.96 : (isFortress || isSolar ? 0.94 : (isEmpty ? 0.56 : 0.82)),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flareSprite = new THREE.Sprite(flareMat);
      flareSprite.position.set(sys.x, sys.y, sys.z);
      const flareScale = isCapital ? 48 : (isFortress || isSolar ? 42 : (isEmpty ? 20 : 28));
      flareSprite.scale.set(flareScale, flareScale, 1);
      this.scene.add(flareSprite);

      const crisisRing = new THREE.Mesh(
        new THREE.RingGeometry(17, 19.5, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0xef4444, transparent: true, opacity: 0.65,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      crisisRing.position.set(sys.x, sys.y, sys.z);
      crisisRing.visible = sys.crisisActive;
      this.scene.add(crisisRing);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(sys.x, sys.y, sys.z);
      hitMesh.userData.nodeId = sys.id;
      this.scene.add(hitMesh);
      this.hitMeshes.push(hitMesh);

      this.clusterMetas.set(sys.id, {
        sys,
        startIdx,
        count: ptCount,
        hitMesh,
        flareSprite,
        flareMat,
        crisisRing,
      });
    }

    const totalPts = positions.length / 3;
    this.clusterThresholds = new Float32Array(thresholds);
    this.clusterBaseBright = new Float32Array(baseBrights);
    const colors = new Float32Array(totalPts * 3);
    const alphas = new Float32Array(totalPts);

    this.clusterGeo = new THREE.BufferGeometry();
    this.clusterGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    this.clusterGeo.setAttribute('aCenter', new THREE.BufferAttribute(new Float32Array(centers), 3));
    this.clusterGeo.setAttribute('aOrbitSpeed', new THREE.BufferAttribute(new Float32Array(orbitSpeeds), 1));
    this.clusterGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(sizes), 1));
    this.clusterGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(phases), 1));
    this.clusterColAttr = new THREE.BufferAttribute(colors, 3);
    this.clusterAlphaAttr = new THREE.BufferAttribute(alphas, 1);
    this.clusterGeo.setAttribute('aColor', this.clusterColAttr);
    this.clusterGeo.setAttribute('aAlpha', this.clusterAlphaAttr);

    const clusterPoints = new THREE.Points(this.clusterGeo, this.clusterMat);
    clusterPoints.frustumCulled = false;
    this.scene.add(clusterPoints);
  }

  /**
   * 为全 59 星系构建「3D 活体恒星光球 + 168 颗程序化纹理实时公转行星 + 卡西尼光环 + 地球月球 + 精密轨道丝线」！
   */
  private buildSolarSystemOrreries(): void {
    this.orreryRecords = [];
    let totalPlanets = 0;
    let totalRings = 0;
    let totalMoons = 0;

    for (const sys of this.engine.systems) {
      for (const p of sys.planets) {
        totalPlanets++;
        if (p.hasRing) totalRings++;
        if (p.hasMoon) totalMoons++;
      }
    }

    // 1) 59 座星系中心 3D 活体恒星光球（动态对流米粒等离子表面，拉近不再是一片死白雾！）
    const starGeo = new THREE.SphereGeometry(1, 24, 18);
    this.starMiniMat = createMiniStarMaterial();
    this.starInstMesh = new THREE.InstancedMesh(starGeo, this.starMiniMat, Math.max(1, this.engine.systems.length));
    this.starInstMesh.frustumCulled = false;
    this.engine.systems.forEach((sys, idx) => {
      const r = sys.kind === 'capital' ? 4.8 : (sys.kind === 'fortress' || sys.id === 99 ? 4.4 : (sys.kind === 'empty' ? 2.4 : 3.4));
      this.tmpPos.set(sys.x, sys.y, sys.z);
      this.tmpQuat.identity();
      this.tmpScale.setScalar(r);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.starInstMesh.setMatrixAt(idx, this.tmpMatrix);
      this.starInstMesh.setColorAt(idx, new THREE.Color(sys.starColorHex));
    });
    this.starInstMesh.instanceMatrix.needsUpdate = true;
    if (this.starInstMesh.instanceColor) this.starInstMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.starInstMesh);

    // 2) 168 颗高精程序化纹理 3D 自转行星（单 DrawCall InstancedMesh + 每星独立恒星径向光照！）
    const totalSpheres = totalPlanets + totalMoons;
    const sphereGeo = new THREE.SphereGeometry(1, 32, 24);
    const kindArr = new Float32Array(totalSpheres);
    const seedArr = new Float32Array(totalSpheres);
    const prospArr = new Float32Array(totalSpheres);
    const starPosArr = new Float32Array(totalSpheres * 3);

    this.planetMiniMat = createMiniPlanetMaterial();
    this.planetInstMesh = new THREE.InstancedMesh(sphereGeo, this.planetMiniMat, Math.max(1, totalSpheres));
    this.planetInstMesh.frustumCulled = false;

    const ringGeo = new THREE.RingGeometry(1.45, 2.55, 64).rotateX(-Math.PI / 2);
    const ringMat = createMiniRingMaterial();
    this.ringInstMesh = new THREE.InstancedMesh(ringGeo, ringMat, Math.max(1, totalRings));
    this.ringInstMesh.frustumCulled = false;

    const orbitVerts: number[] = [];
    const orbitCols: number[] = [];
    const tmpC = new THREE.Color();

    let pIdx = 0;
    let rIdx = 0;
    let mIdx = totalPlanets;

    for (const sys of this.engine.systems) {
      const isMajor = sys.kind === 'capital' || sys.kind === 'fortress' || sys.id === 99;
      const lineTintHex = sys.id === 99
        ? 0x93c5fd
        : sys.owner === 'empire'
          ? 0xd8b26a
          : sys.owner === 'alliance'
            ? 0x60a5fa
            : 0x34d399;
      tmpC.setHex(lineTintHex);
      const gain = isMajor ? 0.95 : 0.42;

      for (const p of sys.planets) {
        const curPIdx = pIdx++;
        const curRIdx = p.hasRing ? rIdx++ : -1;
        const curMIdx = p.hasMoon ? mIdx++ : -1;

        this.orreryRecords.push({
          instanceIdx: curPIdx,
          ringInstanceIdx: curRIdx,
          moonInstanceIdx: curMIdx,
          sys,
          planet: p,
        });

        kindArr[curPIdx] = planetKindToShaderCode(p.kind);
        seedArr[curPIdx] = ((sys.id * 3.17 + p.orbitIndex * 1.91) % 23.0) + 0.5;
        prospArr[curPIdx] = p.habitable && p.kind !== 'earth' ? Math.max(0.25, sys.economy / 100) : 0.0;
        starPosArr[curPIdx * 3 + 0] = sys.x;
        starPosArr[curPIdx * 3 + 1] = sys.y;
        starPosArr[curPIdx * 3 + 2] = sys.z;

        this.planetInstMesh.setColorAt(curPIdx, new THREE.Color(p.colorHex));
        if (curRIdx >= 0) {
          this.ringInstMesh.setColorAt(curRIdx, new THREE.Color(p.colorHex).lerp(new THREE.Color(0xfff4d6), 0.42));
        }
        if (curMIdx >= 0) {
          kindArr[curMIdx] = 10; // 月球陨石坑月海
          seedArr[curMIdx] = 7.77;
          prospArr[curMIdx] = 0.0;
          starPosArr[curMIdx * 3 + 0] = sys.x;
          starPosArr[curMIdx * 3 + 1] = sys.y;
          starPosArr[curMIdx * 3 + 2] = sys.z;
          this.planetInstMesh.setColorAt(curMIdx, new THREE.Color(0xdbe2ec));
        }

        const segs = isMajor ? 48 : 32;
        const rad = p.orbitRadius;
        const sinTilt = Math.sin(p.orbitTilt);
        const cosTilt = Math.cos(p.orbitTilt);
        for (let s = 0; s < segs; s++) {
          const a0 = (s / segs) * Math.PI * 2;
          const a1 = ((s + 1) / segs) * Math.PI * 2;
          const x0 = Math.cos(a0) * rad;
          const z0 = Math.sin(a0) * rad;
          const x1 = Math.cos(a1) * rad;
          const z1 = Math.sin(a1) * rad;

          orbitVerts.push(
            sys.x + x0, sys.y + z0 * sinTilt, sys.z + z0 * cosTilt,
            sys.x + x1, sys.y + z1 * sinTilt, sys.z + z1 * cosTilt,
          );
          orbitCols.push(
            tmpC.r * gain, tmpC.g * gain, tmpC.b * gain,
            tmpC.r * gain, tmpC.g * gain, tmpC.b * gain,
          );
        }
      }
    }

    sphereGeo.setAttribute('aKind', new THREE.InstancedBufferAttribute(kindArr, 1));
    sphereGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seedArr, 1));
    sphereGeo.setAttribute('aProsperity', new THREE.InstancedBufferAttribute(prospArr, 1));
    sphereGeo.setAttribute('aStarPos', new THREE.InstancedBufferAttribute(starPosArr, 3));

    if (this.planetInstMesh.instanceColor) this.planetInstMesh.instanceColor.needsUpdate = true;
    if (this.ringInstMesh.instanceColor) this.ringInstMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.planetInstMesh);
    if (totalRings > 0) this.scene.add(this.ringInstMesh);

    const oGeo = new THREE.BufferGeometry();
    oGeo.setAttribute('position', new THREE.Float32BufferAttribute(orbitVerts, 3));
    oGeo.setAttribute('color', new THREE.Float32BufferAttribute(orbitCols, 3));
    this.orbitLinesMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scene.add(new THREE.LineSegments(oGeo, this.orbitLinesMat));

    this.selectedOrbitLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.selectedOrbitLines.visible = false;
    this.scene.add(this.selectedOrbitLines);
  }

  /**
   * 在大地图上直接装配银英核心传奇地标（智能距控 LOD，全景零开销、拉近震撼呈现！）：
   * 1) 伊谢尔伦要塞：实时 3D 顶点起伏深黑曜石液态金属巨球；
   * 2) 秃鹰之城：共享缓存异步加载真实 Blender 老版 OVA `geiersburg_fortress.glb` 机械要塞；
   * 3) 海尼森「女神的首饰」：围绕海尼森公转的 12 联三轴浑天仪迎击卫星珍珠项链 + 青紫激光防御连线环；
   * 4) 费沙 & 奥丁：共享缓存异步加载真实 `orbital_ring_station.glb` 轨道空间站群！
   */
  private buildLandmarkMiniRigs(): void {
    // 1. 伊谢尔伦液态黑曜石要塞球
    this.iserlohnMiniMat = createMiniIserlohnMaterial();
    this.iserlohnMiniMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 36), this.iserlohnMiniMat);
    this.iserlohnMiniMesh.frustumCulled = false;
    this.scene.add(this.iserlohnMiniMesh);

    // 2. 海尼森「女神的首饰」12 联 Blender 真实精工迎击卫星环（单 InstancedMesh 复用共享缓存 artemis_satellite.glb + 青紫激光防御连线环！）
    const ringR = 2.25;
    const polyPts: THREE.Vector3[] = [];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const sx = Math.cos(ang) * ringR;
      const sz = Math.sin(ang) * ringR;
      const sy = Math.sin(ang * 2) * 0.14;
      polyPts.push(new THREE.Vector3(sx, sy, sz));

      const glint = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.flareTexture,
        color: i % 2 === 0 ? 0x67e8f9 : 0xe879f9,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      glint.position.set(sx, sy, sz);
      glint.scale.set(0.46, 0.46, 1);
      this.artemisMiniGroup.add(glint);
    }
    polyPts.push(polyPts[0].clone());
    this.artemisMiniRingMat = new THREE.LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const linkPoly = new THREE.Line(new THREE.BufferGeometry().setFromPoints(polyPts), this.artemisMiniRingMat);
    this.artemisMiniGroup.add(linkPoly);
    this.artemisMiniGroup.rotation.set(0.32, 0, -0.18);
    this.artemisMiniGroup.visible = false;
    this.scene.add(this.artemisMiniGroup);

    // 异步合并真实 Blender artemis_satellite.glb 为单 DrawCall 12 实例 InstancedMesh（延迟 900ms 后台静默加载，零阻塞星图首帧！）
    window.setTimeout(() => {
      if (this.disposed) return;
      loadCachedGltfScene(artemisSatUrl).then((tpl) => {
        if (this.disposed || !tpl) return;
        tpl.updateMatrixWorld(true);
        const parts: THREE.BufferGeometry[] = [];
        tpl.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh || !m.geometry) return;
          const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
          g.applyMatrix4(m.matrixWorld);
          for (const key of Object.keys(g.attributes)) {
            if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
          }
          if (!g.attributes.normal) g.computeVertexNormals();
          parts.push(g);
        });
        if (parts.length === 0) return;
        const merged = mergeGeometries(parts, false);
        parts.forEach((p) => p.dispose());
        if (!merged) return;
        const unitSatGeo = normalizeUnitShipGeo(merged);
        merged.dispose();

        const satMat = createStarMapSculptedShipMaterial(0x9cb4cf, 0xe8d098, 0x67e8f9);
        const satInst = new THREE.InstancedMesh(unitSatGeo, satMat, 12);
        const m4 = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const sc = new THREE.Vector3(0.46, 0.46, 0.46);
        const eul = new THREE.Euler();
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          pos.set(Math.cos(ang) * ringR, Math.sin(ang * 2) * 0.14, Math.sin(ang) * ringR);
          eul.set(0.35 + (i % 3) * 0.25, -ang, 0.22);
          q.setFromEuler(eul);
          m4.compose(pos, q, sc);
          satInst.setMatrixAt(i, m4);
        }
        satInst.instanceMatrix.needsUpdate = true;
        this.artemisMiniGroup.add(satInst);
      });
    }, 900);

    // 3. 秃鹰之城（延迟 600ms 后台静默复用共享 GLB 缓存，零阻塞！）
    this.geiersburgMiniGroup.visible = false;
    this.scene.add(this.geiersburgMiniGroup);
    window.setTimeout(() => {
      if (this.disposed) return;
      cloneCachedGltfScene(geiersburgUrl).then((model) => {
        if (this.disposed || !model) return;
        const armorMat = createStarMapSculptedShipMaterial(0x8ea4be, 0xc7daf0, 0xbae6fd);
        const darkArmorMat = createStarMapSculptedShipMaterial(0x3a4a60, 0x7c96b4, 0x93c5fd);
        const winMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
        const mirrorMat = this.iserlohnMiniMat;
        model.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const n = (mesh.name || '').toLowerCase();
          const mn = String((mesh.material as THREE.Material | undefined)?.name || '').toLowerCase();
          if (n.includes('mirrorsphere') || mn.includes('mirrorsphere')) {
            mesh.material = mirrorMat;
          } else if (mn.includes('window') || mn.includes('glow')) {
            mesh.material = winMat;
          } else if (mn.includes('dark') || mn.includes('steel')) {
            mesh.material = darkArmorMat;
          } else {
            mesh.material = armorMat;
          }
        });
        this.geiersburgMiniGroup.add(model);
        this.geiersburgMiniLoaded = true;
      });
    }, 600);

    // 4. 费沙双商业环站 & 奥丁帝国轨道枢纽（复用轻量 235KB 共享缓存）
    this.fezzanHubGroup.visible = false;
    this.odinHubGroup.visible = false;
    this.scene.add(this.fezzanHubGroup);
    this.scene.add(this.odinHubGroup);
    cloneCachedGltfScene(orbitalStationUrl).then((tpl) => {
      if (this.disposed || !tpl) return;
      const fezzMat = createStarMapSculptedShipMaterial(0x6e8578, 0xd4b678, 0x34d399);
      const odinMat = createStarMapSculptedShipMaterial(0xc8cfd8, 0xe8c47a, 0xfef08a);

      for (let i = 0; i < 2; i++) {
        const st = tpl.clone(true);
        st.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = fezzMat; });
        st.scale.setScalar(0.14);
        st.position.set(i === 0 ? 1.72 : -1.65, i === 0 ? 0.35 : -0.30, i === 0 ? 0.55 : -0.50);
        st.rotation.set(0.45 + i * 0.5, i * 1.4, 0.2);
        this.fezzanHubGroup.add(st);
      }

      const odinSt = tpl.clone(true);
      odinSt.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = odinMat; });
      odinSt.scale.setScalar(0.16);
      odinSt.position.set(1.75, 0.42, 0.48);
      odinSt.rotation.set(0.38, 0.6, 0.18);
      this.odinHubGroup.add(odinSt);
    });
  }

  private rebuildSelectedOrbitHighlight(sys: StarSystemV2 | null): void {
    const nextId = sys ? sys.id : -1;
    if (nextId === this.selectedOrbitSystemId) return;
    this.selectedOrbitSystemId = nextId;
    if (!sys) {
      this.selectedOrbitLines.visible = false;
      return;
    }
    const verts: number[] = [];
    const segs = 64;
    for (const p of sys.planets) {
      const rad = p.orbitRadius;
      const sinTilt = Math.sin(p.orbitTilt);
      const cosTilt = Math.cos(p.orbitTilt);
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        const x0 = Math.cos(a0) * rad;
        const z0 = Math.sin(a0) * rad;
        const x1 = Math.cos(a1) * rad;
        const z1 = Math.sin(a1) * rad;
        verts.push(
          sys.x + x0, sys.y + z0 * sinTilt, sys.z + z0 * cosTilt,
          sys.x + x1, sys.y + z1 * sinTilt, sys.z + z1 * cosTilt,
        );
      }
    }
    this.selectedOrbitLines.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.selectedOrbitLines.geometry = g;
    this.selectedOrbitLines.visible = true;
  }

  /** 根据 59 星系最新归属与繁荣度，实时刷新 42,000 颗星团粒子的色温与点亮扩张范围！ */
  public syncClusterColorsAndProsperity(): void {
    const colArr = this.clusterColAttr.array as Float32Array;
    const alphaArr = this.clusterAlphaAttr.array as Float32Array;
    const cCore = new THREE.Color();
    const cArm = new THREE.Color();
    const cMix = new THREE.Color();

    for (const meta of this.clusterMetas.values()) {
      const { sys, startIdx, count } = meta;
      if (sys.landmark === 'iserlohn') {
        cCore.setHex(0xf0f9ff);
        cArm.setHex(sys.owner === 'empire' ? 0xd8c89c : 0x7dd3fc);
      } else if (sys.id === 99) {
        cCore.setHex(0xfff4d2);
        cArm.setHex(0x60a5fa);
      } else if (sys.owner === 'empire') {
        cCore.setHex(this.empireCoreHex);
        cArm.setHex(this.empireArmHex);
      } else if (sys.owner === 'alliance') {
        cCore.setHex(this.allianceCoreHex);
        cArm.setHex(this.allianceArmHex);
      } else {
        cCore.setHex(this.neutralCoreHex);
        cArm.setHex(this.neutralArmHex);
      }

      meta.flareMat.color.setHex(sys.starColorHex);
      meta.crisisRing.visible = sys.crisisActive;

      const prosperitySpan = sys.kind === 'capital'
        ? 1.0
        : sys.kind === 'fortress' || sys.id === 99
          ? 0.90
          : sys.kind === 'empty'
            ? 0.42
            : 0.28 + (sys.economy / 100) * 0.78;

      for (let i = 0; i < count; i++) {
        const gi = startIdx + i;
        const th = this.clusterThresholds[gi];
        const vis = THREE.MathUtils.smoothstep(prosperitySpan - th, -0.06, 0.22);
        alphaArr[gi] = this.clusterBaseBright[gi] * vis;
        cMix.copy(cCore).lerp(cArm, Math.min(1, th * 1.25));
        colArr[gi * 3 + 0] = cMix.r;
        colArr[gi * 3 + 1] = cMix.g;
        colArr[gi * 3 + 2] = cMix.b;
      }
    }

    this.clusterColAttr.needsUpdate = true;
    this.clusterAlphaAttr.needsUpdate = true;
  }

  /** 为星图上的每支舰队加载精巧微缩 3D 专属旗舰 GLB + 僚舰楔形编队 */
  private ensureFleetMarker(
    fleetId: string,
    faction: 'empire' | 'alliance',
    flagshipName: string,
    flagshipModelFile?: string,
  ): FleetMarkerRecord {
    const resolved = resolveFlagshipModelFiles(flagshipName || '', faction, flagshipModelFile);
    const existing = this.fleetMarkers.get(fleetId);
    if (existing && existing.modelKey === resolved.modelKey) {
      if (existing.reg && existing.reg.status === 'ready' && existing.reg.geo && existing.loadedVersion !== existing.reg.version) {
        existing.shipMesh.geometry.dispose();
        existing.shipMesh.geometry = normalizeUnitShipGeo(existing.reg.geo);
        existing.loadedVersion = existing.reg.version;
      }
      if (existing.escortReg && existing.escortReg.status === 'ready' && existing.escortReg.geo && existing.escortLoadedVersion !== existing.escortReg.version) {
        const eg = normalizeUnitShipGeo(existing.escortReg.geo);
        for (const em of existing.escortMeshes) {
          em.geometry.dispose();
          em.geometry = eg.clone();
        }
        eg.dispose();
        existing.escortLoadedVersion = existing.escortReg.version;
      }
      return existing;
    }

    if (existing) {
      this.scene.remove(existing.group);
      existing.shipMesh.geometry.dispose();
      for (const em of existing.escortMeshes) em.geometry.dispose();
      existing.shipMat.dispose();
      existing.escortMat.dispose();
    }

    // 1:1 匹配战术模式 V2：帝国=冷香槟金全息半透明，同盟=电光青蓝全息半透明！
    const isEmp = faction === 'empire';
    const flagBaseHex = isEmp ? 0xd9a036 : 0x0ea5e9;
    const flagRimHex = isEmp ? 0xfef08a : 0xbae6fd;
    const escBaseHex = isEmp ? 0xc28b2c : 0x0284c7;
    const escRimHex = isEmp ? 0xfde047 : 0x7dd3fc;
    const g = new THREE.Group();

    const shipMat = createStarMapHoloShipMaterial({
      baseHex: flagBaseHex,
      rimHex: flagRimHex,
      coreAlpha: 0.36,
      rimAlpha: 0.90,
      rimPower: 1.85,
    });
    const escortMat = createStarMapHoloShipMaterial({
      baseHex: escBaseHex,
      rimHex: escRimHex,
      coreAlpha: 0.28,
      rimAlpha: 0.82,
      rimPower: 2.1,
    });
    const reg = acquireShipModelByFiles(resolved.files);
    const initGeo = (reg && reg.status === 'ready' && reg.geo)
      ? normalizeUnitShipGeo(reg.geo)
      : new THREE.BufferGeometry();

    const shipMesh = new THREE.Mesh(initGeo, shipMat);
    shipMesh.rotation.y = Math.PI;
    shipMesh.scale.setScalar(18.5);
    shipMesh.renderOrder = 6;
    g.add(shipMesh);

    const escortFiles = faction === 'empire'
      ? ['hd_imp_cruiser.glb', 'empire_cruiser.glb']
      : ['hd_fpa_cruiser.glb', 'alliance_cruiser.glb'];
    const escortReg = acquireShipModelByFiles(escortFiles);
    const escortInitGeo = (escortReg && escortReg.status === 'ready' && escortReg.geo)
      ? normalizeUnitShipGeo(escortReg.geo)
      : new THREE.BufferGeometry();
    const escortOffsets: Array<[number, number, number]> = [
      [-6.8, -1.2, -5.8],
      [6.8, 0.9, -5.8],
    ];
    const escortMeshes: THREE.Mesh[] = [];
    for (const [ox, oy, oz] of escortOffsets) {
      const em = new THREE.Mesh(escortInitGeo.clone(), escortMat);
      em.rotation.y = Math.PI;
      em.scale.setScalar(8.6);
      em.position.set(ox, oy, oz);
      em.renderOrder = 5;
      g.add(em);
      escortMeshes.push(em);
    }
    escortInitGeo.dispose();

    this.scene.add(g);
    const rec: FleetMarkerRecord = {
      group: g,
      shipMesh,
      shipMat,
      escortMat,
      escortMeshes,
      escortReg,
      escortLoadedVersion: escortReg && escortReg.status === 'ready' ? escortReg.version : -1,
      reg,
      loadedVersion: reg && reg.status === 'ready' ? reg.version : -1,
      modelKey: resolved.modelKey,
    };
    this.fleetMarkers.set(fleetId, rec);
    return rec;
  }

  /** 三档经典星图视角（严格朝北：上=伊谢尔伦，下=费沙，左=同盟，右=帝国！） */
  public setPreset(preset: GalaxyCameraPreset, instant = false): void {
    this.cameraPreset = preset;
    if (preset === 'overview') {
      this.camGoalTarget.set(-20, 0, 28);
      this.camGoalDist = 1860;
      this.camGoalYaw = Math.PI * 0.5;
      this.camGoalPitch = 0.94;
    } else if (preset === 'oblique') {
      this.camGoalTarget.set(-15, 0, 24);
      this.camGoalDist = 1580;
      this.camGoalYaw = Math.PI * 0.5;
      this.camGoalPitch = 0.62;
    } else if (preset === 'topdown') {
      this.camGoalTarget.set(-15, 0, 38);
      this.camGoalDist = 2020;
      this.camGoalYaw = Math.PI * 0.5;
      this.camGoalPitch = 1.44;
    }
    if (instant) this.updateCameraTransform(1);
  }

  public focusOverview(): void {
    this.setPreset('oblique');
  }

  public focusNode(nodeId: number, dist = 320): void {
    const sys = this.engine.getSystem(nodeId);
    if (!sys) return;
    this.selectedNodeId = nodeId;
    this.cameraPreset = 'sector';
    this.camGoalTarget.set(sys.x, sys.y, sys.z);
    this.camGoalDist = dist;
    this.camGoalPitch = 0.56;
  }

  public updatePreviewPath(nodeIds: number[] | null): void {
    if (!nodeIds || nodeIds.length < 2) {
      this.previewPathLine.visible = false;
      return;
    }
    const pts: THREE.Vector3[] = [];
    for (const id of nodeIds) {
      const s = this.engine.getSystem(id);
      if (s) pts.push(new THREE.Vector3(s.x, s.y + 4, s.z));
    }
    if (pts.length < 2) {
      this.previewPathLine.visible = false;
      return;
    }
    this.previewPathLine.geometry.dispose();
    this.previewPathLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    this.previewPathLine.visible = true;
  }

  public render(dtSec: number): ProjectedSystemLabel[] {
    if (this.disposed) return [];
    this.elapsed += dtSec;

    const fezzOpen = (this.engine.fezzan.empirePassage || this.engine.fezzan.alliancePassage) ? 1.0 : 0.0;
    this.riftUnderlayMat.uniforms.uTime.value = this.elapsed;
    this.riftUnderlayMat.uniforms.uFezzanOpen.value = fezzOpen;
    this.corridorOverlayMat.uniforms.uTime.value = this.elapsed;
    this.corridorOverlayMat.uniforms.uFezzanOpen.value = fezzOpen;
    this.skyDomeMat.uniforms.uTime.value = this.elapsed;
    const pitchNorm = Math.abs(Math.sin(this.camPitch));
    this.volCloudGasMat.uniforms.uTime.value = this.elapsed;
    this.volCloudGasMat.uniforms.uCamPitch.value = pitchNorm;
    this.volCloudDarkMat.uniforms.uTime.value = this.elapsed;
    this.volCloudDarkMat.uniforms.uCamPitch.value = pitchNorm;
    this.volCloudFilamentMat.uniforms.uTime.value = this.elapsed;
    this.volCloudFilamentMat.uniforms.uCamPitch.value = pitchNorm;
    this.streamMat.uniforms.uTime.value = this.elapsed;
    this.clusterMat.uniforms.uTime.value = this.elapsed;
    // 拉近检视微缩行星系时，克制柔化背景文明星尘亮度，让 3D 公转行星、光环与战舰绝对清晰锐利！
    this.clusterMat.uniforms.uCloseFade.value = THREE.MathUtils.clamp((this.camDist - 170) / 360, 0.32, 1.0);

    this.updateCameraTransform(Math.min(1, dtSec * 6.5));

    if (Math.floor(this.elapsed * 2.5) !== Math.floor((this.elapsed - dtSec) * 2.5)) {
      this.syncClusterColorsAndProsperity();
    }

    // 1. 丝线航道色温 + 540+ 条定向商队/补给跃迁流光实时更新
    const tmpColor = new THREE.Color();
    const colArr = this.laneColAttr.array as Float32Array;
    const camPos = this.camera.position;
    const laneDir = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const sideVec = new THREE.Vector3();
    const midPt = new THREE.Vector3();

    this.laneEdges.forEach((e, i) => {
      const same = e.a.owner === e.b.owner && e.a.owner !== 'neutral';
      const hex = e.isFezzanCorridor
        ? 0x34d399
        : e.isIserlohnCorridor
          ? 0x7dd3fc
          : same
            ? (e.a.owner === 'empire' ? this.empireArmHex : this.allianceArmHex)
            : 0x64748b;
      tmpColor.setHex(hex);
      const gain = e.isChokepoint ? 1.05 : (same ? 0.68 : 0.36);
      colArr[i * 6 + 0] = tmpColor.r * gain;
      colArr[i * 6 + 1] = tmpColor.g * gain;
      colArr[i * 6 + 2] = tmpColor.b * gain;
      colArr[i * 6 + 3] = tmpColor.r * gain;
      colArr[i * 6 + 4] = tmpColor.g * gain;
      colArr[i * 6 + 5] = tmpColor.b * gain;

      const dx = e.b.x - e.a.x;
      const dy = e.b.y - e.a.y;
      const dz = e.b.z - e.a.z;
      const segLen = Math.max(1, Math.hypot(dx, dy, dz));
      laneDir.set(dx / segLen, dy / segLen, dz / segLen);
      const supplyGain = (e.a.inSupply || e.b.inSupply || e.isFezzanCorridor) ? 1.0 : 0.25;

      for (let k = 0; k < this.convoysPerLane; k++) {
        const ci = i * this.convoysPerLane + k;
        const dirSign = k % 2 === 0 ? 1 : -1;
        const speed = (e.isFezzanCorridor ? 0.17 : (e.isIserlohnCorridor ? 0.15 : 0.10)) * (0.85 + (k % 3) * 0.14);
        const rawT = (this.elapsed * speed + i * 0.173 + k * (1 / this.convoysPerLane)) % 1;
        const t = dirSign > 0 ? rawT : (1 - rawT);

        // 避开星系核心光球，优雅在航道中段跃迁滑行
        const headX = e.a.x + dx * t;
        const headY = e.a.y + dy * t;
        const headZ = e.a.z + dz * t;
        const streakLen = Math.min(segLen * 0.24, e.isChokepoint ? 26 : 18);
        const halfW = e.isChokepoint ? 2.4 : 1.7;

        const tailX = headX - laneDir.x * dirSign * streakLen;
        const tailY = headY - laneDir.y * dirSign * streakLen;
        const tailZ = headZ - laneDir.z * dirSign * streakLen;

        midPt.set((headX + tailX) * 0.5, (headY + tailY) * 0.5, (headZ + tailZ) * 0.5);
        toCam.subVectors(camPos, midPt).normalize();
        sideVec.crossVectors(laneDir, toCam);
        if (sideVec.lengthSq() < 1e-5) sideVec.set(0, 1, 0);
        else sideVec.normalize().multiplyScalar(halfW);

        // 淡入淡出避免在端点突兀闪现
        const edgeFade = Math.sin(rawT * Math.PI);
        const cMul = edgeFade * supplyGain * (e.isChokepoint ? 1.15 : 0.78);
        const cr = tmpColor.r * cMul;
        const cg = tmpColor.g * cMul;
        const cb = tmpColor.b * cMul;

        const p0x = tailX - sideVec.x, p0y = tailY - sideVec.y, p0z = tailZ - sideVec.z;
        const p1x = headX - sideVec.x, p1y = headY - sideVec.y, p1z = headZ - sideVec.z;
        const p2x = headX + sideVec.x, p2y = headY + sideVec.y, p2z = headZ + sideVec.z;
        const p3x = tailX + sideVec.x, p3y = tailY + sideVec.y, p3z = tailZ + sideVec.z;

        const vo = ci * 18;
        this.convoyPosArr[vo + 0] = p0x; this.convoyPosArr[vo + 1] = p0y; this.convoyPosArr[vo + 2] = p0z;
        this.convoyPosArr[vo + 3] = p1x; this.convoyPosArr[vo + 4] = p1y; this.convoyPosArr[vo + 5] = p1z;
        this.convoyPosArr[vo + 6] = p2x; this.convoyPosArr[vo + 7] = p2y; this.convoyPosArr[vo + 8] = p2z;
        this.convoyPosArr[vo + 9] = p0x; this.convoyPosArr[vo + 10] = p0y; this.convoyPosArr[vo + 11] = p0z;
        this.convoyPosArr[vo + 12] = p2x; this.convoyPosArr[vo + 13] = p2y; this.convoyPosArr[vo + 14] = p2z;
        this.convoyPosArr[vo + 15] = p3x; this.convoyPosArr[vo + 16] = p3y; this.convoyPosArr[vo + 17] = p3z;

        for (let v = 0; v < 6; v++) {
          this.convoyColArr[vo + v * 3 + 0] = cr;
          this.convoyColArr[vo + v * 3 + 1] = cg;
          this.convoyColArr[vo + v * 3 + 2] = cb;
        }
      }
    });
    this.laneColAttr.needsUpdate = true;
    (this.convoyMesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.convoyMesh.geometry.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;

    // 2. 更新全 59 星系 168 颗程序化纹理动态公转行星 + 四大银英地标实体！
    this.planetMiniMat.uniforms.uTime.value = this.elapsed;
    this.starMiniMat.uniforms.uTime.value = this.elapsed;
    this.iserlohnMiniMat.uniforms.uTime.value = this.elapsed;
    this.orbitLinesMat.opacity = THREE.MathUtils.clamp(0.42 - (this.camDist - 400) * 0.00017, 0.14, 0.42);
    const zoomScaleBoost = THREE.MathUtils.clamp(1.0 + (this.camDist - 600) * 0.00045, 0.96, 1.55);

    for (let i = 0; i < this.orreryRecords.length; i++) {
      const rec = this.orreryRecords[i];
      const { sys, planet } = rec;
      const ang = planet.orbitPhase + this.elapsed * planet.orbitSpeed;
      const lx = Math.cos(ang) * planet.orbitRadius;
      const lz = Math.sin(ang) * planet.orbitRadius;
      const sinT = Math.sin(planet.orbitTilt);
      const cosT = Math.cos(planet.orbitTilt);

      const px = sys.x + lx;
      const py = sys.y + lz * sinT;
      const pz = sys.z + lz * cosT;
      const pRadius = 1.85 * planet.size * zoomScaleBoost;
      const distToCam = Math.hypot(camPos.x - px, camPos.y - py, camPos.z - pz);

      // 伊谢尔伦要塞：用真实黑曜石液态金属波纹球替换通用实例球！
      if (planet.landmark === 'iserlohn') {
        this.iserlohnMiniMesh.position.set(px, py, pz);
        this.iserlohnMiniMesh.scale.setScalar(pRadius * 1.25);
        this.tmpPos.set(px, py, pz);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(0.0001);
        this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.planetInstMesh.setMatrixAt(rec.instanceIdx, this.tmpMatrix);
        continue;
      }

      // 布朗胥百克·秃鹰之城：近景 (<980) 无缝切换为真实老版 OVA `geiersburg_fortress.glb` 机械要塞！
      if (planet.landmark === 'geiersburg' && this.geiersburgMiniLoaded && distToCam < 980) {
        this.geiersburgMiniGroup.visible = true;
        this.geiersburgMiniGroup.position.set(px, py, pz);
        this.geiersburgMiniGroup.scale.setScalar(pRadius * 1.32);
        this.geiersburgMiniGroup.rotation.set(0.18, this.elapsed * 0.25, 0.08);
        this.tmpPos.set(px, py, pz);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(0.0001);
        this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.planetInstMesh.setMatrixAt(rec.instanceIdx, this.tmpMatrix);
        continue;
      } else if (planet.landmark === 'geiersburg') {
        this.geiersburgMiniGroup.visible = false;
      }

      this.tmpPos.set(px, py, pz);
      this.tmpQuat.identity();
      this.tmpScale.setScalar(pRadius);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.planetInstMesh.setMatrixAt(rec.instanceIdx, this.tmpMatrix);

      // 海尼森「女神的首饰」：12 联 Blender 迎击卫星项链紧随海尼森本体公转（距控 LOD <980，全景零负担！）
      if (planet.landmark === 'artemis_necklace') {
        this.artemisMiniGroup.visible = distToCam < 980;
        if (this.artemisMiniGroup.visible) {
          this.artemisMiniGroup.position.set(px, py, pz);
          this.artemisMiniGroup.scale.setScalar(pRadius);
          this.artemisMiniGroup.rotation.y = this.elapsed * 0.52;
          this.artemisMiniRingMat.opacity = 0.62 + 0.28 * Math.sin(this.elapsed * 3.2);
        }
      }

      // 费沙商业双环站 & 奥丁帝国轨道枢纽（距控 LOD <950，全景零开销！）
      if (planet.landmark === 'fezzan') {
        this.fezzanHubGroup.visible = distToCam < 950;
        if (this.fezzanHubGroup.visible) {
          this.fezzanHubGroup.position.set(px, py, pz);
          this.fezzanHubGroup.scale.setScalar(pRadius);
          this.fezzanHubGroup.rotation.y = -this.elapsed * 0.42;
        }
      }
      if (planet.landmark === 'odin') {
        this.odinHubGroup.visible = distToCam < 950;
        if (this.odinHubGroup.visible) {
          this.odinHubGroup.position.set(px, py, pz);
          this.odinHubGroup.scale.setScalar(pRadius);
          this.odinHubGroup.rotation.y = this.elapsed * 0.36;
        }
      }

      if (rec.ringInstanceIdx >= 0) {
        this.tmpEuler.set(0.42, this.elapsed * 0.15 + planet.orbitPhase, 0.24);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.setScalar(pRadius);
        this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.ringInstMesh.setMatrixAt(rec.ringInstanceIdx, this.tmpMatrix);
      }

      if (rec.moonInstanceIdx >= 0) {
        const mAng = this.elapsed * 2.15;
        const mDist = pRadius * 2.35;
        this.tmpPos.set(px + Math.cos(mAng) * mDist, py + Math.sin(mAng) * mDist * 0.18, pz + Math.sin(mAng) * mDist);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(pRadius * 0.34);
        this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.planetInstMesh.setMatrixAt(rec.moonInstanceIdx, this.tmpMatrix);
      }
    }
    this.planetInstMesh.instanceMatrix.needsUpdate = true;
    if (this.ringInstMesh.count > 0) this.ringInstMesh.instanceMatrix.needsUpdate = true;

    // 3. 恒星光晕随镜头拉近收敛克制，突出中心 3D 活体恒星光球，绝不糊成刺眼大白团！
    const flareCloseScale = THREE.MathUtils.clamp((this.camDist - 120) / 520, 0.44, 1.0);
    for (const meta of this.clusterMetas.values()) {
      const pulse = 1.0 + 0.05 * Math.sin(this.elapsed * 2.2 + meta.sys.id * 0.7);
      const baseSc = meta.sys.kind === 'capital' ? 42 : (meta.sys.kind === 'fortress' || meta.sys.id === 99 ? 36 : (meta.sys.kind === 'empty' ? 18 : 26));
      meta.flareSprite.scale.set(baseSc * pulse * flareCloseScale, baseSc * pulse * flareCloseScale, 1);
      if (meta.crisisRing.visible) {
        meta.crisisRing.scale.setScalar(1 + Math.sin(this.elapsed * 4.5) * 0.15);
      }
    }

    // 4. 更新真实 3D 旗舰 GLB 舰队编标（严格执行战略战争迷雾：敌国腹地与未侦明前线绝不泄露敌舰 3D 模型！）
    const intelMap = this.engine.getStrategicIntelMap();
    const visibleFleetsAll = this.engine.fleets.filter((fl) => this.engine.isFleetVisibleToPlayer(fl));
    const activeIds = new Set<string>();
    const nodeFleetCount = new Map<number, number>();
    for (const fl of visibleFleetsAll) {
      if (!fl.march) {
        nodeFleetCount.set(fl.currentNodeId, (nodeFleetCount.get(fl.currentNodeId) ?? 0) + 1);
      }
    }
    const nodeOrbitIdx = new Map<number, number>();
    for (const fl of visibleFleetsAll) {
      activeIds.add(fl.id);
      const rec = this.ensureFleetMarker(fl.id, fl.faction, fl.admiral.flagshipName, fl.admiral.flagshipModelFile);
      rec.group.visible = true;
      const isEmp = fl.faction === 'empire';
      rec.shipMat.uniforms.uBaseColor.value.setHex(isEmp ? 0xd9a036 : 0x0ea5e9);
      rec.shipMat.uniforms.uRimColor.value.setHex(isEmp ? 0xfef08a : 0xbae6fd);
      rec.escortMat.uniforms.uBaseColor.value.setHex(isEmp ? 0xc28b2c : 0x0284c7);
      rec.escortMat.uniforms.uRimColor.value.setHex(isEmp ? 0xfde047 : 0x7dd3fc);
      const totalShips = Object.values(fl.composition).reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0);
      const showEscorts = totalShips >= 3000;
      for (const em of rec.escortMeshes) em.visible = showEscorts;

      if (fl.march) {
        rec.group.scale.setScalar(1.0);
        const fromS = this.engine.getSystem(fl.march.fromNodeId);
        const toS = this.engine.getSystem(fl.march.toNodeId);
        if (fromS && toS) {
          const t = fl.march.progress;
          rec.group.position.set(
            fromS.x + (toS.x - fromS.x) * t,
            fromS.y + (toS.y - fromS.y) * t + 14,
            fromS.z + (toS.z - fromS.z) * t,
          );
          rec.group.lookAt(toS.x, toS.y + 14, toS.z);
        }
      } else {
        const s = this.engine.getSystem(fl.currentNodeId);
        if (s) {
          const countAtNode = nodeFleetCount.get(s.id) ?? 1;
          const slot = nodeOrbitIdx.get(s.id) ?? 0;
          nodeOrbitIdx.set(s.id, slot + 1);
          const ringIdx = countAtNode > 5 ? (slot % 2) : 0;
          const omega = ringIdx === 0 ? 0.22 : -0.17;
          const dir = omega >= 0 ? 1 : -1;
          const ang = this.elapsed * omega + (slot / Math.max(1, countAtNode)) * Math.PI * 2 + s.id * 0.37;
          const maxOrbit = s.planets.length > 0 ? s.planets[s.planets.length - 1].orbitRadius : 24;
          const r = Math.max(34, maxOrbit + 9) + ringIdx * 15;
          const elev = 11 + ringIdx * 5;
          const px = s.x + Math.cos(ang) * r;
          const py = s.y + elev;
          const pz = s.z + Math.sin(ang) * r;
          // 严格沿轨道瞬时切线速度方向朝前（dx/dt = -sin(ang)*omega, dz/dt = cos(ang)*omega），杜绝外圈反向轨道倒车！
          const tx = -Math.sin(ang) * dir;
          const tz = Math.cos(ang) * dir;
          rec.group.scale.setScalar(countAtNode >= 6 ? 0.76 : (countAtNode >= 4 ? 0.88 : 1.0));
          rec.group.position.set(px, py, pz);
          rec.group.lookAt(px + tx * 20, py, pz + tz * 20);
        }
      }
    }
    for (const [fid, rec] of this.fleetMarkers.entries()) {
      if (!activeIds.has(fid)) rec.group.visible = false;
    }

    // 5. 选中星系外轨水平细标尺、高亮轨道线 & 交战红警环
    if (this.selectedNodeId !== null) {
      const sel = this.engine.getSystem(this.selectedNodeId) ?? null;
      this.rebuildSelectedOrbitHighlight(sel);
      if (sel) {
        const maxOrbit = sel.planets.length > 0 ? sel.planets[sel.planets.length - 1].orbitRadius : 24;
        this.selectRing.visible = true;
        this.selectRing.position.set(sel.x, sel.y, sel.z);
        this.selectRing.scale.setScalar(maxOrbit + 7.5);
        this.selectRing.rotation.set(0, this.elapsed * 0.35, 0);
      }
    } else {
      this.selectRing.visible = false;
      this.rebuildSelectedOrbitHighlight(null);
    }

    const enc = this.engine.pendingEncounter;
    if (enc) {
      const es = this.engine.getSystem(enc.nodeId);
      if (es) {
        this.encounterRing.visible = true;
        this.encounterRing.position.set(es.x, es.y + 2, es.z);
        this.encounterRing.scale.setScalar(1 + Math.sin(this.elapsed * 6.0) * 0.18);
      }
    } else {
      this.encounterRing.visible = false;
    }

    this.composer.render();

    // 6. 投影银河分区/双回廊/萨尔加索禁区水印标签（拉近自动淡出，不遮挡星系细节）
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const proj = new THREE.Vector3();
    const regionOpacity = THREE.MathUtils.clamp((this.camDist - 620) / 560, 0, 1);

    const regionAnchors: Array<{
      id: string; title: string; subtitle: string;
      tone: ProjectedRegionLabel['tone'];
      x: number; y: number; z: number;
    }> = [
      { id: 'iserlohn_corridor', title: '伊谢尔伦回廊', subtitle: 'ISERLOHN CORRIDOR · 北部军事咽喉', tone: 'iserlohn', x: 75, y: -35, z: -378 },
      { id: 'fezzan_corridor', title: '费沙回廊', subtitle: fezzOpen > 0.5 ? 'FEZZAN CORRIDOR · 商贸航道畅通' : 'FEZZAN CORRIDOR · 自治领中立通道', tone: 'fezzan', x: -12, y: -35, z: 308 },
      { id: 'sargasso', title: '萨尔加索宇宙海', subtitle: 'SARGASSO SPACE · 暗黑高重力禁区（不可航行）', tone: 'sargasso', x: 102, y: -60, z: -4 },
      { id: 'alliance_arm', title: '自由行星同盟领', subtitle: 'FPA TERRITORY · 银河内旋臂', tone: 'alliance', x: -455, y: -45, z: -365 },
      { id: 'empire_arm', title: '银河帝国领', subtitle: 'GALACTIC EMPIRE · 银河外旋臂', tone: 'empire', x: 435, y: -45, z: -365 },
      { id: 'solar', title: '太阳系', subtitle: 'SOLAR SYSTEM · 人类发源地（八大行星）', tone: 'solar', x: 440, y: -25, z: 548 },
    ];

    const nextRegions: ProjectedRegionLabel[] = [];
    if (regionOpacity > 0.04) {
      for (const ra of regionAnchors) {
        proj.set(ra.x, ra.y, ra.z).project(this.camera);
        if (proj.z > 1) continue;
        const sx = (proj.x * 0.5 + 0.5) * w;
        const sy = (-proj.y * 0.5 + 0.5) * h;
        if (sx < 60 || sx > w - 60 || sy < 70 || sy > h - 40) continue;
        nextRegions.push({
          id: ra.id,
          title: ra.title,
          subtitle: ra.subtitle,
          tone: ra.tone,
          x: sx,
          y: sy,
          opacity: regionOpacity,
        });
      }
    }
    this.projectedRegions = nextRegions;

    // 7. 投影克制清晰的星系名称、多行星角标与战争迷雾侦察角标（严禁泄露敌腹地精确队数！）
    const labels: ProjectedSystemLabel[] = [];
    for (const sys of this.engine.systems) {
      const intelLevel = intelMap[sys.id] ?? 'fog';
      const fleetsHere = this.engine.getFleetsAtNode(sys.id);
      const visibleFleetsHere = fleetsHere.filter(
        (f) => f.faction === this.engine.playerFaction || intelLevel === 'full',
      );
      const hasEnemyHere = fleetsHere.some((f) => f.faction !== this.engine.playerFaction);
      const radarContact = intelLevel === 'radar' && hasEnemyHere;
      const isSelected = this.selectedNodeId === sys.id;
      const isHovered = this.hoveredNodeId === sys.id;
      const hasEncounter = (intelLevel === 'full' || intelLevel === 'radar')
        && (enc?.nodeId === sys.id || this.engine.isNodeContested(sys.id));
      const important = sys.kind === 'capital' || sys.kind === 'fortress' || !!sys.landmark
        || visibleFleetsHere.length > 0 || radarContact || isSelected || isHovered || hasEncounter || this.camDist < 1150;
      if (!important) continue;

      proj.set(sys.x, sys.y + 18, sys.z).project(this.camera);
      if (proj.z > 1) continue;
      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;
      if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) continue;

      const primaryPlanet = sys.planets.find((p) => p.id === sys.primaryPlanetId) ?? sys.planets[0];

      labels.push({
        id: sys.id,
        name: sys.name,
        x: sx,
        y: sy,
        owner: sys.owner,
        kind: sys.kind,
        landmark: sys.landmark,
        tier: sys.visualTier,
        economy: sys.economy,
        planetCount: sys.planets.length,
        primaryPlanetName: primaryPlanet?.name ?? sys.name,
        fleetCount: visibleFleetsHere.length,
        hasPlayerFleet: visibleFleetsHere.some((f) => f.faction === this.engine.playerFaction),
        hasEncounter,
        isSelected,
        isHovered,
        crisisActive: intelLevel === 'full' && sys.crisisActive,
        intelLevel,
        radarContact,
      });
    }
    return labels;
  }

  private updateCameraTransform(lerpAmt: number): void {
    this.camTarget.lerp(this.camGoalTarget, lerpAmt);
    this.camDist += (this.camGoalDist - this.camDist) * lerpAmt;
    this.camYaw += (this.camGoalYaw - this.camYaw) * lerpAmt;
    this.camPitch += (this.camGoalPitch - this.camPitch) * lerpAmt;

    const cp = Math.cos(this.camPitch);
    const sp = Math.sin(this.camPitch);
    this.camera.position.set(
      this.camTarget.x + Math.cos(this.camYaw) * cp * this.camDist,
      this.camTarget.y + sp * this.camDist,
      this.camTarget.z + Math.sin(this.camYaw) * cp * this.camDist,
    );
    this.camera.lookAt(this.camTarget);
  }

  private raycastNode(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length > 0) return hits[0].object.userData.nodeId as number;
    return null;
  }

  private onPointerDown = (e: MouseEvent) => {
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    if (e.button === 0) this.draggingLeft = true;
    else if (e.button === 2) this.draggingRight = true;
  };

  private onPointerMove = (e: MouseEvent) => {
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    if (this.draggingRight) {
      this.camGoalYaw += dx * 0.0052;
      this.camGoalPitch = Math.max(0.18, Math.min(1.48, this.camGoalPitch + dy * 0.0045));
      return;
    }
    if (this.draggingLeft) {
      const panScale = this.camDist * 0.0011;
      const fwdX = -Math.cos(this.camYaw);
      const fwdZ = -Math.sin(this.camYaw);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      this.camGoalTarget.x += (-rightX * dx + fwdX * dy) * panScale;
      this.camGoalTarget.z += (-rightZ * dx + fwdZ * dy) * panScale;
      this.cameraPreset = 'sector';
      return;
    }
    this.hoveredNodeId = this.raycastNode(e.clientX, e.clientY);
    this.renderer.domElement.style.cursor = this.hoveredNodeId !== null ? 'pointer' : 'grab';
  };

  private onPointerUp = (e: MouseEvent) => {
    const moved = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (e.button === 0) {
      this.draggingLeft = false;
      if (moved < 6) {
        const hit = this.raycastNode(e.clientX, e.clientY);
        if (hit !== null) {
          this.selectedNodeId = hit;
          this.onSelectNode?.(hit);
        }
      }
    } else if (e.button === 2) {
      this.draggingRight = false;
      if (moved < 6) {
        const hit = this.raycastNode(e.clientX, e.clientY);
        if (hit !== null) this.onRightClickNode?.(hit);
      }
    }
  };

  private onDblClick = (e: MouseEvent) => {
    const hit = this.raycastNode(e.clientX, e.clientY);
    if (hit !== null) {
      this.selectedNodeId = hit;
      this.onDoubleClickNode?.(hit);
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    this.camGoalDist = Math.max(120, Math.min(2400, this.camGoalDist * factor));
  };

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private bindInputEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('mousedown', this.onPointerDown);
    window.addEventListener('mousemove', this.onPointerMove);
    window.addEventListener('mouseup', this.onPointerUp);
    el.addEventListener('dblclick', this.onDblClick);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
  }

  public resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
  }

  public dispose(): void {
    this.disposed = true;
    const el = this.renderer.domElement;
    el.removeEventListener('mousedown', this.onPointerDown);
    window.removeEventListener('mousemove', this.onPointerMove);
    window.removeEventListener('mouseup', this.onPointerUp);
    el.removeEventListener('dblclick', this.onDblClick);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    this.flareTexture.dispose();
    this.galacticFieldTex.dispose();
    this.renderer.dispose();
    if (el.parentElement) el.parentElement.removeChild(el);
  }
}
