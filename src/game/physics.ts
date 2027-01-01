import {
  getPitBoxPosition,
  isInPitWindow,
  projectOntoTrack,
  sampleAtDistance,
} from './trackData';
import type {
  CarPhysicsState,
  InputState,
  SurfaceType,
  TrackData,
  WeatherTime,
} from './types';

// 8-speed Formula gearbox max speeds (m/s). 8th gear reaches 342 km/h (95 m/s) with boost.
export const GEAR_MAX_MS = [
  0,     // N
  27.0,  // 1:  97 km/h
  37.5,  // 2: 135 km/h
  47.5,  // 3: 171 km/h
  57.0,  // 4: 205 km/h
  66.5,  // 5: 239 km/h
  75.5,  // 6: 272 km/h
  84.0,  // 7: 302 km/h
  95.0,  // 8: 342 km/h
];

export const TOP_SPEED_NORMAL_MS = 91.5; // ~329 km/h
export const TOP_SPEED_BOOST_MS = 94.8;  // ~341 km/h
export const MAX_STEER_ANGLE = 0.62;
export const PIT_SPEED_LIMIT_MS = 22.2; // 80 km/h
export const BARRIER_OFFSET_EXTRA = 6.2;

export function createInitialCarState(
  track: TrackData,
  gridIndex: number,
  totalCars: number
): CarPhysicsState {
  // Staggered F1 2x2 grid behind start line (t near 0.99 -> backwards)
  const row = Math.floor(gridIndex / 2);
  const col = gridIndex % 2 === 0 ? -1 : 1;
  const distBehindStart = 12 + row * 9.5;
  const startDist =
    ((track.totalLength - distBehindStart) % track.totalLength + track.totalLength) %
    track.totalLength;
  const sample = sampleAtDistance(track, startDist);
  const latOffset = col * 3.1;

  // In single-car time trial, place cleanly on center line
  const actualOffset = totalCars === 1 ? 0 : latOffset;

  return {
    x: sample.pos.x + sample.normal.x * actualOffset,
    y: sample.pos.y,
    z: sample.pos.z + sample.normal.z * actualOffset,
    heading: Math.atan2(sample.tangent.x, sample.tangent.z),
    vx: 0,
    vz: 0,
    speed: 0,
    lateralSpeed: 0,
    angularVel: 0,
    steerAngle: 0,
    gear: 1,
    rpm: 4800,
    throttle: 0,
    brake: 0,
    drifting: false,
    boosting: false,
    ers: 100,
    tyreWear: 0,
    tyreTemp: 88,
    weightTransfer: 0,
    rollAngle: 0,
    pitchAngle: 0,
    slipAngle: 0,
    signedSlipDeg: 0,
    slipstream: 0,
    surface: 'asphalt',
    inPitLane: false,
    pitStopping: false,
    pitTimer: 0,
    damage: { frontWing: 0, rearWing: 0, chassis: 0, total: 0 },
    offTrackTimer: 0,
    penaltySeconds: 0,
    wheelSpin: 0,
    trackDistance: startDist,
    lateralOffset: actualOffset,
    lap: 1,
    maxTInLap: 0,
    passedHalfLap: false,
    lapStartTime: 0,
    currentLapTime: 0,
    bestLapTime: null,
    lastLapTime: null,
    totalRaceTime: 0,
    finished: false,
    finishTime: null,
    sectorTimes: [null, null, null],
    currentSector: 0,
    overtakeCooldown: 0,
    crashCooldown: 0,
    wrongWay: false,
  };
}

export function getSurfaceGrip(surface: SurfaceType, weather: WeatherTime): number {
  const rainFactor = weather === 'rain' ? 0.78 : 1.0;
  switch (surface) {
    case 'asphalt':
      return 1.0 * rainFactor;
    case 'pit':
      return 0.92 * rainFactor;
    case 'curb':
      return 0.86 * rainFactor;
    case 'gravel':
      return 0.48 * rainFactor;
    case 'grass':
      return 0.42 * rainFactor;
  }
}

