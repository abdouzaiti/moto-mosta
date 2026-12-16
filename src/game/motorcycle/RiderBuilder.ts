import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BikeCategory } from '../../config/types';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';

export interface BuiltRiderRig {
  root: THREE.Group;
  setVisible: (visible: boolean) => void;
  setFirstPerson: (isFirstPerson: boolean) => void;
  updateFromPhysics: (state: MotorcyclePhysicsState) => void;
  dispose: () => void;
}

// Pre-allocated math helpers for zero-GC per-frame first-person arm kinematics
const _fpShoulderPos = new THREE.Vector3();
const _fpElbowPos = new THREE.Vector3();
const _fpWristTarget = new THREE.Vector3();
const _fpGripPos = new THREE.Vector3();
const _fpRestDirLeft = new THREE.Vector3(-0.108, 0.100, -0.465).normalize();
const _fpRestDirRight = new THREE.Vector3(0.108, 0.100, -0.465).normalize();
const _fpTargetDir = new THREE.Vector3();
const _fpGripAxis = new THREE.Vector3();
const _fpAimQuat = new THREE.Quaternion();
const _fpThrottleQuat = new THREE.Quaternion();
const _fpAxisX = new THREE.Vector3();
const _fpAxisY = new THREE.Vector3();
const _fpAxisZ = new THREE.Vector3();
const _fpBasis = new THREE.Matrix4();

const BIKER_GLB_URL = '/models/biker.glb';
const RIDER_FACE_PHOTO_URL = '/assets/aistudio/image_e2ada3dc.png';

/**
 * Deterministic pseudo-random helper for crisp procedural fabric/leather grain.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for rider textures');
  }
  return [canvas, ctx];
}

/**
 * Crinkled black bomber leather jacket PBR textures (albedo + bump) with
 * natural pebble grain, diagonal fold creases, and stitched seam accents.
 */
function createLeatherTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [albedoCanvas, aCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(4109);

  // Base jet-black leather tone
  aCtx.fillStyle = '#15161a';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7c7c7c';
  bCtx.fillRect(0, 0, size, size);

  // Organic crinkled leather folds & light-catching sheen ridges
  for (let i = 0; i < 65; i++) {
    const x1 = rand() * size;
    const y1 = rand() * size;
    const angle = (rand() - 0.5) * 1.4;
    const len = 70 + rand() * 160;
    const x2 = x1 + Math.cos(angle) * len;
    const y2 = y1 + Math.sin(angle) * len;
    const width = 4 + rand() * 14;

    // Dark crease valley
    aCtx.strokeStyle = `rgba(5, 6, 8, ${0.22 + rand() * 0.25})`;
    aCtx.lineWidth = width;
    aCtx.lineCap = 'round';
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.quadraticCurveTo(
      (x1 + x2) * 0.5 + (rand() - 0.5) * 28,
      (y1 + y2) * 0.5 + (rand() - 0.5) * 28,
      x2,
      y2,
    );
    aCtx.stroke();

    bCtx.strokeStyle = `rgba(36, 36, 36, ${0.28 + rand() * 0.24})`;
    bCtx.lineWidth = width;
    bCtx.lineCap = 'round';
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5, x2, y2);
    bCtx.stroke();

    // Adjacent specular ridge
    aCtx.strokeStyle = `rgba(58, 62, 70, ${0.14 + rand() * 0.16})`;
    aCtx.lineWidth = width * 0.55;
    aCtx.beginPath();
    aCtx.moveTo(x1 + 3, y1 - 3);
    aCtx.lineTo(x2 + 3, y2 - 3);
    aCtx.stroke();

    bCtx.strokeStyle = `rgba(218, 218, 218, ${0.24 + rand() * 0.2})`;
    bCtx.lineWidth = width * 0.6;
    bCtx.beginPath();
    bCtx.moveTo(x1 + 3, y1 - 3);
    bCtx.lineTo(x2 + 3, y2 - 3);
    bCtx.stroke();
  }

  // Fine pebble grain
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.7 + rand() * 1.4;
    const bright = rand() > 0.5;
    aCtx.fillStyle = bright ? 'rgba(42,45,52,0.16)' : 'rgba(4,5,7,0.2)';
    aCtx.fillRect(x, y, r, r);
    bCtx.fillStyle = bright ? 'rgba(175,175,175,0.22)' : 'rgba(72,72,72,0.22)';
    bCtx.fillRect(x, y, r, r);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { map, bumpMap };
}

/**
 * Vertical ribbed elastic knit texture for bomber jacket waistband and cuffs.
 */
function createRibbedKnitTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 128;
  const [aCanvas, aCtx] = makeCanvas(w, h);
  const [bCanvas, bCtx] = makeCanvas(w, h);

  aCtx.fillStyle = '#0f1014';
  aCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, w, h);

  const ribStep = 8;
  for (let x = 0; x < w; x += ribStep) {
    aCtx.fillStyle = '#1e2026';
    aCtx.fillRect(x, 0, 4, h);
    aCtx.fillStyle = '#090a0c';
    aCtx.fillRect(x + 5, 0, 2, h);

    bCtx.fillStyle = '#dcdcdc';
    bCtx.fillRect(x + 1, 0, 3, h);
    bCtx.fillStyle = '#242424';
    bCtx.fillRect(x + 5, 0, 2, h);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 1);

  return { map, bumpMap };
}

/**
 * Medium-wash blue denim jeans PBR texture with diagonal indigo twill weave,
 * subtle worn thigh highlights, and contrast ochre-gold outer topstitch seam.
 */
function createBlueDenimTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const [aCanvas, aCtx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(8831);

  // Classic medium-wash indigo gradient (lighter washed center, deeper sides)
  const baseGrad = aCtx.createLinearGradient(0, 0, size, 0);
  baseGrad.addColorStop(0, '#1f3657');
  baseGrad.addColorStop(0.28, '#2f507d');
  baseGrad.addColorStop(0.5, '#3d6496');
  baseGrad.addColorStop(0.72, '#2f507d');
  baseGrad.addColorStop(1, '#1f3657');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine diagonal denim twill weave
  aCtx.strokeStyle = 'rgba(198, 216, 240, 0.08)';
  aCtx.lineWidth = 1;
  bCtx.strokeStyle = 'rgba(180, 180, 180, 0.16)';
  bCtx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 4) {
    aCtx.beginPath();
    aCtx.moveTo(i, 0);
    aCtx.lineTo(i + size, size);
    aCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i + size, size);
    bCtx.stroke();
  }

  // Subtle horizontal denim slubbing & worn creases
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 36;
    const isLight = rand() > 0.45;
    aCtx.fillStyle = isLight
      ? `rgba(138, 174, 214, ${0.05 + rand() * 0.09})`
      : `rgba(18, 34, 58, ${0.08 + rand() * 0.1})`;
    aCtx.fillRect(x, y, len, 1.5);
  }

  // Subtle knee/thigh whiskering fade
  for (let i = 0; i < 18; i++) {
    const y = 80 + rand() * (size - 160);
    aCtx.strokeStyle = `rgba(145, 182, 222, ${0.05 + rand() * 0.07})`;
    aCtx.lineWidth = 4 + rand() * 7;
    aCtx.beginPath();
    aCtx.moveTo(size * 0.18, y);
    aCtx.quadraticCurveTo(size * 0.5, y + (rand() - 0.5) * 16, size * 0.82, y);
    aCtx.stroke();
  }

  // Authentic ochre-gold double-stitched outer denim seam
  const seamX = size * 0.04;
  aCtx.strokeStyle = '#14243c';
  aCtx.lineWidth = 5;
  aCtx.beginPath();
  aCtx.moveTo(seamX, 0);
  aCtx.lineTo(seamX, size);
  aCtx.stroke();

  aCtx.strokeStyle = '#c48d46';
  aCtx.lineWidth = 1.6;
  aCtx.setLineDash([5, 4]);
  aCtx.beginPath();
  aCtx.moveTo(seamX - 3.5, 0);
  aCtx.lineTo(seamX - 3.5, size);
  aCtx.moveTo(seamX + 3.5, 0);
  aCtx.lineTo(seamX + 3.5, size);
  aCtx.stroke();
  aCtx.setLineDash([]);

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

/**
 * Glossy black Western/Cowboy biker boot shaft texture with symmetrical
 * silver-grey embroidered filigree scrollwork (signature detail from photos).
 */
function createWesternBootShaftTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const [aCanvas, aCtx] = makeCanvas(w, h);
  const [bCanvas, bCtx] = makeCanvas(w, h);

  // Polished jet-black leather shaft background
  aCtx.fillStyle = '#0d0e12';
  aCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#6e6e6e';
  bCtx.fillRect(0, 0, w, h);

  // Subtle horizontal ankle slouch folds near the bottom
  for (let i = 0; i < 5; i++) {
    const y = h * (0.76 + i * 0.045);
    aCtx.strokeStyle = 'rgba(42, 45, 52, 0.25)';
    aCtx.lineWidth = 5;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.quadraticCurveTo(w * 0.5, y + 10, w, y);
    aCtx.stroke();
  }

  // Draw ornate Western scroll filigree motif twice (front & outer side)
  const drawWesternMotif = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    strokeMain: string,
    strokeAccent: string,
    lineScale: number,
  ) => {
    ctx.save();
    ctx.translate(cx, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const mirror of [-1, 1]) {
      ctx.save();
      ctx.scale(mirror, 1);

      // Outer sweeping cowboy scroll arc
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 4.2 * lineScale;
      ctx.beginPath();
      ctx.moveTo(0, 395);
      ctx.bezierCurveTo(36, 372, 86, 336, 94, 255);
      ctx.bezierCurveTo(100, 178, 66, 108, 22, 92);
      ctx.bezierCurveTo(-4, 82, 10, 134, 38, 136);
      ctx.bezierCurveTo(64, 138, 66, 178, 42, 194);
      ctx.stroke();

      // Secondary inner swirl loop
      ctx.strokeStyle = strokeAccent;
      ctx.lineWidth = 2.6 * lineScale;
      ctx.beginPath();
      ctx.moveTo(4, 360);
      ctx.bezierCurveTo(44, 326, 74, 276, 62, 224);
      ctx.bezierCurveTo(50, 176, 18, 178, 12, 210);
      ctx.bezierCurveTo(6, 236, 34, 256, 46, 234);
      ctx.stroke();

      // Upper teardrop crown curl
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 3.2 * lineScale;
      ctx.beginPath();
      ctx.moveTo(0, 72);
      ctx.bezierCurveTo(42, 54, 96, 84, 98, 146);
      ctx.bezierCurveTo(100, 188, 72, 216, 46, 206);
      ctx.stroke();

      // Lower ankle wing scroll
      ctx.strokeStyle = strokeAccent;
      ctx.lineWidth = 2.8 * lineScale;
      ctx.beginPath();
      ctx.moveTo(14, 386);
      ctx.bezierCurveTo(64, 376, 104, 338, 96, 294);
      ctx.bezierCurveTo(90, 264, 62, 270, 58, 294);
      ctx.stroke();

      // Central vertical spine accent
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 2.2 * lineScale;
      ctx.beginPath();
      ctx.moveTo(6, 142);
      ctx.bezierCurveTo(22, 198, 24, 274, 8, 342);
      ctx.stroke();

      ctx.restore();
    }

    // Center diamond star stitched emblem
    ctx.strokeStyle = strokeMain;
    ctx.lineWidth = 2.8 * lineScale;
    ctx.beginPath();
    ctx.moveTo(0, 118);
    ctx.lineTo(14, 150);
    ctx.lineTo(0, 182);
    ctx.lineTo(-14, 150);
    ctx.closePath();
    ctx.stroke();

    ctx.restore();
  };

  for (const center of [w * 0.25, w * 0.75]) {
    drawWesternMotif(aCtx, center, '#a8afb8', '#737984', 1.0);
    drawWesternMotif(bCtx, center, '#efefef', '#cbcbcb', 1.15);
  }

  // Vertical side piping seam along boot shaft
  for (const seamX of [2, w * 0.5]) {
    aCtx.strokeStyle = '#252830';
    aCtx.lineWidth = 4;
    aCtx.beginPath();
    aCtx.moveTo(seamX, 0);
    aCtx.lineTo(seamX, h);
    aCtx.stroke();
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;

  return { map, bumpMap };
}

/**
 * Builds a high-resolution CanvasTexture for the visible face inside the open helmet
 * eyeport: starts immediately with a photorealistic fallback (warm tanned skin,
 * dark thick eyebrows, green-hazel eyes) and seamlessly upgrades with the exact
 * cropped face from `/assets/aistudio/image_e2ada3dc.png` once loaded.
 */
function createRiderFaceTexture(isDisposedRef: { value: boolean }): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);

  // Instant realistic fallback while the photo loads
  const skinGrad = ctx.createRadialGradient(w * 0.5, h * 0.55, 20, w * 0.5, h * 0.5, w * 0.58);
  skinGrad.addColorStop(0, '#c8896a');
  skinGrad.addColorStop(0.65, '#ad6e52');
  skinGrad.addColorStop(1, '#553224');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  // Nose bridge highlight & shadow
  const noseGrad = ctx.createLinearGradient(w * 0.43, 0, w * 0.57, 0);
  noseGrad.addColorStop(0, 'rgba(90, 48, 32, 0.35)');
  noseGrad.addColorStop(0.5, 'rgba(235, 178, 148, 0.38)');
  noseGrad.addColorStop(1, 'rgba(90, 48, 32, 0.35)');
  ctx.fillStyle = noseGrad;
  ctx.fillRect(w * 0.43, h * 0.36, w * 0.14, h * 0.64);

  // Eyes & thick dark eyebrows
  for (const side of [-1, 1]) {
    const ex = w * (0.5 + side * 0.165);
    const ey = h * 0.48;

    // Thick dark eyebrow
    ctx.strokeStyle = '#151212';
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - side * 52, ey - 32);
    ctx.quadraticCurveTo(ex, ey - 46, ex + side * 52, ey - 28);
    ctx.stroke();

    // Eye socket soft shadow
    ctx.fillStyle = 'rgba(54, 28, 18, 0.34)';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 40, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sclera
    ctx.fillStyle = '#e5dcd6';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 32, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Striking light green-hazel iris
    ctx.fillStyle = '#5f6f54';
    ctx.beginPath();
    ctx.arc(ex, ey, 11.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#9aa882';
    ctx.beginPath();
    ctx.arc(ex, ey, 8.2, 0, Math.PI * 2);
    ctx.fill();

    // Pupil + specular highlight
    ctx.fillStyle = '#0c0d0e';
    ctx.beginPath();
    ctx.arc(ex, ey, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 3, ey - 3, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Dark upper lash line
    ctx.strokeStyle = '#121010';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(ex - 34, ey + 1);
    ctx.quadraticCurveTo(ex, ey - 16, ex + 34, ey + 1);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  // Asynchronously draw the exact biker face crop from the attached photo
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (isDisposedRef.value || img.width <= 0 || img.height <= 0) return;

      // Exact crop around eyebrows, green-hazel eyes, and upper nose bridge in image_e2ada3dc.png
      const sx = img.width * 0.215;
      const sy = img.height * 0.415;
      const sw = img.width * 0.57;
      const sh = img.height * 0.185;

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

      // Soft interior shadow vignette along helmet rim edges for seamless 3D integration
      const edgeLeft = ctx.createLinearGradient(0, 0, w * 0.16, 0);
      edgeLeft.addColorStop(0, 'rgba(12, 13, 16, 0.92)');
      edgeLeft.addColorStop(1, 'rgba(12, 13, 16, 0)');
      ctx.fillStyle = edgeLeft;
      ctx.fillRect(0, 0, w * 0.16, h);

      const edgeRight = ctx.createLinearGradient(w * 0.84, 0, w, 0);
      edgeRight.addColorStop(0, 'rgba(12, 13, 16, 0)');
      edgeRight.addColorStop(1, 'rgba(12, 13, 16, 0.92)');
      ctx.fillStyle = edgeRight;
      ctx.fillRect(w * 0.84, 0, w * 0.16, h);

      const edgeTop = ctx.createLinearGradient(0, 0, 0, h * 0.18);
      edgeTop.addColorStop(0, 'rgba(10, 11, 14, 0.78)');
      edgeTop.addColorStop(1, 'rgba(10, 11, 14, 0)');
      ctx.fillStyle = edgeTop;
      ctx.fillRect(0, 0, w, h * 0.18);

      texture.needsUpdate = true;
    };
    img.src = RIDER_FACE_PHOTO_URL;
  }

  return texture;
}

/**
 * Builds a single sculpted armored motorcycle knuckle glove with 4 raised
 * hard-shell knuckle guards, wrist strap, and curled fingers gripping the bar.
 */
function buildArmoredGlove(
  side: number,
  gloveLeatherMat: THREE.Material,
  knuckleArmorMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const glove = new THREE.Group();

  // Wrist strap cuff
  const cuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.039, 0.042, 12)), gloveLeatherMat);
  cuff.rotation.x = Math.PI * 0.5;
  cuff.position.set(0, 0, -0.025);
  cuff.castShadow = true;
  glove.add(cuff);

  const velcroStrap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.074, 0.018, 0.024)), knuckleArmorMat);
  velcroStrap.position.set(0, 0.028, -0.022);
  glove.add(velcroStrap);

  // Palm & back of hand
  const handBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.078, 0.044, 0.082)), gloveLeatherMat);
  handBody.position.set(0, 0.002, 0.028);
  handBody.castShadow = true;
  glove.add(handBody);

  // Molded knuckle armor bridge + 4 individual hard-shell knuckle domes
  const knuckleBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.078, 0.016, 0.028)), knuckleArmorMat);
  knuckleBridge.position.set(0, 0.026, 0.055);
  glove.add(knuckleBridge);

  for (let i = 0; i < 4; i++) {
    const fx = -0.027 + i * 0.018;
    const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0115, 10, 8)), knuckleArmorMat);
    dome.scale.set(0.95, 0.78, 1.05);
    dome.position.set(fx, 0.031, 0.056);
    glove.add(dome);

    // Curled upper finger phalanx
    const fingerTop = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0082, 0.024, 4, 8)), gloveLeatherMat);
    fingerTop.position.set(fx, 0.006, 0.082);
    fingerTop.rotation.x = 1.95;
    fingerTop.castShadow = true;
    glove.add(fingerTop);

    // Curled lower fingertip gripping around handlebar
    const fingerTip = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0074, 0.022, 4, 8)), gloveLeatherMat);
    fingerTip.position.set(fx, -0.022, 0.073);
    fingerTip.rotation.x = 2.85;
    glove.add(fingerTip);
  }

  // Opposable thumb wrapped under the grip
  const thumb = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0105, 0.034, 5, 8)), gloveLeatherMat);
  thumb.position.set(-side * 0.038, -0.014, 0.044);
  thumb.rotation.set(1.25, 0, side * 0.55);
  glove.add(thumb);

  return glove;
}

/**
 * Builds a black leather Western / Cowboy biker boot with silver-grey embroidered
 * mid-calf shaft, glossy curved vamp, pointed Western toe box, and stacked cowboy heel.
 */
