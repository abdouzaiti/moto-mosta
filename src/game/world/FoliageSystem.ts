import * as THREE from 'three';
import { createSeededRandom } from '../../utils/math';

export type FoliageWindMode = 'grass' | 'bush' | 'tree' | 'palm' | 'trunk';

export interface FoliageWindOptions {
  mode: FoliageWindMode;
  refHeight: number;
  swayAmp: number;
  flutterAmp: number;
  crushFactor: number;
  wakeFactor: number;
}

export interface FoliageBikeSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speedMs: number;
}

export interface PalmGeometryOptions {
  height: number;
  leanX: number;
  leanZ: number;
  baseRadius: number;
  topRadius: number;
  frondCount: number;
  frondLength: number;
  hasCollar?: boolean;
}

export class FoliageWindManager {
  public readonly uniforms = {
    uFoliageTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.84, 0.54).normalize() },
    uWindStrength: { value: 0.9 },
    uBikePos: { value: new THREE.Vector3(0, -100, 0) },
    uBikeTrailPos: { value: new THREE.Vector3(0, -100, 0) },
    uBikeVelXZ: { value: new THREE.Vector2(0, 0) },
    uBikeSpeed: { value: 0 },
  };

  private readonly prevBikePos = new THREE.Vector3(0, -100, 0);
  private hasBikeInit = false;

  public update(
    dt: number,
    elapsedTime: number,
    weather: string,
    bike?: FoliageBikeSnapshot,
  ): void {
    this.uniforms.uFoliageTime.value = elapsedTime;

    // Subtle shifting Mediterranean coastal sea-breeze direction & weather gusts
    const dirAngle = 0.58 + Math.sin(elapsedTime * 0.11) * 0.24;
    this.uniforms.uWindDir.value.set(Math.cos(dirAngle), Math.sin(dirAngle));

    let baseWind = 0.88;
    if (weather === 'rain') baseWind = 1.55;
    else if (weather === 'cloudy') baseWind = 1.12;
    else if (weather === 'sunset') baseWind = 0.78;
    else if (weather === 'fog') baseWind = 0.52;

    const gust =
      0.85 +
      0.22 * Math.sin(elapsedTime * 0.65) +
      0.13 * Math.cos(elapsedTime * 1.42 + 0.7);
    this.uniforms.uWindStrength.value = baseWind * gust;

    if (!bike) return;

    this.uniforms.uBikePos.value.set(bike.x, bike.y, bike.z);
    this.uniforms.uBikeVelXZ.value.set(bike.vx, bike.vz);
    this.uniforms.uBikeSpeed.value = bike.speedMs;

    if (!this.hasBikeInit) {
      this.prevBikePos.set(bike.x, bike.y, bike.z);
      this.uniforms.uBikeTrailPos.value.set(bike.x, bike.y, bike.z);
      this.hasBikeInit = true;
      return;
    }

    // Smoothly trail behind motorcycle so grass stays momentarily parted in tire wake
    const speedNorm = Math.min(bike.speedMs / 25, 1.0);
    const trailLag = THREE.MathUtils.clamp(dt * (3.2 + speedNorm * 6.5), 0.03, 0.45);
    this.uniforms.uBikeTrailPos.value.lerp(this.prevBikePos, 0.5);
    this.uniforms.uBikeTrailPos.value.lerp(this.uniforms.uBikePos.value, trailLag);
    this.prevBikePos.set(bike.x, bike.y, bike.z);
  }

  public applyWindShader<T extends THREE.Material>(
    material: T,
    options: FoliageWindOptions,
  ): T {
    const { mode, refHeight, swayAmp, flutterAmp, crushFactor, wakeFactor } = options;
    const isGrass = mode === 'grass';
    const isBush = mode === 'bush';
    const isPalm = mode === 'palm';
    const isTrunk = mode === 'trunk';

    const cacheKey = `foliage_wind_v2_${mode}_${refHeight.toFixed(2)}_${swayAmp.toFixed(2)}_${flutterAmp.toFixed(2)}_${crushFactor.toFixed(2)}_${wakeFactor.toFixed(2)}`;
    const prevKeyFn = material.customProgramCacheKey?.bind(material);
    material.customProgramCacheKey = () => {
      const base = prevKeyFn ? prevKeyFn() : '';
      return `${base}|${cacheKey}`;
    };

    const uniforms = this.uniforms;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFoliageTime = uniforms.uFoliageTime;
      shader.uniforms.uWindDir = uniforms.uWindDir;
      shader.uniforms.uWindStrength = uniforms.uWindStrength;
      shader.uniforms.uBikePos = uniforms.uBikePos;
      shader.uniforms.uBikeTrailPos = uniforms.uBikeTrailPos;
      shader.uniforms.uBikeVelXZ = uniforms.uBikeVelXZ;
      shader.uniforms.uBikeSpeed = uniforms.uBikeSpeed;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aFoliageBend;
          attribute float aFoliageFlutter;
          attribute float aBranchPhase;
          uniform float uFoliageTime;
          uniform vec2 uWindDir;
          uniform float uWindStrength;
          uniform vec3 uBikePos;
          uniform vec3 uBikeTrailPos;
          uniform vec2 uBikeVelXZ;
          uniform float uBikeSpeed;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            mat4 folMat = modelMatrix * instanceMatrix;
          #else
            mat4 folMat = modelMatrix;
          #endif
          vec3 folWorldPos = (folMat * vec4(transformed, 1.0)).xyz;
          vec3 folWorldRoot = (folMat * vec4(0.0, 0.0, 0.0, 1.0)).xyz;

          float heightFrac = clamp(transformed.y / ${Math.max(refHeight, 0.25).toFixed(3)}, 0.0, 1.25);
          float swayCurve = ${isTrunk || !isGrass ? 'heightFrac * heightFrac' : 'aFoliageBend'};
          float flutterWeight = aFoliageFlutter;

          // 1. Coherent rolling coastal wind gusts (keeps trunks and crowns locked together!)
          float rootPhase = dot(folWorldRoot.xz, uWindDir) * 0.095;
          float gustWave = sin(rootPhase - uFoliageTime * 1.45) * 0.65
                         + cos(folWorldRoot.x * 0.062 - folWorldRoot.z * 0.048 - uFoliageTime * 0.92) * 0.35;
          float mainLean = (0.36 + 0.64 * gustWave) * uWindStrength * ${swayAmp.toFixed(4)};

          vec2 perpWind = vec2(-uWindDir.y, uWindDir.x);
          float crossSway = sin(rootPhase * 1.37 - uFoliageTime * 1.82 + 1.1) * uWindStrength * ${(swayAmp * 0.38).toFixed(4)};

          vec3 worldDisp = vec3(0.0);
          worldDisp.xz += (uWindDir * mainLean + perpWind * crossSway) * swayCurve;

          // 2. Fine leaf, grass blade & palm frond flutter
          float leafFreq = ${isGrass ? '5.4' : isPalm ? '3.4' : '4.2'};
          float leafWave = sin(uFoliageTime * leafFreq + aBranchPhase + dot(folWorldPos.xz, vec2(0.45, 0.37)));
          float leafWave2 = cos(uFoliageTime * (leafFreq * 1.35) + aBranchPhase * 1.7 - folWorldPos.y * 0.8);
          float fAmp = ${flutterAmp.toFixed(4)} * uWindStrength * flutterWeight;
          worldDisp.xz += (uWindDir * leafWave + perpWind * leafWave2) * fAmp;
          worldDisp.y += leafWave2 * fAmp * ${isPalm ? '0.42' : '0.22'};

          // 3. Real Motorcycle Tire Crush, Grass Parting & Aerodynamic Air Wake
          float vertGate = 1.0 - smoothstep(${isGrass || isBush ? '1.3, 3.6' : '2.2, 12.0'}, abs(folWorldPos.y - uBikePos.y));
          if (vertGate > 0.001) {
            vec2 segA = uBikeTrailPos.xz;
            vec2 segB = uBikePos.xz;
            vec2 segAB = segB - segA;
            float segLenSq = dot(segAB, segAB);
            float segT = segLenSq > 0.0004 ? clamp(dot(folWorldPos.xz - segA, segAB) / segLenSq, 0.0, 1.0) : 1.0;
            vec2 closestPt = segA + segAB * segT;
            vec2 diffSeg = folWorldPos.xz - closestPt;
            float distSeg = length(diffSeg);

            vec2 pushDir = distSeg > 0.025
              ? (diffSeg / distSeg)
              : normalize(vec2(folWorldRoot.x - closestPt.x + 0.017, folWorldRoot.z - closestPt.y - 0.013));

            float speedNorm = clamp(uBikeSpeed / 28.0, 0.0, 1.45);

            // Direct wheel & chassis parting / flattening when riding onto grass or dune bushes
            if (${(crushFactor > 0.001).toString()}) {
              float crushRadius = ${isGrass ? '1.75' : '2.05'};
              float crush = (1.0 - smoothstep(0.28, crushRadius, distSeg)) * vertGate * ${crushFactor.toFixed(3)};
              float bladeWeight = ${isGrass ? 'aFoliageBend' : 'max(aFoliageBend, swayCurve * 0.7)'};
              worldDisp.xz += pushDir * (crush * ${isGrass ? '0.72' : '0.62'} * bladeWeight);
              worldDisp.y -= crush * ${isGrass ? '0.42' : '0.32'} * bladeWeight;
            }

            // High-speed aerodynamic slipstream blast pushing foliage outward & fluttering wildly
            if (${(wakeFactor > 0.001).toString()}) {
              vec2 dBike = folWorldPos.xz - uBikePos.xz;
              float distBike = length(dBike);
              float wakeRadius = mix(2.2, 6.8, clamp(speedNorm, 0.0, 1.0));
              float wakeField = (1.0 - smoothstep(0.6, wakeRadius, distBike)) * vertGate * speedNorm * ${wakeFactor.toFixed(3)};
              vec2 bikeDir = uBikeSpeed > 0.6 ? normalize(uBikeVelXZ) : vec2(0.0, 1.0);
              vec2 wakeOut = distBike > 0.03 ? (dBike / distBike) : pushDir;
              vec2 wakeSwirl = wakeOut * 0.72 - bikeDir * 0.45;
              float wakeFlutter = 1.0 + 0.55 * sin(uFoliageTime * 20.0 - distBike * 3.1 + aBranchPhase);
              float wWeight = ${isTrunk ? 'swayCurve' : 'max(swayCurve * 0.65, flutterWeight)'};
              worldDisp.xz += wakeSwirl * (wakeField * wakeFlutter * wWeight);
              worldDisp.y += wakeField * 0.14 * sin(uFoliageTime * 17.0 + aBranchPhase) * flutterWeight;
            }
          }

          // Arc-length preservation: leaning down slightly as horizontal sway increases
          float hLenSq = dot(worldDisp.xz, worldDisp.xz);
          worldDisp.y -= min(0.36, 0.24 * hLenSq / max(${refHeight.toFixed(3)}, 0.45));

          // Exact rotation + non-uniform scale local delta transform (R*S)^-1 = S^-2 * M^T
          vec3 m0 = folMat[0].xyz;
          vec3 m1 = folMat[1].xyz;
          vec3 m2 = folMat[2].xyz;
          transformed += vec3(
            dot(m0, worldDisp) / max(dot(m0, m0), 0.0001),
            dot(m1, worldDisp) / max(dot(m1, m1), 0.0001),
            dot(m2, worldDisp) / max(dot(m2, m2), 0.0001)
          );
          `,
        );
    };
    return material;
  }
}

export interface FoliageAssetPack {
  wind: FoliageWindManager;
  textures: {
    grassTuftMap: THREE.CanvasTexture;
    cypressMap: THREE.CanvasTexture;
    pineMap: THREE.CanvasTexture;
    palmFrondMap: THREE.CanvasTexture;
    shrubMap: THREE.CanvasTexture;
    barkMap: THREE.CanvasTexture;
    palmBarkMap: THREE.CanvasTexture;
  };
  materials: {
    grassMat: THREE.MeshStandardMaterial;
    grassDepthMat: THREE.MeshDepthMaterial;
    cypressLeafMat: THREE.MeshStandardMaterial;
    cypressDepthMat: THREE.MeshDepthMaterial;
    pineLeafMat: THREE.MeshStandardMaterial;
    pineDepthMat: THREE.MeshDepthMaterial;
    palmFrondMat: THREE.MeshStandardMaterial;
    palmFrondDepthMat: THREE.MeshDepthMaterial;
    shrubMat: THREE.MeshStandardMaterial;
    shrubDepthMat: THREE.MeshDepthMaterial;
    cypressBarkMat: THREE.MeshStandardMaterial;
    pineBarkMat: THREE.MeshStandardMaterial;
    palmBarkMat: THREE.MeshStandardMaterial;
  };
  createGrassTuftGeometry: () => THREE.BufferGeometry;
  createCypressGeometries: () => { trunkGeo: THREE.BufferGeometry; crownGeo: THREE.BufferGeometry };
  createPineGeometries: () => { trunkGeo: THREE.BufferGeometry; crownGeo: THREE.BufferGeometry };
  createPalmGeometries: (opts: PalmGeometryOptions) => {
    trunkGeo: THREE.BufferGeometry;
    crownGeo: THREE.BufferGeometry;
  };
  createShrubGeometry: () => THREE.BufferGeometry;
  dispose: () => void;
}

function makeCanvasTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  wrapRepeat = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrapRepeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

// =========================================================================
// PROCEDURAL HIGH-RES BOTANICAL TEXTURES (512x512 Alpha-Cutout & Bark)
// =========================================================================

function drawGrassTuftCanvas(): HTMLCanvasElement {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(88412);

  ctx.clearRect(0, 0, size, size);

  // Draw dense overlapping botanical grass blades growing upward from y = 512 (v = 0)
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 34 : 26;
    for (let i = 0; i < count; i++) {
      const bx = 54 + (i / (count - 1)) * 404 + (rand() - 0.5) * 26;
      const by = size + 6;
      const h = layer === 0 ? 255 + rand() * 215 : 175 + rand() * 240;
      const lean = (bx - 256) * (0.28 + rand() * 0.25) + (rand() - 0.5) * 78;
      const tipX = bx + lean;
      const tipY = Math.max(12, by - h);
      const ctrlX = bx + lean * 0.36;
      const ctrlY = by - h * 0.56;
      const halfW = layer === 0 ? 7.5 + rand() * 5.5 : 5.5 + rand() * 4.5;

      const hue = 76 + rand() * 28;
      const sat = 42 + rand() * 26;
      const lightRoot = layer === 0 ? 15 + rand() * 8 : 22 + rand() * 10;
      const lightMid = layer === 0 ? 32 + rand() * 12 : 40 + rand() * 14;
      const lightTip = 46 + rand() * 16;

      const grad = ctx.createLinearGradient(bx, by, tipX, tipY);
      grad.addColorStop(0.0, `hsl(${hue - 8}, ${sat + 6}%, ${lightRoot}%)`);
      grad.addColorStop(0.45, `hsl(${hue}, ${sat}%, ${lightMid}%)`);
      grad.addColorStop(1.0, `hsl(${hue - 10}, ${Math.max(24, sat - 10)}%, ${lightTip}%)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - halfW, by);
      ctx.quadraticCurveTo(ctrlX - halfW * 0.45, ctrlY, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX + halfW * 0.45, ctrlY, bx + halfW, by);
      ctx.closePath();
      ctx.fill();

      // Central sunlit leaf midrib
      ctx.strokeStyle = `hsla(${hue - 6}, 45%, ${lightTip + 12}%, 0.35)`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY + 6);
      ctx.stroke();
    }
  }

  // Natural Mediterranean golden grass seedheads & tiny wild chamomile dots
  for (let s = 0; s < 5; s++) {
    const sx = 95 + rand() * 320;
    const sy = size;
    const tipX = sx + (rand() - 0.5) * 90;
    const tipY = 38 + rand() * 90;
    ctx.strokeStyle = '#9b9656';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo((sx + tipX) * 0.5, sy - 210, tipX, tipY);
    ctx.stroke();

    ctx.fillStyle = '#d2c284';
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.ellipse(
        tipX + (rand() - 0.5) * 14,
        tipY + k * 9,
        4.2,
        2.2,
        rand() * 0.8,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  return c;
}

function drawPalmFrondCanvas(): HTMLCanvasElement {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(51903);

  ctx.clearRect(0, 0, size, size);

  // Woody central rachis spine (v = 0 base at y = 512 -> v = 1 tip at y = 10)
  const spineGrad = ctx.createLinearGradient(256, 512, 256, 10);
  spineGrad.addColorStop(0.0, '#6a7a38');
  spineGrad.addColorStop(0.4, '#5c7c2c');
  spineGrad.addColorStop(1.0, '#729436');
  ctx.strokeStyle = spineGrad;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 512);
  ctx.lineTo(256, 16);
  ctx.stroke();

  // 34 pairs of crisp feathered pinnate palm leaflets
  const pairs = 34;
  for (let i = 0; i < pairs; i++) {
    const t = 0.06 + (i / (pairs - 1)) * 0.91;
    const y = size * (1 - t);
    // Envelope widest near middle of frond, tapering cleanly to tip and base
    const env = Math.sin(Math.pow(t, 0.78) * Math.PI);
    const baseLen = 42 + env * 204;

    for (const side of [-1, 1]) {
      const len = baseLen * (0.9 + rand() * 0.16);
      const angleUp = (0.38 + t * 0.44 + (rand() - 0.5) * 0.08);
      const dx = side * Math.sin(Math.PI * 0.5 - angleUp * 0.55) * len;
      const dy = -Math.sin(angleUp) * len * 0.75;
      const tipX = THREE.MathUtils.clamp(256 + dx, 4, size - 4);
      const tipY = THREE.MathUtils.clamp(y + dy, 4, size - 4);
      const ctrlX = 256 + dx * 0.58;
      const ctrlY = y + dy * 0.35 - 5;
      const wBase = 4.6 + env * 3.0;

      const lHue = 92 + (rand() - 0.5) * 16;
      const lLight = 24 + t * 13 + rand() * 8;
      const lg = ctx.createLinearGradient(256, y, tipX, tipY);
      lg.addColorStop(0.0, `hsl(${lHue - 4}, 48%, ${lLight - 5}%)`);
      lg.addColorStop(0.65, `hsl(${lHue}, 52%, ${lLight + 5}%)`);
      lg.addColorStop(1.0, `hsl(${lHue - 8}, 44%, ${lLight + 11}%)`);

      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(256, y - wBase);
      ctx.quadraticCurveTo(ctrlX, ctrlY - wBase * 0.55, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY + wBase * 0.55, 256, y + wBase);
      ctx.closePath();
      ctx.fill();

      // Sunlit center rib on each leaflet
      ctx.strokeStyle = `hsla(${lHue - 12}, 52%, ${lLight + 18}%, 0.45)`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(256, y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.stroke();
    }
  }

  return c;
}

function drawCypressFoliageCanvas(): HTMLCanvasElement {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(33401);

  ctx.clearRect(0, 0, size, size);

  // Dark inner wooden twigs
  ctx.strokeStyle = '#3b2e22';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 504);
  ctx.lineTo(256, 130);
  ctx.stroke();

  // Overlapping feathered Mediterranean cypress conifer plumes
  for (let i = 0; i < 230; i++) {
    const t = rand();
    const y = 485 - t * 445;
    const spread = (1 - t * 0.62) * 185;
    const x = 256 + (rand() - 0.5) * 2 * spread;
    const plumeH = 26 + (1 - t * 0.4) * 34;
    const plumeW = 10 + rand() * 11;
    const tilt = (x - 256) * 0.0028 + (rand() - 0.5) * 0.35;

    const shade = 14 + t * 14 + (1 - Math.abs(x - 256) / 210) * 6 + rand() * 9;
    const hue = 112 + (rand() - 0.5) * 18;
    const sat = 34 + rand() * 18;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);

    ctx.fillStyle = `hsl(${hue}, ${sat}%, ${shade}%)`;
    for (let f = -2; f <= 2; f++) {
      ctx.beginPath();
      ctx.ellipse(f * 3.8, -Math.abs(f) * 3, plumeW * 0.42, plumeH * 0.55, f * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return c;
}

function drawPineBoughCanvas(): HTMLCanvasElement {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(44209);

  ctx.clearRect(0, 0, size, size);

  // Branching woody pine twigs inside cluster
  ctx.strokeStyle = '#533f2e';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let b = 0; b < 5; b++) {
    const a = -Math.PI * 0.5 + (b - 2) * 0.44;
    ctx.beginPath();
    ctx.moveTo(256, 468);
    ctx.lineTo(256 + Math.cos(a) * 155, 420 + Math.sin(a) * 195);
    ctx.stroke();
  }

  // Dense radiating Mediterranean umbrella pine needle fascicles
  for (let cluster = 0; cluster < 68; cluster++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.6) * 188;
    const cx = 256 + Math.cos(ang) * rad;
    const cy = 266 + Math.sin(ang) * rad * 0.88;
    const needles = 14 + Math.floor(rand() * 8);
    const radialBright = 1 - rad / 220;

    for (let n = 0; n < needles; n++) {
      const na = (n / needles) * Math.PI * 2 + rand() * 0.3;
      const nl = 26 + rand() * 24;
      const nx = cx + Math.cos(na) * nl;
      const ny = cy + Math.sin(na) * nl;
      const hue = 96 + (rand() - 0.5) * 20;
      const light = 22 + radialBright * 10 + (cy < 250 ? 6 : 0) + rand() * 12;

      ctx.strokeStyle = `hsl(${hue}, ${40 + rand() * 18}%, ${light}%)`;
      ctx.lineWidth = 2.6 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.stroke();
    }
  }

  return c;
}

