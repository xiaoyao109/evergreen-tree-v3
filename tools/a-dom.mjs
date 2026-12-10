import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--proxy-server=http://127.0.0.1:7897'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('https://xiaoyao109.github.io/christmas-memory-tree/', { waitUntil: 'load', timeout: 120000 });
await page.waitForTimeout(9000);
console.log(JSON.stringify(await page.evaluate(() => ({
  text: document.body.innerText.slice(0, 800),
  buttons: [...document.querySelectorAll('button')].map((b) => ({ id: b.id, cls: b.className, text: b.textContent.trim(), r: b.getBoundingClientRect().toJSON(), display: getComputedStyle(b).display, opacity: getComputedStyle(b).opacity })),
  canvas: document.querySelector('canvas')?.getBoundingClientRect().toJSON(),
})), null, 2));
await browser.close();
