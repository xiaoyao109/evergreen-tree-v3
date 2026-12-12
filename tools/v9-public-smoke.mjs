import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { findBrowser } from './browser-path.mjs';

const base = 'https://xiaoyao109.github.io/evergreen-tree-v6/v9/';
const outDir = 'shots/v9/public';
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: findBrowser(), headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const report = { generatedAt: new Date().toISOString(), base, note: 'Desktop Chromium with mobile UA and touch emulation; not a physical Honor/WeChat run.', runs: [] };

const runs = [
  {
    name: 'honor-chrome-ua',
    ua: 'Mozilla/5.0 (Linux; Android 14; BVL-N49 Build/HONORBVL-N49) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  },
  {
    name: 'wechat-ua',
    ua: 'Mozilla/5.0 (Linux; Android 14; BVL-N49 Build/HONORBVL-N49) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.50.2700(0x2800323D) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64',
  },
];

try {
  for (const run of runs) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent: run.ua,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const started = Date.now();
    const response = await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const domMs = Date.now() - started;
    let ready = false;
    let state = null;
    try {
      await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 60000 });
      ready = true;
      await page.waitForTimeout(1200);
      state = await page.evaluate(() => window.__evergreen.stats());
    } catch {
      state = await page.evaluate(() => window.__evergreen?.stats?.() ?? null).catch(() => null);
    }
    const readyMs = Date.now() - started;
    const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => ({
      name: entry.name.split('/').pop(),
      ms: Math.round(entry.duration),
      transfer: entry.transferSize,
    })).filter((entry) => /main-|style-|lite-|poster|forest|fir-|\.js|\.css/.test(entry.name)).slice(0, 30));
    await page.screenshot({ path: `${outDir}/${run.name}.png`, fullPage: false });
    report.runs.push({ name: run.name, status: response?.status(), domMs, readyMs, ready, state: state ? {
      bootState: state.bootState,
      errors: state.errors,
      drawCalls: state.drawCalls,
      triangles: state.triangles,
      quality: state.qualityInfo,
      forest: state.forest,
      photos: state.photos,
    } : null, resources, pageErrors: errors });
    console.log(`${ready ? 'PASS' : 'FAIL'} ${run.name} status=${response?.status()} dom=${domMs}ms ready=${readyMs}ms boot=${state?.bootState} dc=${state?.drawCalls} tri=${state?.triangles}`);
    await context.close();
  }

  // Lite and diag are independent public entries; assert they are not 404.
  for (const path of ['lite.html', 'diag.html']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const started = Date.now();
    const response = await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(1200);
    const info = await page.evaluate(() => ({
      title: document.title,
      liteReady: window.__evergreenLite?.ready ?? null,
      revealed: window.__evergreenLite?.revealed ?? null,
      diag: document.body.innerText.slice(0, 200),
    })).catch(() => null);
    await page.screenshot({ path: `${outDir}/${path.replace('.html', '')}.png` });
    report.runs.push({ name: path, status: response?.status(), ms: Date.now() - started, info });
    console.log(`${response?.status() === 200 ? 'PASS' : 'FAIL'} public ${path} status=${response?.status()} ${JSON.stringify(info)?.slice(0, 120)}`);
    await context.close();
  }
} finally {
  await browser.close();
}

writeFileSync('reports/v9-public-smoke.json', JSON.stringify(report, null, 2));
