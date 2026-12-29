/**
 * tacticalV2/combatShieldFx.ts — 次世代 3D 战舰能量偏折护盾 + 要塞液态金属波纹荡漾共享特效库
 *
 * 1. ShipShieldPool3D：
 *    - 贴合受击舰体的定向曲面能量偏折护盾（非死板圆球！仅朝向来袭激光方向展开弧形力场）；
 *    - 锐利六角蜂窝微晶格仅随扩散激波前沿与边缘菲涅尔点亮 + 主/次双层高斯偏折涟漪 + 撞击白炽核心 + 赤道平滑归零（0.000）；
 *    - 帝国=香槟烈阳金，同盟=电光冰蓝，旗舰配备双谐振光环与更宏阔偏折弧！
 * 2. LIQUID_METAL_RIPPLE_VERT_GLSL / LIQUID_METAL_RIPPLE_FRAG_GLSL：
 *    - 伊谢尔伦 / 秃鹰之城专用：支持最多 8 处并发球面受击点（uHitRipples[8]）；
 *    - 真实 3D 顶点同心水银波纹隆起 + 片元级球面切向波面法线解析扰动（让黑曜石镜面星海倒影随水银波峰波谷真实荡漾折射！）
 *      + 受击点能量吸收辉耀与银青波峰微光，彻底告别难看的横条纹！
 * 3. FortressBarrageSim3D：
 *    - 战略轨道特写专用「模拟敌火受击演习」控制器：发射多方向敌军光束命中要塞表面，实时触发液态金属波纹荡漾与装甲偏折护盾！
 */

import * as THREE from 'three';
import type { V2Faction, V2ShieldImpact } from './types';

export const MAX_LIQUID_HITS = 8;

export interface LiquidHitPoint {
  dirX: number;
  dirY: number;
  dirZ: number;
  hitAtSec: number;
  strength: number;
}

/** 创建 8 点液态金属受击波纹标准 Uniforms（伊谢尔伦战术/轨道 + 秃鹰之城通用） */
export function createLiquidMetalRippleUniforms(): {
  uHitRipples: { value: THREE.Vector4[] };
  uHitStrength: { value: number[] };
} {
  const arr: THREE.Vector4[] = [];
  const str: number[] = [];
  for (let i = 0; i < MAX_LIQUID_HITS; i++) {
    arr.push(new THREE.Vector4(0, 1, 0, -1));
    str.push(0);
  }
  return {
    uHitRipples: { value: arr },
    uHitStrength: { value: str },
  };
}

/** 将最近受击点队列同步写入 Shader Uniforms（age < 0 代表槽位空闲） */
export function syncLiquidMetalRippleUniforms(
  uniforms: Record<string, THREE.IUniform>,
  hits: readonly LiquidHitPoint[],
  elapsedSec: number,
  maxAgeSec = 3.2,
): void {
  const vecs = uniforms.uHitRipples?.value as THREE.Vector4[] | undefined;
  const strs = uniforms.uHitStrength?.value as number[] | undefined;
  if (!vecs || !strs) return;

  let slot = 0;
  for (let i = hits.length - 1; i >= 0 && slot < MAX_LIQUID_HITS; i--) {
    const h = hits[i];
    const age = elapsedSec - h.hitAtSec;
    if (age < 0 || age > maxAgeSec) continue;
    vecs[slot].set(h.dirX, h.dirY, h.dirZ, age);
    strs[slot] = h.strength;
    slot++;
  }
  for (; slot < MAX_LIQUID_HITS; slot++) {
    vecs[slot].w = -1.0;
    strs[slot] = 0.0;
  }
}

/**
 * 顶点着色器辅助函数：8 点球面同心液态金属波纹 3D 物理起伏位移
 * 返回沿球面径向的精确位移高度（单位：归一化球面基准下 * ampScale）
 */
export const LIQUID_METAL_RIPPLE_VERT_GLSL = /* glsl */ `
  uniform vec4 uHitRipples[8];
  uniform float uHitStrength[8];

  float evalLiquidHitDisp(vec3 unitDir) {
    float disp = 0.0;
    for (int i = 0; i < 8; i++) {
      float age = uHitRipples[i].w;
      if (age < 0.0 || age > 2.8) continue;
      vec3 hDir = normalize(uHitRipples[i].xyz);
      float cosT = clamp(dot(unitDir, hDir), -1.0, 1.0);
      float theta = acos(cosT);
      if (theta > 0.95) continue;
      // 真实粘稠重水银球面毛细波包：局域同心荡漾 + 随距离指数阻尼衰减
      float front = age * 0.34;
      float width = 0.052 + age * 0.036;
      float rel = theta - front;
      float env = exp(-(rel * rel) / (width * width)) * exp(-theta * 2.45);
      float timeFade = exp(-age * 1.15) * smoothstep(2.8, 2.0, age);
      // 弹着中心瞬时液面凹坑 + 同心毛细波峰波谷
      float crater = -exp(-(theta * theta) / 0.0018) * exp(-age * 5.2) * 1.35;
      float wave = sin(rel * 58.0) * env * 0.95 + cos(rel * 30.0) * env * 0.38;
      disp += (crater + wave) * timeFade * uHitStrength[i];
    }
    return disp;
  }
`;

