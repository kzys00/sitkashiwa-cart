import { getCampusDataForCourse, ULTRA_SENSHU_OFFSET } from './campus';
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

/**
 * Builds a jump-over pit gap AND an automatically aligned full-width jump ramp
 * directly before the pit entry lip so players/CPUs launch over without a jump button!
 */
function buildGapWithPreRamp(
  id: string,
  samples: TrackSample[],
  roadHalfWidth: number,
  frac: number,
  gapLength = 8.4
): { gap: TrackGap; ramp: JumpRamp } {
  const center = sampleAtFraction(samples, frac, 0);
  const n = samples.length;

  let span = 1;
  let accum = 0;
  while (accum < gapLength * 0.5 && span < 14) {
    const a = samples[(center.idx + span - 1) % n];
    const b = samples[(center.idx + span) % n];
    accum += Math.hypot(b.x - a.x, b.z - a.z);
    span++;
  }
  const startIdx = (center.idx - span + n) % n;
  const endIdx = (center.idx + span) % n;

  const gap: TrackGap = {
    id,
    startIdx,
    endIdx,
    x: center.x,
    z: center.z,
    rotY: center.rotY,
    width: roadHalfWidth * 2,
    length: gapLength,
  };

  // Walk backwards along spline to place the ramp directly ahead of the pit entry lip
  const rampLength = 9.0;
  const targetBackDist = gapLength * 0.5 + rampLength * 0.5 + 0.4;
  let backIdx = center.idx;
  let backDist = 0;
  const centerSample = samples[center.idx];
  let rx = center.x;
  let rz = center.z;
  let rtx = centerSample.tx;
  let rtz = centerSample.tz;

  for (let steps = 0; steps < 28; steps++) {
    const prevIdx = (backIdx - 1 + n) % n;
    const a = samples[backIdx];
    const b = samples[prevIdx];
    const segLen = Math.hypot(a.x - b.x, a.z - b.z) || 0.001;
    if (backDist + segLen >= targetBackDist) {
      const t = Math.max(0, Math.min(1, (targetBackDist - backDist) / segLen));
      rx = a.x + (b.x - a.x) * t;
      rz = a.z + (b.z - a.z) * t;
      rtx = a.tx + (b.tx - a.tx) * t;
      rtz = a.tz + (b.tz - a.tz) * t;
      break;
    }
    backDist += segLen;
    backIdx = prevIdx;
  }

  const ramp: JumpRamp = {
    id: `${id}_ramp`,
    x: rx,
    z: rz,
    rotY: Math.atan2(rtx, rtz),
    width: Math.max(8.5, roadHalfWidth * 1.45),
    length: rampLength,
    height: 1.75,
    boostSpeed: 9.5,
    launchVy: 12.2,
  };

  return { gap, ramp };
}

// ===========================================================================
// 芝柏コース (Courses 1-3)
// ===========================================================================
const OUTER_CONTROL_POINTS: Vec2[] = [
  { x: -102, z: 132 },
  { x: 4, z: 132 },
  { x: 108, z: 130 },
  { x: 184, z: 102 },
  { x: 198, z: 22 },
  { x: 198, z: -76 },
  { x: 198, z: -168 },
  { x: 148, z: -238 },
  { x: 54, z: -264 },
  { x: -56, z: -262 },
  { x: -158, z: -242 },
  { x: -202, z: -178 },
  { x: -208, z: -84 },
  { x: -210, z: 12 },
  { x: -202, z: 102 },
  { x: -158, z: 132 },
];

const INNER_CONTROL_POINTS: Vec2[] = [
  { x: -94, z: 118 },
  { x: 6, z: 118 },
  { x: 100, z: 118 },
  { x: 174, z: 86 },
  { x: 184, z: 14 },
  { x: 178, z: -56 },
  { x: 140, z: -84 },
  { x: 106, z: -92 },
  { x: 74, z: -124 },
  { x: 42, z: -156 },
  { x: -22, z: -182 },
  { x: -98, z: -162 },
  { x: -118, z: -108 },
  { x: -82, z: -56 },
  { x: -34, z: -34 },
  { x: 8, z: -32 },
  { x: 26, z: -6 },
  { x: 26, z: 42 },
  { x: -48, z: 44 },
  { x: -112, z: 46 },
  { x: -116, z: 96 },
];