export function getSurfaceDrag(surface: SurfaceType): number {
  switch (surface) {
    case 'asphalt':
    case 'pit':
      return 1.0;
    case 'curb':
      return 1.08;
    case 'gravel':
      return 2.65;
    case 'grass':
      return 2.15;
  }
}

export function computeGearAndRpm(speedMs: number, currentGear: number): { gear: number; rpm: number } {
  const absSpeed = Math.max(0, speedMs);
  if (speedMs < -0.5) {
    const revRpm = Math.min(13000, 4800 + Math.abs(speedMs) * 420);
    return { gear: -1, rpm: revRpm };
  }
  if (absSpeed < 1.2) {
    return { gear: 1, rpm: 4800 + absSpeed * 1200 };
  }

  let gear = Math.max(1, currentGear);
  while (gear < 8 && absSpeed > GEAR_MAX_MS[gear] * 0.955) {
    gear++;
  }
  while (gear > 1 && absSpeed < GEAR_MAX_MS[gear - 1] * 0.79) {
    gear--;
  }

  const prevMax = gear === 1 ? 0 : GEAR_MAX_MS[gear - 1] * 0.72;
  const currMax = GEAR_MAX_MS[gear];
  const ratio = Math.max(0, Math.min(1, (absSpeed - prevMax) / Math.max(1, currMax - prevMax)));
  const rpm = 6800 + ratio * 7900;
  return { gear, rpm };
}

export function computeSlipstreamFactor(
  car: CarPhysicsState,
  others: CarPhysicsState[]
): number {
  if (car.speed < 25) return 0;
  const fwdX = Math.sin(car.heading);
  const fwdZ = Math.cos(car.heading);
  let best = 0;

  for (const other of others) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dz = other.z - car.z;
    const ahead = dx * fwdX + dz * fwdZ;
    if (ahead < 4.5 || ahead > 38) continue;
    const side = Math.abs(dx * fwdZ - dz * fwdX);
    if (side > 3.2) continue;
    const distFactor = 1 - (ahead - 4.5) / 33.5;
    const sideFactor = 1 - side / 3.2;
    const strength = Math.max(0, distFactor * sideFactor);
    if (strength > best) best = strength;
  }
  return best;
}

export interface PhysicsStepResult {
  hitBarrier: boolean;
  barrierImpactSpeed: number;
  enteredPit: boolean;
  completedPitStop: boolean;
  penaltyAdded: boolean;
  lapCompleted: boolean;
  raceFinished: boolean;
}

