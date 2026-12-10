import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const proxy = 'http://127.0.0.1:7897';
const server = await startServer(path.join(ROOT, 'dist'), 4433);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--allow-file-access-from-files',
    `--proxy-server=${proxy}`,
    '--proxy-bypass-list=127.0.0.1;localhost',
  ],
});

async function shot(url, file, { wait = 6500, clickStar = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', file, e.message));
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(wait);
  if (clickStar) {
    await page.mouse.click(720, 132);
    await page.waitForTimeout(5200);
  }
  await page.screenshot({ path: path.join(ROOT, 'shots', file) });
  console.log('SHOT', file, await page.title());
  return page;
}

// A: live site. Try the star click, keep both frames for selection.
const a = await shot('https://xiaoyao109.github.io/christmas-memory-tree/', 'compare-A-default.png', { wait: 9000 });
await a.close();
const a2 = await shot('https://xiaoyao109.github.io/christmas-memory-tree/', 'compare-A-star.png', { wait: 9000, clickStar: true });
await a2.close();

// B: v29 standalone, photos visible by design.
const b = await shot(`file:///${path.join(ROOT, '..', 'evergreen-tree', 'dist', 'standalone.html').replace(/\\/g, '/')}`, 'compare-B-v29.png', { wait: 7000 });
await b.close();

// V3: four-act reveal.
const v3 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await v3.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await v3.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await v3.waitForSelector('#loading.is-done');
await v3.waitForTimeout(1800);
await v3.evaluate(() => window.__evergreen.triggerStar());
await v3.evaluate(() => window.__evergreen.advance(4.6));
await v3.waitForTimeout(4200);
await v3.screenshot({ path: path.join(ROOT, 'shots', 'compare-V3-revealed.png') });
console.log('SHOT compare-V3-revealed.png', await v3.evaluate(() => window.__evergreen.act));
await v3.close();

await browser.close();
await server.close();
