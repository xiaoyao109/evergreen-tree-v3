import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4400);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-watchdog',
  ],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
await page.evaluate(() => {
  window.__evergreen.app.stopLoop();
  window.__evergreen.advance(4.2);
});
const data = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const camera = app.camera;
  const camDir = { x: camera.position.x, z: camera.position.z };
  const len = Math.hypot(camDir.x, camDir.z) || 1;
  camDir.x /= len;
  camDir.z /= len;
  return app.ribbon.items.map((item) => {
    const pos = item.group.position;
    const facing = item.outward.x * camDir.x + item.outward.z * camDir.z;
    const screen = app.photoScreenPosition(item.index);
    return {
      i: item.index,
      base: { x: +item.basePosition.x.toFixed(2), y: +item.basePosition.y.toFixed(2), z: +item.basePosition.z.toFixed(2) },
      pos: { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2) },
      facing: +facing.toFixed(3),
      backW: +item.backW.toFixed(3),
      dimW: +item.dimW.toFixed(3),
      scale: +item.group.scale.x.toFixed(3),
      screen: { x: Math.round(screen.x), y: Math.round(screen.y), visible: screen.visible },
      frameColor: item.frameMaterial.color.getHexString(),
      photoColor: item.photoMaterial.color.getHexString(),
      frameEmissive: +item.frameMaterial.emissiveIntensity.toFixed(2),
      glow: +item.glowMaterial.opacity.toFixed(3),
    };
  });
});
console.log(JSON.stringify(data, null, 2));
await browser.close();
await server.close();
