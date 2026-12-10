import * as THREE from 'three';
import { getCampusDataForCourse, ULTRA_SENSHU_OFFSET } from './campus';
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
  createSenshuOvalTexture,
  createSignTexture,
  createTennisCourtTexture,
  getCarbonFiberTexture,
  getLiveryNumberTexture,
  getTireTreadTexture,
} from './textures';
import {
  type CourseDefinition,
  getNearestTrackInfo,
  isNearBuilding,
  isPropClearOfTrack,
  isSampleInGap,
} from './tracks';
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

export function disposeObject3D(root: THREE.Object3D): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.shared && !seenGeos.has(mesh.geometry)) {
      seenGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const m of mats) {
      if (!m.userData?.shared && !seenMats.has(m)) {
        seenMats.add(m);
        m.dispose();
      }
    }
  });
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

function makeCenteredExtrude(
  points: Array<[number, number]>,
  width: number,
  bevelSize = 0.045,
  bevelThickness = 0.045
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, width - bevelSize * 2),
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // Map shape X -> world +Z, shape Y -> world +Y, extrude depth -> world X centered
  geo.rotateY(-Math.PI * 0.5);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    geo.translate(-cx, 0, 0);
  }
  return geo;
}

export function buildKartMesh(
  chassisId: ChassisId,
  tireId: TireId,
  playerColorHex: string,
  shadowTexture?: THREE.Texture,
  castShadows = true
): KartMeshRig {
  const root = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const tireDef = TIRE_CATALOG[tireId];
  const wheelY = tireDef.radius;
  const chassisY = wheelY + 0.1;

  // Crisp Automotive PBR Materials
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: playerColorHex,
    roughness: 0.28,
    metalness: 0.35,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
  });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: playerColorHex,
    roughness: 0.2,
    metalness: 0.3,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const accentStripeMat = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    roughness: 0.32,
    metalness: 0.2,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: getCarbonFiberTexture(),
    color: '#FFFFFF',
    roughness: 0.42,
    metalness: 0.35,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.48,
    metalness: 0.72,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#E2E8F0',
    roughness: 0.14,
    metalness: 0.92,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: '#0F172A',
    roughness: 0.88,
    metalness: 0.05,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: '#0369A1',
    roughness: 0.05,
    metalness: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const brakeCaliperMat = new THREE.MeshStandardMaterial({
    color: '#EF4444',
    roughness: 0.35,
    metalness: 0.45,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#FEF9C3',
    emissive: '#FEF08A',
    emissiveIntensity: 1.4,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#DC2626',
    emissive: '#EF4444',
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const numberDecalMat = new THREE.MeshStandardMaterial({
    map: getLiveryNumberTexture(),
    roughness: 0.35,
  });

  // Lower Floorpan & Tubular Frame Rails (common foundation)
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 2.18), carbonMat);
  floorPan.position.set(0, chassisY + 0.02, 0.04);
  floorPan.castShadow = castShadows;
  bodyTiltGroup.add(floorPan);

  // Suspension Wishbone Struts connecting chassis to each wheel hub
  const armGeo = new THREE.BoxGeometry(0.62, 0.055, 0.085);
  for (const [ax, az] of [
    [-0.58, 0.84],
    [0.58, 0.84],
    [-0.6, -0.82],
    [0.6, -0.82],
  ]) {
    const armUpper = new THREE.Mesh(armGeo, darkMetalMat);
    armUpper.position.set(ax, wheelY + 0.07, az);
    armUpper.rotation.z = ax < 0 ? -0.14 : 0.14;
    const armLower = new THREE.Mesh(armGeo, darkMetalMat);
    armLower.position.set(ax, wheelY - 0.04, az);
    armLower.rotation.z = ax < 0 ? 0.08 : -0.08;
    bodyTiltGroup.add(armUpper, armLower);
  }

  // 1. Sculpted Aerodynamic Chassis Silhouette (骨格)
  if (chassisId === 'speedster') {
    // カシワ・アロー: Tapered F1-style monocoque, aero wings, undercut sidepods, & roll-hoop airbox
    const monoGeo = makeCenteredExtrude(
      [
        [-1.12, 0.06],
        [0.45, 0.06],
        [1.56, 0.12],
        [1.58, 0.24],
        [0.65, 0.42],
        [-0.08, 0.44],
        [-0.45, 0.68],
        [-1.02, 0.48],
      ],
      0.72,
      0.05,
      0.05
    );
    const monocoque = new THREE.Mesh(monoGeo, paintMat);
    monocoque.position.y = chassisY;
    monocoque.castShadow = castShadows;
    bodyTiltGroup.add(monocoque);

    // Racing stripe & number plate on nose
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.95), accentStripeMat);
    stripe.position.set(0, chassisY + 0.33, 0.95);
    stripe.rotation.x = 0.2;
    bodyTiltGroup.add(stripe);

    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), numberDecalMat);
    plate.rotation.x = -Math.PI * 0.42;
    plate.position.set(0, chassisY + 0.29, 1.15);
    bodyTiltGroup.add(plate);

    // Multi-element Front Wing + Endplates
    const frontMainPlane = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.06, 0.36), carbonMat);
    frontMainPlane.position.set(0, chassisY + 0.02, 1.56);
    const frontFlap = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 0.16), paintMat);
    frontFlap.position.set(0, chassisY + 0.08, 1.44);
    frontFlap.rotation.x = 0.28;
    bodyTiltGroup.add(frontMainPlane, frontFlap);

    for (const sx of [-0.88, 0.88]) {
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.44), paintMat);
      endPlate.position.set(sx, chassisY + 0.08, 1.54);
      bodyTiltGroup.add(endPlate);
    }

    // Undercut Sidepods with radiator intakes
    const podGeo = makeCenteredExtrude(
      [
        [-0.86, 0.08],
        [0.42, 0.08],
        [0.48, 0.32],
        [-0.3, 0.38],
        [-0.88, 0.24],
      ],
      0.32,
      0.04,
      0.04
    );
    for (const sx of [-0.52, 0.52]) {
      const pod = new THREE.Mesh(podGeo, paintMat);
      pod.position.set(sx, chassisY, 0.02);
      pod.castShadow = castShadows;
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.08), seatMat);
      intake.position.set(sx, chassisY + 0.22, 0.47);
      bodyTiltGroup.add(pod, intake);
    }

    // Overhead Roll-Hoop Airbox + Dual-Plane Rear Wing
    const airbox = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.42, 10), paintMat);
    airbox.position.set(0, chassisY + 0.85, -0.35);
    const pylonGeo = new THREE.BoxGeometry(0.06, 0.46, 0.24);
    for (const sx of [-0.3, 0.3]) {
      const py = new THREE.Mesh(pylonGeo, carbonMat);
      py.position.set(sx, chassisY + 0.64, -1.04);
      py.rotation.x = -0.15;
      bodyTiltGroup.add(py);
    }
    const rearWingMain = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.06, 0.38), carbonMat);
    rearWingMain.position.set(0, chassisY + 0.88, -1.1);
    rearWingMain.rotation.x = 0.12;
    const rearWingFlap = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.05, 0.18), paintMat);
    rearWingFlap.position.set(0, chassisY + 0.96, -1.24);
    rearWingFlap.rotation.x = 0.34;
    bodyTiltGroup.add(airbox, rearWingMain, rearWingFlap);
    for (const sx of [-0.83, 0.83]) {
      const rEnd = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.48), paintMat);
      rEnd.position.set(sx, chassisY + 0.84, -1.12);
      bodyTiltGroup.add(rEnd);
    }
  } else if (chassisId === 'buggy') {
    // グラウンドバギー: Sloped buggy tub, tubular roll-cage, roof rally bar & skid plate
    const buggyGeo = makeCenteredExtrude(
      [
        [-1.06, 0.12],
        [0.82, 0.08],
        [1.26, 0.22],
        [1.18, 0.42],
        [0.45, 0.48],
        [-0.4, 0.56],
        [-1.08, 0.46],
      ],
      1.16,
      0.06,
      0.05
    );
    const buggyHull = new THREE.Mesh(buggyGeo, paintMat);
    buggyHull.position.y = chassisY;
    buggyHull.castShadow = castShadows;
    bodyTiltGroup.add(buggyHull);

    // Front aluminum skid plate & tubular bull-bar
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 0.48), chromeMat);
    skid.position.set(0, chassisY + 0.1, 1.15);
    skid.rotation.x = -0.38;
    const bullBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.24, 10), chromeMat);
    bullBar.rotation.z = Math.PI * 0.5;
    bullBar.position.set(0, chassisY + 0.28, 1.26);
    bodyTiltGroup.add(skid, bullBar);

    // Tubular Roll-Cage (TubeGeometry over driver!)
    for (const sx of [-0.46, 0.46]) {
      const cageCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, chassisY + 0.42, 0.54),
        new THREE.Vector3(sx * 0.88, chassisY + 1.26, 0.18),
        new THREE.Vector3(sx * 0.88, chassisY + 1.28, -0.42),
        new THREE.Vector3(sx * 0.95, chassisY + 0.48, -0.96),
      ]);
      const cageTube = new THREE.Mesh(new THREE.TubeGeometry(cageCurve, 14, 0.045, 8, false), darkMetalMat);
      cageTube.castShadow = castShadows;
      bodyTiltGroup.add(cageTube);
    }
    const roofCross = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.88, 8), darkMetalMat);
    roofCross.rotation.z = Math.PI * 0.5;
    roofCross.position.set(0, chassisY + 1.27, 0.1);
    const roofCrossRear = roofCross.clone();
    roofCrossRear.position.z = -0.4;
    bodyTiltGroup.add(roofCross, roofCrossRear);

    // Roof Rally Light Pods
    for (const lx of [-0.26, 0, 0.26]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 10), darkMetalMat);
      pod.rotation.x = Math.PI * 0.5;
      pod.position.set(lx, chassisY + 1.33, 0.16);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 10), headlightMat);
      lens.position.set(lx, chassisY + 1.33, 0.225);
      bodyTiltGroup.add(pod, lens);
    }

    // Flared Side Wheel Fenders
    for (const sx of [-0.7, 0.7]) {
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 1.35), darkMetalMat);
      fender.position.set(sx, chassisY + 0.34, 0.02);
      bodyTiltGroup.add(fender);
    }
  } else if (chassisId === 'gt') {
    // シバウラGT: Muscular widebody GT sport chassis, carbon splitter, hood scoop & GT wing
    const gtGeo = makeCenteredExtrude(
      [
        [-1.16, 0.06],
        [1.15, 0.06],
        [1.36, 0.18],
        [1.24, 0.38],
        [0.52, 0.46],
        [-0.36, 0.52],
        [-1.12, 0.5],
      ],
      1.36,
      0.065,
      0.065
    );
    const gtBody = new THREE.Mesh(gtGeo, paintMat);
    gtBody.position.y = chassisY;
    gtBody.castShadow = castShadows;
    bodyTiltGroup.add(gtBody);

    // Twin Hood Racing Stripes + Hood Vent
    for (const sx of [-0.14, 0.14]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.85), accentStripeMat);
      stripe.position.set(sx, chassisY + 0.43, 0.85);
      stripe.rotation.x = 0.14;
      bodyTiltGroup.add(stripe);
    }
    const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.38), carbonMat);
    hoodScoop.position.set(0, chassisY + 0.46, 0.64);

    // Full Carbon Front Splitter & Side Skirts + Rear Diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 2.52), carbonMat);
    splitter.position.set(0, chassisY + 0.02, 0.08);
    bodyTiltGroup.add(hoodScoop, splitter);

    for (const sx of [-0.36, -0.12, 0.12, 0.36]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.28), carbonMat);
      fin.position.set(sx, chassisY + 0.08, -1.16);
      bodyTiltGroup.add(fin);
    }

    // Wide GT Rear Wing on aluminum uprights
    for (const sx of [-0.46, 0.46]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.22), darkMetalMat);
      upright.position.set(sx, chassisY + 0.66, -1.08);
      upright.rotation.x = -0.14;
      bodyTiltGroup.add(upright);
    }
    const gtWing = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.07, 0.38), carbonMat);
    gtWing.position.set(0, chassisY + 0.88, -1.14);
    gtWing.rotation.x = 0.12;
    bodyTiltGroup.add(gtWing);
    for (const sx of [-0.83, 0.83]) {
      const endP = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.42), paintMat);
      endP.position.set(sx, chassisY + 0.86, -1.14);
      bodyTiltGroup.add(endP);
    }
  } else if (chassisId === 'senshu_green') {
    // 専松グリーンEX: Sleek endurance prototype with swept nose, side radiator ducts & curved rear wing
    const exGeo = makeCenteredExtrude(
      [
        [-1.12, 0.06],
        [0.98, 0.06],
        [1.42, 0.14],
        [1.28, 0.36],
        [0.44, 0.44],
        [-0.32, 0.48],
        [-1.08, 0.5],
      ],
      1.18,
      0.06,
      0.055
    );
    const exHull = new THREE.Mesh(exGeo, paintMat);
    exHull.position.y = chassisY;
    exHull.castShadow = castShadows;
    bodyTiltGroup.add(exHull);

    const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 1.05), accentStripeMat);
    noseStripe.position.set(0, chassisY + 0.36, 0.86);
    noseStripe.rotation.x = 0.18;
    const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.72), paintMat);
    sharkFin.position.set(0, chassisY + 0.74, -0.78);
    const wingDeck = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.34), carbonMat);
    wingDeck.position.set(0, chassisY + 0.88, -1.08);
    wingDeck.rotation.x = 0.14;
    bodyTiltGroup.add(noseStripe, sharkFin, wingDeck);

    for (const sx of [-0.62, 0.62]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.56), seatMat);
      vent.position.set(sx, chassisY + 0.26, 0.15);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.2), carbonMat);
      pylon.position.set(sx * 0.65, chassisY + 0.68, -1.05);
      bodyTiltGroup.add(vent, pylon);
    }
  } else if (chassisId === 'matsudo_wing') {
    // マツド・ウイング: Twin-wing downforce machine with swept front canards & double rear spoiler
    const wingBodyGeo = makeCenteredExtrude(
      [
        [-1.12, 0.06],
        [0.52, 0.06],
        [1.48, 0.13],
        [1.4, 0.28],
        [0.54, 0.4],
        [-0.2, 0.44],
        [-1.04, 0.46],
      ],
      0.84,
      0.05,
      0.05
    );
    const body = new THREE.Mesh(wingBodyGeo, paintMat);
    body.position.y = chassisY;
    body.castShadow = castShadows;
    bodyTiltGroup.add(body);

    const fWingLower = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.05, 0.34), carbonMat);
    fWingLower.position.set(0, chassisY + 0.04, 1.46);
    const fWingUpper = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 0.18), accentStripeMat);
    fWingUpper.position.set(0, chassisY + 0.13, 1.38);
    fWingUpper.rotation.x = 0.24;
    const rWingLow = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.05, 0.26), paintMat);
    rWingLow.position.set(0, chassisY + 0.72, -1.05);
    const rWingHigh = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.06, 0.32), carbonMat);
    rWingHigh.position.set(0, chassisY + 0.94, -1.16);
    rWingHigh.rotation.x = 0.22;
    bodyTiltGroup.add(fWingLower, fWingUpper, rWingLow, rWingHigh);

    for (const sx of [-0.76, 0.76]) {
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.44), paintMat);
      endPlate.position.set(sx, chassisY + 0.82, -1.11);
      const sideCanard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.92), paintMat);
      sideCanard.position.set(sx * 0.72, chassisY + 0.2, -0.02);
      bodyTiltGroup.add(endPlate, sideCanard);
    }
  } else if (chassisId === 'senshu_dome') {
    // ドームプロト: Smooth 7号館 dome-inspired streamlined fuselage with wraparound aero fairing
    const domeHullGeo = makeCenteredExtrude(
      [
        [-1.08, 0.07],
        [1.12, 0.07],
        [1.38, 0.22],
        [1.18, 0.44],
        [0.42, 0.5],
        [-0.45, 0.56],
        [-1.1, 0.46],
      ],
      1.26,
      0.08,
      0.08
    );
    const domeHull = new THREE.Mesh(domeHullGeo, paintMat);
    domeHull.position.y = chassisY;
    domeHull.castShadow = castShadows;
    bodyTiltGroup.add(domeHull);

    // Translucent wraparound aero dome cowling ahead of driver
    const domeCowl = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      visorMat
    );
    domeCowl.scale.set(1.15, 0.72, 1.45);
    domeCowl.position.set(0, chassisY + 0.44, 0.36);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.05, 8, 18), accentStripeMat);
    haloRing.rotation.x = Math.PI * 0.5;
    haloRing.position.set(0, chassisY + 0.52, -0.18);
    const rearArch = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.055, 8, 16, Math.PI), paintMat);
    rearArch.position.set(0, chassisY + 0.52, -0.82);
    bodyTiltGroup.add(domeCowl, haloRing, rearArch);
  } else if (chassisId === 'senshu_turbo') {
    // センマツ・ターボ: Muscular twin-intake drag kart with supercharger plenum & flared fenders
    const dragGeo = makeCenteredExtrude(
      [
        [-1.16, 0.06],
        [1.08, 0.06],
        [1.3, 0.16],
        [1.22, 0.38],
        [0.46, 0.44],
        [-0.42, 0.5],
        [-1.14, 0.48],
      ],
      1.34,
      0.06,
      0.06
    );
    const dragHull = new THREE.Mesh(dragGeo, paintMat);
    dragHull.position.y = chassisY;
    dragHull.castShadow = castShadows;
    bodyTiltGroup.add(dragHull);

    const blower = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.54), chromeMat);
    blower.position.set(0, chassisY + 0.54, -0.78);
    for (const sx of [-0.14, 0.14]) {
      const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 10), brakeCaliperMat);
      scoop.rotation.x = Math.PI * 0.5;
      scoop.position.set(sx, chassisY + 0.64, -0.52);
      bodyTiltGroup.add(scoop);
    }
    const frontChin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.34), carbonMat);
    frontChin.position.set(0, chassisY + 0.05, 1.32);
    const dragWing = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.08, 0.32), paintMat);
    dragWing.position.set(0, chassisY + 0.72, -1.16);
    dragWing.rotation.x = 0.16;
    bodyTiltGroup.add(blower, frontChin, dragWing);
  } else {
    // 芝柏スタンダード: Sleek beveled racing-kart fairing, Nassau nose, contoured sidepods, chrome nerf bars
    const stdGeo = makeCenteredExtrude(
      [
        [-1.08, 0.07],
        [1.02, 0.07],
        [1.26, 0.16],
        [1.16, 0.36],
        [0.48, 0.42],
        [-0.36, 0.42],
        [-1.04, 0.44],
      ],
      0.92,
      0.055,
      0.055
    );
    const mainHull = new THREE.Mesh(stdGeo, paintMat);
    mainHull.position.y = chassisY;
    mainHull.castShadow = castShadows;
    bodyTiltGroup.add(mainHull);

    // Nassau front number plate
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), numberDecalMat);
    plate.rotation.x = -Math.PI * 0.34;
    plate.position.set(0, chassisY + 0.39, 0.88);
    bodyTiltGroup.add(plate);

    // Sculpted Twin Sidepods + Air Vents
    const podGeo = makeCenteredExtrude(
      [
        [-0.68, 0.08],
        [0.52, 0.08],
        [0.62, 0.28],
        [-0.1, 0.34],
        [-0.68, 0.26],
      ],
      0.34,
      0.045,
      0.045
    );
    for (const sx of [-0.66, 0.66]) {
      const pod = new THREE.Mesh(podGeo, paintMat);
      pod.position.set(sx, chassisY, -0.02);
      pod.castShadow = castShadows;
      const accent = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 0.82), accentStripeMat);
      accent.position.set(sx, chassisY + 0.26, -0.02);
      bodyTiltGroup.add(pod, accent);
    }

    // Front Chrome Bumper & Compact Rear Spoiler
    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.18, 10), chromeMat);
    bumper.rotation.z = Math.PI * 0.5;
    bumper.position.set(0, chassisY + 0.12, 1.3);
    const rearLip = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.26), carbonMat);
    rearLip.position.set(0, chassisY + 0.54, -1.04);
    rearLip.rotation.x = 0.2;
    bodyTiltGroup.add(bumper, rearLip);
  }

  // Front LED Headlights & Rear Twin Taillight Bars (all karts)
  const frontZ =
    chassisId === 'speedster' || chassisId === 'matsudo_wing'
      ? 1.48
      : chassisId === 'gt' || chassisId === 'senshu_green' || chassisId === 'senshu_dome'
        ? 1.34
        : 1.24;
  for (const lx of [-0.34, 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.08), headlightMat);
    hl.position.set(lx, chassisY + 0.22, frontZ);
    bodyTiltGroup.add(hl);
  }
  for (const lx of [-0.36, 0.36]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.06), taillightMat);
    tl.position.set(lx, chassisY + 0.34, -1.12);
    bodyTiltGroup.add(tl);
  }

  // 2. Contoured Racing Seat, Steering Wheel & Realistic Articulated Driver
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.14), seatMat);
  seatBack.position.set(0, chassisY + 0.52, -0.44);
  seatBack.rotation.x = -0.18;
  const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.5), seatMat);
  seatBase.position.set(0, chassisY + 0.26, -0.22);
  const bolsterL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.42), seatMat);
  bolsterL.position.set(-0.28, chassisY + 0.42, -0.26);
  const bolsterR = bolsterL.clone();
  bolsterR.position.x = 0.28;
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.14), seatMat);
  headrest.position.set(0, chassisY + 0.84, -0.5);
  bodyTiltGroup.add(seatBack, seatBase, bolsterL, bolsterR, headrest);

  // Steering Column & Carbon Racing Wheel
  const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.52, 8), darkMetalMat);
  steerCol.rotation.x = -0.62;
  steerCol.position.set(0, chassisY + 0.52, 0.46);
  const steerRim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.032, 8, 16), carbonMat);
  steerRim.rotation.x = -0.62;
  steerRim.position.set(0, chassisY + 0.72, 0.32);
  const steerHub = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.04), darkMetalMat);
  steerHub.rotation.x = -0.62;
  steerHub.position.set(0, chassisY + 0.72, 0.32);
  bodyTiltGroup.add(steerCol, steerRim, steerHub);

  // Driver Racing Suit Torso, Shoulders, Gloved Arms & Sculpted Helmet
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.26, 6, 12), paintMat);
  torso.position.set(0, chassisY + 0.58, -0.18);
  torso.rotation.x = 0.14;
  torso.castShadow = castShadows;
  const suitStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.38), accentStripeMat);
  suitStripe.position.set(0, chassisY + 0.58, -0.16);
  suitStripe.rotation.x = 0.14;
  bodyTiltGroup.add(torso, suitStripe);

  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.34, 4, 8), paintMat);
    arm.position.set(sx * 0.21, chassisY + 0.68, 0.06);
    arm.rotation.x = 1.25;
    arm.rotation.z = sx * 0.22;
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 8), seatMat);
    glove.position.set(sx * 0.15, chassisY + 0.72, 0.27);
    bodyTiltGroup.add(arm, glove);
  }

  // Driver Helmet + Curved Wraparound Visor + Aero Chin/Tail Spoiler
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 14), helmetMat);
  helmet.scale.set(0.95, 1.0, 1.08);
  helmet.position.set(0, chassisY + 0.99, -0.14);
  helmet.castShadow = castShadows;
  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.256, 0.256, 0.145, 14, 1, false, -0.92, 1.84),
    visorMat
  );
  visor.scale.set(0.97, 1.0, 1.1);
  visor.position.set(0, chassisY + 1.0, -0.13);
  const helmetFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.2), accentStripeMat);
  helmetFin.position.set(0, chassisY + 1.15, -0.32);
  helmetFin.rotation.x = -0.35;
  bodyTiltGroup.add(helmet, visor, helmetFin);

  // 3. Twin Angled Chrome Exhausts & Dual-Layer Boost Flames
  const boostFlames: THREE.Mesh[] = [];
  const exhaustGeo = new THREE.CylinderGeometry(0.075, 0.095, 0.5, 10);
  const exhaustTipGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10);
  const outerFlameGeo = new THREE.ConeGeometry(0.12, 0.7, 10);
  const innerFlameGeo = new THREE.ConeGeometry(0.065, 0.45, 8);
  const outerFlameMat = new THREE.MeshBasicMaterial({
    color: '#F97316',
    transparent: true,
    opacity: 0.9,
  });
  const innerFlameMat = new THREE.MeshBasicMaterial({
    color: '#FEF08A',
  });

  for (const sx of [-0.3, 0.3]) {
    const pipe = new THREE.Mesh(exhaustGeo, chromeMat);
    pipe.rotation.x = Math.PI * 0.42;
    pipe.position.set(sx, chassisY + 0.35, -1.16);
    const tipBore = new THREE.Mesh(exhaustTipGeo, seatMat);
    tipBore.rotation.x = Math.PI * 0.42;
    tipBore.position.set(sx, chassisY + 0.41, -1.39);
    bodyTiltGroup.add(pipe, tipBore);

    const flame = new THREE.Mesh(outerFlameGeo, outerFlameMat);
    flame.rotation.x = -Math.PI * 0.5;
    flame.position.set(sx, chassisY + 0.42, -1.62);
    const core = new THREE.Mesh(innerFlameGeo, innerFlameMat);
    core.position.y = -0.08;
    flame.add(core);
    flame.visible = false;
    bodyTiltGroup.add(flame);
    boostFlames.push(flame);
  }

  // 4. Four Articulated Realistic Wheels (Tread + Alloy 5-Spoke Rim + Brake Rotor/Caliper)
  const tireMat = new THREE.MeshStandardMaterial({
    map: getTireTreadTexture(tireId),
    color: '#FFFFFF',
    roughness: 0.84,
    metalness: 0.06,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: tireDef.treadColor,
    roughness: 0.88,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: tireDef.rimColor,
    roughness: 0.22,
    metalness: 0.85,
  });

  const r = tireDef.radius;
  const w = tireDef.width;
  const tireGeo = new THREE.CylinderGeometry(r, r, w, 18, 1, true);
  tireGeo.rotateZ(Math.PI * 0.5);
  const sidewallGeo = new THREE.CylinderGeometry(r * 0.96, r * 0.96, w * 0.94, 18);
  sidewallGeo.rotateZ(Math.PI * 0.5);
  const rimBarrelGeo = new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.015, 14);
  rimBarrelGeo.rotateZ(Math.PI * 0.5);
  const hubCapGeo = new THREE.CylinderGeometry(r * 0.19, r * 0.19, w + 0.04, 10);
  hubCapGeo.rotateZ(Math.PI * 0.5);
  const spokeGeo = new THREE.BoxGeometry(w + 0.025, r * 1.1, r * 0.14);
  const rotorGeo = new THREE.CylinderGeometry(r * 0.48, r * 0.48, 0.04, 12);
  rotorGeo.rotateZ(Math.PI * 0.5);

  const frontWheelPivots: THREE.Group[] = [];
  const wheelSpinMeshes: THREE.Object3D[] = [];

  const trackHalfFront = chassisId === 'gt' || chassisId === 'senshu_turbo' ? 0.94 : 0.88;
  const trackHalfRear = chassisId === 'gt' || chassisId === 'senshu_turbo' ? 0.98 : 0.92;
  const wheelPositions: Array<{ x: number; z: number; isFront: boolean }> = [
    { x: -trackHalfFront, z: 0.84, isFront: true },
    { x: trackHalfFront, z: 0.84, isFront: true },
    { x: -trackHalfRear, z: -0.82, isFront: false },
    { x: trackHalfRear, z: -0.82, isFront: false },
  ];

  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wheelY, wp.z);

    // Non-spinning red brake caliper tucked inside rim
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, r * 0.34, r * 0.24),
      brakeCaliperMat
    );
    caliper.position.set(wp.x < 0 ? w * 0.15 : -w * 0.15, r * 0.18, -r * 0.22);
    pivot.add(caliper);

    const spinGroup = new THREE.Group();
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = castShadows;
    const wallMesh = new THREE.Mesh(sidewallGeo, sidewallMat);
    const rimMesh = new THREE.Mesh(rimBarrelGeo, darkMetalMat);
    const hubCap = new THREE.Mesh(hubCapGeo, rimMat);
    const rotor = new THREE.Mesh(rotorGeo, chromeMat);
    spinGroup.add(tireMesh, wallMesh, rimMesh, hubCap, rotor);

    // 5-Spoke Alloy Rim Star (3 crossed bars -> 6-spoke clean star with minimal draw overhead)
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(spoke);
    }

    if (tireId === 'offroad' || tireId === 'turf_grip') {
      const lugGeo = new THREE.BoxGeometry(w * 0.86, r * 2.04, 0.085);
      for (let l = 0; l < 3; l++) {
        const lug = new THREE.Mesh(lugGeo, sidewallMat);
        lug.rotation.x = (l * Math.PI) / 3;
        spinGroup.add(lug);
      }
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
    eraser.position.set(Math.cos(angle) * 1.95, 0, Math.sin(angle) * 1.95);
    eraser.rotation.y = -angle;
    shieldGroup.add(eraser);
  }
  root.add(shieldGroup);

  // 6. Golden Compass Invincibility Aura Ring (金のコンパス)
  const starRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.8, 0.11, 8, 24),
    new THREE.MeshBasicMaterial({ color: '#FACC15', transparent: true, opacity: 0.92 })
  );
  starRing.rotation.x = Math.PI * 0.5;
  starRing.position.y = chassisY + 0.25;
  starRing.visible = false;
  root.add(starRing);

  // 7. Radial Contact Shadow Disc
  const shadowGeo = new THREE.CircleGeometry(1.52, 20);
  shadowGeo.rotateX(-Math.PI * 0.5);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture ?? createContactShadowTexture(),
    transparent: true,
    opacity: 0.48,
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

