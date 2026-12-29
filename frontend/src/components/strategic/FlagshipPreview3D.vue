<template>
  <div class="fp3d-root" :class="faction">
    <div ref="stageRef" class="fp3d-stage"></div>

    <!-- 顶部状态与渲染切换条 -->
    <div class="fp3d-top-bar">
      <div class="fp3d-badge">
        <span class="fp3d-dot" :class="{ loading: loadState === 'loading', failed: loadState === 'failed' }"></span>
        <span>3D 旗舰检视船坞</span>
        <span v-if="loadState === 'ready' && triCount > 0" class="fp3d-tris">
          · {{ triCount.toLocaleString() }} 面
        </span>
        <span v-else-if="loadState === 'loading'" class="fp3d-tris">· 加载中…</span>
        <span v-else-if="loadState === 'failed'" class="fp3d-tris warn">· 加载失败</span>
      </div>

      <div class="fp3d-toolbar">
        <div class="fp3d-mode-seg" role="group" aria-label="渲染模式">
          <button
            type="button"
            class="fp3d-pill"
            :class="{ active: renderMode === 'holo' }"
            title="与 3D 战术战场及星图一致的菲涅尔全息舰体"
            @click="setRenderMode('holo')"
          >
            全息实舰
          </button>
          <button
            type="button"
            class="fp3d-pill"
            :class="{ active: renderMode === 'metal' }"
            title="高光雕琢金属实模，便于近距检视舰桥、炮塔与装甲细节"
            @click="setRenderMode('metal')"
          >
            金属实模
          </button>
        </div>

        <button
          type="button"
          class="fp3d-pill"
          :class="{ active: autoRotate }"
          title="开启或暂停旗舰 360° 缓慢自转（鼠标拖拽时自动暂停）"
          @click="toggleAutoRotate"
        >
          ↻ 自转
        </button>
      </div>
    </div>

    <!-- 中央加载指示（仅在 GLB 初次拉取时短暂出现） -->
    <div v-if="loadState === 'loading'" class="fp3d-loading-mask">
      <div class="fp3d-spinner"></div>
      <span>正在装配旗舰 3D 舰体…</span>
    </div>

    <!-- 底部铭牌 + 快捷视角切换 -->
    <div class="fp3d-bottom-bar">
      <div class="fp3d-nameplate">
        <div class="fp3d-ship-title">
          <strong>{{ flagshipName || '未命名旗舰' }}</strong>
          <span class="fp3d-file-tag">{{ activeFileName || modelFile }}</span>
        </div>
        <div v-if="hullNote" class="fp3d-ship-note">{{ hullNote }}</div>
      </div>

      <div class="fp3d-cam-box">
        <div class="fp3d-cam-presets">
          <button
            v-for="p in CAM_PRESETS"
            :key="p.id"
            type="button"
            class="fp3d-cam-btn"
            :class="{ active: activePreset === p.id }"
            @click="applyCameraPreset(p.id)"
          >
            {{ p.label }}
          </button>
        </div>
        <div class="fp3d-hint">左键 360° 自由旋转 · 滚轮缩放 · 右键平移</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { acquireShipModelByExactFile, type ShipModelReg } from '../../game/three/shipModels';
import type { V2Faction } from '../../game/tacticalV2/types';

type RenderMode = 'holo' | 'metal';
type CamPresetId = 'hero' | 'side' | 'bow' | 'top';

const props = withDefaults(defineProps<{
  modelFile: string;
  flagshipName: string;
  faction: V2Faction;
  hullNote?: string;
}>(), {
  hullNote: '',
});

const CAM_PRESETS: ReadonlyArray<{ id: CamPresetId; label: string }> = [
  { id: 'hero', label: '默认 3/4' },
  { id: 'side', label: '正侧' },
  { id: 'bow', label: '舰首' },
  { id: 'top', label: '俯视' },
];

