import type { CourseId, GameEdition } from './types';

export interface CampusBuilding {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;  // local X size
  depth: number;  // local Z size
  height: number;
  rotY: number;   // radians
  color: string;
  roofColor: string;
  style:
    | 'chuo'
    | 'library'
    | 'hall'
    | 'gym'
    | 'arched_gym'
    | 'dome'
    | 'pitched_hall'
    | 'cafeteria'
    | 'pool'
    | 'kyudo'
    | 'koukou'
    | 'academic'
    | 'gate'
    | 'bus_stop';
  /** If true, designated indoor courses open a wide drive-through lane along local Z axis */
  allowInnerPassThrough?: boolean;
  passThroughHalfWidth?: number;
}

export interface CampusZone {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  rotY: number;
  kind: 'grass' | 'sand' | 'tennis' | 'courtyard' | 'parking' | 'red_track' | 'plaza' | 'soccer_oval';
}

export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
}

export interface SkybridgeDef {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
}

export const ULTRA_SENSHU_OFFSET = { x: 510, z: 0 } as const;

// ---------------------------------------------------------------------------
// 1. 芝浦工業大学柏 (Shibaura Kashiwa) Campus
// ---------------------------------------------------------------------------
export const CAMPUS_BUILDINGS: CampusBuilding[] = [
  {
    id: 'chuo',
    label: '中央棟・売店',
    x: -44,
    z: 12,
    width: 92,
    depth: 26,
    height: 19,
    rotY: 0,
    color: '#E2E8F0',
    roofColor: '#64748B',
    style: 'chuo',
  },
  {
    id: 'koukou',
    label: '高校棟・自習室',
    x: 68,
    z: -22,
    width: 66,
    depth: 22,
    height: 21,
    rotY: 0.72,
    color: '#F1F5F9',
    roofColor: '#475569',
    style: 'koukou',
  },
  {
    id: 'library',
    label: '図書館',
    x: -152,
    z: -12,
    width: 38,
    depth: 26,
    height: 15,
    rotY: 0.3,
    color: '#CBD5E1',
    roofColor: '#94A3B8',
    style: 'library',
  },
  {
    id: 'hall',
    label: 'ホール棟',
    x: -54,
    z: 76,
    width: 48,
    depth: 24,
    height: 17,
    rotY: 0.08,
    color: '#E2E8F0',
    roofColor: '#475569',
    style: 'hall',
  },
  {
    id: 'kateika',
    label: '家庭科室',
    x: 6,
    z: 74,
    width: 22,
    depth: 16,
    height: 9.5,
    rotY: 0,
    color: '#CBD5E1',
    roofColor: '#64748B',
    style: 'academic',
  },
  {
    id: 'cafeteria',
    label: 'カフェテリア',
    x: -34,
    z: -84,
    width: 46,
    depth: 20,
    height: 12,
    rotY: 0.65,
    color: '#F8FAFC',
    roofColor: '#3B82F6',
    style: 'cafeteria',
  },
  {
    id: 'koryukan',
    label: '交流館',
    x: 24,
    z: -64,
    width: 22,
    depth: 22,
    height: 13.5,
    rotY: 0.74,
    color: '#E2E8F0',
    roofColor: '#0F766E',
    style: 'academic',
  },
  {
    id: 'club',
    label: 'クラブ棟',
    x: -152,
    z: -88,
    width: 20,
    depth: 14,
    height: 9,
    rotY: 0.25,
    color: '#CBD5E1',
    roofColor: '#475569',
    style: 'academic',
  },
  {
    id: 'main_gym',
    label: '大体育館',
    x: 74,
    z: -124,
    width: 56,
    depth: 50,
    height: 20,
    rotY: Math.PI / 4,
    color: '#E2E8F0',
    roofColor: '#CBD5E1',
    style: 'gym',
    allowInnerPassThrough: true,
    passThroughHalfWidth: 10.5,
  },
  {
    id: 'pool',
    label: 'プール',
    x: 138,
    z: -32,
    width: 28,
    depth: 44,
    height: 8,
    rotY: 0.24,
    color: '#BAE6FD',
    roofColor: '#0284C7',
    style: 'pool',
  },
  {
    id: 'small_gym',
    label: '小体育館',
    x: 100,
    z: 38,
    width: 42,
    depth: 26,
    height: 15,
    rotY: 0.72,
    color: '#E2E8F0',
    roofColor: '#475569',
    style: 'gym',
  },
  {
    id: 'kyudo',
    label: '弓道場',
    x: 136,
    z: 86,
    width: 32,
    depth: 16,
    height: 8,
    rotY: 0.72,
    color: '#D6D3D1',
    roofColor: '#78350F',
    style: 'kyudo',
  },
  {
    id: 'seimon',
    label: '正門',
    x: -168,
    z: 46,
    width: 10,
    depth: 22,
    height: 6,
    rotY: 0.22,
    color: '#94A3B8',
    roofColor: '#334155',
    style: 'gate',
  },
  {
    id: 'bus_stop',
    label: 'バス停',
    x: -176,
    z: 90,
    width: 8,
    depth: 16,
    height: 4.5,
    rotY: 0.22,
    color: '#F1F5F9',
    roofColor: '#0EA5E9',
    style: 'bus_stop',
  },
];