function buildWesternCowboyBoot(
  shaftMat: THREE.Material,
  vampLeatherMat: THREE.Material,
  soleMat: THREE.Material,
  weltMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const boot = new THREE.Group();

  // Embroidered mid-calf boot shaft emerging below the blue denim cuff
  const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.054, 0.046, 0.165, 18, 1)), shaftMat);
  shaft.position.set(0, 0.098, -0.01);
  shaft.castShadow = true;
  boot.add(shaft);

  // Scalloped Western boot top rim accent
  const topRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.053, 0.005, 6, 18)), vampLeatherMat);
  topRim.rotation.x = Math.PI * 0.5;
  topRim.position.set(0, 0.18, -0.01);
  boot.add(topRim);

  // Curved glossy leather ankle & heel counter
  const heelCounter = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.047, 14, 12)), vampLeatherMat);
  heelCounter.scale.set(0.95, 0.92, 1.15);
  heelCounter.position.set(0, 0.022, -0.026);
  heelCounter.castShadow = true;
  boot.add(heelCounter);

  // Smooth sloping leather instep / vamp
  const instep = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.046, 0.115, 14)), vampLeatherMat);
  instep.scale.set(0.96, 1.0, 0.72);
  instep.rotation.x = 1.18;
  instep.position.set(0, 0.014, 0.048);
  instep.castShadow = true;
  boot.add(instep);

  // Signature pointed Western cowboy toe box
  const toeCone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.041, 0.115, 14)), vampLeatherMat);
  toeCone.scale.set(1.04, 1.0, 0.54);
  toeCone.rotation.x = Math.PI * 0.5 + 0.08;
  toeCone.position.set(0, -0.006, 0.125);
  toeCone.castShadow = true;
  boot.add(toeCone);

  // Rounded tip of pointed cowboy toe
  const toeTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.014, 10, 8)), vampLeatherMat);
  toeTip.scale.set(1.15, 0.58, 1.25);
  toeTip.position.set(0, -0.01, 0.182);
  boot.add(toeTip);

  // Thin forefoot sole & warm leather welt edge
  const foreSole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.082, 0.011, 0.165)), soleMat);
  foreSole.position.set(0, -0.026, 0.082);
  foreSole.rotation.x = -0.04;
  boot.add(foreSole);

  const weltEdge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.004, 0.162)), weltMat);
  weltEdge.position.set(0, -0.02, 0.082);
  weltEdge.rotation.x = -0.04;
  boot.add(weltEdge);

  // Arched midfoot shank
  const archShank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.011, 0.056)), soleMat);
  archShank.position.set(0, -0.022, -0.005);
  archShank.rotation.x = 0.22;
  boot.add(archShank);

  // Signature angled stacked Cuban/Western cowboy heel
  const cowboyHeel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.031, 0.042, 12)), soleMat);
  cowboyHeel.scale.set(1.06, 1.0, 1.18);
  cowboyHeel.position.set(0, -0.036, -0.046);
  cowboyHeel.rotation.x = -0.14;
  cowboyHeel.castShadow = true;
  boot.add(cowboyHeel);

  return boot;
}

/**
 * Builds the biker's jet-black aerodynamic full-face helmet with:
 * - True open eyeport cavity with dark inner cheek pads & sculpted breath deflector
 * - Visible rider face mapped with `/assets/aistudio/image_e2ada3dc.png`
 * - Dual crown aero ribs, rear aero spoiler fin, and louvered front chin vent
 * - Flipped-up clear transparent visor with white horizontal center latch tab
 */
function buildBikerHelmetAndHead(
  helmetShellMat: THREE.Material,
  matteTrimMat: THREE.Material,
  cheekPadMat: THREE.Material,
  visorGlassMat: THREE.Material,
  whiteTabMat: THREE.Material,
  skinMat: THREE.Material,
  faceMat: THREE.Material,
  metalAccentMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const headGroup = new THREE.Group();

  // Warm tanned rider neck emerging cleanly from the leather jacket collar
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.105, 14)), skinMat);
  neck.position.set(0, 0.018, -0.005);
  neck.castShadow = true;
  headGroup.add(neck);

  // Helmet anchor (centered around skull)
  const helmetCenter = new THREE.Group();
  helmetCenter.position.set(0, 0.108, 0.014);
  headGroup.add(helmetCenter);

  // Dark recessed interior liner shell (prevents seeing through eyeport gaps)
  const innerLiner = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.118, 22, 16)),
    cheekPadMat,
  );
  innerLiner.scale.set(0.89, 0.96, 1.06);
  helmetCenter.add(innerLiner);

  // 1. Main glossy jet-black outer helmet shell (sides + back, open across front eyeport ±0.66 rad)
  const sideBackShell = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.134,
        28,
        20,
        Math.PI * 0.5 + 0.65,
        Math.PI * 2 - 1.3,
        0.0,
        Math.PI * 0.85,
      ),
    ),
    helmetShellMat,
  );
  sideBackShell.scale.set(0.92, 1.01, 1.13);
  sideBackShell.castShadow = true;
  helmetCenter.add(sideBackShell);

  // 2. Front upper crown & brow shell closing down cleanly to just above the eyebrows
  const frontBrowShell = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.134,
        20,
        12,
        Math.PI * 0.5 - 0.72,
        1.44,
        0.0,
        Math.PI * 0.37,
      ),
    ),
    helmetShellMat,
  );
  frontBrowShell.scale.set(0.92, 1.01, 1.13);
  frontBrowShell.castShadow = true;
  helmetCenter.add(frontBrowShell);

  // Upper brow black rubber eyeport gasket seal
  const browSeal = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.135,
        18,
        4,
        Math.PI * 0.5 - 0.66,
        1.32,
        Math.PI * 0.36,
        0.045,
      ),
    ),
    matteTrimMat,
  );
  browSeal.scale.set(0.92, 1.01, 1.13);
  helmetCenter.add(browSeal);

  // Dual aerodynamic longitudinal crown ribs (matching all 3 photos)
  for (const side of [-1, 1]) {
    const crownRib = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.018, 0.014, 0.175)),
      helmetShellMat,
    );
    crownRib.position.set(side * 0.046, 0.125, -0.008);
    crownRib.rotation.x = -0.06;
    crownRib.rotation.z = -side * 0.24;
    helmetCenter.add(crownRib);
  }

  // Aggressive rear aerodynamic spoiler wing (clearly visible in side profile photo)
  const rearSpoiler = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.118, 0.022, 0.065)),
    helmetShellMat,
  );
  rearSpoiler.position.set(0, 0.068, -0.146);
  rearSpoiler.rotation.x = 0.42;
  rearSpoiler.castShadow = true;
  helmetCenter.add(rearSpoiler);

  const spoilerFinL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.036, 0.062)), helmetShellMat);
  spoilerFinL.position.set(0.056, 0.062, -0.144);
  spoilerFinL.rotation.x = 0.42;
  helmetCenter.add(spoilerFinL);

  const spoilerFinR = spoilerFinL.clone();
  spoilerFinR.position.x = -0.056;
  helmetCenter.add(spoilerFinR);

  // 3. Real Sculpted Rider Face inside the open eyeport (mapped with image_e2ada3dc.png!)
  // SphereGeometry phi=PI/2 faces +Z, u goes 0..1 from -X (viewer left) to +X (viewer right)
  const facePatch = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.116,
        20,
        14,
        Math.PI * 0.5 - 0.56,
        1.12,
        Math.PI * 0.365,
        Math.PI * 0.215,
      ),
    ),
    faceMat,
  );
  facePatch.scale.set(0.88, 0.99, 1.07);
  facePatch.position.set(0, 0.002, 0.006);
  helmetCenter.add(facePatch);

  // Plush dark inner cheek pads framing left & right edges of the biker's face
  for (const side of [-1, 1]) {
    const cheekPad = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.026, 0.064, 6, 10)), cheekPadMat);
    cheekPad.position.set(side * 0.088, -0.022, 0.082);
    cheekPad.rotation.set(0.28, -side * 0.42, side * 0.16);
    helmetCenter.add(cheekPad);
  }

  // 4. Sculpted Aggressive Full-Face Chin Guard (protruding forward cleanly below eyeport)
  const chinGuard = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.134,
        22,
        10,
        Math.PI * 0.5 - 0.72,
        1.44,
        Math.PI * 0.575,
        Math.PI * 0.295,
      ),
    ),
    helmetShellMat,
  );
  chinGuard.scale.set(0.91, 1.0, 1.24);
  chinGuard.position.set(0, -0.005, 0.004);
  chinGuard.castShadow = true;
  helmetCenter.add(chinGuard);

  // Pointed aerodynamic chin beak & front chin vent panel
  const chinBeak = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.032, 0.072, 6)), helmetShellMat);
  chinBeak.scale.set(1.25, 1.0, 0.85);
  chinBeak.position.set(0, -0.068, 0.132);
  chinBeak.rotation.x = 0.24;
  helmetCenter.add(chinBeak);

  // Front louvered chin vent grille (exact match to close-up photo)
  const chinVentHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.042, 0.018)), matteTrimMat);
  chinVentHousing.position.set(0, -0.078, 0.156);
  chinVentHousing.rotation.x = 0.28;
  helmetCenter.add(chinVentHousing);

  for (const vx of [-0.015, 0, 0.015]) {
    const slot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.028, 0.02)), cheekPadMat);
    slot.position.set(vx, -0.078, 0.158);
    slot.rotation.x = 0.28;
    helmetCenter.add(slot);
  }

  // Subtle grey chevron emblem above chin vent (seen in image_e2ada3dc.png)
  const chinChevron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.004, 0.006)), metalAccentMat);
  chinChevron.position.set(0, -0.052, 0.163);
  chinChevron.rotation.z = 0.18;
  helmetCenter.add(chinChevron);

  // Sculpted black rubber breath deflector nose guard sitting cleanly over the nose bridge
  const breathDeflectorCenter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.022, 0.026)), matteTrimMat);
  breathDeflectorCenter.position.set(0, -0.028, 0.134);
  breathDeflectorCenter.rotation.x = -0.32;
  helmetCenter.add(breathDeflectorCenter);

  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.016, 0.02)), matteTrimMat);
    wing.position.set(side * 0.036, -0.035, 0.125);
    wing.rotation.set(-0.22, -side * 0.42, -side * 0.26);
    helmetCenter.add(wing);
  }

  // Lower black rubber neck-roll base gasket + subtle hanging chin strap tab
  const lowerGasket = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.114, 0.011, 8, 22)), matteTrimMat);
  lowerGasket.scale.set(0.92, 1.12, 1.0);
  lowerGasket.rotation.x = Math.PI * 0.5 + 0.14;
  lowerGasket.position.set(0, -0.104, -0.002);
  helmetCenter.add(lowerGasket);

  const strapTab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.038, 0.005)), matteTrimMat);
  strapTab.position.set(-0.028, -0.122, 0.045);
  strapTab.rotation.z = 0.22;
  helmetCenter.add(strapTab);

  // 5. Circular Side Visor Pivot Mechanisms (left & right temples)
  for (const side of [-1, 1]) {
    const pivotDisc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 16)), matteTrimMat);
    pivotDisc.rotation.z = Math.PI * 0.5;
    pivotDisc.position.set(side * 0.122, 0.02, 0.025);
    helmetCenter.add(pivotDisc);

    const pivotBolt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.015, 12)), metalAccentMat);
    pivotBolt.rotation.z = Math.PI * 0.5;
    pivotBolt.position.set(side * 0.123, 0.02, 0.025);
    helmetCenter.add(pivotBolt);
  }

  // 6. Flipped-Up Clear Transparent Visor + White Horizontal Center Latch Tab!
  const visorPivot = new THREE.Group();
  visorPivot.position.set(0, 0.02, 0.025);
  // Tilted UP onto the forehead so the biker's eyes and face are clearly visible
  visorPivot.rotation.x = -0.62;
  helmetCenter.add(visorPivot);

  const clearVisor = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.142,
        24,
        14,
        Math.PI * 0.5 - 0.94,
        1.88,
        Math.PI * 0.31,
        Math.PI * 0.255,
      ),
    ),
    visorGlassMat,
  );
  clearVisor.scale.set(0.93, 1.0, 1.12);
  clearVisor.position.set(0, -0.02, -0.025);
  clearVisor.renderOrder = 3;
  visorPivot.add(clearVisor);

  // Signature white horizontal center latch strip at the lower edge of the raised visor
  const whiteLatchTab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 0.015, 0.006)), whiteTabMat);
  whiteLatchTab.position.set(0, -0.036, 0.137);
  whiteLatchTab.rotation.x = 0.2;
  whiteLatchTab.renderOrder = 4;
  visorPivot.add(whiteLatchTab);

  // Subtle metallic visor side mount arms connecting to the temple pivots
  for (const side of [-1, 1]) {
    const visorArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.024, 0.038)), matteTrimMat);
    visorArm.position.set(side * 0.126, -0.004, 0.012);
    visorPivot.add(visorArm);
  }

  return headGroup;
}

