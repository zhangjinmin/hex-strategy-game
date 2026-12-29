/**
 * strategicV2/FleetFormationDock3D.ts — 3D 星际船坞 · 实时舰队编成陈列引擎
 *
 * 严格遵循 AGENTS.md 3D 质感铁律：
 * - 100% 加载 frontend/src/assets/ship/ 真实旗舰与六大舰种 GLB 模型资产，严禁基础几何体凑数；
 * - 实时响应 6 舰种编成滑块增减，在三维多高度层级（上/中/下三层）中动态排布真实比例缩影编队；
 * - 支持全息实舰 / 金属实模双渲染模式、360° OrbitControls 自由旋转与快捷视角切换。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { acquireShipModelByFiles, type ShipModelReg } from '../three/shipModels';
import { resolveFlagshipModelFiles, type LoreFleetComposition } from '../tacticalV2/battleBridgeV2';
import type { V2Faction } from '../tacticalV2/types';
import { normalizeComposition, SHIP_CLASS_CATALOG } from './shipyardSystemV2';
import type { ShipClassKey } from './types';

export type ShipyardRenderMode = 'holo' | 'metal';
export type ShipyardCamPreset = 'formation' | 'flagship' | 'top';

interface EscortSlotSpec {
  cls: ShipClassKey;
  pos: [number, number, number];
  scale: number;
}

interface DynamicShipMeshRec {
  cls: ShipClassKey | 'flagship';
  mesh: THREE.Mesh;
  reg: ShipModelReg | null;
  loadedVersion: number;
  baseY: number;
  phase: number;
}

function normalizeUnitShipGeo(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.clone();
  g.computeBoundingBox();
  const bb = g.boundingBox;
  if (bb) {
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bb.getCenter(center);
    bb.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    g.translate(-center.x, -center.y, -center.z);
    g.scale(1 / maxDim, 1 / maxDim, 1 / maxDim);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function createSoftStarTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.32, 'rgba(200,230,255,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function factionColors(f: V2Faction) {
  if (f === 'alliance') {
    return {
      flagBase: 0x0b7ec8,
      flagRim: 0xb8eeff,
      escBase: 0x0765a8,
      escRim: 0x7dd3fc,
      metalFlag: 0xa2c6e0,
      metalEsc: 0x7c9eb8,
      gridHex: 0x38bdf8,
      lightHex: 0x60a5fa,
    };
  }
  return {
    flagBase: 0xc8902e,
    flagRim: 0xfff0a8,
    escBase: 0xa67422,
    escRim: 0xfde047,
    metalFlag: 0xd0d8e4,
    metalEsc: 0xa3b1c2,
    gridHex: 0xf5c451,
    lightHex: 0xfbbf24,
  };
}

function createDockHoloMaterial(baseHex: number, rimHex: number, isFlagship: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uCoreAlpha: { value: isFlagship ? 0.36 : 0.28 },
      uRimAlpha: { value: isFlagship ? 0.92 : 0.78 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform float uCoreAlpha;
      uniform float uRimAlpha;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      void main() {
        vec3 n = normalize(vNormalV);
        vec3 v = normalize(vViewDir);
        float ndv = abs(dot(n, v));
        float fresnel = pow(1.0 - ndv, 2.0);
        float spec = pow(max(0.0, dot(n, normalize(vec3(0.45, 0.78, 0.42)))), 10.0) * 0.35;
        vec3 col = mix(uBaseColor * (0.72 + 0.38 * ndv), uRimColor, clamp(fresnel * 0.92 + spec, 0.0, 1.0));
        float alpha = clamp(uCoreAlpha + fresnel * (uRimAlpha - uCoreAlpha) + spec * 0.25, 0.08, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
}

function createDrydockGridMaterial(hex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hex) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vPos;
      void main() {
        float r = length(vPos);
        if (r > 11.5) discard;
        float fade = smoothstep(11.5, 2.2, r);
        float rings = smoothstep(0.042, 0.0, abs(fract(r * 0.45) - 0.5)) * 0.34;
        float ang = atan(vPos.y, vPos.x);
        float spokes = smoothstep(0.025, 0.0, abs(sin(ang * 6.0))) * 0.16 * smoothstep(1.4, 4.2, r);
        float sweep = exp(-pow(fract((r * 0.14 - uTime * 0.12)) * 5.0, 2.0)) * 0.22;
        float alpha = (rings + spokes + sweep) * fade;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** 根据六大舰种实时编成比例生成三维多高度层级（上/中/下）护航编队槽位 */
