import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAMS, TRACKS } from './data';
import { buildTrackData, classifySurface, projectOntoTrack, sampleAtDistance } from './trackData';
import {
  computeGearAndRpm,
  computeSlipstreamFactor,
  createInitialCarState,
  resolveCarToCarCollision,
  stepCarPhysics,
} from './physics';
import {
  awardChampionshipPoints,
  computeStandings,
  createAIState,
  createInitialChampionship,
  formatLapTime,
  interpolateGhostFrame,
  computeAIInput,
} from './raceLogic';

test('track spline builds closed circuit with valid projections and surfaces', () => {
  const track = buildTrackData(TRACKS[0]);
  assert.ok(track.totalLength > 800, 'Track length should be substantial');
  const start = sampleAtDistance(track, 0);
  const proj = projectOntoTrack(track, start.pos.x, start.pos.z);
  assert.ok(Math.abs(proj.lateralOffset) < 0.5, 'Centerline projection should have near-zero offset');
  assert.equal(proj.surface, 'asphalt');
  assert.equal(classifySurface(TRACKS[0], 0.5, TRACKS[0].width * 0.5 + 0.6), 'curb');
  assert.equal(classifySurface(TRACKS[0], 0.5, TRACKS[0].width * 0.5 + 3.0), 'gravel');
  assert.equal(classifySurface(TRACKS[0], 0.5, TRACKS[0].width * 0.5 + 10.0), 'grass');
});

test('car accelerates through 8 gears up near 340 km/h with boost and brakes with weight transfer', () => {
  const straightConfig = {
    ...TRACKS[0],
    width: 30,
    controlPoints: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1200 },
      { x: 0, y: 0, z: 2400 },
      { x: 80, y: 0, z: 2600 },
      { x: 80, y: 0, z: 0 },
    ],
  };
  const track = buildTrackData(straightConfig);
  const car = createInitialCarState(track, 0, 1);
  const straight = sampleAtDistance(track, 100);
  car.x = straight.pos.x;
  car.z = straight.pos.z;
  car.heading = Math.atan2(straight.tangent.x, straight.tangent.z);

  let maxGear = 1;
  let maxSpeedKmh = 0;

  for (let i = 0; i < 420; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, drift: false, boost: i > 200, pitRequest: false },
      track,
      'day',
      0.04,
      1.0,
      1.0,
      undefined,
      false
    );
    maxGear = Math.max(maxGear, car.gear);
    maxSpeedKmh = Math.max(maxSpeedKmh, car.speed * 3.6);
  }

  assert.equal(maxGear, 8, `Should reach 8th gear (maxSpeedKmh=${maxSpeedKmh.toFixed(1)})`);
  assert.ok(maxSpeedKmh > 315 && maxSpeedKmh < 355, `Expected ~330-342 km/h, got ${maxSpeedKmh.toFixed(1)}`);

  // Hard braking triggers negative longitudinal weight transfer
  for (let i = 0; i < 10; i++) {
    stepCarPhysics(
      car,
      { throttle: 0, brake: 1, steer: 0, drift: false, boost: false, pitRequest: false },
      track,
      'day',
      0.04,
      1.0,
      1.0,
      undefined,
      false
    );
  }
  assert.ok(car.weightTransfer < 0, `Braking should shift weight forward (got ${car.weightTransfer})`);
});

test('gear and RPM computation covers reverse and all 8 forward gears', () => {
  assert.equal(computeGearAndRpm(-5, 1).gear, -1);
  assert.equal(computeGearAndRpm(10, 1).gear, 1);
  assert.equal(computeGearAndRpm(92, 7).gear, 8);
});

test('slipstream drafting activates behind another car at high speed', () => {
  const track = buildTrackData(TRACKS[0]);
  const carA = createInitialCarState(track, 0, 2);
  const carB = createInitialCarState(track, 1, 2);
  carA.x = 0; carA.z = 0; carA.heading = 0; carA.speed = 60;
  carB.x = 0.5; carB.z = 16; carB.heading = 0; carB.speed = 60;

  const slip = computeSlipstreamFactor(carA, [carA, carB]);
  assert.ok(slip > 0.3, `Expected strong slipstream, got ${slip}`);
});

test('collision separates overlapping cars and applies damage', () => {
  const track = buildTrackData(TRACKS[0]);
  const a = createInitialCarState(track, 0, 2);
  const b = createInitialCarState(track, 1, 2);
  a.x = 0; a.z = 0; a.vx = 0; a.vz = 30;
  b.x = 0; b.z = 1.5; b.vx = 0; b.vz = 0;

  const res = resolveCarToCarCollision(a, b);
  assert.equal(res.collided, true);
  assert.ok(a.damage.total > 0, 'Fast collision should deal damage');
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) >= 2.6, 'Cars should be pushed apart');
});

