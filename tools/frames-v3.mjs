import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const DIR = path.join(ROOT, 'shots', 'video-frames');
await fs.rm(DIR, { recursive: true, force: true });
await fs.mkdir(DIR, { recursive: true });

const server = await startServer(path.join(ROOT, 'dist'), 4437);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
const page = await context.newPage();
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(1200);

let n = 0;
const snap = async () => {
  n += 1;
  await page.screenshot({ path: path.join(DIR, `frame-${String(n).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
};
const step = async (count) => {
  for (let i = 0; i < count; i += 1) {
    await page.evaluate(() => window.__evergreen.advance(1 / 24));
    await snap();
  }
};

// 2.5s sealed
await step(60);
const s = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
});
await page.mouse.click(s.x, s.y);
// 6s ignition + reveal
await step(144);
// 1.5s hold
await step(36);
// focus the front card
const front = await page.evaluate(() => {
  const items = window.__evergreen.app.ribbon.items
    .map((item) => ({ i: item.index, front: item.frontFactor, pos: window.__evergreen.photoScreenPosition(item.index) }))
    .filter((row) => row.pos.visible)
    .sort((a, b) => b.front - a.front);
  return items[0];
});
if (front) {
  await page.mouse.click(front.pos.x, front.pos.y);
  await step(72);
  try {
    await page.click('#cap-close', { timeout: 3000 });
    await step(36);
  } catch {
    console.log('caption close skipped');
  }
}
console.log(JSON.stringify({ frames: n, front: front?.i ?? null, act: await page.evaluate(() => window.__evergreen.act) }));
await browser.close();
await server.close();
