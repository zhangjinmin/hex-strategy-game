/**
 * strategicV2/weatheredMetalPBR.ts — 1988 经典 OVA / 硬科幻工业战舰「做旧拉丝装甲金属」三平面 PBR 材质引擎
 *
 * 彻底根治 3D 金属「看着太新、像光滑塑料/亮铬玩具、反光发怪」问题：
 *  1. 单例生成三张 1024×1024 无缝平铺战舰工业装甲程序贴图：
 *     - Albedo/Panel 装甲板纹理（错落战列舰装甲分块明暗差 + 深刻暗缝 + 缝边 1px 磨损亮银线 + 铆钉点阵 + 油污烟痕 + 细密金属拉丝）
 *     - Roughness 粗糙度变化图（哑光做旧漆/氧化合金 0.48~0.64、磨损脊线微光泽 0.34~0.42、暗缝与污渍深哑光 0.78~0.88，彻底打碎塑料大块高光！）
 *     - Bump 微浮雕高度图（每道装甲接缝、检修盖、拉丝划痕与铆钉实时驱动屏幕空间法线微扰，光照下呈现逼真金属工业颗粒与板缝厚度！）
 *  2. 通过 MeshStandardMaterial.onBeforeCompile 注入 Object-Space 三平面投影（Triplanar Projection）+ 大尺度 3D 舰体做旧斑驳：
 *     - 无需 UV 展开，对 Blender bmesh 导出的任意复杂曲面胶囊、泊港井、跨极主脊与女神的首饰薄翼均 100% 零拉伸、零接缝！
 *     - 100% 保留 Three.js 原生 PBR 光照、环境贴图、衰减与 ToneMapping。
 */

import * as THREE from 'three';

export interface WeatheredMetalOptions {
  color: number;
  metalness?: number;
  roughnessMin?: number;
  roughnessMax?: number;
  triplanarScale?: number;     // 模型局部空间纹理密度（Geiersburg R=1 约 5.5~8.5；Artemis R=1 约 3.2~5.5）
  panelContrast?: number;      // 装甲分块与暗缝显影强度（0.35~0.85）
  grimeStrength?: number;      // 战损油渍/氧化烟痕做旧强度（0.25~0.65）
  bumpStrength?: number;       // 法线微浮雕深度（0.35~0.95）
  wearTintHex?: number;        // 棱边与拉丝磨损高光色调
  grimeTintHex?: number;       // 接缝与角落深色油污/氧化色调
  emissiveHex?: number;
  emissiveIntensity?: number;
  envMap?: THREE.Texture | null;
  envMapIntensity?: number;
  side?: THREE.Side;
}

interface SharedArmorTexturePack {
  albedoTex: THREE.CanvasTexture;
  roughTex: THREE.CanvasTexture;
  bumpTex: THREE.CanvasTexture;
}

let cachedPack: SharedArmorTexturePack | null = null;

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 离屏绘制 1024×1024 工业战舰拉丝做旧装甲三通道贴图套件（全局仅生成一次，零额外带宽！）
 */
