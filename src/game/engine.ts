import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RacingAudio } from './audio';
import { buildFormulaCar, type CarRig } from './carBuilder';
import { CHAMPIONSHIP_POINTS, getTeamById, getTrackById, TEAMS, TRACKS } from './data';
import {
  computeSlipstreamFactor,
  createInitialCarState,
  resetCarToTrack,
  resolveCarToCarCollision,
  stepCarPhysics,
} from './physics';
import {
  awardChampionshipPoints,
  computeAIInput,
  computeStandings,
  createAIState,
  createInitialChampionship,
  getDifficultyMultiplier,
  interpolateGhostFrame,
  loadBestRecords,
  saveBestRecord,
} from './raceLogic';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import { buildTrackScene, type TrackSceneObjects } from './trackBuilder';
import { buildTrackData, getTrackBounds, sampleAtDistance } from './trackData';
import type {
  AIState,
  CameraMode,
  CarPhysicsState,
  ChampionshipState,
  Difficulty,
  GameMode,
  GamePhase,
  GameSettings,
  GhostFrame,
  HudSnapshot,
  InputState,
  StandingEntry,
  TeamLivery,
  TrackData,
  WeatherTime,
} from './types';

interface CarEntity {
  id: string;
  team: TeamLivery;
  isPlayer: boolean;
  physics: CarPhysicsState;
  rig: CarRig;
  ai: AIState | null;
  pitStops: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'smoke' | 'spark' | 'spray';
}

interface ReplayFrame {
  time: number;
  cars: Array<{
    x: number;
    y: number;
    z: number;
    heading: number;
    steer: number;
    roll: number;
    pitch: number;
    wheelSpin: number;
  }>;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseChange?: (phase: GamePhase) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ApexRaceEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private audio = new RacingAudio();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private envTex: THREE.Texture | null = null;

  private textures: ProceduralTexturePack | null = null;
  private trackData: TrackData;
  private trackObjects: TrackSceneObjects | null = null;
  private cars: CarEntity[] = [];
  private ghostRig: CarRig | null = null;
  private ghostPlaybackFrames: GhostFrame[] = [];
  private ghostRecordFrames: GhostFrame[] = [];
  private ghostRecordTimer = 0;

  private rainPoints: THREE.Points | null = null;
  private rainPositions: Float32Array | null = null;

  // Pooled particle systems
  private smokePool: Particle[] = [];
  private sparkPool: Particle[] = [];
  private smokePoints: THREE.Points;
  private smokePosArr: Float32Array;
  private sparkPoints: THREE.Points;
  private sparkPosArr: Float32Array;

  // Persistent skid marks ring buffer
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private readonly maxSkids = 600;

  // Replay ring buffer (last ~4.5s)
  private replayBuffer: ReplayFrame[] = [];
  private replaySampleTimer = 0;
  private replayCursor = 0;
  private replayActive = false;
  private replayCooldown = 0;

  // Game configuration
  private phase: GamePhase = 'startup';
  private mode: GameMode = 'quick';
  private trackId: string = TRACKS[0].id;
  private playerTeamId: string = TEAMS[0].id;
  private weather: WeatherTime = 'day';
  private difficulty: Difficulty = 'normal';
  private cameraMode: CameraMode = 'chase';
  private settings: GameSettings;
  private championship: ChampionshipState = createInitialChampionship(TRACKS.length);
  private qualityTier: 'low' | 'medium' | 'high' = 'high';
  private muted = false;

  // Race state
  private countdownTimer = 0;
  private lastCountdownBeep = 6;
  private raceElapsed = 0;
  private crowdExcite = 0;
  private cameraTrauma = 0;
  private cameraSnapPending = true;
  private bannerText = '';
  private bannerTone: 'info' | 'warning' | 'accent' | 'positive' = 'info';
  private bannerTimer = 0;
  private finalLapSpoken = false;
  private lastPlayerPos = 1;
  private bestLapThisRace: number | null = null;

  // Input state
  private keys = new Set<string>();
  private touchInput: Partial<InputState> = {};
  private tiltSteer = 0;

  // Loop & perf tracking
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private totalTime = 0;
  private hudThrottleTimer = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private autoQualityTimer = 0;
  private resizeObserver: ResizeObserver | null = null;

  // Pre-allocated scratch math helpers (Zero GC in tick)
  private readonly _vec3A = new THREE.Vector3();
  private readonly _vec3B = new THREE.Vector3();
  private readonly _vec3C = new THREE.Vector3();
  private readonly _camPos = new THREE.Vector3();
  private readonly _camTarget = new THREE.Vector3();
  private readonly _dummy = new THREE.Object3D();