/**
 * Photorealistic articulated 3D biker rig built from the user's reference photos:
 * - Glossy black aerodynamic full-face helmet with flipped-up clear visor, white latch tab,
 *   and real visible biker face inside the open eyeport
 * - Black crinkled leather bomber jacket with fold-over collar, front & side silver zippers,
 *   and ribbed knit waistband & cuffs
 * - Black armored knuckle motorcycle gloves
 * - Medium-wash blue denim jeans with gold topstitching
 * - Black leather Western / Cowboy biker boots with silver-grey filigree shaft embroidery
 */
export function buildRiderRig(category: BikeCategory): BuiltRiderRig {
  const root = new THREE.Group();
  root.name = 'MotorcycleRider';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const isDisposedRef = { value: false };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // --- PBR Procedural & Photo Textures ---
  const leatherTex = createLeatherTextures();
  trackTex(leatherTex.map);
  trackTex(leatherTex.bumpMap);

  const knitTex = createRibbedKnitTextures();
  trackTex(knitTex.map);
  trackTex(knitTex.bumpMap);

  const denimTex = createBlueDenimTextures();
  trackTex(denimTex.map);
  trackTex(denimTex.bumpMap);

  const bootShaftTex = createWesternBootShaftTextures();
  trackTex(bootShaftTex.map);
  trackTex(bootShaftTex.bumpMap);

  const faceTex = trackTex(createRiderFaceTexture(isDisposedRef));

  // --- Materials ---
  const leatherJacketMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: leatherTex.map,
      bumpMap: leatherTex.bumpMap,
      bumpScale: 0.012,
      color: 0xffffff,
      roughness: 0.44,
      metalness: 0.08,
      clearcoat: 0.24,
      clearcoatRoughness: 0.48,
    }),
  );

  const ribbedKnitMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: knitTex.map,
      bumpMap: knitTex.bumpMap,
      bumpScale: 0.008,
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );

  const undershirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x101114,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const metalZipperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb9c0ca,
      roughness: 0.28,
      metalness: 0.88,
    }),
  );

  const blueDenimMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: denimTex.map,
      bumpMap: denimTex.bumpMap,
      bumpScale: 0.007,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
    }),
  );

  const westernBootShaftMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: bootShaftTex.map,
      bumpMap: bootShaftTex.bumpMap,
      bumpScale: 0.008,
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.42,
      clearcoatRoughness: 0.32,
    }),
  );

  const cowboyBootVampMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0d0e11,
      roughness: 0.24,
      metalness: 0.1,
      clearcoat: 0.68,
      clearcoatRoughness: 0.22,
    }),
  );

  const bootSoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x121011,
      roughness: 0.62,
      metalness: 0.06,
    }),
  );

  const bootWeltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b3526,
      roughness: 0.65,
      metalness: 0.04,
    }),
  );

  const gloveLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x131519,
      roughness: 0.56,
      metalness: 0.08,
    }),
  );

  const knuckleArmorMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x181a20,
      roughness: 0.18,
      metalness: 0.24,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    }),
  );

  const helmetShellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b0d11,
      metalness: 0.22,
      roughness: 0.13,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );

  const matteTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14161b,
      roughness: 0.72,
      metalness: 0.12,
    }),
  );

  const cheekPadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x121419,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );

  const visorGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f2ff,
      metalness: 0.12,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const whiteTabMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0f3f7,
      roughness: 0.42,
      metalness: 0.05,
    }),
  );

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb97c5e,
      roughness: 0.68,
      metalness: 0.0,
    }),
  );

  const faceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.62,
      metalness: 0.0,
    }),
  );

  // --- Bike Category Posture Calibration ---
  const isCruiser = category === 'cruiser';
  const baseTorsoPitch =
    category === 'superbike'
      ? 0.54
      : category === 'cafe_racer'
        ? 0.42
        : category === 'naked'
          ? 0.28
          : isCruiser
            ? 0.06
            : 0.14;

  // --- Pelvis Seated on Saddle (Blue Denim Jeans) ---
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, isCruiser ? 0.72 : 0.84, isCruiser ? -0.34 : -0.32);
  root.add(pelvisGroup);

  const hipsMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.165, 18, 14)),
    blueDenimMat,
  );
  hipsMesh.scale.set(1.02, 0.58, 0.86);
  hipsMesh.position.set(0, 0.0, -0.01);
  hipsMesh.castShadow = true;
  pelvisGroup.add(hipsMesh);

  // Sculpted denim seat & belt-loop waistband
  const jeansWaist = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.156, 0.162, 0.068, 18)),
    blueDenimMat,
  );
  jeansWaist.scale.set(1.02, 1.0, 0.8);
  jeansWaist.position.set(0, 0.052, -0.005);
  jeansWaist.castShadow = true;
  pelvisGroup.add(jeansWaist);

  // --- Legs: Medium-Wash Blue Denim Jeans + Embroidered Western Cowboy Biker Boots ---
  const kneeGroups: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    // Upper denim thigh
    const thigh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.082, 0.067, 0.36, 16)),
      blueDenimMat,
    );
    thigh.position.set(side * 0.165, -0.095, 0.145);
    thigh.rotation.x = isCruiser ? 1.18 : 1.06;
    thigh.rotation.z = side * -0.15;
    thigh.castShadow = true;
    pelvisGroup.add(thigh);

    // Rounded denim knee joint
    const kneeCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.068, 14, 12)),
      blueDenimMat,
    );
    kneeCap.position.set(side * 0.215, isCruiser ? -0.175 : -0.205, isCruiser ? 0.305 : 0.28);
    kneeCap.castShadow = true;
    pelvisGroup.add(kneeCap);

    // Articulated Lower Leg Group (denim lower leg + embroidered cowboy boot)
    const lowerLegGroup = new THREE.Group();
    lowerLegGroup.position.set(side * 0.218, isCruiser ? -0.18 : -0.21, isCruiser ? 0.305 : 0.28);
    pelvisGroup.add(lowerLegGroup);
    kneeGroups.push(lowerLegGroup);

    // Straight-leg blue denim lower shin ending cleanly mid-calf above boot embroidery
    const shinPitch = isCruiser ? -0.12 : -0.3;
    const denimShin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.066, 0.061, 0.22, 16)),
      blueDenimMat,
    );
    denimShin.position.set(0, -0.105, isCruiser ? -0.012 : -0.036);
    denimShin.rotation.x = shinPitch;
    denimShin.castShadow = true;
    lowerLegGroup.add(denimShin);

    // Subtle folded hem cuff on bottom of jeans leg
    const jeansHem = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.06, 0.007, 6, 16)),
      blueDenimMat,
    );
    jeansHem.rotation.x = Math.PI * 0.5 + shinPitch;
    jeansHem.position.set(0, -0.212, isCruiser ? -0.024 : -0.068);
    lowerLegGroup.add(jeansHem);

    // Embroidered Western Cowboy Biker Boot
    const boot = buildWesternCowboyBoot(
      westernBootShaftMat,
      cowboyBootVampMat,
      bootSoleMat,
      bootWeltMat,
      trackGeo,
    );
    boot.position.set(0, isCruiser ? -0.345 : -0.355, isCruiser ? -0.03 : -0.095);
    boot.rotation.y = side * 0.06;
    boot.rotation.x = isCruiser ? 0.06 : 0.02;
    lowerLegGroup.add(boot);
  }

  // --- Articulated Upper Torso: Black Crinkled Leather Bomber Jacket ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.065, 0.01);
  pelvisGroup.add(torsoGroup);

  // Ribbed knit elastic bomber waistband cinching at the hips
  const ribbedWaist = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.158, 0.154, 0.068, 22)),
    ribbedKnitMat,
  );
  ribbedWaist.scale.set(1.06, 1.0, 0.74);
  ribbedWaist.position.set(0, 0.03, -0.005);
  ribbedWaist.castShadow = true;
  torsoGroup.add(ribbedWaist);

  // Sculpted blouson leather bomber torso (Lathe profile scaled into athletic chest & back)
  const torsoProfile = [
    new THREE.Vector2(0.152, 0.055),
    new THREE.Vector2(0.172, 0.11), // subtle bomber blouson volume above ribbed hem
    new THREE.Vector2(0.168, 0.21),
    new THREE.Vector2(0.184, 0.34), // athletic upper chest
    new THREE.Vector2(0.174, 0.425),
    new THREE.Vector2(0.105, 0.468), // shoulder-to-neck slope
    new THREE.Vector2(0.068, 0.48),
  ];
  const torsoBody = new THREE.Mesh(
    trackGeo(new THREE.LatheGeometry(torsoProfile, 26)),
    leatherJacketMat,
  );
  torsoBody.scale.set(1.08, 1.0, 0.69);
  torsoBody.position.set(0, 0.0, -0.005);
  torsoBody.castShadow = true;
  torsoGroup.add(torsoBody);

  // Broad leather shoulder yoke pads
  for (const side of [-1, 1]) {
    const shoulderCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.088, 16, 12)),
      leatherJacketMat,
    );
    shoulderCap.scale.set(0.92, 0.85, 0.96);
    shoulderCap.position.set(side * 0.185, 0.405, 0.002);
    shoulderCap.castShadow = true;
    torsoGroup.add(shoulderCap);
  }

  // Dark undershirt V-panel + glinting metallic front zipper placket
  const undershirtPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.056, 0.16, 0.018)),
    undershirtMat,
  );
  undershirtPanel.position.set(0, 0.385, 0.118);
  undershirtPanel.rotation.x = -0.18;
  torsoGroup.add(undershirtPanel);

  const centerZipper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.011, 0.33, 0.012)),
    metalZipperMat,
  );
  centerZipper.position.set(0, 0.21, 0.123);
  centerZipper.rotation.x = -0.03;
  torsoGroup.add(centerZipper);

  // Classic fold-over leather bomber collar framing the throat
  const backCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.076, 0.082, 0.062, 18, 1, true, Math.PI * 0.2, Math.PI * 1.6)),
    leatherJacketMat,
  );
  backCollar.position.set(0, 0.478, -0.005);
  backCollar.rotation.y = Math.PI;
  torsoGroup.add(backCollar);

  for (const side of [-1, 1]) {
    const collarLapel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.054, 0.052, 0.018)),
      leatherJacketMat,
    );
    collarLapel.position.set(side * 0.055, 0.466, 0.064);
    collarLapel.rotation.set(0.32, side * 0.56, -side * 0.28);
    torsoGroup.add(collarLapel);

    // Signature diagonal silver zippered waist pockets (clearly visible in both seated photos!)
    const pocketWelt = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.014, 0.135, 0.022)),
      leatherJacketMat,
    );
    pocketWelt.position.set(side * 0.155, 0.155, 0.068);
    pocketWelt.rotation.set(0.45, side * 0.72, -side * 0.36);
    torsoGroup.add(pocketWelt);

    const pocketZipper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.006, 0.122, 0.008)),
      metalZipperMat,
    );
    pocketZipper.position.set(side * 0.163, 0.155, 0.074);
    pocketZipper.rotation.set(0.45, side * 0.72, -side * 0.36);
    torsoGroup.add(pocketZipper);
  }

  // --- Articulated Arms: Crinkled Leather Sleeves + Ribbed Knit Cuffs + Armored Knuckle Gloves ---
  const armGroups: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.2, 0.405, 0.015);
    torsoGroup.add(shoulder);
    armGroups.push(shoulder);

    // Upper leather sleeve
    const upperArm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.063, 0.056, 0.28, 16)),
      leatherJacketMat,
    );
    upperArm.position.set(side * 0.036, -0.078, 0.135);
    upperArm.rotation.x = 1.12;
    upperArm.rotation.z = side * 0.14;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    // Natural creased elbow bend sphere
    const elbow = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.056, 12, 10)),
      leatherJacketMat,
    );
    elbow.position.set(side * 0.064, -0.132, 0.255);
    elbow.castShadow = true;
    shoulder.add(elbow);

    // Forearm leather sleeve
    const forearm = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.055, 0.044, 0.22, 16)),
      leatherJacketMat,
    );
    forearm.position.set(side * 0.082, -0.142, 0.362);
    forearm.rotation.x = 1.46;
    forearm.rotation.z = -side * 0.06;
    forearm.castShadow = true;
    shoulder.add(forearm);

    // Signature ribbed knit elastic bomber cuff at wrist
    const wristCuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.039, 0.062, 16)),
      ribbedKnitMat,
    );
    wristCuff.position.set(side * 0.089, -0.146, 0.468);
    wristCuff.rotation.x = 1.5;
    wristCuff.castShadow = true;
    shoulder.add(wristCuff);

    // Armored Black Knuckle Glove gripping the handlebar
    const glove = buildArmoredGlove(side, gloveLeatherMat, knuckleArmorMat, trackGeo);
    glove.position.set(side * 0.092, -0.147, 0.515);
    glove.rotation.set(0.08, -side * 0.08, side * 0.08);
    shoulder.add(glove);
  }

  // --- Articulated Head, Visible Face, Jet-Black Full-Face Helmet & Flipped-Up Clear Visor ---
  const headGroup = buildBikerHelmetAndHead(
    helmetShellMat,
    matteTrimMat,
    cheekPadMat,
    visorGlassMat,
    whiteTabMat,
    skinMat,
    faceMat,
    metalZipperMat,
    trackGeo,
  );
  headGroup.position.set(0, 0.495, 0.008);
  torsoGroup.add(headGroup);

  const basePelvisY = isCruiser ? 0.72 : 0.84;

  // --- Dedicated First-Person Cockpit Biker Hands, Gloves & Leather Sleeves ---
  // Shown ONLY in first-person view so the rider's helmet never blocks the lens while
  // gloved hands & crinkled leather forearms grip the handlebars authentically.
  const cockpitCalib =
    category === 'cruiser'
      ? { gx: 0.372, gy: 1.028, gz: 0.374, yaw: 0.22, droop: 0.10, fixedBars: true }
      : category === 'superbike'
        ? { gx: 0.254, gy: 0.935, gz: 0.435, yaw: 0.16, droop: 0.12, fixedBars: false }
        : category === 'cafe_racer'
          ? { gx: 0.254, gy: 0.995, gz: 0.435, yaw: 0.16, droop: 0.08, fixedBars: false }
          : category === 'adventure'
            ? { gx: 0.320, gy: 1.055, gz: 0.435, yaw: 0.16, droop: 0.03, fixedBars: false }
            : { gx: 0.295, gy: 0.995, gz: 0.435, yaw: 0.16, droop: 0.04, fixedBars: false };

  const glovePalmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1d23,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );

  const firstPersonArmsGroup = new THREE.Group();
  firstPersonArmsGroup.name = 'FirstPersonBikerArms';
  firstPersonArmsGroup.visible = false;
  root.add(firstPersonArmsGroup);

  interface CockpitSideRig {
    side: number;
    gripAnchor: THREE.Group;
    wristRollPivot: THREE.Group;
    wristSocket: THREE.Object3D;
    brakeFingersPivot: THREE.Group | null;
    upperArmPivot: THREE.Group;
    forearmPivot: THREE.Group;
  }

  const fpArmSides: CockpitSideRig[] = [];

  // Tapered sculpted sleeve LatheGeometry along +Z (0 -> 1 normalized length, scaled dynamically per frame)
  const upperSleeveProfile = [
    new THREE.Vector2(0.068, 0.0),
    new THREE.Vector2(0.065, 0.25),
    new THREE.Vector2(0.059, 0.65),
    new THREE.Vector2(0.056, 1.0),
  ];
  const upperSleeveGeo = trackGeo(new THREE.LatheGeometry(upperSleeveProfile, 20));
  upperSleeveGeo.rotateX(Math.PI / 2);

  const forearmSleeveProfile = [
    new THREE.Vector2(0.057, 0.0),
    new THREE.Vector2(0.054, 0.28),
    new THREE.Vector2(0.047, 0.68),
    new THREE.Vector2(0.041, 0.87),
    new THREE.Vector2(0.038, 1.0),
  ];
  const forearmSleeveGeo = trackGeo(new THREE.LatheGeometry(forearmSleeveProfile, 20));
  forearmSleeveGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    // Grip coordinate space aligned along handlebar centerline at (0,0,0)
    const gripAnchor = new THREE.Group();
    gripAnchor.position.set(side * cockpitCalib.gx, cockpitCalib.gy, cockpitCalib.gz);
    gripAnchor.rotation.order = 'YXZ';
    gripAnchor.rotation.y = side * cockpitCalib.yaw;
    gripAnchor.rotation.z = -side * cockpitCalib.droop;
    firstPersonArmsGroup.add(gripAnchor);

    // Wrist roll pivot enables right-hand throttle twist around the handlebar axis
    const wristRollPivot = new THREE.Group();
    gripAnchor.add(wristRollPivot);

    const glove = new THREE.Group();
    wristRollPivot.add(glove);

    // Wrist socket marker at back edge of glove cuff where forearm sleeve locks cleanly
    const wristSocket = new THREE.Object3D();
    wristSocket.position.set(0, 0.008, -0.092);
    glove.add(wristSocket);

    // Glove gauntlet cuff & leather velcro wrist strap
    const gloveCuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.037, 0.040, 0.048, 16)),
      gloveLeatherMat,
    );
    gloveCuff.rotation.x = Math.PI * 0.5;
    gloveCuff.position.set(0, 0.007, -0.072);
    gloveCuff.castShadow = true;
    glove.add(gloveCuff);

    const wristStrap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.074, 0.015, 0.022)),
      knuckleArmorMat,
    );
    wristStrap.position.set(0, 0.034, -0.070);
    glove.add(wristStrap);

    // Sculpted back-of-hand + reinforced suede palm pad hugging top-rear of grip
    const palmArch = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.080, 0.036, 0.072)),
      gloveLeatherMat,
    );
    palmArch.position.set(0, 0.017, -0.024);
    palmArch.rotation.x = 0.22;
    palmArch.castShadow = true;
    glove.add(palmArch);

    const palmGripPad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.076, 0.016, 0.056)),
      glovePalmMat,
    );
    palmGripPad.position.set(0, 0.005, -0.018);
    palmGripPad.rotation.x = 0.28;
    glove.add(palmGripPad);

    // Molded carbon knuckle protector bridge across metacarpals
    const knuckleGuard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.080, 0.015, 0.025)),
      knuckleArmorMat,
    );
    knuckleGuard.position.set(0, 0.034, 0.008);
    knuckleGuard.rotation.x = 0.24;
    glove.add(knuckleGuard);

    // Animated index + middle finger pivot on right brake hand
    let brakeFingersPivot: THREE.Group | null = null;
    if (side === -1) {
      brakeFingersPivot = new THREE.Group();
      brakeFingersPivot.position.set(0, 0.023, 0.015);
      glove.add(brakeFingersPivot);
    }

    // 4 anatomical fingers ordered inboard -> outboard
    for (let i = 0; i < 4; i += 1) {
      const fx = -side * (0.027 - i * 0.018);
      const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0115, 10, 8)), knuckleArmorMat);
      dome.scale.set(0.95, 0.78, 1.05);
      dome.position.set(fx, 0.037, 0.010);
      glove.add(dome);

      const fingerCluster = new THREE.Group();
      const prox = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(0.0085, 0.024, 5, 10)),
        gloveLeatherMat,
      );
      prox.position.set(fx, -0.002, 0.013);
      prox.rotation.x = 1.95;
      prox.castShadow = true;
      fingerCluster.add(prox);

      const knucklePad = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.014, 0.007, 0.013)),
        knuckleArmorMat,
      );
      knucklePad.position.set(fx, 0.005, 0.015);
      knucklePad.rotation.x = 0.45;
      fingerCluster.add(knucklePad);

      const dist = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(0.0076, 0.023, 5, 10)),
        gloveLeatherMat,
      );
      dist.position.set(fx, -0.031, 0.009);
      dist.rotation.x = 2.86;
      fingerCluster.add(dist);

      if (brakeFingersPivot && i < 2) {
        // Offset relative to brakeFingersPivot origin (0, 0.023, 0.015)
        fingerCluster.position.set(0, -0.023, -0.015);
        brakeFingersPivot.add(fingerCluster);
      } else {
        fingerCluster.position.set(0, 0.023, 0.015);
        glove.add(fingerCluster);
      }
    }

    // Anatomical 2-segment opposable thumb curled neatly under inboard edge of grip
    const thumbBase = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0115, 0.030, 5, 10)),
      gloveLeatherMat,
    );
    thumbBase.position.set(-side * 0.044, 0.004, -0.010);
    thumbBase.rotation.set(1.38, -side * 0.24, side * 0.44);
    thumbBase.castShadow = true;
    glove.add(thumbBase);

    const thumbTip = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0095, 0.024, 5, 10)),
      glovePalmMat,
    );
    thumbTip.position.set(-side * 0.046, -0.013, 0.014);
    thumbTip.rotation.set(1.92, -side * 0.35, side * 0.62);
    glove.add(thumbTip);

    // Dynamic Upper Leather Sleeve + Elbow + Forearm Sleeve + Ribbed Knit Cuff
    const upperArmPivot = new THREE.Group();
    firstPersonArmsGroup.add(upperArmPivot);

    const upperSleeveMesh = new THREE.Mesh(upperSleeveGeo, leatherJacketMat);
    upperSleeveMesh.castShadow = true;
    upperSleeveMesh.receiveShadow = true;
    upperArmPivot.add(upperSleeveMesh);

    const elbowCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.057, 14, 12)),
      leatherJacketMat,
    );
    elbowCap.scale.set(0.95, 0.95, 1.04);
    elbowCap.castShadow = true;
    upperSleeveMesh.position.z = 0;

    const forearmPivot = new THREE.Group();
    firstPersonArmsGroup.add(forearmPivot);
    forearmPivot.add(elbowCap);

    const forearmSleeveMesh = new THREE.Mesh(forearmSleeveGeo, leatherJacketMat);
    forearmSleeveMesh.castShadow = true;
    forearmSleeveMesh.receiveShadow = true;
    forearmPivot.add(forearmSleeveMesh);

    const knitCuffRing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.042, 0.039, 0.042, 18)),
      ribbedKnitMat,
    );
    knitCuffRing.rotation.x = Math.PI / 2;
    knitCuffRing.position.z = 0.96;
    forearmPivot.add(knitCuffRing);

    fpArmSides.push({
      side,
      gripAnchor,
      wristRollPivot,
      wristSocket,
      brakeFingersPivot,
      upperArmPivot,
      forearmPivot,
    });
  }

  // --- External 3D Biker GLB Model (/models/biker.glb) ---
  // Calibrated from biker.glb mesh geometry (faces +Z, raw height ~1.897,
  // seat bottom at y = -0.300 / z = -0.299, hands at |x|=0.313 / y=+1.044 / z=+0.298).
  const glbSeatY = isCruiser ? 0.73 : category === 'adventure' ? 0.84 : category === 'superbike' ? 0.83 : 0.82;
  const glbSeatZ = isCruiser ? -0.22 : category === 'superbike' ? -0.26 : -0.24;
  const glbBasePitch =
    category === 'superbike'
      ? 0.28
      : category === 'cafe_racer'
        ? 0.2
        : category === 'naked'
          ? 0.12
          : isCruiser
            ? 0.085
            : 0.05;

  const glbPivotGroup = new THREE.Group();
  glbPivotGroup.name = 'BikerGlbPivot';
  glbPivotGroup.position.set(0, glbSeatY, glbSeatZ);
  glbPivotGroup.rotation.x = glbBasePitch;
  root.add(glbPivotGroup);

  // Container for REAL GLB biker arms & gloved hands fixed onto the guidon in First-Person
  const realGlbArmsGroup = new THREE.Group();
  realGlbArmsGroup.name = 'RealGlbFirstPersonArms';
  realGlbArmsGroup.visible = false;
  firstPersonArmsGroup.add(realGlbArmsGroup);

  interface RealGlbArmMount {
    side: number;
    pivot: THREE.Group;
    gripWrapAnchor: THREE.Group;
    gripRollPivot: THREE.Group;
    brakeFingersPivot: THREE.Group | null;
  }
  const realGlbArmMounts: RealGlbArmMount[] = [];
  let loadedGltfRoot: THREE.Group | null = null;
  let realGlbArmsReady = false;

  const disposeObjectTree = (obj: THREE.Object3D) => {
    obj.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry?.dispose();
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const mat of mats) {
          if (!mat) continue;
          const std = mat as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.aoMap?.dispose();
          std.emissiveMap?.dispose();
          mat.dispose();
        }
      }
    });
  };

  let isFirstPersonView = false;

  const syncVisibilityState = () => {
    glbPivotGroup.visible = !isFirstPersonView;
    pelvisGroup.visible = !isFirstPersonView && !loadedGltfRoot;
    firstPersonArmsGroup.visible = isFirstPersonView;
    realGlbArmsGroup.visible = isFirstPersonView && realGlbArmsReady;
    for (const rig of fpArmSides) {
      rig.gripAnchor.visible = !realGlbArmsReady;
      rig.upperArmPivot.visible = !realGlbArmsReady;
      rig.forearmPivot.visible = !realGlbArmsReady;
    }
  };

  const gltfLoader = new GLTFLoader();
  gltfLoader.load(
    BIKER_GLB_URL,
    (gltf) => {
      if (isDisposedRef.value) {
        disposeObjectTree(gltf.scene);
        return;
      }

      const model = gltf.scene;
      model.updateMatrixWorld(true);

      // Uniformly scale biker.glb to realistic adult seated height (1.28m sole-to-helmet)
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);

      const targetSeatedHeight = 1.28;
      const scaleFactor = targetSeatedHeight / Math.max(rawSize.y, 0.001);
      model.scale.multiplyScalar(scaleFactor);
      model.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(model);
      const scaledSize = new THREE.Vector3();
      const scaledCenter = new THREE.Vector3();
      scaledBox.getSize(scaledSize);
      scaledBox.getCenter(scaledCenter);

      // Anchor biker's seat bottom directly onto glbPivotGroup origin (0, 0, 0)
      // In biker.glb, seat bottom sits 34.3% up from boot soles and 25.4% behind depth center
      const seatOffsetY = scaledBox.min.y + scaledSize.y * 0.343;
      const seatOffsetZ = scaledCenter.z - scaledSize.z * 0.254;
      model.position.set(-scaledCenter.x, -seatOffsetY, -seatOffsetZ);

      model.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.envMapIntensity = 1.15;
              if (mat.map) {
                mat.map.anisotropy = 8;
                mat.map.needsUpdate = true;
              }
              mat.needsUpdate = true;
            }
          }
        }
      });

      const wrapper = new THREE.Group();
      wrapper.add(model);
      loadedGltfRoot = wrapper;
      glbPivotGroup.add(wrapper);

      // Extract the REAL gloved hands & leather jacket arms from biker.glb for First-Person cockpit!
      // Bake vertices into reference upright cruiser coordinates so the palm grip sits at (0, 0, 0).
      model.updateMatrixWorld(true);
      const refCruiserMat = new THREE.Matrix4().compose(
        new THREE.Vector3(0, 0.73, -0.26),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.02, 0, 0)),
        new THREE.Vector3(1, 1, 1),
      );
      const tmpV = new THREE.Vector3();
      const tmpN = new THREE.Vector3();
      const bakedMat = new THREE.Matrix4();
      const bakedNormMat = new THREE.Matrix3();

      const buildArmSubGeo = (
        srcGeo: THREE.BufferGeometry,
        bakedPos: Float32Array,
        bakedNorm: Float32Array | null,
        tris: number[],
        palmOriginX: number,
        palmOriginY: number,
        palmOriginZ: number,
      ): THREE.BufferGeometry => {
        const vertCount = srcGeo.getAttribute('position').count;
        const remap = new Int32Array(vertCount).fill(-1);
        const kept: number[] = [];
        const indices = new Uint32Array(tris.length);
        for (let i = 0; i < tris.length; i += 1) {
          const oldIdx = tris[i];
          let m = remap[oldIdx];
          if (m === -1) {
            m = kept.length;
            remap[oldIdx] = m;
            kept.push(oldIdx);
          }
          indices[i] = m;
        }
        const out = new THREE.BufferGeometry();
        const kCount = kept.length;
        const posArr = new Float32Array(kCount * 3);
        for (let k = 0; k < kCount; k += 1) {
          const srcB = kept[k] * 3;
          const dstB = k * 3;
          posArr[dstB] = bakedPos[srcB] - palmOriginX;
          posArr[dstB + 1] = bakedPos[srcB + 1] - palmOriginY;
          posArr[dstB + 2] = bakedPos[srcB + 2] - palmOriginZ;
        }
        out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));

        if (bakedNorm) {
          const nArr = new Float32Array(kCount * 3);
          for (let k = 0; k < kCount; k += 1) {
            const srcB = kept[k] * 3;
            const dstB = k * 3;
            nArr[dstB] = bakedNorm[srcB];
            nArr[dstB + 1] = bakedNorm[srcB + 1];
            nArr[dstB + 2] = bakedNorm[srcB + 2];
          }
          out.setAttribute('normal', new THREE.BufferAttribute(nArr, 3));
        }

        const uvAttr = srcGeo.getAttribute('uv');
        if (uvAttr) {
          const uvArr = new Float32Array(kCount * 2);
          for (let k = 0; k < kCount; k += 1) {
            const vIdx = kept[k];
            uvArr[k * 2] = uvAttr.getX(vIdx);
            uvArr[k * 2 + 1] = uvAttr.getY(vIdx);
          }
          out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        }

        out.setIndex(new THREE.BufferAttribute(indices, 1));
        out.computeBoundingBox();
        out.computeBoundingSphere();
        return trackGeo(out);
      };

      const capPlugGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 10));

      for (const side of [-1, 1]) {
        const armPivot = new THREE.Group();
        armPivot.name = side === -1 ? 'RealGlbRightArmMount' : 'RealGlbLeftArmMount';
        realGlbArmsGroup.add(armPivot);

        // Dark leather cap tucked far behind shoulder opening so sleeves stay 100% solid at any head-look angle
        const shoulderPlug = new THREE.Mesh(capPlugGeo, leatherJacketMat);
        shoulderPlug.position.set(-side * 0.108, 0.100, -0.52);
        armPivot.add(shoulderPlug);

        // Handlebar-aligned curled gloved fingers + thumb + under-palm wrap completing the GLB hand
        const gripWrapAnchor = new THREE.Group();
        gripWrapAnchor.position.set(side * cockpitCalib.gx, cockpitCalib.gy, cockpitCalib.gz);
        gripWrapAnchor.rotation.order = 'YXZ';
        gripWrapAnchor.rotation.y = side * cockpitCalib.yaw;
        gripWrapAnchor.rotation.z = -side * cockpitCalib.droop;
        realGlbArmsGroup.add(gripWrapAnchor);

        const gripRollPivot = new THREE.Group();
        gripWrapAnchor.add(gripRollPivot);

        // Reinforced leather under-palm wrap sealing cleanly beneath the handlebar grip
        const underPalm = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.080, 0.014, 0.052)),
          glovePalmMat,
        );
        underPalm.position.set(0, -0.016, -0.004);
        underPalm.rotation.x = 0.22;
        gripRollPivot.add(underPalm);

        // Animated index + middle fingers on right hand reaching brake lever when braking
        let glbBrakeFingersPivot: THREE.Group | null = null;
        if (side === -1) {
          glbBrakeFingersPivot = new THREE.Group();
          glbBrakeFingersPivot.position.set(0, 0.022, 0.020);
          gripRollPivot.add(glbBrakeFingersPivot);
        }

        // 4 complete curled leather fingers (ordered inboard -> outboard) wrapping the front & underside of the grip
        for (let f = 0; f < 4; f += 1) {
          const fx = -side * (0.027 - f * 0.018);
          const fingerCluster = new THREE.Group();

          const knuckleShield = new THREE.Mesh(
            trackGeo(new THREE.SphereGeometry(0.0105, 10, 8)),
            knuckleArmorMat,
          );
          knuckleShield.scale.set(0.92, 0.72, 1.0);
          knuckleShield.position.set(fx, 0.025, 0.018);
          fingerCluster.add(knuckleShield);

          // Proximal phalanx arching smoothly forward over the rubber grip
          const prox = new THREE.Mesh(
            trackGeo(new THREE.CapsuleGeometry(0.0088, 0.024, 5, 10)),
            gloveLeatherMat,
          );
          prox.position.set(fx, 0.012, 0.030);
          prox.rotation.x = 2.08;
          prox.castShadow = true;
          fingerCluster.add(prox);

          // Middle-distal phalanx curving snugly down and under the front of the grip
          const dist = new THREE.Mesh(
            trackGeo(new THREE.CapsuleGeometry(0.0080, 0.023, 5, 10)),
            gloveLeatherMat,
          );
          dist.position.set(fx, -0.015, 0.022);
          dist.rotation.x = 2.96;
          fingerCluster.add(dist);

          // Fingertip leather pad tucked cleanly underneath the handlebar
          const tip = new THREE.Mesh(
            trackGeo(new THREE.SphereGeometry(0.0082, 8, 8)),
            glovePalmMat,
          );
          tip.scale.set(0.95, 0.85, 1.1);
          tip.position.set(fx, -0.025, 0.010);
          fingerCluster.add(tip);

          if (glbBrakeFingersPivot && f < 2) {
            fingerCluster.position.set(0, -0.022, -0.020);
            glbBrakeFingersPivot.add(fingerCluster);
          } else {
            gripRollPivot.add(fingerCluster);
          }
        }

        // Complete 2-segment opposable thumb curled around the inboard edge & underside of the grip
        const thumbBase = new THREE.Mesh(
          trackGeo(new THREE.CapsuleGeometry(0.0112, 0.028, 5, 10)),
          gloveLeatherMat,
        );
        thumbBase.position.set(-side * 0.044, 0.002, -0.004);
        thumbBase.rotation.set(1.42, -side * 0.24, side * 0.45);
        thumbBase.castShadow = true;
        gripRollPivot.add(thumbBase);

        const thumbTip = new THREE.Mesh(
          trackGeo(new THREE.CapsuleGeometry(0.0094, 0.024, 5, 10)),
          glovePalmMat,
        );
        thumbTip.position.set(-side * 0.045, -0.014, 0.018);
        thumbTip.rotation.set(1.98, -side * 0.35, side * 0.60);
        gripRollPivot.add(thumbTip);

        realGlbArmMounts.push({
          side,
          pivot: armPivot,
          gripWrapAnchor,
          gripRollPivot,
          brakeFingersPivot: glbBrakeFingersPivot,
        });

        model.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          const srcGeo = node.geometry as THREE.BufferGeometry;
          const posAttr = srcGeo.getAttribute('position');
          if (!posAttr) return;

          bakedMat.multiplyMatrices(refCruiserMat, node.matrixWorld);
          const vCount = posAttr.count;
          const bakedPos = new Float32Array(vCount * 3);
          for (let i = 0; i < vCount; i += 1) {
            tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(bakedMat);
            bakedPos[i * 3] = tmpV.x;
            bakedPos[i * 3 + 1] = tmpV.y;
            bakedPos[i * 3 + 2] = tmpV.z;
          }

          const normAttr = srcGeo.getAttribute('normal');
          let bakedNorm: Float32Array | null = null;
          if (normAttr) {
            bakedNorm = new Float32Array(vCount * 3);
            bakedNormMat.getNormalMatrix(bakedMat);
            for (let i = 0; i < vCount; i += 1) {
              tmpN.fromBufferAttribute(normAttr, i).applyMatrix3(bakedNormMat).normalize();
              bakedNorm[i * 3] = tmpN.x;
              bakedNorm[i * 3 + 1] = tmpN.y;
              bakedNorm[i * 3 + 2] = tmpN.z;
            }
          }

          const idxAttr = srcGeo.getIndex();
          const triCount = idxAttr ? idxAttr.count : vCount;
          const sideTris: number[] = [];

          for (let t = 0; t + 2 < triCount; t += 3) {
            const ia = idxAttr ? idxAttr.getX(t) : t;
            const ib = idxAttr ? idxAttr.getX(t + 1) : t + 1;
            const ic = idxAttr ? idxAttr.getX(t + 2) : t + 2;

            const cxTri = (bakedPos[ia * 3] + bakedPos[ib * 3] + bakedPos[ic * 3]) / 3;
            const cyTri = (bakedPos[ia * 3 + 1] + bakedPos[ib * 3 + 1] + bakedPos[ic * 3 + 1]) / 3;
            const czTri = (bakedPos[ia * 3 + 2] + bakedPos[ib * 3 + 2] + bakedPos[ic * 3 + 2]) / 3;

            const ax = cxTri * side;
            if (ax > 0.165 && cyTri > 0.96 && cyTri < 1.33 && czTri > -0.26 && (czTri > -0.06 || ax > 0.178)) {
              sideTris.push(ia, ib, ic);
            }
          }

          if (sideTris.length > 0) {
            const armGeo = buildArmSubGeo(
              srcGeo,
              bakedPos,
              bakedNorm,
              sideTris,
              side * 0.313,
              1.058,
              0.285,
            );
            const armMesh = new THREE.Mesh(armGeo, node.material);
            armMesh.castShadow = true;
            armMesh.receiveShadow = true;
            armPivot.add(armMesh);
          }
        });
      }

      realGlbArmsReady = true;

      // Sync visibility (keeps 3rd-person body hidden if currently in 1st-person)
      syncVisibilityState();
    },
    undefined,
    (err) => {
      console.warn(`Could not load biker GLB (${BIKER_GLB_URL}), keeping procedural biker:`, err);
    },
  );

  // Orient a Z-scaled sleeve pivot cleanly from startPos toward endPos with zero twist/GC
  const orientSleeve = (pivot: THREE.Group, startPos: THREE.Vector3, endPos: THREE.Vector3) => {
    _fpAxisZ.subVectors(endPos, startPos);
    const len = Math.max(_fpAxisZ.length(), 0.05);
    _fpAxisZ.multiplyScalar(1 / len);

    _fpAxisY.set(0, 1, 0);
    _fpAxisX.crossVectors(_fpAxisY, _fpAxisZ);
    if (_fpAxisX.lengthSq() < 1e-5) {
      _fpAxisX.set(1, 0, 0);
    } else {
      _fpAxisX.normalize();
    }
    _fpAxisY.crossVectors(_fpAxisZ, _fpAxisX).normalize();

    _fpBasis.makeBasis(_fpAxisX, _fpAxisY, _fpAxisZ);
    pivot.position.copy(startPos);
    pivot.quaternion.setFromRotationMatrix(_fpBasis);
    pivot.scale.set(1, 1, len);
  };

  return {
    root,
    setVisible: (visible: boolean) => {
      root.visible = visible;
    },
    setFirstPerson: (isFirstPerson: boolean) => {
      isFirstPersonView = isFirstPerson;
      syncVisibilityState();
    },
    updateFromPhysics: (state: MotorcyclePhysicsState) => {
      // Natural corner hang-off & road-compliance weight transfer
      const hangOff = state.riderLeanOffset;

      if (isFirstPersonView) {
        const steerRot = cockpitCalib.fixedBars ? 0 : state.steerAngle;
        const cosSteer = Math.cos(steerRot);
        const sinSteer = Math.sin(steerRot);
        const pivotZ = 0.50;

        if (realGlbArmsReady) {
          for (const mount of realGlbArmMounts) {
            const baseGx = mount.side * cockpitCalib.gx;
            const relZ = cockpitCalib.gz - pivotZ;

            if (cockpitCalib.fixedBars) {
              _fpGripPos.set(baseGx, cockpitCalib.gy, cockpitCalib.gz);
              mount.gripWrapAnchor.rotation.y = mount.side * cockpitCalib.yaw;
            } else {
              _fpGripPos.set(
                baseGx * cosSteer + relZ * sinSteer,
                cockpitCalib.gy,
                pivotZ - baseGx * sinSteer + relZ * cosSteer,
              );
              mount.gripWrapAnchor.rotation.y = mount.side * cockpitCalib.yaw + steerRot;
            }

            mount.gripWrapAnchor.position.copy(_fpGripPos);
            if (mount.side === -1) {
              mount.gripRollPivot.rotation.x = -state.throttleApplied * 0.18;
              if (mount.brakeFingersPivot) {
                mount.brakeFingersPivot.rotation.x = -state.brakeApplied * 0.45;
              }
            } else {
              mount.gripRollPivot.rotation.x = state.brakeApplied * 0.03;
            }

            _fpShoulderPos.set(
              mount.side * 0.218 - hangOff * 0.05,
              1.148 - state.riderTuck * 0.04 - state.brakeApplied * 0.01,
              -0.175 + state.riderTuck * 0.04,
            );

            _fpTargetDir.subVectors(_fpShoulderPos, _fpGripPos);
            const targetLen = _fpTargetDir.length();
            if (targetLen > 0.01) {
              _fpTargetDir.multiplyScalar(1 / targetLen);
            } else {
              _fpTargetDir.set(0, 0, -1);
            }

            const restDir = mount.side === 1 ? _fpRestDirLeft : _fpRestDirRight;
            _fpAimQuat.setFromUnitVectors(restDir, _fpTargetDir);

            // Subtle right-hand throttle wrist twist along the handlebar axis
            const totalYaw = mount.side * cockpitCalib.yaw + steerRot;
            _fpGripAxis.set(Math.cos(totalYaw), -mount.side * cockpitCalib.droop, -Math.sin(totalYaw)).normalize();
            const twistRad = mount.side === -1 ? -state.throttleApplied * 0.18 : state.brakeApplied * 0.03;
            _fpThrottleQuat.setFromAxisAngle(_fpGripAxis, twistRad);

            mount.pivot.position.copy(_fpGripPos);
            mount.pivot.quaternion.multiplyQuaternions(_fpThrottleQuat, _fpAimQuat);
            mount.pivot.scale.set(1, 1, 1);
          }
          return;
        }

        for (const rig of fpArmSides) {
          const baseGx = rig.side * cockpitCalib.gx;
          const relZ = cockpitCalib.gz - pivotZ;

          if (cockpitCalib.fixedBars) {
            rig.gripAnchor.position.set(baseGx, cockpitCalib.gy, cockpitCalib.gz);
            rig.gripAnchor.rotation.y = rig.side * cockpitCalib.yaw;
          } else {
            // Track procedural steeringGroup rotation cleanly around headstock pivot
            rig.gripAnchor.position.set(
              baseGx * cosSteer + relZ * sinSteer,
              cockpitCalib.gy,
              pivotZ - baseGx * sinSteer + relZ * cosSteer,
            );
            rig.gripAnchor.rotation.y = rig.side * cockpitCalib.yaw + steerRot;
          }

          // Throttle wrist twist + brake finger pull
          if (rig.side === -1) {
            rig.wristRollPivot.rotation.x = -state.throttleApplied * 0.25;
            if (rig.brakeFingersPivot) {
              rig.brakeFingersPivot.rotation.x = -state.brakeApplied * 0.56;
            }
          } else {
            rig.wristRollPivot.rotation.x = state.brakeApplied * 0.04;
          }

          rig.gripAnchor.updateMatrixWorld(true);
          // Transform wristSocket into root-local space cleanly without allocating
          _fpWristTarget.copy(rig.wristSocket.position).applyMatrix4(rig.wristRollPivot.matrix);
          _fpWristTarget.applyMatrix4(rig.gripAnchor.matrix);

          _fpShoulderPos.set(
            rig.side * 0.22 - hangOff * 0.075,
            0.97 - state.riderTuck * 0.055 - state.brakeApplied * 0.015,
            -0.16 + state.riderTuck * 0.05,
          );

          _fpElbowPos.set(
            rig.side * (cockpitCalib.gx * 0.85) - hangOff * 0.045,
            cockpitCalib.gy - 0.115 - state.riderTuck * 0.03,
            (cockpitCalib.gz - 0.16) * 0.45 - 0.02,
          );

          orientSleeve(rig.upperArmPivot, _fpShoulderPos, _fpElbowPos);
          orientSleeve(rig.forearmPivot, _fpElbowPos, _fpWristTarget);
        }
        return;
      }

      if (loadedGltfRoot) {
        glbPivotGroup.position.x = -hangOff * 0.082;
        glbPivotGroup.position.y = glbSeatY - Math.abs(hangOff) * 0.014;
        glbPivotGroup.rotation.x =
          glbBasePitch + state.riderTuck * 0.22 + state.brakeApplied * 0.06;
        glbPivotGroup.rotation.z = hangOff * 0.18;
        glbPivotGroup.rotation.y = -hangOff * 0.1 - state.steerAngle * 0.08;
        return;
      }

      pelvisGroup.position.x = -hangOff * 0.082;
      pelvisGroup.position.y = basePelvisY - Math.abs(hangOff) * 0.012;

      // Torso leans forward into aerodynamic tuck at high speed & shifts into corners
      torsoGroup.rotation.x =
        baseTorsoPitch + state.riderTuck * 0.26 + state.brakeApplied * 0.075;
      torsoGroup.rotation.z = hangOff * 0.19;
      torsoGroup.position.x = -hangOff * 0.06;

      // Head looks toward the corner apex and stays partially horizon-stabilized
      headGroup.rotation.y = -hangOff * 0.34;
      headGroup.rotation.z = -hangOff * 0.32;
      headGroup.rotation.x = -baseTorsoPitch * 0.65 - state.riderTuck * 0.15;

      // Subtle knee-out posture during deep leans (index 0 = right / -X, index 1 = left / +X)
      const rightKneeOut = Math.max(0, hangOff) * 0.24;
      const leftKneeOut = Math.max(0, -hangOff) * 0.24;
      kneeGroups[0].rotation.z = rightKneeOut;
      kneeGroups[1].rotation.z = -leftKneeOut;

      // Arms track handlebar steering naturally
      armGroups[0].rotation.x = -state.steerAngle * 0.34;
      armGroups[1].rotation.x = state.steerAngle * 0.34;
    },
    dispose: () => {
      isDisposedRef.value = true;
      if (loadedGltfRoot) {
        disposeObjectTree(loadedGltfRoot);
        loadedGltfRoot = null;
      }
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
