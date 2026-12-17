import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { findBrowser } from './browser-path.mjs';
import { ensurePreview } from './preview-server.mjs';

/**
 * V9.3 外部审查修复核验（2026-12-17）
 * 针对审查复现的四类问题做真实浏览器回归：
 * 1) Lite 相册/信件焦点圈禁 + 焦点外逃后的 Esc 关闭
 * 2) 照片失败提示（保留配文与下一张）与重试；音乐失败提示与重试
 * 3) 16 张样本读屏标签动态更新
 * 4) 单文件 standalone 离线无 WebGL 时不再出现 lite.html 死链
 * 5) 3D 丢上下文退回静态贺卡后，相册/信件仍盖在贺卡之上
 * 6) 独立诊断页分项显示四项状态，主脚本被拦时不再全绿，版本号统一
 */
const root = process.cwd();
const outDir = resolve(root, 'shots/v9.3/review-fixes');
mkdirSync(outDir, { recursive: true });
const server = await ensurePreview(4173);
const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});
const report = { generatedAt: new Date().toISOString(), checks: [], shots: [], metrics: {} };
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail).slice(0, 700)}` : ''}`);
};
const shot = async (page, name) => {
  const file = resolve(outDir, `${name}.png`);
  await page.screenshot({ path: file });
  report.shots.push(file);
};
const mobile = () => browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 13; PGK110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  offline: false,
});

async function readyLite(page, url = `${server.url}lite.html`) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreenLite?.ready === true, null, { timeout: 30000 });
}

async function revealLite(page) {
  await page.locator('#lite-star').click();
  await page.locator('#lite-ribbon [data-photo-index="0"]').waitFor({ state: 'visible', timeout: 10000 });
}

