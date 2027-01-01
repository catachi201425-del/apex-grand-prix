import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextWheelAngleDeg,
  dampWheelReturnDeg,
  MAX_WHEEL_LOCK_DEG,
  unwrapAngleDelta,
  wheelAngleToSteer,
} from './steeringMath';
import { TRACKS } from './data';
import { buildTrackData } from './trackData';
import { createInitialCarState, stepCarPhysics } from './physics';
import { computeAIInput, createAIState } from './raceLogic';

test('unwrapAngleDelta crosses +-PI seam without flipping', () => {
  const prev = Math.PI - 0.1;
  const next = -Math.PI + 0.1;
  const delta = unwrapAngleDelta(prev, next);
  assert.ok(Math.abs(delta - 0.2) < 1e-6, `Expected +0.2 rad, got ${delta}`);

  const revDelta = unwrapAngleDelta(next, prev);
  assert.ok(Math.abs(revDelta + 0.2) < 1e-6, `Expected -0.2 rad, got ${revDelta}`);
});

test('steering wheel ignores center jitter, clamps to max lock, maps direction cleanly, and auto-centers', () => {
  // Center singularity ignored
  const centerRes = computeNextWheelAngleDeg(15, 0, 3, 2);
  assert.equal(centerRes.updated, false);
  assert.equal(centerRes.angleDeg, 15);

  // Clockwise drag increases positive angle -> positive right steer
  const prevRad = -Math.PI / 2; // 12 o'clock
  const rightRes = computeNextWheelAngleDeg(0, prevRad, 50, -50); // +45 deg CW
  assert.equal(rightRes.updated, true);
  assert.ok(rightRes.angleDeg > 40 && rightRes.angleDeg < 50);
  assert.ok(wheelAngleToSteer(rightRes.angleDeg) > 0.3);

  // Counter-clockwise clamps cleanly
  const leftClamp = computeNextWheelAngleDeg(-MAX_WHEEL_LOCK_DEG + 5, 0, 100, -40);
  assert.equal(leftClamp.angleDeg, -MAX_WHEEL_LOCK_DEG);
  assert.equal(wheelAngleToSteer(-MAX_WHEEL_LOCK_DEG), -1);

  // Deadzone keeps straight driving rock-steady
  assert.equal(wheelAngleToSteer(1.2), 0);
  assert.equal(wheelAngleToSteer(-1.2), 0);

  // Auto-centering decays smoothly to 0
  let deg = 90;
  for (let i = 0; i < 60; i++) {
    deg = dampWheelReturnDeg(deg, 0.02);
  }
  assert.equal(deg, 0);
});

test('AI drives cleanly around Valdora Park corners with minimal barrier hits', () => {
  const track = buildTrackData(TRACKS[0]);
  const car = createInitialCarState(track, 0, 1);
  const ai = createAIState(0, 'hard');
  ai.mistakeTimer = 999; // disable intentional mistakes for line quality check

  let barrierHits = 0;
  for (let i = 0; i < 900; i++) {
    const input = computeAIInput(ai, car, [car], track, 'hard', 0.03);
    const res = stepCarPhysics(car, input, track, 'day', 0.03, 1.0, 0.96, undefined, false);
    if (res.hitBarrier) barrierHits++;
  }
  assert.equal(barrierHits, 0, `AI should navigate corners smoothly without hitting barriers (hits=${barrierHits})`);
});
