import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { findBrowser } from './browser-path.mjs';
import { ensurePreview } from './preview-server.mjs';

const root = process.cwd();
const outDir = `${root}/shots/v9/faults`;
mkdirSync(outDir, { recursive: true });
const server = await ensurePreview(4173);
const browser = await chromium.launch({ executablePath: findBrowser(), headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const report = { generatedAt: new Date().toISOString(), note: 'Headless fault injection. Real-phone confirmation still required.', checks: [], shots: [] };
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail).slice(0, 600)}` : ''}`);
};
const shot = (page, name) => page.screenshot({ path: `${outDir}/${name}.png` }).then(() => report.shots.push(`${outDir}/${name}.png`));

function contextFor(ua = 'Mozilla/5.0 (Linux; Android 13; PGK110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36') {
  return browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ua });
}

try {
  for (const [mode, handler] of [
    ['404', (route) => route.abort()],
    ['parse-error', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: 'throw new Error("injected parse failure")' })],
    ['timeout', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 16000));
      await route.continue().catch(() => {});
    }],
  ]) {
    const context = await contextFor();
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('**/assets/main-*.js', handler);
    await page.goto(`${server.url}?quality=low`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(13500);
    const state = await page.evaluate(() => ({
      fallback: !document.getElementById('fallback')?.hidden,
      liteHref: document.querySelector('#fallback a[href="./lite.html"]')?.getAttribute('href') || '',
      loading: document.getElementById('loading')?.classList.contains('is-done'),
      title: document.title,
    }));
    check(`main JS ${mode}: poster + independent lite remain`, state.fallback && Boolean(state.liteHref) && state.loading, { ...state, pageErrors });
    await shot(page, `main-js-${mode}`);
    await context.close();
  }

  // All three real forest textures fail. The environment must still show a
  // recognisable forest fallback, not a bare snow field.
  {
    const context = await contextFor();
    const page = await context.newPage();
    await page.route('**/fir-full-photo-*.png', (route) => route.abort());
    await page.route('**/fir-alt-a-*.png', (route) => route.abort());
    await page.route('**/fir-alt-b-*.png', (route) => route.abort());
    await page.goto(`${server.url}?quality=low&adaptive=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(900);
    const forest = await page.evaluate(() => {
      const app = window.__evergreen.app;
      return {
        status: app.environmentV5?.getForestStatus?.(),
        objects: app.environmentV5?.getForestState?.(),
        errors: window.__evergreen.stats().errors,
      };
    });
    check(
      'all forest textures fail: recognisable fallback still visible',
      forest.status && forest.status.full?.fallback === true
        && forest.objects?.every((item) => item.visible && item.materialVisible && item.textureStatus === 'fallback'),
      forest,
    );
    await shot(page, 'all-forest-textures-fail');
    await context.close();
  }

  // Shader compilation failure: the boot must not claim READY_3D with a white
  // canvas; a degraded 3D state or the static card are both explicit states.
  {
    const context = await contextFor();
    const page = await context.newPage();
    await page.goto(`${server.url}?shaderfail=1&quality=low`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreen?.ready === true || document.querySelector('#fallback')?.hidden === false, null, { timeout: 120000 });
    await page.waitForTimeout(700);
    const state = await page.evaluate(() => ({
      ready: window.__evergreen?.ready ?? false,
      bootState: window.__evergreen?.stats?.().bootState ?? 'fallback',
      fallback: !document.getElementById('fallback')?.hidden,
      loading: !document.getElementById('loading')?.classList.contains('is-done'),
      shaderErrors: window.__evergreen?.health?.snapshot?.().shaderErrors ?? null,
    }));
    const explicitState = ['READY_DEGRADED_3D', 'READY_LITE'].includes(state.bootState)
      || (state.fallback && state.bootState === 'fallback');
    check('shader failure: explicit degraded/fallback, never white fake-ready', !state.loading && (explicitState || state.fallback), state);
    await shot(page, 'shader-failure');
    await context.close();
  }

  // WebGL unavailable: the HTML must still produce a poster and a lite entry.
  {
    const context = await contextFor();
    const page = await context.newPage();
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function getContext(type, ...args) {
        if (String(type).startsWith('webgl')) return null;
        return original.call(this, type, ...args);
      };
    });
    await page.goto(`${server.url}?quality=low`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(14000);
    const state = await page.evaluate(() => ({
      fallback: !document.getElementById('fallback')?.hidden,
      lite: Boolean(document.querySelector('#fallback a[href="./lite.html"]')),
      loading: document.getElementById('loading')?.classList.contains('is-done'),
    }));
    check('WebGL unavailable: static poster and lite entry are visible', state.fallback && state.lite && state.loading, state);
    await shot(page, 'webgl-unavailable');
    await context.close();
  }

  // Context loss after a valid boot. Record the real behaviour; this is a
  // known hard case on some Android drivers, so it must be visible in the
  // report instead of being silently claimed as fixed.
  {
    const context = await contextFor();
    const page = await context.newPage();
    await page.goto(`${server.url}?quality=low&adaptive=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
    const before = await page.evaluate(() => window.__evergreen.stats().health);
    const lost = await page.evaluate(() => {
      const gl = window.__evergreen.app.renderer.getContext();
      const ext = gl.getExtension('WEBGL_lose_context');
      if (!ext) return false;
      ext.loseContext();
      window.setTimeout(() => ext.restoreContext(), 500);
      return true;
    });
    await page.waitForTimeout(1800);
    const after = await page.evaluate(() => ({
      health: window.__evergreen.stats().health,
      boot: window.__evergreen.stats().bootState,
      loading: !document.getElementById('loading')?.classList.contains('is-done'),
      fallback: !document.getElementById('fallback')?.hidden,
    }));
    check('context loss: app records the event and stays in an explicit state', lost && after.health.contextLostCount > before.contextLostCount && !after.loading, { lost, before, after });
    await shot(page, 'context-loss');
    await context.close();
  }

  // One photograph fails to decode: the other eleven must remain browsable.
  {
    const context = await contextFor();
    const page = await context.newPage();
    await page.route('**/01-winter-window-*.jpg', (route) => route.abort());
    await page.goto(`${server.url}?quality=low&adaptive=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(800);
    const state = await page.evaluate(() => ({
      loaded: window.__evergreen.stats().loaded,
      photos: window.__evergreen.stats().photos,
      errors: window.__evergreen.stats().errors,
      health: window.__evergreen.stats().health,
    }));
    check('one photo fails: gift boots and records the failed asset', state.photos === 12 && state.errors.some((error) => /photo/i.test(error)), state);
    await shot(page, 'one-photo-fails');
    await context.close();
  }
} finally {
  await browser.close();
  await server.stop();
}

const passed = report.checks.filter((item) => item.pass).length;
const failed = report.checks.length - passed;
report.summary = { total: report.checks.length, passed, failed };
writeFileSync(`${root}/reports/v9-faults.json`, JSON.stringify(report, null, 2));
console.log(`\nV9 faults: ${passed}/${report.checks.length} passed, ${failed} failed`);
if (failed) process.exit(1);
