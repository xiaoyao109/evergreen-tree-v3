import { chromium } from 'playwright-core';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 2400, height: 760 } });
await page.goto(`file:///${path.join(ROOT, 'shots', 'compare.html').replace(/\\/g, '/')}`, { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-three-way-comparison.png') });
console.log('rendered');
await browser.close();