export interface BuiltCampusScene {
  worldGroup: THREE.Group;
  itemBoxCubesInst: THREE.InstancedMesh;
  itemBoxShadowsInst: THREE.InstancedMesh;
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
  isSoftwareGl: boolean,
  lowPerf = false
): BuiltCampusScene {
  const worldGroup = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackDisposable = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const castStaticShadows = !isSoftwareGl && !lowPerf;
  const effectiveAniso = lowPerf ? 1 : Math.min(maxAnisotropy, 4);

  const campus = getCampusDataForCourse(course.id);
  const isUltra = campus.mode === 'ultra';

  // Bright natural sky & atmospheric horizon fog
  const skyColor = '#C2E0FA';
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.FogExp2(skyColor, isUltra ? 0.00115 : 0.00175);

  const hemi = new THREE.HemisphereLight('#E0F2FE', '#4D7C0F', 0.94);
  worldGroup.add(hemi);

  const sun = new THREE.DirectionalLight('#FFF7ED', 1.7);
  sun.position.set(isUltra ? 260 : 160, 220, 130);
  if (castStaticShadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 40;
    sun.shadow.camera.far = isUltra ? 900 : 650;
    const frustum = isUltra ? 460 : 260;
    sun.shadow.camera.left = -frustum;
    sun.shadow.camera.right = frustum;
    sun.shadow.camera.top = frustum;
    sun.shadow.camera.bottom = -frustum;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
  }
  worldGroup.add(sun);

  // Extended Campus Lawn Ground (covers both Shibaura and Senshu in Ultra mode)
  const groundGeo = trackDisposable(
    new THREE.PlaneGeometry(isUltra ? 2000 : 1400, isUltra ? 1500 : 1400)
  );
  groundGeo.rotateX(-Math.PI * 0.5);
  const groundMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: '#5C8D30',
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.x = isUltra ? ULTRA_SENSHU_OFFSET.x * 0.5 : 0;
  groundMesh.receiveShadow = castStaticShadows;
  worldGroup.add(groundMesh);

  // Distant Forest Ridge & Horizon Hills (InstancedMesh = 1 draw call!)
  const hillMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#3F6E24', roughness: 0.95 }));
  const hillGeo = trackDisposable(new THREE.ConeGeometry(75, 28, 7));
  const hillCount = isUltra ? 24 : 16;
  const hillsInst = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  const dummy = new THREE.Object3D();
  const hillCenterX = isUltra ? ULTRA_SENSHU_OFFSET.x * 0.5 : 0;
  const hillRx = isUltra ? 680 : 395;
  const hillRz = isUltra ? 460 : 395;
  for (let i = 0; i < hillCount; i++) {
    const a = (i / hillCount) * Math.PI * 2;
    dummy.position.set(hillCenterX + Math.cos(a) * hillRx, 11, Math.sin(a) * hillRz);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1.4, 0.8 + (i % 3) * 0.35, 1.2);
    dummy.updateMatrix();
    hillsInst.setMatrixAt(i, dummy.matrix);
  }
  hillsInst.instanceMatrix.needsUpdate = true;
  hillsInst.computeBoundingSphere();
  worldGroup.add(hillsInst);

  // Campus Grounds, Red Running Track, Courts & Plazas (with shared materials!)
  const grassTex = trackDisposable(createGrassFieldTexture(effectiveAniso));
  const senshuOvalTex = trackDisposable(createSenshuOvalTexture(effectiveAniso));
  const redTrackTex = trackDisposable(createRedTrackTexture(effectiveAniso));
  const sandTex = trackDisposable(createSandGroundTexture(effectiveAniso));
  const tennisTex = trackDisposable(createTennisCourtTexture(effectiveAniso));

  const grassMat = trackDisposable(new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.88 }));
  const senshuOvalMat = trackDisposable(new THREE.MeshStandardMaterial({ map: senshuOvalTex, roughness: 0.84 }));
  const redTrackMat = trackDisposable(new THREE.MeshStandardMaterial({ map: redTrackTex, roughness: 0.78 }));
  const sandMat = trackDisposable(new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.95 }));
  const tennisMat = trackDisposable(new THREE.MeshStandardMaterial({ map: tennisTex, roughness: 0.85 }));
  const courtyardMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#D1D5DB', roughness: 0.85 }));
  const courtyardLawnMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#65A30D', roughness: 0.9 }));
  const plazaMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.84 }));
  const parkingMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.88 }));

  for (const zone of campus.zones) {
    if (zone.kind === 'courtyard') {
      // Triangular 中庭 matching the campus map schematic!
      const triShape = new THREE.Shape();
      triShape.moveTo(-zone.width * 0.5, -zone.depth * 0.45);
      triShape.lineTo(zone.width * 0.5, -zone.depth * 0.45);
      triShape.lineTo(-zone.width * 0.05, zone.depth * 0.55);
      triShape.closePath();
      const triGeo = trackDisposable(new THREE.ShapeGeometry(triShape));
      triGeo.rotateX(-Math.PI * 0.5);
      const triMesh = new THREE.Mesh(triGeo, courtyardMat);
      triMesh.position.set(zone.x, 0.025, zone.z);
      triMesh.rotation.y = zone.rotY;
      triMesh.receiveShadow = castStaticShadows;
      worldGroup.add(triMesh);

      const innerLawn = new THREE.Mesh(triGeo, courtyardLawnMat);
      innerLawn.position.set(zone.x, 0.032, zone.z);
      innerLawn.scale.set(0.55, 1, 0.55);
      worldGroup.add(innerLawn);
      continue;
    }

    const zGeo = trackDisposable(new THREE.PlaneGeometry(zone.width, zone.depth));
    zGeo.rotateX(-Math.PI * 0.5);

    let mat = parkingMat;
    let yOffset = 0.02;
    if (zone.kind === 'grass') mat = grassMat;
    else if (zone.kind === 'soccer_oval') {
      mat = senshuOvalMat;
      yOffset = 0.025;
    } else if (zone.kind === 'red_track') {
      mat = redTrackMat;
      yOffset = 0.028;
    } else if (zone.kind === 'sand') mat = sandMat;
    else if (zone.kind === 'tennis') mat = tennisMat;
    else if (zone.kind === 'plaza') {
      mat = plazaMat;
      yOffset = 0.024;
    }

    const mesh = new THREE.Mesh(zGeo, mat);
    mesh.position.set(zone.x, yOffset, zone.z);
    mesh.rotation.y = zone.rotY;
    mesh.receiveShadow = castStaticShadows;
    worldGroup.add(mesh);
  }

  // Tennis Court Nets & Ground Fences (only placed where clear of the active race track)
  const netMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.8 }));
  const fenceMetalMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.55, roughness: 0.4 }));
  if (campus.mode !== 'senshu') {
    const netGeo = trackDisposable(new THREE.BoxGeometry(16, 1.0, 0.15));
    for (let i = 0; i < 3; i++) {
      const nx = 130 + i * 19;
      const nz = -168 - i * 6;
      if (!isPropClearOfTrack(course, nx, nz, 9.5)) continue;
      const net = new THREE.Mesh(netGeo, netMat);
      net.position.set(nx, 0.55, nz);
      net.rotation.y = 0.32;
      worldGroup.add(net);
    }
    if (isPropClearOfTrack(course, -10, -140, 13.5)) {
      const backstop = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(24, 5.5, 0.4)), fenceMetalMat);
      backstop.position.set(-10, 2.75, -140);
      backstop.rotation.y = 0.5;
      worldGroup.add(backstop);
    }
  }
  if (campus.mode === 'senshu' || campus.mode === 'ultra') {
    const ox = campus.mode === 'ultra' ? ULTRA_SENSHU_OFFSET.x : 0;
    const goalGeo = trackDisposable(new THREE.BoxGeometry(9.5, 2.8, 1.8));
    for (const gz of [-26, 98]) {
      const gx = ox - 88 + Math.sin(-0.44) * (gz - 36);
      const gzPos = 36 + Math.cos(-0.44) * (gz - 36);
      if (!isPropClearOfTrack(course, gx, gzPos, 6.5)) continue;
      const goal = new THREE.Mesh(goalGeo, netMat);
      goal.position.set(gx, 1.4, gzPos);
      goal.rotation.y = -0.44;
      worldGroup.add(goal);
    }
  }

  // Black Asphalt Road Ribbon (split cleanly around jump gaps)
  const roadTex = trackDisposable(createRoadTexture(effectiveAniso));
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
  roadMesh.receiveShadow = castStaticShadows;
  worldGroup.add(roadMesh);

  // Jump-Over Pit Chasms + Hazard Warning Lips + Pre-Gap Jump Arrows
  const hazardTex = trackDisposable(createPitHazardTexture(effectiveAniso));
  const pitVoidMat = trackDisposable(new THREE.MeshBasicMaterial({ color: '#05070B' }));
  const pitEdgeMat = trackDisposable(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5 }));
  const chevronMat = trackDisposable(
    new THREE.MeshBasicMaterial({ color: '#FACC15', side: THREE.DoubleSide })
  );
  const arrowGeo = trackDisposable(new THREE.ConeGeometry(1.4, 2.2, 3));

  for (const gap of course.gaps) {
    const gGroup = new THREE.Group();
    gGroup.position.set(gap.x, 0, gap.z);
    gGroup.rotation.y = gap.rotY;

    const pitBox = new THREE.Mesh(
      trackDisposable(new THREE.BoxGeometry(gap.width + 0.6, 5.5, gap.length)),
      pitVoidMat
    );
    pitBox.position.y = -2.72;
    gGroup.add(pitBox);

    const lipGeo = trackDisposable(new THREE.BoxGeometry(gap.width + 0.4, 0.14, 1.3));
    const entryLip = new THREE.Mesh(lipGeo, pitEdgeMat);
    entryLip.position.set(0, 0.05, -gap.length * 0.5 - 0.65);
    const exitLip = new THREE.Mesh(lipGeo, pitEdgeMat);
    exitLip.position.set(0, 0.05, gap.length * 0.5 + 0.65);
    gGroup.add(entryLip, exitLip);

    const wallGeo = trackDisposable(new THREE.BoxGeometry(0.45, 0.9, gap.length + 2.4));
    const wL = new THREE.Mesh(wallGeo, pitEdgeMat);
    wL.position.set(-gap.width * 0.5 - 0.25, 0.45, 0);
    const wR = wL.clone();
    wR.position.x = gap.width * 0.5 + 0.25;
    gGroup.add(wL, wR);

    for (const zOff of [-gap.length * 0.5 - 4.2, -gap.length * 0.5 - 7.8]) {
      const arrow = new THREE.Mesh(arrowGeo, chevronMat);
      arrow.rotation.x = Math.PI * 0.5;
      arrow.scale.set(1.6, 1.0, 0.12);
      arrow.position.set(0, 0.08, zOff);
      gGroup.add(arrow);
    }

    worldGroup.add(gGroup);
  }

  // Roadside Guardrail Fences (continuous along all non-pit, non-building edges)
  const fenceSegs: Array<{ x: number; z: number; rotY: number; len: number }> = [];
  const stepStride = 2;
  const nSamples = course.samples.length;
  for (let i = 0; i < nSamples; i += stepStride) {
    const nextIdx = (i + stepStride) % nSamples;
    if (isSampleInGap(course, i) && isSampleInGap(course, nextIdx)) continue;
    const s1 = course.samples[i];
    const s2 = course.samples[nextIdx];
    for (const side of [-1, 1]) {
      const mx = (s1.x + s2.x) * 0.5 + (s1.nx + s2.nx) * 0.5 * side * (course.roadHalfWidth + 1.15);
      const mz = (s1.z + s2.z) * 0.5 + (s1.nz + s2.nz) * 0.5 * side * (course.roadHalfWidth + 1.15);
      if (isNearBuilding(course.id, mx, mz, 1.05)) continue;
      if (getNearestTrackInfo(course, mx, mz, i).dist < course.roadHalfWidth - 0.15) continue;
      const dx =
        s2.x +
        s2.nx * side * (course.roadHalfWidth + 1.15) -
        (s1.x + s1.nx * side * (course.roadHalfWidth + 1.15));
      const dz =
        s2.z +
        s2.nz * side * (course.roadHalfWidth + 1.15) -
        (s1.z + s1.nz * side * (course.roadHalfWidth + 1.15));
      const segLen = Math.hypot(dx, dz);
      if (segLen > 0.2 && segLen < 80) {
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
    railsInst.frustumCulled = false;
    postsInst.frustumCulled = false;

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
  const checkTex = trackDisposable(createCheckeredTexture(effectiveAniso));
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
  const pillarGeo = trackDisposable(new THREE.CylinderGeometry(0.42, 0.48, 9.6, 10));
  const pillarMat = trackDisposable(
    new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.4, metalness: 0.6 })
  );
  const pL = new THREE.Mesh(pillarGeo, pillarMat);
  pL.position.set(-course.roadHalfWidth - 0.6, 4.8, 0);
  const pR = new THREE.Mesh(pillarGeo, pillarMat);
  pR.position.set(course.roadHalfWidth + 0.6, 4.8, 0);
  const bannerTitle =
    campus.mode === 'senshu'
      ? '専松レースパーティー'
      : campus.mode === 'ultra'
        ? '専松＆芝柏超レース'
        : '芝柏レースパーティ';
  const bannerAccent =
    campus.mode === 'senshu' ? '#10B981' : campus.mode === 'ultra' ? '#38BDF8' : '#F59E0B';
  const bannerTex = trackDisposable(createSignTexture(bannerTitle, '#0F172A', '#F8FAFC', bannerAccent));
  const bannerGeo = trackDisposable(new THREE.BoxGeometry(course.roadHalfWidth * 2 + 2.2, 2.3, 0.7));
  const bannerMat = trackDisposable(new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.4 }));
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(0, 8.9, 0);
  gantry.add(pL, pR, banner);
  worldGroup.add(gantry);

  // Detailed Campus Buildings (Sharing ONE neutral facade texture tinted per building!)
  const sharedFacadeTex = trackDisposable(createBuildingFacadeTexture('#FFFFFF', effectiveAniso));
  const gymFloorTex = trackDisposable(createGymFloorTexture(effectiveAniso));
  const poolTex = trackDisposable(createPoolWaterTexture(effectiveAniso));
  const trimMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.4 }));
  const glassMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#38BDF8', roughness: 0.14, metalness: 0.65 }));
  const greenRoofMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#4D7C0F', roughness: 0.9 }));
  const woodMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#92400E', roughness: 0.8 }));
  const unitBoxGeo = trackDisposable(new THREE.BoxGeometry(1, 1, 1));
  const wallMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const roofMatCache = new Map<string, THREE.MeshStandardMaterial>();

  const getWallMat = (color: string) => {
    let m = wallMatCache.get(color);
    if (!m) {
      m = trackDisposable(
        new THREE.MeshStandardMaterial({
          map: sharedFacadeTex,
          color,
          roughness: 0.72,
          metalness: 0.08,
        })
      );
      wallMatCache.set(color, m);
    }
    return m;
  };
  const getRoofMat = (color: string) => {
    let m = roofMatCache.get(color);
    if (!m) {
      m = trackDisposable(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.5,
          metalness: 0.25,
        })
      );
      roofMatCache.set(color, m);
    }
    return m;
  };

  for (const b of campus.buildings) {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);
    bGroup.rotation.y = b.rotY;

    const wallMat = getWallMat(b.color);
    const roofMat = getRoofMat(b.roofColor);
    const allowPass =
      (course.id === 'inner' ||
        course.id === 'senshu_campus' ||
        (course.id === 'ultra_grand' && b.id === 'senshu_9gokan')) &&
      b.allowInnerPassThrough &&
      b.passThroughHalfWidth;

    if (allowPass && b.passThroughHalfWidth) {
      const wingWidth = (b.width - b.passThroughHalfWidth * 2) * 0.5;
      const offset = b.passThroughHalfWidth + wingWidth * 0.5;

      const wingL = new THREE.Mesh(unitBoxGeo, wallMat);
      wingL.scale.set(wingWidth, b.height, b.depth);
      wingL.position.set(-offset, b.height * 0.5, 0);
      wingL.castShadow = castStaticShadows;
      wingL.receiveShadow = castStaticShadows;

      const wingR = new THREE.Mesh(unitBoxGeo, wallMat);
      wingR.scale.set(wingWidth, b.height, b.depth);
      wingR.position.set(offset, b.height * 0.5, 0);
      wingR.castShadow = castStaticShadows;
      wingR.receiveShadow = castStaticShadows;

      const roofShape = new THREE.Shape();
      roofShape.moveTo(-b.width * 0.52, 0);
      roofShape.lineTo(0, 5.5);
      roofShape.lineTo(b.width * 0.52, 0);
      roofShape.closePath();
      const gableGeo = trackDisposable(new THREE.ExtrudeGeometry(roofShape, { depth: b.depth + 2, bevelEnabled: false }));
      gableGeo.translate(0, b.height, -(b.depth + 2) * 0.5);
      const roofMesh = new THREE.Mesh(gableGeo, roofMat);
      roofMesh.castShadow = castStaticShadows;

      const courtGeo = trackDisposable(new THREE.PlaneGeometry(b.passThroughHalfWidth * 2, b.depth));
      courtGeo.rotateX(-Math.PI * 0.5);
      const courtMat = trackDisposable(new THREE.MeshStandardMaterial({ map: gymFloorTex, roughness: 0.45 }));
      const courtMesh = new THREE.Mesh(courtGeo, courtMat);
      courtMesh.position.set(0, 0.052, 0);

      const boardGeo = trackDisposable(new THREE.BoxGeometry(0.2, 1.4, 2.2));
      const bL = new THREE.Mesh(boardGeo, netMat);
      bL.position.set(-b.passThroughHalfWidth + 0.6, 3.6, 0);
      const bR = bL.clone();
      bR.position.x = b.passThroughHalfWidth - 0.6;
      bGroup.add(wingL, wingR, roofMesh, courtMesh, bL, bR);
    } else if (b.style === 'dome') {
      // 専松7号館: Cylindrical Rotunda + Glass Skylight Dome
      const rotundaGeo = trackDisposable(new THREE.CylinderGeometry(b.width * 0.46, b.width * 0.48, b.height * 0.72, 20));
      const rotunda = new THREE.Mesh(rotundaGeo, wallMat);
      rotunda.position.y = b.height * 0.36;
      rotunda.castShadow = castStaticShadows;
      rotunda.receiveShadow = castStaticShadows;

      const cornice = new THREE.Mesh(
        trackDisposable(new THREE.CylinderGeometry(b.width * 0.49, b.width * 0.49, 1.1, 20)),
        trimMat
      );
      cornice.position.y = b.height * 0.72;

      const skylightDome = new THREE.Mesh(
        trackDisposable(new THREE.SphereGeometry(b.width * 0.44, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        trackDisposable(new THREE.MeshPhysicalMaterial({ color: b.roofColor, roughness: 0.12, metalness: 0.25, clearcoat: 1.0 }))
      );
      skylightDome.position.y = b.height * 0.72;
      bGroup.add(rotunda, cornice, skylightDome);

      const labelTex = trackDisposable(createSignTexture(b.label, '#064E3B', '#F8FAFC', '#10B981'));
      const sign = new THREE.Mesh(
        trackDisposable(new THREE.PlaneGeometry(11, 2.3)),
        trackDisposable(new THREE.MeshBasicMaterial({ map: labelTex }))
      );
      sign.position.set(0, 6.2, b.width * 0.49);
      bGroup.add(sign);
    } else if (b.style === 'pool') {
      const deck = new THREE.Mesh(unitBoxGeo, trimMat);
      deck.scale.set(b.width, 1.2, b.depth);
      deck.position.y = 0.6;
      const water = new THREE.Mesh(
        trackDisposable(new THREE.PlaneGeometry(b.width - 4, b.depth - 5)),
        trackDisposable(new THREE.MeshStandardMaterial({ map: poolTex, roughness: 0.14, metalness: 0.25 }))
      );
      water.rotation.x = -Math.PI * 0.5;
      water.position.y = 1.24;
      const canopy = new THREE.Mesh(unitBoxGeo, roofMat);
      canopy.scale.set(b.width * 0.88, 4.2, 6);
      canopy.position.set(0, 2.7, -b.depth * 0.36);

      // Triangular courtyard deck matching the campus map right beside プール
      const triShape = new THREE.Shape();
      triShape.moveTo(-b.width * 0.48, 0);
      triShape.lineTo(b.width * 0.48, 0);
      triShape.lineTo(-b.width * 0.08, 19);
      triShape.closePath();
      const triGeo = trackDisposable(new THREE.ExtrudeGeometry(triShape, { depth: 0.4, bevelEnabled: false }));
      triGeo.rotateX(Math.PI * 0.5);
      const triPlaza = new THREE.Mesh(triGeo, plazaMat);
      triPlaza.position.set(0, 0.45, b.depth * 0.5 + 1);
      bGroup.add(deck, water, canopy, triPlaza);
    } else if (b.style === 'gate') {
      const p1 = new THREE.Mesh(unitBoxGeo, trimMat);
      p1.scale.set(2.6, 5.5, 2.6);
      p1.position.set(0, 2.75, -8.5);
      const p2 = p1.clone();
      p2.position.z = 8.5;
      const wallLow = new THREE.Mesh(unitBoxGeo, roofMat);
      wallLow.scale.set(1.4, 2.2, 6);
      wallLow.position.set(0, 1.1, -13);
      const wallLow2 = wallLow.clone();
      wallLow2.position.z = 13;
      const gateBarrier = new THREE.Mesh(unitBoxGeo, trimMat);
      gateBarrier.scale.set(0.7, 2.0, 15.5);
      gateBarrier.position.set(0, 1.0, 0);
      const gateArch = new THREE.Mesh(unitBoxGeo, roofMat);
      gateArch.scale.set(1.6, 0.85, 19.6);
      gateArch.position.set(0, 5.4, 0);
      const isSenshuGate = b.id === 'senshu_gate';
      const gateSign = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.4, 1.5, 9)),
        trackDisposable(
          new THREE.MeshBasicMaterial({
            map: trackDisposable(
              createSignTexture(
                isSenshuGate ? '正門 · 専修大松戸' : '正門 · 芝浦工大柏',
                '#0F172A',
                '#F8FAFC',
                isSenshuGate ? '#10B981' : '#0EA5E9'
              )
            ),
          })
        )
      );
      gateSign.position.set(0, 4.2, 0);
      bGroup.add(p1, p2, wallLow, wallLow2, gateBarrier, gateArch, gateSign);
    } else if (b.style === 'bus_stop') {
      const shelter = new THREE.Mesh(unitBoxGeo, glassMat);
      shelter.scale.set(4.5, 3.6, 12);
      shelter.position.y = 1.8;
      const roof = new THREE.Mesh(unitBoxGeo, roofMat);
      roof.scale.set(6.2, 0.45, 14);
      roof.position.y = 3.8;
      const pole = new THREE.Mesh(trackDisposable(new THREE.CylinderGeometry(0.14, 0.14, 4.5, 8)), trimMat);
      pole.position.set(3.2, 2.25, 4);
      const disc = new THREE.Mesh(trackDisposable(new THREE.CylinderGeometry(0.7, 0.7, 0.18, 10)), roofMat);
      disc.rotation.z = Math.PI * 0.5;
      disc.position.set(3.2, 4.1, 4);
      bGroup.add(shelter, roof, pole, disc);
    } else {
      const plinth = new THREE.Mesh(unitBoxGeo, trimMat);
      plinth.scale.set(b.width + 1.0, 1.1, b.depth + 1.0);
      plinth.position.y = 0.55;
      const body = new THREE.Mesh(unitBoxGeo, wallMat);
      body.scale.set(b.width, b.height, b.depth);
      body.position.y = b.height * 0.5 + 0.5;
      body.castShadow = castStaticShadows;
      body.receiveShadow = castStaticShadows;
      bGroup.add(plinth, body);

      if (b.style === 'chuo') {
        const roof = new THREE.Mesh(unitBoxGeo, roofMat);
        roof.scale.set(b.width + 1.2, 0.9, b.depth + 1.2);
        roof.position.y = b.height + 0.9;
        const garden = new THREE.Mesh(unitBoxGeo, greenRoofMat);
        garden.scale.set(b.width * 0.55, 0.35, b.depth * 0.62);
        garden.position.set(-10, b.height + 1.5, 0);
        const penthouse = new THREE.Mesh(unitBoxGeo, trimMat);
        penthouse.scale.set(16, 3.8, 10);
        penthouse.position.set(20, b.height + 3.0, 0);
        const baiten = new THREE.Mesh(unitBoxGeo, wallMat);
        baiten.scale.set(18, 5.5, 9);
        baiten.position.set(22, 3.2, -b.depth * 0.5 - 3.5);
        const baitenRoof = new THREE.Mesh(unitBoxGeo, roofMat);
        baitenRoof.scale.set(18.6, 0.5, 9.6);
        baitenRoof.position.set(22, 6.1, -b.depth * 0.5 - 3.5);
        bGroup.add(roof, garden, penthouse, baiten, baitenRoof);
      } else if (b.style === 'library' || b.style === 'cafeteria' || b.style === 'arched_gym') {
        const vaultGeo = trackDisposable(
          new THREE.CylinderGeometry(b.depth * 0.52, b.depth * 0.52, b.width + 0.8, 14, 1, false, 0, Math.PI)
        );
        vaultGeo.rotateZ(Math.PI * 0.5);
        const vault = new THREE.Mesh(vaultGeo, roofMat);
        vault.position.y = b.height + 0.4;
        bGroup.add(vault);
        if (b.style === 'library') {
          const stairTower = new THREE.Mesh(unitBoxGeo, trimMat);
          stairTower.scale.set(4.5, b.height * 0.85, 8);
          stairTower.position.set(-b.width * 0.5 - 2.0, b.height * 0.42, 0);
          bGroup.add(stairTower);
        } else if (b.style === 'cafeteria') {
          const terrace = new THREE.Mesh(unitBoxGeo, woodMat);
          terrace.scale.set(b.width * 0.9, 0.8, 7);
          terrace.position.set(0, 0.4, -b.depth * 0.5 - 3.2);
          bGroup.add(terrace);
        }
      } else if (b.style === 'pitched_hall') {
        // 専松6号館 赤屋根館: Terracotta gabled roof with twin dormers
        const roofShape = new THREE.Shape();
        roofShape.moveTo(-b.depth * 0.56, 0);
        roofShape.lineTo(0, 5.2);
        roofShape.lineTo(b.depth * 0.56, 0);
        roofShape.closePath();
        const pRoofGeo = trackDisposable(new THREE.ExtrudeGeometry(roofShape, { depth: b.width + 1.8, bevelEnabled: false }));
        pRoofGeo.rotateY(Math.PI * 0.5);
        pRoofGeo.translate(-(b.width + 1.8) * 0.5, b.height + 0.4, 0);
        const pRoof = new THREE.Mesh(pRoofGeo, roofMat);
        bGroup.add(pRoof);
        for (const dx of [-b.width * 0.24, b.width * 0.24]) {
          const dormer = new THREE.Mesh(unitBoxGeo, roofMat);
          dormer.scale.set(5.5, 3.2, 6.2);
          dormer.position.set(dx, b.height + 2.6, b.depth * 0.2);
          bGroup.add(dormer);
        }
      } else if (b.style === 'hall') {
        const roof = new THREE.Mesh(unitBoxGeo, roofMat);
        roof.scale.set(b.width + 1.4, 1.0, b.depth + 1.4);
        roof.position.y = b.height + 0.9;
        bGroup.add(roof);
        for (const sx of [-12, 0, 12]) {
          const sky = new THREE.Mesh(unitBoxGeo, glassMat);
          sky.scale.set(7, 2.2, 10);
          sky.position.set(sx, b.height + 2.2, 0);
          bGroup.add(sky);
        }
        const stairs = new THREE.Mesh(unitBoxGeo, trimMat);
        stairs.scale.set(5, b.height, 6);
        stairs.position.set(-b.width * 0.5 - 2.2, b.height * 0.5, 4);
        bGroup.add(stairs);
      } else if (b.style === 'koukou') {
        const roof = new THREE.Mesh(unitBoxGeo, roofMat);
        roof.scale.set(b.width + 1.4, 1.0, b.depth + 1.4);
        roof.position.y = b.height + 0.9;
        const jishuBay = new THREE.Mesh(unitBoxGeo, wallMat);
        jishuBay.scale.set(24, b.height * 0.7, 4.5);
        jishuBay.position.set(6, b.height * 0.45, b.depth * 0.5 + 1.8);
        const jishuRoof = new THREE.Mesh(unitBoxGeo, roofMat);
        jishuRoof.scale.set(24.6, 0.5, 5.0);
        jishuRoof.position.set(6, b.height * 0.8 + 0.3, b.depth * 0.5 + 1.8);
        const louver = new THREE.Mesh(unitBoxGeo, trimMat);
        louver.scale.set(b.width * 0.94, 0.55, b.depth + 1.8);
        louver.position.y = b.height * 0.55;
        bGroup.add(roof, jishuBay, jishuRoof, louver);
      } else if (b.style === 'kyudo') {
        const roofShape = new THREE.Shape();
        roofShape.moveTo(-b.width * 0.56, 0);
        roofShape.lineTo(0, 4.2);
        roofShape.lineTo(b.width * 0.56, 0);
        roofShape.closePath();
        const kRoofGeo = trackDisposable(new THREE.ExtrudeGeometry(roofShape, { depth: b.depth + 2.5, bevelEnabled: false }));
        kRoofGeo.translate(0, b.height + 0.4, -(b.depth + 2.5) * 0.5);
        const kRoof = new THREE.Mesh(kRoofGeo, roofMat);
        const dojoBeam = new THREE.Mesh(unitBoxGeo, woodMat);
        dojoBeam.scale.set(b.width + 1.2, 1.2, b.depth + 1.2);
        dojoBeam.position.y = b.height;
        bGroup.add(kRoof, dojoBeam);
      } else if (b.style === 'gym') {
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
        const roof = new THREE.Mesh(unitBoxGeo, roofMat);
        roof.scale.set(b.width + 1.4, 1.0, b.depth + 1.4);
        roof.position.y = b.height + 0.9;
        bGroup.add(roof);
      }

      const labelTex = trackDisposable(createSignTexture(b.label, '#1E293B', '#F8FAFC', '#38BDF8'));
      const signGeo = trackDisposable(new THREE.PlaneGeometry(Math.min(13, b.width * 0.55), 2.5));
      const signMat = trackDisposable(new THREE.MeshBasicMaterial({ map: labelTex }));
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(0, Math.min(b.height - 1.5, 6.8), b.depth * 0.5 + 0.14);
      bGroup.add(sign);
    }

    worldGroup.add(bGroup);
  }

  // Elevated Campus Skybridges (渡り廊下)
  const bridgeMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.45 }));
  for (const sb of campus.skybridges) {
    const dx = sb.x2 - sb.x1;
    const dz = sb.z2 - sb.z1;
    const len = Math.hypot(dx, dz);
    const bridge = new THREE.Group();
    bridge.position.set((sb.x1 + sb.x2) * 0.5, 8.2, (sb.z1 + sb.z2) * 0.5);
    bridge.rotation.y = Math.atan2(dx, dz);

    const floor = new THREE.Mesh(unitBoxGeo, bridgeMat);
    floor.scale.set(sb.width, 0.7, len);
    floor.position.y = -1.3;
    const glassWall = new THREE.Mesh(unitBoxGeo, glassMat);
    glassWall.scale.set(sb.width - 0.3, 2.2, len);
    const roof = new THREE.Mesh(unitBoxGeo, trimMat);
    roof.scale.set(sb.width + 0.4, 0.45, len + 0.4);
    roof.position.y = 1.3;
    bridge.add(floor, glassWall, roof);
    worldGroup.add(bridge);
  }

  // Instanced Campus Trees (2 draw calls total, excluding any tree overlapping road corridors)
  const visibleTrees = campus.trees.filter((tree) => isPropClearOfTrack(course, tree.x, tree.z, 4.0));
  const trunkGeo = trackDisposable(new THREE.CylinderGeometry(0.45, 0.65, 4.2, 7));
  trunkGeo.translate(0, 2.1, 0);
  const trunkMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#78350F', roughness: 0.9 }));
  const crownGeo = trackDisposable(new THREE.ConeGeometry(2.6, 6.4, 8));
  crownGeo.translate(0, 6.4, 0);
  const crownMat = trackDisposable(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.85 }));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, visibleTrees.length));
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, Math.max(1, visibleTrees.length));
  const cTmp = new THREE.Color();

  if (visibleTrees.length === 0) {
    trunks.visible = false;
    crowns.visible = false;
  } else {
    visibleTrees.forEach((tree, i) => {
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
  }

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

    const railL = new THREE.Mesh(unitBoxGeo, rampSideMat);
    railL.scale.set(0.3, r.height + 0.25, r.length);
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
  const coneGeo = trackDisposable(new THREE.ConeGeometry(0.45, 1.35, 9));
  const busWheelGeo = trackDisposable(new THREE.CylinderGeometry(0.55, 0.55, 2.8, 10));
  busWheelGeo.rotateZ(Math.PI * 0.5);

  for (const obs of course.obstacles) {
    const oGroup = new THREE.Group();
    oGroup.position.set(obs.x, 0, obs.z);
    oGroup.rotation.y = obs.rotY;

    if (obs.kind === 'bus') {
      const body = new THREE.Mesh(unitBoxGeo, busYellowMat);
      body.scale.set(2.6, 2.5, 5.2);
      body.position.y = 1.65;
      body.castShadow = castStaticShadows;
      const win = new THREE.Mesh(unitBoxGeo, busGlassMat);
      win.scale.set(2.68, 0.85, 4.4);
      win.position.y = 2.15;
      const w1 = new THREE.Mesh(busWheelGeo, busGlassMat);
      w1.position.set(0, 0.55, 1.5);
      const w2 = w1.clone();
      w2.position.z = -1.5;
      oGroup.add(body, win, w1, w2);
    } else if (obs.kind === 'barrier') {
      const base = new THREE.Mesh(unitBoxGeo, barrierWhiteMat);
      base.scale.set(4.2, 0.8, 1.1);
      base.position.y = 0.4;
      const top = new THREE.Mesh(unitBoxGeo, barrierOrangeMat);
      top.scale.set(4.4, 0.6, 0.45);
      top.position.y = 1.15;
      oGroup.add(base, top);
    } else {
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

  // Rotating '?' Item Boxes (InstancedMesh = 2 draw calls total instead of 30!)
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
  const boxShadowGeo = trackDisposable(new THREE.CircleGeometry(1.05, 14));
  boxShadowGeo.rotateX(-Math.PI * 0.5);
  const boxShadowMat = trackDisposable(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );

  const boxCount = course.itemBoxCoords.length;
  const itemBoxCubesInst = new THREE.InstancedMesh(boxGeo, boxMat, boxCount);
  const itemBoxShadowsInst = new THREE.InstancedMesh(boxShadowGeo, boxShadowMat, boxCount);
  itemBoxCubesInst.frustumCulled = false;
  itemBoxShadowsInst.frustumCulled = false;

  course.itemBoxCoords.forEach((pt, idx) => {
    dummy.position.set(pt.x, 1.35, pt.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    itemBoxCubesInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(pt.x, 0.055, pt.z);
    dummy.updateMatrix();
    itemBoxShadowsInst.setMatrixAt(idx, dummy.matrix);
  });
  itemBoxCubesInst.instanceMatrix.needsUpdate = true;
  itemBoxShadowsInst.instanceMatrix.needsUpdate = true;
  worldGroup.add(itemBoxCubesInst, itemBoxShadowsInst);

  scene.add(worldGroup);
  return { worldGroup, itemBoxCubesInst, itemBoxShadowsInst, disposables };
}

export function buildHazardMesh(type: 'nerikeshi' | 'pencil'): THREE.Group {
  const group = new THREE.Group();
  if (type === 'nerikeshi') {
    const mat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.92, metalness: 0.02 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), mat);
    core.scale.set(1.25, 0.55, 1.15);
    core.position.y = 0.28;
    const lobe1 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), mat);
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

    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.22, 10), ferruleMat);
    ferrule.rotation.z = Math.PI * 0.5;
    ferrule.position.set(-1.21, 0.26, 0);

    const pinkCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.28, 10), pinkMat);
    pinkCap.rotation.z = Math.PI * 0.5;
    pinkCap.position.set(-1.45, 0.26, 0);

    group.add(shaft, wood, lead, ferrule, pinkCap);
  }
  return group;
}

export function buildProjectileMesh(type: 'eraser' | 'ruler' = 'eraser'): THREE.Group {
  const group = new THREE.Group();
  if (type === 'ruler') {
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
