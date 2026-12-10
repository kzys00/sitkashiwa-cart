import type {
  ChassisDef,
  ChassisId,
  CourseId,
  GameEdition,
  GameSettings,
  ItemType,
  KartStats,
  KeyBindings,
  TireDef,
  TireId,
} from './types';

export const PLAYER_COLORS = [
  '#EF4444', // Racing Red
  '#2563EB', // Cobalt Blue
  '#10B981', // Emerald Green
  '#F59E0B', // Amber Gold
  '#EC4899', // Vivid Pink
  '#06B6D4', // Electric Cyan
  '#8B5CF6', // Violet
  '#F97316', // Tangerine
] as const;

export const EDITION_META: Record<
  GameEdition,
  {
    title: string;
    subtitle: string;
    description: string;
    defaultPlayerName: string;
    defaultCourseId: CourseId;
    courseIds: CourseId[];
    gradientFrom: string;
    gradientTo: string;
    stripeA: string;
    stripeB: string;
    nextHint: string;
  }
> = {
  shiba: {
    title: '芝柏レースパーティ',
    subtitle: 'SHIBAURA KASHIWA CAMPUS KART GP',
    description:
      '芝柏キャンパスを駆け抜ける3D対戦カートレース。ガレージで骨格とタイヤを組んで勝利をつかもう。',
    defaultPlayerName: '芝柏レーサー',
    defaultCourseId: 'outer',
    courseIds: ['outer', 'inner', 'cross'],
    gradientFrom: '#F59E0B',
    gradientTo: '#EF4444',
    stripeA: '#F59E0B',
    stripeB: '#EF4444',
    nextHint: 'ロゴをクリック → 専松レースパーティーへ',
  },
  senshu: {
    title: '専松レースパーティー',
    subtitle: 'SENSHU MATSUDO CAMPUS KART GP',
    description:
      '専松キャンパスの緑の人工芝グラウンド・赤トラック・円形ドーム・校舎間を爆走する特別エディション！',
    defaultPlayerName: '専松レーサー',
    defaultCourseId: 'senshu_oval',
    courseIds: ['senshu_oval', 'senshu_campus', 'senshu_cross'],
    gradientFrom: '#10B981',
    gradientTo: '#FACC15',
    stripeA: '#10B981',
    stripeB: '#FACC15',
    nextHint: 'ロゴをクリック → 専松＆芝柏超レースへ',
  },
  ultra: {
    title: '専松＆芝柏超レース',
    subtitle: 'SENSHU × SHIBAURA ULTRA GRAND PRIX',
    description:
      '芝柏特別コースから外周カーブを越えて専松へ！両校の全マシン＆全タイヤで挑む超ロング横断レース！',
    defaultPlayerName: '超レーサー',
    defaultCourseId: 'ultra_grand',
    courseIds: ['ultra_grand'],
    gradientFrom: '#38BDF8',
    gradientTo: '#10B981',
    stripeA: '#F59E0B',
    stripeB: '#10B981',
    nextHint: 'ロゴをクリック → 芝柏レースパーティへ戻る',
  },
};

export function cycleGameEdition(current: GameEdition): GameEdition {
  if (current === 'shiba') return 'senshu';
  if (current === 'senshu') return 'ultra';
  return 'shiba';
}

