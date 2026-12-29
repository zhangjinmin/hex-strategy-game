/**
 * tacticalV2/FleetWarpEntry3D.ts — 电影级自然光效双风格入场演出（对接 settingsStore.entryFxStyle 与 factionColorScheme）
 *
 * 两种风格均克制、沉稳、零刺眼过曝，并严格同步系统设置里的「势力配色方案」（默认正典：帝国冷香槟金 / 同盟电光冷蓝）：
 * 1. 'door'（超空间传送门 · 自然克制精修版）：
 *    - 压降过曝亮度 55%，改为深邃透明的暗空折光漩涡 + 精致纤细双旋转能量环 + 细腻门沿电弧；
 *    - 千舰按立体纵深平滑驶出门户，带克制的 1.28× 跃迁减速制动与旗舰压轴出场；
 * 2. 'sphere'（空间折跃传送 · 全新 Three.js 定制 Shader 升级旧版「传送过来」）：
 *    - 在舰队阵位外围轻盈展开「六边形全息晶格菲涅尔空间泡」（中心近全透明，仅边缘勾勒精细六角折光，零硬球灯泡）；
 *    - 一道柔和清透的「相位重构扫描平面」沿阵型从后向前掠过，所经之处战舰从细腻星尘粒子流中平滑实体化传送显现；
 *    - 传送完毕后，空间泡沿 GLSL 噪声溶解前沿由后向前碎成微光消融回深空！
 */

import * as THREE from 'three';
import { FACTION_SCHEMES, type FactionSchemeKey } from '../../config/factionThemes';
import type { TacticalV2Engine } from './tacticalEngine';
import type { V2Faction, V2Fleet, V2Ship } from './types';

export type WarpEntryStyle = 'door' | 'sphere' | 'off';

export const WARP_ENTRY_TOTAL_SEC = 5.2;

export interface ShipWarpVisualState {
  visible: boolean;
  /** 沿航向偏移量（door 模式从门后驶出；sphere 模式为 0 原地传送显现） */
  fwdOffset: number;
  /** 沿航向缩放（door 为克制 1.28→1.0 制动；sphere 为优雅 0.88→1.0 相位收敛） */
  lengthStretch: number;
  /** 横向缩放（平稳实体化缩放） */
  widthScale: number;
}

interface FleetEntryPalette {
  coreHex: number;
  midHex: number;
  rimHex: number;
}

/** 按系统设置「势力配色方案」实时解析帝国/同盟入场光效色（克制降饱和防过曝） */
function resolveEntryPalette(faction: V2Faction, schemeKey: FactionSchemeKey): FleetEntryPalette {
  const sc = FACTION_SCHEMES.find((s) => s.key === schemeKey) ?? FACTION_SCHEMES[0];
  const baseHex = faction === 'empire' ? sc.empire.main : sc.ally.main;
  const base = new THREE.Color(baseHex);
  const mid = base.clone().multiplyScalar(0.52);
  const rim = base.clone().lerp(new THREE.Color(0xffffff), 0.18);
  const core = base.clone().lerp(new THREE.Color(0xffffff), 0.68);
  return {
    coreHex: core.getHex(),
    midHex: mid.getHex(),
    rimHex: rim.getHex(),
  };
}

interface DoorPortalInstance {
  mode: 'door';
  fleetId: number;
  center: THREE.Vector3;
  heading: number;
  radius: number;
  shipTimings: Map<number, { startT: number; dur: number; travelDist: number }>;

  root: THREE.Group;
  vortexMesh: THREE.Mesh;
  vortexMat: THREE.ShaderMaterial;
  outerRingMesh: THREE.Mesh;
  outerRingMat: THREE.ShaderMaterial;
  shockMesh: THREE.Mesh;
  shockMat: THREE.ShaderMaterial;
  flareMesh: THREE.Mesh;
  flareMat: THREE.ShaderMaterial;
  arcMesh: THREE.Mesh;
  arcMat: THREE.ShaderMaterial;
  arcPosArr: Float32Array;
  arcUvArr: Float32Array;
  sparksPoints: THREE.Points;
  sparksPosArr: Float32Array;
  sparksSeeds: Array<{ y: number; z: number; phase: number; spd: number }>;
}

interface SphereTeleportInstance {
  mode: 'sphere';
  fleetId: number;
  center: THREE.Vector3;
  heading: number;
  radius: number;
  /** 扫描面沿舰队局部 +X 航向的起止范围 */
  scanStartX: number;
  scanEndX: number;
  shipTimings: Map<number, { startT: number; dur: number }>;

  root: THREE.Group;
  bubbleMesh: THREE.Mesh;
  bubbleMat: THREE.ShaderMaterial;
  scanRingMesh: THREE.Mesh;
  scanRingMat: THREE.ShaderMaterial;
  equatorRingMesh: THREE.Mesh;
  equatorRingMat: THREE.ShaderMaterial;
  motesPoints: THREE.Points;
  motesPosArr: Float32Array;
  motesSeeds: Array<{ x: number; y: number; z: number; phase: number; drift: number }>;
}

type EntryInstance = DoorPortalInstance | SphereTeleportInstance;

