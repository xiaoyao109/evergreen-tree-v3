import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4435);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: path.join(ROOT, 'shots', 'video-raw3'), size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(1600);

const star = async () => page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
});

// Act 1: two seconds of the sealed tree.
await page.waitForTimeout(1800);
const s = await star();
await page.mouse.click(s.x, s.y);
// Act 2-3: ignition, magic flow, eight memories one by one, dedication.
await page.waitForTimeout(7600);
const mid = await page.evaluate(() => ({ act: window.__evergreen.act, photos: window.__evergreen.stats().visiblePhotos }));
console.log('MID', JSON.stringify(mid));
await page.waitForTimeout(1200);

// Gentle orbit.
await page.mouse.move(640, 420);
await page.mouse.down();
await page.mouse.move(780, 416, { steps: 18 });
await page.mouse.up();
await page.waitForTimeout(1600);

// Act 4: open the front-most memory.
const front = await page.evaluate(() => {
  const items = window.__evergreen.app.ribbon.items
    .map((item) => ({ i: item.index, front: item.frontFactor, pos: window.__evergreen.photoScreenPosition(item.index) }))
    .filter((row) => row.pos.visible)
    .sort((a, b) => b.front - a.front);
  return items[0];
});
if (front) {
  await page.mouse.click(front.pos.x, front.pos.y);
  await page.waitForTimeout(2800);
  console.log('FOCUS', await page.evaluate(() => window.__evergreen.focusIndex));
  await page.click('#cap-close');
  await page.waitForTimeout(1400);
}

// Close the memory: the ribbon folds back into the dark.
await page.waitForTimeout(800);
const s2 = await star();
if (s2.x > 0 && s2.x < 1280 && s2.y > 0 && s2.y < 720) {
  await page.mouse.click(s2.x, s2.y);
  await page.waitForTimeout(2600);
}
const stats = await page.evaluate(() => window.__evergreen.stats());
console.log(JSON.stringify({ endAct: stats.act, photos: stats.visiblePhotos, errors }, null, 2));
const video = page.video();
await context.close();
const raw = await video.path();
await fs.copyFile(raw, path.join(ROOT, 'shots', 'v3-key-animation-raw.webm'));
await browser.close();
await server.close();
