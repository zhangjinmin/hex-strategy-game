/**
 * strategicV2/GeiersburgFortressRig.ts — 银河帝国移动要塞「秃鹰之城（Geiersburg Fortress · 1988–1997 经典老版 OVA 精工复刻）」
 *
 * 1:1 严格对标用户上传 6 张经典老版 OVA《银河英雄传说》原画截图 + 官方设定：
 *  - 直径 45km / 质量 40 兆吨 / 收容舰艇 16,000 艘 / 主炮「秃鹰之钩（Geierklaue）」100 埃 740 兆瓦超X光炮
 *  1. 192×120 纯净正球黑曜午夜蓝液态镜面 Shader（GeierOVA_MirrorSphere）：
 *     - 深邃漆黑午夜蓝液态黑曜镜底 + 极微粘稠重液态金属波纹（零砂纸噪点！）
 *     - 真实 1024px CubeMap 星空倒影 + 标志性斜向苍蓝/冰青银河星云倒影带（1:1 老版 OVA 图 1/2/3！）
 *     - 锐利冷钢银蓝菲涅尔弯月轮廓高光 + 主炮发射时炮垒周围电光苍蓝镜面辉耀
 *  2. 冷拉丝钛银蓝钢巨构装甲 PBR（GeierOVA_ArmorSilver / ArmorSteel / DarkRecess / WindowGold）：
 *     - 360° 跨极重装主脊背带（交替圆形舰队泊港环 + 平滑圆角装甲舱 + 北极菱形司令中枢，1:1 图 1/2/5）
 *     - 北极巨型圆头胶囊主舱 + 深凹圆形泊港井 + 六节横肋圆盘反应炉（1:1 图 4）
 *     - 左下双联粗壮圆头战列堡垒 + 三拱舱窗 + 精锐星芒雷达炮座（1:1 图 1/2/3/5）
 *     - 右下深凹圆形阶梯主炮垒「秃鹰之钩（Geierklaue）」+ 可旋开内嵌 6 瓣光圈 `GeierOVA_CannonIris`（彻底摒弃丑陋伸出灯泡柱！）
 *  3. 20.0 秒硬科幻五段式「秃鹰之钩（100埃 740兆瓦超X光炮）」全演出：
 *     - 1/5 (0.0~3.2s)  : 炮膛光圈解锁 · 100埃超X光反应炉上线（6瓣装甲光圈旋转开启，深膛幽蓝激发）
 *     - 2/5 (3.2~6.6s)  : 磁约束环聚焦 · 高能X光粒子流旋入（中空电光冰蓝-紫外磁环 + 360粒子内旋，保留炮膛锐度不死白！）
 *     - 3/5 (6.6~10.2s) : 740兆瓦高能电弧向心汇聚（18道立体分支电光青紫电弧自8道锚固轨直劈焦点奇点）
 *     - 4/5 (10.2~12.6s): 超X光先导细束锁定射界（极锐白青紫先导针束瞬间贯穿深空）
 *     - 5/5 (12.6~17.6s): ⚡ 秃鹰之钩 · 740兆瓦超X光主炮全功率轰击（白芯 + 电光冰蓝 + 紫外切伦科夫外鞘 + 3道磁震环！）
 *     - cooldown (17.6~20.0s): 反应炉散热 · 装甲光圈闭合
 *
 *  注：此前制作的《Die Neue These》新版资产与代码已完整归档保留（geiersburg_fortress_dnt_archive.glb / build_geiersburg_dnt.py）。
 */

import * as THREE from 'three';
import geiersburgUrl from '../../assets/scene/geiersburg_fortress.glb?url';
import { createWeatheredMetalMaterial } from './weatheredMetalPBR';
import { VolumetricLightningPool, pushBeamCoilingLightning } from './electricLightningVFX';
import { cloneCachedGltfScene } from './gltfAssetCache';
import {
  createLiquidMetalRippleUniforms,
  FortressConformalShield3D,
  LIQUID_METAL_RIPPLE_FRAG_GLSL,
  LIQUID_METAL_RIPPLE_VERT_GLSL,
  syncLiquidMetalRippleUniforms,
  type LiquidHitPoint,
} from '../tacticalV2/combatShieldFx';
import type { V2FortressState } from '../tacticalV2/fortressV2';

export type GeiersburgCannonPhase =
  | 'idle'
  | 'iris_open'
  | 'magnetic_focus'
  | 'arc_converge'
  | 'pilot_needle'
  | 'firing'
  | 'cooldown';

export type GeiersburgInspectMode = 'none' | 'cannon' | 'capsule' | 'meridian';

export interface GeiersburgCannonStatus {
  active: boolean;
  phase: GeiersburgCannonPhase;
  label: string;
  progress: number;
  inspectMode: GeiersburgInspectMode;
  phaseLocalT: number;
}

function lonLatVec(lonDeg: number, latDeg: number): THREE.Vector3 {
  const lo = THREE.MathUtils.degToRad(lonDeg);
  const la = THREE.MathUtils.degToRad(latDeg);
  const cl = Math.cos(la);
  return new THREE.Vector3(Math.sin(lo) * cl, Math.sin(la), Math.cos(lo) * cl).normalize();
}

// 与 build_geiersburg_ova.py 完全 1:1 对应的球面方位向量
const LOCAL_CANNON_DIR = lonLatVec(21.0, -27.5);
const LOCAL_CAPSULE_DIR = lonLatVec(-7.0, 48.0);
const LOCAL_MERIDIAN_DIR = lonLatVec(-96.0, 0.0);

/**
 * 1:1 复刻 1988–1997 经典老版 OVA《银河英雄传说》秃鹰之城「黑曜午夜蓝液态镜面巨球」Shader：
 * - 深邃沉静近乎墨黑的午夜蓝黑曜镜底（80% 区域沉入黑曜深空，衬托冷银蓝钢巨构建筑！）
 * - 极微粘稠重液态金属镜面涟漪（双层低频域扭曲 FBM，零砂纸噪点！）
 * - 标志性「斜向苍蓝/冰青银河星云倒影带」（1:1 复刻 OVA 图 1/2/3 穿过黑曜镜面的斜向幽蓝星云反光！）
 * - 真实 1024px CubeMap 深空反射 + 锐利冷钢银蓝菲涅尔弯月高光（1:1 OVA 图 5 经典玻璃水银光泽！）
 * - 主炮「秃鹰之钩」蓄能与开火时，炮垒周遭液态镜面泛起电光冰蓝-紫外涟漪反光！
 */