export function stepCarPhysics(
  car: CarPhysicsState,
  input: InputState,
  track: TrackData,
  weather: WeatherTime,
  dt: number,
  sensitivity: number,
  paceMultiplier = 1.0,
  sampleHint?: number,
  allowPitAndLap = true,
  totalLaps = 3
): PhysicsStepResult {
  const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
  const result: PhysicsStepResult = {
    hitBarrier: false,
    barrierImpactSpeed: 0,
    enteredPit: false,
    completedPitStop: false,
    penaltyAdded: false,
    lapCompleted: false,
    raceFinished: false,
  };

  car.overtakeCooldown = Math.max(0, car.overtakeCooldown - clampedDt);
  car.crashCooldown = Math.max(0, car.crashCooldown - clampedDt);

  const prevT = car.trackDistance / track.totalLength;
  const proj = projectOntoTrack(track, car.x, car.z, sampleHint);
  car.surface = proj.surface;

  const wasInPit = car.inPitLane;
  car.inPitLane = proj.surface === 'pit' || (isInPitWindow(track.config, proj.t) && Math.abs(proj.lateralOffset - track.config.pitSide * (track.config.width * 0.5 + 6.5)) < 4.5);
  if (car.inPitLane && !wasInPit) {
    result.enteredPit = true;
  }

  // Pit box auto-service when rolling slowly through the pit stall
  if (allowPitAndLap && car.inPitLane && !car.pitStopping) {
    const pitBox = getPitBoxPosition(track);
    const distToBox = Math.hypot(car.x - pitBox.pos.x, car.z - pitBox.pos.z);
    if (distToBox < 10 && (car.damage.total > 0.12 || car.tyreWear > 0.25 || input.pitRequest)) {
      car.pitStopping = true;
      car.pitTimer = 0;
    }
  }

  if (car.pitStopping) {
    car.pitTimer += clampedDt;
    car.vx *= 0.85;
    car.vz *= 0.85;
    car.speed *= 0.8;
    car.throttle = 0;
    car.brake = 1;
    car.rpm = 5400 + Math.sin(car.pitTimer * 18) * 900;
    if (car.pitTimer >= 2.6) {
      car.pitStopping = false;
      car.pitTimer = 0;
      car.tyreWear = 0;
      car.tyreTemp = 92;
      car.ers = Math.min(100, car.ers + 60);
      car.damage = { frontWing: 0, rearWing: 0, chassis: 0, total: 0 };
      result.completedPitStop = true;
    }
    return result;
  }

  const fwdX = Math.sin(car.heading);
  const fwdZ = Math.cos(car.heading);
  const rightX = -Math.cos(car.heading);
  const rightZ = Math.sin(car.heading);

  let forwardSpeed = car.vx * fwdX + car.vz * fwdZ;
  let lateralSpeed = car.vx * rightX + car.vz * rightZ;

  // Nimble, smooth Formula steering curve that keeps strong turn-in at high speed
  const speedRatio = Math.min(1, Math.abs(forwardSpeed) / 92);
  const speedSteerScale = 1.0 - speedRatio * 0.36;
  const targetSteer = input.steer * MAX_STEER_ANGLE * sensitivity * speedSteerScale;
  const steerLerp = 1 - Math.exp(-14.5 * clampedDt);
  car.steerAngle += (targetSteer - car.steerAngle) * steerLerp;

  car.throttle = input.throttle;
  car.brake = input.brake;

  // Boost / ERS deployment
  const canBoost = input.boost && input.throttle > 0.2 && car.ers > 1.5 && forwardSpeed > 8;
  car.boosting = canBoost;
  if (canBoost) {
    car.ers = Math.max(0, car.ers - 28 * clampedDt);
  } else {
    // Recharge under braking and slight hybrid harvest under coasting
    const brakeRegen = input.brake > 0.1 && forwardSpeed > 10 ? 22 * input.brake : 0;
    const baseRegen = 4.2;
    car.ers = Math.min(100, car.ers + (baseRegen + brakeRegen) * clampedDt);
  }

  // Grip & tyre wear calculations
  const baseSurfaceGrip = getSurfaceGrip(car.surface, weather);
  const wearGripFactor = 1.0 - car.tyreWear * 0.34;
  const damageGripFactor = 1.0 - car.damage.frontWing * 0.18 - car.damage.rearWing * 0.16;
  const effectiveGrip = Math.max(0.32, baseSurfaceGrip * wearGripFactor * damageGripFactor);

  // Aero downforce grows quadratically with speed (Formula trait)
  const downforce = 1.0 + Math.pow(Math.max(0, forwardSpeed) / 68, 2) * 0.85 * (1 - car.damage.rearWing * 0.35);

  // Acceleration force tapers realistically through the gears up to ~340 km/h
  const maxSpeedBase = (canBoost ? TOP_SPEED_BOOST_MS : TOP_SPEED_NORMAL_MS) * paceMultiplier;
  const slipstreamBonus = car.slipstream * 4.6;
  const damageTopSpeedLoss = car.damage.total * 11.0;
  const effectiveMaxSpeed = Math.max(
    45,
    (car.inPitLane ? PIT_SPEED_LIMIT_MS : maxSpeedBase + slipstreamBonus - damageTopSpeedLoss)
  );

  // Torque profile gives punchy low-gear launch and authentic top-end pull to 340 km/h
  const speedNorm = Math.max(0, forwardSpeed / 95);
  const launchTorque = 1.55 - 0.72 * Math.pow(speedNorm, 0.75);
  const boostPower = canBoost ? 1.22 : 1.0;
  const slipstreamAccel = 1 + car.slipstream * 0.14;
  let accel = 0;

  if (input.throttle > 0) {
    accel = 17.2 * input.throttle * launchTorque * boostPower * slipstreamAccel * paceMultiplier;
    // Soft limiter near max speed
    if (forwardSpeed > effectiveMaxSpeed) {
      accel = -(forwardSpeed - effectiveMaxSpeed) * 4.5;
    }
  }

  // Braking & Reverse
  if (input.brake > 0) {
    if (forwardSpeed > 0.6) {
      // Carbon-ceramic Formula braking grows stronger with downforce
      const brakePower = 38.0 * input.brake * Math.min(1.55, downforce) * (0.68 + 0.32 * effectiveGrip);
      accel -= brakePower;
    } else {
      // Reverse gear
      accel = -12.5 * input.brake;
      if (forwardSpeed < -18) accel = 0;
    }
  }

  // Aerodynamic drag (quadratic) + realistic low rolling resistance
  const surfaceDrag = getSurfaceDrag(car.surface);
  const aeroDrag = 0.00105 * forwardSpeed * Math.abs(forwardSpeed) * (car.damage.frontWing * 0.15 + 1);
  const rollingDrag = 0.032 * forwardSpeed * surfaceDrag + Math.sign(forwardSpeed) * 0.45 * surfaceDrag;

  // Apply longitudinal weight transfer for grip balance & chassis pitch
  const targetWeightTransfer = Math.max(-1, Math.min(1, accel / 28));
  car.weightTransfer += (targetWeightTransfer - car.weightTransfer) * (1 - Math.exp(-8 * clampedDt));

  forwardSpeed += (accel - aeroDrag - rollingDrag) * clampedDt;

  // Pit lane limiter
  if (car.inPitLane && forwardSpeed > PIT_SPEED_LIMIT_MS) {
    forwardSpeed += (PIT_SPEED_LIMIT_MS - forwardSpeed) * (1 - Math.exp(-6 * clampedDt));
  }

  // Lateral grip, real drifting & yaw rate
  const absSpeed = Math.abs(forwardSpeed);
  const canDrift = input.drift && absSpeed > 10;
  const weightFrontBonus = car.weightTransfer < 0 ? 1 + Math.abs(car.weightTransfer) * 0.2 : 1 - car.weightTransfer * 0.08;

  // When Space (drift) is held, drop rear lateral grip so momentum genuinely swings the tail out
  const driftGripScale = canDrift ? 0.14 : Math.abs(lateralSpeed) > 2.2 ? 0.52 : 1.0;
  const lateralGripStrength = 12.2 * effectiveGrip * downforce * driftGripScale * weightFrontBonus;

  // Steering generates crisp angular velocity; drift boosts initial rotation rate smoothly
  const turnSign = forwardSpeed >= -0.2 ? 1 : -1;
  const lowSpeedTurn = Math.min(1, absSpeed / 6.0);
  const yawResponse = (3.55 + (canDrift ? 1.55 : 0)) * effectiveGrip * weightFrontBonus;
  const baseTargetYaw = -car.steerAngle * yawResponse * lowSpeedTurn * turnSign * Math.min(1.32, 0.78 + absSpeed / 58);

  let targetYaw = baseTargetYaw;
  if (canDrift && absSpeed > 12) {
    const rawSlipRad = Math.atan2(lateralSpeed, Math.max(8, absSpeed));
    const maxDriftSlip = 0.64; // ~37 deg sweet spot
    if (Math.abs(rawSlipRad) > maxDriftSlip && Math.sign(targetYaw) === Math.sign(rawSlipRad)) {
      targetYaw *= 0.25;
    }
  }

  const yawLerpRate = canDrift ? 11.5 : 16.0;
  car.angularVel += (targetYaw - car.angularVel) * (1 - Math.exp(-yawLerpRate * clampedDt));
  car.heading += car.angularVel * clampedDt;

  // Recompute forward/right basis after yaw step
  const newFwdX = Math.sin(car.heading);
  const newFwdZ = Math.cos(car.heading);
  const newRightX = -Math.cos(car.heading);
  const newRightZ = Math.sin(car.heading);

  // Project true world velocity onto the post-rotation chassis frame so turning naturally
  // produces authentic physical slip angle (nose rotates while momentum carries rear wide!)
  if (canDrift) {
    const worldSpeedX = fwdX * forwardSpeed + rightX * lateralSpeed;
    const worldSpeedZ = fwdZ * forwardSpeed + rightZ * lateralSpeed;
    forwardSpeed = worldSpeedX * newFwdX + worldSpeedZ * newFwdZ;
    lateralSpeed = worldSpeedX * newRightX + worldSpeedZ * newRightZ;
  }

  // Apply lateral tyre grip damping (low during Space drift so slide holds smoothly)
  const effectiveDriftDamp = canDrift ? Math.min(2.2, lateralGripStrength) : lateralGripStrength;
  lateralSpeed *= Math.exp(-effectiveDriftDamp * clampedDt);

  // Authentic outboard slide balance & drift momentum preservation
  if (canDrift && absSpeed > 12) {
    const preClampMag = Math.hypot(forwardSpeed, lateralSpeed);
    const maxLatSlide = Math.max(8, Math.abs(forwardSpeed) * 0.56); // ~29 deg silky controllable drift angle
    if (Math.abs(lateralSpeed) > maxLatSlide) {
      lateralSpeed = Math.sign(lateralSpeed) * maxLatSlide;
      // Transfer excess slide energy cleanly into forward drive so the car never stalls mid-drift
      const remaining = Math.max(forwardSpeed * forwardSpeed, preClampMag * preClampMag - lateralSpeed * lateralSpeed);
      forwardSpeed = Math.sign(forwardSpeed || 1) * Math.sqrt(remaining);
    }
    // Gentle tyre-scrub drag so drift preserves thrilling corner speed
    forwardSpeed *= 1 - (0.04 + Math.abs(lateralSpeed) * 0.0014) * clampedDt;
    // Reward holding a real drift with trickle ERS hybrid charge
    if (Math.abs(lateralSpeed) > 3.0) {
      car.ers = Math.min(100, car.ers + 11.0 * clampedDt);
    }
  } else if (car.drifting && !input.drift && absSpeed > 15 && input.throttle > 0.4) {
    // Crisp drift-exit traction surge
    forwardSpeed += 2.6 * clampedDt;
  }

  // Convert local velocity back to world XZ
  car.vx = newFwdX * forwardSpeed + newRightX * lateralSpeed;
  car.vz = newFwdZ * forwardSpeed + newRightZ * lateralSpeed;
  car.speed = forwardSpeed;
  car.lateralSpeed = lateralSpeed;
  const signedSlipRad = Math.atan2(lateralSpeed, Math.max(4, Math.abs(forwardSpeed)));
  car.slipAngle = Math.abs(signedSlipRad);
  car.signedSlipDeg = (signedSlipRad * 180) / Math.PI;
  car.drifting =
    (canDrift && (Math.abs(car.steerAngle) > 0.05 || car.slipAngle > 0.08)) ||
    (car.slipAngle > 0.14 && absSpeed > 10);

  // Advance position
  car.x += car.vx * clampedDt;
  car.z += car.vz * clampedDt;

  // Re-project onto track for elevation, barriers, penalties, and lap counting
  const afterProj = projectOntoTrack(track, car.x, car.z, proj.sampleIndex);
  car.y = afterProj.pos.y;
  car.trackDistance = afterProj.distance;
  car.lateralOffset = afterProj.lateralOffset;
  car.surface = afterProj.surface;

  // Wrong-way detection
  const headingDot =
    Math.sin(car.heading) * afterProj.tangent.x +
    Math.cos(car.heading) * afterProj.tangent.z;
  car.wrongWay = headingDot < -0.35 && forwardSpeed > 4;

  // Outer barrier collision
  const halfW = track.config.width * 0.5;
  const maxLat = halfW + BARRIER_OFFSET_EXTRA + (car.inPitLane ? 5.5 : 0);
  const absLat = Math.abs(afterProj.lateralOffset);

  if (absLat > maxLat) {
    const sign = afterProj.lateralOffset >= 0 ? 1 : -1;
    const penetration = absLat - maxLat;
    car.x -= afterProj.normal.x * sign * penetration;
    car.z -= afterProj.normal.z * sign * penetration;

    const normalVel = car.vx * afterProj.normal.x * sign + car.vz * afterProj.normal.z * sign;
    if (normalVel > 0.8) {
      // Bounce gently back along track
      car.vx -= afterProj.normal.x * sign * normalVel * 1.38;
      car.vz -= afterProj.normal.z * sign * normalVel * 1.38;
      car.vx *= 0.72;
      car.vz *= 0.72;

      result.hitBarrier = true;
      result.barrierImpactSpeed = normalVel;

      if (car.crashCooldown <= 0 && normalVel > 4.5) {
        const dmg = Math.min(0.45, (normalVel - 4) / 38);
        applyDamage(car, dmg, true);
        car.crashCooldown = 0.5;
      }
    }
    car.lateralOffset = sign * maxLat;
  }

  // Body roll & pitch dynamics for visual feel
  const targetRoll = Math.max(-0.1, Math.min(0.1, -lateralSpeed * 0.0085 - car.steerAngle * 0.045));
  car.rollAngle += (targetRoll - car.rollAngle) * (1 - Math.exp(-10 * clampedDt));
  const targetPitch = Math.max(-0.06, Math.min(0.05, -car.weightTransfer * 0.032));
  car.pitchAngle += (targetPitch - car.pitchAngle) * (1 - Math.exp(-10 * clampedDt));

  // Wheel rotation
  car.wheelSpin += (forwardSpeed / 0.36) * clampedDt;

  // Gear & RPM calculation
  const gearInfo = computeGearAndRpm(forwardSpeed, car.gear);
  car.gear = gearInfo.gear;
  car.rpm += (gearInfo.rpm - car.rpm) * (1 - Math.exp(-18 * clampedDt));

  // Tyre wear & temperature
  const driftWear = car.drifting ? 2.4 : 1.0;
  const speedWear = Math.abs(forwardSpeed) / 90;
  const surfaceWear = car.surface === 'gravel' ? 2.8 : car.surface === 'asphalt' ? 1.0 : 1.5;
  car.tyreWear = Math.min(1, car.tyreWear + clampedDt * 0.0022 * speedWear * driftWear * surfaceWear);
  const targetTemp = 78 + speedWear * 28 + (car.drifting ? 18 : 0) - (weather === 'rain' ? 10 : 0);
  car.tyreTemp += (targetTemp - car.tyreTemp) * (1 - Math.exp(-0.5 * clampedDt));

  // Off-track corner-cut penalty (only when cutting significantly off-circuit)
  if (allowPitAndLap && (car.surface === 'grass' || car.surface === 'gravel') && forwardSpeed > 18) {
    car.offTrackTimer += clampedDt;
    if (car.offTrackTimer > 1.8) {
      car.penaltySeconds += 2;
      car.offTrackTimer = 0;
      result.penaltyAdded = true;
    }
  } else {
    car.offTrackTimer = Math.max(0, car.offTrackTimer - clampedDt * 1.5);
  }

  // Timing & lap counting
  if (allowPitAndLap && !car.finished) {
    car.totalRaceTime += clampedDt;
    car.currentLapTime += clampedDt;

    const currT = afterProj.t;
    if (currT > 0.35 && currT < 0.65) {
      car.passedHalfLap = true;
    }
    if (currT > car.maxTInLap && currT - car.maxTInLap < 0.3) {
      car.maxTInLap = currT;
    }

    // Sector splits (1/3, 2/3)
    const sector = currT < 0.333 ? 0 : currT < 0.666 ? 1 : 2;
    if (sector !== car.currentSector && sector > car.currentSector) {
      car.sectorTimes[car.currentSector] = car.currentLapTime;
      car.currentSector = sector;
    }

    // Detect crossing start/finish line forward
    if (prevT > 0.85 && currT < 0.15 && car.passedHalfLap) {
      car.lastLapTime = car.currentLapTime;
      if (car.bestLapTime === null || car.currentLapTime < car.bestLapTime) {
        car.bestLapTime = car.currentLapTime;
      }
      car.currentLapTime = 0;
      car.sectorTimes = [null, null, null];
      car.currentSector = 0;
      car.passedHalfLap = false;
      car.maxTInLap = currT;
      result.lapCompleted = true;

      if (car.lap >= totalLaps) {
        car.finished = true;
        car.finishTime = car.totalRaceTime + car.penaltySeconds;
        result.raceFinished = true;
      } else {
        car.lap += 1;
      }
    }
  }

  return result;
}

