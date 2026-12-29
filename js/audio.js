/**
 * Audio engine for "The Game":
 * - Procedural dark-tabletop Web Audio ambient soundtrack in D minor (default, $0, 0 404s)
 * - 1-line drop-in support for a Lyria MP3 track (set LYRIA_TRACK_URL = 'assets/bgm-lyria.mp3')
 * - Tactile zero-latency Web Audio API sound effects
 * - Persistent localStorage preferences
 */

const STORAGE_KEY = 'the-game-audio-v1';

// Set to 'assets/bgm-lyria.mp3' whenever you drop in a Lyria-generated track.
const LYRIA_TRACK_URL = null;

const DEFAULT_SETTINGS = {
  musicEnabled: true,
  musicVolume: 0.42,
  sfxEnabled: true,
  sfxVolume: 0.78,
};

// D minor atmospheric progression: Dm -> Bbmaj7 -> Gm7 -> A7sus4
const AMBIENT_CHORDS = [
  { root: 73.42, pad: [146.83, 220.0, 261.63, 349.23], motif: [293.66, 349.23, 440.0, 329.63] },
  { root: 58.27, pad: [116.54, 174.61, 220.0, 293.66], motif: [293.66, 261.63, 220.0, 349.23] },
  { root: 98.0,  pad: [146.83, 196.0, 233.08, 293.66], motif: [349.23, 293.66, 233.08, 293.66] },
  { root: 55.0,  pad: [110.0, 164.81, 220.0, 293.66],  motif: [329.63, 293.66, 220.0, 261.63] },
];

function clamp01(val) {
  return Math.min(1, Math.max(0, Number.isFinite(val) ? val : 0));
}

function loadSettings() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : DEFAULT_SETTINGS.musicEnabled,
      musicVolume: typeof parsed.musicVolume === 'number' ? clamp01(parsed.musicVolume) : DEFAULT_SETTINGS.musicVolume,
      sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
      sfxVolume: typeof parsed.sfxVolume === 'number' ? clamp01(parsed.sfxVolume) : DEFAULT_SETTINGS.sfxVolume,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota/storage errors
  }
}

class AudioManager {
  constructor() {
    this.settings = loadSettings();
    this.ctx = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.musicDelay = null;
    this.noiseBuffer = null;
    this.unlocked = false;

    this.duckFactor = 1;
    this.duckTimer = null;

    // Optional Lyria MP3 playback
    this.bgm = null;
    this.fadeRaf = null;
    if (LYRIA_TRACK_URL) {
      this.bgm = new Audio(LYRIA_TRACK_URL);
      this.bgm.loop = true;
      this.bgm.preload = 'auto';
      this.bgm.volume = 0;
    }

    // Procedural ambient scheduler state
    this.ambientTimer = null;
    this.ambientRunning = false;
    this.barIndex = 0;
    this.stepIndex = 0;

    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const snapshot = this.getState();
    for (const fn of this.listeners) fn(snapshot);
  }

  getState() {
    return {
      ...this.settings,
      unlocked: this.unlocked,
      musicSource: LYRIA_TRACK_URL ? 'lyria' : 'ambient',
    };
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      // SFX bus
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.settings.sfxEnabled ? this.settings.sfxVolume : 0;
      this.sfxGain.connect(this.ctx.destination);

      // Ambient music bus with warm lowpass + subtle feedback delay
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.0001;

      const musicFilter = this.ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 780;
      musicFilter.Q.value = 0.55;

      this.musicDelay = this.ctx.createDelay(1.0);
      this.musicDelay.delayTime.value = 0.42;
      const delayFb = this.ctx.createGain();
      delayFb.gain.value = 0.34;
      const delayWet = this.ctx.createGain();
      delayWet.gain.value = 0.24;

      this.musicGain.connect(musicFilter);
      musicFilter.connect(this.ctx.destination);
      musicFilter.connect(this.musicDelay);
      this.musicDelay.connect(delayFb);
      delayFb.connect(this.musicDelay);
      this.musicDelay.connect(delayWet);
      delayWet.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 0.45);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  createNoiseBuffer(ctx, seconds) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  getTargetMusicGain() {
    if (!this.settings.musicEnabled) return 0;
    return clamp01(this.settings.musicVolume * (LYRIA_TRACK_URL ? 0.72 : 0.48) * this.duckFactor);
  }

