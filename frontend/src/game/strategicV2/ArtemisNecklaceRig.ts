/**
 * strategicV2/ArtemisNecklaceRig.ts — 海尼森「女神的首饰（Artemis Necklace）」v3.0
 *
 * 1:1 逐帧复刻《Die Neue These》B站/YouTube 完整战斗演出与高精细多轴浑天仪机械美学：
 * 1. v3.0 精雕 Blender 模型：极细外环+古铜锥塔/青蓝三叉天线、变宽收腰双层镂空桁架、双层同心加速鼓环、
 *    上下 M 形香槟金装甲护翼、4×3 尖锥尾镀铬炮束、7 圈同心虹膜 + 8 根可独立发猩红光径向辐条；
 * 2. 完整 22.8 秒六段式硬科幻迎击演出：
 *    - 阶段 1（图 1 & 5）：敌方密集蓝白激光来袭，被卫星球形镜面力场实时弯曲偏折，右侧护盾泛起粉紫偏转波纹；
 *    - 阶段 2（图 6）    ：三轴浑天仪炮环多向转动锁定目标，虹膜 8 根径向辐条渐亮为耀眼猩红；
 *    - 阶段 3（图 7）    ：前端带炽红引导星点，6 道猩红螺旋引导激光自炮口向外逐步编织展开；
 *    - 阶段 4            ：虹膜炽白青点火 + 蓝色等离子前导浪涌沿红螺旋注入；
 *    - 阶段 5            ：卫星周身绽放粉红/蔚蓝球形冲击光环 + 矛尖螺旋纹理炽白青主炮全功率齐射（外缠猩红丝）+ 12 联全景交叉火力网；
 *    - 阶段 6            ：拦截完成，炮环减速恢复优雅多轴静默巡航。
 */

import * as THREE from 'three';
import artemisSatUrl from '../../assets/scene/artemis_satellite.glb?url';
import { createWeatheredMetalMaterial } from './weatheredMetalPBR';
import { cloneCachedGltfScene } from './gltfAssetCache';

export type ArtemisDrillPhase = 'idle' | 'deflect' | 'lock' | 'guide' | 'precursor' | 'firing' | 'standdown';

export interface ArtemisDrillStatus {
  active: boolean;
  phase: ArtemisDrillPhase;
  label: string;
  progress: number;
  inspectMode: boolean;
}

interface ArtemisSatNode {
  index: number;
  orbitAngle: number;
  pivot: THREE.Group;
  outerRing: THREE.Object3D | null;
  midRing: THREE.Object3D | null;
  gunRing: THREE.Object3D | null;
  coreMats: THREE.MeshPhysicalMaterial[];
  spokeMats: THREE.MeshPhysicalMaterial[];
  neonMats: THREE.MeshPhysicalMaterial[];
  pearlGlint: THREE.Sprite;
  irisFlare: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };
  leadStar: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };
  helixMat: THREE.ShaderMaterial;
  helixMesh: THREE.Mesh;
  shockMesh: THREE.Mesh;
  shockMat: THREE.ShaderMaterial;
  precursorMesh: THREE.Mesh;
  precursorMat: THREE.ShaderMaterial;
  beamGroup: THREE.Group;
  beamMats: THREE.ShaderMaterial[];
  baseQuat: THREE.Quaternion;
  deflectQuat: THREE.Quaternion;
  firingQuat: THREE.Quaternion;
  baseOrbitPos: THREE.Vector3;
  fireDelay: number;
}

interface InterceptMissileArc {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  head: THREE.Sprite;
  start: THREE.Vector3;
  ctrl: THREE.Vector3;
  end: THREE.Vector3;
  launchTime: number;
  duration: number;
  pts: THREE.Vector3[];
}

function createPearlStreakTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const cx = w / 2;
  const cy = h / 2;

  const g1 = ctx.createRadialGradient(cx, cy, 0, cx, cy, 38);
  g1.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g1.addColorStop(0.22, 'rgba(232,224,255,0.75)');
  g1.addColorStop(0.55, 'rgba(176,160,235,0.22)');
  g1.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createLinearGradient(0, cy, w, cy);
  g2.addColorStop(0.0, 'rgba(180,165,240,0)');
  g2.addColorStop(0.28, 'rgba(215,205,255,0.38)');
  g2.addColorStop(0.5, 'rgba(255,255,255,0.95)');
  g2.addColorStop(0.72, 'rgba(215,205,255,0.38)');
  g2.addColorStop(1.0, 'rgba(180,165,240,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, cy - 2, w, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** 零硬边虹膜/引导星点耀斑（绝非硬边白灯泡！） */
function createStarFlare(defaultHex: number): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uTint: { value: new THREE.Color(defaultHex) },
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
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uTint;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float edge = smoothstep(1.0, 0.14, r);
        float core = exp(-r * r * 38.0);
        float mid  = exp(-r * r * 9.0) * edge;
        float halo = exp(-r * r * 2.8) * edge * edge;
        float hStreak = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 2.0) * edge;
        float vStreak = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 3.0) * edge * 0.65;
        float shimmer = 0.92 + 0.08 * sin(uTime * 22.0 + r * 6.0);

        vec3 col = (vec3(1.0) * (core * 2.4 + mid * 0.5)
          + uTint * (mid * 1.35 + halo * 0.65 + (hStreak + vStreak) * 1.25)) * uIntensity * shimmer;
        float alpha = clamp((core * 1.2 + mid * 0.85 + halo * 0.5 + (hStreak + vStreak) * 0.8) * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/**
 * 1:1 复刻图 1 & 图 5：敌方密集蓝白激光来袭 → 撞击卫星隐形球形镜面力场后实时弯曲偏折！
 * 包含：24 道沿球面流线弯曲滑过的来袭光束带 + 右侧撞击区的粉紫能量偏转光晕壳！
 */
function createShieldDeflectionFX(): {
  group: THREE.Group;
  laserMat: THREE.ShaderMaterial;
  patchMat: THREE.ShaderMaterial;
} {
  const group = new THREE.Group();

  // 1) 24 道从右前深空(+Z/+X)射入、遇到半径 10.5 球形力场后平滑弯曲偏折的敌方激光带
  const beamCount = 24;
  const segs = 44;
  const vertCount = beamCount * (segs + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const aSeed = new Float32Array(vertCount);
  const aSide = new Float32Array(vertCount);
  const indices: number[] = [];

  let vc = 0;
  let rndS = 918273;
  const rnd = () => { rndS = (rndS * 1664525 + 1013904223) >>> 0; return rndS / 4294967296; };

  for (let b = 0; b < beamCount; b++) {
    const baseV = vc;
    // 在卫星截面前方随机分布入射偏移 (ox, oy)
    const ang = (b / beamCount) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
    const impactR = 1.6 + rnd() * 9.5;
    const oy = Math.sin(ang) * impactR;
    const ox = Math.cos(ang) * impactR;
    const seed = rnd();

    // 构建从右方 (+46) 飞向左侧 (-26) 的流线：接近球心(0,0,0)半径 11.2 时强烈沿径向弯曲偏折绕开卫星！
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs; // 0 = 远端来袭起点, 1 = 偏折飞离末端
      const zTravel = 46 - u * 72; // 沿局部 +Z -> -Z（在 0 号卫星特写中正好是从右侧射入向左侧偏折！）
      // 计算势流绕球偏折（与图 1/5 右侧激光遇盾柔和弧形弯折的物理轨迹完全一致！）
      const r2d = Math.max(0.5, Math.hypot(ox, oy));
      const shieldZone = Math.exp(-Math.pow((zTravel - 2.0) / 13.5, 2.0));
      const deflectPush = shieldZone * Math.max(0, 12.2 - r2d) * 1.05;
      // 过盾后保持一定偏折散射角
      const afterScatter = Math.max(0, (0.5 - (zTravel - 4.0) / 28.0)) * (impactR < 8.0 ? 5.2 : 2.2);
      const scaleR = (r2d + deflectPush + afterScatter * (u > 0.45 ? (u - 0.45) * 2.2 : 0)) / r2d;
      pts.push(new THREE.Vector3(ox * scaleR, oy * scaleR, zTravel));
    }

    for (let i = 0; i <= segs; i++) {
      const p = pts[i];
      const u = i / segs;
      for (let s = 0; s < 2; s++) {
        positions[vc * 3 + 0] = p.x;
        positions[vc * 3 + 1] = p.y;
        positions[vc * 3 + 2] = p.z;
        uvs[vc * 2 + 0] = u;
        uvs[vc * 2 + 1] = s;
        aSeed[vc] = seed;
        aSide[vc] = s === 0 ? -1.0 : 1.0;
        vc++;
      }
    }
    for (let i = 0; i < segs; i++) {
      const r0 = baseV + i * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
  geo.setIndex(indices);

  const laserMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      // 默认海尼森迎击银河帝国远征舰队：帝国烈阳金橙激光撞盾偏折为金紫炫光！（可通过 setIncomingFaction 切换同盟青蓝）
      uIncomingColor: { value: new THREE.Color(0xffbf3c) },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSide;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // 沿局部流线方向展开细锐激光带
        vec3 viewDir = normalize(cameraPosition - wp.xyz);
        vec3 approxTan = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, -1.0));
        vec3 sideVec = normalize(cross(approxTan, viewDir));
        wp.xyz += sideVec * (aSide * 0.19);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uIncomingColor;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        if (uIntensity <= 0.01) discard;
        // 激光束脉冲段高速沿弯曲流线掠过（u=0 -> 1）
        float head = fract(uTime * (0.95 + vSeed * 0.65) + vSeed * 7.3);
        float dist = head - vUv.x;
        if (dist < 0.0) dist += 1.0;
        float bolt = smoothstep(0.46, 0.04, dist) * smoothstep(0.0, 0.03, dist);
        float d = abs(vUv.y - 0.5) * 2.0;
        float core = exp(-d * d * 8.0);
        float endFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.88, vUv.x);

        // 遇盾偏折区(vUv.x ~ 0.45..0.68)泛起微妙粉紫偏转炫光
        float shieldHit = exp(-pow((vUv.x - 0.54) / 0.14, 2.0));
        vec3 laserCol = mix(uIncomingColor, vec3(1.0, 0.48, 0.84), shieldHit * 0.55);
        vec3 col = mix(laserCol, vec3(1.0), core * 0.85) * (1.35 + shieldHit * 0.85);
        float alpha = clamp(bolt * (core + 0.35 * exp(-d * d * 2.2)) * endFade * uIntensity, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const laserMesh = new THREE.Mesh(geo, laserMat);
  laserMesh.frustumCulled = false;
  group.add(laserMesh);

  // 2) 来袭一侧球形镜面护盾粉紫偏转光幕（图 1 右侧那片梦幻粉紫能量偏转光雾！）
  const patchMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vWN;
      varying vec3 vVD;
      void main() {
        vLocalDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWN = normalize(mat3(modelMatrix) * normal);
        vVD = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec3 vLocalDir;
      varying vec3 vWN;
      varying vec3 vVD;
      void main() {
        if (uIntensity <= 0.01) discard;
        // 仅在迎敌来袭面(+Z 半球)的偏折弧线上显现柔和粉紫波纹！
        float frontMask = smoothstep(0.15, 0.88, vLocalDir.z);
        float ndv = abs(dot(normalize(vWN), normalize(vVD)));
        float rim = pow(1.0 - ndv, 1.8) * smoothstep(0.0, 0.25, ndv);
        float ripple1 = 0.5 + 0.5 * sin(vLocalDir.y * 14.0 - uTime * 9.0 + vLocalDir.x * 6.0);
        float ripple2 = 0.5 + 0.5 * cos(vLocalDir.x * 18.0 + uTime * 11.0);
        float hotspot = smoothstep(0.2, 0.95, ripple1 * 0.65 + ripple2 * 0.35);

        vec3 col = mix(vec3(0.45, 0.36, 0.96), vec3(1.0, 0.45, 0.80), hotspot);
        float alpha = frontMask * (0.28 + 0.72 * rim) * (0.45 + 0.55 * hotspot) * uIntensity * 0.62;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * 1.4, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const patchMesh = new THREE.Mesh(new THREE.SphereGeometry(11.4, 48, 32), patchMat);
  group.add(patchMesh);

  group.visible = false;
  return { group, laserMat, patchMat };
}

/**
 * 1:1 复刻图 7 & 之前图 1~5：自虹膜炮口逐步向外编织形成的 6 道猩红螺旋引导激光束！
 * 关键升级：前端(u -> uReach)向轴心收束汇聚于「炽红引导星点」，形成图 7 令人惊艳的渐进编织感！
 */
function createCrimsonHelixGuide(length: number): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const strands = 6;
  const segs = 108;
  const vertCount = strands * (segs + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const aStrand = new Float32Array(vertCount);
  const aSide = new Float32Array(vertCount);
  const indices: number[] = [];

  let vCursor = 0;
  for (let s = 0; s < strands; s++) {
    const baseV = vCursor;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      for (let side = 0; side < 2; side++) {
        positions[vCursor * 3 + 0] = 0;
        positions[vCursor * 3 + 1] = 0;
        positions[vCursor * 3 + 2] = u;
        uvs[vCursor * 2 + 0] = u;
        uvs[vCursor * 2 + 1] = side;
        aStrand[vCursor] = s;
        aSide[vCursor] = side === 0 ? -1.0 : 1.0;
        vCursor++;
      }
    }
    for (let i = 0; i < segs; i++) {
      const r0 = baseV + i * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aStrand', new THREE.BufferAttribute(aStrand, 1));
  geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
  geo.setIndex(indices);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReach: { value: 0 },
      uPinchTip: { value: 1.0 }, // 1.0=图 7 引导编织阶段前端聚成炽红尖星；0.0=齐射阶段化为外缠约束丝
      uIntensity: { value: 0 },
      uRadiusScale: { value: 1.0 },
      uLength: { value: length },
      uStartZ: { value: 6.2 },
    },
    vertexShader: /* glsl */ `
      attribute float aStrand;
      attribute float aSide;
      uniform float uTime;
      uniform float uReach;
      uniform float uPinchTip;
      uniform float uRadiusScale;
      uniform float uLength;
      uniform float uStartZ;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        float u = position.z;
        float z = uStartZ + u * uLength;

        float dir = mod(aStrand, 2.0) < 0.5 ? 1.0 : -1.0;
        float pairIdx = floor(aStrand * 0.5);
        float basePhase = pairIdx * 2.0943951 + (dir < 0.0 ? 0.52 : 0.0);
        float twist = 48.0;
        float ang = basePhase + dir * (u * twist - uTime * 6.4);

        // 起点贴合圆形虹膜炮口(r=1.55)，渐进延伸前端汇聚入炽红引导星点（图 7 灵魂还原！）
        float baseRad = (1.55 + pow(u, 0.78) * 1.55) * uRadiusScale;
        float distToTip = max(0.0, uReach - u);
        float pinch = mix(1.0, smoothstep(0.0, 0.085, distToTip), uPinchTip);
        float rad = baseRad * (0.04 + 0.96 * pinch);

        vec3 centerPos = vec3(cos(ang) * rad, sin(ang) * rad, z);

        vec3 tang = normalize(vec3(-sin(ang) * dir * rad * twist, cos(ang) * dir * rad * twist, uLength));
        vec4 wp = modelMatrix * vec4(centerPos, 1.0);
        vec3 worldTang = normalize(mat3(modelMatrix) * tang);
        vec3 viewDir = normalize(cameraPosition - wp.xyz);
        vec3 sideVec = normalize(cross(worldTang, viewDir));
        float halfW = (0.14 + 0.08 * u) * uRadiusScale;
        wp.xyz += sideVec * (aSide * halfW);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uReach;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        if (vUv.x > uReach || uIntensity <= 0.005) discard;
        float d = abs(vUv.y - 0.5) * 2.0;
        float core = exp(-d * d * 9.5);
        float glow = exp(-d * d * 2.2) * 0.65;
        float pulse = 0.75 + 0.25 * sin(vUv.x * 52.0 - uTime * 22.0);
        float tailFade = smoothstep(0.0, 0.015, vUv.x) * smoothstep(1.0, 0.84, vUv.x);

        vec3 crimson = vec3(1.0, 0.12, 0.34);
        vec3 roseCore = vec3(1.0, 0.78, 0.86);
        vec3 col = mix(crimson, roseCore, clamp(core * 0.85, 0.0, 1.0)) * (1.35 + pulse * 0.45);
        float alpha = clamp((core + glow) * tailFade * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, mat };
}

function createSphericalShockHalo(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vWN;
      varying vec3 vVD;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWN = normalize(mat3(modelMatrix) * normal);
        vVD = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vWN;
      varying vec3 vVD;
      void main() {
        float ndv = abs(dot(normalize(vWN), normalize(vVD)));
        float outerRing = exp(-pow((ndv - 0.12) / 0.072, 2.0));
        float innerMist = pow(1.0 - ndv, 3.8) * 0.32;
        vec3 col = mix(vec3(0.32, 0.62, 1.0), vec3(1.0, 0.42, 0.68), smoothstep(0.24, 0.06, ndv));
        float alpha = clamp((outerRing * 0.95 + innerMist) * uOpacity, 0.0, 0.95);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * 1.4, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  mesh.visible = false;
  return { mesh, mat };
}

function createArtemisBeamMaterial(opts: {
  coreHex: number;
  midHex: number;
  fringeHex: number;
  speed: number;
  opacity: number;
  edgePower: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uReach: { value: 1.0 },
      uCoreColor: { value: new THREE.Color(opts.coreHex) },
      uMidColor: { value: new THREE.Color(opts.midHex) },
      uFringeColor: { value: new THREE.Color(opts.fringeHex) },
      uSpeed: { value: opts.speed },
      uOpacity: { value: opts.opacity },
      uEdgePower: { value: opts.edgePower },
    },
    vertexShader: /* glsl */ `
      uniform float uReach;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float distFromTip = uReach - uv.y;
        float spear = smoothstep(0.0, 0.14, distFromTip);
        pos.xy *= mix(0.18, 1.0, spear);
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uReach;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uFringeColor;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform float uEdgePower;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      float h2(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float n2(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y);
      }
      void main() {
        if (vUv.y > uReach || uIntensity <= 0.005) discard;
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float softEdge = pow(ndv, uEdgePower);
        vec2 flowUv = vec2(vUv.x * 6.0 + vUv.y * 14.0 - uTime * (uSpeed * 0.12), vUv.y * 22.0 - uTime * (uSpeed * 0.35));
        float turb = n2(flowUv) * 0.62 + n2(flowUv * 2.3 + vec2(3.1, -1.7)) * 0.38;
        float streaks = pow(clamp(turb * 1.15, 0.0, 1.0), 1.35);
        float tipFade = smoothstep(uReach, max(0.0, uReach - 0.06), vUv.y);
        float startFade = smoothstep(0.0, 0.025, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
        vec3 col = mix(uFringeColor, uMidColor, smoothstep(0.06, 0.48, softEdge));
        col = mix(col, uCoreColor, clamp(smoothstep(0.35, 0.85, softEdge) * (0.65 + 0.55 * streaks), 0.0, 1.0));
        float alpha = clamp(softEdge * (0.68 + 0.48 * streaks) * tipFade * startFade * uOpacity * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col * (1.28 + uIntensity * 0.45), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createArmillaryEnvCube(renderer: THREE.WebGLRenderer, dotTex: THREE.CanvasTexture): THREE.WebGLCubeRenderTarget {
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x040710);

  const skyGeo = new THREE.SphereGeometry(200, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        float key = pow(max(dot(d, normalize(vec3(-0.68, 0.55, 0.48))), 0.0), 5.0);
        float rim = pow(max(dot(d, normalize(vec3(0.70, 0.25, -0.66))), 0.0), 4.0);
        float warmSide = pow(max(dot(d, normalize(vec3(0.20, -0.82, 0.52))), 0.0), 3.0);
        vec3 col = vec3(0.05, 0.08, 0.13)
          + vec3(0.92, 0.95, 1.00) * key * 0.92
          + vec3(0.46, 0.72, 0.96) * rim * 0.58
          + vec3(0.28, 0.36, 0.50) * warmSide * 0.42;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  const sPos = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    sPos[i * 3] = 170 * Math.sin(ph) * Math.cos(th);
    sPos[i * 3 + 1] = 170 * Math.cos(ph);
    sPos[i * 3 + 2] = 170 * Math.sin(ph) * Math.sin(th);
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({ map: dotTex, color: 0xe0f2fe, size: 6.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  envScene.add(new THREE.Points(sGeo, sMat));

  const cam = new THREE.CubeCamera(1, 500, cubeRT);
  cam.update(renderer, envScene);
  skyGeo.dispose(); skyMat.dispose(); sGeo.dispose(); sMat.dispose();
  return cubeRT;
}

const SAT_COUNT = 12;

export class ArtemisNecklaceRig {
  public readonly root = new THREE.Group();

  private planetRadius: number;
  private dotTex: THREE.CanvasTexture;
  private pearlTex: THREE.CanvasTexture;
  private envCubeRT: THREE.WebGLCubeRenderTarget;
  private sharedTrussMat: THREE.MeshStandardMaterial;
  private sharedBronzeMat: THREE.MeshStandardMaterial;
  private sharedGoldWingMat: THREE.MeshStandardMaterial;
  private sharedEmeraldMat: THREE.MeshStandardMaterial;
  private sharedChromeMat: THREE.MeshStandardMaterial;
  private sharedWhitePodMat: THREE.MeshStandardMaterial;
  private satProto: THREE.Group | null = null;
  private disposed = false;

  private sats: ArtemisSatNode[] = [];
  private heroDeflectFX: { group: THREE.Group; laserMat: THREE.ShaderMaterial; patchMat: THREE.ShaderMaterial } | null = null;
  private linkLine!: THREE.Line;
  private linkMat!: THREE.LineBasicMaterial;
  private pulsePoints!: THREE.Points;
  private pulsePosArr!: Float32Array;
  private missiles: InterceptMissileArc[] = [];
  private missileGroup = new THREE.Group();

  private active = false;
  private inspectMode = false;
  private seqTime = 0;
  private readonly totalDuration = 22.8;
  private readonly beamLen = 290;

  private ringAlt: number;
  private crownPhi = 0.54;
  private satScaleMul = 1.0;
  private ringRadiusXZ: number;
  private ringY: number;

  constructor(opts: { planetRadius: number; renderer: THREE.WebGLRenderer; dotTex: THREE.CanvasTexture; crownPhi?: number; satScaleMul?: number }) {
    this.planetRadius = opts.planetRadius;
    if (opts.crownPhi !== undefined) this.crownPhi = opts.crownPhi;
    if (opts.satScaleMul !== undefined) this.satScaleMul = opts.satScaleMul;
    this.dotTex = opts.dotTex;
    this.pearlTex = createPearlStreakTexture();
    this.envCubeRT = createArmillaryEnvCube(opts.renderer, opts.dotTex);

    // 全面升级为「做旧拉丝军用合金三平面 PBR」：彻底祛除刺眼亮铬/彩虹塑料光泽，呈现真实厚重的机加工板缝、拉丝与氧化质感！
    this.sharedTrussMat = createWeatheredMetalMaterial({
      color: 0x353d4a,
      metalness: 0.54,
      roughnessMin: 0.46,
      roughnessMax: 0.84,
      triplanarScale: 4.8,
      panelContrast: 0.74,
      grimeStrength: 0.52,
      bumpStrength: 0.68,
      wearTintHex: 0x8ea0b8,
      grimeTintHex: 0x0c1018,
      envMap: this.envCubeRT.texture,
      envMapIntensity: 0.76,
    });
    this.sharedBronzeMat = createWeatheredMetalMaterial({
      color: 0x765e46,
      metalness: 0.58,
      roughnessMin: 0.42,
      roughnessMax: 0.78,
      triplanarScale: 4.5,
      panelContrast: 0.70,
      grimeStrength: 0.48,
      bumpStrength: 0.66,
      wearTintHex: 0xcbb18d,
      grimeTintHex: 0x1c140d,
      envMap: this.envCubeRT.texture,
      envMapIntensity: 0.84,
    });
    this.sharedGoldWingMat = createWeatheredMetalMaterial({
      color: 0xb6a888,
      metalness: 0.50,
      roughnessMin: 0.44,
      roughnessMax: 0.78,
      triplanarScale: 5.2,
      panelContrast: 0.74,
      grimeStrength: 0.42,
      bumpStrength: 0.68,
      wearTintHex: 0xefe5cc,
      grimeTintHex: 0x262015,
      envMap: this.envCubeRT.texture,
      envMapIntensity: 0.84,
    });
    this.sharedEmeraldMat = createWeatheredMetalMaterial({
      color: 0x225848,
      emissiveHex: 0x09221b,
      emissiveIntensity: 0.30,
      metalness: 0.44,
      roughnessMin: 0.46,
      roughnessMax: 0.80,
      triplanarScale: 5.6,
      panelContrast: 0.68,
      grimeStrength: 0.46,
      bumpStrength: 0.62,
      wearTintHex: 0x67a892,
      grimeTintHex: 0x081812,
      envMap: this.envCubeRT.texture,
      envMapIntensity: 0.74,
    });
    this.sharedChromeMat = createWeatheredMetalMaterial({
      color: 0xaab8c8,
      metalness: 0.62,
      roughnessMin: 0.36,
      roughnessMax: 0.68,
      triplanarScale: 5.4,
      panelContrast: 0.72,
      grimeStrength: 0.38,
      bumpStrength: 0.64,
      wearTintHex: 0xe6effa,
      grimeTintHex: 0x1c2533,
      envMap: this.envCubeRT.texture,
      envMapIntensity: 0.90,
    });
    this.sharedWhitePodMat = createWeatheredMetalMaterial({
      color: 0xc8d0da,
      metalness: 0.22,
      roughnessMin: 0.50,
      roughnessMax: 0.84,
      triplanarScale: 5.8,
      panelContrast: 0.76,
      grimeStrength: 0.40,
      bumpStrength: 0.62,
      wearTintHex: 0xf1f5f9,
      grimeTintHex: 0x283242,
      envMap: this.envCubeRT.texture,
      envMapIntensity: 0.68,
    });

    this.ringAlt = this.planetRadius + 24;
    this.ringRadiusXZ = this.ringAlt * Math.sin(this.crownPhi);
    this.ringY = this.ringAlt * Math.cos(this.crownPhi);

    this.root.rotation.set(0.14, 0, -0.05);
    this.root.add(this.missileGroup);
    this.buildDefenseLinkRing();

    cloneCachedGltfScene(artemisSatUrl).then((scene) => {
      if (this.disposed || !scene) return;
      this.satProto = scene;
      this.mountTwelveSatellites();
    });
  }

  private buildDefenseLinkRing(): void {
    const pts: THREE.Vector3[] = [];
    const segs = 144;
    for (let i = 0; i <= segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(
        Math.cos(ang) * this.ringRadiusXZ,
        this.ringY + Math.sin(ang * 2) * 2.4,
        Math.sin(ang) * this.ringRadiusXZ,
      ));
    }
    this.linkMat = new THREE.LineBasicMaterial({
      color: 0xa5b4fc,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.linkLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.linkMat);
    this.root.add(this.linkLine);

    const pCount = 48;
    this.pulsePosArr = new Float32Array(pCount * 3);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pulsePosArr, 3));
    this.pulsePoints = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        map: this.dotTex,
        color: 0xc4b5fd,
        size: 4.8,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );
    this.root.add(this.pulsePoints);
  }

  private cloneEnhancedSatellite(proto: THREE.Group): {
    model: THREE.Group;
    outerRing: THREE.Object3D | null;
    midRing: THREE.Object3D | null;
    gunRing: THREE.Object3D | null;
    coreMats: THREE.MeshPhysicalMaterial[];
    spokeMats: THREE.MeshPhysicalMaterial[];
    neonMats: THREE.MeshPhysicalMaterial[];
  } {
    const clone = proto.clone(true);
    const coreMats: THREE.MeshPhysicalMaterial[] = [];
    const spokeMats: THREE.MeshPhysicalMaterial[] = [];
    const neonMats: THREE.MeshPhysicalMaterial[] = [];

    const outerRing = clone.getObjectByName('Gimbal_OuterRing') ?? null;
    const midRing = clone.getObjectByName('Gimbal_MidRing') ?? null;
    const gunRing = clone.getObjectByName('Gimbal_GunRing') ?? null;

    clone.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!(m as any).isMesh || !m.material) return;
      const upgradeMat = (src: THREE.Material): THREE.Material => {
        const name = (src.name || '').toLowerCase();
        if (name.includes('chrome')) return this.sharedChromeMat;
        if (name.includes('bronze')) return this.sharedBronzeMat;
        if (name.includes('goldwing')) return this.sharedGoldWingMat;
        if (name.includes('emerald')) return this.sharedEmeraldMat;
        if (name.includes('whitepod')) return this.sharedWhitePodMat;
        if (name.includes('irisspoke')) {
          const mat = new THREE.MeshPhysicalMaterial({
            color: 0xe6ecf5,
            emissive: new THREE.Color(0x60a5fa),
            emissiveIntensity: 0.4,
            metalness: 0.85,
            roughness: 0.16,
            envMap: this.envCubeRT.texture,
          });
          spokeMats.push(mat);
          return mat;
        }
        if (name.includes('neon')) {
          const mat = new THREE.MeshPhysicalMaterial({
            color: 0x7dd3fc,
            emissive: new THREE.Color(0x38bdf8),
            emissiveIntensity: 2.2,
            metalness: 0.2,
            roughness: 0.15,
          });
          neonMats.push(mat);
          return mat;
        }
        if (name.includes('core')) {
          const mat = new THREE.MeshPhysicalMaterial({
            color: 0xe0f2fe,
            emissive: new THREE.Color(0x60a5fa),
            emissiveIntensity: 1.8,
            metalness: 0.15,
            roughness: 0.08,
          });
          coreMats.push(mat);
          return mat;
        }
        return this.sharedTrussMat;
      };

      if (Array.isArray(m.material)) m.material = m.material.map(upgradeMat);
      else m.material = upgradeMat(m.material);
    });

    return { model: clone, outerRing, midRing, gunRing, coreMats, spokeMats, neonMats };
  }

  private mountTwelveSatellites(): void {
    if (!this.satProto) return;

    for (let i = 0; i < SAT_COUNT; i++) {
      const ang = Math.PI * 0.5 + (i / SAT_COUNT) * Math.PI * 2;
      const basePos = new THREE.Vector3(
        Math.cos(ang) * this.ringRadiusXZ,
        this.ringY + Math.sin(ang * 2) * 2.4,
        Math.sin(ang) * this.ringRadiusXZ,
      );

      const pivot = new THREE.Group();
      pivot.position.copy(basePos);

      const { model, outerRing, midRing, gunRing, coreMats, spokeMats, neonMats } = this.cloneEnhancedSatellite(this.satProto);
      model.scale.setScalar(6.8 * this.satScaleMul);
      pivot.add(model);

      // 0 号主检视卫星挂载「受击弯曲偏折敌方激光 + 粉紫镜面护盾光幕」（1:1 复刻图 1 & 图 5！）
      if (i === 0) {
        this.heroDeflectFX = createShieldDeflectionFX();
        // 对齐来袭方向（略向右前方迎敌）
        this.heroDeflectFX.group.position.copy(basePos);
        const incDir = new THREE.Vector3(0.93, 0.14, 0.32).normalize();
        this.heroDeflectFX.group.lookAt(basePos.clone().add(incDir.multiplyScalar(100)));
        this.root.add(this.heroDeflectFX.group);
      }

      const pearlGlint = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.pearlTex,
        color: 0xe9d5ff,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      pearlGlint.scale.set(28, 12, 1);
      pivot.add(pearlGlint);

      // 1) 前置虹膜炮口星芒耀斑（精确贴合 v4.1 虹膜平面 0.945 * 6.8 = 6.43）
      const irisFlare = createStarFlare(0x60a5fa);
      irisFlare.mesh.position.set(0, 0, 6.45);
      irisFlare.mesh.scale.setScalar(0.01);
      irisFlare.mesh.visible = false;
      pivot.add(irisFlare.mesh);

      // 2) 图 7 灵魂：沿 +Z 推进的炽红引导星点（位于红螺旋编织的最前端！）
      const leadStar = createStarFlare(0xff1e4a);
      leadStar.mesh.position.set(0, 0, 6.55);
      leadStar.mesh.scale.setScalar(0.01);
      leadStar.mesh.visible = false;
      pivot.add(leadStar.mesh);

      // 3) 6 道自炮口逐步向外编织的猩红螺旋引导激光束
      const { mesh: helixMesh, mat: helixMat } = createCrimsonHelixGuide(this.beamLen);
      pivot.add(helixMesh);

      // 4) 蓝色等离子前导浪涌锥
      const preGeo = new THREE.CylinderGeometry(2.1, 0.85, 22, 24, 1, true);
      preGeo.rotateX(Math.PI * 0.5);
      preGeo.translate(0, 0, 16.2);
      const precursorMat = createArtemisBeamMaterial({
        coreHex: 0xe0f2fe, midHex: 0x38bdf8, fringeHex: 0x818cf8,
        speed: 36.0, opacity: 0.72, edgePower: 2.2,
      });
      const precursorMesh = new THREE.Mesh(preGeo, precursorMat);
      precursorMesh.visible = false;
      pivot.add(precursorMesh);

      // 5) 粉红/蔚蓝球形冲击光环
      const { mesh: shockMesh, mat: shockMat } = createSphericalShockHalo();
      pivot.add(shockMesh);

      // 6) 双层矛尖扭曲螺旋等离子主炮洪流
      const beamGroup = new THREE.Group();
      const beamSpecs = [
        { radius: 1.12, coreHex: 0xffffff, midHex: 0x7dd3fc, fringeHex: 0x38bdf8, speed: 52.0, opacity: 0.98, edgePower: 1.65 },
        { radius: 2.55, coreHex: 0xbae6fd, midHex: 0x38bdf8, fringeHex: 0x6366f1, speed: 36.0, opacity: 0.62, edgePower: 2.55 },
      ];
      const beamMats: THREE.ShaderMaterial[] = [];
      for (const sp of beamSpecs) {
        const geo = new THREE.CylinderGeometry(sp.radius * 0.92, sp.radius * 1.18, this.beamLen, 28, 12, true);
        geo.rotateX(Math.PI * 0.5);
        geo.translate(0, 0, 6.3 + this.beamLen * 0.5);
        const mat = createArtemisBeamMaterial(sp);
        beamMats.push(mat);
        beamGroup.add(new THREE.Mesh(geo, mat));
      }
      beamGroup.visible = false;
      pivot.add(beamGroup);

      // 三种姿态：平时斜侧、受击迎盾（略背侧展示图 1/5 受袭状态）、转向锁敌齐射（图 6/7 完整正对来袭方向！）
      const outDir = basePos.clone().normalize();
      const tangent = new THREE.Vector3(-Math.sin(ang), 0.18, Math.cos(ang)).normalize();
      const idleLookTarget = i === 0
        ? basePos.clone().add(new THREE.Vector3(0.75, 0.24, 0.62).normalize().multiplyScalar(80))
        : basePos.clone().add(tangent.multiplyScalar(40)).add(outDir.clone().multiplyScalar(28));
      pivot.lookAt(idleLookTarget);
      const baseQuat = pivot.quaternion.clone();

      const deflectDir = i === 0
        ? new THREE.Vector3(-0.35, -0.10, 0.93).normalize() // 图 1/5 受击瞬间炮口偏左，随后转向右侧反击！
        : tangent.clone();
      const tmpD = new THREE.Object3D();
      tmpD.position.copy(basePos);
      tmpD.lookAt(basePos.clone().add(deflectDir.multiplyScalar(100)));
      const deflectQuat = tmpD.quaternion.clone();

      const fireDir = i === 0
        ? new THREE.Vector3(0.93, 0.16, 0.32).normalize()
        : new THREE.Vector3(
            Math.cos(ang + (i % 2 === 0 ? 0.50 : -0.50)),
            0.60 + (i % 3) * 0.16,
            Math.sin(ang + (i % 2 === 0 ? 0.50 : -0.50)),
          ).normalize();
      tmpD.lookAt(basePos.clone().add(fireDir.multiplyScalar(120)));
      const firingQuat = tmpD.quaternion.clone();

      this.root.add(pivot);
      this.sats.push({
        index: i,
        orbitAngle: ang,
        pivot,
        outerRing,
        midRing,
        gunRing,
        coreMats,
        spokeMats,
        neonMats,
        pearlGlint,
        irisFlare,
        leadStar,
        helixMat,
        helixMesh,
        shockMesh,
        shockMat,
        precursorMesh,
        precursorMat,
        beamGroup,
        beamMats,
        baseQuat,
        deflectQuat,
        firingQuat,
        baseOrbitPos: basePos,
        fireDelay: (i % 4) * 0.10,
      });
    }

    this.buildMissileArcs();
  }

  private buildMissileArcs(): void {
    for (let i = 0; i < 12; i++) {
      const sat = this.sats[i];
      if (!sat) continue;
      const start = sat.baseOrbitPos.clone();
      const outDir = start.clone().normalize();
      const side = new THREE.Vector3(-outDir.z, 0.35, outDir.x).normalize();
      const end = start.clone()
        .add(outDir.clone().multiplyScalar(108 + (i % 3) * 26))
        .add(side.clone().multiplyScalar((i % 2 === 0 ? 1 : -1) * 55));
      const ctrl = start.clone().lerp(end, 0.5).add(outDir.clone().multiplyScalar(42));

      const pts: THREE.Vector3[] = [];
      for (let k = 0; k < 20; k++) pts.push(start.clone());
      const mat = new THREE.LineBasicMaterial({
        color: i % 2 === 0 ? 0xf43f5e : 0x7dd3fc,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
      line.visible = false;
      this.missileGroup.add(line);

      const head = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.dotTex,
        color: i % 2 === 0 ? 0xfecdd3 : 0xe0f2fe,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      head.scale.set(11, 11, 1);
      head.visible = false;
      this.missileGroup.add(head);

      this.missiles.push({
        line, mat, head, start, ctrl, end,
        launchTime: 14.4 + (i % 6) * 0.45,
        duration: 2.6,
        pts,
      });
    }
  }

  public triggerDrill(): boolean {
    if (this.active) return false;
    this.active = true;
    this.seqTime = 0;
    return true;
  }

  public setInspectMode(enabled: boolean): void {
    this.inspectMode = enabled;
  }

  public isInspectMode(): boolean {
    return this.inspectMode;
  }

  public reset(): void {
    this.active = false;
    this.seqTime = 0;
    if (this.heroDeflectFX) this.heroDeflectFX.group.visible = false;
    for (const s of this.sats) {
      s.beamGroup.visible = false;
      s.irisFlare.mesh.visible = false;
      s.leadStar.mesh.visible = false;
      s.helixMesh.visible = false;
      s.shockMesh.visible = false;
      s.precursorMesh.visible = false;
      s.pivot.quaternion.copy(s.baseQuat);
    }
    for (const ms of this.missiles) {
      ms.line.visible = false;
      ms.head.visible = false;
    }
  }

  public setIncomingFaction(faction: 'empire' | 'alliance'): void {
    if (!this.heroDeflectFX) return;
    (this.heroDeflectFX.laserMat.uniforms.uIncomingColor.value as THREE.Color).setHex(
      faction === 'empire' ? 0xffbf3c : 0x56c8ff,
    );
  }

  public getHeroSatelliteWorldPos(out: THREE.Vector3): boolean {
    const hero = this.sats[0];
    if (!hero) return false;
    hero.pivot.updateWorldMatrix(true, false);
    hero.pivot.getWorldPosition(out);
    return true;
  }

  public getHeroAimWorldDir(out: THREE.Vector3): boolean {
    const hero = this.sats[0];
    if (!hero) return false;
    this.root.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    this.root.getWorldQuaternion(q);
    out.set(0.93, 0.16, 0.32).normalize().applyQuaternion(q).normalize();
    return true;
  }

  /**
   * 杨威利冰块突袭演出联动接口：
   * - 让 12 颗真实卫星在第二幕紧急转向锁定各自来袭的推进冰块并点亮猩红虹膜全力反击；
   * - 撞击瞬间逐颗彻底隐匿解体，轨道防御连线剧烈闪烁猩红电弧后彻底熄灭断裂；
   * - 演习结束后自动无缝复原全部 12 颗卫星与防御光环！
   */
  public applyExternalAssaultState(opts: {
    active: boolean;
    satTargets?: THREE.Vector3[];
    satDestroyed?: boolean[];
    counterFireIntensity?: number;
    elapsedSec: number;
    dtSec: number;
  }): void {
    if (!opts.active) {
      this.linkLine.visible = true;
      this.pulsePoints.visible = true;
      for (const s of this.sats) s.pivot.visible = true;
      return;
    }

    const destroyedFlags = opts.satDestroyed ?? [];
    const targets = opts.satTargets ?? [];
    const fireInt = opts.counterFireIntensity ?? 0;
    let aliveCount = 0;

    this.root.updateMatrixWorld(true);
    const invRootMat = this.root.matrixWorld.clone().invert();
    const tmpLocalTgt = new THREE.Vector3();
    const tmpLookObj = new THREE.Object3D();

    for (let i = 0; i < this.sats.length; i++) {
      const s = this.sats[i];
      const dead = Boolean(destroyedFlags[i]);
      s.pivot.visible = !dead;
      if (dead) {
        s.beamGroup.visible = false;
        s.irisFlare.mesh.visible = false;
        s.helixMesh.visible = false;
        continue;
      }
      aliveCount++;

      // 存活卫星疯狂转向锁死逼近的推进冰块，虹膜 8 辐猩红警报狂闪！
      if (fireInt > 0.02 && targets[i]) {
        tmpLocalTgt.copy(targets[i]).applyMatrix4(invRootMat);
        tmpLookObj.position.copy(s.pivot.position);
        tmpLookObj.lookAt(tmpLocalTgt);
        s.pivot.quaternion.slerp(tmpLookObj.quaternion, Math.min(1, opts.dtSec * 6.5));
        this.stepArmillaryGimbals(s, opts.dtSec, 2.4, true);

        s.irisFlare.mesh.visible = true;
        s.irisFlare.mat.uniforms.uTint.value.setHex(0x60a5fa);
        s.irisFlare.mat.uniforms.uIntensity.value = fireInt * 1.15;
        s.irisFlare.mat.uniforms.uTime.value = opts.elapsedSec;
        s.irisFlare.mesh.scale.setScalar(3.2 + fireInt * 3.8);

        for (const sp of s.spokeMats) {
          sp.emissive.setHex(0xff2244);
          sp.emissiveIntensity = 1.2 + fireInt * 4.5;
        }
        for (const cm of s.coreMats) {
          cm.emissive.setHex(0xbae6fd);
          cm.emissiveIntensity = 2.4 + fireInt * 3.6;
        }
      }
    }

    // 一旦开始有卫星被撞毁，防御连线与脉冲环剧烈红闪后彻底断裂熄灭！
    if (aliveCount < this.sats.length) {
      const surviveRatio = aliveCount / Math.max(1, this.sats.length);
      this.linkLine.visible = surviveRatio > 0.15;
      this.pulsePoints.visible = surviveRatio > 0.15;
      this.linkMat.color.setHex(0xef4444);
      this.linkMat.opacity = surviveRatio * (0.3 + 0.5 * Math.abs(Math.sin(opts.elapsedSec * 28)));
    } else if (fireInt > 0.05) {
      this.linkLine.visible = true;
      this.pulsePoints.visible = true;
      this.linkMat.color.setHex(0xf43f5e);
      this.linkMat.opacity = 0.55 + fireInt * 0.35;
    }
  }

  public getAllSatelliteWorldPositions(): THREE.Vector3[] {
    this.root.updateMatrixWorld(true);
    const out: THREE.Vector3[] = [];
    for (const s of this.sats) {
      const p = new THREE.Vector3();
      s.pivot.getWorldPosition(p);
      out.push(p);
    }
    return out;
  }

  private stepArmillaryGimbals(s: ArtemisSatNode, dtSec: number, speedMul: number, clearFireCorridor = false): void {
    const sign = s.index % 2 === 0 ? 1 : -1;
    if (s.outerRing) {
      // 最外珠宝级超细单圆环（X-Y 平面）：绕自身法向 Z 轴优雅旋转，平时轻微陀螺呼吸，开炮锁敌时严守 X-Y 平面绝不挡炮口！
      s.outerRing.rotation.z += dtSec * 0.14 * speedMul * sign;
      const targetTilt = clearFireCorridor ? 0.0 : Math.sin(s.outerRing.rotation.z * 1.4 + s.index) * 0.14;
      s.outerRing.rotation.x += (targetTilt - s.outerRing.rotation.x) * Math.min(1, dtSec * 3.0);
      s.outerRing.rotation.y += (0 - s.outerRing.rotation.y) * Math.min(1, dtSec * 3.0);
    }
    if (s.midRing) {
      // 中层倾斜古铜镂空浑天仪环：平时多轴陀螺优雅反旋，进入引导/开炮走廊时平滑收拢至绕 Z 轴自旋避开炮口！
      if (clearFireCorridor) {
        s.midRing.rotation.x += (0 - s.midRing.rotation.x) * Math.min(1, dtSec * 3.2);
        s.midRing.rotation.y += (0 - s.midRing.rotation.y) * Math.min(1, dtSec * 3.2);
        s.midRing.rotation.z -= dtSec * 0.34 * speedMul * sign;
      } else {
        s.midRing.rotation.y -= dtSec * 0.24 * speedMul * sign;
        s.midRing.rotation.x += dtSec * 0.12 * speedMul;
        s.midRing.rotation.z += dtSec * 0.15 * speedMul;
      }
    }
    if (s.gunRing) {
      // 主武装 ±42° X 型交叉宽弧带 + 洁白双爪副炮荚：严格绕主炮 +Z 轴同心回旋，永不穿模！
      s.gunRing.rotation.z += dtSec * 0.36 * speedMul * sign;
    }
  }

  public update(elapsedSec: number, dtSec: number): ArtemisDrillStatus {
    if (!this.inspectMode && !this.active) {
      this.root.rotation.y = elapsedSec * 0.028;
    } else if (this.inspectMode) {
      this.root.rotation.y += (0 - this.root.rotation.y) * Math.min(1, dtSec * 4.5);
    }

    const pCount = this.pulsePosArr.length / 3;
    const pSpeed = this.active ? 0.26 : 0.07;
    for (let i = 0; i < pCount; i++) {
      const ang = (i / pCount) * Math.PI * 2 + elapsedSec * pSpeed;
      this.pulsePosArr[i * 3 + 0] = Math.cos(ang) * this.ringRadiusXZ;
      this.pulsePosArr[i * 3 + 1] = this.ringY + Math.sin(ang * 2) * 2.4;
      this.pulsePosArr[i * 3 + 2] = Math.sin(ang) * this.ringRadiusXZ;
    }
    (this.pulsePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    const glintOpacity = this.inspectMode ? 0.0 : (this.active ? 0.85 : 0.58);

    if (!this.active) {
      if (this.heroDeflectFX) this.heroDeflectFX.group.visible = false;
      this.linkMat.opacity = 0.32 + Math.sin(elapsedSec * 1.4) * 0.06;
      this.linkMat.color.setHex(0xa5b4fc);
      for (const s of this.sats) {
        s.beamGroup.visible = false;
        s.irisFlare.mesh.visible = false;
        s.leadStar.mesh.visible = false;
        s.helixMesh.visible = false;
        s.shockMesh.visible = false;
        s.precursorMesh.visible = false;
        s.pearlGlint.visible = glintOpacity > 0.02;
        (s.pearlGlint.material as THREE.SpriteMaterial).opacity = glintOpacity * (0.85 + 0.15 * Math.sin(elapsedSec * 2.1 + s.index));
        s.pivot.quaternion.slerp(s.baseQuat, Math.min(1, dtSec * 3.0));
        this.stepArmillaryGimbals(s, dtSec, 0.72);

        for (const sp of s.spokeMats) {
          sp.emissive.setHex(0x60a5fa);
          sp.emissiveIntensity = 0.35;
        }
        for (const nm of s.neonMats) {
          nm.emissive.setHex(0x38bdf8);
          nm.emissiveIntensity = 1.9 + Math.sin(elapsedSec * 2.2 + s.index) * 0.3;
        }
        for (const cm of s.coreMats) {
          cm.emissive.setHex(0x60a5fa);
          cm.emissiveIntensity = 1.6 + Math.sin(elapsedSec * 1.8 + s.index) * 0.3;
        }
      }
      return {
        active: false,
        phase: 'idle',
        label: '女神的首饰 · 迎击演习',
        progress: 0,
        inspectMode: this.inspectMode,
      };
    }

    // ═══ 22.8 秒六段式《Die Neue These》完整攻防演习时间轴 ═══
    // [0.0..4.2]   阶段 1（图 1 & 5）：敌方密集蓝白激光来袭 → 被镜面力场弯曲偏折 + 右侧粉紫护盾光幕
    // [4.2..6.8]   阶段 2（图 6）    ：炮环转向锁定敌袭方向 + 虹膜 8 根径向辐条猩红点亮
    // [6.8..11.2]  阶段 3（图 7）    ：前端炽红引导星点自炮口缓缓向外推进，逐步编织 6 道猩红螺旋引导束！
    // [11.2..13.4] 阶段 4            ：虹膜炽白青点火 + 蓝色等离子前导浪涌注入
    // [13.4..19.6] 阶段 5            ：粉红/蔚蓝球形冲击光环 + 矛尖螺旋纹理炽白青主炮全功率齐射（外缠猩红丝）
    // [19.6..22.8] 阶段 6            ：拦截完成 · 炮环减速恢复巡航
    this.seqTime += dtSec;
    if (this.seqTime >= this.totalDuration) {
      this.reset();
      return {
        active: false,
        phase: 'idle',
        label: '女神的首饰 · 迎击演习',
        progress: 0,
        inspectMode: this.inspectMode,
      };
    }

    const t = this.seqTime;
    const progress = Math.min(1, t / this.totalDuration);
    let phase: ArtemisDrillPhase = 'deflect';
    let label = '1/6 · 镜面力场展开 · 偏折来袭敌方光束';
    let deflectInt = 0;
    let spokeCrimson = 0;
    let gimbalSpeed = 1.0;
    let helixReach = 0;
    let helixInt = 0;
    let helixPinch = 1.0;
    let helixRadScale = 1.0;
    let leadStarInt = 0;
    let precursorInt = 0;
    let shockProg = -1;
    let beamReach = 0;
    let fireLevel = 0;
    let flareInt = 0;
    let flareIsRed = true;

    if (t < 4.2) {
      phase = 'deflect';
      label = '1/6 · 镜面力场偏折来袭激光 · 装甲零损伤';
      const u = t / 4.2;
      deflectInt = u < 0.14 ? (u / 0.14) : (u > 0.80 ? Math.max(0, (1 - u) / 0.20) : 1.0);
      gimbalSpeed = 1.15;
      spokeCrimson = Math.max(0, (u - 0.55) / 0.45) * 0.45;
    } else if (t < 6.8) {
      phase = 'lock';
      label = '2/6 · 多轴炮环转向锁敌 · 虹膜 8 辐充能';
      const u = (t - 4.2) / 2.6;
      deflectInt = Math.max(0, 0.25 * (1 - u * 2.0));
      gimbalSpeed = 1.85;
      spokeCrimson = 0.45 + u * 0.55;
      flareInt = u * 0.52;
      flareIsRed = true;
    } else if (t < 11.2) {
      phase = 'guide';
      label = '3/6 · 猩红螺旋引导束自炮口向外编织延伸';
      const u = (t - 6.8) / 4.4;
      gimbalSpeed = 1.65;
      spokeCrimson = 1.0;
      // 前 1.8 秒刻意放慢在炮口前方 8~35u 区间（清晰呈现图 7 红星前端逐步编织红螺旋！），后段加速穿入深空！
      helixReach = u < 0.42 ? (0.015 + (u / 0.42) * 0.115) : (0.13 + Math.pow((u - 0.42) / 0.58, 1.35) * 0.87);
      helixInt = Math.min(1, u * 3.5);
      helixPinch = 1.0;
      helixRadScale = 1.04 - u * 0.12;
      leadStarInt = u < 0.88 ? 1.25 : Math.max(0, (1 - u) / 0.12) * 1.25;
      flareInt = 0.52 + u * 0.25;
      flareIsRed = true;
    } else if (t < 13.4) {
      phase = 'precursor';
      label = '4/6 · 虹膜点火 · 蓝色等离子前导浪涌注入';
      const u = (t - 11.2) / 2.2;
      gimbalSpeed = 2.15;
      spokeCrimson = 1.0 - u * 0.6;
      helixReach = 1.0;
      helixInt = 1.0;
      helixPinch = 1.0 - u;
      helixRadScale = 0.92 - u * 0.14;
      precursorInt = Math.sin(u * Math.PI * 0.9);
      flareInt = 0.72 + u * 0.58;
      flareIsRed = false;
    } else if (t < 19.6) {
      phase = 'firing';
      label = '5/6 · ⚡ 荷电粒子主炮全功率齐射（+ 氢爆导弹）';
      const ft = (t - 13.4) / 6.2;
      gimbalSpeed = 1.80;
      shockProg = (t - 13.4) / 2.2;
      beamReach = Math.min(1, (t - 13.4) / 0.55);
      fireLevel = ft < 0.05 ? (ft / 0.05) : (ft > 0.85 ? Math.max(0, (1 - ft) / 0.15) : 1.0);
      helixReach = beamReach;
      helixInt = 0.72 * fireLevel;
      helixPinch = 0.0;
      helixRadScale = 1.18;
      flareInt = 0.92 * fireLevel;
      flareIsRed = false;
    } else {
      phase = 'standdown';
      label = '6/6 · 拦截完成 · 炮环减速恢复巡航';
      const st = (t - 19.6) / 3.2;
      gimbalSpeed = 1.2 - st * 0.45;
      helixReach = 1.0;
      helixInt = Math.max(0, 0.42 * (1 - st * 2.5));
      helixPinch = 0.0;
      flareInt = Math.max(0, 0.38 * (1 - st * 2.8));
      flareIsRed = false;
    }

    // 阶段 1 敌方来袭激光弯曲偏折特效
    if (this.heroDeflectFX) {
      this.heroDeflectFX.group.visible = deflectInt > 0.01;
      if (this.heroDeflectFX.group.visible) {
        this.heroDeflectFX.laserMat.uniforms.uTime.value = elapsedSec;
        this.heroDeflectFX.laserMat.uniforms.uIntensity.value = deflectInt;
        this.heroDeflectFX.patchMat.uniforms.uTime.value = elapsedSec;
        this.heroDeflectFX.patchMat.uniforms.uIntensity.value = deflectInt;
      }
    }

    this.linkMat.opacity = 0.42 + Math.max(deflectInt * 0.30, helixInt * 0.28, fireLevel * 0.45);
    this.linkMat.color.setHex(fireLevel > 0.1 ? 0x93c5fd : (deflectInt > 0.2 ? 0xe879f9 : 0xf43f5e));

    for (const s of this.sats) {
      // 阶段 1 保持偏转迎盾姿态 → 阶段 2 平滑转向锁敌方向（完美复刻图 5 → 图 6 的转向反击！）
      if (t < 4.2) {
        s.pivot.quaternion.slerp(s.deflectQuat, Math.min(1, dtSec * 2.6));
      } else if (t < 6.8) {
        const lockU = 1 - Math.pow(1 - (t - 4.2) / 2.6, 2.2);
        s.pivot.quaternion.slerpQuaternions(s.deflectQuat, s.firingQuat, lockU);
      } else if (t < 19.6) {
        s.pivot.quaternion.copy(s.firingQuat);
      } else {
        const backU = (t - 19.6) / 3.2;
        s.pivot.quaternion.slerpQuaternions(s.firingQuat, s.baseQuat, backU);
      }

      this.stepArmillaryGimbals(s, dtSec, gimbalSpeed, t >= 5.2 && t < 19.6);

      s.pearlGlint.visible = glintOpacity > 0.02;
      (s.pearlGlint.material as THREE.SpriteMaterial).opacity = glintOpacity;

      // 8 根径向辐条在阶段 2~3 发耀眼猩红光（图 6 & 图 7 焦眼！）
      for (const sp of s.spokeMats) {
        if (spokeCrimson > 0.05) {
          sp.emissive.setHex(0xff2658);
          sp.emissiveIntensity = 0.4 + spokeCrimson * 4.8;
        } else if (fireLevel > 0.1) {
          sp.emissive.setHex(0xbae6fd);
          sp.emissiveIntensity = 3.5 * fireLevel;
        } else {
          sp.emissive.setHex(0x60a5fa);
          sp.emissiveIntensity = 0.35;
        }
      }

      // 猩红螺旋引导束（自炮口逐步向外编织，前端汇聚于炽红引导星点！）
      s.helixMesh.visible = helixInt > 0.01 && helixReach > 0.005;
      if (s.helixMesh.visible) {
        s.helixMat.uniforms.uTime.value = elapsedSec;
        s.helixMat.uniforms.uReach.value = helixReach;
        s.helixMat.uniforms.uPinchTip.value = helixPinch;
        s.helixMat.uniforms.uIntensity.value = helixInt;
        s.helixMat.uniforms.uRadiusScale.value = helixRadScale;
      }

      // 阶段 3 前端炽红引导星点（图 7 灵魂还原！）
      s.leadStar.mesh.visible = leadStarInt > 0.02 && helixReach > 0.005;
      if (s.leadStar.mesh.visible) {
        const tipZ = 6.2 + helixReach * this.beamLen;
        s.leadStar.mesh.position.set(0, 0, tipZ);
        s.leadStar.mat.uniforms.uTime.value = elapsedSec;
        s.leadStar.mat.uniforms.uIntensity.value = leadStarInt;
        s.leadStar.mesh.scale.setScalar(3.6 + Math.sin(elapsedSec * 28 + s.index) * 0.45);
      }

      // 阶段 4 蓝色等离子前导浪涌锥
      s.precursorMesh.visible = precursorInt > 0.02;
      if (s.precursorMesh.visible) {
        s.precursorMat.uniforms.uTime.value = elapsedSec;
        s.precursorMat.uniforms.uIntensity.value = precursorInt;
        s.precursorMesh.scale.set(0.75 + precursorInt * 0.45, 0.75 + precursorInt * 0.45, 0.5 + precursorInt * 0.9);
      }

      // 阶段 5 球形红蓝冲击光环
      const showShock = shockProg >= 0 && shockProg <= 1.0;
      s.shockMesh.visible = showShock;
      if (showShock) {
        const ease = 1 - Math.pow(1 - shockProg, 2.2);
        s.shockMesh.scale.setScalar(7.6 + ease * 8.4);
        s.shockMat.uniforms.uOpacity.value = Math.sin(shockProg * Math.PI) * 0.92;
      }

      // 虹膜炮口星芒耀斑
      const satFire = fireLevel > 0.01 ? Math.max(0, Math.min(1, fireLevel - s.fireDelay * (1 - fireLevel))) : 0;
      const closeDamp = (this.inspectMode && s.index === 0) ? 0.55 : 1.0;
      s.irisFlare.mesh.visible = flareInt > 0.02;
      if (s.irisFlare.mesh.visible) {
        s.irisFlare.mat.uniforms.uTint.value.setHex(flareIsRed ? 0xff2252 : 0x60a5fa);
        s.irisFlare.mat.uniforms.uIntensity.value = flareInt * (this.inspectMode && s.index === 0 ? 0.85 : 1.0);
        s.irisFlare.mat.uniforms.uTime.value = elapsedSec;
        s.irisFlare.mesh.scale.setScalar((2.4 + flareInt * 4.2 + Math.sin(elapsedSec * 24 + s.index) * 0.35) * closeDamp);
      }

      // 主炮洪流
      const showBeam = satFire > 0.02;
      s.beamGroup.visible = showBeam;
      if (showBeam) {
        const wobble = 0.93 + Math.sin(elapsedSec * 36 + s.index * 1.7) * 0.07;
        s.beamGroup.scale.set(satFire * wobble, satFire * wobble, 1);
        for (const bm of s.beamMats) {
          bm.uniforms.uTime.value = elapsedSec;
          bm.uniforms.uIntensity.value = satFire;
          bm.uniforms.uReach.value = beamReach;
        }
      }

      for (const cm of s.coreMats) {
        cm.emissive.setHex(flareIsRed ? 0xff2252 : (satFire > 0.2 ? 0xffffff : 0x7dd3fc));
        cm.emissiveIntensity = 1.8 + flareInt * 4.2 + satFire * 4.0;
      }
      for (const nm of s.neonMats) {
        nm.emissive.setHex(deflectInt > 0.2 ? 0xe879f9 : 0x38bdf8);
        nm.emissiveIntensity = 2.0 + flareInt * 1.8 + deflectInt * 1.5;
      }
    }

    for (const ms of this.missiles) {
      const mt = t - ms.launchTime;
      const alive = mt >= 0 && mt <= ms.duration && !this.inspectMode;
      ms.line.visible = alive;
      ms.head.visible = alive;
      if (alive) {
        const u = mt / ms.duration;
        const tailStart = Math.max(0, u - 0.35);
        for (let k = 0; k < ms.pts.length; k++) {
          const p = tailStart + (u - tailStart) * (k / (ms.pts.length - 1));
          const inv = 1 - p;
          ms.pts[k].set(
            inv * inv * ms.start.x + 2 * inv * p * ms.ctrl.x + p * p * ms.end.x,
            inv * inv * ms.start.y + 2 * inv * p * ms.ctrl.y + p * p * ms.end.y,
            inv * inv * ms.start.z + 2 * inv * p * ms.ctrl.z + p * p * ms.end.z,
          );
        }
        ms.line.geometry.setFromPoints(ms.pts);
        const fade = u > 0.85 ? (1 - u) / 0.15 : 1.0;
        ms.mat.opacity = 0.78 * fade;
        const headPt = ms.pts[ms.pts.length - 1];
        ms.head.position.copy(headPt);
        const burst = u > 0.82 ? (1 + (u - 0.82) * 14) : 1.0;
        ms.head.scale.setScalar(8.5 * burst * fade);
        (ms.head.material as THREE.SpriteMaterial).opacity = 0.92 * fade;
      }
    }

    return {
      active: true,
      phase,
      label,
      progress,
      inspectMode: this.inspectMode,
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.envCubeRT.dispose();
    this.pearlTex.dispose();
    this.sharedTrussMat.dispose();
    this.sharedBronzeMat.dispose();
    this.sharedGoldWingMat.dispose();
    this.sharedEmeraldMat.dispose();
    this.sharedChromeMat.dispose();
    this.sharedWhitePodMat.dispose();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((m as any).geometry) m.geometry.dispose();
      const mat = (m as any).material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat && typeof mat.dispose === 'function') mat.dispose();
    });
  }
}