export const CHASSIS_CATALOG: Record<ChassisId, ChassisDef> = {
  standard: {
    id: 'standard',
    edition: 'shiba',
    name: '芝柏スタンダード',
    subtitle: 'バランス重視の万能フレーム',
    bodyStyle: 'balanced',
    stats: {
      maxSpeed: 31,
      accel: 22,
      handling: 2.65,
      weight: 3,
      offroadGrip: 0.65,
    },
  },
  speedster: {
    id: 'speedster',
    edition: 'shiba',
    name: 'カシワ・アロー',
    subtitle: '直線スピード特化のフォーミュラ骨格',
    bodyStyle: 'formula',
    stats: {
      maxSpeed: 35,
      accel: 18,
      handling: 2.35,
      weight: 2.5,
      offroadGrip: 0.55,
    },
  },
  buggy: {
    id: 'buggy',
    edition: 'shiba',
    name: 'グラウンドバギー',
    subtitle: '高い加速と芝生・砂地での安定感',
    bodyStyle: 'buggy',
    stats: {
      maxSpeed: 29,
      accel: 26,
      handling: 2.85,
      weight: 3.5,
      offroadGrip: 0.82,
    },
  },
  gt: {
    id: 'gt',
    edition: 'shiba',
    name: 'シバウラGT',
    subtitle: '重厚なボディと伸びのある最高速',
    bodyStyle: 'gt',
    stats: {
      maxSpeed: 34,
      accel: 20,
      handling: 2.45,
      weight: 4.5,
      offroadGrip: 0.62,
    },
  },
  senshu_green: {
    id: 'senshu_green',
    edition: 'senshu',
    name: '専松グリーンEX',
    subtitle: '専松芝グラウンド由来の俊敏スポーツフレーム',
    bodyStyle: 'senshu_green',
    stats: {
      maxSpeed: 32,
      accel: 23.5,
      handling: 2.75,
      weight: 3.0,
      offroadGrip: 0.72,
    },
  },
  matsudo_wing: {
    id: 'matsudo_wing',
    edition: 'senshu',
    name: 'マツド・ウイング',
    subtitle: '二段ウイングで高速コーナーを鋭く曲がる',
    bodyStyle: 'matsudo_wing',
    stats: {
      maxSpeed: 34.5,
      accel: 19.5,
      handling: 2.8,
      weight: 2.6,
      offroadGrip: 0.58,
    },
  },
  senshu_dome: {
    id: 'senshu_dome',
    edition: 'senshu',
    name: 'ドームプロト',
    subtitle: '7号館ドーム風の流線形キャノピーマシン',
    bodyStyle: 'senshu_dome',
    stats: {
      maxSpeed: 33.5,
      accel: 21.5,
      handling: 2.6,
      weight: 3.8,
      offroadGrip: 0.66,
    },
  },
  senshu_turbo: {
    id: 'senshu_turbo',
    edition: 'senshu',
    name: 'センマツ・ターボ',
    subtitle: 'ツインインテーク搭載の高加速ドラッグレーサー',
    bodyStyle: 'senshu_turbo',
    stats: {
      maxSpeed: 33,
      accel: 25.5,
      handling: 2.5,
      weight: 4.1,
      offroadGrip: 0.68,
    },
  },
};

