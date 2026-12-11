import { clamp } from '../utils/math.js';

export function pickQuality({ mobile, forced }) {
  if (forced === 'low') return 3;
  if (forced === 'medium') return 2;
  if (forced === 'high') return 1;

  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  if (mobile) {
    // 真机首屏优先稳定：默认轻量 3D，只有显式 ?quality=medium/high
    // 才进入更高档位。移动端自适应仍会在运行中继续降级。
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
  }

  feed(dt) {
    this.elapsed += dt;
    this.frames += 1;
    if (this.elapsed >= this.window) {
      this.average = this.frames / this.elapsed;
      this.elapsed = 0;
      this.frames = 0;
      this.settled = true;
    }
    return this.average;
  }
}

export class QualityManager {
  constructor({ renderer, post, onLevelChange, forced }) {
    this.renderer = renderer;
    this.post = post;
    this.onLevelChange = onLevelChange;
    this.mobile = matchMedia('(pointer: coarse)').matches || window.innerWidth < 780;
    this.level = pickQuality({ mobile: this.mobile, forced });
    this.maxDpr = this.mobile ? 1.5 : 1.75;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.frames = new FpsMonitor(3.2);
    this.cooldown = 4;
    this.degraded = 0;
  }

  apply() {
    this.renderer.setPixelRatio(this.dpr);
    this.post?.setQuality(this.level);
    this.onLevelChange?.(this.level, this.dpr);
  }

  tick(dt) {
    this.cooldown -= dt;
    const fps = this.frames.feed(dt);
    if (!this.frames.settled || this.cooldown > 0) return;
    if (fps < 44 && this.level < 3) {
      this.level += 1;
      this.dpr = Math.max(1, this.dpr * 0.85);
      this.frames.settled = false;
      this.cooldown = 4;
      this.degraded += 1;
      console.info(`[evergreen] quality -> ${this.level} (fps ${fps.toFixed(1)})`);
      this.apply();
    } else if (fps < 34 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr * 0.9);
      this.cooldown = 4;
      this.degraded += 1;
      this.apply();
    }
  }

  clampDpr(value) {
    return clamp(value, 1, this.maxDpr);
  }
}
