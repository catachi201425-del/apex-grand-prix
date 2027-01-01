import * as THREE from 'three';
import { getPitBoxPosition, getTrackBounds, isInPitWindow, sampleAtDistance } from './trackData';
import { createBrakingBoardTexture, type ProceduralTexturePack } from './textures';
import { TEAMS } from './data';
import type { TrackData, WeatherTime } from './types';

export interface TrackSceneObjects {
  group: THREE.Group;
  asphaltMat: THREE.MeshStandardMaterial;
  gantryLights: THREE.Mesh[];
  flagMeshes: THREE.Mesh[];
  crowdMesh: THREE.InstancedMesh | null;
  floodlightHeads: THREE.Mesh[];
  skyDome: THREE.Mesh;
  updateAnimations: (timeSec: number, weather: WeatherTime, exciteLevel: number) => void;
  setGantryLights: (redCount: number, isGo: boolean) => void;
  dispose: () => void;
}

function buildSkyTexture(weather: WeatherTime): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (weather === 'sunset') {
    grad.addColorStop(0.0, '#14112e');
    grad.addColorStop(0.32, '#4c2652');
    grad.addColorStop(0.55, '#b84a45');
    grad.addColorStop(0.76, '#f49342');
    grad.addColorStop(1.0, '#fbd38d');
  } else if (weather === 'night') {
    grad.addColorStop(0.0, '#03060f');
    grad.addColorStop(0.5, '#071024');
    grad.addColorStop(0.85, '#111c36');
    grad.addColorStop(1.0, '#1e2c4a');
  } else if (weather === 'rain') {
    grad.addColorStop(0.0, '#2a3545');
    grad.addColorStop(0.45, '#465468');
    grad.addColorStop(0.8, '#65758a');
    grad.addColorStop(1.0, '#7c8b9e');
  } else {
    grad.addColorStop(0.0, '#0f3d7a');
    grad.addColorStop(0.28, '#1e66bd');
    grad.addColorStop(0.46, '#4b95de');
    grad.addColorStop(0.56, '#8ac2f0');
    grad.addColorStop(0.68, '#d4e8f8');
    grad.addColorStop(1.0, '#a8c8b0');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Stars at night
  if (weather === 'night') {
    ctx.fillStyle = '#f8fafc';
    for (let i = 0; i < 180; i++) {
      const sx = (i * 97.3) % 512;
      const sy = (i * 53.7) % 145;
      const r = (i % 4 === 0) ? 1.5 : 0.8;
      ctx.globalAlpha = 0.35 + (i % 5) * 0.14;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Moon glow
    const moonGrad = ctx.createRadialGradient(340, 62, 4, 340, 62, 40);
    moonGrad.addColorStop(0, 'rgba(240,248,255,0.95)');
    moonGrad.addColorStop(0.3, 'rgba(200,220,255,0.35)');
    moonGrad.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(340, 62, 40, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sun disc & glow
  if (weather === 'day' || weather === 'sunset') {
    const sx = weather === 'sunset' ? 140 : 320;
    const sy = weather === 'sunset' ? 118 : 88;
    const sr = weather === 'sunset' ? 88 : 68;
    const sGrad = ctx.createRadialGradient(sx, sy, 5, sx, sy, sr);
    sGrad.addColorStop(0, weather === 'sunset' ? 'rgba(255,245,200,1)' : 'rgba(255,255,240,0.95)');
    sGrad.addColorStop(0.25, weather === 'sunset' ? 'rgba(255,165,65,0.6)' : 'rgba(255,245,200,0.35)');
    sGrad.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft wispy clouds
  if (weather !== 'night') {
    ctx.fillStyle = weather === 'sunset' ? 'rgba(255,195,155,0.22)' : weather === 'rain' ? 'rgba(55,65,80,0.45)' : 'rgba(255,255,255,0.34)';
    for (let i = 0; i < 28; i++) {
      const cx = (i * 47.5) % 512;
      const cy = 48 + ((i * 29) % 108);
      const cw = 55 + (i % 5) * 26;
      const ch = 10 + (i % 3) * 6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildRibbonGeometry(
  track: TrackData,
  leftOffsetFn: (t: number, halfW: number) => number,
  rightOffsetFn: (t: number, halfW: number) => number,
  yOffset: number,
  uvScaleV: number,
  filterFn?: (t: number) => boolean
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let vIdx = 0;
  for (let i = 0; i < n; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % n];
    if (filterFn && !filterFn(s0.t)) continue;

    const hw0 = s0.width * 0.5;
    const hw1 = s1.width * 0.5;
    const l0 = leftOffsetFn(s0.t, hw0);
    const r0 = rightOffsetFn(s0.t, hw0);
    const l1 = leftOffsetFn(s1.t, hw1);
    const r1 = rightOffsetFn(s1.t, hw1);

    const p0L = [s0.pos.x + s0.normal.x * l0, s0.pos.y + yOffset, s0.pos.z + s0.normal.z * l0];
    const p0R = [s0.pos.x + s0.normal.x * r0, s0.pos.y + yOffset, s0.pos.z + s0.normal.z * r0];
    const p1L = [s1.pos.x + s1.normal.x * l1, s1.pos.y + yOffset, s1.pos.z + s1.normal.z * l1];
    const p1R = [s1.pos.x + s1.normal.x * r1, s1.pos.y + yOffset, s1.pos.z + s1.normal.z * r1];

    const v0 = (s0.distance / track.totalLength) * uvScaleV;
    const v1 = ((i === n - 1 ? track.totalLength : s1.distance) / track.totalLength) * uvScaleV;

    positions.push(...p0L, ...p0R, ...p1L, ...p1R);
    uvs.push(0, v0, 1, v0, 0, v1, 1, v1);

    indices.push(vIdx, vIdx + 2, vIdx + 1, vIdx + 1, vIdx + 2, vIdx + 3);
    vIdx += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWallRibbonGeometry(
  track: TrackData,
  offsetFn: (halfW: number) => number,
  height: number,
  yBase: number,
  uvScaleV: number,
  skipFn?: (t: number) => boolean
): THREE.BufferGeometry {
  const samples = track.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  for (let i = 0; i < n; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % n];
    if (skipFn && skipFn(s0.t)) continue;

    const o0 = offsetFn(s0.width * 0.5);
    const o1 = offsetFn(s1.width * 0.5);

    const x0 = s0.pos.x + s0.normal.x * o0;
    const z0 = s0.pos.z + s0.normal.z * o0;
    const x1 = s1.pos.x + s1.normal.x * o1;
    const z1 = s1.pos.z + s1.normal.z * o1;

    const v0 = (s0.distance / track.totalLength) * uvScaleV;
    const v1 = ((i === n - 1 ? track.totalLength : s1.distance) / track.totalLength) * uvScaleV;

    positions.push(
      x0, s0.pos.y + yBase, z0,
      x0, s0.pos.y + yBase + height, z0,
      x1, s1.pos.y + yBase, z1,
      x1, s1.pos.y + yBase + height, z1
    );
    uvs.push(v0, 0, v0, 1, v1, 0, v1, 1);
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 2, vIdx + 1, vIdx + 3);
    vIdx += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildTrackScene(
  track: TrackData,
  textures: ProceduralTexturePack,
  weather: WeatherTime
): TrackSceneObjects {
  const group = new THREE.Group();
  const bounds = getTrackBounds(track);
  const cfg = track.config;
  const flagMeshes: THREE.Mesh[] = [];
  const floodlightHeads: THREE.Mesh[] = [];
  const gantryLights: THREE.Mesh[] = [];
  const skyTexturesToDispose: THREE.CanvasTexture[] = [];
  const boardTextures: THREE.CanvasTexture[] = [];

  // --- ATMOSPHERIC SKY DOME ---
  let currentSkyWeather: WeatherTime = weather;
  const skyTex = buildSkyTexture(weather);
  skyTexturesToDispose.push(skyTex);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(950, 32, 18), skyMat);
  skyDome.position.set(bounds.centerX, 0, bounds.centerZ);
  group.add(skyDome);

  // --- GROUND TERRAIN PLANE ---
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.grassMap,
    roughness: 0.94,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), groundMat);
  groundMesh.rotation.x = -Math.PI * 0.5;
  groundMesh.position.set(bounds.centerX, -0.35, bounds.centerZ);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // --- SMOOTH ROLLING DISTANT HILLS & MOUNTAINS (replaces blocky cone pyramids) ---
  const hillGeo = new THREE.SphereGeometry(110, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const hillMatA = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.secondaryGroundColor).lerp(new THREE.Color(0x3a5242), 0.35),
    roughness: 0.96,
    metalness: 0.0,
  });
  const hillMatB = new THREE.MeshStandardMaterial({
    color: new THREE.Color(cfg.secondaryGroundColor).lerp(new THREE.Color(0x526b6e), 0.45),
    roughness: 0.98,
    metalness: 0.0,
  });
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2 + 0.15;
    const dist = bounds.span * 0.88 + (i % 3) * 95;
    const hill = new THREE.Mesh(hillGeo, i % 2 === 0 ? hillMatA : hillMatB);
    hill.position.set(
      bounds.centerX + Math.cos(angle) * dist,
      -4.0,
      bounds.centerZ + Math.sin(angle) * dist
    );
    hill.scale.set(
      1.35 + (i % 4) * 0.32,
      0.32 + (i % 3) * 0.18,
      1.1 + ((i + 1) % 3) * 0.28
    );
    group.add(hill);
  }

  // --- GRAVEL TRAPS (outside curbs) ---
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.gravelMap,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const gravelL = new THREE.Mesh(
    buildRibbonGeometry(track, (_, hw) => -hw - 6.2, (_, hw) => -hw - 1.15, -0.02, 48),
    gravelMat
  );
  gravelL.receiveShadow = true;
  group.add(gravelL);

  const gravelR = new THREE.Mesh(
    buildRibbonGeometry(track, (_, hw) => hw + 1.15, (_, hw) => hw + 6.2, -0.02, 48),
    gravelMat
  );
  gravelR.receiveShadow = true;
  group.add(gravelR);

  // --- ASPHALT TRACK SURFACE ---
  const isWet = weather === 'rain';
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    roughnessMap: textures.asphaltRoughness,
    bumpMap: textures.asphaltBump,
    bumpScale: isWet ? 0.025 : 0.05,
    roughness: isWet ? 0.22 : 0.8,
    metalness: isWet ? 0.36 : 0.06,
    envMapIntensity: isWet ? 1.6 : 0.78,
    side: THREE.DoubleSide,
  });
  const asphaltMesh = new THREE.Mesh(
    buildRibbonGeometry(track, (_, hw) => -hw, (_, hw) => hw, 0.02, 56),
    asphaltMat
  );
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // --- APEX CURBS ---
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.curbMap,
    roughness: 0.68,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const curbL = new THREE.Mesh(
    buildRibbonGeometry(track, (_, hw) => -hw - 1.38, (_, hw) => -hw + 0.08, 0.04, 120),
    curbMat
  );
  curbL.receiveShadow = true;
  group.add(curbL);

  const curbR = new THREE.Mesh(
    buildRibbonGeometry(track, (_, hw) => hw - 0.08, (_, hw) => hw + 1.38, 0.04, 120),
    curbMat
  );
  curbR.receiveShadow = true;
  group.add(curbR);

  // --- PIT LANE ROAD & MODERN GARAGES ---
  const pitOffsetCenter = cfg.pitSide * (cfg.width * 0.5 + 6.5);
  const pitAsphaltMesh = new THREE.Mesh(
    buildRibbonGeometry(
      track,
      () => pitOffsetCenter - 4.0,
      () => pitOffsetCenter + 4.0,
      0.015,
      18,
      (t) => isInPitWindow(cfg, t)
    ),
    asphaltMat
  );
  pitAsphaltMesh.receiveShadow = true;
  group.add(pitAsphaltMesh);

  const pitWallMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ec,
    roughness: 0.55,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  const pitWall = new THREE.Mesh(
    buildWallRibbonGeometry(
      track,
      (hw) => cfg.pitSide * (hw + 2.2),
      1.15,
      0,
      16,
      (t) => !isInPitWindow(cfg, t)
    ),
    pitWallMat
  );
  group.add(pitWall);

  const pitBox = getPitBoxPosition(track);
  const pitBoxMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
  const pitBoxMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 8.2), pitBoxMat);
  pitBoxMesh.rotation.x = -Math.PI * 0.5;
  pitBoxMesh.rotation.z = -pitBox.heading;
  pitBoxMesh.position.set(pitBox.pos.x, pitBox.pos.y + 0.055, pitBox.pos.z);
  group.add(pitBoxMesh);

  // Sleek 3-story Pit Garage & Paddock Club Complex
  const garageSample = sampleAtDistance(track, 0.96 * track.totalLength);
  const garageGroup = new THREE.Group();
  const gDist = cfg.width * 0.5 + 15.8;
  garageGroup.position.set(
    garageSample.pos.x + garageSample.normal.x * cfg.pitSide * gDist,
    garageSample.pos.y,
    garageSample.pos.z + garageSample.normal.z * cfg.pitSide * gDist
  );
  garageGroup.rotation.y = Math.atan2(garageSample.tangent.x, garageSample.tangent.z);

  const buildingMat = new THREE.MeshStandardMaterial({ color: 0xe8edf3, roughness: 0.45, metalness: 0.24 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.65 });
  const garageMain = new THREE.Mesh(new THREE.BoxGeometry(11.5, 11.2, 108), buildingMat);
  garageMain.position.y = 5.6;
  garageMain.castShadow = true;
  garageMain.receiveShadow = true;
  garageGroup.add(garageMain);

  // Cantilevered architectural roof canopy + race-control penthouse
  const garageRoof = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.95, 114), steelMat);
  garageRoof.position.y = 11.5;
  garageGroup.add(garageRoof);

  const raceControl = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.2, 26), buildingMat);
  raceControl.position.set(0, 14.0, 28);
  garageGroup.add(raceControl);
  const rcGlass = new THREE.Mesh(
    new THREE.BoxGeometry(8.8, 2.1, 24),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.9,
      roughness: 0.1,
      emissive: weather === 'night' || weather === 'sunset' ? 0xf59e0b : 0x000000,
      emissiveIntensity: weather === 'night' ? 0.8 : 0.3,
    })
  );
  rcGlass.position.set(0, 14.2, 28);
  garageGroup.add(rcGlass);

  const bayFaceX = -cfg.pitSide * 5.82;
  for (let i = 0; i < 6; i++) {
    const bayTeam = TEAMS[i];
    const bayMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(bayTeam.primaryColor),
      roughness: 0.38,
      metalness: 0.35,
    });
    const bayHeader = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.35, 14.5), bayMat);
    bayHeader.position.set(bayFaceX, 4.15, -42 + i * 16.5);
    garageGroup.add(bayHeader);

    const bayDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 3.3, 11.2),
      new THREE.MeshStandardMaterial({ color: 0x0d1320, roughness: 0.72 })
    );
    bayDoor.position.set(bayFaceX, 1.65, -42 + i * 16.5);
    garageGroup.add(bayDoor);

    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 2.6, 13.8),
      new THREE.MeshStandardMaterial({
        color: 0x162233,
        metalness: 0.88,
        roughness: 0.1,
        emissive: weather === 'night' ? 0xfbbf24 : weather === 'sunset' ? 0xd97706 : 0x000000,
        emissiveIntensity: weather === 'night' ? 0.7 : weather === 'sunset' ? 0.25 : 0,
      })
    );
    glassBand.position.set(bayFaceX, 7.6, -42 + i * 16.5);
    garageGroup.add(glassBand);
  }
  // Rear paddock facade glazing + red motorsport accent band (visible on trackside approach)
  const backAccent = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.55, 108),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(cfg.accentColor), roughness: 0.36 })
  );
  backAccent.position.set(cfg.pitSide * 5.8, 9.65, 0);
  garageGroup.add(backAccent);
  for (let i = 0; i < 6; i++) {
    const backBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 2.7, 13.8),
      new THREE.MeshStandardMaterial({
        color: 0x334e6f,
        metalness: 0.85,
        roughness: 0.12,
        emissive: weather === 'night' ? 0xf59e0b : weather === 'sunset' ? 0xd97706 : 0x0f2744,
        emissiveIntensity: weather === 'night' ? 0.55 : 0.25,
      })
    );
    backBand.position.set(cfg.pitSide * 5.82, 7.6, -42 + i * 16.5);
    garageGroup.add(backBand);
  }
  group.add(garageGroup);

  // --- OUTER BARRIERS & SPONSOR BANNERS ---
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.bannerMap,
    roughness: 0.5,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  const leftBarrier = new THREE.Mesh(
    buildWallRibbonGeometry(
      track,
      (hw) => -hw - 6.3,
      1.35,
      0,
      46,
      (t) => cfg.pitSide === -1 && isInPitWindow(cfg, t)
    ),
    barrierMat
  );
  group.add(leftBarrier);

  const rightBarrier = new THREE.Mesh(
    buildWallRibbonGeometry(
      track,
      (hw) => hw + 6.3,
      1.35,
      0,
      46,
      (t) => cfg.pitSide === 1 && isInPitWindow(cfg, t)
    ),
    barrierMat
  );
  group.add(rightBarrier);

  // --- START / FINISH CHECKERED LINE & 5-LIGHT GANTRY ---
  const startS = sampleAtDistance(track, 0);
  const startHeading = Math.atan2(startS.tangent.x, startS.tangent.z);

  const lineMat = new THREE.MeshStandardMaterial({
    map: textures.checkeredMap,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(cfg.width, 3.6), lineMat);
  startLine.rotation.x = -Math.PI * 0.5;
  startLine.rotation.z = -startHeading;
  startLine.position.set(startS.pos.x, startS.pos.y + 0.045, startS.pos.z);
  group.add(startLine);

  const gridBoxMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2 === 0 ? -1 : 1;
    const gs = sampleAtDistance(track, track.totalLength - (12 + row * 9.5));
    const gx = gs.pos.x + gs.normal.x * col * 3.1;
    const gz = gs.pos.z + gs.normal.z * col * 3.1;
    const box = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.35), gridBoxMat);
    box.rotation.x = -Math.PI * 0.5;
    box.rotation.z = -Math.atan2(gs.tangent.x, gs.tangent.z);
    box.position.set(gx, gs.pos.y + 0.048, gz);
    group.add(box);
  }

  // Start Gantry Arch
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startS.pos.x, startS.pos.y, startS.pos.z);
  gantryGroup.rotation.y = startHeading;

  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, metalness: 0.8, roughness: 0.3 });
  const pylonGeo = new THREE.BoxGeometry(1.15, 8.8, 1.15);
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, trussMat);
    pylon.position.set(side * (cfg.width * 0.5 + 2.4), 4.4, 0);
    pylon.castShadow = true;
    gantryGroup.add(pylon);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(cfg.width + 6.4, 1.4, 1.6), trussMat);
  bridge.position.set(0, 8.0, 0);
  gantryGroup.add(bridge);

  const gantryAccent = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width + 6.2, 0.28, 1.66),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(cfg.accentColor), roughness: 0.3 })
  );
  gantryAccent.position.set(0, 8.8, 0);
  gantryGroup.add(gantryAccent);

  for (let i = 0; i < 5; i++) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.65, 0.5), new THREE.MeshStandardMaterial({ color: 0x0b0e14 }));
    housing.position.set(-4.0 + i * 2.0, 6.5, -0.55);
    gantryGroup.add(housing);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x2a0909 })
    );
    bulb.position.set(-4.0 + i * 2.0, 6.5, -0.84);
    gantryGroup.add(bulb);
    gantryLights.push(bulb);
  }
  group.add(gantryGroup);

  // --- GIANT ICONIC OVERHEAD SPONSOR BRIDGE ON BACK STRAIGHT ---
  const archSample = sampleAtDistance(track, 0.45 * track.totalLength);
  const archGroup = new THREE.Group();
  archGroup.position.set(archSample.pos.x, archSample.pos.y, archSample.pos.z);
  archGroup.rotation.y = Math.atan2(archSample.tangent.x, archSample.tangent.z);
  const archSpan = cfg.width + 13;
  const archRing = new THREE.Mesh(
    new THREE.TorusGeometry(archSpan * 0.5, 1.15, 10, 28, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.42, roughness: 0.38 })
  );
  archRing.position.y = 1.5;
  archGroup.add(archRing);
  const archBanner = new THREE.Mesh(
    new THREE.BoxGeometry(archSpan - 1.5, 2.2, 2.0),
    new THREE.MeshStandardMaterial({ map: textures.bannerMap, roughness: 0.45 })
  );
  archBanner.position.y = 10.6;
  archGroup.add(archBanner);
  group.add(archGroup);

  // --- BIG MOTORSPORT STADIUM & GRANDSTANDS WITH PACKED CROWD TEXTURE ---
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78, metalness: 0.14 });
  const canopyWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.38, metalness: 0.25 });
  const crowdTierMat = new THREE.MeshStandardMaterial({
    map: textures.crowdTierMap,
    roughness: 0.85,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const fasciaLightMat = new THREE.MeshBasicMaterial({
    color: weather === 'night' || weather === 'sunset' ? 0xfff3c4 : 0xe2e8f0,
  });
  const crowdPositions: Array<{ x: number; y: number; z: number; color: number }> = [];
  const crowdPalette = [0xef4444, 0xf8fafc, 0x3b82f6, 0xf59e0b, 0x10b981, 0xa855f7, 0xe2e8f0];

  const buildStadiumStand = (t: number, side: -1 | 1, length: number, isMainMegaStadium: boolean) => {
    const s = sampleAtDistance(track, t * track.totalLength);
    const sg = new THREE.Group();
    const extraPitClearance = side === cfg.pitSide && isInPitWindow(cfg, t) ? 17 : 0;
    const baseDist = cfg.width * 0.5 + (isMainMegaStadium ? 20.5 : 17.5) + extraPitClearance;
    sg.position.set(s.pos.x + s.normal.x * side * baseDist, s.pos.y, s.pos.z + s.normal.z * side * baseDist);
    sg.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);

    // IMPORTANT: In local rotated coords, track normal (+right) points along local -X,
    // so localOut = -side points AWAY from the track (rear wall side),
    // and -localOut = +side points TOWARD the track (spectator seating side)!
    const localOut = -side;

    const tiersHeight = isMainMegaStadium ? 22 : 14.5;
    const standDepth = isMainMegaStadium ? 22 : 15;

    // Massive concrete rear shell wall (placed AWAY from track)
    const rearWall = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, tiersHeight + 2.5, length + 4),
      concreteMat
    );
    rearWall.position.set(localOut * (standDepth * 0.5), (tiersHeight + 2.5) * 0.5, 0);
    sg.add(rearWall);

    // Side wing end-walls
    for (const endZ of [-1, 1]) {
      const endWall = new THREE.Mesh(
        new THREE.BoxGeometry(standDepth, tiersHeight * 0.88, 1.8),
        concreteMat
      );
      endWall.position.set(0, tiersHeight * 0.44, endZ * (length * 0.5 + 0.9));
      sg.add(endWall);
    }

    // Sloped grandstand bowl packed with high-density crowd texture facing DIRECTLY onto the track!
    const slopeLen = Math.hypot(standDepth, tiersHeight - 2.0);
    const slopeAngle = Math.atan2(tiersHeight - 2.0, standDepth);
    const slopePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(length, slopeLen),
      crowdTierMat
    );
    slopePlane.position.set(0, 1.8 + (tiersHeight - 2.0) * 0.5, 0);
    slopePlane.rotation.order = 'YXZ';
    // Normal points toward -localOut (the track!)
    slopePlane.rotation.y = localOut === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
    slopePlane.rotation.x = -(Math.PI * 0.5 - slopeAngle);
    sg.add(slopePlane);

    // Front concrete apron wall with bright accent band facing track
    const frontWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 2.2, length),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(cfg.accentColor), roughness: 0.42 })
    );
    frontWall.position.set(-localOut * (standDepth * 0.5), 1.1, 0);
    sg.add(frontWall);

    // Sweeping cantilevered white steel stadium roof + dramatic truss arches
    const roofWidth = standDepth + 8;
    const roofY = tiersHeight + 3.2;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(roofWidth, 0.85, length + 8), canopyWhiteMat);
    roof.position.set(localOut * 1.2, roofY, 0);
    roof.rotation.z = localOut * -0.14;
    sg.add(roof);

    // Glowing roof fascia light strip facing track
    const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, length + 6), fasciaLightMat);
    lightStrip.position.set(-localOut * (roofWidth * 0.5 - 1.2), roofY - (roofWidth * 0.07), 0);
    sg.add(lightStrip);

    // Architectural structural roof steel support arches every 20m
    const archCount = Math.max(3, Math.floor(length / 20));
    for (let a = 0; a <= archCount; a++) {
      const zPos = -length * 0.5 + (a / archCount) * length;
      const column = new THREE.Mesh(new THREE.BoxGeometry(1.1, roofY + 1.8, 1.1), steelMat);
      column.position.set(localOut * (standDepth * 0.5 + 1.2), (roofY + 1.8) * 0.5, zPos);
      sg.add(column);

      const rib = new THREE.Mesh(new THREE.BoxGeometry(roofWidth + 1.5, 0.9, 0.75), steelMat);
      rib.position.set(localOut * 1.4, roofY + 0.8, zPos);
      rib.rotation.z = localOut * -0.14;
      sg.add(rib);
    }

    // VIP Stadium Skyboxes behind rear upper tier on main stadium
    if (isMainMegaStadium) {
      const vipBox = new THREE.Mesh(
        new THREE.BoxGeometry(5.5, 3.6, length * 0.82),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          metalness: 0.9,
          roughness: 0.1,
          emissive: weather === 'night' ? 0xf59e0b : weather === 'sunset' ? 0xd97706 : 0x102a4c,
          emissiveIntensity: weather === 'night' ? 0.65 : 0.3,
        })
      );
      vipBox.position.set(localOut * (standDepth * 0.5 - 1.2), tiersHeight - 0.5, 0);
      sg.add(vipBox);

      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 2.2, Math.min(72, length * 0.72)),
        new THREE.MeshStandardMaterial({ map: textures.bannerMap, roughness: 0.4 })
      );
      crown.position.set(-localOut * (roofWidth * 0.5 - 1.6), roofY + 1.6, 0);
      sg.add(crown);
    }

    // Animated bobbing crowd silhouettes along lower two rows (facing track!)
    const cosH = Math.cos(sg.rotation.y);
    const sinH = Math.sin(sg.rotation.y);
    const rowFans = Math.floor(length / 2.6);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < rowFans; c++) {
        if ((c + r) % 3 === 0) continue;
        const localX = -localOut * (standDepth * 0.5 - 1.8 - r * 2.2);
        const localY = 2.9 + r * 1.45;
        const localZ = -length * 0.46 + c * 2.4;
        crowdPositions.push({
          x: sg.position.x + localX * cosH + localZ * sinH,
          y: sg.position.y + localY,
          z: sg.position.z - localX * sinH + localZ * cosH,
          color: crowdPalette[(c * 3 + r * 7) % crowdPalette.length],
        });
      }
    }

    group.add(sg);
  };

  // Massive Main Mega-Stadium directly along Start/Finish straight opposite the pit wall
  buildStadiumStand(0.97, -cfg.pitSide as -1 | 1, 138, true);

  // Additional large grandstands from track config
  for (const gs of cfg.grandstandAngles) {
    // Avoid duplicating directly on top of main mega stadium
    if (gs.side === -cfg.pitSide && (gs.t > 0.9 || gs.t < 0.08)) continue;
    buildStadiumStand(gs.t, gs.side, Math.max(gs.length, 68), false);
  }

  // Animated instanced front-row spectators
  let crowdMesh: THREE.InstancedMesh | null = null;
  if (crowdPositions.length > 0) {
    const personGeo = new THREE.BoxGeometry(0.65, 1.05, 0.65);
    const personMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
    crowdMesh = new THREE.InstancedMesh(personGeo, personMat, crowdPositions.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    crowdPositions.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(1, 0.85 + (i % 3) * 0.14, 1);
      dummy.updateMatrix();
      crowdMesh!.setMatrixAt(i, dummy.matrix);
      color.setHex(p.color);
      crowdMesh!.setColorAt(i, color);
    });
    crowdMesh.instanceMatrix.needsUpdate = true;
    if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
    crowdMesh.computeBoundingSphere();
    group.add(crowdMesh);
  }

  // --- GIANT TRACKSIDE LED JUMBOTRON VIDEO SCREENS ---
  const screenMat = new THREE.MeshBasicMaterial({ map: textures.jumbotronMap });
  const jumbotronSpots = [
    { t: 0.095, side: cfg.pitSide as -1 | 1 },
    { t: 0.32, side: 1 as const },
    { t: 0.72, side: -1 as const },
  ];
  for (const spot of jumbotronSpots) {
    const s = sampleAtDistance(track, spot.t * track.totalLength);
    const jg = new THREE.Group();
    const jDist = cfg.width * 0.5 + 14.5;
    jg.position.set(s.pos.x + s.normal.x * spot.side * jDist, s.pos.y, s.pos.z + s.normal.z * spot.side * jDist);
    // Face approaching cars!
    jg.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);

    for (const px of [-6.5, 6.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 13.5, 1.1), steelMat);
      leg.position.set(px, 6.75, -0.6);
      jg.add(leg);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(19.5, 10.2, 1.2), steelMat);
    frame.position.set(0, 13.8, 0);
    jg.add(frame);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(18.0, 9.0), screenMat);
    screen.position.set(0, 13.8, 0.65);
    jg.add(screen);
    group.add(jg);
  }

  // --- 150m / 100m / 50m BRAKING DISTANCE BOARDS BEFORE SHARP CORNERS ---
  const boardDistances = [150, 100, 50];
  const boardMats = boardDistances.map((d) => {
    const t = createBrakingBoardTexture(d);
    boardTextures.push(t);
    return new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
  });
  let lastBoardDist = -999;
  for (let i = 0; i < track.samples.length; i += 3) {
    const s = track.samples[i];
    if (Math.abs(s.curvature) > 0.014 && s.distance - lastBoardDist > 220 && s.distance > 170) {
      lastBoardDist = s.distance;
      const side = s.curvature > 0 ? -1 : 1; // outside of the corner
      boardDistances.forEach((bd, bi) => {
        const bs = sampleAtDistance(track, s.distance - bd * 0.45);
        const bx = bs.pos.x + bs.normal.x * side * (cfg.width * 0.5 + 7.2);
        const bz = bs.pos.z + bs.normal.z * side * (cfg.width * 0.5 + 7.2);
        const board = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), boardMats[bi]);
        board.position.set(bx, bs.pos.y + 1.55, bz);
        board.rotation.y = Math.atan2(-bs.tangent.x, -bs.tangent.z);
        group.add(board);
      });
    }
  }

  // --- WAVING FLAGS & TALL LATTICE FLOODLIGHT TOWERS ---
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.32 });
  const flagGeo = new THREE.PlaneGeometry(3.4, 1.8, 6, 1);
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    const s = sampleAtDistance(track, t * track.totalLength);
    const side = i % 2 === 0 ? -1 : 1;
    const dist = cfg.width * 0.5 + 9.2;
    const fx = s.pos.x + s.normal.x * side * dist;
    const fz = s.pos.z + s.normal.z * side * dist;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8.2, 6), poleMat);
    pole.position.set(fx, s.pos.y + 4.1, fz);
    group.add(pole);

    const team = TEAMS[i % TEAMS.length];
    const flag = new THREE.Mesh(
      flagGeo.clone(),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(team.primaryColor), side: THREE.DoubleSide, roughness: 0.65 })
    );
    flag.position.set(fx + 1.7, s.pos.y + 7.2, fz);
    flag.userData.basePhase = i * 0.7;
    group.add(flag);
    flagMeshes.push(flag);

    if (i % 2 === 0) {
      const lx = s.pos.x + s.normal.x * -side * (cfg.width * 0.5 + 11.5);
      const lz = s.pos.z + s.normal.z * -side * (cfg.width * 0.5 + 11.5);
      const lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 22, 6), poleMat);
      lPole.position.set(lx, s.pos.y + 11.0, lz);
      group.add(lPole);

      const head = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 1.3, 0.85),
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          emissive: 0xfff3c4,
          emissiveIntensity: weather === 'night' ? 3.2 : weather === 'sunset' ? 1.4 : 0.08,
        })
      );
      head.position.set(lx, s.pos.y + 22.0, lz);
      head.lookAt(s.pos.x, s.pos.y, s.pos.z);
      group.add(head);
      floodlightHeads.push(head);
    }
  }

  // --- LUSH MULTI-LAYERED REALISTIC TREES (Instanced deciduous clusters + pine silhouettes) ---
  const treeCount = Math.floor(195 * cfg.treeDensity);
  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.44, 4.4, 7);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.barkMap,
    color: 0xd1c4b8,
    roughness: 0.92,
  });

  // Organic multi-puff foliage domes (no sharp low-poly cones!)
  const puffGeo = new THREE.IcosahedronGeometry(3.2, 1);
  const foliageMat = new THREE.MeshStandardMaterial({
    roughness: 0.86,
    metalness: 0.0,
    flatShading: true,
  });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopyMain = new THREE.InstancedMesh(puffGeo, foliageMat, treeCount);
  const canopyTop = new THREE.InstancedMesh(puffGeo, foliageMat, treeCount);
  const canopySide = new THREE.InstancedMesh(puffGeo, foliageMat, treeCount);

  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();

  let placed = 0;
  for (let i = 0; i < treeCount * 3 && placed < treeCount; i++) {
    const t = ((i * 0.6180339) % 1);
    const s = sampleAtDistance(track, t * track.totalLength);
    const side = i % 2 === 0 ? 1 : -1;
    const dist = cfg.width * 0.5 + 26 + ((i * 23) % 72);
    const tx = s.pos.x + s.normal.x * side * dist;
    const tz = s.pos.z + s.normal.z * side * dist;

    // Keep clear of pit garage & main stadium footprint
    if ((t > 0.88 || t < 0.08) && dist < 50) continue;

    const scale = 0.78 + ((i * 17) % 10) * 0.068;
    const yaw = (i * 1.7) % (Math.PI * 2);

    dummy.position.set(tx, s.pos.y + 2.2 * scale, tz);
    dummy.scale.set(scale, scale * (0.95 + (i % 3) * 0.16), scale);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    const hue = 0.25 + ((i % 6) * 0.018);
    const sat = 0.36 + ((i % 3) * 0.06);
    const light = 0.22 + ((i % 4) * 0.036);

    // Lower wide lush canopy
    dummy.position.set(tx, s.pos.y + 5.2 * scale, tz);
    dummy.scale.set(scale * 1.12, scale * 0.78, scale * 1.05);
    dummy.rotation.set(0.15, yaw, 0.1);
    dummy.updateMatrix();
    canopyMain.setMatrixAt(placed, dummy.matrix);
    cColor.setHSL(hue, sat, light);
    canopyMain.setColorAt(placed, cColor);

    // Upper sunlit crown puff
    dummy.position.set(tx + Math.cos(yaw) * 0.55 * scale, s.pos.y + 7.4 * scale, tz + Math.sin(yaw) * 0.55 * scale);
    dummy.scale.set(scale * 0.82, scale * 0.76, scale * 0.82);
    dummy.rotation.set(0.3, yaw + 1.1, 0.2);
    dummy.updateMatrix();
    canopyTop.setMatrixAt(placed, dummy.matrix);
    cColor.setHSL(hue + 0.015, sat + 0.04, light + 0.065);
    canopyTop.setColorAt(placed, cColor);

    // Offset side branch puff for natural organic silhouette
    dummy.position.set(tx - Math.cos(yaw) * 1.35 * scale, s.pos.y + 5.8 * scale, tz - Math.sin(yaw) * 1.35 * scale);
    dummy.scale.set(scale * 0.74, scale * 0.62, scale * 0.72);
    dummy.rotation.set(-0.2, yaw + 2.2, 0.15);
    dummy.updateMatrix();
    canopySide.setMatrixAt(placed, dummy.matrix);
    cColor.setHSL(hue - 0.01, sat, light - 0.03);
    canopySide.setColorAt(placed, cColor);

    placed++;
  }
  trunks.count = placed;
  canopyMain.count = placed;
  canopyTop.count = placed;
  canopySide.count = placed;
  [trunks, canopyMain, canopyTop, canopySide].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    group.add(m);
  });

  // Reusable crowd animation helper
  const tempMat4 = new THREE.Matrix4();
  const tempPos = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const tempScale = new THREE.Vector3();

  const updateAnimations = (timeSec: number, currentWeather: WeatherTime, exciteLevel: number) => {
    if (currentWeather !== currentSkyWeather) {
      currentSkyWeather = currentWeather;
      const newSky = buildSkyTexture(currentWeather);
      skyTexturesToDispose.push(newSky);
      skyMat.map = newSky;
      skyMat.needsUpdate = true;
    }

    for (let f = 0; f < flagMeshes.length; f++) {
      const flag = flagMeshes[f];
      const phase = (flag.userData.basePhase as number) + timeSec * (currentWeather === 'rain' ? 7.5 : 4.2);
      const posAttr = flag.geometry.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < posAttr.count; v++) {
        const vx = posAttr.getX(v);
        const factor = (vx + 1.7) / 3.4;
        posAttr.setZ(v, Math.sin(phase - vx * 1.6) * 0.28 * factor);
      }
      posAttr.needsUpdate = true;
    }

    if (crowdMesh) {
      const amp = 0.05 + exciteLevel * 0.28;
      const speed = 3.5 + exciteLevel * 9.0;
      const sampleCount = Math.min(crowdPositions.length, 220);
      for (let i = 0; i < sampleCount; i++) {
        const p = crowdPositions[i];
        const hop = Math.max(0, Math.sin(timeSec * speed + i * 0.7)) * amp;
        tempPos.set(p.x, p.y + hop, p.z);
        tempScale.set(1, 0.85 + (i % 3) * 0.14, 1);
        tempMat4.compose(tempPos, tempQuat, tempScale);
        crowdMesh.setMatrixAt(i, tempMat4);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;
    }

    const wet = currentWeather === 'rain';
    asphaltMat.roughness = wet ? 0.22 : 0.8;
    asphaltMat.metalness = wet ? 0.36 : 0.06;
    asphaltMat.envMapIntensity = wet ? 1.6 : 0.78;

    const intensity = currentWeather === 'night' ? 3.2 : currentWeather === 'sunset' ? 1.4 : 0.08;
    for (const head of floodlightHeads) {
      (head.material as THREE.MeshStandardMaterial).emissiveIntensity = intensity;
    }
    fasciaLightMat.color.setHex(currentWeather === 'night' || currentWeather === 'sunset' ? 0xfff3c4 : 0xe2e8f0);
  };

  const setGantryLights = (redCount: number, isGo: boolean) => {
    for (let i = 0; i < gantryLights.length; i++) {
      const mat = gantryLights[i].material as THREE.MeshBasicMaterial;
      if (isGo) {
        mat.color.setHex(0x22c55e);
      } else if (i < redCount) {
        mat.color.setHex(0xff1e1e);
      } else {
        mat.color.setHex(0x220808);
      }
    }
  };

  const dispose = () => {
    skyTexturesToDispose.forEach((t) => t.dispose());
    boardTextures.forEach((t) => t.dispose());
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  };

  return {
    group,
    asphaltMat,
    gantryLights,
    flagMeshes,
    crowdMesh,
    floodlightHeads,
    skyDome,
    updateAnimations,
    setGantryLights,
    dispose,
  };
}
