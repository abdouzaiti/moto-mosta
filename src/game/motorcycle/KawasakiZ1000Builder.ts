import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BikeCustomization, MotorcycleSpec } from '../../config/types';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { BuiltMotorcycleRig } from './MotorcycleBuilder';

let cachedZ1000TemplatePromise: Promise<THREE.Group> | null = null;

function loadZ1000Template(url: string): Promise<THREE.Group> {
  if (!cachedZ1000TemplatePromise) {
    cachedZ1000TemplatePromise = new Promise<THREE.Group>((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          cachedZ1000TemplatePromise = null;
          reject(err);
        },
      );
    });
  }
  return cachedZ1000TemplatePromise;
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
 * Builds the 2014 Kawasaki Z1000 (Sugomi Generation 4) supernaked rig using /models/z1000.glb.
 * Guarantees zero-blank-screen rendering with immediate base silhouette geometry,
 * loads the full 10MB detailed GLB model with real PBR materials, Showa inverted suspension,
 * spinning wheels, dual-tier Sugomi LCD/LED tachometer dashboard, rear LED stop lamp, and turn signals.
 */
export function buildKawasakiZ1000(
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
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.35, 2.75));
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

  // Measured axle centers and dimensions for 2014 Kawasaki Z1000
  const FRONT_AXLE_Y = 0.4174;
  const FRONT_AXLE_Z = 0.7171;
  const REAR_AXLE_Y = 0.4048;
  const REAR_AXLE_Z = -0.7179;

  // Steering assembly & suspension groups
  const steeringGroup = new THREE.Group();
  steeringGroup.position.set(0, 0.98, 0.46);
  chassisGroup.add(steeringGroup);

  const frontWheelGroup = new THREE.Group();
  frontWheelGroup.position.set(0, FRONT_AXLE_Y, FRONT_AXLE_Z);
  frontWheelGroup.rotation.order = 'YXZ';
  chassisGroup.add(frontWheelGroup);

  const swingarmGroup = new THREE.Group();
  swingarmGroup.position.set(0, REAR_AXLE_Y, -0.18);
  chassisGroup.add(swingarmGroup);

  const rearWheelGroup = new THREE.Group();
  rearWheelGroup.position.set(0, REAR_AXLE_Y, REAR_AXLE_Z);
  chassisGroup.add(rearWheelGroup);

  // --- Immediate Preview / Loading Placeholder (Instant Frame-0 Visibility) ---
  const placeholderGroup = new THREE.Group();
  placeholderGroup.name = 'Z1000PreviewPlaceholder';
  chassisGroup.add(placeholderGroup);

  const previewPaintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(customization.primaryColor),
      metalness: 0.65,
      roughness: 0.22,
      clearcoat: 0.8,
    }),
  );
  paintMaterials.push(previewPaintMat);

  const previewFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1f232b,
      metalness: 0.82,
      roughness: 0.35,
    }),
  );

  const previewTireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.85,
      metalness: 0.05,
    }),
  );

  const previewRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(customization.rimColor),
      metalness: 0.8,
      roughness: 0.25,
    }),
  );
  rimMaterials.push(previewRimMat);

  // Main Sugomi hunchback tank silhouette
  const tankMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.32, 0.65)), previewPaintMat);
  tankMesh.position.set(0, 0.88, 0.16);
  tankMesh.rotation.x = -0.14;
  placeholderGroup.add(tankMesh);

  // Engine block core
  const engineMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.42, 0.52)), previewFrameMat);
  engineMesh.position.set(0, 0.48, 0.05);
  placeholderGroup.add(engineMesh);

  // Slim tail section
  const tailMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.58)), previewPaintMat);
  tailMesh.position.set(0, 0.86, -0.42);
  tailMesh.rotation.x = 0.24;
  placeholderGroup.add(tailMesh);

  // Aggressive Sugomi dual headlight mask
  const cowlMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.26, 0.32)), previewPaintMat);
  cowlMesh.position.set(0, 0.86, 0.72);
  cowlMesh.rotation.x = -0.22;
  placeholderGroup.add(cowlMesh);

  // Front spinning wheel rings
  const fTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.315, 0.052, 16, 32)), previewTireMat);
  fTire.rotation.y = Math.PI / 2;
  frontWheelGroup.add(fTire);
  const fRim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 18)), previewRimMat);
  fRim.rotation.z = Math.PI / 2;
  frontWheelGroup.add(fRim);

  // Rear spinning wheel rings
  const rTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.33, 0.075, 16, 32)), previewTireMat);
  rTire.rotation.y = Math.PI / 2;
  rearWheelGroup.add(rTire);
  const rRim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 18)), previewRimMat);
  rRim.rotation.z = Math.PI / 2;
  rearWheelGroup.add(rRim);

  // Live Signal Materials & Spotlights
  let brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b0d0d,
      emissive: 0xff1818,
      emissiveIntensity: 0.75,
      roughness: 0.15,
    }),
  );
  let headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181c24,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.5,
      metalness: 0.85,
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
      metalness: 0.95,
      roughness: 0.04,
    }),
  );

  // Soft optical halo texture for Stop Lamp & Blinkers
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d')!;
  const radGlow = gCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  radGlow.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  radGlow.addColorStop(0.35, 'rgba(255, 255, 255, 0.55)');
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

  // Sugomi Quad-LED Headlight Spot & Target
  const headlightSpot = new THREE.SpotLight(0xfff5e0, 0, 78, Math.PI / 4.4, 0.48, 1.35);
  headlightSpot.position.set(0, 0.82, 0.88);
  headlightSpot.castShadow = false;
  chassisGroup.add(headlightSpot);

  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.25, 22);
  chassisGroup.add(headlightTarget);
  headlightSpot.target = headlightTarget;

  const beamGeo = trackGeo(new THREE.ConeGeometry(2.3, 16, 14, 1, true));
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfff3d4, transparent: true, opacity: 0, depthWrite: false }),
  );
  const headlightBeamMesh = new THREE.Mesh(beamGeo, beamMat);
  headlightBeamMesh.visible = false;
  chassisGroup.add(headlightBeamMesh);

  // Brake light point light
  const brakePointLight = new THREE.PointLight(0xff1818, 0.16, 4.5, 2.0);
  brakePointLight.position.set(0, 0.88, -0.96);
  brakePointLight.castShadow = false;
  chassisGroup.add(brakePointLight);

  // Optical Halos for Stop Lamp & Indicators
  const brakeHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.3, 0.18)), brakeHaloMat);
  brakeHalo.position.set(0, 0.88, -0.97);
  brakeHalo.rotation.y = Math.PI;
  chassisGroup.add(brakeHalo);

  const rLeftHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.14, 0.14)), leftBlinkerHaloMat);
  rLeftHalo.position.set(0.14, 0.78, -0.98);
  rLeftHalo.rotation.y = Math.PI;
  chassisGroup.add(rLeftHalo);

  const rRightHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.14, 0.14)), rightBlinkerHaloMat);
  rRightHalo.position.set(-0.14, 0.78, -0.98);
  rRightHalo.rotation.y = Math.PI;
  chassisGroup.add(rRightHalo);

  const fLeftHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.14, 0.14)), leftBlinkerHaloMat);
  fLeftHalo.position.set(0.24, 0.88, 0.74);
  chassisGroup.add(fLeftHalo);

  const fRightHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.14, 0.14)), rightBlinkerHaloMat);
  fRightHalo.position.set(-0.24, 0.88, 0.74);
  chassisGroup.add(fRightHalo);

  // Dynamic Rearview Mirror Surfaces
  const leftMirrorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.1, 0.06)), mirrorGlassMat);
  leftMirrorMesh.position.set(0.34, 1.064, 0.354);
  leftMirrorMesh.rotation.set(-0.12, Math.PI - 0.28, 0.08);
  chassisGroup.add(leftMirrorMesh);

  const rightMirrorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.1, 0.06)), mirrorGlassMat);
  rightMirrorMesh.position.set(-0.32, 1.064, 0.364);
  rightMirrorMesh.rotation.set(-0.12, Math.PI + 0.28, -0.08);
  chassisGroup.add(rightMirrorMesh);

  // --- Authentic 2014 Kawasaki Z1000 Dual-Tier Sugomi Cockpit Display ---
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
  // Curved Sugomi display housing flush over the upper fork clamp
  const tftScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.176, 0.088)), tftScreenMat);
  tftScreenMesh.position.set(0, 1.035, 0.468);
  tftScreenMesh.rotation.set(0.52, Math.PI, 0);
  chassisGroup.add(tftScreenMesh);

  let useMetricUnit = true;

  const drawZ1000SugomiCluster = (state: MotorcyclePhysicsState) => {
    const ctx = tftCtx;
    // Deep dark background with subtle amber backlight glow
    ctx.fillStyle = '#080a0e';
    ctx.fillRect(0, 0, 512, 256);

    // Bezel border
    ctx.strokeStyle = '#272d38';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 496, 240);

    // Header branding: KAWASAKI Z1000 SUGOMI
    ctx.fillStyle = '#16a34a';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('KAWASAKI', 22, 30);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('Z1000 SUGOMI', 124, 30);

    // ABS and ECO status badges
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(360, 14, 52, 20);
    ctx.fillStyle = '#0a0d14';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ABS', 386, 28);

    const isEco = state.rpm > 1500 && state.rpm < 6000 && state.throttleApplied < 0.35;
    ctx.fillStyle = isEco ? '#22c55e' : 'rgba(100, 116, 139, 0.22)';
    ctx.fillRect(422, 14, 68, 20);
    ctx.fillStyle = isEco ? '#052e16' : 'rgba(255, 255, 255, 0.3)';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('ECO RIDE', 456, 28);

    // --- Tier 1: Sweeping Upper LED Tachometer Arc (4,000 to 11,250 RPM Redline) ---
    const totalUpperLeds = 28;
    const rpmFracUpper = Math.min(1, Math.max(0, (state.rpm - 4000) / (spec.maxRpm - 4000)));
    const litUpper = state.rpm < 4000 ? 0 : Math.round(rpmFracUpper * totalUpperLeds);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('x1000 r/min', 22, 48);

    for (let i = 0; i < totalUpperLeds; i += 1) {
      const bx = 22 + i * 16.7;
      const isRedline = i >= 23; // >= 10,500 RPM
      const isWarning = i >= 18; // >= 9,000 RPM
      const isActive = i < litUpper;

      if (!isActive) {
        ctx.fillStyle = 'rgba(71, 85, 105, 0.16)';
      } else if (isRedline) {
        ctx.fillStyle = '#ef4444'; // Bright Red
      } else if (isWarning) {
        ctx.fillStyle = '#f97316'; // Vivid Orange
      } else {
        ctx.fillStyle = '#f8fafc'; // Crisp White LED
      }
      ctx.fillRect(bx, 52, 12.5, 16);
    }

    // RPM scale numeric labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    for (let num = 4; num <= 12; num += 2) {
      const ledIdx = Math.round(((num * 1000 - 4000) / (12000 - 4000)) * (totalUpperLeds - 1));
      const lx = 22 + ledIdx * 16.7 + 6;
      ctx.fillText(String(num), lx, 80);
    }

    // --- Tier 2: Lower LCD Tachometer (0 to 4,000 RPM) ---
    const lowerBars = 8;
    const lowerFrac = Math.min(1, Math.max(0, state.rpm / 4000));
    const litLower = Math.round(lowerFrac * lowerBars);
    for (let i = 0; i < lowerBars; i += 1) {
      const bx = 22 + i * 16.7;
      ctx.fillStyle = i < litLower ? '#38bdf8' : 'rgba(71, 85, 105, 0.18)';
      ctx.fillRect(bx, 84, 12.5, 6);
    }

    // --- Digital Speedometer (Center/Left) ---
    const speedVal = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 88px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(speedVal).padStart(3, '0'), 22, 178);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(useMetricUnit ? 'km/h' : 'mph', 198, 178);

    // --- Gear Indicator (Large Right Box) ---
    const isStationary = state.speedMs < 0.4 && state.throttleApplied < 0.05;
    const gearLabel = isStationary ? 'N' : String(state.gear);
    ctx.fillStyle = gearLabel === 'N' ? '#10b981' : '#1e293b';
    ctx.fillRect(392, 98, 96, 96);
    ctx.fillStyle = gearLabel === 'N' ? '#042f1a' : '#ffffff';
    ctx.font = 'bold 72px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearLabel, 440, 172);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('GEAR', 440, 114);

    // --- Bottom Bar: Lean Angle, Fuel Bar & Turn Signals ---
    const leanDeg = Math.round(Math.abs((state.leanAngle * 180) / Math.PI));
    const leanDir = state.leanAngle > 0.04 ? 'R' : state.leanAngle < -0.04 ? 'L' : '';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`LEAN ${leanDeg}° ${leanDir}`, 22, 230);

    // Fuel 6-segment bar
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('FUEL', 188, 218);
    const fuelSegments = 6;
    const litFuel = Math.round((state.fuelPercent / 100) * fuelSegments);
    for (let f = 0; f < fuelSegments; f += 1) {
      const fx = 188 + f * 18;
      const isLow = f < 2;
      ctx.fillStyle = f < litFuel ? (isLow ? '#ef4444' : '#22c55e') : 'rgba(51, 65, 85, 0.4)';
      ctx.fillRect(fx, 222, 14, 10);
    }

    // Turn Signal Indicators
    const leftOn = state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
    const rightOn = state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');
    ctx.fillStyle = leftOn ? '#22c55e' : 'rgba(71, 85, 105, 0.22)';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('◀', 345, 232);

    ctx.fillStyle = rightOn ? '#22c55e' : 'rgba(71, 85, 105, 0.22)';
    ctx.fillText('▶', 472, 232);

    tftTex.needsUpdate = true;
  };

  let isDisposed = false;

  // Load the full sculpted 2014 Kawasaki Z1000 GLB asset
  const modelUrl = spec.gltfModelUrl ?? '/models/z1000.glb';
  loadZ1000Template(modelUrl)
    .then((template) => {
      if (isDisposed) return;

      const model = cloneGlbRig(template);

      // Model scale factor & yOffset to bring it to exact 1:1 real-world meters
      const scale = 0.00242282;
      const yOffset = 285.77;

      model.rotation.y = Math.PI;
      model.position.set(0, yOffset * scale, 0);
      model.scale.setScalar(scale);

      model.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          const m = node.material as THREE.MeshStandardMaterial;
          if (m) {
            m.envMapIntensity = 1.25;
            if (m.name === 'negrobrillante') {
              paintMaterials.push(m as unknown as THREE.MeshPhysicalMaterial);
            }
            if (m.name === 'aluminio') {
              rimMaterials.push(m);
            }
          }
        }
      });

      // Remove the preliminary low-poly preview silhouette and mount the high-poly GLB
      chassisGroup.remove(placeholderGroup);
      chassisGroup.add(model);
    })
    .catch((err) => {
      console.warn('Could not load Kawasaki Z1000 GLB:', err);
    });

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
    setMirrorTexture(texture: THREE.Texture | null) {
      if (texture) {
        mirrorGlassMat.map = texture;
        mirrorGlassMat.needsUpdate = true;
      }
    },
    setSpeedUnit(useMetric: boolean) {
      useMetricUnit = useMetric;
    },
    updateFromPhysics(state: MotorcyclePhysicsState, isNightOrTunnel: boolean) {
      // 1. POSITION AND HEADING IN THE 3D WORLD
      root.position.set(state.x, state.y, state.z);
      root.rotation.set(0, state.heading, 0);

      // 2. Chassis suspension ride height & dynamic pitch / lean
      const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.045;
      chassisGroup.position.y = rideHeightOffset;
      chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

      // 3. Steering & fork articulation
      steeringGroup.rotation.y = state.steerAngle;
      frontWheelGroup.rotation.y = state.steerAngle;

      // 4. Wheel rotation from physical rolling distance
      const frontSpin = state.wheelSpinRad * (0.32 / 0.315);
      const rearSpin = state.wheelSpinRad * (0.32 / 0.33);
      frontWheelGroup.rotation.x = frontSpin;
      rearWheelGroup.rotation.x = rearSpin;

      // 5. Front fork & rear swingarm suspension pitch
      frontWheelGroup.position.y = FRONT_AXLE_Y + state.suspensionFront * 0.05;
      rearWheelGroup.position.y = REAR_AXLE_Y + state.suspensionRear * 0.05;
      swingarmGroup.rotation.x = state.suspensionRear * 0.12;

      // 6. Working Sugomi LED Headlights
      const headlightIntensity = isNightOrTunnel ? 4.8 : 0.8;
      headlightSpot.intensity = headlightIntensity;
      headlightMat.emissiveIntensity = isNightOrTunnel ? 1.6 : 0.6;
      headlightBeamMesh.visible = isNightOrTunnel;
      if (isNightOrTunnel) {
        (headlightBeamMesh.material as THREE.MeshBasicMaterial).opacity = 0.09;
      }

      // 7. Working Rear Stop Lamp
      const isBraking = state.brakeApplied > 0.08;
      const stopEmissive = isBraking ? 4.2 : 0.72;
      brakeLightMat.emissiveIntensity = stopEmissive;
      brakePointLight.intensity = isBraking ? 1.6 : 0.12;
      brakeHaloMat.opacity = isBraking ? 0.38 : 0.06;

      // 8. Turn Signal Indicators & Optical Halos
      const leftBlinkOn = state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
      const rightBlinkOn = state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');
      leftBlinkerMat.emissiveIntensity = leftBlinkOn ? 3.8 : 0.0;
      rightBlinkerMat.emissiveIntensity = rightBlinkOn ? 3.8 : 0.0;
      leftBlinkerHaloMat.opacity = leftBlinkOn ? 0.42 : 0.0;
      rightBlinkerHaloMat.opacity = rightBlinkOn ? 0.42 : 0.0;

      // 9. Update Live Sugomi Digital Cockpit
      drawZ1000SugomiCluster(state);
    },
    applyCustomization(custom: BikeCustomization) {
      for (const pMat of paintMaterials) {
        pMat.color.set(custom.primaryColor);
        pMat.metalness = custom.finish === 'metallic' ? 0.68 : custom.finish === 'gloss' ? 0.22 : 0.15;
        pMat.roughness = custom.finish === 'matte' ? 0.62 : 0.18;
      }
      for (const rMat of rimMaterials) {
        rMat.color.set(custom.rimColor);
      }
    },
    dispose() {
      isDisposed = true;
      signalGlowTex.dispose();
      tftTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      customTextures.forEach((t) => t.dispose());
    },
  };
}
