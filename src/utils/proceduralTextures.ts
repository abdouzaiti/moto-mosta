import * as THREE from 'three';
import asphaltImgUrl from '../assets/images/tex_asphalt_road_1797218264105.jpg';
import sandImgUrl from '../assets/images/tex_coastal_sand_1797218264888.jpg';
import grassImgUrl from '../assets/images/tex_mediterranean_grass_1797218262470.jpg';
import rockImgUrl from '../assets/images/tex_mountain_rock_1797218263717.jpg';
import terracottaImgUrl from '../assets/images/tex_terracotta_roof_1797218268687.jpg';
import villaFacadeImgUrl from '../assets/images/tex_villa_facade_1797218264395.jpg';
import { createSeededRandom } from './math';

export interface ProceduralTexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  terrainDetailBump: THREE.CanvasTexture;
  mountainRockMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  sandMap: THREE.CanvasTexture;
  terracottaMap: THREE.CanvasTexture;
  stuccoMap: THREE.CanvasTexture;
  stoneBridgeMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  sunGlowMap: THREE.CanvasTexture;
  sunAnamorphicMap: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function loadImageIntoCanvas(
  url: string,
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  onDraw?: (img: HTMLImageElement, ctx: CanvasRenderingContext2D) => void,
): void {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (onDraw) {
      onDraw(img, ctx);
    } else {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    tex.needsUpdate = true;
  };
  img.src = url;
}

