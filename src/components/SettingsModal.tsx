import { useEffect, useState } from 'react';
import { RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { DEFAULT_KEY_BINDINGS, DEFAULT_STEER_SENSITIVITY, formatKeyCode } from '../game/catalog';
import type { GameSettings, KeyBindings } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onSave: (next: GameSettings) => void;
  onClose: () => void;
}

const BINDING_LABELS: Array<{ key: keyof KeyBindings; label: string; note: string }> = [
  { key: 'item', label: 'アイテム使用', note: '初期: Space' },
  { key: 'accelerate', label: 'アクセル（前進）', note: '初期: W（↑キーも併用可）' },
  { key: 'brake', label: 'ブレーキ / バック', note: '初期: S（↓キーも併用可）' },
  { key: 'left', label: '左ハンドル', note: '初期: A（←キーも併用可）' },
  { key: 'right', label: '右ハンドル', note: '初期: D（→キーも併用可）' },
];

export function SettingsModal({ settings, onSave, onClose }: SettingsModalProps) {
  const [draft, setDraft] = useState<GameSettings>(() => ({
    bindings: { ...settings.bindings },
    muted: settings.muted,
    quality: settings.quality,
    steerSensitivity: settings.steerSensitivity ?? DEFAULT_STEER_SENSITIVITY,
  }));
  const [listeningField, setListeningField] = useState<keyof KeyBindings | null>(null);

  useEffect(() => {
    if (!listeningField) return;
    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningField(null);
        return;
      }
      setDraft((prev) => ({
        ...prev,
        bindings: {
          ...prev.bindings,
          [listeningField]: e.code,
        },
      }));
      setListeningField(null);
    };
    window.addEventListener('keydown', handleKey, { capture: true });
    return () => window.removeEventListener('keydown', handleKey, { capture: true });
  }, [listeningField]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="操作設定"
      className="fixed inset-0 z-40 bg-slate-950/80 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">操作キー・パフォーマンス設定</h2>
          <button
            type="button"
            aria-label="閉じる"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {BINDING_LABELS.map((item) => {
            const isListening = listeningField === item.key;
            return (
              <div
                key={item.key}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800"
              >
                <div>
                  <div className="text-sm font-bold text-white">{item.label}</div>
                  <div className="text-xs text-slate-400">{item.note}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setListeningField(item.key)}
                  className={`min-w-[110px] px-3.5 py-2 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer ${
                    isListening
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-600'
                  }`}
                >
                  {isListening ? 'キーを押してください' : formatKeyCode(draft.bindings[item.key])}
                </button>
              </div>
            );
          })}
        </div>

        <div className="px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <label htmlFor="steer-sensitivity-range" className="text-sm font-bold text-white block">
                左右ハンドルの曲がり具合
              </label>
              <div className="text-xs text-slate-400">左右キーを押したときの旋回スピードを調整</div>
            </div>
            <span className="font-mono text-sm font-black text-amber-400 tabular-nums">
              {Math.round(draft.steerSensitivity * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-400 shrink-0">ゆるやか</span>
            <input
              id="steer-sensitivity-range"
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={draft.steerSensitivity}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  steerSensitivity: Math.max(0.6, Math.min(1.6, Number(e.target.value) || 1.0)),
                }))
              }
              className="w-full accent-amber-400 cursor-pointer"
            />
            <span className="text-[11px] text-slate-400 shrink-0">クイック</span>
          </div>
          <div className="flex items-center justify-end gap-1.5">
            {(
              [
                { label: '弱め (75%)', val: 0.75 },
                { label: '標準 (100%)', val: 1.0 },
                { label: 'クイック (135%)', val: 1.35 },
              ] as const
            ).map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, steerSensitivity: preset.val }))}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                  Math.abs(draft.steerSensitivity - preset.val) < 0.02
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800">
          <div>
            <div className="text-sm font-bold text-white">描画パフォーマンス</div>
            <div className="text-xs text-slate-400">PCに合わせて軽量化・自動最適化</div>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-slate-900 border border-slate-800 gap-1">
            {(
              [
                { id: 'auto', label: '自動' },
                { id: 'balanced', label: '標準' },
                { id: 'light', label: '軽量' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, quality: opt.id }))}
                className={`px-2.5 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                  draft.quality === opt.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800">
          <span className="text-sm font-bold text-white">BGM・効果音</span>
          <button
            type="button"
            onClick={() => setDraft((p) => ({ ...p, muted: !p.muted }))}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
              draft.muted
                ? 'bg-slate-800 border-slate-700 text-slate-300'
                : 'bg-emerald-900/60 border-emerald-500 text-emerald-200'
            }`}
          >
            {draft.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            {draft.muted ? 'オフ' : 'オン'}
          </button>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() =>
              setDraft((p) => ({
                ...p,
                bindings: { ...DEFAULT_KEY_BINDINGS },
                steerSensitivity: DEFAULT_STEER_SENSITIVITY,
              }))
            }
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            初期設定に戻す
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold cursor-pointer"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold cursor-pointer"
            >
              保存する
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
