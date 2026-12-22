import { ZZFX, zzfx } from 'zzfx';

const MUTE_KEY = 'five59_muted';

class SoundSystem {
  private muted = false;
  private unlocked = false;
  private pickupCombo = 0;
  private lastPickupTime = 0;
  private musicTimer: number | null = null;
  private musicRunning = false;
  private musicStep = 0;
  private urgency = 0; // 0 -> 1 as clock nears 5:59
  private bossMode = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    ZZFX.volume = this.muted ? 0 : 0.28;
  }

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      if (ZZFX.audioContext.state === 'suspended') {
        void ZZFX.audioContext.resume();
      }
    } catch {
      // Ignore audio context errors in restricted environments
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    ZZFX.volume = this.muted ? 0 : 0.28;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
    return this.muted;
  }

  private playSafe(params: (number | undefined)[]): void {
    if (this.muted) return;
    this.unlock();
    try {
      if (ZZFX.audioContext.state === 'running') {
        zzfx(...params);
      }
    } catch {
      // Ignore transient Web Audio errors
    }
  }

  playShot(): void {
    this.playSafe([0.35, 0.08, 420, 0.005, 0.02, 0.06, 1, 1.4, -4, 0, 0, 0, 0, 0.1]);
  }

  playDroneShot(): void {
    this.playSafe([0.22, 0.06, 680, 0.004, 0.015, 0.05, 2, 1.1, -6]);
  }

  playPickup(): void {
    const now = performance.now();
    if (now - this.lastPickupTime < 550) {
      this.pickupCombo = Math.min(this.pickupCombo + 1, 14);
    } else {
      this.pickupCombo = 0;
    }
    this.lastPickupTime = now;
    const freq = 440 * Math.pow(2, this.pickupCombo / 12);
    this.playSafe([0.45, 0.02, freq, 0.005, 0.03, 0.08, 0, 1.2, 2.5]);
  }

  playHitEnemy(): void {
    this.playSafe([0.35, 0.12, 180, 0.002, 0.015, 0.05, 3, 1.5, -5, 0, 0, 0, 0, 0.6]);
  }

  playPlayerHurt(): void {
    this.playSafe([0.9, 0.05, 130, 0.01, 0.05, 0.16, 3, 1.8, -4, 0, 0, 0, 0, 1.2, 0, 0.2]);
  }

  playDash(): void {
    this.playSafe([0.55, 0.04, 280, 0.01, 0.03, 0.14, 1, 0.9, 9, 0, 0, 0, 0, 0.4]);
  }

  playCutScope(): void {
    this.playSafe([0.95, 0.02, 210, 0.01, 0.08, 0.3, 2, 1.6, -6, 0, 0, 0, 0, 0.9, 0, 0.15]);
  }

  playLevelUp(): void {
    this.playSafe([0.85, 0, 523.25, 0.02, 0.08, 0.28, 0, 1.4, 2, 0, 260, 0.08]);
  }

  playBossAlarm(): void {
    this.playSafe([0.95, 0, 196, 0.04, 0.18, 0.35, 2, 1.9, -1.5, 0, -40, 0.12, 0.16, 0.2]);
  }

  playBossLetterBreak(): void {
    this.playSafe([0.55, 0.15, 310, 0.005, 0.02, 0.1, 3, 1.2, 4, 0, 0, 0, 0, 0.8]);
  }

  playSolved(): void {
    this.playSafe([1.0, 0, 587.33, 0.02, 0.12, 0.42, 0, 1.5, 1.5, 0, 293, 0.1]);
  }

  playSubmit(): void {
    this.playSafe([1.0, 0, 659.25, 0.02, 0.15, 0.45, 0, 1.3, 3, 0, 330, 0.09]);
  }

  playUiClick(): void {
    this.playSafe([0.32, 0.02, 620, 0.003, 0.015, 0.04, 0, 1.0, 2]);
  }

  setMusicState(urgency: number, bossMode: boolean): void {
    this.urgency = Math.max(0, Math.min(1, urgency));
    this.bossMode = bossMode;
  }

  startMusic(): void {
    if (this.musicRunning) return;
    this.musicRunning = true;
    this.musicStep = 0;
    this.scheduleNextBeat();
  }

  stopMusic(): void {
    this.musicRunning = false;
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleNextBeat(): void {
    if (!this.musicRunning) return;
    // BPM ramps from 118 up to 166 as 5:59 approaches
    const bpm = 118 + this.urgency * 42 + (this.bossMode ? 10 : 0);
    const stepMs = (60_000 / bpm) / 2; // eighth notes
    this.playMusicNote(this.musicStep);
    this.musicStep = (this.musicStep + 1) % 16;
    this.musicTimer = window.setTimeout(() => this.scheduleNextBeat(), stepMs);
  }

  private playMusicNote(step: number): void {
    if (this.muted) return;
    try {
      const ctx = ZZFX.audioContext;
      if (ctx.state !== 'running') return;

      const bassScale = this.bossMode
        ? [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83]
        : [98, 98, 116.54, 130.81, 98, 98, 146.83, 130.81];
      const leadScale = [392, 466.16, 523.25, 587.33, 698.46, 587.33, 523.25, 466.16];

      const now = ctx.currentTime;
      // Soft driving bass pulse every quarter / offbeat
      if (step % 2 === 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = this.bossMode ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(bassScale[(step / 2) % bassScale.length], now);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(340 + this.urgency * 480, now);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.045, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

        osc.connect(filter).connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.17);
      }

      // Subtle arpeggio sparkle when urgency rises or in boss phase
      if ((this.urgency > 0.35 || this.bossMode) && step % 2 === 1) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(leadScale[step % leadScale.length], now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.018 + this.urgency * 0.012, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      }
    } catch {
      // Ignore Web Audio scheduling issues
    }
  }
}

export const sound = new SoundSystem();
