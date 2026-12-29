/**
 * tacticalV2/IserlohnFortress3D.ts — 电影级体积光效版伊谢尔伦要塞 & 雷神之锤（OVA 1:1 七段式演出）
 *
 * 彻底告别「硬边白灯泡 Sphere / 1px 干瘪细铁丝 Line / 白色方块像素点 / 硬塑料圆环」，全面发挥 Three.js 体积光效能力：
 * 1. 无硬边物理指数衰减星芒耀斑（Volumetric Anamorphic Flare Shader）：
 *    - 中心高动态炽白核 + 中层饱满电青等离子晕 + 外层平滑归零光雾 + 电影镜头水平星芒，边缘严格衰减为 0.000，绝无灯泡硬边；
 * 2. 面向相机的宽体积等离子闪电光带（Camera-Facing Volumetric Ribbon）：
 *    - 环塔高压闪电（阶段2）与八臂螺旋风车电流臂（阶段3~6）全部由实时面向相机的 3D 宽三角带渲染，
 *      横向呈「炽白闪电核心 → 钴蓝等离子体 → 柔和透明外晕」平滑高斯衰减 + 高频脉冲流动，彻底替代 1px 细线；
 * 3. 程序化高斯柔和圆形粒子贴图（64×64 CanvasTexture）：城市星点与 320 颗主炮飞驰等离子余烬全部圆润发光，零方块像素点；
 * 4. 无硬边径向柔和激波环 Shader + 高阶菲涅尔柔和主炮洪流，配合渲染器 UnrealBloomPass 呈现真实 HDR 电影级泛光！
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { V2FortressState } from './fortressV2';
import { VolumetricLightningPool, pushBeamCoilingLightning } from '../strategicV2/electricLightningVFX';
import {
  createLiquidMetalRippleUniforms,
  LIQUID_METAL_RIPPLE_FRAG_GLSL,
  LIQUID_METAL_RIPPLE_VERT_GLSL,
  syncLiquidMetalRippleUniforms,
} from './combatShieldFx';
import { superweaponAudio } from '../../services/SuperweaponAudio';

import thorTowerUrl from '../../assets/scene/iserlohn_thor_tower.glb?url';
import batteryUrl from '../../assets/scene/iserlohn_battery.glb?url';
import harbourUrl from '../../assets/scene/iserlohn_harbour.glb?url';

interface LoadedOvaModels {
  tower: THREE.Group | null;
  battery: THREE.Group | null;
  harbour: THREE.Group | null;
}

const modelCache: LoadedOvaModels = { tower: null, battery: null, harbour: null };
let modelLoadPromise: Promise<LoadedOvaModels> | null = null;
let sharedSoftDotTex: THREE.CanvasTexture | null = null;

/** 生成 64×64 高斯柔和径向发光圆点贴图（彻底消灭白色方块粒子！） */
function getSoftDotTexture(): THREE.CanvasTexture {
  if (sharedSoftDotTex) return sharedSoftDotTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(224, 244, 255, 0.85)');
  grad.addColorStop(0.55, 'rgba(96, 165, 250, 0.28)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  sharedSoftDotTex = new THREE.CanvasTexture(canvas);
  return sharedSoftDotTex;
}

function loadOneGlb(loader: GLTFLoader, url: string): Promise<THREE.Group | null> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => {
        console.error('[IserlohnFortress3D] GLB load failed:', url, err);
        resolve(null);
      },
    );
  });
}

function ensureOvaModelsLoaded(): Promise<LoadedOvaModels> {
  if (!modelLoadPromise) {
    const loader = new GLTFLoader();
    modelLoadPromise = Promise.all([
      loadOneGlb(loader, thorTowerUrl),
      loadOneGlb(loader, batteryUrl),
      loadOneGlb(loader, harbourUrl),
    ]).then(([tower, battery, harbour]) => {
      modelCache.tower = tower;
      modelCache.battery = battery;
      modelCache.harbour = harbour;
      return modelCache;
    });
  }
  return modelLoadPromise;
}

function cloneOvaModel(
  src: THREE.Group,
  energyOut: THREE.MeshStandardMaterial[],
  orangeOut?: THREE.MeshStandardMaterial[],
): THREE.Group {
  const clone = src.clone(true);
  clone.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!(m as any).isMesh || !m.material) return;
    const handleMat = (mat: THREE.Material): THREE.Material => {
      const c = mat.clone() as THREE.MeshStandardMaterial;
      const name = (c.name || '').toLowerCase();
      if (name.includes('glowenergy')) {
        c.emissive = new THREE.Color(0x60a5fa);
        c.emissiveIntensity = 1.2;
        energyOut.push(c);
      } else if (name.includes('gloworange')) {
        c.emissive = new THREE.Color(0xff5a12);
        c.emissiveIntensity = 2.4;
        if (orangeOut) orangeOut.push(c);
      } else if (name.includes('glowbeacon')) {
        c.emissive = new THREE.Color(0x7dd3fc);
        c.emissiveIntensity = 1.2;
      } else if (name.includes('towerhull')) {
        c.metalness = 0.80;
        c.roughness = 0.28;
      } else if (name.includes('towerpanel')) {
        c.metalness = 0.82;
        c.roughness = 0.34;
      }
      return c;
    };
    if (Array.isArray(m.material)) m.material = m.material.map(handleMat);
    else m.material = handleMat(m.material);
  });
  return clone;
}

/**
 * 创建无硬边物理指数衰减星芒耀斑（自动面向相机的 Billboard Plane + GLSL 高斯/星芒衰减）
 * 边缘在 r -> 1.0 时严格衰减至 0.000，永远不会出现“硬边白灯泡”或“灰白圆盘”！
 */
