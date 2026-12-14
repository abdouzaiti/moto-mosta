import * as THREE from 'three';
import { createSeededRandom } from '../../utils/math';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';
import type { RoadNetwork } from './RoadNetwork';
import type { TerrainSystem } from './TerrainSystem';

export interface SalamandreCornicheAssets {
  group: THREE.Group;
  nightEmissives: THREE.MeshStandardMaterial[];
  nightLights: THREE.PointLight[];
  dispose: () => void;
}

interface FrameSample {
  x: number;
  y: number;
  z: number;
  tx: number; // Forward along road (eastward)
  tz: number;
  rx: number; // Seaward perpendicular (right side of road when heading east -> +Z)
  rz: number;
  yaw: number;
  halfWidth: number;
  dist: number;
}

/**
 * Generates the official Algerian highway welcome plaque "صلامندر" (Salamandre · Mostaganem).
 */
function createSalamandrePlaqueTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Royal Algerian highway blue gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#0a4a9e');
  bg.addColorStop(1, '#062f6b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp double white reflective border
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 18;
  ctx.strokeRect(22, 22, 980, 468);
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 42, 940, 428);

  // Subtle Algerian national ribbon bar at bottom (green / white / red)
  ctx.fillStyle = '#007a3d';
  ctx.fillRect(42, 434, 314, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(356, 434, 312, 24);
  ctx.fillStyle = '#d21034';
  ctx.fillRect(668, 434, 314, 24);

  // Bold Arabic title: صلامندر
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 180px "Noto Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.fillText('صلامندر', 512, 188);

  // Bold Latin subtitle: SALAMANDRE
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 64px system-ui, -apple-system, sans-serif';
  ctx.fillText('SALAMANDRE', 512, 326);

  // City subtitle: مستغانم · MOSTAGANEM
  ctx.fillStyle = '#dbeafe';
  ctx.font = '600 34px "Noto Sans Arabic", system-ui, sans-serif';
  ctx.fillText('كورنيش مستغانم  ·  CORNICHE MOSTAGANEM', 512, 392);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates the iconic giant blue Mostaganem Lighthouse mural ("مستغانم سحر العيون")
 * painted on the end gable wall of the Salamandre apartment block.
 */
function createLighthouseMuralTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  // Vivid Mediterranean sky-blue mural wall background
  const sky = ctx.createLinearGradient(0, 0, 0, 880);
  sky.addColorStop(0, '#1aa3e0');
  sky.addColorStop(0.55, '#3ec4f0');
  sky.addColorStop(1, '#9de3f8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 1024);

  // Soft painterly cumulus clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  const drawCloud = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.85, cy + r * 0.12, r * 0.78, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.82, cy + r * 0.16, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(210, 390, 68);
  drawCloud(815, 290, 74);
  drawCloud(780, 560, 62);
  drawCloud(190, 650, 56);

  // Lush coastal greenery hill along bottom of mural
  const bushGrad = ctx.createLinearGradient(0, 780, 0, 1024);
  bushGrad.addColorStop(0, '#2e7d32');
  bushGrad.addColorStop(0.45, '#1b5e20');
  bushGrad.addColorStop(1, '#103b14');
  ctx.fillStyle = bushGrad;
  ctx.fillRect(0, 825, 1024, 200);
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2e7d32' : '#388e3c';
    ctx.beginPath();
    ctx.arc(i * 32, 825 + Math.sin(i * 1.4) * 18, 44, 0, Math.PI * 2);
    ctx.fill();
  }

  // Iconic Cylindrical Cut-Stone Mostaganem Lighthouse Tower
  const towerGrad = ctx.createLinearGradient(375, 420, 645, 420);
  towerGrad.addColorStop(0, '#4f3828');
  towerGrad.addColorStop(0.35, '#8c6548');
  towerGrad.addColorStop(0.68, '#704f37');
  towerGrad.addColorStop(1, '#3d2a1d');
  ctx.fillStyle = towerGrad;
  ctx.beginPath();
  ctx.moveTo(418, 415);
  ctx.lineTo(606, 415);
  ctx.lineTo(646, 865);
  ctx.lineTo(378, 865);
  ctx.closePath();
  ctx.fill();

  // Horizontal stone masonry courses on lighthouse tower
  ctx.strokeStyle = 'rgba(32, 20, 12, 0.36)';
  ctx.lineWidth = 4;
  for (let y = 450; y < 860; y += 34) {
    ctx.beginPath();
    ctx.moveTo(392, y);
    ctx.lineTo(632, y);
    ctx.stroke();
  }

  // Stone gallery balcony corbels
  ctx.fillStyle = '#5c4230';
  ctx.fillRect(390, 390, 244, 34);
  ctx.fillStyle = '#9e7d62';
  ctx.fillRect(380, 376, 264, 18);

  // Glass lantern room with turquoise-white reflections
  const glassGrad = ctx.createLinearGradient(426, 225, 598, 225);
  glassGrad.addColorStop(0, '#1e5b78');
  glassGrad.addColorStop(0.45, '#e0f7ff');
  glassGrad.addColorStop(0.8, '#8ed9f2');
  glassGrad.addColorStop(1, '#1a4a63');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(426, 232, 172, 144);

  // Lantern vertical mullions & railings
  ctx.strokeStyle = '#18364a';
  ctx.lineWidth = 7;
  ctx.strokeRect(426, 232, 172, 144);
  for (const mx of [468, 512, 556]) {
    ctx.beginPath();
    ctx.moveTo(mx, 232);
    ctx.lineTo(mx, 376);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(426, 304);
  ctx.lineTo(598, 304);
  ctx.stroke();

  // Iconic Domed Cupola & Finial Spire
  const domeGrad = ctx.createRadialGradient(485, 178, 12, 512, 215, 110);
  domeGrad.addColorStop(0, '#a8e3f5');
  domeGrad.addColorStop(0.55, '#2b6a87');
  domeGrad.addColorStop(1, '#133142');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(512, 232, 92, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  // Dome ball & weathervane finial
  ctx.fillStyle = '#193b4d';
  ctx.beginPath();
  ctx.arc(512, 134, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(508, 66, 8, 72);
  ctx.fillRect(486, 94, 52, 6);

  // White soaring seagulls
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  const drawGull = (gx: number, gy: number, s: number) => {
    ctx.beginPath();
    ctx.moveTo(gx - s, gy);
    ctx.quadraticCurveTo(gx - s * 0.4, gy - s * 0.55, gx, gy - s * 0.1);
    ctx.quadraticCurveTo(gx + s * 0.4, gy - s * 0.55, gx + s, gy);
    ctx.stroke();
  };
  drawGull(710, 210, 26);
  drawGull(775, 255, 20);
  drawGull(310, 290, 22);

  // Iconic Arabic Calligraphy in upper-left sky: مستغانم سحر العيون
  ctx.fillStyle = '#0e293b';
  ctx.textAlign = 'center';
  ctx.font = 'bold 62px "Noto Sans Arabic", Tahoma, Arial, sans-serif';
  ctx.fillText('مستغانم', 225, 152);
  ctx.font = 'bold 48px "Noto Sans Arabic", Tahoma, Arial, sans-serif';
  ctx.fillText('سحر العيون', 225, 226);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates the iconic Salamandre two-tone coastal promenade pavement texture:
 * Light-grey concrete outer walkway strips + dark charcoal/slate tiled rectangular bays!
 */
function createPromenadePavingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27270);

  // Bright light-grey concrete promenade base
  ctx.fillStyle = '#d6d9dc';
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle concrete grain & tile grid across entire deck
  for (let i = 0; i < 9000; i++) {
    const shade = 200 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 2})`;
    ctx.fillRect(rand() * 512, rand() * 1024, 3, 3);
  }

  // Signature dark charcoal/slate inlaid rectangular promenade bay (matches aerial & ground photos!)
  const bayX = 48;
  const bayW = 248;
  const bayY = 92;
  const bayH = 840;

  ctx.fillStyle = '#4e555e';
  ctx.fillRect(bayX, bayY, bayW, bayH);

  // Textured slate slab joints inside the dark bay
  for (let row = 0; row < 28; row++) {
    for (let col = 0; col < 8; col++) {
      const tx = bayX + col * (bayW / 8);
      const ty = bayY + row * (bayH / 28);
      const delta = Math.floor((rand() - 0.5) * 20);
      ctx.fillStyle = `rgb(${76 + delta}, ${82 + delta}, ${90 + delta})`;
      ctx.fillRect(tx + 1, ty + 1, bayW / 8 - 2, bayH / 28 - 2);
    }
  }

  // Light grey concrete joints on the ocean-side walkway strip
  ctx.strokeStyle = 'rgba(130, 138, 148, 0.35)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 1024; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let x = 296; x < 512; x += 54) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1024);
    ctx.stroke();
  }

  // Crisp light architectural divider line along seaward balustrade edge
  ctx.fillStyle = '#eceff1';
  ctx.fillRect(468, 0, 44, 1024);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates warm Algerian terracotta/ochre apartment facade texture with shaded recessed balconies
 * matching the Salamandre seafront residential blocks in Mostaganem.
 */
function createAlgerianApartmentTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27001);

  // Warm sunlit Mostaganem ochre-salmon plaster
  ctx.fillStyle = '#d89b6a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4500; i++) {
    const d = Math.floor((rand() - 0.5) * 22);
    ctx.fillStyle = `rgba(${216 + d},${155 + d},${106 + d},0.4)`;
    ctx.fillRect(rand() * 512, rand() * 512, 4, 4);
  }

  // 4 stories × 4 vertical bay grid of recessed shadowed balconies + arches + windows
  const cols = 4;
  const rows = 4;
  const cw = 512 / cols;
  const rh = 512 / rows;

  for (let r = 0; r < rows; r++) {
    // Horizontal floor cornice molding
    ctx.fillStyle = '#ecc29b';
    ctx.fillRect(0, r * rh, 512, 9);
    ctx.fillStyle = 'rgba(72, 42, 22, 0.28)';
    ctx.fillRect(0, r * rh + 9, 512, 4);

    for (let col = 0; col < cols; col++) {
      const bx = col * cw + 14;
      const by = r * rh + 18;
      const bw = cw - 28;
      const bh = rh - 24;

      // Deep shaded loggia recess
      ctx.fillStyle = '#4c382c';
      ctx.fillRect(bx, by, bw, bh);

      // Dark shuttered apartment door/window inside loggia
      ctx.fillStyle = '#202a36';
      ctx.fillRect(bx + 12, by + 10, bw - 24, bh - 36);
      ctx.fillStyle = '#8aa1b5';
      ctx.fillRect(bx + 16, by + 14, (bw - 32) * 0.45, bh - 44);
      ctx.fillRect(bx + 16 + (bw - 32) * 0.55, by + 14, (bw - 32) * 0.45, bh - 44);

      // Concrete/ochre balcony parapet wall + top dark rail
      ctx.fillStyle = '#c88959';
      ctx.fillRect(bx - 3, by + bh - 34, bw + 6, 34);
      ctx.fillStyle = '#e8bc95';
      ctx.fillRect(bx - 4, by + bh - 36, bw + 8, 5);
      ctx.fillStyle = '#2d3138';
      ctx.fillRect(bx - 3, by + bh - 42, bw + 6, 3);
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
 * Generates the colorful "I ❤️ MOSTAGANEM" kiosk banner visible next to the lighthouse mural.
 */
function createILoveMostaganemTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#0e7490';
  ctx.fillRect(0, 0, 512, 22);
  ctx.fillStyle = '#15803d';
  ctx.fillRect(0, 170, 512, 22);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('I', 142, 74);
  ctx.fillStyle = '#dc2626';
  ctx.fillText('LOVE', 292, 74);

  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillStyle = '#15803d';
  ctx.fillText('MOSTAGANEM', 256, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a modern Salamandre coastal café shopfront fascia banner.
 */
function createCafeFasciaTexture(title: string, accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#101827';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 116, 512, 12);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(title, 256, 66);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds the exact Corniche Salamandre (صلامندر), Mostaganem, Algeria waterfront,
 * including the entrance plaque "صلامندر", two-tone slate & concrete promenade,
 * red-and-white curbs, tall upright date palms, V-shaped & slanted silver streetlights,
 * 3-rail seaside balustrade, riprap armor boulders, coastal pier, circular fountain,
 * and the iconic Mostaganem Lighthouse mural building ("مستغانم سحر العيون").
 */
export function buildSalamandreCorniche(
  roadNetwork: RoadNetwork,
  terrain: TerrainSystem,
  textures: ProceduralTexturePack,
  rapier: RapierPhysicsWorld,
  maxAnisotropy = 8,
): SalamandreCornicheAssets {
  const group = new THREE.Group();
  group.name = 'CornicheSalamandreMostaganem';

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

  // Sample ordered spline frames along the southern Corniche Salamandre stretch (x: -145 -> +175, z > 200)
  const grandLoop = roadNetwork.splines.find((s) => s.id === 'grand_loop');
  const frames: FrameSample[] = [];
  if (grandLoop) {
    const pts = grandLoop.points;
    const n = pts.length;
    let accDist = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      if (p.z < 210 || p.x < -144 || p.x > 103) continue;
      const pPrev = pts[(i - 1 + n) % n];
      const pNext = pts[(i + 1) % n];
      let tx = pNext.x - pPrev.x;
      let tz = pNext.z - pPrev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;

      // Ensure tangent runs eastward (+X) so right-hand normal points seaward (+Z)
      if (tx < 0) {
        tx = -tx;
        tz = -tz;
      }
      // In right-handed XZ plane (X right, Z down/south): seaward right vector of eastward (+X) is (-tz, tx) = (0, +1) -> +Z!
      const rx = -tz;
      const rz = tx;
      const yaw = Math.atan2(tx, tz);

      if (frames.length > 0) {
        const prev = frames[frames.length - 1];
        accDist += Math.hypot(p.x - prev.x, p.z - prev.z);
      }

      frames.push({
        x: p.x,
        y: p.y,
        z: p.z,
        tx,
        tz,
        rx,
        rz,
        yaw,
        halfWidth: grandLoop.widths[i] * 0.5,
        dist: accDist,
      });
    }
    // Sort frames strictly west-to-east so ribbon triangles never twist
    frames.sort((a, b) => a.x - b.x);
    let d = 0;
    for (let i = 0; i < frames.length; i++) {
      if (i > 0) {
        d += Math.hypot(frames[i].x - frames[i - 1].x, frames[i].z - frames[i - 1].z);
      }
      frames[i].dist = d;
    }
  }

  // Shared materials
  const plaqueTex = trackTex(createSalamandrePlaqueTexture(maxAnisotropy));
  const muralTex = trackTex(createLighthouseMuralTexture(maxAnisotropy));
  const pavingTex = trackTex(createPromenadePavingTexture(maxAnisotropy));
  const aptTex = trackTex(createAlgerianApartmentTexture(maxAnisotropy));
  const iLoveTex = trackTex(createILoveMostaganemTexture(maxAnisotropy));
  const cafeSavannahTex = trackTex(createCafeFasciaTexture('SAVANNAH CAFÉ · SALAMANDRE', '#0284c7', maxAnisotropy));
  const cafeMarinaTex = trackTex(createCafeFasciaTexture('GLACIER DE LA CORNICHE', '#f59e0b', maxAnisotropy));

  const whiteConcreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e9ec, roughness: 0.78 }));
  const mintLedgeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2ddd2, roughness: 0.72 }));
  const seawallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb9bec4,
      map: textures.stoneBridgeMap,
      roughness: 0.9,
    }),
  );
  const silverSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc9d1da, metalness: 0.78, roughness: 0.28 }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a313b, metalness: 0.62, roughness: 0.42 }),
  );
  // Continuous alternating red-and-white curb CanvasTexture (zero gaps between curb blocks!)
  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 64;
  curbCanvas.height = 512;
  const curbCtx = curbCanvas.getContext('2d')!;
  curbCtx.fillStyle = '#cc2626';
  curbCtx.fillRect(0, 0, 64, 256);
  curbCtx.fillStyle = '#f4f5f6';
  curbCtx.fillRect(0, 256, 64, 256);
  curbCtx.fillStyle = 'rgba(20,24,28,0.22)';
  curbCtx.fillRect(0, 0, 64, 4);
  curbCtx.fillRect(0, 254, 64, 4);
  const redWhiteCurbTex = trackTex(new THREE.CanvasTexture(curbCanvas));
  redWhiteCurbTex.wrapS = THREE.ClampToEdgeWrapping;
  redWhiteCurbTex.wrapT = THREE.RepeatWrapping;
  redWhiteCurbTex.colorSpace = THREE.SRGBColorSpace;
  redWhiteCurbTex.anisotropy = maxAnisotropy;
  const redWhiteCurbRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({ map: redWhiteCurbTex, roughness: 0.76 }),
  );
  const lampHeadGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff4d8,
      emissive: 0xffd58a,
      emissiveIntensity: 0.5,
    }),
  );
  nightEmissives.push(lampHeadGlowMat);

  const groundLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe8f6ff,
      emissive: 0xbfe6ff,
      emissiveIntensity: 0.65,
    }),
  );
  nightEmissives.push(groundLedMat);

  const plaqueFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plaqueTex,
      roughness: 0.32,
      metalness: 0.12,
      emissive: 0x163b78,
      emissiveMap: plaqueTex,
      emissiveIntensity: 0.25,
    }),
  );
  nightEmissives.push(plaqueFaceMat);

  // =========================================================================
  // 1. ENTRANCE PLAQUE "صلامندر" RIGHT BEFORE THE CORNICHE (West Approach)
  // =========================================================================
  const buildEntrancePlaque = () => {
    const startFrame = frames[0];
    if (!startFrame) return;

    // Position the roadside Algerian highway plaque ~16m BEFORE the Corniche promenade begins
    const px = startFrame.x - startFrame.tx * 16;
    const pz = startFrame.z - startFrame.tz * 16;
    const roadQ = roadNetwork.queryRoad(px, pz);
    const py = roadQ.roadY;

    // Right-hand (seaward) official Algerian highway sign facing approaching riders (-tx, -tz)
    const signGroup = new THREE.Group();
    const sx = px + startFrame.rx * (startFrame.halfWidth + 3.4);
    const sz = pz + startFrame.rz * (startFrame.halfWidth + 3.4);
    signGroup.position.set(sx, py, sz);
    // Face approaching riders heading along (+tx, +tz), so front (+Z of box) points (-tx, -tz)
    signGroup.rotation.y = Math.atan2(-startFrame.tx, -startFrame.tz);

    // Concrete pedestal base
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.8, 0.55, 1.3)), whiteConcreteMat);
    base.position.y = 0.25;
    base.castShadow = true;
    base.receiveShadow = true;
    signGroup.add(base);

    // Twin galvanized steel legs
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 3.8, 10));
    for (const lx of [-1.85, 1.85]) {
      const leg = new THREE.Mesh(legGeo, silverSteelMat);
      leg.position.set(lx, 2.2, 0);
      leg.castShadow = true;
      signGroup.add(leg);
    }

    // Back steel backing plate
    const signBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 2.6, 0.16)), silverSteelMat);
    signBox.position.set(0, 3.9, 0);
    signBox.castShadow = true;
    signGroup.add(signBox);

    // Front & Back crisp Arabic "صلامندر" plaque panels
    const faceGeo = trackGeo(new THREE.PlaneGeometry(5.08, 2.48));
    const frontFace = new THREE.Mesh(faceGeo, plaqueFaceMat);
    frontFace.position.set(0, 3.9, 0.09);
    signGroup.add(frontFace);

    const backFace = new THREE.Mesh(faceGeo, plaqueFaceMat);
    backFace.position.set(0, 3.9, -0.09);
    backFace.rotation.y = Math.PI;
    signGroup.add(backFace);

    // Overhead slim sign floodlight arm
    const lightBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.1, 0.22)), lampHeadGlowMat);
    lightBar.position.set(0, 5.32, 0.45);
    signGroup.add(lightBar);

    const signSpot = new THREE.PointLight(0xdbeafe, 0, 22, 1.5);
    signSpot.position.set(0, 4.9, 1.6);
    signGroup.add(signSpot);
    nightLights.push(signSpot);

    group.add(signGroup);
    rapier.addStaticBox({ x: sx, y: py + 2.5, z: sz, hx: 2.8, hy: 2.8, hz: 0.7, rotY: signGroup.rotation.y });

    // Overhead Highway Gateway Portal Arch with second "صلامندر" plaque spanning right before the Corniche!
    const archGroup = new THREE.Group();
    const ax = startFrame.x - startFrame.tx * 7;
    const az = startFrame.z - startFrame.tz * 7;
    const ay = roadNetwork.queryRoad(ax, az).roadY;
    archGroup.position.set(ax, ay, az);
    archGroup.rotation.y = Math.atan2(-startFrame.tx, -startFrame.tz);

    const span = startFrame.halfWidth * 2 + 2.8;
    const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.3, 7.6, 12));
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, silverSteelMat);
      pillar.position.set(side * (span * 0.5), 3.8, 0);
      pillar.castShadow = true;
      archGroup.add(pillar);

      const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.9, 1.1)), whiteConcreteMat);
      plinth.position.set(side * (span * 0.5), 0.45, 0);
      archGroup.add(plinth);
    }

    // Overhead curved brushed-steel gantry truss beam
    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.6, 0.48, 0.48)), silverSteelMat);
    beam.position.set(0, 7.55, 0);
    beam.castShadow = true;
    archGroup.add(beam);

    // Center overhead illuminated plaque "صلامندر"
    const gantryPlaqueBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 2.35, 0.24)), silverSteelMat);
    gantryPlaqueBox.position.set(0, 7.45, 0);
    archGroup.add(gantryPlaqueBox);

    const gantryFaceGeo = trackGeo(new THREE.PlaneGeometry(6.24, 2.2));
    const gFront = new THREE.Mesh(gantryFaceGeo, plaqueFaceMat);
    gFront.position.set(0, 7.45, 0.13);
    archGroup.add(gFront);

    const gBack = new THREE.Mesh(gantryFaceGeo, plaqueFaceMat);
    gBack.position.set(0, 7.45, -0.13);
    gBack.rotation.y = Math.PI;
    archGroup.add(gBack);

    group.add(archGroup);
  };
  buildEntrancePlaque();

  // =========================================================================
  // 2. CORNICHE SALAMANDRE TWO-TONE PROMENADE DECK, SEAWALL & RED/WHITE CURBS
  // =========================================================================
  const PROMENADE_WIDTH = 13.4;

  if (frames.length >= 2) {
    const n = frames.length;
    const deckPos = new Float32Array(n * 2 * 3);
    const deckNorm = new Float32Array(n * 2 * 3);
    const deckUv = new Float32Array(n * 2 * 2);
    const deckIdx: number[] = [];

    const innerCurbPos = new Float32Array(n * 2 * 3);
    const innerCurbUv = new Float32Array(n * 2 * 2);
    const innerCurbIdx: number[] = [];

    const curbTopPos = new Float32Array(n * 2 * 3);
    const curbTopUv = new Float32Array(n * 2 * 2);
    const curbTopIdx: number[] = [];

    const wallPos = new Float32Array(n * 2 * 3);
    const wallUv = new Float32Array(n * 2 * 2);
    const wallIdx: number[] = [];

    for (let i = 0; i < n; i++) {
      const f = frames[i];
      // Overlap -0.22m into road edge so ZERO gap can ever appear between asphalt & promenade!
      const innerOff = f.halfWidth - 0.22;
      const curbOuterOff = innerOff + 0.42;
      const outerOff = f.halfWidth + 0.25 + PROMENADE_WIDTH;
      const deckY = f.y + 0.22;

      const v = i * 2;
      const ix = f.x + f.rx * innerOff;
      const iz = f.z + f.rz * innerOff;

      // Watertight vertical inner red-and-white curb face dropping -0.65m into asphalt
      innerCurbPos[v * 3] = ix;
      innerCurbPos[v * 3 + 1] = deckY - 0.65;
      innerCurbPos[v * 3 + 2] = iz;
      innerCurbPos[(v + 1) * 3] = ix;
      innerCurbPos[(v + 1) * 3 + 1] = deckY + 0.03;
      innerCurbPos[(v + 1) * 3 + 2] = iz;
      innerCurbUv[v * 2] = 0;
      innerCurbUv[v * 2 + 1] = f.dist / 3.2;
      innerCurbUv[(v + 1) * 2] = 1;
      innerCurbUv[(v + 1) * 2 + 1] = f.dist / 3.2;

      // Continuous red-and-white curb top lip hugging the inner edge of the promenade
      curbTopPos[v * 3] = ix;
      curbTopPos[v * 3 + 1] = deckY + 0.03;
      curbTopPos[v * 3 + 2] = iz;
      curbTopPos[(v + 1) * 3] = f.x + f.rx * curbOuterOff;
      curbTopPos[(v + 1) * 3 + 1] = deckY + 0.03;
      curbTopPos[(v + 1) * 3 + 2] = f.z + f.rz * curbOuterOff;
      curbTopUv[v * 2] = 0;
      curbTopUv[v * 2 + 1] = f.dist / 3.2;
      curbTopUv[(v + 1) * 2] = 1;
      curbTopUv[(v + 1) * 2 + 1] = f.dist / 3.2;

      // Inner edge (roadside curb)
      deckPos[v * 3] = ix;
      deckPos[v * 3 + 1] = deckY;
      deckPos[v * 3 + 2] = iz;

      // Outer edge (seawall balustrade)
      deckPos[(v + 1) * 3] = f.x + f.rx * outerOff;
      deckPos[(v + 1) * 3 + 1] = deckY;
      deckPos[(v + 1) * 3 + 2] = f.z + f.rz * outerOff;

      deckNorm[v * 3 + 1] = 1;
      deckNorm[(v + 1) * 3 + 1] = 1;

      const vCoord = f.dist / 22.0; // One dark slate bay every ~22m
      deckUv[v * 2] = 0;
      deckUv[v * 2 + 1] = vCoord;
      deckUv[(v + 1) * 2] = 1;
      deckUv[(v + 1) * 2 + 1] = vCoord;

      // Vertical concrete seawall face dropping down into the riprap boulders
      wallPos[v * 3] = f.x + f.rx * outerOff;
      wallPos[v * 3 + 1] = deckY;
      wallPos[v * 3 + 2] = f.z + f.rz * outerOff;

      wallPos[(v + 1) * 3] = f.x + f.rx * (outerOff + 0.7);
      wallPos[(v + 1) * 3 + 1] = deckY - 5.2;
      wallPos[(v + 1) * 3 + 2] = f.z + f.rz * (outerOff + 0.7);

      wallUv[v * 2] = f.dist / 10;
      wallUv[v * 2 + 1] = 1;
      wallUv[(v + 1) * 2] = f.dist / 10;
      wallUv[(v + 1) * 2 + 1] = 0;

      if (i < n - 1) {
        const a = v;
        const b = v + 1;
        const c = v + 2;
        const d = v + 3;
        innerCurbIdx.push(a, b, c, b, d, c);
        curbTopIdx.push(a, b, c, b, d, c);
        deckIdx.push(a, b, c, b, d, c);
        wallIdx.push(a, b, c, b, d, c);
      }
    }

    const innerCurbGeo = trackGeo(new THREE.BufferGeometry());
    innerCurbGeo.setAttribute('position', new THREE.BufferAttribute(innerCurbPos, 3));
    innerCurbGeo.setAttribute('uv', new THREE.BufferAttribute(innerCurbUv, 2));
    innerCurbGeo.setIndex(innerCurbIdx);
    innerCurbGeo.computeVertexNormals();
    const innerCurbMesh = new THREE.Mesh(innerCurbGeo, redWhiteCurbRibbonMat);
    innerCurbMesh.receiveShadow = true;
    group.add(innerCurbMesh);

    const curbTopGeo = trackGeo(new THREE.BufferGeometry());
    curbTopGeo.setAttribute('position', new THREE.BufferAttribute(curbTopPos, 3));
    curbTopGeo.setAttribute('uv', new THREE.BufferAttribute(curbTopUv, 2));
    curbTopGeo.setIndex(curbTopIdx);
    curbTopGeo.computeVertexNormals();
    const curbTopMesh = new THREE.Mesh(curbTopGeo, redWhiteCurbRibbonMat);
    curbTopMesh.receiveShadow = true;
    group.add(curbTopMesh);

    const deckGeo = trackGeo(new THREE.BufferGeometry());
    deckGeo.setAttribute('position', new THREE.BufferAttribute(deckPos, 3));
    deckGeo.setAttribute('normal', new THREE.BufferAttribute(deckNorm, 3));
    deckGeo.setAttribute('uv', new THREE.BufferAttribute(deckUv, 2));
    deckGeo.setIndex(deckIdx);
    deckGeo.computeVertexNormals();

    const deckMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: pavingTex,
        roughness: 0.76,
        metalness: 0.04,
      }),
    );
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.receiveShadow = true;
    group.add(deckMesh);

    const wallGeo = trackGeo(new THREE.BufferGeometry());
    wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3));
    wallGeo.setAttribute('uv', new THREE.BufferAttribute(wallUv, 2));
    wallGeo.setIndex(wallIdx);
    wallGeo.computeVertexNormals();

    const wallMesh = new THREE.Mesh(wallGeo, seawallMat);
    wallMesh.receiveShadow = true;
    group.add(wallMesh);

    // Helper to sample linearly along Corniche frames by arc-length distance
    const totalLen = frames[frames.length - 1].dist;
    const sampleAtDist = (targetD: number): FrameSample => {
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
    };

    // =========================================================================
    // 3. SCULPTED MINT BENCH LEDGE & GROUND LED DOTS
    // =========================================================================
    const ledgeMats: THREE.Matrix4[] = [];
    const ledDotMats: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let d = 1; d < totalLen - 1; d += 1.6) {
      const f = sampleAtDist(d);

      // Sculpted wavy mint-white promenade concrete bench ledge (image_0b3d446f)
      if (Math.floor(d / 22) % 2 === 0 && (d % 22) > 4 && (d % 22) < 18) {
        const waveOff = f.halfWidth + 7.4 + Math.sin(d * 0.25) * 0.45;
        dummy.position.set(f.x + f.rx * waveOff, f.y + 0.44, f.z + f.rz * waveOff);
        dummy.rotation.set(0, f.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ledgeMats.push(dummy.matrix.clone());
      }

      // Recessed glowing ground LED dots along walkway (image_af45588f)
      if (Math.floor(d) % 6 === 0) {
        const ledOff = f.halfWidth + 8.9;
        dummy.position.set(f.x + f.rx * ledOff, f.y + 0.24, f.z + f.rz * ledOff);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ledDotMats.push(dummy.matrix.clone());
      }
    }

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

    const ledgeGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.44, 1.68));
    addInstanced(ledgeGeo, mintLedgeMat, ledgeMats, true);

    const ledDotGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 8));
    addInstanced(ledDotGeo, groundLedMat, ledDotMats, false);

    // =========================================================================
    // 4. ICONIC SALAMANDRE 3-RAIL METALLIC SEASIDE BALUSTRADE + RAPIER SEAWALL
    // =========================================================================
    const postMatrices: THREE.Matrix4[] = [];
    const railMatrices: THREE.Matrix4[] = [];
    const railSpan = 2.6;

    for (let d = 0; d < totalLen - 1; d += railSpan) {
      const f = sampleAtDist(d);
      const railOff = f.halfWidth + PROMENADE_WIDTH - 0.25;
      const px = f.x + f.rx * railOff;
      const pz = f.z + f.rz * railOff;

      // Sculpted vertical post
      dummy.position.set(px, f.y + 0.72, pz);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());

      // 3 horizontal brushed-steel tubular rails (top, mid, lower — matching image_0b3d446f!)
      const fNext = sampleAtDist(Math.min(totalLen, d + railSpan));
      const mx = (px + fNext.x + fNext.rx * railOff) * 0.5;
      const mz = (pz + fNext.z + fNext.rz * railOff) * 0.5;
      const segLen = Math.hypot(
        fNext.x + fNext.rx * railOff - px,
        fNext.z + fNext.rz * railOff - pz,
      );
      for (const rh of [0.52, 0.82, 1.12]) {
        dummy.position.set(mx, f.y + rh, mz);
        dummy.rotation.set(0, f.yaw, 0);
        dummy.scale.set(1, 1, segLen + 0.08);
        dummy.updateMatrix();
        railMatrices.push(dummy.matrix.clone());
      }

      // Add Rapier static seawall collision barrier every 13m so player can ride right up to the railing safely
      if (Math.floor(d / railSpan) % 5 === 0) {
        rapier.addStaticBox({
          x: px,
          y: f.y + 1.0,
          z: pz,
          hx: 0.45,
          hy: 1.4,
          hz: 6.8,
          rotY: f.yaw,
        });
      }
    }

    const postGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.05, 0.2));
    const railTubeGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 1.0, 8));
    railTubeGeo.rotateX(Math.PI / 2);
    addInstanced(postGeo, silverSteelMat, postMatrices, true);
    addInstanced(railTubeGeo, silverSteelMat, railMatrices, false);

    // =========================================================================
    // 5. ICONIC SALAMANDRE SLANTED & DOUBLE-ARM V-SHAPED SILVER STREETLIGHTS
    // =========================================================================
    // Build V-shaped double-arm lamp geometry (matches image_309be1c2 & image_0b3d446f!)
    const vBaseGeo = trackGeo(new THREE.BoxGeometry(0.75, 0.26, 0.75));
    const singlePoleGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.13, 7.6, 8));
    const armHeadGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.12, 0.34));
    const ledLensGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.06, 0.24));

    const addVStreetlight = (x: number, y: number, z: number, yaw: number, withPointLight: boolean) => {
      const lg = new THREE.Group();
      lg.position.set(x, y, z);
      lg.rotation.y = yaw;

      // Dark square plinth pedestal
      const plinth = new THREE.Mesh(vBaseGeo, darkMetalMat);
      plinth.position.y = 0.13;
      lg.add(plinth);

      // Left arm (angled inward over promenade -> -X in local frame when yaw = road forward)
      // Wait: local +Z is road forward, local +X is LEFT (inland) or RIGHT (seaward)?
      // Three.js rotation.y = atan2(tx, tz) maps local +Z to (tx, tz) and local +X to (tz, -tx) = (-rx, -rz) = INLAND!
      // So local +X points toward the promenade/road, and local -X points toward the SEA!
      const armIn = new THREE.Mesh(singlePoleGeo, silverSteelMat);
      armIn.position.set(1.25, 3.7, 0);
      armIn.rotation.z = -0.32;
      armIn.castShadow = true;
      lg.add(armIn);

      const headIn = new THREE.Mesh(armHeadGeo, silverSteelMat);
      headIn.position.set(2.55, 7.22, 0);
      lg.add(headIn);
      const lensIn = new THREE.Mesh(ledLensGeo, lampHeadGlowMat);
      lensIn.position.set(2.58, 7.14, 0);
      lg.add(lensIn);

      // Right arm (shorter graceful arm arching slightly seaward -> -X)
      const armOut = new THREE.Mesh(singlePoleGeo, silverSteelMat);
      armOut.scale.set(0.85, 0.76, 0.85);
      armOut.position.set(-0.92, 2.85, 0);
      armOut.rotation.z = 0.3;
      lg.add(armOut);

      const headOut = new THREE.Mesh(armHeadGeo, silverSteelMat);
      headOut.scale.set(0.8, 1, 0.85);
      headOut.position.set(-1.95, 5.55, 0);
      lg.add(headOut);
      const lensOut = new THREE.Mesh(ledLensGeo, lampHeadGlowMat);
      lensOut.scale.set(0.8, 1, 0.85);
      lensOut.position.set(-1.98, 5.47, 0);
      lg.add(lensOut);

      if (withPointLight) {
        const pt = new THREE.PointLight(0xffdfb0, 0, 34, 1.5);
        pt.position.set(2.4, 6.8, 0);
        lg.add(pt);
        nightLights.push(pt);
      }

      group.add(lg);
    };

    const addSlantedCurbLamp = (x: number, y: number, z: number, yaw: number) => {
      const lg = new THREE.Group();
      lg.position.set(x, y, z);
      lg.rotation.y = yaw;

      const plinth = new THREE.Mesh(vBaseGeo, darkMetalMat);
      plinth.scale.set(0.75, 0.9, 0.75);
      plinth.position.y = 0.12;
      lg.add(plinth);

      // Single sleek slanted pole leaning over the coastal road (+X inland)
      const pole = new THREE.Mesh(singlePoleGeo, silverSteelMat);
      pole.position.set(0.95, 3.7, 0);
      pole.rotation.z = -0.24;
      pole.castShadow = true;
      lg.add(pole);

      const head = new THREE.Mesh(armHeadGeo, silverSteelMat);
      head.position.set(2.05, 7.3, 0);
      lg.add(head);

      const lens = new THREE.Mesh(ledLensGeo, lampHeadGlowMat);
      lens.position.set(2.08, 7.22, 0);
      lg.add(lens);

      group.add(lg);
    };

    let lampIdx = 0;
    for (let d = 10; d < totalLen - 8; d += 22) {
      const f = sampleAtDist(d);
      // Seaward V-shaped double lamppost
      const seaOff = f.halfWidth + PROMENADE_WIDTH - 2.2;
      addVStreetlight(
        f.x + f.rx * seaOff,
        f.y + 0.22,
        f.z + f.rz * seaOff,
        f.yaw,
        lampIdx % 3 === 0,
      );

      // Curbside slanted road streetlight (staggered +11m)
      if (d + 11 < totalLen - 6) {
        const f2 = sampleAtDist(d + 11);
        const curbOff = f2.halfWidth + 1.15;
        addSlantedCurbLamp(f2.x + f2.rx * curbOff, f2.y + 0.22, f2.z + f2.rz * curbOff, f2.yaw);
      }
      lampIdx++;
    }

    // =========================================================================
    // 6. TALL UPRIGHT MOSTAGANEM DATE PALM TREES IN SQUARE PROMENADE TREE PITS
    // =========================================================================
    const palmTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 8.6, 8));
    palmTrunkGeo.translate(0, 4.3, 0);
    const palmCollarGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.26, 0.65, 8));
    palmCollarGeo.translate(0, 8.65, 0);
    const treePitGeo = trackGeo(new THREE.BoxGeometry(1.55, 0.08, 1.55));

    // Build lush upright feathered date-palm crown (14 arching fronds in 2 tiers — exact match to image_309be1c2!)
    const frondPos: number[] = [];
    const frondNorm: number[] = [];
    const frondIdx: number[] = [];
    let vOff = 0;
    const pushDateFrond = (angle: number, len: number, lift: number, droop: number, width: number) => {
      const segs = 6;
      const cA = Math.cos(angle);
      const sA = Math.sin(angle);
      const px = -sA;
      const pz = cA;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const r = t * len;
        const y = 8.9 + Math.sin(t * Math.PI * 0.78) * lift - t * t * droop;
        const cx = cA * r;
        const cz = sA * r;
        const hw = Math.sin(t * Math.PI) * width * (1 - t * 0.25) + 0.03;
        frondPos.push(
          cx - px * hw, y - hw * 0.25, cz - pz * hw,
          cx, y + 0.05, cz,
          cx + px * hw, y - hw * 0.25, cz + pz * hw,
        );
        frondNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        if (s < segs) {
          const b = vOff + s * 3;
          const nx = b + 3;
          frondIdx.push(b, b + 1, nx, b + 1, nx + 1, nx, b + 1, b + 2, nx + 1, b + 2, nx + 2, nx + 1);
        }
      }
      vOff += (segs + 1) * 3;
    };
    for (let k = 0; k < 8; k++) {
      pushDateFrond((k / 8) * Math.PI * 2, 3.7, 1.5, 1.9, 0.56);
    }
    for (let k = 0; k < 6; k++) {
      pushDateFrond((k / 6) * Math.PI * 2 + 0.4, 2.8, 2.45, 0.65, 0.46);
    }

    const palmCrownGeo = trackGeo(new THREE.BufferGeometry());
    palmCrownGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPos, 3));
    palmCrownGeo.setAttribute('normal', new THREE.Float32BufferAttribute(frondNorm, 3));
    palmCrownGeo.setIndex(frondIdx);
    palmCrownGeo.computeVertexNormals();

    const dateBarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b543f, roughness: 0.96 }));
    const dateLeafMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x355e28, roughness: 0.72, side: THREE.DoubleSide }),
    );
    const pitSoilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3a3228, roughness: 0.96 }));

    const palmMats: THREE.Matrix4[] = [];
    const pitMats: THREE.Matrix4[] = [];
    const palmRand = createSeededRandom(27888);

    for (let d = 11; d < totalLen - 6; d += 22) {
      const f = sampleAtDist(d);
      const palmOff = f.halfWidth + 4.35; // Centered right inside the dark charcoal bays!
      const px = f.x + f.rx * palmOff;
      const pz = f.z + f.rz * palmOff;

      dummy.position.set(px, f.y + 0.22, pz);
      dummy.rotation.set((palmRand() - 0.5) * 0.04, palmRand() * Math.PI * 2, (palmRand() - 0.5) * 0.04);
      const sc = 0.92 + palmRand() * 0.22;
      dummy.scale.set(sc, sc * (0.95 + palmRand() * 0.16), sc);
      dummy.updateMatrix();
      palmMats.push(dummy.matrix.clone());

      dummy.position.set(px, f.y + 0.24, pz);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pitMats.push(dummy.matrix.clone());
    }

    addInstanced(palmTrunkGeo, dateBarkMat, palmMats, true);
    addInstanced(palmCollarGeo, dateBarkMat, palmMats, false);
    addInstanced(palmCrownGeo, dateLeafMat, palmMats, true);
    addInstanced(treePitGeo, pitSoilMat, pitMats, false);

    // =========================================================================
    // 7. COASTAL RIPRAP BREAKWATER ARMOR BOULDERS (Reddish-brown + dark surf rocks)
    // =========================================================================
    const riprapGeo = trackGeo(new THREE.DodecahedronGeometry(1.15, 1));
    const riprapMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.mountainRockMap,
        bumpMap: textures.terrainDetailBump,
        bumpScale: 0.25,
        roughness: 0.92,
      }),
    );
    const riprapMats: THREE.Matrix4[] = [];
    const riprapColors: THREE.Color[] = [];
    const rRand = createSeededRandom(27555);
    const cRock = new THREE.Color();

    for (let d = 0; d < totalLen; d += 1.65) {
      const f = sampleAtDist(d);
      // 3 stepped tiers of armor boulders sloping down from seawall base right into the waves
      for (let tier = 0; tier < 3; tier++) {
        const seaDist = f.halfWidth + PROMENADE_WIDTH + 1.4 + tier * 2.55 + (rRand() - 0.5) * 1.1;
        const bx = f.x + f.rx * seaDist;
        const bz = f.z + f.rz * seaDist;
        const by = f.y - 1.35 - tier * 1.45 + (rRand() - 0.5) * 0.45;
        const sx = 0.85 + rRand() * 1.15;
        const sy = 0.65 + rRand() * 0.65;
        const sz = 0.85 + rRand() * 1.15;

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(rRand() * 3, rRand() * 6, rRand() * 3);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        riprapMats.push(dummy.matrix.clone());

        // Upper boulders warm Mostaganem reddish-ochre; lower surf-washed boulders dark wet charcoal!
        if (tier < 2) {
          cRock.setHSL(0.06 + (rRand() - 0.5) * 0.03, 0.34, 0.44 + rRand() * 0.14);
        } else {
          cRock.setHSL(0.07, 0.12, 0.18 + rRand() * 0.1);
        }
        riprapColors.push(cRock.clone());
      }
    }
    addInstanced(riprapGeo, riprapMat, riprapMats, false, riprapColors);

    // =========================================================================
    // 8. SALAMANDRE SEASIDE VIEWING PIER / JETTY OVER THE WAVES (image_0b3d446f)
    // =========================================================================
    const pierFrame = sampleAtDist(totalLen * 0.54);
    const pierGroup = new THREE.Group();
    const pierStartOff = pierFrame.halfWidth + PROMENADE_WIDTH;
    pierGroup.position.set(
      pierFrame.x + pierFrame.rx * pierStartOff,
      pierFrame.y - 1.3,
      pierFrame.z + pierFrame.rz * pierStartOff,
    );
    // Align local +Z along seaward direction (rx, rz)
    pierGroup.rotation.y = Math.atan2(pierFrame.rx, pierFrame.rz);

    const pierDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.45, 22)), whiteConcreteMat);
    pierDeck.position.set(0, 0, 11);
    pierDeck.receiveShadow = true;
    pierDeck.castShadow = true;
    pierGroup.add(pierDeck);

    const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.26, 0.3, 6.2, 8));
    for (const pzOff of [4, 10, 16, 21]) {
      for (const pxOff of [-2.3, 2.3]) {
        const piling = new THREE.Mesh(pilingGeo, seawallMat);
        piling.position.set(pxOff, -3.1, pzOff);
        pierGroup.add(piling);
      }
    }
    // Pier side railings
    const pierRailGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.95, 22));
    for (const pxOff of [-2.65, 2.65]) {
      const pr = new THREE.Mesh(pierRailGeo, silverSteelMat);
      pr.position.set(pxOff, 0.65, 11);
      pierGroup.add(pr);
    }
    group.add(pierGroup);

    // =========================================================================
    // 9. SALAMANDRE ENTRANCE CIRCULAR ILLUMINATED FOUNTAIN PLAZA (image_1909104a)
    // =========================================================================
    const fStart = sampleAtDist(8);
    const fGroup = new THREE.Group();
    const fx = fStart.x - fStart.rx * (fStart.halfWidth + 11.5);
    const fz = fStart.z - fStart.rz * (fStart.halfWidth + 11.5);
    fGroup.position.set(fx, fStart.y, fz);

    const fOuterRing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(6.8, 7.1, 0.55, 28)),
      whiteConcreteMat,
    );
    fOuterRing.position.y = 0.27;
    fOuterRing.receiveShadow = true;
    fGroup.add(fOuterRing);

    const fWaterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.12,
        metalness: 0.2,
      }),
    );
    nightEmissives.push(fWaterMat);

    const fBasin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(5.9, 5.9, 0.16, 26)), fWaterMat);
    fBasin.position.y = 0.54;
    fGroup.add(fBasin);

    const fCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.4, 2.0, 1.35, 18)), whiteConcreteMat);
    fCore.position.y = 0.9;
    fGroup.add(fCore);

    const fJetMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x7dd3fc,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.78,
      }),
    );
    nightEmissives.push(fJetMat);
    const fJet = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.2, 3.2, 14)), fJetMat);
    fJet.position.y = 2.9;
    fJet.rotation.x = Math.PI;
    fGroup.add(fJet);

    group.add(fGroup);
    rapier.addStaticBox({ x: fx, y: fStart.y + 1, z: fz, hx: 6.5, hy: 1.5, hz: 6.5 });

    // =========================================================================
    // 10. ICONIC SALAMANDRE SEAFRONT APARTMENT BLOCKS + GIANT LIGHTHOUSE MURAL
    //     ("مستغانم سحر العيون") & "I LOVE MOSTAGANEM" KIOSK
    // =========================================================================
    const aptMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: aptTex,
        roughness: 0.85,
        metalness: 0.02,
      }),
    );
    const aptMatWarm = trackMat(
      new THREE.MeshStandardMaterial({
        map: aptTex,
        color: 0xf4dec4,
        roughness: 0.85,
        metalness: 0.02,
      }),
    );
    const muralMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: muralTex,
        roughness: 0.78,
        metalness: 0.02,
      }),
    );
    const shopWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf3f5f8, roughness: 0.74 }));
    const shopBlueTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x164e9e, roughness: 0.55 }));
    const shopGlassMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x172536, roughness: 0.14, metalness: 0.45 }),
    );
    const waterTankBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d70b8, roughness: 0.45 }));
    const iLoveMat = trackMat(new THREE.MeshStandardMaterial({ map: iLoveTex, roughness: 0.5 }));
    const cafeSavannahMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: cafeSavannahTex,
        emissive: 0x38bdf8,
        emissiveMap: cafeSavannahTex,
        emissiveIntensity: 0.35,
      }),
    );
    const cafeMarinaMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: cafeMarinaTex,
        emissive: 0xfbbf24,
        emissiveMap: cafeMarinaTex,
        emissiveIntensity: 0.35,
      }),
    );
    nightEmissives.push(cafeSavannahMat, cafeMarinaMat);

    // Place 7 contiguous Algerian seaside apartment & café blocks on the inland (-rx, -rz) side of the Corniche!
    // Block #0 is the iconic giant sky-blue Mostaganem Lighthouse Mural building!
    const blockSpecs = [
      { dist: 38, len: 28, depth: 17, height: 18.5, isMuralHero: true, cafeMat: cafeSavannahMat },
      { dist: 68, len: 26, depth: 16, height: 17.5, isMuralHero: false, cafeMat: cafeMarinaMat },
      { dist: 96, len: 25, depth: 16, height: 16.5, isMuralHero: false, cafeMat: cafeSavannahMat },
      { dist: 124, len: 27, depth: 16, height: 18.0, isMuralHero: false, cafeMat: cafeMarinaMat },
      { dist: 154, len: 26, depth: 16, height: 17.0, isMuralHero: false, cafeMat: cafeSavannahMat },
      { dist: 184, len: 24, depth: 15, height: 16.0, isMuralHero: false, cafeMat: cafeMarinaMat },
      { dist: 214, len: 24, depth: 15, height: 17.2, isMuralHero: false, cafeMat: cafeSavannahMat },
    ];

    const tankGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.65, 1.35, 10));

    for (let bIdx = 0; bIdx < blockSpecs.length; bIdx++) {
      const b = blockSpecs[bIdx];
      if (b.dist > totalLen - 38) continue;
      const bf = sampleAtDist(b.dist);

      // Keep clear of coastal NAFTAL gas station at (132, 224)
      const inlandOff = bf.halfWidth + 5.2 + b.depth * 0.5;
      const bx = bf.x - bf.rx * inlandOff;
      const bz = bf.z - bf.rz * inlandOff;
      if (Math.hypot(bx - 132, bz - 224) < 44) continue;

      const by = Math.min(bf.y, terrain.getHeight(bx, bz) + 0.6);
      const bg = new THREE.Group();
      bg.position.set(bx, bf.y, bz);
      // Local +Z runs east along road; local -X faces SEAWARD toward road!
      bg.rotation.y = bf.yaw;

      // Ground-floor modern white/blue coastal café & commercial arcade podium (3.8m tall)
      const groundH = 3.8;
      const podium = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(b.depth + 2.4, groundH, b.len + 0.6)),
        shopWhiteMat,
      );
      podium.position.set(-1.1, groundH * 0.5, 0);
      podium.castShadow = true;
      podium.receiveShadow = true;
      bg.add(podium);

      // Royal blue architectural trim band along ground-floor roofline (exact match to image_eeaa19c5!)
      const blueBand = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(b.depth + 2.6, 0.36, b.len + 0.8)),
        shopBlueTrimMat,
      );
      blueBand.position.set(-1.1, groundH - 0.18, 0);
      bg.add(blueBand);

      // Recessed dark glazed shopfront windows facing the Corniche (-X)
      const glassStrip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.18, 2.35, b.len - 2.4)),
        shopGlassMat,
      );
      glassStrip.position.set(-(b.depth * 0.5 + 2.32), 1.45, 0);
      bg.add(glassStrip);

      // Glowing seaside café fascia sign facing road
      const fascia = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(Math.min(b.len - 4, 14), 1.15)),
        b.cafeMat,
      );
      fascia.position.set(-(b.depth * 0.5 + 2.38), groundH - 0.68, 0);
      fascia.rotation.y = -Math.PI / 2;
      bg.add(fascia);

      // Upper 4-5 story Algerian residential apartment mass
      const upperH = b.height - groundH;
      const wallMat = bIdx % 2 === 0 ? aptMat : aptMatWarm;
      const bodyMats: THREE.Material[] = [
        wallMat, // +X (back)
        wallMat, // -X (seaward front facade!)
        whiteConcreteMat, // +Y (flat Mediterranean roof slab)
        whiteConcreteMat, // -Y
        wallMat, // +Z (east gable)
        b.isMuralHero ? muralMat : wallMat, // -Z (west gable facing riders entering from صلامندر!)
      ];
      const upperBody = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(b.depth, upperH, b.len)),
        bodyMats,
      );
      upperBody.position.set(0, groundH + upperH * 0.5, 0);
      upperBody.castShadow = true;
      upperBody.receiveShadow = true;
      bg.add(upperBody);

      // Rooftop parapet wall + authentic Algerian blue rooftop water tanks (image_eeaa19c5)
      const parapet = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(b.depth + 0.4, 0.9, b.len + 0.4)),
        wallMat,
      );
      parapet.position.set(0, b.height + 0.35, 0);
      bg.add(parapet);

      for (const tz of [-b.len * 0.25, b.len * 0.22]) {
        const tank = new THREE.Mesh(tankGeo, waterTankBlueMat);
        tank.position.set(1.2, b.height + 1.1, tz);
        bg.add(tank);
      }

      // On the Hero Lighthouse Mural Building, add the colorful "I ❤️ MOSTAGANEM" kiosk right in front of the mural!
      if (b.isMuralHero) {
        const kiosk = new THREE.Group();
        kiosk.position.set(-(b.depth * 0.5 + 1.2), 0, -(b.len * 0.5 + 4.4));

        const kBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 3.1, 5.2)), shopWhiteMat);
        kBox.position.y = 1.55;
        kBox.castShadow = true;
        kiosk.add(kBox);

        const kBanner = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.9, 1.85)), iLoveMat);
        kBanner.position.set(-1.95, 1.75, 0);
        kBanner.rotation.y = -Math.PI / 2;
        kiosk.add(kBanner);

        const kBannerFront = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.5, 1.45)), iLoveMat);
        kBannerFront.position.set(0, 1.75, -2.65);
        kBannerFront.rotation.y = Math.PI;
        kiosk.add(kBannerFront);

        bg.add(kiosk);
      }

      // Ground skirt foundation under podium in case terrain dips slightly
      if (by < bf.y - 0.1) {
        const skirt = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(b.depth + 2.6, 4.0, b.len + 0.8)),
          seawallMat,
        );
        skirt.position.set(-1.1, -2.0, 0);
        bg.add(skirt);
      }

      group.add(bg);
      rapier.addStaticBox({
        x: bx,
        y: bf.y + b.height * 0.5,
        z: bz,
        hx: b.depth * 0.5 + 1.4,
        hy: b.height * 0.5,
        hz: b.len * 0.5 + 0.5,
        rotY: bf.yaw,
      });
    }
  }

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
