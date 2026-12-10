import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4453);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(1000);

const children = await page.evaluate(() => window.__evergreen.app.winter.group.children.map((c) => c.name || c.type));
console.log(children);

await page.evaluate(() => {
  const scene = window.__evergreen.app.scene;
  scene.traverse((o) => {
    if (o.name?.startsWith('forest-band')) o.visible = false;
  });
});
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(ROOT, 'shots', 'debug-no-forest.png') });

await page.evaluate(() => {
  const scene = window.__evergreen.app.scene;
  scene.traverse((o) => {
    if (o.name?.startsWith('forest-band')) o.visible = true;
    if (o.type === 'Sprite') o.visible = false;
  });
});
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(ROOT, 'shots', 'debug-no-sprite.png') });

await browser.close();
await server.close();
