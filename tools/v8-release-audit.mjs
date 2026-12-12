import { chromium } from 'playwright-core';
import fs from 'node:fs';

const root = process.cwd();
const outDir = `${root}/shots/v8/release`;
const reportFile = `${root}/reports/v8-release-audit.json`;
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

function mobileContext() {
  return browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47',
  });
}

const report = {
  generatedAt: new Date().toISOString(),
  note: 'Playwright Chromium headless + ANGLE D3D11. Not a real-phone or WeChat measurement.',
  checks: [],
  shots: [],
};

function check(name, pass, detail) {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail)}` : ''}`);
}

async function readyApp(page, query = '') {
  const started = Date.now();
  await page.goto(`http://127.0.0.1:4173/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1800);
  return Date.now() - started;
}

// 1. Mobile boot
{
  const context = await mobileContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const readyMs = await readyApp(page, '?quality=low&adaptive=0');
  const boot = await page.evaluate(() => {
    const s = window.__evergreen.stats();
    return {
      stats: s,
      title: getComputedStyle(document.querySelector('.masthead')).opacity,
      hint: document.getElementById('hint')?.textContent.trim(),
      canvasCss: s.canvasCss,
      buffer: s.size,
      forest: s.forest?.map((f) => ({ name: f.name, visible: f.visible, materialVisible: f.materialVisible })),
      letterTheme: document.querySelector('#letter')?.dataset.theme,
    };
  });
  check('mobile: app boots without page errors', pageErrors.length === 0 && boot.stats.errors.length === 0, { pageErrors, errors: boot.stats.errors, readyMs });
  check('mobile: forest objects all visible', boot.forest?.length >= 2 && boot.forest.every((f) => f.visible && f.materialVisible), boot.forest);
  check('mobile: canvas covers viewport at DPR 2', boot.canvasCss?.[0] === 390 && boot.canvasCss?.[1] === 844 && boot.buffer?.[0] === 780, { css: boot.canvasCss, buffer: boot.buffer, dpr: boot.stats.dpr });
  check('mobile: point-light budget <= 9', boot.stats.lights?.point <= 9, boot.stats.lights);
  check('mobile: title and hint are present', Number(boot.title) > 0.9 && Boolean(boot.hint), { titleOpacity: boot.title, hint: boot.hint });
  await page.screenshot({ path: `${outDir}/mobile-boot.png` });
  report.shots.push(`${outDir}/mobile-boot.png`);

  // quality switch
  await page.click('#settings-toggle');
  await page.click('[data-quality="high"]');
  await page.waitForTimeout(1400);
  const high = await page.evaluate(() => {
    const s = window.__evergreen.stats();
    return { dpr: s.dpr, size: s.size, quality: s.qualityInfo, errors: s.errors };
  });
  check('mobile: user can switch to high quality without errors', high.errors.length === 0 && high.dpr >= 2, high);
  await page.click('#settings-toggle');
  await page.click('[data-quality="low"]');

  // star / magic / photos / music
  await page.evaluate(() => window.__evergreen.app.toggleStar());
  await page.waitForFunction(() => window.__evergreen.stats().act === 'open', null, { timeout: 20000 });
  await page.waitForFunction(() => window.__evergreen.stats().visiblePhotos >= 3, null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(500);
  const open = await page.evaluate(() => {
    const s = window.__evergreen.stats();
    return { act: s.act, photos: s.visiblePhotos, revealed: s.revealed, music: s.music.currentTrack, errors: s.errors };
  });
  check('mobile: star magic opens and reveals the photo ribbon', open.act === 'open' && open.revealed === true && open.photos >= 3 && open.errors.length === 0, open);
  const photoTotal = await page.evaluate(() => window.__evergreen.app.photos.length);
  check('mobile: all twelve memories are registered', photoTotal === 12, photoTotal);
  check('mobile: music switched to memory track', open.music === 'memory', open.music);
  await page.screenshot({ path: `${outDir}/mobile-open.png` });
  report.shots.push(`${outDir}/mobile-open.png`);

  await page.evaluate(() => document.getElementById('a11y-photos')?.querySelector('button')?.click());
  await page.waitForTimeout(500);
  const viewer = await page.evaluate(() => ({
    hidden: document.getElementById('photo-viewer')?.getAttribute('aria-hidden'),
    title: document.getElementById('viewer-title')?.textContent.trim(),
    counter: document.getElementById('viewer-counter')?.textContent.trim(),
    visible: getComputedStyle(document.getElementById('photo-viewer')).visibility,
  }));
  check('mobile: photo focus view is visible and labelled', viewer.hidden === 'false' && viewer.visible === 'visible' && Boolean(viewer.title), viewer);
  await page.screenshot({ path: `${outDir}/mobile-photo.png` });
  report.shots.push(`${outDir}/mobile-photo.png`);
  await page.click('#viewer-next');
  await page.waitForTimeout(500);
  const nextTitle = await page.textContent('#viewer-title');
  const nextCounter = await page.textContent('#viewer-counter');
  check('mobile: next photo works', Boolean(nextTitle) && nextTitle !== viewer.title, { before: viewer.title, after: nextTitle, counter: nextCounter });
  await page.click('#viewer-close');

  // letter
  await page.click('#letter-open');
  await page.waitForTimeout(400);
  const envelope = await page.evaluate(() => ({
    hidden: document.getElementById('letter')?.getAttribute('aria-hidden'),
    stage: document.getElementById('letter')?.dataset.stage,
    theme: document.getElementById('letter')?.dataset.theme,
    title: document.getElementById('letter-title')?.textContent.trim(),
  }));
  check('mobile: letter envelope appears', envelope.hidden === 'false' && envelope.stage === 'envelope', envelope);
  await page.screenshot({ path: `${outDir}/mobile-letter-envelope.png` });
  report.shots.push(`${outDir}/mobile-letter-envelope.png`);
  await page.click('#letter-seal');
  await page.waitForTimeout(1500);
  const reading = await page.evaluate(() => {
    const paper = document.getElementById('letter-paper');
    return {
      stage: document.getElementById('letter')?.dataset.stage,
      title: document.getElementById('letter-title')?.textContent.trim(),
      scrollHeight: paper?.scrollHeight,
      clientHeight: paper?.clientHeight,
      music: window.__evergreen.stats().music.currentTrack,
      overflowX: paper ? paper.scrollWidth - paper.clientWidth : null,
    };
  });
  check('mobile: letter opens into readable paper', reading.stage === 'reading' && Boolean(reading.title) && reading.overflowX === 0, reading);
  check('mobile: memory music continues while reading', reading.music === 'memory', reading.music);
  await page.screenshot({ path: `${outDir}/mobile-letter-reading.png` });
  report.shots.push(`${outDir}/mobile-letter-reading.png`);
  await page.click('#letter-close');
  await page.waitForTimeout(400);

  await context.close();
}

// 2. Fallback card
{
  const context = await mobileContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/?fallback=1', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#fallback.is-card', { timeout: 30000 });
  await page.waitForTimeout(700);
  const fallback = await page.evaluate(() => ({
    visible: !!document.querySelector('#fallback.is-card'),
    buttons: [...document.querySelectorAll('#fallback button')].map((b) => b.textContent.trim()),
    snow: !!document.querySelector('.static-snow'),
  }));
  check('fallback: static card renders with all four entries', fallback.visible && fallback.buttons.length >= 4 && fallback.snow, fallback);
  await page.screenshot({ path: `${outDir}/mobile-fallback.png` });
  report.shots.push(`${outDir}/mobile-fallback.png`);
  await page.click('#static-letter');
  await page.waitForTimeout(400);
  const letterVisible = await page.evaluate(() => document.getElementById('letter')?.getAttribute('aria-hidden'));
  check('fallback: letter opens', letterVisible === 'false', letterVisible);
  await page.screenshot({ path: `${outDir}/mobile-fallback-letter.png` });
  report.shots.push(`${outDir}/mobile-fallback-letter.png`);
  await context.close();
}

// 3. Diagnostics
{
  const context = await mobileContext();
  const page = await context.newPage();
  const response = await page.goto('http://127.0.0.1:4173/diag.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const diag = await page.evaluate(() => ({
    title: document.title,
    text: document.body.innerText.slice(0, 500),
    buttons: [...document.querySelectorAll('button')].map((b) => b.textContent.trim()),
  }));
  check('diagnostics: standalone diag.html returns 200', response?.status() === 200, response?.status());
  check('diagnostics: independent page has webgl and copy actions', /WebGL/i.test(diag.text) && diag.buttons.some((b) => /复制/.test(b)), diag);
  await page.screenshot({ path: `${outDir}/mobile-diag-standalone.png` });
  report.shots.push(`${outDir}/mobile-diag-standalone.png`);
  await context.close();
}

// 4. Desktop boot
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const started = Date.now();
  await page.goto('http://127.0.0.1:4173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1800);
  const desktop = await page.evaluate(() => {
    const s = window.__evergreen.stats();
    return { stats: s, title: getComputedStyle(document.querySelector('.masthead')).opacity, errors: s.errors };
  });
  check('desktop: high-quality scene boots without errors', errors.length === 0 && desktop.errors.length === 0, { errors, sceneErrors: desktop.errors, readyMs: Date.now() - started });
  check('desktop: title remains visible over forest', Number(desktop.title) > 0.9, desktop.title);
  await page.screenshot({ path: `${outDir}/desktop-boot.png` });
  report.shots.push(`${outDir}/desktop-boot.png`);
  await context.close();
}

fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
console.log(`\nReport: ${reportFile}`);
const failed = report.checks.filter((c) => !c.pass);
console.log(`SUMMARY: ${report.checks.length - failed.length}/${report.checks.length} passed`);
await browser.close();
if (failed.length) process.exitCode = 2;
