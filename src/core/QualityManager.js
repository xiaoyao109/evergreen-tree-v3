import { clamp } from '../utils/math.js';

/**
 * V8 quality policy
 * ---------------------------------------------------------------------------
 * V7's "mobile = level 3 + DPR 1.5, then keep shrinking DPR" was the main
 * reason a 3x phone saw a soft, CSS-upscaled canvas. V8 separates two costs:
 *
 *   - level: geometry / post-processing / particle budget
 *   - dpr:   pixel density, capped by the real screen, never below a readable
 *            floor on normal phones
 *
 * A phone therefore starts on the light geometry tier but still renders at
 * 2x (or at least 1.6x) instead of 1x. Only a sustained emergency may touch
 * the floor; a single slow frame can never blur the whole gift.
 */
export function pickQuality({ mobile, forced }) {
  if (forced === 'low' || forced === 'compat') return 3;
  if (forced === 'medium' || forced === 'balanced') return 2;
  if (forced === 'high' || forced === 'cinema') return 1;

  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  if (mobile) {
    // Light geometry, full-resolution canvas. The tree keeps its silhouette;
    // only the finest needle cards and some particles are reduced.
    return 3;
  }
  if (cores <= 4 || memory <= 4) return 2;
  return 1;
}

export class FpsMonitor {
  constructor(window = 3.2, { maxSamples = 4096, ignoreAbove = 1.5, longFrameMs = 50, severeFrameMs = 200 } = {}) {
    this.window = window;
    this.maxSamples = maxSamples;
    this.ignoreAbove = ignoreAbove;
    this.longFrameMs = longFrameMs;
    this.severeFrameMs = severeFrameMs;
    this.elapsed = 0;
    this.frames = 0;
    this.duration = 0;
    this.average = 60;
    this.settled = false;
    this.samples = [];
    this.frameTimes = [];
    this.longFrames = 0;
    this.severeFrames = 0;
    this.severeMs = 0;
    this.ignored = 0;
  }

  feed(dt) {
    const seconds = Number(dt);
    if (!(seconds > 0)) return this.average;
    // A tab resumed after a lock screen produces one multi-second interval.
    // It is not a rendering sample; ignore it instead of turning 5 FPS into
    // an apparent 20 FPS by clamping it to 50 ms.
    if (seconds > this.ignoreAbove) {
      this.ignored += 1;
      return this.average;
    }
    this.elapsed += seconds;
    this.frames += 1;
    this.duration += seconds;
    if (this.elapsed >= this.window) {
      this.average = this.frames / this.elapsed;
      this.samples.push(this.average);
      if (this.samples.length > 12) this.samples.shift();
      this.elapsed = 0;
      this.frames = 0;
      // Keep duration aligned with frames in the same window. The previous
      // lifetime duration made measuredFps look like 11 FPS after a single
      // idle gap even while the renderer was running at 60/120 FPS.
      this.duration = 0;
      this.settled = true;
    }
    const ms = seconds * 1000;
    this.frameTimes.push(ms);
    if (this.frameTimes.length > this.maxSamples) this.frameTimes.shift();
    if (ms >= this.longFrameMs) this.longFrames += 1;
    if (ms >= this.severeFrameMs) {
      this.severeFrames += 1;
      this.severeMs += ms;
    }
    return this.average;
  }

  percentileMs(p = 0.5) {
    if (!this.frameTimes.length) return 1000 / Math.max(1, this.average);
    const list = [...this.frameTimes].sort((a, b) => a - b);
    const index = Math.min(list.length - 1, Math.max(0, Math.ceil((list.length - 1) * p)));
    return list[index];
  }

  lenientPercentile(p = 0.5) {
    if (!this.samples.length) return this.average;
    const list = [...this.samples].sort((a, b) => a - b);
    return list[Math.min(list.length - 1, Math.max(0, Math.round((list.length - 1) * p)))];
  }
}

export class QualityManager {
  constructor({ renderer, post, onLevelChange, onCompatibility, forced, mobile } = {}) {
    this.renderer = renderer;
    this.post = post;
    this.onLevelChange = onLevelChange;
    this.onCompatibility = onCompatibility;
    this.mobile = mobile ?? (matchMedia('(pointer: coarse)').matches || window.innerWidth < 780);
    this.level = pickQuality({ mobile: this.mobile, forced });
    this.initialLevel = this.level;
    this.maxDpr = this.mobile ? 2.0 : 1.75;
    // A 390 CSS-px phone at DPR 2 renders 780 px wide. That is the minimum
    // that still looks like a photograph rather than an upscaled preview.
    this.minDpr = this.mobile ? 1.5 : 1.25;
    this.dpr = clamp(window.devicePixelRatio || 1, this.minDpr, this.maxDpr);
    this.frames = new FpsMonitor(3.2);
    this.cooldown = 5;
    this.degraded = 0;
    this.recovered = 0;
    this.locked = false;
    this.manual = Boolean(forced);
    this.manualLevel = this.level;
    this.manualUntil = 0;
    this.lowSince = 0;
    this.compatSuggested = false;
    this.lastAdvice = '';
    this.reason = forced ? `手动选择 ${forced}` : (this.mobile ? '移动端轻几何 + 全分辨率画布' : '桌面自适应');
  }

  apply() {
    this.renderer.setPixelRatio(this.dpr);
    this.post?.setQuality(this.level);
    this.onLevelChange?.(this.level, this.dpr);
  }

  setLocked(locked) {
    this.locked = Boolean(locked);
  }

