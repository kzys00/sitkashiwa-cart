import type {
  ChassisDef,
  ChassisId,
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

export const CHASSIS_CATALOG: Record<ChassisId, ChassisDef> = {
  standard: {
    id: 'standard',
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
};

export const TIRE_CATALOG: Record<TireId, TireDef> = {
  normal: {
    id: 'normal',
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
};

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
  const c = CHASSIS_CATALOG[chassisId].stats;
  const t = TIRE_CATALOG[tireId].modifiers;
  return {
    maxSpeed: Math.max(24, Math.min(40, c.maxSpeed + t.maxSpeed)),
    accel: Math.max(14, Math.min(32, c.accel + t.accel)),
    handling: Math.max(1.8, Math.min(3.5, c.handling + t.handling)),
    weight: Math.max(1, Math.min(5, c.weight + t.weight)),
    offroadGrip: Math.max(0.35, Math.min(0.95, c.offroadGrip + t.offroadGrip)),
  };
}

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  jump: 'ShiftLeft',
  item: 'Space',
  accelerate: 'KeyW',
  brake: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
};

const SETTINGS_STORAGE_KEY = 'shiba_race_party_settings_v1';

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { bindings: { ...DEFAULT_KEY_BINDINGS }, muted: false };
    }
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      bindings: {
        ...DEFAULT_KEY_BINDINGS,
        ...(parsed.bindings ?? {}),
      },
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { bindings: { ...DEFAULT_KEY_BINDINGS }, muted: false };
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
