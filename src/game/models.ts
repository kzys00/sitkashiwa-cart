import * as THREE from 'three';
import { CAMPUS_BUILDINGS, CAMPUS_TREES, CAMPUS_ZONES } from './campus';
import { TIRE_CATALOG } from './catalog';
import {
  createBuildingFacadeTexture,
  createCheckeredTexture,
  createContactShadowTexture,
  createGrassFieldTexture,
  createGymFloorTexture,
  createItemBoxQuestionTexture,
  createPitHazardTexture,
  createPoolWaterTexture,
  createRedTrackTexture,
  createRoadTexture,
  createSandGroundTexture,
  createSignTexture,
  createTennisCourtTexture,
} from './textures';
import { type CourseDefinition, isNearBuilding, isSampleInGap } from './tracks';
import type { ChassisId, TireId } from './types';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface KartMeshRig {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelSpinMeshes: THREE.Object3D[];
  boostFlames: THREE.Mesh[];
  shadowDisc: THREE.Mesh;
  shieldGroup: THREE.Group;
  starRing: THREE.Mesh;
}

export function buildKartMesh(
  chassisId: ChassisId,
  tireId: TireId,
  playerColorHex: string,
  shadowTexture?: THREE.Texture
): KartMeshRig {
  const root = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const tireDef = TIRE_CATALOG[tireId];
  const wheelY = tireDef.radius;

  const paintMat = new THREE.MeshStandardMaterial({
    color: playerColorHex,
    roughness: 0.35,
    metalness: 0.25,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.55,
    metalness: 0.65,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#E2E8F0',
    roughness: 0.18,
    metalness: 0.9,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: '#0F172A',
    roughness: 0.85,
    metalness: 0.05,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: '#0EA5E9',
    roughness: 0.08,
    metalness: 0.85,
  });

  // 1. Primary Chassis Silhouette (骨格)
  const chassisY = wheelY + 0.12;
  if (chassisId === 'speedster') {
    const mainHull = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.36, 2.35), paintMat);
    mainHull.position.set(0, chassisY + 0.14, 0.05);
    mainHull.castShadow = true;
    bodyTiltGroup.add(mainHull);

    const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.0, 4), paintMat);
    noseCone.rotation.x = Math.PI * 0.5;
    noseCone.rotation.y = Math.PI * 0.25;
    noseCone.position.set(0, chassisY + 0.12, 1.45);
    bodyTiltGroup.add(noseCone);

    const frontWing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.42), darkMetalMat);
    frontWing.position.set(0, chassisY + 0.02, 1.52);
    bodyTiltGroup.add(frontWing);

    const rearWing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.45), paintMat);
    rearWing.position.set(0, chassisY + 0.72, -1.08);
    bodyTiltGroup.add(rearWing);
  } else if (chassisId === 'buggy') {
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.38, 2.05), paintMat);
    tub.position.set(0, chassisY + 0.22, 0);
    tub.castShadow = true;
    bodyTiltGroup.add(tub);

    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 10), chromeMat);
    bumper.rotation.z = Math.PI * 0.5;
    bumper.position.set(0, chassisY + 0.15, 1.15);
    bodyTiltGroup.add(bumper);

    const archGeo = new THREE.TorusGeometry(0.58, 0.06, 8, 14, Math.PI);
    const arch = new THREE.Mesh(archGeo, darkMetalMat);
    arch.position.set(0, chassisY + 0.45, -0.35);
    bodyTiltGroup.add(arch);
  } else if (chassisId === 'gt') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.44, 2.28), paintMat);
    body.position.set(0, chassisY + 0.16, 0);
    body.castShadow = true;
    bodyTiltGroup.add(body);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 2.38), darkMetalMat);
    splitter.position.set(0, chassisY - 0.02, 0);
    bodyTiltGroup.add(splitter);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.12, 0.36), darkMetalMat);
    spoiler.position.set(0, chassisY + 0.62, -1.05);
    bodyTiltGroup.add(spoiler);
  } else {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.34, 2.15), paintMat);
    frame.position.set(0, chassisY + 0.14, 0);
    frame.castShadow = true;
    bodyTiltGroup.add(frame);

    const sidePodL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 1.25), paintMat);
    sidePodL.position.set(0.76, chassisY + 0.12, -0.05);
    const sidePodR = sidePodL.clone();
    sidePodR.position.x = -0.76;
    bodyTiltGroup.add(sidePodL, sidePodR);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.55), paintMat);
    nose.position.set(0, chassisY + 0.16, 1.15);
    bodyTiltGroup.add(nose);
  }

  // 2. Seat, Steering Wheel, & Driver
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 0.55), seatMat);
  seat.position.set(0, chassisY + 0.42, -0.25);
  bodyTiltGroup.add(seat);

  const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.48, 8), darkMetalMat);
  steerCol.rotation.x = -0.55;
  steerCol.position.set(0, chassisY + 0.55, 0.48);
  bodyTiltGroup.add(steerCol);

  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 16), seatMat);
  steerWheel.rotation.x = -0.55;
  steerWheel.position.set(0, chassisY + 0.72, 0.36);
  bodyTiltGroup.add(steerWheel);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.46, 12), paintMat);
  torso.position.set(0, chassisY + 0.62, -0.15);
  torso.castShadow = true;
  bodyTiltGroup.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 14), paintMat);
  helmet.position.set(0, chassisY + 1.0, -0.12);
  helmet.castShadow = true;
  bodyTiltGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.22), visorMat);
  visor.position.set(0, chassisY + 1.0, 0.08);
  bodyTiltGroup.add(visor);

  // 3. Twin Exhausts & Boost Flames
  const boostFlames: THREE.Mesh[] = [];
  const exhaustGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.48, 10);
  const flameGeo = new THREE.ConeGeometry(0.11, 0.65, 10);
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#F97316',
    transparent: true,
    opacity: 0.9,
  });

  for (const sx of [-0.34, 0.34]) {
    const pipe = new THREE.Mesh(exhaustGeo, chromeMat);
    pipe.rotation.x = Math.PI * 0.42;
    pipe.position.set(sx, chassisY + 0.36, -1.18);
    bodyTiltGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.rotation.x = -Math.PI * 0.5;
    flame.position.set(sx, chassisY + 0.4, -1.55);
    flame.visible = false;
    bodyTiltGroup.add(flame);
    boostFlames.push(flame);
  }

  // 4. Four Articulated Wheels (タイヤ)
  const tireMat = new THREE.MeshStandardMaterial({
    color: tireDef.treadColor,
    roughness: 0.88,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: tireDef.rimColor,
    roughness: 0.25,
    metalness: 0.8,
  });

  const tireGeo = new THREE.CylinderGeometry(tireDef.radius, tireDef.radius, tireDef.width, 18);
  tireGeo.rotateZ(Math.PI * 0.5);
  const rimGeo = new THREE.CylinderGeometry(
    tireDef.radius * 0.55,
    tireDef.radius * 0.55,
    tireDef.width + 0.02,
    12
  );
  rimGeo.rotateZ(Math.PI * 0.5);

  const frontWheelPivots: THREE.Group[] = [];
  const wheelSpinMeshes: THREE.Object3D[] = [];

  const wheelPositions: Array<{ x: number; z: number; isFront: boolean }> = [
    { x: -0.88, z: 0.82, isFront: true },
    { x: 0.88, z: 0.82, isFront: true },
    { x: -0.92, z: -0.82, isFront: false },
    { x: 0.92, z: -0.82, isFront: false },
  ];

  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wheelY, wp.z);

    const spinGroup = new THREE.Group();
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = true;
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    spinGroup.add(tireMesh, rimMesh);

    if (tireId === 'offroad') {
      const lug = new THREE.Mesh(
        new THREE.BoxGeometry(tireDef.width + 0.03, tireDef.radius * 2.08, 0.14),
        tireMat
      );
      const lug2 = lug.clone();
      lug2.rotation.x = Math.PI * 0.5;
      spinGroup.add(lug, lug2);
    }

    pivot.add(spinGroup);
    root.add(pivot);
    wheelSpinMeshes.push(spinGroup);
    if (wp.isFront) {
      frontWheelPivots.push(pivot);
    }
  }

  // 5. Orbiting Chalkboard Eraser Shield (黒板消しバリア)
  const shieldGroup = new THREE.Group();
  shieldGroup.position.y = chassisY + 0.45;
  shieldGroup.visible = false;
  const feltMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.9 });
  const woodBackMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.6 });
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const eraser = new THREE.Group();
    const felt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), feltMat);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.24), woodBackMat);
    handle.position.y = 0.14;
    eraser.add(felt, handle);
    eraser.position.set(Math.cos(angle) * 1.9, 0, Math.sin(angle) * 1.9);
    eraser.rotation.y = -angle;
    shieldGroup.add(eraser);
  }
  root.add(shieldGroup);

  // 6. Golden Compass Invincibility Aura Ring (金のコンパス)
  const starRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.75, 0.11, 8, 28),
    new THREE.MeshBasicMaterial({ color: '#FACC15', transparent: true, opacity: 0.92 })
  );
  starRing.rotation.x = Math.PI * 0.5;
  starRing.position.y = chassisY + 0.25;
  starRing.visible = false;
  root.add(starRing);

  // 7. Radial Contact Shadow Disc
  const shadowGeo = new THREE.CircleGeometry(1.45, 24);
  shadowGeo.rotateX(-Math.PI * 0.5);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture ?? createContactShadowTexture(),
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.04;
  root.add(shadowDisc);

  return {
    root,
    bodyTiltGroup,
    frontWheelPivots,
    wheelSpinMeshes,
    boostFlames,
    shadowDisc,
    shieldGroup,
    starRing,
  };
}

