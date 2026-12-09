class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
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
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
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

  playCountdownBeep(go: boolean) {
    if (go) {
      this.tone(880, 1175, 0.35, 'triangle', 0.18);
    } else {
      this.tone(440, 440, 0.16, 'sine', 0.14);
    }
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

  playItemPickup() {
    this.tone(587, 880, 0.12, 'triangle', 0.12);
    setTimeout(() => this.tone(880, 1175, 0.14, 'triangle', 0.12), 70);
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
    this.tone(523, 659, 0.14, 'triangle', 0.14);
    setTimeout(() => this.tone(659, 1046, 0.22, 'triangle', 0.14), 110);
  }

  playFinish() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, idx) => {
      setTimeout(() => this.tone(f, f * 1.02, 0.24, 'triangle', 0.15), idx * 100);
    });
  }

  playPitFall() {
    this.tone(480, 110, 0.32, 'sawtooth', 0.12);
    setTimeout(() => this.tone(260, 520, 0.18, 'sine', 0.1), 160);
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
      setTimeout(() => this.tone(f, f * 1.04, 0.14, 'triangle', 0.13), idx * 65);
    });
  }
}

export const soundEngine = new SoundEngine();