function drawShrubCanvas(): HTMLCanvasElement {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(61922);

  ctx.clearRect(0, 0, size, size);

  // Woody coastal rosemary/maquis stems from base
  ctx.strokeStyle = '#5c4b37';
  ctx.lineWidth = 5;
  for (let s = 0; s < 9; s++) {
    const tx = 70 + (s / 8) * 372;
    ctx.beginPath();
    ctx.moveTo(256, 508);
    ctx.quadraticCurveTo((256 + tx) * 0.5, 340, tx, 140 + rand() * 90);
    ctx.stroke();
  }

  // Olive-sage Mediterranean dune shrub foliage leaves
  for (let i = 0; i < 360; i++) {
    const t = rand();
    const y = 492 - Math.pow(t, 0.78) * 430;
    const halfSpan = Math.sin(Math.min(0.95, 0.25 + t * 0.75) * Math.PI) * 210 + 30;
    const x = 256 + (rand() - 0.5) * 2 * halfSpan;
    const angle = (x - 256) * 0.004 + (rand() - 0.5) * 1.2;
    const rx = 5 + rand() * 7;
    const ry = 13 + rand() * 12;

    const hue = 78 + (rand() - 0.5) * 26;
    const sat = 28 + rand() * 20;
    const light = 24 + t * 18 + rand() * 11;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return c;
}

function drawTreeBarkCanvas(): HTMLCanvasElement {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(11203);

  ctx.fillStyle = '#534131';
  ctx.fillRect(0, 0, w, h);

  // Vertical bark plates & deep Mediterranean pine/cypress fissures
  for (let i = 0; i < 320; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const bw = 5 + rand() * 14;
    const bh = 36 + rand() * 96;
    const dark = rand() < 0.42;
    const d = Math.floor((rand() - 0.5) * 22);
    ctx.fillStyle = dark
      ? `rgb(${46 + d}, ${35 + d}, ${26 + d})`
      : `rgb(${98 + d}, ${78 + d}, ${60 + d})`;
    ctx.fillRect(x, y, bw, bh);
  }

  // Subtle pale coastal lichen specks
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = 'rgba(155, 162, 134, 0.22)';
    ctx.beginPath();
    ctx.ellipse(rand() * w, rand() * h, 4 + rand() * 8, 2 + rand() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function drawPalmBarkCanvas(): HTMLCanvasElement {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = createSeededRandom(92017);

  ctx.fillStyle = '#735c46';
  ctx.fillRect(0, 0, w, h);

  // Characteristic ringed leaf-scar texture of date & fan palms
  const rows = 28;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const shade = Math.floor((rand() - 0.5) * 18);
    ctx.fillStyle = `rgb(${112 + shade}, ${88 + shade}, ${66 + shade})`;
    ctx.fillRect(0, y, w, rowH - 3);

    // Dark recessed ring groove + light fibrous ridge
    ctx.fillStyle = 'rgba(42, 30, 20, 0.58)';
    ctx.fillRect(0, y + rowH - 4, w, 4);
    ctx.fillStyle = 'rgba(165, 142, 114, 0.28)';
    ctx.fillRect(0, y, w, 2.5);

    // Cross-hatched leaf base diamond scars
    for (let x = (r % 2) * 16; x < w; x += 32) {
      ctx.strokeStyle = 'rgba(54, 40, 28, 0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + rowH);
      ctx.lineTo(x + 14, y + 3);
      ctx.lineTo(x + 28, y + rowH);
      ctx.stroke();
    }
  }
  return c;
}

// =========================================================================
// MULTI-PART PHOTOREALISTIC BOTANICAL GEOMETRY BUILDERS
// =========================================================================

function addFoliageCard(
  pos: number[],
  norm: number[],
  uv: number[],
  col: number[],
  bend: number[],
  flutter: number[],
  phase: number[],
  indices: number[],
  center: THREE.Vector3,
  rightVec: THREE.Vector3,
  upVec: THREE.Vector3,
  halfW: number,
  height: number,
  archOut: THREE.Vector3,
  bendLow: number,
  bendHigh: number,
  flutterLow: number,
  flutterHigh: number,
  phaseVal: number,
  aoLow = 0.62,
  aoHigh = 1.0,
): void {
  const baseIdx = pos.length / 3;
  const rows = 3;
  const cols = 3;

  const normal = new THREE.Vector3().crossVectors(rightVec, upVec).normalize();
  const p = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const bendVal = THREE.MathUtils.lerp(bendLow, bendHigh, v * v);
    const flutVal = THREE.MathUtils.lerp(flutterLow, flutterHigh, v);
    const shade = THREE.MathUtils.lerp(aoLow, aoHigh, v);
    const archAmt = v * v;

    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const xOff = (u - 0.5) * 2 * halfW;
      const cup = Math.abs(u - 0.5) * 0.14 * halfW;

      p.copy(center)
        .addScaledVector(rightVec, xOff)
        .addScaledVector(upVec, v * height)
        .addScaledVector(archOut, archAmt)
        .addScaledVector(normal, -cup);

      pos.push(p.x, p.y, p.z);
      norm.push(normal.x, normal.y, normal.z);
      uv.push(u, v);
      col.push(shade, shade, shade);
      bend.push(bendVal);
      flutter.push(flutVal);
      phase.push(phaseVal);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = baseIdx + r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }
}

function finalizeFoliageGeometry(
  pos: number[],
  norm: number[],
  uv: number[],
  col: number[],
  bend: number[],
  flutter: number[],
  phase: number[],
  indices: number[],
  computeNormals = true,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aFoliageBend', new THREE.Float32BufferAttribute(bend, 1));
  geo.setAttribute('aFoliageFlutter', new THREE.Float32BufferAttribute(flutter, 1));
  geo.setAttribute('aBranchPhase', new THREE.Float32BufferAttribute(phase, 1));
  geo.setIndex(indices);
  if (computeNormals) geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function appendTubeSegment(
  pos: number[],
  norm: number[],
  uv: number[],
  col: number[],
  bend: number[],
  flutter: number[],
  phase: number[],
  indices: number[],
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  radialSegs: number,
  rStart: number,
  rEnd: number,
  refHeight: number,
  aoStart = 0.72,
  aoEnd = 0.92,
): void {
  const baseIdx = pos.length / 3;
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const p = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, p);
    const r = THREE.MathUtils.lerp(rStart, rEnd, t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const bWeight = Math.min(1.2, Math.max(0, p.y / refHeight));
    const shade = THREE.MathUtils.lerp(aoStart, aoEnd, t);

    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      nVec.set(
        cos * N.x + sin * B.x,
        cos * N.y + sin * B.y,
        cos * N.z + sin * B.z,
      ).normalize();

      pos.push(p.x + r * nVec.x, p.y + r * nVec.y, p.z + r * nVec.z);
      norm.push(nVec.x, nVec.y, nVec.z);
      uv.push(j / radialSegs, t * 4);
      col.push(shade, shade, shade);
      bend.push(bWeight * bWeight);
      flutter.push(0);
      phase.push(0);
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = baseIdx + i * (radialSegs + 1) + j;
      const b = baseIdx + (i + 1) * (radialSegs + 1) + j;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
}

export function createFoliageAssetPack(maxAnisotropy = 8): FoliageAssetPack {
  const wind = new FoliageWindManager();

  const grassTuftMap = makeCanvasTex(drawGrassTuftCanvas(), true, maxAnisotropy);
  const palmFrondMap = makeCanvasTex(drawPalmFrondCanvas(), true, maxAnisotropy);
  const cypressMap = makeCanvasTex(drawCypressFoliageCanvas(), true, maxAnisotropy);
  const pineMap = makeCanvasTex(drawPineBoughCanvas(), true, maxAnisotropy);
  const shrubMap = makeCanvasTex(drawShrubCanvas(), true, maxAnisotropy);
  const barkMap = makeCanvasTex(drawTreeBarkCanvas(), true, maxAnisotropy, true);
  const palmBarkMap = makeCanvasTex(drawPalmBarkCanvas(), true, maxAnisotropy, true);

  const grassMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: grassTuftMap,
      alphaTest: 0.36,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    {
      mode: 'grass',
      refHeight: 0.72,
      swayAmp: 0.16,
      flutterAmp: 0.075,
      crushFactor: 1.0,
      wakeFactor: 0.55,
    },
  );
  const grassDepthMat = wind.applyWindShader(
    new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: grassTuftMap,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
    }),
    {
      mode: 'grass',
      refHeight: 0.72,
      swayAmp: 0.16,
      flutterAmp: 0.075,
      crushFactor: 1.0,
      wakeFactor: 0.55,
    },
  );

  const cypressOpts: FoliageWindOptions = {
    mode: 'tree',
    refHeight: 11.8,
    swayAmp: 0.28,
    flutterAmp: 0.09,
    crushFactor: 0,
    wakeFactor: 0.42,
  };
  const cypressLeafMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: cypressMap,
      alphaTest: 0.38,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    cypressOpts,
  );
  const cypressDepthMat = wind.applyWindShader(
    new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: cypressMap,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
    }),
    cypressOpts,
  );

  const pineOpts: FoliageWindOptions = {
    mode: 'tree',
    refHeight: 8.6,
    swayAmp: 0.24,
    flutterAmp: 0.12,
    crushFactor: 0,
    wakeFactor: 0.46,
  };
  const pineLeafMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: pineMap,
      alphaTest: 0.36,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    pineOpts,
  );
  const pineDepthMat = wind.applyWindShader(
    new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: pineMap,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
    }),
    pineOpts,
  );

  const palmOpts: FoliageWindOptions = {
    mode: 'palm',
    refHeight: 10.4,
    swayAmp: 0.44,
    flutterAmp: 0.22,
    crushFactor: 0,
    wakeFactor: 0.56,
  };
  const palmFrondMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: palmFrondMap,
      alphaTest: 0.35,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    palmOpts,
  );
  const palmFrondDepthMat = wind.applyWindShader(
    new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: palmFrondMap,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    }),
    palmOpts,
  );

  const shrubOpts: FoliageWindOptions = {
    mode: 'bush',
    refHeight: 0.95,
    swayAmp: 0.11,
    flutterAmp: 0.075,
    crushFactor: 0.85,
    wakeFactor: 0.52,
  };
  const shrubMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: shrubMap,
      alphaTest: 0.36,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    shrubOpts,
  );
  const shrubDepthMat = wind.applyWindShader(
    new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: shrubMap,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
    }),
    shrubOpts,
  );

  // Trunk materials share the exact same low-frequency sway curve as their crowns so limbs never detach
  const cypressBarkMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: barkMap,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    }),
    {
      mode: 'trunk',
      refHeight: cypressOpts.refHeight,
      swayAmp: cypressOpts.swayAmp,
      flutterAmp: 0,
      crushFactor: 0,
      wakeFactor: cypressOpts.wakeFactor,
    },
  );

  const pineBarkMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: barkMap,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    }),
    {
      mode: 'trunk',
      refHeight: pineOpts.refHeight,
      swayAmp: pineOpts.swayAmp,
      flutterAmp: 0,
      crushFactor: 0,
      wakeFactor: pineOpts.wakeFactor,
    },
  );

  const palmBarkMat = wind.applyWindShader(
    new THREE.MeshStandardMaterial({
      map: palmBarkMap,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    }),
    {
      mode: 'trunk',
      refHeight: palmOpts.refHeight,
      swayAmp: palmOpts.swayAmp,
      flutterAmp: 0,
      crushFactor: 0,
      wakeFactor: palmOpts.wakeFactor,
    },
  );

  // =========================================================================
  // 1. REALISTIC MULTI-PLANE ARCHED GRASS TUFT
  // =========================================================================
  const createGrassTuftGeometry = (): THREE.BufferGeometry => {
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const bend: number[] = [];
    const flutter: number[] = [];
    const phase: number[] = [];
    const indices: number[] = [];

    // 5 intersecting arched planes radiating smoothly in 360°
    const planes = 5;
    for (let pIdx = 0; pIdx < planes; pIdx++) {
      const ang = (pIdx / planes) * Math.PI + (pIdx % 2) * 0.22;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const px = -dz;
      const pz = dx;
      const offsetR = (pIdx % 2 === 0 ? 1 : -1) * 0.08;
      const center = new THREE.Vector3(px * offsetR, 0, pz * offsetR);
      const right = new THREE.Vector3(dx, 0, dz);
      const up = new THREE.Vector3(px * 0.16, 1, pz * 0.16).normalize();
      const arch = new THREE.Vector3(px * 0.22, -0.05, pz * 0.22);

      addFoliageCard(
        pos,
        norm,
        uv,
        col,
        bend,
        flutter,
        phase,
        indices,
        center,
        right,
        up,
        0.54,
        0.72,
        arch,
        0.0,
        1.0,
        0.0,
        1.0,
        pIdx * 1.37,
        0.54,
        1.04,
      );
    }

    return finalizeFoliageGeometry(pos, norm, uv, col, bend, flutter, phase, indices, false);
  };

  // =========================================================================
  // 2. REALISTIC TUSCAN / MEDITERRANEAN CYPRESS (BARK TRUNK + FEATHERED CROWN)
  // =========================================================================
  const createCypressGeometries = () => {
    const tPos: number[] = [];
    const tNorm: number[] = [];
    const tUv: number[] = [];
    const tCol: number[] = [];
    const tBend: number[] = [];
    const tFlut: number[] = [];
    const tPhase: number[] = [];
    const tIdx: number[] = [];

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.06, 3.2, -0.04),
      new THREE.Vector3(-0.04, 6.8, 0.05),
      new THREE.Vector3(0.02, 10.6, 0),
    ]);
    appendTubeSegment(
      tPos,
      tNorm,
      tUv,
      tCol,
      tBend,
      tFlut,
      tPhase,
      tIdx,
      trunkCurve,
      7,
      8,
      0.27,
      0.06,
      11.8,
      0.7,
      0.92,
    );

    const trunkGeo = finalizeFoliageGeometry(
      tPos,
      tNorm,
      tUv,
      tCol,
      tBend,
      tFlut,
      tPhase,
      tIdx,
      false,
    );

    // Feathered spiraling foliage tiers replacing the bare ConeGeometry
    const cPos: number[] = [];
    const cNorm: number[] = [];
    const cUv: number[] = [];
    const cCol: number[] = [];
    const cBend: number[] = [];
    const cFlut: number[] = [];
    const cPhase: number[] = [];
    const cIdx: number[] = [];

    const rand = createSeededRandom(31901);
    const tiers = [
      { y: 1.75, r: 0.56, w: 0.92, h: 2.35, cards: 4 },
      { y: 3.15, r: 0.72, w: 1.15, h: 2.65, cards: 5 },
      { y: 4.85, r: 0.78, w: 1.18, h: 2.75, cards: 5 },
      { y: 6.6, r: 0.68, w: 1.04, h: 2.6, cards: 5 },
      { y: 8.3, r: 0.52, w: 0.85, h: 2.35, cards: 4 },
      { y: 9.85, r: 0.34, w: 0.64, h: 2.05, cards: 4 },
      { y: 11.1, r: 0.14, w: 0.45, h: 1.65, cards: 3 },
    ];

    let cardId = 0;
    for (const tier of tiers) {
      for (let i = 0; i < tier.cards; i++) {
        const a = (i / tier.cards) * Math.PI * 2 + tier.y * 0.65 + (rand() - 0.5) * 0.25;
        const cA = Math.cos(a);
        const sA = Math.sin(a);
        const center = new THREE.Vector3(cA * tier.r * 0.45, tier.y, sA * tier.r * 0.45);
        const right = new THREE.Vector3(-sA, 0, cA);
        const up = new THREE.Vector3(cA * 0.24, 1, sA * 0.24).normalize();
        const arch = new THREE.Vector3(cA * (tier.r * 0.55), 0.15, sA * (tier.r * 0.55));
        const bLow = Math.pow(tier.y / 11.8, 2);
        const bHigh = Math.pow(Math.min(1.1, (tier.y + tier.h) / 11.8), 2);

        addFoliageCard(
          cPos,
          cNorm,
          cUv,
          cCol,
          cBend,
          cFlut,
          cPhase,
          cIdx,
          center,
          right,
          up,
          tier.w,
          tier.h,
          arch,
          bLow,
          bHigh,
          0.32,
          0.88,
          cardId * 1.13,
          0.62,
          1.02,
        );
        cardId++;
      }
    }

    const crownGeo = finalizeFoliageGeometry(
      cPos,
      cNorm,
      cUv,
      cCol,
      cBend,
      cFlut,
      cPhase,
      cIdx,
      false,
    );
    return { trunkGeo, crownGeo };
  };

  // =========================================================================
  // 3. REALISTIC MEDITERRANEAN UMBRELLA PINE (FORKED LIMBS + BOUGH CANOPY)
  // =========================================================================
  const createPineGeometries = () => {
    const tPos: number[] = [];
    const tNorm: number[] = [];
    const tUv: number[] = [];
    const tCol: number[] = [];
    const tBend: number[] = [];
    const tFlut: number[] = [];
    const tPhase: number[] = [];
    const tIdx: number[] = [];

    const mainTrunk = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.18, 2.2, 0.08),
      new THREE.Vector3(-0.08, 4.4, -0.06),
      new THREE.Vector3(0.05, 6.1, 0.04),
    ]);
    appendTubeSegment(
      tPos,
      tNorm,
      tUv,
      tCol,
      tBend,
      tFlut,
      tPhase,
      tIdx,
      mainTrunk,
      7,
      9,
      0.38,
      0.19,
      8.6,
      0.7,
      0.95,
    );

    // 5 gnarled spreading upper pine limbs
    const limbCount = 5;
    for (let l = 0; l < limbCount; l++) {
      const ang = (l / limbCount) * Math.PI * 2 + 0.35;
      const cA = Math.cos(ang);
      const sA = Math.sin(ang);
      const limbCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.02, 5.25 + (l % 2) * 0.45, 0.02),
        new THREE.Vector3(cA * 1.15, 6.25, sA * 1.15),
        new THREE.Vector3(cA * 2.25, 6.95 + (l % 2) * 0.28, sA * 2.25),
      ]);
      appendTubeSegment(
        tPos,
        tNorm,
        tUv,
        tCol,
        tBend,
        tFlut,
        tPhase,
        tIdx,
        limbCurve,
        4,
        6,
        0.15,
        0.05,
        8.6,
        0.74,
        0.92,
      );
    }

    const trunkGeo = finalizeFoliageGeometry(
      tPos,
      tNorm,
      tUv,
      tCol,
      tBend,
      tFlut,
      tPhase,
      tIdx,
      false,
    );

    // Wide umbrella canopy built from radiating crossed pine bough cards (replaces DodecahedronGeometry!)
    const cPos: number[] = [];
    const cNorm: number[] = [];
    const cUv: number[] = [];
    const cCol: number[] = [];
    const cBend: number[] = [];
    const cFlut: number[] = [];
    const cPhase: number[] = [];
    const cIdx: number[] = [];

    const rand = createSeededRandom(44711);
    const clusters = [
      // Outer spreading umbrella ring (10 bough clumps x 2 crossed cards each)
      ...Array.from({ length: 10 }, (_, idx) => {
        const a = (idx / 10) * Math.PI * 2 + (rand() - 0.5) * 0.18;
        const r = 2.25 + rand() * 0.65;
        return {
          x: Math.cos(a) * r,
          y: 6.55 + rand() * 0.55,
          z: Math.sin(a) * r,
          w: 1.55 + rand() * 0.35,
          h: 1.85 + rand() * 0.35,
          tiltOut: 0.48,
        };
      }),
      // Mid crown ring (6 clumps)
      ...Array.from({ length: 6 }, (_, idx) => {
        const a = (idx / 6) * Math.PI * 2 + 0.4;
        const r = 1.2 + rand() * 0.4;
        return {
          x: Math.cos(a) * r,
          y: 7.25 + rand() * 0.45,
          z: Math.sin(a) * r,
          w: 1.6 + rand() * 0.3,
          h: 1.9 + rand() * 0.3,
          tiltOut: 0.25,
        };
      }),
      // Crown apex tufts (3 clumps)
      { x: 0, y: 7.75, z: 0, w: 1.75, h: 1.85, tiltOut: 0.08 },
      { x: 0.55, y: 7.55, z: -0.45, w: 1.45, h: 1.65, tiltOut: 0.14 },
      { x: -0.5, y: 7.62, z: 0.48, w: 1.45, h: 1.65, tiltOut: 0.14 },
    ];

    let cardId = 0;
    for (const cl of clusters) {
      const radialLen = Math.hypot(cl.x, cl.z) || 1;
      const rx = cl.x / radialLen;
      const rz = cl.z / radialLen;
      const baseAngle = Math.atan2(rz, rx);

      // 2 crossed vertical/tilted cards per bough cluster so it reads full 3D from any angle + top-down
      for (let cross = 0; cross < 2; cross++) {
        const ang = baseAngle + cross * (Math.PI * 0.48);
        const cA = Math.cos(ang);
        const sA = Math.sin(ang);
        const center = new THREE.Vector3(cl.x, cl.y - 0.35, cl.z);
        const right = new THREE.Vector3(-sA, 0, cA);
        const up = new THREE.Vector3(rx * cl.tiltOut, 1, rz * cl.tiltOut).normalize();
        const arch = new THREE.Vector3(rx * 0.55, -0.25, rz * 0.55);
        const bLow = Math.pow(Math.max(0, (cl.y - 0.4) / 8.6), 2);
        const bHigh = Math.pow(Math.min(1.15, (cl.y + cl.h * 0.7) / 8.6), 2);

        addFoliageCard(
          cPos,
          cNorm,
          cUv,
          cCol,
          cBend,
          cFlut,
          cPhase,
          cIdx,
          center,
          right,
          up,
          cl.w,
          cl.h,
          arch,
          bLow,
          bHigh,
          0.35,
          0.95,
          cardId * 1.41,
          0.6,
          1.05,
        );
        cardId++;
      }

      // 1 flattened horizontal crown cap card for lush top-down & elevated road silhouettes
      const flatCenter = new THREE.Vector3(cl.x - rx * 0.45, cl.y + 0.52, cl.z - rz * 0.45);
      const flatRight = new THREE.Vector3(-rz, 0.08, rx).normalize();
      const flatUp = new THREE.Vector3(rx, 0.36, rz).normalize();
      const bCap = Math.pow(Math.min(1.15, (cl.y + 0.55) / 8.6), 2);
      addFoliageCard(
        cPos,
        cNorm,
        cUv,
        cCol,
        cBend,
        cFlut,
        cPhase,
        cIdx,
        flatCenter,
        flatRight,
        flatUp,
        cl.w * 0.92,
        cl.w * 1.55,
        new THREE.Vector3(0, -0.32, 0),
        bCap,
        bCap + 0.06,
        0.45,
        0.95,
        cardId * 1.41,
        0.74,
        1.06,
      );
      cardId++;
    }

    const crownGeo = finalizeFoliageGeometry(
      cPos,
      cNorm,
      cUv,
      cCol,
      cBend,
      cFlut,
      cPhase,
      cIdx,
      false,
    );
    return { trunkGeo, crownGeo };
  };

  // =========================================================================
  // 4. REALISTIC MEDITERRANEAN & DATE PALM (RINGED TRUNK + PINNATE FRONDS)
  // =========================================================================
  const createPalmGeometries = (opts: PalmGeometryOptions) => {
    const {
      height,
      leanX,
      leanZ,
      baseRadius,
      topRadius,
      frondCount,
      frondLength,
      hasCollar = true,
    } = opts;

    const tPos: number[] = [];
    const tNorm: number[] = [];
    const tUv: number[] = [];
    const tCol: number[] = [];
    const tBend: number[] = [];
    const tFlut: number[] = [];
    const tPhase: number[] = [];
    const tIdx: number[] = [];

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(leanX * 0.24, height * 0.33, leanZ * 0.24),
      new THREE.Vector3(leanX * 0.62, height * 0.67, leanZ * 0.62),
      new THREE.Vector3(leanX, height, leanZ),
    ]);
    appendTubeSegment(
      tPos,
      tNorm,
      tUv,
      tCol,
      tBend,
      tFlut,
      tPhase,
      tIdx,
      trunkCurve,
      14,
      12,
      baseRadius,
      topRadius,
      height,
      0.76,
      0.98,
    );

    if (hasCollar) {
      const collarCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(leanX * 0.96, height - 0.35, leanZ * 0.96),
        new THREE.Vector3(leanX, height + 0.35, leanZ),
      ]);
      appendTubeSegment(
        tPos,
        tNorm,
        tUv,
        tCol,
        tBend,
        tFlut,
        tPhase,
        tIdx,
        collarCurve,
        3,
        12,
        topRadius * 1.15,
        topRadius * 1.48,
        height,
        0.58,
        0.72,
      );
    }

    const trunkGeo = finalizeFoliageGeometry(
      tPos,
      tNorm,
      tUv,
      tCol,
      tBend,
      tFlut,
      tPhase,
      tIdx,
      false,
    );

    // Build feathered 3D V-folded pinnate fronds with UV coordinates for palmFrondMap
    const cPos: number[] = [];
    const cNorm: number[] = [];
    const cUv: number[] = [];
    const cCol: number[] = [];
    const cBend: number[] = [];
    const cFlut: number[] = [];
    const cPhase: number[] = [];
    const cIdx: number[] = [];

    const crownOrigin = new THREE.Vector3(leanX, height + 0.16, leanZ);
    const lowerCount = Math.ceil(frondCount * 0.6);
    const upperCount = frondCount - lowerCount;

    const pushPinnateFrond = (
      angle: number,
      len: number,
      lift: number,
      droop: number,
      halfWidth: number,
      phaseVal: number,
      aoBase: number,
    ) => {
      const segs = 7;
      const baseV = cPos.length / 3;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const perpX = -sinA;
      const perpZ = cosA;

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const r = t * len;
        const y = crownOrigin.y + Math.sin(t * Math.PI * 0.82) * lift - t * t * droop;
        const cx = crownOrigin.x + cosA * r;
        const cz = crownOrigin.z + sinA * r;
        // Full width sheet so feathered leaflet silhouettes sit nicely across u: [0..1]
        const hw = (0.34 + Math.sin(t * Math.PI * 0.92) * 0.66) * halfWidth;
        const vDip = hw * 0.28;
        const shade = THREE.MathUtils.lerp(aoBase, 1.05, t);
        const fFlut = t * t;

        // Left leaflet tip (u=0), center spine (u=0.5), right leaflet tip (u=1)
        cPos.push(
          cx - perpX * hw,
          y - vDip,
          cz - perpZ * hw,
          cx,
          y + 0.04,
          cz,
          cx + perpX * hw,
          y - vDip,
          cz + perpZ * hw,
        );
        cNorm.push(
          -perpX * 0.22,
          0.97,
          -perpZ * 0.22,
          0,
          1,
          0,
          perpX * 0.22,
          0.97,
          perpZ * 0.22,
        );
        cUv.push(0, t, 0.5, t, 1, t);
        cCol.push(shade, shade, shade, shade * 0.94, shade * 0.94, shade * 0.94, shade, shade, shade);
        // Base of frond matches trunk top (1.0), tip gets extra bend + flutter
        const bVal = 1.0 + t * 0.18;
        cBend.push(bVal, bVal, bVal);
        cFlut.push(fFlut, fFlut * 0.72, fFlut);
        cPhase.push(phaseVal, phaseVal, phaseVal);

        if (s < segs) {
          const b = baseV + s * 3;
          const nx = b + 3;
          cIdx.push(
            b,
            b + 1,
            nx,
            b + 1,
            nx + 1,
            nx,
            b + 1,
            b + 2,
            nx + 1,
            b + 2,
            nx + 2,
            nx + 1,
          );
        }
      }
    };

    for (let f = 0; f < lowerCount; f++) {
      const angle = (f / lowerCount) * Math.PI * 2 + 0.14;
      pushPinnateFrond(
        angle,
        frondLength,
        1.45,
        2.15,
        frondLength * 0.34,
        f * 1.15,
        0.74,
      );
    }
    for (let f = 0; f < upperCount; f++) {
      const angle = (f / upperCount) * Math.PI * 2 + 0.52;
      pushPinnateFrond(
        angle,
        frondLength * 0.78,
        2.25,
        0.82,
        frondLength * 0.29,
        (lowerCount + f) * 1.15,
        0.84,
      );
    }

    const crownGeo = finalizeFoliageGeometry(
      cPos,
      cNorm,
      cUv,
      cCol,
      cBend,
      cFlut,
      cPhase,
      cIdx,
      true,
    );
    return { trunkGeo, crownGeo };
  };

  // =========================================================================
  // 5. REALISTIC MEDITERRANEAN COASTAL & MAQUIS SHRUB (REPLACES SPHERES!)
  // =========================================================================
  const createShrubGeometry = (): THREE.BufferGeometry => {
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const bend: number[] = [];
    const flutter: number[] = [];
    const phase: number[] = [];
    const indices: number[] = [];

    const cards = 9;
    for (let i = 0; i < cards; i++) {
      const a = (i / cards) * Math.PI * 2;
      const cA = Math.cos(a);
      const sA = Math.sin(a);
      const rOff = i % 2 === 0 ? 0.14 : 0.32;
      const center = new THREE.Vector3(cA * rOff, 0, sA * rOff);
      const right = new THREE.Vector3(-sA, 0, cA);
      const up = new THREE.Vector3(cA * 0.35, 1, sA * 0.35).normalize();
      const arch = new THREE.Vector3(cA * 0.34, -0.08, sA * 0.34);

      addFoliageCard(
        pos,
        norm,
        uv,
        col,
        bend,
        flutter,
        phase,
        indices,
        center,
        right,
        up,
        0.72 + (i % 3) * 0.12,
        0.92 + (i % 2) * 0.16,
        arch,
        0.0,
        1.0,
        0.0,
        1.0,
        i * 0.92,
        0.64,
        1.02,
      );
    }

    return finalizeFoliageGeometry(pos, norm, uv, col, bend, flutter, phase, indices, false);
  };

  return {
    wind,
    textures: {
      grassTuftMap,
      cypressMap,
      pineMap,
      palmFrondMap,
      shrubMap,
      barkMap,
      palmBarkMap,
    },
    materials: {
      grassMat,
      grassDepthMat,
      cypressLeafMat,
      cypressDepthMat,
      pineLeafMat,
      pineDepthMat,
      palmFrondMat,
      palmFrondDepthMat,
      shrubMat,
      shrubDepthMat,
      cypressBarkMat,
      pineBarkMat,
      palmBarkMat,
    },
    createGrassTuftGeometry,
    createCypressGeometries,
    createPineGeometries,
    createPalmGeometries,
    createShrubGeometry,
    dispose: () => {
      grassTuftMap.dispose();
      cypressMap.dispose();
      pineMap.dispose();
      palmFrondMap.dispose();
      shrubMap.dispose();
      barkMap.dispose();
      palmBarkMap.dispose();

      grassMat.dispose();
      grassDepthMat.dispose();
      cypressLeafMat.dispose();
      cypressDepthMat.dispose();
      pineLeafMat.dispose();
      pineDepthMat.dispose();
      palmFrondMat.dispose();
      palmFrondDepthMat.dispose();
      shrubMat.dispose();
      shrubDepthMat.dispose();
      cypressBarkMat.dispose();
      pineBarkMat.dispose();
      palmBarkMat.dispose();
    },
  };
}
