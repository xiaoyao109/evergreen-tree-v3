import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'shots');
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';

const args = process.argv.slice(2);
const prefix = args.find((a) => a.startsWith('--prefix='))?.split('=')[1] || 'baseline';
const query = args.find((a) => a.startsWith('--query='))?.split('=')[1] || '';

if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });

async function collect(page) {
  const logs = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) logs.push(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`));
  page.on('requestfailed', (request) => logs.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText}`));
  return logs;
}

async function waitReady(page) {
  await page.waitForFunction(() => window.__evergreen && window.__evergreen.ready === true, { timeout: 45000 });
  // Stop the RAF loop: SwiftShader frame times are far longer than real time and
  // starve CSS transitions. From here the scene advances deterministically.
  await page.evaluate(() => {
    window.__evergreen.freeze();
    window.__evergreen.app.stopLoop();
    window.__evergreen.advance(3.2);
  });
  await page.waitForTimeout(1500);
}

async function shoot(page, name) {
  await page.waitForTimeout(1500);
  // Headless SwiftShader does not service compositor transitions reliably while
  // the RAF loop is stopped. Jump only CSS transitions to their end state so
  // screenshots show the settled UI; camera motion is advanced deterministically.
  await page.evaluate(() => {
    document.getAnimations({ subtree: true }).forEach((animation) => {
      if (animation.constructor.name !== 'CSSTransition') return;
      try { animation.finish(); } catch { /* ignore infinite or cancelled transitions */ }
    });
  });
  const file = path.join(SHOTS, `${prefix}-${name}.png`);
  await page.screenshot({ path: file, timeout: 90000 });
  return file;
}

const server = await startServer(path.join(ROOT, 'dist'), 4399);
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

const report = { prefix, query, desktop: {}, mobile: {}, logs: [] };

try {
  const desktop = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await desktop.newPage();
  const logs = await collect(page);
  await page.goto(`${server.url}/index.html?quality=high&adaptive=0${query}`, { waitUntil: 'load' });
  await waitReady(page);
  report.desktop.stats = await page.evaluate(() => window.__evergreen.stats());
  report.desktop.idle = await shoot(page, 'desktop-idle');

  await page.evaluate(() => { window.__evergreen.focusPhoto(1); window.__evergreen.advance(2.4); });
  report.desktop.focus = await shoot(page, 'desktop-focus');
  report.desktop.focusStats = await page.evaluate(() => window.__evergreen.stats());

  await page.evaluate(() => {
    window.__evergreen.closeFocus();
    window.__evergreen.advance(1.2);
    window.__evergreen.triggerStar();
    window.__evergreen.advance(4.8);
  });
  report.desktop.egg = await shoot(page, 'desktop-egg');
  report.desktop.eggStats = await page.evaluate(() => window.__evergreen.stats());

  await page.evaluate(() => {
    window.__evergreen.exitEgg();
    window.__evergreen.advance(1.6);
  });
  await page.waitForTimeout(1200);

  // real pointer drag to make sure the orbit responds
  const canvas = await page.$('#scene');
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 18 });
  await page.mouse.up();
  await page.evaluate(() => window.__evergreen.advance(1.2));
  report.desktop.drag = await shoot(page, 'desktop-drag');

  report.logs.push(...logs.map((line) => `desktop ${line}`));
  await desktop.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mpage = await mobile.newPage();
  const mlogs = await collect(mpage);
  await mpage.goto(`${server.url}/index.html?quality=high&adaptive=0${query}`, { waitUntil: 'load' });
  await waitReady(mpage);
  report.mobile.stats = await mpage.evaluate(() => window.__evergreen.stats());
  report.mobile.positions = await mpage.evaluate(() =>
    Array.from({ length: 8 }, (_, i) => window.__evergreen.photoScreenPosition(i)),
  );
  report.mobile.idle = await shoot(mpage, 'mobile-idle');

  await mpage.evaluate(() => { window.__evergreen.focusPhoto(1); window.__evergreen.advance(2.4); });
  report.mobile.focus = await shoot(mpage, 'mobile-focus');

  await mpage.evaluate(() => {
    window.__evergreen.closeFocus();
    window.__evergreen.advance(1.2);
    window.__evergreen.triggerStar();
    window.__evergreen.advance(4.8);
  });
  report.mobile.egg = await shoot(mpage, 'mobile-egg');
  report.mobile.eggStats = await mpage.evaluate(() => window.__evergreen.stats());

  report.logs.push(...mlogs.map((line) => `mobile ${line}`));
  await mobile.close();
} catch (error) {
  report.error = String(error);
  console.error(error);
} finally {
  await browser.close();
  await server.close();
}

fs.writeFileSync(path.join(SHOTS, `${prefix}-report.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
