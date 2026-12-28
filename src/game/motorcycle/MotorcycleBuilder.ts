import * as THREE from 'three';
import type { BikeCustomization, HeadlightMode, MotorcycleSpec } from '../../config/types';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import { buildBmwM1000RR } from './BmwM1000RRBuilder';
import { buildKawasakiZ1000 } from './KawasakiZ1000Builder';
import { buildYamahaTMax530 } from './YamahaTMaxBuilder';
import { applyFinishToClearCoat, cloneGlbScene, loadGlbTemplate, upgradeStandardToPhysical } from './glbLoader';
import { buildMotorcycleLampRig, type LampProfileId } from './lampOptics';

export interface BuiltMotorcycleRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  steeringGroup: THREE.Group;
  frontWheelGroup: THREE.Group;
  rearWheelGroup: THREE.Group;
  swingarmGroup: THREE.Group;
  headlightSpot: THREE.SpotLight;
  headlightTarget: THREE.Object3D;
  headlightBeamMesh: THREE.Mesh;
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  rimMaterials: THREE.MeshStandardMaterial[];
  setMirrorTexture: (texture: THREE.Texture | null) => void;
  setSpeedUnit: (useMetric: boolean) => void;
  updateFromPhysics: (
    state: MotorcyclePhysicsState,
    isNightOrTunnel: boolean,
    headlightMode?: HeadlightMode,
    nightFactor?: number,
  ) => void;
  applyCustomization: (custom: BikeCustomization) => void;
  dispose: () => void;
}

/**
 * Builds a detailed, multi-part composite PBR motorcycle supporting 4 distinct silhouettes
 * (Superbike, Naked Streetfighter, Adventure Tourer, Classic Cafe Racer), live cockpit TFT
 * dashboard texture, reflective mirrors, working suspension/steering/wheel animations,
 * and an optional Blender GLTF/GLB asset mount point.
 */