  private trackBounds = { minX: -200, maxX: 200, minZ: -200, maxZ: 200, centerX: 0, centerZ: 0, span: 400 };

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.settings = { ...initialSettings };
    this.isSoftwareGl = detectSoftwareGl();
    this.qualityTier = this.isSoftwareGl
      ? 'low'
      : initialSettings.graphics === 'auto'
        ? 'high'
        : initialSettings.graphics;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.qualityTier !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'race-canvas');
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x9bc4e8, 0.00145);

    this.camera = new THREE.PerspectiveCamera(
      62,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      1900
    );

    // Studio environment reflection (gives metallic livery & visors real reflections)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pmrem.dispose();

    // 3-point warm/cool outdoor rig
    this.hemiLight = new THREE.HemisphereLight(0xbbe1ff, 0x3b4e38, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4dd, 2.2);
    this.keyLight.position.set(110, 140, 80);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 20;
    this.keyLight.shadow.camera.far = 360;
    this.keyLight.shadow.camera.left = -85;
    this.keyLight.shadow.camera.right = 85;
    this.keyLight.shadow.camera.top = 85;
    this.keyLight.shadow.camera.bottom = -85;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x88baff, 0.75);
    this.rimLight.position.set(-90, 60, -110);
    this.scene.add(this.rimLight);

    // Build initial pooled particle buffers
    const maxSmoke = 180;
    for (let i = 0; i < maxSmoke; i++) {
      this.smokePool.push({ active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1, kind: 'smoke' });
    }
    this.smokePosArr = new Float32Array(maxSmoke * 3);
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePosArr, 3));
    const smokeMat = new THREE.PointsMaterial({
      color: 0xeef2f6,
      size: 2.35,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.smokePoints = new THREE.Points(smokeGeo, smokeMat);
    this.smokePoints.frustumCulled = false;
    this.scene.add(this.smokePoints);

    const maxSparks = 90;
    for (let i = 0; i < maxSparks; i++) {
      this.sparkPool.push({ active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, size: 0.4, kind: 'spark' });
    }
    this.sparkPosArr = new Float32Array(maxSparks * 3);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPosArr, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0xffc845,
      size: 0.65,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    // Persistent skid mark instanced buffer
    const skidGeo = new THREE.PlaneGeometry(0.48, 1.55);
    skidGeo.rotateX(-Math.PI * 0.5);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x090a0d,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.maxSkids);
    this.skidMesh.frustumCulled = false;
    this._dummy.position.set(0, -999, 0);
    this._dummy.updateMatrix();
    for (let i = 0; i < this.maxSkids; i++) {
      this.skidMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    this.trackData = buildTrackData(getTrackById(this.trackId));
    this.rebuildWorld();
    this.applyWeatherLighting();
    this.setupAudioSettings();
    this.attachEvents();
    this.handleResize();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.tick();
  }

  private setupAudioSettings(): void {
    this.audio.setVolume(this.settings.volume);
    this.audio.setCommentaryEnabled(this.settings.commentary);
  }

  private attachEvents(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('deviceorientation', this.onDeviceOrientation);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.audio.unlock();

    if (e.repeat) {
      this.keys.add(code);
      return;
    }

    this.keys.add(code);

    if (code === 'KeyC') {
      this.cycleCamera();
    } else if (code === 'KeyP' || code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'countdown') {
        this.setPhase('paused');
      } else if (this.phase === 'paused') {
        this.setPhase('playing');
      } else if (this.phase === 'replay') {
        this.exitReplay();
      }
    } else if (code === 'KeyR' && (this.phase === 'playing' || this.phase === 'paused')) {
      this.resetPlayerCar();
    } else if (code === 'KeyM') {
      this.toggleMute();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keys.clear();
    }
  };

  private onDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.settings.tiltSteering) {
      this.tiltSteer = 0;
      return;
    }
    // Landscape beta/gamma depending on screen orientation
    const angle = typeof screen.orientation?.angle === 'number' ? screen.orientation.angle : 0;
    const raw = angle === 90 ? (e.beta ?? 0) : angle === 270 ? -(e.beta ?? 0) : (e.gamma ?? 0);
    const normalized = Math.max(-1, Math.min(1, raw / 24));
    this.tiltSteer = Math.abs(normalized) < 0.06 ? 0 : normalized;
  };

  private clearSkidsAndParticles(): void {
    this._dummy.position.set(0, -999, 0);
    this._dummy.updateMatrix();
    for (let i = 0; i < this.maxSkids; i++) {
      this.skidMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = 0;

    for (const p of this.smokePool) {
      p.active = false;
      p.y = -999;
    }
    for (const p of this.sparkPool) {
      p.active = false;
      p.y = -999;
    }
    this.replayBuffer = [];
    this.replayCursor = 0;
  }

  private rebuildWorld(): void {
    // Cleanup old track
    if (this.trackObjects) {
      this.scene.remove(this.trackObjects.group);
      this.trackObjects.dispose();
      this.trackObjects = null;
    }
    if (this.textures) {
      this.textures.dispose();
      this.textures = null;
    }
    for (const c of this.cars) {
      this.scene.remove(c.rig.root);
      c.rig.dispose();
    }
    this.cars = [];
    if (this.ghostRig) {
      this.scene.remove(this.ghostRig.root);
      this.ghostRig.dispose();
      this.ghostRig = null;
    }

    const cfg = getTrackById(this.trackId);
    this.trackData = buildTrackData(cfg);
    this.trackBounds = getTrackBounds(this.trackData);
    this.textures = createProceduralTextures(
      this.renderer,
      cfg.curbColorA,
      cfg.curbColorB,
      cfg.groundColor,
      cfg.secondaryGroundColor
    );

    // Update particle sprites with textures
    (this.smokePoints.material as THREE.PointsMaterial).map = this.textures.smokeSprite;
    (this.smokePoints.material as THREE.PointsMaterial).needsUpdate = true;
    (this.sparkPoints.material as THREE.PointsMaterial).map = this.textures.sparkSprite;
    (this.sparkPoints.material as THREE.PointsMaterial).needsUpdate = true;

    this.trackObjects = buildTrackScene(this.trackData, this.textures, this.weather);
    this.scene.add(this.trackObjects.group);

    this.buildRainSystem();
    this.spawnGridCars();
    this.clearSkidsAndParticles();
  }

  private buildRainSystem(): void {
    if (this.rainPoints) {
      this.scene.remove(this.rainPoints);
      this.rainPoints.geometry.dispose();
      (this.rainPoints.material as THREE.Material).dispose();
      this.rainPoints = null;
      this.rainPositions = null;
    }
    if (this.weather !== 'rain') return;

    const count = this.qualityTier === 'low' ? 350 : 900;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 95;
      arr[i * 3 + 1] = Math.random() * 34;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 95;
    }
    this.rainPositions = arr;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcbe4ff,
      size: 0.34,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
  }

  private spawnGridCars(): void {
    if (!this.textures) return;
    const playerTeam = getTeamById(this.playerTeamId);
    const orderedTeams: TeamLivery[] =
      this.mode === 'timetrial'
        ? [playerTeam]
        : [...TEAMS.filter((t) => t.id !== playerTeam.id), playerTeam];

    const totalCars = orderedTeams.length;
    orderedTeams.forEach((team, idx) => {
      const isPlayer = team.id === playerTeam.id;
      const physics = createInitialCarState(this.trackData, idx, totalCars);
      const rig = buildFormulaCar(team, this.textures!, false);
      rig.root.position.set(physics.x, physics.y, physics.z);
      rig.root.rotation.y = physics.heading;
      this.scene.add(rig.root);

      this.cars.push({
        id: team.id,
        team,
        isPlayer,
        physics,
        rig,
        ai: isPlayer ? null : createAIState(idx, this.difficulty),
        pitStops: 0,
      });
    });

    // Ghost car for Time Trial
    if (this.mode === 'timetrial') {
      const records = loadBestRecords();
      const rec = records[this.trackId];
      this.ghostPlaybackFrames = rec?.ghost ?? [];
      if (this.ghostPlaybackFrames.length > 1) {
        this.ghostRig = buildFormulaCar(playerTeam, this.textures, true);
        this.scene.add(this.ghostRig.root);
      }
    } else {
      this.ghostPlaybackFrames = [];
    }

    this.ghostRecordFrames = [];
    this.ghostRecordTimer = 0;
    this.bestLapThisRace = null;
    this.finalLapSpoken = false;
    this.lastPlayerPos = totalCars;
  }

  private applyWeatherLighting(): void {
    switch (this.weather) {
      case 'day':
        this.scene.background = new THREE.Color(0x88bbee);
        this.scene.fog = new THREE.FogExp2(0x9bc4e8, 0.00145);
        this.hemiLight.color.setHex(0xcbe8ff);
        this.hemiLight.groundColor.setHex(0x3f543b);
        this.hemiLight.intensity = 0.92;
        this.keyLight.color.setHex(0xfff4dd);
        this.keyLight.intensity = 2.35;
        this.keyLight.position.set(110, 150, 85);
        this.rimLight.color.setHex(0x8fc0ff);
        this.rimLight.intensity = 0.75;
        this.renderer.toneMappingExposure = 1.08;
        break;
      case 'sunset':
        this.scene.background = new THREE.Color(0x3d243b);
        this.scene.fog = new THREE.FogExp2(0xc46b4c, 0.0018);
        this.hemiLight.color.setHex(0xffb48a);
        this.hemiLight.groundColor.setHex(0x2d2438);
        this.hemiLight.intensity = 0.78;
        this.keyLight.color.setHex(0xff8e47);
        this.keyLight.intensity = 2.65;
        this.keyLight.position.set(-145, 58, 70);
        this.rimLight.color.setHex(0x7c8cf8);
        this.rimLight.intensity = 0.95;
        this.renderer.toneMappingExposure = 1.02;
        break;
      case 'night':
        this.scene.background = new THREE.Color(0x060a14);
        this.scene.fog = new THREE.FogExp2(0x0a1020, 0.0022);
        this.hemiLight.color.setHex(0x3d5b8c);
        this.hemiLight.groundColor.setHex(0x101420);
        this.hemiLight.intensity = 0.75;
        this.keyLight.color.setHex(0xd9e8ff);
        this.keyLight.intensity = 1.45;
        this.keyLight.position.set(60, 120, -60);
        this.rimLight.color.setHex(0xffd088);
        this.rimLight.intensity = 0.95;
        this.renderer.toneMappingExposure = 1.15;
        break;
      case 'rain':
        this.scene.background = new THREE.Color(0x3d4b5e);
        this.scene.fog = new THREE.FogExp2(0x4b5b70, 0.0031);
        this.hemiLight.color.setHex(0x9fb3cc);
        this.hemiLight.groundColor.setHex(0x242d38);
        this.hemiLight.intensity = 0.95;
        this.keyLight.color.setHex(0xd5e3f5);
        this.keyLight.intensity = 1.35;
        this.keyLight.position.set(80, 110, 60);
        this.rimLight.color.setHex(0x9ec5fe);
        this.rimLight.intensity = 0.75;
        this.renderer.toneMappingExposure = 1.02;
        break;
    }
    this.buildRainSystem();
  }

  // --- Public API for React UI ---
  public setConfig(opts: {
    mode?: GameMode;
    trackId?: string;
    teamId?: string;
    weather?: WeatherTime;
    difficulty?: Difficulty;
  }): void {
    let needRebuild = false;
    if (opts.mode && opts.mode !== this.mode) {
      this.mode = opts.mode;
      needRebuild = true;
    }
    if (opts.trackId && opts.trackId !== this.trackId) {
      this.trackId = opts.trackId;
      needRebuild = true;
    }
    if (opts.teamId && opts.teamId !== this.playerTeamId) {
      this.playerTeamId = opts.teamId;
      needRebuild = true;
    }
    if (opts.difficulty && opts.difficulty !== this.difficulty) {
      this.difficulty = opts.difficulty;
      needRebuild = true;
    }
    if (opts.weather && opts.weather !== this.weather) {
      this.weather = opts.weather;
      this.applyWeatherLighting();
    }
    if (needRebuild) {
      this.rebuildWorld();
      this.applyWeatherLighting();
    }
    this.pushHudSnapshot();
  }

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next };
    this.audio.setVolume(next.volume);
    this.audio.setCommentaryEnabled(next.commentary);
    if (!this.isSoftwareGl && next.graphics !== 'auto') {
      this.qualityTier = next.graphics;
      this.applyQualityTier();
    }
    this.pushHudSnapshot();
  }

  private applyQualityTier(): void {
    if (this.isSoftwareGl) return;
    if (this.qualityTier === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
    } else if (this.qualityTier === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
      this.renderer.shadowMap.enabled = true;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
    }
    this.buildRainSystem();
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    document.body.dataset.state =
      next === 'startup' || next === 'title'
        ? 'title'
        : next === 'countdown' || next === 'playing' || next === 'replay'
          ? 'playing'
          : next === 'paused'
            ? 'paused'
            : 'gameover';
    if (next === 'paused' || next === 'title' || next === 'gameover') {
      this.keys.clear();
      this.audio.updateEngine(4800, 1, 0, 0, 0, false, false);
    }
    this.callbacks.onPhaseChange?.(next);
    this.pushHudSnapshot();
  }

  public triggerStartupSound(): void {
    this.audio.playStartupRev();
  }

  public startRace(skipCountdown = false): void {
    if (!skipCountdown) {
      this.audio.unlock();
    }
    this.keys.clear();

    if (this.mode === 'championship' && !this.championship.active) {
      this.championship = createInitialChampionship(TRACKS.length);
      this.championship.active = true;
      this.trackId = TRACKS[0].id;
    }

    this.rebuildWorld();
    this.applyWeatherLighting();
    this.raceElapsed = 0;
    this.countdownTimer = skipCountdown ? 0 : 4.2;
    this.lastCountdownBeep = 6;
    this.bannerText = skipCountdown ? 'GO!' : 'LIGHTS OUT SOON';
    this.bannerTone = 'accent';
    this.bannerTimer = 1.6;
    this.replayActive = false;
    this.cameraSnapPending = true;

    this.setPhase(skipCountdown ? 'playing' : 'countdown');
    if (!skipCountdown) {
      this.audio.speak('Engines ready. Five lights countdown.', true);
    }
  }

  public nextChampionshipRace(): void {
    if (this.championship.roundIndex < TRACKS.length) {
      this.trackId = TRACKS[this.championship.roundIndex].id;
      this.startRace(false);
    } else {
      this.championship = createInitialChampionship(TRACKS.length);
      this.setPhase('title');
    }
  }

  public returnToMenu(): void {
    this.championship.active = false;
    this.replayActive = false;
    this.rebuildWorld();
    this.applyWeatherLighting();
    this.setPhase('title');
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'tcam', 'cockpit'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.showBanner(`CAMERA: ${this.cameraMode.toUpperCase()}`, 'info', 1.2);
    this.pushHudSnapshot();
  }

  public toggleMute(): void {
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    this.pushHudSnapshot();
  }

  public resetPlayerCar(): void {
    const player = this.cars.find((c) => c.isPlayer);
    if (!player) return;
    resetCarToTrack(player.physics, this.trackData);
    this.showBanner('CAR RESET TO TRACK', 'info', 1.4);
    this.setPhase('playing');
  }

  public startReplay(): void {
    if (this.replayBuffer.length < 10) return;
    this.replayActive = true;
    this.replayCursor = 0;
    this.showBanner('CRASH REPLAY · SLOW MOTION', 'accent', 2.4);
    this.setPhase('replay');
  }

  public exitReplay(): void {
    this.replayActive = false;
    this.setPhase('playing');
  }

  public setTouchInput(partial: Partial<InputState>): void {
    this.touchInput = { ...this.touchInput, ...partial };
    if (partial.throttle || partial.brake || partial.steer) {
      this.audio.unlock();
    }
  }

  private showBanner(text: string, tone: 'info' | 'warning' | 'accent' | 'positive', duration = 2.0): void {
    this.bannerText = text;
    this.bannerTone = tone;
    this.bannerTimer = duration;
  }

  private vibrate(ms: number): void {
    if (this.settings.vibration && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore unsupported vibration
      }
    }
  }

  private spawnSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const p = this.smokePool.find((s) => !s.active);
    if (!p) return;
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = 0;
    p.maxLife = 0.55 + Math.random() * 0.35;
  }

  private spawnSparkBurst(x: number, y: number, z: number, count: number): void {
    let spawned = 0;
    for (const p of this.sparkPool) {
      if (p.active) continue;
      p.active = true;
      p.x = x; p.y = y; p.z = z;
      p.vx = (Math.random() - 0.5) * 14;
      p.vy = 2.5 + Math.random() * 7;
      p.vz = (Math.random() - 0.5) * 14;
      p.life = 0;
      p.maxLife = 0.25 + Math.random() * 0.22;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private stampSkidMark(x: number, y: number, z: number, heading: number): void {
    this._dummy.position.set(x, y + 0.042, z);
    this._dummy.rotation.set(0, heading, 0);
    this._dummy.scale.set(1, 1, 1);
    this._dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, this._dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = (this.skidCursor + 1) % this.maxSkids;
  }

  private readPlayerInput(): InputState {
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const drift = this.keys.has('Space') || Boolean(this.touchInput.drift);
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Boolean(this.touchInput.boost);

    const keySteer = (right ? 1 : 0) - (left ? 1 : 0);
    const steer =
      this.touchInput.steer !== undefined && Math.abs(this.touchInput.steer) > 0.01
        ? this.touchInput.steer
        : keySteer !== 0
          ? keySteer
          : this.tiltSteer;

    const throttle = this.touchInput.throttle !== undefined && this.touchInput.throttle > 0 ? this.touchInput.throttle : up ? 1 : 0;
    const brake = this.touchInput.brake !== undefined && this.touchInput.brake > 0 ? this.touchInput.brake : down ? 1 : 0;

    return { throttle, brake, steer, drift, boost, pitRequest: false };
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.totalTime += dt;

    // FPS tracking & auto-quality scaling on weak mobile GPUs
    if (rawDt > 0.001) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 24) this.fpsSamples.shift();
      this.currentFps = Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
    }
    if (!this.isSoftwareGl && this.settings.graphics === 'auto' && this.phase === 'playing') {
      this.autoQualityTimer += dt;
      if (this.autoQualityTimer > 4.0) {
        this.autoQualityTimer = 0;
        if (this.currentFps < 34 && this.qualityTier === 'high') {
          this.qualityTier = 'medium';
          this.applyQualityTier();
        } else if (this.currentFps < 26 && this.qualityTier === 'medium') {
          this.qualityTier = 'low';
          this.applyQualityTier();
        }
      }
    }

    // Banner timer & crowd excitement decay
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = '';
    }
    this.crowdExcite = Math.max(0, this.crowdExcite - dt * 0.45);
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
    this.replayCooldown = Math.max(0, this.replayCooldown - dt);

    // Phase-specific simulation
    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const redCount = Math.min(5, Math.max(0, Math.ceil((4.2 - this.countdownTimer) / 0.7)));
      if (redCount !== this.lastCountdownBeep && redCount >= 1 && redCount <= 5) {
        this.lastCountdownBeep = redCount;
        this.audio.playCountdownBeep(false);
        this.trackObjects?.setGantryLights(redCount, false);
      }
      if (this.countdownTimer <= 0) {
        this.trackObjects?.setGantryLights(0, true);
        this.audio.playCountdownBeep(true);
        this.audio.speak('Lights out and away we go!', true);
        this.showBanner('GO! GO! GO!', 'positive', 1.6);
        this.setPhase('playing');
      }
    } else if (this.phase === 'playing') {
      this.stepRaceSimulation(dt);
    } else if (this.phase === 'replay') {
      this.stepReplay(dt);
    }

    // Update animated scenery & rain
    this.trackObjects?.updateAnimations(this.totalTime, this.weather, this.crowdExcite);
    this.updateParticlesAndRain(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    // Throttle React HUD updates to ~12 Hz to keep frame times crisp
    this.hudThrottleTimer += dt;
    if (this.hudThrottleTimer >= 0.085) {
      this.hudThrottleTimer = 0;
      this.pushHudSnapshot();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepRaceSimulation(dt: number): void {
    this.raceElapsed += dt;
    const allPhysics = this.cars.map((c) => c.physics);
    const diffMult = getDifficultyMultiplier(this.difficulty);
    const totalLaps = this.mode === 'timetrial' ? 5 : this.trackData.config.laps;

    for (const entity of this.cars) {
      const car = entity.physics;
      car.slipstream = computeSlipstreamFactor(car, allPhysics);

      const input = entity.isPlayer
        ? this.readPlayerInput()
        : computeAIInput(entity.ai!, car, allPhysics, this.trackData, this.difficulty, dt);

      const pace = entity.isPlayer ? 1.0 : diffMult * (entity.team.basePace * 0.99) * (entity.ai?.skill ?? 1);
      const res = stepCarPhysics(
        car,
        input,
        this.trackData,
        this.weather,
        dt,
        entity.isPlayer ? this.settings.sensitivity : 1.0,
        pace,
        undefined,
        true,
        totalLaps
      );

      if (res.completedPitStop) {
        entity.pitStops += 1;
        if (entity.isPlayer) {
          this.audio.playPitComplete();
          this.audio.speak('Pit stop complete! Fresh tyres and repairs done.', true);
          this.showBanner('PIT STOP COMPLETE', 'positive', 2.2);
        }
      }

      if (entity.isPlayer) {
        if (res.hitBarrier && res.barrierImpactSpeed > 5.0) {
          const heavy = res.barrierImpactSpeed > 15;
          this.cameraTrauma = Math.min(1, this.cameraTrauma + (heavy ? 0.85 : 0.38));
          this.audio.playCrash(Math.min(1, res.barrierImpactSpeed / 22));
          this.spawnSparkBurst(car.x, car.y + 0.45, car.z, heavy ? 22 : 10);
          this.vibrate(heavy ? 180 : 60);
          if (heavy) {
            this.crowdExcite = 1.0;
            this.audio.playCrowdCheer(1.6);
            this.audio.speak('Heavy impact into the barriers!', true);
            this.showBanner('BARRIER IMPACT', 'warning', 2.0);
          }
        }
        if (res.penaltyAdded) {
          this.audio.speak('Track limits penalty! Plus two seconds.', true);
          this.showBanner('TRACK LIMITS +2.0s PENALTY', 'warning', 2.4);
        }
        if (res.enteredPit) {
          this.showBanner('PIT LANE · SPEED LIMIT 80 KM/H', 'info', 2.0);
        }
        if (res.lapCompleted) {
          if (car.lastLapTime !== null && (this.bestLapThisRace === null || car.lastLapTime < this.bestLapThisRace)) {
            this.bestLapThisRace = car.lastLapTime;
            this.showBanner('NEW FASTEST LAP!', 'accent', 2.4);
          }
          // Save best time & ghost frame record for Time Trial or Quick Race
          const records = loadBestRecords();
          const prev = records[this.trackId];
          const lapMs = car.lastLapTime !== null ? Math.round(car.lastLapTime * 1000) : null;
          if (lapMs !== null && (!prev?.bestLapMs || lapMs < prev.bestLapMs)) {
            saveBestRecord(this.trackId, {
              bestLapMs: lapMs,
              bestRaceMs: prev?.bestRaceMs ?? null,
              ghost: this.ghostRecordFrames.length > 5 ? this.ghostRecordFrames : (prev?.ghost ?? []),
              teamId: this.playerTeamId,
            });
            this.ghostPlaybackFrames = this.ghostRecordFrames.slice();
          }
          this.ghostRecordFrames = [];
          this.ghostRecordTimer = 0;

          if (car.lap === totalLaps && !this.finalLapSpoken) {
            this.finalLapSpoken = true;
            this.audio.speak('Final lap! Push to the finish!', true);
            this.showBanner('FINAL LAP', 'accent', 2.5);
          }
        }
        if (res.raceFinished) {
          this.finishRace();
        }
      }

      // Sync visual rig
      entity.rig.root.position.set(car.x, car.y, car.z);
      entity.rig.root.rotation.y = car.heading;
      entity.rig.updateVisuals(
        car.steerAngle,
        car.wheelSpin,
        car.rollAngle,
        car.pitchAngle,
        car.rpm,
        car.boosting,
        car.damage,
        this.totalTime,
        this.weather === 'night' || this.weather === 'rain',
        car.brake > 0.2 && car.speed > 10
      );

      // Tyre smoke, rain spray & twin drift skid marks scaled by slip angle
      const realDrift = car.drifting && car.speed > 10;
      if (realDrift || (car.surface === 'gravel' && car.speed > 8) || (this.weather === 'rain' && car.speed > 26)) {
        const rearX = car.x - Math.sin(car.heading) * 1.48;
        const rearZ = car.z - Math.cos(car.heading) * 1.48;
        const sideX = -Math.cos(car.heading) * 0.96;
        const sideZ = Math.sin(car.heading) * 0.96;
        const smokeProb = realDrift
          ? (this.qualityTier === 'low' ? 0.65 : 0.95)
          : (this.qualityTier === 'low' ? 0.3 : 0.65);
        if (Math.random() < smokeProb) {
          const driftLift = realDrift ? 1.5 + Math.min(1.8, car.slipAngle * 3.0) : 1.1;
          this.spawnSmoke(rearX + sideX, car.y + 0.3, rearZ + sideZ, -car.vx * 0.08 + (Math.random() - 0.5) * 1.4, driftLift, -car.vz * 0.08 + (Math.random() - 0.5) * 1.4);
          this.spawnSmoke(rearX - sideX, car.y + 0.3, rearZ - sideZ, -car.vx * 0.08 + (Math.random() - 0.5) * 1.4, driftLift, -car.vz * 0.08 + (Math.random() - 0.5) * 1.4);
        }
        if (realDrift && (car.surface === 'asphalt' || car.surface === 'curb')) {
          const skidHeading = Math.hypot(car.vx, car.vz) > 4 ? Math.atan2(car.vx, car.vz) : car.heading;
          this.stampSkidMark(rearX + sideX, car.y, rearZ + sideZ, skidHeading);
          this.stampSkidMark(rearX - sideX, car.y, rearZ - sideZ, skidHeading);
        }
      }
    }

    // Car-to-car collisions
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const col = resolveCarToCarCollision(this.cars[i].physics, this.cars[j].physics);
        if (col.collided && col.impactSpeed > 4.2) {
          this.spawnSparkBurst(col.midX, col.midY, col.midZ, 12);
          const involvesPlayer = this.cars[i].isPlayer || this.cars[j].isPlayer;
          if (involvesPlayer) {
            this.cameraTrauma = Math.min(1, this.cameraTrauma + Math.min(0.75, col.impactSpeed / 22));
            this.audio.playCrash(Math.min(1, col.impactSpeed / 20));
            this.vibrate(110);
            this.crowdExcite = Math.min(1, this.crowdExcite + 0.65);
          }
        }
      }
    }

    // Ghost recording & playback (Time Trial)
    const player = this.cars.find((c) => c.isPlayer);
    if (player) {
      this.ghostRecordTimer += dt;
      if (this.ghostRecordTimer >= 0.08) {
        this.ghostRecordTimer = 0;
        this.ghostRecordFrames.push({
          time: player.physics.currentLapTime,
          x: player.physics.x,
          y: player.physics.y,
          z: player.physics.z,
          heading: player.physics.heading,
          steer: player.physics.steerAngle,
        });
      }

      if (this.ghostRig && this.ghostPlaybackFrames.length > 1) {
        const gf = interpolateGhostFrame(this.ghostPlaybackFrames, player.physics.currentLapTime);
        if (gf) {
          this.ghostRig.root.position.set(gf.x, gf.y, gf.z);
          this.ghostRig.root.rotation.y = gf.heading;
          this.ghostRig.root.visible = true;
        }
      }

      // Live audio update
      this.audio.updateEngine(
        player.physics.rpm,
        player.physics.gear,
        player.physics.throttle,
        Math.abs(player.physics.speed) * 3.6,
        player.physics.drifting ? 0.85 : Math.min(1, player.physics.slipAngle * 2.2),
        !player.physics.pitStopping,
        player.physics.boosting
      );

      // Detect overtakes & cheer!
      const standings = this.getStandings();
      const playerStanding = standings.find((s) => s.isPlayer);
      if (playerStanding) {
        if (playerStanding.position < this.lastPlayerPos && this.raceElapsed > 5) {
          this.crowdExcite = Math.min(1, this.crowdExcite + 0.85);
          this.audio.playCrowdCheer(1.5);
          this.audio.speak(`Overtake! Up to P${playerStanding.position}!`);
          this.showBanner(`OVERTAKE · P${playerStanding.position}`, 'positive', 1.8);
        }
        this.lastPlayerPos = playerStanding.position;
      }
    }

    // Record replay ring buffer (~4.5s at 20Hz)
    this.replaySampleTimer += dt;
    if (this.replaySampleTimer >= 0.05) {
      this.replaySampleTimer = 0;
      this.replayBuffer.push({
        time: this.raceElapsed,
        cars: this.cars.map((c) => ({
          x: c.physics.x,
          y: c.physics.y,
          z: c.physics.z,
          heading: c.physics.heading,
          steer: c.physics.steerAngle,
          roll: c.physics.rollAngle,
          pitch: c.physics.pitchAngle,
          wheelSpin: c.physics.wheelSpin,
        })),
      });
      if (this.replayBuffer.length > 90) {
        this.replayBuffer.shift();
      }
    }
  }

  private stepReplay(dt: number): void {
    if (this.replayBuffer.length === 0) {
      this.exitReplay();
      return;
    }
    this.replayCursor += dt * 11; // ~0.55x slow motion
    const idx = Math.min(this.replayBuffer.length - 1, Math.floor(this.replayCursor));
    const frame = this.replayBuffer[idx];
    frame.cars.forEach((fc, ci) => {
      const entity = this.cars[ci];
      if (!entity) return;
      entity.rig.root.position.set(fc.x, fc.y, fc.z);
      entity.rig.root.rotation.y = fc.heading;
      entity.rig.updateVisuals(fc.steer, fc.wheelSpin, fc.roll, fc.pitch, 9000, false, entity.physics.damage, this.totalTime, false);
    });
    if (idx >= this.replayBuffer.length - 1) {
      this.exitReplay();
    }
  }

  private finishRace(): void {
    const standings = this.getStandings();
    const playerStanding = standings.find((s) => s.isPlayer);
    const pos = playerStanding?.position ?? 10;

    if (this.mode === 'championship') {
      this.championship = awardChampionshipPoints(this.championship, standings, this.trackId);
    }

    const records = loadBestRecords();
    const prev = records[this.trackId];
    const finishMs = playerStanding?.finishTimeMs ?? null;
    if (finishMs !== null && (!prev?.bestRaceMs || finishMs < prev.bestRaceMs)) {
      saveBestRecord(this.trackId, {
        bestLapMs: prev?.bestLapMs ?? playerStanding?.bestLapMs ?? null,
        bestRaceMs: finishMs,
        ghost: prev?.ghost ?? this.ghostRecordFrames,
        teamId: this.playerTeamId,
      });
    }

    this.crowdExcite = 1.0;
    this.audio.playCrowdCheer(2.6);
    if (pos === 1) {
      this.audio.speak('Checkered flag! Incredible victory! You win the Grand Prix!', true);
    } else if (pos <= 3) {
      this.audio.speak(`Checkered flag! Fantastic podium finish in P${pos}!`, true);
    } else {
      this.audio.speak(`Checkered flag! Race complete in P${pos}.`, true);
    }
    this.setPhase('gameover');
  }

  private updateParticlesAndRain(dt: number): void {
    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.active) {
        this.smokePosArr[i * 3 + 1] = -999;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.smokePosArr[i * 3 + 1] = -999;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this.smokePosArr[i * 3] = p.x;
      this.smokePosArr[i * 3 + 1] = p.y;
      this.smokePosArr[i * 3 + 2] = p.z;
    }
    this.smokePoints.geometry.attributes.position.needsUpdate = true;

    for (let i = 0; i < this.sparkPool.length; i++) {
      const p = this.sparkPool[i];
      if (!p.active) {
        this.sparkPosArr[i * 3 + 1] = -999;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.sparkPosArr[i * 3 + 1] = -999;
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this.sparkPosArr[i * 3] = p.x;
      this.sparkPosArr[i * 3 + 1] = p.y;
      this.sparkPosArr[i * 3 + 2] = p.z;
    }
    this.sparkPoints.geometry.attributes.position.needsUpdate = true;

    if (this.rainPoints && this.rainPositions) {
      const player = this.cars.find((c) => c.isPlayer);
      const cx = player ? player.physics.x : 0;
      const cy = player ? player.physics.y : 0;
      const cz = player ? player.physics.z : 0;
      this.rainPoints.position.set(cx, cy, cz);
      for (let i = 0; i < this.rainPositions.length; i += 3) {
        this.rainPositions[i + 1] -= 42 * dt;
        if (this.rainPositions[i + 1] < -2) {
          this.rainPositions[i + 1] = 32;
        }
      }
      this.rainPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    const player = this.cars.find((c) => c.isPlayer) ?? this.cars[0];
    if (!player) return;

    // Keep shadow camera tightly centered on player car
    this.keyLight.target.position.set(player.physics.x, player.physics.y, player.physics.z);
    if (this.weather === 'sunset') {
      this.keyLight.position.set(player.physics.x - 110, player.physics.y + 54, player.physics.z + 65);
    } else if (this.weather === 'night') {
      this.keyLight.position.set(player.physics.x + 48, player.physics.y + 95, player.physics.z - 42);
    } else {
      this.keyLight.position.set(player.physics.x + 85, player.physics.y + 115, player.physics.z + 60);
    }

    // Startup flyover & Garage live showcase: keep camera on trackside front-3/4 arc so pit wall never blocks hero car!
    if (this.phase === 'startup' || this.phase === 'title') {
      const car = player.physics;
      const fwdX = Math.sin(car.heading);
      const fwdZ = Math.cos(car.heading);
      const rightX = Math.cos(car.heading);
      const rightZ = -Math.sin(car.heading);
      const trackCenterSide = -this.trackData.config.pitSide; // stay toward track center away from pit wall

      const sway = Math.sin(this.totalTime * (this.phase === 'startup' ? 0.45 : 0.32));
      const radiusFwd = this.phase === 'startup' ? 6.8 : 5.4;
      const sideOffset = (trackCenterSide * (this.phase === 'startup' ? 3.2 : 2.6)) + sway * 1.1;

      this._vec3A.set(
        car.x + fwdX * radiusFwd + rightX * sideOffset,
        car.y + (this.phase === 'startup' ? 2.6 : 1.95),
        car.z + fwdZ * radiusFwd + rightZ * sideOffset
      );
      if (this.cameraSnapPending) {
        this.camera.position.copy(this._vec3A);
        this.cameraSnapPending = false;
      } else {
        this.camera.position.lerp(this._vec3A, 1 - Math.exp(-3.8 * dt));
      }
      this._camTarget.set(car.x, car.y + 0.25, car.z);
      this.camera.lookAt(this._camTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Crash replay dynamic side-panning camera
    if (this.phase === 'replay') {
      const angle = this.totalTime * 0.9;
      this._camPos.set(
        player.rig.root.position.x + Math.cos(angle) * 7.5,
        player.rig.root.position.y + 2.8,
        player.rig.root.position.z + Math.sin(angle) * 7.5
      );
      this.camera.position.lerp(this._camPos, 1 - Math.exp(-6 * dt));
      this.camera.lookAt(player.rig.root.position.x, player.rig.root.position.y + 0.5, player.rig.root.position.z);
      return;
    }

    const car = player.physics;
    const speedRatio = Math.min(1, Math.max(0, car.speed) / 92);
    const targetFov = this.cameraMode === 'cockpit'
      ? 68 + speedRatio * 10
      : this.cameraMode === 'tcam'
        ? 64 + speedRatio * 12 + (car.boosting ? 5 : 0)
        : 60 + speedRatio * 14 + (car.boosting ? 6 : 0);

    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();

    const shakeAmt = this.cameraTrauma * this.cameraTrauma * 0.55;
    const shakeX = (Math.random() - 0.5) * shakeAmt;
    const shakeY = (Math.random() - 0.5) * shakeAmt;

    const fwdX = Math.sin(car.heading);
    const fwdZ = Math.cos(car.heading);

    if (this.cameraMode === 'cockpit') {
      player.rig.cockpitAnchor.getWorldPosition(this._vec3A);
      this.camera.position.set(this._vec3A.x + shakeX * 0.4, this._vec3A.y + shakeY * 0.4, this._vec3A.z);
      this._vec3B.set(
        this._vec3A.x + fwdX * 18,
        this._vec3A.y - 0.85,
        this._vec3A.z + fwdZ * 18
      );
      this.camera.lookAt(this._vec3B);
    } else if (this.cameraMode === 'tcam') {
      player.rig.tcamAnchor.getWorldPosition(this._vec3A);
      this.camera.position.set(this._vec3A.x + shakeX * 0.5, this._vec3A.y + shakeY * 0.5, this._vec3A.z);
      this._vec3B.set(
        this._vec3A.x + fwdX * 22,
        this._vec3A.y - 1.15,
        this._vec3A.z + fwdZ * 22
      );
      this.camera.lookAt(this._vec3B);
    } else {
      // Heroic 3rd-person Formula chase cam with dynamic sideways velocity swing during real drifts
      const followDist = 6.75 + speedRatio * 1.25;
      const followHeight = 2.68 + speedRatio * 0.28;
      const velSpeed = Math.hypot(car.vx, car.vz);
      const driftBlend = car.drifting && velSpeed > 12 ? 0.42 : 0.0;
      const camHeading = driftBlend > 0
        ? car.heading + Math.atan2(car.vx * Math.cos(car.heading) - car.vz * Math.sin(car.heading), Math.max(4, velSpeed)) * driftBlend
        : car.heading;
      const camFwdX = Math.sin(camHeading);
      const camFwdZ = Math.cos(camHeading);

      this._vec3A.set(
        car.x - camFwdX * followDist + Math.cos(car.heading) * car.steerAngle * 0.75,
        car.y + followHeight,
        car.z - camFwdZ * followDist - Math.sin(car.heading) * car.steerAngle * 0.75
      );
      this._vec3C.set(car.x + fwdX * 11.5, car.y + 0.92, car.z + fwdZ * 11.5);

      if (this.cameraSnapPending) {
        this.camera.position.copy(this._vec3A);
        this._camTarget.copy(this._vec3C);
        this.cameraSnapPending = false;
      } else {
        const damp = 1 - Math.exp(-(car.drifting ? 6.5 : 9.5) * dt);
        this.camera.position.lerp(this._vec3A, damp);
        this._camTarget.lerp(this._vec3C, 1 - Math.exp(-12 * dt));
      }
      this.camera.position.x += shakeX;
      this.camera.position.y += shakeY;
      this.camera.lookAt(this._camTarget);
    }
  }

  public getStandings(): StandingEntry[] {
    return computeStandings(
      this.cars.map((c) => ({ team: c.team, car: c.physics, isPlayer: c.isPlayer, pitStops: c.pitStops })),
      this.trackData.totalLength,
      this.mode === 'championship' ? this.championship.pointsByTeam : undefined
    );
  }

  public getTrackMinimapPath(): Array<{ nx: number; ny: number }> {
    const b = this.trackBounds;
    const pad = 28;
    const span = Math.max(1, b.span + pad * 2);
    const offsetX = (span - (b.maxX - b.minX)) * 0.5 - b.minX;
    const offsetZ = (span - (b.maxZ - b.minZ)) * 0.5 - b.minZ;
    const pts: Array<{ nx: number; ny: number }> = [];
    const step = 4;
    for (let i = 0; i < this.trackData.samples.length; i += step) {
      const s = this.trackData.samples[i];
      pts.push({
        nx: (s.pos.x + offsetX) / span,
        ny: 1 - (s.pos.z + offsetZ) / span,
      });
    }
    return pts;
  }

  private pushHudSnapshot(): void {
    const player = this.cars.find((c) => c.isPlayer) ?? this.cars[0];
    if (!player) return;
    const car = player.physics;
    const standings = this.getStandings();
    const myRank = standings.find((s) => s.isPlayer)?.position ?? 1;

    const b = this.trackBounds;
    const pad = 28;
    const span = Math.max(1, b.span + pad * 2);
    const offsetX = (span - (b.maxX - b.minX)) * 0.5 - b.minX;
    const offsetZ = (span - (b.maxZ - b.minZ)) * 0.5 - b.minZ;

    const minimapCars: HudSnapshot['minimapCars'] = this.cars.map((c) => ({
      id: c.id,
      nx: (c.physics.x + offsetX) / span,
      ny: 1 - (c.physics.z + offsetZ) / span,
      heading: c.physics.heading,
      color: c.team.primaryColor,
      isPlayer: c.isPlayer,
    }));

    if (this.ghostRig && this.ghostRig.root.visible) {
      minimapCars.push({
        id: 'ghost',
        nx: (this.ghostRig.root.position.x + offsetX) / span,
        ny: 1 - (this.ghostRig.root.position.z + offsetZ) / span,
        heading: this.ghostRig.root.rotation.y,
        color: '#38bdf8',
        isPlayer: false,
        isGhost: true,
      });
    }

    const totalLaps = this.mode === 'timetrial' ? 5 : this.trackData.config.laps;
    const redCount = this.phase === 'countdown' ? Math.min(5, Math.max(0, Math.ceil((4.2 - this.countdownTimer) / 0.7))) : 0;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      trackId: this.trackId,
      trackName: this.trackData.config.name,
      weather: this.weather,
      difficulty: this.difficulty,
      camera: this.cameraMode,
      countdownValue: this.phase === 'countdown' ? redCount : 0,
      speedKmh: Math.round(Math.abs(car.speed) * 3.6),
      gear: car.gear,
      rpm: Math.round(car.rpm),
      ers: Math.round(car.ers),
      tyreWear: car.tyreWear,
      tyreTemp: Math.round(car.tyreTemp),
      damage: { ...car.damage },
      slipstream: car.slipstream,
      boosting: car.boosting,
      drifting: car.drifting,
      driftAngleDeg: car.signedSlipDeg,
      inPitLane: car.inPitLane,
      pitStopping: car.pitStopping,
      pitProgress: car.pitStopping ? Math.min(1, car.pitTimer / 2.6) : 0,
      wrongWay: car.wrongWay,
      surface: car.surface,
      position: myRank,
      totalCars: this.cars.length,
      lap: car.lap,
      totalLaps,
      currentLapMs: Math.round(car.currentLapTime * 1000),
      lastLapMs: car.lastLapTime !== null ? Math.round(car.lastLapTime * 1000) : null,
      bestLapMs: car.bestLapTime !== null ? Math.round(car.bestLapTime * 1000) : null,
      penaltySeconds: car.penaltySeconds,
      fps: this.currentFps,
      qualityTier: this.qualityTier,
      muted: this.muted,
      bannerText: this.bannerText,
      bannerTone: this.bannerTone,
      minimapCars,
      standings,
      championship: { ...this.championship },
      replayAvailable: this.replayBuffer.length >= 10,
      replayTime: this.replayCursor * 0.05,
      replayDuration: this.replayBuffer.length * 0.05,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('deviceorientation', this.onDeviceOrientation);
    this.resizeObserver?.disconnect();

    this.trackObjects?.dispose();
    this.textures?.dispose();
    this.cars.forEach((c) => c.rig.dispose());
    this.ghostRig?.dispose();
    this.envTex?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { CHAMPIONSHIP_POINTS };
