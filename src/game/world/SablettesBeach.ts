import * as THREE from 'three';
import { createSeededRandom } from '../../utils/math';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';
import type { FoliageAssetPack } from './FoliageSystem';
import type { RoadNetwork } from './RoadNetwork';
import type { TerrainSystem } from './TerrainSystem';

export interface SablettesBeachAssets {
  group: THREE.Group;
  nightEmissives: THREE.MeshStandardMaterial[];
  nightLights: THREE.PointLight[];
  dispose: () => void;
}

interface BeachFrame {
  x: number;
  y: number;
  z: number;
  tx: number; // Forward along road (northeast)
  tz: number;
  rx: number; // Seaward perpendicular (right side when riding northeast -> southeast)
  rz: number;
  yaw: number;
  halfWidth: number;
  dist: number;
}

/**
 * Generates the signature Sablettes geometric mosaic promenade paving texture:
 * Warm sunlit beige/cream limestone slabs inlaid with dark charcoal & crisp white rectangles
 * (matches all 4 Sablettes Mostaganem reference photos).
 */
function createSablettesMosaicTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27404);

  // Warm cream/sand limestone mortar base
  ctx.fillStyle = '#d9ccb8';
  ctx.fillRect(0, 0, 512, 1024);

  const cols = 10;
  const rows = 20;
  const cw = 512 / cols;
  const rh = 1024 / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const y = r * rh;
      const roll = rand();

      let fill: string;
      // Geometric scattered dark charcoal & pale white accent tiles like Sablettes promenade!
      if (roll < 0.16) {
        const d = Math.floor((rand() - 0.5) * 18);
        fill = `rgb(${54 + d}, ${60 + d}, ${66 + d})`; // Dark charcoal slate
      } else if (roll < 0.28) {
        const d = Math.floor((rand() - 0.5) * 12);
        fill = `rgb(${236 + d}, ${234 + d}, ${228 + d})`; // Bright cream-white accent
      } else {
        const d = Math.floor((rand() - 0.5) * 18);
        fill = `rgb(${214 + d}, ${196 + d}, ${172 + d})`; // Warm sandy limestone
      }

      ctx.fillStyle = fill;
      ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
    }
  }

  // Subtle tile grout shadow lines
  ctx.strokeStyle = 'rgba(72, 62, 50, 0.24)';
  ctx.lineWidth = 2;
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rh);
    ctx.lineTo(512, r * rh);
    ctx.stroke();
  }
  for (let col = 0; col <= cols; col++) {
    ctx.beginPath();
    ctx.moveTo(col * cw, 0);
    ctx.lineTo(col * cw, 1024);
    ctx.stroke();
  }

  // Crisp light stone coping border along the seaward balustrade edge
  ctx.fillStyle = '#ece6dc';
  ctx.fillRect(474, 0, 38, 1024);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates the circular roundabout asphalt surface texture with dashed white lane ring.
 */
function createRoundaboutAsphaltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27901);

  ctx.fillStyle = '#34383e';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const shade = 44 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  // Outer solid white circle & mid-lane crisp dashed roundabout markings
  ctx.strokeStyle = '#ece9df';
  ctx.lineWidth = 5;
  ctx.setLineDash([20, 18]);
  ctx.beginPath();
  ctx.arc(256, 256, 178, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(236, 233, 223, 0.72)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(256, 256, 244, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates the curved illuminated Arabic welcome lettering texture around a Sablettes Rond-Point fountain.
 */
function createSablettesWelcomeBannerTexture(label: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, 1024, 256);

  // Subtle dark mounting rail lines like the real metallic standoffs in the render
  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.fillRect(48, 174, 928, 10);
  ctx.fillRect(48, 86, 928, 7);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 92px "Noto Sans Arabic", Tahoma, Arial, sans-serif';

  // Crisp dark architectural outline for strong daylight legibility
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(label, 512, 128);

  // Bright backlit white face
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 512, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates warm horizontal varnished wooden slats texture for the curved Sablettes benches.
 */
function createWoodBenchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(27311);

  ctx.fillStyle = '#754c2d';
  ctx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 10; row++) {
    const y = row * 25.6;
    const tone = Math.floor((rand() - 0.5) * 24);
    ctx.fillStyle = `rgb(${124 + tone}, ${78 + Math.floor(tone * 0.7)}, ${46 + Math.floor(tone * 0.5)})`;
    ctx.fillRect(0, y + 1, 256, 22.5);
    ctx.fillStyle = 'rgba(28, 16, 8, 0.45)';
    ctx.fillRect(0, y + 23.5, 256, 2.2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates crisp whitewashed arched Algerian/Mediterranean beachfront café facade texture.
 */
function createWhiteArchedCafeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f6f4ee';
  ctx.fillRect(0, 0, 512, 512);

  // Upper floor modern recessed windows & clean white parapet
  for (let i = 0; i < 4; i++) {
    const x = i * 128 + 26;
    ctx.fillStyle = '#1e2c3d';
    ctx.fillRect(x, 66, 76, 88);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(x + 6, 72, 64, 10);
  }

  // Horizontal stringcourse
  ctx.fillStyle = '#e2dcd0';
  ctx.fillRect(0, 214, 512, 12);

  // Ground-floor iconic tall rounded coastal colonnade arches (matches image_16b783e3 left side!)
  for (let i = 0; i < 4; i++) {
    const cx = i * 128 + 64;
    ctx.fillStyle = '#19293b';
    ctx.beginPath();
    ctx.arc(cx, 326, 42, Math.PI, 0);
    ctx.lineTo(cx + 42, 512);
    ctx.lineTo(cx - 42, 512);
    ctx.closePath();
    ctx.fill();

    // Subtle cobalt blue arch trim ring
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, 326, 44, Math.PI, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates crisp blue-and-white striped coastal café parasol texture.
 */
function createStripedUmbrellaTexture(colorA: string, colorB: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const stripes = 12;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * sw, 0, sw + 1, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export const SABLETTES_RONDPOINT = { x: 604, y: 4.5, z: 192, outerRadius: 19.8, islandRadius: 8.2 };
export const SABLETTES_RONDPOINT_NORTH = { x: 604, y: 4.5, z: -92, outerRadius: 19.8, islandRadius: 8.2 };

/**
 * Builds the iconic Rond-Point de Sablettes ("شاطئ الصابلات يرحب بكم") right after Corniche Salamandre,
 * followed by the complete Plage Sablettes mosaic promenade, curved wood benches with glowing amber LEDs,
 * Y-shaped LED streetlights, 3-rail seaside railing, beach access stairs, wide golden sandy beach
 * lined with parasols & lifeguard tower, and whitewashed arched seaside cafés!
 */
export function buildSablettesBeach(
  roadNetwork: RoadNetwork,
  terrain: TerrainSystem,
  textures: ProceduralTexturePack,
  rapier: RapierPhysicsWorld,
  foliagePack: FoliageAssetPack,
  maxAnisotropy = 8,
): SablettesBeachAssets {
  const group = new THREE.Group();
  group.name = 'PlageSablettesMostaganem';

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

  // Shared textures & PBR materials
  const mosaicTex = trackTex(createSablettesMosaicTexture(maxAnisotropy));
  const roundaboutTex = trackTex(createRoundaboutAsphaltTexture(maxAnisotropy));
  const welcomeBannerSouthTex = trackTex(createSablettesWelcomeBannerTexture('شاطئ الصابلات يرحب بكم', maxAnisotropy));
  const welcomeBannerNorthTex = trackTex(createSablettesWelcomeBannerTexture('شاطئ الصابلات · مستغانم', maxAnisotropy));
  const woodBenchTex = trackTex(createWoodBenchTexture(maxAnisotropy));
  const whiteArcadeTex = trackTex(createWhiteArchedCafeTexture(maxAnisotropy));
  const blueWhiteStripeTex = trackTex(createStripedUmbrellaTexture('#1d4ed8', '#f8fafc', maxAnisotropy));
  const redStripeTex = trackTex(createStripedUmbrellaTexture('#b91c1c', '#dc2626', maxAnisotropy));

  const whiteConcreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0eee9, roughness: 0.78 }));
  const stonePlinthMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcfd4d9, map: textures.stoneBridgeMap, roughness: 0.85 }),
  );
  const retainingWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2ab8e,
      map: textures.mountainRockMap,
      roughness: 0.92,
    }),
  );
  const silverSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc7d2de, metalness: 0.74, roughness: 0.3 }),
  );
  const blueRailPostMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e5ea8, metalness: 0.45, roughness: 0.38 }),
  );
  const blueStairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65 }));
  const grassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f6d31, roughness: 0.9 }));
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: woodBenchTex, roughness: 0.58 }));
  const fenceWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8a6d4b, roughness: 0.92 }));

  const coolLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0f9ff,
      emissive: 0xbfe8ff,
      emissiveIntensity: 0.85,
    }),
  );
  const warmBenchLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe4b5,
      emissive: 0xffa838,
      emissiveIntensity: 0.95,
    }),
  );
  const fountainWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.15,
    }),
  );
  const fountainSprayMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x93c5fd,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.78,
      roughness: 0.2,
    }),
  );
  const welcomeBannerSouthMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: welcomeBannerSouthTex,
      emissive: 0xe0f2fe,
      emissiveMap: welcomeBannerSouthTex,
      emissiveIntensity: 0.45,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const welcomeBannerNorthMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: welcomeBannerNorthTex,
      emissive: 0xe0f2fe,
      emissiveMap: welcomeBannerNorthTex,
      emissiveIntensity: 0.45,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  nightEmissives.push(
    coolLedMat,
    warmBenchLedMat,
    fountainWaterMat,
    fountainSprayMat,
    welcomeBannerSouthMat,
    welcomeBannerNorthMat,
  );

  // =========================================================================
  // 1. BOTH SABLETTES ROUNDABOUTS:
  //    - Rond-Point Sud (Start of Sablettes): "شاطئ الصابلات يرحب بكم"
  //    - Rond-Point Nord (End of Sablettes):  "شاطئ الصابلات · مستغانم"
  // =========================================================================
  const apronMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: roundaboutTex,
      roughness: 0.82,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const buildCoastalRoundabout = (
    rp: { x: number; y: number; z: number; outerRadius: number; islandRadius: number },
    bannerMat: THREE.MeshStandardMaterial,
    bannerStartAngle: number,
  ) => {
    const rpGroup = new THREE.Group();
    rpGroup.position.set(rp.x, rp.y, rp.z);

    // Wide circular asphalt roundabout apron seamlessly sealing incoming roads (zero gap!)
    const apron = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rp.outerRadius, rp.outerRadius + 0.8, 0.36, 48)),
      apronMat,
    );
    apron.position.y = -0.05;
    apron.receiveShadow = true;
    rpGroup.add(apron);

    // Central island outer curb + lush circular grass collar
    const outerCurb = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rp.islandRadius, rp.islandRadius + 0.25, 0.34, 40)),
      whiteConcreteMat,
    );
    outerCurb.position.y = 0.17;
    outerCurb.receiveShadow = true;
    rpGroup.add(outerCurb);

    const grassRing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rp.islandRadius - 0.3, rp.islandRadius - 0.3, 0.38, 40)),
      grassMat,
    );
    grassRing.position.y = 0.19;
    grassRing.receiveShadow = true;
    rpGroup.add(grassRing);

    // 14 Glowing white uplight discs embedded in the green grass collar
    const uplightGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 20));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const ul = new THREE.Mesh(uplightGeo, coolLedMat);
      ul.position.set(Math.cos(a) * (rp.islandRadius - 0.95), 0.4, Math.sin(a) * (rp.islandRadius - 0.95));
      rpGroup.add(ul);
    }

    // Raised stone circular fountain drum + continuous glowing LED strip around its base
    const drumRadius = 6.2;
    const drum = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(drumRadius, drumRadius + 0.18, 1.15, 40)),
      stonePlinthMat,
    );
    drum.position.y = 0.92;
    drum.castShadow = true;
    drum.receiveShadow = true;
    rpGroup.add(drum);

    const ledStripRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(drumRadius + 0.12, 0.075, 16, 64)),
      coolLedMat,
    );
    ledStripRing.rotation.x = Math.PI / 2;
    ledStripRing.position.y = 0.46;
    rpGroup.add(ledStripRing);

    // Glowing turquoise water basin inside the stone drum
    const basin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(drumRadius - 0.85, drumRadius - 0.85, 0.12, 36)),
      fountainWaterMat,
    );
    basin.position.y = 1.48;
    rpGroup.add(basin);

    // Central tall white water jet column + 14 graceful arching parabolic water sprays!
    const centerJet = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.45, 0.85, 3.8, 28)),
      fountainSprayMat,
    );
    centerJet.position.y = 3.35;
    rpGroup.add(centerJet);

    const crownSplash = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.85, 24, 18)),
      fountainSprayMat,
    );
    crownSplash.position.y = 5.15;
    crownSplash.scale.set(1.2, 0.65, 1.2);
    rpGroup.add(crownSplash);

    for (let j = 0; j < 14; j++) {
      const ang = (j / 14) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const sprayCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cosA * 0.4, 1.8, sinA * 0.4),
        new THREE.Vector3(cosA * 1.6, 3.6, sinA * 1.6),
        new THREE.Vector3(cosA * 3.1, 3.1, sinA * 3.1),
        new THREE.Vector3(cosA * 4.3, 1.5, sinA * 4.3),
      ]);
      const sprayTube = new THREE.Mesh(
        trackGeo(new THREE.TubeGeometry(sprayCurve, 22, 0.075, 12, false)),
        fountainSprayMat,
      );
      rpGroup.add(sprayTube);
    }

    // Curved Illuminated Arabic Lettering on both approaches of the roundabout
    const arcRadius = drumRadius + 0.34;
    const bannerGeo = trackGeo(
      new THREE.CylinderGeometry(arcRadius, arcRadius, 1.35, 32, 1, true, bannerStartAngle, Math.PI * 0.86),
    );
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.y = 1.22;
    rpGroup.add(banner);

    const bannerBack = new THREE.Mesh(bannerGeo, bannerMat);
    bannerBack.position.y = 1.22;
    bannerBack.rotation.y = Math.PI;
    rpGroup.add(bannerBack);

    // Fountain glow PointLight for magical sunset & night reflection
    const fLight = new THREE.PointLight(0x38bdf8, 0, 32, 1.5);
    fLight.position.set(0, 3.2, 0);
    rpGroup.add(fLight);
    nightLights.push(fLight);

    group.add(rpGroup);

    // Rapier static collider strictly for the central island so bikes ride freely all around the roundabout!
    rapier.addStaticBox({
      x: rp.x,
      y: rp.y + 1.5,
      z: rp.z,
      hx: 6.4,
      hy: 2.0,
      hz: 6.4,
    });
  };

  buildCoastalRoundabout(SABLETTES_RONDPOINT, welcomeBannerSouthMat, -Math.PI * 0.65);
  buildCoastalRoundabout(SABLETTES_RONDPOINT_NORTH, welcomeBannerNorthMat, -Math.PI * 0.25);

  // =========================================================================
  // 2. SAMPLE SABLETTES COASTAL ROAD FRAMES (from Rond-Point Sud to Rond-Point Nord)
  // =========================================================================
  const grandLoop = roadNetwork.splines.find((s) => s.id === 'grand_loop');
  const frames: BeachFrame[] = [];
  if (grandLoop) {
    const pts = grandLoop.points;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      // Slight overlap into BOTH roundabout aprons (South z=192, North z=-92) -> ZERO gap!
      if (p.x < 604 || p.z < -82 || p.z > 182) continue;
      const pPrev = pts[(i - 1 + n) % n];
      const pNext = pts[(i + 1) % n];
      let tx = pNext.x - pPrev.x;
      let tz = pNext.z - pPrev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      // Ensure tangent runs northward (-Z) so right-hand vector (-tz, tx) points SEAWARD EAST (+X)!
      if (tz > 0) {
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
    // Sort strictly south-to-north (descending Z) so ribbon faces upward cleanly without twisting
    frames.sort((a, b) => b.z - a.z);
    let d = 0;
    for (let i = 0; i < frames.length; i++) {
      if (i > 0) d += Math.hypot(frames[i].x - frames[i - 1].x, frames[i].z - frames[i - 1].z);
      frames[i].dist = d;
    }
  }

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
  const sampleAtDist = (targetD: number): BeachFrame => {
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

  // Helper for instanced meshes
  const addInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    castShadow = false,
    colors?: THREE.Color[],
    customDepthMat?: THREE.Material,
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
    if (customDepthMat) im.customDepthMaterial = customDepthMat;
    group.add(im);
  };

  // =========================================================================
  // 3. WATERTIGHT PROMENADE DE SABLETTES MOSAIC DECK, INNER CURB & STONE RETAINING WALL
  // =========================================================================
  const PROM_W = 12.4;
  const n = frames.length;
  const curbPos = new Float32Array(n * 2 * 3);
  const curbUv = new Float32Array(n * 2 * 2);
  const curbIdx: number[] = [];

  const deckPos = new Float32Array(n * 2 * 3);
  const deckUv = new Float32Array(n * 2 * 2);
  const deckIdx: number[] = [];

  const wallPos = new Float32Array(n * 2 * 3);
  const wallUv = new Float32Array(n * 2 * 2);
  const wallIdx: number[] = [];

  for (let i = 0; i < n; i++) {
    const f = frames[i];
    // Overlap -0.22m into road edge so ZERO gap appears between road asphalt and Sablettes mosaic trottoir!
    const inOff = f.halfWidth - 0.22;
    const outOff = f.halfWidth + 0.22 + PROM_W;
    const dy = f.y + 0.2;
    const v = i * 2;

    const ix = f.x + f.rx * inOff;
    const iz = f.z + f.rz * inOff;

    // Solid vertical white concrete curb riser dropping -0.65m below asphalt (faces -r toward road)
    curbPos[v * 3] = ix;
    curbPos[v * 3 + 1] = dy - 0.65;
    curbPos[v * 3 + 2] = iz;
    curbPos[(v + 1) * 3] = ix;
    curbPos[(v + 1) * 3 + 1] = dy;
    curbPos[(v + 1) * 3 + 2] = iz;
    curbUv[v * 2] = 0;
    curbUv[v * 2 + 1] = f.dist / 4.0;
    curbUv[(v + 1) * 2] = 1;
    curbUv[(v + 1) * 2 + 1] = f.dist / 4.0;

    deckPos[v * 3] = ix;
    deckPos[v * 3 + 1] = dy;
    deckPos[v * 3 + 2] = iz;

    deckPos[(v + 1) * 3] = f.x + f.rx * outOff;
    deckPos[(v + 1) * 3 + 1] = dy;
    deckPos[(v + 1) * 3 + 2] = f.z + f.rz * outOff;

    const vCoord = f.dist / 16.0;
    deckUv[v * 2] = 0;
    deckUv[v * 2 + 1] = vCoord;
    deckUv[(v + 1) * 2] = 1;
    deckUv[(v + 1) * 2 + 1] = vCoord;

    // Stone-faced retaining wall sloping down onto the golden beach sand
    wallPos[v * 3] = f.x + f.rx * outOff;
    wallPos[v * 3 + 1] = dy;
    wallPos[v * 3 + 2] = f.z + f.rz * outOff;

    wallPos[(v + 1) * 3] = f.x + f.rx * (outOff + 1.8);
    wallPos[(v + 1) * 3 + 1] = dy - 3.6;
    wallPos[(v + 1) * 3 + 2] = f.z + f.rz * (outOff + 1.8);

    wallUv[v * 2] = f.dist / 12.0;
    wallUv[v * 2 + 1] = 1;
    wallUv[(v + 1) * 2] = f.dist / 12.0;
    wallUv[(v + 1) * 2 + 1] = 0;

    if (i < n - 1) {
      const a = v;
      const b = v + 1;
      const c = v + 2;
      const d = v + 3;
      curbIdx.push(a, b, c, b, d, c);
      deckIdx.push(a, b, c, b, d, c);
      wallIdx.push(a, b, c, b, d, c);
    }
  }

  const curbGeo = trackGeo(new THREE.BufferGeometry());
  curbGeo.setAttribute('position', new THREE.BufferAttribute(curbPos, 3));
  curbGeo.setAttribute('uv', new THREE.BufferAttribute(curbUv, 2));
  curbGeo.setIndex(curbIdx);
  curbGeo.computeVertexNormals();
  const curbMesh = new THREE.Mesh(curbGeo, whiteConcreteMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  const deckGeo = trackGeo(new THREE.BufferGeometry());
  deckGeo.setAttribute('position', new THREE.BufferAttribute(deckPos, 3));
  deckGeo.setAttribute('uv', new THREE.BufferAttribute(deckUv, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();
  const deckMesh = new THREE.Mesh(
    deckGeo,
    trackMat(new THREE.MeshStandardMaterial({ map: mosaicTex, roughness: 0.74, metalness: 0.04 })),
  );
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  const wallGeo = trackGeo(new THREE.BufferGeometry());
  wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.BufferAttribute(wallUv, 2));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();
  const wallMesh = new THREE.Mesh(wallGeo, retainingWallMat);
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  // =========================================================================
  // 4. CURVED WOOD-TOPPED WHITE BENCHES WITH GLOWING AMBER UNDER-LIGHTING (image_59a1f1eb)
  // =========================================================================
  const benchBaseGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.44, 2.2));
  const benchTopGeo = trackGeo(new THREE.BoxGeometry(1.66, 0.1, 2.24));
  const benchLedGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.07, 2.22));

  const benchBaseMats: THREE.Matrix4[] = [];
  const benchTopMats: THREE.Matrix4[] = [];
  const benchLedMats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let bay = 0; bay < 7; bay++) {
    const startD = 18 + bay * 34;
    if (startD + 16 > totalLen - 16) break;
    for (let s = 0; s < 8; s++) {
      const d = startD + s * 2.1;
      const f = sampleAtDist(d);
      // Graceful S-curve meandering along the mosaic promenade just like image_59a1f1eb!
      const curveOff = Math.sin((s / 7) * Math.PI) * 1.45;
      const off = f.halfWidth + 4.4 + curveOff;
      const bx = f.x + f.rx * off;
      const bz = f.z + f.rz * off;

      dummy.position.set(bx, f.y + 0.42, bz);
      dummy.rotation.set(0, f.yaw + Math.cos((s / 7) * Math.PI) * 0.22, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      benchBaseMats.push(dummy.matrix.clone());

      dummy.position.set(bx, f.y + 0.68, bz);
      dummy.updateMatrix();
      benchTopMats.push(dummy.matrix.clone());

      // Warm golden under-seat LED glow bar on inner face
      dummy.position.set(bx - f.rx * 0.78, f.y + 0.56, bz - f.rz * 0.78);
      dummy.updateMatrix();
      benchLedMats.push(dummy.matrix.clone());
    }
  }
  addInstanced(benchBaseGeo, whiteConcreteMat, benchBaseMats, true);
  addInstanced(benchTopGeo, woodMat, benchTopMats, true);
  addInstanced(benchLedGeo, warmBenchLedMat, benchLedMats, false);

  // =========================================================================
  // 5. 3-RAIL BALUSTRADE, BLUE-ACCENTED BEACH STAIRCASES & Y-SHAPED LED STREETLIGHTS
  // =========================================================================
  const postMats: THREE.Matrix4[] = [];
  const railMats: THREE.Matrix4[] = [];
  const stairCenters = [totalLen * 0.28, totalLen * 0.72];

  const isNearStair = (d: number) => stairCenters.some((sc) => Math.abs(d - sc) < 5.5);

  for (let d = 2; d < totalLen - 2; d += 2.6) {
    if (isNearStair(d)) continue;
    const f = sampleAtDist(d);
    const railOff = f.halfWidth + PROM_W - 0.15;
    const px = f.x + f.rx * railOff;
    const pz = f.z + f.rz * railOff;

    dummy.position.set(px, f.y + 0.72, pz);
    dummy.rotation.set(0, f.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postMats.push(dummy.matrix.clone());

    const fNext = sampleAtDist(Math.min(totalLen, d + 2.6));
    const mx = (px + fNext.x + fNext.rx * railOff) * 0.5;
    const mz = (pz + fNext.z + fNext.rz * railOff) * 0.5;
    const segLen = Math.hypot(fNext.x + fNext.rx * railOff - px, fNext.z + fNext.rz * railOff - pz);
    for (const rh of [0.5, 0.8, 1.1]) {
      dummy.position.set(mx, f.y + rh, mz);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(1, 1, segLen + 0.08);
      dummy.updateMatrix();
      railMats.push(dummy.matrix.clone());
    }
  }
  const postGeo = trackGeo(new THREE.BoxGeometry(0.12, 1.05, 0.16));
  const railTubeGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 1.0, 16));
  railTubeGeo.rotateX(Math.PI / 2);
  addInstanced(postGeo, blueRailPostMat, postMats, true);
  addInstanced(railTubeGeo, silverSteelMat, railMats, false);

  // Two Blue-Accented Concrete Beach Access Staircases / Ramps leading straight onto Plage Sablettes (image_16b783e3!)
  for (const sc of stairCenters) {
    const sf = sampleAtDist(sc);
    const sg = new THREE.Group();
    const sOff = sf.halfWidth + PROM_W + 0.1;
    sg.position.set(sf.x + sf.rx * sOff, sf.y + 0.18, sf.z + sf.rz * sOff);
    sg.rotation.y = Math.atan2(sf.rx, sf.rz);

    // Sloped ramp/steps descending 2.4m down over 9.5m out onto the golden beach sand
    for (let st = 0; st < 10; st++) {
      const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.28, 1.0)), blueStairMat);
      step.position.set(0, -st * 0.24 - 0.12, st * 0.92 + 0.5);
      step.receiveShadow = true;
      sg.add(step);
    }
    // Side walls & handrails on staircase
    for (const sx of [-2.35, 2.35]) {
      const sideWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.9, 9.6)), whiteConcreteMat);
      sideWall.position.set(sx, -1.0, 4.8);
      sideWall.rotation.x = 0.25;
      sg.add(sideWall);
    }
    group.add(sg);
  }

  // Iconic Y-Shaped / Double-Arm Modern Sablettes LED Streetlights (image_59a1f1eb & image_4e0a7dde!)
  const yPoleGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.12, 6.4, 18));
  const yBranchGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.07, 2.3, 16));
  const yHeadGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.1, 0.28));
  const yLensGeo = trackGeo(new THREE.BoxGeometry(0.7, 0.05, 0.2));

  let yIdx = 0;
  for (let d = 12; d < totalLen - 8; d += 21) {
    const f = sampleAtDist(d);
    const lOff = f.halfWidth + PROM_W - 2.6;
    const lg = new THREE.Group();
    lg.position.set(f.x + f.rx * lOff, f.y + 0.2, f.z + f.rz * lOff);
    lg.rotation.y = f.yaw;

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.35, 0.55)), whiteConcreteMat);
    base.position.y = 0.17;
    lg.add(base);

    const pole = new THREE.Mesh(yPoleGeo, silverSteelMat);
    pole.position.y = 3.3;
    pole.castShadow = true;
    lg.add(pole);

    // Tall branch arching seaward (-X) + shorter branch arching over promenade (+X)
    const bSea = new THREE.Mesh(yBranchGeo, silverSteelMat);
    bSea.position.set(-0.62, 7.1, 0);
    bSea.rotation.z = 0.42;
    lg.add(bSea);
    const hSea = new THREE.Mesh(yHeadGeo, silverSteelMat);
    hSea.position.set(-1.35, 8.05, 0);
    lg.add(hSea);
    const lSea = new THREE.Mesh(yLensGeo, coolLedMat);
    lSea.position.set(-1.38, 7.99, 0);
    lg.add(lSea);

    const bProm = new THREE.Mesh(yBranchGeo, silverSteelMat);
    bProm.scale.set(0.9, 0.78, 0.9);
    bProm.position.set(0.68, 5.95, 0);
    bProm.rotation.z = -0.62;
    lg.add(bProm);
    const hProm = new THREE.Mesh(yHeadGeo, silverSteelMat);
    hProm.position.set(1.48, 6.55, 0);
    lg.add(hProm);
    const lProm = new THREE.Mesh(yLensGeo, coolLedMat);
    lProm.position.set(1.5, 6.49, 0);
    lg.add(lProm);

    if (yIdx % 3 === 0) {
      const pt = new THREE.PointLight(0xffebc2, 0, 32, 1.5);
      pt.position.set(1.4, 6.2, 0);
      lg.add(pt);
      nightLights.push(pt);
    }

    group.add(lg);
    yIdx++;
  }

  // Tall Coastal Palm Trees along Sablettes Promenade + Circular Grass Beds + Dune Turf
  const sablettesPalm = foliagePack.createPalmGeometries({
    height: 8.85,
    leanX: 0.34,
    leanZ: 0.16,
    baseRadius: 0.34,
    topRadius: 0.2,
    frondCount: 14,
    frondLength: 3.9,
    hasCollar: true,
  });
  const palmTrunkGeo = trackGeo(sablettesPalm.trunkGeo);
  const palmCrownGeo = trackGeo(sablettesPalm.crownGeo);
  const grassBedGeo = trackGeo(new THREE.CylinderGeometry(1.75, 1.85, 0.14, 16));
  const bedGrassTuftGeo = trackGeo(foliagePack.createGrassTuftGeometry());

  const palmMats: THREE.Matrix4[] = [];
  const palmCols: THREE.Color[] = [];
  const bedMats: THREE.Matrix4[] = [];
  const bedGrassMats: THREE.Matrix4[] = [];
  const bedGrassCols: THREE.Color[] = [];
  const pRand = createSeededRandom(27771);
  const palmTintTmp = new THREE.Color();
  const grassTintTmp = new THREE.Color();

  for (let d = 8; d < totalLen - 6; d += 19) {
    const f = sampleAtDist(d);
    const pOff = f.halfWidth + 2.25;
    const px = f.x + f.rx * pOff;
    const pz = f.z + f.rz * pOff;
    const sc = 0.92 + pRand() * 0.24;
    dummy.position.set(px, f.y + 0.2, pz);
    dummy.rotation.set(0, pRand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.95 + pRand() * 0.18), sc);
    dummy.updateMatrix();
    palmMats.push(dummy.matrix.clone());

    palmTintTmp.setHSL(0.26 + (pRand() - 0.5) * 0.05, 0.18, 0.88 + pRand() * 0.14);
    palmCols.push(palmTintTmp.clone());

    dummy.position.set(px, f.y + 0.24, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bedMats.push(dummy.matrix.clone());

    // Add real wind-reactive grass tufts planted inside every Sablettes promenade palm bed
    for (let t = 0; t < 4; t++) {
      const ang = (t / 4) * Math.PI * 2 + pRand() * 0.7;
      const rad = 0.68 + pRand() * 0.72;
      const gs = 0.62 + pRand() * 0.32;
      dummy.position.set(px + Math.cos(ang) * rad, f.y + 0.28, pz + Math.sin(ang) * rad);
      dummy.rotation.set(0, pRand() * Math.PI * 2, 0);
      dummy.scale.set(gs, gs * (0.8 + pRand() * 0.4), gs);
      dummy.updateMatrix();
      bedGrassMats.push(dummy.matrix.clone());
      grassTintTmp.setHSL(0.25 + (pRand() - 0.5) * 0.05, 0.2, 0.86 + pRand() * 0.16);
      bedGrassCols.push(grassTintTmp.clone());
    }
  }
  addInstanced(palmTrunkGeo, foliagePack.materials.palmBarkMat, palmMats, true);
  addInstanced(
    palmCrownGeo,
    foliagePack.materials.palmFrondMat,
    palmMats,
    true,
    palmCols,
    foliagePack.materials.palmFrondDepthMat,
  );
  addInstanced(grassBedGeo, grassMat, bedMats, false);
  addInstanced(
    bedGrassTuftGeo,
    foliagePack.materials.grassMat,
    bedGrassMats,
    false,
    bedGrassCols,
  );

  // =========================================================================
  // 6. WIDE GOLDEN SAND BEACH (PLAGE SABLETTES): PARASOLS, DUNES, FENCE & LIFEGUARD TOWER
  // =========================================================================
  const parasolPoleGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 2.35, 12));
  parasolPoleGeo.translate(0, 1.18, 0);
  const parasolCapGeo = trackGeo(new THREE.ConeGeometry(1.65, 0.58, 22));
  parasolCapGeo.translate(0, 2.32, 0);
  const loungerGeo = trackGeo(new THREE.BoxGeometry(0.78, 0.18, 1.9));
  loungerGeo.translate(0, 0.14, 0);

  const redParasolMat = trackMat(new THREE.MeshStandardMaterial({ map: redStripeTex, roughness: 0.68 }));
  const blueParasolMat = trackMat(new THREE.MeshStandardMaterial({ map: blueWhiteStripeTex, roughness: 0.68 }));
  const loungerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 }));

  const poleMats: THREE.Matrix4[] = [];
  const redCapMats: THREE.Matrix4[] = [];
  const blueCapMats: THREE.Matrix4[] = [];
  const loungerMats: THREE.Matrix4[] = [];
  const fencePostMats: THREE.Matrix4[] = [];
  const fenceRailMats: THREE.Matrix4[] = [];
  const bushMats: THREE.Matrix4[] = [];
  const bRand = createSeededRandom(27119);

  // Neat coastal rows of beach umbrellas & loungers across the wide sandy Plage Sablettes (image_16b783e3 & image_4e0a7dde!)
  for (let d = 6; d < totalLen - 6; d += 7.5) {
    const f = sampleAtDist(d);

    // Timber coastal dune fence along upper sandy berm (image_4e0a7dde)
    if (!isNearStair(d)) {
      const fOff = f.halfWidth + PROM_W + 7.2;
      const fx = f.x + f.rx * fOff;
      const fz = f.z + f.rz * fOff;
      const fy = terrain.getHeight(fx, fz);
      if (fy > 0.35) {
        dummy.position.set(fx, fy + 0.55, fz);
        dummy.rotation.set(0, f.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fencePostMats.push(dummy.matrix.clone());

        dummy.position.set(fx + f.tx * 3.7, fy + 0.75, fz + f.tz * 3.7);
        dummy.scale.set(1, 1, 7.6);
        dummy.updateMatrix();
        fenceRailMats.push(dummy.matrix.clone());

        if (bRand() > 0.45) {
          const bx = fx - f.rx * (1.5 + bRand() * 2.5);
          const bz = fz - f.rz * (1.5 + bRand() * 2.5);
          const by = terrain.getHeight(bx, bz);
          const bs = 0.7 + bRand() * 0.7;
          dummy.position.set(bx, by + 0.3, bz);
          dummy.rotation.set(0, bRand() * 6, 0);
          dummy.scale.set(bs, bs * 0.6, bs);
          dummy.updateMatrix();
          bushMats.push(dummy.matrix.clone());
        }
      }
    }

    // 3 rows of sunlit parasols marching down toward the turquoise surf!
    for (let row = 0; row < 3; row++) {
      if (bRand() > 0.72) continue;
      const sandDist = f.halfWidth + PROM_W + 13.5 + row * 9.5 + (bRand() - 0.5) * 2.4;
      const ux = f.x + f.rx * sandDist;
      const uz = f.z + f.rz * sandDist;
      const uy = terrain.getHeight(ux, uz);
      if (uy < 0.35) continue;

      dummy.position.set(ux, uy - 0.05, uz);
      dummy.rotation.set((bRand() - 0.5) * 0.08, bRand() * Math.PI * 2, (bRand() - 0.5) * 0.08);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMats.push(dummy.matrix.clone());
      if (row === 1 || bRand() > 0.35) {
        redCapMats.push(dummy.matrix.clone());
      } else {
        blueCapMats.push(dummy.matrix.clone());
      }

      // Pair a white sun lounger next to the umbrella facing the sea
      dummy.position.set(ux + f.tx * 1.15, uy, uz + f.tz * 1.15);
      dummy.rotation.set(0, Math.atan2(f.rx, f.rz), 0);
      dummy.updateMatrix();
      loungerMats.push(dummy.matrix.clone());
    }
  }

  addInstanced(parasolPoleGeo, silverSteelMat, poleMats, false);
  addInstanced(parasolCapGeo, redParasolMat, redCapMats, true);
  addInstanced(parasolCapGeo, blueParasolMat, blueCapMats, true);
  addInstanced(loungerGeo, loungerMat, loungerMats, false);

  const fPostGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.1, 0.14));
  const fRailGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.12, 1.0));
  const bushGeo = trackGeo(foliagePack.createShrubGeometry());
  const bushCols = bushMats.map((_, idx) => {
    const c = new THREE.Color();
    c.setHSL(0.22 + ((idx * 37) % 10) * 0.008, 0.18, 0.84 + ((idx * 19) % 7) * 0.03);
    return c;
  });
  addInstanced(fPostGeo, fenceWoodMat, fencePostMats, false);
  addInstanced(fRailGeo, fenceWoodMat, fenceRailMats, false);
  addInstanced(
    bushGeo,
    foliagePack.materials.shrubMat,
    bushMats,
    true,
    bushCols,
    foliagePack.materials.shrubDepthMat,
  );

  // Iconic White & Navy Sablettes Beach Lifeguard Watchtower Cabin (image_7a056243)
  const lgf = sampleAtDist(totalLen * 0.48);
  const lgx = lgf.x + lgf.rx * (lgf.halfWidth + PROM_W + 18);
  const lgz = lgf.z + lgf.rz * (lgf.halfWidth + PROM_W + 18);
  const lgy = Math.max(0.5, terrain.getHeight(lgx, lgz));
  const lgGroup = new THREE.Group();
  lgGroup.position.set(lgx, lgy, lgz);
  lgGroup.rotation.y = Math.atan2(lgf.rx, lgf.rz);

  const lgStilts = trackGeo(new THREE.BoxGeometry(0.22, 2.2, 0.22));
  for (const sx of [-1.4, 1.4]) {
    for (const sz of [-1.2, 1.2]) {
      const st = new THREE.Mesh(lgStilts, whiteConcreteMat);
      st.position.set(sx, 1.1, sz);
      lgGroup.add(st);
    }
  }
  const lgCabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 2.5, 2.8)), whiteConcreteMat);
  lgCabin.position.y = 3.35;
  lgCabin.castShadow = true;
  lgGroup.add(lgCabin);
  const lgRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.24, 3.4)), blueStairMat);
  lgRoof.position.y = 4.72;
  lgGroup.add(lgRoof);
  group.add(lgGroup);

  // =========================================================================
  // 7. WHITEWASHED ARCHED SABLETTES BEACHFRONT CAFÉ ARCADE + BLUE/WHITE UMBRELLAS
  //    (Matches image_16b783e3 left side right beside the Rond-Point!)
  // =========================================================================
  const arcadeMat = trackMat(new THREE.MeshStandardMaterial({ map: whiteArcadeTex, roughness: 0.78 }));
  const yellowTableMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 }));
  const cafePoleMats: THREE.Matrix4[] = [];
  const cafeCapMats: THREE.Matrix4[] = [];
  const cafeTableMats: THREE.Matrix4[] = [];

  for (let b = 0; b < 7; b++) {
    const bd = 20 + b * 32;
    if (bd > totalLen - 22) break;
    const bf = sampleAtDist(bd);
    const inOff = bf.halfWidth + 13.5;
    const bx = bf.x - bf.rx * inOff;
    const bz = bf.z - bf.rz * inOff;

    // Keep well clear of both Roundabouts & coastal NAFTAL station
    if (Math.hypot(bx - 132, bz - 224) < 42) continue;
    if (Math.hypot(bx - 604, bz - 192) < 34) continue;
    if (Math.hypot(bx - 604, bz + 92) < 34) continue;

    const bg = new THREE.Group();
    bg.position.set(bx, bf.y, bz);
    bg.rotation.y = bf.yaw;

    // 2-story whitewashed Mediterranean/Algerian arched beachfront café block
    const blockW = 12;
    const blockH = 8.4;
    const blockL = 26;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(blockW, blockH, blockL)), arcadeMat);
    body.position.set(0, blockH * 0.5, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    bg.add(body);

    // Raised sunlit sidewalk patio terrace in front (-X faces road)
    const terrace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(6.8, 0.35, blockL + 0.6)),
      whiteConcreteMat,
    );
    terrace.position.set(-(blockW * 0.5 + 3.4), 0.17, 0);
    terrace.receiveShadow = true;
    bg.add(terrace);

    // Low white terrace parapet wall
    const lowWall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.78, blockL + 0.4)),
      whiteConcreteMat,
    );
    lowWall.position.set(-(blockW * 0.5 + 6.6), 0.55, 0);
    bg.add(lowWall);

    // 4 Blue-and-white striped café terrace umbrellas + yellow bistro tables (image_16b783e3!)
    for (let u = 0; u < 4; u++) {
      const uz = -blockL * 0.36 + u * (blockL * 0.24);
      const wx = bx + bf.rx * (blockW * 0.5 + 3.4) + bf.tx * uz;
      const wz = bz + bf.rz * (blockW * 0.5 + 3.4) + bf.tz * uz;
      dummy.position.set(wx, bf.y + 0.35, wz);
      dummy.rotation.set(0, bf.yaw, 0);
      dummy.scale.set(1.05, 1.05, 1.05);
      dummy.updateMatrix();
      cafePoleMats.push(dummy.matrix.clone());
      cafeCapMats.push(dummy.matrix.clone());

      dummy.position.set(wx, bf.y + 0.92, wz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cafeTableMats.push(dummy.matrix.clone());
    }

    group.add(bg);
    rapier.addStaticBox({
      x: bx,
      y: bf.y + blockH * 0.5,
      z: bz,
      hx: blockW * 0.5 + 0.6,
      hy: blockH * 0.5,
      hz: blockL * 0.5 + 0.4,
      rotY: bf.yaw,
    });
  }

  const cafeTableGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 24));
  addInstanced(parasolPoleGeo, silverSteelMat, cafePoleMats, false);
  addInstanced(parasolCapGeo, blueParasolMat, cafeCapMats, true);
  addInstanced(cafeTableGeo, yellowTableMat, cafeTableMats, false);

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
