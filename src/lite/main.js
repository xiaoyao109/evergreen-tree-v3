import '../styles.css';
import '../styles-v6.css';
import '../styles-v7.css';
import './lite.css';
import '../ui/stationery/stationery.css';
import '../privacy/vault.css';
import { config } from '../config.js';
import { preparePrivateAccess } from '../privacy/gate.js';
import { buildPhotoList } from '../content/photos.js';
import { MusicManager } from '../audio/MusicManager.js';
import { PhotoViewer } from '../ui/PhotoViewer.js';
import { Letter } from '../ui/Letter.js';
import { preloadStationery } from '../ui/stationery/preload.js';

/**
 * V9 独立轻量礼物
 * ---------------------------------------------------------------------------
 * This entry is deliberately not allowed to import Three.js, App.js,
 * EffectComposer, or any 3D world module. It uses the same private content and
 * the same PhotoViewer / Letter behaviour, but renders a layered 2.5D scene
 * with CSS + two small canvases. If the main bundle fails to download or
 * execute, this page is still a complete gift rather than a generic error.
 */
class LiteGift {
  constructor() {
    this.root = document.getElementById('stage');
    this.star = document.getElementById('lite-star');
    this.hint = document.getElementById('lite-hint');
    this.revealEl = document.getElementById('lite-reveal');
    this.ribbon = document.getElementById('lite-ribbon');
    this.letterButton = document.getElementById('lite-letter-open');
    this.soundButton = document.getElementById('lite-sound');
    this.soundCue = document.getElementById('lite-sound-cue');
    this.toastEl = document.getElementById('toast');
    this.snowCanvas = document.getElementById('lite-snow');
    this.magicCanvas = document.getElementById('lite-magic');
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.photos = [];
    this.revealed = false;
    this.focusIndex = -1;
    this.music = null;
    this.viewer = null;
    this.letter = null;
    this.raf = null;
    this.magicRaf = null;
    this.snow = [];
    this.toastTimer = 0;
    this.musicErrorShown = false;
    this.ready = false;
  }

  async init() {
    this.viewer = new PhotoViewer({
      onPrev: () => this.stepPhoto(-1),
      onNext: () => this.stepPhoto(1),
      onClose: () => this.closePhoto(),
    });
    this.letter = new Letter({
      onClose: () => this.closeLetter(),
      onOpen: () => this.onLetterOpen(),
    });
    this.bind();
    this.startSnow();
    this.photos = await buildPhotoList({ deferAspect: true });
    this.renderRibbon();
    this.music = new MusicManager({
      enabled: Boolean(config.options.sound),
      volume: config.options.musicVolume ?? 1,
      // 独立 Lite 只会用到 open 场景的回忆曲；不再顺手把另一首也拉下来。
      preloadNext: false,
      onState: (state) => this.onMusic(state),
    });
    this.music.setScene('open', { fade: 0 });
    this.music.tryAutoplay().catch(() => {});
    this.ready = true;
    this.exposeApi();
    this.restoreHandoff();
  }

  readHandoff() {
    if (new URLSearchParams(window.location.search).get('from') !== 'auto') return null;
    try {
      const value = JSON.parse(sessionStorage.getItem('evergreen-lite-handoff') || 'null');
      if (!value || !Number.isFinite(value.at) || Date.now() - value.at > 120000) return null;
      return value;
    } catch {
      return null;
    }
  }

  restoreHandoff() {
    const handoff = this.readHandoff();
    if (!handoff?.eggOpen) return;
    // The visitor already opened the egg in 3D. Restoring the reveal is not
    // the same as showing the photos before the first star tap.
    this.revealGift();
    this.letterButton.hidden = !config.letter?.enabled;
    window.setTimeout(() => {
      if (Number.isInteger(handoff.photoIndex) && handoff.photoIndex >= 0) {
        this.openPhoto(handoff.photoIndex);
      }
      if (handoff.letterStage === 'reading' || handoff.letterStage === 'envelope' || handoff.letterStage === 'opening') {
        this.openLetter();
        if (handoff.letterStage === 'reading') {
          this.letter.setStage('reading');
          this.letter.el.paper.scrollTop = Number(handoff.letterScroll) || 0;
        }
      }
    }, 360);
  }

