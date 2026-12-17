/**
 * 手机可用的独立诊断层。
 *
 * V7 exposed window.__evergreen.stats(), which is useless to a normal phone
 * user in WeChat (no devtools). V8 adds a visible ?diag=1 panel with a copy
 * button and a downloadable JSON report. It is intentionally independent of
 * the 3D scene so it still answers questions when the main app never starts.
 *
 * Privacy: no photo bytes, letter text, precise location or account ids are
 * read here. Only capability, timing, resource status and errors.
 */
const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '9.3.0';
const VERSION_LABEL = `V${VERSION}`;

function browserName(ua) {
  if (/MicroMessenger/i.test(ua)) return 'WeChat';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Safari';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  return 'Unknown';
}

function probeWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return { supported: false, version: 0 };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      supported: true,
      version: gl instanceof WebGL2RenderingContext ? 2 : 1,
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      maxRenderbufferSize: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    };
  } catch (error) {
    return { supported: false, version: 0, error: String(error) };
  }
}

function resourceTiming() {
  try {
    const entries = performance.getEntriesByType('resource');
    return entries.map((item) => ({
      name: item.name.split('/').pop()?.split('?')[0] || '',
      type: item.initiatorType,
      ms: Math.round(item.duration),
      bytes: item.transferSize || 0,
      status: item.responseStatus || null,
    })).filter((item) => /\.(js|css|png|jpg|webp|m4a|woff2?|html)$/i.test(item.name) || item.bytes > 0);
  } catch {
    return [];
  }
}

function navigationTiming() {
  try {
    const nav = performance.getEntriesByType('navigation')[0];
    if (!nav) return null;
    return {
      ttfbMs: Math.round(nav.responseStart),
      htmlMs: Math.round(nav.responseEnd),
      domReadyMs: Math.round(nav.domContentLoadedEventEnd),
      loadMs: Math.round(nav.loadEventEnd),
      transferBytes: nav.transferSize || 0,
    };
  } catch {
    return null;
  }
}

export function installDiagnostics() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('diag') !== '1') return null;

  const earlyErrors = [];
  window.addEventListener('error', (event) => {
    earlyErrors.push({
      type: 'error',
      message: String(event.message || event.error || '').slice(0, 500),
      source: event.filename ? String(event.filename).split('/').pop() : '',
      line: event.lineno || null,
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    earlyErrors.push({ type: 'rejection', message: String(event.reason || '').slice(0, 500) });
  });

  const root = document.createElement('section');
  root.className = 'diag';
  root.id = 'diag';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', `长夜常青 ${VERSION_LABEL} 诊断报告`);
  const standalone = Boolean(window.__EVERGREEN_STANDALONE__);
  root.innerHTML = `
    <div class="diag-shell">
      <header class="diag-head">
        <div>
          <p class="diag-kicker">EVERGREEN · NOCTURNE ${VERSION_LABEL}</p>
          <h2>真机诊断</h2>
        </div>
        <button class="diag-close" type="button" aria-label="关闭诊断">关闭</button>
      </header>
      <p class="diag-note">报告只包含设备能力、资源状态和错误，不包含照片内容、信件正文或定位信息。</p>
      <div class="diag-actions">
        <button class="diag-refresh" type="button">刷新数据</button>
        <button class="diag-copy" type="button">复制报告</button>
        <button class="diag-download" type="button">下载 JSON</button>
        ${standalone ? '' : '<a class="diag-link" href="./diag.html" target="_blank" rel="noopener">独立检测页</a>'}
      </div>
      <pre class="diag-output" id="diag-output">正在读取设备信息…</pre>
    </div>
  `;
  document.body.appendChild(root);

  const output = root.querySelector('#diag-output');
  const close = root.querySelector('.diag-close');
  const refresh = root.querySelector('.diag-refresh');
  const copy = root.querySelector('.diag-copy');
  const download = root.querySelector('.diag-download');
  let latest = null;

  function collect() {
    const app = window.__evergreen?.app;
    const stats = app?.stats?.() || {};
    const canvas = app?.renderer?.domElement || document.getElementById('scene');
    const quality = app?.quality?.snapshot?.() || null;
    let gpu = null;
    try {
      const gl = app?.renderer?.getContext?.();
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        gpu = {
          vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
          renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          version: gl.getParameter(gl.VERSION),
          shading: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
          maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
          contextLost: gl.isContextLost(),
        };
      }
    } catch (error) {
      gpu = { error: String(error) };
    }
    return {
      version: VERSION,
      generatedAt: new Date().toISOString(),
      url: location.href.split('?')[0],
      mode: window.__evergreen?.mode || (app ? app.mode : 'app-not-started'),
      ready: Boolean(window.__evergreen?.ready),
      failureLayer: !app
        ? 'page-startup'
        : (stats.health?.contextLostCount ? 'graphics-context' : (stats.software ? 'software-renderer' : 'none-detected')),
      userAgent: navigator.userAgent,
      browser: browserName(navigator.userAgent),
      isWeChat: /MicroMessenger/i.test(navigator.userAgent),
      language: navigator.language,
      online: navigator.onLine,
      screen: {
        dpr: window.devicePixelRatio || 1,
        viewport: [window.innerWidth, window.innerHeight],
        canvasCss: canvas ? [canvas.clientWidth, canvas.clientHeight] : null,
        canvasBuffer: canvas ? [canvas.width, canvas.height] : null,
        rendererPixelRatio: app?.renderer?.getPixelRatio?.() ?? null,
      },
      webgl: gpu || probeWebGL(),
      quality,
      scene: app ? {
        fps: stats.fps,
        drawCalls: stats.drawCalls,
        triangles: stats.triangles,
        points: stats.points,
        textures: stats.textures,
        programs: stats.programs,
        geometries: stats.geometries,
        treeScheme: stats.treeScheme,
        dpr: stats.dpr,
        size: stats.size,
      } : null,
      forest: app?.environmentV5?.getForestState?.() || null,
      treeTextures: app?.tree?.getTextureSnapshot?.() || null,
      assets: app?.assets?.snapshot?.() || null,
      audio: stats.music || app?.music?.state || null,
      boot: {
        phases: app?.bootPhases || null,
        firstFrameAt: stats.health?.firstFrameAt ?? null,
        loading: stats.loading || null,
      },
      health: stats.health || null,
      navigation: navigationTiming(),
      resources: resourceTiming(),
      errors: [...(earlyErrors || []), ...(stats.errors || [])].slice(-30),
      privacy: 'No photo bytes, letter text, location or account identifiers included.',
    };
  }

  function render() {
    try {
      latest = collect();
      output.textContent = JSON.stringify(latest, null, 2);
    } catch (error) {
      output.textContent = JSON.stringify({
        version: VERSION,
        generatedAt: new Date().toISOString(),
        fatal: String(error),
        userAgent: navigator.userAgent,
        webgl: probeWebGL(),
      }, null, 2);
    }
  }

  async function copyReport() {
    const text = output.textContent || '';
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = '已复制';
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      copy.textContent = '已复制';
    }
    setTimeout(() => { copy.textContent = '复制报告'; }, 1800);
  }

  function downloadReport() {
    const blob = new Blob([output.textContent || ''], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `evergreen-v${VERSION}-diag-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  close.addEventListener('click', () => {
    root.classList.add('is-hidden');
  });
  refresh.addEventListener('click', render);
  copy.addEventListener('click', copyReport);
  download.addEventListener('click', downloadReport);

  render();
  const timer = window.setInterval(render, 1500);
  window.addEventListener('pagehide', () => window.clearInterval(timer), { once: true });
  return { refresh: render, get report() { return latest; } };
}
