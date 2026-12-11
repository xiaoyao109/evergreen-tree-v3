import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
await mkdir(path.join(root, 'shots', 'v7', 'magic'), { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});
const cases = [
  { name: 'desktop-high', viewport: { width: 1440, height: 900 }, dpr: 1, mobile: false, query: '?quality=high&adaptive=0' },
  { name: 'mobile-low', viewport: { width: 390, height: 844 }, dpr: 2, mobile: true, query: '?quality=low&adaptive=0' },
];
const output = {};
for (const testCase of cases) {
  const context = await browser.newContext({
    viewport: testCase.viewport,
    deviceScaleFactor: testCase.dpr,
    isMobile: testCase.mobile,
    hasTouch: testCase.mobile,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(`http://127.0.0.1:5173/${testCase.query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(900);

  const before = await page.evaluate(() => window.__evergreen.stats());
  await page.evaluate(() => window.__evergreen.triggerStar());
  const shots = [];
  const times = [0.3, 0.9, 1.8, 3.1, 4.5, 5.9, 7.2];
  let last = 0;
  for (const t of times) {
    await page.waitForTimeout((t - last) * 1000);
    last = t;
    const state = await page.evaluate(() => ({
      stats: window.__evergreen.stats(),
      magic: window.__evergreen.app?.magic?.debug?.() ?? null,
      egg: {
        act: window.__evergreen.app?.egg?.act,
        clock: window.__evergreen.app?.egg?.clock,
        wave: window.__evergreen.app?.egg?.waveStrength,
      },
      firstReveal: window.__evergreen.app?.ribbon?.items?.[0]?.reveal,
      lastReveal: window.__evergreen.app?.ribbon?.items?.at(-1)?.reveal,
      visiblePhotos: window.__evergreen.app?.ribbon?.state?.visibleCount,
    }));
    shots.push({ t, state });
    await page.screenshot({ path: path.join(root, 'shots', 'v7', 'magic', `${testCase.name}-${String(t).replace('.', '_')}s.png`) });
  }
  output[testCase.name] = { before, shots, errors };
  await context.close();
}
console.log(JSON.stringify(output, null, 2));
await browser.close();