export const CAMPUS_SKYBRIDGES: SkybridgeDef[] = [
  { x1: -58, z1: -1, x2: -46, z2: -74, width: 4.5 },
  { x1: -14, z1: -95, x2: 46, z2: -118, width: 4.5 },
  { x1: 2, z1: 10, x2: 38, z2: 2, width: 5.0 },
  { x1: 62, z1: -42, x2: 72, z2: -94, width: 5.0 },
  { x1: 72, z1: 4, x2: 88, z2: 20, width: 4.2 },
  { x1: 88, z1: -12, x2: 106, z2: 6, width: 4.2 },
  { x1: -54, z1: 25, x2: -54, z2: 64, width: 4.6 },
];

export const CAMPUS_ZONES: CampusZone[] = [
  {
    id: 'ground1',
    label: '第1グラウンド',
    x: -56,
    z: -186,
    width: 156,
    depth: 120,
    rotY: -0.06,
    kind: 'grass',
  },
  {
    id: 'ground1_track',
    label: 'トラック',
    x: -124,
    z: -182,
    width: 18,
    depth: 112,
    rotY: -0.22,
    kind: 'red_track',
  },
  {
    id: 'tennis',
    label: 'テニスコート',
    x: 150,
    z: -168,
    width: 68,
    depth: 56,
    rotY: 0.32,
    kind: 'tennis',
  },
  {
    id: 'ground2',
    label: '第2グラウンド',
    x: 42,
    z: 162,
    width: 118,
    depth: 54,
    rotY: -0.14,
    kind: 'parking',
  },
  {
    id: 'ground3',
    label: '第3グラウンド',
    x: -44,
    z: 242,
    width: 210,
    depth: 98,
    rotY: 0.42,
    kind: 'sand',
  },
  {
    id: 'courtyard',
    label: '中庭',
    x: -18,
    z: -34,
    width: 46,
    depth: 32,
    rotY: 0,
    kind: 'courtyard',
  },
  {
    id: 'maeniwa',
    label: '前庭',
    x: -130,
    z: 28,
    width: 34,
    depth: 22,
    rotY: 0.22,
    kind: 'plaza',
  },
  {
    id: 'parking_central',
    label: '駐車場',
    x: -116,
    z: 120,
    width: 52,
    depth: 32,
    rotY: -0.14,
    kind: 'parking',
  },
  {
    id: 'parking_west',
    label: '駐車場',
    x: -178,
    z: 184,
    width: 38,
    depth: 82,
    rotY: -0.42,
    kind: 'parking',
  },
];

export const CAMPUS_TREES: TreeSpot[] = (() => {
  const spots: TreeSpot[] = [];
  for (let x = -248; x <= 238; x += 36) {
    spots.push({ x, z: -296 - (Math.abs(x) % 24), scale: 1.45 });
  }
  for (let z = -255; z <= 225; z += 42) {
    spots.push({ x: 240 + (Math.abs(z) % 18), z, scale: 1.4 });
  }
  for (let x = -230; x <= 210; x += 40) {
    spots.push({ x, z: 328 + (Math.abs(x) % 16), scale: 1.45 });
  }
  for (let z = -268; z <= 285; z += 38) {
    spots.push({ x: -246 - (Math.abs(z) % 20), z, scale: 1.55 });
    spots.push({ x: -280 - (Math.abs(z) % 25), z: z + 16, scale: 1.7 });
  }
  spots.push(
    { x: -16, z: -32, scale: 1.0 },
    { x: -140, z: 98, scale: 1.0 },
    { x: 148, z: 148, scale: 1.15 },
    { x: 174, z: 190, scale: 1.2 },
    { x: -214, z: 150, scale: 1.25 },
    { x: 26, z: 98, scale: 1.0 }
  );
  return spots;
})();

