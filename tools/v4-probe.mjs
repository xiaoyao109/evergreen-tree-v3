import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4451);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader'],
});

async function open(width, height, query = 'quality=high&adaptive=0') {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${server.url}/index.html?${query}`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000, polling: 250 });
  await page.waitForSelector('#loading.is-done');
  await page.waitForTimeout(1200);
  return { page, errors };
}

async function pose(page, { radius, phi, theta, targetY }) {
  await page.evaluate(({ radius, phi, theta, targetY }) => {
    const app = window.__evergreen.app;
    app.cameraRig.autoRotate = false;
    app.cameraRig.target.set(0, targetY, 0);
    app.cameraRig.radius = radius;
    app.cameraRig.radiusGoal = radius;
    app.cameraRig.phi = phi;
    app.cameraRig.phiGoal = phi;
    app.cameraRig.theta = theta;
    app.cameraRig.thetaGoal = theta;
  }, { radius, phi, theta, targetY });
  await page.waitForTimeout(1800);
}

const report = {};
{
  const { page, errors } = await open(1440, 900);
  await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-probe-far.png') });
  report.far = await page.evaluate(() => window.__evergreen.stats());
  await pose(page, { radius: 7.4, phi: 1.44, theta: 0.15, targetY: 4.0 });
  await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-probe-close.png') });
  await pose(page, { radius: 8.4, phi: 1.19, theta: 0.72, targetY: 5.4 });
  await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-probe-under.png') });
  report.errors = errors;
  await page.close();
}
{
  const { page } = await open(1440, 900, 'quality=low&adaptive=0');
  await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-probe-low.png') });
  report.low = await page.evaluate(() => window.__evergreen.stats());
  await page.close();
}
{
  const { page } = await open(390, 844, 'quality=high&adaptive=0');
  await page.screenshot({ path: path.join(ROOT, 'shots', 'v4-probe-mobile.png') });
  report.mobile = await page.evaluate(() => window.__evergreen.stats());
  await page.close();
}

await fs.writeFile(path.join(ROOT, 'shots', 'v4-probe.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
await server.close();