try {
  // ---- 1. Lite 焦点圈禁 / Esc / 读屏标签 ---------------------------------
  {
    const context = await mobile();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await readyLite(page);
    const aria = await page.evaluate(() => {
      const lite = window.__evergreenLite;
      const original = lite.photos.slice();
      lite.app.photos = Array.from({ length: 16 }, (_, i) => ({ ...original[i % original.length], index: i }));
      lite.app.renderRibbon();
      const dynamic16 = document.getElementById('lite-ribbon').getAttribute('aria-label');
      lite.app.photos = original;
      lite.app.renderRibbon();
      const dynamic12 = document.getElementById('lite-ribbon').getAttribute('aria-label');
      return { dynamic16, dynamic12, fixedText: /十二张/.test(document.documentElement.innerHTML) };
    });
    check('16 张样本：丝带读屏标签跟随真实数量', aria.dynamic16 === '16 张回忆照片' && aria.dynamic12 === `${12} 张回忆照片` && !/十二张回忆照片/.test(aria.dynamic12), aria);

    await revealLite(page);
    await page.locator('#lite-ribbon [data-photo-index="0"]').click();
    await page.waitForSelector('#photo-viewer.is-open', { timeout: 5000 });
    const focusTrace = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      focusTrace.push(await page.evaluate(() => ({
        id: document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName,
        inside: Boolean(document.activeElement?.closest?.('#photo-viewer')),
      })));
    }
    await page.keyboard.press('Shift+Tab');
    const shiftTabInside = await page.evaluate(() => Boolean(document.activeElement?.closest?.('#photo-viewer')));
    check('Lite 相册：Tab / Shift+Tab 焦点始终留在弹窗内', focusTrace.every((item) => item.inside) && shiftTabInside, { focusTrace, shiftTabInside });

    await page.evaluate(() => document.getElementById('lite-star').focus());
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('photo-viewer').classList.contains('is-open'), null, { timeout: 3000 });
    check('Lite 相册：焦点外逃后 Esc 仍关闭相册', true, { activeBeforeEsc: 'lite-star' });

    await page.locator('#lite-ribbon [data-photo-index="0"]').click();
    await page.waitForSelector('#photo-viewer.is-open');
    await page.evaluate(() => document.getElementById('lite-star').focus());
    await page.keyboard.press('Tab');
    const pulledBack = await page.evaluate(() => Boolean(document.activeElement?.closest?.('#photo-viewer')));
    check('Lite 相册：焦点外逃后下一次 Tab 被拉回弹窗', pulledBack);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('photo-viewer').classList.contains('is-open'));

    await page.locator('#lite-letter-open').click();
    await page.waitForSelector('#letter.is-open', { timeout: 5000 });
    const letterInit = await page.evaluate(() => ({
      active: document.activeElement?.id,
      paperInert: document.getElementById('letter-paper').inert,
      envelopeInert: document.getElementById('letter-envelope').inert,
    }));
    const letterTrace = [];
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press('Tab');
      letterTrace.push(await page.evaluate(() => ({
        id: document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName,
        inside: Boolean(document.activeElement?.closest?.('#letter')),
      })));
    }
    check('Lite 信件：信封阶段 Tab 焦点留在弹窗内且信纸 inert', letterInit.active === 'letter-seal' && letterInit.paperInert === true && letterInit.envelopeInert === false && letterTrace.every((item) => item.inside), { letterInit, letterTrace });

    await page.evaluate(() => document.getElementById('lite-star').focus());
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('letter').classList.contains('is-open'), null, { timeout: 3000 });
    check('Lite 信件：焦点外逃后 Esc 仍关闭信件', true);

    await page.locator('#lite-letter-open').click();
    await page.waitForSelector('#letter.is-open');
    await page.locator('#letter-seal').click();
    await page.waitForFunction(() => document.getElementById('letter').dataset.stage === 'reading', null, { timeout: 6000 });
    const readingState = await page.evaluate(() => ({
      active: document.activeElement?.id,
      paperInert: document.getElementById('letter-paper').inert,
      envelopeInert: document.getElementById('letter-envelope').inert,
    }));
    const readingTabInside = [];
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('Tab');
      readingTabInside.push(await page.evaluate(() => Boolean(document.activeElement?.closest?.('#letter'))));
    }
    check('Lite 信件：阅读阶段信纸可聚焦、Tab 仍圈禁', readingState.paperInert === false && readingState.envelopeInert === true && readingTabInside.every(Boolean), { readingState, readingTabInside });
    await page.keyboard.press('Escape');
    check('Lite 焦点回归：无页面脚本错误', errors.length === 0, errors);
    await shot(page, 'lite-focus-tabs');
    await context.close();
  }

  // ---- 2. 照片加载失败提示与重试 ------------------------------------------
  {
    const context = await mobile();
    const page = await context.newPage();
    let firstPhotoRequests = 0;
    await page.route('**/assets/01-winter-window-**', (route) => {
      firstPhotoRequests += 1;
      return route.abort();
    });
    await readyLite(page);
    await revealLite(page);
    await page.locator('#lite-ribbon [data-photo-index="0"]').click();
    await page.waitForSelector('#photo-viewer.is-open');
    await page.waitForSelector('#viewer-error:not([hidden])', { timeout: 5000 });
    const failureState = await page.evaluate(() => {
      const error = document.getElementById('viewer-error');
      return {
        errorTitle: error.querySelector('.viewer-error-title')?.textContent || '',
        errorHint: error.querySelector('.viewer-error-hint')?.textContent || '',
        retryVisible: !error.querySelector('.viewer-retry')?.hidden && Boolean(error.querySelector('.viewer-retry')?.getClientRects().length),
        hardClass: document.getElementById('viewer-figure').classList.contains('is-image-error-hard'),
        title: document.getElementById('viewer-title')?.textContent || '',
        note: document.getElementById('viewer-note')?.textContent || '',
        index: document.getElementById('viewer-index')?.textContent || '',
        nextDisabled: document.getElementById('viewer-next')?.disabled,
      };
    });
    check('照片失败：明确提示、保留配文与下一张', failureState.errorTitle.includes('没有加载出来') && failureState.hardClass && failureState.retryVisible && failureState.title.length > 0 && failureState.note.length > 0 && failureState.index === '01' && failureState.nextDisabled === false, failureState);
    await shot(page, 'lite-photo-failed');
    const beforeRetry = firstPhotoRequests;
    await page.locator('.viewer-retry').click();
    await page.waitForFunction((count) => {
      const error = document.getElementById('viewer-error');
      return !error.hidden && document.querySelectorAll('.viewer-retry').length === 1;
    }, beforeRetry, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
    const afterRetry = firstPhotoRequests;
    const retryErrorVisible = await page.evaluate(() => !document.getElementById('viewer-error').hidden);
    check('照片失败：重试按钮会再次请求并重新给出失败提示', afterRetry > beforeRetry && retryErrorVisible, { beforeRetry, afterRetry, retryErrorVisible });
    await page.locator('#viewer-next').click();
    await page.waitForFunction(() => document.getElementById('viewer-index')?.textContent === '02', null, { timeout: 3000 });
    await page.waitForTimeout(500);
    const nextState = await page.evaluate(() => ({
      index: document.getElementById('viewer-index')?.textContent,
      title: document.getElementById('viewer-title')?.textContent,
      errorHidden: document.getElementById('viewer-error').hidden,
      hardClass: document.getElementById('viewer-figure').classList.contains('is-image-error-hard'),
      loaded: document.getElementById('viewer-image').naturalWidth > 0,
    }));
    check('照片失败：切到下一张恢复正常且错误提示消失', nextState.index === '02' && nextState.errorHidden && !nextState.hardClass && nextState.loaded, nextState);
    await context.close();
  }

  // ---- 3. 音乐失败提示 / 重试 / Lite 只加载当前需要的音轨 -------------------
  {
    const context = await mobile();
    const page = await context.newPage();
    const audioRequests = [];
    page.on('request', (request) => {
      if (/\.m4a(\?|$)/i.test(request.url())) audioRequests.push(request.url());
    });
    await page.route('**/memory-nocturne-*.m4a', (route) => route.abort());
    await readyLite(page);
    await revealLite(page);
    await page.waitForFunction(() => /音乐加载失败/.test(document.getElementById('lite-sound')?.textContent || ''), null, { timeout: 10000 });
    const failed = await page.evaluate(() => ({
      label: document.getElementById('lite-sound')?.textContent || '',
      toast: document.getElementById('toast')?.textContent || '',
      music: window.__evergreenLite.music(),
    }));
    check('音乐失败：按钮显示重试文案并提示用户', failed.label.includes('重试') && failed.toast.includes('重试') && Boolean(failed.music?.error), failed);
    await shot(page, 'lite-music-failed');
    await page.unroute('**/memory-nocturne-*.m4a');
    await page.locator('#lite-sound').click();
    await page.waitForFunction(() => {
      const state = window.__evergreenLite?.music?.();
      return state?.playing === true && /音乐开启/.test(document.getElementById('lite-sound')?.textContent || '');
    }, null, { timeout: 15000 });
    const retried = await page.evaluate(() => ({ label: document.getElementById('lite-sound')?.textContent || '', music: window.__evergreenLite.music() }));
    check('音乐失败：点击重试后恢复播放', retried.music?.playing === true && retried.label === '音乐开启', retried);
    const requested = audioRequests.map((url) => url.split('/').pop());
    report.metrics.audioRequestsOnFailureThenRetry = requested;
    check('Lite 弱网：点星后只请求当前需要的回忆曲，不预先拉另一首', requested.some((name) => /memory-nocturne/.test(name)) && !requested.some((name) => /christmas-nocturne/.test(name)), requested);
    await context.close();
  }

  // ---- 4. 主站：WebGL 上下文丢失退回贺卡后，相册/信件仍在贺卡之上 -----------
  {
    const context = await mobile();
    const page = await context.newPage();
    await page.goto(`${server.url}?quality=low&adaptive=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
    await page.evaluate(() => { window.__evergreen.triggerStar(); window.__evergreen.advance(6.0); });
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__evergreen.focusPhoto(0));
    await page.waitForSelector('#photo-viewer.is-open', { timeout: 5000 });
    await shot(page, 'main-before-context-lost');
    const lost = await page.evaluate(() => {
      const gl = window.__evergreen.app.renderer.getContext();
      const ext = gl.getExtension('WEBGL_lose_context');
      if (!ext) return false;
      ext.loseContext();
      return true;
    });
    await page.waitForFunction(() => {
      const fallback = document.getElementById('fallback');
      const app = window.__evergreen?.app;
      return Boolean(app?.fallbackMode && app?.ready && fallback && !fallback.hidden && fallback.classList.contains('is-card'));
    }, null, { timeout: 25000 });
    await page.waitForTimeout(400);
    const overlay = await page.evaluate(() => {
      const viewer = document.getElementById('photo-viewer');
      const close = document.getElementById('viewer-close');
      const rect = close.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return {
        viewerOpen: viewer.classList.contains('is-open'),
        viewerZ: Number(getComputedStyle(viewer).zIndex),
        fallbackZ: Number(getComputedStyle(document.getElementById('fallback')).zIndex),
        topInsideViewer: Boolean(top?.closest?.('#photo-viewer')),
        mode: window.__evergreen.mode,
      };
    });
    check('丢 WebGL 后：已打开的相册仍盖在静态贺卡之上', lost && overlay.viewerOpen && overlay.viewerZ > overlay.fallbackZ && overlay.topInsideViewer && overlay.mode === 'fallback', overlay);
    await shot(page, 'main-context-lost-viewer');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('photo-viewer').classList.contains('is-open'));
    await page.locator('#static-star').click();
    await page.waitForFunction(() => {
      const album = document.getElementById('static-album');
      return Boolean(album && !album.hidden);
    }, null, { timeout: 6000 });
    await shot(page, 'main-static-card-revealed');
    await page.locator('#static-album').click();
    await page.waitForSelector('#photo-viewer.is-open');
    await page.waitForFunction(() => document.getElementById('viewer-image')?.naturalWidth > 0, null, { timeout: 6000 });
    const albumTop = await page.evaluate(() => {
      const rect = document.getElementById('viewer-close').getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return { inside: Boolean(top?.closest?.('#photo-viewer')), viewerZ: Number(getComputedStyle(document.getElementById('photo-viewer')).zIndex), index: document.getElementById('viewer-index')?.textContent, loaded: document.getElementById('viewer-image')?.naturalWidth > 0 };
    });
    check('静态贺卡：打开相册时相册在贺卡之上', albumTop.inside && albumTop.viewerZ === 40 && albumTop.index === '01' && albumTop.loaded, albumTop);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('photo-viewer').classList.contains('is-open'));
    await page.locator('#static-letter').click();
    await page.waitForSelector('#letter.is-open');
    const letterTop = await page.evaluate(() => {
      const rect = document.getElementById('letter-close').getBoundingClientRect();
      const el = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return {
        letterZ: Number(getComputedStyle(document.getElementById('letter')).zIndex),
        fallbackZ: Number(getComputedStyle(document.getElementById('fallback')).zIndex),
        topInsideLetter: Boolean(el?.closest?.('#letter')),
        stage: document.getElementById('letter').dataset.stage,
      };
    });
    check('静态贺卡：打开信件时信件在贺卡之上', letterTop.letterZ > letterTop.fallbackZ && Boolean(letterTop.topInsideLetter) && ['envelope', 'sealed'].includes(letterTop.stage), letterTop);
    await shot(page, 'main-static-letter');
    await page.keyboard.press('Escape');
    await context.close();
  }

  // ---- 5. 独立诊断页：分项状态与版本统一；拦截主脚本不再全绿 ---------------
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(`${server.url}diag.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const text = document.getElementById('statuses')?.innerText || '';
      return text.includes('页面可达') && text.includes('脚本加载') && text.includes('3D 首帧') && text.includes('发生降级')
        && !/检测中|等待|正在启动/.test(text);
    }, null, { timeout: 55000 });
    await page.waitForFunction(() => document.getElementById('report')?.textContent?.includes('statusSummary'), null, { timeout: 10000 });
    const diag = await page.evaluate(() => ({
      title: document.title,
      kicker: document.querySelector('.kicker')?.textContent || '',
      statuses: document.getElementById('statuses')?.innerText || '',
      probe: JSON.parse(document.getElementById('report')?.textContent || '{}').probe,
      version: JSON.parse(document.getElementById('report')?.textContent || '{}').version,
      project: JSON.parse(document.getElementById('report')?.textContent || '{}').basic?.project,
    }));
    console.log('DIAG NORMAL', JSON.stringify(diag));
    const firstFrameOk = /3D 首帧[\s\S]*?(成功|成功（)/.test(diag.statuses) || /首帧已渲染/.test(diag.statuses);
    check('独立诊断：版本号统一为 9.3.0', diag.title.includes('V9.3.0') && diag.kicker.includes('V9.3.0') && diag.version === '9.3.0' && diag.project.includes('V9.3.0'), { title: diag.title, kicker: diag.kicker, version: diag.version, project: diag.project });
    check('独立诊断：三项静态资源通过时能确认真实 3D 首帧', diag.probe?.kind === '3d' && firstFrameOk && !/发生降级[\s\S]*?(是（|已建议)/.test(diag.statuses), { statuses: diag.statuses, probe: diag.probe });
    await shot(page, 'diag-normal');
    await context.close();
  }
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.route('**/assets/main-*.js', (route) => route.abort());
    await page.goto(`${server.url}diag.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const text = document.getElementById('statuses')?.innerText || '';
      return text.includes('页面可达') && text.includes('脚本加载') && text.includes('3D 首帧') && text.includes('发生降级')
        && !/检测中|等待/.test(text);
    }, null, { timeout: 20000 });
    await page.waitForFunction(() => document.getElementById('report')?.textContent?.includes('statusSummary'), null, { timeout: 10000 });
    const diag = await page.evaluate(() => ({
      statuses: document.getElementById('statuses')?.innerText || '',
      probe: JSON.parse(document.getElementById('report')?.textContent || '{}').probe,
    }));
    console.log('DIAG BLOCKED', JSON.stringify(diag));
    check('独立诊断：主脚本被拦时不再全绿，分项显示脚本失败/首帧未运行/发生降级',
      /页面可达\s*可达/.test(diag.statuses)
        && /脚本加载\s*失败/.test(diag.statuses)
        && /3D 首帧\s*未运行/.test(diag.statuses)
        && /发生降级\s*是/.test(diag.statuses)
        && diag.probe?.kind === 'script-failed',
      diag);
    await shot(page, 'diag-main-script-blocked');
    await context.close();
  }

  // ---- 6. standalone 离线单文件（禁用 WebGL）无 lite.html 死链 --------------
  {
    const soloDir = resolve(root, 'tmp/standalone-solo-20261217');
    mkdirSync(soloDir, { recursive: true });
    const soloFile = resolve(soloDir, 'standalone.html');
    copyFileSync(resolve(root, 'dist/standalone.html'), soloFile);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      offline: true,
    });
    const page = await context.newPage();
    const errors = [];
    const failed = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('requestfailed', (request) => failed.push(request.url().slice(0, 120)));
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function getContext(type, ...args) {
        if (String(type).startsWith('webgl')) return null;
        return original.call(this, type, ...args);
      };
    });
    const url = `file:///${soloFile.replace(/\\/g, '/')}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#fallback.is-card', { timeout: 20000 });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 20000 });
    await page.waitForTimeout(500);
    const links = await page.evaluate(() => ({
      standaloneFlag: Boolean(window.__EVERGREEN_STANDALONE__),
      anchors: Array.from(document.querySelectorAll('#fallback a')).map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') })),
      deadAnchors: Array.from(document.querySelectorAll('a')).filter((a) => /lite\.html|diag\.html/i.test(a.getAttribute('href') || '')).map((a) => a.getAttribute('href')),
      mode: window.__evergreen.stats().mode,
      note: document.querySelector('.static-standalone-note')?.textContent || '',
      stallWebOnly: document.querySelectorAll('[data-stall-web-only]').length,
    }));
    check('standalone 离线无 WebGL：不显示 lite.html / diag.html 死链', links.standaloneFlag && links.mode === 'fallback' && links.deadAnchors.length === 0 && links.anchors.length >= 1 && links.note.includes('已内置') && links.stallWebOnly === 0, links);
    await shot(page, 'standalone-offline-webgl-off');
    await page.locator('#static-star').click();
    await page.locator('#static-album').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('#static-album').click();
    await page.waitForSelector('#photo-viewer.is-open');
    await page.waitForFunction(() => document.getElementById('viewer-image')?.naturalWidth > 0, null, { timeout: 8000 });
    const offlinePhoto = await page.evaluate(() => ({
      title: document.getElementById('viewer-title')?.textContent || '',
      loaded: document.getElementById('viewer-image')?.naturalWidth > 0,
      errorHidden: document.getElementById('viewer-error')?.hidden,
      viewerOpen: document.getElementById('photo-viewer').classList.contains('is-open'),
    }));
    check('standalone 离线无 WebGL：内置相册仍可打开照片', offlinePhoto.viewerOpen && offlinePhoto.loaded && offlinePhoto.errorHidden && offlinePhoto.title.length > 0, offlinePhoto);
    await shot(page, 'standalone-offline-album');
    await page.keyboard.press('Escape');
    await page.locator('#static-letter').click();
    await page.waitForSelector('#letter.is-open');
    const letterOpen = await page.evaluate(() => document.getElementById('letter').dataset.stage);
    check('standalone 离线无 WebGL：内置信件仍可打开', letterOpen === 'envelope', { letterOpen });
    await page.keyboard.press('Escape');
    check('standalone 离线无 WebGL：无页面错误与失败请求', errors.length === 0 && failed.length === 0, { errors, failed });
    await context.close();
  }

  // ---- 7. lite.html 分享封面与元信息 ----------------------------------------
  {
    const meta = await browser.newPage();
    await meta.goto(`${server.url}lite.html`, { waitUntil: 'domcontentloaded' });
    const info = await meta.evaluate(() => ({
      ogImage: document.querySelector('meta[property="og:image"]')?.content || '',
      twitterImage: document.querySelector('meta[name="twitter:image"]')?.content || '',
      ogTitle: document.querySelector('meta[property="og:title"]')?.content || '',
      ariaLabelBeforeJs: '回忆照片',
    }));
    const share = await fetch(`${server.url}lite-share.webp`, { method: 'HEAD' });
    check('Lite 分享封面：og:image / twitter:image 指向独立封面且文件可达', /\/lite-share\.webp$/.test(info.ogImage) && /\/lite-share\.webp$/.test(info.twitterImage) && info.ogTitle.includes('轻量礼物') && share.ok && Number(share.headers.get('content-length') || 1) > 10000, { ...info, shareStatus: share.status, shareType: share.headers.get('content-type') });
    await meta.close();
  }
} finally {
  await browser.close();
  await server.stop();
}

const passed = report.checks.filter((item) => item.pass).length;
const failedCount = report.checks.length - passed;
report.summary = { total: report.checks.length, passed, failed: failedCount };
writeFileSync(resolve(root, 'reports/v9.3-review-fixes.json'), JSON.stringify(report, null, 2));
console.log(`\nV9.3 review fixes: ${passed}/${report.checks.length} passed, ${failedCount} failed`);
if (failedCount) process.exitCode = 1;