  applyMusicGain(timeConstant = 0.18) {
    if (this.bgm) {
      this.fadeBgmTo(this.getTargetMusicGain(), Math.round(timeConstant * 2000));
      return;
    }
    if (this.ctx && this.musicGain) {
      const target = Math.max(0.0001, this.getTargetMusicGain());
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, Math.max(0.04, timeConstant));
    }
  }

  fadeBgmTo(target, durationMs = 450) {
    if (!this.bgm) return;
    if (this.fadeRaf) {
      cancelAnimationFrame(this.fadeRaf);
      this.fadeRaf = null;
    }
    const startVol = this.bgm.volume;
    const startTime = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - startTime) / Math.max(1, durationMs));
      const eased = 1 - Math.pow(1 - t, 2);
      this.bgm.volume = clamp01(startVol + (target - startVol) * eased);
      if (t < 1) {
        this.fadeRaf = requestAnimationFrame(tick);
      } else {
        this.fadeRaf = null;
        if (target === 0 && !this.settings.musicEnabled) {
          this.bgm.pause();
        }
      }
    };
    this.fadeRaf = requestAnimationFrame(tick);
  }

  unlock() {
    this.ensureContext();
    this.unlocked = true;
    if (this.settings.musicEnabled) {
      this.startMusic();
    }
    this.notify();
  }

  startMusic() {
    if (!this.settings.musicEnabled) return;
    if (this.bgm) {
      if (this.bgm.paused) {
        this.bgm.volume = 0;
        const p = this.bgm.play();
        if (p && typeof p.then === 'function') {
          p.then(() => this.fadeBgmTo(this.getTargetMusicGain(), 650)).catch(() => {});
        } else {
          this.fadeBgmTo(this.getTargetMusicGain(), 650);
        }
      } else {
        this.fadeBgmTo(this.getTargetMusicGain(), 250);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    this.applyMusicGain(0.32);

    if (this.ambientRunning) return;
    this.ambientRunning = true;
    this.scheduleAmbientStep();
  }

  stopAmbient() {
    this.ambientRunning = false;
    if (this.ambientTimer) {
      clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  scheduleAmbientStep() {
    if (!this.ambientRunning || !this.settings.musicEnabled || !this.ctx || !this.musicGain) {
      this.ambientRunning = false;
      return;
    }

    // 88 BPM: beat = 682ms, 4 beats per bar (~2.73s per chord)
    const BEAT_SEC = 60 / 88;
    const now = this.ctx.currentTime;
    const chord = AMBIENT_CHORDS[this.barIndex % AMBIENT_CHORDS.length];

    // On beat 0 of every bar: warm dark pad chord + soft upright bass anchor
    if (this.stepIndex === 0) {
      this.playAmbientPad(this.ctx, now, BEAT_SEC * 4.4, chord.pad);
      this.playAmbientBass(this.ctx, now, BEAT_SEC * 2.2, chord.root);
    }

    // Beat 2: gentle secondary bass pulse
    if (this.stepIndex === 2) {
      this.playAmbientBass(this.ctx, now, BEAT_SEC * 1.6, chord.root * 1.5);
    }

    // Sparse felt-piano / plucked cello motif note
    const noteProb = this.stepIndex === 0 ? 0.85 : this.stepIndex === 3 ? 0.72 : 0.45;
    if (Math.random() < noteProb) {
      const freq = chord.motif[this.stepIndex % chord.motif.length];
      this.playAmbientPluck(this.ctx, now + 0.02, BEAT_SEC * 1.9, freq);
    }

    // Very soft brushed tabletop pulse on beats 1 and 3
    if (this.stepIndex === 1 || this.stepIndex === 3) {
      this.playAmbientBrush(this.ctx, now, 0.14);
    }

    this.stepIndex += 1;
    if (this.stepIndex >= 4) {
      this.stepIndex = 0;
      this.barIndex = (this.barIndex + 1) % AMBIENT_CHORDS.length;
    }

    this.ambientTimer = window.setTimeout(() => this.scheduleAmbientStep(), BEAT_SEC * 1000);
  }

  playAmbientPad(ctx, startAt, duration, freqs) {
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * (1 + (idx - 1.5) * 0.0022), startAt);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.linearRampToValueAtTime(0.068 / freqs.length * 2.4, startAt + 0.9);
      g.gain.linearRampToValueAtTime(0.048 / freqs.length * 2.4, startAt + duration * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(startAt);
      osc.stop(startAt + duration + 0.05);
    });
  }

  playAmbientBass(ctx, startAt, duration, freq) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startAt);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(0.24, startAt + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.04);
  }

  playAmbientPluck(ctx, startAt, duration, freq) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startAt);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1250, startAt);
    filter.frequency.exponentialRampToValueAtTime(340, startAt + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(0.095, startAt + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.04);
  }

  playAmbientBrush(ctx, startAt, duration) {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, startAt);
    filter.Q.value = 0.85;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(0.026, startAt + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(startAt);
    src.stop(startAt + duration + 0.02);
  }

  duckMusic(factor = 0.3, durationMs = 2200) {
    if (!this.settings.musicEnabled) return;
    if (this.duckTimer) clearTimeout(this.duckTimer);
    this.duckFactor = clamp01(factor);
    this.applyMusicGain(0.1);
    this.duckTimer = setTimeout(() => {
      this.duckFactor = 1;
      this.applyMusicGain(0.45);
      this.duckTimer = null;
    }, durationMs);
  }

  setMusicEnabled(enabled) {
    this.settings.musicEnabled = Boolean(enabled);
    saveSettings(this.settings);
    if (this.settings.musicEnabled) {
      this.ensureContext();
      this.startMusic();
    } else {
      this.stopAmbient();
      this.applyMusicGain(0.12);
    }
    this.notify();
  }

  setMusicVolume(vol) {
    this.settings.musicVolume = clamp01(vol);
    saveSettings(this.settings);
    if (this.settings.musicEnabled) {
      this.applyMusicGain(0.06);
    }
    this.notify();
  }

  setSfxEnabled(enabled) {
    this.settings.sfxEnabled = Boolean(enabled);
    saveSettings(this.settings);
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.settings.sfxEnabled ? this.settings.sfxVolume : 0;
    }
    this.notify();
  }

  setSfxVolume(vol) {
    this.settings.sfxVolume = clamp01(vol);
    saveSettings(this.settings);
    if (this.sfxGain && this.settings.sfxEnabled) {
      this.sfxGain.gain.value = this.settings.sfxVolume;
    }
    this.notify();
  }

  canPlaySfx() {
    if (!this.settings.sfxEnabled || this.settings.sfxVolume <= 0.001) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return null;
    return ctx;
  }

  playNoiseBurst(ctx, startAt, duration, freq, q, gainLevel, type = 'bandpass') {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, startAt);
    filter.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainLevel), startAt + Math.min(0.008, duration * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);

    src.start(startAt);
    src.stop(startAt + duration + 0.02);
  }

  playTone(ctx, startAt, duration, startFreq, endFreq, gainLevel, oscType = 'triangle') {
    const osc = ctx.createOscillator();
    osc.type = oscType;
    osc.frequency.setValueAtTime(startFreq, startAt);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startAt + duration);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainLevel), startAt + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    osc.connect(g);
    g.connect(this.sfxGain);

    osc.start(startAt);
    osc.stop(startAt + duration + 0.02);
  }

  playSelect() {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playNoiseBurst(ctx, t, 0.048, 2200, 1.8, 0.16);
    this.playTone(ctx, t, 0.04, 420, 580, 0.06, 'sine');
  }

  playCardPlace(dir = 'asc', jump = 4) {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playTone(ctx, t, 0.11, 145, 58, 0.28, 'sine');
    this.playNoiseBurst(ctx, t, 0.075, 1650, 1.1, 0.22);
    const base = dir === 'asc' ? 330 : 280;
    const pitchBoost = Math.max(0, 10 - Math.min(10, jump)) * 11;
    this.playTone(ctx, t + 0.01, 0.09, base + pitchBoost, base + pitchBoost * 1.2, 0.055, 'triangle');
  }

  playTightJump(dir = 'asc') {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playCardPlace(dir, 1);
    const notes = dir === 'asc' ? [587.33, 880] : [523.25, 783.99];
    this.playTone(ctx, t + 0.02, 0.28, notes[0], notes[0] * 1.01, 0.12, 'triangle');
    this.playTone(ctx, t + 0.075, 0.36, notes[1], notes[1] * 1.01, 0.1, 'sine');
  }

  playBackwardsTrick(comboCount = 1) {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const semitoneLift = Math.pow(2, (Math.min(4, Math.max(0, comboCount - 1)) * 2) / 12);

    this.playTone(ctx, t, 0.32, 130 * semitoneLift, 44, 0.38, 'sine');
    this.playNoiseBurst(ctx, t, 0.28, 950, 0.7, 0.28, 'bandpass');
    this.playNoiseBurst(ctx, t + 0.03, 0.24, 2800, 1.4, 0.14, 'highpass');

    const chord = [293.66, 369.99, 440, 587.33].map((f) => f * semitoneLift);
    chord.forEach((freq, i) => {
      this.playTone(
        ctx,
        t + 0.03 + i * 0.045,
        0.56 - i * 0.04,
        freq,
        freq * 1.008,
        0.11 - i * 0.01,
        i % 2 === 0 ? 'triangle' : 'sine'
      );
    });
  }

  playInvalid() {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playTone(ctx, t, 0.075, 165, 118, 0.2, 'triangle');
    this.playTone(ctx, t + 0.085, 0.095, 138, 96, 0.18, 'triangle');
  }

  playShuffle() {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 8; i += 1) {
      const offset = i * 0.038 + Math.random() * 0.008;
      this.playNoiseBurst(ctx, t + offset, 0.048, 1500 + i * 180, 1.6, 0.13);
    }
    this.playTone(ctx, t + 0.31, 0.14, 150, 72, 0.18, 'sine');
  }

  playDraw(count = 1) {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const ticks = Math.min(5, Math.max(1, count));
    for (let i = 0; i < ticks; i += 1) {
      this.playNoiseBurst(ctx, t + i * 0.065, 0.055, 2400 + i * 110, 2.0, 0.14);
    }
  }

  playDeckEmpty() {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    this.duckMusic(0.42, 1800);
    const t = ctx.currentTime;
    this.playTone(ctx, t, 1.35, 110, 108, 0.28, 'sine');
    this.playTone(ctx, t, 1.15, 164.81, 162, 0.12, 'triangle');
    this.playTone(ctx, t + 0.02, 0.9, 220, 214, 0.08, 'sine');
    this.playNoiseBurst(ctx, t, 0.35, 700, 0.9, 0.14);
  }

  playHandoff() {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playTone(ctx, t, 0.18, 440, 440, 0.08, 'sine');
    this.playTone(ctx, t + 0.06, 0.22, 587.33, 587.33, 0.07, 'sine');
  }

  playVictory() {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    this.duckMusic(0.25, 3200);
    const t = ctx.currentTime;
    const arpeggio = [293.66, 369.99, 440, 587.33, 739.99, 880];
    arpeggio.forEach((freq, i) => {
      this.playTone(ctx, t + i * 0.09, 0.95, freq, freq * 1.003, 0.13, i < 3 ? 'triangle' : 'sine');
    });
    this.playTone(ctx, t + 0.45, 1.4, 1174.66, 1174.66, 0.08, 'sine');
  }

  playDefeat(isExcellent = false) {
    const ctx = this.canPlaySfx();
    if (!ctx) return;
    this.duckMusic(0.32, 2600);
    const t = ctx.currentTime;
    if (isExcellent) {
      const notes = [293.66, 349.23, 440, 659.25];
      notes.forEach((freq, i) => {
        this.playTone(ctx, t + i * 0.1, 1.1, freq, freq, 0.1, 'triangle');
      });
    } else {
      const notes = [220, 174.61, 146.83];
      notes.forEach((freq, i) => {
        this.playTone(ctx, t + i * 0.14, 1.1, freq, freq * 0.97, 0.16, 'triangle');
      });
    }
  }
}

export const audioManager = new AudioManager();
