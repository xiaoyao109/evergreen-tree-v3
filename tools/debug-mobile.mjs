import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';
const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4457);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('console', (m) => console.log('CONSOLE', m.type(), m.text()));
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
for (let i = 0; i < 20; i += 1) {
  await page.waitForTimeout(3000);
  console.log(i, await page.evaluate(() => ({
    ready: window.__evergreen?.ready,
    loading: document.querySelector('#loading')?.className,
    canvas: !!document.querySelector('canvas'),
  })).catch((e) => String(e)));
  if (await page.evaluate(() => window.__evergreen?.ready === true).catch(() => false)) break;
}
await page.screenshot({ path: path.join(ROOT, 'shots', 'debug-mobile.png') });
await browser.close();
await server.close();
