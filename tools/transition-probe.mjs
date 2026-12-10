import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4402);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
await page.goto(`${server.url}/index.html?quality=low&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
await page.evaluate(() => { window.__evergreen.freeze(); window.__evergreen.app.stopLoop(); });
const result = await page.evaluate(async () => {
  const m = document.getElementById('masthead');
  const c = document.getElementById('caption');
  m.style.opacity = '0';
  c.classList.add('is-open');
  await new Promise((r) => setTimeout(r, 1800));
  return {
    mastheadOpacity: getComputedStyle(m).opacity,
    captionOpacity: getComputedStyle(c).opacity,
    mastheadAnimations: m.getAnimations().map((a) => ({ state: a.playState, time: a.currentTime, duration: a.effect?.getTiming().duration })),
    captionAnimations: c.getAnimations().map((a) => ({ state: a.playState, time: a.currentTime, duration: a.effect?.getTiming().duration })),
    docTimeline: document.timeline.currentTime,
  };
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
await server.close();
