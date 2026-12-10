import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';
const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4408);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
await page.evaluate(() => { window.__evergreen.freeze(); window.__evergreen.app.stopLoop(); window.__evergreen.advance(3.2); });
await page.evaluate(() => window.__evergreen.focusPhoto(1));
let previous = 0.02;
await page.evaluate(() => window.__evergreen.advance(0.02));
for (const t of [0.5, 1.5, 3.0, 6.0]) {
  await page.evaluate((s) => window.__evergreen.advance(s), t - previous);
  previous = t;
  const state = await page.evaluate(() => {
    const app = window.__evergreen.app;
    return {
      mode: app.mode,
      items: app.ribbon.items.map(i => ({
        i: i.index,
        dimTarget: +i.dimTarget.toFixed(3),
        dimW: +i.dimW.toFixed(3),
        focusW: +i.focusW.toFixed(3),
        color: i.photoMaterial.color.toArray().map(x => +x.toFixed(3)),
        map: !!i.photoMaterial.map,
        opacity: +i.photoMaterial.opacity.toFixed(3),
      })),
    };
  });
  console.log(t, JSON.stringify(state));
}
await browser.close();
await server.close();