function buildEscortSlots(comp: LoreFleetComposition): EscortSlotSpec[] {
  const norm = normalizeComposition(comp);
  const slots: EscortSlotSpec[] = [];

  const allocCount = (cnt: number, unitPerShip: number, maxSlots: number): number => {
    if (cnt <= 0) return 0;
    return Math.min(maxSlots, Math.max(1, Math.round(cnt / unitPerShip)));
  };

  // 1) 标准战舰：旗舰左右两翼主力战列线（最多 6 艘代表）
  const bsN = allocCount(norm.battleships, 900, 6);
  const bsPos: Array<[number, number, number]> = [
    [-2.5, 0.15, -0.5], [2.5, 0.15, -0.5],
    [-4.2, -0.45, -1.6], [4.2, -0.45, -1.6],
    [-3.1, 0.95, -2.3], [3.1, 0.95, -2.3],
  ];
  for (let i = 0; i < bsN; i++) slots.push({ cls: 'battleships', pos: bsPos[i], scale: 1.55 });

  // 2) 高速战舰：旗舰前锋尖刀梯队（最多 4 艘代表）
  const fbN = allocCount(norm.fastBattleships, 700, 4);
  const fbPos: Array<[number, number, number]> = [
    [-1.7, 0.55, 2.3], [1.7, 0.55, 2.3],
    [-3.3, 0.10, 1.4], [3.3, 0.10, 1.4],
  ];
  for (let i = 0; i < fbN; i++) slots.push({ cls: 'fastBattleships', pos: fbPos[i], scale: 1.48 });

  // 3) 巡航舰：中层侧翼护航弧线（最多 5 艘代表）
  const crN = allocCount(norm.cruisers, 800, 5);
  const crPos: Array<[number, number, number]> = [
    [-5.0, 0.55, 0.2], [5.0, 0.55, 0.2],
    [-4.5, -0.95, 1.1], [4.5, -0.95, 1.1],
    [0.0, 1.45, 1.3],
  ];
  for (let i = 0; i < crN; i++) slots.push({ cls: 'cruisers', pos: crPos[i], scale: 1.15 });

  // 4) 驱逐舰：最外围高速警戒网（最多 5 艘代表）
  const ddN = allocCount(norm.destroyers, 750, 5);
  const ddPos: Array<[number, number, number]> = [
    [-6.1, 0.15, 2.1], [6.1, 0.15, 2.1],
    [-5.9, -0.65, -1.4], [5.9, -0.65, -1.4],
    [0.0, -1.25, 3.2],
  ];
  for (let i = 0; i < ddN; i++) slots.push({ cls: 'destroyers', pos: ddPos[i], scale: 0.80 });

  // 5) 宇宙母舰：后翼高/低空舰载机起降梯队（最多 3 艘代表）
  const cvN = allocCount(norm.carriers, 450, 3);
  const cvPos: Array<[number, number, number]> = [
    [-2.4, 1.45, -3.5], [2.4, 1.45, -3.5], [0.0, -1.35, -3.3],
  ];
  for (let i = 0; i < cvN; i++) slots.push({ cls: 'carriers', pos: cvPos[i], scale: 1.52 });

  // 6) 工作·补给舰：编队后勤核心尾翼（最多 3 艘代表）
  const spN = allocCount(norm.supplies, 450, 3);
  const spPos: Array<[number, number, number]> = [
    [0.0, -0.25, -4.6], [-1.7, -0.95, -4.9], [1.7, -0.95, -4.9],
  ];
  for (let i = 0; i < spN; i++) slots.push({ cls: 'supplies', pos: spPos[i], scale: 1.24 });

  return slots;
}

