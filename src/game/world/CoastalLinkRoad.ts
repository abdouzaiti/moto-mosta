import * as THREE from 'three';
import { createSeededRandom, smoothstep } from '../../utils/math';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';
import type { RoadNetwork } from './RoadNetwork';
import type { TerrainSystem } from './TerrainSystem';

export interface CoastalLinkAssets {
  group: THREE.Group;
  nightEmissives: THREE.MeshStandardMaterial[];
  nightLights: THREE.PointLight[];
  dispose: () => void;
}

export interface CoastalLinkFrame {
  x: number;
  y: number;
  z: number;
  tx: number; // Forward tangent along road (generally east/northeast toward Sablettes)
  tz: number;
  rx: number; // Seaward right-hand normal (-tz, tx)
  rz: number;
  yaw: number;
  halfWidth: number;
  dist: number;
}

export interface CoastalMiniParkingZone {
  id: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  yaw: number;
  roadHalfWidth: number;
  bayLength: number; // Length along road tangent
  bayDepth: number; // Depth seaward from road edge
  taperLength: number; // Smooth entry/exit flare transition length
  startDist: number;
  endDist: number;
  midDist: number;
}

/**
 * Samples ordered spline frames along the extended scenic coastal cliff link road
 * BETWEEN Corniche Salamandre (overlaps cleanly at x >= 98) and Rond-Point Sud Sablettes (x <= 596).
 */
export function sampleCoastalLinkFrames(roadNetwork: RoadNetwork): CoastalLinkFrame[] {
  const grandLoop = roadNetwork.splines.find((s) => s.id === 'grand_loop');
  const frames: CoastalLinkFrame[] = [];
  if (!grandLoop) return frames;

  const pts = grandLoop.points;
  const n = pts.length;

  for (let i = 0; i < n; i++) {
    const p = pts[i];
    // Slight intentional overlap with Salamandre end (x = 100) and Rond-Point #1 apron (604, 192, r = 19.8)
    // so there are ZERO gaps between road sections!
    if (p.x < 98 || p.x > 596 || p.z < 190) continue;

    const pPrev = pts[(i - 1 + n) % n];
    const pNext = pts[(i + 1) % n];
    let tx = pNext.x - pPrev.x;
    let tz = pNext.z - pPrev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;

    // Ensure tangent points eastward (+X) so right-hand normal (-tz, tx) points SEAWARD (+Z / south-southeast)
    if (tx < 0) {
      tx = -tx;
      tz = -tz;
    }
    const rx = -tz;
    const rz = tx;

    frames.push({
      x: p.x,
      y: p.y,
      z: p.z,
      tx,
      tz,
      rx,
      rz,
      yaw: Math.atan2(tx, tz),
      halfWidth: grandLoop.widths[i] * 0.5,
      dist: 0,
    });
  }

  frames.sort((a, b) => a.x - b.x);
  let acc = 0;
  for (let i = 0; i < frames.length; i++) {
    if (i > 0) {
      acc += Math.hypot(frames[i].x - frames[i - 1].x, frames[i].z - frames[i - 1].z);
    }
    frames[i].dist = acc;
  }
  return frames;
}

function sampleFrameAtDist(frames: CoastalLinkFrame[], targetD: number): CoastalLinkFrame {
  if (frames.length === 0) {
    return { x: 200, y: 6, z: 260, tx: 1, tz: 0, rx: 0, rz: 1, yaw: Math.PI / 2, halfWidth: 7, dist: 0 };
  }
  if (targetD <= frames[0].dist) return frames[0];
  for (let i = 0; i < frames.length - 1; i++) {
    if (targetD >= frames[i].dist && targetD <= frames[i + 1].dist) {
      const span = Math.max(0.001, frames[i + 1].dist - frames[i].dist);
      const t = (targetD - frames[i].dist) / span;
      const a = frames[i];
      const b = frames[i + 1];
      const tx = a.tx + (b.tx - a.tx) * t;
      const tz = a.tz + (b.tz - a.tz) * t;
      const l = Math.hypot(tx, tz) || 1;
      const ntx = tx / l;
      const ntz = tz / l;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        tx: ntx,
        tz: ntz,
        rx: -ntz,
        rz: ntx,
        yaw: Math.atan2(ntx, ntz),
        halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
        dist: targetD,
      };
    }
  }
  return frames[frames.length - 1];
}

/**
 * Pure geometric layout of the 3 oceanfront mini-parking bays centered on the 3 flat crest plateaus
 * of the extended ~555m Salamandre–Sablettes cliff road.
 * Shared by TerrainSystem (for flat grading + solid wheel physics) and CoastalLinkRoad (3D meshes).
 */
export function computeCoastalLinkMiniParkings(roadNetwork: RoadNetwork): CoastalMiniParkingZone[] {
  const frames = sampleCoastalLinkFrames(roadNetwork);
  if (frames.length < 2) return [];

  const specs = [
    { id: 'mini_parking_west', targetX: 180, bayLength: 38, bayDepth: 12.6, taperLength: 7.5 },
    { id: 'mini_parking_mid', targetX: 340, bayLength: 40, bayDepth: 12.8, taperLength: 7.5 },
    { id: 'mini_parking_east', targetX: 504, bayLength: 38, bayDepth: 12.6, taperLength: 7.5 },
  ];

  const zones: CoastalMiniParkingZone[] = [];
  for (const spec of specs) {
    // Snap cleanly to the spline frame closest to the exact level crest plateau
    let bestFrame = frames[0];
    let bestErr = Infinity;
    for (let i = 0; i < frames.length; i++) {
      const err = Math.abs(frames[i].x - spec.targetX);
      if (err < bestErr) {
        bestErr = err;
        bestFrame = frames[i];
      }
    }
    const midDist = bestFrame.dist;
    const f = sampleFrameAtDist(frames, midDist);
    const centerOff = f.halfWidth + spec.bayDepth * 0.5;
    zones.push({
      id: spec.id,
      centerX: f.x + f.rx * centerOff,
      centerY: f.y,
      centerZ: f.z + f.rz * centerOff,
      tx: f.tx,
      tz: f.tz,
      rx: f.rx,
      rz: f.rz,
      yaw: f.yaw,
      roadHalfWidth: f.halfWidth,
      bayLength: spec.bayLength,
      bayDepth: spec.bayDepth,
      taperLength: spec.taperLength,
      startDist: midDist - spec.bayLength * 0.5,
      endDist: midDist + spec.bayLength * 0.5,
      midDist,
    });
  }
  return zones;
}

/**
 * Procedural continuous red-and-white curb / median stripe texture (eliminates gaps between individual blocks!).
 */
function createRedWhiteCurbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27449);

  // Two alternating 1.6m segments (half red, half crisp white) tiled seamlessly along V
  ctx.fillStyle = '#c42929';
  ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(0, 256, 64, 256);

  // Subtle concrete wear & joint groove lines
  ctx.fillStyle = 'rgba(20, 24, 28, 0.25)';
  ctx.fillRect(0, 0, 64, 4);
  ctx.fillRect(0, 254, 64, 4);
  for (let i = 0; i < 600; i++) {
    const a = rand() * 0.1;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(20,20,20,${a})`;
    ctx.fillRect(rand() * 64, rand() * 512, 3, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural grey cobblestone / cut-stone paver sidewalk texture ("trottoir en pierre gris").
 */
function createGreyStonePaverTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bCtx = b.getContext('2d')!;

  const rand = createSeededRandom(27441);

  ctx.fillStyle = '#4c5157';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#1d1d1d';
  bCtx.fillRect(0, 0, 512, 512);

  const rows = 16;
  const cols = 10;
  const rh = 512 / rows;
  const cw = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (cw * 0.48);
    for (let col = -1; col <= cols; col++) {
      const px = col * cw + stagger;
      const py = r * rh;
      const shade = 116 + Math.floor((rand() - 0.5) * 34);
      const warmTint = Math.floor((rand() - 0.5) * 10);

      ctx.fillStyle = `rgb(${shade + warmTint}, ${shade + Math.floor(warmTint * 0.6)}, ${shade + 4})`;
      ctx.fillRect(px + 2.5, py + 2.5, cw - 5, rh - 5);

      ctx.fillStyle = `rgba(225, 228, 232, ${0.18 + rand() * 0.14})`;
      ctx.fillRect(px + 3.5, py + 3.5, cw - 7, 4);

      for (let g = 0; g < 6; g++) {
        const gs = shade + Math.floor((rand() - 0.5) * 40);
        ctx.fillStyle = `rgba(${gs},${gs},${gs},0.35)`;
        ctx.fillRect(px + 4 + rand() * (cw - 10), py + 4 + rand() * (rh - 10), 4, 3);
      }

      const bVal = 165 + Math.floor((rand() - 0.5) * 55);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(px + 3, py + 3, cw - 6, rh - 6);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Procedural weathered stone-brick masonry texture for the coastal square parapet pillars.
 */
function createStonePillarMasonryTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27618);

  ctx.fillStyle = '#5c5852';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 3;
    const cw = 256 / cols;
    const off = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * cw + off;
      const by = r * rh;
      const base = 112 + Math.floor((rand() - 0.5) * 36);
      const warm = 8 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${base + warm}, ${base + Math.floor(warm * 0.5)}, ${base - 4})`;
      ctx.fillRect(bx + 3, by + 3, cw - 6, rh - 6);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural warm golden Algerian sandstone retaining wall texture.
 */
function createSandstoneWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27909);

  ctx.fillStyle = '#a8926d';
  ctx.fillRect(0, 0, 512, 256);

  const rows = 6;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    let x = -((r % 2) * 32);
    while (x < 512) {
      const w = 52 + Math.floor(rand() * 38);
      const lum = 186 + Math.floor((rand() - 0.5) * 36);
      ctx.fillStyle = `rgb(${lum + 14}, ${lum - 4}, ${lum - 46})`;
      ctx.fillRect(x + 2, r * rh + 2, w - 4, rh - 4);
      x += w;
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Procedural seaside mini-parking asphalt texture with crisp white perpendicular parking stall stripes
 * and angled white zebra chevron markings at the entry/exit tapers.
 */
function createMiniParkingAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27303);

  ctx.fillStyle = '#3b4046';
  ctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 24000; i++) {
    const s = 48 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${s},${s + 1},${s + 3})`;
    ctx.fillRect(rand() * 1024, rand() * 512, 2, 2);
  }

  const dust = ctx.createLinearGradient(0, 460, 0, 512);
  dust.addColorStop(0, 'rgba(182, 172, 152, 0)');
  dust.addColorStop(1, 'rgba(182, 172, 152, 0.28)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 460, 1024, 52);

  ctx.strokeStyle = 'rgba(244, 246, 248, 0.9)';
  ctx.lineWidth = 7;

  ctx.beginPath();
  ctx.moveTo(150, 180);
  ctx.lineTo(874, 180);
  ctx.stroke();

  const stallCount = 8;
  const startX = 160;
  const endX = 864;
  const stepX = (endX - startX) / stallCount;
  for (let i = 0; i <= stallCount; i++) {
    const sx = startX + i * stepX;
    ctx.beginPath();
    ctx.moveTo(sx, 180);
    ctx.lineTo(sx, 480);
    ctx.stroke();
  }

  ctx.lineWidth = 6;
  const drawChevronZone = (x0: number, x1: number, dir: number) => {
    ctx.beginPath();
    ctx.moveTo(x0, 70);
    ctx.lineTo(x1, 140);
    ctx.lineTo(x0, 165);
    ctx.closePath();
    ctx.stroke();

    for (let k = 1; k < 6; k++) {
      const f = k / 6;
      const hx = x0 + (x1 - x0) * f;
      ctx.beginPath();
      ctx.moveTo(hx - dir * 12, 84 + f * 52);
      ctx.lineTo(hx + dir * 12, 156 - f * 14);
      ctx.stroke();
    }
  };
  drawChevronZone(165, 34, -1);
  drawChevronZone(859, 990, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds the extended ~555m undulating curvy coastal cliff road BETWEEN Corniche Salamandre and
 * Rond-Point Sud de Sablettes — 100% WATERTIGHT (ZERO gaps between road, curbs, sidewalks & parkings)
 * and 100% TRAMWAY-FREE:
 * - Continuous lofted low red-and-white highway median divider (zero gaps, zero rails!)
 * - Continuous closed-prism grey cobblestone sidewalk ("trottoir en pierre gris") smoothly flaring
 *   around all 3 oceanfront Mini-Parking Bays with zero skipped triangles or cracks!
 * - Stone-masonry square pillars + 2 continuous horizontal steel sea rails
 * - 3 Oceanfront Mini-Parking Bays with smooth lofted pullover aprons, white stall markings,
 *   rounded red/white-curb divider islands, dual-arm streetlights & royal-blue coastal bins
 * - Continuous closed-prism inland walkway + warm sandstone retaining wall
 * - Dense treeless green grass meadow ("forêt de gazon, pas des arbres")!
 */
export function buildCoastalLinkRoad(
  roadNetwork: RoadNetwork,
  terrain: TerrainSystem,
  textures: ProceduralTexturePack,
  rapier: RapierPhysicsWorld,
  maxAnisotropy = 8,
): CoastalLinkAssets {
  const group = new THREE.Group();
  group.name = 'RouteCotiereSalamandreSablettes';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const nightEmissives: THREE.MeshStandardMaterial[] = [];
  const nightLights: THREE.PointLight[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return t;
  };

  const frames = sampleCoastalLinkFrames(roadNetwork);
  const miniParkings = computeCoastalLinkMiniParkings(roadNetwork);

  if (frames.length < 2) {
    return {
      group,
      nightEmissives,
      nightLights,
      dispose: () => {
        geometries.forEach((g) => g.dispose());
        materials.forEach((m) => m.dispose());
        ownedTextures.forEach((t) => t.dispose());
      },
    };
  }

  const totalLen = frames[frames.length - 1].dist;

  // Textures & PBR Materials
  const stonePaver = createGreyStonePaverTexture(maxAnisotropy);
  trackTex(stonePaver.map);
  trackTex(stonePaver.bumpMap);
  const redWhiteCurbTex = trackTex(createRedWhiteCurbTexture(maxAnisotropy));
  const pillarMasonryTex = trackTex(createStonePillarMasonryTexture(maxAnisotropy));
  const sandstoneWallTex = trackTex(createSandstoneWallTexture(maxAnisotropy));
  const parkingAsphaltTex = trackTex(createMiniParkingAsphaltTexture(maxAnisotropy));

  const greyPaverMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: stonePaver.map,
      bumpMap: stonePaver.bumpMap,
      bumpScale: 0.08,
      roughness: 0.86,
      metalness: 0.03,
    }),
  );
  const redWhiteRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: redWhiteCurbTex,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  const pillarStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: pillarMasonryTex,
      bumpMap: textures.terrainDetailBump,
      bumpScale: 0.12,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const stoneCapMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xaeb3b8, roughness: 0.82, metalness: 0.04 }),
  );
  const cliffRetainingMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.mountainRockMap,
      color: 0xa99e8e,
      roughness: 0.94,
    }),
  );
  const sandstoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sandstoneWallTex,
      bumpMap: textures.terrainDetailBump,
      bumpScale: 0.14,
      roughness: 0.88,
    }),
  );
  const pulloverAsphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.04,
      roughness: 0.84,
      metalness: 0.05,
    }),
  );
  const parkingOverlayMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: parkingAsphaltTex,
      roughness: 0.82,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const redCurbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc22a2a, roughness: 0.78 }));
  const whiteCurbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.78 }));
  const whiteStripeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf5f6f8, roughness: 0.65 }));
  const greyRailMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x737d87, metalness: 0.65, roughness: 0.42 }),
  );
  const poleMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.76, roughness: 0.32 }),
  );
  const darkLampBodyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x262c34, metalness: 0.55, roughness: 0.45 }),
  );
  const blueBinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.42, metalness: 0.12 }),
  );
  const lampGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5db,
      emissive: 0xffd78c,
      emissiveIntensity: 0.5,
    }),
  );
  nightEmissives.push(lampGlowMat);

  const dummy = new THREE.Object3D();

  const addInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    castShadow = false,
    colors?: THREE.Color[],
  ) => {
    if (mats.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => {
      im.setMatrixAt(i, m);
      if (colors && colors[i]) im.setColorAt(i, colors[i]);
    });
    im.instanceMatrix.needsUpdate = true;
    if (colors && im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = castShadow;
    im.receiveShadow = true;
    group.add(im);
  };

  /**
   * Smooth seaward flare offset (0..bayDepth) around all 3 Mini-Parking Bays so the grey stone sidewalk
   * and pullover asphalt transition seamlessly with ZERO skipped triangles and ZERO cracks!
   */
  const getSeawardFlare = (d: number): number => {
    let flare = 0;
    for (let i = 0; i < miniParkings.length; i++) {
      const pk = miniParkings[i];
      if (d >= pk.startDist - pk.taperLength && d <= pk.endDist + pk.taperLength) {
        const enter = smoothstep(pk.startDist - pk.taperLength, pk.startDist, d);
        const exit = 1 - smoothstep(pk.endDist, pk.endDist + pk.taperLength, d);
        flare = Math.max(flare, Math.min(enter, exit) * pk.bayDepth);
      }
    }
    return flare;
  };

  const isInParkingOpening = (d: number, pad = 1.5): boolean =>
    miniParkings.some((p) => d >= p.startDist - p.taperLength - pad && d <= p.endDist + p.taperLength + pad);

  // Dense uniform arc-length samples (~1.8m step) so every curve, climb & parking flare is razor-smooth!
  const denseFrames: CoastalLinkFrame[] = [];
  const sampleStep = 1.8;
  for (let d = 0; d < totalLen; d += sampleStep) {
    denseFrames.push(sampleFrameAtDist(frames, d));
  }
  denseFrames.push(sampleFrameAtDist(frames, totalLen));

  /**
   * Helper: builds a solid 3-face extruded trapezoidal curb/median ribbon along a range of frames
   * (left vertical riser -> top flat cap -> right vertical riser), with ZERO gaps between segments!
   */
  const buildContinuousCurbRibbon = (
    sampleList: CoastalLinkFrame[],
    offsetFn: (f: CoastalLinkFrame) => number,
    halfW: number,
    botLift: number,
    topLift: number,
    mat: THREE.Material,
    vRepeatMeters: number,
  ) => {
    const n = sampleList.length;
    if (n < 2) return;
    // 4 cross-section vertices per sample:
    // 0: left bottom (-halfW, botLift)
    // 1: left top    (-halfW, topLift)
    // 2: right top   (+halfW, topLift)
    // 3: right bottom(+halfW, botLift)
    const pos = new Float32Array(n * 4 * 3);
    const uv = new Float32Array(n * 4 * 2);
    const idx: number[] = [];

    for (let i = 0; i < n; i++) {
      const f = sampleList[i];
      const cOff = offsetFn(f);
      const lOff = cOff - halfW;
      const rOff = cOff + halfW;
      const vBase = i * 4;
      const vCoord = f.dist / vRepeatMeters;

      const lx = f.x + f.rx * lOff;
      const lz = f.z + f.rz * lOff;
      const rx = f.x + f.rx * rOff;
      const rz = f.z + f.rz * rOff;

      // 0: left bottom
      pos[vBase * 3] = lx;
      pos[vBase * 3 + 1] = f.y + botLift;
      pos[vBase * 3 + 2] = lz;
      uv[vBase * 2] = 0;
      uv[vBase * 2 + 1] = vCoord;

      // 1: left top
      pos[(vBase + 1) * 3] = lx;
      pos[(vBase + 1) * 3 + 1] = f.y + topLift;
      pos[(vBase + 1) * 3 + 2] = lz;
      uv[(vBase + 1) * 2] = 0.25;
      uv[(vBase + 1) * 2 + 1] = vCoord;

      // 2: right top
      pos[(vBase + 2) * 3] = rx;
      pos[(vBase + 2) * 3 + 1] = f.y + topLift;
      pos[(vBase + 2) * 3 + 2] = rz;
      uv[(vBase + 2) * 2] = 0.75;
      uv[(vBase + 2) * 2 + 1] = vCoord;

      // 3: right bottom
      pos[(vBase + 3) * 3] = rx;
      pos[(vBase + 3) * 3 + 1] = f.y + botLift;
      pos[(vBase + 3) * 3 + 2] = rz;
      uv[(vBase + 3) * 2] = 1;
      uv[(vBase + 3) * 2 + 1] = vCoord;

      if (i < n - 1) {
        const a0 = vBase;
        const a1 = vBase + 1;
        const a2 = vBase + 2;
        const a3 = vBase + 3;
        const b0 = vBase + 4;
        const b1 = vBase + 5;
        const b2 = vBase + 6;
        const b3 = vBase + 7;
        // Left face (-r outward): (a0, a1, b0, a1, b1, b0)
        idx.push(a0, a1, b0, a1, b1, b0);
        // Top face (+Y upward): (a1, a2, b1, a2, b2, b1)
        idx.push(a1, a2, b1, a2, b2, b1);
        // Right face (+r outward): (a2, a3, b2, a3, b3, b2)
        idx.push(a2, a3, b2, a3, b3, b2);
      }
    }

    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // =========================================================================
  // 1. CONTINUOUS LOW RED-AND-WHITE CENTER HIGHWAY DIVIDER + WHITE CURBS + LANE DASHES
  //    (Zero gaps between curb blocks, ZERO tramway tracks!)
  // =========================================================================
  // Sleek low continuous center painted highway divider (starts 8m past Salamandre, stops 14m before Rond-Point #1)
  const medianFrames = denseFrames.filter((f) => f.dist >= 8 && f.dist <= totalLen - 14);
  buildContinuousCurbRibbon(medianFrames, () => 0, 0.24, -0.02, 0.14, redWhiteRibbonMat, 3.0);

  // Continuous inland crisp white roadside curb (overlapping road edge cleanly — zero crack!)
  buildContinuousCurbRibbon(denseFrames, (f) => -(f.halfWidth - 0.04), 0.18, -0.25, 0.24, whiteCurbMat, 3.0);

  // Continuous seaward red-and-white curbs ONLY outside the 3 mini-parking openings
  let curRun: CoastalLinkFrame[] = [];
  for (let i = 0; i < denseFrames.length; i++) {
    const f = denseFrames[i];
    if (!isInParkingOpening(f.dist, -0.5)) {
      curRun.push(f);
    } else if (curRun.length >= 2) {
      buildContinuousCurbRibbon(curRun, (fr) => fr.halfWidth - 0.04, 0.18, -0.25, 0.24, redWhiteRibbonMat, 3.0);
      curRun = [];
    } else {
      curRun = [];
    }
  }
  if (curRun.length >= 2) {
    buildContinuousCurbRibbon(curRun, (fr) => fr.halfWidth - 0.04, 0.18, -0.25, 0.24, redWhiteRibbonMat, 3.0);
  }

  // Crisp dashed white carriageway lane dividers on both sides of the central divider
  const laneDashMats: THREE.Matrix4[] = [];
  for (let d = 6; d < totalLen - 10; d += 6.2) {
    const f = sampleFrameAtDist(frames, d);
    const fNext = sampleFrameAtDist(frames, Math.min(totalLen, d + 2.6));
    const slopePitch = -Math.atan2(fNext.y - f.y, 2.6);
    for (const side of [-1, 1]) {
      const laneOff = side * (f.halfWidth * 0.52);
      dummy.position.set(f.x + f.rx * laneOff, f.y + 0.105, f.z + f.rz * laneOff);
      dummy.rotation.set(slopePitch, f.yaw, 0, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      laneDashMats.push(dummy.matrix.clone());
    }
  }
  const laneDashGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.02, 2.6));
  addInstanced(laneDashGeo, whiteStripeMat, laneDashMats, false);

  // =========================================================================
  // 2. WATERTIGHT SEAWARD GREY COBBLESTONE SIDEWALK ("TROTTOIR EN PIERRE GRIS")
  //    + SMOOTHLY FLARED PULLOVER ASPHALT APRONS + SOLID CLIFF SEAWALL
  //    (ONE unbroken 4-vertex closed prism — ZERO skipped triangles, ZERO gaps!)
  // =========================================================================
  const SEA_WALK_WIDTH = 4.4;
  const INLAND_WALK_WIDTH = 2.2;

  const buildWatertightSeawardSidewalkAndCliff = () => {
    const n = denseFrames.length;
    // Closed prism:
    // Inner vertical curb face (faces road -r): (inOff, wy - 0.65) -> (inOff, wy)
    // Top cobblestone deck (faces +Y):          (inOff, wy) -> (outOff, wy)
    // Outer cliff seawall (faces sea +r):       (outOff, wy) -> (outOff + 2.4, wy - 11.5)
    const innerCurbPos = new Float32Array(n * 2 * 3);
    const innerCurbUv = new Float32Array(n * 2 * 2);
    const innerCurbIdx: number[] = [];

    const walkPos = new Float32Array(n * 2 * 3);
    const walkUv = new Float32Array(n * 2 * 2);
    const walkIdx: number[] = [];

    const cliffPos = new Float32Array(n * 2 * 3);
    const cliffUv = new Float32Array(n * 2 * 2);
    const cliffIdx: number[] = [];

    for (let i = 0; i < n; i++) {
      const f = denseFrames[i];
      const flare = getSeawardFlare(f.dist);
      // Overlap -0.22m under road/parking asphalt so ZERO seam or crack can ever open!
      const inOff = f.halfWidth - 0.22 + flare;
      const outOff = inOff + SEA_WALK_WIDTH;
      const wy = f.y + 0.22;
      const v = i * 2;

      const ix = f.x + f.rx * inOff;
      const iz = f.z + f.rz * inOff;
      const ox = f.x + f.rx * outOff;
      const oz = f.z + f.rz * outOff;

      // Inner vertical stone curb riser dropping -0.65m into asphalt/ground (faces -r toward road)
      innerCurbPos[v * 3] = ix;
      innerCurbPos[v * 3 + 1] = wy - 0.65;
      innerCurbPos[v * 3 + 2] = iz;
      innerCurbPos[(v + 1) * 3] = ix;
      innerCurbPos[(v + 1) * 3 + 1] = wy;
      innerCurbPos[(v + 1) * 3 + 2] = iz;

      innerCurbUv[v * 2] = 0;
      innerCurbUv[v * 2 + 1] = f.dist / 3.2;
      innerCurbUv[(v + 1) * 2] = 0.25;
      innerCurbUv[(v + 1) * 2 + 1] = f.dist / 3.2;

      // Top grey cobblestone sidewalk (faces +Y)
      walkPos[v * 3] = ix;
      walkPos[v * 3 + 1] = wy;
      walkPos[v * 3 + 2] = iz;
      walkPos[(v + 1) * 3] = ox;
      walkPos[(v + 1) * 3 + 1] = wy;
      walkPos[(v + 1) * 3 + 2] = oz;

      walkUv[v * 2] = 0;
      walkUv[v * 2 + 1] = f.dist / 3.4;
      walkUv[(v + 1) * 2] = SEA_WALK_WIDTH / 3.4;
      walkUv[(v + 1) * 2 + 1] = f.dist / 3.4;

      // Outer cliff seawall dropping -11.5m into rocky sea cliff (faces +r seaward)
      cliffPos[v * 3] = ox;
      cliffPos[v * 3 + 1] = wy;
      cliffPos[v * 3 + 2] = oz;
      cliffPos[(v + 1) * 3] = f.x + f.rx * (outOff + 2.4);
      cliffPos[(v + 1) * 3 + 1] = wy - 11.5;
      cliffPos[(v + 1) * 3 + 2] = f.z + f.rz * (outOff + 2.4);

      cliffUv[v * 2] = f.dist / 11;
      cliffUv[v * 2 + 1] = 1;
      cliffUv[(v + 1) * 2] = f.dist / 11;
      cliffUv[(v + 1) * 2 + 1] = 0;

      if (i < n - 1) {
        const a = v;
        const b = v + 1;
        const c = v + 2;
        const dIdx = v + 3;
        // Continuous! NEVER skip triangles across parking bays!
        innerCurbIdx.push(a, b, c, b, dIdx, c);
        walkIdx.push(a, b, c, b, dIdx, c);
        cliffIdx.push(a, b, c, b, dIdx, c);
      }
    }

    const mkRibbon = (pos: Float32Array, uv: Float32Array, idx: number[], mat: THREE.Material) => {
      const geo = trackGeo(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    mkRibbon(innerCurbPos, innerCurbUv, innerCurbIdx, greyPaverMat);
    mkRibbon(walkPos, walkUv, walkIdx, greyPaverMat);
    mkRibbon(cliffPos, cliffUv, cliffIdx, cliffRetainingMat);

    // Loft watertight pullover dark-asphalt aprons directly along each mini-parking flare range
    // so there is ZERO gap between the main curved highway ribbon and the flared grey stone sidewalk!
    for (const pk of miniParkings) {
      const pkFrames = denseFrames.filter(
        (f) => f.dist >= pk.startDist - pk.taperLength - 2.0 && f.dist <= pk.endDist + pk.taperLength + 2.0,
      );
      if (pkFrames.length < 2) continue;
      const m = pkFrames.length;
      const pPos = new Float32Array(m * 2 * 3);
      const pUv = new Float32Array(m * 2 * 2);
      const pIdx: number[] = [];

      for (let i = 0; i < m; i++) {
        const f = pkFrames[i];
        const flare = Math.max(0.25, getSeawardFlare(f.dist));
        const inOff = f.halfWidth - 0.45; // Tucked cleanly under highway asphalt
        const outOff = f.halfWidth + flare + 0.45; // Tucked cleanly under grey stone sidewalk
        const py = f.y + 0.085;
        const v = i * 2;

        pPos[v * 3] = f.x + f.rx * inOff;
        pPos[v * 3 + 1] = py;
        pPos[v * 3 + 2] = f.z + f.rz * inOff;

        pPos[(v + 1) * 3] = f.x + f.rx * outOff;
        pPos[(v + 1) * 3 + 1] = py;
        pPos[(v + 1) * 3 + 2] = f.z + f.rz * outOff;

        pUv[v * 2] = 0;
        pUv[v * 2 + 1] = f.dist / 8;
        pUv[(v + 1) * 2] = (outOff - inOff) / 8;
        pUv[(v + 1) * 2 + 1] = f.dist / 8;

        if (i < m - 1) {
          const a = v;
          const b = v + 1;
          const c = v + 2;
          const dIdx = v + 3;
          pIdx.push(a, b, c, b, dIdx, c);
        }
      }
      mkRibbon(pPos, pUv, pIdx, pulloverAsphaltMat);
    }
  };
  buildWatertightSeawardSidewalkAndCliff();

  // Watertight inland stone walkway + low warm Algerian sandstone retaining wall (closed prism!)
  const buildInlandSandstoneWall = () => {
    const n = denseFrames.length;
    const curbPos = new Float32Array(n * 2 * 3);
    const curbUv = new Float32Array(n * 2 * 2);
    const curbIdx: number[] = [];

    const walkPos = new Float32Array(n * 2 * 3);
    const walkUv = new Float32Array(n * 2 * 2);
    const walkIdx: number[] = [];

    const wallPos = new Float32Array(n * 2 * 3);
    const wallUv = new Float32Array(n * 2 * 2);
    const wallIdx: number[] = [];

    const topPos = new Float32Array(n * 2 * 3);
    const topUv = new Float32Array(n * 2 * 2);
    const topIdx: number[] = [];

    const backPos = new Float32Array(n * 2 * 3);
    const backUv = new Float32Array(n * 2 * 2);
    const backIdx: number[] = [];

    for (let i = 0; i < n; i++) {
      const f = denseFrames[i];
      // Overlap -0.22m under road edge for ZERO crack!
      const innerRoadOff = f.halfWidth - 0.22;
      const wallOff = f.halfWidth + INLAND_WALK_WIDTH;
      const wy = f.y + 0.2;
      const wallTopY = wy + 1.15;
      const v = i * 2;

      // Solid inner vertical curb face facing road (+r)
      curbPos[v * 3] = f.x - f.rx * innerRoadOff;
      curbPos[v * 3 + 1] = wy - 0.65;
      curbPos[v * 3 + 2] = f.z - f.rz * innerRoadOff;
      curbPos[(v + 1) * 3] = f.x - f.rx * innerRoadOff;
      curbPos[(v + 1) * 3 + 1] = wy;
      curbPos[(v + 1) * 3 + 2] = f.z - f.rz * innerRoadOff;
      curbUv[v * 2] = 0;
      curbUv[v * 2 + 1] = f.dist / 3.4;
      curbUv[(v + 1) * 2] = 0.25;
      curbUv[(v + 1) * 2 + 1] = f.dist / 3.4;

      // Flat grey stone inland walkway (facing +Y)
      walkPos[v * 3] = f.x - f.rx * (wallOff + 0.15);
      walkPos[v * 3 + 1] = wy;
      walkPos[v * 3 + 2] = f.z - f.rz * (wallOff + 0.15);
      walkPos[(v + 1) * 3] = f.x - f.rx * innerRoadOff;
      walkPos[(v + 1) * 3 + 1] = wy;
      walkPos[(v + 1) * 3 + 2] = f.z - f.rz * innerRoadOff;
      walkUv[v * 2] = 0;
      walkUv[v * 2 + 1] = f.dist / 3.4;
      walkUv[(v + 1) * 2] = INLAND_WALK_WIDTH / 3.4;
      walkUv[(v + 1) * 2 + 1] = f.dist / 3.4;

      // Front face of low sandstone retaining wall facing road (+r)
      wallPos[v * 3] = f.x - f.rx * wallOff;
      wallPos[v * 3 + 1] = wy - 0.35;
      wallPos[v * 3 + 2] = f.z - f.rz * wallOff;
      wallPos[(v + 1) * 3] = f.x - f.rx * (wallOff + 0.14);
      wallPos[(v + 1) * 3 + 1] = wallTopY;
      wallPos[(v + 1) * 3 + 2] = f.z - f.rz * (wallOff + 0.14);
      wallUv[v * 2] = f.dist / 4.2;
      wallUv[v * 2 + 1] = 0;
      wallUv[(v + 1) * 2] = f.dist / 4.2;
      wallUv[(v + 1) * 2 + 1] = 1;

      // Sandstone wall coping cap top (facing +Y)
      topPos[v * 3] = f.x - f.rx * (wallOff + 0.8);
      topPos[v * 3 + 1] = wallTopY;
      topPos[v * 3 + 2] = f.z - f.rz * (wallOff + 0.8);
      topPos[(v + 1) * 3] = f.x - f.rx * (wallOff + 0.14);
      topPos[(v + 1) * 3 + 1] = wallTopY;
      topPos[(v + 1) * 3 + 2] = f.z - f.rz * (wallOff + 0.14);
      topUv[v * 2] = 0;
      topUv[v * 2 + 1] = f.dist / 4;
      topUv[(v + 1) * 2] = 1;
      topUv[(v + 1) * 2 + 1] = f.dist / 4;

      // Back face of retaining wall dropping into hillside (facing inland -r) so nothing ever floats
      backPos[v * 3] = f.x - f.rx * (wallOff + 0.8);
      backPos[v * 3 + 1] = wy - 3.2;
      backPos[v * 3 + 2] = f.z - f.rz * (wallOff + 0.8);
      backPos[(v + 1) * 3] = f.x - f.rx * (wallOff + 0.8);
      backPos[(v + 1) * 3 + 1] = wallTopY;
      backPos[(v + 1) * 3 + 2] = f.z - f.rz * (wallOff + 0.8);
      backUv[v * 2] = f.dist / 4.2;
      backUv[v * 2 + 1] = 0;
      backUv[(v + 1) * 2] = f.dist / 4.2;
      backUv[(v + 1) * 2 + 1] = 1;

      if (i < n - 1) {
        const a = v;
        const b = v + 1;
        const c = v + 2;
        const dIdx = v + 3;
        curbIdx.push(a, c, b, b, c, dIdx); // Faces +r (toward road)
        walkIdx.push(a, b, c, b, dIdx, c); // Faces +Y
        wallIdx.push(a, c, b, b, c, dIdx); // Faces +r (toward road)
        topIdx.push(a, b, c, b, dIdx, c); // Faces +Y
        backIdx.push(a, b, c, b, dIdx, c); // Faces -r (toward grass meadow)
      }
    }

    const mkMesh = (pos: Float32Array, uv: Float32Array, idx: number[], mat: THREE.Material) => {
      const geo = trackGeo(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    mkMesh(curbPos, curbUv, curbIdx, greyPaverMat);
    mkMesh(walkPos, walkUv, walkIdx, greyPaverMat);
    mkMesh(wallPos, wallUv, wallIdx, sandstoneMat);
    mkMesh(topPos, topUv, topIdx, stoneCapMat);
    mkMesh(backPos, backUv, backIdx, sandstoneMat);
  };
  buildInlandSandstoneWall();

  // =========================================================================
  // 3. CONTINUOUS STONE MASONRY SQUARE PILLARS + 2 HORIZONTAL METAL SEA RAILS
  //    (Smoothly wraps around all 3 mini-parking flares with ZERO missing rails!)
  // =========================================================================
  const pillarBodyGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.92, 0.72));
  const pillarCapGeo = trackGeo(new THREE.BoxGeometry(0.86, 0.14, 0.86));
  const railTubeGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1.0, 8));
  railTubeGeo.rotateX(Math.PI / 2);

  const pillarBodyMats: THREE.Matrix4[] = [];
  const pillarCapMats: THREE.Matrix4[] = [];
  const seaRailMats: THREE.Matrix4[] = [];

  const pillarStep = 4.6;
  const pillarPts: { x: number; y: number; z: number; yaw: number }[] = [];
  for (let d = 2; d <= totalLen - 2; d += pillarStep) {
    const f = sampleFrameAtDist(frames, d);
    const flare = getSeawardFlare(d);
    const railOff = f.halfWidth - 0.22 + flare + SEA_WALK_WIDTH - 0.55;
    pillarPts.push({
      x: f.x + f.rx * railOff,
      y: f.y + 0.22,
      z: f.z + f.rz * railOff,
      yaw: f.yaw,
    });
  }

  for (let i = 0; i < pillarPts.length; i++) {
    const p = pillarPts[i];
    dummy.position.set(p.x, p.y + 0.46, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pillarBodyMats.push(dummy.matrix.clone());

    dummy.position.set(p.x, p.y + 0.98, p.z);
    dummy.updateMatrix();
    pillarCapMats.push(dummy.matrix.clone());

    if (i < pillarPts.length - 1) {
      const nxt = pillarPts[i + 1];
      const segDx = nxt.x - p.x;
      const segDy = nxt.y - p.y;
      const segDz = nxt.z - p.z;
      const horizLen = Math.hypot(segDx, segDz);
      const totalSegLen = Math.hypot(horizLen, segDy);
      const segYaw = Math.atan2(segDx, segDz);
      const segPitch = -Math.atan2(segDy, Math.max(0.01, horizLen));

      for (const rh of [0.44, 0.78]) {
        dummy.position.set((p.x + nxt.x) * 0.5, (p.y + nxt.y) * 0.5 + rh, (p.z + nxt.z) * 0.5);
        dummy.rotation.set(segPitch, segYaw, 0, 'YXZ');
        dummy.scale.set(1, 1, totalSegLen + 0.12);
        dummy.updateMatrix();
        seaRailMats.push(dummy.matrix.clone());
      }

      if (i % 3 === 0) {
        rapier.addStaticBox({
          x: (p.x + nxt.x) * 0.5,
          y: (p.y + nxt.y) * 0.5 + 1.0,
          z: (p.z + nxt.z) * 0.5,
          hx: 0.55,
          hy: 1.5,
          hz: 7.4,
          rotY: segYaw,
        });
      }
    }
  }

  addInstanced(pillarBodyGeo, pillarStoneMat, pillarBodyMats, true);
  addInstanced(pillarCapGeo, stoneCapMat, pillarCapMats, true);
  addInstanced(railTubeGeo, greyRailMat, seaRailMats, false);

  // =========================================================================
  // 4. 3 SEASIDE MINI-PARKING BAYS ("DES MINI PARKING AU BORD DE LA MER")
  // =========================================================================
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.13, 8.6, 8));
  const armGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.06, 2.2, 6));
  armGeo.rotateZ(Math.PI / 2);
  const lampHeadGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.12, 0.3));
  const lampLensGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.06, 0.22));
  const poleBaseGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.36, 8));

  const addDualArmCoastalPole = (x: number, y: number, z: number, yaw: number, withLight: boolean) => {
    const pg = new THREE.Group();
    pg.position.set(x, y, z);
    pg.rotation.y = yaw;

    const base = new THREE.Mesh(poleBaseGeo, stoneCapMat);
    base.position.y = 0.18;
    pg.add(base);

    const mast = new THREE.Mesh(poleGeo, poleMetalMat);
    mast.position.y = 4.3;
    mast.castShadow = true;
    pg.add(mast);

    const armConfigs = [
      { dir: 1, h: 8.35 },
      { dir: -1, h: 7.45 },
    ];
    for (const ac of armConfigs) {
      const arm = new THREE.Mesh(armGeo, poleMetalMat);
      arm.position.set(ac.dir * 1.05, ac.h, 0);
      arm.rotation.z = ac.dir * 0.12;
      pg.add(arm);

      const head = new THREE.Mesh(lampHeadGeo, darkLampBodyMat);
      head.position.set(ac.dir * 2.15, ac.h + 0.12, 0);
      pg.add(head);

      const lens = new THREE.Mesh(lampLensGeo, lampGlowMat);
      lens.position.set(ac.dir * 2.15, ac.h + 0.04, 0);
      pg.add(lens);
    }

    if (withLight) {
      const pt = new THREE.PointLight(0xffdfad, 0, 34, 1.5);
      pt.position.set(0, 7.6, 0);
      pg.add(pt);
      nightLights.push(pt);
    }
    group.add(pg);
  };

  const addSingleArmCoastalPole = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    armDir: 1 | -1,
    withLight: boolean,
  ) => {
    const pg = new THREE.Group();
    pg.position.set(x, y, z);
    pg.rotation.y = yaw;

    const base = new THREE.Mesh(poleBaseGeo, stoneCapMat);
    base.position.y = 0.18;
    pg.add(base);

    const mast = new THREE.Mesh(poleGeo, poleMetalMat);
    mast.position.y = 4.2;
    mast.castShadow = true;
    pg.add(mast);

    const arm = new THREE.Mesh(armGeo, poleMetalMat);
    arm.position.set(armDir * 1.05, 8.2, 0);
    arm.rotation.z = armDir * 0.16;
    pg.add(arm);

    const head = new THREE.Mesh(lampHeadGeo, darkLampBodyMat);
    head.position.set(armDir * 2.1, 8.36, 0);
    pg.add(head);

    const lens = new THREE.Mesh(lampLensGeo, lampGlowMat);
    lens.position.set(armDir * 2.1, 8.28, 0);
    pg.add(lens);

    if (withLight) {
      const pt = new THREE.PointLight(0xffdfad, 0, 32, 1.5);
      pt.position.set(armDir * 1.8, 7.6, 0);
      pg.add(pt);
      nightLights.push(pt);
    }
    group.add(pg);
  };

  const binGeo = trackGeo(new THREE.BoxGeometry(0.68, 1.05, 0.68));
  const binLidGeo = trackGeo(new THREE.BoxGeometry(0.74, 0.14, 0.74));

  for (const pk of miniParkings) {
    const pkGroup = new THREE.Group();
    pkGroup.position.set(pk.centerX, pk.centerY, pk.centerZ);
    pkGroup.rotation.y = pk.yaw;

    // 1. White stall & zebra chevron overlay right on top of the watertight pullover asphalt
    const padGeo = trackGeo(new THREE.PlaneGeometry(pk.bayLength, pk.bayDepth));
    padGeo.rotateX(-Math.PI / 2);
    padGeo.rotateY(-Math.PI / 2);
    const padMesh = new THREE.Mesh(padGeo, parkingOverlayMat);
    padMesh.position.y = 0.105;
    padMesh.receiveShadow = true;
    pkGroup.add(padMesh);

    // 2. Rounded Grey-Stone Divider Island separating highway from mini-parking bay
    const islandLen = pk.bayLength - 18.0;
    const islandW = 3.2;
    const islandX = pk.bayDepth * 0.5 - islandW * 0.5 - 0.1;

    const islandCenter = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(islandW, 0.24, islandLen)),
      greyPaverMat,
    );
    islandCenter.position.set(islandX, 0.14, 0);
    islandCenter.receiveShadow = true;
    pkGroup.add(islandCenter);

    const capGeo = trackGeo(new THREE.CylinderGeometry(islandW * 0.5, islandW * 0.5, 0.24, 18));
    for (const endSign of [-1, 1]) {
      const cap = new THREE.Mesh(capGeo, greyPaverMat);
      cap.position.set(islandX, 0.14, endSign * (islandLen * 0.5));
      cap.receiveShadow = true;
      pkGroup.add(cap);
    }

    const perimeterCurbs = 12;
    for (let k = 0; k < perimeterCurbs; k++) {
      const zPos = -islandLen * 0.5 + (k + 0.5) * (islandLen / perimeterCurbs);
      const cMat = k % 2 === 0 ? redCurbMat : whiteCurbMat;
      for (const sideSign of [-1, 1]) {
        const cb = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.24, 0.26, islandLen / perimeterCurbs + 0.02)),
          cMat,
        );
        cb.position.set(islandX + sideSign * (islandW * 0.5 + 0.02), 0.15, zPos);
        pkGroup.add(cb);
      }
    }
    for (const endSign of [-1, 1]) {
      for (let aIdx = 0; aIdx < 6; aIdx++) {
        const ang = -Math.PI * 0.42 + (aIdx / 5) * Math.PI * 0.84;
        const cx = islandX + Math.sin(ang) * (islandW * 0.5 + 0.02);
        const cz = endSign * (islandLen * 0.5 + Math.cos(ang) * (islandW * 0.5 + 0.02));
        const noseBlock = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.48, 0.26, 0.24)),
          aIdx % 2 === 0 ? redCurbMat : whiteCurbMat,
        );
        noseBlock.position.set(cx, 0.15, cz);
        noseBlock.rotation.y = endSign > 0 ? ang : -ang;
        pkGroup.add(noseBlock);
      }
    }

    // 3. Staggered Dual-Arm Coastal Streetlights on the divider island
    for (const zPole of [-islandLen * 0.42, islandLen * 0.42]) {
      const wx = pk.centerX - pk.rx * islandX + pk.tx * zPole;
      const wz = pk.centerZ - pk.rz * islandX + pk.tz * zPole;
      addDualArmCoastalPole(wx, pk.centerY + 0.24, wz, pk.yaw, zPole < 0);
    }

    // 4. Royal-blue coastal municipal trash bins right on the seaside walkway edge
    for (const binZ of [-8.5, 8.5]) {
      const bin = new THREE.Mesh(binGeo, blueBinMat);
      bin.position.set(-pk.bayDepth * 0.5 - 0.85, 0.68, binZ);
      bin.castShadow = true;
      pkGroup.add(bin);

      const lid = new THREE.Mesh(binLidGeo, darkLampBodyMat);
      lid.position.set(-pk.bayDepth * 0.5 - 0.85, 1.24, binZ);
      pkGroup.add(lid);
    }

    group.add(pkGroup);

    const islWorldX = pk.centerX - pk.rx * islandX;
    const islWorldZ = pk.centerZ - pk.rz * islandX;
    rapier.addStaticBox({
      x: islWorldX,
      y: pk.centerY + 0.9,
      z: islWorldZ,
      hx: islandW * 0.45,
      hy: 1.0,
      hz: islandLen * 0.48,
      rotY: pk.yaw,
    });
  }

  // =========================================================================
  // 5. SLENDER SINGLE-ARM COASTAL STREETLIGHTS ON BOTH SIDES
  // =========================================================================
  let lampIdx = 0;
  for (let d = 16; d < totalLen - 16; d += 28) {
    const f = sampleFrameAtDist(frames, d);
    const inParking = isInParkingOpening(d, 2.0);

    if (!inParking) {
      const sOff = f.halfWidth + 1.45;
      addSingleArmCoastalPole(
        f.x + f.rx * sOff,
        f.y + 0.22,
        f.z + f.rz * sOff,
        f.yaw,
        1,
        lampIdx % 4 === 0,
      );
    }

    const iOff = f.halfWidth + 1.3;
    addSingleArmCoastalPole(
      f.x - f.rx * iOff,
      f.y + 0.2,
      f.z - f.rz * iOff,
      f.yaw,
      -1,
      lampIdx % 4 === 2,
    );
    lampIdx++;
  }

  // =========================================================================
  // 6. TREELESS LUSH GREEN GRASS MEADOW ("PETITE FORÊT DE GAZON, PAS DES ARBRES")
  // =========================================================================
  const buildTreelessGrassMeadow = () => {
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    let vOff = 0;

    const bladeCount = 5;
    for (let b = 0; b < bladeCount; b++) {
      const ang = (b / bladeCount) * Math.PI * 2 + 0.3;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const px = -sinA;
      const pz = cosA;
      const wBase = 0.24;
      const hMid = 0.34;
      const hTop = 0.62;
      const lean = 0.22;

      positions.push(
        -px * wBase, 0, -pz * wBase,
        px * wBase, 0, pz * wBase,
        cosA * lean * 0.5 - px * (wBase * 0.65), hMid, sinA * lean * 0.5 - pz * (wBase * 0.65),
        cosA * lean * 0.5 + px * (wBase * 0.65), hMid, sinA * lean * 0.5 + pz * (wBase * 0.65),
        cosA * lean, hTop, sinA * lean,
      );
      for (let k = 0; k < 5; k++) normals.push(0, 1, 0);
      indices.push(
        vOff, vOff + 1, vOff + 2,
        vOff + 1, vOff + 3, vOff + 2,
        vOff + 2, vOff + 3, vOff + 4,
      );
      vOff += 5;
    }

    const grassTuftGeo = trackGeo(new THREE.BufferGeometry());
    grassTuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    grassTuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    grassTuftGeo.setIndex(indices);
    grassTuftGeo.computeVertexNormals();

    const grassTuftMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.84,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );

    const gRand = createSeededRandom(27707);
    const grassMats: THREE.Matrix4[] = [];
    const grassCols: THREE.Color[] = [];
    const colTmp = new THREE.Color();

    // Dense carpet of low green meadow grass blanketing the entire 555m inland hills (STRICTLY ZERO TREES!)
    for (let i = 0; i < 3400; i++) {
      const d = gRand() * totalLen;
      const f = sampleFrameAtDist(frames, d);
      const inlandDist = f.halfWidth + 5.2 + Math.pow(gRand(), 0.78) * 66;
      const gx = f.x - f.rx * inlandDist;
      const gz = f.z - f.rz * inlandDist;

      // Stay well clear of coastal NAFTAL station forecourt (132, 224), Rond-Point #1 (604, 192), Sablettes city & any road/sidewalk
      if (gx > 572) continue;
      if (Math.hypot(gx - 132, gz - 224) < 38) continue;
      if (Math.hypot(gx - 604, gz - 192) < 34) continue;
      const rq = roadNetwork.queryRoad(gx, gz);
      if (rq.distance < rq.halfWidth + 4.8) continue;

      const gy = terrain.getHeight(gx, gz);
      if (gy < 2.4) continue;

      const sHoriz = 0.88 + gRand() * 1.18;
      const sVert = 0.65 + gRand() * 0.92;
      dummy.position.set(gx, gy - 0.06, gz);
      dummy.rotation.set((gRand() - 0.5) * 0.14, gRand() * Math.PI * 2, (gRand() - 0.5) * 0.14);
      dummy.scale.set(sHoriz, sVert, sHoriz);
      dummy.updateMatrix();
      grassMats.push(dummy.matrix.clone());

      colTmp.setHSL(0.27 + (gRand() - 0.5) * 0.055, 0.48 + gRand() * 0.18, 0.27 + gRand() * 0.14);
      grassCols.push(colTmp.clone());
    }

    addInstanced(grassTuftGeo, grassTuftMat, grassMats, false, grassCols);
  };
  buildTreelessGrassMeadow();

  return {
    group,
    nightEmissives,
    nightLights,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      ownedTextures.forEach((t) => t.dispose());
    },
  };
}