export interface ItemBoxVisual {
  id: string;
  group: THREE.Group;
  cube: THREE.Mesh;
}

export interface BuiltCampusScene {
  worldGroup: THREE.Group;
  itemBoxes: ItemBoxVisual[];
  disposables: Array<{ dispose: () => void }>;
}

function buildRoadRibbonGeometry(course: CourseDefinition): THREE.BufferGeometry {
  const samples = course.samples;
  const n = samples.length;
  const hw = course.roadHalfWidth;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    if (i > 0) {
      const prev = samples[(i - 1) % n];
      accumDist += Math.hypot(s.x - prev.x, s.z - prev.z);
    }
    const lx = s.x - s.nx * hw;
    const lz = s.z - s.nz * hw;
    const rx = s.x + s.nx * hw;
    const rz = s.z + s.nz * hw;

    positions.push(lx, 0.045, lz, rx, 0.045, rz);
    normals.push(0, 1, 0, 0, 1, 0);
    const vCoord = accumDist / 16;
    uvs.push(0, vCoord, 1, vCoord);
  }

  for (let i = 0; i < n; i++) {
    // Open actual chasm holes where jump-over gaps sit!
    if (isSampleInGap(course, i) && isSampleInGap(course, (i + 1) % n)) {
      continue;
    }
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function buildCampusAndTrackScene(
  scene: THREE.Scene,
  course: CourseDefinition,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): BuiltCampusScene {
  const worldGroup = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackDisposable = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Bright natural sky & atmospheric horizon fog
  const skyColor = '#C2E0FA';
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.FogExp2(skyColor, 0.00175);

  const hemi = new THREE.HemisphereLight('#E0F2FE', '#4D7C0F', 0.92);
  worldGroup.add(hemi);

  const sun = new THREE.DirectionalLight('#FFF7ED', 1.7);
  sun.position.set(160, 210, 130);
  if (!isSoftwareGl) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 40;
    sun.shadow.camera.far = 650;
    sun.shadow.camera.left = -280;
    sun.shadow.camera.right = 280;
    sun.shadow.camera.top = 280;
    sun.shadow.camera.bottom = -280;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
  }
  worldGroup.add(sun);

  // Extended Campus Lawn Ground (1400m x 1400m so no floating edges)
  const groundGeo = trackDisposable(new THREE.PlaneGeometry(1400, 1400));
  groundGeo.rotateX(-Math.PI * 0.5);
  const groundMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: '#5C8D30',
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = !isSoftwareGl;
  worldGroup.add(groundMesh);

  // Distant 増尾城址公園 Forest Ridge & Sky Horizon Hills
  const hillMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#3F6E24', roughness: 0.95 }));
  const hillGeo = trackDisposable(new THREE.ConeGeometry(75, 28, 7));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(Math.cos(a) * 395, 11, Math.sin(a) * 395);
    hill.scale.set(1.4, 0.8 + (i % 3) * 0.35, 1.2);
    hill.rotation.y = a;
    worldGroup.add(hill);
  }

  // Campus Grounds, Red Running Track, Courts & Plazas
  const grassTex = trackDisposable(createGrassFieldTexture(maxAnisotropy));
  const redTrackTex = trackDisposable(createRedTrackTexture(maxAnisotropy));
  const sandTex = trackDisposable(createSandGroundTexture(maxAnisotropy));
  const tennisTex = trackDisposable(createTennisCourtTexture(maxAnisotropy));

  for (const zone of CAMPUS_ZONES) {
    const zGeo = trackDisposable(new THREE.PlaneGeometry(zone.width, zone.depth));
    zGeo.rotateX(-Math.PI * 0.5);

    let mat: THREE.MeshStandardMaterial;
    let yOffset = 0.02;
    if (zone.kind === 'grass') {
      mat = trackDisposable(new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.88 }));
    } else if (zone.kind === 'red_track') {
      mat = trackDisposable(new THREE.MeshStandardMaterial({ map: redTrackTex, roughness: 0.78 }));
      yOffset = 0.028;
    } else if (zone.kind === 'sand') {
      mat = trackDisposable(new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.95 }));
    } else if (zone.kind === 'tennis') {
      mat = trackDisposable(new THREE.MeshStandardMaterial({ map: tennisTex, roughness: 0.85 }));
    } else if (zone.kind === 'courtyard') {
      mat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.85 }));
    } else {
      mat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.88 }));
    }

    const mesh = new THREE.Mesh(zGeo, mat);
    mesh.position.set(zone.x, yOffset, zone.z);
    mesh.rotation.y = zone.rotY;
    mesh.receiveShadow = !isSoftwareGl;
    worldGroup.add(mesh);
  }

  // Tennis Court Nets & 第1グラウンド Backstop Fence
  const netMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.8 }));
  const fenceMetalMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.55, roughness: 0.4 }));
  for (let i = 0; i < 3; i++) {
    const net = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(16, 1.0, 0.15)), netMat);
    net.position.set(134 + i * 20, 0.55, -194);
    net.rotation.y = 0.12;
    worldGroup.add(net);
  }
  const backstop = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(24, 5.5, 0.4)), fenceMetalMat);
  backstop.position.set(-10, 2.75, -142);
  backstop.rotation.y = 0.5;
  worldGroup.add(backstop);

  // Black Asphalt Road Ribbon (split cleanly around jump gaps)
  const roadTex = trackDisposable(createRoadTexture(maxAnisotropy));
  const roadGeo = trackDisposable(buildRoadRibbonGeometry(course));
  const roadMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      map: roadTex,
      color: '#FFFFFF',
      roughness: 0.82,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = !isSoftwareGl;
  worldGroup.add(roadMesh);

  // Jump-Over Pit Chasms + Hazard Warning Lips + Pre-Gap Jump Arrows
  const hazardTex = trackDisposable(createPitHazardTexture(maxAnisotropy));
  const pitVoidMat = trackDisposable(new THREE.MeshBasicMaterial({ color: '#05070B' }));
  const pitEdgeMat = trackDisposable(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5 }));
  const chevronMat = trackDisposable(
    new THREE.MeshBasicMaterial({ color: '#FACC15', side: THREE.DoubleSide })
  );

  for (const gap of course.gaps) {
    const gGroup = new THREE.Group();
    gGroup.position.set(gap.x, 0, gap.z);
    gGroup.rotation.y = gap.rotY;

    // Deep dark chasm floor & side walls
    const pitBox = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(gap.width + 0.6, 5.5, gap.length)),
      pitVoidMat
    );
    pitBox.position.y = -2.72;
    gGroup.add(pitBox);

    // Bold hazard stripes on entry & landing lips
    const lipGeo = trackDisposable(new THREE.BoxGeometry(gap.width + 0.4, 0.14, 1.3));
    const entryLip = new THREE.Mesh(lipGeo, pitEdgeMat);
    entryLip.position.set(0, 0.05, -gap.length * 0.5 - 0.65);
    const exitLip = new THREE.Mesh(lipGeo, pitEdgeMat);
    exitLip.position.set(0, 0.05, gap.length * 0.5 + 0.65);
    gGroup.add(entryLip, exitLip);

    // Side abyss walls
    const wallGeo = trackDisposable(new THREE.BoxGeometry(0.45, 0.9, gap.length + 2.4));
    const wL = new THREE.Mesh(wallGeo, pitEdgeMat);
    wL.position.set(-gap.width * 0.5 - 0.25, 0.45, 0);
    const wR = wL.clone();
    wR.position.x = gap.width * 0.5 + 0.25;
    gGroup.add(wL, wR);

    // 2 bright jump indicator chevrons ahead of the pit
    for (const zOff of [-gap.length * 0.5 - 4.2, -gap.length * 0.5 - 7.8]) {
      const arrow = new THREE.Mesh(trackDisposable(new THREE.ConeGeometry(1.4, 2.2, 3)), chevronMat);
      arrow.rotation.x = Math.PI * 0.5;
      arrow.scale.set(1.6, 1.0, 0.12);
      arrow.position.set(0, 0.08, zOff);
      gGroup.add(arrow);
    }

    worldGroup.add(gGroup);
  }

  // Roadside Guardrail Fences (automatically omitted right next to buildings & gaps!)
  const fenceSegs: Array<{ x: number; z: number; rotY: number; len: number }> = [];
  const stepStride = 4;
  const nSamples = course.samples.length;
  for (let i = 0; i < nSamples; i += stepStride) {
    if (isSampleInGap(course, i) || isSampleInGap(course, (i + stepStride) % nSamples)) continue;
    const s1 = course.samples[i];
    const s2 = course.samples[(i + stepStride) % nSamples];
    for (const side of [-1, 1]) {
      const mx = ((s1.x + s2.x) * 0.5) + ((s1.nx + s2.nx) * 0.5) * side * (course.roadHalfWidth + 1.15);
      const mz = ((s1.z + s2.z) * 0.5) + ((s1.nz + s2.nz) * 0.5) * side * (course.roadHalfWidth + 1.15);
      // Skip fence where an actual school building wall stands beside the road
      if (isNearBuilding(course.id, mx, mz, 2.7)) continue;
      const dx = (s2.x + s2.nx * side * (course.roadHalfWidth + 1.15)) - (s1.x + s1.nx * side * (course.roadHalfWidth + 1.15));
      const dz = (s2.z + s2.nz * side * (course.roadHalfWidth + 1.15)) - (s1.z + s1.nz * side * (course.roadHalfWidth + 1.15));
      const segLen = Math.hypot(dx, dz);
      if (segLen > 0.5 && segLen < 24) {
        fenceSegs.push({ x: mx, z: mz, rotY: Math.atan2(dx, dz), len: segLen + 0.35 });
      }
    }
  }

  if (fenceSegs.length > 0) {
    const railGeo = trackDisposable(new THREE.BoxGeometry(0.28, 0.42, 1.0));
    const postGeo = trackDisposable(new THREE.BoxGeometry(0.26, 1.05, 0.26));
    const railMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.4, metalness: 0.35 }));
    const postMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.5, metalness: 0.5 }));

    const railsInst = new THREE.InstancedMesh(railGeo, railMat, fenceSegs.length);
    const postsInst = new THREE.InstancedMesh(postGeo, postMat, fenceSegs.length);
    const dummy = new THREE.Object3D();

    fenceSegs.forEach((seg, idx) => {
      dummy.position.set(seg.x, 0.72, seg.z);
      dummy.rotation.set(0, seg.rotY, 0);
      dummy.scale.set(1, 1, seg.len);
      dummy.updateMatrix();
      railsInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(seg.x, 0.52, seg.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postsInst.setMatrixAt(idx, dummy.matrix);
    });
    railsInst.instanceMatrix.needsUpdate = true;
    postsInst.instanceMatrix.needsUpdate = true;
    railsInst.computeBoundingSphere();
    postsInst.computeBoundingSphere();
    worldGroup.add(railsInst, postsInst);
  }

  // Start/Finish Checkered Line & Overhead Banner ("芝柏レースパーティ")
  const startS = course.samples[0];
  const startAngle = Math.atan2(startS.tx, startS.tz);
  const checkTex = trackDisposable(createCheckeredTexture(maxAnisotropy));
  const startLineGeo = trackDisposable(new THREE.PlaneGeometry(course.roadHalfWidth * 2, 3.4));
  startLineGeo.rotateX(-Math.PI * 0.5);
  const startLineMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      map: checkTex,
      roughness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const startLine = new THREE.Mesh(startLineGeo, startLineMat);
  startLine.position.set(startS.x, 0.065, startS.z);
  startLine.rotation.y = startAngle;
  worldGroup.add(startLine);

  const gantry = new THREE.Group();
  gantry.position.set(startS.x, 0, startS.z);
  gantry.rotation.y = startAngle;
  const pillarGeo = trackDisposable(new THREE.CylinderGeometry(0.42, 0.48, 9.6, 12));
  const pillarMat = trackDisposable(
    new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.4, metalness: 0.6 })
  );
  const pL = new THREE.Mesh(pillarGeo, pillarMat);
  pL.position.set(-course.roadHalfWidth - 0.6, 4.8, 0);
  const pR = new THREE.Mesh(pillarGeo, pillarMat);
  pR.position.set(course.roadHalfWidth + 0.6, 4.8, 0);
  const bannerTex = trackDisposable(createSignTexture('芝柏レースパーティ', '#0F172A', '#F8FAFC', '#F59E0B'));
  const bannerGeo = trackDisposable(new THREE.BoxGeometry(course.roadHalfWidth * 2 + 2.2, 2.3, 0.7));
  const bannerMat = trackDisposable(new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.4 }));
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(0, 8.9, 0);
  gantry.add(pL, pR, banner);
  worldGroup.add(gantry);

  // Detailed Campus Buildings (Faithful Shibaura Kashiwa Architecture)
  const gymFloorTex = trackDisposable(createGymFloorTexture(maxAnisotropy));
  const poolTex = trackDisposable(createPoolWaterTexture(maxAnisotropy));
  const trimMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.4 }));
  const glassMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#38BDF8', roughness: 0.14, metalness: 0.65 }));
  const greenRoofMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#4D7C0F', roughness: 0.9 }));
  const woodMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#92400E', roughness: 0.8 }));

  for (const b of CAMPUS_BUILDINGS) {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);
    bGroup.rotation.y = b.rotY;

    const facadeTex = trackDisposable(createBuildingFacadeTexture(b.color, maxAnisotropy));
    const wallMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        map: facadeTex,
        color: '#FFFFFF',
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    const roofMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: b.roofColor,
        roughness: 0.5,
        metalness: 0.25,
      })
    );

    if (course.id === 'inner' && b.allowInnerPassThrough && b.passThroughHalfWidth) {
      // 大体育館 in Course 2: Wide open basketball arena with overhead truss ceiling & hoops!
      const wingWidth = (b.width - b.passThroughHalfWidth * 2) * 0.5;
      const offset = b.passThroughHalfWidth + wingWidth * 0.5;
      const wingGeo = trackDisposable(new THREE.BoxGeometry(wingWidth, b.height, b.depth));

      const wingL = new THREE.Mesh(wingGeo, wallMat);
      wingL.position.set(-offset, b.height * 0.5, 0);
      wingL.castShadow = !isSoftwareGl;
      wingL.receiveShadow = !isSoftwareGl;

      const wingR = new THREE.Mesh(wingGeo, wallMat);
      wingR.position.set(offset, b.height * 0.5, 0);
      wingR.castShadow = !isSoftwareGl;
      wingR.receiveShadow = !isSoftwareGl;

      // Gabled pitched gym roof overhead
      const roofShape = new THREE.Shape();
      roofShape.moveTo(-b.width * 0.52, 0);
      roofShape.lineTo(0, 5.5);
      roofShape.lineTo(b.width * 0.52, 0);
      roofShape.closePath();
      const gableGeo = trackDisposable(new THREE.ExtrudeGeometry(roofShape, { depth: b.depth + 2, bevelEnabled: false }));
      gableGeo.translate(0, b.height, -(b.depth + 2) * 0.5);
      const roofMesh = new THREE.Mesh(gableGeo, roofMat);
      roofMesh.castShadow = !isSoftwareGl;

      const courtGeo = trackDisposable(new THREE.PlaneGeometry(b.passThroughHalfWidth * 2, b.depth));
      courtGeo.rotateX(-Math.PI * 0.5);
      const courtMat = trackDisposable(new THREE.MeshStandardMaterial({ map: gymFloorTex, roughness: 0.45 }));
      const courtMesh = new THREE.Mesh(courtGeo, courtMat);
      courtMesh.position.set(0, 0.052, 0);

      // Interior Basketball Backboards flanking the lane
      const boardGeo = trackDisposable(new THREE.BoxGeometry(0.2, 1.4, 2.2));
      const bL = new THREE.Mesh(boardGeo, netMat);
      bL.position.set(-b.passThroughHalfWidth + 0.6, 3.6, 0);
      const bR = bL.clone();
      bR.position.x = b.passThroughHalfWidth - 0.6;
      bGroup.add(wingL, wingR, roofMesh, courtMesh, bL, bR);
    } else if (b.style === 'pool') {
      // Multi-lane Swimming Pool + Diving Blocks + Attached South Triangular Plaza
      const deck = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width, 1.2, b.depth)), trimMat);
      deck.position.y = 0.6;
      const water = new THREE.Mesh(
        trackDisposable(new THREE.PlaneGeometry(b.width - 4, b.depth - 5)),
        trackDisposable(new THREE.MeshStandardMaterial({ map: poolTex, roughness: 0.14, metalness: 0.25 }))
      );
      water.rotation.x = -Math.PI * 0.5;
      water.position.y = 1.24;
      const canopy = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width * 0.88, 4.2, 6)), roofMat);
      canopy.position.set(0, 2.7, -b.depth * 0.36);

      // Triangular courtyard deck matching the campus map right beside pool!
      const triShape = new THREE.Shape();
      triShape.moveTo(-b.width * 0.48, 0);
      triShape.lineTo(b.width * 0.48, 0);
      triShape.lineTo(-b.width * 0.1, 18);
      triShape.closePath();
      const triGeo = trackDisposable(new THREE.ExtrudeGeometry(triShape, { depth: 0.4, bevelEnabled: false }));
      triGeo.rotateX(Math.PI * 0.5);
      const triPlaza = new THREE.Mesh(triGeo, trackDisposable(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.85 })));
      triPlaza.position.set(0, 0.45, b.depth * 0.5 + 1);
      bGroup.add(deck, water, canopy, triPlaza);
    } else if (b.style === 'gate') {
      // 正門: Twin stone gate pillars + metallic arch plaque + side brick wings
      const pGeo = trackDisposable(new THREE.BoxGeometry(2.6, 5.5, 2.6));
      const p1 = new THREE.Mesh(pGeo, trimMat);
      p1.position.set(0, 2.75, -8.5);
      const p2 = p1.clone();
      p2.position.z = 8.5;
      const wallLow = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(1.4, 2.2, 6)), roofMat);
      wallLow.position.set(0, 1.1, -13);
      const wallLow2 = wallLow.clone();
      wallLow2.position.z = 13;
      const gateSign = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.4, 1.5, 9)),
        trackDisposable(new THREE.MeshBasicMaterial({ map: trackDisposable(createSignTexture('正門 · 芝浦工大柏', '#0F172A', '#F8FAFC', '#0EA5E9')) }))
      );
      gateSign.position.set(0, 4.4, -8.5);
      bGroup.add(p1, p2, wallLow, wallLow2, gateSign);
    } else if (b.style === 'bus_stop') {
      // バス停: Glass shelter canopy + route sign pole
      const shelter = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(4.5, 3.6, 12)), glassMat);
      shelter.position.y = 1.8;
      const roof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(6.2, 0.45, 14)), roofMat);
      roof.position.y = 3.8;
      const pole = new THREE.Mesh(trackDisposable(new THREE.CylinderGeometry(0.14, 0.14, 4.5, 8)), trimMat);
      pole.position.set(3.2, 2.25, 4);
      const disc = new THREE.Mesh(trackDisposable(new THREE.CylinderGeometry(0.7, 0.7, 0.18, 12)), roofMat);
      disc.rotation.z = Math.PI * 0.5;
      disc.position.set(3.2, 4.1, 4);
      bGroup.add(shelter, roof, pole, disc);
    } else {
      // Main Architectural Building Group
      const plinth = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width + 1.0, 1.1, b.depth + 1.0)), trimMat);
      plinth.position.y = 0.55;
      const body = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width, b.height, b.depth)), wallMat);
      body.position.y = b.height * 0.5 + 0.5;
      body.castShadow = !isSoftwareGl;
      body.receiveShadow = !isSoftwareGl;
      bGroup.add(plinth, body);

      if (b.style === 'chuo') {
        // 中央棟・売店: Lush rooftop garden + 売店 awning + mechanical penthouse
        const roof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width + 1.2, 0.9, b.depth + 1.2)), roofMat);
        roof.position.y = b.height + 0.9;
        const garden = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width * 0.55, 0.35, b.depth * 0.62)), greenRoofMat);
        garden.position.set(-10, b.height + 1.5, 0);
        const penthouse = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(16, 3.8, 10)), trimMat);
        penthouse.position.set(20, b.height + 3.0, 0);
        const baiten = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(18, 5.5, 9)), wallMat);
        baiten.position.set(22, 3.2, -b.depth * 0.5 - 3.5);
        const baitenRoof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(18.6, 0.5, 9.6)), roofMat);
        baitenRoof.position.set(22, 6.1, -b.depth * 0.5 - 3.5);
        bGroup.add(roof, garden, penthouse, baiten, baitenRoof);
      } else if (b.style === 'library' || b.style === 'cafeteria') {
        // 図書館 / カフェテリア: Ribbed arched barrel-vault roof + side terrace/stairs
        const vaultGeo = trackDisposable(
          new THREE.CylinderGeometry(b.depth * 0.52, b.depth * 0.52, b.width + 0.8, 18, 1, false, 0, Math.PI)
        );
        vaultGeo.rotateZ(Math.PI * 0.5);
        const vault = new THREE.Mesh(vaultGeo, roofMat);
        vault.position.y = b.height + 0.4;
        bGroup.add(vault);
        if (b.style === 'library') {
          const stairTower = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(4.5, b.height * 0.85, 8)), trimMat);
          stairTower.position.set(-b.width * 0.5 - 2.0, b.height * 0.42, 0);
          bGroup.add(stairTower);
        } else {
          const terrace = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width * 0.9, 0.8, 7)), woodMat);
          terrace.position.set(0, 0.4, -b.depth * 0.5 - 3.2);
          bGroup.add(terrace);
        }
      } else if (b.style === 'hall') {
        // ホール棟: 3 skylight ridges + exterior fire-escape stairwell
        const roof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width + 1.4, 1.0, b.depth + 1.4)), roofMat);
        roof.position.y = b.height + 0.9;
        bGroup.add(roof);
        for (const sx of [-12, 0, 12]) {
          const sky = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(7, 2.2, 10)), glassMat);
          sky.position.set(sx, b.height + 2.2, 0);
          bGroup.add(sky);
        }
        const stairs = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(5, b.height, 6)), trimMat);
        stairs.position.set(-b.width * 0.5 - 2.2, b.height * 0.5, 4);
        bGroup.add(stairs);
      } else if (b.style === 'koukou') {
        // 高校棟・自習室: Architectural horizontal louvers + protruding 自習室 glass bay
        const roof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width + 1.4, 1.0, b.depth + 1.4)), roofMat);
        roof.position.y = b.height + 0.9;
        const jishuBay = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(24, b.height * 0.7, 4.5)), wallMat);
        jishuBay.position.set(6, b.height * 0.45, b.depth * 0.5 + 1.8);
        const jishuRoof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(24.6, 0.5, 5.0)), roofMat);
        jishuRoof.position.set(6, b.height * 0.8 + 0.3, b.depth * 0.5 + 1.8);
        const louver = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width * 0.94, 0.55, b.depth + 1.8)), trimMat);
        louver.position.y = b.height * 0.55;
        bGroup.add(roof, jishuBay, jishuRoof, louver);
      } else if (b.style === 'kyudo') {
        // 弓道場: Pitched traditional Japanese roof + open timber beams + archery lawn
        const roofShape = new THREE.Shape();
        roofShape.moveTo(-b.width * 0.56, 0);
        roofShape.lineTo(0, 4.2);
        roofShape.lineTo(b.width * 0.56, 0);
        roofShape.closePath();
        const kRoofGeo = trackDisposable(new THREE.ExtrudeGeometry(roofShape, { depth: b.depth + 2.5, bevelEnabled: false }));
        kRoofGeo.translate(0, b.height + 0.4, -(b.depth + 2.5) * 0.5);
        const kRoof = new THREE.Mesh(kRoofGeo, roofMat);
        const dojoBeam = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width + 1.2, 1.2, b.depth + 1.2)), woodMat);
        dojoBeam.position.y = b.height;
        bGroup.add(kRoof, dojoBeam);
      } else if (b.style === 'gym') {
        // 小体育館: Gabled pitched roof
        const roofShape = new THREE.Shape();
        roofShape.moveTo(-b.width * 0.53, 0);
        roofShape.lineTo(0, 4.4);
        roofShape.lineTo(b.width * 0.53, 0);
        roofShape.closePath();
        const gRoofGeo = trackDisposable(new THREE.ExtrudeGeometry(roofShape, { depth: b.depth + 1.6, bevelEnabled: false }));
        gRoofGeo.translate(0, b.height + 0.4, -(b.depth + 1.6) * 0.5);
        const gRoof = new THREE.Mesh(gRoofGeo, roofMat);
        bGroup.add(gRoof);
      } else {
        const roof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(b.width + 1.4, 1.0, b.depth + 1.4)), roofMat);
        roof.position.y = b.height + 0.9;
        bGroup.add(roof);
      }

      // Sign plaque on front wall
      const labelTex = trackDisposable(createSignTexture(b.label, '#1E293B', '#F8FAFC', '#38BDF8'));
      const signGeo = trackDisposable(new THREE.PlaneGeometry(Math.min(13, b.width * 0.55), 2.5));
      const signMat = trackDisposable(new THREE.MeshBasicMaterial({ map: labelTex }));
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(0, Math.min(b.height - 1.5, 6.8), b.depth * 0.5 + 0.14);
      bGroup.add(sign);
    }

    worldGroup.add(bGroup);
  }

  // Elevated Campus Skybridges (渡り廊下) with high kart clearance (y = 6.8m..9.8m)
  const skybridges: Array<{ x1: number; z1: number; x2: number; z2: number; width: number }> = [
    { x1: -32, z1: -3, x2: -28, z2: -84, width: 4.5 },  // 中央棟 <-> カフェテリア
    { x1: -8, z1: -98, x2: 58, z2: -128, width: 4.5 },  // カフェテリア <-> 大体育館
    { x1: 8, z1: 8, x2: 42, z2: -6, width: 5.0 },       // 中央棟 <-> 高校棟
    { x1: 68, z1: -42, x2: 80, z2: -112, width: 5.0 },  // 高校棟 <-> 大体育館
  ];
  const bridgeMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.45 }));
  for (const sb of skybridges) {
    const dx = sb.x2 - sb.x1;
    const dz = sb.z2 - sb.z1;
    const len = Math.hypot(dx, dz);
    const bridge = new THREE.Group();
    bridge.position.set((sb.x1 + sb.x2) * 0.5, 8.2, (sb.z1 + sb.z2) * 0.5);
    bridge.rotation.y = Math.atan2(dx, dz);

    const floor = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(sb.width, 0.7, len)), bridgeMat);
    floor.position.y = -1.3;
    const glassWall = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(sb.width - 0.3, 2.2, len)), glassMat);
    const roof = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(sb.width + 0.4, 0.45, len + 0.4)), trimMat);
    roof.position.y = 1.3;
    bridge.add(floor, glassWall, roof);
    worldGroup.add(bridge);
  }

  // Instanced Campus Trees (増尾城址公園 & campus greenery)
  const trunkGeo = trackDisposable(new THREE.CylinderGeometry(0.45, 0.65, 4.2, 8));
  trunkGeo.translate(0, 2.1, 0);
  const trunkMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#78350F', roughness: 0.9 }));
  const crownGeo = trackDisposable(new THREE.ConeGeometry(2.6, 6.4, 9));
  crownGeo.translate(0, 6.4, 0);
  const crownMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.85 }));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, CAMPUS_TREES.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, CAMPUS_TREES.length);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  CAMPUS_TREES.forEach((tree, i) => {
    const sc = tree.scale * (0.92 + ((i * 37) % 17) * 0.01);
    dummy.position.set(tree.x, 0, tree.z);
    dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crowns.setMatrixAt(i, dummy.matrix);

    cTmp.setHSL(0.32 + ((i % 5) - 2) * 0.015, 0.58, 0.2 + (i % 3) * 0.03);
    crowns.setColorAt(i, cTmp);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  worldGroup.add(trunks, crowns);

  // Jump Ramps
  const rampDeckMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#D97706',
      emissiveIntensity: 0.45,
      roughness: 0.35,
    })
  );
  const rampSideMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.6 }));

  for (const r of course.ramps) {
    const rGroup = new THREE.Group();
    rGroup.position.set(r.x, 0, r.z);
    rGroup.rotation.y = r.rotY;

    const shape = new THREE.Shape();
    shape.moveTo(-r.length * 0.5, 0);
    shape.lineTo(r.length * 0.5, 0);
    shape.lineTo(r.length * 0.5, r.height);
    shape.closePath();

    const rampGeo = trackDisposable(new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false }));
    rampGeo.rotateY(-Math.PI * 0.5);
    rampGeo.translate(r.width * 0.5, 0, 0);
    rGroup.add(new THREE.Mesh(rampGeo, rampDeckMat));

    const railGeo = trackDisposable(new THREE.BoxGeometry(0.3, r.height + 0.25, r.length));
    const railL = new THREE.Mesh(railGeo, rampSideMat);
    railL.position.set(-r.width * 0.5 - 0.15, (r.height + 0.25) * 0.5, 0);
    const railR = railL.clone();
    railR.position.x = r.width * 0.5 + 0.15;
    rGroup.add(railL, railR);

    worldGroup.add(rGroup);
  }

  // Track Obstacles
  const busYellowMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.35 }));
  const busGlassMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.15 }));
  const barrierOrangeMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#EA580C', roughness: 0.55 }));
  const barrierWhiteMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.6 }));

  for (const obs of course.obstacles) {
    const oGroup = new THREE.Group();
    oGroup.position.set(obs.x, 0, obs.z);
    oGroup.rotation.y = obs.rotY;

    if (obs.kind === 'bus') {
      const body = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(2.6, 2.5, 5.2)), busYellowMat);
      body.position.y = 1.65;
      body.castShadow = !isSoftwareGl;
      const win = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(2.68, 0.85, 4.4)), busGlassMat);
      win.position.y = 2.15;
      const wheelGeo = trackDisposable(new THREE.CylinderGeometry(0.55, 0.55, 2.8, 12));
      wheelGeo.rotateZ(Math.PI * 0.5);
      const w1 = new THREE.Mesh(wheelGeo, busGlassMat);
      w1.position.set(0, 0.55, 1.5);
      const w2 = w1.clone();
      w2.position.z = -1.5;
      oGroup.add(body, win, w1, w2);
    } else if (obs.kind === 'barrier') {
      const base = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(4.2, 0.8, 1.1)), barrierWhiteMat);
      base.position.y = 0.4;
      const top = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(4.4, 0.6, 0.45)), barrierOrangeMat);
      top.position.y = 1.15;
      oGroup.add(base, top);
    } else {
      const coneGeo = trackDisposable(new THREE.ConeGeometry(0.45, 1.35, 10));
      for (const [cx, cz] of [
        [-1.0, -0.7],
        [1.0, -0.7],
        [-0.7, 0.8],
        [0.7, 0.8],
      ]) {
        const cone = new THREE.Mesh(coneGeo, barrierOrangeMat);
        cone.position.set(cx, 0.68, cz);
        oGroup.add(cone);
      }
    }
    worldGroup.add(oGroup);
  }

  // Rotating '?' Item Boxes
  const boxTex = trackDisposable(createItemBoxQuestionTexture());
  const boxGeo = trackDisposable(new THREE.BoxGeometry(1.45, 1.45, 1.45));
  const boxMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      map: boxTex,
      emissive: '#F59E0B',
      emissiveIntensity: 0.25,
      roughness: 0.2,
      metalness: 0.2,
    })
  );
  const shadowTex = trackDisposable(createContactShadowTexture());
  const boxShadowGeo = trackDisposable(new THREE.CircleGeometry(1.05, 16));
  boxShadowGeo.rotateX(-Math.PI * 0.5);
  const boxShadowMat = trackDisposable(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );

  const itemBoxes: ItemBoxVisual[] = course.itemBoxCoords.map((pt, idx) => {
    const g = new THREE.Group();
    g.position.set(pt.x, 0, pt.z);
    const cube = new THREE.Mesh(boxGeo, boxMat);
    cube.position.y = 1.35;
    const sh = new THREE.Mesh(boxShadowGeo, boxShadowMat);
    sh.position.y = 0.055;
    g.add(cube, sh);
    worldGroup.add(g);
    return { id: `box_${idx}`, group: g, cube };
  });

  scene.add(worldGroup);
  return { worldGroup, itemBoxes, disposables };
}