// ---------------------------------------------------------------------------
// 2. 専修大学松戸 (Senshu Matsudo) Campus — modeled from aerial map & schematic
// ---------------------------------------------------------------------------
export const SENSHU_BUILDINGS: CampusBuilding[] = [
  {
    id: 'senshu_1gokan',
    label: '1号館（正門L字棟）',
    x: 68,
    z: 52,
    width: 78,
    depth: 22,
    height: 18,
    rotY: -0.44,
    color: '#F8FAFC',
    roofColor: '#64748B',
    style: 'chuo',
  },
  {
    id: 'senshu_1gokan_east',
    label: '1号館（東翼）',
    x: 132,
    z: 60,
    width: 68,
    depth: 20,
    height: 18,
    rotY: 0.42,
    color: '#F8FAFC',
    roofColor: '#64748B',
    style: 'koukou',
  },
  {
    id: 'senshu_2gokan',
    label: '2号館（中央校舎）',
    x: 4,
    z: -22,
    width: 92,
    depth: 22,
    height: 19,
    rotY: -0.48,
    color: '#F1F5F9',
    roofColor: '#475569',
    style: 'chuo',
  },
  {
    id: 'senshu_10gokan',
    label: '10号館（小体育館）',
    x: -60,
    z: -98,
    width: 44,
    depth: 32,
    height: 17,
    rotY: -0.46,
    color: '#F8FAFC',
    roofColor: '#E2E8F0',
    style: 'arched_gym',
  },
  {
    id: 'senshu_9gokan',
    label: '9号館（総合体育館）',
    x: -6,
    z: -146,
    width: 62,
    depth: 52,
    height: 20,
    rotY: 0.42,
    color: '#E2E8F0',
    roofColor: '#CBD5E1',
    style: 'gym',
    allowInnerPassThrough: true,
    passThroughHalfWidth: 10.5,
  },
  {
    id: 'senshu_5gokan',
    label: '5号館',
    x: 64,
    z: -120,
    width: 38,
    depth: 32,
    height: 14,
    rotY: 0.36,
    color: '#E2E8F0',
    roofColor: '#0F766E',
    style: 'academic',
  },
  {
    id: 'senshu_3gokan',
    label: '3号館',
    x: 112,
    z: -68,
    width: 46,
    depth: 32,
    height: 17,
    rotY: 0.38,
    color: '#F1F5F9',
    roofColor: '#475569',
    style: 'hall',
  },
  {
    id: 'senshu_4gokan',
    label: '4号館（北校舎）',
    x: 162,
    z: -122,
    width: 128,
    depth: 18,
    height: 16,
    rotY: -0.5,
    color: '#F8FAFC',
    roofColor: '#64748B',
    style: 'koukou',
  },
  {
    id: 'senshu_7gokan',
    label: '7号館（円形ドーム）',
    x: 126,
    z: 2,
    width: 28,
    depth: 28,
    height: 15,
    rotY: 0,
    color: '#F8FAFC',
    roofColor: '#BAE6FD',
    style: 'dome',
  },
  {
    id: 'senshu_6gokan',
    label: '6号館（赤屋根館）',
    x: 170,
    z: -24,
    width: 34,
    depth: 22,
    height: 13,
    rotY: -0.48,
    color: '#F8FAFC',
    roofColor: '#C2410C',
    style: 'pitched_hall',
  },
  {
    id: 'senshu_8gokan',
    label: '8号館（東棟）',
    x: 194,
    z: 28,
    width: 44,
    depth: 18,
    height: 14,
    rotY: 0.4,
    color: '#F1F5F9',
    roofColor: '#475569',
    style: 'academic',
  },
  {
    id: 'senshu_south_annex',
    label: '部室・寮棟',
    x: 42,
    z: 142,
    width: 68,
    depth: 16,
    height: 10,
    rotY: 0.45,
    color: '#E2E8F0',
    roofColor: '#64748B',
    style: 'academic',
  },
  {
    id: 'senshu_gate',
    label: '専松正門',
    x: 108,
    z: 112,
    width: 10,
    depth: 22,
    height: 6,
    rotY: -0.42,
    color: '#14532D',
    roofColor: '#F59E0B',
    style: 'gate',
  },
];

export const SENSHU_SKYBRIDGES: SkybridgeDef[] = [
  { x1: 38, z1: -2, x2: 88, z2: -46, width: 4.5 },    // 2号館 <-> 3号館
  { x1: 24, z1: -50, x2: 46, z2: -102, width: 4.5 },  // 2号館 <-> 5号館
  { x1: 114, z1: -86, x2: 140, z2: -106, width: 4.2 }, // 3号館 <-> 4号館
  { x1: 88, z1: 36, x2: 112, z2: 14, width: 4.2 },    // 1号館 <-> 7号館付近
];

