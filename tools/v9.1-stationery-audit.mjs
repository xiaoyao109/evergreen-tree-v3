import { chromium } from 'playwright-core';
import { findBrowser } from './browser-path.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'shots/v9.1/stationery';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

const cases = [
  { name: '360x800', viewport: { width: 360, height: 800 }, dpr: 3, mobile: true },
  { name: '390x844', viewport: { width: 390, height: 844 }, dpr: 3, mobile: true },
  { name: '430x932', viewport: { width: 430, height: 932 }, dpr: 3, mobile: true },
  { name: '844x390-landscape', viewport: { width: 844, height: 390 }, dpr: 3, mobile: true },
];

const results = [];
const failures = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  if (!ok) failures.push({ name, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} :: ${JSON.stringify(detail)}`);
};

for (const item of cases) {
  const context = await browser.newContext({
    viewport: item.viewport,
    deviceScaleFactor: item.dpr,
    isMobile: item.mobile,
    hasTouch: item.mobile,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173/lite.html?letter=evergreen', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.locator('#lite-star').tap({ force: true });
  await page.waitForTimeout(2600);
  await page.locator('#lite-letter-open').click({ force: true });
  await page.waitForTimeout(900);

  const sealed = await page.evaluate(() => {
    const root = document.getElementById('letter');
    const envelope = document.getElementById('letter-envelope').getBoundingClientRect();
    const seal = document.getElementById('letter-seal').getBoundingClientRect();
    const wordmark = document.querySelector('#letter .env-wordmark').getBoundingClientRect();
    return {
      stage: root.dataset.stage,
      theme: root.dataset.theme,
      viewport: { w: innerWidth, h: innerHeight },
      envelope: { x: envelope.x, y: envelope.y, w: envelope.width, h: envelope.height },
      seal: { w: seal.width, h: seal.height },
      wordmark: { w: wordmark.width, h: wordmark.height, y: wordmark.y },
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
    };
  });
  check(`${item.name}: sealed envelope is on screen`, sealed.stage === 'envelope' && sealed.envelope.x >= -1 && sealed.envelope.y >= -1 && sealed.envelope.x + sealed.envelope.w <= item.viewport.width + 1 && sealed.envelope.y + sealed.envelope.h <= item.viewport.height + 1, sealed);
  check(`${item.name}: no horizontal overflow`, sealed.scrollWidth <= item.viewport.width + 1 && sealed.bodyScrollWidth <= item.viewport.width + 1, sealed);
  check(`${item.name}: wax seal is a real touch target`, sealed.seal.w >= 44 && sealed.seal.h >= 44, sealed.seal);
  check(`${item.name}: wordmark is visible and not clipped`, sealed.wordmark.w > 100 && sealed.wordmark.h > 20, sealed.wordmark);
  await page.screenshot({ path: `${OUT}/audit-${item.name}-envelope.png` });

  await page.locator('#letter-seal').tap({ force: true });
  await page.waitForTimeout(1950);
  const reading = await page.evaluate(() => {
    const root = document.getElementById('letter');
    const paper = document.getElementById('letter-paper');
    const r = paper.getBoundingClientRect();
    return {
      stage: root.dataset.stage,
      paper: { x: r.x, y: r.y, w: r.width, h: r.height },
      client: paper.clientHeight,
      scroll: paper.scrollHeight,
      scrollWidth: document.documentElement.scrollWidth,
      title: document.getElementById('letter-title').textContent,
      bodyHeight: document.getElementById('letter-body').getBoundingClientRect().height,
      fonts: {
        pinyon: document.fonts.check('16px "EN Pinyon"'),
        cormorant: document.fonts.check('16px "EN Cormorant"'),
        garamond: document.fonts.check('16px "EN Garamond"'),
      },
    };
  });
  check(`${item.name}: reading state is reachable`, reading.stage === 'reading' && reading.bodyHeight > 20, reading);
  check(`${item.name}: licensed fonts are loaded`, reading.fonts.pinyon && reading.fonts.cormorant && reading.fonts.garamond, reading.fonts);
  check(`${item.name}: reading has no horizontal overflow`, reading.scrollWidth <= item.viewport.width + 1, reading);
  check(`${item.name}: paper is within the viewport`, reading.paper.x >= -1 && reading.paper.x + reading.paper.w <= item.viewport.width + 1 && reading.paper.y >= -1 && reading.paper.y + reading.paper.h <= item.viewport.height + 1, reading.paper);
  await page.screenshot({ path: `${OUT}/audit-${item.name}-reading.png` });
  check(`${item.name}: no page errors`, errors.length === 0, errors);
  await context.close();
}

// WeChat UA smoke test: same component, conservative viewport.
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; 23127PN0CC Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0.6261.120 Mobile Safari/537.36 MicroMessenger/8.0.50.2701(0x2800323B) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://127.0.0.1:4173/lite.html?letter=evergreen', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.locator('#lite-star').tap({ force: true });
  await page.waitForTimeout(2600);
  await page.locator('#lite-letter-open').click({ force: true });
  await page.waitForTimeout(500);
  await page.locator('#letter-seal').tap({ force: true });
  await page.waitForTimeout(1950);
  const state = await page.evaluate(() => ({
    stage: document.getElementById('letter').dataset.stage,
    title: document.getElementById('letter-title').textContent,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
  }));
  check('wechat UA: letter reads without horizontal scroll', state.stage === 'reading' && state.scrollWidth <= state.innerWidth + 1 && state.title.length > 0, { ...state, errors });
  await page.screenshot({ path: `${OUT}/audit-wechat-390x844.png` });
  await context.close();
}

await browser.close();
writeFileSync('reports/v9.1-stationery-audit.json', JSON.stringify({ generatedAt: new Date().toISOString(), results, failures }, null, 2));
console.log(`\nV9.1 STATIONERY: ${results.length - failures.length}/${results.length} passed`);
if (failures.length) process.exitCode = 1;
