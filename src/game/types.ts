export type GamePhase =
  | 'startup'
  | 'title'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'replay'
  | 'gameover';

export type GameMode = 'quick' | 'championship' | 'timetrial';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type WeatherTime = 'day' | 'sunset' | 'night' | 'rain';

export type CameraMode = 'chase' | 'tcam' | 'cockpit';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';

export type SurfaceType = 'asphalt' | 'curb' | 'gravel' | 'grass' | 'pit';

export interface TeamLivery {
  id: string;
  name: string;
  shortName: string;
  driverName: string;
  driverCode: string;
  number: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  wingColor: string;
  helmetColor: string;
  visorColor: string;
  wheelRimColor: string;
  basePace: number; // 0.94..1.02 relative AI pace
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackConfig {
  id: string;
  name: string;
  country: string;
  lengthLabel: string;
  laps: number;
  width: number;
  pitStart: number; // normalized t [0..1]
  pitEnd: number;
  pitSide: -1 | 1; // left (-1) or right (+1) of track normal
  groundColor: string;
  secondaryGroundColor: string;
  curbColorA: string;
  curbColorB: string;
  accentColor: string;
  controlPoints: Array<{ x: number; y: number; z: number }>;
  cornerNames: Array<{ t: number; name: string }>;
  grandstandAngles: Array<{ t: number; side: -1 | 1; length: number }>;
  treeDensity: number;
  description: string;
}

export interface TrackSample {
  t: number; // 0..1
  distance: number; // meters from start
  pos: Vec3;
  tangent: Vec3;
  normal: Vec3; // pointing right (+1 side)
  curvature: number; // signed rad/m (+ right turn, - left turn)
  width: number;
  elevation: number;
}

export interface TrackData {
  config: TrackConfig;
  samples: TrackSample[];
  totalLength: number;
}

export interface TrackProjection {
  sampleIndex: number;
  t: number;
  distance: number;
  lateralOffset: number; // signed distance from centerline (+ right)
  pos: Vec3;
  tangent: Vec3;
  normal: Vec3;
  curvature: number;
  surface: SurfaceType;
}

export interface CarDamage {
  frontWing: number; // 0 (pristine) .. 1 (broken)
  rearWing: number;
  chassis: number;
  total: number; // 0..1
}

export interface CarPhysicsState {
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 = +Z, + = turning left (CCW in XZ right-handed)
  vx: number;
  vz: number;
  speed: number; // m/s signed forward speed
  lateralSpeed: number;
  angularVel: number;
  steerAngle: number; // front wheel angle rad
  gear: number; // -1 = R, 0 = N, 1..8
  rpm: number; // 4000..15000
  throttle: number; // 0..1
  brake: number; // 0..1
  drifting: boolean;
  boosting: boolean;
  ers: number; // 0..100
  tyreWear: number; // 0 (fresh) .. 1 (worn)
  tyreTemp: number; // 70..130 C
  weightTransfer: number; // -1 (braking dive) .. +1 (accel squat)
  rollAngle: number; // body roll rad
  pitchAngle: number; // body pitch rad
  slipAngle: number; // rad (absolute)
  signedSlipDeg: number; // signed slip angle in degrees (+ tail out left, - tail out right)
  slipstream: number; // 0..1 drafting strength
  surface: SurfaceType;
  inPitLane: boolean;
  pitStopping: boolean;
  pitTimer: number;
  damage: CarDamage;
  offTrackTimer: number;
  penaltySeconds: number;
  wheelSpin: number;
  trackDistance: number;
  lateralOffset: number;
  lap: number; // 1-indexed during race
  maxTInLap: number;
  passedHalfLap: boolean;
  lapStartTime: number;
  currentLapTime: number;
  bestLapTime: number | null;
  lastLapTime: number | null;
  totalRaceTime: number;
  finished: boolean;
  finishTime: number | null;
  sectorTimes: [number | null, number | null, number | null];
  currentSector: number; // 0, 1, 2
  overtakeCooldown: number;
  crashCooldown: number;
  wrongWay: boolean;
}

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  drift: boolean;
  boost: boolean;
  pitRequest: boolean;
}

export interface AIState {
  targetOffset: number;
  baseOffset: number;
  aggression: number; // 0.3..1
  skill: number; // 0.8..1.05
  mistakeTimer: number;
  mistakeIntensity: number;
  defendTimer: number;
  overtakeTimer: number;
  pitLap: number;
  hasPitted: boolean;
}

export interface GhostFrame {
  time: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  steer: number;
}

export interface GameSettings {
  graphics: GraphicsQuality;
  volume: number; // 0..1
  commentary: boolean;
  sensitivity: number; // 0.5..1.6
  tiltSteering: boolean;
  vibration: boolean;
  showFps: boolean;
  autoShift: boolean;
}

export interface TrackBestRecord {
  bestLapMs: number | null;
  bestRaceMs: number | null;
  ghost: GhostFrame[];
  teamId: string;
}

export interface StandingEntry {
  teamId: string;
  teamName: string;
  driverName: string;
  driverCode: string;
  number: number;
  color: string;
  isPlayer: boolean;
  position: number;
  lap: number;
  gapSeconds: number;
  bestLapMs: number | null;
  finishTimeMs: number | null;
  penaltySeconds: number;
  pitStops: number;
  points: number;
}

export interface ChampionshipState {
  active: boolean;
  roundIndex: number; // 0..2
  totalRounds: number;
  pointsByTeam: Record<string, number>;
  completedTrackIds: string[];
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  trackId: string;
  trackName: string;
  weather: WeatherTime;
  difficulty: Difficulty;
  camera: CameraMode;
  countdownValue: number; // 5..0 (0 = GO)
  speedKmh: number;
  gear: number;
  rpm: number;
  ers: number;
  tyreWear: number;
  tyreTemp: number;
  damage: CarDamage;
  slipstream: number;
  boosting: boolean;
  drifting: boolean;
  driftAngleDeg: number;
  inPitLane: boolean;
  pitStopping: boolean;
  pitProgress: number;
  wrongWay: boolean;
  surface: SurfaceType;
  position: number;
  totalCars: number;
  lap: number;
  totalLaps: number;
  currentLapMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  penaltySeconds: number;
  fps: number;
  qualityTier: 'low' | 'medium' | 'high';
  muted: boolean;
  bannerText: string;
  bannerTone: 'info' | 'warning' | 'accent' | 'positive';
  minimapCars: Array<{
    id: string;
    nx: number;
    ny: number;
    heading: number;
    color: string;
    isPlayer: boolean;
    isGhost?: boolean;
  }>;
  standings: StandingEntry[];
  championship: ChampionshipState;
  replayAvailable: boolean;
  replayTime: number;
  replayDuration: number;
}
