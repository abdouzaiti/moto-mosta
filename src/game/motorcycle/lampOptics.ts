import * as THREE from 'three';
import type { HeadlightMode } from '../../config/types';

export type LampProfileId =
  | 'bmw_m1000rr'
  | 'kawasaki_z1000'
  | 'yamaha_tmax_530'
  | 'keeway_klight_202'
  | 'superbike'
  | 'naked'
  | 'adventure'
  | 'cafe_racer';

export interface LampEmitterAnchor {
  /** Exact measured center of the real GLB lamp lens in chassisGroup local space (+Z forward) */
  x: number;
  y: number;
  z: number;
  /** Soft additive lens halo width / height (meters) */
  haloW: number;
  haloH: number;
  /** Volumetric cone base radius at normalized length 1 */
  beamRadius: number;
  /** Optional slight outward/inward yaw (radians) */
  yaw?: number;
  /** Whether this emitter is active on Low Beam (true) or High Beam only (false) */
  lowActive?: boolean;
  /** Whether this emitter boosts sharply on High Beam */
  highActive?: boolean;
}

export interface LampSpec {
  label: string;
  lowColor: number;
  highColor: number;
  haloColor: number;
  highHaloColor: number;
  beamColor: number;
  /** Low beam main SpotLight settings (calibrated for pitch-dark real-life night) */
  lowIntensity: number;
  lowDistance: number;
  lowAngle: number;
  lowPenumbra: number;
  lowTargetY: number;
  lowTargetZ: number;
  /** High beam main SpotLight settings */
  highIntensity: number;
  highDistance: number;
  highAngle: number;
  highPenumbra: number;
  highTargetY: number;
  highTargetZ: number;
  /** Near-field asphalt fill SpotLight */
  fillIntensityLow: number;
  fillIntensityHigh: number;
  fillDistance: number;
  fillAngle: number;
  /** Volumetric beam cone length & spread scale */
  coneLengthLow: number;
  coneLengthHigh: number;
  coneSpreadLow: number;
  coneSpreadHigh: number;
  coneOpacityNightLow: number;
  coneOpacityNightHigh: number;
  /** Exact real GLB lamp lens emitter positions (ZERO fake added lamp housings) */
  emitters: LampEmitterAnchor[];
}

