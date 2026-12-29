/**
 * strategicV2/gltfAssetCache.ts — 全局共享 GLB 模型异步加载与克隆缓存
 *
 * 避免切换星系、进出低轨视口或在星图复用同一地标/空间站 GLB 时重复下载与解析。
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const sharedLoader = new GLTFLoader();
const sceneCache = new Map<string, Promise<THREE.Group | null>>();

export function loadCachedGltfScene(url: string): Promise<THREE.Group | null> {
  let pending = sceneCache.get(url);
  if (!pending) {
    pending = new Promise<THREE.Group | null>((resolve) => {
      sharedLoader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        () => resolve(null),
      );
    });
    sceneCache.set(url, pending);
  }
  return pending;
}

export async function cloneCachedGltfScene(url: string): Promise<THREE.Group | null> {
  const tpl = await loadCachedGltfScene(url);
  return tpl ? tpl.clone(true) : null;
}
