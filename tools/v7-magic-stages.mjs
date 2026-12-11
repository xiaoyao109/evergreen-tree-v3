import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v7', 'magic-stages');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://127.0.0.1:5173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.waitForTimeout(600);
await page.evaluate(() => { window.__evergreen.app.stopLoop(); window.__evergreen.triggerStar(); });

const stages = [
  ['01-charge', 0.35],
  ['02-burst', 0.85],
  ['03-flow-start', 1.55],
  ['04-flow-mid', 2.2],
  ['05-first-photo', 3.4],
  ['06-photos', 4.2],
  ['07-last-photo', 5.3],
  ['08-open', 6.4],
];
let elapsed = 0;
const records = [];
for (const [name, at] of stages) {
  await page.evaluate((delta) => window.__evergreen.advance(delta), at - elapsed);
  elapsed = at;
  const state = await page.evaluate(() => ({
    egg: {
      act: window.__evergreen.app.egg.act,
      clock: window.__evergreen.app.egg.clock,
      cascade: window.__evergreen.app.egg.cascade,
      wave: window.__evergreen.app.egg.waveStrength,
    },
    magic: window.__evergreen.app.magic.debug(),
    firstReveal: window.__evergreen.app.ribbon.items[0].reveal,
    lastReveal: window.__evergreen.app.ribbon.items.at(-1).reveal,
    visiblePhotos: window.__evergreen.app.ribbon.state.visibleCount,
    stats: window.__evergreen.stats(),
  }));
  records.push({ name, at, state });
  await page.screenshot({ path: path.join(out, `${name}.png`) });
}
await writeFile(path.join(root, 'reports', 'v7-magic-stages.json'), JSON.stringify({ records, errors }, null, 2));
console.log(JSON.stringify({ records: records.map((r) => ({ name: r.name, egg: r.state.egg, magic: r.state.magic, first: r.state.firstReveal, last: r.state.lastReveal, visible: r.state.visiblePhotos, errors: r.state.stats.errors })), errors }, null, 2));
await browser.close();