const CROSS_CONTROL_POINTS: Vec2[] = [
  { x: -130, z: 68 },
  { x: -134, z: 156 },
  { x: -114, z: 248 },
  { x: -28, z: 286 },
  { x: 54, z: 242 },
  { x: 66, z: 168 },
  { x: 112, z: 126 },
  { x: 168, z: 102 },
  { x: 172, z: 36 },
  { x: 109, z: -8 },
  { x: 107, z: -48 },
  { x: 60, z: -84 },
  { x: 14, z: -146 },
  { x: -54, z: -202 },
  { x: -118, z: -174 },
  { x: -124, z: -92 },
  { x: -112, z: -22 },
  { x: -120, z: 26 },
];

// ===========================================================================
// 専松コース (Senshu Matsudo Courses 1-3)
// ===========================================================================
// 専松1: 400mトラック＆グリーン芝外周GP
const SENSHU_OVAL_POINTS: Vec2[] = [
  { x: -48, z: 156 },  // Start / Finish along South entrance road
  { x: 48, z: 174 },
  { x: 148, z: 146 },  // Past 正門 & 部室棟
  { x: 228, z: 72 },   // East of 1号館・8号館
  { x: 238, z: -24 },  // Behind 6号館・8号館
  { x: 218, z: -138 }, // Behind 4号館
  { x: 128, z: -186 }, // North of 3号館・4号館
  { x: 16, z: -194 },  // Behind 9号館 総合体育館
  { x: -96, z: -168 }, // Behind 10号館 小体育館
  { x: -186, z: -122 }, // Outside 12号テニスコート
  { x: -196, z: -24 }, // Along West rim of 11号グリーン芝・400mトラック
  { x: -168, z: 82 },
  { x: -118, z: 148 }, // Hairpin back to Start straight
];

// 専松2: 校舎回廊・9号総合体育館突破コース
const SENSHU_CAMPUS_POINTS: Vec2[] = [
  { x: 12, z: 110 },   // Start / Finish in front of 1号館 & 11号トラック
  { x: 104, z: 96 },   // Past 1号館南
  { x: 164, z: 50 },   // Between 1号館東 & 8号館
  { x: 158, z: -4 },   // Past 6号館赤屋根館 & 7号館ドーム
  { x: 150, z: -64 },  // Between 3号館 & 4号館
  { x: 100, z: -128 }, // North of 5号館
  { x: 24, z: -178 },  // Curve into 9号館 総合体育館 北扉
  { x: 8, z: -114 },   // Blast straight THROUGH 9号館 総合体育館! (local Z: sin(0.42), cos(0.42))
  { x: -20, z: -178 }, // Wait: let's make sure the 3 points align with 9号館 center (-6, -146)!
  { x: -72, z: -158 }, // Behind 10号館
  { x: -102, z: -96 }, // Between 10号館 & 12号テニスコート
  { x: -64, z: -38 },  // Along 2号館 & 11号トラック東縁
  { x: 46, z: -24 },   // Central Courtyard between 2号館 & 7号館ドーム!
  { x: 96, z: 12 },    // Loop around 7号館ドーム
  { x: 48, z: 14 },    // Between 1号館 & 2号館
  { x: -8, z: 68 },    // Exit front courtyard back to Start straight!
];

