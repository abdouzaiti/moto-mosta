import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BikeCustomization, MotorcycleSpec } from '../../config/types';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { BuiltMotorcycleRig } from './MotorcycleBuilder';

let cachedM1000RRTemplatePromise: Promise<THREE.Group> | null = null;

function loadM1000RRTemplate(url: string): Promise<THREE.Group> {
  if (!cachedM1000RRTemplatePromise) {
    cachedM1000RRTemplatePromise = new Promise<THREE.Group>((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          cachedM1000RRTemplatePromise = null;
          reject(err);
        },
      );
    });
  }
  return cachedM1000RRTemplatePromise;
}

/** Deep-clones a GLTF scene hierarchy with independent materials so live lights/mirrors/rims never bleed across instances. */
function cloneGlbRig(src: THREE.Group): THREE.Group {
  const cloned = src.clone(true);
  const matCache = new Map<THREE.Material, THREE.Material>();
  cloned.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      if (Array.isArray(node.material)) {
        node.material = node.material.map((m) => {
          const existing = matCache.get(m);
          if (existing) return existing;
          const copy = m.clone();
          matCache.set(m, copy);
          return copy;
        });
      } else if (node.material) {
        const existing = matCache.get(node.material);
        if (existing) {
          node.material = existing;
        } else {
          const copy = node.material.clone();
          matCache.set(node.material, copy);
          node.material = copy;
        }
      }
    }
  });
  return cloned;
}

/**
 * Loads the sculpted multi-part BMW M 1000 RR GLB asset (/models/m1000rr.glb)
 * containing the full articulated frame, tubular subframe, lofted fairings & tank,
 * swept carbon M aero winglets, gold USD forks, 7-spoke Y-split carbon wheels,
 * underslung braced swingarm, and titanium M exhaust — and wires live physics pivots,
 * dynamic mirrors, 6.5" BMW M TFT dashboard, stop lamp, and blinking clignotants.
 */
