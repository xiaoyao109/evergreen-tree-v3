import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4439);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(1200);
const s = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
});
await page.mouse.click(s.x, s.y);
await page.evaluate(() => window.__evergreen.advance(1.0));
await page.waitForTimeout(1600);
await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-star-peak.png') });
console.log('act', await page.evaluate(() => window.__evergreen.act));
await browser.close();
await server.close();