function createVolumetricFlare(opts: {
  coreHex: number;
  glowHex: number;
  streakStrength: number;
}): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(opts.coreHex) },
      uGlowColor: { value: new THREE.Color(opts.glowHex) },
      uIntensity: { value: 1.0 },
      uStreak: { value: opts.streakStrength },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // 在视图空间展开 Billboard，保持完美朝向相机且保留物体的缩放尺度
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sx = length(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2]));
        float sy = length(vec3(modelMatrix[1][0], modelMatrix[1][1], modelMatrix[1][2]));
        mvCenter.xy += position.xy * vec2(sx, sy);
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoreColor;
      uniform vec3 uGlowColor;
      uniform float uIntensity;
      uniform float uStreak;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;

        // 严格归零的径向柔和边缘包络
        float edge = smoothstep(1.0, 0.18, r);
        float core = exp(-r * r * 36.0);
        float mid  = exp(-r * r * 8.0) * edge;
        float halo = exp(-r * r * 2.6) * edge * edge;

        // 电影级水平 + 微弱斜向星芒眩光
        float hStreak = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 2.4) * edge;
        float vStreak = exp(-abs(p.x) * 32.0) * exp(-abs(p.y) * 4.5) * edge * 0.45;
        float shimmer = 0.92 + 0.08 * sin(uTime * 19.0 + r * 8.0);

        vec3 col = (uCoreColor * (core * 2.3 + mid * 0.55)
                  + uGlowColor * (mid * 1.15 + halo * 0.48 + (hStreak + vStreak) * uStreak)) * uIntensity * shimmer;
        float alpha = clamp((core * 1.2 + mid * 0.85 + halo * 0.45 + (hStreak + vStreak) * uStreak * 0.7) * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/** 宽体积等离子闪电光带 Shader（横向中心炽白闪电丝 → 钴蓝电晕 → 边缘 0.0 柔和透明！） */
function createPlasmaRibbonMaterial(coreHex: number, glowHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uGlowColor: { value: new THREE.Color(glowHex) },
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
      uniform vec3 uCoreColor;
      uniform vec3 uGlowColor;
      varying vec2 vUv;

      void main() {
        // vUv.y: 0..1 横向宽度（0.5 为闪电中心）；vUv.x: 0..1 沿闪电长度
        float d = abs(vUv.y - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.25, d);

        // 沿长度高速奔涌的高频电浆能量波纹
        float surge = 0.78 + 0.22 * sin(vUv.x * 28.0 - uTime * 24.0) * cos(vUv.x * 13.0 + uTime * 15.0);
        float core = pow(max(0.0, 1.0 - d), 6.5) * 2.4;
        float mid  = exp(-d * d * 5.2) * 1.15;
        float halo = exp(-d * d * 1.9) * edge * 0.42;

        // 两端极柔和过渡，防止截断生硬
        float endFade = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);

        vec3 col = (uCoreColor * core + uGlowColor * (mid + halo)) * surge * uIntensity;
        float alpha = clamp((core * 0.9 + mid * 0.8 + halo) * endFade * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/** 面向相机的动态宽体积闪电光带容器（把折线撑宽为真实带体积辉光的 3D 三角带） */
class VolumetricRibbonPool {
  public readonly mesh: THREE.Mesh;
  public readonly mat: THREE.ShaderMaterial;
  private posArr: Float32Array;
  private uvArr: Float32Array;
  private maxQuads: number;
  private quadCursor = 0;

  private tmpTan = new THREE.Vector3();
  private tmpView = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();

  constructor(maxQuads: number, coreHex: number, glowHex: number) {
    this.maxQuads = maxQuads;
    // 每个 quad 2 个三角形 = 6 顶点
    this.posArr = new Float32Array(maxQuads * 6 * 3);
    this.uvArr = new Float32Array(maxQuads * 6 * 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uvArr, 2));
    this.mat = createPlasmaRibbonMaterial(coreHex, glowHex);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
  }

  public beginFrame(): void {
    this.quadCursor = 0;
  }

  /** 将一条由 pts 组成的折线沿相机视线展开为宽 halfWidth 的柔和体积光带 */
  public pushPolyline(pts: THREE.Vector3[], camLocal: THREE.Vector3, halfWidth: number): void {
    const n = pts.length;
    if (n < 2) return;
    for (let i = 0; i < n - 1; i++) {
      if (this.quadCursor >= this.maxQuads) return;
      const p0 = pts[i];
      const p1 = pts[i + 1];
      this.tmpTan.subVectors(p1, p0);
      if (this.tmpTan.lengthSq() < 1e-6) continue;
      this.tmpTan.normalize();

      this.tmpView.set(
        camLocal.x - (p0.x + p1.x) * 0.5,
        camLocal.y - (p0.y + p1.y) * 0.5,
        camLocal.z - (p0.z + p1.z) * 0.5,
      ).normalize();

      this.tmpSide.crossVectors(this.tmpTan, this.tmpView);
      if (this.tmpSide.lengthSq() < 1e-5) this.tmpSide.set(0, 1, 0);
      else this.tmpSide.normalize();

      // 沿光带首尾略微变化宽度（两端柔和收束）
      const u0 = i / (n - 1);
      const u1 = (i + 1) / (n - 1);
      const w0 = halfWidth * (0.65 + 0.35 * Math.sin(u0 * Math.PI));
      const w1 = halfWidth * (0.65 + 0.35 * Math.sin(u1 * Math.PI));

      const sx0 = this.tmpSide.x * w0, sy0 = this.tmpSide.y * w0, sz0 = this.tmpSide.z * w0;
      const sx1 = this.tmpSide.x * w1, sy1 = this.tmpSide.y * w1, sz1 = this.tmpSide.z * w1;

      const ax = p0.x - sx0, ay = p0.y - sy0, az = p0.z - sz0;
      const bx = p0.x + sx0, by = p0.y + sy0, bz = p0.z + sz0;
      const cx = p1.x - sx1, cy = p1.y - sy1, cz = p1.z - sz1;
      const dx = p1.x + sx1, dy = p1.y + sy1, dz = p1.z + sz1;

      const pBase = this.quadCursor * 18;
      // Tri 1: A, B, D
      this.posArr[pBase] = ax;     this.posArr[pBase + 1] = ay;  this.posArr[pBase + 2] = az;
      this.posArr[pBase + 3] = bx; this.posArr[pBase + 4] = by;  this.posArr[pBase + 5] = bz;
      this.posArr[pBase + 6] = dx; this.posArr[pBase + 7] = dy;  this.posArr[pBase + 8] = dz;
      // Tri 2: A, D, C
      this.posArr[pBase + 9] = ax;  this.posArr[pBase + 10] = ay; this.posArr[pBase + 11] = az;
      this.posArr[pBase + 12] = dx; this.posArr[pBase + 13] = dy; this.posArr[pBase + 14] = dz;
      this.posArr[pBase + 15] = cx; this.posArr[pBase + 16] = cy; this.posArr[pBase + 17] = cz;

      const uvBase = this.quadCursor * 12;
      this.uvArr[uvBase] = u0;     this.uvArr[uvBase + 1] = 0;
      this.uvArr[uvBase + 2] = u0; this.uvArr[uvBase + 3] = 1;
      this.uvArr[uvBase + 4] = u1; this.uvArr[uvBase + 5] = 1;
      this.uvArr[uvBase + 6] = u0; this.uvArr[uvBase + 7] = 0;
      this.uvArr[uvBase + 8] = u1; this.uvArr[uvBase + 9] = 1;
      this.uvArr[uvBase + 10] = u1; this.uvArr[uvBase + 11] = 0;

      this.quadCursor++;
    }
  }

  public endFrame(elapsedSec: number, intensity: number): void {
    this.mesh.visible = this.quadCursor > 0 && intensity > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.geometry.setDrawRange(0, this.quadCursor * 6);
    (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.mesh.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    this.mat.uniforms.uTime.value = elapsedSec;
    this.mat.uniforms.uIntensity.value = intensity;
  }
}

/** 深空完整光滑黑曜重水银镜面星球 Shader（彻底去除难看横条纹，升级 8 点真实球面同心液态金属波纹荡漾！） */
function createSmoothMercuryPlanetMaterial(isAllianceOwned: boolean): THREE.ShaderMaterial {
  const darkMetal = isAllianceOwned ? 0x02040a : 0x060504;
  const midMetal = isAllianceOwned ? 0x0d213d : 0x261d14;
  const brightSpec = isAllianceOwned ? 0xcce8ff : 0xfde68a;
  const rimAccent = isAllianceOwned ? 0x38bdf8 : 0xf59e0b;

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAimDir: { value: new THREE.Vector3(-1, 0, 0) },
      uCenterGlow: { value: 0 },
      uFireFlash: { value: 0 },
      uHitPulse: { value: 0 },
      ...createLiquidMetalRippleUniforms(),
      uDarkColor: { value: new THREE.Color(darkMetal) },
      uMidColor: { value: new THREE.Color(midMetal) },
      uSpecColor: { value: new THREE.Color(brightSpec) },
      uRimColor: { value: new THREE.Color(rimAccent) },
      uLightDir1: { value: new THREE.Vector3(0.58, 0.68, 0.45).normalize() },
      uLightDir2: { value: new THREE.Vector3(-0.72, -0.25, -0.64).normalize() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uAimDir;
      uniform float uHitPulse;
      uniform float uCenterGlow;

      ${LIQUID_METAL_RIPPLE_VERT_GLSL}

      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying float vAimDot;

      float mercuryWave(vec3 p, float t) {
        float w1 = sin(p.x * 0.036 + t * 0.72) * cos(p.z * 0.036 - t * 0.62);
        float w2 = sin((p.y * 0.048 - p.x * 0.028) + t * 0.95) * 0.45;
        float w3 = cos((p.x + p.y + p.z) * 0.062 - t * 1.25) * 0.20;
        return w1 + w2 + w3;
      }

      void main() {
        vec3 dir = normalize(position);
        vLocalDir = dir;
        float aimDot = dot(dir, normalize(uAimDir));
        vAimDot = aimDot;

        float baseR = length(position);
        float wave = mercuryWave(position, uTime);
        // 真实 8 点并发球面受击同心液态水银波纹 3D 起伏（彻底移除旧版横条纹！）
        float hitDisp = evalLiquidHitDisp(dir) * 5.8;
        float chargeRipple = sin((1.0 - aimDot) * 140.0 - uTime * 8.5) * smoothstep(0.90, 0.99, aimDot) * uCenterGlow * 1.4;

        vec3 displaced = dir * (baseR + wave * 1.05 + hitDisp + chargeRipple);
        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);

        vec3 nPerturb = normalize(normal + vec3(
          cos(position.x * 0.044 + uTime * 0.72) * 0.042,
          sin(position.y * 0.050 - uTime * 0.65) * 0.042,
          cos(position.z * 0.044 + uTime * 0.80) * 0.042
        ));
        vWorldNormal = normalize(mat3(modelMatrix) * nPerturb);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCenterGlow;
      uniform float uFireFlash;
      uniform float uHitPulse;
      uniform vec3 uDarkColor;
      uniform vec3 uMidColor;
      uniform vec3 uSpecColor;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir1;
      uniform vec3 uLightDir2;

      ${LIQUID_METAL_RIPPLE_FRAG_GLSL}

      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying float vAimDot;

      void main() {
        vec3 geoN = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 unitDir = normalize(vLocalDir);

        // 计算 8 点液态金属受击波纹的精确切向法线斜率与能量吸收波峰高光
        vec3 hitGrad;
        vec3 hitGlow;
        evalLiquidHitSurface(unitDir, geoN, uRimColor, hitGrad, hitGlow);

        // 用波纹斜率实时扭曲镜面法线 → 让水银星海倒影与高光沿同心圆波真实荡漾！
        vec3 N = normalize(geoN - hitGrad);
        vec3 R = reflect(-V, N);

        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float ndvGeo = clamp(dot(geoN, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 3.0);
        float rimHair = pow(1.0 - ndvGeo, 6.5);

        // 深黑曜镜面 + 斜向深蓝银河星云倒影带 + 液态金属高光（大幅提升黑曜反差，波纹折射质感极锐！）
        float skyBand = pow(clamp(1.0 - abs(R.y * 1.55 - R.x * 0.42 + sin(R.x * 3.2 + uTime * 0.14) * 0.24), 0.0, 1.0), 3.4);
        float skyBand2 = pow(clamp(1.0 - abs(R.z * 1.6 + R.y * 0.55 - cos(R.y * 2.8 - uTime * 0.11) * 0.2), 0.0, 1.0), 4.2);
        // 微粒反射星光随波纹法线剧烈跳动
        float rCell = fract(sin(dot(floor(R * 52.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float starGlint = smoothstep(0.985, 0.999, rCell) * (0.45 + 0.55 * (1.0 - ndv));
        float diff1 = clamp(dot(N, uLightDir1), 0.0, 1.0);
        float diff2 = clamp(dot(N, uLightDir2), 0.0, 1.0);
        vec3 H1 = normalize(uLightDir1 + V);
        vec3 H2 = normalize(uLightDir2 + V);
        float spec1 = pow(clamp(dot(N, H1), 0.0, 1.0), 96.0);
        float spec2 = pow(clamp(dot(N, H2), 0.0, 1.0), 28.0);

        float flow = 0.5 + 0.5 * sin(unitDir.x * 16.0 + unitDir.y * 12.0 + uTime * 0.55)
          * cos(unitDir.z * 16.0 - uTime * 0.48);

        vec3 col = mix(uDarkColor, uMidColor, 0.06 + pow(diff1, 1.65) * 0.44 + diff2 * 0.10 + flow * 0.07);
        col += mix(uMidColor, uRimColor, 0.45) * (skyBand * 0.42 + skyBand2 * 0.24);
        col += uSpecColor * (spec1 * 1.25 + spec2 * 0.22 + starGlint * 0.95);
        col += mix(uRimColor, uSpecColor, 0.42) * (fresnel * 0.22 + rimHair * 0.42);

        // 柔和的中心主炮能量倒影 + 齐射整面照亮
        float spotCenter = pow(smoothstep(0.91, 1.0, vAimDot), 2.8);
        float faceIllum = smoothstep(0.25, 0.99, vAimDot);
        col += mix(vec3(0.35, 0.72, 1.0), vec3(0.95, 0.92, 0.85), uCenterGlow) * spotCenter * uCenterGlow * 0.65;
        col += vec3(0.45, 0.78, 1.0) * faceIllum * uFireFlash * 0.55;

        // 叠入液态金属同心波纹能量吸收晕与波峰亮纹（零横条纹！）
        col += hitGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide,
  });
}

/** 雷神之锤无硬边体积主炮光柱 Shader（高阶菲涅尔边缘平滑归零 + 双螺旋高速等离子洪流） */
function createThorBeamShaderMaterial(opts: {
  coreHex: number;
  edgeHex: number;
  speed: number;
  spiralFreq: number;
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
      uSpiralFreq: { value: opts.spiralFreq },
      uOpacity: { value: opts.opacity },
      uEdgePower: { value: opts.edgePower },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      uniform float uSpeed;
      uniform float uSpiralFreq;
      uniform float uOpacity;
      uniform float uEdgePower;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        // 高阶菲涅尔衰减确保圆柱边缘彻底融入太空零硬切！
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float softEdge = pow(ndv, uEdgePower);

        float s1 = 0.5 + 0.5 * sin(vUv.x * 6.28318 * uSpiralFreq + vUv.y * 32.0 - uTime * uSpeed);
        float s2 = 0.5 + 0.5 * sin(-vUv.x * 6.28318 * (uSpiralFreq + 2.0) + vUv.y * 54.0 - uTime * (uSpeed * 1.48));
        float pulse = 0.72 + 0.28 * (s1 * 0.6 + s2 * 0.4);

        float endFade = smoothstep(1.0, 0.85, vUv.y) * smoothstep(0.0, 0.04, vUv.y);
        vec3 col = mix(uEdgeColor, uCoreColor, clamp(softEdge * 0.82 + s1 * 0.25, 0.0, 1.0));
        float alpha = clamp(softEdge * pulse * endFade * uOpacity * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col * (1.2 + uIntensity * 0.6), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

interface ThorTowerNode {
  index: number;
  angle: number;
  surfaceDir: THREE.Vector3;
  group: THREE.Group;
}

interface FloatingBatteryNode {
  anchorDir: THREE.Vector3;
  group: THREE.Group;
  energyMats: THREE.MeshStandardMaterial[];
  basePhase: number;
  emergeLevel: number;
}

const TOWER_COUNT = 8;
const TOWER_RING_ANGLE = 0.27;
const SPIRAL_SEGS_PER_ARM = 26;

export class IserlohnFortress3D {
  public readonly root = new THREE.Group();

  private fortRadius: number;
  private beamRange: number;
  private beamHalfWidth: number;
  private isAlliance: boolean;
  private disposed = false;

  // 1. 完整光滑重水银星球 + 柔和圆形星点 + 星港 + 80座扁平圆堡防御炮台
  private liquidMat: THREE.ShaderMaterial;
  private harbourMount = new THREE.Group();
  private batteriesMount = new THREE.Group();
  private batteries: FloatingBatteryNode[] = [];

  // 2. 雷神之锤 8 座浮游主炮塔总成
  private weaponPivot = new THREE.Group();
  private towers: ThorTowerNode[] = [];
  private towerEnergyMats: THREE.MeshStandardMaterial[] = [];
  private towerOrangeMats: THREE.MeshStandardMaterial[] = [];
  private muzzlePointLight: THREE.PointLight;

  // 3. 拟真体积光效组件（全部零硬边、零 1px 细线！）
  private haloRibbon: VolumetricRibbonPool;
  private spiralRibbon: VolumetricRibbonPool;
  private towerFlares: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  private centerFlare: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };
  private muzzleFlare: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };

  // 4. 致命红廊 + 无硬边主炮洪流 + 银英动画级「电光缭绕」缠绕闪电池（彻底移除“狮子吼”圆环与杂乱圆点！）
  private corridorGroup = new THREE.Group();
  private corridorStripMat: THREE.MeshBasicMaterial;
  private corridorRailsMat: THREE.LineBasicMaterial;
  private beamGroup = new THREE.Group();
  private beamMats: THREE.ShaderMaterial[] = [];
  private beamLightning: VolumetricLightningPool;

  private tmpVec = new THREE.Vector3();
  private camLocal = new THREE.Vector3();
  private scratchPts: THREE.Vector3[] = [];
  private lastAudioPhase = '';

  constructor(fort: V2FortressState) {
    this.fortRadius = fort.radius;
    this.beamRange = fort.beamRange;
    this.beamHalfWidth = fort.beamHalfWidth;
    this.isAlliance = fort.team === 2;

    this.root.position.set(fort.x, fort.y, fort.z);

    // 预分配复用折线点缓冲，零 GC 抖动
    for (let i = 0; i <= SPIRAL_SEGS_PER_ARM; i++) this.scratchPts.push(new THREE.Vector3());

    // A. 128×84 完整光滑深空重水银星球
    this.liquidMat = createSmoothMercuryPlanetMaterial(this.isAlliance);
    const liquidSphere = new THREE.Mesh(
      new THREE.SphereGeometry(this.fortRadius, 128, 84),
      this.liquidMat,
    );
    this.root.add(liquidSphere);

    // B. 360 颗柔和圆形“500万人要塞微光星点”（彻底告别白方块！）
    this.buildCityBeaconPoints();
    this.root.add(this.harbourMount, this.batteriesMount, this.weaponPivot);

    // C. 动态照明点光源
    this.muzzlePointLight = new THREE.PointLight(0x93c5fd, 0, 950, 1.3);
    this.muzzlePointLight.position.set(this.fortRadius + 48, 0, 0);
    this.weaponPivot.add(this.muzzlePointLight);

    // D. 阶段 2（环塔高压闪电）与 阶段 3~6（八臂螺旋弯曲电流）全部使用宽体积等离子光带！
    this.haloRibbon = new VolumetricRibbonPool(TOWER_COUNT * 24, 0xffffff, 0x60a5fa);
    this.spiralRibbon = new VolumetricRibbonPool(TOWER_COUNT * SPIRAL_SEGS_PER_ARM, 0xffffff, 0x38bdf8);
    this.weaponPivot.add(this.haloRibbon.mesh, this.spiralRibbon.mesh);

    // E. 8 颗炮塔顶部柔和星芒耀斑（零硬边，绝不是白灯泡！）
    for (let i = 0; i < TOWER_COUNT; i++) {
      const fl = createVolumetricFlare({ coreHex: 0xffffff, glowHex: 0x60a5fa, streakStrength: 0.75 });
      fl.mesh.visible = false;
      this.weaponPivot.add(fl.mesh);
      this.towerFlares.push(fl);
    }

    // F. 阶段 5（图 7）中心耀眼星芒奇点 + 开炮瞬间柔和星芒耀斑（彻底消灭半屏灰圆盘！）
    this.centerFlare = createVolumetricFlare({ coreHex: 0xffffff, glowHex: 0x60a5fa, streakStrength: 1.45 });
    this.centerFlare.mesh.position.set(this.fortRadius + 14, 0, 0);
    this.centerFlare.mesh.visible = false;

    this.muzzleFlare = createVolumetricFlare({ coreHex: 0xffffff, glowHex: 0x38bdf8, streakStrength: 1.85 });
    this.muzzleFlare.mesh.position.set(this.fortRadius + 24, 0, 0);
    this.muzzleFlare.mesh.visible = false;
    this.weaponPivot.add(this.centerFlare.mesh, this.muzzleFlare.mesh);

    // G. 致命红廊 + 无硬边主炮洪流 + 12 道缠绕分叉「电光缭绕」体积闪电池（零圆环、零假点！）
    const { stripMat, railsMat } = this.buildDangerCorridor();
    this.corridorStripMat = stripMat;
    this.corridorRailsMat = railsMat;
    this.corridorGroup.visible = false;
    this.weaponPivot.add(this.corridorGroup);

    this.buildThorBeamLayers();
    this.beamGroup.visible = false;
    this.weaponPivot.add(this.beamGroup);

    this.beamLightning = new VolumetricLightningPool(960, 0xffffff, 0x38bdf8, 0x2563eb);
    this.beamLightning.mesh.visible = false;
    this.weaponPivot.add(this.beamLightning.mesh);

    // H. 挂载 Blender OVA 模型
    ensureOvaModelsLoaded().then((models) => {
      if (this.disposed) return;
      this.mountOvaModels(models);
    });
  }

  private buildCityBeaconPoints(): void {
    const count = 360;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const r = this.fortRadius + 1.2;
    for (let i = 0; i < count; i++) {
      const lat = (Math.random() - 0.5) * Math.PI * 0.78;
      const lon = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.cos(lat) * Math.cos(lon) * r;
      pos[i * 3 + 1] = Math.sin(lat) * r;
      pos[i * 3 + 2] = Math.cos(lat) * Math.sin(lon) * r;
      const warm = Math.random() < 0.35;
      col[i * 3] = warm ? 1.0 : 0.70;
      col[i * 3 + 1] = warm ? 0.88 : 0.90;
      col[i * 3 + 2] = warm ? 0.65 : 1.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.root.add(new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 6.5,
        map: getSoftDotTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        depthWrite: false,
      }),
    ));
  }

  private mountOvaModels(models: LoadedOvaModels): void {
    const r = this.fortRadius;

    if (models.tower) {
      const towerScale = 9.0;
      const ca = Math.cos(TOWER_RING_ANGLE);
      const sa = Math.sin(TOWER_RING_ANGLE);
      for (let i = 0; i < TOWER_COUNT; i++) {
        const ang = (i / TOWER_COUNT) * Math.PI * 2 + Math.PI / 8;
        const dir = new THREE.Vector3(ca, Math.cos(ang) * sa, Math.sin(ang) * sa).normalize();

        const grp = cloneOvaModel(models.tower, this.towerEnergyMats, this.towerOrangeMats);
        grp.scale.setScalar(towerScale);
        grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        grp.position.copy(dir).multiplyScalar(r - 14);
        grp.visible = false;

        this.weaponPivot.add(grp);
        this.towers.push({ index: i, angle: ang, surfaceDir: dir, group: grp });
      }
    }

    if (models.harbour) {
      const gatePositions: Array<[number, number]> = [
        [0.42, 0.65], [0.42, -0.65], [-0.45, 2.35], [-0.45, -2.35],
      ];
      for (const [lat, lon] of gatePositions) {
        const dir = new THREE.Vector3(
          Math.cos(lat) * Math.cos(lon),
          Math.sin(lat),
          Math.cos(lat) * Math.sin(lon),
        ).normalize();
        const hObj = cloneOvaModel(models.harbour, []);
        hObj.scale.setScalar(r * 0.046);
        hObj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        hObj.position.copy(dir).multiplyScalar(r - 1.2);
        this.harbourMount.add(hObj);
      }
    }

    if (models.battery) {
      const count = 80;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const radAtY = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * i;
        const dir = new THREE.Vector3(Math.cos(theta) * radAtY, y * 0.90, Math.sin(theta) * radAtY).normalize();

        const eMats: THREE.MeshStandardMaterial[] = [];
        const bObj = cloneOvaModel(models.battery, eMats);
        bObj.scale.setScalar(r * 0.018);
        bObj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        bObj.position.copy(dir).multiplyScalar(r - 2.6);
        this.batteriesMount.add(bObj);

        this.batteries.push({
          anchorDir: dir,
          group: bObj,
          energyMats: eMats,
          basePhase: i * 0.61,
          emergeLevel: 0.0,
        });
      }
    }
  }

  private buildDangerCorridor(): { stripMat: THREE.MeshBasicMaterial; railsMat: THREE.LineBasicMaterial } {
    const r = this.fortRadius;
    const len = this.beamRange - r;
    const w = this.beamHalfWidth * 2;

    const stripGeo = new THREE.PlaneGeometry(len, w);
    stripGeo.rotateX(-Math.PI / 2);
    stripGeo.translate(r + len * 0.5, 2, 0);
    const stripMat = new THREE.MeshBasicMaterial({
      color: 0xdc2626, transparent: true, opacity: 0.11,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);

    const pts: THREE.Vector3[] = [
      new THREE.Vector3(r, 3, -this.beamHalfWidth), new THREE.Vector3(this.beamRange, 3, -this.beamHalfWidth),
      new THREE.Vector3(r, 3, this.beamHalfWidth),  new THREE.Vector3(this.beamRange, 3, this.beamHalfWidth),
    ];
    for (let x = r + 180; x < this.beamRange; x += 240) {
      pts.push(
        new THREE.Vector3(x, 3, -this.beamHalfWidth), new THREE.Vector3(x + 54, 3, 0),
        new THREE.Vector3(x, 3, this.beamHalfWidth),  new THREE.Vector3(x + 54, 3, 0),
      );
    }
    const railsMat = new THREE.LineBasicMaterial({
      color: 0xfca5a5, transparent: true, opacity: 0.72, depthWrite: false,
    });
    const rails = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), railsMat);

    this.corridorGroup.add(strip, rails);
    return { stripMat, railsMat };
  }

  private buildThorBeamLayers(): void {
    const r = this.fortRadius;
    const len = this.beamRange - r;

    // 3 层高阶菲涅尔柔和体积主炮光柱（edgePower >= 2.0 彻底消除圆柱硬边！）
    const layerSpecs = [
      { radius: this.beamHalfWidth * 0.30, coreHex: 0xffffff, edgeHex: 0xe0f2fe, speed: 40.0, spiralFreq: 2.0, opacity: 0.99, edgePower: 1.8 },
      { radius: this.beamHalfWidth * 0.68, coreHex: 0xbae6fd, edgeHex: 0x0284c7, speed: 28.0, spiralFreq: 3.0, opacity: 0.80, edgePower: 2.4 },
      { radius: this.beamHalfWidth * 1.25, coreHex: 0x60a5fa, edgeHex: 0x1d4ed8, speed: 18.0, spiralFreq: 4.0, opacity: 0.36, edgePower: 3.2 },
    ];
    for (const ls of layerSpecs) {
      const geo = new THREE.CylinderGeometry(ls.radius * 1.12, ls.radius * 0.58, len, 36, 1, true);
      geo.rotateZ(-Math.PI / 2);
      geo.translate(r + len * 0.5, 0, 0);
      const mat = createThorBeamShaderMaterial(ls);
      this.beamMats.push(mat);
      this.beamGroup.add(new THREE.Mesh(geo, mat));
    }
  }

  private fastNoise(seed: number): number {
    const x = Math.sin(seed * 12.9898) * 43758.5453;
    return (x - Math.floor(x)) - 0.5;
  }

  public update(
    fort: V2FortressState,
    elapsedSec: number,
    dtSec: number,
    enemyNearby: boolean,
    camera: THREE.Camera,
  ): number {
    this.root.visible = !fort.destroyed;
    if (fort.destroyed) {
      if (this.lastAudioPhase !== 'destroyed') {
        this.lastAudioPhase = 'destroyed';
        superweaponAudio.stopAll(0.2);
      }
      return 0;
    }

    if (fort.phase !== this.lastAudioPhase) {
      this.lastAudioPhase = fort.phase;
      if (fort.phase === 'telegraph' || fort.phase === 'firing' || fort.phase === 'overheat') {
        superweaponAudio.triggerTacticalThorPhase(fort.phase, fort.phaseDurationSec);
      }
    }

    this.weaponPivot.rotation.y = -fort.aimHeading;
    this.weaponPivot.updateMatrixWorld(true);
    // 将相机位置转入 weaponPivot 局部空间，供宽体积闪电光带精确朝向相机展开！
    this.camLocal.copy(camera.position);
    this.weaponPivot.worldToLocal(this.camLocal);

    const aimX = Math.cos(fort.aimHeading);
    const aimZ = Math.sin(fort.aimHeading);
    const r = this.fortRadius;
    const prog = Math.min(1, Math.max(0, fort.phaseElapsedSec / Math.max(0.1, fort.phaseDurationSec)));

    let towerEmerge = 0;
    let haloIntensity = 0;
    let spiralReach = 0;
    let centerIgnition = 0;
    let fireFlash = 0;
    let shakeAmp = 0;

    if (fort.phase === 'telegraph') {
      towerEmerge = Math.min(1, prog / 0.28);
      if (prog >= 0.26) {
        haloIntensity = prog < 0.52 ? Math.min(1, (prog - 0.26) / 0.16) : Math.max(0.22, 1 - (prog - 0.52) * 1.4);
      }
      if (prog >= 0.46) {
        spiralReach = Math.min(1, (prog - 0.46) / 0.32);
      }
      if (prog >= 0.80) {
        centerIgnition = Math.min(1, (prog - 0.80) / 0.20);
        shakeAmp = 2.6 * centerIgnition;
      }
    } else if (fort.phase === 'firing') {
      towerEmerge = 1.0;
      haloIntensity = 0.55;
      spiralReach = 1.0;
      centerIgnition = 1.0;
      const fade = prog < 0.78 ? 1.0 : Math.max(0.08, (1 - prog) / 0.22);
      fireFlash = fade;
      shakeAmp = (prog < 0.14 ? 17.5 : 10.0) * fade;
    } else if (fort.phase === 'overheat') {
      towerEmerge = prog < 0.55 ? 1.0 : Math.max(0, 1 - (prog - 0.55) / 0.45);
    }

    // 1. 完整光滑重水银星球 Shader + 同步 8 点精确受击同心波纹！
    this.liquidMat.uniforms.uTime.value = elapsedSec;
    this.liquidMat.uniforms.uAimDir.value.set(aimX, 0, aimZ);
    this.liquidMat.uniforms.uCenterGlow.value = Math.max(centerIgnition, fireFlash);
    this.liquidMat.uniforms.uFireFlash.value = fireFlash;
    this.liquidMat.uniforms.uHitPulse.value = fort.liquidMetalPulse;
    syncLiquidMetalRippleUniforms(this.liquidMat.uniforms, fort.recentHits, elapsedSec);

    // 2. 更新 8 座浮游主炮塔 + 无硬边星芒耀斑
    const showTowers = towerEmerge > 0.01;
    const ringRadius = r * Math.sin(TOWER_RING_ANGLE);
    const tipPositions: THREE.Vector3[] = [];
    for (let i = 0; i < this.towers.length; i++) {
      const tw = this.towers[i];
      tw.group.visible = showTowers;
      const radPos = r - 13.5 + towerEmerge * 12.5;
      tw.group.position.copy(tw.surfaceDir).multiplyScalar(radPos);

      const tipPos = tw.surfaceDir.clone().multiplyScalar(radPos + 10.6);
      tipPositions.push(tipPos);

      const fl = this.towerFlares[i];
      const tipStrength = showTowers ? Math.max(haloIntensity, spiralReach) : 0;
      fl.mesh.visible = tipStrength > 0.04;
      if (fl.mesh.visible) {
        fl.mesh.position.copy(tipPos);
        const sc = 16 + tipStrength * 14 + Math.sin(elapsedSec * 22 + i) * 2.0;
        fl.mesh.scale.setScalar(sc);
        fl.mat.uniforms.uIntensity.value = 0.45 + tipStrength * 0.95;
        fl.mat.uniforms.uTime.value = elapsedSec;
      }
    }

    const coreInt = fort.phase === 'firing' ? 5.0 : (fort.phase === 'overheat' ? 0.5 : 0.8 + Math.max(haloIntensity, spiralReach) * 3.2);
    const coreHex = fort.phase === 'overheat' ? 0xf97316 : (centerIgnition > 0.5 ? 0xffffff : 0x60a5fa);
    for (const m of this.towerEnergyMats) { m.emissive.setHex(coreHex); m.emissiveIntensity = coreInt; }
    const orangePulse = 2.0 + Math.sin(elapsedSec * 8) * 0.8;
    for (const m of this.towerOrangeMats) { m.emissiveIntensity = showTowers ? orangePulse : 0; }

    // 3. 阶段 2（图 4）：8 座炮塔周围的【宽体积等离子高压闪电光带】
    this.haloRibbon.beginFrame();
    if (haloIntensity > 0.05 && tipPositions.length === TOWER_COUNT) {
      const tick = Math.floor(elapsedSec * 22);
      const boltPts: THREE.Vector3[] = [];
      for (let k = 0; k < 7; k++) boltPts.push(new THREE.Vector3());

      for (let i = 0; i < TOWER_COUNT; i++) {
        const pA = tipPositions[i];
        const pB = tipPositions[(i + 1) % TOWER_COUNT];
        // 每对相邻炮塔之间 2 道粗壮跳跃的蓝白等离子电弧
        for (let b = 0; b < 2; b++) {
          for (let s = 0; s <= 6; s++) {
            const t = s / 6;
            const amp = (s === 0 || s === 6) ? 0 : 12.0;
            const sd = tick * 19.3 + i * 7.1 + b * 4.3 + s * 2.1;
            boltPts[s].set(
              pA.x + (pB.x - pA.x) * t + this.fastNoise(sd) * amp,
              pA.y + (pB.y - pA.y) * t + this.fastNoise(sd + 1.3) * amp,
              pA.z + (pB.z - pA.z) * t + this.fastNoise(sd + 2.7) * amp,
            );
          }
          this.haloRibbon.pushPolyline(boltPts, this.camLocal, b === 0 ? 5.2 : 3.2);
        }
      }
    }
    this.haloRibbon.endFrame(elapsedSec, haloIntensity);

    // 4. 阶段 3~6（图 5 → 图 6 → 图 7）：8 道【宽体积八臂螺旋弯曲等离子光带】！
    this.spiralRibbon.beginFrame();
    if (spiralReach > 0.01 && this.towers.length === TOWER_COUNT) {
      const tick = Math.floor(elapsedSec * 24);
      const swirlTwist = 1.10;
      for (let i = 0; i < TOWER_COUNT; i++) {
        const baseAng = this.towers[i].angle;
        for (let s = 0; s <= SPIRAL_SEGS_PER_ARM; s++) {
          const u = (s / SPIRAL_SEGS_PER_ARM) * spiralReach;
          const rad = ringRadius * (1.0 - u);
          const ang = baseAng + swirlTwist * Math.sin(u * Math.PI * 0.68);
          const surfX = Math.sqrt(Math.max(100, r * r - rad * rad)) + 8.5 + u * 5.5;
          const y = Math.cos(ang) * rad;
          const z = Math.sin(ang) * rad;

          const edgeDamp = Math.sin((s / SPIRAL_SEGS_PER_ARM) * Math.PI);
          const sd = tick * 17.1 + i * 9.3 + s * 2.3;
          const jAmp = 3.2 * edgeDamp;
          this.scratchPts[s].set(
            surfX + this.fastNoise(sd) * jAmp * 0.5,
            y + this.fastNoise(sd + 1.1) * jAmp,
            z + this.fastNoise(sd + 2.2) * jAmp,
          );
        }
        // 半宽 9.5u（总宽 ~19u 的体积发光等离子洪流，自带炽白核心与电青辉光！）
        this.spiralRibbon.pushPolyline(this.scratchPts, this.camLocal, 8.5 + centerIgnition * 3.0);
      }
    }
    this.spiralRibbon.endFrame(elapsedSec, spiralReach > 0.01 ? (0.85 + centerIgnition * 0.45) : 0);

    // 5. 阶段 5（图 7）无硬边中心耀眼星芒奇点 + 开炮瞬间柔和耀斑
    const showCenter = centerIgnition > 0.02 || fireFlash > 0.02;
    this.centerFlare.mesh.visible = showCenter;
    if (showCenter) {
      if (fort.phase === 'firing') {
        this.centerFlare.mesh.scale.setScalar((150 + Math.sin(elapsedSec * 30) * 18) * fireFlash);
        this.centerFlare.mat.uniforms.uIntensity.value = 1.6 * fireFlash;
        this.muzzlePointLight.color.setHex(0xffffff);
        this.muzzlePointLight.intensity = 14.0 * fireFlash;
      } else {
        const sc = 36 + centerIgnition * 105 + Math.sin(elapsedSec * 18) * 6;
        this.centerFlare.mesh.scale.setScalar(sc);
        this.centerFlare.mat.uniforms.uIntensity.value = 0.25 + centerIgnition * 1.25;
        this.muzzlePointLight.color.setHex(0xbfdbfe);
        this.muzzlePointLight.intensity = 2.0 + centerIgnition * 7.5;
      }
      this.centerFlare.mat.uniforms.uTime.value = elapsedSec;
    } else {
      this.muzzlePointLight.intensity = haloIntensity * 2.2 + spiralReach * 2.8;
    }

    const showFlash = fort.phase === 'firing' && prog < 0.30;
    this.muzzleFlare.mesh.visible = showFlash;
    if (showFlash) {
      const fT = prog / 0.30;
      this.muzzleFlare.mesh.scale.setScalar(130 + fT * 240);
      this.muzzleFlare.mat.uniforms.uIntensity.value = Math.pow(1 - fT, 1.5) * 2.1;
      this.muzzleFlare.mat.uniforms.uTime.value = elapsedSec;
    }

    // 6. 80 座扁平圆堡式常规防御浮游炮台
    const aimVec = this.tmpVec.set(aimX, 0, aimZ);
    for (const bt of this.batteries) {
      const inThorZone = bt.anchorDir.dot(aimVec) > 0.91 && showTowers;
      const targetEmerge = inThorZone ? -1.4 : (enemyNearby ? 1.0 : -0.35);
      bt.emergeLevel += (targetEmerge - bt.emergeLevel) * Math.min(1, dtSec * 2.6);
      bt.group.position.copy(bt.anchorDir).multiplyScalar(r - 2.6 + bt.emergeLevel * 2.8);
      bt.group.visible = bt.emergeLevel > -0.85;
      const hex = enemyNearby ? 0x93c5fd : 0x38bdf8;
      for (const em of bt.energyMats) { em.emissive.setHex(hex); em.emissiveIntensity = enemyNearby ? 2.0 : 0.6; }
    }

    // 7. 致命红廊
    this.corridorGroup.visible = fort.phase === 'telegraph';
    if (fort.phase === 'telegraph') {
      const freq = prog > 0.80 ? 18.0 : 6.0;
      const blink = 0.5 + 0.5 * Math.sin(elapsedSec * freq);
      this.corridorStripMat.opacity = 0.07 + blink * (prog > 0.80 ? 0.16 : 0.08);
      this.corridorRailsMat.color.setHex(prog > 0.82 ? 0xfef08a : 0xfca5a5);
    }

    // 8. 无硬边主炮洪流 + 动画级「电光缭绕」3D 缠绕分叉高压闪电（零“狮子吼”圆环！）
    const firing = fort.phase === 'firing';
    this.beamGroup.visible = firing;
    this.beamLightning.beginFrame();
    if (firing) {
      const rampIn = Math.min(1, prog / 0.07);
      const intensity = rampIn * fireFlash;
      const wobble = 0.94 + Math.sin(elapsedSec * 44) * 0.08;
      this.beamGroup.scale.set(1, intensity * wobble, intensity * wobble);

      for (const bm of this.beamMats) {
        bm.uniforms.uTime.value = elapsedSec;
        bm.uniforms.uIntensity.value = intensity;
      }

      const span = this.beamRange - r;
      pushBeamCoilingLightning({
        pool: this.beamLightning,
        camLocal: this.camLocal,
        elapsedSec,
        axis: 'x',
        startDist: r + 18,
        length: span,
        beamRadius: this.beamHalfWidth * 0.95,
        boltCount: 11,
        forkCount: 7,
        halfWidth: Math.max(4.5, this.beamHalfWidth * 0.14),
        intensity,
        seedBase: 301.0,
      });
    }
    this.beamLightning.endFrame(elapsedSec, firing ? fireFlash : 0);

    return shakeAmp;
  }

  public dispose(): void {
    this.disposed = true;
    superweaponAudio.stopAll(0.12);
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((m as any).geometry) m.geometry.dispose();
      const mat = (m as any).material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat && typeof mat.dispose === 'function') mat.dispose();
    });
  }
}

export type ThorShowcasePhase = 'idle' | 'awaken' | 'emerge' | 'halo' | 'spiral' | 'compress' | 'firing' | 'retract';

export interface ThorShowcaseStatus {
  active: boolean;
  phase: ThorShowcasePhase;
  label: string;
  progress: number;   // 0..1 总体演出进度
  dolly: number;      // 0..1 镜头缓缓拉远并向左侧深空走廊微移，强化巨炮纵深压迫感！
  glow: number;
  fireFlash: number;
  shake: number;
}

/**
 * 战略低轨特写专用的【完整 OVA 七段式雷神之锤演出总成】：
 * 直接复用战术端 Blender 5.3 八座主炮塔 GLB + 宽体积等离子闪电光带 + 无硬边星芒耀斑 + 三层柔和主炮洪流 + 激波环 + 余烬！
 * 平时完全隐匿在液态水银表层之下（root.visible = false），点击「发射雷神之锤」后执行 11.5 秒完整动画演出并自动沉降回收。
 */
export class ThorHammerShowcaseRig {
  public readonly root = new THREE.Group();

  private fortRadius: number;
  private beamRange: number;
  private beamHalfWidth: number;
  private disposed = false;

  private towers: ThorTowerNode[] = [];
  private towerEnergyMats: THREE.MeshStandardMaterial[] = [];
  private towerOrangeMats: THREE.MeshStandardMaterial[] = [];
  private muzzlePointLight: THREE.PointLight;
  private haloRibbon: VolumetricRibbonPool;
  private spiralRibbon: VolumetricRibbonPool;
  private towerFlares: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];
  private centerFlare: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };
  private muzzleFlare: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };

  private beamGroup = new THREE.Group();
  private beamMats: THREE.ShaderMaterial[] = [];
  private beamLightning: VolumetricLightningPool;

  private camLocal = new THREE.Vector3();
  private scratchPts: THREE.Vector3[] = [];
  private active = false;
  private seqTime = 0;
  private readonly totalDuration = 22.8;

  constructor(opts: { fortRadius: number; beamRange?: number; beamHalfWidth?: number }) {
    this.fortRadius = opts.fortRadius;
    this.beamRange = opts.beamRange ?? opts.fortRadius * 6.5;
    this.beamHalfWidth = opts.beamHalfWidth ?? opts.fortRadius * 0.24;

    for (let i = 0; i <= SPIRAL_SEGS_PER_ARM; i++) this.scratchPts.push(new THREE.Vector3());

    this.muzzlePointLight = new THREE.PointLight(0x93c5fd, 0, this.fortRadius * 6.0, 1.2);
    this.muzzlePointLight.position.set(this.fortRadius + 52, 0, 0);
    this.root.add(this.muzzlePointLight);

    this.haloRibbon = new VolumetricRibbonPool(TOWER_COUNT * 24, 0xffffff, 0x60a5fa);
    this.spiralRibbon = new VolumetricRibbonPool(TOWER_COUNT * SPIRAL_SEGS_PER_ARM, 0xffffff, 0x38bdf8);
    this.root.add(this.haloRibbon.mesh, this.spiralRibbon.mesh);

    for (let i = 0; i < TOWER_COUNT; i++) {
      const fl = createVolumetricFlare({ coreHex: 0xffffff, glowHex: 0x60a5fa, streakStrength: 0.78 });
      fl.mesh.visible = false;
      this.root.add(fl.mesh);
      this.towerFlares.push(fl);
    }

    this.centerFlare = createVolumetricFlare({ coreHex: 0xffffff, glowHex: 0x60a5fa, streakStrength: 1.55 });
    this.centerFlare.mesh.position.set(this.fortRadius + 16, 0, 0);
    this.centerFlare.mesh.visible = false;

    this.muzzleFlare = createVolumetricFlare({ coreHex: 0xffffff, glowHex: 0x38bdf8, streakStrength: 1.95 });
    this.muzzleFlare.mesh.position.set(this.fortRadius + 28, 0, 0);
    this.muzzleFlare.mesh.visible = false;
    this.root.add(this.centerFlare.mesh, this.muzzleFlare.mesh);

    // 3 层无硬边高阶菲涅尔主炮洪流 + 12 道缠绕分叉「电光缭绕」体积闪电池（彻底去除“狮子吼”圆环与圆点粒子！）
    const r = this.fortRadius;
    const len = this.beamRange - r;
    const layerSpecs = [
      { radius: this.beamHalfWidth * 0.30, coreHex: 0xffffff, edgeHex: 0xe0f2fe, speed: 40.0, spiralFreq: 2.0, opacity: 0.99, edgePower: 1.8 },
      { radius: this.beamHalfWidth * 0.68, coreHex: 0xbae6fd, edgeHex: 0x0284c7, speed: 28.0, spiralFreq: 3.0, opacity: 0.82, edgePower: 2.4 },
      { radius: this.beamHalfWidth * 1.28, coreHex: 0x60a5fa, edgeHex: 0x1d4ed8, speed: 18.0, spiralFreq: 4.0, opacity: 0.38, edgePower: 3.2 },
    ];
    for (const ls of layerSpecs) {
      const geo = new THREE.CylinderGeometry(ls.radius * 1.15, ls.radius * 0.56, len, 36, 1, true);
      geo.rotateZ(-Math.PI / 2);
      geo.translate(r + len * 0.5, 0, 0);
      const mat = createThorBeamShaderMaterial(ls);
      this.beamMats.push(mat);
      this.beamGroup.add(new THREE.Mesh(geo, mat));
    }
    this.beamGroup.visible = false;
    this.root.add(this.beamGroup);

    this.beamLightning = new VolumetricLightningPool(960, 0xffffff, 0x38bdf8, 0x2563eb);
    this.beamLightning.mesh.visible = false;
    this.root.add(this.beamLightning.mesh);

    this.root.visible = false;

    ensureOvaModelsLoaded().then((models) => {
      if (this.disposed || !models.tower) return;
      const towerScale = this.fortRadius * 0.050;
      const ca = Math.cos(TOWER_RING_ANGLE);
      const sa = Math.sin(TOWER_RING_ANGLE);
      for (let i = 0; i < TOWER_COUNT; i++) {
        const ang = (i / TOWER_COUNT) * Math.PI * 2 + Math.PI / 8;
        const dir = new THREE.Vector3(ca, Math.cos(ang) * sa, Math.sin(ang) * sa).normalize();
        const grp = cloneOvaModel(models.tower, this.towerEnergyMats, this.towerOrangeMats);
        grp.scale.setScalar(towerScale);
        grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        grp.position.copy(dir).multiplyScalar(this.fortRadius - 16);
        grp.visible = false;
        this.root.add(grp);
        this.towers.push({ index: i, angle: ang, surfaceDir: dir, group: grp });
      }
    });
  }

  public trigger(): boolean {
    if (this.active) return false;
    this.active = true;
    this.seqTime = 0;
    this.root.visible = true;
    return true;
  }

  public reset(): void {
    this.active = false;
    this.seqTime = 0;
    this.root.visible = false;
    this.beamGroup.visible = false;
    this.beamLightning.mesh.visible = false;
    this.centerFlare.mesh.visible = false;
    this.muzzleFlare.mesh.visible = false;
    this.muzzlePointLight.intensity = 0;
    for (const tw of this.towers) tw.group.visible = false;
    for (const fl of this.towerFlares) fl.mesh.visible = false;
  }

  private fastNoise(seed: number): number {
    const x = Math.sin(seed * 12.9898) * 43758.5453;
    return (x - Math.floor(x)) - 0.5;
  }

  public update(elapsedSec: number, dtSec: number, camera: THREE.Camera): ThorShowcaseStatus {
    if (!this.active) {
      this.root.visible = false;
      return { active: false, phase: 'idle', label: '发射雷神之锤', progress: 0, dolly: 0, glow: 0, fireFlash: 0, shake: 0 };
    }

    this.seqTime += dtSec;
    if (this.seqTime >= this.totalDuration) {
      this.reset();
      return { active: false, phase: 'idle', label: '发射雷神之锤', progress: 0, dolly: 0, glow: 0, fireFlash: 0, shake: 0 };
    }

    this.root.visible = true;
    this.root.updateMatrixWorld(true);
    this.camLocal.copy(camera.position);
    this.root.worldToLocal(this.camLocal);

    const t = this.seqTime;
    const r = this.fortRadius;
    const scaleRatio = r / 180;
    const progress = Math.min(1, t / this.totalDuration);

    // 电影级慢节奏 22.8 秒 OVA 压迫感时间轴：
    // [0.0..1.4]  阶段 0：液面深层能源觉醒（黑曜水银开始悸动泛蓝，炮塔尚未露出——暴风雨前的宁静）
    // [1.4..4.6]  阶段 1：八座巨型炮塔沉重缓升（easeOutCubic 粘稠液态金属阻力感 + 橙灯渐亮）
    // [4.6..8.6]  阶段 2：环塔高压电弧试燃 → 渐强共振
    // [8.6..13.0] 阶段 3：八臂螺旋风车缓缓沿液面旋聚（3.8 秒厚重推进）
    // [13.0..15.2]阶段 4：奇点临界蓄能 + 最后 0.55 秒「窒息向心坍缩」静默停顿！
    // [15.2..19.4]阶段 5：⚡ 雷神之锤主炮全功率洪流齐射（4.2 秒压倒性毁灭洪流）
    // [19.4..22.8]阶段 6：熔岩橙红过热冷却 → 沉重沉降回漆黑液面之下
    let towerEmerge = 0;
    let haloIntensity = 0;
    let spiralReach = 0;
    let centerIgnition = 0;
    let compressPinch = 0; // 0..1：发射前 0.55s 的向心坍缩蓄力
    let fireFlash = 0;
    let firing = false;
    let fireProg = 0;
    let overheat = false;
    let awakenGlow = 0;
    let dolly = 0;
    let phase: ThorShowcasePhase = 'awaken';
    let label = '要塞深层能源觉醒…';
    let shake = 0;

    if (t < 1.4) {
      phase = 'awaken';
      label = '1/6 · 敌军舰队逼近炮击 · 主炮反应炉觉醒';
      awakenGlow = (t / 1.4) * 0.42;
      dolly = (t / 1.4) * 0.45;
    } else if (t < 4.6) {
      phase = 'emerge';
      label = '2/6 · 顶着敌火 · 8 座粒子收敛塔浮升就位';
      const u = (t - 1.4) / 3.2;
      // 沉重粘稠缓出曲线，体现 60km 巨型机械冲破重液态水银的厚重质量感
      towerEmerge = 1 - Math.pow(1 - u, 2.6);
      awakenGlow = 0.42 + u * 0.14;
      dolly = 0.45 + u * 0.35;
      if (t > 3.8) haloIntensity = ((t - 3.8) / 0.8) * 0.35;
    } else if (t < 8.6) {
      phase = 'halo';
      label = '3/6 · 环路高压放电 · 磁场锁定敌阵';
      const u = (t - 4.6) / 4.0;
      towerEmerge = 1;
      haloIntensity = 0.35 + Math.pow(u, 0.75) * 0.72;
      dolly = 0.80 + u * 0.12;
      if (t > 7.8) spiralReach = ((t - 7.8) / 0.8) * 0.12;
    } else if (t < 13.0) {
      phase = 'spiral';
      label = '4/6 · 8 路粒子流向心收敛';
      const u = (t - 8.6) / 4.4;
      towerEmerge = 1;
      haloIntensity = 0.92 - u * 0.38;
      spiralReach = Math.min(1, 0.12 + Math.pow(u, 0.92) * 0.88);
      dolly = 0.92 + u * 0.08;
      if (u > 0.72) {
        centerIgnition = ((u - 0.72) / 0.28) * 0.45;
        shake = 1.2 * centerIgnition;
      }
    } else if (t < 15.2) {
      phase = 'compress';
      const u = (t - 13.0) / 2.2;
      towerEmerge = 1;
      haloIntensity = 0.54 * (1 - u * 0.35);
      spiralReach = 1;
      dolly = 1.0;
      if (t < 14.65) {
        label = '5/6 · 焦斑临界压缩 · 瞄准敌军中阵';
        centerIgnition = 0.45 + ((t - 13.0) / 1.65) * 0.65;
        shake = 1.6 + centerIgnition * 2.2;
      } else {
        // 发射前 0.55 秒焦斑骤缩临界停顿
        label = '⚡ 焦斑临界锁定 · 主炮点火';
        compressPinch = (t - 14.65) / 0.55;
        centerIgnition = 1.1;
        shake = 4.2 * (1 - compressPinch * 0.45);
      }
    } else if (t < 19.4) {
      phase = 'firing';
      label = '⚡ 雷神之锤贯阵齐射 · 敌军中阵蒸发！';
      firing = true;
      fireProg = (t - 15.2) / 4.2;
      towerEmerge = 1;
      haloIntensity = 0.62 * (1 - fireProg * 0.4);
      spiralReach = 1;
      centerIgnition = 1;
      dolly = 1.0;
      fireFlash = fireProg < 0.76 ? 1.0 : Math.max(0.04, (1 - fireProg) / 0.24);
      shake = (fireProg < 0.14 ? 12.5 : 5.8) * fireFlash;
    } else {
      phase = 'retract';
      label = '6/6 · 敌阵中空大洞显露 · 收敛塔冷却回收';
      overheat = true;
      const rp = (t - 19.4) / 3.4;
      const sinkU = rp < 0.32 ? 0 : (rp - 0.32) / 0.68;
      towerEmerge = Math.max(0, 1 - Math.pow(sinkU, 1.55));
      // 保留宽景 2.4 秒清晰展示敌阵中央被轰穿的大洞，最后 1 秒再优雅拉回！
      dolly = rp < 0.70 ? 1.0 : Math.max(0, 1 - (rp - 0.70) / 0.30);
    }

    const showTowers = towerEmerge > 0.01;
    const ringRadius = r * Math.sin(TOWER_RING_ANGLE);
    const tipPositions: THREE.Vector3[] = [];
    for (let i = 0; i < this.towers.length; i++) {
      const tw = this.towers[i];
      tw.group.visible = showTowers;
      const radPos = r - 15 * scaleRatio + towerEmerge * 14 * scaleRatio;
      tw.group.position.copy(tw.surfaceDir).multiplyScalar(radPos);

      const tipPos = tw.surfaceDir.clone().multiplyScalar(radPos + 12.0 * scaleRatio);
      tipPositions.push(tipPos);

      const fl = this.towerFlares[i];
      const tipStrength = showTowers ? Math.max(haloIntensity, spiralReach) : 0;
      fl.mesh.visible = tipStrength > 0.04;
      if (fl.mesh.visible) {
        fl.mesh.position.copy(tipPos);
        fl.mesh.scale.setScalar((16 + tipStrength * 16 + Math.sin(elapsedSec * 16 + i) * 2.0) * scaleRatio);
        fl.mat.uniforms.uIntensity.value = 0.42 + tipStrength * 0.95;
        fl.mat.uniforms.uTime.value = elapsedSec;
      }
    }

    const coreInt = firing ? 5.2 : (overheat ? 1.15 : 0.7 + Math.max(haloIntensity, spiralReach) * 3.4);
    const coreHex = overheat ? 0xf97316 : (centerIgnition > 0.5 ? 0xffffff : 0x60a5fa);
    for (const m of this.towerEnergyMats) { m.emissive.setHex(coreHex); m.emissiveIntensity = coreInt; }
    // 浮升阶段炮塔橙灯依次逐座苏醒点亮！
    const orangePulse = 1.9 + Math.sin(elapsedSec * 6.5) * 0.7;
    for (const m of this.towerOrangeMats) { m.emissiveIntensity = showTowers ? orangePulse * Math.min(1, towerEmerge * 1.4) : 0; }

    // 环塔高压等离子闪电光带（降频至 15Hz 跳动，比 22Hz 更厚重有压迫感！）
    this.haloRibbon.beginFrame();
    if (haloIntensity > 0.05 && tipPositions.length === TOWER_COUNT) {
      const tick = Math.floor(elapsedSec * 15);
      const boltPts: THREE.Vector3[] = [];
      for (let k = 0; k < 7; k++) boltPts.push(new THREE.Vector3());
      for (let i = 0; i < TOWER_COUNT; i++) {
        const pA = tipPositions[i];
        const pB = tipPositions[(i + 1) % TOWER_COUNT];
        for (let b = 0; b < 2; b++) {
          for (let s = 0; s <= 6; s++) {
            const u = s / 6;
            const amp = (s === 0 || s === 6) ? 0 : (9.5 + haloIntensity * 4.5) * scaleRatio;
            const sd = tick * 19.3 + i * 7.1 + b * 4.3 + s * 2.1;
            boltPts[s].set(
              pA.x + (pB.x - pA.x) * u + this.fastNoise(sd) * amp,
              pA.y + (pB.y - pA.y) * u + this.fastNoise(sd + 1.3) * amp,
              pA.z + (pB.z - pA.z) * u + this.fastNoise(sd + 2.7) * amp,
            );
          }
          this.haloRibbon.pushPolyline(boltPts, this.camLocal, (b === 0 ? 5.2 : 3.0) * (0.6 + 0.4 * haloIntensity) * scaleRatio);
        }
      }
    }
    this.haloRibbon.endFrame(elapsedSec, haloIntensity);

    // 8 路向心粒子流收敛光带：严格锚定在每座固定炮塔顶端（严禁脱离炮塔整体自转！）沿电磁曲率汇入中心焦斑！
    this.spiralRibbon.beginFrame();
    if (spiralReach > 0.01 && this.towers.length === TOWER_COUNT && tipPositions.length === TOWER_COUNT) {
      const tick = Math.floor(elapsedSec * 16);
      const swirlTwist = 0.88;
      const focusX = r + 16 * scaleRatio;
      for (let i = 0; i < TOWER_COUNT; i++) {
        const tip = tipPositions[i];
        const tipRad = Math.hypot(tip.y, tip.z);
        const baseAng = Math.atan2(tip.z, tip.y); // 与 tipPositions[i] 精确锁死，零偏移、不旋转！
        for (let s = 0; s <= SPIRAL_SEGS_PER_ARM; s++) {
          const u = (s / SPIRAL_SEGS_PER_ARM) * spiralReach;
          const rad = tipRad * (1.0 - u);
          // 起点 u=0 严格锁死在炮塔顶端，中段受洛伦兹磁场平滑偏折，终点 u=1 精确汇入中心焦斑
          const ang = baseAng + swirlTwist * Math.sin(u * Math.PI * 0.65) * u;
          const surfX = tip.x + (focusX - tip.x) * Math.pow(u, 0.72);
          const y = Math.cos(ang) * rad;
          const z = Math.sin(ang) * rad;
          const edgeDamp = Math.sin((s / SPIRAL_SEGS_PER_ARM) * Math.PI);
          const sd = tick * 17.1 + i * 9.3 + s * 2.3;
          const jAmp = 2.8 * scaleRatio * edgeDamp;
          this.scratchPts[s].set(
            surfX + this.fastNoise(sd) * jAmp * 0.4,
            y + this.fastNoise(sd + 1.1) * jAmp,
            z + this.fastNoise(sd + 2.2) * jAmp,
          );
        }
        this.spiralRibbon.pushPolyline(this.scratchPts, this.camLocal, (7.4 + centerIgnition * 2.8) * scaleRatio);
      }
    }
    this.spiralRibbon.endFrame(elapsedSec, spiralReach > 0.01 ? (0.85 + centerIgnition * 0.45) : 0);

    // 中心耀眼星芒奇点（含 0.55 秒向心坍缩蓄力！）& 齐射闪光
    const showCenter = centerIgnition > 0.02 || fireFlash > 0.02;
    this.centerFlare.mesh.visible = showCenter;
    if (showCenter) {
      if (firing) {
        this.centerFlare.mesh.scale.setScalar((96 + Math.sin(elapsedSec * 24) * 12) * scaleRatio * fireFlash);
        this.centerFlare.mat.uniforms.uIntensity.value = 1.15 * fireFlash;
        this.muzzlePointLight.color.setHex(0xbae6fd);
        this.muzzlePointLight.intensity = 9.0 * fireFlash;
      } else {
        // 奇点坍缩节拍：先饱满扩张，发射前 0.55 秒骤缩为致密超亮星核，爆发反差翻倍！
        const pinchScale = compressPinch > 0 ? (1.0 - 0.62 * Math.sin(compressPinch * Math.PI * 0.85)) : 1.0;
        const sc = (28 + centerIgnition * 76 + Math.sin(elapsedSec * 14) * 4.5) * pinchScale * scaleRatio;
        this.centerFlare.mesh.scale.setScalar(sc);
        this.centerFlare.mat.uniforms.uIntensity.value = (0.22 + centerIgnition * 1.05) * (1 + compressPinch * 0.85);
        this.muzzlePointLight.color.setHex(0xbfdbfe);
        this.muzzlePointLight.intensity = 1.8 + centerIgnition * 6.0;
      }
      this.centerFlare.mat.uniforms.uTime.value = elapsedSec;
    } else {
      this.muzzlePointLight.intensity = awakenGlow * 2.5 + haloIntensity * 2.4 + spiralReach * 3.0;
    }

    const showFlash = firing && fireProg < 0.28;
    this.muzzleFlare.mesh.visible = showFlash;
    if (showFlash) {
      const fT = fireProg / 0.28;
      this.muzzleFlare.mesh.scale.setScalar((115 + fT * 200) * scaleRatio);
      this.muzzleFlare.mat.uniforms.uIntensity.value = Math.pow(1 - fT, 1.45) * 1.9;
      this.muzzleFlare.mat.uniforms.uTime.value = elapsedSec;
    }

    // 雷神之锤主炮洪流 + 动画级「电光缭绕」3D 缠绕分叉高压电弧（彻底告别“狮子吼”圆环！）
    this.beamGroup.visible = firing;
    this.beamLightning.beginFrame();
    if (firing) {
      const rampIn = Math.min(1, fireProg / 0.06);
      const intensity = rampIn * fireFlash;
      const wobble = 0.94 + Math.sin(elapsedSec * 32) * 0.07;
      this.beamGroup.scale.set(1, intensity * wobble, intensity * wobble);
      for (const bm of this.beamMats) {
        bm.uniforms.uTime.value = elapsedSec * 0.72;
        bm.uniforms.uIntensity.value = intensity;
      }
      const span = this.beamRange - r;
      pushBeamCoilingLightning({
        pool: this.beamLightning,
        camLocal: this.camLocal,
        elapsedSec,
        axis: 'x',
        startDist: r + 22 * scaleRatio,
        length: span,
        beamRadius: this.beamHalfWidth * 0.95,
        boltCount: 12,
        forkCount: 8,
        halfWidth: Math.max(4.8, this.beamHalfWidth * 0.145),
        intensity,
        seedBase: 517.0,
      });
    }
    this.beamLightning.endFrame(elapsedSec, firing ? fireFlash : 0);

    return {
      active: true,
      phase,
      label,
      progress,
      dolly,
      glow: Math.max(awakenGlow, haloIntensity * 0.45, spiralReach * 0.75, centerIgnition, fireFlash),
      fireFlash,
      shake,
    };
  }

  public dispose(): void {
    this.disposed = true;
    superweaponAudio.stopAll(0.12);
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((m as any).geometry) m.geometry.dispose();
      const mat = (m as any).material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat && typeof mat.dispose === 'function') mat.dispose();
    });
  }
}
