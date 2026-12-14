import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BikeCustomization, MotorcycleSpec } from '../../config/types';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';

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
  updateFromPhysics: (state: MotorcyclePhysicsState, isNightOrTunnel: boolean) => void;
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
      metalness: customization.finish === 'metallic' ? 0.68 : customization.finish === 'gloss' ? 0.2 : 0.15,
      roughness: customization.finish === 'matte' ? 0.62 : 0.18,
      clearcoat: customization.finish === 'matte' ? 0.08 : 1.0,
      clearcoatRoughness: 0.08,
    }),
  );
  paintMaterials.push(paintMat);

  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(customization.accentColor),
      map: textures.carbonMap,
      roughness: 0.36,
      metalness: 0.25,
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
      roughness: 0.1,
      clearcoat: 0.5,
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
    new THREE.MeshPhysicalMaterial({
      color: 0xd9e8f5,
      metalness: 1.0,
      roughness: 0.04,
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
      color: 0x7a1414,
      emissive: 0xff1515,
      emissiveIntensity: 0.15,
      roughness: 0.2,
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
      trackGeo(new THREE.TorusGeometry(tireMajor, tireTube, 18, 32)),
      tireMat,
    );
    tireMesh.rotation.y = Math.PI / 2;
    tireMesh.castShadow = true;
    tireMesh.receiveShadow = true;
    wg.add(tireMesh);

    // Outer rim barrel
    const rimRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(wheelRadius - tireTube * 1.15, 0.022, 10, 28)),
      rimMat,
    );
    rimRing.rotation.y = Math.PI / 2;
    wg.add(rimRing);

    // Hub
    const hub = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.058, 0.058, tireWidth * 0.72, 14)),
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
    const discGeo = trackGeo(new THREE.CylinderGeometry(0.155, 0.155, 0.008, 22));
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
    trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.39, 16)),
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
    trackGeo(new THREE.TubeGeometry(exhaustCurve, 20, 0.026, 10, false)),
    exhaustMat,
  );
  exhaustPipe.castShadow = true;
  chassisGroup.add(exhaustPipe);

  const muffler = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.048, 0.058, 0.44, 14)),
    exhaustMat,
  );
  muffler.position.set(0.23, 0.42, -0.66);
  muffler.rotation.x = Math.PI / 2 - 0.3;
  muffler.castShadow = true;
  chassisGroup.add(muffler);

  const mufflerTip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.049, 0.07, 14)),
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
    trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.52, 16)),
    paintMat,
  );
  tankCrown.rotation.x = Math.PI / 2;
  tankCrown.scale.set(1.12, 1, 0.72);
  tankCrown.position.set(0, 0.06, 0.0);
  tankCrown.castShadow = true;
  tankGroup.add(tankCrown);

  // Machined aluminum fuel filler cap
  const fuelCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.045, 0.048, 0.015, 16)),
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

  // LED Tail & Brake Light Bar
  const tailLight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.19, 0.045, 0.04)),
    brakeLightMat,
  );
  tailLight.position.set(0, 0.89, -0.95);
  chassisGroup.add(tailLight);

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
      trackGeo(new THREE.SphereGeometry(0.145, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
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
    trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.26, 10)),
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
      trackGeo(new THREE.CylinderGeometry(0.027, 0.025, 0.48, 12)),
      goldForkMat,
    );
    upperFork.position.set(side * 0.115, -0.18, 0);
    upperFork.castShadow = true;
    forkAssembly.add(upperFork);

    const lowerFork = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 12)),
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
      trackGeo(new THREE.CylinderGeometry(0.014, 0.014, barWidth * 0.46, 10)),
      frameMat,
    );
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = side * 0.16;
    bar.position.set(side * barWidth * 0.26, barHeight, -0.04);
    steeringGroup.add(bar);

    const grip = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.13, 10)),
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
      trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8)),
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

    const mirrorGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.105, 0.05)),
      mirrorGlassMat,
    );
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
      trackGeo(new THREE.CylinderGeometry(0.095, 0.075, 0.12, 20)),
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

  // Front Fender & Front Wheel attached to fork lower end
  const frontWheelGroup = createWheel(0.145, true);
  frontWheelGroup.position.set(0, -0.66, 0.0);
  forkAssembly.add(frontWheelGroup);

  const frontFender = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(wheelRadius + 0.025, 0.055, 8, 16, Math.PI * 0.48)),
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

  // --- Dynamic Headlight SpotLight & Subtle Volumetric Cone (Night / Tunnel) ---
  const headlightSpot = new THREE.SpotLight(0xfff4dc, 0, 75, Math.PI / 4.2, 0.52, 1.35);
  headlightSpot.position.set(0, 0.92, frontZ + 0.18);
  headlightSpot.castShadow = false; // Keep shadow casters strictly <= 1 sun light for 60fps
  chassisGroup.add(headlightSpot);

  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.25, frontZ + 22);
  chassisGroup.add(headlightTarget);
  headlightSpot.target = headlightTarget;

  const beamGeo = trackGeo(new THREE.ConeGeometry(2.6, 16, 16, 1, true));
  beamGeo.translate(0, -8, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff3d4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const headlightBeamMesh = new THREE.Mesh(beamGeo, beamMat);
  headlightBeamMesh.position.set(0, 0.9, frontZ + 0.22);
  headlightBeamMesh.rotation.x = 0.05;
  chassisGroup.add(headlightBeamMesh);

  // External Blender GLTF/GLB Asset Loader (e.g., Keeway K-Light 202 /models/klight.glb)
  if (spec.gltfModelUrl) {
    const loader = new GLTFLoader();
    loader.load(
      spec.gltfModelUrl,
      (gltf) => {
        if (isDisposed) return;

        const modelWrapper = new THREE.Group();
        const model = gltf.scene;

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

        // Enable shadows & crisp PBR reflections while preserving factory GLB textures
        model.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            node.castShadow = true;
            node.receiveShadow = true;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.envMapIntensity = 1.15;
                if (m.map) {
                  m.map.anisotropy = isSoftwareGl ? 2 : 8;
                  m.map.needsUpdate = true;
                }
                m.needsUpdate = true;
              }
            }
          }
        });

        modelWrapper.add(model);
        loadedGltfRoot = modelWrapper;
        chassisGroup.add(modelWrapper);

        // Hide procedural fallback body once real GLB model is mounted
        for (const child of proceduralMeshes) {
          child.visible = false;
        }
      },
      undefined,
      (err) => {
        console.warn(`Could not load GLTF model ${spec.gltfModelUrl}, keeping procedural rig:`, err);
      },
    );
  }

  let tftTimer = 0;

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
    tftCtx.fillText(String(Math.round(state.speedMs * 3.6)).padStart(3, '0'), 18, 92);

    tftCtx.fillStyle = '#94a3b8';
    tftCtx.font = 'bold 14px sans-serif';
    tftCtx.fillText('KM/H', 18, 112);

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

  const applyCustomization = (custom: BikeCustomization) => {
    const primary = new THREE.Color(custom.primaryColor);
    const rim = new THREE.Color(custom.rimColor);
    for (const pm of paintMaterials) {
      pm.color.copy(primary);
      pm.metalness = custom.finish === 'metallic' ? 0.68 : custom.finish === 'gloss' ? 0.2 : 0.14;
      pm.roughness = custom.finish === 'matte' ? 0.64 : 0.17;
      pm.clearcoat = custom.finish === 'matte' ? 0.08 : 1.0;
      pm.needsUpdate = true;
    }
    for (const rm of rimMaterials) {
      rm.color.copy(rim);
      rm.needsUpdate = true;
    }
  };

  const updateFromPhysics = (state: MotorcyclePhysicsState, isNightOrTunnel: boolean) => {
    root.position.set(state.x, state.y, state.z);
    root.rotation.set(0, state.heading, 0);

    // Chassis pitch + lean + suspension ride height
    const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.045;
    chassisGroup.position.y = rideHeightOffset;
    chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

    // Steering & front fork compression
    steeringGroup.rotation.y = state.steerAngle;
    forkAssembly.position.y = state.suspensionFront * spec.suspensionTravel * 0.45;

    // Rear swingarm articulation
    swingarmGroup.rotation.x = state.suspensionRear * 0.14;

    // Wheel spin
    frontWheelGroup.rotation.x = state.wheelSpinRad;
    rearWheelGroup.rotation.x = state.wheelSpinRad;

    // Brake light glow intensity (subtle when cruising, bright only when braking)
    brakeLightMat.emissiveIntensity = state.brakeApplied > 0.08 ? 2.8 : 0.15;

    // Motorcycle headlight kept turned off (clean dusk silhouette, no white beam cone)
    headlightMat.emissiveIntensity = isNightOrTunnel ? 0.6 : 0;
    headlightSpot.intensity = 0;
    beamMat.opacity = 0;
    headlightBeamMesh.visible = false;

    // Throttle TFT canvas redraw (~15 Hz) to keep CPU lean
    tftTimer += 1;
    if (tftTimer % 4 === 0) {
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
              if (m instanceof THREE.MeshStandardMaterial) {
                m.map?.dispose();
                m.metalnessMap?.dispose();
                m.roughnessMap?.dispose();
                m.normalMap?.dispose();
              }
              m.dispose();
            }
          }
        });
      }
      tftTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
