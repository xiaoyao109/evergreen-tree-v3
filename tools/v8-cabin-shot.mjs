import { chromium } from 'playwright-core';
import path from 'node:path';

const root = process.cwd();
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:4173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForTimeout(2500);
const pos = await page.evaluate(() => {
  const app = window.__evergreen.app;
  app.stopLoop();
  const c = app.camera;
  c.position.set(-5.0, 2.9, -9.5);
  c.lookAt(-13.0, 2.4, -19.0);
  c.updateMatrixWorld(true);
  app.post.render(0.016);
  return { position: c.position.toArray(), cabin: app.environmentV5.cabin.group.position.toArray() };
});
console.log(pos);
await page.screenshot({ path: path.join(root, 'shots', 'v8', 'audit', 'cabin-close.png') });
await browser.close();
