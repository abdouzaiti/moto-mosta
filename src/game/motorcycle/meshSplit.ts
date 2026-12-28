import * as THREE from 'three';

export interface BakedMeshData {
  bakedPos: Float32Array;
  bakedNorm: Float32Array | null;
  vCount: number;
  triCount: number;
  indexAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null;
}

export interface ComponentBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tris: number;
  /** 0 = body, 1 = front wheel, 2 = rear wheel, 3 = steering assembly (handlebars/forks/fender/calipers) */
  target: 0 | 1 | 2 | 3;
}

/**
 * Safely bakes vertex positions and normals of a GLB mesh into pure Float32Array buffers
 * transformed by `worldMat`. Handles `KHR_mesh_quantization` (Int16/Int8 normalized attributes)
 * accurately without mutating the source cached template geometry.
 */
export function bakeMeshAttributes(
  srcGeo: THREE.BufferGeometry,
  worldMat: THREE.Matrix4,
): BakedMeshData | null {
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr) return null;

  const vCount = posAttr.count;
  const tmpV = new THREE.Vector3();
  const bakedPos = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i += 1) {
    tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
    const b = i * 3;
    bakedPos[b] = tmpV.x;
    bakedPos[b + 1] = tmpV.y;
    bakedPos[b + 2] = tmpV.z;
  }

  const nAttr = srcGeo.getAttribute('normal');
  let bakedNorm: Float32Array | null = null;
  if (nAttr) {
    bakedNorm = new Float32Array(vCount * 3);
    const tmpN = new THREE.Vector3();
    const normMat = new THREE.Matrix3().getNormalMatrix(worldMat);
    for (let i = 0; i < vCount; i += 1) {
      tmpN.fromBufferAttribute(nAttr, i).applyMatrix3(normMat).normalize();
      const b = i * 3;
      bakedNorm[b] = tmpN.x;
      bakedNorm[b + 1] = tmpN.y;
      bakedNorm[b + 2] = tmpN.z;
    }
  }

  const indexAttr = srcGeo.getIndex();
  const triCount = indexAttr ? indexAttr.count : vCount;
  return { bakedPos, bakedNorm, vCount, triCount, indexAttr };
}

/**
 * Welds split UV seams via a spatial hash grid (default 2000 => 0.5mm tolerance)
 * and partitions a mesh's triangles into unbroken connected components with AABBs.
 */
export function findConnectedComponents(
  data: BakedMeshData,
  weldScale = 2000,
): {
  find: (x: number) => number;
  comps: Map<number, ComponentBounds>;
} {
  const { bakedPos, vCount, triCount, indexAttr } = data;
  const keyMap = new Map<string, number>();
  const parent = new Int32Array(vCount);
  for (let v = 0; v < vCount; v += 1) parent[v] = v;

  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let curr = x;
    while (parent[curr] !== r) {
      const next = parent[curr];
      parent[curr] = r;
      curr = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let v = 0; v < vCount; v += 1) {
    const b = v * 3;
    const k = `${Math.round(bakedPos[b] * weldScale)},${Math.round(bakedPos[b + 1] * weldScale)},${Math.round(bakedPos[b + 2] * weldScale)}`;
    const existing = keyMap.get(k);
    if (existing !== undefined) union(v, existing);
    else keyMap.set(k, v);
  }

  for (let i = 0; i + 2 < triCount; i += 3) {
    const ia = indexAttr ? indexAttr.getX(i) : i;
    const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
    const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;
    union(ia, ib);
    union(ib, ic);
  }

  const comps = new Map<number, ComponentBounds>();
  for (let i = 0; i + 2 < triCount; i += 3) {
    const ia = indexAttr ? indexAttr.getX(i) : i;
    const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
    const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;
    const rootId = find(ia);
    let cb = comps.get(rootId);
    if (!cb) {
      cb = {
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
        tris: 0,
        target: 0,
      };
      comps.set(rootId, cb);
    }
    cb.tris += 1;
    for (let t = 0; t < 3; t += 1) {
      const vi = t === 0 ? ia : t === 1 ? ib : ic;
      const b = vi * 3;
      const vx = bakedPos[b];
      const vy = bakedPos[b + 1];
      const vz = bakedPos[b + 2];
      if (vx < cb.minX) cb.minX = vx;
      if (vx > cb.maxX) cb.maxX = vx;
      if (vy < cb.minY) cb.minY = vy;
      if (vy > cb.maxY) cb.maxY = vy;
      if (vz < cb.minZ) cb.minZ = vz;
      if (vz > cb.maxZ) cb.maxZ = vz;
    }
  }

  return { find, comps };
}

/**
 * Extracts a subset of triangles into a clean Float32 BufferGeometry re-centered
 * around `(pivotX, pivotY, pivotZ)` while preserving all UV / color / tangent attributes.
 */
export function buildSubGeometry(
  data: BakedMeshData,
  srcGeo: THREE.BufferGeometry,
  triIndices: number[],
  pivotX: number,
  pivotY: number,
  pivotZ: number,
): THREE.BufferGeometry {
  const { bakedPos, bakedNorm, vCount } = data;
  const remap = new Int32Array(vCount).fill(-1);
  const kept: number[] = [];
  const newIdx = new Uint32Array(triIndices.length);

  for (let i = 0; i < triIndices.length; i += 1) {
    const oldV = triIndices[i];
    let mapped = remap[oldV];
    if (mapped === -1) {
      mapped = kept.length;
      remap[oldV] = mapped;
      kept.push(oldV);
    }
    newIdx[i] = mapped;
  }

  const nV = kept.length;
  const outGeo = new THREE.BufferGeometry();
  const outPos = new Float32Array(nV * 3);
  for (let k = 0; k < nV; k += 1) {
    const s = kept[k] * 3;
    const d = k * 3;
    outPos[d] = bakedPos[s] - pivotX;
    outPos[d + 1] = bakedPos[s + 1] - pivotY;
    outPos[d + 2] = bakedPos[s + 2] - pivotZ;
  }
  outGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));

  if (bakedNorm) {
    const outNorm = new Float32Array(nV * 3);
    for (let k = 0; k < nV; k += 1) {
      const s = kept[k] * 3;
      const d = k * 3;
      outNorm[d] = bakedNorm[s];
      outNorm[d + 1] = bakedNorm[s + 1];
      outNorm[d + 2] = bakedNorm[s + 2];
    }
    outGeo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  }

  for (const attrName of Object.keys(srcGeo.attributes)) {
    if (attrName === 'position' || attrName === 'normal') continue;
    const srcAttr = srcGeo.getAttribute(attrName);
    if (!srcAttr) continue;
    const sz = srcAttr.itemSize;
    const arr = new Float32Array(nV * sz);
    for (let k = 0; k < nV; k += 1) {
      const vi = kept[k];
      const d = k * sz;
      arr[d] = srcAttr.getX(vi);
      if (sz >= 2) arr[d + 1] = srcAttr.getY(vi);
      if (sz >= 3) arr[d + 2] = srcAttr.getZ(vi);
      if (sz >= 4) arr[d + 3] = srcAttr.getW(vi);
    }
    outGeo.setAttribute(attrName, new THREE.BufferAttribute(arr, sz));
  }

  outGeo.setIndex(new THREE.BufferAttribute(newIdx, 1));
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();
  return outGeo;
}
