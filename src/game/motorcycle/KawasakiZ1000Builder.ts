import * as THREE from 'three';
import type { BikeCustomization, HeadlightMode, MotorcycleSpec } from '../../config/types';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { BuiltMotorcycleRig } from './MotorcycleBuilder';
import { applyFinishToClearCoat, cloneGlbScene, loadGlbTemplate, upgradeStandardToPhysical } from './glbLoader';
import { buildMotorcycleLampRig } from './lampOptics';
import { applyPlanarUVs, bakeMeshAttributes, buildSubGeometry, findConnectedComponents } from './meshSplit';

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

  // Exact measured steering head & wheel axle centers/radii of z1000.glb (grounded flush at y = 0.000m)
  const STEER_Z = 0.455;
  let frontAxleY = 0.3115;
  let frontAxleZ = 0.7646;
  let rearAxleY = 0.3332;
  let rearAxleZ = -0.7332;
  let frontTireRadius = 0.3117;
  let rearTireRadius = 0.3332;

  // Unified steering pivot turning BOTH handlebars ("guidon") + forks + headlight cowl + fender + front wheel together
  const steeringGroup = new THREE.Group();
  steeringGroup.position.set(0, 0, STEER_Z);
  chassisGroup.add(steeringGroup);

  const frontWheelGroup = new THREE.Group();
  frontWheelGroup.position.set(0, frontAxleY, frontAxleZ - STEER_Z);
  steeringGroup.add(frontWheelGroup);

  const swingarmGroup = new THREE.Group();
  swingarmGroup.position.set(0, rearAxleY, -0.18);
  chassisGroup.add(swingarmGroup);

  const rearWheelGroup = new THREE.Group();
  rearWheelGroup.position.set(0, rearAxleY, rearAxleZ);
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

  // Preliminary preview wheel rings live INSIDE placeholderGroup so they vanish cleanly when GLB mounts
  const pFrontWheel = new THREE.Group();
  pFrontWheel.position.set(0, frontAxleY, frontAxleZ);
  const fTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.272, 0.052, 16, 32)), previewTireMat);
  fTire.rotation.y = Math.PI / 2;
  pFrontWheel.add(fTire);
  const fRim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 18)), previewRimMat);
  fRim.rotation.z = Math.PI / 2;
  pFrontWheel.add(fRim);
  placeholderGroup.add(pFrontWheel);

  const pRearWheel = new THREE.Group();
  pRearWheel.position.set(0, rearAxleY, rearAxleZ);
  const rTire = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.258, 0.075, 16, 32)), previewTireMat);
  rTire.rotation.y = Math.PI / 2;
  pRearWheel.add(rTire);
  const rRim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 18)), previewRimMat);
  rRim.rotation.z = Math.PI / 2;
  pRearWheel.add(rRim);
  placeholderGroup.add(pRearWheel);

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

  // Sugomi Quad-LED Headlight Rig mounted on steeringGroup so beams turn WITH the real fork-mounted Z1000 headlight!
  const lampRig = buildMotorcycleLampRig('kawasaki_z1000');
  lampRig.group.position.z = -STEER_Z;
  steeringGroup.add(lampRig.group);
  const headlightSpot = lampRig.mainSpot;
  const headlightTarget = lampRig.mainTarget;
  const headlightBeamMesh = lampRig.primaryBeamMesh;
  const vidrioMats: THREE.MeshStandardMaterial[] = [];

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
  fLeftHalo.position.set(0.24, 0.88, 0.74 - STEER_Z);
  steeringGroup.add(fLeftHalo);

  const fRightHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.14, 0.14)), rightBlinkerHaloMat);
  fRightHalo.position.set(-0.24, 0.88, 0.74 - STEER_Z);
  steeringGroup.add(fRightHalo);

  // --- Authentic 2014 Kawasaki Z1000 Dual-Tier Sugomi Cockpit Display ---
  // Sized & angled flush onto the real z1000.glb gauge pod face (turns WITH handlebars!)
  const maxAniso = isSoftwareGl ? 2 : 8;
  const tftCanvas = document.createElement('canvas');
  tftCanvas.width = 512;
  tftCanvas.height = 192;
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
  const tftScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.124, 0.046)), tftScreenMat);
  tftScreenMesh.position.set(0, 1.0715, 0.4495 - STEER_Z);
  tftScreenMesh.rotation.set(0.34, Math.PI, 0);
  tftScreenMesh.renderOrder = 2;
  steeringGroup.add(tftScreenMesh);

  let useMetricUnit = true;
  let currentHeadlightMode: HeadlightMode = 'off';

  const drawZ1000SugomiCluster = (state: MotorcyclePhysicsState) => {
    const ctx = tftCtx;
    ctx.clearRect(0, 0, 512, 192);

    ctx.save();
    // Clip to authentic tapered octagonal/arched 2014 Z1000 Sugomi housing silhouette
    ctx.beginPath();
    ctx.moveTo(86, 18);
    ctx.quadraticCurveTo(256, 2, 426, 18);
    ctx.lineTo(504, 62);
    ctx.lineTo(486, 128);
    ctx.lineTo(392, 184);
    ctx.lineTo(120, 184);
    ctx.lineTo(26, 128);
    ctx.lineTo(8, 62);
    ctx.closePath();
    ctx.clip();

    // Deep Sugomi dark smoke LCD backdrop
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, 512, 192);

    // Metallic dark outer trim stroke
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.stroke();

    // --- Tier 1: Sweeping Upper LED Bar-Graph Tachometer (4,000 to 12,000 RPM) ---
    const totalUpperLeds = 24;
    const rpmFracUpper = Math.min(1, Math.max(0, (state.rpm - 4000) / (spec.maxRpm - 4000)));
    const litUpper = state.rpm < 4000 ? 0 : Math.round(rpmFracUpper * totalUpperLeds);

    for (let i = 0; i < totalUpperLeds; i += 1) {
      const t = i / (totalUpperLeds - 1);
      const bx = 72 + t * 360;
      const archY = 24 - Math.sin(t * Math.PI) * 10;
      const isRedline = i >= 20;
      const isWarning = i >= 16;
      const isActive = i < litUpper;

      ctx.fillStyle = !isActive
        ? 'rgba(148, 163, 184, 0.16)'
        : isRedline
          ? '#ef4444'
          : isWarning
            ? '#f97316'
            : '#f8fafc';
      ctx.fillRect(bx - 5, archY, 10, 14);
    }

    // RPM numbers along arc (4, 6, 8, 10, 12)
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    for (let num = 4; num <= 12; num += 2) {
      const t = (num - 4) / 8;
      const lx = 72 + t * 360;
      const ly = 50 - Math.sin(t * Math.PI) * 8;
      ctx.fillText(String(num), lx, ly);
    }

    // --- Tier 2: Lower amber-lit LCD panel (0-4000 RPM bar + Speedo + Gear) ---
    const lowerBars = 8;
    const lowerFrac = Math.min(1, Math.max(0, state.rpm / 4000));
    const litLower = Math.round(lowerFrac * lowerBars);
    for (let i = 0; i < lowerBars; i += 1) {
      ctx.fillStyle = i < litLower ? '#f59e0b' : 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(46 + i * 16, 62, 12, 7);
    }

    // Brand label
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Z1000', 46, 86);

    // Digital Speedometer
    const speedVal = Math.round(state.speedMs * (useMetricUnit ? 3.6 : 2.23694));
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 64px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(speedVal).padStart(3, '0'), 246, 134);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(useMetricUnit ? 'km/h' : 'mph', 316, 134);

    // Gear Indicator box on right side
    const isStationary = state.speedMs < 0.4 && state.throttleApplied < 0.05;
    const gearLabel = isStationary ? 'N' : String(state.gear);
    ctx.fillStyle = gearLabel === 'N' ? '#10b981' : '#1e293b';
    ctx.fillRect(386, 70, 68, 68);
    ctx.fillStyle = gearLabel === 'N' ? '#042f1a' : '#ffffff';
    ctx.font = 'bold 50px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearLabel, 420, 122);

    // Left badge: ABS / ECO + Lean angle
    const leanDeg = Math.round(Math.abs((state.leanAngle * 180) / Math.PI));
    const leanDir = state.leanAngle > 0.04 ? 'R' : state.leanAngle < -0.04 ? 'L' : '';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`LEAN ${leanDeg}°${leanDir}`, 46, 130);

    // Bottom status bar: Fuel + Turn signals + Beam
    const fuelSegments = 6;
    const litFuel = Math.round((state.fuelPercent / 100) * fuelSegments);
    for (let f = 0; f < fuelSegments; f += 1) {
      ctx.fillStyle = f < litFuel ? (f < 2 ? '#ef4444' : '#f59e0b') : 'rgba(71, 85, 105, 0.35)';
      ctx.fillRect(142 + f * 18, 156, 14, 9);
    }

    const leftOn = state.turnSignalLit && (state.turnSignal === 'left' || state.turnSignal === 'hazard');
    const rightOn = state.turnSignalLit && (state.turnSignal === 'right' || state.turnSignal === 'hazard');
    ctx.fillStyle = leftOn ? '#22c55e' : 'rgba(100, 116, 139, 0.25)';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('◀', 284, 166);
    ctx.fillStyle = rightOn ? '#22c55e' : 'rgba(100, 116, 139, 0.25)';
    ctx.fillText('▶', 370, 166);

    if (currentHeadlightMode !== 'off') {
      ctx.fillStyle = currentHeadlightMode === 'high' ? '#38bdf8' : '#22c55e';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(currentHeadlightMode === 'high' ? 'HI' : 'LO', 327, 165);
    }

    ctx.restore();
    tftTex.needsUpdate = true;
  };

  let isDisposed = false;

  // Load the full sculpted 2014 Kawasaki Z1000 GLB asset and split its real wheels onto spinning pivots
  const modelUrl = spec.gltfModelUrl ?? '/models/z1000.glb';
  loadGlbTemplate(modelUrl)
    .then((template) => {
      if (isDisposed) return;

      const model = cloneGlbScene(template);

      // Exact 1:1 scale transform (base space before grounding pitch)
      const scale = 0.00242282;
      const yOffset = 285.77;
      model.rotation.y = Math.PI;
      model.position.set(0, yOffset * scale, 0);
      model.scale.setScalar(scale);
      model.updateMatrixWorld(true);

      // Subtle forward pitch so front tire (raw minY=0.0233) and rear tire (raw minY=-0.0015)
      // BOTH sit dead-flush on asphalt at y = 0.000m (±0.2mm)
      const rawFrontY = 0.3348;
      const rawFrontZ = 0.7592;
      const rawRearY = 0.3317;
      const rawRearZ = -0.7388;
      const pitchFix = Math.atan2(0.0248, rawFrontZ - rawRearZ);
      const rootWrap = new THREE.Group();
      rootWrap.add(model);
      rootWrap.rotation.x = pitchFix;
      rootWrap.position.y = 0.0015 + Math.sin(pitchFix) * rawRearZ;
      rootWrap.updateMatrixWorld(true);

      // Exact transformed axle centers matching true connected-component tire, rim & rotor circles
      const fCenter = new THREE.Vector3(0, rawFrontY, rawFrontZ).applyMatrix4(rootWrap.matrixWorld);
      const rCenter = new THREE.Vector3(0, rawRearY, rawRearZ).applyMatrix4(rootWrap.matrixWorld);
      frontAxleY = fCenter.y;
      frontAxleZ = fCenter.z;
      rearAxleY = rCenter.y;
      rearAxleZ = rCenter.z;
      frontTireRadius = 0.3117;
      rearTireRadius = 0.3332;

      frontWheelGroup.position.set(0, frontAxleY, frontAxleZ - STEER_Z);
      rearWheelGroup.position.set(0, rearAxleY, rearAxleZ);
      swingarmGroup.position.set(0, rearAxleY, -0.18);

      const upgradedMats = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
      const bodyGroup = new THREE.Group();
      bodyGroup.name = 'Z1000StaticBody';
      const steerPartsGroup = new THREE.Group();
      steerPartsGroup.name = 'Z1000HandlebarAndForks';
      steeringGroup.add(steerPartsGroup);

      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const origMat = node.material as THREE.MeshStandardMaterial;
        const matName = origMat?.name ?? '';
        let activeMat: THREE.Material = origMat;

        if (origMat) {
          if (matName === 'negrobrillante') {
            let phys = upgradedMats.get(origMat);
            if (!phys) {
              phys = upgradeStandardToPhysical(origMat, {
                clearcoat: 1.0,
                clearcoatRoughness: 0.03,
                envMapIntensity: 1.5,
              });
              applyFinishToClearCoat(phys, customization.finish);
              upgradedMats.set(origMat, phys);
              paintMaterials.push(phys);
              origMat.dispose();
            }
            activeMat = phys;
          } else if (matName === 'aluminio' || matName === 'cobre' || matName === 'cobre_0') {
            let phys = upgradedMats.get(origMat);
            if (!phys) {
              phys = upgradeStandardToPhysical(origMat, {
                clearcoat: 0.72,
                clearcoatRoughness: 0.08,
                envMapIntensity: 1.45,
              });
              upgradedMats.set(origMat, phys);
              if (matName === 'aluminio') rimMaterials.push(phys);
              origMat.dispose();
            }
            activeMat = phys;
          } else {
            origMat.envMapIntensity = 1.25;
            if (matName === 'vidrio') {
              origMat.emissive = new THREE.Color(0xd6ecff);
              origMat.emissiveIntensity = 0;
              origMat.transparent = true;
              origMat.opacity = 0.65;
              vidrioMats.push(origMat);
            }
          }
        }

        const srcGeo = node.geometry as THREE.BufferGeometry;
        const data = bakeMeshAttributes(srcGeo, node.matrixWorld);
        if (!data) return;

        const { indexAttr, triCount } = data;
        const bodyTris: number[] = [];
        const frontTris: number[] = [];
        const rearTris: number[] = [];
        const steerTris: number[] = [];
        const mirrorTris: number[] = [];

        if (node.name === 'defaultMaterial_10') {
          // Real Sugomi twin headlight glass (`vidrio`) turns WITH the fork-mounted cowl
          for (let i = 0; i + 2 < triCount; i += 3) {
            steerTris.push(
              indexAttr ? indexAttr.getX(i) : i,
              indexAttr ? indexAttr.getX(i + 1) : i + 1,
              indexAttr ? indexAttr.getX(i + 2) : i + 2,
            );
          }
        } else {
          // Weld UV seams (0.5mm spatial grid) so every wheel AND steering component moves as a whole unbroken unit.
          const { find, comps } = findConnectedComponents(data, 2000);
          const mirrorCompRoots = new Set<number>();

          for (const [compRoot, cb] of comps.entries()) {
            const cx = (cb.minX + cb.maxX) * 0.5;
            const cy = (cb.minY + cb.maxY) * 0.5;
            const cz = (cb.minZ + cb.maxZ) * 0.5;
            const ax = Math.abs(cx);
            const dF = Math.hypot(cy - frontAxleY, cz - frontAxleZ);
            const dR = Math.hypot(cy - rearAxleY, cz - rearAxleZ);
            const maxSz = Math.max(cb.maxY - cb.minY, cb.maxZ - cb.minZ);

            // 1. Wheel parts (front -> target 1, rear -> target 2)
            if (node.name === 'defaultMaterial_6') {
              if (dF < 0.02 && maxSz > 0.55) cb.target = 1;
              else if (dR < 0.02 && maxSz > 0.55) cb.target = 2;
            } else if (node.name === 'defaultMaterial_5') {
              if (dF < 0.02 && maxSz > 0.15 && ax < 0.085) cb.target = 1;
              else if (dF > 0.095 && dF < 0.125 && ax > 0.060 && ax < 0.078 && maxSz < 0.03) cb.target = 1;
              else if (dR < 0.02 && maxSz > 0.35 && ax < 0.085) cb.target = 2;
            } else if (node.name === 'defaultMaterial_8') {
              if (dF < 0.02 && maxSz > 0.42) cb.target = 1;
              else if (dR < 0.02 && maxSz > 0.42) cb.target = 2;
            } else if (node.name === 'defaultMaterial_7') {
              if (dF < 0.02 && maxSz > 0.28 && ax < 0.085) cb.target = 1;
              else if (dF > 0.03 && dF < 0.08 && ax > 0.065 && ax < 0.082 && maxSz < 0.03) cb.target = 1;
            } else if (node.name === 'defaultMaterial_2') {
              if (dR < 0.02 && maxSz > 0.12 && ax < 0.085) cb.target = 2;
              else if (dR > 0.075 && dR < 0.105 && cx < -0.060 && cx > -0.078 && maxSz < 0.03) cb.target = 2;
              else if (dR > 0.050 && dR < 0.078 && cx > 0.065 && cx < 0.085 && maxSz < 0.03) cb.target = 2;
              else if (
                cb.minX > 0.315 &&
                cb.maxX < 0.42 &&
                cb.minY > 0.95 &&
                cb.maxY < 1.055 &&
                cb.minZ > 0.288 &&
                cb.maxZ < 0.315
              ) {
                // Real bar-end mirror glass lens in z1000.glb
                cb.target = 3;
                mirrorCompRoots.add(compRoot);
              }
            }

            // 2. Steering assembly ("guidon", mirrors, levers, triple clamps, forks, calipers, front fender & Sugomi cowl)
            if (cb.target === 0 && node.name !== 'defaultMaterial_3' && node.name !== 'defaultMaterial_4' && node.name !== 'defaultMaterial_9') {
              const isFrontEnd = cb.minZ > 0.28 && cb.maxZ > 0.34;
              const isHandlebarOrMirror = cb.minZ > 0.26 && cb.minY > 0.85 && ax > 0.12;
              const isFrontAxleCap = dF < 0.04 && ax > 0.10 && cb.minZ > 0.70;
              if (isFrontEnd || isHandlebarOrMirror || isFrontAxleCap) {
                cb.target = 3;
              }
            }
          }

          for (let i = 0; i + 2 < triCount; i += 3) {
            const ia = indexAttr ? indexAttr.getX(i) : i;
            const ib = indexAttr ? indexAttr.getX(i + 1) : i + 1;
            const ic = indexAttr ? indexAttr.getX(i + 2) : i + 2;
            const rootId = find(ia);
            if (mirrorCompRoots.has(rootId)) {
              mirrorTris.push(ia, ib, ic);
              continue;
            }
            const cls = comps.get(rootId)!.target;
            if (cls === 1) frontTris.push(ia, ib, ic);
            else if (cls === 2) rearTris.push(ia, ib, ic);
            else if (cls === 3) steerTris.push(ia, ib, ic);
            else bodyTris.push(ia, ib, ic);
          }
        }

        if (bodyTris.length > 0) {
          const bm = new THREE.Mesh(
            trackGeo(buildSubGeometry(data, srcGeo, bodyTris, 0, 0, 0)),
            activeMat,
          );
          bm.castShadow = matName !== 'vidrio';
          bm.receiveShadow = matName !== 'vidrio';
          bodyGroup.add(bm);
        }
        if (steerTris.length > 0) {
          const sm = new THREE.Mesh(
            trackGeo(buildSubGeometry(data, srcGeo, steerTris, 0, 0, STEER_Z)),
            activeMat,
          );
          sm.castShadow = matName !== 'vidrio';
          sm.receiveShadow = matName !== 'vidrio';
          steerPartsGroup.add(sm);
        }
        if (mirrorTris.length > 0) {
          const mirrorGeo = applyPlanarUVs(
            trackGeo(buildSubGeometry(data, srcGeo, mirrorTris, 0, 0, STEER_Z)),
            { flipU: false },
          );
          const mm = new THREE.Mesh(mirrorGeo, mirrorGlassMat);
          steerPartsGroup.add(mm);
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

      // Remove preliminary placeholder silhouette & preview rings, mount real grounded Z1000 body + wheels
      chassisGroup.remove(placeholderGroup);
      chassisGroup.add(bodyGroup);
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

      // 1. POSITION AND HEADING IN THE 3D WORLD
      root.position.set(state.x, state.y, state.z);
      root.rotation.set(0, state.heading, 0);

      // 2. Chassis suspension ride height & dynamic pitch / lean
      const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.045;
      chassisGroup.position.y = rideHeightOffset;
      chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

      // 3. Simultaneous steering of handlebars ("guidon"), mirrors, forks, headlight mask & front wheel!
      steeringGroup.rotation.y = state.steerAngle;

      // 4. Wheel rotation from physical rolling distance (exact 1:1 tire radius)
      const frontSpin = state.wheelSpinRad * (0.32 / frontTireRadius);
      const rearSpin = state.wheelSpinRad * (0.32 / rearTireRadius);
      frontWheelGroup.rotation.x = frontSpin;
      rearWheelGroup.rotation.x = rearSpin;

      // 5. Front fork & rear swingarm suspension pitch (anchored to exact measured axles)
      frontWheelGroup.position.y = frontAxleY + state.suspensionFront * 0.05;
      rearWheelGroup.position.y = rearAxleY + state.suspensionRear * 0.05;
      swingarmGroup.rotation.x = state.suspensionRear * 0.12;

      // 6. Working Sugomi Quad-LED Headlights emitted directly from real z1000.glb vidrio lenses
      lampRig.update(headlightMode, darkAmt, state.isInTunnel);
      headlightMat.emissiveIntensity =
        headlightMode === 'high' ? 4.8 : headlightMode === 'low' ? 3.2 : 0.35;
      const vidrioGlow = headlightMode === 'high' ? 4.8 : headlightMode === 'low' ? 2.9 : 0.0;
      const vidrioOpacity = headlightMode === 'off' ? 0.42 : 0.96;
      for (let i = 0; i < vidrioMats.length; i += 1) {
        vidrioMats[i].emissiveIntensity = vidrioGlow;
        vidrioMats[i].opacity = vidrioOpacity;
      }

      // 7. Working Rear Stop Lamp
      const isBraking = state.brakeApplied > 0.08;
      const tailOn = headlightMode !== 'off' || darkAmt > 0.3;
      brakeLightMat.emissiveIntensity = isBraking ? 4.4 : tailOn ? 1.65 : 0.72;
      brakePointLight.intensity = isBraking ? 3.8 * state.brakeApplied : tailOn ? 0.85 : 0.12;
      brakeHaloMat.opacity = isBraking ? 0.82 : tailOn ? 0.24 : 0.06;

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
        applyFinishToClearCoat(pMat, custom.finish);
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