export const LAMP_SPECS: Record<LampProfileId, LampSpec> = {
  // BMW M 1000 RR (m1000rr.glb) — measured twin recessed lenses flanking central ram-air duct
  bmw_m1000rr: {
    label: '6000K Asymmetric Twin LED',
    lowColor: 0xe6f2ff,
    highColor: 0xf2f8ff,
    haloColor: 0xaad4ff,
    highHaloColor: 0xdceeff,
    beamColor: 0xdbeeff,
    lowIntensity: 135,
    lowDistance: 88,
    lowAngle: 0.48,
    lowPenumbra: 0.46,
    lowTargetY: 0.08,
    lowTargetZ: 24,
    highIntensity: 290,
    highDistance: 160,
    highAngle: 0.42,
    highPenumbra: 0.36,
    highTargetY: 0.85,
    highTargetZ: 46,
    fillIntensityLow: 38,
    fillIntensityHigh: 52,
    fillDistance: 24,
    fillAngle: 0.86,
    coneLengthLow: 16,
    coneLengthHigh: 29,
    coneSpreadLow: 0.90,
    coneSpreadHigh: 1.04,
    coneOpacityNightLow: 0.13,
    coneOpacityNightHigh: 0.21,
    emitters: [
      { x: 0.118, y: 0.805, z: 0.795, haloW: 0.28, haloH: 0.18, beamRadius: 1.9, yaw: -0.02, lowActive: true, highActive: true },
      { x: -0.118, y: 0.805, z: 0.795, haloW: 0.28, haloH: 0.18, beamRadius: 1.9, yaw: 0.02, lowActive: true, highActive: true },
    ],
  },
  // Kawasaki Z1000 (z1000.glb) — measured real `vidrio` twin-eye mesh after pitchFix (y=0.793, zMax=0.741, x=±0.067)
  kawasaki_z1000: {
    label: '6200K Sugomi Quad-LED',
    lowColor: 0xd6ecff,
    highColor: 0xe8f5ff,
    haloColor: 0x86cbff,
    highHaloColor: 0xcbe8ff,
    beamColor: 0xcfe8ff,
    lowIntensity: 126,
    lowDistance: 80,
    lowAngle: 0.54,
    lowPenumbra: 0.48,
    lowTargetY: 0.05,
    lowTargetZ: 22,
    highIntensity: 255,
    highDistance: 145,
    highAngle: 0.50,
    highPenumbra: 0.40,
    highTargetY: 0.72,
    highTargetZ: 40,
    fillIntensityLow: 42,
    fillIntensityHigh: 56,
    fillDistance: 26,
    fillAngle: 0.92,
    coneLengthLow: 14.5,
    coneLengthHigh: 26,
    coneSpreadLow: 1.02,
    coneSpreadHigh: 1.15,
    coneOpacityNightLow: 0.14,
    coneOpacityNightHigh: 0.22,
    emitters: [
      { x: 0.068, y: 0.793, z: 0.744, haloW: 0.24, haloH: 0.14, beamRadius: 2.0, yaw: -0.03, lowActive: true, highActive: true },
      { x: -0.068, y: 0.793, z: 0.744, haloW: 0.24, haloH: 0.14, beamRadius: 2.0, yaw: 0.03, lowActive: true, highActive: true },
    ],
  },
  // Yamaha TMAX 530 (tmax.glb) — measured real `glass.001` & `right_front_light` (y=0.808, z=0.902, x=±0.098)
  yamaha_tmax_530: {
    label: '5800K Twin Projector LED',
    lowColor: 0xedf4ff,
    highColor: 0xf7faff,
    haloColor: 0xbcd8ff,
    highHaloColor: 0xdbeafe,
    beamColor: 0xe4f0ff,
    lowIntensity: 122,
    lowDistance: 76,
    lowAngle: 0.62,
    lowPenumbra: 0.58,
    lowTargetY: 0.04,
    lowTargetZ: 21,
    highIntensity: 235,
    highDistance: 135,
    highAngle: 0.66,
    highPenumbra: 0.46,
    highTargetY: 0.68,
    highTargetZ: 36,
    fillIntensityLow: 44,
    fillIntensityHigh: 58,
    fillDistance: 28,
    fillAngle: 0.98,
    coneLengthLow: 14,
    coneLengthHigh: 25,
    coneSpreadLow: 1.16,
    coneSpreadHigh: 1.30,
    coneOpacityNightLow: 0.12,
    coneOpacityNightHigh: 0.19,
    emitters: [
      { x: 0.098, y: 0.808, z: 0.905, haloW: 0.30, haloH: 0.20, beamRadius: 2.2, yaw: -0.04, lowActive: true, highActive: true },
      { x: -0.098, y: 0.808, z: 0.905, haloW: 0.30, haloH: 0.20, beamRadius: 2.2, yaw: 0.04, lowActive: true, highActive: true },
    ],
  },
  // Keeway K-Light 202 (klight.glb) — measured real single round headlight lens (x=0.002, y=0.972, z=0.648)
  keeway_klight_202: {
    label: '3200K Classic Round Halogen',
    lowColor: 0xffc670,
    highColor: 0xffd996,
    haloColor: 0xffb347,
    highHaloColor: 0xffd888,
    beamColor: 0xffc978,
    lowIntensity: 94,
    lowDistance: 62,
    lowAngle: 0.64,
    lowPenumbra: 0.72,
    lowTargetY: 0.02,
    lowTargetZ: 18,
    highIntensity: 175,
    highDistance: 102,
    highAngle: 0.62,
    highPenumbra: 0.62,
    highTargetY: 0.55,
    highTargetZ: 30,
    fillIntensityLow: 38,
    fillIntensityHigh: 50,
    fillDistance: 24,
    fillAngle: 1.02,
    coneLengthLow: 12,
    coneLengthHigh: 21,
    coneSpreadLow: 1.24,
    coneSpreadHigh: 1.38,
    coneOpacityNightLow: 0.14,
    coneOpacityNightHigh: 0.22,
    emitters: [
      { x: 0.002, y: 0.972, z: 0.662, haloW: 0.44, haloH: 0.44, beamRadius: 2.5, yaw: 0, lowActive: true, highActive: true },
    ],
  },
  // Procedural fallback bikes (already have their own headlamp geometry inside MotorcycleBuilder.ts)
  superbike: {
    label: '6100K Twin Razor LED',
    lowColor: 0xe6f2ff,
    highColor: 0xf4f9ff,
    haloColor: 0x9ecaff,
    highHaloColor: 0xdceeff,
    beamColor: 0xdceeff,
    lowIntensity: 120,
    lowDistance: 80,
    lowAngle: 0.49,
    lowPenumbra: 0.48,
    lowTargetY: 0.08,
    lowTargetZ: 23,
    highIntensity: 250,
    highDistance: 146,
    highAngle: 0.44,
    highPenumbra: 0.38,
    highTargetY: 0.78,
    highTargetZ: 42,
    fillIntensityLow: 36,
    fillIntensityHigh: 50,
    fillDistance: 24,
    fillAngle: 0.88,
    coneLengthLow: 15,
    coneLengthHigh: 27,
    coneSpreadLow: 0.95,
    coneSpreadHigh: 1.08,
    coneOpacityNightLow: 0.13,
    coneOpacityNightHigh: 0.21,
    emitters: [
      { x: 0.085, y: 0.92, z: 0.82, haloW: 0.26, haloH: 0.16, beamRadius: 1.95, yaw: -0.02, lowActive: true, highActive: true },
      { x: -0.085, y: 0.92, z: 0.82, haloW: 0.26, haloH: 0.16, beamRadius: 1.95, yaw: 0.02, lowActive: true, highActive: true },
    ],
  },
  naked: {
    label: '6000K Stacked Street LED',
    lowColor: 0xdceeff,
    highColor: 0xeef7ff,
    haloColor: 0x8fc8ff,
    highHaloColor: 0xd6eaff,
    beamColor: 0xd6eaff,
    lowIntensity: 112,
    lowDistance: 74,
    lowAngle: 0.56,
    lowPenumbra: 0.52,
    lowTargetY: 0.06,
    lowTargetZ: 21,
    highIntensity: 220,
    highDistance: 132,
    highAngle: 0.52,
    highPenumbra: 0.42,
    highTargetY: 0.68,
    highTargetZ: 37,
    fillIntensityLow: 38,
    fillIntensityHigh: 50,
    fillDistance: 24,
    fillAngle: 0.92,
    coneLengthLow: 13.5,
    coneLengthHigh: 24,
    coneSpreadLow: 1.06,
    coneSpreadHigh: 1.18,
    coneOpacityNightLow: 0.13,
    coneOpacityNightHigh: 0.21,
    emitters: [
      { x: 0.085, y: 0.91, z: 0.80, haloW: 0.26, haloH: 0.16, beamRadius: 2.0, yaw: -0.03, lowActive: true, highActive: true },
      { x: -0.085, y: 0.91, z: 0.80, haloW: 0.26, haloH: 0.16, beamRadius: 2.0, yaw: 0.03, lowActive: true, highActive: true },
    ],
  },
  adventure: {
    label: '5600K Touring Dual LED',
    lowColor: 0xf0f6ff,
    highColor: 0xfaffff,
    haloColor: 0xc8e0ff,
    highHaloColor: 0xeef6ff,
    beamColor: 0xe8f2ff,
    lowIntensity: 128,
    lowDistance: 84,
    lowAngle: 0.64,
    lowPenumbra: 0.56,
    lowTargetY: 0.05,
    lowTargetZ: 23,
    highIntensity: 260,
    highDistance: 148,
    highAngle: 0.68,
    highPenumbra: 0.44,
    highTargetY: 0.72,
    highTargetZ: 40,
    fillIntensityLow: 48,
    fillIntensityHigh: 64,
    fillDistance: 28,
    fillAngle: 1.02,
    coneLengthLow: 15,
    coneLengthHigh: 26,
    coneSpreadLow: 1.22,
    coneSpreadHigh: 1.36,
    coneOpacityNightLow: 0.13,
    coneOpacityNightHigh: 0.21,
    emitters: [
      { x: 0.085, y: 0.92, z: 0.85, haloW: 0.28, haloH: 0.18, beamRadius: 2.2, yaw: -0.02, lowActive: true, highActive: true },
      { x: -0.085, y: 0.92, z: 0.85, haloW: 0.28, haloH: 0.18, beamRadius: 2.2, yaw: 0.02, lowActive: true, highActive: true },
    ],
  },
  cafe_racer: {
    label: '3200K Vintage Round Halogen',
    lowColor: 0xffcc7a,
    highColor: 0xffdf9e,
    haloColor: 0xffb854,
    highHaloColor: 0xffe09c,
    beamColor: 0xffd088,
    lowIntensity: 88,
    lowDistance: 58,
    lowAngle: 0.62,
    lowPenumbra: 0.72,
    lowTargetY: 0.02,
    lowTargetZ: 17,
    highIntensity: 162,
    highDistance: 96,
    highAngle: 0.60,
    highPenumbra: 0.62,
    highTargetY: 0.52,
    highTargetZ: 28,
    fillIntensityLow: 36,
    fillIntensityHigh: 46,
    fillDistance: 22,
    fillAngle: 1.0,
    coneLengthLow: 11.5,
    coneLengthHigh: 20,
    coneSpreadLow: 1.22,
    coneSpreadHigh: 1.34,
    coneOpacityNightLow: 0.13,
    coneOpacityNightHigh: 0.21,
    emitters: [
      { x: 0, y: 0.90, z: 0.76, haloW: 0.42, haloH: 0.42, beamRadius: 2.45, yaw: 0, lowActive: true, highActive: true },
    ],
  },
};

