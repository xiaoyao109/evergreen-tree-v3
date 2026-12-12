import { config } from '../config.js';

/**
 * 私人信笺
 * ---------------------------------------------------------------------------
 * 三个阶段：信封 -> 拆封 -> 阅读。所有私人内容来自 config.letter，动画和
 * 主题只负责“怎么交到对方手里”。信封不是一张弹窗图：它有后片、内页、
 * 前片、翻盖和火漆五层，拆开时内页先抽出，信纸再展开。
 */
export class Letter {
  constructor({ onClose, onOpen } = {}) {
    this.el = {
      root: document.getElementById('letter'),
      stage: document.querySelector('.letter-stage'),
      envelope: document.getElementById('letter-envelope'),
      seal: document.getElementById('letter-seal'),
      envKicker: document.getElementById('letter-env-kicker'),
      envName: document.getElementById('letter-env-name'),
      envNote: document.getElementById('letter-env-note'),
      envHint: document.getElementById('letter-env-hint'),
      paper: document.getElementById('letter-paper'),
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
    this.onOpen = onOpen;
    this.open = false;
    this.stage = 'closed';
    this.lastFocus = null;
    this.timer = 0;
    this.abort = new AbortController();
    const signal = this.abort.signal;

    this.el.close.addEventListener('click', () => this.onClose?.(), { signal });
    this.el.envelope.addEventListener('click', (event) => {
      // A click anywhere on the envelope is a valid, forgiving target. Users
      // should not have to hit a 40 px wax seal on a phone in the dark.
      if (event.target.closest('.env-seal') || event.target.closest('.letter-envelope')) {
        this.openEnvelope();
      }
    }, { signal });
    this.el.envelope.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.openEnvelope();
      }
    }, { signal });
    this.el.root.addEventListener('click', (event) => {
      if (event.target === this.el.root || event.target.classList.contains('letter-backdrop')) {
        this.onClose?.();
      }
    }, { signal });
    window.addEventListener('keydown', (event) => {
      if (this.open && event.key === 'Escape') this.onClose?.();
    }, { signal });
    this.el.root.inert = true;
  }

  get enabled() {
    return Boolean(config.letter?.enabled);
  }

  applyTheme() {
    const queryTheme = new URLSearchParams(window.location.search).get('letter');
    const allowed = new Set(['ivory', 'midnight', 'memoir']);
    const theme = allowed.has(queryTheme) ? queryTheme : (config.letter?.theme || 'ivory');
    this.el.root.dataset.theme = theme;
    return theme;
  }

  fillContent() {
    const letter = config.letter;
    this.el.envKicker.textContent = letter.kicker || 'A LETTER FOR YOU';
    this.el.envName.textContent = letter.recipientName || config.recipient || '亲爱的你';
    this.el.envNote.textContent = letter.envelopeNote || '这一封信，想在圣诞夜交给你';
    this.el.envHint.textContent = letter.envelopeHint || '轻触火漆 · 拆开这封信';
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
  }

  setStage(stage) {
    this.stage = stage;
    this.el.root.dataset.stage = stage;
    this.el.root.classList.toggle('is-opening', stage === 'opening');
    this.el.root.classList.toggle('is-reading', stage === 'reading');
  }

  show() {
    if (!this.enabled || this.open) return;
    this.fillContent();
    this.applyTheme();
    this.open = true;
    this.lastFocus = document.activeElement;
    this.setStage('envelope');
    this.el.root.inert = false;
    this.el.root.classList.add('is-open');
    this.el.root.setAttribute('aria-hidden', 'false');
    this.el.paper.scrollTop = 0;
    this.el.seal.focus({ preventScroll: true });
    this.onOpen?.();
  }

  openEnvelope() {
    if (!this.open || this.stage !== 'envelope') return;
    this.setStage('opening');
    this.el.root.classList.add('is-sealed-break');
    clearTimeout(this.timer);
    // 1.05s: the flap folds back and the letter edge appears. The paper then
    // takes over without a hard cut.
    this.timer = window.setTimeout(() => {
      if (!this.open) return;
      this.setStage('reading');
      this.el.paper.focus?.({ preventScroll: true });
      this.el.close.focus({ preventScroll: true });
    }, 1120);
  }

  close() {
    if (!this.open) return;
    this.open = false;
    clearTimeout(this.timer);
    this.setStage('closed');
    this.el.root.classList.remove('is-open', 'is-sealed-break');
    this.el.root.setAttribute('aria-hidden', 'true');
    this.el.root.inert = true;
    const target = this.lastFocus;
    this.lastFocus = null;
    if (target?.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  destroy() {
    clearTimeout(this.timer);
    this.abort.abort();
    this.close();
  }
}
