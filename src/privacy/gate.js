import { detectPrivateVault, VaultError } from './vault.js';
import { setPrivateContent } from './contentStore.js';
import { trapTabKey } from '../utils/modalFocus.js';

/**
 * 私密版解锁门
 * ---------------------------------------------------------------------------
 * 构建时检测到 public/private/vault.json 才会启用。页面在解锁前不会初始化
 * App 或 Lite，因此 DOM 里没有私人照片、标题配文或信件；解锁成功后先解密
 * 缩略图与清单，再关闭这扇门并启动礼物。
 */
export async function preparePrivateAccess() {
  if (window.__EVERGREEN_STANDALONE__) return false;

  let vault;
  try {
    vault = await detectPrivateVault();
  } catch (error) {
    const gate = new UnlockGate();
    gate.mount();
    gate.showFatal(error instanceof VaultError ? error.message : '加密内容暂时无法读取，请刷新页面后再试。');
    return new Promise(() => {});
  }

  const gate = new UnlockGate();
  gate.mount();
  gate.focus();

  // 每个暗号尝试都复用同一个已加载的公开元数据；真正校验在 GCM 解密清单时完成。
  // 解锁成功后由 gate 调用 onSubmit 的完成/失败回调。
  for (;;) {
    const passphrase = await gate.waitForSubmit();
    gate.setBusy('正在解开回忆…');
    try {
      const manifest = await vault.unlock(passphrase);
      gate.setBusy('正在把照片轻轻摆好…');
      const photos = await vault.buildPhotos();
      setPrivateContent({ vault, manifest, photos, letter: manifest.letter });
      await gate.close();
      return true;
    } catch (error) {
      if (error instanceof VaultError && error.code === 'wrong-passphrase') {
        gate.fail('暗号不对，再想一想。');
      } else if (error instanceof VaultError && error.code === 'network') {
        gate.fail('加密内容没有读完整，请检查网络后再试一次。');
      } else if (error instanceof VaultError && error.code === 'insecure-context') {
        gate.fail(error.message);
      } else {
        gate.fail('暂时无法解开这份礼物，请稍后再试。');
      }
    }
  }
}

export class UnlockGate {
  constructor() {
    this.busy = false;
    this.closed = false;
    this.resolveSubmit = null;
    this.siblings = [];
    this.previousInert = [];
    this.el = {};
  }

  mount() {
    const root = document.createElement('div');
    root.className = 'vault-gate';
    root.id = 'vault-gate';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'vault-gate-title');
    root.setAttribute('aria-describedby', 'vault-gate-lede');
    root.innerHTML = `
      <div class="vault-gate-sky" aria-hidden="true">
        <span class="vault-gate-halo"></span>
        <span class="vault-gate-star vault-gate-star-a"></span>
        <span class="vault-gate-star vault-gate-star-b"></span>
        <span class="vault-gate-star vault-gate-star-c"></span>
        <span class="vault-gate-star vault-gate-star-d"></span>
        <span class="vault-gate-ground"></span>
      </div>
      <section class="vault-gate-card">
        <p class="vault-gate-kicker">EVERGREEN · NOCTURNE</p>
        <div class="vault-gate-seal" aria-hidden="true"><span>✦</span></div>
        <h1 class="vault-gate-title" id="vault-gate-title">长夜常青</h1>
        <p class="vault-gate-lede" id="vault-gate-lede">这份礼物只留给一个人。<br>输入只有你们知道的暗号，灯才会亮。</p>
        <form class="vault-gate-form" id="vault-gate-form" novalidate>
          <label class="vault-gate-label" for="vault-gate-input">暗号</label>
          <input class="vault-gate-input" id="vault-gate-input" name="passphrase" type="password"
            inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
            placeholder="输入暗号" aria-describedby="vault-gate-error" />
          <button class="vault-gate-submit" id="vault-gate-submit" type="submit">打开礼物</button>
        </form>
        <p class="vault-gate-error" id="vault-gate-error" role="alert" aria-live="polite"></p>
        <p class="vault-gate-foot">回忆与信只在你的设备上解密</p>
      </section>`;
    document.body.appendChild(root);
    document.body.classList.add('has-vault-gate');

    this.root = root;
    this.el = {
      form: root.querySelector('#vault-gate-form'),
      input: root.querySelector('#vault-gate-input'),
      submit: root.querySelector('#vault-gate-submit'),
      error: root.querySelector('#vault-gate-error'),
      lede: root.querySelector('#vault-gate-lede'),
      card: root.querySelector('.vault-gate-card'),
    };

    // 解锁前把同一层里的其他内容标记 inert，键盘和读屏都不会跑到背景页面。
    this.siblings = Array.from(document.body.children).filter((node) => (
      node !== root && !['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE'].includes(node.tagName)
    ));
    this.previousInert = this.siblings.map((node) => node.inert);
    this.siblings.forEach((node) => { node.inert = true; });

    this.el.form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (this.busy) return;
      const value = this.el.input.value.trim();
      if (!value) {
        this.el.error.textContent = '先输入暗号。';
        this.el.input.focus();
        return;
      }
      this.busy = true;
      this.el.error.textContent = '';
      const resolve = this.resolveSubmit;
      this.resolveSubmit = null;
      resolve?.(value);
    });

    root.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') trapTabKey(root, event);
    });
  }

  focus() {
    window.setTimeout(() => this.el.input?.focus(), 40);
  }

  waitForSubmit() {
    if (!this.resolveSubmit) this.busy = false;
    return new Promise((resolve) => {
      this.resolveSubmit = resolve;
    });
  }

  setBusy(label) {
    this.busy = true;
    this.root.classList.add('is-busy');
    this.root.setAttribute('aria-busy', 'true');
    this.el.input.disabled = true;
    this.el.submit.disabled = true;
    this.el.submit.textContent = label || '正在解开…';
    this.el.error.textContent = '';
  }

  fail(message) {
    this.busy = false;
    this.root.classList.remove('is-busy');
    this.root.removeAttribute('aria-busy');
    this.el.input.disabled = false;
    this.el.submit.disabled = false;
    this.el.submit.textContent = '打开礼物';
    this.el.error.textContent = message;
    this.el.input.value = '';
    this.el.input.focus();
    this.root.classList.remove('is-shaking');
    // 重新触发一次抖动动画，让错误反馈明确但不刺眼。
    void this.root.offsetWidth;
    this.root.classList.add('is-shaking');
  }

  showFatal(message) {
    this.root.classList.add('is-fatal');
    this.root.setAttribute('aria-busy', 'false');
    this.el.form.hidden = true;
    this.el.lede.textContent = '加密内容暂时没有读出来。';
    this.el.error.textContent = message;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'vault-gate-submit vault-gate-retry';
    retry.textContent = '重新加载';
    retry.addEventListener('click', () => window.location.reload());
    this.el.form.insertAdjacentElement('afterend', retry);
    retry.focus();
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.root.classList.add('is-leaving');
    this.root.setAttribute('aria-busy', 'false');
    await new Promise((resolve) => window.setTimeout(resolve, 460));
    this.root.remove();
    document.body.classList.remove('has-vault-gate');
    this.siblings.forEach((node, index) => {
      node.inert = Boolean(this.previousInert[index]);
    });
  }
}