// Fix 9号館 pass-through alignment & smooth tight corners
const SENSHU_CAMPUS_ALIGNED_POINTS: Vec2[] = [
  { x: 10, z: 112 },   // Start / Finish along 11号トラック東縁
  { x: 74, z: 90 },    // Front of 1号館 (north of 正門)
  { x: 122, z: 88 },   // Clear corridor between 1号館東 & 正門
  { x: 194, z: 96 },   // Wide curve south-east of 1号館東
  { x: 234, z: 26 },   // Outside 8号館!
  { x: 242, z: -64 },  // Wide curve behind 6号館 & 4号館
  { x: 238, z: -140 }, // Outside north-east corner of 4号館
  { x: 132, z: -188 }, // North curve behind 4号館 & 5号館
  { x: 26, z: -218 },  // Wide entry arc behind 9号館
  { x: -26, z: -220 }, // Broad sweep north-west of 9号館
  { x: -34, z: -202 }, // Align straight with 9号館 north entrance axis
  { x: -20, z: -177 }, // Align 9号館 NW entry door
  { x: -6, z: -146 },  // Straight THROUGH 9号館 総合体育館 center!
  { x: 8, z: -115 },   // Exit 9号館 SE door!
  { x: 24, z: -76 },   // Between 2号館 & 5号館 (under skybridge)
  { x: 64, z: -44 },   // Central Courtyard by 3号館
  { x: 92, z: -18 },   // Wide sweep beside 7号館円形ドーム
  { x: 82, z: 8 },     // Smooth turn past 7号館円形ドーム
  { x: 36, z: 14 },    // Between 1号館 & 2号館
  { x: -24, z: 14 },   // Along 2号館 front plaza
  { x: -58, z: -20 },  // Clear west end of 2号館
  { x: -96, z: -62 },  // Between 10号館 & 12号テニスコート
  { x: -122, z: -44 }, // Smooth bend onto 11号赤トラック西側
  { x: -124, z: 12 },  // Onto 11号赤トラック西側ストレート
  { x: -88, z: 98 },   // Curve back onto Start straight!
];

// 専松3: グリーン芝フィールド＆ドーム縦断スペシャル
const SENSHU_CROSS_POINTS: Vec2[] = [
  { x: -58, z: 150 },  // Start / Finish at South Turf Plaza
  { x: 12, z: 114 },
  { x: 74, z: 90 },
  { x: 122, z: 88 },
  { x: 196, z: 92 },   // Wide curve south-east of 1号館東
  { x: 234, z: 26 },   // Outside 8号館
  { x: 242, z: -64 },  // Wide curve behind 6号館
  { x: 238, z: -140 }, // Outside north-east corner of 4号館
  { x: 132, z: -188 }, // North straight behind 4号館 & 5号館
  { x: 32, z: -196 },  // North of 9号館 総合体育館
  { x: -64, z: -188 }, // North of 10号館
  { x: -136, z: -132 }, // Outside 12号テニスコート
  { x: -148, z: -44 }, // Dive straight into 11号グリーン芝サッカー場!
  { x: -92, z: 26 },   // Center circle of 11号サッカー場!
  { x: -60, z: 74 },   // Diagonal sprint across 11号芝グラウンド
  { x: -108, z: 112 }, // South curve of 400m赤トラック
  { x: -96, z: 144 },  // Smooth merge onto Start straight
];

// ===========================================================================
// 超コース (専松＆芝柏超レース — 1コース限定・芝柏特別ルート〜外周曲線〜専松特別ルート〜別路で帰還)
// ===========================================================================
const OX = ULTRA_SENSHU_OFFSET.x; // 510
const ULTRA_GRAND_POINTS: Vec2[] = [
  // 1. Start inside 芝柏 Special Campus Course
  { x: -94, z: 118 },
  { x: -24, z: 118 },
  { x: -16, z: 74 },   // Between ホール棟 & 家庭科室
  { x: -6, z: 44 },    // Smooth approach past 中央棟東
  { x: 20, z: 22 },    // Clear east of 中央棟 & north of 家庭科室
  { x: 24, z: -8 },    // Through courtyard corridor west of 高校棟
  { x: 8, z: -32 },    // Clear between 中央棟 & 交流館
  { x: -6, z: -96 },   // Between カフェテリア & 交流館
  { x: 14, z: -154 },  // Sweep onto 第1グラウンド edge north of 大体育館
  { x: 114, z: -188 }, // Past テニスコート edge
  { x: 184, z: -94 },  // Exit 芝柏 North-East perimeter!
  // 2. Winding Scenic Inter-Campus Curved Highway (Northern S-Curves)
  { x: 255, z: -88 },
  { x: 332, z: -56 },
  { x: 392, z: -154 }, // Sweeping S-curve!
  { x: 424, z: -228 }, // Wide north-west swing aligning with 専松9号館軸
  // 3. Arrive at 専松 & Run Senshu Special Course!
  { x: OX - 42, z: -226 }, // Straight entry toward 専松9号館北入口軸
  { x: OX - 20, z: -177 }, // Align 9号館 NW entry
  { x: OX - 6, z: -146 },  // Blast straight through 9号館 総合体育館!
  { x: OX + 8, z: -115 },  // Exit 9号館 SE
  { x: OX + 24, z: -76 },  // Between 2号館 & 5号館
  { x: OX + 64, z: -44 },  // Central Courtyard by 3号館
  { x: OX + 92, z: -18 },  // Beside 7号館円形ドーム
  { x: OX + 82, z: 8 },    // Smooth turn around 7号館円形ドーム
  { x: OX + 36, z: 14 },   // Between 1号館 & 2号館
  { x: OX - 24, z: 14 },   // Along 2号館 front plaza
  { x: OX - 58, z: -20 },  // Clear west end of 2号館
  { x: OX - 96, z: -62 },  // Between 10号館 & テニスコート
  { x: OX - 122, z: -44 }, // Smooth bend onto 11号トラック!
  { x: OX - 124, z: 12 },  // Sweep down 11号グリーン芝サッカー場 & 400m赤トラック!
  { x: OX - 58, z: 114 },  // Cross 11号トラック南
  // 4. Return via a DIFFERENT Southern Curved Highway back to 芝柏 Goal!
  { x: OX - 20, z: 212 },
  { x: 382, z: 248 },
  { x: 282, z: 186 },
  { x: 178, z: 224 },  // Sweeping south-east curve approaching 芝柏 第2グラウンド
  { x: 64, z: 204 },   // Smooth sweep south of 芝柏 第2グラウンド
  { x: -64, z: 208 },  // Across 第3グラウンド north edge
  { x: -164, z: 192 }, // Wide sweeping final bend
  { x: -194, z: 146 }, // Smooth entry corner back to Start/Finish straight!
  { x: -156, z: 118 }, // Straighten cleanly onto Start/Finish straight!
];

