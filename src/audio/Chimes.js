/**
 * Tiny WebAudio bell synth. No audio files are shipped, so there is no
 * licensing question and the page stays light. Audio only starts after a
 * deliberate gesture, which keeps autoplay policies happy.
 */
export class Chimes {
  constructor() {
    this.context = null;
    this.enabled = false;
    this.master = null;
  }

  ensure() {
    if (!this.context) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.context = new Ctx();
      this.master = this.context.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') {
      this.context.resume().catch(() => {});
    }
    return this.context;
  }

  setEnabled(value) {
    this.enabled = value;
    // Do not create the AudioContext here: merely flipping the switch should
    // not trigger autoplay warnings. It is created on the first real note.
  }

  bell(frequency, when = 0, gain = 0.5, length = 1.4) {
    const ctx = this.context;
    if (!ctx || !this.master) return;

    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const amp = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.value = frequency;
    osc2.type = 'sine';
    osc2.frequency.value = frequency * 0.5;
    filter.type = 'lowpass';
    filter.frequency.value = frequency * 3.2;
    filter.Q.value = 0.7;

    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.04);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + length);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);

    osc.start(t0);
    osc2.start(t0);
    osc.stop(t0 + length + 0.05);
    osc2.stop(t0 + length + 0.05);
  }

  star() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((note, i) => this.bell(note, i * 0.16, 0.35 - i * 0.05, 1.6));
    this.bell(1318.5, 0.72, 0.18, 2.2);
  }

  photo() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    this.bell(880, 0, 0.16, 0.9);
  }

  click() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    this.bell(660, 0, 0.08, 0.5);
  }

  dispose() {
    this.enabled = false;
    if (this.context) {
      this.context.close?.().catch(() => {});
      this.context = null;
      this.master = null;
    }
  }
}
