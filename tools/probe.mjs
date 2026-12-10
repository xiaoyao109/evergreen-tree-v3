import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4400);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready, { timeout: 45000 });
await page.waitForTimeout(3000);
const before = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const item = app.ribbon.items[1];
  return {
    mode: app.mode,
    cam: app.camera.position.toArray(),
    target: app.cameraRig.target.toArray(),
    rigOverride: app.cameraRig.overridePos.toArray(),
    rigWeight: app.cameraRig.overrideWeight,
    photo: item.group.position.toArray(),
  };
});
console.log('BEFORE', before);
await page.evaluate(() => window.__evergreen.focusPhoto(1));
await page.waitForTimeout(2500);
const after = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const item = app.ribbon.items[1];
  const v = item.group.position.clone();
  v.project(app.camera);
  return {
    mode: app.mode,
    cam: app.camera.position.toArray(),
    look: app.cameraRig.lookTarget.toArray(),
    rigOverride: app.cameraRig.overridePos.toArray(),
    rigTarget: app.cameraRig.overrideTarget.toArray(),
    rigWeight: app.cameraRig.overrideWeight,
    photo: item.group.position.toArray(),
    photoScale: item.group.scale.toArray(),
    ndc: v.toArray(),
    screen: window.__evergreen.photoScreenPosition(1),
    fov: app.camera.fov,
  };
});
console.log('AFTER', JSON.stringify(after, null, 2));
await page.screenshot({ path: 'shots/debug-focus.png' });
await browser.close();
await server.close();
