import { CAMPUS_BUILDINGS } from './campus';
import type { CourseId } from './types';

export interface Vec2 {
  x: number;
  z: number;
}

export interface TrackSample {
  x: number;
  z: number;
  tx: number; // unit tangent X
  tz: number; // unit tangent Z
  nx: number; // unit right-normal X
  nz: number; // unit right-normal Z
}

export interface JumpRamp {
  id: string;
  x: number;
  z: number;
  rotY: number; // forward heading of ramp
  width: number;
  length: number;
  height: number;
  boostSpeed: number;
  launchVy: number;
}

export interface TrackGap {
  id: string;
  startIdx: number;
  endIdx: number;
  x: number;
  z: number;
  rotY: number;
  width: number;
  length: number;
}

export interface TrackObstacle {
  id: string;
  kind: 'bus' | 'barrier' | 'cone_cluster';
  x: number;
  z: number;
  rotY: number;
  radius: number;
  height: number;
}

export interface CourseDefinition {
  id: CourseId;
  name: string;
  subtitle: string;
  roadHalfWidth: number;
  controlPoints: Vec2[];
  samples: TrackSample[];
  totalLength: number;
  ramps: JumpRamp[];
  gaps: TrackGap[];
  obstacles: TrackObstacle[];
  itemBoxCoords: Vec2[];
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function buildClosedSplineSamples(
  points: Vec2[],
  samplesPerSegment = 18
): { samples: TrackSample[]; totalLength: number } {
  const n = points.length;
  const raw: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      raw.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }
  }

  const m = raw.length;
  const samples: TrackSample[] = [];
  let totalLength = 0;

  for (let i = 0; i < m; i++) {
    const prev = raw[(i - 1 + m) % m];
    const curr = raw[i];
    const next = raw[(i + 1) % m];
    totalLength += Math.hypot(next.x - curr.x, next.z - curr.z);

    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    samples.push({ x: curr.x, z: curr.z, tx, tz, nx, nz });
  }

  return { samples, totalLength };
}

function sampleAtFraction(
  samples: TrackSample[],
  t: number,
  lateralOffset = 0
): {
  idx: number;
  x: number;
  z: number;
  rotY: number;
} {
  const idx = Math.floor((((t % 1) + 1) % 1) * samples.length) % samples.length;
  const s = samples[idx];
  return {
    idx,
    x: s.x + s.nx * lateralOffset,
    z: s.z + s.nz * lateralOffset,
    rotY: Math.atan2(s.tx, s.tz),
  };
}

function buildGapAtFraction(
  id: string,
  samples: TrackSample[],
  roadHalfWidth: number,
  frac: number,
  gapLength = 8.2
): TrackGap {
  const center = sampleAtFraction(samples, frac, 0);
  const n = samples.length;
  // Estimate sample span covering gapLength
  let span = 1;
  let accum = 0;
  while (accum < gapLength * 0.5 && span < 12) {
    const a = samples[(center.idx + span - 1) % n];
    const b = samples[(center.idx + span) % n];
    accum += Math.hypot(b.x - a.x, b.z - a.z);
    span++;
  }
  const startIdx = (center.idx - span + n) % n;
  const endIdx = (center.idx + span) % n;

  return {
    id,
    startIdx,
    endIdx,
    x: center.x,
    z: center.z,
    rotY: center.rotY,
    width: roadHalfWidth * 2,
    length: gapLength,
  };
}

// コース1: 芝柏グランド外周GP (Large sweeping perimeter circuit)
const OUTER_CONTROL_POINTS: Vec2[] = [
  { x: -102, z: 132 }, // Start / Finish straight (South of ホール棟)
  { x: 0, z: 134 },
  { x: 104, z: 132 },
  { x: 176, z: 108 }, // Curve past 弓道場
  { x: 196, z: 24 },  // East Perimeter Straight
  { x: 196, z: -78 }, // Past プール
  { x: 188, z: -176 }, // Past テニスコート
  { x: 146, z: -244 }, // NE Hairpin behind 大体育館
  { x: 54, z: -264 },  // North Backstretch behind 第1グラウンド
  { x: -56, z: -262 },
  { x: -156, z: -242 }, // NW corner near 増尾城址公園
  { x: -202, z: -178 },
  { x: -206, z: -84 }, // Along 第1グラウンド赤トラック & クラブ棟
  { x: -206, z: 12 },  // Past 図書館
  { x: -198, z: 98 },  // Past 正門 & バス停
  { x: -156, z: 130 }, // Sweeping parking curve back to finish
];

