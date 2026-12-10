import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4401);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
await page.evaluate(() => { window.__evergreen.freeze(); window.__evergreen.advance(3.2); });
await page.waitForTimeout(1600);
const before = await page.evaluate(() => ({
  masthead: getComputedStyle(document.getElementById('masthead')).opacity,
  caption: getComputedStyle(document.getElementById('caption')).opacity,
  captionClass: document.getElementById('caption').className,
  hint: getComputedStyle(document.getElementById('hint')).opacity,
}));
await page.evaluate(() => window.__evergreen.focusPhoto(1));
await page.evaluate(() => window.__evergreen.advance(2.4));
await page.waitForTimeout(2600);
const after = await page.evaluate(() => ({
  mode: window.__evergreen.mode,
  masthead: getComputedStyle(document.getElementById('masthead')).opacity,
  caption: getComputedStyle(document.getElementById('caption')).opacity,
  captionClass: document.getElementById('caption').className,
  captionTitle: document.getElementById('cap-title').textContent,
  captionRect: document.getElementById('caption').getBoundingClientRect().toJSON(),
  hint: getComputedStyle(document.getElementById('hint')).opacity,
  foot: getComputedStyle(document.getElementById('foot')).opacity,
  mastheadStyle: document.getElementById('masthead').getAttribute('style'),
  hintStyle: document.getElementById('hint').getAttribute('style'),
  captionStyle: document.getElementById('caption').getAttribute('style'),
}));
console.log(JSON.stringify({ before, after }, null, 2));
await page.evaluate(() => window.__evergreen.app.stopLoop());
await page.screenshot({ path: path.join(ROOT, 'shots', 'ui-probe-focus.png'), timeout: 90000 });
await page.evaluate(() => window.__evergreen.triggerStar());
await page.evaluate(() => window.__evergreen.advance(4.5));
await page.waitForTimeout(2600);
const egg = await page.evaluate(() => ({
  mode: window.__evergreen.mode,
  caption: getComputedStyle(document.getElementById('caption')).opacity,
  captionClass: document.getElementById('caption').className,
  egg: getComputedStyle(document.getElementById('egg')).opacity,
  eggClass: document.getElementById('egg').className,
}));
await page.screenshot({ path: path.join(ROOT, 'shots', 'ui-probe-egg.png') });
console.log(JSON.stringify({ before, after, egg }, null, 2));
await browser.close();
await server.close();