const stageRef = ref<HTMLDivElement | null>(null);
const renderMode = ref<RenderMode>('holo');
const autoRotate = ref(true);
const activePreset = ref<CamPresetId | 'free'>('hero');
const loadState = ref<'loading' | 'ready' | 'failed'>('loading');
const triCount = ref(0);
const activeFileName = ref('');

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let resizeObserver: ResizeObserver | null = null;
let envRT: THREE.WebGLRenderTarget | null = null;
let rafId = 0;
let pollTimer: number | null = null;
let disposed = false;

// 场景主要节点
let shipPivot: THREE.Group | null = null;
let shipMesh: THREE.Mesh | null = null;
let shipWire: THREE.LineSegments | null = null;
let drydockMat: THREE.ShaderMaterial | null = null;
let rimLight: THREE.DirectionalLight | null = null;
let accentLight: THREE.PointLight | null = null;
let holoMat: THREE.ShaderMaterial | null = null;
let metalMat: THREE.MeshStandardMaterial | null = null;
let wireMat: THREE.LineBasicMaterial | null = null;

// 跟踪当前请求的模型注册项
let currentReg: ShipModelReg | null = null;
let appliedVersion = -1;
let appliedFile = '';
let normalizedRadius = 2.35;

// 相机平滑过渡目标（仅点击视角按钮时激活，用户交互立即打断）
let camTween: {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  t: number;
  duration: number;
} | null = null;

function factionPalette(f: V2Faction) {
  if (f === 'alliance') {
    return {
      holoBase: 0x0b7ec8,
      holoRim: 0xb8eeff,
      wireHex: 0x7dd3fc,
      metalHex: 0x86aac6,
      rimLightHex: 0x38bdf8,
      gridHex: 0x38bdf8,
    };
  }
  return {
    holoBase: 0xc28a2c,
    holoRim: 0xfff0a8,
    wireHex: 0xfde68a,
    metalHex: 0xbac7d8,
    rimLightHex: 0xf5c451,
    gridHex: 0xf5c451,
  };
}

/** 1:1 复刻战术模式 V2 / 星图的高级菲涅尔全息舰体着色器，并补微弱定向高光以增强近景雕琢感 */
function createPreviewHoloMaterial(f: V2Faction): THREE.ShaderMaterial {
  const pal = factionPalette(f);
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(pal.holoBase) },
      uRimColor: { value: new THREE.Color(pal.holoRim) },
      uLightDir: { value: new THREE.Vector3(0.48, 0.80, -0.36).normalize() },
      uCoreAlpha: { value: 0.30 },
      uRimAlpha: { value: 0.92 },
      uRimPower: { value: 1.95 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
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

      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float ndv = abs(dot(N, V));
        float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), uRimPower);
        float diff = 0.56 + 0.44 * clamp(dot(N, uLightDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 H = normalize(uLightDir + V);
        float spec = pow(max(dot(N, H), 0.0), 32.0) * 0.32;
        vec3 col = mix(uBaseColor * diff, uRimColor, fresnel * 0.84) + uRimColor * spec;
        float alpha = clamp(mix(uCoreAlpha, uRimAlpha, fresnel) + spec * 0.18, 0.18, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });
}

