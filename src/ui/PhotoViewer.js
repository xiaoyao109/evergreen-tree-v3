import { config } from '../config.js';
import { trapTabKey } from '../utils/modalFocus.js';

/**
 * 照片焦点层
 * ---------------------------------------------------------------------------
 * V5 把照片继续放在三维卡片里，焦点相机一靠近，照片占屏面积就受树冠、
 * 卡片尺寸和相机距离三重限制。V6 改成独立的 DOM 照片层：三维场景只负责
 * 背景和灯光散景，人物照片用原始比例、原始色彩清晰呈现。
 *
 * 这样横版、竖版、方形合照都能用 object-fit: contain 完整显示，手机上也
 * 能接近全屏；切换照片只换 DOM 图片，不重建 Three.js 场景，不重播音乐。
 *
 * V9.3 审查修复：弹窗内圈禁 Tab 焦点、焦点外逃时 Esc 仍能关闭；缩略图或
 * 高清图加载失败时明确提示并保留配文与下一张，提供重新加载入口。
 */
export class PhotoViewer {
  constructor({ onPrev, onNext, onClose } = {}) {
    this.el = {
      root: document.getElementById('photo-viewer'),
      image: document.getElementById('viewer-image'),
      figure: document.getElementById('viewer-figure'),
      frame: document.querySelector('.viewer-frame'),
      index: document.getElementById('viewer-index'),
      title: document.getElementById('viewer-title'),
      meta: document.getElementById('viewer-meta'),
      note: document.getElementById('viewer-note'),
      prev: document.getElementById('viewer-prev'),
      next: document.getElementById('viewer-next'),
      close: document.getElementById('viewer-close'),
      counter: document.getElementById('viewer-counter'),
    };
    this.onPrev = onPrev;
    this.onNext = onNext;
    this.onClose = onClose;
    this.photos = [];
    this.index = -1;
    this.open = false;
    this.lastFocus = null;
    this.loadToken = 0;
    this.switchTimer = 0;
    this.imageState = { token: 0, stage: 'idle', thumbLoaded: false };
    this.errorKind = '';
    this.abort = new AbortController();
    this.ensureErrorElement();
    this.bind();
    this.el.root.inert = true;
  }

  ensureErrorElement() {
    if (!this.el.frame) return;
    let box = document.getElementById('viewer-error');
    if (!box) {
      box = document.createElement('div');
      box.className = 'viewer-error';
      box.id = 'viewer-error';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      box.hidden = true;
      box.innerHTML = `
        <p class="viewer-error-title"></p>
        <p class="viewer-error-hint"></p>
        <button class="viewer-retry" type="button">重新加载照片</button>
      `;
      this.el.frame.appendChild(box);
    }
    this.el.error = box;
    this.el.errorTitle = box.querySelector('.viewer-error-title');
    this.el.errorHint = box.querySelector('.viewer-error-hint');
    this.el.retry = box.querySelector('.viewer-retry');
  }

