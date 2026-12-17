import { config } from '../config.js';
import { formatIndex } from '../utils/math.js';

export class UI {
  constructor() {
    this.el = {
      loading: document.getElementById('loading'),
      loadingBar: document.getElementById('loading-bar'),
      loadingTrack: document.querySelector('.loading-track'),
      loadingDetail: document.getElementById('loading-detail'),
      masthead: document.getElementById('masthead'),
      eyebrow: document.getElementById('masthead-eyebrow'),
      title: document.getElementById('masthead-title'),
      lede: document.getElementById('masthead-lede'),
      hint: document.getElementById('hint'),
      caption: document.getElementById('caption'),
      capIndex: document.getElementById('cap-index'),
      capTitle: document.getElementById('cap-title'),
      capDate: document.getElementById('cap-date'),
      capNote: document.getElementById('cap-note'),
      capClose: document.getElementById('cap-close'),
      egg: document.getElementById('egg'),
      eggClose: document.getElementById('egg-close'),
      eggLines: Array.from(document.querySelectorAll('.egg-line')),
      eggSign: document.querySelector('.egg-sign'),
      letterOpen: document.getElementById('letter-open'),
      sound: document.getElementById('sound'),
      soundLabel: document.querySelector('.sound-label'),
      soundCue: document.getElementById('sound-cue'),
      volume: document.getElementById('volume'),
      toast: document.getElementById('toast'),
      fallback: document.getElementById('fallback'),
      starKey: document.getElementById('star-key'),
      a11y: document.getElementById('a11y-photos'),
      foot: document.getElementById('foot'),
      footMark: document.getElementById('foot-mark'),
    };
    this.toastTimer = 0;
    this.abort = new AbortController();
    this.lastFocus = null;
    this.el.caption.inert = true;
    this.el.egg.inert = true;
    this.applyContent(config);
  }

  applyContent(content) {
    document.title = `${content.title} · Evergreen Nocturne`;
    this.el.eyebrow.textContent = content.eyebrow;
    this.el.title.textContent = content.title;
    this.el.lede.textContent = content.subtitle;
    this.el.footMark.textContent = content.footer;
    this.el.letterOpen.textContent = content.letter?.hint || '还有一封信';
    this.el.letterOpen.hidden = !content.letter?.enabled;
    this.el.hint.textContent = content.star?.hint || '点亮树顶的星';
  }

  bind({ onClosePhoto, onCloseEgg, onToggleSound, onVolume, onStarKey, onOpenLetter }) {
    const signal = this.abort.signal;
    this.el.capClose.addEventListener('click', () => onClosePhoto?.(), { signal });
    this.el.eggClose.addEventListener('click', () => onCloseEgg?.(), { signal });
    this.el.sound.addEventListener('click', () => onToggleSound?.(), { signal });
    this.el.soundCue.addEventListener('click', () => onToggleSound?.(), { signal });
    this.el.volume.addEventListener('input', (event) => onVolume?.(Number(event.target.value)), { signal });
    this.el.starKey.addEventListener('click', () => onStarKey?.(), { signal });
    this.el.letterOpen.addEventListener('click', () => onOpenLetter?.(), { signal });
  }

  setLoading(progress) {
    const pct = Math.round(progress * 100);
    this.el.loadingBar.style.width = `${pct}%`;
    this.el.loadingTrack?.classList.toggle('is-busy', progress > 0.58 && progress < 1);
  }

  setLoadingDetail(text) {
    if (this.el.loadingDetail) this.el.loadingDetail.textContent = text || '';
  }

  finishLoading() {
    this.el.loading.classList.add('is-done');
    // 让海报先淡出，再把直播 UI 接回来，避免两层标题叠在一起。
    window.setTimeout(() => document.body.classList.remove('is-booting'), 1050);
  }

  showRecovering() {
    document.body.classList.add('is-booting');
    this.el.loading.classList.remove('is-done');
    this.setLoading(0.34);
    this.setLoadingDetail('画面暂时中断，正在恢复这一夜的光');
  }

  hideRecovering() {
    this.el.loading.classList.add('is-done');
    window.setTimeout(() => document.body.classList.remove('is-booting'), 1050);
  }

  showFallback() {
    this.el.fallback.hidden = false;
  }

