import { chromium } from 'playwright-core';
import { findBrowser } from './browser-path.mjs';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'shots/v9.1/standalone';
mkdirSync(OUT, { recursive: true });
const url = `file:///${resolve('dist/standalone.html').replace(/\\/g, '/')}`;
const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ['--allow-file-access-from-files', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
const failed = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('requestfailed', (request) => failed.push({ url: request.url().slice(0, 120), error: request.failure()?.errorText }));
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.waitForTimeout(1000);
const boot = await page.evaluate(() => ({
  ready: window.__evergreen.ready,
  mode: window.__evergreen.stats().mode,
  photos: window.__evergreen.stats().photos,
  fonts: {
    pinyon: document.fonts.check('16px "EN Pinyon"'),
    cormorant: document.fonts.check('16px "EN Cormorant"'),
    garamond: document.fonts.check('16px "EN Garamond"'),
  },
  externals: performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => name.startsWith('file://') && !name.startsWith('data:')).slice(0, 10),
}));
console.log('boot', JSON.stringify(boot));
const starPoint = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const p = app.star.group.position.clone().project(app.camera);
  return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight };
});
console.log('star', starPoint);
await page.touchscreen.tap(starPoint.x, starPoint.y);
await page.waitForFunction(() => window.__evergreen.stats().act === 'open', null, { timeout: 30000 });
await page.waitForTimeout(500);
await page.waitForTimeout(600);
await page.locator('#letter-open').waitFor({ state: 'visible', timeout: 30000 });
console.log('egg', await page.evaluate(() => ({ act: document.body.dataset.act, open: document.getElementById('letter').dataset.stage, cls: document.getElementById('letter').className })));
await page.locator('#letter-open').click();
await page.waitForTimeout(700);
console.log('shown', await page.evaluate(() => ({ stage: document.getElementById('letter').dataset.stage, title: document.getElementById('letter-title').textContent, inert: document.getElementById('letter').inert, cls: document.getElementById('letter').className })));
await page.screenshot({ path: `${OUT}/standalone-envelope-390.png` });
await page.locator('#letter-seal').tap({ force: true });
await page.waitForTimeout(2600);
const reading = await page.evaluate(() => {
  const paper = document.getElementById('letter-paper');
  return {
    stage: document.getElementById('letter').dataset.stage,
    title: document.getElementById('letter-title').textContent,
    paperOpacity: getComputedStyle(paper).opacity,
    paperHeight: paper.getBoundingClientRect().height,
    paperScroll: paper.scrollHeight,
    wordmarkLoaded: document.querySelector('#letter .paper-wordmark')?.naturalWidth > 0,
    wordmarkSrc: document.querySelector('#letter .paper-wordmark')?.getAttribute('src')?.slice(0, 34),
    waxLoaded: document.querySelector('#letter-seal img')?.naturalWidth > 0,
    rootInert: document.getElementById('letter').inert,
    closeInert: document.getElementById('letter-close').inert,
    closeDisabled: document.getElementById('letter-close').disabled,
    closePointer: getComputedStyle(document.getElementById('letter-close')).pointerEvents,
    closeRect: document.getElementById('letter-close').getBoundingClientRect().toJSON(),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
  };
});
console.log('reading', JSON.stringify(reading));
await page.screenshot({ path: `${OUT}/standalone-reading-390.png` });
await page.locator('#letter-close').click();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/standalone-returned-390.png` });
await browser.close();

const checks = {
  ready: boot.ready === true,
  photos: boot.photos >= 12,
  fonts: boot.fonts.pinyon && boot.fonts.cormorant && boot.fonts.garamond,
  noExternalFiles: boot.externals.length === 0,
  reading: reading.stage === 'reading' && reading.title.length > 0,
  paperOpaque: Number(reading.paperOpacity) > 0.99,
  wordmarkInline: reading.wordmarkLoaded && reading.wordmarkSrc.startsWith('data:image/svg+xml;base64,'),
  waxInline: reading.waxLoaded,
  noHorizontalScroll: reading.scrollWidth <= reading.innerWidth + 1,
  noPageErrors: errors.length === 0,
  noFailedRequests: failed.length === 0,
};
writeFileSync('reports/v9.1-standalone-audit.json', JSON.stringify({ url, boot, reading, errors, failed, checks }, null, 2));
console.log(JSON.stringify(checks, null, 2));
if (Object.values(checks).some((value) => !value)) process.exitCode = 1;