// コース2: 校舎回廊・大体育館突破コース (Building canyon walls + drive through 大体育館)
const INNER_CONTROL_POINTS: Vec2[] = [
  { x: -94, z: 120 }, // Start / Finish straight
  { x: 2, z: 122 },
  { x: 96, z: 122 },
  { x: 168, z: 92 },  // Past 弓道場
  { x: 186, z: 18 },  // East curve past 小体育館
  { x: 178, z: -56 }, // Outside プール
  { x: 146, z: -90 },
  { x: 118, z: -108 }, // Align with 大体育館 SE entrance
  { x: 88, z: -138 },  // Blast straight THROUGH 大体育館 basketball floor!
  { x: 54, z: -172 },  // Exit 大体育館 NW door
  { x: -18, z: -188 }, // Along 第1グラウンド south edge
  { x: -98, z: -166 },
  { x: -124, z: -116 }, // Between クラブ棟 & カフェテリア
  { x: -86, z: -64 },   // 中庭西
  { x: -40, z: -42 },   // 中庭センター
  { x: 8, z: -42 },     // Between 交流館 & 中央棟
  { x: 26, z: -10 },    // Between 中央棟 & 高校棟!
  { x: 22, z: 42 },     // Corner into 中央棟・ホール棟 canyon
  { x: -46, z: 42 },    // Straight between 中央棟 and ホール棟!
  { x: -108, z: 46 },   // Between 図書館・ホール棟
  { x: -112, z: 98 },   // Turn back onto start straight
];

// コース3: 第1・第3グラウンド縦断スペシャル (Deep 第3グラウンド + プール横 + 第1グラウンド縦断)
const CROSS_CONTROL_POINTS: Vec2[] = [
  { x: -130, z: 68 },  // Start / Finish near 正門・前庭
  { x: -134, z: 152 }, // Down curved parking road
  { x: -128, z: 238 }, // Deep into 第3グラウンド!
  { x: -48, z: 268 },  // 第3グラウンド south curve
  { x: 32, z: 238 },   // 第3グラウンド east exit
  { x: 42, z: 162 },   // Across 第2グラウンド
  { x: 96, z: 122 },   // South of 弓道場
  { x: 162, z: 98 },   // Wide curve east of 弓道場
  { x: 168, z: 32 },   // East of 小体育館
  { x: 109, z: -12 },   // Thread cleanly between 高校棟 & プール!
  { x: 107, z: -48 },
  { x: 64, z: -96 },   // Between 大体育館 & 交流館
  { x: 14, z: -158 },  // Enter 第1グラウンド!
  { x: -56, z: -206 }, // 第1グラウンド center-north
  { x: -118, z: -178 }, // 第1グラウンド red track!
  { x: -124, z: -96 }, // Between クラブ棟 & カフェテリア
  { x: -108, z: -24 }, // Between 図書館 & 中央棟!
  { x: -118, z: 26 },  // Back past 正門 to Start straight
];

function createOuterCourse(): CourseDefinition {
  const roadHalfWidth = 9.5;
  const { samples, totalLength } = buildClosedSplineSamples(OUTER_CONTROL_POINTS, 18);

  const rampA = sampleAtFraction(samples, 0.08, 0);
  const rampB = sampleAtFraction(samples, 0.48, -2.5);
  const rampC = sampleAtFraction(samples, 0.78, 2.5);

  // Two thrilling jump gaps (one preceded by ramp/speed, one clean timing jump!)
  const gap1 = buildGapAtFraction('ogap1', samples, roadHalfWidth, 0.24, 8.6);
  const gap2 = buildGapAtFraction('ogap2', samples, roadHalfWidth, 0.62, 8.6);

  const obsA = sampleAtFraction(samples, 0.16, 4.5);
  const obsB = sampleAtFraction(samples, 0.38, -4.2);
  const obsC = sampleAtFraction(samples, 0.70, 4.0);
  const obsD = sampleAtFraction(samples, 0.90, -4.0);

  const itemCoords: Vec2[] = [];
  for (const frac of [0.12, 0.33, 0.55, 0.74, 0.93]) {
    for (const lat of [-5.2, 0, 5.2]) {
      const p = sampleAtFraction(samples, frac, lat);
      itemCoords.push({ x: p.x, z: p.z });
    }
  }

  return {
    id: 'outer',
    name: 'コース1：芝柏グランド外周GP',
    subtitle: '広い外周道路とジャンプ穴を駆け抜ける最大級サーキット',
    roadHalfWidth,
    controlPoints: OUTER_CONTROL_POINTS,
    samples,
    totalLength,
    ramps: [
      { id: 'r1', x: rampA.x, z: rampA.z, rotY: rampA.rotY, width: 7.5, length: 9.5, height: 1.7, boostSpeed: 9, launchVy: 11.2 },
      { id: 'r2', x: rampB.x, z: rampB.z, rotY: rampB.rotY, width: 7.0, length: 9.0, height: 1.6, boostSpeed: 8.5, launchVy: 10.8 },
      { id: 'r3', x: rampC.x, z: rampC.z, rotY: rampC.rotY, width: 7.5, length: 9.5, height: 1.7, boostSpeed: 9, launchVy: 11.2 },
    ],
    gaps: [gap1, gap2],
    obstacles: [
      { id: 'o1', kind: 'bus', x: obsA.x, z: obsA.z, rotY: obsA.rotY, radius: 2.5, height: 3.4 },
      { id: 'o2', kind: 'barrier', x: obsB.x, z: obsB.z, rotY: obsB.rotY, radius: 2.1, height: 1.7 },
      { id: 'o3', kind: 'cone_cluster', x: obsC.x, z: obsC.z, rotY: obsC.rotY, radius: 1.9, height: 1.5 },
      { id: 'o4', kind: 'bus', x: obsD.x, z: obsD.z, rotY: obsD.rotY, radius: 2.5, height: 3.4 },
    ],
    itemBoxCoords: itemCoords,
  };
}

