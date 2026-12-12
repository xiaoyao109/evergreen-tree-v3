import './styles.css';
import './styles-v6.css';
import './styles-v7.css';
import './styles-v9.css';
import './ui/stationery/stationery.css';
import { App } from './App.js';
import { installDiagnostics } from './ui/Diagnostics.js';
import { preloadStationery } from './ui/stationery/preload.js';

installDiagnostics();

function boot() {
  window.__EVERGREEN_MAIN_LOADED__ = true;
  try {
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
