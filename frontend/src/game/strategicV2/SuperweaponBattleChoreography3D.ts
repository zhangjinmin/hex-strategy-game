/**
 * strategicV2/SuperweaponBattleChoreography3D.ts — 战略轨道超级兵器动画级舰队攻防演出引擎
 *
 * 严格遵循《银河英雄传说》阵营设定与 AGENTS.md 美术铁律（100% 真实 GLB 舰船 + 零基础几何体占位 + 边缘归零体积火球）：
 * 1. 伊谢尔伦要塞「雷神之锤」/ 秃鹰之城「秃鹰之钩」(`fortress_hole` 模式)：
 *    - 严格按要塞当前归属派出**敌对阵营** 168 艘真实 GLB 立体多层次大舰队（帝国守卫→同盟冰蓝战列/巡洋舰来袭；同盟守卫→帝国金甲战列/巡洋舰来袭）；
 *    - 阶段 A（蓄力期）：大舰队自远方列阵推进并向要塞倾泻密集阵营激光齐射，每发真实撞击要塞表面触发液态金属同心波纹荡漾（秃鹰之城叠加六角装甲护盾）；
 *    - 阶段 B（主炮齐射）：超级主炮轰穿敌军正中央，射界中心圆孔内约 70+ 艘战舰护盾瞬间过载、连环化为体积等离子火球彻底蒸发；
 *    - 阶段 C（余韵定格）：光柱散去，密密麻麻的敌军舰队中央赫然留下一个触目惊心的巨型真空圆洞，外圈幸存残舰在冲击波中微微后退惊滞！
 * 2. 海尼森「女神的首饰」(`artemis_intercept` 模式)：
 *    - 严格派出**银河帝国**远征舰队（香槟金全息帝国战列舰/巡洋舰真实 GLB，若海尼森已被帝国攻陷则自动切换同盟舰队）；
 *    - 阶段 A（来袭偏折）：54 艘帝国战舰俯冲逼近并向 12 颗女神首饰卫星齐射金橙激光，全部在卫星曲面镜面力场上戏剧性弯曲偏折向深空；
 *    - 阶段 B（转向锁定）：卫星陀螺炮环高速旋转、猩红引导束锁定敌阵；
 *    - 阶段 C（连续点杀）：12 颗卫星以体积高能激光柱连续精准点射帝国战舰，每艘先闪出帝国金色六角偏折护盾，随后护盾击穿爆出体积等离子火球翻滚沉没！
 */

import * as THREE from 'three';
import { acquireShipModelByFiles, type ShipModelReg } from '../three/shipModels';
import { ShipShieldPool3D } from '../tacticalV2/combatShieldFx';
import type { V2Faction } from '../tacticalV2/types';

export type ChoreographyMode = 'idle' | 'fortress_hole' | 'artemis_intercept';

interface ChoreoShip {
  idx: number;
  isCruiser: boolean;
  isVanguard: boolean;
  /** 相对于舰队编成中心的局部偏移（right, up, depth） */
  localRight: number;
  localUp: number;
  localDepth: number;
  /** 距主炮中心轴线的径向距离（用于精确判定中央穿洞！） */
  radialDist: number;
  /** 穿洞阶段触发护盾/蒸发的时间偏移（随轴向深度逐排贯通！） */
  killDelaySec: number;
  inHole: boolean;
  inShockRim: boolean;
  /** 女神首饰模式下预分配的连续点杀时刻（<0 代表幸存残舰） */
  artemisKillTime: number;
  artemisKillerSatIdx: number;
  scale: number;
  pos: THREE.Vector3;
  baseWorldPos: THREE.Vector3;
  targetWorldPos: THREE.Vector3;
  dir: THREE.Vector3;
  alive: boolean;
  shieldFlashed: boolean;
  dyingAge: number; // <0 未濒死，>=0 正在爆炸解体翻滚（持续 0.24s 后彻底消失）
  recoilOffset: THREE.Vector3;
  tumbleAxis: THREE.Vector3;
  fireCd: number;
}

interface IncomingLaser {
  origin: THREE.Vector3;
  target: THREE.Vector3;
  hitDir: THREE.Vector3;
  age: number;
  flightDur: number;
  lingerDur: number;
  impacted: boolean;
  deflectAround?: THREE.Vector3; // 女神首饰镜面偏折中心
  deflectOutDir?: THREE.Vector3; // 偏折后的逃逸方向
  color: THREE.Color;
}

interface KillBeamSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  duration: number;
}

interface FireballSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  duration: number;
  maxScale: number;
}

interface FleetBucket {
  faction: V2Faction;
  kind: 'battleship' | 'cruiser';
  mesh: THREE.InstancedMesh;
  mat: THREE.ShaderMaterial;
  reg: ShipModelReg | null;
  loadedVersion: number;
  ready: boolean;
}

const MAX_SHIPS_PER_BUCKET = 200;
const MAX_INCOMING_LASERS = 64;
const MAX_KILL_BEAMS = 24;
const MAX_FIREBALLS = 64;

function normalizeUnitShipGeo(src: THREE.BufferGeometry): THREE.BufferGeometry {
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

/** 1:1 统一战术 V2 & 战略轨道的高级全息半透明菲涅尔战舰 Shader（支持 InstancedMesh） */
function createInstancedHoloShipMat(faction: V2Faction): THREE.ShaderMaterial {
  const isEmp = faction === 'empire';
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(isEmp ? 0xd9a036 : 0x0ea5e9) },
      uRimColor: { value: new THREE.Color(isEmp ? 0xfef08a : 0xbae6fd) },
      uLightDir: { value: new THREE.Vector3(0.45, 0.82, 0.35).normalize() },
      uCoreAlpha: { value: 0.34 },
      uRimAlpha: { value: 0.90 },
      uRimPower: { value: 1.95 },
      uFade: { value: 1.0 },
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
        vec4 wp = modelMatrix * localPos;
        vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform vec3 uLightDir;
      uniform float uCoreAlpha;
      uniform float uRimAlpha;
      uniform float uRimPower;
      uniform float uFade;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndv = abs(dot(N, V));
        float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), uRimPower);
        float diff = 0.55 + 0.45 * clamp(dot(N, uLightDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uBaseColor * diff, uRimColor, fresnel * 0.86);
        float alpha = clamp(mix(uCoreAlpha, uRimAlpha, fresnel), 0.16, 0.92) * uFade;
        if (alpha <= 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });
}

