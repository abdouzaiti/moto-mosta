import * as THREE from 'three';
import type { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';

export interface NaftalStationPlacement {
  x: number;
  y: number;
  z: number;
  rot: number;
}

export interface NaftalStationAssets {
  group: THREE.Group;
  nightEmissives: THREE.MeshStandardMaterial[];
  nightLights: THREE.PointLight[];
  dispose: () => void;
}

/** Draws the stylized geometric NAFTAL corporate emblem + wordmark onto a 2D canvas */
function drawNaftalMark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  darkBg = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const ink = darkBg ? '#ffffff' : '#142952';
  const accent = '#f7c600';

  // Stylized geometric "JP / Naftal" twin speed-bars emblem
  ctx.fillStyle = ink;
  // Left curved J-hook bar
  ctx.beginPath();
  ctx.roundRect(-48, -22, 22, 34, 4);
  ctx.fill();
  ctx.fillStyle = darkBg ? '#0e367a' : accent;
  ctx.fillRect(-48, -22, 12, 22);

  // Center bold P-block
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(-21, -22, 26, 34, 4);
  ctx.fill();
  ctx.fillStyle = darkBg ? '#0e367a' : accent;
  ctx.fillRect(-13, -14, 10, 10);

  // Right 4 horizontal speed stripes
  ctx.fillStyle = ink;
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(10, -22 + i * 9, 28 - i * 3, 5);
  }

  // Wordmark underneath
  ctx.fillStyle = ink;
  ctx.font = 'italic 900 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NAFTAL', 0, 23);

  ctx.restore();
}