/**
 * 片元着色器辅助函数：8 点球面波纹精确切向法线扰动 + 液态水银波峰冷金属折射高光
 * - 90% 依靠真实法线倾角扰动（outNormalGrad）扭曲黑曜镜面的星空与星云倒影，还原真实液态金属荡漾感！
 * - 严禁画泛白霓虹圈！仅在弹着瞬心爆发微小炽闪，并在最锐利波峰脊线泛出极克制冷银钢蓝微芒！
 */
export const LIQUID_METAL_RIPPLE_FRAG_GLSL = /* glsl */ `
  uniform vec4 uHitRipples[8];
  uniform float uHitStrength[8];

  void evalLiquidHitSurface(
    vec3 rawDir,
    vec3 surfNormal,
    vec3 accentColor,
    out vec3 outNormalGrad,
    out vec3 outGlow
  ) {
    vec3 unitDir = normalize(rawDir);
    outNormalGrad = vec3(0.0);
    outGlow = vec3(0.0);

    for (int i = 0; i < 8; i++) {
      float age = uHitRipples[i].w;
      if (age < 0.0 || age > 2.8) continue;
      vec3 hDir = normalize(uHitRipples[i].xyz);
      float cosT = clamp(dot(unitDir, hDir), -1.0, 1.0);
      float theta = acos(cosT);
      if (theta > 0.95) continue;

      // 沿球面大圆从撞击点指向当前片元的切向单位向量
      vec3 tang = unitDir - hDir * cosT;
      float tLen = length(tang);
      vec3 tangDir = tLen > 1e-4 ? (tang / tLen) : vec3(0.0);

      float front = age * 0.34;
      float width = 0.052 + age * 0.036;
      float rel = theta - front;
      float distDamp = exp(-theta * 2.55);
      float env = exp(-(rel * rel) / (width * width)) * distDamp;
      float timeFade = exp(-age * 1.05) * smoothstep(2.8, 1.95, age);
      float str = uHitStrength[i] * timeFade;

      // 强物理法线斜率扰动：让黑曜液态镜面的星河、蓝云与冷银弯月在同心波纹间剧烈折射起伏！
      float slope = (cos(rel * 58.0) * 1.0 + cos(rel * 30.0) * 0.44) * env;
      float craterSlope = (theta / 0.034) * exp(-(theta * theta) / 0.0014) * exp(-age * 4.8);
      outNormalGrad += tangDir * (slope * 0.78 + craterSlope * 0.52) * str;

      // 1) 精确弹着微芯：极紧凑 0.30s 炽白能量吸收闪点（绝不糊成大白球）
      float coreFlash = exp(-(theta * theta) / 0.00055) * exp(-age * 6.4) * uHitStrength[i];
      float coreHalo  = exp(-(theta * theta) / 0.0028) * exp(-age * 3.8) * uHitStrength[i];
      // 2) 多重细腻水银同心波峰微芒（由 sin/cos 连续多环振荡形成真实水波纹层，彻底告别单圈死白环！）
      float rippleWave = pow(max(0.0, sin(rel * 58.0)), 2.2) * env;
      float subRipple  = pow(max(0.0, sin(rel * 30.0 + 0.9)), 2.4) * env * 0.45;
      float softRing   = (rippleWave * 0.42 + subRipple * 0.28) * str;

      outGlow += vec3(0.96, 0.99, 1.0) * coreFlash * 1.35
               + accentColor * coreHalo * 0.36
               + mix(accentColor, vec3(0.72, 0.88, 1.0), 0.32) * softRing;
    }

    // 投影至球面切平面确保法线扰动物理稳定
    outNormalGrad -= surfNormal * dot(outNormalGrad, surfNormal);
  }
`;

// ══════════════════════════════════════════════════════════════════════════════
// 次世代 3D 战舰受击能量偏折护盾池（六角力场晶格 + 双层扩散激波 + 精准来袭定向弧罩）
// ══════════════════════════════════════════════════════════════════════════════