/** 舰坞底部径向柔化全息刻度盘（外缘严格高斯衰减至 0.000，绝无生硬实心圆圈） */
function createDrydockReticle(f: V2Faction): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const pal = factionPalette(f);
  const geo = new THREE.PlaneGeometry(8.6, 8.6, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(pal.gridHex) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;

        // 外缘严格平滑衰减至 0.000
        float edgeFade = smoothstep(1.0, 0.22, r) * exp(-r * r * 1.45);

        // 精细同心刻度环 + 径向方位线（仅极细全息投影线）
        float rings = smoothstep(0.013, 0.002, abs(fract(r * 4.0) - 0.5) / 4.0) * step(0.14, r);
        float majorRing = smoothstep(0.012, 0.002, abs(r - 0.56)) + smoothstep(0.010, 0.002, abs(r - 0.30));
        float angle = atan(vUv.y, vUv.x);
        float spokes = smoothstep(0.022, 0.004, abs(sin(angle * 4.0)) * r) * step(0.18, r);
        float fineGridX = smoothstep(0.011, 0.002, abs(fract(vUv.x * 6.0 + 0.5) - 0.5) / 6.0);
        float fineGridY = smoothstep(0.011, 0.002, abs(fract(vUv.y * 6.0 + 0.5) - 0.5) / 6.0);
        float grid = max(fineGridX, fineGridY) * 0.22;

        // 柔和的雷达扫描脉动
        float sweep = exp(-pow((r - fract(uTime * 0.14) * 0.92) * 14.0, 2.0)) * 0.24;

        float intensity = (rings * 0.24 + majorRing * 0.50 + spokes * 0.28 + grid + sweep + 0.04) * edgeFade;
        float alpha = clamp(intensity * 0.58, 0.0, 0.42);
        if (alpha < 0.001) discard;
        gl_FragColor = vec4(uColor * (0.95 + majorRing * 0.35), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -1.18;
  return { mesh, mat };
}

/** 深空背景微星点（严格使用径向高斯圆点 Shader，禁用默认方形 PointsMaterial） */
function createStarDust(): THREE.Points {
  const count = 240;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const tones = new Float32Array(count);
  let s = 918273;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const radius = 16 + rand() * 14;
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    sizes[i] = 1.6 + rand() * 3.0;
    tones[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aTone', new THREE.BufferAttribute(tones, 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aTone;
      varying float vTone;
      void main() {
        vTone = aTone;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (24.0 / max(4.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTone;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float d2 = dot(p, p);
        if (d2 > 1.0) discard;
        float glow = exp(-d2 * 5.2) * smoothstep(1.0, 0.15, sqrt(d2));
        vec3 col = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.92, 0.76), vTone);
        gl_FragColor = vec4(col, glow * 0.65);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geo, mat);
}

/** 烘焙轻量级舰坞金属高光环境贴图（无外部 HDR 依赖，令金属实模质感如实拍船坞） */
function buildDrydockStudioEnv(r: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(r);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060b16);

  const panels: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number]; color: number }> = [
    { pos: [0, 8, -2], rot: [Math.PI / 2, 0, 0], scale: [14, 4], color: 0xfff6e5 },
    { pos: [10, 3, -6], rot: [0, -Math.PI / 2.6, 0], scale: [9, 4], color: 0xffe4b5 },
    { pos: [-10, 2, 5], rot: [0, Math.PI / 2.4, 0], scale: [10, 4], color: 0x7dd3fc },
    { pos: [0, -7, 0], rot: [-Math.PI / 2, 0, 0], scale: [12, 12], color: 0x1e3a5f },
  ];
  for (const p of panels) {
    const g = new THREE.PlaneGeometry(p.scale[0], p.scale[1]);
    const m = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...p.pos);
    mesh.rotation.set(...p.rot);
    envScene.add(mesh);
  }
  const rt = pmrem.fromScene(envScene, 0.035);
  envScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) (mesh.material as THREE.Material).dispose();
  });
  pmrem.dispose();
  return rt;
}

function presetCameraCoords(id: CamPresetId): THREE.Vector3 {
  const d = Math.max(4.20, normalizedRadius * 2.02);
  switch (id) {
    case 'side':
      return new THREE.Vector3(d * 1.06, d * 0.10, 0.0);
    case 'bow':
      return new THREE.Vector3(0.0, d * 0.16, -d * 1.08);
    case 'top':
      return new THREE.Vector3(0.0, d * 1.15, -d * 0.14);
    case 'hero':
    default:
      // 经典 3/4 舰首俯仰雄姿（舰首朝向 -Z，相机位于右前上方）
      return new THREE.Vector3(d * 0.64, d * 0.34, -d * 0.78);
  }
}

