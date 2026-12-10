import { formatIndex } from '../utils/math.js';

export class UI {
  constructor() {
    this.el = {
      loading: document.getElementById('loading'),
      loadingBar: document.getElementById('loading-bar'),
      masthead: document.getElementById('masthead'),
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
      sound: document.getElementById('sound'),
      soundLabel: document.querySelector('.sound-label'),
      toast: document.getElementById('toast'),
      fallback: document.getElementById('fallback'),
      starKey: document.getElementById('star-key'),
      a11y: document.getElementById('a11y-photos'),
      foot: document.getElementById('foot'),
    };
    this.toastTimer = 0;
    this.abort = new AbortController();
    this.lastFocus = null;
    this.el.caption.inert = true;
    this.el.egg.inert = true;
  }

  bind({ onClosePhoto, onCloseEgg, onToggleSound, onStarKey }) {
    const signal = this.abort.signal;
    this.el.capClose.addEventListener('click', () => onClosePhoto?.(), { signal });
    this.el.eggClose.addEventListener('click', () => onCloseEgg?.(), { signal });
    this.el.sound.addEventListener('click', () => onToggleSound?.(), { signal });
    this.el.starKey.addEventListener('click', () => onStarKey?.(), { signal });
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

  setSound(on) {
    this.el.sound.setAttribute('aria-pressed', String(on));
    this.el.soundLabel.textContent = on ? '声音开启' : '声音关闭';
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
    el.egg.classList.add('is-open');
    el.egg.setAttribute('aria-hidden', 'false');
    el.eggClose.focus({ preventScroll: true });
  }

  closeEgg() {
    this.el.egg.classList.remove('is-open');
    this.el.egg.setAttribute('aria-hidden', 'true');
    this.el.egg.inert = true;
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
    // 焦点模式里片尾面板必须让位：它和照片说明都在左侧，
    // 否则「回到树下」会盖住「回到树前」，真实点击会被拦截。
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
