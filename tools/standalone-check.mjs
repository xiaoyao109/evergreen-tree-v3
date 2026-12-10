import { chromium } from 'playwright-core';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const file = `file:///${path.join(ROOT, 'standalone', 'evergreen-tree-v3.html').replace(/\\/g, '/')}`;
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(file, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 60000 });
await page.waitForSelector('#loading.is-done');
await page.evaluate(() => window.__evergreen.triggerStar());
await page.evaluate(() => window.__evergreen.advance(4.8));
await page.waitForTimeout(800);
const result = await page.evaluate(() => window.__evergreen.stats());
await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-standalone.png') });
console.log(JSON.stringify({ act: result.act, visiblePhotos: result.visiblePhotos, loaded: result.loaded, errors, runtimeErrors: result.errors, drawCalls: result.drawCalls, triangles: result.triangles }, null, 2));
await browser.close();
if (result.visiblePhotos !== 8 || errors.length) process.exitCode = 1;
