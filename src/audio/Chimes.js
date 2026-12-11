/**
 * Tiny WebAudio bell synth. No audio files are shipped for the SFX, so there
 * is no separate sample-licensing question. It shares the MusicManager's
 * AudioContext and sfx bus, which keeps one clock and lets the sound switch
 * control both music and bells consistently.
 */
export class Chimes {
  constructor({ music = null } = {}) {
    this.music = music;
    this.context = null;
    this.master = null;
    this.enabled = false;
  }

  attach(music) {
    this.music = music;
  }

  ensure() {
    if (this.music) {
      const ctx = this.music.ensureContext();
      if (!ctx) return null;
      this.context = ctx;
      this.master = this.music.sfxBus;
      return ctx;
    }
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
    // Do not create an AudioContext here: merely flipping the switch should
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

  charge() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    // 很轻的高音碎光，像星尘被吸向树顶，不能盖过 BGM。
    [1567.98, 1975.53, 2349.32].forEach((note, i) => {
      this.bell(note, i * 0.09, 0.07 - i * 0.015, 0.8);
    });
  }

  magicBurst() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    [523.25, 659.25, 987.77, 1318.5].forEach((note, i) => {
      this.bell(note, i * 0.055, 0.2 - i * 0.025, 1.5);
    });
  }

  magicFlow() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    // 光带下行：音符向下走，和视觉方向一致。
    [1046.5, 880, 783.99, 659.25, 523.25].forEach((note, i) => {
      this.bell(note, i * 0.19, 0.12, 1.2);
    });
  }

  photoReveal() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    this.bell(783.99, 0, 0.11, 1.0);
    this.bell(1174.66, 0.08, 0.08, 1.1);
  }

  finale() {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    [392, 523.25, 659.25, 783.99].forEach((note, i) => {
      this.bell(note, i * 0.12, 0.11 - i * 0.018, 2.0);
    });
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
    // MusicManager owns the shared context; do not close it here.
    if (!this.music && this.context) {
      this.context.close?.().catch(() => {});
    }
    this.context = null;
    this.master = null;
  }
}
