import { chromium } from 'playwright-core';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

const root = process.cwd();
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
await page.goto('http://127.0.0.1:5173/?quality=low&adaptive=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.evaluate(() => {
  const gl = window.__evergreen.app.renderer.getContext();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
});
await page.waitForTimeout(450);
await page.screenshot({ path: path.join(root, 'shots', 'v7', 'audit', 'context-recovering.png') });
const recovering = await page.evaluate(() => ({
  fallbackMode: window.__evergreen.app.fallbackMode,
  loadingVisible: !document.getElementById('loading').classList.contains('is-done'),
  detail: document.getElementById('loading-detail')?.textContent,
}));
await page.waitForTimeout(4200);
await page.screenshot({ path: path.join(root, 'shots', 'v7', 'audit', 'context-fallback.png') });
const after = await page.evaluate(() => ({
  fallbackMode: window.__evergreen.app.fallbackMode,
  staticCard: document.querySelector('.fallback.is-card') !== null,
  ready: window.__evergreen.ready,
  health: window.__evergreen.stats().health,
  loadingVisible: !document.getElementById('loading').classList.contains('is-done'),
  action: document.querySelector('.static-star')?.textContent?.trim(),
}));
await page.click('#static-star').catch(() => {});
await page.waitForTimeout(600);
const magic = await page.evaluate(() => ({
  magic: document.querySelector('.fallback')?.classList.contains('is-magic'),
  hint: document.getElementById('static-hint')?.textContent,
}));
await writeFile(path.join(root, 'reports', 'v7-audit', 'v7-context-test.json'), JSON.stringify({ recovering, after, magic, errors }, null, 2));
console.log(JSON.stringify({ recovering, after, magic, errors }, null, 2));
await browser.close();
