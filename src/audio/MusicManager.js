import { audioConfig } from '../config/audio.js';

/**
 * 双场景音乐管理器
 * ---------------------------------------------------------------------------
 * - 用 AudioBufferSourceNode 循环，避免 <audio loop> 在循环点留下缝隙；
 * - 用独立 GainNode 做等功率交叉淡化，切换时两首都存在但不会叠成峰值；
 * - 自动播放被拒绝时只进入 blocked 状态，不伪造“正在播放”；
 * - 静音、后台、恢复、异常、dispose 都有明确状态，UI 只读 state。
 */

const DEFAULT_STATE = {
  enabled: true,
  unlocked: false,
  playing: false,
  loading: false,
  blocked: false,
  hidden: false,
  scene: 'sealed',
  desiredTrack: 'christmas',
  currentTrack: null,
  volume: 1,
  error: null,
};

function storageGet(key, fallback = null) {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function storageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 隐私模式下 localStorage 可能不可写，不影响播放 */
  }
}

function clampVolume(value) {
  return Math.max(0, Math.min(1, Number(value)));
}

/**
 * 真正的等功率淡化：两条音轨的功率相加约等于 1，主观听感不会在中间
 * 出现一个明显的“凹下去”。V6 文档写的是等功率，实际代码却是线性 ramp；
 * V7 在同一个 GainNode 上使用 32 点 value curve，避免移动端 ramp 粒度过粗。
 */
function equalPowerCurve(from, to, steps = 32, direction = 'in') {
  const curve = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i += 1) {
    const p = i / steps;
    const shape = direction === 'out' ? Math.cos(p * Math.PI / 2) : Math.sin(p * Math.PI / 2);
    const value = direction === 'out'
      ? from * shape
      : from + (to - from) * shape;
    curve[i] = Math.max(0.0001, value);
  }
  return curve;
}

export class MusicManager {
  constructor({ enabled = true, volume = 1, onState = null, preloadNext = true } = {}) {
    const storedSound = storageGet(audioConfig.storageKey);
    const storedVolume = storageGet(audioConfig.volumeStorageKey);

    this.state = {
      ...DEFAULT_STATE,
      enabled: storedSound === '0' ? false : Boolean(enabled),
      volume: storedVolume == null ? clampVolume(volume) : clampVolume(storedVolume),
    };
    this.context = null;
    this.master = null;
    this.sfxBus = null;
    this.capture = null;
    this.buffers = new Map();
    this.bufferPromises = new Map();
    this.active = new Map();
    this.positions = new Map();
    this.timers = new Set();
    this.onState = onState;
    this.disposed = false;
    this.attempted = false;
    this.preloadNext = preloadNext !== false;
    this.prefetchTimer = 0;
    this._playToken = 0;

    this.emit();
  }

  emit() {
    if (this.onState) this.onState(this.state);
  }

  get captureStream() {
    return this.capture?.stream ?? null;
  }

  get contextState() {
    return this.context?.state ?? 'closed';
  }

  get targetVolume() {
    return audioConfig.masterVolume * this.state.volume;
  }

  ensureContext() {
    if (this.disposed) return null;
    if (!this.context) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        this.state.error = '当前浏览器不支持 Web Audio';
        this.emit();
        return null;
      }
      this.context = new Ctx({ latencyHint: 'playback' });
      this.master = this.context.createGain();
      this.master.gain.value = this.state.enabled ? this.targetVolume : 0.0001;
      this.master.connect(this.context.destination);

      // 给测试和实录脚本一个真实的音频总线；正常用户不会感知这个节点。
      try {
        this.capture = this.context.createMediaStreamDestination();
        this.master.connect(this.capture);
      } catch {
        this.capture = null;
      }

