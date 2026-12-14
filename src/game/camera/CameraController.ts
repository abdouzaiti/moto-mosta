import * as THREE from 'three';
import type { CameraMode, GameMode } from '../../config/types';
import { clamp, damp } from '../../utils/math';
import type { MotorcyclePhysicsState } from '../physics/MotorcycleController';

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _rollQuat = new THREE.Quaternion();
const _fwdAxis = new THREE.Vector3(0, 0, 1);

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
  private garageDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private orbitTime = 0;

  public toggleMode(): CameraMode {
    this.mode = this.mode === 'third_person' ? 'first_person' : 'third_person';
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  public onPointerDown(clientX: number, clientY: number): void {
    this.garageDragging = true;
    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
  }

  public onPointerMove(clientX: number, clientY: number): void {
    if (!this.garageDragging) return;
    const dx = clientX - this.lastPointerX;
    const dy = clientY - this.lastPointerY;
    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
    this.garageAzimuth -= dx * 0.007;
    this.garageElevation = clamp(this.garageElevation + dy * 0.005, 0.08, 0.72);
  }

  public onPointerUp(): void {
    this.garageDragging = false;
  }

  public snapToBike(bike: MotorcyclePhysicsState): void {
    const fwdX = Math.sin(bike.heading);
    const fwdZ = Math.cos(bike.heading);
    this.currentPos.set(bike.x - fwdX * 4.4, bike.y + 1.85, bike.z - fwdZ * 4.4);
    this.currentLook.set(bike.x + fwdX * 8, bike.y + 1.05, bike.z + fwdZ * 8);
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

    if (!this.initialized) {
      this.snapToBike(bike);
    }

    // 1. Title Screen: Cinematic sweeping coastal orbit around the parked bike
    if (gameMode === 'title') {
      const angle = bike.heading + Math.PI * 0.8 + Math.sin(this.orbitTime * 0.16) * 0.55;
      const dist = 4.5;
      _desiredPos.set(
        bike.x + Math.sin(angle) * dist,
        bike.y + 1.48 + Math.sin(this.orbitTime * 0.25) * 0.14,
        bike.z + Math.cos(angle) * dist,
      );
      _desiredLook.set(bike.x, bike.y + 0.82, bike.z);

      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-3.5 * safeDt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-4.5 * safeDt));
      this.currentFov = damp(this.currentFov, 48, 4, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      camera.position.copy(this.currentPos);
      camera.lookAt(this.currentLook);
      return;
    }

    // 2. Garage Showroom: Smooth interactive orbit showcase
    if (gameMode === 'garage') {
      if (!this.garageDragging) {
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

      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-8 * safeDt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-10 * safeDt));
      this.currentFov = damp(this.currentFov, 44, 6, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      camera.position.copy(this.currentPos);
      camera.lookAt(this.currentLook);
      return;
    }

    // 3. Scenic Vista / Cafe Rest Camera: Elevated panoramic Mediterranean sweep
    if (gameMode === 'vista') {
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
      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-2.8 * safeDt));
      this.currentLook.lerp(_desiredLook, 1 - Math.exp(-2.8 * safeDt));
      this.currentFov = damp(this.currentFov, 52, 4, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      camera.position.copy(this.currentPos);
      camera.lookAt(this.currentLook);
      return;
    }

    const speedKmh = bike.speedMs * 3.6;
    const speedFactor = clamp(speedKmh / 240, 0, 1);

    // 4. FIRST-PERSON COCKPIT VIEW (Handlebar, TFT dashboard, mirrors, natural vibration & lean)
    if (this.mode === 'first_person') {
      const fwdX = Math.sin(bike.heading);
      const fwdZ = Math.cos(bike.heading);

      // Subtle engine + road texture micro-vibration
      const vibFreq = 26 + speedFactor * 38;
      const vibAmp = 0.002 + speedFactor * 0.0045 + (bike.isOnRoad ? 0 : 0.008);
      const vibX = Math.sin(this.orbitTime * vibFreq) * vibAmp;
      const vibY = Math.cos(this.orbitTime * vibFreq * 1.37) * vibAmp;

      // Rider helmet eye position tucked cleanly behind windscreen looking over TFT gauges
      const eyeLocal = new THREE.Vector3(
        -bike.riderLeanOffset * 0.14 + vibX,
        1.27 - bike.riderTuck * 0.13 - bike.suspensionFront * 0.045 + vibY,
        0.02 + bike.riderTuck * 0.11,
      );

      if (bikeRigMatrixWorld) {
        eyeLocal.applyMatrix4(bikeRigMatrixWorld);
        _desiredPos.copy(eyeLocal);
      } else {
        _desiredPos.set(bike.x + fwdX * 0.05, bike.y + 1.25, bike.z + fwdZ * 0.05);
      }

      // Look ahead with natural corner anticipation
      const lookAheadAngle = bike.heading - bike.leanAngle * 0.24;
      const lookDist = 28;
      _desiredLook.set(
        _desiredPos.x + Math.sin(lookAheadAngle) * lookDist,
        _desiredPos.y - 1.15 + Math.sin(bike.pitch) * 6,
        _desiredPos.z + Math.cos(lookAheadAngle) * lookDist,
      );

      camera.position.copy(_desiredPos);
      camera.up.copy(_up);
      camera.lookAt(_desiredLook);

      // Apply authentic first-person lean roll (65% of chassis lean so eyes partially stabilize horizon)
      const targetRoll = -bike.leanAngle * 0.65;
      this.currentRoll = damp(this.currentRoll, targetRoll, 12, safeDt);
      _rollQuat.setFromAxisAngle(_fwdAxis, this.currentRoll);
      camera.quaternion.multiply(_rollQuat);

      // Speed-dependent FOV wind sensation (64° -> 82°)
      const targetFov = 64 + speedFactor * 18;
      this.currentFov = damp(this.currentFov, targetFov, 7, safeDt);
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
      return;
    }

    // 5. THIRD-PERSON CINEMATIC CHASE CAMERA (Forza Horizon feel)
    const fwdX = Math.sin(bike.heading);
    const fwdZ = Math.cos(bike.heading);
    const rightX = -Math.cos(bike.heading);
    const rightZ = Math.sin(bike.heading);

    const baseDist = (3.85 + speedFactor * 0.95) * this.distanceMultiplier;
    const baseHeight = (1.58 + speedFactor * 0.12) * (0.85 + this.distanceMultiplier * 0.15);

    // Subtle lateral swing to the outside of corners so you see the bike leaning dramatically
    const cornerSwing = -bike.leanAngle * 0.85;

    _desiredPos.set(
      bike.x - fwdX * baseDist + rightX * cornerSwing,
      bike.y + baseHeight,
      bike.z - fwdZ * baseDist + rightZ * cornerSwing,
    );

    // Camera collision avoidance against terrain & tunnel ceiling
    const camGround = sampleGroundHeight(_desiredPos.x, _desiredPos.z);
    const minCamY = camGround + 0.65;
    if (_desiredPos.y < minCamY) {
      _desiredPos.y = minCamY;
    }
    if (bike.isInTunnel) {
      const maxTunnelCamY = bike.y + 2.4;
      if (_desiredPos.y > maxTunnelCamY) _desiredPos.y = maxTunnelCamY;
    }

    // Smooth look-ahead target into the turn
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

    // Very subtle dynamic horizon tilt during deep leans
    const targetRoll = -bike.leanAngle * 0.08;
    this.currentRoll = damp(this.currentRoll, targetRoll, 8, safeDt);
    _rollQuat.setFromAxisAngle(_fwdAxis, this.currentRoll);
    camera.quaternion.multiply(_rollQuat);

    // Speed-dependent cinematic FOV (56° -> 72°)
    const targetFov = 56 + speedFactor * 16;
    this.currentFov = damp(this.currentFov, targetFov, 6, safeDt);
    camera.fov = this.currentFov;
    camera.updateProjectionMatrix();
  }
}
