import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4403);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
await page.evaluate(() => { window.__evergreen.freeze(); window.__evergreen.app.stopLoop(); window.__evergreen.advance(3.2); });
await page.waitForTimeout(1400);
const result = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const out = [];
  for (let i = 0; i < app.ribbon.items.length; i += 1) {
    const item = app.ribbon.items[i];
    const v = item.group.position.clone().project(app.camera);
    const center = app.photoScreenPosition(i);
    out.push({
      i,
      ndc: [Number(v.x.toFixed(3)), Number(v.y.toFixed(3))],
      screen: [Math.round(center.x), Math.round(center.y)],
      scale: Number(item.group.scale.x.toFixed(3)),
      base: item.basePosition.toArray().map((n) => Number(n.toFixed(2))),
    });
  }
  const c = app.camera;
  return {
    camera: { pos: c.position.toArray().map((n) => Number(n.toFixed(2))), fov: c.fov, aspect: Number(c.aspect.toFixed(3)) },
    size: [app.renderer.domElement.width, app.renderer.domElement.height],
    viewport: [window.innerWidth, window.innerHeight],
    cards: out,
  };
});
console.log(JSON.stringify(result, null, 2));
await page.screenshot({ path: path.join(ROOT, 'shots', 'mobile-probe-idle.png'), timeout: 90000 });
await browser.close();
await server.close();
