import { chromium } from 'playwright-core';
import sharp from 'sharp';
import path from 'node:path';

const root = process.cwd();
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});

async function capture(name, viewport, dpr, query, mobile) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: dpr,
    isMobile: mobile,
    hasTouch: mobile,
    userAgent: mobile
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
      : undefined,
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:4173/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(4500);
  const file = path.join(root, 'tmp', `${name}.png`);
  await page.locator('#scene').screenshot({ path: file });
  await context.close();
  return file;
}

const desktop = await capture('poster-desktop', { width: 1600, height: 1000 }, 1, '?quality=high', false);
const mobile = await capture('poster-mobile', { width: 390, height: 844 }, 2, '?quality=low', true);
await sharp(desktop).webp({ quality: 84 }).toFile(path.join(root, 'public', 'loading-poster.webp'));
await sharp(desktop).webp({ quality: 86 }).toFile(path.join(root, 'public', 'fallback-scene.webp'));
await sharp(mobile).webp({ quality: 84 }).toFile(path.join(root, 'public', 'loading-poster-mobile.webp'));
await browser.close();
console.log('posters updated');
