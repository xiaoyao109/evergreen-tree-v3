import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v7', 'loading');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.route('**/fir-tuft-a*', async (route) => { await new Promise((r) => setTimeout(r, 7000)); await route.continue(); });
await page.route('**/fir-tuft-b*', async (route) => { await new Promise((r) => setTimeout(r, 9000)); await route.continue(); });
const timeline = [];
const started = Date.now();
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
for (const at of [400, 1200, 2600]) {
  const delay = at - (Date.now() - started);
  if (delay > 0) await page.waitForTimeout(delay);
  const state = await page.evaluate(() => ({
    loadingVisible: !document.getElementById('loading').classList.contains('is-done'),
    progress: document.getElementById('loading-bar')?.style.width,
    detail: document.getElementById('loading-detail')?.textContent,
    text: document.querySelector('.loading-text')?.textContent,
  }));
  timeline.push({ at, state });
  await page.screenshot({ path: path.join(out, `loading-${at}ms.png`) });
}
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
const readyAt = Date.now() - started;
await page.waitForTimeout(1100);
await page.screenshot({ path: path.join(out, 'first-screen-ready.png') });
const ready = await page.evaluate(() => ({
  mode: window.__evergreen.mode,
  quality: window.__evergreen.stats().quality,
  bootPhases: window.__evergreen.stats().bootPhases,
  treeTextures: window.__evergreen.stats().treeTextures,
  loadingVisible: !document.getElementById('loading').classList.contains('is-done'),
  errors: window.__evergreen.stats().errors,
}));
await writeFile(path.join(root, 'reports', 'v7-loading-test.json'), JSON.stringify({ timeline, readyAt, ready, errors }, null, 2));
console.log(JSON.stringify({ timeline, readyAt, ready, errors }, null, 2));
await browser.close();
