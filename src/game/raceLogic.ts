import { CHAMPIONSHIP_POINTS } from './data';
import { sampleAtDistance } from './trackData';
import type {
  AIState,
  CarPhysicsState,
  ChampionshipState,
  Difficulty,
  GhostFrame,
  InputState,
  StandingEntry,
  TeamLivery,
  TrackBestRecord,
  TrackData,
} from './types';

export function getDifficultyMultiplier(difficulty: Difficulty): number {
  switch (difficulty) {
    case 'easy':
      return 0.87;
    case 'normal':
      return 0.945;
    case 'hard':
      return 1.01;
  }
}

export function createAIState(index: number, difficulty: Difficulty): AIState {
  const baseOffset = ((index % 3) - 1) * 2.8;
  const skillSpread = difficulty === 'easy' ? 0.08 : difficulty === 'normal' ? 0.06 : 0.04;
  return {
    targetOffset: baseOffset,
    baseOffset,
    aggression: 0.4 + ((index * 17) % 10) * 0.055,
    skill: 0.95 + (index % 5) * (skillSpread / 4) - skillSpread * 0.4,
    mistakeTimer: 4 + (index * 3.1) % 7,
    mistakeIntensity: 0,
    defendTimer: 0,
    overtakeTimer: 0,
    pitLap: index % 4 === 0 ? 2 : 99,
    hasPitted: false,
  };
}