function applyCameraPreset(id: CamPresetId, instant = false) {
  activePreset.value = id;
  if (id !== 'hero' && autoRotate.value) {
    autoRotate.value = false;
    if (controls) controls.autoRotate = false;
  }
  if (!camera || !controls) return;
  const endPos = presetCameraCoords(id);
  const endTarget = new THREE.Vector3(0, 0, 0);
  if (instant) {
    camTween = null;
    camera.position.copy(endPos);
    controls.target.copy(endTarget);
    controls.update();
    return;
  }
  camTween = {
    startPos: camera.position.clone(),
    endPos,
    startTarget: controls.target.clone(),
    endTarget,
    t: 0,
    duration: 0.42,
  };
}

function updateFactionMaterials(f: V2Faction) {
  const pal = factionPalette(f);
  if (holoMat) {
    holoMat.uniforms.uBaseColor.value.setHex(pal.holoBase);
    holoMat.uniforms.uRimColor.value.setHex(pal.holoRim);
  }
  if (wireMat) {
    wireMat.color.setHex(pal.wireHex);
  }
  if (metalMat) {
    metalMat.color.setHex(pal.metalHex);
  }
  if (drydockMat) {
    drydockMat.uniforms.uColor.value.setHex(pal.gridHex);
  }
  if (rimLight) {
    rimLight.color.setHex(pal.rimLightHex);
  }
  if (accentLight) {
    accentLight.color.setHex(pal.rimLightHex);
  }
}

function applyRenderModeToMeshes() {
  if (shipMesh) {
    shipMesh.material = renderMode.value === 'holo' ? holoMat! : metalMat!;
  }
  if (shipWire) {
    shipWire.visible = renderMode.value === 'holo';
  }
}

function setRenderMode(mode: RenderMode) {
  renderMode.value = mode;
  applyRenderModeToMeshes();
}

function toggleAutoRotate() {
  autoRotate.value = !autoRotate.value;
  if (controls) controls.autoRotate = autoRotate.value;
}

function clearShipMeshes() {
  if (!shipPivot) return;
  if (shipMesh) {
    shipPivot.remove(shipMesh);
    shipMesh = null;
  }
  if (shipWire) {
    shipPivot.remove(shipWire);
    shipWire = null;
  }
}

function mountReadyShip(reg: ShipModelReg) {
  if (!shipPivot || !reg.geo || !holoMat || !metalMat || !wireMat) return;
  clearShipMeshes();

  // 共享注册表几何（不销毁 reg.geo），按最长轴归一化至 4.65 单位以便全尺寸舰型皆饱满居中
  reg.geo.computeBoundingBox();
  const bb = reg.geo.boundingBox!;
  const size = new THREE.Vector3();
  bb.getSize(size);
  const maxAxis = Math.max(size.x, size.y, size.z, 1e-4);
  const scale = 4.65 / maxAxis;

  shipMesh = new THREE.Mesh(reg.geo, renderMode.value === 'holo' ? holoMat : metalMat);
  shipMesh.scale.setScalar(scale);
  shipPivot.add(shipMesh);

  if (reg.wire) {
    shipWire = new THREE.LineSegments(reg.wire, wireMat);
    shipWire.scale.setScalar(scale);
    shipWire.visible = renderMode.value === 'holo';
    shipPivot.add(shipWire);
  }

  // 根据归一化后的三维包络球半径微调底部刻度盘高度与相机距，避免大翼展/高舰桥穿模
  const halfX = (size.x * scale) * 0.5;
  const halfY = (size.y * scale) * 0.5;
  const halfZ = (size.z * scale) * 0.5;
  normalizedRadius = Math.max(1.85, Math.hypot(halfX, halfY, halfZ));

  if (scene) {
    const reticle = scene.getObjectByName('drydockReticle');
    if (reticle) reticle.position.y = -Math.max(0.72, halfY + 0.34);
  }

  triCount.value = reg.tris ?? Math.round((reg.geo.attributes.position?.count ?? 0) / 3);
  activeFileName.value = reg.baseName || reg.fileName;
  loadState.value = 'ready';
  appliedVersion = reg.version;
  appliedFile = reg.fileName;

  // 每次切换旗舰时平滑回到默认 3/4 雄姿（保留当前自转与渲染模式）
  if (activePreset.value !== 'free') {
    applyCameraPreset(activePreset.value, false);
  } else {
    applyCameraPreset('hero', false);
  }
}

