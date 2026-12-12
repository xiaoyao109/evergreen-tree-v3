import { chromium } from 'playwright-core';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v8', 'fallback');
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 MicroMessenger/8.0.47',
});
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:4173/?fallback=1&letter=ivory', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 60000 });
await page.waitForTimeout(1600);
await page.screenshot({ path: path.join(out, 'mobile-card.png') });
const before = await page.evaluate(() => ({
  fallback: !document.querySelector('#fallback')?.hidden,
  letterOpen: document.querySelector('#letter')?.classList.contains('is-open'),
  zLetter: getComputedStyle(document.querySelector('#letter')).zIndex,
  zFallback: getComputedStyle(document.querySelector('#fallback')).zIndex,
}));
console.log('before', before);
await page.click('#static-letter');
await page.waitForTimeout(900);
const after = await page.evaluate(() => ({
  letterOpen: document.querySelector('#letter')?.classList.contains('is-open'),
  stage: document.querySelector('#letter')?.dataset.stage,
  visible: getComputedStyle(document.querySelector('#letter')).opacity,
  envelopeRect: (() => { const r = document.querySelector('#letter-envelope').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })(),
}));
console.log('after', after);
await page.screenshot({ path: path.join(out, 'mobile-letter.png') });
await browser.close();