  bind() {
    const signal = this.abort.signal;
    this.el.prev.addEventListener('click', () => this.onPrev?.(), { signal });
    this.el.next.addEventListener('click', () => this.onNext?.(), { signal });
    this.el.close.addEventListener('click', () => this.onClose?.(), { signal });
    this.el.retry?.addEventListener('click', () => this.retryImage(), { signal });

    this.el.image.addEventListener('load', () => {
      if (!this.open) return;
      const state = this.imageState;
      if (!state.current || state.token !== this.loadToken) return;
      if (state.stage === 'thumb') {
        state.thumbLoaded = true;
        return;
      }
      if (state.stage === 'full' || state.stage === 'single') {
        this.clearImageError();
      }
    }, { signal });

    this.el.image.addEventListener('error', () => {
      if (!this.open) return;
      const state = this.imageState;
      if (!state.current || state.token !== this.loadToken) return;
      if (state.stage === 'thumb' || state.stage === 'single') {
        this.showImageError(false, '这张照片暂时没有加载出来', '配文和下一张都还在，可以重新加载或继续浏览。');
      } else if (state.stage === 'full') {
        this.showImageError(true, '高清照片没有加载完整', '当前显示的是缩略图，可以重新加载或继续看下一张。');
      }
    }, { signal });

    // 用捕获阶段监听：即使焦点已经逃到弹窗外，Esc / Tab 仍先由弹窗处理。
    document.addEventListener('keydown', (event) => {
      if (!this.open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.onClose?.();
        return;
      }
      if (event.key === 'Tab') trapTabKey(this.el.root, event);
    }, { signal, capture: true });

    // 手机上横向滑动切换；只处理明显的水平手势，避免和图片纵向滚动打架。
    let start = null;
    this.el.figure.addEventListener(
      'pointerdown',
      (event) => {
        if (event.pointerType === 'mouse') return;
        start = { x: event.clientX, y: event.clientY, id: event.pointerId };
      },
      { signal },
    );
    this.el.figure.addEventListener(
      'pointerup',
      (event) => {
        if (!start || event.pointerId !== start.id) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        start = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx > 0) this.onPrev?.();
          else this.onNext?.();
        }
      },
      { signal },
    );
    this.el.figure.addEventListener(
      'pointercancel',
      () => { start = null; },
      { signal },
    );
  }

  srcFor(url, retry) {
    if (!retry || !url || /^(data:|blob:)/i.test(url)) return url;
    return `${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}`;
  }

  showImageError(soft, title, hint) {
    if (!this.el.error) return;
    if (this.errorKind === 'hard' && soft) return;
    this.errorKind = soft ? 'soft' : 'hard';
    this.el.errorTitle.textContent = title;
    this.el.errorHint.textContent = hint;
    this.el.error.classList.toggle('is-soft', soft);
    this.el.error.hidden = false;
    this.el.figure.classList.add('is-image-error');
    this.el.figure.classList.toggle('is-image-error-hard', !soft);
    this.el.image.classList.remove('is-switching');
    this.el.figure.classList.remove('is-switching');
  }

  clearImageError() {
    this.errorKind = '';
    if (this.el.error) {
      this.el.error.hidden = true;
      this.el.error.classList.remove('is-soft');
    }
    this.el.figure.classList.remove('is-image-error', 'is-image-error-hard');
  }

  retryImage() {
    if (!this.open) return;
    this.render({ animate: false, retry: true });
    this.el.close.focus({ preventScroll: true });
  }

  show(index, photos) {
    if (!photos?.length) return;
    const firstOpen = !this.open;
    this.photos = photos;
    this.index = ((index % photos.length) + photos.length) % photos.length;
    this.open = true;
    if (firstOpen) {
      this.lastFocus = document.activeElement;
      this.el.root.inert = false;
      // Force one style flush after removing inert. Without it, some
      // Chromium/WebView builds keep the opacity transition pending at 0
      // forever (a blank modal even though the DOM says it is open).
      void this.el.root.offsetWidth;
      this.el.root.classList.add('is-open');
      this.el.root.setAttribute('aria-hidden', 'false');
      document.body.classList.add('is-viewing-photo');
      this.el.close.focus({ preventScroll: true });
    }
    this.render({ animate: !firstOpen });
  }

  render({ animate = true, retry = false } = {}) {
    const photo = this.photos[this.index];
    if (!photo) return;
    const token = ++this.loadToken;
    clearTimeout(this.switchTimer);
    this.clearImageError();
    this.imageState = { token, current: true, stage: 'idle', thumbLoaded: false };

    const apply = () => {
      if (token !== this.loadToken) return;
      const initial = photo.thumb || photo.src;
      this.imageState.stage = photo.thumb && photo.thumb !== photo.src ? 'thumb' : 'single';
      this.el.image.dataset.stage = this.imageState.stage;
      this.el.image.src = this.srcFor(initial, retry);
      this.el.image.alt = `${photo.title || '回忆照片'}${photo.monthLabel ? `，${photo.monthLabel}` : ''}${photo.place ? `，${photo.place}` : ''}`;
      const aspect = photo.aspect || 0.8;
      this.el.figure.style.setProperty('--photo-aspect', String(aspect));
      this.el.figure.classList.toggle('is-portrait', aspect < 0.92);
      this.el.figure.classList.toggle('is-square', aspect >= 0.92 && aspect <= 1.12);
      this.el.figure.classList.toggle('is-landscape', aspect > 1.12);
      this.el.root.dataset.month = photo.month ? String(photo.month) : '';
      this.el.index.textContent = String(this.index + 1).padStart(2, '0');
      const monthPrefix = photo.monthLabel ? `${photo.monthLabel} · ` : '';
      this.el.counter.textContent = `${monthPrefix}${String(this.index + 1).padStart(2, '0')} / ${String(this.photos.length).padStart(2, '0')}`;
      this.el.title.textContent = photo.title || config.defaultPhotoTitle;
      const meta = [photo.monthLabel && !photo.date ? photo.monthLabel : '', photo.date, photo.place].filter(Boolean).join(' · ');
      this.el.meta.textContent = meta;
      this.el.meta.hidden = !meta;
      this.el.note.textContent = photo.note || '';
      this.el.note.hidden = !photo.note;
      this.el.prev.disabled = this.photos.length < 2;
      this.el.next.disabled = this.photos.length < 2;
      this.el.image.classList.remove('is-switching');
      this.el.figure.classList.remove('is-switching');
      if (!photo.thumb || photo.thumb === photo.src) return;

      // 缩略图先顶住相框，高清图下载完再替换，避免慢网下出现一块黑色空框。
      const loadFullImage = (fullSrc) => {
        if (!fullSrc) return;
        const full = new Image();
        full.decoding = 'async';
        full.onload = () => {
          if (token !== this.loadToken || !this.open || this.imageState.token !== token) return;
          this.imageState.stage = 'full';
          this.el.image.dataset.stage = 'full';
          this.el.image.src = this.srcFor(fullSrc, retry);
        };
        full.onerror = () => {
          if (token !== this.loadToken || !this.open || this.imageState.token !== token) return;
          if (this.errorKind !== 'hard') {
            this.showImageError(true, '高清照片没有加载完整', '当前显示的是缩略图，可以重新加载或继续看下一张。');
          }
        };
        full.src = this.srcFor(fullSrc, retry);
      };
      const softFailure = () => {
        if (token !== this.loadToken || !this.open || this.imageState.token !== token) return;
        if (this.errorKind !== 'hard') {
          this.showImageError(true, '高清照片没有加载完整', '当前显示的是缩略图，可以重新加载或继续看下一张。');
        }
      };

      if (typeof photo.loadFull === 'function' && !photo.src) {
        // 私密照片：原图在真正打开时才下载并解密，避免一次把全部真照片拉到手机上。
        photo.loadFull().then((fullSrc) => {
          if (token !== this.loadToken || !this.open || this.imageState.token !== token) return;
          loadFullImage(fullSrc);
        }).catch(softFailure);
      } else {
        loadFullImage(photo.src);
      }
    };

    if (!animate) {
      apply();
    } else {
      this.el.image.classList.add('is-switching');
      this.el.figure.classList.add('is-switching');
      this.switchTimer = setTimeout(apply, 180);
    }

    // 预取相邻照片，连续浏览时不会每张都等下载。
    for (const offset of [-1, 1, 2]) {
      const next = this.photos[(this.index + offset + this.photos.length) % this.photos.length];
      if (next && next.src) {
        const image = new Image();
        image.decoding = 'async';
        image.src = next.src;
      }
    }
  }

  next() {
    if (!this.open || this.photos.length < 2) return;
    this.index = (this.index + 1) % this.photos.length;
    this.render();
  }

  prev() {
    if (!this.open || this.photos.length < 2) return;
    this.index = (this.index - 1 + this.photos.length) % this.photos.length;
    this.render();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.loadToken += 1;
    this.imageState = { token: this.loadToken, current: false, stage: 'idle', thumbLoaded: false };
    clearTimeout(this.switchTimer);
    this.clearImageError();
    this.el.root.classList.remove('is-open');
    this.el.root.setAttribute('aria-hidden', 'true');
    this.el.root.inert = true;
    document.body.classList.remove('is-viewing-photo');
    const target = this.lastFocus;
    this.lastFocus = null;
    if (target?.isConnected && typeof target.focus === 'function' && target.getClientRects().length) {
      target.focus({ preventScroll: true });
    }
  }

  get currentIndex() {
    return this.index;
  }

  destroy() {
    this.abort.abort();
    clearTimeout(this.switchTimer);
    this.close();
  }
}