function requestModel(fileName: string) {
  const clean = (fileName || '').trim();
  if (!clean) {
    clearShipMeshes();
    loadState.value = 'failed';
    triCount.value = 0;
    return;
  }
  activeFileName.value = clean;
  const reg = acquireShipModelByExactFile(clean);
  if (!reg) {
    clearShipMeshes();
    loadState.value = 'failed';
    triCount.value = 0;
    currentReg = null;
    return;
  }
  currentReg = reg;
  if (reg.status === 'ready' && reg.geo) {
    if (appliedFile !== reg.fileName || appliedVersion !== reg.version || !shipMesh) {
      mountReadyShip(reg);
    }
  } else if (reg.status === 'failed') {
    clearShipMeshes();
    loadState.value = 'failed';
    triCount.value = 0;
  } else {
    loadState.value = 'loading';
  }
}

function handleResize() {
  const host = stageRef.value;
  if (!host || !renderer || !camera) return;
  const w = Math.max(120, host.clientWidth);
  const h = Math.max(120, host.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

onMounted(() => {
  const host = stageRef.value;
  if (!host) return;

  scene = new THREE.Scene();
  const w = Math.max(240, host.clientWidth || 520);
  const h = Math.max(200, host.clientHeight || 340);

  camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 120);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  envRT = buildDrydockStudioEnv(renderer);
  scene.environment = envRT.texture;

  // 三点影棚级舰坞布光（主光 + 冷蓝补光 + 阵营轮廓背光）
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff7e6, 1.90);
  keyLight.position.set(6, 9, -7);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
  fillLight.position.set(-7, 3, 6);
  scene.add(fillLight);

  const pal = factionPalette(props.faction);
  rimLight = new THREE.DirectionalLight(pal.rimLightHex, 2.25);
  rimLight.position.set(-4, -2, 8);
  scene.add(rimLight);

  accentLight = new THREE.PointLight(pal.rimLightHex, 1.8, 16, 1.6);
  accentLight.position.set(0, -2.2, 0);
  scene.add(accentLight);

  // 背景柔光星点与底部径向淡出全息刻度盘
  scene.add(createStarDust());
  const drydock = createDrydockReticle(props.faction);
  drydock.mesh.name = 'drydockReticle';
  drydockMat = drydock.mat;
  scene.add(drydock.mesh);

  // 共享材质（可无缝切换全息 / 金属实模与阵营色）
  holoMat = createPreviewHoloMaterial(props.faction);
  metalMat = new THREE.MeshStandardMaterial({
    color: pal.metalHex,
    metalness: 0.78,
    roughness: 0.27,
    envMapIntensity: 1.22,
  });
  wireMat = new THREE.LineBasicMaterial({
    color: pal.wireHex,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });

  shipPivot = new THREE.Group();
  scene.add(shipPivot);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = true;
  controls.panSpeed = 0.7;
  controls.rotateSpeed = 0.85;
  controls.minDistance = 1.9;
  controls.maxDistance = 13.5;
  controls.minPolarAngle = 0.08;
  controls.maxPolarAngle = Math.PI - 0.08;
  controls.autoRotate = autoRotate.value;
  controls.autoRotateSpeed = 1.2;

  // 用户手动拖拽/滚轮时立刻接管控制权，不与相机动画或自转抢手
  controls.addEventListener('start', () => {
    camTween = null;
    activePreset.value = 'free';
    if (autoRotate.value) {
      autoRotate.value = false;
      if (controls) controls.autoRotate = false;
    }
  });

  applyCameraPreset('hero', true);
  requestModel(props.modelFile);

  // 轮询异步 GLB 加载状态（每 80ms 极低开销）
  pollTimer = window.setInterval(() => {
    if (disposed || !currentReg) return;
    if (currentReg.status === 'ready' && currentReg.geo) {
      if (appliedFile !== currentReg.fileName || appliedVersion !== currentReg.version || !shipMesh) {
        mountReadyShip(currentReg);
      }
    } else if (currentReg.status === 'failed' && loadState.value !== 'failed') {
      clearShipMeshes();
      loadState.value = 'failed';
      triCount.value = 0;
    }
  }, 80);

  resizeObserver = new ResizeObserver(() => handleResize());
  resizeObserver.observe(host);

  const clock = new THREE.Clock();
  const animate = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const elapsed = clock.elapsedTime;

    if (drydockMat) {
      drydockMat.uniforms.uTime.value = elapsed;
    }

    // 柔和零重力微浮沉，凸显深空舰船体量感
    if (shipPivot) {
      shipPivot.position.y = Math.sin(elapsed * 1.15) * 0.055;
    }

    // 相机视角预设平滑插值
    if (camTween && camera && controls) {
      camTween.t = Math.min(1, camTween.t + dt / camTween.duration);
      const ease = 1 - Math.pow(1 - camTween.t, 3);
      camera.position.lerpVectors(camTween.startPos, camTween.endPos, ease);
      controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, ease);
      if (camTween.t >= 1) camTween = null;
    }

    controls?.update();
    if (renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  };
  animate();
});