  /**
   * Non-blocking compatibility offer for a phone that has stayed below the
   * 3D budget for a long time. The user keeps control: no silent reload, no
   * lost music, no fake "already compatible" state.
   */
  showCompatibilityPrompt(reason = '', onAccept = null) {
    if (document.getElementById('compat-prompt')) return;
    const prompt = document.createElement('aside');
    prompt.id = 'compat-prompt';
    prompt.className = 'compat-prompt';
    prompt.setAttribute('role', 'status');
    prompt.innerHTML = `
      <p class="compat-kicker">为了让这封信完整抵达</p>
      <p class="compat-copy">${reason ? `${String(reason)}。` : ''}当前 3D 场景对这台手机负担较重，可以换成同样完整的轻量礼物。</p>
      <div class="compat-actions">
        <button type="button" data-compat-accept>打开轻量版</button>
        <button type="button" data-compat-dismiss>继续看 3D</button>
      </div>
    `;
    const stage = document.getElementById('stage') || document.body;
    stage.appendChild(prompt);
    prompt.querySelector('[data-compat-accept]')?.addEventListener('click', () => {
      prompt.remove();
      onAccept?.();
    });
    prompt.querySelector('[data-compat-dismiss]')?.addEventListener('click', () => prompt.remove());
  }

  /**
   * WebGL 不可用时的静态贺卡。它不是“浏览器不支持”的告示牌：
   * 背景是同一套场景的高保真渲染图，仍可点星、听两首 BGM、看完整相册和信。
   */
  showStaticCard({ onStar, onPhoto, onOpenLetter, onToggleSound } = {}) {
    const letter = config.letter || {};
    const blessing = config.blessing || '愿这一夜的光，留到很远的以后。';
    const base = import.meta.env.BASE_URL || '/';
    const staticSrc = window.__EVERGREEN_STATIC_SCENE__ || `${base}fallback-scene.webp`;
    const standalone = Boolean(window.__EVERGREEN_STANDALONE__);
    this.el.fallback.hidden = false;
    this.el.fallback.classList.add('is-card');
    this.el.fallback.innerHTML = `
      <img class="static-scene" src="${staticSrc}" alt="雪夜里的常青圣诞树" />
      <div class="static-snow" aria-hidden="true"></div>
      <div class="static-veil" aria-hidden="true"></div>
      <div class="static-content">
        <p class="eyebrow">${config.eyebrow || 'EVERGREEN · NOCTURNE'}</p>
        <h1>${config.title || '长夜常青'}</h1>
        <p class="static-lede">${config.subtitle || '一棵属于你的圣诞树'}</p>
        <p class="static-blessing">${blessing}</p>
        <button class="static-star" id="static-star" type="button" aria-label="点亮树顶的星">
          <span aria-hidden="true">✦</span>
          <b>点亮树顶的星</b>
        </button>
        <p class="static-hint" id="static-hint">轻触星星，让这个圣诞夜亮起来</p>
        <div class="static-actions">
          <button id="static-album" type="button" hidden>打开回忆相册</button>
          ${letter.enabled ? '<button id="static-letter" type="button" hidden>还有一封信</button>' : ''}
          <button id="static-sound" type="button">开启声音</button>
        </div>
        <p class="static-foot">MERRY CHRISTMAS &middot; ${config.year || '2026'}</p>
        <p class="static-links">
          ${standalone
            ? '<span class="static-standalone-note">离线单文件 · 相册与信已内置</span><span aria-hidden="true">·</span>'
            : '<a href="./lite.html">轻量版礼物</a><span aria-hidden="true">·</span>'}
          <a href="?diag=1">查看诊断</a>
        </p>
      </div>
    `;
    document.getElementById('static-star')?.addEventListener('click', () => onStar?.());
    document.getElementById('static-album')?.addEventListener('click', () => onPhoto?.(0));
    document.getElementById('static-letter')?.addEventListener('click', () => onOpenLetter?.());
    document.getElementById('static-sound')?.addEventListener('click', () => onToggleSound?.());
  }

  playStaticMagic() {
    const card = this.el.fallback;
    if (!card) return;
    card.classList.remove('is-magic');
    // 强制重启动画，连续点击星星时仍有反馈，但不会堆积计时器。
    void card.offsetWidth;
    card.classList.add('is-magic');
    const hint = document.getElementById('static-hint');
    if (hint) hint.textContent = '金色星尘正沿着树冠落下来';
    // Keep the surprise: the album and letter stay hidden until the star is
    // actually touched. A returning visitor can reveal them again with one tap.
    clearTimeout(this.staticRevealTimer);
    this.staticRevealTimer = setTimeout(() => {
      const album = document.getElementById('static-album');
      const letter = document.getElementById('static-letter');
      if (album) album.hidden = false;
      if (letter) letter.hidden = false;
      if (hint) hint.textContent = '轻触照片，慢慢看这一晚的回忆';
    }, 1150);
    clearTimeout(this.staticMagicTimer);
    this.staticMagicTimer = setTimeout(() => {
      card.classList.remove('is-magic');
    }, 5200);
  }

