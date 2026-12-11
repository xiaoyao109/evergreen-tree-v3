import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4501);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
await page.goto('http://127.0.0.1:4501/index.html?quality=high&adaptive=0', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 400 });
await page.evaluate((view) => window.__evergreen.setView(view), JSON.parse(process.argv[2] || '{}'));
await page.waitForTimeout(600);
for (let i = 0; i < 6; i += 1) await page.evaluate(() => window.__evergreen.advance(0.5));
console.log(JSON.stringify(await page.evaluate(() => window.__evergreen.stats()), null, 2));
console.log('errors', JSON.stringify(errors));
await browser.close();
server.close();
