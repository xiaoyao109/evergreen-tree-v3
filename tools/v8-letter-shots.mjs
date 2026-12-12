import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v8', 'letter');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});

for (const theme of ['ivory', 'midnight', 'memoir']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:4173/?quality=high&letter=${theme}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 }).catch(() => {});
  await page.evaluate(() => window.__evergreen.app.letter.show());
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, `${theme}-envelope.png`) });
  await page.click('#letter-seal');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, `${theme}-opening.png`) });
  await page.waitForTimeout(2100);
  await page.screenshot({ path: path.join(out, `${theme}-paper.png`) });
  await page.close();
}

const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47',
});
const page = await mobile.newPage();
await page.goto('http://127.0.0.1:4173/?quality=low&letter=ivory', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 }).catch(() => {});
await page.evaluate(() => window.__evergreen.app.letter.show());
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(out, 'mobile-envelope.png') });
await page.click('#letter-seal');
await page.waitForTimeout(2400);
await page.screenshot({ path: path.join(out, 'mobile-paper.png') });
await page.evaluate(() => { document.getElementById('letter-paper').scrollTop = 560; });
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(out, 'mobile-paper-scrolled.png') });
await mobile.close();
await browser.close();
