import { chromium } from 'playwright-core';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const url = 'https://xiaoyao109.github.io/evergreen-tree-v3/';
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--proxy-server=http://127.0.0.1:7897'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const resp = await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(1200);
await page.evaluate(() => window.__evergreen.triggerStar());
await page.evaluate(() => window.__evergreen.advance(4.6));
await page.waitForTimeout(2600);
const s = await page.evaluate(() => window.__evergreen.stats());
await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-preview-live.png') });
console.log(JSON.stringify({ status: resp.status(), title: await page.title(), act: s.act, photos: s.visiblePhotos, loaded: s.loaded, errors, runtimeErrors: s.errors }, null, 2));
await browser.close();