function createNaftalTextures(maxAnisotropy: number) {
  const textures: THREE.CanvasTexture[] = [];
  const prep = (c: HTMLCanvasElement, repeatX = 1, repeatY = 1) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAnisotropy;
    if (repeatX !== 1 || repeatY !== 1) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
    }
    t.needsUpdate = true;
    textures.push(t);
    return t;
  };

  // 1. Tall Yellow & Navy NAFTAL Price Totem (Photo 1 left)
  const totemCanvas = document.createElement('canvas');
  totemCanvas.width = 512;
  totemCanvas.height = 1024;
  const tc = totemCanvas.getContext('2d')!;
  tc.fillStyle = '#f8c800';
  tc.fillRect(0, 0, 512, 1024);

  // Subtle vertical framing lines
  tc.strokeStyle = 'rgba(20, 41, 82, 0.2)';
  tc.lineWidth = 4;
  tc.strokeRect(14, 14, 484, 996);

  // Top NAFTAL logo
  drawNaftalMark(tc, 256, 118, 2.35, false);

  // 24h/24 bilingual service bar
  tc.fillStyle = '#142952';
  tc.fillRect(34, 210, 444, 4);
  tc.fillStyle = '#142952';
  tc.font = '700 22px sans-serif';
  tc.textAlign = 'center';
  tc.fillText('STATION SERVICE 24h/24', 256, 246);
  tc.fillRect(34, 270, 444, 3);

  // 4 Fuel Price LED Rows (Super, Sans Plomb, Gasoil, Sirghaz GPL)
  const fuels = [
    { label: 'SUPER', price: '45.97', dot: '#dc2626' },
    { label: 'SANS PLOMB', price: '45.62', dot: '#eab308' },
    { label: 'GASOIL', price: '29.01', dot: '#16a34a' },
    { label: 'SIRGHAZ GPL', price: '09.00', dot: '#2563eb' },
  ];
  fuels.forEach((f, i) => {
    const y = 304 + i * 112;
    tc.fillStyle = '#142952';
    tc.font = '800 22px sans-serif';
    tc.textAlign = 'left';
    tc.fillText(f.label, 48, y + 22);

    // Fuel grade color dot
    tc.fillStyle = f.dot;
    tc.fillRect(428, y + 6, 36, 18);

    // Recessed navy digital LED price bar
    tc.fillStyle = '#0d1b36';
    tc.fillRect(44, y + 34, 424, 58);
    tc.strokeStyle = '#334d7a';
    tc.lineWidth = 3;
    tc.strokeRect(44, y + 34, 424, 58);

    // Glowing amber LED digits
    tc.fillStyle = '#ffd644';
    tc.font = '700 44px monospace';
    tc.textAlign = 'right';
    tc.fillText(`${f.price} DA`, 444, y + 77);
  });

  // Service Icons Grid (Photo 1 bottom of totem)
  const iconLabels = ['FUEL', 'SHOP', 'CAFE', 'AIR', 'OIL', 'WC', 'WASH', 'P'];
  iconLabels.forEach((lbl, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const ix = 48 + col * 108;
    const iy = 772 + row * 92;
    tc.fillStyle = '#142952';
    tc.fillRect(ix, iy, 92, 74);
    tc.fillStyle = '#f8c800';
    tc.font = '800 24px sans-serif';
    tc.textAlign = 'center';
    tc.fillText(lbl, ix + 46, iy + 46);
  });
  const totemTex = prep(totemCanvas);

  // 2. Tall Highway Pole Sign (Photo 1 upper-left)
  const poleSignCanvas = document.createElement('canvas');
  poleSignCanvas.width = 512;
  poleSignCanvas.height = 320;
  const psc = poleSignCanvas.getContext('2d')!;
  psc.fillStyle = '#f8c800';
  psc.fillRect(0, 0, 512, 320);
  psc.strokeStyle = '#142952';
  psc.lineWidth = 18;
  psc.strokeRect(10, 10, 492, 300);
  drawNaftalMark(psc, 256, 152, 3.1, false);
  const poleSignTex = prep(poleSignCanvas);

  // 3. Exact Photo 2 Dispenser Top Header (Blue swoosh + Yellow slash + Italic NAFTAL)
  const pHeadCanvas = document.createElement('canvas');
  pHeadCanvas.width = 512;
  pHeadCanvas.height = 140;
  const ph = pHeadCanvas.getContext('2d')!;
  const gradH = ph.createLinearGradient(0, 0, 512, 0);
  gradH.addColorStop(0, '#0f56a8');
  gradH.addColorStop(0.5, '#1b82d6');
  gradH.addColorStop(1, '#0b2d69');
  ph.fillStyle = gradH;
  ph.fillRect(0, 0, 512, 140);

  // Signature bright yellow diagonal top-left wedge & swoosh
  ph.fillStyle = '#f8c800';
  ph.beginPath();
  ph.moveTo(118, 0);
  ph.lineTo(315, 0);
  ph.lineTo(205, 140);
  ph.lineTo(132, 140);
  ph.closePath();
  ph.fill();

  // Flowing white/cyan wave curve
  ph.strokeStyle = 'rgba(186, 230, 253, 0.85)';
  ph.lineWidth = 10;
  ph.beginPath();
  ph.moveTo(190, 140);
  ph.quadraticCurveTo(310, 26, 512, 18);
  ph.stroke();

  // Emblem inside yellow zone
  drawNaftalMark(ph, 195, 58, 1.05, false);

  // Bold italic white NAFTAL wordmark on right (Photo 2!)
  ph.fillStyle = '#ffffff';
  ph.font = 'italic 900 54px sans-serif';
  ph.textAlign = 'right';
  ph.textBaseline = 'middle';
  ph.fillText('NAFTAL', 488, 86);
  const pumpHeaderTex = prep(pHeadCanvas);

  // 4. Exact Photo 2 Dispenser Lower Cabinet Panel (Blue wave + yellow triangle + NAFTAL)
  const pBaseCanvas = document.createElement('canvas');
  pBaseCanvas.width = 512;
  pBaseCanvas.height = 512;
  const pb = pBaseCanvas.getContext('2d')!;
  const gradB = pb.createLinearGradient(0, 0, 512, 512);
  gradB.addColorStop(0, '#2ea4e8');
  gradB.addColorStop(0.55, '#115cb8');
  gradB.addColorStop(1, '#072257');
  pb.fillStyle = gradB;
  pb.fillRect(0, 0, 512, 512);

  // Deep navy swooping lower-right crescent (exact Photo 2 motif)
  pb.fillStyle = '#08255c';
  pb.beginPath();
  pb.moveTo(140, 512);
  pb.quadraticCurveTo(170, 220, 512, 140);
  pb.lineTo(512, 512);
  pb.closePath();
  pb.fill();

  // Diagonal yellow accent band across top center-right
  pb.fillStyle = '#f8c800';
  pb.beginPath();
  pb.moveTo(225, 0);
  pb.lineTo(440, 0);
  pb.lineTo(290, 160);
  pb.closePath();
  pb.fill();

  // Soft glowing sky-blue arc line
  pb.strokeStyle = '#90d8ff';
  pb.lineWidth = 14;
  pb.beginPath();
  pb.moveTo(16, 405);
  pb.quadraticCurveTo(235, 360, 496, 170);
  pb.stroke();

  drawNaftalMark(pb, 165, 130, 1.5, false);

  pb.fillStyle = '#ffffff';
  pb.font = 'italic 900 66px sans-serif';
  pb.textAlign = 'right';
  pb.fillText('NAFTAL', 476, 464);
  const pumpBaseTex = prep(pBaseCanvas);

  // 5. Exact Photo 2 Central Charcoal-Black Metering Console
  const pConCanvas = document.createElement('canvas');
  pConCanvas.width = 512;
  pConCanvas.height = 512;
  const pc = pConCanvas.getContext('2d')!;
  pc.fillStyle = '#252624';
  pc.fillRect(0, 0, 512, 512);

  // Top backlit LCD price & liter display
  pc.fillStyle = '#12171d';
  pc.fillRect(156, 22, 200, 74);
  pc.fillStyle = '#89b4cc';
  pc.fillRect(166, 30, 180, 58);
  pc.fillStyle = '#152230';
  pc.font = '700 32px monospace';
  pc.textAlign = 'right';
  pc.fillText('1000.0', 336, 68);

  // Center recessed screen & keypad
  pc.fillStyle = '#171817';
  pc.fillRect(152, 136, 208, 250);
  pc.fillStyle = '#c8be8b';
  pc.fillRect(178, 198, 156, 86);
  pc.fillStyle = '#333633';
  pc.fillRect(178, 304, 68, 56);
  pc.fillRect(266, 304, 68, 56);

  // Left color-coded fuel grade panels (Red SUPER + Yellow SANS PLOMB)
  pc.fillStyle = '#c81e24';
  pc.fillRect(18, 132, 58, 132);
  pc.fillStyle = '#e5b812';
  pc.fillRect(82, 132, 52, 132);
  pc.fillStyle = '#ffffff';
  pc.font = '700 13px sans-serif';
  pc.textAlign = 'center';
  pc.fillText('SUPER', 47, 250);
  pc.fillStyle = '#111827';
  pc.fillText('S/P', 108, 250);

  // Right color-coded fuel grade panels (Teal/Blue + Green GASOIL)
  pc.fillStyle = '#1f5f73';
  pc.fillRect(378, 132, 52, 132);
  pc.fillStyle = '#168a52';
  pc.fillRect(436, 132, 58, 132);
  pc.fillStyle = '#ffffff';
  pc.fillText('GPL', 404, 250);
  pc.fillText('GASOIL', 465, 250);
  const pumpConsoleTex = prep(pConCanvas);

  // 6. Canopy Corner NAFTAL Logo Plaque
  const cornerCanvas = document.createElement('canvas');
  cornerCanvas.width = 256;
  cornerCanvas.height = 128;
  const cc = cornerCanvas.getContext('2d')!;
  cc.fillStyle = '#f8c800';
  cc.fillRect(0, 0, 256, 128);
  drawNaftalMark(cc, 128, 62, 1.35, false);
  const canopyLogoTex = prep(cornerCanvas);

  // 7. Algerian National Flag (Photo 1 entrance left flagpole!)
  const dzCanvas = document.createElement('canvas');
  dzCanvas.width = 256;
  dzCanvas.height = 170;
  const dz = dzCanvas.getContext('2d')!;
  dz.fillStyle = '#006233';
  dz.fillRect(0, 0, 128, 170);
  dz.fillStyle = '#ffffff';
  dz.fillRect(128, 0, 128, 170);
  // Crimson crescent
  dz.fillStyle = '#d21034';
  dz.beginPath();
  dz.arc(128, 85, 40, 0.45, Math.PI * 2 - 0.45);
  dz.fill();
  dz.fillStyle = '#ffffff';
  dz.beginPath();
  dz.arc(138, 85, 32, 0, Math.PI * 2);
  dz.fill();
  // Cover green side inside crescent cutout
  dz.fillStyle = '#006233';
  dz.beginPath();
  dz.arc(128, 85, 32, Math.PI * 0.5, Math.PI * 1.5);
  dz.fill();
  // Red star
  dz.fillStyle = '#d21034';
  dz.beginPath();
  for (let i = 0; i < 5; i++) {
    const a1 = ((i * 72 - 18) * Math.PI) / 180;
    const a2 = (((i * 72 + 18) * Math.PI) / 180);
    const sx = 147 + Math.cos(a1) * 14;
    const sy = 85 + Math.sin(a1) * 14;
    const ix = 147 + Math.cos(a2) * 6;
    const iy = 85 + Math.sin(a2) * 6;
    if (i === 0) dz.moveTo(sx, sy);
    else dz.lineTo(sx, sy);
    dz.lineTo(ix, iy);
  }
  dz.closePath();
  dz.fill();
  const algeriaFlagTex = prep(dzCanvas);

  // 8. Yellow NAFTAL Corporate Flag
  const nfCanvas = document.createElement('canvas');
  nfCanvas.width = 256;
  nfCanvas.height = 170;
  const nf = nfCanvas.getContext('2d')!;
  nf.fillStyle = '#f8c800';
  nf.fillRect(0, 0, 256, 170);
  nf.fillStyle = '#142952';
  nf.fillRect(0, 146, 256, 24);
  drawNaftalMark(nf, 128, 72, 1.45, false);
  const naftalFlagTex = prep(nfCanvas);

  // 9. Yellow & White Painted Curb Stripe (Photo 1 entrance approach)
  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 256;
  curbCanvas.height = 64;
  const cb = curbCanvas.getContext('2d')!;
  cb.fillStyle = '#f8c800';
  cb.fillRect(0, 0, 128, 64);
  cb.fillStyle = '#f1f5f9';
  cb.fillRect(128, 0, 128, 64);
  const curbStripeTex = prep(curbCanvas, 10, 1);

  // 10. Black & Yellow Striped Speed Bump (Photo 1 bottom right)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 64;
  const bp = bumpCanvas.getContext('2d')!;
  bp.fillStyle = '#1a1d22';
  bp.fillRect(0, 0, 128, 64);
  bp.fillStyle = '#f8c800';
  bp.fillRect(128, 0, 128, 64);
  const speedBumpTex = prep(bumpCanvas, 8, 1);

  // 11. Glass Boutique Storefront (Photo 1 right)
  const shopCanvas = document.createElement('canvas');
  shopCanvas.width = 512;
  shopCanvas.height = 256;
  const sc = shopCanvas.getContext('2d')!;
  sc.fillStyle = '#1e2c3e';
  sc.fillRect(0, 0, 512, 256);
  // Warm interior glow gradient behind glass
  const sg = sc.createLinearGradient(0, 0, 0, 256);
  sg.addColorStop(0, '#2a4158');
  sg.addColorStop(0.65, '#3b5369');
  sg.addColorStop(1, '#586978');
  sc.fillStyle = sg;
  sc.fillRect(12, 12, 488, 232);
  // Crisp white aluminum glass mullions (Photo 1 shop facade)
  sc.fillStyle = '#eef2f6';
  for (let i = 0; i <= 6; i++) {
    sc.fillRect(i * 84, 0, 10, 256);
  }
  sc.fillRect(0, 0, 512, 14);
  sc.fillRect(0, 88, 512, 10);
  sc.fillRect(0, 240, 512, 16);
  // Blue/yellow door stripe
  sc.fillStyle = '#f8c800';
  sc.fillRect(178, 152, 156, 8);
  const shopGlassTex = prep(shopCanvas);

  return {
    totemTex,
    poleSignTex,
    pumpHeaderTex,
    pumpBaseTex,
    pumpConsoleTex,
    canopyLogoTex,
    algeriaFlagTex,
    naftalFlagTex,
    curbStripeTex,
    speedBumpTex,
    shopGlassTex,
    dispose: () => textures.forEach((t) => t.dispose()),
  };
}

