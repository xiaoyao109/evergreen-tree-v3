import { chromium } from 'playwright-core';
import path from 'node:path';
import { existsSync } from 'node:fs';

const out = process.argv[2] || 'shots/v5-live.png';
const windowsChrome = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const executablePath = process.env.CHROME_PATH || (existsSync(windowsChrome) ? windowsChrome : '/usr/local/bin/chromium');
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
await page.goto('https://xiaoyao109.github.io/evergreen-tree-v5/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 500 });
await page.waitForSelector('#loading.is-done', { timeout: 30000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.resolve(out) });
console.log(JSON.stringify({ out, stats: await page.evaluate(() => window.__evergreen.stats()), errors }));
await browser.close();