function createCourse(params: {
  id: CourseId;
  name: string;
  subtitle: string;
  roadHalfWidth: number;
  controlPoints: Vec2[];
  samplesPerSeg?: number;
  gapFracs: number[];
  extraRamps: Array<{ frac: number; lateral?: number; width?: number; length?: number; height?: number }>;
  obstacleSpecs: Array<{ frac: number; lateral: number; kind: TrackObstacle['kind'] }>;
  itemFracs: number[];
  itemSpread?: number;
}): CourseDefinition {
  const { samples, totalLength } = buildClosedSplineSamples(
    params.controlPoints,
    params.samplesPerSeg ?? 18
  );

  const gaps: TrackGap[] = [];
  const ramps: JumpRamp[] = [];

  for (let i = 0; i < params.gapFracs.length; i++) {
    const { gap, ramp } = buildGapWithPreRamp(
      `${params.id}_gap${i + 1}`,
      samples,
      params.roadHalfWidth,
      params.gapFracs[i],
      8.4
    );
    gaps.push(gap);
    ramps.push(ramp);
  }

  for (let i = 0; i < params.extraRamps.length; i++) {
    const spec = params.extraRamps[i];
    const p = sampleAtFraction(samples, spec.frac, spec.lateral ?? 0);
    ramps.push({
      id: `${params.id}_er${i + 1}`,
      x: p.x,
      z: p.z,
      rotY: p.rotY,
      width: spec.width ?? 7.4,
      length: spec.length ?? 9.2,
      height: spec.height ?? 1.7,
      boostSpeed: 9.0,
      launchVy: 11.4,
    });
  }

  const obstacles: TrackObstacle[] = params.obstacleSpecs.map((spec, idx) => {
    const p = sampleAtFraction(samples, spec.frac, spec.lateral);
    return {
      id: `${params.id}_obs${idx + 1}`,
      kind: spec.kind,
      x: p.x,
      z: p.z,
      rotY: p.rotY,
      radius: spec.kind === 'bus' ? 2.5 : spec.kind === 'barrier' ? 2.1 : 1.9,
      height: spec.kind === 'bus' ? 3.4 : spec.kind === 'barrier' ? 1.7 : 1.5,
    };
  });

  const spread = params.itemSpread ?? Math.max(4.0, params.roadHalfWidth * 0.54);
  const itemBoxCoords: Vec2[] = [];
  for (const frac of params.itemFracs) {
    for (const lat of [-spread, 0, spread]) {
      const p = sampleAtFraction(samples, frac, lat);
      itemBoxCoords.push({ x: p.x, z: p.z });
    }
  }

  return {
    id: params.id,
    name: params.name,
    subtitle: params.subtitle,
    roadHalfWidth: params.roadHalfWidth,
    controlPoints: params.controlPoints,
    samples,
    totalLength,
    ramps,
    gaps,
    obstacles,
    itemBoxCoords,
  };
}

