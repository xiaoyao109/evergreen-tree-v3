import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4445);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader'],
});
const out = {};

const starPoint = (page) => page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
});
const stats = (page) => page.evaluate(() => window.__evergreen.stats());

// Desktop 1440x900
const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await desk.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await desk.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await desk.waitForSelector('#loading.is-done');
await desk.waitForTimeout(1500);
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act1-sealed.png') });
out.idle = await stats(desk);

const s = await starPoint(desk);
await desk.mouse.click(s.x, s.y);
await desk.waitForTimeout(1300);
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act2-igniting.png') });
out.igniting = await stats(desk);

await desk.waitForTimeout(6500);
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act3-revealed.png') });
out.revealed = await stats(desk);

const front = await desk.evaluate(() => {
  const items = window.__evergreen.app.ribbon.items
    .map((item) => ({ i: item.index, front: item.frontFactor, pos: window.__evergreen.photoScreenPosition(item.index) }))
    .filter((row) => row.pos.visible)
    .sort((a, b) => b.front - a.front);
  return items[0];
});
if (front) {
  await desk.mouse.click(front.pos.x, front.pos.y);
  await desk.waitForTimeout(2800);
  await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act4-focus.png') });
  out.focus = await stats(desk);
  await desk.click('#cap-close');
  await desk.waitForTimeout(1600);
}
const s2 = await starPoint(desk);
await desk.mouse.click(s2.x, s2.y);
await desk.waitForTimeout(2600);
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act1-returned.png') });
out.returned = await stats(desk);
await desk.close();

// Mobile 390x844
const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await mob.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await mob.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await mob.waitForSelector('#loading.is-done');
await mob.waitForTimeout(1600);
await mob.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-sealed.png') });
out.mobileIdle = await stats(mob);
const ms = await starPoint(mob);
await mob.touchscreen.tap(ms.x, ms.y);
await mob.waitForTimeout(6800);
await mob.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-revealed.png') });
out.mobileRevealed = await stats(mob);
const mfront = await mob.evaluate(() => {
  const items = window.__evergreen.app.ribbon.items
    .map((item) => ({ i: item.index, front: item.frontFactor, pos: window.__evergreen.photoScreenPosition(item.index) }))
    .filter((row) => row.pos.visible)
    .sort((a, b) => b.front - a.front);
  return items[0];
});
if (mfront) {
  await mob.touchscreen.tap(mfront.pos.x, mfront.pos.y);
  await mob.waitForTimeout(2800);
  await mob.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-focus.png') });
  out.mobileFocus = await stats(mob);
}
await mob.close();

await fs.writeFile(path.join(ROOT, 'shots', 'v3-final-stats.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
await server.close();
