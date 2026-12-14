import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { findBrowser } from './browser-path.mjs';
import { ensurePreview } from './preview-server.mjs';

const root = process.cwd();
const outDir = `${root}/shots/v9/e2e`;
mkdirSync(outDir, { recursive: true });
const report = { generatedAt: new Date().toISOString(), note: 'Playwright headless. Not a real-phone result.', checks: [], shots: [] };
const server = await ensurePreview(4173);

function check(name, pass, detail) {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail).slice(0, 500)}` : ''}`);
}
function shot(page, name) {
  const path = `${outDir}/${name}.png`;
  return page.screenshot({ path }).then(() => report.shots.push(path));
}

const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});

function mobileContext(ua = 'Mozilla/5.0 (Linux; Android 13; PGK110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36') {
  return browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: ua,
  });
}

async function ready(page, url, timeout = 120000) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout });
  await page.waitForTimeout(900);
}

try {
  // ---- main 3D, actual touch input, normal adaptive path ----
  {
    const context = await mobileContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await ready(page, `${server.url}?quality=low&adaptive=1`);
    const boot = await page.evaluate(() => window.__evergreen.stats());
    check('main: boot state is a verified 3D state', /^READY_(3D|DEGRADED_3D)$/.test(boot.bootState), boot.bootState);
    check('main: no page errors', errors.length === 0 && boot.errors.length === 0, { errors, appErrors: boot.errors });
    check('main: loading layer removed only after validation', boot.loading.visible === false, boot.loading);
    check('main: forest texture state is complete or explicit fallback', boot.forest?.every((item) => item.visible && item.materialVisible && ['ready', 'fallback'].includes(item.textureStatus)), boot.forest?.map((item) => [item.name, item.textureStatus]));
    check('main: real frame metrics available', boot.qualityInfo && Number.isFinite(boot.qualityInfo.frameMsP95) && Number.isFinite(boot.qualityInfo.frameMsP99), boot.qualityInfo);
    await shot(page, 'main-mobile-sealed');

    const starPoint = await page.evaluate(() => {
      const app = window.__evergreen.app;
      const p = app.star.group.position.clone().project(app.camera);
      return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight };
    });
    await page.touchscreen.tap(starPoint.x, starPoint.y);
    await page.waitForFunction(() => window.__evergreen.stats().act === 'open', null, { timeout: 30000 });
    await page.waitForTimeout(500);
    const open = await page.evaluate(() => window.__evergreen.stats());
    check('main: actual touch on the star opens the egg', open.act === 'open', { starPoint, act: open.act });
    await shot(page, 'main-mobile-open');

    const visiblePhoto = await page.evaluate(() => {
      const count = window.__evergreen.stats().photos;
      for (let i = 0; i < count; i += 1) {
        const p = window.__evergreen.photoScreenPosition(i);
        if (p?.visible) return { ...p, index: i };
      }
      return null;
    });
    check('main: a photo is visibly clickable after the magic', Boolean(visiblePhoto), visiblePhoto);
    if (visiblePhoto) {
      await page.touchscreen.tap(visiblePhoto.x, visiblePhoto.y);
      await page.waitForTimeout(900);
    }
    const firstPhoto = await page.evaluate(() => ({
      focus: window.__evergreen.focusIndex,
      open: document.getElementById('photo-viewer')?.classList.contains('is-open'),
      title: document.getElementById('viewer-title')?.textContent,
      counter: document.getElementById('viewer-counter')?.textContent,
    }));
    check('main: actual photo tap opens the real viewer', firstPhoto.open && firstPhoto.focus >= 0 && Boolean(firstPhoto.title), firstPhoto);
    await shot(page, 'main-mobile-photo');

    const photoCount = boot.photos;
    const seen = [];
    for (let i = 0; i < photoCount - 1; i += 1) {
      await page.click('#viewer-next');
      await page.waitForTimeout(220);
      seen.push(await page.evaluate(() => ({
        index: window.__evergreen.focusIndex,
        counter: document.getElementById('viewer-counter')?.textContent,
        title: document.getElementById('viewer-title')?.textContent,
      })));
    }
    const allPhotos = await page.evaluate(() => ({
      photos: window.__evergreen.stats().photos,
      loaded: window.__evergreen.stats().loaded,
      seen: window.__evergreen.focusIndex,
    }));
    check('main: every configured photo can be browsed exactly once', allPhotos.photos === photoCount && seen.length === photoCount - 1 && new Set(seen.map((item) => item.counter)).size === photoCount - 1, { photoCount, allPhotos, seen });
    await page.click('#viewer-close');
    await page.waitForTimeout(500);

    const letterOpen = await page.evaluate(() => {
      const button = document.getElementById('letter-open');
      return button && !button.hidden && getComputedStyle(button).visibility !== 'hidden';
    });
    check('main: letter entrance exists after reveal', letterOpen);
    if (letterOpen) {
      await page.click('#letter-open');
      await page.waitForTimeout(500);
      await shot(page, 'main-mobile-letter-envelope');
      await page.click('#letter-seal');
      await page.waitForTimeout(1900);
      const letter = await page.evaluate(() => ({
        stage: document.getElementById('letter')?.dataset.stage,
        title: document.getElementById('letter-title')?.textContent,
        paragraphs: document.querySelectorAll('#letter-body p').length,
        paper: (() => { const el = document.getElementById('letter-paper'); return { client: el.clientHeight, scroll: el.scrollHeight }; })(),
      }));
      check('main: real click opens and reads the letter', letter.stage === 'reading' && letter.paragraphs >= 1, letter);
      await shot(page, 'main-mobile-letter-reading');
      await page.click('#letter-close');
    }

    await page.waitForTimeout(2200);
    const performance = await page.evaluate(() => window.__evergreen.stats().qualityInfo);
    check('main: adaptive quality has actual measured FPS, not clamped estimates', performance && performance.measuredFps > 0 && performance.frameMsP99 >= performance.frameMsP50, performance);
    await context.close();
  }

  // ---- independent lite entry, no main/Three bundle ----
  {
    const context = await mobileContext('Mozilla/5.0 (Linux; Android 13; PGK110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.50');
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${server.url}lite.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreenLite?.ready === true, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    const sealed = await page.evaluate(() => ({
      photos: document.querySelectorAll('[data-photo-index]').length,
      revealed: window.__evergreenLite.revealed(),
      letterHidden: document.getElementById('lite-letter-open')?.hidden,
      scripts: [...document.scripts].map((script) => script.src).filter(Boolean),
      mainLoaded: Boolean(window.__evergreen),
    }));
    check('lite: page is independent and keeps the surprise', sealed.revealed === false && sealed.letterHidden !== false && sealed.mainLoaded === false, sealed);
    check('lite: no Three.js / main bundle request', !sealed.scripts.some((src) => /main-|three/i.test(src)), sealed.scripts);
    await shot(page, 'lite-mobile-sealed');

    await page.click('#lite-star');
    await page.waitForTimeout(2200);
    const open = await page.evaluate(() => ({
      revealed: window.__evergreenLite.revealed(),
      cards: document.querySelectorAll('[data-photo-index]').length,
      letterHidden: document.getElementById('lite-letter-open')?.hidden,
      music: window.__evergreenLite.music?.(),
    }));
    check('lite: star reveals twelve photos and the letter', open.revealed && open.cards === 12 && open.letterHidden === false, open);
    check('lite: memory BGM really starts', open.music?.playing === true && open.music?.currentTrack === 'memory', open.music);
    await shot(page, 'lite-mobile-open');

    await page.click('[data-photo-index="0"]');
    await page.waitForTimeout(600);
    const photo = await page.evaluate(() => ({
      open: document.getElementById('photo-viewer')?.classList.contains('is-open'),
      title: document.getElementById('viewer-title')?.textContent,
      counter: document.getElementById('viewer-counter')?.textContent,
    }));
    check('lite: photo viewer works', photo.open && Boolean(photo.title), photo);
    await shot(page, 'lite-mobile-photo');
    await page.click('#viewer-close');
    await page.click('#lite-letter-open');
    await page.waitForTimeout(450);
    await page.click('#letter-seal');
    await page.waitForTimeout(1900);
    const letter = await page.evaluate(() => ({
      stage: document.getElementById('letter')?.dataset.stage,
      paragraphs: document.querySelectorAll('#letter-body p').length,
      title: document.getElementById('letter-title')?.textContent,
    }));
    check('lite: letter reads end to end', letter.stage === 'reading' && letter.paragraphs >= 1, letter);
    await shot(page, 'lite-mobile-letter');
    check('lite: no runtime errors', errors.length === 0, errors);
    await context.close();
  }

  // ---- main module 404: poster + lite link must survive ----
  {
    const context = await mobileContext();
    const page = await context.newPage();
    await page.route('**/assets/main-*.js', (route) => route.abort());
    await page.goto(`${server.url}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(13000);
    const fallback = await page.evaluate(() => ({
      visible: !document.getElementById('fallback')?.hidden,
      hasLite: Boolean(document.querySelector('#fallback a[href="./lite.html"]')),
      loadingDone: document.getElementById('loading')?.classList.contains('is-done'),
    }));
    check('fault: main JS 404 leaves a usable poster and lite link', fallback.visible && fallback.hasLite && fallback.loadingDone, fallback);
    await shot(page, 'fault-main-js-404');
    await page.click('#fallback a[href="./lite.html"]');
    await page.waitForFunction(() => window.__evergreenLite?.ready === true, null, { timeout: 30000 });
    check('fault: lite is reachable after main JS failure', await page.evaluate(() => window.__evergreenLite.photos.length === 12));
    await context.close();
  }

  // ---- shader failure must not leave a white/fake-ready page ----
  {
    const context = await mobileContext();
    const page = await context.newPage();
    await page.goto(`${server.url}?shaderfail=1&quality=low`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreen?.ready === true || document.querySelector('#fallback')?.hidden === false, null, { timeout: 120000 });
    await page.waitForTimeout(800);
    const state = await page.evaluate(() => ({
      ready: window.__evergreen?.ready ?? false,
      bootState: window.__evergreen?.stats?.().bootState ?? 'fallback',
      fallback: !document.getElementById('fallback')?.hidden,
      loading: !document.getElementById('loading')?.classList.contains('is-done'),
    }));
    check('fault: shader failure ends in a visible scene or explicit fallback', !state.loading && (state.ready || state.fallback), state);
    await shot(page, 'fault-shader');
    await context.close();
  }

  // ---- desktop visual reference ----
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await ready(page, `${server.url}?quality=high&adaptive=0`);
    await shot(page, 'desktop-high-sealed');
    const desktop = await page.evaluate(() => window.__evergreen.stats());
    check('desktop: high-quality scene is ready', desktop.ready && desktop.drawCalls > 0 && desktop.triangles > 10000, { drawCalls: desktop.drawCalls, triangles: desktop.triangles });
    await context.close();
  }
} finally {
  await browser.close();
  await server.stop();
}

const passed = report.checks.filter((item) => item.pass).length;
const failed = report.checks.length - passed;
report.summary = { total: report.checks.length, passed, failed };
writeFileSync(`${root}/reports/v9-e2e.json`, JSON.stringify(report, null, 2));
console.log(`\nV9 E2E: ${passed}/${report.checks.length} passed, ${failed} failed`);
if (failed) process.exit(1);
