/**
 * strategicV2/PlanetOrbitStage3D.ts — 差异化地标行星低轨演出 + 真实战舰 GLB 编队巡逻（v2.3 全面升级）
 *
 * 严格遵循 AGENTS.md 美术质感铁律，彻底告别「千星一面 / 雾气水银球 / 丑黑疙瘩炮台」：
 * 1. 伊谢尔伦要塞（iserlohn）：
 *    - 直接复用战术端大受好评的「光滑镜面重液态水银反射 Shader」（reflect(-V,N) 深空银铬天光带 + 柔和液态波纹）；
 *    - 平时表面**极度光滑纯净，零丑陋黑疙瘩炮台**，仅有真实帝国/同盟战舰 GLB 编队在液态镜面上空巡逻！
 * 2. 海尼森/巴拉特（artemis_necklace · 同盟首都）：
 *    - 蔚蓝海洋与翠绿民主都市群 + **标志性「女神的首饰」12 颗高精度防御卫星环与青色激光防卫能量连线** + 同盟旗舰与战列舰 GLB 巡逻！
 * 3. 瓦尔哈拉/奥丁（odin · 帝国首都）：
 *    - 高贵阿尔卑斯绿原与**暖皇家金帝国帝都灯海** + 金边帝国轨道枢纽 + 帝国旗舰（伯伦希尔/巴尔巴洛沙）与战列舰 GLB 编队巡逻！
 * 4. 费沙（fezzan · 银河商业金融枢纽）：
 *    - 截然不同的**琥珀翡翠色商业大都会生态** + 翠金色大气辉光 + 双巨型商贸环形星港 + 密集往来的真实 3D 运输商船 GLB！
 * 5. 布朗胥百克（geiersburg · 秃鹰之城）：
 *    - 深钛金属分块装甲人造要塞球体 + 暖琥珀装甲散热槽，与伊谢尔伦液态水银截然不同！
 * 6. 地球（earth）与其余 53 颗星系：
 *    - 6 种差异化行星生态（温带海洋 / 金色沙漠峡谷 / 熔岩工业星 / 冰川极地 / 倾斜冰环边陲星 / 衰败母星地球）+ 阵营专属灯色与真实巡逻战舰 GLB！
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import orbitalStationUrl from '../../assets/scene/orbital_ring_station.glb?url';
import orbitalShipyardUrl from '../../assets/scene/orbital_shipyard_dock.glb?url';
import orbitalDefenseSatUrl from '../../assets/scene/orbital_defense_sat.glb?url';
import { loadCachedGltfScene } from './gltfAssetCache';
import { acquireShipModelByFiles, type ShipModelReg } from '../three/shipModels';
import { resolveFlagshipModelFiles } from '../tacticalV2/battleBridgeV2';
import { ThorHammerShowcaseRig, type ThorShowcaseStatus } from '../tacticalV2/IserlohnFortress3D';
import {
  createLiquidMetalRippleUniforms,
  FortressBarrageSim3D,
  LIQUID_METAL_RIPPLE_FRAG_GLSL,
  LIQUID_METAL_RIPPLE_VERT_GLSL,
  syncLiquidMetalRippleUniforms,
  type LiquidHitPoint,
} from '../tacticalV2/combatShieldFx';
import { ArtemisNecklaceRig, type ArtemisDrillStatus } from './ArtemisNecklaceRig';
import { GeiersburgFortressRig, type GeiersburgCannonStatus, type GeiersburgInspectMode } from './GeiersburgFortressRig';
import { SuperweaponBattleChoreography3D } from './SuperweaponBattleChoreography3D';
import { YangIcebergAssaultRig, type YangIceAssaultStatus } from './YangIcebergAssaultRig';
import { superweaponAudio } from '../../services/SuperweaponAudio';
import type { PlanetBodyV2, StarSystemV2, StrategicFleetV2 } from './types';
import type { V2Faction } from '../tacticalV2/types';

export type PlanetLightingMode = 'terminator' | 'day' | 'night';

const PLANET_RADIUS = 225;
// 设定考据：伊谢尔伦直径 60km (R=225)，秃鹰之城直径 45km (45/60=0.75 -> R=175)
const GEIERSBURG_RADIUS = 175;

function createSoftDotTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,235,190,0.75)');
  g.addColorStop(0.65, 'rgba(180,210,255,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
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

/** 轨道巡逻实舰材质（1:1 统一战术模式 V2 高级全息半透明菲涅尔美学，彻底告别生硬白模！） */
function createOrbitalShipMaterial(baseHex: number, _trimHex: number, rimHex: number, isFlagship = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.82, 0.35).normalize() },
      uCoreAlpha: { value: isFlagship ? 0.36 : 0.28 },
      uRimAlpha: { value: isFlagship ? 0.90 : 0.82 },
      uRimPower: { value: isFlagship ? 1.85 : 2.1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform vec3 uSunDir;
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
        float diff = 0.55 + 0.45 * clamp(dot(N, normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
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

const STATIC_SPHERE_VERT = /* glsl */ `
  varying vec3 vObjPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vObjPos = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ISERLOHN_SURFACE_VERT = /* glsl */ `
  uniform float uTime;
  ${LIQUID_METAL_RIPPLE_VERT_GLSL}
  varying vec3 vObjPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  void main() {
    vec3 dir = normalize(position);
    vec3 pos = position;
    // 伊谢尔伦专属：真实 3D 顶点零重力重液态金属缓慢起伏 + 受击同心水银波纹真实 3D 隆起荡漾！
    float t = uTime * 0.55;
    float w1 = sin(dir.x * 5.2 + dir.y * 3.8 + t) * cos(dir.z * 4.4 - t * 0.72);
    float w2 = sin(dir.y * 9.5 - dir.z * 7.2 + t * 1.25) * 0.45;
    float w3 = cos(dir.x * 13.0 - dir.y * 10.5 - t * 0.95) * 0.22;
    float hitDisp = evalLiquidHitDisp(dir) * 5.2;
    pos += normal * ((w1 + w2 + w3) * 1.45 + hitDisp);
    vObjPos = dir;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * 共享解析梯度噪声库：
 * 用单次解析梯度 noised3() 取代 4 遍有限差分 getHeight()，并按行星类别拆分为 4 套轻量专属着色器，
 * 彻底根除 Windows ANGLE Direct3D11 (FXC) 巨型 Uber-Shader 展开导致的 20 秒首次编译冻结！
 */
const PLANET_NOISE_GLSL = /* glsl */ `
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
      mix(
        mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
        mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x),
        f.y
      ),
      mix(
        mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
        mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x),
        f.y
      ),
      f.z
    );
  }

  // 解析导数 3D 价值噪声：同一次 8 角点采样同步得出精确高度值 + 3D 梯度 (dN/dx, dN/dy, dN/dz)
  vec4 noised3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    vec3 du = 6.0 * f * (1.0 - f);

    float a  = hash3(i + vec3(0.0, 0.0, 0.0));
    float b  = hash3(i + vec3(1.0, 0.0, 0.0));
    float c  = hash3(i + vec3(0.0, 1.0, 0.0));
    float d  = hash3(i + vec3(1.0, 1.0, 0.0));
    float e  = hash3(i + vec3(0.0, 0.0, 1.0));
    float f1 = hash3(i + vec3(1.0, 0.0, 1.0));
    float g  = hash3(i + vec3(0.0, 1.0, 1.0));
    float h  = hash3(i + vec3(1.0, 1.0, 1.0));

    float k0 = a;
    float k1 = b - a;
    float k2 = c - a;
    float k3 = e - a;
    float k4 = a - b - c + d;
    float k5 = a - c - e + g;
    float k6 = a - b - e + f1;
    float k7 = -a + b + c - d + e - f1 - g + h;

    float val = k0 + k1 * u.x + k2 * u.y + k3 * u.z
      + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
    vec3 grad = du * vec3(
      k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
      k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
      k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y
    );
    return vec4(val, grad);
  }

  float ridge(vec3 p) {
    return 1.0 - abs(noise3(p) * 2.0 - 1.0);
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise3(p);
      p = p * 2.12 + vec3(1.7, 9.2, 4.3);
      a *= 0.48;
    }
    return v;
  }

  vec4 fbmGrad5(vec3 p) {
    float val = 0.0;
    vec3 grad = vec3(0.0);
    float amp = 0.51;
    float freq = 1.0;
    for (int i = 0; i < 5; i++) {
      vec4 n = noised3(p * freq + float(i) * vec3(1.7, 9.2, 4.3));
      val += amp * n.x;
      grad += amp * freq * n.yzw;
      freq *= 2.18;
      amp *= 0.5;
    }
    return vec4(val, grad);
  }
`;

/** 专属着色器 A：伊谢尔伦黑曜石镜面重液态水银巨球（解析波面法线 + 512px CubeMap 双层反射） */
const ISERLOHN_SURFACE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform samplerCube uIserlohnEnv;
  uniform float uThorGlow;
  uniform vec3 uThorDir;

  ${LIQUID_METAL_RIPPLE_FRAG_GLSL}

  varying vec3 vObjPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  ${PLANET_NOISE_GLSL}

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);

    float t = uTime * 0.24;
    vec3 qWarp = vec3(
      noise3(vObjPos * 2.4 + vec3(t, -t * 0.6, 0.0)),
      noise3(vObjPos * 2.4 + vec3(4.2, t * 0.7, -t * 0.5)),
      noise3(vObjPos * 2.4 + vec3(-t * 0.5, 8.1, t * 0.8))
    ) - 0.5;
    vec3 flowP = vObjPos * 3.1 + qWarp * 1.15 + vec3(t * 0.35, -t * 0.22, t * 0.18);
    vec4 nA = noised3(flowP);
    vec4 nB = noised3(flowP * 2.15 + vec3(2.3, -1.7, 3.1));

    // 细微表面张力涟漪 + 8 点球面受击同心液态水银波纹法线扰动（让黑曜镜面星海倒影随水波真实荡漾！）
    vec3 objUnit = normalize(vObjPos);
    vec3 waveGrad = (nA.yzw * 0.72 + nB.yzw * 2.15 * 0.28) * 0.062;
    waveGrad -= N * dot(waveGrad, N);
    vec3 hitGrad;
    vec3 hitGlow;
    evalLiquidHitSurface(objUnit, N, vec3(0.38, 0.78, 1.0), hitGrad, hitGlow);
    vec3 MN = normalize(N - waveGrad - hitGrad);

    vec3 R = reflect(-V, MN);
    float driftA = sin(uTime * 0.14) * 0.06;
    float cd = cos(driftA);
    float sd = sin(driftA);
    vec3 Rflow = vec3(R.x * cd - R.z * sd, R.y, R.x * sd + R.z * cd);

    float ndv = clamp(dot(MN, V), 0.0, 1.0);
    float ndvGeo = clamp(dot(N, V), 0.0, 1.0);

    vec3 Rcube = vec3(-Rflow.x, Rflow.y, Rflow.z);
    vec3 envVelvet = textureCube(uIserlohnEnv, Rcube, 3.2).rgb;
    vec3 envMid    = textureCube(uIserlohnEnv, Rcube, 1.3).rgb;
    vec3 envSharp  = textureCube(uIserlohnEnv, Rcube, 0.0).rgb;

    float centerAbyss = smoothstep(0.14, 0.86, ndvGeo);
    float chromeFresnel = 0.16 + 0.84 * pow(1.0 - ndv, 2.35);
    float shadowSide = smoothstep(-0.82, 0.32, dot(normalize(N.xy + vec2(1e-4)), normalize(vec2(0.52, 0.62))));

    vec3 velvetPow = pow(max(envVelvet, vec3(0.0)), vec3(1.25)) * 0.98;
    vec3 midPow    = pow(max(envMid, vec3(0.0)), vec3(1.22)) * 0.24;
    vec3 liquidSwirl = (velvetPow * (0.72 + 0.52 * (1.0 - centerAbyss)) + midPow) * (0.28 + 0.72 * shadowSide);

    vec3 starPeak = max(envSharp - envMid * 0.95, vec3(0.0));
    float rimCrownMask = 0.55 + 1.45 * pow(1.0 - ndvGeo, 3.4) * smoothstep(0.05, 0.78, N.x);
    vec3 starSparks = starPeak * rimCrownMask;

    vec3 col = vec3(0.002, 0.0032, 0.0068) + liquidSwirl * chromeFresnel + starSparks;

    vec2 nXY = normalize(N.xy + vec2(1e-4));
    float upperLeftDir = smoothstep(0.10, 0.92, dot(nXY, normalize(vec2(-0.46, 0.88))));
    float crescentBand = pow(1.0 - ndvGeo, 2.8) * smoothstep(0.02, 0.26, ndvGeo);
    float waveShimmer = 0.82 + 0.36 * clamp(dot(MN, normalize(vec3(-0.35, 0.82, 0.45))), 0.0, 1.0);
    col += vec3(0.30, 0.56, 0.84) * upperLeftDir * crescentBand * waveShimmer * 1.02;
    col += vec3(0.70, 0.86, 1.0) * upperLeftDir * pow(1.0 - ndvGeo, 6.2) * waveShimmer * 0.64;

    float rightEdge = smoothstep(-0.12, 0.85, nXY.x) * pow(1.0 - ndvGeo, 6.8);
    col += vec3(0.36, 0.62, 0.92) * rightEdge * 0.48;

    if (uThorGlow > 0.005) {
      float aimDot = max(dot(MN, normalize(uThorDir)), 0.0);
      float muzzleRing = exp(-pow((aimDot - 0.945) / 0.055, 2.0));
      float muzzlePool = pow(aimDot, 11.0);
      float pulseWave = 0.72 + 0.28 * sin(aimDot * 90.0 - uTime * 14.0);
      col += vec3(0.22, 0.65, 1.0) * (muzzlePool * 0.36 + muzzleRing * 0.58 * pulseWave) * uThorGlow;
    }

    // 受击波纹专属液态水银镜面高光：波峰斜率捕获深空冷银斜照，呈现真实液态金属反光起伏！
    float hitSlopeMag = clamp(length(hitGrad) * 2.6, 0.0, 1.0);
    vec3 rippleKeyL = normalize(vec3(-0.55, 0.72, 0.42));
    vec3 rippleRimL = normalize(vec3(0.65, -0.35, 0.68));
    float rippleSpec1 = pow(max(dot(MN, normalize(rippleKeyL + V)), 0.0), 42.0);
    float rippleSpec2 = pow(max(dot(MN, normalize(rippleRimL + V)), 0.0), 28.0);
    col += vec3(0.62, 0.84, 1.0) * (rippleSpec1 * 0.95 + rippleSpec2 * 0.55) * hitSlopeMag;
    col += hitGlow;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** 专属着色器 B：气态巨星（木星大红斑）/ 土星金沙带 / 天王海王冰巨星 / 金星硫酸云幔（uArchetype = 7,8,9,12） */
const GAS_GIANT_SURFACE_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uSeed;
  uniform float uArchetype;
  uniform float uTime;

  varying vec3 vObjPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  ${PLANET_NOISE_GLSL}

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    float ndl = dot(N, L);
    vec3 seedOffG = vec3(uSeed * 1.37, uSeed * 2.13, uSeed * 0.79);

    float turb = fbm3(vObjPos * vec3(2.7, 6.4, 2.7) + seedOffG + vec3(uTime * 0.010, 0.0, 0.0));
    float eddy = fbm3(vObjPos * 7.8 + vec3(turb * 2.0) + seedOffG);

    vec3 gasCol;
    vec3 limbTint;
    if (uArchetype > 8.5 && uArchetype < 9.5) {
      // 9 = 金星（浓硫酸金黄云幔）
      vec3 c1 = vec3(0.86, 0.72, 0.40);
      vec3 c2 = vec3(0.95, 0.86, 0.62);
      vec3 c3 = vec3(0.62, 0.44, 0.18);
      gasCol = mix(c1, c2, smoothstep(0.30, 0.76, eddy));
      gasCol = mix(gasCol, c3, smoothstep(0.62, 0.90, turb) * 0.45);
      limbTint = vec3(1.0, 0.78, 0.38);
    } else {
      float lat = vObjPos.y;
      float bandCoord = lat * (uArchetype > 11.5 ? 6.5 : 13.0) + (turb - 0.5) * (uArchetype > 11.5 ? 0.55 : 1.35);
      float b1 = 0.5 + 0.5 * sin(bandCoord * 2.4 + uSeed);
      float b2 = 0.5 + 0.5 * cos(bandCoord * 5.2 - eddy * 1.8);

      if (uArchetype < 7.5) {
        // 7 = 木星：奶油白、赭石棕、赤陶风暴带 + 标志性大红斑气旋
        vec3 cream = vec3(0.86, 0.79, 0.67);
        vec3 ochre = vec3(0.69, 0.45, 0.27);
        vec3 rust  = vec3(0.46, 0.25, 0.16);
        gasCol = mix(ochre, cream, smoothstep(0.22, 0.78, b1));
        gasCol = mix(gasCol, rust, smoothstep(0.58, 0.92, b2) * 0.58);
        float spotLat = (vObjPos.y + 0.26) / 0.11;
        float spotLon = (atan(vObjPos.z, vObjPos.x) - 0.65) / 0.26;
        float spotMask = smoothstep(1.15, 0.18, spotLat * spotLat + spotLon * spotLon);
        gasCol = mix(gasCol, vec3(0.76, 0.26, 0.15) * (0.85 + 0.25 * eddy), spotMask * 0.85);
        limbTint = vec3(0.88, 0.64, 0.42);
      } else if (uArchetype < 8.5) {
        // 8 = 土星：温润柔滑金沙奶油与古金大气流带
        vec3 paleGold = vec3(0.89, 0.82, 0.64);
        vec3 butter   = vec3(0.73, 0.62, 0.42);
        vec3 polar    = vec3(0.46, 0.49, 0.45);
        gasCol = mix(butter, paleGold, smoothstep(0.20, 0.82, b1 * 0.7 + b2 * 0.3));
        gasCol = mix(gasCol, polar, smoothstep(0.72, 0.95, abs(lat)) * 0.65);
        limbTint = vec3(0.90, 0.78, 0.54);
      } else {
        // 12 = 天王星 / 海王星：幽蓝/冰青甲烷风带
        float deepNeptune = step(0.5, fract(uSeed * 3.7));
        vec3 cA = mix(vec3(0.42, 0.82, 0.89), vec3(0.14, 0.34, 0.82), deepNeptune);
        vec3 cB = mix(vec3(0.64, 0.92, 0.96), vec3(0.28, 0.56, 0.96), deepNeptune);
        gasCol = mix(cA, cB, smoothstep(0.28, 0.84, b1 * 0.65 + eddy * 0.35));
        limbTint = mix(vec3(0.48, 0.88, 0.98), vec3(0.26, 0.58, 1.0), deepNeptune);
      }
    }

    float lit = 0.04 + 1.04 * pow(max(ndl, 0.0), 0.85);
    float rimLit = smoothstep(-0.22, 0.38, ndl);
    vec3 col = gasCol * lit + limbTint * pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.4) * (0.06 + 0.70 * rimLit);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** 专属着色器 C：火星赤红峡谷 / 水星无大气陨石坑岩星 / 分块金属小要塞（uArchetype = 4,10,11） */
const ROCKY_SURFACE_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uSeed;
  uniform float uArchetype;

  varying vec3 vObjPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  ${PLANET_NOISE_GLSL}

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    float ndl = dot(N, L);
    float dayMask = smoothstep(-0.10, 0.20, ndl);
    float nightMask = smoothstep(0.14, -0.16, ndl);

    // 4 = 装甲人工小要塞（连典堡等非主秃鹰之城备用）
    if (uArchetype < 5.0) {
      float lat = asin(clamp(vObjPos.y, -1.0, 1.0));
      float lon = atan(vObjPos.z, vObjPos.x);
      float seam = smoothstep(0.45, 0.495, max(abs(fract(lat * 14.0) - 0.5), abs(fract(lon * 18.0) - 0.5)));
      float blockShade = hash3(floor(vec3(lon * 18.0, lat * 14.0, 1.0)));
      vec3 hull = mix(vec3(0.10, 0.12, 0.16), vec3(0.24, 0.28, 0.34), blockShade * 0.75) * (1.0 - seam * 0.55);
      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), 48.0) * 0.65 * dayMask;
      float vent = seam * step(0.62, noise3(vObjPos * 26.0));
      float fresnel = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.6);
      vec3 col = hull * (0.14 + 0.95 * max(ndl, 0.0)) + vec3(0.95, 0.85, 0.72) * spec
        + vec3(1.0, 0.55, 0.18) * vent * (0.45 + 0.85 * nightMask)
        + vec3(0.85, 0.42, 0.18) * fresnel * 0.38;
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    vec3 seedOffG = vec3(uSeed * 1.37, uSeed * 2.13, uSeed * 0.79);
    vec4 hg = fbmGrad5(vObjPos * 3.4 + seedOffG);
    float h = hg.x;
    vec3 tangG = hg.yzw - N * dot(hg.yzw, N);
    vec3 rn = normalize(N - tangG * (uArchetype < 10.5 ? 0.072 : 0.088));

    if (uArchetype < 10.5) {
      // 10 = 火星（赤红氧化铁沙漠 + 峡谷暗斑 + 极冠冰盖）
      vec3 dust = mix(vec3(0.42, 0.18, 0.11), vec3(0.76, 0.38, 0.20), smoothstep(0.32, 0.74, h));
      float canyon = pow(ridge(vObjPos * 7.5 + seedOffG), 8.0);
      dust *= (1.0 - canyon * 0.42);
      float polarCap = smoothstep(0.86, 0.95, abs(vObjPos.y) + (h - 0.5) * 0.08);
      dust = mix(dust, vec3(0.90, 0.88, 0.85), polarCap);
      float lit = 0.03 + 1.06 * max(dot(rn, L), 0.0);
      float rimLit = smoothstep(-0.22, 0.38, ndl);
      vec3 col = dust * lit + vec3(0.92, 0.46, 0.28) * pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 4.0) * (0.04 + 0.52 * rimLit);
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    // 11 = 水星 / 无大气陨石坑岩星
    float craters = pow(ridge(vObjPos * 14.0 + seedOffG), 5.0) * 0.35 + pow(ridge(vObjPos * 32.0 - seedOffG), 6.0) * 0.22;
    vec3 rock = mix(vec3(0.24, 0.23, 0.22), vec3(0.56, 0.54, 0.50), clamp(h * 0.85 + craters * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(rock * (0.025 + 1.08 * max(dot(rn, L), 0.0)), 1.0);
  }
`;

/** 专属着色器 D：宜居与地表行星（0 帝国温带 / 1 同盟海洋 / 2 费沙商贸 / 5 沙漠熔岩 / 6 冰川 / 13 荒废地球） */
const TERRESTRIAL_SURFACE_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uSeed;
  uniform float uProsperity;
  uniform float uSecurity;
  uniform float uArchetype;
  uniform float uTime;

  varying vec3 vObjPos;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  ${PLANET_NOISE_GLSL}

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    float ndl = dot(N, L);
    float dayMask = smoothstep(-0.10, 0.20, ndl);
    float nightMask = smoothstep(0.14, -0.16, ndl);

    vec3 seedOff = vec3(uSeed * 1.37, uSeed * 2.13, uSeed * 0.79);
    // 单次 5 阶解析梯度地形采样，彻底取代 4 遍 12 阶有限差分（编译提速 300 倍 + 零锯齿精确浮雕法线！）
    vec4 elevG = fbmGrad5(vObjPos * 3.4 + seedOff);
    float elev = elevG.x;
    vec3 tangG = elevG.yzw - N * dot(elevG.yzw, N);
    vec3 reliefN = normalize(N - tangG * 0.056);

    float seaLevel = uArchetype > 12.5 ? 0.42
      : uArchetype < 0.5 ? 0.48
      : uArchetype < 1.5 ? 0.54     // 海尼森/同盟：多海洋群岛
      : uArchetype < 2.5 ? 0.36     // 费沙：广袤商业大陆与内海
      : uArchetype < 5.5 ? 0.34     // 沙漠/熔岩星
      : 0.49;                       // 冰川星
    bool isLand = elev > seaLevel;
    vec3 useN = isLand ? reliefN : N;
    float rNdl = max(dot(useN, L), 0.0);

    vec3 dayColor;
    float specAmt = 0.0;
    float lavaGlow = 0.0;

    if (!isLand) {
      float depth = clamp((seaLevel - elev) / 0.22, 0.0, 1.0);
      if (uArchetype > 12.5) {
        // 银英荒废地球：干涸缩小的浑浊灰褐/暗橄榄死海（十三日战争核爆与沙漠化遗痕）
        dayColor = mix(vec3(0.26, 0.24, 0.16), vec3(0.11, 0.12, 0.10), pow(depth, 0.65));
        specAmt = 0.14;
      } else if (uArchetype > 1.5 && uArchetype < 2.5) {
        // 费沙：深翡青内海
        dayColor = mix(vec3(0.05, 0.34, 0.34), vec3(0.015, 0.08, 0.12), pow(depth, 0.7));
        specAmt = 0.55;
      } else if (uArchetype > 4.5 && uArchetype < 5.5) {
        // 熔岩工业星：深暗玄武海与赤热裂谷
        dayColor = mix(vec3(0.24, 0.09, 0.05), vec3(0.06, 0.03, 0.03), pow(depth, 0.6));
        lavaGlow = smoothstep(0.14, 0.0, seaLevel - elev) * pow(ridge(vObjPos * 18.0 + seedOff), 8.0);
        specAmt = 0.32;
      } else {
        vec3 shallow = uArchetype < 1.5 && uArchetype > 0.5 ? vec3(0.04, 0.46, 0.64) : vec3(0.05, 0.34, 0.52);
        vec3 deepSea = vec3(0.014, 0.062, 0.185);
        dayColor = mix(shallow, deepSea, pow(depth, 0.65));
        specAmt = 0.55;
      }
    } else {
      float landH = clamp((elev - seaLevel) / 0.34, 0.0, 1.0);
      float moisture = fbm3(vObjPos * 5.2 + seedOff + vec3(11.3));
      if (uArchetype < 0.5) {
        // 瓦尔哈拉/帝国：高贵阿尔卑斯绿原 + 金棕高地 + 雪峰
        dayColor = mix(vec3(0.24, 0.38, 0.16), vec3(0.08, 0.24, 0.12), smoothstep(0.32, 0.72, moisture));
        dayColor = mix(vec3(0.44, 0.42, 0.24), dayColor, smoothstep(0.0, 0.08, landH));
        dayColor = mix(dayColor, vec3(0.42, 0.35, 0.25), smoothstep(0.46, 0.74, landH));
        dayColor = mix(dayColor, vec3(0.86, 0.90, 0.94), smoothstep(0.75, 0.92, landH));
      } else if (uArchetype < 1.5) {
        // 巴拉特/同盟：清爽碧翠群岛与银白沙岸
        dayColor = mix(vec3(0.18, 0.44, 0.24), vec3(0.06, 0.28, 0.18), smoothstep(0.30, 0.70, moisture));
        dayColor = mix(vec3(0.56, 0.58, 0.44), dayColor, smoothstep(0.0, 0.07, landH));
        dayColor = mix(dayColor, vec3(0.36, 0.40, 0.42), smoothstep(0.55, 0.80, landH));
        dayColor = mix(dayColor, vec3(0.88, 0.93, 0.97), smoothstep(0.78, 0.94, landH));
      } else if (uArchetype < 2.5) {
        // 费沙：深古铜/琥珀高原商业星（一眼区别于帝国同盟！）
        dayColor = mix(vec3(0.38, 0.32, 0.22), vec3(0.20, 0.28, 0.24), smoothstep(0.35, 0.75, moisture));
        dayColor = mix(dayColor, vec3(0.50, 0.42, 0.28), smoothstep(0.45, 0.80, landH));
      } else if (uArchetype < 5.5) {
        // 荒漠峡谷/熔岩星
        dayColor = mix(vec3(0.54, 0.34, 0.18), vec3(0.30, 0.16, 0.11), smoothstep(0.28, 0.72, moisture));
        dayColor = mix(dayColor, vec3(0.20, 0.16, 0.16), smoothstep(0.55, 0.84, landH));
      } else if (uArchetype > 12.5) {
        // 银英原著荒废地球：大面积焦黄荒漠废墟、干裂赭黄高原与风化灰黄焦土
        float scars = pow(ridge(vObjPos * 12.0 + seedOff), 6.0);
        dayColor = mix(vec3(0.74, 0.61, 0.33), vec3(0.54, 0.43, 0.22), smoothstep(0.28, 0.76, moisture));
        dayColor = mix(dayColor, vec3(0.42, 0.33, 0.19), smoothstep(0.48, 0.84, landH));
        dayColor *= (1.0 - scars * 0.26);
        float earthPole = smoothstep(0.84, 0.95, abs(vObjPos.y) + (landH - 0.3) * 0.08);
        dayColor = mix(dayColor, vec3(0.76, 0.71, 0.56), earthPole * 0.65);
      } else {
        // 冰川极地星
        dayColor = mix(vec3(0.24, 0.34, 0.38), vec3(0.72, 0.82, 0.90), smoothstep(0.20, 0.65, landH));
      }
      specAmt = 0.04;
    }

    // ── 繁荣度驱动的都会集群与差异化阵营城市灯海 ──
    float landMask = smoothstep(seaLevel - 0.003, seaLevel + 0.015, elev);
    float coastBand = smoothstep(0.18, 0.0, abs(elev - (seaLevel + 0.045)));
    float flatMask = smoothstep(0.60, 0.14, (elev - seaLevel) / 0.34);
    float habitable = landMask * clamp(0.32 + coastBand * 0.78, 0.0, 1.0) * flatMask;

    float regionDensity = fbm3(vObjPos * 10.5 + seedOff * 1.1);
    float metroCluster = smoothstep(0.64 - uProsperity * 0.28, 0.86 - uProsperity * 0.12, regionDensity);
    float microBlocks = pow(noise3(vObjPos * 165.0 + seedOff), 2.4);
    float pinpoints = pow(noise3(vObjPos * 310.0 - seedOff), 3.6);
    float citySparkle = clamp(microBlocks * 0.65 + pinpoints * 1.25, 0.0, 1.0);

    float highway1 = pow(ridge(vObjPos * 28.0 + seedOff * 0.4), 22.0);
    float highway2 = pow(ridge(vObjPos * 56.0 - seedOff * 0.7), 20.0);
    float roadMask = smoothstep(0.25, 0.85, uProsperity) * smoothstep(0.38, 0.72, regionDensity);
    float fineRoads = habitable * (highway1 * 0.95 + highway2 * 0.65) * roadMask;

    float urbanSpots = habitable * metroCluster * citySparkle * smoothstep(0.05, 0.90, uProsperity + 0.12);

    vec3 urbanDay = uArchetype > 1.5 && uArchetype < 2.5
      ? vec3(0.58, 0.54, 0.40)
      : mix(vec3(0.46, 0.46, 0.44), vec3(0.66, 0.64, 0.58), microBlocks);
    dayColor = mix(dayColor, urbanDay, clamp((urbanSpots * 1.15 + fineRoads * 0.45) * 0.78, 0.0, 0.74));

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(useN, H), 0.0), 56.0) * specAmt * dayMask;
    float twilight = exp(-pow((ndl + 0.01) * 7.5, 2.0));

    vec3 litDay = dayColor * (0.03 + 1.06 * rNdl) + vec3(1.0, 0.94, 0.82) * spec;
    litDay += vec3(0.75, 0.34, 0.12) * twilight * 0.24;

    vec3 nightBase = isLand ? vec3(0.015, 0.020, 0.034) : vec3(0.005, 0.013, 0.026);

    vec3 warmCol = vec3(1.0, 0.64, 0.22);
    vec3 coreCol = vec3(1.0, 0.90, 0.62);
    if (uArchetype > 0.5 && uArchetype < 1.5) {
      warmCol = vec3(0.42, 0.82, 1.0);
      coreCol = vec3(0.95, 0.96, 0.88);
    } else if (uArchetype > 1.5 && uArchetype < 2.5) {
      warmCol = vec3(0.24, 0.92, 0.68);
      coreCol = vec3(1.0, 0.84, 0.38);
    }
    vec3 lightColor = mix(warmCol, coreCol, clamp(pinpoints * 1.4, 0.0, 1.0));

    float lampPower = uArchetype > 12.5
      ? (urbanSpots * 0.08)
      : (urbanSpots * 1.68 + fineRoads * 0.55) * (0.35 + 0.88 * uProsperity);
    float nightVis = clamp(nightMask * 1.15 + twilight * 0.55, 0.0, 1.15);
    vec3 nightLights = lightColor * min(lampPower, 1.38) * nightVis;
    nightLights += vec3(1.0, 0.32, 0.08) * lavaGlow * 1.2;

    float unrest = smoothstep(0.42, 0.12, uSecurity) * urbanSpots * (0.5 + 0.5 * sin(uTime * 5.0 + elev * 50.0));
    if (uArchetype < 12.5) nightLights += vec3(1.0, 0.16, 0.10) * unrest * 0.8;

    vec3 atmoTint = (uArchetype > 12.5)
      ? vec3(0.84, 0.68, 0.36)
      : (uArchetype > 1.5 && uArchetype < 2.5)
        ? vec3(0.22, 0.80, 0.62)
        : (uArchetype > 4.5 && uArchetype < 5.5)
          ? vec3(0.92, 0.46, 0.18)
          : vec3(0.22, 0.56, 1.0);
    float rimLit = smoothstep(-0.22, 0.38, ndl);
    vec3 edgeAtmo = atmoTint * pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 4.2) * (0.04 + 0.86 * rimLit);
    edgeAtmo += vec3(0.92, 0.45, 0.18) * twilight * pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0) * 0.42;

    vec3 finalCol = mix(nightBase, litDay, dayMask) + nightLights + edgeAtmo;
    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

type PlanetSurfaceShaderKind = 'terrestrial' | 'iserlohn' | 'gas' | 'rocky';

const CLOUD_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uSeed;
  uniform float uTime;
  uniform vec3 uCloudTint;
  uniform float uCloudOpacity;
  varying vec3 vObjPos;
  varying vec3 vWorldNormal;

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
      p = p * 2.15 + vec3(2.3, 5.1, 1.9);
      a *= 0.48;
    }
    return v;
  }
  float fbm4(vec3 p) {
    float v = 0.0; float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.12 + vec3(2.3, 5.1, 1.9);
      a *= 0.49;
    }
    return v;
  }

  void main() {
    vec3 p = vObjPos * 4.5 + vec3(uSeed, uTime * 0.012, -uTime * 0.006);
    float c = fbm4(p + vec3(fbm3(p * 0.55) * 0.75));
    float cloud = smoothstep(0.56, 0.82, c);
    if (cloud < 0.02) discard;

    vec3 N = normalize(vWorldNormal);
    float ndl = dot(N, normalize(uSunDir));
    float lit = smoothstep(-0.14, 0.30, ndl);
    vec3 col = mix(vec3(0.03, 0.05, 0.09), uCloudTint, lit);
    gl_FragColor = vec4(col, cloud * (0.10 + 0.58 * lit) * uCloudOpacity);
  }
`;

/**
 * 物理光学深度大气散射外晕（BackSide + 精确射线-行星高度指数衰减）：
 * - 在行星地表紧贴处密度最高，向外严格指数衰减并在外球边界归零（0.000），彻底消灭「硬边透明塑料罩」！
 * - 严格受恒星光照方向调制：向阳面呈羽化天际线，晨昏线泛起细腻琥珀米氏散射，夜面自然融入宇宙漆黑！
 */
const ATMO_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uAtmoColor;
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  uniform float uAtmoHeight;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 ro = cameraPosition - uPlanetCenter;
    vec3 rd = normalize(vWorldPos - cameraPosition);
    // 计算视线距离球心的最近点（即穿过大气层的切点海拔高度）
    float tClosest = max(0.0, -dot(ro, rd));
    vec3 closestPt = ro + rd * tClosest;
    float dist = length(closestPt);
    float alt = dist - uPlanetRadius;
    if (alt < -0.5 || alt >= uAtmoHeight) discard;

    float hn = clamp(alt / uAtmoHeight, 0.0, 1.0);
    // 物理指数大气标高衰减 × 外缘柔化归零（杜绝任何塑料外壳硬边界！）
    float scatter = exp(-hn * 5.6) * pow(1.0 - hn, 1.85);

    vec3 limbNormal = normalize(closestPt);
    float sunDot = dot(limbNormal, normalize(uSunDir));
    float dayRim = smoothstep(-0.26, 0.34, sunDot);
    float twilight = exp(-pow((sunDot + 0.02) * 5.8, 2.0));

    // 近地层明亮青白瑞利散射，外层渐过渡为深邃天际蓝，晨昏线交界泛琥珀微霞
    vec3 baseAtmo = mix(vec3(0.76, 0.92, 1.0), uAtmoColor, smoothstep(0.0, 0.55, hn));
    vec3 col = mix(baseAtmo, vec3(0.98, 0.56, 0.24), twilight * 0.42 * (1.0 - hn * 0.6));
    float alpha = scatter * (0.04 + 0.88 * dayRim + 0.22 * twilight);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
  }