export function createProceduralTextures(maxAnisotropy = 8): ProceduralTexturePack {
  const rand = createSeededRandom(42077);

  // =========================================================================
  // 1. PHOTOREALISTIC ASPHALT HIGHWAY (1024x1024) + Luminance Bump/Roughness
  // =========================================================================
  const asphaltSize = 1024;
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = asphaltSize;
  asphaltCanvas.height = asphaltSize;
  const actx = asphaltCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d')!;

  // Instant high-detail procedural base (upgraded seamlessly once JPG decodes)
  actx.fillStyle = '#33363b';
  actx.fillRect(0, 0, asphaltSize, asphaltSize);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  const drawWearTrack = (ctx: CanvasRenderingContext2D, xCenter: number, w: number, h: number, color: string) => {
    const grad = ctx.createLinearGradient(xCenter - w, 0, xCenter + w, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(xCenter - w, 0, w * 2, h);
  };
  drawWearTrack(actx, 280, 92, asphaltSize, 'rgba(18,20,24,0.24)');
  drawWearTrack(actx, 744, 92, asphaltSize, 'rgba(18,20,24,0.24)');
  drawWearTrack(rctx, 140, 46, 512, 'rgba(105,105,105,0.48)');
  drawWearTrack(rctx, 372, 46, 512, 'rgba(105,105,105,0.48)');

  for (let i = 0; i < 16000; i++) {
    const x = rand() * asphaltSize;
    const y = rand() * asphaltSize;
    const size = 1 + rand() * 2.5;
    const shade = Math.floor(40 + rand() * 44);
    actx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    actx.fillRect(x, y, size, size);

    const bShade = Math.floor(88 + rand() * 84);
    bctx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
    bctx.fillRect(x * 0.5, y * 0.5, size * 0.7, size * 0.7);
  }

  // Fallback road lines
  actx.fillStyle = '#e6e3d8';
  actx.fillRect(46, 0, 20, asphaltSize);
  actx.fillRect(asphaltSize - 66, 0, 20, asphaltSize);
  actx.fillRect(asphaltSize / 2 - 8, 70, 16, 380);
  actx.fillRect(asphaltSize / 2 - 8, 590, 16, 360);

  const asphaltMap = configureTexture(
    new THREE.CanvasTexture(asphaltCanvas),
    true,
    1,
    1,
    maxAnisotropy,
  );
  const asphaltRoughness = configureTexture(
    new THREE.CanvasTexture(roughCanvas),
    false,
    1,
    1,
    maxAnisotropy,
  );
  const asphaltBump = configureTexture(
    new THREE.CanvasTexture(bumpCanvas),
    false,
    1,
    1,
    maxAnisotropy,
  );

  // Load real photographic asphalt texture: rotate 90deg so stripes run vertically along V,
  // crop clean center asphalt, add symmetric weathered outer shoulder lines & dashed center,
  // and extract high-frequency micro-aggregate bump & roughness directly from the photo!
  loadImageIntoCanvas(asphaltImgUrl, asphaltCanvas, asphaltMap, (img, ctx) => {
    ctx.save();
    ctx.translate(asphaltSize * 0.5, asphaltSize * 0.5);
    ctx.rotate(Math.PI / 2);
    // Draw rotated photo slightly scaled horizontally to frame clean asphalt surface
    ctx.drawImage(img, -asphaltSize * 0.5, -asphaltSize * 0.5, asphaltSize, asphaltSize);
    ctx.restore();

    // Subtle dark asphalt glaze so tire lanes have GTA-grade contrast under harsh Mediterranean sun
    ctx.fillStyle = 'rgba(20, 23, 28, 0.14)';
    ctx.fillRect(0, 0, asphaltSize, asphaltSize);

    // Ensure crisp symmetric weathered outer white shoulder lines on both left & right edges
    // (the source photo has a top line + center dash; painting matching subtly weathered right line makes both lanes symmetrical)
    const drawWeatheredLine = (x: number, w: number, yStart: number, h: number) => {
      ctx.fillStyle = 'rgba(232, 229, 218, 0.86)';
      ctx.fillRect(x, yStart, w, h);
      const lineRand = createSeededRandom(Math.floor(x * 13 + yStart));
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = `rgba(52, 55, 60, ${0.18 + lineRand() * 0.35})`;
        ctx.fillRect(x + lineRand() * w, yStart + lineRand() * h, 2 + lineRand() * 3, 2 + lineRand() * 4);
      }
    };
    drawWeatheredLine(42, 18, 0, asphaltSize);
    drawWeatheredLine(asphaltSize - 60, 18, 0, asphaltSize);

    // Derive micro-aggregate bump & roughness maps from the real photographic asphalt
    bctx.drawImage(asphaltCanvas, 0, 0, 512, 512);
    const imgData = bctx.getImageData(0, 0, 512, 512);
    const rData = rctx.createImageData(512, 512);
    const px = imgData.data;
    const rpx = rData.data;
    for (let i = 0; i < px.length; i += 4) {
      const lum = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
      // Enhance aggregate contrast for crisp sunlit asphalt sparkle
      const bVal = Math.max(0, Math.min(255, (lum - 75) * 2.1 + 128));
      px[i] = px[i + 1] = px[i + 2] = bVal;
      px[i + 3] = 255;

      // Painted white lines & dark polished wheel wear are smoother than coarse aggregate
      const roughVal = Math.max(95, Math.min(242, 225 - (lum - 55) * 0.55));
      rpx[i] = rpx[i + 1] = rpx[i + 2] = roughVal;
      rpx[i + 3] = 255;
    }
    bctx.putImageData(imgData, 0, 0);
    rctx.putImageData(rData, 0, 0);
    drawWearTrack(rctx, 140, 44, 512, 'rgba(95,95,95,0.42)');
    drawWearTrack(rctx, 372, 44, 512, 'rgba(95,95,95,0.42)');
    asphaltBump.needsUpdate = true;
    asphaltRoughness.needsUpdate = true;
  });

  // =========================================================================
  // 2. PHOTOREALISTIC TERRAIN PBR TEXTURES (Mountain Cliff Rock, Grass, Sand)
  // =========================================================================
  const createPhotoTexture = (
    url: string,
    fallbackHex: string,
    speckleBase: [number, number, number],
    repeatX: number,
    repeatY: number,
    size = 1024,
  ): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = fallbackHex;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 6000; i++) {
      const d = Math.floor((rand() - 0.5) * 34);
      ctx.fillStyle = `rgb(${speckleBase[0] + d},${speckleBase[1] + d},${speckleBase[2] + d})`;
      ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 5, 3 + rand() * 5);
    }
    const tex = configureTexture(new THREE.CanvasTexture(c), true, repeatX, repeatY, maxAnisotropy);
    loadImageIntoCanvas(url, c, tex);
    return tex;
  };

  const mountainRockMap = createPhotoTexture(rockImgUrl, '#8f7e69', [142, 126, 105], 1, 1, 1024);
  const grassMap = createPhotoTexture(grassImgUrl, '#5e6b3c', [94, 107, 60], 1, 1, 1024);
  const sandMap = createPhotoTexture(sandImgUrl, '#cdb78f', [205, 183, 143], 1, 1, 1024);

  // 3. Terrain natural soil/sandstone micro-bump texture
  const tbCanvas = document.createElement('canvas');
  tbCanvas.width = 256;
  tbCanvas.height = 256;
  const tbCtx = tbCanvas.getContext('2d')!;
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(72 + rand() * 116);
    tbCtx.fillStyle = `rgb(${v},${v},${v})`;
    tbCtx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 3, 2 + rand() * 3);
  }
  const terrainDetailBump = configureTexture(
    new THREE.CanvasTexture(tbCanvas),
    false,
    64,
    64,
    maxAnisotropy,
  );

  // =========================================================================
  // 4. PHOTOREALISTIC MEDITERRANEAN TERRACOTTA ROOF TILES
  // =========================================================================
  const roofCanvas = document.createElement('canvas');
  roofCanvas.width = 512;
  roofCanvas.height = 512;
  const rfCtx = roofCanvas.getContext('2d')!;
  rfCtx.fillStyle = '#a84b31';
  rfCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 24; row++) {
    for (let col = 0; col < 18; col++) {
      const x = col * 30 + (row % 2) * 5;
      const y = row * 22;
      const tone = Math.floor((rand() - 0.5) * 28);
      rfCtx.fillStyle = `rgb(${178 + tone}, ${82 + Math.floor(tone * 0.5)}, ${52 + Math.floor(tone * 0.4)})`;
      rfCtx.fillRect(x, y, 27, 19);
      rfCtx.fillStyle = 'rgba(42, 16, 10, 0.28)';
      rfCtx.fillRect(x, y + 18, 27, 4);
    }
  }
  const terracottaMap = configureTexture(
    new THREE.CanvasTexture(roofCanvas),
    true,
    2.5,
    2.5,
    maxAnisotropy,
  );
  loadImageIntoCanvas(terracottaImgUrl, roofCanvas, terracottaMap);

  // =========================================================================
  // 5. PHOTOREALISTIC MEDITERRANEAN COASTAL VILLA FACADE (Cropped cleanly!)
  // =========================================================================
  const stuccoCanvas = document.createElement('canvas');
  stuccoCanvas.width = 1024;
  stuccoCanvas.height = 1024;
  const stCtx = stuccoCanvas.getContext('2d')!;
  stCtx.fillStyle = '#ede5d5';
  stCtx.fillRect(0, 0, 1024, 1024);
  // Instant procedural fallback shutters before JPG loads
  const drawFallbackWin = (wx: number, wy: number) => {
    stCtx.fillStyle = '#24303c';
    stCtx.fillRect(wx, wy, 120, 175);
    stCtx.fillStyle = '#4e6e68';
    stCtx.fillRect(wx - 48, wy, 44, 175);
    stCtx.fillRect(wx + 124, wy, 44, 175);
    stCtx.fillStyle = '#d3c9b8';
    stCtx.fillRect(wx - 16, wy + 175, 152, 20);
  };
  drawFallbackWin(150, 160);
  drawFallbackWin(680, 160);
  drawFallbackWin(150, 560);
  drawFallbackWin(680, 560);

  const stuccoMap = configureTexture(
    new THREE.CanvasTexture(stuccoCanvas),
    true,
    1,
    1,
    maxAnisotropy,
  );
  // Crop out top 15% (sky/roofline) and bottom 5% (sidewalk) so walls show 100% pure architecture
  loadImageIntoCanvas(villaFacadeImgUrl, stuccoCanvas, stuccoMap, (img, ctx) => {
    const sy = Math.floor(img.height * 0.15);
    const sh = Math.floor(img.height * 0.8);
    ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, 1024, 1024);
  });

  // =========================================================================
  // 6. Cut Limestone Stonework (Viadotto San Marco bridge & tunnel portals)
  // =========================================================================
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 512;
  stoneCanvas.height = 512;
  const snCtx = stoneCanvas.getContext('2d')!;
  snCtx.fillStyle = '#b9ad97';
  snCtx.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 12; r++) {
    const y = r * 43;
    const offset = (r % 2) * 44;
    for (let c = -1; c < 8; c++) {
      const x = c * 86 + offset;
      const delta = Math.floor((rand() - 0.5) * 26);
      snCtx.fillStyle = `rgb(${188 + delta},${176 + delta},${154 + delta})`;
      snCtx.fillRect(x + 2, y + 2, 82, 39);
    }
  }
  const stoneBridgeMap = configureTexture(
    new THREE.CanvasTexture(stoneCanvas),
    true,
    4,
    2,
    maxAnisotropy,
  );
  // Subtle photographic sandstone rock overlay onto bridge stonework for gritty realism
  loadImageIntoCanvas(rockImgUrl, stoneCanvas, stoneBridgeMap, (img, ctx) => {
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.drawImage(img, 0, 0, 512, 512);
    ctx.restore();
  });

  // 7. Woven Carbon Fiber Texture (motorcycle trim & fenders)
  const carbonCanvas = document.createElement('canvas');
  carbonCanvas.width = 64;
  carbonCanvas.height = 64;
  const cbCtx = carbonCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#14171c';
  cbCtx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const diag = ((x + y) / 8) % 2 === 0;
      cbCtx.fillStyle = diag ? '#252a33' : '#1a1e25';
      cbCtx.fillRect(x, y, 6, 4);
      cbCtx.fillStyle = '#111419';
      cbCtx.fillRect(x + 2, y + 4, 6, 4);
    }
  }
  const carbonMap = configureTexture(
    new THREE.CanvasTexture(carbonCanvas),
    true,
    8,
    8,
    maxAnisotropy,
  );

  // 8. Radial soft contact shadow under motorcycle
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const shCtx = shadowCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(128, 128, 18, 128, 128, 118);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  shGrad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;

  // 9. GTA 5 / GTA 6 Blazing Sun Corona Radial Glow Texture
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 256;
  glowCanvas.height = 256;
  const gCtx = glowCanvas.getContext('2d')!;
  const gGrad = gCtx.createRadialGradient(128, 128, 2, 128, 128, 126);
  gGrad.addColorStop(0.0, 'rgba(255, 253, 240, 1.0)');
  gGrad.addColorStop(0.12, 'rgba(255, 240, 200, 0.85)');
  gGrad.addColorStop(0.32, 'rgba(255, 198, 120, 0.34)');
  gGrad.addColorStop(0.62, 'rgba(255, 152, 72, 0.1)');
  gGrad.addColorStop(1.0, 'rgba(255, 120, 40, 0.0)');
  gCtx.fillStyle = gGrad;
  gCtx.fillRect(0, 0, 256, 256);
  // Subtle 6-point optical starburst rays
  gCtx.save();
  gCtx.translate(128, 128);
  for (let r = 0; r < 6; r++) {
    gCtx.rotate(Math.PI / 3);
    const rayGrad = gCtx.createLinearGradient(-122, 0, 122, 0);
    rayGrad.addColorStop(0, 'rgba(255,220,160,0)');
    rayGrad.addColorStop(0.45, 'rgba(255,235,195,0.16)');
    rayGrad.addColorStop(0.5, 'rgba(255,255,245,0.42)');
    rayGrad.addColorStop(0.55, 'rgba(255,235,195,0.16)');
    rayGrad.addColorStop(1, 'rgba(255,220,160,0)');
    gCtx.fillStyle = rayGrad;
    gCtx.fillRect(-122, -2.2, 244, 4.4);
  }
  gCtx.restore();
  const sunGlowMap = new THREE.CanvasTexture(glowCanvas);
  sunGlowMap.colorSpace = THREE.SRGBColorSpace;

  // 10. Cinematic Horizontal Anamorphic Lens Flare Streak
  const streakCanvas = document.createElement('canvas');
  streakCanvas.width = 512;
  streakCanvas.height = 128;
  const sCtx = streakCanvas.getContext('2d')!;
  const hGrad = sCtx.createLinearGradient(0, 64, 512, 64);
  hGrad.addColorStop(0.0, 'rgba(255, 180, 100, 0.0)');
  hGrad.addColorStop(0.22, 'rgba(130, 195, 255, 0.12)');
  hGrad.addColorStop(0.42, 'rgba(255, 224, 162, 0.45)');
  hGrad.addColorStop(0.5, 'rgba(255, 252, 236, 0.92)');
  hGrad.addColorStop(0.58, 'rgba(255, 224, 162, 0.45)');
  hGrad.addColorStop(0.78, 'rgba(130, 195, 255, 0.12)');
  hGrad.addColorStop(1.0, 'rgba(255, 180, 100, 0.0)');
  sCtx.fillStyle = hGrad;
  sCtx.fillRect(0, 56, 512, 16);

  // Soft vertical Gaussian falloff mask
  sCtx.globalCompositeOperation = 'destination-in';
  const vGrad = sCtx.createLinearGradient(0, 26, 0, 102);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');
  sCtx.fillStyle = vGrad;
  sCtx.fillRect(0, 0, 512, 128);
  const sunAnamorphicMap = new THREE.CanvasTexture(streakCanvas);
  sunAnamorphicMap.colorSpace = THREE.SRGBColorSpace;

  return {
    asphaltMap,
    asphaltRoughness,
    asphaltBump,
    terrainDetailBump,
    mountainRockMap,
    grassMap,
    sandMap,
    terracottaMap,
    stuccoMap,
    stoneBridgeMap,
    carbonMap,
    contactShadowMap,
    sunGlowMap,
    sunAnamorphicMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltRoughness.dispose();
      asphaltBump.dispose();
      terrainDetailBump.dispose();
      mountainRockMap.dispose();
      grassMap.dispose();
      sandMap.dispose();
      terracottaMap.dispose();
      stuccoMap.dispose();
      stoneBridgeMap.dispose();
      carbonMap.dispose();
      contactShadowMap.dispose();
      sunGlowMap.dispose();
      sunAnamorphicMap.dispose();
    },
  };
}