export const TIRE_CATALOG: Record<TireId, TireDef> = {
  normal: {
    id: 'normal',
    edition: 'shiba',
    name: 'ノーマルタイヤ',
    subtitle: '舗装路も中庭も安定して走れる標準タイヤ',
    modifiers: {
      maxSpeed: 0,
      accel: 0,
      handling: 0,
      weight: 0,
      offroadGrip: 0,
    },
    radius: 0.42,
    width: 0.34,
    treadColor: '#1E293B',
    rimColor: '#E2E8F0',
  },
  slick: {
    id: 'slick',
    edition: 'shiba',
    name: 'スリックタイヤ',
    subtitle: '黒いアスファルト道路で最高速が伸びる',
    modifiers: {
      maxSpeed: 2.8,
      accel: -1.5,
      handling: -0.1,
      weight: 0.2,
      offroadGrip: -0.15,
    },
    radius: 0.4,
    width: 0.42,
    treadColor: '#0F172A',
    rimColor: '#F59E0B',
  },
  offroad: {
    id: 'offroad',
    edition: 'shiba',
    name: 'ブロックタイヤ',
    subtitle: '第1・第3グラウンドや芝生でも減速しにくい',
    modifiers: {
      maxSpeed: -1.2,
      accel: 2.0,
      handling: 0.15,
      weight: 0.5,
      offroadGrip: 0.18,
    },
    radius: 0.5,
    width: 0.44,
    treadColor: '#292524',
    rimColor: '#94A3B8',
  },
  roller: {
    id: 'roller',
    edition: 'shiba',
    name: '小径ローラー',
    subtitle: 'クイックなハンドリングと鋭い加速を実現',
    modifiers: {
      maxSpeed: -1.6,
      accel: 3.4,
      handling: 0.45,
      weight: -0.5,
      offroadGrip: -0.04,
    },
    radius: 0.32,
    width: 0.3,
    treadColor: '#334155',
    rimColor: '#38BDF8',
  },
  turf_grip: {
    id: 'turf_grip',
    edition: 'senshu',
    name: '人工芝グリップ',
    subtitle: '11号グラウンドの人工芝も高速で駆け抜ける専用パターン',
    modifiers: {
      maxSpeed: -0.4,
      accel: 1.8,
      handling: 0.22,
      weight: 0.2,
      offroadGrip: 0.2,
    },
    radius: 0.46,
    width: 0.4,
    treadColor: '#14532D',
    rimColor: '#86EFAC',
  },
  track_slick: {
    id: 'track_slick',
    edition: 'senshu',
    name: 'オーバルトラック',
    subtitle: '赤トラック周回向けの超低転がりハイスピードタイヤ',
    modifiers: {
      maxSpeed: 3.1,
      accel: -1.2,
      handling: 0.05,
      weight: -0.1,
      offroadGrip: -0.1,
    },
    radius: 0.41,
    width: 0.44,
    treadColor: '#7F1D1D',
    rimColor: '#FDE047',
  },
  matsudo_heavy: {
    id: 'matsudo_heavy',
    edition: 'senshu',
    name: 'マツド・ワイド',
    subtitle: '当たり負けしない極太トレッドでコーナーも安定',
    modifiers: {
      maxSpeed: 1.0,
      accel: 0.4,
      handling: -0.05,
      weight: 0.9,
      offroadGrip: 0.1,
    },
    radius: 0.48,
    width: 0.48,
    treadColor: '#1E293B',
    rimColor: '#FBBF24',
  },
  wing_aero: {
    id: 'wing_aero',
    edition: 'senshu',
    name: 'ウイングエアロ',
    subtitle: '軽量フィン付きホイールで鋭い旋回とダッシュ力を両立',
    modifiers: {
      maxSpeed: 0.6,
      accel: 2.5,
      handling: 0.35,
      weight: -0.4,
      offroadGrip: 0.02,
    },
    radius: 0.37,
    width: 0.34,
    treadColor: '#0F172A',
    rimColor: '#10B981',
  },
};

export function getAvailableChassisIds(edition: GameEdition): ChassisId[] {
  const all = Object.keys(CHASSIS_CATALOG) as ChassisId[];
  if (edition === 'ultra') return all;
  return all.filter((id) => CHASSIS_CATALOG[id].edition === edition);
}

export function getAvailableTireIds(edition: GameEdition): TireId[] {
  const all = Object.keys(TIRE_CATALOG) as TireId[];
  if (edition === 'ultra') return all;
  return all.filter((id) => TIRE_CATALOG[id].edition === edition);
}

export function getEditionFromCourseId(courseId: CourseId): GameEdition {
  if (courseId === 'ultra_grand') return 'ultra';
  if (courseId.startsWith('senshu_')) return 'senshu';
  return 'shiba';
}

export const ITEM_METADATA: Record<
  ItemType,
  { name: string; shortHint: string; accent: string }
