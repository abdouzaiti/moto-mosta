import * as THREE from 'three';
import type { BikeCustomization, HeadlightMode, MotorcycleSpec } from '../../config/types';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { BuiltMotorcycleRig } from './MotorcycleBuilder';
import { applyFinishToClearCoat, cloneGlbScene, loadGlbTemplate, upgradeStandardToPhysical } from './glbLoader';
import { buildMotorcycleLampRig } from './lampOptics';
import { applyPlanarUVs, bakeMeshAttributes, buildSubGeometry, findConnectedComponents } from './meshSplit';

/**
 * Builds the Yamaha TMAX Turbo 530 super scooter rig using /models/tmax.glb.
 * Removes overlapping preview wheels once loaded, pitches both real tires flush onto y = 0.000m,
 * splits all real tires, rims, spokes, brake discs, and rear drive pulley by connected component,
 * and mounts the handlebars ("guidon"), grips, switches, forks, front fender, and front wheel
 * together onto a unified steering pivot so both wheels and handlebars turn simultaneously.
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
  const bodyFinishMats: THREE.MeshPhysicalMaterial[] = [];
  const rimMaterials: THREE.MeshStandardMaterial[] = [];
  let activeFinish: BikeCustomization['finish'] = customization.finish;

  const applyTMaxBodyFinish = (
    mat: THREE.MeshPhysicalMaterial,
    finish: BikeCustomization['finish'],
  ) => {
    if (finish === 'matte') {
      mat.metalness = 0.05;
      mat.roughness = 0.86;
      mat.clearcoat = 0.0;
      mat.clearcoatRoughness = 0.9;
      mat.ior = 1.44;
      mat.reflectivity = 0.14;
      mat.envMapIntensity = 0.48;
    } else if (finish === 'gloss') {
      mat.metalness = 0.15;
      mat.roughness = 0.22;
      mat.clearcoat = 0.95;
      mat.clearcoatRoughness = 0.04;
      mat.ior = 1.52;
      mat.reflectivity = 0.95;
      mat.envMapIntensity = 1.35;
    } else {
      mat.metalness = 0.52;
      mat.roughness = 0.26;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.04;
      mat.ior = 1.55;
      mat.reflectivity = 1.0;
      mat.envMapIntensity = 1.45;
    }
    mat.needsUpdate = true;
  };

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

  // Exact measured steering head & wheel axle constants of tmax.glb (post-pitchFix, grounded at y = 0.000m)
  const STEER_Z = 0.56;
  let frontAxleY = 0.2881;
  let frontAxleZ = 0.8180;
  let rearAxleY = 0.3202;
  let rearAxleZ = -0.7748;
  let frontTireRadius = 0.288;
  let rearTireRadius = 0.320;

  // Unified steering pivot turning BOTH handlebars ("guidon") + forks + fender + front wheel together
  const steeringGroup = new THREE.Group();
  steeringGroup.position.set(0, 0, STEER_Z);
  chassisGroup.add(steeringGroup);

  const frontWheelGroup = new THREE.Group();
  frontWheelGroup.position.set(0, frontAxleY, frontAxleZ - STEER_Z);
  steeringGroup.add(frontWheelGroup);

  const swingarmGroup = new THREE.Group();
  swingarmGroup.position.set(0, rearAxleY, -0.22);
  chassisGroup.add(swingarmGroup);

  const rearWheelGroup = new THREE.Group();
  rearWheelGroup.position.set(0, rearAxleY, rearAxleZ);
  chassisGroup.add(rearWheelGroup);

  // --- Immediate Preview Silhouette (ALL preview meshes live inside placeholderGroup so ZERO remain after GLB load!) ---
  const placeholderGroup = new THREE.Group();
  placeholderGroup.name = 'TMaxPreviewPlaceholder';
  chassisGroup.add(placeholderGroup);

  const previewPaintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(customization.primaryColor),
    }),
  );
  applyFinishToClearCoat(previewPaintMat, customization.finish);
  paintMaterials.push(previewPaintMat);

  const previewTireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85 }));

  const bodyMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.65, 1.4)), previewPaintMat);
  bodyMesh.position.set(0, 0.62, 0);
  placeholderGroup.add(bodyMesh);

  const fTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.24, 0.048, 20, 36)), previewTireMat);
  fTire.rotation.y = Math.PI / 2;
  fTire.position.set(0, frontAxleY, frontAxleZ);
  placeholderGroup.add(fTire);

  const rTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.265, 0.055, 20, 36)), previewTireMat);
  rTire.rotation.y = Math.PI / 2;
  rTire.position.set(0, rearAxleY, rearAxleZ);
  placeholderGroup.add(rTire);

  // Lights & Signals
  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b0d0d,
      emissive: 0xff1818,
      emissiveIntensity: 0.75,
      roughness: 0.15,
    }),
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181c24,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.5,
      metalness: 0.85,
      roughness: 0.1,
    }),
  );
  const mirrorGlassMat = trackMat(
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

  const lampRig = buildMotorcycleLampRig('yamaha_tmax_530');
  chassisGroup.add(lampRig.group);
  const headlightSpot = lampRig.mainSpot;
  const headlightTarget = lampRig.mainTarget;
  const headlightBeamMesh = lampRig.primaryBeamMesh;
  const frontGlassMats: THREE.MeshStandardMaterial[] = [];
  const tmaxFrontLampOverlayMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xedf4ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const brakePointLight = new THREE.PointLight(0xff1818, 0.16, 4.5, 2.0);
  brakePointLight.position.set(0, 0.88, -0.96);
  brakePointLight.castShadow = false;
  chassisGroup.add(brakePointLight);

  const brakeHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.3, 0.18)), brakeHaloMat);
  brakeHalo.position.set(0, 0.88, -0.97);
  brakeHalo.rotation.y = Math.PI;
  chassisGroup.add(brakeHalo);

  // --- Authentic Yamaha TMAX 530 Twin-Dial + Center LCD Dashboard (aligned to real tmax.glb cluster) ---
  const maxAniso = isSoftwareGl ? 2 : 8;
  const tftCanvas = document.createElement('canvas');
  tftCanvas.width = 640;
  tftCanvas.height = 204;
  const tftCtx = tftCanvas.getContext('2d')!;
  const tftTex = trackTex(new THREE.CanvasTexture(tftCanvas));
  tftTex.colorSpace = THREE.SRGBColorSpace;
  tftTex.anisotropy = maxAniso;

  const tftScreenMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tftTex,
      transparent: true,
      alphaTest: 0.05,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const tftScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.214, 0.068)), tftScreenMat);
  tftScreenMesh.position.set(0, 1.0746, 0.5572);
  tftScreenMesh.rotation.set(0.568, Math.PI, 0);
  tftScreenMesh.renderOrder = 2;
  chassisGroup.add(tftScreenMesh);

  // Translucent lightly-smoked acrylic windscreen ("visière") & clear gauge lens cover materials
  const windscreenGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xcce2f5,
      transparent: true,
      opacity: 0.24,
      roughness: 0.04,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.49,
      reflectivity: 0.85,
      envMapIntensity: 1.75,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const gaugeGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.03,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  let useMetricUnit = true;
  let currentHeadlightMode: HeadlightMode = 'off';

  const drawTMaxCluster = (state: MotorcyclePhysicsState) => {
    const ctx = tftCtx;
    ctx.clearRect(0, 0, 640, 204);

    // Helper for TMAX circular dials (aligned to GLB twin bezels at x = ±0.077m)
    const drawDial = (cx: number, cy: number, radius: number, needleFrac: number, isTach: boolean) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#070b14';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = isTach ? '#38bdf8' : '#2563eb';
      ctx.stroke();

      const startAng = Math.PI * 0.78;
      const sweepAng = Math.PI * 1.44;
      const steps = isTach ? 10 : 12;
      for (let i = 0; i <= steps; i += 1) {
        const f = i / steps;
        const a = startAng + f * sweepAng;
        const rIn = radius - 16;
        const rOut = radius - 6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        ctx.lineWidth = i % 2 === 0 ? 3 : 1.5;
        ctx.strokeStyle = isTach && f >= 0.8 ? '#ef4444' : '#cbd5e1';
        ctx.stroke();
      }

      // Sweeping needle
      const nAng = startAng + Math.min(1, Math.max(0, needleFrac)) * sweepAng;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(nAng) * 14, cy - Math.sin(nAng) * 14);
      ctx.lineTo(cx + Math.cos(nAng) * (radius - 14), cy + Math.sin(nAng) * (radius - 14));
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ef4444';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.restore();
    };

    const speedVal = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    const maxSpeedScale = useMetricUnit ? 220 : 140;
    const rpmFrac = Math.min(1, Math.max(0, state.rpm / spec.maxRpm));

    // Left dial: Speedometer
    drawDial(89, 102, 84, speedVal / maxSpeedScale, false);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(speedVal), 89, 148);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(useMetricUnit ? 'km/h' : 'mph', 89, 165);

    // Right dial: Tachometer + RPM
    drawDial(551, 102, 84, rpmFrac, true);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${(state.rpm / 1000).toFixed(1)}`, 551, 146);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('x1000 RPM', 551, 163);

    // Center Multi-Info LCD Panel (x = 248..392, y = 16..188)
    ctx.fillStyle = '#070c17';
    ctx.fillRect(248, 16, 144, 172);
    ctx.strokeStyle = '#1e40af';
    ctx.lineWidth = 3;
    ctx.strokeRect(248, 16, 144, 172);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YAMAHA TMAX', 320, 38);

    const gearLabel = state.speedMs < 0.4 && state.throttleApplied < 0.05 ? 'N' : 'D';
    ctx.fillStyle = gearLabel === 'N' ? '#10b981' : '#2563eb';
    ctx.fillRect(284, 52, 72, 62);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px monospace';
    ctx.fillText(gearLabel, 320, 100);

    // Fuel bar
    const fuelW = Math.round((108 * state.fuelPercent) / 100);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(266, 128, 108, 10);
    ctx.fillStyle = state.fuelPercent < 20 ? '#ef4444' : '#22c55e';
    ctx.fillRect(266, 128, fuelW, 10);

    // Signals & Headlight indicator
    const leftOn = state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
    const rightOn = state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');
    ctx.fillStyle = leftOn ? '#22c55e' : 'rgba(148, 163, 184, 0.25)';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('◀', 274, 170);
    ctx.fillStyle = rightOn ? '#22c55e' : 'rgba(148, 163, 184, 0.25)';
    ctx.fillText('▶', 366, 170);

    if (currentHeadlightMode !== 'off') {
      ctx.fillStyle = currentHeadlightMode === 'high' ? '#38bdf8' : '#34d399';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(currentHeadlightMode === 'high' ? 'HI' : 'LO', 320, 168);
    }

    tftTex.needsUpdate = true;
  };

  let isDisposed = false;

  const modelUrl = spec.gltfModelUrl ?? '/models/tmax.glb';
  loadGlbTemplate(modelUrl)
    .then((template) => {
      if (isDisposed) return;

      const model = cloneGlbScene(template);
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);

      // Normalize scale so length ~ 2.20 meters
      const targetL = spec.gltfTargetLength ?? 2.2;
      const rawL = Math.max(size.x, size.z, 0.1);
      const scale = targetL / rawL;

      model.scale.setScalar(scale);
      model.position.set(0, 0, 0);
      model.rotation.y = spec.gltfRotationY ?? 0;
      model.updateMatrixWorld(true);

      // Pitch forward slightly so front tire (raw minY=0.0285) and rear tire (raw minY=0.0000)
      // BOTH sit dead-flush on asphalt at y = 0.000m
      const rawFrontY = 0.3166;
      const rawFrontZ = 0.8124;
      const rawRearY = 0.3202;
      const rawRearZ = -0.7805;
      const pitchFix = Math.atan2(0.0285, rawFrontZ - rawRearZ);
      const rootWrap = new THREE.Group();
      rootWrap.add(model);
      rootWrap.rotation.x = pitchFix;
      rootWrap.position.y = Math.sin(pitchFix) * rawRearZ;
      rootWrap.updateMatrixWorld(true);

      const fCenter = new THREE.Vector3(0, rawFrontY, rawFrontZ).applyMatrix4(rootWrap.matrixWorld);
      const rCenter = new THREE.Vector3(0, rawRearY, rawRearZ).applyMatrix4(rootWrap.matrixWorld);
      frontAxleY = fCenter.y;
      frontAxleZ = fCenter.z;
      rearAxleY = rCenter.y;
      rearAxleZ = rCenter.z;
      frontTireRadius = 0.288;
      rearTireRadius = 0.320;

      frontWheelGroup.position.set(0, frontAxleY, frontAxleZ - STEER_Z);
      rearWheelGroup.position.set(0, rearAxleY, rearAxleZ);
      swingarmGroup.position.set(0, rearAxleY, -0.22);

      const bodyGroup = new THREE.Group();
      bodyGroup.name = 'TMaxStaticBody';
      const steerPartsGroup = new THREE.Group();
      steerPartsGroup.name = 'TMaxHandlebarAndForks';
      steeringGroup.add(steerPartsGroup);

      // Exact TMAX handlebar ("guidon"), switches, grips, center cover, forks, fender & axle collar meshes
      const steerWholeMeshes = new Set([
        'Mesh_4',  // grips & bar ends
        'Mesh_6',  // handlebar switches, levers & controls
        'Mesh_15', // handlebar center clamp cover
        'Mesh_1',  // upper clamp trim
        'Mesh_39', // front forks
        'Mesh_11', // triple clamps
        'Mesh_8',  // front axle cap
        'Mesh_36', // front mudguard / calipers
      ]);
      // Real TMAX wheel-bearing meshes split cleanly by connected component
      const wheelSplitMeshes = new Set([
        'Mesh_45', // front & rear tires (mudguard.6) + rear hub
        'Mesh_48', // front & rear rims, spokes & hubs (wheel_front.2)
        'Mesh_49', // front & rear rim accent rings & bolts (wheel_front.4)
        'Mesh_50', // front brake rotor/bolts (rear caliper stays static!)
        'Mesh_17', // front hub center nut (wheel_front.5)
        'Mesh_16', // rear brake disc / belt pulley (wheel_front.7)
      ]);

      const upgradedMats = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
      const glowPos: number[] = [];

      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const m = node.material as THREE.MeshStandardMaterial;
        let activeMat: THREE.Material = m;
        const lowerMat = m?.name?.toLowerCase() ?? '';

        if (m) {
          const isGlass = m.transparent || lowerMat.includes('glass');
          const isLamp = lowerMat === 'right_front_light';
          const isRim =
            lowerMat === 'wheel_front.2' ||
            lowerMat === 'wheel_front.4' ||
            lowerMat === 'wheel_front.5';
          const isHardwareMetal =
            lowerMat.startsWith('forks_') ||
            lowerMat === 'wheel_front.1' ||
            lowerMat === 'wheel_front.7' ||
            lowerMat === 'logo.0';
          const isTireOrMatteTrim =
            lowerMat.includes('wheel_rear') ||
            lowerMat === 'wheel_front.3' ||
            lowerMat.includes('tire') ||
            lowerMat.includes('rubber') ||
            lowerMat.includes('seat') ||
            lowerMat.includes('mudguard') ||
            lowerMat.startsWith('.') ||
            lowerMat === 'material_7' ||
            lowerMat === 'material_8_material' ||
            lowerMat === 'material_9_material' ||
            lowerMat === 'mesh_0189.0' ||
            lowerMat === 'mesh_0198.0';

          if (!isTireOrMatteTrim && !isGlass) {
            let phys = upgradedMats.get(m);
            if (!phys) {
              if (isLamp) {
                phys = trackMat(
                  upgradeStandardToPhysical(m, {
                    clearcoat: 0.85,
                    clearcoatRoughness: 0.05,
                    envMapIntensity: 1.35,
                  }),
                );
              } else if (isRim) {
                phys = trackMat(
                  upgradeStandardToPhysical(m, {
                    clearcoat: 0.35,
                    clearcoatRoughness: 0.14,
                    envMapIntensity: 1.15,
                  }),
                );
                phys.metalness = 0.82;
                phys.roughness = 0.28;
                rimMaterials.push(phys);
              } else if (isHardwareMetal) {
                phys = trackMat(
                  upgradeStandardToPhysical(m, {
                    clearcoat: 0.2,
                    clearcoatRoughness: 0.16,
                    envMapIntensity: 1.05,
                  }),
                );
                phys.metalness = 0.72;
                phys.roughness = 0.34;
              } else {
                phys = trackMat(upgradeStandardToPhysical(m));
                applyTMaxBodyFinish(phys, activeFinish);
                bodyFinishMats.push(phys);
              }
              upgradedMats.set(m, phys);
              m.dispose();
            }
            activeMat = phys;
          } else {
            if (!isGlass) {
              m.roughness = 0.86;
              m.metalness = 0.04;
              m.envMapIntensity = 0.48;
            } else {
              m.envMapIntensity = 1.25;
            }
            if (lowerMat === 'glass.001') {
              m.emissive = new THREE.Color(0xedf4ff);
              m.emissiveIntensity = 0;
              frontGlassMats.push(m);
            }
            if (isRim) rimMaterials.push(m);
          }
        }

        const srcGeo = node.geometry as THREE.BufferGeometry;
        const data = bakeMeshAttributes(srcGeo, node.matrixWorld);
        if (!data) return;

        // Collect real front headlight faces for conformal glow overlay
        if (lowerMat === 'right_front_light' || lowerMat === 'glass.001') {
          const { bakedPos, indexAttr, triCount } = data;
          for (let i = 0; i + 2 < triCount; i += 3) {
            const ia = indexAttr ? indexAttr.getX(i) : i;
            const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
            const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;
            const cx = (bakedPos[ia * 3] + bakedPos[ib * 3] + bakedPos[ic * 3]) / 3;
            const cy = (bakedPos[ia * 3 + 1] + bakedPos[ib * 3 + 1] + bakedPos[ic * 3 + 1]) / 3;
            const cz = (bakedPos[ia * 3 + 2] + bakedPos[ib * 3 + 2] + bakedPos[ic * 3 + 2]) / 3;
            if (cz < 0.72 || cy < 0.66 || cy > 0.90 || Math.abs(cx) > 0.21) continue;
            glowPos.push(
              bakedPos[ia * 3], bakedPos[ia * 3 + 1], bakedPos[ia * 3 + 2] + 0.0012,
              bakedPos[ib * 3], bakedPos[ib * 3 + 1], bakedPos[ib * 3 + 2] + 0.0012,
              bakedPos[ic * 3], bakedPos[ic * 3 + 1], bakedPos[ic * 3 + 2] + 0.0012,
            );
          }
        }

        const allTris = (out: number[]) => {
          for (let i = 0; i + 2 < data.triCount; i += 3) {
            out.push(
              data.indexAttr ? data.indexAttr.getX(i) : i,
              data.indexAttr ? data.indexAttr.getX(i + 1) : i + 1,
              data.indexAttr ? data.indexAttr.getX(i + 2) : i + 2,
            );
          }
        };

        if (node.name === 'Mesh_12') {
          // Real handlebar mirror glass lenses in tmax.glb: split rear-facing mirror faces per side onto steeringGroup!
          const { bakedPos, indexAttr, triCount } = data;
          const leftMirrorTris: number[] = [];
          const rightMirrorTris: number[] = [];
          const bezelTris: number[] = [];
          const tmpA = new THREE.Vector3();
          const tmpB = new THREE.Vector3();
          const tmpC = new THREE.Vector3();
          const e1 = new THREE.Vector3();
          const e2 = new THREE.Vector3();
          const fn = new THREE.Vector3();

          for (let i = 0; i + 2 < triCount; i += 3) {
            const ia = indexAttr ? indexAttr.getX(i) : i;
            const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
            const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;
            const ax = bakedPos[ia * 3];
            const ay = bakedPos[ia * 3 + 1];
            const az = bakedPos[ia * 3 + 2];
            const bx = bakedPos[ib * 3];
            const by = bakedPos[ib * 3 + 1];
            const bz = bakedPos[ib * 3 + 2];
            const cxv = bakedPos[ic * 3];
            const cyv = bakedPos[ic * 3 + 1];
            const czv = bakedPos[ic * 3 + 2];
            tmpA.set(ax, ay, az);
            tmpB.set(bx, by, bz);
            tmpC.set(cxv, cyv, czv);
            e1.subVectors(tmpB, tmpA);
            e2.subVectors(tmpC, tmpA);
            fn.crossVectors(e1, e2).normalize();
            const cx = (ax + bx + cxv) / 3;
            if (fn.z < -0.45) {
              if (cx > 0) leftMirrorTris.push(ia, ib, ic);
              else rightMirrorTris.push(ia, ib, ic);
            } else {
              bezelTris.push(ia, ib, ic);
            }
          }
          if (leftMirrorTris.length > 0) {
            const lmGeo = applyPlanarUVs(
              trackGeo(buildSubGeometry(data, srcGeo, leftMirrorTris, 0, 0, STEER_Z)),
              { flipU: false },
            );
            steerPartsGroup.add(new THREE.Mesh(lmGeo, mirrorGlassMat));
          }
          if (rightMirrorTris.length > 0) {
            const rmGeo = applyPlanarUVs(
              trackGeo(buildSubGeometry(data, srcGeo, rightMirrorTris, 0, 0, STEER_Z)),
              { flipU: false },
            );
            steerPartsGroup.add(new THREE.Mesh(rmGeo, mirrorGlassMat));
          }
          if (bezelTris.length > 0) {
            steerPartsGroup.add(
              new THREE.Mesh(trackGeo(buildSubGeometry(data, srcGeo, bezelTris, 0, 0, STEER_Z)), activeMat),
            );
          }
          return;
        }

        if (node.name === 'Mesh_46') {
          // Real TMAX windscreen ("visière") is the upper (500t) component of Mesh_46; render as real clear tinted glass!
          const { find, comps } = findConnectedComponents(data, 1500);
          for (const cb of comps.values()) {
            if (cb.minY > 1.0) {
              cb.target = 3;
            }
          }
          const visorTris: number[] = [];
          const otherTris: number[] = [];
          for (let i = 0; i + 2 < data.triCount; i += 3) {
            const ia = data.indexAttr ? data.indexAttr.getX(i) : i;
            const ib = data.indexAttr ? data.indexAttr.getX(i + 1) : i + 1;
            const ic = data.indexAttr ? data.indexAttr.getX(i + 2) : i + 2;
            if (comps.get(find(ia))!.target === 3) visorTris.push(ia, ib, ic);
            else otherTris.push(ia, ib, ic);
          }
          if (visorTris.length > 0) {
            const vm = new THREE.Mesh(
              trackGeo(buildSubGeometry(data, srcGeo, visorTris, 0, 0, 0)),
              windscreenGlassMat,
            );
            vm.castShadow = false;
            vm.receiveShadow = false;
            vm.renderOrder = 4;
            bodyGroup.add(vm);
          }
          if (otherTris.length > 0) {
            const om = new THREE.Mesh(trackGeo(buildSubGeometry(data, srcGeo, otherTris, 0, 0, 0)), activeMat);
            om.castShadow = false;
            om.receiveShadow = false;
            bodyGroup.add(om);
          }
          return;
        }

        if (node.name === 'Mesh_18') {
          // Twin (43t) instrument cover lenses in Mesh_18 must be clear protective glass so the real counter is visible!
          const { find, comps } = findConnectedComponents(data, 1500);
          for (const cb of comps.values()) {
            if (cb.tris === 43 && cb.minY > 1.02 && cb.maxY < 1.15 && cb.minZ > 0.49 && cb.maxZ < 0.595) {
              cb.target = 3;
            }
          }
          const glassTris: number[] = [];
          const trimTris: number[] = [];
          for (let i = 0; i + 2 < data.triCount; i += 3) {
            const ia = data.indexAttr ? data.indexAttr.getX(i) : i;
            const ib = data.indexAttr ? data.indexAttr.getX(i + 1) : i + 1;
            const ic = data.indexAttr ? data.indexAttr.getX(i + 2) : i + 2;
            if (comps.get(find(ia))!.target === 3) glassTris.push(ia, ib, ic);
            else trimTris.push(ia, ib, ic);
          }
          if (trimTris.length > 0) {
            const tm = new THREE.Mesh(trackGeo(buildSubGeometry(data, srcGeo, trimTris, 0, 0, 0)), activeMat);
            tm.castShadow = true;
            tm.receiveShadow = true;
            bodyGroup.add(tm);
          }
          if (glassTris.length > 0) {
            const gm = new THREE.Mesh(
              trackGeo(buildSubGeometry(data, srcGeo, glassTris, 0, 0, 0)),
              gaugeGlassMat,
            );
            gm.castShadow = false;
            gm.receiveShadow = false;
            gm.renderOrder = 3;
            bodyGroup.add(gm);
          }
          return;
        }

        if (node.name === 'Mesh_34') {
          // Move TMAX mirror housings/stalks on handlebars onto steeringGroup while keeping rear body trim static
          const { find, comps } = findConnectedComponents(data, 1500);
          for (const cb of comps.values()) {
            const cy = (cb.minY + cb.maxY) * 0.5;
            const cz = (cb.minZ + cb.maxZ) * 0.5;
            if (cy > 1.06 && cz > 0.25 && cz < 0.44) {
              cb.target = 3;
            }
          }
          const bodyTris: number[] = [];
          const steerTris: number[] = [];
          for (let i = 0; i + 2 < data.triCount; i += 3) {
            const ia = data.indexAttr ? data.indexAttr.getX(i) : i;
            const ib = data.indexAttr ? data.indexAttr.getX(i + 1) : i + 1;
            const ic = data.indexAttr ? data.indexAttr.getX(i + 2) : i + 2;
            if (comps.get(find(ia))!.target === 3) steerTris.push(ia, ib, ic);
            else bodyTris.push(ia, ib, ic);
          }
          if (bodyTris.length > 0) {
            const bm = new THREE.Mesh(trackGeo(buildSubGeometry(data, srcGeo, bodyTris, 0, 0, 0)), activeMat);
            bm.castShadow = true;
            bm.receiveShadow = true;
            bodyGroup.add(bm);
          }
          if (steerTris.length > 0) {
            const sm = new THREE.Mesh(trackGeo(buildSubGeometry(data, srcGeo, steerTris, 0, 0, STEER_Z)), activeMat);
            sm.castShadow = true;
            sm.receiveShadow = true;
            steerPartsGroup.add(sm);
          }
          return;
        }

        if (steerWholeMeshes.has(node.name)) {
          const tris: number[] = [];
          allTris(tris);
          if (tris.length > 0) {
            const sm = new THREE.Mesh(
              trackGeo(buildSubGeometry(data, srcGeo, tris, 0, 0, STEER_Z)),
              activeMat,
            );
            sm.castShadow = true;
            sm.receiveShadow = true;
            steerPartsGroup.add(sm);
          }
          return;
        }

        if (!wheelSplitMeshes.has(node.name)) {
          const tris: number[] = [];
          allTris(tris);
          if (tris.length > 0) {
            const isGlass = lowerMat.includes('glass');
            const bm = new THREE.Mesh(
              trackGeo(buildSubGeometry(data, srcGeo, tris, 0, 0, 0)),
              activeMat,
            );
            bm.castShadow = !isGlass;
            bm.receiveShadow = !isGlass;
            bodyGroup.add(bm);
          }
          return;
        }

        const { find, comps } = findConnectedComponents(data, 1500);
        for (const cb of comps.values()) {
          const cy = (cb.minY + cb.maxY) * 0.5;
          const cz = (cb.minZ + cb.maxZ) * 0.5;
          const dF = Math.hypot(cy - frontAxleY, cz - frontAxleZ);
          const dR = Math.hypot(cy - rearAxleY, cz - rearAxleZ);

          if (node.name === 'Mesh_45' || node.name === 'Mesh_48' || node.name === 'Mesh_49') {
            if (dF < 0.08 && cz > 0) cb.target = 1;
            else if (dR < 0.08 && cz < 0) cb.target = 2;
          } else if (node.name === 'Mesh_50') {
            // Front brake rotor & bolts spin; static rear brake caliper stays on bodyGroup
            if (dF < 0.16 && cz > 0) cb.target = 1;
          } else if (node.name === 'Mesh_17') {
            cb.target = 1;
          } else if (node.name === 'Mesh_16') {
            cb.target = 2;
          }
        }

        const bodyTris: number[] = [];
        const frontTris: number[] = [];
        const rearTris: number[] = [];
        for (let i = 0; i + 2 < data.triCount; i += 3) {
          const ia = data.indexAttr ? data.indexAttr.getX(i) : i;
          const ib = data.indexAttr ? data.indexAttr.getX(i + 1) : i + 1;
          const ic = data.indexAttr ? data.indexAttr.getX(i + 2) : i + 2;
          const cls = comps.get(find(ia))!.target;
          if (cls === 1) frontTris.push(ia, ib, ic);
          else if (cls === 2) rearTris.push(ia, ib, ic);
          else bodyTris.push(ia, ib, ic);
        }

        if (bodyTris.length > 0) {
          const bm = new THREE.Mesh(
            trackGeo(buildSubGeometry(data, srcGeo, bodyTris, 0, 0, 0)),
            activeMat,
          );
          bm.castShadow = true;
          bm.receiveShadow = true;
          bodyGroup.add(bm);
        }
        if (frontTris.length > 0) {
          const fm = new THREE.Mesh(
            trackGeo(buildSubGeometry(data, srcGeo, frontTris, 0, frontAxleY, frontAxleZ)),
            activeMat,
          );
          fm.castShadow = true;
          fm.receiveShadow = true;
          frontWheelGroup.add(fm);
        }
        if (rearTris.length > 0) {
          const rm = new THREE.Mesh(
            trackGeo(buildSubGeometry(data, srcGeo, rearTris, 0, rearAxleY, rearAxleZ)),
            activeMat,
          );
          rm.castShadow = true;
          rm.receiveShadow = true;
          rearWheelGroup.add(rm);
        }
      });

      if (glowPos.length > 0) {
        const gGeo = trackGeo(new THREE.BufferGeometry());
        gGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
        const gMesh = new THREE.Mesh(gGeo, tmaxFrontLampOverlayMat);
        gMesh.renderOrder = 3;
        chassisGroup.add(gMesh);
      }

      chassisGroup.remove(placeholderGroup);
      chassisGroup.add(bodyGroup);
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
        mirrorGlassMat.metalness = 0.95;
        mirrorGlassMat.roughness = 0.04;
      }
      mirrorGlassMat.needsUpdate = true;
    },
    setSpeedUnit(useMetric: boolean) {
      useMetricUnit = useMetric;
    },
    updateFromPhysics(
      state: MotorcyclePhysicsState,
      isNightOrTunnel: boolean,
      headlightMode: HeadlightMode = 'off',
      nightFactor?: number,
    ) {
      currentHeadlightMode = headlightMode;
      const darkAmt = nightFactor ?? (isNightOrTunnel ? 1 : 0);

      root.position.set(state.x, state.y, state.z);
      root.rotation.set(0, state.heading, 0);

      const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.045;
      chassisGroup.position.y = rideHeightOffset;
      chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

      // Simultaneous turning of handlebars ("guidon"), forks, fender & front wheel!
      steeringGroup.rotation.y = state.steerAngle;

      // Exact 1:1 rolling spin on both real wheels
      const frontSpin = state.wheelSpinRad * (0.32 / frontTireRadius);
      const rearSpin = state.wheelSpinRad * (0.32 / rearTireRadius);
      frontWheelGroup.rotation.x = frontSpin;
      rearWheelGroup.rotation.x = rearSpin;

      frontWheelGroup.position.y = frontAxleY + state.suspensionFront * 0.05;
      rearWheelGroup.position.y = rearAxleY + state.suspensionRear * 0.05;
      swingarmGroup.rotation.x = state.suspensionRear * 0.12;

      // Light emitted directly from the real tmax.glb twin front headlamp lenses
      lampRig.update(headlightMode, darkAmt, state.isInTunnel);
      headlightMat.emissiveIntensity =
        headlightMode === 'high' ? 4.6 : headlightMode === 'low' ? 3.1 : 0.35;
      tmaxFrontLampOverlayMat.opacity =
        headlightMode === 'high' ? 0.92 : headlightMode === 'low' ? 0.65 : 0.0;
      const glGlow = headlightMode === 'high' ? 4.2 : headlightMode === 'low' ? 2.6 : 0.0;
      for (let i = 0; i < frontGlassMats.length; i += 1) {
        frontGlassMats[i].emissiveIntensity = glGlow;
      }

      const isBraking = state.brakeApplied > 0.08;
      const tailOn = headlightMode !== 'off' || darkAmt > 0.3;
      brakeLightMat.emissiveIntensity = isBraking ? 4.4 : tailOn ? 1.65 : 0.72;
      brakePointLight.intensity = isBraking ? 3.8 * state.brakeApplied : tailOn ? 0.85 : 0.12;
      brakeHaloMat.opacity = isBraking ? 0.82 : tailOn ? 0.24 : 0.06;

      drawTMaxCluster(state);
    },
    applyCustomization(custom: BikeCustomization) {
      activeFinish = custom.finish;
      for (const pMat of paintMaterials) {
        pMat.color.set(custom.primaryColor);
        applyFinishToClearCoat(pMat, custom.finish);
      }
      for (const bfMat of bodyFinishMats) {
        applyTMaxBodyFinish(bfMat, custom.finish);
      }
      for (const rMat of rimMaterials) {
        rMat.color.set(custom.rimColor);
        rMat.needsUpdate = true;
      }
    },
    dispose() {
      isDisposed = true;
      lampRig.dispose();
      signalGlowTex.dispose();
      tftTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      customTextures.forEach((t) => t.dispose());
    },
  };
}