/** 边缘严格衰减至 0.000 的体积等离子爆闪火球 Shader（彻底杜绝扁平实心球！） */
function createVolumetricFireballMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xff9e3d) },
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
        float edgeZero = smoothstep(0.04, 0.48, ndv);
        float core = pow(ndv, 4.4) * (1.0 - uProgress * 0.45);
        float halo = pow(ndv, 2.2) * edgeZero * 0.42;
        float fade = pow(max(0.0, 1.0 - uProgress), 1.45);
        vec3 col = mix(uColor, vec3(1.0, 0.98, 0.90), clamp(core * 1.35, 0.0, 1.0));
        float alpha = clamp((core * 1.45 + halo) * fade * edgeZero, 0.0, 1.0);
        if (alpha <= 0.005) discard;
        gl_FragColor = vec4(col * alpha * 1.55, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 女神的首饰点杀高能光束圆柱 Shader（边缘柔化归零，电光白青核心 + 绯红/蔚蓝外鞘） */
function createKillBeamMat(): THREE.ShaderMaterial {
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
      precision mediump float;
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      uniform float uAlpha;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
        float core = pow(ndv, 2.4);
        float edge = smoothstep(0.04, 0.35, ndv);
        float endFade = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        vec3 col = mix(uOuterColor, uCoreColor, core);
        float a = (core * 0.95 + edge * 0.45) * endFade * uAlpha;
        if (a <= 0.005) discard;
        gl_FragColor = vec4(col * 1.55, clamp(a, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export interface FortressHoleChoreoOpts {
  attackerFaction: V2Faction;
  fortCenter: THREE.Vector3;
  fortRadius: number;
  beamDir: THREE.Vector3;
  /** 舰队编成中心距要塞球心的最终交火距离 */
  formationDist: number;
  /** 主炮贯通后在舰队中央烧穿的巨型圆洞半径 */
  holeRadius: number;
  /** 主炮正式开火时刻（秒） */
  fireStartSec: number;
  /** 主炮光柱结束时刻（秒） */
  fireEndSec: number;
  /** 整场演出总时长（秒） */
  totalDuration: number;
  /** 敌军激光命中要塞表面时的回调（实时驱动液态金属波纹与秃鹰之城装甲护盾！） */
  onFortressImpact?: (worldDir: THREE.Vector3, worldPos: THREE.Vector3, strength: number) => void;
}

export interface ArtemisInterceptChoreoOpts {
  attackerFaction: V2Faction;
  planetCenter: THREE.Vector3;
  /** 12 颗卫星当前世界坐标（首帧初始化，每帧可动态刷新） */
  satPositions: THREE.Vector3[];
  heroSatPos: THREE.Vector3;
  heroAimDir: THREE.Vector3;
  totalDuration?: number;
}

const UP_Y = new THREE.Vector3(0, 1, 0);
const TMP_FWD = new THREE.Vector3();
const TMP_RIGHT = new THREE.Vector3();
const TMP_UP = new THREE.Vector3();
const TMP_MAT = new THREE.Matrix4();
const TMP_QUAT = new THREE.Quaternion();
const TMP_SCALE = new THREE.Vector3();
const TMP_POS = new THREE.Vector3();
const TMP_VEC = new THREE.Vector3();

export class SuperweaponBattleChoreography3D {
  public readonly root = new THREE.Group();

  private buckets: Map<string, FleetBucket> = new Map();
  private shields: ShipShieldPool3D;
  private fireballs: FireballSlot[] = [];
  private fireballGeo: THREE.BufferGeometry;
  private fireballCursor = 0;

  private killBeams: KillBeamSlot[] = [];
  private killBeamGeo: THREE.BufferGeometry;
  private killBeamCursor = 0;

  // 来袭舰队激光与偏折折线（支持直线与多段曲线偏折！）
  private laserPosArr: Float32Array;
  private laserColArr: Float32Array;
  private laserLines: THREE.LineSegments;
  private incomingLasers: IncomingLaser[] = [];

  private mode: ChoreographyMode = 'idle';
  private attackerFaction: V2Faction = 'alliance';
  private seqTime = 0;
  private totalDuration = 22.8;
  private ships: ChoreoShip[] = [];
  private killedCount = 0;

  // Fortress Hole 参数
  private fortCenter = new THREE.Vector3();
  private fortRadius = 225;
  private beamDir = new THREE.Vector3(-1, 0, 0);
  private formRight = new THREE.Vector3(0, 0, 1);
  private formUp = new THREE.Vector3(0, 1, 0);
  private formationDist = 520;
  private holeRadius = 92;
  private fireStartSec = 15.2;
  private fireEndSec = 19.4;
  private onFortressImpact: ((worldDir: THREE.Vector3, worldPos: THREE.Vector3, strength: number) => void) | null = null;
  private nextFortVolleyAt = 0;

  // Artemis Intercept 参数
  private satPositions: THREE.Vector3[] = [];
  private nextArtemisVolleyAt = 0;

  constructor() {
    this.shields = new ShipShieldPool3D(48);
    this.root.add(this.shields.group);

    // 体积等离子火球池（零实心圆球！）
    this.fireballGeo = new THREE.SphereGeometry(1, 18, 14);
    for (let i = 0; i < MAX_FIREBALLS; i++) {
      const mat = createVolumetricFireballMat();
      const mesh = new THREE.Mesh(this.fireballGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 16;
      this.root.add(mesh);
      this.fireballs.push({ mesh, mat, active: false, age: 0, duration: 1.0, maxScale: 18 });
    }

    // 女神首饰连续点杀光束圆柱池（长度 1，沿 +Y 方向，运行时拉伸对齐起点→敌舰）
    this.killBeamGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    this.killBeamGeo.translate(0, 0.5, 0);
    for (let i = 0; i < MAX_KILL_BEAMS; i++) {
      const mat = createKillBeamMat();
      const mesh = new THREE.Mesh(this.killBeamGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 15;
      this.root.add(mesh);
      this.killBeams.push({ mesh, mat, active: false, age: 0, duration: 0.34 });
    }

    // 来袭激光 + 弯曲偏折轨迹线（每道来袭激光最多 8 段平滑曲线）
    const maxSegs = MAX_INCOMING_LASERS * 8;
    this.laserPosArr = new Float32Array(maxSegs * 2 * 3);
    this.laserColArr = new Float32Array(maxSegs * 2 * 3);
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.BufferAttribute(this.laserPosArr, 3));
    lGeo.setAttribute('color', new THREE.BufferAttribute(this.laserColArr, 3));
    this.laserLines = new THREE.LineSegments(
      lGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.laserLines.frustumCulled = false;
    this.root.add(this.laserLines);

    this.root.visible = false;
  }

  private ensureBucket(faction: V2Faction, kind: 'battleship' | 'cruiser'): FleetBucket {
    const key = `${faction}:${kind}`;
    let b = this.buckets.get(key);
    if (b) return b;

    const files = faction === 'empire'
      ? (kind === 'battleship'
        ? ['hd_imp_standard_battle.glb', 'empire_battleship.glb']
        : ['hd_imp_cruiser.glb', 'empire_cruiser.glb'])
      : (kind === 'battleship'
        ? ['hd_fpa_battle_2.glb', 'alliance_battleship.glb']
        : ['hd_fpa_cruiser.glb', 'alliance_cruiser.glb']);

    const reg = acquireShipModelByFiles(files);
    const mat = createInstancedHoloShipMat(faction);
    // 真实 GLB 就绪前绝不用基础几何体乱凑，以空几何体占位直至 GLB 解析完成立刻渲染实舰！
    const emptyGeo = new THREE.BufferGeometry();
    const mesh = new THREE.InstancedMesh(emptyGeo, mat, MAX_SHIPS_PER_BUCKET);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    this.root.add(mesh);

    const created: FleetBucket = { faction, kind, mesh, mat, reg, loadedVersion: -1, ready: false };
    this.buckets.set(key, created);
    this.syncBucketGeo(created);
    return created;
  }

  private syncBucketGeo(b: FleetBucket): void {
    if (b.reg && b.reg.status === 'ready' && b.reg.geo && b.loadedVersion !== b.reg.version) {
      b.mesh.geometry.dispose();
      b.mesh.geometry = normalizeUnitShipGeo(b.reg.geo);
      b.loadedVersion = b.reg.version;
      b.ready = true;
    }
  }

  public isActive(): boolean {
    return this.mode !== 'idle';
  }

  public getStats(): { mode: ChoreographyMode; attackerFaction: V2Faction; total: number; killed: number } {
    return {
      mode: this.mode,
      attackerFaction: this.attackerFaction,
      total: this.ships.length,
      killed: this.killedCount,
    };
  }

  /** 启动「伊谢尔伦 / 秃鹰之城」超级主炮贯阵破洞动画演出 */
  public startFortressHoleDemo(opts: FortressHoleChoreoOpts): void {
    this.reset();
    this.mode = 'fortress_hole';
    this.attackerFaction = opts.attackerFaction;
    this.fortCenter.copy(opts.fortCenter);
    this.fortRadius = opts.fortRadius;
    this.beamDir.copy(opts.beamDir).normalize();
    this.formationDist = opts.formationDist;
    this.holeRadius = opts.holeRadius;
    this.fireStartSec = opts.fireStartSec;
    this.fireEndSec = opts.fireEndSec;
    this.totalDuration = opts.totalDuration;
    this.onFortressImpact = opts.onFortressImpact ?? null;
    this.seqTime = 0;
    this.nextFortVolleyAt = 1.65;

    // 预加载进攻方真实 GLB 桶（严格对应帝国/同盟，绝不搞错！）
    this.ensureBucket(this.attackerFaction, 'battleship');
    this.ensureBucket(this.attackerFaction, 'cruiser');

    // 构造垂直于主炮方向的正交编队平面 (formRight, formUp)
    this.formRight.crossVectors(UP_Y, this.beamDir);
    if (this.formRight.lengthSq() < 1e-4) this.formRight.set(1, 0, 0);
    else this.formRight.normalize();
    this.formUp.crossVectors(this.beamDir, this.formRight).normalize();

    // 生成 240 艘高密立体 3D 星际大舰队墙（收紧纵深 ±22u 避免斜视角前后排穿插遮挡圆洞，一炮轰穿后中空大洞触目惊心！）
    let seed = this.attackerFaction === 'alliance' ? 7960213 : 7970409;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const totalShips = 240;
    const goldenAngle = 2.39996323;
    // 外径 = holeRadius * 1.78 → 主炮正中烧穿约 40% (~95 艘) 核心舰队，留下宽厚清晰的环形残阵与巨大漆黑空洞！
    const maxR = this.holeRadius * 1.78;

    for (let i = 0; i < totalShips; i++) {
      const u = (i + 0.5) / totalShips;
      const rNorm = Math.sqrt(u);
      const r = rNorm * maxR + (rnd() - 0.5) * 10;
      const ang = i * goldenAngle + (rnd() - 0.5) * 0.22;
      const localRight = Math.cos(ang) * r * 1.08;
      const localUp = Math.sin(ang) * r * 0.92;
      const localDepth = (rnd() - 0.5) * 44;

      // 距主炮轴线的实际 2D 垂直距离
      const radialDist = Math.hypot(localRight, localUp);
      const inHole = radialDist <= this.holeRadius;
      const inShockRim = !inHole && radialDist <= this.holeRadius * 1.36;
      const depthNorm = (localDepth + 22) / 44;
      const killDelaySec = inHole
        ? Math.max(0.04, 0.06 + depthNorm * 0.34 + (radialDist / this.holeRadius) * 0.38 + rnd() * 0.14)
        : 999;

      const isCruiser = (i % 3 === 2);
      const scale = isCruiser ? (15.5 + rnd() * 2.4) : (20.0 + rnd() * 3.2);
      const dir = this.beamDir.clone().negate(); // 舰首齐刷刷直指要塞！

      const ship: ChoreoShip = {
        idx: i,
        isCruiser,
        isVanguard: localDepth < -15,
        localRight,
        localUp,
        localDepth,
        radialDist,
        killDelaySec,
        inHole,
        inShockRim,
        artemisKillTime: -1,
        artemisKillerSatIdx: 0,
        scale,
        pos: new THREE.Vector3(),
        baseWorldPos: new THREE.Vector3(),
        targetWorldPos: new THREE.Vector3(),
        dir,
        alive: true,
        shieldFlashed: false,
        dyingAge: -1,
        recoilOffset: new THREE.Vector3(),
        tumbleAxis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
        fireCd: 0.4 + rnd() * 1.8,
      };
      this.ships.push(ship);
    }

    this.root.visible = true;
  }

  /** 启动「海尼森 · 女神的首饰」敌军来袭 → 镜面护盾弯曲偏折 → 连续点杀击毁敌舰演出 */
  public startArtemisInterceptDemo(opts: ArtemisInterceptChoreoOpts): void {
    this.reset();
    this.mode = 'artemis_intercept';
    this.attackerFaction = opts.attackerFaction;
    this.fortCenter.copy(opts.planetCenter);
    this.satPositions = opts.satPositions.map((p) => p.clone());
    this.totalDuration = opts.totalDuration ?? 22.8;
    this.seqTime = 0;
    this.nextArtemisVolleyAt = 0.45;

    // 预加载来袭方真实 GLB（默认银河帝国金色战舰！）
    this.ensureBucket(this.attackerFaction, 'battleship');
    this.ensureBucket(this.attackerFaction, 'cruiser');

    let seed = 7960822;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const aimDir = opts.heroAimDir.clone().normalize();
    const aimRight = new THREE.Vector3().crossVectors(UP_Y, aimDir);
    if (aimRight.lengthSq() < 1e-4) aimRight.set(1, 0, 0);
    else aimRight.normalize();
    const aimUp = new THREE.Vector3().crossVectors(aimDir, aimRight).normalize();

    const totalShips = 54;
    // 1) 前 14 艘：贴近 0 号主检视卫星来袭方向的先锋突击分队（1 号卫星特写与全景双双清晰入画！）
    // 2) 后 40 艘：环绕海尼森上方星海展开弧形压迫阵型的帝国远征主力大队（全景极其震撼！）
    for (let i = 0; i < totalShips; i++) {
      const isVanguard = i < 14;
      const targetPos = new THREE.Vector3();
      const startPos = new THREE.Vector3();

      if (isVanguard) {
        const dist = 62 + (i % 5) * 14 + rnd() * 10;
        const spreadR = ((i % 4) - 1.5) * 18 + (rnd() - 0.5) * 10;
        const spreadU = (Math.floor(i / 4) - 1.4) * 14 + (rnd() - 0.5) * 8;
        targetPos.copy(opts.heroSatPos)
          .addScaledVector(aimDir, dist)
          .addScaledVector(aimRight, spreadR)
          .addScaledVector(aimUp, spreadU);
        startPos.copy(targetPos).addScaledVector(aimDir, 130);
      } else {
        const k = i - 14;
        // 分布在海尼森低轨全景上半屏开阔星海（x ∈ [-220, +200], y ∈ [135, 225], z ∈ [-190, +40]）
        const frac = k / 40;
        const arcAng = -1.25 + frac * 2.45 + (rnd() - 0.5) * 0.14;
        const arcR = 235 + (k % 4) * 28 + rnd() * 18;
        const wx = Math.sin(arcAng) * arcR * 0.92;
        const wy = 148 + (k % 5) * 19 + (rnd() - 0.5) * 12;
        const wz = -Math.cos(arcAng) * arcR * 0.55 - 18 + (rnd() - 0.5) * 28;
        targetPos.set(wx, wy, wz);
        // 自更深远的外太空向下俯冲逼近！
        const outDir = targetPos.clone().sub(new THREE.Vector3(0, 95, 20)).normalize();
        startPos.copy(targetPos).addScaledVector(outDir, 185);
      }

      // 寻找距离该舰最近的女神首饰卫星作为其瞄准与交战对手
      let nearestSat = 0;
      let bestD = Infinity;
      for (let s = 0; s < this.satPositions.length; s++) {
        const d = this.satPositions[s].distanceTo(targetPos);
        if (d < bestD) {
          bestD = d;
          nearestSat = s;
        }
      }
      if (isVanguard) nearestSat = 0;

      // 54 艘来袭帝国战舰中，47 艘在 13.55s ~ 19.35s 期间被 12 颗女神首饰连续点杀击毁，留 7 艘残舰仓皇撤退！
      const survive = !isVanguard && (i % 7 === 0);
      const killSlot = survive ? -1 : (13.55 + ((i * 19) % 47) / 47 * 5.75 + rnd() * 0.12);

      const dir = (this.satPositions[nearestSat] ?? new THREE.Vector3(0, 100, 0)).clone().sub(targetPos).normalize();
      const isCruiser = i % 3 === 2;
      const scale = isVanguard ? (isCruiser ? 6.8 : 8.6) : (isCruiser ? 11.2 : 14.5);

      this.ships.push({
        idx: i,
        isCruiser,
        isVanguard,
        localRight: 0,
        localUp: 0,
        localDepth: 0,
        radialDist: 0,
        killDelaySec: 0,
        inHole: false,
        inShockRim: false,
        artemisKillTime: killSlot,
        artemisKillerSatIdx: nearestSat,
        scale,
        pos: startPos.clone(),
        baseWorldPos: startPos,
        targetWorldPos: targetPos,
        dir,
        alive: true,
        shieldFlashed: false,
        dyingAge: -1,
        recoilOffset: new THREE.Vector3(),
        tumbleAxis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
        fireCd: 0.25 + rnd() * 1.2,
      });
    }

    this.root.visible = true;
  }

  /** 每帧同步 12 颗女神首饰卫星实时世界坐标或要塞中心/射向 */
  public syncExternalAnchors(opts: {
    fortCenter?: THREE.Vector3;
    beamDir?: THREE.Vector3;
    satPositions?: THREE.Vector3[];
  }): void {
    if (opts.fortCenter) this.fortCenter.copy(opts.fortCenter);
    if (opts.beamDir && opts.beamDir.lengthSq() > 1e-4) {
      this.beamDir.copy(opts.beamDir).normalize();
      this.formRight.crossVectors(UP_Y, this.beamDir);
      if (this.formRight.lengthSq() < 1e-4) this.formRight.set(1, 0, 0);
      else this.formRight.normalize();
      this.formUp.crossVectors(this.beamDir, this.formRight).normalize();
    }
    if (opts.satPositions && opts.satPositions.length > 0) {
      this.satPositions = opts.satPositions;
    }
  }

  private spawnFireball(pos: THREE.Vector3, maxScale: number, colorHex: number, duration = 0.95): void {
    const fb = this.fireballs[this.fireballCursor % this.fireballs.length];
    this.fireballCursor = (this.fireballCursor + 1) % this.fireballs.length;
    fb.active = true;
    fb.age = 0;
    fb.duration = duration;
    fb.maxScale = maxScale;
    fb.mesh.visible = true;
    fb.mesh.position.copy(pos);
    fb.mesh.scale.setScalar(maxScale * 0.22);
    (fb.mat.uniforms.uColor.value as THREE.Color).setHex(colorHex);
    fb.mat.uniforms.uProgress.value = 0;
  }

  private spawnKillBeam(from: THREE.Vector3, to: THREE.Vector3, outerHex = 0x38bdf8, radius = 1.95, duration = 0.36): void {
    const kb = this.killBeams[this.killBeamCursor % this.killBeams.length];
    this.killBeamCursor = (this.killBeamCursor + 1) % this.killBeams.length;
    kb.active = true;
    kb.age = 0;
    kb.duration = duration;

    TMP_VEC.subVectors(to, from);
    const len = Math.max(1, TMP_VEC.length());
    TMP_VEC.divideScalar(len);

    kb.mesh.visible = true;
    kb.mesh.position.copy(from);
    kb.mesh.quaternion.setFromUnitVectors(UP_Y, TMP_VEC);
    kb.mesh.scale.set(radius, len, radius);
    (kb.mat.uniforms.uCoreColor.value as THREE.Color).setHex(0xffffff);
    (kb.mat.uniforms.uOuterColor.value as THREE.Color).setHex(outerHex);
    kb.mat.uniforms.uAlpha.value = 1.0;
  }

  public update(dtSec: number): void {
    for (const b of this.buckets.values()) this.syncBucketGeo(b);

    if (this.mode === 'idle') {
      this.root.visible = false;
      return;
    }

    this.seqTime += dtSec;
    if (this.seqTime >= this.totalDuration) {
      this.reset();
      return;
    }

    this.root.visible = true;

    if (this.mode === 'fortress_hole') {
      this.stepFortressHole(dtSec);
    } else if (this.mode === 'artemis_intercept') {
      this.stepArtemisIntercept(dtSec);
    }

    this.stepIncomingLasers(dtSec);
    this.stepKillBeams(dtSec);
    this.stepFireballs(dtSec);
    this.shields.stepOneShots(dtSec);
    this.uploadShipInstances();
  }

  private stepFortressHole(dtSec: number): void {
    const t = this.seqTime;
    // 0..3.6s：大舰队自远方列阵驶入交火距离；开火后幸存残舰在冲击波余威下微微后退停滞
    const approachU = Math.min(1, t / 3.6);
    const easeIn = 1 - Math.pow(1 - approachU, 2.6);
    const baseDist = THREE.MathUtils.lerp(this.formationDist + 290, this.formationDist, easeIn);
    const afterFireBack = t > this.fireEndSec ? Math.min(48, (t - this.fireEndSec) * 12) : 0;
    const centerDist = baseDist + afterFireBack;

    const fade = t < 0.8 ? (t / 0.8) : (t > this.totalDuration - 1.4 ? Math.max(0, (this.totalDuration - t) / 1.4) : 1.0);
    for (const b of this.buckets.values()) b.mat.uniforms.uFade.value = fade;

    const isFiring = t >= this.fireStartSec && t <= this.fireEndSec;
    const fireElapsed = Math.max(0, t - this.fireStartSec);
    const empAttacker = this.attackerFaction === 'empire';
    const shieldPrimary = empAttacker ? 0xf59e0b : 0x38bdf8;
    const shieldCore = empAttacker ? 0xfef3c7 : 0xe0f2fe;

    // 1. 更新舰队位置 + 主炮贯通中央炸出巨型圆洞！
    for (const sh of this.ships) {
      if (!sh.alive) continue;

      if (sh.dyingAge >= 0) {
        sh.dyingAge += dtSec;
        sh.pos.addScaledVector(this.beamDir, dtSec * 42);
        if (sh.dyingAge >= 0.22) {
          sh.alive = false;
          this.killedCount++;
          const fireHex = sh.idx % 3 === 0 ? 0xbae6fd : (empAttacker ? 0xffa938 : 0x60a5fa);
          this.spawnFireball(sh.pos, sh.scale * 1.48, fireHex, 0.92 + (sh.idx % 4) * 0.12);
        }
        continue;
      }

      // 主炮轰击期间：外圈边缘舰队受巨能冲击波向外微微推开！
      if (isFiring && sh.inShockRim) {
        const pushU = Math.min(1, fireElapsed / 1.4);
        const radLen = Math.max(1, sh.radialDist);
        const pushAmt = pushU * 26;
        sh.recoilOffset.set(0, 0, 0)
          .addScaledVector(this.formRight, (sh.localRight / radLen) * pushAmt)
          .addScaledVector(this.formUp, (sh.localUp / radLen) * pushAmt)
          .addScaledVector(this.beamDir, pushU * 18);
        if (!sh.shieldFlashed && fireElapsed > 0.25 + (sh.idx % 5) * 0.08) {
          sh.shieldFlashed = true;
          this.shields.triggerOneShot({
            pos: sh.pos,
            outwardDir: this.beamDir.clone().negate(),
            radius: sh.scale * 0.85,
            primaryHex: shieldPrimary,
            coreHex: shieldCore,
            duration: 0.72,
            isFlagship: !sh.isCruiser,
          });
        }
      }

      const dAlong = centerDist + sh.localDepth;
      sh.pos.copy(this.fortCenter)
        .addScaledVector(this.beamDir, dAlong)
        .addScaledVector(this.formRight, sh.localRight)
        .addScaledVector(this.formUp, sh.localUp)
        .add(sh.recoilOffset);
      sh.dir.copy(this.beamDir).negate();

      // 核心破洞判定：位于主炮射界半径内的所有战舰逐排闪盾 → 连环蒸发消失，留出触目惊心的巨型空洞！
      if (isFiring && sh.inHole && fireElapsed >= sh.killDelaySec) {
        sh.dyingAge = 0;
        if (!sh.shieldFlashed) {
          sh.shieldFlashed = true;
          this.shields.triggerOneShot({
            pos: sh.pos,
            outwardDir: this.beamDir.clone().negate(),
            radius: sh.scale * 0.92,
            primaryHex: shieldPrimary,
            coreHex: 0xffffff,
            duration: 0.34,
            isFlagship: true,
          });
        }
      }
    }

    // 2. 蓄力阶段（1.50s ~ fireStartSec - 0.7s）：敌军大舰队倾泻密集阵营体积激光齐射，真实击中要塞激起液态水银波纹！
    if (t >= this.nextFortVolleyAt && t < this.fireStartSec - 0.7) {
      this.nextFortVolleyAt = t + 0.42;
      const aliveList = this.ships.filter((s) => s.alive && s.dyingAge < 0);
      const shots = Math.min(6, aliveList.length);
      const beamHex = empAttacker ? 0xffbf3c : 0x38bdf8;
      const beamCol = new THREE.Color(beamHex);
      for (let k = 0; k < shots; k++) {
        const shooter = aliveList[Math.floor(Math.random() * aliveList.length)];
        // 命中面向来袭舰队的要塞正半球随机位置（让激光与液态水银波纹直观可见！）
        const rx = (Math.random() - 0.5) * 0.88;
        const ry = (Math.random() - 0.5) * 0.80;
        const hitDir = this.beamDir.clone()
          .addScaledVector(this.formRight, rx)
          .addScaledVector(this.formUp, ry)
          .normalize();
        const hitPos = this.fortCenter.clone().addScaledVector(hitDir, this.fortRadius * 1.005);
        const startPos = shooter.pos.clone().addScaledVector(shooter.dir, shooter.scale * 0.45);
        this.incomingLasers.push({
          origin: startPos,
          target: hitPos,
          hitDir,
          age: -k * 0.06,
          flightDur: 0.22,
          lingerDur: 0.24,
          impacted: false,
          color: beamCol.clone(),
        });
        // 每轮伴随 2 道加粗体积光束，确保远景齐射火力感饱满清晰！
        if (k < 2) {
          this.spawnKillBeam(startPos, hitPos, beamHex, 1.35, 0.32);
        }
      }
    }
  }

  private stepArtemisIntercept(dtSec: number): void {
    const t = this.seqTime;
    const empAttacker = this.attackerFaction === 'empire';
    const shieldPrimary = empAttacker ? 0xf59e0b : 0x38bdf8;
    const shieldCore = empAttacker ? 0xfef3c7 : 0xe0f2fe;
    const laserCol = new THREE.Color(empAttacker ? 0xffc44d : 0x38bdf8);

    const fade = t < 0.7 ? (t / 0.7) : (t > this.totalDuration - 1.3 ? Math.max(0, (this.totalDuration - t) / 1.3) : 1.0);
    for (const b of this.buckets.values()) b.mat.uniforms.uFade.value = fade;

    // 0..3.0s 帝国舰队俯冲入阵；19.6s 后幸存残舰调头后撤
    const approachU = Math.min(1, t / 3.0);
    const ease = 1 - Math.pow(1 - approachU, 2.5);
    const retreatAmt = t > 19.6 ? (t - 19.6) * 28 : 0;

    for (const sh of this.ships) {
      if (!sh.alive) continue;

      if (sh.dyingAge >= 0) {
        sh.dyingAge += dtSec;
        // 受创失控微退翻滚 0.26s 后彻底爆炸蒸发！
        sh.pos.addScaledVector(sh.dir, -dtSec * 14);
        if (sh.dyingAge >= 0.26) {
          sh.alive = false;
          this.killedCount++;
          const fireHex = sh.idx % 2 === 0 ? 0xff9b38 : 0xfde047;
          this.spawnFireball(sh.pos, sh.scale * 1.42, fireHex, 0.88);
        }
        continue;
      }

      const satPos = this.satPositions[sh.artemisKillerSatIdx] ?? new THREE.Vector3(0, 100, 0);
      sh.pos.lerpVectors(sh.baseWorldPos, sh.targetWorldPos, ease);
      if (retreatAmt > 0) {
        TMP_VEC.subVectors(sh.pos, satPos).normalize();
        sh.pos.addScaledVector(TMP_VEC, retreatAmt);
        sh.dir.copy(TMP_VEC); // 幸存残舰调头逃逸！
      } else {
        // 微缓前行压迫，舰首紧盯对应女神首饰卫星
        sh.dir.subVectors(satPos, sh.pos).normalize();
        sh.pos.addScaledVector(sh.dir, Math.min(18, Math.max(0, (t - 3.0) * 1.4)));
      }

      // 阶段 5 (13.4s ~ 19.6s)：女神首饰 12 联连续精准点射，逐艘击穿帝国护盾并爆破击毁！
      if (sh.artemisKillTime > 0 && t >= sh.artemisKillTime) {
        sh.dyingAge = 0;
        const fromSat = this.satPositions[sh.artemisKillerSatIdx] ?? satPos;
        this.spawnKillBeam(fromSat, sh.pos, sh.idx % 3 === 0 ? 0xf43f5e : 0x38bdf8, sh.idx % 3 === 0 ? 1.55 : 2.15, 0.42);
        if (!sh.shieldFlashed) {
          sh.shieldFlashed = true;
          this.shields.triggerOneShot({
            pos: sh.pos,
            outwardDir: sh.dir,
            radius: sh.scale * 1.02,
            primaryHex: shieldPrimary,
            coreHex: shieldCore,
            duration: 0.48,
            isFlagship: true,
          });
        }
      }
    }

    // 阶段 1~2 (0.45s ~ 6.4s)：来袭帝国战舰向女神首饰 12 卫星齐射密集金橙激光 → 命中镜面力场后粉紫护盾闪耀 + 戏剧性弯曲偏折！
    if (t >= this.nextArtemisVolleyAt && t < 6.4 && this.satPositions.length > 0) {
      this.nextArtemisVolleyAt = t < 4.2 ? (t + 0.24) : (t + 0.58);
      const aliveList = this.ships.filter((s) => s.alive && s.dyingAge < 0);
      const shots = Math.min(t < 4.2 ? 9 : 3, aliveList.length);
      const inBeamHex = empAttacker ? 0xffbf3c : 0x38bdf8;
      for (let k = 0; k < shots; k++) {
        const shooter = aliveList[Math.floor(Math.random() * aliveList.length)];
        const satPos = this.satPositions[shooter.artemisKillerSatIdx] ?? this.satPositions[0];
        const inDir = satPos.clone().sub(shooter.pos).normalize();
        const side = new THREE.Vector3().crossVectors(inDir, UP_Y);
        if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
        else side.normalize();
        const bendSign = (k % 2 === 0 ? 1 : -1);
        const deflectOut = inDir.clone()
          .addScaledVector(side, bendSign * (0.85 + Math.random() * 0.45))
          .addScaledVector(UP_Y, 0.40 + Math.random() * 0.45)
          .normalize();
        const startPos = shooter.pos.clone().addScaledVector(shooter.dir, shooter.scale * 0.45);
        const shieldHitPt = satPos.clone().addScaledVector(inDir, -13.5);
        const deflectEndPt = satPos.clone().addScaledVector(deflectOut, 76);

        this.incomingLasers.push({
          origin: startPos,
          target: satPos.clone(),
          hitDir: inDir.clone().negate(),
          age: -k * 0.04,
          flightDur: 0.20,
          lingerDur: 0.34,
          impacted: false,
          deflectAround: satPos.clone(),
          deflectOutDir: deflectOut,
          color: laserCol.clone(),
        });

        // 每波中 3 发升级为加粗体积激光束 + 卫星粉紫镜面偏折护盾 + 偏折折射光束（全景一眼看穿“射击 → 护盾偏移”！）
        if (k < 3) {
          this.spawnKillBeam(startPos, shieldHitPt, inBeamHex, 1.15, 0.34);
          this.spawnKillBeam(shieldHitPt, deflectEndPt, 0xe879f9, 1.05, 0.34);
          this.shields.triggerOneShot({
            pos: shieldHitPt,
            outwardDir: inDir.clone().negate(),
            radius: 14.5,
            primaryHex: 0xd946ef,
            coreHex: 0xfef08a,
            duration: 0.56,
            isFlagship: true,
            gridScale: 6.5,
          });
        }
      }
    }
  }

  private stepIncomingLasers(dtSec: number): void {
    let seg = 0;
    const maxSegs = this.laserPosArr.length / 6;

    for (let i = this.incomingLasers.length - 1; i >= 0; i--) {
      const l = this.incomingLasers[i];
      l.age += dtSec;
      if (l.age < 0) continue;
      const total = l.flightDur + l.lingerDur;
      if (l.age >= total) {
        this.incomingLasers.splice(i, 1);
        continue;
      }

      if (!l.impacted && l.age >= l.flightDur) {
        l.impacted = true;
        if (this.mode === 'fortress_hole') {
          this.onFortressImpact?.(l.hitDir, l.target, 0.90 + Math.random() * 0.40);
        }
      }

      const fade = l.age < l.flightDur ? 1.0 : Math.max(0, 1 - (l.age - l.flightDur) / l.lingerDur);
      if (l.deflectAround && l.deflectOutDir) {
        // 弯曲偏折轨迹（来袭帝国激光撞上女神首饰镜面护盾后弧形滑开折射向深空！）
        const shieldR = 13.5;
        const inDir = TMP_FWD.subVectors(l.deflectAround, l.origin).normalize();
        const hitPt = l.deflectAround.clone().addScaledVector(inDir, -shieldR);
        const midPt = l.deflectAround.clone()
          .addScaledVector(l.deflectOutDir, shieldR * 1.15);
        const endPt = l.deflectAround.clone().addScaledVector(l.deflectOutDir, 64);

        const headT = Math.min(1, l.age / (l.flightDur * 1.35));
        const tailT = Math.max(0, (l.age - 0.14) / (total - 0.14));
        const subSegs = 6;
        for (let s = 0; s < subSegs && seg < maxSegs; s++) {
          const u0 = tailT + (headT - tailT) * (s / subSegs);
          const u1 = tailT + (headT - tailT) * ((s + 1) / subSegs);
          const p0 = this.evalDeflectCurve(l.origin, hitPt, midPt, endPt, u0);
          const p1 = this.evalDeflectCurve(l.origin, hitPt, midPt, endPt, u1);
          const o = seg * 6;
          this.laserPosArr[o] = p0.x; this.laserPosArr[o + 1] = p0.y; this.laserPosArr[o + 2] = p0.z;
          this.laserPosArr[o + 3] = p1.x; this.laserPosArr[o + 4] = p1.y; this.laserPosArr[o + 5] = p1.z;
          // 过盾偏折瞬间泛起梦幻金紫炫光！
          const isDeflected = u1 > 0.48;
          const r = isDeflected ? 1.0 : l.color.r;
          const g = isDeflected ? 0.58 : l.color.g;
          const b = isDeflected ? 0.92 : l.color.b;
          this.laserColArr[o] = r * fade;
          this.laserColArr[o + 1] = g * fade;
          this.laserColArr[o + 2] = b * fade;
          this.laserColArr[o + 3] = Math.min(1, r * 1.2) * fade;
          this.laserColArr[o + 4] = Math.min(1, g * 1.2) * fade;
          this.laserColArr[o + 5] = Math.min(1, b * 1.2) * fade;
          seg++;
        }
      } else if (seg < maxSegs) {
        const headT = Math.min(1, l.age / l.flightDur);
        const tailT = Math.max(0, (l.age - 0.12) / (total - 0.12));
        const o = seg * 6;
        this.laserPosArr[o] = THREE.MathUtils.lerp(l.origin.x, l.target.x, tailT);
        this.laserPosArr[o + 1] = THREE.MathUtils.lerp(l.origin.y, l.target.y, tailT);
        this.laserPosArr[o + 2] = THREE.MathUtils.lerp(l.origin.z, l.target.z, tailT);
        this.laserPosArr[o + 3] = THREE.MathUtils.lerp(l.origin.x, l.target.x, headT);
        this.laserPosArr[o + 4] = THREE.MathUtils.lerp(l.origin.y, l.target.y, headT);
        this.laserPosArr[o + 5] = THREE.MathUtils.lerp(l.origin.z, l.target.z, headT);
        this.laserColArr[o] = l.color.r * fade * 0.45;
        this.laserColArr[o + 1] = l.color.g * fade * 0.45;
        this.laserColArr[o + 2] = l.color.b * fade * 0.45;
        this.laserColArr[o + 3] = Math.min(1, l.color.r * 1.25) * fade;
        this.laserColArr[o + 4] = Math.min(1, l.color.g * 1.25) * fade;
        this.laserColArr[o + 5] = Math.min(1, l.color.b * 1.25) * fade;
        seg++;
      }
    }

    this.laserLines.geometry.setDrawRange(0, seg * 2);
    (this.laserLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.laserLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  private evalDeflectCurve(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    u: number,
  ): THREE.Vector3 {
    const out = new THREE.Vector3();
    if (u < 0.48) {
      return out.lerpVectors(p0, p1, u / 0.48);
    }
    const q = (u - 0.48) / 0.52;
    const inv = 1 - q;
    out.set(
      inv * inv * p1.x + 2 * inv * q * p2.x + q * q * p3.x,
      inv * inv * p1.y + 2 * inv * q * p2.y + q * q * p3.y,
      inv * inv * p1.z + 2 * inv * q * p2.z + q * q * p3.z,
    );
    return out;
  }

  private stepKillBeams(dtSec: number): void {
    for (const kb of this.killBeams) {
      if (!kb.active) continue;
      kb.age += dtSec;
      const u = kb.age / kb.duration;
      if (u >= 1) {
        kb.active = false;
        kb.mesh.visible = false;
        continue;
      }
      kb.mat.uniforms.uAlpha.value = u < 0.15 ? (u / 0.15) : Math.pow(1 - (u - 0.15) / 0.85, 1.4);
    }
  }

  private stepFireballs(dtSec: number): void {
    for (const fb of this.fireballs) {
      if (!fb.active) continue;
      fb.age += dtSec;
      const u = fb.age / fb.duration;
      if (u >= 1) {
        fb.active = false;
        fb.mesh.visible = false;
        continue;
      }
      fb.mesh.scale.setScalar(fb.maxScale * (0.26 + Math.pow(u, 0.65) * 1.05));
      fb.mat.uniforms.uProgress.value = u;
    }
  }

  private uploadShipInstances(): void {
    // 清空所有非当前进攻方桶
    for (const b of this.buckets.values()) {
      if (b.faction !== this.attackerFaction || !b.ready) {
        b.mesh.count = 0;
        b.mesh.instanceMatrix.needsUpdate = true;
      }
    }

    const bbBucket = this.buckets.get(`${this.attackerFaction}:battleship`);
    const crBucket = this.buckets.get(`${this.attackerFaction}:cruiser`);
    let bbCount = 0;
    let crCount = 0;

    for (const sh of this.ships) {
      if (!sh.alive) continue;
      const bucket = sh.isCruiser ? crBucket : bbBucket;
      if (!bucket || !bucket.ready) continue;
      const idx = sh.isCruiser ? crCount : bbCount;
      if (idx >= MAX_SHIPS_PER_BUCKET) continue;

      // GLB 归一化后舰首朝局部 -Z，因此局部 +Z = -sh.dir
      TMP_FWD.copy(sh.dir).negate().normalize();
      TMP_RIGHT.crossVectors(UP_Y, TMP_FWD);
      if (TMP_RIGHT.lengthSq() < 1e-4) TMP_RIGHT.set(1, 0, 0);
      else TMP_RIGHT.normalize();
      TMP_UP.crossVectors(TMP_FWD, TMP_RIGHT).normalize();
      TMP_MAT.makeBasis(TMP_RIGHT, TMP_UP, TMP_FWD);
      TMP_QUAT.setFromRotationMatrix(TMP_MAT);

      if (sh.dyingAge >= 0) {
        const qTumble = new THREE.Quaternion().setFromAxisAngle(sh.tumbleAxis, sh.dyingAge * 6.5);
        TMP_QUAT.multiply(qTumble);
      }

      const sc = sh.dyingAge >= 0 ? sh.scale * Math.max(0.35, 1 - sh.dyingAge * 2.2) : sh.scale;
      TMP_SCALE.set(sc, sc, sc);
      TMP_POS.copy(sh.pos);
      TMP_MAT.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
      bucket.mesh.setMatrixAt(idx, TMP_MAT);

      if (sh.isCruiser) crCount++;
      else bbCount++;
    }

    if (bbBucket && bbBucket.ready) {
      bbBucket.mesh.count = bbCount;
      bbBucket.mesh.instanceMatrix.needsUpdate = true;
    }
    if (crBucket && crBucket.ready) {
      crBucket.mesh.count = crCount;
      crBucket.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public reset(): void {
    this.mode = 'idle';
    this.seqTime = 0;
    this.ships.length = 0;
    this.killedCount = 0;
    this.incomingLasers.length = 0;
    this.onFortressImpact = null;
    this.shields.clear();
    for (const fb of this.fireballs) {
      fb.active = false;
      fb.mesh.visible = false;
    }
    for (const kb of this.killBeams) {
      kb.active = false;
      kb.mesh.visible = false;
    }
    this.laserLines.geometry.setDrawRange(0, 0);
    for (const b of this.buckets.values()) {
      b.mesh.count = 0;
      b.mesh.instanceMatrix.needsUpdate = true;
    }
    this.root.visible = false;
  }

  public dispose(): void {
    this.reset();
    this.shields.dispose();
    this.fireballGeo.dispose();
    for (const fb of this.fireballs) fb.mat.dispose();
    this.killBeamGeo.dispose();
    for (const kb of this.killBeams) kb.mat.dispose();
    this.laserLines.geometry.dispose();
    (this.laserLines.material as THREE.Material).dispose();
    for (const b of this.buckets.values()) {
      b.mesh.geometry.dispose();
      b.mat.dispose();
    }
    this.buckets.clear();
  }
}
