import type { CourseId } from './types';

export type BgmMode = 'none' | 'title' | 'garage' | 'race' | 'race_final' | 'results';

type TrackStyle = 'brass_pop' | 'electro_jazz' | 'tropical' | 'euro_brass' | 'big_band' | 'rock_fusion' | 'epic_gp' | 'lounge';

interface TrackSpec {
  bpm: number;
  rootMidi: number; // MIDI root note (e.g. 60 = C4)
  scale: number[];  // semitone offsets within octave (7-note scale)
  style: TrackStyle;
  // 16 chord bars (1 chord per 8 16th-note steps = 128 steps total -> A, A', B, C sections)
  chords: number[]; // scale degree offsets or MIDI roots relative to rootMidi
  leadA: number[];  // 32 steps (degrees in scale, -99 = rest)
  leadB: number[];  // 32 steps
  leadC: number[];  // 32 steps
  leadD: number[];  // 32 steps
  bassPattern: number[]; // 16 steps (0 = root, 7 = fifth, 12 = octave, -1 = rest)
}

function degToMidi(root: number, scale: number[], degree: number): number {
  const len = scale.length;
  const oct = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return root + oct * 12 + scale[idx];
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const LYDIAN_POP = [0, 2, 4, 6, 7, 9, 11];

const R = -99; // Rest

// 128-step multi-section tracks (A -> B -> C -> D turnaround) inspired by modern Mario Kart fusion!
const TRACK_LIBRARY: Record<string, TrackSpec> = {
  title: {
    bpm: 142,
    rootMidi: 65, // F major / Fmaj7-G6-Em7-Am7 feel
    scale: MAJOR_SCALE,
    style: 'epic_gp',
    chords: [0, 2, -2, 4, -4, 2, 0, 2, 5, 7, 4, 9, 2, 5, 7, 7],
    leadA: [
      4, R, 7, 9, 11, R, 9, 7,  6, R, 7, 9, 7, R, 4, R,
      2, 4, 7, R, 9, 7, 6, 4,   7, R, 9, 11, 14, R, R, R,
    ],
    leadB: [
      11, R, 11, 9, 7, R, 6, 7,  9, R, 7, 6, 4, R, 2, R,
      4, 6, 7, R, 9, 11, 9, 7,   11, R, 12, 11, 9, R, 7, R,
    ],
    leadC: [
      12, R, 14, 12, 11, R, 9, 7, 9, R, 11, 9, 7, R, 4, R,
      5, 7, 9, R, 11, 9, 7, 6,    7, 9, 11, 12, 14, R, R, R,
    ],
    leadD: [
      14, 12, 11, 9, 7, R, 9, 11, 12, R, 11, 9, 7, R, 6, R,
      4, 6, 7, 9, 11, R, 9, 7,    7, R, 9, 11, 14, R, 11, R,
    ],
    bassPattern: [0, 12, 0, 12, 0, 7, 12, 7, 0, 12, 0, 12, 7, 12, 10, 7],
  },
  garage: {
    bpm: 126,
    rootMidi: 60, // C Jazz-Funk Lounge
    scale: MIXOLYDIAN,
    style: 'lounge',
    chords: [0, 5, 2, 7, 5, 7, 0, 4, 2, 7, 4, 9, 5, 7, 0, 7],
    leadA: [
      4, R, 6, 7, R, 9, 7, R,   4, R, 2, 4, R, 7, R, R,
      5, R, 7, 9, R, 11, 9, R,  7, R, 6, 4, 2, R, R, R,
    ],
    leadB: [
      7, 9, 11, R, 9, 7, 6, R,  4, 6, 7, R, 6, 4, 2, R,
      5, R, 7, R, 9, R, 11, 9,  7, R, 9, 7, 4, R, R, R,
    ],
    leadC: [
      9, R, 11, 12, R, 11, 9, 7, 6, R, 7, 9, R, 7, 4, R,
      2, 4, 5, 7, R, 9, 7, 5,    4, R, 2, R, 0, R, 4, R,
    ],
    leadD: [
      7, R, 9, R, 11, 9, 7, 6,  4, R, 6, 7, 9, R, 7, R,
      5, 7, 9, 11, 12, R, 11, 9, 7, R, 4, R, 7, R, R, R,
    ],
    bassPattern: [0, -1, 12, 0, -1, 7, 10, 12, 0, -1, 7, 12, -1, 10, 7, 5],
  },
  results: {
    bpm: 138,
    rootMidi: 62, // D Bright Celebration
    scale: MAJOR_SCALE,
    style: 'brass_pop',
    chords: [0, 7, 9, 5, 0, 7, 5, 7, 4, 9, 2, 7, 5, 7, 0, 7],
    leadA: [
      7, R, 9, 11, 14, R, 11, 9,  11, R, 9, 7, 9, R, 7, R,
      5, 7, 9, R, 11, 9, 7, 5,    7, R, 9, 11, 14, R, R, R,
    ],
    leadB: [
      14, R, 14, 12, 11, R, 9, 7, 9, R, 11, 9, 7, R, 4, R,
      5, 7, 9, 11, 12, R, 11, 9,  11, R, 12, 14, 14, R, R, R,
    ],
    leadC: [
      11, 12, 14, R, 12, 11, 9, R, 7, 9, 11, R, 9, 7, 5, R,
      4, 5, 7, 9, 11, R, 9, 7,     9, R, 11, R, 14, R, R, R,
    ],
    leadD: [
      14, R, 12, 11, 9, R, 7, 9,  11, R, 9, 7, 4, R, 2, R,
      5, 7, 9, 11, 14, R, 12, 11, 14, R, R, R, 14, R, R, R,
    ],
    bassPattern: [0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 7, 12, 5, 7, 10, 12],
  },
  // Course 1: 芝柏グランド外周GP — Sunny Stadium Brass Fusion
  outer: {
    bpm: 146,
    rootMidi: 60,
    scale: MAJOR_SCALE,
    style: 'brass_pop',
    chords: [5, 7, 4, 9, 2, 7, 0, 7, 5, 7, 4, 9, 5, 7, 9, 7],
    leadA: [
      7, R, 9, 11, 14, R, 11, 9,  7, R, 9, 11, 9, R, 7, R,
      4, 7, 9, R, 11, 9, 7, 4,    7, R, 9, 11, 12, R, 11, R,
    ],
    leadB: [
      14, R, 12, 11, 9, R, 11, 12, 14, R, 11, 9, 7, R, 4, R,
      5, 7, 9, 11, 12, R, 11, 9,   7, 9, 11, 12, 14, R, R, R,
    ],
    leadC: [
      11, R, 11, 12, 14, R, 9, R,  12, R, 11, 9, 7, R, 6, R,
      5, R, 7, 9, 11, R, 9, 7,     9, R, 11, 12, 14, R, 11, R,
    ],
    leadD: [
      14, 12, 11, 9, 7, R, 9, 11,  12, 11, 9, 7, 4, R, 7, R,
      2, 4, 5, 7, 9, R, 11, 12,    14, R, 11, R, 9, R, 7, R,
    ],
    bassPattern: [0, 12, 0, 12, 7, 12, 0, 12, 0, 12, 7, 12, 10, 12, 7, 5],
  },
  // Course 2: 校舎回廊・大体育館突破 — Electro Jazz Corridor
  inner: {
    bpm: 150,
    rootMidi: 57, // A Dorian electro-jazz
    scale: DORIAN,
    style: 'electro_jazz',
    chords: [0, 5, 7, 0, 2, 5, 7, 10, 0, 5, 4, 7, 5, 7, 10, 7],
    leadA: [
      7, 10, 11, R, 14, R, 11, 10, 7, R, 5, 7, 10, R, 7, R,
      4, 7, 10, R, 11, 10, 7, 5,   7, R, 10, 11, 14, R, R, R,
    ],
    leadB: [
      14, R, 14, 12, 11, 10, 7, R, 10, 11, 12, R, 11, 10, 7, R,
      5, 7, 10, 11, 14, R, 12, 11, 10, R, 7, R, 5, R, 7, R,
    ],
    leadC: [
      10, R, 11, 14, R, 12, 11, 10, 7, R, 10, 11, 7, R, 4, R,
      5, 7, 10, R, 12, 11, 10, 7,   11, R, 14, R, 15, R, 14, R,
    ],
    leadD: [
      14, 12, 11, 10, 7, R, 10, 11, 14, R, 12, 10, 7, R, 5, R,
      4, 5, 7, 10, 11, 12, 14, R,   11, R, 10, R, 7, R, R, R,
    ],
    bassPattern: [0, 0, 12, 0, 7, 12, 0, 10, 0, 0, 12, 0, 7, 10, 12, 7],
  },
  // Course 3: 第1・第3グラウンド縦断 — Tropical Island Fusion
  cross: {
    bpm: 144,
    rootMidi: 67, // G Major bright syncopation
    scale: LYDIAN_POP,
    style: 'tropical',
    chords: [0, 5, 7, 5, 0, 4, 5, 7, 2, 5, 7, 9, 5, 7, 0, 7],
    leadA: [
      4, 7, 9, R, 11, R, 9, 7,    4, R, 7, 9, 7, R, 4, R,
      5, 7, 11, R, 12, R, 11, 9,  7, R, 9, 11, 14, R, R, R,
    ],
    leadB: [
      14, R, 11, 9, 7, 9, 11, R,  12, R, 9, 7, 5, 7, 9, R,
      4, 7, 9, 11, 12, R, 11, 9,  7, R, 4, R, 7, R, 9, R,
    ],
    leadC: [
      9, 11, 12, R, 14, R, 12, 11, 9, R, 7, 9, 11, R, 7, R,
      5, 7, 9, R, 11, 9, 7, 5,     7, 9, 11, 12, 14, R, R, R,
    ],
    leadD: [
      11, 9, 7, 4, 7, R, 9, 11,   12, 11, 9, 7, 5, R, 7, R,
      4, 7, 9, 11, 14, R, 11, 9,  7, R, 9, R, 11, R, R, R,
    ],
    bassPattern: [0, -1, 7, 12, 0, 7, 12, 7, 0, -1, 7, 12, 5, 7, 10, 12],
  },
  // Senshu Course 1: 専松オーバルGP — High-Speed Euro Brass Drift
  senshu_oval: {
    bpm: 154,
    rootMidi: 62, // D high energy
    scale: MIXOLYDIAN,
    style: 'euro_brass',
    chords: [0, 10, 5, 7, 0, 10, 5, 7, 5, 7, 9, 10, 5, 7, 0, 7],
    leadA: [
      7, 7, 9, 10, 11, R, 14, R,  12, 11, 10, 9, 7, R, 10, R,
      5, 7, 9, 10, 11, R, 12, R,  14, R, 12, 11, 10, R, 7, R,
    ],
    leadB: [
      14, R, 14, 15, 14, 12, 11, R, 12, R, 12, 14, 12, 11, 10, R,
      7, 9, 10, 11, 12, R, 14, R,   11, R, 10, R, 7, R, R, R,
    ],
    leadC: [
      10, R, 11, 14, R, 11, 10, 7,  9, R, 10, 12, R, 10, 9, 7,
      5, 7, 9, 10, 11, 12, 14, R,   15, R, 14, 12, 11, R, 14, R,
    ],
    leadD: [
      14, 12, 11, 10, 7, 9, 10, 11, 14, R, 12, 10, 7, R, 10, R,
      5, 7, 10, 11, 14, R, 12, 11,  14, R, 11, R, 7, R, R, R,
    ],
    bassPattern: [0, 12, 0, 12, 0, 12, 0, 12, 0, 12, 7, 12, 0, 12, 10, 12],
  },
  // Senshu Course 2: 専松校舎＆9号館スプリント — Campus Big-Band Jazz Fusion
  senshu_campus: {
    bpm: 146,
    rootMidi: 58, // Bb Jazz Big-Band
    scale: MAJOR_SCALE,
    style: 'big_band',
    chords: [2, 7, 0, 9, 2, 7, 0, 7, 5, 7, 4, 9, 2, 5, 7, 7],
    leadA: [
      4, 6, 7, 9, 11, R, 9, 7,    6, R, 7, 9, 4, R, 2, R,
      5, 7, 9, 11, 12, R, 11, 9,  7, R, 6, 4, 7, R, R, R,
    ],
    leadB: [
      11, R, 9, 7, 6, 7, 9, R,    11, R, 12, 11, 9, R, 7, R,
      4, 6, 7, 9, 11, 12, 14, R,  12, R, 11, 9, 7, R, 9, R,
    ],
    leadC: [
      12, R, 14, 12, 11, 9, 7, R, 9, 11, 12, 11, 9, 7, 6, R,
      5, 7, 9, 11, 12, R, 11, 9,  7, 9, 11, 12, 14, R, R, R,
    ],
    leadD: [
      14, 12, 11, 9, 7, 6, 4, 7,  9, R, 11, 9, 7, R, 4, R,
      2, 4, 6, 7, 9, 11, 12, 14,  11, R, 9, R, 7, R, R, R,
    ],
    bassPattern: [0, 4, 7, 12, 0, 7, 10, 12, 0, 4, 7, 11, 12, 10, 7, 5],
  },
  // Senshu Course 3: 専松フルフィールド縦断 — Upbeat Rock-Fusion Circuit
  senshu_cross: {
    bpm: 152,
    rootMidi: 64, // E Rock-Fusion
    scale: DORIAN,
    style: 'rock_fusion',
    chords: [0, 5, 7, 10, 0, 5, 10, 7, 4, 5, 7, 10, 5, 7, 10, 11],
    leadA: [
      0, 7, 10, 7, 11, R, 14, R,  12, 10, 7, R, 5, 7, 10, R,
      0, 7, 10, 11, 14, R, 12, 10, 11, R, 10, 7, 5, R, 7, R,
    ],
    leadB: [
      14, R, 12, 10, 11, R, 10, 7, 5, 7, 10, R, 7, 5, 4, R,
      0, 4, 7, 10, 11, 12, 14, R,  15, R, 14, 12, 10, R, 7, R,
    ],
    leadC: [
      10, 11, 14, R, 14, 12, 11, 10, 7, R, 10, 11, 12, R, 10, R,
      5, 7, 10, 11, 14, R, 12, 11,   14, R, 15, 14, 12, R, 10, R,
    ],
    leadD: [
      14, R, 14, 12, 10, 7, 5, 7,  10, 11, 14, R, 12, 10, 7, R,
      5, 7, 10, 11, 12, 14, 15, R, 14, R, 10, R, 7, R, R, R,
    ],
    bassPattern: [0, 0, 12, 0, 7, 0, 12, 0, 0, 0, 12, 7, 10, 12, 7, 5],
  },
  // Grand Ultra Course: 専松＆芝柏超レース — Epic Cross-Campus GP Finale
  ultra_grand: {
    bpm: 154,
    rootMidi: 63, // Eb Heroic Anthem
    scale: MAJOR_SCALE,
    style: 'epic_gp',
    chords: [0, 5, 7, 9, 5, 7, 0, 7, 9, 5, 7, 0, 2, 5, 7, 11],
    leadA: [
      4, R, 7, 9, 11, R, 14, R,   12, 11, 9, 7, 9, R, 7, R,
      5, 7, 9, 11, 12, R, 14, R,  11, R, 9, 7, 7, R, R, R,
    ],
    leadB: [
      14, R, 14, 16, 14, 12, 11, R, 12, R, 11, 9, 7, R, 9, R,
      5, 7, 9, 11, 12, 14, 16, R,   14, R, 12, 11, 14, R, R, R,
    ],
    leadC: [
      11, 12, 14, R, 16, R, 14, 12, 11, R, 9, 11, 12, R, 9, R,
      7, 9, 11, 12, 14, R, 12, 11,  9, 11, 12, 14, 16, R, R, R,
    ],
    leadD: [
      16, 14, 12, 11, 9, R, 11, 12, 14, R, 12, 11, 9, R, 7, R,
      5, 7, 9, 11, 12, 14, 16, R,   14, R, 12, R, 14, R, R, R,
    ],
    bassPattern: [0, 12, 7, 12, 0, 12, 7, 12, 0, 12, 5, 7, 9, 11, 12, 7],
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private bgmMaster: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private bgmMode: BgmMode = 'none';
  private bgmCourseId: CourseId = 'outer';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private nextStepTime = 0;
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
      } else if (ctx && this.bgmMode !== 'none' && this.bgmTimer === null) {
        this.startBgmLoop();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.bgmMaster && this.ctx) {
      this.bgmMaster.gain.setTargetAtTime(muted ? 0 : 0.19, this.ctx.currentTime, 0.03);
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

  setBgmCourse(courseId: CourseId) {
    if (this.bgmCourseId === courseId) return;
    this.bgmCourseId = courseId;
    if (this.bgmMode === 'race' || this.bgmMode === 'race_final') {
      this.bgmStep = 0;
      if (!this.muted) {
        this.startBgmLoop();
      }
    }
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
      this.bgmMaster.gain.value = 0.19;
      this.bgmMaster.connect(this.ctx.destination);

      // Shared white-noise buffer for crisp Mario-Kart-style snare/hi-hat/crash drums
      const len = Math.floor(this.ctx.sampleRate * 0.35);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getActiveTrackSpec(): TrackSpec {
    if (this.bgmMode === 'title') return TRACK_LIBRARY.title;
    if (this.bgmMode === 'garage') return TRACK_LIBRARY.garage;
    if (this.bgmMode === 'results') return TRACK_LIBRARY.results;
    return TRACK_LIBRARY[this.bgmCourseId] ?? TRACK_LIBRARY.outer;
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
    const ctx = this.ensureContext();
    this.nextStepTime = ctx ? ctx.currentTime + 0.04 : 0;

    // Lookahead scheduler runs every 35ms, scheduling audio tightly onto the Web Audio clock
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || this.bgmMode === 'none') return;
      const audioCtx = this.ensureContext();
      if (!audioCtx || audioCtx.state !== 'running' || !this.bgmMaster) return;

      if (this.nextStepTime < audioCtx.currentTime - 0.15) {
        this.nextStepTime = audioCtx.currentTime + 0.02;
      }

      const spec = this.getActiveTrackSpec();
      const speedMult = this.bgmMode === 'race_final' ? 1.12 : 1.0;
      const stepSec = 60 / (spec.bpm * speedMult) / 4; // 16th note duration

      while (this.nextStepTime < audioCtx.currentTime + 0.1) {
        this.scheduleStep(audioCtx, this.bgmMaster, spec, this.bgmStep, this.nextStepTime, stepSec);
        this.nextStepTime += stepSec;
        this.bgmStep = (this.bgmStep + 1) % 128;
      }
    }, 35);
  }

  private scheduleStep(
    ctx: AudioContext,
    dest: AudioNode,
    spec: TrackSpec,
    step: number,
    when: number,
    stepSec: number
  ) {
    const transpose = this.bgmMode === 'race_final' ? 2 : 0;
    const barIdx = Math.floor(step / 8) % spec.chords.length;
    const section = Math.floor(step / 32) % 4;
    const localStep = step % 32;
    const subStep = step % 16;

    const leadSeq =
      section === 0
        ? spec.leadA
        : section === 1
          ? spec.leadB
          : section === 2
            ? spec.leadC
            : spec.leadD;

    const leadDeg = leadSeq[localStep];
    const chordDeg = spec.chords[barIdx];
    const chordRootMidi = degToMidi(spec.rootMidi + transpose, spec.scale, chordDeg);

    // 1. Expressive Dual-Oscillator Filtered Lead (Mario Kart Fusion Brass / Sax / Synth)
    if (leadDeg !== R) {
      const midi = degToMidi(spec.rootMidi + transpose, spec.scale, leadDeg);
      const freq = midiToFreq(midi);
      // Look ahead for sustained tie feel if next note is a rest
      const nextIsRest = leadSeq[(localStep + 1) % 32] === R;
      const dur = stepSec * (nextIsRest ? 1.9 : 1.05);

      if (spec.style === 'lounge') {
        this.synthBrass(ctx, dest, freq, dur, 'triangle', 0.17, when, 2400);
        this.synthNote(ctx, dest, freq * 2, dur * 0.65, 'sine', 0.04, when);
      } else if (spec.style === 'tropical') {
        this.synthBrass(ctx, dest, freq, dur * 0.9, 'triangle', 0.19, when, 3200);
        this.synthNote(ctx, dest, freq * 1.5, dur * 0.4, 'sine', 0.05, when);
      } else if (spec.style === 'electro_jazz' || spec.style === 'rock_fusion') {
        this.synthBrass(ctx, dest, freq, dur, 'sawtooth', 0.13, when, 3400, 1.006);
        this.synthNote(ctx, dest, freq * 0.5, dur * 0.9, 'triangle', 0.08, when);
      } else {
        // Modern Mario Kart bright horn/sax fusion lead (detuned dual sawtooth through warm lowpass filter)
        this.synthBrass(ctx, dest, freq, dur, 'sawtooth', 0.13, when, 3100, 1.005);
        this.synthNote(ctx, dest, freq, dur * 0.85, 'triangle', 0.08, when);
      }
    }

    // 2. Chord Stabs & 16th-note Sparkling Arpeggios (Section C & D add high energy variation)
    const chordHit =
      step % 8 === 0 ||
      (step % 16 === 6 && spec.style !== 'lounge') ||
      (step % 16 === 14 && section >= 1);
    if (chordHit) {
      const third = degToMidi(spec.rootMidi + transpose, spec.scale, chordDeg + 2);
      const fifth = degToMidi(spec.rootMidi + transpose, spec.scale, chordDeg + 4);
      const seventh = degToMidi(spec.rootMidi + transpose, spec.scale, chordDeg + 6);
      const stabDur = step % 8 === 0 ? stepSec * 2.2 : stepSec * 1.1;
      const stabType: OscillatorType = spec.style === 'lounge' ? 'sine' : 'triangle';
      this.synthNote(ctx, dest, midiToFreq(third), stabDur, stabType, 0.065, when);
      this.synthNote(ctx, dest, midiToFreq(fifth), stabDur, stabType, 0.06, when);
      this.synthNote(ctx, dest, midiToFreq(seventh), stabDur, 'sine', 0.05, when);
    }

    // Sparkling fusion arpeggio in energetic sections (B/C/D)
    if (this.bgmMode !== 'garage' && section >= 1 && step % 2 === 0) {
      const arpOffsets = [0, 2, 4, 6];
      const arpDeg = chordDeg + arpOffsets[(step >> 1) % arpOffsets.length] + 7;
      const arpFreq = midiToFreq(degToMidi(spec.rootMidi + transpose, spec.scale, arpDeg));
      this.synthNote(ctx, dest, arpFreq, stepSec * 0.85, 'sine', 0.042, when);
    }

    // 3. Driving Slap / Octave Bassline
    const bassStepOffset = spec.bassPattern[subStep];
    if (bassStepOffset >= 0) {
      const bassFreq = midiToFreq(chordRootMidi - 12 + bassStepOffset);
      this.synthNote(ctx, dest, bassFreq, stepSec * 0.92, 'triangle', 0.24, when);
      if (bassStepOffset === 0 || bassStepOffset === 12) {
        this.synthNote(ctx, dest, bassFreq * 0.5, stepSec * 0.75, 'sine', 0.14, when);
      }
    }

    // 4. Tight Racing Drum Kit + Bar-End Fills
    const isBarEndFill = step % 32 >= 28;
    if (isBarEndFill && this.bgmMode !== 'garage') {
      // Energetic tom/snare turnaround fill every 2 bars!
      if (step % 2 === 0) {
        this.bgmKick(ctx, dest, when, 175 - (step % 4) * 22);
      } else {
        this.bgmSnare(ctx, dest, when, 0.09);
      }
    } else {
      if (step % 4 === 0) {
        this.bgmKick(ctx, dest, when, 145);
      }
      if (step % 8 === 4 && this.bgmMode !== 'garage') {
        this.bgmSnare(ctx, dest, when, 0.11);
      } else if (step % 4 === 2) {
        this.bgmHat(ctx, dest, when, this.bgmMode === 'garage' ? 0.035 : 0.06, 0.04);
      } else if (step % 2 === 1) {
        this.bgmHat(ctx, dest, when, 0.025, 0.025);
      }
    }

    // Crash cymbal accent at section transitions (step 0, 32, 64, 96)
    if (step % 32 === 0 && this.bgmMode !== 'garage') {
      this.bgmHat(ctx, dest, when, 0.09, 0.28);
    }
  }

  private synthNote(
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
    g.gain.linearRampToValueAtTime(peak, startTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + Math.max(0.03, dur));
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private synthBrass(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    startTime: number,
    cutoffHz: number,
    detuneRatio = 1.004
  ) {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    oscA.type = type;
    oscB.type = type;
    oscA.frequency.setValueAtTime(freq, startTime);
    oscB.frequency.setValueAtTime(freq * detuneRatio, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(400, cutoffHz * 0.35), startTime);
    filter.frequency.exponentialRampToValueAtTime(cutoffHz, startTime + 0.025);
    filter.frequency.exponentialRampToValueAtTime(Math.max(600, cutoffHz * 0.55), startTime + dur);

    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(peak, startTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + Math.max(0.04, dur));

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(g);
    g.connect(dest);

    oscA.start(startTime);
    oscB.start(startTime);
    oscA.stop(startTime + dur + 0.02);
    oscB.stop(startTime + dur + 0.02);
  }

  private bgmKick(ctx: AudioContext, dest: AudioNode, startTime: number, pitchHz = 145) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitchHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.085);
    g.gain.setValueAtTime(0.3, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.095);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.11);
  }

  private bgmSnare(ctx: AudioContext, dest: AudioNode, startTime: number, peak: number) {
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1900, startTime);
      filter.Q.setValueAtTime(0.9, startTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(peak, startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.09);
      src.connect(filter);
      filter.connect(g);
      g.connect(dest);
      src.start(startTime);
      src.stop(startTime + 0.1);
    }
    this.synthNote(ctx, dest, 185, 0.055, 'triangle', peak * 0.85, startTime);
  }

  private bgmHat(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    peak: number,
    dur: number
  ) {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(5800, startTime);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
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
   */
  playCountdownBeep(stageOrGo: number | boolean) {
    const isGo = stageOrGo === true || stageOrGo === 0;
    if (isGo) {
      this.tone(880, 880, 0.42, 'sawtooth', 0.14, 0);
      this.tone(1108.7, 1108.7, 0.42, 'triangle', 0.15, 0.02);
      this.tone(1318.5, 1318.5, 0.48, 'triangle', 0.16, 0.04);
      this.tone(180, 520, 0.35, 'sawtooth', 0.08, 0.03);
      return;
    }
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
