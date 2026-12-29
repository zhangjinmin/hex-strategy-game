/**
 * strategicV2/HologramAdjutant3D.ts — 科幻电影级 3D 全息投影副官渲染与骨骼动画引擎
 *
 * 视觉与工程特性：
 * 1. 底部投影仪底座：加载 Blender 5.3 精工建模的 `holo_projector_pedestal.glb` + 体积指数衰减投射光锥 + 双层反旋全息刻度环 + 上升光尘粒子；
 * 2. 条纹切片全息着色器：通过 `onBeforeCompile` 注入 GPU 骨骼蒙皮管线（100% 原生兼容 GLB 多动作 & FBX 骨骼动画），
 *    在世界坐标 Y 轴生成清晰横向投影扫描条纹、高对比 Fresnel 轮廓辉光、自下而上逐层投影显影（Beam-In）与偶发全息信号抖动；
 * 3. 多模型即插即用：自动发现 `frontend/src/assets/adjutant/*.{glb,fbx}`（支持后续零代码拖入蒂法/克劳德/帝国与同盟男女通讯员），
 *    并内置支持 `frederica_holo_adjutant.glb`（4 段骨骼动作）与 `walk.fbx`（外部 FBX 动模实测示例）；
 * 4. 无骨骼静态兜底：若用户拖入未绑骨静态模型，自动启用程序化呼吸浮沉与微幅致意摇摆，绝不呆板死寂。
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import pedestalUrl from '../../assets/adjutant/holo_projector_pedestal.glb?url';
import deepseekHoloUrl from '../../assets/adjutant/deepseek_holo_adjutant.glb?url';
import fredericaHoloUrl from '../../assets/adjutant/frederica_holo_adjutant.glb?url';
import demoWalkFbxUrl from '../../assets/anim/walk.fbx?url';

export type HoloAdjutantMood = 'idle' | 'report' | 'talk' | 'alert';
export type HoloColorTheme = 'cyan' | 'empire_gold' | 'emerald' | 'alert';
export type HoloVisualStyle = 'gradual' | 'pure_holo';
export type HoloCameraFraming = 'full' | 'portrait';

export interface HoloAvatarPreset {
  id: string;
  label: string;
  subtitle: string;
  url: string;
  format: 'glb' | 'fbx';
  /** 朝向偏置（弧度），确保面向镜头 +Z */
  yawOffset?: number;
}

// 自动扫描 assets/adjutant/ 下未来拖入的所有自定义角色 GLB / FBX（排除底座文件）
const EXTRA_ADJUTANT_FILES = import.meta.glob('../../assets/adjutant/*.{glb,fbx}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export function listHoloAvatarPresets(): HoloAvatarPreset[] {
  const presets: HoloAvatarPreset[] = [
    {
      id: 'deepseek_holo',
      label: 'DeepSeek 蓝鲸娘（动漫副官）',
      subtitle: '二次元3D拟人 · 眨眼口型 + 鲸尾动态',
      url: deepseekHoloUrl,
      format: 'glb',
      yawOffset: 0,
    },
    {
      id: 'frederica_holo',
      label: '菲列特利加（全息副官）',
      subtitle: 'Blender 减面绑骨 · 4段沉稳动作',
      url: fredericaHoloUrl,
      format: 'glb',
      yawOffset: 0,
    },
  ];

  // 自动接入 assets/adjutant/ 内除内置文件外的任何自定义角色
  for (const [rawPath, url] of Object.entries(EXTRA_ADJUTANT_FILES)) {
    const fname = rawPath.split('/').pop() || '';
    if (
      fname === 'holo_projector_pedestal.glb'
      || fname === 'frederica_holo_adjutant.glb'
      || fname === 'deepseek_holo_adjutant.glb'
    ) continue;
    const base = fname.replace(/\.(glb|fbx)$/i, '');
    const format = /\.fbx$/i.test(fname) ? 'fbx' : 'glb';
    presets.push({
      id: `custom_${base}`,
      label: base,
      subtitle: `自定义 ${format.toUpperCase()} 全息形象`,
      url,
      format,
      yawOffset: 0,
    });
  }

  presets.push({
    id: 'demo_fbx_walk',
    label: '动模演示（FBX 管线）',
    subtitle: '外部骨骼 FBX 即插即用验证',
    url: demoWalkFbxUrl,
    format: 'fbx',
    yawOffset: 0,
  });

  return presets;
}

interface ThemeColors {
  primary: number;
  secondary: number;
  core: number;
  beam: number;
}

const HOLO_THEMES: Record<HoloColorTheme, ThemeColors> = {
  cyan: {
    primary: 0x22d3ee,
    secondary: 0x38bdf8,
    core: 0x0b4f6c,
    beam: 0x22d3ee,
  },
  empire_gold: {
    primary: 0xf5c45e,
    secondary: 0x38bdf8,
    core: 0x5c4116,
    beam: 0xf5c45e,
  },
  emerald: {
    primary: 0x34d399,
    secondary: 0x22d3ee,
    core: 0x0e4f3e,
    beam: 0x34d399,
  },
  alert: {
    primary: 0xfb7185,
    secondary: 0xf59e0b,
    core: 0x6b1725,
    beam: 0xf97316,
  },
};

function createSoftDotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.32, 'rgba(180,245,255,0.75)');
  g.addColorStop(0.7, 'rgba(60,190,255,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

const HOLO_VERT_UNIFORMS = /* glsl */ `
uniform float uHoloTime;
uniform float uHoloGlitch;
uniform float uHoloGradual;
varying vec3 vHoloWorldPos;
varying vec3 vHoloWorldNormal;
`;

const HOLO_FRAG_UNIFORMS = /* glsl */ `
uniform float uHoloTime;
uniform float uHoloReveal;
uniform float uHoloGlitch;
uniform float uHoloGradual;
uniform float uHoloHasTex;
uniform float uHoloMinY;
uniform float uHoloMaxY;
uniform vec3 uHoloPrimary;
uniform vec3 uHoloSecondary;
uniform vec3 uHoloCore;
varying vec3 vHoloWorldPos;
varying vec3 vHoloWorldNormal;
`;

export class HologramAdjutant3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private gltfLoader = new GLTFLoader();
  private fbxLoader = new FBXLoader();
  private dotTex: THREE.CanvasTexture;

  private rootGroup = new THREE.Group();
  private avatarHolder = new THREE.Group();
  private pedestalGroup = new THREE.Group();
  private pedestalEmitterMats: THREE.MeshStandardMaterial[] = [];

  private beamMat: THREE.ShaderMaterial;
  private ringOuterMat: THREE.ShaderMaterial;
  private ringInnerMat: THREE.ShaderMaterial;
  private ringOuterMesh: THREE.Mesh;
  private ringInnerMesh: THREE.Mesh;

  private motesPoints: THREE.Points;
  private motesPos: Float32Array;
  private motesMeta: Array<{ r: number; ang: number; y: number; speed: number; spin: number }> = [];

  private sharedHoloUniforms = {
    uHoloTime: { value: 0 },
    uHoloReveal: { value: 0 },
    uHoloGlitch: { value: 0 },
    uHoloGradual: { value: 1.0 },
    uHoloMinY: { value: 0.12 },
    uHoloMaxY: { value: 1.88 },
    uHoloPrimary: { value: new THREE.Color(HOLO_THEMES.cyan.primary) },
    uHoloSecondary: { value: new THREE.Color(HOLO_THEMES.cyan.secondary) },
    uHoloCore: { value: new THREE.Color(HOLO_THEMES.cyan.core) },
  };
  private camFraming: HoloCameraFraming = 'full';
  private camPosGoal = new THREE.Vector3(0, 1.04, 3.48);
  private camLookGoal = new THREE.Vector3(0, 0.88, 0);
  private camLookCur = new THREE.Vector3(0, 0.88, 0);

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipName = 'idle';
  private onClipChangeCb: ((clipName: string) => void) | null = null;
  private currentMood: HoloAdjutantMood = 'idle';
  private moodPoolIdx = 0;
  private nextAutoChoreoAt = 0;
  private baseTheme: HoloColorTheme = 'cyan';
  private activeTheme: HoloColorTheme = 'cyan';
  private hasRiggedClips = false;
  private avatarBaseYaw = 0;

  private revealProgress = 0;
  private revealTarget = 1;
  private elapsed = 0;
  private userYaw = 0;
  private targetUserYaw = 0;
  private pointerNormX = 0;
  private pointerNormY = 0;
  private dragging = false;
  private lastDragX = 0;
  private rafId = 0;
  private lastFrameMs = 0;
  private disposed = false;
  private loadToken = 0;

  constructor(container: HTMLElement, initialTheme: HoloColorTheme = 'cyan') {
    this.container = container;
    this.baseTheme = initialTheme;
    this.activeTheme = initialTheme;

    const w = Math.max(1, container.clientWidth || 240);
    const h = Math.max(1, container.clientHeight || 310);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(31, w / h, 0.1, 40);
    this.camera.position.copy(this.camPosGoal);
    this.camera.lookAt(this.camLookCur);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    // 灯光仅照亮底部实体全息投影仪金属底座（全息人物由自发光着色器控制）
    this.scene.add(new THREE.AmbientLight(0x88b4d8, 0.85));
    const keyLight = new THREE.DirectionalLight(0xd8f3ff, 1.9);
    keyLight.position.set(1.8, 3.2, 2.5);
    this.scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-2.0, 1.6, -2.2);
    this.scene.add(rimLight);

    this.dotTex = createSoftDotTexture();
    this.scene.add(this.rootGroup);
    this.rootGroup.add(this.pedestalGroup);
    this.rootGroup.add(this.avatarHolder);
    this.avatarHolder.position.set(0, 0.13, 0);

    // 1) 底部向上发散的体积全息投射光锥（边缘平滑衰减至 0.000，内置射线光柱与微弱扫描纹）
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uColor: { value: new THREE.Color(HOLO_THEMES.cyan.beam) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uReveal;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float h = vUv.y; // 0 = 底部发光口, 1 = 顶部消散
          if (h > uReveal + 0.06) discard;
          // 边缘软化（绝无生硬几何圆锥轮廓！）
          float edgeSoft = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
          // 底部浓郁明亮、向上柔和指数衰减至 0.000
          float verticalFade = exp(-h * 2.45) * smoothstep(0.0, 0.07, h) * smoothstep(1.0, 0.62, h);
          // 细腻垂直投影光线束 + 缓慢上升扫描条纹
          float rays = 0.72 + 0.28 * sin(vUv.x * 62.8318 + uTime * 0.9) * cos(vUv.x * 25.1327 - uTime * 0.55);
          float stripes = 0.80 + 0.20 * sin(h * 110.0 - uTime * 6.0);
          float revealEdge = smoothstep(uReveal + 0.05, uReveal - 0.04, h);
          float alpha = edgeSoft * verticalFade * rays * stripes * revealEdge * 0.42;
          if (alpha < 0.004) discard;
          vec3 col = mix(uColor, vec3(0.88, 0.98, 1.0), exp(-h * 5.2) * 0.65);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.CylinderGeometry(0.68, 0.26, 1.85, 48, 1, true);
    beamGeo.translate(0, 0.925, 0);
    const beamMesh = new THREE.Mesh(beamGeo, this.beamMat);
    beamMesh.position.y = 0.085;
    beamMesh.renderOrder = 2;
    this.rootGroup.add(beamMesh);

    // 2) 双层反旋科幻全息刻度光环（纯 GLSL 圆形光环与分段刻度弧，边缘严格归零）
    const makeHoloRingMat = (innerR: number, outerR: number, segs: number, speed: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(HOLO_THEMES.cyan.primary) },
          uInner: { value: innerR },
          uOuter: { value: outerR },
          uSegs: { value: segs },
          uSpeed: { value: speed },
        },
        vertexShader: /* glsl */ `
          varying vec2 vLocal;
          void main() {
            vLocal = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uInner;
          uniform float uOuter;
          uniform float uSegs;
          uniform float uSpeed;
          varying vec2 vLocal;
          void main() {
            float r = length(vLocal);
            float t = (r - uInner) / max(0.001, uOuter - uInner);
            if (t < 0.0 || t > 1.0) discard;
            float ang = atan(vLocal.y, vLocal.x) + uTime * uSpeed;
            // 主细圆环 + 外圈虚线刻度段
            float thinLine = exp(-pow((t - 0.5) / 0.16, 2.0));
            float ticks = smoothstep(0.15, 0.35, sin(ang * uSegs)) * smoothstep(0.2, 0.5, sin(ang * 3.0 + 0.5) + 0.45);
            float radialFade = smoothstep(0.0, 0.18, t) * smoothstep(1.0, 0.82, t);
            float glow = (thinLine * 0.55 + ticks * radialFade * 0.65);
            if (glow < 0.02) discard;
            gl_FragColor = vec4(mix(uColor, vec3(1.0), thinLine * 0.45), glow * 0.72);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

    this.ringOuterMat = makeHoloRingMat(0.42, 0.55, 24.0, 0.42);
    this.ringOuterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2),
      this.ringOuterMat,
    );
    this.ringOuterMesh.position.y = 0.135;
    this.rootGroup.add(this.ringOuterMesh);

    this.ringInnerMat = makeHoloRingMat(0.26, 0.36, 12.0, -0.78);
    this.ringInnerMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2),
      this.ringInnerMat,
    );
    this.ringInnerMesh.position.y = 0.21;
    this.rootGroup.add(this.ringInnerMesh);

    // 3) 48 颗自投射口缓缓升腾的高斯全息微光粒子（绝无像素方块）
    const moteCount = 48;
    this.motesPos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      this.motesMeta.push({
        r: 0.14 + Math.random() * 0.34,
        ang: Math.random() * Math.PI * 2,
        y: 0.12 + Math.random() * 1.65,
        speed: 0.18 + Math.random() * 0.28,
        spin: (Math.random() < 0.5 ? 1 : -1) * (0.25 + Math.random() * 0.45),
      });
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(this.motesPos, 3));
    this.motesPoints = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        map: this.dotTex,
        color: HOLO_THEMES.cyan.primary,
        size: 0.055,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );
    this.rootGroup.add(this.motesPoints);

    this.applyThemeColors(initialTheme);
    this.loadPedestal();
    this.bindInput();
    this.lastFrameMs = performance.now();
    this.tick();
  }

  private async loadPedestal(): Promise<void> {
    try {
      const gltf = await this.gltfLoader.loadAsync(pedestalUrl);
      if (this.disposed) return;
      this.pedestalEmitterMats = [];
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m && m.name.includes('Emitter') && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              this.pedestalEmitterMats.push(m as THREE.MeshStandardMaterial);
            }
          }
        }
      });
      this.pedestalGroup.add(gltf.scene);
      this.applyThemeColors(this.activeTheme);
    } catch (err) {
      console.warn('[HologramAdjutant3D] Pedestal load failed:', err);
    }
  }

  /** 创建支持 GPU 骨骼蒙皮与 Alpha 镂空的深度预通材质（消除长发/背面穿透前胸的半透明叠影！） */
  private createSkinnedDepthPrepassMaterial(opts: {
    map?: THREE.Texture | null;
    alphaTest?: number;
    side?: THREE.Side;
  }): THREE.MeshBasicMaterial {
    const useCutout = Boolean(opts.map && (opts.alphaTest ?? 0) > 0.01);
    const mat = new THREE.MeshBasicMaterial({
      map: useCutout ? opts.map! : null,
      alphaTest: useCutout ? (opts.alphaTest ?? 0.32) : 0,
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      // 将深度预通微推 1~2 ULP，彻底消除 Pass1/Pass2 浮点精度差导致的面部/手指 1px 黑缝，同时 100% 剔除背面长发穿透！
      polygonOffset: true,
      polygonOffsetFactor: 1.0,
      polygonOffsetUnits: 2.0,
      side: opts.side ?? THREE.FrontSide,
    });
    const shared = this.sharedHoloUniforms;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHoloReveal = shared.uHoloReveal;
      shader.uniforms.uHoloMinY = shared.uHoloMinY;
      shader.uniforms.uHoloMaxY = shared.uHoloMaxY;
      shader.vertexShader = `varying float vPrepassWorldY;\n` + shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>\nvPrepassWorldY = (modelMatrix * vec4(transformed, 1.0)).y;`,
      );
      shader.fragmentShader = `uniform float uHoloReveal;\nuniform float uHoloMinY;\nuniform float uHoloMaxY;\nvarying float vPrepassWorldY;\n`
        + shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>\nfloat hPre = clamp((vPrepassWorldY - uHoloMinY) / max(0.05, uHoloMaxY - uHoloMinY), 0.0, 1.0);\nif (hPre > uHoloReveal + 0.025) discard;`,
        );
    };
    mat.customProgramCacheKey = () => `logh_holo_depth_prepass_v2_${useCutout ? 'cut' : 'sol'}`;
    return mat;
  }

  /**
   * 创建支持 GPU SkinnedMesh 骨骼蒙皮 + 真实皮肤贴图的「脚部虚化全息 → 面部高清实体」渐变全息材质：
   * - 下半身（脚靴~膝盖）：高透明科幻横向条纹全息，自然从投影底座光锥中浮现；
   * - 中段（短裙~腰胸）：平滑渐变过渡，真实服装纹理与肌肤从全息扫描线中实体凝聚；
   * - 上半身与面部（肩颈~五官发丝）：完整还原角色真实皮肤/虹膜/唇色/发丝质感，仅在轮廓外沿环绕细腻科幻 Fresnel 全息光晕与柔和上升扫描线！
   */
  private createSkinnedHologramMaterial(opts: {
    map?: THREE.Texture | null;
    baseColor?: THREE.Color | null;
    alphaTest?: number;
    side?: THREE.Side;
    isHair?: boolean;
    isAnime?: boolean;
    isFace?: boolean;
  }): THREE.MeshPhongMaterial {
    const hasTex = Boolean(opts.map || opts.isAnime);
    const mat = new THREE.MeshPhongMaterial({
      color: opts.baseColor ? opts.baseColor.clone() : new THREE.Color(0xffffff),
      map: opts.map ?? null,
      alphaTest: opts.alphaTest ?? 0,
      transparent: true,
      opacity: 1.0,
      // 二次元全贴图角色直接走单通道硬件深度写入，彻底杜绝双通道 polygonOffset 引发的下巴/手指背面渗线！
      depthWrite: Boolean(opts.isAnime),
      depthTest: true,
      depthFunc: THREE.LessEqualDepth,
      side: opts.side ?? THREE.FrontSide,
    });
    const shared = this.sharedHoloUniforms;
    const hairSpecGain = opts.isHair ? '0.28' : '0.04';
    const rimGain = opts.isFace ? '0.05' : (opts.isHair ? '0.24' : (opts.isAnime ? '0.40' : '0.56'));
    const sssGain = (opts.isHair || opts.isAnime) ? '0.0' : '1.0';
    const animeFlag = opts.isAnime ? '1.0' : '0.0';
    const stripeLow = opts.isFace ? '0.994' : (opts.isAnime ? '0.985' : (opts.isHair ? '0.985' : '0.965'));
    const glitchFaceMul = opts.isFace ? '0.0' : '1.0';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHoloTime = shared.uHoloTime;
      shader.uniforms.uHoloReveal = shared.uHoloReveal;
      shader.uniforms.uHoloGlitch = shared.uHoloGlitch;
      shader.uniforms.uHoloGradual = shared.uHoloGradual;
      shader.uniforms.uHoloHasTex = { value: hasTex ? 1.0 : 0.0 };
      shader.uniforms.uHoloMinY = shared.uHoloMinY;
      shader.uniforms.uHoloMaxY = shared.uHoloMaxY;
      shader.uniforms.uHoloPrimary = shared.uHoloPrimary;
      shader.uniforms.uHoloSecondary = shared.uHoloSecondary;
      shader.uniforms.uHoloCore = shared.uHoloCore;

      shader.vertexShader = HOLO_VERT_UNIFORMS + shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>`,
        )
        .replace(
          '#include <project_vertex>',
          `
          vec4 holoWpPre = modelMatrix * vec4(transformed, 1.0);
          float hVert = clamp((holoWpPre.y - 0.12) / 1.70, 0.0, 1.0);
          // 渐变模式下仅在下半身保留轻微信号抖动，面部与头部与深度预通保持 100% 比特级一致零穿帮
          float glitchBand = smoothstep(0.92, 1.0, sin(holoWpPre.y * 14.0 - uHoloTime * 9.5));
          float lowerOnly = mix(1.0, 1.0 - smoothstep(0.32, 0.56, hVert), uHoloGradual);
          float glitchShift = sin(uHoloTime * 68.0 + holoWpPre.y * 40.0) * 0.014 * uHoloGlitch * glitchBand * lowerOnly * ${glitchFaceMul};
          transformed.x += glitchShift;
          #include <project_vertex>
          vec4 holoWp = modelMatrix * vec4(transformed, 1.0);
          vHoloWorldPos = holoWp.xyz;
          #ifdef USE_SKINNING
            vHoloWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
          #else
            vHoloWorldNormal = normalize(mat3(modelMatrix) * normal);
          #endif
          `,
        );

      shader.fragmentShader = HOLO_FRAG_UNIFORMS + shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // 归一化高度 (0 = 投影底座口脚底, 1 = 头顶)
        float hNorm = clamp((vHoloWorldPos.y - uHoloMinY) / max(0.05, uHoloMaxY - uHoloMinY), 0.0, 1.0);

        // 1) 自下而上投影显影截断 + 激光成型锋面
        if (hNorm > uHoloReveal + 0.025) discard;
        float revealRim = exp(-pow((hNorm - uHoloReveal) / 0.022, 2.0)) * step(uHoloReveal, 0.995);

        vec3 N = normalize(vHoloWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vHoloWorldPos);
        float ndv = abs(dot(N, V));

        // 2) 全息轮廓 Fresnel + 雕塑级三点肖像影棚光（还原 FF7R 肤色红润通透与立体五官！）
        float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), 1.95);
        float tightRim = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.35);
        vec3 keyDir = normalize(vec3(0.42, 0.50, 0.76));
        float keyDot = dot(N, keyDir);
        float wrapKey = clamp((keyDot + 0.30) / 1.30, 0.0, 1.0);
        float fillL = clamp(dot(N, normalize(vec3(-0.72, 0.24, 0.64))) * 0.5 + 0.5, 0.0, 1.0);
        float specHair = pow(max(dot(N, normalize(normalize(vec3(0.32, 0.62, 0.72)) + V)), 0.0), 30.0);

        // 3) 科幻横向激光全息条纹 + 周期性自下而上扫过的全息刷新光带
        float stripeWave = 0.5 + 0.5 * sin(vHoloWorldPos.y * 340.0 - uHoloTime * 5.6);
        float majorStripe = smoothstep(0.16, 0.84, stripeWave);
        float softStripe = 0.5 + 0.5 * sin(vHoloWorldPos.y * 280.0 - uHoloTime * 5.2);
        float microGrid = 0.92 + 0.08 * sin(vHoloWorldPos.y * 740.0 + uHoloTime * 2.6);
        float sweepPos = fract(uHoloTime * 0.24);
        float scanSweep = exp(-pow((hNorm - sweepPos) / 0.042, 2.0));

        // 4) 底部投影出射溶入辉光（脚底自然柔化溶入底座全息光锥，真正做到「脚底虚化→向上逐渐清晰」）
        float bottomBeam = exp(-hNorm * 6.8);
        float bottomFade = smoothstep(0.0, 0.085, hNorm);
        float footMistFade = smoothstep(0.0, 0.26, hNorm);

        // 5) 纯科幻全息分量（用于纯条纹全息模式 / 无贴图白模）
        vec3 baseTint = mix(uHoloPrimary, uHoloSecondary, clamp(N.x * 0.5 + 0.5, 0.0, 1.0));
        vec3 holoBody = mix(uHoloCore * 0.68, baseTint * 1.08, pow(wrapKey, 1.1) * 0.76 + fillL * 0.18);
        vec3 holoRimCol = mix(baseTint * 1.25, vec3(0.94, 0.99, 1.0), 0.34);
        vec3 pureHoloRgb = holoBody * (0.54 + 0.58 * majorStripe) * microGrid
          + holoRimCol * (fresnel * 1.25 + scanSweep * 0.44 + bottomBeam * 0.82);
        float pureHoloAlpha = clamp((mix(0.36, 0.90, majorStripe) * 0.78 + fresnel * 0.52 + scanSweep * 0.20) * bottomFade, 0.18, 0.95);

        // 5b) 渐变模式下的底部柔雾全息分量（脚靴/小腿呈梦幻半透明微条纹全息，绝无生硬斑马纹！）
        vec3 softHoloRgb = mix(uHoloCore * 0.55, baseTint * 1.12, pow(wrapKey, 1.05) * 0.70 + fillL * 0.24)
          * mix(0.68, 1.04, softStripe)
          + holoRimCol * (fresnel * 1.08 + scanSweep * 0.35 + bottomBeam * 0.95);
        float softHoloAlpha = clamp((mix(0.18, 0.56, footMistFade) * mix(0.76, 1.0, softStripe) + fresnel * 0.38) * bottomFade, 0.08, 0.72);

        // 6) 真实皮肤/二次元立绘肖像分量（支持三点影棚光 & 二次元清透赛璐璐平光两种渲染风格！）
        vec3 albedo = diffuseColor.rgb;
        vec3 studioLight = vec3(0.24, 0.22, 0.24)
          + vec3(0.84, 0.78, 0.74) * wrapKey
          + vec3(0.14, 0.19, 0.25) * fillL;
        float sssMask = smoothstep(-0.25, 0.25, keyDot) * (1.0 - smoothstep(0.25, 0.78, keyDot));
        vec3 sssTint = vec3(0.11, 0.04, 0.028) * sssMask * ${sssGain};
        vec3 pbrPortrait = albedo * (studioLight + sssTint);

        // 二次元清透赛璐璐平光（彻底消除鼻梁/脸颊发灰阴影，还原如 Live2D / 原神 / 星铁般通透明亮的动漫画风！）
        float celBand = smoothstep(-0.22, 0.32, dot(N, normalize(vec3(0.18, 0.36, 0.92))));
        vec3 animeLight = mix(vec3(0.76, 0.77, 0.84), vec3(1.06, 1.05, 1.04), celBand);
        vec3 animePortrait = albedo * animeLight;

        vec3 realPortraitRgb = mix(pbrPortrait, animePortrait, ${animeFlag});
        realPortraitRgb += vec3(0.26, 0.28, 0.34) * specHair * ${hairSpecGain};
        // 仅在最外沿包裹细腻通透的全息科技光边，绝不遮挡五官辨识度！
        realPortraitRgb += holoRimCol * (tightRim * ${rimGain} + scanSweep * 0.13);
        realPortraitRgb *= mix(${stripeLow}, 1.012, majorStripe);

        // 7) 脚底虚化全息 → 裙摆渐变实体化 → 围裙/上半身/面部高清二次元的丝滑曲线！
        float gradLow = mix(0.14, 0.08, ${animeFlag});
        float gradHigh = mix(0.54, 0.44, ${animeFlag});
        float gradCurve = smoothstep(gradLow, gradHigh, hNorm);
        float texWeight = uHoloGradual * uHoloHasTex * gradCurve;

        vec3 finalRgb;
        float finalAlpha;
        if (uHoloHasTex > 0.5 && uHoloGradual > 0.5) {
          // 柔和重构光带随高度丝滑过渡（裙摆~膝盖附近隐约有全息扫描凝聚微光）
          float transitionBand = exp(-pow((hNorm - (gradLow + gradHigh) * 0.52) / 0.14, 2.0));
          finalRgb = mix(softHoloRgb, realPortraitRgb, texWeight);
          finalRgb += baseTint * transitionBand * (0.12 + 0.14 * softStripe);
          finalRgb += holoRimCol * (bottomBeam * 0.65 + revealRim * 1.85);
          finalRgb += baseTint * uHoloGlitch * 0.22 * (1.0 - texWeight * 0.85) * majorStripe;
          float gradualAlpha = mix(softHoloAlpha, 0.992, smoothstep(gradLow + 0.04, gradHigh, hNorm));
          finalAlpha = clamp((gradualAlpha + revealRim) * bottomFade, 0.08, 0.995);
        } else {
          // 纯条纹全息模式 / 无贴图白模模式（若开启渐变则脚部更虚、头部更清晰锐利！）
          float monoClear = uHoloGradual > 0.5 ? smoothstep(0.14, 0.72, hNorm) : 0.0;
          vec3 clearMonoRgb = mix(uHoloCore * 0.55, baseTint * 1.15, pow(wrapKey, 1.15) * 0.80 + fillL * 0.18)
            * mix(0.84, 1.04, majorStripe)
            + holoRimCol * (fresnel * 1.05 + scanSweep * 0.34);
          finalRgb = mix(pureHoloRgb, clearMonoRgb, monoClear * 0.78) + holoRimCol * revealRim * 1.9;
          finalRgb += baseTint * uHoloGlitch * 0.28 * majorStripe;
          finalAlpha = clamp((mix(pureHoloAlpha, 0.95, monoClear * 0.75) + revealRim) * bottomFade, 0.18, 0.97);
        }

        float flicker = 0.985 + 0.015 * sin(uHoloTime * 27.0) * sin(uHoloTime * 6.7);
        gl_FragColor = vec4(finalRgb * flicker, finalAlpha);
        `,
      );
    };
    mat.customProgramCacheKey = () => `logh_holo_adjutant_v4_${hasTex ? 'tex' : 'mono'}_${opts.isHair ? 'hair' : 'std'}_${opts.isAnime ? 'ani' : 'pbr'}_${opts.isFace ? 'face' : 'body'}`;
    return mat;
  }

  public async loadAvatar(preset: HoloAvatarPreset): Promise<void> {
    const token = ++this.loadToken;
    this.clearCurrentAvatar();
    this.revealProgress = 0;
    this.revealTarget = 1;
    this.avatarBaseYaw = preset.yawOffset ?? 0;

    try {
      let modelRoot: THREE.Object3D;
      let clips: THREE.AnimationClip[] = [];

      if (preset.format === 'fbx') {
        const fbx = await this.fbxLoader.loadAsync(preset.url);
        if (this.disposed || token !== this.loadToken) return;
        modelRoot = fbx;
        clips = fbx.animations ?? [];
      } else {
        const gltf = await this.gltfLoader.loadAsync(preset.url);
        if (this.disposed || token !== this.loadToken) return;
        modelRoot = gltf.scene;
        clips = gltf.animations ?? [];
      }

      // 归一化模型高度到统一 1.66m，脚底精准贴合投影仪出射口 (y = 0)
      modelRoot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(modelRoot);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const h = Math.max(0.001, size.y);
      const scale = 1.66 / h;
      modelRoot.scale.multiplyScalar(scale);
      modelRoot.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

      // 双通道电影级全息渲染（保留每个材质槽自带的皮肤/虹膜/发丝/服装贴图与 Alpha 镂空！）：
      // Pass 1 (renderOrder=3): 共享骨骼的不可见硬件深度预通，精准剔除背后长发/背面网格穿透前胸！
      // Pass 2 (renderOrder=4): 脚底虚化条纹全息 → 腰胸渐变实体化 → 面部高清原色皮肤 + 科幻全息光晕！
      const sourceMeshes: THREE.Mesh[] = [];
      modelRoot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          sourceMeshes.push(obj as THREE.Mesh);
        }
      });

      const preMatCache = new Map<THREE.Material | null, THREE.MeshBasicMaterial>();
      const holoMatCache = new Map<THREE.Material | null, THREE.MeshPhongMaterial>();

      const convertMaterialPair = (orig: THREE.Material | null) => {
        let pre = preMatCache.get(orig);
        let holo = holoMatCache.get(orig);
        if (!pre || !holo) {
          const std = orig as THREE.MeshStandardMaterial | null;
          const map = std?.map ?? null;
          const mname = std?.name || '';
          const isAnime = /^DS_/i.test(mname);
          const isFace = isAnime && /^DS_(Face|Eye|Lash|Mouth|BrowHair)/i.test(mname);
          const isHair = /hair/i.test(mname) && !/^DS_BrowHair/i.test(mname);
          const alphaTest = (std && std.alphaTest > 0) ? std.alphaTest : ((!isAnime && isHair) ? 0.30 : 0);
          // 实体闭合五官与皮肤严格用 FrontSide；裙摆/飘发/发箍配饰薄片启用 DoubleSide！
          const isThinClothOrHair = isHair || /^DS_(Dress|Dress2|Lash|BrowHair|Acc)/i.test(mname);
          const side = isAnime
            ? (isThinClothOrHair ? THREE.DoubleSide : THREE.FrontSide)
            : ((std?.side === THREE.DoubleSide || isHair) ? THREE.DoubleSide : THREE.FrontSide);
          const baseColor = std?.color ?? null;
          if (map) {
            map.colorSpace = THREE.SRGBColorSpace;
            map.needsUpdate = true;
          }
          pre = this.createSkinnedDepthPrepassMaterial({ map, alphaTest, side });
          holo = this.createSkinnedHologramMaterial({ map, baseColor, alphaTest, side, isHair, isAnime, isFace });
          preMatCache.set(orig, pre);
          holoMatCache.set(orig, holo);
        }
        return { pre, holo };
      };

      for (const m of sourceMeshes) {
        m.frustumCulled = false;
        const wasArr = Array.isArray(m.material);
        const origList = wasArr ? (m.material as THREE.Material[]) : [m.material as THREE.Material];
        const preList: THREE.MeshBasicMaterial[] = [];
        const holoList: THREE.MeshPhongMaterial[] = [];
        let isAnimeMesh = false;
        for (const om of origList) {
          if (om && /^DS_/i.test(om.name)) isAnimeMesh = true;
          const pair = convertMaterialPair(om ?? null);
          preList.push(pair.pre);
          holoList.push(pair.holo);
        }
        m.material = wasArr ? holoList : holoList[0];
        m.renderOrder = 4;

        // 二次元模型已原生启用单通道硬件 depthWrite，无需双通道 preMesh（杜绝面部/手指深度渗线且性能翻倍！）
        if (isAnimeMesh) continue;

        let preMesh: THREE.Mesh;
        if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
          const sm = m as THREE.SkinnedMesh;
          const preSm = new THREE.SkinnedMesh(sm.geometry, wasArr ? preList : preList[0]);
          preSm.bind(sm.skeleton, sm.bindMatrix);
          if (sm.morphTargetInfluences) {
            preSm.morphTargetDictionary = sm.morphTargetDictionary;
            preSm.morphTargetInfluences = sm.morphTargetInfluences;
          }
          preMesh = preSm;
        } else {
          preMesh = new THREE.Mesh(m.geometry, wasArr ? preList : preList[0]);
          if (m.morphTargetInfluences) {
            preMesh.morphTargetDictionary = m.morphTargetDictionary;
            preMesh.morphTargetInfluences = m.morphTargetInfluences;
          }
        }
        preMesh.position.copy(m.position);
        preMesh.quaternion.copy(m.quaternion);
        preMesh.scale.copy(m.scale);
        preMesh.frustumCulled = false;
        preMesh.renderOrder = 3;
        preMesh.userData.isHoloPrepass = true;
        if (m.parent) m.parent.add(preMesh);
      }

      this.avatarHolder.add(modelRoot);
      this.avatarHolder.rotation.y = this.avatarBaseYaw;

      this.sharedHoloUniforms.uHoloMinY.value = 0.12;
      this.sharedHoloUniforms.uHoloMaxY.value = 0.12 + 1.68;

      // 绑定 AnimationMixer 与多段骨骼动作
      this.actions.clear();
      this.activeAction = null;
      if (clips.length > 0) {
        this.mixer = new THREE.AnimationMixer(modelRoot);
        this.hasRiggedClips = true;
        for (const clip of clips) {
          const act = this.mixer.clipAction(clip);
          act.setLoop(THREE.LoopRepeat, Infinity);
          this.actions.set(clip.name.toLowerCase(), act);
        }
        this.playMood(this.currentMood, true);
      } else {
        this.mixer = null;
        this.hasRiggedClips = false;
      }

      // 触发一次帅气的自下而上投影扫描入场
      this.triggerBeamIn();
    } catch (err) {
      console.warn('[HologramAdjutant3D] Avatar load failed:', preset.id, err);
    }
  }

  private clearCurrentAvatar(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.actions.clear();
    this.activeAction = null;
    this.hasRiggedClips = false;
    while (this.avatarHolder.children.length > 0) {
      const ch = this.avatarHolder.children[0];
      this.avatarHolder.remove(ch);
      ch.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((x) => x?.dispose());
        }
      });
    }
  }

  public triggerBeamIn(): void {
    this.revealProgress = 0.02;
    this.revealTarget = 1.0;
    this.sharedHoloUniforms.uHoloGlitch.value = 0.85;
  }

  public setVisualStyle(style: HoloVisualStyle): void {
    this.sharedHoloUniforms.uHoloGradual.value = style === 'gradual' ? 1.0 : 0.0;
  }

  public setCameraFraming(framing: HoloCameraFraming): void {
    this.camFraming = framing;
    if (framing === 'portrait') {
      this.camPosGoal.set(0, 1.40, 1.84);
      this.camLookGoal.set(0, 1.35, 0);
    } else {
      this.camPosGoal.set(0, 1.04, 3.48);
      this.camLookGoal.set(0, 0.88, 0);
    }
  }

  public setBaseTheme(theme: HoloColorTheme): void {
    this.baseTheme = theme;
    if (this.currentMood !== 'alert') {
      this.applyThemeColors(theme);
    }
  }

  private applyThemeColors(theme: HoloColorTheme): void {
    this.activeTheme = theme;
    const t = HOLO_THEMES[theme] ?? HOLO_THEMES.cyan;
    this.sharedHoloUniforms.uHoloPrimary.value.setHex(t.primary);
    this.sharedHoloUniforms.uHoloSecondary.value.setHex(t.secondary);
    this.sharedHoloUniforms.uHoloCore.value.setHex(t.core);
    this.beamMat.uniforms.uColor.value.setHex(t.beam);
    this.ringOuterMat.uniforms.uColor.value.setHex(t.primary);
    this.ringInnerMat.uniforms.uColor.value.setHex(t.secondary);
    (this.motesPoints.material as THREE.PointsMaterial).color.setHex(t.primary);
    for (const em of this.pedestalEmitterMats) {
      em.color.setHex(t.primary);
      em.emissive.setHex(t.primary);
      em.emissiveIntensity = theme === 'alert' ? 1.85 : 1.35;
    }
  }

  private getMoodPlaylist(mood: HoloAdjutantMood): string[] {
    const pools: Record<HoloAdjutantMood, string[]> = {
      idle: ['idle', 'idle_fold', 'idle_comms', 'interact', 'idle', 'idle_nod'],
      report: ['report', 'interact', 'idle_comms', 'idle'],
      talk: ['talk', 'report', 'idle_fold', 'idle_comms'],
      alert: ['alert', 'idle_comms', 'talk', 'idle_fold'],
    };
    const filtered = pools[mood].filter((name) => this.actions.has(name));
    if (filtered.length > 0) return filtered;
    const fallback = this.actions.has(mood)
      ? [mood]
      : (this.actions.has('idle') ? ['idle'] : Array.from(this.actions.keys()).slice(0, 1));
    return fallback;
  }

  private crossfadeToClip(clipName: string, fadeSec = 0.65, immediate = false): void {
    const targetAct = this.actions.get(clipName);
    if (!targetAct) return;
    this.activeClipName = clipName;
    this.onClipChangeCb?.(clipName);

    if (this.actions.size === 1) {
      targetAct.timeScale = this.currentMood === 'alert' ? 1.05 : (this.currentMood === 'talk' ? 0.88 : 0.72);
    } else if (this.actions.size >= 6) {
      // CC0 真人动捕片段：放慢至优雅从容的 0.74~0.84x 节奏，呼吸与手势自然生动不急促
      targetAct.timeScale = clipName === 'alert' ? 0.82 : (clipName === 'talk' ? 0.84 : 0.76);
    } else {
      targetAct.timeScale = 1.0;
    }

    if (this.activeAction === targetAct && !immediate) return;

    targetAct.reset();
    targetAct.enabled = true;
    targetAct.setEffectiveTimeScale(targetAct.timeScale);
    targetAct.setEffectiveWeight(1.0);
    targetAct.play();
    if (this.activeAction && this.activeAction !== targetAct && !immediate) {
      this.activeAction.crossFadeTo(targetAct, fadeSec, true);
    }
    this.activeAction = targetAct;
  }

  public playMood(mood: HoloAdjutantMood, immediate = false): void {
    this.currentMood = mood;
    this.applyThemeColors(mood === 'alert' ? 'alert' : this.baseTheme);

    if (!this.mixer || this.actions.size === 0) return;
    this.moodPoolIdx = 0;
    const list = this.getMoodPlaylist(mood);
    const clip = list[0];
    if (clip) {
      this.crossfadeToClip(clip, 0.55, immediate);
    }
    this.nextAutoChoreoAt = this.elapsed + (mood === 'idle' ? 7.5 : 8.5);
  }

  /** 手动循环切换角色当前可用的全部动捕站姿，返回动作键名 */
  public cycleNextPose(): string {
    if (!this.mixer || this.actions.size === 0) return this.activeClipName;
    const preferredOrder = ['idle', 'report', 'talk', 'alert'];
    const available = preferredOrder.filter((n) => this.actions.has(n));
    const keys = available.length > 0 ? available : Array.from(this.actions.keys());
    const curIdx = keys.indexOf(this.activeClipName);
    const nextClip = keys[(curIdx + 1) % keys.length];
    this.crossfadeToClip(nextClip, 0.55, false);
    this.nextAutoChoreoAt = this.elapsed + 12.0;
    return nextClip;
  }

  public playClipByName(clipName: string, immediate = false): boolean {
    if (!this.actions.has(clipName)) return false;
    this.crossfadeToClip(clipName, 0.45, immediate);
    this.nextAutoChoreoAt = this.elapsed + 14.0;
    return true;
  }

  public getActiveClipName(): string {
    return this.activeClipName;
  }

  public setOnClipChange(cb: ((clipName: string) => void) | null): void {
    this.onClipChangeCb = cb;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.dragging = true;
    this.lastDragX = e.clientX;
  };
  private onPointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.pointerNormX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNormY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    }
    if (!this.dragging) return;
    const dx = e.clientX - this.lastDragX;
    this.lastDragX = e.clientX;
    this.targetUserYaw += dx * 0.014;
  };
  private onPointerUp = () => {
    this.dragging = false;
  };

  private bindInput(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  public resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private tick = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) * 0.001));
    this.lastFrameMs = now;
    this.elapsed += dt;

    // 显影扫描进度推进 (0 -> 1)
    this.revealProgress += (this.revealTarget - this.revealProgress) * Math.min(1, dt * 4.8);
    if (Math.abs(this.revealTarget - this.revealProgress) < 0.002) {
      this.revealProgress = this.revealTarget;
    }

    // 周期性微弱全息故障脉冲（alert 状态更频繁）
    const glitchPeriod = this.currentMood === 'alert' ? 2.6 : 5.4;
    const phase = this.elapsed % glitchPeriod;
    const pulseGlitch = phase < 0.14 ? Math.sin((phase / 0.14) * Math.PI) * (this.currentMood === 'alert' ? 0.95 : 0.48) : 0;
    const decayed = Math.max(0, this.sharedHoloUniforms.uHoloGlitch.value - dt * 2.2);
    this.sharedHoloUniforms.uHoloGlitch.value = Math.max(decayed, pulseGlitch);
    this.sharedHoloUniforms.uHoloTime.value = this.elapsed;
    this.sharedHoloUniforms.uHoloReveal.value = this.revealProgress;

    this.beamMat.uniforms.uTime.value = this.elapsed;
    this.beamMat.uniforms.uReveal.value = this.revealProgress;
    this.ringOuterMat.uniforms.uTime.value = this.elapsed;
    this.ringInnerMat.uniforms.uTime.value = this.elapsed;

    // 骨骼动画推进 + 多段动捕自然轮播（站立待命时自动平滑切换抱臂/通讯/终端操作/自然站姿，彻底告别单一僵硬循环！）
    if (this.mixer) {
      this.mixer.update(dt);
      if (this.actions.size > 1 && this.elapsed >= this.nextAutoChoreoAt) {
        const list = this.getMoodPlaylist(this.currentMood);
        if (list.length > 1) {
          this.moodPoolIdx = (this.moodPoolIdx + 1) % list.length;
          const nextClip = list[this.moodPoolIdx];
          if (nextClip && nextClip !== this.activeClipName) {
            this.crossfadeToClip(nextClip, 0.75, false);
          }
        }
        this.nextAutoChoreoAt = this.elapsed + (this.currentMood === 'idle' ? 7.0 : 8.0);
      }
    } else {
      this.avatarHolder.position.y = 0.13 + Math.sin(this.elapsed * 2.1) * 0.015;
    }

    // 稳重站姿：仅在玩家主动拖拽时水平 360° 旋转检视，绝不随鼠标乱晃倾斜身体！
    this.userYaw += (this.targetUserYaw - this.userYaw) * Math.min(1, dt * 8.0);
    this.avatarHolder.rotation.y = this.avatarBaseYaw + this.userYaw;
    this.avatarHolder.rotation.x = 0;

    // 平滑推进「全身投影 / 半身特写」电影运镜切换
    this.camera.position.lerp(this.camPosGoal, Math.min(1, dt * 6.5));
    this.camLookCur.lerp(this.camLookGoal, Math.min(1, dt * 6.5));
    this.camera.lookAt(this.camLookCur);

    // 更新上升全息微光粒子
    for (let i = 0; i < this.motesMeta.length; i++) {
      const m = this.motesMeta[i];
      m.y += m.speed * dt;
      if (m.y > 1.82) m.y = 0.12;
      m.ang += m.spin * dt;
      const spread = m.r * (0.75 + m.y * 0.42);
      this.motesPos[i * 3 + 0] = Math.cos(m.ang) * spread;
      this.motesPos[i * 3 + 1] = m.y;
      this.motesPos[i * 3 + 2] = Math.sin(m.ang) * spread;
    }
    (this.motesPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.clearCurrentAvatar();
    this.beamMat.dispose();
    this.ringOuterMat.dispose();
    this.ringInnerMat.dispose();
    this.ringOuterMesh.geometry.dispose();
    this.ringInnerMesh.geometry.dispose();
    this.motesPoints.geometry.dispose();
    (this.motesPoints.material as THREE.Material).dispose();
    this.dotTex.dispose();
    this.renderer.dispose();
    if (el.parentElement) el.parentElement.removeChild(el);
  }
}
