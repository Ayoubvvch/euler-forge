/** Subtle zero-dependency WebAudio tactile SFX synthesizer for Euler Forge. */

class SynthFx {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(m: boolean) {
    this.muted = m;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', gainVal = 0.04, freqEnd?: number) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playSelect() {
    this.tone(520, 0.045, 'triangle', 0.03, 660);
  }

  playTransform() {
    this.tone(360, 0.08, 'sine', 0.035, 540);
  }

  playSlash() {
    this.tone(880, 0.09, 'sawtooth', 0.025, 220);
  }

  playTrap() {
    this.tone(210, 0.14, 'sawtooth', 0.035, 130);
    setTimeout(() => this.tone(165, 0.16, 'square', 0.025, 110), 90);
  }

  playShatter() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.22, 'triangle', 0.04, f * 1.03), i * 55);
    });
  }
}

export const synthFx = new SynthFx();