export function buildMotorcycleRig(
  spec: MotorcycleSpec,
  customization: BikeCustomization,
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
): BuiltMotorcycleRig {
  if (spec.id === 'bmw_m1000rr') {
    return buildBmwM1000RR(spec, customization, textures, isSoftwareGl);
  }
  if (spec.id === 'kawasaki_z1000') {
    return buildKawasakiZ1000(spec, customization, textures, isSoftwareGl);
  }
  if (spec.id === 'yamaha_tmax_530') {
    return buildYamahaTMax530(spec, customization, textures, isSoftwareGl);
  }

  const root = new THREE.Group();
  root.name = `Motorcycle_${spec.id}`;

  // Soft contact shadow plane directly beneath the tires
  const shadowGeo = new THREE.PlaneGeometry(1.35, 2.75);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  // Main leaning/pitching chassis group pivoted at tire contact patch (y=0)
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const geometries: THREE.BufferGeometry[] = [shadowGeo];
  const materials: THREE.Material[] = [shadowMat];
  const paintMaterials: THREE.MeshPhysicalMaterial[] = [];
  const rimMaterials: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Shared Calibrated PBR Materials ---
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(customization.primaryColor),
    }),
  );
  applyFinishToClearCoat(paintMat, customization.finish);
  paintMaterials.push(paintMat);

  const accentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(customization.accentColor),
      map: textures.carbonMap,
      roughness: 0.3,
      metalness: 0.25,
      clearcoat: 0.85,
      clearcoatRoughness: 0.06,
      ior: 1.52,
      envMapIntensity: 1.35,
    }),
  );

  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.category === 'naked' ? 0x2c323d : spec.category === 'cafe_racer' ? 0x222428 : 0x8d95a0,
      metalness: 0.85,
      roughness: 0.26,
    }),
  );

  const engineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      metalness: 0.78,
      roughness: 0.42,
    }),
  );

  const chromeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe8edf5,
      metalness: 0.96,
      roughness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.025,
      envMapIntensity: 1.5,
    }),
  );

  const goldForkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.category === 'cafe_racer' ? 0x22252b : 0xd4a438,
      metalness: 0.9,
      roughness: 0.2,
    }),
  );

  const exhaustMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbda78c,
      metalness: 0.88,
      roughness: 0.24,
    }),
  );

  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x17191d,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(customization.rimColor),
      metalness: 0.88,
      roughness: 0.22,
    }),
  );
  rimMaterials.push(rimMat);

  const seatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.category === 'cafe_racer' ? 0x5c3621 : 0x1b1d22,
      roughness: 0.78,
      metalness: 0.05,
    }),
  );

  const brakeDiscMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2c8d0,
      metalness: 0.92,
      roughness: 0.28,
    }),
  );

  const caliperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcc2b24,
      metalness: 0.6,
      roughness: 0.3,
    }),
  );

  const windscreenMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x101822,
      metalness: 0.1,
      roughness: 0.06,
      transparent: true,
      opacity: isSoftwareGl ? 0.45 : 0.42,
      clearcoat: 1.0,
      depthWrite: false,
    }),
  );

  const mirrorGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e8f5,
      emissive: 0xffffff,
      emissiveIntensity: 0,
      metalness: 0.92,
      roughness: 0.05,
    }),
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x242b36,
      emissive: 0xfff5e0,
      emissiveIntensity: 0,
      metalness: 0.7,
      roughness: 0.12,
    }),
  );

  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x660b0b,
      emissive: 0xff1818,
      emissiveIntensity: 0.7,
      roughness: 0.16,
      metalness: 0.1,
    }),
  );

  // Soft radial light halo texture for Feu de Stop & Clignotants (0 external assets)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d')!;
  const radGlow = gCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  radGlow.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  radGlow.addColorStop(0.32, 'rgba(255, 255, 255, 0.55)');
  radGlow.addColorStop(0.7, 'rgba(255, 255, 255, 0.14)');
  radGlow.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  gCtx.fillStyle = radGlow;
  gCtx.fillRect(0, 0, 128, 128);
  const signalGlowTex = new THREE.CanvasTexture(glowCanvas);
  signalGlowTex.colorSpace = THREE.SRGBColorSpace;

  const brakeHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: signalGlowTex,
      color: 0xff1e1e,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const leftBlinkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c3e06,
      emissive: 0xff9200,
      emissiveIntensity: 0.05,
      roughness: 0.22,
      metalness: 0.12,
    }),
  );

  const rightBlinkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c3e06,
      emissive: 0xff9200,
      emissiveIntensity: 0.05,
      roughness: 0.22,
      metalness: 0.12,
    }),
  );

  const leftBlinkerHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: signalGlowTex,
      color: 0xff9d00,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const rightBlinkerHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: signalGlowTex,
      color: 0xff9d00,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const blinkerHousingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x15181f,
      roughness: 0.55,
      metalness: 0.35,
    }),
  );

  // --- Wheel Builder Helper (Wide Radial Tire + Forged 6-Spoke Rim + Brake Disc) ---
  const wheelRadius = 0.32;
  const createWheel = (tireWidth: number, dualDisc: boolean): THREE.Group => {
    const wg = new THREE.Group();

    // Sculpted torus tire profile
    const tireTube = tireWidth * 0.48;
    const tireMajor = wheelRadius - tireTube * 0.78;
    const tireMesh = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(tireMajor, tireTube, 28, 56)),
      tireMat,
    );
    tireMesh.rotation.y = Math.PI / 2;
    tireMesh.castShadow = true;
    tireMesh.receiveShadow = true;
    wg.add(tireMesh);

    // Outer rim barrel
    const rimRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(wheelRadius - tireTube * 1.15, 0.022, 20, 48)),
      rimMat,
    );
    rimRing.rotation.y = Math.PI / 2;
    wg.add(rimRing);

    // Hub
    const hub = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.058, 0.058, tireWidth * 0.72, 28)),
      rimMat,
    );
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);

    // 6 Forged Y-spokes
    const spokeGeo = trackGeo(new THREE.BoxGeometry(0.022, wheelRadius * 1.32, 0.024));
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.x = (i / 6) * Math.PI;
      wg.add(sp);
    }

    // Brake disc(s)
    const discGeo = trackGeo(new THREE.CylinderGeometry(0.155, 0.155, 0.008, 44));
    const discLeft = new THREE.Mesh(discGeo, brakeDiscMat);
    discLeft.rotation.z = Math.PI / 2;
    discLeft.position.x = -tireWidth * 0.44;
    wg.add(discLeft);

    if (dualDisc) {
      const discRight = new THREE.Mesh(discGeo, brakeDiscMat);
      discRight.rotation.z = Math.PI / 2;
      discRight.position.x = tireWidth * 0.44;
      wg.add(discRight);
    }

    return wg;
  };

  // --- Key Dimensions ---
  const halfWheelbase = spec.wheelbase * 0.5;
  const frontZ = halfWheelbase;
  const rearZ = -halfWheelbase;

  // --- 1. Main Engine & Twin-Spar Frame Core ---
  const engineBlock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.44)),
    engineMat,
  );
  engineBlock.position.set(0, 0.48, 0.02);
  engineBlock.castShadow = true;
  chassisGroup.add(engineBlock);

  // Cylinder head & clutch cover detail
  const clutchCover = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.39, 32)),
    engineMat,
  );
  clutchCover.rotation.z = Math.PI / 2;
  clutchCover.position.set(0, 0.42, -0.04);
  chassisGroup.add(clutchCover);

  // Twin frame spars connecting headstock to swingarm pivot
  const sparGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.075, 0.86));
  for (const side of [-1, 1]) {
    const spar = new THREE.Mesh(sparGeo, frameMat);
    spar.position.set(side * 0.17, 0.72, 0.08);
    spar.rotation.x = -0.26;
    spar.castShadow = true;
    chassisGroup.add(spar);

    // Footpegs & rearsets
    const peg = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.11, 8)),
      chromeMat,
    );
    peg.rotation.z = Math.PI / 2;
    peg.position.set(side * 0.24, 0.36, -0.16);
    chassisGroup.add(peg);
  }

  // Sculpted Exhaust Headers + Performance Muffler
  const exhaustCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.11, 0.52, 0.22),
    new THREE.Vector3(0.16, 0.3, 0.16),
    new THREE.Vector3(0.18, 0.26, -0.18),
    new THREE.Vector3(0.22, 0.38, -0.58),
  ]);
  const exhaustPipe = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(exhaustCurve, 40, 0.026, 20, false)),
    exhaustMat,
  );
  exhaustPipe.castShadow = true;
  chassisGroup.add(exhaustPipe);

  const muffler = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.048, 0.058, 0.44, 28)),
    exhaustMat,
  );
  muffler.position.set(0.23, 0.42, -0.66);
  muffler.rotation.x = Math.PI / 2 - 0.3;
  muffler.castShadow = true;
  chassisGroup.add(muffler);

  const mufflerTip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.049, 0.07, 28)),
    accentMat,
  );
  mufflerTip.position.set(0.23, 0.48, -0.87);
  mufflerTip.rotation.x = Math.PI / 2 - 0.3;
  chassisGroup.add(mufflerTip);

  // --- 2. Sculpted Fuel Tank ---
  const tankGroup = new THREE.Group();
  tankGroup.position.set(0, 0.87, 0.14);
  const tankMain = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.22, 0.54)),
    paintMat,
  );
  tankMain.castShadow = true;
  tankGroup.add(tankMain);

  // Rounded upper tank crown & knee cutouts
  const tankCrown = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.52, 32)),
    paintMat,
  );
  tankCrown.rotation.x = Math.PI / 2;
  tankCrown.scale.set(1.12, 1, 0.72);
  tankCrown.position.set(0, 0.06, 0.0);
  tankCrown.castShadow = true;
  tankGroup.add(tankCrown);

  // Machined aluminum fuel filler cap
  const fuelCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.045, 0.048, 0.015, 32)),
    chromeMat,
  );
  fuelCap.position.set(0, 0.175, 0.05);
  tankGroup.add(fuelCap);
  chassisGroup.add(tankGroup);

  // --- 3. Seat & Tail Section ---
  const seat = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.29, 0.085, 0.48)),
    seatMat,
  );
  seat.position.set(0, 0.78, -0.34);
  seat.rotation.x = 0.08;
  seat.castShadow = true;
  chassisGroup.add(seat);

  const tailCowl = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.13, 0.46)),
    paintMat,
  );
  tailCowl.position.set(0, 0.86, -0.72);
  tailCowl.rotation.x = 0.22;
  tailCowl.castShadow = true;
  chassisGroup.add(tailCowl);

  // LED Tail & Brake Light Bar ("Feu de stop") + Glow Halo
  const tailLight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.19, 0.045, 0.04)),
    brakeLightMat,
  );
  tailLight.position.set(0, 0.89, -0.95);
  chassisGroup.add(tailLight);

  const proceduralBrakeHalo = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.42, 0.24)),
    brakeHaloMat,
  );
  proceduralBrakeHalo.position.set(0, 0.89, -0.975);
  proceduralBrakeHalo.rotation.y = Math.PI;
  chassisGroup.add(proceduralBrakeHalo);

  // Rear Clignotants (Left +X & Right -X Turn Signals) for procedural motorcycles
  const procStalkGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.009, 0.045, 16));
  const procBlinkerPodGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.013, 0.032, 20));
  const procBlinkerLensGeo = trackGeo(new THREE.SphereGeometry(0.015, 20, 16));
  const procHaloPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.16, 0.16));

  for (const side of [-1, 1]) {
    const blinkerMat = side === 1 ? leftBlinkerMat : rightBlinkerMat;
    const haloMat = side === 1 ? leftBlinkerHaloMat : rightBlinkerHaloMat;

    const rearPod = new THREE.Group();
    rearPod.position.set(side * 0.14, 0.78, -0.955);
    chassisGroup.add(rearPod);

    const stalk = new THREE.Mesh(procStalkGeo, blinkerHousingMat);
    stalk.rotation.z = Math.PI / 2;
    stalk.position.x = -side * 0.02;
    rearPod.add(stalk);

    const housing = new THREE.Mesh(procBlinkerPodGeo, blinkerHousingMat);
    housing.rotation.x = Math.PI / 2;
    rearPod.add(housing);

    const lens = new THREE.Mesh(procBlinkerLensGeo, blinkerMat);
    lens.scale.set(1.0, 0.9, 0.75);
    lens.position.z = -0.014;
    rearPod.add(lens);

    const halo = new THREE.Mesh(procHaloPlaneGeo, haloMat);
    halo.position.z = -0.025;
    halo.rotation.y = Math.PI;
    rearPod.add(halo);
  }

  // License plate bracket + European plate
  const plateHolder = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.15, 0.11, 0.015)),
    accentMat,
  );
  plateHolder.position.set(0, 0.71, -0.97);
  plateHolder.rotation.x = 0.42;
  chassisGroup.add(plateHolder);

  // --- 4. Category-Specific Bodywork Silhouette ---
  if (spec.category === 'superbike') {
    // Full aerodynamic side fairings + belly pan
    for (const side of [-1, 1]) {
      const fairing = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.045, 0.44, 0.68)),
        paintMat,
      );
      fairing.position.set(side * 0.22, 0.64, 0.28);
      fairing.rotation.y = side * -0.09;
      fairing.castShadow = true;
      chassisGroup.add(fairing);

      // Aero winglet
      const wing = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.09, 0.022, 0.12)),
        accentMat,
      );
      wing.position.set(side * 0.255, 0.74, 0.48);
      wing.rotation.z = side * -0.18;
      chassisGroup.add(wing);
    }
    const bellyPan = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.12, 0.72)),
      accentMat,
    );
    bellyPan.position.set(0, 0.28, 0.14);
    chassisGroup.add(bellyPan);
  } else if (spec.category === 'adventure') {
    // Touring aluminum side panniers + high crash bars
    for (const side of [-1, 1]) {
      const pannier = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.19, 0.34, 0.44)),
        chromeMat,
      );
      pannier.position.set(side * 0.31, 0.66, -0.58);
      pannier.castShadow = true;
      chassisGroup.add(pannier);

      const shroud = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.06, 0.26, 0.36)),
        paintMat,
      );
      shroud.position.set(side * 0.22, 0.84, 0.34);
      chassisGroup.add(shroud);
    }
  } else if (spec.category === 'naked') {
    // Aggressive radiator shrouds + exposed belly spoiler
    for (const side of [-1, 1]) {
      const shroud = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.055, 0.26, 0.28)),
        paintMat,
      );
      shroud.position.set(side * 0.21, 0.72, 0.33);
      shroud.rotation.y = side * -0.22;
      shroud.castShadow = true;
      chassisGroup.add(shroud);
    }
  } else if (spec.category === 'cafe_racer') {
    // Classic rounded seat hump + side number plates
    const hump = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.145, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      paintMat,
    );
    hump.scale.set(0.95, 0.9, 1.45);
    hump.position.set(0, 0.82, -0.66);
    chassisGroup.add(hump);
  }

  // --- 5. Rear Swingarm + Rear Wheel ---
  const swingarmGroup = new THREE.Group();
  swingarmGroup.position.set(0, 0.39, -0.18);
  chassisGroup.add(swingarmGroup);

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.045, 0.08, halfWheelbase - 0.14)),
      frameMat,
    );
    arm.position.set(side * 0.15, -0.03, -(halfWheelbase - 0.18) * 0.5);
    arm.castShadow = true;
    swingarmGroup.add(arm);
  }

  // Rear coilover monoshock
  const rearShock = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.26, 20)),
    caliperMat,
  );
  rearShock.position.set(0, 0.14, -0.12);
  rearShock.rotation.x = 0.38;
  swingarmGroup.add(rearShock);

  const rearWheelGroup = createWheel(0.2, false);
  rearWheelGroup.position.set(0, wheelRadius - 0.39, rearZ + 0.18);
  swingarmGroup.add(rearWheelGroup);

  // --- 6. Articulated Steering Assembly (Forks, Nose, Cockpit TFT, Mirrors, Front Wheel) ---
  const steeringGroup = new THREE.Group();
  // Headstock pivot positioned above front axle
  steeringGroup.position.set(0, 0.92, frontZ - 0.22);
  chassisGroup.add(steeringGroup);

  const forkRake = 0.42; // ~24 degrees realistic rake angle
  const forkAssembly = new THREE.Group();
  forkAssembly.rotation.x = -forkRake;
  steeringGroup.add(forkAssembly);

  // Inverted USD Front Forks (upper gold tube + lower chrome stanchion)
  for (const side of [-1, 1]) {
    const upperFork = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.027, 0.025, 0.48, 24)),
      goldForkMat,
    );
    upperFork.position.set(side * 0.115, -0.18, 0);
    upperFork.castShadow = true;
    forkAssembly.add(upperFork);

    const lowerFork = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 24)),
      chromeMat,
    );
    lowerFork.position.set(side * 0.115, -0.5, 0);
    forkAssembly.add(lowerFork);

    // Radial front brake caliper
    const caliper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.042, 0.09, 0.06)),
      caliperMat,
    );
    caliper.position.set(side * 0.105, -0.62, -0.07);
    forkAssembly.add(caliper);
  }

  // Triple clamp + Handlebars + Grips + Levers
  const tripleClamp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.032, 0.09)),
    frameMat,
  );
  tripleClamp.position.set(0, 0.04, 0);
  steeringGroup.add(tripleClamp);

  const barWidth = spec.category === 'adventure' ? 0.78 : spec.category === 'naked' ? 0.72 : 0.62;
  const barHeight = spec.category === 'adventure' ? 0.14 : spec.category === 'superbike' ? 0.02 : 0.08;

  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.014, 0.014, barWidth * 0.46, 20)),
      frameMat,
    );
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = side * 0.16;
    bar.position.set(side * barWidth * 0.26, barHeight, -0.04);
    steeringGroup.add(bar);

    const grip = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.13, 20)),
      tireMat,
    );
    grip.rotation.z = Math.PI / 2;
    grip.rotation.y = side * 0.16;
    grip.position.set(side * (barWidth * 0.41), barHeight - 0.005, -0.065);
    steeringGroup.add(grip);

    // Brake/clutch levers
    const lever = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.012, 0.015)),
      chromeMat,
    );
    lever.position.set(side * (barWidth * 0.39), barHeight - 0.008, -0.005);
    steeringGroup.add(lever);

    // Rear-view Mirrors (clearly visible in First-Person Cockpit View!)
    const mirrorStem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 14)),
      accentMat,
    );
    mirrorStem.position.set(side * 0.25, barHeight + 0.09, 0.05);
    mirrorStem.rotation.z = side * -0.42;
    steeringGroup.add(mirrorStem);

    const mirrorHousing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.12, 0.062, 0.025)),
      accentMat,
    );
    mirrorHousing.position.set(side * 0.32, barHeight + 0.15, 0.06);
    mirrorHousing.rotation.y = side * -0.18;
    steeringGroup.add(mirrorHousing);

    const mirrorPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.105, 0.05));
    const mirrorUv = mirrorPlaneGeo.attributes.uv;
    for (let i = 0; i < mirrorUv.count; i += 1) {
      mirrorUv.setX(i, 1 - mirrorUv.getX(i));
    }
    mirrorUv.needsUpdate = true;
    const mirrorGlass = new THREE.Mesh(mirrorPlaneGeo, mirrorGlassMat);
    mirrorGlass.position.set(side * 0.32, barHeight + 0.15, 0.046);
    mirrorGlass.rotation.y = Math.PI + side * -0.18;
    steeringGroup.add(mirrorGlass);
  }

  // --- Live Cockpit TFT Instrument Cluster (First-Person immersion!) ---
  const tftCanvas = document.createElement('canvas');
  tftCanvas.width = 256;
  tftCanvas.height = 128;
  const tftCtx = tftCanvas.getContext('2d')!;
  const tftTex = new THREE.CanvasTexture(tftCanvas);
  tftTex.colorSpace = THREE.SRGBColorSpace;

  const tftBezel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.21, 0.11, 0.026)),
    accentMat,
  );
  tftBezel.position.set(0, barHeight + 0.09, 0.12);
  tftBezel.rotation.x = -0.52;
  steeringGroup.add(tftBezel);

  const tftScreenMat = trackMat(
    new THREE.MeshBasicMaterial({ map: tftTex }),
  );
  const tftScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.185, 0.09)),
    tftScreenMat,
  );
  tftScreen.position.set(0, barHeight + 0.092, 0.105);
  tftScreen.rotation.y = Math.PI;
  tftScreen.rotation.x = 0.52;
  steeringGroup.add(tftScreen);

  // Nose cowl / Headlight & Windscreen
  if (spec.category === 'cafe_racer') {
    const headlampShell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.095, 0.075, 0.12, 36)),
      chromeMat,
    );
    headlampShell.rotation.x = Math.PI / 2;
    headlampShell.position.set(0, -0.02, 0.18);
    steeringGroup.add(headlampShell);

    const lens = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.088, 20)),
      headlightMat,
    );
    lens.position.set(0, -0.02, 0.242);
    steeringGroup.add(lens);
  } else {
    const noseCowl = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.28)),
      paintMat,
    );
    noseCowl.position.set(0, 0.02, 0.17);
    noseCowl.rotation.x = 0.26;
    noseCowl.castShadow = true;
    steeringGroup.add(noseCowl);

    // Twin DRL LED headlights
    for (const side of [-1, 1]) {
      const led = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.095, 0.042, 0.03)),
        headlightMat,
      );
      led.position.set(side * 0.085, 0.0, 0.31);
      led.rotation.z = side * 0.15;
      steeringGroup.add(led);
    }

    // Windscreen
    const screenHeight = spec.category === 'adventure' ? 0.42 : spec.category === 'superbike' ? 0.28 : 0.16;
    const screen = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, screenHeight, 0.012)),
      windscreenMat,
    );
    screen.position.set(0, 0.17 + screenHeight * 0.35, 0.16);
    screen.rotation.x = spec.category === 'adventure' ? -0.35 : -0.68;
    steeringGroup.add(screen);
  }

  // Front Clignotants (Left +X & Right -X Turn Signals) on procedural steering forks
  for (const side of [-1, 1]) {
    const blinkerMat = side === 1 ? leftBlinkerMat : rightBlinkerMat;
    const haloMat = side === 1 ? leftBlinkerHaloMat : rightBlinkerHaloMat;
    const frontPod = new THREE.Group();
    frontPod.position.set(side * 0.195, -0.02, 0.17);
    steeringGroup.add(frontPod);

    const housing = new THREE.Mesh(procBlinkerPodGeo, blinkerHousingMat);
    housing.rotation.x = Math.PI / 2;
    frontPod.add(housing);

    const lens = new THREE.Mesh(procBlinkerLensGeo, blinkerMat);
    lens.scale.set(1.0, 0.9, 0.75);
    lens.position.z = 0.014;
    frontPod.add(lens);

    const halo = new THREE.Mesh(procHaloPlaneGeo, haloMat);
    halo.position.z = 0.025;
    frontPod.add(halo);
  }

  // Front Fender & Front Wheel attached to fork lower end
  const frontWheelGroup = createWheel(0.145, true);
  frontWheelGroup.position.set(0, -0.66, 0.0);
  forkAssembly.add(frontWheelGroup);

  const frontFender = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(wheelRadius + 0.025, 0.055, 16, 32, Math.PI * 0.48)),
    accentMat,
  );
  frontFender.rotation.y = Math.PI / 2;
  frontFender.rotation.z = Math.PI * 0.26;
  frontFender.position.set(0, -0.66, 0);
  forkAssembly.add(frontFender);

  // Snapshot procedural meshes so loading an external Blender GLTF/GLB cleanly replaces them
  const proceduralMeshes = [...chassisGroup.children];
  let isDisposed = false;
  let loadedGltfRoot: THREE.Object3D | null = null;
  let gltfSteeringPivot: THREE.Group | null = null;
  let gltfFrontWheelPivot: THREE.Group | null = null;
  let gltfRearWheelPivot: THREE.Group | null = null;
  const klightStopMats: THREE.MeshStandardMaterial[] = [];
  const klightLeftBlinkMats: THREE.MeshStandardMaterial[] = [];
  const klightRightBlinkMats: THREE.MeshStandardMaterial[] = [];
  const klightHeadlightMats: THREE.MeshStandardMaterial[] = [];
  const klightGlbMats: THREE.MeshPhysicalMaterial[] = [];
  let activeKlightFinish: BikeCustomization['finish'] = customization.finish;

  const applyKlightFinish = (
    mat: THREE.MeshPhysicalMaterial,
    finish: BikeCustomization['finish'],
  ) => {
    if (finish === 'matte') {
      mat.clearcoat = 0.0;
      mat.clearcoatRoughness = 0.9;
      mat.ior = 1.44;
      mat.reflectivity = 0.12;
      mat.envMapIntensity = 0.48;
      mat.roughness = 1.0;
      mat.metalness = 0.45;
    } else if (finish === 'gloss') {
      mat.clearcoat = 0.85;
      mat.clearcoatRoughness = 0.06;
      mat.ior = 1.52;
      mat.reflectivity = 0.95;
      mat.envMapIntensity = 1.35;
      mat.roughness = 0.72;
      mat.metalness = 0.65;
    } else {
      mat.clearcoat = 0.92;
      mat.clearcoatRoughness = 0.045;
      mat.ior = 1.55;
      mat.reflectivity = 1.0;
      mat.envMapIntensity = 1.48;
      mat.roughness = 0.65;
      mat.metalness = 0.95;
    }
    mat.needsUpdate = true;
  };

  // --- Bike-Specific Headlight Rig (Classic 3200K round chrome halogen for K-Light 202,
  //     or category-matched optics for procedural bikes) ---
  const lampProfileId: LampProfileId =
    spec.id === 'keeway_klight_202'
      ? 'keeway_klight_202'
      : spec.category === 'cruiser'
        ? 'cafe_racer'
        : spec.category;
  const lampRig = buildMotorcycleLampRig(lampProfileId);
  chassisGroup.add(lampRig.group);
  const headlightSpot = lampRig.mainSpot;
  const headlightTarget = lampRig.mainTarget;
  const headlightBeamMesh = lampRig.primaryBeamMesh;

  // Subtle Rear Brake PointLight illuminating the rear tire & road when braking ("Feu de stop")
  const brakePointLight = new THREE.PointLight(0xff1e1e, 0.15, 4.5, 2.0);
  brakePointLight.position.set(0, spec.gltfModelUrl ? 0.61 : 0.88, spec.gltfModelUrl ? -1.07 : -1.03);
  brakePointLight.castShadow = false;
  chassisGroup.add(brakePointLight);

  // External Blender GLTF/GLB Asset Loader (e.g., Keeway K-Light 202 /models/klight.glb)
  // Plus authentic Keeway K-Light round electric-blue LCD speedometer & live reflective rétroviseurs
  // mounted directly on chassisGroup so they remain 100% visible in BOTH First-Person AND Third-Person!
  let klightLcdCanvas: HTMLCanvasElement | null = null;
  let klightLcdCtx: CanvasRenderingContext2D | null = null;
  let klightLcdTex: THREE.CanvasTexture | null = null;
  let klightTireTex: THREE.CanvasTexture | null = null;
  let klightFuelCapTex: THREE.CanvasTexture | null = null;
  let klightMasterCylTex: THREE.CanvasTexture | null = null;
  let useMetricUnit = true;

  if (spec.gltfModelUrl) {
    const KLIGHT_STEER_Z = 0.405;
    const klightSteerGroup = new THREE.Group();
    klightSteerGroup.name = 'KLightSteerGroup';
    klightSteerGroup.position.set(0, 0, KLIGHT_STEER_Z);
    chassisGroup.add(klightSteerGroup);
    gltfSteeringPivot = klightSteerGroup;

    // Move K-Light round headlight beam rig onto the turning steering pivot so headlight tracks handlebars!
    chassisGroup.remove(lampRig.group);
    lampRig.group.position.z = -KLIGHT_STEER_Z;
    klightSteerGroup.add(lampRig.group);

    const klightCockpitGroup = new THREE.Group();
    klightCockpitGroup.name = 'KLightCockpitAccessories';
    chassisGroup.add(klightCockpitGroup);

    // Sub-group turning WITH the K-Light handlebars (speedo, mirrors, master cylinder, clamp bolts, crown nut, fork caps, front blinkers)
    const klightSteerAccessories = new THREE.Group();
    klightSteerAccessories.position.set(0, 0, -KLIGHT_STEER_Z);
    klightSteerGroup.add(klightSteerAccessories);

    // 1. Keeway K-Light Round Electric-Blue Backlit LCD Speedometer ("Speed Contor")
    // Mounted flush on the exact measured K-Light center handlebar clamp pod (x=0, y=1.138, z=0.452)
    klightLcdCanvas = document.createElement('canvas');
    klightLcdCanvas.width = 512;
    klightLcdCanvas.height = 512;
    klightLcdCtx = klightLcdCanvas.getContext('2d')!;
    klightLcdTex = new THREE.CanvasTexture(klightLcdCanvas);
    klightLcdTex.colorSpace = THREE.SRGBColorSpace;
    klightLcdTex.anisotropy = isSoftwareGl ? 2 : 8;

    const bezelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x101318,
        metalness: 0.76,
        roughness: 0.30,
      }),
    );
    const innerBevelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x07090d,
        metalness: 0.52,
        roughness: 0.44,
      }),
    );
    const lcdGlassLensMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdff6ff,
        metalness: 0.05,
        roughness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      }),
    );
    const lcdScreenMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: klightLcdTex,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );

    const speedoPod = new THREE.Group();
    // Flush cleanly over the measured klight.glb round gauge pod (slope ~33 deg, zero mesh overlap)
    speedoPod.position.set(0, 1.116, 0.427);
    speedoPod.rotation.order = 'YXZ';
    speedoPod.rotation.y = Math.PI;
    speedoPod.rotation.x = -0.56;
    klightSteerAccessories.add(speedoPod);

    // Matte-black cylindrical housing tucked strictly behind the dial face (front cap at z = -0.002)
    const speedoBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.060, 0.055, 0.044, 36)),
      bezelMat,
    );
    speedoBody.rotation.x = Math.PI / 2;
    speedoBody.position.z = -0.024;
    speedoBody.castShadow = true;
    speedoPod.add(speedoBody);

    // Thick outer metallic circular bezel ring (matches K-Light photo silhouette)
    const speedoOuterBezel = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.057, 0.0076, 16, 40)),
      bezelMat,
    );
    speedoOuterBezel.position.z = 0.0046;
    speedoPod.add(speedoOuterBezel);

    // Inner stepped black recess ring (strictly in front of dial plane, clear of glass lens)
    const speedoInnerRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0512, 0.0028, 12, 36)),
      innerBevelMat,
    );
    speedoInnerRing.position.z = 0.0040;
    speedoPod.add(speedoInnerRing);

    // Glowing electric-blue circular LCD display face (4.5mm clear of speedoBody cap -> zero Z-fighting)
    const speedoDial = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.0518, 44)),
      lcdScreenMat,
    );
    speedoDial.position.z = 0.0025;
    speedoDial.castShadow = false;
    speedoDial.receiveShadow = false;
    speedoDial.renderOrder = 2;
    speedoPod.add(speedoDial);

    // Glossy protective curved glass cover cleanly above inner ring and bezel
    const speedoGlass = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.0525, 36)),
      lcdGlassLensMat,
    );
    speedoGlass.position.z = 0.0086;
    speedoGlass.renderOrder = 4;
    speedoPod.add(speedoGlass);

    // 2. Real Reflective Mirrors on Left & Right K-Light Rétroviseurs
    // Measured exact rear mirror faces on klight.glb: x=±0.466, y=1.128, z=0.344
    const mirrorDiscGeo = trackGeo(new THREE.CircleGeometry(0.046, 36));
    const mirrorDiscUv = mirrorDiscGeo.attributes.uv;
    for (let i = 0; i < mirrorDiscUv.count; i += 1) {
      mirrorDiscUv.setX(i, 1 - mirrorDiscUv.getX(i));
    }
    mirrorDiscUv.needsUpdate = true;

    for (const side of [-1, 1]) {
      const mirrorPod = new THREE.Group();
      mirrorPod.position.set(side * 0.466, 1.128, 0.345);
      mirrorPod.rotation.order = 'YXZ';
      // Face backward (-Z) angled slightly inward toward the rider's eyes
      mirrorPod.rotation.y = Math.PI - side * 0.14;
      mirrorPod.rotation.x = -0.04;
      klightSteerAccessories.add(mirrorPod);

      // Matte-black round bar-end mirror bezel rim
      const mirrorRim = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.048, 0.0052, 12, 32)),
        bezelMat,
      );
      mirrorRim.position.z = 0.002;
      mirrorPod.add(mirrorRim);

      // Thin matte-black backing cup sealing cleanly onto the GLB rétroviseur head
      const mirrorCap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.050, 0.046, 0.012, 28)),
        innerBevelMat,
      );
      mirrorCap.rotation.x = Math.PI / 2;
      mirrorCap.position.z = -0.005;
      mirrorPod.add(mirrorCap);

      // Live real-time reflective mirror glass disc
      const mirrorLens = new THREE.Mesh(mirrorDiscGeo, mirrorGlassMat);
      mirrorLens.position.z = 0.0025;
      mirrorPod.add(mirrorLens);

      // Crisp specular glass rim sheen
      const mirrorSheen = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.0465, 28)),
        lcdGlassLensMat,
      );
      mirrorSheen.position.z = 0.0042;
      mirrorPod.add(mirrorSheen);
    }

    // 3. Keeway K-Light Right-Offset Chrome Fuel Tank Cap ("Bouchon de réservoir") + Details
    // Exact photo-matched position on the right crown of the dark K-Light tank (-X = right side)
    const fuelCapCanvas = document.createElement('canvas');
    fuelCapCanvas.width = 256;
    fuelCapCanvas.height = 256;
    const fCtx = fuelCapCanvas.getContext('2d')!;
    const fcGrad = fCtx.createRadialGradient(128, 128, 10, 128, 128, 128);
    fcGrad.addColorStop(0.0, '#eef3f9');
    fcGrad.addColorStop(0.55, '#cfd8e4');
    fcGrad.addColorStop(0.88, '#aeb8c6');
    fcGrad.addColorStop(1.0, '#7c8696');
    fCtx.fillStyle = fcGrad;
    fCtx.fillRect(0, 0, 256, 256);

    // Subtle circular brushed steel grain + outer recessed seam
    for (let r = 24; r < 124; r += 3) {
      fCtx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(40,48,60,0.08)';
      fCtx.lineWidth = 1;
      fCtx.beginPath();
      fCtx.arc(128, 128, r, 0, Math.PI * 2);
      fCtx.stroke();
    }
    fCtx.strokeStyle = 'rgba(22, 28, 36, 0.55)';
    fCtx.lineWidth = 3;
    fCtx.beginPath();
    fCtx.arc(128, 128, 92, 0, Math.PI * 2);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.arc(128, 128, 52, 0, Math.PI * 2);
    fCtx.stroke();

    // Subtle embossed OPEN / LOCK arrow markings matching real Keeway cap
    fCtx.fillStyle = 'rgba(25, 32, 42, 0.72)';
    fCtx.font = 'bold 13px sans-serif';
    fCtx.textAlign = 'center';
    fCtx.textBaseline = 'middle';
    fCtx.fillText('OPEN', 128, 52);
    fCtx.fillText('LOCK', 128, 204);

    klightFuelCapTex = new THREE.CanvasTexture(fuelCapCanvas);
    klightFuelCapTex.colorSpace = THREE.SRGBColorSpace;
    klightFuelCapTex.anisotropy = isSoftwareGl ? 2 : 8;

    const klightFuelCapFaceMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: klightFuelCapTex,
        metalness: 0.92,
        roughness: 0.16,
        clearcoat: 0.6,
      }),
    );
    const darkKeySlotMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x101318,
        roughness: 0.6,
        metalness: 0.4,
      }),
    );
    const klightRubberSealMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x111317,
        roughness: 0.85,
        metalness: 0.05,
      }),
    );

    const fuelCapAssembly = new THREE.Group();
    fuelCapAssembly.position.set(-0.055, 0.927, 0.236);
    fuelCapAssembly.rotation.order = 'YXZ';
    fuelCapAssembly.rotation.set(-0.14, 0.0, 0.13);
    klightCockpitGroup.add(fuelCapAssembly);

    // Matte rubberized tank collar seal tucked cleanly into tank contour
    const capSeal = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.043, 0.045, 0.008, 32)),
      klightRubberSealMat,
    );
    capSeal.position.y = -0.001;
    fuelCapAssembly.add(capSeal);

    // Sculpted stepped mirror-chrome cap shell (LatheGeometry)
    const capProfile = [
      new THREE.Vector2(0.031, 0.0125),
      new THREE.Vector2(0.037, 0.0135),
      new THREE.Vector2(0.0405, 0.0105),
      new THREE.Vector2(0.041, 0.0025),
      new THREE.Vector2(0.039, 0.001),
    ];
    const capRimGeo = trackGeo(new THREE.LatheGeometry(capProfile, 36));
    const capRim = new THREE.Mesh(capRimGeo, chromeMat);
    capRim.castShadow = true;
    capRim.receiveShadow = true;
    fuelCapAssembly.add(capRim);

    // Brushed metallic recessed center dial with radial lock markings
    const capFace = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0315, 0.0315, 0.003, 32)),
      klightFuelCapFaceMat,
    );
    capFace.position.y = 0.0112;
    fuelCapAssembly.add(capFace);

    // Raised inner chrome keyhole barrel + protective shutter slot
    const keyholeBoss = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0135, 0.0145, 0.0042, 24)),
      chromeMat,
    );
    keyholeBoss.position.y = 0.0135;
    fuelCapAssembly.add(keyholeBoss);

    const keyholeRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0115, 0.0014, 8, 24)),
      innerBevelMat,
    );
    keyholeRing.rotation.x = Math.PI / 2;
    keyholeRing.position.y = 0.0156;
    fuelCapAssembly.add(keyholeRing);

    const keySlot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0024, 0.0018, 0.0105)),
      darkKeySlotMat,
    );
    keySlot.position.y = 0.0158;
    fuelCapAssembly.add(keySlot);

    // Subtle front hinge tab lip on cap edge
    const hingeTab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.014, 0.005, 0.009)),
      chromeMat,
    );
    hingeTab.position.set(0, 0.0095, 0.0405);
    fuelCapAssembly.add(hingeTab);

    // 4. Right Handlebar Hydraulic Brake Master Cylinder + Handlebar Clamp Hardware
    const mcCanvas = document.createElement('canvas');
    mcCanvas.width = 256;
    mcCanvas.height = 160;
    const mcCtx = mcCanvas.getContext('2d')!;
    mcCtx.fillStyle = '#14171d';
    mcCtx.fillRect(0, 0, 256, 160);
    mcCtx.strokeStyle = '#262b35';
    mcCtx.lineWidth = 4;
    mcCtx.strokeRect(8, 8, 240, 144);
    mcCtx.fillStyle = 'rgba(182, 190, 204, 0.58)';
    mcCtx.font = 'bold 14px sans-serif';
    mcCtx.textAlign = 'center';
    mcCtx.fillText('WARNING', 128, 38);
    mcCtx.font = '11px sans-serif';
    mcCtx.fillText('USE ONLY DOT4', 128, 66);
    mcCtx.fillText('BRAKE FLUID FROM A', 128, 84);
    mcCtx.fillText('SEALED CONTAINER', 128, 102);
    mcCtx.fillText('CLEAN FILLER CAP', 128, 122);

    klightMasterCylTex = new THREE.CanvasTexture(mcCanvas);
    klightMasterCylTex.colorSpace = THREE.SRGBColorSpace;
    klightMasterCylTex.anisotropy = isSoftwareGl ? 2 : 8;

    const mcTopMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: klightMasterCylTex,
        roughness: 0.45,
        metalness: 0.22,
      }),
    );

    const masterCylGroup = new THREE.Group();
    masterCylGroup.position.set(-0.248, 1.066, 0.442);
    masterCylGroup.rotation.order = 'YXZ';
    masterCylGroup.rotation.set(-0.06, 0.24, 0.06);
    klightSteerAccessories.add(masterCylGroup);

    const mcBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.056, 0.025, 0.036)),
      innerBevelMat,
    );
    mcBody.castShadow = true;
    masterCylGroup.add(mcBody);

    const mcTopPlate = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.050, 0.031)),
      mcTopMat,
    );
    mcTopPlate.rotation.x = -Math.PI / 2;
    mcTopPlate.position.y = 0.0128;
    masterCylGroup.add(mcTopPlate);

    const mcScrewGeo = trackGeo(new THREE.CylinderGeometry(0.0024, 0.0024, 0.0018, 12));
    for (const sx of [-0.021, 0.021]) {
      const screw = new THREE.Mesh(mcScrewGeo, chromeMat);
      screw.position.set(sx, 0.0132, sx < 0 ? 0.010 : -0.010);
      masterCylGroup.add(screw);
    }

    // 4 Chrome Socket-Head Allen Bolts on Handlebar Clamps
    const allenBoltGeo = trackGeo(new THREE.CylinderGeometry(0.0042, 0.0042, 0.004, 12));
    const allenRecessGeo = trackGeo(new THREE.CylinderGeometry(0.0021, 0.0021, 0.0015, 6));
    for (const bx of [-0.028, 0.028]) {
      for (const [by, bz] of [
        [1.070, 0.415],
        [1.072, 0.440],
      ]) {
        const bolt = new THREE.Mesh(allenBoltGeo, chromeMat);
        bolt.position.set(bx, by, bz);
        bolt.rotation.x = -0.35;
        klightSteerAccessories.add(bolt);

        const recess = new THREE.Mesh(allenRecessGeo, darkKeySlotMat);
        recess.position.set(bx, by + 0.0018, bz - 0.0006);
        recess.rotation.x = -0.35;
        klightSteerAccessories.add(recess);
      }
    }

    // Polished Hexagonal Chrome Steering Stem Crown Nut & Washer
    const crownWasher = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0155, 0.0155, 0.0028, 20)),
      chromeMat,
    );
    crownWasher.position.set(0, 1.022, 0.384);
    crownWasher.rotation.x = -0.42;
    klightSteerAccessories.add(crownWasher);

    const crownNut = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.0065, 6)),
      chromeMat,
    );
    crownNut.position.set(0, 1.025, 0.382);
    crownNut.rotation.x = -0.42;
    klightSteerAccessories.add(crownNut);

    // Fork-Tube Chrome Top Hex Plugs flanking triple clamp
    for (const side of [-1, 1]) {
      const forkCap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0125, 0.0125, 0.005, 6)),
        chromeMat,
      );
      forkCap.position.set(side * 0.088, 1.045, 0.405);
      forkCap.rotation.x = -0.42;
      klightSteerAccessories.add(forkCap);
    }

    // 5. Invisible-when-off optical glow halos flush on the real klight.glb stop & clignotant lenses
    const klightStopHalo = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.28, 0.17)),
      brakeHaloMat,
    );
    klightStopHalo.position.set(0.001, 0.610, -1.008);
    klightStopHalo.rotation.y = Math.PI;
    klightCockpitGroup.add(klightStopHalo);

    const klHaloGeo = trackGeo(new THREE.PlaneGeometry(0.16, 0.16));
    for (const side of [-1, 1]) {
      const haloMat = side === 1 ? leftBlinkerHaloMat : rightBlinkerHaloMat;

      // Flush on real klight.glb front clignotant lens (turns WITH handlebars!)
      const fHalo = new THREE.Mesh(klHaloGeo, haloMat);
      fHalo.position.set(side * 0.188, 0.942, 0.605);
      klightSteerAccessories.add(fHalo);

      // Flush on real klight.glb rear clignotant lens
      const rHalo = new THREE.Mesh(klHaloGeo, haloMat);
      rHalo.position.set(side * 0.116, 0.568, -1.001);
      rHalo.rotation.y = Math.PI;
      klightCockpitGroup.add(rHalo);
    }

    loadGlbTemplate(spec.gltfModelUrl)
      .then((template) => {
        if (isDisposed) return;

        const modelWrapper = new THREE.Group();
        const model = cloneGlbScene(template);

        // Apply configured forward orientation so nose faces +Z
        if (spec.gltfRotationY) {
          model.rotation.y = spec.gltfRotationY;
        }
        model.updateMatrixWorld(true);

        // Auto-scale uniformly to exact real-world motorcycle length (meters)
        const rawBox = new THREE.Box3().setFromObject(model);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const currentLength = Math.max(rawSize.z, rawSize.x, 0.001);
        const targetLength = spec.gltfTargetLength ?? 2.14;
        const scaleFactor = targetLength / currentLength;
        model.scale.multiplyScalar(scaleFactor);
        model.updateMatrixWorld(true);

        // Center horizontally (X/Z = 0) and rest tire contact patches flush at y = 0
        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        model.position.set(-center.x, -scaledBox.min.y, -center.z);
        model.updateMatrixWorld(true);

        // Exact measured axle centers of klight.glb (RMS circle fit < 1.9mm):
        // Note: klight.glb uses KHR_mesh_quantization (Int16/Int8 normalized attributes), so we must
        // de-normalize into Float32 arrays instead of calling BufferGeometry.applyMatrix4 directly.
        const FRONT_AXLE_Y = 0.324;
        const FRONT_AXLE_Z = 0.752;
        const FRONT_TIRE_R = 0.323; // Rests flush at y = 0.001m, tucked cleanly under front fender

        const REAR_AXLE_Y = 0.296;
        const REAR_AXLE_Z = -0.660;
        const REAR_TIRE_R = 0.296; // Rests flush at y = 0.000m, tucked cleanly under rear fender

        const tmpPos = new THREE.Vector3();
        const tmpNorm = new THREE.Vector3();
        const normMat = new THREE.Matrix3();

        const buildBodyGeo = (
          vertCount: number,
          bakedPositions: Float32Array,
          bakedNormals: Float32Array | null,
          srcGeo: THREE.BufferGeometry,
          triIndices: number[],
        ): THREE.BufferGeometry => {
          const remap = new Int32Array(vertCount).fill(-1);
          const keptVerts: number[] = [];
          const newIndices = new Uint32Array(triIndices.length);

          for (let i = 0; i < triIndices.length; i += 1) {
            const oldV = triIndices[i];
            let mapped = remap[oldV];
            if (mapped === -1) {
              mapped = keptVerts.length;
              remap[oldV] = mapped;
              keptVerts.push(oldV);
            }
            newIndices[i] = mapped;
          }

          const outGeo = new THREE.BufferGeometry();
          const newVertCount = keptVerts.length;

          const outPos = new Float32Array(newVertCount * 3);
          for (let k = 0; k < newVertCount; k += 1) {
            const vBase = keptVerts[k] * 3;
            const dBase = k * 3;
            outPos[dBase] = bakedPositions[vBase];
            outPos[dBase + 1] = bakedPositions[vBase + 1];
            outPos[dBase + 2] = bakedPositions[vBase + 2];
          }
          outGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));

          if (bakedNormals) {
            const outNorm = new Float32Array(newVertCount * 3);
            for (let k = 0; k < newVertCount; k += 1) {
              const vBase = keptVerts[k] * 3;
              const dBase = k * 3;
              outNorm[dBase] = bakedNormals[vBase];
              outNorm[dBase + 1] = bakedNormals[vBase + 1];
              outNorm[dBase + 2] = bakedNormals[vBase + 2];
            }
            outGeo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
          }

          for (const attrName of Object.keys(srcGeo.attributes)) {
            if (attrName === 'position' || attrName === 'normal') continue;
            const srcAttr = srcGeo.getAttribute(attrName);
            if (!srcAttr) continue;
            const itemSize = srcAttr.itemSize;
            const dstArr = new Float32Array(newVertCount * itemSize);
            for (let k = 0; k < newVertCount; k += 1) {
              const vIdx = keptVerts[k];
              const dBase = k * itemSize;
              dstArr[dBase] = srcAttr.getX(vIdx);
              if (itemSize >= 2) dstArr[dBase + 1] = srcAttr.getY(vIdx);
              if (itemSize >= 3) dstArr[dBase + 2] = srcAttr.getZ(vIdx);
              if (itemSize >= 4) dstArr[dBase + 3] = srcAttr.getW(vIdx);
            }
            outGeo.setAttribute(attrName, new THREE.BufferAttribute(dstArr, itemSize));
          }

          outGeo.setIndex(new THREE.BufferAttribute(newIndices, 1));
          outGeo.computeBoundingBox();
          outGeo.computeBoundingSphere();
          return outGeo;
        };

        const bodyGroup = new THREE.Group();
        const upgradedKlightMats = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();

        model.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;

          const mats = Array.isArray(node.material) ? node.material : [node.material];
          const nextMats = mats.map((m) => {
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.map) {
                m.map.anisotropy = isSoftwareGl ? 2 : 8;
                m.map.needsUpdate = true;
              }
              if (!m.transparent) {
                let phys = upgradedKlightMats.get(m);
                if (!phys) {
                  phys = upgradeStandardToPhysical(m);
                  applyKlightFinish(phys, activeKlightFinish);
                  upgradedKlightMats.set(m, phys);
                  klightGlbMats.push(phys);
                  m.dispose();
                }
                return phys;
              }
              m.envMapIntensity = 1.15;
              m.needsUpdate = true;
            }
            return m;
          });
          node.material = Array.isArray(node.material) ? nextMats : nextMats[0];

          const srcGeo = node.geometry as THREE.BufferGeometry;
          const posAttr = srcGeo.getAttribute('position');
          if (!posAttr) return;

          const vertCount = posAttr.count;
          const bakedPositions = new Float32Array(vertCount * 3);
          for (let v = 0; v < vertCount; v += 1) {
            tmpPos.fromBufferAttribute(posAttr, v).applyMatrix4(node.matrixWorld);
            const b = v * 3;
            bakedPositions[b] = tmpPos.x;
            bakedPositions[b + 1] = tmpPos.y;
            bakedPositions[b + 2] = tmpPos.z;
          }

          const normAttr = srcGeo.getAttribute('normal');
          let bakedNormals: Float32Array | null = null;
          if (normAttr) {
            bakedNormals = new Float32Array(vertCount * 3);
            normMat.getNormalMatrix(node.matrixWorld);
            for (let v = 0; v < vertCount; v += 1) {
              tmpNorm.fromBufferAttribute(normAttr, v).applyMatrix3(normMat).normalize();
              const b = v * 3;
              bakedNormals[b] = tmpNorm.x;
              bakedNormals[b + 1] = tmpNorm.y;
              bakedNormals[b + 2] = tmpNorm.z;
            }
          }

          const indexAttr = srcGeo.getIndex();
          const triVertCount = indexAttr ? indexAttr.count : vertCount;
          const bodyTris: number[] = [];
          const steerTris: number[] = [];
          const stopLampTris: number[] = [];
          const leftBlinkTris: number[] = [];
          const rightBlinkTris: number[] = [];
          const frontLeftBlinkTris: number[] = [];
          const frontRightBlinkTris: number[] = [];
          const headlightTris: number[] = [];

          for (let i = 0; i + 2 < triVertCount; i += 3) {
            const ia = indexAttr ? indexAttr.getX(i) : i;
            const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
            const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;

            const ba = ia * 3;
            const bb = ib * 3;
            const bc = ic * 3;
            const ax = bakedPositions[ba];
            const ay = bakedPositions[ba + 1];
            const az = bakedPositions[ba + 2];
            const bx = bakedPositions[bb];
            const by = bakedPositions[bb + 1];
            const bz = bakedPositions[bb + 2];
            const cxv = bakedPositions[bc];
            const cyv = bakedPositions[bc + 1];
            const czv = bakedPositions[bc + 2];

            const cx = (ax + bx + cxv) / 3;
            const cy = (ay + by + cyv) / 3;
            const cz = (az + bz + czv) / 3;

            const rf = Math.hypot(cy - FRONT_AXLE_Y, cz - FRONT_AXLE_Z);
            const rr = Math.hypot(cy - REAR_AXLE_Y, cz - REAR_AXLE_Z);

            // Cleanly strip 100% of the static scanned front & rear wheels without touching forks,
            // fenders, swingarm, or exhaust so bespoke circular cruiser wheels spin with zero wobble or seams.
            const frontMaxR = cy > 0.54 ? 0.319 : 0.324;
            const frontHalfW = rf < 0.22 ? 0.056 : 0.062;
            const isFrontWheelTri = rf < frontMaxR && Math.abs(cx) < frontHalfW;

            const rearMaxR = cy > 0.43 ? 0.296 : 0.304;
            const rearHalfW =
              rr < 0.18 && cy > 0.22
                ? 0.086
                : cz < -0.66 || cy < 0.24
                  ? 0.112
                  : 0.105;
            const isRearWheelTri = rr < rearMaxR && Math.abs(cx) < rearHalfW;

            if (isFrontWheelTri || isRearWheelTri) continue;

            // Split out existing factory K-Light stop lamp & front/rear blinker lenses so they glow directly
            const ux = bx - ax;
            const uy = by - ay;
            const vx = cxv - ax;
            const vy = cyv - ay;
            const uz = bz - az;
            const vz = czv - az;
            const fnx = uy * vz - uz * vy;
            const fny = uz * vx - ux * vz;
            const fnzRaw = ux * vy - uy * vx;
            const fnLen = Math.hypot(fnx, fny, fnzRaw) || 1;
            const fnz = fnzRaw / fnLen;

            const isStopLens =
              Math.abs(cx) < 0.044 && cy > 0.556 && cy < 0.642 && cz < -0.968 && fnz < 0.25;
            const isRearLeftBlink =
              cx > 0.104 && cx < 0.145 && cy > 0.530 && cy < 0.615 && cz < -0.962 && fnz < 0.25;
            const isFrontLeftBlink =
              cx > 0.148 && cx < 0.218 && cy > 0.895 && cy < 0.980 && cz > 0.562 && cz < 0.605 && fnz > -0.25;
            const isRearRightBlink =
              cx < -0.104 && cx > -0.145 && cy > 0.530 && cy < 0.615 && cz < -0.962 && fnz < 0.25;
            const isFrontRightBlink =
              cx < -0.148 && cx > -0.218 && cy > 0.895 && cy < 0.980 && cz > 0.562 && cz < 0.605 && fnz > -0.25;

            const isHeadlightLens =
              Math.hypot(cx - 0.002, cy - 0.972) < 0.078 && cz > 0.626 && fnz > 0.66;

            // Entire K-Light cruiser front end (handlebars/"guidon", mirrors, gauge pod, forks, fender, headlight shell)
            const isSteerTri =
              (cy > 0.94 && cz > 0.30 && Math.abs(cx) > 0.12) ||
              (cy > 0.97 && cz > 0.36) ||
              (cy > 0.24 && cz > 0.44) ||
              (cy > 0.82 && cz > 0.41 && Math.abs(cx) < 0.14);

            if (isStopLens) {
              stopLampTris.push(ia, ib, ic);
            } else if (isRearLeftBlink) {
              leftBlinkTris.push(ia, ib, ic);
            } else if (isFrontLeftBlink) {
              frontLeftBlinkTris.push(ia, ib, ic);
            } else if (isRearRightBlink) {
              rightBlinkTris.push(ia, ib, ic);
            } else if (isFrontRightBlink) {
              frontRightBlinkTris.push(ia, ib, ic);
            } else if (isHeadlightLens) {
              headlightTris.push(ia, ib, ic);
            } else if (isSteerTri) {
              steerTris.push(ia, ib, ic);
            } else {
              bodyTris.push(ia, ib, ic);
            }
          }

          if (bodyTris.length > 0) {
            const mBody = new THREE.Mesh(
              buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, bodyTris),
              node.material,
            );
            mBody.castShadow = true;
            mBody.receiveShadow = true;
            bodyGroup.add(mBody);
          }

          if (steerTris.length > 0) {
            const mSteer = new THREE.Mesh(
              trackGeo(buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, steerTris)),
              node.material,
            );
            mSteer.castShadow = true;
            mSteer.receiveShadow = true;
            klightSteerAccessories.add(mSteer);
          }

          const cloneLampMaterial = (
            emissiveHex: number,
            initialIntensity: number,
            bucket: THREE.MeshStandardMaterial[],
          ): THREE.Material | THREE.Material[] => {
            const makeCloned = (src: THREE.Material): THREE.Material => {
              if (src instanceof THREE.MeshStandardMaterial) {
                const cloned = src.clone();
                cloned.emissive = new THREE.Color(emissiveHex);
                cloned.emissiveIntensity = initialIntensity;
                if (cloned instanceof THREE.MeshPhysicalMaterial) {
                  cloned.clearcoat = 0.9;
                  cloned.clearcoatRoughness = 0.04;
                  cloned.reflectivity = 0.95;
                  cloned.envMapIntensity = 1.4;
                }
                cloned.needsUpdate = true;
                bucket.push(cloned);
                return cloned;
              }
              return src;
            };
            return Array.isArray(node.material) ? node.material.map(makeCloned) : makeCloned(node.material);
          };

          if (stopLampTris.length > 0) {
            const mStop = new THREE.Mesh(
              buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, stopLampTris),
              cloneLampMaterial(0xff1414, 0.72, klightStopMats),
            );
            bodyGroup.add(mStop);
          }

          if (leftBlinkTris.length > 0) {
            const mLeft = new THREE.Mesh(
              buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, leftBlinkTris),
              cloneLampMaterial(0xff9200, 0.0, klightLeftBlinkMats),
            );
            bodyGroup.add(mLeft);
          }

          if (frontLeftBlinkTris.length > 0) {
            const mFrontLeft = new THREE.Mesh(
              trackGeo(buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, frontLeftBlinkTris)),
              cloneLampMaterial(0xff9200, 0.0, klightLeftBlinkMats),
            );
            klightSteerAccessories.add(mFrontLeft);
          }

          if (rightBlinkTris.length > 0) {
            const mRight = new THREE.Mesh(
              buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, rightBlinkTris),
              cloneLampMaterial(0xff9200, 0.0, klightRightBlinkMats),
            );
            bodyGroup.add(mRight);
          }

          if (frontRightBlinkTris.length > 0) {
            const mFrontRight = new THREE.Mesh(
              trackGeo(buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, frontRightBlinkTris)),
              cloneLampMaterial(0xff9200, 0.0, klightRightBlinkMats),
            );
            klightSteerAccessories.add(mFrontRight);
          }

          if (headlightTris.length > 0) {
            const mHead = new THREE.Mesh(
              trackGeo(buildBodyGeo(vertCount, bakedPositions, bakedNormals, srcGeo, headlightTris)),
              cloneLampMaterial(0xffc670, 0.0, klightHeadlightMats),
            );
            klightSteerAccessories.add(mHead);
          }

        });

        // Procedural Cruiser Tire Tread & Sidewall Texture (seamless 360° wrap)
        const tireCanvas = document.createElement('canvas');
        tireCanvas.width = 512;
        tireCanvas.height = 256;
        const tCtx = tireCanvas.getContext('2d')!;
        tCtx.fillStyle = '#1b1e23';
        tCtx.fillRect(0, 0, 512, 256);

        // Dark sidewall bands + faint mold rib
        tCtx.fillStyle = '#15171c';
        tCtx.fillRect(0, 0, 512, 64);
        tCtx.fillRect(0, 192, 512, 64);

        tCtx.strokeStyle = '#252932';
        tCtx.lineWidth = 2;
        tCtx.beginPath();
        tCtx.moveTo(0, 52);
        tCtx.lineTo(512, 52);
        tCtx.moveTo(0, 204);
        tCtx.lineTo(512, 204);
        tCtx.stroke();

        // Center circumferential cruiser water-shedding groove
        tCtx.fillStyle = '#0c0e11';
        tCtx.fillRect(0, 125, 512, 6);

        // 22 angled cruiser V-sipes around circumference (seamless periodic)
        const treads = 22;
        const stepX = 512 / treads;
        for (let i = -1; i <= treads + 1; i += 1) {
          const x0 = i * stepX;
          tCtx.strokeStyle = '#0c0e11';
          tCtx.lineWidth = 4.5;
          tCtx.lineCap = 'round';
          tCtx.beginPath();
          tCtx.moveTo(x0, 123);
          tCtx.lineTo(x0 + stepX * 0.65, 76);
          tCtx.moveTo(x0 + stepX * 0.5, 133);
          tCtx.lineTo(x0 + stepX * 1.15, 180);
          tCtx.stroke();

          // Subtle sidewall speed ribs
          tCtx.strokeStyle = 'rgba(42, 47, 56, 0.5)';
          tCtx.lineWidth = 2;
          tCtx.beginPath();
          tCtx.moveTo(x0, 22);
          tCtx.lineTo(x0 + 4, 46);
          tCtx.moveTo(x0, 234);
          tCtx.lineTo(x0 + 4, 210);
          tCtx.stroke();
        }

        // Tiny authentic tire-balance dot on sidewall for subtle spin cue
        tCtx.fillStyle = '#6c7482';
        tCtx.beginPath();
        tCtx.arc(128, 38, 3, 0, Math.PI * 2);
        tCtx.arc(128, 218, 3, 0, Math.PI * 2);
        tCtx.fill();

        klightTireTex = new THREE.CanvasTexture(tireCanvas);
        klightTireTex.wrapS = THREE.RepeatWrapping;
        klightTireTex.colorSpace = THREE.SRGBColorSpace;
        klightTireTex.anisotropy = isSoftwareGl ? 2 : 8;

        const klightTireMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: klightTireTex,
            roughness: 0.84,
            metalness: 0.04,
          }),
        );
        const klightAlloyMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(customization.rimColor),
            roughness: 0.25,
            metalness: 0.78,
          }),
        );
        rimMaterials.push(klightAlloyMat);

        const klightLipAccentMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xd9e0eb,
            roughness: 0.16,
            metalness: 0.92,
          }),
        );
        const klightRotorMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xbcc4cf,
            roughness: 0.22,
            metalness: 0.92,
          }),
        );
        const klightCarrierMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0x20252e,
            roughness: 0.38,
            metalness: 0.65,
          }),
        );

        const createKLightCruiserWheel = (
          outerR: number,
          tireW: number,
          rimR: number,
          discSide: -1 | 1,
          discR: number,
          includeSprocket: boolean,
        ): THREE.Group => {
          const wg = new THREE.Group();
          const hw = tireW * 0.5;
          const rimHW = hw * 0.84;

          // 1. Sculpted Radial Cruiser Tire (LatheGeometry rotated onto X axle)
          const tirePts = [
            new THREE.Vector2(rimR - 0.008, -rimHW),
            new THREE.Vector2(rimR + (outerR - rimR) * 0.42, -hw * 0.94),
            new THREE.Vector2(rimR + (outerR - rimR) * 0.76, -hw),
            new THREE.Vector2(outerR - 0.015, -hw * 0.66),
            new THREE.Vector2(outerR - 0.003, -hw * 0.26),
            new THREE.Vector2(outerR, 0),
            new THREE.Vector2(outerR - 0.003, hw * 0.26),
            new THREE.Vector2(outerR - 0.015, hw * 0.66),
            new THREE.Vector2(rimR + (outerR - rimR) * 0.76, hw),
            new THREE.Vector2(rimR + (outerR - rimR) * 0.42, hw * 0.94),
            new THREE.Vector2(rimR - 0.008, rimHW),
          ];
          const tireGeo = trackGeo(new THREE.LatheGeometry(tirePts, 72));
          tireGeo.rotateZ(Math.PI / 2);
          const tireMesh = new THREE.Mesh(tireGeo, klightTireMat);
          tireMesh.castShadow = true;
          tireMesh.receiveShadow = true;
          wg.add(tireMesh);

          // 2. Stepped Satin-Black Alloy Rim Barrel + CNC Machined Outer Lip Pinstripe
          const rimPts = [
            new THREE.Vector2(rimR - 0.018, -rimHW * 0.65),
            new THREE.Vector2(rimR - 0.014, -rimHW * 0.98),
            new THREE.Vector2(rimR + 0.004, -rimHW),
            new THREE.Vector2(rimR + 0.004, rimHW),
            new THREE.Vector2(rimR - 0.014, rimHW * 0.98),
            new THREE.Vector2(rimR - 0.018, rimHW * 0.65),
          ];
          const rimBarrelGeo = trackGeo(new THREE.LatheGeometry(rimPts, 72));
          rimBarrelGeo.rotateZ(Math.PI / 2);
          const rimBarrel = new THREE.Mesh(rimBarrelGeo, klightAlloyMat);
          rimBarrel.castShadow = true;
          wg.add(rimBarrel);

          // Twin thin machined alloy pinstripes along outer rim lip
          const pinGeo = trackGeo(new THREE.TorusGeometry(rimR + 0.002, 0.0022, 14, 72));
          for (const side of [-1, 1]) {
            const pin = new THREE.Mesh(pinGeo, klightLipAccentMat);
            pin.rotation.y = Math.PI / 2;
            pin.position.x = side * (rimHW * 0.94);
            wg.add(pin);
          }

          // 3. Machined Center Hub + 5 Chrome Flange Bolts + Valve Stem
          const hubW = Math.min(tireW * 0.88, 0.115);
          const hubMesh = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.052, 0.052, hubW, 40)),
            klightAlloyMat,
          );
          hubMesh.rotation.z = Math.PI / 2;
          wg.add(hubMesh);

          const axleCap = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.022, 0.022, hubW + 0.012, 28)),
            klightLipAccentMat,
          );
          axleCap.rotation.z = Math.PI / 2;
          wg.add(axleCap);

          const boltGeo = trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 6));
          for (const side of [-1, 1]) {
            for (let b = 0; b < 5; b += 1) {
              const ba = (b / 5) * Math.PI * 2;
              const bolt = new THREE.Mesh(boltGeo, klightLipAccentMat);
              bolt.rotation.z = Math.PI / 2;
              bolt.position.set(
                side * (hubW * 0.5 + 0.002),
                Math.sin(ba) * 0.036,
                Math.cos(ba) * 0.036,
              );
              wg.add(bolt);
            }
          }

          const valveStem = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.0028, 0.0032, 0.016, 8)),
            klightLipAccentMat,
          );
          valveStem.position.set(rimHW * 0.25, rimR - 0.022, 0);
          valveStem.rotation.z = -0.35;
          wg.add(valveStem);

          // 4. 10 Cast-Alloy Cruiser Split-V Spokes (5 V-pairs seated flush from hub to rim)
          const rInner = 0.046;
          const rOuter = rimR - 0.008;
          const spokeDy = rOuter - rInner;
          const spokeDz = 0.032; // +32mm outer splay per branch from hub root to rim seat
          const spokeLen = Math.hypot(spokeDy, spokeDz) + 0.008;
          const spokeGeo = trackGeo(
            new THREE.BoxGeometry(Math.min(0.022, tireW * 0.24), spokeLen, 0.0135),
          );
          for (let i = 0; i < 5; i += 1) {
            const baseAngle = (i / 5) * Math.PI * 2;
            for (const branch of [-1, 1]) {
              const spokePivot = new THREE.Group();
              spokePivot.rotation.x = baseAngle;
              const sp = new THREE.Mesh(spokeGeo, klightAlloyMat);
              const zRoot = branch * 0.012;
              const zTip = branch * (0.012 + spokeDz);
              sp.position.set(0, (rInner + rOuter) * 0.5, (zRoot + zTip) * 0.5);
              sp.rotation.x = Math.atan2(zTip - zRoot, spokeDy);
              sp.castShadow = true;
              spokePivot.add(sp);
              wg.add(spokePivot);
            }
          }

          // 5. Slotted Stainless Brake Disc Rotor + Carrier
          const discX = discSide * Math.min(hw + 0.004, hubW * 0.5 + 0.004);
          const rotorGroup = new THREE.Group();
          rotorGroup.position.x = discX;

          const carrier = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(discR * 0.68, discR * 0.68, 0.005, 44)),
            klightCarrierMat,
          );
          carrier.rotation.z = Math.PI / 2;
          rotorGroup.add(carrier);

          const frictionRingGeo = trackGeo(new THREE.RingGeometry(discR * 0.66, discR, 36));
          const rotorTrack = new THREE.Mesh(frictionRingGeo, klightRotorMat);
          rotorTrack.rotation.y = Math.PI / 2;
          rotorTrack.position.x = discSide * 0.0028;
          rotorGroup.add(rotorTrack);

          const rotorTrackBack = new THREE.Mesh(frictionRingGeo, klightRotorMat);
          rotorTrackBack.rotation.y = -Math.PI / 2;
          rotorTrackBack.position.x = -discSide * 0.0028;
          rotorGroup.add(rotorTrackBack);

          const rotorEdge = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(discR, discR, 0.0055, 64, 1, true)),
            klightRotorMat,
          );
          rotorEdge.rotation.z = Math.PI / 2;
          rotorGroup.add(rotorEdge);

          // 10 crisp radial cooling slot accents on the steel brake track so rotor spin is sharp
          const slotGeo = trackGeo(new THREE.BoxGeometry(0.007, 0.018, 0.006));
          for (let s = 0; s < 10; s += 1) {
            const sa = (s / 10) * Math.PI * 2;
            const slot = new THREE.Mesh(slotGeo, klightCarrierMat);
            slot.position.set(0, Math.sin(sa) * (discR * 0.83), Math.cos(sa) * (discR * 0.83));
            slot.rotation.x = sa + 0.3;
            rotorGroup.add(slot);
          }
          wg.add(rotorGroup);

          // 6. Optional Rear Chain Drive Sprocket on opposite left side
          if (includeSprocket) {
            const spkX = -discSide * Math.min(hw + 0.002, hubW * 0.5 + 0.002);
            const spk = new THREE.Mesh(
              trackGeo(new THREE.CylinderGeometry(0.106, 0.106, 0.006, 48)),
              klightCarrierMat,
            );
            spk.rotation.z = Math.PI / 2;
            spk.position.x = spkX;
            wg.add(spk);

            const spkTeethRing = new THREE.Mesh(
              trackGeo(new THREE.TorusGeometry(0.108, 0.004, 12, 56)),
              klightLipAccentMat,
            );
            spkTeethRing.rotation.y = Math.PI / 2;
            spkTeethRing.position.x = spkX;
            wg.add(spkTeethRing);
          }

          return wg;
        };

        const frontWheelGroupGltf = createKLightCruiserWheel(
          FRONT_TIRE_R,
          0.098,
          0.214,
          -1,
          0.144,
          false,
        );
        frontWheelGroupGltf.position.set(0, FRONT_AXLE_Y, FRONT_AXLE_Z);

        const rearWheelGroupGltf = createKLightCruiserWheel(
          REAR_TIRE_R,
          0.162,
          0.188,
          1,
          0.118,
          true,
        );
        rearWheelGroupGltf.position.set(0, REAR_AXLE_Y, REAR_AXLE_Z);

        modelWrapper.add(bodyGroup);
        klightSteerAccessories.add(frontWheelGroupGltf);
        modelWrapper.add(rearWheelGroupGltf);
        gltfFrontWheelPivot = frontWheelGroupGltf;
        gltfRearWheelPivot = rearWheelGroupGltf;
        loadedGltfRoot = modelWrapper;
        chassisGroup.add(modelWrapper);

        // Hide procedural fallback body once real GLB model is mounted
        for (const child of proceduralMeshes) {
          child.visible = false;
        }
      })
      .catch((err) => {
        console.warn(`Could not load GLTF model ${spec.gltfModelUrl}, keeping procedural rig:`, err);
      });
  }

  // Authentic slanted 7-segment LCD digit helper for the Keeway K-Light speedometer
  const SEVEN_SEG_MAP: Record<string, number[]> = {
    '0': [1, 1, 1, 1, 1, 1, 0],
    '1': [0, 1, 1, 0, 0, 0, 0],
    '2': [1, 1, 0, 1, 1, 0, 1],
    '3': [1, 1, 1, 1, 0, 0, 1],
    '4': [0, 1, 1, 0, 0, 1, 1],
    '5': [1, 0, 1, 1, 0, 1, 1],
    '6': [1, 0, 1, 1, 1, 1, 1],
    '7': [1, 1, 1, 0, 0, 0, 0],
    '8': [1, 1, 1, 1, 1, 1, 1],
    '9': [1, 1, 1, 1, 0, 1, 1],
  };

  const drawSevenSegDigit = (
    ctx: CanvasRenderingContext2D,
    digit: string,
    x: number,
    y: number,
    w: number,
    h: number,
    t: number,
    activeColor: string,
    ghostColor: string,
  ) => {
    const segs = SEVEN_SEG_MAP[digit] ?? [0, 0, 0, 0, 0, 0, 0];
    const halfH = h * 0.5;
    const g = t * 0.28;

    ctx.save();
    ctx.translate(x, y);
    ctx.transform(1, 0, -0.14, 1, 0, 0); // Authentic LCD italic slant

    const drawH = (sx: number, sy: number, sw: number, on: boolean) => {
      ctx.fillStyle = on ? activeColor : ghostColor;
      ctx.beginPath();
      ctx.moveTo(sx + t * 0.5, sy);
      ctx.lineTo(sx + sw - t * 0.5, sy);
      ctx.lineTo(sx + sw, sy + t * 0.5);
      ctx.lineTo(sx + sw - t * 0.5, sy + t);
      ctx.lineTo(sx + t * 0.5, sy + t);
      ctx.lineTo(sx, sy + t * 0.5);
      ctx.closePath();
      ctx.fill();
    };

    const drawV = (sx: number, sy: number, sh: number, on: boolean) => {
      ctx.fillStyle = on ? activeColor : ghostColor;
      ctx.beginPath();
      ctx.moveTo(sx + t * 0.5, sy);
      ctx.lineTo(sx + t, sy + t * 0.5);
      ctx.lineTo(sx + t, sy + sh - t * 0.5);
      ctx.lineTo(sx + t * 0.5, sy + sh);
      ctx.lineTo(sx, sy + sh - t * 0.5);
      ctx.lineTo(sx, sy + t * 0.5);
      ctx.closePath();
      ctx.fill();
    };

    // a (top), b (top-right), c (bottom-right), d (bottom), e (bottom-left), f (top-left), g (middle)
    drawH(g, 0, w - g * 2, segs[0] === 1);
    drawV(w - t, g, halfH - g * 1.4, segs[1] === 1);
    drawV(w - t, halfH + g * 0.4, halfH - g * 1.4, segs[2] === 1);
    drawH(g, h - t, w - g * 2, segs[3] === 1);
    drawV(0, halfH + g * 0.4, halfH - g * 1.4, segs[4] === 1);
    drawV(0, g, halfH - g * 1.4, segs[5] === 1);
    drawH(g, halfH - t * 0.5, w - g * 2, segs[6] === 1);

    ctx.restore();
  };

  const drawKlightLcd = (state: MotorcyclePhysicsState) => {
    if (!klightLcdCtx || !klightLcdTex) return;
    const ctx = klightLcdCtx;
    const cx = 256;
    const cy = 256;
    const R = 248;

    ctx.clearRect(0, 0, 512, 512);

    // 1. Vivid Electric Cyan-Blue Backlight Gradient (faithful to Keeway K-Light photo)
    const bgGrad = ctx.createRadialGradient(cx, cy - 16, 20, cx, cy, R);
    bgGrad.addColorStop(0.0, '#78f5ff');
    bgGrad.addColorStop(0.45, '#1ed2ff');
    bgGrad.addColorStop(0.78, '#009cff');
    bgGrad.addColorStop(0.95, '#005fd6');
    bgGrad.addColorStop(1.0, '#002868');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dark bezel inner shadow
    ctx.strokeStyle = 'rgba(0, 12, 34, 0.72)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 4, 0, Math.PI * 2);
    ctx.stroke();

    // 2. Curved Segmented RPM Bar-Graph Arc (1..12 x1000 r/min)
    const startDeg = 142;
    const spanDeg = 256;
    const totalBars = 24;
    const rpmNorm = Math.min(1, Math.max(0, state.rpm / spec.maxRpm));
    const litBars = Math.round(rpmNorm * totalBars);
    const outerArcR = 224;
    const innerArcR = 194;

    ctx.strokeStyle = 'rgba(3, 30, 62, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, outerArcR + 4, (startDeg * Math.PI) / 180, ((startDeg + spanDeg) * Math.PI) / 180);
    ctx.stroke();

    for (let i = 0; i < totalBars; i += 1) {
      const a0 = ((startDeg + (i / totalBars) * spanDeg + 1.2) * Math.PI) / 180;
      const a1 = ((startDeg + ((i + 1) / totalBars) * spanDeg - 1.2) * Math.PI) / 180;
      const isLit = i < litBars;
      ctx.beginPath();
      ctx.arc(cx, cy, outerArcR, a0, a1);
      ctx.arc(cx, cy, innerArcR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = isLit ? '#041f3f' : 'rgba(4, 34, 68, 0.13)';
      ctx.fill();
    }

    // RPM scale numbers 1 .. 12 inside the arc
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelR = 168;
    for (let n = 1; n <= 12; n += 1) {
      const frac = n / 12;
      const rad = ((startDeg + frac * spanDeg) * Math.PI) / 180;
      const lx = cx + Math.cos(rad) * labelR;
      const ly = cy + Math.sin(rad) * labelR;
      ctx.fillText(String(n), lx, ly);
    }

    // Micro RPM legend below "6"
    ctx.fillStyle = 'rgba(3, 30, 60, 0.78)';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('x1000 r/min', cx, 126);

    // 3. Upper-Center Trip / Odometer LCD Readout (e.g., 2695.2 km)
    const odoVal = (2695.0 + state.distanceTraveledKm).toFixed(1);
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 25px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(odoVal, cx - 8, 160);
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(useMetricUnit ? 'km' : 'mi', cx + 62, 163);

    // 4. Giant Crisp 7-Segment Digital Speed Readout (Fixed right-aligned 3-digit LCD matrix so digits never shift)
    const speedVal = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    const digitW = 54;
    const digitH = 104;
    const digitGap = 14;
    const digitThick = 11.5;
    const ghost = 'rgba(3, 32, 64, 0.08)';
    const ink = '#031c36';

    const hundreds = speedVal >= 100 ? String(Math.floor(speedVal / 100) % 10) : '';
    const tens = speedVal >= 10 ? String(Math.floor(speedVal / 10) % 10) : '';
    const units = String(speedVal % 10);
    const slots = [hundreds, tens, units];

    // Anchor 3 slots cleanly across dial center (for 0..99, center the 2 main slots nicely; 1xx extends naturally left)
    const twoDigitW = 2 * digitW + digitGap;
    const tensX = cx - twoDigitW * 0.5 + 8;
    const slotXs = [tensX - (digitW + digitGap), tensX, tensX + digitW + digitGap];
    const digitY = 192;
    for (let s = 0; s < 3; s += 1) {
      drawSevenSegDigit(ctx, slots[s], slotXs[s], digitY, digitW, digitH, digitThick, ink, ghost);
    }

    // Speed unit label neatly beneath speed digits
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(useMetricUnit ? 'km/h' : 'mph', cx, 322);

    // Compact fuel bar on lower-left and gear indicator on lower-right cleanly above crescent
    const fuelSegs = 5;
    const litFuel = Math.max(1, Math.round((state.fuelPercent / 100) * fuelSegs));
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('F', 124, 322);
    for (let f = 0; f < fuelSegs; f += 1) {
      ctx.fillStyle = f < litFuel ? '#042040' : 'rgba(4, 34, 68, 0.14)';
      ctx.fillRect(136 + f * 11, 316, 8, 11);
    }

    const gearText = state.speedMs < 0.4 && state.throttleApplied < 0.05 ? 'N' : String(state.gear);
    ctx.fillStyle = '#042040';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(gearText, 362, 322);

    // 5. Recessed Matte-Black Lower Crescent Housing (with trip button + glowing cyan-white LED!)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R - 4, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#070d18';
    ctx.beginPath();
    ctx.moveTo(96, 468);
    ctx.lineTo(156, 388);
    ctx.quadraticCurveTo(cx, 360, 356, 388);
    ctx.lineTo(416, 468);
    ctx.lineTo(416, 512);
    ctx.lineTo(96, 512);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 140, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Small rubber trip-reset button in lower center
    ctx.fillStyle = '#151c28';
    ctx.beginPath();
    ctx.arc(cx, 434, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#273245';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Bright glowing indicator LEDs in lower crescent (cyan-blue indicator + green Neutral "N" glow when in Neutral!)
    const ledX = 182;
    const ledY = 408;
    const ledHalo = ctx.createRadialGradient(ledX, ledY, 4, ledX, ledY, 42);
    ledHalo.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    ledHalo.addColorStop(0.28, 'rgba(155, 245, 255, 0.95)');
    ledHalo.addColorStop(0.58, 'rgba(0, 180, 255, 0.55)');
    ledHalo.addColorStop(1.0, 'rgba(0, 140, 255, 0.0)');
    ctx.fillStyle = ledHalo;
    ctx.beginPath();
    ctx.arc(ledX, ledY, 42, 0, Math.PI * 2);
    ctx.fill();

    if (gearText === 'N') {
      const nX = 294;
      const nY = 422;
      const nHalo = ctx.createRadialGradient(nX, nY, 3, nX, nY, 30);
      nHalo.addColorStop(0.0, 'rgba(235, 255, 240, 1.0)');
      nHalo.addColorStop(0.32, 'rgba(42, 245, 115, 0.95)');
      nHalo.addColorStop(0.7, 'rgba(10, 195, 72, 0.42)');
      nHalo.addColorStop(1.0, 'rgba(0, 150, 50, 0.0)');
      ctx.fillStyle = nHalo;
      ctx.beginPath();
      ctx.arc(nX, nY, 30, 0, Math.PI * 2);
      ctx.fill();
    }

    if (currentHeadlightMode !== 'off') {
      const hX = 224;
      const hY = 408;
      const isHigh = currentHeadlightMode === 'high';
      const hHalo = ctx.createRadialGradient(hX, hY, 2, hX, hY, 22);
      hHalo.addColorStop(0.0, isHigh ? 'rgba(215, 242, 255, 1.0)' : 'rgba(255, 240, 195, 1.0)');
      hHalo.addColorStop(0.45, isHigh ? 'rgba(56, 189, 248, 0.85)' : 'rgba(245, 188, 66, 0.72)');
      hHalo.addColorStop(1.0, 'rgba(0, 120, 255, 0.0)');
      ctx.fillStyle = hHalo;
      ctx.beginPath();
      ctx.arc(hX, hY, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Turn signal indicator arrows (Clignotants) flanking the lower crescent
    const leftArrowLit =
      state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
    const rightArrowLit =
      state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');

    const drawDashArrow = (ax: number, ay: number, dir: -1 | 1, lit: boolean) => {
      ctx.save();
      if (lit) {
        const g = ctx.createRadialGradient(ax, ay, 2, ax, ay, 22);
        g.addColorStop(0, 'rgba(255, 215, 80, 0.95)');
        g.addColorStop(0.5, 'rgba(255, 145, 0, 0.45)');
        g.addColorStop(1, 'rgba(255, 130, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ax, ay, 22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = lit ? '#ffbe2e' : 'rgba(120, 150, 180, 0.18)';
      ctx.beginPath();
      ctx.moveTo(ax + dir * 12, ay);
      ctx.lineTo(ax - dir * 2, ay - 9);
      ctx.lineTo(ax - dir * 2, ay - 4);
      ctx.lineTo(ax - dir * 11, ay - 4);
      ctx.lineTo(ax - dir * 11, ay + 4);
      ctx.lineTo(ax - dir * 2, ay + 4);
      ctx.lineTo(ax - dir * 2, ay + 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawDashArrow(142, 412, -1, leftArrowLit);
    drawDashArrow(370, 412, 1, rightArrowLit);

    ctx.restore();

    klightLcdTex.needsUpdate = true;
  };

  let tftTimer = 0;
  let lastKlightSpeed = -1;
  let lastKlightBars = -1;
  let lastKlightGear = '';
  let lastKlightOdo = '';
  let lastKlightBlinkKey = '';
  let currentHeadlightMode: HeadlightMode = 'off';

  const drawTft = (state: MotorcyclePhysicsState) => {
    tftCtx.fillStyle = '#090d14';
    tftCtx.fillRect(0, 0, 256, 128);

    // Top RPM bar
    const rpmFrac = Math.min(1, state.rpm / spec.maxRpm);
    const barW = 224;
    tftCtx.fillStyle = '#1b2433';
    tftCtx.fillRect(16, 14, barW, 14);
    tftCtx.fillStyle = state.rpm > spec.redlineRpm * 0.9 ? '#ef4444' : '#f59e0b';
    tftCtx.fillRect(16, 14, barW * rpmFrac, 14);

    // Digital speed
    tftCtx.fillStyle = '#f8fafc';
    tftCtx.font = 'bold 54px monospace';
    tftCtx.textAlign = 'left';
    const spd = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    tftCtx.fillText(String(spd).padStart(3, '0'), 18, 92);

    tftCtx.fillStyle = '#94a3b8';
    tftCtx.font = 'bold 14px sans-serif';
    tftCtx.fillText(useMetricUnit ? 'KM/H' : 'MPH', 18, 112);

    // Gear badge
    tftCtx.fillStyle = '#0ea5e9';
    tftCtx.fillRect(184, 42, 54, 58);
    tftCtx.fillStyle = '#090d14';
    tftCtx.font = 'bold 42px monospace';
    tftCtx.textAlign = 'center';
    tftCtx.fillText(state.gear === 0 ? 'N' : String(state.gear), 211, 86);

    // Fuel bar bottom right
    tftCtx.fillStyle = '#1e293b';
    tftCtx.fillRect(114, 108, 124, 8);
    tftCtx.fillStyle = state.fuelPercent < 20 ? '#ef4444' : '#10b981';
    tftCtx.fillRect(114, 108, (124 * state.fuelPercent) / 100, 8);

    tftTex.needsUpdate = true;
  };

  const setMirrorTexture = (texture: THREE.Texture | null) => {
    if (texture) {
      mirrorGlassMat.map = texture;
      mirrorGlassMat.emissiveMap = texture;
      mirrorGlassMat.emissive.setHex(0xffffff);
      mirrorGlassMat.emissiveIntensity = 0.85;
      mirrorGlassMat.color.setHex(0x8fa6ba);
      mirrorGlassMat.metalness = 0.25;
      mirrorGlassMat.roughness = 0.06;
    } else {
      mirrorGlassMat.map = null;
      mirrorGlassMat.emissiveMap = null;
      mirrorGlassMat.emissiveIntensity = 0;
      mirrorGlassMat.color.setHex(0xd9e8f5);
      mirrorGlassMat.metalness = 0.92;
      mirrorGlassMat.roughness = 0.05;
    }
    mirrorGlassMat.needsUpdate = true;
  };

  const setSpeedUnit = (useMetric: boolean) => {
    useMetricUnit = useMetric;
    lastKlightSpeed = -1;
  };

  const applyCustomization = (custom: BikeCustomization) => {
    activeKlightFinish = custom.finish;
    const primary = new THREE.Color(custom.primaryColor);
    const rim = new THREE.Color(custom.rimColor);
    for (const pm of paintMaterials) {
      pm.color.copy(primary);
      applyFinishToClearCoat(pm, custom.finish);
    }
    for (const km of klightGlbMats) {
      applyKlightFinish(km, custom.finish);
    }
    for (const rm of rimMaterials) {
      rm.color.copy(rim);
      rm.needsUpdate = true;
    }
  };

  const updateFromPhysics = (
    state: MotorcyclePhysicsState,
    isNightOrTunnel: boolean,
    headlightMode: HeadlightMode = 'off',
    nightFactor?: number,
  ) => {
    currentHeadlightMode = headlightMode;
    const darkAmt = nightFactor ?? (isNightOrTunnel ? 1 : 0);

    root.position.set(state.x, state.y, state.z);
    root.rotation.set(0, state.heading, 0);

    // Chassis pitch + lean + suspension ride height
    const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.045;
    chassisGroup.position.y = rideHeightOffset;
    chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

    // Steering & front fork compression (both procedural AND K-Light real handlebars/forks/headlight/front wheel!)
    steeringGroup.rotation.y = state.steerAngle;
    if (gltfSteeringPivot) {
      gltfSteeringPivot.rotation.y = state.steerAngle;
    }
    forkAssembly.position.y = state.suspensionFront * spec.suspensionTravel * 0.45;

    // Rear swingarm articulation
    swingarmGroup.rotation.x = state.suspensionRear * 0.14;

    // Wheel spin (both procedural wheels AND K-Light segmented GLB wheel pivots!)
    frontWheelGroup.rotation.x = state.wheelSpinRad;
    rearWheelGroup.rotation.x = state.wheelSpinRad;
    if (gltfFrontWheelPivot) {
      gltfFrontWheelPivot.rotation.x = state.wheelSpinRad * (0.32 / 0.323);
    }
    if (gltfRearWheelPivot) {
      gltfRearWheelPivot.rotation.x = state.wheelSpinRad * (0.32 / 0.296);
    }

    // Brake light glow ("Feu de stop": bright red when braking, brighter tail lamp when headlights on)
    const isBraking = state.brakeApplied > 0.05;
    const tailOn = headlightMode !== 'off' || darkAmt > 0.3;
    const stopEmissive = isBraking ? 4.4 : tailOn ? 1.75 : 0.72;
    brakeLightMat.emissiveIntensity = stopEmissive;
    for (let i = 0; i < klightStopMats.length; i += 1) {
      klightStopMats[i].emissiveIntensity = stopEmissive;
    }
    brakeHaloMat.opacity = isBraking
      ? Math.min(0.92, 0.46 + state.brakeApplied * 0.46)
      : tailOn
        ? 0.28
        : 0.08;
    brakePointLight.intensity = isBraking ? 4.0 * state.brakeApplied : tailOn ? 0.9 : 0.15;

    // Left / Right / Hazard Clignotants (Amber Turn Signals)
    const leftBlinkOn =
      state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
    const rightBlinkOn =
      state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');
    leftBlinkerMat.emissiveIntensity = leftBlinkOn ? 3.8 : 0.06;
    for (let i = 0; i < klightLeftBlinkMats.length; i += 1) {
      klightLeftBlinkMats[i].emissiveIntensity = leftBlinkOn ? 3.8 : 0.0;
    }
    leftBlinkerHaloMat.opacity = leftBlinkOn ? 0.74 : 0.0;
    rightBlinkerMat.emissiveIntensity = rightBlinkOn ? 3.8 : 0.06;
    for (let i = 0; i < klightRightBlinkMats.length; i += 1) {
      klightRightBlinkMats[i].emissiveIntensity = rightBlinkOn ? 3.8 : 0.0;
    }
    rightBlinkerHaloMat.opacity = rightBlinkOn ? 0.74 : 0.0;

    // Bike-specific Headlight (3200K warm halogen emitted directly from real klight.glb round glass)
    lampRig.update(headlightMode, darkAmt, state.isInTunnel);
    const hlEmissive =
      headlightMode === 'high' ? 4.4 : headlightMode === 'low' ? 2.8 : 0.0;
    headlightMat.emissiveIntensity = hlEmissive;
    for (let i = 0; i < klightHeadlightMats.length; i += 1) {
      klightHeadlightMats[i].emissiveIntensity = hlEmissive;
    }

    // Update live dashboard gauges immediately whenever speed/RPM/gear/blinker/light changes
    tftTimer += 1;
    if (klightLcdCtx) {
      const kSpeed = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
      const kBars = Math.round(Math.min(1, Math.max(0, state.rpm / spec.maxRpm)) * 24);
      const kGear = state.speedMs < 0.4 && state.throttleApplied < 0.05 ? 'N' : String(state.gear);
      const kOdo = (2695.0 + state.distanceTraveledKm).toFixed(1);
      const kBlink = `${leftBlinkOn ? 1 : 0}${rightBlinkOn ? 1 : 0}${headlightMode}`;
      if (
        tftTimer === 1 ||
        kSpeed !== lastKlightSpeed ||
        kBars !== lastKlightBars ||
        kGear !== lastKlightGear ||
        kOdo !== lastKlightOdo ||
        kBlink !== lastKlightBlinkKey
      ) {
        lastKlightSpeed = kSpeed;
        lastKlightBars = kBars;
        lastKlightGear = kGear;
        lastKlightOdo = kOdo;
        lastKlightBlinkKey = kBlink;
        drawKlightLcd(state);
      }
    }
    if (tftTimer === 1 || tftTimer % 5 === 0) {
      drawTft(state);
    }
  };

  return {
    root,
    chassisGroup,
    steeringGroup,
    frontWheelGroup,
    rearWheelGroup,
    swingarmGroup,
    headlightSpot,
    headlightTarget,
    headlightBeamMesh,
    brakeLightMat,
    headlightMat,
    paintMaterials,
    rimMaterials,
    setMirrorTexture,
    setSpeedUnit,
    updateFromPhysics,
    applyCustomization,
    dispose: () => {
      isDisposed = true;
      if (loadedGltfRoot) {
        loadedGltfRoot.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            node.geometry?.dispose();
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const m of mats) {
              m.dispose();
            }
          }
        });
      }
      lampRig.dispose();
      signalGlowTex.dispose();
      klightFuelCapTex?.dispose();
      klightMasterCylTex?.dispose();
      klightTireTex?.dispose();
      klightLcdTex?.dispose();
      tftTex.dispose();
      klightStopMats.forEach((m) => m.dispose());
      klightLeftBlinkMats.forEach((m) => m.dispose());
      klightRightBlinkMats.forEach((m) => m.dispose());
      klightHeadlightMats.forEach((m) => m.dispose());
      klightGlbMats.forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
