import type { ControlInput, MotorcycleSpec, TurnSignalMode, WeatherType } from '../../config/types';
import { clamp, damp, normalizeAngle } from '../../utils/math';
import type { RoadNetwork } from '../world/RoadNetwork';
import type { RapierPhysicsWorld } from './RapierPhysicsWorld';

export interface GroundSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  isWater: boolean;
}

export interface MotorcyclePhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speedMs: number;
  heading: number; // Radians, 0 = +Z, +PI/2 = +X
  pitch: number; // Radians (terrain slope + acceleration squat / braking dive)
  leanAngle: number; // Radians (positive = leaning right)
  steerAngle: number; // Front fork visual/physical steer angle (radians)
  wheelSpinRad: number; // Accumulated wheel rotation
  rpm: number;
  gear: number; // 0 = N, 1..6
  fuelPercent: number;
  suspensionFront: number; // -1..1 normalized compression
  suspensionRear: number; // -1..1 normalized compression
  riderLeanOffset: number; // -1..1 rider hanging off into corner
  riderTuck: number; // 0..1 high-speed aerodynamic tuck
  throttleApplied: number;
  brakeApplied: number;
  tireSlip: number; // 0..1 for tire scrub audio
  gearShiftEvent: number; // >0 briefly after shifting
  isOnRoad: boolean;
  isInTunnel: boolean;
  currentZone: string;
  distanceTraveledKm: number;
  turnSignal: TurnSignalMode;
  turnSignalLit: boolean;
}

const GRAVITY = 9.81;
const WHEEL_RADIUS = 0.32;

export class MotorcycleController {
  public spec: MotorcycleSpec;
  public state: MotorcyclePhysicsState;

  private shiftCooldown = 0;
  private shiftCutTimer = 0;
  private smoothedSteer = 0;
  private yawRate = 0;
  private leanVelocity = 0;
  private frontSuspVel = 0;
  private rearSuspVel = 0;
  private lastGroundY = 10.5;
  private turnSignalPhase = 0;
  private signalSteerCommitted = false;
  private signalStraightTimer = 0;
  private stopHoldTimer = 0;

  constructor(
    spec: MotorcycleSpec,
    startPos: { x: number; y: number; z: number; heading: number },
    initialOdometerKm = 0,
  ) {
    this.spec = spec;
    this.lastGroundY = startPos.y;
    this.state = {
      x: startPos.x,
      y: startPos.y,
      z: startPos.z,
      vx: 0,
      vy: 0,
      vz: 0,
      speedMs: 0,
      heading: startPos.heading,
      pitch: 0,
      leanAngle: 0,
      steerAngle: 0,
      wheelSpinRad: 0,
      rpm: spec.idleRpm,
      gear: 1,
      fuelPercent: 100,
      suspensionFront: 0,
      suspensionRear: 0,
      riderLeanOffset: 0,
      riderTuck: 0,
      throttleApplied: 0,
      brakeApplied: 0,
      tireSlip: 0,
      gearShiftEvent: 0,
      isOnRoad: true,
      isInTunnel: false,
      currentZone: 'Entrée Salamandre · صلامندر',
      distanceTraveledKm: initialOdometerKm,
      turnSignal: 'off',
      turnSignalLit: false,
    };
  }

  public setSpec(spec: MotorcycleSpec): void {
    this.spec = spec;
    this.state.rpm = clamp(this.state.rpm, spec.idleRpm, spec.maxRpm);
  }

  public toggleTurnSignal(target: 'left' | 'right' | 'hazard'): TurnSignalMode {
    const next: TurnSignalMode = this.state.turnSignal === target ? 'off' : target;
    this.state.turnSignal = next;
    this.turnSignalPhase = 0;
    this.signalSteerCommitted = false;
    this.signalStraightTimer = 0;
    this.state.turnSignalLit = next !== 'off';
    return next;
  }

  public refuel(): void {
    this.state.fuelPercent = 100;
  }