test('AI computes steering and avoids car directly ahead', () => {
  const track = buildTrackData(TRACKS[0]);
  const aiCar = createInitialCarState(track, 0, 2);
  const aheadCar = createInitialCarState(track, 1, 2);
  const s0 = sampleAtDistance(track, 40);
  const s1 = sampleAtDistance(track, 54);
  aiCar.x = s0.pos.x; aiCar.z = s0.pos.z; aiCar.trackDistance = 40; aiCar.heading = Math.atan2(s0.tangent.x, s0.tangent.z); aiCar.speed = 45;
  aheadCar.x = s1.pos.x; aheadCar.z = s1.pos.z; aheadCar.trackDistance = 54; aheadCar.lateralOffset = 0;

  const ai = createAIState(0, 'normal');
  const input = computeAIInput(ai, aiCar, [aiCar, aheadCar], track, 'normal', 0.05);
  assert.ok(input.throttle >= 0 && input.throttle <= 1);
  assert.ok(Math.abs(ai.targetOffset) > 0.1, 'AI should shift laterally to overtake');
});

test('standings, championship points, ghost interpolation, and lap time formatting', () => {
  const track = buildTrackData(TRACKS[0]);
  const c1 = createInitialCarState(track, 0, 2);
  const c2 = createInitialCarState(track, 1, 2);
  c1.lap = 2; c1.trackDistance = 200; c1.finished = true; c1.finishTime = 180;
  c2.lap = 2; c2.trackDistance = 120; c2.finished = true; c2.finishTime = 184;

  const standings = computeStandings(
    [
      { team: TEAMS[1], car: c2, isPlayer: false, pitStops: 0 },
      { team: TEAMS[0], car: c1, isPlayer: true, pitStops: 1 },
    ],
    track.totalLength
  );
  assert.equal(standings[0].teamId, TEAMS[0].id);
  assert.equal(standings[0].position, 1);

  const champ = awardChampionshipPoints(createInitialChampionship(3), standings, TRACKS[0].id);
  assert.equal(champ.pointsByTeam[TEAMS[0].id], 25);
  assert.equal(champ.pointsByTeam[TEAMS[1].id], 18);

  const interp = interpolateGhostFrame(
    [
      { time: 0, x: 0, y: 0, z: 0, heading: 0, steer: 0 },
      { time: 2, x: 10, y: 0, z: 20, heading: 0.4, steer: 0.2 },
    ],
    1
  );
  assert.ok(interp && Math.abs(interp.x - 5) < 0.01 && Math.abs(interp.z - 10) < 0.01);
  assert.equal(formatLapTime(92345), '1:32.345');
  assert.equal(formatLapTime(null), '--:--.---');
});

test('Spacebar drift creates sustained controllable slip angle and recovers cleanly on release', () => {
  const straightConfig = {
    ...TRACKS[0],
    width: 200,
    controlPoints: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1200 },
      { x: 0, y: 0, z: 2400 },
      { x: 200, y: 0, z: 2600 },
      { x: 200, y: 0, z: 0 },
    ],
  };
  const track = buildTrackData(straightConfig);
  const car = createInitialCarState(track, 0, 1);
  const s = sampleAtDistance(track, 200);
  car.x = s.pos.x;
  car.z = s.pos.z;
  car.heading = Math.atan2(s.tangent.x, s.tangent.z);
  car.vx = Math.sin(car.heading) * 55;
  car.vz = Math.cos(car.heading) * 55;
  car.speed = 55;

  let peakSlipDeg = 0;
  let sawDrift = false;
  for (let i = 0; i < 20; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0.75, drift: true, boost: false, pitRequest: false },
      track,
      'day',
      0.03,
      1.3,
      1.0,
      undefined,
      false
    );
    peakSlipDeg = Math.max(peakSlipDeg, Math.abs(car.signedSlipDeg));
    if (car.drifting) sawDrift = true;
  }

  assert.equal(sawDrift, true, 'Holding Space while steering at speed should engage drift state');
  assert.ok(peakSlipDeg >= 10, `Expected genuine drift slip angle >= 10 deg, got ${peakSlipDeg.toFixed(1)}`);
  assert.ok(car.speed > 38, `Drift should preserve forward momentum (got ${car.speed.toFixed(1)} m/s)`);

  // Release Space & straighten steering -> car should recover grip smoothly
  for (let i = 0; i < 30; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, drift: false, boost: false, pitRequest: false },
      track,
      'day',
      0.03,
      1.3,
      1.0,
      undefined,
      false
    );
  }
  assert.ok(Math.abs(car.signedSlipDeg) < 6, `Expected slip angle to recover cleanly after release, got ${car.signedSlipDeg.toFixed(1)}`);
});

