import { Pause, Volume2, VolumeX } from 'lucide-react';
import { getCampusDataForCourse } from '../game/campus';
import { formatKeyCode, ITEM_METADATA } from '../game/catalog';
import { COURSES } from '../game/tracks';
import type { CourseId, ItemType, KeyBindings, RaceHudState } from '../game/types';

interface RaceHudProps {
  hud: RaceHudState;
  courseId: CourseId;
  bindings: KeyBindings;
  muted: boolean;
  statusBanner: string | null;
  onToggleMute: () => void;
  onPause: () => void;
}

function formatRaceTime(ms: number): string {
  const clamped = Math.max(0, ms);
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const cs = Math.floor((clamped % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function ordinalSuffix(rank: number): string {
  if (rank === 1) return 'st';
  if (rank === 2) return 'nd';
  if (rank === 3) return 'rd';
  return 'th';
}

function rankTextColor(rank: number): { main: string; glow: string; badgeBg: string; border: string } {
  if (rank === 1) {
    return {
      main: 'text-amber-300',
      glow: 'drop-shadow-[0_4px_0_rgba(120,53,15,0.95)]',
      badgeBg: 'bg-amber-950/88',
      border: 'border-amber-400',
    };
  }
  if (rank === 2) {
    return {
      main: 'text-slate-100',
      glow: 'drop-shadow-[0_4px_0_rgba(30,41,59,0.95)]',
      badgeBg: 'bg-slate-900/90',
      border: 'border-slate-300',
    };
  }
  if (rank === 3) {
    return {
      main: 'text-orange-300',
      glow: 'drop-shadow-[0_4px_0_rgba(124,45,18,0.95)]',
      badgeBg: 'bg-orange-950/88',
      border: 'border-orange-400',
    };
  }
  return {
    main: 'text-sky-300',
    glow: 'drop-shadow-[0_4px_0_rgba(12,74,110,0.95)]',
    badgeBg: 'bg-slate-950/88',
    border: 'border-sky-400/75',
  };
}

function ItemSvgIcon({ item }: { item: ItemType }) {
  if (item === 'mushroom') {
    return (
      <svg viewBox="0 0 36 36" className="w-11 h-11" aria-hidden="true">
        <path d="M6 19 C6 9, 30 9, 30 19 Z" fill="#EF4444" stroke="#0F172A" strokeWidth="2.5" />
        <circle cx="13" cy="14" r="2.6" fill="#FFFFFF" />
        <circle cx="22" cy="13" r="2.2" fill="#FFFFFF" />
        <rect x="13" y="19" width="10" height="10" rx="3" fill="#FDE68A" stroke="#0F172A" strokeWidth="2.5" />
      </svg>
    );
  }
  if (item === 'nerikeshi') {
    return (
      <svg viewBox="0 0 36 36" className="w-11 h-11" aria-hidden="true">
        <path
          d="M8 22 C6 15, 13 11, 20 12 C27 11, 31 17, 28 24 C24 28, 11 27, 8 22 Z"
          fill="#64748B"
          stroke="#0F172A"
          strokeWidth="2.5"
        />
        <path d="M13 16 Q18 14 23 17" stroke="#94A3B8" strokeWidth="2" fill="none" />
      </svg>
    );
  }
  if (item === 'pencil') {
    return (
      <svg viewBox="0 0 36 36" className="w-11 h-11" aria-hidden="true">
        <g transform="rotate(-35 18 18)">
          <rect x="13" y="7" width="10" height="17" fill="#FACC15" stroke="#0F172A" strokeWidth="2" />
          <rect x="13" y="4" width="10" height="4" fill="#FB7185" stroke="#0F172A" strokeWidth="2" />
          <polygon points="13,24 23,24 18,32" fill="#FDE68A" stroke="#0F172A" strokeWidth="2" />
          <polygon points="16,29 20,29 18,32" fill="#0F172A" />
        </g>
      </svg>
    );
  }
  if (item === 'ruler') {
    return (
      <svg viewBox="0 0 36 36" className="w-11 h-11" aria-hidden="true">
        <polygon points="6,29 30,29 6,6" fill="#06B6D4" stroke="#0F172A" strokeWidth="2.5" />
        <polygon points="11,24 20,24 11,15" fill="#0F172A" />
        <line x1="10" y1="29" x2="10" y2="26" stroke="#FFFFFF" strokeWidth="1.8" />
        <line x1="16" y1="29" x2="16" y2="26" stroke="#FFFFFF" strokeWidth="1.8" />
        <line x1="22" y1="29" x2="22" y2="26" stroke="#FFFFFF" strokeWidth="1.8" />
      </svg>
    );
  }
  if (item === 'chalk_shield') {
    return (
      <svg viewBox="0 0 36 36" className="w-11 h-11" aria-hidden="true">
        <circle cx="18" cy="18" r="13" fill="none" stroke="#10B981" strokeWidth="2.5" strokeDasharray="5 3" />
        <rect x="10" y="13" width="16" height="6" rx="1.5" fill="#D97706" stroke="#0F172A" strokeWidth="2" />
        <rect x="10" y="19" width="16" height="5" rx="1" fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
      </svg>
    );
  }
  if (item === 'golden_compass') {
    return (
      <svg viewBox="0 0 36 36" className="w-11 h-11" aria-hidden="true">
        <circle cx="18" cy="8" r="3" fill="#FACC15" stroke="#0F172A" strokeWidth="2" />
        <path d="M18 11 L10 30 L13.5 30 L18 16 L22.5 30 L26 30 Z" fill="#FACC15" stroke="#0F172A" strokeWidth="2" />
        <path d="M13 21 H23" stroke="#F59E0B" strokeWidth="2.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className="w-11 h-11" aria-hidden="true">
      <rect x="7" y="11" width="22" height="14" rx="2" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2.5" />
      <rect x="12" y="11" width="10" height="14" fill="#2563EB" stroke="#0F172A" strokeWidth="2" />
      <rect x="22" y="11" width="4" height="14" fill="#0F172A" />
    </svg>
  );
}

export function RaceHud({
  hud,
  courseId,
  bindings,
  muted,
  statusBanner,
  onToggleMute,
  onPause,
}: RaceHudProps) {
  const course = COURSES[courseId];
  const campus = getCampusDataForCourse(courseId);
  const itemMeta = hud.heldItem ? ITEM_METADATA[hud.heldItem] : null;
  const rk = rankTextColor(hud.rank);

  const mapPath =
    course.samples
      .filter((_, idx) => idx % 3 === 0)
      .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${s.x.toFixed(1)} ${s.z.toFixed(1)}`)
      .join(' ') + ' Z';

  const minimapViewBox =
    campus.mode === 'senshu'
      ? '-240 -240 520 460'
      : campus.mode === 'ultra'
        ? '-255 -305 1040 625'
        : '-240 -295 480 615';

  // Speed bar fill ratio capped at 170 km/h display gauge
  const speedPct = Math.min(100, Math.round((hud.speedKmh / 165) * 100));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Real-time Floating Nameplates above Remote & CPU Karts */}
      {hud.nameplates.map((np) => (
        <div
          key={np.id}
          style={{
            transform: `translate3d(${Math.round(np.screenX)}px, ${Math.round(np.screenY)}px, 0) translate(-50%, -100%)`,
          }}
          className="fixed top-0 left-0 flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-950/85 border border-white/25 shadow-md"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: np.color }}
          />
          <span className="text-xs font-bold text-white whitespace-nowrap">{np.name}</span>
        </div>
      ))}

      {/* Top Perimeter: Stylish Mario-Kart Rank & Lap Badges + Utility Controls */}
      <div className="flex items-start justify-between p-4 md:p-6 gap-4">
        <div className="flex items-center gap-3 md:gap-4">
          {/* Stylish Italic Position Badge */}
          <div
            className={`relative -skew-x-12 ${rk.badgeBg} border-2 ${rk.border} rounded-xl px-4 py-1.5 shadow-xl`}
          >
            <div className="skew-x-12 flex items-baseline gap-1">
              <span
                data-testid="hud-rank"
                className={`font-display font-mono-num italic text-4xl md:text-5xl font-black leading-none hud-text-stroke ${rk.main} ${rk.glow}`}
              >
                {hud.rank}
              </span>
              <div className="flex flex-col leading-none">
                <span className={`font-display text-xs md:text-sm font-black uppercase ${rk.main}`}>
                  {ordinalSuffix(hud.rank)}
                </span>
                <span className="text-[10px] font-bold text-slate-300">
                  / {hud.totalRacers}台
                </span>
              </div>
            </div>
          </div>

          {/* Motorsport Parallelogram Lap + Time Emblem */}
          <div className="-skew-x-12 bg-slate-950/88 border-2 border-white/25 rounded-xl px-4 py-1.5 shadow-xl flex items-center gap-4">
            <div className="skew-x-12 flex items-center gap-2.5">
              {/* Checkered Flag Icon */}
              <svg viewBox="0 0 24 24" className="w-6 h-6 text-amber-400 shrink-0" aria-hidden="true">
                <path
                  d="M4 3v18M5 4h13l-2 4 2 4H5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="7" y="5" width="3" height="3" fill="#FFFFFF" />
                <rect x="13" y="5" width="3" height="3" fill="#FFFFFF" />
                <rect x="10" y="8" width="3" height="3" fill="#FFFFFF" />
              </svg>
              <div>
                <div className="text-[10px] font-black tracking-widest uppercase text-amber-400 leading-none">
                  LAP
                </div>
                <div className="font-display font-mono-num italic text-2xl md:text-3xl font-black text-white hud-text-stroke leading-none mt-0.5">
                  <span data-testid="hud-lap">{hud.lap}</span>
                  <span className="text-sm text-slate-400 ml-1 not-italic">/ {hud.totalLaps}</span>
                </div>
              </div>
            </div>

            <div className="h-8 w-px bg-white/15 skew-x-12" />

            <div className="skew-x-12 hidden sm:block">
              <div className="text-[10px] font-bold tracking-widest uppercase text-slate-400 leading-none">
                {hud.localFinished ? 'FINISH' : 'TIME'}
              </div>
              <div className="font-mono-num text-lg font-bold text-slate-100 leading-none mt-1">
                {formatRaceTime(hud.localFinishTimeMs ?? hud.elapsedMs)}
              </div>
            </div>
          </div>
        </div>

        {/* Top-right Utility Icon Buttons */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'ミュート解除' : 'ミュート'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-11 h-11 rounded-xl bg-slate-950/88 hover:bg-slate-800 border border-white/20 flex items-center justify-center text-slate-100 cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="ポーズ"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-11 h-11 rounded-xl bg-slate-950/88 hover:bg-slate-800 border border-white/20 flex items-center justify-center text-slate-100 cursor-pointer"
          >
            <Pause className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Post-Goal Gemini Auto-Drive Spectate Banner while awaiting remaining racers */}
      {hud.localFinished && hud.finishedCount < hud.totalRacers && (
        <div
          data-testid="waiting-all-finish-banner"
          className="fixed inset-x-0 top-20 md:top-24 flex justify-center px-4"
        >
          <div className="bg-slate-950/92 border-2 border-amber-400/80 rounded-2xl px-5 py-2 shadow-2xl flex flex-wrap items-center justify-center gap-2.5">
            <span className="text-xs md:text-sm font-black tracking-wide text-amber-300">
              GOAL! Gemini自動走行中
            </span>
            {hud.autoDriveTactic && (
              <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/50 text-[11px] font-bold text-sky-200">
                {hud.autoDriveTactic}
              </span>
            )}
            <span className="h-3.5 w-px bg-white/20" />
            <span className="text-xs md:text-sm font-bold text-slate-100">
              全員のゴール後に結果発表（{hud.finishedCount} / {hud.totalRacers}台）
            </span>
          </div>
        </div>
      )}

      {/* Transient Center Countdown / Status Banner */}
      {(hud.countdown > 0 || statusBanner) && (
        <div className="fixed inset-x-0 top-[34%] flex justify-center">
          <div
            className={`font-display font-black tracking-tight hud-text-stroke ${
              hud.countdown > 0 ? 'text-7xl text-amber-400' : 'text-4xl md:text-5xl text-white'
            }`}
          >
            {hud.countdown > 0 ? hud.countdown : statusBanner}
          </div>
        </div>
      )}

      {/* Bottom Perimeter: Item Slot (Left) + Speed & Campus Minimap (Right) */}
      <div className="fixed inset-x-0 bottom-0 flex items-end justify-between p-4 md:p-6">
        <div className="flex flex-col gap-2">
          {(hud.shieldActive || hud.starActive) && (
            <div className="flex items-center gap-2">
              {hud.shieldActive && (
                <div className="px-3 py-1 rounded-lg bg-emerald-950/90 border border-emerald-400 text-emerald-200 text-xs font-black">
                  黒板消しバリア展開中
                </div>
              )}
              {hud.starActive && (
                <div className="px-3 py-1 rounded-lg bg-amber-950/90 border border-amber-400 text-amber-200 text-xs font-black">
                  金のコンパス無敵中！
                </div>
              )}
            </div>
          )}

          {/* Mario-Kart Styled Angled Item Box */}
          <div className="flex items-center gap-3 bg-slate-950/88 border-2 border-white/20 rounded-2xl p-2.5 shadow-xl">
            <div className="w-14 h-14 rounded-xl bg-slate-900 border-2 border-amber-400/85 flex items-center justify-center shrink-0">
              {hud.heldItem ? (
                <ItemSvgIcon item={hud.heldItem} />
              ) : (
                <span className="text-xs font-bold text-slate-500">なし</span>
              )}
            </div>
            <div className="pr-1.5">
              <div className="text-xs font-bold text-white">
                {itemMeta ? itemMeta.name : 'アイテム'}
              </div>
              <div className="text-[11px] text-slate-300 max-w-[205px] leading-snug">
                {itemMeta
                  ? `${formatKeyCode(bindings.item)}キー: ${itemMeta.shortHint}`
                  : '「?」ボックスを取ろう'}
              </div>
            </div>
          </div>
        </div>

        {/* Speedometer Gauge & Faithful Campus Minimap */}
        <div className="flex items-end gap-3">
          <div className="flex flex-col items-end gap-2">
            {hud.slipstreamPct > 5 && (
              <div className="bg-cyan-950/90 border border-cyan-400/80 rounded-xl px-3 py-1.5 min-w-[168px] shadow-lg">
                <div className="flex items-center justify-between text-[10px] font-bold text-cyan-200 mb-1">
                  <span>スリップストリーム</span>
                  <span>{hud.slipstreamPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-75"
                    style={{ width: `${Math.min(100, hud.slipstreamPct)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="bg-slate-950/88 border-2 border-white/20 rounded-2xl px-4 py-2.5 text-right min-w-[168px] shadow-xl">
              <div className="font-display font-mono-num italic text-3xl font-black text-white hud-text-stroke leading-none">
                <span data-testid="hud-speed">{hud.speedKmh}</span>
                <span className="text-xs text-amber-400 ml-1 not-italic font-bold">km/h</span>
              </div>
              {/* Speed limiter gauge */}
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    hud.starActive || hud.boostActive ? 'bg-amber-400' : 'bg-sky-400'
                  }`}
                  style={{ width: `${speedPct}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-300 mt-1.5">
                {hud.localFinished
                  ? '自動走行モード · 全員ゴール待機中'
                  : `${formatKeyCode(bindings.item)} アイテム · ジャンプ台自動加速`}
              </div>
            </div>
          </div>

          <div
            className={`hidden sm:block ${
              campus.mode === 'ultra' ? 'w-52 h-36' : 'w-36 h-40'
            } bg-slate-950/88 border-2 border-white/20 rounded-2xl p-2 shadow-xl`}
          >
            <svg viewBox={minimapViewBox} className="w-full h-full" aria-label="コースミニマップ">
              {/* Campus Grounds & Courts on Minimap */}
              {campus.zones.map((z) => (
                <rect
                  key={z.id}
                  x={-z.width * 0.5}
                  y={-z.depth * 0.5}
                  width={z.width}
                  height={z.depth}
                  transform={`translate(${z.x} ${z.z}) rotate(${(-z.rotY * 180) / Math.PI})`}
                  fill={
                    z.kind === 'soccer_oval'
                      ? '#15803D'
                      : z.kind === 'grass'
                        ? '#365314'
                        : z.kind === 'sand'
                          ? '#785B3A'
                          : z.kind === 'tennis'
                            ? '#7C4D34'
                            : z.kind === 'red_track'
                              ? '#7F1D1D'
                              : '#1E293B'
                  }
                  stroke={z.kind === 'soccer_oval' ? '#B93822' : undefined}
                  strokeWidth={z.kind === 'soccer_oval' ? '10' : undefined}
                  opacity={0.76}
                />
              ))}
              {/* Campus Building Silhouettes on Minimap */}
              {campus.buildings.map((b) => (
                <rect
                  key={b.id}
                  x={-b.width * 0.5}
                  y={-b.depth * 0.5}
                  width={b.width}
                  height={b.depth}
                  transform={`translate(${b.x} ${b.z}) rotate(${(-b.rotY * 180) / Math.PI})`}
                  fill="#0F172A"
                  stroke="#475569"
                  strokeWidth="2.5"
                />
              ))}
              <path
                d={mapPath}
                fill="none"
                stroke="#0F172A"
                strokeWidth={campus.mode === 'ultra' ? '28' : '24'}
                strokeLinejoin="round"
              />
              <path
                d={mapPath}
                fill="none"
                stroke="#64748B"
                strokeWidth={campus.mode === 'ultra' ? '16' : '14'}
                strokeLinejoin="round"
              />
              {/* Jump Gap Pit Markers */}
              {course.gaps.map((g) => (
                <circle key={g.id} cx={g.x} cy={g.z} r="10" fill="#FACC15" stroke="#0F172A" strokeWidth="3" />
              ))}
              {hud.minimapKarts.map((mk) => (
                <circle
                  key={mk.id}
                  cx={mk.x}
                  cy={mk.z}
                  r={mk.isLocal ? 15 : 11}
                  fill={mk.color}
                  stroke={mk.isLocal ? '#FFFFFF' : '#0F172A'}
                  strokeWidth={mk.isLocal ? 5 : 2.5}
                />
              ))}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