watch(() => props.modelFile, (nextFile) => {
  requestModel(nextFile);
});

watch(() => props.faction, (nextFaction) => {
  updateFactionMaterials(nextFaction);
});

onBeforeUnmount(() => {
  disposed = true;
  if (rafId) cancelAnimationFrame(rafId);
  if (pollTimer !== null) window.clearInterval(pollTimer);
  resizeObserver?.disconnect();
  controls?.dispose();

  // 仅销毁本组件自建材质、底座与环境贴图；绝不销毁 shipModelRegistry 共享几何
  clearShipMeshes();
  holoMat?.dispose();
  metalMat?.dispose();
  wireMat?.dispose();
  if (scene) {
    scene.traverse((obj) => {
      if (obj === shipMesh || obj === shipWire) return;
      const mesh = obj as THREE.Mesh | THREE.Points;
      if ((mesh as any).geometry) (mesh as any).geometry.dispose();
      const mat = (mesh as any).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  }
  envRT?.dispose();
  if (renderer) {
    renderer.dispose();
    renderer.domElement.remove();
  }
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
});
</script>

<style scoped>
.fp3d-root {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 280px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid rgba(245, 196, 81, 0.34);
  background:
    radial-gradient(ellipse at 50% 38%, rgba(30, 48, 86, 0.52) 0%, rgba(7, 13, 27, 0.96) 72%, rgba(3, 7, 16, 1) 100%);
  box-shadow: inset 0 0 42px rgba(2, 6, 18, 0.82);
  user-select: none;
}
.fp3d-root.alliance {
  border-color: rgba(56, 189, 248, 0.40);
  background:
    radial-gradient(ellipse at 50% 38%, rgba(14, 52, 92, 0.54) 0%, rgba(6, 14, 28, 0.96) 72%, rgba(3, 7, 16, 1) 100%);
}
.fp3d-stage {
  position: absolute;
  inset: 0;
  cursor: grab;
}
.fp3d-stage:active {
  cursor: grabbing;
}
.fp3d-stage :deep(canvas) {
  display: block;
  width: 100% !important;
  height: 100% !important;
}

.fp3d-top-bar {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  z-index: 3;
}
.fp3d-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 99px;
  background: rgba(6, 12, 26, 0.76);
  border: 1px solid rgba(148, 163, 184, 0.28);
  backdrop-filter: blur(6px);
  font-size: 11px;
  font-weight: 600;
  color: #e2e8f0;
  pointer-events: auto;
}
.fp3d-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #4ade80;
  box-shadow: 0 0 8px rgba(74, 222, 128, 0.75);
}
.fp3d-dot.loading {
  background: #f5c451;
  box-shadow: 0 0 8px rgba(245, 196, 81, 0.8);
}
.fp3d-dot.failed {
  background: #f87171;
  box-shadow: 0 0 8px rgba(248, 113, 113, 0.8);
}
.fp3d-tris {
  color: #94a3b8;
  font-weight: 500;
}
.fp3d-tris.warn {
  color: #fca5a5;
}

