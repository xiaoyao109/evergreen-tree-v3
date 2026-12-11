import { chromium } from 'playwright-core';
import path from 'node:path';

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
await page.goto('http://127.0.0.1:4173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.waitForTimeout(2200);
await page.screenshot({ path: path.join('docs/images', 'v7-compare-sealed.png') });
await page.evaluate(() => window.__evergreen.triggerStar());
await page.waitForFunction(() => window.__evergreen.act === 'open', null, { timeout: 30000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join('docs/images', 'v7-compare-open.png') });
console.log(await page.evaluate(() => ({ act: window.__evergreen.act, stats: window.__evergreen.stats() })));
await browser.close();
