import { chromium } from 'playwright-core';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--proxy-server=http://127.0.0.1:7897'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('https://xiaoyao109.github.io/christmas-memory-tree/', { waitUntil: 'load', timeout: 120000 });
for (let i = 0; i < 8; i += 1) {
  await page.waitForTimeout(5000);
  const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 120));
  console.log(i, text);
  if (!text.includes('正在点亮')) break;
}
await page.mouse.click(720, 205);
await page.waitForTimeout(6000);
await page.screenshot({ path: path.join(ROOT, 'shots', 'compare-A-star.png') });
console.log('FINAL', await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 200)));
await browser.close();
