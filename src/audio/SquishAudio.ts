/**
 * Procedural Web Audio synthesizer for tactile jelly squish, bounce, stretch,
 * spawn, and shockwave explosion audio feedback.
 */
export class SquishAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastImpactTime = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playImpact(strength: number, softness = 0.65): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this.lastImpactTime < 0.045) return;
    this.lastImpactTime = now;

    const clamped = Math.min(1, Math.max(0.08, strength));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    // Soft gummy boing pitch sweep
    const baseFreq = 115 + (1 - softness) * 95 + Math.random() * 28;
    const peakFreq = baseFreq * (1.45 + clamped * 0.65);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 0.82, now);
    osc.frequency.exponentialRampToValueAtTime(peakFreq, now + 0.045);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.9, now + 0.16);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520 + clamped * 900, now);

    const vol = 0.03 + clamped * 0.13;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18 + softness * 0.08);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playSquishPoke(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    const startFreq = 190 + Math.random() * 40;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.52, now + 0.07);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.25, now + 0.16);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playStretchSnap(tension: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const t = Math.min(1, Math.max(0.15, tension));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    const start = 140 + t * 180;
    osc.frequency.setValueAtTime(start, now);
    osc.frequency.exponentialRampToValueAtTime(start * 2.1, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.24);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14 * t, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playSpawn(count = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pops = Math.min(4, Math.max(1, Math.ceil(count / 4)));
    for (let i = 0; i < pops; i++) {
      const offset = i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = 260 + i * 55 + Math.random() * 40;
      osc.frequency.setValueAtTime(base * 0.75, now + offset);
      osc.frequency.exponentialRampToValueAtTime(base * 1.65, now + offset + 0.065);

      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(0.08, now + offset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.1);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    }
  }

  public playExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Sub-bass elastic blast thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);

    // Bubbly splash overtones
    for (let i = 0; i < 4; i++) {
      const d = 0.03 + i * 0.038;
      const bOsc = ctx.createOscillator();
      const bGain = ctx.createGain();
      bOsc.type = 'triangle';
      const f = 320 + Math.random() * 420;
      bOsc.frequency.setValueAtTime(f, now + d);
      bOsc.frequency.exponentialRampToValueAtTime(f * 1.9, now + d + 0.08);

      bGain.gain.setValueAtTime(0.0001, now + d);
      bGain.gain.linearRampToValueAtTime(0.055, now + d + 0.01);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.12);

      bOsc.connect(bGain);
      bGain.connect(ctx.destination);
      bOsc.start(now + d);
      bOsc.stop(now + d + 0.14);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
