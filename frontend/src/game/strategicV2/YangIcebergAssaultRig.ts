/**
 * strategicV2/YangIcebergAssaultRig.ts — 杨威利奇策「宇宙冰块高速撞击摧毁女神的首饰（救国军事会议镇压战 · UC797.5）」
 *
 * 1:1 复刻田中芳树原著 + 《Die Neue These》新版动画（对标用户上传参考图 2 & 图 3）：
 *  1. 加载 Blender 5.3 精雕的 `yang_ice_missile.glb`（12 块巨型棱面宇宙冰岩 + 暗钢红环光学引导头 + 7 联重装推进喷口）；
 *  2. 冰岩本体采用定制「蓝宝石裂纹冰川次表面散射 Shader」（受女神首饰炮击时表层泛起炽白汽化高光）；
 *  3. 尾部挂载三层边缘严格归零的「亚光速青白推进尾焰 + 冰雾羽流」，飞行期伴随 140 道高速深空星线拉满速度感；
 *  4. 完整 22.0 秒四幕电影级运镜演出：
 *     - 第一幕 (0.0~5.6s) ：贴体超高速追踪特写（1:1 复刻图 2/3，紧跟 1 号领航冰块，背景 11 块冰块拖拽炽蓝长尾焰极速并进！）
 *     - 第二幕 (5.6~11.2s)：俯冲广角全景 · 女神的首饰 12 卫星绝望全力齐射反击 → 冰块表层剧烈汽化蒸汽散射激光、势不可挡压境！
 *     - 第三幕 (11.2~15.6s)：高空宏阔全景 · 12 块推进冰块几乎同步狠狠撞穿全部 12 颗女神首饰 → 刺眼闪光 + 12 团体积巨爆 + 冲击波环 + 卫星环彻底粉碎！
 *     - 第四幕 (15.6~22.0s)：轨道废墟缓推滑镜 · 12 颗卫星化为 500+ 块翻滚金属残骸与冰晶碎屑带缓缓漂浮于海尼森上空！
 */

import * as THREE from 'three';
import yangIceUrl from '../../assets/scene/yang_ice_missile.glb?url';
import { cloneCachedGltfScene } from './gltfAssetCache';
import { createWeatheredMetalMaterial } from './weatheredMetalPBR';

export type YangIceAssaultPhase = 'idle' | 'hero_cruise' | 'counterfire_dive' | 'impact_annihilation' | 'ruins_aftermath';

export interface YangIceAssaultStatus {
  active: boolean;
  phase: YangIceAssaultPhase;
  label: string;
  progress: number;
  destroyedCount: number;
  cameraPos: THREE.Vector3 | null;
  cameraLook: THREE.Vector3 | null;
  shake: number;
  flashBoost: number;
  /** 每帧传给 ArtemisNecklaceRig 的 12 颗卫星态势（瞄准目标位置、是否开火、是否已摧毁） */
  satTargets: THREE.Vector3[];
  satDestroyed: boolean[];
  satCounterFireIntensity: number;
}

interface IceMissileNode {
  index: number;
  group: THREE.Group;
  modelRoot: THREE.Group | null;
  iceMat: THREE.ShaderMaterial | null;
  redRingMats: THREE.MeshStandardMaterial[];
  plumeGroup: THREE.Group;
  plumeMats: THREE.ShaderMaterial[];
  startPos: THREE.Vector3;
  targetSatPos: THREE.Vector3;
  pos: THREE.Vector3;
  velDir: THREE.Vector3;
  scale: number;
  impactTime: number;
  impacted: boolean;
  spinSpeed: number;
  spinAngle: number;
  steamCd: number;
}

interface ExplosionSlot {
  fireMesh: THREE.Mesh;
  fireMat: THREE.ShaderMaterial;
  flashMesh: THREE.Mesh;
  flashMat: THREE.ShaderMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  duration: number;
  center: THREE.Vector3;
  normal: THREE.Vector3;
}

interface SteamPuffSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  duration: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  maxScale: number;
}

interface CounterBeamSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  duration: number;
}

interface DebrisPiece {
  active: boolean;
  isIce: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: THREE.Vector3;
  age: number;
}

const ICE_COUNT = 12;
const MAX_STEAM_PUFFS = 72;
const MAX_COUNTER_BEAMS = 24;
const DEBRIS_METAL_COUNT = 264;
const DEBRIS_ICE_COUNT = 240;
const STREAK_COUNT = 140;
const UP_Y = new THREE.Vector3(0, 1, 0);
const FWD_Z = new THREE.Vector3(0, 0, 1);