export const COURSES: Record<CourseId, CourseDefinition> = {
  outer: createCourse({
    id: 'outer',
    name: 'コース1：芝柏グランド外周GP',
    subtitle: '広い外周道路とジャンプ台つき落とし穴を駆け抜ける最大級サーキット',
    roadHalfWidth: 9.5,
    controlPoints: OUTER_CONTROL_POINTS,
    gapFracs: [0.24, 0.62],
    extraRamps: [{ frac: 0.45, lateral: -2.0 }],
    obstacleSpecs: [
      { frac: 0.14, lateral: 4.5, kind: 'bus' },
      { frac: 0.37, lateral: -4.2, kind: 'barrier' },
      { frac: 0.72, lateral: 4.0, kind: 'cone_cluster' },
      { frac: 0.89, lateral: -4.0, kind: 'bus' },
    ],
    itemFracs: [0.10, 0.33, 0.52, 0.76, 0.93],
  }),
  inner: createCourse({
    id: 'inner',
    name: 'コース2：校舎回廊・大体育館突破',
    subtitle: '建物の間を壁走りしながら大体育館を突き抜けるテクニカルコース',
    roadHalfWidth: 8.5,
    controlPoints: INNER_CONTROL_POINTS,
    gapFracs: [0.50, 0.90],
    extraRamps: [{ frac: 0.385, lateral: 0, width: 7.8, length: 9.2, height: 1.8 }],
    obstacleSpecs: [
      { frac: 0.19, lateral: -3.8, kind: 'barrier' },
      { frac: 0.62, lateral: 3.8, kind: 'bus' },
      { frac: 0.73, lateral: -3.6, kind: 'cone_cluster' },
    ],
    itemFracs: [0.12, 0.29, 0.43, 0.68, 0.83],
  }),
  cross: createCourse({
    id: 'cross',
    name: 'コース3：第1・第3グラウンド縦断',
    subtitle: '第3グラウンドからプール横・第1グラウンド赤トラックを縦断！',
    roadHalfWidth: 9.0,
    controlPoints: CROSS_CONTROL_POINTS,
    gapFracs: [0.25, 0.65],
    extraRamps: [{ frac: 0.48, lateral: 0 }],
    obstacleSpecs: [
      { frac: 0.36, lateral: -4.0, kind: 'bus' },
      { frac: 0.57, lateral: 4.0, kind: 'barrier' },
      { frac: 0.88, lateral: -3.8, kind: 'cone_cluster' },
    ],
    itemFracs: [0.10, 0.31, 0.43, 0.72, 0.92],
  }),
  senshu_oval: createCourse({
    id: 'senshu_oval',
    name: '専松1：グリーン芝外周GP',
    subtitle: '11号グリーンフィールド・400mトラック・全校舎外周を巡る高速コース',
    roadHalfWidth: 9.5,
    controlPoints: SENSHU_OVAL_POINTS,
    gapFracs: [0.28, 0.68],
    extraRamps: [{ frac: 0.48, lateral: 0 }],
    obstacleSpecs: [
      { frac: 0.16, lateral: 4.2, kind: 'bus' },
      { frac: 0.40, lateral: -4.0, kind: 'barrier' },
      { frac: 0.81, lateral: 3.8, kind: 'cone_cluster' },
    ],
    itemFracs: [0.11, 0.36, 0.56, 0.76, 0.91],
  }),
  senshu_campus: createCourse({
    id: 'senshu_campus',
    name: '専松2：7号館ドーム・9号体育館突破',
    subtitle: '7号館円形ドーム横を抜け、9号総合体育館の中を突き抜ける名物コース！',
    roadHalfWidth: 8.4,
    controlPoints: SENSHU_CAMPUS_ALIGNED_POINTS,
    gapFracs: [0.14, 0.87],
    extraRamps: [{ frac: 0.46, lateral: 0 }],
    obstacleSpecs: [
      { frac: 0.07, lateral: -3.5, kind: 'barrier' },
      { frac: 0.58, lateral: 3.6, kind: 'cone_cluster' },
      { frac: 0.89, lateral: -3.6, kind: 'bus' },
    ],
    itemFracs: [0.10, 0.34, 0.52, 0.68, 0.93],
  }),
  senshu_cross: createCourse({
    id: 'senshu_cross',
    name: '専松3：11号芝＆赤トラック縦断',
    subtitle: '11号人工芝サッカー場と400m赤トラックを豪快に斜め横断する特設ルート',
    roadHalfWidth: 9.0,
    controlPoints: SENSHU_CROSS_POINTS,
    gapFracs: [0.33, 0.74],
    extraRamps: [{ frac: 0.54, lateral: 0 }],
    obstacleSpecs: [
      { frac: 0.21, lateral: 3.8, kind: 'bus' },
      { frac: 0.46, lateral: -3.8, kind: 'barrier' },
      { frac: 0.87, lateral: 3.8, kind: 'cone_cluster' },
    ],
    itemFracs: [0.12, 0.41, 0.62, 0.81, 0.94],
  }),
  ultra_grand: createCourse({
    id: 'ultra_grand',
    name: '超レース：専松＆芝柏横断GP',
    subtitle: '芝柏特別ルート→S字連絡高速→専松特別ルート→別路帰還の超ロング決戦！',
    roadHalfWidth: 9.6,
    controlPoints: ULTRA_GRAND_POINTS,
    samplesPerSeg: 22,
    gapFracs: [0.30, 0.58, 0.82],
    extraRamps: [
      { frac: 0.14, lateral: 0 },
      { frac: 0.44, lateral: 0 },
      { frac: 0.70, lateral: 0 },
    ],
    obstacleSpecs: [
      { frac: 0.08, lateral: 4.0, kind: 'barrier' },
      { frac: 0.36, lateral: -4.2, kind: 'bus' },
      { frac: 0.51, lateral: 4.0, kind: 'cone_cluster' },
      { frac: 0.75, lateral: -4.2, kind: 'bus' },
      { frac: 0.91, lateral: 4.0, kind: 'barrier' },
    ],
    itemFracs: [0.06, 0.22, 0.38, 0.48, 0.64, 0.76, 0.93],
  }),
};