`;

interface PatrolShipInstance {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  reg: ShipModelReg | null;
  loadedVersion: number;
  alt: number;
  phi: number;
  theta: number;
  speed: number;
  scale: number;
}

type PlanetSpaceRole =
  | 'iserlohn'
  | 'geiersburg'
  | 'artemis_capital'
  | 'odin_capital'
  | 'fezzan_hub'
  | 'earth_ruin'
  | 'military_shipyard'
  | 'garden_colony'
  | 'mining_industrial'
  | 'polar_outpost'
  | 'sub_fortress'
  | 'outer_gas_giant'
  | 'outer_barren'
  | 'standard_colony';

interface PlanetSpaceProfile {
  role: PlanetSpaceRole;
  seedInt: number;
  orbitDepth: number;
  localProsperity: number;
  stationCount: number;
  shipyardCount: number;
  satCount: number;
  showFlagships: boolean;
  maxFlagships: number;
  escortCount: number;
  escortStyle: 'heavy' | 'guard' | 'light' | 'none';
  merchantCount: number;
  shuttleRatio: number;
  shuttleColorHex: number;
  nebulaTintA: number;
  nebulaTintB: number;
  nebulaIntensity: number;
  skyRot: [number, number, number];
  sunSkyPos: [number, number, number];
  sunSpriteScale: number;
  sunDirTerminator: [number, number, number];
  sunLightMult: number;
  ambientIntensity: number;
  naturalMoonCount: number;
}

function hashStringInt(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeSeededRng(seed: number): () => number {
  let s = (seed || 1) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function resolvePlanetSpaceProfile(sys: StarSystemV2, activePlanet: PlanetBodyV2 | null): PlanetSpaceProfile {
  const totalBodies = Math.max(1, sys.planets.length);
  const orbitIdx = activePlanet?.orbitIndex ?? 1;
  const orbitDepth = totalBodies <= 1 ? 0.35 : Math.max(0, Math.min(1, (orbitIdx - 1) / (totalBodies - 1)));
  const seedInt = hashStringInt(`${sys.id}:${activePlanet?.id || 'main'}:${orbitIdx}`);
  const rng = makeSeededRng(seedInt);

  const habitablePlanets = sys.planets.filter((p) => p.habitable);
  const isPrimaryBody = !activePlanet || activePlanet.id === sys.primaryPlanetId || habitablePlanets.length <= 1;
  const maxLoreEco = Math.max(1, ...habitablePlanets.map((p) => p.loreEco || 0));
  const ecoWeight = activePlanet && activePlanet.loreEco > 0
    ? Math.max(0.42, Math.min(1.0, activePlanet.loreEco / maxLoreEco))
    : (isPrimaryBody ? 1.0 : 0.55);

  const land = activePlanet?.landmark;
  const kind = activePlanet?.kind;
  const sub = activePlanet?.subtitle || '';

  let role: PlanetSpaceRole = 'standard_colony';
  if (land === 'iserlohn' || kind === 'iserlohn') role = 'iserlohn';
  else if (land === 'geiersburg' || kind === 'geiersburg') role = 'geiersburg';
  else if (land === 'artemis_necklace' || kind === 'capital_alliance') role = 'artemis_capital';
  else if (land === 'odin' || kind === 'capital_empire') role = 'odin_capital';
  else if (land === 'fezzan' || kind === 'fezzan') role = 'fezzan_hub';
  else if (land === 'earth' || kind === 'earth') role = 'earth_ruin';
  else if (kind === 'sub_fortress') role = 'sub_fortress';
  else if (activePlanet && !activePlanet.habitable) {
    role = (kind === 'gas_giant' || kind === 'ringed_giant') ? 'outer_gas_giant' : 'outer_barren';
  } else if (/军港|重工|工业重镇|造船/.test(sub)) {
    role = 'military_shipyard';
  } else if (/农林|花园|农业/.test(sub) || (kind === 'ocean' && !isPrimaryBody)) {
    role = 'garden_colony';
  } else if (kind === 'lava' || kind === 'desert' || /矿业|采矿/.test(sub)) {
    role = 'mining_industrial';
  } else if (kind === 'ice') {
    role = 'polar_outpost';
  } else {
    role = 'standard_colony';
  }

  // 星区星云底色（再叠合每颗行星自身的视角倾角与深空微差）
  let nebulaTintA = 0x10254a;
  let nebulaTintB = 0x2c4a7c;
  let nebulaIntensity = 0.16;
  if (sys.region === 'empire_arm') {
    nebulaTintA = 0x162040;
    nebulaTintB = 0x5c4628;
    nebulaIntensity = 0.17;
  } else if (sys.region === 'alliance_arm') {
    nebulaTintA = 0x0b2442;
    nebulaTintB = 0x1a5f82;
    nebulaIntensity = 0.17;
  } else if (sys.region === 'fezzan_corridor') {
    nebulaTintA = 0x0b2a2a;
    nebulaTintB = 0x544820;
    nebulaIntensity = 0.19;
  } else if (sys.region === 'iserlohn_corridor') {
    nebulaTintA = 0x0b1630;
    nebulaTintB = 0x223862;
    nebulaIntensity = 0.14;
  } else if (sys.region === 'solar_frontier') {
    nebulaTintA = 0x10182b;
    nebulaTintB = 0x354668;
    nebulaIntensity = 0.15;
  }

  // 按行星职能微调背景星云氛围与星空旋转（要塞英雄机位保留纯黑深空基准，其余每颗行星拥有独一无二的深空方位！）
  const isFortHero = role === 'iserlohn' || role === 'geiersburg';
  const skyRot: [number, number, number] = isFortHero
    ? [0, 0, 0]
    : [
        (rng() - 0.5) * 0.55 + (orbitIdx - 1) * 0.16,
        (orbitIdx * 1.37 + (sys.id % 11) * 0.58 + rng() * 0.45) % (Math.PI * 2),
        (rng() - 0.5) * 0.42,
      ];

  if (role === 'garden_colony') {
    nebulaTintA = 0x0b2a3c;
    nebulaTintB = 0x1d5d6e;
    nebulaIntensity = 0.19;
  } else if (role === 'mining_industrial') {
    nebulaTintA = 0x241614;
    nebulaTintB = 0x62351e;
    nebulaIntensity = 0.18;
  } else if (role === 'polar_outpost') {
    nebulaTintA = 0x0a1c36;
    nebulaTintB = 0x286694;
    nebulaIntensity = 0.18;
  } else if (role === 'outer_gas_giant' || role === 'outer_barren') {
    nebulaTintA = 0x091124;
    nebulaTintB = 0x1f2d52;
    nebulaIntensity = 0.13;
  }

  // 主恒星在视野中的真实天文学距离缩放与方位（内轨巨日、宜居带明阳、外轨深空远星，且同星系邻星左右错落！）
  const sunSpriteScale = Math.round(
    role === 'iserlohn' || role === 'geiersburg'
      ? 96
      : (192 - orbitDepth * 142 + (activePlanet?.kind === 'barren' && orbitIdx === 1 ? 38 : 0)),
  );
  let sunSide: -1 | 1 = -1;
  if (role === 'garden_colony') {
    sunSide = 1; // 花园农林行星改由右上方逆光/侧光，一眼与首都/军港拉开构图反差！
  } else if (!isFortHero && role !== 'odin_capital' && role !== 'artemis_capital' && role !== 'fezzan_hub' && role !== 'military_shipyard') {
    sunSide = orbitIdx % 2 === 1 ? -1 : 1;
  }
  const sunX = sunSide * (role === 'military_shipyard' ? 430 : (role === 'outer_gas_giant' || role === 'outer_barren' ? 500 : (role === 'odin_capital' ? 495 : (350 + rng() * 130))));
  const sunY = sunSide < 0
    ? (role === 'military_shipyard' ? 44 : (role === 'outer_gas_giant' || role === 'outer_barren' ? 92 : (26 + rng() * 30)))
    : (role === 'outer_gas_giant' || role === 'outer_barren' ? 142 : (96 + rng() * 42));
  const sunZ = -920 - orbitDepth * 420;
  const sunSkyPos: [number, number, number] = [sunX, sunY, sunZ];

  const sunDirTerminator: [number, number, number] = role === 'odin_capital' || role === 'artemis_capital' || isFortHero
    ? [-0.95, 0.14, -0.26]
    : role === 'military_shipyard'
      ? [-0.74, 0.34, -0.58]
      : sunSide > 0
        ? [0.88, 0.22, -0.42]
        : [-0.90, 0.20, -0.38];

  const sunLightMult = Math.max(0.76, Math.min(1.22, 1.18 - orbitDepth * 0.38));
  const ambientIntensity = role === 'outer_gas_giant' || role === 'outer_barren'
    ? 0.24
    : (role === 'earth_ruin' ? 0.30 : (0.44 - orbitDepth * 0.10));

  const ecoTier = sys.economy >= 85 ? 4 : (sys.economy >= 60 ? 3 : (sys.economy >= 30 ? 2 : 1));
  const isImperial = sys.owner === 'empire';
  const isSol = sys.id === 99;
  const isOwnedCivil = sys.owner !== 'neutral' && !isSol;

  let localProsperity = Math.max(0, Math.min(1, (sys.economy / 100) * ecoWeight));
  let stationCount = 0;
  let shipyardCount = 0;
  let satCount = 0;
  let showFlagships = false;
  let maxFlagships = 0;
  let escortCount = 0;
  let escortStyle: 'heavy' | 'guard' | 'light' | 'none' = 'none';
  let merchantCount = 0;
  let shuttleRatio = 0;
  let shuttleColorHex = isImperial ? 0xffdf99 : 0x7dd3fc;
  let naturalMoonCount = 0;

  switch (role) {
    case 'iserlohn':
    case 'geiersburg':
      localProsperity = 0;
      showFlagships = true;
      maxFlagships = 2;
      escortCount = 5;
      escortStyle = 'heavy';
      shuttleRatio = 0;
      break;
    case 'odin_capital':
      localProsperity = Math.max(0.75, sys.economy / 100);
      stationCount = 2; // 帝都高轨仪仗双环枢纽（重工龙门船坞移交厄斯格尔兹，帝都干净威严！）
      shipyardCount = 0;
      satCount = sys.defense >= 60 ? 5 : 3;
      showFlagships = true;
      maxFlagships = 2;
      escortCount = 4;
      escortStyle = 'guard';
      merchantCount = 4;
      shuttleRatio = Math.max(0.65, sys.economy / 100);
      shuttleColorHex = 0xffe094;
      break;
    case 'artemis_capital':
      localProsperity = Math.max(0.75, sys.economy / 100);
      stationCount = 0; // 海尼森上空以标志性 12 颗「女神的首饰」防卫卫星环为主角，杜绝杂乱星港抢戏穿模！
      shipyardCount = 0;
      satCount = 0; // 女神首饰独立担当防卫环
      showFlagships = true;
      maxFlagships = 2;
      escortCount = 4;
      escortStyle = 'guard';
      merchantCount = 4;
      shuttleRatio = Math.max(0.60, sys.economy / 100);
      shuttleColorHex = 0x7dd3fc;
      break;
    case 'fezzan_hub':
      localProsperity = Math.max(0.80, sys.economy / 100);
      stationCount = 2;
      shipyardCount = 0;
      satCount = 0;
      showFlagships = false;
      escortCount = 0;
      merchantCount = 7;
      shuttleRatio = 0.92;
      shuttleColorHex = 0x5eead4;
      break;
    case 'military_shipyard':
      localProsperity = Math.min(0.76, (sys.economy / 100) * 0.78);
      stationCount = 1; // 1 座舰队总指挥环站 + 3~4 座大型干船坞龙门架（一眼辨识军港工业星！）
      shipyardCount = sys.industry >= 70 ? 4 : 3;
      satCount = sys.defense >= 65 ? 6 : 4;
      showFlagships = true;
      maxFlagships = 2;
      escortCount = 6;
      escortStyle = 'heavy';
      merchantCount = 3;
      shuttleRatio = 0.68;
      shuttleColorHex = isImperial ? 0xfbbf24 : 0x93c5fd;
      break;
    case 'garden_colony':
      localProsperity = Math.min(0.50, (sys.economy / 100) * 0.52);
      stationCount = ecoTier >= 2 ? 1 : 0; // 清幽雅致：仅 1 座轻型民用环站，0 座工业船坞！
      shipyardCount = 0;
      satCount = sys.defense >= 55 ? 2 : 0;
      showFlagships = isPrimaryBody;
      maxFlagships = isPrimaryBody ? 1 : 0;
      escortCount = 2;
      escortStyle = 'light';
      merchantCount = ecoTier >= 3 ? 2 : 1;
      shuttleRatio = 0.24;
      shuttleColorHex = isImperial ? 0xfef3c7 : 0xbae6fd;
      break;
    case 'mining_industrial':
      localProsperity = Math.min(0.62, (sys.economy / 100) * ecoWeight * 0.85);
      stationCount = ecoTier >= 3 ? 1 : 0;
      shipyardCount = sys.industry >= 45 ? 2 : 1;
      satCount = sys.defense >= 50 ? 3 : 1;
      showFlagships = isPrimaryBody;
      maxFlagships = isPrimaryBody ? 1 : 0;
      escortCount = isPrimaryBody ? 3 : 2;
      escortStyle = 'light';
      merchantCount = ecoTier >= 2 ? 4 : 2;
      shuttleRatio = 0.36;
      shuttleColorHex = 0xfdba74;
      break;
    case 'polar_outpost':
      localProsperity = Math.min(0.54, (sys.economy / 100) * ecoWeight * 0.82);
      stationCount = 1;
      shipyardCount = sys.industry >= 50 ? 1 : 0;
      satCount = sys.defense >= 45 ? 3 : 2;
      showFlagships = isPrimaryBody;
      maxFlagships = isPrimaryBody ? 1 : 0;
      escortCount = 2;
      escortStyle = 'light';
      merchantCount = ecoTier >= 3 ? 2 : 1;
      shuttleRatio = 0.22;
      shuttleColorHex = 0xa5f3fc;
      break;
    case 'sub_fortress':
      localProsperity = 0;
      stationCount = 0;
      shipyardCount = 1;
      satCount = 8;
      showFlagships = true;
      maxFlagships = 1;
      escortCount = 5;
      escortStyle = 'heavy';
      merchantCount = 0;
      shuttleRatio = 0;
      break;
    case 'earth_ruin':
      localProsperity = 0;
      stationCount = 0;
      shipyardCount = 0;
      satCount = 0;
      showFlagships = false;
      escortCount = 0;
      merchantCount = 0;
      shuttleRatio = 0;
      naturalMoonCount = 0; // 地球使用专属高清陨石坑月球
      break;
    case 'outer_gas_giant':
      localProsperity = 0;
      stationCount = 0;
      shipyardCount = 0;
      satCount = isOwnedCivil ? 1 : 0; // 仅己方星系放 1 颗极简氦-3 无人采集信标，太阳系纯自然零建筑！
      showFlagships = false;
      escortCount = 0;
      merchantCount = (isOwnedCivil && sys.industry >= 40) ? 1 : 0; // 至多 1 艘孤独氦-3 采集补给舰，绝不堆驻军战舰！
      shuttleRatio = 0;
      naturalMoonCount = 2;
      break;
    case 'outer_barren':
      localProsperity = 0;
      stationCount = 0;
      shipyardCount = 0;
      satCount = isOwnedCivil ? 1 : 0; // 至多 1 颗孤寂深空自动信标，太阳系水金火天海 0 建筑！
      showFlagships = false;
      escortCount = 0;
      merchantCount = 0;
      shuttleRatio = 0;
      naturalMoonCount = (kind === 'mars' || kind === 'ice_giant') ? 1 : 0;
      break;
    case 'standard_colony':
    default:
      localProsperity = Math.max(0.18, Math.min(0.88, (sys.economy / 100) * ecoWeight));
      stationCount = ecoTier >= 4 ? 2 : (ecoTier >= 2 ? 1 : 0);
      shipyardCount = sys.industry >= 65 ? 2 : (sys.industry >= 30 ? 1 : 0);
      satCount = sys.defense >= 70 ? 5 : (sys.defense >= 45 ? 3 : 0);
      showFlagships = isPrimaryBody;
      maxFlagships = isPrimaryBody ? 2 : 0;
      escortCount = isPrimaryBody ? 4 : 2;
      escortStyle = isPrimaryBody ? 'guard' : 'light';
      merchantCount = ecoTier >= 4 ? 4 : (ecoTier >= 3 ? 3 : (ecoTier >= 2 ? 2 : 0));
      shuttleRatio = Math.max(0.18, localProsperity * 0.72);
      shuttleColorHex = isImperial ? 0xffdf99 : 0x7dd3fc;
      break;
  }

  return {
    role,
    seedInt,
    orbitDepth,
    localProsperity,
    stationCount,
    shipyardCount,
    satCount,
    showFlagships,
    maxFlagships,
    escortCount,
    escortStyle,
    merchantCount,
    shuttleRatio,
    shuttleColorHex,
    nebulaTintA,
    nebulaTintB,
    nebulaIntensity,
    skyRot,
    sunSkyPos,
    sunSpriteScale,
    sunDirTerminator,
    sunLightMult,
    ambientIntensity,
    naturalMoonCount,
  };
}

export class PlanetOrbitStage3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private starBackdropGroup = new THREE.Group();
  private skyNebulaMat!: THREE.ShaderMaterial;
  private planetGroup = new THREE.Group();
  private planetMesh: THREE.Mesh;
  private surfaceUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uSeed: { value: number };
    uProsperity: { value: number };
    uSecurity: { value: number };
    uArchetype: { value: number };
    uTime: { value: number };
    uIserlohnEnv: { value: THREE.Texture };
    uThorGlow: { value: number };
    uThorDir: { value: THREE.Vector3 };
    uHitRipples: { value: THREE.Vector4[] };
    uHitStrength: { value: number[] };
  };
  private surfaceMats: Partial<Record<PlanetSurfaceShaderKind, THREE.ShaderMaterial>> = {};
  private cloudMesh: THREE.Mesh;
  private cloudMat: THREE.ShaderMaterial;
  private atmoMesh: THREE.Mesh;
  private atmoMat: THREE.ShaderMaterial;
  private planetaryRingMesh: THREE.Mesh;
  private planetaryRingMat: THREE.ShaderMaterial;
  private companionGroup = new THREE.Group();
  private moonMesh: THREE.Mesh | null = null;
  private extraMoons: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; ampX: number; ampY: number; speed: number; phase: number }> = [];
  private builtCompanionKey = '';
  private currentPlanetId = '';
  private activeProfile: PlanetSpaceProfile | null = null;
  private ambientLight: THREE.AmbientLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private geierKeyLight: THREE.DirectionalLight;
  private geierFillLight: THREE.DirectionalLight;
  private dummyCubeTex: THREE.CubeTexture;
  private iserlohnCubeRT: THREE.WebGLCubeRenderTarget | null = null;
  private isMonolithMode = false;
  private thorAnchor = new THREE.Group();
  private thorRig: ThorHammerShowcaseRig | null = null;
  private artemisAnchor = new THREE.Group();
  private artemisRig: ArtemisNecklaceRig | null = null;
  private isArtemisSystem = false;
  private artemisStatus: ArtemisDrillStatus = {
    active: false, phase: 'idle', label: '女神的首饰 · 迎击演习', progress: 0, inspectMode: false,
  };
  private artemisInspectBlend = 0;
  private artemisHeroPos = new THREE.Vector3();
  private yangIceRig: YangIcebergAssaultRig | null = null;
  private yangIceStatus: YangIceAssaultStatus = {
    active: false, phase: 'idle', label: '杨威利奇策 · 冰块突袭', progress: 0, destroyedCount: 0,
    cameraPos: null, cameraLook: null, shake: 0, flashBoost: 0,
    satTargets: [], satDestroyed: [], satCounterFireIntensity: 0,
  };
  private geiersburgAnchor = new THREE.Group();
  private geiersburgRig: GeiersburgFortressRig | null = null;
  private isGeiersburgSystem = false;
  private geiersburgStatus: GeiersburgCannonStatus = {
    active: false, phase: 'idle', label: '秃鹰之钩（超X光炮）待命', progress: 0, inspectMode: 'none', phaseLocalT: 0,
  };
  private geiersburgInspectBlend = 0;
  private geierMuzzlePos = new THREE.Vector3();
  private geierMuzzleDir = new THREE.Vector3();
  private geierCapsulePos = new THREE.Vector3();
  private geierCapsuleDir = new THREE.Vector3();
  private geierCamPosCur = new THREE.Vector3();
  private geierCamLookCur = new THREE.Vector3();
  private geierLastPhase = 'idle';
  private fortressBarrage = new FortressBarrageSim3D();
  private battleChoreo = new SuperweaponBattleChoreography3D();
  private choreoHitPoints: LiquidHitPoint[] = [];
  private combinedHitPoints: LiquidHitPoint[] = [];
  private artemisDrillBlend = 0;
  private barrageInvQuat = new THREE.Quaternion();
  private barrageTmpDir = new THREE.Vector3();
  private barrageLocalHits: LiquidHitPoint[] = [];
  // 瞄向左侧完全无 UI 遮挡的辽阔深空星海（3/4 前左视角：8 座炮塔、八臂螺旋与巨型主炮洪流一览无余！）
  private thorAimLocal = new THREE.Vector3(-0.78, -0.10, 0.62).normalize();
  private thorStatus: ThorShowcaseStatus = {
    active: false, phase: 'idle', label: '发射雷神之锤', progress: 0, dolly: 0, glow: 0, fireFlash: 0, shake: 0,
  };
  private baseCamPos = new THREE.Vector3(0, 174, 248);
  private baseCamLook = new THREE.Vector3(0, 90, 0);

  // Blender 轨道设施 + 海尼森女神的首饰专属光环与连线
  private orbitalGroup = new THREE.Group();
  private artemisRingGroup = new THREE.Group();
  private stationProto: THREE.Object3D | null = null;
  private shipyardProto: THREE.Object3D | null = null;
  private satProto: THREE.Object3D | null = null;
  private assetsLoaded = false;

  // 真实战舰 / 货船 GLB 轨道巡逻编队（绝无基础几何体占位！）
  private patrolGroup = new THREE.Group();
  private patrolShips: PatrolShipInstance[] = [];

  private shuttlePoints: THREE.Points;
  private shuttlePosArr: Float32Array;
  private shuttleCount = 160;
  private shuttleMeta: Array<{ lat: number; lon: number; speed: number; alt: number; phase: number }> = [];
  private dotTex: THREE.CanvasTexture;

  private currentSystem: StarSystemV2 | null = null;
  private currentFleets: StrategicFleetV2[] = [];
  private lightingMode: PlanetLightingMode = 'terminator';
  private builtInfraKey = '';
  private builtPatrolKey = '';
  private elapsed = 0;
  private rotOffset = 0;
  private camYaw = 0;
  private camPitch = 0.05;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private disposed = false;

  constructor(container: HTMLElement) {
    this.container = container;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02040a);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 1, 5000);
    this.camera.position.set(0, 174, 248);
    this.camera.lookAt(0, 90, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    container.appendChild(this.renderer.domElement);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.36, 0.48, 0.85));
    this.composer.addPass(new OutputPass());

    this.ambientLight = new THREE.AmbientLight(0x88a8d8, 0.56);
    this.scene.add(this.ambientLight);
    this.sunLight = new THREE.DirectionalLight(0xfff4e0, 2.25);
    this.scene.add(this.sunLight);
    this.rimLight = new THREE.DirectionalLight(0x9bd5ff, 0.92);
    this.rimLight.position.set(240, 175, 360);
    this.scene.add(this.rimLight);

    // 经典老版 OVA 秃鹰之城专属电影级冷银月光主灯 + 苍蓝天光补光（仅在秃鹰之城开启，锐利勾勒冷钛银装甲与黑曜午夜蓝镜面反差！）
    this.geierKeyLight = new THREE.DirectionalLight(0xeef6ff, 0.0);
    this.geierKeyLight.position.set(-190, 210, 440);
    this.scene.add(this.geierKeyLight);
    this.geierFillLight = new THREE.DirectionalLight(0x7eb8ff, 0.0);
    this.geierFillLight.position.set(270, -140, 260);
    this.scene.add(this.geierFillLight);

    this.dotTex = createSoftDotTex();
    // 1×1 极轻占位 CubeTexture：普通行星零耗时秒开，仅在访问伊谢尔伦/秃鹰之城时按需烘焙 512px 镜面反射天空盒！
    const tinyCanvas = document.createElement('canvas');
    tinyCanvas.width = 2;
    tinyCanvas.height = 2;
    this.dummyCubeTex = new THREE.CubeTexture([tinyCanvas, tinyCanvas, tinyCanvas, tinyCanvas, tinyCanvas, tinyCanvas]);
    this.dummyCubeTex.needsUpdate = true;
    this.buildStarBackdrop();

    this.planetGroup.position.set(0, -106, 0);
    this.scene.add(this.planetGroup);
    this.scene.add(this.fortressBarrage.root);
    this.scene.add(this.battleChoreo.root);

    const sunVec = new THREE.Vector3(-0.95, 0.14, -0.26).normalize();
    this.surfaceUniforms = {
      uSunDir: { value: sunVec.clone() },
      uSeed: { value: 1.0 },
      uProsperity: { value: 0.5 },
      uSecurity: { value: 0.8 },
      uArchetype: { value: 0.0 },
      uTime: { value: 0 },
      uIserlohnEnv: { value: this.dummyCubeTex },
      uThorGlow: { value: 0.0 },
      uThorDir: { value: this.thorAimLocal.clone() },
      ...createLiquidMetalRippleUniforms(),
    };
    // 96×72 平滑高精球体，按当前天体按需挂载轻量专属材质（绝不编译巨型 14 合 1 Uber-Shader！）
    this.planetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(PLANET_RADIUS, 96, 72),
      this.ensureSurfaceMaterial('terrestrial'),
    );
    this.planetGroup.add(this.planetMesh);

    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: sunVec.clone() },
        uSeed: { value: 1.0 },
        uTime: { value: 0 },
        uCloudTint: { value: new THREE.Color(0xf5f9ff) },
        uCloudOpacity: { value: 1.0 },
      },
      vertexShader: STATIC_SPHERE_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS + 2.2, 64, 48), this.cloudMat);
    this.planetGroup.add(this.cloudMesh);

    const ATMO_HEIGHT = 16.0;
    this.atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: sunVec.clone() },
        uAtmoColor: { value: new THREE.Color(0x2e8eff) },
        uPlanetCenter: { value: this.planetGroup.position.clone() },
        uPlanetRadius: { value: PLANET_RADIUS },
        uAtmoHeight: { value: ATMO_HEIGHT },
      },
      vertexShader: STATIC_SPHERE_VERT,
      fragmentShader: ATMO_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    this.atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS + ATMO_HEIGHT, 64, 48), this.atmoMat);
    this.planetGroup.add(this.atmoMesh);

    // 多带卡西尼缝行星光环 Shader（带星球本体投影暗影，土星与外轨冰环巨星专属！）
    this.planetaryRingMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: sunVec.clone() },
        uRingInner: { value: PLANET_RADIUS + 42 },
        uRingOuter: { value: PLANET_RADIUS + 148 },
        uPlanetCenter: { value: this.planetGroup.position.clone() },
        uPlanetRadius: { value: PLANET_RADIUS },
        uRingTint: { value: new THREE.Color(0xe8d0a0) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        void main() {
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform float uRingInner;
        uniform float uRingOuter;
        uniform vec3 uPlanetCenter;
        uniform float uPlanetRadius;
        uniform vec3 uRingTint;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        void main() {
          float r = length(vLocalPos.xz);
          float t = clamp((r - uRingInner) / max(1.0, uRingOuter - uRingInner), 0.0, 1.0);
          if (t <= 0.005 || t >= 0.995) discard;

          // 卡西尼环缝与多频冰晶细环纹
          float cassini = 1.0 - smoothstep(0.0, 0.045, abs(t - 0.63)) * 0.0;
          float gap1 = smoothstep(0.015, 0.048, abs(t - 0.63));
          float gap2 = smoothstep(0.006, 0.022, abs(t - 0.84));
          float bands = 0.62 + 0.24 * sin(t * 78.0) + 0.14 * cos(t * 165.0);
          float edgeFade = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.90, t);
          float density = clamp(bands * gap1 * (0.45 + 0.55 * gap2) * edgeFade, 0.0, 1.0);
          if (density < 0.02) discard;

          // 真实行星本体投射到光环背阳面的软暗影
          vec3 rel = vWorldPos - uPlanetCenter;
          vec3 L = normalize(uSunDir);
          float projL = dot(rel, L);
          float shadow = 1.0;
          if (projL < 0.0) {
            float perpDist = length(rel - L * projL);
            shadow = smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.06, perpDist);
          }

          vec3 col = mix(uRingTint * 0.72, uRingTint * 1.15, smoothstep(0.15, 0.55, t)) * (0.09 + 0.91 * shadow);
          gl_FragColor = vec4(col, density * 0.78);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.planetaryRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(PLANET_RADIUS + 42, PLANET_RADIUS + 148, 160).rotateX(-Math.PI / 2),
      this.planetaryRingMat,
    );
    this.planetaryRingMesh.rotation.set(0.32, 0, -0.22);
    this.planetaryRingMesh.visible = false;
    this.planetGroup.add(this.planetaryRingMesh);

    this.scene.add(this.companionGroup);
    this.planetGroup.add(this.orbitalGroup);
    this.planetGroup.add(this.artemisRingGroup);
    this.planetGroup.add(this.patrolGroup);

    // 三大超级地标总成改为按需懒加载：初始化阶段 0 GLB / 0 PMREM / 0 重型 Shader 编译，进星系秒开！
    this.thorAnchor.visible = false;
    this.scene.add(this.thorAnchor);
    this.artemisAnchor.visible = false;
    this.scene.add(this.artemisAnchor);
    this.geiersburgAnchor.visible = false;
    this.scene.add(this.geiersburgAnchor);

    // 柔和轨道穿梭微光粒子（收敛在行星可见地平线上空弧段，杜绝近镜头虚焦大光斑！）
    this.shuttlePosArr = new Float32Array(this.shuttleCount * 3);
    for (let i = 0; i < this.shuttleCount; i++) {
      this.shuttleMeta.push({
        lat: 0.16 + Math.random() * 0.46,
        lon: Math.random() * Math.PI * 2,
        speed: (0.028 + Math.random() * 0.052) * (Math.random() < 0.5 ? 1 : -1),
        alt: PLANET_RADIUS + 4.8 + Math.random() * 10.5,
        phase: Math.random() * Math.PI * 2,
      });
    }
    const shGeo = new THREE.BufferGeometry();
    shGeo.setAttribute('position', new THREE.BufferAttribute(this.shuttlePosArr, 3));
    this.shuttlePoints = new THREE.Points(
      shGeo,
      new THREE.PointsMaterial({
        map: this.dotTex, color: 0xffdf99, size: 3.1, transparent: true, opacity: 0.62,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      }),
    );
    this.planetGroup.add(this.shuttlePoints);

    this.setLightingMode('terminator');
    this.loadBlenderOrbitalModels();
    this.bindInput();
  }

  /**
   * 发挥 Three.js CubeCamera 实时离屏渲染能力，生成 1024×1024 高对比深空环境立方体贴图（带硬件 Mipmap）：
   * - +Z（面向球体中心反射方向）：深邃漆黑深渊 + 极稀疏针尖亮星，保证伊谢尔伦球心如墨黑无底黑曜镜！
   * - 中环赤道区（abs(z) < 0.6）：蜿蜒流动的普鲁士深蓝/冷钢银河星云带 + 左上丝滑冷银弯月天光，倒映出动画经典深蓝流光漩涡！
   * - -Z（球体边缘掠射反射方向）：沿右弧集中排布的璀璨星河星团，在球面镜极边缘自然光学压缩成璀璨闪耀星冠！
   */
  private ensureSurfaceMaterial(kind: PlanetSurfaceShaderKind): THREE.ShaderMaterial {
    let mat = this.surfaceMats[kind];
    if (!mat) {
      const vertexShader = kind === 'iserlohn' ? ISERLOHN_SURFACE_VERT : STATIC_SPHERE_VERT;
      const fragmentShader = kind === 'iserlohn'
        ? ISERLOHN_SURFACE_FRAG
        : kind === 'gas'
          ? GAS_GIANT_SURFACE_FRAG
          : kind === 'rocky'
            ? ROCKY_SURFACE_FRAG
            : TERRESTRIAL_SURFACE_FRAG;
      mat = new THREE.ShaderMaterial({
        uniforms: this.surfaceUniforms,
        vertexShader,
        fragmentShader,
      });
      this.surfaceMats[kind] = mat;
    }
    return mat;
  }

  private surfaceKindForArchetype(arch: number): PlanetSurfaceShaderKind {
    if (arch === 3.0) return 'iserlohn';
    if (arch === 7.0 || arch === 8.0 || arch === 9.0 || arch === 12.0) return 'gas';
    if (arch === 4.0 || arch === 10.0 || arch === 11.0) return 'rocky';
    return 'terrestrial';
  }

  private ensureIserlohnCube(): THREE.WebGLCubeRenderTarget {
    if (!this.iserlohnCubeRT) {
      this.iserlohnCubeRT = this.buildIserlohnEnvCube();
      this.surfaceUniforms.uIserlohnEnv.value = this.iserlohnCubeRT.texture;
    }
    return this.iserlohnCubeRT;
  }

  private ensureThorRig(): ThorHammerShowcaseRig {
    if (!this.thorRig) {
      this.thorRig = new ThorHammerShowcaseRig({
        fortRadius: PLANET_RADIUS,
        beamRange: 1480,
        beamHalfWidth: 50,
      });
      this.thorRig.root.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), this.thorAimLocal);
      this.thorAnchor.add(this.thorRig.root);
    }
    return this.thorRig;
  }

  private ensureArtemisRig(): ArtemisNecklaceRig {
    if (!this.artemisRig) {
      this.artemisRig = new ArtemisNecklaceRig({
        planetRadius: PLANET_RADIUS,
        renderer: this.renderer,
        dotTex: this.dotTex,
      });
      this.artemisAnchor.add(this.artemisRig.root);
    }
    return this.artemisRig;
  }

  private ensureYangIceRig(): YangIcebergAssaultRig {
    if (!this.yangIceRig) {
      this.yangIceRig = new YangIcebergAssaultRig();
      this.scene.add(this.yangIceRig.root);
    }
    return this.yangIceRig;
  }

  private ensureGeiersburgRig(): GeiersburgFortressRig {
    if (!this.geiersburgRig) {
      const cube = this.ensureIserlohnCube();
      this.geiersburgRig = new GeiersburgFortressRig({
        fortRadius: GEIERSBURG_RADIUS,
        envCubeTex: cube.texture,
        dotTex: this.dotTex,
      });
      this.geiersburgRig.setSunDir(this.surfaceUniforms.uSunDir.value);
      this.geiersburgAnchor.add(this.geiersburgRig.root);
    }
    return this.geiersburgRig;
  }

  private buildIserlohnEnvCube(): THREE.WebGLCubeRenderTarget {
    // 512px 硬件 Mipmap 立方体贴图（视觉与 1024px 一致，烘焙耗时直降 75%！）
    const cubeRT = new THREE.WebGLCubeRenderTarget(512, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x000104);

    // 1. 高对比深蓝星云反光穹顶（BackSide）
    const skyGeo = new THREE.SphereGeometry(900, 64, 48);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        float h3(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float n3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(h3(i+vec3(0,0,0)),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x), f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x), f.y),
            f.z
          );
        }
        float fbm4(vec3 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * n3(p);
            p = p * 2.05 + vec3(1.9, 5.4, 3.1);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          vec3 d = normalize(vDir);
          // 球心正对方向(+Z)宽阔区域压入绝对墨黑深渊，复刻动画中心深不见底的黑曜吞噬感！
          float centerVoid = smoothstep(0.86, 0.24, d.z);

          // 域扭曲生成厚重丝滑的普鲁士深蓝/冷钢液态星云流带（留出大片漆黑液湾，杜绝通体均匀泛蓝！）
          float q1 = fbm4(d * 2.1 + vec3(0.4, -0.7, 1.2));
          float q2 = fbm4(d * 2.5 + vec3(q1 * 1.55, -q1 * 1.35, 0.8));
          float ringZone = exp(-pow((d.z + 0.10) * 1.85, 2.0));
          float swirlMask = smoothstep(0.44, 0.78, q2) * ringZone;

          // 右侧幽蓝回廊微光（不再在 +Z 放圆白灯泡斑！）
          float rightGlow = pow(max(dot(d, normalize(vec3(-0.84, 0.14, -0.52))), 0.0), 6.0);

          vec3 col = vec3(0.001, 0.002, 0.005);
          vec3 prussianDeep = vec3(0.028, 0.115, 0.28);
          vec3 cobaltMid    = vec3(0.09, 0.30, 0.60);

          col += mix(prussianDeep, cobaltMid, smoothstep(0.48, 0.82, q1)) * swirlMask * 1.05 * centerVoid;
          col += prussianDeep * rightGlow * 0.65;

          // 极边缘 -Z 方向极克制冷蓝深空底色，烘托璀璨星冠
          float backHalo = smoothstep(-0.32, -0.90, d.z) * smoothstep(-0.10, 0.70, -d.x);
          col += vec3(0.06, 0.16, 0.34) * backHalo * 0.42;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    // 2. 两层极克制倒映恒星（彻底告别密恐小虫子！）：
    //    A) 严格限定在球体右上/右下极窄掠射弧（z < -0.84）的 580 颗细碎星尘，仅在最外沿勾勒精致星冠；
    //    B) 正前方(+Z)仅保留 9 颗干净钻石孤星，让黑曜液态水银球心沉静深邃（1:1 复刻动画原图）！
    const crownCount = 580;
    const sPos = new Float32Array(crownCount * 3);
    const sCol = new Float32Array(crownCount * 3);
    const tmpC = new THREE.Color();
    let seed = 7950101;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < crownCount; i++) {
      // 仅分布在极窄的 -Z/-X 右弧掠射带，绝不撒满球体中央！
      const isUpper = i % 2 === 0;
      const angY = isUpper ? (0.42 + rnd() * 0.72) : (-0.42 - rnd() * 0.72);
      const x = -0.34 - rnd() * 0.42;
      const y = Math.sin(angY) * (0.55 + rnd() * 0.42);
      const z = -0.86 - rnd() * 0.35;
      const len = Math.max(1e-4, Math.hypot(x, y, z));
      const r = 760;
      sPos[i * 3 + 0] = (x / len) * r;
      sPos[i * 3 + 1] = (y / len) * r;
      sPos[i * 3 + 2] = (z / len) * r;

      const br = 0.55 + Math.pow(rnd(), 2.0) * 0.45;
      tmpC.setHSL(0.58, 0.14, br);
      sCol[i * 3 + 0] = tmpC.r;
      sCol[i * 3 + 1] = tmpC.g;
      sCol[i * 3 + 2] = tmpC.b;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    const sMat = new THREE.PointsMaterial({
      map: this.dotTex,
      size: 7.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    envScene.add(new THREE.Points(sGeo, sMat));

    // 正前方(+Z)仅 9 颗精致钻石孤星（球体内部干干净净，毫无密集恐惧！）
    const soloCoords: Array<[number, number]> = [
      [-0.24, 0.18], [-0.36, -0.32], [0.22, 0.36], [0.34, 0.31],
      [0.42, -0.14], [0.16, -0.48], [-0.10, 0.56], [0.54, 0.08], [-0.48, 0.06],
    ];
    const soloPos = new Float32Array(soloCoords.length * 3);
    soloCoords.forEach(([sx, sy], i) => {
      const sz = Math.sqrt(Math.max(0.10, 1.0 - sx * sx - sy * sy));
      soloPos[i * 3 + 0] = sx * 760;
      soloPos[i * 3 + 1] = sy * 760;
      soloPos[i * 3 + 2] = sz * 760;
    });
    const soloGeo = new THREE.BufferGeometry();
    soloGeo.setAttribute('position', new THREE.BufferAttribute(soloPos, 3));
    const soloMat = new THREE.PointsMaterial({
      map: this.dotTex,
      color: 0xf4f9ff,
      size: 13.5,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    envScene.add(new THREE.Points(soloGeo, soloMat));

    const cubeCam = new THREE.CubeCamera(1, 2000, cubeRT);
    cubeCam.update(this.renderer, envScene);

    skyGeo.dispose();
    skyMat.dispose();
    sGeo.dispose();
    sMat.dispose();
    soloGeo.dispose();
    soloMat.dispose();
    return cubeRT;
  }

  private buildStarBackdrop(): void {
    this.scene.add(this.starBackdropGroup);

    // 0) 360° 深空银河星云穹顶（极轻量化 3 阶 FBM，按星系/行星职能与公转方位旋转变色，切换行星时外太空深空视野真实流转！）
    this.skyNebulaMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTintA: { value: new THREE.Color(0x10254a) },
        uTintB: { value: new THREE.Color(0x2c4a7c) },
        uIntensity: { value: 0.16 },
        uSeed: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTintA;
        uniform vec3 uTintB;
        uniform float uIntensity;
        uniform float uSeed;
        varying vec3 vDir;
        ${PLANET_NOISE_GLSL}
        void main() {
          vec3 d = normalize(vDir);
          // 倾斜银道带（Milky Way Band）
          float bandCoord = d.y * 0.86 + d.x * 0.42 - d.z * 0.28;
          float bandMask = exp(-pow(bandCoord * 3.4, 2.0));
          vec3 p = d * 2.6 + vec3(uSeed * 0.71, -uSeed * 0.43, uSeed * 0.29);
          float n1 = fbm3(p);
          float n2 = fbm3(p * 2.15 + vec3(n1 * 1.4, -n1 * 1.1, 0.7));
          float dustRift = smoothstep(0.46, 0.74, fbm3(d * 5.2 - vec3(uSeed)));
          float cloud = smoothstep(0.32, 0.82, n2) * (0.28 + 0.72 * bandMask) * (1.0 - dustRift * 0.55);
          vec3 col = mix(uTintA, uTintB, smoothstep(0.35, 0.78, n1)) * cloud * uIntensity;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(3600, 32, 24), this.skyNebulaMat);
    skyDome.renderOrder = -10;
    this.starBackdropGroup.add(skyDome);

    // 1) 5,400 颗全天球均匀细腻深空群星（任意角度旋转星穹皆密布清晰星点，绝不因行星切换变空洞！）
    const count = 5400;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const tmp = new THREE.Color();
    const rng = makeSeededRng(7960109);
    for (let i = 0; i < count; i++) {
      const r = 1350 + rng() * 1950;
      let x = 0, y = 0, z = 0;
      if (i < count * 0.26) {
        // 沿银道面微微加厚的星河带
        const th = rng() * Math.PI * 2;
        const spread = (rng() + rng() - 1.0) * 0.34;
        const cp = Math.cos(spread);
        x = r * cp * Math.cos(th);
        y = r * Math.sin(spread) * 0.86 - r * cp * Math.sin(th) * 0.35;
        z = r * cp * Math.sin(th) * 0.92;
      } else {
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(2 * rng() - 1);
        x = r * Math.sin(ph) * Math.cos(th);
        y = r * Math.cos(ph);
        z = r * Math.sin(ph) * Math.sin(th);
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      const bright = 0.42 + Math.pow(rng(), 2.1) * 0.58;
      tmp.setHSL(0.58 + (rng() - 0.5) * 0.16, 0.24, bright);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.starBackdropGroup.add(new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.dotTex, vertexColors: true, size: 6.5, transparent: true, opacity: 0.90,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    })));

    // 2) 420 颗全天球一等亮星（冷白/暖金恒星光谱点缀，随不同行星公转视角呈现出独一无二的星空星座！）
    const brightCount = 420;
    const bPos = new Float32Array(brightCount * 3);
    const bCol = new Float32Array(brightCount * 3);
    for (let i = 0; i < brightCount; i++) {
      const r = 1450 + rng() * 1450;
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      bPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      bPos[i * 3 + 1] = r * Math.cos(ph);
      bPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const warm = rng() < 0.28;
      bCol[i * 3] = warm ? 1.0 : 0.84;
      bCol[i * 3 + 1] = warm ? 0.91 : 0.92;
      bCol[i * 3 + 2] = warm ? 0.76 : 1.0;
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
    this.starBackdropGroup.add(new THREE.Points(bGeo, new THREE.PointsMaterial({
      map: this.dotTex, vertexColors: true, size: 13.0, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    })));
  }

  private async loadBlenderOrbitalModels(): Promise<void> {
    const [st, sy, sat] = await Promise.all([
      loadCachedGltfScene(orbitalStationUrl),
      loadCachedGltfScene(orbitalShipyardUrl),
      loadCachedGltfScene(orbitalDefenseSatUrl),
    ]);
    if (this.disposed) return;
    this.stationProto = st;
    this.shipyardProto = sy;
    this.satProto = sat;
    this.assetsLoaded = true;
    this.builtInfraKey = '';
    if (this.currentSystem) {
      const activeP = this.currentSystem.planets.find((p) => p.id === this.currentPlanetId) ?? this.currentSystem.planets[0] ?? null;
      this.rebuildOrbitalInfrastructure(this.currentSystem, activeP);
    }
  }

  public setLightingMode(mode: PlanetLightingMode): void {
    this.lightingMode = mode;
    const termVec = this.activeProfile?.sunDirTerminator ?? [-0.95, 0.14, -0.26];
    const termSide = termVec[0] >= 0 ? 1 : -1;
    const sunDir = mode === 'day'
      ? new THREE.Vector3(termSide * 0.26, 0.72, 0.64).normalize()
      : mode === 'night'
        ? new THREE.Vector3(-termSide * 0.22, -0.32, -0.92).normalize()
        : new THREE.Vector3(termVec[0], termVec[1], termVec[2]).normalize();

    this.surfaceUniforms.uSunDir.value.copy(sunDir);
    this.cloudMat.uniforms.uSunDir.value.copy(sunDir);
    this.atmoMat.uniforms.uSunDir.value.copy(sunDir);
    this.planetaryRingMat.uniforms.uSunDir.value.copy(sunDir);
    this.geiersburgRig?.setSunDir(sunDir);
    this.companionGroup.traverse((obj) => {
      const m = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (m?.uniforms?.uSunDir) m.uniforms.uSunDir.value.copy(sunDir);
    });
    this.sunLight.position.copy(sunDir).multiplyScalar(420);
    for (const p of this.patrolShips) {
      p.mat.uniforms.uSunDir.value.copy(sunDir);
    }
  }

  private resolveArchetypeForPlanet(sys: StarSystemV2, planet: PlanetBodyV2 | null): number {
    const kind = planet?.kind;
    if (kind === 'iserlohn') return 3.0;
    if (kind === 'geiersburg' || kind === 'sub_fortress') return 4.0;
    if (kind === 'fezzan') return 2.0;
    if (kind === 'capital_alliance' || kind === 'ocean') return 1.0;
    if (kind === 'capital_empire' || kind === 'terrestrial') return 0.0;
    if (kind === 'earth') return 13.0;
    if (kind === 'gas_giant') return 7.0;
    if (kind === 'ringed_giant') return 8.0;
    if (kind === 'venus') return 9.0;
    if (kind === 'mars') return 10.0;
    if (kind === 'barren') return 11.0;
    if (kind === 'ice_giant') return 12.0;
    if (kind === 'desert' || kind === 'lava') return 5.0;
    if (kind === 'ice') return 6.0;
    if (sys.landmark === 'iserlohn') return 3.0;
    if (sys.landmark === 'geiersburg') return 4.0;
    if (sys.landmark === 'fezzan') return 2.0;
    if (sys.landmark === 'artemis_necklace') return 1.0;
    if (sys.landmark === 'odin') return 0.0;
    if (sys.landmark === 'earth') return 13.0;
    return sys.owner === 'alliance' ? 1.0 : 0.0;
  }

  /** 构造带真实昼夜阴影与程序化陨石坑/冰霜地表的天然卫星网格 */
  private createProceduralMoonMesh(
    radius: number,
    sunDir: THREE.Vector3,
    darkHex: number,
    lightHex: number,
    seed: number,
  ): THREE.Mesh {
    const moonGeo = new THREE.SphereGeometry(radius, 48, 36);
    const moonMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: sunDir.clone() },
        uDark: { value: new THREE.Color(darkHex) },
        uLight: { value: new THREE.Color(lightHex) },
        uSeed: { value: seed },
      },
      vertexShader: /* glsl */ `
        varying vec3 vObj;
        varying vec3 vN;
        void main() {
          vObj = normalize(position);
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uDark;
        uniform vec3 uLight;
        uniform float uSeed;
        varying vec3 vObj;
        varying vec3 vN;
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
        float fbm(vec3 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * n3(p); p = p * 2.1 + vec3(2.3, 4.1, 1.7); a *= 0.5; }
          return v;
        }
        void main() {
          vec3 N = normalize(vN);
          vec3 L = normalize(uSunDir);
          vec3 sp = vObj * 3.4 + vec3(uSeed * 1.9, uSeed * 0.7, -uSeed * 1.3);
          float mare = smoothstep(0.42, 0.62, fbm(sp));
          float craters = pow(1.0 - abs(n3(vObj * 18.0 + vec3(uSeed)) * 2.0 - 1.0), 5.0) * 0.25;
          vec3 albedo = mix(uDark, uLight, mare) - craters * 0.16;
          float ndl = max(dot(N, L), 0.0);
          vec3 col = albedo * (0.025 + 1.12 * pow(ndl, 0.88));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(moonGeo, moonMat);
  }

  /** 在深空远景布置随行星公转轨距真实变化的恒星耀斑、天然卫星与同星系兄弟行星（绝不千星雷同！） */
  private rebuildSystemCompanions(
    sys: StarSystemV2,
    activePlanet: PlanetBodyV2 | null,
    profile: PlanetSpaceProfile,
  ): void {
    while (this.companionGroup.children.length > 0) {
      const ch = this.companionGroup.children[0];
      this.companionGroup.remove(ch);
      ch.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) m.dispose();
      });
    }
    this.moonMesh = null;
    this.extraMoons = [];
    const sunDir = this.surfaceUniforms.uSunDir.value;
    const rng = makeSeededRng(profile.seedInt ^ 0x51a7b3);

    // 1. 太阳系地球专属：高清程序化月海+陨石坑真实月球（居于地球地平线右上方开阔深空，0 HUD 遮挡！）
    if (activePlanet?.hasMoon) {
      this.moonMesh = this.createProceduralMoonMesh(26, sunDir, 0x52555c, 0xc2c0b8, 1.0);
      this.moonMesh.position.set(138, 120, -360);
      this.companionGroup.add(this.moonMesh);
    }

    // 1b. 外轨气态/光环巨星 & 火星/冰巨星专属近景天然卫星群（真实月相阴影 + 缓慢绕行）
    if (!activePlanet?.hasMoon && profile.naturalMoonCount > 0) {
      const isRinged = Boolean(activePlanet?.hasRing);
      const moonPresets: Array<{ pos: [number, number, number]; r: number; dark: number; light: number }> = isRinged
        ? [
            { pos: [235, 118, -480], r: 19, dark: 0x5f6b7a, light: 0xd8e5f2 },
            { pos: [-240, -112, -470], r: 13.0, dark: 0x6b5c4d, light: 0xcab99c },
          ]
        : [
            { pos: [175, 118, -420], r: 15.5, dark: 0x585b63, light: 0xc9ccd4 },
            { pos: [-215, 92, -480], r: 10.5, dark: 0x4c5f72, light: 0xbfe0f5 },
          ];
      for (let i = 0; i < Math.min(profile.naturalMoonCount, moonPresets.length); i++) {
        const mp = moonPresets[i];
        const mMesh = this.createProceduralMoonMesh(mp.r, sunDir, mp.dark, mp.light, 2.3 + i * 4.7 + rng() * 5.0);
        mMesh.position.set(mp.pos[0], mp.pos[1], mp.pos[2]);
        this.companionGroup.add(mMesh);
        this.extraMoons.push({
          mesh: mMesh,
          baseX: mp.pos[0],
          baseY: mp.pos[1],
          ampX: 11 + i * 5,
          ampY: 5 + i * 2.5,
          speed: 0.045 + i * 0.025,
          phase: rng() * Math.PI * 2,
        });
      }
    }

    // 2. 主恒星双层日冕耀斑（严格随公转轨道远近缩放：内轨炽盛巨日 → 宜居带明阳 → 外轨深空冷冽远星！）
    const [sunX, sunY, sunZ] = profile.sunSkyPos;
    const starHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.dotTex,
      color: sys.starColorHex,
      transparent: true,
      opacity: Math.max(0.45, 0.86 - profile.orbitDepth * 0.25),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    starHalo.position.set(sunX, sunY, sunZ);
    starHalo.scale.set(profile.sunSpriteScale, profile.sunSpriteScale, 1);
    this.companionGroup.add(starHalo);

    const starCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.dotTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    starCore.position.set(sunX, sunY, sunZ + 2);
    const coreSz = Math.max(18, profile.sunSpriteScale * 0.34);
    starCore.scale.set(coreSz, coreSz, 1);
    this.companionGroup.add(starCore);

    // 3. 远景同星系兄弟天体（按当前行星与兄弟行星的真实公转相位差与轨距错落排布，绝不固定同一坐标！）
    if (activePlanet?.hasRing) return;
    const siblings = sys.planets.filter((p) => p.id !== activePlanet?.id).slice(0, 3);
    const sunOnRight = sunX > 0;
    const skySlots: Array<[number, number, number]> = sunOnRight
      ? [
          [-260 - rng() * 90, 96 + rng() * 35, -960],
          [-45 + rng() * 90, 128 + rng() * 28, -1080],
          [135 + rng() * 75, 72 + rng() * 30, -1020],
        ]
      : [
          [-140 - rng() * 90, 118 + rng() * 32, -980],
          [115 + rng() * 110, 94 + rng() * 36, -1050],
          [285 + rng() * 75, 134 + rng() * 26, -1120],
        ];
    siblings.forEach((sib, idx) => {
      const [sx, sy, sz] = skySlots[idx % skySlots.length];
      // 距离越近的兄弟行星视角稍大，远轨伴星更小更深邃
      const orbitDiff = Math.abs((sib.orbitIndex || 1) - (activePlanet?.orbitIndex || 1));
      const distScale = Math.max(0.62, 1.15 - orbitDiff * 0.14);
      const rad = (6.8 + sib.size * 4.8) * distScale;
      const g = new THREE.Group();
      g.position.set(sx, sy, sz);
      const cMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(sib.colorHex) },
          uSunDir: { value: sunDir.clone() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform vec3 uSunDir;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec3 N = normalize(vN);
            vec3 L = normalize(uSunDir);
            vec3 V = normalize(vV);
            float ndl = max(dot(N, L), 0.0);
            float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.4) * smoothstep(-0.2, 0.4, dot(N, L));
            vec3 col = uColor * (0.02 + 1.05 * pow(ndl, 0.9)) + mix(uColor, vec3(1.0), 0.4) * rim * 0.55;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      g.add(new THREE.Mesh(new THREE.SphereGeometry(rad, 28, 20), cMat));
      if (sib.hasRing) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(rad * 1.45, rad * 2.45, 48).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color: 0xf3dca8,
            transparent: true,
            opacity: 0.46,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        ring.rotation.set(0.45, 0.2, -0.28);
        g.add(ring);
      }
      this.companionGroup.add(g);
    });
  }

  public syncSystem(sys: StarSystemV2, stationedFleets: StrategicFleetV2[] = [], activePlanetId?: string): void {
    const prevSysId = this.currentSystem?.id ?? -1;
    const prevPlanetId = this.currentPlanetId;
    this.currentSystem = sys;
    this.currentFleets = stationedFleets;
    const activePlanet = sys.planets.find((p) => p.id === (activePlanetId || sys.primaryPlanetId)) ?? sys.planets[0] ?? null;
    const resolvedPlanetId = activePlanet?.id ?? '';
    const activeLandmark = activePlanet?.landmark;
    const switchedBody = (prevSysId !== -1 && prevSysId !== sys.id) || (prevPlanetId !== '' && prevPlanetId !== resolvedPlanetId);
    if (switchedBody) {
      superweaponAudio.stopAll(0.14);
      this.fortressBarrage.reset();
      this.battleChoreo.reset();
      this.yangIceRig?.reset();
      this.choreoHitPoints.length = 0;
      this.camYaw = 0;
      this.camPitch = 0.05;
    }
    this.currentPlanetId = resolvedPlanetId;

    const profile = resolvePlanetSpaceProfile(sys, activePlanet);
    this.activeProfile = profile;

    // 同步深空星穹旋转与银河星云氛围：切换行星时整个宇宙背景方位、星云色温与恒星光照真实同步切换！
    this.starBackdropGroup.rotation.set(profile.skyRot[0], profile.skyRot[1], profile.skyRot[2]);
    this.skyNebulaMat.uniforms.uTintA.value.setHex(profile.nebulaTintA);
    this.skyNebulaMat.uniforms.uTintB.value.setHex(profile.nebulaTintB);
    this.skyNebulaMat.uniforms.uIntensity.value = (activeLandmark === 'iserlohn' || activeLandmark === 'geiersburg') ? 0.05 : profile.nebulaIntensity;
    this.skyNebulaMat.uniforms.uSeed.value = (sys.id * 1.13 + (activePlanet?.orbitIndex ?? 1) * 2.71) % 23.0;
    this.ambientLight.intensity = profile.ambientIntensity + 0.14;
    this.rimLight.intensity = this.isGeiersburgSystem ? 0.35 : 0.92;
    this.rimLight.color.setHex(
      profile.role === 'mining_industrial' ? 0xfdba74
        : profile.role === 'fezzan_hub' ? 0x34d399
        : profile.role === 'odin_capital' || profile.role === 'military_shipyard' ? 0xfde68a
        : 0x93c5fd,
    );

    const arch = this.resolveArchetypeForPlanet(sys, activePlanet);
    const isArtificial = arch === 3.0 || arch === 4.0;
    const isAirlessOrGas = arch === 7.0 || arch === 8.0 || arch === 9.0 || arch === 11.0 || arch === 12.0;
    const isUninhabited = activePlanet ? !activePlanet.habitable : false;

    this.isMonolithMode = activeLandmark === 'iserlohn';
    if (this.isMonolithMode) {
      this.ensureIserlohnCube();
      this.ensureThorRig();
    }
    this.thorAnchor.visible = this.isMonolithMode;

    const nextIsGeiersburg = activeLandmark === 'geiersburg';
    if (nextIsGeiersburg) {
      this.ensureGeiersburgRig();
    }
    if (this.isGeiersburgSystem !== nextIsGeiersburg) {
      this.isGeiersburgSystem = nextIsGeiersburg;
      if (!nextIsGeiersburg) {
        this.geiersburgRig?.setInspectMode('none');
        this.geiersburgRig?.reset();
        this.geiersburgInspectBlend = 0;
        this.geierLastPhase = 'idle';
      } else {
        this.camYaw = 0;
        this.camPitch = 0;
      }
    }
    this.geiersburgAnchor.visible = this.isGeiersburgSystem;
    this.planetMesh.visible = !this.isGeiersburgSystem;
    this.sunLight.color.setHex(sys.starColorHex);
    this.sunLight.intensity = this.isGeiersburgSystem ? 0.65 : (2.1 * profile.sunLightMult);
    this.geierKeyLight.intensity = this.isGeiersburgSystem ? 1.35 : 0.0;
    this.geierFillLight.intensity = this.isGeiersburgSystem ? 0.62 : 0.0;

    // 按当前行星公转方位重算晨昏线光照方向（让恒星在天空的位置与行星受光面严丝合缝！）
    this.setLightingMode(this.lightingMode);

    const nextIsArtemis = activeLandmark === 'artemis_necklace';
    if (nextIsArtemis) {
      this.ensureArtemisRig();
      this.ensureYangIceRig();
    }
    if (this.isArtemisSystem !== nextIsArtemis) {
      this.isArtemisSystem = nextIsArtemis;
      if (!nextIsArtemis) {
        this.artemisRig?.setInspectMode(false);
        this.artemisRig?.reset();
        this.yangIceRig?.reset();
        this.artemisInspectBlend = 0;
      }
    }
    this.artemisAnchor.visible = this.isArtemisSystem;

    // 环状巨星（土星等）稍微拉远一点让完整卡西尼巨环入画，要塞保持宏伟巨球构图，其余行星保持经典地平线低轨构图！
    const isRingedHero = Boolean(activePlanet?.hasRing) && !isArtificial;
    if (this.isMonolithMode) {
      this.planetGroup.position.set(16, -16, 0);
      this.baseCamPos.set(-34, -16, 815);
      this.baseCamLook.set(-34, -16, 0);
    } else if (this.isGeiersburgSystem) {
      this.planetGroup.position.set(10, -32, 0);
      this.baseCamPos.set(-16, -24, 685);
      this.baseCamLook.set(-16, -24, 0);
      this.thorRig?.reset();
    } else if (isRingedHero) {
      this.planetGroup.position.set(-38, -28, 0);
      this.baseCamPos.set(-38, 195, 760);
      this.baseCamLook.set(-38, -24, 0);
      this.thorRig?.reset();
    } else {
      this.planetGroup.position.set(0, -106, 0);
      this.baseCamPos.set(0, 174, 248);
      this.baseCamLook.set(0, 90, 0);
      this.thorRig?.reset();
    }
    this.thorAnchor.position.copy(this.planetGroup.position);
    this.artemisAnchor.position.copy(this.planetGroup.position);
    this.geiersburgAnchor.position.copy(this.planetGroup.position);
    if ((!this.isArtemisSystem || !this.artemisRig?.isInspectMode()) && (!this.isGeiersburgSystem || this.geiersburgInspectBlend < 0.02)) {
      this.camera.position.copy(this.baseCamPos);
      this.camera.lookAt(this.baseCamLook);
    }
    this.atmoMat.uniforms.uPlanetCenter.value.copy(this.planetGroup.position);
    this.planetaryRingMat.uniforms.uPlanetCenter.value.copy(this.planetGroup.position);

    const isEarth = activeLandmark === 'earth';
    const planetSeed = (sys.id * 1.73 + (activePlanet?.orbitIndex ?? 1) * 3.17) % 19.3 + 0.5;
    this.surfaceUniforms.uSeed.value = planetSeed;
    this.surfaceUniforms.uProsperity.value = isEarth || isUninhabited ? 0.0 : profile.localProsperity;
    this.surfaceUniforms.uSecurity.value = Math.max(0, Math.min(1, sys.security / 100));
    this.surfaceUniforms.uArchetype.value = arch;
    this.planetMesh.material = this.ensureSurfaceMaterial(this.surfaceKindForArchetype(arch));
    this.cloudMat.uniforms.uSeed.value = (planetSeed * 1.41) % 17.0;
    this.cloudMat.uniforms.uCloudTint.value.setHex(isEarth ? 0xd9c28a : 0xf5f9ff);
    this.cloudMat.uniforms.uCloudOpacity.value = isEarth ? 0.36 : 1.0;
    this.cloudMesh.visible = !isArtificial && !isAirlessOrGas && arch !== 10.0;
    // 人造要塞与无大气岩星（水星）绝不套大气壳！穿梭光流按单颗行星职能严格开启与着色！
    this.atmoMesh.visible = !isArtificial && arch !== 11.0;
    this.shuttlePoints.visible = !isArtificial && !isUninhabited && !isEarth && profile.shuttleRatio > 0.02;
    (this.shuttlePoints.material as THREE.PointsMaterial).color.setHex(profile.shuttleColorHex);

    const atmoHex = isEarth ? 0xd4a958
      : arch === 2.0 ? 0x26b888
      : arch === 5.0 || arch === 10.0 ? 0xe06824
      : arch === 7.0 || arch === 8.0 || arch === 9.0 ? 0xe6b566
      : arch === 12.0 ? 0x38c2f0
      : arch === 1.0 ? 0x2ca8f0
      : 0x3b86eb;
    this.atmoMat.uniforms.uAtmoColor.value.setHex(atmoHex);

    this.planetaryRingMesh.visible = !isArtificial && (Boolean(activePlanet?.hasRing) || (!activePlanet && !sys.landmark && sys.id % 7 === 0));
    if (this.planetaryRingMesh.visible) {
      this.planetaryRingMat.uniforms.uRingTint.value.setHex(activePlanet?.colorHex ?? 0xe8d0a0);
    }

    const compKey = `${sys.id}:${resolvedPlanetId}:${profile.role}`;
    if (compKey !== this.builtCompanionKey) {
      this.builtCompanionKey = compKey;
      this.rebuildSystemCompanions(sys, activePlanet, profile);
    }

    const ecoTier = sys.economy >= 85 ? 4 : (sys.economy >= 60 ? 3 : (sys.economy >= 30 ? 2 : 1));
    const infraKey = `${sys.id}:${resolvedPlanetId}:${profile.role}:${ecoTier}:${Math.floor(sys.industry / 25)}:${Math.floor(sys.defense / 25)}`;
    if (infraKey !== this.builtInfraKey && this.assetsLoaded) {
      this.builtInfraKey = infraKey;
      this.rebuildOrbitalInfrastructure(sys, activePlanet, profile);
    }

    const patrolKey = `${sys.id}:${resolvedPlanetId}:${profile.role}:${sys.owner}:${ecoTier}:${stationedFleets.map((f) => f.id).join(',')}`;
    if (patrolKey !== this.builtPatrolKey) {
      this.builtPatrolKey = patrolKey;
      this.rebuildPatrolFleet(sys, stationedFleets, activePlanet, profile);
    }
  }

  private rebuildOrbitalInfrastructure(
    sys: StarSystemV2,
    activePlanet?: PlanetBodyV2 | null,
    profileOverride?: PlanetSpaceProfile,
  ): void {
    while (this.orbitalGroup.children.length > 0) this.orbitalGroup.remove(this.orbitalGroup.children[0]);
    while (this.artemisRingGroup.children.length > 0) this.artemisRingGroup.remove(this.artemisRingGroup.children[0]);

    const profile = profileOverride ?? this.activeProfile ?? resolvePlanetSpaceProfile(sys, activePlanet ?? null);
    const rng = makeSeededRng(profile.seedInt ^ 0x3a91c5);

    const placeOnOrbit = (
      parent: THREE.Group,
      obj: THREE.Object3D,
      alt: number,
      theta: number,
      phi: number,
      scale: number,
      spinZ = 0,
    ) => {
      const r = PLANET_RADIUS + alt;
      obj.position.set(
        r * Math.sin(phi) * Math.sin(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.cos(theta),
      );
      obj.lookAt(0, 0, 0);
      if (spinZ !== 0) obj.rotateZ(spinZ);
      parent.add(obj);
      obj.scale.setScalar(scale);
    };

    if (profile.role === 'iserlohn' || profile.role === 'geiersburg' || profile.role === 'earth_ruin') {
      return;
    }

    if (profile.role === 'fezzan_hub') {
      if (this.stationProto) {
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 16, -0.26, 0.34, 3.25, 0.3);
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 22, 0.34, 0.27, 2.85, -0.4);
      }
      return;
    }

    // 1. 轨道环形枢纽（按行星职能与独立随机种子差异化排布，绝不复刻上一颗星球的坐标！）
    if (this.stationProto && profile.stationCount > 0) {
      if (profile.role === 'odin_capital') {
        // 奥丁帝都：宏伟皇家双环星港左右分列高轨，庄严开阔无工业龙门杂物！
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 20, -0.36, 0.28, 2.65, 0.15);
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 24, 0.38, 0.25, 2.35, -0.25);
      } else if (profile.role === 'artemis_capital') {
        // 海尼森同盟首都：两座高轨市政环港避开女神首饰卫星主环
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 26, -0.44, 0.24, 2.25, 0.2);
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 29, 0.42, 0.22, 2.05, -0.2);
      } else if (profile.role === 'garden_colony') {
        // 贵族花园 / 农业殖民星：单座优雅轻型民用环站悬于偏左/偏右清朗高轨
        const th = (profile.sunSkyPos[0] > 0 ? -0.34 : 0.34) + (rng() - 0.5) * 0.12;
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 18 + rng() * 5, th, 0.30, 1.95, rng() * 0.6);
      } else if (profile.role === 'military_shipyard') {
        // 重工业军港星：1 座总指挥星港位居左前高轨，其余空间全部留给成排巨型干船坞龙门集群！
        placeOnOrbit(this.orbitalGroup, this.stationProto.clone(), 23, -0.46, 0.26, 2.35, 0.25);
      } else {
        for (let i = 0; i < profile.stationCount; i++) {
          const baseTh = profile.stationCount === 1
            ? (rng() < 0.5 ? -0.26 : 0.28)
            : (-0.38 + (i / Math.max(1, profile.stationCount - 1)) * 0.76);
          placeOnOrbit(
            this.orbitalGroup,
            this.stationProto.clone(),
            14 + i * 5.5 + rng() * 3,
            baseTh + (rng() - 0.5) * 0.12,
            0.25 + rng() * 0.11,
            1.85 + rng() * 0.45,
            rng() * 0.8,
          );
        }
      }
    }

    // 2. 轨道干船坞龙门架（军港/重工业/矿业星专属成排震撼呈现；帝都与花园行星 0 堆砌！）
    if (this.shipyardProto && profile.shipyardCount > 0) {
      if (profile.role === 'military_shipyard') {
        // 成排编列的大型星际造船干船坞阵列（一眼区分军港星与首都星！）
        const portSlots = [
          { alt: 13, th: -0.14, ph: 0.33, sc: 2.35 },
          { alt: 15.5, th: 0.08, ph: 0.31, sc: 2.45 },
          { alt: 18, th: 0.30, ph: 0.29, sc: 2.25 },
          { alt: 12, th: 0.48, ph: 0.35, sc: 2.05 },
        ];
        for (let i = 0; i < Math.min(profile.shipyardCount, portSlots.length); i++) {
          const s = portSlots[i];
          placeOnOrbit(this.orbitalGroup, this.shipyardProto.clone(), s.alt, s.th, s.ph, s.sc, 0.18 * i);
        }
      } else {
        for (let i = 0; i < profile.shipyardCount; i++) {
          const th = -0.35 + i * 0.42 + (rng() - 0.5) * 0.18;
          placeOnOrbit(
            this.orbitalGroup,
            this.shipyardProto.clone(),
            12.5 + i * 4.2 + rng() * 2.5,
            th,
            0.30 + rng() * 0.10,
            1.85 + rng() * 0.35,
            rng() * 0.6,
          );
        }
      }
    }

    // 3. 轨道防卫/自动信标卫星（无人外轨气态/岩星仅放 1 颗极远孤寂采集信标，绝不成环堆满！）
    if (this.satProto && profile.satCount > 0) {
      if (profile.role === 'outer_gas_giant' || profile.role === 'outer_barren') {
        const th = profile.sunSkyPos[0] > 0 ? -0.62 : 0.62;
        placeOnOrbit(this.orbitalGroup, this.satProto.clone(), 42, th, 0.56, 1.35, 0.4);
      } else {
        const phaseOff = rng() * Math.PI * 2;
        const altBase = profile.role === 'sub_fortress' ? 14 : (profile.role === 'garden_colony' ? 18 : 11.5);
        const phiBase = profile.role === 'sub_fortress' ? 0.31 : (0.33 + rng() * 0.07);
        for (let i = 0; i < profile.satCount; i++) {
          const th = phaseOff + (i / profile.satCount) * Math.PI * 2;
          placeOnOrbit(
            this.orbitalGroup,
            this.satProto.clone(),
            altBase + (i % 2) * 2.4,
            th,
            phiBase,
            profile.role === 'garden_colony' ? 1.25 : 1.45,
          );
        }
      }
    }
  }

  /** 在星球/要塞低轨按行星自身职能部署差异化真实 3D 舰船 GLB 编队（军港主力云集 / 帝都仪仗护卫 / 花园静谧轻巡 / 无人巨星绝不乱刷舰队！） */
  private rebuildPatrolFleet(
    sys: StarSystemV2,
    stationedFleets: StrategicFleetV2[],
    activePlanet?: PlanetBodyV2 | null,
    profileOverride?: PlanetSpaceProfile,
  ): void {
    for (const p of this.patrolShips) {
      this.patrolGroup.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mat.dispose();
    }
    this.patrolShips = [];

    const profile = profileOverride ?? this.activeProfile ?? resolvePlanetSpaceProfile(sys, activePlanet ?? null);
    const rng = makeSeededRng(profile.seedInt ^ 0x7f4a21);

    const addPatrolShip = (opts: {
      files: string[];
      baseHex: number;
      trimHex: number;
      rimHex: number;
      alt: number;
      phi: number;
      theta: number;
      speed: number;
      scale: number;
      isFlagship?: boolean;
    }) => {
      const reg = acquireShipModelByFiles(opts.files);
      const geo = (reg && reg.status === 'ready' && reg.geo)
        ? normalizeUnitShipGeo(reg.geo)
        : new THREE.BufferGeometry();
      const mat = createOrbitalShipMaterial(opts.baseHex, opts.trimHex, opts.rimHex, Boolean(opts.isFlagship));
      mat.uniforms.uSunDir.value.copy(this.surfaceUniforms.uSunDir.value);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(opts.scale);
      mesh.renderOrder = opts.isFlagship ? 6 : 5;
      this.patrolGroup.add(mesh);
      this.patrolShips.push({
        mesh, mat, reg,
        loadedVersion: reg && reg.status === 'ready' ? reg.version : -1,
        alt: opts.alt, phi: opts.phi, theta: opts.theta, speed: opts.speed, scale: opts.scale,
      });
    };

    // 荒废地球仅当真有战略舰队进驻太阳系时才派驻巡航；无人外轨岩星/太阳系气态巨星永不刷战舰！
    if (profile.role === 'earth_ruin' && !stationedFleets.length) {
      return;
    }
    if (profile.role === 'outer_barren') {
      return;
    }

    // 费沙专属：密集往来的翡翠琥珀双阵营商船货轮 GLB
    if (profile.role === 'fezzan_hub') {
      for (let i = 0; i < profile.merchantCount; i++) {
        addPatrolShip({
          files: i % 2 === 0 ? ['hd_fpa_cargo.glb', 'alliance_supply.glb'] : ['hd_imp_transport.glb', 'empire_supply.glb'],
          baseHex: 0x10b981,
          trimHex: 0x34d399,
          rimHex: 0xfde68a,
          alt: 10 + (i % 3) * 4.2,
          phi: 0.27 + (i % 4) * 0.085,
          theta: -0.72 + i * 0.24,
          speed: (0.038 + (i % 3) * 0.014) * (i % 2 === 0 ? 1 : -1),
          scale: 7.0 + (i % 2) * 1.8,
        });
      }
      return;
    }

    const isEmpire = sys.owner === 'empire' || (stationedFleets[0]?.faction === 'empire');
    const baseHex = isEmpire ? 0xc28b2c : 0x0284c7;
    const trimHex = isEmpire ? 0xd9a036 : 0x0ea5e9;
    const rimHex = isEmpire ? 0xfde047 : 0x7dd3fc;

    // 无人外轨气态/光环巨星：绝不塞满驻军大舰队，至多 1 艘孤独氦-3 补给采集舰在远轨穿梭！
    if (profile.role === 'outer_gas_giant') {
      if (profile.merchantCount > 0) {
        addPatrolShip({
          files: isEmpire ? ['hd_imp_transport.glb', 'empire_supply.glb'] : ['hd_fpa_cargo.glb', 'alliance_supply.glb'],
          baseHex: isEmpire ? 0xd4a34a : 0x38bdf8,
          trimHex: 0xfde68a,
          rimHex: 0xfef3c7,
          alt: 24,
          phi: 0.34,
          theta: -0.25 + rng() * 0.5,
          speed: 0.022,
          scale: 6.4,
        });
      }
      return;
    }

    const isIserlohn = profile.role === 'iserlohn';
    const isGeier = profile.role === 'geiersburg';
    const isFullFort = isIserlohn || isGeier;

    // 1. 驻军专属旗舰 GLB（仅在要塞 / 首都 / 重工业军港 / 星系唯一主星出现；花园农林星不堆叠元帅旗舰！）
    if ((profile.showFlagships || (profile.role === 'earth_ruin' && stationedFleets.length > 0)) && stationedFleets.length > 0) {
      const capFlag = Math.max(1, profile.maxFlagships);
      const fleetSlice = profile.role === 'military_shipyard' && stationedFleets.length > 2
        ? stationedFleets.slice(1, 1 + capFlag) // 军港星优先展示第 2~3 支舰队旗舰，与首都奥丁错开辨识度！
        : stationedFleets.slice(0, capFlag);
      const baseFlagTh = profile.role === 'military_shipyard' ? -0.42 : (profile.role === 'odin_capital' ? -0.18 : -0.28);
      fleetSlice.forEach((fl, idx) => {
        const flagFiles = resolveFlagshipModelFiles(fl.admiral.flagshipName, fl.faction, fl.admiral.flagshipModelFile).files;
        const fEmp = fl.faction === 'empire';
        addPatrolShip({
          files: flagFiles,
          baseHex: fEmp ? 0xd9a036 : 0x0ea5e9,
          trimHex: fEmp ? 0xfef08a : 0xbae6fd,
          rimHex: fEmp ? 0xfef08a : 0xbae6fd,
          alt: isIserlohn ? (26 + idx * 14) : (profile.role === 'odin_capital' ? (17 + idx * 5.2) : (13.5 + idx * 4.2)),
          phi: isIserlohn ? (1.28 + idx * 0.36) : (0.31 + idx * 0.09 + rng() * 0.04),
          theta: isIserlohn ? (-0.42 + idx * 0.85) : (baseFlagTh + idx * 0.48),
          speed: (isIserlohn ? 0.028 : 0.032) * (profile.role === 'military_shipyard' ? -1 : 1),
          scale: isIserlohn ? 14.5 : (profile.role === 'odin_capital' ? 12.6 : 11.4),
          isFlagship: true,
        });
      });
    }

    // 2. 差异化舰种编队护航（军港重战列+高速战舰云集；帝都仪仗战列；花园/极地仅轻巡+驱逐！）
    const bbFiles = isEmpire
      ? ['hd_imp_standard_battle.glb', 'empire_battleship.glb']
      : ['hd_fpa_battle_2.glb', 'alliance_battleship.glb'];
    const fbFiles = isEmpire
      ? ['empire_fast_battleship.glb', 'hd_imp_battle_1.glb']
      : ['hd_fpa_battle_3.glb', 'alliance_battleship.glb'];
    const crFiles = isEmpire
      ? ['hd_imp_cruiser.glb', 'empire_cruiser.glb']
      : ['hd_fpa_cruiser.glb', 'alliance_cruiser.glb'];
    const ddFiles = isEmpire
      ? ['hd_imp_destroyer.glb', 'empire_destroyer.glb']
      : ['hd_fpa_destroyer.glb', 'alliance_destroyer.glb'];

    const escortBaseTh = -0.64 + (rng() - 0.5) * 0.28;
    const escortDir = profile.role === 'garden_colony' || profile.role === 'military_shipyard' ? -1 : 1;
    for (let i = 0; i < profile.escortCount; i++) {
      let shipFiles = crFiles;
      let sc = 6.2;
      if (profile.escortStyle === 'heavy') {
        shipFiles = i % 3 === 0 ? bbFiles : (i % 3 === 1 ? fbFiles : crFiles);
        sc = isGeier ? (i % 2 === 0 ? 15.5 : 12.0) : (isIserlohn ? (i % 2 === 0 ? 9.2 : 7.0) : (i % 3 === 2 ? 6.4 : 8.2));
      } else if (profile.escortStyle === 'guard') {
        shipFiles = i % 2 === 0 ? bbFiles : fbFiles;
        sc = i % 2 === 0 ? 7.8 : 6.8;
      } else {
        // light patrol (花园 / 矿业 / 极地)：清秀轻快的巡洋舰与驱逐舰，完全区别于重装主力舰队！
        shipFiles = i % 2 === 0 ? crFiles : ddFiles;
        sc = i % 2 === 0 ? 6.0 : 4.8;
      }
      addPatrolShip({
        files: shipFiles,
        baseHex,
        trimHex,
        rimHex,
        alt: isGeier ? (26 + (i % 3) * 14) : (isIserlohn ? (20 + (i % 3) * 12) : (10.5 + (i % 3) * 3.8 + rng() * 1.5)),
        phi: isFullFort ? (0.78 + (i % 4) * 0.30) : (0.26 + (i % 4) * 0.08 + rng() * 0.03),
        theta: isFullFort ? (-1.0 + i * 0.52) : (escortBaseTh + i * (1.28 / Math.max(1, profile.escortCount))),
        speed: ((isFullFort ? 0.024 : 0.030) + (i % 3) * 0.009) * escortDir,
        scale: sc,
      });
    }

    // 3. 商船与星际补给货轮（按单颗行星职能投放，航向与高度错开！）
    for (let m = 0; m < profile.merchantCount; m++) {
      const reverse = (m + (profile.seedInt & 1)) % 2 === 1;
      addPatrolShip({
        files: m % 2 === 0 ? ['hd_fpa_cargo.glb', 'alliance_supply.glb'] : ['hd_imp_transport.glb', 'empire_supply.glb'],
        baseHex: isEmpire ? 0xe5b85b : 0x38bdf8,
        trimHex: 0xfde68a,
        rimHex: 0xfef3c7,
        alt: 13.0 + (m % 3) * 4.4 + rng() * 2.0,
        phi: 0.23 + (m % 4) * 0.075 + rng() * 0.03,
        theta: -0.76 + m * (1.52 / Math.max(1, profile.merchantCount)) + (rng() - 0.5) * 0.14,
        speed: (0.024 + (m % 3) * 0.008) * (reverse ? -1 : 1),
        scale: profile.role === 'mining_industrial' ? 6.4 : (5.0 + (m % 2) * 1.1),
      });
    }
  }

  /** 严格按星系当前归属与银英正史确定来袭进攻方阵营（严禁帝国/同盟战舰错乱！） */
  private resolveAttackerFaction(landmark: 'iserlohn' | 'geiersburg' | 'artemis_necklace'): V2Faction {
    const owner = this.currentSystem?.owner;
    if (landmark === 'artemis_necklace') {
      // 海尼森默认同盟首都 → 银河帝国远征舰队来袭！（仅当帝国已攻陷海尼森时才反转为同盟反攻）
      return owner === 'empire' ? 'alliance' : 'empire';
    }
    if (landmark === 'geiersburg') {
      // 秃鹰之城默认帝国要塞 → 自由行星同盟舰队来袭！（仅当同盟占领时反转为帝国）
      return owner === 'alliance' ? 'empire' : 'alliance';
    }
    // 伊谢尔伦回廊要塞：动态按当前驻防归属，帝国守卫→同盟进攻，同盟守卫→帝国进攻！
    return owner === 'alliance' ? 'empire' : 'alliance';
  }

  private recordChoreoFortressHit(worldDir: THREE.Vector3, strength: number, triggerGeierShield = false): void {
    this.choreoHitPoints.push({
      dirX: worldDir.x,
      dirY: worldDir.y,
      dirZ: worldDir.z,
      hitAtSec: this.elapsed,
      strength,
    });
    if (this.choreoHitPoints.length > 8) this.choreoHitPoints.shift();
    if (triggerGeierShield && this.isGeiersburgSystem && this.geiersburgRig) {
      const invQ = this.geiersburgAnchor.quaternion.clone().invert();
      const localDir = worldDir.clone().applyQuaternion(invQ).normalize();
      this.geiersburgRig.triggerArmorShield(localDir, 0.26);
    }
  }

  /** 仅限秃鹰之城：启动 20.0 秒「敌方大舰队逼近炮击 → 秃鹰之钩 740MW 超X光贯阵轰穿大洞」完整动画演出 + 音效！ */
  public triggerGeiersburgCannon(): boolean {
    if (!this.isGeiersburgSystem || !this.geiersburgRig) return false;
    const ok = this.geiersburgRig.triggerCannon();
    if (ok) {
      superweaponAudio.playGeierklaueSequence();
      this.choreoHitPoints.length = 0;
      const attackerFaction = this.resolveAttackerFaction('geiersburg');
      // 预计算秃鹰之城发射姿态 (-0.42, -1.48, 0) 下的主炮世界射向，令敌军大舰队正面列阵对准炮口！
      const fireEuler = new THREE.Euler(-0.42, -1.48, 0, 'XYZ');
      const localCannon = new THREE.Vector3(
        Math.sin(THREE.MathUtils.degToRad(21.0)) * Math.cos(THREE.MathUtils.degToRad(-27.5)),
        Math.sin(THREE.MathUtils.degToRad(-27.5)),
        Math.cos(THREE.MathUtils.degToRad(21.0)) * Math.cos(THREE.MathUtils.degToRad(-27.5)),
      ).normalize();
      const beamDir = localCannon.applyEuler(fireEuler).normalize();
      this.battleChoreo.startFortressHoleDemo({
        attackerFaction,
        fortCenter: this.planetGroup.position,
        fortRadius: GEIERSBURG_RADIUS,
        beamDir,
        formationDist: 475,
        holeRadius: 112,
        fireStartSec: 12.6,
        fireEndSec: 17.6,
        totalDuration: 20.0,
        onFortressImpact: (dir, _pos, strength) => this.recordChoreoFortressHit(dir, strength, true),
      });
    }
    return ok;
  }

  /** 切换秃鹰之城特写检视模式（'cannon' 右下主炮 / 'capsule' 北极胶囊舱与泊港井 / 'meridian' 侧视跨极主脊 / 'none' 英雄全景） */
  public toggleGeiersburgInspect(target: 'cannon' | 'capsule' | 'meridian' = 'cannon'): GeiersburgInspectMode {
    if (!this.isGeiersburgSystem || !this.geiersburgRig) return 'none';
    const next = this.geiersburgRig.toggleInspectMode(target);
    this.camYaw = 0;
    this.camPitch = 0;
    return next;
  }

  public getGeiersburgStatus(): GeiersburgCannonStatus {
    return this.geiersburgStatus;
  }

  /** 仅限伊谢尔伦要塞 & 秃鹰之城：启动 7.5 秒「敌火齐射模拟受击」演示（液态金属波纹 + 秃鹰之城共形贴面六角护盾！） */
  public triggerFortressHitDemo(): boolean {
    if (!this.isMonolithMode && !this.isGeiersburgSystem) return false;
    const mode = this.isGeiersburgSystem ? 'geiersburg' : 'iserlohn';
    const fortRadius = this.isGeiersburgSystem ? GEIERSBURG_RADIUS : PLANET_RADIUS;
    const camDir = this.camera.position.clone().sub(this.planetGroup.position).normalize();
    this.fortressBarrage.startDemo({
      mode,
      fortRadius,
      fortCenter: this.planetGroup.position,
      cameraDir: camDir,
      onImpact: mode === 'geiersburg'
        ? (worldDir) => {
          if (!this.geiersburgRig) return;
          const invQ = this.geiersburgAnchor.quaternion.clone().invert();
          const localDir = worldDir.clone().applyQuaternion(invQ).normalize();
          this.geiersburgRig.triggerArmorShield(localDir, 0.28);
        }
        : undefined,
    });
    return true;
  }

  public isFortressHitDemoActive(): boolean {
    return this.fortressBarrage.isActive();
  }

  /** 仅限伊谢尔伦要塞：触发完整 22.8 秒「敌军舰队炮击液态波纹 → 雷神之锤贯阵炸出大洞」电影级动画演出 + 全流程音效！ */
  public triggerThorHammer(): boolean {
    if (!this.isMonolithMode || !this.thorRig) return false;
    const ok = this.thorRig.trigger();
    if (ok) {
      superweaponAudio.playThorHammerSequence();
      this.choreoHitPoints.length = 0;
      const attackerFaction = this.resolveAttackerFaction('iserlohn');
      const beamDir = this.thorAimLocal.clone().applyEuler(this.thorAnchor.rotation).normalize();
      this.battleChoreo.startFortressHoleDemo({
        attackerFaction,
        fortCenter: this.planetGroup.position,
        fortRadius: PLANET_RADIUS,
        beamDir,
        formationDist: 515,
        holeRadius: 118,
        fireStartSec: 15.2,
        fireEndSec: 19.4,
        totalDuration: 22.8,
        onFortressImpact: (dir, _pos, strength) => this.recordChoreoFortressHit(dir, strength, false),
      });
    }
    return ok;
  }

  public getThorStatus(): ThorShowcaseStatus {
    return this.thorStatus;
  }

  /** 仅限海尼森/巴拉特：启动 22.8 秒「银河帝国舰队来袭 → 镜面护盾偏折 → 女神的首饰连续点杀击毁帝国战舰」完整演出 + 音效！ */
  public triggerArtemisDrill(): boolean {
    if (!this.isArtemisSystem || !this.artemisRig) return false;
    if (this.yangIceRig?.isActive()) return false;
    const ok = this.artemisRig.triggerDrill();
    if (ok) {
      superweaponAudio.playArtemisNecklaceSequence();
      const attackerFaction = this.resolveAttackerFaction('artemis_necklace');
      this.artemisRig.setIncomingFaction(attackerFaction);
      const satPositions = this.artemisRig.getAllSatelliteWorldPositions();
      const heroPos = new THREE.Vector3();
      const heroDir = new THREE.Vector3(0.93, 0.16, 0.32).normalize();
      this.artemisRig.getHeroSatelliteWorldPos(heroPos);
      this.artemisRig.getHeroAimWorldDir(heroDir);
      this.battleChoreo.startArtemisInterceptDemo({
        attackerFaction,
        planetCenter: this.planetGroup.position,
        satPositions,
        heroSatPos: heroPos,
        heroAimDir: heroDir,
        totalDuration: 22.8,
      });
    }
    return ok;
  }

  /** 仅限海尼森/巴拉特：启动 22.0 秒「杨威利奇策 · 12 块巨型宇宙推进冰块同步高速撞毁女神的首饰」四幕电影级演出！ */
  public triggerYangIceAssault(): boolean {
    if (!this.isArtemisSystem || !this.artemisRig) return false;
    const iceRig = this.ensureYangIceRig();
    if (iceRig.isActive()) return false;
    // 若常规迎击演习正在运行则先清场，确保四幕冰块突袭运镜纯净无干扰！
    this.artemisRig.setInspectMode(false);
    this.artemisRig.reset();
    this.battleChoreo.reset();
    const satPositions = this.artemisRig.getAllSatelliteWorldPositions();
    const ok = iceRig.trigger({ planetCenter: this.planetGroup.position, satPositions });
    if (ok) {
      superweaponAudio.playYangIceAssaultSequence();
    }
    return ok;
  }

  public getYangIceStatus(): YangIceAssaultStatus {
    return this.yangIceStatus;
  }

  /** 切换海尼森「女神的首饰」1 号卫星近景特写检视（1:1 欣赏三轴装甲炮环与虹膜发射口！） */
  public toggleArtemisInspect(): boolean {
    if (!this.isArtemisSystem || !this.artemisRig) return false;
    const next = !this.artemisRig.isInspectMode();
    this.artemisRig.setInspectMode(next);
    if (next) {
      this.camYaw = 0;
      this.camPitch = 0;
    }
    return next;
  }

  public getArtemisStatus(): ArtemisDrillStatus {
    return this.artemisStatus;
  }

  public render(dtSec: number): void {
    if (this.disposed) return;
    this.elapsed += dtSec;
    this.surfaceUniforms.uTime.value = this.elapsed;
    this.cloudMat.uniforms.uTime.value = this.elapsed;

    this.rotOffset += dtSec * 0.011;
    this.planetGroup.rotation.y = this.rotOffset + this.camYaw;
    this.planetGroup.rotation.x = this.camPitch;
    this.cloudMesh.rotation.y = this.elapsed * 0.007;
    if (this.moonMesh) {
      this.moonMesh.rotation.y = this.elapsed * 0.08;
      this.moonMesh.position.x = 138 + Math.sin(this.elapsed * 0.06) * 14;
      this.moonMesh.position.y = 120 + Math.cos(this.elapsed * 0.06) * 6;
    }
    for (const em of this.extraMoons) {
      em.mesh.rotation.y = this.elapsed * 0.06;
      em.mesh.position.x = em.baseX + Math.sin(this.elapsed * em.speed + em.phase) * em.ampX;
      em.mesh.position.y = em.baseY + Math.cos(this.elapsed * em.speed + em.phase) * em.ampY;
    }

    // 同步伊谢尔伦雷神之锤演出（炮塔浮升 → 环塔电弧 → 八臂螺旋风车 → 主炮齐射 → 冷却回收）
    this.thorAnchor.position.copy(this.planetGroup.position);
    this.thorAnchor.rotation.set(this.camPitch * 0.45, this.camYaw * 0.45, 0);
    this.thorStatus = (this.isMonolithMode && this.thorRig)
      ? this.thorRig.update(this.elapsed, dtSec, this.camera)
      : { active: false, phase: 'idle', label: '发射雷神之锤', progress: 0, dolly: 0, glow: 0, fireFlash: 0, shake: 0 };

    this.surfaceUniforms.uThorGlow.value = this.thorStatus.glow;
    const worldAim = this.thorAimLocal.clone().applyEuler(this.thorAnchor.rotation).normalize();
    this.surfaceUniforms.uThorDir.value.copy(worldAim);

    // 同步推进「来袭敌军大舰队 + 炮击受击波纹 + 贯阵大洞 / 女神首饰连续点杀」完整战地动画演出！
    if (this.battleChoreo.isActive()) {
      if (this.isMonolithMode) {
        this.battleChoreo.syncExternalAnchors({ fortCenter: this.planetGroup.position, beamDir: worldAim });
      } else if (this.isGeiersburgSystem && this.geiersburgRig) {
        // 保持同盟大舰队沿秃鹰之钩最终射界稳定推进，不随要塞初段转向而横移摆动！
        this.battleChoreo.syncExternalAnchors({ fortCenter: this.planetGroup.position });
      } else if (this.isArtemisSystem && this.artemisRig) {
        this.battleChoreo.syncExternalAnchors({
          fortCenter: this.planetGroup.position,
          satPositions: this.artemisRig.getAllSatelliteWorldPositions(),
        });
      }
      this.battleChoreo.update(dtSec);
    }

    // 清理过期的舰队演出受击波纹并合并独立演习波纹 → 共同驱动伊谢尔伦 / 秃鹰之城黑曜液态金属波纹荡漾！
    while (this.choreoHitPoints.length > 0 && this.elapsed - this.choreoHitPoints[0].hitAtSec > 3.2) {
      this.choreoHitPoints.shift();
    }
    const camToFort = this.barrageTmpDir.copy(this.camera.position).sub(this.planetGroup.position).normalize();
    this.fortressBarrage.update(this.elapsed, dtSec, camToFort);
    const barrageHits = this.fortressBarrage.getHitPoints();
    this.combinedHitPoints.length = 0;
    for (let i = 0; i < barrageHits.length; i++) this.combinedHitPoints.push(barrageHits[i]);
    for (let i = 0; i < this.choreoHitPoints.length; i++) this.combinedHitPoints.push(this.choreoHitPoints[i]);

    if (this.isMonolithMode) {
      this.barrageInvQuat.copy(this.planetGroup.quaternion).invert();
      this.barrageLocalHits.length = 0;
      for (let i = 0; i < this.combinedHitPoints.length; i++) {
        const h = this.combinedHitPoints[i];
        this.barrageTmpDir.set(h.dirX, h.dirY, h.dirZ).applyQuaternion(this.barrageInvQuat).normalize();
        this.barrageLocalHits.push({
          dirX: this.barrageTmpDir.x,
          dirY: this.barrageTmpDir.y,
          dirZ: this.barrageTmpDir.z,
          hitAtSec: h.hitAtSec,
          strength: h.strength,
        });
      }
      syncLiquidMetalRippleUniforms(this.surfaceUniforms, this.barrageLocalHits, this.elapsed);
    } else if (this.isGeiersburgSystem && this.geiersburgRig) {
      this.barrageInvQuat.copy(this.geiersburgAnchor.quaternion).invert();
      this.geiersburgRig.syncHitRipples(this.combinedHitPoints, this.elapsed, this.barrageInvQuat);
    }

    // 同步海尼森「女神的首饰」12 卫星防御环与迎击演习 + 杨威利冰块突袭演出
    this.artemisAnchor.position.copy(this.planetGroup.position);
    this.artemisAnchor.visible = this.isArtemisSystem;
    if (this.isArtemisSystem && this.artemisRig) {
      const yangOn = Boolean(this.yangIceRig?.isActive());
      this.artemisAnchor.rotation.set(
        (this.artemisRig.isInspectMode() || yangOn) ? 0 : this.camPitch * 0.35,
        (this.artemisRig.isInspectMode() || yangOn) ? 0 : this.camYaw * 0.35,
        0,
      );
      this.artemisStatus = this.artemisRig.update(this.elapsed, dtSec);
      const latestSats = this.artemisRig.getAllSatelliteWorldPositions();
      this.yangIceStatus = this.yangIceRig
        ? this.yangIceRig.update(this.elapsed, dtSec, latestSats)
        : {
          active: false, phase: 'idle', label: '杨威利奇策 · 冰块突袭', progress: 0, destroyedCount: 0,
          cameraPos: null, cameraLook: null, shake: 0, flashBoost: 0,
          satTargets: [], satDestroyed: [], satCounterFireIntensity: 0,
        };
      this.artemisRig.applyExternalAssaultState({
        active: this.yangIceStatus.active,
        satTargets: this.yangIceStatus.satTargets,
        satDestroyed: this.yangIceStatus.satDestroyed,
        counterFireIntensity: this.yangIceStatus.satCounterFireIntensity,
        elapsedSec: this.elapsed,
        dtSec,
      });
    } else {
      this.artemisStatus = { active: false, phase: 'idle', label: '女神的首饰 · 迎击演习', progress: 0, inspectMode: false };
      this.yangIceStatus = {
        active: false, phase: 'idle', label: '杨威利奇策 · 冰块突袭', progress: 0, destroyedCount: 0,
        cameraPos: null, cameraLook: null, shake: 0, flashBoost: 0,
        satTargets: [], satDestroyed: [], satCounterFireIntensity: 0,
      };
    }

    // 同步秃鹰之城 3D 实体要塞（经典老版 OVA 精工复刻）与「秃鹰之钩（100埃 740兆瓦超X光炮）」五段式电影演出
    this.geiersburgAnchor.position.copy(this.planetGroup.position);
    this.geiersburgAnchor.visible = this.isGeiersburgSystem;
    if (this.isGeiersburgSystem && this.geiersburgRig) {
      if (this.geiersburgStatus.active) {
        // 发射演出期间：将右下「秃鹰之钩」主炮平稳转向左侧辽阔深空（0 右侧抽屉遮挡，3/4 前左视角尽览炮膛光圈、电弧与 740MW 光柱！）
        const targetY = -1.48;
        const targetX = -0.42;
        this.geiersburgAnchor.rotation.y += (targetY - this.geiersburgAnchor.rotation.y) * Math.min(1, dtSec * 4.2);
        this.geiersburgAnchor.rotation.x += (targetX - this.geiersburgAnchor.rotation.x) * Math.min(1, dtSec * 4.2);
      } else if (this.geiersburgStatus.inspectMode === 'cannon') {
        // 主炮「秃鹰之钩」特写：转正右下深凹阶梯炮垒
        const targetY = -0.38 + this.camYaw * 0.72;
        const targetX = -0.34 + this.camPitch * 0.55;
        this.geiersburgAnchor.rotation.y += (targetY - this.geiersburgAnchor.rotation.y) * Math.min(1, dtSec * 3.8);
        this.geiersburgAnchor.rotation.x += (targetX - this.geiersburgAnchor.rotation.x) * Math.min(1, dtSec * 3.8);
      } else if (this.geiersburgStatus.inspectMode === 'capsule') {
        // 北极胶囊主舱 + 圆形泊港井 + 六节横肋圆盘反应炉微距（1:1 对标老版 OVA 图 4！）
        const targetY = 0.08 + this.camYaw * 0.72;
        const targetX = 0.50 + this.camPitch * 0.52;
        this.geiersburgAnchor.rotation.y += (targetY - this.geiersburgAnchor.rotation.y) * Math.min(1, dtSec * 3.8);
        this.geiersburgAnchor.rotation.x += (targetX - this.geiersburgAnchor.rotation.x) * Math.min(1, dtSec * 3.8);
      } else if (this.geiersburgStatus.inspectMode === 'meridian') {
        // 360° 纵贯跨极主脊背带 + 左中圆形泊港舱带 + 右下双管堡垒三拱窗（1:1 对标老版 OVA 图 5！）
        const targetY = 1.36 + this.camYaw * 0.85;
        const targetX = 0.04 + this.camPitch * 0.55;
        this.geiersburgAnchor.rotation.y += (targetY - this.geiersburgAnchor.rotation.y) * Math.min(1, dtSec * 3.8);
        this.geiersburgAnchor.rotation.x += (targetX - this.geiersburgAnchor.rotation.x) * Math.min(1, dtSec * 3.8);
      } else {
        // 默认进场即 1:1 呈现老版 OVA 图 1/2 经典英雄正面构图（完整展露北极菱形司令中枢、胶囊主舱、泊港井与六节反应炉，零顶部 UI 遮挡！）
        const idleY = Math.sin(this.elapsed * 0.10) * 0.07 + this.camYaw;
        const idleX = 0.16 + this.camPitch;
        this.geiersburgAnchor.rotation.y += (idleY - this.geiersburgAnchor.rotation.y) * Math.min(1, dtSec * 4.0);
        this.geiersburgAnchor.rotation.x += (idleX - this.geiersburgAnchor.rotation.x) * Math.min(1, dtSec * 4.0);
      }
      this.geiersburgStatus = this.geiersburgRig.update(this.elapsed, dtSec, this.camera);
    } else {
      this.geiersburgStatus = {
        active: false, phase: 'idle', label: '秃鹰之钩（超X光炮）待命', progress: 0, inspectMode: 'none', phaseLocalT: 0,
      };
    }

    // 在三大兵器 update 完成后统一叠加战果统计（确保伊谢尔伦 / 秃鹰之城 / 女神首饰的实时战果文案永不被覆盖！）
    if (this.battleChoreo.isActive()) {
      const st = this.battleChoreo.getStats();
      const atkCn = st.attackerFaction === 'empire' ? '帝国' : '同盟';
      if (this.isMonolithMode && this.thorStatus.active && st.killed > 0) {
        this.thorStatus = {
          ...this.thorStatus,
          label: `${this.thorStatus.label} · 蒸发${atkCn}舰 ${st.killed}/${st.total}`,
        };
      } else if (this.isGeiersburgSystem && this.geiersburgStatus.active && st.killed > 0) {
        this.geiersburgStatus = {
          ...this.geiersburgStatus,
          label: `${this.geiersburgStatus.label} · 蒸发${atkCn}舰 ${st.killed}/${st.total}`,
        };
      } else if (this.isArtemisSystem && this.artemisStatus.active && st.killed > 0) {
        this.artemisStatus = {
          ...this.artemisStatus,
          label: `5/6 · ⚡ 女神的首饰连射 · 击毁${atkCn}舰 ${st.killed}/${st.total}`,
        };
      }
    }

    // 电影级运镜：优先杨威利冰块突袭四幕运镜 → 秃鹰之城三幕分镜 → 海尼森 1 号卫星特写 → 伊谢尔伦主炮后撤运镜！
    this.renderer.toneMappingExposure = 1.04 + (this.yangIceStatus.active ? this.yangIceStatus.flashBoost * 0.72 : 0);

    const targetInspect = (this.isArtemisSystem && !this.yangIceStatus.active && this.artemisRig?.isInspectMode()) ? 1 : 0;
    this.artemisInspectBlend += (targetInspect - this.artemisInspectBlend) * Math.min(1, dtSec * 4.2);

    const geierNeedsCam = this.isGeiersburgSystem && (this.geiersburgStatus.active || this.geiersburgStatus.inspectMode !== 'none');
    const targetGeierInspect = geierNeedsCam ? 1 : 0;
    this.geiersburgInspectBlend += (targetGeierInspect - this.geiersburgInspectBlend) * Math.min(1, dtSec * 3.4);

    if (this.isArtemisSystem && this.yangIceStatus.active && this.yangIceStatus.cameraPos && this.yangIceStatus.cameraLook) {
      this.camera.position.copy(this.yangIceStatus.cameraPos);
      if (this.yangIceStatus.shake > 0.05) {
        const sh = this.yangIceStatus.shake;
        this.camera.position.x += (Math.random() - 0.5) * sh;
        this.camera.position.y += (Math.random() - 0.5) * sh;
        this.camera.position.z += (Math.random() - 0.5) * sh * 0.5;
      }
      this.camera.lookAt(this.yangIceStatus.cameraLook);
    } else if (this.isGeiersburgSystem && this.geiersburgRig && this.geiersburgInspectBlend > 0.01) {
      this.geiersburgRig.getCannonMuzzleWorldPos(this.geierMuzzlePos);
      this.geiersburgRig.getCannonWorldDir(this.geierMuzzleDir);
      this.geiersburgRig.getCapsuleWorldPos(this.geierCapsulePos);
      this.geiersburgRig.getCapsuleWorldDir(this.geierCapsuleDir);

      const fortCenter = this.geiersburgAnchor.position;
      const sideRight = new THREE.Vector3(0, 1, 0).cross(this.geierMuzzleDir).normalize();
      const upDir = new THREE.Vector3(0, 1, 0);
      const phase = this.geiersburgStatus.phase;
      const lt = this.geiersburgStatus.phaseLocalT;

      const goalPos = new THREE.Vector3();
      const goalLook = new THREE.Vector3();
      let instantCut = false;

      if (this.geiersburgStatus.active) {
        if (phase === 'iris_open' || phase === 'magnetic_focus' || phase === 'arc_converge') {
          // 第一幕（阶段 1~3）：近景 3/4 紧盯深凹阶梯圆形炮垒「秃鹰之钩」，清晰呈现 6 瓣光圈旋转解锁、中空冰蓝磁环与 18 道立体电弧汇聚！
          const pull = phase === 'iris_open' ? 0 : (phase === 'magnetic_focus' ? 18 : 34);
          goalPos.copy(this.geierMuzzlePos)
            .addScaledVector(this.geierMuzzleDir, 108 + pull * 0.5)
            .addScaledVector(sideRight, 178 + pull * 0.85)
            .addScaledVector(upDir, 24);
          goalLook.copy(this.geierMuzzlePos)
            .addScaledVector(this.geierMuzzleDir, 14)
            .addScaledVector(sideRight, -18);
        } else if (phase === 'pilot_needle') {
          // 第二幕（阶段 4）：平稳后拉至宏阔全景，完整呈现左侧列阵的同盟大舰队与 100 埃先导超X光针束锁定中阵！
          goalPos.copy(fortCenter).add(new THREE.Vector3(-135, 18, 860 + lt * 70));
          goalLook.copy(fortCenter).add(new THREE.Vector3(-155, -24, 0));
        } else if (phase === 'firing') {
          // 第三幕（阶段 5）：史诗宽屏大战全景！秃鹰之城居右中，左侧同盟大舰队正中央被 740MW 超X光洪流直接贯通轰穿！
          if (this.geierLastPhase !== 'firing') instantCut = true;
          goalPos.copy(fortCenter).add(new THREE.Vector3(-155 - lt * 16, 22, 935 + lt * 35));
          goalLook.copy(fortCenter).add(new THREE.Vector3(-175, -26, 0));
        } else {
          // cooldown 保持 70% 时长宽景定格，让玩家震撼端详同盟大舰队中央被炸出的巨型圆洞，最后再平滑回正！
          if (lt < 0.72) {
            goalPos.copy(fortCenter).add(new THREE.Vector3(-165, 22, 955));
            goalLook.copy(fortCenter).add(new THREE.Vector3(-175, -26, 0));
          } else {
            goalPos.copy(this.baseCamPos);
            goalLook.copy(this.baseCamLook);
          }
        }
      } else if (this.geiersburgStatus.inspectMode === 'cannon') {
        // 静态右下主炮「秃鹰之钩」微距检视
        goalPos.copy(this.geierMuzzlePos)
          .addScaledVector(this.geierMuzzleDir, 195)
          .addScaledVector(sideRight, 72)
          .addScaledVector(upDir, 22);
        goalLook.copy(this.geierMuzzlePos).addScaledVector(this.geierMuzzleDir, -8);
      } else if (this.geiersburgStatus.inspectMode === 'capsule') {
        // 静态北极胶囊主舱 + 圆形泊港井 + 六节反应炉微距（1:1 老版 OVA 图 4！）
        const capSide = new THREE.Vector3(0, 1, 0).cross(this.geierCapsuleDir).normalize();
        goalPos.copy(this.geierCapsulePos)
          .addScaledVector(this.geierCapsuleDir, 215)
          .addScaledVector(capSide, 36)
          .addScaledVector(upDir, 18);
        goalLook.copy(this.geierCapsulePos).addScaledVector(this.geierCapsuleDir, -14);
      } else {
        // 静态侧视跨极主脊背带 + 圆形泊港链 + 右下双管堡垒三拱窗（1:1 老版 OVA 图 5！）
        goalPos.copy(fortCenter).add(new THREE.Vector3(-18, -4, 575));
        goalLook.copy(fortCenter).add(new THREE.Vector3(-14, -4, 0));
      }

      if (this.geierLastPhase === 'idle' && this.geiersburgInspectBlend < 0.08) {
        this.geierCamPosCur.copy(this.baseCamPos);
        this.geierCamLookCur.copy(this.baseCamLook);
      }
      if (instantCut) {
        this.geierCamPosCur.copy(goalPos);
        this.geierCamLookCur.copy(goalLook);
      } else {
        const camRate = Math.min(1, dtSec * 4.6);
        this.geierCamPosCur.lerp(goalPos, camRate);
        this.geierCamLookCur.lerp(goalLook, camRate);
      }
      this.geierLastPhase = phase;

      const b = this.geiersburgInspectBlend;
      const smoothB = b * b * (3 - 2 * b);
      this.camera.position.lerpVectors(this.baseCamPos, this.geierCamPosCur, smoothB);
      if (phase === 'firing' || phase === 'pilot_needle') {
        const amp = phase === 'firing' ? 1.55 : 0.45;
        this.camera.position.x += (Math.random() - 0.5) * amp;
        this.camera.position.y += (Math.random() - 0.5) * amp;
      }
      const lookNow = new THREE.Vector3().lerpVectors(this.baseCamLook, this.geierCamLookCur, smoothB);
      this.camera.lookAt(lookNow);
    } else if (this.isArtemisSystem && this.artemisRig && this.artemisInspectBlend > 0.01 && this.artemisRig.getHeroSatelliteWorldPos(this.artemisHeroPos)) {
      // 围绕 1 号卫星构造低仰角深空黑底电影特写机位（镜头略微仰拍，让漆黑星空衬托深铜开放桁架、猩红螺旋激光与主炮洪流，1:1 对标参考图 1~5！）
      const orbitYaw = 0.22 + this.camYaw * 1.4;
      const orbitPitch = -0.34 + this.camPitch * 0.9;
      const dist = 25.0;
      const goalPos = new THREE.Vector3(
        this.artemisHeroPos.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * dist,
        this.artemisHeroPos.y + Math.sin(orbitPitch) * dist,
        this.artemisHeroPos.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * dist,
      );
      const goalLook = new THREE.Vector3(
        this.artemisHeroPos.x + 6.4,
        this.artemisHeroPos.y + 1.4,
        this.artemisHeroPos.z,
      );
      const b = this.artemisInspectBlend;
      const smoothB = b * b * (3 - 2 * b);
      this.camera.position.lerpVectors(this.baseCamPos, goalPos, smoothB);
      const lookNow = new THREE.Vector3().lerpVectors(this.baseCamLook, goalLook, smoothB);
      this.camera.lookAt(lookNow);
    } else {
      // 海尼森女神首饰全景迎击演习时平滑略微拉远仰拍，让 12 卫星光环与上方俯冲的 54 艘帝国远征舰队完整同框！
      const targetArtDrill = (this.isArtemisSystem && this.artemisStatus.active && !this.artemisRig?.isInspectMode()) ? 1 : 0;
      this.artemisDrillBlend += (targetArtDrill - this.artemisDrillBlend) * Math.min(1, dtSec * 2.6);

      if (this.isArtemisSystem && this.artemisDrillBlend > 0.01) {
        const sb = this.artemisDrillBlend * this.artemisDrillBlend * (3 - 2 * this.artemisDrillBlend);
        const drillCamPos = new THREE.Vector3(-14, 212, 378);
        const drillLook = new THREE.Vector3(0, 138, -22);
        this.camera.position.lerpVectors(this.baseCamPos, drillCamPos, sb);
        const lookNow = new THREE.Vector3().lerpVectors(this.baseCamLook, drillLook, sb);
        this.camera.lookAt(lookNow);
      } else {
        // 伊谢尔伦雷神之锤演出拉宽视野：右侧展示漆黑液态金属要塞 + 左侧完整展示来袭大舰队与中阵被轰穿的大洞！
        const d = this.isMonolithMode ? this.thorStatus.dolly : 0;
        const camX = this.baseCamPos.x - d * 124;
        const camY = this.baseCamPos.y + d * 18;
        const camZ = this.baseCamPos.z + d * 215;
        const lookX = this.baseCamLook.x - d * 136;
        const lookY = this.baseCamLook.y - d * 14;
        if (this.thorStatus.shake > 0.05) {
          const s = this.thorStatus.shake * 0.44;
          this.camera.position.set(
            camX + (Math.random() - 0.5) * s,
            camY + (Math.random() - 0.5) * s,
            camZ,
          );
        } else {
          this.camera.position.set(camX, camY, camZ);
        }
        this.camera.lookAt(lookX, lookY, this.baseCamLook.z);
      }
    }

    // 更新真实 GLB 巡逻战舰编队：严格按星球表面径向法线 + 切向航向构造正交姿态（舰腹朝星球、舰首顺轨道水平优雅巡航！）
    const posV = new THREE.Vector3();
    const nextV = new THREE.Vector3();
    const radialUp = new THREE.Vector3();
    const fwdDir = new THREE.Vector3();
    const rightDir = new THREE.Vector3();
    const basisMat = new THREE.Matrix4();

    for (const p of this.patrolShips) {
      if (p.reg && p.reg.status === 'ready' && p.reg.geo && p.loadedVersion !== p.reg.version) {
        p.mesh.geometry.dispose();
        p.mesh.geometry = normalizeUnitShipGeo(p.reg.geo);
        p.loadedVersion = p.reg.version;
      }
      p.theta += dtSec * p.speed;
      const baseR = this.isGeiersburgSystem ? GEIERSBURG_RADIUS : PLANET_RADIUS;
      const r = baseR + p.alt;
      posV.set(
        r * Math.sin(p.phi) * Math.sin(p.theta),
        r * Math.cos(p.phi),
        r * Math.sin(p.phi) * Math.cos(p.theta),
      );
      const nextTh = p.theta + (p.speed >= 0 ? 0.04 : -0.04);
      nextV.set(
        r * Math.sin(p.phi) * Math.sin(nextTh),
        r * Math.cos(p.phi),
        r * Math.sin(p.phi) * Math.cos(nextTh),
      );

      radialUp.copy(posV).normalize();
      fwdDir.subVectors(nextV, posV).normalize();
      // GLB 模型归一化后舰首朝局部 -Z，因此局部 +Z = -fwdDir，+Y = radialUp，+X = Y × Z
      const negFwd = fwdDir.clone().negate();
      rightDir.crossVectors(radialUp, negFwd).normalize();
      const orthoUp = new THREE.Vector3().crossVectors(negFwd, rightDir).normalize();
      basisMat.makeBasis(rightDir, orthoUp, negFwd);

      p.mesh.position.copy(posV);
      p.mesh.quaternion.setFromRotationMatrix(basisMat);
    }

    const shuttleRatio = this.activeProfile ? this.activeProfile.shuttleRatio : 0.3;
    const activeShuttles = Math.floor(this.shuttleCount * shuttleRatio);
    for (let i = 0; i < this.shuttleCount; i++) {
      if (i >= activeShuttles) {
        this.shuttlePosArr[i * 3 + 0] = 9999;
        this.shuttlePosArr[i * 3 + 1] = 9999;
        this.shuttlePosArr[i * 3 + 2] = 9999;
        continue;
      }
      const m = this.shuttleMeta[i];
      const lon = m.lon + this.elapsed * m.speed;
      const alt = m.alt + Math.sin(this.elapsed * 0.9 + m.phase) * 1.8;
      this.shuttlePosArr[i * 3 + 0] = alt * Math.sin(m.lat) * Math.sin(lon);
      this.shuttlePosArr[i * 3 + 1] = alt * Math.cos(m.lat);
      this.shuttlePosArr[i * 3 + 2] = alt * Math.sin(m.lat) * Math.cos(lon);
    }
    (this.shuttlePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    this.composer.render();
  }

  private onDown = (e: MouseEvent) => {
    this.dragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };
  private onMove = (e: MouseEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.camYaw += dx * 0.0045;
    const pitchLim = this.isGeiersburgSystem ? 1.25 : 0.45;
    const pitchMin = this.isGeiersburgSystem ? -1.25 : -0.35;
    this.camPitch = Math.max(pitchMin, Math.min(pitchLim, this.camPitch + dy * 0.003));
  };
  private onUp = () => { this.dragging = false; };

  private bindInput(): void {
    const el = this.renderer.domElement;
    el.addEventListener('mousedown', this.onDown);
    window.addEventListener('mousemove', this.onMove);
    window.addEventListener('mouseup', this.onUp);
  }

  public resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  public dispose(): void {
    this.disposed = true;
    superweaponAudio.stopAll(0.12);
    const el = this.renderer.domElement;
    el.removeEventListener('mousedown', this.onDown);
    window.removeEventListener('mousemove', this.onMove);
    window.removeEventListener('mouseup', this.onUp);
    for (const m of Object.values(this.surfaceMats)) m?.dispose();
    this.starBackdropGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
    this.dotTex.dispose();
    this.dummyCubeTex.dispose();
    this.iserlohnCubeRT?.dispose();
    this.thorRig?.dispose();
    this.artemisRig?.dispose();
    this.yangIceRig?.dispose();
    this.geiersburgRig?.dispose();
    this.fortressBarrage.dispose();
    this.battleChoreo.dispose();
    this.renderer.dispose();
    if (el.parentElement) el.parentElement.removeChild(el);
  }
}
