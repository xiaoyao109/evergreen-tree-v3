import { chromium } from 'playwright-core';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v8', 'audit');
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});

async function capture(name, { width, height, dpr, mobile, quality, cameraPos, query = '' }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    isMobile: mobile,
    hasTouch: mobile,
    userAgent: mobile
      ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47'
      : undefined,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(name, 'PAGEERROR', e.message));
  await page.goto(`http://127.0.0.1:4173/?quality=${quality}&adaptive=0${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(1800);
  const stats = await page.evaluate((pos) => {
    const app = window.__evergreen.app;
    app.stopLoop();
    app.camera.position.set(pos[0], pos[1], pos[2]);
    app.camera.lookAt(0, 4.0, 0);
    app.camera.updateMatrixWorld(true);
    app.post.render(0.016);
    return app.stats();
  }, cameraPos);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(name, JSON.stringify({
    triangles: stats.triangles,
    drawCalls: stats.drawCalls,
    dpr: stats.dpr,
    css: stats.canvasCss,
    buffer: stats.size,
    quality: stats.qualityInfo,
  }));
  await context.close();
}

await capture('desktop-fixed', {
  width: 1440, height: 900, dpr: 1.75, mobile: false, quality: 'high', cameraPos: [4.12, 8.45, 15.72],
});
await capture('mobile-fixed', {
  width: 390, height: 844, dpr: 2, mobile: true, quality: 'low', cameraPos: [5.8, 9.31, 19.09],
});
await capture('mobile-lights-off-fixed', {
  width: 390, height: 844, dpr: 2, mobile: true, quality: 'low', cameraPos: [5.8, 9.31, 19.09], query: '&bulblights=0',
});
await browser.close();