.fp3d-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: auto;
}
.fp3d-mode-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 7px;
  background: rgba(6, 12, 26, 0.78);
  border: 1px solid rgba(148, 163, 184, 0.28);
  backdrop-filter: blur(6px);
}
.fp3d-pill {
  padding: 4px 9px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(8, 15, 30, 0.78);
  color: #cbd5e1;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.14s ease;
}
.fp3d-mode-seg .fp3d-pill {
  border-color: transparent;
  background: transparent;
  padding: 3px 8px;
}
.fp3d-pill:hover {
  color: #f8fafc;
  border-color: rgba(245, 196, 81, 0.5);
}
.fp3d-pill.active {
  background: rgba(245, 196, 81, 0.22);
  border-color: rgba(245, 196, 81, 0.72);
  color: #fef08a;
}
.fp3d-root.alliance .fp3d-pill.active {
  background: rgba(56, 189, 248, 0.22);
  border-color: rgba(56, 189, 248, 0.75);
  color: #e0f2fe;
}

.fp3d-loading-mask {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: rgba(5, 10, 22, 0.52);
  color: #cbd5e1;
  font-size: 12px;
  pointer-events: none;
  z-index: 2;
}
.fp3d-spinner {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid rgba(148, 163, 184, 0.24);
  border-top-color: #f5c451;
  animation: fp3d-spin 0.8s linear infinite;
}
.fp3d-root.alliance .fp3d-spinner {
  border-top-color: #38bdf8;
}
@keyframes fp3d-spin {
  to { transform: rotate(360deg); }
}

.fp3d-bottom-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 20px 12px 10px;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 10px;
  background: linear-gradient(transparent, rgba(3, 7, 16, 0.88) 65%);
  pointer-events: none;
  z-index: 3;
}
.fp3d-nameplate {
  min-width: 0;
  flex: 1;
}
.fp3d-ship-title {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.fp3d-ship-title strong {
  font-size: 15px;
  color: #fef08a;
  letter-spacing: 0.03em;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.8);
}
.fp3d-root.alliance .fp3d-ship-title strong {
  color: #bae6fd;
}
.fp3d-file-tag {
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.26);
  color: #94a3b8;
}
.fp3d-ship-note {
  margin-top: 2px;
  font-size: 11px;
  color: #cbd5e1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp3d-cam-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  pointer-events: auto;
  flex-shrink: 0;
}
.fp3d-cam-presets {
  display: flex;
  gap: 4px;
}
.fp3d-cam-btn {
  padding: 3px 7px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(8, 15, 30, 0.82);
  color: #cbd5e1;
  font-size: 10px;
  cursor: pointer;
  transition: all 0.12s ease;
}
.fp3d-cam-btn:hover {
  color: #fff;
  border-color: rgba(245, 196, 81, 0.55);
}
.fp3d-cam-btn.active {
  border-color: #f5c451;
  background: rgba(245, 196, 81, 0.20);
  color: #fef08a;
  font-weight: 700;
}
.fp3d-root.alliance .fp3d-cam-btn.active {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.22);
  color: #e0f2fe;
}
.fp3d-hint {
  font-size: 10px;
  color: #94a3b8;
  letter-spacing: 0.02em;
}
</style>