export function buildBmwM1000RR(
  spec: MotorcycleSpec,
  customization: BikeCustomization,
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
): BuiltMotorcycleRig {
  const root = new THREE.Group();
  root.name = `Motorcycle_${spec.id}`;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const customTextures: THREE.Texture[] = [];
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
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    customTextures.push(t);
    return t;
  };

  // Contact shadow disc directly beneath tires
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.4, 2.75));
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.74,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  // Articulated rig groups (linked directly to GLB nodes once mounted)
  const steeringGroup = new THREE.Group();
  steeringGroup.position.set(0, 0.92, 0.456);
  chassisGroup.add(steeringGroup);

  const frontWheelGroup = new THREE.Group();
  const rearWheelGroup = new THREE.Group();
  const swingarmGroup = new THREE.Group();
  swingarmGroup.position.set(0, 0.41, -0.18);
  chassisGroup.add(swingarmGroup);

  // Fallback/Live Signal Materials (bound to the GLB's StopLamp, Left/Right Blinkers, Mirrors, & Rim)
  let brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b0d0d,
      emissive: 0xff1818,
      emissiveIntensity: 0.72,
      roughness: 0.15,
    }),
  );
  let headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c222c,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.45,
      metalness: 0.82,
      roughness: 0.1,
    }),
  );
  let leftBlinkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2608,
      emissive: 0xff9800,
      emissiveIntensity: 0.0,
      roughness: 0.18,
    }),
  );
  let rightBlinkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2608,
      emissive: 0xff9800,
      emissiveIntensity: 0.0,
      roughness: 0.18,
    }),
  );
  let mirrorGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e8f5,
      emissive: 0xffffff,
      emissiveIntensity: 0,
      metalness: 0.94,
      roughness: 0.05,
    }),
  );

  // Soft radial light halo texture for Stop Lamp & Blinkers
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
  const signalGlowTex = trackTex(new THREE.CanvasTexture(glowCanvas));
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
  const leftBlinkerHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: signalGlowTex,
      color: 0xff9d00,
      transparent: true,
      opacity: 0.0,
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
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const brakePointLight = new THREE.PointLight(0xff1e1e, 0.15, 4.5, 2.0);
  brakePointLight.position.set(0, 0.96, -1.04);
  brakePointLight.castShadow = false;
  chassisGroup.add(brakePointLight);

  const headlightSpot = new THREE.SpotLight(0xfff4dc, 0, 75, Math.PI / 4.2, 0.52, 1.35);
  headlightSpot.position.set(0, 0.86, 0.90);
  headlightSpot.castShadow = false;
  chassisGroup.add(headlightSpot);

  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.25, 22);
  chassisGroup.add(headlightTarget);
  headlightSpot.target = headlightTarget;

  const beamGeo = trackGeo(new THREE.ConeGeometry(2.4, 15, 14, 1, true));
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfff3d4, transparent: true, opacity: 0, depthWrite: false }),
  );
  const headlightBeamMesh = new THREE.Mesh(beamGeo, beamMat);
  headlightBeamMesh.visible = false;
  chassisGroup.add(headlightBeamMesh);

  // --- Full-Color 6.5" BMW M TFT Cockpit Dashboard ---
  const maxAniso = isSoftwareGl ? 2 : 8;
  const tftCanvas = document.createElement('canvas');
  tftCanvas.width = 512;
  tftCanvas.height = 256;
  const tftCtx = tftCanvas.getContext('2d')!;
  const tftTex = trackTex(new THREE.CanvasTexture(tftCanvas));
  tftTex.colorSpace = THREE.SRGBColorSpace;
  tftTex.anisotropy = maxAniso;

  const tftScreenMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tftTex,
      toneMapped: false,
    }),
  );
  const tftScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.178, 0.088)), tftScreenMat);
  // Placed inside TftHousing once GLB loads (with matching fallback location)
  tftScreenMesh.position.set(0, 1.005, 0.588);
  tftScreenMesh.rotation.set(0.56, Math.PI, 0);
  chassisGroup.add(tftScreenMesh);

  let useMetricUnit = true;
  let tftCounter = 0;

  const drawM1000RRTft = (state: MotorcyclePhysicsState) => {
    const ctx = tftCtx;
    ctx.fillStyle = '#070a10';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = 'rgba(0, 158, 224, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 492, 236);

    const stripeCols = ['#009ee0', '#12348a', '#e11d24'];
    for (let s = 0; s < 3; s += 1) {
      ctx.fillStyle = stripeCols[s];
      ctx.beginPath();
      ctx.moveTo(22 + s * 14, 42);
      ctx.lineTo(32 + s * 14, 18);
      ctx.lineTo(42 + s * 14, 18);
      ctx.lineTo(32 + s * 14, 42);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('M 1000 RR', 78, 39);

    ctx.fillStyle = '#e11d24';
    ctx.fillRect(365, 18, 124, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RACE PRO 1', 427, 35);

    const totalBars = 30;
    const rpmFrac = Math.min(1, Math.max(0, state.rpm / spec.maxRpm));
    const lit = Math.round(rpmFrac * totalBars);
    const barBaseY = 74;
    for (let i = 0; i < totalBars; i += 1) {
      const bx = 22 + i * 15.6;
      const bh = 22 + (i > 21 ? 6 : 0);
      const isActive = i < lit;
      ctx.fillStyle = !isActive
        ? 'rgba(148, 163, 184, 0.14)'
        : i >= 26
          ? '#ef4444'
          : i >= 22
            ? '#f59e0b'
            : '#f8fafc';
      ctx.fillRect(bx, barBaseY - (i > 21 ? 6 : 0), 11.5, bh);
    }

    const speedVal = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 92px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(speedVal).padStart(3, '0'), 24, 186);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(useMetricUnit ? 'km/h' : 'mph', 202, 186);

    const gearLabel = state.speedMs < 0.4 && state.throttleApplied < 0.05 ? 'N' : String(state.gear);
    ctx.fillStyle = gearLabel === 'N' ? '#10b981' : '#009ee0';
    ctx.fillRect(398, 108, 90, 92);
    ctx.fillStyle = '#060a10';
    ctx.font = 'bold 68px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearLabel, 443, 178);

    const leanDeg = Math.round(Math.abs((state.leanAngle * 180) / Math.PI));
    const leanDir = state.leanAngle > 0.04 ? 'R' : state.leanAngle < -0.04 ? 'L' : '';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`LEAN ${leanDeg}° ${leanDir}`, 24, 232);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(190, 220, 120, 11);
    ctx.fillStyle = state.fuelPercent < 20 ? '#ef4444' : '#22c55e';
    ctx.fillRect(190, 220, (120 * state.fuelPercent) / 100, 11);

    const leftOn =
      state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
    const rightOn =
      state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');
    ctx.fillStyle = leftOn ? '#fbbf24' : 'rgba(148,163,184,0.18)';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('◀', 352, 234);
    ctx.fillStyle = rightOn ? '#fbbf24' : 'rgba(148,163,184,0.18)';
    ctx.fillText('▶', 476, 234);

    tftTex.needsUpdate = true;
  };

  // --- Articulated GLB Node References ---
  let glbScene: THREE.Group | null = null;
  let glbSteering: THREE.Object3D | null = null;
  let glbForkAssembly: THREE.Object3D | null = null;
  let glbFrontWheel: THREE.Object3D | null = null;
  let glbSwingarm: THREE.Object3D | null = null;
  let glbRearWheel: THREE.Object3D | null = null;
  let isDisposed = false;

  const modelUrl = spec.gltfModelUrl ?? '/models/m1000rr.glb';
  loadM1000RRTemplate(modelUrl)
    .then((template) => {
      if (isDisposed) return;

      const model = cloneGlbRig(template);
      if (spec.gltfRotationY) {
        model.rotation.y = spec.gltfRotationY;
      }
      glbScene = model;

      // Wire materials, shadows & specular environment quality
      let boundRimMat: THREE.MeshStandardMaterial | null = null;
      let boundStopMat: THREE.MeshStandardMaterial | null = null;
      let boundLeftMat: THREE.MeshStandardMaterial | null = null;
      let boundRightMat: THREE.MeshStandardMaterial | null = null;
      let boundMirrorMat: THREE.MeshStandardMaterial | null = null;
      let boundHeadlightMat: THREE.MeshStandardMaterial | null = null;

      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const m = node.material as THREE.MeshStandardMaterial;
        const isTransparent = m?.transparent === true;
        node.castShadow = !isTransparent;
        node.receiveShadow = !isTransparent;

        if (m) {
          m.envMapIntensity = 1.15;
          if (m.name === 'Mat_RimCarbon') boundRimMat = m;
          if (m.name === 'Mat_StopLamp') boundStopMat = m;
          if (m.name === 'Mat_LeftBlinker') boundLeftMat = m;
          if (m.name === 'Mat_RightBlinker') boundRightMat = m;
          if (m.name === 'Mat_MirrorGlass') boundMirrorMat = m;
          if (m.name === 'Mat_Headlight') boundHeadlightMat = m;
        }
      });

      if (boundRimMat) {
        rimMaterials.push(boundRimMat);
        (boundRimMat as THREE.MeshStandardMaterial).color.set(customization.rimColor);
      }
      if (boundStopMat) brakeLightMat = boundStopMat;
      if (boundLeftMat) leftBlinkerMat = boundLeftMat;
      if (boundRightMat) rightBlinkerMat = boundRightMat;
      if (boundMirrorMat) {
        mirrorGlassMat = boundMirrorMat;
        mirrorGlassMat.needsUpdate = true;
      }
      if (boundHeadlightMat) headlightMat = boundHeadlightMat;

      // Locate articulated GLB pivots
      glbSteering = model.getObjectByName('Steering') ?? null;
      glbForkAssembly = model.getObjectByName('ForkAssembly') ?? null;
      glbFrontWheel = model.getObjectByName('FrontWheel') ?? null;
      glbSwingarm = model.getObjectByName('Swingarm') ?? null;
      glbRearWheel = model.getObjectByName('RearWheel') ?? null;

      // Mount TFT screen flush inside the GLB's TftHousing
      const tftHousingNode = model.getObjectByName('TftHousing');
      if (tftHousingNode) {
        chassisGroup.remove(tftScreenMesh);
        tftScreenMesh.position.set(0, 0, -0.014);
        tftScreenMesh.rotation.set(0, Math.PI, 0);
        tftHousingNode.add(tftScreenMesh);
      }

      // Mount additive optical halos cleanly onto StopLamp & Blinkers
      const stopLampNode = model.getObjectByName('StopLamp');
      if (stopLampNode) {
        const brakeHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.32, 0.18)), brakeHaloMat);
        brakeHalo.position.set(0, 0.97, -0.96);
        brakeHalo.rotation.y = Math.PI;
        stopLampNode.parent?.add(brakeHalo);
      }

      const rearLeftBlink = model.getObjectByName('RearLeftBlinker');
      if (rearLeftBlink) {
        const h = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.15, 0.15)), leftBlinkerHaloMat);
        h.position.set(0.105, 0.785, -1.028);
        h.rotation.y = Math.PI;
        rearLeftBlink.parent?.add(h);
      }
      const rearRightBlink = model.getObjectByName('RearRightBlinker');
      if (rearRightBlink) {
        const h = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.15, 0.15)), rightBlinkerHaloMat);
        h.position.set(-0.105, 0.785, -1.028);
        h.rotation.y = Math.PI;
        rearRightBlink.parent?.add(h);
      }

      const frontLeftBlink = model.getObjectByName('FrontLeftBlinker');
      if (frontLeftBlink) {
        const h = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.15, 0.14)), leftBlinkerHaloMat);
        h.position.set(0.312, 1.092, 0.620);
        frontLeftBlink.parent?.add(h);
      }
      const frontRightBlink = model.getObjectByName('FrontRightBlinker');
      if (frontRightBlink) {
        const h = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.15, 0.14)), rightBlinkerHaloMat);
        h.position.set(-0.312, 1.092, 0.620);
        frontRightBlink.parent?.add(h);
      }

      chassisGroup.add(model);
    })
    .catch((err) => {
      console.warn('Could not load BMW M 1000 RR GLB:', err);
    });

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
      mirrorGlassMat.metalness = 0.94;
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
      pm.needsUpdate = true;
    }
    for (const rm of rimMaterials) {
      rm.color.copy(rim);
      rm.needsUpdate = true;
    }
  };

  const updateFromPhysics = (state: MotorcyclePhysicsState, _isNightOrTunnel: boolean) => {
    root.position.set(state.x, state.y, state.z);
    root.rotation.set(0, state.heading, 0);

    const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.042;
    chassisGroup.position.y = rideHeightOffset;
    chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

    steeringGroup.rotation.y = state.steerAngle;
    if (glbSteering) glbSteering.rotation.y = state.steerAngle;
    if (glbForkAssembly) {
      glbForkAssembly.position.y = state.suspensionFront * spec.suspensionTravel * 0.45;
    }

    swingarmGroup.rotation.x = state.suspensionRear * 0.14;
    if (glbSwingarm) glbSwingarm.rotation.x = state.suspensionRear * 0.14;

    const frontSpin = state.wheelSpinRad * (0.32 / 0.305);
    const rearSpin = state.wheelSpinRad * (0.32 / 0.322);
    frontWheelGroup.rotation.x = frontSpin;
    rearWheelGroup.rotation.x = rearSpin;
    if (glbFrontWheel) glbFrontWheel.rotation.x = frontSpin;
    if (glbRearWheel) glbRearWheel.rotation.x = rearSpin;

    const isBraking = state.brakeApplied > 0.05;
    brakeLightMat.emissiveIntensity = isBraking ? 3.8 : 0.72;
    brakeHaloMat.opacity = isBraking ? Math.min(0.88, 0.42 + state.brakeApplied * 0.45) : 0.08;
    brakePointLight.intensity = isBraking ? 2.6 * state.brakeApplied : 0.15;

    const leftBlinkOn =
      state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
    const rightBlinkOn =
      state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');
    leftBlinkerMat.emissiveIntensity = leftBlinkOn ? 3.8 : 0.0;
    leftBlinkerHaloMat.opacity = leftBlinkOn ? 0.74 : 0.0;
    rightBlinkerMat.emissiveIntensity = rightBlinkOn ? 3.8 : 0.0;
    rightBlinkerHaloMat.opacity = rightBlinkOn ? 0.74 : 0.0;

    tftCounter += 1;
    if (tftCounter === 1 || tftCounter % 2 === 0) {
      drawM1000RRTft(state);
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
      if (glbScene) {
        glbScene.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const m of mats) {
              m.dispose();
            }
          }
        });
      }
      customTextures.forEach((t) => t.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
