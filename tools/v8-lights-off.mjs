import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--ignore-gpu-blocklist','--enable-gpu-rasterization','--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await page.goto('http://127.0.0.1:4173/?quality=high&bulblights=0', { waitUntil:'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 }).catch(()=>{});
await page.waitForTimeout(3000);
await page.screenshot({ path: 'shots/v8/audit/desktop-lights-off.png' });
await browser.close();
