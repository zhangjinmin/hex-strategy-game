/**
 * tacticalV2/TacticalV2Renderer.ts — 原生 Three.js 全息透明多舰队 + 宇宙空域地形 + 后勤网渲染器 v2.3
 *
 * 重点升级：
 * 1. 彻底删除难看的船尾大圆球尾焰，保持高级全息半透明菲涅尔战舰纯净美观；
 * 2. 3D 立体宇宙空域（彻底告别空荡宇宙）：星云云团、杰夫粒子闪烁云、磁感机雷阵、旋转小行星带、引力漩涡环；
 * 3. 后勤可视化：补给基地、3 座变色中继站（归属实时着色）、AUX 独立运输船（真实 GLB）+ 橙色对接补给光束；
 * 4. 航迹默认开启（极淡优雅轨迹，与系统设置 settingsStore.tacticalTrailMode 双向同步）；
 * 5. 扩充 InstancedMesh 桶容量至 750/类，轻松支撑 3v3 多支大舰队 60FPS 同屏会战。
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  acquireShipModelByFiles,
  setShipModelDetail,
  type ShipModelReg,
} from '../three/shipModels';
import { useSettingsStore } from '../../store/settingsStore';
import {
  V2_SHIP_SPECS,
  type V2Faction,
  type V2Ship,
  type V2ShipClass,
} from './types';
import { FIGHTER_VISUAL_LENGTH } from './fighters';
import { isFleetVulnerable } from '../battle/TacticalTelegraphSystem';
import { IserlohnFortress3D } from './IserlohnFortress3D';
import { GeiersburgFortressRig } from '../strategicV2/GeiersburgFortressRig';
import { ArtemisNecklaceRig } from '../strategicV2/ArtemisNecklaceRig';
import { YangIcebergAssaultRig } from '../strategicV2/YangIcebergAssaultRig';
import { ShipShieldPool3D } from './combatShieldFx';
import { FleetWarpEntry3D, type WarpEntryStyle } from './FleetWarpEntry3D';
import { resolveFlagshipModelFiles } from './battleBridgeV2';
import type { FactionSchemeKey } from '../../config/factionThemes';
import type { TacticalV2Engine } from './tacticalEngine';

export type CameraFollowMode = 'free' | 'flagship' | 'scout' | 'fighter' | 'fortress';
export type TrailVisualMode = 'off' | 'subtle' | 'bright';

interface InstancedBucket {
  key: string;
  faction: V2Faction;
  classType: V2ShipClass | 'fighter' | 'transport';
  mesh: THREE.InstancedMesh;
  reg: ShipModelReg | null;
  loadedVersion: number;
  maxInstances: number;
}

const MAX_INSTANCES_PER_BUCKET = 760;
const MAX_TRAIL_SEGMENTS = 24000;
const MAX_LASER_SEGMENTS = 360;
const GRID_FLOOR_Y = -175;

export function headingToMeshYaw(heading: number): number {
  return -heading - Math.PI / 2;
}

function buildFallbackShipGeo(classType: V2ShipClass | 'fighter' | 'transport'): THREE.BufferGeometry {
  if (classType === 'transport') {
    const geo = new THREE.BoxGeometry(0.28, 0.24, 1.0);
    geo.computeVertexNormals();
    return geo;
  }
  const radius = classType === 'flagship' ? 0.15
    : classType === 'carrier' ? 0.20
    : classType === 'fighter' ? 0.22
    : 0.13;
  const geo = new THREE.ConeGeometry(radius, 1.0, 6);
  geo.rotateX(-Math.PI / 2);
  geo.scale(1.0, classType === 'carrier' ? 0.8 : 0.62, 1.0);
  geo.computeVertexNormals();
  return geo;
}

function normalizeGeoToUnitLength(src: THREE.BufferGeometry): THREE.BufferGeometry {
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

function createHoloShipMaterial(opts: {
  baseHex: number;
  rimHex: number;
  coreAlpha: number;
  rimAlpha: number;
  rimPower?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(opts.baseHex) },
      uRimColor: { value: new THREE.Color(opts.rimHex) },
      uLightDir: { value: new THREE.Vector3(0.45, 0.82, 0.35).normalize() },
      uCoreAlpha: { value: opts.coreAlpha },
      uRimAlpha: { value: opts.rimAlpha },
      uRimPower: { value: opts.rimPower ?? 2.1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec4 localPos = vec4(position, 1.0);
        vec3 localNormal = normal;
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
          localNormal = mat3(instanceMatrix) * localNormal;
        #endif
        vec4 worldPos = modelMatrix * localPos;
        vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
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
        float diff = 0.55 + 0.45 * clamp(dot(N, uLightDir) * 0.5 + 0.5, 0.0, 1.0);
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

export class TacticalV2Renderer {
  private container: HTMLElement;
  private engine: TacticalV2Engine;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  public cameraFollow: CameraFollowMode = 'free';
  public trailMode: TrailVisualMode = 'subtle';
  public showTacticalGrid = true;
  public showSupplyVisuals = true;

  private camTarget = new THREE.Vector3(-120, 0, 0);
  private camGoalTarget = new THREE.Vector3(-120, 0, 0);
  private camYaw = -Math.PI * 0.46;
  private camPitch = 0.52;
  private camDist = 1780;
  private camGoalDist = 1780;

  private draggingLeft = false;
  private draggingRight = false;
  private rightDownX = 0;
  private rightDownY = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private raycaster = new THREE.Raycaster();
  private planeY0 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private onGroundRightClick?: (wx: number, wz: number) => void;

  // ── 场景对象 ──
  private buckets: Map<string, InstancedBucket> = new Map();
  private trailLines: THREE.LineSegments;
  private trailPosArr: Float32Array;
  private trailColArr: Float32Array;
  private laserLines: THREE.LineSegments;
  private laserPosArr: Float32Array;
  private laserColArr: Float32Array;
  private supplyBeamLines: THREE.LineSegments;
  private supplyBeamPosArr: Float32Array;
  private gridGroup: THREE.Group;

  // ── 动态环境与后勤场景容器（重开会战时自动重建）──
  private envGroup = new THREE.Group();
  private terrainMeshes: Map<string, THREE.Object3D> = new Map();
  private nodeMeshes: Map<string, { group: THREE.Group; ringMat: THREE.MeshBasicMaterial; coreMat: THREE.MeshBasicMaterial }> = new Map();
  private builtEnvSignature = '';

  // ── 超级要塞 3D 演出器（伊谢尔伦 / 秃鹰之城 / 海尼森女神的首饰 + 杨威利冰块奇策）+ 战舰护盾池 + 跃迁入场 ──
  private iserlohn3D: IserlohnFortress3D | null = null;
  private geiersburg3D: GeiersburgFortressRig | null = null;
  private artemis3D: ArtemisNecklaceRig | null = null;
  private artemisPlanetGroup: THREE.Group | null = null;
  private yangIce3D: YangIcebergAssaultRig | null = null;
  private artemisIceRigTriggered = false;
  private geiersburgCorridor: THREE.Mesh | null = null;
  private fortressEnvCubeRT: THREE.WebGLCubeRenderTarget | null = null;
  private softDotTex: THREE.CanvasTexture | null = null;
  private shipShieldPool: ShipShieldPool3D;
  private warpEntry = new FleetWarpEntry3D();
  private warpBannerPhase: 'opening' | 'exiting' | 'closing' | 'done' = 'done';
  private cameraShakeAmp = 0;

  // ── 战场迷雾：雷达扫描圈池 & 幽灵最后目击标记池 ──
  private sensorRingPool: THREE.Mesh[] = [];
  private ghostMarkerPool: THREE.Group[] = [];

  // ── Y=0 精确光标与悬停准星 ──
  private waypointMarker: THREE.Group;
  private hoverReticle: THREE.Group;
  private hoverLine: THREE.Line;
  private hoverHitPos = new THREE.Vector3();
  private hoverValid = false;

  // ── 3D 战术光环 ──
  private telegraphRing: THREE.Mesh;
  private vulnerableRing: THREE.Mesh;
  private flagshipRings: Map<number, THREE.Mesh> = new Map();
  private convoyRings: Map<number, THREE.Mesh> = new Map();
  private explosionPool: THREE.Mesh[] = [];

  private dummyObj = new THREE.Object3D();
  private disposed = false;

  constructor(
    container: HTMLElement,
    engine: TacticalV2Engine,
    opts?: { onGroundRightClick?: (wx: number, wz: number) => void },
  ) {
    this.container = container;
    this.engine = engine;
    this.onGroundRightClick = opts?.onGroundRightClick;

    // 尊重设置中心中的模型画质档（默认 high 高画质原模，适配 14 代核显/独显；低配机仍可在设置里降为 medium/low）
    try {
      setShipModelDetail(useSettingsStore().getShipModelDetailValue());
    } catch {
      setShipModelDetail('high');
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020612);
    this.scene.fog = new THREE.FogExp2(0x020612, 0.000085);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(46, w / h, 2, 18000);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    // 电影级克制 HDR 选择性泛光管线（收紧阈值 0.85 + 强度 0.42，高能瞬间柔和溢光、绝不刺眼过曝！）
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.56, 0.85);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    const hemi = new THREE.HemisphereLight(0x9bd0ff, 0x16243d, 0.95);
    this.scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xeef6ff, 1.3);
    keyLight.position.set(600, 1200, 450);
    this.scene.add(keyLight);

    this.buildStarfield();
    this.gridGroup = this.buildTacticalGrid();
    this.scene.add(this.gridGroup);
    this.scene.add(this.envGroup);
    this.shipShieldPool = new ShipShieldPool3D(56);
    this.scene.add(this.shipShieldPool.group);
    this.scene.add(this.warpEntry.root);

    this.waypointMarker = this.buildWaypointMarker();
    this.waypointMarker.visible = false;
    this.scene.add(this.waypointMarker);

    this.hoverReticle = this.buildHoverReticle();
    this.hoverReticle.visible = false;
    this.scene.add(this.hoverReticle);

    this.hoverLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24, depthWrite: false }),
    );
    this.hoverLine.visible = false;
    this.scene.add(this.hoverLine);

    this.telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(150, 168, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xef4444, transparent: true, opacity: 0.72,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.telegraphRing.visible = false;
    this.scene.add(this.telegraphRing);

    this.vulnerableRing = new THREE.Mesh(
      new THREE.RingGeometry(158, 174, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8, transparent: true, opacity: 0.72,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.vulnerableRing.visible = false;
    this.scene.add(this.vulnerableRing);

    this.initShipBuckets();

    // ── 航迹线（默认极淡开启，纯净优雅不抢戏）──
    this.trailPosArr = new Float32Array(MAX_TRAIL_SEGMENTS * 2 * 3);
    this.trailColArr = new Float32Array(MAX_TRAIL_SEGMENTS * 2 * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPosArr, 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailColArr, 3));
    this.trailLines = new THREE.LineSegments(
      trailGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.18,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.trailLines.frustumCulled = false;
    this.scene.add(this.trailLines);

    // ── 激光与机炮 ──
    this.laserPosArr = new Float32Array(MAX_LASER_SEGMENTS * 2 * 3);
    this.laserColArr = new Float32Array(MAX_LASER_SEGMENTS * 2 * 3);
    const laserGeo = new THREE.BufferGeometry();
    laserGeo.setAttribute('position', new THREE.BufferAttribute(this.laserPosArr, 3));
    laserGeo.setAttribute('color', new THREE.BufferAttribute(this.laserColArr, 3));
    this.laserLines = new THREE.LineSegments(
      laserGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.92,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.laserLines.frustumCulled = false;
    this.scene.add(this.laserLines);

    // ── 运输船橙色对接补给光束 ──
    this.supplyBeamPosArr = new Float32Array(24 * 2 * 3);
    const supGeo = new THREE.BufferGeometry();
    supGeo.setAttribute('position', new THREE.BufferAttribute(this.supplyBeamPosArr, 3));
    this.supplyBeamLines = new THREE.LineSegments(
      supGeo,
      new THREE.LineBasicMaterial({
        color: 0xfb923c, transparent: true, opacity: 0.72,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.supplyBeamLines.frustumCulled = false;
    this.scene.add(this.supplyBeamLines);

    // ── 爆炸与粒子冲击波池（体积径向衰减等离子闪爆 Shader，边缘严格衰减至 0.000，彻底告别难看的实心圆球！）──
    const expGeo = new THREE.SphereGeometry(1, 18, 14);
    for (let i = 0; i < 72; i++) {
      const expMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(0xffb347) },
          uProgress: { value: 0 },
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
          precision mediump float;
          uniform vec3 uColor;
          uniform float uProgress;
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
            // 边缘严格归零的体积等离子火球 + 外缘瞬时激波薄晕
            float edgeZero = smoothstep(0.02, 0.42, ndv);
            float core = pow(ndv, 3.4) * (1.0 - uProgress * 0.55);
            float halo = pow(ndv, 1.45) * edgeZero * 0.42;
            float fade = pow(max(0.0, 1.0 - uProgress), 1.45);
            vec3 col = mix(uColor, vec3(1.0, 0.97, 0.88), clamp(core * 1.15, 0.0, 1.0));
            float alpha = clamp((core * 1.25 + halo) * fade * edgeZero, 0.0, 1.0);
            if (alpha <= 0.004) discard;
            gl_FragColor = vec4(col * alpha * 1.35, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const m = new THREE.Mesh(expGeo, expMat);
      m.visible = false;
      this.scene.add(m);
      this.explosionPool.push(m);
    }

    // ── 战争迷雾：己方侦察雷达扫描圈池（最多 16 个极淡光环）──
    const unitRingGeo = new THREE.RingGeometry(0.992, 1.0, 72).rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const rm = new THREE.Mesh(
        unitRingGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8, transparent: true, opacity: 0.085,
          side: THREE.DoubleSide, depthWrite: false,
        }),
      );
      rm.visible = false;
      this.scene.add(rm);
      this.sensorRingPool.push(rm);
    }

    // ── 战争迷雾：幽灵最后目击接触环池 ──
    for (let i = 0; i < 8; i++) {
      const gg = new THREE.Group();
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(58, 65, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
      );
      const cross = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-42, 0, 0), new THREE.Vector3(42, 0, 0),
          new THREE.Vector3(0, 0, -42), new THREE.Vector3(0, 0, 42),
        ]),
        new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      gg.add(outer, cross);
      gg.visible = false;
      this.scene.add(gg);
      this.ghostMarkerPool.push(gg);
    }

    this.rebuildEnvironmentObjects();
    this.bindInputEvents();
    this.updateCameraTransform(1);
  }

  /** 根据 engine.terrainZones、planets、fortress 和 engine.logistics.nodes 构建丰富的立体宇宙空域与超级要塞 */
  private rebuildEnvironmentObjects(): void {
    const sig = `${this.engine.mapId}:${this.engine.mapInfo?.seed ?? 0}:${this.engine.fortress?.id ?? 'none'}||`
      + this.engine.terrainZones.map((z) => `${z.id}:${Math.round(z.x)},${Math.round(z.z)}`).join('|')
      + '||' + this.engine.logistics.nodes.map((n) => `${n.id}:${Math.round(n.x)}`).join('|');
    if (sig === this.builtEnvSignature) return;
    this.builtEnvSignature = sig;

    while (this.envGroup.children.length > 0) {
      this.envGroup.remove(this.envGroup.children[0]);
    }
    this.terrainMeshes.clear();
    this.nodeMeshes.clear();
    if (this.iserlohn3D) {
      this.iserlohn3D.dispose();
      this.iserlohn3D = null;
    }
    if (this.geiersburg3D) {
      this.geiersburg3D.dispose();
      this.geiersburg3D = null;
    }
    if (this.artemis3D) {
      this.artemis3D.dispose();
      this.artemis3D = null;
    }
    if (this.yangIce3D) {
      this.yangIce3D.dispose();
      this.yangIce3D = null;
    }
    this.artemisIceRigTriggered = false;
    if (this.artemisPlanetGroup) {
      this.artemisPlanetGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.artemisPlanetGroup = null;
    }
    if (this.geiersburgCorridor) {
      this.geiersburgCorridor.geometry.dispose();
      (this.geiersburgCorridor.material as THREE.Material).dispose();
      this.geiersburgCorridor = null;
    }

    // 0.5 特殊要塞巨构：伊谢尔伦要塞 / 秃鹰之城 / 海尼森·女神的首饰（12 颗 Blender 迎击卫星阵 + 杨威利推进冰块奇策）
    if (this.engine.fortress) {
      if (this.engine.fortress.kind === 'geiersburg') {
        const { envCubeTex, dotTex } = this.ensureFortressEnvAssets();
        this.geiersburg3D = new GeiersburgFortressRig({
          fortRadius: this.engine.fortress.radius,
          envCubeTex,
          dotTex,
        });
        this.envGroup.add(this.geiersburg3D.root);

        // 战术红廊预警带（蓄力与开火期在 Y=0 战术面清晰标示 740MW 超X光炮致命射界！）
        const corrGeo = new THREE.PlaneGeometry(this.engine.fortress.beamRange, this.engine.fortress.beamHalfWidth * 2);
        corrGeo.rotateX(-Math.PI / 2);
        corrGeo.translate(this.engine.fortress.beamRange * 0.5 + this.engine.fortress.radius * 0.85, 0, 0);
        this.geiersburgCorridor = new THREE.Mesh(
          corrGeo,
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        this.geiersburgCorridor.visible = false;
        this.envGroup.add(this.geiersburgCorridor);
      } else if (this.engine.fortress.kind === 'artemis_necklace') {
        const { dotTex } = this.ensureFortressEnvAssets();
        const fort = this.engine.fortress;
        const pRadius = fort.radius * 0.68;

        // 海尼森蔚蓝海岸首都星 + BackSide 光学衰减大气层（晨昏线黄金侧光 + 夜面都会灯海，严禁 FrontSide 塑料透明罩！）
        const pGroup = new THREE.Group();
        pGroup.position.set(fort.x, fort.y, fort.z);
        const sunDir = new THREE.Vector3(-0.86, 0.24, -0.45).normalize();
        const surfMat = new THREE.ShaderMaterial({
          uniforms: {
            uSunDir: { value: sunDir.clone() },
          },
          vertexShader: /* glsl */ `
            varying vec3 vNormalW;
            varying vec3 vObjPos;
            void main() {
              vObjPos = normalize(position);
              vNormalW = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uSunDir;
            varying vec3 vNormalW;
            varying vec3 vObjPos;
            float hash(vec3 p) {
              p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
              p *= 17.0;
              return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
            }
            float noise3(vec3 x) {
              vec3 i = floor(x);
              vec3 f = fract(x);
              f = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                    mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                    mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
                f.z
              );
            }
            float fbm(vec3 p) {
              float v = 0.0; float a = 0.5;
              for (int i = 0; i < 4; i++) { v += a * noise3(p); p *= 2.05; a *= 0.5; }
              return v;
            }
            void main() {
              vec3 N = normalize(vNormalW);
              float ndl = dot(N, normalize(uSunDir));
              float day = smoothstep(-0.14, 0.36, ndl);
              float elev = fbm(vObjPos * 4.4);
              float land = smoothstep(0.49, 0.55, elev);
              vec3 ocean = mix(vec3(0.015, 0.075, 0.22), vec3(0.05, 0.26, 0.56), smoothstep(0.26, 0.49, elev));
              vec3 continent = mix(vec3(0.08, 0.24, 0.19), vec3(0.38, 0.44, 0.36), smoothstep(0.55, 0.80, elev));
              vec3 baseCol = mix(ocean, continent, land);
              float polar = smoothstep(0.78, 0.92, abs(vObjPos.y));
              baseCol = mix(baseCol, vec3(0.78, 0.88, 0.96), polar * 0.65);
              float clouds = smoothstep(0.58, 0.80, fbm(vObjPos * 6.8 + vec3(1.7, 0.4, -0.9)));
              baseCol = mix(baseCol, vec3(0.86, 0.92, 0.98), clouds * 0.34);
              vec3 lit = baseCol * (0.045 + 0.88 * day);
              // 晨昏线散射橙金辉光
              float termBand = exp(-pow((ndl + 0.02) * 6.0, 2.0));
              lit += vec3(0.18, 0.42, 0.72) * termBand * 0.22;
              // 夜面海尼森蔚蓝+暖金首都都会灯海
              float nightMask = smoothstep(0.12, -0.22, ndl) * land * (1.0 - polar);
              float cityCluster = smoothstep(0.46, 0.68, noise3(vObjPos * 22.0)) * smoothstep(0.52, 0.78, noise3(vObjPos * 64.0));
              vec3 cityGlow = mix(vec3(0.28, 0.84, 1.0), vec3(1.0, 0.86, 0.48), 0.46) * cityCluster * nightMask * 2.1;
              gl_FragColor = vec4(lit + cityGlow, 1.0);
            }
          `,
        });
        const pMesh = new THREE.Mesh(new THREE.SphereGeometry(pRadius, 48, 36), surfMat);
        pGroup.add(pMesh);

        const atmoMat = new THREE.ShaderMaterial({
          uniforms: {
            uSunDir: { value: sunDir.clone() },
            uCenter: { value: new THREE.Vector3(fort.x, fort.y, fort.z) },
            uInnerR: { value: pRadius },
            uOuterR: { value: pRadius * 1.15 },
          },
          vertexShader: /* glsl */ `
            varying vec3 vWorldPos;
            varying vec3 vNormalW;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              vNormalW = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uSunDir;
            uniform vec3 uCenter;
            uniform float uInnerR;
            uniform float uOuterR;
            varying vec3 vWorldPos;
            varying vec3 vNormalW;
            void main() {
              vec3 V = normalize(vWorldPos - cameraPosition);
              vec3 oc = cameraPosition - uCenter;
              float b = dot(oc, V);
              vec3 closest = cameraPosition + V * max(0.0, -b);
              float h = clamp((length(closest - uCenter) - uInnerR) / max(1.0, uOuterR - uInnerR), 0.0, 1.0);
              float falloff = exp(-h * 5.4) * smoothstep(1.0, 0.72, h);
              float sunSide = smoothstep(-0.22, 0.48, dot(normalize(vNormalW), normalize(uSunDir)));
              float alpha = falloff * sunSide * 0.72;
              gl_FragColor = vec4(vec3(0.26, 0.68, 1.0) * alpha, alpha);
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(pRadius * 1.15, 40, 28), atmoMat);
        pGroup.add(atmoMesh);

        // 为 12 颗金属迎击卫星与宇宙冰岩补足高质感冷白主光与青蓝轮廓光
        const artKey = new THREE.PointLight(0xeef6ff, 2.8, 1400, 1.2);
        artKey.position.set(-340, 210, 220);
        pGroup.add(artKey);
        const artRim = new THREE.PointLight(0x60a5fa, 1.6, 1200, 1.4);
        artRim.position.set(280, -140, -260);
        pGroup.add(artRim);

        this.artemisPlanetGroup = pGroup;
        this.envGroup.add(pGroup);

        // 12 颗 Blender 精雕女神的首饰迎击卫星阵（赤道珍珠项链环，清晰环绕海尼森！）
        this.artemis3D = new ArtemisNecklaceRig({
          planetRadius: fort.radius * 0.88,
          renderer: this.renderer,
          dotTex,
          crownPhi: Math.PI * 0.47,
          satScaleMul: 2.15,
        });
        this.artemis3D.root.position.set(fort.x, fort.y, fort.z);
        this.artemis3D.setIncomingFaction(this.engine.playerFaction);
        this.envGroup.add(this.artemis3D.root);

        // 杨威利推进冰块奇策 3D 演出器（按需点火释放 12 块真实 Blender 冰岩导弹！）
        this.yangIce3D = new YangIcebergAssaultRig();
        this.envGroup.add(this.yangIce3D.root);

        const corrGeo = new THREE.PlaneGeometry(fort.beamRange, fort.beamHalfWidth * 2);
        corrGeo.rotateX(-Math.PI / 2);
        corrGeo.translate(fort.beamRange * 0.5 + fort.radius * 0.85, 0, 0);
        this.geiersburgCorridor = new THREE.Mesh(
          corrGeo,
          new THREE.MeshBasicMaterial({
            color: 0xf43f5e,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        this.geiersburgCorridor.visible = false;
        this.envGroup.add(this.geiersburgCorridor);
      } else {
        this.iserlohn3D = new IserlohnFortress3D(this.engine.fortress);
        this.envGroup.add(this.iserlohn3D.root);
      }
    }

    // 1. 渲染 5 类立体 3D 宇宙空域地形
    for (const z of this.engine.terrainZones) {
      const g = new THREE.Group();
      g.position.set(z.x, z.y, z.z);

      if (z.kind === 'nebula') {
        // 柔和蓝紫多层半透明星云云团（绝不过曝）
        const cloudMat = new THREE.MeshBasicMaterial({
          color: 0x6366f1, transparent: true, opacity: 0.085, depthWrite: false,
        });
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2;
          const r = z.radius * (0.48 + (k % 2) * 0.18);
          const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), cloudMat);
          puff.scale.set(1.25, 0.45, 1.1);
          puff.position.set(Math.cos(ang) * z.radius * 0.32, (k - 2) * 18, Math.sin(ang) * z.radius * 0.32);
          g.add(puff);
        }
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(z.radius - 2, z.radius + 2, 64).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }),
        );
        g.add(rim);
      } else if (z.kind === 'zephyr') {
        // 杰夫粒子云：闪烁琥珀/橙紫微粒云团 + 高危提示圈
        const pCount = 160;
        const pos = new Float32Array(pCount * 3);
        for (let i = 0; i < pCount; i++) {
          const a = Math.random() * Math.PI * 2;
          const rr = Math.sqrt(Math.random()) * z.radius * 0.92;
          pos[i * 3] = Math.cos(a) * rr;
          pos[i * 3 + 1] = (Math.random() - 0.5) * 90;
          pos[i * 3 + 2] = Math.sin(a) * rr;
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({
          color: 0xfb923c, size: 7.5, transparent: true, opacity: 0.72,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        const core = new THREE.Mesh(
          new THREE.SphereGeometry(z.radius * 0.78, 16, 12),
          new THREE.MeshBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.08, depthWrite: false }),
        );
        core.scale.set(1, 0.42, 1);
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(z.radius - 2, z.radius + 2, 48).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
        );
        g.add(pts, core, rim);
      } else if (z.kind === 'minefield') {
        // 磁感机雷阵：暗红警示圈 + 26 颗悬浮旋转八面体浮雷
        const mineGeo = new THREE.OctahedronGeometry(4.2, 0);
        const mineMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.75 });
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.4;
          const rr = (0.2 + ((i * 37) % 75) / 100) * z.radius;
          const m = new THREE.Mesh(mineGeo, mineMat);
          m.position.set(Math.cos(a) * rr, ((i % 5) - 2) * 20, Math.sin(a) * rr);
          g.add(m);
        }
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(z.radius - 2, z.radius + 2, 40).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
        );
        g.add(rim);
      } else if (z.kind === 'asteroid') {
        // 小行星带：24 块半透明岩体群（冷灰蓝棱面）
        const rockGeo = new THREE.DodecahedronGeometry(1, 0);
        const rockMat = new THREE.MeshPhongMaterial({
          color: 0x475569, emissive: 0x1e293b, transparent: true, opacity: 0.72, flatShading: true,
        });
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2 + (i % 4) * 0.25;
          const rr = (0.18 + ((i * 29) % 78) / 100) * z.radius;
          const rMesh = new THREE.Mesh(rockGeo, rockMat);
          const sc = 7 + (i % 5) * 3.8;
          rMesh.scale.set(sc * 1.2, sc * 0.75, sc);
          rMesh.rotation.set(i * 0.7, i * 1.1, i * 0.4);
          rMesh.position.set(Math.cos(a) * rr, ((i % 7) - 3) * 18, Math.sin(a) * rr);
          g.add(rMesh);
        }
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(z.radius - 1.5, z.radius + 1.5, 48).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
        );
        g.add(rim);
      } else if (z.kind === 'gravity') {
        // 引力异常点：旋转蓝白同心漩涡环
        for (let rIdx = 1; rIdx <= 3; rIdx++) {
          const rr = (z.radius * rIdx) / 3;
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(rr - 2, rr + 1.5, 48).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({
              color: 0x38bdf8, transparent: true, opacity: 0.36 - rIdx * 0.08,
              side: THREE.DoubleSide, depthWrite: false,
            }),
          );
          g.add(ring);
        }
      }

      this.envGroup.add(g);
      this.terrainMeshes.set(z.id, g);
    }

    // 2. 渲染东西补给基地 & 中线 3 座可争夺通信/补给中继站
    for (const node of this.engine.logistics.nodes) {
      const g = new THREE.Group();
      g.position.set(node.x, node.y, node.z);

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0x94a3b8, transparent: true, opacity: 0.78, wireframe: true,
      });
      const tower = new THREE.Mesh(
        node.kind === 'base' ? new THREE.OctahedronGeometry(34, 1) : new THREE.OctahedronGeometry(18, 0),
        coreMat,
      );
      g.add(tower);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x94a3b8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false,
      });
      const rangeRing = new THREE.Mesh(
        new THREE.RingGeometry(node.radius - 2.5, node.radius + 2.5, 72).rotateX(-Math.PI / 2),
        ringMat,
      );
      g.add(rangeRing);

      this.envGroup.add(g);
      this.nodeMeshes.set(node.id, { group: g, ringMat, coreMat });
    }
  }

  private buildStarfield(): void {
    const count = 3600;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 3200 + Math.random() * 6400;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const tint = Math.random();
      if (tint < 0.3) { col[i * 3] = 0.72; col[i * 3 + 1] = 0.86; col[i * 3 + 2] = 1.0; }
      else if (tint < 0.45) { col[i * 3] = 1.0; col[i * 3 + 1] = 0.92; col[i * 3 + 2] = 0.78; }
      else { col[i * 3] = 0.85; col[i * 3 + 1] = 0.90; col[i * 3 + 2] = 0.98; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.scene.add(new THREE.Points(geo, new THREE.PointsMaterial({
      size: 6.5, vertexColors: true, transparent: true, opacity: 0.65, sizeAttenuation: true,
    })));
  }

  private buildTacticalGrid(): THREE.Group {
    const g = new THREE.Group();
    const floorGrid = new THREE.GridHelper(5600, 42, 0x163052, 0x0b182b);
    floorGrid.position.y = GRID_FLOOR_Y;
    const mats = Array.isArray(floorGrid.material) ? floorGrid.material : [floorGrid.material];
    mats.forEach((m) => { (m as THREE.Material).transparent = true; (m as THREE.Material).opacity = 0.22; });
    g.add(floorGrid);

    for (const radius of [500, 1000, 1650]) {
      const ringGeo = new THREE.RingGeometry(radius - 1.2, radius + 1.2, 96);
      ringGeo.rotateX(-Math.PI / 2);
      g.add(new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color: 0x1e3a5f, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false,
      })));
    }
    return g;
  }

  private buildWaypointMarker(): THREE.Group {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(20, 25, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(6, 10, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
    );
    const stem = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, GRID_FLOOR_Y, 0)]),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    g.add(outer, inner, stem);
    return g;
  }

  private buildHoverReticle(): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(12, 15, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    const cross = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-22, 0, 0), new THREE.Vector3(-8, 0, 0),
        new THREE.Vector3(8, 0, 0), new THREE.Vector3(22, 0, 0),
        new THREE.Vector3(0, 0, -22), new THREE.Vector3(0, 0, -8),
        new THREE.Vector3(0, 0, 8), new THREE.Vector3(0, 0, 22),
      ]),
      new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    const drop = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, GRID_FLOOR_Y, 0)]),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    g.add(ring, cross, drop);
    return g;
  }

  private initShipBuckets(): void {
    const specs: Array<{
      faction: V2Faction;
      cls: V2ShipClass | 'fighter' | 'transport';
      baseHex: number;
      rimHex: number;
      coreAlpha: number;
      rimAlpha: number;
      files: string[];
    }> = [
      // === 银河帝国军（统一冷香槟金全息半透明）===
      { faction: 'empire', cls: 'flagship',   baseHex: 0xd9a036, rimHex: 0xfef08a, coreAlpha: 0.36, rimAlpha: 0.90, files: ['hd_imp_flag_3.glb', 'hd_imp_flag_4.glb', 'empire_battleship.glb'] },
      { faction: 'empire', cls: 'battleship', baseHex: 0xc28b2c, rimHex: 0xfde047, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_imp_standard_battle.glb', 'empire_battleship.glb'] },
      { faction: 'empire', cls: 'carrier',    baseHex: 0xc28b2c, rimHex: 0xfde047, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_imp_carrier.glb', 'empire_carrier.glb'] },
      { faction: 'empire', cls: 'cruiser',    baseHex: 0xc28b2c, rimHex: 0xfde047, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_imp_cruiser.glb', 'empire_cruiser.glb'] },
      { faction: 'empire', cls: 'destroyer',  baseHex: 0xc28b2c, rimHex: 0xfde047, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_imp_destroyer.glb', 'empire_destroyer.glb'] },
      { faction: 'empire', cls: 'scout',      baseHex: 0xd49c34, rimHex: 0xfef08a, coreAlpha: 0.32, rimAlpha: 0.85, files: ['hd_imp_destroyer.glb', 'empire_destroyer.glb'] },
      { faction: 'empire', cls: 'fighter',    baseHex: 0xdba63a, rimHex: 0xfef08a, coreAlpha: 0.48, rimAlpha: 0.88, files: ['hd_imp_valkyrie.glb', 'empire_fighter.glb'] },
      { faction: 'empire', cls: 'transport',  baseHex: 0xea580c, rimHex: 0xfdba74, coreAlpha: 0.38, rimAlpha: 0.88, files: ['hd_imp_transport.glb', 'empire_supply.glb'] },

      // === 自由行星同盟军（统一电光青蓝全息半透明）===
      { faction: 'alliance', cls: 'flagship',   baseHex: 0x0ea5e9, rimHex: 0xbae6fd, coreAlpha: 0.36, rimAlpha: 0.90, files: ['hd_fpa_flagship2.glb', 'hd_fpa_battle_2.glb', 'alliance_battleship.glb'] },
      { faction: 'alliance', cls: 'battleship', baseHex: 0x0284c7, rimHex: 0x7dd3fc, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_fpa_battle_2.glb', 'alliance_battleship.glb'] },
      { faction: 'alliance', cls: 'carrier',    baseHex: 0x0284c7, rimHex: 0x7dd3fc, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_fpa_carrier.glb', 'alliance_carrier.glb'] },
      { faction: 'alliance', cls: 'cruiser',    baseHex: 0x0284c7, rimHex: 0x7dd3fc, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_fpa_cruiser.glb', 'alliance_cruiser.glb'] },
      { faction: 'alliance', cls: 'destroyer',  baseHex: 0x0284c7, rimHex: 0x7dd3fc, coreAlpha: 0.28, rimAlpha: 0.82, files: ['hd_fpa_destroyer.glb', 'alliance_destroyer.glb'] },
      { faction: 'alliance', cls: 'scout',      baseHex: 0x0ea5e9, rimHex: 0xbae6fd, coreAlpha: 0.32, rimAlpha: 0.85, files: ['hd_fpa_destroyer.glb', 'alliance_destroyer.glb'] },
      { faction: 'alliance', cls: 'fighter',    baseHex: 0x22d3ee, rimHex: 0xa5f3fc, coreAlpha: 0.48, rimAlpha: 0.88, files: ['hd_fpa_spartinian.glb', 'alliance_fighter.glb'] },
      { faction: 'alliance', cls: 'transport',  baseHex: 0xf97316, rimHex: 0xfed7aa, coreAlpha: 0.38, rimAlpha: 0.88, files: ['hd_fpa_cargo.glb', 'alliance_supply.glb'] },
    ];

    for (const s of specs) {
      const key = `${s.faction}:${s.cls}`;
      const fallbackGeo = buildFallbackShipGeo(s.cls);
      const holoMat = createHoloShipMaterial({
        baseHex: s.baseHex,
        rimHex: s.rimHex,
        coreAlpha: s.coreAlpha,
        rimAlpha: s.rimAlpha,
        rimPower: s.cls === 'flagship' ? 1.85 : 2.1,
      });

      const maxN = s.cls === 'flagship' ? 8 : (s.cls === 'scout' || s.cls === 'transport' ? 16 : MAX_INSTANCES_PER_BUCKET);
      const mesh = new THREE.InstancedMesh(fallbackGeo, holoMat, maxN);
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.scene.add(mesh);

      const reg = acquireShipModelByFiles(s.files);
      this.buckets.set(key, {
        key, faction: s.faction, classType: s.cls, mesh, reg, loadedVersion: -1, maxInstances: maxN,
      });
    }
  }

  /** 动态按提督专属旗舰名称或显式 GLB 文件按需创建并缓存专属旗舰 InstancedMesh 桶（含银英全旗舰 + 企业号/歼星舰/大和号等跨次元收藏舰！） */
  private ensureExclusiveFlagshipBucket(faction: V2Faction, flagshipName?: string, flagshipModelFile?: string): string {
    const resolved = resolveFlagshipModelFiles(flagshipName || '', faction, flagshipModelFile);
    if (resolved.modelKey === 'default_empire' || resolved.modelKey === 'default_alliance') {
      return `${faction}:flagship`;
    }
    const key = `${faction}:flagship:${resolved.modelKey}`;
    if (this.buckets.has(key)) return key;

    const fallbackGeo = buildFallbackShipGeo('flagship');
    const isEmp = faction === 'empire';
    const holoMat = createHoloShipMaterial({
      baseHex: isEmp ? 0xd9a036 : 0x0ea5e9,
      rimHex: isEmp ? 0xfef08a : 0xbae6fd,
      coreAlpha: 0.36,
      rimAlpha: 0.90,
      rimPower: 1.85,
    });
    const mesh = new THREE.InstancedMesh(fallbackGeo, holoMat, 4);
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    const reg = acquireShipModelByFiles(resolved.files);
    this.buckets.set(key, {
      key, faction, classType: 'flagship', mesh, reg, loadedVersion: -1, maxInstances: 4,
    });
    return key;
  }

  private syncLoadedModels(): void {
    for (const b of this.buckets.values()) {
      if (!b.reg || b.reg.status !== 'ready' || !b.reg.geo) continue;
      if (b.loadedVersion === b.reg.version) continue;
      const geo = normalizeGeoToUnitLength(b.reg.geo);
      b.mesh.geometry.dispose();
      b.mesh.geometry = geo;
      b.loadedVersion = b.reg.version;
    }
  }

  public panToWorld(wx: number, wz: number): void {
    this.cameraFollow = 'free';
    this.camGoalTarget.set(wx, 0, wz);
  }

  /** 启动超空间传送门 / 量子空间折跃入场演出（同步势力配色方案） */
  public startWarpEntry(style: WarpEntryStyle = 'door', schemeKey: FactionSchemeKey = 'default'): void {
    this.rebuildEnvironmentObjects();
    this.warpEntry.start(this.engine, style, schemeKey);
    if (!this.warpEntry.active) {
      this.warpBannerPhase = 'done';
      this.focusPreset('overview');
      return;
    }
    this.warpBannerPhase = 'opening';
    const initRes = this.warpEntry.update(0.001, this.camera);
    if (initRes.camTarget && initRes.camDist !== undefined && initRes.camYaw !== undefined && initRes.camPitch !== undefined) {
      this.cameraFollow = 'free';
      this.camTarget.copy(initRes.camTarget);
      this.camGoalTarget.copy(initRes.camTarget);
      this.camDist = initRes.camDist;
      this.camGoalDist = initRes.camDist;
      this.camYaw = initRes.camYaw;
      this.camPitch = initRes.camPitch;
      this.updateCameraTransform(1);
    }
  }

  /** 随时跳过跃迁入场动画并归位至战场全景 */
  public skipWarpEntry(): void {
    if (!this.warpEntry.active) return;
    this.warpEntry.skip();
    this.warpBannerPhase = 'done';
    this.focusPreset('overview');
  }

  public isWarpEntryActive(): boolean {
    return this.warpEntry.active;
  }

  public getWarpEntryStatus(): { active: boolean; progress: number; phase: 'opening' | 'exiting' | 'closing' | 'done' } {
    return {
      active: this.warpEntry.active,
      progress: Math.min(1, this.warpEntry.elapsedSec / Math.max(0.1, this.warpEntry.durationSec)),
      phase: this.warpBannerPhase,
    };
  }

  public focusPreset(preset: 'overview' | 'player' | 'closeup' | 'scout' | 'fighter' | 'fortress'): void {
    const pf = this.engine.getPlayerFleet();
    if (preset === 'overview') {
      this.cameraFollow = 'free';
      this.camGoalTarget.set(this.engine.fortress ? 120 : 0, 0, 0);
      this.camGoalDist = this.engine.fortress ? 2350 : (this.engine.matchup === '1v1' ? 1550 : 2100);
      this.camPitch = 0.50;
    } else if (preset === 'fortress' && this.engine.fortress) {
      this.cameraFollow = 'fortress';
      this.camGoalTarget.set(this.engine.fortress.x - 165, 0, this.engine.fortress.z);
      this.camGoalDist = 880;
      this.camYaw = Math.PI * 0.76;
      this.camPitch = 0.24;
    } else if (preset === 'player' && pf) {
      this.cameraFollow = 'flagship';
      const c = this.engine.computeFleetCentroid(pf);
      this.camGoalTarget.set(c.x, 0, c.z);
      this.camGoalDist = 660;
      this.camPitch = 0.38;
    } else if (preset === 'closeup' && pf) {
      this.cameraFollow = 'flagship';
      const flag = pf.ships.find((s) => s.isFlagship && s.alive) ?? pf.ships[0];
      if (flag) this.camGoalTarget.set(flag.x, flag.y, flag.z);
      this.camGoalDist = 165;
      this.camPitch = 0.22;
    } else if (preset === 'scout') {
      this.cameraFollow = 'scout';
      this.camGoalDist = 155;
      this.camPitch = 0.32;
    } else if (preset === 'fighter') {
      this.cameraFollow = 'fighter';
      this.camGoalDist = 95;
      this.camPitch = 0.24;
    }
  }

  public render(dtSec: number): void {
    if (this.disposed) return;
    this.syncLoadedModels();
    this.rebuildEnvironmentObjects();
    this.gridGroup.visible = this.showTacticalGrid;

    // 0. 动态地形动画与中继站归属着色
    for (const z of this.engine.terrainZones) {
      const obj = this.terrainMeshes.get(z.id);
      if (!obj) continue;
      if (z.kind === 'zephyr') {
        obj.visible = !z.detonated;
        obj.rotation.y += dtSec * 0.08;
      } else if (z.kind === 'gravity') {
        obj.rotation.y += dtSec * 0.45;
      } else if (z.kind === 'asteroid' || z.kind === 'minefield') {
        obj.rotation.y += dtSec * 0.05;
      }
    }
    for (const node of this.engine.logistics.nodes) {
      const rec = this.nodeMeshes.get(node.id);
      if (!rec) continue;
      rec.group.visible = this.showSupplyVisuals || node.kind === 'base';
      rec.group.rotation.y += dtSec * 0.35;
      const colHex = node.ownerTeam === 1 ? 0xfbbf24 : (node.ownerTeam === 2 ? 0x38bdf8 : 0x94a3b8);
      rec.coreMat.color.setHex(colHex);
      rec.ringMat.color.setHex(colHex);
      rec.ringMat.opacity = this.showSupplyVisuals ? (node.ownerTeam === 0 ? 0.12 : 0.22) : 0.0;
    }

    // 0.5 更新超级要塞电影级 3D 演出（伊谢尔伦液态金属波纹+雷神之锤 / 秃鹰之城液态波纹+装甲护盾+秃鹰之钩）
    const fort = this.engine.fortress;
    if (fort && this.iserlohn3D) {
      const enemyNearby = this.engine.fleets.some((fl) => {
        if (fl.team === fort.team || !fl.ships.some((s) => s.alive)) return false;
        const c = this.engine.computeFleetCentroid(fl);
        return Math.hypot(c.x - fort.x, c.z - fort.z) <= 950;
      });
      const fortShake = this.iserlohn3D.update(fort, this.engine.elapsedSec, dtSec, enemyNearby, this.camera);
      this.cameraShakeAmp = Math.max(this.cameraShakeAmp, fortShake);
    } else if (fort && this.geiersburg3D) {
      const fortShake = this.geiersburg3D.updateFromTacticalFortress(fort, this.engine.elapsedSec, dtSec, this.camera);
      this.cameraShakeAmp = Math.max(this.cameraShakeAmp, fortShake);
      if (this.geiersburgCorridor) {
        const showCorr = !fort.destroyed && (fort.phase === 'telegraph' || fort.phase === 'firing');
        this.geiersburgCorridor.visible = showCorr;
        if (showCorr) {
          this.geiersburgCorridor.position.set(fort.x, -4, fort.z);
          this.geiersburgCorridor.rotation.y = -fort.aimHeading;
          const mat = this.geiersburgCorridor.material as THREE.MeshBasicMaterial;
          if (fort.phase === 'firing') {
            mat.color.setHex(0xbae6fd);
            mat.opacity = 0.28 + 0.10 * Math.sin(this.engine.elapsedSec * 24);
          } else {
            mat.color.setHex(0xef4444);
            mat.opacity = 0.16 + 0.12 * Math.sin(this.engine.elapsedSec * 8);
          }
        }
      }
    } else if (fort && this.artemis3D) {
      if (this.artemisPlanetGroup) {
        this.artemisPlanetGroup.rotation.y += dtSec * 0.025;
      }
      if (fort.iceAssaultTriggered && this.yangIce3D && !this.artemisIceRigTriggered) {
        this.artemisIceRigTriggered = true;
        this.yangIce3D.trigger({
          planetCenter: new THREE.Vector3(fort.x, fort.y, fort.z),
          satPositions: this.artemis3D.getAllSatelliteWorldPositions(),
        });
      }
      const artStatus = this.artemis3D.update(this.engine.elapsedSec, dtSec);
      if (!fort.destroyed && !fort.iceAssaultTriggered && (fort.phase === 'telegraph' || fort.phase === 'firing') && !artStatus.active) {
        this.artemis3D.triggerDrill();
      }
      if (this.yangIce3D && this.yangIce3D.isActive()) {
        const ys = this.yangIce3D.update(this.engine.elapsedSec, dtSec, this.artemis3D.getAllSatelliteWorldPositions());
        this.artemis3D.applyExternalAssaultState({
          active: true,
          satTargets: ys.satTargets,
          satDestroyed: ys.satDestroyed,
          counterFireIntensity: ys.satCounterFireIntensity,
          elapsedSec: this.engine.elapsedSec,
          dtSec,
        });
        if (ys.shake > 0) this.cameraShakeAmp = Math.max(this.cameraShakeAmp, ys.shake * 14);
      }
      if (this.geiersburgCorridor) {
        const showCorr = !fort.destroyed && (fort.phase === 'telegraph' || fort.phase === 'firing');
        this.geiersburgCorridor.visible = showCorr;
        if (showCorr) {
          this.geiersburgCorridor.position.set(fort.x, -4, fort.z);
          this.geiersburgCorridor.rotation.y = -fort.aimHeading;
          const mat = this.geiersburgCorridor.material as THREE.MeshBasicMaterial;
          if (fort.phase === 'firing') {
            mat.color.setHex(0x67e8f9);
            mat.opacity = 0.28 + 0.10 * Math.sin(this.engine.elapsedSec * 24);
          } else {
            mat.color.setHex(0xf43f5e);
            mat.opacity = 0.16 + 0.12 * Math.sin(this.engine.elapsedSec * 8);
          }
        }
      }
    }
    this.cameraShakeAmp = Math.max(0, this.cameraShakeAmp - dtSec * 18);

    // 0.2 若处于电影级超空间跃迁入场期，推进传送门/拉伸制动与运镜
    const warpActive = this.warpEntry.active;
    if (warpActive) {
      const wr = this.warpEntry.update(dtSec, this.camera);
      this.warpBannerPhase = wr.bannerPhase;
      if (wr.camTarget && wr.camDist !== undefined && wr.camYaw !== undefined && wr.camPitch !== undefined) {
        this.cameraFollow = 'free';
        this.camGoalTarget.copy(wr.camTarget);
        this.camTarget.lerp(wr.camTarget, Math.min(1, dtSec * 8));
        this.camGoalDist = wr.camDist;
        this.camDist += (wr.camDist - this.camDist) * Math.min(1, dtSec * 8);
        this.camYaw = wr.camYaw;
        this.camPitch = wr.camPitch;
      }
      if (wr.finishedNow) {
        this.focusPreset('overview');
      }
    }

    // 1. 收集所有存活战舰、侦察舰与 AUX 运输船（严格受战场迷雾可见性过滤！）
    const fow = this.engine.fogOfWar;
    const fowOn = fow.enabled;
    const bucketLists = new Map<string, V2Ship[]>();
    for (const k of this.buckets.keys()) bucketLists.set(k, []);
    const allAlive: V2Ship[] = [];

    for (const fleet of this.engine.fleets) {
      const visibleFleet = !fowOn || fleet.team === 1 || fow.spottedFleetIds.has(fleet.id);
      if (!visibleFleet) continue;
      const exclusiveFlagBucketKey = this.ensureExclusiveFlagshipBucket(fleet.faction, fleet.flagshipName, fleet.flagshipModelFile);
      if (!bucketLists.has(exclusiveFlagBucketKey)) bucketLists.set(exclusiveFlagBucketKey, []);
      for (const s of fleet.ships) {
        if (!s.alive) continue;
        allAlive.push(s);
        if (s.isFlagship) {
          bucketLists.get(exclusiveFlagBucketKey)?.push(s);
        } else {
          bucketLists.get(`${s.faction}:${s.classType}`)?.push(s);
        }
      }
    }
    // 入场演出期间先隐藏侦察舰与运输船，聚焦千舰冲门的史诗画面
    if (!this.warpEntry.active) {
      for (const sc of this.engine.scouts) {
        if (!sc.ship.alive) continue;
        if (fowOn && sc.team === 2 && !fow.spottedScoutShipIds.has(sc.ship.id)) continue;
        allAlive.push(sc.ship);
        bucketLists.get(`${sc.ship.faction}:scout`)?.push(sc.ship);
      }
      for (const cv of this.engine.logistics.convoys) {
        if (!cv.ship.alive) continue;
        if (fowOn && cv.team === 2 && !fow.spottedConvoyIds.has(cv.id)) continue;
        allAlive.push(cv.ship);
        bucketLists.get(`${cv.faction}:transport`)?.push(cv.ship);
      }
    }

    // 2. 同步全舰种全息透明 InstancedMesh（支持入场期 Warp-Snap 冲门位移与沿舰身纵向拉伸制动！）
    this.dummyObj.rotation.order = 'YXZ';
    const inWarp = this.warpEntry.active;
    for (const b of this.buckets.values()) {
      if (b.classType === 'fighter') continue;
      const list = bucketLists.get(b.key) ?? [];
      const limit = Math.min(list.length, b.maxInstances);
      const specLen = b.classType === 'transport' ? 24 : V2_SHIP_SPECS[b.classType].length;
      let outIdx = 0;
      for (let i = 0; i < limit; i++) {
        const s = list[i];
        const ws = inWarp ? this.warpEntry.getShipState(s.id) : null;
        if (ws && !ws.visible) continue;
        const off = ws ? ws.fwdOffset : 0;
        const wx = s.x + Math.cos(s.heading) * off;
        const wz = s.z + Math.sin(s.heading) * off;
        this.dummyObj.position.set(wx, s.y, wz);
        this.dummyObj.rotation.set(s.pitch, headingToMeshYaw(s.heading), s.roll);
        if (ws) {
          // GLB 模型归一化后舰首朝局部 -Z，沿 Z 轴乘 lengthStretch 即为电影级跃迁拉伸制动！
          this.dummyObj.scale.set(specLen * ws.widthScale, specLen * ws.widthScale, specLen * ws.lengthStretch);
        } else {
          this.dummyObj.scale.setScalar(specLen);
        }
        this.dummyObj.updateMatrix();
        b.mesh.setMatrixAt(outIdx++, this.dummyObj.matrix);
      }
      b.mesh.count = outIdx;
      b.mesh.instanceMatrix.needsUpdate = true;
    }

    // 3. 同步王尔古雷 & 斯巴达尼恩三维狗斗舰载机（敌机受战争迷雾过滤）
    for (const faction of ['empire', 'alliance'] as const) {
      const b = this.buckets.get(`${faction}:fighter`);
      if (!b) continue;
      const list = this.engine.fighters.filter(
        (f) => f.alive && f.faction === faction && (!fowOn || f.team === 1 || fow.spottedFighterIds.has(f.id)),
      );
      const count = Math.min(list.length, b.maxInstances);
      b.mesh.count = count;
      for (let i = 0; i < count; i++) {
        const ft = list[i];
        this.dummyObj.position.set(ft.x, ft.y, ft.z);
        this.dummyObj.rotation.set(ft.pitch, headingToMeshYaw(ft.heading), ft.roll);
        this.dummyObj.scale.setScalar(FIGHTER_VISUAL_LENGTH);
        this.dummyObj.updateMatrix();
        b.mesh.setMatrixAt(i, this.dummyObj.matrix);
      }
      b.mesh.instanceMatrix.needsUpdate = true;
    }

    // 4. 旗舰指挥光环 + 运输船橙色后勤光环 + 补给对接光束（均遵守战争迷雾与入场显隐）
    const activeFlagIds = new Set<number>();
    for (const fleet of this.engine.fleets) {
      if (fowOn && fleet.team === 2 && !fow.spottedFleetIds.has(fleet.id)) continue;
      const flag = fleet.ships.find((s) => s.isFlagship && s.alive);
      if (!flag) continue;
      const wsFlag = inWarp ? this.warpEntry.getShipState(flag.id) : null;
      if (wsFlag && !wsFlag.visible) continue;
      activeFlagIds.add(flag.id);
      let ring = this.flagshipRings.get(flag.id);
      if (!ring) {
        const geo = new THREE.RingGeometry(19, 21.2, 48).rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({
          color: fleet.id === 1 ? 0xfbbf24 : (fleet.team === 1 ? 0xf59e0b : 0x38bdf8),
          transparent: true, opacity: fleet.id <= 2 ? 0.72 : 0.48,
          side: THREE.DoubleSide, depthWrite: false,
        });
        ring = new THREE.Mesh(geo, mat);
        this.scene.add(ring);
        this.flagshipRings.set(flag.id, ring);
      }
      const offF = wsFlag ? wsFlag.fwdOffset : 0;
      ring.position.set(flag.x + Math.cos(flag.heading) * offF, flag.y - 2, flag.z + Math.sin(flag.heading) * offF);
      ring.rotation.y += dtSec * 0.5;
    }
    for (const [id, ring] of this.flagshipRings.entries()) {
      if (!activeFlagIds.has(id)) {
        this.scene.remove(ring);
        ring.geometry.dispose();
        (ring.material as THREE.Material).dispose();
        this.flagshipRings.delete(id);
      }
    }

    // 运输船识别环与橙色补给对接光束（敌运输船未点亮时不泄露位置）
    const activeConvoyIds = new Set<number>();
    let beamSeg = 0;
    for (const cv of this.engine.logistics.convoys) {
      if (!cv.ship.alive) continue;
      if (fowOn && cv.team === 2 && !fow.spottedConvoyIds.has(cv.id)) continue;
      activeConvoyIds.add(cv.id);
      let ring = this.convoyRings.get(cv.id);
      if (!ring) {
        ring = new THREE.Mesh(
          new THREE.RingGeometry(15, 17, 28).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
        );
        this.scene.add(ring);
        this.convoyRings.set(cv.id, ring);
      }
      ring.visible = this.showSupplyVisuals;
      ring.position.set(cv.ship.x, cv.ship.y - 2, cv.ship.z);

      if (this.showSupplyVisuals && cv.state === 'supplying' && cv.targetFleetId != null && beamSeg < 24) {
        const tf = this.engine.fleets.find((f) => f.id === cv.targetFleetId);
        if (tf) {
          const tc = this.engine.computeFleetCentroid(tf);
          const idx = beamSeg * 6;
          this.supplyBeamPosArr[idx] = cv.ship.x;
          this.supplyBeamPosArr[idx + 1] = cv.ship.y;
          this.supplyBeamPosArr[idx + 2] = cv.ship.z;
          this.supplyBeamPosArr[idx + 3] = tc.x;
          this.supplyBeamPosArr[idx + 4] = tc.y;
          this.supplyBeamPosArr[idx + 5] = tc.z;
          beamSeg++;
        }
      }
    }
    for (const [id, ring] of this.convoyRings.entries()) {
      if (!activeConvoyIds.has(id)) {
        this.scene.remove(ring);
        ring.geometry.dispose();
        (ring.material as THREE.Material).dispose();
        this.convoyRings.delete(id);
      }
    }
    this.supplyBeamLines.geometry.setDrawRange(0, beamSeg * 2);
    (this.supplyBeamLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 5. 3D 敌方前摇蓄力预警环 & 破防碎盾环
    const nowMs = this.engine.elapsedSec * 1000;
    const tele = this.engine.telegraphState.active;
    if (tele && !tele.resolved) {
      const tf = this.engine.fleets.find((f) => String(f.id) === tele.fleetId);
      if (tf) {
        const tc = this.engine.computeFleetCentroid(tf);
        const prog = Math.min(1, Math.max(0, (nowMs - tele.startedAt) / Math.max(1, tele.executeAt - tele.startedAt)));
        this.telegraphRing.visible = true;
        this.telegraphRing.position.set(tc.x, 0, tc.z);
        this.telegraphRing.scale.setScalar(1.35 - prog * 0.55);
        this.telegraphRing.rotation.y += dtSec * 1.6;
      } else this.telegraphRing.visible = false;
    } else {
      this.telegraphRing.visible = false;
    }

    const vulnEnemy = this.engine.fleets.find((f) => f.team === 2 && isFleetVulnerable(this.engine.telegraphState, String(f.id), nowMs));
    if (vulnEnemy) {
      const vc = this.engine.computeFleetCentroid(vulnEnemy);
      this.vulnerableRing.visible = true;
      this.vulnerableRing.position.set(vc.x, 0, vc.z);
      this.vulnerableRing.scale.setScalar(1.0 + Math.sin(this.engine.elapsedSec * 8) * 0.08);
      this.vulnerableRing.rotation.y -= dtSec * 2.2;
    } else {
      this.vulnerableRing.visible = false;
    }

    // 5.5 战场迷雾：渲染极淡己方侦察雷达圈（侦察舰与中继站）+ 幽灵最后目击接触环
    let sIdx = 0;
    if (fowOn) {
      for (const sc of fow.playerSensors) {
        if (sc.kind !== 'scout' && sc.kind !== 'node') continue;
        if (sIdx >= this.sensorRingPool.length) break;
        const rm = this.sensorRingPool[sIdx++];
        rm.visible = true;
        rm.position.set(sc.x, -4, sc.z);
        rm.scale.setScalar(sc.radius);
        (rm.material as THREE.MeshBasicMaterial).color.setHex(sc.kind === 'scout' ? 0xfbbf24 : 0x38bdf8);
      }
    }
    for (let i = sIdx; i < this.sensorRingPool.length; i++) this.sensorRingPool[i].visible = false;

    let gIdx = 0;
    if (fowOn) {
      for (const gh of fow.ghostContacts.values()) {
        if (gIdx >= this.ghostMarkerPool.length) break;
        const gm = this.ghostMarkerPool[gIdx++];
        gm.visible = true;
        gm.position.set(gh.x, 0, gh.z);
        gm.rotation.y += dtSec * 0.7;
        const remainRatio = Math.max(0.15, (gh.expiresAtSec - this.engine.elapsedSec) / 22);
        const outer = gm.children[0] as THREE.Mesh;
        (outer.material as THREE.MeshBasicMaterial).opacity = 0.45 * remainRatio;
      }
    }
    for (let i = gIdx; i < this.ghostMarkerPool.length; i++) this.ghostMarkerPool[i].visible = false;

    // 6. 航迹线（默认极淡开启，纯净优雅；入场演出期暂隐以突出超空间光效）
    this.trailLines.visible = this.trailMode !== 'off' && !inWarp;
    if (this.trailLines.visible) {
      const mat = this.trailLines.material as THREE.LineBasicMaterial;
      mat.opacity = this.trailMode === 'subtle' ? 0.16 : 0.58;
      let seg = 0;
      const subtle = this.trailMode === 'subtle';
      for (const s of allAlive) {
        if (subtle && !s.isFlagship && s.classType !== 'scout' && (s.id % 3 !== 0)) continue;
        const tr = s.trail;
        if (tr.length < 2) continue;
        const isScout = s.classType === 'scout';
        const baseR = isScout ? 0.92 : (s.faction === 'empire' ? 0.90 : 0.25);
        const baseG = isScout ? 0.80 : (s.faction === 'empire' ? 0.72 : 0.72);
        const baseB = isScout ? 0.40 : (s.faction === 'empire' ? 0.35 : 0.95);
        const boost = subtle
          ? (isScout ? 0.65 : s.isFlagship ? 0.62 : 0.24)
          : (isScout ? 0.95 : s.isFlagship ? 0.85 : 0.36);
        for (let k = 0; k < tr.length - 1 && seg < MAX_TRAIL_SEGMENTS; k++) {
          const fade = ((k + 1) / tr.length) * boost;
          const p0 = tr[k];
          const p1 = tr[k + 1];
          const idx = seg * 6;
          this.trailPosArr[idx] = p0.x;
          this.trailPosArr[idx + 1] = p0.y;
          this.trailPosArr[idx + 2] = p0.z;
          this.trailPosArr[idx + 3] = p1.x;
          this.trailPosArr[idx + 4] = p1.y;
          this.trailPosArr[idx + 5] = p1.z;
          this.trailColArr[idx] = baseR * fade;
          this.trailColArr[idx + 1] = baseG * fade;
          this.trailColArr[idx + 2] = baseB * fade;
          this.trailColArr[idx + 3] = baseR * fade;
          this.trailColArr[idx + 4] = baseG * fade;
          this.trailColArr[idx + 5] = baseB * fade;
          seg++;
        }
      }
      this.trailLines.geometry.setDrawRange(0, seg * 2);
      (this.trailLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.trailLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }

    // 7. 激光与机炮
    let lSeg = 0;
    for (const beam of this.engine.lasers) {
      if (lSeg >= MAX_LASER_SEGMENTS) break;
      const fade = Math.max(0, 1 - beam.age / beam.duration);
      const idx = lSeg * 6;
      this.laserPosArr[idx] = beam.x0;
      this.laserPosArr[idx + 1] = beam.y0;
      this.laserPosArr[idx + 2] = beam.z0;
      this.laserPosArr[idx + 3] = beam.x1;
      this.laserPosArr[idx + 4] = beam.y1;
      this.laserPosArr[idx + 5] = beam.z1;
      let r: number, g: number, bl: number;
      if (beam.isFighterBolt) {
        r = beam.faction === 'empire' ? 1.0 : 0.4;
        g = beam.faction === 'empire' ? 0.92 : 1.0;
        bl = beam.faction === 'empire' ? 0.5 : 0.78;
      } else {
        r = beam.faction === 'empire' ? 1.0 : 0.25;
        g = beam.faction === 'empire' ? (beam.heavy ? 0.85 : 0.55) : 0.88;
        bl = beam.faction === 'empire' ? 0.30 : 1.0;
      }
      this.laserColArr[idx] = r * fade;
      this.laserColArr[idx + 1] = g * fade;
      this.laserColArr[idx + 2] = bl * fade;
      this.laserColArr[idx + 3] = r * fade;
      this.laserColArr[idx + 4] = g * fade;
      this.laserColArr[idx + 5] = bl * fade;
      lSeg++;
    }
    this.laserLines.geometry.setDrawRange(0, lSeg * 2);
    (this.laserLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.laserLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // 7.5 战舰受击 3D 定向曲面六角能量偏折护盾池（按来袭光束方向展开弧形力场 + 涟漪扩散）
    this.shipShieldPool.syncFromEngineImpacts(this.engine.shieldImpacts);

    // 8. 爆炸与杰夫粒子冲击波（体积径向衰减火球，零实心圆球！）
    for (let i = 0; i < this.explosionPool.length; i++) {
      const m = this.explosionPool[i];
      const ex = this.engine.explosions[i];
      if (!ex) { m.visible = false; continue; }
      const t = Math.min(1, Math.max(0, ex.age / Math.max(0.05, ex.duration)));
      m.visible = true;
      m.position.set(ex.x, ex.y, ex.z);
      m.scale.setScalar(ex.scale * (0.28 + t * 1.05));
      const mat = m.material as THREE.ShaderMaterial;
      (mat.uniforms.uColor.value as THREE.Color).setHex(ex.color);
      mat.uniforms.uProgress.value = t;
    }

    // 9. Y=0 精确航路点光标 + 鼠标悬停准星
    const pf = this.engine.getPlayerFleet();
    if (pf?.waypoint) {
      this.waypointMarker.visible = true;
      this.waypointMarker.position.set(pf.waypoint.x, 0, pf.waypoint.z);
      this.waypointMarker.rotation.y += dtSec * 1.2;
    } else {
      this.waypointMarker.visible = false;
    }

    if (!inWarp && this.hoverValid && !this.draggingLeft && !this.draggingRight && pf) {
      this.hoverReticle.visible = true;
      this.hoverReticle.position.set(this.hoverHitPos.x, 0, this.hoverHitPos.z);
      const pc = this.engine.computeFleetCentroid(pf);
      const posAttr = this.hoverLine.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.setXYZ(0, pc.x, 0, pc.z);
      posAttr.setXYZ(1, this.hoverHitPos.x, 0, this.hoverHitPos.z);
      posAttr.needsUpdate = true;
      this.hoverLine.visible = true;
    } else {
      this.hoverReticle.visible = false;
      this.hoverLine.visible = false;
    }

    this.updateCameraTransform(dtSec);
    this.composer.render();
  }

  private updateCameraTransform(dtSec: number): void {
    if (this.cameraFollow === 'flagship') {
      const pf = this.engine.getPlayerFleet();
      if (pf) {
        const flag = pf.ships.find((s) => s.isFlagship && s.alive) ?? pf.ships[0];
        if (flag) this.camGoalTarget.set(flag.x, flag.y, flag.z);
      }
    } else if (this.cameraFollow === 'scout') {
      const sc = this.engine.scouts.find((x) => x.homeFleetId === 1 && x.ship.alive);
      if (sc) this.camGoalTarget.set(sc.ship.x, sc.ship.y, sc.ship.z);
    } else if (this.cameraFollow === 'fighter') {
      const ft = this.engine.fighters.find((x) => x.alive && x.faction === 'empire')
        ?? this.engine.fighters.find((x) => x.alive);
      if (ft) this.camGoalTarget.set(ft.x, ft.y, ft.z);
    } else if (this.cameraFollow === 'fortress' && this.engine.fortress) {
      this.camGoalTarget.set(this.engine.fortress.x - 165, 0, this.engine.fortress.z);
    }

    const lerpK = Math.min(1, dtSec * 7);
    this.camTarget.lerp(this.camGoalTarget, lerpK);
    this.camDist += (this.camGoalDist - this.camDist) * lerpK;

    const cp = Math.cos(this.camPitch);
    const sp = Math.sin(this.camPitch);
    const shakeX = this.cameraShakeAmp > 0.1 ? (Math.random() - 0.5) * this.cameraShakeAmp : 0;
    const shakeY = this.cameraShakeAmp > 0.1 ? (Math.random() - 0.5) * this.cameraShakeAmp : 0;
    const cx = this.camTarget.x + Math.cos(this.camYaw) * cp * this.camDist + shakeX;
    const cy = this.camTarget.y + sp * this.camDist + shakeY;
    const cz = this.camTarget.z + Math.sin(this.camYaw) * cp * this.camDist;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.camTarget);
  }

  private pickPlaneY0(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.planeY0, out);
    return !!hit && Math.hypot(out.x, out.z) < 4800;
  }

  private bindInputEvents(): void {
    const dom = this.renderer.domElement;

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onPointerDown = (e: MouseEvent) => {
      if (e.button === 0) {
        this.draggingLeft = true;
        this.cameraFollow = 'free';
      } else if (e.button === 2) {
        this.draggingRight = true;
        this.rightDownX = e.clientX;
        this.rightDownY = e.clientY;
      }
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    };

    const onPointerMove = (e: MouseEvent) => {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;

      if (this.draggingLeft) {
        const panScale = this.camDist * 0.0014;
        const fwdX = -Math.cos(this.camYaw);
        const fwdZ = -Math.sin(this.camYaw);
        const rightX = -fwdZ;
        const rightZ = fwdX;
        this.camGoalTarget.x += (-dx * rightX + dy * fwdX) * panScale;
        this.camGoalTarget.z += (-dx * rightZ + dy * fwdZ) * panScale;
      } else if (this.draggingRight) {
        this.camYaw += dx * 0.0055;
        this.camPitch = Math.max(0.08, Math.min(1.42, this.camPitch + dy * 0.0055));
      } else {
        this.hoverValid = this.pickPlaneY0(e.clientX, e.clientY, this.hoverHitPos);
      }
    };

    const onPointerLeave = () => { this.hoverValid = false; };
    const onPointerUp = (e: MouseEvent) => {
      if (e.button === 0) this.draggingLeft = false;
      if (e.button === 2) {
        this.draggingRight = false;
        const moved = Math.hypot(e.clientX - this.rightDownX, e.clientY - this.rightDownY);
        if (moved <= 6 && this.onGroundRightClick) {
          const hit = new THREE.Vector3();
          if (this.pickPlaneY0(e.clientX, e.clientY, hit)) this.onGroundRightClick(hit.x, hit.z);
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.12 : 0.89;
      this.camGoalDist = Math.max(45, Math.min(4400, this.camGoalDist * factor));
    };

    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('mousedown', onPointerDown);
    dom.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    this._cleanupEvents = () => {
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('mousedown', onPointerDown);
      dom.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }

  private _cleanupEvents: (() => void) | null = null;

  public resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  /** 为战术模式下的秃鹰之城按需一次性烘焙轻量 256px 深空星海反光 CubeMap 与高斯柔光圆点贴图 */
  private ensureFortressEnvAssets(): { envCubeTex: THREE.CubeTexture; dotTex: THREE.CanvasTexture } {
    if (!this.softDotTex) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.32, 'rgba(210,235,255,0.75)');
      g.addColorStop(0.68, 'rgba(120,180,255,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      this.softDotTex = new THREE.CanvasTexture(c);
      this.softDotTex.needsUpdate = true;
    }
    if (!this.fortressEnvCubeRT) {
      const rt = new THREE.WebGLCubeRenderTarget(256, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      });
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x01030a);
      const skyGeo = new THREE.SphereGeometry(600, 32, 24);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec3 vD; void main(){ vec3 d = normalize(vD); float band = exp(-pow((d.y + d.x * 0.45) * 2.6, 2.0)); vec3 col = vec3(0.006,0.015,0.04) + vec3(0.05,0.16,0.36) * band; gl_FragColor = vec4(col,1.0); }`,
      });
      envScene.add(new THREE.Mesh(skyGeo, skyMat));

      const sCount = 320;
      const sPos = new Float32Array(sCount * 3);
      for (let i = 0; i < sCount; i++) {
        const th = (i * 2.39996) % (Math.PI * 2);
        const ph = Math.acos(1 - 2 * ((i + 0.5) / sCount));
        sPos[i * 3] = 520 * Math.sin(ph) * Math.cos(th);
        sPos[i * 3 + 1] = 520 * Math.cos(ph);
        sPos[i * 3 + 2] = 520 * Math.sin(ph) * Math.sin(th);
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      const sMat = new THREE.PointsMaterial({
        map: this.softDotTex,
        color: 0xdbeafe,
        size: 10,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      envScene.add(new THREE.Points(sGeo, sMat));
      const cam = new THREE.CubeCamera(1, 1200, rt);
      cam.update(this.renderer, envScene);
      skyGeo.dispose();
      skyMat.dispose();
      sGeo.dispose();
      sMat.dispose();
      this.fortressEnvCubeRT = rt;
    }
    return { envCubeTex: this.fortressEnvCubeRT.texture, dotTex: this.softDotTex };
  }

  public dispose(): void {
    this.disposed = true;
    this._cleanupEvents?.();
    this.iserlohn3D?.dispose();
    this.iserlohn3D = null;
    this.geiersburg3D?.dispose();
    this.geiersburg3D = null;
    this.artemis3D?.dispose();
    this.artemis3D = null;
    this.yangIce3D?.dispose();
    this.yangIce3D = null;
    if (this.artemisPlanetGroup) {
      this.artemisPlanetGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.artemisPlanetGroup = null;
    }
    if (this.geiersburgCorridor) {
      this.geiersburgCorridor.geometry.dispose();
      (this.geiersburgCorridor.material as THREE.Material).dispose();
      this.geiersburgCorridor = null;
    }
    this.fortressEnvCubeRT?.dispose();
    this.fortressEnvCubeRT = null;
    this.softDotTex?.dispose();
    this.softDotTex = null;
    this.shipShieldPool.dispose();
    this.warpEntry.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