export function applyDamage(car: CarPhysicsState, amount: number, frontBias = true): void {
  if (amount <= 0) return;
  if (frontBias) {
    car.damage.frontWing = Math.min(1, car.damage.frontWing + amount * 1.15);
    car.damage.chassis = Math.min(1, car.damage.chassis + amount * 0.55);
    car.damage.rearWing = Math.min(1, car.damage.rearWing + amount * 0.25);
  } else {
    car.damage.rearWing = Math.min(1, car.damage.rearWing + amount * 1.1);
    car.damage.chassis = Math.min(1, car.damage.chassis + amount * 0.55);
    car.damage.frontWing = Math.min(1, car.damage.frontWing + amount * 0.25);
  }
  car.damage.total = Math.min(
    1,
    car.damage.frontWing * 0.4 + car.damage.rearWing * 0.3 + car.damage.chassis * 0.3
  );
}

export function resetCarToTrack(car: CarPhysicsState, track: TrackData): void {
  const s = sampleAtDistance(track, car.trackDistance);
  car.x = s.pos.x;
  car.y = s.pos.y;
  car.z = s.pos.z;
  car.heading = Math.atan2(s.tangent.x, s.tangent.z);
  car.vx = 0;
  car.vz = 0;
  car.speed = 0;
  car.lateralSpeed = 0;
  car.angularVel = 0;
  car.steerAngle = 0;
  car.slipAngle = 0;
  car.signedSlipDeg = 0;
  car.drifting = false;
  car.pitStopping = false;
  car.pitTimer = 0;
  car.wrongWay = false;
  car.offTrackTimer = 0;
}