  public teleport(x: number, y: number, z: number, heading: number): void {
    this.state.x = x;
    this.state.y = y;
    this.state.z = z;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.vz = 0;
    this.state.speedMs = 0;
    this.state.heading = heading;
    this.state.leanAngle = 0;
    this.state.steerAngle = 0;
    this.state.pitch = 0;
    this.state.gear = 1;
    this.state.rpm = this.spec.idleRpm;
    this.yawRate = 0;
    this.leanVelocity = 0;
    this.frontSuspVel = 0;
    this.rearSuspVel = 0;
    this.stopHoldTimer = 0;
    this.lastGroundY = y;
  }

  public step(
    dt: number,
    input: ControlInput,
    weather: WeatherType,
    roadNetwork: RoadNetwork,
    sampleGround: (x: number, z: number) => GroundSample,
    rapier: RapierPhysicsWorld,
  ): void {
    const safeDt = Math.min(dt, 0.04);
    const s = this.state;

    // 1. Query road and terrain surface
    const road = roadNetwork.queryRoad(s.x, s.z);
    const ground = sampleGround(s.x, s.z);
    const surfaceY = road.isBridge ? road.roadY : ground.height;

    s.isOnRoad = road.isOnRoad;
    s.isInTunnel = road.isTunnel;
    s.currentZone = road.distance < 95 ? road.zone : 'Côte de Mostaganem';

    // Surface traction & rolling resistance
    const wetFactor = weather === 'rain' ? 0.78 : weather === 'overcast' ? 0.94 : 1.0;
    const surfaceGrip = (road.isOnRoad ? 1.0 : road.isShoulder ? 0.8 : 0.62) * wetFactor * this.spec.tireGrip;
    const rollingCoeff = road.isOnRoad ? 0.015 : 0.055;

    // 2. Fuel check (if empty, allow gentle limp home speed 28 km/h so player is never soft-locked)
    const hasFuel = s.fuelPercent > 0.1;
    const rawThrottle = hasFuel ? input.throttle : input.throttle * 0.18;
    const rawBrake = input.brake;

    // Smooth throttle cut during quickshifter gear changes
    if (this.shiftCooldown > 0) this.shiftCooldown -= safeDt;
    if (this.shiftCutTimer > 0) this.shiftCutTimer -= safeDt;
    s.gearShiftEvent = Math.max(0, s.gearShiftEvent - safeDt * 5);

    const effectiveThrottle = this.shiftCutTimer > 0 ? rawThrottle * 0.12 : rawThrottle;
    s.throttleApplied = damp(s.throttleApplied, effectiveThrottle, 12, safeDt);
    s.brakeApplied = damp(s.brakeApplied, rawBrake, 14, safeDt);

    // 3. Forward & right vectors
    const fwdX = Math.sin(s.heading);
    const fwdZ = Math.cos(s.heading);
    const rightX = Math.cos(s.heading);
    const rightZ = -Math.sin(s.heading);

    let forwardSpeed = s.vx * fwdX + s.vz * fwdZ;
    const lateralSpeed = s.vx * rightX + s.vz * rightZ;

    // 4. Automatic 6-speed sequential gearbox + torque curve
    const topSpeedMs = this.spec.topSpeedKmh / 3.6;
    const currentGearRatio = this.spec.gearRatios[clamp(s.gear - 1, 0, this.spec.gearRatios.length - 1)];
    const wheelRpm = (Math.max(0, forwardSpeed) / (2 * Math.PI * WHEEL_RADIUS)) * 60;
    const coupledRpm = wheelRpm * currentGearRatio * this.spec.finalDrive;

    // Clutch slip near idle / launch
    const clutchBlend = clamp(forwardSpeed / 7.5, 0, 1);
    const launchRpm = this.spec.idleRpm + s.throttleApplied * (this.spec.redlineRpm * 0.38);
    const targetRpm = clamp(
      launchRpm * (1 - clutchBlend) + Math.max(this.spec.idleRpm, coupledRpm) * clutchBlend,
      this.spec.idleRpm,
      this.spec.maxRpm,
    );
    s.rpm = damp(s.rpm, targetRpm, 14, safeDt);

    // Smart upshift / downshift logic
    if (this.shiftCooldown <= 0) {
      if (
        s.gear < this.spec.gearRatios.length &&
        s.rpm > this.spec.redlineRpm * 0.93 &&
        s.throttleApplied > 0.25 &&
        forwardSpeed > 6
      ) {
        s.gear += 1;
        this.shiftCooldown = 0.26;
        this.shiftCutTimer = 0.07;
        s.gearShiftEvent = 1.0;
      } else if (
        s.gear > 1 &&
        (s.rpm < this.spec.redlineRpm * 0.36 || (forwardSpeed < 5 && s.gear > 1))
      ) {
        s.gear -= 1;
        this.shiftCooldown = 0.24;
        s.gearShiftEvent = 0.7;
        // Rev-match blip on downshift
        s.rpm = Math.min(this.spec.maxRpm * 0.9, s.rpm + 1300);
      }
    }

    // Torque curve peaks around 72% of redline
    const rpmNorm = clamp(
      (s.rpm - this.spec.idleRpm) / (this.spec.redlineRpm - this.spec.idleRpm),
      0,
      1.12,
    );
    const torqueCurve = 0.58 + 0.52 * Math.sin(clamp(rpmNorm, 0, 1) * Math.PI * 0.85);
    const peakPowerWatts = this.spec.horsepower * 745.7;
    const baseAccel = (peakPowerWatts / (this.spec.massKg * Math.max(forwardSpeed, 14))) * 0.52;
    const speedLimitFactor = clamp(1 - Math.pow(Math.max(0, forwardSpeed) / topSpeedMs, 3.2), 0, 1);

    // Lean reduces available longitudinal traction (friction circle)
    const leanRatio = Math.abs(s.leanAngle) / ((this.spec.maxLeanDeg * Math.PI) / 180);
    const tractionCircle = clamp(Math.sqrt(Math.max(0.18, 1 - leanRatio * leanRatio * 0.45)), 0.45, 1);

    // Drive force
    const driveAccel =
      s.throttleApplied *
      Math.min(13.5, baseAccel * torqueCurve * (currentGearRatio / 1.55)) *
      speedLimitFactor *
      tractionCircle *
      clamp(surfaceGrip, 0.55, 1.25);

    // Engine braking when coasting
    const engineBrake =
      s.throttleApplied < 0.05 && forwardSpeed > 0.5
        ? 1.15 + (s.rpm / this.spec.redlineRpm) * 1.4
        : 0;

    // Aerodynamic drag & smooth rolling resistance (zero discontinuity near 0 m/s)
    const aeroDrag = 0.00052 * forwardSpeed * Math.abs(forwardSpeed);
    const rollingDrag = rollingCoeff * GRAVITY * clamp(forwardSpeed / 0.45, -1, 1);

    // Terrain slope gravity along heading (wider baseline avoids polygon micro-jitter)
    const aheadGround = sampleGround(s.x + fwdX * 1.9, s.z + fwdZ * 1.9);
    const behindGround = sampleGround(s.x - fwdX * 1.9, s.z - fwdZ * 1.9);
    const slopeAngle = Math.atan2(aheadGround.height - behindGround.height, 3.8);
    const isParkedOrStopped =
      Math.abs(forwardSpeed) < 0.18 && s.throttleApplied < 0.03 && !input.handbrake;
    const rawSlopeAccel = -GRAVITY * Math.sin(slopeAngle) * (road.isBridge ? 0.35 : 0.85);
    const slopeAccel = isParkedOrStopped && Math.abs(slopeAngle) < 0.22 ? 0 : rawSlopeAccel;

    // Braking, rock-solid stationary hold, & gentle foot-walk reverse after holding brake at 0
    let brakeAccel = 0;
    if (s.throttleApplied > 0.05 || forwardSpeed > 0.65) {
      this.stopHoldTimer = 0;
    }

    if (input.handbrake) {
      if (Math.abs(forwardSpeed) > 0.15) {
        brakeAccel = -Math.sign(forwardSpeed) * 16.5;
      } else {
        forwardSpeed = 0;
      }
      this.stopHoldTimer = 0;
    } else if (s.brakeApplied > 0.02) {
      if (forwardSpeed > 0.28) {
        const absGrip = clamp(surfaceGrip, 0.5, 1.25) * tractionCircle;
        brakeAccel = -s.brakeApplied * (14.2 * absGrip);
        this.stopHoldTimer = 0;
      } else if (s.throttleApplied < 0.05) {
        // Hold bike cleanly planted at 0 m/s for ~0.42s before engaging foot-walk reverse
        if (forwardSpeed > -0.05 && this.stopHoldTimer < 0.42) {
          forwardSpeed = damp(forwardSpeed, 0, 22, safeDt);
          if (Math.abs(forwardSpeed) < 0.06) forwardSpeed = 0;
          this.stopHoldTimer += safeDt;
        } else {
          // Gentle foot-walk reverse up to -6 km/h so player can back out of parking spots
          forwardSpeed = damp(forwardSpeed, -1.7 * s.brakeApplied, 5, safeDt);
        }
      }
    } else {
      this.stopHoldTimer = 0;
    }

    const netLongitudinalAccel =
      driveAccel + brakeAccel + slopeAccel - aeroDrag - rollingDrag - engineBrake;

    forwardSpeed += netLongitudinalAccel * safeDt;
    if (
      Math.abs(forwardSpeed) < 0.14 &&
      s.throttleApplied < 0.02 &&
      (s.brakeApplied < 0.02 || this.stopHoldTimer < 0.42 || input.handbrake)
    ) {
      forwardSpeed = 0;
    }
    forwardSpeed = clamp(forwardSpeed, -2.1, topSpeedMs * 1.03);

    // 5. Steering, Speed-Dependent Sensitivity & Motorcycle Lean Physics
    const absSpeed = Math.abs(forwardSpeed);
    this.smoothedSteer = damp(this.smoothedSteer, input.steer, 8.5, safeDt);

    // Low-speed stabilization: below 3 m/s bike stays upright and turns tightly via handlebars
    const leanSpeedFactor = clamp((absSpeed - 2.2) / 14.0, 0, 1);
    const maxLeanRad = ((this.spec.maxLeanDeg * Math.PI) / 180) * clamp(surfaceGrip, 0.65, 1.05);

    // Speed-dependent steer authority (agile in village/hairpins, composed at 240 km/h)
    const speedSteerScale = 1 / (1 + Math.pow(absSpeed / 27, 1.38));
    const maxYawRate = (1.55 * speedSteerScale + 0.28) * clamp(absSpeed / 3.8, 0, 1);

    // Turning direction flips naturally while foot-reversing
    const directionSign = forwardSpeed >= -0.05 ? 1 : -1;
    const targetYawRate = -this.smoothedSteer * maxYawRate * directionSign;

    // Smooth yaw build-up coupled to lean build-up (realistic motorcycle turn-in feel)
    this.yawRate = damp(this.yawRate, targetYawRate, 6.2, safeDt);
    s.heading = normalizeAngle(s.heading + this.yawRate * safeDt);

    // Physically grounded lean angle: tan(lean) = v * |yawRate| / g
    const centripetalTan = (-this.yawRate * absSpeed) / GRAVITY;
    const physicalTargetLean = clamp(
      Math.atan(centripetalTan) * 1.08 * leanSpeedFactor,
      -maxLeanRad,
      maxLeanRad,
    );

    // Critically-damped spring-damper for authentic chassis roll inertia (zero wobble when stopping)
    const lowSpeedStopWeight = 1 - clamp(absSpeed / 2.6, 0, 1);
    const leanStiffness = 38;
    const leanDamping = 12.5 + lowSpeedStopWeight * 7.5;
    const leanForce = (physicalTargetLean - s.leanAngle) * leanStiffness - this.leanVelocity * leanDamping;
    this.leanVelocity += leanForce * safeDt;
    s.leanAngle = clamp(s.leanAngle + this.leanVelocity * safeDt, -maxLeanRad * 1.05, maxLeanRad * 1.05);
    if (absSpeed < 0.1 && Math.abs(s.leanAngle) < 0.002 && Math.abs(this.leanVelocity) < 0.01) {
      s.leanAngle = 0;
      this.leanVelocity = 0;
    }

    // Handlebar fork angle: crisp direct steering at low speed, clearly visible turn-in at higher speeds
    const lowSpeedFork = -this.smoothedSteer * 0.48 * (1 - leanSpeedFactor);
    const highSpeedFork = -this.smoothedSteer * 0.115 * leanSpeedFactor;
    s.steerAngle = damp(s.steerAngle, lowSpeedFork + highSpeedFork, 12, safeDt);

    // 6. Reconstruct world velocity with lateral tire grip damping
    const newFwdX = Math.sin(s.heading);
    const newFwdZ = Math.cos(s.heading);
    const newRightX = Math.cos(s.heading);
    const newRightZ = -Math.sin(s.heading);

    const dampedLateral = damp(lateralSpeed, 0, 9.5 * clamp(surfaceGrip, 0.5, 1.3), safeDt);
    s.vx = newFwdX * forwardSpeed + newRightX * dampedLateral;
    s.vz = newFwdZ * forwardSpeed + newRightZ * dampedLateral;

    let nextX = s.x + s.vx * safeDt;
    let nextZ = s.z + s.vz * safeDt;

    // 7. Soft coastal water boundary & mountain perimeter protection (no invisible floating walls!)
    const nextGround = sampleGround(nextX, nextZ);
    const nextRoad = roadNetwork.queryRoad(nextX, nextZ);
    if (!nextRoad.isBridge && !nextRoad.isOnRoad && nextGround.isWater) {
      // Gently steer/push back onto sandy shore rather than plunging under water
      nextX = s.x;
      nextZ = s.z;
      s.vx *= -0.25;
      s.vz *= -0.25;
    }

    // Keep within outer Mediterranean island perimeter (~840m radius)
    const distFromCenter = Math.hypot(nextX, nextZ);
    if (distFromCenter > 840) {
      const scale = 840 / distFromCenter;
      nextX *= scale;
      nextZ *= scale;
      s.vx *= 0.5;
      s.vz *= 0.5;
    }

    // 8. Rapier static obstacle collision resolution (buildings, tunnel walls, bridge parapets)
    const resolved = rapier.resolveMotorcycleCollision(nextX, s.y, nextZ, s.vx, s.vz, 0.78);
    s.x = resolved.x;
    s.z = resolved.z;
    s.vx = resolved.vx;
    s.vz = resolved.vz;

    // Vertical suspension ground following
    const finalRoad = roadNetwork.queryRoad(s.x, s.z);
    const finalGround = sampleGround(s.x, s.z);
    const targetY = finalRoad.isBridge ? finalRoad.roadY : finalGround.height;

    const groundDelta = targetY - this.lastGroundY;
    this.lastGroundY = targetY;

    // Smooth vertical chassis follow (avoid false airborne hops on gentle downhill slopes)
    if (s.y > targetY + 0.22) {
      s.vy -= GRAVITY * safeDt;
      s.y += s.vy * safeDt;
      if (s.y <= targetY) {
        s.y = targetY;
        this.frontSuspVel += clamp(-s.vy * 0.38, 0, 1.8);
        this.rearSuspVel += clamp(-s.vy * 0.38, 0, 1.8);
        s.vy = 0;
      }
    } else {
      s.y = damp(s.y, targetY, 32, safeDt);
      s.vy = Math.max(0, (targetY - s.y) / Math.max(safeDt, 0.01));
    }

    // 9. Front & rear suspension dive/squat/bump spring-damper (critically damped when stopping)
    const stopSmooth = clamp(absSpeed / 2.2, 0, 1);
    const brakeDive = s.brakeApplied * clamp(absSpeed / 16, 0, 1) * 0.48;
    const accelSquat = s.throttleApplied * clamp(driveAccel / 8, 0, 1) * 0.42;
    const groundVertRate = clamp(groundDelta / Math.max(safeDt, 0.008), -3.5, 3.5);
    const roadBump =
      stopSmooth *
      (road.isOnRoad
        ? clamp(groundVertRate * 0.028, -0.06, 0.06)
        : clamp(groundVertRate * 0.10, -0.22, 0.22) + Math.sin(s.wheelSpinRad * 2.5) * 0.08);

    const targetFrontSusp = clamp(brakeDive - accelSquat * 0.45 + roadBump, -0.85, 0.95);
    const targetRearSusp = clamp(accelSquat - brakeDive * 0.35 + roadBump * 0.85, -0.85, 0.95);

    const suspDamping = 15.5 + (1 - stopSmooth) * 6.5;
    this.frontSuspVel += ((targetFrontSusp - s.suspensionFront) * 68 - this.frontSuspVel * suspDamping) * safeDt;
    this.rearSuspVel += ((targetRearSusp - s.suspensionRear) * 64 - this.rearSuspVel * (suspDamping - 0.5)) * safeDt;
    s.suspensionFront = clamp(s.suspensionFront + this.frontSuspVel * safeDt, -1, 1);
    s.suspensionRear = clamp(s.suspensionRear + this.rearSuspVel * safeDt, -1, 1);

    // Pitch combines road slope + fork dive / rear squat
    const suspensionPitch = (s.suspensionFront - s.suspensionRear) * 0.045;
    s.pitch = damp(s.pitch, -slopeAngle + suspensionPitch, 10.5, safeDt);

    // 10. Rider kinematics (body hang-off into turns + high-speed tuck)
    const targetRiderLean = clamp(s.leanAngle / maxLeanRad, -1, 1);
    s.riderLeanOffset = damp(s.riderLeanOffset, targetRiderLean, 7.5, safeDt);
    const targetTuck = clamp((absSpeed - 24) / 36, 0, 1) * (1 - s.brakeApplied * 0.8);
    s.riderTuck = damp(s.riderTuck, targetTuck, 4.5, safeDt);

    // 11. Wheel spin, tire slip, odometer & fuel burn
    s.speedMs = Math.hypot(s.vx, s.vz);
    s.wheelSpinRad += (forwardSpeed / WHEEL_RADIUS) * safeDt;

    const cornerSlip = clamp(Math.abs(s.leanAngle) / maxLeanRad * clamp(absSpeed / 25, 0, 1) - 0.55, 0, 1);
    const brakeSlip = s.brakeApplied * clamp(absSpeed / 18, 0, 1) * (weather === 'rain' ? 0.65 : 0.35);
    s.tireSlip = damp(s.tireSlip, clamp(Math.max(cornerSlip, brakeSlip), 0, 1), 10, safeDt);

    const stepDistKm = (s.speedMs * safeDt) / 1000;
    s.distanceTraveledKm += stepDistKm;

    // Realistic gentle fuel burn (~6-10 L / 100km scaled lightly for rewarding gas station visits)
    const fuelBurnPerSec = (0.008 + s.throttleApplied * 0.055 + (s.rpm / this.spec.maxRpm) * 0.03) * (17 / this.spec.fuelCapacityLiters);
    s.fuelPercent = clamp(s.fuelPercent - fuelBurnPerSec * safeDt, 0, 100);

    // 12. Turn signals (Clignotants) blink cadence & natural post-turn auto-cancel
    if (s.turnSignal !== 'off') {
      this.turnSignalPhase += safeDt;
      s.turnSignalLit = Math.floor(this.turnSignalPhase * 2.8) % 2 === 0;

      if (s.turnSignal === 'left' || s.turnSignal === 'right') {
        const expectedSteerSign = s.turnSignal === 'left' ? -1 : 1;
        const steerInDir = input.steer * expectedSteerSign;
        if (steerInDir > 0.35 && absSpeed > 3.5) {
          this.signalSteerCommitted = true;
          this.signalStraightTimer = 0;
        } else if (this.signalSteerCommitted && Math.abs(input.steer) < 0.15 && absSpeed > 4.5) {
          this.signalStraightTimer += safeDt;
          if (this.signalStraightTimer > 1.45) {
            s.turnSignal = 'off';
            s.turnSignalLit = false;
            this.signalSteerCommitted = false;
            this.signalStraightTimer = 0;
          }
        }
      }
    } else {
      s.turnSignalLit = false;
    }
  }
}
