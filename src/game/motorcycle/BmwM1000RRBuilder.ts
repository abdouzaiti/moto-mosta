import * as THREE from 'three';
import type { BikeCustomization, HeadlightMode, MotorcycleSpec } from '../../config/types';
import type { ProceduralTexturePack } from '../../utils/proceduralTextures';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';
import type { BuiltMotorcycleRig } from './MotorcycleBuilder';
import { cloneGlbScene, disposeGlbMaterials, loadGlbTemplate, upgradeStandardToPhysical } from './glbLoader';
import { buildMotorcycleLampRig } from './lampOptics';
import { applyPlanarUVs, bakeMeshAttributes, buildSubGeometry, findConnectedComponents } from './meshSplit';

/**
 * Loads the sculpted BMW M 1000 RR GLB asset (/models/m1000rr.glb — single merged mesh),
 * grounds both real tires flush at y = 0.000m, cleanly splits the real front wheel, rear wheel,
 * and steering assembly (clip-on handlebars/"guidon", lower fork legs, calipers & front fender),
 * and animates steering and rolling spin simultaneously with the authentic frame-mounted M fairing.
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

  // Exact measured steering head & wheel axle constants of m1000rr.glb (post-pitchFix, grounded at y = 0.000m)
  const STEER_Z = 0.456;
  let frontAxleY = 0.3053;
  let frontAxleZ = 0.7350;
  let rearAxleY = 0.3151;
  let rearAxleZ = -0.7021;
  const frontTireRadius = 0.3053;
  const rearTireRadius = 0.3151;

  // Unified steering pivot turning clip-on handlebars ("guidon"), forks, fender, calipers & front wheel together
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

  // Signal Materials
  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b0d0d,
      emissive: 0xff1818,
      emissiveIntensity: 0.72,
      roughness: 0.15,
    }),
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c222c,
      emissive: 0xdbeafe,
      emissiveIntensity: 0.45,
      metalness: 0.82,
      roughness: 0.1,
    }),
  );
  const mirrorGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e8f5,
      emissive: 0xffffff,
      emissiveIntensity: 0,
      metalness: 0.94,
      roughness: 0.05,
    }),
  );

  // Soft radial light halo texture for Stop Lamp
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

  const brakePointLight = new THREE.PointLight(0xff1e1e, 0.15, 4.5, 2.0);
  brakePointLight.position.set(0, 0.96, -1.04);
  brakePointLight.castShadow = false;
  chassisGroup.add(brakePointLight);

  const brakeHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.32, 0.18)), brakeHaloMat);
  brakeHalo.position.set(0, 0.97, -0.96);
  brakeHalo.rotation.y = Math.PI;
  chassisGroup.add(brakeHalo);

  const lampRig = buildMotorcycleLampRig('bmw_m1000rr');
  chassisGroup.add(lampRig.group);
  const headlightSpot = lampRig.mainSpot;
  const headlightTarget = lampRig.mainTarget;
  const headlightBeamMesh = lampRig.primaryBeamMesh;

  // --- Full-Color 6.5" BMW M TFT Cockpit Dashboard (frame-mounted behind windscreen) ---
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

  let useMetricUnit = true;
  let tftCounter = 0;
  let currentHeadlightMode: HeadlightMode = 'off';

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

    if (currentHeadlightMode !== 'off') {
      ctx.fillStyle = currentHeadlightMode === 'high' ? '#38bdf8' : '#34d399';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(currentHeadlightMode === 'high' ? 'HI' : 'LO', 415, 232);
    }

    tftTex.needsUpdate = true;
  };

  let glbScene: THREE.Group | null = null;
  let isDisposed = false;
  const bmwLampGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const modelUrl = spec.gltfModelUrl ?? '/models/m1000rr.glb';
  loadGlbTemplate(modelUrl)
    .then((template) => {
      if (isDisposed) return;

      const model = cloneGlbScene(template);
      if (spec.gltfRotationY) {
        model.rotation.y = spec.gltfRotationY;
      }
      model.updateMatrixWorld(true);

      // Subtle pitch leveling so BOTH real tires (raw front minY=-0.0122, raw rear minY=-0.0067) sit flush at y = 0.000m
      const rawFrontY = 0.2931;
      const rawFrontZ = 0.7350;
      const rawRearY = 0.3084;
      const rawRearZ = -0.7021;
      const pitchFix = Math.atan2(-0.0122 - -0.0067, rawFrontZ - rawRearZ);
      const rootWrap = new THREE.Group();
      rootWrap.add(model);
      rootWrap.rotation.x = pitchFix;
      rootWrap.position.y = 0.0067 + Math.sin(pitchFix) * rawRearZ;
      rootWrap.updateMatrixWorld(true);

      const fCenter = new THREE.Vector3(0, rawFrontY, rawFrontZ).applyMatrix4(rootWrap.matrixWorld);
      const rCenter = new THREE.Vector3(0, rawRearY, rawRearZ).applyMatrix4(rootWrap.matrixWorld);
      frontAxleY = fCenter.y;
      frontAxleZ = fCenter.z;
      rearAxleY = rCenter.y;
      rearAxleZ = rCenter.z;

      frontWheelGroup.position.set(0, frontAxleY, frontAxleZ - STEER_Z);
      rearWheelGroup.position.set(0, rearAxleY, rearAxleZ);
      swingarmGroup.position.set(0, rearAxleY, -0.18);

      const bodyGroup = new THREE.Group();
      bodyGroup.name = 'BmwStaticBody';
      const steerPartsGroup = new THREE.Group();
      steerPartsGroup.name = 'BmwHandlebarAndForks';
      steeringGroup.add(steerPartsGroup);
      glbScene = bodyGroup;

      const upgradedMats = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
      const bodyClearCoatMats: THREE.MeshPhysicalMaterial[] = [];

      const tmpA = new THREE.Vector3();
      const tmpB = new THREE.Vector3();
      const tmpC = new THREE.Vector3();
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const fn = new THREE.Vector3();
      const glowPos: number[] = [];

      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const m = node.material as THREE.MeshStandardMaterial;
        let activeMat: THREE.Material = m;

        if (m) {
          let phys = upgradedMats.get(m);
          if (!phys) {
            phys = upgradeStandardToPhysical(m, {
              clearcoat: customization.finish === 'matte' ? 0.14 : 0.92,
              clearcoatRoughness: customization.finish === 'matte' ? 0.4 : 0.05,
              envMapIntensity: customization.finish === 'matte' ? 1.05 : 1.45,
            });
            upgradedMats.set(m, phys);
            bodyClearCoatMats.push(phys);
            m.dispose();
          }
          activeMat = phys;
        }

        const srcGeo = node.geometry as THREE.BufferGeometry;
        const data = bakeMeshAttributes(srcGeo, node.matrixWorld);
        if (!data) return;

        const { bakedPos, indexAttr, triCount } = data;
        const { find, comps } = findConnectedComponents(data, 2000);
        let tftCompRoot: number | null = null;
        for (const [compRoot, cb] of comps.entries()) {
          if (
            cb.tris === 48 &&
            cb.minX < -0.08 &&
            cb.maxX > 0.08 &&
            cb.minY > 0.915 &&
            cb.maxY < 1.02 &&
            cb.minZ > 0.565 &&
            cb.maxZ < 0.635
          ) {
            tftCompRoot = compRoot;
            break;
          }
        }

        const bodyTris: number[] = [];
        const frontTris: number[] = [];
        const rearTris: number[] = [];
        const steerTris: number[] = [];
        const tftTris: number[] = [];
        const leftMirrorTris: number[] = [];
        const rightMirrorTris: number[] = [];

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

          const cx = (ax + bx + cxv) / 3;
          const cy = (ay + by + cyv) / 3;
          const cz = (az + bz + czv) / 3;
          const absX = Math.abs(cx);

          tmpA.set(ax, ay, az);
          tmpB.set(bx, by, bz);
          tmpC.set(cxv, cyv, czv);
          e1.subVectors(tmpB, tmpA);
          e2.subVectors(tmpC, tmpA);
          fn.crossVectors(e1, e2).normalize();

          // Collect real twin recessed headlight lens faces (flanking central ram-air duct)
          if (absX >= 0.056 && absX <= 0.192 && cy >= 0.752 && cy <= 0.865 && cz >= 0.728 && fn.z >= 0.42) {
            glowPos.push(ax, ay, az + 0.0015, bx, by, bz + 0.0015, cxv, cyv, czv + 0.0015);
          }

          // Real BMW fairing mirror glass faces (19 tris per side inside housings)
          if (
            absX >= 0.295 &&
            absX <= 0.442 &&
            cy >= 1.050 &&
            cy <= 1.150 &&
            cz >= 0.495 &&
            cz <= 0.540 &&
            fn.z <= -0.75
          ) {
            if (cx > 0) leftMirrorTris.push(ia, ib, ic);
            else rightMirrorTris.push(ia, ib, ic);
            continue;
          }

          // Real BMW 6.5" TFT display panel triangles
          if (tftCompRoot !== null && find(ia) === tftCompRoot) {
            tftTris.push(ia, ib, ic);
            continue;
          }

          const rf = Math.hypot(cy - frontAxleY, cz - frontAxleZ);
          const rr = Math.hypot(cy - rearAxleY, cz - rearAxleZ);

          // 1. Real BMW front wheel (tire + carbon spokes + hub + twin brake discs)
          const isFrontTire = rf < frontTireRadius + 0.008 && absX < 0.088 && cy < 0.595;
          const isFrontDiscOrHub = rf < 0.185 && absX < 0.105 && cy < frontAxleY + 0.175;
          // 2. Real BMW rear wheel (200-section tire + carbon spokes + disc + sprocket, keeping swingarm static)
          const isRearWheel = rr < rearTireRadius + 0.008 && absX < 0.118;
          // 3. Steering parts turning WITH front wheel: clip-on handlebars/grips/levers + front fender + lower fork legs + calipers
          const isClipOnBar = absX > 0.21 && absX < 0.45 && cy > 0.79 && cy < 0.99 && cz > 0.28 && cz < 0.56;
          const isForkFenderCaliper =
            cy > 0.26 && cy < 0.63 && cz > 0.45 && cz < 0.92 && absX < 0.138 && rf < 0.36;

          if (isFrontTire || isFrontDiscOrHub) {
            frontTris.push(ia, ib, ic);
          } else if (isRearWheel) {
            rearTris.push(ia, ib, ic);
          } else if (isClipOnBar || isForkFenderCaliper) {
            steerTris.push(ia, ib, ic);
          } else {
            bodyTris.push(ia, ib, ic);
          }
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
        if (tftTris.length > 0) {
          const tftGeo = applyPlanarUVs(
            trackGeo(buildSubGeometry(data, srcGeo, tftTris, 0, 0, 0)),
            { flipU: true, tiltPitchRad: 0.5786 },
          );
          const tm = new THREE.Mesh(tftGeo, tftScreenMat);
          tm.renderOrder = 2;
          bodyGroup.add(tm);
        }
        if (leftMirrorTris.length > 0) {
          const lmGeo = applyPlanarUVs(
            trackGeo(buildSubGeometry(data, srcGeo, leftMirrorTris, 0, 0, 0)),
            { flipU: false },
          );
          bodyGroup.add(new THREE.Mesh(lmGeo, mirrorGlassMat));
        }
        if (rightMirrorTris.length > 0) {
          const rmGeo = applyPlanarUVs(
            trackGeo(buildSubGeometry(data, srcGeo, rightMirrorTris, 0, 0, 0)),
            { flipU: false },
          );
          bodyGroup.add(new THREE.Mesh(rmGeo, mirrorGlassMat));
        }
        if (steerTris.length > 0) {
          const sm = new THREE.Mesh(
            trackGeo(buildSubGeometry(data, srcGeo, steerTris, 0, 0, STEER_Z)),
            activeMat,
          );
          sm.castShadow = true;
          sm.receiveShadow = true;
          steerPartsGroup.add(sm);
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

      (bodyGroup.userData as { clearCoatMats?: THREE.MeshPhysicalMaterial[] }).clearCoatMats =
        bodyClearCoatMats;
      chassisGroup.add(bodyGroup);

      if (glowPos.length > 0) {
        const gGeo = trackGeo(new THREE.BufferGeometry());
        gGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
        const gMesh = new THREE.Mesh(gGeo, bmwLampGlowMat);
        gMesh.renderOrder = 3;
        chassisGroup.add(gMesh);
      }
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
    const coatMats = (glbScene?.userData as { clearCoatMats?: THREE.MeshPhysicalMaterial[] } | undefined)
      ?.clearCoatMats;
    if (coatMats) {
      for (const cm of coatMats) {
        cm.clearcoat = custom.finish === 'matte' ? 0.14 : 0.92;
        cm.clearcoatRoughness =
          custom.finish === 'matte' ? 0.4 : custom.finish === 'metallic' ? 0.04 : 0.05;
        cm.envMapIntensity =
          custom.finish === 'matte' ? 1.05 : custom.finish === 'metallic' ? 1.55 : 1.45;
        cm.needsUpdate = true;
      }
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

    const rideHeightOffset = -(state.suspensionFront + state.suspensionRear) * 0.042;
    chassisGroup.position.y = rideHeightOffset;
    chassisGroup.rotation.set(state.pitch, 0, state.leanAngle);

    // Simultaneous turning of clip-on handlebars ("guidon"), forks, fender, calipers & front wheel!
    steeringGroup.rotation.y = state.steerAngle;

    swingarmGroup.rotation.x = state.suspensionRear * 0.14;

    // Exact 1:1 rolling spin on both real BMW wheels
    const frontSpin = state.wheelSpinRad * (0.32 / frontTireRadius);
    const rearSpin = state.wheelSpinRad * (0.32 / rearTireRadius);
    frontWheelGroup.rotation.x = frontSpin;
    rearWheelGroup.rotation.x = rearSpin;
    frontWheelGroup.position.y = frontAxleY + state.suspensionFront * 0.045;
    rearWheelGroup.position.y = rearAxleY + state.suspensionRear * 0.045;

    // Bike-specific BMW M 1000 RR real GLB twin LED lens glow & beams
    lampRig.update(headlightMode, darkAmt, state.isInTunnel);
    bmwLampGlowMat.opacity =
      headlightMode === 'high' ? 0.96 : headlightMode === 'low' ? 0.72 : 0.0;
    headlightMat.emissiveIntensity =
      headlightMode === 'high' ? 4.8 : headlightMode === 'low' ? 3.2 : 0.35;

    const isBraking = state.brakeApplied > 0.05;
    const tailOn = headlightMode !== 'off' || darkAmt > 0.3;
    brakeLightMat.emissiveIntensity = isBraking ? 4.4 : tailOn ? 1.65 : 0.72;
    brakeHaloMat.opacity = isBraking
      ? Math.min(0.92, 0.46 + state.brakeApplied * 0.46)
      : tailOn
        ? 0.24
        : 0.08;
    brakePointLight.intensity = isBraking ? 4.2 * state.brakeApplied : tailOn ? 0.85 : 0.15;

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
        disposeGlbMaterials(glbScene);
      }
      lampRig.dispose();
      customTextures.forEach((t) => t.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
