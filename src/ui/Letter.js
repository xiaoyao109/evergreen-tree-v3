import { config } from '../config.js';

/**
 * 隐藏信件层。内容全部来自 config.letter，不在代码里写死任何私人日期或经历。
 * 关闭 letter.enabled 后入口和 DOM 都不会出现。
 */
export class Letter {
  constructor({ onClose } = {}) {
    this.el = {
      root: document.getElementById('letter'),
      kicker: document.getElementById('letter-kicker'),
      title: document.getElementById('letter-title'),
      salutation: document.getElementById('letter-salutation'),
      body: document.getElementById('letter-body'),
      closing: document.getElementById('letter-closing'),
      signature: document.getElementById('letter-signature'),
      date: document.getElementById('letter-date'),
      close: document.getElementById('letter-close'),
    };
    this.onClose = onClose;
    this.open = false;
    this.lastFocus = null;
    this.abort = new AbortController();
    this.el.close.addEventListener('click', () => this.onClose?.(), { signal: this.abort.signal });
    this.el.root.addEventListener(
      'click',
      (event) => {
        if (event.target === this.el.root) this.onClose?.();
      },
      { signal: this.abort.signal },
    );
    this.el.root.inert = true;
  }

  get enabled() {
    return Boolean(config.letter?.enabled);
  }

  show() {
    if (!this.enabled || this.open) return;
    const letter = config.letter;
    this.open = true;
    this.lastFocus = document.activeElement;
    this.el.kicker.textContent = letter.kicker || '';
    this.el.title.textContent = letter.title || '';
    this.el.salutation.textContent = letter.salutation || '';
    this.el.body.innerHTML = '';
    for (const paragraph of letter.paragraphs || []) {
      const p = document.createElement('p');
      p.textContent = paragraph;
      this.el.body.appendChild(p);
    }
    this.el.closing.textContent = letter.closing || '';
    this.el.signature.textContent = letter.signature || '';
    this.el.date.textContent = letter.date || '';
    this.el.root.inert = false;
    this.el.root.classList.add('is-open');
    this.el.root.setAttribute('aria-hidden', 'false');
    this.el.close.focus({ preventScroll: true });
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.el.root.classList.remove('is-open');
    this.el.root.setAttribute('aria-hidden', 'true');
    this.el.root.inert = true;
    const target = this.lastFocus;
    this.lastFocus = null;
    if (target?.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  destroy() {
    this.abort.abort();
    this.close();
  }
}