export function computeAIInput(
  ai: AIState,
  car: CarPhysicsState,
  others: CarPhysicsState[],
  track: TrackData,
  difficulty: Difficulty,
  dt: number
): InputState {
  const clampedDt = Math.min(dt, 0.05);

  // Periodic realistic mistakes (wider line / slight lock-up)
  const mistakeChance = difficulty === 'easy' ? 0.55 : difficulty === 'normal' ? 0.28 : 0.1;
  ai.mistakeTimer -= clampedDt;
  if (ai.mistakeTimer <= 0) {
    ai.mistakeTimer = 6 + Math.random() * 8;
    if (Math.random() < mistakeChance) {
      ai.mistakeIntensity = 0.55 + Math.random() * 0.45;
    } else {
      ai.mistakeIntensity = 0;
    }
  } else {
    ai.mistakeIntensity = Math.max(0, ai.mistakeIntensity - clampedDt * 0.42);
  }

  ai.defendTimer = Math.max(0, ai.defendTimer - clampedDt);
  ai.overtakeTimer = Math.max(0, ai.overtakeTimer - clampedDt);

  const halfW = track.config.width * 0.5;
  let desiredOffset = ai.baseOffset;
  let pitRequest = false;

  // Check if car needs pit stop (damage or worn tyres)
  if ((car.damage.total > 0.52 || car.tyreWear > 0.72 || (!ai.hasPitted && car.lap >= ai.pitLap)) && car.lap < track.config.laps) {
    const t = car.trackDistance / track.totalLength;
    if (t > 0.84 || t < 0.06) {
      desiredOffset = track.config.pitSide * (halfW + 6.5);
      pitRequest = true;
      ai.hasPitted = true;
    }
  }

  // Look for cars ahead to overtake or cars close behind to defend
  let carAhead: CarPhysicsState | null = null;
  let carAheadDist = 999;
  let carBehind: CarPhysicsState | null = null;
  let carBehindDist = 999;

  for (const other of others) {
    if (other === car || other.finished) continue;
    let deltaDist = other.trackDistance - car.trackDistance;
    if (deltaDist < -track.totalLength * 0.5) deltaDist += track.totalLength;
    if (deltaDist > track.totalLength * 0.5) deltaDist -= track.totalLength;

    if (deltaDist > 2 && deltaDist < 26 && deltaDist < carAheadDist) {
      carAhead = other;
      carAheadDist = deltaDist;
    } else if (deltaDist < -3 && deltaDist > -16 && -deltaDist < carBehindDist) {
      carBehind = other;
      carBehindDist = -deltaDist;
    }
  }

  if (!pitRequest && carAhead) {
    const latDiff = Math.abs(carAhead.lateralOffset - car.lateralOffset);
    if (latDiff < 3.6) {
      // Overtake to whichever side has more room
      const passSide = carAhead.lateralOffset > 0 ? -1 : 1;
      desiredOffset = Math.max(-halfW + 2.5, Math.min(halfW - 2.5, carAhead.lateralOffset + passSide * 4.2));
      ai.overtakeTimer = 1.6;
    }
  } else if (!pitRequest && carBehind && ai.aggression > 0.6) {
    // Defend inside line smoothly
    const s = sampleAtDistance(track, car.trackDistance + 25);
    const defendSide = s.curvature >= 0 ? 1 : -1;
    desiredOffset = Math.max(-halfW + 2.4, Math.min(halfW - 2.4, defendSide * 2.8));
    ai.defendTimer = 0.8;
  } else if (!pitRequest) {
    // Racing line: hug apex based on upcoming curvature
    const apexSample = sampleAtDistance(track, car.trackDistance + 36);
    const apexShift = Math.max(-halfW + 2.6, Math.min(halfW - 2.6, apexSample.curvature * 190));
    desiredOffset = apexShift * 0.65 + ai.baseOffset * 0.35;
  }

  if (ai.mistakeIntensity > 0.1) {
    desiredOffset += Math.sin(car.totalRaceTime * 1.5) * ai.mistakeIntensity * 4.8;
  }

  ai.targetOffset += (desiredOffset - ai.targetOffset) * (1 - Math.exp(-3.4 * clampedDt));

  // Target point ahead on spline (tighter lookahead helps cars hug apex cleanly)
  const lookAhead = 14 + Math.min(24, Math.max(0, car.speed) * 0.34);
  const aheadSample = sampleAtDistance(track, car.trackDistance + lookAhead);
  const targetX = aheadSample.pos.x + aheadSample.normal.x * ai.targetOffset;
  const targetZ = aheadSample.pos.z + aheadSample.normal.z * ai.targetOffset;

  const desiredHeading = Math.atan2(targetX - car.x, targetZ - car.z);
  let headingError = desiredHeading - car.heading;
  while (headingError > Math.PI) headingError -= Math.PI * 2;
  while (headingError < -Math.PI) headingError += Math.PI * 2;

  const steer = Math.max(-1, Math.min(1, -headingError * 3.1));

  // Realistic corner speed estimation: v_safe = sqrt(a_lat / curvature)
  const far1 = sampleAtDistance(track, car.trackDistance + 24);
  const far2 = sampleAtDistance(track, car.trackDistance + 52);
  const far3 = sampleAtDistance(track, car.trackDistance + 80);
  const maxCurve = Math.max(Math.abs(far1.curvature), Math.abs(far2.curvature), Math.abs(far3.curvature) * 0.85);
  const lateralAccelBudget = 31.0; // m/s^2 Formula grip budget
  const rawCornerSpeed = maxCurve > 0.0015 ? Math.sqrt(lateralAccelBudget / maxCurve) : 92;
  const safeCornerSpeed = Math.max(22, Math.min(92, rawCornerSpeed));
  const targetSpeed = safeCornerSpeed * (1 - ai.mistakeIntensity * 0.22);

  let throttle = 1.0;
  let brake = 0.0;
  if (car.speed > targetSpeed + 2.5) {
    throttle = 0.05;
    brake = Math.min(1, (car.speed - targetSpeed) / 14);
  } else if (car.speed > targetSpeed - 1.5) {
    throttle = 0.45;
  }

  const boost = maxCurve < 0.004 && car.ers > 35 && ai.overtakeTimer > 0 && car.speed > 40;

  return {
    throttle,
    brake,
    steer,
    drift: false,
    boost,
    pitRequest,
  };
}

export function getCarRaceProgress(car: CarPhysicsState, trackLength: number): number {
  if (car.finished && car.finishTime !== null) {
    return 100000 - car.finishTime;
  }
  const lapBase = (car.lap - 1) * trackLength;
  let effectiveDist = car.trackDistance;
  // On starting grid behind line, negative relative progress so sorting is clean
  if (car.lap === 1 && !car.passedHalfLap && car.trackDistance > trackLength * 0.75) {
    effectiveDist = car.trackDistance - trackLength;
  }
  return lapBase + effectiveDist;
}