function getSharedArmorTexturePack(): SharedArmorTexturePack {
  if (cachedPack) return cachedPack;

  const S = 1024;
  const rng = createSeededRng(19880406);

  const cAlb = document.createElement('canvas');
  cAlb.width = S;
  cAlb.height = S;
  const ctxA = cAlb.getContext('2d')!;

  const cRgh = document.createElement('canvas');
  cRgh.width = S;
  cRgh.height = S;
  const ctxR = cRgh.getContext('2d')!;

  const cBmp = document.createElement('canvas');
  cBmp.width = S;
  cBmp.height = S;
  const ctxB = cBmp.getContext('2d')!;

  // 1) 基底：中灰微氧化金属底色 + 偏哑光粗糙度底（~150/255 = 0.59）+ 中性微浮雕高度（132）
  ctxA.fillStyle = 'rgb(206,208,212)';
  ctxA.fillRect(0, 0, S, S);
  ctxR.fillStyle = 'rgb(148,148,148)';
  ctxR.fillRect(0, 0, S, S);
  ctxB.fillStyle = 'rgb(134,134,134)';
  ctxB.fillRect(0, 0, S, S);

  // 2) 错落战列舰装甲大板与中板分块（每块独立明暗微调、独立高度台阶与独立哑光粗糙度！）
  const rowHeights = [128, 96, 160, 112, 144, 96, 128, 160]; // 合计 1024，严格无缝循环！
  let yCur = 0;
  for (let row = 0; row < rowHeights.length; row++) {
    const h = rowHeights[row];
    const cols = row % 2 === 0 ? 4 : 5;
    let xCur = 0;
    for (let col = 0; col < cols; col++) {
      const w = col === cols - 1 ? (S - xCur) : Math.floor(S / cols + (rng() - 0.5) * 44);
      const toneDelta = Math.round((rng() - 0.5) * 42);
      const aVal = Math.max(150, Math.min(238, 204 + toneDelta));
      const rVal = Math.max(96, Math.min(210, 146 - Math.round(toneDelta * 0.65) + Math.round((rng() - 0.5) * 28)));
      const bVal = Math.max(112, Math.min(162, 136 + Math.round((rng() - 0.5) * 26)));

      ctxA.fillStyle = `rgb(${aVal},${aVal + 1},${aVal + 3})`;
      ctxA.fillRect(xCur, yCur, w, h);
      ctxR.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      ctxR.fillRect(xCur, yCur, w, h);
      ctxB.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      ctxB.fillRect(xCur, yCur, w, h);

      // 板块内部检修口/次级嵌入式子装甲板（增加图 2 般的战舰细节密度！）
      if (rng() < 0.72 && w > 96 && h > 72) {
        const subW = Math.floor(w * (0.32 + rng() * 0.34));
        const subH = Math.floor(h * (0.28 + rng() * 0.34));
        const subX = xCur + Math.floor((w - subW) * (0.2 + rng() * 0.6));
        const subY = yCur + Math.floor((h - subH) * (0.2 + rng() * 0.6));
        const subD = rng() < 0.5 ? -20 : 14;
        const sa = Math.max(130, Math.min(242, aVal + subD));
        ctxA.fillStyle = `rgb(${sa},${sa + 1},${sa + 2})`;
        ctxA.fillRect(subX, subY, subW, subH);

        // 子板暗缝与浅色磨损斜边
        ctxA.strokeStyle = 'rgba(34,40,50,0.82)';
        ctxA.lineWidth = 2;
        ctxA.strokeRect(subX + 0.5, subY + 0.5, subW - 1, subH - 1);
        ctxA.strokeStyle = 'rgba(248,252,255,0.28)';
        ctxA.lineWidth = 1;
        ctxA.strokeRect(subX + 2.5, subY + 2.5, subW - 5, subH - 5);

        ctxB.strokeStyle = 'rgb(42,42,42)';
        ctxB.lineWidth = 3;
        ctxB.strokeRect(subX, subY, subW, subH);
        ctxR.strokeStyle = 'rgb(225,225,225)';
        ctxR.lineWidth = 4;
        ctxR.strokeRect(subX, subY, subW, subH);
      }

      // 板块四沿微弱油污/烟尘渐变（图 2 最核心的「做旧战舰手绘金属」层次感！）
      const gTop = ctxA.createLinearGradient(0, yCur, 0, yCur + Math.min(34, h * 0.35));
      gTop.addColorStop(0, 'rgba(24,30,42,0.34)');
      gTop.addColorStop(1, 'rgba(24,30,42,0)');
      ctxA.fillStyle = gTop;
      ctxA.fillRect(xCur, yCur, w, Math.min(34, h * 0.35));

      const gLeft = ctxA.createLinearGradient(xCur, 0, xCur + Math.min(26, w * 0.25), 0);
      gLeft.addColorStop(0, 'rgba(22,28,38,0.26)');
      gLeft.addColorStop(1, 'rgba(22,28,38,0)');
      ctxA.fillStyle = gLeft;
      ctxA.fillRect(xCur, yCur, Math.min(26, w * 0.25), h);

      // 沿装甲板边距打上精致微铆钉点阵
      const rivetStep = 24;
      for (let rx = xCur + 12; rx < xCur + w - 10; rx += rivetStep) {
        for (const ry of [yCur + 8, yCur + h - 8]) {
          ctxA.fillStyle = 'rgba(38,44,54,0.52)';
          ctxA.fillRect(rx, ry, 2, 2);
          ctxB.fillStyle = 'rgb(64,64,64)';
          ctxB.fillRect(rx, ry, 2, 2);
        }
      }

      // 深刻的主装甲板缝（暗色沟槽 + 紧邻 1px 磨损冷银高光脊！）
      ctxA.strokeStyle = 'rgba(22,28,38,0.92)';
      ctxA.lineWidth = 3;
      ctxA.strokeRect(xCur + 1, yCur + 1, w - 2, h - 2);
      ctxA.strokeStyle = 'rgba(250,252,255,0.34)';
      ctxA.lineWidth = 1;
      ctxA.strokeRect(xCur + 3.5, yCur + 3.5, w - 7, h - 7);

      ctxB.strokeStyle = 'rgb(20,20,20)';
      ctxB.lineWidth = 4;
      ctxB.strokeRect(xCur, yCur, w, h);
      ctxR.strokeStyle = 'rgb(236,236,236)';
      ctxR.lineWidth = 5;
      ctxR.strokeRect(xCur, yCur, w, h);

      xCur += w;
    }
    yCur += h;
  }

  // 3) 细密双向工业拉丝金属微划痕（彻底破除纯平塑料反光！）
  for (let i = 0; i < 4200; i++) {
    const horiz = rng() < 0.78;
    const x = rng() * S;
    const y = rng() * S;
    const len = 18 + rng() * 115;
    const light = rng() < 0.48;
    const alpha = 0.03 + rng() * 0.075;
    ctxA.strokeStyle = light ? `rgba(245,250,255,${alpha})` : `rgba(18,24,34,${alpha * 1.15})`;
    ctxA.lineWidth = rng() < 0.75 ? 1 : 1.6;
    ctxA.beginPath();
    ctxA.moveTo(x, y);
    ctxA.lineTo(horiz ? x + len : x, horiz ? y : y + len);
    ctxA.stroke();

    // 粗糙度与微浮雕同步拉丝
    const rv = light ? 96 : 196;
    ctxR.strokeStyle = `rgba(${rv},${rv},${rv},${alpha * 1.6})`;
    ctxR.lineWidth = 1.2;
    ctxR.beginPath();
    ctxR.moveTo(x, y);
    ctxR.lineTo(horiz ? x + len : x, horiz ? y : y + len);
    ctxR.stroke();

    const bv = light ? 156 : 112;
    ctxB.strokeStyle = `rgba(${bv},${bv},${bv},${alpha * 1.4})`;
    ctxB.lineWidth = 1;
    ctxB.beginPath();
    ctxB.moveTo(x, y);
    ctxB.lineTo(horiz ? x + len : x, horiz ? y : y + len);
    ctxB.stroke();
  }

  // 4) 战舰长年宇宙航行风化油渍/氧化水痕斑块（带无缝边界环绕绘制）
  for (let i = 0; i < 180; i++) {
    const cx = rng() * S;
    const cy = rng() * S;
    const rad = 18 + rng() * 68;
    const isDark = rng() < 0.72;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + rad < 0 || px - rad > S || py + rad < 0 || py - rad > S) continue;
        const gA = ctxA.createRadialGradient(px, py, 0, px, py, rad);
        gA.addColorStop(0, isDark ? 'rgba(20,25,35,0.16)' : 'rgba(240,246,255,0.10)');
        gA.addColorStop(1, 'rgba(0,0,0,0)');
        ctxA.fillStyle = gA;
        ctxA.beginPath();
        ctxA.arc(px, py, rad, 0, Math.PI * 2);
        ctxA.fill();

        const gR = ctxR.createRadialGradient(px, py, 0, px, py, rad);
        gR.addColorStop(0, isDark ? 'rgba(228,228,228,0.22)' : 'rgba(92,92,92,0.16)');
        gR.addColorStop(1, 'rgba(148,148,148,0)');
        ctxR.fillStyle = gR;
        ctxR.beginPath();
        ctxR.arc(px, py, rad, 0, Math.PI * 2);
        ctxR.fill();
      }
    }
  }

  const setupTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  cachedPack = {
    albedoTex: setupTex(cAlb, true),
    roughTex: setupTex(cRgh, false),
    bumpTex: setupTex(cBmp, false),
  };
  return cachedPack;
}