> = {
  nerikeshi: {
    name: '練り消し',
    shortHint: 'W/↑で前方投げ · それ以外は後ろに設置（踏むと大幅減速）',
    accent: '#94A3B8',
  },
  mushroom: {
    name: 'ダッシュキノコ',
    shortHint: '使用した瞬間に急加速ブースト',
    accent: '#EF4444',
  },
  pencil: {
    name: '鉛筆',
    shortHint: 'W/↑で前方投げ · それ以外は後ろに設置（踏むとスピン）',
    accent: '#FBBF24',
  },
  eraser: {
    name: '消しゴム',
    shortHint: '前方に高速発射して当てたライバルをスピン',
    accent: '#3B82F6',
  },
  ruler: {
    name: '三角定規',
    shortHint: '軽く追尾しながら回転飛翔してライバルをスピン',
    accent: '#06B6D4',
  },
  chalk_shield: {
    name: '黒板消しバリア',
    shortHint: '7秒間1回攻撃を無効化し、接触した相手を弾く',
    accent: '#10B981',
  },
  golden_compass: {
    name: '金のコンパス',
    shortHint: '5秒間無敵＆超加速！体当たりでライバルをスピン',
    accent: '#F59E0B',
  },
};

export function computeKartStats(chassisId: ChassisId, tireId: TireId): KartStats {
  const c = (CHASSIS_CATALOG[chassisId] ?? CHASSIS_CATALOG.standard).stats;
  const t = (TIRE_CATALOG[tireId] ?? TIRE_CATALOG.normal).modifiers;
  return {
    maxSpeed: Math.max(24, Math.min(40, c.maxSpeed + t.maxSpeed)),
    accel: Math.max(14, Math.min(32, c.accel + t.accel)),
    handling: Math.max(1.8, Math.min(3.5, c.handling + t.handling)),
    weight: Math.max(1, Math.min(5, c.weight + t.weight)),
    offroadGrip: Math.max(0.35, Math.min(0.95, c.offroadGrip + t.offroadGrip)),
  };
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  item: 'Space',
  accelerate: 'KeyW',
  brake: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
};

export const DEFAULT_STEER_SENSITIVITY = 1.0;

const SETTINGS_STORAGE_KEY = 'shiba_race_party_settings_v2';

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        bindings: { ...DEFAULT_KEY_BINDINGS },
        muted: false,
        quality: 'auto',
        steerSensitivity: DEFAULT_STEER_SENSITIVITY,
      };
    }
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality =
      parsed.quality === 'light' || parsed.quality === 'balanced' || parsed.quality === 'auto'
        ? parsed.quality
        : 'auto';
    const rawSteer = Number(parsed.steerSensitivity);
    const steerSensitivity = Number.isFinite(rawSteer)
      ? Math.max(0.6, Math.min(1.6, Math.round(rawSteer * 20) / 20))
      : DEFAULT_STEER_SENSITIVITY;
    const b: Partial<GameSettings['bindings']> = parsed.bindings ?? {};
    return {
      bindings: {
        item: b.item || DEFAULT_KEY_BINDINGS.item,
        accelerate: b.accelerate || DEFAULT_KEY_BINDINGS.accelerate,
        brake: b.brake || DEFAULT_KEY_BINDINGS.brake,
        left: b.left || DEFAULT_KEY_BINDINGS.left,
        right: b.right || DEFAULT_KEY_BINDINGS.right,
      },
      muted: Boolean(parsed.muted),
      quality,
      steerSensitivity,
    };
  } catch {
    return {
      bindings: { ...DEFAULT_KEY_BINDINGS },
      muted: false,
      quality: 'auto',
      steerSensitivity: DEFAULT_STEER_SENSITIVITY,
    };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function formatKeyCode(code: string): string {
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Arrow')) return code.slice(5);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export const CPU_NAMES = [
  'カシワ一号',
  'シバウラGT',
  'マコト先輩',
  'テニス部エース',
  '図書委員長',
  '吹奏楽部長',
  '生徒会長',
];

export const SENSHU_CPU_NAMES = [
  '専松エース',
  '松戸スライダー',
  'ドーム研究員',
  '陸上400m主将',
  'グリーンストライカー',
  '弓道マスター',
  '生徒会長',
];