const V2_SHIELD_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalDir;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vLocalDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const V2_SHIELD_FRAG = /* glsl */ `
  precision highp float;

  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;   // 0..1 生命周期进度
  uniform float uAlpha;
  uniform float uGridScale;
  uniform float uIsFlagship;

  varying vec2 vUv;
  varying vec3 vLocalDir;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  vec2 hexCoords(vec2 p) {
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    return dot(a, a) < dot(b, b) ? a : b;
  }

  float hexDist(vec2 p) {
    p = abs(p);
    return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
  }

  void main() {
    // 顶点法向 +Y 为来袭激光撞击正中（theta = 0）；赤道为 y <= 0
    float cosTheta = clamp(vLocalDir.y, 0.0, 1.0);
    // 严格赤道平滑衰减至 0.000，彻底杜绝硬切边缘！
    float eqFade = smoothstep(0.02, 0.30, cosTheta);
    if (eqFade <= 0.001) discard;

    // 归一化距撞击点弧度距离 dp: 0(正中) -> 1(护盾边缘)
    float dp = acos(cosTheta) / 1.48;

    // 1. 视角菲涅尔能量弧边
    float ndv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
    float fresnel = pow(1.0 - ndv, 2.35);

    // 2. 精密六角蜂窝力场晶格（只在冲击波前沿与边缘高能点亮，绝不死板涂满！）
    // 使用切向极角展开减少极点拉伸
    vec2 hexUv = vLocalDir.xz * uGridScale * 1.15;
    float hd = hexDist(hexCoords(hexUv));
    float hexLine = smoothstep(0.41, 0.495, hd);
    float hexCell = smoothstep(0.46, 0.15, hd);

    // 3. 主冲击波环 + 次级尾随谐振波环（沿曲面由撞击中心高速向外横扫）
    float ringPos1 = uProgress * 1.28;
    float ringPos2 = max(0.0, uProgress * 1.28 - 0.24);
    float d1 = (dp - ringPos1) / 0.115;
    float d2 = (dp - ringPos2) / 0.145;
    float ring1 = exp(-d1 * d1);
    float ring2 = exp(-d2 * d2) * (0.42 + 0.25 * uIsFlagship);

    // 4. 激光偏折中心高能炽白闪光（前 0.32 周期爆发，瞬间吸收偏折光束！）
    float cd = dp / (0.20 + uProgress * 0.12);
    float coreFlash = exp(-cd * cd) * pow(max(0.0, 1.0 - uProgress * 2.35), 1.6);

    // 六角晶格能量调制：冲击波经过的蜂窝格闪亮 + 轮廓微隐六角结构
    float hexActive = hexLine * (0.18 + ring1 * 1.25 + ring2 * 0.65 + fresnel * 0.85 + coreFlash * 0.90)
                    + hexCell * ring1 * 0.24;

    float shieldField = fresnel * (0.56 + 0.30 * uIsFlagship) + ring1 * 0.88 + ring2 * 0.42 + hexActive * 0.68;
    vec3 col = uPrimaryColor * shieldField * 1.18
             + uCoreColor * (coreFlash * 1.65 + ring1 * hexLine * 0.68 + fresnel * 0.28);

    float alpha = clamp((0.05 + fresnel * 0.48 + ring1 * 0.60 + ring2 * 0.28 + hexActive * 0.48 + coreFlash * 0.78) * eqFade * uAlpha, 0.0, 1.0);
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

interface ShieldSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  duration: number;
  baseRadius: number;
  targetRadius: number;
  isFlagship: boolean;
}

const UP_Y = new THREE.Vector3(0, 1, 0);
const TMP_DIR = new THREE.Vector3();

/** 高性能 3D 战舰定向护盾对象池（共享单份穹顶几何 + 56 个轻量化 ShaderMaterial，零 GC 零卡顿） */
export class ShipShieldPool3D {
  public readonly group = new THREE.Group();
  private sharedGeo: THREE.BufferGeometry;
  private slots: ShieldSlot[] = [];
  private cursor = 0;

  constructor(capacity = 56) {
    // 略大于半球（0..0.56π）以提供优雅赤道渐变余量
    this.sharedGeo = new THREE.SphereGeometry(1, 30, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);
    for (let i = 0; i < capacity; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: V2_SHIELD_VERT,
        fragmentShader: V2_SHIELD_FRAG,
        uniforms: {
          uPrimaryColor: { value: new THREE.Color(0x38bdf8) },
          uCoreColor: { value: new THREE.Color(0xe0f2fe) },
          uProgress: { value: 0 },
          uAlpha: { value: 0 },
          uGridScale: { value: 6.5 },
          uIsFlagship: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.sharedGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 14;
      this.group.add(mesh);
      this.slots.push({
        mesh,
        mat,
        active: false,
        age: 0,
        duration: 0.65,
        baseRadius: 12,
        targetRadius: 16,
        isFlagship: false,
      });
    }
  }

  /** 将 TacticalV2Engine 中本帧所有活体 shieldImpacts 同步到 3D 曲面护盾池 */
  public syncFromEngineImpacts(
    impacts: readonly V2ShieldImpact[],
    seenIds?: Set<number>,
  ): void {
    // 模式 A：无状态直驱同步（按 impacts 索引映射，100% 同步引擎暂停/倍速/慢镜！）
    void seenIds;
    const cap = this.slots.length;
    const count = Math.min(impacts.length, cap);
    for (let i = 0; i < count; i++) {
      const imp = impacts[i];
      const sl = this.slots[i];
      const k = Math.min(1, Math.max(0, imp.age / Math.max(0.08, imp.duration)));
      if (k >= 1) {
        sl.mesh.visible = false;
        continue;
      }

      const isEmp = imp.faction === 'empire';
      const primaryHex = isEmp ? 0xf59e0b : 0x38bdf8;
      const coreHex = isEmp ? 0xfef3c7 : 0xe0f2fe;

      // 护盾尺度严格贴合舰体（旗舰略宏阔显贵，驱逐/巡洋利落紧凑）
      const rFactor = imp.isFlagship ? 0.84 : (imp.heavy ? 0.74 : 0.64);
      const rBase = Math.max(8.5, imp.shipLength * rFactor);
      // 三段微膨胀：瞬间弹开 → 承压稳态 → 轻盈扩张消散
      const scaleCurve = k < 0.18
        ? (0.72 + 0.28 * (1 - Math.pow(1 - k / 0.18, 3)))
        : (1.0 + (k - 0.18) * 0.24);
      const alphaCurve = k < 0.08
        ? (k / 0.08)
        : (k < 0.42 ? 1.0 : Math.pow(1 - (k - 0.42) / 0.58, 1.65));

      TMP_DIR.set(imp.inX, imp.inY, imp.inZ);
      if (TMP_DIR.lengthSq() < 1e-6) TMP_DIR.set(1, 0, 0);
      else TMP_DIR.normalize();

      sl.mesh.visible = true;
      // 穹顶中心略退入舰体内部，使弧形护盾紧贴受击侧舰壳前方展开
      sl.mesh.position.set(
        imp.x - TMP_DIR.x * rBase * 0.18,
        imp.y - TMP_DIR.y * rBase * 0.18,
        imp.z - TMP_DIR.z * rBase * 0.18,
      );
      sl.mesh.quaternion.setFromUnitVectors(UP_Y, TMP_DIR);
      sl.mesh.scale.setScalar(rBase * scaleCurve);

      (sl.mat.uniforms.uPrimaryColor.value as THREE.Color).setHex(primaryHex);
      (sl.mat.uniforms.uCoreColor.value as THREE.Color).setHex(coreHex);
      sl.mat.uniforms.uProgress.value = k;
      sl.mat.uniforms.uAlpha.value = alphaCurve * (imp.isFlagship ? 0.96 : (imp.heavy ? 0.86 : 0.74));
      sl.mat.uniforms.uGridScale.value = imp.isFlagship ? 7.5 : 5.8;
      sl.mat.uniforms.uIsFlagship.value = imp.isFlagship ? 1.0 : 0.0;
    }
    for (let i = count; i < cap; i++) {
      this.slots[i].mesh.visible = false;
    }
  }

  /** 自驱动单发护盾触发（供要塞装甲护盾偏折 / 战略轨道受击演习直接调用） */
  public triggerOneShot(opts: {
    pos: THREE.Vector3;
    outwardDir: THREE.Vector3;
    radius: number;
    primaryHex: number;
    coreHex: number;
    duration?: number;
    isFlagship?: boolean;
    gridScale?: number;
  }): void {
    const sl = this.slots[this.cursor % this.slots.length];
    this.cursor = (this.cursor + 1) % this.slots.length;
    sl.active = true;
    sl.age = 0;
    sl.duration = opts.duration ?? 0.82;
    sl.baseRadius = opts.radius * 0.78;
    sl.targetRadius = opts.radius * 1.12;
    sl.isFlagship = !!opts.isFlagship;

    TMP_DIR.copy(opts.outwardDir).normalize();
    sl.mesh.visible = true;
    sl.mesh.position.copy(opts.pos).addScaledVector(TMP_DIR, -opts.radius * 0.16);
    sl.mesh.quaternion.setFromUnitVectors(UP_Y, TMP_DIR);
    sl.mesh.scale.setScalar(sl.baseRadius);
    (sl.mat.uniforms.uPrimaryColor.value as THREE.Color).setHex(opts.primaryHex);
    (sl.mat.uniforms.uCoreColor.value as THREE.Color).setHex(opts.coreHex);
    sl.mat.uniforms.uProgress.value = 0;
    sl.mat.uniforms.uAlpha.value = 1;
    sl.mat.uniforms.uGridScale.value = opts.gridScale ?? 7.2;
    sl.mat.uniforms.uIsFlagship.value = sl.isFlagship ? 1.0 : 0.0;
  }

  /** 推进自驱动护盾槽位（仅在使用 triggerOneShot 时调用） */
  public stepOneShots(dtSec: number): void {
    for (const sl of this.slots) {
      if (!sl.active) continue;
      sl.age += dtSec;
      const k = sl.age / Math.max(0.08, sl.duration);
      if (k >= 1) {
        sl.active = false;
        sl.mesh.visible = false;
        continue;
      }
      const scaleCurve = k < 0.20
        ? (0.76 + 0.24 * (1 - Math.pow(1 - k / 0.20, 3)))
        : (1.0 + (k - 0.20) * 0.18);
      const alphaCurve = k < 0.08
        ? (k / 0.08)
        : (k < 0.45 ? 1.0 : Math.pow(1 - (k - 0.45) / 0.55, 1.6));
      sl.mesh.scale.setScalar(sl.baseRadius * scaleCurve);
      sl.mat.uniforms.uProgress.value = k;
      sl.mat.uniforms.uAlpha.value = alphaCurve * 0.92;
    }
  }

  public clear(): void {
    for (const sl of this.slots) {
      sl.active = false;
      sl.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.sharedGeo.dispose();
    for (const sl of this.slots) sl.mat.dispose();
    this.slots.length = 0;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// 要塞共形球面六角护盾壳（严格贴合 45km 秃鹰之城球面曲率，彻底告别突兀的“凸起泡泡”！）
// ══════════════════════════════════════════════════════════════════════════════

const CONFORMAL_SHIELD_VERT = /* glsl */ `
  varying vec3 vObjDir;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  void main() {
    vObjDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CONFORMAL_SHIELD_FRAG = /* glsl */ `
  precision highp float;

  uniform vec4 uShieldHits[8];    // xyz = local unit hit dir, w = age sec (<0 inactive)
  uniform float uShieldDur[8];    // duration per slot
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uHexScale;

  varying vec3 vObjDir;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;

  vec2 hexCoords(vec2 p) {
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    return dot(a, a) < dot(b, b) ? a : b;
  }

  float hexDist(vec2 p) {
    p = abs(p);
    return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
  }

  void main() {
    vec3 dir = normalize(vObjDir);
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewDir);
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.2);

    vec3 totalCol = vec3(0.0);
    float totalAlpha = 0.0;

    for (int i = 0; i < 8; i++) {
      float age = uShieldHits[i].w;
      float dur = uShieldDur[i];
      if (age < 0.0 || dur <= 0.01 || age >= dur) continue;

      vec3 hDir = normalize(uShieldHits[i].xyz);
      float cosT = clamp(dot(dir, hDir), -1.0, 1.0);
      if (cosT < 0.80) continue; // 快速裁剪 >36° 外的片元

      float theta = acos(cosT);
      float maxTheta = 0.34;
      if (theta >= maxTheta) continue;

      float k = age / dur; // 0..1 生命周期
      float dp = theta / maxTheta; // 0(弹着点) .. 1(贴面护盾外缘)
      // 外缘严格平滑归零至 0.000，完全贴合球面、绝无生硬边界或鼓包！
      float rimZero = smoothstep(1.0, 0.24, dp);
      float timeEnv = k < 0.09
        ? (k / 0.09)
        : (k < 0.42 ? 1.0 : pow(max(0.0, 1.0 - (k - 0.42) / 0.58), 1.55));

      // 在弹着点切平面上构建正交基底，将精密六角蜂窝无缝贴合在球面上！
      vec3 upRef = abs(hDir.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 tU = normalize(cross(upRef, hDir));
      vec3 tV = normalize(cross(hDir, tU));
      vec3 rel = dir - hDir * cosT;
      vec2 hexUv = vec2(dot(rel, tU), dot(rel, tV)) * uHexScale;
      float hd = hexDist(hexCoords(hexUv));
      float hexLine = smoothstep(0.41, 0.492, hd);
      float hexCell = smoothstep(0.45, 0.12, hd);

      // 沿球面扩散的主/次同心偏折冲击波 + 瞬时炽白偏折微芯
      float ringPos1 = k * 1.18;
      float ringPos2 = max(0.0, k * 1.18 - 0.24);
      float r1 = exp(-pow((dp - ringPos1) / 0.115, 2.0));
      float r2 = exp(-pow((dp - ringPos2) / 0.14, 2.0)) * 0.46;
      float core = exp(-pow(dp / (0.14 + k * 0.08), 2.0)) * pow(max(0.0, 1.0 - k * 2.5), 1.5);

      // 六角蜂窝仅沿球面激波前沿与边缘高能亮起，呈现贴覆球体的高科技力场薄膜！
      float hexGlow = hexLine * (0.22 + r1 * 1.45 + r2 * 0.72 + core * 1.10 + fresnel * 0.65)
                    + hexCell * (r1 * 0.18 + core * 0.24);
      float field = hexGlow * 0.62 + r1 * 0.52 + r2 * 0.24 + fresnel * rimZero * 0.28;

      vec3 c = uPrimaryColor * field * 1.18
             + uCoreColor * (core * 1.45 + r1 * hexLine * 0.72);
      float a = clamp((hexGlow * 0.48 + r1 * 0.42 + r2 * 0.18 + core * 0.72) * rimZero * timeEnv, 0.0, 1.0);

      totalCol += c * a;
      totalAlpha = min(1.0, totalAlpha + a);
    }

    if (totalAlpha <= 0.004) discard;
    gl_FragColor = vec4(totalCol, totalAlpha);
  }
`;

interface ConformalHitSlot {
  dir: THREE.Vector3;
  age: number;
  duration: number;
  active: boolean;
}

/**
 * 贴合要塞本体球面曲率的共形六角护盾壳（R = fortRadius * 1.018）：
 * 无论正视还是掠射侧视，护盾均如一层贴附在 45km 要塞球体表面的力场薄膜，绝不凸起鼓包！
 */
export class FortressConformalShield3D {
  public readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly slots: ConformalHitSlot[] = [];
  private cursor = 0;

  constructor(opts: { fortRadius: number; primaryHex?: number; coreHex?: number; hexScale?: number }) {
    const vecs: THREE.Vector4[] = [];
    const durs: number[] = [];
    for (let i = 0; i < MAX_LIQUID_HITS; i++) {
      vecs.push(new THREE.Vector4(0, 1, 0, -1));
      durs.push(0.9);
      this.slots.push({ dir: new THREE.Vector3(0, 1, 0), age: -1, duration: 0.9, active: false });
    }

    this.mat = new THREE.ShaderMaterial({
      vertexShader: CONFORMAL_SHIELD_VERT,
      fragmentShader: CONFORMAL_SHIELD_FRAG,
      uniforms: {
        uShieldHits: { value: vecs },
        uShieldDur: { value: durs },
        uPrimaryColor: { value: new THREE.Color(opts.primaryHex ?? 0x38bdf8) },
        uCoreColor: { value: new THREE.Color(opts.coreHex ?? 0xe0f2fe) },
        uHexScale: { value: opts.hexScale ?? 38.0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });

    // 与要塞同心、仅高出表皮 1.8% 的高精度球壳，完美贴合球面曲率！
    const geo = new THREE.SphereGeometry(opts.fortRadius * 1.018, 84, 56);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
  }

  public triggerHit(localDir: THREE.Vector3, duration = 0.95): void {
    const sl = this.slots[this.cursor % this.slots.length];
    this.cursor = (this.cursor + 1) % this.slots.length;
    sl.dir.copy(localDir).normalize();
    sl.age = 0;
    sl.duration = duration;
    sl.active = true;
    this.mesh.visible = true;
    this.syncUniforms();
  }

  public update(dtSec: number): void {
    let anyActive = false;
    for (const sl of this.slots) {
      if (!sl.active) continue;
      sl.age += dtSec;
      if (sl.age >= sl.duration) {
        sl.active = false;
        sl.age = -1;
      } else {
        anyActive = true;
      }
    }
    this.mesh.visible = anyActive;
    if (anyActive) this.syncUniforms();
  }

  private syncUniforms(): void {
    const vecs = this.mat.uniforms.uShieldHits.value as THREE.Vector4[];
    const durs = this.mat.uniforms.uShieldDur.value as number[];
    for (let i = 0; i < this.slots.length; i++) {
      const sl = this.slots[i];
      if (sl.active) {
        vecs[i].set(sl.dir.x, sl.dir.y, sl.dir.z, sl.age);
        durs[i] = sl.duration;
      } else {
        vecs[i].w = -1;
        durs[i] = 0.9;
      }
    }
  }

  public clear(): void {
    for (const sl of this.slots) {
      sl.active = false;
      sl.age = -1;
    }
    this.mesh.visible = false;
    this.syncUniforms();
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// 战略轨道特写「敌火齐射模拟受击」控制器（同时服务伊谢尔伦液态金属波纹 & 秃鹰之城波纹+装甲护盾）
// ══════════════════════════════════════════════════════════════════════════════

interface SimBeam {
  origin: THREE.Vector3;
  hitPos: THREE.Vector3;
  hitDir: THREE.Vector3;
  age: number;
  flightDur: number;
  lingerDur: number;
  impactFired: boolean;
  color: THREE.Color;
  spawnArmorShield: boolean;
}

export class FortressBarrageSim3D {
  public readonly root = new THREE.Group();
  private shields: ShipShieldPool3D;
  private beamPosArr: Float32Array;
  private beamColArr: Float32Array;
  private beamLines: THREE.LineSegments;
  private beams: SimBeam[] = [];
  private active = false;
  private seqTime = 0;
  private nextVolleyAt = 0;
  private totalDuration = 7.5;
  private fortRadius = 128;
  private fortCenter = new THREE.Vector3();
  private mode: 'iserlohn' | 'geiersburg' = 'iserlohn';
  private onImpactCb: ((localDir: THREE.Vector3, strength: number) => void) | null = null;
  private hitPoints: LiquidHitPoint[] = [];

  constructor() {
    this.shields = new ShipShieldPool3D(16);
    this.root.add(this.shields.group);

    this.beamPosArr = new Float32Array(32 * 2 * 3);
    this.beamColArr = new Float32Array(32 * 2 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.beamPosArr, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.beamColArr, 3));
    this.beamLines = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.beamLines.frustumCulled = false;
    this.root.add(this.beamLines);
  }

  public isActive(): boolean {
    return this.active || this.beams.length > 0;
  }

  public getHitPoints(): readonly LiquidHitPoint[] {
    return this.hitPoints;
  }

  public startDemo(opts: {
    mode: 'iserlohn' | 'geiersburg';
    fortRadius: number;
    fortCenter?: THREE.Vector3;
    cameraDir?: THREE.Vector3;
    onImpact?: (localDir: THREE.Vector3, strength: number) => void;
  }): void {
    this.mode = opts.mode;
    this.fortRadius = opts.fortRadius;
    this.fortCenter.copy(opts.fortCenter ?? new THREE.Vector3(0, 0, 0));
    this.onImpactCb = opts.onImpact ?? null;
    this.active = true;
    this.seqTime = 0;
    this.nextVolleyAt = 1.05;
    this.beams.length = 0;
    this.spawnVolley(opts.cameraDir, 2, 0);
  }

  private volleyIdx = 0;

  private spawnVolley(cameraDir: THREE.Vector3 | undefined, count: number, idxOverride?: number): void {
    const faceDir = cameraDir && cameraDir.lengthSq() > 1e-4
      ? cameraDir.clone().normalize()
      : new THREE.Vector3(0.25, 0.15, 0.95).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), faceDir);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    else right.normalize();
    const up = new THREE.Vector3().crossVectors(faceDir, right).normalize();

    // 错落分布于正面半球四个清晰象限，避免波纹互相糊成一团，每处受击波纹层次分明！
    const slots: Array<[number, number]> = [
      [-0.36, 0.22],
      [0.30, -0.18],
      [-0.18, -0.32],
      [0.34, 0.28],
      [0.04, 0.06],
      [-0.42, -0.05],
    ];
    if (idxOverride !== undefined) this.volleyIdx = idxOverride;

    for (let i = 0; i < count; i++) {
      const [sx, sy] = slots[(this.volleyIdx++) % slots.length];
      const rx = sx + (Math.random() - 0.5) * 0.16;
      const ry = sy + (Math.random() - 0.5) * 0.14;
      const hitDir = faceDir.clone()
        .addScaledVector(right, rx)
        .addScaledVector(up, ry)
        .normalize();
      const hitPos = this.fortCenter.clone().addScaledVector(hitDir, this.fortRadius * 1.005);

      const approachDir = hitDir.clone()
        .addScaledVector(right, (rx < 0 ? -0.55 : 0.45) + (Math.random() - 0.5) * 0.25)
        .addScaledVector(up, (ry < 0 ? -0.35 : 0.35) + (Math.random() - 0.5) * 0.2)
        .normalize();
      const origin = hitPos.clone().addScaledVector(approachDir, this.fortRadius * 4.4);

      const isEmpBeam = this.mode === 'iserlohn' ? (Math.random() < 0.78) : (Math.random() < 0.22);
      const col = new THREE.Color(isEmpBeam ? 0xffc857 : 0x38bdf8);

      this.beams.push({
        origin,
        hitPos,
        hitDir,
        age: -i * 0.22,
        flightDur: 0.22,
        lingerDur: 0.28,
        impactFired: false,
        color: col,
        // 秃鹰之城改为由 GeiersburgFortressRig 自带共形球面护盾承接（通过 onImpact 回调触发），绝不再在表面生成凸起泡泡！
        spawnArmorShield: false,
      });
    }
  }

  public update(elapsedSec: number, dtSec: number, cameraDir?: THREE.Vector3): void {
    if (this.active) {
      this.seqTime += dtSec;
      if (this.seqTime >= this.nextVolleyAt && this.seqTime < this.totalDuration - 1.2) {
        this.spawnVolley(cameraDir, 2);
        this.nextVolleyAt = this.seqTime + 1.15;
      }
      if (this.seqTime >= this.totalDuration) {
        this.active = false;
      }
    }

    let seg = 0;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dtSec;
      if (b.age < 0) continue;
      if (b.age >= b.flightDur + b.lingerDur) {
        this.beams.splice(i, 1);
        continue;
      }

      if (!b.impactFired && b.age >= b.flightDur) {
        b.impactFired = true;
        const strength = 0.85 + Math.random() * 0.45;
        this.hitPoints.push({
          dirX: b.hitDir.x,
          dirY: b.hitDir.y,
          dirZ: b.hitDir.z,
          hitAtSec: elapsedSec,
          strength,
        });
        if (this.hitPoints.length > MAX_LIQUID_HITS) this.hitPoints.shift();
        this.onImpactCb?.(b.hitDir, strength);

        if (b.spawnArmorShield) {
          this.shields.triggerOneShot({
            pos: b.hitPos,
            outwardDir: b.hitDir,
            radius: this.fortRadius * 0.26,
            primaryHex: 0x38bdf8,
            coreHex: 0xe0f2fe,
            duration: 0.92,
            isFlagship: true,
            gridScale: 8.5,
          });
        }
      }

      if (seg < 32) {
        const headT = Math.min(1, b.age / b.flightDur);
        const tailT = Math.max(0, (b.age - 0.14) / (b.flightDur + b.lingerDur - 0.14));
        const fade = b.age < b.flightDur ? 1.0 : Math.max(0, 1 - (b.age - b.flightDur) / b.lingerDur);

        const p0x = THREE.MathUtils.lerp(b.origin.x, b.hitPos.x, tailT);
        const p0y = THREE.MathUtils.lerp(b.origin.y, b.hitPos.y, tailT);
        const p0z = THREE.MathUtils.lerp(b.origin.z, b.hitPos.z, tailT);
        const p1x = THREE.MathUtils.lerp(b.origin.x, b.hitPos.x, headT);
        const p1y = THREE.MathUtils.lerp(b.origin.y, b.hitPos.y, headT);
        const p1z = THREE.MathUtils.lerp(b.origin.z, b.hitPos.z, headT);

        const o = seg * 6;
        this.beamPosArr[o] = p0x; this.beamPosArr[o + 1] = p0y; this.beamPosArr[o + 2] = p0z;
        this.beamPosArr[o + 3] = p1x; this.beamPosArr[o + 4] = p1y; this.beamPosArr[o + 5] = p1z;
        this.beamColArr[o] = b.color.r * fade * 0.35;
        this.beamColArr[o + 1] = b.color.g * fade * 0.35;
        this.beamColArr[o + 2] = b.color.b * fade * 0.35;
        this.beamColArr[o + 3] = Math.min(1, b.color.r * 1.2) * fade;
        this.beamColArr[o + 4] = Math.min(1, b.color.g * 1.2) * fade;
        this.beamColArr[o + 5] = Math.min(1, b.color.b * 1.2) * fade;
        seg++;
      }
    }

    // 清理过期的波纹点
    while (this.hitPoints.length > 0 && elapsedSec - this.hitPoints[0].hitAtSec > 3.4) {
      this.hitPoints.shift();
    }

    this.beamLines.geometry.setDrawRange(0, seg * 2);
    (this.beamLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.beamLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.shields.stepOneShots(dtSec);
  }

  public reset(): void {
    this.active = false;
    this.beams.length = 0;
    this.hitPoints.length = 0;
    this.shields.clear();
    this.beamLines.geometry.setDrawRange(0, 0);
  }

  public dispose(): void {
    this.shields.dispose();
    this.beamLines.geometry.dispose();
    (this.beamLines.material as THREE.Material).dispose();
  }
}