  setLevel(level, reason = '手动切换') {
    const next = clamp(Number(level) || 3, 1, 3);
    this.level = next;
    this.reason = reason;
    this.frames.settled = false;
    this.cooldown = 8;
    this.lowSince = 0;
    this.apply();
  }

  setUserLevel(level) {
    // A manual choice is a preference, not a permanent immunity to physics.
    // Keep the chosen geometry tier for a grace period; if the device truly
    // cannot sustain it, the normal DPR/geometry guard and the compatibility
    // offer are still allowed to protect the gift.
    this.manual = true;
    this.manualLevel = clamp(Number(level) || 3, 1, 3);
    this.dpr = this.maxDpr;
    this.locked = false;
    this.setLevel(this.manualLevel, `手动选择 ${level === 1 ? '高清' : level === 2 ? '均衡' : '流畅'}`);
    this.cooldown = 10;
    this.manualUntil = performance.now() + 12000;
  }

  tick(rawDelta) {
    const dt = Number(rawDelta);
    if (!(dt > 0)) return;
    this.cooldown -= dt;
    const fps = this.frames.feed(dt);
    if (this.manualUntil && performance.now() < this.manualUntil) return;
    if (!this.frames.settled || this.cooldown > 0 || this.locked) return;

    // Geometry first, pixels last. A slow phone can lose bloom and fine
    // needles, but it should not lose the readability of the whole scene.
    if (fps < 38 && this.level < 3) {
      this.level += 1;
      this.reason = `帧率 ${fps.toFixed(1)} FPS，先降几何档`;
      this.frames.settled = false;
      this.cooldown = 8;
      this.degraded += 1;
      console.info(`[evergreen] quality -> ${this.level} (fps ${fps.toFixed(1)})`);
      this.apply();
      return;
    }

    if (fps < 30 && this.dpr > this.minDpr + 0.01) {
      this.dpr = Math.max(this.minDpr, this.dpr - 0.12);
      this.reason = `帧率 ${fps.toFixed(1)} FPS，画布密度降至 ${this.dpr.toFixed(2)}x`;
      this.frames.settled = false;
      this.cooldown = 10;
      this.degraded += 1;
      this.apply();
      return;
    }

    // Recovery is deliberately slower than degradation and requires several
    // consecutive healthy windows. This avoids the classic V7 "breathing"
    // between sharp and blurred frames.
    if (
      this.frames.samples.length >= 4
      && this.frames.samples.slice(-3).every((value) => value > 52)
      && this.dpr < this.maxDpr - 0.01
    ) {
      this.dpr = Math.min(this.maxDpr, this.dpr + 0.12);
      this.reason = `连续稳定，画布密度恢复至 ${this.dpr.toFixed(2)}x`;
      this.cooldown = 12;
      this.recovered += 1;
      this.apply();
      return;
    }

    // The last resort is a different product, not another invisible pixel
    // cut. Require a long, uninterrupted low-FPS period at the lightest 3D
    // tier before offering the independent 2.5D gift. One slow shader frame
    // can never trigger this.
    const trulySlow = this.level === 3 && this.dpr <= this.minDpr + 0.011 && fps < 18;
    if (trulySlow) {
      this.lowSince += dt;
      if (this.lowSince >= 12 && !this.compatSuggested) {
        this.compatSuggested = true;
        this.lastAdvice = `连续 ${this.lowSince.toFixed(1)} 秒低于 18 FPS`;
        this.onCompatibility?.(this.lastAdvice);
      }
    } else if (fps >= 22) {
      this.lowSince = Math.max(0, this.lowSince - dt * 0.5);
    }
  }

  clampDpr(value) {
    return clamp(value, this.minDpr, this.maxDpr);
  }

  snapshot() {
    const canvas = this.renderer?.domElement;
    return {
      level: this.level,
      levelName: ['cinema', 'balanced', 'light'][this.level - 1] || 'light',
      dpr: Number(this.dpr.toFixed(2)),
      maxDpr: this.maxDpr,
      minDpr: this.minDpr,
      css: canvas ? { width: canvas.clientWidth, height: canvas.clientHeight } : null,
      buffer: canvas ? { width: canvas.width, height: canvas.height } : null,
      avgFps: Number(this.frames.average.toFixed(1)),
      // A freshly reset window is only a fraction of a second long. Dividing
      // a handful of frames by it produces a misleading 130–180 FPS spike on
      // a 60 FPS display. Keep the instant metric only once the current window
      // has at least one second of real samples; otherwise report the settled
      // window average.
      measuredFps: Number((this.frames.duration >= 1
        ? this.frames.frames / this.frames.duration
        : this.frames.average).toFixed(1)),
      fpsP50: Number(this.frames.lenientPercentile(0.5).toFixed(1)),
      fpsP10: Number(this.frames.lenientPercentile(0.1).toFixed(1)),
      frameMsP50: Number(this.frames.percentileMs(0.5).toFixed(1)),
      frameMsP95: Number(this.frames.percentileMs(0.95).toFixed(1)),
      frameMsP99: Number(this.frames.percentileMs(0.99).toFixed(1)),
      longFrames: this.frames.longFrames,
      severeFrames: this.frames.severeFrames,
      severeMs: Math.round(this.frames.severeMs),
      ignoredResumeSamples: this.frames.ignored,
      lowSince: Number(this.lowSince.toFixed(1)),
      compatSuggested: this.compatSuggested,
      compatibilityReason: this.lastAdvice,
      degraded: this.degraded,
      recovered: this.recovered,
      reason: this.reason,
      locked: this.locked,
      manual: this.manual,
      manualLevel: this.manualLevel,
    };
  }
}