/**
 * Builds the exact iconic NAFTAL highway service station seen in the user's reference photos:
 * - Wide cantilevered yellow/royal-blue canopy with metallic corrugated soffit & recessed LED downlights
 * - Brushed aluminum columns with angled royal-blue/yellow overhead display lightboxes
 * - Exact Photo 2 NAFTAL arched silver fuel dispensers with curved black hoses & color nozzles
 * - Raised blue/yellow bullnose pump islands + red fire-extinguisher safety stands + waste bins
 * - Modern glass NAFTAL Boutique service shop
 * - Tall iconic yellow & navy-blue NAFTAL fuel price totem + highway logo pole sign
 * - Yellow-and-white curbed grassy entrance berms, Algerian & NAFTAL flags, and globe bollard lamps
 */
export function buildNaftalGasStations(
  placements: NaftalStationPlacement[],
  rapier: RapierPhysicsWorld,
  maxAnisotropy = 8,
): NaftalStationAssets {
  const root = new THREE.Group();
  root.name = 'NaftalGasStations';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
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

  const tex = createNaftalTextures(maxAnisotropy);

  // --- Calibrated Exact NAFTAL Brand PBR Materials ---
  const naftalYellowMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf6c300,
      roughness: 0.28,
      metalness: 0.12,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
    }),
  );
  const naftalBlueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x13387d,
      roughness: 0.32,
      metalness: 0.22,
      clearcoat: 0.45,
    }),
  );
  const naftalNavyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0d214a,
      roughness: 0.42,
      metalness: 0.25,
    }),
  );
  const canopyWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe9eef4,
      roughness: 0.4,
      metalness: 0.22,
    }),
  );
  const silverSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2cbd6,
      metalness: 0.84,
      roughness: 0.26,
    }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22262d,
      metalness: 0.62,
      roughness: 0.44,
    }),
  );
  const asphaltApronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x454950,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const concreteIslandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8e939a,
      roughness: 0.86,
    }),
  );
  const grassBermMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b742c,
      roughness: 0.92,
    }),
  );
  const curbStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.curbStripeTex,
      roughness: 0.72,
    }),
  );
  const speedBumpMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.speedBumpTex,
      roughness: 0.78,
    }),
  );
  const redFireStandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcc2222,
      roughness: 0.4,
      metalness: 0.3,
    }),
  );
  const hoseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.75,
    }),
  );

  // Emissive / Backlit Signage Materials (brighten automatically at dusk & night)
  const canopyLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff6e5,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  );
  nightEmissives.push(canopyLedMat);

  const lightboxScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdce6f2,
      emissive: 0xbad4f5,
      emissiveIntensity: 0.3,
      roughness: 0.18,
      metalness: 0.15,
    }),
  );
  nightEmissives.push(lightboxScreenMat);

  const totemFrontMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.totemTex,
      emissive: 0xffe499,
      emissiveMap: tex.totemTex,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    }),
  );
  nightEmissives.push(totemFrontMat);

  const poleSignFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.poleSignTex,
      emissive: 0xffe499,
      emissiveMap: tex.poleSignTex,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    }),
  );
  nightEmissives.push(poleSignFaceMat);

  const pumpHeaderMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.pumpHeaderTex,
      emissive: 0x8cc8ff,
      emissiveMap: tex.pumpHeaderTex,
      emissiveIntensity: 0.25,
      roughness: 0.24,
      metalness: 0.15,
    }),
  );
  nightEmissives.push(pumpHeaderMat);

  const pumpBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.pumpBaseTex,
      roughness: 0.26,
      metalness: 0.22,
    }),
  );

  const pumpConsoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.pumpConsoleTex,
      roughness: 0.45,
      metalness: 0.15,
    }),
  );

  const canopyLogoMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.canopyLogoTex,
      roughness: 0.28,
    }),
  );

  const shopGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.shopGlassTex,
      emissive: 0xffd79e,
      emissiveMap: tex.shopGlassTex,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.42,
    }),
  );
  nightEmissives.push(shopGlassMat);

  const algeriaFlagMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.algeriaFlagTex,
      side: THREE.DoubleSide,
      roughness: 0.72,
    }),
  );

  const naftalFlagMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.naftalFlagTex,
      side: THREE.DoubleSide,
      roughness: 0.72,
    }),
  );

  const globeLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff0cc,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    }),
  );
  nightEmissives.push(globeLampMat);

  // Shared Reusable Dispenser Sub-Geometries (Exact Photo 2 NAFTAL Dispenser)
  const archTubeCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 0.0, 0),
    new THREE.Vector3(-0.66, 0.58, 0),
    new THREE.Vector3(-0.56, 1.32, 0),
    new THREE.Vector3(-0.52, 2.28, 0),
  ]);
  const archTubeCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.62, 0.0, 0),
    new THREE.Vector3(0.66, 0.58, 0),
    new THREE.Vector3(0.56, 1.32, 0),
    new THREE.Vector3(0.52, 2.28, 0),
  ]);
  const archTubeGeoL = trackGeo(new THREE.TubeGeometry(archTubeCurveL, 28, 0.072, 20, false));
  const archTubeGeoR = trackGeo(new THREE.TubeGeometry(archTubeCurveR, 28, 0.072, 20, false));

  // Looping rubber fuel hoses on outer sides of the dispenser
  const hoseCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 2.15, 0.14),
    new THREE.Vector3(-0.84, 1.25, 0.2),
    new THREE.Vector3(-0.88, 0.42, 0.18),
    new THREE.Vector3(-0.64, 0.92, 0.14),
  ]);
  const hoseCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.56, 2.15, 0.14),
    new THREE.Vector3(0.84, 1.25, 0.2),
    new THREE.Vector3(0.88, 0.42, 0.18),
    new THREE.Vector3(0.64, 0.92, 0.14),
  ]);
  const hoseGeoL = trackGeo(new THREE.TubeGeometry(hoseCurveL, 32, 0.022, 14, false));
  const hoseGeoR = trackGeo(new THREE.TubeGeometry(hoseCurveR, 32, 0.022, 14, false));

  const pumpHeaderGeo = trackGeo(new THREE.BoxGeometry(1.52, 0.34, 0.52));
  const pumpConsoleGeo = trackGeo(new THREE.BoxGeometry(0.96, 1.02, 0.44));
  const pumpBaseGeo = trackGeo(new THREE.BoxGeometry(0.96, 0.72, 0.46));
  const nozzleGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.22, 0.08));

  const nozzleRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }));
  const nozzleYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
  const nozzleGreenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4 }));

  const createNaftalPump = (): THREE.Group => {
    const p = new THREE.Group();

    // Lower blue wave NAFTAL cabinet
    const base = new THREE.Mesh(pumpBaseGeo, [
      silverSteelMat,
      silverSteelMat,
      darkMetalMat,
      darkMetalMat,
      pumpBaseMat,
      pumpBaseMat,
    ]);
    base.position.y = 0.36;
    base.castShadow = true;
    p.add(base);

    // Charcoal central metering console
    const consoleBox = new THREE.Mesh(pumpConsoleGeo, [
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      pumpConsoleMat,
      pumpConsoleMat,
    ]);
    consoleBox.position.y = 1.23;
    consoleBox.castShadow = true;
    p.add(consoleBox);

    // Signature curved brushed-silver twin arches
    const archL = new THREE.Mesh(archTubeGeoL, silverSteelMat);
    const archR = new THREE.Mesh(archTubeGeoR, silverSteelMat);
    archL.castShadow = true;
    archR.castShadow = true;
    p.add(archL, archR);

    // Curved NAFTAL blue/yellow illuminated top header
    const header = new THREE.Mesh(pumpHeaderGeo, [
      naftalBlueMat,
      naftalBlueMat,
      silverSteelMat,
      silverSteelMat,
      pumpHeaderMat,
      pumpHeaderMat,
    ]);
    header.position.y = 2.38;
    header.castShadow = true;
    p.add(header);

    // Curved flexible hoses + colored nozzles
    p.add(new THREE.Mesh(hoseGeoL, hoseMat));
    p.add(new THREE.Mesh(hoseGeoR, hoseMat));

    const nozRed = new THREE.Mesh(nozzleGeo, nozzleRedMat);
    nozRed.position.set(-0.62, 0.96, 0.14);
    const nozYel = new THREE.Mesh(nozzleGeo, nozzleYellowMat);
    nozYel.position.set(-0.62, 0.96, -0.14);
    const nozGrn = new THREE.Mesh(nozzleGeo, nozzleGreenMat);
    nozGrn.position.set(0.62, 0.96, 0.14);
    p.add(nozRed, nozYel, nozGrn);

    return p;
  };

  // Helper: Red metal fire-extinguisher & safety stand (seen clearly in Photos 1 & 3!)
  const createRedFireStand = (): THREE.Group => {
    const f = new THREE.Group();
    const frameL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 1.32, 0.06)), redFireStandMat);
    frameL.position.set(-0.34, 0.66, 0);
    const frameR = frameL.clone();
    frameR.position.x = 0.34;
    const topBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.08, 0.08)), redFireStandMat);
    topBar.position.set(0, 1.32, 0);
    const tray = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.74, 0.24, 0.42)), redFireStandMat);
    tray.position.set(0, 0.28, 0);
    const ext = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.62, 20)), redFireStandMat);
    ext.position.set(0, 0.72, 0);
    f.add(frameL, frameR, topBar, tray, ext);
    return f;
  };

  // --- Build Each Placed NAFTAL Highway Service Station ---
  for (const st of placements) {
    const g = new THREE.Group();
    g.position.set(st.x, st.y, st.z);
    g.rotation.y = st.rot;

    const cosR = Math.cos(st.rot);
    const sinR = Math.sin(st.rot);
    const addLocalCollider = (lx: number, ly: number, lz: number, hx: number, hy: number, hz: number) => {
      const wx = st.x + lx * cosR + lz * sinR;
      const wz = st.z - lx * sinR + lz * cosR;
      rapier.addStaticBox({ x: wx, y: st.y + ly, z: wz, hx, hy, hz, rotY: st.rot });
    };

    // 1. Wide Asphalt Forecourt Apron connecting seamlessly to the highway (+Z faces the road)
    const apron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(38, 0.22, 26)), asphaltApronMat);
    apron.position.set(0, 0.02, 1.5);
    apron.receiveShadow = true;
    g.add(apron);

    // Black & yellow striped highway entry/exit speed bumps
    for (const sx of [-15.5, 15.5]) {
      const bump = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.14, 11.5)), speedBumpMat);
      bump.position.set(sx, 0.13, 8.2);
      g.add(bump);
    }

    // 2. Iconic Wide Cantilevered NAFTAL Canopy (28m x 13.5m, 5.7m height)
    const canopyY = 5.85;
    const canopyW = 28.5;
    const canopyD = 13.6;

    // Silver-white corrugated soffit ceiling core
    const soffit = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(canopyW - 0.5, 0.36, canopyD - 0.5)),
      canopyWhiteMat,
    );
    soffit.position.set(-1.5, canopyY, -0.5);
    soffit.castShadow = true;
    soffit.receiveShadow = true;
    g.add(soffit);

    // Signature vibrant NAFTAL Yellow beveled fascia wrapping all 4 sides (Photos 1 & 3!)
    const fascia = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(canopyW, 0.92, canopyD)),
      naftalYellowMat,
    );
    fascia.position.set(-1.5, canopyY + 0.36, -0.5);
    fascia.castShadow = true;
    g.add(fascia);

    // Signature Royal Blue upper trim rim directly above the yellow fascia (Photo 3!)
    const blueRim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(canopyW + 0.18, 0.22, canopyD + 0.18)),
      naftalBlueMat,
    );
    blueRim.position.set(-1.5, canopyY + 0.88, -0.5);
    g.add(blueRim);

    // Clean white upper roof cap
    const roofCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(canopyW - 0.4, 0.14, canopyD - 0.4)),
      canopyWhiteMat,
    );
    roofCap.position.set(-1.5, canopyY + 1.02, -0.5);
    g.add(roofCap);

    // Small NAFTAL emblem plaque on the left front yellow canopy fascia (Photos 1 & 3)
    const cornerLogo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.7, 0.78)), canopyLogoMat);
    cornerLogo.position.set(-14.2, canopyY + 0.36, canopyD * 0.5 - 0.48);
    g.add(cornerLogo);

    // 12 Recessed Square LED Ceiling Downlights under canopy
    const ledGeo = trackGeo(new THREE.PlaneGeometry(0.95, 0.95));
    for (let ix = -12; ix <= 9; ix += 7) {
      for (const iz of [-4.2, -0.5, 3.2]) {
        const led = new THREE.Mesh(ledGeo, canopyLedMat);
        led.rotation.x = Math.PI / 2;
        led.position.set(ix, canopyY - 0.19, iz);
        g.add(led);
      }
    }

    // 3. Three Refueling Islands with Blue/Yellow Curbs, Silver Columns, Overhead Blue/Yellow Lightboxes & Photo 2 Dispensers!
    const islandXs = [-11.5, -4.5, 2.5];
    const islandGeo = trackGeo(new THREE.BoxGeometry(1.65, 0.24, 9.6));
    const islandTopGeo = trackGeo(new THREE.BoxGeometry(1.52, 0.08, 9.45));
    const bullnoseGeo = trackGeo(new THREE.CylinderGeometry(0.825, 0.825, 0.24, 32));
    const colGeo = trackGeo(new THREE.BoxGeometry(0.46, 5.7, 0.46));
    const colCapGeo = trackGeo(new THREE.BoxGeometry(1.2, 0.36, 1.2));
    const lightboxBodyGeo = trackGeo(new THREE.BoxGeometry(0.32, 1.38, 1.95));
    const lightboxYellowCapGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.36, 1.98));
    const lightboxScreenGeo = trackGeo(new THREE.PlaneGeometry(1.68, 1.12));

    islandXs.forEach((ix) => {
      const islandGroup = new THREE.Group();
      islandGroup.position.set(ix, 0.12, -0.5);

      // Raised blue-sided island + yellow edge curb + concrete top (Photo 3!)
      const iBody = new THREE.Mesh(islandGeo, naftalBlueMat);
      iBody.position.y = 0.12;
      iBody.receiveShadow = true;
      islandGroup.add(iBody);

      const iTop = new THREE.Mesh(islandTopGeo, concreteIslandMat);
      iTop.position.y = 0.25;
      iTop.receiveShadow = true;
      islandGroup.add(iTop);

      for (const endZ of [-4.8, 4.8]) {
        const bull = new THREE.Mesh(bullnoseGeo, naftalBlueMat);
        bull.position.set(0, 0.12, endZ);
        islandGroup.add(bull);

        const bullTop = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.07, 32)),
          naftalYellowMat,
        );
        bullTop.position.set(0, 0.25, endZ);
        islandGroup.add(bullTop);
      }

      // Tall Silver Structural Column + Flared Capital at center of island
      const col = new THREE.Mesh(colGeo, silverSteelMat);
      col.position.set(0, 2.95, 0);
      col.castShadow = true;
      islandGroup.add(col);

      const cap = new THREE.Mesh(colCapGeo, silverSteelMat);
      cap.position.set(0, 5.56, 0);
      islandGroup.add(cap);

      // Signature Photo 3 Angled Royal-Blue & Yellow Overhead Column Lightbox Display!
      const lbGroup = new THREE.Group();
      lbGroup.position.set(0, 3.65, 1.05);
      const lbBody = new THREE.Mesh(lightboxBodyGeo, naftalBlueMat);
      lbBody.castShadow = true;
      lbGroup.add(lbBody);
      const lbCap = new THREE.Mesh(lightboxYellowCapGeo, naftalYellowMat);
      lbCap.position.y = 0.86;
      lbGroup.add(lbCap);
      const screenL = new THREE.Mesh(lightboxScreenGeo, lightboxScreenMat);
      screenL.rotation.y = -Math.PI / 2;
      screenL.position.x = -0.17;
      const screenR = new THREE.Mesh(lightboxScreenGeo, lightboxScreenMat);
      screenR.rotation.y = Math.PI / 2;
      screenR.position.x = 0.17;
      lbGroup.add(screenL, screenR);
      islandGroup.add(lbGroup);

      // 2 Exact Photo 2 NAFTAL Fuel Dispensers per island (facing driving lanes)
      for (const pz of [-2.45, 2.55]) {
        const pump = createNaftalPump();
        pump.position.set(0, 0.28, pz);
        pump.rotation.y = Math.PI / 2;
        islandGroup.add(pump);
      }

      // Blue & yellow waste bin on front bullnose end
      const bin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.88, 0.48)), naftalNavyMat);
      bin.position.set(0, 0.68, 4.45);
      const binRim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.14, 0.52)), naftalYellowMat);
      binRim.position.set(0, 1.15, 4.45);
      islandGroup.add(bin, binRim);

      g.add(islandGroup);

      // Rapier collision box along the narrow pump island (leaving wide 5.2m driving lanes between islands!)
      addLocalCollider(ix, 1.5, -0.5, 0.95, 1.6, 5.2);
    });

    // Red Metal Fire-Safety / Extinguisher Stands next to outer islands (Photos 1 & 3)
    const fire1 = createRedFireStand();
    fire1.position.set(-14.2, 0.14, 3.8);
    const fire2 = createRedFireStand();
    fire2.position.set(5.4, 0.14, 3.8);
    g.add(fire1, fire2);

    // 4. Modern Glass-Front NAFTAL Service Shop / Boutique (Photo 1 right)
    const shopGroup = new THREE.Group();
    shopGroup.position.set(11.6, 0.12, -2.2);

    const shopBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 4.2, 7.6)), [
      shopGlassMat,
      shopGlassMat,
      canopyWhiteMat,
      canopyWhiteMat,
      shopGlassMat,
      naftalNavyMat,
    ]);
    shopBody.position.y = 2.1;
    shopBody.castShadow = true;
    shopBody.receiveShadow = true;
    shopGroup.add(shopBody);

    // Shop roof fascia: dark navy + bright NAFTAL yellow band + corner emblem
    const shopFasciaBlue = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(10.1, 0.42, 8.1)),
      naftalBlueMat,
    );
    shopFasciaBlue.position.y = 4.42;
    const shopFasciaYellow = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(10.0, 0.56, 8.0)),
      naftalYellowMat,
    );
    shopFasciaYellow.position.y = 4.08;
    const shopLogo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.8, 0.72)), canopyLogoMat);
    shopLogo.position.set(-2.6, 4.08, 4.02);
    shopGroup.add(shopFasciaBlue, shopFasciaYellow, shopLogo);
    g.add(shopGroup);
    addLocalCollider(11.6, 2.2, -2.2, 5.1, 2.4, 4.1);

    // 5. Iconic Tall Yellow & Deep Navy NAFTAL Price Totem (Photo 1 far left!)
    const totemGroup = new THREE.Group();
    totemGroup.position.set(-17.8, 0.12, 10.6);
    totemGroup.rotation.y = 0.18;

    // Bright yellow front pylon body with full price board texture on front & back
    const totemYellow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 8.8, 0.65)), [
      naftalYellowMat,
      naftalYellowMat,
      naftalYellowMat,
      naftalYellowMat,
      totemFrontMat,
      totemFrontMat,
    ]);
    totemYellow.position.y = 4.4;
    totemYellow.castShadow = true;
    totemGroup.add(totemYellow);

    // Signature offset deep navy-blue rear vertical spine rising slightly higher (Photo 1!)
    const totemSpine = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.15, 9.45, 0.68)),
      naftalNavyMat,
    );
    totemSpine.position.set(0.88, 4.72, -0.18);
    totemSpine.castShadow = true;
    totemGroup.add(totemSpine);
    g.add(totemGroup);
    addLocalCollider(-17.8, 4.5, 10.6, 1.4, 4.5, 0.6);

    // 6. Secondary High Pole-Mounted NAFTAL Highway Logo Sign (Photo 1 behind totem!)
    const highPole = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 9.6, 20)),
      silverSteelMat,
    );
    highPole.position.set(-16.2, 4.9, 1.2);
    highPole.castShadow = true;
    g.add(highPole);

    const highSignBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 2.0, 0.34)), [
      naftalNavyMat,
      naftalNavyMat,
      naftalNavyMat,
      naftalNavyMat,
      poleSignFaceMat,
      poleSignFaceMat,
    ]);
    highSignBox.position.set(-16.2, 10.2, 1.2);
    highSignBox.castShadow = true;
    g.add(highSignBox);

    // 7. Yellow-and-White Striped Approach Curbs, Grassy Berms, Algerian + NAFTAL Flags & Globe Lamps (Photo 1!)
    const bermLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.32, 14.5)), grassBermMat);
    bermLeft.position.set(-17.6, 0.18, 2.4);
    bermLeft.receiveShadow = true;
    g.add(bermLeft);

    const curbLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.35, 0.36, 14.8)), curbStripeMat);
    curbLeft.position.set(-15.9, 0.2, 2.4);
    g.add(curbLeft);

    const bermRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.5, 0.32, 3.2)), grassBermMat);
    bermRight.position.set(11.4, 0.18, 4.2);
    bermRight.receiveShadow = true;
    g.add(bermRight);

    const curbRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.8, 0.36, 0.35)), curbStripeMat);
    curbRight.position.set(11.4, 0.2, 5.85);
    g.add(curbRight);

    // Row of 5 Flagpoles along the left grassy entrance strip (Algerian flag first, then NAFTAL yellow flags!)
    const flagpoleGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.065, 5.8, 16));
    const flagClothGeo = trackGeo(new THREE.PlaneGeometry(1.75, 1.12));
    const globeGeo = trackGeo(new THREE.SphereGeometry(0.24, 20, 16));
    const bollardGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 16));

    for (let f = 0; f < 5; f++) {
      const fz = 8.4 - f * 2.75;
      const fp = new THREE.Mesh(flagpoleGeo, silverSteelMat);
      fp.position.set(-16.9, 3.0, fz);
      g.add(fp);

      const cloth = new THREE.Mesh(flagClothGeo, f === 0 ? algeriaFlagMat : naftalFlagMat);
      cloth.position.set(-16.9 + 0.9, 5.25, fz + 0.15);
      cloth.rotation.y = 0.22;
      g.add(cloth);

      // White garden globe lamp between poles (Photo 1!)
      if (f % 2 === 0) {
        const stem = new THREE.Mesh(bollardGeo, silverSteelMat);
        stem.position.set(-17.3, 0.6, fz - 1.2);
        const globe = new THREE.Mesh(globeGeo, globeLampMat);
        globe.position.set(-17.3, 1.15, fz - 1.2);
        g.add(stem, globe);
      }
    }

    // Bright overhead station floodlight for glowing night refueling
    const forecourtLight = new THREE.PointLight(0xfff5e0, 0, 38, 1.35);
    forecourtLight.position.set(-4.5, 5.3, -0.5);
    g.add(forecourtLight);
    nightLights.push(forecourtLight);

    root.add(g);
  }

  return {
    group: root,
    nightEmissives,
    nightLights,
    dispose: () => {
      tex.dispose();
      geometries.forEach((geo) => geo.dispose());
      materials.forEach((mat) => mat.dispose());
    },
  };
}
