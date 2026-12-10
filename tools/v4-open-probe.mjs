import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4455);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader'],
});

async function open(width, height, mobile = false) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
  try {
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000, polling: 250 });
  } catch (error) {
    console.error('READY_FAILED', width, height, errors);
    throw error;
  }
  await page.waitForSelector('#loading.is-done');
  await page.waitForTimeout(900);
  return { page, errors };
}

const report = {};
{
  const { page, errors } = await open(1440, 900);
  const star = await page.evaluate(() => {
    const app = window.__evergreen.app;
    const v = app.star.group.position.clone().project(app.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  });
  await page.mouse.click(star.x, star.y);
  await page.waitForTimeout(3000);
  report.at3s = await page.evaluate(() => ({
    act: window.__evergreen.app.egg.act,
    visible: window.__evergreen.app.ribbon.items.filter((i) => i.group.visible && i.reveal > 0.06).length,
  }));
  await page.waitForTimeout(3000);
  report.desktopOpen = await page.evaluate(() => window.__evergreen.stats());
  await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-open-desktop.png') });

  // focus the most front-facing visible card
  const front = await page.evaluate(() => {
    const items = window.__evergreen.app.ribbon.items
      .map((item) => ({ i: item.index, front: item.frontFactor, pos: window.__evergreen.photoScreenPosition(item.index) }))
      .filter((row) => row.pos.visible)
      .sort((a, b) => b.front - a.front);
    return items[0];
  });
  if (front) {
    await page.mouse.click(front.pos.x, front.pos.y);
    await page.waitForTimeout(2600);
    await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-focus-desktop.png') });
    report.focus = await page.evaluate(() => window.__evergreen.stats());
  }
  report.errors = errors;
  await page.close();
}
{
  const { page, errors } = await open(390, 844, true);
  const star = await page.evaluate(() => {
    const app = window.__evergreen.app;
    const v = app.star.group.position.clone().project(app.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  });
  await page.mouse.click(star.x, star.y);  await page.waitForTimeout(6200);
  await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-open-mobile.png') });
  report.mobileOpen = await page.evaluate(() => window.__evergreen.stats());
  report.mobileErrors = errors;
  await page.close();
}

await fs.writeFile(path.join(ROOT, 'shots', 'v4-open-probe.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
await server.close();

