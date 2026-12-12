import { chromium } from 'playwright-core';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v8', 'diag');
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47',
});
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:4173/?diag=1&quality=low', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.diag', { timeout: 15000 });
await page.waitForTimeout(4000);
const info = await page.evaluate(() => ({
  visible: Boolean(document.querySelector('.diag')),
  text: document.querySelector('#diag-output')?.textContent?.slice(0, 2200),
  buttons: [...document.querySelectorAll('#diag button')].map((b) => b.textContent),
}));
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: path.join(out, 'mobile-diag.png') });
await browser.close();
