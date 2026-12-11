import { chromium } from 'playwright-core';
import path from 'node:path';

const root = process.cwd();
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto('http://127.0.0.1:5173/?fallback=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 30000 });
await page.screenshot({ path: path.join(root, 'shots', 'v7', 'v7-fallback-card.png') });
const before = await page.evaluate(() => ({
  mode: window.__evergreen.mode,
  stats: window.__evergreen.stats(),
  staticCard: Boolean(document.querySelector('.fallback.is-card')),
  buttons: [...document.querySelectorAll('.static-actions button')].map((b) => b.textContent),
}));
await page.click('#static-star');
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(root, 'shots', 'v7', 'v7-fallback-magic.png') });
await page.click('#static-album');
await page.waitForTimeout(500);
const album = await page.evaluate(() => ({
  viewerOpen: document.getElementById('photo-viewer')?.classList.contains('is-open'),
  counter: document.getElementById('viewer-counter')?.textContent,
  index: document.getElementById('viewer-index')?.textContent,
}));
await page.screenshot({ path: path.join(root, 'shots', 'v7', 'v7-fallback-album.png') });
console.log(JSON.stringify({ before, album, logs }, null, 2));
await browser.close();
