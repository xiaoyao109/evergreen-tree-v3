/**
 * V5 指定机位截图：
 * node tools/v5-view-shot.mjs out.png 1440 900 "?quality=high&adaptive=0" '{"theta":0.1,"radius":10,"phi":1.3,"targetY":4.2}'
 */
import { chromium } from 'playwright-core';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const [out = 'shots/v5-view.png', w = '1440', h = '900', query = '?quality=high&adaptive=0', viewJson = '{}'] =
  process.argv.slice(2);
const server = await startServer(path.join(ROOT, 'dist'), 4498);
const windowsChrome = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const executablePath = process.env.CHROME_PATH || (existsSync(windowsChrome) ? windowsChrome : '/usr/local/bin/chromium');
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'],
});
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(`http://127.0.0.1:4498/index.html${query}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 400 });
await page.waitForSelector('#loading.is-done', { timeout: 30000 });
await page.waitForFunction(() => {
  const el = document.getElementById('loading');
  return el && getComputedStyle(el).visibility === 'hidden' && Number(getComputedStyle(el).opacity) < 0.01;
}, null, { timeout: 30000 });
await page.evaluate((view) => window.__evergreen.setView(view), JSON.parse(viewJson));
await page.waitForTimeout(600);
for (let i = 0; i < 6; i += 1) {
  await page.evaluate(() => window.__evergreen.advance(0.5));
  await page.waitForTimeout(120);
}
await page.screenshot({ path: path.resolve(ROOT, out), timeout: 120000 });
console.log(JSON.stringify({ out, stats: await page.evaluate(() => window.__evergreen.stats()), errors }));
await browser.close();
server.close();
