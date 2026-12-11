import { config } from '../config.js';
import { formatIndex } from '../utils/math.js';

export class UI {
  constructor() {
    this.el = {
      loading: document.getElementById('loading'),
      loadingBar: document.getElementById('loading-bar'),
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
  }

  finishLoading() {
    this.el.loading.classList.add('is-done');
  }

  showFallback() {
    this.el.fallback.hidden = false;
  }

  /**
   * 音乐 UI 只读取 MusicManager 的真实运行状态。
   * 浏览器未解锁时绝不显示“音乐开启”，避免网页说谎。
   */
  setSoundState(state) {
    const playing = Boolean(state?.playing);
    const loading = Boolean(state?.loading);
    this.el.sound.setAttribute('aria-pressed', String(playing));
    this.el.sound.classList.toggle('is-on', playing);
    this.el.sound.classList.toggle('is-loading', loading);
    this.el.soundLabel.textContent = playing ? '音乐开启' : loading ? '正在开启' : '开启声音';

    const showCue = Boolean(
      state?.enabled && !playing && !loading && (state?.blocked || !state?.unlocked),
    );

    this.el.soundCue.hidden = !showCue;
    if (showCue) this.el.soundCue.lastElementChild.textContent = '开启声音，聆听这个圣诞夜';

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
    this.el.a11y.innerHTML = '';
  }
}
