import { useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Copy, Crown, SlidersHorizontal } from 'lucide-react';
import { getCampusDataForCourse } from '../game/campus';
import {
  CHASSIS_CATALOG,
  computeKartStats,
  EDITION_META,
  getAvailableChassisIds,
  getAvailableTireIds,
  getEditionFromCourseId,
  TIRE_CATALOG,
} from '../game/catalog';
import { COURSES } from '../game/tracks';
import type {
  ChassisId,
  CpuDifficulty,
  GameEdition,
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
  netError?: string | null;
  onSelectChassis: (id: ChassisId) => void;
  onSelectTire: (id: TireId) => void;
  onUpdateSettings: (next: RoomSettings) => void;
  onToggleReady: () => void;
  onLeaveLobby: () => void;
  onOpenKeyConfig: () => void;
}

function getEditionViewBox(edition: GameEdition): string {
  if (edition === 'senshu') return '-240 -240 520 460';
  if (edition === 'ultra') return '-255 -305 1040 625';
  return '-240 -295 480 615';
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
  netError,
  onSelectChassis,
  onSelectTire,
  onUpdateSettings,
  onToggleReady,
  onLeaveLobby,
  onOpenKeyConfig,
}: GarageLobbyProps) {
  const [partTab, setPartTab] = useState<'chassis' | 'tire'>('chassis');
  const [copied, setCopied] = useState(false);

  const edition = settings.edition ?? getEditionFromCourseId(settings.courseId);
  const editionMeta = EDITION_META[edition];
  const availableChassis = getAvailableChassisIds(edition);
  const availableTires = getAvailableTireIds(edition);
  const campus = getCampusDataForCourse(settings.courseId);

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
        <div className="pointer-events-auto flex flex-wrap items-center gap-2.5">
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

          <div
            data-testid="lobby-edition-badge"
            className="px-3 py-2 rounded-xl bg-slate-900/92 border border-white/15 text-xs font-extrabold text-amber-300 whitespace-nowrap"
          >
            {editionMeta.title}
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

          {netError && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-950/90 border border-red-700 text-red-200 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{netError}</span>
            </div>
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
          className="pointer-events-auto w-full max-w-[335px] max-h-full overflow-y-auto bg-slate-950/90 border border-slate-700/90 rounded-2xl p-4 shadow-2xl space-y-4"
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
                  <label className="block text-xs font-semibold text-slate-300">
                    コース (全{editionMeta.courseIds.length}コース)
                  </label>
                  <span className="text-[10px] text-amber-300 font-semibold">
                    {Math.round(COURSES[settings.courseId].totalLength)}m
                  </span>
                </div>
                <div className="mb-2 rounded-xl bg-slate-900 border border-slate-800 p-2 flex items-center gap-2.5">
                  <svg
                    viewBox={getEditionViewBox(edition)}
                    className={edition === 'ultra' ? 'w-24 h-16 shrink-0' : 'w-16 h-20 shrink-0'}
                    aria-hidden="true"
                  >
                    {campus.buildings.map((b) => (
                      <rect
                        key={b.id}
                        x={-b.width * 0.5}
                        y={-b.depth * 0.5}
                        width={b.width}
                        height={b.depth}
                        transform={`translate(${b.x} ${b.z}) rotate(${(-b.rotY * 180) / Math.PI})`}
                        fill="#1E293B"
                      />
                    ))}
                    <path
                      d={
                        COURSES[settings.courseId].samples
                          .filter((_, idx) => idx % 4 === 0)
                          .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${s.x.toFixed(0)} ${s.z.toFixed(0)}`)
                          .join(' ') + ' Z'
                      }
                      fill="none"
                      stroke={edition === 'senshu' ? '#10B981' : edition === 'ultra' ? '#38BDF8' : '#F59E0B'}
                      strokeWidth={edition === 'ultra' ? '28' : '22'}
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
                  {editionMeta.courseIds.map((cid) => {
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

              {/* Laps & CPU Count + Items */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="lobby-laps" className="block text-[11px] font-semibold text-slate-300 mb-1">
                    ラップ数
                  </label>
                  <select
                    id="lobby-laps"
                    disabled={!isHost}
                    value={settings.laps}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, laps: Number(e.target.value) })
                    }
                    className="w-full px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-400"
                  >
                    <option value={1}>1周</option>
                    <option value={2}>2周</option>
                    <option value={3}>3周</option>
                    <option value={5}>5周</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="lobby-cpu" className="block text-[11px] font-semibold text-slate-300 mb-1">
                    CPU人数
                  </label>
                  <select
                    id="lobby-cpu"
                    disabled={!isHost}
                    value={settings.cpuCount}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, cpuCount: Number(e.target.value) })
                    }
                    className="w-full px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-amber-400"
                  >
                    <option value={0}>0人</option>
                    <option value={2}>2人</option>
                    <option value={3}>3人</option>
                    <option value={5}>5人</option>
                    <option value={7}>7人</option>
                  </select>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-slate-300 mb-1">アイテム</span>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() =>
                      onUpdateSettings({ ...settings, itemsEnabled: !settings.itemsEnabled })
                    }
                    className={`w-full px-2 py-2 rounded-lg border text-xs font-bold ${
                      settings.itemsEnabled
                        ? 'bg-emerald-900/60 border-emerald-500 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    {settings.itemsEnabled ? 'あり' : 'なし'}
                  </button>
                </div>
              </div>

              {/* Gemini CPU Difficulty Selector */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-300">CPUつよさ</span>
                  <span className="text-[10px] font-bold text-sky-300 bg-sky-950/80 border border-sky-500/40 px-2 py-0.5 rounded-md">
                    Gemini AI 搭載
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'easy', label: 'かんたん' },
                      { id: 'normal', label: 'ふつう' },
                      { id: 'hard', label: 'つよい' },
                    ] as const
                  ).map((diff) => {
                    const active = settings.cpuDifficulty === diff.id;
                    return (
                      <button
                        key={diff.id}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            cpuDifficulty: diff.id as CpuDifficulty,
                          })
                        }
                        className={`px-2 py-2 rounded-xl border text-center transition-colors ${
                          active
                            ? 'bg-sky-500/20 border-sky-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                        } ${!isHost ? 'opacity-75 cursor-default' : 'cursor-pointer'}`}
                      >
                        <div className="text-xs font-bold">{diff.label}</div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  {settings.cpuDifficulty === 'easy'
                    ? '初級: スピードはプレイヤーと同じ・ゆったりしたライン取りと控えめな技量'
                    : settings.cpuDifficulty === 'hard'
                      ? '上級: スピードはプレイヤーと同じ・Gemini高度思考で最速ライン＆ジャンプ加速を徹底'
                      : '中級: スピードはプレイヤーと同じ・Gemini標準思考でバランス良く走行'}
                </p>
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
                  骨格 ({availableChassis.length}種)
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
                  タイヤ ({availableTires.length}種)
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
                {availableChassis.map((cid) => {
                  const item = CHASSIS_CATALOG[cid];
                  const active = chassisId === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      disabled={isReady}
                      onClick={() => onSelectChassis(cid)}
                      className={`px-2 py-2 rounded-xl border text-center transition-colors ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                      } ${isReady ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="text-[11px] font-bold whitespace-nowrap truncate">{item.name}</div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {availableTires.map((tid) => {
                  const item = TIRE_CATALOG[tid];
                  const active = tireId === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      disabled={isReady}
                      onClick={() => onSelectTire(tid)}
                      className={`px-2 py-2 rounded-xl border text-center transition-colors ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                      } ${isReady ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="text-[11px] font-bold whitespace-nowrap truncate">{item.name}</div>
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
