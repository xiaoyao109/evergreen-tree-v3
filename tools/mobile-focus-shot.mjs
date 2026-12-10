import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4431);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(1500);
await page.evaluate(() => window.__evergreen.triggerStar());
await page.evaluate(() => window.__evergreen.advance(4.2));
await page.evaluate(() => window.__evergreen.focusPhoto(0));
await page.evaluate(() => window.__evergreen.advance(1.6));
await page.waitForTimeout(3600);
await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-focus.png') });
console.log(JSON.stringify(await page.evaluate(() => ({
  act: window.__evergreen.act,
  mode: window.__evergreen.mode,
  focus: window.__evergreen.focusIndex,
  caption: document.getElementById('caption').getBoundingClientRect().toJSON(),
  photo: window.__evergreen.photoScreenRect(0),
})), null, 2));
await browser.close();
await server.close();