      this.sfxBus = this.context.createGain();
      this.sfxBus.gain.value = audioConfig.sfxVolume;
      this.sfxBus.connect(this.master);
    }
    if (this.context.state === 'suspended') {
      this.context.resume().catch(() => {});
    }
    return this.context;
  }

  async unlock() {
    if (this.disposed || !this.state.enabled) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    try {
      if (ctx.state === 'suspended') {
        // 某些浏览器在无手势时会返回一个永不 resolve 的 resume promise；
        // 最多等 350ms，随后如实进入 blocked，让 UI 给出开启入口。
        const resumePromise = ctx.resume().catch(() => {});
        await Promise.race([
          resumePromise,
          new Promise((resolve) => setTimeout(resolve, 350)),
        ]);
      }
    } catch {
      /* 浏览器在非手势环境会拒绝 resume，这是预期状态 */
    }

    const running = ctx.state === 'running';
    this.state.unlocked = running;
    this.state.blocked = !running;
    this.emit();

    if (running) {
      this.state.blocked = false;
      return Boolean(await this.playDesired());
    }
    return false;
  }

  /**
   * 供首次自动播放尝试调用：失败只标记 blocked，绝不弹原生 alert。
   */
  async tryAutoplay() {
    if (this.disposed || !this.state.enabled || this.attempted) return false;
    this.attempted = true;
    return this.unlock();
  }

  setScene(scene, { fade = audioConfig.crossfade } = {}) {
    if (this.disposed) return;
    this.state.scene = scene;
    const trackId = audioConfig.sceneTracks[scene];
    if (trackId) this.state.desiredTrack = trackId;
    if (scene === 'disposed') {
      this.stopAll(0.2);
      return;
    }
    this.emit();

    if (this.state.enabled && this.state.unlocked && this.state.desiredTrack) {
      this._playTrack(this.state.desiredTrack, fade).catch((error) => this.fail(error));
    }
  }

  async playDesired({ fade = audioConfig.crossfade } = {}) {
    if (this.disposed || !this.state.enabled) return false;
    const id = this.state.desiredTrack;
    if (!id) return false;
    if (!this.context) {
      const ctx = this.ensureContext();
      if (!ctx) return false;
    }
    if (this.context.state === 'suspended') {
      try {
        await this.context.resume();
      } catch {
        this.state.blocked = true;
        this.emit();
        return false;
      }
    }
    return this._playTrack(id, fade);
  }

  async _load(id) {
    if (this.buffers.has(id)) return this.buffers.get(id);
    if (this.bufferPromises.has(id)) return this.bufferPromises.get(id);
    const track = audioConfig.tracks[id];
    if (!track) throw new Error(`unknown track: ${id}`);

    const promise = (async () => {
      const ctx = this.ensureContext();
      if (!ctx) throw new Error('AudioContext unavailable');
      const response = await fetch(track.src, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`music HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      if (!buffer?.duration) throw new Error('music decode returned empty buffer');
      this.buffers.set(id, buffer);
      return buffer;
    })();

    this.bufferPromises.set(id, promise);
    try {
      return await promise;
    } catch (error) {
      this.bufferPromises.delete(id);
      throw error;
    }
  }

  _fadeOut(id, fade) {
    const node = this.active.get(id);
    if (!node || !this.context) return;
    const now = this.context.currentTime;
    const dur = Math.max(0.05, fade);
    const gain = node.gain.gain;
    const current = Math.max(0.0001, gain.value);
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(current, now);
    try {
      gain.setValueCurveAtTime(equalPowerCurve(current, 0.0001, 32, 'out'), now, dur);
    } catch {
      gain.linearRampToValueAtTime(0.0001, now + dur);
    }
    this.positions.set(id, this._positionOf(node));
    try {
      node.source.stop(now + dur + 0.06);
    } catch {
      /* already stopped */
    }
    node.source.onended = () => {
      try { node.source.disconnect(); } catch { /* noop */ }
      try { node.gain.disconnect(); } catch { /* noop */ }
    };
    this.active.delete(id);
  }

  _positionOf(node) {
    if (!this.context || !node) return 0;
    const buffer = node.source.buffer;
    const length = buffer?.duration || 1;
    return ((this.context.currentTime - node.startedAt) % length + length) % length;
  }

  async _playTrack(id, fade = audioConfig.crossfade) {
    if (this.disposed || !this.state.enabled || !id) return false;
    const token = ++this._playToken;
    this.state.loading = true;
    this.state.error = null;
    this.emit();

    let buffer;
    try {
      buffer = await this._load(id);
    } catch (error) {
      this.fail(error);
      return false;
    }

    if (
      this.disposed ||
      !this.state.enabled ||
      this.state.desiredTrack !== id ||
      token !== this._playToken
    ) {
      this.state.loading = false;
      this.emit();
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') {
      this.state.loading = false;
      this.state.blocked = true;
      this.state.playing = false;
      this.emit();
      return false;
    }

    const current = this.active.get(id);
    if (current && this.state.currentTrack === id) {
      // 同一首已经播放时只抬电平，不重开、不重置播放位置。
      const now = ctx.currentTime;
      current.gain.gain.cancelScheduledValues(now);
      current.gain.gain.setValueAtTime(Math.max(0.0001, current.gain.gain.value), now);
      try {
        current.gain.gain.setValueCurveAtTime(
          equalPowerCurve(current.gain.gain.value, audioConfig.tracks[id].volume, 32, 'in'),
          now,
          Math.max(0.2, fade),
        );
      } catch {
        current.gain.gain.linearRampToValueAtTime(audioConfig.tracks[id].volume, now + Math.max(0.2, fade));
      }
      this.state.playing = true;
      this.state.loading = false;
      this.emit();
      return true;
    }

    // 旧音轨先开始淡出，新音轨从 0 淡入，二者不会出现瞬时叠加峰值。
    for (const other of [...this.active.keys()]) {
      if (other !== id) this._fadeOut(other, fade);
    }

    const track = audioConfig.tracks[id];
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = track.loop !== false;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    source.connect(gain);
    gain.connect(this.master);

    const offset = this.positions.get(id) || 0;
    const safeOffset = buffer.duration > 0 ? offset % buffer.duration : 0;
    source.start(0, safeOffset);
    const now = ctx.currentTime;
    const dur = Math.max(0.18, fade);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(0.0001, now);
    try {
      gain.gain.setValueCurveAtTime(equalPowerCurve(0.0001, track.volume, 32, 'in'), now, dur);
    } catch {
      gain.gain.linearRampToValueAtTime(track.volume, now + dur);
    }

    this.active.set(id, {
      source,
      gain,
      startedAt: now - safeOffset,
      volume: track.volume,
    });
    this.state.currentTrack = id;
    this.state.playing = true;
    this.state.loading = false;
    this.state.unlocked = true;
    this.state.blocked = false;
    this.emit();

    // 优先保证当前需要的音轨先完整播放；之后只预取“下一首”这一首，
    // 不再一次性把两首都拉下来。独立 Lite 传入 preloadNext=false，
    // 只加载当前场景真正会用到的回忆曲。
    this.schedulePrefetch(id);
    return true;
  }

  schedulePrefetch(currentId) {
    if (!this.preloadNext || this.prefetchTimer) return;
    const order = audioConfig.prefetchOrder || Object.keys(audioConfig.tracks);
    const index = order.indexOf(currentId);
    const nextId = index >= 0 ? order[(index + 1) % order.length] : null;
    if (!nextId || nextId === currentId) return;
    if (this.buffers.has(nextId) || this.bufferPromises.has(nextId)) return;
    const delay = audioConfig.prefetchDelay ?? 2400;
    const timer = setTimeout(() => {
      this.prefetchTimer = 0;
      this.timers.delete(timer);
      if (this.disposed || !this.state.enabled) return;
      if (this.buffers.has(nextId) || this.bufferPromises.has(nextId)) return;
      this._load(nextId).catch(() => {});
    }, delay);
    this.prefetchTimer = timer;
    this.timers.add(timer);
  }

  fail(error) {
    this.state.loading = false;
    this.state.error = String(error?.message || error || 'music error');
    // 回忆音轨失败时，圣诞音轨可能仍在播放。V6 这里直接把 playing 置 false，
    // 导致 UI 说“未播放”但耳朵里还有声音。V7 按真实 active 节点记录状态。
    const stillPlaying = [...this.active.entries()].find(([id]) => id !== this.state.desiredTrack);
    if (stillPlaying) {
      this.state.playing = true;
      this.state.currentTrack = stillPlaying[0];
    } else {
      this.state.playing = false;
      this.state.currentTrack = null;
    }
    this.emit();
  }

  async enable() {
    if (this.disposed) return false;
    this.state.enabled = true;
    this.state.error = null;
    storageSet(audioConfig.storageKey, '1');
    this.emit();
    const ctx = this.ensureContext();
    if (ctx && this.master) {
      const now = ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.linearRampToValueAtTime(this.targetVolume, now + 0.7);
    }
    return this.unlock();
  }

  /**
   * 音乐加载失败后的显式重试入口：清掉错误、重新解锁并重新请求当前音轨。
   * 失败的 bufferPromise 在 _load 里已经删除，所以这里会真的重新下载。
   */
  async retry() {
    if (this.disposed) return false;
    this.state.error = null;
    this.emit();
    return this.enable();
  }

  disable() {
    if (this.disposed) return;
    this.state.enabled = false;
    storageSet(audioConfig.storageKey, '0');
    if (this.context && this.master) {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.linearRampToValueAtTime(0.0001, now + 0.6);
    }
    this.stopAll(0.55);
    this.state.playing = false;
    this.state.currentTrack = null;
    this.emit();
  }

  toggle() {
    return this.state.enabled ? (this.disable(), false) : this.enable();
  }

  setVolume(value) {
    const next = clampVolume(value);
    this.state.volume = next;
    storageSet(audioConfig.volumeStorageKey, String(next));
    if (this.context && this.master && this.state.enabled && !this.state.hidden) {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.linearRampToValueAtTime(this.targetVolume, now + 0.2);
    }
    this.emit();
  }

  setHidden(hidden) {
    this.state.hidden = Boolean(hidden);
    if (!this.context || !this.master) {
      this.emit();
      return;
    }
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    const target = hidden ? this.targetVolume * 0.06 : this.targetVolume;
    this.master.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + (hidden ? 0.8 : 0.5));
    if (!hidden && this.state.enabled) {
      this.context.resume().catch(() => {});
      if (!this.state.playing) this.playDesired({ fade: 0.8 }).catch((error) => this.fail(error));
    }
    this.emit();
  }

  stopAll(fade = 0.4) {
    for (const id of [...this.active.keys()]) this._fadeOut(id, fade);
    this.state.playing = false;
    this.emit();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.prefetchTimer);
    this.prefetchTimer = 0;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    for (const node of this.active.values()) {
      try { node.source.stop(); } catch { /* noop */ }
      try { node.source.disconnect(); } catch { /* noop */ }
      try { node.gain.disconnect(); } catch { /* noop */ }
    }
    this.active.clear();
    this.buffers.clear();
    this.bufferPromises.clear();
    try { this.capture?.disconnect(); } catch { /* noop */ }
    try { this.sfxBus?.disconnect(); } catch { /* noop */ }
    try { this.master?.disconnect(); } catch { /* noop */ }
    this.context?.close?.().catch(() => {});
    this.context = null;
    this.master = null;
    this.sfxBus = null;
    this.capture = null;
    this.state.playing = false;
    this.state.loading = false;
    this.state.enabled = false;
    this.state.scene = 'disposed';
    this.onState?.(this.state);
    this.onState = null;
  }

  debugState() {
    return {
      ...this.state,
      contextState: this.contextState,
      tracks: Object.fromEntries(
        Object.entries(audioConfig.tracks).map(([id, track]) => [
          id,
          {
            title: track.title,
            src: track.src,
            volume: track.volume,
            loop: track.loop,
            duration: this.buffers.get(id)?.duration ?? null,
          },
        ]),
      ),
      active: [...this.active.keys()],
      currentTime: this.context?.currentTime ?? 0,
    };
  }
}
