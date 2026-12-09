export type BgmMode = 'none' | 'garage' | 'race' | 'race_final';

// Mario-Kart-inspired upbeat circuit melody & bass patterns (MIDI note numbers, 0 = rest)
const RACE_LEAD_NOTES = [
  72, 0, 76, 79, 84, 0, 79, 76,
  74, 0, 77, 81, 83, 0, 79, 0,
  76, 79, 84, 0, 83, 81, 79, 76,
  74, 76, 79, 74, 72, 0, 79, 0,
];
const RACE_BASS_NOTES = [
  48, 60, 48, 60, 48, 60, 48, 60,
  43, 55, 43, 55, 43, 55, 43, 55,
  45, 57, 45, 57, 41, 53, 41, 53,
  43, 55, 43, 55, 48, 55, 48, 55,
];

const GARAGE_CHORD_ROOTS = [60, 65, 67, 64, 62, 67, 60, 67];
const GARAGE_LEAD_NOTES = [
  72, 0, 76, 0, 79, 76, 74, 0,
  77, 0, 81, 0, 79, 77, 76, 0,
  74, 0, 77, 0, 79, 81, 83, 0,
  84, 0, 79, 0, 76, 0, 74, 0,
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private bgmMaster: GainNode | null = null;
  private muted = false;
  private bgmMode: BgmMode = 'none';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private unlockInstalled = false;

  constructor() {
    this.installUnlockHook();
  }

  private installUnlockHook() {
    if (this.unlockInstalled || typeof window === 'undefined') return;
    this.unlockInstalled = true;
    const unlock = () => {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().then(() => {
          if (this.bgmMode !== 'none' && this.bgmTimer === null) {
            this.startBgmLoop();
          }
        }).catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.bgmMaster && this.ctx) {
      this.bgmMaster.gain.setTargetAtTime(muted ? 0 : 0.16, this.ctx.currentTime, 0.03);
    }
    if (muted) {
      this.stopBgmLoop();
    } else if (this.bgmMode !== 'none') {
      this.startBgmLoop();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setBgmMode(mode: BgmMode) {
    if (this.bgmMode === mode) return;
    this.bgmMode = mode;
    this.bgmStep = 0;
    this.stopBgmLoop();
    if (mode !== 'none' && !this.muted) {
      this.startBgmLoop();
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.bgmMaster = this.ctx.createGain();
      this.bgmMaster.gain.value = 0.16;
      this.bgmMaster.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private stopBgmLoop() {
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private startBgmLoop() {
    this.stopBgmLoop();
    if (this.muted || this.bgmMode === 'none' || typeof window === 'undefined') return;
    const stepMs =
      this.bgmMode === 'garage' ? 145 : this.bgmMode === 'race_final' ? 105 : 122;

    this.bgmTimer = window.setInterval(() => {
      if (this.muted || this.bgmMode === 'none') return;
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running' || !this.bgmMaster) return;

      const step = this.bgmStep;
      this.bgmStep = (this.bgmStep + 1) % 32;
      const now = ctx.currentTime;

      if (this.bgmMode === 'garage') {
        const leadMidi = GARAGE_LEAD_NOTES[step];
        if (leadMidi > 0) {
          this.bgmNote(ctx, this.bgmMaster, midiToFreq(leadMidi), 0.16, 'triangle', 0.22, now);
        }
        if (step % 4 === 0) {
          const root = GARAGE_CHORD_ROOTS[Math.floor(step / 4) % GARAGE_CHORD_ROOTS.length];
          this.bgmNote(ctx, this.bgmMaster, midiToFreq(root - 12), 0.24, 'sine', 0.28, now);
          this.bgmNote(ctx, this.bgmMaster, midiToFreq(root + 4), 0.18, 'sine', 0.11, now);
          this.bgmNote(ctx, this.bgmMaster, midiToFreq(root + 7), 0.18, 'sine', 0.1, now);
        }
        if (step % 2 === 1) {
          this.bgmPerc(ctx, this.bgmMaster, 2400, 0.025, 0.04, now);
        }
        return;
      }

      // Race / Final Lap upbeat Mario-Kart style circuit loop
      const transpose = this.bgmMode === 'race_final' ? 2 : 0;
      const leadMidi = RACE_LEAD_NOTES[step];
      const bassMidi = RACE_BASS_NOTES[step];

      if (leadMidi > 0) {
        const f = midiToFreq(leadMidi + transpose);
        this.bgmNote(ctx, this.bgmMaster, f, 0.115, 'sawtooth', 0.16, now);
        this.bgmNote(ctx, this.bgmMaster, f * 0.5, 0.11, 'triangle', 0.11, now);
      }
      if (bassMidi > 0) {
        const fb = midiToFreq(bassMidi + transpose);
        this.bgmNote(ctx, this.bgmMaster, fb, 0.11, 'triangle', 0.25, now);
      }
      // Kick on 0, 4, 8... and hi-hat/snare pulse on off-beats
      if (step % 4 === 0) {
        this.bgmKick(ctx, this.bgmMaster, now);
      } else if (step % 4 === 2) {
        this.bgmPerc(ctx, this.bgmMaster, 1100, 0.05, 0.08, now);
      } else {
        this.bgmPerc(ctx, this.bgmMaster, 3200, 0.022, 0.035, now);
      }
    }, stepMs);
  }

  private bgmNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    startTime: number
  ) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(peak, startTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private bgmKick(ctx: AudioContext, dest: AudioNode, startTime: number) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.09);
    g.gain.setValueAtTime(0.28, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.11);
  }

  private bgmPerc(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    peak: number,
    startTime: number
  ) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, startTime + dur);
    g.gain.setValueAtTime(peak, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14,
    delaySec = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.tone(520, 680, 0.07, 'sine', 0.08);
  }

  /**
   * Mario-Kart-style 3-2-1-GO! starting light chimes + celebratory launch fanfare.
   * Accepts either `stage` (3, 2, 1, 0) or legacy boolean (`false` = countdown, `true` = GO).
   */
  playCountdownBeep(stageOrGo: number | boolean) {
    const isGo = stageOrGo === true || stageOrGo === 0;
    if (isGo) {
      // Bright GO! horn + octave harmonic chord + turbo rev
      this.tone(880, 880, 0.42, 'sawtooth', 0.14, 0);
      this.tone(1108.7, 1108.7, 0.42, 'triangle', 0.15, 0.02);
      this.tone(1318.5, 1318.5, 0.48, 'triangle', 0.16, 0.04);
      this.tone(180, 520, 0.35, 'sawtooth', 0.08, 0.03);
      return;
    }
    // Distinct 3-2-1 light horn chime (pitched up slightly on 1!)
    const base = stageOrGo === 1 ? 523.25 : 440;
    this.tone(base, base, 0.22, 'triangle', 0.18, 0);
    this.tone(base * 2, base * 2, 0.18, 'sine', 0.08, 0);
  }

  playJump() {
    const pitch = 260 * (0.94 + Math.random() * 0.12);
    this.tone(pitch, pitch * 2.1, 0.16, 'sine', 0.12);
  }

  playLand() {
    this.tone(130, 58, 0.09, 'triangle', 0.11);
  }

  playBoost() {
    this.tone(240, 740, 0.32, 'sawtooth', 0.1);
  }

  playSlipstreamBoost() {
    this.tone(360, 1080, 0.38, 'sawtooth', 0.11, 0);
    this.tone(720, 1320, 0.26, 'triangle', 0.1, 0.06);
  }

  playItemPickup() {
    this.tone(587, 880, 0.12, 'triangle', 0.12, 0);
    this.tone(880, 1175, 0.14, 'triangle', 0.12, 0.07);
  }

  playItemThrow() {
    this.tone(420, 220, 0.14, 'square', 0.08);
  }

  playSpin() {
    this.tone(620, 140, 0.35, 'sawtooth', 0.11);
  }

  playSlow() {
    this.tone(190, 75, 0.25, 'square', 0.09);
  }

  playBump() {
    this.tone(110, 52, 0.08, 'triangle', 0.12);
  }

  playLap() {
    this.tone(523, 659, 0.14, 'triangle', 0.14, 0);
    this.tone(659, 1046, 0.22, 'triangle', 0.14, 0.11);
  }

  playFinish() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, idx) => {
      this.tone(f, f * 1.02, 0.24, 'triangle', 0.15, idx * 0.1);
    });
  }

  playPitFall() {
    this.tone(480, 110, 0.32, 'sawtooth', 0.12, 0);
    this.tone(260, 520, 0.18, 'sine', 0.1, 0.16);
  }

  playShieldActivate() {
    this.tone(440, 660, 0.18, 'triangle', 0.12);
  }

  playShieldBreak() {
    this.tone(360, 120, 0.2, 'square', 0.1);
  }

  playStarActivate() {
    const notes = [587, 740, 880, 1175];
    notes.forEach((f, idx) => {
      this.tone(f, f * 1.04, 0.14, 'triangle', 0.13, idx * 0.065);
    });
  }
}

export const soundEngine = new SoundEngine();