export function computeStandings(
  entries: Array<{ team: TeamLivery; car: CarPhysicsState; isPlayer: boolean; pitStops: number }>,
  trackLength: number,
  championshipPointsByTeam?: Record<string, number>
): StandingEntry[] {
  const sorted = [...entries].sort(
    (a, b) => getCarRaceProgress(b.car, trackLength) - getCarRaceProgress(a.car, trackLength)
  );
  const leader = sorted[0];
  const leaderProgress = leader ? getCarRaceProgress(leader.car, trackLength) : 0;

  return sorted.map((item, idx) => {
    const prog = getCarRaceProgress(item.car, trackLength);
    let gapSeconds = 0;
    if (idx > 0) {
      if (item.car.finished && leader.car.finished && item.car.finishTime !== null && leader.car.finishTime !== null) {
        gapSeconds = Math.max(0, item.car.finishTime - leader.car.finishTime);
      } else {
        const distGap = Math.max(0, leaderProgress - prog);
        const refSpeed = Math.max(32, leader.car.speed || 55);
        gapSeconds = distGap / refSpeed;
      }
    }
    const racePoints = CHAMPIONSHIP_POINTS[idx] ?? 0;
    const totalPoints = (championshipPointsByTeam?.[item.team.id] ?? 0) + (item.car.finished ? racePoints : 0);

    return {
      teamId: item.team.id,
      teamName: item.team.name,
      driverName: item.team.driverName,
      driverCode: item.team.driverCode,
      number: item.team.number,
      color: item.team.primaryColor,
      isPlayer: item.isPlayer,
      position: idx + 1,
      lap: item.car.lap,
      gapSeconds,
      bestLapMs: item.car.bestLapTime !== null ? Math.round(item.car.bestLapTime * 1000) : null,
      finishTimeMs: item.car.finishTime !== null ? Math.round(item.car.finishTime * 1000) : null,
      penaltySeconds: item.car.penaltySeconds,
      pitStops: item.pitStops,
      points: totalPoints,
    };
  });
}

export function interpolateGhostFrame(frames: GhostFrame[], timeSec: number): GhostFrame | null {
  if (frames.length === 0) return null;
  if (timeSec <= frames[0].time) return frames[0];
  const last = frames[frames.length - 1];
  if (timeSec >= last.time) return last;

  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].time <= timeSec) lo = mid;
    else hi = mid;
  }

  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(0.0001, b.time - a.time);
  const alpha = Math.max(0, Math.min(1, (timeSec - a.time) / span));

  let dh = b.heading - a.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;

  return {
    time: timeSec,
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    heading: a.heading + dh * alpha,
    steer: a.steer + (b.steer - a.steer) * alpha,
  };
}

export function formatLapTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return '--:--.---';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const millis = Math.floor(ms % 1000);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function createInitialChampionship(totalRounds = 3): ChampionshipState {
  return {
    active: false,
    roundIndex: 0,
    totalRounds,
    pointsByTeam: {},
    completedTrackIds: [],
  };
}

export function awardChampionshipPoints(
  champ: ChampionshipState,
  standings: StandingEntry[],
  trackId: string
): ChampionshipState {
  const updatedPoints = { ...champ.pointsByTeam };
  for (const s of standings) {
    const pts = CHAMPIONSHIP_POINTS[s.position - 1] ?? 0;
    updatedPoints[s.teamId] = (updatedPoints[s.teamId] ?? 0) + pts;
  }
  const completed = champ.completedTrackIds.includes(trackId)
    ? champ.completedTrackIds
    : [...champ.completedTrackIds, trackId];

  return {
    ...champ,
    roundIndex: Math.min(champ.totalRounds - 1, champ.roundIndex + 1),
    pointsByTeam: updatedPoints,
    completedTrackIds: completed,
  };
}

const RECORDS_STORAGE_KEY = 'apex_gp_records_v1';
const SETTINGS_STORAGE_KEY = 'apex_gp_settings_v1';

export function loadBestRecords(): Record<string, TrackBestRecord> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, TrackBestRecord>;
  } catch {
    return {};
  }
}

export function saveBestRecord(trackId: string, record: TrackBestRecord): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const all = loadBestRecords();
    all[trackId] = record;
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings<T>(defaults: T): T {
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return defaults;
  }
}

export function saveSettings<T>(settings: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}
