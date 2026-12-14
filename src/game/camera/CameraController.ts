import * as THREE from 'three';
import type { CameraMode, GameMode } from '../../config/types';
import { clamp, damp } from '../../utils/math';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _rollQuat = new THREE.Quaternion();
const _fwdAxis = new THREE.Vector3(0, 0, 1);

/** Wrap angle into [-PI, PI] for smooth shortest-path recentering */
function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export class CameraController {
  public mode: CameraMode = 'third_person';
  public distanceMultiplier = 1.0;

  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private currentFov = 60;
  private currentRoll = 0;
  private initialized = false;

  // Interactive orbit state for Garage showroom mode
  public garageAzimuth = 0.68;
  public garageElevation = 0.24;
  public garageDistance = 3.35;

  // Universal Free-Look / 360° Drag Orbit state (works in Riding, Vista, Title & First-Person!)
  private freeYaw = 0; // Horizontal offset relative to bike heading (0 = behind bike, PI = front)
  private freePitch = 0.24; // Vertical elevation angle in radians
  private freeZoom = 1.0; // Scroll zoom multiplier (0.55..2.2)
  private freeLookActive = false; // True once user drags until recentered
  private timeSinceDragEnd = 99;

  // First-person cockpit head-look offsets
  private fpYaw = 0;
  private fpPitch = 0;

  // Vista / Title manual orbit override
  private vistaManualActive = false;
  private vistaYaw = 0.55;
  private vistaPitch = 0.36;
  private vistaDistance = 7.2;

  private isDragging = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private orbitTime = 0;

  public toggleMode(): CameraMode {
    this.mode = this.mode === 'third_person' ? 'first_person' : 'third_person';
    this.resetFreeLook();
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    this.resetFreeLook();
  }

  public resetFreeLook(): void {
    this.freeYaw = 0;
    this.freePitch = 0.24;
    this.freeLookActive = false;
    this.fpYaw = 0;
    this.fpPitch = 0;
    this.vistaManualActive = false;
  }

  public onPointerDown(pointerId: number, clientX: number, clientY: number): void {
    if (this.isDragging && this.activePointerId !== null) return;
    this.isDragging = true;
    this.activePointerId = pointerId;
    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
    this.timeSinceDragEnd = 0;
  }

  public onPointerMove(
    pointerId: number,
    clientX: number,
    clientY: number,
    gameMode: GameMode,
  ): void {
    if (!this.isDragging || this.activePointerId !== pointerId) return;

    const dx = clientX - this.lastPointerX;
    const dy = clientY - this.lastPointerY;
    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
    this.timeSinceDragEnd = 0;

    if (gameMode === 'garage') {
      this.garageAzimuth -= dx * 0.007;
      this.garageElevation = clamp(this.garageElevation + dy * 0.005, 0.04, 0.92);
      return;
    }

    if (gameMode === 'vista' || gameMode === 'title') {
      this.vistaManualActive = true;
      this.vistaYaw -= dx * 0.0065;
      this.vistaPitch = clamp(this.vistaPitch + dy * 0.005, -0.05, 1.05);
      return;
    }

    if (gameMode === 'riding') {
      if (this.mode === 'first_person') {
        this.fpYaw = clamp(this.fpYaw - dx * 0.0055, -2.2, 2.2);
        this.fpPitch = clamp(this.fpPitch - dy * 0.0045, -0.55, 0.85);
      } else {
        this.freeLookActive = true;
        this.freeYaw = wrapAngle(this.freeYaw - dx * 0.0065);
        this.freePitch = clamp(this.freePitch + dy * 0.005, -0.18, 1.12);
      }
    }
  }

  public onPointerUp(pointerId?: number): void {
    if (pointerId !== undefined && this.activePointerId !== null && pointerId !== this.activePointerId) {
      return;
    }
    this.isDragging = false;
    this.activePointerId = null;
  }

  public onWheel(deltaY: number, gameMode: GameMode): void {
    const step = Math.sign(deltaY) * Math.min(Math.abs(deltaY), 120) * 0.0014;
    if (gameMode === 'garage') {
      this.garageDistance = clamp(this.garageDistance + step * 2.2, 2.0, 5.8);
    } else if (gameMode === 'vista' || gameMode === 'title') {
      this.vistaManualActive = true;
      this.vistaDistance = clamp(this.vistaDistance + step * 3.5, 2.6, 15.0);
    } else if (gameMode === 'riding' && this.mode === 'third_person') {
      this.freeZoom = clamp(this.freeZoom + step, 0.55, 2.25);
    }
  }

  public get dragging(): boolean {
    return this.isDragging;
  }

  public snapToBike(bike: MotorcyclePhysicsState): void {
    const fwdX = Math.sin(bike.heading);
    const fwdZ = Math.cos(bike.heading);
    this.currentPos.set(bike.x - fwdX * 4.4, bike.y + 1.85, bike.z - fwdZ * 4.4);
    this.currentLook.set(bike.x + fwdX * 8, bike.y + 1.05, bike.z + fwdZ * 8);
    this.resetFreeLook();
    this.initialized = true;
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    bike: MotorcyclePhysicsState,
    gameMode: GameMode,
    sampleGroundHeight: (x: number, z: number) => number,
    bikeRigMatrixWorld?: THREE.Matrix4,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.orbitTime += safeDt;
    if (!this.isDragging) {
      this.timeSinceDragEnd += safeDt;
    }

    if (!this.initialized) {
      this.snapToBike(bike);
    }

    // 1. Title Screen: Cinematic coastal orbit (or manual 360° drag orbit!)
    if (gameMode === 'title') {
      const angle = this.vistaManualActive
        ? bike.heading + this.vistaYaw
        : bike.heading + Math.PI * 0.8 + Math.sin(this.orbitTime * 0.16) * 0.55;
      const dist = this.vistaManualActive ? clamp(this.vistaDistance, 2.6, 11.0) : 4.5;
      const elev = this.vistaManualActive ? this.vistaPitch : 0.24;
      const horiz = Math.cos(elev) * dist;
      const vert = Math.sin(elev) * dist + 0.65;

      _desiredPos.set(
        bike.x + Math.sin(angle) * horiz,
        bike.y + vert + (this.vistaManualActive ? 0 : Math.sin(this.orbitTime * 0.25) * 0.14),
        bike.z + Math.cos(angle) * horiz,
      );
      const gH = sampleGroundHeight(_desiredPos.x, _desiredPos.z);
      if (_desiredPos.y < gH + 0.45) _desiredPos.y = gH + 0.45;

      _desiredLook.set(bike.x, bike.y + 0.88, bike.z);

      const followRate = this.vistaManualActive ? 12 : 3.5;
      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-followRate * safeDt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-8 * safeDt));
      this.currentFov = damp(this.currentFov, 48, 4, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      camera.position.copy(this.currentPos);
      camera.lookAt(this.currentLook);
      return;
    }

    // 2. Garage Showroom: Smooth interactive 360° orbit showcase + scroll zoom
    if (gameMode === 'garage') {
      if (!this.isDragging) {
        this.garageAzimuth += safeDt * 0.16;
      }
      const totalAngle = bike.heading + this.garageAzimuth;
      const horizDist = Math.cos(this.garageElevation) * this.garageDistance;
      const vertHeight = Math.sin(this.garageElevation) * this.garageDistance + 0.65;

      _desiredPos.set(
        bike.x + Math.sin(totalAngle) * horizDist,
        bike.y + vertHeight,
        bike.z + Math.cos(totalAngle) * horizDist,
      );
      const gH = sampleGroundHeight(_desiredPos.x, _desiredPos.z);
      if (_desiredPos.y < gH + 0.45) _desiredPos.y = gH + 0.45;

      _desiredLook.set(bike.x, bike.y + 0.72, bike.z);

      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-10 * safeDt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-10 * safeDt));
      this.currentFov = damp(this.currentFov, 44, 6, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      camera.position.copy(this.currentPos);
      camera.lookAt(this.currentLook);
      return;
    }

    // 3. Scenic Vista / Cafe Rest Camera: Panoramic sweep OR full manual 360° drag view
    if (gameMode === 'vista') {
      if (this.vistaManualActive) {
        const angle = bike.heading + this.vistaYaw;
        const horiz = Math.cos(this.vistaPitch) * this.vistaDistance;
        const vert = Math.sin(this.vistaPitch) * this.vistaDistance + 0.9;
        _desiredPos.set(
          bike.x - Math.sin(angle) * horiz,
          bike.y + vert,
          bike.z - Math.cos(angle) * horiz,
        );
        const gH = sampleGroundHeight(_desiredPos.x, _desiredPos.z);
        if (_desiredPos.y < gH + 0.55) _desiredPos.y = gH + 0.55;
        _desiredLook.set(bike.x, bike.y + 0.95, bike.z);
      } else {
        const sweepAngle = bike.heading + 0.55 + Math.sin(this.orbitTime * 0.22) * 0.65;
        _desiredPos.set(
          bike.x - Math.sin(sweepAngle) * 7.5,
          bike.y + 3.2,
          bike.z - Math.cos(sweepAngle) * 7.5,
        );
        _desiredLook.set(
          bike.x + Math.sin(bike.heading + 0.35) * 18,
          bike.y + 1.4,
          bike.z + Math.cos(bike.heading + 0.35) * 18,
        );
      }
      const followRate = this.vistaManualActive ? 12 : 2.8;
      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-followRate * safeDt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-followRate * safeDt));
      this.currentFov = damp(this.currentFov, 52, 4, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      camera.position.copy(this.currentPos);
      camera.lookAt(this.currentLook);
      return;
    }

    const speedKmh = bike.speedMs * 3.6;
    const speedFactor = clamp(speedKmh / 240, 0, 1);

    // 4. FIRST-PERSON COCKPIT VIEW with Drag Head-Look (look left/right/up/down freely!)
    if (this.mode === 'first_person') {
      // Gently return head forward only when cruising at speed after releasing drag
      if (!this.isDragging && speedKmh > 22 && this.timeSinceDragEnd > 1.8) {
        const recenter = 1.6 + speedFactor * 2.5;
        this.fpYaw = damp(this.fpYaw, 0, recenter, safeDt);
        this.fpPitch = damp(this.fpPitch, 0, recenter, safeDt);
      }

      const fwdX = Math.sin(bike.heading);
      const fwdZ = Math.cos(bike.heading);

      // Subtle engine + road texture micro-vibration
      const vibFreq = 26 + speedFactor * 38;
      const vibAmp = 0.002 + speedFactor * 0.0045 + (bike.isOnRoad ? 0 : 0.008);
      const vibX = Math.sin(this.orbitTime * vibFreq) * vibAmp;
      const vibY = Math.cos(this.orbitTime * vibFreq * 1.37) * vibAmp;

      // Rider helmet eye position framed cleanly over handlebars, round blue K-Light speedo & both rétroviseurs
      const eyeLocal = new THREE.Vector3(
        -bike.riderLeanOffset * 0.12 + vibX,
        1.30 - bike.riderTuck * 0.10 - bike.suspensionFront * 0.04 + vibY,
        -0.17 + bike.riderTuck * 0.09,
      );

      if (bikeRigMatrixWorld) {
        eyeLocal.applyMatrix4(bikeRigMatrixWorld);
        _desiredPos.copy(eyeLocal);
      } else {
        _desiredPos.set(bike.x - fwdX * 0.17, bike.y + 1.30, bike.z - fwdZ * 0.17);
      }

      // Look direction combines natural corner anticipation + user drag head-look
      const lookYaw = bike.heading - bike.leanAngle * 0.24 + this.fpYaw;
      const lookDist = 28;
      const cosPitch = Math.cos(this.fpPitch);
      _desiredLook.set(
        _desiredPos.x + Math.sin(lookYaw) * lookDist * cosPitch,
        _desiredPos.y - 1.45 + Math.sin(bike.pitch) * 6 + Math.sin(this.fpPitch) * lookDist,
        _desiredPos.z + Math.cos(lookYaw) * lookDist * cosPitch,
      );

      camera.position.copy(_desiredPos);
      camera.up.copy(_up);
      camera.lookAt(_desiredLook);

      // Apply authentic first-person lean roll (reduced when looking sideways)
      const headForwardWeight = Math.max(0, Math.cos(this.fpYaw));
      const targetRoll = -bike.leanAngle * 0.65 * headForwardWeight;
      this.currentRoll = damp(this.currentRoll, targetRoll, 12, safeDt);
      _rollQuat.setFromAxisAngle(_fwdAxis, this.currentRoll);
      camera.quaternion.multiply(_rollQuat);

      const targetFov = 64 + speedFactor * 18;
      this.currentFov = damp(this.currentFov, targetFov, 7, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    // 5. THIRD-PERSON FREE-LOOK & CINEMATIC CHASE CAMERA
    // When stopped/slow (< 18 km/h), camera holds your exact dragged angle so you can admire the view.
    // When riding faster after 2.4s without dragging, it gently drifts back behind the bike (GTA 5 / Forza style).
    if (this.freeLookActive && !this.isDragging && speedKmh > 18 && this.timeSinceDragEnd > 2.4) {
      const recenterSpeed = 0.85 + speedFactor * 2.1;
      this.freeYaw = damp(this.freeYaw, 0, recenterSpeed, safeDt);
      this.freePitch = damp(this.freePitch, 0.24, recenterSpeed, safeDt);
      if (Math.abs(this.freeYaw) < 0.015 && Math.abs(this.freePitch - 0.24) < 0.015) {
        this.freeYaw = 0;
        this.freePitch = 0.24;
        this.freeLookActive = false;
      }
    }

    const baseDist = (3.95 + speedFactor * 0.95) * this.distanceMultiplier * this.freeZoom;

    if (this.freeLookActive) {
      // Full 360° spherical orbit around the motorcycle & biker!
      const orbitAngle = bike.heading + this.freeYaw;
      const horizDist = Math.cos(this.freePitch) * baseDist;
      const vertOffset = Math.sin(this.freePitch) * baseDist + 0.95;

      _desiredPos.set(
        bike.x - Math.sin(orbitAngle) * horizDist,
        bike.y + vertOffset,
        bike.z - Math.cos(orbitAngle) * horizDist,
      );

      const camGround = sampleGroundHeight(_desiredPos.x, _desiredPos.z);
      const minCamY = camGround + 0.52;
      if (_desiredPos.y < minCamY) {
        _desiredPos.y = minCamY;
      }
      if (bike.isInTunnel) {
        const maxTunnelCamY = bike.y + 2.4;
        if (_desiredPos.y > maxTunnelCamY) _desiredPos.y = maxTunnelCamY;
      }

      // Focus cleanly on the bike & biker center while orbiting
      _desiredLook.set(bike.x, bike.y + 0.98, bike.z);

      const posSpeed = this.isDragging ? 22.0 : 12.0;
      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-posSpeed * safeDt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-16.0 * safeDt));

      camera.position.copy(this.currentPos);
      camera.up.copy(_up);
      camera.lookAt(this.currentLook);

      // Keep horizon level during free-look inspection
      this.currentRoll = damp(this.currentRoll, 0, 10, safeDt);
      const targetFov = 56 + speedFactor * 14;
      this.currentFov = damp(this.currentFov, targetFov, 6, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    // Standard dynamic chase camera when centered behind the bike
    const fwdX = Math.sin(bike.heading);
    const fwdZ = Math.cos(bike.heading);
    const rightX = -Math.cos(bike.heading);
    const rightZ = Math.sin(bike.heading);

    const baseHeight = (1.58 + speedFactor * 0.12) * (0.85 + this.distanceMultiplier * 0.15) * (0.65 + this.freeZoom * 0.35);
    const cornerSwing = -bike.leanAngle * 0.85;

    _desiredPos.set(
      bike.x - fwdX * baseDist + rightX * cornerSwing,
      bike.y + baseHeight,
      bike.z - fwdZ * baseDist + rightZ * cornerSwing,
    );

    const camGround = sampleGroundHeight(_desiredPos.x, _desiredPos.z);
    const minCamY = camGround + 0.65;
    if (_desiredPos.y < minCamY) {
      _desiredPos.y = minCamY;
    }
    if (bike.isInTunnel) {
      const maxTunnelCamY = bike.y + 2.4;
      if (_desiredPos.y > maxTunnelCamY) _desiredPos.y = maxTunnelCamY;
    }

    _desiredLook.set(
      bike.x + fwdX * (8.5 + speedFactor * 6.0) + rightX * (bike.leanAngle * 1.4),
      bike.y + 0.98,
      bike.z + fwdZ * (8.5 + speedFactor * 6.0) + rightZ * (bike.leanAngle * 1.4),
    );

    const posFollowSpeed = 9.5 + speedFactor * 4.0;
    const lookFollowSpeed = 13.0;
    this.currentPos.lerp(_desiredPos, 1 - Math.exp(-posFollowSpeed * safeDt));
    this.currentLook.lerp(_desiredLook, 1 - Math.exp(-lookFollowSpeed * safeDt));

    camera.position.copy(this.currentPos);
    camera.up.copy(_up);
    camera.lookAt(this.currentLook);

    const targetRoll = -bike.leanAngle * 0.08;
    this.currentRoll = damp(this.currentRoll, targetRoll, 8, safeDt);
    _rollQuat.setFromAxisAngle(_fwdAxis, this.currentRoll);
    camera.quaternion.multiply(_rollQuat);

    const targetFov = 56 + speedFactor * 16;
    this.currentFov = damp(this.currentFov, targetFov, 6, safeDt);
    camera.fov = this.currentFov;
    camera.updateProjectionMatrix();
  }
}