/** 蓝宝石宇宙冰川晶体 Shader（深邃冰蓝次表面透光 + 白色锐利裂纹脉络 + 激光汽化表层发白闪光，1:1 还原图 2！） */
function createGlacialIceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.45, 0.72, 0.52).normalize() },
      uTime: { value: 0 },
      uSteamHeat: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vObjPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uSteamHeat;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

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
      float ridge(vec3 p) { return 1.0 - abs(n3(p) * 2.0 - 1.0); }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        // 多层锐利冰川棱脊与白色裂纹脉络（1:1 复刻图 2 深蓝宝石透光冰体 + 锋利冰裂白脉！）
        float crack1 = pow(ridge(vObjPos * 5.2 + vec3(1.2, 3.4, 0.7)), 6.2);
        float crack2 = pow(ridge(vObjPos * 11.5 - vec3(2.1, 0.8, 4.3)), 7.2);
        float facetN = n3(vObjPos * 7.4);
        float vein   = clamp(crack1 * 1.15 + crack2 * 0.90, 0.0, 1.0);

        // 在片元级微扰法线模拟真实碎冰棱面反光，告别死板三角面！
        vec3 nJit = vec3(
          n3(vObjPos * 14.0 + vec3(1.0, 0.0, 0.0)) - 0.5,
          n3(vObjPos * 14.0 + vec3(0.0, 1.0, 0.0)) - 0.5,
          n3(vObjPos * 14.0 + vec3(0.0, 0.0, 1.0)) - 0.5
        ) * 0.32;
        N = normalize(N + nJit);

        float ndl = max(dot(N, L), 0.0);
        float wrapLit = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
        float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.5);
        float spec = pow(max(dot(N, H), 0.0), 56.0);

        // 冰尾靠近蓝色推进喷口处被强烈青蓝尾焰从内部照亮透射（图 2 尾部梦幻冰蓝内发光！）
        float rearGlow = smoothstep(0.10, -1.15, vObjPos.z);

        vec3 deepSapphire = vec3(0.04, 0.11, 0.30);
        vec3 glacierBlue  = vec3(0.18, 0.44, 0.84);
        vec3 iceWhite     = vec3(0.84, 0.93, 1.00);

        vec3 base = mix(deepSapphire, glacierBlue, 0.18 + wrapLit * 0.56 + facetN * 0.24);
        base = mix(base, iceWhite, vein * 0.82);

        vec3 col = base * (0.16 + ndl * 0.94)
                 + vec3(0.82, 0.94, 1.0) * spec * 1.05
                 + vec3(0.35, 0.72, 1.0) * fresnel * 0.62
                 + vec3(0.22, 0.72, 1.0) * rearGlow * (0.48 + vein * 0.65);

        // 遭受女神首饰激光轰击时表层瞬间过热汽化白青辉耀
        if (uSteamHeat > 0.01) {
          float boil = 0.72 + 0.28 * sin(uTime * 28.0 + vObjPos.z * 9.0);
          col += mix(vec3(0.42, 0.88, 1.0), vec3(1.0), vein) * uSteamHeat * boil * 0.68;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** 亚光速冰蓝推进尾焰锥 Shader（严格边缘归零 0.000，带高速等离子激波条纹，1:1 复刻图 2 & 图 3 长尾焰！） */
function createSupersonicPlumeMaterial(opts: {
  coreHex: number;
  edgeHex: number;
  speed: number;
  opacity: number;
  edgePower: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uCoreColor: { value: new THREE.Color(opts.coreHex) },
      uEdgeColor: { value: new THREE.Color(opts.edgeHex) },
      uSpeed: { value: opts.speed },
      uOpacity: { value: opts.opacity },
      uEdgePower: { value: opts.edgePower },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform float uEdgePower;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        // vUv.y: 1.0 在推进喷口处 -> 0.0 在尾焰最末端
        float along = vUv.y;
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
        float radialFade = pow(ndv, uEdgePower) * smoothstep(0.03, 0.28, ndv);
        float lenFade = smoothstep(0.0, 0.78, along) * smoothstep(1.0, 0.90, along);

        // 高速多股喷流纵纹 + 激波菱形脉动（1:1 复刻图 2/3 丝状高速尾焰！）
        float streak1 = 0.5 + 0.5 * sin(vUv.x * 37.699 + along * 5.0 - uTime * uSpeed * 0.45);
        float streak2 = 0.5 + 0.5 * sin(vUv.x * 75.398 - along * 11.0 + uTime * uSpeed * 0.85);
        float pulse = 0.78 + 0.22 * sin(along * 26.0 + uTime * uSpeed);
        float ribbons = 0.55 + 0.30 * streak1 + 0.15 * streak2;

        float coreHot = pow(along, 1.8) * pow(ndv, 1.6);
        vec3 col = mix(uEdgeColor, uCoreColor, clamp(coreHot * 1.25 + streak1 * 0.22, 0.0, 1.0));
        float alpha = radialFade * lenFade * ribbons * pulse * uOpacity * uIntensity;
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(col * (1.25 + coreHot * 0.9), clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/** 撞击瞬间零硬边巨型星芒闪光（边缘衰减至 0.000） */
function createImpactStarFlashMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0 },
      uTint: { value: new THREE.Color(0x93c5fd) },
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
      uniform float uIntensity;
      uniform vec3 uTint;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float edge = smoothstep(1.0, 0.12, r);
        float core = exp(-r * r * 24.0);
        float halo = exp(-r * r * 4.2) * edge * edge;
        float hRay = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 1.6) * edge;
        float vRay = exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 2.2) * edge * 0.72;
        vec3 col = (vec3(1.0) * (core * 2.2 + (hRay + vRay) * 0.85) + uTint * (halo * 1.35 + (hRay + vRay) * 1.1)) * uIntensity;
        float a = clamp((core + halo * 0.75 + (hRay + vRay) * 0.8) * uIntensity, 0.0, 1.0);
        if (a <= 0.004) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 撞击体积等离子巨爆火球 / 冰晶蒸汽羽流共享径向归零 Shader */
function createVolumetricCloudMat(defaultHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(defaultHex) },
      uHotColor: { value: new THREE.Color(0xffffff) },
      uProgress: { value: 0 },
      uDensity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uHotColor;
      uniform float uProgress;
      uniform float uDensity;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
        float edgeZero = smoothstep(0.05, 0.52, ndv);
        float core = pow(ndv, 4.6) * (1.0 - uProgress * 0.50);
        float halo = pow(ndv, 2.2) * edgeZero * 0.36;
        float fade = pow(max(0.0, 1.0 - uProgress), 1.45);
        vec3 col = mix(uColor, uHotColor, clamp(core * 1.35, 0.0, 1.0));
        float a = clamp((core * 1.15 + halo) * fade * edgeZero * uDensity, 0.0, 0.92);
        if (a <= 0.005) discard;
        gl_FragColor = vec4(col * (1.05 + core * 0.45), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 撞击平面扩散冲击波光环 Shader（边缘严格平滑归零） */
function createShockRingMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color(0x7dd3fc) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ringR = 0.18 + uProgress * 0.78;
        float width = 0.095 * (1.0 - uProgress * 0.35);
        float band = exp(-pow((r - ringR) / max(0.02, width), 2.0));
        float outerZero = smoothstep(1.0, 0.86, r);
        float fade = pow(max(0.0, 1.0 - uProgress), 1.25);
        vec3 col = mix(uColor, vec3(1.0, 0.96, 0.86), band * (1.0 - uProgress * 0.6));
        float a = band * outerZero * fade * 0.95;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(col * 1.5, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/** 女神首饰垂死反击高能激光圆柱 Shader */
function createCounterBeamMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(0xffffff) },
      uOuterColor: { value: new THREE.Color(0x38bdf8) },
      uAlpha: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      uniform float uAlpha;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
        float core = pow(ndv, 2.2);
        float edge = smoothstep(0.04, 0.34, ndv);
        float endFade = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        vec3 col = mix(uOuterColor, uCoreColor, core);
        float a = (core * 0.95 + edge * 0.45) * endFade * uAlpha;
        if (a <= 0.005) discard;
        gl_FragColor = vec4(col * 1.5, clamp(a, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export class YangIcebergAssaultRig {
  public readonly root = new THREE.Group();

  private protoScene: THREE.Group | null = null;
  private iceNodes: IceMissileNode[] = [];
  private explosions: ExplosionSlot[] = [];
  private steamPuffs: SteamPuffSlot[] = [];
  private steamCursor = 0;
  private counterBeams: CounterBeamSlot[] = [];
  private beamCursor = 0;

  // 12 颗卫星被彻底粉碎后的金属残骸 + 炸裂冰晶碎屑 InstancedMesh
  private debrisMetalMesh: THREE.InstancedMesh;
  private debrisIceMesh: THREE.InstancedMesh;
  private debrisPieces: DebrisPiece[] = [];
  private debrisDummy = new THREE.Object3D();

  // 第一/二幕超高速星流速度线（强化亚光速压迫感！）
  private streakLines: THREE.LineSegments;
  private streakPosArr: Float32Array;
  private streakSeeds: Array<{ ox: number; oy: number; oz: number; speed: number; len: number }> = [];

  private sharedCloudGeo: THREE.BufferGeometry;
  private sharedFlashGeo: THREE.BufferGeometry;
  private sharedRingGeo: THREE.BufferGeometry;
  private sharedBeamGeo: THREE.BufferGeometry;
  private sharedPlumeGeos: THREE.BufferGeometry[] = [];
  private sharedSteelMat: THREE.MeshStandardMaterial;
  private sharedDarkMat: THREE.MeshStandardMaterial;

  private active = false;
  private seqTime = 0;
  private readonly totalDuration = 22.0;
  private planetCenter = new THREE.Vector3(0, -106, 0);
  private satTargets: THREE.Vector3[] = [];
  private satDestroyed: boolean[] = new Array(ICE_COUNT).fill(false);
  private destroyedCount = 0;
  private nextCounterVolleyAt = 0;

  private camPosCur = new THREE.Vector3();
  private camLookCur = new THREE.Vector3();
  private camInited = false;
  private disposed = false;

  constructor() {
    this.sharedCloudGeo = new THREE.SphereGeometry(1, 20, 14);
    this.sharedFlashGeo = new THREE.PlaneGeometry(2, 2);
    this.sharedRingGeo = new THREE.PlaneGeometry(2, 2);
    this.sharedBeamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    this.sharedBeamGeo.translate(0, 0.5, 0);

    // 三层嵌套推进尾焰锥（沿 -Z 延伸，匹配 Blender 冰块尾部！）
    const plumeSpecs = [
      { rRear: 0.42, rNozzle: 0.36, len: 8.8 },
      { rRear: 1.05, rNozzle: 0.52, len: 11.4 },
      { rRear: 1.85, rNozzle: 0.72, len: 13.8 },
    ];
    for (const ps of plumeSpecs) {
      // CylinderGeometry default top (+Y, uv.y=1) -> bottom (-Y, uv.y=0)
      // RotateX(+PI/2): +Y -> +Z (nozzle), -Y -> -Z (tail tip!)
      const g = new THREE.CylinderGeometry(ps.rNozzle, ps.rRear, ps.len, 22, 1, true);
      g.rotateX(Math.PI * 0.5);
      g.translate(0, 0, -1.12 - ps.len * 0.5);
      this.sharedPlumeGeos.push(g);
    }

    this.sharedDarkMat = createWeatheredMetalMaterial({
      color: 0x222833,
      metalness: 0.72,
      roughnessMin: 0.36,
      roughnessMax: 0.72,
      triplanarScale: 6.5,
      panelContrast: 0.68,
      grimeStrength: 0.52,
      bumpStrength: 0.55,
      wearTintHex: 0x64748b,
      grimeTintHex: 0x090d14,
    });
    this.sharedSteelMat = createWeatheredMetalMaterial({
      color: 0x4b5a6e,
      metalness: 0.66,
      roughnessMin: 0.40,
      roughnessMax: 0.76,
      triplanarScale: 6.0,
      panelContrast: 0.74,
      grimeStrength: 0.44,
      bumpStrength: 0.60,
      wearTintHex: 0xaabbd0,
      grimeTintHex: 0x111827,
    });

    // 1. 预创建 12 颗卫星专属爆炸槽（巨爆火球 + 星芒闪光 + 扩散冲击波环）
    for (let i = 0; i < ICE_COUNT; i++) {
      const fireMat = createVolumetricCloudMat(0xff9b38);
      const fireMesh = new THREE.Mesh(this.sharedCloudGeo, fireMat);
      fireMesh.visible = false;
      fireMesh.renderOrder = 18;

      const flashMat = createImpactStarFlashMat();
      const flashMesh = new THREE.Mesh(this.sharedFlashGeo, flashMat);
      flashMesh.visible = false;
      flashMesh.renderOrder = 20;

      const ringMat = createShockRingMat();
      const ringMesh = new THREE.Mesh(this.sharedRingGeo, ringMat);
      ringMesh.visible = false;
      ringMesh.renderOrder = 17;

      this.root.add(fireMesh, flashMesh, ringMesh);
      this.explosions.push({
        fireMesh, fireMat, flashMesh, flashMat, ringMesh, ringMat,
        active: false, age: 0, duration: 3.8,
        center: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0),
      });
      this.satTargets.push(new THREE.Vector3());
    }

    // 2. 激光汽化冰雾羽流池
    for (let i = 0; i < MAX_STEAM_PUFFS; i++) {
      const mat = createVolumetricCloudMat(0x93c5fd);
      mat.uniforms.uHotColor.value.setHex(0xf0f9ff);
      const mesh = new THREE.Mesh(this.sharedCloudGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 15;
      this.root.add(mesh);
      this.steamPuffs.push({
        mesh, mat, active: false, age: 0, duration: 0.9,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), maxScale: 10,
      });
    }

    // 3. 女神首饰垂死反击高能激光束池
    for (let i = 0; i < MAX_COUNTER_BEAMS; i++) {
      const mat = createCounterBeamMat();
      const mesh = new THREE.Mesh(this.sharedBeamGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 14;
      this.root.add(mesh);
      this.counterBeams.push({ mesh, mat, active: false, age: 0, duration: 0.34 });
    }

    // 4. 爆炸后沿原卫星轨道缓漂的焦灼暗钛金属残骸 + 冰晶碎屑（肃杀真实废墟，彻底告别红蓝彩纸感！）
    const metalDebrisGeo = new THREE.IcosahedronGeometry(1.0, 0);
    metalDebrisGeo.scale(1.55, 0.28, 0.78);
    const metalDebrisMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: new THREE.Color(0x451a03),
      emissiveIntensity: 0.22,
      metalness: 0.82,
      roughness: 0.44,
      flatShading: true,
    });
    this.debrisMetalMesh = new THREE.InstancedMesh(metalDebrisGeo, metalDebrisMat, DEBRIS_METAL_COUNT);
    this.debrisMetalMesh.count = 0;
    this.debrisMetalMesh.frustumCulled = false;

    const iceDebrisGeo = new THREE.OctahedronGeometry(1.0, 0);
    iceDebrisGeo.scale(1.15, 0.68, 0.90);
    const iceDebrisMat = new THREE.MeshStandardMaterial({
      color: 0x9ec5fe,
      emissive: new THREE.Color(0x1d4ed8),
      emissiveIntensity: 0.25,
      metalness: 0.16,
      roughness: 0.22,
      transparent: true,
      opacity: 0.68,
      flatShading: true,
    });
    this.debrisIceMesh = new THREE.InstancedMesh(iceDebrisGeo, iceDebrisMat, DEBRIS_ICE_COUNT);
    this.debrisIceMesh.count = 0;
    this.debrisIceMesh.frustumCulled = false;
    this.root.add(this.debrisMetalMesh, this.debrisIceMesh);

    for (let i = 0; i < DEBRIS_METAL_COUNT + DEBRIS_ICE_COUNT; i++) {
      this.debrisPieces.push({
        active: false,
        isIce: i >= DEBRIS_METAL_COUNT,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1),
        age: 0,
      });
    }

    // 5. 亚光速突袭速度星线（第一幕/第二幕增强极速飞驰的视觉压迫感！）
    this.streakPosArr = new Float32Array(STREAK_COUNT * 2 * 3);
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPosArr, 3));
    this.streakLines = new THREE.LineSegments(
      streakGeo,
      new THREE.LineBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.streakLines.frustumCulled = false;
    this.streakLines.visible = false;
    this.root.add(this.streakLines);

    for (let i = 0; i < STREAK_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 18 + Math.random() * 145;
      this.streakSeeds.push({
        ox: Math.cos(a) * r,
        oy: Math.sin(a) * r,
        oz: (Math.random() - 0.5) * 320,
        speed: 380 + Math.random() * 340,
        len: 16 + Math.random() * 26,
      });
    }

    this.createTwelveIceSlots();
    this.root.visible = false;

    // 后台预加载 Blender 5.3 精雕推进冰块 GLB
    cloneCachedGltfScene(yangIceUrl).then((scene) => {
      if (this.disposed || !scene) return;
      this.protoScene = scene;
      this.mountIceModels();
    });
  }

  private createTwelveIceSlots(): void {
    for (let i = 0; i < ICE_COUNT; i++) {
      const group = new THREE.Group();
      const plumeGroup = new THREE.Group();
      const plumeMats: THREE.ShaderMaterial[] = [];
      const specs = [
        { coreHex: 0xffffff, edgeHex: 0xbae6fd, speed: 46, opacity: 0.96, edgePower: 1.55 },
        { coreHex: 0x93c5fd, edgeHex: 0x0284c7, speed: 34, opacity: 0.72, edgePower: 2.10 },
        { coreHex: 0x60a5fa, edgeHex: 0x1d4ed8, speed: 24, opacity: 0.38, edgePower: 2.85 },
      ];
      for (let k = 0; k < specs.length; k++) {
        const mat = createSupersonicPlumeMaterial(specs[k]);
        plumeMats.push(mat);
        const m = new THREE.Mesh(this.sharedPlumeGeos[k], mat);
        m.renderOrder = 12;
        plumeGroup.add(m);
      }
      group.add(plumeGroup);
      group.visible = false;
      this.root.add(group);

      this.iceNodes.push({
        index: i,
        group,
        modelRoot: null,
        iceMat: null,
        redRingMats: [],
        plumeGroup,
        plumeMats,
        startPos: new THREE.Vector3(),
        targetSatPos: new THREE.Vector3(),
        pos: new THREE.Vector3(),
        velDir: new THREE.Vector3(0, 0, 1),
        scale: i === 0 ? 7.4 : (6.2 + (i % 3) * 0.65),
        // 12 块冰块以雷霆万钧的 0.60s 链式同步撞穿全部 12 颗卫星！
        impactTime: 11.85 + (i === 0 ? 0.0 : ((i * 5) % 11) * 0.055),
        impacted: false,
        spinSpeed: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 4) * 0.08),
        spinAngle: i * 0.7,
        steamCd: 0.1 + (i % 5) * 0.08,
      });
    }
  }

  private mountIceModels(): void {
    if (!this.protoScene) return;
    for (const node of this.iceNodes) {
      if (node.modelRoot) continue;
      const clone = this.protoScene.clone(true);
      const iceMat = createGlacialIceMaterial();
      const redRingMats: THREE.MeshStandardMaterial[] = [];

      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mName = ((mesh.material as THREE.Material)?.name || '') + ' ' + obj.name;
        if (mName.includes('YangIce_GlacialBody') || obj.name.includes('YangIce_Body')) {
          mesh.material = iceMat;
        } else if (mName.includes('CrimsonRing') || obj.name.includes('RedRing')) {
          const rm = new THREE.MeshStandardMaterial({
            color: 0xff5a5a,
            emissive: new THREE.Color(0xff2233),
            emissiveIntensity: 3.4,
            roughness: 0.18,
            metalness: 0.15,
          });
          mesh.material = rm;
          redRingMats.push(rm);
        } else if (mName.includes('ThrusterCore') || obj.name.includes('_Core')) {
          mesh.material = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
        } else if (mName.includes('SensorLens')) {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0x050810,
            metalness: 0.9,
            roughness: 0.08,
          });
        } else if (mName.includes('DarkSteel') || obj.name.includes('Shroud') || obj.name.includes('Crossbar')) {
          mesh.material = this.sharedDarkMat;
        } else {
          mesh.material = this.sharedSteelMat;
        }
      });

      node.modelRoot = clone;
      node.iceMat = iceMat;
      node.redRingMats = redRingMats;
      node.group.add(clone);
    }
  }

  public isActive(): boolean {
    return this.active;
  }

  public trigger(opts: { planetCenter: THREE.Vector3; satPositions: THREE.Vector3[] }): boolean {
    if (this.active || opts.satPositions.length < ICE_COUNT) return false;
    this.reset();
    this.active = true;
    this.seqTime = 0;
    this.planetCenter.copy(opts.planetCenter);
    this.destroyedCount = 0;
    this.nextCounterVolleyAt = 5.4;
    this.camInited = false;

    // 计算 12 块巨型宇宙推进冰块自深空外围向 12 颗女神首饰卫星高速汇聚的拦截弹道！
    // 领航冰块 #0 沿清晰斜向俯冲走廊飞向 0 号卫星（第一幕贴体跟拍时背景可见其余 11 块冰块长尾焰并行呼啸，1:1 复刻图 3！）
    const formationDir = new THREE.Vector3(-0.34, 0.56, -0.75).normalize();
    const formRight = new THREE.Vector3().crossVectors(UP_Y, formationDir).normalize();
    const formUp = new THREE.Vector3().crossVectors(formationDir, formRight).normalize();

    for (let i = 0; i < ICE_COUNT; i++) {
      const node = this.iceNodes[i];
      const satPos = opts.satPositions[i].clone();
      node.targetSatPos.copy(satPos);
      node.impacted = false;
      node.spinAngle = i * 0.65;

      // 起点位于距离目标卫星 760~860u 的外太空高速编队集结区：
      // 第一幕特写领航冰块与背景群冰流星；第二幕 (t=5.6~11.2s) 全部 12 块冰块完整俯冲入镜、与女神首饰炮火正面硬碰！
      const spreadX = ((i % 4) - 1.5) * 32 + (i === 0 ? 0 : Math.sin(i * 2.1) * 18);
      const spreadY = (Math.floor(i / 4) - 1.0) * 26 + (i === 0 ? 0 : Math.cos(i * 1.7) * 16);
      const staggerZ = i === 0 ? 0 : ((i % 3) * 28 + 18);
      const startDist = 780 + staggerZ;

      node.startPos.copy(satPos)
        .addScaledVector(formationDir, startDist)
        .addScaledVector(formRight, i === 0 ? 0 : spreadX)
        .addScaledVector(formUp, i === 0 ? 0 : spreadY);
      node.pos.copy(node.startPos);
      node.velDir.subVectors(satPos, node.startPos).normalize();
      node.group.visible = true;
      node.group.scale.setScalar(node.scale);
      this.satTargets[i].copy(node.pos);
      this.satDestroyed[i] = false;
    }

    this.root.visible = true;
    return true;
  }

  private spawnSteamPuff(pos: THREE.Vector3, backwardDir: THREE.Vector3, scale: number): void {
    const sp = this.steamPuffs[this.steamCursor % this.steamPuffs.length];
    this.steamCursor = (this.steamCursor + 1) % this.steamPuffs.length;
    sp.active = true;
    sp.age = 0;
    sp.duration = 0.68 + Math.random() * 0.35;
    sp.maxScale = scale;
    sp.pos.copy(pos);
    sp.vel.copy(backwardDir).multiplyScalar(42 + Math.random() * 35);
    sp.vel.x += (Math.random() - 0.5) * 26;
    sp.vel.y += (Math.random() - 0.5) * 26;
    sp.vel.z += (Math.random() - 0.5) * 26;
    sp.mesh.visible = true;
    sp.mesh.position.copy(pos);
    sp.mesh.scale.setScalar(scale * 0.25);
    sp.mat.uniforms.uProgress.value = 0;
    sp.mat.uniforms.uDensity.value = 0.72;
  }

  private spawnCounterBeam(from: THREE.Vector3, to: THREE.Vector3, isCrimson: boolean): void {
    const cb = this.counterBeams[this.beamCursor % this.counterBeams.length];
    this.beamCursor = (this.beamCursor + 1) % this.counterBeams.length;
    cb.active = true;
    cb.age = 0;
    cb.duration = 0.30;

    const diff = to.clone().sub(from);
    const len = Math.max(1, diff.length());
    diff.divideScalar(len);

    cb.mesh.visible = true;
    cb.mesh.position.copy(from);
    cb.mesh.quaternion.setFromUnitVectors(UP_Y, diff);
    const rad = isCrimson ? 1.55 : 2.15;
    cb.mesh.scale.set(rad, len, rad);
    (cb.mat.uniforms.uOuterColor.value as THREE.Color).setHex(isCrimson ? 0xf43f5e : 0x38bdf8);
    cb.mat.uniforms.uAlpha.value = 1.0;
  }

  private triggerSatelliteDestruction(satIndex: number, pos: THREE.Vector3, impactDir: THREE.Vector3): void {
    this.satDestroyed[satIndex] = true;
    this.destroyedCount++;

    // 1. 巨爆火球 + 刺眼白青闪光 + 倾斜冲击波环
    const ex = this.explosions[satIndex];
    if (ex) {
      ex.active = true;
      ex.age = 0;
      ex.duration = 4.2;
      ex.center.copy(pos);
      ex.normal.copy(impactDir).normalize();

      ex.fireMesh.visible = true;
      ex.fireMesh.position.copy(pos);
      ex.fireMesh.scale.setScalar(12);
      ex.fireMat.uniforms.uProgress.value = 0;
      ex.fireMat.uniforms.uColor.value.setHex(satIndex % 2 === 0 ? 0xff9b38 : 0x38bdf8);
      ex.fireMat.uniforms.uHotColor.value.setHex(0xffffff);

      ex.flashMesh.visible = true;
      ex.flashMesh.position.copy(pos);
      ex.flashMesh.scale.setScalar(24);
      ex.flashMat.uniforms.uIntensity.value = 2.4;

      ex.ringMesh.visible = true;
      ex.ringMesh.position.copy(pos);
      ex.ringMesh.quaternion.setFromUnitVectors(FWD_Z, ex.normal);
      ex.ringMesh.scale.setScalar(10);
      ex.ringMat.uniforms.uProgress.value = 0;
    }

    // 2. 为该颗被彻底轰碎的卫星释放 22 块焦灼暗钢金属残骸 + 20 块晶莹冰晶碎片（紧凑环绕被毁轨道簇！）
    const metalStart = satIndex * 22;
    for (let k = 0; k < 22; k++) {
      const p = this.debrisPieces[metalStart + k];
      if (!p) continue;
      p.active = true;
      p.age = 0;
      const rndDir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      p.pos.copy(pos).addScaledVector(rndDir, 2 + Math.random() * 5);
      p.vel.copy(rndDir).multiplyScalar(9 + Math.random() * 20).addScaledVector(impactDir, 4 + Math.random() * 8);
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.rotVel.set((Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 3.2);
      const s = 0.75 + Math.random() * 1.65;
      p.scale.set(s, s * (0.55 + Math.random() * 0.65), s);
    }

    const iceStart = DEBRIS_METAL_COUNT + satIndex * 20;
    for (let k = 0; k < 20; k++) {
      const p = this.debrisPieces[iceStart + k];
      if (!p) continue;
      p.active = true;
      p.age = 0;
      const rndDir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      p.pos.copy(pos).addScaledVector(rndDir, 2 + Math.random() * 5);
      p.vel.copy(rndDir).multiplyScalar(12 + Math.random() * 24).addScaledVector(impactDir, 7 + Math.random() * 11);
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.rotVel.set((Math.random() - 0.5) * 3.8, (Math.random() - 0.5) * 3.8, (Math.random() - 0.5) * 3.8);
      const s = 0.55 + Math.random() * 1.25;
      p.scale.set(s, s, s);
    }
  }

  public update(elapsedSec: number, dtSec: number, latestSatPositions: THREE.Vector3[]): YangIceAssaultStatus {
    if (!this.active) {
      this.root.visible = false;
      return {
        active: false,
        phase: 'idle',
        label: '杨威利奇策 · 冰块突袭',
        progress: 0,
        destroyedCount: 0,
        cameraPos: null,
        cameraLook: null,
        shake: 0,
        flashBoost: 0,
        satTargets: this.satTargets,
        satDestroyed: this.satDestroyed,
        satCounterFireIntensity: 0,
      };
    }

    this.seqTime += dtSec;
    if (this.seqTime >= this.totalDuration) {
      this.reset();
      return {
        active: false,
        phase: 'idle',
        label: '杨威利奇策 · 冰块突袭',
        progress: 0,
        destroyedCount: 0,
        cameraPos: null,
        cameraLook: null,
        shake: 0,
        flashBoost: 0,
        satTargets: this.satTargets,
        satDestroyed: this.satDestroyed,
        satCounterFireIntensity: 0,
      };
    }

    const t = this.seqTime;
    const progress = Math.min(1, t / this.totalDuration);

    let phase: YangIceAssaultPhase = 'hero_cruise';
    let label = '1/4 · 杨威利奇策 · 12 块巨型推进冰块亚光速突袭！';
    let satCounterFireIntensity = 0;
    let shake = 0;
    let flashBoost = 0;

    if (t < 5.6) {
      phase = 'hero_cruise';
      label = '1/4 · 杨威利奇策 · 12 块推进冰块全速加速突袭！';
    } else if (t < 11.4) {
      phase = 'counterfire_dive';
      label = '2/4 · 女神的首饰全力炮击拦截 · 冰块汽化破防压境！';
      satCounterFireIntensity = Math.min(1, (t - 5.6) / 1.0);
      shake = 0.45 * satCounterFireIntensity;
    } else if (t < 15.6) {
      phase = 'impact_annihilation';
      label = this.destroyedCount < ICE_COUNT
        ? `3/4 · ⚡ 同步超高速撞击 · 摧毁女神的首饰 ${this.destroyedCount}/12！`
        : '3/4 · 💥 12 颗「女神的首饰」全数同步摧毁！';
      satCounterFireIntensity = t < 11.95 ? 1.0 : Math.max(0, 1 - (t - 11.95) * 2.2);
      if (t >= 11.82 && t <= 14.4) {
        const peak = Math.exp(-Math.pow((t - 12.22) / 0.55, 2.0));
        shake = peak * 8.5;
        // 克制的瞬时闪光增益，保留 12 团独立火焰巨爆与冲击波环层次、绝不整屏白糊！
        flashBoost = Math.exp(-Math.pow((t - 12.15) / 0.24, 2.0)) * 0.30;
      }
    } else {
      phase = 'ruins_aftermath';
      label = '4/4 · ★ 奇策奏效 · 女神的首饰化为轨道废墟（12/12 摧毁）';
    }

    // 1. 推进全部 12 块宇宙推进冰块（由缓至急的非线性加速曲线，末段速度感爆裂！）
    const underFire = t >= 5.5 && t <= 12.1;
    for (let i = 0; i < ICE_COUNT; i++) {
      const node = this.iceNodes[i];
      if (!node.impacted && latestSatPositions[i]) {
        node.targetSatPos.copy(latestSatPositions[i]);
      }

      if (node.impacted) {
        node.group.visible = false;
        continue;
      }

      if (t >= node.impactTime) {
        node.impacted = true;
        node.group.visible = false;
        this.triggerSatelliteDestruction(i, node.targetSatPos, node.velDir);
        continue;
      }

      // 加速度曲线：u^1.52 让前段高速稳进（清晰特写冰块构造），末段骤然提速狠砸卫星！
      const linU = Math.max(0, Math.min(1, t / node.impactTime));
      const accelU = Math.pow(linU, 1.52);
      node.pos.lerpVectors(node.startPos, node.targetSatPos, accelU);
      node.velDir.subVectors(node.targetSatPos, node.startPos).normalize();
      this.satTargets[i].copy(node.pos);

      node.group.visible = true;
      node.group.position.copy(node.pos);
      // 模型局部 +Z 为前端红环引导头，-Z 为 7 联推进尾焰！
      node.group.quaternion.setFromUnitVectors(FWD_Z, node.velDir);
      node.spinAngle += dtSec * node.spinSpeed;
      node.group.rotateZ(node.spinAngle);

      // 尾部推进尾焰随加速愈发炽烈修长！
      const plumeStretch = 0.85 + accelU * 0.95;
      node.plumeGroup.scale.set(1.0 + accelU * 0.18, 1.0 + accelU * 0.18, plumeStretch);
      for (const pm of node.plumeMats) {
        pm.uniforms.uTime.value = elapsedSec;
        pm.uniforms.uIntensity.value = 0.88 + accelU * 0.55;
      }
      if (node.iceMat) {
        node.iceMat.uniforms.uTime.value = elapsedSec;
        node.iceMat.uniforms.uSteamHeat.value = underFire ? (0.45 + 0.55 * Math.sin(elapsedSec * 14 + i) ** 2) : 0;
      }
      // 前端红环光学雷达随迫近加速闪烁锁定！
      const lockPulse = 2.6 + Math.sin(elapsedSec * (6 + accelU * 24) + i) * 1.4;
      for (const rm of node.redRingMats) rm.emissiveIntensity = lockPulse;

      // 第二幕遭受女神首饰炮击时，冰块表层持续汽化喷出翻涌的冰白水蒸气羽流（折射散射光束！）
      if (underFire) {
        node.steamCd -= dtSec;
        if (node.steamCd <= 0) {
          node.steamCd = 0.16 + Math.random() * 0.16;
          const puffPos = node.pos.clone().addScaledVector(node.velDir, node.scale * 0.45);
          this.spawnSteamPuff(puffPos, node.velDir.clone().negate(), node.scale * (1.8 + Math.random() * 1.1));
        }
      }
    }

    // 2. 第二幕 (5.4s ~ 11.9s)：女神的首饰 12 颗卫星拼死齐射反击高能光束，却全被冰块汽化羽流耗散！
    if (t >= this.nextCounterVolleyAt && t < 11.95) {
      this.nextCounterVolleyAt = t + 0.22;
      for (let k = 0; k < 5; k++) {
        const idx = Math.floor(Math.random() * ICE_COUNT);
        const node = this.iceNodes[idx];
        if (!node || node.impacted) continue;
        const satPos = latestSatPositions[idx] ?? node.targetSatPos;
        const hitOnIce = node.pos.clone()
          .addScaledVector(node.velDir, node.scale * 0.35)
          .add(new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6));
        this.spawnCounterBeam(satPos, hitOnIce, k % 2 === 0);
        this.spawnSteamPuff(hitOnIce, node.velDir.clone().negate(), node.scale * 2.2);
      }
    }

    // 3. 更新反击光束、汽化冰雾、12 处卫星巨爆与 504 块废墟残骸！
    for (const cb of this.counterBeams) {
      if (!cb.active) continue;
      cb.age += dtSec;
      const u = cb.age / cb.duration;
      if (u >= 1) { cb.active = false; cb.mesh.visible = false; continue; }
      cb.mat.uniforms.uAlpha.value = u < 0.14 ? (u / 0.14) : Math.pow(1 - (u - 0.14) / 0.86, 1.35);
    }

    for (const sp of this.steamPuffs) {
      if (!sp.active) continue;
      sp.age += dtSec;
      const u = sp.age / sp.duration;
      if (u >= 1) { sp.active = false; sp.mesh.visible = false; continue; }
      sp.pos.addScaledVector(sp.vel, dtSec);
      sp.mesh.position.copy(sp.pos);
      sp.mesh.scale.setScalar(sp.maxScale * (0.28 + Math.pow(u, 0.72) * 1.15));
      sp.mat.uniforms.uProgress.value = u;
    }

    for (const ex of this.explosions) {
      if (!ex.active) continue;
      ex.age += dtSec;
      const u = ex.age / ex.duration;
      if (u >= 1) {
        ex.active = false;
        ex.fireMesh.visible = false;
        ex.flashMesh.visible = false;
        ex.ringMesh.visible = false;
        continue;
      }
      // 12 团独立分明的体积巨爆火球（收紧尺度至 38u，杜绝 12 团重叠糊白！）
      const fireU = Math.min(1, ex.age / 2.6);
      ex.fireMesh.visible = fireU < 1;
      if (fireU < 1) {
        ex.fireMesh.scale.setScalar(8 + Math.pow(fireU, 0.48) * 32);
        ex.fireMat.uniforms.uProgress.value = fireU;
        ex.fireMat.uniforms.uDensity.value = 0.78;
      }
      // 锋利短促星芒耀斑（0.72s 内锐利爆发后迅速退散露出火球与碎片！）
      const flashU = Math.min(1, ex.age / 0.75);
      ex.flashMesh.visible = flashU < 1;
      if (flashU < 1) {
        ex.flashMesh.scale.setScalar(20 + Math.pow(flashU, 0.35) * 44);
        ex.flashMat.uniforms.uIntensity.value = Math.pow(1 - flashU, 1.8) * 1.45;
      }
      // 清晰交错的 12 圈冲击波光环（直径 72u，层次极锐！）
      const ringU = Math.min(1, ex.age / 1.85);
      ex.ringMesh.visible = ringU < 1;
      if (ringU < 1) {
        ex.ringMesh.scale.setScalar(10 + Math.pow(ringU, 0.55) * 64);
        ex.ringMat.uniforms.uProgress.value = ringU;
      }
    }

    // 更新 504 块焦灼暗钛残骸 + 冰晶碎片（强阻尼紧凑聚拢在破碎的卫星轨道带！）
    let mIdx = 0;
    let iIdx = 0;
    const damp = Math.exp(-dtSec * 0.96);
    for (const p of this.debrisPieces) {
      if (!p.active) continue;
      p.age += dtSec;
      p.vel.multiplyScalar(damp);
      p.pos.addScaledVector(p.vel, dtSec);
      p.rot.x += p.rotVel.x * dtSec;
      p.rot.y += p.rotVel.y * dtSec;
      p.rot.z += p.rotVel.z * dtSec;

      this.debrisDummy.position.copy(p.pos);
      this.debrisDummy.rotation.copy(p.rot);
      this.debrisDummy.scale.copy(p.scale);
      this.debrisDummy.updateMatrix();
      if (p.isIce) {
        if (iIdx < DEBRIS_ICE_COUNT) this.debrisIceMesh.setMatrixAt(iIdx++, this.debrisDummy.matrix);
      } else {
        if (mIdx < DEBRIS_METAL_COUNT) this.debrisMetalMesh.setMatrixAt(mIdx++, this.debrisDummy.matrix);
      }
    }
    this.debrisMetalMesh.count = mIdx;
    this.debrisMetalMesh.instanceMatrix.needsUpdate = true;
    this.debrisIceMesh.count = iIdx;
    this.debrisIceMesh.instanceMatrix.needsUpdate = true;

    // 4. 更新亚光速速度星线（第一幕围绕 1 号领航冰块飞驰，拉满速度感！）
    const showStreaks = t < 9.5;
    this.streakLines.visible = showStreaks;
    if (showStreaks) {
      const hero = this.iceNodes[0];
      const fwd = hero.velDir;
      const right = new THREE.Vector3().crossVectors(UP_Y, fwd).normalize();
      const up = new THREE.Vector3().crossVectors(fwd, right).normalize();
      const streakFade = t < 5.2 ? 0.52 : Math.max(0, (9.5 - t) / 4.3) * 0.42;
      (this.streakLines.material as THREE.LineBasicMaterial).opacity = streakFade;

      for (let i = 0; i < STREAK_COUNT; i++) {
        const st = this.streakSeeds[i];
        st.oz -= st.speed * dtSec;
        if (st.oz < -180) st.oz += 360;
        const p0 = hero.pos.clone()
          .addScaledVector(right, st.ox)
          .addScaledVector(up, st.oy)
          .addScaledVector(fwd, st.oz);
        const p1 = p0.clone().addScaledVector(fwd, -st.len);
        const o = i * 6;
        this.streakPosArr[o] = p0.x; this.streakPosArr[o + 1] = p0.y; this.streakPosArr[o + 2] = p0.z;
        this.streakPosArr[o + 3] = p1.x; this.streakPosArr[o + 4] = p1.y; this.streakPosArr[o + 5] = p1.z;
      }
      (this.streakLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 5. 四幕电影级运镜调度（贴体极速追踪 → 俯冲广角反击 → 高空全环巨爆 → 废墟轨道缓推！）
    const goalPos = new THREE.Vector3();
    const goalLook = new THREE.Vector3();
    let cutHard = false;

    const hero = this.iceNodes[0];
    const hFwd = hero.velDir;
    const hRight = new THREE.Vector3().crossVectors(UP_Y, hFwd).normalize();
    const hUp = new THREE.Vector3().crossVectors(hFwd, hRight).normalize();

    if (t < 5.6) {
      // 第一幕 (1:1 图 2 & 图 3 经典英雄构图)：1 号领航冰块居中偏左完整入画，
      // 暗钢红环引导头严格朝飞行方向正前、尾部 7 联推进喷口正后方喷出耀眼青白长尾焰，背景群冰呼啸并进！
      const u = t / 5.6;
      const distOut = THREE.MathUtils.lerp(42, 50, u);
      goalPos.copy(hero.pos)
        .addScaledVector(hFwd, 24.0 + u * 4.0)
        .addScaledVector(hRight, -distOut)
        .addScaledVector(hUp, 8.5 + u * 3.0);
      goalLook.copy(hero.pos)
        .addScaledVector(hFwd, -6.5)
        .addScaledVector(hRight, 4.5);
      if (!this.camInited) cutHard = true;
    } else if (t < 11.2) {
      // 第二幕：大广角俯冲全景！上方 12 块蓝尾焰推进冰块完整入镜高速压下，下方女神首饰 12 卫星绝望齐射 + 冰雾翻腾！
      if (t - dtSec < 5.6) cutHard = true;
      const u = (t - 5.6) / 5.6;
      goalPos.set(
        THREE.MathUtils.lerp(-185, -85, u),
        THREE.MathUtils.lerp(330, 305, u),
        THREE.MathUtils.lerp(540, 505, u),
      );
      goalLook.set(
        THREE.MathUtils.lerp(-82, -12, u),
        THREE.MathUtils.lerp(248, 128, u),
        THREE.MathUtils.lerp(-145, -18, u),
      );
    } else if (t < 15.6) {
      // 第三幕：高空宏伟俯瞰全景，完整锁定 12 颗女神首饰珍珠环同步爆毁的震撼大场面！
      const u = (t - 11.2) / 4.4;
      goalPos.set(
        THREE.MathUtils.lerp(-72, 48, u),
        THREE.MathUtils.lerp(290, 325, u),
        THREE.MathUtils.lerp(495, 520, u),
      );
      goalLook.set(0, 96, 0);
    } else {
      // 第四幕：尘埃落定，优雅缓速掠过海尼森破碎卫星废墟带！
      const u = (t - 15.6) / (this.totalDuration - 15.6);
      const ang = u * 0.42;
      goalPos.set(
        48 * Math.cos(ang) + 280 * Math.sin(ang),
        325 - u * 65,
        520 * Math.cos(ang) - 85 * Math.sin(ang),
      );
      goalLook.set(0, 96, 0);
    }

    if (cutHard || !this.camInited) {
      this.camPosCur.copy(goalPos);
      this.camLookCur.copy(goalLook);
      this.camInited = true;
    } else {
      const rate = Math.min(1, dtSec * (t < 5.6 ? 12.0 : 3.2));
      this.camPosCur.lerp(goalPos, rate);
      this.camLookCur.lerp(goalLook, rate);
    }

    return {
      active: true,
      phase,
      label,
      progress,
      destroyedCount: this.destroyedCount,
      cameraPos: this.camPosCur,
      cameraLook: this.camLookCur,
      shake,
      flashBoost,
      satTargets: this.satTargets,
      satDestroyed: this.satDestroyed,
      satCounterFireIntensity,
    };
  }

  public reset(): void {
    this.active = false;
    this.seqTime = 0;
    this.destroyedCount = 0;
    this.camInited = false;
    this.satDestroyed.fill(false);
    for (const node of this.iceNodes) {
      node.impacted = false;
      node.group.visible = false;
    }
    for (const ex of this.explosions) {
      ex.active = false;
      ex.fireMesh.visible = false;
      ex.flashMesh.visible = false;
      ex.ringMesh.visible = false;
    }
    for (const sp of this.steamPuffs) {
      sp.active = false;
      sp.mesh.visible = false;
    }
    for (const cb of this.counterBeams) {
      cb.active = false;
      cb.mesh.visible = false;
    }
    for (const p of this.debrisPieces) p.active = false;
    this.debrisMetalMesh.count = 0;
    this.debrisMetalMesh.instanceMatrix.needsUpdate = true;
    this.debrisIceMesh.count = 0;
    this.debrisIceMesh.instanceMatrix.needsUpdate = true;
    this.streakLines.visible = false;
    this.root.visible = false;
  }

  public dispose(): void {
    this.disposed = true;
    this.reset();
    this.sharedCloudGeo.dispose();
    this.sharedFlashGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedBeamGeo.dispose();
    for (const g of this.sharedPlumeGeos) g.dispose();
    this.sharedDarkMat.dispose();
    this.sharedSteelMat.dispose();
    for (const n of this.iceNodes) {
      n.iceMat?.dispose();
      for (const m of n.plumeMats) m.dispose();
      for (const r of n.redRingMats) r.dispose();
    }
    for (const ex of this.explosions) {
      ex.fireMat.dispose();
      ex.flashMat.dispose();
      ex.ringMat.dispose();
    }
    for (const sp of this.steamPuffs) sp.mat.dispose();
    for (const cb of this.counterBeams) cb.mat.dispose();
    this.debrisMetalMesh.geometry.dispose();
    (this.debrisMetalMesh.material as THREE.Material).dispose();
    this.debrisIceMesh.geometry.dispose();
    (this.debrisIceMesh.material as THREE.Material).dispose();
    this.streakLines.geometry.dispose();
    (this.streakLines.material as THREE.Material).dispose();
  }
}
