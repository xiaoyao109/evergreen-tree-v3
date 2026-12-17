import { config } from '../config.js';
import { StationerySound } from '../audio/StationerySound.js';
import { trapTabKey } from '../utils/modalFocus.js';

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
      peekTitle: document.querySelector('.env-peek-title'),
      envName: document.getElementById('letter-env-name'),
      envNote: document.getElementById('letter-env-note'),
      envHint: document.getElementById('letter-env-hint'),
      envExcerpt: document.getElementById('letter-env-excerpt'),
      paper: document.getElementById('letter-paper'),
      kicker: document.getElementById('letter-kicker'),
      title: document.getElementById('letter-title'),
      salutation: document.getElementById('letter-salutation'),
      body: document.getElementById('letter-body'),
      closing: document.getElementById('letter-closing'),
      signatureLatin: document.getElementById('letter-signature-latin'),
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
    // 内容引用而不是散落读取全局 config：正式站仍由 config.letter 驱动，
    // 审查脚本可以在真实拆封前替换不同长度的信件，验证 100–1500 字排版。
    this.content = config.letter || {};
    this.sound = new StationerySound();
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    // 捕获阶段监听：焦点即使跑到弹窗外，Esc 仍能合上信，Tab 也会被拉回信笺内部。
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
    this.el.root.inert = true;
    this.el.paper.inert = true;
    this.el.envelope.inert = false;
  }

  get enabled() {
    return Boolean(this.content?.enabled);
  }

  applyTheme() {
    const queryTheme = new URLSearchParams(window.location.search).get('letter');
    const aliases = { ivory: 'evergreen', memoir: 'keepsake' };
    const allowed = new Set(['evergreen', 'midnight', 'keepsake']);
    const requested = aliases[queryTheme] || queryTheme;
    const theme = allowed.has(requested) ? requested : (this.content?.theme || 'evergreen');
    this.el.root.dataset.theme = theme;
    this.applyWordmark(theme);
    return theme;
  }

  applyWordmark(theme) {
    const file = {
      evergreen: 'merry-christmas.svg',
      midnight: 'merry-christmas-decorative-horizontal.svg',
      keepsake: 'merry-christmas-modern.svg',
    }[theme] || 'merry-christmas.svg';
    for (const image of this.el.root.querySelectorAll('.env-wordmark, .paper-wordmark, .env-peek-wordmark')) {
      const current = image.getAttribute('src') || '';
      const inline = window.__EVERGREEN_INLINE_WORDMARKS__?.[file];
      if (inline) image.setAttribute('src', inline);
      else if (!current.startsWith('data:')) image.setAttribute('src', current.replace(/[^/]+$/, file));
    }
  }

  fillContent() {
    const letter = this.content;
    this.el.envKicker.textContent = letter.envelopeKicker || 'EVERGREEN · NOCTURNE';
    this.el.envName.textContent = letter.recipientName || config.recipient || '亲爱的你';
    this.el.envNote.textContent = letter.envelopeNote || '这一封信，想在圣诞夜交给你';
    if (this.el.peekTitle) this.el.peekTitle.textContent = letter.title || '';
    this.el.envExcerpt.replaceChildren();
    for (const paragraph of (letter.paragraphs || []).slice(0, 2)) {
      const p = document.createElement('p');
      p.textContent = paragraph;
      this.el.envExcerpt.appendChild(p);
    }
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
    this.el.signatureLatin.textContent = letter.signatureLatin || '';
    this.el.signatureLatin.hidden = !letter.signatureLatin;
    this.el.signature.textContent = letter.signature || '';
    this.el.date.textContent = letter.date || '';
  }

  setStage(stage) {
    this.stage = stage;
    this.el.root.dataset.stage = stage;
    this.el.root.classList.toggle('is-opening', stage === 'opening');
    this.el.root.classList.toggle('is-reading', stage === 'reading');
    const reading = stage === 'reading';
    if (this.el.paper) this.el.paper.inert = !reading;
    if (this.el.envelope) this.el.envelope.inert = reading;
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
    this.sound.open();
    clearTimeout(this.timer);
    // 1.5s: wax gives way, the flap turns on its fold, the liner is revealed
    // and the cotton paper starts to rise. Reading then takes over without a
    // hard cut. Reduced-motion users get the same state in a single frame.
    this.timer = window.setTimeout(() => {
      if (!this.open) return;
      this.setStage('reading');
      this.el.paper.focus?.({ preventScroll: true });
      this.el.close.focus({ preventScroll: true });
    }, this.reducedMotion ? 30 : 1700);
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
    if (target?.isConnected && typeof target.focus === 'function' && target.getClientRects().length) {
      target.focus({ preventScroll: true });
    }
  }

  destroy() {
    clearTimeout(this.timer);
    this.abort.abort();
    this.close();
  }
}
