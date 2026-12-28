import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const BIKER_GLB_URL = '/models/biker.glb';

// Cache raw HTTP ArrayBuffers inside Three.js too so any secondary loaders stay warm.
THREE.Cache.enabled = true;

let sharedLoader: GLTFLoader | null = null;
const templateCache = new Map<string, Promise<THREE.Group>>();
let backgroundPreloadStarted = false;

function getSharedLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    sharedLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedLoader;
}

/**
 * Loads and caches a parsed GLTF scene template by URL.
 * Concurrent requests for the same URL share a single network fetch and parse.
 */
export function loadGlbTemplate(url: string): Promise<THREE.Group> {
  const existing = templateCache.get(url);
  if (existing) {
    return existing;
  }

  const promise = new Promise<THREE.Group>((resolve, reject) => {
    const loader = getSharedLoader();
    loader.load(
      url,
      (gltf) => {
        resolve(gltf.scene);
      },
      undefined,
      (err) => {
        templateCache.delete(url);
        reject(err);
      },
    );
  });

  templateCache.set(url, promise);
  return promise;
}

/**
 * Deep-clones a cached GLTF scene hierarchy with independent materials so live lights,
 * mirrors, paint finishes, and rim colors never bleed across instances, while sharing
 * underlying BufferGeometry and Texture GPU resources.
 */
export function cloneGlbScene(src: THREE.Group): THREE.Group {
  const cloned = src.clone(true);
  const matCache = new Map<THREE.Material, THREE.Material>();

  cloned.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      if (Array.isArray(node.material)) {
        node.material = node.material.map((m) => {
          const existing = matCache.get(m);
          if (existing) return existing;
          const copy = m.clone();
          matCache.set(m, copy);
          return copy;
        });
      } else if (node.material) {
        const existing = matCache.get(node.material);
        if (existing) {
          node.material = existing;
        } else {
          const copy = node.material.clone();
          matCache.set(node.material, copy);
          node.material = copy;
        }
      }
    }
  });

  return cloned;
}

/**
 * Disposes only materials created by `cloneGlbScene`, leaving the cached template's
 * shared BufferGeometry and Texture objects intact for instant bike switching.
 */
export function disposeGlbMaterials(root: THREE.Object3D): void {
  const seen = new Set<THREE.Material>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of mats) {
      if (mat && !seen.has(mat)) {
        seen.add(mat);
        mat.dispose();
      }
    }
  });
}

export interface ClearCoatOverrides {
  clearcoat?: number;
  clearcoatRoughness?: number;
  ior?: number;
  reflectivity?: number;
  envMapIntensity?: number;
}

/**
 * Upgrades a cloned MeshStandardMaterial from a GLB into a true MeshPhysicalMaterial
 * so automotive clear coat actually renders on the GPU while preserving all textures.
 */
export function upgradeStandardToPhysical(
  src: THREE.MeshStandardMaterial,
  overrides: ClearCoatOverrides = {},
): THREE.MeshPhysicalMaterial {
  const phys = new THREE.MeshPhysicalMaterial({
    name: src.name,
    color: src.color.clone(),
    map: src.map,
    normalMap: src.normalMap,
    normalScale: src.normalScale.clone(),
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    aoMap: src.aoMap,
    aoMapIntensity: src.aoMapIntensity,
    emissive: src.emissive.clone(),
    emissiveMap: src.emissiveMap,
    emissiveIntensity: src.emissiveIntensity,
    roughness: src.roughness,
    metalness: src.metalness,
    side: src.side,
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    depthWrite: src.depthWrite,
    vertexColors: src.vertexColors,
    envMapIntensity: overrides.envMapIntensity ?? Math.max(src.envMapIntensity, 1.35),
    clearcoat: overrides.clearcoat ?? 1.0,
    clearcoatRoughness: overrides.clearcoatRoughness ?? 0.04,
    ior: overrides.ior ?? 1.52,
    reflectivity: overrides.reflectivity ?? 1.0,
  });
  return phys;
}

/**
 * Calibrates automotive clear-coat parameters on a paint material for gloss/metallic/matte finishes.
 */
export function applyFinishToClearCoat(
  mat: THREE.MeshPhysicalMaterial,
  finish: 'gloss' | 'metallic' | 'matte',
): void {
  if (finish === 'metallic') {
    mat.metalness = 0.72;
    mat.roughness = 0.17;
    mat.clearcoat = 1.0;
    mat.clearcoatRoughness = 0.04;
    mat.ior = 1.55;
    mat.reflectivity = 1.0;
    mat.envMapIntensity = 1.55;
  } else if (finish === 'gloss') {
    mat.metalness = 0.18;
    mat.roughness = 0.14;
    mat.clearcoat = 1.0;
    mat.clearcoatRoughness = 0.03;
    mat.ior = 1.52;
    mat.reflectivity = 1.0;
    mat.envMapIntensity = 1.45;
  } else {
    // True flat / satin automotive matte — zero clearcoat glass reflection
    mat.metalness = 0.04;
    mat.roughness = 0.85;
    mat.clearcoat = 0.0;
    mat.clearcoatRoughness = 0.9;
    mat.ior = 1.44;
    mat.reflectivity = 0.14;
    mat.envMapIntensity = 0.45;
  }
  mat.needsUpdate = true;
}

/**
 * Loads only the active motorcycle and rider GLBs on entry so other garage bikes
 * remain lazy-loaded on demand without triggering a large startup burst of requests.
 */
export function preloadGameModels(activeBikeUrl?: string): void {
  if (typeof window === 'undefined' || backgroundPreloadStarted) return;
  backgroundPreloadStarted = true;

  if (activeBikeUrl) {
    void loadGlbTemplate(activeBikeUrl).catch(() => {});
  }
  void loadGlbTemplate(BIKER_GLB_URL).catch(() => {});
}

