import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4443);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.evaluate(() => window.__evergreen.triggerStar());
await page.evaluate(() => window.__evergreen.advance(4.8));
await page.evaluate(() => window.__evergreen.focusPhoto(0));
await page.evaluate(() => window.__evergreen.advance(1.6));
await page.waitForTimeout(2600);
await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-focus-1280.png') });
console.log(await page.evaluate(() => ({ mode: window.__evergreen.mode, focus: window.__evergreen.focusIndex })));
await browser.close();
await server.close();
