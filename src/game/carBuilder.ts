import * as THREE from 'three';
import { createNumberDecalTexture, type ProceduralTexturePack } from './textures';
import type { CarDamage, TeamLivery } from './types';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWingGroup: THREE.Group;
  rearWingGroup: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheels: THREE.Mesh[]; // FL, FR, RL, RR
  steeringWheel: THREE.Group;
  shiftLeds: THREE.Mesh[];
  rainLight: THREE.Mesh;
  cockpitAnchor: THREE.Object3D;
  tcamAnchor: THREE.Object3D;
  leftMirrorGlass: THREE.Mesh;
  rightMirrorGlass: THREE.Mesh;
  contactShadow: THREE.Mesh;
  liveryMaterials: THREE.Material[];
  numberTexture: THREE.CanvasTexture;
  updateVisuals: (
    steerAngle: number,
    wheelSpin: number,
    roll: number,
    pitch: number,
    rpm: number,
    boosting: boolean,
    damage: CarDamage,
    timeSec: number,
    isNightOrRain: boolean,
    braking?: boolean
  ) => void;
  setGhostMode: (ghost: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a realistic wide rounded F1 slick tyre profile via LatheGeometry
 * so tyre shoulders look sculpted instead of sharp-edged cylinders.
 */
function createSlickTyreGeometry(radius: number, width: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const innerR = radius * 0.58;
  const shoulderR = radius * 0.94;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(innerR, -hw + 0.01),
    new THREE.Vector2(radius * 0.78, -hw),
    new THREE.Vector2(shoulderR, -hw + 0.025),
    new THREE.Vector2(radius, -hw + 0.065),
    new THREE.Vector2(radius, hw - 0.065),
    new THREE.Vector2(shoulderR, hw - 0.025),
    new THREE.Vector2(radius * 0.78, hw),
    new THREE.Vector2(innerR, hw - 0.01),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek side-profile extruded fuselage/fin mesh centered along X.
 */
function createSideExtrude(
  points: Array<[number, number]>, // [z, y]
  thickness: number,
  bevelSize = 0.04,
  bevelThickness = 0.04
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevelSize > 0,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
  });
  // Rotate so shape X -> +Z (forward), shape Y -> +Y (up), extrude depth -> X (width)
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export function buildFormulaCar(
  team: TeamLivery,
  textures: ProceduralTexturePack,
  isGhost = false
): CarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(team.primaryColor),
    metalness: 0.44,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: isGhost,
    opacity: isGhost ? 0.42 : 1.0,
  });

  const secondaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(team.secondaryColor),
    metalness: 0.28,
    roughness: 0.36,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
    transparent: isGhost,
    opacity: isGhost ? 0.42 : 1.0,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(team.accentColor),
    metalness: 0.38,
    roughness: 0.22,
    clearcoat: 0.85,
    emissive: isGhost ? new THREE.Color(team.accentColor) : new THREE.Color(0x000000),
    emissiveIntensity: isGhost ? 0.35 : 0,
    transparent: isGhost,
    opacity: isGhost ? 0.5 : 1.0,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.carbonMap,
    metalness: 0.34,
    roughness: 0.52,
    transparent: isGhost,
    opacity: isGhost ? 0.38 : 1.0,
  });

  const wingMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(team.wingColor),
    metalness: 0.38,
    roughness: 0.28,
    clearcoat: 0.72,
    transparent: isGhost,
    opacity: isGhost ? 0.42 : 1.0,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x47505c,
    metalness: 0.9,
    roughness: 0.22,
    transparent: isGhost,
    opacity: isGhost ? 0.42 : 1.0,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x15171c,
    metalness: 0.04,
    roughness: 0.88,
    transparent: isGhost,
    opacity: isGhost ? 0.4 : 1.0,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(team.wheelRimColor),
    metalness: 0.78,
    roughness: 0.22,
    transparent: isGhost,
    opacity: isGhost ? 0.45 : 1.0,
  });

  const brakeGlowMat = new THREE.MeshBasicMaterial({
    color: 0x2b2d33,
  });

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(team.helmetColor),
    metalness: 0.48,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: isGhost,
    opacity: isGhost ? 0.45 : 1.0,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(team.visorColor),
    metalness: 0.95,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: isGhost,
    opacity: isGhost ? 0.45 : 1.0,
  });

  const mirrorMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    metalness: 0.96,
    roughness: 0.05,
    emissive: 0x1e293b,
    emissiveIntensity: 0.35,
  });

  const numberTexture = createNumberDecalTexture(team.number, team.primaryColor, '#f8fafc');
  const numberMat = new THREE.MeshStandardMaterial({
    map: numberTexture,
    roughness: 0.28,
    metalness: 0.2,
    transparent: isGhost,
    opacity: isGhost ? 0.5 : 1.0,
  });

  const liveryMaterials: THREE.Material[] = [
    primaryMat, secondaryMat, accentMat, carbonMat, wingMat,
    titaniumMat, rubberMat, rimMat, helmetMat, visorMat, numberMat,
  ];

  const enableShadows = (mesh: THREE.Mesh, cast = true) => {
    if (!isGhost) {
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
    }
    return mesh;
  };

  // --- GROUND-EFFECT UNDERFLOOR, VENTURI TUNNELS & MULTI-STRAKE DIFFUSER ---
  const floorMain = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.055, 3.35), carbonMat));
  floorMain.position.set(0, 0.105, -0.14);
  bodyGroup.add(floorMain);

  // Tapered front splitter & Venturi tunnel entry fences
  for (const side of [-1, 1]) {
    const floorEdge = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 2.75), accentMat));
    floorEdge.position.set(side * 0.94, 0.135, -0.12);
    bodyGroup.add(floorEdge);

    // Sculpted rear floor tire-squirt winglet
    const edgeWing = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.72), carbonMat));
    edgeWing.position.set(side * 0.85, 0.145, -1.0);
    edgeWing.rotation.y = side * 0.24;
    bodyGroup.add(edgeWing);

    // Venturi inlet fences
    for (let f = 0; f < 2; f++) {
      const fence = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.48), carbonMat));
      fence.position.set(side * (0.48 + f * 0.22), 0.18, 0.88);
      fence.rotation.y = side * -0.14;
      bodyGroup.add(fence);
    }
  }

  // Sculpted Rear Diffuser with vertical aero strakes (iconic F1 rear silhouette!)
  const diffuserRoof = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.05, 0.76), carbonMat));
  diffuserRoof.position.set(0, 0.26, -1.96);
  diffuserRoof.rotation.x = 0.28;
  bodyGroup.add(diffuserRoof);

  for (const sx of [-0.52, -0.34, -0.16, 0.16, 0.34, 0.52]) {
    const strake = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.23, 0.68), carbonMat));
    strake.position.set(sx, 0.19, -1.96);
    strake.rotation.x = 0.18;
    bodyGroup.add(strake);
  }

  // --- SCULPTED MONOCOQUE CHASSIS & TAPERED F1 NOSECONE ---
  const chassisGeo = createSideExtrude(
    [
      [-0.75, 0.16],
      [0.85, 0.16],
      [1.25, 0.21],
      [2.48, 0.17],
      [2.52, 0.24],
      [1.62, 0.42],
      [0.78, 0.53],
      [-0.12, 0.58],
      [-0.75, 0.55],
    ],
    0.58,
    0.055,
    0.055
  );
  const chassisMesh = enableShadows(new THREE.Mesh(chassisGeo, primaryMat));
  bodyGroup.add(chassisMesh);

  // Sleek tapered rounded nose cap extending forward onto front wing
  const noseTipGeo = new THREE.CylinderGeometry(0.11, 0.23, 1.35, 16);
  noseTipGeo.rotateX(Math.PI * 0.5 + 0.11);
  noseTipGeo.scale(1.18, 0.45, 1.0);
  const noseCone = enableShadows(new THREE.Mesh(noseTipGeo, primaryMat));
  noseCone.position.set(0, 0.27, 1.9);
  bodyGroup.add(noseCone);

  const noseTipCap = enableShadows(new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), accentMat));
  noseTipCap.scale.set(1.12, 0.42, 1.75);
  noseTipCap.position.set(0, 0.2, 2.52);
  bodyGroup.add(noseTipCap);

  // Nose stripe accent & race number decal
  const noseStripe = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 1.55), accentMat), false);
  noseStripe.position.set(0, 0.375, 1.55);
  noseStripe.rotation.x = 0.125;
  bodyGroup.add(noseStripe);

  const numberPlate = enableShadows(new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), numberMat), false);
  numberPlate.rotation.x = -Math.PI * 0.5 + 0.13;
  numberPlate.position.set(0, 0.45, 1.48);
  bodyGroup.add(numberPlate);

  // --- SCULPTED COKE-BOTTLE SIDEPODS (wider front intake, sleek taper to rear) ---
  for (const side of [-1, 1]) {
    // Main downwash sculpted sidepod shell
    const podGeo = createSideExtrude(
      [
        [-1.38, 0.16],
        [-0.75, 0.17],
        [0.64, 0.18],
        [0.72, 0.46],
        [0.32, 0.5],
        [-0.55, 0.43],
        [-1.38, 0.27],
      ],
      0.44,
      0.065,
      0.065
    );
    const pod = enableShadows(new THREE.Mesh(podGeo, primaryMat));
    pod.position.set(side * 0.55, 0, 0);
    // Slight inward coke-bottle yaw toward the rear axle
    pod.rotation.y = side * -0.075;
    bodyGroup.add(pod);

    // Contrasting racing stripe flowing down sidepod shoulder
    const podStripe = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 1.88), accentMat));
    podStripe.position.set(side * 0.62, 0.44, -0.25);
    podStripe.rotation.x = -0.095;
    podStripe.rotation.y = side * -0.075;
    bodyGroup.add(podStripe);

    // Recessed dark carbon radiator intake duct + sculpted upper lip
    const intakeMouth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.14), new THREE.MeshBasicMaterial({ color: 0x090b10 }));
    intakeMouth.position.set(side * 0.59, 0.36, 0.69);
    bodyGroup.add(intakeMouth);

    const intakeLip = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.2), carbonMat));
    intakeLip.position.set(side * 0.59, 0.455, 0.72);
    bodyGroup.add(intakeLip);

    // Cooling louver vents along top of sidepod
    for (let v = 0; v < 4; v++) {
      const gill = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.015, 0.055), carbonMat);
      gill.position.set(side * 0.56, 0.47 - v * 0.018, 0.18 - v * 0.18);
      gill.rotation.x = -0.1;
      bodyGroup.add(gill);
    }

    // Deep aero undercut channel
    const undercut = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.38), secondaryMat));
    undercut.position.set(side * 0.76, 0.21, 0.08);
    bodyGroup.add(undercut);
  }

  // --- SLEEK ENGINE COVER, ROLL-HOOP AIRBOX & CURVED SHARK FIN ---
  const engineCoverGeo = createSideExtrude(
    [
      [-1.82, 0.28],
      [-0.25, 0.34],
      [-0.1, 0.92],
      [-0.45, 0.94],
      [-1.2, 0.73],
      [-1.88, 0.44],
    ],
    0.38,
    0.05,
    0.05
  );
  const engineCover = enableShadows(new THREE.Mesh(engineCoverGeo, primaryMat));
  bodyGroup.add(engineCover);

  // Dark carbon lower gearbox & rear crash structure
  const gearbox = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 1.05), carbonMat));
  gearbox.position.set(0, 0.32, -1.78);
  bodyGroup.add(gearbox);

  // Sculpted overhead airbox intake opening
  const airIntake = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.12, 12),
    new THREE.MeshBasicMaterial({ color: 0x07090d })
  );
  airIntake.rotation.x = Math.PI * 0.5;
  airIntake.scale.set(1.15, 1.0, 0.95);
  airIntake.position.set(0, 0.84, -0.05);
  bodyGroup.add(airIntake);

  // Sleek shark fin blade running smoothly into rear wing zone
  const sharkFinGeo = createSideExtrude(
    [
      [-1.78, 0.46],
      [-0.52, 0.58],
      [-0.42, 0.94],
      [-1.68, 0.76],
    ],
    0.028,
    0.008,
    0.008
  );
  const sharkFin = enableShadows(new THREE.Mesh(sharkFinGeo, accentMat));
  bodyGroup.add(sharkFin);

  // Side engine-cover race number decal
  for (const side of [-1, 1]) {
    const finNum = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), numberMat);
    finNum.position.set(side * 0.026, 0.71, -1.06);
    finNum.rotation.y = side * Math.PI * 0.5;
    bodyGroup.add(finNum);
  }

  // T-cam camera pod above airbox
  const tcamStem = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.12), carbonMat));
  tcamStem.position.set(0, 1.02, -0.26);
  bodyGroup.add(tcamStem);
  const tcamBar = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.042, 0.15), accentMat));
  tcamBar.position.set(0, 1.1, -0.26);
  bodyGroup.add(tcamBar);

  // --- COCKPIT, DRIVER, SCULPTED HELMET & TITANIUM HALO ---
  const cockpitWell = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.85), carbonMat);
  cockpitWell.position.set(0, 0.48, 0.12);
  bodyGroup.add(cockpitWell);

  // Headrest padding around driver helmet
  const headrest = enableShadows(new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 0.18, 12, 1, false, Math.PI * 0.65, Math.PI * 1.7), secondaryMat));
  headrest.position.set(0, 0.62, -0.02);
  headrest.rotation.y = Math.PI;
  bodyGroup.add(headrest);

  // Driver shoulders + helmet
  const driverTorso = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.34), secondaryMat));
  driverTorso.position.set(0, 0.55, -0.01);
  bodyGroup.add(driverTorso);

  const helmet = enableShadows(new THREE.Mesh(new THREE.SphereGeometry(0.162, 20, 16), helmetMat));
  helmet.scale.set(0.94, 0.98, 1.14);
  helmet.position.set(0, 0.72, -0.01);
  bodyGroup.add(helmet);

  // Small F1 helmet aero rear winglet
  const helmetSpoiler = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.11), accentMat);
  helmetSpoiler.position.set(0, 0.78, -0.15);
  helmetSpoiler.rotation.x = 0.25;
  bodyGroup.add(helmetSpoiler);

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.166, 16, 10, 0, Math.PI, Math.PI * 0.33, Math.PI * 0.24), visorMat);
  visor.position.set(0, 0.72, 0.01);
  visor.rotation.y = Math.PI * 0.5;
  bodyGroup.add(visor);

  // Curved Titanium Halo Safety Hoop
  const haloCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.28, 0.64, -0.14),
    new THREE.Vector3(-0.26, 0.79, 0.22),
    new THREE.Vector3(0, 0.82, 0.46),
    new THREE.Vector3(0.26, 0.79, 0.22),
    new THREE.Vector3(0.28, 0.64, -0.14),
  ]);
  const haloMesh = enableShadows(new THREE.Mesh(new THREE.TubeGeometry(haloCurve, 24, 0.03, 10, false), titaniumMat));
  bodyGroup.add(haloMesh);

  const haloPillar = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.3, 0.068), titaniumMat));
  haloPillar.position.set(0, 0.67, 0.54);
  haloPillar.rotation.x = 0.46;
  bodyGroup.add(haloPillar);

  // --- COCKPIT STEERING WHEEL ---
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.62, 0.42);
  steeringWheel.rotation.x = -0.25;
  bodyGroup.add(steeringWheel);

  const wheelPlate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.028), carbonMat);
  steeringWheel.add(wheelPlate);
  const gripL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.17, 0.04), rubberMat);
  gripL.position.set(-0.14, 0, 0.005);
  steeringWheel.add(gripL);
  const gripR = gripL.clone();
  gripR.position.x = 0.14;
  steeringWheel.add(gripR);

  const lcdCanvas = document.createElement('canvas');
  lcdCanvas.width = 128;
  lcdCanvas.height = 64;
  const lctx = lcdCanvas.getContext('2d')!;
  lctx.fillStyle = '#070b12';
  lctx.fillRect(0, 0, 128, 64);
  lctx.strokeStyle = '#38bdf8';
  lctx.lineWidth = 3;
  lctx.strokeRect(3, 3, 122, 58);
  lctx.fillStyle = '#f8fafc';
  lctx.font = 'bold 24px monospace';
  lctx.textAlign = 'center';
  lctx.fillText('APEX', 64, 34);
  lctx.fillStyle = '#f59e0b';
  lctx.font = 'bold 14px monospace';
  lctx.fillText('ERS · MAP 1', 64, 52);
  const lcdTex = new THREE.CanvasTexture(lcdCanvas);
  lcdTex.colorSpace = THREE.SRGBColorSpace;
  const lcdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.075), new THREE.MeshBasicMaterial({ map: lcdTex }));
  lcdScreen.position.set(0, -0.01, -0.016);
  lcdScreen.rotation.y = Math.PI;
  steeringWheel.add(lcdScreen);

  const dialColors = [0xef4444, 0x3b82f6, 0xf59e0b];
  dialColors.forEach((dc, idx) => {
    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8),
      new THREE.MeshBasicMaterial({ color: dc })
    );
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(-0.08 + idx * 0.08, -0.06, -0.018);
    steeringWheel.add(dial);
  });

  const shiftLeds: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i++) {
    const ledColor = i < 2 ? 0x22c55e : i < 5 ? 0xf59e0b : 0xef4444;
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: ledColor }));
    led.position.set(-0.072 + i * 0.024, 0.058, -0.018);
    steeringWheel.add(led);
    shiftLeds.push(led);
  }

  // --- SCULPTED SIDE MIRRORS ---
  const createMirror = (side: -1 | 1) => {
    const stalk = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.045), carbonMat));
    stalk.position.set(side * 0.45, 0.62, 0.5);
    stalk.rotation.z = side * 0.14;
    bodyGroup.add(stalk);

    const housing = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.13), primaryMat));
    housing.position.set(side * 0.58, 0.64, 0.5);
    housing.rotation.y = side * -0.2;
    bodyGroup.add(housing);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.058), mirrorMat);
    glass.position.set(side * 0.58, 0.64, 0.432);
    glass.rotation.y = Math.PI + side * -0.2;
    bodyGroup.add(glass);
    return glass;
  };
  const leftMirrorGlass = createMirror(-1);
  const rightMirrorGlass = createMirror(1);

  // --- MULTI-ELEMENT SWEPT FRONT WING ---
  const frontWingGroup = new THREE.Group();
  frontWingGroup.position.set(0, 0.135, 2.38);
  bodyGroup.add(frontWingGroup);

  // Main curved lower plane + stacked flaps
  for (const side of [-1, 1]) {
    const mainL = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.032, 0.42), wingMat));
    mainL.position.set(side * 0.48, 0.01, -0.02);
    mainL.rotation.y = side * -0.08;
    frontWingGroup.add(mainL);

    const flap1 = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.028, 0.2), primaryMat));
    flap1.position.set(side * 0.48, 0.07, -0.14);
    flap1.rotation.x = 0.26;
    flap1.rotation.y = side * -0.09;
    frontWingGroup.add(flap1);

    const flap2 = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.024, 0.12), accentMat));
    flap2.position.set(side * 0.49, 0.13, -0.22);
    flap2.rotation.x = 0.36;
    flap2.rotation.y = side * -0.1;
    frontWingGroup.add(flap2);

    // Sculpted curved outer endplate + vortex diveplane
    const endplateGeo = createSideExtrude(
      [
        [-0.32, -0.04],
        [0.24, -0.03],
        [0.26, 0.22],
        [-0.28, 0.3],
      ],
      0.032,
      0.008,
      0.008
    );
    const endplate = enableShadows(new THREE.Mesh(endplateGeo, primaryMat));
    endplate.position.set(side * 0.96, 0.04, 0);
    endplate.rotation.z = side * 0.08;
    frontWingGroup.add(endplate);

    const diveplane = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.26), accentMat);
    diveplane.position.set(side * 0.99, 0.15, -0.04);
    diveplane.rotation.x = 0.22;
    frontWingGroup.add(diveplane);
  }

  // --- SWAN-NECK REAR WING, BEAM WING & DRS FLAP ---
  const rearWingGroup = new THREE.Group();
  rearWingGroup.position.set(0, 0.78, -2.06);
  bodyGroup.add(rearWingGroup);

  const rwMain = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.052, 0.34), wingMat));
  rearWingGroup.add(rwMain);
  const rwDrs = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.042, 0.22), accentMat));
  rwDrs.position.set(0, 0.19, -0.05);
  rwDrs.rotation.x = 0.26;
  rearWingGroup.add(rwDrs);

  // Twin lower beam wing planes directly above diffuser
  const beamWing = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.032, 0.26), carbonMat));
  beamWing.position.set(0, -0.34, -0.02);
  beamWing.rotation.x = 0.24;
  rearWingGroup.add(beamWing);

  // Swan-neck twin pylons
  for (const sx of [-0.08, 0.08]) {
    const pylon = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.44, 0.2), carbonMat));
    pylon.position.set(sx, -0.2, 0.08);
    pylon.rotation.x = -0.14;
    rearWingGroup.add(pylon);
  }

  // Sculpted curved rear wing endplates with accent trim
  for (const side of [-1, 1]) {
    const rEndGeo = createSideExtrude(
      [
        [-0.28, -0.36],
        [0.18, -0.28],
        [0.24, 0.28],
        [-0.26, 0.28],
      ],
      0.035,
      0.008,
      0.008
    );
    const rEnd = enableShadows(new THREE.Mesh(rEndGeo, primaryMat));
    rEnd.position.set(side * 0.59, 0, 0);
    rearWingGroup.add(rEnd);

    const endTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.44), accentMat);
    endTrim.position.set(side * 0.59, 0.22, -0.02);
    rearWingGroup.add(endTrim);
  }

  // --- REAR VERTICAL ERS / RAIN LIGHT STRIP ---
  const rainLightMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.055), rainLightMat);
  rainLight.position.set(0, 0.34, -2.31);
  bodyGroup.add(rainLight);

  // Central exhaust + twin turbo wastegates
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.076, 0.28, 14), titaniumMat);
  exhaust.rotation.x = Math.PI * 0.5;
  exhaust.position.set(0, 0.44, -2.22);
  bodyGroup.add(exhaust);

  for (const side of [-1, 1]) {
    const wastegate = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.24, 10), titaniumMat);
    wastegate.rotation.x = Math.PI * 0.5;
    wastegate.position.set(side * 0.1, 0.4, -2.2);
    bodyGroup.add(wastegate);
  }

  // --- AERO CARBON SUSPENSION WISHBONES ---
  const addWishbone = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz);
    const bar = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(len, 0.024, 0.058), carbonMat));
    bar.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    bar.lookAt(x2, y2, z2);
    bar.rotateY(Math.PI * 0.5);
    bodyGroup.add(bar);
  };

  for (const side of [-1, 1]) {
    addWishbone(side * 0.24, 0.38, 1.56, side * 0.9, 0.38, 1.48);
    addWishbone(side * 0.24, 0.22, 1.62, side * 0.9, 0.25, 1.48);
    addWishbone(side * 0.26, 0.37, 1.32, side * 0.9, 0.26, 1.48); // pushrod
    addWishbone(side * 0.2, 0.4, -1.32, side * 0.9, 0.4, -1.48);
    addWishbone(side * 0.2, 0.2, -1.4, side * 0.9, 0.26, -1.48);
  }

  // --- REALISTIC ROUNDED SLICK WHEELS, AERO RIMS & GLOWING BRAKE DISCS ---
  const wheels: THREE.Mesh[] = [];
  const createWheel = (radius: number, width: number, isFront: boolean): THREE.Mesh => {
    const tyreGeo = createSlickTyreGeometry(radius, width);
    const tyre = enableShadows(new THREE.Mesh(tyreGeo, rubberMat));

    // Recessed rim barrel + aero cover disc
    const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 0.88, 20);
    rimGeo.rotateZ(Math.PI * 0.5);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tyre.add(rim);

    // 5-spoke aero blade inserts so wheel rotation reads dynamically
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.94, radius * 0.1, radius * 0.98),
        carbonMat
      );
      spoke.rotation.x = (s / 5) * Math.PI;
      tyre.add(spoke);
    }

    // Glowing carbon-ceramic brake rotor ring inside the wheel
    const discGeo = new THREE.RingGeometry(radius * 0.24, radius * 0.48, 18);
    discGeo.rotateY(Math.PI * 0.5);
    const discL = new THREE.Mesh(discGeo, brakeGlowMat);
    discL.position.x = width * 0.32;
    tyre.add(discL);
    const discR = discL.clone();
    discR.position.x = -width * 0.32;
    tyre.add(discR);

    // Sidewall compound band (iconic Pirelli-style color ring)
    const bandGeo = new THREE.TorusGeometry(radius * 0.78, 0.02, 8, 28);
    bandGeo.rotateY(Math.PI * 0.5);
    const bandL = new THREE.Mesh(bandGeo, accentMat);
    bandL.position.x = width * 0.5 - 0.003;
    tyre.add(bandL);
    const bandR = bandL.clone();
    bandR.position.x = -width * 0.5 + 0.003;
    tyre.add(bandR);

    // Wheel nut hub
    const nutGeo = new THREE.CylinderGeometry(0.055, 0.055, width + 0.025, 10);
    nutGeo.rotateZ(Math.PI * 0.5);
    const nut = new THREE.Mesh(nutGeo, titaniumMat);
    tyre.add(nut);

    // Front wheel wake deflector winglet (modern F1 trait)
    if (isFront) {
      tyre.userData.isFront = true;
    }

    return tyre;
  };

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(0.98, 0.35, 1.48);
  const flWheel = createWheel(0.35, 0.36, true);
  frontLeftPivot.add(flWheel);
  root.add(frontLeftPivot);
  wheels.push(flWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(-0.98, 0.35, 1.48);
  const frWheel = createWheel(0.35, 0.36, true);
  frontRightPivot.add(frWheel);
  root.add(frontRightPivot);
  wheels.push(frWheel);

  const rlWheel = createWheel(0.38, 0.48, false);
  rlWheel.position.set(0.98, 0.38, -1.48);
  root.add(rlWheel);
  wheels.push(rlWheel);

  const rrWheel = createWheel(0.38, 0.48, false);
  rrWheel.position.set(-0.98, 0.38, -1.48);
  root.add(rrWheel);
  wheels.push(rrWheel);

  // --- CAMERA ANCHORS ---
  const cockpitAnchor = new THREE.Object3D();
  cockpitAnchor.position.set(0, 0.99, 0.08);
  bodyGroup.add(cockpitAnchor);

  const tcamAnchor = new THREE.Object3D();
  tcamAnchor.position.set(0, 1.38, -0.25);
  bodyGroup.add(tcamAnchor);

  // --- GROUND CONTACT SHADOW PLANE ---
  const shadowGeo = new THREE.PlaneGeometry(2.85, 5.7);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: isGhost ? 0.14 : 0.72,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.set(0, 0.035, 0.08);
  root.add(contactShadow);

  const updateVisuals = (
    steerAngle: number,
    wheelSpin: number,
    roll: number,
    pitch: number,
    rpm: number,
    boosting: boolean,
    damage: CarDamage,
    timeSec: number,
    isNightOrRain: boolean,
    braking = false
  ) => {
    frontLeftPivot.rotation.y = -steerAngle;
    frontRightPivot.rotation.y = -steerAngle;

    for (const w of wheels) {
      w.rotation.x = wheelSpin;
    }

    bodyGroup.rotation.z = roll;
    bodyGroup.rotation.x = pitch;
    steeringWheel.rotation.z = steerAngle * 2.1;

    // Shift LEDs
    const normRpm = Math.max(0, Math.min(1, (rpm - 7500) / 7200));
    const litCount = Math.round(normRpm * 7);
    for (let i = 0; i < shiftLeds.length; i++) {
      shiftLeds[i].visible = i < litCount;
    }

    // Glowing carbon-ceramic brake discs under hard braking
    brakeGlowMat.color.setHex(braking ? 0xff5a1f : 0x2b2d33);

    // Visible crash damage deformation
    if (damage.frontWing > 0.15) {
      frontWingGroup.rotation.z = damage.frontWing * 0.24;
      frontWingGroup.rotation.x = damage.frontWing * 0.18;
      frontWingGroup.position.y = Math.max(0.08, 0.135 - damage.frontWing * 0.06);
    } else {
      frontWingGroup.rotation.set(0, 0, 0);
      frontWingGroup.position.y = 0.135;
    }

    if (damage.rearWing > 0.18) {
      rearWingGroup.rotation.z = -damage.rearWing * 0.2;
      rearWingGroup.rotation.x = damage.rearWing * 0.16;
    } else {
      rearWingGroup.rotation.set(0, 0, 0);
    }

    // Active DRS flap opens when boosting
    rwDrs.rotation.x = boosting ? -0.18 : 0.26;

    // Rear blinking rain / ERS harvest LED strip
    const blink = isNightOrRain ? Math.sin(timeSec * 14) > 0 : boosting || braking;
    rainLightMat.color.setHex(boosting ? 0x22d3ee : blink ? 0xff1a1a : 0x450a0a);
  };

  const setGhostMode = (ghost: boolean) => {
    for (const m of liveryMaterials) {
      m.transparent = ghost;
      if ('opacity' in m) {
        (m as THREE.MeshStandardMaterial).opacity = ghost ? 0.42 : 1.0;
      }
    }
  };

  const dispose = () => {
    numberTexture.dispose();
    lcdTex.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((mat) => mat.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    root,
    bodyGroup,
    frontWingGroup,
    rearWingGroup,
    frontLeftPivot,
    frontRightPivot,
    wheels,
    steeringWheel,
    shiftLeds,
    rainLight,
    cockpitAnchor,
    tcamAnchor,
    leftMirrorGlass,
    rightMirrorGlass,
    contactShadow,
    liveryMaterials,
    numberTexture,
    updateVisuals,
    setGhostMode,
    dispose,
  };
}