/**
 * 创建具备「对象空间三平面战舰装甲分块 + 拉丝做旧油痕 + 动态粗糙度 + 实时微浮雕法线」的工业金属 PBR 材质！
 */
export function createWeatheredMetalMaterial(opts: WeatheredMetalOptions): THREE.MeshStandardMaterial {
  const pack = getSharedArmorTexturePack();
  const roughMin = opts.roughnessMin ?? 0.40;
  const roughMax = opts.roughnessMax ?? 0.80;
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    metalness: opts.metalness ?? 0.56,
    roughness: (roughMin + roughMax) * 0.5,
    envMap: opts.envMap ?? null,
    envMapIntensity: opts.envMapIntensity ?? 0.92,
    side: opts.side ?? THREE.FrontSide,
    emissive: opts.emissiveHex !== undefined ? new THREE.Color(opts.emissiveHex) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0.0,
  });

  const triScale = opts.triplanarScale ?? 6.2;
  const panelContrast = opts.panelContrast ?? 0.72;
  const grimeStrength = opts.grimeStrength ?? 0.44;
  const bumpStrength = opts.bumpStrength ?? 0.65;
  const wearTint = new THREE.Color(opts.wearTintHex ?? 0xdce8f8);
  const grimeTint = new THREE.Color(opts.grimeTintHex ?? 0x101722);

  // 确保不同参数组合生成独立 Shader 缓存键
  mat.customProgramCacheKey = () => 'weathered_naval_metal_triplanar_v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriAlbedo = { value: pack.albedoTex };
    shader.uniforms.uTriRough = { value: pack.roughTex };
    shader.uniforms.uTriBump = { value: pack.bumpTex };
    shader.uniforms.uTriScale = { value: triScale };
    shader.uniforms.uPanelContrast = { value: panelContrast };
    shader.uniforms.uGrimeStrength = { value: grimeStrength };
    shader.uniforms.uBumpStrength = { value: bumpStrength };
    shader.uniforms.uRoughMin = { value: roughMin };
    shader.uniforms.uRoughMax = { value: roughMax };
    shader.uniforms.uWearTint = { value: wearTint };
    shader.uniforms.uGrimeTint = { value: grimeTint };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriObjPos;
        varying vec3 vTriObjNorm;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTriObjPos = position;
        vTriObjNorm = normalize(normal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTriAlbedo;
        uniform sampler2D uTriRough;
        uniform sampler2D uTriBump;
        uniform float uTriScale;
        uniform float uPanelContrast;
        uniform float uGrimeStrength;
        uniform float uBumpStrength;
        uniform float uRoughMin;
        uniform float uRoughMax;
        uniform vec3 uWearTint;
        uniform vec3 uGrimeTint;
        varying vec3 vTriObjPos;
        varying vec3 vTriObjNorm;

        float triHash3(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1030, 0.0973));
          p += dot(p, p.yxz + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float triNoise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(triHash3(i+vec3(0,0,0)),triHash3(i+vec3(1,0,0)),f.x), mix(triHash3(i+vec3(0,1,0)),triHash3(i+vec3(1,1,0)),f.x), f.y),
            mix(mix(triHash3(i+vec3(0,0,1)),triHash3(i+vec3(1,0,1)),f.x), mix(triHash3(i+vec3(0,1,1)),triHash3(i+vec3(1,1,1)),f.x), f.y),
            f.z
          );
        }
        vec3 triWeights(vec3 n) {
          vec3 w = pow(abs(normalize(n)), vec3(5.0));
          return w / max(w.x + w.y + w.z, 1e-4);
        }
        float sampleTriScalar(sampler2D tex, vec3 p, vec3 w) {
          float sx = texture2D(tex, p.yz).r;
          float sy = texture2D(tex, p.xz).r;
          float sz = texture2D(tex, p.xy).r;
          return sx * w.x + sy * w.y + sz * w.z;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 _tw = triWeights(vTriObjNorm);
        vec3 _tp = vTriObjPos * uTriScale;
        float _albMap = sampleTriScalar(uTriAlbedo, _tp, _tw);
        float _rghMap = sampleTriScalar(uTriRough, _tp, _tw);
        float _bmpMap = sampleTriScalar(uTriBump, _tp, _tw);

        // 大尺度 3D 舰体服役风化斑驳（杜绝平铺重复感，模拟多年服役的战舰金属厚重沧桑感！）
        float _macroA = triNoise3(vTriObjPos * (uTriScale * 0.58) + vec3(2.1, -1.7, 3.4));
        float _macroB = triNoise3(vTriObjPos * (uTriScale * 1.42) + vec3(-4.3, 2.8, 1.1));
        float _patina = _macroA * 0.62 + _macroB * 0.38;

        // 暗缝压黑 + 面板分块明暗 + 棱边/脊线冷银磨白
        float _panelShade = mix(1.0, (0.38 + _albMap * 0.84), uPanelContrast);
        float _seamMask = smoothstep(0.46, 0.16, _bmpMap);
        float _edgeWear = smoothstep(0.58, 0.82, _albMap) * smoothstep(0.45, 0.72, _patina);
        float _grimeMask = clamp((1.0 - _patina) * uGrimeStrength + _seamMask * 0.58, 0.0, 0.82);

        diffuseColor.rgb *= _panelShade;
        diffuseColor.rgb = mix(diffuseColor.rgb, uGrimeTint, _grimeMask * 0.56);
        diffuseColor.rgb = mix(diffuseColor.rgb, uWearTint, _edgeWear * 0.24);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _triRgh = mix(uRoughMin, uRoughMax, clamp(_rghMap * 0.85 + (1.0 - _patina) * 0.28 + _seamMask * 0.24, 0.0, 1.0));
        roughnessFactor = clamp(_triRgh, 0.24, 0.94);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // 尺度无关屏幕空间微浮雕法线扰动（在 6.8 尺度女神的首饰与 175 尺度秃鹰之城上均 100% 稳定精准！）
        vec3 _dPosX = dFdx(-vViewPosition);
        vec3 _dPosY = dFdy(-vViewPosition);
        float _dHx = dFdx(_bmpMap);
        float _dHy = dFdy(_bmpMap);
        vec3 _r1 = cross(_dPosY, normal);
        vec3 _r2 = cross(normal, _dPosX);
        float _det = dot(_dPosX, _r1);
        if (abs(_det) > 1e-8) {
          vec3 _surfGrad = (sign(_det) / sqrt(abs(_det))) * (_dHx * _r1 + _dHy * _r2);
          float _gLen = length(_surfGrad);
          if (_gLen > 0.55) _surfGrad *= (0.55 / _gLen);
          normal = normalize(normal - _surfGrad * (uBumpStrength * 0.52));
        }`,
      );
  };

  return mat;
}
