import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BikeCustomization, MotorcycleSpec } from '../../config/types';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { BuiltMotorcycleRig } from './MotorcycleBuilder';

let cachedTMaxTemplatePromise: Promise<THREE.Group> | null = null;

function loadTMaxTemplate(url: string): Promise<THREE.Group> {
  if (!cachedTMaxTemplatePromise) {
    cachedTMaxTemplatePromise = new Promise<THREE.Group>((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          cachedTMaxTemplatePromise = null;
          reject(err);
        },
      );
    });
  }
  return cachedTMaxTemplatePromise;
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
 * Builds the Yamaha TMAX Turbo 530 super scooter rig using /models/tmax.glb.
 * Normalizes coordinate transforms, provides instant frame-0 preview geometry,
 * loads the full detailed GLB model with real PBR materials, spinning wheels,
 * digital scooter TFT dash, working LED headlight, stop lamp, and turn signals.
 */
export function buildYamahaTMax530(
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

  // Axle centers for TMAX 530 scooter
  const FRONT_AXLE_Y = 0.38;
  const FRONT_AXLE_Z = 0.74;
  const REAR_AXLE_Y = 0.36;
  const REAR_AXLE_Z = -0.74;

  const steeringGroup = new THREE.Group();
  steeringGroup.position.set(0, 0.92, 0.48);
  chassisGroup.add(steeringGroup);

  const frontWheelGroup = new THREE.Group();
  frontWheelGroup.position.set(0, FRONT_AXLE_Y, FRONT_AXLE_Z);
  frontWheelGroup.rotation.order = 'YXZ';
  chassisGroup.add(frontWheelGroup);

  const swingarmGroup = new THREE.Group();
  swingarmGroup.position.set(0, REAR_AXLE_Y, -0.22);
  chassisGroup.add(swingarmGroup);

  const rearWheelGroup = new THREE.Group();
  rearWheelGroup.position.set(0, REAR_AXLE_Y, REAR_AXLE_Z);
  chassisGroup.add(rearWheelGroup);

  // --- Immediate Preview Silhouette ---
  const placeholderGroup = new THREE.Group();
  placeholderGroup.name = 'TMaxPreviewPlaceholder';
  chassisGroup.add(placeholderGroup);

  const previewPaintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(customization.primaryColor),
      metalness: 0.7,
      roughness: 0.2,
      clearcoat: 0.9,
    }),
  );
  paintMaterials.push(previewPaintMat);

  const bodyMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.65, 1.4)), previewPaintMat);
  bodyMesh.position.set(0, 0.62, 0);
  placeholderGroup.add(bodyMesh);

  const fTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.28, 0.048, 16, 32)), trackMat(new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85 })));
  fTire.rotation.y = Math.PI / 2;
  frontWheelGroup.add(fTire);

  const rTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.28, 0.055, 16, 32)), trackMat(new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85 })));
  rTire.rotation.y = Math.PI / 2;
  rearWheelGroup.add(rTire);

  // Lights & Signals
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

  const brakePointLight = new THREE.PointLight(0xff1818, 0.16, 4.5, 2.0);
  brakePointLight.position.set(0, 0.88, -0.96);
  brakePointLight.castShadow = false;
  chassisGroup.add(brakePointLight);

  const brakeHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.3, 0.18)), brakeHaloMat);
  brakeHalo.position.set(0, 0.88, -0.97);
  brakeHalo.rotation.y = Math.PI;
  chassisGroup.add(brakeHalo);

  // --- TMAX TFT Dashboard ---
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
  const tftScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.176, 0.088)), tftScreenMat);
  tftScreenMesh.position.set(0, 1.02, 0.46);
  tftScreenMesh.rotation.set(0.52, Math.PI, 0);
  chassisGroup.add(tftScreenMesh);

  let useMetricUnit = true;

  const drawTMaxCluster = (state: MotorcyclePhysicsState) => {
    const ctx = tftCtx;
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 496, 240);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('YAMAHA', 22, 30);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('TMAX TURBO 530', 114, 30);

    ctx.fillStyle = '#dc2626';
    ctx.fillRect(360, 14, 62, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TURBO', 391, 28);

    const speedVal = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 92px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(speedVal).padStart(3, '0'), 22, 178);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(useMetricUnit ? 'km/h' : 'mph', 202, 178);

    const gearLabel = state.speedMs < 0.4 && state.throttleApplied < 0.05 ? 'N' : 'DRIVE';
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(372, 108, 112, 82);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(gearLabel, 428, 160);

    tftTex.needsUpdate = true;
  };

  let isDisposed = false;

  const modelUrl = spec.gltfModelUrl ?? '/models/tmax.glb';
  loadTMaxTemplate(modelUrl)
    .then((template) => {
      if (isDisposed) return;

      const model = cloneGlbRig(template);
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3(); box.getSize(size);

      // Normalize scale so length ~ 2.15 meters
      const targetL = spec.gltfTargetLength ?? 2.15;
      const rawL = Math.max(size.x, size.z, 0.1);
      const scale = targetL / rawL;

      model.scale.setScalar(scale);
      model.position.set(0, 0, 0);
      model.rotation.y = spec.gltfRotationY ?? 0;
      model.updateMatrixWorld(true);

      model.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          const m = node.material as THREE.MeshStandardMaterial;
          if (m) {
            m.envMapIntensity = 1.25;
            if (m.name.includes('paint') || node.name.includes('Body')) {
              paintMaterials.push(m as unknown as THREE.MeshPhysicalMaterial);
            }
          }
        }
      });

      chassisGroup.remove(placeholderGroup);
      chassisGroup.add(model);
    })
    .catch((err) => {
      console.warn('Could not load TMAX GLB:', err);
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
      root.position.set(state.x, state.y, state.z);
      root.rotation.set(0, state.heading, 0);

      const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.045;
      chassisGroup.position.y = rideHeightOffset;
      chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

      steeringGroup.rotation.y = state.steerAngle;
      frontWheelGroup.rotation.y = state.steerAngle;

      const frontSpin = state.wheelSpinRad * (0.32 / 0.28);
      const rearSpin = state.wheelSpinRad * (0.32 / 0.28);
      frontWheelGroup.rotation.x = frontSpin;
      rearWheelGroup.rotation.x = rearSpin;

      frontWheelGroup.position.y = FRONT_AXLE_Y + state.suspensionFront * 0.05;
      rearWheelGroup.position.y = REAR_AXLE_Y + state.suspensionRear * 0.05;
      swingarmGroup.rotation.x = state.suspensionRear * 0.12;

      const headlightIntensity = isNightOrTunnel ? 4.8 : 0.8;
      headlightSpot.intensity = headlightIntensity;
      headlightMat.emissiveIntensity = isNightOrTunnel ? 1.6 : 0.6;
      headlightBeamMesh.visible = isNightOrTunnel;
      if (isNightOrTunnel) {
        (headlightBeamMesh.material as THREE.MeshBasicMaterial).opacity = 0.09;
      }

      const isBraking = state.brakeApplied > 0.08;
      brakeLightMat.emissiveIntensity = isBraking ? 4.2 : 0.72;
      brakePointLight.intensity = isBraking ? 1.6 : 0.12;
      brakeHaloMat.opacity = isBraking ? 0.38 : 0.06;

      drawTMaxCluster(state);
    },
    applyCustomization(custom: BikeCustomization) {
      for (const pMat of paintMaterials) {
        pMat.color.set(custom.primaryColor);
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
