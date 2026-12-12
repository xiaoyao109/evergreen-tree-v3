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
  constructor(window = 3) {
    this.window = window;
    this.elapsed = 0;
    this.frames = 0;
    this.average = 60;
    this.settled = false;
    this.samples = [];
  }

  feed(dt) {
    this.elapsed += dt;
    this.frames += 1;
    if (this.elapsed >= this.window) {
      this.average = this.frames / this.elapsed;
      this.samples.push(this.average);
      if (this.samples.length > 12) this.samples.shift();
      this.elapsed = 0;
      this.frames = 0;
      this.settled = true;
    }
    return this.average;
  }

  percentile(p = 0.5) {
    if (!this.samples.length) return this.average;
    const list = [...this.samples].sort((a, b) => a - b);
    return list[Math.min(list.length - 1, Math.max(0, Math.round((list.length - 1) * p)))];
  }
}

export class QualityManager {
  constructor({ renderer, post, onLevelChange, forced, mobile } = {}) {
    this.renderer = renderer;
    this.post = post;
    this.onLevelChange = onLevelChange;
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
    this.apply();
  }

  setUserLevel(level) {
    this.dpr = this.maxDpr;
    this.setLevel(level, `手动选择 ${level === 1 ? '高清' : level === 2 ? '均衡' : '流畅'}`);
  }

  tick(dt) {
    this.cooldown -= dt;
    const fps = this.frames.feed(dt);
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
      fpsP50: Number(this.frames.percentile(0.5).toFixed(1)),
      fpsP10: Number(this.frames.percentile(0.1).toFixed(1)),
      degraded: this.degraded,
      recovered: this.recovered,
      reason: this.reason,
      locked: this.locked,
    };
  }
}
