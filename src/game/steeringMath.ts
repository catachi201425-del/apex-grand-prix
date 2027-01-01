export const MAX_WHEEL_LOCK_DEG = 135;
export const WHEEL_DEADZONE_DEG = 2.0;

/**
 * Wraps an angular delta (radians) into [-PI, PI] so dragging across the
 * +-180 deg atan2 seam never causes the steering wheel to flip.
 */
export function unwrapAngleDelta(prevRad: number, nextRad: number): number {
  let delta = nextRad - prevRad;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

/**
 * Advances the accumulated wheel angle safely from a pointer position delta.
 * Ignores pointer positions inside the center singularity radius.
 */
export function computeNextWheelAngleDeg(
  currentDeg: number,
  prevAngleRad: number,
  dx: number,
  dy: number,
  minRadiusPx = 10,
  maxLockDeg = MAX_WHEEL_LOCK_DEG
): { angleDeg: number; nextAngleRad: number; updated: boolean } {
  const dist = Math.hypot(dx, dy);
  if (dist < minRadiusPx) {
    return { angleDeg: currentDeg, nextAngleRad: prevAngleRad, updated: false };
  }
  const nextAngleRad = Math.atan2(dy, dx);
  const deltaRad = unwrapAngleDelta(prevAngleRad, nextAngleRad);
  const deltaDeg = (deltaRad * 180) / Math.PI;
  // Reject extreme single-frame jumps that could come from noisy touch events
  if (Math.abs(deltaDeg) > 95) {
    return { angleDeg: currentDeg, nextAngleRad, updated: false };
  }
  const angleDeg = Math.max(-maxLockDeg, Math.min(maxLockDeg, currentDeg + deltaDeg));
  return { angleDeg, nextAngleRad, updated: true };
}

/**
 * Converts wheel rotation degrees into normalized steering input [-1, +1].
 * Positive degrees (clockwise / right) -> positive steer (+1 right).
 * Negative degrees (counter-clockwise / left) -> negative steer (-1 left).
 */
export function wheelAngleToSteer(
  angleDeg: number,
  maxLockDeg = MAX_WHEEL_LOCK_DEG,
  deadzoneDeg = WHEEL_DEADZONE_DEG
): number {
  const abs = Math.abs(angleDeg);
  if (abs <= deadzoneDeg) return 0;
  const normalized = Math.min(1, (abs - deadzoneDeg) / Math.max(1, maxLockDeg - deadzoneDeg));
  // Mild responsive curve (<1 exponent) gives quick turn-in with smooth center feel
  const curved = Math.pow(normalized, 0.85);
  return angleDeg >= 0 ? curved : -curved;
}

/**
 * Smoothly returns the steering wheel toward 0 deg when released.
 */
export function dampWheelReturnDeg(currentDeg: number, dt: number): number {
  const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
  const next = currentDeg * Math.exp(-11.5 * clampedDt);
  return Math.abs(next) < 0.75 ? 0 : next;
}
