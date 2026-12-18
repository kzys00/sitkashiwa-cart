import { useState } from 'react';
import { SlidersHorizontal, Users, UserPlus, Play, AlertCircle } from 'lucide-react';
import { EDITION_META } from '../game/catalog';
import type { GameEdition } from '../game/types';
import { normalizeRoomCode } from '../net/peerManager';

interface TitleMenuProps {
  edition: GameEdition;
  onCycleEdition: () => void;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  onPlaySolo: () => void;
  onCreateRoom: (name: string) => Promise<void>;
  onJoinRoom: (roomId: string, name: string) => Promise<void>;
  onOpenSettings: () => void;
  netStatus: 'idle' | 'connecting' | 'connected' | 'error';
  netError: string | null;
  onClearNetError?: () => void;
}

export function TitleMenu({
  edition,
  onCycleEdition,
  playerName,
  onChangePlayerName,
  onPlaySolo,
  onCreateRoom,
  onJoinRoom,
  onOpenSettings,
  netStatus,
  netError,
  onClearNetError,
}: TitleMenuProps) {
  const [modalMode, setModalMode] = useState<'none' | 'create' | 'join'>('none');
  const [roomInput, setRoomInput] = useState('');
  const [isComposingRoom, setIsComposingRoom] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [flipCount, setFlipCount] = useState(0);

  const meta = EDITION_META[edition];

  const handleLogoClick = () => {
    setFlipCount((c) => c + 1);
    onCycleEdition();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setLocalError('プレイヤー名を入力してください');
      return;
    }
    setLocalError(null);
    onClearNetError?.();
    await onCreateRoom(trimmed);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = playerName.trim();
    const normalizedRoom = normalizeRoomCode(roomInput);
    if (!trimmedName) {
      setLocalError('プレイヤー名を入力してください');
      return;
    }
    if (normalizedRoom.length !== 6) {
      setLocalError('英数字6文字のルームコードを入力してください');
      return;
    }
    setRoomInput(normalizedRoom);
    setLocalError(null);
    onClearNetError?.();
    await onJoinRoom(normalizedRoom, trimmedName);
  };

  const accentBtnClass =
    edition === 'senshu'
      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
      : edition === 'ultra'
        ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
        : 'bg-amber-500 hover:bg-amber-400 text-slate-950';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Top Bar: Settings button on top-right */}
      <div className="flex items-start justify-between">
        <div className="pointer-events-auto max-w-xl bg-slate-950/84 border border-white/15 rounded-2xl p-6 md:p-8 shadow-2xl">
          {/* Interactive 3D Flippable SVG Logo Lockup */}
          <div className="mb-3" style={{ perspective: '900px' }}>
            <button
              type="button"
              data-testid="edition-logo-btn"
              onClick={handleLogoClick}
              aria-label={`${meta.title}（クリックでモード切り替え）`}
              style={{
                transform: `rotateX(${flipCount * 360}deg)`,
                transition: 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
                transformStyle: 'preserve-3d',
              }}
              className="group w-full text-left cursor-pointer focus:outline-none rounded-xl"
            >
              <svg
                viewBox="0 0 460 92"
                className="w-full max-w-[410px] h-auto transition-transform duration-150 group-hover:scale-[1.015]"
                role="img"
                aria-label={meta.title}
              >
                <defs>
                  <linearGradient id={`logoGrad-${edition}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor={meta.gradientFrom} />
                    <stop offset="100%" stopColor={meta.gradientTo} />
                  </linearGradient>
                </defs>
                <path
                  d="M10 14 L444 6 L432 82 L4 86 Z"
                  fill="#0F172A"
                  stroke={`url(#logoGrad-${edition})`}
                  strokeWidth="4"
                />
                <path d="M18 22 L42 22 L34 74 L10 74 Z" fill={meta.stripeA} />
                <path d="M48 22 L62 22 L54 74 L40 74 Z" fill={meta.stripeB} />
                <text
                  x="74"
                  y="55"
                  fill="#F8FAFC"
                  fontSize={edition === 'ultra' ? '31' : '34'}
                  fontWeight="900"
                  fontFamily="'Noto Sans JP', sans-serif"
                  letterSpacing="0.5"
                >
                  {meta.title}
                </text>
                <text
                  x="76"
                  y="76"
                  fill="#94A3B8"
                  fontSize="11.5"
                  fontWeight="700"
                  fontFamily="'Chakra Petch', sans-serif"
                  letterSpacing="2"
                >
                  {meta.subtitle}
                </text>
              </svg>
            </button>
          </div>

          <p className="text-sm text-slate-300 mb-5">{meta.description}</p>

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
              className={`w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl font-bold text-base transition-colors cursor-pointer whitespace-nowrap shrink-0 ${accentBtnClass}`}
            >
              <Play className="w-5 h-5 fill-current" />
              ひとりであそぶ
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  onClearNetError?.();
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
                  onClearNetError?.();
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
              {modalMode === 'create'
                ? 'PeerJS通信で友だちとリアルタイム対戦できる英数字6文字のルームを作成します。'
                : 'ホストから共有された英数字6文字のルームコードを入力して参加します。'}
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
                    ルームコード（英数字6文字）
                  </label>
                  <input
                    id="modal-room-id"
                    type="text"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={12}
                    value={roomInput}
                    onCompositionStart={() => setIsComposingRoom(true)}
                    onCompositionEnd={(e) => {
                      setIsComposingRoom(false);
                      setRoomInput(normalizeRoomCode(e.currentTarget.value));
                      setLocalError(null);
                      onClearNetError?.();
                    }}
                    onChange={(e) => {
                      setLocalError(null);
                      onClearNetError?.();
                      if (isComposingRoom) {
                        setRoomInput(e.target.value);
                      } else {
                        setRoomInput(normalizeRoomCode(e.target.value));
                      }
                    }}
                    placeholder="例: A7K9P2"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-base tracking-[0.22em] font-mono uppercase focus:outline-none focus:border-amber-400"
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
                  onClick={() => {
                    setLocalError(null);
                    onClearNetError?.();
                    setModalMode('none');
                  }}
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
