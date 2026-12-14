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
  setMirrorTexture: (texture: THREE.Texture | null) => void;
  setSpeedUnit: (useMetric: boolean) => void;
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
  // Plus authentic Keeway K-Light round electric-blue LCD speedometer & live reflective rétroviseurs
  // mounted directly on chassisGroup so they remain 100% visible in BOTH First-Person AND Third-Person!
  let klightLcdCanvas: HTMLCanvasElement | null = null;
  let klightLcdCtx: CanvasRenderingContext2D | null = null;
  let klightLcdTex: THREE.CanvasTexture | null = null;
  let useMetricUnit = true;

  if (spec.gltfModelUrl) {
    const klightCockpitGroup = new THREE.Group();
    klightCockpitGroup.name = 'KLightCockpitAccessories';
    chassisGroup.add(klightCockpitGroup);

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
      }),
    );

    const speedoPod = new THREE.Group();
    // Local +Z faces backward toward the rider (-Z in bike space), pitched upward 32° toward eyes
    speedoPod.position.set(0, 1.142, 0.454);
    speedoPod.rotation.order = 'YXZ';
    speedoPod.rotation.y = Math.PI;
    speedoPod.rotation.x = -0.54;
    klightCockpitGroup.add(speedoPod);

    // Deep machined matte-black cylindrical instrument housing
    const speedoBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.062, 0.056, 0.046, 36)),
      bezelMat,
    );
    speedoBody.rotation.x = Math.PI / 2;
    speedoBody.position.z = -0.021;
    speedoBody.castShadow = true;
    speedoPod.add(speedoBody);

    // Thick outer metallic circular bezel ring (matches K-Light photo silhouette)
    const speedoOuterBezel = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.058, 0.0085, 16, 40)),
      bezelMat,
    );
    speedoOuterBezel.position.z = 0.004;
    speedoPod.add(speedoOuterBezel);

    // Inner stepped black recess ring
    const speedoInnerRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0515, 0.0032, 12, 36)),
      innerBevelMat,
    );
    speedoInnerRing.position.z = 0.0035;
    speedoPod.add(speedoInnerRing);

    // Glowing electric-blue circular LCD display face
    const speedoDial = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.0525, 44)),
      lcdScreenMat,
    );
    speedoDial.position.z = 0.002;
    speedoPod.add(speedoDial);

    // Glossy protective curved glass cover catching real Mediterranean sun/sunset highlights
    const speedoGlass = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.0535, 36)),
      lcdGlassLensMat,
    );
    speedoGlass.position.z = 0.0065;
    speedoPod.add(speedoGlass);

    // Dual handlebar riser clamp bolts visual detail right below pod (subtle authenticity)
    const clampBracket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.042, 0.028, 0.018)),
      innerBevelMat,
    );
    clampBracket.position.set(0, -0.064, -0.014);
    speedoPod.add(clampBracket);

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
      klightCockpitGroup.add(mirrorPod);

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
    const bgGrad = ctx.createRadialGradient(cx, cy - 18, 22, cx, cy, R);
    bgGrad.addColorStop(0.0, '#72f4ff');
    bgGrad.addColorStop(0.45, '#1cd0ff');
    bgGrad.addColorStop(0.78, '#009cff');
    bgGrad.addColorStop(0.95, '#0062d6');
    bgGrad.addColorStop(1.0, '#002c6e');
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
    // Sweeps clockwise from 140° (7:40 o'clock) across top (270°) to 40° (4:20 o'clock) => 260° span
    const startDeg = 142;
    const spanDeg = 256;
    const totalBars = 24;
    const rpmNorm = Math.min(1, Math.max(0, state.rpm / spec.maxRpm));
    const litBars = Math.round(rpmNorm * totalBars);
    const outerArcR = 224;
    const innerArcR = 192;

    // Outer & inner hairline arc guide borders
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
      ctx.fillStyle = isLit ? '#041f3f' : 'rgba(4, 34, 68, 0.14)';
      ctx.fill();
    }

    // RPM scale numbers 1 .. 12 inside the arc
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelR = 166;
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
    ctx.fillText('x1000 r/min', cx, 128);

    // 3. Upper-Center Trip / Odometer LCD Readout (e.g., 2695.2 km)
    const odoVal = (2695.0 + state.distanceTraveledKm).toFixed(1);
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(odoVal, cx - 8, 165);
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(useMetricUnit ? 'km' : 'mi', cx + 64, 168);

    // 4. Giant Crisp 7-Segment Digital Speed Readout (Center)
    const speedVal = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    const speedStr = String(speedVal);
    const digitW = 54;
    const digitH = 104;
    const digitGap = 14;
    const digitThick = 11;
    const ghost = 'rgba(3, 32, 64, 0.08)';
    const ink = '#031d38';

    // Always position like real 3-digit K-Light LCD right-aligned in center window
    const startX = cx - (digitW * 3 + digitGap * 2) * 0.5 + 16;
    const digitY = 196;
    const padded = speedStr.padStart(3, ' ');
    for (let d = 0; d < 3; d += 1) {
      const ch = padded[d];
      const dx = startX + d * (digitW + digitGap);
      if (ch === ' ') {
        // Subtle unlit ghost 8 only on tens/hundreds if desired
        drawSevenSegDigit(ctx, ' ', dx, digitY, digitW, digitH, digitThick, ink, ghost);
      } else {
        drawSevenSegDigit(ctx, ch, dx, digitY, digitW, digitH, digitThick, ink, ghost);
      }
    }

    // Speed unit label + Gear indicator + compact fuel segments below speed
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(useMetricUnit ? 'km/h' : 'mph', cx + 68, 322);

    // Compact fuel bar on lower-left above crescent
    const fuelSegs = 6;
    const litFuel = Math.max(1, Math.round((state.fuelPercent / 100) * fuelSegs));
    ctx.fillStyle = '#042244';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('F', 124, 320);
    for (let f = 0; f < fuelSegs; f += 1) {
      ctx.fillStyle = f < litFuel ? '#042040' : 'rgba(4, 34, 68, 0.14)';
      ctx.fillRect(138 + f * 12, 313, 9, 13);
    }

    // Gear readout pill
    const gearText = state.speedMs < 0.4 && state.throttleApplied < 0.05 ? 'N' : String(state.gear);
    ctx.fillStyle = '#042040';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(gearText, cx - 2, 324);

    // 5. Recessed Matte-Black Lower Crescent Housing (with trip pin + glowing blue indicator LED!)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R - 4, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#080e1a';
    ctx.beginPath();
    ctx.moveTo(96, 468);
    ctx.lineTo(154, 386);
    ctx.quadraticCurveTo(cx, 356, 358, 386);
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

    // Bright glowing cyan-white status LED at bottom-left (~7:20 o'clock, exact match to user's photo!)
    const ledX = 180;
    const ledY = 408;
    const ledHalo = ctx.createRadialGradient(ledX, ledY, 4, ledX, ledY, 44);
    ledHalo.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    ledHalo.addColorStop(0.28, 'rgba(155, 245, 255, 0.95)');
    ledHalo.addColorStop(0.58, 'rgba(0, 180, 255, 0.55)');
    ledHalo.addColorStop(1.0, 'rgba(0, 140, 255, 0.0)');
    ctx.fillStyle = ledHalo;
    ctx.beginPath();
    ctx.arc(ledX, ledY, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    klightLcdTex.needsUpdate = true;
  };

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

    // Update live dashboard gauges (K-Light round blue LCD at ~20Hz, procedural TFT at ~15Hz)
    tftTimer += 1;
    if (klightLcdCtx && (tftTimer === 1 || tftTimer % 3 === 0)) {
      drawKlightLcd(state);
    }
    if (tftTimer === 1 || tftTimer % 4 === 0) {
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
      klightLcdTex?.dispose();
      tftTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
