/**
 * 从线上 V4 预览抓取最终验收截图。
 * 用法：node tools/v4-final-live.mjs
 */
import { chromium } from 'playwright-core';
import path from 'node:path';
import { existsSync } from 'node:fs';

const URL = process.env.V4_URL || 'https://xiaoyao109.github.io/evergreen-tree-v4/?quality=high&adaptive=0';
const ROOT = path.resolve(process.cwd());
const OUT = path.join(ROOT, 'docs', 'images');
const WINDOWS_CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const CHROME = process.env.CHROME_PATH || (existsSync(WINDOWS_CHROME) ? WINDOWS_CHROME : '/usr/local/bin/chromium');

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'],
});

async function settle(page, seconds) {
  const steps = Math.ceil(seconds / 0.5);
  for (let i = 0; i < steps; i += 1) {
    await page.evaluate(() => window.__evergreen.advance(0.5));
    await page.waitForTimeout(240);
  }
}

async function boot(viewport, label) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 400 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, `${label}-sealed.png`) });
  await page.evaluate(() => window.__evergreen.triggerStar());
  await settle(page, 6);
  await page.screenshot({ path: path.join(OUT, `${label}-open.png`) });
  await page.evaluate(() => window.__evergreen.focusPhoto(0));
  await page.waitForTimeout(400);
  await settle(page, 2.2);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, `${label}-focus.png`) });
  const stats = await page.evaluate(() => window.__evergreen.stats());
  console.log(label, JSON.stringify({ photos: stats.photos, loaded: stats.loaded, revealed: stats.revealed, visible: stats.visiblePhotos, mode: stats.mode, errors }));
  await page.close();
  return stats;
}

await boot({ width: 1440, height: 900 }, 'desktop');
await boot({ width: 390, height: 844 }, 'mobile');
await browser.close();