function createOvaObsidianMirrorMaterial(envCubeTex: THREE.CubeTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uEnvCube: { value: envCubeTex },
      uSunDir: { value: new THREE.Vector3(-0.55, 0.42, 0.72).normalize() },
      uTime: { value: 0 },
      uCannonDirLocal: { value: LOCAL_CANNON_DIR.clone() },
      uCannonGlow: { value: 0 },
      uFirePower: { value: 0 },
      ...createLiquidMetalRippleUniforms(),
    },
    vertexShader: /* glsl */ `
      ${LIQUID_METAL_RIPPLE_VERT_GLSL}
      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(position);
        vObjDir = dir;
        float hitDisp = evalLiquidHitDisp(dir) * 0.022;
        vec3 displaced = position + normal * hitDisp;
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform samplerCube uEnvCube;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uCannonDirLocal;
      uniform float uCannonGlow;
      uniform float uFirePower;

      ${LIQUID_METAL_RIPPLE_FRAG_GLSL}

      varying vec3 vObjDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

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

      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.06 + vec3(2.3, -1.9, 3.1);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // 1) 极丝滑粘稠重液态金属镜面微观波纹（低幅双层域扭曲，绝无颗粒砂纸感！）
        float t = uTime * 0.12;
        vec3 qWarp = vec3(
          noise3(vObjDir * 2.6 + vec3(t, -t * 0.5, 0.3)),
          noise3(vObjDir * 2.6 + vec3(3.7, t * 0.6, -t * 0.4)),
          noise3(vObjDir * 2.6 + vec3(-t * 0.4, 6.2, t * 0.5))
        ) - 0.5;
        vec3 flowP = vObjDir * 3.0 + qWarp * 0.85 + vec3(t * 0.18, -t * 0.12, t * 0.10);
        float w0 = noise3(flowP) * 0.72 + noise3(flowP * 2.1 + vec3(1.7, -2.1, 2.5)) * 0.28;
        float eps = 0.036;
        float wx = (noise3(flowP + vec3(eps, 0.0, 0.0)) * 0.72 + noise3((flowP + vec3(eps, 0.0, 0.0)) * 2.1 + vec3(1.7, -2.1, 2.5)) * 0.28) - w0;
        float wy = (noise3(flowP + vec3(0.0, eps, 0.0)) * 0.72 + noise3((flowP + vec3(0.0, eps, 0.0)) * 2.1 + vec3(1.7, -2.1, 2.5)) * 0.28) - w0;
        float wz = (noise3(flowP + vec3(0.0, 0.0, eps)) * 0.72 + noise3((flowP + vec3(0.0, 0.0, eps)) * 2.1 + vec3(1.7, -2.1, 2.5)) * 0.28) - w0;

        vec3 waveGrad = vec3(wx, wy, wz) * 1.15;
        waveGrad -= N * dot(waveGrad, N);

        // 秃鹰之城黑曜液态金属球面受击波纹：实时扰动法线令星海/星云倒影荡漾 + 冷蓝银波峰高光！
        vec3 hitGrad;
        vec3 hitGlow;
        evalLiquidHitSurface(normalize(vObjDir), N, vec3(0.32, 0.72, 1.0), hitGrad, hitGlow);
        vec3 MN = normalize(N - waveGrad - hitGrad);

        float ndv = clamp(dot(MN, V), 0.0, 1.0);
        float ndvGeo = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 3.8);
        // 严格收窄至极边缘 6% 宽度的黑曜玻璃张力细边，彻底消灭发白牛奶蓝雾边！
        float rimThin = pow(1.0 - ndvGeo, 8.2);
        float rimHair = pow(1.0 - ndvGeo, 14.0);

        // 2) 真实 1024px CubeMap 深空镜面反射（严格压暗保住 85% 深邃漆黑黑曜镜底！）
        vec3 R = reflect(-V, MN);
        vec3 Rcube = vec3(-R.x, R.y, R.z);
        vec3 envVelvet = textureCube(uEnvCube, Rcube, 2.8).rgb;
        vec3 envMid    = textureCube(uEnvCube, Rcube, 1.2).rgb;
        vec3 envSharp  = textureCube(uEnvCube, Rcube, 0.0).rgb;
        vec3 starSparks = max(envSharp - envMid * 0.95, vec3(0.0)) * (0.22 + 0.65 * rimThin);

        // 3) 1:1 老版 OVA 图 1/2/3 最具辨识度的「漆黑午夜蓝黑曜镜 + 斜向苍蓝/冰青星云倒影带」！
        vec3 bandAxis = normalize(vec3(-0.44, 0.84, 0.31));
        float bandDist = dot(R, bandAxis) + 0.08;
        float warpBand = (fbm3(R * 2.8 + vec3(1.4, -0.8, 2.1)) - 0.5) * 0.34;
        float wispyEdge = fbm3(R * 6.4 + vec3(warpBand * 4.5, 2.2, -1.5));
        float diagNebula = exp(-pow((bandDist + warpBand) / 0.22, 2.0)) * smoothstep(0.28, 0.82, wispyEdge);
        float diagCore   = exp(-pow((bandDist + warpBand * 0.72) / 0.095, 2.0)) * smoothstep(0.46, 0.86, wispyEdge);
        float rightBias  = smoothstep(-0.65, 0.72, R.x * 0.72 - R.y * 0.28);

        // 4) 1:1 OVA 图 5 经典深蓝黑玻璃球面暗调立体反光（绝不出现泛白大光斑！）
        vec3 glassLightDir = normalize(vec3(0.42, 0.32, 0.85));
        vec3 H = normalize(glassLightDir + V);
        float specTight = pow(max(dot(MN, H), 0.0), 110.0);
        float domeSheen = pow(max(dot(MN, normalize(vec3(0.52, 0.22, 0.82))), 0.0), 8.0);
        // 压深中心腹地，呈现老版 OVA 墨黑深不见底的宇宙威压感！
        float bellyDepth = mix(0.24, 1.0, smoothstep(0.92, 0.18, ndvGeo));

        vec3 abyssNavy   = vec3(0.002, 0.005, 0.014);
        vec3 prussianMid = vec3(0.022, 0.088, 0.235);
        vec3 sapphireIce = vec3(0.145, 0.420, 0.780);
        vec3 frostSilver = vec3(0.560, 0.780, 0.960);

        vec3 col = abyssNavy;
        // 极克制 CubeMap 普鲁士深蓝反光（绝不把整个球面洗成浅蓝！）
        col += (envVelvet * 0.34 + envMid * 0.12) * vec3(0.32, 0.56, 0.92) * (0.14 + 0.52 * fresnel) * bellyDepth;
        // 标志性斜向苍蓝/冰青银河星云倒影带（紧衬漆黑黑曜底，层次锐利！）
        col += prussianMid * diagNebula * (0.48 + 0.56 * rightBias);
        col += sapphireIce * diagCore   * (0.42 + 0.62 * rightBias);
        // 克制的黑玻璃球面柔和微光（避免中心泛起抢戏圆白点，让黑曜镜底与斜向星云、右中哨站轮廓层次拉满！）
        col += vec3(0.022, 0.068, 0.165) * domeSheen * 0.22;
        col += frostSilver * specTight * 0.08;
        col += starSparks * vec3(0.76, 0.88, 1.0) * 0.72;

        // 5) 极窄锋利冷银蓝黑曜液态金属轮廓细刃（1:1 OVA 图 1/2/3/5，零牛奶蓝外晕！）
        vec2 nXY = normalize(N.xy + vec2(1e-4));
        float rimLit = smoothstep(-0.35, 0.82, dot(nXY, normalize(vec2(0.58, -0.35)))) * 0.60 + 0.40;
        col += vec3(0.14, 0.38, 0.72) * rimThin * (0.58 + 0.42 * rimLit);
        col += frostSilver * rimHair * 0.52;

        // 6) 「秃鹰之钩」超X光主炮蓄能/全功率发射时的精准局部镜面电光倒影（严控扩散半径，绝不把半球洗白！）
        if (uCannonGlow > 0.005 || uFirePower > 0.005) {
          float aimDot = max(dot(vObjDir, normalize(uCannonDirLocal)), 0.0);
          float craterRing = exp(-pow((aimDot - 0.972) / 0.024, 2.0));
          float craterPool = pow(aimDot, 22.0);
          float ripple = 0.76 + 0.24 * sin(aimDot * 110.0 - uTime * 16.0);
          vec3 xCyan = vec3(0.12, 0.64, 1.00);
          vec3 xViol = vec3(0.38, 0.24, 0.92);
          col += mix(xCyan, xViol, 0.35) * (craterPool * 0.32 + craterRing * 0.52 * ripple) * uCannonGlow;
          col += (vec3(0.68, 0.92, 1.0) * pow(aimDot, 36.0) * 0.48 + xCyan * pow(aimDot, 14.0) * 0.42 + xViol * pow(aimDot, 8.0) * 0.24) * uFirePower;
        }

        // 叠入受击液态水银波纹能量吸收核心与波峰光泽
        col += hitGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.FrontSide,
    depthWrite: true,
  });
}

/**
 * 100 埃超X光磁约束聚焦环（严格中空内切，保留深凹炮膛与 12 片加速叶片锐利轮廓，杜绝死白过曝！）
 */
function createXRayFocusRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uTightness: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uTightness;
      varying vec2 vUv;

      float hash2(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 43.13);
        return fract(p.x * p.y);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;

        float ang = atan(p.y, p.x);
        float spin = ang - uTime * mix(4.5, 11.0, uTightness) + log(max(r, 0.08)) * 2.6;
        float streak = noise2(vec2(spin * 8.0, r * 18.0 - uTime * 7.5));
        float fine = noise2(vec2(spin * 16.0, r * 28.0 + uTime * 5.0));

        // 严格中空环结构，绝不糊成一个大白球！
        float rMid = mix(0.60, 0.36, uTightness);
        float ringMain = exp(-pow((r - rMid) / mix(0.11, 0.09, uTightness), 2.0));
        float ringSub  = exp(-pow((r - (rMid + 0.18)) / 0.055, 2.0)) * 0.52;
        float innerCut = smoothstep(mix(0.32, 0.12, uTightness), mix(0.48, 0.24, uTightness), r);
        float outerCut = smoothstep(1.0, 0.62, r);
        float focalPt  = exp(-r * r * mix(42.0, 18.0, uTightness)) * (0.15 + 0.85 * uTightness);

        vec3 violCol = vec3(0.46, 0.22, 0.96);
        vec3 cyanCol = vec3(0.14, 0.82, 1.00);
        vec3 coreCol = vec3(0.92, 0.98, 1.00);

        float ringVal = (ringMain * (0.52 + 0.68 * streak) + ringSub * (0.45 + 0.55 * fine)) * innerCut * outerCut;
        vec3 col = violCol * ringSub * 1.15 * outerCut
          + cyanCol * ringVal * 1.05
          + coreCol * (focalPt * 0.82 + ringMain * pow(streak, 2.0) * 0.42 * innerCut);

        col *= uIntensity;
        // 峰值温和压缩，保住电光苍蓝与紫外色彩饱和度！
        col = col / (vec3(1.0) + col * 0.52) * 1.24;
        float alpha = clamp((ringVal * 0.92 + focalPt * 0.78) * outerCut * uIntensity, 0.0, 0.90);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 740 兆瓦超X光主炮 3 层体积指数衰减光柱 Shader（冰白核芯 + 电光冰蓝 + 紫外切伦科夫外鞘）
 */
function createXRayBeamMaterial(opts: {
  coreHex: number;
  midHex: number;
  outerHex: number;
  speed: number;
  opacity: number;
  edgePower: number;
  turbulence: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uReach: { value: 1 },
      uCore: { value: new THREE.Color(opts.coreHex) },
      uMid: { value: new THREE.Color(opts.midHex) },
      uOuter: { value: new THREE.Color(opts.outerHex) },
      uSpeed: { value: opts.speed },
      uOpacity: { value: opts.opacity },
      uEdgePower: { value: opts.edgePower },
      uTurb: { value: opts.turbulence },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uReach;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uOuter;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform float uEdgePower;
      uniform float uTurb;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        if (vUv.y > uReach) discard;
        float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float radial = pow(clamp(facing, 0.0, 1.0), uEdgePower);

        float tipFade = smoothstep(uReach, max(0.0, uReach - 0.14), vUv.y);
        float rootFade = smoothstep(0.0, 0.032, vUv.y);

        float helix1 = sin(vUv.x * 25.1327 - vUv.y * 42.0 + uTime * uSpeed) * 0.5 + 0.5;
        float helix2 = sin(vUv.x * 12.5664 + vUv.y * 64.0 - uTime * uSpeed * 1.38) * 0.5 + 0.5;
        float pulse  = sin(vUv.y * 28.0 - uTime * uSpeed * 1.75) * 0.5 + 0.5;
        float flow   = mix(1.0, 0.56 + 0.44 * (helix1 * 0.5 + helix2 * 0.3 + pulse * 0.2), uTurb);

        vec3 col = mix(uOuter, uMid, smoothstep(0.14, 0.62, radial));
        col = mix(col, uCore, smoothstep(0.62, 0.94, radial));
        col *= (0.76 + 0.38 * flow);

        float alpha = radial * tipFade * rootFade * uOpacity * uIntensity * (0.72 + 0.28 * flow);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * uIntensity, clamp(alpha, 0.0, 0.94));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export class GeiersburgFortressRig {
  public readonly root = new THREE.Group();
  private readonly fortRadius: number;
  private readonly envCubeTex: THREE.CubeTexture;

  private fortressModel: THREE.Object3D | null = null;
  private irisNode: THREE.Object3D | null = null;
  private irisBaseQuat = new THREE.Quaternion();
  private irisBasePos = new THREE.Vector3();
  private mirrorMat: THREE.ShaderMaterial;
  private cannonCoreMats: THREE.MeshStandardMaterial[] = [];

  // 「秃鹰之钩」超X光主炮特效节点（局部 +Z 严格对齐 LOCAL_CANNON_DIR！）
  // 彻底移除假圆点粒子、扁平锯齿纸带与“狮子吼”圆环，全员升级为高精 GLSL「电光缭绕」体积闪电池！
  private cannonVfxGroup = new THREE.Group();
  private focusRingMesh: THREE.Mesh;
  private focusRingMat: THREE.ShaderMaterial;
  private craterLightning: VolumetricLightningPool;
  private beamLightning: VolumetricLightningPool;
  private camLocal = new THREE.Vector3(0, 0, 500);
  private scratchCraterPts: THREE.Vector3[] = Array.from({ length: 16 }, () => new THREE.Vector3());
  private scratchBranchPts: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3());

  private needleMesh: THREE.Mesh;
  private needleMat: THREE.ShaderMaterial;
  private beamCoreMesh: THREE.Mesh;
  private beamCoreMat: THREE.ShaderMaterial;
  private beamMidMesh: THREE.Mesh;
  private beamMidMat: THREE.ShaderMaterial;
  private beamOuterMesh: THREE.Mesh;
  private beamOuterMat: THREE.ShaderMaterial;
  private muzzleLight: THREE.PointLight;

  private active = false;
  private seqTime = 0;
  private readonly totalDuration = 20.0;
  private inspectMode: GeiersburgInspectMode = 'none';
  private disposed = false;

  // 共形贴面球壳六角电磁护盾（严格贴合 45km 球体曲率，彻底告别凸起泡泡！）+ 战术要塞受击同步缓存
  private conformalShield: FortressConformalShield3D;
  private lastSyncedHitAt = -999;
  private localHitsBuf: LiquidHitPoint[] = [];
  private tmpInvQuat = new THREE.Quaternion();
  private tmpHitVec = new THREE.Vector3();
  private tmpGoalQuat = new THREE.Quaternion();
  private tmpAimDir = new THREE.Vector3();
  private tacticalInitOrient = false;

  constructor(opts: {
    fortRadius: number;
    envCubeTex: THREE.CubeTexture;
    dotTex: THREE.CanvasTexture;
  }) {
    this.fortRadius = opts.fortRadius;
    this.envCubeTex = opts.envCubeTex;

    this.mirrorMat = createOvaObsidianMirrorMaterial(this.envCubeTex);
    this.conformalShield = new FortressConformalShield3D({
      fortRadius: this.fortRadius,
      primaryHex: 0x38bdf8,
      coreHex: 0xe0f2fe,
      hexScale: 38.0,
    });
    this.root.add(this.conformalShield.mesh);

    // 锚定主炮 VFX 总成到右下深凹圆形炮口（+Z 沿法向射向深空）
    const muzzleDist = this.fortRadius * 1.036;
    this.cannonVfxGroup.position.copy(LOCAL_CANNON_DIR).multiplyScalar(muzzleDist);
    this.cannonVfxGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), LOCAL_CANNON_DIR);
    this.root.add(this.cannonVfxGroup);

    // 1) 中空 100 埃超X光磁约束旋转聚焦环（保留广受好评的炮口旋转聚能演出！）
    this.focusRingMat = createXRayFocusRingMaterial();
    this.focusRingMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.fortRadius * 0.42, this.fortRadius * 0.42),
      this.focusRingMat,
    );
    this.focusRingMesh.position.z = this.fortRadius * 0.045;
    this.focusRingMesh.visible = false;
    this.cannonVfxGroup.add(this.focusRingMesh);

    // 2) 炮口蓄能「电光缭绕」体积闪电池（炽白纤芯 + 电青/紫外柔晕，彻底告别假粒子与锯齿纸带！）
    this.craterLightning = new VolumetricLightningPool(360, 0xffffff, 0x38bdf8, 0x6366f1);
    this.craterLightning.mesh.visible = false;
    this.cannonVfxGroup.add(this.craterLightning.mesh);

    // 3) 主炮发射「电光缭绕」全长缠绕分叉体积闪电池（60 段精细锯齿，彻底取代“狮子吼”圆环！）
    this.beamLightning = new VolumetricLightningPool(960, 0xffffff, 0x38bdf8, 0x6366f1);
    this.beamLightning.mesh.visible = false;
    this.cannonVfxGroup.add(this.beamLightning.mesh);

    // 4) 阶段 4：先导 100 埃超X光针束（沿 +Z 延伸 1,750 单位）
    const BEAM_LEN = 1750;
    const makeBeamGeo = (r0: number, r1: number) => {
      const g = new THREE.CylinderGeometry(r1, r0, BEAM_LEN, 28, 1, true);
      g.rotateX(Math.PI * 0.5);
      g.translate(0, 0, BEAM_LEN * 0.5);
      return g;
    };

    this.needleMat = createXRayBeamMaterial({
      coreHex: 0xffffff,
      midHex: 0xbae6fd,
      outerHex: 0x6366f1,
      speed: 22,
      opacity: 0.92,
      edgePower: 1.5,
      turbulence: 0.25,
    });
    this.needleMesh = new THREE.Mesh(makeBeamGeo(2.2, 4.2), this.needleMat);
    this.needleMesh.position.z = this.fortRadius * 0.05;
    this.needleMesh.visible = false;
    this.cannonVfxGroup.add(this.needleMesh);

    // 5) 阶段 5：740 兆瓦超X光主炮 3 层全功率洪流
    this.beamCoreMat = createXRayBeamMaterial({
      coreHex: 0xffffff,
      midHex: 0xbae6fd,
      outerHex: 0x0ea5e9,
      speed: 28,
      opacity: 0.94,
      edgePower: 1.55,
      turbulence: 0.25,
    });
    this.beamCoreMesh = new THREE.Mesh(makeBeamGeo(8.5, 14.0), this.beamCoreMat);
    this.beamCoreMesh.position.z = this.fortRadius * 0.03;
    this.beamCoreMesh.visible = false;
    this.cannonVfxGroup.add(this.beamCoreMesh);

    this.beamMidMat = createXRayBeamMaterial({
      coreHex: 0x7dd3fc,
      midHex: 0x0284c7,
      outerHex: 0x4338ca,
      speed: 22,
      opacity: 0.78,
      edgePower: 1.85,
      turbulence: 0.65,
    });
    this.beamMidMesh = new THREE.Mesh(makeBeamGeo(19.0, 35.0), this.beamMidMat);
    this.beamMidMesh.position.z = this.fortRadius * 0.02;
    this.beamMidMesh.visible = false;
    this.cannonVfxGroup.add(this.beamMidMesh);

    this.beamOuterMat = createXRayBeamMaterial({
      coreHex: 0x38bdf8,
      midHex: 0x4f46e5,
      outerHex: 0x3b0764,
      speed: 15,
      opacity: 0.56,
      edgePower: 2.3,
      turbulence: 0.88,
    });
    this.beamOuterMesh = new THREE.Mesh(makeBeamGeo(34.0, 64.0), this.beamOuterMat);
    this.beamOuterMesh.position.z = this.fortRadius * 0.01;
    this.beamOuterMesh.visible = false;
    this.cannonVfxGroup.add(this.beamOuterMesh);

    // 6) 炮口电光冰蓝主点光（照亮深凹炮垒与邻近冷银装甲棱线！）
    this.muzzleLight = new THREE.PointLight(0x38bdf8, 0, this.fortRadius * 2.4, 1.5);
    this.muzzleLight.position.z = this.fortRadius * 0.14;
    this.cannonVfxGroup.add(this.muzzleLight);

    this.loadModel();
  }

  private loadModel(): void {
    cloneCachedGltfScene(geiersburgUrl).then((model) => {
      if (this.disposed || !model) return;
      model.scale.setScalar(this.fortRadius);

      this.cannonCoreMats = [];
      // 共享三平面做旧战舰拉丝装甲 PBR（1:1 复刻老版 OVA 图 2 战损厚重金属板缝、铆钉与拉丝质感，零光滑亮塑料感！）
      const silverMat = createWeatheredMetalMaterial({
        color: 0x8ea4be,
        metalness: 0.54,
        roughnessMin: 0.42,
        roughnessMax: 0.80,
        triplanarScale: 6.4,
        panelContrast: 0.78,
        grimeStrength: 0.48,
        bumpStrength: 0.74,
        wearTintHex: 0xd0e2f6,
        grimeTintHex: 0x0e1522,
        envMap: this.envCubeTex,
        envMapIntensity: 0.85,
      });
      const steelMat = createWeatheredMetalMaterial({
        color: 0x455872,
        metalness: 0.58,
        roughnessMin: 0.48,
        roughnessMax: 0.86,
        triplanarScale: 7.4,
        panelContrast: 0.76,
        grimeStrength: 0.56,
        bumpStrength: 0.72,
        wearTintHex: 0x9cb4d2,
        grimeTintHex: 0x0a101b,
        envMap: this.envCubeTex,
        envMapIntensity: 0.72,
      });
      const darkRecessMat = createWeatheredMetalMaterial({
        color: 0x161f2e,
        metalness: 0.48,
        roughnessMin: 0.58,
        roughnessMax: 0.90,
        triplanarScale: 8.5,
        panelContrast: 0.62,
        grimeStrength: 0.65,
        bumpStrength: 0.55,
        wearTintHex: 0x475569,
        grimeTintHex: 0x060a12,
        envMap: this.envCubeTex,
        envMapIntensity: 0.45,
        side: THREE.DoubleSide,
      });
      const windowGoldMat = new THREE.MeshStandardMaterial({
        color: 0xffe8a3,
        emissive: new THREE.Color(0xf5b83d),
        emissiveIntensity: 1.65,
        metalness: 0.1,
        roughness: 0.28,
      });

      model.traverse((obj) => {
        if (obj.name === 'GeierOVA_CannonIris') {
          this.irisNode = obj;
          this.irisBaseQuat.copy(obj.quaternion);
          this.irisBasePos.copy(obj.position);
        }
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;

        const origMat = mesh.material as THREE.MeshStandardMaterial | undefined;
        const mName = origMat?.name || '';

        if (mName.startsWith('GeierOVA_MirrorSphere') || obj.name.includes('MirrorSphere')) {
          mesh.material = this.mirrorMat;
          mesh.renderOrder = 0;
        } else if (mName.startsWith('GeierOVA_ArmorSilver')) {
          mesh.material = silverMat;
        } else if (mName.startsWith('GeierOVA_ArmorSteel')) {
          mesh.material = steelMat;
        } else if (mName.startsWith('GeierOVA_DarkRecess')) {
          mesh.material = darkRecessMat;
        } else if (mName.startsWith('GeierOVA_WindowGold')) {
          mesh.material = windowGoldMat;
        } else if (mName.startsWith('GeierOVA_CannonCore')) {
          const coreMat = new THREE.MeshStandardMaterial({
            color: 0x93c5fd,
            emissive: new THREE.Color(0x38bdf8),
            emissiveIntensity: 0.85,
            metalness: 0.15,
            roughness: 0.18,
          });
          mesh.material = coreMat;
          this.cannonCoreMats.push(coreMat);
        }
      });

      this.fortressModel = model;
      this.root.add(model);
    });
  }

  public setSunDir(dir: THREE.Vector3): void {
    this.mirrorMat.uniforms.uSunDir.value.copy(dir).normalize();
  }

  /** 将世界或局部坐标的受击点队列同步至秃鹰之城黑曜液态镜面波纹 Shader */
  public syncHitRipples(
    hits: readonly LiquidHitPoint[],
    elapsedSec: number,
    worldToLocalQuat?: THREE.Quaternion,
  ): void {
    if (!worldToLocalQuat) {
      syncLiquidMetalRippleUniforms(this.mirrorMat.uniforms, hits, elapsedSec);
      return;
    }
    this.localHitsBuf.length = 0;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      this.tmpHitVec.set(h.dirX, h.dirY, h.dirZ).applyQuaternion(worldToLocalQuat).normalize();
      this.localHitsBuf.push({
        dirX: this.tmpHitVec.x,
        dirY: this.tmpHitVec.y,
        dirZ: this.tmpHitVec.z,
        hitAtSec: h.hitAtSec,
        strength: h.strength,
      });
    }
    syncLiquidMetalRippleUniforms(this.mirrorMat.uniforms, this.localHitsBuf, elapsedSec);
  }

  /** 在要塞局部球面方向触发一次严格贴合球面曲率的共形六角电磁护盾闪耀（绝无凸起泡泡！） */
  public triggerArmorShield(localDir: THREE.Vector3, _radiusRatio = 0.28): void {
    this.conformalShield.triggerHit(localDir, 0.96);
  }

  /**
   * 战术战场（Tactical V2）专用驱动入口：
   * - 同步位置并平稳旋转要塞令「秃鹰之钩」主炮口正对 fort.aimHeading；
   * - 实时将敌舰命中坐标转为局部球面方向，驱动黑曜液态金属同心波纹荡漾 + 六角电磁护盾偏折；
   * - 按 fort.phase 驱动光圈解锁、旋转磁约束环、电光缭绕与 740MW 超X光主炮齐射！
   */
  public updateFromTacticalFortress(
    fort: V2FortressState,
    elapsedSec: number,
    dtSec: number,
    camera?: THREE.Camera,
  ): number {
    this.root.position.set(fort.x, fort.y, fort.z);
    this.root.visible = !fort.destroyed;
    if (fort.destroyed) return 0;

    // 旋转要塞本体令右下主炮「秃鹰之钩」朝向 fort.aimHeading（首次瞬时对齐，后续平滑回转）
    this.tmpAimDir.set(Math.cos(fort.aimHeading), 0, Math.sin(fort.aimHeading)).normalize();
    this.tmpGoalQuat.setFromUnitVectors(LOCAL_CANNON_DIR, this.tmpAimDir);
    if (!this.tacticalInitOrient) {
      this.root.quaternion.copy(this.tmpGoalQuat);
      this.tacticalInitOrient = true;
    } else {
      this.root.quaternion.slerp(this.tmpGoalQuat, Math.min(1, dtSec * 3.2));
    }

    this.mirrorMat.uniforms.uTime.value = elapsedSec;
    this.focusRingMat.uniforms.uTime.value = elapsedSec;
    this.needleMat.uniforms.uTime.value = elapsedSec;
    this.beamCoreMat.uniforms.uTime.value = elapsedSec;
    this.beamMidMat.uniforms.uTime.value = elapsedSec;
    this.beamOuterMat.uniforms.uTime.value = elapsedSec;

    if (camera) {
      this.cannonVfxGroup.updateMatrixWorld(true);
      this.camLocal.copy(camera.position);
      this.cannonVfxGroup.worldToLocal(this.camLocal);
    }

    // 世界受击方向 → 局部球面方向（保证旋转要塞上每个液态波纹与装甲护盾都精准钉在撞击点！）
    this.tmpInvQuat.copy(this.root.quaternion).invert();
    this.syncHitRipples(fort.recentHits, elapsedSec, this.tmpInvQuat);
    let latestAt = this.lastSyncedHitAt;
    for (let i = 0; i < fort.recentHits.length; i++) {
      const h = fort.recentHits[i];
      if (h.hitAtSec > this.lastSyncedHitAt) {
        if (h.hitAtSec > latestAt) latestAt = h.hitAtSec;
        this.tmpHitVec.set(h.dirX, h.dirY, h.dirZ).applyQuaternion(this.tmpInvQuat).normalize();
        this.triggerArmorShield(this.tmpHitVec, 0.27);
      }
    }
    this.lastSyncedHitAt = latestAt;
    this.conformalShield.update(dtSec);

    // 按战术要塞状态机映射五段式「秃鹰之钩」光影演出
    const prog = Math.max(0, Math.min(1, fort.phaseElapsedSec / Math.max(0.1, fort.phaseDurationSec)));
    let irisOpen = 0;
    let focusAmt = 0;
    let focusTight = 0;
    let arcAmt = 0;
    let needleAmt = 0;
    let needleReach = 0;
    let fireAmt = 0;
    let shake = 0;

    if (fort.phase === 'telegraph') {
      irisOpen = smoothstep(0.0, 0.25, prog);
      focusAmt = smoothstep(0.15, 0.65, prog) * 0.92;
      focusTight = smoothstep(0.25, 0.85, prog);
      arcAmt = smoothstep(0.32, 0.88, prog) * 0.95;
      if (prog > 0.78) {
        const nt = (prog - 0.78) / 0.22;
        needleAmt = smoothstep(0.0, 0.4, nt);
        needleReach = smoothstep(0.0, 0.7, nt);
        shake = nt * 2.4;
      }
    } else if (fort.phase === 'firing') {
      irisOpen = 1.0;
      focusAmt = 0.88 * (1.0 - smoothstep(0.84, 1.0, prog));
      focusTight = 1.0;
      arcAmt = 0.48 * (1.0 - smoothstep(0.70, 1.0, prog));
      needleAmt = 1.0 - smoothstep(0.0, 0.14, prog);
      needleReach = 1.0;
      fireAmt = smoothstep(0.0, 0.08, prog) * (1.0 - smoothstep(0.86, 1.0, prog));
      shake = fireAmt * 12.0;
    } else if (fort.phase === 'overheat') {
      irisOpen = 1.0 - smoothstep(0.2, 0.95, prog);
      focusAmt = (1.0 - prog) * 0.18;
    }

    this.applyVfx(elapsedSec, irisOpen, focusAmt, focusTight, arcAmt, needleAmt, needleReach, fireAmt);
    return shake;
  }

  public triggerCannon(): boolean {
    if (this.active) return false;
    this.active = true;
    this.seqTime = 0;
    this.inspectMode = 'none';
    return true;
  }

  public toggleInspectMode(target: Exclude<GeiersburgInspectMode, 'none'>): GeiersburgInspectMode {
    if (this.active) return 'none';
    this.inspectMode = this.inspectMode === target ? 'none' : target;
    return this.inspectMode;
  }

  public setInspectMode(mode: GeiersburgInspectMode): void {
    this.inspectMode = mode;
  }

  public reset(): void {
    this.active = false;
    this.seqTime = 0;
    this.inspectMode = 'none';
    this.applyVfx(0, 0, 0, 0, 0, 0, 0, 0);
  }

  public getCannonMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return out.copy(LOCAL_CANNON_DIR).multiplyScalar(this.fortRadius * 1.04).applyMatrix4(this.root.matrixWorld);
  }

  public getCannonWorldDir(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    this.root.getWorldQuaternion(q);
    return out.copy(LOCAL_CANNON_DIR).applyQuaternion(q).normalize();
  }

  public getCapsuleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return out.copy(LOCAL_CAPSULE_DIR).multiplyScalar(this.fortRadius * 1.04).applyMatrix4(this.root.matrixWorld);
  }

  public getCapsuleWorldDir(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    this.root.getWorldQuaternion(q);
    return out.copy(LOCAL_CAPSULE_DIR).applyQuaternion(q).normalize();
  }

  public getMeridianWorldDir(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    this.root.getWorldQuaternion(q);
    return out.copy(LOCAL_MERIDIAN_DIR).applyQuaternion(q).normalize();
  }

  public update(elapsed: number, dtSec: number, camera?: THREE.Camera): GeiersburgCannonStatus {
    this.mirrorMat.uniforms.uTime.value = elapsed;
    this.focusRingMat.uniforms.uTime.value = elapsed;
    this.needleMat.uniforms.uTime.value = elapsed;
    this.beamCoreMat.uniforms.uTime.value = elapsed;
    this.beamMidMat.uniforms.uTime.value = elapsed;
    this.beamOuterMat.uniforms.uTime.value = elapsed;
    this.conformalShield.update(dtSec);

    if (camera) {
      this.cannonVfxGroup.updateMatrixWorld(true);
      this.camLocal.copy(camera.position);
      this.cannonVfxGroup.worldToLocal(this.camLocal);
    }

    if (!this.active) {
      this.applyVfx(elapsed, 0, 0, 0, 0, 0, 0, 0);
      return {
        active: false,
        phase: 'idle',
        label: '秃鹰之钩（超X光炮）待命',
        progress: 0,
        inspectMode: this.inspectMode,
        phaseLocalT: 0,
      };
    }

    this.seqTime += dtSec;
    const t = this.seqTime;
    const progress = Math.min(1, t / this.totalDuration);

    let phase: GeiersburgCannonPhase = 'idle';
    let label = '秃鹰之钩（超X光炮）待命';
    let phaseLocalT = 0;

    let irisOpen = 0;      // 0..1 装甲光圈旋开度
    let focusAmt = 0;      // 0..1 磁约束环亮度
    let focusTight = 0;    // 0..1 聚焦收紧度
    let arcAmt = 0;        // 0..1 立体汇聚电弧
    let needleAmt = 0;     // 0..1 先导针束
    let needleReach = 0;   // 0..1 先导针束射程延伸
    let fireAmt = 0;       // 0..1 主炮全功率轰击

    if (t < 3.2) {
      phase = 'iris_open';
      phaseLocalT = t / 3.2;
      label = '1/5 · 炮膛光圈解锁 · 100埃反应炉上线';
      irisOpen = smoothstep(0.05, 0.92, phaseLocalT);
      focusAmt = smoothstep(0.55, 1.0, phaseLocalT) * 0.25;
    } else if (t < 6.6) {
      phase = 'magnetic_focus';
      phaseLocalT = (t - 3.2) / 3.4;
      label = '2/5 · 磁约束环聚焦 · 电光环绕激发';
      irisOpen = 1.0;
      focusAmt = 0.25 + smoothstep(0.0, 1.0, phaseLocalT) * 0.65;
      focusTight = smoothstep(0.0, 1.0, phaseLocalT) * 0.48;
      arcAmt = smoothstep(0.18, 1.0, phaseLocalT) * 0.52;
    } else if (t < 10.2) {
      phase = 'arc_converge';
      phaseLocalT = (t - 6.6) / 3.6;
      label = '3/5 · 740兆瓦高能电弧向心汇聚';
      irisOpen = 1.0;
      focusAmt = 0.90 + 0.10 * Math.sin(elapsed * 22);
      focusTight = 0.48 + smoothstep(0.0, 1.0, phaseLocalT) * 0.52;
      arcAmt = 0.22 + smoothstep(0.0, 0.85, phaseLocalT) * 0.78;
    } else if (t < 12.6) {
      phase = 'pilot_needle';
      phaseLocalT = (t - 10.2) / 2.4;
      label = '4/5 · 超X光先导细束锁定射界';
      irisOpen = 1.0;
      focusAmt = 0.95;
      focusTight = 1.0;
      arcAmt = 0.88 * (1.0 - phaseLocalT * 0.35);
      needleAmt = smoothstep(0.0, 0.25, phaseLocalT);
      needleReach = smoothstep(0.0, 0.45, phaseLocalT);
    } else if (t < 17.6) {
      phase = 'firing';
      phaseLocalT = (t - 12.6) / 5.0;
      label = '5/5 · ⚡ 秃鹰之钩 · 740兆瓦超X光全功率轰击！';
      irisOpen = 1.0;
      focusAmt = 0.85 * (1.0 - smoothstep(0.84, 1.0, phaseLocalT));
      focusTight = 1.0;
      arcAmt = 0.45 * (1.0 - smoothstep(0.70, 1.0, phaseLocalT));
      needleAmt = 1.0 - smoothstep(0.0, 0.15, phaseLocalT);
      needleReach = 1.0;
      const rampIn = smoothstep(0.0, 0.08, phaseLocalT);
      const rampOut = 1.0 - smoothstep(0.84, 1.0, phaseLocalT);
      fireAmt = rampIn * rampOut;
    } else if (t < this.totalDuration) {
      phase = 'cooldown';
      phaseLocalT = (t - 17.6) / (this.totalDuration - 17.6);
      label = '超X光主炮散热 · 装甲光圈闭合';
      irisOpen = 1.0 - smoothstep(0.15, 0.95, phaseLocalT);
      focusAmt = (1.0 - phaseLocalT) * 0.15;
    } else {
      this.active = false;
      this.seqTime = 0;
      this.applyVfx(elapsed, 0, 0, 0, 0, 0, 0, 0);
      return {
        active: false,
        phase: 'idle',
        label: '秃鹰之钩（超X光炮）待命',
        progress: 0,
        inspectMode: this.inspectMode,
        phaseLocalT: 0,
      };
    }

    this.applyVfx(elapsed, irisOpen, focusAmt, focusTight, arcAmt, needleAmt, needleReach, fireAmt);
    return {
      active: true,
      phase,
      label,
      progress,
      inspectMode: this.inspectMode,
      phaseLocalT,
    };
  }

  private applyVfx(
    elapsed: number,
    irisOpen: number,
    focusAmt: number,
    focusTight: number,
    arcAmt: number,
    needleAmt: number,
    needleReach: number,
    fireAmt: number,
  ): void {
    // 1) 独立 6 瓣装甲光圈绕局部 +Z 轴顺滑旋转解锁（unit space，绝不误乘 fortRadius！）
    if (this.irisNode) {
      const qRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), irisOpen * THREE.MathUtils.degToRad(58));
      this.irisNode.quaternion.copy(this.irisBaseQuat).multiply(qRot);
      // 略微向深膛沉退 0.012 单位露出更多发光核心（绝不向前伸出丑陋柱子！）
      const retreat = LOCAL_CANNON_DIR.clone().multiplyScalar(-0.012 * irisOpen);
      this.irisNode.position.copy(this.irisBasePos).add(retreat);
    }

    // 2) 黑曜镜面反光与深膛核心亮度联动
    const glowAmt = Math.min(1, irisOpen * 0.25 + focusAmt * 0.55 + arcAmt * 0.45);
    this.mirrorMat.uniforms.uCannonGlow.value = glowAmt;
    this.mirrorMat.uniforms.uFirePower.value = fireAmt;
    for (const cm of this.cannonCoreMats) {
      cm.emissiveIntensity = 0.85 + irisOpen * 1.4 + focusAmt * 2.6 + fireAmt * 4.5;
      cm.emissive.setHex(fireAmt > 0.2 ? 0xe0f2fe : (arcAmt > 0.3 ? 0x7dd3fc : 0x38bdf8));
    }

    // 3) 中空磁约束聚焦环
    this.focusRingMesh.visible = focusAmt > 0.01;
    this.focusRingMat.uniforms.uIntensity.value = focusAmt;
    this.focusRingMat.uniforms.uTightness.value = focusTight;
    const ringScale = 1.0 - focusTight * 0.22 + fireAmt * 0.32;
    this.focusRingMesh.scale.setScalar(ringScale);

    // 4) 炮口蓄能「电光缭绕」（彻底取消假圆点粒子与扁平锯齿纸带！改为犀利炽白纤芯 + 电青/紫外辉光缠绕炮垒与旋转磁环！）
    this.craterLightning.beginFrame();
    const craterArcStr = Math.max(arcAmt, focusAmt * 0.45);
    if (craterArcStr > 0.03) {
      const tick = Math.floor(elapsed * 18.0);
      const rRim = this.fortRadius * 0.148;
      const rRing = this.fortRadius * (0.118 - focusTight * 0.038);
      const focalZ = this.fortRadius * 0.068;

      const hash = (sd: number) => {
        const v = Math.sin(sd * 12.9898 + 78.233) * 43758.5453;
        return (v - Math.floor(v)) - 0.5;
      };

      // A) 8 道沿炮垒阶梯外环跳动缠绕的高压环向电弧（贴合旋转磁环与装甲棱缘电光缭绕！）
      const rimArcCount = 8;
      for (let i = 0; i < rimArcCount; i++) {
        const seed = i * 19.7 + 5.1;
        const a0 = (i / rimArcCount) * Math.PI * 2 + elapsed * 1.45;
        const aSpan = (Math.PI * 2 / rimArcCount) * (1.25 + 0.35 * Math.sin(elapsed * 5.0 + i));
        const segs = 10;
        for (let k = 0; k <= segs; k++) {
          const u = k / segs;
          const env = Math.sin(u * Math.PI);
          const ang = a0 + u * aSpan;
          const rad = rRim * (0.76 + 0.26 * Math.sin(u * Math.PI + i)) + hash(tick * 11.3 + seed + k * 4.7) * this.fortRadius * 0.032 * env;
          const z = this.fortRadius * 0.015 + env * this.fortRadius * 0.048 + hash(tick * 17.1 + seed + k * 6.1) * this.fortRadius * 0.022 * env;
          this.scratchCraterPts[k].set(Math.cos(ang) * rad, Math.sin(ang) * rad, z);
        }
        const flk = 0.60 + 0.40 * Math.sin(elapsed * 32.0 + seed);
        this.craterLightning.pushBolt(this.scratchCraterPts, segs + 1, this.camLocal, 2.5, 1.8, flk * craterArcStr);
      }

      // B) 8 道自外缘锚固轨螺旋劈向旋转磁环中心奇点的锋利汇聚闪电 + 向外逸散的细微分支电花！
      if (arcAmt > 0.06) {
        for (let i = 0; i < 8; i++) {
          const seed = i * 29.3 + 11.7;
          const baseAng = (i / 8) * Math.PI * 2 + 0.22;
          const segs = 12;
          for (let k = 0; k <= segs; k++) {
            const u = k / segs;
            const env = Math.sin(u * Math.PI);
            // 顺着旋转磁环螺旋旋入奇点（而非生硬直线！）
            const ang = baseAng + u * (1.15 + focusTight * 0.55) + elapsed * 0.9;
            const rad = rRim * (1.0 - u) + rRing * 0.16 * u;
            const jR = hash(tick * 13.7 + seed + k * 5.3) * this.fortRadius * 0.038 * env;
            const jT = hash(tick * 23.1 + seed + k * 7.9) * this.fortRadius * 0.032 * env;
            const cx = Math.cos(ang) * (rad + jR) - Math.sin(ang) * jT;
            const cy = Math.sin(ang) * (rad + jR) + Math.cos(ang) * jT;
            const cz = -this.fortRadius * 0.005 + Math.pow(u, 0.72) * focalZ + env * this.fortRadius * 0.026;
            this.scratchCraterPts[k].set(cx, cy, cz);
          }
          const flk = 0.65 + 0.35 * Math.sin(elapsed * 37.0 + seed);
          this.craterLightning.pushBolt(this.scratchCraterPts, segs + 1, this.camLocal, 3.0, 1.4, flk * arcAmt);

          // 偶数道主电弧中段劈出一道短促渐细高压分支电弧！
          if (i % 2 === 0) {
            const root = this.scratchCraterPts[5];
            const bSegs = 5;
            const bAng = baseAng + hash(tick * 9.1 + seed) * 1.4;
            const bLen = this.fortRadius * (0.065 + Math.abs(hash(tick * 6.7 + seed)) * 0.055);
            for (let m = 0; m <= bSegs; m++) {
              const mu = m / bSegs;
              const mj = Math.sin(mu * Math.PI) * bLen * 0.25;
              this.scratchBranchPts[m].set(
                root.x + Math.cos(bAng) * bLen * mu + hash(tick * 19.1 + seed + m * 3.1) * mj,
                root.y + Math.sin(bAng) * bLen * mu + hash(tick * 27.3 + seed + m * 4.3) * mj,
                root.z + mu * bLen * 0.65,
              );
            }
            this.craterLightning.pushBolt(this.scratchBranchPts, bSegs + 1, this.camLocal, 1.7, 0.35, flk * 0.82 * arcAmt);
          }
        }
      }
    }
    this.craterLightning.endFrame(elapsed, craterArcStr);

    // 5) 先导 100 埃超X光针束
    this.needleMesh.visible = needleAmt > 0.01;
    this.needleMat.uniforms.uIntensity.value = needleAmt;
    this.needleMat.uniforms.uReach.value = Math.max(0.02, needleReach);

    // 6) 740 兆瓦超X光 3 层全功率轰击洪流 + 全长「电光缭绕」缠绕分叉高压闪电（零“狮子吼”圆环！）
    const beamVis = fireAmt > 0.01;
    this.beamCoreMesh.visible = beamVis;
    this.beamMidMesh.visible = beamVis;
    this.beamOuterMesh.visible = beamVis;
    if (beamVis) {
      const surge = 0.94 + 0.06 * Math.sin(elapsed * 32.0);
      this.beamCoreMat.uniforms.uIntensity.value = fireAmt * 1.32 * surge;
      this.beamMidMat.uniforms.uIntensity.value = fireAmt * 1.05 * surge;
      this.beamOuterMat.uniforms.uIntensity.value = fireAmt * 0.88 * surge;
      const beamReach = Math.min(1.0, fireAmt * 4.0);
      this.beamCoreMat.uniforms.uReach.value = beamReach;
      this.beamMidMat.uniforms.uReach.value = beamReach;
      this.beamOuterMat.uniforms.uReach.value = beamReach;
    }

    this.beamLightning.beginFrame();
    if (beamVis) {
      const beamReach = Math.min(1.0, fireAmt * 4.0);
      pushBeamCoilingLightning({
        pool: this.beamLightning,
        camLocal: this.camLocal,
        elapsedSec: elapsed,
        axis: 'z',
        startDist: this.fortRadius * 0.05,
        length: 1680 * beamReach,
        beamRadius: 34.0,
        boltCount: 10,
        forkCount: 7,
        halfWidth: 5.2,
        intensity: fireAmt,
        seedBase: 719.0,
      });
    } else if (needleAmt > 0.05) {
      // 先导细束阶段亦伴随 4 道纤细电弧螺旋缠绕针束！
      pushBeamCoilingLightning({
        pool: this.beamLightning,
        camLocal: this.camLocal,
        elapsedSec: elapsed,
        axis: 'z',
        startDist: this.fortRadius * 0.06,
        length: 1650 * Math.max(0.05, needleReach),
        beamRadius: 11.5,
        boltCount: 4,
        forkCount: 2,
        halfWidth: 2.6,
        intensity: needleAmt * 0.82,
        seedBase: 913.0,
      });
    }
    this.beamLightning.endFrame(elapsed, beamVis ? fireAmt : needleAmt * 0.82);

    this.muzzleLight.intensity = glowAmt * 4.2 + needleAmt * 3.0 + fireAmt * 10.5;
    this.muzzleLight.color.setHex(fireAmt > 0.1 ? 0xbae6fd : 0x38bdf8);
  }

  public dispose(): void {
    this.disposed = true;
    this.conformalShield.dispose();
    this.mirrorMat.dispose();
    this.focusRingMat.dispose();
    this.needleMat.dispose();
    this.beamCoreMat.dispose();
    this.beamMidMat.dispose();
    this.beamOuterMat.dispose();
    this.craterLightning.dispose();
    this.beamLightning.dispose();
    if (this.fortressModel) {
      this.root.remove(this.fortressModel);
    }
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
