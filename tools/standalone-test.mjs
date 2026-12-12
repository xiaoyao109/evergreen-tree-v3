import { chromium } from 'playwright-core';
import { startServer } from './static-server.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.CHROME_PATH || 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const args = [
  '--enable-unsafe-swiftshader',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--ignore-gpu-blocklist',
  '--disable-gpu-watchdog',
  '--allow-file-access-from-files',
];

const report = { file: null, http: null, passes: 0, failures: 0 };
const browser = await chromium.launch({ executablePath: chrome, headless: true, args });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const server = await startServer(resolve(root, 'dist'), 4391);

try {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  const checkPage = async (url, label) => {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 60000 });
    await page.evaluate(() => {
      window.__evergreen.freeze();
      window.__evergreen.app.stopLoop();
      window.__evergreen.advance(3.2);
    });
    return page.evaluate(() => ({
      mode: window.__evergreen.mode,
      title: document.title,
      photos: window.__evergreen.stats().photos,
      loaded: window.__evergreen.stats().loaded,
      stats: window.__evergreen.stats(),
      externalCss: [...document.querySelectorAll('link[rel="stylesheet"]')].length,
      externalScripts: [...document.querySelectorAll('script[src]')].length,
      errorText: window.__evergreen.app.errors.slice(),
    }));
  };

  report.file = await checkPage(pathToFileURL(resolve(root, 'dist/standalone.html')).href, 'file');
  report.file.errors = errors.slice();

  await page.screenshot({ path: resolve(root, 'shots/standalone-file.png'), timeout: 90000 });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__evergreen.freeze();
    window.__evergreen.app.stopLoop();
    window.__evergreen.triggerStar();
    window.__evergreen.advance(2.8);
    document.getAnimations({ subtree: true }).forEach((animation) => {
      if (animation.constructor.name === 'CSSTransition') animation.finish();
    });
  });
  await page.screenshot({ path: resolve(root, 'shots/standalone-file-egg.png'), timeout: 90000 });

  const page2 = await context.newPage();
  const httpErrors = [];
  page2.on('pageerror', (error) => httpErrors.push(String(error)));
  await page2.goto(`${server.url}/standalone.html`, { waitUntil: 'load' });
  await page2.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 60000 });
  await page2.evaluate(() => {
    window.__evergreen.freeze();
    window.__evergreen.app.stopLoop();
    window.__evergreen.advance(3.2);
  });
  report.http = await page2.evaluate(() => ({
    title: document.title,
    photos: window.__evergreen.stats().photos,
    loaded: window.__evergreen.stats().loaded,
    externalCss: [...document.querySelectorAll('link[rel="stylesheet"]')].length,
    externalScripts: [...document.querySelectorAll('script[src]')].length,
    errorText: window.__evergreen.app.errors.slice(),
  }));
  report.http.errors = httpErrors;

  const assert = (ok, message) => {
    if (!ok) {
      report.failures += 1;
      throw new Error(message);
    }
    report.passes += 1;
    console.log(`ok - ${message}`);
  };

  assert(report.file.title === '长夜常青 · Evergreen Nocturne', 'standalone runs from file://');
  assert(report.file.photos === 12, 'standalone embeds all 12 photos');
  assert(report.file.loaded === 12, 'standalone loads all photo textures');
  assert(report.file.externalCss === 0 && report.file.externalScripts === 0, 'standalone has no external CSS or script tags');
  assert(report.file.errorText.length === 0 && report.file.errors.length === 0, 'standalone file:// has no runtime errors');
  assert(report.http.title === report.file.title && report.http.loaded === 12, 'standalone also runs over HTTP');
  assert(report.http.externalCss === 0 && report.http.externalScripts === 0, 'HTTP standalone is self-contained');
  assert(report.http.errors.length === 0, 'HTTP standalone has no runtime errors');

  writeFileSync(resolve(root, 'shots/standalone-report.json'), JSON.stringify(report, null, 2));
  console.log(`standalone: ${report.passes} checks passed, ${report.failures} failed`);
} finally {
  await browser.close();
  await server.close();
}
