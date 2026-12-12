import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'shots', 'v8', 'audit');
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});

const cases = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, dpr: 1.75, mobile: false, query: '?quality=high' },
  { name: 'mobile', viewport: { width: 390, height: 844 }, dpr: 3, mobile: true, query: '?quality=low' },
];

for (const item of cases) {
  const context = await browser.newContext({
    viewport: item.viewport,
    deviceScaleFactor: item.dpr,
    isMobile: item.mobile,
    hasTouch: item.mobile,
    userAgent: item.mobile
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47'
      : undefined,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('PAGEERROR', error.message));
  page.on('console', (message) => { if (message.type() === 'error') console.log('CONSOLE', message.text()); });
  await page.goto(`http://127.0.0.1:4173/${item.query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const data = await page.evaluate(() => {
    const api = window.__evergreen;
    const stats = api?.stats?.() || {};
    return {
      stats,
      forest: api?.app?.environmentV5?.getForestState?.() || null,
      canvas: (() => { const c = document.querySelector('#scene'); return c ? { css: [c.clientWidth, c.clientHeight], buffer: [c.width, c.height] } : null; })(),
    };
  });
  console.log(item.name, JSON.stringify(data, null, 2));
  await page.screenshot({ path: path.join(outDir, `${item.name}-v8.png`) });
  await context.close();
}
await browser.close();
