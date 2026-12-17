import './styles.css';
import './styles-v6.css';
import './styles-v7.css';
import './styles-v9.css';
import './ui/stationery/stationery.css';
import './privacy/vault.css';
import { App } from './App.js';
import { preparePrivateAccess } from './privacy/gate.js';
import { installDiagnostics } from './ui/Diagnostics.js';
import { preloadStationery } from './ui/stationery/preload.js';

installDiagnostics();

async function boot() {
  window.__EVERGREEN_MAIN_LOADED__ = true;
  try {
    // 私密版（构建时检测到 public/private/vault.json）：先解锁，再创建 App。
    // 解锁前页面不创建 App、不渲染照片丝带，也不填充信件。
    if (__PRIVATE_VAULT__) await preparePrivateAccess();
    const app = new App();
    preloadStationery();
    if (import.meta.hot) {
      import.meta.hot.dispose(() => app.destroy());
    }
  } catch (error) {
    console.error('[evergreen] failed to start', error);
    const fallback = document.getElementById('fallback');
    const loading = document.getElementById('loading');
    if (fallback) fallback.hidden = false;
    if (loading) loading.classList.add('is-done');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
