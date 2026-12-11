/**
 * V5 本地截图：node tools/v5-shot.mjs out.png 1440 900 "?quality=high&adaptive=0" sealed
 */
import { chromium } from 'playwright-core';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const [out = 'shots/v5-shot.png', w = '1440', h = '900', query = '?quality=high&adaptive=0', mode = 'sealed'] = process.argv.slice(2);
const server = await startServer(path.join(ROOT, 'dist'), 4499);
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
await page.goto(`http://127.0.0.1:4499/index.html${query}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 400 });
await page.waitForSelector('#loading.is-done', { timeout: 30000 });
await page.waitForFunction(() => {
  const el = document.getElementById('loading');
  return el && getComputedStyle(el).visibility === 'hidden' && Number(getComputedStyle(el).opacity) < 0.01;
}, null, { timeout: 30000 });
await page.waitForTimeout(600);

async function settle(seconds) {
  const steps = Math.ceil(seconds / 0.5);
  for (let i = 0; i < steps; i += 1) {
    await page.evaluate(() => window.__evergreen.advance(0.5));
    await page.waitForTimeout(200);
  }
}

if (mode === 'focus') {
  await page.evaluate(() => window.__evergreen.triggerStar());
  await settle(6);
  await page.evaluate(() => window.__evergreen.focusPhoto(0));
  await page.waitForTimeout(300);
  await settle(2.2);
  await page.waitForTimeout(1400);
} else if (mode === 'open') {
  await page.evaluate(() => window.__evergreen.triggerStar());
  await settle(6);
}
await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
await page.waitForTimeout(120);
await page.screenshot({ path: path.resolve(ROOT, out) });
console.log(JSON.stringify({ out, stats: await page.evaluate(() => window.__evergreen.stats()), errors }));
await browser.close();
server.close();
