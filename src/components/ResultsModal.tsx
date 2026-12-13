import { Trophy, Play, Home, Wrench, SlidersHorizontal, Film } from 'lucide-react';
import type { PlayMode, RaceResultEntry } from '../game/types';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onReturnTitle: () => void;
  playMode: PlayMode;
}

export function PauseModal({
  onResume,
  onRestart,
  onOpenSettings,
  onReturnTitle,
  playMode,
}: PauseModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ポーズメニュー"
      className="fixed inset-0 z-30 bg-slate-950/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-4">
        <h2 className="text-xl font-bold text-white text-center">ポーズ</h2>
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            レースに戻る
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-amber-400" />
            操作設定
          </button>

          {playMode === 'solo' && (
            <button
              type="button"
              onClick={onRestart}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm cursor-pointer"
            >
              最初からやり直す
            </button>
          )}

          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold text-sm cursor-pointer"
          >
            <Home className="w-4 h-4" />
            タイトルへ戻る
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResultsModalProps {
  results: RaceResultEntry[];
  playMode: PlayMode;
  isHost: boolean;
  hasReplay: boolean;
  onWatchReplay: () => void;
  onPlayAgain: () => void;
  onReturnLobby: () => void;
  onReturnTitle: () => void;
}

function formatTime(ms: number | null): string {
  if (ms === null) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function ResultsModal({
  results,
  playMode,
  isHost,
  hasReplay,
  onWatchReplay,
  onPlayAgain,
  onReturnLobby,
  onReturnTitle,
}: ResultsModalProps) {
  const localEntry = results.find((r) => r.isLocal);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="レース結果"
      className="fixed inset-0 z-30 bg-slate-950/80 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-5">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 mb-1">
            <Trophy className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-black text-white">レース結果</h2>
          {localEntry && (
            <p className="text-sm text-amber-400 font-bold">
              あなたの順位: {localEntry.rank}位（{formatTime(localEntry.finishTimeMs)}）
            </p>
          )}
        </div>

        <ol className="space-y-2">
          {results.map((entry) => (
            <li
              key={entry.id}
              className={`flex items-center justify-between px-4 py-2.5 rounded-xl border text-sm ${
                entry.isLocal
                  ? 'bg-amber-500/15 border-amber-400 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-display font-mono-num font-black w-7 text-amber-400">
                  {entry.rank}位
                </span>
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="font-bold truncate">
                  {entry.name}
                  {entry.isLocal ? ' (あなた)' : ''}
                </span>
              </div>
              <span className="font-mono-num text-xs text-slate-300 shrink-0">
                {formatTime(entry.finishTimeMs)}
              </span>
            </li>
          ))}
        </ol>

        {hasReplay && (
          <button
            type="button"
            data-testid="watch-replay-btn"
            onClick={onWatchReplay}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 text-white font-black text-sm shadow-lg cursor-pointer"
          >
            <Film className="w-4 h-4" />
            レース動画・マルチカメラリプレイを見る（DL可）
          </button>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          {playMode === 'solo' && (
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              もう一度あそぶ
            </button>
          )}

          {(playMode === 'solo' || isHost) && (
            <button
              type="button"
              onClick={onReturnLobby}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm cursor-pointer"
            >
              <Wrench className="w-4 h-4" />
              ガレージへ戻る
            </button>
          )}

          <button
            type="button"
            onClick={onReturnTitle}
            className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm cursor-pointer"
          >
            <Home className="w-4 h-4" />
            タイトルへ
          </button>
        </div>
      </div>
    </div>
  );
}