export class FleetFormationDock3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private resizeObs: ResizeObserver;
  private rafId = 0;
  private disposed = false;
  private elapsed = 0;

  private formationGroup = new THREE.Group();
  private shipRecords: DynamicShipMeshRec[] = [];
  private starTex: THREE.CanvasTexture;
  private gridMat: THREE.ShaderMaterial;
  private holoFlagMat: THREE.ShaderMaterial;
  private holoEscMat: THREE.ShaderMaterial;
  private metalFlagMat: THREE.MeshStandardMaterial;
  private metalEscMat: THREE.MeshStandardMaterial;
  private rimLight: THREE.DirectionalLight;

  private faction: V2Faction = 'empire';
  private renderMode: ShipyardRenderMode = 'holo';
  private autoRotate = true;
  private currentSignature = '';

  constructor(container: HTMLElement, faction: V2Faction) {
    this.container = container;
    this.faction = faction;
    const w = Math.max(10, container.clientWidth);
    const h = Math.max(10, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040915);

    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.2, 180);
    this.camera.position.set(8.6, 5.4, 11.4);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 26;
    this.controls.target.set(0, 0.1, -0.4);
    this.controls.addEventListener('start', () => {
      this.autoRotate = false;
    });

    const pal = factionColors(faction);
    this.scene.add(new THREE.AmbientLight(0x8ba7cc, 0.75));
    const keyLight = new THREE.DirectionalLight(0xfff7e6, 1.55);
    keyLight.position.set(10, 14, 10);
    this.scene.add(keyLight);
    this.rimLight = new THREE.DirectionalLight(pal.lightHex, 1.15);
    this.rimLight.position.set(-10, -4, -10);
    this.scene.add(this.rimLight);

    // 柔边星点背景（高斯柔光贴图，杜绝像素方块！）
    this.starTex = createSoftStarTexture();
    const starCount = 420;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 34 + ((i * 73) % 45);
      const th = (i * 2.39996) % (Math.PI * 2);
      const ph = Math.acos(1 - 2 * ((i + 0.5) / starCount));
      starPos[i * 3 + 0] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph);
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(new THREE.Points(sGeo, new THREE.PointsMaterial({
      map: this.starTex,
      size: 0.55,
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })));

    // 船坞全息校准底环
    this.gridMat = createDrydockGridMaterial(pal.gridHex);
    const gridMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), this.gridMat);
    gridMesh.position.y = -2.25;
    this.scene.add(gridMesh);

    this.holoFlagMat = createDockHoloMaterial(pal.flagBase, pal.flagRim, true);
    this.holoEscMat = createDockHoloMaterial(pal.escBase, pal.escRim, false);
    this.metalFlagMat = new THREE.MeshStandardMaterial({
      color: pal.metalFlag,
      metalness: 0.78,
      roughness: 0.28,
      emissive: new THREE.Color(pal.flagBase).multiplyScalar(0.14),
    });
    this.metalEscMat = new THREE.MeshStandardMaterial({
      color: pal.metalEsc,
      metalness: 0.74,
      roughness: 0.34,
      emissive: new THREE.Color(pal.escBase).multiplyScalar(0.10),
    });

    this.scene.add(this.formationGroup);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);

    let last = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      this.elapsed += dt;
      this.gridMat.uniforms.uTime.value = this.elapsed;

      // 异步 GLB 就绪热替换 + 轻柔失重悬停呼吸
      for (const rec of this.shipRecords) {
        if (rec.reg && rec.reg.status === 'ready' && rec.reg.geo && rec.loadedVersion !== rec.reg.version) {
          rec.mesh.geometry.dispose();
          rec.mesh.geometry = normalizeUnitShipGeo(rec.reg.geo);
          rec.loadedVersion = rec.reg.version;
        }
        rec.mesh.position.y = rec.baseY + Math.sin(this.elapsed * 1.15 + rec.phase) * 0.07;
      }

      if (this.autoRotate) {
        this.formationGroup.rotation.y += dt * 0.14;
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public setFactionTheme(faction: V2Faction): void {
    if (this.faction === faction) return;
    this.faction = faction;
    const pal = factionColors(faction);
    this.holoFlagMat.uniforms.uBaseColor.value.setHex(pal.flagBase);
    this.holoFlagMat.uniforms.uRimColor.value.setHex(pal.flagRim);
    this.holoEscMat.uniforms.uBaseColor.value.setHex(pal.escBase);
    this.holoEscMat.uniforms.uRimColor.value.setHex(pal.escRim);
    this.metalFlagMat.color.setHex(pal.metalFlag);
    this.metalFlagMat.emissive.setHex(pal.flagBase).multiplyScalar(0.14);
    this.metalEscMat.color.setHex(pal.metalEsc);
    this.metalEscMat.emissive.setHex(pal.escBase).multiplyScalar(0.10);
    this.gridMat.uniforms.uColor.value.setHex(pal.gridHex);
    this.rimLight.color.setHex(pal.lightHex);
  }

  public setRenderMode(mode: ShipyardRenderMode): void {
    this.renderMode = mode;
    for (const rec of this.shipRecords) {
      if (rec.cls === 'flagship') {
        rec.mesh.material = mode === 'holo' ? this.holoFlagMat : this.metalFlagMat;
      } else {
        rec.mesh.material = mode === 'holo' ? this.holoEscMat : this.metalEscMat;
      }
    }
  }

  public setAutoRotate(on: boolean): void {
    this.autoRotate = on;
  }

  public applyCameraPreset(preset: ShipyardCamPreset): void {
    if (preset === 'flagship') {
      this.camera.position.set(3.4, 1.5, 4.4);
      this.controls.target.set(0, 0.2, 0.1);
    } else if (preset === 'top') {
      this.camera.position.set(0.2, 15.5, 4.2);
      this.controls.target.set(0, 0, -0.8);
    } else {
      this.camera.position.set(8.6, 5.4, 11.4);
      this.controls.target.set(0, 0.1, -0.4);
    }
    this.controls.update();
  }

  /** 根据旗舰与实时 6 舰种编成重排 3D 船坞阵型 */
  public syncFormation(opts: {
    faction: V2Faction;
    flagshipName: string;
    flagshipModelFile?: string;
    composition: LoreFleetComposition;
  }): void {
    this.setFactionTheme(opts.faction);
    const norm = normalizeComposition(opts.composition);
    const slots = buildEscortSlots(norm);
    const sig = `${opts.faction}|${opts.flagshipName}|${opts.flagshipModelFile || ''}|${slots.map((s) => s.cls).join(',')}`;
    if (sig === this.currentSignature) return;
    this.currentSignature = sig;

    // 清理旧网格
    for (const rec of this.shipRecords) {
      this.formationGroup.remove(rec.mesh);
      rec.mesh.geometry.dispose();
    }
    this.shipRecords = [];

    // 1) 中央专属 3D 旗舰
    const flagRes = resolveFlagshipModelFiles(opts.flagshipName || '', opts.faction, opts.flagshipModelFile);
    const flagReg = acquireShipModelByFiles(flagRes.files);
    const flagGeo = (flagReg && flagReg.status === 'ready' && flagReg.geo)
      ? normalizeUnitShipGeo(flagReg.geo)
      : new THREE.BufferGeometry();
    const flagMesh = new THREE.Mesh(flagGeo, this.renderMode === 'holo' ? this.holoFlagMat : this.metalFlagMat);
    flagMesh.rotation.y = Math.PI;
    flagMesh.scale.setScalar(2.65);
    flagMesh.position.set(0, 0.25, 0.2);
    this.formationGroup.add(flagMesh);
    this.shipRecords.push({
      cls: 'flagship',
      mesh: flagMesh,
      reg: flagReg,
      loadedVersion: flagReg?.status === 'ready' ? flagReg.version : -1,
      baseY: 0.25,
      phase: 0,
    });

    // 2) 六大舰种动态 3D 编队（全部真 GLB 模型！）
    slots.forEach((sl, idx) => {
      const spec = SHIP_CLASS_CATALOG.find((c) => c.key === sl.cls)!;
      const files = opts.faction === 'empire' ? spec.empireFiles : spec.allianceFiles;
      const reg = acquireShipModelByFiles(files);
      const geo = (reg && reg.status === 'ready' && reg.geo)
        ? normalizeUnitShipGeo(reg.geo)
        : new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(geo, this.renderMode === 'holo' ? this.holoEscMat : this.metalEscMat);
      mesh.rotation.y = Math.PI;
      mesh.scale.setScalar(sl.scale);
      mesh.position.set(sl.pos[0], sl.pos[1], sl.pos[2]);
      this.formationGroup.add(mesh);
      this.shipRecords.push({
        cls: sl.cls,
        mesh,
        reg,
        loadedVersion: reg?.status === 'ready' ? reg.version : -1,
        baseY: sl.pos[1],
        phase: (idx + 1) * 0.72,
      });
    });
  }

  public resize(): void {
    if (this.disposed) return;
    const w = Math.max(10, this.container.clientWidth);
    const h = Math.max(10, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObs.disconnect();
    this.controls.dispose();
    for (const rec of this.shipRecords) {
      rec.mesh.geometry.dispose();
    }
    this.shipRecords = [];
    this.starTex.dispose();
    this.gridMat.dispose();
    this.holoFlagMat.dispose();
    this.holoEscMat.dispose();
    this.metalFlagMat.dispose();
    this.metalEscMat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}