export function resolveCarToCarCollision(
  a: CarPhysicsState,
  b: CarPhysicsState
): { collided: boolean; impactSpeed: number; midX: number; midY: number; midZ: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const minDist = 2.65;

  if (dist >= minDist || dist < 0.001) {
    return { collided: false, impactSpeed: 0, midX: 0, midY: 0, midZ: 0 };
  }

  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;

  a.x -= nx * overlap * 0.52;
  a.z -= nz * overlap * 0.52;
  b.x += nx * overlap * 0.52;
  b.z += nz * overlap * 0.52;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const velAlongNormal = rvx * nx + rvz * nz;

  let impactSpeed = 0;
  if (velAlongNormal < 0) {
    impactSpeed = Math.abs(velAlongNormal);
    const impulse = -velAlongNormal * 0.72;
    a.vx -= nx * impulse;
    a.vz -= nz * impulse;
    b.vx += nx * impulse;
    b.vz += nz * impulse;

    if (impactSpeed > 4.0) {
      const dmg = Math.min(0.32, (impactSpeed - 3.5) / 42);
      if (a.crashCooldown <= 0) {
        applyDamage(a, dmg, true);
        a.crashCooldown = 0.45;
      }
      if (b.crashCooldown <= 0) {
        applyDamage(b, dmg, false);
        b.crashCooldown = 0.45;
      }
    }
  }

  return {
    collided: true,
    impactSpeed,
    midX: (a.x + b.x) * 0.5,
    midY: (a.y + b.y) * 0.5 + 0.55,
    midZ: (a.z + b.z) * 0.5,
  };
}
