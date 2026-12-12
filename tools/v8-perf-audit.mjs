import { chromium } from 'playwright-core';
import fs from 'node:fs';

const root = process.cwd();
const outFile = `${root}/reports/v8-performance.json`;
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});

async function run({ name, viewport, dpr, mobile, query }) {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile,
    userAgent: mobile
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47'
      : undefined,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const started = Date.now();
  await page.goto(`http://127.0.0.1:4173/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  const readyMs = Date.now() - started;
  await page.waitForTimeout(2600);
  const idle = await page.evaluate(() => {
    const stats = window.__evergreen.stats();
    return {
      stats,
      pixels: [stats.size?.[0], stats.size?.[1]],
      css: stats.canvasCss,
      forestVisible: stats.forest?.filter((item) => item.visible && item.materialVisible).length,
      forestTotal: stats.forest?.length,
      bitmaps: stats.treeTextures,
    };
  });

  await page.evaluate(() => window.__evergreen.app.toggleStar());
  await page.waitForTimeout(4200);
  const flow = await page.evaluate(() => {
    const stats = window.__evergreen.stats();
    return { act: stats.act, fps: stats.fps, drawCalls: stats.drawCalls, triangles: stats.triangles, photos: stats.visiblePhotos, music: stats.music.currentTrack };
  });
  await page.waitForTimeout(4000);
  const open = await page.evaluate(() => {
    const stats = window.__evergreen.stats();
    return { act: stats.act, fps: stats.fps, drawCalls: stats.drawCalls, triangles: stats.triangles, photos: stats.visiblePhotos, music: stats.music.currentTrack, errors: stats.errors };
  });

  const screenshot = `${root}/shots/v8/perf/${name}.png`;
  await page.screenshot({ path: screenshot });
  await context.close();
  return { name, readyMs, idle, flow, open, pageErrors, screenshot };
}

const results = [];
results.push(await run({ name: 'desktop-high', viewport: { width: 1440, height: 900 }, dpr: 1, mobile: false, query: '?quality=high&adaptive=0' }));
results.push(await run({ name: 'mobile-low', viewport: { width: 390, height: 844 }, dpr: 2, mobile: true, query: '?quality=low&adaptive=0' }));

const summary = {
  generatedAt: new Date().toISOString(),
  note: 'Measured with Playwright Chromium headless + ANGLE D3D11 on the local Windows machine. This is NOT a real-phone or WeChat measurement; it is only a regression baseline.',
  environment: {
    platform: process.platform,
    chrome: 'local installed Chrome via playwright-core',
    gpu: 'ANGLE D3D11 (NVIDIA RTX 5060 Laptop in headless runs)',
    power: 'AC / performance unthrottled',
  },
  results,
};
fs.mkdirSync(`${root}/reports`, { recursive: true });
fs.mkdirSync(`${root}/shots/v8/perf`, { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
await browser.close();