  /**
   * 音乐 UI 只读取 MusicManager 的真实运行状态。
   * 浏览器未解锁时绝不显示“音乐开启”，避免网页说谎。
   */
  setSoundState(state) {
    const playing = Boolean(state?.playing);
    const loading = Boolean(state?.loading);
    const failed = Boolean(state?.error) && !playing && !loading;
    const label = playing ? '音乐开启' : loading ? '正在开启' : failed ? '音乐加载失败 · 重试' : '开启声音';
    this.el.sound.setAttribute('aria-pressed', String(playing));
    this.el.sound.classList.toggle('is-on', playing);
    this.el.sound.classList.toggle('is-loading', loading);
    this.el.sound.classList.toggle('is-error', failed);
    this.el.soundLabel.textContent = label;

    const showCue = Boolean(
      state?.enabled && !playing && !loading && !failed && (state?.blocked || !state?.unlocked),
    );

    this.el.soundCue.hidden = !showCue;
    if (showCue) this.el.soundCue.lastElementChild.textContent = '开启声音，聆听这个圣诞夜';

    const staticSound = document.getElementById('static-sound');
    if (staticSound) {
      staticSound.textContent = failed ? '音乐加载失败 · 重试' : label;
      staticSound.setAttribute('aria-pressed', String(playing));
      staticSound.classList.toggle('is-error', failed);
    }

    if (state && Number.isFinite(state.volume)) {
      const value = String(Math.round(state.volume * 100) / 100);
      if (this.el.volume.value !== value) this.el.volume.value = value;
    }
  }

  setHint(text) {
    this.el.hint.textContent = text;
  }

  hideMasthead() {
    this.el.masthead.style.opacity = '0';
    this.el.masthead.style.transform = 'translateY(-8px)';
  }

  openCaption(photo, total) {
    const el = this.el;
    this.lastFocus = document.activeElement;
    el.caption.inert = false;
    el.capIndex.textContent = formatIndex(photo.index, total);
    el.capTitle.textContent = photo.title;
    el.capDate.textContent = photo.date || '';
    el.capNote.textContent = photo.note || '';
    el.capDate.style.display = photo.date ? '' : 'none';
    el.capNote.style.display = photo.note ? '' : 'none';
    el.caption.classList.add('is-open');
    el.caption.setAttribute('aria-hidden', 'false');
    el.capClose.focus({ preventScroll: true });
  }

  closeCaption() {
    this.el.caption.classList.remove('is-open');
    this.el.caption.setAttribute('aria-hidden', 'true');
    this.el.caption.inert = true;
    this.restoreFocus();
  }

  openEgg(star) {
    const el = this.el;
    this.lastFocus = document.activeElement;
    el.egg.inert = false;
    const lines = el.eggLines;
    if (lines[0]) lines[0].textContent = star.lines?.[0] || '';
    if (lines[1]) lines[1].textContent = star.lines?.[1] || '';
    if (el.eggSign) el.eggSign.textContent = star.signature || '';
    el.letterOpen.hidden = !config.letter?.enabled;
    el.egg.classList.add('is-open');
    el.egg.setAttribute('aria-hidden', 'false');
    el.eggClose.focus({ preventScroll: true });
  }

  closeEgg() {
    this.el.egg.classList.remove('is-open');
    this.el.egg.setAttribute('aria-hidden', 'true');
    this.el.egg.inert = true;
    this.el.letterOpen.hidden = true;
    this.restoreFocus();
  }

  restoreFocus() {
    const target = this.lastFocus;
    this.lastFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  toast(message, duration = 2600) {
    const el = this.el.toast;
    el.textContent = message;
    el.classList.add('is-open');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('is-open'), duration);
  }

  buildA11y(photos, onSelect) {
    const wrap = this.el.a11y;
    wrap.innerHTML = '';
    photos.forEach((photo, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `打开照片 ${i + 1}：${photo.title}`;
      button.addEventListener('click', () => onSelect(i));
      wrap.appendChild(button);
    });
  }

  setStarKeyVisible(visible) {
    this.el.starKey.style.display = visible ? '' : 'none';
  }

  setFocusModeUI(focused) {
    this.el.masthead.style.opacity = focused ? '0' : '';
    this.el.masthead.style.transform = focused ? 'translateY(-8px)' : '';
    this.el.foot.style.opacity = focused ? '0' : '';
    this.el.hint.style.opacity = focused ? '0' : '';
    this.el.starKey.style.display = focused ? 'none' : '';
    const eggOpen = this.el.egg.classList.contains('is-open');
    this.el.egg.style.opacity = focused ? '0' : '';
    this.el.egg.style.pointerEvents = focused ? 'none' : '';
    this.el.egg.inert = focused ? true : !eggOpen;
  }

  destroy() {
    this.abort.abort();
    clearTimeout(this.toastTimer);
    clearTimeout(this.staticMagicTimer);
    clearTimeout(this.staticRevealTimer);
    this.el.a11y.innerHTML = '';
  }
}