export function createRadialHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.16, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.42, 'rgba(255, 255, 255, 0.28)');
  g.addColorStop(0.76, 'rgba(255, 255, 255, 0.06)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an axially fading volumetric beam-cone alpha texture so headlight cones
 * start crisp right at the real GLB glass lens and dissolve softly into night air.
 */
export function createBeamGradientTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  g.addColorStop(0.04, 'rgba(255, 255, 255, 0.90)');
  g.addColorStop(0.20, 'rgba(255, 255, 255, 0.54)');
  g.addColorStop(0.54, 'rgba(255, 255, 255, 0.19)');
  g.addColorStop(0.84, 'rgba(255, 255, 255, 0.05)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface MotorcycleLampRig {
  spec: LampSpec;
  group: THREE.Group;
  mainSpot: THREE.SpotLight;
  mainTarget: THREE.Object3D;
  fillSpot: THREE.SpotLight;
  fillTarget: THREE.Object3D;
  noseGlowLight: THREE.PointLight;
  primaryBeamMesh: THREE.Mesh;
  beamMeshes: THREE.Mesh[];
  beamMats: THREE.MeshBasicMaterial[];
  haloMats: THREE.MeshBasicMaterial[];
  highHaloMats: THREE.MeshBasicMaterial[];
  /** Update all light intensities, colors, beam cones & flush halos with zero GC allocs */
  update: (mode: HeadlightMode, nightFactor: number, isInTunnel: boolean) => void;
  dispose: () => void;
}

/**
 * Pure lighting-only emitter rig anchored directly onto the REAL lamp lenses inside each GLB.
 * Adds ZERO fake 3D lamp housings, boxes, cylinders, chrome bezels, or eyebrows.
 */
export function buildMotorcycleLampRig(profileId: LampProfileId): MotorcycleLampRig {
  const spec = LAMP_SPECS[profileId];
  const group = new THREE.Group();
  group.name = `LampEmitters_${profileId}`;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    texs.push(t);
    return t;
  };

  const haloTex = trackTex(createRadialHaloTexture());
  const beamTex = trackTex(createBeamGradientTexture());

  // Compute centroid of real GLB emitters for the physical SpotLight origin
  let avgX = 0;
  let avgY = 0;
  let avgZ = 0;
  for (let i = 0; i < spec.emitters.length; i += 1) {
    avgX += spec.emitters[i].x;
    avgY += spec.emitters[i].y;
    avgZ += spec.emitters[i].z;
  }
  const nEmit = Math.max(1, spec.emitters.length);
  avgX /= nEmit;
  avgY /= nEmit;
  avgZ /= nEmit;

  // --- Physical SpotLights anchored directly at the real GLB lamp center ---
  const mainSpot = new THREE.SpotLight(
    spec.lowColor,
    0,
    spec.lowDistance,
    spec.lowAngle,
    spec.lowPenumbra,
    1.22,
  );
  mainSpot.position.set(avgX, avgY, avgZ + 0.03);
  mainSpot.castShadow = false;
  group.add(mainSpot);

  const mainTarget = new THREE.Object3D();
  mainTarget.position.set(avgX, spec.lowTargetY, avgZ + spec.lowTargetZ);
  group.add(mainTarget);
  mainSpot.target = mainTarget;

  // Wide soft near-field spill illuminating asphalt immediately ahead of the front tire & curbs
  const fillSpot = new THREE.SpotLight(
    spec.lowColor,
    0,
    spec.fillDistance,
    spec.fillAngle,
    0.85,
    1.35,
  );
  fillSpot.position.set(avgX, avgY - 0.12, avgZ + 0.05);
  fillSpot.castShadow = false;
  group.add(fillSpot);

  const fillTarget = new THREE.Object3D();
  fillTarget.position.set(avgX, -0.35, avgZ + 7.5);
  group.add(fillTarget);
  fillSpot.target = fillTarget;

  // Subtle close nose bounce so front fender, forks & side curbs catch real lamp spill
  const noseGlowLight = new THREE.PointLight(spec.haloColor, 0, 7.5, 1.8);
  noseGlowLight.position.set(avgX, avgY - 0.05, avgZ + 0.36);
  noseGlowLight.castShadow = false;
  group.add(noseGlowLight);

  const beamMeshes: THREE.Mesh[] = [];
  const beamMats: THREE.MeshBasicMaterial[] = [];
  const haloMats: THREE.MeshBasicMaterial[] = [];
  const highHaloMats: THREE.MeshBasicMaterial[] = [];

  for (let i = 0; i < spec.emitters.length; i += 1) {
    const em = spec.emitters[i];

    // 1. Soft optical lens bloom halo flush right on the real GLB glass surface (invisible when OFF)
    const hMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: haloTex,
        color: spec.haloColor,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const haloMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(em.haloW, em.haloH)), hMat);
    haloMesh.position.set(em.x, em.y, em.z + 0.008);
    group.add(haloMesh);
    haloMats.push(hMat);

    // Tighter, brighter high-beam optical flare directly over the real GLB lamp center
    const hhMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: haloTex,
        color: spec.highHaloColor,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const hHaloMesh = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(em.haloW * 1.45, em.haloH * 1.45)),
      hhMat,
    );
    hHaloMesh.position.set(em.x, em.y, em.z + 0.014);
    group.add(hHaloMesh);
    highHaloMats.push(hhMat);

    // 2. Soft axially fading volumetric light beam cone shooting straight out of the real lens
    const geo = trackGeo(new THREE.ConeGeometry(em.beamRadius, 1, 24, 1, true));
    geo.translate(0, -0.5, 0);
    geo.rotateX(-Math.PI / 2);
    const bMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color: spec.beamColor,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const beamMesh = new THREE.Mesh(geo, bMat);
    beamMesh.position.set(em.x, em.y, em.z + 0.012);
    beamMesh.rotation.set(0.068, em.yaw ?? 0, 0);
    beamMesh.visible = false;
    group.add(beamMesh);
    beamMeshes.push(beamMesh);
    beamMats.push(bMat);
  }

  const primaryBeamMesh = beamMeshes[0];
  let lastModeApplied: HeadlightMode | '' = '';

  const update = (mode: HeadlightMode, nightFactor: number, isInTunnel: boolean) => {
    const darkAmt = Math.max(0, Math.min(1, isInTunnel ? Math.max(nightFactor, 0.92) : nightFactor));
    const isLow = mode === 'low';
    const isHigh = mode === 'high';
    const isOn = isLow || isHigh;

    if (mode !== lastModeApplied) {
      lastModeApplied = mode;
      if (isHigh) {
        mainSpot.color.setHex(spec.highColor);
        mainSpot.distance = spec.highDistance;
        mainSpot.angle = spec.highAngle;
        mainSpot.penumbra = spec.highPenumbra;
        mainTarget.position.set(avgX, spec.highTargetY, avgZ + spec.highTargetZ);
        fillSpot.color.setHex(spec.highColor);
      } else {
        mainSpot.color.setHex(spec.lowColor);
        mainSpot.distance = spec.lowDistance;
        mainSpot.angle = spec.lowAngle;
        mainSpot.penumbra = spec.lowPenumbra;
        mainTarget.position.set(avgX, spec.lowTargetY, avgZ + spec.lowTargetZ);
        fillSpot.color.setHex(spec.lowColor);
      }
    }

    const dayScale = 0.22 + darkAmt * 0.78;
    if (!isOn) {
      mainSpot.intensity = 0;
      fillSpot.intensity = 0;
      noseGlowLight.intensity = 0;
    } else if (isLow) {
      mainSpot.intensity = spec.lowIntensity * dayScale;
      fillSpot.intensity = spec.fillIntensityLow * dayScale;
      noseGlowLight.intensity = 1.6 + darkAmt * 4.8;
    } else {
      mainSpot.intensity = spec.highIntensity * dayScale;
      fillSpot.intensity = spec.fillIntensityHigh * dayScale;
      noseGlowLight.intensity = 2.6 + darkAmt * 7.2;
    }

    const lowHaloOp = isOn ? (isHigh ? 0.42 : 0.30) + darkAmt * (isHigh ? 0.40 : 0.36) : 0.0;
    const highHaloOp = isHigh ? 0.34 + darkAmt * 0.44 : 0.0;

    for (let i = 0; i < haloMats.length; i += 1) {
      haloMats[i].opacity = lowHaloOp;
      highHaloMats[i].opacity = highHaloOp;
    }

    const coneOp = isHigh
      ? spec.coneOpacityNightHigh * (0.14 + darkAmt * 0.86)
      : isLow
        ? spec.coneOpacityNightLow * (0.12 + darkAmt * 0.88)
        : 0;
    const coneLen = isHigh ? spec.coneLengthHigh : spec.coneLengthLow;
    const coneSpread = isHigh ? spec.coneSpreadHigh : spec.coneSpreadLow;
    const pitch = isHigh ? 0.015 : 0.068;

    for (let i = 0; i < beamMeshes.length; i += 1) {
      const bm = beamMeshes[i];
      bm.visible = isOn && coneOp > 0.008;
      if (bm.visible) {
        bm.scale.set(coneSpread, coneSpread * 0.62, coneLen);
        bm.rotation.x = pitch;
        beamMats[i].opacity = coneOp;
      }
    }
  };

  const dispose = () => {
    texs.forEach((t) => t.dispose());
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };

  return {
    spec,
    group,
    mainSpot,
    mainTarget,
    fillSpot,
    fillTarget,
    noseGlowLight,
    primaryBeamMesh,
    beamMeshes,
    beamMats,
    haloMats,
    highHaloMats,
    update,
    dispose,
  };
}
