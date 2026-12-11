import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(process.cwd());
const URL = process.env.URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: process.env.HEADED !== '1',
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--use-angle=d3d11',
    '--disable-gpu-watchdog',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto(`${URL}?quality=high&adaptive=0`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 300 });
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const gl = app.renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
    vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : 'unknown',
    stats: window.__evergreen.stats(),
    music: window.__evergreen.musicState(),
  };
});
console.log(JSON.stringify(info, null, 2));
console.log('ERRORS', errors);
await fs.mkdir(path.join(ROOT, 'shots'), { recursive: true });
await page.screenshot({ path: path.join(ROOT, 'shots', 'v6-smoke-sealed.png') });
await page.evaluate(() => window.__evergreen.advance(1.0));
const star = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
});
await page.mouse.click(star.x, star.y);
await page.waitForTimeout(3200);
await page.evaluate(() => window.__evergreen.advance(5.0));
await page.waitForTimeout(800);
const after = await page.evaluate(() => ({ stats: window.__evergreen.stats(), music: window.__evergreen.musicState() }));
console.log('AFTER', JSON.stringify(after, null, 2));
await page.screenshot({ path: path.join(ROOT, 'shots', 'v6-smoke-open.png') });
await page.evaluate(() => window.__evergreen.focusPhoto(0));
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(ROOT, 'shots', 'v6-smoke-focus.png') });
const focus = await page.evaluate(() => ({
  stats: window.__evergreen.stats(),
  viewer: document.getElementById('photo-viewer').getAttribute('aria-hidden'),
  image: { w: document.getElementById('viewer-image').naturalWidth, h: document.getElementById('viewer-image').naturalHeight },
  rect: document.getElementById('viewer-image').getBoundingClientRect().toJSON(),
}));
console.log('FOCUS', JSON.stringify(focus, null, 2));
await browser.close();
