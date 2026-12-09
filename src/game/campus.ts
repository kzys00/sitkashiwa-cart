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
    | 'cafeteria'
    | 'pool'
    | 'kyudo'
    | 'koukou'
    | 'academic'
    | 'gate'
    | 'bus_stop';
  /** If true, Course 2 opens a wide drive-through lane along local Z axis through the center */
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
  kind: 'grass' | 'sand' | 'tennis' | 'courtyard' | 'parking' | 'red_track';
}

export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
}

// Enlarged Shibaura Kashiwa campus (~560m x 680m) matching both the campus diagram and satellite map
export const CAMPUS_BUILDINGS: CampusBuilding[] = [
  {
    id: 'chuo',
    label: '中央棟・売店',
    x: -36,
    z: 10,
    width: 88,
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
    x: 66,
    z: -20,
    width: 64,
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
    z: -16,
    width: 36,
    depth: 26,
    height: 15,
    rotY: 0.28,
    color: '#CBD5E1',
    roofColor: '#94A3B8',
    style: 'library',
  },
  {
    id: 'hall',
    label: 'ホール棟',
    x: -56,
    z: 74,
    width: 46,
    depth: 24,
    height: 17,
    rotY: 0.14,
    color: '#E2E8F0',
    roofColor: '#475569',
    style: 'hall',
  },
  {
    id: 'kateika',
    label: '家庭科室',
    x: 2,
    z: 74,
    width: 22,
    depth: 15,
    height: 9.5,
    rotY: 0,
    color: '#CBD5E1',
    roofColor: '#64748B',
    style: 'academic',
  },
  {
    id: 'cafeteria',
    label: 'カフェテリア',
    x: -28,
    z: -94,
    width: 44,
    depth: 20,
    height: 12,
    rotY: 0.58,
    color: '#F8FAFC',
    roofColor: '#3B82F6',
    style: 'cafeteria',
  },
  {
    id: 'koryukan',
    label: '交流館',
    x: 26,
    z: -80,
    width: 24,
    depth: 24,
    height: 13.5,
    rotY: 0.78,
    color: '#E2E8F0',
    roofColor: '#0F766E',
    style: 'academic',
  },
  {
    id: 'club',
    label: 'クラブ棟',
    x: -154,
    z: -94,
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
    x: 88,
    z: -138,
    width: 56,
    depth: 50,
    height: 20,
    rotY: Math.PI / 4, // +45 deg: local Z aligns with (+0.707, 0, +0.707) -> NW-SE pass-through!
    color: '#E2E8F0',
    roofColor: '#CBD5E1',
    style: 'gym',
    allowInnerPassThrough: true,
    passThroughHalfWidth: 10.5,
  },
  {
    id: 'pool',
    label: 'プール',
    x: 134,
    z: -36,
    width: 28,
    depth: 42,
    height: 8,
    rotY: 0.28,
    color: '#BAE6FD',
    roofColor: '#0284C7',
    style: 'pool',
  },
  {
    id: 'small_gym',
    label: '小体育館',
    x: 88,
    z: 44,
    width: 40,
    depth: 28,
    height: 15,
    rotY: 0.74,
    color: '#E2E8F0',
    roofColor: '#475569',
    style: 'gym',
  },
  {
    id: 'kyudo',
    label: '弓道場',
    x: 128,
    z: 88,
    width: 30,
    depth: 18,
    height: 8,
    rotY: 0.74,
    color: '#D6D3D1',
    roofColor: '#78350F',
    style: 'kyudo',
  },
  {
    id: 'seimon',
    label: '正門',
    x: -164,
    z: 44,
    width: 10,
    depth: 22,
    height: 6,
    rotY: 0.15,
    color: '#94A3B8',
    roofColor: '#334155',
    style: 'gate',
  },
  {
    id: 'bus_stop',
    label: 'バス停',
    x: -172,
    z: 84,
    width: 8,
    depth: 16,
    height: 4.5,
    rotY: 0.12,
    color: '#F1F5F9',
    roofColor: '#0EA5E9',
    style: 'bus_stop',
  },
];

export const CAMPUS_ZONES: CampusZone[] = [
  {
    id: 'ground1',
    label: '第1グラウンド',
    x: -60,
    z: -186,
    width: 156,
    depth: 120,
    rotY: 0,
    kind: 'grass',
  },
  {
    id: 'ground1_track',
    label: 'トラック',
    x: -124,
    z: -186,
    width: 18,
    depth: 112,
    rotY: 0,
    kind: 'red_track',
  },
  {
    id: 'tennis',
    label: 'テニスコート',
    x: 154,
    z: -194,
    width: 70,
    depth: 60,
    rotY: 0.12,
    kind: 'tennis',
  },
  {
    id: 'ground2',
    label: '第2グラウンド',
    x: 42,
    z: 166,
    width: 112,
    depth: 52,
    rotY: 0,
    kind: 'parking',
  },
  {
    id: 'ground3',
    label: '第3グラウンド',
    x: -66,
    z: 234,
    width: 210,
    depth: 96,
    rotY: 0,
    kind: 'sand',
  },
  {
    id: 'courtyard',
    label: '中庭',
    x: -18,
    z: -42,
    width: 44,
    depth: 32,
    rotY: 0,
    kind: 'courtyard',
  },
  {
    id: 'parking_west',
    label: '駐車場',
    x: -176,
    z: 174,
    width: 48,
    depth: 88,
    rotY: -0.25,
    kind: 'parking',
  },
];

// Dense 増尾城址公園 & campus perimeter trees (clear of all 3 tracks!)
export const CAMPUS_TREES: TreeSpot[] = (() => {
  const spots: TreeSpot[] = [];
  // North forest rim
  for (let x = -245; x <= 235; x += 36) {
    spots.push({ x, z: -292 - (Math.abs(x) % 24), scale: 1.45 });
  }
  // East ridge trees
  for (let z = -255; z <= 220; z += 42) {
    spots.push({ x: 236 + (Math.abs(z) % 18), z, scale: 1.4 });
  }
  // South boundary trees (below 第3グラウンド)
  for (let x = -220; x <= 200; x += 40) {
    spots.push({ x, z: 306 + (Math.abs(x) % 16), scale: 1.45 });
  }
  // West 増尾城址総合公園 forest grove
  for (let z = -265; z <= 275; z += 38) {
    spots.push({ x: -242 - (Math.abs(z) % 20), z, scale: 1.55 });
    spots.push({ x: -275 - (Math.abs(z) % 25), z: z + 16, scale: 1.7 });
  }
  // Interior campus accent trees (tucked beside buildings, clear of roads)
  spots.push(
    { x: -12, z: -38, scale: 1.05 },
    { x: -136, z: 102, scale: 1.0 },
    { x: 146, z: 146, scale: 1.15 },
    { x: 170, z: 185, scale: 1.2 },
    { x: -215, z: 155, scale: 1.25 },
    { x: 24, z: 96, scale: 1.0 }
  );
  return spots;
})();