export const SENSHU_ZONES: CampusZone[] = [
  {
    id: 'senshu_11_oval',
    label: '11号グラウンド（400mトラック＆サッカー場）',
    x: -88,
    z: 36,
    width: 132,
    depth: 186,
    rotY: -0.44,
    kind: 'soccer_oval',
  },
  {
    id: 'senshu_12_tennis',
    label: '12号テニスコート',
    x: -146,
    z: -94,
    width: 66,
    depth: 36,
    rotY: -0.44,
    kind: 'tennis',
  },
  {
    id: 'senshu_parking_south',
    label: '正門駐車場',
    x: -66,
    z: 162,
    width: 68,
    depth: 38,
    rotY: 0.42,
    kind: 'parking',
  },
  {
    id: 'senshu_courtyard',
    label: '中央中庭',
    x: 78,
    z: -24,
    width: 44,
    depth: 34,
    rotY: -0.44,
    kind: 'courtyard',
  },
];

export const SENSHU_TREES: TreeSpot[] = (() => {
  const spots: TreeSpot[] = [];
  for (let x = -210; x <= 220; x += 38) {
    spots.push({ x, z: -215 - (Math.abs(x) % 20), scale: 1.45 });
    spots.push({ x, z: 225 + (Math.abs(x) % 20), scale: 1.45 });
  }
  for (let z = -195; z <= 205; z += 38) {
    spots.push({ x: -225 - (Math.abs(z) % 18), z, scale: 1.5 });
    spots.push({ x: 245 + (Math.abs(z) % 18), z, scale: 1.5 });
  }
  spots.push(
    { x: 102, z: -18, scale: 1.0 },
    { x: 146, z: -38, scale: 1.05 },
    { x: -12, z: 120, scale: 1.1 },
    { x: 168, z: 86, scale: 1.15 }
  );
  return spots;
})();

export function getEditionForCourse(courseId: CourseId): GameEdition {
  if (courseId === 'ultra_grand') return 'ultra';
  if (courseId.startsWith('senshu_')) return 'senshu';
  return 'shiba';
}

export function getCampusDataForCourse(courseId: CourseId): {
  mode: GameEdition;
  buildings: CampusBuilding[];
  zones: CampusZone[];
  skybridges: SkybridgeDef[];
  trees: TreeSpot[];
} {
  const mode = getEditionForCourse(courseId);
  if (mode === 'shiba') {
    return {
      mode,
      buildings: CAMPUS_BUILDINGS,
      zones: CAMPUS_ZONES,
      skybridges: CAMPUS_SKYBRIDGES,
      trees: CAMPUS_TREES,
    };
  }
  if (mode === 'senshu') {
    return {
      mode,
      buildings: SENSHU_BUILDINGS,
      zones: SENSHU_ZONES,
      skybridges: SENSHU_SKYBRIDGES,
      trees: SENSHU_TREES,
    };
  }

  // 'ultra': combine Shibaura at (0, 0) + Senshu translated by ULTRA_SENSHU_OFFSET
  const ox = ULTRA_SENSHU_OFFSET.x;
  const oz = ULTRA_SENSHU_OFFSET.z;

  const shiftedBuildings: CampusBuilding[] = SENSHU_BUILDINGS.map((b) => ({
    ...b,
    x: b.x + ox,
    z: b.z + oz,
  }));
  const shiftedZones: CampusZone[] = SENSHU_ZONES.map((z) => ({
    ...z,
    x: z.x + ox,
    z: z.z + oz,
  }));
  const shiftedBridges: SkybridgeDef[] = SENSHU_SKYBRIDGES.map((sb) => ({
    ...sb,
    x1: sb.x1 + ox,
    z1: sb.z1 + oz,
    x2: sb.x2 + ox,
    z2: sb.z2 + oz,
  }));
  // Keep boundary trees only along non-overlapping outer rims in Ultra mode
  const combinedTrees: TreeSpot[] = [
    ...CAMPUS_TREES.filter((t) => t.x < 225),
    ...SENSHU_TREES.filter((t) => t.x > -185).map((t) => ({
      ...t,
      x: t.x + ox,
      z: t.z + oz,
    })),
  ];

  return {
    mode: 'ultra',
    buildings: [...CAMPUS_BUILDINGS, ...shiftedBuildings],
    zones: [...CAMPUS_ZONES, ...shiftedZones],
    skybridges: [...CAMPUS_SKYBRIDGES, ...shiftedBridges],
    trees: combinedTrees,
  };
}