export function buildHazardMesh(type: 'nerikeshi' | 'pencil'): THREE.Group {
  const group = new THREE.Group();
  if (type === 'nerikeshi') {
    const mat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.92, metalness: 0.02 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), mat);
    core.scale.set(1.25, 0.55, 1.15);
    core.position.y = 0.28;
    const lobe1 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat);
    lobe1.scale.set(1.2, 0.65, 0.9);
    lobe1.position.set(0.45, 0.22, 0.25);
    const lobe2 = lobe1.clone();
    lobe2.position.set(-0.42, 0.2, -0.2);
    group.add(core, lobe1, lobe2);
  } else {
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.45 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#FDE68A', roughness: 0.8 });
    const leadMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.7 });
    const ferruleMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.25, metalness: 0.85 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: '#FB7185', roughness: 0.75 });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.2, 6), bodyMat);
    shaft.rotation.z = Math.PI * 0.5;
    shaft.position.y = 0.26;

    const wood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 6), woodMat);
    wood.rotation.z = -Math.PI * 0.5;
    wood.position.set(1.37, 0.26, 0);

    const lead = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), leadMat);
    lead.rotation.z = -Math.PI * 0.5;
    lead.position.set(1.62, 0.26, 0);

    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.22, 12), ferruleMat);
    ferrule.rotation.z = Math.PI * 0.5;
    ferrule.position.set(-1.21, 0.26, 0);

    const pinkCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.28, 12), pinkMat);
    pinkCap.rotation.z = Math.PI * 0.5;
    pinkCap.position.set(-1.45, 0.26, 0);

    group.add(shaft, wood, lead, ferrule, pinkCap);
  }
  return group;
}

export function buildProjectileMesh(type: 'eraser' | 'ruler' = 'eraser'): THREE.Group {
  const group = new THREE.Group();
  if (type === 'ruler') {
    // 三角定規: Spinning translucent cyan triangle set-square
    const shape = new THREE.Shape();
    shape.moveTo(-0.85, -0.7);
    shape.lineTo(0.85, -0.7);
    shape.lineTo(-0.85, 0.95);
    shape.closePath();

    const hole = new THREE.Path();
    hole.moveTo(-0.48, -0.36);
    hole.lineTo(0.24, -0.36);
    hole.lineTo(-0.48, 0.36);
    hole.closePath();
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false });
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshStandardMaterial({
      color: '#06B6D4',
      emissive: '#0891B2',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.85,
      roughness: 0.18,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.08;
    group.add(mesh);
    return group;
  }

  // 消しゴム
  const rubberMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.85 });
  const blueMat = new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.5 });

  const rubber = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 1.55), rubberMat);
  const sleeveBlue = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.52, 0.55), blueMat);
  sleeveBlue.position.z = -0.15;
  const sleeveBlack = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.52, 0.35), darkMat);
  sleeveBlack.position.z = 0.28;

  group.add(rubber, sleeveBlue, sleeveBlack);
  return group;
}
