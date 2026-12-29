/**
 * strategicV2/electricLightningVFX.ts — 银英硬科幻「电光缭绕」高精 GLSL 体积闪电光带引擎
 *
 * 彻底告别「狮子吼圆环（Shock Rings）」、「假粒子圆点云」与「扁平锯齿纸带」：
 *  1. 面向相机的 3D 动态三角光带池（VolumetricLightningPool）：
 *     - 横向采用高次方尖锐炽白电弧纤芯 pow(1 - d, 10.5) + 饱和电青/钴蓝/紫外等离子辉光 + 边缘严格归零（0.000），
 *       在任意微距特写下皆呈现犀利通透的高压电弧质感，绝无纸带硬边！
 *     - 支持单条光带首尾独立半径衰减（主干锐利、分叉闪电末端渐细至针尖）。
 *  2. 通用「主炮光柱电光缭绕生成器（pushBeamCoilingLightning）」：
 *     - 为伊谢尔伦「雷神之锤」与秃鹰之城「秃鹰之钩」沿光柱全长生成多道缠绕、跃动、带分叉的高压电浆闪电，
 *       还原动画中标志性的「电光缭绕」撕裂感！
 */

import * as THREE from 'three';

function createElectricBoltMaterial(coreHex: number, midHex: number, outerHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uMidColor: { value: new THREE.Color(midHex) },
      uOuterColor: { value: new THREE.Color(outerHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vBright;
      attribute float aBright;
      void main() {
        vUv = uv;
        vBright = aBright;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uOuterColor;
      varying vec2 vUv;
      varying float vBright;

      void main() {
        // vUv.y: 0..1 横向（0.5 = 闪电中心纤芯）；vUv.x: 0..1 沿闪电全长
        float d = abs(vUv.y - 0.5) * 2.0;
        if (d >= 1.0) discard;

        // 严格归零的平滑包络，杜绝任何锯齿纸片硬边！
        float edge = smoothstep(1.0, 0.12, d);
        // 极尖锐高压电弧白炽纤芯 + 饱满饱和电青中层 + 柔蓝/紫外外晕
        float core  = pow(max(0.0, 1.0 - d), 11.0);
        float mid   = exp(-d * d * 7.2) * edge;
        float outer = exp(-d * d * 2.2) * edge * edge;

        // 沿电弧高速窜动的脉冲闪烁
        float surge = 0.78 + 0.22 * sin(vUv.x * 34.0 - uTime * 36.0 + vBright * 12.0);
        float endFade = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.90, vUv.x);

        vec3 col = (uCoreColor * (core * 2.1)
                  + uMidColor  * (mid  * 1.05)
                  + uOuterColor * (outer * 0.55)) * surge * vBright * uIntensity;

        // 峰值温和压缩，防止近景 Bloom 把电光洗成一片白团
        col = col / (vec3(1.0) + col * 0.28) * 1.26;
        float alpha = clamp((core * 1.0 + mid * 0.78 + outer * 0.42) * endFade * vBright * uIntensity, 0.0, 0.96);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function fastHash(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) - 0.5;
}

/** 面向相机的 3D 体积电弧光带池（高对比炽白纤芯 + 柔和电浆外晕，零纸带硬边！） */
export class VolumetricLightningPool {
  public readonly mesh: THREE.Mesh;
  public readonly mat: THREE.ShaderMaterial;
  private posArr: Float32Array;
  private uvArr: Float32Array;
  private brightArr: Float32Array;
  private maxQuads: number;
  private quadCursor = 0;

  private tmpTan = new THREE.Vector3();
  private tmpView = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();

  constructor(maxQuads: number, coreHex = 0xffffff, midHex = 0x38bdf8, outerHex = 0x4f46e5) {
    this.maxQuads = maxQuads;
    const vertCount = maxQuads * 6;
    this.posArr = new Float32Array(vertCount * 3);
    this.uvArr = new Float32Array(vertCount * 2);
    this.brightArr = new Float32Array(vertCount);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uvArr, 2));
    geo.setAttribute('aBright', new THREE.BufferAttribute(this.brightArr, 1));
    this.mat = createElectricBoltMaterial(coreHex, midHex, outerHex);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
  }

  public beginFrame(): void {
    this.quadCursor = 0;
  }

  /** 将一条折线沿相机视线展开为带柔和辉光的 3D 电弧光带（支持首尾宽度渐细！） */
  public pushBolt(
    pts: THREE.Vector3[],
    count: number,
    camLocal: THREE.Vector3,
    halfWidthStart: number,
    halfWidthEnd: number,
    brightness = 1.0,
  ): void {
    if (count < 2) return;
    for (let i = 0; i < count - 1; i++) {
      if (this.quadCursor >= this.maxQuads) return;
      const p0 = pts[i];
      const p1 = pts[i + 1];
      this.tmpTan.subVectors(p1, p0);
      if (this.tmpTan.lengthSq() < 1e-8) continue;
      this.tmpTan.normalize();

      this.tmpView.set(
        camLocal.x - (p0.x + p1.x) * 0.5,
        camLocal.y - (p0.y + p1.y) * 0.5,
        camLocal.z - (p0.z + p1.z) * 0.5,
      ).normalize();

      this.tmpSide.crossVectors(this.tmpTan, this.tmpView);
      if (this.tmpSide.lengthSq() < 1e-6) this.tmpSide.set(0, 1, 0);
      else this.tmpSide.normalize();

      const u0 = i / (count - 1);
      const u1 = (i + 1) / (count - 1);
      const w0 = halfWidthStart + (halfWidthEnd - halfWidthStart) * u0;
      const w1 = halfWidthStart + (halfWidthEnd - halfWidthStart) * u1;

      const sx0 = this.tmpSide.x * w0, sy0 = this.tmpSide.y * w0, sz0 = this.tmpSide.z * w0;
      const sx1 = this.tmpSide.x * w1, sy1 = this.tmpSide.y * w1, sz1 = this.tmpSide.z * w1;

      const ax = p0.x - sx0, ay = p0.y - sy0, az = p0.z - sz0;
      const bx = p0.x + sx0, by = p0.y + sy0, bz = p0.z + sz0;
      const cx = p1.x - sx1, cy = p1.y - sy1, cz = p1.z - sz1;
      const dx = p1.x + sx1, dy = p1.y + sy1, dz = p1.z + sz1;

      const pBase = this.quadCursor * 18;
      this.posArr[pBase] = ax;     this.posArr[pBase + 1] = ay;  this.posArr[pBase + 2] = az;
      this.posArr[pBase + 3] = bx; this.posArr[pBase + 4] = by;  this.posArr[pBase + 5] = bz;
      this.posArr[pBase + 6] = dx; this.posArr[pBase + 7] = dy;  this.posArr[pBase + 8] = dz;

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

      const bBase = this.quadCursor * 6;
      for (let k = 0; k < 6; k++) this.brightArr[bBase + k] = brightness;

      this.quadCursor++;
    }
  }

  public endFrame(elapsedSec: number, intensity: number): void {
    this.mesh.visible = this.quadCursor > 0 && intensity > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.geometry.setDrawRange(0, this.quadCursor * 6);
    (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.mesh.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    (this.mesh.geometry.attributes.aBright as THREE.BufferAttribute).needsUpdate = true;
    this.mat.uniforms.uTime.value = elapsedSec;
    this.mat.uniforms.uIntensity.value = intensity;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

const SCRATCH_MAIN: THREE.Vector3[] = Array.from({ length: 72 }, () => new THREE.Vector3());
const SCRATCH_FORK: THREE.Vector3[] = Array.from({ length: 16 }, () => new THREE.Vector3());

/**
 * 在主炮光柱周围生成银英动画级「电光缭绕」：
 * 多道不规则螺旋缠绕的犀利折线主电弧 + 随机向外劈裂渐细的分叉支电弧（彻底取代“狮子吼圆环”！）
 * - axis: 'x'（伊谢尔伦雷神之锤沿 +X 轴）或 'z'（秃鹰之城超X光炮沿 +Z 轴）
 */
export function pushBeamCoilingLightning(opts: {
  pool: VolumetricLightningPool;
  camLocal: THREE.Vector3;
  elapsedSec: number;
  axis: 'x' | 'z';
  startDist: number;
  length: number;
  beamRadius: number;
  boltCount: number;
  forkCount: number;
  halfWidth: number;
  intensity: number;
  seedBase?: number;
}): void {
  const {
    pool, camLocal, elapsedSec, axis, startDist, length,
    beamRadius, boltCount, forkCount, halfWidth, intensity,
  } = opts;
  if (intensity <= 0.01 || length <= 1) return;

  const seedBase = opts.seedBase ?? 101.0;
  // 18Hz 高压电弧抽动节拍 + 64 段精细折线（彻底消灭粗大折线多边形感，还原银英作画级细密锯齿电光缭绕！）
  const tick = Math.floor(elapsedSec * 18.0);
  const segs = 60;

  const setAxisPt = (out: THREE.Vector3, along: number, c1: number, c2: number) => {
    if (axis === 'x') out.set(along, c1, c2);
    else out.set(c1, c2, along);
  };

  for (let b = 0; b < boltCount; b++) {
    const bSeed = seedBase + b * 23.17;
    const flicker = 0.65 + 0.35 * Math.sin(elapsedSec * (24.0 + b * 3.1) + bSeed);
    const dirSign = b % 2 === 0 ? 1.0 : -1.0;
    const segSpan = b < 4 ? 0.94 : (0.46 + (b % 3) * 0.16);
    const travel = b < 4 ? 0.0 : ((elapsedSec * (0.58 + (b % 4) * 0.14) + b * 0.27) % Math.max(0.15, 1.0 - segSpan));
    const uStart = travel;
    const uEnd = Math.min(1.0, uStart + segSpan);

    const baseAngle = (b / boltCount) * Math.PI * 2 + elapsedSec * dirSign * (1.35 + (b % 3) * 0.45);
    const turns = (1.75 + (b % 3) * 0.65) * dirSign;
    const radialScale = 0.72 + (b % 3) * 0.20;

    for (let s = 0; s <= segs; s++) {
      const f = s / segs;
      const u = uStart + (uEnd - uStart) * f;
      const along = startDist + u * length;
      const env = Math.sin(f * Math.PI);

      // 三级分形锯齿（平滑宏观螺旋 + 中频电弧拐弯 + 细碎尖锐高频锯齿！）
      const kMacro = fastHash(tick * 5.3 + bSeed + Math.floor(s / 6) * 3.1);
      const kMid   = fastHash(tick * 13.7 + bSeed + Math.floor(s / 2) * 5.7);
      const kMicro = fastHash(tick * 29.3 + bSeed + s * 7.9);
      const ang = baseAngle + u * Math.PI * 2 * turns + kMacro * 0.34 + kMid * 0.16 + kMicro * 0.07;

      const rCone = beamRadius * (0.64 + u * 0.44) * radialScale;
      const rJitter = (kMacro * 0.28 + kMid * 0.22 + kMicro * 0.16) * rCone * (0.28 + 0.72 * env);
      const rNow = Math.max(beamRadius * 0.34, rCone + rJitter);

      setAxisPt(SCRATCH_MAIN[s], along, Math.cos(ang) * rNow, Math.sin(ang) * rNow);
    }

    const hw = halfWidth * (b < 4 ? 1.08 : 0.72);
    pool.pushBolt(SCRATCH_MAIN, segs + 1, camLocal, hw * 1.10, hw * 0.68, flicker * intensity);

    // 细锐多节分叉支电弧（8 段细锯齿向外劈裂渐细至针尖！）
    if (b < forkCount) {
      const branchIdx = 8 + Math.floor(Math.abs(fastHash(tick * 11.3 + bSeed)) * 38);
      const safeIdx = Math.min(segs - 4, Math.max(4, branchIdx));
      const rootPt = SCRATCH_MAIN[safeIdx];
      const fSegs = 8;
      const forkLen = beamRadius * (1.05 + Math.abs(fastHash(tick * 5.9 + bSeed)) * 1.15);
      const fAng = fastHash(tick * 13.7 + bSeed * 2.1) * Math.PI * 2;
      const outC1 = Math.cos(fAng);
      const outC2 = Math.sin(fAng);

      for (let k = 0; k <= fSegs; k++) {
        const fu = k / fSegs;
        const j1 = fastHash(tick * 23.1 + bSeed + k * 5.3) * forkLen * 0.24 * Math.sin(fu * Math.PI);
        const j2 = fastHash(tick * 31.7 + bSeed + k * 7.1) * forkLen * 0.24 * Math.sin(fu * Math.PI);
        const alongOff = fu * forkLen * 0.85;
        const radOff = fu * forkLen;
        if (axis === 'x') {
          SCRATCH_FORK[k].set(rootPt.x + alongOff, rootPt.y + outC1 * radOff + j1, rootPt.z + outC2 * radOff + j2);
        } else {
          SCRATCH_FORK[k].set(rootPt.x + outC1 * radOff + j1, rootPt.y + outC2 * radOff + j2, rootPt.z + alongOff);
        }
      }
      pool.pushBolt(SCRATCH_FORK, fSegs + 1, camLocal, hw * 0.68, hw * 0.10, flicker * 0.88 * intensity);
    }
  }
}
