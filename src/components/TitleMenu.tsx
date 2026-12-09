import { useState } from 'react';
import { SlidersHorizontal, Users, UserPlus, Play, AlertCircle } from 'lucide-react';
import { formatKeyCode } from '../game/catalog';
import type { KeyBindings } from '../game/types';

interface TitleMenuProps {
  playerName: string;
  onChangePlayerName: (name: string) => void;
  onPlaySolo: () => void;
  onCreateRoom: (name: string) => Promise<void>;
  onJoinRoom: (roomId: string, name: string) => Promise<void>;
  onOpenSettings: () => void;
  bindings: KeyBindings;
  netStatus: 'idle' | 'connecting' | 'connected' | 'error';
  netError: string | null;
}

export function TitleMenu({
  playerName,
  onChangePlayerName,
  onPlaySolo,
  onCreateRoom,
  onJoinRoom,
  onOpenSettings,
  bindings,
  netStatus,
  netError,
}: TitleMenuProps) {
  const [modalMode, setModalMode] = useState<'none' | 'create' | 'join'>('none');
  const [roomInput, setRoomInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setLocalError('プレイヤー名を入力してください');
      return;
    }
    setLocalError(null);
    await onCreateRoom(trimmed);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = playerName.trim();
    const trimmedRoom = roomInput.trim();
    if (!trimmedName) {
      setLocalError('プレイヤー名を入力してください');
      return;
    }
    if (!trimmedRoom) {
      setLocalError('ルームIDを入力してください');
      return;
    }
    setLocalError(null);
    await onJoinRoom(trimmedRoom, trimmedName);
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Top Bar: Settings button only on top-right */}
      <div className="flex items-start justify-between">
        <div className="pointer-events-auto max-w-xl bg-slate-950/82 border border-white/15 rounded-2xl p-6 md:p-8 shadow-2xl">
          {/* Bespoke SVG Title Lockup */}
          <div className="mb-3">
            <svg
              viewBox="0 0 460 92"
              className="w-full max-w-[400px] h-auto"
              role="img"
              aria-label="芝柏レースパーティ"
            >
              <defs>
                <linearGradient id="shibaGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#EF4444" />
                </linearGradient>
              </defs>
              <path
                d="M10 14 L444 6 L432 82 L4 86 Z"
                fill="#0F172A"
                stroke="url(#shibaGrad)"
                strokeWidth="4"
              />
              <path d="M18 22 L42 22 L34 74 L10 74 Z" fill="#F59E0B" />
              <path d="M48 22 L62 22 L54 74 L40 74 Z" fill="#EF4444" />
              <text
                x="76"
                y="56"
                fill="#F8FAFC"
                fontSize="36"
                fontWeight="900"
                fontFamily="'Noto Sans JP', sans-serif"
                letterSpacing="1"
              >
                芝柏レースパーティ
              </text>
              <text
                x="78"
                y="76"
                fill="#94A3B8"
                fontSize="12"
                fontWeight="700"
                fontFamily="'Chakra Petch', sans-serif"
                letterSpacing="2.5"
              >
                SHIBAURA KASHIWA CAMPUS KART GP
              </text>
            </svg>
          </div>

          <p className="text-sm text-slate-300 mb-6">
            芝柏キャンパスを駆け抜ける3D対戦カートレース。ガレージで骨格とタイヤを組んで勝利をつかもう。
          </p>

          {/* Player Name Input */}
          <div className="mb-5">
            <label htmlFor="title-player-name" className="block text-xs font-semibold text-slate-300 mb-1.5">
              プレイヤー名
            </label>
            <input
              id="title-player-name"
              type="text"
              maxLength={14}
              value={playerName}
              onChange={(e) => onChangePlayerName(e.target.value)}
              placeholder="なまえを入力"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-sm focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* 3 Primary Menu Actions */}
          <div className="flex flex-col gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onPlaySolo}
              className="w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-5 h-5 fill-current" />
              ひとりであそぶ
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  setModalMode('create');
                }}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Users className="w-4 h-4" />
                ルームをつくる
              </button>

              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  setModalMode('join');
                }}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                ルームにはいる
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="操作設定"
          className="pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-slate-100 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4 text-amber-400" />
          操作設定
        </button>
      </div>

      {/* Bottom Safe Margin: Flat Single-Line Control Hint */}
      <div className="flex justify-center">
        <p className="text-xs md:text-sm font-medium text-slate-100 hud-text-stroke tracking-wide">
          {formatKeyCode(bindings.accelerate)}/{formatKeyCode(bindings.left)}/
          {formatKeyCode(bindings.brake)}/{formatKeyCode(bindings.right)}・矢印キー 運転 ·{' '}
          {formatKeyCode(bindings.jump)} ジャンプ · {formatKeyCode(bindings.item)} アイテム · Esc ポーズ
        </p>
      </div>

      {/* Room Create / Join Dialog */}
      {modalMode !== 'none' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modalMode === 'create' ? 'ルームをつくる' : 'ルームにはいる'}
          className="pointer-events-auto fixed inset-0 z-30 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-white mb-2">
              {modalMode === 'create' ? 'オンラインルームを作成' : 'オンラインルームに参加'}
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              PeerJS公開サーバーを経由して友だちとリアルタイム通信を行います。
            </p>

            <form
              onSubmit={modalMode === 'create' ? handleCreateSubmit : handleJoinSubmit}
              className="space-y-4"
            >
              <div>
                <label htmlFor="modal-player-name" className="block text-xs font-semibold text-slate-300 mb-1">
                  プレイヤー名
                </label>
                <input
                  id="modal-player-name"
                  type="text"
                  maxLength={14}
                  value={playerName}
                  onChange={(e) => onChangePlayerName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-amber-400"
                />
              </div>

              {modalMode === 'join' && (
                <div>
                  <label htmlFor="modal-room-id" className="block text-xs font-semibold text-slate-300 mb-1">
                    ルームID
                  </label>
                  <input
                    id="modal-room-id"
                    type="text"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    placeholder="例: SHIBA-AB12C"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm font-mono uppercase focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              {(localError || netError) && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-red-950/80 border border-red-700 text-red-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{localError || netError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode('none')}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={netStatus === 'connecting'}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-sm font-bold cursor-pointer"
                >
                  {netStatus === 'connecting'
                    ? '接続中...'
                    : modalMode === 'create'
                      ? 'ルームを開く'
                      : '参加する'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