let sharedSoftTex: THREE.CanvasTexture | null = null;
function getSoftParticleTex(): THREE.CanvasTexture {
  if (sharedSoftTex) return sharedSoftTex;
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.30, 'rgba(240,248,255,0.60)');
  g.addColorStop(0.65, 'rgba(180,215,255,0.16)');
  g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  sharedSoftTex = new THREE.CanvasTexture(c);
  return sharedSoftTex;
}

// ============================================================================
// 风格 A：自然克制版「超空间传送门」Shaders（亮度大幅收敛，深邃透彻不刺眼）
// ============================================================================

function createSubtleWarpVortexMaterial(pal: FleetEntryPalette): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uCoreColor: { value: new THREE.Color(pal.coreHex) },
      uMidColor: { value: new THREE.Color(pal.midHex) },
      uRimColor: { value: new THREE.Color(pal.rimHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpen;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uRimColor;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;

        float ang = atan(p.y, p.x);
        float s1 = 0.5 + 0.5 * sin(ang * 5.0 - r * 12.0 + uTime * 3.8);
        float s2 = 0.5 + 0.5 * cos(ang * 8.0 + r * 16.0 - uTime * 5.2);
        float vortex = s1 * 0.55 + s2 * 0.45;

        // 克制自然的深邃空间漩涡：中心清透暗幽，外沿细亮折射环，绝不泛白刺眼！
        float edgeFade = smoothstep(1.0, 0.78, r);
        float ringSoft = exp(-pow((r - 0.80) / 0.065, 2.0));
        float ringThin = exp(-pow((r - 0.80) / 0.016, 2.0));
        float innerMist = smoothstep(0.82, 0.10, r) * (0.08 + vortex * 0.16);
        float centerSubtle = exp(-r * r * 18.0) * (0.45 - uOpen * 0.28);

        vec3 col = uMidColor * innerMist
                 + uRimColor * ringSoft * (0.45 + s2 * 0.25)
                 + uCoreColor * (ringThin * 0.85 + centerSubtle * 0.65);

        float alpha = clamp((innerMist * 0.62 + ringSoft * 0.58 + ringThin * 0.78 + centerSubtle * 0.5) * edgeFade * uOpen, 0.0, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createSubtleOuterRingMaterial(rimHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uColor: { value: new THREE.Color(rimHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpen;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);
        float ring1 = exp(-pow((r - 0.86) / 0.018, 2.0));
        float ring2 = exp(-pow((r - 0.93) / 0.010, 2.0));
        float seg1 = smoothstep(0.20, 0.70, sin(ang * 12.0 + uTime * 2.4));
        float seg2 = smoothstep(0.30, 0.78, sin(ang * 24.0 - uTime * 3.8));
        float val = ring1 * (0.28 + 0.42 * seg1) + ring2 * (0.22 + 0.45 * seg2);
        vec3 col = mix(uColor, vec3(1.0), ring1 * seg1 * 0.35) * 0.82;
        gl_FragColor = vec4(col, clamp(val * uOpen, 0.0, 0.75));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createSubtleShockMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float band = exp(-pow((r - 0.78) / 0.065, 2.0));
        float core = exp(-pow((r - 0.78) / 0.018, 2.0));
        vec3 col = mix(uColor, vec3(1.0), core * 0.55) * 0.78;
        gl_FragColor = vec4(col, clamp(band * uOpacity, 0.0, 0.65));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createSubtleFlareMaterial(coreHex: number, glowHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCore: { value: new THREE.Color(coreHex) },
      uGlow: { value: new THREE.Color(glowHex) },
      uIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sx = length(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2]));
        float sy = length(vec3(modelMatrix[1][0], modelMatrix[1][1], modelMatrix[1][2]));
        mvCenter.xy += position.xy * vec2(sx, sy);
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCore;
      uniform vec3 uGlow;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float edge = smoothstep(1.0, 0.18, r);
        float core = exp(-r * r * 44.0);
        float halo = exp(-r * r * 9.0) * edge;
        float hStreak = exp(-abs(p.y) * 38.0) * exp(-abs(p.x) * 2.6) * edge;
        vec3 col = (uCore * core * 0.95 + uGlow * (halo * 0.42 + hStreak * 0.68)) * uIntensity;
        float alpha = clamp((core * 0.85 + halo * 0.42 + hStreak * 0.55) * uIntensity, 0.0, 0.80);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function createSubtlePortalArcMaterial(colorHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float d = abs(vUv.y - 0.5) * 2.0;
        float core = pow(max(0.0, 1.0 - d), 5.5) * 0.95;
        float glow = exp(-d * d * 4.5) * smoothstep(1.0, 0.25, d) * 0.65;
        float endF = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        vec3 col = (vec3(1.0) * core + uColor * glow) * uIntensity;
        gl_FragColor = vec4(col, clamp((core * 0.65 + glow * 0.75) * endF * uIntensity, 0.0, 0.80));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

// ============================================================================
// 风格 B：全新「量子空间折跃气泡 · 相位传送重构」Shaders（高级自然、充分发挥 Three.js！）
// ============================================================================

/**
 * 程序化六边形晶格 + 菲涅尔空间折光气泡 + 扫描高光带 + 噪声逐格溶解消散 Shader！
 * 中心几乎完全透明（清晰展现内部战舰逐层显形），仅边缘勾勒精致柔和的六角全息晶格！
 */
function createQuantumBubbleMaterial(pal: FleetEntryPalette): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      /** 相位扫描前沿在局部 X 轴上的归一化位置 (-1.2 .. +1.2) */
      uScanNormX: { value: -1.3 },
      /** 溶解进度 0（完整）→ 1（由后向前碎散消融回深空） */
      uDissolve: { value: 0 },
      uBaseColor: { value: new THREE.Color(pal.midHex) },
      uRimColor: { value: new THREE.Color(pal.rimHex) },
      uCoreColor: { value: new THREE.Color(pal.coreHex) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vLocalDir = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uScanNormX;
      uniform float uDissolve;
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform vec3 uCoreColor;

      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      // 2D 球面 UV 空间程序化六边形晶格距离场
      float hexGridEdge(vec2 p) {
        p *= vec2(18.0, 10.5);
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        float d = max(abs(gv.x), dot(abs(gv), normalize(r)));
        return smoothstep(0.43, 0.495, d);
      }

      void main() {
        // 噪声溶解前沿（由球体后方 -X 向 +X 优雅逐格瓦解！）
        float lat = asin(clamp(vLocalDir.y, -1.0, 1.0));
        float lon = atan(vLocalDir.z, vLocalDir.x);
        float cellNoise = 0.5 + 0.5 * sin(lon * 11.0 + lat * 9.0) * cos(lon * 7.0 - lat * 13.0);
        float dissolveCoord = (vLocalDir.x * 0.5 + 0.5) * 0.78 + cellNoise * 0.22;
        if (uDissolve > 0.001 && dissolveCoord < uDissolve) discard;

        // 溶解前沿细亮微光带
        float dissEdge = uDissolve > 0.001
          ? smoothstep(0.08, 0.0, dissolveCoord - uDissolve) * (1.0 - uDissolve)
          : 0.0;

        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndv = abs(dot(N, V));
        float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.7);

        // 精细六边形蜂窝网格（仅在菲涅尔边缘与扫描线附近显露，中心通透清澈！）
        float hex = hexGridEdge(vec2(lon / 3.14159, lat / 1.5708));
        float scanBand = exp(-pow((vLocalDir.x - uScanNormX) / 0.11, 2.0));
        float ripple = 0.78 + 0.22 * sin(vLocalDir.x * 22.0 - uTime * 4.5);

        vec3 col = uBaseColor * (fresnel * 0.55)
                 + uRimColor * (fresnel * 0.65 + hex * (0.14 + fresnel * 0.55 + scanBand * 0.65)) * ripple
                 + uCoreColor * (scanBand * 0.55 + dissEdge * 0.95);

        float alpha = clamp((fresnel * 0.42 + hex * (0.06 + fresnel * 0.34 + scanBand * 0.42) + scanBand * 0.22 + dissEdge * 0.65) * uAlpha, 0.0, 0.72);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
}

/** 掠过舰队的清透相位重构扫描圆盘 Shader（边缘极柔和无硬切） */
function createPhaseScanDiscMaterial(rimHex: number, coreHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uRimColor: { value: new THREE.Color(rimHex) },
      uCoreColor: { value: new THREE.Color(coreHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uRimColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float rim = exp(-pow((r - 0.92) / 0.045, 2.0));
        float mist = smoothstep(0.96, 0.15, r) * 0.12;
        float wave = 0.8 + 0.2 * sin(r * 24.0 - uTime * 8.0);
        vec3 col = mix(uRimColor, uCoreColor, rim * 0.65) * wave * 0.85;
        float alpha = clamp((rim * 0.68 + mist) * uOpacity, 0.0, 0.62);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

const ARC_COUNT = 6;
const ARC_SEGS = 8;

export class FleetWarpEntry3D {
  public readonly root = new THREE.Group();
  public active = false;
  public elapsedSec = 0;
  public readonly durationSec = WARP_ENTRY_TOTAL_SEC;
  public currentStyle: WarpEntryStyle = 'door';

  private entries: EntryInstance[] = [];
  private shipStateCache: Map<number, ShipWarpVisualState> = new Map();
  private camStartPos = { target: new THREE.Vector3(), dist: 640, yaw: -Math.PI * 0.25, pitch: 0.24 };
  private camEndPos = { target: new THREE.Vector3(), dist: 2100, yaw: -Math.PI * 0.46, pitch: 0.50 };

  private tmpTan = new THREE.Vector3();
  private tmpView = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();
  private tmpCamLocal = new THREE.Vector3();
  private arcPts: THREE.Vector3[] = [];

  constructor() {
    for (let i = 0; i <= ARC_SEGS; i++) this.arcPts.push(new THREE.Vector3());
  }

  /** 启动指定风格的入场演出，并自动对齐系统设置的阵营配色方案 */
  public start(
    engine: TacticalV2Engine,
    style: WarpEntryStyle = 'door',
    schemeKey: FactionSchemeKey = 'default',
  ): void {
    this.clearEntries();
    this.shipStateCache.clear();
    if (style === 'off') {
      this.active = false;
      return;
    }

    this.currentStyle = style;
    this.elapsedSec = 0;
    this.active = true;

    const fowOn = engine.fogOfWar.enabled;
    for (const fleet of engine.fleets) {
      const alive = fleet.ships.filter((s) => s.alive);
      if (alive.length === 0) continue;
      if (fowOn && fleet.team === 2 && !engine.fogOfWar.spottedFleetIds.has(fleet.id)) continue;

      const pal = resolveEntryPalette(fleet.faction, schemeKey);
      if (style === 'sphere') {
        this.buildSphereTeleportForFleet(fleet, alive, pal);
      } else {
        this.buildDoorPortalForFleet(fleet, alive, pal);
      }
    }

    // 电影运镜起止点：起手低角度欣赏玩家主力入场 → 平滑拉升至战略全景
    const pf = engine.getPlayerFleet();
    if (pf) {
      const pc = engine.computeFleetCentroid(pf);
      const backBias = style === 'door' ? 60 : 0;
      this.camStartPos.target.set(
        pc.x - Math.cos(pf.heading) * backBias,
        12,
        pc.z - Math.sin(pf.heading) * backBias,
      );
      this.camStartPos.dist = style === 'sphere' ? 760 : 660;
      this.camStartPos.yaw = pf.heading + (style === 'sphere' ? 0.72 : 0.62);
      this.camStartPos.pitch = style === 'sphere' ? 0.28 : 0.21;
    } else {
      this.camStartPos.target.set(-600, 0, 0);
      this.camStartPos.dist = 700;
      this.camStartPos.yaw = 0.6;
      this.camStartPos.pitch = 0.24;
    }

    this.camEndPos.target.set(engine.fortress ? 120 : 0, 0, 0);
    this.camEndPos.dist = engine.fortress ? 2350 : (engine.matchup === '1v1' ? 1550 : 2100);
    this.camEndPos.yaw = -Math.PI * 0.46;
    this.camEndPos.pitch = 0.50;
  }

  public skip(): void {
    if (!this.active) return;
    this.active = false;
    this.elapsedSec = this.durationSec;
    this.clearEntries();
    this.shipStateCache.clear();
  }

  private buildDoorPortalForFleet(fleet: V2Fleet, ships: V2Ship[], pal: FleetEntryPalette): void {
    const ch = Math.cos(fleet.heading);
    const sh = Math.sin(fleet.heading);
    let minFwd = Infinity, maxFwd = -Infinity, maxPerp = 0;
    let cx = 0, cz = 0;
    for (const s of ships) { cx += s.x; cz += s.z; }
    cx /= ships.length; cz /= ships.length;

    const shipFwds = new Map<number, number>();
    for (const s of ships) {
      const dx = s.x - cx, dz = s.z - cz;
      const fwd = dx * ch + dz * sh;
      const right = -dx * sh + dz * ch;
      shipFwds.set(s.id, fwd);
      if (fwd < minFwd) minFwd = fwd;
      if (fwd > maxFwd) maxFwd = fwd;
      const perp = Math.hypot(right, s.y);
      if (perp > maxPerp) maxPerp = perp;
    }

    const gateBack = minFwd - 110;
    const portalCenter = new THREE.Vector3(cx + ch * gateBack, 0, cz + sh * gateBack);
    const radius = Math.max(140, Math.min(320, maxPerp * 1.22 + 40));

    const span = Math.max(40, maxFwd - minFwd);
    const shipTimings = new Map<number, { startT: number; dur: number; travelDist: number }>();
    const wingDelay = fleet.id <= 2 ? 0.0 : 0.26;

    for (const s of ships) {
      const fwd = shipFwds.get(s.id) ?? 0;
      const rankRatio = 1 - (fwd - minFwd) / span;
      const jitter = ((s.id * 37) % 100) / 100 * 0.20;
      const startT = s.isFlagship ? (1.95 + wingDelay) : (0.82 + wingDelay + rankRatio * 1.38 + jitter);
      const dur = s.isFlagship ? 1.48 : (1.12 + ((s.id * 17) % 10) * 0.03);
      const travelDist = Math.max(130, (fwd - gateBack) + 40);
      shipTimings.set(s.id, { startT, dur, travelDist });
    }

    const grp = new THREE.Group();
    grp.position.copy(portalCenter);
    grp.rotation.y = -fleet.heading;

    const planeGeo = new THREE.PlaneGeometry(2, 2);
    planeGeo.rotateY(Math.PI / 2);

    const vortexMat = createSubtleWarpVortexMaterial(pal);
    const vortexMesh = new THREE.Mesh(planeGeo, vortexMat);
    vortexMesh.scale.setScalar(radius);

    const outerRingMat = createSubtleOuterRingMaterial(pal.rimHex);
    const outerRingMesh = new THREE.Mesh(planeGeo, outerRingMat);
    outerRingMesh.position.x = 4;
    outerRingMesh.scale.setScalar(radius * 1.12);

    const shockMat = createSubtleShockMaterial(pal.rimHex);
    const shockMesh = new THREE.Mesh(planeGeo, shockMat);
    shockMesh.position.x = 6;

    const flareMat = createSubtleFlareMaterial(pal.coreHex, pal.rimHex);
    const flareMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flareMat);
    flareMesh.frustumCulled = false;

    const maxArcQuads = ARC_COUNT * ARC_SEGS;
    const arcPosArr = new Float32Array(maxArcQuads * 6 * 3);
    const arcUvArr = new Float32Array(maxArcQuads * 6 * 2);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPosArr, 3));
    arcGeo.setAttribute('uv', new THREE.BufferAttribute(arcUvArr, 2));
    const arcMat = createSubtlePortalArcMaterial(pal.rimHex);
    const arcMesh = new THREE.Mesh(arcGeo, arcMat);
    arcMesh.frustumCulled = false;

    const sparkN = 84;
    const sparksPosArr = new Float32Array(sparkN * 3);
    const sparksSeeds: Array<{ y: number; z: number; phase: number; spd: number }> = [];
    for (let i = 0; i < sparkN; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * radius * 0.80;
      sparksSeeds.push({ y: Math.cos(a) * rr, z: Math.sin(a) * rr, phase: Math.random(), spd: 0.65 + Math.random() * 0.75 });
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sparksPosArr, 3));
    const sparksPoints = new THREE.Points(
      sGeo,
      new THREE.PointsMaterial({
        color: pal.rimHex, map: getSoftParticleTex(), size: 11,
        transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );

    grp.add(vortexMesh, outerRingMesh, shockMesh, flareMesh, arcMesh, sparksPoints);
    this.root.add(grp);

    this.entries.push({
      mode: 'door', fleetId: fleet.id, center: portalCenter, heading: fleet.heading, radius, shipTimings,
      root: grp, vortexMesh, vortexMat, outerRingMesh, outerRingMat, shockMesh, shockMat,
      flareMesh, flareMat, arcMesh, arcMat, arcPosArr, arcUvArr, sparksPoints, sparksPosArr, sparksSeeds,
    });
  }

  /** 构建风格 B：量子空间折跃气泡 + 相位重构扫描传送（原地逐层显形，优雅高级！） */
  private buildSphereTeleportForFleet(fleet: V2Fleet, ships: V2Ship[], pal: FleetEntryPalette): void {
    const ch = Math.cos(fleet.heading);
    const sh = Math.sin(fleet.heading);
    let cx = 0, cy = 0, cz = 0;
    for (const s of ships) { cx += s.x; cy += s.y; cz += s.z; }
    cx /= ships.length; cy /= ships.length; cz /= ships.length;

    let maxR = 0;
    let minX = Infinity, maxX = -Infinity;
    const shipLocalX = new Map<number, number>();
    for (const s of ships) {
      const dx = s.x - cx, dy = s.y - cy, dz = s.z - cz;
      const lx = dx * ch + dz * sh;
      shipLocalX.set(s.id, lx);
      if (lx < minX) minX = lx;
      if (lx > maxX) maxX = lx;
      const d = Math.hypot(dx, dy, dz);
      if (d > maxR) maxR = d;
    }

    const radius = Math.max(155, Math.min(340, maxR * 1.18 + 38));
    const center = new THREE.Vector3(cx, cy, cz);
    const scanStartX = Math.min(-radius * 0.92, minX - 24);
    const scanEndX = Math.max(radius * 0.92, maxX + 24);
    const scanSpan = Math.max(60, scanEndX - scanStartX);

    // 扫描面于 0.95s ~ 3.25s 从舰尾向舰首平稳扫过；扫描面抵达哪艘舰，哪艘舰立刻自然实体化显形！
    const shipTimings = new Map<number, { startT: number; dur: number }>();
    const wingDelay = fleet.id <= 2 ? 0.0 : 0.24;
    for (const s of ships) {
      const lx = shipLocalX.get(s.id) ?? 0;
      const u = Math.min(1, Math.max(0, (lx - scanStartX) / scanSpan));
      const startT = 0.95 + wingDelay + u * 2.15;
      const dur = s.isFlagship ? 0.95 : 0.65;
      shipTimings.set(s.id, { startT, dur });
    }

    const grp = new THREE.Group();
    grp.position.copy(center);
    grp.rotation.y = -fleet.heading;

    // 1. 六边形全息折光空间折跃气泡
    const bubbleMat = createQuantumBubbleMaterial(pal);
    const bubbleMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 56, 40), bubbleMat);

    // 2. 沿舰队局部 +X 平滑掠过的相位重构扫描圆盘
    const discGeo = new THREE.PlaneGeometry(2, 2);
    discGeo.rotateY(Math.PI / 2);
    const scanRingMat = createPhaseScanDiscMaterial(pal.rimHex, pal.coreHex);
    const scanRingMesh = new THREE.Mesh(discGeo, scanRingMat);
    scanRingMesh.visible = false;

    // 3. 赤道水平细微校准光环（勾勒空间折跃场方位感）
    const eqGeo = new THREE.PlaneGeometry(2, 2);
    eqGeo.rotateX(-Math.PI / 2);
    const equatorRingMat = createSubtleShockMaterial(pal.rimHex);
    const equatorRingMesh = new THREE.Mesh(eqGeo, equatorRingMat);
    equatorRingMesh.scale.setScalar(radius * 1.15);

    // 4. 160 颗细腻的量子重构微光尘粒（围绕舰队阵位轻柔汇聚）
    const moteN = 160;
    const motesPosArr = new Float32Array(moteN * 3);
    const motesSeeds: Array<{ x: number; y: number; z: number; phase: number; drift: number }> = [];
    for (let i = 0; i < moteN; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const rr = radius * (0.25 + Math.random() * 0.72);
      motesSeeds.push({
        x: rr * Math.sin(phi) * Math.cos(theta),
        y: rr * Math.cos(phi) * 0.65,
        z: rr * Math.sin(phi) * Math.sin(theta),
        phase: Math.random(),
        drift: 18 + Math.random() * 34,
      });
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(motesPosArr, 3));
    const motesPoints = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        color: pal.coreHex, map: getSoftParticleTex(), size: 10,
        transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );

    grp.add(bubbleMesh, scanRingMesh, equatorRingMesh, motesPoints);
    this.root.add(grp);

    this.entries.push({
      mode: 'sphere', fleetId: fleet.id, center, heading: fleet.heading, radius,
      scanStartX, scanEndX, shipTimings, root: grp,
      bubbleMesh, bubbleMat, scanRingMesh, scanRingMat, equatorRingMesh, equatorRingMat,
      motesPoints, motesPosArr, motesSeeds,
    });
  }

  public update(
    dtSec: number,
    camera: THREE.Camera,
  ): {
    finishedNow: boolean;
    camTarget?: THREE.Vector3;
    camDist?: number;
    camYaw?: number;
    camPitch?: number;
    bannerPhase: 'opening' | 'exiting' | 'closing' | 'done';
  } {
    if (!this.active) return { finishedNow: false, bannerPhase: 'done' };

    this.elapsedSec += Math.min(0.05, Math.max(0, dtSec));
    const t = this.elapsedSec;
    if (t >= this.durationSec) {
      this.skip();
      return { finishedNow: true, bannerPhase: 'done' };
    }

    this.shipStateCache.clear();
    for (const en of this.entries) {
      if (en.mode === 'door') this.stepDoorPortal(en, t, camera);
      else this.stepSphereTeleport(en, t);
    }

    let camBlend = 0;
    if (t > 2.65) {
      const u = Math.min(1, (t - 2.65) / 2.35);
      camBlend = u * u * (3 - 2 * u);
    }
    const orbitDrift = Math.min(1, t / 2.65) * 0.14;
    const camTarget = new THREE.Vector3().lerpVectors(this.camStartPos.target, this.camEndPos.target, camBlend);
    const camDist = this.camStartPos.dist + (this.camEndPos.dist - this.camStartPos.dist) * camBlend;
    const camYaw = (this.camStartPos.yaw - orbitDrift) * (1 - camBlend) + this.camEndPos.yaw * camBlend;
    const camPitch = this.camStartPos.pitch + (this.camEndPos.pitch - this.camStartPos.pitch) * camBlend;

    const bannerPhase = t < 0.95 ? 'opening' : (t < 3.65 ? 'exiting' : 'closing');
    return { finishedNow: false, camTarget, camDist, camYaw, camPitch, bannerPhase };
  }

  private stepDoorPortal(pt: DoorPortalInstance, t: number, camera: THREE.Camera): void {
    let openK = 0;
    if (t < 0.95) {
      const u = t / 0.95;
      openK = 1 - Math.pow(1 - u, 3);
    } else if (t < 3.65) {
      openK = 1.0;
    } else if (t < 4.80) {
      const u = (t - 3.65) / 1.15;
      openK = Math.pow(1 - u, 2.2);
    }

    const scaleK = Math.max(0.001, openK);
    pt.vortexMat.uniforms.uTime.value = t;
    pt.vortexMat.uniforms.uOpen.value = openK;
    pt.vortexMesh.scale.setScalar(pt.radius * (0.28 + 0.72 * scaleK));

    pt.outerRingMat.uniforms.uTime.value = t;
    pt.outerRingMat.uniforms.uOpen.value = openK;
    pt.outerRingMesh.scale.setScalar(pt.radius * 1.12 * (0.38 + 0.62 * scaleK));

    if (t >= 0.15 && t <= 1.35) {
      const st = (t - 0.15) / 1.20;
      pt.shockMesh.visible = true;
      pt.shockMesh.scale.setScalar(pt.radius * (0.45 + st * 1.75));
      pt.shockMat.uniforms.uOpacity.value = Math.sin(st * Math.PI) * 0.62;
    } else {
      pt.shockMesh.visible = false;
    }

    let flareI = 0;
    let flareScale = pt.radius * 0.72;
    if (t < 1.05) {
      flareI = Math.sin((t / 1.05) * Math.PI) * 0.85;
      flareScale = pt.radius * (0.55 + (t / 1.05) * 0.75);
    } else if (t > 4.10 && t < 4.95) {
      const ct = (t - 4.10) / 0.85;
      flareI = Math.sin(ct * Math.PI) * 0.72;
      flareScale = pt.radius * (0.85 - ct * 0.45);
    }
    pt.flareMesh.visible = flareI > 0.02;
    if (pt.flareMesh.visible) {
      pt.flareMesh.scale.setScalar(flareScale);
      pt.flareMat.uniforms.uIntensity.value = flareI;
    }

    pt.root.updateMatrixWorld(true);
    this.tmpCamLocal.copy(camera.position);
    pt.root.worldToLocal(this.tmpCamLocal);
    this.updatePortalArcs(pt, t, openK);

    pt.sparksPoints.visible = openK > 0.15;
    if (pt.sparksPoints.visible) {
      const spanX = pt.radius * 2.2;
      for (let i = 0; i < pt.sparksSeeds.length; i++) {
        const sd = pt.sparksSeeds[i];
        const u = (t * sd.spd + sd.phase) % 1;
        pt.sparksPosArr[i * 3] = u * spanX;
        pt.sparksPosArr[i * 3 + 1] = sd.y * (1 - u * 0.12);
        pt.sparksPosArr[i * 3 + 2] = sd.z * (1 - u * 0.12);
      }
      (pt.sparksPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (pt.sparksPoints.material as THREE.PointsMaterial).opacity = openK * 0.52;
    }

    for (const [shipId, tm] of pt.shipTimings.entries()) {
      if (t < tm.startT) {
        this.shipStateCache.set(shipId, { visible: false, fwdOffset: -tm.travelDist, lengthStretch: 1, widthScale: 0 });
      } else {
        const p = Math.min(1, (t - tm.startT) / tm.dur);
        const ease = p >= 1 ? 1 : 1 - Math.pow(2, -8.2 * p);
        const fwdOffset = -tm.travelDist * (1 - ease);
        // 克制自然的 1.28× 跃迁减速拉伸
        const stretch = 1 + 0.28 * Math.pow(1 - p, 2.3);
        const widthScale = Math.min(1, 0.30 + p * 3.6);
        this.shipStateCache.set(shipId, { visible: true, fwdOffset, lengthStretch: stretch, widthScale });
      }
    }
  }

  private stepSphereTeleport(sp: SphereTeleportInstance, t: number): void {
    // 1. 空间泡成型（0~0.95s 舒展）、稳态扫描（0.95~3.45s）、噪声溶解消散（3.45~4.90s）
    let growK = 1.0;
    let alpha = 1.0;
    let dissolve = 0.0;
    if (t < 0.95) {
      const u = t / 0.95;
      growK = 0.35 + 0.65 * (1 - Math.pow(1 - u, 3));
      alpha = u;
    } else if (t >= 3.45) {
      const u = Math.min(1, (t - 3.45) / 1.45);
      dissolve = u;
      alpha = 1.0 - u * 0.45;
    }

    sp.bubbleMesh.visible = dissolve < 0.99;
    sp.bubbleMesh.scale.setScalar(growK);
    sp.bubbleMat.uniforms.uTime.value = t;
    sp.bubbleMat.uniforms.uAlpha.value = alpha;
    sp.bubbleMat.uniforms.uDissolve.value = dissolve;

    // 2. 相位重构扫描圆盘（0.85s ~ 3.45s 从舰尾向舰首平稳扫过）
    if (t >= 0.85 && t <= 3.45) {
      const u = (t - 0.85) / 2.60;
      const curX = sp.scanStartX + (sp.scanEndX - sp.scanStartX) * u;
      const normX = curX / Math.max(1, sp.radius);
      const chordR = Math.sqrt(Math.max(0.05, 1.0 - Math.min(0.95, normX * normX))) * sp.radius;

      sp.bubbleMat.uniforms.uScanNormX.value = normX;
      sp.scanRingMesh.visible = true;
      sp.scanRingMesh.position.set(curX, 0, 0);
      sp.scanRingMesh.scale.setScalar(chordR);
      sp.scanRingMat.uniforms.uTime.value = t;
      sp.scanRingMat.uniforms.uOpacity.value = Math.sin(u * Math.PI) * 0.85;
    } else {
      sp.bubbleMat.uniforms.uScanNormX.value = -2.0;
      sp.scanRingMesh.visible = false;
    }

    // 3. 赤道水平空间场定位环
    sp.equatorRingMesh.visible = dissolve < 0.85;
    sp.equatorRingMesh.scale.setScalar(sp.radius * (0.65 + 0.50 * growK));
    sp.equatorRingMat.uniforms.uOpacity.value = alpha * (1 - dissolve) * 0.42;

    // 4. 细腻微光量子重构尘粒（随扫描柔和收敛飘散）
    const moteAlpha = t < 0.6 ? (t / 0.6) : (t < 3.6 ? 1.0 : Math.max(0, 1 - (t - 3.6) / 1.1));
    sp.motesPoints.visible = moteAlpha > 0.02;
    if (sp.motesPoints.visible) {
      for (let i = 0; i < sp.motesSeeds.length; i++) {
        const sd = sp.motesSeeds[i];
        const wave = Math.sin(t * 2.2 + sd.phase * Math.PI * 2);
        sp.motesPosArr[i * 3] = sd.x + wave * sd.drift * 0.35;
        sp.motesPosArr[i * 3 + 1] = sd.y + Math.cos(t * 1.8 + sd.phase * 6.28) * sd.drift * 0.25;
        sp.motesPosArr[i * 3 + 2] = sd.z;
      }
      (sp.motesPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (sp.motesPoints.material as THREE.PointsMaterial).opacity = moteAlpha * 0.55;
    }

    // 5. 战舰随相位扫描面平滑原地显形（自然实体化，不夸张拉伸！）
    for (const [shipId, tm] of sp.shipTimings.entries()) {
      if (t < tm.startT) {
        this.shipStateCache.set(shipId, { visible: false, fwdOffset: 0, lengthStretch: 0.85, widthScale: 0 });
      } else {
        const p = Math.min(1, (t - tm.startT) / tm.dur);
        const ease = 1 - Math.pow(1 - p, 3);
        this.shipStateCache.set(shipId, {
          visible: true,
          fwdOffset: -18 * (1 - ease), // 极细微 18u 稳重前滑入位感
          lengthStretch: 0.86 + 0.14 * ease,
          widthScale: 0.25 + 0.75 * ease,
        });
      }
    }
  }

  private updatePortalArcs(pt: DoorPortalInstance, t: number, openK: number): void {
    if (openK < 0.15) {
      pt.arcMesh.visible = false;
      return;
    }
    pt.arcMesh.visible = true;
    const ringR = pt.radius * 0.80 * (0.28 + 0.72 * openK);
    const tick = Math.floor(t * 18);
    let qIdx = 0;

    for (let a = 0; a < ARC_COUNT; a++) {
      const startAng = (a / ARC_COUNT) * Math.PI * 2 + t * (a % 2 === 0 ? 0.75 : -0.62);
      const arcSpan = 0.55;
      for (let s = 0; s <= ARC_SEGS; s++) {
        const u = s / ARC_SEGS;
        const ang = startAng + u * arcSpan;
        const damp = Math.sin(u * Math.PI);
        const seed = tick * 17.3 + a * 7.1 + s * 2.9;
        const noise = ((Math.sin(seed * 12.9898) * 43758.5453) % 1 - 0.5) * 10 * damp;
        const rr = ringR + noise;
        this.arcPts[s].set(noise * 0.4, Math.cos(ang) * rr, Math.sin(ang) * rr);
      }

      const halfW = 2.8;
      for (let s = 0; s < ARC_SEGS; s++) {
        const p0 = this.arcPts[s];
        const p1 = this.arcPts[s + 1];
        this.tmpTan.subVectors(p1, p0).normalize();
        this.tmpView.set(
          this.tmpCamLocal.x - (p0.x + p1.x) * 0.5,
          this.tmpCamLocal.y - (p0.y + p1.y) * 0.5,
          this.tmpCamLocal.z - (p0.z + p1.z) * 0.5,
        ).normalize();
        this.tmpSide.crossVectors(this.tmpTan, this.tmpView);
        if (this.tmpSide.lengthSq() < 1e-5) this.tmpSide.set(1, 0, 0);
        else this.tmpSide.normalize();

        const sx = this.tmpSide.x * halfW, sy = this.tmpSide.y * halfW, sz = this.tmpSide.z * halfW;
        const ax = p0.x - sx, ay = p0.y - sy, az = p0.z - sz;
        const bx = p0.x + sx, by = p0.y + sy, bz = p0.z + sz;
        const cx = p1.x - sx, cy = p1.y - sy, cz = p1.z - sz;
        const dx = p1.x + sx, dy = p1.y + sy, dz = p1.z + sz;

        const pBase = qIdx * 18;
        pt.arcPosArr[pBase] = ax;     pt.arcPosArr[pBase + 1] = ay;  pt.arcPosArr[pBase + 2] = az;
        pt.arcPosArr[pBase + 3] = bx; pt.arcPosArr[pBase + 4] = by;  pt.arcPosArr[pBase + 5] = bz;
        pt.arcPosArr[pBase + 6] = dx; pt.arcPosArr[pBase + 7] = dy;  pt.arcPosArr[pBase + 8] = dz;
        pt.arcPosArr[pBase + 9] = ax;  pt.arcPosArr[pBase + 10] = ay; pt.arcPosArr[pBase + 11] = az;
        pt.arcPosArr[pBase + 12] = dx; pt.arcPosArr[pBase + 13] = dy; pt.arcPosArr[pBase + 14] = dz;
        pt.arcPosArr[pBase + 15] = cx; pt.arcPosArr[pBase + 16] = cy; pt.arcPosArr[pBase + 17] = cz;

        const u0 = s / ARC_SEGS;
        const u1 = (s + 1) / ARC_SEGS;
        const uvBase = qIdx * 12;
        pt.arcUvArr[uvBase] = u0;     pt.arcUvArr[uvBase + 1] = 0;
        pt.arcUvArr[uvBase + 2] = u0; pt.arcUvArr[uvBase + 3] = 1;
        pt.arcUvArr[uvBase + 4] = u1; pt.arcUvArr[uvBase + 5] = 1;
        pt.arcUvArr[uvBase + 6] = u0; pt.arcUvArr[uvBase + 7] = 0;
        pt.arcUvArr[uvBase + 8] = u1; pt.arcUvArr[uvBase + 9] = 1;
        pt.arcUvArr[uvBase + 10] = u1; pt.arcUvArr[uvBase + 11] = 0;
        qIdx++;
      }
    }

    (pt.arcMesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (pt.arcMesh.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    pt.arcMat.uniforms.uIntensity.value = openK * 0.65;
  }

  public getShipState(shipId: number): ShipWarpVisualState | null {
    if (!this.active) return null;
    return this.shipStateCache.get(shipId) ?? null;
  }

  private clearEntries(): void {
    for (const en of this.entries) {
      this.root.remove(en.root);
      en.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if ((m as any).geometry) m.geometry.dispose();
        const mat = (m as any).material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat && typeof mat.dispose === 'function') mat.dispose();
      });
    }
    this.entries = [];
  }

  public dispose(): void {
    this.clearEntries();
  }
}
