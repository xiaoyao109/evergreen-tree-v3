import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'shots');
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const prefix = process.argv.find((a) => a.startsWith('--prefix='))?.split('=')[1] || 'seq';

const server = await startServer(path.join(ROOT, 'dist'), 4401);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-watchdog',
  ],
});

async function boot(context) {
  const page = await context.newPage();
  await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
  await page.evaluate(() => {
    window.__evergreen.freeze();
    window.__evergreen.app.stopLoop();
    window.__evergreen.advance(3.2);
  });
  await page.waitForTimeout(700);
  return page;
}

async function shot(page, name) {
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    document.getAnimations({ subtree: true }).forEach((animation) => {
      if (animation.constructor.name !== 'CSSTransition') return;
      try { animation.finish(); } catch { /* ignore */ }
    });
  });
  const file = path.join(SHOTS, `${prefix}-${name}.png`);
  await page.screenshot({ path: file, timeout: 90000 });
  return name;
}

const out = { desktop: [], mobile: [] };
try {
  const dctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const d = await boot(dctx);
  out.desktop.push(await shot(d, 'd-idle'));
  await d.evaluate(() => window.__evergreen.focusPhoto(2));
  await d.evaluate(() => window.__evergreen.advance(0.5));
  out.desktop.push(await shot(d, 'd-focus-050'));
  await d.evaluate(() => window.__evergreen.advance(1.0));
  out.desktop.push(await shot(d, 'd-focus-150'));
  await d.evaluate(() => window.__evergreen.advance(2.5));
  out.desktop.push(await shot(d, 'd-focus-400'));
  await d.evaluate(() => window.__evergreen.closeFocus());
  await d.evaluate(() => window.__evergreen.advance(0.5));
  out.desktop.push(await shot(d, 'd-unfocus-050'));
  await d.evaluate(() => window.__evergreen.advance(1.2));
  out.desktop.push(await shot(d, 'd-unfocus-170'));
  await d.evaluate(() => window.__evergreen.triggerStar());
  await d.evaluate(() => window.__evergreen.advance(0.6));
  out.desktop.push(await shot(d, 'd-egg-060'));
  await d.evaluate(() => window.__evergreen.advance(0.8));
  out.desktop.push(await shot(d, 'd-egg-140'));
  await d.evaluate(() => window.__evergreen.advance(1.6));
  out.desktop.push(await shot(d, 'd-egg-300'));
  await d.evaluate(() => window.__evergreen.exitEgg());
  await d.evaluate(() => window.__evergreen.advance(0.6));
  out.desktop.push(await shot(d, 'd-exit-060'));
  await d.evaluate(() => window.__evergreen.advance(1.4));
  out.desktop.push(await shot(d, 'd-exit-200'));
  await dctx.close();

  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const m = await boot(mctx);
  await m.evaluate(() => window.__evergreen.focusPhoto(2));
  await m.evaluate(() => window.__evergreen.advance(0.5));
  out.mobile.push(await shot(m, 'm-focus-050'));
  await m.evaluate(() => window.__evergreen.advance(1.0));
  out.mobile.push(await shot(m, 'm-focus-150'));
  await m.evaluate(() => window.__evergreen.advance(2.5));
  out.mobile.push(await shot(m, 'm-focus-400'));
  await m.evaluate(() => window.__evergreen.closeFocus());
  await m.evaluate(() => window.__evergreen.advance(1.2));
  await m.evaluate(() => window.__evergreen.triggerStar());
  await m.evaluate(() => window.__evergreen.advance(0.6));
  out.mobile.push(await shot(m, 'm-egg-060'));
  await m.evaluate(() => window.__evergreen.advance(0.8));
  out.mobile.push(await shot(m, 'm-egg-140'));
  await m.evaluate(() => window.__evergreen.advance(1.6));
  out.mobile.push(await shot(m, 'm-egg-300'));
  await m.evaluate(() => window.__evergreen.exitEgg());
  await m.evaluate(() => window.__evergreen.advance(0.8));
  out.mobile.push(await shot(m, 'm-exit-080'));
  await mctx.close();
} catch (error) {
  out.error = String(error);
  console.error(error);
} finally {
  await browser.close();
  await server.close();
}

fs.writeFileSync(path.join(SHOTS, `${prefix}-sequence.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