function createInnerCourse(): CourseDefinition {
  const roadHalfWidth = 8.5;
  const { samples, totalLength } = buildClosedSplineSamples(INNER_CONTROL_POINTS, 18);

  const rampA = sampleAtFraction(samples, 0.06, 0);
  const rampGym = sampleAtFraction(samples, 0.37, 0); // Inside 大体育館!
  const rampC = sampleAtFraction(samples, 0.80, 0);  // In canyon between 中央棟 & ホール棟!

  const gap1 = buildGapAtFraction('igap1', samples, roadHalfWidth, 0.50, 8.4);
  const gap2 = buildGapAtFraction('igap2', samples, roadHalfWidth, 0.90, 8.4);

  const obsA = sampleAtFraction(samples, 0.21, -3.8);
  const obsB = sampleAtFraction(samples, 0.62, 3.8);
  const obsC = sampleAtFraction(samples, 0.72, -3.6);

  const itemCoords: Vec2[] = [];
  for (const frac of [0.13, 0.29, 0.45, 0.67, 0.85]) {
    for (const lat of [-4.4, 0, 4.4]) {
      const p = sampleAtFraction(samples, frac, lat);
      itemCoords.push({ x: p.x, z: p.z });
    }
  }

  return {
    id: 'inner',
    name: 'コース2：校舎回廊・大体育館突破',
    subtitle: '建物の間を壁走りしながら大体育館を突き抜けるテクニカルコース',
    roadHalfWidth,
    controlPoints: INNER_CONTROL_POINTS,
    samples,
    totalLength,
    ramps: [
      { id: 'ir1', x: rampA.x, z: rampA.z, rotY: rampA.rotY, width: 7.0, length: 9.0, height: 1.6, boostSpeed: 8.5, launchVy: 10.8 },
      { id: 'ir_gym', x: rampGym.x, z: rampGym.z, rotY: rampGym.rotY, width: 7.5, length: 9.5, height: 1.8, boostSpeed: 10.0, launchVy: 11.6 },
      { id: 'ir3', x: rampC.x, z: rampC.z, rotY: rampC.rotY, width: 6.8, length: 8.5, height: 1.6, boostSpeed: 8.5, launchVy: 10.8 },
    ],
    gaps: [gap1, gap2],
    obstacles: [
      { id: 'io1', kind: 'barrier', x: obsA.x, z: obsA.z, rotY: obsA.rotY, radius: 2.1, height: 1.7 },
      { id: 'io2', kind: 'bus', x: obsB.x, z: obsB.z, rotY: obsB.rotY, radius: 2.4, height: 3.4 },
      { id: 'io3', kind: 'cone_cluster', x: obsC.x, z: obsC.z, rotY: obsC.rotY, radius: 1.9, height: 1.5 },
    ],
    itemBoxCoords: itemCoords,
  };
}

