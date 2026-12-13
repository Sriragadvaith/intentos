"use client";

/**
 * Procedural mute-by-default industrial telemetry synthesizer.
 * Never instantiates AudioContext or emits sound until the user explicitly enables audio.
 */
class OmegaAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public syncFromStorage(): boolean {
    if (typeof window === "undefined") return false;
    this.enabled = localStorage.getItem("intentos-audio") === "on";
    return this.enabled;
  }

  public setEnabled(next: boolean): boolean {
    this.enabled = next;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("intentos-audio", next ? "on" : "off");
      } catch {
        /* Ignore storage blocks. */
      }
    }
    if (next) {
      this.ensureContext();
      this.playPulse(240, 0.08, 0.03);
    } else if (this.ctx) {
      void this.ctx.suspend().catch(() => {});
    }
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playPulse(frequency = 320, duration = 0.06, gainLevel = 0.022): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(frequency * 1.18, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  public playStartupChord(): void {
    if (!this.enabled) return;
    this.playPulse(140, 0.22, 0.024);
    window.setTimeout(() => this.playPulse(280, 0.16, 0.018), 90);
    window.setTimeout(() => this.playPulse(420, 0.18, 0.014), 180);
  }
}

export const omegaAudio = new OmegaAudioEngine();
