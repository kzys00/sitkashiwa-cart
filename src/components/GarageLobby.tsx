import { useState } from 'react';
import { ArrowLeft, Check, Copy, Crown, SlidersHorizontal } from 'lucide-react';
import { CHASSIS_CATALOG, computeKartStats, TIRE_CATALOG } from '../game/catalog';
import { COURSES } from '../game/tracks';
import type {
  ChassisId,
  CourseId,
  CpuDifficulty,
  PlayerLobbyInfo,
  PlayMode,
  RoomSettings,
  TireId,
} from '../game/types';

interface GarageLobbyProps {
  playMode: PlayMode;
  roomId: string;
  localPlayerId: string;
  players: PlayerLobbyInfo[];
  settings: RoomSettings;
  chassisId: ChassisId;
  tireId: TireId;
  isReady: boolean;
  onSelectChassis: (id: ChassisId) => void;
  onSelectTire: (id: TireId) => void;
  onUpdateSettings: (next: RoomSettings) => void;
  onToggleReady: () => void;
  onLeaveLobby: () => void;
  onOpenKeyConfig: () => void;
}

export function GarageLobby({
  playMode,
  roomId,
  localPlayerId,
  players,
  settings,
  chassisId,
  tireId,
  isReady,
  onSelectChassis,
  onSelectTire,
  onUpdateSettings,
  onToggleReady,
  onLeaveLobby,
  onOpenKeyConfig,
}: GarageLobbyProps) {
  const [partTab, setPartTab] = useState<'chassis' | 'tire'>('chassis');
  const [copied, setCopied] = useState(false);

  const isHost = playMode === 'solo' || playMode === 'host';
  const stats = computeKartStats(chassisId, tireId);
  const localPlayer = players.find((p) => p.id === localPlayerId) ?? players[0];

  const handleCopyRoom = async () => {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(roomId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const readyCount = players.filter((p) => p.ready).length;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            onClick={onLeaveLobby}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/92 hover:bg-slate-800 border border-slate-700 text-slate-100 text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            タイトルへ
          </button>

          <div className="px-4 py-2 rounded-xl bg-slate-900/92 border border-slate-700 flex items-center gap-3">
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/50"
              style={{ backgroundColor: localPlayer?.color ?? '#EF4444' }}
            />
            <span className="text-sm font-bold text-white whitespace-nowrap">
              {localPlayer?.name ?? 'プレイヤー'} のガレージ
            </span>
          </div>

          {playMode !== 'solo' && roomId && (
            <button
              type="button"
              onClick={handleCopyRoom}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-950/92 hover:bg-blue-900 border border-blue-700 text-blue-100 text-sm font-mono font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>ROOM: {roomId}</span>
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenKeyConfig}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/92 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4 text-amber-400" />
          操作設定
        </button>
      </div>

      {/* Middle Row: Center Left Clear for 3D Kart, Right Panel for Host Rules & Players */}
      <div className="flex-1 flex items-center justify-end my-2 min-h-0">
        <aside
          aria-label="ルーム設定と参加プレイヤー"
          className="pointer-events-auto w-full max-w-[330px] max-h-full overflow-y-auto bg-slate-950/90 border border-slate-700/90 rounded-2xl p-4 shadow-2xl space-y-4"
        >
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-sm font-bold text-white">ルール設定</h2>
              <span className="text-xs text-slate-400">
                {isHost ? 'ホスト編集可' : 'ホストが設定中'}
              </span>
            </div>

            <div className="space-y-3">
              {/* Course Select + Live Course Minimap Preview */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-300">コース (全3コース)</label>
                  <span className="text-[10px] text-amber-300 font-semibold">
                    {Math.round(COURSES[settings.courseId].totalLength)}m
                  </span>
                </div>
                <div className="mb-2 rounded-xl bg-slate-900 border border-slate-800 p-2 flex items-center gap-2.5">
                  <svg viewBox="-235 -290 470 590" className="w-16 h-20 shrink-0" aria-hidden="true">
                    <path
                      d={
                        COURSES[settings.courseId].samples
                          .filter((_, idx) => idx % 4 === 0)
                          .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${s.x.toFixed(0)} ${s.z.toFixed(0)}`)
                          .join(' ') + ' Z'
                      }
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="22"
                      strokeLinejoin="round"
                    />
                    {COURSES[settings.courseId].gaps.map((g) => (
                      <circle key={g.id} cx={g.x} cy={g.z} r="16" fill="#EF4444" stroke="#FFFFFF" strokeWidth="6" />
                    ))}
                  </svg>
                  <div className="text-[11px] text-slate-300 leading-snug">
                    <div className="font-bold text-white">{COURSES[settings.courseId].name}</div>
                    <div className="text-slate-400 mt-0.5">{COURSES[settings.courseId].subtitle}</div>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(['outer', 'inner', 'cross'] as CourseId[]).map((cid) => {
                    const c = COURSES[cid];
                    const active = settings.courseId === cid;
                    return (
                      <button
                        key={cid}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ ...settings, courseId: cid })}
                        className={`text-left px-3 py-1.5 rounded-xl border text-xs transition-colors ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                        } ${!isHost ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
                      >
                        <div className="font-bold">{c.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Laps & CPU Count */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="lobby-laps" className="block text-xs font-semibold text-slate-300 mb-1">
                    ラップ数
                  </label>
                  <select
                    id="lobby-laps"
                    disabled={!isHost}
                    value={settings.laps}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, laps: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-400"
                  >
                    <option value={2}>2周</option>
                    <option value={3}>3周</option>
                    <option value={5}>5周</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="lobby-cpu" className="block text-xs font-semibold text-slate-300 mb-1">
                    CPU人数
                  </label>
                  <select
                    id="lobby-cpu"
                    disabled={!isHost}
                    value={settings.cpuCount}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, cpuCount: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-400"
                  >
                    <option value={0}>0人</option>
                    <option value={2}>2人</option>
                    <option value={3}>3人</option>
                    <option value={5}>5人</option>
                    <option value={7}>7人 (8台)</option>
                  </select>
                </div>
              </div>

              {/* CPU Difficulty & Items */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="lobby-diff" className="block text-xs font-semibold text-slate-300 mb-1">
                    CPUつよさ
                  </label>
                  <select
                    id="lobby-diff"
                    disabled={!isHost}
                    value={settings.cpuDifficulty}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        cpuDifficulty: e.target.value as CpuDifficulty,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-400"
                  >
                    <option value="easy">かんたん</option>
                    <option value="normal">ふつう</option>
                    <option value="hard">つよい</option>
                  </select>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-300 mb-1">アイテム</span>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() =>
                      onUpdateSettings({ ...settings, itemsEnabled: !settings.itemsEnabled })
                    }
                    className={`w-full px-2.5 py-2 rounded-lg border text-xs font-bold ${
                      settings.itemsEnabled
                        ? 'bg-emerald-900/60 border-emerald-500 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    {settings.itemsEnabled ? 'あり' : 'なし'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <hr className="border-slate-800" />

          {/* Players List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold text-slate-200">
                参加プレイヤー ({players.length}人)
              </h3>
              <span className="text-xs font-mono-num text-amber-400">
                決定 {readyCount}/{players.length}
              </span>
            </div>
            <ul className="space-y-1.5">
              {players.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="font-semibold text-white truncate">{p.name}</span>
                    {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                  </div>
                  <span
                    className={`font-bold shrink-0 ${
                      p.ready ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {p.ready ? '決定!' : '調整中'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Bottom Dock: Parts Editor (骨格 / タイヤ) + Stats + 決定 Button */}
      <div className="pointer-events-auto mx-auto w-full max-w-5xl bg-slate-950/92 border border-slate-700/90 rounded-2xl p-4 shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          {/* Left: Tabs + Parts Grid */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2.5">
              <div className="inline-flex p-1 bg-slate-900 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPartTab('chassis')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    partTab === 'chassis'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  骨格 (フレーム)
                </button>
                <button
                  type="button"
                  onClick={() => setPartTab('tire')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    partTab === 'tire'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  タイヤ
                </button>
              </div>
              <span className="text-xs text-slate-400 truncate">
                {partTab === 'chassis'
                  ? CHASSIS_CATALOG[chassisId].subtitle
                  : TIRE_CATALOG[tireId].subtitle}
              </span>
            </div>

            {partTab === 'chassis' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(CHASSIS_CATALOG) as ChassisId[]).map((cid) => {
                  const item = CHASSIS_CATALOG[cid];
                  const active = chassisId === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      disabled={isReady}
                      onClick={() => onSelectChassis(cid)}
                      className={`px-2.5 py-2.5 rounded-xl border text-center transition-colors ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                      } ${isReady ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="text-[11px] font-bold whitespace-nowrap">{item.name}</div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(TIRE_CATALOG) as TireId[]).map((tid) => {
                  const item = TIRE_CATALOG[tid];
                  const active = tireId === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      disabled={isReady}
                      onClick={() => onSelectTire(tid)}
                      className={`px-2.5 py-2.5 rounded-xl border text-center transition-colors ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                      } ${isReady ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="text-[11px] font-bold whitespace-nowrap">{item.name}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Center: Stat Bars */}
          <div className="w-full md:w-52 shrink-0 space-y-1.5 text-[11px]">
            <StatBar label="最高速" value={(stats.maxSpeed - 24) / 14} color="bg-amber-400" />
            <StatBar label="加速" value={(stats.accel - 14) / 16} color="bg-emerald-400" />
            <StatBar label="操作性" value={(stats.handling - 1.8) / 1.6} color="bg-sky-400" />
            <StatBar label="悪路" value={(stats.offroadGrip - 0.35) / 0.6} color="bg-orange-400" />
          </div>

          {/* Right: 決定 Button */}
          <div className="shrink-0 flex flex-col items-stretch md:w-40">
            <button
              type="button"
              data-start="true"
              onClick={onToggleReady}
              className={`px-6 py-3.5 rounded-xl font-black text-base transition-colors cursor-pointer whitespace-nowrap ${
                isReady
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              }`}
            >
              {isReady ? '決定済み (解除)' : '決定'}
            </button>
            {playMode !== 'solo' && (
              <span className="text-[11px] text-center text-slate-400 mt-1">
                全員決定でスタート
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatBar({ label, value, color }: { label: string; value: number; color: string }) {
  const pct = Math.max(8, Math.min(100, Math.round(value * 100)));
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-slate-300 font-semibold shrink-0">{label}</span>
      <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