function createCrossCourse(): CourseDefinition {
  const roadHalfWidth = 9.0;
  const { samples, totalLength } = buildClosedSplineSamples(CROSS_CONTROL_POINTS, 18);

  const rampA = sampleAtFraction(samples, 0.14, 0); // Into 第3グラウンド
  const rampB = sampleAtFraction(samples, 0.50, 0); // Between 高校棟 & プール
  const rampC = sampleAtFraction(samples, 0.74, 0); // Across 第1グラウンド

  const gap1 = buildGapAtFraction('cgap1', samples, roadHalfWidth, 0.25, 8.6);
  const gap2 = buildGapAtFraction('cgap2', samples, roadHalfWidth, 0.65, 8.6);

  const obsA = sampleAtFraction(samples, 0.35, -4.0);
  const obsB = sampleAtFraction(samples, 0.58, 4.0);
  const obsC = sampleAtFraction(samples, 0.88, -3.8);

  const itemCoords: Vec2[] = [];
  for (const frac of [0.10, 0.30, 0.45, 0.70, 0.92]) {
    for (const lat of [-4.8, 0, 4.8]) {
      const p = sampleAtFraction(samples, frac, lat);
      itemCoords.push({ x: p.x, z: p.z });
    }
  }

  return {
    id: 'cross',
    name: 'コース3：第1・第3グラウンド縦断',
    subtitle: '第3グラウンドからプール横・第1グラウンド赤トラックを縦断！',
    roadHalfWidth,
    controlPoints: CROSS_CONTROL_POINTS,
    samples,
    totalLength,
    ramps: [
      { id: 'cr1', x: rampA.x, z: rampA.z, rotY: rampA.rotY, width: 7.2, length: 9.0, height: 1.6, boostSpeed: 8.5, launchVy: 10.8 },
      { id: 'cr2', x: rampB.x, z: rampB.z, rotY: rampB.rotY, width: 6.8, length: 8.5, height: 1.6, boostSpeed: 9.0, launchVy: 11.2 },
      { id: 'cr3', x: rampC.x, z: rampC.z, rotY: rampC.rotY, width: 7.5, length: 9.5, height: 1.7, boostSpeed: 9.5, launchVy: 11.4 },
    ],
    gaps: [gap1, gap2],
    obstacles: [
      { id: 'co1', kind: 'bus', x: obsA.x, z: obsA.z, rotY: obsA.rotY, radius: 2.5, height: 3.4 },
      { id: 'co2', kind: 'barrier', x: obsB.x, z: obsB.z, rotY: obsB.rotY, radius: 2.1, height: 1.7 },
      { id: 'co3', kind: 'cone_cluster', x: obsC.x, z: obsC.z, rotY: obsC.rotY, radius: 1.9, height: 1.5 },
    ],
    itemBoxCoords: itemCoords,
  };
}

export const COURSES: Record<CourseId, CourseDefinition> = {
  outer: createOuterCourse(),
  inner: createInnerCourse(),
  cross: createCrossCourse(),
};

export function isSampleInGap(course: CourseDefinition, idx: number): TrackGap | null {
  const n = course.samples.length;
  for (const gap of course.gaps) {
    if (gap.startIdx <= gap.endIdx) {
      if (idx >= gap.startIdx && idx <= gap.endIdx) return gap;
    } else {
      if (idx >= gap.startIdx || idx <= gap.endIdx) return gap;
    }
    // safety wrap check unused
    void n;
  }
  return null;
}

export function getNearestTrackInfo(
  course: CourseDefinition,
  x: number,
  z: number,
  hintIdx?: number
): { idx: number; distSq: number; dist: number; sample: TrackSample } {
  const samples = course.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIdx !== undefined) {
    const windowRadius = 26;
    for (let offset = -windowRadius; offset <= windowRadius; offset++) {
      const idx = (hintIdx + offset + n) % n;
      const s = samples[idx];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
    if (bestDistSq < 1600) {
      return {
        idx: bestIdx,
        distSq: bestDistSq,
        dist: Math.sqrt(bestDistSq),
        sample: samples[bestIdx],
      };
    }
  }

  for (let i = 0; i < n; i++) {
    const s = samples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }

  return {
    idx: bestIdx,
    distSq: bestDistSq,
    dist: Math.sqrt(bestDistSq),
    sample: samples[bestIdx],
  };
}