export function isSampleInGap(course: CourseDefinition, idx: number): TrackGap | null {
  for (const gap of course.gaps) {
    if (gap.startIdx <= gap.endIdx) {
      if (idx >= gap.startIdx && idx <= gap.endIdx) return gap;
    } else {
      if (idx >= gap.startIdx || idx <= gap.endIdx) return gap;
    }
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
    const windowRadius = 28;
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
    if (bestDistSq < 1800) {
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
  isCircle?: boolean;
}> {
  const { buildings } = getCampusDataForCourse(courseId);

  const boxes: Array<{
    id: string;
    x: number;
    z: number;
    halfW: number;
    halfD: number;
    rotY: number;
    isCircle?: boolean;
  }> = [];

  for (const b of buildings) {
    const allowGymTunnel =
      courseId === 'inner' ||
      courseId === 'senshu_campus' ||
      (courseId === 'ultra_grand' && b.id === 'senshu_9gokan');
    if (allowGymTunnel && b.allowInnerPassThrough && b.passThroughHalfWidth) {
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
    } else if (b.style === 'dome') {
      boxes.push({
        id: b.id,
        x: b.x,
        z: b.z,
        halfW: b.width * 0.48,
        halfD: b.depth * 0.48,
        rotY: 0,
        isCircle: true,
      });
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
    if (box.isCircle) {
      const dx = px - box.x;
      const dz = pz - box.z;
      const minD = box.halfW + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        hit = true;
        const d = Math.sqrt(d2) || 0.01;
        px = box.x + (dx / d) * minD;
        pz = box.z + (dz / d) * minD;
      }
      continue;
    }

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

export function isNearBuilding(courseId: CourseId, x: number, z: number, margin = 2.0): boolean {
  return resolveBuildingCollision(courseId, x, z, margin).hit;
}

export function isPropClearOfTrack(
  course: CourseDefinition,
  x: number,
  z: number,
  clearanceRadius: number
): boolean {
  return getNearestTrackInfo(course, x, z).dist >= course.roadHalfWidth + clearanceRadius;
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
