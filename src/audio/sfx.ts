const MASTER_GAIN = 0.1;

// Synthesised chiptune blips via Web Audio. Muted by default; if audio is unavailable or
// blocked by autoplay policy, every call simply does nothing.
export class Sfx {
  enabled = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) this.ensureContext();
  }

  tick(): void {
    this.tone(1760, 0, 0.018, 'square', 0.18);
  }

  select(): void {
    this.tone(660, 0, 0.05, 'square', 0.5);
    this.tone(990, 0.05, 0.07, 'square', 0.5);
  }

  confirm(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, i * 0.06, 0.08, 'square', 0.45));
  }

  error(): void {
    this.tone(220, 0, 0.1, 'square', 0.5);
    this.tone(165, 0.11, 0.16, 'square', 0.5);
  }

  jingle(): void {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, i * 0.085, i === 5 ? 0.32 : 0.09, 'square', 0.4));
    this.tone(262, 0, 0.5, 'triangle', 0.6);
  }

  private ensureContext(): void {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    // Construction can throw when the platform refuses audio; the site then stays silent.
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = MASTER_GAIN;
    this.master.connect(this.ctx.destination);
  }

  private tone(freq: number, delay: number, duration: number, type: OscillatorType, gain: number): void {
    const ctx = this.ctx;
    if (!this.enabled || !ctx || !this.master) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }
}