export function getSurfaceAt(
  course: CourseDefinition,
  x: number,
  z: number
): { groundY: number; ramp: JumpRamp | null; inGap: TrackGap | null } {
  for (const ramp of course.ramps) {
    const dx = x - ramp.x;
    const dz = z - ramp.z;
    const cos = Math.cos(ramp.rotY);
    const sin = Math.sin(ramp.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const halfW = ramp.width * 0.5;
    const halfL = ramp.length * 0.5;
    if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL) {
      const t = (lz + halfL) / ramp.length;
      return { groundY: Math.max(0, t * ramp.height), ramp, inGap: null };
    }
  }

  for (const gap of course.gaps) {
    const dx = x - gap.x;
    const dz = z - gap.z;
    const cos = Math.cos(gap.rotY);
    const sin = Math.sin(gap.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= gap.width * 0.5 + 0.8 && Math.abs(lz) <= gap.length * 0.5) {
      return { groundY: -10, ramp: null, inGap: gap };
    }
  }

  return { groundY: 0, ramp: null, inGap: null };
}

export function getBuildingColliders(courseId: CourseId): Array<{
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  rotY: number;
}> {
  const boxes: Array<{
    id: string;
    x: number;
    z: number;
    halfW: number;
    halfD: number;
    rotY: number;
  }> = [];

  for (const b of CAMPUS_BUILDINGS) {
    if (courseId === 'inner' && b.allowInnerPassThrough && b.passThroughHalfWidth) {
      const wingWidth = (b.width - b.passThroughHalfWidth * 2) * 0.5;
      if (wingWidth > 1) {
        const offset = b.passThroughHalfWidth + wingWidth * 0.5;
        const cos = Math.cos(b.rotY);
        const sin = Math.sin(b.rotY);
        boxes.push({
          id: `${b.id}_left`,
          x: b.x - offset * cos,
          z: b.z + offset * sin,
          halfW: wingWidth * 0.5,
          halfD: b.depth * 0.5,
          rotY: b.rotY,
        });
        boxes.push({
          id: `${b.id}_right`,
          x: b.x + offset * cos,
          z: b.z - offset * sin,
          halfW: wingWidth * 0.5,
          halfD: b.depth * 0.5,
          rotY: b.rotY,
        });
      }
    } else {
      boxes.push({
        id: b.id,
        x: b.x,
        z: b.z,
        halfW: b.width * 0.5,
        halfD: b.depth * 0.5,
        rotY: b.rotY,
      });
    }
  }
  return boxes;
}

export function resolveBuildingCollision(
  courseId: CourseId,
  x: number,
  z: number,
  radius: number
): { x: number; z: number; hit: boolean } {
  const colliders = getBuildingColliders(courseId);
  let px = x;
  let pz = z;
  let hit = false;

  for (const box of colliders) {
    const dx = px - box.x;
    const dz = pz - box.z;
    const cos = Math.cos(box.rotY);
    const sin = Math.sin(box.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    const clampedX = Math.max(-box.halfW, Math.min(box.halfW, lx));
    const clampedZ = Math.max(-box.halfD, Math.min(box.halfD, lz));
    const diffX = lx - clampedX;
    const diffZ = lz - clampedZ;
    const distSq = diffX * diffX + diffZ * diffZ;

    if (distSq < radius * radius) {
      hit = true;
      let pushX = 0;
      let pushZ = 0;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const pen = radius - dist;
        pushX = (diffX / dist) * pen;
        pushZ = (diffZ / dist) * pen;
      } else {
        const penX = box.halfW - Math.abs(lx) + radius;
        const penZ = box.halfD - Math.abs(lz) + radius;
        if (penX < penZ) {
          pushX = lx >= 0 ? penX : -penX;
        } else {
          pushZ = lz >= 0 ? penZ : -penZ;
        }
      }
      px += pushX * cos + pushZ * sin;
      pz += -pushX * sin + pushZ * cos;
    }
  }

  return { x: px, z: pz, hit };
}

/**
 * Checks if a road edge point (x, z) sits inside or too close to any building collider,
 * so roadside fences automatically yield to adjacent building walls!
 */
export function isNearBuilding(courseId: CourseId, x: number, z: number, margin = 2.0): boolean {
  return resolveBuildingCollision(courseId, x, z, margin).hit;
}

export function getStartingGridSlot(
  course: CourseDefinition,
  slotIndex: number
): { x: number; z: number; heading: number } {
  const n = course.samples.length;
  const row = Math.floor(slotIndex / 2);
  const col = slotIndex % 2;
  const sampleIdx = (n - 5 - row * 4 + n) % n;
  const s = course.samples[sampleIdx];
  const lateral = col === 0 ? -3.2 : 3.2;
  return {
    x: s.x + s.nx * lateral,
    z: s.z + s.nz * lateral,
    heading: Math.atan2(s.tx, s.tz),
  };
}