  bind() {
    this.star.addEventListener('click', () => this.revealGift());
    this.soundButton.addEventListener('click', () => this.toggleSound());
    this.soundCue.addEventListener('click', () => this.toggleSound());
    this.letterButton?.addEventListener('click', () => this.openLetter());
    this.ribbon.addEventListener('click', (event) => {
      const button = event.target.closest('[data-photo-index]');
      if (!button) return;
      this.openPhoto(Number(button.dataset.photoIndex));
    });
    window.addEventListener('resize', () => {
      this.resizeCanvas(this.snowCanvas);
      this.resizeCanvas(this.magicCanvas);
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.music) return;
      this.music.setHidden(document.visibilityState === 'hidden');
    });
  }

  renderRibbon() {
    if (!this.ribbon) return;
    // 读屏标签必须跟随真实照片数量：12 张、16 张或任意年度相册都不能写死。
    this.ribbon.setAttribute('aria-label', `${this.photos.length} 张回忆照片`);
    this.ribbon.innerHTML = this.photos.map((photo, index) => `
      <button class="lite-photo" type="button" data-photo-index="${index}" aria-label="打开第 ${index + 1} 张照片：${escapeHtml(photo.title || '')}">
        <span class="lite-photo-frame" style="--photo-aspect:${photo.aspect || 0.8}">
          <img src="${escapeHtml(photo.thumb || photo.src)}" alt="" loading="lazy" decoding="async" />
        </span>
        <span class="lite-photo-meta"><b>${String(index + 1).padStart(2, '0')}</b><span>${escapeHtml(photo.title || '')}</span></span>
      </button>
    `).join('');
    this.ribbon.hidden = false;
  }

  revealGift() {
    if (this.revealed) {
      this.revealEl.classList.add('is-visible');
      this.revealEl.setAttribute('aria-hidden', 'false');
      return;
    }
    this.revealed = true;
    this.root.classList.add('is-awake');
    this.revealEl.classList.add('is-visible');
    this.revealEl.setAttribute('aria-hidden', 'false');
    // The reveal kicker already carries this line. Keeping it in the old
    // bottom hint produced two identical sentences during the cross-fade.
    this.hint.textContent = '';
    this.hint.setAttribute('aria-hidden', 'true');
    this.star.setAttribute('aria-pressed', 'true');
    this.playMagic();
    this.startMusic();
    window.setTimeout(() => {
      this.letterButton.hidden = !config.letter?.enabled;
    }, 1050);
  }

  async startMusic() {
    if (!this.music) return;
    // 先切到 open 场景再解锁：unlock 会直接请求 memory 音轨，
    // 不再先按默认的 christmas 音轨下载一遍。
    this.music.setScene('open', { fade: 2.4 });
    try {
      await this.music.enable();
    } catch {
      this.toast('音乐加载失败，点声音按钮可以重试');
    }
  }

  async toggleSound() {
    if (!this.music) return;
    if (this.music.state.playing) {
      this.music.disable();
      return;
    }
    this.music.setScene('open', { fade: 1.8 });
    try {
      if (this.music.state.error) await this.music.retry();
      else await this.music.enable();
    } catch {
      this.toast('这台设备暂时无法播放音乐');
    }
  }

  onMusic(state) {
    const playing = Boolean(state?.playing);
    const loading = Boolean(state?.loading);
    const failed = Boolean(state?.error) && !playing && !loading;
    if (this.soundButton) {
      this.soundButton.setAttribute('aria-pressed', String(playing));
      this.soundButton.textContent = playing ? '音乐开启' : loading ? '正在开启' : failed ? '音乐加载失败 · 重试' : '开启声音';
      this.soundButton.classList.toggle('is-error', failed);
    }
    if (this.soundCue) {
      this.soundCue.hidden = !(state?.enabled && !playing && !loading && !failed && (state?.blocked || !state?.unlocked));
    }
    if (failed && !this.musicErrorShown) {
      this.musicErrorShown = true;
      this.toast('音乐暂时没有加载出来，可以点声音按钮重试');
    } else if (!failed) {
      this.musicErrorShown = false;
    }
  }

  openPhoto(index) {
    if (!this.revealed || !this.photos.length) return;
    this.focusIndex = Math.max(0, Math.min(this.photos.length - 1, Number(index) || 0));
    this.viewer.show(this.focusIndex, this.photos);
    if (this.music?.state.playing) this.music.setScene('open', { fade: 1.2 });
  }

  stepPhoto(delta) {
    if (!this.viewer?.open) return;
    this.focusIndex = (this.focusIndex + delta + this.photos.length) % this.photos.length;
    this.viewer.show(this.focusIndex, this.photos);
  }

  closePhoto() {
    this.focusIndex = -1;
    this.viewer.close();
  }

  openLetter() {
    if (!this.revealed || !config.letter?.enabled) return;
    this.letter.show();
  }

  closeLetter() {
    this.letter.close();
  }

  onLetterOpen() {
    if (this.music?.state.playing) this.music.setScene('open', { fade: 1.2 });
    else this.startMusic();
  }

  toast(message, duration = 2600) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-open');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('is-open'), duration);
  }

  resizeCanvas(canvas) {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  startSnow() {
    if (!this.snowCanvas || this.reducedMotion) return;
    this.resizeCanvas(this.snowCanvas);
    const count = window.innerWidth < 760 ? 34 : 58;
    this.snow = Array.from({ length: count }, (_, index) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.8,
      speed: 0.008 + Math.random() * 0.018,
      drift: (Math.random() - 0.5) * 0.012,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.18 + Math.random() * 0.48,
      index,
    }));
    const draw = (time) => {
      if (!this.snowCanvas) return;
      const ctx = this.snowCanvas.getContext('2d');
      const width = this.snowCanvas.clientWidth;
      const height = this.snowCanvas.clientHeight;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#f4f0e4';
      for (const flake of this.snow) {
        flake.y += flake.speed / 60;
        flake.x += (flake.drift + Math.sin(time * 0.0004 + flake.phase) * 0.0015) / 60;
        if (flake.y > 1.05) flake.y = -0.05;
        if (flake.x < -0.05) flake.x = 1.05;
        if (flake.x > 1.05) flake.x = -0.05;
        ctx.globalAlpha = flake.alpha;
        ctx.beginPath();
        ctx.arc(flake.x * width, flake.y * height, flake.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      this.raf = requestAnimationFrame(draw);
    };
    this.raf = requestAnimationFrame(draw);
  }

  playMagic() {
    if (!this.magicCanvas) return;
    this.resizeCanvas(this.magicCanvas);
    const ctx = this.magicCanvas.getContext('2d');
    const width = this.magicCanvas.clientWidth;
    const height = this.magicCanvas.clientHeight;
    const start = performance.now();
    const duration = this.reducedMotion ? 500 : 3400;
    const particles = Array.from({ length: this.reducedMotion ? 18 : 90 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      radius: 20 + Math.random() * Math.min(width, height) * 0.22,
      speed: 0.35 + Math.random() * 0.8,
      size: 0.6 + Math.random() * 1.8,
      delay: Math.random() * 500,
      phase: Math.random() * Math.PI * 2,
      i,
    }));
    const frame = (now) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.18;
      for (const particle of particles) {
        const local = Math.max(0, (elapsed - particle.delay) / Math.max(1, duration - particle.delay));
        if (local <= 0) continue;
        const ease = 1 - Math.pow(1 - local, 3);
        const angle = particle.angle + ease * 2.4;
        const radius = particle.radius * (1 - ease) + (particle.i % 3) * 12;
        const x = cx + Math.cos(angle) * radius * 0.7;
        const y = cy + Math.sin(angle) * radius + ease * height * 0.62;
        const alpha = Math.sin(Math.PI * Math.min(1, local)) * 0.8;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = particle.i % 4 === 0 ? '#fff6d8' : '#e8bb6d';
        ctx.beginPath();
        ctx.arc(x, y, particle.size, 0, Math.PI * 2);
        ctx.fill();
        if (particle.i % 7 === 0) {
          ctx.globalAlpha = alpha * 0.25;
          ctx.fillRect(x - 0.5, y - 5, 1, 10);
        }
      }
      ctx.globalAlpha = 1;
      if (elapsed < duration + 300) this.magicRaf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, width, height);
    };
    cancelAnimationFrame(this.magicRaf);
    this.magicRaf = requestAnimationFrame(frame);
  }

  exposeApi() {
    window.__evergreenLite = {
      app: this,
      ready: this.ready,
      mode: 'lite',
      photos: this.photos,
      revealed: () => this.revealed,
      openPhoto: (index) => this.openPhoto(index),
      openLetter: () => this.openLetter(),
      closeLetter: () => this.closeLetter(),
      music: () => this.music?.debugState?.(),
    };
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.magicRaf);
    clearTimeout(this.toastTimer);
    this.viewer?.destroy();
    this.letter?.destroy();
    this.music?.dispose?.();
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

async function start() {
  try {
    if (__PRIVATE_VAULT__) await preparePrivateAccess();
    const app = new LiteGift();
    await app.init();
    await preloadStationery();
  } catch (error) {
    console.error('[evergreen-lite] failed', error);
    const hint = document.getElementById('lite-hint');
    if (hint) hint.textContent = '轻量礼物暂时没有完全加载，请刷新或使用诊断页';
  }
}

start();
