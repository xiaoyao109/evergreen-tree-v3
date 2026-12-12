/**
 * Small, dependency-free stationery sounds.
 *
 * These are intentionally quiet and synthesized: a wax seal giving way and a
 * sheet of cotton paper sliding free. They are only created from a real click,
 * so they never fight browser autoplay rules or the memory BGM.
 */
export class StationerySound {
  constructor() {
    this.ctx = null;
    this.noise = null;
    this.enabled = true;
  }

  ensure() {
    if (!this.enabled) return null;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        const frames = Math.floor(this.ctx.sampleRate * 0.28);
        const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < frames; i += 1) {
          const white = Math.random() * 2 - 1;
          last = 0.72 * last + 0.28 * white;
          data[i] = last;
        }
        this.noise = buffer;
      } catch {
        this.enabled = false;
        return null;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  burst({ at = 0, duration = 0.16, gain = 0.035, type = 'bandpass', frequency = 1800, q = 0.8 } = {}) {
    const ctx = this.ensure();
    if (!ctx || !this.noise) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const envelope = ctx.createGain();
    const start = ctx.currentTime + at;
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(envelope).connect(ctx.destination);
    source.start(start, 0, Math.min(duration + 0.03, 0.28));
    source.stop(start + duration + 0.03);
  }

  wax() {
    this.burst({ duration: 0.11, gain: 0.045, type: 'lowpass', frequency: 1050, q: 0.7 });
    this.burst({ at: 0.045, duration: 0.065, gain: 0.018, type: 'highpass', frequency: 2600, q: 0.5 });
  }

  paper() {
    this.burst({ at: 0.03, duration: 0.22, gain: 0.022, type: 'bandpass', frequency: 2400, q: 0.55 });
    this.burst({ at: 0.13, duration: 0.15, gain: 0.012, type: 'highpass', frequency: 3200, q: 0.4 });
  }

  open() {
    this.wax();
    window.setTimeout(() => this.paper(), 220);
  }
}
