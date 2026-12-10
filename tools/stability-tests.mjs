import { chromium } from 'playwright-core';
import { startServer } from './static-server.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.CHROME_PATH || 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const args = [
  '--enable-unsafe-swiftshader',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--ignore-gpu-blocklist',
  '--disable-gpu-watchdog',
];

const server = await startServer(resolve(root, 'dist'), 4387);
const browser = await chromium.launch({ executablePath: chrome, headless: true, args });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') pageErrors.push(message.text());
});

try {
  await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
  await page.evaluate(() => {
    window.__evergreen.freeze();
    window.__evergreen.app.stopLoop();
    window.__evergreen.advance(3.2);
  });

  const memory = () =>
    page.evaluate(() => {
      const info = window.__evergreen.stats();
      return {
        geometries: info.geometries,
        textures: info.textures,
        programs: info.programs,
        drawCalls: info.drawCalls,
        heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
      };
    });

  const initial = await memory();

  // Warm up the focus post-processing path once. A few GPU objects are created
  // lazily on the first bokeh pass; they must stay bounded afterwards.
  await page.evaluate(() => {
    window.__evergreen.focusPhoto(0);
    window.__evergreen.advance(2.6);
  });
  await page.evaluate(() => {
    window.__evergreen.closeFocus();
    window.__evergreen.advance(1.8);
  });

  // The egg path lazily creates its own ring/bead buffers the first time it
  // opens; warm that too so the long loop measures steady state rather than
  // first-use allocation.
  await page.evaluate(() => {
    window.__evergreen.triggerStar();
    window.__evergreen.advance(2.4);
  });
  await page.evaluate(() => {
    window.__evergreen.exitEgg();
    window.__evergreen.advance(1.8);
  });
  const warm = await memory();
  const samples = [warm];

  for (let i = 0; i < 20; i += 1) {
    await page.evaluate((index) => {
      window.__evergreen.focusPhoto(index % 8);
      window.__evergreen.advance(2.6);
    }, i);
    await page.evaluate(() => {
      window.__evergreen.closeFocus();
      window.__evergreen.advance(1.8);
    });
    if (i % 4 === 0) {
      await page.evaluate(() => window.__evergreen.triggerStar());
      await page.evaluate(() => window.__evergreen.advance(2.4));
      await page.evaluate(() => window.__evergreen.exitEgg());
      await page.evaluate(() => window.__evergreen.advance(1.8));
    }
    samples.push(await memory());
  }

  // Rotate and resize repeatedly while the deterministic loop is stopped.
  for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }, { width: 320, height: 568 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await page.evaluate(() => {
      window.__evergreen.resetCamera();
      window.__evergreen.advance(1.2);
    });
  }
  const afterResize = await memory();

  const result = await page.evaluate(() => {
    const app = window.__evergreen.app;
    const canvas = document.getElementById('scene');
    return {
      mode: window.__evergreen.mode,
      errors: [...app.errors],
      stats: window.__evergreen.stats(),
      canvas: { width: canvas.width, height: canvas.height, cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight },
      cameraAspect: app.camera.aspect,
      stage: [document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight],
      destroyed: app.destroyed,
    };
  });

  const stable = samples.every(
    (sample) =>
      sample.geometries <= warm.geometries + 1 &&
      sample.textures <= warm.textures + 1 &&
      sample.programs <= warm.programs + 1,
  );
  const assert = (ok, message, detail = '') => {
    if (!ok) throw new Error(`${message}${detail ? ` :: ${detail}` : ''}`);
    console.log(`ok - ${message}`);
  };

  assert(pageErrors.length === 0, 'no uncaught page errors during 20 focus/egg cycles', pageErrors.join(' | '));
  assert(result.errors.length === 0, 'scene reports no render errors', result.errors.join(' | '));
  assert(stable, 'GPU resources stay bounded across 20 cycles', JSON.stringify({ initial, samples }));
  assert(result.canvas.cssWidth === 1440 && result.canvas.cssHeight === 900, 'final resize returns to desktop size');
  assert(Math.abs(result.cameraAspect - result.stage[0] / result.stage[1]) < 0.01, 'final camera aspect matches stage');
  assert(result.mode === 'idle', 'stability run ends in idle mode');

  // Tear down the app and verify the context-loss path does not throw.
  await page.evaluate(() => window.__evergreen.app.destroy());
  await page.waitForTimeout(80);
  const afterDestroy = await page.evaluate(() => ({
    destroyed: window.__evergreen.app.destroyed,
    canvasContext: Boolean(window.__evergreen.app.renderer.getContext()),
  }));
  assert(afterDestroy.destroyed, 'app.destroy marks the app as destroyed');
  assert(pageErrors.length === 0, 'no page errors during destroy/context loss', pageErrors.join(' | '));

  mkdirSync(resolve(root, 'shots'), { recursive: true });
  writeFileSync(
    resolve(root, 'shots/stability-report.json'),
    JSON.stringify({ initial, samples, afterResize, result, afterDestroy, pageErrors, passes: 8, failures: 0 }, null, 2),
  );
  console.log('stability: 8 checks passed, 0 failed');
} finally {
  await browser.close();
  await server.close();
}

