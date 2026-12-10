import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';
const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4461);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: false,
  args: ['--window-position=0,0', '--window-size=1500,1000', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000, polling: 250 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(ROOT, 'shots', 'debug-headed.png') });
console.log(await page.evaluate(() => window.__evergreen.stats()));
await browser.close();
await server.close();
